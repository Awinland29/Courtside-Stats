import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

test('scoped browser pairing, resumable game reviews, score checks, access revocation and live isolation',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'film-test-'));
 const port=46000+(process.pid%10000);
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
  let cookie='';
  async function inbox(b={action:'list'},status=200){
   const res=await fetch(host+'/api/film-inbox',{method:'POST',headers:{cookie,'x-film-review':'1'},body:JSON.stringify(b)});
   if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
   const data=await res.json();assert.equal(res.status,status,data.error);return data;
  }
  const {code}=await inbox();
  const change=(v,k=owner,c=200)=>call('/review',k,{gameId:'g1',...v},'PATCH',c);
  await change({action:'pairFilm',code},coach,403);
  await change({action:'pairFilm',code});
  await change({action:'pairFilm',code},owner,400);
  assert.equal((await inbox()).jobs.length,0);
  const url='https://app.hudl.com/watch/team/123/analyze?v=sample';
  await change({action:'hudl',url});
  const [j]= (await inbox()).jobs;
  assert.deepEqual(j.jerseys,['0']);assert.equal(j.score,undefined);assert.equal(j.events,undefined);
  const first={id:j.id,action:'partial',revision:0,plays:[[10,1,470,'us','two','0']],note:'First play'};
  await inbox(first);await inbox(first,409);
  await change({action:'hudl',url});
  assert.equal((await inbox()).jobs[0].rows.length,1);
  const finish={id:j.id,action:'ready',revision:1,plays:[[15,1,460,'opp','three'],...[1,2,3,4].map(q=>[500*q,q,0,'us','end'])],our:2,opp:3,note:'Lineups unclear'};
  await inbox({...finish,our:1},400);await inbox(finish);
  assert.equal((await inbox()).jobs.length,0);
  assert.equal((await call('/film',owner)).games[0].reviewJob.rows.length,6);
  assert.deepEqual((await call('/state',owner)).box,prior.box);
  assert.equal((await call('/state',coach)).filmJobs,undefined);
  await change({action:'hudl',url:url+'2'});
  await inbox(first,409);
  await change({action:'hudl',url:''});
  assert.equal((await inbox()).jobs.length,0);
  await change({action:'pairFilm',code:''});assert.ok((await inbox()).code);
 }finally{child.kill();rmSync(dir,{force:true,recursive:true});}
});
