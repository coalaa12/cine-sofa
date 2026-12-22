/* Native device integrations: no additional SDK or media network traffic. */
(() => {
  const byId=id=>document.getElementById(id), room=byId('room'), video=byId('v'), shared=byId('s'), radio=byId('sofaRadioAudio'), toggle=byId('radioToggle');
  if(!room||!video||!radio)return;
  const inRoom=()=>!room.classList.contains('hide');
  const show=el=>el&&!el.classList.contains('hide');
  let lock=null,pending=false,failedAt=0,radioOwned=false;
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
  function syncRadio(){
    if(!navigator.mediaSession||typeof MediaMetadata!=='function')return;
    try{
      if(inRoom()){
        if(radioOwned){for(const action of ['play','pause','stop'])navigator.mediaSession.setActionHandler(action,null);navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';radioOwned=false;}
        return;
      }
      if(!radio.paused&&!radioOwned){
        navigator.mediaSession.metadata=new MediaMetadata({title:'Trance (Instrumental)',artist:'Rádio Sofá',album:'Cine Sofá',artwork:[{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]});
        const action=(name,fn)=>{try{navigator.mediaSession.setActionHandler(name,fn);}catch(_){}};
        action('play',()=>{if(!inRoom()&&radio.paused&&toggle.getAttribute('aria-pressed')!=='true')toggle.click();});
        action('pause',()=>{if(!inRoom()&&toggle.getAttribute('aria-pressed')==='true')toggle.click();});
        action('stop',()=>{if(!inRoom()&&toggle.getAttribute('aria-pressed')==='true')toggle.click();});
        radioOwned=true;
      }
      if(radioOwned)navigator.mediaSession.playbackState=radio.paused?'paused':'playing';
    }catch(_){}
  }
  for(const el of [video,shared])for(const e of ['play','playing','pause','ended','emptied','loadedmetadata'])el.addEventListener(e,syncWake);
  for(const e of ['play','playing','pause','ended','error'])radio.addEventListener(e,syncRadio);
  const observer=new MutationObserver(()=>{syncWake();syncRadio();});
  for(const el of [room,video,shared,byId('ytbox'),document.documentElement])if(el)observer.observe(el,{attributes:true,attributeFilter:['class','data-economy']});
  document.addEventListener('visibilitychange',()=>{failedAt=0;syncWake();});
  addEventListener('pagehide',()=>{if(lock){lock.release().catch(()=>{});lock=null;}});
  // Embed players sometimes have no local media events; inspect only in a visible room.
  setInterval(()=>{if(inRoom()&&!document.hidden)syncWake();},2500);
  window.CineDevice={syncWake};syncWake();syncRadio();
})();
