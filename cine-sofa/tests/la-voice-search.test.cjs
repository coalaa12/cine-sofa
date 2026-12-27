const {test}=require('node:test'),assert=require('node:assert/strict'),voice=require('../la-voice'),clean=require('../public/voice-speech'),fish=require('../la-voice-fish');
test('speech removes pictographs, flags, skin tones, keycaps, links and emoji-only replies',()=>{
 assert.equal(clean('🌟Olá! 👨🏽‍🚀 ❤️ 🇧🇷 1️⃣ 2 horas 🥳 https://exemplo.com 🎬'),'Olá! 2 horas');
 assert.equal(clean('🍿❤️🥳🇧🇷'),'');
 assert.equal(clean('Bom🎬dia! **Tudo bem?**'),'Bom dia! Tudo bem?');
 const r={host:'h',public:false,club:false,pass:'x',laVoice:{enabled:true,voice:true},chat:[{id:'123456789012345678',bot:true,reply:{name:'Host'},text:'Oi! 🍿🎬'}]};
 assert.equal(fish.sourceText(r,{id:'h',name:'Host'},'123456789012345678'),'Oi!');
 r.chat[0].text='🍿';assert.equal(fish.sourceText(r,{id:'h',name:'Host'},'123456789012345678'),null);
});
test('descriptive search matches duration, themes and exclusions without lifting hard limits',()=>{
 const r=voice.search('filme de zumbi sem comédia até 2 horas');assert(r.movies.length>0);assert(r.movies.every(m=>m.type==='movie'&&m.minutes<=120&&!m.genre.includes('Comedy')&&m.tags.includes('zumbi')));
 const f=voice.search('grupo de amigos preso numa floresta, com suspense e até 2 horas');assert(f.movies.length>0);assert(f.movies.every(m=>m.minutes<=120&&m.genre.includes('Thriller')));assert(f.criteria.includes('floresta'));
 const recent=voice.search('comédia recente');assert(recent.movies.every(m=>+m.year>=2020));
});
test('similar-title request excludes source and exact titles are still found',()=>{
 const r=voice.search('filme parecido com Interestelar');assert(r.movies.length>0);assert(r.movies.every(m=>m.id!==816692&&m.type==='movie'));assert(r.criteria.includes('parecido com Interestelar'));assert.equal(voice.search('Matrix').movies[0].id,133093);
 assert(voice.search('filme baseado em fatos reais').movies.length>0);assert(voice.search('filmes de terror com crianças').movies.every(m=>m.genre.includes('Horror')));
});
