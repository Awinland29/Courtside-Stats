// Each image includes one context cell. Keep the total pixels near the
// original 4x4 layout so a larger batch doesn't require more GPU memory.
const modes=[
 {columns:4,frames:15,step:.5,label:'2 frames/sec'},
 {columns:4,frames:15,step:1,label:'1 frame/sec'},
 {columns:5,frames:24,step:1,label:'1 frame/sec · smaller images'}
];
const target=30*60*1000;
export function autoPace(previous={}){
 let elapsed=previous.elapsed||0;
 let mode=previous.mode??1;
 const recent=[];
 let hold=0;
 function record(ms,next,duration,clip){
  elapsed+=ms;
  recent.push(ms);
  if(recent.length>8)recent.shift();
  const mean=recent.reduce((a,b)=>a+b,0)/recent.length;
  const left=Math.max(0,duration-next);
  const estimate=plan=>Math.ceil(left/(plan.frames*plan.step))*mean;
  // Wait for a few actual reads. Require some headroom to raise quality.
  // One look-ahead batch may already have been prepared at the previous speed.
  if(recent.length>=3&&hold<=0&&left){
   const budget=target-elapsed;
   const wanted=modes.findIndex((plan,i)=>estimate(plan)<=budget*(i<mode ? .80 : .98));
   const selected=wanted<0?modes.length-1:wanted;
   if(mode!==selected){mode=selected;hold=4;}
  }else if(hold>0)hold--;
  const remaining=estimate(modes[mode]);
  const ready=recent.length>=3||!left;
  return {mode,elapsed,ready,remaining,over:ready&&elapsed+remaining>target,
   label:modes.find(p=>p.columns===clip.columns&&p.step===clip.step)?.label||modes[mode].label};
 }
 return {record,layout:()=>modes[mode]};
}
export function paceText(data,done){
 if(!data)return '';
 if(done)return 'Scan time '+Math.floor(data.elapsed/60000)+'m '+Math.floor(data.elapsed/1000%60)+'s · Model setup excluded.';
 const rate=data.label+' · ';
 if(!data.ready)return rate+'Measuring speed on this device…';
 return rate+'About '+Math.max(1,Math.ceil(data.remaining/60000))+' min left · '+
  (data.over?'Likely over 30 min at this speed. Scanning the whole file.':'On pace for the 30 min target.');
}
