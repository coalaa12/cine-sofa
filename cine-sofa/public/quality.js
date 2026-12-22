/* Only bounded, numeric performance measurements. No identifiers, paths,
   message content, cookies, recordings or third-party analytics. */
(() => {
  if(navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true)return;
  const send=(metric,value)=>{
    if(!Number.isFinite(value)||value<0)return;
    fetch('/api/quality',{method:'POST',headers:{'Content-Type':'application/json','X-CS':'1'},credentials:'omit',keepalive:true,body:JSON.stringify({metric,value:Math.round(value*1000)/1000})}).catch(()=>{});
  };
  if(window.webVitals){for(const [name,handler] of [['LCP','onLCP'],['INP','onINP'],['CLS','onCLS'],['TTFB','onTTFB']])window.webVitals[handler]?.(m=>send(name,m.value));}
  let sent=0;
  addEventListener('error',e=>{if(e instanceof ErrorEvent&&sent++<3)send('JS_ERROR',1);});
  addEventListener('unhandledrejection',()=>{if(sent++<3)send('JS_ERROR',1);});
})();
