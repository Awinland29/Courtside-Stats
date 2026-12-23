// Split a local MP4 at video sync samples. Read the index, never the whole
// movie. Output media bytes are slices of the original, with no transcoding.
const invalid='Use a standard MP4 export with one video track. If needed, export a new MP4 from your video editor.';
function check(condition,message=invalid){if(!condition)throw Error(message);}
const dataView=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u32=(b,i)=>dataView(b).getUint32(i);
const u64=(b,i)=>Number(dataView(b).getBigUint64(i));
const text=(b,i)=>String.fromCharCode(...b.subarray(i,i+4));
function write(b,i,x,wide=false){
 check(Number.isSafeInteger(x)&&x>=0&&(wide||x<=0xffffffff));
 if(wide)dataView(b).setBigUint64(i,BigInt(x));else dataView(b).setUint32(i,x);
}
function words(...list){
 const b=new Uint8Array(list.length*4);
 list.forEach((v,i)=>write(b,i*4,v));
 return b;
}
function box(type,...parts){
 const b=new Uint8Array(8+parts.reduce((n,p)=>n+p.length,0));
 write(b,0,b.length);b.set(new TextEncoder().encode(type),4);
 let i=8;for(const p of parts){b.set(p,i);i+=p.length;}
 return b;
}
function children(parent,type){
 const list=[];
 for(let i=8;i+8<=parent.length;){
  const size=u32(parent,i);
  check(size>=8&&i+size<=parent.length);
  if(text(parent,i+4)===type)list.push(parent.subarray(i,i+size));
  i+=size;
 }
 return list;
}
function child(parent,type){
 const b=children(parent,type)[0];check(b);return b;
}
async function index(file){
 let at=0,moov;
 const ranges=[];
 while(at+8<=file.size){
  const h=new Uint8Array(await file.slice(at,at+16).arrayBuffer());
  const size=u32(h,0),len=size===1?u64(h,8):size||file.size-at;
  check(len>=(size===1?16:8)&&at+len<=file.size);
  if(text(h,4)==='moov'){
   check(len<=96*1024*1024&&size!==1);
   moov=new Uint8Array(await file.slice(at,at+len).arrayBuffer());
  }
  if(text(h,4)==='mdat')ranges.push([at+(size===1?16:8),at+len]);
  if(text(h,4)==='moof')throw Error('This MP4 is fragmented. Export a standard MP4 first.');
  at+=len;
 }
 check(moov&&ranges.length);
 return {moov,ranges};
}
const scale=b=>u32(b,b[8]?28:20);
function duration(b,value){
 const c=b.slice(),track=text(b,4)==='tkhd';
 write(c,(b[8]?32:24)+(track?4:0),value,!!b[8]);
 return c;
}
function expand(table,count){
 const values=new Uint32Array(count);
 let at=0;
 for(let i=0;i<u32(table,12);i++){
  const n=u32(table,16+8*i);
  check(n>0&&at+n<=count);
  values.fill(u32(table,20+8*i),at,at+n);at+=n;
 }
 check(at===count);return values;
}
function trackIndex(trak,ranges){
 const mdia=child(trak,'mdia'),mdhd=child(mdia,'mdhd'),hdlr=child(mdia,'hdlr');
 const kind=text(hdlr,16);
 if(!['vide','soun'].includes(kind))return null;
 const video=kind==='vide',minf=child(mdia,'minf'),table=child(minf,'stbl');
 const stsd=child(table,'stsd'),sz=child(table,'stsz'),sc=child(table,'stsc');
 const off=children(table,'stco')[0]||child(table,'co64'),wide=text(off,4)==='co64';
 const cnt=u32(sz,16),fixed=u32(sz,12),timescale=scale(mdhd);
 check(cnt>0&&cnt<=3000000&&timescale>0&&u32(stsd,12)===1);
 check(!['encv','enca'].includes(text(stsd,20)));
 const ticks=expand(child(table,'stts'),cnt);
 const ctts=children(table,'ctts')[0],composition=ctts?expand(ctts,cnt):null;
 const times=new Float64Array(cnt+1),bytes=new Float64Array(cnt+1);
 const chunks=[];
 let sample=0,run=0,range=0;
 for(let i=0;i<u32(off,12);i++){
  while(run+1<u32(sc,12)&&u32(sc,28+12*run)<=i+1)run++;
  const n=u32(sc,20+12*run);
  const pos=wide?u64(off,16+8*i):u32(off,16+4*i);
  check(n>0&&sample+n<=cnt&&u32(sc,24+12*run)===1);
  const first=sample;
  for(let j=0;j<n;j++,sample++){
   times[sample+1]=times[sample]+ticks[sample];
   bytes[sample+1]=bytes[sample]+(fixed||u32(sz,20+4*sample));
  }
  while(range<ranges.length&&ranges[range][1]<=pos)range++;
  check(range<ranges.length&&pos>=ranges[range][0]&&pos+bytes[sample]-bytes[first]<=ranges[range][1]);
  chunks.push({first,end:sample,pos});
 }
 check(sample===cnt&&times[cnt]>0);
 const keys=children(table,'stss')[0],sync=[];
 if(video){
  if(keys)for(let i=0;i<u32(keys,12);i++){
   const k=u32(keys,16+4*i)-1;
   check(k>=0&&k<cnt&&(!i||k>sync[i-1]));sync.push(k);
  }
  else for(let i=0;i<cnt;i++)sync.push(i);
  check(sync[0]===0);
 }
 const edit=children(trak,'edts')[0],elst=edit&&children(edit,'elst')[0];
 let delay=0;
 if(elst&&u32(elst,12)===1){
  const v=elst[8]?u64(elst,24):u32(elst,20);
  if(v<timescale)delay=v;
 }
 return {video,tkhd:child(trak,'tkhd'),mdhd,hdlr,header:child(minf,video?'vmhd':'smhd'),
  dinf:child(minf,'dinf'),stsd,timescale,times,bytes,ticks,composition,ctts,sync,chunks,cnt,delay};
}
function lower(list,x){
 let a=0,b=list.length;
 while(a<b){const m=Math.floor((a+b)/2);if(list[m]<x)a=m+1;else b=m;}
 return a;
}
function table(type,rows,fields=1,flags=0){
 const values=new Uint8Array(4*rows.length);
 rows.forEach((n,i)=>write(values,4*i,n));
 return box(type,words(flags,rows.length/fields),values);
}
function runs(type,src,a,b,flags=0){
 const rows=[];
 for(let i=a;i<b;){
  let j=i+1;
  while(j<b&&src[j]===src[i])j++;
  rows.push(j-i,src[i]);i=j;
 }
 return table(type,rows,2,flags);
}
function clipTrack(t,a,b,movieScale,media,visible=a){
 const sizes=[],locations=[],groups=[];
 let prev=0;
 for(let i=a;i<b;i++)sizes.push(t.bytes[i+1]-t.bytes[i]);
 for(const c of t.chunks){
  if(c.end<=a)continue;
  if(c.first>=b)break;
  const start=Math.max(c.first,a),end=Math.min(c.end,b);
  const src=c.pos+t.bytes[start]-t.bytes[c.first],len=t.bytes[end]-t.bytes[start];
  media.push({src,len,locations,slot:locations.length});locations.push(0);
  if(prev!==end-start){prev=end-start;groups.push(locations.length,prev,1);}

 }
 return ()=>{
 const entries=[t.stsd,runs('stts',t.ticks,a,b)];
 if(t.composition)entries.push(runs('ctts',t.composition,a,b,u32(t.ctts,8)));
 if(t.video)entries.push(table('stss',t.sync.slice(lower(t.sync,a),lower(t.sync,b)).map(i=>i-a+1)));
 entries.push(table('stsc',groups,3),box('stsz',words(0),table('stsz',sizes).subarray(8)),table('stco',locations));
 const ticks=t.times[b]-t.times[a],durationMovie=Math.round((t.times[b]-t.times[visible])*movieScale/t.timescale);
 const mdia=box('mdia',duration(t.mdhd,ticks),t.hdlr,box('minf',t.header,t.dinf,box('stbl',...entries)));
 const delay=t.times[visible]-t.times[a]+(t.video&&t.composition&&!t.ctts[8]?t.composition[0]:a===0?t.delay:0);
 const edit=delay?box('edts',box('elst',words(0,1,durationMovie,delay,65536))):new Uint8Array();
 return box('trak',duration(t.tkhd,durationMovie),edit,mdia);
 };
}
// Size is calculated from actual sample sizes, including the final index.
export async function splitMovie(file,{limit=440000000,seconds=480}={}){
 check(Number.isFinite(limit)&&limit>0&&limit<2000000000&&seconds>0);
 const {moov,ranges}=await index(file);
 const tracks=children(moov,'trak').map(t=>trackIndex(t,ranges)).filter(Boolean);
 const v=tracks.find(t=>t.video),audio=tracks.find(t=>!t.video);
 check(v&&tracks.filter(t=>t.video).length===1);
 const mvhd=child(moov,'mvhd'),movieScale=scale(mvhd);
 const ftyp=box('ftyp',new TextEncoder().encode('isom'),words(512),new TextEncoder().encode('isomiso2mp41'));
 // With an open GOP, pictures presented before the first key picture can
 // need the previous GOP. Include decoder preroll, hidden by the edit list.
 const boundaries=[...v.sync,v.cnt].map((i,k)=>{
  let first=i;
  if(k>0&&i<v.cnt&&v.composition){
   const offset=j=>v.ctts[8]?v.composition[j]|0:v.composition[j];
   for(let j=i+1;j<(v.sync[k+1]??v.cnt);j++){
    if(v.times[j]+offset(j)<v.times[i]+offset(i)){first=v.sync[k-1];break;}
   }
  }
  const time=v.times[i]/v.timescale;
  const j=audio?(i===v.cnt?audio.cnt:Math.min(audio.cnt,lower(audio.times,time*audio.timescale))):0;
  return {i,j,time,first,bytes:v.bytes[i]+(audio?audio.bytes[j]:0),extra:v.bytes[i]-v.bytes[first]};
 });
 function make(a,b){
  const len=b.bytes-a.bytes+a.extra;
  const media=[];
  let offset=ftyp.length+8;
  const build=[clipTrack(v,a.first,b.i,movieScale,media,a.i)];
  if(audio&&b.j>a.j)build.push(clipTrack(audio,a.j,b.j,movieScale,media));
  const spans=[];
  for(const m of media.sort((x,y)=>x.src-y.src)){
   m.locations[m.slot]=offset;offset+=m.len;
   const prev=spans.at(-1);
   if(prev&&prev.end===m.src)prev.end+=m.len;
   else spans.push({src:m.src,end:m.src+m.len});
  }
  check(offset===ftyp.length+8+len);
  const traks=build.map(generate=>generate());
  const meta=box('moov',duration(mvhd,Math.round((b.time-a.time)*movieScale)),...traks);
  const header=box('mdat');write(header,0,len+8);
  return {start:a.time,end:b.time,size:ftyp.length+8+len+meta.length,
   blob:()=>new Blob([ftyp,header,...spans.map(m=>file.slice(m.src,m.end)),meta],{type:'video/mp4'})};
 }
 const parts=[];
 for(let n=0;n<boundaries.length-1;){
  const a=boundaries[n];let k=n+1;
  while(k+1<boundaries.length&&boundaries[k+1].time-a.time<=seconds&&boundaries[k+1].bytes-a.bytes+a.extra<=limit-Math.min(1000000,limit*.05))k++;
  const tooLarge='The gap between video keyframes is too large. Export an MP4 with more frequent keyframes.';
  check(boundaries[k].bytes-a.bytes+a.extra<limit,tooLarge);
  let part=make(a,boundaries[k]);
  while(part.size>limit&&k>n+1)part=make(a,boundaries[--k]);
  check(part.size<=limit,tooLarge);
  parts.push(part);n=k;
 }
 return parts;
}

const clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>String(n).padStart(2,'0')).join(':');
export function clipName(part,i){
 return 'Film-'+String(i+1).padStart(3,'0')+'-'+clock(part.start).replaceAll(':','-')+'.mp4';
}
export function mountSplitter($){
 let version=0,saving=false;
 const panel=$('clips'),status=$('clip-status'),links=$('clip-list'),all=$('clip-all');
 const reset=()=>{
  version++;panel.hidden=true;links.replaceChildren();all.onclick=null;all.hidden=true;
 };
 $('clip-done').onclick=reset;
 async function open(file){
  if(saving)return;
  reset();
  const ticket=version;
  panel.hidden=false;
  status.textContent='Reading the MP4 index on this device…';
  panel.scrollIntoView({block:'nearest'});
  try{
   const parts=await splitMovie(file);
   if(ticket!==version)return;
   const download=(part,i)=>{
    const a=document.createElement('a');
    const url=URL.createObjectURL(part.blob());
    a.href=url;a.download=clipName(part,i);a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
   };
   status.textContent=parts.length+' clip'+(parts.length===1?'':'s')+' · '+clock(parts.at(-1).end)+' total · Original quality. Save clips here, then attach them in order in chat. Nothing is uploaded automatically.';
   parts.forEach((part,i)=>{
    const button=document.createElement('button');
    button.type='button';button.className='secondary';
    button.textContent='Part '+(i+1)+'  ·  '+clock(part.start)+' – '+clock(part.end)+'  ·  '+Math.ceil(part.size/1e6)+' MB';
    button.onclick=()=>download(part,i);
    links.append(button);
   });
   all.hidden=typeof window.showDirectoryPicker!=='function'||parts.length<2;
   all.onclick=async()=>{
    if(saving||ticket!==version)return;
    saving=true;all.disabled=true;
    let written=0;
    try{
     const root=await window.showDirectoryPicker({mode:'readwrite'});
     if(ticket!==version)return;
     const name='Film clips '+crypto.randomUUID().slice(0,12);
     const folder=await root.getDirectoryHandle(name,{create:true});
     for(const [i,part] of parts.entries()){
      if(ticket!==version)return;
      status.textContent='Saving part '+(i+1)+' of '+parts.length+'…';
      const handle=await folder.getFileHandle(clipName(part,i),{create:true});
      const stream=await handle.createWritable();
      await part.blob().stream().pipeTo(stream);
      written++;
     }
     if(ticket===version)status.textContent='Saved '+written+' clips in “'+name+'”. Attach the numbered MP4s in chat, starting with part 1.';
    }catch(e){
     if(ticket===version)status.textContent=(e.name==='AbortError'?'Canceled. ':'Could not save the entire folder. ')+written+' of '+parts.length+' saved. You can download each part below.';
    }finally{saving=false;all.disabled=false;}
   };
  }catch(e){
   if(ticket===version)status.textContent=e instanceof RangeError?invalid:e.message;
  }
 }
 return {open,reset};
}
