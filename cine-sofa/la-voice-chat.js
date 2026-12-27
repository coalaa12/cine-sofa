'use strict';
const laVoice=require('./la-voice');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const defaults=()=>({enabled:true,spontaneous:false,voice:true,personality:'amigavel',moderation:false,ai:false});
const PERSONALITIES={amigavel:'amigável, acolhedora e breve',engracada:'divertida e brincalhona, sem ofensas',sarcastica:'irônica de forma leve, sem humilhar ninguém',cinefila:'cinéfila, entusiasmada e objetiva',lesado:'gamer brasileiro adulto, relaxado, engraçado, meio distraído, com gírias naturais como mano, rapaziada e bora, pausas cômicas e sarcasmo leve; use humor original, sem imitar pessoas reais e sem incentivar drogas'};
function settings(value,aiAvailable=false) {
  const v=value&&typeof value==='object'?value:{};
  return {enabled:v.enabled!==false,spontaneous:v.spontaneous===true,voice:v.voice!==false,personality:Object.hasOwn(PERSONALITIES,v.personality)?v.personality:'amigavel',moderation:v.moderation===true,ai:aiAvailable&&v.ai===true};
}
function promptFrom(text,replyIsBot=false){
  const t=String(text||'').trim();
  const m=t.match(/^@la[ _-]?voice(?=$|[\s,:.!?])\s*[:,]?\s*(.*)$/i);
  if(m)return m[1].trim().replace(/^[!?.,:]+$/,'')||'apresentação';
  return replyIsBot&&t?t:null;
}
const GUIDE='Oi! Sou a La Voice. Tente: @LaVoice recomenda terror; sinopse de Matrix; onde assistir Matrix; piada; quiz; memória; suporte. O anfitrião pode pedir contagem, intervalo 5 min ou enquete Pergunta | opção 1 | opção 2.';
const QUIZZES=[
 {q:'Qual destes filmes é uma animação da Pixar?',opts:['Toy Story','Matrix','Interestelar'],answer:0},
 {q:'Quem dirigiu Interestelar?',opts:['Steven Spielberg','Christopher Nolan','Quentin Tarantino'],answer:1},
 {q:'Qual filme apresenta o arqueólogo Indiana Jones?',opts:['De Volta para o Futuro','Jurassic Park','Os Caçadores da Arca Perdida'],answer:2},
 {q:'Qual destes é uma série de comédia?',opts:['The Office','Oppenheimer','Parasita'],answer:0},
 {q:'Qual destes filmes venceu o Oscar de melhor filme na cerimônia de 2020?',opts:['1917','Parasita','Coringa'],answer:1},
 {q:'Qual é o nome do robô protagonista de uma animação da Pixar de 2008?',opts:['R2-D2','Baymax','WALL-E'],answer:2},
];
const FACTS=['Toy Story, de 1995, foi o primeiro longa-metragem totalmente animado por computador.','A Origem e Interestelar foram dirigidos por Christopher Nolan.','Parasita foi o primeiro filme em língua não inglesa a vencer o Oscar de melhor filme.','O Senhor dos Anéis: O Retorno do Rei venceu 11 Oscars.'];
const JOKES=['Por que o cinema pediu café? Porque o filme estava sem ação. ☕','O que o sofá falou para a pipoca? Fica à vontade, mas não me deixe cheio de farelo.','O suspense era tão bom que até o controle remoto perdeu o controle.'];
function classify(prompt){
  const raw=String(prompt||'').trim().slice(0,500),p=norm(raw);
  if(p==='apresentacao')return {kind:'intro'};
  if(!p||/^(ajuda|comandos|como funciona|o que voce faz)\b/.test(p))return {kind:'help'};
  if(/^(?:oi|ola|e ai|bom dia|boa tarde|boa noite|tudo bem|como voce esta|quem e voce)[!?.,\s]*$/.test(p))return {kind:'hello'};
  if(/\b(piada|piadas)\b/.test(p))return {kind:'joke'};
  if(/\b(curiosidade|curiosidades)\b/.test(p))return {kind:'fact'};
  if(/^(quiz|trivia|adivinha|jogo|minigame)\b/.test(p))return {kind:'quiz'};
  if(/^(revelar|revela|resposta|qual a resposta)\b/.test(p))return {kind:'reveal'};
  if(/^(contagem|iniciar contagem|comecar sessao|iniciar sessao|3 2 1|3-2-1)[!.?\s]*$/.test(p))return {kind:'count'};
  const pause=p.match(/^intervalo(?:\s+(?:de\s+)?(\d{1,2})\s*(?:min(?:utos?)?)?)?[!.?\s]*$/);
  if(pause)return {kind:'break',minutes:Math.min(30,Math.max(1,Number(pause[1]||5)))};
  if(/^enquete\b/.test(p)){const parts=raw.replace(/^enquete\s*:?\s*/i,'').split('|').map(x=>x.trim()).filter(Boolean);return {kind:'poll',question:parts[0]||'',options:parts.slice(1,7)};}
  if(/^(memoria|lembra|o que recomendamos|qual foi a sugestao)\b/.test(p))return {kind:'memory'};
  if(/\b(suporte|problema|compartilhamento|tela|sincronizar|microfone|som|como usar|como crio|como entro)\b/.test(p)&&! /\b(filme|serie|recomend|sinopse)\b/.test(p))return {kind:'support'};
  if(/^(sinopse(?: de| do filme| da serie)?|onde (?:assistir|ver))[!?.,\s]*$/.test(p))return {kind:'missingTitle',command:p.startsWith('sinopse')?'sinopse de':'onde assistir'};
  const synopsis=raw.match(/^(?:(?:qual (?:é|e) a|quero a|me diga a)\s+)?(?:sinopse|premissa|sobre o que é)\s+(?:de\s+|do filme\s+|da série\s+)?(.+)/i);
  if(synopsis)return {kind:'synopsis',title:synopsis[1].trim().replace(/[?]+$/,'')};
  const where=raw.match(/^(?:onde (?:eu )?(?:posso )?assistir|onde ver)\s+(.+)/i);
  if(where)return {kind:'where',title:where[1].trim().replace(/[?]+$/,'')};
  if(/\b(recomend[a-z]*|sugir[a-z]*|sugest[a-z]*|indiqu[eai]|indica|o que assistir|o que ver|surpreenda|filmes de|series de|filme de|serie de)\b/.test(p))return {kind:'recommend',query:raw};
  return {kind:'conversation',prompt:raw};
}
function recommendation(query){
  let found=laVoice.search(query,'all',false);
  if(found.mode==='title')found=laVoice.search('recomende '+query,'all',false);
  return found.movies.slice(0,3);
}
function greeting(style){
  return {amigavel:'Oi! 🍿 Bora escolher algo legal para a sessão?',engracada:'Opa! Pipoca pronta e sofá reservado. Qual vai ser a missão?',sarcastica:'Cheguei. Até o sofá merece uma boa programação hoje. 😏',cinefila:'Saudações, cinéfilos! Vamos encontrar a próxima grande sessão?',lesado:'E aí, rapaziada... pera, cadê a pipoca? Bora escolher um filme antes que eu esqueça de novo! 🍿'}[style]||'Oi! Bora escolher algo para assistir?';
}
function spamCheck(state,text,now=Date.now()){
  const key=norm(text).replace(/\s+/g,' ').slice(0,250);
  if(key.length<6)return {state,alert:false};
  const recent=(state?.items||[]).filter(x=>now-x.at<20000).slice(-7);
  recent.push({key,at:now});
  const alert=recent.filter(x=>x.key===key).length>=4&&(!state?.alerted||now-state.alerted>60000);
  return {state:{items:recent,alerted:alert?now:state?.alerted||0},alert};
}
module.exports={defaults,settings,promptFrom,classify,recommendation,greeting,spamCheck,GUIDE,QUIZZES,JOKES,FACTS,PERSONALITIES};
