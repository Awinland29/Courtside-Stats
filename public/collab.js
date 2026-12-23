/* Courtside Live Collab - separate box-score snapshots and atomic coach events. */
(() => {
'use strict';
const $c = id => document.getElementById(id);
const deep = o => JSON.parse(JSON.stringify(o));
const sessionKey = 'courtsideSharedSessionV8';
const basePersist = persist;
const baseRender = render;
let shared = null, applying = false, dirty = false, busy = false, uploadTimer = null;
let version = -1, coachEvents = {}, selectedCoachType = '', queue = [], stream = null, lastFetchAt = 0, hydrated = false, lastSignature = '';
let supportEvents={},supportQueue=[],selectedSupportType='',sendingSupport=false;
let supportInFlight=null,coachInFlight=null;
let supportAssistedMode='',supportScorer=''; 
const fields = ['ourName','oppName','date','period','clock'];
const labels = ['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','On the Floor','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other'];
const boxCoachLabels = ['Missed Open Pass','Kill','Charge Taken','On the Floor'];
const countLabels = [['Missed Open Pass','Missed pass'],['Kill','Kills'],['Gap','Gaps'],['Tag','Tags'],['Deflection','Deflections'],['Charge Taken','Charges'],['On the Floor','Floor Touches']];
const supportConfig=[
 ['Offensive Rebound','Our offensive rebound','ours','Rebounds'],
 ['Defensive Rebound','Our defensive rebound','ours','Rebounds'],
 ['Opponent Offensive Rebound','Opp. offensive rebound','opp','Rebounds'],
 ['Opponent Defensive Rebound','Opp. defensive rebound','opp','Rebounds'],
 ['Steal','Steal','ours','Defense'],
 ['Block','Block','ours','Defense'],
 ['Foul','Personal foul','ours','Defense'],
 ['2PT Made','Made 2','ours','Offense (optional)'],
 ['3PT Made','Made 3','ours','Offense (optional)'],
 ['FT Made','Made FT','ours','Offense (optional)'],
 ['2PT Missed','Missed 2','ours','Offense (optional)'],
 ['3PT Missed','Missed 3','ours','Offense (optional)'],
 ['FT Missed','Missed FT','ours','Offense (optional)'],
 ['Turnover','Turnover','ours','Offense (optional)'],
 ['Assist','Assist (manual)','ours','Offense (optional)'],
 ['Opponent Kill','Opp. kill','opp','Opponent coach tags'],
 ['Opponent Charge Taken','Opponent draws charge','opp','Opponent coach tags'],
 ['Opponent On the Floor','Opp. floor touches','opp','Opponent coach tags']
];
const supportTypeMeta=Object.fromEntries(supportConfig.map(([type,label,who,group])=>[type,{label,who,group}]));
const supportPoints={'2PT Made':2,'3PT Made':3,'FT Made':1,'Opponent FT Made':1,'Opponent 2PT Made':2,'Opponent 3PT Made':3};
const holder = document.querySelector('header .row');
const badge = document.createElement('div');badge.id='collabBadge';badge.textContent='Offline · Local only';
const launch = document.createElement('button');launch.id='collabLaunch';launch.textContent='↗ Share live';
if(holder){holder.prepend(launch);holder.prepend(badge);}
const panel = document.createElement('div');panel.className='collab-overlay';panel.id='collabOverlay';panel.hidden=true;
panel.innerHTML=`<div class="collab-modal" role="dialog" aria-modal="true" aria-label="Live collaboration"><button class="collab-close" id="collabClose">✕</button><h2>Two-person game tracking</h2><p>Track the same game on two devices. You record <b>box-score stats</b> while another student records <b>coach stats</b>. Each person has their own live view.</p><div id="collabModalBody"></div></div>`;
document.body.append(panel);
const coachNav=document.createElement('button');coachNav.setAttribute('data-view','collabCoachView');coachNav.textContent='◎ Coach Live';coachNav.setAttribute('data-coach-nav','');coachNav.style.display='none';document.querySelector('nav')?.append(coachNav);
// Existing nav handlers were installed earlier. Register only the new nav button.
coachNav.addEventListener('click',()=>{document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===coachNav));document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id==='collabCoachView'));refreshCoach();});
const coachView=document.createElement('section');coachView.id='collabCoachView';coachView.className='view';
coachView.innerHTML=`<div class="coach-hero"><div><div style="font-size:10px;letter-spacing:.18em;color:#edcd83;font-weight:900">HERITAGE HALL · LIVE COACH TRACKING</div><h2 id="collabMatch">Waiting for game…</h2><p id="collabPeriod">Waiting for scoreboard sync</p></div><div class="coach-score" id="collabScore">0 – 0</div></div><div class="coach-layout"><div class="coach-main"><h2 class="coach-title">What happened?</h2><div class="coach-sub">Tap a coaching stat once to record it for the team. Player selection is only needed for individual box-score stats.</div><div class="coach-action-grid" id="collabActions"></div><div class="coach-pick" id="collabPicker" hidden><h3 id="collabPickLabel">Choose a player</h3><input id="collabSearch" type="search" placeholder="Search player or jersey"><div class="coach-player-grid" id="collabPlayers"></div></div><div class="coach-actionbar"><span class="coach-sync" id="collabStatus">Connected</span><button id="collabDownload">Download coach CSV</button></div></div><div class="coach-side"><h2 class="coach-title">Coach report</h2><div class="coach-sub">Live totals for your tracked plays</div><div class="coach-totals" id="collabTotals"></div><div class="coach-my-log-head"><div><h3>My Play Log</h3><small id="collabMyPlayCount">0 plays recorded</small></div><button type="button" id="collabUndo" aria-label="Undo my latest play">↶ Undo latest</button></div><input type="search" id="collabMyPlaySearch" class="coach-my-log-search" placeholder="Search my plays or players…" aria-label="Search my plays"><div id="collabEventList" class="coach-list coach-all-my-plays"></div></div></div>`;
document.querySelector('main').append(coachView);

// The Coach Live sidebar displays every entry from this operator.
$c('collabMyPlaySearch').addEventListener('input',()=>renderCoachSideLog());

// Coach dashboard: all visualizations are read-only. The coach key cannot PUT /box.
const coachDashNav=document.createElement('button');
coachDashNav.type='button';coachDashNav.textContent='▦ Stats Dashboard';
coachDashNav.setAttribute('data-view','collabCoachDashboard');
coachDashNav.setAttribute('data-coach-nav','');
coachDashNav.style.display='none';document.querySelector('nav')?.append(coachDashNav);
const coachDash=document.createElement('section');
coachDash.id='collabCoachDashboard';coachDash.className='view coach-watch';
coachDash.innerHTML=[
 '<div class="coach-watch-hero"><div><small>HERITAGE HALL · LIVE STATS</small><h2 id="coachWatchTitle">Live dashboard</h2><p id="coachWatchContext">Box score · Coach view</p></div><div class="coach-watch-score" id="coachWatchScore">0 – 0</div></div>',
 '<div class="coach-watch-banner"><strong>View only</strong> Stats update as the box-score operator tracks them. Use Coach Live to record your coaching tags.</div>',
 '<div class="coach-watch-tabs"><button type="button" data-watch-tab="game" class="active">Game box score</button><button type="button" data-watch-tab="season">Season stats</button><button type="button" data-watch-tab="log">Play-by-play</button></div>',
 '<div class="coach-watch-panel" data-watch-panel="game">',
 '<div class="coach-watch-heading"><h2>Game box score</h2><div><label for="coachWatchGame">Select game</label><select id="coachWatchGame"><option value="__current__">Current live game</option></select></div></div>',
 '<div class="coach-watch-metrics" id="coachWatchGameMetrics"></div><div class="tablewrap"><table class="coach-watch-table"><thead><tr><th>Player</th><th>PTS</th><th>OREB</th><th>DREB</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th><th>FGM/A</th><th>3PM/A</th><th>FTM/A</th><th>FG%</th><th>3PT%</th><th>FT%</th><th>eFG%</th><th>TS%</th></tr></thead><tbody id="coachWatchGameRows"></tbody><tfoot id="coachWatchGameTotal"></tfoot></table></div>',
 '<p class="coach-watch-note">Rebound percentages require the opponent rebound counts. A dash means not enough rebound data. Team totals include postgame box-score corrections.</p></div>',
 '<div class="coach-watch-panel" data-watch-panel="season" hidden>',
 '<div class="coach-watch-heading"><h2>Season team & player stats</h2><span id="coachWatchGameCount"></span></div>',
 '<div class="coach-watch-metrics" id="coachWatchSeasonMetrics"></div>',
 '<div class="tablewrap"><table class="coach-watch-table"><thead><tr><th>Player</th><th>GP</th><th>PTS</th><th>PPG</th><th>REB</th><th>RPG</th><th>AST</th><th>APG</th><th>STL</th><th>BLK</th><th>TO</th><th>FGM/A</th><th>FG%</th><th>3PM/A</th><th>3PT%</th><th>FTM/A</th><th>FT%</th></tr></thead><tbody id="coachWatchSeasonRows"></tbody><tfoot id="coachWatchSeasonTotal"></tfoot></table></div>',
 '<div class="coach-watch-heading"><h3>Saved games</h3></div><div id="coachWatchGames"></div><p class="coach-watch-note">Season totals are weighted from all saved games, not averages of game percentages.</p></div>',
 '<div class="coach-watch-panel" data-watch-panel="log" hidden>',
 '<div class="coach-watch-heading"><h2>Play-by-play</h2><span id="coachWatchLogTitle">Current game</span></div>',
 '<div class="tablewrap"><table class="coach-watch-table"><thead><tr><th>#</th><th>Q</th><th>Clock</th><th>Side</th><th>Player</th><th>Event</th><th>PTS</th><th>Passer / related</th></tr></thead><tbody id="coachWatchLogRows"></tbody></table></div></div>'
].join('');
document.querySelector('main').append(coachDash);
let coachWatchGameId='__current__';
let coachWatchTab='game';
function showCoachDashboard(){
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b===coachDashNav));
 document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v===coachDash));
 refreshCoach();
}
coachDashNav.addEventListener('click',showCoachDashboard);
coachDash.querySelector('.coach-watch-tabs').addEventListener('click',e=>{
 const b=e.target.closest('[data-watch-tab]');
 if(!b)return;
 coachWatchTab=b.dataset.watchTab;
 coachDash.querySelectorAll('[data-watch-tab]').forEach(x=>x.classList.toggle('active',x.dataset.watchTab===coachWatchTab));
 coachDash.querySelectorAll('[data-watch-panel]').forEach(x=>x.hidden=x.dataset.watchPanel!==coachWatchTab);
 renderCoachWatch();
});
$c('coachWatchGame').addEventListener('change',e=>{coachWatchGameId=e.target.value;renderCoachWatch();});
$c('coachWatchGames').addEventListener('click',e=>{
 const b=e.target.closest('[data-watch-game]');if(!b)return;
 coachWatchGameId=b.dataset.watchGame;coachWatchTab='game';showCoachDashboard();
 coachDash.querySelector('[data-watch-tab="game"]').click();
});
function watchPercent(n,d){return d>0?(100*n/d).toFixed(1)+'%':'—';}
function watchStat(label,value,subtitle){
 return '<div class="coach-watch-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</div>';
}
function watchRow(values,total){
 return '<tr'+(total?' class="coach-watch-total"':'')+'>'+values.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>';
}
function watchGame(){
 const saved=coachWatchGameId==='__current__'?null:season.find(g=>g.id===coachWatchGameId&&sameSchoolSeasonProfile(g.rosterName)===sameSchoolSeasonProfile(activeRosterName));
 return saved?{...saved,isLive:false}:{id:activeGameId,events,roster,boxOverrides,score:calcScore(),ourName:$c('ourName').value,opponent:$c('oppName').value,period:$c('period').value,clock:$c('clock').value,date:$c('date').value,isLive:true};
}
function watchPlayerLine(p){
 return [p.name,p.pts,p.oreb,p.dreb,p.reb,p.ast,p.stl,p.blk,p.to,p.pf,p.fgm+'/'+p.fga,p.tpm+'/'+p.tpa,p.ftm+'/'+p.fta,watchPercent(p.fgm,p.fga),watchPercent(p.tpm,p.tpa),watchPercent(p.ftm,p.fta),watchPercent(p.fgm+.5*p.tpm,p.fga),watchPercent(p.pts,2*(p.fga+.44*p.fta))];
}
// Shared live/saved box-score detail. Player tags and opponent team events are kept separate.
function legacyOpponentUnknown(g){
 const n=[g.opponent,g.label,g.note].join(' ');
 return (g.date==='2026-12-04'&&/\bwewoka\b/i.test(n))||(g.date==='2026-12-05'&&/\bcarl\s+albert\b/i.test(n));
}
function liveExtraHtml(g,team){
 const plays=g.events||[], tagsById=new Map();
 for(const e of plays)if(e.team==='Our Team'&&labels.includes(e.type))tagsById.set(String(e.id),e);
 for(const e of coachTagRows(g.id))tagsById.set(String(e.id),e);
 const tags=[...tagsById.values()],opp=plays.filter(e=>e.team==='Opponent');
 const count=(list,type)=>list.filter(e=>e.type===type).length;
 const tagCount=type=>count(tags,type);
 const floorKnown=String(g.date||'')>='2026-12-10'||tagCount('On the Floor')>0;
 const oppFloor=count(opp,'Opponent On the Floor');
 const oppFloorKnown=String(g.date||'')>='2026-12-10'||oppFloor>0;
 const old=legacyOpponentUnknown(g), historicalCount=type=>old?'—':count(opp,type);
 const fgm=count(opp,'Opponent 2PT Made')+count(opp,'Opponent 3PT Made');
 const tpm=count(opp,'Opponent 3PT Made'),tpa=tpm+count(opp,'Opponent 3PT Missed');
 const fga=fgm+count(opp,'Opponent 2PT Missed')+count(opp,'Opponent 3PT Missed');
 const ftm=count(opp,'Opponent FT Made'),fta=ftm+count(opp,'Opponent FT Missed');
 const recorded=fga>fgm;
 const reb=opponentReboundCounts(plays),rates=teamRateData(team,reb);
 const rows=[
 ['Points',team.pts,g.score?.opp??opp.reduce((n,e)=>n+(Number(e.points)||0),0)],
 ['FGM/A',team.fgm+'/'+team.fga,recorded?fgm+'/'+fga:fgm+'/—'],
 ['FG%',watchPercent(team.fgm,team.fga),recorded?watchPercent(fgm,fga):'—'],
 ['eFG%',watchPercent(team.fgm+.5*team.tpm,team.fga),recorded?watchPercent(fgm+.5*tpm,fga):'—'],
 ['3PM/A',team.tpm+'/'+team.tpa,recorded?tpm+'/'+tpa:tpm+'/—'],
 ['3PT%',watchPercent(team.tpm,team.tpa),recorded?watchPercent(tpm,tpa):'—'],
 ['FTM/A',team.ftm+'/'+team.fta,recorded?ftm+'/'+fta:ftm+'/—'],
 ['FT%',watchPercent(team.ftm,team.fta),recorded?watchPercent(ftm,fta):'—'],
 ['TS%',watchPercent(team.pts,2*(team.fga+.44*team.fta)),'—'],
 ['Offensive rebounds',team.oreb,reb.oreb],['Defensive rebounds',team.dreb,reb.dreb],['Total rebounds',team.reb,reb.oreb+reb.dreb],
 ['OREB%',rates.oreb,watchPercent(reb.oreb,reb.oreb+team.dreb)],['DREB%',rates.dreb,watchPercent(reb.dreb,reb.dreb+team.oreb)],['TRB%',rates.reb,rates.reb==='—'?'—':watchPercent(reb.oreb+reb.dreb,team.oreb+team.dreb+reb.oreb+reb.dreb)],
 ['Assists',team.ast,'—'],['AST%',rates.ast,'—'],['Steals',team.stl,'—'],['Blocks',team.blk,'—'],['Turnovers',team.to,historicalCount('Opponent Turnover')],['Personal fouls',team.pf,'—'],
 ...boxCoachLabels.map(type=>[type==='Charge Taken'?'Charges drawn (defense)':statDisplayName(type),type==='On the Floor'&&!floorKnown?'—':tagCount(type),type==='Kill'?historicalCount('Opponent Kill'):type==='Charge Taken'?historicalCount('Opponent Charge Taken'):type==='On the Floor'?(oppFloorKnown?oppFloor:'—'):'—'])
 ];
 return '<h3>All team &amp; opponent stats</h3><p class="muted">Live team coaching and box-score totals. — = unavailable or not tracked.</p><div class="tablewrap"><table class="coach-watch-table live-extra-table"><thead><tr><th>Stat</th><th>'+esc(g.ourName||'Heritage Hall')+'</th><th>'+esc(g.opponent||'Opponent')+'</th></tr></thead><tbody>'+rows.map(row=>watchRow(row)).join('')+'</tbody></table></div>';
}
const ownerCoachSummary=document.createElement('div');ownerCoachSummary.className='card';ownerCoachSummary.id='ownerCoachSummary';document.querySelector('#box .box-card').after(ownerCoachSummary);
function coachSummaryHtml(g){
 const plays=new Map((g.events||[]).map(e=>[String(e.id),e]));for(const e of supportRows(g.id))plays.set(String(e.id),e);
 const own=new Map([...plays.values()].filter(e=>e.team==='Our Team'&&boxCoachLabels.includes(e.type)).map(e=>[String(e.id),e]));for(const e of coachTagRows(g.id))own.set(String(e.id),e);
 const rows=boxCoachLabels.map(type=>{const n=[...own.values()].filter(e=>e.type===type).length;const oppType=type==='Missed Open Pass'?null:'Opponent '+type;const o=[...plays.values()].filter(e=>e.team==='Opponent'&&e.type===oppType).length;const floor=type==='On the Floor';return [type==='Charge Taken'?'Charges drawn (defense)':statDisplayName(type),floor&&g.date<'2026-12-10'&&!n?'—':n,!oppType||(floor&&g.date<'2026-12-10'&&!o)||(!floor&&legacyOpponentUnknown(g)&&!o)?'—':o];});
 return '<h2>Coach stats</h2><div class="tablewrap"><table><thead><tr><th>Stat</th><th>'+esc(g.ourName||'Heritage Hall')+'</th><th>'+esc(g.opponent||'Opponent')+'</th></tr></thead><tbody>'+rows.map(row=>watchRow(row)).join('')+'</tbody></table></div>';
}
const ownerExtra=document.createElement('div');ownerExtra.id='ownerLiveExtra';ownerExtra.className='card live-extra-stats';document.getElementById('box').append(ownerExtra);
const watchExtra=document.createElement('div');watchExtra.id='coachWatchExtra';watchExtra.className='live-extra-stats';document.getElementById('coachWatchGameRows').closest('.tablewrap').after(watchExtra);
const ownerTeamSeason=document.createElement('div');ownerTeamSeason.id='ownerTeamSeason';ownerTeamSeason.className='card season-team-dashboard';$c('seasonSummary').after(ownerTeamSeason);
const partnerTeamSeason=document.createElement('div');partnerTeamSeason.id='partnerTeamSeason';partnerTeamSeason.className='season-team-dashboard';$c('coachWatchSeasonMetrics').after(partnerTeamSeason);
function advancedPanel(anchor,id,after=true){
 const panel=document.createElement('details');panel.className='advanced-analytics card';panel.id=id;
 panel.innerHTML='<summary>Advanced analytics <span>Optional · calculated from existing stats</span></summary><div class="advanced-analytics-content"></div>';
 if(after)anchor.after(panel);else anchor.append(panel);
 return panel.querySelector('.advanced-analytics-content');
}
const advOwnerGame=advancedPanel(ownerExtra,'advOwnerGame'),advPartnerGame=advancedPanel(watchExtra,'advPartnerGame');
const advOwnerSeason=advancedPanel(ownerTeamSeason,'advOwnerSeason'),advPartnerSeason=advancedPanel(partnerTeamSeason,'advPartnerSeason');
function renderAdvancedAnalytics(node,games){
 if(!window.CourtsideAdvanced)return;
 window.CourtsideAdvanced.mount(node,games,g=>Object.values(calculateStats(g.events||[],g.roster||roster,g.boxOverrides||{}).b),gamePlayerActive,g=>coachTagRows(g.id));
}
let teamSeasonSignature='';
function renderTeamSeasonDashboard(){
 if(!window.CourtsideTeamSeason)return;
 const games=visibleGames();
 const tags=Object.fromEntries(games.map(g=>[g.id,coachTagRows(g.id)]));
 // Do not recompute the dashboard merely because the sync poll repeats.
 const signature=JSON.stringify([activeRosterName,games.map(g=>[g.id,g.date,g.opponent,g.status,g.score,g.finalScoreOverride,g.events,g.roster,g.boxOverrides]),tags]);
 if(signature===teamSeasonSignature)return;
 const result=window.CourtsideTeamSeason.build(games,g=>teamFromPlayers(Object.values(calculateStats(g.events||[],g.roster||roster,g.boxOverrides||{}).b)),g=>tags[g.id]||[]);
 const html=window.CourtsideTeamSeason.render(result,activeRosterName);
 ownerTeamSeason.innerHTML=html;partnerTeamSeason.innerHTML=html;teamSeasonSignature=signature;
 renderAdvancedAnalytics(advOwnerSeason,games);renderAdvancedAnalytics(advPartnerSeason,games);
}

function renderCoachWatch(){
 if(shared?.role!=='coach')return;
 const g=watchGame();
 const playersByName=calculateStats(g.events||[],g.roster||roster,g.boxOverrides||{}).b;
 const players=(g.roster||roster).map(r=>playersByName[r[0]]).filter(Boolean);
 const team=teamFromPlayers(players);
 const opp=opponentReboundCounts(g.events||[]);
 const rates=teamRateData(team,opp);
 const score=g.score||calcScore();
 $c('coachWatchTitle').textContent=(g.ourName||activeRosterName)+' vs '+(g.opponent||'Opponent');
 $c('coachWatchContext').textContent=(g.isLive?'Live game totals':'Saved game totals')+' · '+(g.date||'');
 $c('coachWatchScore').textContent=score.our+' – '+score.opp;
 const options=[['__current__','Current game · '+($c('oppName').value||'Opponent')]].concat(season.filter(x=>x.id!==activeGameId&&sameSchoolSeasonProfile(x.rosterName)===sameSchoolSeasonProfile(activeRosterName)).map(x=>[x.id,(x.date||'')+' · '+(x.opponent||x.label||'Opponent')]));
 const picker=$c('coachWatchGame'),signature=JSON.stringify(options);
 if(picker.dataset.signature!==signature){picker.replaceChildren(...options.map(x=>new Option(x[1],x[0])));picker.dataset.signature=signature;}
 if(!options.some(x=>x[0]===coachWatchGameId))coachWatchGameId='__current__';
 picker.value=coachWatchGameId;
 $c('coachWatchGameMetrics').innerHTML=[
  watchStat('Team points',team.pts,'From player box scores'),
  watchStat('Rebounds',team.reb),watchStat('Assists',team.ast),
  watchStat('FGM/A',team.fgm+'/'+team.fga),
  watchStat('OREB%',rates.oreb,'Our OREB / (our OREB + opp DREB)'),
  watchStat('DREB%',rates.dreb,'Our DREB / (our DREB + opp OREB)'),
  watchStat('TRB%',rates.reb,'Our total rebounds / combined team and opponent rebounds'),
  watchStat('AST%',rates.ast,'Assists / made field goals')
 ].join('');
 $c('coachWatchGameRows').innerHTML=players.map(p=>watchRow(watchPlayerLine(p))).join('');
 $c('coachWatchGameTotal').innerHTML=watchRow(watchPlayerLine({...team,name:'TEAM TOTALS'}),true);
 watchExtra.innerHTML=liveExtraHtml(g,team);
 renderAdvancedAnalytics(advPartnerGame,[g]);
 const d=computeSeason(),total=teamFromPlayers(d.players),num=d.games.length;
 const opponent=d.games.reduce((a,g)=>{const c=opponentReboundCounts(g.events||[]);a.oreb+=c.oreb;a.dreb+=c.dreb;return a;},{oreb:0,dreb:0});
 const sRates=teamRateData(total,opponent);
 if(d.games.some(g=>opponentReboundCounts(g.events||[]).dreb===0))sRates.oreb='—';
 if(d.games.some(g=>opponentReboundCounts(g.events||[]).oreb===0))sRates.dreb='—';
 if(d.games.some(g=>{const o=opponentReboundCounts(g.events||[]);return o.oreb+o.dreb===0;}))sRates.reb='—';
 $c('coachWatchGameCount').textContent=num+' games';
 $c('coachWatchSeasonMetrics').innerHTML=[
  watchStat('Games',num),watchStat('Total points',total.pts),
  watchStat('Points/game',num?(total.pts/num).toFixed(1):'—'),
  watchStat('Team assists',total.ast),
  watchStat('OREB%',sRates.oreb),watchStat('DREB%',sRates.dreb),watchStat('TRB%',sRates.reb),
  watchStat('AST%',sRates.ast)
 ].join('');
 function seasonLine(p){
  return [p.name,p.gp,p.pts,p.gp?(p.pts/p.gp).toFixed(1):'—',p.reb,p.gp?(p.reb/p.gp).toFixed(1):'—',p.ast,p.gp?(p.ast/p.gp).toFixed(1):'—',p.stl,p.blk,p.to,p.fgm+'/'+p.fga,watchPercent(p.fgm,p.fga),p.tpm+'/'+p.tpa,watchPercent(p.tpm,p.tpa),p.ftm+'/'+p.fta,watchPercent(p.ftm,p.fta)];
 }
 $c('coachWatchSeasonRows').innerHTML=d.players.filter(p=>p.gp>0).map(p=>watchRow(seasonLine(p))).join('')||'<tr><td colspan="17">No recorded season stats yet.</td></tr>';
 $c('coachWatchSeasonTotal').innerHTML=watchRow(seasonLine({...total,name:'TEAM TOTALS',gp:num}),true);
 $c('coachWatchGames').innerHTML=d.games.length?d.games.map(g=>{
  const score=g.score||calculateStats(g.events||[],g.roster||roster,g.boxOverrides||{}).score;
  return '<div class="coach-watch-game"><div><b>'+esc(g.opponent||g.label||'Opponent')+'</b><small>'+esc(g.date||'')+' · '+esc(g.status||'In progress')+'</small></div><strong>'+esc(score.our+' – '+score.opp)+'</strong><button data-watch-game="'+esc(g.id)+'" type="button">View box</button></div>';
 }).join(''):'<p>No games recorded yet.</p>';
 $c('coachWatchLogTitle').textContent=(g.opponent||'Current game')+' · '+(g.events||[]).length+' logged events';
 $c('coachWatchLogRows').innerHTML=(g.events||[]).map((e,i)=>({e,i})).reverse().map(({e,i})=>watchRow([i+1,e.period||'—',e.clock||'—',e.team||'—',e.player||'—',statDisplayName(e.type)||'—',e.points||'—',e.assistPlayer||e.related||'—'])).join('')||'<tr><td colspan="8">No plays recorded yet.</td></tr>';
}
// Shared support events appear in the full box score, not as duplicate coach tags.
const supportPanel=document.createElement('div');
supportPanel.className='coach-support-panel';
supportPanel.innerHTML=[
 '<div class="coach-support-top"><div><span class="coach-support-eyebrow">TARGET · 60% BOX / 40% COACH</span><h2>Rebounds & defense</h2><p>These plays go straight into the shared box score. Your partner tracks shots, assisted baskets, turnovers and opponent points. You also track kills, gaps and coaching tags.</p></div><span id="collabSupportCount" class="coach-support-count">0 entries</span></div>',
 '<div class="coach-support-groups" id="collabSupportGroups"></div>',
 '<div class="coach-support-log"><div class="coach-watch-heading"><h3>Recent support plays</h3><button type="button" id="collabSupportUndo">↶ Undo latest</button></div><div id="collabSupportLog"></div></div>'
].join('');
coachView.append(supportPanel);
const supportQuick=document.createElement('div');
supportQuick.className='coach-support-quick';
supportQuick.innerHTML='<h3>Rebounds & defense <span class="coach-support-quick-help">Yellow = opponent · coaching stats are one tap</span></h3>';
supportQuick.append($c('collabSupportGroups'));
$c('collabActions').before(supportQuick);
const tagHeading=document.createElement('h3');
tagHeading.className='coach-tags-heading';
tagHeading.textContent='Coaching tags';
$c('collabActions').before(tagHeading);
supportPanel.querySelector('.coach-support-top h2').textContent='Support play log';
supportPanel.querySelector('.coach-support-top p').textContent='Review, undo, and reconcile the rebound and defensive plays you recorded for the current game.';
$c('collabSupportGroups').innerHTML=['Rebounds','Defense','Hustle & passing'].map(group=>
 '<div class="coach-support-group"><h3>'+esc(group)+'</h3><div class="coach-support-buttons">'+
 supportConfig.filter(x=>x[3]===group).map(([type,label,who])=>
 '<button type="button" data-support-type="'+esc(type)+'" class="'+(who==='opp'?'opp':'')+'">'+esc(label)+'</button>').join('')+
 (group==='Defense'?
 '<button type="button" data-quick-coach-type="Kill">Kill</button>'+
 '<button type="button" data-quick-coach-type="Charge Taken">Our team draws charge</button>':'')+
 (group==='Hustle & passing'?'<button type="button" data-quick-coach-type="Missed Open Pass">Missed open pass</button><button type="button" data-quick-coach-type="On the Floor">Floor Touches</button>':'')+
 '</div>'+
 // The partner records opponent kills and charges (NOT opponent shots or
 // turnovers); both yellow one-tap controls sit below opponent rebounds.
 (group==='Rebounds'?
 '<div class="coach-opponent-below-rebounds"><h4>Opponent hustle & defense <span>yellow = opponent</span></h4>'+
 '<div class="coach-support-buttons coach-opponent-buttons">'+
 supportConfig.filter(x=>x[3]==='Opponent coach tags').map(([type,label])=>
 '<button type="button" class="opp" data-support-type="'+esc(type)+'">'+esc(label)+'</button>').join('')+
 '</div></div>':'')+
 '</div>').join('');
const optionalBox=document.createElement('details');
optionalBox.id='collabAllStatsOptions';optionalBox.className='coach-all-stats-options';
optionalBox.innerHTML='<summary>Extra OUR TEAM box-score buttons · optional</summary><p>The box-score tracker handles opponent shot attempts and turnovers. These optional buttons are for unrecorded plays only.</p><div class="coach-support-groups" id="collabOptionalBoxGroups"></div>';
supportQuick.append(optionalBox);
$c('collabOptionalBoxGroups').innerHTML=['Offense (optional)'].map(group=>
 '<div class="coach-support-group"><h3>'+esc(group)+'</h3><div class="coach-support-buttons">'+
 supportConfig.filter(x=>x[3]===group).map(([type,label,who])=>
 '<button type="button" data-support-type="'+esc(type)+'" class="'+(who==='opp'?'opp':'')+'">'+esc(label)+'</button>').join('')+
 (group==='Offense (optional)'?'<button type="button" data-support-assisted="2PT Made">2 + AST · two players</button><button type="button" data-support-assisted="3PT Made">3 + AST · two players</button>':'')+
 '</div></div>').join('');
function supportQueueKey(){return 'courtsideSupportPending:'+shared?.room;}
function supportRows(gameId){
 const m=new Map((supportEvents[gameId]||[]).map(e=>[e.id,e]));
 for(const q of supportQueue){
  if(q.type==='add'&&q.event.gameId===gameId)m.set(q.event.id,q.event);
  if(q.type==='delete'&&q.gameId===gameId)m.delete(q.id);
 }
 return [...m.values()].sort((a,b)=>(Number(a.ts)||0)-(Number(b.ts)||0));
}
function combineWithSupport(original,gameId){
 const base=(original||[]).filter(e=>e.source!=='coach-support');
 const extra=supportRows(gameId);
 return [...base,...extra].sort((a,b)=>{
  const ta=Number(a.ts)||Number(a.id)||0,tb=Number(b.ts)||Number(b.id)||0;
  return ta-tb;
 });
}
function mergeSupport(){
 events=combineWithSupport(events,activeGameId);
 season=season.map(g=>({...g,events:combineWithSupport(g.events,g.id)}));
}
function clearSupportFromSnapshot(){
 return {events:deep(events.filter(e=>e.source!=='coach-support')),
         season:deep(season).map(g=>({...g,events:(g.events||[]).filter(e=>e.source!=='coach-support')}))};
}
function workloadCounts(boxEvents,support,coach){
 const partnerSources=new Set(['coach-support','recovered-support','recovered-coach']);
 const partnerIds=new Set([...support,...coach,...boxEvents.filter(e=>partnerSources.has(e.source))].map(e=>String(e.id)));
 const boxIds=new Set(boxEvents.filter(e=>!partnerSources.has(e.source)&&!partnerIds.has(String(e.id))).map(e=>String(e.id)));
 return {box:boxIds.size,partner:partnerIds.size};
}
function workloadMarkup(box,partner,role){
 const total=box+partner,boxPct=total?Math.round(100*box/total):0,partnerPct=total?100-boxPct:0;
 const boxLabel=role==='box'?'You':'Box operator',partnerLabel=role==='coach'?'You':'Partner';
 return '<strong>'+boxLabel+' '+(total?boxPct+'%':'—')+'</strong> ('+box+') · <strong>'+partnerLabel+' '+(total?partnerPct+'%':'—')+'</strong> ('+partner+') · Goal 60/40';
}
function refreshWorkload(){
 if(!shared)return;
 const counts=workloadCounts(events,supportRows(activeGameId),currentEvents());
 const total=counts.box+counts.partner,boxShare=total?Math.round(100*counts.box/total):0,coachShare=total?100-boxShare:0;
 const owner=$c('collabBoxWorkload'),partner=$c('collabCoachWorkload');
 if(owner)owner.innerHTML=workloadMarkup(counts.box,counts.partner,'box');
 if(partner)partner.innerHTML=workloadMarkup(counts.box,counts.partner,'coach');
 if($c('collabSupportCount'))$c('collabSupportCount').textContent='You '+counts.partner+' entries ('+coachShare+'%) · Box operator '+counts.box+' ('+boxShare+'%) · Goal 40/60';
}
function renderSupport(){
 if(shared?.role!=='coach')return;
 const list=supportRows(activeGameId);
 refreshWorkload();
 $c('collabSupportLog').innerHTML=list.length?list.slice(-24).reverse().map(e=>
  '<div class="coach-support-entry"><div><b>'+esc(e.type==='Opponent FT Made'?'Opponent +1':e.type==='Opponent 2PT Made'?'Opponent +2':e.type==='Opponent 3PT Made'?'Opponent +3':statDisplayName(e.type))+'</b><small>'+esc(e.player||'Opponent')+'</small></div><button type="button" data-support-delete="'+esc(e.id)+'">Undo</button></div>').join(''):'<p class="collab-muted">No support plays logged yet.</p>';
}
function selectSupport(type){
 if(shared?.role!=='coach')return;
 const info=supportTypeMeta[type];if(!info)return;
 if(info.who==='opp'){selectedCoachType='';document.querySelectorAll('[data-coach-type],[data-quick-coach-type]').forEach(b=>b.classList.remove('active'));addSupport(type,'Opponent');return;}
 selectedSupportType=type;selectedCoachType='';supportAssistedMode='';supportScorer='';
 document.querySelectorAll('[data-coach-type],[data-quick-coach-type]').forEach(b=>b.classList.remove('active'));
 $c('collabPicker').hidden=false;
 supportQuick.after($c('collabPicker'));
 $c('collabPickLabel').textContent=info.label+' · select player';
 $c('collabSearch').value='';renderPicker();
 $c('collabPicker').scrollIntoView({block:'nearest',behavior:'smooth'});
}
function startAssistedSupport(type){
 if(shared?.role!=='coach'||!['2PT Made','3PT Made'].includes(type))return;
 selectedCoachType='';selectedSupportType=type;supportAssistedMode='scorer';supportScorer='';
 $c('collabPicker').hidden=false;
 supportQuick.after($c('collabPicker'));
 $c('collabPickLabel').textContent=type+' + AST · select scorer first';
 $c('collabSearch').value='';renderPicker();
 $c('collabPicker').scrollIntoView({block:'nearest',behavior:'smooth'});
}
function addSupport(type,player,assister=''){
 if(shared?.role!=='coach')return;
 const info=supportTypeMeta[type];if(!info)return;
 const id='support-'+(crypto.randomUUID?.()||(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)));
 const ev={id,gameId:activeGameId,ts:Date.now(),date:$c('date').value,period:$c('period').value,clock:$c('clock').value,
  team:info.who==='opp'?'Opponent':'Our Team',player,type,points:supportPoints[type]||0,related:assister,assistPlayer:assister,detail:'',tag:'',notes:'',source:'coach-support'};
 supportQueue.push({type:'add',event:ev});
 localStorage.setItem(supportQueueKey(),JSON.stringify(supportQueue));
 selectedSupportType='';supportAssistedMode='';supportScorer='';$c('collabPicker').hidden=true;
 mergeSupport();baseRender();refreshCoach();flushSupportQueue();
}
function undoSupport(id,gameId=activeGameId){
 const pending=supportQueue.findIndex(q=>q.type==='add'&&String(q.event.id)===String(id)&&q.event.gameId===gameId);
 if(pending>=0){
  if(supportQueue[pending]===supportInFlight){
   // The add request is already being sent. Queue its deletion after the add.
   if(!supportQueue.some(q=>q.type==='delete'&&String(q.id)===String(id)&&q.gameId===gameId))
    supportQueue.push({type:'delete',id,gameId});
  }else supportQueue.splice(pending,1);
 }else{
  const existing=supportRows(gameId).find(e=>String(e.id)===String(id));
  if(!existing)return;
  supportQueue.push({type:'delete',id,gameId});
 }
 localStorage.setItem(supportQueueKey(),JSON.stringify(supportQueue));
 mergeSupport();baseRender();refreshCoach();flushSupportQueue();
}
async function flushSupportQueue(){
 if(sendingSupport||shared?.role!=='coach'||!supportQueue.length)return;
 sendingSupport=true;
 while(supportQueue.length){
  const op=supportQueue[0];supportInFlight=op;
  try{
   if(op.type==='add')await request('/support',{method:'POST',body:{event:op.event}});
   else await request('/support-event/'+encodeURIComponent(op.id),{method:'DELETE',body:{gameId:op.gameId}});
   if(op.type==='add'){
    supportEvents[op.event.gameId] ||= [];
    if(!supportEvents[op.event.gameId].some(e=>e.id===op.event.id))supportEvents[op.event.gameId].push(op.event);
   }else supportEvents[op.gameId]=(supportEvents[op.gameId]||[]).filter(e=>e.id!==op.id);
   supportQueue.shift();localStorage.setItem(supportQueueKey(),JSON.stringify(supportQueue));
  }catch(e){status('● Support entries waiting to sync',true);break;}
  finally{supportInFlight=null;}
 }
 sendingSupport=false;
 fetchState(true);
}
function handleSupportAction(e){
 const quickCoach=e.target.closest('[data-quick-coach-type]');
 if(quickCoach){selectType(quickCoach.dataset.quickCoachType,true);return;}
 const assisted=e.target.closest('[data-support-assisted]');if(assisted){startAssistedSupport(assisted.dataset.supportAssisted);return;}
 const b=e.target.closest('[data-support-type]');if(b)selectSupport(b.dataset.supportType);
}
$c('collabSupportGroups').addEventListener('click',handleSupportAction);
$c('collabOptionalBoxGroups').addEventListener('click',handleSupportAction);
$c('collabSupportLog').addEventListener('click',e=>{
 const b=e.target.closest('[data-support-delete]');if(b)undoSupport(b.dataset.supportDelete);
});
$c('collabSupportUndo').addEventListener('click',()=>{
 const last=supportRows(activeGameId).at(-1);if(last)undoSupport(last.id);
});
const splitNotice=document.createElement('p');splitNotice.className='collab-box-split-notice';
splitNotice.textContent='60/40 split · You track shot attempts, turnovers and scoring; your partner tracks rebounds, steals, blocks, fouls, kills and charges (ours and opponent). Yellow buttons are for opponent plays.';
document.querySelector('#tapBoard .opponent-stat-group')?.after(splitNotice);
const workloadBadge=document.createElement('div');workloadBadge.id='collabBoxWorkload';workloadBadge.className='collab-box-workload';
const quickToolsAnchor=$c('oppReboundsLogged');
if(quickToolsAnchor)quickToolsAnchor.after(workloadBadge);else splitNotice.after(workloadBadge);
const partnerWorkload=document.createElement('div');partnerWorkload.id='collabCoachWorkload';partnerWorkload.className='collab-coach-workload';
$c('collabTotals').before(partnerWorkload);
// The box-score operator can delete any partner-entered play, including stats
// and custom coach tags. Partner writes are deleted from the server's own event
// stream; never splice them out of the box snapshot (they would come back).
async function deletePartnerStat(id,gameId=activeGameId){
 if(shared?.role!=='box')return;
 const existing=supportRows(gameId).find(ev=>String(ev.id)===String(id));
 if(!existing)return;
 if(!confirm('Delete '+existing.type+' for '+(existing.player||'Opponent')+'? This will update both devices and recalculate game totals.'))return;
 try{
  await request('/support-event/'+encodeURIComponent(id),{method:'DELETE',body:{gameId}});
  supportEvents[gameId]=(supportEvents[gameId]||[]).filter(ev=>String(ev.id)!==String(id));
  // Apply the authoritative stream locally without uploading another box snapshot.
  applying=true;
  try{mergeSupport();baseRender();basePersist();}
  finally{applying=false;}
  refreshCoach();
  status('● Deleted partner play · Stats synced');
 }catch(err){
  status('● Delete failed · '+err.message,true);
  alert('Unable to delete this play: '+err.message+'. Check your connection and try again.');
  fetchState(true);
 }
}
async function deletePartnerCoachTag(id,gameId=activeGameId){
 if(shared?.role!=='box')return;
 const existing=(coachEvents[gameId]||[]).find(ev=>String(ev.id)===String(id));
 if(!existing)return;
 if(!confirm('Delete '+existing.type+' for '+(existing.player||'Team')+'? This will update the coach report on both devices.'))return;
 try{
  await request('/coach-event/'+encodeURIComponent(id),{method:'DELETE',body:{gameId}});
  coachEvents[gameId]=(coachEvents[gameId]||[]).filter(ev=>String(ev.id)!==String(id));
  refreshCoach();
  status('● Deleted coach tag · Report synced');
 }catch(err){
  status('● Delete failed · '+err.message,true);
  alert('Unable to delete this coach tag: '+err.message+'. Check your connection and try again.');
  fetchState(true);
 }
}
const partnerTagsInLog=document.createElement('div');
partnerTagsInLog.className='card collab-partner-tags-card';
partnerTagsInLog.innerHTML='<h2>Coaching tags · partner entries</h2><p class="muted">Coach-only kills, gaps, missed open passes, and other tags appear separately from player box-score events. You can remove mistakes here.</p><div id="collabPartnerTagsInLog" class="collab-partner-tag-list"></div>';
$c('playlog')?.append(partnerTagsInLog);
const partnerTagsInCoach=document.createElement('div');
partnerTagsInCoach.className='card collab-partner-tags-card';
partnerTagsInCoach.innerHTML='<h2>Manage partner coaching tags</h2><p class="muted">Use Delete to remove an incorrect coaching tag from the shared report.</p><div id="collabPartnerTagsInCoach" class="collab-partner-tag-list"></div>';
$c('coach')?.append(partnerTagsInCoach);
function renderPartnerTagsForOwner(){
 const box=shared?.role==='box';
 for(const panel of [partnerTagsInLog,partnerTagsInCoach])panel.hidden=!box;
 if(!box)return;
 const list=[...(coachEvents[activeGameId]||[])].reverse();
 const html=list.length?list.map(ev=>
  '<div class="collab-partner-tag-row"><div><b>'+esc(statDisplayName(ev.type))+'</b><span>'+esc('Team')+'</span></div>'+
  '<button type="button" data-owner-delete-coach="'+esc(ev.id)+'" class="small danger">Delete</button></div>'
 ).join(''):'<p class="muted">No coaching tags recorded for this game.</p>';
 $c('collabPartnerTagsInLog').innerHTML=html;
 $c('collabPartnerTagsInCoach').innerHTML=html;
}
function handleOwnerTagDeletion(e){
 const button=e.target.closest('[data-owner-delete-coach]');
 if(button&&shared?.role==='box')deletePartnerCoachTag(button.dataset.ownerDeleteCoach);
}
partnerTagsInLog.addEventListener('click',handleOwnerTagDeletion);
partnerTagsInCoach.addEventListener('click',handleOwnerTagDeletion);
// The standard Play Log and the older compact event table both expose Delete.
// Let the original handlers edit/remove our own plays; route only partner plays
// to the server and block editing just those server-owned entries.
function handlePartnerPlayAction(e){
 if(shared?.role!=='box')return;
 const b=e.target.closest('[data-tap-edit],[data-tap-delete],button[onclick]');
 if(!b)return;
 let index=Number(b.dataset.tapEdit??b.dataset.tapDelete);
 if(!Number.isInteger(index)){
  const match=(b.getAttribute('onclick')||'').match(/delEvent\((\d+)\)/);
  index=match?Number(match[1]):-1;
 }
 const ev=events[index];
 if(ev?.source!=='coach-support')return;
 e.preventDefault();e.stopImmediatePropagation();
 if(b.hasAttribute('data-tap-edit')){
  alert('This entry was recorded by your partner. To correct it, delete the play and have either tracker enter the corrected stat.');
 }else deletePartnerStat(ev.id,activeGameId);
}
$c('tapLogRows')?.addEventListener('click',handlePartnerPlayAction,true);
$c('log')?.addEventListener('click',handlePartnerPlayAction,true);
function undoLatestSharedPlay(e){
 if(shared?.role!=='box')return;
 e.preventDefault();e.stopImmediatePropagation();
 const last=events.at(-1);
 if(!last){status('● No plays to undo');return;}
 if(last.source==='coach-support')deletePartnerStat(last.id,activeGameId);
 else tapRemoveEvent(events.length-1);
}
$c('tapUndo')?.addEventListener('click',undoLatestSharedPlay,true);
$c('undo')?.addEventListener('click',undoLatestSharedPlay,true);

const coachDetails=document.createElement('details');coachDetails.className='card';coachDetails.style.marginTop='14px';coachDetails.innerHTML='<summary>Season coach stats</summary><div id="collabSeasonCoachOperator" style="margin-top:12px"></div>';coachView.append(coachDetails);
const legacyCoachSection=$c('coach');if(legacyCoachSection){const wrapper=document.createElement('div');wrapper.className='card';wrapper.id='collabSeasonCoachBox';wrapper.style.marginTop='16px';legacyCoachSection.append(wrapper);}
document.body.addEventListener('click',e=>{if(e.target.closest('.collabExportSeason'))seasonCoachExport();});
$c('collabActions').innerHTML=labels.filter(a=>!['Kill','Charge Taken','Missed Open Pass','On the Floor'].includes(a)).map((a,i)=>`<button data-coach-type="${a}" type="button">${a}<span>${i<2?'Coach tag':'Optional'}</span></button>`).join('');

// Share a simple live read-only stat report without exposing the owner's or
// assistant tracker's private edit link. Only the box role can issue this URL.
const reportShareButtons=[];
for(const [buttonId,label] of [
 ['boxCsv','Share with Coach'],
 ['coachCsv','Share with Coach'],
 ['seasonBackup','Share Coach Report']
]){
 const target=$c(buttonId);
 if(!target?.parentElement)continue;
 const button=document.createElement('button');
 button.type='button';
 button.className='secondary coach-report-share-button';
 button.textContent='↗ '+label;
 button.addEventListener('click',openShareReport);
 target.parentElement.append(button);
 reportShareButtons.push(button);
}
const reportShareOverlay=document.createElement('div');
reportShareOverlay.id='coachReportShareOverlay';
reportShareOverlay.hidden=true;
reportShareOverlay.className='coach-report-share-overlay';
reportShareOverlay.innerHTML=[
 '<div class="coach-report-share-dialog" role="dialog" aria-modal="true" aria-labelledby="coachReportShareTitle">',
 '<button type="button" class="coach-report-share-close" aria-label="Close">×</button>',
 '<span class="coach-report-share-eyebrow">READ-ONLY · COACH REPORT</span>',
 '<h2 id="coachReportShareTitle">Share box scores & coaching reports</h2>',
 '<p>Your coach can open one link to see every saved Heritage Hall game, with player box scores, team totals and coaching stats. No spreadsheets or editing permissions.</p>',
 '<label for="coachReportShareInput">Private viewing link</label>',
 '<input id="coachReportShareInput" type="text" readonly placeholder="Creating link…" />',
 '<div class="coach-report-share-actions">',
 '<button type="button" id="coachReportShareCopy" disabled>Copy viewing link</button>',
 '<button type="button" id="coachReportSharePreview" class="secondary" disabled>Preview report</button>',
 '</div>',
 '<p class="coach-report-share-hint">Only people with this link can view the reports. It is safe to send to your coach, but do not post it publicly. Use Refresh on the report to see corrections.</p>',
 '<div class="coach-report-share-bottom"><button type="button" id="coachReportShareRotate" class="secondary" disabled>Replace this link</button><span id="coachReportShareStatus" aria-live="polite"></span></div>',
 '</div>'
].join('');
document.body.append(reportShareOverlay);
let activeReportUrl='';
function coachReportViewerLink(key){
 return location.origin+'/report.html?room='+encodeURIComponent(shared.room)+'&key='+encodeURIComponent(key);
}
async function issueCoachReportLink(rotate=false){
 if(shared?.role!=='box')return;
 $c('coachReportShareStatus').textContent='Creating secure read-only link…';
 $c('coachReportShareCopy').disabled=true;
 $c('coachReportSharePreview').disabled=true;
 $c('coachReportShareRotate').disabled=true;
 try{
  const response=await request('/share-report',{method:'POST',body:rotate?{rotate:true}:{}});
  activeReportUrl=coachReportViewerLink(response.reportKey);
  $c('coachReportShareInput').value=activeReportUrl;
  $c('coachReportShareCopy').disabled=false;
  $c('coachReportSharePreview').disabled=false;
  $c('coachReportShareRotate').disabled=false;
  $c('coachReportShareStatus').textContent=rotate?'Old report link disabled. Use the new one.':'Ready to share.';
 }catch(error){
  activeReportUrl='';
  $c('coachReportShareStatus').textContent='Could not create link: '+error.message;
 }
}
function openShareReport(){
 if(shared?.role!=='box'){
  alert('Open your shared Box Score operator link to create a coach viewing link.');
  return;
 }
 reportShareOverlay.hidden=false;
 issueCoachReportLink();
}
function closeShareReport(){reportShareOverlay.hidden=true;}
reportShareOverlay.querySelector('.coach-report-share-close').addEventListener('click',closeShareReport);
reportShareOverlay.addEventListener('click',e=>{if(e.target===reportShareOverlay)closeShareReport();});
$c('coachReportShareCopy').addEventListener('click',async()=>{
 if(!activeReportUrl)return;
 try{await copy(activeReportUrl);$c('coachReportShareStatus').textContent='Viewing link copied — send it to your coach.';}
 catch{$c('coachReportShareInput').select();$c('coachReportShareStatus').textContent='Select and copy the viewing link.';}
});
$c('coachReportSharePreview').addEventListener('click',()=>{
 if(activeReportUrl)window.open(activeReportUrl,'_blank','noopener,noreferrer');
});
$c('coachReportShareRotate').addEventListener('click',()=>{
 if(!confirm('Replace the coach viewing link? The old link will stop working, and you will need to send your coach the new one.'))return;
 issueCoachReportLink(true);
});

// Give the coach role the same dashboard tabs and full statistical visibility.
// Changes made through Coach Live use isolated atomic events rather than a
// second box-score snapshot that could overwrite the operator's live work.
const coachDashboardExportIds=new Set([
 'boxCsv','tapLogDownload','coachCsv','seasonEventsCsv','seasonBoxCsv',
 'seasonTotalsCsv','seasonBackup','boxGameCsv'
]);
function lockCoachDashboardEditing(){
 if(shared?.role!=='coach')return;
 for(const id of ['roster','live','season']){
  const root=$c(id);if(!root)continue;
  for(const el of root.querySelectorAll('input,select,textarea')){
   if(el.id==='seasonFilter')continue;
   el.disabled=true;
  }
 }
}
function configureCoachFullDashboard(){
 const hint=document.createElement('div');
 hint.id='coachFullDashboardHint';
 hint.className='coach-full-access-hint';
 hint.textContent='Shared stats · Live synchronized viewing. To log any player or team stat, use Coach Live. Your partner continues managing game setup and postgame corrections.';
 document.querySelector('#box .box-card')?.prepend(hint);
 const other=document.createElement('div');
 other.className='coach-full-access-hint';
 other.textContent='Shared season stats · All saved games and team totals. Use Coach Live to enter plays.';
 document.querySelector('#season .season-hero')?.after(other);
 for(const id of ['live','roster']){
  const root=$c(id);if(!root)continue;
  for(const control of root.querySelectorAll('input,select,textarea')){
   control.disabled=true;
   control.setAttribute('aria-label',(control.getAttribute('aria-label')||control.id||'View only')+' (view only)');
  }
 }
}
document.addEventListener('click',e=>{
 if(shared?.role!=='coach')return;
 const root=e.target.closest('section.view');
 if(!root||root===coachView||root===coachDash)return;
 const button=e.target.closest('button,a,[role="button"]');
 if(!button)return;
 const id=button.id||'';
 const gameButton=button.closest('[data-open-game]');
 if(gameButton){
  e.preventDefault();e.stopImmediatePropagation();
  coachWatchGameId=gameButton.dataset.openGame;
  coachWatchTab='game';
  showCoachDashboard();
  coachDash.querySelector('[data-watch-tab="game"]').click();
  return;
 }
 if(root.id==='season'&&button.closest('[data-season-player]'))return; // Player detail is just a report.
 if(coachDashboardExportIds.has(id)||root.id==='coach'&&id==='coachCsv')return;
 e.preventDefault();e.stopImmediatePropagation();
 if(id==='boxGameSave'||id==='gameSaveLive')
  status('● Already saved live · Only the box operator can change game setup');
},true);

function showModal(){panel.hidden=false;renderModal();}
function closeModal(){panel.hidden=true;}
function status(msg,offline=false){badge.classList.add('show');badge.classList.toggle('offline',offline);badge.textContent=msg;const s=$c('collabStatus');if(s){s.textContent=msg;s.classList.toggle('bad',offline);}}
function boxSnapshot(){
 basePersist();
 const clean=clearSupportFromSnapshot();
 return {events:clean.events,lineups:deep(lineups),boxOverrides:deep(boxOverrides),activeGameId,activeGameStatus,finalScoreOverride:deep(finalScoreOverride),roster:deep(roster),rosterProfiles:deep(rosterProfiles),activeRosterName,season:clean.season,setup:setupSnapshot(),gameLabel:$c('gameLabel').value,resultNote:$c('resultNote').value};
}
function queueFileKey(){return 'courtsideCoachPending:'+shared?.room;}
function boxPendingKey(){return 'courtsideBoxPending:'+shared?.room;}
function normalizedSnapshot(){const b=boxSnapshot();const stable=deep(b);for(const g of stable.season||[])delete g.updatedAt;return {b,signature:JSON.stringify(stable)};}
function enqueueUpload(){if(!shared||shared.role!=='box'||applying||!hydrated)return;const {b,signature}=normalizedSnapshot();if(signature===lastSignature)return;lastSignature=signature;dirty=true;localStorage.setItem(boxPendingKey(),JSON.stringify(b));clearTimeout(uploadTimer);uploadTimer=setTimeout(sendBox,220);}
async function request(endpoint,{method='GET',body=null}={}){
 if(!shared)throw new Error('No shared game selected');
 const r=await fetch('/api/rooms/'+shared.room+endpoint,{method,headers:{'Authorization':'Bearer '+shared.key,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const json=await r.json().catch(()=>({}));if(!r.ok)throw new Error(json.error||'Connection failed');return json;
}
async function sendBox(){
 if(!shared||shared.role!=='box'||applying||busy||!dirty||!hydrated)return;
 busy=true;dirty=false;const snap=boxSnapshot();
 window.CourtsideRecoveryArchive?.();
 try{await request('/box',{method:'PUT',body:{box:snap}});if(!dirty)localStorage.removeItem(boxPendingKey());status('● Live sync · Box score');}
 catch(e){dirty=true;status('● Offline · box score pending',true);}
 finally{busy=false;if(dirty){clearTimeout(uploadTimer);uploadTimer=setTimeout(sendBox,1600);}}
}
function applyRemote(data){
 if(!data||!data.box)return;
 if(shared?.role==='box'&&hydrated){ // Keep box edits local while merging only the coach's separately persisted events.
  applying=true;try{mergeSupport();baseRender();basePersist();}finally{applying=false;}
  return;
 }
 const d=data.box;window.CourtsideRecoveryArchive?.();applying=true;
 try{
   events=deep(d.events||[]);lineups=deep(d.lineups||[]);boxOverrides=deep(d.boxOverrides||{});
   season=deep(d.season||[]);activeGameId=d.activeGameId||activeGameId;
   activeGameStatus=d.activeGameStatus||'In progress';finalScoreOverride=deep(d.finalScoreOverride||{our:null,opp:null});
   roster=deep(d.roster||initialRoster);rosterProfiles=deep(d.rosterProfiles||{'Heritage Hall':roster});activeRosterName=d.activeRosterName||'Heritage Hall';
   const s=d.setup||{};for(const id of fields)if(s[id]!=null && $c(id))$c(id).value=s[id];
   $c('gameLabel').value=d.gameLabel||'';$c('resultNote').value=d.resultNote||'';
   $c('finalOurScore').value=finalScoreOverride.our??'';$c('finalOppScore').value=finalScoreOverride.opp??'';
   setupForm();mergeSupport();baseRender();basePersist();
 }finally{applying=false;hydrated=true;if(shared?.role==='box')lastSignature=normalizedSnapshot().signature;}
}
async function fetchState(force=false){
 if(!shared)return;
 // Coalesce overlapping SSE/poll requests.
 if(!force&&Date.now()-lastFetchAt<400)return;
 lastFetchAt=Date.now();
 try{
   const data=await request('/state');
   if(force||data.revision!==version){version=data.revision;coachEvents=data.coach||{};supportEvents=data.support||{};if(shared.role==='box'&&!hydrated&&localStorage.getItem(boxPendingKey())){window.CourtsideRecoveryArchive?.();localStorage.removeItem(boxPendingKey());dirty=false;applyRemote(data);}else applyRemote(data);refreshCoach();}
   status('● Live sync · '+(shared.role==='box'?'Box score':'Coach stats')+(queue.length&&shared.role==='coach'?' · '+queue.length+' pending':''));
   if(shared.role==='coach'&&queue.length)flushQueue();
 }catch(e){status('● Disconnected · Reconnecting',true);}
}
function startStream(){if(stream)stream.close();if(!shared)return;
 const u=`/api/rooms/${shared.room}/stream?key=${encodeURIComponent(shared.key)}`;
 try{stream=new EventSource(u);stream.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.revision!==version)fetchState(true);}catch{}};stream.onerror=()=>status('● Reconnecting…',true);}catch{stream=null;}
}
function activate(s){
 shared=s;hydrated=false;version=-1;lastSignature='';supportEvents={};supportQueue=[];localStorage.setItem(sessionKey,JSON.stringify(s));badge.classList.add('show');
 if(s.role==='coach'){
  document.body.classList.add('collab-coach');document.body.classList.remove('collab-box-split');coachNav.style.display='block';coachDashNav.style.display='block';configureCoachFullDashboard();coachNav.click();
 }else{
  document.body.classList.remove('collab-coach');document.body.classList.add('collab-box-split');$c('tapUndo').textContent='↶ Undo latest play';coachNav.style.display='none';coachDashNav.style.display='none';switchView('live');
 }
 status('● Connecting…');
 try{queue=JSON.parse(localStorage.getItem(queueFileKey())||'[]');}catch{queue=[];}
 try{supportQueue=JSON.parse(localStorage.getItem(supportQueueKey())||'[]');}catch{supportQueue=[];}
 startStream();fetchState(true);renderModal();
}
function persistOverride(){basePersist();enqueueUpload();}
persist=persistOverride;
render=function(){baseRender();refreshCoach();};
async function createRoom(){
 const b=$c('collabCreate');if(b){b.disabled=true;b.textContent='Creating…';}
 try{
  const ownerCode=($c('collabOwnerCode')?.value||'').trim();const r=await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json',...(ownerCode?{'X-Admin-Setup-Key':ownerCode}:{})},body:JSON.stringify({box:boxSnapshot()})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||'Cannot create shared game');
  activate({room:d.room,key:d.boxKey,coachKey:d.coachKey,role:'box'});
 }catch(e){$c('collabModalBody').innerHTML=`<p class="collab-err">${esc(e.message)}. Open the tracker through its running server address, not as a file.</p><button id="collabRetry">Try again</button>`;$c('collabRetry').onclick=renderModal;}
}
function coachInvite(){if(!shared?.coachKey)return '';return location.origin+location.pathname+'?room='+shared.room+'&role=coach&key='+encodeURIComponent(shared.coachKey);}
function boxInvite(){if(!shared)return '';return location.origin+location.pathname+'?room='+shared.room+'&role=box&key='+encodeURIComponent(shared.key);}
async function copy(text){try{await navigator.clipboard.writeText(text);return true;}catch{const a=document.createElement('textarea');a.value=text;document.body.append(a);a.select();document.execCommand('copy');a.remove();return true;}}
function renderModal(){const body=$c('collabModalBody');if(!body)return;
 if(!shared){body.innerHTML=`<div class="collab-form"><h3>Start a shared game</h3><p>Bring your existing roster, saved games, and season stats into the shared session. Your partner gets a dedicated coach-stats link.</p><input type="password" id="collabOwnerCode" placeholder="Owner setup code (online hosting)" autocomplete="off"><button id="collabCreate" class="gold">Start live session</button><p class="collab-muted">Both devices must access this app from the same running online server. A downloaded HTML file cannot sync by itself.</p></div>`;$c('collabCreate').onclick=createRoom;return;}
 body.innerHTML=`<div class="collab-roleline">● Session connected · ${shared.role==='box'?'You: Box score':'You: Coach stats'}</div><div class="collab-form"><h3>Coach stats link</h3><p>Send this private invitation to the student tracking kills, gaps, tags, and missed open passes.</p><input id="collabCoachUrl" readonly value="${esc(shared.role==='box'?coachInvite():'This device is the coach view')}"><button id="collabCopyCoach" ${shared.role==='coach'?'disabled':''}>Copy coach link</button></div>${shared.role==='box'?`<div class="collab-form"><h3>Resume link for box-score operator</h3><input id="collabBoxUrl" readonly value="${esc(boxInvite())}"><button id="collabCopyBox">Copy box-score link</button></div>`:''}<div class="collab-form"><h3>Safety backup</h3><p>Download the room's full box-score and coaching data. Keep this file in case your hosting provider loses its storage.</p><button id="collabBackup">Download shared backup</button></div>${['localhost','127.0.0.1'].includes(location.hostname)?'<p class="collab-err">This link says localhost, which only works on your own device. To share on the same Wi-Fi, open this app using the computer LAN address (such as http://192.168.x.x:3000) before copying. For different networks, deploy the server online.</p>':''}<p class="collab-muted">Treat invite links like passwords. To reconnect, open the same link. Both views use the same saved game.</p>`;
 $c('collabCopyCoach')?.addEventListener('click',()=>copy(coachInvite()).then(()=>{$c('collabCopyCoach').textContent='Copied!';}));
 $c('collabCopyBox')?.addEventListener('click',()=>copy(boxInvite()).then(()=>{$c('collabCopyBox').textContent='Copied!';}));
 $c('collabBackup')?.addEventListener('click',async()=>{try{const d=await request('/state');download('heritage_hall_shared_backup_'+shared.room+'.json',JSON.stringify({exportedAt:new Date().toISOString(),box:d.box,coach:d.coach,support:d.support||{}},null,2),'application/json');}catch(e){alert(e.message);}});
}
function renderCoachBoxReport(){
 const list=coachTagRows(activeGameId);
 const localTags=events.filter(e=>e.team==='Our Team'&&labels.includes(e.type));
 const all=[...localTags,...list];
 const metricTargets=[['Missed Open Pass','missedPasses'],['Kill','kills'],['Gap','gaps'],['Tag','tagsCount'],['Deflection','deflections'],['Charge Taken','charges'],['On the Floor','floorCount']];
 for(const [type,id] of metricTargets){const el=$c(id);if(el)el.textContent=all.filter(e=>e.type===type).length;}
 const t=$c('coachRows');if(t)t.innerHTML=all.map(e=>`<tr><td>${esc(e.period)}</td><td>${esc(e.clock)}</td><td>Team</td><td>${esc(statDisplayName(e.type))}</td><td>${esc(e.related||'—')}</td><td>${esc(e.detail||e.notes||'')}</td></tr>`).join('')||'<tr><td colspan="6">No coach tags yet.</td></tr>';
}
function coachTagRows(gameId){
 const byId=new Map();
 for(const e of coachEvents[gameId]||[])byId.set(String(e.id),e);
 for(const q of queue){
  if(q.type==='add'&&q.event.gameId===gameId)byId.set(String(q.event.id),q.event);
  else if(q.type==='delete'&&q.gameId===gameId)byId.delete(String(q.id));
 }
 return [...byId.values()].sort((a,b)=>(Number(a.ts)||0)-(Number(b.ts)||0));
}
function currentEvents(){return coachTagRows(activeGameId);}
function currentCoachExportEvents(){return [...currentEvents().map(e=>({...e,player:'Team'})),...supportRows(activeGameId).filter(e=>['Opponent Kill','Opponent Charge Taken','Opponent On the Floor'].includes(e.type))].sort((a,b)=>(Number(a.ts)||0)-(Number(b.ts)||0));}
function coachOwnPlayRows(gameId){
 // Exactly the coach operator's two separate streams; excludes the box operator.
 const box=supportRows(gameId).map(e=>({...e,id:String(e.id),kind:'box'}));
 const tags=coachTagRows(gameId).map(e=>({...e,player:'Team',id:String(e.id),kind:'tag'}));
 return [...box,...tags].sort((a,b)=>(Number(b.ts)||0)-(Number(a.ts)||0)||String(b.id).localeCompare(String(a.id)));
}
function renderCoachSideLog(){
 if(shared?.role!=='coach')return;
 const all=coachOwnPlayRows(activeGameId);
 const search=$c('collabMyPlaySearch').value.trim().toLowerCase();
 const visible=all.filter(e=>!search||[
  e.type,statDisplayName(e.type),e.player,e.related,e.assistPlayer,e.notes,
  roster.find(r=>r[0]===e.player)?.[1]
 ].some(v=>String(v||'').toLowerCase().includes(search)));
 const coachTagCount=all.filter(e=>e.kind==='tag').length;
 $c('collabMyPlayCount').textContent=all.length+' total · '+(all.length-coachTagCount)+' box stats · '+coachTagCount+' coach tags';
 $c('collabEventList').innerHTML=visible.length?visible.map(e=>{
  const related=e.assistPlayer||e.related;
  const box=e.kind==='box';
  const pending=(box?supportQueue:queue).some(op=>op.type==='add'&&String(op.event.id)===e.id);
  return '<div class="coach-event coach-my-play">'+
   '<div class="coach-my-play-content">'+
    '<div class="coach-my-play-title"><span class="coach-my-play-badge '+(box?'box':'tag')+'">'+(box?'Box stat':'Coach tag')+'</span><b>'+esc(statDisplayName(e.type))+'</b></div>'+
    '<small>'+esc(box?(e.player||'Team'):'Team')+(related?' · AST/related: '+esc(related):'')+(Number(e.points)>0?' · +'+esc(e.points)+' pts':'')+(pending?' · Syncing…':'')+'</small>'+
   '</div><button type="button" data-my-play-id="'+esc(e.id)+'" data-my-play-kind="'+e.kind+'" title="Delete this play">Delete</button></div>';
 }).join(''):'<p class="collab-muted">'+(all.length?'No matching plays.':'No plays recorded yet. Your rebounds, defensive stats and coach tags will appear here.')+'</p>';
}
function seasonCoachEvents(){
 const gameIds=new Set(season.filter(g=>sameSchoolSeasonProfile(g.rosterName)===sameSchoolSeasonProfile(activeRosterName)).map(g=>g.id));gameIds.add(activeGameId);
 const combined=[];
 for(const id of gameIds){
  const game=season.find(g=>g.id===id);
  const label=game?.label||($c('ourName').value+' vs '+($c('oppName').value||'Opponent'));
  for(const e of coachTagRows(id))combined.push({...e,player:'Team',gameLabel:label});
  const legacy=(id===activeGameId?events:(game?.events||[])).filter(e=>e.team==='Our Team'&&labels.includes(e.type));
  for(const e of legacy)combined.push({...e,player:'Team',gameLabel:label});
 }
 return combined;
}
function seasonCoachExport(){const list=seasonCoachEvents();download('season_coach_stats.csv',csv([['Game','Date','Period','Clock','Team','Stat','Notes'],...list.map(e=>[e.gameLabel,e.date,e.period,e.clock,e.player,statDisplayName(e.type),e.notes])]))}
function renderCoachSeason(){
 const all=seasonCoachEvents();
 const table='<tr><td>TEAM TOTALS</td>'+labels.map(t=>'<td>'+all.filter(e=>e.type===t).length+'</td>').join('')+'</tr>';
 for(const root of [$c('collabSeasonCoachBox'),$c('collabSeasonCoachOperator')])if(root)root.innerHTML=`<div class="collab-season-heading"><b>Season coach stats</b><span>${all.length} tags recorded</span></div><div class="tablewrap"><table><thead><tr><th>Team</th>${labels.map(t=>`<th>${esc(statDisplayName(t))}</th>`).join('')}</tr></thead><tbody>${table}</tbody></table></div><button type="button" class="secondary collabExportSeason" style="margin-top:12px">Export coach season CSV</button>`;
}

function refreshCoach(){renderCoachBoxReport();renderPartnerTagsForOwner();
 renderTeamSeasonDashboard();
 const g={id:activeGameId,events,roster,boxOverrides,score:calcScore(),ourName:$c('ourName').value,opponent:$c('oppName').value,date:$c('date').value};
 ownerCoachSummary.innerHTML=coachSummaryHtml(g);ownerExtra.innerHTML=liveExtraHtml(g,teamFromPlayers(Object.values(calculateStats(events,roster,boxOverrides).b)));renderAdvancedAnalytics(advOwnerGame,[{...g,status:activeGameStatus,finalScoreOverride}]);if(!shared)return;lockCoachDashboardEditing();renderCoachSeason();renderCoachWatch();renderSupport();refreshWorkload();
 const team=$c('ourName')?.value||activeRosterName,opp=$c('oppName')?.value||'Opponent';
 $c('collabMatch').textContent=team+' vs '+opp;
 $c('collabPeriod').textContent=`Game totals · ${$c('date').value||''}`;
 const score=calcScore();$c('collabScore').innerHTML=`${score.our} <span>–</span> ${score.opp}`;
 const list=currentEvents(), support=supportRows(activeGameId), date=$c('date').value;
 const tagMetrics=countLabels.map(([type,label])=>[label,type==='On the Floor'&&date<'2026-12-10'&&!list.some(e=>e.type===type)?'—':list.filter(e=>e.type===type).length,false]);
 const supportMetrics=supportConfig.filter(([type,label,who,group])=>group!=='Offense (optional)'||support.some(e=>e.type===type)).map(([type,label,who])=>{const n=support.filter(e=>e.type===type).length;const oldFloor=type==='Opponent On the Floor'&&date<'2026-12-10'&&!n;const oldOther=['Opponent Kill','Opponent Charge Taken'].includes(type)&&legacyOpponentUnknown({date,opponent:opp})&&!n;return [label,oldFloor||oldOther?'—':n,who==='opp'];});
 $c('collabTotals').innerHTML=[...tagMetrics,...supportMetrics].map(([label,value,isOpp])=>`<div class="coach-count${isOpp?' coach-count-opp':''}"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join('');
 renderCoachSideLog();
 if(window.CourtsideFilmReview?.refresh)window.CourtsideFilmReview.refresh();
}
function renderPicker(){
 const q=$c('collabSearch').value.trim().toLowerCase();
 $c('collabPlayers').innerHTML=(selectedSupportType?'':'<button class="coach-team-button" data-coach-player="Team" type="button">Team / no player</button>')+
 sortedRosterByJersey().filter(r=>(r[0]+' '+r[1]).toLowerCase().includes(q)&&!(supportAssistedMode==='passer'&&r[0]===supportScorer)).map(r=>`<button data-coach-player="${esc(r[0])}" type="button">#${esc(r[1])} ${esc(r[0])}</button>`).join('');
}
function selectType(type,quick=false){
 if(shared?.role!=='coach'||!labels.includes(type))return;
 selectedSupportType='';supportAssistedMode='';supportScorer='';selectedCoachType=type;
 addCoach('Team');
}
function addCoach(player){
 if(selectedSupportType){
  if(supportAssistedMode==='scorer'){
   supportScorer=player;supportAssistedMode='passer';
   $c('collabPickLabel').textContent=player+' scored · select the assisting player';
   $c('collabSearch').value='';renderPicker();
   return;
  }
  if(supportAssistedMode==='passer'){
   if(player===supportScorer)return;
   addSupport(selectedSupportType,supportScorer,player);return;
  }
  addSupport(selectedSupportType,player);return;
 }
 if(!shared||shared.role!=='coach'){alert('Open the coach invite link to record coach stats.');return;}
 const ev={id:'coach-'+(crypto.randomUUID?.()||Date.now()+'-'+Math.random()),gameId:activeGameId,ts:Date.now(),date:$c('date').value,period:$c('period').value,clock:$c('clock').value,player:'Team',type:selectedCoachType,related:'',detail:'',notes:''};
 queue.push({type:'add',event:ev});localStorage.setItem(queueFileKey(),JSON.stringify(queue));
 $c('collabPicker').hidden=true;selectedCoachType='';document.querySelectorAll('[data-coach-type],[data-quick-coach-type]').forEach(b=>b.classList.remove('active'));
 refreshCoach();flushQueue();
}
let sending=false;
async function flushQueue(){if(sending||!shared||shared.role!=='coach'||!queue.length)return;
 sending=true;
 while(queue.length){const op=queue[0];coachInFlight=op;try{
  if(op.type==='add')await request('/coach',{method:'POST',body:{event:op.event}});
  else if(op.type==='delete')await request('/coach-event/'+encodeURIComponent(op.id),{method:'DELETE',body:{gameId:op.gameId}});
  queue.shift();localStorage.setItem(queueFileKey(),JSON.stringify(queue));status('● Live sync · Coach stats');
 }catch(e){status('● Offline · '+queue.length+' coach events pending',true);break;}finally{coachInFlight=null;}}
 sending=false;fetchState(true);
}
function deleteCoach(id,gameId=activeGameId){
 const pendingIdx=queue.findIndex(q=>q.type==='add'&&String(q.event.id)===String(id)&&q.event.gameId===gameId);
 if(pendingIdx>=0){
  if(queue[pendingIdx]===coachInFlight){
   if(!queue.some(q=>q.type==='delete'&&String(q.id)===String(id)&&q.gameId===gameId))
    queue.push({type:'delete',id,gameId});
  }else queue.splice(pendingIdx,1);
  localStorage.setItem(queueFileKey(),JSON.stringify(queue));refreshCoach();return;
 }
 queue.push({type:'delete',id,gameId});localStorage.setItem(queueFileKey(),JSON.stringify(queue));
 coachEvents[gameId]=(coachEvents[gameId]||[]).filter(e=>String(e.id)!==String(id));
 refreshCoach();flushQueue();
}
$c('coachCsv')?.addEventListener('click',e=>{if(!shared)return;e.stopImmediatePropagation();download('coach_current_game.csv',csv([['Period','Clock','Team','Stat','Detail','Notes'],...currentCoachExportEvents().map(e=>[e.period,e.clock,e.player,statDisplayName(e.type),e.detail,e.notes])]));},true);
launch.onclick=showModal;$c('collabClose').onclick=closeModal;panel.addEventListener('click',e=>{if(e.target===panel)closeModal();});
$c('collabActions').addEventListener('click',e=>{const b=e.target.closest('[data-coach-type]');if(b)selectType(b.dataset.coachType);});
$c('collabPlayers').addEventListener('click',e=>{const b=e.target.closest('[data-coach-player]');if(b)addCoach(b.dataset.coachPlayer);});
$c('collabSearch').addEventListener('input',renderPicker);
function removeOwnPlay(id,kind){
 if(shared?.role!=='coach')return;
 const play=coachOwnPlayRows(activeGameId).find(p=>p.id===String(id)&&p.kind===kind);
 if(!play)return;
 if(!confirm('Delete '+statDisplayName(play.type)+' for '+(play.player||'Team')+'? This updates the shared stats.'))return;
 if(kind==='box')undoSupport(id,activeGameId);
 else deleteCoach(id,activeGameId);
}
$c('collabEventList').addEventListener('click',e=>{
 const b=e.target.closest('[data-my-play-id]');
 if(b)removeOwnPlay(b.dataset.myPlayId,b.dataset.myPlayKind);
});
$c('collabUndo').onclick=()=>{
 const latest=coachOwnPlayRows(activeGameId)[0];
 if(latest)removeOwnPlay(latest.id,latest.kind);
};
$c('collabDownload').onclick=()=>{const list=currentCoachExportEvents();download('coach_stats_'+activeGameId+'.csv',csv([['Game ID','Date','Period','Clock','Team','Stat','Notes'],...list.map(e=>[e.gameId,e.date,e.period,e.clock,e.player,statDisplayName(e.type),e.notes])]));};
// Narrow interface for the postgame Film Review screen. The collaboration
// room keys and owner/coach operations remain enclosed in this module.
window.CourtsideCollabReview={
 role:()=>shared?.role||null,
 revision:()=>version,
 getSupportRows:gameId=>deep(supportRows(gameId)),
 getCoachRows:gameId=>deep(coachTagRows(gameId)),
 filmScope:()=>shared?.role==='box'?shared.room:null,
 filmGames:()=>request('/film'),
 readFilm:id=>request('/film/'+encodeURIComponent(id)),
 storeFilm:(id,revision,draft)=>request('/film/'+encodeURIComponent(id),{method:'PUT',body:{revision,draft}}),
 load:()=>request('/review'),
 save:body=>request('/review',{method:'PATCH',body}),
 deleteSupport:(id,gameId)=>deletePartnerStat(id,gameId),
 deleteCoach:(id,gameId)=>deletePartnerCoachTag(id,gameId)
};
// Distinguish a browser opened directly from the disk: no real-time sync is possible with file://.
renderTeamSeasonDashboard();
const url=new URL(location.href);const room=url.searchParams.get('room'),role=url.searchParams.get('role'),key=url.searchParams.get('key');
if(room&&role&&key){history.replaceState({},'',location.pathname);activate({room,role,key});}
else{try{const remembered=JSON.parse(localStorage.getItem(sessionKey)||'null');if(remembered?.room&&remembered?.key)activate(remembered);}catch{}}
setInterval(()=>{if(shared){fetchState();if(shared.role==='box'&&dirty)sendBox();if(shared.role==='coach'&&queue.length)flushQueue();if(shared.role==='coach'&&supportQueue.length)flushSupportQueue();}},2500);
window.addEventListener('online',()=>{fetchState(true);if(dirty)sendBox();if(queue.length)flushQueue();if(supportQueue.length)flushSupportQueue();});
})();