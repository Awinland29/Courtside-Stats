// Only the independent film ledger feeds these views.
import {period,five,validate,ordered} from './film-stats.mjs';
const div=(a,b)=>b>0?a/b:null;
const pct=(a,b)=>b>0?(100*a/b).toFixed(1)+'%':'—';
const ratio=(a,b)=>div(a,b)?.toFixed(2)??'—';
const tsa=p=>p.fga+.44*p.fta;
const used=p=>tsa(p)+p.to;
const ts=p=>div(p.pts,2*tsa(p));
const reb=p=>p.orb+p.drb;
const pair=(m,a)=>m+'/'+a;
const gm=p=>p.pts+.4*p.fgm-.7*p.fga-.4*(p.fta-p.ftm)+.7*p.orb+.3*p.drb+p.stl+.7*p.ast+.7*p.blk-.4*p.pf-p.to;
const eff=p=>p.pts+reb(p)+p.ast+p.stl+p.blk-p.fga+p.fgm-p.fta+p.ftm-p.to;
export const columns={
 box:['PTS','REB','AST','STL','BLK','TO','PF','FG','3PT','FT','OREB','DREB','eFG%','TS%','GmSc'],
 shooting:['PTS','FG','FG%','2PT','2P%','3PT','3P%','FT','FT%','eFG%','TS%','3PAr','FTr','PPS'],
 advanced:['GmSc','EFF','AST/TO','TOV%','STL+BLK','rTS (pp)','PTS share','REB share','AST share','STL share','BLK share','End share'],
 coach:['Charges taken','Floor touches','Kills','Deflections'],
 court:['OREB%','DREB%','TRB%','AST%','On PTS','Opp PTS','Teammate FGM','Off. reb chances','Def. reb chances']
};
export function values(p,t,mode){
 switch(mode){
  case 'box':return [p.pts,reb(p),p.ast,p.stl,p.blk,p.to,p.pf,pair(p.fgm,p.fga),pair(p.tpm,p.tpa),pair(p.ftm,p.fta),p.orb,p.drb,pct(p.fgm+.5*p.tpm,p.fga),pct(p.pts,2*tsa(p)),gm(p).toFixed(1)];
  case 'shooting':return [p.pts,pair(p.fgm,p.fga),pct(p.fgm,p.fga),pair(p.fgm-p.tpm,p.fga-p.tpa),pct(p.fgm-p.tpm,p.fga-p.tpa),pair(p.tpm,p.tpa),pct(p.tpm,p.tpa),pair(p.ftm,p.fta),pct(p.ftm,p.fta),pct(p.fgm+.5*p.tpm,p.fga),pct(p.pts,2*tsa(p)),pct(p.tpa,p.fga),ratio(p.fta,p.fga),ratio(p.pts,tsa(p))];
  case 'advanced':return [gm(p).toFixed(1),eff(p),ratio(p.ast,p.to),pct(p.to,used(p)),p.stl+p.blk,ts(p)!=null&&ts(t)!=null?(100*(ts(p)-ts(t))).toFixed(1):'—',pct(p.pts,t.pts),pct(reb(p),reb(t)),pct(p.ast,t.ast),pct(p.stl,t.stl),pct(p.blk,t.blk),pct(used(p),used(t))];
  case 'coach':return [p.charge,p.floor,p.id==null?p.kill:'—',p.deflect];
  case 'court':return [pct(p.orb,p.orbCh),pct(p.drb,p.drbCh),pct(reb(p),p.orbCh+p.drbCh),pct(p.ast,p.mates),p.pfOn,p.paOn,p.mates,p.orbCh,p.drbCh];
 }
}
export function comparison(r){
 const metrics=[
 ['Points',p=>p.pts],['FG%',p=>pct(p.fgm,p.fga)],['eFG%',p=>pct(p.fgm+.5*p.tpm,p.fga)],
 ['TS%',p=>pct(p.pts,2*tsa(p))],['3P%',p=>pct(p.tpm,p.tpa)],['FT%',p=>pct(p.ftm,p.fta)],
 ['Assisted makes',p=>pct(p.ast,p.fgm)],['OREB%',(p,o)=>pct(p.orb,p.orb+o.drb)],
 ['DREB%',(p,o)=>pct(p.drb,p.drb+o.orb)],['TRB%',(p,o)=>pct(reb(p),reb(p)+reb(o))],
 ['Kills',p=>p.kill],['Turnovers',p=>p.to],['TOV%',p=>pct(p.to,used(p))],['Free throw rate',p=>ratio(p.fta,p.fga)],
 ['Est. possessions',p=>used(p)>p.orb?(used(p)-p.orb).toFixed(1):'—'],
 ['Est. points / 100',(p,o)=>used(p)>p.orb&&used(o)>o.orb?ratio(200*p.pts,used(p)+used(o)-rebOff(p,o)):'—']
 ];
 function rebOff(p,o){return p.orb+o.orb;}
 return metrics.map(([label,f])=>[label,f(r.us,r.opp),f(r.opp,r.us)]);
}
export function involved(e,id){
 return e.side==='us'&&(e.kind==='lineup'?five(e.n).includes(id):e.n===id||e.a===id);
}
export function inspect(rows,roster){
 const issues=new Map(),seen=new Map();
 const add=(e,s)=>issues.set(e,[...(issues.get(e)||[]),s]);
 const count=new Map();
 for(const [,n] of roster||[])count.set(String(n),1+(count.get(String(n))||0));
 for(const e of rows){
  if(e.kind==='check')add(e,'Unclear action. Review the clip.');
  else if(validate(e))add(e,validate(e));
  if(e.side==='us'){
   const ids=e.kind==='lineup'?five(e.n):[e.n,e.a].filter(Boolean);
   if(!e.n&&!['end','mark','kill','stop','pass','charge','floor'].includes(e.kind))add(e,'Missing jersey');
   for(const id of ids)if(count.size&&count.get(id)!==1)add(e,'Check #'+id+' against roster');
  }
  const sig=JSON.stringify([e.q,e.left,e.kind,e.side,e.n,e.a]);
  if(e.q&&e.left!=null&&seen.has(sig)&&!['ft','ftMiss','mark'].includes(e.kind))add(e,'Possible duplicate at the same clock');
  seen.set(sig,e);
 }
 // Use source order to locate possible replays or clock misreads. The
 // confirmed box score is still computed from the game clock.
 let prior;
 for(const e of rows.filter(e=>e.origin==='ai'&&Number.isFinite(e.at)&&!validate(e)).sort((a,b)=>a.at-b.at)){
  if(prior&&e.at>prior.at&&(e.q<prior.q||e.q===prior.q&&e.left>prior.left+2))
   add(e,'Period or clock out of sequence. Check for a replay or a clock error.');
  prior=e;
 }
 // Flag the specific credit or exchange when a usable lineup contradicts it.
 let q=0,court=null,started=false;
 for(const e of ordered(rows.filter(e=>!validate(e)&&e.side==='us'))){
  if(q!==e.q){q=e.q;court=null;started=false;}
  if(e.kind==='lineup'){
   if(started){add(e,'Multiple starting fives in this period.');court=null;}
   else court=new Set(five(e.n));
   started=true;continue;
  }
  if(!court)continue;
  if(e.kind==='sub'){
   if(!court.has(e.n)||court.has(e.a)){
    add(e,'Substitution conflicts with the five on court.');court=null;
   }else{court.delete(e.n);court.add(e.a);}
   continue;
  }
  for(const id of [e.n,e.a])if(id&&!court.has(id))add(e,'#'+id+' appears off court. Check the jersey or a missing sub.');
 }
 return issues;
}
