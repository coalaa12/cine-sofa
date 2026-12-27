const {test}=require('node:test'),assert=require('node:assert/strict'), {search,parse,titles}=require('../la-voice');
test('Portuguese requests, constraints, aliases, types and random',()=>{
 const m=search('Quero um filme de terror psicológico com menos de duas horas').movies;
 assert(m.length>0);assert(m.every(x=>x.genre.includes('Horror')&&x.tags.includes('psicologico')&&x.minutes<120&&x.type==='movie'));
 assert.equal(parse('até 1h30').minutes,90);
 assert.equal(parse('até uma hora e meia').minutes,90);
 assert.equal(search('Interestelar').movies[0].id,816692);
 assert.equal(search('Interstellar').movies[0].id,816692);
 assert(search('séries de mistério').movies.every(x=>x.type==='series'&&x.genre.includes('Mystery')));
 assert(search('documentário').movies.every(x=>x.genre.includes('Documentary')));
 assert(search('filmes com Keanu Reeves').movies.every(x=>x.actors.includes('Keanu Reeves')));
 assert(search('comédia sem terror').movies.every(x=>!x.genre.includes('Horror')));
 assert(search('filmes anos 90').movies.every(x=>+x.year>=1990&&+x.year<2000));
 assert.equal(search('comédia','movie',true).movies.length,1);
 assert.equal(search('filmes de terror até 10 minutos').movies.length,0);
 assert.equal(search('filme com ator inexistente').movies.length,0);
 assert.equal(search('nome inventado xyz').mode,'title');
 assert.equal(search('nome inventado xyz').movies.length,0);
 assert(titles.size>=75);
});

test('Portuguese witch search includes well-known localized titles',()=>{const m=search('bruxa').movies;assert(m.some(x=>x.id===4263482));assert(m.some(x=>x.id===185937));assert(m.some(x=>x.id===100944));assert(m.some(x=>x.id===107120));assert(search('bruxas').movies.some(x=>x.id===100944));});

test('more recommendations preserve filters and do not repeat previous page',()=>{
 const first=search('comédia','all',false);
 assert.equal(first.movies.length,8);assert.equal(first.nextOffset,8);
 const more=search('comédia','all',false,{offset:first.nextOffset});
 assert(more.movies.length>0);assert(more.movies.every(m=>m.genre.includes('Comedy')));
 assert(!more.movies.some(m=>first.movies.some(x=>x.id===m.id)));
});
test('surprise excludes last result when other choices exist',()=>{
 const first=search('comédia','all',true).movies[0];
 for(let i=0;i<10;i++)assert.notEqual(search('comédia','all',true,{exclude:first.id}).movies[0].id,first.id);
});
