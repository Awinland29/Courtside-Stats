'use strict';
const crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const random=()=>crypto.randomBytes(24).toString('hex');
const pending=new Map();
const lifetime=90*86400000;
const paired=r=>r.reviewer?.expires>Date.now();
function attach(r,gid,url,retry=false){
 const jobs=r.filmJobs||={};
 const old=jobs[gid];
 if(!url){delete jobs[gid];return;}
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)hudl\.com$/i.test(u.hostname)){delete jobs[gid];return;}
 if(old?.url===url&&!retry)return;
 const prev=old?.url===url?old:null;
 jobs[gid]={id:random(),url,status:'queued',updated:Date.now(),revision:0,rows:prev?.rows||[],note:prev?.note||''};
}
function device(req){
 const v=(req.headers.cookie||'').match(/(?:^|; *)__Host-filmReviewer=([a-f0-9]{48})(?:;|$)/);
 return v?hash(v[1]):'';
}
function service({rooms,save,readJson,json,err,filmDnp}){
 return async(req,res)=>{
  if(req.method!=='POST'||req.headers['x-film-review']!=='1'||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return err(res,403,'Use the review page.');
  const b=await readJson(req),key=device(req);
  const room=Object.values(rooms).find(r=>paired(r)&&r.reviewer.key===key);
  if(!room){
   if(b.action!=='list')return err(res,403,'Connect the review browser first.');
   for(const [code,p] of pending)if(p.expires<Date.now())pending.delete(code);
   for(const [code,p] of pending)if(p.key===key)return json(res,200,{code});
   if(pending.size>=500)return err(res,429,'Try again later.');
   const cookie=random(),code=crypto.randomBytes(8).toString('hex').toUpperCase();
   pending.set(code,{key:hash(cookie),expires:Date.now()+1800000});
   res.setHeader('Set-Cookie','__Host-filmReviewer='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+lifetime/1000);
   return json(res,200,{code});
  }
  const jobs=Object.entries(room.filmJobs||{}).flatMap(([gid,j])=>{
   const g=room.box.season.find(g=>g.id===gid);
   if(!g||room.review?.[gid]?.hudlUrl!==j.url||!['queued','partial'].includes(j.status))return [];
   return [{...j,date:g.date,opponent:g.opponent,jerseys:g.roster.map(p=>String(p[1])),dnp:room.film?.[gid]?.draft?.dnp||filmDnp(g)}];
  }).sort((a,b)=>a.updated-b.updated);
  if(b.action==='list')return json(res,200,{jobs});
  const selected=jobs.find(j=>j.id===b.id);
  if(!selected||b.revision!==selected.revision)return err(res,409,'Review changed. Reload the inbox.');
  const job=Object.values(room.filmJobs).find(j=>j.id===b.id);
  if(!['partial','blocked','ready'].includes(b.action)||typeof b.note!=='string'||b.note.length>1800||!Array.isArray(b.plays)||b.plays.length+job.rows.length>2000)return err(res,400,'Check report format.');
  const {validate,compute,five}=await import('./public/film-stats.mjs');
  if(room.filmJobs&&(!Object.values(room.filmJobs).includes(job)||job.revision!==b.revision||room.reviewer?.key!==key))return err(res,409,'Review changed.');
  const rows=job.rows.slice();
  for(const v of b.plays){
   if(!Array.isArray(v)||v.length<5||v.length>8)return err(res,400,'Check play columns.');
   const [at,q,left,side,kind,n='',a='',note='']=v;
   const e={at,q,left,side,kind,n:String(n),a:String(a),note,origin:'film'};
   const ids=kind==='lineup'?five(e.n):[e.n,e.a].filter(Boolean);
   if(typeof kind!=='string'||typeof note!=='string'||note.length>180||!Number.isFinite(at)||at<0||validate(e)||
     side==='us'&&ids.some(x=>!selected.jerseys.includes(x)||selected.dnp.includes(x))||
     ['lineup','sub'].includes(kind)&&side!=='us'||rows.length&&at<rows.at(-1).at)
    return err(res,400,'Check play '+(rows.length+1)+' for clock, order or jersey.');
   rows.push(e);
  }
  if(b.action==='partial'&&!b.plays.length)return err(res,400,'Include the new plays.');
  if(b.action==='ready'){
   const r=compute(rows);
   if(!r.us.pts||!r.opp.pts||r.periods.length<4||r.periods.some(p=>!p.complete)||r.us.pts!==b.our||r.opp.pts!==b.opp)return err(res,400,'Check quarter ends and both final scores.');
  }
  Object.assign(job,{rows,note:b.note,status:b.action,revision:b.revision+1,updated:Date.now()});
  await save();return json(res,200,{saved:rows.length,status:job.status});
 };
}
function pair(r,code){
 if(!code){delete r.reviewer;return;}
 const p=pending.get(code);
 if(!p||p.expires<Date.now())throw Error('Invalid or expired connection code.');
 pending.delete(code);
 r.reviewer={key:p.key,expires:Date.now()+lifetime};
}
module.exports={attach,paired,pair,service};
