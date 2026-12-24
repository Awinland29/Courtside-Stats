import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

test('private film save is versioned, never part of live, audit or partner responses',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'film-test-'));
 const port=35000+(process.pid%10000);
 const child=spawn(process.execPath,[fileURLToPath(new URL('../server.js',import.meta.url))],{
  env:{NODE_ENV:'test',DATA_DIR:dir,PORT:String(port)}
 });
 try{
  let ready='';
  while(!ready.includes('server running on port '+port)){
   const [output]=await once(child.stdout,'data');
   ready+=output.toString();
  }
  const host='http://127.0.0.1:'+port;
  let base=host+'/api/rooms';
  async function call(path,key,body,method='GET',status=200){
   const r=await fetch(base+path,{headers:key?{Authorization:'Bearer '+key}:{},method,body:JSON.stringify(body)});
   const result=await r.json();assert.equal(r.status,status,result.error);return result;
  }
  const mock={id:'g1',opponent:'Away',date:'2026-01-01',events:[{type:'3PT Made',id:'live'}],score:{our:99},roster:[['Sample','0','SG']]};
  const {room,boxKey:owner,coachKey:coach}=await call('',null,{box:{season:[mock],events:mock.events}},'POST',201);
  base+='/'+room;
  await call('/review',owner,{gameId:'g1',action:'hudl',url:'https://example.org/watch'},'PATCH');
  const prior=await call('/state',owner),links=await call('/review',owner);
  await call('/film',null,undefined,'GET',403);
  await call('/film/g1',coach,undefined,'GET',403);
  await call('/film/g2',owner,undefined,'GET',404);
  const result=await call('/film',owner);
  assert.equal(result.games[0].url,'https://example.org/watch');
  for(const k of ['events','score','entries','boxOverrides','lineups'])assert.equal(result.games[0][k],undefined);
  const row={kind:'lineup',q:1,left:480,n:'0 1 2 3 4',a:'',side:'us',note:'',at:null,origin:'film'};
  const draft={color:'white',rows:[row,{...row,kind:'pass',left:345,n:''}],pending:[{...row,left:null,kind:'check',origin:'ai'}]};
  await call('/film/g1',coach,{draft,revision:0},'PUT',403);
  await call('/film/g1',owner,{draft:{...draft,rows:[{...row,n:'1 2'}]},revision:0},'PUT',400);
  assert.deepEqual(await call('/film/g1',owner,{draft,revision:0},'PUT'),{revision:1});
  await call('/film/g1',owner,{draft,revision:0},'PUT',409);
  assert.deepEqual(await call('/film/g1',owner),{revision:1,draft});
  await call('/film/g1',owner,{draft:{...draft,dnp:['0','0']},revision:1},'PUT',400);
  await call('/film/g1',owner,{draft:{...draft,dnp:['00'],fullGame:true},revision:1},'PUT');
  const stored=(await call('/film/g1',owner)).draft;
  assert.deepEqual(stored.dnp,['00']);assert.equal(stored.fullGame,true);
  assert.deepEqual(await call('/review',owner),links);
  assert.deepEqual(await call('/state',owner),prior);
  assert.equal((await call('/state',coach)).film,undefined);
  for(const path of ['film-review.js','film-vision.mjs','film-workspace.js','film-stats.mjs']){
   const r=await fetch(host+'/'+path);assert.match(r.headers.get('Content-Type'),/javascript/);
  }
 }finally{child.kill();rmSync(dir,{force:true,recursive:true});}
});
