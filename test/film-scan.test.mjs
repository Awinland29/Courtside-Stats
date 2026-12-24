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

function localVideo(t,duration){
 const canvases=[],times=[];
 class Video extends EventTarget{
  duration=duration;videoWidth=1920;videoHeight=1080;readyState=4;
  set src(_){queueMicrotask(()=>this.dispatchEvent(new Event('loadeddata')));}
  set currentTime(sec){this.time=sec;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')));}
  get currentTime(){return this.time||0;}
  load(){} removeAttribute(){}
 }
 const old=globalThis.document;
 globalThis.document={createElement:tag=>{
  if(tag==='video')return new Video();
  const canvas={getContext:()=>({drawImage:v=>times.push(v.currentTime),fillText(){}})};
  canvases.push(canvas);return canvas;
 }};
 t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document;});
 return {times,canvases};
}
test('a full minute uses 5 quick, 10 standard or 20 double reads without gaps in the timeline',async t=>{
 const {times,canvases}=localVideo(t,60);
 for(const [quick,twice,expected] of [[true,false,5],[false,false,10],[false,true,20]]){
  let cursor=0,reads=0;
  times.length=0;
  await scanFile('blob:game',0,new AbortController().signal,async(clip,next)=>{
   assert.equal(clip.at,cursor);cursor=next;
   assert.equal(clip.count,12);
   assert.equal(clip.step,quick?1:.5);
   assert.equal(!!clip.second,twice);
   reads+=clip.second?2:1;
  },null,twice,Infinity,quick);
  assert.equal(cursor,60);assert.equal(reads,expected);
  assert.ok(canvases.every(c=>c.width===0));
  assert.deepEqual([...new Set(times)],Array.from({length:expected*12},(_,i)=>60*i/(expected*12)));
 }
});
test('quick draft maps the local and browser model frames to the right time including a short last window',async t=>{
 localVideo(t,19.2);
 const signal=new AbortController().signal;
 const results=[];
 await scanFile('blob:trimmed',6,signal,async c=>{
  const prompt=p=>{assert.ok(p.includes('1 frame per second'));return JSON.stringify({plays:[{...event,frame:c.count}]});};
  const local={infer:async(_,p)=>prompt(p)};
  const native={clone:async()=>({destroy(){},prompt:async m=>prompt(m[0].content[0].value)})};
  const times=[];
  for(const model of [local,native]){
   const [p]=await analyze(model,c,{color:'dark',nums:['7']},signal);
   times.push(p.at);
  }
  results.push(times);
 },null,false,Infinity,true);
 assert.deepEqual(results,[[17,17],[19,19]]);
});
test('prefetch overlaps analysis, keeps only one window ahead and drops unprocessed frames on pause',async t=>{
 const {times,canvases}=localVideo(t,180);
 const controller=new AbortController();
 const completed=[];
 await assert.rejects(scanFile('blob:game',0,controller.signal,async(c,next)=>{
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(times.at(-1),next+5.5);
  assert.equal(canvases.filter(c=>c.width).length,2);
  if(next===12){controller.abort();return;}
  completed.push(next);
 }),{name:'AbortError'});
 assert.deepEqual(completed,[6]);
 assert.ok(canvases.every(c=>c.width===0));
});
test('failure while preparing the next clip does not discard the last successful result',async t=>{
 const {canvases}=localVideo(t,60);
 const create=globalThis.document.createElement;
 globalThis.document.createElement=tag=>{
  if(tag==='canvas'&&canvases.length===1)throw Error('Out of memory');
  return create(tag);
 };
 const completed=[];
 await assert.rejects(scanFile('blob:game',0,new AbortController().signal,async(c,next)=>completed.push(next)),/Out of memory/);
 assert.deepEqual(completed,[6]);
 assert.ok(canvases.every(c=>c.width===0));
});

import {autoPace,paceText} from '../public/film-pace.mjs';
test('Auto uses real clip times to change sampling without skipping or repeating video',async t=>{
 const {times}=localVideo(t,3600.4);
 const runner=autoPace();
 const steps=new Set();
 let cursor=0,measurement,calls=0;
 await scanFile('blob:game',0,new AbortController().signal,async(clip,next,total)=>{
  assert.equal(clip.at,cursor);
  assert.ok(clip.count>=1&&clip.count<=24);
  assert.equal(next,Math.min(total,cursor+clip.count*clip.step));
  assert.ok(clip.canvas.width*clip.canvas.height<=1664*1012);
  steps.add(clip.columns+'x'+clip.step);
  calls++;
  const delay=calls<18?10000:1800;
  measurement=runner.record(delay,next,total,clip);
  cursor=next;
 },null,false,Infinity,false,runner);
 assert.equal(cursor,3600.4);
 assert.ok(steps.has('4x1')&&steps.has('5x1')&&steps.has('4x0.5'));
 assert.ok(times.every(t=>t>=0&&t<3600.4));
 assert.equal(measurement.remaining,0);
 assert.match(paceText(measurement,true),/Scan time/);
});
test('Auto reports a slow device honestly and carries active time across pauses',()=>{
 const speed=autoPace();
 const clip={columns:4,step:1};
 const first=speed.record(18000,15,3600,clip);
 assert.match(paceText(first,false),/Measuring/);
 speed.record(18000,30,3600,clip);
 const third=speed.record(18000,45,3600,clip);
 assert.equal(third.over,true);
 assert.match(paceText(third,false),/over 30 min/);
 const reloaded=autoPace(third);
 assert.equal(reloaded.layout().frames,24);
 assert.equal(reloaded.record(17000,69,3600,clip).elapsed,71000);
});
