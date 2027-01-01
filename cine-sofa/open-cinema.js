'use strict';
// Metadata only: no media is proxied, downloaded or stored by CineSofa.
const UA = 'CineSofa/1.0 (https://cine-sofa.onrender.com/)';
const archiveCollections = 'collection:prelinger OR collection:feature_films OR collection:animationandcartoons';
const providers = new Set(['archive','commons']);
const archiveId = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const commonsId = /^[1-9]\d{0,11}$/;
const text = (v,n=150) => String(Array.isArray(v)?v[0]??'':v??'').replace(/<[^>]*>/g,' ').replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
function license(value, shortName='') {
  let u; try { u=new URL(String(Array.isArray(value)?value[0]:value||'')); } catch {}
  if (u && ['creativecommons.org','www.creativecommons.org'].includes(u.hostname) && ['https:','http:'].includes(u.protocol) && !u.username && !u.password && !u.port) {
    const path=u.pathname.replace(/\/$/,'');
    if (/^\/publicdomain\/(zero|mark)\/1\.0$/.test(path) || path==='/licenses/publicdomain') return {name:path.includes('/zero/')?'CC0':'Domínio público',direct:true};
    const m=path.match(/^\/licenses\/(by(?:-nc)?(?:-sa|-nd)?)\/(\d\.\d)(?:\/[a-z-]+)?$/);
    if(m)return {name:'CC '+m[1].toUpperCase()+' '+m[2],direct:false};
  }
  if (!value && /^(?:public domain|domínio público|cc0(?: 1\.0)?)$/i.test(text(shortName,50))) return {name:'Domínio público / CC0',direct:true};
  return null;
}
function queryWords(value) {
  const q=typeof value==='string'?value.trim().slice(0,80):'';
  const words=q.match(/[\p{L}\p{N}]+/gu)?.slice(0,9) || [];
  return words.length && q.length>=2 ? words : [];
}
function archivePage(id){return 'https://archive.org/details/'+encodeURIComponent(id);}
function archiveEntry(data) {
  const id=data?.identifier;
  if(typeof id!=='string'||!archiveId.test(id))return null;
  const l=license(data.licenseurl,text(data.rights,50));
  const title=text(data.title);
  return title&&l?{id,title,license:l.name,direct:l.direct,page:archivePage(id),credit:text(data.creator,100)}:null;
}
function commonsPublicUrl(value){
  let u;try{u=new URL(value);}catch{return null;}
  if(u.protocol!=='https:'||u.hostname!=='upload.wikimedia.org'||u.username||u.password||u.port||u.hash||
    !/\.(webm|ogv|ogg|mp4)$/i.test(u.pathname)||[...u.searchParams.keys()].some(k=>!['utm_source','utm_campaign','utm_content'].includes(k)))return null;
  // Commons adds public attribution/analytics parameters to imageinfo URLs.
  // Only those known non-credential parameters may be removed.
  u.search='';
  return u.href.length<=500?u.href:null;
}
function commonsEntry(data) {
  const id=String(data?.pageid||'');
  if(!commonsId.test(id)||typeof data.title!=='string'||!data.title.startsWith('File:'))return null;
  const i=data.imageinfo?.[0],m=i?.extmetadata||{};
  if(!i||!(/^(video\/|application\/ogg$)/.test(i.mime||'')))return null;
  const l=license(m.LicenseUrl?.value,m.LicenseShortName?.value);
  if(!l)return null;
  return {id,title:text(data.title.slice(5).replace(/\.(webm|ogv|ogg|mp4)$/i,''),150),license:l.name,direct:l.direct&&!!commonsPublicUrl(i.url),
    page:'https://commons.wikimedia.org/wiki/Special:Redirect/page/'+id,credit:text(m.Artist?.value,100)};
}
function archiveMedia(data,id){
  const item=archiveEntry(data?.metadata||{});
  if(!item||item.id!==id||!item.direct||data?.metadata?.mediatype!=='movies'||String(data?.metadata?.['access-restricted-item'])==='true')return null;
  const files=(Array.isArray(data.files)?data.files:[]).filter(x=>typeof x?.name==='string'&&x.name.length<=160&&!/[\\/\u0000-\u001f]/.test(x.name)&&/\.(mp4|webm|ogv)$/i.test(x.name)&&!['true','1'].includes(String(x.private)));
  files.sort((a,b)=>Number(/\.mp4$/i.test(b.name))-Number(/\.mp4$/i.test(a.name)) || Math.abs(Number(a.size||0)-150000000)-Math.abs(Number(b.size||0)-150000000));
  if(!files.length)return null;
  return {...item,url:'https://archive.org/download/'+encodeURIComponent(id)+'/'+encodeURIComponent(files[0].name)};
}
function commonsMedia(data,id){
  const item=commonsEntry(data);
  if(!item||item.id!==id||!item.direct)return null;
  const url=commonsPublicUrl(data.imageinfo[0].url);
  return url?{...item,url}:null;
}
function createOpenCinema(json,ServiceError){
  const cache=new Map();
  const memo=async(key,fn)=>{const old=cache.get(key);if(old?.expires>Date.now())return old.value;const pending=Promise.resolve().then(fn);if(cache.size>=120)cache.delete(cache.keys().next().value);cache.set(key,{value:pending,expires:Date.now()+300000});try{return await pending;}catch(e){if(cache.get(key)?.value===pending)cache.delete(key);throw e;}};
  const commons=async(params)=>json('https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({action:'query',prop:'imageinfo',iiprop:'url|mime|extmetadata',iiextmetadatafilter:'LicenseUrl|LicenseShortName|Artist',format:'json',formatversion:'2',...params}),{headers:{'User-Agent':UA}},1024*1024);
  async function search(source,q){
    if(!providers.has(source))throw new ServiceError(400,'Fonte inválida.');
    const words=queryWords(q);
    if(!words.length)throw new ServiceError(400,'Digite um título ou assunto com pelo menos dois caracteres.');
    const phrase=words.join(' ');
    return memo(source+':'+phrase.toLowerCase(),async()=>{
      if(source==='archive'){
        const p=new URLSearchParams({q:'mediatype:movies AND ('+archiveCollections+') AND licenseurl:* AND title:("'+phrase+'")',rows:'30',page:'1',output:'json'});
        for(const key of ['identifier','title','licenseurl','rights','creator'])p.append('fl[]',key);
        const r=await json('https://archive.org/advancedsearch.php?'+p,{headers:{'User-Agent':UA}});
        if(!Array.isArray(r?.response?.docs))throw new ServiceError(502,'O Internet Archive não concluiu a consulta.');
        return r.response.docs.map(archiveEntry).filter(Boolean).slice(0,20);
      }
      const params={generator:'search',gsrsearch:'filetype:video '+phrase,gsrnamespace:'6',gsrlimit:'15'};
      let r=await commons(params);
      if(r?.error?.code==='cirrussearch-too-busy-error'){
        await new Promise(resolve=>setTimeout(resolve,1200));
        r=await commons({...params,gsrlimit:'8'});
      }
      if(r?.error?.code==='cirrussearch-too-busy-error')throw new ServiceError(503,'O Wikimedia Commons está ocupado. Aguarde um pouco ou procure outro título.');
      if(r?.error)throw new ServiceError(502,'O Wikimedia Commons não concluiu a consulta.');
      return (Array.isArray(r?.query?.pages)?r.query.pages:[]).map(commonsEntry).filter(Boolean).slice(0,20);
    });
  }
  async function resolve(source,id){
    if(!providers.has(source)||typeof id!=='string'||!(source==='archive'?archiveId:commonsId).test(id))throw new ServiceError(400,'Título inválido.');
    const data=source==='archive'?await json('https://archive.org/metadata/'+encodeURIComponent(id),{headers:{'User-Agent':UA}},2*1024*1024):await commons({pageids:id});
    const item=source==='archive'?archiveMedia(data,id):commonsMedia(data?.query?.pages?.[0],id);
    if(!item||item.url.length>500)throw new ServiceError(404,'Não encontrei um arquivo compatível com licença de domínio público ou CC0. Abra a página original para conferir.');
    return item;
  }
  return {search,resolve};
}
module.exports={createOpenCinema,license,archiveEntry,commonsEntry,archiveMedia,commonsMedia,queryWords};