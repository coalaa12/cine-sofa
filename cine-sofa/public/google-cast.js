const castButton = $('bGoogleCast');
const castStatus = $('googleCastStatus');
const castCaptions = $('googleCastCaptions');
let castSetup, castMedia, castSource, castMute, castReady = false;
let castGeneration = 0;
const castTypes = {mp4:'video/mp4',webm:'video/webm',m3u8:'application/x-mpegURL',m4v:'video/mp4'};

function castVideo() {
  if (mode !== 'v' || curSrc?.kind !== 'url' || fileCast || currentSharer || stream || !v.currentSrc) return null;
  const url = new URL(curSrc.url,location.href);
  const type = castTypes[url.pathname.split('.').pop()?.toLowerCase()];
  return url.protocol==='https:' && !url.username && !url.password && type ? {url:url.href,type} : null;
}

function clearCastMedia(stop) {
  castGeneration++;
  const media = castMedia;
  castMedia=null;
  castSource=null;
  if (castMute!==undefined) {
    v.muted=castMute;
    castMute=undefined;
  }
  if (stop && media) media.stop(null,()=>{},()=>{});
  castCaptions.classList.add('hide');
  castCaptions.disabled=false;
  castCaptions.setAttribute('aria-pressed','false');
  castButton.textContent='Transmitir para a TV';
  castStatus.textContent='';
}
function stopCastIfChanged() {
  if (castSource && castVideo()?.url!==castSource) clearCastMedia(true);
}
function loadCastSdk() {
  if (castSetup) return castSetup;
  castSetup = new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Google Cast não respondeu neste navegador.')),9000);
    window.__onGCastApiAvailable=available=>{
      clearTimeout(timer);
      if (!available || !window.cast?.framework) return reject(Error('Google Cast indisponível neste navegador.'));
      const context=cast.framework.CastContext.getInstance();
      context.setOptions({receiverApplicationId:chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,autoJoinPolicy:chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED});
      context.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED,e=>{
        if (e.sessionState===cast.framework.SessionState.SESSION_ENDED) clearCastMedia(false);
      });
      castReady=true;
      resolve(context);
    };
    const script=document.createElement('script');
    script.src='https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.onerror=()=>{clearTimeout(timer);reject(Error('Não foi possível carregar o Google Cast.'));};
    document.head.append(script);
  }).catch(e=>{castSetup=null;throw e;});
  return castSetup;
}
castButton.onclick=async ()=>{
  if (castReady && castSource) {
    cast.framework.CastContext.getInstance().endCurrentSession(true);
    clearCastMedia(false);
    return;
  }
  const source=castVideo();
  if (!source) {
    castStatus.textContent='Abra um vídeo direto HTTPS em MP4, WebM ou HLS para transmitir.';
    return;
  }
  const generation=++castGeneration;
  castButton.disabled=true;
  castStatus.textContent='Procurando dispositivos Google Cast…';
  try {
    const context=await loadCastSdk();
    if (!context.getCurrentSession()) await context.requestSession();
    const session=context.getCurrentSession();
    if (!session || generation!==castGeneration || castVideo()?.url!==source.url) return;
    const media=new chrome.cast.media.MediaInfo(source.url,source.type);
    const caption=roomCaption;
    if (caption) {
      const track=new chrome.cast.media.Track(1,chrome.cast.media.TrackType.TEXT);
      track.trackContentId=caption.url;
      track.trackContentType='text/vtt';
      track.subtype=chrome.cast.media.TextTrackType.SUBTITLES;
      track.name=caption.name || 'Legenda da sala';
      media.tracks=[track];
    }
    const request=new chrome.cast.media.LoadRequest(media);
    if (caption) request.activeTrackIds=[1];
    request.currentTime=v.currentTime || 0;
    request.autoplay=!v.paused;
    await session.loadMedia(request);
    if (generation!==castGeneration || castVideo()?.url!==source.url) {
      session.getMediaSession()?.stop(null,()=>{},()=>{});
      castStatus.textContent='';
      return;
    }
    castMedia=session.getMediaSession();
    if (!castMedia) throw Error('A TV não abriu o vídeo.');
    castSource=source.url;
    castMute=v.muted;
    v.muted=true;
    castButton.textContent='Parar transmissão para a TV';
    castStatus.textContent='Na TV. Use os controles do CineSofá para pausar ou avançar.';
    castCaptions.classList.toggle('hide',!caption);
    castCaptions.setAttribute('aria-pressed',String(!!caption));
    castMedia.addUpdateListener(alive=>{
      if (!alive && generation===castGeneration) clearCastMedia(false);
    });
  } catch(e) {
    if (generation===castGeneration) {
      clearCastMedia(false);
      castStatus.textContent=e instanceof Error ? e.message : 'Seleção cancelada ou TV indisponível.';
    }
  } finally { castButton.disabled=false; }
};
castCaptions.onclick=()=>{
  const media=castMedia;
  if (!media || castCaptions.disabled) return;
  const enabled=castCaptions.getAttribute('aria-pressed')!=='true';
  castCaptions.disabled=true;
  media.editTracksInfo(new chrome.cast.media.EditTracksInfoRequest(enabled?[1]:[]),()=>{
    if (castMedia!==media) return;
    castCaptions.disabled=false;
    castCaptions.setAttribute('aria-pressed',String(enabled));
  },()=>{
    if (castMedia!==media) return;
    castCaptions.disabled=false;
    castStatus.textContent='A TV não conseguiu alterar a legenda.';
  });
};
function castCommand(action,request) {
  stopCastIfChanged();
  if (castMedia) castMedia[action](request,()=>{},()=>{
    if (castMedia) castStatus.textContent='A TV não aceitou o comando. Confira a conexão.';
  });
}
v.addEventListener('play',()=>castCommand('play',null));
v.addEventListener('pause',()=>castCommand('pause',null));
v.addEventListener('seeked',()=>{
  if (!castMedia) return;
  const seek=new chrome.cast.media.SeekRequest();
  seek.currentTime=v.currentTime;
  castCommand('seek',seek);
});
v.addEventListener('emptied',stopCastIfChanged);
sock.on('source',stopCastIfChanged);
sock.on('disconnect',()=>clearCastMedia(true));
