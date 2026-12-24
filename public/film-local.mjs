// Build a report from local observations. Broadcast scores are used only for comparison.
import {validate,compute,period,projection,lengthOf,five} from './film-stats.mjs';
import {inspect} from './film-report.mjs';
import {scoring} from './film-checkpoints.mjs';

// This marker was assigned only by the retired, fixed-time broadcast example.
export const isBroadcastSample=e=>e.origin==='film'&&e.note?.startsWith('Film sample · ');
export function removePendingSample(draft){
 const pending=draft.pending.filter(e=>!isBroadcastSample(e));
 if(pending.length===draft.pending.length)return false;
 draft.pending=pending;
 return true;
}

export function inactiveCredit(e,dnp=[]){
 if(e.side==='opp'&&!['lineup','sub'].includes(e.kind))return '';
 const numbers=e.kind==='lineup'?five(e.n):[e.n,e.a];
 const id=numbers.find(n=>n&&dnp.includes(n));
 return id?'#'+id+' is DNP for this game. Check the jersey or dismiss the play.':'';
}
function impossibleClock(e){
 if(!Number.isFinite(e.at)||!Number.isInteger(e.q)||e.q<1||e.q>14||!Number.isInteger(e.left))return false;
 let elapsed=lengthOf(e.q)-e.left;
 for(let q=1;q<e.q;q++)elapsed+=lengthOf(q);
 return elapsed>e.at+5;
}

// Filter before computing lineups, totals, stints, kills or duplicate checks.
// Keep the raw observations so staff can fix or dismiss them.
export function screenFilm(draft,roster){
 const blocked=new Map();
 let earlyEnds=0;
 const rows=draft.rows.filter(e=>{
  const why=inactiveCredit(e,draft.dnp);
  if(why)blocked.set(e,[why]);
  return !why;
 });
 const candidates=draft.pending.filter(e=>{
  const why=inactiveCredit(e,draft.dnp);
  if(why)blocked.set(e,[why]);
  else if(draft.fullGame&&e.origin==='ai'&&impossibleClock(e)){
   blocked.set(e,['The period or game clock is too far ahead of this video. Verify the clip.']);
   if(e.kind==='end')earlyEnds++;
  }
  return !blocked.has(e);
 });
 const flags=inspect([...rows,...candidates],roster);
 for(const [e,why] of blocked)flags.set(e,why);
 const ai=draft.pending.filter(e=>e.origin==='ai');
 const bad=ai.filter(e=>flags.has(e)).length;
 const hold=earlyEnds>=2||(ai.length>=12&&2*bad>=ai.length);
 const accepted=candidates.filter(e=>!validate(e)&&!flags.has(e)&&!(hold&&e.origin==='ai'));
 return {rows,accepted,flags,hold,bad,earlyEnds,aiCount:ai.length,blocked};
}

const rotation=['lineup','sub','mark','end'];
export function localReport(draft,roster,positions,reference,screen=screenFilm(draft,roster)){
 const {accepted,flags,rows,hold}=screen;
 const timed=[...rows,...accepted];
 const projected=compute(timed,positions,draft.pending.length);
 const evidence=timed.filter(e=>!rotation.includes(e.kind));
 const partial=projected.periods.filter(p=>!p.complete||!timed.some(e=>e.q===p.q&&e.kind==='lineup'));
 const issues=[];
 if(hold)issues.push('Unreliable scan. All unconfirmed AI plays are excluded from totals.');
 if(reference){
  const expected=scoring(reference.periods);
  for(let q=1;q<=reference.periods.length;q++){
   const p=projected.periods.find(x=>x.q===q);
   if(!p||!evidence.some(e=>e.q===q)){issues.push(period(q)+' missing plays');continue;}
   const [us,opp]=expected[q-1];
   if(p.us!==us||p.opp!==opp)issues.push(period(q)+' '+p.us+'–'+p.opp+' vs '+us+'–'+opp+' on film');
  }
 }
 if(!projected.finished||partial.length)issues.push('Check starting fives, substitutions and period endings');
 if(projected.issues.length)issues.push(...projected.issues.slice(0,3));
 if(flags.size)issues.push(flags.size+' plays need review');
 if(draft.pending.length||issues.length)for(const p of projected.players)delete p.bpm;
 const detected=evidence.filter(p=>p.origin==='ai'&&p.side==='us'&&p.n);
 const box=projection(evidence,timed);
 const summary=detected.length+' timed AI player plays · '+projected.periods.filter(p=>p.complete).length+
  ' periods ended · '+timed.filter(p=>p.kind==='sub').length+' substitutions · '+draft.pending.length+' to review';
 return {summary,issues,projected,box,detected:detected.length,
  canShowImpact:!hold&&!screen.blocked.size&&projected.finished&&!partial.length&&draft.pending.every(e=>!rotation.includes(e.kind)||accepted.includes(e))};
}
