/* Native device integrations: no additional SDK or media network traffic. */
(() => {
  const byId=id=>document.getElementById(id), room=byId('room'), video=byId('v'), shared=byId('s'), radio=byId('sofaRadioAudio'), toggle=byId('radioToggle');
  if(!room||!video||!radio)return;
  const inRoom=()=>!room.classList.contains('hide');
  const show=el=>el&&!el.classList.contains('hide');
  let lock=null,pending=false,failedAt=0,owner=null;
  const preferred=()=>{try{return localStorage.getItem('cs-wake-lock')!=='off'&&!isEconomy();}catch(_){return true;}};
  function playing(){
    if(!inRoom()||document.hidden||!preferred())return false;
    if(show(shared)&&shared.srcObject&&!shared.paused)return true;
    if(show(video)&&!video.paused&&!video.ended&&video.readyState>0)return true;
    if(show(byId('ytbox'))||show(byId('extbox'))){try{return ['yt','tw'].includes(mode)&&!!cur().p;}catch(_){}}
    return false;
  }
  async function syncWake(){
    if(!navigator.wakeLock)return;
    if(!playing()){
      if(lock){const old=lock;lock=null;await old.release().catch(()=>{});}
      return;
    }
    if(pending||lock&&!lock.released||Date.now()-failedAt<30000)return;
    pending=true;
    try{
      const granted=await navigator.wakeLock.request('screen');
      if(!playing()){await granted.release();return;}
      lock=granted;granted.addEventListener('release',()=>{if(lock===granted)lock=null;});
    }catch(_){failedAt=Date.now();}finally{pending=false;}
  }
  const session=navigator.mediaSession;
  const handlers=['play','pause','stop','seekbackward','seekforward','seekto'];
  function action(name, callback) {
    try { session.setActionHandler(name,callback); } catch (_) {}
  }
  const handlesVideo=()=>inRoom()&&show(video)&&mode==='v'&&!!video.currentSrc&&video.readyState>0&&!wantFile&&!currentSharer;
  const canControl=()=>handlesVideo()&&(!locked||isMod(sock.id));
  function seek(time) {
    if (!canControl()||!Number.isFinite(time)||!Number.isFinite(video.duration)||video.duration<=0) return;
    video.currentTime=Math.max(0,Math.min(video.duration,time));
  }
  function syncMedia() {
    if (!session||typeof MediaMetadata!=='function') return;
    const next=handlesVideo()?'video':!inRoom()&&(!radio.paused||owner==='radio')?'radio':null;
    if (next!==owner) {
      for (const name of handlers) action(name,null);
      try { session.setPositionState(); } catch (_) {}
      owner=next;
      const artwork=[{src:'/icon-512.png',sizes:'512x512',type:'image/png'}];
      if (owner==='video') {
        session.metadata=new MediaMetadata({title:'Filme da sala',artist:'CineSofá',artwork});
        action('play',()=>{if(canControl())video.play().catch(()=>{});});
        action('pause',()=>{if(canControl())video.pause();});
        action('stop',()=>{if(canControl())video.pause();});
        action('seekbackward',e=>seek(video.currentTime-(e.seekOffset??10)));
        action('seekforward',e=>seek(video.currentTime+(e.seekOffset??10)));
        action('seekto',e=>seek(e.seekTime));
      } else if (owner==='radio') {
        session.metadata=new MediaMetadata({title:'Trance (Instrumental)',artist:'Rádio Sofá',album:'Cine Sofá',artwork});
        action('play',()=>{if(!inRoom()&&radio.paused&&toggle.getAttribute('aria-pressed')!=='true')toggle.click();});
        action('pause',()=>{if(!inRoom()&&toggle.getAttribute('aria-pressed')==='true')toggle.click();});
        action('stop',()=>{if(!inRoom()&&toggle.getAttribute('aria-pressed')==='true')toggle.click();});
      } else session.metadata=null;
    }
    session.playbackState=owner==='video'?(video.paused||video.ended?'paused':'playing'):owner==='radio'?(radio.paused?'paused':'playing'):'none';
    if (owner==='video') {
      const {duration,currentTime,playbackRate}=video;
      try {
        if (Number.isFinite(duration)&&duration>0&&Number.isFinite(currentTime)&&playbackRate>0)
          session.setPositionState({duration,position:Math.max(0,Math.min(currentTime,duration)),playbackRate});
        else session.setPositionState();
      } catch (_) {}
    }
  }
  for(const el of [video,shared])for(const e of ['play','playing','pause','ended','emptied','loadedmetadata'])el.addEventListener(e,syncWake);
  for(const e of ['play','playing','pause','ended','emptied','loadedmetadata','durationchange','ratechange','seeked','timeupdate'])video.addEventListener(e,syncMedia);
  for(const e of ['play','playing','pause','ended','error'])radio.addEventListener(e,syncMedia);
  const observer=new MutationObserver(()=>{syncWake();syncMedia();});
  for(const el of [room,video,shared,byId('ytbox'),document.documentElement])if(el)observer.observe(el,{attributes:true,attributeFilter:['class','data-economy']});
  document.addEventListener('visibilitychange',()=>{failedAt=0;syncWake();});
  addEventListener('pagehide',()=>{if(lock){lock.release().catch(()=>{});lock=null;}});
  // Embed players sometimes have no local media events; inspect only in a visible room.
  setInterval(()=>{if(inRoom()&&!document.hidden)syncWake();},2500);
  window.CineDevice={syncWake};syncWake();syncMedia();
})();
