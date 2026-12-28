import {autoPace,paceText} from './film-pace.mjs';
import {screenFilm,inactiveCredit,localReport,removePendingSample,isBroadcastSample} from './film-local.mjs';
import {gpuReady,startGPU} from './film-gpu.mjs';
import {columns,values,comparison,involved} from './film-report.mjs';
import {readCheckpoints,sameVideo,scoring} from './film-checkpoints.mjs';
import {reader,layout,scoreTracker} from './film-score.mjs';
import {kinds,period,lengthOf,stamp,parseClock,jersey,ordered,validate,compute,projection} from './film-stats.mjs';
import {newSuggestions,readiness,reconcile,openModel,tabSource,scanTab,scanFile,analyze} from './film-vision.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const signed=n=>n==null?'—':(n>0?'+':'')+String(+n.toFixed(1));
const rate=n=>n==null?'—':n.toFixed(1);
const net=(a,b)=>a+'–'+b;
const options=items=>items.map(([val,label])=>`<option value="${esc(val)}">${esc(label)}</option>`).join('');
const table=(headers,rows)=>`<div class="tablewrap"><table><thead><tr>${headers.map(h=>'<th>'+esc(h)+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
const box=p=>[p.pts,p.fgm+'/'+p.fga,p.tpm+'/'+p.tpa,p.ftm+'/'+p.fta,p.orb+p.drb,p.orb,p.drb,p.ast,p.stl,p.blk,p.to,p.pf,p.charge,p.floor,p.id==null?p.kill:'—'];
const killLabels=['Defense','Stop 1','Stop 2','Stop 3'];
const killRows=(kills,opponent)=>kills.awards.map(a=>[a.side==='us'?'Our team':opponent,
 ...a.stops.map(e=>period(e.q)+' '+stamp(e.left)+' · '+(e.kind==='to'?'Turnover':e.kind==='end'?'Buzzer':kinds[e.kind]))]);
const labels=['PTS','FG','3PT','FT','REB','ORB','DRB','AST','STL','BLK','TO','PF','CHG','Floor','Kills'];
const rotation=['lineup','sub','mark','end'];
const fresh=()=>({rows:[],pending:[],color:''});
const describe=e=>{
 if(e.kind==='sub')return '#'+(e.n||'?')+' out → #'+(e.a||'?')+' in';
 if(e.kind==='lineup')return 'Starting five · '+(e.n||'?');
 return (e.side==='opp'?'Opp ':e.side==='unknown'?'Team? ':'')+(e.n?'#'+e.n+' · ':'')+
  (Object.hasOwn(kinds,e.kind)?kinds[e.kind]:'Check play')+(e.a?' · AST #'+e.a:'');
};
function validUrl(s){
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function download(name,content,mime){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}));
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function csv(rows){
 return rows.map(r=>r.map(v=>{
  const s=String(v??'');
  return '"'+((typeof v==='string'&&/^\s*[=+@-]/.test(s)&&!/^[-+]\d+(\.\d+)?$/.test(s))?"'":'')+s.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
}
const impactLabels=['Player','MIN','+/−','Off MIN','Off +/−','On/off Δ/32','PTS/32','USG%','BPM*','Sub in','Sub out'];
const impact=(r,name)=>r.players.map(p=>[name(p.id),stamp(p.sec),signed(p.pm),stamp(p.off),signed(p.offPm),
 signed(p.delta),rate(p.per32),rate(p.usage),signed(p.bpm),p.subIn,p.subOut]);
const lineups=r=>r.stints.map(s=>[period(s.q),stamp(s.start),stamp(s.end),s.ids.map(n=>'#'+n).join('  '),stamp(s.start-s.end),s.us,s.opp,signed(s.us-s.opp)]);
const stintLabels=['Period','In','Out','Five on court','MIN','For','Against','+/−'];
const newGame={id:'_practice',date:'',opponent:'Local review',roster:[]};
const html=`
 <div class="fi-head">
  <h1>Film review</h1>
  <select id="fi-game" aria-label="Film game"></select>
  <button id="fi-save" hidden>Save to game</button>
  <button class="secondary" id="fi-export">Export CSV</button>
 </div>
 <div class="fi-row fi-small"><span id="fi-sync" role="status"></span><button type="button" class="fi-link" id="fi-reload" hidden>Load saved copy</button></div>
 <div id="fi-warning" role="alert" hidden></div>
 <details id="fi-availability" hidden>
  <summary id="fi-dnp-title">Did not play</summary>
  <p>Check players who sat out this game. Their credits stay in the log for review and are excluded from film totals.</p>
  <fieldset id="fi-dnp" aria-label="Players who did not play"></fieldset>
 </details>
 <div id="fi-quality" role="alert" hidden></div>
 <div class="fi-row" id="fi-start">
  <button id="fi-choose">Choose game video</button>
  <label id="fi-local-label" hidden>Our jerseys <select id="fi-local-color"><option value="">Choose color</option>${['white','navy','light','dark','gold','black','blue'].map(c=>'<option>'+c+'</option>').join('')}</select></label>
  <label id="fi-speed-label" hidden>Scan speed <select id="fi-speed" aria-describedby="fi-plan">
   <option value="auto" selected>Auto · 30 min target</option><option value="quick">Quick draft</option><option value="single">Standard</option><option value="double">Double-check</option>
  </select></label>
  <button id="fi-generate" type="button" disabled>Generate full report</button>
  <button id="fi-pause" class="secondary" hidden>Pause</button>
  <button class="fi-link" id="fi-reset" type="button" hidden>Reset scan</button>
  <button class="fi-link" id="fi-undo-reset" type="button" hidden>Undo reset</button>
  <button class="secondary" id="fi-setup">Scan options</button>
  <button class="secondary" id="fi-split" type="button">Split MP4</button>
  <input type="file" id="fi-clip-input" accept="video/mp4,.mp4" hidden>
  <span id="fi-ready" role="status"></span>
 </div>
 <div id="fi-local" hidden>
  <div id="fi-filename"></div>
  <div id="fi-plan"></div>
  <progress id="fi-meter" max="1" value="0" hidden></progress>
  <div id="fi-pace"></div>
  <div id="fi-summary"></div>
  <div id="fi-issues"></div>
 </div>
 <div class="fi-row" id="fi-review-actions" hidden>
  <button class="secondary" id="fi-flagged" type="button"></button>
  <span>Check these first. Other plays can still be wrong or missing.</span>
 </div>
 <div id="fi-clips" class="card" hidden>
  <div class="fi-row">
   <h2>Game clips</h2>
   <button type="button" id="fi-clip-all" class="fi-push" hidden>Save all</button>
   <button type="button" id="fi-clip-done" class="fi-link">Close</button>
  </div>
  <p id="fi-clip-status" role="status"></p>
  <div id="fi-clip-list"></div>
 </div>
 <div id="fi-remote" class="card" hidden></div>
 <section class="card" id="fi-players">
  <div class="fi-row">
   <h2>Local player stats</h2>
   <select aria-label="Player stat category" id="fi-category">
    <option value="box">Box score</option><option value="shooting">Shooting</option>
    <option value="advanced">Advanced</option><option value="coach">Coach stats</option>
    <option value="impact">Minutes &amp; impact</option><option value="court">On-court rates</option>
    <option value="teams">Team comparison</option>
   </select>
   <select id="fi-span" aria-label="Review period"><option value="all">Full game</option><option value="first">First half</option><option value="second">Second half</option><option value="1">Q1</option><option value="2">Q2</option><option value="3">Q3</option><option value="4">Q4</option><option value="ot">Overtime</option></select>
   <select id="fi-include" aria-label="Stat source"><option value="draft">Film draft</option><option value="confirmed">Confirmed only</option></select>
   <button class="secondary fi-push" id="fi-download">Export table</button>
  </div>
  <p id="fi-explain"></p>
  <div id="fi-stats"></div>
  <p id="fi-method"></p>
  <details id="fi-kills" hidden><summary id="fi-kill-count"></summary>
   <p>Three consecutive scoreless possessions by the opposing team earn one kill. The next three earn another. Streaks carry across periods. Your own offense never changes your defensive streak. One opposing free throw made resets it.</p>
   <p id="fi-kill-status"></p>
   <div id="fi-kill-table"></div>
  </details>
 </section>
 <section class="card">
  <div id="fi-reference" hidden></div>
  <div class="fi-row" id="fi-controls">
   <button id="fi-open" hidden>Open Hudl ↗</button>
   <button id="fi-link" class="secondary">Add film link</button>
   <button id="fi-tab" class="secondary">Share video tab</button>
   <button id="fi-file" class="secondary">Choose video file</button>
   <button id="fi-split-loaded" class="secondary" hidden>Split this MP4</button>
   <input hidden id="fi-input" type="file" accept="video/*">
   <button id="fi-close" class="fi-link" hidden>Disconnect video</button>
  </div>
  <form id="fi-url-form" class="fi-row" hidden>
   <input type="url" id="fi-url" maxlength="1000" placeholder="https://app.hudl.com/…" aria-label="Film link">
   <button>Save link</button>
  </form>
  <p id="fi-source">Open the game and hide all Hudl tags. Share just the video tab, or select a full game file for a seekable review. Video stays on this device.</p>
  <div id="fi-screen" hidden><video muted playsinline id="fi-video"></video><div id="fi-region" hidden></div><div id="fi-left" hidden></div><div id="fi-right" hidden></div><div id="fi-draw" hidden></div></div>
  <div class="fi-row" id="fi-crop" hidden>
   <span>Drag across the preview to include only the court and scoreboard.</span>
   <button class="fi-link" id="fi-full">Use whole tab</button>
   <label><input type="checkbox" id="fi-court"> Only court and scoreboard visible</label>
  </div>
  <div class="fi-row fi-ai">
   <label>Scan mode <select id="fi-mode"><option value="vision" id="fi-vision">AI plays</option><option value="gpu" id="fi-gpu" disabled>AI plays · WebGPU</option><option value="board">Scoreboard only</option></select></label>
   <label id="fi-uniform">Our jerseys <select id="fi-color"><option value="">Choose color</option>${['white','navy','light','dark','gold','black','blue'].map(c=>'<option>'+c+'</option>').join('')}</select></label>
   <label id="fi-ours-label" hidden>Our score <select id="fi-ours"><option value="right">Right</option><option value="left">Left</option></select></label>
   <button class="secondary" id="fi-sample" hidden>Test 18 seconds</button>
   <button id="fi-run" disabled>Scan full game</button>
   <button id="fi-stop" hidden class="secondary">Stop</button>
   <span id="fi-ai-status" role="status">Checking for on-device AI…</span>
  </div>
  <p id="fi-trial" hidden></p>
  <div id="fi-board" hidden>
   <div class="fi-row">
    <label>Scoreboard layout <select id="fi-layout"><option value="ocs">OCS broadcast</option><option value="custom">Select score areas</option></select></label>
    <button id="fi-draw-left" class="secondary">Set left score</button>
    <button id="fi-draw-right" class="secondary">Set right score</button>
    <button id="fi-read" class="secondary">Test score</button>
    <strong id="fi-reading"></strong>
   </div>
   <p id="fi-instructions"></p>
  </div>
  <p id="fi-progress" role="status" hidden></p>
 </section>
 <section class="card">
  <div class="fi-row"><h2>Game log</h2>
    <select id="fi-filter" aria-label="Filter plays by player"><option value="">All players</option></select>
    <button id="fi-queue" class="secondary">Suggestions</button>
    <button id="fi-log" class="secondary">Confirmed</button>
    <button id="fi-add" class="fi-push">+ Add play</button>
    <button id="fi-five" class="secondary">Starting five</button>
    <button id="fi-sub" class="secondary">Sub</button>
    <button id="fi-end" class="secondary">End period</button>
  </div>
  <p id="fi-court-now"></p>
  <form id="fi-editor" hidden>
   <div class="fi-row">
    <label>Period<select id="fi-period"><option value="">—</option>${options(Array.from({length:14},(_,i)=>[i+1,period(i+1)]))}</select></label>
    <label>Game clock<input id="fi-clock" maxlength="5" placeholder="7:35" inputmode="text"></label>
    <label>Play<select id="fi-kind"><option value="">Choose play</option>${options(Object.entries(kinds).filter(([key])=>key!=='pass'))}</select></label>
    <label id="fi-which">Team<select id="fi-team"><option value="us">Us</option><option value="opp">Opponent</option><option value="unknown">Unknown</option></select></label>
    <label id="fi-who"><span>Jersey</span><input id="fi-n" placeholder="#" autocomplete="off"></label>
    <label id="fi-other"><span>Assist</span><input id="fi-a" maxlength="2" placeholder="#" inputmode="numeric" autocomplete="off"></label>
    <button id="fi-submit">Confirm</button><button class="fi-link" type="button" id="fi-cancel">Cancel</button>
   </div>
   <p id="fi-advice"></p><p id="fi-error" role="alert"></p>
  </form>
  <div id="fi-list"></div>
 </section>
 <section class="card">
  <div class="fi-row"><h2>Review checks</h2><strong id="fi-score"></strong><span id="fi-breakdown"></span></div>

  <p id="fi-checks"></p>

  <details id="fi-stints"><summary>Lineup stints</summary><div id="fi-stint-table"></div></details>
  <details><summary>How film stats work</summary>
   <p>Review all four quarters and any overtime. Enter each period’s five, every substitution and the last buzzer. Use the game clock at the stoppage. The time on the video only locates a clip. For a substitution between free throws, record the plays in the order they happened.</p>
   <p>Minutes run to the last confirmed clock. On/off Δ/32 is the team’s point margin per 32 minutes with the player on court minus the rate while seated. A dash means one of those intervals is missing. Short stints can produce extreme rates. USG% is the player’s share of team attempts plus 0.44 × free throw attempts plus turnovers during their stints.</p>
   <p>BPM* is an experimental game estimate, in points per 100 estimated possessions. It uses <a href="https://www.basketball-reference.com/about/bpm2.html" target="_blank" rel="noopener noreferrer">Myers’ NBA coefficients</a>, roster positions (neutral if missing), a neutral creation role, both teams’ combined scoring efficiency and half the game net rating as the team target. It has no high school league or strength-of-schedule adjustment. Read it only when both teams’ box scores are complete.</p>
   <p>Film counts team kills from three straight stops, including across quarters. Use a defensive rebound, steal, charge taken or the other team’s turnover to record a stop. An offensive rebound continues the possession. For a stop with no other box score event, use Other scoreless stop and select the defense. Do not log the same stop twice. Unreadable jerseys can stay blank for team credit. Match duplicate numbers to the correct player before using individual stats.</p>
   <p>Scan film uses Chrome’s local image model on sampled frames. It can miss plays, misread jerseys and count replays. Check the film before confirming. Suggestions and edits stay separate from Live, Hudl reference and season reports.</p>
  </details>
 </section>`;

export function mount(root,api,localGames){
 root.innerHTML=html;
 const $=k=>root.querySelector('#fi-'+k);
 const video=$('video'),ui=k=>$(k).value;
 const warn=msg=>{$('warning').textContent=msg;$('warning').hidden=!msg;};
 const progress=msg=>{if(run)$('ready').textContent=msg;$('progress').textContent=msg;$('progress').hidden=!msg;};
 let game,games=[],scope,key,rev=0,dirty=false,draft=fresh(),checkpoint={},localUrl='',serial=0;
 let pending=true,editing=null,source=null,run=null,crop=null,drag=null,available='unavailable',saving=false;
 let result,unique={},loaded=false,review=null;
 let custom={},drawing=null;
 let gpu=false,checking=true,report=null;
 const boardMode=()=>ui('mode')==='board';
 const preset=()=>ui('layout')==='custom'?custom:layout;
 const readyBoard=()=>!!(preset().left&&preset().right);
 function outline(k,rect){
  const el=$(k);
  el.hidden=!rect;
  if(rect)el.style.inset=[rect[1],1-rect[2],1-rect[3],rect[0]].map(x=>(100*x).toFixed(4)+'%').join(' ');
 }
 function boardSettings(){
  const board=boardMode(),manual=ui('layout')==='custom',busy=!!run;
  $('uniform').hidden=board;$('ours-label').hidden=!board;
  $('board').hidden=!board||!source;
  for(const f of ['mode','layout','ours','draw-left','draw-right','read'])$(f).disabled=busy;
  $('draw-left').hidden=$('draw-right').hidden=!manual;
  $('draw').hidden=!drawing;
  $('read').disabled=busy||!readyBoard()||!!drawing;
  const [x,y,r,b]=crop||[0,0,1,1];
  for(const k of ['left','right']){
   const coords=preset()[k];
   outline(k,board&&source&&!busy&&coords?coords.map((p,i)=>i%2?y+p*(b-y):x+p*(r-x)):null);
  }
  $('instructions').textContent=drawing?'Drag a tight box around the '+drawing+' score, allowing room for two digits.':
   (manual?'Pause on a play and mark the two score areas. Use bright numbers on a dark background. ':'Use the full OCS broadcast picture. Line the two outlines up with the scores. ')+
   'Test the score, then start at 0–0. This mode flags score changes only. Confirm the play, player and game clock from film.';
 }

 function shared(){return !!scope&&game?.id!==newGame.id&&!game?.local;}
 function checkpoints(){
  const box=$('reference');
  box.hidden=!review||!sameVideo(review.url,game.url||localUrl);
  if(box.hidden){box.innerHTML='';return;}
  const points=scoring(review.periods);
  box.innerHTML='<div class="fi-row"><h2>Broadcast score</h2><strong>Heritage Hall '+points.at(-1)[0]+' · '+esc(review.opponent)+' '+points.at(-1)[1]+'</strong></div>'+
   table(['Team','Q1','Q2','Q3','Q4','Final'],[['Heritage Hall',...points.map(r=>r[0])],[review.opponent,...points.map(r=>r[1])]])+
   '<p>'+esc(review.notes)+'</p><details><summary>'+review.marks.length+' film checkpoints · independent of the play log</summary>'+
   '<p>Scores by game clock. The selected video may start at a different time.</p>'+
   table(['Period','Game clock','Heritage Hall',review.opponent],review.marks.map(([,q,t,a,b])=>[q,t,a,b]))+'</details>';
 }
 function players(){
  unique={};
  for(const [name,num,pos] of game.roster||[]){
   const n=String(num);
   if(jersey(n))unique[n]=Object.hasOwn(unique,n)?null:{name,pos};
  }
 }
 const name=n=>'#'+n+(unique[n]?' '+unique[n].name:unique[n]===null?' · check jersey':'');
 const inactive=()=>draft.dnp||[];
 const activeNumbers=()=>Object.keys(unique).filter(n=>!inactive().includes(n)&&unique[n]);
 function availability(){
  const ids=[...new Set([...Object.keys(unique),...inactive()])].sort((a,b)=>+a- +b);
  $('availability').hidden=!ids.length;
  $('dnp-title').textContent='Did not play · '+(inactive().length?inactive().map(n=>'#'+n).join(', '):'Select players');
  $('dnp').innerHTML=ids.map(n=>'<label><input type="checkbox" value="'+esc(n)+'" '+(inactive().includes(n)?'checked':'')+'>'+esc(name(n))+'</label>').join('');
 }
 $('dnp').onchange=event=>{
  if(!loaded||run||saving)return;
  const n=event.target.value;
  if(!jersey(n))return;
  const ids=new Set(inactive());
  if(event.target.checked)ids.add(n);else ids.delete(n);
  draft.dnp=[...ids];persist();availability();render();
 };
 const positions=()=>Object.fromEntries(Object.entries(unique).map(([n,p])=>[n,p?.pos]));
 function persist(change=true){
  if(change){dirty=true;delete checkpoint.undo;}
  try{
   localStorage.setItem(key,JSON.stringify({draft,rev,dirty,checkpoint,localUrl}));
   status();
  }catch{warn('Could not save on this device. Export CSV or save to your game before leaving.');}
 }
 function status(){
  $('sync').textContent=shared()?(dirty?'Saved on this device · changes waiting to save to game':rev?'Saved to this game · film only':'Separate film review · Live stays unchanged'):'Saved on this device · use your box-score link for shared games';
  $('save').hidden=!shared();$('save').disabled=saving||!dirty;
  $('dnp').disabled=!!run||saving||!loaded;
  resetControls();
  $('reload').hidden=!shared()||!game.saved;
 }
 function showRemote(){
  const panel=$('remote');
  panel.hidden=!shared();if(panel.hidden)return;
  const j=game.reviewJob,connected=game.reviewConnected;
  const label={queued:'Queued for review',blocked:'Review needs attention',partial:'Partial review',ready:'Film report · estimates'};
  panel.innerHTML='<div class="fi-row"><strong>'+esc(j?label[j.status]:'Independent film review')+'</strong><button class="secondary" id="fi-refreshReview">Refresh</button>'+
    (!connected?'<button id="fi-pair">Connect reviewer</button>':'<button class="fi-link" id="fi-unpair">Disconnect reviewer</button>')+
    (game.url&&(!j||j.status==='blocked')?'<button id="fi-retry">Request review</button>':'')+'</div>'+
    '<p>'+(connected?'Review browser connected. New Hudl links are checked hourly.':'Connect the ChatGPT review browser once to process saved Hudl links.')+' Live and season stats stay separate.</p>';
  $('refreshReview').onclick=()=>updateRemote();
  if(!connected)$('pair').onclick=()=>{
   const code=prompt('Enter the connection code from the ChatGPT film inbox. Only connect your own reviewer. It can read queued links and save film reports for 90 days.');
   if(code?.trim()&&/^[a-f0-9]{16}$/i.test(code.replace(/[- ]/g,'')))updateRemote({action:'pairFilm',code});
   else if(code!==null)warn('Enter all 16 characters of the connection code.');
  };
  else $('unpair').onclick=()=>{if(confirm('Revoke the review browser’s access to this team?'))updateRemote({action:'pairFilm',code:''})};
  if($('retry'))$('retry').onclick=()=>updateRemote({action:'hudl',url:game.url,retry:true});
  if(!j)return;
  const r=compute(j.rows,positions());
  panel.insertAdjacentHTML('beforeend','<p>'+esc(j.note||'Waiting for the first film check.')+'</p>');
  if(!j.rows.length)return;
  panel.insertAdjacentHTML('beforeend','<h3>Heritage Hall '+r.us.pts+' · '+esc(game.opponent)+' '+r.opp.pts+'</h3>'+
   '<p>'+j.rows.length+' plays · '+esc(r.periods.map(x=>period(x.q)+' '+net(x.us,x.opp)).join(' · '))+' · '+r.unassigned+' unassigned plays</p>'+
   table(['Player',...columns.box],[...r.players.map(p=>[name(p.id),...values(p,r.us,'box')]),['Heritage Hall',...values(r.us,r.us,'box')],[game.opponent,...values(r.opp,r.opp,'box')]])+
   table(['Team','Charges','Floor touches','Kills'],[['Heritage Hall',r.us.charge,r.us.floor,r.us.kill],[game.opponent,r.opp.charge,r.opp.floor,r.opp.kill]])+
   '<details><summary>Advanced stats and rotations</summary>'+table(['Player',...columns.advanced],r.players.map(p=>[name(p.id),...values(p,r.us,'advanced')]))+
   (r.finished?table(impactLabels,impact(r,name))+table(stintLabels,lineups(r)):'<p>Complete lineups and game clocks are required for minutes and on/off.</p>')+'</details>'+
   '<details><summary>Film play log</summary>'+table(['Video','Q','Clock','Side','Play','Player','Assist / In','Notes'],j.rows.map(e=>[stamp(e.at),e.q,stamp(e.left),e.side==='us'?'HH':game.opponent,kinds[e.kind],e.n,e.a,e.note]))+'</details>');
 }
 async function updateRemote(body){
  const g=game;
  try{
   if(scope!==api.filmScope())return;
   if(body)await api.save({...body,gameId:g.id});
   const latest=(await api.filmGames()).games.find(x=>x.id===g.id);
   if(g!==game||!latest)return;
   Object.assign(g,latest);
   for(const item of games)item.reviewConnected=g.reviewConnected;
   showRemote();
   if(body?.retry&&!g.reviewJob)warn('Use a full HTTPS Hudl link for automatic review.');
  }catch(e){warn(e.message)}
 }
 function link(){
  const u=validUrl(game.url||localUrl);
  $('open').hidden=!u;$('link').hidden=!!game.local;
  $('link').textContent=u?'Edit link':'Add film link';
  $('url').value=u;$('url-form').hidden=true;checkpoints();
 }
 const speed=()=>ui('speed')||'single';
 const scanKey=(pace=speed())=>[source?.id,ui('mode'),boardMode()?'score':pace,boardMode()?ui('ours')+JSON.stringify(preset()):draft.color].join('|');
 // Preserve per-file progress, including earlier double-pass scans. A speed
 // change affects only the remaining windows, never the timeline or jersey color.
 function matchesScan(id){
  return !!source?.file&&['auto','single','double','quick'].some(pace=>id===scanKey(pace));
 }
 function plan(){
  if(!source?.file||boardMode()||!Number.isFinite(video.duration))return '';
  const pace=speed(),offset=matchesScan(checkpoint.id)&&!checkpoint.done?checkpoint.next||0:0;
  const remaining=Math.max(0,video.duration-offset);
  if(matchesScan(checkpoint.id)&&checkpoint.done)return 'Scan complete. Select a speed only if you want to scan again.';
  if(pace==='auto')return (offset?'Resume at '+stamp(offset)+' · ':'')+
   'Targets 30 min after model setup. Uses 1–2 frames/sec and may shrink images to keep up. Check jerseys and substitutions.';
  const reads=Math.ceil(remaining/(pace==='quick'?12:6))+(pace==='double'?Math.ceil(Math.max(0,remaining-.25)/6):0);
  const description=pace==='quick'?'1 frame/sec. Quick plays and substitutions can be missed.':
   pace==='double'?'Two passes. Conflicting reads are flagged for review.':'One pass at 2 frames/sec. Check player credits before saving.';
  return (offset?'Resume at '+stamp(offset)+' · ':'')+description+' '+reads.toLocaleString()+' AI '+(reads===1?'read':'reads')+(offset?' left':'')+'.';
 }
 function settings(){
  const busy=!!run,tab=source?.stream,board=boardMode(),local=ui('mode')==='gpu';
  const ai=local?gpu:!board&&available!=='unavailable';
  const support=!checking&&(gpu||available!=='unavailable');
  $('local-label').hidden=!source?.file||!support;
  $('local-color').value=draft.color;$('local-color').disabled=busy;
  $('generate').hidden=busy||!!tab;
  $('generate').disabled=!loaded||!support||!!(source?.file&&(!draft.color||!Number.isFinite(video.duration)||video.duration<=0));
  $('generate').textContent=source?.file&&!board&&matchesScan(checkpoint.id)&&checkpoint.next&&!checkpoint.done?'Resume full report':'Generate full report';
  $('pause').hidden=!busy||!!tab;
  $('choose').textContent=source?.file?'Change video':'Choose game video';
  $('local').hidden=!source?.file&&!checkpoint.report;
  $('filename').textContent=source?.file?source.file.name+' · Stays on this device. Keep Film open while scanning.':'';
  $('choose').disabled=$('split').disabled=$('split-loaded').disabled=busy;
  $('split-loaded').hidden=!source?.file;
  $('ready').textContent=busy?$('progress').textContent||'Scanning…':
   checking?'Checking player scan support…':
   !support?'Player AI unavailable in this browser. Try desktop Chrome on a Mac with WebGPU. Scoreboard mode cannot create player stats.':
   source?.file&&!Number.isFinite(video.duration)?'Reading video duration…':
   source?.file&&!draft.color?'Select our jersey color first.':
   source?.file&&!board?(checkpoint.report?.done&&matchesScan(checkpoint.report.id)?'Video processed · Draft only. Review the results before saving.':
    local?'WebGPU on this device · First use may download about 2 GB.':'On-device AI · First use may download a model.'): 
   board?'Scoreboard only. Choose AI plays in Scan options for player stats.':
   source?'Player scan ready for setup. Review suggestions before using totals.':
   'Choose your MP4, including a trimmed copy. The scan runs on this device without uploading video.';
  $('setup').textContent=busy?'View scan':'Scan options';
  boardSettings();
  $('speed-label').hidden=board||!source?.file||!support;
  $('speed').disabled=busy;$('dnp').disabled=busy||saving||!loaded;resetControls();
  $('plan').textContent=$('speed-label').hidden||busy?'':plan();
  for(const field of ['file','tab','game','color','court','full'])$(field).disabled=busy;
  $('close').hidden=!source;$('screen').hidden=!source;
  $('crop').hidden=!tab;$('region').hidden=!tab||!crop;
  for(const field of ['reload','link','url'])$(field).disabled=busy;
  $('stop').hidden=!busy;
  $('stop').textContent=tab?'Finish scan':'Pause scan';
  $('run').disabled=busy||!source||(board?(!readyBoard()||!!drawing):(!draft.color||!ai))||(tab&&!$('court').checked);
  $('sample').hidden=board||!source?.url;
  $('sample').disabled=$('run').disabled;
  $('run').textContent=busy?'Scanning…':matchesScan(checkpoint.id)&&checkpoint.next>0?(checkpoint.done?'Rescan film':'Resume scan'):
   board?'Scan scoreboard':local?'Scan full game':available==='downloadable'?'Download AI & scan':'Scan full game';
  $('tab').hidden=!navigator.mediaDevices?.getDisplayMedia;
  $('source').textContent=tab?'Play at 1× from the beginning and keep this review visible. Finish before stopping the share. Tab times are relative to when scanning starts.':
   source?'Test 18 seconds from the current playhead without saving. Scan full game reads the entire file from the beginning or last checkpoint. Keep Film open.':
   'Open the game and hide Hudl tags. Share only the video tab or choose a full game file. Video stays on this device.';
  $('ai-status').textContent=local?'Experimental · First use may download about 2 GB from Hugging Face and jsDelivr. Video stays on this device. Verify player credits.':
   available==='unavailable'&&!gpu?'AI plays is unavailable on this device. Scoreboard mode works locally.':
    board?'Score changes only · Verify each play.':
    source?.url&&speed()==='double'&&available==='available'?'Disagreements stay out of the draft totals. Two passes take longer.':
    available==='available'?'Experimental · Check every suggestion.':'Chrome may download its AI model before scanning.';
 }
 function cancel(){
  editing=null;$('editor').hidden=true;$('error').textContent='';
 }
 let splitter,splitTicket=0;
 async function splitLocal(file){
  if(!file)return;
  const ticket=++splitTicket;
  try{
   const {mountSplitter}=await import('./film-split.mjs');
   if(ticket!==splitTicket)return;
   splitter??=mountSplitter($);
   await splitter.open(file);
  }catch{warn('Could not load the MP4 splitter. Refresh Film and try again.');}
 }
 $('split').onclick=()=>source?.file?splitLocal(source.file):$('clip-input').click();
 $('split-loaded').onclick=()=>$('split').click();
 $('clip-input').onchange=()=>{
  const file=$('clip-input').files[0];$('clip-input').value='';
  splitLocal(file);
 };
 function disconnect(){
  ++splitTicket;splitter?.reset();
  $('meter').hidden=true;
  run?.abort();run=null;
  if(source?.stream)source.stream.getTracks().forEach(t=>t.stop());
  if(source?.url)URL.revokeObjectURL(source.url);
  source=null;crop=null;drag=null;drawing=null;custom={};$('trial').hidden=true;$('trial').textContent='';$('reading').textContent='';
  video.pause();video.srcObject=null;video.removeAttribute('src');video.load();
  $('court').checked=false;settings();
 }
 function leave(){
  serial++;
  if(source?.stream)disconnect();
  else {video.pause();run?.abort();run=null;settings();}
 }
 async function select(g,force=false){
  if(!g)return;
  const ticket=++serial;
  $('remote').hidden=true;loaded=false;cancel();disconnect();warn('');progress('');
  $('game').value=g.id;
  game=g;players();
  key='hh-film-v1:'+JSON.stringify([scope,g.id]);
  let local;
  try{local=JSON.parse(localStorage.getItem(key)||'null');}catch{}
  let data=null;
  $('sync').textContent='Opening film review…';
  root.querySelectorAll('section').forEach(s=>s.hidden=true);
  $('save').hidden=$('reload').hidden=true;
  if(shared()&&g.saved){
   try{data=await api.readFilm(g.id);}
   catch{if(ticket===serial)warn('Could not load the saved copy. Local changes will be kept separate.');}
  }
  if(ticket!==serial)return;
  const useLocal=local&&(!data||(!force&&(local.dirty||local.rev===data.revision)));
  draft=(useLocal?local.draft:data?.draft)||fresh();
  if(!draft.color&&review&&sameVideo(g.url,review.url))draft.color=review.color;
  rev=(useLocal?local.rev:data?.revision)||0;
  dirty=!!(useLocal&&local.dirty);
  checkpoint=useLocal?local.checkpoint||{}:{};
  if(!Array.isArray(draft.dnp)&&g.defaultDnp?.length)draft.dnp=[...g.defaultDnp];
  if(checkpoint.report?.duration>=1920)draft.fullGame=true;
  $('availability').open=false;availability();
  localUrl=shared()?'':local?.localUrl||'';
  if(dirty&&data&&rev!==data.revision)warn('Another copy changed. Export your local review before loading the saved copy.');
  // Older versions inserted a broadcast example into otherwise empty drafts.
  // Remove only that suggestion, preserving confirmed plays and scan progress.
  if(removePendingSample(draft)){
   delete checkpoint.sampled;
   persist(false);
  }
  pending=!!draft.pending.length||!draft.rows.length;
  $('color').value=draft.color;$('filter').value='';$('span').value='all';loaded=true;
  if(force&&data)persist(false);
  root.querySelectorAll('section').forEach(s=>s.hidden=false);
  status();link();settings();render();showRemote();
 }
 async function open(id){
  const nextScope=api?.filmScope?.()||null;
  if(loaded&&scope===nextScope&&(!id||game?.id===id)&&source&&!location.hash.startsWith('#film-review='))return;
  const ticket=++serial;
  let list=[],requested=false,notice='';
  try{
   const data=await readCheckpoints();
   if(ticket!==serial)return;
   review=data.review;requested=data.focus;
  }catch{notice='Could not open the private film checkpoints. Reopen the original link to retry.';}
  if(nextScope){
   try{list=(await api.filmGames()).games;}
   catch{
    if(ticket===serial)warn('Could not load saved game links. Reopen Film to retry.');
    return;
   }
  }else list=localGames();
  if(ticket!==serial)return;
  scope=nextScope;
  list.sort((a,b)=>Number(!!b.url)-Number(!!a.url)||String(b.date).localeCompare(String(a.date)));
  if(review){
   let match=list.find(g=>sameVideo(review.url,g.url));
   if(!match){
    match={id:'_scoreReview',local:true,roster:[],opponent:review.opponent,date:review.date,url:review.url};
    list.push(match);
   }
   if(requested||!list.some(g=>g.url&&g.id!==match.id)&&!id&&!game)id=match.id;
  }
  games=[...list,newGame];
  $('game').replaceChildren(...games.map(g=>new Option((g.date?g.date+' · ':'')+(g.opponent||'Opponent')+(g.url?' · Film':''),g.id)));
  await select(games.find(g=>g.id===(id||game?.id))||games[0]);
  if(notice)warn(notice);
 }
 setInterval(()=>{
  if(loaded&&shared()&&root.getClientRects().length&&!document.hidden&&['queued','partial'].includes(game.reviewJob?.status))updateRemote();
 },60000).unref?.();
 $('game').onchange=()=>select(games.find(g=>g.id===ui('game')));
 $('reload').onclick=()=>{
  if(!dirty||confirm('Replace the local copy with the last saved film review?'))select(game,true);
 };
 $('save').onclick=async()=>{
  if(!loaded||!shared()||scope!==api.filmScope()||saving)return;
  const snap=JSON.stringify(draft),current=game;
  saving=true;status();warn('');
  try{
   const data=await api.storeFilm(current.id,rev,JSON.parse(snap));
   if(current!==game)return;
   game.saved=true;rev=data.revision;dirty=JSON.stringify(draft)!==snap;delete checkpoint.undo;persist(false);
  }catch(e){if(current===game)warn(e.message);}
  finally{saving=false;status();}
 };
 $('link').onclick=()=>$('url-form').hidden=!$('url-form').hidden;
 $('url-form').onsubmit=async ev=>{
  ev.preventDefault();
  const url=ui('url').trim(),current=game;
  if(url&&!validUrl(url))return warn('Use an HTTPS video page.');
  try{
   if(shared()){
    if(scope!==api.filmScope())throw Error('Reopen the game to refresh your session.');
    await api.save({action:'hudl',gameId:current.id,url});
    current.url=url;if(current===game)await updateRemote();
   }else{localUrl=url;game.url=url;persist(false);}
   if(current===game){link();render();warn('');}
  }catch(e){warn(e.message);}
 };
 $('open').onclick=()=>{
  const url=validUrl(game.url||localUrl);
  if(url)window.open(url,'_blank','noopener,noreferrer');
 };
 $('speed').onchange=settings;
 $('local-color').onchange=()=>{$('color').value=ui('local-color');$('color').onchange();};
 $('color').onchange=()=>{draft.color=ui('color');persist();settings();};
 Promise.all([readiness(),gpuReady()]).then(([state,graphics])=>{
  checking=false;gpu=graphics;$('gpu').disabled=!gpu;
  available=state;$('vision').disabled=state==='unavailable';
  if(state==='unavailable'&&ui('mode')!=='board')$('mode').value=gpu?'gpu':'board';
  settings();
 });
 for(const k of ['mode','layout','ours'])$(k).onchange=()=>{drawing=null;$('reading').textContent='';settings();};
 for(const k of ['left','right'])$('draw-'+k).onclick=()=>{
  if(!source?.stream)video.pause();
  drawing=drawing===k?null:k;drag=null;settings();
 };
 $('draw').onpointerdown=e=>{$('draw').setPointerCapture(e.pointerId);drag=point(e);};
 $('draw').onpointermove=e=>{
  if(!drawing||!drag)return;
  const [x,y,r,b]=crop||[0,0,1,1];
  const [l,t]=point(e),[a,c]=drag;
  if(Math.abs(a-l)<.004||Math.abs(c-t)<.004)return;
  const region=[Math.min(a,l),Math.min(c,t),Math.max(a,l),Math.max(c,t)];
  if(region[0]<x||region[1]<y||region[2]>r||region[3]>b)return;
  custom[drawing]=region.map((p,i)=>i%2?(p-y)/(b-y):(p-x)/(r-x));
  outline(drawing,region);$('reading').textContent='';
 };
 $('draw').onlostpointercapture=()=>{drawing=null;drag=null;settings();};
 $('read').onclick=()=>{
  if(video.readyState<2){$('reading').textContent='Wait for the picture.';return;}
  const p=reader(preset(),ui('ours'))(video,crop);
  $('reading').textContent='Us '+(p.us??'?')+' · Opp '+(p.opp??'?')+(p.q?' · '+period(p.q):'')+(p.left!=null?' '+stamp(p.left):'');
 };

 // Source selection is always an explicit gesture. No saved URL is fetched.
 $('setup').onclick=()=>$('controls').scrollIntoView({block:'start'});
 let fromTop=true;
 $('choose').onclick=()=>{fromTop=true;$('input').click();};
 $('file').onclick=()=>{fromTop=false;$('input').click();};
 $('pause').onclick=()=>run?.abort();
 function resetControls(){
  const blocked=!loaded||!!run||saving||!!source?.stream;
  $('reset').hidden=blocked||!!checkpoint.undo||!(checkpoint.report||checkpoint.next||checkpoint.tabEnd||draft.pending.some(e=>e.origin==='ai'||e.origin==='scoreboard'));
  $('undo-reset').hidden=blocked||!checkpoint.undo;
 }
 function replaceScan(nextDraft,nextCheckpoint,nextDirty){
  // Write a single scoped record first. A quota failure must leave the old scan usable.
  try{localStorage.setItem(key,JSON.stringify({draft:nextDraft,rev,dirty:nextDirty,checkpoint:nextCheckpoint,localUrl}));}
  catch{warn('Could not update this device. The scan was left unchanged.');return;}
  draft=nextDraft;checkpoint=nextCheckpoint;dirty=nextDirty;
  cancel();warn('');progress('');$('trial').hidden=true;
  $('span').value='all';$('filter').value='';$('include').value='draft';
  $('speed').value=checkpoint.report?.pace||'auto';
  pending=!!draft.pending.length||!draft.rows.length;
  if(source?.file){video.pause();video.currentTime=0;}
  status();settings();render();
 }
 $('reset').onclick=()=>{
  if(run||saving||!loaded||source?.stream||checkpoint.undo)return;
  const kept=draft.pending.filter(e=>!['ai','scoreboard'].includes(e.origin));
  const count=draft.pending.length-kept.length;
  if(!confirm('Reset the scan for '+(game.opponent||'this game')+' to 0:00 and clear '+count+' unconfirmed scan suggestions? Confirmed and manual plays stay. You can undo before scanning, editing or saving.'))return;
  replaceScan({...draft,pending:kept},{undo:{pending:draft.pending,checkpoint,dirty}},dirty||count>0);
 };
 $('undo-reset').onclick=()=>{
  const undo=checkpoint.undo;
  if(!undo||run||saving||!loaded||source?.stream)return;
  replaceScan({...draft,pending:undo.pending},undo.checkpoint,undo.dirty);
 };
 $('generate').onclick=()=>{
  if(run||$('generate').disabled)return;
  if(!source?.file){$('choose').onclick();return;}
  if(boardMode())$('mode').value=available!=='unavailable'?'vision':'gpu';
  settings();
  return scan(false);
 };
 $('input').onchange=()=>{
  const file=$('input').files[0];if(!file)return;
  $('input').value='';disconnect();warn('');
  source={file,url:URL.createObjectURL(file),id:file.size+'-'+file.lastModified};
  video.controls=true;video.src=source.url;
  if(!fromTop)$('controls').scrollIntoView({block:'start'});
  $('speed').value=matchesScan(checkpoint.id)&&!checkpoint.done&&checkpoint.report?.id===checkpoint.id?checkpoint.report.pace||'single':'auto';
  if(matchesScan(checkpoint.id))progress('Last file scan reached '+stamp(checkpoint.next)+'.');
  else progress('');
  settings();
 };
 video.onloadedmetadata=()=>{if(source?.file&&!run)settings();};
 video.onerror=()=>{if(source)warn('Video could not play. Try another file format or the video tab.');};
 $('tab').onclick=async()=>{
  const ticket=serial;
  try{
   const stream=await tabSource();
   if(ticket!==serial||root.hidden){stream.getTracks().forEach(t=>t.stop());return;}
   disconnect();warn('');progress('');
   source={stream};video.controls=false;video.srcObject=stream;video.muted=true;
   stream.getVideoTracks()[0].addEventListener('ended',()=>{
    if(source?.stream!==stream)return;
    if(video.onfilmfinish)video.onfilmfinish();
    else {disconnect();warn('Sharing ended. Review the last few seconds before continuing.');}
   });
   settings();await video.play();
  }catch(e){
   if(e.name!=='NotAllowedError')warn(e.message);
  }
 };
 $('close').onclick=disconnect;
 $('court').onchange=settings;
 function point(e){
  const r=video.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(1,x));
  return [clamp((e.clientX-r.x)/r.width),clamp((e.clientY-r.y)/r.height)];
 }
 video.onpointerdown=e=>{
  if(!source?.stream||run)return;
  video.setPointerCapture(e.pointerId);drag=point(e);
 };
 video.onpointermove=e=>{
  if(!drag||run)return;
  const [x,y]=point(e),[a,b]=drag;
  if(Math.abs(x-a)<.08||Math.abs(y-b)<.08)return;
  crop=[Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)];
  $('region').style.inset=[crop[1],1-crop[2],1-crop[3],crop[0]].map(x=>x*100+'%').join(' ');
  custom={};$('reading').textContent='';$('court').checked=false;settings();
 };
 video.onlostpointercapture=()=>drag=null;
 $('full').onclick=()=>{crop=null;custom={};$('reading').textContent='';$('court').checked=false;settings();};
 $('stop').onclick=()=>{
  if(source?.stream&&video.onfilmfinish&&$('stop').textContent==='Finish scan'){
   video.onfilmfinish();
   for(const track of source.stream.getTracks())track.stop();
   $('stop').textContent='Cancel remaining';
  }
  else run?.abort();
 };

 $('run').onclick=()=>scan(false);
 $('sample').onclick=()=>scan(true);
 async function scan(test){

  if(run||!source||$('run').disabled)return;
  const board=boardMode(),id=scanKey(),pace=speed();
  const twice=!board&&!!source.url&&pace==='double',quick=!board&&!!source.url&&pace==='quick';
  const local=ui('mode')==='gpu';
  if(test&&(board||!source.url))return;
  if(local&&!confirm('Run the experimental Qwen player scanner on this device? First use may download about 2 GB. No video is uploaded.'))return;
  const preview=[];
  const full=!!source.file&&!board&&!test;
  let started;
  const timings=[];
  $('trial').hidden=true;
  if(source.url)video.pause();
  const file=source.url,controller=new AbortController(),{signal}=controller;
  let start=matchesScan(checkpoint.id)?checkpoint.next||0:0;
  if(test)start=Math.floor(video.currentTime);
  else if(start&&checkpoint.done){
   if(!confirm('This file was scanned. Scan again? Previously confirmed plays are kept.'))return;
   start=0;
  }
  if(!file)start=Number(checkpoint.tabEnd)||0;
  const mixed=!!start&&(checkpoint.id!==id||!!checkpoint.report?.mixed);
  const auto=full&&pace==='auto'?autoPace(start&&checkpoint.id===id?checkpoint.report?.timing:undefined):null;
  const config={color:draft.color,nums:activeNumbers()};
  if(!test&&!board){
   $('include').value='draft';$('span').value='all';$('filter').value='';$('category').value='box';pending=true;render();
  }
  const read=board?reader(preset(),ui('ours')):null;
  const tracker=board?scoreTracker(file&&start?checkpoint.scores:undefined):null;
  const reading=()=>board?' · Last read '+(tracker.state.us.score??'?')+'–'+(tracker.state.opp.score??'?'):'';
  run=controller;warn('');settings();progress(board?'Reading scoreboard…':'Preparing the on-device model…');
  if(full){$('meter').hidden=false;$('meter').value=start/(video.duration||1);}
  let model,wake,last=start,unreadable=0;
  const seen=[...draft.rows,...draft.pending].filter(e=>!inactiveCredit(e,inactive())&&(board?e.origin==='scoreboard':e.origin!=='scoreboard'));
  const alreadyHeld=!!screen?.hold;
  const consume=async(clip,next,duration)=>{
   signal.throwIfAborted();
   let plays=board?tracker.process(clip.samples,clip.at):await analyze(model,clip,config,signal);
   signal.throwIfAborted();
   if(clip.second){
    const second=await analyze(model,clip.second,config,signal);
    signal.throwIfAborted();
    plays=reconcile(plays,second);
   }
   if(controller!==run)return;
   if(test){
    preview.push(...plays);last=next;progress('Testing '+stamp(next)+' / '+stamp(duration));return;
   }
   if(full){
    const failed=plays.some(p=>p.note.includes('Unreadable model response'));
    unreadable=failed?unreadable+1:0;
    if(unreadable>=3)throw Error('The model returned unreadable results repeatedly. Try the other AI mode or a short test.');
    $('meter').value=next/duration;
    const now=performance.now();
    const timing=auto?.record(now-started,next,duration,clip);
    if(auto)started=now;
    draft.fullGame=duration>=1920;
    checkpoint.report={id,pace,mixed,done:next>=duration,next,duration,timing};
   }
   const fresh=newSuggestions(seen,plays);
   draft.pending.push(...fresh);
   last=next;
   if(file)checkpoint={...checkpoint,id,next,done:next>=duration,tabEnd:checkpoint.tabEnd,scores:tracker?.state};
   else checkpoint.tabEnd=next;
   delete checkpoint.undo;persist(fresh.length>0);
   if(fresh.length){
    if(!draft.rows.length)pending=true;
    render();
    if(full&&!alreadyHeld&&screen.hold&&next<duration)
     throw Error('Too many conflicting reads. Review the flagged clips before continuing.');
   }
   let eta='';
   if(full){
    if(!fresh.length)scanSummary();
    if(!auto&&next<duration){
     const now=performance.now();
     timings.push((now-started)/(next-clip.at));
     if(timings.length>12)timings.shift();
     started=now;
     const remaining=timings.reduce((sum,n)=>sum+n,0)/timings.length*(duration-next)/60000;
     eta=timings.length<2?' · Measuring speed…':' · About '+Math.max(1,Math.ceil(remaining))+' min left';
    }
   }
   progress('Scanned '+stamp(next)+(duration?' / '+stamp(duration):' of tab playback')+reading()+eta+(full?'':' · '+draft.pending.length+' awaiting review'));
  };
  try{
   if(local)model=await startGPU(signal,msg=>{if(!signal.aborted)progress(msg);});
   else if(!board)model=await openModel(signal,n=>{if(!signal.aborted)progress('Downloading browser model · '+n+'%');});
   signal.throwIfAborted();
   if(full&&navigator.wakeLock){
    try{wake=await navigator.wakeLock.request('screen');}catch{}
    signal.throwIfAborted();
   }
   started=performance.now();
   progress(file?'Reading game frames…':'Scanning shared tab. Play the film at normal speed.');
   if(file)await scanFile(file,start,signal,consume,read,twice,test?start+18:Infinity,quick,auto);
   else await scanTab(video,crop,start,signal,consume,read,(count,ending)=>{
    if(!signal.aborted)progress((ending?'Finishing':'Scanning')+' · '+stamp(last)+' processed · '+count+' clips waiting');
   });
   if(test&&!signal.aborted){
    $('trial').textContent='AI test only · '+stamp(start)+'–'+stamp(last)+' · Nothing saved. '+
     (preview.length?preview.map(p=>stamp(p.at)+' '+describe(p)+(p.note?' ('+p.note+')':'')).join(' · '):'No plays detected. Check the footage and jersey color before scanning the game.');
    $('trial').hidden=false;progress('');
   }else if(full&&!signal.aborted){
    render();
    const msg=report.detected?'Scan finished. Check the draft against the video.':'No timed AI player credits were found. The file was scanned, but the player report is incomplete.';
    progress(msg);
    if(!report.detected)warn(msg);
   }else if(!signal.aborted)progress('Scan ended at '+stamp(last)+reading()+' · '+draft.pending.length+' awaiting review. Check for missed plays and substitutions.');
  }catch(e){
   if(controller!==run)return;
   progress('Scan paused at '+stamp(last)+'.');
   if(!signal.aborted)warn(e.name==='NotSupportedError'?'This browser cannot run the image model. Use manual film review below.':
    e instanceof SyntaxError?'AI returned an unreadable result. Retry this section.':e.message);
  }finally{
   if(wake)wake.release().catch(()=>{});
   model?.destroy();
   if(controller===run){run=null;if(!file)disconnect();settings();if(full&&$('progress').textContent)$('ready').textContent=$('progress').textContent;}
  }
 };

 function fields(){
  const k=ui('kind'),q=+ui('period'),lineup=k==='lineup',sub=k==='sub';
  $('clock').disabled=lineup||k==='end';
  if($('clock').disabled)$('clock').value=q?stamp(lineup?lengthOf(q):0):'';
  $('which').hidden=rotation.includes(k);
  $('who').hidden=['mark','end','stop'].includes(k);
  const legacy=$('kind').querySelector('option[value="kill"]');
  if(legacy)legacy.hidden=legacy.disabled=editing?.kind!=='kill';
  $('other').hidden=!(sub||k==='two'||k==='three');
  $('n').placeholder=lineup?'0 2 3 4 5':'#';
  $('n').maxLength=lineup?22:2;
  $('n').inputMode=lineup?'text':'numeric';
  $('who').querySelector('span').textContent=lineup?'Five jersey numbers':sub?'Out':'Jersey';
  $('other').querySelector('span').textContent=sub?'In':'Assist';
  $('advice').textContent=(editing?.note?editing.note+' · ':'')+(lineup?
   'Separate jersey numbers with spaces. '+activeNumbers().map(name).join(', '):
   k==='stop'?'Choose the defense that got the stop. Use only for a scoreless possession with no other ending recorded.':
   k==='kill'?'Previous manual tag. Automatic totals use possession endings only.':
   sub?'Use the game clock when the player enters.':'Use the scoreboard clock. Leave an unclear jersey blank for team credit.');
 }
 $('kind').onchange=()=>{$('n').value='';$('a').value='';fields();};
 $('period').onchange=fields;
 function seek(e){
  if(!source?.url||e.at==null||isBroadcastSample(e))return;
  video.pause();video.currentTime=Math.max(0,e.at-(e.origin==='scoreboard'?7:3));
 }
 function edit(e,kind){
  const prev=result.periods.at(-1);
  const q=e?e.q:Math.min(14,prev?prev.q+(prev.complete?1:0):1);
  editing=e||null;
  $('editor').hidden=false;
  // Offer a retired event only when editing that specific historical play.
  const oldPass=$('kind').querySelector('option[value="pass"]');
  oldPass?.remove?.();
  if(e?.kind==='pass')$('kind').add(new Option(kinds.pass,'pass'));
  $('period').value=q||'';$('kind').value=e?.kind||kind;
  $('team').value=e?.side||'us';
  $('clock').value=e?(e.left==null?'':stamp(e.left)):(prev?.q===q?stamp(prev.left):stamp(lengthOf(q)));
  $('n').value=e?.n||'';$('a').value=e?.a||'';
  $('submit').textContent=e&&draft.rows.includes(e)?'Save edit':'Confirm';
  $('error').textContent='';
  fields();
  if(e)seek(e);
  const target=!(+ui('period'))?'period':!ui('kind')?'kind':$('clock').disabled&&!$('who').hidden?'n':$('clock').disabled?'submit':'clock';
  $(target).focus();
  if(target==='clock')$('clock').select();
 }
 for(const [id,k] of [['five','lineup'],['sub','sub'],['end','end'],['add','two']])$(id).onclick=()=>edit(null,k);
 $('cancel').onclick=cancel;
 function commit(next,old){
  const why=inactiveCredit(next,inactive());
  if(why)return why;
  const rows=draft.rows.slice(),index=rows.indexOf(old);
  if(index===-1)rows.push(next);else rows[index]=next;
  const current=rows.filter(r=>r.q===next.q&&!inactiveCredit(r,inactive()));
  if(['lineup','end'].includes(next.kind)&&current.filter(e=>e.kind===next.kind).length>1)
   return 'That period already has this marker. Edit it in Confirmed.';
  const check=compute(current);
  // Permit a starting five to repair an incomplete game. Recompute all later
  // stints and keep impact hidden while conflicting entries are unresolved.
  const conflict=check.issues.find(s=>!result.issues.includes(s)&&
    (next.kind==='sub'?s.includes(' · Check #'):s.includes('appears off court')));
  if(conflict&&next.kind!=='lineup')return conflict+'. Check the substitution or jersey first.';
  draft.rows=rows;
  draft.pending=draft.pending.filter(r=>r!==old);
  pending=pending&&draft.pending.length>0;
  persist();cancel();render();
  return '';
 }
 $('editor').onsubmit=ev=>{
  ev.preventDefault();
  const q=+ui('period'),kind=ui('kind'),left=parseClock(ui('clock'),q);
  const e={q,kind,left,side:$('which').hidden?'us':ui('team'),
   n:$('who').hidden?'':ui('n').trim(),a:$('other').hidden?'':ui('a').trim(),
   note:editing?.note||'',origin:editing?.origin||'film',
   at:editing?editing.at:source?.url?Math.floor(video.currentTime):null};
  $('error').textContent=validate(e)||commit(e,editing);
 };
 $('queue').onclick=()=>{pending=true;cancel();renderList();};
 $('log').onclick=()=>{pending=false;cancel();renderList();};
 let reportRows=[],flags=new Map(),screen=null;
 const inSpan=e=>{
  const v=ui('span');
  return v==='all'||(v==='first'?e.q===1||e.q===2:v==='second'?e.q===3||e.q===4:v==='ot'?e.q>4:e.q===+v);
 };
 function displayStats(){
  const cat=ui('category'),full=ui('span')==='all',minutes=cat==='impact'||cat==='court';
  $('span').disabled=minutes;
  $('include').disabled=false;
  const rows=screen.rows.filter(e=>minutes||inSpan(e));
  const queue=draft.pending.filter(inSpan);
  const proposed=!minutes&&ui('include')==='draft'?screen.accepted.filter(e=>inSpan(e)&&!rotation.includes(e.kind)):[];
  const input=[...rows,...proposed];
  // Count over the entire timeline, then filter on the third stop so a
  // streak spanning two periods is credited exactly once.
  const withDraft=!minutes&&ui('include')==='draft';
  const timeline=withDraft?[...screen.rows,...screen.accepted]:screen.rows;
  const draftMinutes=minutes&&ui('include')==='draft'&&draft.pending.length>0;
  const r=minutes?(draftMinutes?report.projected:result):projection(input,timeline,inSpan);
  const roster=[...Object.keys(unique),...inactive()];
  const players=new Map(r.players.map(p=>[p.id,p]));
  const ids=[...new Set([...players.keys(),...roster,...rows.filter(e=>e.kind==='lineup').flatMap(e=>e.n.split(/[\s,]+/).filter(jersey))])].sort((a,b)=>+a- +b);
  const hasActions=input.some(e=>!rotation.includes(e.kind));
  const hasLineups=minutes&&r.clean&&r.time>0&&(!draftMinutes||report.canShowImpact);
  const opponent=game.id===newGame.id?'Opponent':game.opponent||'Opponent';
  const kills=r.kills;
  $('kills').hidden=!['coach','teams'].includes(cat);
  if(!$('kills').hidden){
   const counts=kills.totals;
   const evidence=killRows(kills,opponent);
   const provisional=withDraft&&draft.pending.length>0;
   $('kill-count').textContent=(provisional?'Draft kills':'Kills from confirmed plays')+' · '+(hasActions?'Our team '+counts.us+' · '+opponent+' '+counts.opp:'No plays in selection');
   $('kill-table').innerHTML=evidence.length?table(killLabels,evidence):'';
   $('kill-status').textContent=[
    full&&hasActions?'Stops toward the next kill · Our team '+kills.streak.us.length+'/3 · '+opponent+' '+kills.streak.opp.length+'/3.':'',
    !full?'Each kill counts in the period of its third stop.':'',
    kills.uncertain?'Check missing clocks or unclear plays. The count may change.':'',
    provisional?'Includes unverified suggestions.':'',
    kills.tags.length?kills.tags.length+' earlier manual kill tags remain in the log and are excluded from automatic totals.':''
   ].filter(Boolean).join(' ');
  }
  const info=draftMinutes?(hasLineups?'Unverified draft · Includes proposed substitutions and game clocks. Confirm the film log to unlock BPM*.':'Draft minutes need valid starters, substitutions and end clocks for every period. Choose Confirmed only for checked minutes.'):
   minutes?(hasLineups?'Confirmed game clocks and substitutions only.':'Confirm the five starters for each period, substitutions and elapsed game clock to show minutes.'):
   !hasActions?(queue.length?'No player credits yet. Review the flagged events or scan with AI plays.':'No player plays logged for this selection. Scoreboard mode only finds score changes. Choose AI plays on a supported device or add plays from film.'):
   proposed.length?'Unverified film draft · '+proposed.length+' suggestions included. Review each player’s plays before using totals.':
   'Confirmed film plays only · '+rows.length+' entries.';
  $('explain').textContent=info+(queue.length>proposed.length&&!minutes?' '+(queue.length-proposed.length)+' suggestions excluded.':'');
  const header=cat==='impact'?impactLabels:['Player',...(columns[cat]||[])];
  let body=[];
  if(cat==='teams'){
   reportRows=[['Metric','Our team',opponent],...(hasActions?comparison(r):[])];
  }else{
   const blank=()=>header.slice(1).map(()=>'—');
   const pm=hasLineups?new Map(impact(r,id=>id).map(([id,...vals])=>[id,vals])):null;
   body=ids.map(id=>{
    if(inactive().includes(id))return [name(id)+' · DNP',...blank()];
    const p=players.get(id);
    if(!p||minutes&&!hasLineups)return [name(id),...blank()];
    return [name(id),...(cat==='impact'?pm.get(id):values(p,r.us,cat))];
   });
   if(!minutes&&hasActions){
    body.push(['Our team',...values(r.us,r.us,cat)],[opponent,...values(r.opp,r.opp,cat)]);
   }
   reportRows=[header,...body];
  }
  const left=$('stats').querySelector('.tablewrap')?.scrollLeft||0;
  $('stats').innerHTML=table(reportRows[0],reportRows.slice(1));
  const wrapper=$('stats').querySelector('.tablewrap');wrapper.scrollLeft=left;
  $('download').disabled=minutes?!hasLineups:!hasActions;
  const methods={
   shooting:'3PAr is the share of field goal attempts from three. FTr is free throws attempted per field goal attempt. PPS uses FGA + 0.44 × FTA.',
   coach:'Team kills count every three consecutive defensive stops. Expand the kill total below to see all three clocks.',
   impact:'On/off is the margin difference per 32 minutes. BPM* is a game estimate and requires complete lineups and resolved player credits.',
   advanced:'rTS is true shooting minus team true shooting in percentage points. End share uses attempts, weighted free throws and turnovers. EFF is box score efficiency.',
   court:'Only rebounds recorded during a player’s stints count toward their rebound opportunities. AST% uses made shots by teammates on court.',
   teams:'Possessions use FGA + 0.44 × FTA − offensive rebounds + turnovers. Rates require both teams’ complete logs.',
   box:'A dash indicates missing data or no opportunity. Team totals include unassigned plays. Use the player filter in Game log to check credits.'
  };
  $('method').textContent=methods[cat];
  const select=$('filter'),prior=select.value;
  select.replaceChildren(new Option('All players',''),new Option('Check credits ('+flags.size+')','issues'),...ids.map(id=>new Option(name(id),id)));
  select.value=[...select.options].some(o=>o.value===prior)?prior:'';
 }
 for(const k of ['span','include','category'])$(k).onchange=()=>{displayStats();renderList();};
 $('download').onclick=()=>download('Film-'+ui('category')+'.csv',csv([[game.date,game.opponent,$('span').disabled?'Full game':$('span').selectedOptions[0].textContent],[$('explain').textContent],...reportRows]),'text/csv;charset=utf-8');
 $('filter').onchange=()=>{cancel();renderList();};
 $('flagged').onclick=()=>{
  cancel();$('span').value='all';$('filter').value='issues';
  pending=draft.pending.some(e=>flags.has(e));
  displayStats();renderList();$('list').scrollTop=0;
  $('filter').scrollIntoView({block:'center'});
 };
 let visible=[];
 function renderList(){
  const shown=e=>(ui('filter')!=='issues'||flags.has(e))&&($('span').disabled||inSpan(e));
  const n=list=>ui('filter')==='issues'?list.filter(shown).length:list.length;
  $('queue').textContent='Suggestions ('+n(draft.pending)+')';
  $('log').textContent='Confirmed ('+n(draft.rows)+')';
  $('queue').setAttribute('aria-pressed',pending);
  $('log').setAttribute('aria-pressed',!pending);
  const filter=ui('filter');
  visible=(pending?draft.pending:ordered(draft.rows).reverse()).filter(e=>($('span').disabled||inSpan(e))&&
   (!filter||(filter==='issues'?flags.has(e):involved(e,filter))));
  const list=$('list'),top=list.scrollTop;
  list.innerHTML=visible.map((e,i)=>{
   const needs=flags.has(e)||!!validate(e)||e.kind==='check'||(!e.n&&!rotation.includes(e.kind)&&e.kind!=='stop');
   return `<div class="fi-play" data-i="${i}">
    <span>${e.q?period(e.q):'Q?'} · ${stamp(e.left)}</span>
    <span>${esc(describe(e))}${flags.has(e)?'<small class="fi-flag">'+esc(flags.get(e).join(' · '))+'</small>':''}${e.note?'<small>'+esc(e.note)+'</small>':''}</span>
    ${e.at==null||isBroadcastSample(e)?'':source?.url?`<button class="fi-link" data-act="seek">▶ ${stamp(e.at)}</button>`:`<span>${stamp(e.at)}</span>`}
    <div class="fi-row">${pending&&!needs?'<button data-act="apply">Confirm</button>':''}
    <button class="secondary" data-act="edit">${pending&&needs?'Review':'Edit'}</button>
    <button class="fi-link" data-act="remove">${pending?'Dismiss':'Remove'}</button></div>
   </div>`;
  }).join('')||'<p>'+(filter==='issues'?'No flags in this view. Check the other tab or select All players.':pending?'Scan the footage for a new draft, or start with the five players on the floor.':'No confirmed plays yet.')+'</p>';
  list.scrollTop=top;
 }
 $('list').onclick=ev=>{
  const b=ev.target.closest('[data-act]');
  if(!b)return;
  const e=visible[b.closest('[data-i]').dataset.i];
  if(!e)return;
  switch(b.dataset.act){
   case 'seek':seek(e);video.scrollIntoView({block:'center'});break;
   case 'edit':edit(e);break;
   case 'apply':{
    const error=validate(e)||commit(e,e);
    if(error){edit(e);$('error').textContent=error;}
    break;
   }
   case 'remove':
    if(!pending&&!confirm('Remove this play from the film review?'))return;
    if(pending)draft.pending=draft.pending.filter(r=>r!==e);
    else draft.rows=draft.rows.filter(r=>r!==e);
    if(editing===e)cancel();
    persist();render();break;
  }
 };
 const boxRows=r=>[...r.players.map(p=>[name(p.id),...box(p)]),['Our team',...box(r.us)],[game.opponent&&game.id!==newGame.id?game.opponent:'Opponent',...box(r.opp)]];
 function scanSummary(){
  const scan=checkpoint.report;
  $('local').hidden=!source?.file&&!scan;
  $('pace').textContent=paceText(scan?.timing,scan?.done);
  const label=scan?.mixed?'Mixed speeds':scan?.pace==='auto'?'Auto':scan?.pace==='quick'?'Quick draft':scan?.pace==='double'?'Double-check':scan?.pace==='single'?'Standard':'';
  $('summary').textContent=scan?[scan.done?'File scanned':'Partial scan',label,stamp(scan.next)+' / '+stamp(scan.duration),report.summary].filter(Boolean).join(' · '):'';
  $('issues').textContent=scan?.done?report.issues.join(' · '):
   scan?.next>=90&&!report.detected?'No timed player credits yet. If play has started, check our jersey color and whether the clock and numbers are readable.':'';
  if(!run){
   $('meter').hidden=!scan;
   if(scan)$('meter').value=scan.next/scan.duration;
  }
 }
 function render(){
  screen=screenFilm(draft,game.roster);
  const {rows,hold,bad,aiCount,blocked}=screen;
  const queue=draft.pending;
  flags=screen.flags;
  const warning=hold?'Unreliable scan · '+bad+' of '+aiCount+' AI suggestions flagged. All unconfirmed AI plays are excluded. Check the video before crediting any play.':
   blocked.size?blocked.size+' plays excluded for a DNP or an impossible game clock. Review the clips to correct them.':'';
  $('quality').hidden=!warning;$('quality').textContent=warning;
  $('review-actions').hidden=!flags.size;
  $('flagged').textContent='Review flagged plays ('+flags.size+')';
  const r=result=compute(rows,positions(),queue.length);
  report=localReport(draft,game.roster,positions(),review&&sameVideo(game.url||localUrl,review.url)?review:null,screen);
  scanSummary();
  if(r.players.some(p=>unique[p.id]===null))for(const p of r.players)delete p.bpm;
  const current=r.periods.at(-1);
  $('court-now').textContent=!current?'Each period starts with five jersey numbers.':current.complete?
   period(current.q)+' ended · '+stamp(r.time)+' of lineup coverage':
   period(current.q)+' · '+stamp(current.left)+' remaining · '+(current.court.length?current.court.map(n=>'#'+n).join('  '):'Starting five needed');
  $('score').textContent=rows.length?net(r.us.pts,r.opp.pts)+' confirmed':'';
  $('breakdown').textContent=r.periods.map(p=>period(p.q)+' '+net(p.us,p.opp)).join('   ·   ');
  const errors=[...new Set(r.issues)];
  if(review&&!$('reference').hidden)for(const p of r.periods){
   const expected=scoring(review.periods)[p.q-1];
   if(p.q<=4&&p.complete&&expected&&(expected[0]!==p.us||expected[1]!==p.opp)){
    errors.push(period(p.q)+' · Film plays total '+net(p.us,p.opp)+' vs broadcast '+net(...expected)+'.');
    for(const player of r.players)delete player.bpm;
   }
  }
  const missing=r.players.some(p=>unique[p.id]===null);
  if(missing)errors.push('Duplicate roster number. Check player identity.');
  if(r.unassigned)errors.push(r.unassigned+' team plays lack a jersey.');
  if(rows.length&&!r.finished)errors.push('Partial game · minutes through confirmed clocks only.');
  if(r.finished)errors.push('Lineup coverage · '+stamp(r.time)+' played · '+stamp(r.time*5)+' player minutes.');
  if(queue.length)errors.push(queue.length+' suggestions excluded from confirmed stats.');
  if(flags.size)errors.push(flags.size+' plays to check. Select Check credits in the game log.');
  $('checks').textContent=errors.join('  ')||(rows.length?'No lineup conflicts detected.':'No confirmed film events to check yet.');
  if(flags.size||errors.some(e=>e.includes('vs broadcast')))for(const p of r.players)delete p.bpm;
  displayStats();renderList();
  const show=!!rows.length&&r.clean;
  $('stints').hidden=!show||!r.stints.length;
  $('stint-table').innerHTML=show?table(stintLabels,lineups(r)):'';
 }
 $('export').onclick=()=>{
  if(!loaded)return;
  const r=result;
  const reference=review&&!$('reference').hidden?[['Broadcast checkpoints'],['Original broadcast seconds','Period','Clock','Us','Opp'],...review.marks,[]]:[];
  const draftRows=[];
  if(draft.pending.length){
   const p=report.box;
   draftRows.push(['Unverified film draft · timed plays only'],[report.summary],...report.issues.map(issue=>[issue]),
    ['Player',...labels],...boxRows(p),[],
    ...['shooting','advanced','coach'].flatMap(k=>[[k,...columns[k]],...p.players.map(player=>[name(player.id),...values(player,p.us,k)]),[]]),
    ['Draft team comparison','Us','Opponent'],...comparison(p),[]);
   if(report.canShowImpact)draftRows.push(['Unverified minutes and impact'],impactLabels,...impact(report.projected,name),[],stintLabels,...lineups(report.projected),[]);
  }
  const all=[['Film only',game.date,game.opponent],['Did not play',...inactive().map(name)],...reference,...draftRows,['Confirmed box score'],['Player',...labels],...boxRows(r),[],
   ...['box','advanced','shooting','coach',...(r.clean?['court']:[])].flatMap(k=>[[k,...columns[k]],...r.players.map(p=>[name(p.id),...values(p,r.us,k)]),[]]),
   ['Team comparison','Us','Opponent'],...comparison(r),[],
   ['Kills from confirmed possessions'],killLabels,...killRows(r.kills,game.opponent||'Opponent'),[],
   [$('checks').textContent],...(r.clean?[impactLabels,...impact(r,name),[],stintLabels,...lineups(r)]:[]),
   ['BPM* is an experimental game estimate using NBA weights and equal opponent strength.'],[],
   ['Review','Source','Period','Clock','Team','Play','Jersey / out','Assist / in','Video time','Evidence']];
  for(const [list,state] of [[ordered(draft.rows),'Confirmed'],[draft.pending,'Suggested']])
   for(const e of list)all.push([screen.blocked.has(e)||state==='Suggested'&&!screen.accepted.includes(e)?'Excluded · '+state:state,e.origin,e.q?period(e.q):'',stamp(e.left),e.side,kinds[e.kind]||'Check',e.n,e.a,isBroadcastSample(e)?'':stamp(e.at),e.note]);
  download('Film-'+(game.date||'review')+'.csv',csv(all),'text/csv;charset=utf-8');
 };
 window.addEventListener('pagehide',leave);
 return {open,leave};
}
