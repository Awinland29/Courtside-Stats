/* Courtside totals-first UI & saved varsity roster selector.
   Keep game dates and old period/clock fields in stored data for compatibility;
   neither is needed to log or review game and season totals. */
(function(){
'use strict';
const $v = id => document.getElementById(id);
const VARSITY_NAME='Heritage Hall Varsity';
function sameSchoolSeasonProfile(name){
 return (name==='Heritage Hall'||name===VARSITY_NAME)?'Heritage Hall':name;
}
// Shared with the collaboration screens and saved-game season filtering.
window.sameSchoolSeasonProfile=sameSchoolSeasonProfile;

// Use the saved varsity-only player list for the original game and every future
// Heritage Hall game. Never erase or reassign the play logs or manual corrections.
function normalizeHeritageVarsityGames(){
 const canonical=rosterProfiles[VARSITY_NAME];
 if(!Array.isArray(canonical)||!canonical.length||!canonical.every(p=>Array.isArray(p)&&p[0]))return false;
 let changed=false;
 for(const g of season){
  // Only convert games originally saved under the full-school roster.
  // Once converted, their exact game-night roster is preserved.
  if(!g||g.rosterName!=='Heritage Hall')continue;
  g.rosterName=VARSITY_NAME;
  g.roster=clone(canonical);
  changed=true;
 }
 if(activeRosterName==='Heritage Hall'){
  activeRosterName=VARSITY_NAME;
  roster=clone(canonical);
  changed=true;
 }
 return changed;
}
window.normalizeHeritageVarsityGames=normalizeHeritageVarsityGames;
const previousVarsityPersist=persist;
persist=function(){
 normalizeHeritageVarsityGames();
 return previousVarsityPersist();
};

const oldVisibleGames=visibleGames;
visibleGames=function(){
 if(sameSchoolSeasonProfile(activeRosterName)!=='Heritage Hall')return oldVisibleGames();
 return season.filter(g=>
  sameSchoolSeasonProfile(g.rosterName)==='Heritage Hall'&&
  Array.isArray(g.events)&&(g.events.length||Object.keys(g.boxOverrides||{}).length)
 ).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||0)-(a.updatedAt||0));
};
// Every game tracked under either Heritage Hall roster is a varsity game.
// Keep the original game's roster and player stats untouched; only unify
// season grouping and make the varsity classification clear in the UI.
const originalVarsitySeasonRender=renderSeasonCenter;
renderSeasonCenter=function(){
 originalVarsitySeasonRender();
 if(sameSchoolSeasonProfile(activeRosterName)!=='Heritage Hall')return;
 const heading=$v('seasonTeamName');
 if(heading)heading.textContent='Heritage Hall Varsity';
 document.querySelectorAll('#gameLibrary .game-card-note').forEach(el=>{
  if(!el.querySelector('.varsity-game-label')){
   const label=document.createElement('strong');
   label.className='varsity-game-label';
   label.textContent='VARSITY · ';
   el.prepend(label);
  }
 });
};
// Keep the school name on the scoreboard; the varsity profile is just a
// shorter player picker, not a different team.
const oldResetNewGame=resetNewGame;
resetNewGame=function(){
 // The next game uses the most recent game-night selection, not a roster
 // inherited from an older game the tracker opened for review.
 if(sameSchoolSeasonProfile(activeRosterName)==='Heritage Hall'&&Array.isArray(rosterProfiles[VARSITY_NAME])&&rosterProfiles[VARSITY_NAME].length){
  activeRosterName=VARSITY_NAME;
  roster=clone(rosterProfiles[VARSITY_NAME]);
 }
 oldResetNewGame();
 if(activeRosterName===VARSITY_NAME)$v('ourName').value='Heritage Hall';
};

// When a varsity list exists, hide the old full-school roster as a selectable
// tracking profile (it remains safely saved in the library for reference).
const oldRenderRosterProfiles=renderRosterProfiles;
renderRosterProfiles=function(){
 oldRenderRosterProfiles();
 if(Array.isArray(rosterProfiles[VARSITY_NAME])&&rosterProfiles[VARSITY_NAME].length){
  const select=$v('rosterProfile');
  const full=[...select.options].find(option=>option.value==='Heritage Hall');
  if(full)full.remove();
  select.value=activeRosterName;
 }
};
// Switching between full-school and varsity presets must not split the season.
const previousSwitchRoster=switchRoster;
switchRoster=function(name){
 if(name==='Heritage Hall'&&Array.isArray(rosterProfiles[VARSITY_NAME])&&rosterProfiles[VARSITY_NAME].length)name=VARSITY_NAME;
 if(!rosterProfiles[name]||name===activeRosterName)return;
 if(sameSchoolSeasonProfile(activeRosterName)!=='Heritage Hall'||
    sameSchoolSeasonProfile(name)!=='Heritage Hall')return previousSwitchRoster(name);
 if(!confirm('Switch to "'+name+'"? Your current game will be saved, and Heritage Hall season totals will stay together.'))return;
 persist();
 rosterProfiles[activeRosterName]=clone(roster);
 roster=clone(rosterProfiles[name]);
 activeRosterName=name;
 const latest=season.filter(g=>g.rosterName===name).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
 if(latest)hydrateGame(latest);else resetNewGame();
 setupForm();renderRosterProfiles();render();
 $v('rosterProfileStatus').textContent='Now using '+name+'. Heritage Hall season totals are shared with your original full-roster games.';
};
function mostRecentHeritageGame(){
 const existing=season.filter(g=>sameSchoolSeasonProfile(g.rosterName)==='Heritage Hall'&&Array.isArray(g.events));
 const current=existing.find(g=>g.id===activeGameId);
 if(current&&(current.events.length||Object.keys(current.boxOverrides||{}).length))return current;
 if(sameSchoolSeasonProfile(activeRosterName)==='Heritage Hall'&&(events.length||Object.keys(boxOverrides||{}).length))
  return {events:events,boxOverrides:boxOverrides};
 return existing.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0]||null;
}
function playedNames(){
 const game=mostRecentHeritageGame();
 const selected=new Set();
 if(!game)return selected;
 for(const ev of game.events||[]){
  if(ev.team!=='Our Team')continue;
  if(ev.player&&ev.player!=='Opponent')selected.add(ev.player);
  if(ev.assistPlayer)selected.add(ev.assistPlayer);
 }
 for(const name of Object.keys(game.boxOverrides||{}))selected.add(name);
 return selected;
}
function candidateRows(){
 const map=new Map();
 const latest=mostRecentHeritageGame();
 for(const person of [
   ...(rosterProfiles['Heritage Hall']||initialRoster),
   ...(latest?.roster||[]),
   ...roster,
   ...(rosterProfiles[VARSITY_NAME]||[])
 ]){
  if(person&&person[0]&&!map.has(person[0]))map.set(person[0],person);
 }
 return [...map.values()];
}
const rosterSection=$v('roster');
const btn=document.createElement('button');
btn.id='varsityBuilderButton';btn.type='button';btn.className='secondary';
btn.textContent='★ Set who suits up tonight';
const bar=rosterSection.querySelector('.actions');
if(bar)bar.append(btn);
const chooser=document.createElement('div');
chooser.id='varsityChooser';chooser.className='card';chooser.hidden=true;
chooser.innerHTML=[
 '<h2>Who is suiting up for this game?</h2>',
 '<p class="muted">Check the players dressing tonight. You can change this every game, including when someone returns from injury. Previous games keep their own rosters and statistics.</p>',
 '<div class="varsity-actions"><button type="button" id="varsityPlayed" class="secondary">Select latest-game players</button><button type="button" id="varsityAll" class="secondary">Select everyone</button><button type="button" id="varsityNone" class="secondary">Clear selection</button></div>',
 '<div id="varsityPeople" class="varsity-people"></div>',
 '<p class="muted" id="varsityCounter"></p>',
 '<div class="actions"><button type="button" id="varsitySave">Use these players tonight</button><button type="button" class="secondary" id="varsityClose">Cancel</button></div>'
].join('');
rosterSection.querySelector('.card')?.after(chooser);
function showCount(){
 const n=chooser.querySelectorAll('input[type="checkbox"]:checked').length;
 $v('varsityCounter').textContent=n+' selected · make sure you include any varsity bench players.';
 $v('varsitySave').disabled=!n;
}
function selectPeople(names){
 for(const input of chooser.querySelectorAll('input[type="checkbox"]'))input.checked=names.has(input.value);
 showCount();
}
function showVarsityBuilder(){
 chooser.hidden=false;
 const old=rosterProfiles[VARSITY_NAME];
 const chosen=old?new Set(old.map(r=>r[0])):playedNames();
 const played=playedNames();
 $v('varsityPeople').innerHTML=candidateRows().map(r=>
  '<label class="varsity-person"><input type="checkbox" value="'+esc(r[0])+'"'+(chosen.has(r[0])?' checked':'')+'>'+
  '<span class="varsity-jersey">'+esc(r[1]??'—')+'</span>'+
  '<span><strong>'+esc(r[0])+'</strong><small>'+esc(r[2]||'—')+' · '+esc(r[3]||'—')+
   (played.has(r[0])?' · Played last game':'')+'</small></span></label>'
 ).join('');
 showCount();
 chooser.scrollIntoView({behavior:'smooth',block:'start'});
}
btn.onclick=showVarsityBuilder;
$v('varsityPlayed').onclick=()=>selectPeople(playedNames());
$v('varsityAll').onclick=()=>selectPeople(new Set(candidateRows().map(r=>r[0])));
$v('varsityNone').onclick=()=>selectPeople(new Set());
$v('varsityPeople').addEventListener('change',showCount);
$v('varsityClose').onclick=()=>chooser.hidden=true;
$v('varsitySave').onclick=()=>{
 const selected=new Set([...chooser.querySelectorAll('input[type="checkbox"]:checked')].map(el=>el.value));
 if(!selected.size)return;
 if(activeGameStatus==='Final'&&(events.length||Object.keys(boxOverrides||{}).length)){
  alert('This is a finished game. Click New game before setting tonight’s roster. Older box scores stay unchanged.');
  return;
 }
 if(events.length&&activeGameStatus!=='Final'){
  if(!confirm('This game already has recorded plays. Change the player list for THIS GAME (not a new game)? Choose Cancel and click New game to set the next game’s roster.'))return;
 }
 // Do not silently exclude players with stats from the current game.
 // Historical play entries remain archived even if the display roster changes.
 if(activeRosterName===VARSITY_NAME){
  const required=new Set(events.filter(e=>e.team==='Our Team').flatMap(e=>[e.player,e.assistPlayer]).filter(Boolean));
  for(const player of Object.keys(boxOverrides||{}))required.add(player);
  const excluded=[...required].filter(name=>!selected.has(name));
  if(excluded.length){
   alert('These players have stats in the current game and cannot be removed yet: '+excluded.join(', ')+'. Finish the game first, or leave them selected.');
   return;
  }
 }
 const chosen=candidateRows().filter(r=>selected.has(r[0])).map(r=>clone(r));
 rosterProfiles[VARSITY_NAME]=chosen;
 // The chosen list becomes the default for NEXT game, but never
 // updates roster snapshots already saved with earlier games.
 rosterProfiles[VARSITY_NAME]=clone(chosen);
 if(sameSchoolSeasonProfile(activeRosterName)==='Heritage Hall'){
  activeRosterName=VARSITY_NAME;
  roster=clone(chosen);
 }else persist();
 chooser.hidden=true;
 renderRosterProfiles();
 setupForm();
 render();
 $v('rosterProfileStatus').textContent=
   'Tonight’s roster: '+chosen.length+' players. Older game rosters and stats are unchanged.';
};
// New records use a totals-only display. Old event timestamps stay intact.
document.body.classList.add('totals-only');
// Quick access from Live Game to this same game-night roster picker.
const gameNightButton=document.createElement('button');
gameNightButton.type='button';
gameNightButton.id='gameNightRosterButton';
gameNightButton.className='secondary';
gameNightButton.textContent='Game roster';
gameNightButton.dataset.icon='roster';
$v('gameSaveLive')?.before(gameNightButton);
gameNightButton.addEventListener('click',()=>{
 if(events.length||Object.keys(boxOverrides||{}).length){
  if(!confirm('This game already has recorded stats. Start a NEW game before choosing who suits up tonight? Your previous game remains saved.'))return;
  newGame();
 }
 switchView('roster');
 showVarsityBuilder();
});
// Apply saved varsity profile before initial render. Only roster snapshots
// change; original play-by-play and corrections stay exactly as recorded.
if(normalizeHeritageVarsityGames()){setupForm();render();}
renderSeasonCenter();
})();
