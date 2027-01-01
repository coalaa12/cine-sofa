const integrationsUrl = '/api/integrations';
let integrationSettings;
const getIntegrationSettings = () => integrationSettings ||= api('GET',integrationsUrl).catch(error=>{
  integrationSettings = null;
  throw error;
});
function setIntegrationMessage(node,message) {
  if (node.isConnected) node.textContent = message;
}
const integrationStatus = '<p data-integration-status class="small" role="status"></p>';
const getIntegration = (path, params) => api('GET',integrationsUrl + path + (params ? '?' + new URLSearchParams(params) : ''));

async function showWhere(movie, output) {
  output.textContent = 'Consultando disponibilidade…';
  try {
    const {tmdb} = await getIntegrationSettings();
    if (!tmdb) return setIntegrationMessage(output,'A consulta automática aguarda a chave do TMDB. Use o link do JustWatch.');
    const id = 'tt' + String(movie.id).padStart(7,'0');
    const data = await getIntegration('/where/' + (movie.type==='series'?'series':'movie') + '/' + id);
    if (!output.isConnected) return;
    if (!data.groups.length) return setIntegrationMessage(output,'Sem disponibilidade no Brasil na consulta do JustWatch.');
    output.innerHTML = data.groups.map(g=>'<p><b>' + esc(g.label) + '</b> · ' + g.names.map(esc).join(', ') + '</p>').join('') +
      '<p class="small">Dados do JustWatch via TMDB. ' + (data.link ? '<a href="' + esc(data.link) + '" target="_blank" rel="noopener noreferrer">Ver disponibilidade</a>' : '') + '</p>';
  } catch(e) { setIntegrationMessage(output,e.message); }
}

function openIntegrationSubtitles(id = '') {
  modal('<h3>Legendas da sala</h3><div class="evbtns"><button type="button" id="integrationSubtitleFile" class="sec">Enviar arquivo SRT ou VTT</button></div>' +
    '<div class="source-form"><label>Ajuste neste aparelho<input id="captionOffset" type="range" min="-30" max="30" step="0.25"></label>' +
    '<output id="captionTiming" class="small" for="captionOffset" aria-live="polite"></output><button id="captionReset" class="sec" type="button">Restaurar sincronização</button></div>' +
    '<form id="integrationSubtitleSearch" class="source-form"><label>Código IMDb<input name="imdb" placeholder="tt0816692" value="' + esc(id) + '" required pattern="tt[0-9]{7,10}"></label>' +
    '<div class="evrow"><label>Temporada (série)<input name="season" type="number" min="0" max="999"></label><label>Episódio (série)<input name="episode" type="number" min="1" max="9999"></label></div>' +
    '<button>Buscar em português no OpenSubtitles</button>' + integrationStatus + '<div class="source-form" data-integration-results></div></form>');
  $('integrationSubtitleFile').onclick = ()=>{ closeModal(); $('srt').click(); };
  const offset=$('captionOffset'), timing=$('captionTiming');
  const updateTiming = () => {
    offset.value=captionOffset;
    timing.textContent=captionOffset ? (captionOffset>0?'Atrasada ':'Adiantada ') + Math.abs(captionOffset).toLocaleString('pt-BR') + ' s' : 'Sem ajuste';
    offset.setAttribute('aria-valuetext',timing.textContent);
  };
  offset.oninput=()=>{setCaptionOffset(offset.valueAsNumber);updateTiming();};
  $('captionReset').onclick=()=>{setCaptionOffset(0);updateTiming();};
  updateTiming();
  const form=$('integrationSubtitleSearch'), status=form.querySelector('[role=status]'), results=form.querySelector('[data-integration-results]');
  form.onsubmit=async event=>{
    event.preventDefault();
    const data=new FormData(form), params={};
    if (data.get('season') || data.get('episode')) {
      params.season=data.get('season');
      params.episode=data.get('episode');
    }
    results.replaceChildren();
    status.textContent='Buscando legendas…';
    try {
      const {items}=await getIntegration('/subtitles/' + data.get('imdb'),params);
      setIntegrationMessage(status,items.length ? 'Escolha a versão que corresponde ao seu vídeo.' : 'Nenhuma legenda encontrada em português.');
      for (const item of items) {
        const button=integrationButton(item.language + ' · ' + item.name,async ()=>{
          if (!sock.id || !room || !roomReady) return setIntegrationMessage(status,'Entre em uma sala primeiro.');
          button.disabled=true;
          status.textContent='Enviando legenda…';
          try {
            const r=await fetch(integrationsUrl + '/subtitles',{method:'POST',headers:{
              'Content-Type':'application/json','X-CS':'1','x-sid':sock.id,'x-room':room
            },body:JSON.stringify({id:item.id})});
            const result=await r.json();
            if (!r.ok) throw Error(result.error || 'Falha ao enviar a legenda.');
            setIntegrationMessage(status,'Legenda disponível para todos na sala.');
          } catch(e) { setIntegrationMessage(status,e.message); }
          finally { button.disabled=false; }
        });
        results.append(button);
      }
    } catch(e) { setIntegrationMessage(status,e.message); }
  };
}

function integrationButton(label, action) {
  const button=document.createElement('button');
  button.type='button';
  button.className='sec';
  button.textContent=label;
  button.onclick=action;
  return button;
}
function openDiscordInvite(event) {
  modal('<h3>Enviar convite ao Discord</h3><p>' + esc(event.title) + ' · ' + esc(evWhen(event.at)) + '</p>' +
    '<form id="discordInvite" class="source-form"><label>Webhook do canal<input type="password" name="webhook" maxlength="250" autocomplete="off" spellcheck="false"></label>' +
    '<p class="small">Use um webhook do seu canal. Administradores podem usar o canal padrão quando configurado.</p><button>Enviar ao Discord</button>' +
    integrationStatus + '</form><button id="discordBack" class="sec" type="button">Voltar à sessão</button>');
  $('discordBack').onclick=()=>openEvent(event);
  const form=$('discordInvite'),status=form.querySelector('[role=status]'),button=form.querySelector('button');
  form.onsubmit=async e=>{
    e.preventDefault();
    button.disabled=true;
    status.textContent='Enviando convite…';
    try {
      await api('POST','/api/events/' + event.id + '/discord',{tok:EVTOK,webhook:form.elements.webhook.value.trim()});
      form.elements.webhook.value='';
      event.canDiscord=false;
      setIntegrationMessage(status,'Convite publicado no Discord.');
    } catch(e) { setIntegrationMessage(status,e.message); button.disabled=false; }
  };
}
function openDiscordEvent(event) {
  modal('<h3>Evento no Discord</h3><p>' + esc(event.title) + ' · ' + esc(evWhen(event.at)) + '</p>' +
    (event.canScheduleDiscord ? '<button type="button" id="discordPublish">Criar no servidor do Discord</button>' : '') +
    '<form id="discordEventForm" class="source-form"><p class="small">Ao criar o evento no Discord, escolha “Em outro lugar” e cole o convite no campo de local.</p>' +
    '<button type="button" id="discordCopyLocation" class="sec">Copiar convite do CineSofá</button>' +
    '<label>Link do evento no Discord<input type="url" name="url" required maxlength="150" placeholder="https://discord.com/events/…"></label>' +
    '<button type="submit">Vincular evento</button></form>' + integrationStatus +
    '<button id="discordEventBack" class="sec" type="button">Voltar à sessão</button>');
  const form=$('discordEventForm'), status=$('modal').querySelector('[data-integration-status]');
  const submit=form.querySelector('[type=submit]'), publish=$('discordPublish');
  $('discordCopyLocation').onclick=()=>navigator.clipboard.writeText(evLink(event.id)).then(()=>toast('Convite copiado.'),()=>toast(evLink(event.id)));
  $('discordEventBack').onclick=()=>openEvent(event);
  const save=async body=>{
    submit.disabled=true;
    if (publish) publish.disabled=true;
    status.textContent='Salvando evento…';
    try {
      const {url}=await api('POST','/api/events/' + event.id + '/discord-event',{tok:EVTOK,...body});
      event.discordEvent=url;
      event.canLinkDiscord=event.canScheduleDiscord=false;
      if (form.isConnected) openEvent(event);
    } catch(error) {
      setIntegrationMessage(status,error.message);
      submit.disabled=false;
      if (publish) publish.disabled=false;
    }
  };
  form.onsubmit=e=>{e.preventDefault();save({url:form.elements.url.value.trim()});};
  if (publish) publish.onclick=()=>save({});
}
function openIntegrationHub(message='') {
  modal('<h3>Integrações</h3><div class="source-form"><button id="intSimkl" class="sec" type="button">Simkl</button>' +
    '<button id="intAddons" class="sec" type="button">Meus add-ons</button><button id="intCredits" class="sec" type="button">Créditos</button></div>' +
    (message ? '<p role="status">' + esc(message) + '</p>' : ''));
  $('intSimkl').onclick=()=>openSimkl();
  $('intAddons').onclick=()=>openPrivateAddons(()=>openIntegrationHub());
  $('intCredits').onclick=openIntegrationCredits;
}
function openIntegrationCredits() {
  modal('<h3>Créditos das integrações</h3><p><a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">' +
    '<img width="154" height="20" alt="TMDB" src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"></a></p>' +
    '<p lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>' +
    '<p>Disponibilidade no Brasil fornecida por JustWatch.</p><p>Obras de domínio público da coleção aberta do Art Institute of Chicago.</p>');
}
function accountForIntegration(name) {
  if (AUTH.user) return true;
  modal('<h3>' + esc(name) + '</h3><p>Entre na sua conta do CineSofá para usar esta integração no perfil.</p>');
  return false;
}
async function openSimkl(page=1) {
  if (!accountForIntegration('Simkl')) return;
  modal('<h3>Simkl</h3><div id="intSimklContent" class="source-form">' + integrationStatus +
    '<div class="source-form" data-integration-results></div></div><p><a href="https://simkl.com/" target="_blank" rel="noopener noreferrer">Dados do Simkl</a></p>');
  const root=$('intSimklContent'),status=root.querySelector('[role=status]'),results=root.querySelector('[data-integration-results]');
  const username=AUTH.user.id;
  const active=()=>root.isConnected && AUTH.user?.id===username;
  status.textContent='Consultando vínculo…';
  try {
    const [settings,{connected}]=await Promise.all([getIntegrationSettings(),getIntegration('/simkl/status')]);
    if (!active()) return;
    if (!settings.simkl) return setIntegrationMessage(status,'Vinculação aguardando as credenciais do Simkl.');
    if (!connected) {
      status.textContent='Vincule sua conta para importar filmes ou registrar um filme assistido.';
      results.append(integrationButton('Vincular conta Simkl',async ()=>{
        try {
          const {url}=await api('POST',integrationsUrl + '/simkl/connect');
          if (active() && new URL(url).origin==='https://simkl.com') location.assign(url);
        } catch(e) { setIntegrationMessage(status,e.message); }
      }));
      return;
    }
    results.append(integrationButton('Desvincular Simkl',async ()=>{
      try {
        await api('DELETE',integrationsUrl + '/simkl');
        if (active()) openSimkl();
      } catch(e) { setIntegrationMessage(status,e.message); }
    }));
    status.textContent='Carregando a lista Planejo assistir…';
    const {items,more}=await getIntegration('/simkl/list',{page});
    if (!active()) return;
    status.textContent=items.length ? 'Planejo assistir no Simkl' : 'Nenhum filme nesta página.';
    for (const item of items) {
      if (!item.imdb) continue;
      const id=Number(item.imdb.slice(2));
      const row=document.createElement('div');
      row.className='evbtns';
      const label=document.createElement('span');
      label.textContent=item.title + (item.year ? ' (' + item.year + ')' : '');
      row.append(label,integrationButton('Salvar na minha lista',()=>{
        if (!active()) return;
        if (catalogSaved().some(x=>x.id===id)) toast('O filme já está na sua lista.');
        else toggleCatalogSaved({id,title:item.title,year:String(item.year || ''),type:'movie'});
      }),integrationButton('Registrar como assistido',()=>markSimkl(item.imdb,status)));
      results.append(row);
    }
    if (page>1) results.append(integrationButton('Página anterior',()=>openSimkl(page-1)));
    if (more && page<100) results.append(integrationButton('Próxima página',()=>openSimkl(page+1)));
  } catch(e) { if (active()) setIntegrationMessage(status,e.message); }
}
async function markSimkl(id,status) {
  if (!accountForIntegration('Simkl')) return;
  try {
    await api('POST',integrationsUrl + '/simkl/watched',{id});
    if (status) setIntegrationMessage(status,'Filme registrado como assistido.');
    toast('Filme registrado no Simkl.');
  } catch(e) {
    if (status) setIntegrationMessage(status,e.message);
    else toast(e.message);
  }
}

let resumeMovie=null;
let resumeSaving=false;
function resumeVideo() {
  return roomReady && !noSync() && !wantFile && !fileCast && !currentSharer && !stream &&
    mode==='v' && Number.isFinite(v.duration) && v.duration>=60 && curSrc;
}
async function bindResumeMovie(item) {
  if (!accountForIntegration('Continuar assistindo')) return;
  if (!resumeVideo()) return toast('Abra primeiro um vídeo da sala com duração conhecida.');
  const source=curSrc, uid=AUTH.user.id;
  modal('<h3>Associar o vídeo da sala</h3><p id="resumeTitle"></p><label><input type="checkbox" id="resumeSync"> Também enviar meu progresso ao Simkl quando eu pausar ou terminar</label><div class="evbtns"><button id="resumeBind" type="button">Associar o título</button></div><p id="resumeMessage" role="status"></p>');
  $('resumeTitle').textContent='Você abriu '+item.title+'? Confira antes de associar.';
  const status=$('resumeMessage');
  $('resumeBind').onclick=async ()=>{
    if (source!==resumeVideo() || uid!==AUTH.user?.id) return toast('A fonte do vídeo mudou.');
    const sync=$('resumeSync').checked;
    if (sync) {
      try {
        if (!(await getIntegration('/simkl/status')).connected) return setIntegrationMessage(status,'Vincule sua conta Simkl em Integrações.');
      } catch(e) {return setIntegrationMessage(status,e.message);}
    }
    if (!status.isConnected || source!==resumeVideo() || uid!==AUTH.user?.id) return;
    resumeMovie={item,source,uid,sync,last:-1};
    if (item.seconds>0 && confirm('Retomar a partir de '+Math.floor(item.seconds/60)+' min? Isso pode mudar o tempo da sala.')) {
      if (locked && !isMod(sock.id)) toast('O anfitrião bloqueou os controles da sala.');
      else v.currentTime=Math.min(item.seconds,v.duration);
    }
    closeModal();
    toast('Vídeo associado a '+item.title+'.');
  };
}
async function saveResume(sync=false,finished=false) {
  const link=resumeMovie;
  if (!link || link.uid!==AUTH.user?.id || link.source!==resumeVideo()) return;
  if (resumeSaving) {
    if (sync) resumeQueued={link,finished};
    return;
  }
  const duration=Math.floor(v.duration),seconds=Math.min(duration,Math.floor(v.currentTime));
  if (!finished && (seconds<15 || !sync && Math.abs(seconds-link.last)<10 || sync && seconds===link.syncedAt)) return;
  resumeSaving=true;
  try {
    const send=sync && link.sync;
    const result=await api('PUT',integrationsUrl+'/resume',{id:link.item.imdb,title:link.item.title,seconds,duration,sync:send,finished});
    link.last=seconds;
    if (send && result.synced) link.syncedAt=seconds;
    if (send && !result.synced) toast('O Simkl não confirmou o progresso. O CineSofá guardou sua posição.');
    if (finished && resumeMovie===link) resumeMovie=null;
  } catch(e) {if (sync && resumeMovie===link) toast(e.message);}
  finally {
    resumeSaving=false;
    const next=resumeQueued;
    resumeQueued=null;
    if (next && next.link===resumeMovie) saveResume(true,next.finished);
  }
}
let resumeQueued=null;
v.addEventListener('pause',()=>{if (!v.ended && !applying) saveResume(true);});
v.addEventListener('ended',()=>saveResume(true,true));
setInterval(()=>{if (!v.paused) saveResume();},45000);
sock.on('disconnect',()=>{resumeMovie=null;});

async function openResume() {
  if (!accountForIntegration('Continuar assistindo')) return;
  modal('<h3>Continuar assistindo</h3><p class="small">Abra o mesmo filme no player da sala antes de retomar.</p><div id="resumeList" role="status">Consultando progresso…</div>');
  const list=$('resumeList');
  try {
    const {items}=await getIntegration('/resume');
    if (!list.isConnected) return;
    list.textContent=items.length?'':'Associe um filme ao vídeo da sala pela ficha do catálogo para guardar sua posição.';
    for (const item of items) {
      const row=document.createElement('div');
      row.className='evbtns';
      row.append(integrationButton(item.title+' · '+Math.floor(item.seconds/60)+' min',()=>bindResumeMovie(item)),
        integrationButton('Remover posição',async ()=>{
          try {await api('DELETE',integrationsUrl+'/resume/'+item.imdb);if(list.isConnected) openResume();}
          catch(e) {toast(e.message);}
        }));
      list.append(row);
    }
  } catch(e) {list.textContent=e.message;}
}
$('bResume').onclick=openResume;

async function openPrivateAddons(back = null) {
  const backButton = typeof back === 'function' ? '<button id="privateAddonBack" class="sec" type="button">Voltar</button>' : '';
  const bindBack = () => { if ($('privateAddonBack')) $('privateAddonBack').onclick=back; };
  if (!AUTH.user) {
    modal('<h3>Meus add-ons</h3><p>Entre na sua conta do CineSofá para gerenciar seus add-ons.</p>' + backButton);
    bindBack();
    return;
  }
  modal('<h3>Meus add-ons</h3>' + backButton + '<form id="privateAddonForm" class="source-form"><label>Endereço de instalação<input name="manifest" type="password" maxlength="2048" placeholder="https://v3-cinemeta.strem.io/manifest.json" required autocomplete="off" spellcheck="false"></label>' +
    '<p class="small" id="addonHosts"></p><button>Adicionar ao meu perfil</button>' + integrationStatus + '</form><div id="privateAddonList" class="source-form"></div>');
  bindBack();
  const form=$('privateAddonForm'),status=form.querySelector('[role=status]'),results=$('privateAddonList');
  const uid=AUTH.user.id;
  const active=()=>form.isConnected && AUTH.user?.id===uid;
  async function refresh() {
    const [settings,{items}]=await Promise.all([getIntegrationSettings(),getIntegration('/addons')]);
    if (!active()) return;
    $('addonHosts').textContent='Provedores disponíveis: ' + settings.addonHosts.join(', ');
    results.replaceChildren();
    for (const addon of items) {
      const row=document.createElement('div');
      row.className='evbtns';
      row.append(integrationButton(addon.name + ' · ' + addon.host,()=>viewAddon(addon, back)),
        integrationButton('Remover ' + addon.name,async ()=>{
          try {
            await api('DELETE',integrationsUrl + '/addons/' + addon.id);
            await refresh();
          } catch(e) { setIntegrationMessage(status,e.message); }
        }));
      results.append(row);
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    button.disabled=true;
    status.textContent='Consultando manifesto…';
    try {
      await api('POST',integrationsUrl + '/addons',{manifest:form.elements.manifest.value.trim()});
      form.elements.manifest.value='';
      setIntegrationMessage(status,'Add-on instalado no seu perfil.');
      await refresh();
    } catch(e) { setIntegrationMessage(status,e.message); }
    finally { button.disabled=false; }
  };
  try { await refresh(); } catch(e) { setIntegrationMessage(status,e.message); }
}
async function viewAddon(addon, back = null) {
  if (!AUTH.user) return;
  modal('<h3>' + esc(addon.name) + '</h3><button id="addonReturn" class="sec" type="button">Meus add-ons</button><div id="addonView" class="source-form">' +
    integrationStatus + '<div class="evbtns" data-addon-tools></div><div class="source-form" data-addon-results></div></div>');
  $('addonReturn').onclick=()=>openPrivateAddons(back);
  const root=$('addonView'),status=root.querySelector('[role=status]'),tools=root.querySelector('[data-addon-tools]'),results=root.querySelector('[data-addon-results]');
  const path='/addons/' + addon.id, uid=AUTH.user.id;
  const active=()=>root.isConnected && AUTH.user?.id===uid;
  let seq=0;
  async function load(resource, type, id) {
    const serial=++seq;
    results.replaceChildren();
    status.textContent='Consultando ' + addon.name + '…';
    try {
      const data=await getIntegration(path,{resource,type,id});
      if (!active() || seq!==serial) return;
      if (resource==='meta') {
        setIntegrationMessage(status,data.item ? [data.item.name,data.item.year,data.item.description].filter(Boolean).join(' · ') : 'Detalhes indisponíveis.');
        return;
      }
      status.textContent=data.items.length ? '' : 'Nenhum resultado.';
      for (const item of data.items) {
        if (resource==='subtitles') {
          const link=document.createElement('a');
          link.href=item.url;
          link.target='_blank'; link.rel='noopener noreferrer';
          link.textContent='Abrir legenda · ' + (item.language || 'Idioma não informado');
          results.append(link);
        } else {
          results.append(integrationButton([item.name,item.year].filter(Boolean).join(' · '),()=>load('meta',type,item.id)));
        }
      }
    } catch(e) { if (active() && seq===serial) setIntegrationMessage(status,e.message); }
  }
  try {
    const {catalogs,subtitles}=await getIntegration(path);
    if (!active()) return;
    status.textContent=catalogs.length || subtitles ? '' : 'Este manifesto não oferece catálogos ou legendas compatíveis.';
    for (const c of catalogs) tools.append(integrationButton(c.name,()=>load('catalog',c.type,c.id)));
    if (subtitles) {
      const form=document.createElement('form');
      form.className='source-form';
      form.innerHTML='<label>Código IMDb para legenda<input name="imdb" required placeholder="tt0816692 ou tt0944947:1:1" pattern="tt[0-9]{7,10}(:[0-9]{1,3}:[0-9]{1,4})?"></label><button>Buscar legenda</button>';
      form.onsubmit=e=>{
        e.preventDefault();
        const id=form.elements.imdb.value;
        load('subtitles',id.includes(':')?'series':'movie',id);
      };
      tools.append(form);
    }
  } catch(e) { if (active()) setIntegrationMessage(status,e.message); }
}

$('cineIntegrations').onclick=()=>openIntegrationHub();
const simklReturn = new URLSearchParams(location.search).get('simkl');
if (simklReturn) {
  const url = new URL(location.href);
  url.searchParams.delete('simkl');
  history.replaceState(history.state,'',url);
  openIntegrationHub(simklReturn==='connected' ? 'Conta Simkl vinculada.' : 'O vínculo do Simkl expirou ou foi cancelado.');
}
