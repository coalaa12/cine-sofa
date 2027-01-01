const crypto = require('node:crypto');
const {createOpenCinema}=require('./open-cinema');
const addonProtocol=require('./public/stremio-catalog');
const imdb = /^tt\d{7,10}$/;
const catalogCache = new Map();
const tmdbMatches = new Map();
const sharedMovieCache = new Map();
const clevelandWorks = require('./museum-cleveland.json');
const worksById = new Map(clevelandWorks.map(work=>[work.id,work]));
const museumWorks = require('./museum-open-access.json').map(([id,title,artist]) => ({
  id:'aic-' + id,title,artist,source:'https://www.artic.edu/artworks/' + id,
  url:'https://huggingface.co/datasets/bruel/aic-artworks/resolve/main/images/' + (id % 10) + '/' + id + '.jpg',
  ratio:1
}));
const subLimit = 500 * 1024;

class ServiceError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const clean = (s,n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n) : '';
const list = value => Array.isArray(value) ? value : [];
function https(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash ? u : null;
  } catch { return null; }
}
async function request(url, options, size = 1024 * 1024) {
  let r;
  try { r = await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(8000)}); }
  catch { throw new ServiceError(502,'Não foi possível consultar o serviço externo.'); }
  if (!r.ok) {
    await r.body?.cancel();
    throw new ServiceError(r.status === 429 ? 429 : r.status === 401 ? 401 : 502,
      r.status === 429 ? 'O serviço atingiu o limite de consultas.' : r.status === 401 ? 'O serviço recusou a credencial.' : 'O serviço externo não concluiu a consulta.');
  }
  if (!r.body) return Buffer.alloc(0);
  const reader = r.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > size) throw new ServiceError(502,'A resposta do serviço excedeu o limite.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks);
}
async function json(url, options, size) {
  const body = await request(url,options,size);
  try { return JSON.parse(body); }
  catch { throw new ServiceError(502,'O serviço respondeu com um formato inesperado.'); }
}
const post = (body,headers={}) => ({method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
function cache(map,key,value,ms) {
  if (map.size >= 250) map.delete(map.keys().next().value);
  map.set(key,{value,expires:Date.now()+ms});
  return value;
}
function cached(map,key) {
  const entry = map.get(key);
  return entry?.expires > Date.now() ? entry.value : undefined;
}
function configuration() {
  return {
    tmdb:!!process.env.TMDB_READ_TOKEN, subtitles:!!process.env.OPENSUBTITLES_API_KEY,
    discord:!!discordWebhook(), discordScheduled:!!discordScheduleSettings(), simkl:!!(process.env.SIMKL_CLIENT_ID && process.env.SIMKL_CLIENT_SECRET && https(process.env.SIMKL_REDIRECT_URI)),
    addonHosts:[...addonHosts()]
  };
}
async function tmdbMatch(id) {
  const existing=cached(tmdbMatches,id);
  if (existing) return existing;
  const headers={Authorization:'Bearer '+process.env.TMDB_READ_TOKEN};
  const result=await json('https://api.themoviedb.org/3/find/'+id+'?external_source=imdb_id&language=pt-BR',{headers});
  return cache(tmdbMatches,id,result,21600000);
}
async function localizedDetails(id,type) {
  if (!configuration().tmdb || !imdb.test(id)) return null;
  const match=await tmdbMatch(id);
  const item=(type === 'series' ? match?.tv_results : match?.movie_results ?? [])?.[0];
  const title=clean(item?.title || item?.name,150);
  const plot=clean(item?.overview,650);
  return title && plot ? {title,plot,plotSource:'TMDB · português do Brasil'} : null;
}
async function providers(type,id) {
  if (!['movie','series'].includes(type) || !imdb.test(id)) throw new ServiceError(400,'Informe um código IMDb válido.');
  const existing = cached(catalogCache,type+id);
  if (existing) return existing;
  const headers = {Authorization:'Bearer ' + process.env.TMDB_READ_TOKEN};
  const match = await tmdbMatch(id);
  const item = (type === 'movie' ? match?.movie_results : match?.tv_results)?.[0];
  const result = Number.isSafeInteger(item?.id)
    ? (await json('https://api.themoviedb.org/3/' + (type === 'movie' ? 'movie' : 'tv') + '/' + item.id + '/watch/providers',{headers}))?.results?.BR : null;
  const link = https(result?.link);
  const groups = {flatrate:'Assinatura',free:'Grátis',ads:'Com anúncios',rent:'Aluguel',buy:'Compra'};
  return cache(catalogCache,type+id,{
    link:link?.hostname === 'www.themoviedb.org' ? link.href : null,
    groups:Object.entries(groups).map(([key,label])=>({label,names:list(result?.[key]).map(x=>clean(x?.provider_name,60)).filter(Boolean).slice(0,20)})).filter(x=>x.names.length)
  },21600000);
}
const streamingServiceName = name => ({
  'Amazon Prime Video with Ads':'Amazon Prime Video',
  'Netflix Standard with Ads':'Netflix',
  'Apple TV Plus':'Apple TV'
})[name] || name;
const tmdbJson = path => json('https://api.themoviedb.org/3/' + path,
  {headers:{Authorization:'Bearer ' + process.env.TMDB_READ_TOKEN}});

async function sharedMovies(services) {
  if (!configuration().tmdb) throw new ServiceError(503,'TMDB indisponível.');
  const names = [...new Set(services)].sort();
  if (!names.length) return [];
  const key = names.join('|');
  const previous = cached(sharedMovieCache,key);
  if (previous) return previous;
  const pending = (async () => {
    const providers = cached(sharedMovieCache,'providers') || cache(sharedMovieCache,'providers',
      list((await tmdbJson('watch/providers/movie?watch_region=BR&language=pt-BR')).results),21600000);
    const ids = providers.filter(item=>names.includes(streamingServiceName(item.provider_name))).map(item=>item.provider_id);
    if (!ids.length) return [];
    const query = new URLSearchParams({language:'pt-BR',watch_region:'BR',with_watch_providers:ids.join('|'),
      with_watch_monetization_types:'flatrate',sort_by:'popularity.desc',include_adult:'false','vote_count.gte':'25'});
    const found = await tmdbJson('discover/movie?' + query);
    const movies = await Promise.all(list(found.results).slice(0,12).filter(movie=>Number.isSafeInteger(movie.id)).map(async movie=>{
      const details = await tmdbJson('movie/' + movie.id + '?language=pt-BR&append_to_response=watch%2Fproviders');
      const title = clean(details.title,150);
      const available = [...new Set(list(details['watch/providers']?.results?.BR?.flatrate)
        .map(item=>streamingServiceName(item.provider_name)).filter(name=>names.includes(name)))];
      if (!title || !imdb.test(details.imdb_id || '') || !available.length) return null;
      const poster = /^\/[\w-]+\.(jpg|png|webp)$/.test(details.poster_path || '')
        ? 'https://image.tmdb.org/t/p/w185' + details.poster_path : null;
      return {id:Number(details.imdb_id.slice(2)),title,year:clean(details.release_date,4),poster,providers:available};
    }));
    return movies.filter(Boolean);
  })();
  cache(sharedMovieCache,key,pending,15*60000);
  try { return await pending; }
  catch (err) {
    if (cached(sharedMovieCache,key) === pending) sharedMovieCache.delete(key);
    throw err;
  }
}

function museum(page,collection) {
  const works=collection==='cleveland' ? clevelandWorks : museumWorks;
  const end = page * 24;
  return {items:works.slice(end-24,end),more:end<works.length};
}
function museumItem(id) {
  return worksById.get(id) ?? museumWorks.find(item=>item.id===id) ?? null;
}
function subtitleApi(endpoint, body) {
  const headers = {'Api-Key':process.env.OPENSUBTITLES_API_KEY,'User-Agent':process.env.OPENSUBTITLES_USER_AGENT || 'CineSofa v1.0',Accept:'application/json'};
  if (process.env.OPENSUBTITLES_TOKEN) headers.Authorization = 'Bearer ' + process.env.OPENSUBTITLES_TOKEN;
  return json('https://api.opensubtitles.com/api/v1/' + endpoint,body ? post(body,headers) : {headers});
}
async function findSubtitles(id,season,episode) {
  if (!imdb.test(id)) throw new ServiceError(400,'Informe um código IMDb válido.');
  const params = new URLSearchParams({imdb_id:String(Number(id.slice(2))),languages:'pt-br,pt',order_by:'download_count',order_direction:'desc'});
  if (season !== undefined || episode !== undefined) {
    if (!/^\d{1,3}$/.test(season || '') || !/^[1-9]\d{0,3}$/.test(episode || '')) throw new ServiceError(400,'Informe a temporada e o episódio.');
    params.set('season_number',season);
    params.set('episode_number',episode);
  }
  const {data} = await subtitleApi('subtitles?' + params);
  return list(data).flatMap(x=>list(x?.attributes?.files).map(f=>({
    id:f?.file_id,name:clean(f?.file_name || x?.attributes?.release,100),
    language:x?.attributes?.language === 'pt-br' ? 'PT-BR' : 'PT'
  }))).filter(x=>Number.isSafeInteger(x.id) && x.id>0 && x.name).slice(0,20);
}
function toVtt(buffer) {
  if (!buffer?.length || buffer.length>subLimit) throw new ServiceError(400,'Arquivo de legenda inválido.');
  let text;
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
  catch { text = new TextDecoder('windows-1252').decode(buffer); }
  text = text.replace(/^\uFEFF/,'').replace(/\r/g,'');
  if (!/\d\d:\d\d[.,]\d{3}\s+-->/.test(text)) throw new ServiceError(400,'Use uma legenda em SRT ou WebVTT.');
  return text.startsWith('WEBVTT') ? text : 'WEBVTT\n\n' + text.replace(/(\d+:\d\d:\d\d),(\d{3})/g,'$1.$2');
}
async function downloadSubtitle(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new ServiceError(400,'Selecione uma legenda.');
  const {link} = await subtitleApi('download',{file_id:id,sub_format:'srt'});
  const u = https(link);
  if (!u || !['opensubtitles.com','opensubtitles.org'].some(domain=>u.hostname === domain || u.hostname.endsWith('.' + domain))) {
    throw new ServiceError(502,'O endereço da legenda não foi reconhecido.');
  }
  return toVtt(await request(u,{},subLimit));
}
function discordWebhook(value = process.env.DISCORD_WEBHOOK_URL) {
  const u = https(value);
  return u?.hostname === 'discord.com' && !u.search && /^\/api\/(?:v10\/)?webhooks\/\d+\/[\w-]+$/.test(u.pathname) ? u : null;
}
async function postInvite({title,at,link,webhook}) {
  const target = discordWebhook(webhook);
  if (!target) throw new ServiceError(400,'Informe um webhook válido do Discord.');
  const content = '🎬 **' + title.replace(/[\\*_~\x60|<>[\]]/g,'') + '**\n<t:' + Math.floor(at/1000) + ':F>\n' + link;
  await request(target,post({content,allowed_mentions:{parse:[]}}),4096);
}
function discordScheduleSettings() {
  const {DISCORD_BOT_TOKEN:token,DISCORD_GUILD_ID:guild}=process.env;
  return token && /^[0-9]{17,22}$/.test(guild || '') ? {token,guild} : null;
}

async function createDiscordEvent({title,at,link}) {
  const settings=discordScheduleSettings();
  if (!settings) throw new ServiceError(503,'O bot de eventos do Discord ainda não foi configurado.');
  const event=await json('https://discord.com/api/v10/guilds/'+settings.guild+'/scheduled-events',post({
    name:title,privacy_level:2,entity_type:3,
    entity_metadata:{location:link},description:'Entre na sessão pelo CineSofá: '+link,
    scheduled_start_time:new Date(at).toISOString(),scheduled_end_time:new Date(at+3*3600000).toISOString()
  },{Authorization:'Bot '+settings.token}),8192);
  if (!/^[0-9]{17,22}$/.test(event.id || '')) throw new ServiceError(502,'O Discord não confirmou o evento.');
  return 'https://discord.com/events/'+settings.guild+'/'+event.id;
}
const simklAgent = {'User-Agent':'cine-sofa/1.0'};
const simklParams = () => new URLSearchParams({client_id:process.env.SIMKL_CLIENT_ID,'app-name':'cine-sofa','app-version':'1.0'});
function simklAuth(state,verifier) {
  const params = simklParams();
  for (const [key,value] of Object.entries({
    redirect_uri:process.env.SIMKL_REDIRECT_URI,response_type:'code',scope:'media:read media:write',state,
    code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'
  })) params.set(key,value);
  return 'https://simkl.com/oauth2/authorize?' + params;
}
async function simklToken(grant) {
  const fields = new URLSearchParams({client_id:process.env.SIMKL_CLIENT_ID,client_secret:process.env.SIMKL_CLIENT_SECRET,...grant});
  const result = await json('https://api.simkl.com/oauth2/token',{
    method:'POST',headers:{...simklAgent,'Content-Type':'application/x-www-form-urlencoded'},body:fields
  });
  if (typeof result?.access_token !== 'string' || !result.access_token) throw new ServiceError(502,'O Simkl não autorizou a conta.');
  return {access:result.access_token,refresh:result.refresh_token || grant.refresh_token,
    expires:Date.now()+(Number(result.expires_in)||3600)*1000};
}
function simklProgress(token,id,progress,finished) {
  const endpoint=finished ? 'stop' : 'pause';
  return json('https://api.simkl.com/scrobble/' + endpoint + '?' + simklParams(),
    post({movie:{ids:{imdb:id}},progress},{...simklAgent,Authorization:'Bearer ' + token}));
}
function simklList(token) {
  return json('https://api.simkl.com/sync/all-items/movies/plantowatch?' + simklParams(),{
    headers:{...simklAgent,Authorization:'Bearer ' + token}
  },6 * 1024 * 1024);
}
async function simklWatched(token,id) {
  if (!imdb.test(id)) throw new ServiceError(400,'Informe um código IMDb válido.');
  const result = await json('https://api.simkl.com/sync/history?' + simklParams(),
    post({movies:[{ids:{imdb:id}}]},{...simklAgent,Authorization:'Bearer ' + token}));
  if (list(result?.not_found?.movies).length || list(result?.errors).length) throw new ServiceError(404,'Filme não encontrado no Simkl.');
}
async function revokeSimkl(token) {
  const body = new URLSearchParams({token,client_id:process.env.SIMKL_CLIENT_ID,client_secret:process.env.SIMKL_CLIENT_SECRET});
  return request('https://api.simkl.com/oauth2/revoke',{method:'POST',headers:{...simklAgent,'Content-Type':'application/x-www-form-urlencoded'},body});
}
function addonHosts() {
  return new Set(['veyra.shardweb.app','v3-cinemeta.strem.io',...String(process.env.STREMIO_ADDON_HOSTS || '').split(',').map(x=>x.trim().toLowerCase()).filter(x=>/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(x))]);
}
function addonUrl(value) {
  if (typeof value !== 'string' || value.length>2048) return null;
  const u = https(value.replace(/^stremio:\/\//i,'https://'));
  return u && addonHosts().has(u.hostname) && u.pathname.endsWith('/manifest.json') ? u : null;
}
const addonPart = /^[\w.:-]{1,150}$/;
async function addonManifest(url) {
  const data=addonProtocol.describe(await json(url));
  if (!data) throw new ServiceError(400,'Manifesto inválido.');
  return data;
}
function addonResource(base,resource,type,id,extra={}) {
  const u=addonProtocol.resourceURL(base,resource,type,id,extra);
  // Cinemeta serves these public catalogs from a separate official host.
  if (base.href==='https://v3-cinemeta.strem.io/manifest.json' && resource==='catalog' &&
      ['movie','series'].includes(type) && ['top','year','imdbRating'].includes(id)) {
    return json('https://cinemeta-catalogs.strem.io/' + id + u.pathname);
  }
  return json(u);
}
const addonMeta=addonProtocol.meta;
// IPTV-org is used only as a metadata directory for official Brazilian public sites.
// No playlist, media, proxy headers or private credentials are imported or fetched.
let iptvDirectoryCache=null,iptvDirectoryAt=0,iptvDirectoryRetry=0,iptvDirectoryPending=null;
// IPTV-org lists general websites as well as live services. Only display entries
// whose live page or official schedule was independently identified.
const verifiedLivePages=new Map([
 ['TVALBA.br',{name:'TV ALBA',website:'https://www.youtube.com/@tvalba/streams',category:'Notícias e cidadania',scheduled:true}],
 ['TVAlese.br',{name:'TV Alese',website:'https://al.se.leg.br/tvalese/',category:'Notícias e cidadania',scheduled:true}],
 ['TVALESP.br',{name:'TV ALESP',website:'https://www.youtube.com/@AlespOficial/streams',category:'Notícias e cidadania',scheduled:true}],
 ['TVAssembleiaCeara.br',{name:'Alece TV',website:'https://aleceplay.al.ce.gov.br/',category:'Notícias e cidadania',scheduled:true}],
 ['TVAssembleiaPiaui.br',{name:'TV Alepi',website:'https://www.al.pi.leg.br/tv',category:'Notícias e cidadania',scheduled:true}],
 ['TVBrasil.br',{name:'TV Brasil',website:'https://tvbrasil.ebc.com.br/webtv/',category:'Cultura e entretenimento'}],
 ['TVBrasilCentral.br',{name:'TV Brasil Central',website:'https://www.youtube.com/@tvbrasilcentral/streams',category:'Cultura e entretenimento',scheduled:true}],
 ['TVCamara.br',{name:'TV Câmara',website:'https://www.camara.leg.br/tv',category:'Notícias e cidadania'}],
 ['TVCamaraSalvador.br',{name:'TV Câmara Salvador',website:'https://www.cms.ba.gov.br/tv-camara',category:'Notícias e cidadania',scheduled:true}],
 ['TVCeara.br',{name:'TV Ceará',website:'https://www.youtube.com/channel/UCWiwMQn0k84wn0952b5kcKw/streams',category:'Cultura e entretenimento',scheduled:true}],
 ['TVCultura.br',{name:'TV Cultura',website:'https://cultura.uol.com.br/aovivo/',category:'Cultura e entretenimento'}],
 ['TVEducativaES.br',{name:'TV Educativa ES',website:'https://www.youtube.com/@tveespiritosanto/streams',category:'Cultura e entretenimento',scheduled:true}]
]);
function officialChannelDirectory(data){
 if(!Array.isArray(data))throw new ServiceError(502,'Catálogo IPTV-org inválido.');
 const result=new Map();
 for(const item of data){
  if(item?.country!=='BR'||item.is_nsfw!==false||item.closed||item.replaced_by)continue;
  const verified=verifiedLivePages.get(item.id);
  if(verified)result.set(item.id,{id:item.id,...verified});
 }
 return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
async function iptvDirectory(){
 const now=Date.now();
 if(iptvDirectoryCache&&now-iptvDirectoryAt<21600000)return iptvDirectoryCache;
 if(iptvDirectoryPending)return iptvDirectoryPending;
 if(now<iptvDirectoryRetry){if(iptvDirectoryCache)return iptvDirectoryCache;throw new ServiceError(503,'Catálogo IPTV-org temporariamente indisponível.');}
 iptvDirectoryPending=(async()=>{
   try{
     const data=await json('https://iptv-org.github.io/api/channels.json',undefined,12*1024*1024);
     iptvDirectoryCache=officialChannelDirectory(data);iptvDirectoryAt=Date.now();
     return iptvDirectoryCache;
   }catch(e){iptvDirectoryRetry=Date.now()+60000;if(iptvDirectoryCache)return iptvDirectoryCache;throw new ServiceError(503,'Catálogo IPTV-org temporariamente indisponível.');}
   finally{iptvDirectoryPending=null;}
 })();
 return iptvDirectoryPending;
}
const openCinema=createOpenCinema(json,ServiceError);
module.exports = {iptvDirectory,officialChannelDirectory,openCinema,ServiceError,clean,configuration,imdb,providers,localizedDetails,museum,museumItem,findSubtitles,downloadSubtitle,toVtt,
  postInvite,createDiscordEvent,sharedMovies,simklAuth,simklToken,simklList,simklProgress,simklWatched,revokeSimkl,addonUrl,addonPart,addonManifest,addonResource,addonMeta,addonProtocol,request,https};
