const {test, expect} = require('@playwright/test');
const {AxeBuilder} = require('@axe-core/playwright');
process.env.JELLYFIN_BASE_URL='https://media.example.test/jellyfin';
const build = require('../server');
const sources=require('../public/player-sources');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const crypto = require('node:crypto');
const socialCookie='a'.repeat(64), tokenHash=crypto.createHash('sha256').update(socialCookie).digest('hex');
const bobCookie='b'.repeat(64),bobHash=crypto.createHash('sha256').update(bobCookie).digest('hex');
const clubFixture={id:'0123456789abcdef',owner_id:1,owner:'Alice',name:'Cine de sexta',description:'Filmes entre amigos',room_info:null,is_public:false,cover:'cinema'};
let membership='invited',profileCover='cinema';
let pushFixtureKeys=null;const pushFixtureSubs=new Map();
const clubSessionFixtures=[],clubRsvps=new Map(),diaryFixtures=[],postFixtures=[];
const path = require('node:path');
let server, base;
const fixture = path.join(__dirname,'../public/__test');
test.beforeAll(async () => {
  fs.mkdirSync(fixture,{recursive:true});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc=size=160x90:rate=10','-t','5','-c:v','libx264','-pix_fmt','yuv420p','-g','10','-f','hls','-hls_time','1','-hls_list_size','0',path.join(fixture,'test.m3u8')]);
  // All account queries are fake and never reach production.
  server=build({query:async(sql,args=[])=>{
    if(sql.startsWith('INSERT INTO push_vapid')){pushFixtureKeys ||= {public_key:args[0],private_key:args[1]};return{rows:[]};}
    if(sql.startsWith('SELECT public_key,private_key FROM push_vapid'))return{rows:pushFixtureKeys?[pushFixtureKeys]:[]};
    if(sql.startsWith('INSERT INTO push_subscriptions')){pushFixtureSubs.set(args[0],{endpoint:args[0],session_hash:args[1],user_id:args[2]});return{rows:[{endpoint:args[0]}]};}
    if(sql.startsWith('SELECT 1 FROM push_subscriptions WHERE endpoint'))return{rows:pushFixtureSubs.get(args[0])?.session_hash===args[1]?[{}]:[]};
    if(sql.startsWith('DELETE FROM push_subscriptions WHERE endpoint')&& pushFixtureSubs.get(args[0])?.session_hash===args[1]){pushFixtureSubs.delete(args[0]);return{rows:[]};}
    if(sql.includes('FROM sessions s JOIN users u')&&args[0]===tokenHash)return {rows:[{id:1,username:'Alice',username_lc:'alice',avatar:'0',bio:'',status:'',email:'test@example.invalid',msg_count:0,created_at:new Date(),share_profile:false,profile_cover:profileCover}]};
    if(sql.startsWith('SELECT id,title,day::text,kind,note FROM film_diary'))return {rows:diaryFixtures.filter(d=>d.user_id===args[0])};
    if(sql.startsWith('INSERT INTO film_diary')){const [id,user_id,title,day,kind,note]=args;diaryFixtures.push({id,user_id,title,day,kind,note});return {rows:[{id}]};}
    if(sql.startsWith('DELETE FROM film_diary')){const i=diaryFixtures.findIndex(x=>x.id===args[0]&&x.user_id===args[1]);if(i<0)return{rows:[]};diaryFixtures.splice(i,1);return {rows:[{id:args[0]}]};}
    if(sql.startsWith('SELECT p.id,p.body,p.created_at'))return{rows:postFixtures.filter(x=>x.club_id===args[0]).map(x=>({...x,mine:x.user_id===args[1]}))};
    if(sql.startsWith('INSERT INTO club_posts')){const [id,club_id,user_id,body]=args;postFixtures.push({id,club_id,user_id,body,username:user_id===1?'Alice':'Bob',created_at:new Date()});return{rows:[{id}]};}
    if(sql.startsWith('DELETE FROM club_posts')){const i=postFixtures.findIndex(x=>x.id===args[0]&&x.club_id===args[1]&&(x.user_id===args[2]||args[3]));if(i<0)return{rows:[]};postFixtures.splice(i,1);return{rows:[{id:args[0]}]};}
    if(sql.includes('UPDATE users SET bio = $1')){profileCover=args[5]||profileCover;return{rows:[{id:1,username:'Alice',username_lc:'alice',avatar:args[2],bio:args[0],status:args[1],profile_cover:profileCover,share_profile:args[4]}]};}
    if(sql.includes('FROM sessions s JOIN users u')&&args[0]===bobHash)return {rows:[{id:2,username:'Bob',username_lc:'bob',avatar:'1',bio:'',status:'',email:'bob@example.invalid',msg_count:0,created_at:new Date()}]};
    if(sql.includes('WHERE c.is_public AND c.owner_id<>$1'))return {rows:clubFixture.is_public&&args[0]===2&&!membership?[{id:clubFixture.id,name:clubFixture.name,description:clubFixture.description,owner:clubFixture.owner,member_count:1}]:[]};
    if(sql.includes('UPDATE clubs SET cover')){if(args[0]!==clubFixture.id||args[1]!==1)return{rows:[]};clubFixture.cover=args[2];return{rows:[{id:clubFixture.id}]};}
    if(sql.includes('UPDATE clubs SET is_public')){if(args[0]!==clubFixture.id||args[1]!==1)return{rows:[]};clubFixture.is_public=args[2];return{rows:[{id:clubFixture.id}]};}
    if(sql.includes("SELECT c.id,$2,'accepted' FROM clubs c")){if(args[0]!==clubFixture.id||args[1]!==2||!clubFixture.is_public||membership)return{rows:[]};membership='accepted';return{rows:[{club_id:clubFixture.id}]};}
    if(sql.includes('FROM club_sessions s JOIN clubs c ON c.id=s.club_id LEFT JOIN')) {
      const uid=args[0],role=uid===1?'owner':uid===2&&membership==='accepted'?'accepted':null;
      return {rows:!role?[]:clubSessionFixtures.map(s=>({...s,club_name:clubFixture.name,role,attending:clubRsvps.get(s.id)?.has(uid)||false,attendee_count:[...(clubRsvps.get(s.id)||[])].filter(x=>x===1||membership==='accepted').length}))};
    }
    if(sql.includes('INSERT INTO club_sessions(id')){const [id,club_id,uid,title,description,starts_at]=args;if(uid!==1||club_id!==clubFixture.id)return{rows:[]};clubSessionFixtures.push({id,club_id,title,description,starts_at});clubRsvps.set(id,new Set());return{rows:[{id}]};}
    if(sql.includes('SELECT s.id FROM club_sessions s JOIN clubs')){const [id,club,uid]=args;return{rows:clubSessionFixtures.filter(s=>s.id===id&&s.club_id===club&&(uid===1||uid===2&&membership==='accepted'))};}
    if(sql.includes('INSERT INTO club_session_rsvps')){clubRsvps.get(args[0]).add(args[1]);return{rows:[]};}
    if(sql.includes('DELETE FROM club_session_rsvps WHERE session_id')){clubRsvps.get(args[0])?.delete(args[1]);return{rows:[]};}
    if(sql.includes('DELETE FROM club_sessions s USING clubs')){const i=clubSessionFixtures.findIndex(s=>s.id===args[0]&&s.club_id===args[1]&&args[2]===1);if(i<0)return{rows:[]};clubSessionFixtures.splice(i,1);clubRsvps.delete(args[0]);return{rows:[{id:args[0]}]};}
    if(sql.includes('FROM clubs c JOIN users u')){
      const detail=sql.includes('WHERE c.id=$1'),uid=detail?args[1]:args[0],role=uid===1?'owner':uid===2?membership:null;
      if(!role||detail&&args[0]!==clubFixture.id)return {rows:[]};
      const {id,name,description,owner,is_public,cover}=clubFixture;
      return {rows:[detail?{...clubFixture,role}:{id,name,description,owner,is_public,cover,role,member_count:membership==='accepted'?2:1}]};
    }
    if(sql.includes('UPDATE club_members m SET')&&args[0]===clubFixture.id&&args[1]===2&&membership==='invited'){membership='accepted';return{rows:[{club_id:clubFixture.id}]};}
    if(sql.includes('SELECT u.username,u.avatar,u.photo_key,m.status FROM club_members'))return {rows:membership?[{username:'Bob',avatar:'1',status:membership}]:[]};
    if(sql.includes('UPDATE clubs SET room_info')&&args[0]===clubFixture.id){clubFixture.room_info=JSON.parse(args[1]);return{rows:[{id:clubFixture.id}]};}
    if(sql.includes('DELETE FROM club_members m USING users')&&args[0]===clubFixture.id&&args[1]==='bob'){membership=null;return{rows:[{user_id:2}]};}
    if(sql.includes('u.share_profile=true')){
      expect(sql).toContain("f.status='accepted'");expect(sql).toContain('NOT EXISTS');expect(args[0]).toBe(1);
      return {rows:args[1]==='bob'?[{id:2,username:'Bob',avatar:'1',bio:'Cinema',status:'',msg_count:0,profile_cover:'noir'}]:[]};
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
test('TURN provider status is truthful and never returns credentials',async({request})=>{
  const previous={app:process.env.METERED_APP,key:process.env.METERED_API_KEY},original=global.fetch;
  process.env.METERED_APP='https://example-test.metered.live/';process.env.METERED_API_KEY='fake-private-key';
  let calls=0,local;
  global.fetch=async(url,opts)=>{
    if(String(url).startsWith('https://example-test.metered.live/')){calls++;return new Response(JSON.stringify([{urls:'stun:example.invalid'},{urls:['turn:example.invalid:80','turns:example.invalid:443?transport=tcp'],username:'fixture-user',credential:'fixture-password'}]),{status:200});}
    return original(url,opts);
  };
  try {
    local=build(null);await new Promise(r=>local.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+local.address().port;
    const [a,b]=await Promise.all([request.get(origin+'/api/ice/status'),request.get(origin+'/api/ice/status')]);
    expect(await a.json()).toEqual({provider:'metered',state:'ok',relay:true,tcp:true,udp:true});
    expect(await b.json()).toEqual({provider:'metered',state:'ok',relay:true,tcp:true,udp:true});
    expect(calls).toBe(1);expect(await a.text()).not.toContain('fixture-password');
    expect(await a.text()).not.toContain('example.invalid');
  }finally{
    global.fetch=original;
    for(const [key,value] of [['METERED_APP',previous.app],['METERED_API_KEY',previous.key]])if(value===undefined)delete process.env[key];else process.env[key]=value;
    local?.closeAllConnections();local?.close();
  }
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
  await expect(pa.locator('#radioTrack')).toContainText('Trance (Instrumental)');
  if(await pa.locator('#sofaRadioAudio').evaluate(e=>e.paused)) await pa.locator('#radioToggle').click();
  await expect.poll(()=>pa.locator('#sofaRadioAudio').evaluate(e=>!e.paused && e.loop && e.currentSrc.endsWith('/radio/trance-instrumental.mp3'))).toBe(true);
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
  await expect(pa.locator('#room .stage')).toHaveAttribute('data-light-source','video',{timeout:4000});
  expect(await pa.locator('#room .stage').evaluate(e=>e.style.getPropertyValue('--film-light'))).toMatch(/^rgb/);
  await pa.locator('#v').evaluate(v=>v.pause());
  await expect.poll(()=>pb.locator('#v').evaluate(v=>v.paused),{timeout:10000}).toBe(true);
  await expect(pa.locator('#room .stage')).not.toHaveAttribute('data-light-source','video');
  expect(errors).toEqual([]);
  await a.close(); await b.close();
});
test('switching a shared source clears stale file requests; reconnect to empty room clears old player',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});const errors=[];
  try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await p.locator('#name').fill('Audit');await p.locator('#code').fill('audit-reset-'+Date.now());await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    await p.evaluate(()=>{applySource({kind:'file',name:'old.mp4'});pendingCtl={time:999,playing:true};});
    await expect(p.locator('#pick')).toBeVisible();
    await p.locator('#bLink').click();await p.locator('#videoSourceUrl').fill(base+'/__test/test.m3u8');await p.locator('#videoSourceSubmit').click();
    await expect.poll(()=>p.locator('#v').evaluate(v=>v.readyState)).toBeGreaterThan(0);
    expect(await p.evaluate(()=>({want:wantFile,pending:pendingCtl,src:curSrc.kind}))).toEqual({want:false,pending:null,src:'url'});
    await p.evaluate(()=>sock.disconnect());await expect(p.locator('#offline')).toBeVisible();
    await p.evaluate(()=>sock.connect());await expect(p.locator('#offline')).toBeHidden();
    await expect(p.locator('#empty')).toBeVisible();await expect(p.locator('#v')).toBeHidden();
    expect(await p.evaluate(()=>({src:curSrc,video:v.getAttribute('src')}))).toEqual({src:null,video:null});
    expect(errors).toEqual([]);
  }finally{await ctx.close();}
});
test('unexpected network interruption restores the solo room and draft',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844},isMobile:true,hasTouch:true,extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.155'}});
  try{
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await p.locator('#rdMobileEntry').tap();await p.locator('#name').fill('Reconexão');await p.locator('#code').fill('resume-'+Date.now());await p.locator('#enter').tap();
    await expect(p.locator('#room')).toBeVisible();
    await p.locator('#msg').fill('Histórico preservado');await p.locator('#send').tap();await expect(p.locator('#log')).toContainText('Histórico preservado');
    await p.locator('#msg').fill('Rascunho local');const oldId=await p.evaluate(()=>sock.id);
    // Close the underlying transport, not the namespace: mimics a network interruption.
    await p.evaluate(()=>sock.io.engine.close());
    await expect.poll(()=>p.evaluate(()=>roomReady&&sock.id!==null&&sock.connected&&sock.id)).not.toBe(oldId);
    await expect(p.locator('#offline')).toBeHidden();
    await expect(p.locator('#msg')).toHaveValue('Rascunho local');
    await expect(p.locator('#log')).toContainText('Histórico preservado');
    await expect(p.locator('#send')).toBeInViewport({ratio:1});
    expect(errors).toEqual([]);
  }finally{await ctx.close();}
});
test('voice quality adapts to slower networks and economy preference',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    const rates=await p.evaluate(()=>{
      Object.defineProperty(navigator,'connection',{value:{effectiveType:'4g'},configurable:true});
      localStorage.setItem('cs-economy','off');const normal=voiceBudget();
      navigator.connection.effectiveType='3g';const slow=voiceBudget();
      navigator.connection.effectiveType='2g';const slower=voiceBudget();
      navigator.connection.effectiveType='4g';localStorage.setItem('cs-economy','on');return [normal,slow,slower,voiceBudget()];
    });
    expect(rates).toEqual([64000,40000,24000,40000]);
  }finally{await ctx.close();}
});
test('push-to-talk stops when focus changes before key release',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  try{
    await ctx.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{const ac=new AudioContext();return ac.createMediaStreamDestination().stream;};});
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await p.locator('#name').fill('PTT');await p.locator('#code').fill('audit-mic-'+Date.now());await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    await p.locator('#rdVoice').click();await expect.poll(()=>p.evaluate(()=>!!mic)).toBe(true);
    await p.locator('#roomName').click();await p.keyboard.down('v');
    await expect.poll(()=>p.evaluate(()=>mic.getAudioTracks()[0].enabled)).toBe(true);
    await p.locator('#msg').focus();await p.keyboard.up('v');
    await expect.poll(()=>p.evaluate(()=>mic.getAudioTracks()[0].enabled)).toBe(false);
  }finally{await ctx.close();}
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
  await expect(p.locator('#sessionDesk')).toBeHidden();
  const initial=await p.locator('#log').boundingBox();
  expect(initial.height).toBeGreaterThan(240);
  expect((await p.locator('#msg').boundingBox()).width).toBeGreaterThan(160);
  await p.locator('#chatMore').click();await expect(p.locator('#bPhoto')).toBeVisible();await expect(p.locator('#bRec')).toBeVisible();await expect(p.locator('#bSticker')).toBeVisible();await p.locator('#chatMore').click();
  await p.locator('#expandChat').click();await expect(p.locator('.stage')).toBeHidden();expect((await p.locator('#log').boundingBox()).height).toBeGreaterThan(initial.height);
  await p.locator('#expandChat').click();await expect(p.locator('.stage')).toBeVisible();
  await p.locator('#mtTools').click();await expect(p.locator('#sessionDesk')).toBeVisible();await p.locator('#mtChat').click();
  await p.locator('#msg').focus();await p.setViewportSize({width:390,height:430});
  await expect(p.locator('#room')).toHaveClass(/chat-keyboard/);
  await expect(p.locator('#msg')).toBeInViewport();await expect(p.locator('#send')).toBeInViewport();
  expect((await p.locator('#log').boundingBox()).height).toBeGreaterThan(150);
  const before=await p.locator('#chatMore').boundingBox();
  await p.locator('#chatMore').tap();
  await expect(p.locator('#chatMore')).toHaveAttribute('aria-expanded','true');
  await expect(p.locator('#msg')).toBeFocused();
  const after=await p.locator('#chatMore').boundingBox();
  expect(Math.abs(before.y-after.y)).toBeLessThan(3);
  for(const selector of ['#bPhoto','#bRec','#bSticker']){
    await expect(p.locator(selector)).toBeInViewport();
    expect((await p.locator(selector).boundingBox()).width).toBeGreaterThan(80);
  }
  const chooser=p.waitForEvent('filechooser');await p.locator('#bPhoto').tap();await chooser;
  if(process.env.CS_VISUAL_CHECK)await p.screenshot({path:'/tmp/cs-mobile-more.png'});
  await p.locator('#chatMore').tap();await expect(p.locator('#bPhoto')).toBeHidden();
  await p.locator('#msg').blur();await p.setViewportSize({width:390,height:844});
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
  await expect(p.locator('#radioTrack')).toContainText('Trance (Instrumental)');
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
  expect(payload.user.cover).toBe('noir');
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

test('private club: invite, authorization, persistent identity and revocation',async({browser,request})=>{
  const route=base+'/api/clubs',id=clubFixture.id,code='clb-'+id;
  const headers=cookie=>({Cookie:'cs_sid='+cookie,'x-cs':'1'});
  expect((await request.get(route)).status()).toBe(401);
  const bob={headers:headers(bobCookie)},alice={headers:headers(socialCookie)};
  const invited=await(await request.get(route,bob)).json();
  expect(invited.clubs[0].role).toBe('invited');expect(invited.clubs[0]).not.toHaveProperty('room');
  expect((await request.get(route+'/'+id,bob)).status()).toBe(404);
  expect((await request.post(route+'/'+id+'/invite',{...bob,data:{username:'Alice'}})).status()).toBe(404);
  const ctxs=[];
  async function visit(cookie,name){
    const ctx=await browser.newContext({reducedMotion:'reduce'});ctxs.push(ctx);
    if(cookie)await ctx.addCookies([{name:'cs_sid',value:cookie,url:base}]);
    const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);if(!cookie)await p.locator('#name').fill(name);else await expect(p.locator('#bProfile')).toContainText(name);
    return p;
  }
  async function byCode(p){await p.locator('#code').fill(code);await p.locator('#enter').click();}
  try{
    const guest=await visit(null,'Visitante');await byCode(guest);
    await expect(guest.locator('#toast')).toContainText('acesso ao clube');await expect(guest.locator('#room')).toBeHidden();
    const b=await visit(bobCookie,'Bob');await byCode(b);
    await expect(b.locator('#toast')).toContainText('acesso ao clube');await expect(b.locator('#room')).toBeHidden();
    await b.locator('#clubLobby [data-club-accept]').click();
    await expect(b.locator('#clubLobby [data-club-room]')).toBeVisible();
    const a=await visit(socialCookie,'Alice');
    await expect(a.locator('#clubLobby')).toContainText('Cine de sexta');
    await a.locator('#clubLobby [data-club-room]').click();await expect(a.locator('#room')).toBeVisible();
    await b.locator('#clubLobby [data-club-room]').click();await expect(b.locator('#room')).toBeVisible();
    await a.locator('#tabs button[data-g="sala"]').click();
    await expect(a.locator('#bPublic')).toBeHidden();
    await a.locator('#bRoomInfo').click();
    await a.locator('#roomInfoForm [name=title]').fill('Cinema de dezembro');
    await a.locator('#roomInfoForm [name=description]').fill('Sessão entre amigos');
    await a.locator('#roomInfoForm [name=theme]').selectOption('retro');
    await a.locator('#roomInfoForm button[type=submit]').click();
    for(const p of [a,b]){await expect(p.locator('#roomName')).toHaveText('Cinema de dezembro');await expect(p.locator('#room')).toHaveAttribute('data-room-theme','retro');}
    expect(clubFixture.room_info.title).toBe('Cinema de dezembro');
    await b.locator('#tabs button[data-g="sala"]').click();await expect(b.locator('#bRoomInfo')).toBeHidden();
    b.on('dialog',d=>d.accept());
    expect((await request.delete(route+'/'+id+'/members/Bob',alice)).status()).toBe(200);
    await expect(b.locator('#lobby')).toBeVisible({timeout:10000});
    const denied=await request.get(route+'/'+id,bob);expect(denied.status()).toBe(404);
    await a.close();
    const again=await visit(socialCookie,'Alice');await again.locator('#clubLobby [data-club-room]').click();
    await expect(again.locator('#roomName')).toHaveText('Cinema de dezembro');
    await expect(again.locator('#room')).toHaveAttribute('data-room-theme','retro');
  }finally{for(const ctx of ctxs)await ctx.close();}
});

test('public club discovery is explicit and owner controls visibility',async({request,browser})=>{
  const route=base+'/api/clubs',id=clubFixture.id;
  membership=null;clubFixture.is_public=false;
  const bob={headers:{Cookie:'cs_sid='+bobCookie,'x-cs':'1'}},alice={headers:{Cookie:'cs_sid='+socialCookie,'x-cs':'1'}};
  expect((await(await request.get(route+'/discover',bob)).json()).clubs).toEqual([]);
  expect((await request.post(route+'/'+id+'/join',{...bob,data:{}})).status()).toBe(404);
  expect((await request.patch(route+'/'+id,{...bob,data:{visibility:'public'}})).status()).toBe(404);
  expect((await request.patch(route+'/'+id,{...alice,data:{visibility:'public'}})).status()).toBe(200);
  const visible=(await(await request.get(route+'/discover',bob)).json()).clubs;
  expect(visible[0].id).toBe(id);expect(visible[0]).not.toHaveProperty('room');
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  try{
    await ctx.addCookies([{name:'cs_sid',value:bobCookie,url:base}]);const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);await expect(p.locator('#bProfile')).toContainText('Bob');
    await p.locator('#clubOpen').click();await p.locator('#clubDiscover').click();
    await expect(p.locator('#clubDiscoverList')).toContainText('Cine de sexta');
    await p.locator('[data-club-join]').click();
    await expect(p.locator('.club-detail')).toContainText('Cine de sexta');
    const joined=await(await request.get(route,bob)).json();expect(joined.clubs[0].role).toBe('accepted');
    expect((await request.patch(route+'/'+id,{...alice,data:{visibility:'private'}})).status()).toBe(200);
    expect((await request.get(route+'/'+id,bob)).status()).toBe(200);
  }finally{await ctx.close();}
});

test('club covers are preset-only and editable by owner',async({browser,request})=>{
  const url=base+'/api/clubs/'+clubFixture.id+'/cover', owner={Cookie:'cs_sid='+socialCookie,'x-cs':'1'},member={Cookie:'cs_sid='+bobCookie,'x-cs':'1'};
  expect((await request.patch(url,{headers:member,data:{cover:'retro'}})).status()).toBe(404);
  expect((await request.patch(url,{headers:owner,data:{cover:'https://untrusted.invalid/image'}})).status()).toBe(400);
  const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}});
  try{
    await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await expect(p.locator('#clubLobby [data-club-detail]')).toBeVisible();
    await p.locator('#clubLobby [data-club-detail]').click();await expect(p.locator('#clubCoverForm')).toBeVisible();
    await p.locator('#clubCoverForm input[value=cosmos]').check();await p.locator('#clubCoverForm button[type=submit]').click();
    await expect(p.locator('.club-cover-wide img')).toHaveAttribute('src','/club-covers/cosmos.webp');
    await expect(p.locator('#clubLobby .club-cover img')).toHaveAttribute('src','/club-covers/cosmos.webp');expect(clubFixture.cover).toBe('cosmos');
    await expect.poll(()=>p.locator('.club-cover-wide img').evaluate(e=>e.naturalWidth)).toBeGreaterThan(0);
    for(const key of ['cinema','noir','retro','cosmos'])expect((await request.get(base+'/club-covers/'+key+'.webp')).status()).toBe(200);
  }finally{await ctx.close();}
});

test('club agenda protects membership and supports mobile scheduling, RSVP and cancellation',async({browser,request})=>{
  const route=base+'/api/clubs',url=route+'/'+clubFixture.id+'/sessions';
  const owner={Cookie:'cs_sid='+socialCookie,'x-cs':'1'},member={Cookie:'cs_sid='+bobCookie,'x-cs':'1'};
  const data={title:'Noite de <cinema>',description:'Sessão de teste',starts_at:new Date(Date.now()+7200000).toISOString()};
  membership='invited';clubFixture.is_public=true;
  expect((await request.get(route+'/sessions')).status()).toBe(401);
  expect((await request.post(url,{headers:member,data})).status()).toBe(404);
  expect((await request.post(url,{headers:owner,data:{...data,starts_at:'2020-01-01T00:00:00Z'}})).status()).toBe(400);
  const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}});
  try{
    await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await expect(p.locator('#clubCalendar')).toBeVisible();
    await p.locator('#clubLobby [data-club-detail]').click();
    await p.locator('#clubSessionNew').click();
    await p.locator('#clubSessionForm input[name=title]').fill(data.title);
    await p.locator('#clubSessionForm textarea').fill(data.description);
    await p.locator('#clubSessionForm button[type=submit]').click();
    await expect(p.locator('#clubDetailAgenda')).toContainText(data.title);
    expect(await p.locator('#clubDetailAgenda cinema').count()).toBe(0);
    const id=clubSessionFixtures[0].id,endpoint=url+'/'+id;
    expect((await(await request.get(route+'/sessions',{headers:member})).json()).sessions).toEqual([]);
    expect((await request.put(endpoint+'/rsvp',{headers:member,data:{attending:true}})).status()).toBe(404);
    membership='accepted';
    expect((await request.put(endpoint+'/rsvp',{headers:member,data:{attending:'true'}})).status()).toBe(400);
    for(let i=0;i<2;i++)expect((await request.put(endpoint+'/rsvp',{headers:member,data:{attending:true}})).status()).toBe(200);
    expect((await(await request.get(route+'/sessions',{headers:member})).json()).sessions[0]).toMatchObject({attending:true,attendee_count:1});
    expect((await request.delete(endpoint,{headers:member})).status()).toBe(404);
    await p.locator('#clubDetailAgenda [data-session-rsvp]').click();
    await expect(p.locator('#clubDetailAgenda [data-session-rsvp]')).toHaveAttribute('aria-pressed','true');
    await expect(p.locator('#clubDetailAgenda')).toContainText('2 presenças');
    await p.locator('#clubDetailAgenda [data-session-rsvp]').focus();
    await request.put(endpoint+'/rsvp',{headers:member,data:{attending:false}});
    await p.evaluate(()=>loadClubSessions());
    await expect(p.locator('#clubDetailAgenda')).toContainText('1 presença confirmada');
    await expect(p.locator('#clubDetailAgenda [data-session-rsvp]')).toBeFocused();

    if(process.env.CS_VISUAL_CHECK){await p.locator('#clubDetailAgenda').scrollIntoViewIfNeeded();await p.screenshot({path:'/tmp/cs-agenda-modal.png'});}
    await p.locator('#mclose').click();await expect(p.locator('#modal')).toBeHidden();
    await p.locator('#clubCalendar').scrollIntoViewIfNeeded();
    await expect(p.locator('#clubCalendarRows')).toContainText(data.title);
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if(process.env.CS_VISUAL_CHECK)await p.screenshot({path:'/tmp/cs-agenda-lobby.png'});
    await p.locator('#clubLobby [data-club-detail]').click();
    p.once('dialog',d=>d.accept());await p.locator('#clubDetailAgenda [data-session-cancel]').click();
    await expect(p.locator('#clubDetailAgenda')).toContainText('Nenhuma sessão');
    expect((await(await request.get(route+'/sessions',{headers:owner})).json()).sessions).toEqual([]);
  }finally{clubSessionFixtures.length=0;clubRsvps.clear();clubFixture.is_public=false;await ctx.close();}
});

test('season calendar and preferences preserve the chosen base palette',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});try{
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    const dates=await p.evaluate(()=>[[2026,11,20],[2027,0,1],[2027,1,9],[2027,5,24],[2027,9,31],[2027,3,4]].map(([y,m,d])=>CineVisual.seasonFor(new Date(y,m,d))));
    expect(dates).toEqual(['natal','ano-novo','carnaval','junina','halloween','off']);
    await p.locator('#rdAppearance').click();await expect(p.locator('#apSeason')).toHaveValue('auto');
    await p.locator('#apSeason').selectOption('halloween');await p.locator('#apApply').click();await expect(p.locator('html')).toHaveAttribute('data-season','halloween');
    await p.reload();await expect(p.locator('html')).toHaveAttribute('data-season','halloween');
    await p.locator('#rdAppearance').click();await p.locator('#apSeason').selectOption('off');await p.locator('#apApply').click();await expect(p.locator('html')).toHaveAttribute('data-season','off');
    await expect(p.locator('html')).toHaveAttribute('data-theme','');
  }finally{await ctx.close();}
});

test('session curtains and reduced motion do not delay shared start',async({browser})=>{
  const contexts=[],pages=[];try{
    const code='curtain-'+Date.now();
    for(const [name,motion] of [['Alice','no-preference'],['Bob','reduce']]){
      const ctx=await browser.newContext({reducedMotion:motion});contexts.push(ctx);const p=await ctx.newPage();pages.push(p);
      await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);await p.locator('#name').fill(name);await p.locator('#code').fill(code);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    }
    const [a,b]=pages;await a.locator('#sessionStart').click();
    await expect(a.locator('.cs-curtain-closing')).toBeVisible();await expect(b.locator('#c321')).toBeVisible();await expect(b.locator('.cs-curtain')).toHaveCount(0);
    await expect(a.locator('.cs-curtain-opening')).toBeVisible({timeout:5000});await expect(a.locator('.cs-curtain')).toHaveCount(0);await expect(b.locator('#c321')).toBeHidden();
    await a.locator('#bLeave').click();await expect(a.locator('#lobby')).toBeVisible();
  }finally{for(const ctx of contexts)await ctx.close();}
});

test('file transmission negotiates with viewers including late join and stops cleanly',async({browser})=>{
  if(process.env.CS_SIGNAL_ONLY)test.info().annotations.push({type:'limitation',description:'ICE media transport not available in restricted network; only signaling and track setup tested.'});
  const file=path.join(fixture,'cast.mp4');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc=size=160x90:rate=15','-f','lavfi','-i','sine=frequency=440','-t','45','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',file]);
  const room='cast-'+Date.now(), contexts=[], errors=[];
  const turn=process.env.CS_LOOPBACK_TURN?await require('./helpers/loopback-turn').startLoopbackTurn():null;
  const visitor=async(name,blockSound=false)=>{
    const ctx=await browser.newContext();contexts.push(ctx);
    if(blockSound)await ctx.addInitScript(()=>{
      const original=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){
        if(this.id==='s'&&!this.muted&&!navigator.userActivation.isActive)return Promise.reject(new DOMException('autoplay','NotAllowedError'));
        return original.call(this);
      };
    });
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>turn&&r.request().url().endsWith('/api/ice')?r.fulfill({json:{relay:true,iceServers:turn.iceServers,status:{state:'ok',relay:true,tcp:true,udp:false}}}):r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);await p.locator('#name').fill(name);await p.locator('#code').fill(room);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();return p;
  };
  const signaling=p=>expect.poll(()=>p.evaluate(()=>({
    stable:Object.values(peers).some(pc=>pc.signalingState==='stable'&&pc.localDescription&&pc.remoteDescription),
    audio:!!scr.srcObject?.getAudioTracks().length,video:!!scr.srcObject?.getVideoTracks().length
  })),{timeout:15000}).toEqual({stable:true,audio:true,video:true});
  const frames=p=>expect.poll(()=>p.locator('#s').evaluate(e=>({width:e.videoWidth,playing:!e.paused})),{timeout:25000}).toEqual({width:160,playing:true});
  try{
    const host=await visitor('Host'), viewer=await visitor('Viewer',true);
    await host.locator('#castfile').setInputFiles(file);
    await host.locator('#v').evaluate(e=>e.play());
    await signaling(viewer);
    if(!process.env.CS_SIGNAL_ONLY)await frames(viewer);
    const late=await visitor('Late');
    await signaling(late);
    if(!process.env.CS_SIGNAL_ONLY)await frames(late);
    if(turn){
      const original=await viewer.evaluate(()=>shareMeta.get(currentSharer).session),originalLate=await late.evaluate(()=>shareMeta.get(currentSharer).session);
      expect(turn.counts.allocations).toBeGreaterThanOrEqual(4);expect(turn.counts.packets).toBeGreaterThan(0);
      await viewer.evaluate(()=>{lastShareRetry=0;requestShareRetry(currentSharer,'relay');});
      await expect.poll(()=>viewer.evaluate(()=>shareMeta.get(currentSharer)?.session)).not.toBe(original);
      await signaling(viewer);await frames(viewer);
      await expect.poll(()=>late.evaluate(()=>shareMeta.get(currentSharer).session)).toBe(originalLate);
      const beforeReconnect=await viewer.evaluate(()=>({id:sock.id,session:shareMeta.get(currentSharer).session}));
      await viewer.evaluate(()=>{sock.disconnect();sock.connect();});
      await expect.poll(()=>viewer.evaluate(x=>!!sock.id&&sock.id!==x.id&&!!shareMeta.get(currentSharer)?.session&&shareMeta.get(currentSharer).session!==x.session,beforeReconnect)).toBe(true);
      await signaling(viewer);await frames(viewer);
      await expect.poll(()=>late.evaluate(()=>shareMeta.get(currentSharer).session)).toBe(originalLate);
      const received=()=>viewer.evaluate(async()=>{const m=shareMeta.get(currentSharer);if(!m)return {video:false,audio:false};const r=await m.pc.getStats();const streams=[...r.values()].filter(x=>x.type==='inbound-rtp');return {video:streams.some(x=>x.kind==='video'&&x.packetsReceived>0&&x.framesDecoded>0),audio:streams.some(x=>x.kind==='audio'&&x.packetsReceived>0)};});
      await expect.poll(received,{timeout:10000}).toEqual({video:true,audio:true});
      // Exercise the actual diagnostic with two local TURN allocations and data-channel echo.
      await viewer.locator('#rdWatchStatus').click();await viewer.locator('#testTurn').click();await expect(viewer.locator('#turnTestResult')).toContainText('funcionando',{timeout:22000});await viewer.locator('#mclose').click();
    }
    await host.locator('#bCast').click();
    await expect(viewer.locator('#s')).toBeHidden();await expect(late.locator('#s')).toBeHidden();
    expect(errors).toEqual([]);
  }finally{await Promise.all(contexts.map(c=>c.close()));if(turn)await turn.close();}
});

test('screen sharing starts, retries over configured relay and stops for mobile viewers',async({browser})=>{
  const hostCtx=await browser.newContext(), viewerCtx=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await hostCtx.addInitScript(()=>{
    Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{configurable:true,value:async()=>{
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
      const paint=canvas.getContext('2d');let frame=0;
      const timer=setInterval(()=>{paint.fillStyle=frame++%2?'#555':'#ca4';paint.fillRect(0,0,320,180);},80);
      const capture=canvas.captureStream(12);
      capture.getVideoTracks()[0].addEventListener('ended',()=>clearInterval(timer),{once:true});
      return capture;
    }});
  });
  const room='screen-'+Date.now(), errs=[];
  const turn=process.env.CS_LOOPBACK_TURN?await require('./helpers/loopback-turn').startLoopbackTurn():null;
  const join=async(ctx,name)=>{
    const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
    await p.route('**/*',r=>r.request().url().endsWith('/api/ice')?r.fulfill({json:{relay:true,iceServers:turn?turn.iceServers:[{urls:'turn:127.0.0.1:3478',username:'test',credential:'test'},{urls:'turn:127.0.0.1:3478?transport=tcp',username:'test',credential:'test'}]}}):r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);if(await p.locator('#rdMobileEntry').isVisible())await p.locator('#rdMobileEntry').click();
    await p.locator('#name').fill(name);await p.locator('#code').fill(room);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();return p;
  };
  try{
    const host=await join(hostCtx,'Host'),viewer=await join(viewerCtx,'Mobile'),other=await join(hostCtx,'Other');
    await host.locator('#bShare').click();
    await expect(host.locator('#shareStatusText')).toContainText('Transmitindo');
    const state=p=>p.evaluate(()=>({stable:[...shareMeta.values()].some(m=>m.pc.signalingState==='stable'&&m.ready),relay:[...shareMeta.values()].some(m=>m.pc.getConfiguration().iceTransportPolicy==='relay')}));
    await expect.poll(()=>state(viewer)).toEqual({stable:true,relay:false});
    await expect.poll(()=>viewer.locator('#s').evaluate(e=>e.srcObject?.getVideoTracks().length)).toBe(1);
    await viewer.locator('#rdWatchStatus').click();await expect(viewer.locator('#diagnosticBody')).toContainText('Quadros/s');
    if(process.env.CS_VISUAL_CHECK)await viewer.screenshot({path:'/tmp/cs-diagnostics-mobile.png'});
    await viewer.locator('#mclose').click();
    await expect.poll(()=>state(other)).toEqual({stable:true,relay:false});
    const originalOther=await other.evaluate(()=>shareMeta.get(currentSharer).session);
    const originalViewer=await viewer.evaluate(()=>shareMeta.get(currentSharer).session);
    const frames=()=>expect.poll(()=>viewer.locator('#s').evaluate(v=>v.videoWidth>0&&!v.paused),{timeout:15000}).toBe(true);
    if(turn){await frames();await expect(viewer.locator('#shareOverlay')).toBeHidden();await viewer.evaluate(()=>requestShareRetry(currentSharer,'relay'));}
    else {await expect(viewer.locator('#shareOverlay')).toBeVisible();await expect(viewer.locator('#rdWatchLabel')).toHaveText('Aguardando transmissão');await viewer.locator('#shareOverlayAction').click();}
    await expect.poll(()=>state(viewer)).toEqual({stable:true,relay:true});
    await expect.poll(()=>viewer.evaluate(()=>shareMeta.get(currentSharer).session)).not.toBe(originalViewer);
    await expect.poll(()=>other.evaluate(()=>shareMeta.get(currentSharer).session)).toBe(originalOther);
    await expect.poll(()=>state(host)).toEqual({stable:true,relay:true});
    if(turn)await frames();
    // Force the next bounded retry without waiting for the full production timeout.
    await viewer.evaluate(()=>{lastShareRetry=0;shareRetry=1;shareFailure(currentSharer);});
    await expect.poll(()=>viewer.evaluate(()=>shareMeta.get(currentSharer)?.strategy)).toBe('tcp');
    await expect.poll(()=>viewer.evaluate(()=>shareMeta.get(currentSharer)?.pc.signalingState)).toBe('stable');
    const tcpState=await viewer.evaluate(()=>({policy:shareMeta.get(currentSharer).pc.getConfiguration().iceTransportPolicy,onlyTcp:shareMeta.get(currentSharer).pc.getConfiguration().iceServers.every(x=>String(x.urls).includes('transport=tcp'))}));
    expect(tcpState).toEqual({policy:'relay',onlyTcp:true});
    await expect.poll(()=>host.evaluate(()=>[...shareMeta.values()].some(m=>m.strategy==='tcp'&&m.pc.getConfiguration().iceTransportPolicy==='relay'))).toBe(true);
    await expect.poll(()=>other.evaluate(()=>shareMeta.get(currentSharer).session)).toBe(originalOther);
    const beforeReconnect=await viewer.evaluate(()=>({id:sock.id,session:shareMeta.get(currentSharer).session}));
    await viewer.evaluate(()=>{sock.disconnect();sock.connect();});
    await expect.poll(()=>viewer.evaluate(x=>!!sock.id&&sock.id!==x.id&&[...shareMeta.values()].some(m=>m.session!==x.session&&m.ready&&m.pc.signalingState==='stable'),beforeReconnect)).toBe(true);
    if(turn)await frames();
    await expect.poll(()=>other.evaluate(()=>shareMeta.get(currentSharer).session)).toBe(originalOther);
    if(turn){await frames();expect(turn.counts.packets).toBeGreaterThan(0);}
    await host.locator('#shareAction').click();
    await expect(viewer.locator('#s')).toBeHidden();
    await expect(viewer.locator('#shareStatus')).toBeHidden();
    await expect(viewer.locator('#shareOverlay')).toBeHidden();
    await expect(viewer.locator('#rdShareRetry')).toBeHidden();
    expect(errs).toEqual([]);
  }finally{await hostCtx.close();await viewerCtx.close();if(turn)await turn.close();}
});

test('profile cover selection previews and persists approved images only',async({browser,request})=>{
  const headers={Cookie:'cs_sid='+socialCookie,'x-cs':'1'};
  expect((await request.patch(base+'/api/me',{headers,data:{avatar:0,cover:'https://untrusted.invalid/img'}})).status()).toBe(400);
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try{
    await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);await p.locator('#bProfile').click();await expect(p.locator('#pform')).toBeVisible();
    await p.locator('#pform input[value=retro]').check();await expect(p.locator('.profile-banner')).toHaveAttribute('data-cover','retro');
    const oldForm=await p.locator('#pform').elementHandle();
    await p.locator('#pform button[type=submit],#pform button:not([type])').last().click();
    await p.waitForFunction(form=>!form.isConnected,oldForm);
    await expect.poll(async()=> (await(await request.get(base+'/api/me',{headers})).json()).user.cover).toBe('retro');
    await expect(p.locator('.profile-banner')).toHaveAttribute('data-cover','retro');
    if(process.env.CS_VISUAL_CHECK){await p.locator('.profile-banner').scrollIntoViewIfNeeded();await p.screenshot({path:'/tmp/cs-profile.png'});}
  }finally{await ctx.close();}
});
test('TV mode preserves room and local volume on desktop and mobile',async({browser})=>{
  const contexts=[];try{
    const code='tv-'+Date.now(),pages=[];
    for(const [name,viewport] of [['Host',{width:1440,height:900}],['Mobile',{width:390,height:844}]]){
      const c=await browser.newContext({viewport,reducedMotion:'reduce'});contexts.push(c);
      const p=await c.newPage();pages.push(p);await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
      await p.goto(base);if(await p.locator('#rdMobileEntry').isVisible())await p.locator('#rdMobileEntry').click();
      await p.locator('#name').fill(name);await p.locator('#code').fill(code);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    }
    const [host,mobile]=pages;
    await host.locator('#bLink').click();await host.locator('#videoSourceUrl').fill(base+'/__test/test.m3u8');await host.locator('#videoSourceSubmit').click();
    for(const p of pages)await expect.poll(()=>p.locator('#v').evaluate(v=>v.videoWidth),{timeout:20000}).toBeGreaterThan(0);
    for(const [p,name] of [[host,'desktop'],[mobile,'mobile']]){
      await p.locator('#rdTV').click();
      await expect(p.locator('#tvControls')).toBeVisible();await expect(p.locator('#room aside')).toBeHidden();
      await expect(p.locator('#room .stage')).toBeVisible();
      await p.locator('#tvVolume').fill('35');await expect(p.locator('#playerVolume')).toHaveValue('35');
      await p.locator('#tvMute').click();await expect(p.locator('#tvMute')).toHaveAttribute('aria-pressed','true');
      await expect.poll(()=>p.locator('#v').evaluate(v=>v.volume)).toBe(.35);
      if(process.env.CS_VISUAL_CHECK)await p.screenshot({path:'/tmp/cs-tv-'+name+'.png'});
      await p.locator('#tvExit').click();await expect(p.locator('#tvControls')).toBeHidden();
      await expect(p.locator('#room aside')).toBeVisible();await expect(p.locator('#rdTV')).toHaveAttribute('aria-pressed','false');
    }
    await expect(mobile.locator('#count')).toContainText('2');
    await host.locator('#playerVolume').fill('70');await expect.poll(()=>mobile.locator('#v').evaluate(v=>v.volume)).toBe(.35);
  }finally{for(const ctx of contexts)await ctx.close();}
});

test('old backups receive the default profile cover without replacing existing choices',async()=>{
  const {restoreBackup}=require('../backup');const restored=[];
  const db={query:async(sql,args)=>{if(sql.startsWith('SELECT EXISTS'))return {rows:[{occupied:false}]};if(sql.startsWith('INSERT INTO "users"'))restored.push(JSON.parse(args[0]));return {rows:[]};},release(){}};
  await restoreBackup({connect:async()=>db},{records:[{table:'users',row:{id:1}},{table:'users',row:{id:2,profile_cover:'noir'}}]});
  expect(restored).toEqual([{share_profile:false,profile_cover:'cinema',id:1},{share_profile:false,profile_cover:'noir',id:2}]);
});

test('telemetry reports deltas without exposing ICE addresses and adapts with hysteresis',()=>{
  const rtc=require('../public/rtc-health');
  const report=(timestamp,bytes,frames,packets,lost)=>new Map([
    ['in',{id:'in',type:'inbound-rtp',kind:'video',timestamp,bytesReceived:bytes,framesDecoded:frames,packetsReceived:packets,packetsLost:lost,frameWidth:640,frameHeight:360,transportId:'transport'}],
    ['transport',{type:'transport',selectedCandidatePairId:'pair'}],
    ['pair',{type:'candidate-pair',currentRoundTripTime:.12,localCandidateId:'local',remoteCandidateId:'remote',availableOutgoingBitrate:1000000}],
    ['local',{candidateType:'relay',address:'192.0.2.50'}],['remote',{candidateType:'host',address:'192.0.2.51'}]
  ]);
  const first=rtc.sample(report(1000,1000,10,100,0),false,null);
  expect(first.view.kbps).toBeNull();
  const second=rtc.sample(report(3000,251000,50,190,10),false,first.next);
  expect(second.view).toMatchObject({fps:20,kbps:1000,rtt:120,loss:.1,route:'turn'});
  expect(JSON.stringify(second.view)).not.toContain('192.0.2.');
  const poor={loss:.1,rtt:500,available:400,limitation:'bandwidth'};
  let state=rtc.adapt(null,poor,1500);expect(state.kbps).toBe(1500);
  state=rtc.adapt(state,poor,1500);expect(state.kbps).toBeLessThan(1500);
  const reduced=state.kbps;const good={loss:0,rtt:50,available:4000,limitation:'none'};
  for(let i=0;i<3;i++)state=rtc.adapt(state,good,1500);
  expect(state.kbps).toBe(reduced);state=rtc.adapt(state,good,1500);expect(state.kbps).toBeGreaterThan(reduced);
});
test('mobile chat mentions select the recipient and voice control is independent',async({browser})=>{
  const contexts=[];try{
    const room='mention-'+Date.now(),pages=[];
    for(const [name,viewport] of [['Bia',{width:1440,height:900}],['Leo',{width:390,height:844}]]){
      // Simulate separate visitors so earlier room tests do not exhaust this IP's join limit.
      const ctx=await browser.newContext({viewport,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':name==='Bia'?'192.0.2.26':'192.0.2.27'}});contexts.push(ctx);
      const p=await ctx.newPage();pages.push(p);await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);if(await p.locator('#rdMobileEntry').isVisible())await p.locator('#rdMobileEntry').click();await p.locator('#name').fill(name);await p.locator('#code').fill(room);await p.locator('#enter').click();await expect(p.locator('#room')).toBeVisible();
    }
    const [bia,leo]=pages;
    await leo.locator('#msg').fill('@Bi');await expect(leo.locator('#mentionList [role=option]')).toHaveText('@Bia');
    if(process.env.CS_VISUAL_CHECK)await leo.screenshot({path:'/tmp/cs-mention-mobile.png'});
    await leo.locator('#msg').press('Enter');await expect(leo.locator('#msg')).toHaveValue('@Bia ');await expect(leo.locator('#mentionList')).toBeHidden();
    await leo.locator('#msg').fill('@Bia vamos assistir?');await leo.locator('#msg').press('Enter');
    await expect(bia.locator('#log .msg.me .mtext').last()).toContainText('@Bia vamos assistir?');
    await leo.locator('#msg').fill('@Biazinha teste');await leo.locator('#msg').press('Enter');
    await expect(bia.locator('#log .msg').last()).not.toHaveClass(/\bme\b/);
    await bia.locator('#rdWatchStatus').click();await expect(bia.locator('#diagnosticBody')).toContainText('Nenhuma transmissão');await bia.locator('#mclose').click();
    await bia.locator('#tabs button[data-g=sala]').click();
    await bia.evaluate(()=>{const a=document.createElement('audio');a.id='va-test';document.body.append(a);});
    await bia.locator('#voiceVolume').fill('25');await expect.poll(()=>bia.locator('#va-test').evaluate(a=>a.volume)).toBe(.25);
    await expect(bia.locator('#playerVolume')).toHaveValue('100');
    await bia.locator('#voiceMute').click();await expect.poll(()=>bia.locator('#va-test').evaluate(a=>a.muted)).toBe(true);
    await expect.poll(()=>bia.locator('#v').evaluate(v=>v.muted)).toBe(false);
  }finally{for(const ctx of contexts)await ctx.close();}
});

test('private diary and club wall: access boundaries and mobile economy preference',async({request,browser})=>{
  const alice={cookie:'cs_sid='+socialCookie,'x-cs':'1'},bob={cookie:'cs_sid='+bobCookie,'x-cs':'1'};
  const data={title:'Teste de cinema',day:'2026-12-21',kind:'watched',note:'Privado'};
  expect((await request.post(base+'/api/me/diary',{headers:alice,data:{...data,day:'2026-02-30'}})).status()).toBe(400);
  const result=await request.post(base+'/api/me/diary',{headers:alice,data});expect(result.status()).toBe(201);const {id}=await result.json();
  expect((await (await request.get(base+'/api/me/diary',{headers:bob})).json()).entries).toEqual([]);
  expect((await request.delete(base+'/api/me/diary/'+id,{headers:bob})).status()).toBe(404);
  const url=base+'/api/clubs/'+clubFixture.id+'/posts';membership='invited';
  expect((await request.get(url,{headers:bob})).status()).toBe(404);
  expect((await request.post(url,{headers:bob,data:{body:'sem acesso'}})).status()).toBe(404);
  const post=await request.post(url,{headers:alice,data:{body:'Uma sessão em breve'}});expect(post.status()).toBe(201);
  const pid=(await post.json()).id;membership='accepted';
  expect((await (await request.get(url,{headers:bob})).json()).posts[0].body).toBe('Uma sessão em breve');
  expect((await request.delete(url+'/'+pid,{headers:bob})).status()).toBe(404);
  const ctx=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'});const errs=[];
  try{await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);await p.locator('#bProfile').click();await p.locator('[data-t="diario"]').click();await expect(p.locator('.journal-row')).toContainText('Teste de cinema');await p.locator('[data-t="retrospectiva"]').click();await expect(p.locator('#mbody')).toContainText('O seu cinema em');await p.locator('#rdProfileLook').click();await p.locator('#apEconomy').selectOption('on');await p.locator('#apApply').click();await expect(p.locator('html')).toHaveAttribute('data-economy','on');await p.reload();await expect(p.locator('html')).toHaveAttribute('data-economy','on');expect(errs).toEqual([]);
  }finally{await ctx.close();}
  expect((await request.delete(url+'/'+pid,{headers:alice})).status()).toBe(200);
  expect((await request.delete(base+'/api/me/diary/'+id,{headers:alice})).status()).toBe(200);
});

test('Cinema Club lobby responds to small screens without clipping its room entry',async({browser})=>{
  for(const width of [320,390,768,1024,1440]){
    const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<=768,hasTouch:width<=768,reducedMotion:'reduce'});
    try{
      const p=await ctx.newPage();
      await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
      await p.goto(base);
      await p.evaluate(()=>document.fonts.ready);
      await expect(p.locator('.hero-copy h1')).toBeVisible();
      expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if(width<=768){
        await expect(p.locator('#rdMobileEntry')).toBeVisible();
        await p.locator('#rdMobileEntry').click();
      }
      await expect(p.locator('#name')).toBeVisible();
      await expect(p.locator('#code')).toBeVisible();
      await p.locator('#rdCreateMode').click();
      await expect(p.locator('#create')).toBeVisible();
      await p.locator('#rdJoinMode').click();
      await expect(p.locator('#enter')).toBeVisible();
      expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await p.locator('#enter').boundingBox()).toMatchObject({height:expect.any(Number)});
    }finally{await ctx.close();}
  }
});

test('Cinema Club navigation and genre filter work on mobile without changing search',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage();
    const movies=[{id:123,title:'Drama exemplo',year:'2024',type:'movie',genre:'Drama'},{id:456,title:'Ficção exemplo',year:'2025',type:'movie',genre:'Action, Sci-Fi'},{id:789,title:'Sem gênero',type:'movie'}];
    await p.route('**/*',r=>{
      const url=r.request().url();
      if(url.includes('/api/movies/discover'))return r.fulfill({json:{movies}});
      if(url.includes('/api/movies/search'))return r.fulfill({json:{results:[movies[0]]}});
      return url.startsWith(base+'/')?r.continue():r.abort();
    });
    await p.goto(base);
    await expect(p.locator('.side-rail')).toBeVisible();
    await p.locator('.side-rail a[href="#catalog"]').tap();
    await expect(p.locator('#catGenres')).toBeVisible();
    await p.getByRole('button',{name:'Ficção científica',exact:true}).tap();
    await expect(p.locator('#catGrid .cat-card')).toHaveCount(1);
    await expect(p.locator('#catGrid')).toContainText('Ficção exemplo');
    await expect(p.getByRole('button',{name:'Ficção científica',exact:true})).toHaveAttribute('aria-pressed','true');
    await p.getByRole('button',{name:'Todos os gêneros',exact:true}).tap();
    await expect(p.locator('#catGrid .cat-card')).toHaveCount(3);
    await p.locator('#catQuery').fill('Drama');
    await p.locator('#catForm').press('Enter');
    await expect(p.locator('#catGenres')).toBeHidden();
    await expect(p.locator('#catGrid .cat-card')).toHaveCount(1);
    await p.locator('#rdHome').tap();
    await p.locator('#rdNew').tap();
    await expect(p.locator('#rdEntry #name')).toBeVisible();
    await expect(p.locator('.side-rail')).toBeHidden();
    expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }finally{await ctx.close();}
});

test('mobile room fits short phones, tablets and sideways phones with usable chat and tools',async({browser})=>{
  const sizes=[[320,568],[360,640],[390,844],[412,915],[768,1024],[844,390],[915,412]];
  for(const [i,[width,height]] of sizes.entries()){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.'+(40+i)}});
    try{
      const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
      await p.goto(base);await expect(p.locator('#rdMobileEntry')).toBeVisible();
      await p.locator('#rdMobileEntry').tap();await p.locator('#name').fill('Visitante com nome longo');await p.locator('#code').fill('mobile-size-'+width);await p.locator('#enter').tap();
      await expect(p.locator('#room')).toBeVisible();
      for(const id of ['#msg','#send','#mtabs'])await expect(p.locator(id)).toBeInViewport({ratio:1});
      expect((await p.locator('#log').boundingBox()).height).toBeGreaterThanOrEqual(135);
      expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await p.locator('#mtTools').tap();await expect(p.locator('#panel')).toBeVisible();
      expect((await p.locator('#panel').boundingBox()).height).toBeGreaterThanOrEqual(200);
      await p.locator('#connectionDetails').scrollIntoViewIfNeeded();
      await p.locator('#connectionDetails').tap();await expect(p.locator('#diagnosticBody')).toBeVisible();
      await expect(p.locator('#mclose')).toBeInViewport({ratio:1});await p.locator('#mclose').tap();await expect(p.locator('#modal')).toBeHidden();
      await p.locator('#mtPeople').tap();await expect(p.locator('#who')).toContainText('Visitante com nome longo');
      await p.locator('#mtChat').tap();await expect(p.locator('#send')).toBeInViewport({ratio:1});
      if(width===390){
        await p.setViewportSize({width:915,height:412});
        await expect(p.locator('#send')).toBeInViewport({ratio:1});await expect(p.locator('#mtabs')).toBeVisible();
        const side=await p.locator('aside').boundingBox(),stage=await p.locator('.stage').boundingBox();
        expect(side.x).toBeGreaterThan(stage.x+stage.width-2);
        await p.setViewportSize({width:390,height:844});await expect(p.locator('#send')).toBeInViewport({ratio:1});
      }
      if(process.env.CS_VISUAL_CHECK)await p.screenshot({path:'/tmp/cs-mobile-matrix-'+width+'.png'});
      expect(errors).toEqual([]);
    }finally{await ctx.close();}
  }
});

test('mobile send keeps composer focused when keyboard is open, and fullscreen has a fallback',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.60'}});
  try{
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await p.locator('#rdMobileEntry').tap();await p.locator('#name').fill('Teclado');await p.locator('#code').fill('mobile-send');await p.locator('#enter').tap();await expect(p.locator('#room')).toBeVisible();
    await p.locator('#msg').focus();await p.setViewportSize({width:320,height:300});await expect(p.locator('#room')).toHaveClass(/chat-keyboard/);
    await expect(p.locator('#send')).toBeInViewport({ratio:1});await p.locator('#msg').fill('Mensagem pelo botão');
    await p.locator('#send').tap();await expect(p.locator('#log')).toContainText('Mensagem pelo botão');
    await expect(p.locator('#msg')).toBeFocused();await expect(p.locator('#msg')).toHaveValue('');
    await p.locator('#chatMore').tap();await expect(p.locator('#bPhoto')).toBeInViewport({ratio:1});await expect(p.locator('#msg')).toBeFocused();
    await p.locator('#chatMore').tap();await p.locator('#msg').blur();await p.setViewportSize({width:320,height:568});
    await expect(p.locator('#room')).not.toHaveClass(/chat-keyboard/);
    await p.locator('#expandChat').tap();await expect(p.locator('.stage')).toBeHidden();
    await p.locator('#expandChat').tap();await expect(p.locator('.stage')).toBeVisible();
    await p.evaluate(()=>Object.defineProperty(document.querySelector('.stage'),'requestFullscreen',{value:undefined,configurable:true}));
    await p.locator('#rdFull').tap();await expect(p.locator('#tvControls')).toBeVisible();await expect(p.locator('#tvExit')).toBeInViewport({ratio:1});
    await p.locator('#tvExit').tap();await expect(p.locator('#send')).toBeInViewport({ratio:1});
    await p.locator('#mtTools').tap();await p.locator('#bLink').tap();
    await p.locator('#videoSourceUrl').fill(base+'/__test/test.m3u8');await p.locator('#videoSourceSubmit').tap();
    await expect(p.locator('#room')).toHaveAttribute('data-m','chat');await expect(p.locator('.stage')).toBeVisible();
    await expect.poll(()=>p.locator('#v').evaluate(v=>v.videoWidth),{timeout:15000}).toBeGreaterThan(0);
  }finally{await ctx.close();}
});

test('mobile profile, clubs and dialogs keep close controls reachable while scrolling and typing',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.61'}});
  try{
    await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);
    const p=await ctx.newPage();await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());await p.goto(base);
    await p.locator('#bProfile').tap();await expect(p.locator('#pform')).toBeVisible();
    await p.locator('#pform input[name=status]').scrollIntoViewIfNeeded();
    await expect(p.locator('#mclose')).toBeInViewport({ratio:1});
    expect(await p.locator('#pform input[name=status]').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    await p.locator('#pform input[name=status]').focus();await p.setViewportSize({width:320,height:300});
    await expect(p.locator('#mclose')).toBeInViewport({ratio:1});await p.locator('#pform input[name=status]').scrollIntoViewIfNeeded();
    await expect(p.locator('#pform input[name=status]')).toBeInViewport({ratio:1});
    await p.locator('#pform input[name=status]').blur();await p.setViewportSize({width:320,height:568});
    await p.locator('#mclose').tap();await expect(p.locator('#modal')).toBeHidden();
    await p.locator('.side-rail a[href="#clubs"]').tap();await expect(p.locator('.side-rail a[href="#clubs"]')).toHaveAttribute('aria-current','location');
    await p.locator('#clubLobby [data-club-detail]').tap();await expect(p.locator('.club-detail')).toBeVisible();
    await p.locator('#clubInviteForm').scrollIntoViewIfNeeded();await expect(p.locator('#mclose')).toBeInViewport({ratio:1});
    await p.locator('#clubInviteForm input').focus();await p.setViewportSize({width:320,height:300});
    await p.locator('#clubInviteForm input').scrollIntoViewIfNeeded();await expect(p.locator('#clubInviteForm input')).toBeInViewport({ratio:1});
    await p.locator('#mclose').tap();await expect(p.locator('#modal')).toBeHidden();
    await p.setViewportSize({width:320,height:568});await p.locator('#rdHome').tap();
    expect(await p.evaluate(()=>location.hash)).toBe('');await expect(p.locator('#rdHome')).toHaveAttribute('aria-current','location');
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await ctx.close();}
});

test('mobile catalog genre strip responds to touch swipe without triggering a filter',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage(),genres=['Action','Adventure','Animation','Biography','Comedy','Crime','Drama','Fantasy','History','Horror','Mystery','Romance','Sci-Fi','Thriller'];
    const movies=genres.map((genre,i)=>({id:1000+i,title:'Título '+i,type:'movie',year:'2024',genre}));
    await p.route('**/*',r=>r.request().url().includes('/api/movies/discover')?r.fulfill({json:{movies}}):r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);await p.locator('.side-rail a[href="#catalog"]').tap();await expect(p.locator('#catGenres')).toBeVisible();
    await p.locator('#catGenres').scrollIntoViewIfNeeded();
    const rect=await p.locator('#catGenres').boundingBox(),cdp=await ctx.newCDPSession(p);
    expect(await p.locator('#catGenres').evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);
    const y=rect.y+rect.height/2,x=rect.x+rect.width-25;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(let i=1;i<=9;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-(rect.width-50)*i/9,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect.poll(()=>p.locator('#catGenres').evaluate(e=>e.scrollLeft)).toBeGreaterThan(60);
    await expect(p.locator('#catGenres button[aria-pressed=true]')).toHaveText('Todos os gêneros');
    await p.getByRole('button',{name:'Ficção científica',exact:true}).tap();
    await expect(p.locator('#catGrid .cat-card')).toHaveCount(1);
    await p.locator('#catQuery').focus();await p.setViewportSize({width:320,height:300});
    await expect(p.locator('.side-rail')).toBeHidden();
    await p.locator('#catQuery').blur();await p.setViewportSize({width:320,height:568});
    await expect(p.locator('.side-rail')).toBeVisible();
  }finally{await ctx.close();}
});

test('catalog recovers from errors and preserves search when opening the watchlist',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage();let discover=0;
    await p.route('**/*',async r=>{
      const url=r.request().url();
      if(url.includes('/api/movies/discover')){
        discover++;
        if(discover===1){await new Promise(resolve=>setTimeout(resolve,600));return r.fulfill({status:503,json:{error:'Seleção indisponível. Tente novamente.'}});}
        return r.fulfill({json:{movies:[]}});
      }
      if(url.includes('/api/movies/search'))return r.fulfill({json:{results:[{id:12345,title:'Um filme de teste',year:'2025',type:'movie'}]}});
      return url.startsWith(base+'/')?r.continue():r.abort();
    });
    await p.goto(base);await p.locator('.side-rail a[href="#catalog"]').tap();
    await p.locator('#catSaved').tap();
    await expect(p.locator('#catTitle')).toHaveText('Minha lista');
    await p.locator('#catSaved').tap();
    await expect(p.locator('#catRetry')).toBeVisible();
    await p.locator('#catRetry').tap();
    await expect(p.locator('#catStatus')).toHaveText('0 títulos');
    await expect(p.locator('#catGrid')).toContainText('Nenhum título disponível');
    await p.locator('#catQuery').fill('teste');await p.locator('#catForm button[type=submit]').tap();
    const save=p.locator('#catGrid [data-save-cat]');
    await expect(save).toBeVisible();await save.focus();await save.press('Space');
    await expect(save).toHaveAttribute('aria-pressed','true');await expect(save).toBeFocused();
    await p.locator('#catSaved').tap();await expect(p.locator('#catTitle')).toHaveText('Minha lista');
    await p.locator('#catSaved').tap();await expect(p.locator('#catTitle')).toHaveText('Resultados da busca');
    await expect(p.locator('#catGrid')).toContainText('Um filme de teste');
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await ctx.close();}
});

test('chat preserves drafts during disconnection and clears after confirmed delivery',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.75'}});
  try{
    const p=await ctx.newPage();
    await p.goto(base);if(await p.locator('#rdMobileEntry').isVisible())await p.locator('#rdMobileEntry').click();
    await p.locator('#name').fill('Teste');await p.locator('#code').fill('confirm-'+Date.now());await p.locator('#enter').click();
    await expect(p.locator('#room')).toBeVisible();
    await p.evaluate(()=>sock.disconnect());await expect(p.locator('#offline')).toBeVisible();
    await p.locator('#msg').fill('Mensagem preservada');await p.locator('#msg').press('Enter');
    await expect(p.locator('#msg')).toHaveValue('Mensagem preservada');
    await p.evaluate(()=>sock.connect());await expect(p.locator('#offline')).toBeHidden();
    await p.locator('#msg').press('Enter');
    await expect(p.locator('#log .mtext')).toHaveText('Mensagem preservada');await expect(p.locator('#msg')).toHaveValue('');
    await expect(p.locator('#send')).toBeEnabled();
  }finally{await ctx.close();}
});

test('quality endpoint rejects unsafe metrics and requires same-origin requests',async({request})=>{
  const endpoint=base+'/api/quality',headers={'x-cs':'1','X-Forwarded-For':'198.51.100.90'};
  expect((await request.post(endpoint,{data:{metric:'LCP',value:2300}})).status()).toBe(403);
  expect((await request.post(endpoint,{headers:{...headers,origin:'https://other.invalid'},data:{metric:'LCP',value:2300}})).status()).toBe(403);
  expect((await request.post(endpoint,{headers,data:{metric:'LCP',value:2300}})).status()).toBe(204);
  expect((await request.post(endpoint,{headers,data:{metric:'user_email',value:1}})).status()).toBe(400);
  expect((await request.post(endpoint,{headers,data:{metric:'LCP',value:Infinity}})).status()).toBe(400);
  expect((await request.get(base+'/vendor/web-vitals-6.2.3.js')).status()).toBe(200);
  expect((await request.get(base+'/vendor/workbox-7.4.1/workbox-core.prod.js')).status()).toBe(200);
  expect((await request.get(base+'/vendor/workbox-7.4.1/package.json')).status()).toBe(404);
});

test('workbox serves a generic offline page and never caches account or room data',async({browser})=>{
  const ctx=await browser.newContext({reducedMotion:'reduce'});
  try{
    const p=await ctx.newPage();
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base);
    await p.evaluate(()=>navigator.serviceWorker.ready);
    await p.reload({waitUntil:'domcontentloaded'});
    await expect.poll(()=>p.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await p.evaluate(async()=>{await fetch('/logo-sofa.png');await fetch('/api/config');await fetch('/api/me');});
    await expect.poll(()=>p.evaluate(async()=>{const c=await caches.open('cs-public-v1-assets');return !!await c.match('/logo-sofa.png');})).toBe(true);
    expect(await p.evaluate(async()=>{const keys=await caches.keys();const requests=(await Promise.all(keys.map(async k=>(await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)))).flat();return requests.some(p=>p.startsWith('/api/')||p.startsWith('/socket.io/')||p==='/');})).toBe(false);
    await ctx.setOffline(true);
    await p.reload({waitUntil:'domcontentloaded'});
    await expect(p.getByRole('heading',{name:'Sem conexão no momento.'})).toBeVisible();
    await expect(p.getByRole('button',{name:'Tentar novamente'})).toBeVisible();
    await ctx.setOffline(false);
    await p.getByRole('button',{name:'Tentar novamente'}).click();
    await expect(p.locator('#lobby')).toBeVisible();
  }finally{await ctx.close();}
});

test('native radio media controls and playback wake lock release on pause',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.91'}});
  try{
    await ctx.addInitScript(()=>{
      window.mediaHandlers={};window.mediaState={setActionHandler:(n,f)=>window.mediaHandlers[n]=f};
      Object.defineProperty(navigator,'mediaSession',{configurable:true,value:window.mediaState});
      window.MediaMetadata=class{constructor(data){Object.assign(this,data);}};
      window.wakeRequests=0;window.wakeReleases=0;
      Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{
        window.wakeRequests++;const lock=new EventTarget();lock.released=false;
        lock.release=async()=>{if(!lock.released){lock.released=true;window.wakeReleases++;lock.dispatchEvent(new Event('release'));}};return lock;
      }}});
    });
    const p=await ctx.newPage();await p.goto(base);
    if(await p.locator('#sofaRadioAudio').evaluate(v=>v.paused))await p.locator('#radioToggle').tap();
    await expect.poll(()=>p.evaluate(()=>window.mediaState.metadata?.title)).toBe('Trance (Instrumental)');
    await p.evaluate(()=>window.mediaHandlers.pause());
    await expect.poll(()=>p.locator('#sofaRadioAudio').evaluate(v=>v.paused)).toBe(true);
    await p.evaluate(()=>window.mediaHandlers.play());
    await expect.poll(()=>p.locator('#sofaRadioAudio').evaluate(v=>v.paused)).toBe(false);
    await p.locator('#rdMobileEntry').tap();await p.locator('#name').fill('Mobile mídia');await p.locator('#code').fill('wake-'+Date.now());await p.locator('#enter').tap();
    await expect(p.locator('#room')).toBeVisible();
    await expect.poll(()=>p.evaluate(()=>window.mediaState.metadata)).toBeNull();
    await p.locator('#mtTools').tap();await p.locator('#bLink').tap();await p.locator('#videoSourceUrl').fill(base+'/__test/test.m3u8');await p.locator('#videoSourceSubmit').tap();
    await expect.poll(()=>p.locator('#v').evaluate(v=>v.readyState)).toBeGreaterThan(0);
    await p.locator('#v').evaluate(v=>v.play());
    await expect.poll(()=>p.evaluate(()=>window.wakeRequests)).toBeGreaterThan(0);
    await p.locator('#v').evaluate(v=>v.pause());
    await expect.poll(()=>p.evaluate(()=>window.wakeReleases)).toBeGreaterThan(0);
  }finally{await ctx.close();}
});

test('push subscription validation rejects internal and untrusted endpoints and sends only generic content',async()=>{
  const {createPush,validSubscription}=require('../push-service'),webpush=require('web-push');
  const key=webpush.generateVAPIDKeys(),auth=crypto.randomBytes(16).toString('base64url');
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-fixture',keys:{p256dh:key.publicKey,auth}};
  expect(validSubscription(sub)).toEqual(sub);
  for(const endpoint of ['https://127.0.0.1/test','https://fcm.googleapis.com.evil.invalid/test','http://fcm.googleapis.com/test','https://user@fcm.googleapis.com/test','https://fcm.googleapis.com:444/test'])expect(validSubscription({...sub,endpoint})).toBeNull();
  const queries=[];let delivered;
  const deliver=async(s,p,o)=>{delivered={s,p:JSON.parse(p),o};return{};};
  {
    const push=createPush(async(sql,args=[])=>{queries.push({sql,args});if(sql.startsWith('SELECT public_key'))return{rows:[{public_key:key.publicKey,private_key:key.privateKey}]};if(sql.startsWith('SELECT p.endpoint'))return{rows:[{endpoint:sub.endpoint,p256dh:key.publicKey,auth}]};if(sql.startsWith('INSERT INTO push_subscriptions'))return{rows:[{endpoint:sub.endpoint}]};return{rows:[]};},s=>s,'https://cine-sofa.onrender.com',deliver);
    expect(await push.subscribe({id:5,tok:'test-session'},sub)).toBe(true);
    expect(await push.send(5,'room','demo-room')).toBe(1);
    expect(delivered.p).toEqual({kind:'room',room:'demo-room'});
    expect(await push.send(5,'room','demo-room')).toBe(0);
    await push.unsubscribe({id:5,tok:'test-session'},sub.endpoint);
    expect(queries.at(-1).args).toEqual([sub.endpoint,'test-session']);
  }
});

test('push configuration and subscription APIs require an authenticated account',async({request})=>{
  expect((await request.get(base+'/api/push/config')).status()).toBe(401);
  expect((await request.post(base+'/api/push/subscribe',{headers:{'x-cs':'1'},data:{endpoint:'https://example.invalid/'}})).status()).toBe(401);
  expect((await request.post(base+'/api/push/subscribe',{headers:{'x-cs':'1',Cookie:'cs_sid='+socialCookie},data:{endpoint:'https://example.invalid/'}})).status()).toBe(400);
  const headers={'x-cs':'1',Cookie:'cs_sid='+socialCookie,'X-Forwarded-For':'198.51.100.92'},other={...headers,Cookie:'cs_sid='+bobCookie};
  const conf=await (await request.get(base+'/api/push/config',{headers})).json();
  expect(conf.available).toBe(true);expect(conf.publicKey).toMatch(/^[-_A-Za-z0-9]{87}$/);expect(conf.privateKey).toBeUndefined();
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/isolated-test',keys:{p256dh:require('web-push').generateVAPIDKeys().publicKey,auth:crypto.randomBytes(16).toString('base64url')}};
  expect((await request.post(base+'/api/push/subscribe',{headers,data:sub})).status()).toBe(200);
  expect(await (await request.post(base+'/api/push/status',{headers,data:{endpoint:sub.endpoint}})).json()).toEqual({active:true});
  expect(await (await request.post(base+'/api/push/status',{headers:other,data:{endpoint:sub.endpoint}})).json()).toEqual({active:false});
  expect((await request.delete(base+'/api/push/subscribe',{headers:other,data:{endpoint:sub.endpoint}})).status()).toBe(200);
  expect(await (await request.post(base+'/api/push/status',{headers,data:{endpoint:sub.endpoint}})).json()).toEqual({active:true});
  expect((await request.delete(base+'/api/push/subscribe',{headers,data:{endpoint:sub.endpoint}})).status()).toBe(200);
  expect(await (await request.post(base+'/api/push/status',{headers,data:{endpoint:sub.endpoint}})).json()).toEqual({active:false});
});

test('mobile account shows opt-in notifications without prompting automatically',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce',extraHTTPHeaders:{'X-Forwarded-For':'198.51.100.93'}});
  try{
    await ctx.addCookies([{name:'cs_sid',value:socialCookie,url:base}]);
    await ctx.addInitScript(()=>{
      window.permissionCalls=0;window.mockSubscription=null;
      Object.defineProperty(Notification,'permission',{configurable:true,get:()=>window.permissionCalls?'granted':'default'});
      Notification.requestPermission=async()=>{window.permissionCalls++;return'granted';};
      window.PushManager ||= class{};
      Object.defineProperty(ServiceWorkerRegistration.prototype,'pushManager',{configurable:true,get:()=>({
        getSubscription:async()=>window.mockSubscription,
        subscribe:async options=>{
          const endpoint='https://fcm.googleapis.com/fcm/send/browser-simulation';
          window.mockSubscription={endpoint,options,toJSON:()=>({endpoint,keys:{p256dh:'x',auth:'y'}}),unsubscribe:async()=>{window.mockSubscription=null;return true;}};
          return window.mockSubscription;
        }
      })});
    });
    const p=await ctx.newPage();let registered=false;
    await p.route('**/api/push/**',r=>{
      const path=new URL(r.request().url()).pathname;
      if(path.endsWith('/config'))return r.fulfill({json:{available:true,publicKey:require('web-push').generateVAPIDKeys().publicKey}});
      if(path.endsWith('/status'))return r.fulfill({json:{active:registered}});
      if(path.endsWith('/subscribe')){registered=r.request().method()==='POST';return r.fulfill({json:{ok:true}});}
      return r.abort();
    });
    await p.goto(base);
    await p.locator('#bProfile').tap();await expect(p.locator('#pform')).toBeVisible();
    await p.locator('#mbody [data-t="conta"]').tap();
    await expect(p.locator('#profilePush')).toHaveText('Ativar avisos');
    expect(await p.evaluate(()=>window.permissionCalls)).toBe(0);
    await p.locator('#profilePush').scrollIntoViewIfNeeded();
    await p.screenshot({path:'/tmp/cs-push-profile-320.png'});
    await p.locator('#profilePush').tap();
    await expect(p.locator('#profilePush')).toHaveText('Desativar avisos');
    expect(registered).toBe(true);
    expect(await p.evaluate(()=>window.permissionCalls)).toBe(1);
    await p.locator('#profilePush').tap();
    await expect(p.locator('#profilePush')).toHaveText('Ativar avisos');
    expect(registered).toBe(false);
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await ctx.close();}
});
