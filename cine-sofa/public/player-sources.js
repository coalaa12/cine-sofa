/* Approved external sources. Identical validation in browser and server. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.CineSources=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function url(value){
    if(typeof value!=='string'||value.length>500||/[\u0000-\u0020\u007f]/.test(value))return null;
    try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch(_){return null;}
  }
  function secret(u){return [...u.searchParams.keys()].some(k=>/^(?:api[_-]?key|access[_-]?token|token|auth|authorization|password|session|sessionid|signature|sig|x-amz-.+|x-goog-.+)$/i.test(k));}
  function base(value){
    const u=url(value);if(!u||u.protocol!=='https:'||u.search||u.hash||!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*\/?$/.test(u.pathname))return '';
    return u.origin+u.pathname.replace(/\/+$/,'');
  }
  function vimeo(value){
    const u=url(value);if(!u||u.protocol!=='https:'||u.port||u.hash||secret(u))return null;
    const match=u.hostname==='player.vimeo.com'?u.pathname.match(/^\/video\/(\d{1,12})\/?$/):['vimeo.com','www.vimeo.com'].includes(u.hostname)?u.pathname.match(/^\/(\d{1,12})(?:\/([a-f0-9]{10}))?\/?$/i):null;
    if(!match)return null;
    const h=match[2]||u.searchParams.get('h')||'';if(h&&!/^[a-f0-9]{10}$/i.test(h))return null;
    return {kind:'vimeo',id:match[1],...(h?{hash:h}: {})};
  }
  function vimeoSrc(src){
    if(!src||typeof src.id!=='string'||!/^\d{1,12}$/.test(src.id)|| (src.hash!==undefined&&(typeof src.hash!=='string'||! /^[a-f0-9]{10}$/i.test(src.hash))))return null;
    return {kind:'vimeo',id:src.id,...(src.hash?{hash:src.hash}:{})};
  }
  function jellyfin(value,configured){
    const u=url(value),b=base(configured);if(!u||!b||u.search||u.protocol!=='https:')return null;
    const target=b+'/web/index.html';
    if(u.origin+u.pathname!==target)return null;
    // Only the detail page item ID/server ID may be shared. Never session data or API keys.
    const m=u.hash.match(/^#!?\/details\?(.+)$/);if(!m)return null;
    const p=new URLSearchParams(m[1]),id=p.get('id'),serverId=p.get('serverId');
    if([...p.keys()].some(k=>!['id','serverId'].includes(k))||!id||!/^[0-9a-f]{32}$/i.test(id)||(serverId&&!/^[0-9a-f]{32}$/i.test(serverId)))return null;
    return {kind:'jellyfin',url:target+'#!/details?id='+id.toLowerCase()+(serverId?'&serverId='+serverId.toLowerCase():'')};
  }
  function direct(value){const u=url(value);return u&&!u.hash&&!secret(u)&&! /\.torrent$/i.test(u.pathname)?u.href:null;}
  // Official publisher-provided embeds and streams. Room sources are validated by channel ID.
  const tvChannels=Object.freeze([
    {id:'tv-camara',name:'TV Câmara',category:'Notícias e cidadania',website:'https://www2.camara.leg.br/camaranoticias/tv/aoVivo.html',embed:'https://www2.camara.leg.br/camaranoticias/tv/embedAoVivo.html',guide:'https://www.camara.leg.br/tv/programacao-semanal'},
    {id:'tv-cultura',name:'TV Cultura',category:'Cultura e entretenimento',website:'https://cultura.uol.com.br/aovivo/',embed:'https://culturaplay.tvcultura.com.br/embeds/13643-01-tv-cultura-ao-vivo/embed'},
    {id:'cultura-fast',name:'Cultura Fast',category:'Cultura e entretenimento',website:'https://culturaplay.tvcultura.com.br/channels/53',embed:'https://culturaplay.tvcultura.com.br/embeds/13644-03-cultura-fast/embed'},
    {id:'tv-brasil',name:'TV Brasil',category:'Cultura e entretenimento',website:'https://tvbrasil.ebc.com.br/webtv/',stream:'https://tvbrasil-stream.ebc.com.br/index.m3u8',guide:'https://tvbrasil.ebc.com.br/programacao',liveGuide:true},
    {id:'cartoon-network',name:'Cartoon Network',category:'Infantil',website:'https://www.clarotvmais.com.br/',provider:'Claro tv+',guide:'https://www.claro.com.br/tv-por-assinatura/programacao/grade/programa/cartoon-network/133-1270'},
    {id:'caze-tv',name:'CazéTV',category:'Esportes',website:'https://www.youtube.com/@CazeTV/streams',scheduled:true},
    {id:'tv-senado',name:'TV Senado',category:'Notícias e cidadania',website:'https://www12.senado.leg.br/tv',guide:'https://www12.senado.leg.br/tv/programacao#grade'},
    {id:'tv-justica',name:'TV Justiça',category:'Notícias e cidadania',website:'https://www.youtube.com/@RadioeTVJustica/streams',scheduled:true},
    {id:'canal-gov',name:'Canal Gov',category:'Notícias e cidadania',website:'https://canalgov.ebc.com.br/'}
    ,{"id":"tv-alerj","name":"TV ALERJ","category":"Notícias e cidadania","website":"https://www.youtube.com/@tvalerjcanal/streams","scheduled":true},
    {"id":"tv-gazeta","name":"TV Gazeta","category":"Cultura e entretenimento","website":"https://www.tvgazeta.com.br/aovivo/"},
    {"id":"canal-educacao","name":"Canal Educação","category":"Educação e ciência","website":"https://canaleducacao.ebc.com.br/ao-vivo"},
    {"id":"canal-saude","name":"Canal Saúde (Fiocruz)","category":"Educação e ciência","website":"https://www.canalsaude.fiocruz.br/channels/50"},
    {"id":"tv-aparecida","name":"TV Aparecida","category":"Religião","website":"https://a12.com/tv/tv-ao-vivo/"},
    {"id":"rio-tv-camara","name":"Rio TV Câmara","category":"Notícias e cidadania","website":"https://www.youtube.com/@tvcamarario/streams","scheduled":true}
  ].map(Object.freeze));
  function officialTV(id){return typeof id==='string'?tvChannels.find(c=>c.id===id&&(c.embed||c.stream))||null:null;}
  return {url,base,vimeo,vimeoSrc,jellyfin,direct,officialTV,tvChannels};
});
