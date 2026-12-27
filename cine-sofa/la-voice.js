'use strict';
// Curated recommendations: original titles/aliases, broad genres and approximate
// runtimes (minutes; per episode for series). OMDb supplies current details and covers.
const rows = [
[4263482,'A Bruxa','The Witch',2015,92,'movie','Horror,Mystery,Drama','bruxa sobrenatural culto assustador','Anya Taylor-Joy'],
[185937,'A Bruxa de Blair','The Blair Witch Project',1999,81,'movie','Horror,Mystery','bruxa sobrenatural susto floresta isolamento amizade amizade','Heather Donahue'],
[1540011,'Bruxa de Blair','Blair Witch',2016,89,'movie','Horror,Mystery,Thriller','bruxa sobrenatural susto floresta isolamento','James Allen McCune'],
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
[1375666,'A Origem','Inception',2010,148,'movie','Action,Sci-Fi,Thriller','sonhos mente psicologico realidade plot twist','Leonardo DiCaprio'],
[816692,'Interestelar','Interstellar',2014,169,'movie','Sci-Fi,Adventure,Drama','espaco ciencia emocionante astronauta viagem tempo','Matthew McConaughey'],
[468569,'Batman: O Cavaleiro das Trevas','The Dark Knight',2008,152,'movie','Action,Crime,Drama','super heroi sombrio','Christian Bale'],
[6751668,'Parasita','Parasite',2019,132,'movie','Drama,Thriller','classe social psicologico','Song Kang-ho'],
[15398776,'Oppenheimer','Oppenheimer',2023,180,'movie','Biography,Drama,History','historia real ciencia tenso','Cillian Murphy'],
[4633694,'Homem-Aranha no Aranhaverso','Spider-Man: Into the Spider-Verse',2018,117,'movie','Animation,Action,Adventure','super heroi divertido familia','Shameik Moore'],
[245429,'A Viagem de Chihiro','Spirited Away',2001,125,'movie','Animation,Adventure,Fantasy','anime magia familia emocionante',''],
[1179933,'Rua Cloverfield, 10','10 Cloverfield Lane',2016,104,'movie','Thriller,Sci-Fi,Horror','psicologico tenso claustrofobico','Mary Elizabeth Winstead'],
[1457767,'Invocação do Mal','The Conjuring',2013,112,'movie','Horror,Mystery,Thriller','sobrenatural susto assustador fantasma demonio casa assombrada possessao familia','Vera Farmiga'],
[5052448,'Corra!','Get Out',2017,104,'movie','Horror,Mystery,Thriller','psicologico tenso racismo','Daniel Kaluuya'],
[7784604,'Hereditário','Hereditary',2018,127,'movie','Horror,Drama,Mystery','psicologico sobrenatural assustador','Toni Collette'],
[6644200,'Um Lugar Silencioso','A Quiet Place',2018,90,'movie','Horror,Sci-Fi,Thriller','monstro tenso pos apocaliptico sobrevivencia','Emily Blunt'],
[8772262,'Midsommar: O Mal Não Espera a Noite','Midsommar',2019,148,'movie','Horror,Drama,Mystery','psicologico culto assustador isolamento','Florence Pugh'],
[3235888,'Corrente do Mal','It Follows',2014,100,'movie','Horror,Mystery,Thriller','psicologico sobrenatural assustador','Maika Monroe'],
[1596365,'A Mulher de Preto','The Woman in Black',2012,95,'movie','Horror,Drama,Thriller','sobrenatural fantasma assustador','Daniel Radcliffe'],
[4574334,'Stranger Things','Stranger Things',2016,50,'series','Horror,Sci-Fi,Drama','sobrenatural anos 80 monstro','Millie Bobby Brown'],
[7366338,'Chernobyl','Chernobyl',2019,60,'series','Drama,History,Thriller','historia real ciencia tenso minisserie','Jared Harris'],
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
[1392190,'Mad Max: Estrada da Fúria','Mad Max: Fury Road',2015,120,'movie','Action,Adventure,Sci-Fi','adrenalina pos apocaliptico sobrevivencia','Tom Hardy, Charlize Theron'],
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
[1130884,'Ilha do Medo','Shutter Island',2010,138,'movie','Mystery,Thriller','psicologico investigacao plot twist misterio','Leonardo DiCaprio'],
[361862,'O Operário','The Machinist',2004,101,'movie','Drama,Thriller','psicologico plot twist tenso','Christian Bale'],
[137523,'Clube da Luta','Fight Club',1999,139,'movie','Drama','psicologico plot twist','Brad Pitt, Edward Norton'],
[114369,'Seven: Os Sete Crimes Capitais','Se7en',1995,127,'movie','Crime,Drama,Mystery,Thriller','investigacao serial killer psicologico','Brad Pitt, Morgan Freeman'],
[1396484,'It: A Coisa','It',2017,135,'movie','Horror','sobrenatural monstro assustador crianca amizade','Bill Skarsgård'],
[117571,'Pânico','Scream',1996,111,'movie','Horror,Mystery','slasher susto assustador','Neve Campbell'],
[365748,'Todo Mundo Quase Morto','Shaun of the Dead',2004,99,'movie','Comedy,Horror','zumbi divertido','Simon Pegg'],
[1119646,'Se Beber, Não Case!','The Hangover',2009,100,'movie','Comedy','leve divertido amizade','Bradley Cooper'],
[381707,'As Branquelas','White Chicks',2004,109,'movie','Comedy,Crime','leve divertido amizade','Marlon Wayans, Shawn Wayans'],
[181689,'Minority Report: A Nova Lei','Minority Report',2002,145,'movie','Action,Crime,Sci-Fi','futuro tecnologia investigacao','Tom Cruise'],
[120382,'O Show de Truman','The Truman Show',1998,103,'movie','Comedy,Drama','psicologico realidade emocionante','Jim Carrey'],
[338013,'Brilho Eterno de uma Mente sem Lembranças','Eternal Sunshine of the Spotless Mind',2004,108,'movie','Drama,Romance,Sci-Fi','psicologico casal chorar','Jim Carrey, Kate Winslet'],
[1675434,'Intocáveis','The Intouchables',2011,112,'movie','Biography,Comedy,Drama','amizade emocionante leve','Omar Sy'],
[1028532,'Sempre ao Seu Lado','Hachi: A Dog’s Tale',2009,93,'movie','Drama,Family','cachorro animal emocionante chorar amizade','Richard Gere'],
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
[88763,'De Volta para o Futuro','Back to the Future',1985,116,'movie','Adventure,Comedy,Sci-Fi','viagem tempo divertido','Michael J. Fox'],
// A broader, hand-tagged selection for descriptive requests, not a generated list.
[2543164,'A Chegada','Arrival',2016,116,'movie','Drama,Sci-Fi,Mystery','alien espaco ciencia emocionante linguagem primeiro contato','Amy Adams'],
[1454468,'Gravidade','Gravity',2013,91,'movie','Drama,Sci-Fi,Thriller','espaco sobrevivencia tenso astronauta','Sandra Bullock, George Clooney'],
[3659388,'Perdido em Marte','The Martian',2015,144,'movie','Adventure,Drama,Sci-Fi','espaco sobrevivencia ciencia astronauta','Matt Damon'],
[1010048,'Quem Quer Ser um Milionário?','Slumdog Millionaire',2008,120,'movie','Drama,Romance','emocionante casal superacao','Dev Patel'],
[2584384,'Jojo Rabbit','Jojo Rabbit',2019,108,'movie','Comedy,Drama,War','amizade emocionante guerra','Roman Griffin Davis, Scarlett Johansson'],
[2119532,'Até o Último Homem','Hacksaw Ridge',2016,139,'movie','Biography,Drama,History,War','historia real guerra superacao emocionante','Andrew Garfield'],
[5109784,'Mãe!','Mother!',2017,121,'movie','Drama,Horror,Mystery','psicologico tenso surreal','Jennifer Lawrence'],
[1182345,'Lunar','Moon',2009,97,'movie','Drama,Sci-Fi,Mystery','espaco isolamento psicologico tecnologia','Sam Rockwell'],
[480249,'Eu Sou a Lenda','I Am Legend',2007,101,'movie','Action,Drama,Sci-Fi','pos apocaliptico sobrevivencia isolamento virus','Will Smith'],
[1748122,'Moonrise Kingdom','Moonrise Kingdom',2012,94,'movie','Comedy,Drama,Romance','casal leve infancia amizade','Jared Gilman, Kara Hayward'],
[338013,'Brilho Eterno de uma Mente sem Lembranças','Eternal Sunshine of the Spotless Mind',2004,108,'movie','Drama,Romance,Sci-Fi','psicologico casal chorar memoria','Jim Carrey, Kate Winslet'],
[1392170,'Jogos Vorazes','The Hunger Games',2012,142,'movie','Action,Adventure,Sci-Fi','distopia sobrevivencia competicao','Jennifer Lawrence'],
[1790864,'Maze Runner: Correr ou Morrer','The Maze Runner',2014,113,'movie','Action,Mystery,Sci-Fi','distopia sobrevivencia labirinto amizade','Dylan O’Brien'],
[1170358,'O Hobbit: A Desolação de Smaug','The Hobbit: The Desolation of Smaug',2013,161,'movie','Adventure,Fantasy','medieval magia dragao epico','Martin Freeman'],
[314331,'Simplesmente Amor','Love Actually',2003,135,'movie','Comedy,Drama,Romance','casal natal amizade emocionante','Hugh Grant, Emma Thompson'],
[1431045,'Deadpool','Deadpool',2016,108,'movie','Action,Comedy','super heroi marvel humor sarcasmo','Ryan Reynolds'],
[1872181,'O Espetacular Homem-Aranha 2','The Amazing Spider-Man 2',2014,142,'movie','Action,Adventure,Sci-Fi','super heroi marvel casal','Andrew Garfield, Emma Stone'],
[2015381,'Guardiões da Galáxia','Guardians of the Galaxy',2014,121,'movie','Action,Adventure,Comedy,Sci-Fi','super heroi marvel espaco amizade divertido','Chris Pratt'],
[114709,'Toy Story','Toy Story',1995,81,'movie','Animation,Adventure,Comedy,Family','leve divertido amizade crianca pixar disney','Tom Hanks'],
[2294629,'Frozen: Uma Aventura Congelante','Frozen',2013,102,'movie','Animation,Adventure,Comedy,Family,Fantasy,Music','magia familia disney musical','Kristen Bell, Idina Menzel'],
[3521164,'Moana: Um Mar de Aventuras','Moana',2016,107,'movie','Animation,Adventure,Comedy,Family,Fantasy,Music','oceano aventura disney musical','Auli’i Cravalho'],
[3470600,'Sing: Quem Canta Seus Males Espanta','Sing',2016,108,'movie','Animation,Comedy,Family,Music','musical animais divertido familia','Matthew McConaughey'],
[118688,'Batman & Robin','Batman & Robin',1997,125,'movie','Action,Sci-Fi','super heroi tecnologia','George Clooney'],
[7286456,'Coringa','Joker',2019,122,'movie','Crime,Drama,Thriller','psicologico sombrio anti heroi classe social','Joaquin Phoenix'],
[6751668,'Parasita','Parasite',2019,132,'movie','Drama,Thriller','classe social psicologico plot twist tenso','Song Kang-ho'],
[1856101,'Blade Runner 2049','Blade Runner 2049',2017,164,'movie','Action,Drama,Sci-Fi','cyberpunk tecnologia distopia investigacao robo','Ryan Gosling, Harrison Ford'],
[1160419,'Duna','Dune',2021,155,'movie','Action,Adventure,Sci-Fi','espaco epico futuro politica','Timothée Chalamet'],
[15239678,'Duna: Parte Dois','Dune: Part Two',2024,166,'movie','Action,Adventure,Sci-Fi','espaco epico futuro politica','Timothée Chalamet'],
[1517268,'Barbie','Barbie',2023,114,'movie','Adventure,Comedy,Fantasy','divertido identidade fantasia','Margot Robbie, Ryan Gosling'],
[9362722,'Homem-Aranha: Através do Aranhaverso','Spider-Man: Across the Spider-Verse',2023,140,'movie','Animation,Action,Adventure','super heroi multiverso emocionante','Shameik Moore'],
[9619824,'O Esquadrão Suicida','The Suicide Squad',2021,132,'movie','Action,Adventure,Comedy','super heroi anti heroi humor','Margot Robbie, Idris Elba'],
[5027774,'Três Anúncios para um Crime','Three Billboards Outside Ebbing, Missouri',2017,115,'movie','Crime,Drama','investigacao vinganca emocionante','Frances McDormand'],
[8946378,'Entre Facas e Segredos','Knives Out',2019,130,'movie','Comedy,Crime,Mystery','investigacao misterio plot twist assassinato','Daniel Craig, Ana de Armas'],
[11564570,'Glass Onion: Um Mistério Knives Out','Glass Onion',2022,139,'movie','Comedy,Crime,Mystery','investigacao misterio plot twist assassinato','Daniel Craig'],
[6710474,'Tudo em Todo o Lugar ao Mesmo Tempo','Everything Everywhere All at Once',2022,139,'movie','Action,Adventure,Comedy,Sci-Fi','multiverso familia emocionante absurdo','Michelle Yeoh'],
[4635276,'WandaVision','WandaVision',2021,35,'series','Action,Comedy,Drama,Fantasy,Sci-Fi','super heroi marvel misterio sitcom','Elizabeth Olsen'],
[9140554,'Loki','Loki',2021,45,'series','Action,Adventure,Fantasy,Sci-Fi','marvel viagem tempo multiverso super heroi','Tom Hiddleston'],
[3581920,'The Last of Us','The Last of Us',2023,55,'series','Action,Adventure,Drama,Horror','pos apocaliptico sobrevivencia virus amizade emocionante','Pedro Pascal, Bella Ramsey'],
[14452776,'O Urso','The Bear',2022,30,'series','Comedy,Drama','culinaria trabalho familia tenso','Jeremy Allen White'],
[13443470,'Wandinha','Wednesday',2022,48,'series','Comedy,Crime,Fantasy,Mystery','escola sobrenatural investigacao monstro','Jenna Ortega'],
[14688458,'Silo','Silo',2023,49,'series','Drama,Mystery,Sci-Fi','distopia pos apocaliptico misterio investigacao','Rebecca Ferguson'],
[7660850,'Succession','Succession',2018,60,'series','Comedy,Drama','familia politica trabalho classe social','Brian Cox'],
[2861424,'Rick e Morty','Rick and Morty',2013,23,'series','Animation,Adventure,Comedy,Sci-Fi','multiverso espaco absurdo divertido',''],
[903747,'Breaking Bad','Breaking Bad',2008,47,'series','Crime,Drama,Thriller','crime tenso anti heroi','Bryan Cranston'],
[5700672,'Invasão Zumbi','Train to Busan',2016,118,'movie','Action,Horror,Thriller','zumbi virus sobrevivencia emocionante','Gong Yoo'],
[289043,'Extermínio','28 Days Later',2002,113,'movie','Drama,Horror,Sci-Fi','zumbi virus pos apocaliptico sobrevivencia isolamento','Cillian Murphy'],
[816711,'Guerra Mundial Z','World War Z',2013,116,'movie','Action,Adventure,Horror','zumbi virus sobrevivencia pos apocaliptico','Brad Pitt'],
[363547,'Madrugada dos Mortos','Dawn of the Dead',2004,101,'movie','Action,Horror','zumbi virus sobrevivencia isolamento','Sarah Polley'],
[70047,'O Exorcista','The Exorcist',1973,122,'movie','Horror','demonio sobrenatural possessao crianca assustador','Ellen Burstyn'],
[1591095,'Sobrenatural','Insidious',2010,103,'movie','Horror,Mystery,Thriller','demonio sobrenatural possessao familia casa assombrada crianca','Patrick Wilson'],
[3631112,'A Garota no Trem','The Girl on the Train',2016,112,'movie','Crime,Drama,Mystery,Thriller','investigacao psicologico plot twist assassinato','Emily Blunt'],
[1302006,'O Irlandês','The Irishman',2019,209,'movie','Biography,Crime,Drama','historia real crime gangue','Robert De Niro'],
[2980516,'A Teoria de Tudo','The Theory of Everything',2014,123,'movie','Biography,Drama,Romance','historia real ciencia superacao emocionante casal','Eddie Redmayne'],
[3315342,'Logan','Logan',2017,137,'movie','Action,Drama,Sci-Fi','super heroi marvel superacao emocionante','Hugh Jackman'],
[1663662,'Círculo de Fogo','Pacific Rim',2013,131,'movie','Action,Adventure,Sci-Fi','robo monstro tecnologia adrenalina','Idris Elba']
];
// Keep one entry for each IMDb identifier.
const titles=new Map(rows.map(([id,title,original,year,minutes,type,genre,tags,actors])=>[id,{id,title,original,year:String(year),minutes,type,genre,tags,actors,runtime:minutes+' min',poster:null}]));
const all=[...titles.values()];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const has=(s,p)=>(' '+s+' ').includes(' '+p+' ');
const patterns={
Action:'acao|adrenalina',Adventure:'aventura',Animation:'animacao|desenho animado|anime',Biography:'biografia|biografico',Comedy:'comedia|engracado|engracada|rir|divertido|divertida|comico|dar risada|dar risadas',Crime:'crime|criminal|policial',Drama:'drama',Documentary:'documentario|documentarios',Fantasy:'fantasia|magia',History:'historico|historia de epoca',Horror:'terror|horror|assustador|assustadora|medo|susto|sustos',Mystery:'misterio|investigacao|detetive|misterioso|misteriosa',Romance:'romance|romantico|romantica|casal', 'Sci-Fi':'ficcao cientifica|sci fi|ficcao|espaco',Thriller:'suspense|thriller|tenso|tensa|de tirar o folego',War:'guerra',Music:'musical',Family:'para familia|em familia|para crianca|para criancas|infantil|familia toda',Western:'faroeste',Sport:'esporte|futebol'};
const tags={psicologico:'psicologico|psicologica|terror psicologico|suspense psicologico',leve:'leve|relaxante|descontrair|tranquilo|tranquila|sem stress|sem estresse',emocionante:'emocionante|emocao|chorar|triste|de emocionar|emocionem',sobrenatural:'sobrenatural|fantasma',anime:'anime|japones',zumbi:'zumbi|zumbis',marvel:'marvel',pixar:'pixar',disney:'disney',super:'super heroi|super herois',cachorro:'cachorro|caes|cao',tecnologia:'tecnologia|cyberpunk',espaco:'espaco|espacial',medieval:'medieval',monstro:'monstro|monstros', 'plot twist':'plot twist|reviravolta|final surpresa|final surpreendente|final inesperado|virada no final', 'viagem tempo':'viagem no tempo|viagem temporal', 'serial killer':'serial killer|assassino em serie',minisserie:'minisserie',sitcom:'sitcom',futebol:'futebol',natureza:'natureza|animais|vida selvagem',basquete:'basquete',boxe:'boxe',bruxa:'bruxa|bruxas|feiticeira|feiticeiras',floresta:'floresta|mata|bosque',amizade:'amizade|amigos|grupo de amigos|amigas',sobrevivencia:'sobrevivencia|sobreviver|sobreviventes', 'pos apocaliptico':'pos apocaliptico|pos apocalipse|apocalipse|fim do mundo',distopia:'distopia|distopico|distopica|mundo distopico',alien:'alien|aliens|alienigena|alienigenas|extraterrestre|extraterrestres',astronauta:'astronauta|astronautas',robo:'robo|robos|androides',virus:'virus|pandemia|epidemia',vinganca:'vinganca|se vingar',isolamento:'isolamento|isolado|isolada|preso em|presos em',escola:'escola|colegio',vampiro:'vampiro|vampiros',dinossauro:'dinossauro|dinossauros',musical:'musical|musicais',oceano:'oceano|mar',trabalho:'trabalho|escritorio',culinaria:'culinaria|cozinha|restaurante', 'historia real':'historia real|historias reais|fatos reais|fato real|baseado em fatos|baseada em fatos',multiverso:'multiverso|multiversos|universos paralelos',natal:'natal|natalino','classe social':'classe social|desigualdade social',assassinato:'assassinato|assassinatos',sonhos:'sonho|sonhos',competicao:'competicao|competicoes',memoria:'memoria|memorias',culto:'culto|seita',slasher:'slasher',surreal:'surreal|surrealista',politica:'politica',superacao:'superacao',corrida:'corrida|corridas',sombrio:'sombrio|sombria|sombrio|sombrias',labirinto:'labirinto',dragao:'dragao|dragoes',linguagem:'linguagem',demonio:'demonio|demonios|demonio|demonios',possessao:'possessao|possuida|possuido','casa assombrada':'casa assombrada|casas assombradas',crianca:'crianca|criancas|menino|menina',familia:'familia|familias',ciencia:'cientista|cientistas|ciencia'};
const actorNames=[...new Set(all.flatMap(m=>m.actors.split(',').map(a=>norm(a)).filter(Boolean)))];
function parse(query,type='all'){
 const q=norm(query), found=[], exclude=[], tag=[], excludeTag=[], actor=actorNames.find(a=>has(q,a))||'';
 const neg=x=>['sem ','sem muito ','sem muita ','nao quero ','nao gosto de ','nao seja ','nao tenha ','menos '].some(p=>has(q,p+x));
 const excluded=new Set();
 for(const [g,p] of Object.entries(patterns)){const match=p.split('|');if(match.some(neg)){exclude.push(g);for(const x of match)excluded.add(x);}else if(match.some(x=>has(q,x)))found.push(g);}
 for(const [k,p] of Object.entries(tags)){const terms=p.split('|');if(terms.some(neg))excludeTag.push(k);else if(terms.some(x=>has(q,x)&&!excluded.has(x)))tag.push(k);}
 let kind=type==='series'||type==='movie'?type:'all';
 if(kind==='all'){if(has(q,'serie')||has(q,'series')||has(q,'minisserie'))kind='series';else if(has(q,'filme')||has(q,'filmes'))kind='movie';}
 const time=q.replace(/\buma?\b/g,'1').replace(/\bduas?\b/g,'2').replace(/\bdois\b/g,'2').replace(/\btres\b/g,'3').replace(/\b(1) h e 30\b/g,'1 h 30');
 let minutes=null, match=time.match(/\b(?:ate|menos de|no maximo|maximo|abaixo de|de ate)\s*(\d{1,3})\s*(?:h(?:oras?)?)(?:\s*(\d{1,2})(?:\s*min(?:utos?)?)?|\s*(e meia))?\b/);
 if(match)minutes=Number(match[1])*60+(match[2]?Number(match[2]):match[3]?30:0);
 else if((match=time.match(/\b(?:ate|menos de|no maximo|maximo|abaixo de|de ate)\s*(\d{1,3})\s*min(?:utos?)?\b/)))minutes=+match[1];
 else if(/\b(curto|curta|curtos|curtas|rapidinho|mais curto|nao muito longo|nao muito longa)\b/.test(q))minutes=kind==='series'?30:100;
 if(minutes!==null&&q.includes('menos de'))minutes--;
 let decade=null, year=null;
 const d=q.match(/\b(?:anos|decada de)\s*(\d{2}|\d{4})\b/);if(d){decade=+d[1];if(decade<100)decade+=decade>=30?1900:2000;}
 const y=q.match(/\b(?:de|do ano)\s*((?:19|20)\d{2})\b/);if(y&&!d)year=+y[1];
 const minYear=(q.match(/\b(?:desde|a partir de|talvez apos|depois de|apos)\s+((?:19|20)\d{2})\b/)||[])[1]||(/\b(recentes?|novos?|novas?|atuais?)\b/.test(q)?2020:null);if(minYear&&year===+minYear)year=null;
 return {q,kind,genres:found,exclude,tag,excludeTag,actor,minutes,decade,year,minYear:minYear?+minYear:null};
}
const kindOK=(m,k)=>k==='all'||m.type===k;
const titleMatch=(q,m)=>[m.title,m.original].some(t=>norm(t)===q);
// The browser sends only the current, explicit search conversation (maximum four turns).
function contextOf(value){return Array.isArray(value)?value.filter(x=>typeof x==='string'&&x.trim()).slice(0,3).map(x=>x.trim().slice(0,280)):[];}
function resolvePrompt(raw){
 const normalized=norm(raw),cue=normalized.match(/\b(?:parecid[oa]s? com|semelhante a|semelhantes a|no estilo d[eo]|tipo)\s+(.+)/);
 let reference=null,alias='';
 if(cue){for(const m of all){for(const name of [m.title,m.original]){const n=norm(name);if(n.length>=2&&(' '+cue[1]+' ').includes(' '+n+' ')&&n.length>alias.length){reference=m;alias=n;}}}}
 return {reference,cue,parsed:parse(reference?normalized.replace(cue[0],cue[1].replace(alias,'')):raw)};
}
function mergePrompt(prior,next){
 const set=(a,b,neg)=>[...new Set([...a,...b])].filter(x=>!neg.includes(x));
 const newDate=next.year!==null||next.decade!==null||next.minYear!==null;
 return {...prior,q:prior.q+' '+next.q,kind:next.kind==='all'?prior.kind:next.kind,
  genres:set(prior.genres,next.genres,next.exclude),exclude:set(prior.exclude,next.exclude,next.genres),
  tag:set(prior.tag,next.tag,next.excludeTag),excludeTag:set(prior.excludeTag,next.excludeTag,next.tag),
  actor:next.actor||prior.actor,minutes:next.minutes??prior.minutes,
  year:newDate?next.year:prior.year,decade:newDate?next.decade:prior.decade,minYear:newDate?next.minYear:prior.minYear};
}
const hasConstraints=p=>!!(p.genres.length||p.exclude.length||p.tag.length||p.excludeTag.length||p.actor||p.minutes!==null||p.decade!==null||p.year!==null||p.minYear!==null);
function search(query,type='all',random=false,options={}){
 const raw=String(query||'').trim(), history=random?[]:contextOf(options.context), current=resolvePrompt(raw);
 let {reference,cue,parsed:p}=current;
 if(history.length){
  const resolved=history.map(resolvePrompt);
  const prior=resolved.map(x=>x.parsed).reduce(mergePrompt);
  if(!reference)reference=resolved.map(x=>x.reference).filter(Boolean).at(-1)||null;
  if(!hasConstraints(p)&&p.kind==='all'&&!current.reference)return {mode:'recommend',movies:[],message:'Não entendi esse novo detalhe. Tente acrescentar um gênero, tema, duração ou ano.',context:history,criteria:[],followup:null};
  p=mergePrompt(prior,p);
 }
 if(type==='movie'||type==='series')p.kind=type;
 // Exact titles take precedence over generic words (e.g. It, Dark, Matrix).
 const named=raw.replace(/^(?:busque|procure|buscar|encontre|quero assistir|quero ver|filme chamado|série chamada)\s+/i,'').replace(/[?!.]+$/,'').trim();
 const exact=all.filter(m=>kindOK(m,type)&&titleMatch(norm(named),m));
 if(!history.length&&exact.length)return {mode:'title',movies:exact,message:'Encontrei este título.'};
 const constraints=p.genres.length||p.exclude.length||p.tag.length||p.excludeTag.length||p.actor||p.minutes!==null||p.decade!==null||p.year!==null||p.minYear!==null||!!reference;
 // Single plain words/title fragments are title searches, not guessed recommendations.
 const intent=random||history.length>0||constraints||!!cue||/\b(recomende|recomenda|recomendacao|recomendacoes|indique|indica|sugira|sugere|sugestao|sugestoes|surpreenda me|sortear|quero um|quero uma|algo|o que assistir|filmes bons|series boas|filmes|series)\b/.test(p.q);
 if(!intent){const n=norm(named), witch=/^(?:a |as |uma )?bruxas?$/.test(n);const partial=all.filter(m=>kindOK(m,type)&&n.length>=3&&([m.title,m.original].some(t=>has(norm(t),n))||(witch&&has(norm(m.tags),'bruxa'))));return {mode:'title',term:named,movies:partial.slice(0,8),message:''};}
 if(!constraints&&!random&&(cue||/\b(?:com|sobre|estilo|parecido com|de|que|tenha|envolva)\s+/.test(p.q)))return {mode:'recommend',movies:[],message:'Ainda não reconheço esse tema ou ator. Tente um gênero conhecido, uma duração ou o nome de um título.'};
 const tagHas=(m,t)=>has(norm(m.tags),t==='super'?'super heroi':t);
 const scored=all.filter(m=>kindOK(m,p.kind)&&p.genres.every(g=>m.genre.split(',').includes(g))&&!p.exclude.some(g=>m.genre.split(',').includes(g))&&!p.excludeTag.some(t=>tagHas(m,t))&&(p.minutes===null||m.minutes<=p.minutes)&&(p.decade===null||Math.floor(+m.year/10)*10===p.decade)&&(p.year===null||+m.year===p.year)&&(p.minYear===null||+m.year>=p.minYear)&&(!p.actor||norm(m.actors).includes(p.actor))&&m.id!==reference?.id)
  .map(m=>({m,score:p.tag.filter(t=>tagHas(m,t)).length,similarity:reference?reference.genre.split(',').filter(g=>m.genre.split(',').includes(g)).length*2+Object.keys(tags).filter(t=>tagHas(m,t)&&tagHas(reference,t)).length*3:0}));
 const strict=scored.filter(x=>x.score===p.tag.length&&(!reference||x.similarity>=4));
 const partial=!strict.length&&p.tag.length>1?scored.filter(x=>x.score>0&&(!reference||x.similarity>=4)):[];
 const ranked=(strict.length?strict:partial).sort((a,b)=>b.score-a.score||b.similarity-a.similarity||b.m.year-a.m.year);
 const picks=ranked.map(x=>x.m);
 const criteria=[];
 const genreLabels={Action:'ação',Adventure:'aventura',Animation:'animação',Biography:'biografia',Comedy:'comédia',Crime:'crime',Drama:'drama',Documentary:'documentário',Fantasy:'fantasia',History:'história',Horror:'terror',Mystery:'mistério',Romance:'romance','Sci-Fi':'ficção científica',Thriller:'suspense',War:'guerra',Music:'musical',Family:'família',Western:'faroeste',Sport:'esporte'};
 const tagLabels={psicologico:'psicológico',sobrenatural:'sobrenatural',emocionante:'emocionante',sobrevivencia:'sobrevivência',pos:'pós-apocalíptico','pos apocaliptico':'pós-apocalíptico','historia real':'fatos reais','viagem tempo':'viagem no tempo','plot twist':'reviravolta','classe social':'classe social',competicao:'competição',vinganca:'vingança',multiverso:'multiverso',super:'super-heróis'};
 if(reference)criteria.push('parecido com '+reference.title);
 if(p.kind!=='all')criteria.push(p.kind==='movie'?'filmes':'séries');
 criteria.push(...p.genres.map(g=>genreLabels[g]||g),...p.tag.map(t=>tagLabels[t]||t),...p.exclude.map(g=>'sem '+(genreLabels[g]||g)),...p.excludeTag.map(t=>'sem '+(tagLabels[t]||t)));
 if(p.minutes!==null)criteria.push('até '+p.minutes+' min');
 if(p.year!==null)criteria.push(String(p.year));
 if(p.decade!==null)criteria.push('anos '+p.decade);
 if(p.minYear!==null)criteria.push('de '+p.minYear+' em diante');
 if(p.actor)criteria.push(p.actor);
 const offset=Math.max(0,Math.min(100,Number.isInteger(options.offset)?options.offset:0));
 const alternatives=picks.filter(m=>m.id!==options.exclude);const choices=alternatives.length?alternatives:picks;
 const movies=random&&choices.length?[choices[Math.floor(Math.random()*choices.length)]]:picks.slice(offset,offset+8);
 const nextOffset=!random&&offset+8<picks.length?offset+8:null;
 const message=movies.length?(partial.length?'Não achei todos os detalhes juntos. Estas opções correspondem a parte dos temas. ': '')+(random?'Minha escolha para hoje:': 'Separei '+movies.length+' '+(movies.length===1?'opção':'opções')+' que '+(movies.length===1?'combina':'combinam')+' com o pedido.')+(p.minutes!==null&&p.kind!=='movie'?' Duração de séries por episódio (aproximada).':''):'Não encontrei uma combinação na minha seleção. Tente outro gênero, duração ou nome de filme.';
 const context=random?[]:[...history,raw].filter(Boolean);
 let followup=null;
 if(context.length<4&&context.length&&movies.length){
   if(p.genres.includes('Horror')&&!p.tag.includes('psicologico')&&!p.tag.includes('sobrenatural')&&!p.excludeTag.includes('psicologico')&&!p.excludeTag.includes('sobrenatural'))followup={question:'Prefere terror psicológico ou sobrenatural?',choices:['Psicológico','Sobrenatural']};
   else if(p.minutes===null)followup={question:'Quer limitar a duração?',choices:p.kind==='series'?['Até 30 min','Até 60 min']:['Até 90 min','Até 2 horas']};
   else if(p.kind==='all')followup={question:'Prefere filmes ou séries?',choices:['Filmes','Séries']};
 }
 return {mode:random?'random':'recommend',movies,message,nextOffset,criteria:[...new Set(criteria)],partial:!!partial.length,context,followup};
}
module.exports={search,parse,titles,all,mergePrompt,contextOf};
