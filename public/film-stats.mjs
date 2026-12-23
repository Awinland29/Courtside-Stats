// Film only. Inputs are jersey numbers, positions and observations made on video.
// The only clock used for minutes is seconds REMAINING on the game clock.
export const kinds = {
 lineup:'Starting five', sub:'Substitution', two:'2pt make', twoMiss:'2pt miss',
 three:'3pt make', threeMiss:'3pt miss', ft:'FT make', ftMiss:'FT miss',
 orb:'Offensive rebound', drb:'Defensive rebound', to:'Turnover', stl:'Steal',
 blk:'Block', deflect:'Deflection', pf:'Foul', charge:'Charge taken', floor:'Floor touch',
 pass:'Missed open pass', kill:'Manual kill tag', stop:'Other scoreless stop', mark:'Clock check', end:'End of period'
};
export const scores={two:2,three:3,ft:1};
export const lengthOf=q=>q<=4?480:240;
export const period=q=>q<=4?'Q'+q:'OT'+(q-4);
export const jersey=n=>typeof n==='string'&&/^\d{1,2}$/.test(n);
export const stamp=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'—';
export const parseClock=(c,q)=>{
 const m=/^(\d{1,2}):([0-5]\d)$/.exec(String(c).trim());
 if(!m)return null;
 const s=+m[1]*60 + +m[2];
 return s<=lengthOf(q)?s:null;
};
export const five=value=>String(value).trim().split(/[\s,]+/).filter(Boolean);
export function validate(e) {
 if(!Number.isInteger(e.q)||e.q<1||e.q>14)return 'Choose a period.';
 if(!Object.hasOwn(kinds,e.kind))return 'Choose a play.';
 if(!Number.isInteger(e.left)||e.left<0||e.left>lengthOf(e.q))return 'Enter the game clock in m:ss.';
 if(!['us','opp'].includes(e.side))return 'Choose the team.';
 if(e.kind==='lineup'){
  const ids=five(e.n);
  if(e.left!==lengthOf(e.q)||ids.length!==5||new Set(ids).size!==5||!ids.every(jersey))return 'Enter five different jerseys at the start of the period.';
 }else if(e.kind==='sub'){
  if(!jersey(e.n)||!jersey(e.a)||e.n===e.a)return 'Enter two different jerseys for OUT and IN.';
 }else{
  if(e.kind==='end'&&e.left!==0)return 'Use 0:00 for the end of a period.';
  if(e.n&&!jersey(e.n))return 'Use a one or two digit jersey number.';
  if(e.a&&(!['two','three'].includes(e.kind)||!jersey(e.a)||e.n===e.a))return 'An assist needs a different jersey on a made field goal.';
 }
 return '';
}
export function ordered(rows) {
 // Preserve the order of same-clock events (e.g. a sub between free throws).
 const edge=e=>e.kind==='lineup'?-1:e.kind==='end'?1:0;
 return rows.slice().sort((a,b)=>a.q-b.q||b.left-a.left||edge(a)-edge(b));
}
// Each side has an independent defensive streak. Only an opposing point
// clears it. Use the third stop's game clock for quarter/half attribution.
export function killReport(rows,include=()=>true){
 const streak={us:[],opp:[]},awards=[],tags=[],totals={us:0,opp:0};
 const other=s=>s==='us'?'opp':'us';
 let period=0,last=null,open=null,scored=null,uncertain=false;
 function stop(side,e){
  // A steal or charge and its corresponding turnover describe one stop.
  if(last?.side===side&&last.q===e.q&&
     (last.left===e.left||(Math.abs(last.left-e.left)<=2&&
     [last.kind,e.kind].some(k=>k==='stl'||k==='charge')&&[last.kind,e.kind].includes('to'))))return;
  last={...e,side};
  const run=streak[side];
  run.push(last);
  if(run.length===3){
   if(include(last)){
    awards.push({side,q:e.q,left:e.left,stops:run});
    totals[side]++;
   }
   streak[side]=[];
  }
 }
 // Unknown clocks cannot be placed safely between the other possessions.
 const timed=rows.filter(e=>{
  if(!['two','three','ft','twoMiss','threeMiss','ftMiss','to','stl','drb','charge','orb','end','stop','kill','check'].includes(e.kind))return false;
  if(!Number.isInteger(e.q)||e.q<1||e.q>14||!Number.isInteger(e.left)||e.left<0||e.left>lengthOf(e.q)){
   uncertain=true;return false;
  }
  return true;
 });
 for(const e of ordered(timed)){
  const {side,kind:k,q,left}=e;
  if(q!==period){period=q;last=open=scored=null;}
  if(k==='check'||!['us','opp'].includes(side)){
   uncertain=true;
   // Unknown plays are not evidence of either a stop or a score.
   // Flag provisional results, but never reset a run on a guess.
   continue;
  }
  if(k==='kill'){if(include(e))tags.push(e);continue;}
  if(k==='end'){
   // A missed shot still live at the horn ends that possession. An empty
   // end-period marker by itself gives neither team a stop.
   if(open&&!open.points){
    if(open.left<=2)stop(other(open.side),e);
    else uncertain=true;
   }
   open=scored=last=null;continue;
  }
  if(scores[k]){
   streak[other(side)]=[];
   open=last=null;
   scored=e;continue;
  }
  if(['twoMiss','threeMiss','ftMiss','orb'].includes(k)){
   const sameTrip=k==='ftMiss'&&scored?.side===side&&scored.left===left;
   open={side,left,points:!!(sameTrip||(open?.side===side&&open.points))};
   if(!sameTrip)scored=null;
   last=null;
   continue;
  }
  // A turnover belongs to the offense. All other endings name the defense.
  const defense=k==='to'?other(side):side;
  if(!(open?.points&&open.side===other(defense)))stop(defense,e);
  open=scored=null;
 }
 return {totals,awards,tags,streak,uncertain};
}

const blank=()=>({pts:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,orb:0,drb:0,ast:0,stl:0,blk:0,deflect:0,to:0,pf:0,charge:0,floor:0,pass:0,kill:0});
const rotation=new Set(['lineup','sub','mark','end']);
const used=p=>p.fga+.44*p.fta+p.to;
const shots=p=>p.fga+.44*p.fta;
function add(p,k){
 p.pts+=scores[k]||0;
 if(['two','three','twoMiss','threeMiss'].includes(k)){
  p.fga++;if(scores[k])p.fgm++;
  if(k.startsWith('three')){p.tpa++;if(k==='three')p.tpm++;}
 }else if(k==='ft'||k==='ftMiss'){p.fta++;if(k==='ft')p.ftm++;}
 else if(Object.hasOwn(kinds,k)&&Object.hasOwn(p,k))p[k]++;
}

// Experimental single-game adaptation of D. Myers' BPM 2.0 base regression.
// https://www.basketball-reference.com/about/bpm2.html
// No HS league baseline. Use roster positions, neutral creation role, both
// teams' pooled shot efficiency, and center on half the observed net rating.
function estimateBPM(players,us,opp,time,positions){
 const poss=(used(us)-us.orb+used(opp)-opp.orb)/2;
 if(!(poss>0&&shots(us)>0&&shots(opp)>0))return;
 const context=us.pts/shots(us)-(us.pts+opp.pts)/(shots(us)+shots(opp));
 let sum=0;
 for(const p of players){
  if(!p.sec)continue;
  const pos=({PG:1,SG:2,SF:3,PF:4,C:5,G:1.5,F:3.5})[positions[p.id]]||3;
  const weight=(lo,hi)=>lo+(hi-lo)*(pos-1)/4;
  const base=.86*(p.pts-shots(p)*context)+.389*p.tpm+weight(.58,1.034)*p.ast-.964*p.to+
   weight(.613,.181)*p.orb+weight(.116,.181)*p.drb+weight(1.369,1.008)*p.stl+
   weight(1.327,.703)*p.blk-.367*p.pf-.67*shots(p);
  p.bpm=100*base*time/(poss*p.sec)-.409*Math.max(0,3-pos);
  sum+=p.bpm*p.sec/time;
 }
 const adj=((us.pts-opp.pts)*50/poss-sum)/5;
 for(const p of players)if(p.sec)p.bpm+=adj;
}

export function compute(rows,positions={},pending=0){
 const us=blank(),opp=blank(),people=new Map(),issues=[],stints=[],periods=[];
 const person=id=>{
  if(!people.has(id))people.set(id,{id,...blank(),sec:0,pfOn:0,paOn:0,usesOn:0,mates:0,orbCh:0,drbCh:0,subIn:0,subOut:0});
  return people.get(id);
 };
 const valid=ordered(rows.filter(e=>!validate(e)));
 if(valid.length!==rows.length)issues.push('Some plays have invalid game clocks or jerseys.');
 let time=0,unassigned=0;
 const lastQ=valid.reduce((q,e)=>Math.max(q,e.q),0);
 for(let q=1;q<=lastQ;q++){
  const list=valid.filter(e=>e.q===q);
  const starts=list.filter(e=>e.kind==='lineup');
  const open=lengthOf(q);
  let court=starts.length===1?five(starts[0].n):[],left=open,stint=null,complete=false;
  const flag=msg=>issues.push(period(q)+' · '+msg);
  if(court.length!==5)flag(starts.length?'Multiple starting fives':'Missing starting five');
  const newStint=()=>{
   for(const id of court)person(id);
   stint={q,start:left,end:left,ids:[...court],us:0,opp:0};
   if(court.length===5)stints.push(stint);
  };
  newStint();
  const before=[us.pts,opp.pts];
  for(const e of list){
   const {kind:k,n,a}=e;
   const elapsed=left-e.left;
   if(court.length===5){
    for(const id of court)person(id).sec+=elapsed;
    time+=elapsed;
    stint.end=e.left;
   }
   left=e.left;
   if(k==='end'){complete=true;continue;}
   if(k==='sub'){
    if(!court.includes(n)||court.includes(a)){
     flag(stamp(left)+' · Check #'+n+' out, #'+a+' in');
     court=[];
    }else{
     person(n).subOut++;person(a).subIn++;
     court[court.indexOf(n)]=a;newStint();
    }
    continue;
   }
   if(rotation.has(k))continue;
   const ours=e.side==='us',team=ours?us:opp,prev=used(team);
   add(team,k);
   if(a)team.ast++;
   if(ours){
    if(n)add(person(n),k);
    else if(!['kill','stop','floor','pass','charge'].includes(k))unassigned++;
    if(a)person(a).ast++;
    for(const id of [n,a])if(id&&court.length&&!court.includes(id))
     flag(stamp(left)+' · #'+id+' appears off court');
   }
   const pts=scores[k]||0;
   if(court.length===5){
    stint[e.side]+=pts;
    for(const id of court){
     const p=person(id);
     if(k==='orb'||k==='drb'){
      if((k==='orb')===ours)p.orbCh++;else p.drbCh++;
     }
     if(ours&&pts>=2&&n!==id)p.mates++;
     if(ours){p.pfOn+=pts;p.usesOn+=used(team)-prev;}
     else p.paOn+=pts;
    }
   }
  }
  periods.push({q,left,complete,court,us:us.pts-before[0],opp:opp.pts-before[1]});
  if(q<lastQ&&!complete)flag('Missing end of period');
 }
 const players=[...people.values()].sort((a,b)=>+a.id- +b.id||a.id.localeCompare(b.id));
 const clean=!issues.length;
 const finished=clean&&lastQ>=4&&periods.every(p=>p.complete);
 for(const p of players){
  if(!clean)continue;
  p.off=time-p.sec;
  p.pm=p.pfOn-p.paOn;
  p.offPm=us.pts-opp.pts-p.pm;
  if(p.sec)p.per32=p.pts*1920/p.sec;
  if(p.usesOn>0)p.usage=100*used(p)/p.usesOn;
  if(p.sec&&p.off)p.delta=1920*(p.pm/p.sec-p.offPm/p.off);
 }
 if(finished&&!pending&&!unassigned&&!players.some(p=>!p.sec&&Object.keys(blank()).some(k=>p[k])))
  estimateBPM(players,us,opp,time,positions);
 const kills=killReport(valid);
 us.kill=kills.totals.us;opp.kill=kills.totals.opp;
 return {players,us,opp,kills,time,stints:stints.filter(s=>s.start!==s.end||s.us||s.opp),
  issues,periods,clean,finished,unassigned};
}

// Tentative scoring can be seen even when no game clock was visible. Never
// make up clock values, assign people to a lineup or award minutes here.
export function projection(rows,killRows=rows,include){
 const us=blank(),opp=blank(),people=new Map();
 let unresolved=0;
 const person=id=>{
  if(!people.has(id))people.set(id,{id,...blank()});
  return people.get(id);
 };
 for(const {kind,side,n,a} of rows){
  if(rotation.has(kind))continue;
  if(!['us','opp'].includes(side)||!Object.hasOwn(kinds,kind)){unresolved++;continue;}
  const team=side==='us'?us:opp;
  add(team,kind);
  if(side==='us'&&jersey(n))add(person(n),kind);
  if(['two','three'].includes(kind)&&a&&a!==n){
   team.ast++;if(side==='us'&&jersey(a))person(a).ast++;
  }
 }
 const kills=killReport(killRows,include);
 us.kill=kills.totals.us;opp.kill=kills.totals.opp;
 return {us,opp,kills,unresolved,players:[...people.values()]};
}
