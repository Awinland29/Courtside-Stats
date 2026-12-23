import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localReport,trialResult} from '../public/film-local.mjs';
import {mount} from '../public/film-workspace.js';
const play=(kind,n,q,left,side='us',a='')=>({kind,n,q,left,side,a,origin:'ai',at:150,note:''});
const shot=play('three','8',1,324);
test('an independent sample checks the side, clock, shooter and source time without adding a play',()=>{
 const observed=[{...shot}];
 assert.equal(trialResult(observed,shot).correct,true);
 for(const change of [{n:'9'},{q:null},{left:null},{left:306},{q:2},{at:90},{side:'opp'},{kind:'two'}]){
  assert.equal(trialResult([{...shot,...change}],shot).correct,false);
 }
 assert.equal(trialResult([],shot).correct,false);
 assert.deepEqual(observed,[shot]);
});
test('full report checks period scores and rotation coverage, estimates draft minutes and holds BPM',()=>{
 const plays=[1,2,3,4].flatMap(q=>[play('lineup','1 2 3 4 5',q,480),play('two','2',q,300),play('three','',q,270,'opp'),play('end','',q,0)]);
 plays.push(play('sub','5',1,240,'us','6'));
 const draft={pending:plays,rows:[]};
 const stats=localReport(draft,[],{},{periods:[[2,3],[4,6],[6,9],[8,12]]});
 assert.equal(stats.canShowImpact,true);
 assert.equal(stats.projected.players.find(p=>p.id==='6').sec,240);
 assert.equal(stats.projected.players.reduce((sum,p)=>sum+p.sec,0),160*60);
 assert.equal(stats.detected,4);assert.equal(stats.box.us.pts,8);
 assert.ok(stats.projected.players.every(p=>p.bpm==null));
 assert.equal(stats.issues.length,0);
 const bad=localReport({pending:plays.slice(1),rows:[]},[],{},{periods:[[3,3]]});
 assert.equal(bad.canShowImpact,false);
 assert.ok(bad.issues.some(msg=>msg.includes('vs 3–3')));
 assert.equal(draft.rows.length,0);
});

test('full report scans a local file with a simulated image model, keeps unverified data local and resumes',async()=>{
 const elements=new Map(),stored=new Map();
 const fake=()=>({style:{},value:'',hidden:false,disabled:false,checked:false,replaceChildren(...opts){this.options=opts;},
  pause(){},load(){},removeAttribute(){},setAttribute(){},querySelector:()=>({}),scrollIntoView(){}});
 const root={querySelector(k){if(!elements.has(k))elements.set(k,fake());return elements.get(k);},querySelectorAll:()=>[]};
 const $=k=>root.querySelector('#fi-'+k);
 class Video extends EventTarget{
  duration=12;readyState=4;videoWidth=1280;videoHeight=720;
  set src(x){assert.ok(x.startsWith('blob:'));queueMicrotask(()=>this.dispatchEvent(new Event('loadeddata')));}
  set currentTime(t){this.t=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')));}
  get currentTime(){return this.t||0;}
  load(){} removeAttribute(){}
 }
 let calls=0,uploads=0;
 const globals={
  location:{hash:''},window:{addEventListener(){}},Option:class {constructor(label,value){this.value=value;}},
  localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},
  fetch:()=>{uploads++;throw Error('No network allowed');},
  document:{createElement:tag=>tag==='video'?new Video():{getContext:()=>({fillText(){},drawImage(){}})}},
  LanguageModel:{availability:async()=>'available',create:async()=>({destroy(){},clone:async()=>({destroy(){},prompt:async messages=>{
   calls++;assert.equal(messages[0].content[1].type,'image');
   if(calls===2){$('pause').onclick();return '{"plays":[]}';}
   return JSON.stringify({plays:[{period:1,kind:calls===1?'three':'drb',side:'us',player:'8',frame:5,clock:calls===1?'7:40':'7:34'}]});
  }})})}
 };
 const old=Object.fromEntries(Object.keys(globals).map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,globals);
 try{
  $('mode').value='vision';$('category').value='box';$('include').value='draft';$('video').duration=12;
  const app=mount(root,null,()=>[{id:'g',opponent:'Visitor',roster:[['Example','8','G']]}]);
  await app.open();await new Promise(resolve=>setImmediate(resolve));
  const file=new Blob(['test'],{type:'video/mp4'});$('input').files=[file];$('input').onchange();
  $('local-color').value='dark';$('local-color').onchange();
  assert.equal($('generate').disabled,false);
  await $('generate').onclick();
  assert.equal($('generate').textContent,'Resume full report');
  await $('generate').onclick();
  assert.match($('summary').textContent,/File scanned.*2 timed AI player plays/);
  assert.ok($('stats').innerHTML.includes('Example</td><td>3</td><td>1'));
  assert.equal($('score').textContent,'');
  assert.equal(uploads,0);assert.equal(calls,3);
  const saved=JSON.parse([...stored.values()][0]);
  assert.equal(saved.draft.pending.length,2);assert.equal(saved.draft.rows.length,0);
  assert.equal(saved.checkpoint.report.done,true);
  assert.ok(!JSON.stringify(saved).includes('blob:'));
  $('close').onclick();
 }finally{Object.assign(globalThis,old);}
});
