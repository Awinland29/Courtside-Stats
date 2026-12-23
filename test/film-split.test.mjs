import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {splitMovie,clipName} from '../public/film-split.mjs';

test('a large movie uses 64-bit offsets, keyframes and a hard per-file size cap',async()=>{
 // Simulate five GB on disk without reading or copying any media payload.
 const words=(...numbers)=>{const b=Buffer.alloc(4*numbers.length);numbers.forEach((n,i)=>b.writeUInt32BE(n,4*i));return b;};
 const box=(name,...pieces)=>{const b=Buffer.concat([words(0),Buffer.from(name),...pieces]);b.writeUInt32BE(b.length);return b;};
 const header=name=>box(name,words(0,0,0,1000,50000,0,0,0));
 const samples=50;
 const max=100000000*samples+16;
 const moov=box('moov',header('mvhd'),box('trak',header('tkhd'),box('mdia',header('mdhd'),
  box('hdlr',words(0,0),Buffer.from('vide')),box('minf',box('vmhd'),box('dinf'),box('stbl',
   box('stsd',words(0,1),box('avc1')),box('stsz',words(0,100000000,samples)),
   box('stsc',words(0,1,1,1,1)),box('stts',words(0,1,samples,1000)),
   box('stss',words(0,25,...Array.from({length:25},(_,i)=>i*2+1))),
   box('co64',words(0,samples,...Array.from({length:samples},(_,i)=>{
    const x=16+i*100000000;return [Math.floor(x/2**32),x%2**32];
   }).flat()))
  )))));
 const header64=Buffer.concat([words(1),Buffer.from('mdat'),words(1,max-2**32)]);
 const file={size:max+moov.length,slice(a,b){
  assert.ok(a===0||a>=max);
  return new Blob([a===0?header64:moov.subarray(a-max,b-max)]);
 }};
 const parts=await splitMovie(file);
 assert.equal(parts.length,13);
 assert.equal(parts.at(-1).end,50);
 for(const [i,p] of parts.entries()){
  assert.ok(p.size<=440000000);assert.equal(p.start%2,0);
  assert.equal(p.start,i?parts[i-1].end:0);
 }
 assert.equal(clipName(parts[1],1),'Film-002-00-00-04.mp4');
 await assert.rejects(splitMovie(file,{limit:100000000}),/keyframes/);
 await assert.rejects(splitMovie(new Blob(['bad video'])),/MP4/);
});

const ffmpeg=spawnSync('ffmpeg',['-version']).status===0;
test('an audio and video MP4 splits into independently decodable clips with the same pictures in order',{skip:!ffmpeg},async()=>{
 const run=(args,input)=>execFileSync('ffmpeg',['-v','error','-xerror',...args],{input,maxBuffer:8*1024*1024});
 const {mkdtempSync,rmSync,readFileSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'split-film-'));
 try{
  const path=join(dir,'input.mp4');
  run(['-f','lavfi','-i','testsrc2=size=160x90:rate=15','-f','lavfi','-i','sine=sample_rate=48000',
   '-t','6.4','-c:v','mpeg4','-g','15','-bf','2','-c:a','aac','-movflags','faststart',path]);
  const input=readFileSync(path),parts=await splitMovie(new Blob([input]),{seconds:2.2});
  assert.ok(parts.length>1);
  const hashes=bytes=>run(['-i','pipe:0','-an','-f','framemd5','-'],bytes).toString().split('\n')
   .filter(s=>s&&!s.startsWith('#')).map(s=>s.split(',').at(-1));
  const found=[];
  for(const p of parts){
   const content=Buffer.from(await p.blob().arrayBuffer());
   assert.equal(content.length,p.size);
   const playable=await splitMovie(new Blob([content]));
   assert.equal(playable.length,1);
   // Seekable source needed for mdat preceding moov.
   const output=join(dir,'part.mp4');
   const {writeFileSync}=await import('node:fs');writeFileSync(output,content);
   run(['-i',output,'-map','0:a','-f','null','-']);
   found.push(...run(['-i',output,'-an','-f','framemd5','-']).toString().split('\n')
    .filter(s=>s&&!s.startsWith('#')).map(s=>s.split(',').at(-1)));
  }
  assert.deepEqual(found,hashes(input));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
