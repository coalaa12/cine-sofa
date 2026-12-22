const pino=require('pino');
const logger=pino({base:null,level:process.env.NODE_ENV==='test'?'silent':'info'});
// External reporting requires the owner's own project DSN. Disabled by default.
let sentry=null;
if(process.env.SENTRY_DSN){
  try{
    const sdk=require('@sentry/node');
    sdk.init({dsn:process.env.SENTRY_DSN,defaultIntegrations:false,sendDefaultPii:false,tracesSampleRate:0,enableLogs:false,
      beforeSend(event){return {event_id:event.event_id,timestamp:event.timestamp,level:event.level,message:event.message,tags:{route:event.tags?.route,method:event.tags?.method,code:event.tags?.code},platform:'node',environment:'production'};}});
    sentry=sdk;
  }catch(_){logger.warn({event:'sentry_unavailable'});}
}
function report(code,details={}){
  // Never report raw errors, URLs, headers, stack traces or request bodies.
  const safe=['api_error','database_unavailable','client_error','push_error'].includes(code)?code:'internal_error';
  const route=typeof details.route==='string'&&/^\/[a-z0-9_/:.-]{1,100}$/i.test(details.route)?details.route:'unknown';
  const method=['GET','POST','PUT','PATCH','DELETE'].includes(details.method)?details.method:'unknown';
  const errCode=typeof details.code==='string'&&/^[A-Z0-9_]{1,24}$/.test(details.code)?details.code:'unknown';
  const tags={route,method,code:errCode};
  logger.error({event:safe,...tags});
  if(sentry)sentry.captureMessage(safe,{level:'error',tags});
}
function quality(){
  const caps={LCP:120000,INP:60000,CLS:100,TTFB:120000,JS_ERROR:1};
  const data=Object.fromEntries(Object.keys(caps).map(k=>[k,[]]));
  let totalErrors=0, started=Date.now(), serverErrors=0,lastClient=0,bucketAt=Date.now(),bucketCount=0;
  return {
    ingest(m,v){
      if(typeof m!=='string'||!Object.hasOwn(caps,m)||typeof v!=='number'||!Number.isFinite(v)||v<0||v>caps[m]||(m==='JS_ERROR'&&v!==1))return false;
      if(Date.now()-bucketAt>60000){bucketAt=Date.now();bucketCount=0;}if(++bucketCount>3000)return false;
      if(m==='JS_ERROR'){totalErrors++;if(Date.now()-lastClient>60000){lastClient=Date.now();report('client_error');}return true;}
      const a=data[m];a.push(v);if(a.length>300)a.shift();return true;
    },
    apiError(details){serverErrors++;report('api_error',details);},
    summary(){
      const metrics={};for(const [k,a] of Object.entries(data)){if(k==='JS_ERROR')continue;const sorted=[...a].sort((a,b)=>a-b);metrics[k]={samples:a.length,p75:a.length?sorted[Math.ceil(a.length*.75)-1]:null};}
      return{metrics,client_errors:totalErrors,server_errors:serverErrors,since:new Date(started).toISOString(),sentry:!!sentry};
    }
  };
}
module.exports={logger,report,quality};
