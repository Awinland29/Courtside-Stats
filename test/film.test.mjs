import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compute,ordered,validate,projection,parseClock,lengthOf} from '../public/film-stats.mjs';
import {readPlays,analyze,readiness,scanFile} from '../public/film-vision.mjs';
const ev=(kind,left,n='',a='',side='us',q=1)=>({q,kind,side,left,n,a,note:'',at:null,origin:'film'});
const open=q=>ev('lineup',lengthOf(q),'0 1 2 3 4','','us',q);
const end=q=>ev('end',0,'','','us',q);
const half=[open(1),ev('two',444,'0','2'),ev('ft',310,'1'),ev('sub',310,'1','5'),ev('ft',310,'5'),ev('three',222,'','','opp'),end(1),
 open(2),ev('three',200,'0','','us',2),ev('twoMiss',140,'2','','us',2),ev('orb',139,'2','','us',2),ev('to',90,'2','','us',2),end(2)];
const game=[...half,open(3),end(3),open(4),end(4)];
test('clock rules, five different jerseys, own assists, impossible swaps',()=>{
 assert.equal(parseClock('4:09',1),249);assert.equal(parseClock('8:01',1),null);assert.equal(parseClock('4:01',5),null);
 assert.equal(parseClock('1:60',4),null);assert.equal(parseClock('',4),null);
 assert.ok(validate(ev('lineup',480,'1 2 3 4 1')));
 assert.ok(validate(ev('sub',127,'1','1')));
 assert.ok(validate(ev('two',300,'1','1')));
 assert.equal(validate(open(1)),'');
 assert.equal(validate(ev('lineup',480,'0 00 1 2 3')),'');
});
test('stopped clock order, lineup, scoring, assist, 32-minute normalization and player time',()=>{
 const r=compute(game);
 assert.equal(r.issues.length,0);assert.equal(r.finished,true);
 assert.equal(r.us.pts,7);assert.equal(r.opp.pts,3);
 assert.equal(r.players.reduce((s,p)=>s+p.sec,0),9600);
 assert.equal(r.players.reduce((s,p)=>s+p.pm,0),20);
 assert.equal(r.players.find(p=>p.id==='5').sec,310);
 const start=r.players.find(p=>p.id==='1'),sub=r.players.find(p=>p.id==='5');
 assert.equal(start.pm,6);assert.equal(start.offPm,-2);assert.equal(sub.pm,-2);
 assert.equal(start.delta,-sub.delta);assert.equal(start.subOut,1);assert.equal(sub.subIn,1);
 assert.equal(r.players[2].ast,1);assert.equal(r.players[0].delta,undefined);
 assert.equal(r.players[0].per32,5);
 assert.ok(r.players.every(p=>Number.isFinite(p.bpm)));
 assert.equal(compute(game,{},1).players[0].bpm,undefined);
 assert.equal(compute(half).players[0].bpm,undefined);
 assert.deepEqual(ordered([end(1),...half.slice(0,6)]),half.slice(0,7));
});
test('OT adds four minutes, substitution at period boundary, partial or invalid coverage fails closed',()=>{
 const r=compute([...game,open(5),ev('sub',240,'1','5','us',5),end(5)]);
 assert.equal(r.time,2160);assert.equal(r.players.reduce((s,p)=>s+p.sec,0),10800);
 for(const wrong of [[ev('ft',0,'0')],[open(1),ev('sub',10,'9','4')],[open(1),ev('two',200,'7')],[open(1),open(2)]]){
  const bad=compute(wrong);
  assert.equal(bad.clean,false);assert.equal(bad.players[0].pm,undefined);
 }
 const partial=compute([open(1),ev('mark',450)]);
 assert.equal(partial.time,30);assert.equal(partial.players[0].sec,30);
});
test('AI uses a fresh session and only image, color and jersey inputs, keeping unknowns pending',async()=>{
 assert.equal(await readiness(),'unavailable');
 let closed=false;
 const model={clone:async()=>({prompt:async(messages,options)=>{
  assert.ok(options.responseConstraint);
  const [{content}]=messages;
  assert.ok(content[0].value.includes('white'));
  assert.ok(!content[0].value.includes('Secret live total'));
  assert.equal(content[1].type,'image');
  return JSON.stringify({plays:[{kind:'three',period:1,clock:'?',side:'us',frame:4,player:'0',other:'1'},
   {kind:'junk',period:9,side:'other',frame:1},{kind:'two',period:1,clock:'4:21',side:'opp',frame:8}]});
 },destroy(){closed=true;}})};
 const draft=await analyze(model,{at:6,count:12,canvas:{}},{color:'white',nums:['0','1','Secret live total']},new AbortController().signal);
 assert.equal(closed,true);assert.equal(draft[0].at,7.5);assert.equal(draft[0].left,null);
 assert.equal(draft[1].kind,'check');assert.equal(draft[2].left,261);
 const d=projection(draft);
 assert.deepEqual([d.us.pts,d.opp.pts,d.us.ast,d.unresolved],[3,2,1,1]);
 assert.ok(validate(draft[0]));assert.equal(validate(draft[2]),'');
 assert.throws(()=>readPlays({},0));assert.equal(readPlays({plays:[]},0).length,0);
});
test('full-file loop samples consecutive windows including last partial window, and can resume',async()=>{
 class Video extends EventTarget{
  duration=12.2;videoWidth=1440;videoHeight=960;readyState=4;
  set src(_){queueMicrotask(()=>this.dispatchEvent(new Event('loadeddata')));}
  set currentTime(t){this.t=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')));}
  get currentTime(){return this.t||0;}
  load(){} removeAttribute(){}
 }
 globalThis.document={createElement:tag=>tag==='video'?new Video():{getContext:()=>({drawImage(){},fillText(){}})}};
 try{
  for(const start of [0,6]){
   const frames=[];
   await scanFile('blob:example',start,new AbortController().signal,async(c,n)=>frames.push([c.at,c.count,n]));
   assert.deepEqual(frames,[[0,12,6],[6,12,12],[12,1,12.2]].slice(start/6));
  }
 }finally{delete globalThis.document;}
});

import {scoreTracker,readNumber,scoreboard} from '../public/film-score.mjs';
import {sameVideo,scoring} from '../public/film-checkpoints.mjs';
test('score updates need sustained reads and never manufacture player credits',()=>{
 const t=scoreTracker();
 const make=(us,opp=0)=>({q:2,left:261,us,opp});
 const sample=(us,n,at,opp)=>t.process(Array(n).fill(make(us,opp)),at);
 assert.deepEqual(sample(0,4,0),[]);
 assert.deepEqual(sample(8,2,2),[]);
 assert.deepEqual(sample(0,2,3),[]);
 assert.deepEqual(sample(3,2,4),[]);
 const resume=scoreTracker(t.state),plays=resume.process([make(3),make(3)],5);
 assert.equal(plays.length,1);assert.equal(plays[0].at,4);assert.equal(plays[0].kind,'check');assert.equal(plays[0].n,'');
 assert.equal(resume.process(Array(8).fill(make(3,9)),6)[0].side,'opp');
 assert.deepEqual(resume.process(Array(10).fill(make(1,null)),11),[]);
 assert.equal(resume.state.us.score,3);assert.equal(resume.state.opp.score,9);
 assert.ok(validate(plays[0]));
 assert.equal(projection(plays).us.pts,0);
});
test('read digit areas, reject flat pictures, correctly orient visitor vs home',()=>{
 const zero=['0011100','0111110','1110111','1100011','1100011','1100011','1110111','0111110','0011100'];
 const three=['0111110','1111111','0000111','0001110','0011110','0000111','0000111','1111111','0111110'];
 const pixels=lines=>lines.map(s=>s.split('').map(c=>c==='0'?114:240));
 assert.equal(readNumber(pixels(zero)),0);
 assert.equal(readNumber(pixels(three.map((s,i)=>s+'00'+zero[i]))),30);
 assert.equal(readNumber(pixels(Array(9).fill('00000'))),null);
 assert.deepEqual(scoreboard(x=>x,{left:3,right:6},'right'),{us:6,opp:3,q:null,left:null});
});
test('broadcast references match on the same video and compute independent quarter totals',()=>{
 assert.equal(sameVideo('https://app.hudl.com/watch?v=abc%3D','https://app.hudl.com/watch?v=abc=&team=1'),true);
 assert.equal(sameVideo('https://app.hudl.com/watch?v=abc','https://app.hudl.com/watch?v=def'),false);
 assert.equal(sameVideo('https://example.org/?v=abc','https://app.hudl.com/?v=abc'),false);
 assert.deepEqual(scoring([[11,10],[22,23],[29,25],[50,48]]),[[11,10],[11,13],[7,2],[21,23],[50,48]]);
});
