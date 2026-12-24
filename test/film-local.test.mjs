import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localReport,removePendingSample} from '../public/film-local.mjs';
import {mount} from '../public/film-workspace.js';
const play=(kind,n,q,left,side='us',a='')=>({kind,n,q,left,side,a,origin:'ai',at:150,note:''});
test('retire only the old pending broadcast example, never confirmed, edited or AI plays',()=>{
 const shot=play('three','8',1,324);
 const sample={...shot,origin:'film',note:'Film sample · Example'};
 const edited={...sample,n:'2',a:'4'};
 const manual={...sample,note:''};
 const draft={pending:[sample,shot,manual],rows:[sample,edited]};
 assert.equal(removePendingSample(draft),true);
 assert.deepEqual(draft.pending,[shot,manual]);
 assert.deepEqual(draft.rows,[sample,edited]);
 assert.equal(removePendingSample(draft),false);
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
 let duration=12;
 class Video extends EventTarget{
  duration=duration;readyState=4;videoWidth=1280;videoHeight=720;
  set src(x){assert.ok(x.startsWith('blob:'));queueMicrotask(()=>this.dispatchEvent(new Event('loadeddata')));}
  set currentTime(t){this.t=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')));}
  get currentTime(){return this.t||0;}
  load(){} removeAttribute(){}
 }
 let calls=0,uploads=0;
 let agree=false;
 const globals={
  confirm:()=>agree,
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
  const savedKey='hh-film-v1:'+JSON.stringify([null,'g']);
  stored.set(savedKey,JSON.stringify({dirty:false,rev:0,
   checkpoint:{id:'original-recording',next:720,sampled:true},
   draft:{rows:[],pending:[{...play('three','8',1,324),origin:'film',note:'Film sample · Example'}],color:'dark'}}));
  await $('game').onchange();
  const migrated=JSON.parse(stored.get(savedKey));
  assert.equal(migrated.draft.pending.length,0);
  assert.equal(migrated.checkpoint.next,720);
  assert.equal(migrated.dirty,false);
  const file=new Blob(['test'],{type:'video/mp4'});$('input').files=[file];$('input').onchange();
  $('local-color').value='dark';$('local-color').onchange();
  assert.equal($('generate').disabled,false);
  assert.equal($('speed').value,'auto');
  assert.match($('plan').textContent,/Targets 30 min/);
  $('speed').value='single';$('speed').onchange();
  assert.equal($('speed').value,'single');
  assert.match($('plan').textContent,/2 AI reads/);
  await $('generate').onclick();
  assert.equal($('generate').textContent,'Resume full report');
  assert.equal(JSON.parse(stored.get(savedKey)).checkpoint.next,6);
  $('speed').value='quick';$('speed').onchange();
  assert.match($('plan').textContent,/Resume at 0:06/);
  assert.equal($('generate').textContent,'Resume full report');
  await $('generate').onclick();
  assert.match($('summary').textContent,/File scanned.*2 timed AI player plays/);
  assert.ok($('stats').innerHTML.includes('Example</td><td>3</td><td>1'));
  assert.equal($('score').textContent,'');
  assert.equal(uploads,0);assert.equal(calls,3);
  const saved=JSON.parse([...stored.values()][0]);
  assert.equal(saved.draft.pending.length,2);assert.equal(saved.draft.rows.length,0);
  assert.equal(saved.checkpoint.report.done,true);
  assert.deepEqual(saved.draft.pending.map(e=>e.at),[2,10]);
  assert.equal(saved.checkpoint.report.mixed,true);
  assert.match($('summary').textContent,/Mixed speeds/);
  assert.ok(!JSON.stringify(saved).includes('blob:'));
  // Simulate reopening a previous-version two-pass scan partway through a game.
  $('close').onclick();
  duration=$('video').duration=144;
  const id=file.size+'-'+file.lastModified+'|vision|double|dark';
  stored.set(savedKey,JSON.stringify({dirty:true,rev:0,
   checkpoint:{id,next:60,done:false,report:{id,next:60,duration,done:false}},
   draft:{rows:[],pending:[],color:'dark'}}));
  await $('game').onchange();
  $('input').files=[file];$('input').onchange();
  assert.match($('plan').textContent,/Resume at 1:00/);
  assert.equal($('speed').value,'single');
  $('speed').value='quick';$('speed').onchange();
  const feedback=[];
  globalThis.LanguageModel.create=async()=>({destroy(){},clone:async()=>({destroy(){},prompt:async()=>{
   feedback.push([$('ready').textContent,$('issues').textContent]);
   return '{"plays":[]}';
  }})});
  await $('generate').onclick();
  assert.equal(feedback.length,7);
  assert.match(feedback[2][0],/min left/);
  assert.match(feedback[3][1],/No timed player credits/);
  assert.equal(JSON.parse(stored.get(savedKey)).checkpoint.report.done,true);
  assert.equal(uploads,0);
  $('close').onclick();
  // Protect all confirmed events and manual pending work, even after reload.
  const before=JSON.parse(stored.get(savedKey));
  const manual={...play('floor','8',1,328),origin:'film'};
  const confirmed=play('three','8',1,324);
  before.draft.rows=[confirmed];
  before.draft.pending=[play('two','7',1,345),{...play('check','',1,150),origin:'scoreboard'},manual];
  stored.set(savedKey,JSON.stringify(before));
  stored.set('unrelated-game','untouched');
  await $('game').onchange();
  assert.equal($('reset').hidden,false);
  assert.equal($('review-actions').hidden,false);
  $('flagged').onclick();
  assert.equal($('filter').value,'issues');
  assert.match($('list').innerHTML,/against roster/);
  assert.ok(!$('list').innerHTML.includes('Floor touch'));
  $('reset').onclick();
  assert.deepEqual(JSON.parse(stored.get(savedKey)),before);
  agree=true;
  const writer=globalThis.localStorage.setItem;
  globalThis.localStorage.setItem=()=>{throw Error('quota');};
  $('reset').onclick();
  assert.deepEqual(JSON.parse(stored.get(savedKey)),before);
  assert.match($('warning').textContent,/left unchanged/);
  globalThis.localStorage.setItem=writer;
  $('reset').onclick();
  const after=JSON.parse(stored.get(savedKey));
  assert.deepEqual(after.draft.rows,[confirmed]);
  assert.deepEqual(after.draft.pending,[manual]);
  assert.equal(after.checkpoint.next,undefined);
  assert.equal(after.checkpoint.report,undefined);
  await $('game').onchange();
  assert.equal($('undo-reset').hidden,false);
  $('undo-reset').onclick();
  assert.deepEqual(JSON.parse(stored.get(savedKey)),before);
  $('input').files=[file];$('input').onchange();
  $('reset').onclick();
  assert.equal($('speed').value,'auto');
  assert.equal($('generate').textContent,'Generate full report');
  assert.equal($('video').currentTime,0);
  await $('generate').onclick();
  const rescanned=JSON.parse(stored.get(savedKey));
  assert.equal(rescanned.checkpoint.report.pace,'auto');
  assert.equal(rescanned.checkpoint.next,144);
  assert.equal(rescanned.checkpoint.undo,undefined);
  assert.match($('pace').textContent,/Scan time/);
  assert.deepEqual(rescanned.draft.rows,[confirmed]);
  assert.deepEqual(rescanned.draft.pending,[manual]);
  assert.equal(stored.get('unrelated-game'),'untouched');
  assert.equal(uploads,0);
  $('close').onclick();
 }finally{Object.assign(globalThis,old);}
});

import {screenFilm,inactiveCredit} from '../public/film-local.mjs';
test('game DNP blocks both sides of our substitutions, starters and assists but not opponents or #00',()=>{
 const excluded=[play('two','0',1,405),play('drb','0',1,392),play('two','4',1,394,'us','0'),
 play('sub','0',1,335,'us','4'),play('sub','4',1,332,'us','0'),play('lineup','0 1 2 3 4',1,480)];
 const keep=[play('two','00',1,412),play('three','0',1,376,'opp')];
 const draft={dnp:['0'],rows:excluded.slice(0,1),pending:[...excluded.slice(1),...keep]};
 const screen=screenFilm(draft,[]);
 assert.equal(screen.blocked.size,6);
 assert.deepEqual(screen.rows,[]);assert.deepEqual(screen.accepted,keep);
 const r=localReport(draft,[],{},null,screen);
 assert.equal(r.box.us.pts,2);assert.equal(r.box.opp.pts,3);
 assert.equal(r.box.us.ast,0);assert.equal(r.box.us.drb,0);
 assert.equal(r.canShowImpact,false);assert.ok(!r.projected.players.some(e=>e.id==='0'));
 assert.match(inactiveCredit(excluded[4],draft.dnp),/DNP/);
 assert.equal(inactiveCredit(excluded[4],[]),'');
 assert.equal(draft.rows.length,1);assert.equal(draft.pending.length,7);
});
test('two impossibly early buzzers hold AI totals and leave confirmed evidence intact',()=>{
 const confirmed=play('two','4',1,424);
 const draft={fullGame:true,rows:[confirmed],pending:[play('end','',1,0),play('end','',2,0),play('three','1',1,390)]};
 const screen=screenFilm(draft,[]);
 assert.equal(screen.hold,true);
 assert.equal(screen.earlyEnds,2);
 const report=localReport(draft,[],{},null,screen);
 assert.equal(report.box.us.pts,2);
 assert.equal(report.projected.periods.filter(p=>p.complete).length,0);
 assert.equal(screenFilm({...draft,fullGame:false},[]).earlyEnds,0);
});
test('a large majority of suspect AI reads is held without deleting or reallocating credits',()=>{
 const pending=Array.from({length:118},(_,i)=>play('drb',i<82?'0':'4',1,480-i));
 const draft={dnp:['0'],pending,rows:[]};
 const screen=screenFilm(draft,[]);
 assert.equal(screen.bad,82);assert.equal(screen.hold,true);assert.equal(screen.accepted.length,0);
 assert.equal(localReport(draft,[],{},null,screen).box.us.drb,0);
 assert.equal(pending.length,118);
});
