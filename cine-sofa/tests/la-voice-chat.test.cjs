const {test}=require('node:test'),assert=require('node:assert/strict'),b=require('../la-voice-chat'),ai=require('../la-voice-ai');
test('explicit mention or reply, local commands, and reserved room settings',()=>{
 assert.equal(b.promptFrom('oi'),null);assert.equal(b.promptFrom('@LaVoice'),'apresentação');assert.equal(b.promptFrom('@La Voice!'),'apresentação');assert.equal(b.classify(b.promptFrom('@LaVoice')).kind,'intro');assert.equal(b.promptFrom('@LaVoice piada'),'piada');assert.equal(b.promptFrom('@La Voice sinopse de Matrix'),'sinopse de Matrix');assert.equal(b.promptFrom('mais por favor',true),'mais por favor');
 assert.equal(b.classify('recomenda um filme de terror').kind,'recommend');assert(b.recommendation('recomenda um filme de terror').every(x=>x.genre.includes('Horror')));
 assert.equal(b.classify('sinopse de Matrix').title,'Matrix');assert.equal(b.classify('intervalo 5 min').minutes,5);assert.equal(b.classify('intervalo 99 min').minutes,30);
 assert.equal(b.classify('quiz').kind,'quiz');assert.equal(b.classify('curiosidade').kind,'fact');assert.equal(b.classify('enquete Qual? | A | B').options.length,2);
 assert.equal(b.settings({ai:true},false).ai,false);assert.equal(b.settings({personality:'x'}).personality,'amigavel');assert.equal(b.settings({personality:'lesado'}).personality,'lesado');assert.match(b.greeting('lesado'),/rapaziada/);assert.match(b.PERSONALITIES.lesado,/gamer brasileiro/);
});
test('local repeated-message alert is bounded and does not alert for ordinary chat',()=>{
 let state;for(let i=0;i<3;i++){const r=b.spamCheck(state,'a mesma mensagem',10000+i*1000);state=r.state;assert(!r.alert);}
 const r=b.spamCheck(state,'a mesma mensagem',14000);assert(r.alert);assert(!b.spamCheck(r.state,'a mesma mensagem',15000).alert);
});
test('external AI is disabled by default and not contacted without explicit configuration',async()=>{
 const old=process.env.LA_VOICE_AI_ENABLED;delete process.env.LA_VOICE_AI_ENABLED;assert.equal(ai.available(),false);assert.equal(await ai.answer('oi',[],'amigavel'),null);if(old!==undefined)process.env.LA_VOICE_AI_ENABLED=old;
});

test('editable title commands ask for a title instead of making a bad search',()=>{assert.deepEqual(b.classify('sinopse de '),{kind:'missingTitle',command:'sinopse de'});assert.deepEqual(b.classify('onde assistir '),{kind:'missingTitle',command:'onde assistir'});assert.equal(b.classify('sinopse de Matrix').title,'Matrix');assert.equal(b.classify('onde assistir Matrix').title,'Matrix');});
