/* Optional read-only advanced analytics; no extra live inputs. */
(function(root){
'use strict';
const keys=['pts','fgm','fga','tpm','tpa','ftm','fta','oreb','dreb','reb','ast','stl','blk','to','pf'];
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const sum=(a,k)=>a.reduce((s,p)=>s+n(p[k]),0);
const div=(a,b)=>b>0?a/b:null;
const pct=(a,b)=>b>0?100*a/b:null;
const use=p=>n(p.fga)+.44*n(p.fta)+n(p.to);
const tsa=p=>n(p.fga)+.44*n(p.fta);
const ts=p=>pct(n(p.pts),2*tsa(p));
const efg=p=>pct(n(p.fgm)+.5*n(p.tpm),n(p.fga));
const gs=p=>n(p.pts)+.4*n(p.fgm)-.7*n(p.fga)-.4*(n(p.fta)-n(p.ftm))+.7*n(p.oreb)+.3*n(p.dreb)+n(p.stl)+.7*n(p.ast)+.7*n(p.blk)-.4*n(p.pf)-n(p.to);
const eff=p=>n(p.pts)+n(p.reb)+n(p.ast)+n(p.stl)+n(p.blk)-(n(p.fga)-n(p.fgm))-(n(p.fta)-n(p.ftm))-n(p.to);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,type='dec')=>v==null||!Number.isFinite(v)?'—':v.toFixed(type==='int'?0:type==='ratio'?2:1)+(type==='pct'?'%':type==='pp'?' pp':'');
const cols=[
 ['GP','Games included','int'],['GmSc/G','Hollinger Game Score per game'],['EFF/G','Box-score efficiency per game'],['TS%','True shooting percentage','pct'],['rTS','TS% minus team TS% in games played','pp'],['eFG%','Effective field goal percentage','pct'],['2P%','Two-point shooting percentage','pct'],['3PAr','3PA / FGA','pct'],['FTr','FTA / FGA','ratio'],['PPS','Points per estimated shooting attempt','ratio'],['TOV%','Turnovers / (FGA + 0.44 FTA + TO)','pct'],['AST/TO','Assists per turnover','ratio'],['End share','Share of team FGA + 0.44 FTA + TO in games played; not usage%','pct'],['PTS share','Share of team points in games played','pct'],['REB share','Share of team rebounds in games played; not TRB%','pct'],['AST share','Share of team assists in games played','pct'],['Stocks/G','Steals plus blocks per game'],['STL share','Share of team steals in games played','pct'],['BLK share','Share of team blocks in games played','pct']
];
const playerGlossary=[
 [
  "GP",
  "Games played",
  "Number of eligible games in which the player has a recorded event, assist attribution, lineup appearance or box-score correction. Games without team shooting records are excluded from this advanced table.",
  "Count of eligible appearances",
  "A player with entries in 4 of 5 eligible games has GP = 4.",
  "A player who appears without any recorded activity may not be counted; this is not an official attendance record."
 ],
 [
  "GmSc/G",
  "Game Score per game",
  "Hollinger's weighted box-score measure of a player's single-game production, averaged across included games. Points, made shots, rebounds, assists, steals and blocks contribute positively; missed shots, fouls and turnovers reduce it.",
  "[PTS + 0.4 × FGM − 0.7 × FGA − 0.4 × (FTA − FTM) + 0.7 × OREB + 0.3 × DREB + STL + 0.7 × AST + 0.7 × BLK − 0.4 × PF − TO] / GP",
  "Game Scores of 12 and 18 average 15.0.",
  "Higher usually indicates a stronger box-score performance. It is volume-sensitive and does not measure every defensive contribution."
 ],
 [
  "EFF/G",
  "Efficiency per game",
  "A simple productivity measure that adds positive counting stats and subtracts missed shots and turnovers. Unlike Game Score, it gives each included event one point of weight.",
  "[PTS + REB + AST + STL + BLK − (FGA − FGM) − (FTA − FTM) − TO] / GP",
  "In one game, 15 points, 5 rebounds, 3 assists, 1 steal, 1 block, 4 missed shots, 1 missed FT and 2 turnovers yield 18 EFF.",
  "Higher is better as box-score production, but this is not PER or a per-minute measure."
 ],
 [
  "TS%",
  "True shooting percentage",
  "Measures scoring efficiency across twos, threes and free throws. A free-throw adjustment approximates how many shooting opportunities were consumed.",
  "100 × PTS / [2 × (FGA + 0.44 × FTA)]",
  "20 points on 12 FGA and 5 FTA gives 70.4%.",
  "Higher generally means more efficient scoring. It can exceed 100%; 0.44 is an estimate, especially at high-school level."
 ],
 [
  "rTS",
  "Relative true shooting",
  "The player's TS% compared with Heritage Hall's combined TS% in the same games in which the player appeared, including the player's own totals.",
  "Player TS% − team TS% (percentage points)",
  "60% player TS and 52% team TS yield +8.0 pp.",
  "Positive means more efficient than the team baseline. This is team-relative, not league-relative."
 ],
 [
  "eFG%",
  "Effective field goal percentage",
  "Adjusts ordinary field goal percentage to account for threes being worth 50% more than twos. Free throws are excluded.",
  "100 × (FGM + 0.5 × 3PM) / FGA",
  "6 makes on 10 attempts, including 2 threes, gives 70.0% eFG.",
  "Higher is better. Two players with identical FG% may have different eFG% because of shot mix."
 ],
 [
  "2P%",
  "Two-point field goal percentage",
  "The success rate on all two-point field goal attempts; removes threes from both makes and attempts.",
  "100 × (FGM − 3PM) / (FGA − 3PA)",
  "7 FGM on 12 FGA, including 3 threes on 4 attempts, gives 4/8 = 50%.",
  "Higher indicates better two-point accuracy. Does not distinguish layups from midrange shots."
 ],
 [
  "3PAr",
  "Three-point attempt rate",
  "The proportion of a player's field goal attempts taken from beyond the three-point line.",
  "100 × 3PA / FGA",
  "6 three-point attempts out of 15 shots gives 40%.",
  "Describes shot selection, not accuracy. Higher is not inherently better."
 ],
 [
  "FTr",
  "Free-throw attempt rate",
  "How frequently a player attempts free throws relative to field goal attempts. Displayed as a ratio, not as a percentage.",
  "FTA / FGA",
  "5 FTA and 10 FGA gives 0.50.",
  "Higher suggests more free-throw opportunities relative to shots; it does not directly count fouls drawn."
 ],
 [
  "PPS",
  "Points per estimated shooting attempt",
  "Points generated per shooting opportunity after accounting approximately for free throws.",
  "PTS / (FGA + 0.44 × FTA)",
  "20 points on 12 FGA and 5 FTA gives 1.41.",
  "Higher indicates better scoring efficiency; mathematically equal to twice TS expressed as a decimal."
 ],
 [
  "TOV%",
  "Turnover percentage",
  "Estimated fraction of a player's shot attempts, free-throw opportunities and turnovers that ended in a turnover.",
  "100 × TO / (FGA + 0.44 × FTA + TO)",
  "2 turnovers, 8 FGA and 4 FTA gives 17.0%.",
  "Lower generally indicates better ball security. Passes and assists are not counted in the denominator."
 ],
 [
  "AST/TO",
  "Assist-to-turnover ratio",
  "Compares the number of assists credited to a player with their turnovers.",
  "AST / TO",
  "6 assists and 2 turnovers gives 3.00.",
  "Higher generally indicates more successful creation relative to mistakes. Zero turnovers produces a dash rather than an infinite value."
 ],
 [
  "End share",
  "Offensive play-ending share",
  "The percentage of team shot attempts, estimated free-throw opportunities and turnovers attributable to the player, across games in which the player appeared.",
  "100 × player (FGA + 0.44 × FTA + TO) / team (FGA + 0.44 × FTA + TO)",
  "12 play-ending units out of 60 team units gives 20%.",
  "Measures full-game offensive load, not official USG%, because actual minutes and on-court possessions are not tracked."
 ],
 [
  "PTS share",
  "Team scoring share",
  "How much of Heritage Hall's player box-score scoring came from this player during games they appeared in.",
  "100 × player PTS / team PTS",
  "15 points out of 60 team points gives 25%.",
  "A measure of scoring responsibility, not efficiency. Full-game team totals include the player."
 ],
 [
  "REB share",
  "Team rebound share",
  "The percentage of Heritage Hall's recorded total rebounds credited to this player in games they appeared in.",
  "100 × player REB / team REB",
  "8 of 32 team rebounds gives 25%.",
  "Shows contribution to team rebounding; not official TRB%, which estimates available rebounds while on court."
 ],
 [
  "AST share",
  "Team assist share",
  "The percentage of Heritage Hall's recorded assists credited to this player during games they appeared in.",
  "100 × player AST / team AST",
  "5 of 15 team assists gives 33.3%.",
  "Measures playmaking contribution, not official AST%, which estimates teammate baskets assisted while on court."
 ],
 [
  "Stocks/G",
  "Steals plus blocks per game",
  "Combined recorded steals and blocks, averaged across the player's included games.",
  "(STL + BLK) / GP",
  "8 steals and 4 blocks over 4 games gives 3.0.",
  "Captures two disruptive defensive events, but misses positioning, contests and other defensive contributions."
 ],
 [
  "STL share",
  "Team steal share",
  "The portion of Heritage Hall's recorded steals made by this player during games they appeared in.",
  "100 × player STL / team STL",
  "4 of 10 team steals gives 40%.",
  "Shows contribution to team steals; it is not the probability of stealing an opponent possession."
 ],
 [
  "BLK share",
  "Team block share",
  "The portion of Heritage Hall's recorded blocks credited to this player during games they appeared in.",
  "100 × player BLK / team BLK",
  "3 of 8 team blocks gives 37.5%.",
  "Shows contribution to team rim/shot defense; not official BLK%, which uses on-court opponent two-point attempts and minutes."
 ]
];
const teamGlossary=[
 [
  "eFG% advantage",
  "Difference between our and opponents' effective shooting accuracy, accounting for the extra value of threes.",
  "Our eFG% − opponent eFG%",
  "55% versus 48% = +7 pp. Positive favors us."
 ],
 [
  "Turnover rate advantage",
  "Compares how often each team loses the ball relative to its recorded offensive play-ending opportunities.",
  "Opponent TOV% − our TOV%",
  "18% versus our 13% = +5 pp. Positive favors us."
 ],
 [
  "Offensive rebound rate advantage",
  "Compares each team's success recovering its own misses among recorded offensive and opponent defensive rebounds.",
  "Our OREB% − opponent OREB%; OREB% = 100 × OREB / (OREB + opponent DREB)",
  "35% versus 25% = +10 pp. Positive favors us."
 ],
 [
  "Free-throw factor advantage",
  "Compares made free throws relative to field goal attempts, combining free-throw volume and conversion.",
  "100 × (our FTM / our FGA − opponent FTM / opponent FGA)",
  "0.25 versus 0.15 = +10 pp. Positive favors us."
 ],
 [
  "Our free-throw factor",
  "Made free throws per field goal attempt, expressed as a percentage. One of the Four Factors.",
  "100 × our FTM / our FGA",
  "12 FTM and 48 FGA gives 25%. Distinct from FTr, which uses attempts."
 ],
 [
  "Opponent free-throw factor",
  "Opponent made free throws relative to its field goal attempts.",
  "100 × opponent FTM / opponent FGA",
  "8 FTM and 40 FGA gives 20%. Lower generally favors us."
 ],
 [
  "Turnover margin / game",
  "Average difference between opponent and Heritage Hall turnovers in comparable games.",
  "(Opponent TO − our TO) / comparable GP",
  "Forcing 15 and committing 10 gives +5. Positive favors us."
 ],
 [
  "Rebound margin / game",
  "Average difference in total recorded rebounds.",
  "(Our REB − opponent REB) / comparable GP",
  "35 rebounds versus 29 gives +6."
 ],
 [
  "Extra FGA / game",
  "Average advantage in recorded field goal attempts, regardless of makes.",
  "(Our FGA − opponent FGA) / comparable GP",
  "55 attempts versus 49 gives +6."
 ],
 [
  "3-point scoring margin / game",
  "Average difference in points generated specifically from made threes.",
  "3 × (Our 3PM − opponent 3PM) / comparable GP",
  "8 threes versus 5 gives +9 points."
 ],
 [
  "Free-throw scoring margin / game",
  "Average difference in points from made free throws.",
  "(Our FTM − opponent FTM) / comparable GP",
  "14 makes versus 9 gives +5 points."
 ],
 [
  "Estimated possessions / game",
  "Approximates how many offensive possessions each side had by averaging the two estimates. Offensive rebounds continue a possession rather than start one.",
  "Team estimate = FGA − OREB + TO + 0.44 × FTA; average both teams, then divide by comparable GP.",
  "Estimates of 62 and 60 give 61.0 possessions. Not clock-adjusted pace."
 ],
 [
  "Estimated offensive rating",
  "Points scored per 100 estimated shared possessions, normalizing for game tempo.",
  "100 × our scoreboard points / shared estimated possessions",
  "72 points on 60 estimated possessions gives 120.0. Higher is better."
 ],
 [
  "Estimated defensive rating",
  "Points allowed per 100 estimated shared possessions.",
  "100 × opponent scoreboard points / shared estimated possessions",
  "54 points allowed on 60 estimated possessions gives 90.0. Lower is better."
 ],
 [
  "Estimated net rating",
  "Difference between offensive and defensive ratings calculated on the same set of comparable games.",
  "Estimated ORtg − estimated DRtg",
  "120.0 − 90.0 = +30.0. Positive indicates a scoring advantage per 100 possessions."
 ],
 [
  "Steals per 100 estimated opponent possessions",
  "How frequently our team records steals relative to opponent offensive possession estimates.",
  "100 × our STL / opponent estimated possessions",
  "9 steals over 60 estimated opponent possessions gives 15.0."
 ],
 [
  "Blocks per 100 opponent FGA",
  "Our recorded shot blocks relative to every opponent field goal attempt.",
  "100 × our BLK / opponent FGA",
  "4 blocks on 50 opponent attempts gives 8.0. Not standard player BLK%, which uses two-point attempts and minutes."
 ],
 [
  "Stocks / game",
  "Combined team steals and blocks averaged over games with usable defensive records.",
  "(Our STL + our BLK) / eligible GP",
  "8 steals and 3 blocks in one game gives 11."
 ],
 [
  "Scoring consistency (SD)",
  "Population standard deviation of points scored in eligible final games. Describes game-to-game variation rather than scoring level.",
  "Square root of the mean squared difference from average final-game points.",
  "Scores of 50 and 70 give SD = 10.0. Lower means more consistent; at least two final games are required."
 ]
];
function totals(players){return Object.fromEntries(keys.map(k=>[k,sum(players,k)]));}
function buildPlayers(games,playersFor,played){
 const people=new Map();let incomplete=0,eligible=0;
 for(const g of games){
  const players=playersFor(g),team=totals(players);
  if(team.fga<=0&&team.fta<=0){incomplete++;continue;}
  eligible++;
  for(const p of players){
   if(!played(g,p.name))continue;
   if(!people.has(p.name))people.set(p.name,{name:p.name,gp:0,p:totals([]),team:totals([]),gs:0,eff:0});
   const x=people.get(p.name);x.gp++;x.gs+=gs(p);x.eff+=eff(p);
   for(const k of keys){x.p[k]+=n(p[k]);x.team[k]+=n(team[k]);}
  }
 }
 const rows=[...people.values()].map(x=>{
  const p=x.p,t=x.team,pt=ts(p),tt=ts(t);
  return {name:x.name,values:[x.gp,div(x.gs,x.gp),div(x.eff,x.gp),pt,pt!=null&&tt!=null?pt-tt:null,efg(p),pct(p.fgm-p.tpm,p.fga-p.tpa),pct(p.tpa,p.fga),div(p.fta,p.fga),div(p.pts,tsa(p)),pct(p.to,use(p)),div(p.ast,p.to),pct(use(p),use(t)),pct(p.pts,t.pts),pct(p.reb,t.reb),pct(p.ast,t.ast),div(p.stl+p.blk,x.gp),pct(p.stl,t.stl),pct(p.blk,t.blk)]};
 }).sort((a,b)=>(b.values[1]??-Infinity)-(a.values[1]??-Infinity)||a.name.localeCompare(b.name));
 return {rows,incomplete,eligible};
}
function teamRows(games,playersFor,tagsFor){
 const data=games.map(g=>root.CourtsideTeamSeason.gameData(g,totals(playersFor(g)),tagsFor(g)));
 const own=d=>d.ownComplete,fg=d=>d.oppShotsKnown,ft=d=>d.oppFtKnown,reb=d=>d.ownRebKnown&&d.oppRebKnown,to=d=>d.oppOtherKnown,score=d=>d.scoreKnown;
 const both=(...fns)=>d=>fns.every(f=>f(d));
 const ownPoss=both(own,d=>d.ownRebKnown,d=>d.our.poss>0),oppPoss=both(fg,ft,reb,to,d=>d.other.poss>0);
 const matched=both(score,ownPoss,oppPoss);
 const row=(label,filter,calc,type='dec',note='')=>{
  const list=data.filter(filter);return {label,gp:list.length,value:list.length?calc(list):null,type,note};
 };
 const side=(l,s)=>l.map(d=>d[s]),a=(l,k)=>sum(side(l,'our'),k),b=(l,k)=>sum(side(l,'other'),k);
 const edge=(l,fn,reverse=false)=>{const x=fn(side(l,'our')),y=fn(side(l,'other'));return x==null||y==null?null:reverse?y-x:x-y;};
 const rate=(top,bot)=>l=>pct(sum(l,top),sum(l,bot));
 const net=(l,k)=>a(l,k)-b(l,k);
 const rating=(l,which)=>{const poss=(a(l,'poss')+b(l,'poss'))/2;return pct(which==='our'?a(l,'score'):b(l,'score'),poss);};
 const rows=[
 row('eFG% advantage',both(own,fg),l=>edge(l,rate('efgMade','fga')),'pp','Our eFG% − opponent eFG%'),
 row('Turnover rate advantage',both(own,to,fg,ft),l=>edge(l,rate('to','tovDen'),true),'pp','Opponent TOV% − our TOV%; positive favors us'),
 row('Offensive rebound rate advantage',reb,l=>edge(l,rate('oreb','orebOpp')),'pp','Our ORB% − opponent ORB%'),
 row('Free-throw factor advantage',both(own,fg,d=>d.oppMadeKnown),l=>edge(l,rate('ftm','fga')),'pp','Our FTM/FGA − opponent FTM/FGA'),
 row('Our free-throw factor',own,l=>pct(a(l,'ftm'),a(l,'fga')),'pct','FTM / FGA; fourth factor, not FTA/FGA'),
 row('Opponent free-throw factor',both(fg,d=>d.oppMadeKnown),l=>pct(b(l,'ftm'),b(l,'fga')),'pct','Opponent FTM / FGA'),
 row('Turnover margin / game',both(own,to),l=>(b(l,'to')-a(l,'to'))/l.length,'dec','Opponent turnovers − our turnovers'),
 row('Rebound margin / game',reb,l=>net(l,'reb')/l.length),
 row('Extra FGA / game',both(own,fg),l=>net(l,'fga')/l.length),
 row('3-point scoring margin / game',both(own,d=>d.oppMadeKnown),l=>net(l,'threePts')/l.length),
 row('Free-throw scoring margin / game',both(own,d=>d.oppMadeKnown),l=>net(l,'ftm')/l.length),
 row('Estimated possessions / game',matched,l=>(a(l,'poss')+b(l,'poss'))/(2*l.length),'dec','Average of both teams’ estimated possessions; not minute-adjusted pace'),
 row('Estimated offensive rating',matched,l=>rating(l,'our'),'dec','Points per 100 shared estimated possessions'),
 row('Estimated defensive rating',matched,l=>rating(l,'other'),'dec','Points allowed per 100 shared estimated possessions'),
 row('Estimated net rating',matched,l=>rating(l,'our')-rating(l,'other'),'dec','ORtg − DRtg using the same games and possession denominator'),
 row('Steals per 100 estimated opponent possessions',both(own,oppPoss),l=>pct(a(l,'stl'),b(l,'poss'))),
 row('Blocks per 100 opponent FGA',both(own,fg),l=>pct(a(l,'blk'),b(l,'fga')),'dec','All blocks / opponent FGA; not standard BLK%'),
 row('Stocks / game',d=>d.ownDefenseKnown,l=>(a(l,'stl')+a(l,'blk'))/l.length),
 row('Scoring consistency (SD)',both(score,d=>d.g.status==='Final'),l=>{if(l.length<2)return null;const avg=a(l,'score')/l.length;return Math.sqrt(l.reduce((s,d)=>s+(d.our.score-avg)**2,0)/l.length);},'dec','Population standard deviation of final game points')
 ];
 return {rows,games:data.length};
}
function render(games,playersFor,played,tagsFor){
 const p=buildPlayers(games,playersFor,played),t=teamRows(games,playersFor,tagsFor);
 return '<p class="muted">Calculated from recorded box scores only. No additional tracking. Tap a player-table heading to sort. Blank or untracked denominators show —.</p>'+
 '<h3>Team advanced metrics</h3><p class="muted">Four Factors, possession efficiency and differential stats. Each comparison uses only games with data for both required sides.</p>'+
 '<div class="tablewrap"><table class="season-team-table advanced-team-table"><thead><tr><th>Metric</th><th>Value</th><th>Games used</th></tr></thead><tbody>'+t.rows.map(r=>'<tr><th scope="row">'+esc(r.label)+(r.note?'<small>'+esc(r.note)+'</small>':'')+'</th><td>'+fmt(r.value,r.type)+'</td><td>'+r.gp+'/'+t.games+'</td></tr>').join('')+'</tbody></table></div>'+
 '<h3>Player advanced metrics</h3><p class="muted">'+p.eligible+' eligible game(s)'+(p.incomplete?' · '+p.incomplete+' game(s) without team shooting records excluded':'')+'. Team shares are shares of whole-game totals in games the player appeared in, not on-court rates.</p>'+
 '<div class="tablewrap"><table class="season-team-table advanced-player-table"><thead><tr><th>Player</th>'+cols.map((c,i)=>'<th><button type="button" data-adv-col="'+i+'" title="'+esc(c[1])+'">'+esc(c[0])+' ↕</button></th>').join('')+'</tr></thead><tbody>'+p.rows.map(r=>'<tr><th scope="row">'+esc(r.name)+'</th>'+r.values.map((v,i)=>'<td data-sort="'+(v==null?'':v)+'">'+fmt(v,cols[i][2])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
 renderGlossary();

}
function renderGlossary(){
 const entry=(abbr,name,description,formula,example,interpretation='')=>'<dt>'+esc(abbr)+(name?' — '+esc(name):'')+'</dt><dd><p>'+esc(description)+'</p><p><b>Formula:</b> '+esc(formula)+'</p><p><b>Example:</b> '+esc(example)+'</p>'+(interpretation?'<p><b>Interpretation:</b> '+esc(interpretation)+'</p>':'')+'</dd>';
 return '<details class="advanced-definitions"><summary>Glossary · definitions, formulas and examples</summary>'+
 '<p class="muted">All season shooting rates are weighted by attempts. Team-relative player statistics compare full-game team totals across that player’s included appearances. Dashes indicate unavailable or undefined data. The 0.44 free-throw coefficient is an NBA-style estimate, not a high-school-specific calibration. Examples are illustrative, not actual Heritage Hall statistics.</p>'+
 '<h3>Player advanced statistics</h3><dl>'+playerGlossary.map(r=>entry(...r)).join('')+'</dl>'+
 '<h3>Team advanced statistics</h3><p class="muted">Comparisons use the same eligible games for both teams. Historical missing opponent stats are not treated as zero.</p><dl>'+teamGlossary.map(([name,d,f,e])=>entry(name,'',d,f,e)).join('')+'</dl>'+
 '<h3>Why certain advanced stats are unavailable</h3><p>PER, BPM, VORP, Win Shares, official USG%, official player rebound/assist/steal/block percentages, and on/off require minutes, lineup data, league baselines or other inputs not available here. This tracker uses explicitly labeled alternatives instead of inventing those values.</p>'+
 '<p>Abbreviations: PTS = points; FGM/FGA = field goals made/attempted; 3PM/3PA = threes made/attempted; FTM/FTA = free throws made/attempted; REB = rebounds; OREB/DREB = offensive/defensive rebounds; AST = assists; STL = steals; BLK = blocks; PF = personal fouls; TO = turnovers; GP = games included; pp = percentage points.</p>'+
 '<p class="muted">Formula references: <a href="https://www.basketball-reference.com/about/glossary.html" target="_blank" rel="noopener noreferrer">Basketball Reference glossary</a> · <a href="https://www.basketball-reference.com/about/factors.html" target="_blank" rel="noopener noreferrer">Four Factors</a>. Team shares, relative TS and the shared-possession estimates are tracker-specific adaptations.</p></details>';
}
function mount(node,games,playersFor,played,tagsFor){
 const html=render(games,playersFor,played,tagsFor);
 if(node.dataset.rendered===html)return;
 node.innerHTML=html;node.dataset.rendered=html;
 if(!node.dataset.sortBound){node.dataset.sortBound='1';node.addEventListener('click',e=>{
 const button=e.target.closest('[data-adv-col]');if(!button)return;
 const table=button.closest('table'),i=Number(button.dataset.advCol)+1,body=table.tBodies[0],key=String(i),desc=table.dataset.sortCol!==key||table.dataset.sortDir!=='desc';
 table.dataset.sortCol=key;table.dataset.sortDir=desc?'desc':'asc';
 const rows=[...body.rows];rows.sort((a,b)=>{const x=a.cells[i].dataset.sort,y=b.cells[i].dataset.sort;if(x==='')return y===''?0:1;if(y==='')return -1;return desc?Number(y)-Number(x):Number(x)-Number(y);});rows.forEach(r=>body.append(r));
 });}
}
root.CourtsideAdvanced={buildPlayers,teamRows,render,mount};
})(typeof window!=='undefined'?window:globalThis);
