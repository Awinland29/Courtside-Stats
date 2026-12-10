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
 '<details class="advanced-definitions"><summary>Metric definitions &amp; limitations</summary><p class="muted">Estimated free-throw possessions use 0.44 (NBA-style approximation; not calibrated to high school). GmSc = PTS + .4 FGM − .7 FGA − .4 missed FT + .7 OREB + .3 DREB + STL + .7 AST + .7 BLK − .4 PF − TO. EFF = PTS + REB + AST + STL + BLK − missed FG − missed FT − TO. Shares do not require minutes. PER, BPM, VORP, win shares, actual usage%, and on/off are not available reliably with current inputs.</p><dl>'+cols.map(c=>'<dt>'+esc(c[0])+'</dt><dd>'+esc(c[1])+'</dd>').join('')+'</dl></details>';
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
