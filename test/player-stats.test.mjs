import test from 'node:test';
import assert from 'node:assert/strict';
import {compute,projection} from '../public/film-stats.mjs';
import {columns,values,inspect,involved,comparison} from '../public/film-report.mjs';
import {reconcile} from '../public/film-vision.mjs';
const evt=(kind,n='',a='',side='us',left=400)=>({kind,n,a,side,left,q:1,note:'',at:10});
const three=evt('three','1','0');
const plays=[evt('lineup','0 1 2 3 4','','us',480),three,evt('orb','0'),evt('deflect','0'),evt('drb','4','','opp'),evt('drb','2'),evt('sub','0','5'),evt('orb','1'),evt('end','','','us',0)];
test('player totals, assisted basket and on-court opportunities follow substitutions',()=>{
 const r=compute(plays),p=r.players[0];
 assert.equal(r.clean,true);assert.equal(p.ast,1);assert.equal(p.deflect,1);
 assert.equal(involved(three,'0'),true);assert.equal(involved(plays[4],'4'),false);
 assert.deepEqual(values(p,r.us,'court').slice(0,4),['50.0%','0.0%','33.3%','100.0%']);
 assert.equal(values(r.players[1],r.us,'box')[13],'150.0%');
 assert.equal(comparison(r).find(t=>t[0]==='OREB%')[1],'66.7%');
 for(const k of Object.keys(columns))assert.equal(values(p,r.us,k).length,columns[k].length);
});
test('duplicate shot and off-roster credit flagged, consecutive free throws allowed',()=>{
 const flags=inspect([three,{...three},evt('stl','7'),evt('ft','1'),evt('ft','1')],[['A','0'],['B','1']]);
 assert.equal(flags.size,2);
});
test('second read disagreement keeps uncertain points out of player box',()=>{
 const rows=reconcile([three,evt('blk','2')],[{...three,n:'4',at:10.25},evt('to','2')]);
 assert.equal(projection(rows).us.pts,0);
 assert.equal(rows.length,3);
 assert.equal(projection(reconcile([three],[{...three,at:10.25}])).us.pts,3);
});

test('review list locates suspect clock reads, off-court credits and invalid exchanges',()=>{
 const lineup=evt('lineup','0 1 2 3 4','','us',480);
 const swapped={...evt('sub','1','5','us',410),at:11,origin:'ai'};
 const suspect={...three,at:15,origin:'ai'};
 const badTime={...evt('orb','4','','us',405),at:20,origin:'ai'};
 const invalid=evt('sub','1','6','us',300);
 const flags=inspect([lineup,swapped,suspect,badTime,invalid],[]);
 assert.equal(flags.size,3);
 assert.match(flags.get(suspect)[0],/off court/);
 assert.match(flags.get(badTime)[0],/clock/);
 assert.match(flags.get(invalid)[0],/Substitution/);
});
