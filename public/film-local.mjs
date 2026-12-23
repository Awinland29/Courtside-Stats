// Build a report from local observations. Broadcast scores are used only for comparison.
import {validate,compute,period,projection} from './film-stats.mjs';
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

const rotation=['lineup','sub','mark','end'];
export function localReport(draft,roster,positions,reference,flags=inspect([...draft.rows,...draft.pending],roster)){
 const accepted=draft.pending.filter(e=>!validate(e)&&!flags.get(e)?.some(s=>s.startsWith('Check #')||s.startsWith('Possible duplicate')));
 const timed=[...draft.rows,...accepted];
 const projected=compute(timed,positions,draft.pending.length);
 const evidence=timed.filter(e=>!rotation.includes(e.kind));
 const partial=projected.periods.filter(p=>!p.complete||!timed.some(e=>e.q===p.q&&e.kind==='lineup'));
 const issues=[];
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
 const box=projection(evidence);
 const summary=detected.length+' timed AI player plays · '+projected.periods.filter(p=>p.complete).length+
  ' periods ended · '+timed.filter(p=>p.kind==='sub').length+' substitutions · '+draft.pending.length+' to review';
 return {summary,issues,projected,box,detected:detected.length,
  canShowImpact:projected.finished&&!partial.length&&draft.pending.every(e=>!rotation.includes(e.kind)||accepted.includes(e))};
}
