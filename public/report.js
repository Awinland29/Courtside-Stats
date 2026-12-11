'use strict';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const room=params.get('room')||'';
const key=params.get('key')||'';
let data=null,selectedGameId='';
const tags=['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','On the Floor','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other'];
const primary=['Missed Open Pass','Kill','Charge Taken','On the Floor'];
const tagTitles={'Missed Open Pass':'Missed passes','Kill':'Kills','Gap':'Gaps','Tag':'Tags','Deflection':'Deflections','Charge Taken':'Charges','On the Floor':'Floor Touches'};
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const pct=v=>v==null?'—':Number(v).toFixed(1)+'%';
const cell=(v)=>'<td>'+esc(v)+'</td>';
const statNames=[['PTS','pts'],['REB','reb'],['OREB','oreb'],['DREB','dreb'],['AST','ast'],['STL','stl'],['BLK','blk'],['TO','to'],['PF','pf']];
const good=(v)=>Number(v)||0;
const recordedCount=v=>v==null?'—':good(v);
const opponentCountMetric=(v,detail)=>({value:recordedCount(v),detail:v==null?'Not tracked for this game':detail,incomplete:v==null});
// Every report opens with the coach-requested eight metrics. Viewers may
// personalize which tiles appear, but cannot change the underlying stats.
const defaultOverview=['oppReb','turnovers','shotPct','efgPct','kills','charges','oppShotPct','oppEfgPct','ourFloor','oppFloor'];
const overviewConfig=[
 {id:'oppReb',label:'Opponent rebounds',make:g=>{
  const o=g.opponent||{};return {value:o.reb??'—',detail:'Offensive '+good(o.oreb)+' · Defensive '+good(o.dreb)};}},
 {id:'turnovers',label:'Turnovers',make:g=>({value:good(g.totals?.to),detail:'Our team turnovers'})},
 {id:'shotPct',label:'Shot % (FG%)',make:g=>{
  const t=g.totals||{};return {value:pct(t.fgPct),detail:good(t.fgm)+' made / '+good(t.fga)+' attempted'};}},
 {id:'efgPct',label:'eFG%',make:g=>{
  const t=g.totals||{};return {value:pct(t.efgPct),detail:'(FGM + 0.5 × 3PM) / FGA'};}},
 {id:'kills',label:'Kills',make:g=>({value:good(g.coach?.totals?.Kill),detail:'Coaching tags logged'})},
 {id:'charges',label:'Charges taken',make:g=>({value:good(g.coach?.totals?.['Charge Taken']),detail:'Coaching tags logged'})},
 {id:'oppShotPct',label:'Opponent Shot % (FG%)',make:g=>{
  const o=g.opponent||{};
  return {value:pct(o.fgPct),detail:o.shootingRecorded?'Recorded FG: '+good(o.fgm)+'/'+good(o.fga):'Missing opponent missed-shot data',incomplete:!o.shootingRecorded};}},
 {id:'oppEfgPct',label:'Opponent eFG%',make:g=>{
  const o=g.opponent||{};
  return {value:pct(o.efgPct),detail:o.shootingRecorded?'From '+good(o.fga)+' recorded field-goal attempts':'Missing opponent missed-shot data',incomplete:!o.shootingRecorded};}},
 {id:'points',label:'Points',make:g=>({value:good(g.totals?.pts),detail:'Our team scoring'})},
 {id:'rebounds',label:'Our rebounds',make:g=>({value:good(g.totals?.reb),detail:'Offensive '+good(g.totals?.oreb)+' · Defensive '+good(g.totals?.dreb)})},
 {id:'assists',label:'Assists',make:g=>({value:good(g.totals?.ast),detail:'Recorded player assists'})},
 {id:'steals',label:'Steals',make:g=>({value:good(g.totals?.stl),detail:'Our team steals'})},
 {id:'blocks',label:'Blocks',make:g=>({value:good(g.totals?.blk),detail:'Our team blocked shots'})},
 {id:'threePct',label:'3PT%',make:g=>({value:pct(g.totals?.threePct),detail:good(g.totals?.tpm)+'/'+good(g.totals?.tpa)+' three-pointers'})},
 {id:'ftPct',label:'FT%',make:g=>({value:pct(g.totals?.ftPct),detail:good(g.totals?.ftm)+'/'+good(g.totals?.fta)+' free throws'})},
 {id:'orebPct',label:'OREB%',make:g=>({value:pct(g.totals?.orebPct),detail:'Our offensive rebound rate'})},
 {id:'drebPct',label:'DREB%',make:g=>({value:pct(g.totals?.drebPct),detail:'Our defensive rebound rate'})},
 {id:'rebPct',label:'TRB%',make:g=>({value:pct(g.totals?.rebPct),detail:'Our share of both teams’ recorded rebounds'})},
 {id:'astPct',label:'AST%',make:g=>({value:pct(g.totals?.astPct),detail:'Assists / made field goals'})},
 {id:'oppKills',label:'Opponent kills',make:g=>opponentCountMetric(g.opponent?.kills,'Opponent coaching events')},
 {id:'oppCharges',label:'Opponent charges taken',make:g=>opponentCountMetric(g.opponent?.chargesTaken,'Opponent coaching events')},
 {id:'oppTo',label:'Opponent turnovers',make:g=>opponentCountMetric(g.opponent?.to,'Logged opponent turnovers')},
 {id:'ourFloor',label:'Our Floor Touches',make:g=>opponentCountMetric(g.coach?.floorTracked?g.coach?.totals?.['On the Floor']:null,'Coaching tags logged')},
 {id:'oppFloor',label:'Opponent Floor Touches',make:g=>opponentCountMetric(g.opponent?.onFloor,'Opponent hustle events')},
 {id:'oppFga',label:'Opponent FG attempts',make:g=>({value:good(g.opponent?.fga),detail:good(g.opponent?.fgm)+' made · attempts recorded'})}
];
const preferenceKey='courtsideCoachOverviewMetricsV2';
function loadOverviewPreference(){
 try{
  const saved=localStorage.getItem(preferenceKey);
  const previous=saved?null:JSON.parse(localStorage.getItem('courtsideCoachOverviewMetricsV1')||'null');
  const stored=saved?JSON.parse(saved):Array.isArray(previous)?[...previous,'ourFloor','oppFloor']:null;
  if(Array.isArray(stored)&&stored.length){
   const allowed=new Set(overviewConfig.map(x=>x.id));
   const result=[...new Set(stored)].filter(x=>allowed.has(x));
   if(result.length)return result;
  }
 }catch{}
 return [...defaultOverview];
}
let selectedOverview=loadOverviewPreference();
function saveOverviewPreference(){
 try{localStorage.setItem(preferenceKey,JSON.stringify(selectedOverview));}catch{}
}
function renderOverviewOptions(){
 $('coachOverviewOptions').innerHTML=overviewConfig.map(config=>
  '<label class="coach-overview-choice"><input type="checkbox" data-overview-id="'+esc(config.id)+'"'+
  (selectedOverview.includes(config.id)?' checked':'')+'><span>'+esc(config.label)+'</span></label>'
 ).join('');
}
function renderOverview(game){
 $('coachOverviewGrid').innerHTML=selectedOverview.map(id=>{
  const config=overviewConfig.find(x=>x.id===id);
  if(!config)return '';
  const metric=config.make(game);
  return '<div class="coach-overview-tile'+(metric.incomplete?' missing':'')+'">'+
   '<span class="coach-overview-title">'+esc(config.label)+'</span>'+
   '<strong class="coach-overview-value">'+esc(metric.value)+'</strong>'+
   '<small class="coach-overview-detail">'+esc(metric.detail)+'</small></div>';
 }).join('');
 const o=game.opponent||{},missing=!o.shootingRecorded;
 $('coachOverviewNote').textContent=missing?
  'Opponent shooting percentages are unavailable because missed opponent field goals have not been recorded. Earlier games tracked opponent makes without misses. Log or confirm ALL opponent made and missed attempts on film for reliable FG% and eFG%.':
  'Opponent shooting percentages use recorded made and missed field goals. They are only complete if every opponent shot attempt was tracked or verified on film.';
}
$('coachOverviewCustomize').addEventListener('click',()=>{
 const p=$('coachOverviewPreferences');
 p.hidden=!p.hidden;
 $('coachOverviewCustomize').setAttribute('aria-expanded',String(!p.hidden));
 if(!p.hidden)renderOverviewOptions();
});
$('coachOverviewOptions').addEventListener('change',event=>{
 const input=event.target.closest('[data-overview-id]');
 if(!input)return;
 const id=input.dataset.overviewId;
 if(input.checked&&!selectedOverview.includes(id))selectedOverview.push(id);
 if(!input.checked)selectedOverview=selectedOverview.filter(x=>x!==id);
 if(!selectedOverview.length){
  selectedOverview=[id];input.checked=true;
 }
 saveOverviewPreference();
 if(data?.games?.length)renderOverview(data.games.find(g=>g.id===selectedGameId)||data.games[0]);
});
$('coachOverviewReset').addEventListener('click',()=>{
 selectedOverview=[...defaultOverview];
 saveOverviewPreference();renderOverviewOptions();
 if(data?.games?.length)renderOverview(data.games.find(g=>g.id===selectedGameId)||data.games[0]);
});

function showError(message){
 $('errorMessage').hidden=false;
 $('errorMessage').textContent=message;
 $('reportBody').hidden=true;
}
function reportOpponentName(game){
 const name=[game.opponentName,typeof game.opponent==='string'?game.opponent:null,game.opponent?.name].find(v=>typeof v==='string'&&v.trim()&&v!=='[object Object]'&&v!=='Opponent');
 if(name)return name.trim();
 const label=String(game.label||'').trim();
 return label.match(/^vs\.?\s+(.+)$/i)?.[1]||'Opponent';
}
async function loadReport(){
 if(!/^[a-f0-9]{16}$/.test(room)||!key){showError('This report link is missing its access information. Ask the stat tracker to copy the Share with Coach link again.');return;}
 $('updatedLabel').textContent='Loading latest game reports…';
 $('errorMessage').hidden=true;
 try{
  const res=await fetch('/api/rooms/'+room+'/report?key='+encodeURIComponent(key),{cache:'no-store',headers:{Accept:'application/json'}});
  const body=await res.json();
  if(!res.ok)throw new Error(body.error||'Unable to load report');
  data=body;
  const games=data.games||[];
  if(!games.length){
   $('reportBody').hidden=true;
   $('updatedLabel').textContent='There are no recorded games to share yet.';
   return;
  }
  if(!games.some(g=>g.id===selectedGameId))selectedGameId=games[0].id;
  $('gamePicker').replaceChildren(...games.map(g=>{
   const op=new Option((g.date||'Undated')+' · vs '+reportOpponentName(g)+' · '+g.score.our+'–'+g.score.opp,g.id);
   return op;
  }));
  $('gamePicker').value=selectedGameId;
  $('reportBody').hidden=false;
  render();
 }catch(error){
  showError(error.message==='Invalid or expired report link'?'This share link is no longer valid. Ask the stat tracker for the current read-only link.':error.message);
  $('updatedLabel').textContent='Could not load this coach report.';
 }
}
function render(){
 const game=data?.games?.find(g=>g.id===selectedGameId);
 if(!game)return;
 const t=game.totals||{},players=game.players||[],coach=game.coach||{rows:[],totals:{},count:0};
 $('updatedLabel').textContent='Stats as recorded in Courtside · Refresh to see newer corrections';
 $('ourTeam').textContent=game.ourName||data.team||'Heritage Hall';
 $('otherTeam').textContent=reportOpponentName(game);
 $('finalScore').textContent=good(game.score?.our)+' – '+good(game.score?.opp);
 $('gameStatus').textContent=game.status||'Game totals';
 $('gameDate').textContent=game.date?new Date(game.date+'T12:00:00').toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'}):'Game date not set';
 $('gameNote').textContent=game.note||game.label||'';
 renderOverview(game);
 renderMatchup(game);renderPlayerLeaders(game);renderSeasonContext(game,data.games||[]);
 const stats=p=>[p.pts,p.reb,p.oreb,p.dreb,p.ast,p.stl,p.blk,p.to,p.pf,
   good(p.fgm)+'/'+good(p.fga),good(p.tpm)+'/'+good(p.tpa),
   good(p.ftm)+'/'+good(p.fta),pct(p.fgPct!=null?p.fgPct: (p.fga?100*p.fgm/p.fga:null))];
 const tableRow=(p,total=false)=>{
  const label=total?'TEAM TOTALS':'<span class="jersey">'+esc(p.jersey||'—')+'</span>'+esc(p.name);
  return '<tr><td>'+label+'</td>'+stats(p).map(cell).join('')+'</tr>';
 };
 $('playerRows').innerHTML=players.length?players.map(p=>tableRow(p)).join(''):'<tr><td colspan="14">No player stats recorded for this game.</td></tr>';
 $('teamRow').innerHTML=tableRow({...t,fgPct:t.fgPct,name:'TEAM TOTALS'},true);
 const mismatch=Number(t.pts)!==Number(game.score?.our);
 $('boxScoreNote').hidden=!mismatch;
 $('boxScoreNote').textContent=mismatch?'Player points reflect recorded box-score corrections. The scoreboard uses the recorded or final adjusted game score.':'';
 $('teamRates').innerHTML=[
  ['FG%',pct(t.fgPct)],['3PT%',pct(t.threePct)],['FT%',pct(t.ftPct)],
  ['OREB%',pct(t.orebPct)],['DREB%',pct(t.drebPct)],['TRB%',pct(t.rebPct)],['AST%',pct(t.astPct)]
 ].map(([label,value])=>'<div class="rate"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>').join('');
 $('rateNote').textContent='OREB% and DREB% show — when the corresponding opponent rebounds have not been recorded. TRB% = our rebounds divided by both teams’ recorded rebounds; unavailable when no opponent rebounds are logged. AST% = assists divided by made field goals.';
 $('coachTagCount').textContent=(coach.count||0)+' coaching tags';
 const counts=coach.totals||{},otherTags=tags.filter(type=>!primary.includes(type));
 const grouped=primary.map(type=>[tagTitles[type],type==='On the Floor'&&!coach.floorTracked?'—':good(counts[type])]);
 const otherSum=otherTags.reduce((n,type)=>n+good(counts[type]),0);
 $('tagSummary').innerHTML=grouped.map(([name,count])=>'<div class="tag-pill"><strong>'+esc(count)+'</strong><span>'+esc(name)+'</span></div>').join('');
 const detailed=otherTags.filter(type=>good(counts[type])>0).map(type=>type+': '+counts[type]);
 $('otherTagsNote').textContent=detailed.length?'Other coaching tags: '+detailed.join(' · '):'No additional coaching tags were recorded for this game.';
 document.title=(game.ourName||'Heritage Hall')+' vs '+reportOpponentName(game)+' | Courtside Coach Report';
}

// All analysis below is derived from the existing read-only report payload.
const nullable=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const percentage=(a,b)=>a!=null&&b!=null&&b>0?100*a/b:null;
const displayVal=(v,kind='count')=>v==null?'—':kind==='pct'?v.toFixed(1)+'%':kind==='avg'?v.toFixed(1):String(v);
const signed=(v,kind)=>v==null?'—':(v>0?'+':'')+(kind==='pct'?v.toFixed(1)+' pp':kind==='avg'?v.toFixed(1):String(v));
const ownShooting=g=>good(g.totals?.fga)+good(g.totals?.fta)>0;
const oppShooting=g=>!!g.opponent?.shootingRecorded;
const oppRebs=g=>good(g.opponent?.reb)>0;
const usableScore=g=>ownShooting(g)&&(good(g.score?.opp)>0||oppShooting(g));
function reportMetrics(g){
 const t=g.totals||{},o=g.opponent||{},c=g.coach||{},tags=c.totals||{};
 const shot=ownShooting(g),otherShot=oppShooting(g),rebs=oppRebs(g);
 const value=(v,ok=true)=>ok?nullable(v):null;
 const r=(name,a,b,kind='count',direction=1,note='')=>({name,a,b,kind,direction,note});
 const ownReb=good(t.reb),oppReb=good(o.reb);
 return [
 r('Points',value(g.score?.our,usableScore(g)),value(g.score?.opp,usableScore(g))),
 r('FG%',value(t.fgPct,shot),value(o.fgPct,otherShot),'pct'),
 r('eFG%',value(t.efgPct,shot),value(o.efgPct,otherShot),'pct'),
 r('3P%',value(t.threePct,shot),otherShot?percentage(nullable(o.tpm),nullable(o.tpa)):null,'pct'),
 r('FT%',value(t.ftPct,shot),otherShot&&good(o.fta)>good(o.ftm)?percentage(nullable(o.ftm),nullable(o.fta)):null,'pct',1,'Opponent FT% requires recorded misses.'),
 r('Total rebounds',value(t.reb,shot||ownReb>0),value(o.reb,rebs)),
 r('Offensive rebounds',value(t.oreb,shot||ownReb>0),value(o.oreb,rebs)),
 r('Defensive rebounds',value(t.dreb,shot||ownReb>0),value(o.dreb,rebs)),
 r('TRB%',value(t.rebPct,rebs),rebs?percentage(oppReb,ownReb+oppReb):null,'pct'),
 r('OREB%',value(t.orebPct),rebs&&ownReb>0?percentage(good(o.oreb),good(o.oreb)+good(t.dreb)):null,'pct'),
 r('DREB%',value(t.drebPct),rebs&&ownReb>0?percentage(good(o.dreb),good(o.dreb)+good(t.oreb)):null,'pct'),
 r('Turnovers',value(t.to,shot),value(o.to,shot), 'count',-1),
 r('Kills',value(tags.Kill,shot||good(c.count)>0),value(o.kills,shot||good(c.count)>0)),
 r('Charges taken',value(tags['Charge Taken'],shot||good(c.count)>0),value(o.chargesTaken,shot||good(c.count)>0)),
 r('Floor Touches',value(tags['On the Floor'],!!c.floorTracked),value(o.onFloor))
 ];
}
function matchupData(g){
 return reportMetrics(g).map(r=>({...r,edge:r.a==null||r.b==null?null:r.direction*(r.a-r.b)}));
}
function renderMatchup(g){
 const rows=matchupData(g);
 $('comparisonOur').textContent=g.ourName||'Our team';$('comparisonOpp').textContent=reportOpponentName(g);
 $('comparisonRows').innerHTML=rows.map(r=>'<tr><th scope="row">'+esc(r.name)+'</th><td class="our-col">'+esc(displayVal(r.a,r.kind))+'</td><td>'+esc(displayVal(r.b,r.kind))+'</td><td class="edge '+(r.edge==null?'unknown':r.edge>0?'positive':r.edge<0?'negative':'neutral')+'">'+esc(signed(r.edge,r.kind))+'</td></tr>').join('');
 const highlights=['eFG%','Total rebounds','Turnovers','Kills'].map(name=>rows.find(r=>r.name===name)).filter(r=>r&&r.edge!=null);
 $('matchupHighlights').innerHTML=highlights.map(r=>'<div><span>'+esc(r.name==='Turnovers'?'Turnover margin':r.name+' edge')+'</span><strong class="'+(r.edge>0?'positive':r.edge<0?'negative':'neutral')+'">'+esc(signed(r.edge,r.kind))+'</strong></div>').join('');
 $('comparisonNote').textContent='Positive advantage favors Heritage Hall (fewer turnovers is better). Percentage differences are percentage points. A dash means data is unavailable or insufficient; recorded opponent shooting is not assumed complete. '+(!ownShooting(g)?'This game has no recorded team shot attempts; its scoring and turnover comparisons are suppressed.':'');
}
function leaders(g){
 const p=g.players||[];
 return [['Points','pts'],['Rebounds','reb'],['Assists','ast'],['Steals','stl'],['Blocks','blk']].map(([name,k])=>{
  const max=Math.max(0,...p.map(x=>good(x[k])));
  return {name,value:max,players:max>0?p.filter(x=>good(x[k])===max).map(x=>x.name):[]};
 }).filter(x=>x.value>0);
}
function renderPlayerLeaders(g){
 $('playerLeaders').innerHTML=leaders(g).map(x=>'<div><span>'+esc(x.name)+' leader'+(x.players.length>1?'s':'')+'</span><strong>'+esc(x.value)+'</strong><small>'+esc(x.players.join(' / '))+'</small></div>').join('');
}
function seasonContext(g,games){
 const previous=games.filter(x=>x.id!==g.id&&x.status==='Final'&&x.date&&g.date&&x.date<g.date);
 const recordGames=previous.filter(usableScore);
 const wins=recordGames.filter(x=>x.score.our>x.score.opp).length,losses=recordGames.filter(x=>x.score.our<x.score.opp).length;
 const avg=(label,get,valid)=>{const sample=previous.filter(valid).map(get).filter(x=>nullable(x)!=null);const current=valid(g)?nullable(get(g)):null;return {label,current,baseline:sample.length?sample.reduce((a,b)=>a+b,0)/sample.length:null,gp:sample.length,kind:'avg'};};
 const rate=(label,num,den,valid)=>{const sample=previous.filter(x=>valid(x)&&den(x)>0);return {label,current:valid(g)?percentage(num(g),den(g)):null,baseline:sample.length?percentage(sample.reduce((a,x)=>a+num(x),0),sample.reduce((a,x)=>a+den(x),0)):null,gp:sample.length,kind:'pct'};};
 const t=x=>x.totals||{},o=x=>x.opponent||{},tags=x=>x.coach?.totals||{};
 const coach=x=>ownShooting(x)||good(x.coach?.count)>0;
 const rows=[
 avg('Points scored',x=>nullable(x.score?.our),usableScore),avg('Points allowed',x=>nullable(x.score?.opp),usableScore),
 rate('FG%',x=>good(t(x).fgm),x=>good(t(x).fga),ownShooting),
 rate('eFG%',x=>good(t(x).fgm)+.5*good(t(x).tpm),x=>good(t(x).fga),ownShooting),
 rate('3P%',x=>good(t(x).tpm),x=>good(t(x).tpa),ownShooting),
 rate('FT%',x=>good(t(x).ftm),x=>good(t(x).fta),ownShooting),
 avg('Rebounds',x=>nullable(t(x).reb),x=>ownShooting(x)||good(t(x).reb)>0),
 rate('TRB%',x=>good(t(x).reb),x=>good(t(x).reb)+good(o(x).reb),oppRebs),
 avg('Turnovers',x=>nullable(t(x).to),ownShooting),
 avg('Assists',x=>nullable(t(x).ast),ownShooting),
 avg('Kills',x=>nullable(tags(x).Kill),coach),
 avg('Charges taken',x=>nullable(tags(x)['Charge Taken']),coach),
 avg('Missed open passes',x=>nullable(tags(x)['Missed Open Pass']),coach),
 avg('Floor Touches',x=>nullable(tags(x)['On the Floor']),x=>!!x.coach?.floorTracked)
 ];
 return {previous:previous.length,wins,losses,recordCount:recordGames.length,rows};
}
function renderSeasonContext(g,games){
 const s=seasonContext(g,games);
 $('seasonSample').textContent=s.previous+' previous final game'+(s.previous===1?'':'s');
 $('seasonRecord').textContent=s.recordCount?'Previous record: '+s.wins+'–'+s.losses+' · '+s.recordCount+' games with usable scores':'No earlier completed games with usable scores.';
 $('seasonContextRows').innerHTML=s.rows.map(r=>'<tr><th scope="row">'+esc(r.label)+'</th><td class="our-col">'+esc(displayVal(r.current,r.kind==='pct'?'pct':'count'))+'</td><td>'+esc(displayVal(r.baseline,r.kind))+'</td><td>'+r.gp+'/'+s.previous+'</td></tr>').join('');
}

$('gamePicker').addEventListener('change',e=>{selectedGameId=e.target.value;render();});
$('refreshBtn').addEventListener('click',loadReport);
$('printBtn').addEventListener('click',()=>window.print());
loadReport();
