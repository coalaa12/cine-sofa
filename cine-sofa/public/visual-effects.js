/* Visual enhancements only. No playback, room or account state is changed. */
(() => {
  'use strict';
  const root = document.documentElement, reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = id => document.getElementById(id);
  const mode = () => reduced.matches ? 'off' : (root.dataset.motion || 'cinematic');
  const loaded = new Map();
  function loadScript(src) {
    if (!loaded.has(src)) loaded.set(src,new Promise((resolve,reject) => {
      const script=document.createElement('script');script.src=src;script.onload=resolve;
      script.onerror=()=>{script.remove();loaded.delete(src);reject(new Error('Falha ao carregar recurso visual'));};
      document.head.appendChild(script);
    }));
    return loaded.get(src);
  }
  function animate(element,frames,seconds,ease='ease-out') {
    if (!element || mode()==='off' || document.hidden) return;
    try {
      if (window.Motion?.animate) return Motion.animate(element,frames,{duration:seconds,ease});
      return element.animate(frames,{duration:seconds*1000,easing:ease==='ease-out'?'ease-out':'cubic-bezier(.16,1,.3,1)',...(element.parentElement?.classList.contains('cs-curtain')?{fill:'forwards'}:{})});
    } catch (_) { /* animation is optional; never block the UI */ }
  }
  let curtain=null, carousel=null, previousIndex=0, renderToken=0;
  let curtainTimer=0;
  const clearCurtain=()=>{clearTimeout(curtainTimer);curtain?.remove();curtain=null;};
  function prepareCurtain(){
    clearCurtain();if(mode()!=='cinematic'||document.hidden)return false;
    const stage=document.querySelector('#room .stage');if(!stage)return false;
    const cover=curtain=document.createElement('div');cover.className='cs-curtain cs-curtain-closing';cover.setAttribute('aria-hidden','true');
    const left=document.createElement('div'),right=document.createElement('div');left.className='cs-curtain-left';right.className='cs-curtain-right';cover.append(left,right);stage.append(cover);return true;
  }
  function entrance(){
    if(mode()!=='cinematic'||document.hidden){clearCurtain();return false;}
    if(!curtain&&!prepareCurtain())return false;
    curtain.classList.remove('cs-curtain-closing');curtain.classList.add('cs-curtain-opening');
    curtainTimer=setTimeout(clearCurtain,780);return true;
  }
  let leaving=false;
  function viewArrival(name){
    if(mode()==='off'||document.hidden)return;
    const view=$(name);if(!view)return;
    try{view.animate([{opacity:.55},{opacity:1}],{duration:mode()==='subtle'?140:260,easing:'cubic-bezier(.16,1,.3,1)'});}catch(_){}
  }
  function leave(done){
    if(leaving)return;leaving=true;
    try{sessionStorage.setItem('cs-lobby-return','1');}catch(_){}
    const view=$('room');if(mode()==='off'||!view||document.hidden){done();return;}
    try{view.animate([{opacity:1},{opacity:.15}],{duration:150,easing:'ease-in',fill:'forwards'});}catch(_){}
    setTimeout(done,150);
  }
  try{if(sessionStorage.getItem('cs-lobby-return')){sessionStorage.removeItem('cs-lobby-return');requestAnimationFrame(()=>viewArrival('lobby'));}}catch(_){}
  const seasons=new Set(['auto','off','natal','ano-novo','carnaval','junina','halloween']);
  function easter(year){
    const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;
    return Date.UTC(year,month-1,day);
  }
  function seasonFor(date){
    const month=date.getMonth()+1,day=date.getDate();
    if(month===12&&day<=25)return 'natal';
    if(month===12&&day>=26||month===1&&day<=2)return 'ano-novo';
    if(month===6&&day>=12&&day<=29)return 'junina';
    if(month===10&&day>=24)return 'halloween';
    const diff=(easter(date.getFullYear())-Date.UTC(date.getFullYear(),month-1,day))/86400000;
    if(diff>=47&&diff<=51)return 'carnaval';return 'off';
  }
  let seasonPref='auto';
  function setSeason(choice){
    seasonPref=seasons.has(choice)?choice:'auto';
    const selected=seasonPref==='auto'?seasonFor(new Date()):seasonPref;
    root.dataset.season=selected;return selected;
  }
  setInterval(()=>{if(!document.hidden&&seasonPref==='auto')setSeason('auto');},60000);
  // Native media only: one tiny canvas, no source fetching, no cross-origin bypass.
  const media=$('v'),stage=document.querySelector('#room .stage');
  let sampleTimer=0,blockedSource=null,lastSource='',lastColor=null,canvas,ctx;
  const sourceKey=()=>media?.currentSrc||media?.src||'';
  function clearLight(){if(stage){stage.style.removeProperty('--film-light');stage.removeAttribute('data-light-source');}lastColor=null;}
  function resetLight(){blockedSource=null;lastSource='';canvas=ctx=null;clearLight();}
  function sampleLight(){
    const room=$('room');
    if(!media||!stage||root.dataset.ambient!=='on'||reduced.matches||document.hidden||room?.classList.contains('hide')||media.classList.contains('hide')||media.paused||media.ended||media.readyState<2||!media.videoWidth){clearLight();return;}
    const source=sourceKey();if(source!==lastSource){resetLight();lastSource=source;}
    if(blockedSource===source)return;
    if(!canvas){canvas=document.createElement('canvas');canvas.width=16;canvas.height=9;ctx=canvas.getContext('2d',{willReadFrequently:true});}
    if(!ctx)return;
    try{
      ctx.drawImage(media,0,0,16,9);const px=ctx.getImageData(0,0,16,9).data;
      let r=0,g=0,b=0,w=0;
      for(let y=0;y<9;y++)for(let x=0;x<16;x++){
        if(y>1&&y<7&&x>2&&x<13)continue;
        const i=(y*16+x)*4,weight=Math.max(px[i],px[i+1],px[i+2])/255;
        if(weight<.09)continue;r+=px[i]*weight;g+=px[i+1]*weight;b+=px[i+2]*weight;w+=weight;
      }
      if(w<1){clearLight();return;}
      const next=[r/w,g/w,b/w];lastColor=lastColor?next.map((v,i)=>Math.round(lastColor[i]*.55+v*.45)):next.map(Math.round);
      stage.style.setProperty('--film-light','rgb('+lastColor.join(' ')+')');stage.dataset.lightSource='video';
    }catch(_){blockedSource=source;clearLight();canvas=ctx=null;}
  }
  function syncLight(){
    clearInterval(sampleTimer);sampleTimer=0;sampleLight();
    if(media&&!media.paused&&!media.ended&&!document.hidden&&root.dataset.ambient==='on'&&!reduced.matches)sampleTimer=setInterval(sampleLight,850);
  }
  if(media){for(const e of ['play','pause','ended','loadeddata','emptied'])media.addEventListener(e,()=>{if(e==='emptied'||e==='loadeddata')resetLight();syncLight();});new MutationObserver(syncLight).observe(media,{attributes:true,attributeFilter:['class']});}
  new MutationObserver(syncLight).observe(root,{attributes:true,attributeFilter:['data-ambient']});
  document.addEventListener('visibilitychange',()=>{syncLight();if(!document.hidden&&seasonPref==='auto')setSeason('auto');});
  reduced.addEventListener('change',syncLight);
  function message(element) {
    if (!element || mode()==='off' || document.hidden || !element.getClientRects().length) return;
    const room=document.getElementById('room');
    const motion=mode()==='cinematic' && !$('empty')?.classList.contains('hide') && !room?.classList.contains('hide');
    animate(element,motion?{opacity:[.72,1],transform:['translateY(4px)','translateY(0px)']}:{opacity:[.8,1]},.16);
  }
  function acknowledge(element) {
    if (!element || mode()==='off')return;
    animate(element,{opacity:[.82,1]},.14);
  }
  function syncMotion() {
    if (mode()!=='cinematic') clearCurtain();
    if(carousel?.swiper) carousel.swiper.params.speed=mode()==='off'?0:mode()==='subtle'?180:300;
  }
  reduced.addEventListener('change',syncMotion);

  new MutationObserver(syncMotion).observe(root,{attributes:true,attributeFilter:['data-motion']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearCurtain();});
  const buttonState=()=>{
    const c=carousel;if(!c)return;
    const {el,swiper}=c;
    const noPrev=swiper?swiper.isBeginning:el.scrollLeft<3;
    const noNext=swiper?swiper.isEnd:el.scrollLeft+el.clientWidth>=el.scrollWidth-3;
    $('catPrev').disabled=noPrev;$('catNext').disabled=noNext;
  };
  function stopCarousel(keepIndex) {
    renderToken++;
    const c=carousel;if(c){
      previousIndex=keepIndex?(c.swiper?.activeIndex??Math.round(c.el.scrollLeft/(c.wrapper.firstElementChild?.getBoundingClientRect().width+12||1))):0;
      c.swiper?.destroy(true,true);
      c.el.removeEventListener('scroll',buttonState);
      c.el.removeEventListener('focusin',c.focus);
      c.el.removeEventListener('keydown',c.key);
      c.el.classList.remove('cs-carousel','swiper','swiper-ready');
      carousel=null;
    }else if(!keepIndex)previousIndex=0;
    $('catNav')?.classList.add('hide');
  }
  function startCarousel(el) {
    const cards=[...el.querySelectorAll(':scope > .cat-card')];
    if(cards.length<2)return;
    const token=++renderToken, wrapper=document.createElement('div');wrapper.className='swiper-wrapper';
    for(const card of cards){card.classList.add('swiper-slide');wrapper.append(card);}
    el.append(wrapper);el.classList.add('cs-carousel','swiper');$('catNav').classList.remove('hide');
    const c=carousel={el,wrapper,swiper:null,focus: e=>{
      const slide=e.target.closest('.swiper-slide');if(!slide)return;
      const r=slide.getBoundingClientRect(), bounds=el.getBoundingClientRect();
      if(c.swiper && (r.left<bounds.left-2 || r.right>bounds.right+2)) c.swiper.slideTo(cards.indexOf(slide),mode()==='off'?0:180);
    }};
    el.addEventListener('focusin',c.focus);
    el.addEventListener('scroll',buttonState,{passive:true});
    const goto=direction=>{
      if(c!==carousel)return;
      if(c.swiper){direction>0?c.swiper.slideNext():c.swiper.slidePrev();}
      else el.scrollBy({left:direction*(cards[0].getBoundingClientRect().width+12),behavior:mode()==='off'?'auto':'smooth'});
    };
    c.key=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();goto(e.key==='ArrowRight'?1:-1);}};
    el.addEventListener('keydown',c.key);
    $('catPrev').onclick=()=>goto(-1);$('catNext').onclick=()=>goto(1);
    if(previousIndex)el.scrollLeft=previousIndex*(cards[0].getBoundingClientRect().width+12);
    buttonState();
    loadScript('/vendor/swiper-14.5.0.js').then(()=>{
      if(token!==renderToken||c!==carousel||!window.Swiper)return;
      el.classList.add('swiper-ready');el.scrollLeft=0;
      c.swiper=new Swiper(el,{
        slidesPerView:'auto',spaceBetween:12,initialSlide:Math.min(previousIndex,cards.length-1),
        speed:mode()==='off'?0:mode()==='subtle'?180:300,watchOverflow:true,grabCursor:true,
        keyboard:{enabled:false,onlyInViewport:true},a11y:{enabled:true,slideRole:'article',prevSlideMessage:'Filme anterior',nextSlideMessage:'Próximo filme',firstSlideMessage:'Primeiro filme',lastSlideMessage:'Último filme',slideLabelMessage:'{{index}} de {{slidesLength}}'},
        on:{slideChange:buttonState,resize:buttonState,reachBeginning:buttonState,reachEnd:buttonState,fromEdge:buttonState}
      });
      buttonState();
    }).catch(()=>buttonState());
  }
  // Failed remote posters use the existing catalog placeholder, not a broken-image glyph.
  document.addEventListener('error',e=>{
    const img=e.target;
    if(!(img instanceof HTMLImageElement)||!img.classList.contains('cat-image'))return;
    const placeholder=document.createElement('div');
    placeholder.className='cat-image np';placeholder.textContent='🎬';
    placeholder.setAttribute('aria-hidden','true');img.replaceWith(placeholder);
  },true);
  // Tiny browser-only Motion build (13 KB uncompressed), no React runtime in the browser.
  if(!reduced.matches) loadScript('/vendor/motion-mini-15.0.3.js').catch(()=>{});
  window.CineVisual={entrance,prepareCurtain,viewArrival,leave,setSeason,seasonFor,message,acknowledge,stopCarousel,startCarousel,clearCurtain};
})();
