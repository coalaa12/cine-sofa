const webpush=require('web-push');
const {report}=require('./observability');
const MAX_ENDPOINT=2048;
const knownHost=h=>h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com');
function validSubscription(value){
  try{
    if(!value||typeof value.endpoint!=='string'||value.endpoint.length>MAX_ENDPOINT)return null;
    const u=new URL(value.endpoint),k=value.keys;
    // Never let arbitrary user-supplied endpoints become server-side requests.
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!knownHost(u.hostname)||u.pathname==='/')return null;
    if(!k||typeof k.p256dh!=='string'||typeof k.auth!=='string'||!/^[-_A-Za-z0-9]{87}$/.test(k.p256dh)||!/^[-_A-Za-z0-9]{22}$/.test(k.auth))return null;
    const pub=Buffer.from(k.p256dh,'base64url');if(pub.length!==65||pub[0]!==4||Buffer.from(k.auth,'base64url').length!==16)return null;
    return{endpoint:u.href,keys:{p256dh:k.p256dh,auth:k.auth}};
  }catch(_){return null;}
}
function createPush(q,sha,subject,deliver=webpush.sendNotification){
  // Generated once, stored exclusively in the database, never in Git or logs.
  let keyPromise=null;
  const keys=()=>keyPromise||(keyPromise=(async()=>{
    if(!subject)return null;
    const generated=webpush.generateVAPIDKeys();
    await q("INSERT INTO push_vapid(singleton,public_key,private_key) VALUES(true,$1,$2) ON CONFLICT DO NOTHING",[generated.publicKey,generated.privateKey]);
    const row=(await q('SELECT public_key,private_key FROM push_vapid WHERE singleton=true')).rows[0];
    return row?{publicKey:row.public_key,privateKey:row.private_key,subject}:null;
  })().catch(()=>{keyPromise=null;return null;}));
  const recent=new Map();let active=0;
  async function subscribe(user,body){
    const sub=validSubscription(body);if(!sub)return false;
    if(!await keys())return false;
    const token=sha(user.tok);
    // A subscription belongs to an authenticated session and is removed by
    // the sessions foreign key on logout or account deletion.
    const result=await q(`INSERT INTO push_subscriptions(endpoint,session_hash,user_id,p256dh,auth)
      SELECT $1,$2,$3,$4,$5
      WHERE (SELECT count(*) FROM push_subscriptions WHERE user_id=$3 AND endpoint<>$1)<10
      ON CONFLICT(endpoint) DO UPDATE SET session_hash=EXCLUDED.session_hash,user_id=EXCLUDED.user_id,p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth,updated_at=now()
      RETURNING endpoint`,[sub.endpoint,token,user.id,sub.keys.p256dh,sub.keys.auth]);
    return result.rows.length>0;
  }
  async function unsubscribe(user,endpoint){
    if(typeof endpoint==='string'&&endpoint.length<=MAX_ENDPOINT)await q('DELETE FROM push_subscriptions WHERE endpoint=$1 AND session_hash=$2',[endpoint,sha(user.tok)]);
  }
  async function send(uid,kind,room){
    if(!subject||!['friend','club','session','room'].includes(kind)||active>=12)return 0;
    const now=Date.now(),key=uid+':'+kind;
    if(now-(recent.get(key)||0)<30000)return 0;
    if(recent.size>1000)for(const [k,at] of recent)if(now-at>60000)recent.delete(k);
    if(recent.size>1000)return 0;
    recent.set(key,now);active++;
    try{
      const rows=(await q(`SELECT p.endpoint,p.p256dh,p.auth FROM push_subscriptions p
        JOIN sessions s ON s.token_hash=p.session_hash AND s.user_id=p.user_id
        WHERE p.user_id=$1 AND s.expires_at>now() LIMIT 10`,[uid])).rows;
      if(!rows.length)return 0;
      const vapidDetails=await keys();if(!vapidDetails)return 0;
      const payload=JSON.stringify({kind,...(kind==='room'&&/^[a-z0-9_-]{1,30}$/.test(room||'')?{room}: {})});
      let count=0;
      for(const row of rows){
        const sub=validSubscription({endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth}});if(!sub)continue;
        try{await deliver(sub,payload,{vapidDetails,TTL:300,timeout:5000,urgency:'normal'});count++;}
        catch(e){if([404,410].includes(e.statusCode))await q('DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2',[row.endpoint,uid]);else report('push_error');}
      }
      return count;
    }catch(_){report('push_error');return 0;}finally{active--;}
  }
  return {keys,subscribe,unsubscribe,send};
}
module.exports={createPush,validSubscription};
