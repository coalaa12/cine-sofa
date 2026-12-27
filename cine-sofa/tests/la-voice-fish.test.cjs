const {test}=require('node:test'),assert=require('node:assert/strict'),fish=require('../la-voice-fish');
test('only host with private password-protected room may test a fixed preview or their own bot answer',()=>{
 const s={id:'h',name:'Host'},r={host:'h',pass:'test',public:false,chat:[{id:'a'.repeat(18),bot:true,reply:{name:'Host'},text:'Olá!'},{id:'b'.repeat(18),bot:true,reply:{name:'Guest'},text:'Oi'},{id:'c'.repeat(18),text:'ordinary message'}]};
 assert.equal(fish.sourceText(r,s,'preview'),fish.PREVIEW);assert.equal(fish.sourceText(r,s,'a'.repeat(18)),'Olá!');assert.equal(fish.sourceText(r,s,'b'.repeat(18)),null);assert.equal(fish.sourceText(r,s,'c'.repeat(18)),null);
 assert.equal(fish.sourceText({...r,public:true},s,'preview'),null);assert.equal(fish.sourceText({...r,pass:''},s,'preview'),null);assert.equal(fish.sourceText(r,{id:'guest'},'preview'),null);
});
test('no external request unless enabled; fixed zero-cost model and selected voice',async()=>{
 const old=global.fetch,enabled=process.env.LA_VOICE_FISH_ENABLED,key=process.env.FISH_API_KEY;
 let calls=0;
 global.fetch=async(url,opts)=>{calls++;assert.equal(url,'https://api.fish.audio/v1/tts');assert.equal(opts.headers.model,'s3-pro-free');const payload=JSON.parse(opts.body);assert.equal(payload.reference_id,'909c4658af7b4bae88b6c75e812aa340');assert.equal(payload.prosody.speed,.85);return new Response(Buffer.alloc(64,1),{headers:{'content-type':'audio/mpeg'}});};
 try{delete process.env.LA_VOICE_FISH_ENABLED;assert.equal(await fish.synthesize('Olá','lesado'),null);assert.equal(calls,0);process.env.LA_VOICE_FISH_ENABLED='true';process.env.FISH_API_KEY='test-not-real';assert.equal((await fish.synthesize('Olá','lesado')).length,64);assert.equal((await fish.synthesize('Olá','lesado')).length,64);assert.equal(calls,1);}
 finally{global.fetch=old;if(enabled===undefined)delete process.env.LA_VOICE_FISH_ENABLED;else process.env.LA_VOICE_FISH_ENABLED=enabled;if(key===undefined)delete process.env.FISH_API_KEY;else process.env.FISH_API_KEY=key;}
});
