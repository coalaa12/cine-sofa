function freePlatformsHTML(type){
  const live=type==='tv';
  const links=live?[
    ['Pluto TV','https://pluto.tv/br/live-tv'],
    ['Plex','https://watch.plex.tv/pt-BR/live-tv'],
    ['Runtime','https://www.runtime.tv/pt-br/linear/runtime']
  ]:[
    ['Pluto TV','https://pluto.tv/br/on-demand'],
    ['Plex','https://watch.plex.tv/pt-BR/on-demand'],
    ['Mercado Play','https://play.mercadolivre.com.br/filtrar/gratuito'],
    ['Runtime','https://www.runtime.tv/pt-br/collections/destaques']
  ];
  return '<details class="watch-config"'+(live?'':' open')+'><summary>Plataformas gratuitas</summary><p class="small">Abrem no serviço oficial, sem sincronização com a sala. O catálogo e os anúncios dependem da plataforma e da região.</p><ul>'+links.map(([name,url])=>'<li><a href="'+url+'" target="_blank" rel="noopener noreferrer">'+name+'</a></li>').join('')+'</ul></details>';
}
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
    integrationStatus + '<div class="source-form" data-addon-tools></div><div class="source-form" data-addon-results></div></div>');
  $('addonReturn').onclick=()=>openPrivateAddons(back);
  const root=$('addonView'),status=root.querySelector('[role=status]'),tools=root.querySelector('[data-addon-tools]'),results=root.querySelector('[data-addon-results]');
  const path='/addons/' + addon.id, uid=AUTH.user.id, openedRoom=room;
  const active=()=>root.isConnected && AUTH.user?.id===uid && !$('modal').matches('.hide,.out');
  const roomActive=()=>active()&&roomReady&&room===openedRoom;
  let seq=0,streams=false;
  function begin(message){results.replaceChildren();status.textContent=message;return ++seq;}
  async function showStreams(type,id,restore){
    const serial=begin('Buscando fontes compatíveis…');
    try{
      const {items}=await getIntegration(path,{resource:'stream',type,id});
      if(!active()||seq!==serial)return;
      status.textContent=items.length?'Selecione uma fonte que você tem autorização para compartilhar.':'Nenhuma fonte HTTPS direta disponível para este vídeo.';
      for(const item of items){
        const url=CineSources.direct(item.url);
        if(!url||!roomActive())continue;
        results.append(integrationButton(item.name,event=>{
          if(!roomActive()||!confirm('Você possui autorização para compartilhar esta transmissão com os participantes da sala?'))return;
          const button=event.currentTarget;
          submitRoomSource({kind:'url',url,...(type==='tv'?{live:true}:{})},false,status,button);
        }));
      }
    }catch(e){if(active()&&seq===serial)setIntegrationMessage(status,e.message);}
    if(active()&&seq===serial)results.append(integrationButton('Voltar',restore));
  }
  async function showDetails(type,item,restore){
    const serial=begin('Consultando detalhes…');
    let info=item, videos=[];
    try{
      const data=await getIntegration(path,{resource:'meta',type,id:item.id});
      if(!active()||seq!==serial)return;
      info=data.item||item; videos=data.videos||[];
    }catch(e){if(!active()||seq!==serial)return;}
    status.textContent=[info.name,info.year,info.description].filter(Boolean).join(' · ');
    if(streams&&roomActive()){
      if(type==='tv'||type==='movie'||(!videos.length&&type==='other')){
        results.append(integrationButton(type==='tv'?'Abrir canal ao vivo':'Buscar fontes',()=>showStreams(type,item.id,()=>showDetails(type,item,restore))));
      }else if(videos.length){
        const filter=document.createElement('input');filter.placeholder='Filtrar episódios…';filter.setAttribute('aria-label','Filtrar episódios');
        const list=document.createElement('div');list.className='source-form';
        const render=()=>{list.replaceChildren();const term=filter.value.toLocaleLowerCase('pt-BR');for(const v of videos){const label=[v.season!==null&&v.episode!==null?'T'+v.season+' E'+v.episode:'',v.name].filter(Boolean).join(' · ');if(label.toLocaleLowerCase('pt-BR').includes(term))list.append(integrationButton(label,()=>showStreams(type,v.id,()=>showDetails(type,item,restore))));}};
        filter.oninput=render;results.append(filter,list);render();
      }
    }
    results.append(integrationButton('Voltar ao catálogo',restore));
  }
  function catalogPanel(c){
    ++seq;status.textContent='';results.replaceChildren();tools.replaceChildren();
    tools.append(integrationButton('Todos os catálogos',showCatalogs));
    const form=document.createElement('form');form.className='source-form';form.innerHTML='<label>Pesquisar neste catálogo<input name="term" placeholder="Título ou canal" maxlength="80" autocomplete="off"></label>';
    const term=form.elements.term;term.required=!!c.searchRequired;
    let genre;
    if(c.genres?.length){
      const label=document.createElement('label');label.textContent='Categoria';genre=document.createElement('select');genre.name='genre';
      if(!c.genreRequired)genre.add(new Option('Todas',''));for(const value of c.genres)genre.add(new Option(value,value));label.append(genre);form.append(label);
    }
    const submit=document.createElement('button');submit.textContent='Buscar';form.append(submit);tools.append(form);
    let shown=[],next=null;
    const norm=v=>v.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    function render(){
      ++seq;submit.disabled=false;results.replaceChildren();const q=norm(term.value.trim()),items=shown.filter(x=>c.search||!q||norm(x.name).includes(q));
      status.textContent=items.length?items.length+' título(s) nesta lista.':'Nenhum resultado nesta lista.';
      for(const item of items)results.append(integrationButton([item.name,item.year].filter(Boolean).join(' · '),()=>showDetails(c.type,item,render)));
      if(next!==null&&next<=5000)results.append(integrationButton('Carregar mais',()=>loadPage(next)));
    }
    async function loadPage(skip=0){
      const serial=begin('Buscando catálogo…');submit.disabled=true;
      try{
        const data=await getIntegration(path,{resource:'catalog',type:c.type,id:c.id,...(c.search&&term.value.trim()?{search:term.value.trim()}:{}),...(genre?.value?{genre:genre.value}:{}),...(skip?{skip}: {})});
        if(!active()||seq!==serial)return;
        shown=skip?[...shown,...data.items].filter((v,i,a)=>a.findIndex(x=>x.id===v.id)===i).slice(0,500):data.items;
        next=data.next>skip&&shown.length<500?data.next:null;render();
      }catch(e){if(active()&&seq===serial)setIntegrationMessage(status,e.message);}
      finally{if(active()&&seq===serial)submit.disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();loadPage();};
    if(!c.searchRequired)loadPage();else term.focus();
  }
  let catalogs=[],subtitles=false;
  function showCatalogs(){
    ++seq;tools.replaceChildren();results.replaceChildren();status.textContent=catalogs.length||subtitles?'Escolha um catálogo.':'Este add-on não oferece catálogos ou legendas compatíveis.';
    if(addon.host==='veyra.shardweb.app'&&roomActive())tools.append(integrationButton('Abrir Veyra (endereço pessoal neste navegador)',()=>openAddonSearch(null)));
    for(const c of catalogs)tools.append(integrationButton(c.name+(c.type==='tv'?' · Ao vivo':''),()=>catalogPanel(c)));
    if(subtitles){
      const form=document.createElement('form');form.className='source-form';
      form.innerHTML='<label>Código IMDb para legenda<input name="imdb" required placeholder="tt0816692 ou tt0944947:1:1" pattern="tt[0-9]{7,10}(:[0-9]{1,3}:[0-9]{1,4})?"></label><button>Buscar legenda</button>';
      form.onsubmit=async e=>{
        e.preventDefault();const id=form.elements.imdb.value,serial=begin('Buscando legendas…');
        try{const data=await getIntegration(path,{resource:'subtitles',type:id.includes(':')?'series':'movie',id});if(!active()||seq!==serial)return;status.textContent=data.items.length?'Escolha uma legenda.':'Nenhuma legenda disponível.';for(const item of data.items){const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Abrir legenda · '+(item.language||'Idioma não informado');results.append(link);}}catch(e){if(active()&&seq===serial)setIntegrationMessage(status,e.message);}
      };tools.append(form);
    }
  }
  try {const data=await getIntegration(path);if(!active())return;catalogs=data.catalogs||[];subtitles=data.subtitles;streams=!!data.streams;showCatalogs();}
  catch(e){if(active())setIntegrationMessage(status,e.message);}
}

// Only confirmed publisher-provided embeds can be selected as a room source.
function watchNav(active){
  return '<nav class="watch-nav" aria-label="O que assistir">'+[['movie','Filmes'],['series','Séries'],['tv','TV ao vivo']].map(([id,label])=>'<button type="button" data-watch-tab="'+id+'" aria-pressed="'+(id===active)+'">'+label+'</button>').join('')+'</nav><div class="watch-tools"><button type="button" class="watch-aux" data-watch-tab="addons">Meus add-ons ↗</button></div>';
}
function bindWatchNav(active,action){
  $('mbody').querySelectorAll('[data-watch-tab]').forEach(button=>button.onclick=()=>{if(button.dataset.watchTab!==active)action(button.dataset.watchTab);});
}
function watchFromTV(next,back,draft={}){
  if(next==='addons')openPrivateAddons(back);
  else if(next==='movie'||next==='series')openAddonSearch(null,{...draft,type:next,selected:null});
}
function tvSourceNav(active){
  return '<div class="watch-source" aria-label="Fonte de TV"><button type="button" class="sec" id="watchPublicTV" aria-pressed="'+(active==='public')+'">Canais oficiais</button><button type="button" class="sec" id="watchPrivateTV" aria-pressed="'+(active==='veyra')+'">Veyra</button></div>';
}
function openVeyraTVConnect(back,draft={},force=false){
  const address=veyraManifest||savedVeyraAddress();
  if(address&&!force)return openVeyraTV(address,back,draft);
  modal('<h3>Assistir</h3>'+watchNav('tv')+tvSourceNav('veyra')+'<form id="tvConnectForm" class="source-form"><label>Endereço pessoal do Veyra<input name="address" type="password" maxlength="2048" required autocomplete="off" spellcheck="false"></label><label class="veyra-tv-fav"><input name="save" type="checkbox">Salvar neste navegador</label><a href="https://veyra.shardweb.app/" target="_blank" rel="noopener noreferrer">Obter endereço no Veyra</a><button type="submit">Abrir canais</button><p class="err" role="alert"></p></form>');
  const official=()=>openOfficialTV(back,draft);
  $('watchPublicTV').onclick=official;
  bindWatchNav('tv',next=>watchFromTV(next,()=>openVeyraTVConnect(back,draft),draft));
  const form=$('tvConnectForm');
  if(address)form.elements.address.value=address.href;
  form.elements.save.checked=!!savedVeyraAddress();
  form.onsubmit=e=>{
    e.preventDefault();
    const error=form.querySelector('[role=alert]');
    try{
      const address=parseVeyraManifest(form.elements.address.value);veyraManifest=address;
      if(form.elements.save.checked){try{localStorage.setItem(VEYRA_ADDRESS_KEY,address.href);}catch{toast('Endereço disponível somente nesta aba.');}}
      openVeyraTV(address,back,draft);
    }catch(e){error.textContent=e.message;}
  };
}
function openOfficialTV(back,draft={}){
  const openedRoom=room;
  modal('<h3>Assistir</h3>'+watchNav('tv')+tvSourceNav('public')+freePlatformsHTML('tv')+'<div id="officialTVPanel" class="source-form"><div class="watch-filter"><label>Buscar canal<input id="officialTVSearch" type="search" placeholder="Ex.: Cultura, esportes…" maxlength="80" autocomplete="off"></label><label>Categoria<select id="officialTVCategory"><option value="">Todas</option></select></label></div><label class="veyra-tv-fav"><input type="checkbox" id="officialTVRoomOnly">Somente canais que abrem na sala</label><p class="watch-tv-count" id="officialTVCount" aria-live="polite"></p><div id="officialTVResults" class="watch-tv-list"></div><p id="officialTVStatus" class="small" role="status"></p><button id="officialTVMore" type="button" class="sec hide">Tentar carregar mais canais</button></div>');
  const returnHere=()=>openOfficialTV(back,draft);
  $('watchPrivateTV').onclick=()=>openVeyraTVConnect(back,draft);
  bindWatchNav('tv',next=>watchFromTV(next,returnHere,draft));
  const panel=$('officialTVPanel'),search=$('officialTVSearch'),category=$('officialTVCategory'),results=$('officialTVResults'),more=$('officialTVMore'),status=$('officialTVStatus'),count=$('officialTVCount'),roomOnly=$('officialTVRoomOnly');
  const active=()=>panel.isConnected&&roomReady&&room===openedRoom&&!$('modal').matches('.hide,.out');
  const norm=v=>String(v).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  let entries=[...CineSources.tvChannels];
  let programming;
  const inRoom = item => Boolean(item.embed || item.stream);
  function renderProgramming() {
    const guide = results.querySelector('[data-tv-programming]');
    if (!guide) return;
    guide.replaceChildren();
    if (!programming?.now) {
      const message = document.createElement('small');
      message.textContent = programming === undefined ? 'Consultando programação…' : 'Programação atual indisponível.';
      guide.append(message);
      return;
    }
    for (const [label, program] of [['Agora', programming.now], ['A seguir', programming.next]]) {
      if (!program) continue;
      const line = document.createElement('small');
      line.textContent = label + ' · ' + program.time + ' · ' + program.title;
      guide.append(line);
    }
  }
  const pageKey=value=>{try{const u=new URL(value);return u.origin+u.pathname.replace(/\/+$/,'');}catch{return '';}};
  function refreshCategories(){
    const selected=category.value;category.replaceChildren(new Option('Todas',''));for(const name of [...new Set(entries.map(x=>x.category))].sort((a,b)=>a.localeCompare(b,'pt-BR')))category.add(new Option(name,name));category.value=[...category.options].some(o=>o.value===selected)?selected:'';
  }
  function render(){
    results.replaceChildren();const q=norm(search.value),items=entries.filter(x=>(!roomOnly.checked||inRoom(x))&&(!category.value||x.category===category.value)&&(!q||norm(x.name+' '+x.category).includes(q))).sort((a,b)=>Number(inRoom(b))-Number(inRoom(a))||a.name.localeCompare(b.name,'pt-BR'));
    count.textContent=items.length+' '+(items.length===1?'canal':'canais');
    if(!items.length){const p=document.createElement('p');p.className='small';p.textContent='Nenhum canal encontrado.';results.append(p);}
    for(const item of items){
      const row=document.createElement('div');row.className='official-tv-row';
      const info=document.createElement('div');const name=document.createElement('b');name.textContent=item.name;
      const detail=document.createElement('small');detail.textContent=item.category+(inRoom(item)?' · Na sala':item.provider?' · Por assinatura':item.scheduled?' · Transmissões por horário':' · Site oficial');info.append(name,detail);row.append(info);
      if (item.liveGuide) {
        const guide = document.createElement('div');
        guide.dataset.tvProgramming = '';
        info.append(guide);
      }
      if (item.guide) {
        const link = document.createElement('a');
        link.href = item.guide;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Ver programação';
        link.setAttribute('aria-label', 'Ver programação da ' + item.name);
        info.append(link);
      }
      if(inRoom(item)){
        const b=integrationButton('Assistir na sala',event=>{if(active())submitRoomSource({kind:'official-tv',id:item.id},false,status,event.currentTarget);});row.append(b);
      }else{
        const link=document.createElement('a');link.href=item.website;link.target='_blank';link.rel='noopener noreferrer';link.textContent=item.provider?'Abrir na '+item.provider+' ↗':item.scheduled?'Ver transmissões ↗':'Abrir emissora ↗';row.append(link);
      }
      results.append(row);
    }
    renderProgramming();
  }
  search.oninput=render;category.onchange=render;roomOnly.onchange=render;
  async function loadDirectory(){
    more.disabled=true;status.textContent='Carregando mais canais públicos…';
    try{
      const data=await api('GET','/api/integrations/iptv-directory');
      if(!active())return;
      for(const item of data.items||[]){
        if(typeof item.name!=='string'||typeof item.category!=='string'||entries.some(x=>norm(x.name).replace(/\s+/g,' ')===norm(item.name).replace(/\s+/g,' ')||pageKey(x.website)===pageKey(item.website)))continue;
        let u;try{u=new URL(item.website);}catch{continue;}
        if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)continue;
        entries.push({id:'iptv-'+item.id,name:item.name,category:item.category,website:u.href,scheduled:!!item.scheduled});
      }
      refreshCategories();render();more.classList.add('hide');status.textContent='';
    }catch(e){if(active()){status.textContent='Não foi possível carregar a lista complementar. Os canais principais continuam disponíveis.';more.disabled=false;more.classList.remove('hide');}}
  }
  more.onclick=loadDirectory;
  refreshCategories();render();loadDirectory();
  async function loadProgramming() {
    try {
      const response = await fetch('/api/integrations/tv-programming');
      programming = response.ok ? await response.json() : null;
    } catch {
      programming = null;
    }
    if (active()) renderProgramming();
  }
  loadProgramming();
}
async function openVeyraTV(address, back,draft={}) {
  const openedRoom=room;
  modal('<h3>Assistir</h3>'+watchNav('tv')+tvSourceNav('veyra')+'<form id="veyraTVForm" class="source-form"><p class="small">Apenas transmissões autorizadas e compatíveis com o navegador. Canais privados não serão compartilhados na sala.</p><label>Catálogo<select name="catalog"></select></label><label>Categoria<select name="genre"></select></label><label>Buscar canal<input name="term" maxlength="80" autocomplete="off" placeholder="Nome do canal"></label><button type="submit">Buscar canais</button><label class="veyra-tv-fav"><input type="checkbox" name="favorites"> Mostrar favoritos</label><p class="small" role="status"></p><div class="source-form" data-tv-results></div></form>');
  $('watchPublicTV').onclick=()=>openOfficialTV(back,draft);
  bindWatchNav('tv',next=>watchFromTV(next,()=>openVeyraTV(address,back,draft),draft));
  const form=$('veyraTVForm'),{catalog,genre,term,favorites}=form.elements,status=form.querySelector('[role=status]'),results=form.querySelector('[data-tv-results]'),submit=form.querySelector('button[type=submit]');
  const active=()=>form.isConnected&&roomReady&&room===openedRoom&&!$('modal').matches('.hide,.out');
  const get=async url=>{
    let r;try{r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(12000)});}catch{throw Error('O Veyra não respondeu à consulta no navegador.');}
    if(!r.ok)throw Error(r.status===401||r.status===403?'Confira seu endereço pessoal do Veyra.':r.status===429?'Limite de consultas. Tente novamente em instantes.':'Catálogo indisponível no Veyra.');
    const body=await r.text();if(body.length>1500000)throw Error('A resposta do catálogo é muito grande.');try{return JSON.parse(body);}catch{throw Error('Resposta inválida do Veyra.');}
  };
  const key='cs-veyra-tv-favorites-v1';let saved=[];
  try{const value=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(value))saved=value.filter(x=>CineStremio.validPart(x?.id)&&typeof x.name==='string').slice(0,100);}catch{}
  const isFavorite=id=>saved.some(x=>x.id===id);
  function toggle(item){saved=isFavorite(item.id)?saved.filter(x=>x.id!==item.id):[...saved,{id:item.id,name:item.name}].slice(-100);try{localStorage.setItem(key,JSON.stringify(saved));}catch{toast('Não foi possível salvar o favorito neste navegador.');}render();}
  const norm=v=>v.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let lists=[],items=[],next=null,seq=0,description=null,displayLimit=50,busy=false;
  const sourceResults=new Map();
  const channelKey=item=>norm(item.name).replace(/\s+/g,' ').trim();
  async function choose(item){
    if(busy)return;busy=true;const serial=++seq;submit.disabled=true;results.replaceChildren();status.textContent='Buscando fontes do canal…';
    try{
      const {streams,blocked=0,total=0,reasons={}}=await lookupVeyra(address,'tv',item.id);
      if(!active()||seq!==serial)return;
      status.textContent=streams.length?item.name+' · '+streams.length+' fonte(s) para tentar'+(blocked?' · '+blocked+' incompatível(is)':'')+'. Fontes privadas não são compartilhadas.':total?'Nenhuma fonte retornada pôde ser aberta pelo navegador.':'O Veyra não devolveu nenhuma fonte para este canal.';
      if(blocked){
        const names={headers:'Cabeçalhos especiais exigidos',external:'Página externa (não é vídeo direto)',noVideo:'Sem URL de vídeo direta',invalid:'Endereço incompatível',protocol:'Protocolo diferente de HTTPS',format:'Formato não suportado'};
        const diag=document.createElement('p');diag.className='small';diag.textContent=Object.entries(reasons).map(([key,value])=>(names[key]||'Incompatível')+': '+value).join(' · ');
        if(diag.textContent)results.append(diag);
      }
      const seenSources=new Set();
      const priority=source=>({ready:0,slow:2,failed:3}[sourceResults.get(source.url)]??1);
      for(const source of [...streams].sort((a,b)=>priority(a)-priority(b))){
        if(seenSources.has(source.url))continue;seenSources.add(source.url);
        if(source.privatePlayback){
          const label=()=>source.name+' · Testar neste aparelho'+(sourceResults.get(source.url)==='ready'?' · Reproduziu neste aparelho':sourceResults.get(source.url)==='failed'?' · Falhou neste aparelho':sourceResults.get(source.url)==='slow'?' · Demorou a responder':source.webHint?' · Compatibilidade a confirmar':'');
          const button=integrationButton(label(),event=>{
            if(!active())return;
            playVeyraPrivateVideo(source.url,form,event.currentTarget,true,null,outcome=>{
              sourceResults.set(source.url,outcome);if(button.isConnected)button.textContent=label();
            });
          });results.append(button);
        }else{
          // Only recognized video files without tokens are eligible for room playback.
          const url=CineStremio.publicStreams({streams:[{url:source.url,name:source.name}]},address)[0]?.url;
          if(!url)continue;
          results.append(integrationButton(source.name+' · Assistir na sala',event=>{
            if(!active()||!confirm('Você possui autorização para compartilhar este canal com os participantes da sala?'))return;
            submitRoomSource({kind:'url',url,live:true},false,status,event.currentTarget);
          }));
        }
      }
      if(!streams.length){results.append(integrationButton('Tentar novamente',()=>choose(item)),integrationButton('Ver canais oficiais',()=>openOfficialTV(back,draft)));}
    }catch(e){if(active()&&seq===serial){status.textContent=e.message;results.append(integrationButton('Tentar novamente',()=>choose(item)),integrationButton('Ver canais oficiais',()=>openOfficialTV(back,draft)));}}
    finally{if(active()&&seq===serial){busy=false;submit.disabled=false;results.append(integrationButton('Voltar aos canais',render));}}
  }
  function render(){
    ++seq;busy=false;results.replaceChildren();const q=norm(term.value.trim()),c=lists[Number(catalog.value)];
    let visible=(favorites.checked?saved:items).filter(x=>!q||(!favorites.checked&&c?.search)||norm(x.name).includes(q));
    status.textContent=visible.length?visible.length+' canal(is) na lista.':'Nenhum canal nesta lista.';
    for(const item of visible.slice(0,displayLimit)){
      const row=document.createElement('div');row.className='tv-channel-row';const tune=integrationButton(item.name,()=>choose(item));const star=integrationButton(isFavorite(item.id)?'★':'☆',()=>toggle(item));star.setAttribute('aria-label',(isFavorite(item.id)?'Remover dos favoritos: ':'Favoritar: ')+item.name);row.append(tune,star);results.append(row);
    }
    if(visible.length>displayLimit)results.append(integrationButton('Mostrar mais canais',()=>{displayLimit+=50;render();}));
    else if(!favorites.checked&&next!==null&&next<=5000)results.append(integrationButton('Carregar mais canais',()=>{displayLimit+=50;load(next);}));
    submit.disabled=false;
  }
  async function load(skip=0){
    if(!active())return;if(favorites.checked){render();return;}
    if(!skip)displayLimit=50;const c=lists[Number(catalog.value)];if(!c)return;
    const extra=CineStremio.extras(c,{search:c.search?term.value:'',genre:genre.value,skip});
    if(!extra){++seq;busy=false;submit.disabled=false;results.replaceChildren();status.textContent='Informe a pesquisa ou categoria obrigatória.';return;}
    const serial=++seq;busy=true;submit.disabled=true;status.textContent='Buscando canais…';results.replaceChildren();
    try{
      const data=await get(CineStremio.resourceURL(address,'catalog','tv',c.id,extra));if(!active()||seq!==serial)return;
      const raw=Array.isArray(data?.metas)?data.metas:[],page=raw.slice(0,500).map(CineStremio.meta).filter(x=>x?.name&&(!x.type||x.type==='tv'));
      const previous=skip?items.length:0,ids=new Set(),names=new Set();
      items=(skip?[...items,...page]:page).filter(x=>{const name=channelKey(x);if(ids.has(x.id)||names.has(name))return false;ids.add(x.id);names.add(name);return true;}).slice(0,500);
      next=c.skip&&raw.length&&items.length>previous&&items.length<500&&skip+raw.length<=5000?skip+raw.length:null;render();
    }catch(e){if(active()&&seq===serial){status.textContent=e.message;results.append(integrationButton('Tentar novamente',()=>load(skip)));if(skip&&items.length)results.append(integrationButton('Voltar à lista carregada',render));}}
    finally{if(active()&&seq===serial){busy=false;submit.disabled=false;}}
  }
  function changeCatalog(){
    const c=lists[Number(catalog.value)];genre.replaceChildren();if(!c)return;
    if(!c.genreRequired)genre.add(new Option('Todas',''));for(const option of c.genres)genre.add(new Option(option,option));genre.disabled=!c.genres.length;term.required=c.searchRequired;items=[];next=null;displayLimit=50;busy=false;
    if(c.searchRequired&&!term.value.trim()){++seq;results.replaceChildren();status.textContent='Digite o nome do canal e clique em Buscar.';submit.disabled=false;}else load();
  }
  catalog.onchange=changeCatalog;genre.onchange=()=>load();favorites.onchange=()=>{displayLimit=50;favorites.checked?render():load();};term.oninput=()=>{displayLimit=50;const c=lists[Number(catalog.value)];if(favorites.checked||!c?.search)render();else{++seq;busy=false;submit.disabled=false;results.replaceChildren();status.textContent='Clique em Buscar canais para atualizar a pesquisa.';}};form.onsubmit=e=>{e.preventDefault();load();};
  submit.disabled=true;status.textContent='Consultando catálogos do seu Veyra…';
  try{
    description=CineStremio.describe(await get(address));if(!active())return;
    lists=description?.catalogs.filter(c=>c.type==='tv')||[];
    if(!lists.length){status.textContent='Seu endereço não anunciou um catálogo TV ao vivo compatível. Confira as configurações do Veyra.';results.append(integrationButton('Revisar endereço',()=>openVeyraTVConnect(back,draft,true)),integrationButton('Ver canais oficiais',()=>openOfficialTV(back,draft)));return;}
    for(let i=0;i<lists.length;i++)catalog.add(new Option(lists[i].name,String(i)));changeCatalog();
  }catch(e){if(active()){status.textContent=e.message;results.append(integrationButton('Tentar novamente',()=>openVeyraTV(address,back,draft)),integrationButton('Revisar endereço',()=>openVeyraTVConnect(back,draft,true)),integrationButton('Ver canais oficiais',()=>openOfficialTV(back,draft)));}}
}

$('cineIntegrations').onclick=()=>openIntegrationHub();
const simklReturn = new URLSearchParams(location.search).get('simkl');
if (simklReturn) {
  const url = new URL(location.href);
  url.searchParams.delete('simkl');
  history.replaceState(history.state,'',url);
  openIntegrationHub(simklReturn==='connected' ? 'Conta Simkl vinculada.' : 'O vínculo do Simkl expirou ou foi cancelado.');
}
