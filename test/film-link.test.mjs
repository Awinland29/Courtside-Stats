import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as stats from '../public/film-stats.mjs';
import * as tables from '../public/film-report.mjs';

const src=readFileSync(new URL('../public/film-review.js',import.meta.url),'utf8');
const settle=()=>new Promise(r=>setImmediate(r));
function setup(games){
 const elements={},calls=[],navButtons=[],views=[];
 const node=()=>{
  const cls=new Set();
  return {dataset:{},value:'',hidden:false,children:[],classList:{toggle:(v,on)=>on?cls.add(v):cls.delete(v),contains:v=>cls.has(v),remove:v=>cls.delete(v)},
   setAttribute(){},focus(){},removeAttribute(){},append(...children){this.children.push(...children);},prepend(...children){this.children.unshift(...children);},
   after(){},querySelector:k=>elements[k],replaceChildren(...children){this.children=children;},addEventListener(){},
   createTHead:node,createTBody:node,insertRow:node};
 };
 for(const m of src.matchAll(/id="(fr-[^"]+)"/g))elements['#'+m[1]]=node();
 const nav=node(),main=node(),season=node();
 nav.insertBefore=b=>navButtons.push(b);
 main.append=v=>views.push(v);
 const document={body:node(),createElement:node,getElementById:()=>season,
  querySelector:k=>({nav,main})[k],querySelectorAll:k=>k==='nav button'?navButtons:k==='main .view'?views:[]};
 const api={role:()=>'box',filmScope:()=>'room',filmGames:async()=>({games:structuredClone(games)}),
  save:async b=>{
   calls.push(b);
   const game=games.find(g=>g.id===b.gameId);
   if(b.action==='pairFilm'){for(const g of games)g.reviewConnected=!!b.code;return;}
   game.url=b.url;game.reviewJob={status:'queued',rows:[],revision:0,id:'test'};
  }};
 const window={CourtsideCollabReview:api,addEventListener(){},scrollTo(){}};
 const run=new Function('document','window','location','activeGameId','setInterval','Option','stats','tables','confirm',
  src.replace("import('./film-stats.mjs')","stats").replace("import('./film-report.mjs')","tables"));
 run(document,window,{hash:'#film-review'},'g1',()=>({}),function(text,value){this.text=text;this.value=value},stats,tables,()=>true);
 return {get:k=>elements['#fr-'+k],calls,api};
}
test('Film opens on the active game with a direct link form and no scanner',async()=>{
 assert.doesNotMatch(src,/Choose game video|Scan options|Hudl player draft|film-workspace.js|film-draft.js|Logged games/i);
 const {get,calls}=setup([{id:'g2',date:'2026-02-02',url:'https://app.hudl.com/watch/old'},{id:'g1',date:'2026-01-01',url:''}]);
 await settle();
 assert.equal(get('game').value,'g1');
 assert.equal(get('url').disabled,false);
 assert.equal(get('connect').hidden,false);
 const ev={preventDefault(){}};
 const submit=async url=>{get('url').value=url;get('url').oninput();get('attach').onsubmit(ev);await settle()};
 await submit('https://hudl.com.invalid/watch');
 assert.equal(calls.length,0);
 const url='https://app.hudl.com/watch/123';
 await submit(url);
 assert.deepEqual(calls[0],{gameId:'g1',action:'hudl',url,retry:false});
 assert.match(get('message').textContent,/Queued/);
 get('connect').onclick();get('code').value='1234-ABCD-1234-ABCD';get('pair').onsubmit(ev);
 await settle();
 assert.equal(get('connect').hidden,true);
 assert.match(get('message').textContent,/hourly/);
 get('game').value='g2';get('game').onchange();
 assert.equal(get('save').textContent,'Request review');
 await submit(get('url').value);
 assert.equal(calls[2].gameId,'g2');
});
test('Only selected games with results show a report. No stale table after switching.',async()=>{
 const rows=[{kind:'two',at:10,q:1,left:445,n:'7',a:'',side:'us',note:''}];
 const {get}=setup([{id:'g1',opponent:'Away',roster:[['Test Player',7]],url:'https://hudl.com/watch',reviewConnected:true,reviewJob:{status:'partial',rows}},{id:'g2',url:''}]);
 await settle();
 assert.equal(get('error').hidden,true);
 assert.equal(get('report').hidden,false);
 assert.equal(get('report').children[0].children[0].textContent,'Heritage Hall 2 · Away 0');
 function select(id){get('game').value=id;get('game').onchange();}
 select('g2');select('g1');select('g2');await settle();
 assert.equal(get('report').hidden,true);
 assert.equal(get('report').children.length,0);
 assert.equal(get('url').value,'');
});
