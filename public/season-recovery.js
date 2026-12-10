/* Recover saved games without resetting the current session, roster or events.
   Only the current box operator can import; old shared links are fetched locally
   in the browser and are never sent to another service. */
(function(){
'use strict';
const el=id=>document.getElementById(id);
const copy=o=>JSON.parse(JSON.stringify(o));
const HH=/^(heritage\s*hall(?:\s*(?:chargers?|varsity|boys?|high\s*school))?|hh\s*varsity)$/i;
function looksHH(g){
 const names=[g.rosterName,g.ourName,g.setup?.ourName,g.teamName];
 return names.some(n=>typeof n==='string'&&HH.test(n.trim()));
}
function pts(e){return Number(e.points)||0;}
function fromSnapshot(box,source){
 if(!box||typeof box!=='object')return [];
 const games=Array.isArray(box.season)?box.season.filter(g=>g&&Array.isArray(g.events)).map(copy):[];
 if(Array.isArray(box.events)&&box.events.length){
  const id=String(box.activeGameId||'');
  const ix=id?games.findIndex(g=>g.id===id):-1;
  if(ix>=0){
   // The live events may be newer than the saved season snapshot.
   if(box.events.length>games[ix].events.length)games[ix].events=copy(box.events);
  }else{
   const set=box.setup||{};
   games.push({
    id:id||'recovered-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),
    date:set.date||'',opponent:set.oppName||'Opponent',
    label:box.gameLabel||('vs '+(set.oppName||'Opponent')),
    ourName:set.ourName||box.activeRosterName||'Heritage Hall',
    rosterName:box.activeRosterName||'Heritage Hall',
    roster:copy(box.roster||[]),events:copy(box.events),
    lineups:copy(box.lineups||[]),boxOverrides:copy(box.boxOverrides||{}),
    status:box.activeGameStatus||'In progress',setup:copy(set),
    score:{our:box.events.filter(e=>e.team==='Our Team').reduce((n,e)=>n+pts(e),0),opp:box.events.filter(e=>e.team==='Opponent').reduce((n,e)=>n+pts(e),0)}
   });
  }
 }
 return games.map(g=>({...g,_recoverSource:source}));
}
function mergeHistoricalEvents(g,state){
 if(!state)return g;
 const extra=[...(state.support?.[g.id]||[]),...(state.coach?.[g.id]||[])];
 if(!extra.length)return g;
 const seen=new Set(g.events.map(e=>String(e.id)));
 for(const e of extra){
  if(!e||seen.has(String(e.id)))continue;
  seen.add(String(e.id));
  // These are historical entries now folded into a saved box-score record.
  g.events.push({...copy(e),team:e.team||'Our Team',points:Number(e.points)||0,
    source:e.source==='coach-support'?'recovered-support':'recovered-coach'});
 }
 return g;
}
function signature(g){
 const first=g.events?.[0],last=g.events?.[g.events.length-1];
 return [g.date||'',g.opponent||'',g.events?.length||0,first?.id||'',last?.id||''].join('|');
}
const root=el('season');
const panel=document.createElement('div');
panel.id='seasonGameRecovery';panel.className='card season-recovery';
panel.innerHTML=[
 '<div class="section-header"><div><h2>Missing a tracked varsity game?</h2>',
 '<p class="muted">Look for games saved under another roster or an older shared session. Importing here adds games without resetting existing totals.</p></div></div>',
 '<div id="recoverGameSummary" class="season-recovery-status"></div>',
 '<div class="season-recovery-actions"><button type="button" id="recoverScan">Find saved games on this device</button>',
 '<label class="season-recovery-file">Import previous backup <input type="file" id="recoverFile" accept=".json,application/json"></label></div>',
 '<details id="recoverOldSession"><summary>Tracked the first game through an older live link?</summary>',
 '<p class="muted">Paste either original <b>private Box Score or Coach Live link</b>. This browser reads the old session without changing it. Keep the link private and do not post it in this chat.</p>',
 '<div class="season-recovery-link"><input type="password" id="recoverOldLink" placeholder="Paste original private session link" autocomplete="off"><button type="button" id="recoverFetch">Find games</button></div></details>',
 '<div id="recoverStatus" class="season-recovery-status" role="status"></div>',
 '<div id="recoverCandidates"></div>',
 '<button type="button" id="recoverImport" hidden>Add selected games to Varsity</button>'
].join('');
const hero=root.querySelector('.season-hero');
if(hero)hero.after(panel);else root.prepend(panel);
let candidates=[],lastMessage='',scanVersion=0;
function canImport(){
 const currentSession=localStorage.getItem('courtsideSharedSessionV8');
 if(!currentSession)return true; // Standalone local tracker
 try{return JSON.parse(currentSession)?.role!=='coach';}catch{return true;}
}
const archiveKey='courtsideSeasonRecoveryArchiveV1';
function archivedCandidates(){
 try{
  const data=JSON.parse(localStorage.getItem(archiveKey)||'[]');
  if(Array.isArray(data))return data.filter(g=>g&&Array.isArray(g.events)).map(g=>({...g,_recoverSource:'Protected local history'}));
 }catch{}
 return [];
}
function archiveGames(games){
 try{
  const combined=deduped([...archivedCandidates(),...games]).slice(0,60).map(g=>{const clean=copy(g);delete clean._recoverSource;return clean;});
  if(combined.length)localStorage.setItem(archiveKey,JSON.stringify(combined));
 }catch{} // Existing season and game data always takes priority if storage is full.
}
function localCandidates(){
 const items=[...archivedCandidates()];
 items.push(...fromSnapshot({season:copy(season),events:copy(events),activeGameId,
  roster:copy(roster),boxOverrides:copy(boxOverrides),
  activeRosterName,setup:setupSnapshot(),activeGameStatus},
  'This open dashboard'));
 for(const [key,name] of [['hhTrackerSeason','Saved on this browser']]){
  try{
   const arr=JSON.parse(localStorage.getItem(key)||'[]');
   if(Array.isArray(arr))items.push(...fromSnapshot({season:arr},name));
  }catch{}
 }
 try{
  const data=JSON.parse(localStorage.getItem('hhTrackerData')||'null');
  if(data&&typeof data==='object'){
   items.push(...fromSnapshot({...data,roster,activeRosterName,season:[]},'Local game cache'));
  }
 }catch{}
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  if(!key||!key.startsWith('courtsideBoxPending:'))continue;
  try{
   const value=JSON.parse(localStorage.getItem(key)||'null');
   if(value)items.push(...fromSnapshot(value,'Unsynced game cache'));
  }catch{}
 }
 return items;
}
// The box and partner streams must remain separate when repairing an existing game.
function ownerPlays(g){return (g?.events||[]).filter(e=>e&&e.id!=null&&!['coach-support','recovered-support','recovered-coach'].includes(e.source));}
function richer(a,b){return ownerPlays(a).length>ownerPlays(b).length||(ownerPlays(a).length===ownerPlays(b).length&&a.events.length>b.events.length);}
function repairTarget(g){
 const current=season.find(x=>String(x.id)===String(g.id));
 if(!current||current.date!==g.date||String(current.opponent||'').trim().toLowerCase()!==String(g.opponent||'').trim().toLowerCase())return null;
 return ownerPlays(current).length===0&&ownerPlays(g).length>0?current:null;
}
function repairGame(g,target){
 const current=target.id===activeGameId?events:target.events;
 const existing=new Set(current.map(e=>String(e.id)));
 const restored=ownerPlays(g).filter(e=>!existing.has(String(e.id)));
 if(!restored.length)return 0;
 const merged=[...copy(current),...copy(restored)].sort((a,b)=>(Number(a.ts)||Number(a.id)||0)-(Number(b.ts)||Number(b.id)||0));
 const overrides={...copy(g.boxOverrides||{}),...copy(target.boxOverrides||{})};
 const scoreOverride=copy(target.finalScoreOverride||{our:null,opp:null});
 const raw={our:merged.filter(e=>e.team==='Our Team').reduce((n,e)=>n+pts(e),0),opp:merged.filter(e=>e.team==='Opponent').reduce((n,e)=>n+pts(e),0)};
 const repaired={...target,events:merged,boxOverrides:overrides,score:{our:scoreOverride.our??raw.our,opp:scoreOverride.opp??raw.opp},updatedAt:Date.now()};
 season=season.map(x=>x.id===target.id?repaired:x);
 if(target.id===activeGameId){events=copy(merged);boxOverrides=copy(overrides);}
 return restored.length;
}
function deduped(list){
 const found=new Map(),sigSet=new Set();
 for(const entry of list){
  const g=copy(entry);
  if(!g||!Array.isArray(g.events)||!g.events.length&&!Object.keys(g.boxOverrides||{}).length)continue;
  const key=g.id?String(g.id):signature(g);
  const sig=signature(g);
  if(!found.has(key)&&!sigSet.has(sig)){found.set(key,g);sigSet.add(sig);}
  else if(found.has(key)&&richer(g,found.get(key)))found.set(key,g);
 }
 return [...found.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
}
function counts(){
 const total=Array.isArray(season)?season.length:0;
 const varsity=visibleGames().length;
 const live=events.length;
 el('recoverGameSummary').textContent='Current session: '+total+' saved game'+(total===1?'':'s')+
   ' · '+varsity+' in Varsity season'+(live?' · '+live+' current-game plays':'')+'.';
}
function report(message,bad=false){
 lastMessage=message;const target=el('recoverStatus');
 target.textContent=message;
 target.classList.toggle('bad',bad);
}
function renderFound(){
 counts();
 const list=deduped(candidates);
 const currentIds=new Set(season.map(g=>String(g.id)));
 const currentSigns=new Set(season.map(signature));
 const rows=list.map((g,i)=>{
  const already=currentIds.has(String(g.id))||currentSigns.has(signature(g));
  const probable=looksHH(g);
  const repair=repairTarget(g);
  const select=(!already||!!repair)&&probable;
  return '<label class="season-recovery-result">'+
   '<input type="checkbox" data-recover="'+i+'"'+(select?' checked':'')+(already&&!repair?' disabled':'')+'>'+
   '<span><strong>'+esc(g.date||'Unknown date')+' · '+esc(g.opponent||g.label||'Game')+'</strong>'+
   '<small>'+g.events.length+' plays · '+esc(g.rosterName||'Unknown roster')+' · '+esc(g._recoverSource||'Saved game')+(repair?' · Recover '+ownerPlays(g).length+' missing box-score plays · Existing partner plays kept':already?' · Already in this session':'')+
   (!probable?' · Check only if this was a varsity game':'')+'</small></span></label>';
 }).join('');
 el('recoverCandidates').innerHTML=rows;
 el('recoverImport').hidden=!list.some(g=>repairTarget(g)||!currentIds.has(String(g.id))&&!currentSigns.has(signature(g)));
 el('recoverImport').textContent=list.some(g=>repairTarget(g))?'Restore selected missing plays / games':'Add selected games to Varsity';
 el('recoverImport').disabled=!canImport();
 if(!canImport())report('Open your Box Score operator link to import or reclassify games. Coach links can view but cannot change the saved season.',true);
 if(!list.length&&!lastMessage)report('No saved plays found on this device yet. If game one was tracked in another live session, use the older private link above.');
}
function findLocal(){
 candidates=deduped(localCandidates());
 archiveGames(candidates);
 scanVersion++;lastMessage='';
 renderFound();
 if(candidates.length)report('Found '+candidates.length+' stored game'+(candidates.length===1?'':'s')+'. Select the game with missing plays and use the restore button.');
}
el('recoverScan').onclick=findLocal;
el('recoverFetch').onclick=async()=>{
 const box=el('recoverOldLink');
 const supplied=box.value.trim();
 box.value='';
 let u;
 try{u=new URL(supplied,location.href);}
 catch{report('That link is not a valid URL.',true);return;}
 if(u.origin!==location.origin){report('Use an original Courtside link from this website.',true);return;}
 const id=u.searchParams.get('room'),key=u.searchParams.get('key');
 if(!/^[a-f0-9]{16}$/.test(id||'')||!key){report('The old link needs a room and key. Copy the original private invitation, not the plain homepage.',true);return;}
 const button=el('recoverFetch');button.disabled=true;button.textContent='Checking…';
 try{
  const response=await fetch('/api/rooms/'+id+'/state',{
   headers:{Authorization:'Bearer '+key},cache:'no-store'
  });
  if(!response.ok)throw Error('Could not open that old session ('+response.status+'). Check the private link.');
  const state=await response.json();
  const games=fromSnapshot(state.box,'Older shared game session').map(g=>mergeHistoricalEvents(g,state));
  if(!games.length){report('That older session contains no tracked games. Try the link you used for the first game.',true);return;}
  candidates=deduped([...localCandidates(),...games]);
  archiveGames(candidates);
  renderFound();
  report('Found '+games.length+' game'+(games.length===1?'':'s')+' in that older session. Select the first game and import it to Varsity.');
 }catch(error){report(error.message||'Could not read old shared session.',true);}
 finally{button.disabled=false;button.textContent='Find games';}
};
el('recoverFile').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  const data=JSON.parse(await file.text());
  const box=data.box||data;
  const games=fromSnapshot(box,'Backup file').map(g=>mergeHistoricalEvents(g,data));
  if(!games.length)throw Error('This backup has no tracked games.');
  candidates=deduped([...localCandidates(),...games]);
  archiveGames(candidates);
  renderFound();
  report('Found '+games.length+' saved game'+(games.length===1?'':'s')+' in that backup.');
 }catch(error){report('Could not read backup: '+error.message,true);}
 finally{e.target.value='';}
};
el('recoverCandidates').addEventListener('change',()=>{});
el('recoverImport').onclick=()=>{
 if(!canImport()){report('Only the Box Score operator can import games to the shared season.',true);return;}
 const list=deduped(candidates);
 const selected=[...el('recoverCandidates').querySelectorAll('input[data-recover]:checked')]
   .map(input=>list[Number(input.dataset.recover)]).filter(Boolean);
 if(!selected.length){report('Select at least one game first.',true);return;}
 const repairs=selected.filter(g=>repairTarget(g));
 const description=repairs.map(g=>g.opponent+': '+ownerPlays(g).length+' original box-score plays; archived score '+(g.score?.our??'?')+'–'+(g.score?.opp??'?')).join('\n');
 if(!confirm('Restore selected games or missing plays? Existing plays will not be deleted or duplicated.'+(description?'\n\n'+description:'')))return;
 const existingIds=new Set(season.map(g=>String(g.id))),existingSignatures=new Set(season.map(signature));
 let added=0,repaired=0;
 archiveGames(localCandidates());
 for(const source of selected){
  const g=copy(source);
  const target=repairTarget(g);if(target){repaired+=repairGame(g,target);continue;}
  if(existingIds.has(String(g.id))||existingSignatures.has(signature(g)))continue;
  delete g._recoverSource;
  g.originalRosterName=g.rosterName||'';
  g.rosterName='Heritage Hall Varsity';
  if(!g.id)g.id='recovered-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
  if(!g.roster||!g.roster.length)g.roster=copy(rosterProfiles['Heritage Hall']||roster);
  if(!g.boxOverrides)g.boxOverrides={};
  season.push(g);existingIds.add(String(g.id));existingSignatures.add(signature(g));added++;
 }
 if(!added&&!repaired){report('These games are already in the current season. Nothing was duplicated.');renderFound();return;}
 persist();render();
 report('Restored '+added+' missing game(s) and '+repaired+' original box-score plays. Existing partner entries were preserved.');
 candidates=deduped([...candidates,...localCandidates()]);
 renderFound();
};
window.CourtsideRecoveryArchive=()=>archiveGames(localCandidates());
// Save any previous browser-local game before a different live session hydrates
// and replaces the local view. This archive is only stored in this browser.
archiveGames(deduped(localCandidates()));
// Show recovery availability unobtrusively if Varsity season is currently empty.
const priorRender=renderSeasonCenter;
renderSeasonCenter=function(){
 priorRender();
 counts();
 panel.classList.toggle('is-empty',visibleGames().length===0);
};
// This can be opened even before server sync; always update counts on each render.
counts();
})();
