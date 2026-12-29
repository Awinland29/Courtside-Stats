import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

test('Film Room reads roster context only and cannot write live, audit or scan data',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'film-test-'));
 const port=35000+(process.pid%10000);
 const fixture=randomBytes(8).toString('hex'),ownerKey=randomBytes(24).toString('hex');
 const archived={at:12,q:1,left:470,side:'us',kind:'two',n:'0',a:'',note:'Confirmed'};
 const saved={id:'g2',opponent:'Visitor',date:'2026-01-02',roster:[['Sample','0'],['Other','1']],events:[{type:'Live'}]};
 writeFileSync(join(dir,'sessions.json'),JSON.stringify({[fixture]:{
  boxKey:ownerKey,box:{season:[saved]},film:{g2:{draft:{dnp:['1'],privateScan:true}}},
  filmJobs:{g2:{url:'https://example.org',status:'partial',note:'Resume at 0:15',rows:[{...archived,private:true}]}}
 }}));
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
  const before=await call('/'+fixture+'/film/g2',ownerKey);
  assert.deepEqual(before,{rows:[archived],note:'Resume at 0:15'});
  assert.deepEqual(await call('/'+fixture+'/film',ownerKey),{games:[{
   id:'g2',date:saved.date,opponent:'Visitor',numbers:['0','1'],defaultDnp:['1'],previous:1
  }]});
  await call('/'+fixture+'/film/g2',ownerKey,{rows:[]},'PUT',405);
  assert.deepEqual(await call('/'+fixture+'/film/g2',ownerKey),before);
  const mock={id:'g1',opponent:'Away',date:'2026-01-01',events:[{type:'3PT Made',id:'live'}],score:{our:99},roster:[['Sample','0','SG']]};
  const {room,boxKey:owner,coachKey:coach}=await call('',null,{box:{season:[mock],events:mock.events}},'POST',201);
  base+='/'+room;
  await call('/review',owner,{gameId:'g1',action:'hudl',url:'https://example.org/watch'},'PATCH',400);
  await call('/review',owner,{gameId:'g1',action:'pairFilm'},'PATCH',400);
  assert.equal((await fetch(host+'/api/film-inbox',{method:'POST'})).status,404);
  assert.equal((await fetch(host+'/film-inbox.html')).status,404);
  const prior=await call('/state',owner),links=await call('/review',owner);
  await call('/film',null,undefined,'GET',403);
  await call('/film/g1',coach,undefined,'GET',403);
  await call('/film/g2',owner,undefined,'GET',404);
  const result=await call('/film',owner);
  assert.deepEqual(result.games,[{id:'g1',date:mock.date,opponent:'Away',numbers:['0'],defaultDnp:[],previous:0}]);
  await call('/film/g1',owner,{draft:{}},'PUT',405);
  assert.deepEqual(await call('/film/g1',owner),{rows:[],note:''});
  assert.deepEqual(await call('/review',owner),links);
  assert.deepEqual(await call('/state',owner),prior);
  assert.equal((await call('/state',coach)).film,undefined);
  for(const path of ['film-review.js','film-room.mjs','film-stats.mjs']){
   const r=await fetch(host+'/'+path);assert.match(r.headers.get('Content-Type'),/javascript/);
  }
 }finally{child.kill();rmSync(dir,{force:true,recursive:true});}
});
