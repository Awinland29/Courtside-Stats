import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze,decodeLocal,scanFile,scanTab,newSuggestions} from '../public/film-vision.mjs';
import {projection} from '../public/film-stats.mjs';
const clip={at:12,count:10,canvas:{}};
const event={period:2,clock:'4:38',side:'us',kind:'three',frame:6,player:'7',other:'9',note:'Catch and shoot'};
const reply=JSON.stringify({plays:[event]});
test('local model accepts only the current frames and jersey context, then populates the draft',async()=>{
 const model={infer:async(c,prompt)=>{
  assert.equal(c,clip.canvas);
  assert.ok(prompt.includes('navy')&&prompt.includes('7 9')&&!prompt.includes('live log'));
  return '```json\n'+reply+'\n```';
 }};
 const plays=await analyze(model,clip,{nums:['7','9','live log'],color:'navy'});
 assert.equal(plays[0].at,14.5);
 const r=projection(plays);
 assert.equal(r.us.pts,3);assert.equal(r.us.ast,1);
 for(const text of ['no JSON','{}',reply.replace('"frame":6','"frame":11'),reply.slice(0,-4)]){
  const rejected=decodeLocal(text,clip);
  assert.equal(rejected[0].kind,'check');assert.equal(projection(rejected).us.pts,0);
 }
});
test('rescan never doubles a manually reviewed basket or silently changes a disputed assist',()=>{
 const [p]=decodeLocal(reply,clip);
 const prior={...p,origin:'film',a:''};
 const seen=[prior];
 assert.deepEqual(newSuggestions(seen,[{...p,a:'',at:16}]),[]);
 const conflict=newSuggestions(seen,[p,{...p,n:'3',at:15,left:null}]);
 assert.equal(conflict.length,2);assert.ok(conflict.every(x=>x.kind==='check'));
 assert.equal(projection(seen).us.pts,3);assert.equal(prior.a,'');
 assert.equal(newSuggestions(seen,[{...p,at:51,left:240}]).length,1);
});
const mockCanvas=()=>({getContext:()=>({drawImage(){},fillText(){}}),toBlob:cb=>cb({size:900})});
test('test run uses 18 seconds from playhead and both passes stop at the boundary',async()=>{
 class Video extends EventTarget{
  duration=200;videoWidth=1440;videoHeight=960;readyState=4;
  set src(_){queueMicrotask(()=>this.dispatchEvent(new Event('loadeddata')));}
  set currentTime(t){assert.ok(t<78);this.t=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')));}
  get currentTime(){return this.t||0;}
  load(){} removeAttribute(){}
 }
 globalThis.document={createElement:tag=>tag==='video'?new Video():mockCanvas()};
 try{
  const frames=[];
  await scanFile('blob:test',60,new AbortController().signal,async(c,next,limit)=>frames.push([c.at,c.second.at,c.count,next,limit]),null,true,78);
  assert.deepEqual(frames,[[60,60.25,12,66,78],[66,66.25,12,72,78],[72,72.25,12,78,78]]);
 }finally{delete globalThis.document;}
});
test('slow tab inference drains more than five queued clips including a short final clip after share ends',async t=>{
 let tick,ms=0,resume;
 t.mock.method(globalThis,'setInterval',f=>{tick=f;return 42;});
 t.mock.method(globalThis,'clearInterval',()=>{});
 t.mock.method(performance,'now',()=>ms);
 globalThis.document={createElement:mockCanvas};
 globalThis.createImageBitmap=async()=>({close(){}});
 try{
  const video={srcObject:{active:true},videoWidth:1280,videoHeight:720,readyState:4};
  const scans=[];
  const finish=scanTab(video,null,0,new AbortController().signal,async(c,next)=>{
   scans.push(next);if(scans.length===1)await new Promise(r=>resume=r);
  });
  for(let i=1;i<99;i++){ms+=500;tick();}
  video.srcObject.active=false;tick();resume();await finish;
  assert.deepEqual(scans,[6,12,18,24,30,36,42,48,49.5]);
  assert.equal(video.onfilmfinish,null);
 }finally{delete globalThis.document;delete globalThis.createImageBitmap;}
});
