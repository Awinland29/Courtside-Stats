import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const start=html.indexOf('function eventRows(');
const script=html.slice(start,html.indexOf('\n}',html.indexOf('function exportEvents()',start))+2)
 +'\n'+html.slice(html.indexOf('function renderPlayLog()'),html.indexOf('// Attach after all existing UI listeners'));
test('combine coaching tags for display and CSV only, preserve original action indices',()=>{
 const events=[{id:100,team:'Our Team',points:2,type:'2PT Made'},{id:300,team:'Opponent',type:'Opponent 3PT Made',points:3},{id:'sup',ts:260,team:'Opponent',type:'Opponent Charge Taken',source:'coach-support'}];
 const tag={id:'tag',ts:200,type:'Charge Taken'};
 const original=JSON.stringify(events);
 const elements={tapLogSearch:{value:''},tapLogRows:{},ourName:{value:'Home'},oppName:{value:'Away'}};
 let exported;
 const ctx={events,activeGameId:'game',window:{CourtsideCollabReview:{role:()=>'box',getCoachRows:id=>id==='game'?[tag,tag]:[]}},
  $:id=>elements[id],esc:s=>String(s??''),statDisplayName:s=>s,csv:rows=>rows,download:(_,rows)=>{exported=rows;}};
 vm.runInNewContext(script,ctx);
 const view=query=>{elements.tapLogSearch.value=query;ctx.renderPlayLog();return elements.tapLogRows.innerHTML;};
 const rows=view('').split('<tr>').slice(1);
 assert.equal(rows.length,4);
 assert.match(rows[0],/2–3.*data-tap-edit="1"/);
 assert.match(rows[1],/Opponent Charge Taken.*data-tap-delete="2"/);
 assert.match(rows[2],/2–0.*Partner tag.*data-owner-delete-coach="tag"/);
 assert.doesNotMatch(rows[2],/data-tap-edit|data-tap-delete/);
 assert.match(rows[3],/data-tap-delete="0"/);
 assert.equal(view('Charge').match(/<tr>/g).length,2);
 assert.equal(view('2-0').match(/<tr>/g).length,3);
 assert.match(view('partner tag'),/Charge Taken/);
 ctx.exportEvents();
 assert.equal(exported.length,5);
 assert.equal(exported[2][7],'Charge Taken');
 assert.equal(exported[2].at(-1),'2–0');
 assert.equal(JSON.stringify(events),original);
 ctx.activeGameId='other';
 assert.doesNotMatch(view(''),/Partner tag/);
 ctx.window={};
 assert.equal(view('').match(/<tr>/g).length,3);
});
