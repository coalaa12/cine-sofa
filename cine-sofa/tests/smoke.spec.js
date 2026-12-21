const {test, expect} = require('@playwright/test');
const {AxeBuilder} = require('@axe-core/playwright');
process.env.JELLYFIN_BASE_URL='https://media.example.test/jellyfin';
const build = require('../server');
const sources=require('../public/player-sources');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const crypto = require('node:crypto');
const socialCookie='a'.repeat(64), tokenHash=crypto.createHash('sha256').update(socialCookie).digest('hex');
const path = require('node:path');
let server, base;
const fixture = path.join(__dirname,'../public/__test');
test.beforeAll(async () => {
  fs.mkdirSync(fixture,{recursive:true});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc=size=160x90:rate=10','-t','5','-c:v','libx264','-pix_fmt','yuv420p','-g','10','-f','hls','-hls_time','1','-hls_list_size','0',path.join(fixture,'test.m3u8')]);
  // All account queries are fake and never reach production.
  server=build({query:async(sql,args=[])=>{
    if(sql.includes('FROM sessions s JOIN users u')&&args[0]===tokenHash)return {rows:[{id:1,username:'Alice',username_lc:'alice',avatar:'0',bio:'',status:'',email:'test@example.invalid',msg_count:0,created_at:new Date(),share_profile:false}]};
    if(sql.includes('u.share_profile=true')){
      expect(sql).toContain("f.status='accepted'");expect(sql).toContain('NOT EXISTS');expect(args[0]).toBe(1);
      return {rows:args[1]==='bob'?[{id:2,username:'Bob',avatar:'1',bio:'Cinema',status:'',msg_count:0}]:[]};
    }
    if(sql.includes('FROM ratings r JOIN movies m')&&args[0]===2)return{rows:[{id:42,title:'Filme de teste',year:'2024',stars:5}]};
    return {rows:[]};
  }});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  base='http://127.0.0.1:'+server.address().port;
});
test.afterAll(async()=>{ server?.closeAllConnections();server?.close();fs.rmSync(fixture,{force:true,recursive:true}); });
test('headers, compression and account throttling',async({request})=>{
  const home=await request.get(base+'/',{headers:{'Accept-Encoding':'gzip'}});
  expect(home.status()).toBe(200);
  expect(home.headers()['content-encoding']).toBe('gzip');
  expect(home.headers()['x-content-type-options']).toBe('nosniff');
  expect(home.headers()['x-frame-options']).toBe('SAMEORIGIN');
  const config=await request.get(base+'/api/config'); expect((await config.json()).accounts).toBe(true);
  expect(config.headers()['cache-control']).toBe('no-store');
  for(let i=0;i<11;i++){
    const response=await request.post(base+'/api/login',{headers:{'x-cs':'1'},data:{login:'local-test',password:'wrong-test'}});
    expect(response.status()).toBe(i<10?401:429);
  }
  expect((await request.get(base+'/vendor/purify-3.5.2.js')).status()).toBe(200);
  expect((await request.get(base+'/vendor/package.json')).status()).toBe(404);
});
test('two visitors: radio, emojis, safe chat and HLS', async({browser})=>{
  const a=await browser.newContext(), b=await browser.newContext();
  const pa=await a.newPage(), pb=await b.newPage();
  const errors=[];
  for(const p of [pa,pb]){
    p.on('pageerror', e=>errors.push(e.message));
    await p.route('**/*', r=> r.request().url().startsWith(base+'/') ? r.continue() : r.abort());
    await p.goto(base);
  }
  await expect(pa.locator('#radioTrack')).toContainText('Vogue');
  if(await pa.locator('#sofaRadioAudio').evaluate(e=>e.paused)) await pa.locator('#radioToggle').click();
  await expect.poll(()=>pa.locator('#sofaRadioAudio').evaluate(e=>!e.paused && e.loop)).toBe(true);
  await pa.locator('#radioVolume').fill('35');
  await expect.poll(()=>pa.locator('#sofaRadioAudio').evaluate(e=>e.volume)).toBe(.35);
  const result=await new AxeBuilder({page:pa}).analyze();
  console.log('Axe lobby:',JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))) ;
  expect(result.violations).toEqual([]);
  const room='local-test-'+Date.now();
  for(const [p,name] of [[pa,'Alice'],[pb,'Bob']]){
    await p.locator('#name').fill(name); await p.locator('#code').fill(room);await p.locator('#enter').click();
    await expect(p.locator('#room')).toBeVisible();
  }
  await expect.poll(()=>pa.locator('#sofaRadioAudio').evaluate(e=>e.paused)).toBe(true);
  await pa.locator('#bEmoji').click();
  await expect(pa.locator('#csEmojiPicker em-emoji-picker')).toBeVisible();
  await pa.locator('#csEmojiPicker em-emoji-picker').locator('button[aria-posinset]').first().click();
  await expect(pa.locator('#msg')).not.toHaveValue('');
  await pa.locator('#msg').fill('Olá! <img src=x onerror=alert(1)> https://example.org');
  await pa.locator('#msg').press('Enter');
  await expect(pb.locator('#log .mtext').last()).toContainText('<img src=x onerror=alert(1)>');
  await expect(pb.locator('#log .mtext img')).toHaveCount(0);
  await expect(pb.locator('#log .mtext a').last()).toHaveAttribute('href','https://example.org');
  await pa.locator('#bLink').click();
  await pa.locator('#videoSourceUrl').fill(base+'/__test/test.m3u8');
  await pa.locator('#videoSourceSubmit').click();
  for (const p of [pa,pb]){
    await expect.poll(()=>p.locator('#v').evaluate(v=>v.readyState),{timeout:20000}).toBeGreaterThan(0);
  }
  await pa.locator('#v').evaluate(v=>v.play());
  await expect.poll(()=>pb.locator('#v').evaluate(v=>v.paused),{timeout:10000}).toBe(false);
  await pa.locator('#v').evaluate(v=>v.pause());
  await expect.poll(()=>pb.locator('#v').evaluate(v=>v.paused),{timeout:10000}).toBe(true);
  expect(errors).toEqual([]);
  await a.close(); await b.close();
});
test('mobile lobby and chat emoji picker',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const p=await ctx.newPage();
  await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  await p.goto(base);
  if(await p.locator('#rdMobileEntry').isVisible()) await p.locator('#rdMobileEntry').click();
  await p.locator('#name').fill('Mobile');await p.locator('#code').fill('local-mobile');await p.locator('#enter').click();
  await expect(p.locator('#room')).toBeVisible();
  await p.locator('#mtChat').click();
  await p.locator('#bEmoji').click();
  await expect(p.locator('#csEmojiPicker em-emoji-picker')).toBeVisible();
  const box=await p.locator('#csEmojiPicker').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(391);
  await p.locator('#csEmojiPicker em-emoji-picker').locator('button[aria-posinset]').first().click();
  await expect(p.locator('#msg')).not.toHaveValue('');
  await ctx.close();
});
test('featured carousel, appearance settings and reduced motion',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:1280,height:800}});
  const p=await ctx.newPage();const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const movies=Array.from({length:12},(_,i)=>({id:1000+i,title:'Filme de teste '+(i+1),year:'2024',type:'movie',...(i===0?{poster:'/visual-fallback.jpg'}:{})}));
  await p.route('**/*',r=>{
    const url=r.request().url();
    if(url.includes('/api/movies/discover')||url.includes('/api/movies/search'))return r.fulfill({json:{movies,results:movies.slice(0,3)}});
    return url.startsWith(base+'/')?r.continue():r.abort();
  });
  await p.goto(base);await p.locator('#catalog').scrollIntoViewIfNeeded();
  await expect(p.locator('#catGrid .cat-card')).toHaveCount(12);
  await expect(p.locator('#catGrid .cat-card').first().locator('.cat-image.np')).toBeVisible();
  await expect(p.locator('#catGrid')).toHaveClass(/swiper-ready/);
  await expect(p.locator('#catNext')).toBeEnabled();
  await p.locator('#catNext').click();
  await expect.poll(()=>p.locator('#catGrid').evaluate(e=>e.swiper.activeIndex)).toBeGreaterThan(0);
  await p.locator('#catPrev').click();
  await expect.poll(()=>p.locator('#catGrid').evaluate(e=>e.swiper.activeIndex)).toBe(0);
  await p.locator('#catQuery').fill('Filme');await p.locator('#catForm').press('Enter');
  await expect(p.locator('#catGrid .cat-card')).toHaveCount(3);await expect(p.locator('#catGrid')).not.toHaveClass(/swiper-ready/);
  await p.locator('#catQuery').fill('');
  await expect(p.locator('#catGrid .cat-card')).toHaveCount(12);
  await p.locator('#rdAppearance').click();
  await expect(p.locator('#apMotion')).toBeVisible();
  await p.locator('#apMotion').selectOption('off');await p.locator('#apApply').click();
  await expect(p.locator('html')).toHaveAttribute('data-motion','off');
  await p.reload();await expect(p.locator('html')).toHaveAttribute('data-motion','off');
  // The setting and system preference both bypass the room curtain.
  await p.locator('#name').fill('Visual');await p.locator('#code').fill('visual-disabled');await p.locator('#enter').click();
  await expect(p.locator('#room')).toBeVisible();await expect(p.locator('.cs-curtain')).toHaveCount(0);
  expect(errors).toEqual([]);await ctx.close();
});

test('opening once, quiet autoplay fallback and pause preference',async({browser})=>{
  const ctx=await browser.newContext();
  const p=await ctx.newPage();
  await p.addInitScript(()=>{
    const real=HTMLMediaElement.prototype.play;
    window.radioAttempts=0;
    HTMLMediaElement.prototype.play=function(){
      if(this.id==='sofaRadioAudio'){
        window.radioAttempts++;
        if(!navigator.userActivation.hasBeenActive) return Promise.reject(new DOMException('Blocked for test','NotAllowedError'));
      }
      return real.call(this);
    };
  });
  await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  await p.goto(base,{waitUntil:'domcontentloaded'});
  await expect(p.locator('#splash')).toHaveClass(/sp-opening/);
  await expect.poll(()=>p.evaluate(()=>window.radioAttempts)).toBeGreaterThan(0);
  await expect(p.locator('#radioTrack')).toContainText('Vogue');
  await expect(p.locator('#radioVolume')).toHaveValue('8');
  await p.locator('#spSkip').click();
  await expect(p.locator('#splash')).toBeHidden();
  await expect.poll(()=>p.locator('#sofaRadioAudio').evaluate(e=>!e.paused)).toBe(true);
  await expect.poll(()=>p.locator('#sofaRadioAudio').evaluate(e=>e.volume)).toBe(.08);
  await p.locator('#radioToggle').click();
  await expect.poll(()=>p.locator('#sofaRadioAudio').evaluate(e=>e.paused)).toBe(true);
  await p.reload({waitUntil:'domcontentloaded'});
  await expect(p.locator('#splash')).not.toHaveClass(/sp-opening/);
  await expect(p.locator('#splash')).toBeHidden();
  await expect.poll(()=>p.evaluate(()=>window.radioAttempts)).toBe(0);
  await ctx.close();
  const reduced=await browser.newContext({reducedMotion:'reduce'});
  const r=await reduced.newPage();
  await r.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await r.goto(base,{waitUntil:'domcontentloaded'});
  await expect(r.locator('#splash')).not.toHaveClass(/sp-opening/);
  await reduced.close();
});

test('session preparation, synchronized break and late arrivals',async({browser})=>{
  const contexts=[],pages=[],errors=[];
  const room='session-'+Date.now();
  try {
    async function join(name){
      const ctx=await browser.newContext({reducedMotion:'reduce'});contexts.push(ctx);
      const p=await ctx.newPage();pages.push(p);p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
      await p.goto(base);await p.locator('#name').fill(name);await p.locator('#code').fill(room);await p.locator('#enter').click();
      await expect(p.locator('#room')).toBeVisible();return p;
    }
    const a=await join('Alice'),b=await join('Bob');
    for(const p of [a,b])await expect(p.locator('#sessionReadyCount')).toHaveText('0 de 2 prontos');
    await a.locator('#sessionReady').click();await b.locator('#sessionReady').click();
    for(const p of [a,b])await expect(p.locator('#sessionReadyCount')).toHaveText('2 de 2 prontos');
    await a.locator('#sessionBreak').click();
    await a.locator('#breakForm [data-min="3"]').click();
    await a.locator('#breakForm button[type=submit]').click();
    for(const p of [a,b])await expect(p.locator('#breakClock')).toHaveText(/0[23]:[0-5][0-9]/);
    await a.locator('#tabs button[data-g="sala"]').click();
    await a.locator('#bLock').click();
    await expect(b.locator('#sessionBreak')).toBeDisabled();
    await expect(b.locator('#breakCancel')).toBeDisabled();
    const c=await join('Carol');
    await expect(c.locator('#sessionReadyCount')).toHaveText('2 de 3 prontos');
    await expect(c.locator('#breakClock')).toBeVisible();
    await a.locator('#breakCancel').click();
    for(const p of [a,b,c])await expect(p.locator('#brk')).toBeHidden();
    await contexts[2].close();
    for(const p of [a,b])await expect(p.locator('#sessionReadyCount')).toHaveText('2 de 2 prontos');
    expect(errors).toEqual([]);
  }finally{ for(const ctx of contexts)await ctx.close().catch(()=>{}); }
});

test('shared friend profile requires login and accepted opt-in friendship',async({request})=>{
  const endpoint=base+'/api/friends/profile/';
  expect((await request.get(endpoint+'Bob')).status()).toBe(401);
  const options={headers:{Cookie:'cs_sid='+socialCookie}};
  const visible=await request.get(endpoint+'Bob',options);
  expect(visible.status()).toBe(200);
  const payload=await visible.json();
  expect(payload.user.username).toBe('Bob');
  expect(payload.user).not.toHaveProperty('email');
  expect(payload.user).not.toHaveProperty('id');
  expect(payload.movies[0].stars).toBe(5);
  for(const name of ['Carol','Blocked','Private'])expect((await request.get(endpoint+name,options)).status()).toBe(404);
});
test('keyboard dialog focus is contained and restored',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);
    await p.locator('#rdAppearance').click();
    await expect(p.locator('#modal .mbox')).toHaveAttribute('aria-labelledby',/.+/);
    await p.locator('#mclose').focus();await p.keyboard.press('Shift+Tab');
    expect(await p.evaluate(()=>document.querySelector('#modal').contains(document.activeElement))).toBe(true);
    await p.keyboard.press('Escape');
    await expect(p.locator('#modal')).toBeHidden();
    await expect(p.locator('#rdAppearance')).toBeFocused();
  }finally{await ctx.close();}
});


test('approved sources are validated and credentials are rejected',()=>{
  expect(sources.vimeo('https://vimeo.com/123456')).toEqual({kind:'vimeo',id:'123456'});
  expect(sources.vimeo('https://player.vimeo.com/video/123456?h=abcde12345')).toEqual({kind:'vimeo',id:'123456',hash:'abcde12345'});
  expect(sources.vimeo('https://vimeo.com.evil.test/123456')).toBeNull();
  expect(sources.vimeoSrc({kind:'vimeo',id:'abc'})).toBeNull();
  expect(sources.direct('https://example.test/video.mp4?api_key=secret')).toBeNull();
  expect(sources.direct('https://user:secret@example.test/movie.mp4')).toBeNull();
  expect(sources.direct('magnet:?xt=urn:btih:123')).toBeNull();
  expect(sources.direct('https://example.test/file.torrent')).toBeNull();
  const base='https://media.example.test/jellyfin',id='a'.repeat(32);
  expect(sources.jellyfin(base+'/web/index.html#!/details?id='+id,base)).toEqual({kind:'jellyfin',url:base+'/web/index.html#!/details?id='+id});
  expect(sources.jellyfin(base+'/web/index.html#!/details?id='+id+'&api_key=secret',base)).toBeNull();
  expect(sources.jellyfin('https://other.example.test/web/index.html#!/details?id='+id,base)).toBeNull();
  expect(sources.jellyfin(base+'/web/index.html#!/details?id='+id,'')).toBeNull();
});
test('Vimeo and Jellyfin source selection reaches the whole room',async({browser})=>{
  const ctxs=[];
  try{
    const room='sources-'+Date.now(),pages=[];
    for(const name of ['Alice','Bob']){
      const ctx=await browser.newContext({reducedMotion:'reduce'});ctxs.push(ctx);const p=await ctx.newPage();pages.push(p);
      await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
      await p.goto(base);await p.locator('#name').fill(name);await p.locator('#code').fill(room);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    }
    const [a,b]=pages;
    await a.locator('#bLink').click();await a.locator('#videoSourceKind').selectOption('vimeo');
    await a.locator('#videoSourceUrl').fill('https://vimeo.com/123456');await a.locator('#videoSourceSubmit').click();
    for(const p of pages){await expect(p.locator('#extbox iframe')).toHaveAttribute('src','https://player.vimeo.com/video/123456');await expect(p.locator('#note')).toContainText('cada participante');}
    await a.locator('#bLink').click();await a.locator('#videoSourceKind').selectOption('jellyfin');
    const j='https://media.example.test/jellyfin/web/index.html#!/details?id='+'a'.repeat(32);
    await a.locator('#videoSourceUrl').fill(j+'&api_key=secret');await a.locator('#videoSourceSubmit').click();await expect(a.locator('#videoSourceError')).toContainText('inválido');
    await a.locator('#videoSourceUrl').fill(j);await a.locator('#videoSourceSubmit').click();
    for(const p of pages){await expect(p.locator('#extbox a')).toHaveAttribute('href',j);await expect(p.locator('#extbox a')).toHaveAttribute('rel','noopener noreferrer');await expect(p.locator('#extbox iframe')).toHaveCount(0);}
  }finally{for(const c of ctxs)await c.close();}
});
