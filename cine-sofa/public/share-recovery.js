/* Small recovery policy shared with automated tests. */
(function(root){
 'use strict';
 const delays=[2000,5000];
 function next(attempt,healthyMs=0,online=true,visible=true){
  const count=healthyMs>=30000?0:Math.max(0,Math.trunc(Number(attempt)||0));
  if(!online||!visible)return {kind:'wait',attempt:count};
  if(count>=delays.length)return {kind:'manual',attempt:count};
  return {kind:'retry',attempt:count+1,delay:delays[count]};
 }
 const api={next,maxAttempts:delays.length};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.CineShareRecovery=api;
})(typeof globalThis==='object'?globalThis:this);
