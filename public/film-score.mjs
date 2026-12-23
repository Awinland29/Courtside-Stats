// A fixed TV score bug can be read without a language model. Never infer
// a shot type, player, substitution or game clock from the score alone.
const glyphs=[
 '0011100 0111110 1110111 1100011 1100011 1100011 1110111 0111110 0011100',
 '0011100 0111100 1111100 0011100 0011100 0011100 0011100 1111111 1111111',
 '0111110 1111111 1000111 0000111 0001110 0011100 0110000 1111111 1111111',
 '0111110 1111111 0000111 0001110 0011110 0000111 0000111 1111111 0111110',
 '0000110 0001110 0011110 0110110 1100110 1111111 1111111 0000110 0000110',
 '1111111 1111111 1100000 1111110 1111111 0000111 0000111 1111111 0111110',
 '0011110 0111110 1110000 1111110 1111111 1100011 1100011 0111111 0011110',
 '1111111 1111111 0000111 0001110 0001100 0011100 0011000 0111000 0110000',
 '0111110 1111111 1100011 0111110 0111110 1100011 1100011 1111111 0111110',
 '0111110 1111111 1100011 1100011 1111111 0111111 0000111 0011110 0111100'
].map(s=>s.replaceAll(' ','').split('').map(Number));
const norm=n=>Math.min(1,Math.max(0,n));
function digit(a){
 const h=a.length,w=a[0].length;
 if(w<2||h<5||w>1.16*h)return null;
 const mapped=[];
 for(let j=0;j<9;j++)for(let i=0;i<7;i++){
  let sum=0;
  for(let u=0;u<3;u++)for(let v=0;v<3;v++)
   sum+=a[Math.floor((j+(v+.5)/3)*h/9)][Math.floor((i+(u+.5)/3)*w/7)];
  mapped.push(sum/9);
 }
 const best=glyphs.map((ref,n)=>{
  const mse=ref.reduce((s,x,i)=>s+(x-mapped[i])**2,0)/63;
  return {n,loss:mse+(n===1?Math.max(0,w/h-.75)*.15:Math.max(0,.55-w/h)*.35)};
 }).sort((a,b)=>a.loss-b.loss);
 // A thin, open four on a light period indicator.
 if(w<=7&&h<=10&&a.slice(-3).some(r=>r.filter(v=>v>.55).length>=w*.75)&&
  a.at(-1).filter(v=>v>.55).length<=2&&a.at(-1).slice(Math.floor(w*.6)).some(v=>v>.55)&&
  a[Math.floor(h*.55)].slice(0,Math.ceil(w*.4)).some(v=>v>.55))return 4;
 if(w/h<.48&&mapped.reduce((x,y)=>x+y,0)>22)return 1;
 if(best[0].loss>.23||best[1].loss-best[0].loss<.009)return null;
 return best[0].n;
}
export function readNumber(rows,dark=false){
 const flat=rows.flat().sort((a,b)=>a-b);
 const lo=flat[Math.floor(flat.length*.05)],hi=flat[Math.floor(flat.length*.95)];
 if(hi-lo<46)return null;
 let a=rows.map(r=>r.map(x=>norm(((dark?hi-x:x-lo)/(hi-lo)-.20)*1.55)));
 const trim=r=>r.filter(x=>x>.52).length;
 const active=a.map(r=>trim(r)>=1);
 let j=active.indexOf(true),k=active.lastIndexOf(true);
 if(j<0||k-j+1<.51*rows.length)return null;
 a=a.slice(j,k+1);
 const cols=a[0].map((_,x)=>a.reduce((s,r)=>s+(r[x]>.52?1:0),0));
 const l=cols.findIndex(c=>c>0),r=cols.findLastIndex(c=>c>0);
 if(r-l<1)return null;
 if((r-l+1)/a.length<1.03)return digit(a.map(row=>row.slice(l,r+1)));
 let mid=(l+r)/2,split=Math.round(mid);
 for(let x=Math.ceil(mid-a.length*.18);x<=mid+a.length*.18;x++)
  if(cols[x]+Math.abs(x-mid)*.3<cols[split]+Math.abs(split-mid)*.3)split=x;
 if(cols[split]>.47*a.length)return null;
 let x=split-1,y=split+1;while(x>l&&!cols[x])x--;while(y<r&&!cols[y])y++;
 const tens=digit(a.map(row=>row.slice(l,x+1))),ones=digit(a.map(row=>row.slice(y,r+1)));
 return tens&&ones!=null?tens*10+ones:null;
}

// Relative to the playing picture, excluding any black bars or player controls.
const rect=(l,t,r,b)=>[l/958,(t-21)/539,r/958,(b-21)/539];
export const layout={left:rect(38,500,67,517),right:rect(98,500,127,517),
 period:rect(79,504,87,514),clock:[68,75,85,92].map(x=>rect(x,519,x+6,528))};

export function scoreboard(read,preset,ours){
 const left=read(preset.left),right=read(preset.right);
 let q=null,seconds=null;
 if(preset.period){
  const num=read(preset.period,true);
  if(num>=1&&num<=4)q=num;
  const [z,m,a,b]=preset.clock.map(r=>read(r));
  if(z===0&&m!=null&&a!=null&&b!=null&&a<6&&60*m+10*a+b<=480)seconds=60*m+10*a+b;
 }
 return {us:ours==='right'?right:left,opp:ours==='right'?left:right,q,left:seconds};
}
export function reader(preset,ours){
 const canvas=document.createElement('canvas');
 canvas.width=100;canvas.height=60;
 const c=canvas.getContext('2d',{willReadFrequently:true});
 return (v,crop)=>{
  const [x,y,r,b]=crop||[0,0,1,1],w=(r-x)*v.videoWidth,h=(b-y)*v.videoHeight;
  const read=([l,t,x2,y2],dark=false)=>{
   const sw=(x2-l)*w,sh=(y2-t)*h;
   const width=Math.max(1,Math.min(100,Math.round(sw))),height=Math.max(1,Math.min(60,Math.round(sh)));
   c.drawImage(v,x*v.videoWidth+l*w,y*v.videoHeight+t*h,sw,sh,0,0,width,height);
   const pixels=c.getImageData(0,0,width,height).data;
   const rows=[];
   for(let i=0;i<height;i++){
    let row=[];
    for(let j=0;j<width;j++){
     const k=4*(i*width+j);
     row.push(Math.round((pixels[k]+pixels[k+1]+pixels[k+2])/3));
    }
    rows.push(row);
   }
   return readNumber(rows,dark);
  };
  return scoreboard(read,preset,ours);
 };
}

// Only repeated readings can change state. A jump over 3 is an unresolved
// gap, never a series of invented baskets. Preserve both sides independently.
export function scoreTracker(saved={}){
 const state=structuredClone(saved);
 for(const k of ['us','opp'])state[k]??={score:null,candidate:null,count:0};
 function process(samples,at){
  const plays=[];
  for(const [i,s] of samples.entries()){
   for(const side of ['us','opp']){
    const a=state[side],n=s[side];
    if(n==null||n===a.score){a.count=0;continue;}
    if(n!==a.candidate||!a.count){a.candidate=n;a.count=0;a.at=at+i/2;a.q=s.q;a.left=s.left;}
    a.count++;
    if(a.count<3)continue;
    if(a.score==null){
     if(n!==0&&a.count<6)continue;
     a.score=n;a.initial=n;a.count=0;continue;
    }
    if(n<a.score||n-a.score>3&&a.count<8)continue;
    const diff=n-a.score;
    const note=(side==='us'?'Our score':'Opponent')+' '+a.score+' → '+n+' ('+(diff>3?'check gap':'+'+diff)+'). Check the preceding play and clock.';
    plays.push({q:a.q,left:a.left,side,kind:'check',n:'',a:'',at:a.at,note,origin:'scoreboard'});
    a.score=n;a.count=0;
   }
  }
  return plays;
 }
 return {process,state};
}
