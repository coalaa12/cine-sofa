(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.CineStremio=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const list=x=>Array.isArray(x)?x:[];
const part=/^[\w.:-]{1,150}$/;
const types=new Set(['movie','series','anime','tv','channel','other']);
const text=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const validPart=x=>typeof x==='string'&&part.test(x)&&x!=='.'&&x!=='..';
function describe(data){
 const name=text(data?.name,80);
 if(!name||!Array.isArray(data.resources))return null;
 const supports=(name,type,id)=>data.resources.some(r=>r===name||(r?.name===name&&(!list(r.types).length||r.types.includes(type))&&(!list(r.idPrefixes).length||r.idPrefixes.some(p=>typeof p==='string'&&id.startsWith(p)))));
 const catalogs=list(data.catalogs).filter(c=>types.has(c?.type)&&validPart(c.id)&&!list(c.extra).some(e=>e?.isRequired&&!['search','genre'].includes(e.name))).slice(0,40).map(c=>{
  const extra=list(c.extra),genre=extra.find(e=>e?.name==='genre');
  return {type:c.type,id:c.id,name:text(c.name,80)||c.id,search:extra.some(e=>e?.name==='search'),searchRequired:extra.some(e=>e?.name==='search'&&e.isRequired),genres:list(genre?.options).filter(x=>typeof x==='string'&&x.length<=70).slice(0,40),genreRequired:!!genre?.isRequired,skip:extra.some(e=>e?.name==='skip')};
 });
 return {name,catalogs,supports,subtitles:data.resources.some(r=>r==='subtitles'||r?.name==='subtitles'),streams:data.resources.some(r=>r==='stream'||r?.name==='stream')};
}
function extras(c,params={}){
 const q=typeof params.search==='string'?params.search.trim().slice(0,80):'';
 const genre=typeof params.genre==='string'?params.genre:'';
 const skip=Number(params.skip||0);
 if((q&&!c.search)||(c.searchRequired&&!q)||(genre&&!c.genres.includes(genre))||(c.genreRequired&&!genre)||!Number.isInteger(skip)||skip<0||skip>5000||(skip&&!c.skip))return null;
 return {...(q?{search:q}:{}),...(genre?{genre}:{}),...(skip?{skip:String(skip)}:{})};
}
function resourceURL(base,resource,type,id,extra={}){
 if(!['catalog','meta','stream','subtitles'].includes(resource)||!types.has(type)||!validPart(id))throw Error('Recurso inválido.');
 const u=new URL(base);
 const suffix=Object.entries(extra).map(([key,value])=>encodeURIComponent(key)+'='+encodeURIComponent(value)).join('&');
 u.pathname=u.pathname.replace(/manifest\.json$/,resource+'/'+encodeURIComponent(type)+'/'+encodeURIComponent(id)+(suffix?'/'+suffix:'')+'.json');
 return u;
}
function videos(data){return list(data?.videos).filter(v=>validPart(v?.id)).slice(0,200).map(v=>({id:v.id,name:text(v.title||v.name,120)||v.id,season:Number.isInteger(v.season)?v.season:null,episode:Number.isInteger(v.episode)?v.episode:null}));}
function meta(x){return validPart(x?.id)?{id:x.id,type:types.has(x.type)?x.type:'',name:text(x.name||x.title,120),description:text(x.description,600),year:text(String(x.releaseInfo||x.year||''),35),genres:list(x.genres).map(g=>text(g,70)).filter(Boolean).slice(0,10)}:null;}
function privateParts(base){const decode=v=>{try{return decodeURIComponent(v)}catch{return v}};return [...base.pathname.split('/').slice(0,-1).map(decode),...base.searchParams.values()].filter(v=>v.length>=8);}
function roomTVId(id,base){
 return validPart(id)&&!/usr_/i.test(id)&&(!base||!privateParts(new URL(base)).some(secret=>id.includes(secret)));
}
function publicStreams(data,base){
 const secrets=privateParts(new URL(base)),decode=v=>{try{return decodeURIComponent(v)}catch{return v}};
 const unsafe=v=>secrets.some(p=>decode(v).includes(p));
 const found=new Map();
 for(const x of list(data?.streams)){
  if(typeof x?.url!=='string'||x.url.length>500||x.behaviorHints?.proxyHeaders||x.behaviorHints?.notWebReady||unsafe(x.url))continue;
  let u;try{u=new URL(x.url)}catch{continue}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||/\/(?:token|auth|credential|password|session|signature|key)\//i.test(u.pathname)||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||/\.(?:local|internal|localhost)$/i.test(u.hostname)||! /\.(?:mp4|webm|m3u8|ogg|ogv)$/i.test(u.pathname)||found.has(u.href))continue;
  const label=text(x.name||x.title,120);
  found.set(u.href,{url:u.href,name:label&&!unsafe(label)?label:'Fonte de vídeo'});
  if(found.size>=24)break;
 }
 return [...found.values()];
}
// Veyra live URLs may be signed or extensionless. Those stay on the requesting
// device; only ordinary public video URLs may be sent to the room.
function hasProxyHeaders(h){
 if(h==null||h===false)return false;
 if(typeof h!=='object'||Array.isArray(h))return true;
 return Object.entries(h).some(([key,value])=>{
  if(!['request','response'].includes(key))return true;
  return value!=null&&(typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>0);
 });
}
function veyraLiveStreams(data,base){
 const origin=new URL(base).origin, secrets=privateParts(new URL(base));
 const decode=v=>{try{return decodeURIComponent(v)}catch{return v}};
 const safeLabel=v=>{const t=text(v,120);return secrets.some(p=>decode(t).includes(p))?'':t};
 const out=new Map(),reasons={};let blocked=0,total=0;
 const reject=reason=>{blocked++;reasons[reason]=(reasons[reason]||0)+1;};
 for(const entry of list(data?.streams).slice(0,100)){
  total++;
  const value=entry?.url,hints=entry?.behaviorHints;
  if(hasProxyHeaders(hints?.proxyHeaders)){reject('headers');continue;}
  if(typeof value!=='string'||!value){reject(entry?.externalUrl?'external':'noVideo');continue;}
  if(value.length>2048||/[\u0000-\u0020\u007f]/.test(value)){reject('invalid');continue;}
  let u;try{u=new URL(value)}catch{reject('invalid');continue}
  if(u.protocol!=='https:'){reject('protocol');continue;}
  if(u.username||u.password||u.port||u.hash||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||/\.(?:local|internal|localhost|lan|home|test|onion)$/i.test(u.hostname)){reject('invalid');continue;}
  if(/\.(?:torrent|mp3|aac|flac|wav|exe|apk|zip|html|json|mkv|avi|ts|mpd)$/i.test(u.pathname)){reject('format');continue;}
  if(out.has(u.href))continue;
  // notWebReady also marks non-MP4 HTTPS video; try HLS and native video locally.
  // Never share flagged URLs or ones needing credentials/headers.
  const pub=!hints?.notWebReady&&u.origin!==origin&&publicStreams({streams:[entry]},base).length>0;
  out.set(u.href,{url:u.href,privatePlayback:!pub,name:safeLabel(entry.name||entry.title)||'Veyra',detail:safeLabel(entry.description),webHint:!!hints?.notWebReady});
  if(out.size>=24)break;
 }
 return {streams:[...out.values()],blocked,total,reasons};
}
return {describe,extras,resourceURL,validPart,meta,videos,publicStreams,veyraLiveStreams,roomTVId};
});
