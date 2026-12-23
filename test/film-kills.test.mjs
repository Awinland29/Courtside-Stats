import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compute,projection,killReport} from '../public/film-stats.mjs';
import {columns,comparison,values} from '../public/film-report.mjs';
import {readPlays} from '../public/film-vision.mjs';
const play=(kind,side,left,q=1)=>({kind,side,left,q,n:'',a:'',at:null,origin:'film',note:''});
const ours=(k,s,q)=>play(k,'us',s,q);
const theirs=(k,s,q)=>play(k,'opp',s,q);
const stops=Array.from({length:9},(_,i)=>theirs('to',400-i*10));
test('every three opposing empty possessions is a kill, with no overlapping triples',()=>{
 for(let i=0;i<=9;i++){
  const r=killReport(stops.slice(0,i));
  assert.equal(r.totals.us,Math.floor(i/3));assert.equal(r.streak.us.length,i%3);
  assert.equal(r.totals.opp,0);
 }
});
test('our points, turnovers, offensive rebounds and missed shots never clear our defensive run',()=>{
 const rows=[ours('drb',420),ours('two',400),theirs('to',340),ours('threeMiss',330),ours('orb',329),ours('ft',310),ours('to',280),ours('stl',240)];
 const r=killReport(rows.reverse());
 assert.deepEqual(r.totals,{us:1,opp:0});
 assert.deepEqual(r.awards[0].stops.map(e=>e.left),[420,340,240]);
 assert.equal(r.streak.opp.length,1);
});
test('both teams can earn kills during the same scoreless stretch',()=>{
 const rows=stops.slice(0,3).flatMap(e=>[e,ours('to',e.left-5)]);
 assert.deepEqual(compute(rows).kills.totals,{us:1,opp:1});
 const r=projection(rows);
 assert.equal(values(r.us,r.us,'coach')[columns.coach.indexOf('Kills')],1);
 assert.deepEqual(comparison(r).find(row=>row[0]==='Kills'),['Kills',1,1]);
});
test('the third stop gets the kill across quarters, halftime and overtime',()=>{
 for(const q of [1,2,4]){
  const rows=[ours('drb',35,q),theirs('to',5,q),ours('end',0,q),ours('stl',221,q+1)];
  assert.equal(compute(rows).us.kill,1);
  for(const p of [q,q+1])assert.equal(projection(rows.filter(e=>e.q===p),rows,e=>e.q===p).us.kill,+(p===q+1));
 }
});
test('any opposing point clears the streak and a split trip never earns a stop',()=>{
 for(const make of ['ft','two','three']){
  const r=killReport([stops[0],stops[1],theirs(make,320),theirs('ftMiss',320),ours('drb',319),ours('drb',300),ours('drb',280)]);
  assert.equal(r.totals.us,0);assert.equal(r.streak.us.length,2);
 }
 const r=killReport([stops[0],stops[1],theirs('ftMiss',315),theirs('ftMiss',315),ours('drb',314)]);
 assert.equal(r.totals.us,1);
});
test('a steal or charge plus turnover is one stop, misses and offensive boards alone are not stops',()=>{
 const rows=[ours('stl',440),theirs('to',439),theirs('to',400),ours('charge',400),theirs('twoMiss',350),ours('blk',350),theirs('orb',349),theirs('threeMiss',345)];
 assert.equal(killReport(rows).totals.us,0);
 assert.equal(killReport([...rows,ours('drb',344)]).totals.us,1);
 assert.equal(killReport([...rows,theirs('two',342)]).totals.us,0);
 assert.equal(killReport([...rows,ours('end',0)]).totals.us,0);
 assert.equal(killReport([...rows,theirs('threeMiss',1),ours('end',0)]).totals.us,1);
 assert.equal(killReport([...rows.slice(0,4),ours('end',0)]).totals.us,0);
});
test('manual stops cover other changes of possession, legacy tags never double the total, edits recalculate',()=>{
 const rows=[stops[0],stops[1],ours('stop',332),ours('kill',332)];
 assert.equal(compute(rows).us.kill,1);
 assert.equal(projection(rows).kills.tags.length,1);
 assert.equal(projection([...rows,theirs('ft',355)]).us.kill,0);
 assert.equal(projection(rows).us.kill,1);
 for(const kind of ['stop','kill'])assert.equal(readPlays({plays:[{kind,side:'us',period:1,clock:'3:40'}]},12)[0].kind,'check');
});

test('retired missed passes stay in old logs but never enter new AI results or stat columns',async()=>{
 const old=ours('pass',380);
 const input=[stops[0],stops[1],old,stops[2],{...ours('two',365),n:'1',a:'2'}];
 const r=projection(input);
 assert.equal(r.us.kill,1);assert.equal(r.us.ast,1);
 assert.ok(!columns.coach.some(name=>/pass/i.test(name)));
 assert.deepEqual(readPlays({plays:[{kind:'pass',side:'us',period:1,clock:'6:20'}]},0),[]);
 assert.equal(input[2].kind,'pass');
 await import('../public/team-season.js');
 const events=['Missed Open Pass','Kill','Charge Taken','On the Floor'].map((type,id)=>({type,id,team:'Our Team'}));
 const stats=globalThis.CourtsideTeamSeason.build([{events,date:'2026-12-15'}],()=>({}),()=>[]);
 const rows=stats.groups.flatMap(g=>g.rows);
 assert.ok(!JSON.stringify(rows).includes('Missed open passes'));
 assert.equal(rows.find(row=>row.label==='Kills').our.v,1);
 assert.equal(events.length,4);
});
