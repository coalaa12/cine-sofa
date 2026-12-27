const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const {RoomServiceClient}=require('livekit-server-sdk');
const {io}=require('socket.io-client');
const {once}=require('node:events');
const roomsDeleted=[],removed=[];
RoomServiceClient.prototype.deleteRoom=async function(room){roomsDeleted.push(room)};
RoomServiceClient.prototype.removeParticipant=async function(room,id){removed.push([room,id])};
Object.assign(process.env,{LIVEKIT_URL:'wss://example.livekit.cloud',LIVEKIT_API_KEY:'API-test',LIVEKIT_API_SECRET:'test-secret-at-least-32-characters-long'});
delete process.env.LIVEKIT_ENABLED;
const build=require('../server');
const tokenPayload=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString());
async function run(){
 const srv=build(null);srv.listen(0,'127.0.0.1');await once(srv,'listening');
 const base='http://127.0.0.1:'+srv.address().port;
 const clients=[];
 const connect=async(room,name)=>{
   const s=io(base,{transports:['websocket'],forceNew:true,extraHeaders:{origin:base}});
   clients.push(s);await once(s,'connect');
   if(room){const p=once(s,'joined');s.emit('join',{room,name});await p;}
   return s;
 };
 const ack=(c,e,x)=>new Promise((res,rej)=>c.timeout(3000).emit(e,x,(err,r)=>err?rej(err):res(r)));
 try{
  assert.equal(await (await fetch(base+'/healthz')).text(),'ok');
  assert.equal((await fetch(base+'/vendor/livekit-2.26.3.js')).status,200);
  const a=await connect('livekit-tests','Host'),b=await connect('livekit-tests','Viewer'), outsider=await connect('otherroom','Other');
  assert.equal((await ack(b,'livekit-share-token',{sharer:a.id})).ok,false);
  const event=once(b,'share-active');
  assert.deepEqual(await ack(a,'share-start',{livekit:true}),{ok:true,transport:'livekit'});
  assert.deepEqual((await event)[0],{id:a.id,transport:'livekit'});
  const pub=await ack(a,'livekit-share-token',{sharer:a.id}), viewer=await ack(b,'livekit-share-token',{sharer:a.id});
  assert(pub.ok&&viewer.ok);const p=tokenPayload(pub.token),v=tokenPayload(viewer.token);
  assert.equal(p.sub,a.id);assert.equal(v.sub,b.id);assert.equal(p.video.room,v.video.room);
  assert.deepEqual(p.video.canPublishSources,['screen_share','screen_share_audio']);assert.equal(p.video.canSubscribe,false);assert.equal(v.video.canPublish,false);assert.equal(v.video.canSubscribe,true);assert.equal(v.video.canPublishData,false);
  assert.equal((await ack(outsider,'livekit-share-token',{sharer:a.id})).ok,false);
  assert.equal((await ack(b,'share-start',{livekit:true})).ok,false);
  const stopped=once(b,'share-stop');a.emit('share-stop');await stopped;assert(roomsDeleted.includes(p.video.room));
  assert.equal((await ack(b,'livekit-share-token',{sharer:a.id})).ok,false);
  assert.deepEqual(await ack(a,'share-start',{livekit:false}),{ok:true,transport:'p2p'});
  const stopped2=once(b,'share-stop');a.emit('share-stop');await stopped2;
  const legacy=await new Promise((res,rej)=>a.timeout(3000).emit('share-start',(err,r)=>err?rej(err):res(r)));assert.equal(legacy.transport,'p2p');
  console.log('PASS health, SDK asset, SFU negotiation, token grants, outsider denied, single sharer, stop, P2P and legacy compatibility');
 } finally {clients.forEach(c=>c.disconnect());srv.close();setTimeout(()=>process.exit(0),100);}
}
run().catch(e=>{console.error(e);process.exit(1)});
