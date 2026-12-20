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
  const clearCurtain=()=>{curtain?.remove();curtain=null;};
  function entrance() {
    if (mode()!=='cinematic' || document.hidden || $('empty')?.classList.contains('hide')) return;
    const stage=document.querySelector('#room .stage');if(!stage)return;
    clearCurtain();
    const cover=curtain=document.createElement('div');
    cover.className='cs-curtain';cover.setAttribute('aria-hidden','true');
    const left=document.createElement('div'),right=document.createElement('div');left.className='cs-curtain-left';right.className='cs-curtain-right';
    cover.append(left,right);stage.append(cover);
    const ease=[.16,1,.3,1];
    const a=animate(left,{transform:['translateX(0%)','translateX(-102%)']},.62,ease);
    const b=animate(right,{transform:['translateX(0%)','translateX(102%)']},.62,ease);
    if(!a||!b){clearCurtain();return;}
    setTimeout(()=>{if(curtain===cover)clearCurtain();},660);
  }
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
  if ($('empty')) new MutationObserver(()=>{if($('empty').classList.contains('hide'))clearCurtain();}).observe($('empty'),{attributes:true,attributeFilter:['class']});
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
  window.CineVisual={entrance,message,acknowledge,stopCarousel,startCarousel,clearCurtain};
})();
