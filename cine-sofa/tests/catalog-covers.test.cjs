const {test}=require('node:test'),assert=require('node:assert/strict');
const {enrichMovieCovers}=require('../catalog-covers');
test('all eight recommendations have covers; order and localized names preserved',async()=>{
  const entries=Array.from({length:8},(_,i)=>({id:i+1,title:'Título '+(i+1),type:'movie',poster:null}));
  const calls=[];
  const result=await enrichMovieCovers(entries,async id=>{calls.push(id);return {title:'Original',poster:'cover-'+id,type:'movie'};},true);
  assert.equal(calls.length,8);
  assert.deepEqual(result.map(x=>x.poster),entries.map(x=>'cover-'+x.id));
  assert.deepEqual(result.map(x=>x.title),entries.map(x=>x.title));
});
test('title search fills missing covers only and survives provider failure',async()=>{
  const entries=[{id:1,title:'One',poster:'existing'},{id:2,title:'Two'},{id:3,title:'Three'},{id:2,title:'Two again'}];
  const calls=[];
  const result=await enrichMovieCovers(entries,async id=>{calls.push(id);if(id===3)throw Error('offline');return {poster:'recovered'};});
  assert.deepEqual(calls,[2,3]);assert.equal(result[0].poster,'existing');
  assert.equal(result[1].poster,'recovered');assert.equal(result[2].poster,undefined);assert.equal(result[3].poster,'recovered');
});
