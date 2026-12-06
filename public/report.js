'use strict';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const room=params.get('room')||'';
const key=params.get('key')||'';
let data=null,selectedGameId='';
const tags=['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other'];
const primary=['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken'];
const tagTitles={'Missed Open Pass':'Missed passes','Kill':'Kills','Gap':'Gaps','Tag':'Tags','Deflection':'Deflections','Charge Taken':'Charges'};
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const pct=v=>v==null?'—':Number(v).toFixed(1)+'%';
const cell=(v)=>'<td>'+esc(v)+'</td>';
const statNames=[['PTS','pts'],['REB','reb'],['OREB','oreb'],['DREB','dreb'],['AST','ast'],['STL','stl'],['BLK','blk'],['TO','to'],['PF','pf']];
const good=(v)=>Number(v)||0;
function showError(message){
 $('errorMessage').hidden=false;
 $('errorMessage').textContent=message;
 $('reportBody').hidden=true;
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
   const op=new Option((g.date||'Undated')+' · vs '+(g.opponent||'Opponent')+' · '+g.score.our+'–'+g.score.opp,g.id);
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
 $('otherTeam').textContent=game.opponent||'Opponent';
 $('finalScore').textContent=good(game.score?.our)+' – '+good(game.score?.opp);
 $('gameStatus').textContent=game.status||'Game totals';
 $('gameDate').textContent=game.date?new Date(game.date+'T12:00:00').toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'}):'Game date not set';
 $('gameNote').textContent=game.note||game.label||'';
 $('summaryMetrics').innerHTML=[
  ['TEAM POINTS',t.pts],['REBOUNDS',t.reb],['ASSISTS',t.ast],
  ['STEALS',t.stl],['FIELD GOALS',good(t.fgm)+' / '+good(t.fga)]
 ].map(([label,value])=>'<div class="metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>').join('');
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
  ['OREB%',pct(t.orebPct)],['DREB%',pct(t.drebPct)],['AST%',pct(t.astPct)]
 ].map(([label,value])=>'<div class="rate"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>').join('');
 $('rateNote').textContent='OREB% and DREB% show — when the corresponding opponent rebounds have not been recorded. AST% = assists divided by made field goals.';
 $('coachTagCount').textContent=(coach.count||0)+' coaching tags';
 const counts=coach.totals||{},otherTags=tags.filter(type=>!primary.includes(type));
 const grouped=primary.map(type=>[tagTitles[type],good(counts[type])]);
 const otherSum=otherTags.reduce((n,type)=>n+good(counts[type]),0);
 $('tagSummary').innerHTML=[...grouped,['Other',otherSum]].map(([name,count])=>'<div class="tag-pill"><strong>'+esc(count)+'</strong><span>'+esc(name)+'</span></div>').join('');
 const countFor=(row,type)=>good(row.counts?.[type]);
 const coachLine=(row)=>'<tr>'+cell(row.name)+primary.map(type=>cell(countFor(row,type))).join('')+
   cell(otherTags.reduce((n,type)=>n+countFor(row,type),0))+cell(row.total)+'</tr>';
 $('coachRows').innerHTML=(coach.rows||[]).length?coach.rows.map(coachLine).join(''):'<tr><td colspan="9">No coaching tags entered for this game yet.</td></tr>';
 $('coachTotal').innerHTML=coachLine({name:'TEAM TOTALS',counts,total:coach.count||0});
 const detailed=otherTags.filter(type=>good(counts[type])>0).map(type=>type+': '+counts[type]);
 $('otherTagsNote').textContent=detailed.length?'Other coaching tags: '+detailed.join(' · '):'This report includes all coaching tags logged for the selected game.';
 document.title=(game.ourName||'Heritage Hall')+' vs '+(game.opponent||'Opponent')+' | Courtside Coach Report';
}
$('gamePicker').addEventListener('change',e=>{selectedGameId=e.target.value;render();});
$('refreshBtn').addEventListener('click',loadReport);
$('printBtn').addEventListener('click',()=>window.print());
loadReport();
