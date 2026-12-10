/* Read-only team season analytics. Never changes the saved game or sync state. */
(function(root){
'use strict';
const fields=['pts','oreb','dreb','reb','ast','stl','blk','to','pf','fgm','fga','tpm','tpa','ftm','fta'];
const num=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v):null;
const n=v=>num(v)??0;
const sum=(rows,key)=>rows.reduce((a,r)=>a+n(r[key]),0);
const ratio=(a,b)=>b>0?a/b:null;
const pct=(a,b)=>{const q=ratio(a,b);return q===null?null:q*100;};
const display=(v,d=1)=>v==null||!Number.isFinite(v)?'—':v.toFixed(d);
const fmt=(v,kind)=>v==null?'—':kind==='pct'?display(v)+'%':kind==='int'?display(v,0):display(v);
const safe=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const scoreFor=(g,plays)=>{
 const raw={our:0,opp:0};for(const e of plays){if(e.team==='Our Team')raw.our+=n(e.points);if(e.team==='Opponent')raw.opp+=n(e.points);}
 const override=g.finalScoreOverride||{};
 return {our:num(override.our)??num(g.score?.our)??raw.our,opp:num(override.opp)??num(g.score?.opp)??raw.opp,raw};
};
function gameData(g,team,extraTags){
 const plays=g.events||[],oppEvents=plays.filter(e=>e.team==='Opponent');
 const count=(type)=>oppEvents.filter(e=>e.type===type).length;
 const tags=new Map();for(const e of plays)if(e.team==='Our Team'&&['Missed Open Pass','Kill','Charge Taken','On the Floor'].includes(e.type))tags.set(String(e.id),e);
 for(const e of extraTags||[])tags.set(String(e.id),e);
 const tagCount=type=>[...tags.values()].filter(e=>e.type===type).length;
 const score=scoreFor(g,plays);
 const date=String(g.date||''),opponent=String(g.opponent||g.label||'');
 const old=(date==='2026-12-04'&&/\bwewoka\b/i.test(opponent))||(date==='2026-12-05'&&/\bcarl\s+albert\b/i.test(opponent));
 const own={};for(const key of fields)own[key]=n(team[key]);own.reb=own.oreb+own.dreb;
 const ownShot=own.fga>0||own.fta>0,ownComplete=ownShot;
 const opp={pts:score.opp,oreb:count('Opponent Offensive Rebound'),dreb:count('Opponent Defensive Rebound'),to:count('Opponent Turnover'),fgm:count('Opponent 2PT Made')+count('Opponent 3PT Made'),tpm:count('Opponent 3PT Made'),ftm:count('Opponent FT Made')};
 opp.fga=opp.fgm+count('Opponent 2PT Missed')+count('Opponent 3PT Missed');opp.tpa=opp.tpm+count('Opponent 3PT Missed');opp.fta=opp.ftm+count('Opponent FT Missed');opp.reb=opp.oreb+opp.dreb;
 const oppScoreRecorded=opp.fgm>0||opp.ftm>0||opp.fga>0||opp.fta>0||num(g.finalScoreOverride?.opp)!==null;
 const scoreKnown=(ownShot||num(g.finalScoreOverride?.our)!==null)&&(oppScoreRecorded||score.opp>0);
 const oppMadeKnown=oppScoreRecorded&&(opp.fgm*2+opp.tpm+opp.ftm===score.opp);
 const oppShotsKnown=oppMadeKnown&&opp.fga>opp.fgm;
 // A legacy makes-only game cannot establish attempt totals. For FT attempts,
 // require a logged miss, or the same verified shot-tracking era and matching score.
 const oppFtKnown=oppMadeKnown&&(opp.fta>opp.ftm||(oppShotsKnown&&date>='2026-12-08'));
 const oppRebKnown=opp.reb>0;
 const ownRebKnown=ownComplete||own.reb>0;
 const ownDefenseKnown=ownComplete||plays.some(e=>e.team==='Our Team'&&['Offensive Rebound','Defensive Rebound','Steal','Block','Foul'].includes(e.type));
 const oppOtherKnown=!old&&ownComplete&&date>='2026-12-08';
 const coachKnown=tags.size>0||ownComplete;
 const oppCoachKnown=!old&&(oppEvents.some(e=>['Opponent Kill','Opponent Charge Taken','Opponent On the Floor'].includes(e.type))||ownComplete&&date>='2026-12-08');
 const ownFloor=tagCount('On the Floor'),oppFloor=count('Opponent On the Floor');
 const ownFloorKnown=ownFloor>0||(coachKnown&&date>='2026-12-10');
 const oppFloorKnown=oppFloor>0||(oppCoachKnown&&date>='2026-12-10');
 const our={...own,score:score.our,margin:score.our-score.opp,missedPass:tagCount('Missed Open Pass'),kills:tagCount('Kill'),charges:tagCount('Charge Taken'),floor:ownFloor};
 const other={...opp,score:score.opp,margin:score.opp-score.our,kills:count('Opponent Kill'),charges:count('Opponent Charge Taken'),floor:oppFloor};
 const shooting=(v)=>{v.twoM=v.fgm-v.tpm;v.twoA=v.fga-v.tpa;v.fgPts=2*v.fgm+v.tpm;v.threePts=3*v.tpm;v.ftPts=v.ftm;v.missedFG=v.fga-v.fgm;v.missedFT=v.fta-v.ftm;v.poss=v.fga-v.oreb+v.to+.44*v.fta;v.tsAttempts=2*(v.fga+.44*v.fta);v.tovDen=v.fga+.44*v.fta+v.to;v.efgMade=v.fgm+.5*v.tpm;};
 shooting(our);shooting(other);
 our.rebOpp=our.reb+other.reb;other.rebOpp=our.reb+other.reb;our.orebOpp=our.oreb+other.dreb;other.orebOpp=other.oreb+our.dreb;our.drebOpp=our.dreb+other.oreb;other.drebOpp=other.dreb+our.oreb;
 return {g,our,other,scoreKnown,ownComplete,ownShot,ownRebKnown,ownDefenseKnown,oppMadeKnown,oppShotsKnown,oppFtKnown,oppRebKnown,oppOtherKnown,coachKnown,oppCoachKnown,ownFloorKnown,oppFloorKnown,matchingScore:own.pts===score.our};
}
function build(games,teamFor,tagsFor){
 const data=games.map(g=>gameData(g,teamFor(g),tagsFor(g)));
 const totalGames=data.length;
 const groups=[];
 const both=(a,b)=>d=>a(d)&&b(d);
 const never=()=>false;
 const flag=key=>d=>!!d[key];
 const own=flag('ownComplete'),oppMade=flag('oppMadeKnown'),oppFG=flag('oppShotsKnown'),oppFT=flag('oppFtKnown'),ownReb=flag('ownRebKnown'),oppReb=flag('oppRebKnown'),ownDef=flag('ownDefenseKnown'),oppTO=flag('oppOtherKnown'),scores=flag('scoreKnown'),coach=flag('coachKnown'),oppCoach=flag('oppCoachKnown'),ofloor=flag('ownFloorKnown'),pfloor=flag('oppFloorKnown');
 const ownPoss=both(own,ownReb),oppPoss=both(both(oppFG,oppFT),both(oppReb,oppTO));
 const commonReb=both(ownReb,oppReb);
 const value=(side,filter,fn)=>{const list=data.filter(filter).map(d=>d[side]);return {v:list.length?fn(list):null,gp:list.length};};
 const countRow=(label,key,a=own,b=never)=>{const x=value('our',a,l=>sum(l,key)),y=value('other',b,l=>sum(l,key));return {label,kind:'count',our:x,other:y};};
 const rateRow=(label,fn,a=own,b=never,kind='pct',note='')=>({label,kind,note,our:value('our',a,fn),other:value('other',b,fn)});
 const rr=(label,top,bot,a,b,kind='pct',note='')=>rateRow(label,l=>(kind==='pct'?pct:ratio)(sum(l,top),sum(l,bot)),a,b,kind,note);
 const p100=(label,top,bot,a,b,note)=>rateRow(label,l=>pct(sum(l,top),sum(l,bot)),a,b,'decimal',note);
 const group=(title,rows)=>groups.push({title,rows});
 group('Scoring & results',[
 countRow('Points scored / allowed','score',scores,scores),countRow('Point differential','margin',scores,scores),
 countRow('Player box-score points','pts',own,oppMade)
 ]);
 group('Shooting volume',[
 countRow('Field goals made','fgm',own,oppMade),countRow('Field goals attempted','fga',own,oppFG),countRow('Field goals missed','missedFG',own,oppFG),
 countRow('2-pointers made','twoM',own,oppMade),countRow('2-pointers attempted','twoA',own,oppFG),countRow('3-pointers made','tpm',own,oppMade),countRow('3-pointers attempted','tpa',own,oppFG),
 countRow('Free throws made','ftm',own,oppMade),countRow('Free throws attempted','fta',own,oppFT),countRow('Free throws missed','missedFT',own,oppFT)
 ]);
 group('Shooting efficiency',[
 rr('FG%','fgm','fga',own,oppFG),rr('2P%','twoM','twoA',own,oppFG),rr('3P%','tpm','tpa',own,oppFG),rr('FT%','ftm','fta',own,oppFT),
 rr('Effective FG%','efgMade','fga',own,oppFG,'pct','(FGM + 0.5 × 3PM) / FGA'),
 rr('True shooting %','pts','tsAttempts',own,both(oppFG,oppFT),'pct','PTS / [2 × (FGA + 0.44 × FTA)]'),
 rr('3-point attempt rate','tpa','fga',own,oppFG),rr('Free throw rate (FTA/FGA)','fta','fga',own,both(oppFG,oppFT)),rr('3-point scoring share','threePts','pts',own,oppMade),rr('Free throw scoring share','ftPts','pts',own,oppMade)
 ]);
 group('Rebounding & ball movement',[
 countRow('Total rebounds','reb',ownReb,oppReb),countRow('Offensive rebounds','oreb',ownReb,oppReb),countRow('Defensive rebounds','dreb',ownReb,oppReb),
 rr('Rebound share','reb','rebOpp',commonReb,commonReb),rr('Offensive rebound %','oreb','orebOpp',commonReb,commonReb),rr('Defensive rebound %','dreb','drebOpp',commonReb,commonReb),
 countRow('Assists','ast'),rr('Assisted FG%','ast','fgm',own,never),countRow('Turnovers','to',own,oppTO),rr('Assist / turnover ratio','ast','to',own,never,'decimal'),rr('Turnover rate','to','tovDen',own,both(oppTO,both(oppFG,oppFT)),'pct','TO / (FGA + 0.44 × FTA + TO)')
 ]);
 group('Defense & coaching',[
 countRow('Steals','stl',ownDef),countRow('Blocks','blk',ownDef),countRow('Personal fouls','pf',ownDef),countRow('Missed open passes','missedPass',coach),countRow('Kills','kills',coach,oppCoach),countRow('Charges taken','charges',coach,oppCoach),countRow('Floor Touches','floor',ofloor,pfloor)
 ]);
 group('Estimated possession efficiency',[
 { ...countRow('Estimated possessions','poss',ownPoss,oppPoss),kind:'estimate',note:'FGA − OREB + TO + 0.44 × FTA'},
 p100('Points per 100 estimated possessions','score','poss',both(scores,ownPoss),both(scores,oppPoss),'Approximate offensive scoring efficiency; opponent column is defensive efficiency allowed.'),
 rateRow('Points per estimated possession',l=>ratio(sum(l,'score'),sum(l,'poss')),both(scores,ownPoss),both(scores,oppPoss),'decimal'),
 ]);
 const comparable=data.filter(both(scores,both(ownPoss,oppPoss))),op=ratio(sum(comparable.map(d=>d.our),'score'),sum(comparable.map(d=>d.our),'poss')),dp=ratio(sum(comparable.map(d=>d.other),'score'),sum(comparable.map(d=>d.other),'poss'));
 const wins=data.filter(d=>d.scoreKnown&&d.g.status==='Final'&&d.our.score>d.other.score).length,losses=data.filter(d=>d.scoreKnown&&d.g.status==='Final'&&d.our.score<d.other.score).length;
 return {groups,totalGames,wins,losses,net:op==null||dp==null?null:100*(op-dp),netGP:comparable.length,missing:data.filter(d=>!d.ownComplete).map(d=>d.g.opponent||d.g.label||d.g.date||'Unknown game'),scoreMismatch:data.filter(d=>d.ownComplete&&!d.matchingScore).length};
}
function render(result,teamName){
 const {groups,totalGames,wins,losses,net,netGP,missing,scoreMismatch}=result;
 const coverage=x=>x.gp?x.gp+'/'+totalGames:'—';
 const rowHtml=r=>{
  const isCount=r.kind==='count'||r.kind==='estimate',kind=r.kind==='count'?'int':r.kind==='estimate'?'decimal':r.kind;
  const cells=x=>'<td>'+fmt(x.v,kind)+'</td><td>'+((isCount&&x.gp)?fmt(x.v/x.gp,'decimal'):'—')+'</td><td class="season-team-coverage">'+coverage(x)+'</td>';
  return '<tr><th scope="row">'+safe(r.label)+(r.note?'<small>'+safe(r.note)+'</small>':'')+'</th>'+cells(r.our)+cells(r.other)+'</tr>';
 };
 const find=label=>groups.flatMap(g=>g.rows).find(r=>r.label===label);
 const cards=[['Points/game',find('Points scored / allowed'),true],['Turnovers/game',find('Turnovers'),true],['3P%',find('3P%'),false],['Rebounds/game',find('Total rebounds'),true],['Assists/game',find('Assists'),true],['eFG%',find('Effective FG%'),false]];
 return '<div class="season-team-head"><div><span class="section-kicker">TEAM PERFORMANCE</span><h2>Team season stats</h2><p class="muted">Season totals, per-game averages and weighted rates for the whole team.</p></div><span class="count-pill">'+totalGames+' tracked game'+(totalGames===1?'':'s')+'</span></div>'+
 '<div class="season-team-kpis">'+cards.map(([label,r,avg])=>{const v=r.our;return '<div class="season-kpi"><span>'+safe(label)+'</span><strong>'+fmt(avg&&v.gp?v.v/v.gp:v.v,avg?'decimal':'pct')+'</strong><small>'+coverage(v)+' games</small></div>';}).join('')+'</div>'+
 '<p class="season-team-record">Final games: <b>'+wins+'–'+losses+'</b> · Win%: <b>'+fmt(pct(wins,wins+losses),'pct')+'</b> · Estimated net rating: <b>'+fmt(net,'decimal')+'</b> <small>('+netGP+'/'+totalGames+' matched games)</small></p>'+
 (missing.length?'<p class="season-team-warning">Incomplete team shooting records: '+safe(missing.join(', '))+'. Those games are excluded from affected metrics, rather than counted as zero.</p>':'')+
 (scoreMismatch?'<p class="season-team-warning">'+scoreMismatch+' game(s) have a scoreboard/player-points mismatch. Score totals use saved scores; shooting and box stats use corrected player totals.</p>':'')+
 '<p class="muted">Games used = games with usable data for that stat. An em dash means unavailable or not applicable. Averages use only those games; percentages use summed numerators and denominators. Saved games in progress are included when data exists; the record counts final games only.</p>'+
 groups.map(group=>'<div class="season-team-group"><h3>'+safe(group.title)+'</h3><div class="tablewrap"><table class="season-team-table"><thead><tr><th rowspan="2">Statistic</th><th colspan="3">'+safe(teamName)+'</th><th colspan="3">Opponents</th></tr><tr><th>Season</th><th>Per game</th><th>Games used</th><th>Season</th><th>Per game</th><th>Games used</th></tr></thead><tbody>'+group.rows.map(rowHtml).join('')+'</tbody></table></div></div>').join('')+
 '<p class="muted">Opponent attempts and historical coaching stats are only included where tracking evidence is available. Possession ratings are estimates, not exact play-by-play possessions; minutes and on/off are not required.</p>';
}
root.CourtsideTeamSeason={build,render,gameData};
})(typeof window!=='undefined'?window:globalThis);
