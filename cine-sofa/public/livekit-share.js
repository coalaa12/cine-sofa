/* LiveKit is loaded only when a screen transmission is started/watched. */
(() => {
  let loading;
  async function sdk() {
    if (window.LivekitClient) return window.LivekitClient;
    if (!loading) loading = new Promise((resolve,reject) => {
      const script=document.createElement('script');
      script.src='/vendor/livekit-2.26.3.js';
      const timer=setTimeout(()=>{script.remove();reject(Error('SDK timeout'));},10000);
      script.onload=()=>{clearTimeout(timer);window.LivekitClient?resolve(window.LivekitClient):reject(Error('SDK missing'));};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('SDK unavailable'));};
      document.head.append(script);
    }).catch(e=>{loading=null;throw e;});
    return loading;
  }
  window.CineLiveKit = { sdk };
})();
