const crypto = require('node:crypto');
const svc = require('./integrations');

const error = (status, message) => new svc.ServiceError(status,message);
function endpoint(fn) {
  return async (req,res,next) => {
    try { await fn(req,res); }
    catch (e) {
      if (e instanceof svc.ServiceError) return res.status(e.status).json({error:e.message});
      next(e);
    }
  };
}
function respond(handler) { return endpoint(async (req,res) => res.json(await handler(req))); }

function publicRoutes(api,{limitIp,roomSocket,can,putSubtitle}) {
  const rate = (req,key,n) => {
    if (!limitIp(req.ip,'integrations-' + key,n,60000)) throw error(429,'Espere um pouco antes de consultar novamente.');
  };
  api.get('/integrations',respond(async () => svc.configuration()));
  api.get('/integrations/iptv-directory',respond(async req=>{rate(req,'iptv-directory',12);return {items:await svc.iptvDirectory()};}));
  api.get('/integrations/open-cinema',respond(async req=>{
    rate(req,'open-cinema-search',15);
    return {items:await svc.openCinema.search(req.query.source,req.query.q)};
  }));
  api.get('/integrations/open-cinema/source',respond(async req=>{
    rate(req,'open-cinema-source',10);
    return svc.openCinema.resolve(req.query.source,req.query.id);
  }));
  api.get('/integrations/where/:type/:id',respond(async req => {
    rate(req,'where',25);
    if (!svc.configuration().tmdb) throw error(503,'Consulta automática do TMDB aguardando configuração.');
    return svc.providers(req.params.type,req.params.id);
  }));
  api.get('/integrations/vote-availability',respond(async req => {
    rate(req,'vote-availability',12);
    if (!svc.configuration().tmdb) throw error(503,'TMDB indisponível.');
    const keys = [...new Set(String(req.query.titles || '').split(','))];
    if (keys.length > 12 || !keys.every(key => /^(movie|series):tt\d{7,10}$/.test(key))) throw error(400,'Lista de títulos inválida.');
    const results = await Promise.all(keys.map(async key => {
      try { return [key,await svc.providers(...key.split(':'))]; }
      catch (_) { return [key,null]; }
    }));
    return {titles:Object.fromEntries(results)};
  }));
  api.get('/integrations/museum',respond(async req => {
    rate(req,'museum',20);
    const page = Number(req.query.page ?? 1);
    if (!Number.isInteger(page) || page<1 || page>100) throw error(400,'Página inválida.');
    return svc.museum(page,req.query.collection);
  }));
  api.get('/integrations/subtitles/:id',respond(async req => {
    rate(req,'subtitle-search',15);
    if (!svc.configuration().subtitles) throw error(503,'OpenSubtitles aguardando configuração.');
    return {items:await svc.findSubtitles(req.params.id,req.query.season,req.query.episode)};
  }));
  api.post('/integrations/subtitles',respond(async req => {
    rate(req,'subtitle-download',5);
    if (!svc.configuration().subtitles) throw error(503,'OpenSubtitles aguardando configuração.');
    const socket = roomSocket(req);
    if (!socket || !can(socket)) throw error(403,'Entre na sala e verifique a permissão para controlar o vídeo.');
    const room = socket.room;
    const vtt = await svc.downloadSubtitle(req.body?.id);
    if (roomSocket(req) !== socket || socket.room !== room || !can(socket)) throw error(409,'A sala ou sua permissão mudou.');
    putSubtitle(socket,'OpenSubtitles',vtt);
    return {ok:true};
  }));
  return rate;
}

function profileRoutes(api,{q,need,rate}) {
  const oauthStates = new Map();
  const refreshing = new Map();
  const watchlists = new Map();
  const value = async (uid,key) => (await q('SELECT settings FROM user_integrations WHERE user_id=$1 AND name=$2',[uid,key])).rows[0]?.settings;
  const save = (uid,key,settings) => q('INSERT INTO user_integrations(user_id,name,settings) VALUES($1,$2,$3) ON CONFLICT(user_id,name) DO UPDATE SET settings=excluded.settings',[uid,key,JSON.stringify(settings)]);
  const remove = (uid,key) => q('DELETE FROM user_integrations WHERE user_id=$1 AND name=$2',[uid,key]);

  api.get('/integrations/simkl/status',need,respond(async req=>({connected:!!await value(req.user.id,'simkl')})));
  api.post('/integrations/simkl/connect',need,respond(async req=>{
    rate(req,'simkl-connect',6);
    if (!svc.configuration().simkl) throw error(503,'Simkl aguardando configuração.');
    const state = crypto.randomBytes(32).toString('base64url');
    const verifier = crypto.randomBytes(48).toString('base64url');
    for (const [key,pending] of oauthStates) if (pending.expires<Date.now() || pending.uid===req.user.id) oauthStates.delete(key);
    if (oauthStates.size>=1500) throw error(503,'Há muitas conexões pendentes.');
    oauthStates.set(state,{uid:req.user.id,verifier,expires:Date.now()+600000});
    return {url:svc.simklAuth(state,verifier)};
  }));
  api.get('/integrations/simkl/callback',endpoint(async (req,res)=>{
    res.set('Referrer-Policy','no-referrer');
    const finish = result => res.redirect(303,'/?simkl=' + result);
    const {code,state,iss} = req.query;
    const pending = oauthStates.get(state);
    if (!pending || pending.uid!==req.user?.id || pending.expires<Date.now()) return finish('expired');
    oauthStates.delete(state);
    if (iss!=='https://simkl.com' || typeof code!=='string' || code.length>2048) return finish('failed');
    try {
      const token = await svc.simklToken({grant_type:'authorization_code',code,code_verifier:pending.verifier,redirect_uri:process.env.SIMKL_REDIRECT_URI});
      await save(pending.uid,'simkl',token);
      watchlists.delete(pending.uid);
      finish('connected');
    } catch { finish('failed'); }
  }));
  async function token(uid) {
    const old = await value(uid,'simkl');
    if (!old || !svc.configuration().simkl) throw error(409,'Vincule sua conta Simkl.');
    if (old.expires>Date.now()+60000) return old.access;
    if (!old.refresh) throw error(409,'Reconecte sua conta Simkl.');
    let pending = refreshing.get(uid);
    if (!pending) {
      pending = (async () => {
        const next = await svc.simklToken({grant_type:'refresh_token',refresh_token:old.refresh});
        const changed = await q('UPDATE user_integrations SET settings=$3 WHERE user_id=$1 AND name=$2 AND settings=$4 RETURNING user_id',
          [uid,'simkl',JSON.stringify(next),JSON.stringify(old)]);
        if (!changed.rows.length) throw error(409,'A conta Simkl mudou. Tente novamente.');
        return next.access;
      })().finally(()=>refreshing.delete(uid));
      refreshing.set(uid,pending);
    }
    return pending;
  }
  api.get('/integrations/resume',need,respond(async req=>{
    const {rows}=await q('SELECT imdb,title,seconds FROM user_resume WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50',[req.user.id]);
    return {items:rows};
  }));
  api.put('/integrations/resume',need,respond(async req=>{
    rate(req,'resume-write',40);
    const {id,title,seconds,duration,sync,finished}=req.body ?? {};
    const name=svc.clean(title,150);
    if (!svc.imdb.test(id || '') || !name || !Number.isInteger(seconds) || !Number.isInteger(duration) ||
      seconds<0 || seconds>duration || duration<60 || duration>18*3600 || (finished===true && seconds/duration<0.95))
      throw error(400,'Posição de reprodução inválida.');
    const uid=req.user.id;
    if (finished===true) await q('DELETE FROM user_resume WHERE user_id=$1 AND imdb=$2',[uid,id]);
    else await q('INSERT INTO user_resume(user_id,imdb,title,seconds) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,imdb) DO UPDATE SET title=excluded.title,seconds=excluded.seconds,updated_at=now()',[uid,id,name,seconds]);
    let synced=false;
    if (sync===true && (seconds>=30 || finished===true)) {
      try {
        await svc.simklProgress(await token(uid),id,finished===true ? 100 : Math.min(79,seconds/duration*100),finished===true);
        synced=true;
      } catch {}
    }
    return {ok:true,synced};
  }));
  api.delete('/integrations/resume/:id',need,respond(async req=>{
    if (!svc.imdb.test(req.params.id)) throw error(400,'Informe um código IMDb válido.');
    rate(req,'resume-delete',20);
    await q('DELETE FROM user_resume WHERE user_id=$1 AND imdb=$2',[req.user.id,req.params.id]);
    return {ok:true};
  }));
  api.get('/integrations/simkl/list',need,respond(async req=>{
    rate(req,'simkl-list',15);
    const page = Number(req.query.page ?? 1);
    if (!Number.isInteger(page) || page<1 || page>100) throw error(400,'Página inválida.');
    const uid = req.user.id;
    let entry = watchlists.get(uid);
    if (!entry || entry.until<Date.now()) {
      const pending = token(uid).then(svc.simklList).catch(e=>{
        if (watchlists.get(uid)?.pending===pending) watchlists.delete(uid);
        throw e;
      });
      if (watchlists.size>=100) watchlists.delete(watchlists.keys().next().value);
      entry = {until:Date.now()+60000,pending};
      watchlists.set(uid,entry);
    }
    const data = await entry.pending;
    const rows = Array.isArray(data?.movies) ? data.movies : Array.isArray(data) ? data : [];
    const end = page * 50;
    return {items:rows.slice(end-50,end).map(x=>{
      const movie = x?.movie;
      return {imdb:svc.imdb.test(movie?.ids?.imdb || '') ? movie.ids.imdb : '',title:svc.clean(movie?.title,140),year:Number(movie?.year)||null};
    }).filter(x=>x.title),more:rows.length>end};
  }));
  api.post('/integrations/simkl/watched',need,respond(async req=>{
    rate(req,'simkl-watched',12);
    await svc.simklWatched(await token(req.user.id),req.body?.id);
    watchlists.delete(req.user.id);
    return {ok:true};
  }));
  api.delete('/integrations/simkl',need,respond(async req=>{
    rate(req,'simkl-disconnect',8);
    const previous = await value(req.user.id,'simkl');
    await remove(req.user.id,'simkl');
    watchlists.delete(req.user.id);
    if (previous?.refresh || previous?.access) await svc.revokeSimkl(previous.refresh || previous.access);
    return {ok:true};
  }));

  const listAddons = async uid => (await q("SELECT name,settings FROM user_integrations WHERE user_id=$1 AND name LIKE 'addon-%' ORDER BY name",[uid])).rows;
  api.get('/integrations/addons',need,respond(async req=>({items:(await listAddons(req.user.id)).map(x=>({
    id:x.name.slice(6),name:x.settings.name,host:new URL(x.settings.url).hostname
  }))})));
  api.post('/integrations/addons',need,respond(async req=>{
    rate(req,'addon-install',8);
    const url = svc.addonUrl(req.body?.manifest);
    if (!url) throw error(400,'Use o manifesto HTTPS de um dos provedores aceitos.');
    const {name} = await svc.addonManifest(url);
    const id = crypto.createHash('sha256').update(url.href).digest('hex').slice(0,24);
    const result = await q("INSERT INTO user_integrations(user_id,name,settings) SELECT $1,$2,$3 WHERE (SELECT count(*) FROM user_integrations WHERE user_id=$1 AND name LIKE 'addon-%')<12 ON CONFLICT DO NOTHING RETURNING name",
      [req.user.id,'addon-'+id,JSON.stringify({name,url:url.href})]);
    if (!result.rows.length && !(await value(req.user.id,'addon-'+id))) throw error(409,'Limite de 12 add-ons.');
    return {ok:true};
  }));
  const addonId = req => {
    if (!/^[0-9a-f]{24}$/.test(req.params.id)) throw error(404,'Add-on não encontrado.');
    return 'addon-' + req.params.id;
  };
  api.delete('/integrations/addons/:id',need,respond(async req=>{
    await remove(req.user.id,addonId(req));
    return {ok:true};
  }));
  api.get('/integrations/addons/:id',need,respond(async req=>{
    rate(req,'addon-read',25);
    const stored = await value(req.user.id,addonId(req));
    const url = svc.addonUrl(stored?.url);
    if (!url) throw error(404,'Add-on indisponível.');
    const manifest = await svc.addonManifest(url);
    const {resource,type,id} = req.query;
    if (!resource) return {name:manifest.name,catalogs:manifest.catalogs,subtitles:manifest.subtitles,streams:manifest.streams && url.hostname!=='veyra.shardweb.app'};
    if (typeof type!=='string' || !/^[a-z]{1,20}$/.test(type) || !svc.addonProtocol.validPart(id)) {
      throw error(400,'Informe um tipo e código válidos.');
    }
    if (resource==='catalog') {
      const catalog=manifest.catalogs.find(c=>c.type===type && c.id===id);
      if (!catalog) throw error(404,'Catálogo indisponível.');
      const extra=svc.addonProtocol.extras(catalog,req.query);
      if (!extra) throw error(400,'Escolha os filtros aceitos pelo catálogo.');
      const data = await svc.addonResource(url,resource,type,id,extra);
      const items=(Array.isArray(data?.metas) ? data.metas : []).slice(0,100).map(svc.addonMeta).filter(x=>x?.id && x.name);
      return {items,next:catalog.skip && items.length>0 ? Number(extra.skip||0)+items.length : null};
    }
    if (resource==='meta' && manifest.supports(resource,type,id)) {
      const data = await svc.addonResource(url,resource,type,id);
      return {item:data?.meta ? svc.addonMeta(data.meta) : null,videos:svc.addonProtocol.videos(data?.meta)};
    }
    if (resource==='stream' && url.hostname!=='veyra.shardweb.app' && manifest.supports(resource,type,id)) {
      const data=await svc.addonResource(url,resource,type,id);
      return {items:svc.addonProtocol.publicStreams(data,url)};
    }
    if (resource==='subtitles' && manifest.supports(resource,type,id)) {
      const data = await svc.addonResource(url,resource,type,id);
      return {items:(Array.isArray(data?.subtitles) ? data.subtitles : []).slice(0,30).flatMap(x=>{
        const url = svc.https(x?.url);
        return url ? [{language:svc.clean(x?.lang,30),url:url.href}] : [];
      })};
    }
    throw error(404,'O add-on não disponibiliza esse recurso.');
  }));
}

module.exports = {publicRoutes, profileRoutes, respond, error};
