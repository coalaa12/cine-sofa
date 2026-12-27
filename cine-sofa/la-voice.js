'use strict';
// Curated recommendations: original titles/aliases, broad genres and approximate
// runtimes (minutes; per episode for series). OMDb supplies current details and covers.
const rows = [
[4263482,'A Bruxa','The Witch',2015,92,'movie','Horror,Mystery,Drama','bruxa sobrenatural culto assustador','Anya Taylor-Joy'],
[185937,'A Bruxa de Blair','The Blair Witch Project',1999,81,'movie','Horror,Mystery','bruxa sobrenatural susto floresta','Heather Donahue'],
[1540011,'Bruxa de Blair','Blair Witch',2016,89,'movie','Horror,Mystery,Thriller','bruxa sobrenatural susto floresta','James Allen McCune'],
[100944,'Convenção das Bruxas','The Witches',1990,91,'movie','Adventure,Comedy,Fantasy,Family','bruxa magia familia','Anjelica Huston'],
[805647,'Convenção das Bruxas','The Witches',2020,106,'movie','Adventure,Comedy,Fantasy,Family','bruxa magia familia','Anne Hathaway'],
[94332,'As Bruxas de Eastwick','The Witches of Eastwick',1987,118,'movie','Comedy,Fantasy,Horror','bruxa magia sobrenatural','Jack Nicholson, Cher'],
[1618442,'O Último Caçador de Bruxas','The Last Witch Hunter',2015,106,'movie','Action,Adventure,Fantasy','bruxa magia sobrenatural','Vin Diesel'],
[107120,'Abracadabra','Hocus Pocus',1993,96,'movie','Comedy,Fantasy,Family','bruxa magia divertido familia','Bette Midler'],

[7775622,'Free Solo','Free Solo',2018,100,'movie','Documentary,Sport','escalada natureza emocionante','Alex Honnold'],
[5895028,'A 13ª Emenda','13th',2016,100,'movie','Documentary,History','historia racismo',''],
[9253866,'Nosso Planeta','Our Planet',2019,50,'series','Documentary','natureza animais','David Attenborough'],
[8420184,'Arremesso Final','The Last Dance',2020,50,'series','Documentary,Biography,Sport','basquete esporte minisserie','Michael Jordan'],
[6769208,'Planeta Azul II','Blue Planet II',2017,60,'series','Documentary','natureza oceano animais','David Attenborough'],
[878804,'Um Sonho Possível','The Blind Side',2009,129,'movie','Biography,Drama,Sport','futebol americano esporte emocionante','Sandra Bullock'],
[479143,'Rocky Balboa','Rocky Balboa',2006,102,'movie','Drama,Sport','boxe esporte emocionante','Sylvester Stallone'],

[133093,'Matrix','The Matrix',1999,136,'movie','Action,Sci-Fi','realidade tecnologia cyberpunk','Keanu Reeves'],
[1375666,'A Origem','Inception',2010,148,'movie','Action,Sci-Fi,Thriller','sonhos mente psicologico','Leonardo DiCaprio'],
[816692,'Interestelar','Interstellar',2014,169,'movie','Sci-Fi,Adventure,Drama','espaco ciencia emocionante','Matthew McConaughey'],
[468569,'Batman: O Cavaleiro das Trevas','The Dark Knight',2008,152,'movie','Action,Crime,Drama','super heroi sombrios','Christian Bale'],
[6751668,'Parasita','Parasite',2019,132,'movie','Drama,Thriller','classe social psicologico','Song Kang-ho'],
[15398776,'Oppenheimer','Oppenheimer',2023,180,'movie','Biography,Drama,History','historia ciencia tenso','Cillian Murphy'],
[4633694,'Homem-Aranha no Aranhaverso','Spider-Man: Into the Spider-Verse',2018,117,'movie','Animation,Action,Adventure','super heroi divertido familia','Shameik Moore'],
[245429,'A Viagem de Chihiro','Spirited Away',2001,125,'movie','Animation,Adventure,Fantasy','anime magia familia emocionante',''],
[1179933,'Rua Cloverfield, 10','10 Cloverfield Lane',2016,104,'movie','Thriller,Sci-Fi,Horror','psicologico tenso claustrofobico','Mary Elizabeth Winstead'],
[1457767,'Invocação do Mal','The Conjuring',2013,112,'movie','Horror,Mystery,Thriller','sobrenatural susto assustador','Vera Farmiga'],
[5052448,'Corra!','Get Out',2017,104,'movie','Horror,Mystery,Thriller','psicologico tenso racismo','Daniel Kaluuya'],
[7784604,'Hereditário','Hereditary',2018,127,'movie','Horror,Drama,Mystery','psicologico sobrenatural assustador','Toni Collette'],
[6644200,'Um Lugar Silencioso','A Quiet Place',2018,90,'movie','Horror,Sci-Fi,Thriller','monstro tenso pos apocaliptico','Emily Blunt'],
[8772262,'Midsommar: O Mal Não Espera a Noite','Midsommar',2019,148,'movie','Horror,Drama,Mystery','psicologico culto assustador','Florence Pugh'],
[3235888,'Corrente do Mal','It Follows',2014,100,'movie','Horror,Mystery,Thriller','psicologico sobrenatural assustador','Maika Monroe'],
[1596365,'A Mulher de Preto','The Woman in Black',2012,95,'movie','Horror,Drama,Thriller','sobrenatural fantasma assustador','Daniel Radcliffe'],
[4574334,'Stranger Things','Stranger Things',2016,50,'series','Horror,Sci-Fi,Drama','sobrenatural anos 80 monstro','Millie Bobby Brown'],
[7366338,'Chernobyl','Chernobyl',2019,60,'series','Drama,History,Thriller','historia ciencia tenso minisserie','Jared Harris'],
[903747,'Breaking Bad','Breaking Bad',2008,47,'series','Crime,Drama,Thriller','crime tenso anti heroi','Bryan Cranston'],
[5753856,'Dark','Dark',2017,60,'series','Sci-Fi,Mystery,Drama','viagem tempo psicologico misterio','Louis Hofmann'],
[2085059,'Black Mirror','Black Mirror',2011,60,'series','Sci-Fi,Drama,Thriller','tecnologia distopia psicologico',''],
[386676,'The Office','The Office',2005,22,'series','Comedy','leve divertido trabalho sitcom','Steve Carell'],
[2467372,'Brooklyn Nine-Nine','Brooklyn Nine-Nine',2013,22,'series','Comedy,Crime','leve divertido sitcom','Andy Samberg'],
[108778,'Friends','Friends',1994,22,'series','Comedy,Romance','leve amizade sitcom casal','Jennifer Aniston'],
[109830,'Forrest Gump','Forrest Gump',1994,142,'movie','Drama,Romance','emocionante amizade chorar','Tom Hanks'],
[332280,'Diário de uma Paixão','The Notebook',2004,123,'movie','Drama,Romance','emocionante casal chorar','Ryan Gosling, Rachel McAdams'],
[3783958,'La La Land: Cantando Estações','La La Land',2016,128,'movie','Comedy,Drama,Romance,Music','emocionante casal musical','Ryan Gosling, Emma Stone'],
[1099212,'Crepúsculo','Twilight',2008,122,'movie','Drama,Fantasy,Romance','casal vampiro','Kristen Stewart, Robert Pattinson'],
[345950,'Como Se Fosse a Primeira Vez','50 First Dates',2004,99,'movie','Comedy,Romance','leve divertido casal','Adam Sandler, Drew Barrymore'],
[1045658,'O Lado Bom da Vida','Silver Linings Playbook',2012,122,'movie','Comedy,Drama,Romance','casal emocionante','Jennifer Lawrence, Bradley Cooper'],
[2911666,'John Wick: De Volta ao Jogo','John Wick',2014,101,'movie','Action,Crime,Thriller','vinganca tiroteio adrenalina','Keanu Reeves'],
[1392190,'Mad Max: Estrada da Fúria','Mad Max: Fury Road',2015,120,'movie','Action,Adventure,Sci-Fi','adrenalina pos apocaliptico','Tom Hardy, Charlize Theron'],
[4154796,'Vingadores: Ultimato','Avengers: Endgame',2019,181,'movie','Action,Adventure,Sci-Fi','super heroi marvel emocionante','Robert Downey Jr., Chris Evans'],
[3896198,'Guardiões da Galáxia Vol. 2','Guardians of the Galaxy Vol. 2',2017,136,'movie','Action,Adventure,Comedy,Sci-Fi','super heroi marvel divertido espaco','Chris Pratt'],
[371746,'Homem de Ferro','Iron Man',2008,126,'movie','Action,Adventure,Sci-Fi','super heroi marvel tecnologia','Robert Downey Jr.'],
[1853728,'Django Livre','Django Unchained',2012,165,'movie','Western,Drama','vinganca faroeste','Jamie Foxx, Leonardo DiCaprio'],
[133093,'Matrix','The Matrix',1999,136,'movie','Action,Sci-Fi','realidade tecnologia cyberpunk','Keanu Reeves'],
[167260,'O Senhor dos Anéis: O Retorno do Rei','The Lord of the Rings: The Return of the King',2003,201,'movie','Adventure,Drama,Fantasy','magia medieval epico','Elijah Wood'],
[241527,'Harry Potter e a Pedra Filosofal','Harry Potter and the Sorcerer’s Stone',2001,152,'movie','Adventure,Family,Fantasy','magia escola familia','Daniel Radcliffe'],
[114709,'Toy Story','Toy Story',1995,81,'movie','Animation,Adventure,Comedy,Family','leve divertido amizade crianca pixar disney','Tom Hanks'],
[198781,'Monstros S.A.','Monsters, Inc.',2001,92,'movie','Animation,Adventure,Comedy,Family','leve divertido amizade crianca pixar disney','John Goodman'],
[317219,'Carros','Cars',2006,117,'movie','Animation,Adventure,Comedy,Family','leve divertido corrida crianca pixar disney','Owen Wilson'],
[382932,'Ratatouille','Ratatouille',2007,111,'movie','Animation,Adventure,Comedy,Family','leve divertido culinaria crianca pixar disney','Patton Oswalt'],
[910970,'WALL-E','WALL-E',2008,98,'movie','Animation,Adventure,Sci-Fi,Family','robo espaco emocionante crianca pixar disney',''],
[2096673,'Divertida Mente','Inside Out',2015,95,'movie','Animation,Adventure,Comedy,Family','emocionante leve crianca pixar disney','Amy Poehler'],
[2380307,'Viva: A Vida é uma Festa','Coco',2017,105,'movie','Animation,Adventure,Family,Music','emocionante familia chorar pixar disney',''],
[5311514,'Your Name','Your Name.',2016,106,'movie','Animation,Drama,Fantasy,Romance','anime emocionante casal chorar',''],
[5580390,'A Forma da Água','The Shape of Water',2017,123,'movie','Drama,Fantasy,Romance','casal fantasia emocionante','Sally Hawkins'],
[107290,'Jurassic Park: O Parque dos Dinossauros','Jurassic Park',1993,127,'movie','Adventure,Sci-Fi,Thriller','dinossauro aventura tenso','Sam Neill'],
[418279,'Transformers','Transformers',2007,144,'movie','Action,Adventure,Sci-Fi','robo adrenalina tecnologia','Shia LaBeouf'],
[102926,'O Silêncio dos Inocentes','The Silence of the Lambs',1991,118,'movie','Crime,Drama,Thriller','psicologico investigacao serial killer','Jodie Foster, Anthony Hopkins'],
[1130884,'Ilha do Medo','Shutter Island',2010,138,'movie','Mystery,Thriller','psicologico investigacao plot twist','Leonardo DiCaprio'],
[361862,'O Operário','The Machinist',2004,101,'movie','Drama,Thriller','psicologico plot twist tenso','Christian Bale'],
[137523,'Clube da Luta','Fight Club',1999,139,'movie','Drama','psicologico plot twist','Brad Pitt, Edward Norton'],
[114369,'Seven: Os Sete Crimes Capitais','Se7en',1995,127,'movie','Crime,Drama,Mystery,Thriller','investigacao serial killer psicologico','Brad Pitt, Morgan Freeman'],
[1396484,'It: A Coisa','It',2017,135,'movie','Horror','sobrenatural monstro assustador','Bill Skarsgård'],
[117571,'Pânico','Scream',1996,111,'movie','Horror,Mystery','slasher susto assustador','Neve Campbell'],
[365748,'Todo Mundo Quase Morto','Shaun of the Dead',2004,99,'movie','Comedy,Horror','zumbi divertido','Simon Pegg'],
[1119646,'Se Beber, Não Case!','The Hangover',2009,100,'movie','Comedy','leve divertido amizade','Bradley Cooper'],
[381707,'As Branquelas','White Chicks',2004,109,'movie','Comedy,Crime','leve divertido amizade','Marlon Wayans, Shawn Wayans'],
[181689,'Minority Report: A Nova Lei','Minority Report',2002,145,'movie','Action,Crime,Sci-Fi','futuro tecnologia investigacao','Tom Cruise'],
[120382,'O Show de Truman','The Truman Show',1998,103,'movie','Comedy,Drama','psicologico realidade emocionante','Jim Carrey'],
[338013,'Brilho Eterno de uma Mente sem Lembranças','Eternal Sunshine of the Spotless Mind',2004,108,'movie','Drama,Romance,Sci-Fi','psicologico casal chorar','Jim Carrey, Kate Winslet'],
[1675434,'Intocáveis','The Intouchables',2011,112,'movie','Biography,Comedy,Drama','amizade emocionante leve','Omar Sy'],
[1028532,'Sempre ao Seu Lado','Hachi: A Dog’s Tale',2009,93,'movie','Drama,Family','cachorro animal emocionante chorar','Richard Gere'],
[91369,'Top Gun: Ases Indomáveis','Top Gun',1986,110,'movie','Action,Drama','aviao adrenalina','Tom Cruise'],
[1745960,'Top Gun: Maverick','Top Gun: Maverick',2022,130,'movie','Action,Drama','aviao adrenalina emocionante','Tom Cruise'],
[1520211,'The Walking Dead','The Walking Dead',2010,44,'series','Drama,Horror,Thriller','zumbi pos apocaliptico','Andrew Lincoln'],
[944947,'Game of Thrones','Game of Thrones',2011,57,'series','Action,Adventure,Drama,Fantasy','medieval magia epico','Emilia Clarke'],
[3032476,'Better Call Saul','Better Call Saul',2015,46,'series','Crime,Drama','crime advogado tenso','Bob Odenkirk'],
[2442560,'Peaky Blinders','Peaky Blinders',2013,60,'series','Crime,Drama','crime gangue historia','Cillian Murphy'],
[5180504,'The Witcher','The Witcher',2019,60,'series','Action,Adventure,Fantasy','magia medieval monstro','Henry Cavill'],
[11280740,'Ruptura','Severance',2022,50,'series','Drama,Mystery,Sci-Fi,Thriller','psicologico tecnologia trabalho','Adam Scott'],
[1190634,'The Boys','The Boys',2019,60,'series','Action,Comedy,Drama,Sci-Fi','super heroi sombrio','Karl Urban'],
[7221388,'Cobra Kai','Cobra Kai',2018,30,'series','Action,Comedy,Drama','artes marciais divertido','Ralph Macchio'],
[353969,'Memórias de um Assassino','Memories of Murder',2003,132,'movie','Crime,Drama,Mystery,Thriller','investigacao serial killer','Song Kang-ho'],
[88763,'De Volta para o Futuro','Back to the Future',1985,116,'movie','Adventure,Comedy,Sci-Fi','viagem tempo divertido','Michael J. Fox']
];
// Keep one entry for each IMDb identifier.
const titles=new Map(rows.map(([id,title,original,year,minutes,type,genre,tags,actors])=>[id,{id,title,original,year:String(year),minutes,type,genre,tags,actors,runtime:minutes+' min',poster:null}]));
const all=[...titles.values()];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const has=(s,p)=>(' '+s+' ').includes(' '+p+' ');
const patterns={
Action:'acao|adrenalina',Adventure:'aventura',Animation:'animacao|desenho animado|anime',Biography:'biografia|biografico',Comedy:'comedia|engracado|engracada|rir|divertido|divertida|comico',Crime:'crime|criminal|policial',Drama:'drama',Documentary:'documentario|documentarios',Fantasy:'fantasia|magia',History:'historico|historia real',Horror:'terror|horror|assustador|assustadora|medo|susto',Mystery:'misterio|investigacao',Romance:'romance|romantico|romantica|casal', 'Sci-Fi':'ficcao cientifica|sci fi|ficcao|espaco',Thriller:'suspense|thriller|tenso|tensa',War:'guerra',Music:'musical',Family:'familia|crianca|infantil',Western:'faroeste',Sport:'esporte|futebol'};
const tags={psicologico:'psicologico|psicologica|terror psicologico|suspense psicologico',leve:'leve|relaxante|descontrair|tranquilo',emocionante:'emocionante|emocao|chorar|triste',sobrenatural:'sobrenatural|fantasma',anime:'anime|japones',zumbi:'zumbi|zumbis',marvel:'marvel',pixar:'pixar',disney:'disney',super:'super heroi|super herois',cachorro:'cachorro|caes|cao',tecnologia:'tecnologia|cyberpunk',espaco:'espaco|espacial',medieval:'medieval',monstro:'monstro|monstros', 'plot twist':'plot twist|reviravolta', 'viagem tempo':'viagem no tempo|viagem temporal', 'serial killer':'serial killer|assassino em serie',minisserie:'minisserie',sitcom:'sitcom',futebol:'futebol',natureza:'natureza|animais|vida selvagem',basquete:'basquete',boxe:'boxe'};
const actorNames=[...new Set(all.flatMap(m=>m.actors.split(',').map(a=>norm(a)).filter(Boolean)))];
function parse(query,type='all'){
 const q=norm(query), found=[], exclude=[], tag=[], actor=actorNames.find(a=>has(q,a))||'';
 const excluded=new Set();
 for(const [g,p] of Object.entries(patterns)){const match=p.split('|');if(match.some(x=>has(q,'sem '+x)||has(q,'nao quero '+x)||has(q,'menos '+x))){exclude.push(g);for(const x of match)excluded.add(x);}else if(match.some(x=>has(q,x)))found.push(g);}
 for(const [k,p] of Object.entries(tags))if(p.split('|').some(x=>has(q,x)&&!excluded.has(x)))tag.push(k);
 let kind=type==='series'||type==='movie'?type:'all';
 if(kind==='all'){if(has(q,'serie')||has(q,'series')||has(q,'minisserie'))kind='series';else if(has(q,'filme')||has(q,'filmes'))kind='movie';}
 const time=q.replace(/\buma?\b/g,'1').replace(/\bduas?\b/g,'2').replace(/\bdois\b/g,'2');
 let minutes=null, match=time.match(/\b(?:ate|menos de|no maximo|maximo|abaixo de|de ate)\s*(\d{1,3})\s*(?:h(?:oras?)?)(?:\s*(\d{1,2})(?:\s*min(?:utos?)?)?|\s*(e meia))?\b/);
 if(match)minutes=Number(match[1])*60+(match[2]?Number(match[2]):match[3]?30:0);
 else if((match=time.match(/\b(?:ate|menos de|no maximo|maximo|abaixo de|de ate)\s*(\d{1,3})\s*min(?:utos?)?\b/)))minutes=+match[1];
 else if(/\b(curto|curta|curtos|curtas|rapidinho)\b/.test(q))minutes=kind==='series'?30:100;
 if(minutes!==null&&q.includes('menos de'))minutes--;
 let decade=null, year=null;
 const d=q.match(/\b(?:anos|decada de)\s*(\d{2}|\d{4})\b/);if(d){decade=+d[1];if(decade<100)decade+=decade>=30?1900:2000;}
 const y=q.match(/\b(?:de|do ano)\s*((?:19|20)\d{2})\b/);if(y&&!d)year=+y[1];
 return {q,kind,genres:found,exclude,tag,actor,minutes,decade,year};
}
const kindOK=(m,k)=>k==='all'||m.type===k;
const titleMatch=(q,m)=>[m.title,m.original].some(t=>norm(t)===q);
function search(query,type='all',random=false,options={}){
 const raw=String(query||'').trim(), p=parse(raw,type);
 // Exact titles take precedence over generic words (e.g. It, Dark, Matrix).
 const named=raw.replace(/^(?:busque|procure|buscar|encontre|quero assistir|quero ver|filme chamado|série chamada)\s+/i,'').replace(/[?!.]+$/,'').trim();
 const exact=all.filter(m=>kindOK(m,type)&&titleMatch(norm(named),m));
 if(exact.length)return {mode:'title',movies:exact,message:'Encontrei este título.'};
 const constraints=p.genres.length||p.exclude.length||p.tag.length||p.actor||p.minutes!==null||p.decade!==null||p.year!==null;
 // Single plain words/title fragments are title searches, not guessed recommendations.
 const intent=random||constraints||/\b(recomende|recomenda|recomendacao|recomendacoes|indique|indica|sugira|sugere|sugestao|sugestoes|surpreenda me|sortear|quero um|quero uma|algo|o que assistir|filmes bons|series boas|filmes|series)\b/.test(p.q);
 if(!intent){const n=norm(named), witch=/^(?:a |as |uma )?bruxas?$/.test(n);const partial=all.filter(m=>kindOK(m,type)&&n.length>=3&&([m.title,m.original].some(t=>has(norm(t),n))||(witch&&has(norm(m.tags),'bruxa'))));return {mode:'title',term:named,movies:partial.slice(0,8),message:''};}
 if(!constraints&&!random&&/\b(?:com|sobre|estilo|parecido com|de)\s+/.test(p.q))return {mode:'recommend',movies:[],message:'Ainda não reconheço esse tema ou ator. Tente um gênero conhecido, uma duração ou o nome de um título.'};
 const scored=all.filter(m=>kindOK(m,p.kind)&&p.genres.every(g=>m.genre.split(',').includes(g))&&!p.exclude.some(g=>m.genre.split(',').includes(g))&&(p.minutes===null||m.minutes<=p.minutes)&&(p.decade===null||Math.floor(+m.year/10)*10===p.decade)&&(p.year===null||+m.year===p.year)&&(!p.actor||norm(m.actors).includes(p.actor))).map(m=>({m,score:p.tag.filter(t=>has(norm(m.tags),t==='super'?'super heroi':t)).length}));
 const picks=scored.filter(x=>x.score===p.tag.length).sort((a,b)=>b.score-a.score).map(x=>x.m);
 const offset=Math.max(0,Math.min(100,Number.isInteger(options.offset)?options.offset:0));
 const alternatives=picks.filter(m=>m.id!==options.exclude);const choices=alternatives.length?alternatives:picks;
 const movies=random&&choices.length?[choices[Math.floor(Math.random()*choices.length)]]:picks.slice(offset,offset+8);
 const nextOffset=!random&&offset+8<picks.length?offset+8:null;
 const message=movies.length?(random?'Minha escolha para hoje:': 'Separei '+movies.length+' '+(movies.length===1?'opção':'opções')+' que '+(movies.length===1?'combina':'combinam')+' com o pedido.')+(p.minutes!==null&&p.kind!=='movie'?' Duração de séries por episódio (aproximada).':''):'Não encontrei uma combinação na minha seleção. Tente outro gênero, duração ou nome de filme.';
 return {mode:random?'random':'recommend',movies,message,nextOffset};
}
module.exports={search,parse,titles,all};
