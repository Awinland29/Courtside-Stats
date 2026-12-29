// Film Room is optional. The model and workspace load only on the first visit.
(function(){
'use strict';
const api=window.CourtsideCollabReview;
const nav=document.querySelector('nav');
const btn=document.createElement('button');
btn.type='button';btn.id='filmReviewNav';btn.dataset.view='filmReview';
btn.textContent='◫ Film';btn.setAttribute('aria-label','Film');
nav.insertBefore(btn,nav.querySelector('[data-view="coach"]'));
const view=document.createElement('section');
view.id='filmReview';view.className='view';
view.innerHTML=`
 <div class="film-top"><h1>Film Room</h1>
 <label>Game<select aria-label="Film game"></select></label></div>
 <p class="film-notice" role="status" hidden></p>
 <div class="film-holder"></div>`;
document.querySelector('main').append(view);
const selector=view.querySelector('select'),notice=view.querySelector('p');
const root=view.querySelector('.film-holder').attachShadow({mode:'open'});
let app, games=[], scope, ticket=0, selected='';
const active=()=>view.classList.contains('active');
function status(text=''){notice.textContent=text;notice.hidden=!text;}
function choose(id){
 const game=games.find(g=>g.id===id);
 selected=game?.id||'';
 selector.value=selected;
 const owner=scope;
 app.setGame(game,owner,async()=>{
  if(!owner||api.filmScope()!==owner)throw Error('Game session changed.');
  const data=await api.readFilm(game.id);
  if(owner!==api.filmScope())throw Error('Game session changed.');
  return data;
 });
}
selector.onchange=()=>choose(selector.value);
async function open(id){
 if(api.role()==='coach')return;
 nav.querySelectorAll('button').forEach(el=>el.classList.toggle('active',el===btn));
 document.querySelectorAll('main .view').forEach(el=>el.classList.toggle('active',el===view));
 window.scrollTo(0,0);
 const request=++ticket, owner=api.filmScope();
 selector.disabled=true;
 if(!app)status('Opening Film Room…');
 try{
  const mod=await import('./film-room.mjs');
  if(request!==ticket||!active())return;
  app??=mod.mount(root);
  if(scope!==owner){scope=owner;selected='';app.setGame(null,owner);}
  status();
  let list;
  try{
   list=owner?(await api.filmGames()).games:season.map(g=>({
    id:g.id,date:g.date,opponent:g.opponent,numbers:(g.roster||[]).map(p=>String(p[1]))
   }));
  }catch{
   if(ticket!==request)return;
   list=games;status('Saved games are unavailable. You can still review a local file.');
  }
  if(ticket!==request||owner!==api.filmScope()||!active())return;
  games=list.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  selector.replaceChildren(new Option('Local film only',''),...games.map(g=>
   new Option([g.date,g.opponent||'Opponent'].filter(Boolean).join(' · '),g.id)));
  selector.disabled=false;
  choose(id??selected);
 }catch{if(request===ticket)status('Film Room could not load. Reopen Film to try again.');}
}
function sync(){
 btn.hidden=api.role()==='coach';
 if(btn.hidden||scope!==api.filmScope()){
  ticket++;scope=api.filmScope();games=[];selected='';
  selector.replaceChildren();app?.setGame(null,scope);
  if(btn.hidden)view.classList.remove('active');
  else if(active())open();
 }
 if(btn.hidden)return;
 for(const card of document.querySelectorAll('#gameLibrary .game-card')){
  const open=card.querySelector('[data-open-game]'),footer=card.querySelector('.game-card-footer');
  if(!open||!footer||footer.querySelector('[data-review-game]'))continue;
  const shortcut=document.createElement('button');shortcut.type='button';
  shortcut.className='secondary film-review-shortcut';shortcut.textContent='Film';
  shortcut.dataset.reviewGame=open.dataset.openGame;footer.append(shortcut);
 }
}
new MutationObserver(()=>{if(!active())app?.pause();}).observe(view,{attributes:true,attributeFilter:['class']});
btn.onclick=()=>open();
document.getElementById('season').addEventListener('click',ev=>{
 const shortcut=ev.target.closest('[data-review-game]');
 if(!shortcut)return;
 ev.preventDefault();ev.stopImmediatePropagation();open(shortcut.dataset.reviewGame);
},true);
const logBtn=document.createElement('button');
logBtn.type='button';logBtn.className='secondary film-review-shortcut';logBtn.textContent='Film';
logBtn.onclick=()=>open(activeGameId);
document.querySelector('#playlog .tap-log-toolbar')?.append(logBtn);
window.CourtsideFilmReview={show:open,refresh:sync};
const route=()=>{
 if(/^#(?:film|film-review)=/.test(location.hash))history.replaceState(history.state,'',location.pathname+location.search+'#film-review');
 if(['#film','#film-review'].includes(location.hash))open();
};
window.addEventListener('hashchange',route);
sync();route();
})();
