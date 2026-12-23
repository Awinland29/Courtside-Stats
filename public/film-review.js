/* Courtside · postgame Hudl film audit.
   Review runs alongside Hudl. It does not claim to seek/sync Hudl footage.
   Play order is approximate across two independent live trackers. */
(function(){
'use strict';
const $r=id=>document.getElementById(id);
const root=document.querySelector('main'),nav=document.querySelector('nav');
const filmNav=document.createElement('button');
filmNav.type='button';filmNav.dataset.view='filmReview';filmNav.id='filmReviewNav';
filmNav.textContent='◫ Film';
filmNav.setAttribute('aria-label','Film');
nav?.insertBefore(filmNav,nav.querySelector('[data-view="coach"]'));
const view=document.createElement('section');
view.id='filmReview';view.className='view film-review-view';
view.innerHTML=[
 '<div class="film-heading"><div><span class="film-eyebrow">POSTGAME · HUDL VERIFICATION</span><h1>Film Review</h1><p>Check your live stats against Hudl, one play at a time. Saves your progress for each game.</p></div><div class="film-header-actions"><button type="button" id="filmReload" class="secondary">↻ Refresh</button><button type="button" id="filmExport" class="secondary">Export review CSV</button></div></div>',
 '<div class="film-setup"><label>Game <select id="filmGame" aria-label="Choose game to review"></select></label><div class="film-hudl"><label for="filmHudlUrl">Hudl game film</label><div class="film-hudl-row"><input id="filmHudlUrl" type="url" placeholder="Paste your Hudl film link" autocomplete="off"><button type="button" id="filmSaveHudl" class="secondary">Save link</button><button type="button" id="filmOpenHudl">Open Hudl ↗</button></div></div></div>',
 '<p class="film-disclaimer">Keep Hudl open in another tab or beside this screen. The tracker records play order, not the exact clip or game-clock position; it cannot automatically jump to a Hudl play.</p>',
 '<div class="film-kpis"><div><span>Logged plays</span><strong id="filmTotal">0</strong></div><div><span>Verified</span><strong id="filmVerified">0</strong></div><div><span>Flagged</span><strong id="filmFlagged">0</strong></div><div><span>To review</span><strong id="filmPending">0</strong></div></div>',
 '<div class="film-progress-track" role="progressbar" aria-label="Film verification progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="filmProgress"><div id="filmProgressFill"></div></div>',
 '<div class="film-review-layout"><div class="film-list-panel">',
 '<div class="film-section-heading"><h2>Recorded plays</h2><span id="filmListCount">0 shown</span></div>',
 '<div class="film-filters"><label>Player <select id="filmPlayer"><option value="">All players</option></select></label><label>Stat <select id="filmStat"><option value="">All stats</option></select></label><label>Status <select id="filmFilter"><option value="pending">To review</option><option value="all">All plays</option><option value="flagged">Flagged</option><option value="verified">Verified</option></select></label><label class="film-search-label">Search <input id="filmSearch" type="search" placeholder="#, name, stat…"></label></div>',
 '<div class="film-player-totals" id="filmPlayerTotals" hidden></div>',
 '<div class="film-list-tools"><button type="button" class="secondary" id="filmPrev">← Previous</button><button type="button" class="secondary" id="filmNext">Next →</button><span>Shortcuts: <kbd>V</kbd> verify · <kbd>F</kbd> flag · <kbd>J</kbd>/<kbd>K</kbd> next/previous</span></div>',
 '<div class="film-list" id="filmRows" role="listbox" aria-label="Logged basketball plays"></div>',
 '</div><aside class="film-detail-panel" id="filmDetail"><p class="film-muted">Select a play to review.</p></aside></div>',
 '<p class="film-save-status" id="filmSaveStatus" aria-live="polite"></p>'
].join('');
// The existing reviewer writes to shared games. Keep the film draft in a
// different panel so its rows never pass through the live-game editor.
const logged=document.createElement('div');
logged.id='filmLogged';
logged.append(...view.childNodes);
view.innerHTML=`
 <div id="filmSources" role="group" aria-label="Film source">
  <button type="button" id="filmIndependentTab">Film player stats</button>
  <button type="button" id="filmDraftTab">Hudl player draft</button>
  <button type="button" id="filmLoggedTab">Logged games</button>
 </div>
 <div id="filmIndependent" hidden></div>
 <div id="filmDraft" hidden></div>`;
view.append(logged);
root?.append(view);
const draft=$r('filmDraft'),independent=$r('filmIndependent');
logged.hidden=true;
let filmApp=null,openingFilm=null;
let draftReady=false,draftOpening=null;
let filmData={},filmGameId='',filmSelected='',filmLoading=false,filmSaving=false,filmInitialized=false,filmLastSignature='',filmReviewRevision=-1;
const collab=()=>window.CourtsideCollabReview;
const owned=()=>collab()?.role()==='box';
function refreshFilmPermission(){
 const coach=collab()?.role()==='coach';
 filmNav.hidden=coach;
 $r('filmSources').hidden=coach;
 $r('filmLoggedTab').hidden=!owned();
 document.body.classList.toggle('film-review-ready',owned());
 if(!owned())logged.hidden=true;
 if(coach)view.classList.remove('active');
}
const escapeText=x=>esc(x==null?'':String(x));
const keyOf=e=>e.kind+':'+String(e.id);
const sourceLabel=e=>e.kind==='coach'?'Coach tag':e.kind==='support'?'Partner': 'Box score';
function reviewStore(gid){return filmData[gid]||{hudlUrl:'',entries:{}};}
function stateOf(gid,e){return reviewStore(gid).entries?.[keyOf(e)]||{status:'unreviewed',note:''};}
function gameList(){
 return [...season].filter(g=>g&&Array.isArray(g.events)&&
  (typeof sameSchoolSeasonProfile!=='function'||
   sameSchoolSeasonProfile(g.rosterName)===sameSchoolSeasonProfile(activeRosterName)))
  .sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||0)-(a.updatedAt||0));
}
function allEntries(gid){
 const saved=season.find(g=>g.id===gid);
 const base=gid===activeGameId?events:(saved?.events||[]);
 const owner=base.filter(e=>e&&e.source!=='coach-support');
 const support=collab()?.getSupportRows(gid)||[];
 const tags=collab()?.getCoachRows(gid)||[];
 const rows=[
  ...owner.map((e,i)=>({...e,kind:'box',order:i})),
  ...support.map((e,i)=>({...e,kind:'support',order:i+owner.length})),
  ...tags.map((e,i)=>({...e,kind:'coach',order:i+owner.length+support.length}))
 ];
 return rows.sort((a,b)=>{
  const time=e=>{
   const num=Number(e.ts);
   if(Number.isFinite(num)&&num>1000000000000)return num;
   const id=Number(e.id);
   return Number.isFinite(id)&&id>1000000000000?id:0;
  };
  const ta=time(a),tb=time(b);
  if(ta&&tb&&ta!==tb)return ta-tb;
  if(ta&&!tb)return -1;
  if(tb&&!ta)return 1;
  return a.order-b.order;
 }).map((e,i)=>({...e,index:i+1,reviewKey:keyOf(e)}));
}
function filteredEntries(){
 const gid=filmGameId,all=allEntries(gid),q=$r('filmSearch').value.trim().toLowerCase(),
  player=$r('filmPlayer').value,stat=$r('filmStat').value,status=$r('filmFilter').value;
 return all.filter(e=>(!player||e.player===player)&&(!stat||e.type===stat)&&
  (status==='all'||stateOf(gid,e).status===status||status==='pending'&&stateOf(gid,e).status==='unreviewed')&&
  (!q||[String(e.index),String(e.player||''),String(statDisplayName(e.type)||''),String(e.assistPlayer||e.related||''),
    String(e.team||''),String(e.notes||''),String((season.find(g=>g.id===gid)?.roster||roster).find(p=>p[0]===e.player)?.[1]||'')]
    .some(value=>value.toLowerCase().includes(q))));
}
function resetFilters(){
 $r('filmFilter').value='pending';$r('filmPlayer').value='';$r('filmStat').value='';$r('filmSearch').value='';
}
function setFilmMessage(text,isError=false){
 const el=$r('filmSaveStatus');el.textContent=text;el.classList.toggle('error',isError);
}
function populateFilmSelects(){
 const list=gameList();
 const opts=list.map(g=>[g.id,(g.date||'Undated')+' · vs '+(g.opponent||g.label||'Opponent')]);
 if(activeGameId&&!opts.some(([id])=>id===activeGameId)&&events.length)opts.unshift([activeGameId,'Current game · '+($r('oppName')?.value||'Opponent')]);
 const signature=JSON.stringify(opts);
 if(filmLastSignature!==signature){
  $r('filmGame').replaceChildren(...opts.map(([id,label])=>new Option(label,id)));
  filmLastSignature=signature;
 }
 if(!opts.some(([id])=>id===filmGameId))filmGameId=opts[0]?.[0]||'';
 $r('filmGame').value=filmGameId;
 const rows=allEntries(filmGameId);
 const players=[...new Set(rows.map(e=>e.player).filter(Boolean))].sort((a,b)=>{
  const r=season.find(g=>g.id===filmGameId)?.roster||roster;
  const jersey=x=>{const p=r.find(z=>z[0]===x);return p?/^\d+$/.test(String(p[1]))?Number(p[1]):999:999;};
  return jersey(a)-jersey(b)||a.localeCompare(b);
 });
 const selectedPlayer=$r('filmPlayer').value;
 $r('filmPlayer').replaceChildren(new Option('All players',''),...players.map(n=>new Option(n,n)));
 $r('filmPlayer').value=players.includes(selectedPlayer)?selectedPlayer:'';
 const selectedStat=$r('filmStat').value;
 const types=[...new Set(rows.map(e=>e.type).filter(Boolean))].sort();
 $r('filmStat').replaceChildren(new Option('All stats',''),...types.map(t=>new Option(statDisplayName(t),t)));
 $r('filmStat').value=types.includes(selectedStat)?selectedStat:'';
}
function renderFilmPlayerTotals(all){
 const name=$r('filmPlayer').value,container=$r('filmPlayerTotals');
 container.hidden=!name;
 if(!name)return;
 const g=season.find(x=>x.id===filmGameId);
 const gameRoster=filmGameId===activeGameId?roster:(g?.roster||roster);
 const overrides=filmGameId===activeGameId?boxOverrides:(g?.boxOverrides||{});
 const stats=calculateStats(all.filter(e=>e.kind!=='coach'),gameRoster,overrides).b[name];
 if(!stats){container.innerHTML='<span>No recorded box score for this player.</span>';return;}
 const items=[
  ['PTS',stats.pts],['REB',stats.reb],['AST',stats.ast],['STL',stats.stl],['BLK',stats.blk],
  ['TO',stats.to],['PF',stats.pf],['FG',stats.fgm+'/'+stats.fga],
  ['3PT',stats.tpm+'/'+stats.tpa],['FT',stats.ftm+'/'+stats.fta]
 ];
 container.innerHTML='<strong>Box-score totals · '+escapeText(name)+'</strong><div class="film-player-metrics">'+
  items.map(([title,value])=>'<span><b>'+escapeText(value)+'</b><small>'+title+'</small></span>').join('')+
  '</div>';
}

function selectFilmEntry(id){
 filmSelected=id;renderFilmReview();
}
function renderFilmReview(){
 if(!owned())return;
 populateFilmSelects();
 const all=allEntries(filmGameId),stored=reviewStore(filmGameId),
   verified=all.filter(e=>stateOf(filmGameId,e).status==='verified').length,
   flagged=all.filter(e=>stateOf(filmGameId,e).status==='flagged').length,
   pending=all.length-verified-flagged;
 $r('filmTotal').textContent=all.length;
 $r('filmVerified').textContent=verified;
 $r('filmFlagged').textContent=flagged;
 $r('filmPending').textContent=pending;
 const percent=all.length?Math.round(100*verified/all.length):0;
 $r('filmProgressFill').style.width=percent+'%';
 $r('filmProgress').setAttribute('aria-valuenow',String(percent));
 if(document.activeElement!==$r('filmHudlUrl'))$r('filmHudlUrl').value=stored.hudlUrl||'';
 $r('filmOpenHudl').disabled=!stored.hudlUrl;
 const shown=filteredEntries();
 renderFilmPlayerTotals(all);
 $r('filmListCount').textContent=shown.length+' shown · '+all.length+' logged';
 const isHidden=all.length&&!shown.length;
 $r('filmRows').innerHTML=shown.length?shown.map(e=>{
  const current=stateOf(filmGameId,e),st=current.status||'unreviewed';
  return '<button class="film-play-row '+(filmSelected===e.reviewKey?'selected':'')+
   '" type="button" role="option" aria-selected="'+(filmSelected===e.reviewKey)+'" data-film-entry="'+escapeText(e.reviewKey)+'">'+
   '<span class="film-play-index">'+e.index+'</span><span class="film-play-info"><strong>'+escapeText(e.player||e.team||'Team')+
   '</strong><small>'+escapeText(statDisplayName(e.type)||'Event')+(e.assistPlayer||e.related?' · AST/related: '+escapeText(e.assistPlayer||e.related):'')+'</small></span>'+
   '<span class="film-play-source">'+escapeText(sourceLabel(e))+'</span>'+
   '<span class="film-play-status '+st+'">'+(st==='verified'?'✓':st==='flagged'?'!':'○')+'</span></button>';
 }).join(''):'<div class="film-empty">'+(isHidden?'No plays match these filters. Switch Status to All or clear the filters.':'No recorded plays in this game yet.')+'</div>';
 if(!shown.some(e=>e.reviewKey===filmSelected))filmSelected=shown[0]?.reviewKey||'';
 for(const button of $r('filmRows').querySelectorAll('[data-film-entry]')){
  button.classList.toggle('selected',button.dataset.filmEntry===filmSelected);
  button.setAttribute('aria-selected',String(button.dataset.filmEntry===filmSelected));
 }
 renderFilmDetail(all.find(e=>e.reviewKey===filmSelected));
}
function renderFilmDetail(e){
 if(!e){$r('filmDetail').innerHTML='<div class="film-detail-empty">Select a play on the left to start checking it against Hudl.</div>';return;}
 const current=stateOf(filmGameId,e),state=current.status||'unreviewed';
 const rosterForGame=season.find(g=>g.id===filmGameId)?.roster||roster;
 const jersey=rosterForGame.find(r=>r[0]===e.player)?.[1];
 $r('filmDetail').innerHTML=[
 '<div class="film-current-eyebrow">REVIEWING PLAY <strong>#'+e.index+'</strong> OF '+allEntries(filmGameId).length+'</div>',
 '<h2>'+escapeText(statDisplayName(e.type)||'Event')+'</h2>',
 '<div class="film-detail-player">'+(jersey!=null&&jersey!=='—'?'<span>#'+escapeText(jersey)+'</span>':'')+
 escapeText(e.team==='Opponent'?'Opponent':e.player||'Team')+'</div>',
 '<div class="film-detail-meta"><span>'+escapeText(sourceLabel(e))+'</span><span>'+
   (Number(e.points)>0?'+'+escapeText(e.points)+' points':'No points')+'</span>'+
   (e.assistPlayer||e.related?'<span>AST / related: '+escapeText(e.assistPlayer||e.related)+'</span>':'')+'</div>',
 '<div class="film-current-status '+state+'">'+(state==='verified'?'✓ Verified on film':state==='flagged'?'⚑ Needs correction':'○ Not reviewed yet')+'</div>',
 '<div class="film-review-buttons"><button id="filmMarkVerified" type="button">✓ Verify & next</button><button id="filmFlag" type="button" class="secondary">⚑ Flag</button><button id="filmReset" type="button" class="secondary">Clear status</button></div>',
 '<label class="film-notes-label" for="filmNote">Review note (optional)</label>',
 '<textarea id="filmNote" rows="3" placeholder="What did the footage show?">'+escapeText(current.note||'')+'</textarea>',
 '<button id="filmSaveNote" type="button" class="secondary film-save-note">Save note</button>',
 '<div class="film-correction-actions"><h3>Fix a mistake</h3><p>Correct this play or record something that was missed during the game.</p><div class="film-fix-buttons">'+
  (e.kind==='box'?'<button id="filmCorrect" class="secondary" type="button">Edit this play</button>':'<span class="film-fix-hint">Partner entries can be removed and re-entered.</span>')+
  '<button id="filmDelete" type="button" class="secondary danger">Delete play</button>'+
  '<button id="filmAdd" type="button" class="secondary">＋ Add missing play</button></div></div>',
 '<div class="film-add-panel" id="filmAddPanel" hidden>'+
  '<h3>Add play missed live</h3>'+
  '<label>Stat <select id="filmAddType"></select></label><label>Player <select id="filmAddPlayer"></select></label>'+
  '<label>Assisted by (if applicable) <select id="filmAddAssist"></select></label>'+
  '<div class="film-fix-buttons"><button id="filmAddSave" type="button">Add to game totals</button><button id="filmAddCancel" type="button" class="secondary">Cancel</button></div>'+
 '</div>',
 '<p class="film-saved-note">Confirmation is stored with this game, not as a new statistical play.</p>'
 ].join('');
 $r('filmMarkVerified').onclick=()=>markReview(e,'verified',true);
 $r('filmFlag').onclick=()=>markReview(e,'flagged',false);
 $r('filmReset').onclick=()=>markReview(e,'unreviewed',false);
 $r('filmSaveNote').onclick=()=>markReview(e,state,false);
 $r('filmCorrect')&&($r('filmCorrect').onclick=()=>editFilmPlay(e));
 $r('filmDelete').onclick=()=>deleteFilmPlay(e);
 $r('filmAdd').onclick=showAddFilmPlay;
 $r('filmNote').addEventListener('keydown',ev=>ev.stopPropagation());
}
function moveFilm(direction){
 const shown=filteredEntries(),current=shown.findIndex(e=>e.reviewKey===filmSelected);
 if(!shown.length)return;
 const idx=Math.max(0,Math.min(shown.length-1,(current<0?0:current)+direction));
 filmSelected=shown[idx].reviewKey;renderFilmReview();
 $r('filmRows').querySelector('[data-film-entry].selected')?.scrollIntoView({block:'nearest'});
}
async function changeReview(body){
 if(!owned()||!filmGameId)return false;
 if(!collab()){setFilmMessage('Connect with your box-score operator link before saving film reviews.',true);return false;}
 try{const saved=await collab().save({gameId:filmGameId,...body});filmReviewRevision=saved.revision??filmReviewRevision;setFilmMessage('✓ Film review saved to your shared game.');return true;}
 catch(err){setFilmMessage('Could not save review: '+err.message,true);return false;}
}
async function markReview(e,status,next=false){
 if(filmSaving)return;
 const gid=filmGameId;
 const record=filmData[gid] ||= {hudlUrl:'',entries:{}};
 record.entries||={};
 const key=e.reviewKey,prior=record.entries[key]&&{...record.entries[key]};
 const note=$r('filmNote')?.value.trim()||'';
 const newStatus=status||'unreviewed';
 if(newStatus==='unreviewed'&&!note)delete record.entries[key];
 else record.entries[key]={status:newStatus,note,updatedAt:Date.now()};
 filmSaving=true;
 const ok=await changeReview({action:'event',kind:e.kind,eventId:String(e.id),status:newStatus,note});
 filmSaving=false;
 if(!ok){if(prior)record.entries[key]=prior;else delete record.entries[key];renderFilmReview();return;}
 if(filmGameId===gid){
  if(next&&$r('filmFilter').value==='pending')renderFilmReview();
  else if(next){moveFilm(1);}
  else renderFilmReview();
 }
}
async function loadFilmProgress(){
 if(!owned()||filmLoading)return;
 filmLoading=true;
 try{
  const payload=await collab().load();
  filmData=payload.games||{};
  filmReviewRevision=collab().revision?.()??filmReviewRevision;
  filmInitialized=true;
  setFilmMessage('✓ Review progress loaded from your shared game.');
 }catch(err){setFilmMessage('Could not load saved review progress: '+err.message,true);}
 finally{filmLoading=false;renderFilmReview();}
}
function openFilmPanel(panel){
 refreshFilmPermission();
 if(filmNav.hidden||panel===logged&&!owned())return false;
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b===filmNav));
 document.querySelectorAll('main .view').forEach(v=>v.classList.toggle('active',v===view));
 independent.hidden=panel!==independent;
 if(independent.hidden)filmApp?.leave();
 $r('filmIndependentTab').setAttribute('aria-pressed',String(!independent.hidden));
 draft.hidden=panel!==draft;
 logged.hidden=panel!==logged;
 $r('filmDraftTab').setAttribute('aria-pressed',String(!draft.hidden));
 $r('filmLoggedTab').setAttribute('aria-pressed',String(!logged.hidden));
 return true;
}
function showFilmReview(){
 if(!openFilmPanel(logged))return;
 if(!filmInitialized)loadFilmProgress();else renderFilmReview();
}
async function showDraft(){
 if(!openFilmPanel(draft)||draftOpening)return;
 if(draftReady){
  if(location.hash.startsWith('#film='))history.replaceState(history.state,'',location.pathname+location.search+'#film');
  return;
 }
 draft.textContent='Loading film review…';
 try{
  draftOpening=import('./film-draft.js');
  const module=await draftOpening;
  draftReady=await module.mountDraft(draft,collab());
 }catch(error){
  console.warn('Film review unavailable',error.name);
  draft.textContent='Could not open the film review. Check your connection and reopen your original private Film link.';
 }finally{draftOpening=null;}
}
// Share only the game identity and roster with the film workspace. It never
// receives logged rows, corrections, Hudl tags, scores or live lineups.
async function showIndependent(id){
 if(!openFilmPanel(independent))return;
 if(!filmApp)independent.textContent='Opening film…';
 try{
  openingFilm||=import('./film-workspace.js');
  const mod=await openingFilm;
  if(independent.hidden||!view.classList.contains('active'))return;
  filmApp||=mod.mount(independent,collab(),()=>gameList().map(g=>({
   id:g.id,date:g.date,opponent:g.opponent,roster:(g.roster||roster).map(p=>p.slice(0,3))
  })));
  await filmApp.open(id);
 }catch(error){
  if(!filmApp){openingFilm=null;independent.textContent='Could not load film tools. Check your connection and reopen Film.';}
  console.warn('Film workspace unavailable',error.name);
 }
}
filmNav.addEventListener('click',()=>showIndependent());
$r('filmIndependentTab').addEventListener('click',()=>showIndependent());

$r('filmDraftTab').addEventListener('click',showDraft);
$r('filmLoggedTab').addEventListener('click',showFilmReview);
const stopPlayback=new MutationObserver(()=>{
 if(draft.hidden||!view.classList.contains('active'))draft.querySelector('video')?.pause();
 if(!view.classList.contains('active'))filmApp?.leave();
 if(!view.classList.contains('active')&&['#film','#film-review'].includes(location.hash)){
  history.replaceState(history.state,'',location.pathname+location.search);
 }
});
stopPlayback.observe(view,{attributes:true,attributeFilter:['class']});
stopPlayback.observe(draft,{attributes:true,attributeFilter:['hidden']});
$r('filmRows').addEventListener('click',ev=>{
 const btn=ev.target.closest('[data-film-entry]');
 if(btn)selectFilmEntry(btn.dataset.filmEntry);
});
$r('filmGame').addEventListener('change',ev=>{filmGameId=ev.target.value;filmSelected='';resetFilters();renderFilmReview();});
for(const id of ['filmPlayer','filmStat','filmFilter'])$r(id).addEventListener('change',()=>{filmSelected='';renderFilmReview();});
$r('filmSearch').addEventListener('input',()=>{filmSelected='';renderFilmReview();});
$r('filmPrev').addEventListener('click',()=>moveFilm(-1));
$r('filmNext').addEventListener('click',()=>moveFilm(1));
$r('filmReload').addEventListener('click',loadFilmProgress);
$r('filmSaveHudl').addEventListener('click',async()=>{
 const url=$r('filmHudlUrl').value.trim(),old=reviewStore(filmGameId).hudlUrl;
 if(url){try{const u=new URL(url);if(u.protocol!=='https:')throw Error();}catch{setFilmMessage('Paste an HTTPS link from Hudl.',true);return;}}
 const slot=filmData[filmGameId]||={hudlUrl:'',entries:{}};
 slot.hudlUrl=url;
 const ok=await changeReview({action:'hudl',url});
 if(!ok)slot.hudlUrl=old;
 renderFilmReview();
});
$r('filmOpenHudl').addEventListener('click',()=>{
 const url=reviewStore(filmGameId).hudlUrl;
 if(url)window.open(url,'_blank','noopener,noreferrer');
 else setFilmMessage('Save a Hudl film link for this game first.',true);
});
$r('filmExport').addEventListener('click',()=>{
 if(!filmGameId)return;
 const rows=allEntries(filmGameId),status=reviewStore(filmGameId);
 download('heritage_hall_film_review_'+filmGameId+'.csv',csv([
  ['Play #','Entry source','Player','Stat','Points','Assist / Related','Review status','Review note'],
  ...rows.map(e=>[e.index,sourceLabel(e),e.player,statDisplayName(e.type),e.points||0,e.assistPlayer||e.related||'',stateOf(filmGameId,e).status||'unreviewed',stateOf(filmGameId,e).note||''])
 ]));
});
function ensureActiveFilmGame(){
 if(activeGameId===filmGameId)return true;
 const selected=season.find(g=>g.id===filmGameId);
 if(!selected){setFilmMessage('Open the saved game before editing plays.',true);return false;}
 if(activeGameStatus!=='Final'&&events.length&&!confirm('You have an in-progress game. Open the saved game to correct it? The current game will be saved first.'))return false;
 openSavedGame(filmGameId,'box');
 showFilmReview();
 return activeGameId===filmGameId;
}
function editFilmPlay(e){
 if(e.kind!=='box')return;
 if(!ensureActiveFilmGame())return;
 const idx=events.findIndex(x=>String(x.id)===String(e.id)&&x.source!=='coach-support');
 if(idx<0){setFilmMessage('Play not found. Refresh the game.',true);return;}
 // An edited play still needs to be checked again before marking it verified.
 const record=filmData[filmGameId] ||= {entries:{},hudlUrl:''};
 record.entries ||= {};
 record.entries[e.reviewKey]={status:'flagged',note:stateOf(filmGameId,e).note||''};
 changeReview({action:'event',kind:'box',eventId:String(e.id),status:'flagged',note:record.entries[e.reviewKey].note});
 tapShowDialog('edit','',idx);
}
async function deleteFilmPlay(e){
 if(e.kind==='box'){
  if(!confirm('Delete '+statDisplayName(e.type)+' for '+(e.player||'Team')+'? This removes the stat from the game totals.'))return;
  if(!ensureActiveFilmGame())return;
  const idx=events.findIndex(x=>String(x.id)===String(e.id)&&x.source!=='coach-support');
  if(idx<0)return setFilmMessage('Play was not found. Refresh the game.',true);
  tapRemoveEvent(idx);
 }else if(e.kind==='support'){
  // Existing function deletes by authenticated server event ID.
  await collab().deleteSupport(e.id,filmGameId);
 }else if(e.kind==='coach'){
  await collab().deleteCoach(e.id,filmGameId);
 }
 filmSelected='';renderFilmReview();
}
const addTypes=[
 '2PT Made','2PT Missed','3PT Made','3PT Missed','FT Made','FT Missed',
 'Offensive Rebound','Defensive Rebound','Assist','Steal','Block','Turnover','Foul',
 'Opponent 2PT Made','Opponent 2PT Missed','Opponent 3PT Made','Opponent 3PT Missed','Opponent FT Made','Opponent FT Missed',
 'Opponent Offensive Rebound','Opponent Defensive Rebound',
 'Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','Box Out','Contested Shot','Screen Assist'
];
function showAddFilmPlay(){
 const panel=$r('filmAddPanel');panel.hidden=false;
 const select=$r('filmAddType');
 select.replaceChildren(...addTypes.map(type=>new Option(type,type)));
 const list=season.find(g=>g.id===filmGameId)?.roster||roster;
 const players=typeof sortedRosterByJersey==='function'?sortedRosterByJersey(list):list;
 $r('filmAddPlayer').replaceChildren(...players.map(p=>new Option('#'+p[1]+' · '+p[0],p[0])));
 $r('filmAddAssist').replaceChildren(new Option('No assist',''),...players.map(p=>new Option('#'+p[1]+' · '+p[0],p[0])));
 function update(){
  const type=select.value,opp=type.startsWith('Opponent '),
   canAssist=type==='2PT Made'||type==='3PT Made';
  $r('filmAddPlayer').disabled=opp;
  $r('filmAddAssist').disabled=!canAssist;
 }
 select.onchange=update;update();
 $r('filmAddCancel').onclick=()=>panel.hidden=true;
 $r('filmAddSave').onclick=async()=>{
  const type=select.value,opp=type.startsWith('Opponent '),
   player=opp?'Opponent':$r('filmAddPlayer').value,assist=$r('filmAddAssist').disabled?'':$r('filmAddAssist').value;
  if(!opp&&!player)return setFilmMessage('Select a player to credit.',true);
  if(assist&&assist===player)return setFilmMessage('Scorer and assister must be different.',true);
  if(!ensureActiveFilmGame())return;
  const before=new Set(events.filter(x=>x.source!=='coach-support').map(x=>String(x.id)));
  tapRecord(type,player,opp?'Opponent':'Our Team',assist);
  const newPlay=events.find(x=>x.source!=='coach-support'&&!before.has(String(x.id)));
  filmSelected=newPlay?'box:'+newPlay.id:'';
  panel.hidden=true;
  $r('filmFilter').value='all';
  renderFilmReview();
  setFilmMessage('✓ Missing play added to the box score. Check it once more, then mark Verified.');
 };
}
document.addEventListener('keydown',ev=>{
 if(logged.hidden||!view.classList.contains('active')||!owned()||ev.altKey||ev.ctrlKey||ev.metaKey||ev.repeat)return;
 if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||''))return;
 const entry=allEntries(filmGameId).find(e=>e.reviewKey===filmSelected);
 const key=ev.key.toLowerCase();
 if(key==='j'){ev.preventDefault();moveFilm(1);}
 if(key==='k'){ev.preventDefault();moveFilm(-1);}
 if(key==='v'&&entry){ev.preventDefault();markReview(entry,'verified',true);}
 if(key==='f'&&entry){ev.preventDefault();markReview(entry,'flagged',false);}
});
// Add a film-review shortcut to the regular play log and each saved game card.
const logShortcut=document.createElement('button');
logShortcut.type='button';logShortcut.className='secondary film-review-shortcut';
logShortcut.textContent='◫ Review on Film';
$r('playlog')?.querySelector('.tap-log-toolbar')?.append(logShortcut);
logShortcut.addEventListener('click',()=>{
 filmGameId=activeGameId;filmSelected='';resetFilters();showFilmReview();
});
function wireGameCards(){
 for(const card of document.querySelectorAll('#gameLibrary .game-card')){
  const open=card.querySelector('[data-open-game]');
  const footer=card.querySelector('.game-card-footer');
  if(!open||!footer||footer.querySelector('[data-review-game]'))continue;
  const b=document.createElement('button');
  b.type='button';b.className='secondary film-review-shortcut';
  b.dataset.reviewGame=open.dataset.openGame;
  b.textContent='◫ Review film';
  footer.append(b);
 }
}
$r('season').addEventListener('click',ev=>{
 const b=ev.target.closest('[data-review-game]');
 if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();
 showIndependent(b.dataset.reviewGame);
},true);
const earlierRender=render;
render=function(){
 earlierRender();
 wireGameCards();
 refreshFilmPermission();
 if(!logged.hidden&&view.classList.contains('active')&&owned())renderFilmReview();
};
// The private collaboration module notifies this screen after its own updates.
function refreshFromCollab(){
 refreshFilmPermission();
 if(logged.hidden||!view.classList.contains('active')||!owned()||document.activeElement?.id==='filmNote')return;
 const revision=collab()?.revision?.();
 if(filmInitialized&&!filmLoading&&!filmSaving&&revision!=null&&revision!==filmReviewRevision)
  loadFilmProgress();
 else renderFilmReview();
}
wireGameCards();
refreshFilmPermission();
window.CourtsideFilmReview={show:showFilmReview,render:renderFilmReview,refresh:refreshFromCollab,rows:allEntries};
function checkFilmLink(){
 if(location.hash.startsWith('#film='))showDraft();
 else if(location.hash.startsWith('#film-review=')||['#film','#film-review'].includes(location.hash))showIndependent();
}
window.addEventListener('hashchange',checkFilmLink);
checkFilmLink();
})();
