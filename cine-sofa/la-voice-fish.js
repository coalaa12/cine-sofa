'use strict';
const cleanSpeechText=require('./public/voice-speech');
// Experimental voice synthesis: deliberately never falls back to a billable model.
const VOICE_ID='909c4658af7b4bae88b6c75e812aa340',MODEL='s3-pro-free',MAX_BYTES=256*1024;
const PREVIEW='Olá, rapaziada! Eu sou a La Voice. Bora escolher um filme e preparar a pipoca?';
let day='',count=0,minute=[],busy=false;
const cache=new Map();
const available=()=>process.env.LA_VOICE_FISH_ENABLED==='true'&&!!process.env.FISH_API_KEY;
const allowed=(r,s)=>!!r&&r.host===s.id&&!r.public&&!r.club&&!!r.pass&&r.laVoice?.enabled!==false&&r.laVoice?.voice!==false;
function sourceText(r,s,id){
  if(!allowed(r,s))return null;
  if(id==='preview')return PREVIEW;
  if(typeof id!=='string'||!/^[a-f0-9]{18}$/.test(id))return null;
  const m=r.chat?.find(x=>x.id===id);
  // Only the host's own addressed bot response, never ordinary chat or another person's reply.
  if(!m?.bot||m.reply?.name!==s.name||typeof m.text!=='string')return null;
  const clean=cleanSpeechText(m.text,450);
  return /[\p{L}\p{N}]/u.test(clean)?clean:null;
}
async function synthesize(text,style='amigavel'){
  if(!available()||typeof text!=='string'||text.length>450)return null;
  text=cleanSpeechText(text,450);if(!/[\p{L}\p{N}]/u.test(text))return null;
  const now=Date.now(),today=new Date(now).toISOString().slice(0,10);
  if(day!==today){day=today;count=0;}minute=minute.filter(t=>now-t<60000);
  const key=style+'\0'+text,prior=cache.get(key);
  if(prior&&now-prior.at<600000)return prior.audio;
  if(count>=12||minute.length>=2||busy)return null;
  busy=true;count++;minute.push(now);
  try{
    const r=await fetch('https://api.fish.audio/v1/tts',{method:'POST',headers:{Authorization:'Bearer '+process.env.FISH_API_KEY,'Content-Type':'application/json',model:MODEL},body:JSON.stringify({text,reference_id:VOICE_ID,format:'mp3',mp3_bitrate:64,...(style==='lesado'?{prosody:{speed:.85}}:{})}),signal:AbortSignal.timeout(20000)});
    if(!r.ok||!r.body||!/^audio\/(?:mpeg|mp3)(?:;|$)/i.test(r.headers.get('content-type')||''))return null;
    const reader=r.body.getReader();let size=0;const chunks=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();return null;}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
    if(size<32)return null;
    const audio=Buffer.concat(chunks,size);while(cache.size>=8)cache.delete(cache.keys().next().value);
    cache.set(key,{at:now,audio});return audio;
  }catch(_){return null;}finally{busy=false;}
}
module.exports={available,allowed,sourceText,synthesize,VOICE_ID,MODEL,PREVIEW};
