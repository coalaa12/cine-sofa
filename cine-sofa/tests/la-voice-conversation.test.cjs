const {test}=require('node:test'),assert=require('node:assert/strict'),voice=require('../la-voice'),recovery=require('../public/share-recovery');
test('conversation retains previous genre and accepts additional themes and duration',()=>{
 const first=voice.search('filmes de terror');assert(first.followup);assert(first.context.length===1);
 const second=voice.search('sobrenatural, até 2 horas','all',false,{context:first.context});assert(second.movies.length>0);assert(second.movies.every(m=>m.genre.includes('Horror')&&m.tags.includes('sobrenatural')&&m.minutes<=120));assert(second.criteria.includes('terror'));assert(second.criteria.includes('até 120 min'));
 const third=voice.search('até 90 minutos','all',false,{context:second.context});assert(third.criteria.includes('até 90 min'));assert(!third.criteria.includes('até 120 min'));assert(third.movies.every(m=>m.minutes<=90));
});
test('a new exclusion replaces a prior positive genre and an unknown detail is not silently ignored',()=>{
 const r=voice.search('sem terror, com suspense','movie',false,{context:['filmes de terror']});assert(r.movies.length>0);assert(r.movies.every(m=>!m.genre.includes('Horror')&&m.genre.includes('Thriller')));
 const unknown=voice.search('algo muito indefinido xyz','all',false,{context:['terror']});assert.equal(unknown.movies.length,0);assert.deepEqual(unknown.context,['terror']);
 assert.equal(voice.contextOf(['a','b','c','d']).length,3);
});
test('recovery is bounded, defers offline and hidden tabs, and resets only after stable playback',()=>{
 assert.deepEqual(recovery.next(0,0,true,true),{kind:'retry',attempt:1,delay:2000});
 assert.deepEqual(recovery.next(1,0,true,true),{kind:'retry',attempt:2,delay:5000});
 assert.equal(recovery.next(2,29999,true,true).kind,'manual');
 assert.equal(recovery.next(2,30000,true,true).attempt,1);
 assert.equal(recovery.next(0,0,false,true).kind,'wait');assert.equal(recovery.next(0,0,true,false).kind,'wait');
});
