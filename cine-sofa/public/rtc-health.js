/* WebRTC telemetry stays on the device. No network addresses or credentials are returned. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CineRTC=api;
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const finite=n=>Number.isFinite(n)?n:null;
  function sample(report,sender,previous){
    const type=sender?'outbound-rtp':'inbound-rtp',field=sender?'bytesSent':'bytesReceived';
    const videos=[...report.values()].filter(x=>x.type===type&&(x.kind||x.mediaType)==='video'&&!x.isRemote).sort((a,b)=>(b[field]||0)-(a[field]||0));
    const video=videos[0],transport=video?.transportId&&report.get(video.transportId);
    const pair=(transport?.selectedCandidatePairId&&report.get(transport.selectedCandidatePairId))||[...report.values()].find(x=>x.type==='candidate-pair'&&x.selected===true)||[...report.values()].find(x=>x.type==='candidate-pair'&&x.nominated&&x.state==='succeeded');
    const remote=sender&&video?.remoteId?report.get(video.remoteId):null;
    const dt=previous&&video&&previous.id===video.id&&video.timestamp>previous.ts?(video.timestamp-previous.ts)/1000:0;
    const bytes=finite(video?.[field]),frames=finite(sender?video?.framesEncoded:video?.framesDecoded);
    const received=finite(video?.packetsReceived),lost=finite(video?.packetsLost);
    const deltaReceived=dt&&received!==null&&previous.received!==null?received-previous.received:null;
    const deltaLost=dt&&lost!==null&&previous.lost!==null?Math.max(0,lost-previous.lost):null;
    const loss=sender?finite(remote?.fractionLost):deltaReceived!==null&&deltaReceived>=0&&deltaLost!==null&&deltaReceived+deltaLost>0?deltaLost/(deltaReceived+deltaLost):null;
    const local=pair&&report.get(pair.localCandidateId),other=pair&&report.get(pair.remoteCandidateId);
    return {view:{fps:finite(video?.framesPerSecond)??(dt&&frames!==null&&previous.frames!==null&&frames>=previous.frames?Math.round((frames-previous.frames)/dt):null),
      width:finite(video?.frameWidth),height:finite(video?.frameHeight),
      kbps:dt&&bytes!==null&&previous.bytes!==null&&bytes>=previous.bytes?Math.round((bytes-previous.bytes)*8/dt/1000):null,
      rtt:finite(pair?.currentRoundTripTime)!==null?Math.round(pair.currentRoundTripTime*1000):finite(remote?.roundTripTime)!==null?Math.round(remote.roundTripTime*1000):null,
      loss:loss!==null?Math.max(0,Math.min(1,loss)):null,
      route:local&&other?(local.candidateType==='relay'||other.candidateType==='relay'?'turn':'direct'):null,
      available:finite(pair?.availableOutgoingBitrate)!==null?pair.availableOutgoingBitrate/1000:null,
      limitation:video?.qualityLimitationReason||null},
      next:video?{id:video.id,ts:video.timestamp,bytes,frames,received,lost}:null};
  }
  // Hysteresis avoids changing encoder settings every time the estimated bandwidth fluctuates.
  function adapt(previous,view,ceiling){
    const current=Math.min(ceiling,previous?.kbps||ceiling);
    const poor=(view.loss!==null&&view.loss>.05)||(view.rtt!==null&&view.rtt>450)||(view.available!==null&&view.available<current*1.15)||['bandwidth','cpu'].includes(view.limitation);
    const good=!poor&&view.available!==null&&view.available>current*1.8&&(view.rtt===null||view.rtt<250)&&(view.loss===null||view.loss<.02);
    let bad=poor?(previous?.bad||0)+1:0,ok=good?(previous?.ok||0)+1:0,kbps=current;
    if(bad>=2){kbps=Math.max(350,Math.round(current*.72/50)*50);bad=ok=0;}
    else if(ok>=4){kbps=Math.min(ceiling,Math.round(current*1.2/50)*50);bad=ok=0;}
    return {kbps,bad,ok};
  }
  return {sample,adapt};
});
