/* Cache only explicitly public application assets. Never cache HTML with a
   room invitation, APIs, sockets, private media or provider videos. */
const VERSION='cs-public-v1', OFFLINE='/offline.html';
const PUBLIC_STATIC=new Set(['/logo-sofa.png','/icon-192.png','/icon-512.png','/icon-512-maskable.png','/redesign-hero.webp','/fundo-home.svg','/fonts/manrope-regular.woff','/fonts/manrope-bold.woff','/fonts/bodoni-moda.woff']);
const VERSIONED=/^\/(?:redesign|lobby|visual-effects|cinema-club)\.css$|^\/(?:visual-effects|player-sources|rtc-health|quality|mobile-media)\.js$/;
try {
  importScripts('/vendor/workbox-7.4.1/workbox-sw.js');
  workbox.setConfig({debug:false,modulePathPrefix:'/vendor/workbox-7.4.1/'});
  const {registerRoute, setCatchHandler}=workbox.routing;
  const {NetworkFirst,CacheFirst,NetworkOnly}=workbox.strategies;
  const {ExpirationPlugin}=workbox.expiration;
  const publicOnly={cacheWillUpdate:async({response})=>response.status===200&&response.type==='basic'&&!response.redirected&&!/no-store|private/i.test(response.headers.get('Cache-Control')||'')?response:null};
  const matchPublic=({url,request})=>url.origin===self.location.origin&&request.method==='GET'&&!request.headers.has('range')&&(
    (PUBLIC_STATIC.has(url.pathname)&&!url.search)||
    (VERSIONED.test(url.pathname)&&/^\?v=[a-z0-9.-]{1,30}$/i.test(url.search))||
    (/^\/vendor\/(?:purify|hls|emoji(?:-data|-pt)?|motion-mini|swiper|web-vitals)-[0-9.]+\.(?:js|css|json)$/.test(url.pathname)&&!url.search));
  registerRoute(matchPublic,new CacheFirst({cacheName:VERSION+'-assets',plugins:[publicOnly,new ExpirationPlugin({maxEntries:50,maxAgeSeconds:7*86400,purgeOnQuotaError:true})]}));
  // The homepage always comes from the network. Only a truly generic page is
  // available on cold/offline failure; authenticated responses are never stored.
  registerRoute(({request,url})=>request.mode==='navigate'&&url.origin===self.location.origin,new NetworkOnly());
  setCatchHandler(async({event})=>event.request.mode==='navigate'?(await caches.match(OFFLINE)||Response.error()):Response.error());
} catch (_) { /* Push and normal network loading continue if Workbox fails. */ }
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION+'-offline').then(c=>c.add(OFFLINE)).catch(()=>{})));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('cs-public-')&&!k.startsWith(VERSION+'-')).map(k=>caches.delete(k))))));
self.addEventListener('push',e=>{
  let data={};try{data=e.data?.json()||{};}catch(_){}
  const message={friend:'Você recebeu um pedido de amizade.',club:'Você recebeu um convite de clube.',session:'Uma nova sessão de clube foi marcada.',room:'Você recebeu um convite para uma sala.'}[data.kind]||'Há novidades no Cine Sofá.';
  // Only generic notification text is shown even on a locked/shared phone.
  e.waitUntil(self.registration.showNotification('Cine Sofá',{body:message,icon:'/icon-192.png',badge:'/icon-192.png',tag:'cs-'+(Object.hasOwn({friend:1,club:1,session:1,room:1},data.kind)?data.kind:'notice'),data:{url:data.kind==='room'&&/^[a-z0-9_-]{1,30}$/.test(data.room||'')?'/?sala='+encodeURIComponent(data.room):'/'}}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  // Only same-origin navigation; no arbitrary URL supplied by push data.
  const raw=e.notification.data?.url || '/';
  let url='/';try{const u=new URL(raw,self.location.origin);if(u.origin===self.location.origin)url=u.pathname+u.search;}catch(_){}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    for (const c of list) { if ('focus' in c) {if(url!=='/')await c.navigate(url).catch(()=>{});return c.focus();} }
    return self.clients.openWindow(url);
  }));
});
