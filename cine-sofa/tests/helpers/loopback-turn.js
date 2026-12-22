'use strict';
// Minimal, authenticated TCP TURN fixture for transport tests. Loopback only;
// no public listeners, no external peers, not suitable for production.
const net=require('node:net'),dgram=require('node:dgram'),crypto=require('node:crypto');
const MAGIC=0x2112a442,REALM='cine-sofa-local-test',USER='fixture-user',PASS='fixture-pass',NONCE='fixture-nonce';
const key=crypto.createHash('md5').update(USER+':'+REALM+':'+PASS).digest();
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const attr=(type,value)=>{const b=Buffer.alloc(4+((value.length+3)&~3));b.writeUInt16BE(type);b.writeUInt16BE(value.length,2);value.copy(b,4);return b;};
const str=(type,s)=>attr(type,Buffer.from(s));
function header(type,tx,len){const h=Buffer.alloc(20);h.writeUInt16BE(type);h.writeUInt16BE(len,2);h.writeUInt32BE(MAGIC,4);tx.copy(h,8);return h;}
function msg(type,tx,attrs,auth=false){
 const body=Buffer.concat(attrs);
 if(!auth)return Buffer.concat([header(type,tx,body.length),body]);
 const h=header(type,tx,body.length+24), digest=crypto.createHmac('sha1',key).update(h).update(body).digest();
 return Buffer.concat([h,body,attr(8,digest)]);
}
function parse(b){const a=new Map();let mi=-1;for(let i=20;i+4<=b.length;){const t=b.readUInt16BE(i),n=b.readUInt16BE(i+2);if(i+4+n>b.length)break;a.set(t,b.subarray(i+4,i+4+n));if(t===8)mi=i;i+=4+((n+3)&~3);}return {a,mi};}
function good(b,a,mi){if(mi<0||a.get(6)?.toString()!==USER||a.get(20)?.toString()!==REALM||a.get(21)?.toString()!==NONCE||a.get(8)?.length!==20)return false;const h=Buffer.from(b.subarray(0,mi));h.writeUInt16BE(mi-20+24,2);return crypto.timingSafeEqual(a.get(8),crypto.createHmac('sha1',key).update(h).digest());}
function addr(type,port){const b=Buffer.alloc(8);b[1]=1;b.writeUInt16BE(port^(MAGIC>>>16),2);b.writeUInt32BE((0x7f000001^MAGIC)>>>0,4);return attr(type,b);}
function peer(b){if(!b||b.length!==8||b[1]!==1||((b.readUInt32BE(4)^MAGIC)>>>0)!==0x7f000001)return null;return b.readUInt16BE(2)^(MAGIC>>>16);}
async function startLoopbackTurn(){
 const sockets=new Set(),relays=new Set();const counts={allocations:0,packets:0};
 const server=net.createServer(socket=>{
  sockets.add(socket);let cache=Buffer.alloc(0),relay=null,closed=false;const channels=new Map(),permitted=new Set();let handling=Promise.resolve();
  const write=b=>{if(!closed&&!socket.destroyed)socket.write(b);};
  const send=(port,data)=>{if(relay&&port&&permitted.has(port)&&data?.length){counts.packets++;relay.send(data,port,'127.0.0.1',()=>{});}};
  const onMessage=async b=>{
   if((b[0]&0xc0)===0x40){const ch=b.readUInt16BE(0);send(channels.get(ch),b.subarray(4,4+b.readUInt16BE(2)));return;}
   if(b.length<20||b.readUInt32BE(4)!==MAGIC)return;
   const type=b.readUInt16BE(0),tx=b.subarray(8,20),{a,mi}=parse(b);
   if(type===0x0016){send(peer(a.get(0x12)),a.get(0x13));return;}
   if(type===1){write(msg(0x0101,tx,[addr(0x20,socket.remotePort)]));return;}
   if(![3,4,8,9].includes(type))return;
   if(!good(b,a,mi)){write(msg(type|0x0110,tx,[attr(9,Buffer.from([0,0,4,1])),str(0x14,REALM),str(0x15,NONCE)]));return;}
   if(type===3){
    if(!relay){
     relay=dgram.createSocket('udp4');relays.add(relay);
     await new Promise((r,j)=>{relay.once('error',j);relay.bind(0,'127.0.0.1',r);});
     counts.allocations++;
     relay.on('message',(data,src)=>{if(src.address!=='127.0.0.1'||!permitted.has(src.port))return;counts.packets++;let channel;for(const [ch,p] of channels)if(p===src.port){channel=ch;break;}
      if(channel){const out=Buffer.alloc(4+((data.length+3)&~3));out.writeUInt16BE(channel);out.writeUInt16BE(data.length,2);data.copy(out,4);write(out);}
      else write(msg(0x0017,crypto.randomBytes(12),[addr(0x12,src.port),attr(0x13,data)]));
     });
    }
    if(closed)return;write(msg(0x0103,tx,[addr(0x16,relay.address().port),attr(0x0d,u32(600)),addr(0x20,socket.remotePort)],true));
   }else if(type===4){write(msg(0x0104,tx,[attr(0x0d,u32(a.get(0x0d)?.readUInt32BE(0)===0?0:600))],true));}
   else if(type===8||type===9){const port=peer(a.get(0x12));if(!port){write(msg(type|0x0110,tx,[attr(9,Buffer.from([0,0,4,0]))],true));return;}
    permitted.add(port);if(type===9&&a.get(0x0c)?.length>=2)channels.set(a.get(0x0c).readUInt16BE(0),port);
    write(msg(type|0x0100,tx,[],true));
   }
  };
  socket.on('data',data=>{cache=Buffer.concat([cache,data]);while(cache.length>=4){const channel=(cache[0]&0xc0)===0x40,n=cache.readUInt16BE(2),len=channel?4+((n+3)&~3):20+n;if(cache.length<len)break;const one=cache.subarray(0,len);cache=cache.subarray(len);handling=handling.then(()=>onMessage(one)).catch(()=>socket.destroy());}});
  socket.on('error',()=>{});socket.on('close',()=>{closed=true;sockets.delete(socket);if(relay){relays.delete(relay);try{relay.close();}catch(_){}}});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {iceServers:[{urls:'turn:127.0.0.1:'+server.address().port+'?transport=tcp',username:USER,credential:PASS}],counts,close:async()=>{for(const s of sockets)s.destroy();for(const r of relays)try{r.close();}catch(_){}await new Promise(r=>server.close(r));}};
}
module.exports={startLoopbackTurn};
