// One entry point for Hudl links and independent, game-specific reports.
// This page never reads the live play log, local scan data or legacy drafts.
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
 <div class="fr-heading"><h1>Film review</h1><button type="button" id="fr-connect" hidden>Connect reviewer</button></div>
 <div class="card fr-card">
  <form id="fr-attach">
   <label>Game<select id="fr-game" disabled><option>Select a saved game</option></select></label>
   <label>Hudl film link<input id="fr-url" type="url" maxlength="1000" placeholder="Paste the Hudl link here" autocomplete="off" spellcheck="false" required disabled></label>
   <button id="fr-save" type="submit" disabled>Attach film</button>
  </form>
  <div class="fr-meta">
   <span id="fr-message" role="status"></span>
   <a id="fr-open" target="_blank" rel="noopener noreferrer" hidden>Open Hudl ↗</a>
   <button id="fr-refresh" class="fr-link" type="button" hidden>Refresh</button>
  </div>
  <form id="fr-pair" hidden>
   <label>Reviewer code<input id="fr-code" autocomplete="off" placeholder="Paste your code from ChatGPT" spellcheck="false" required maxlength="24"></label>
   <button type="submit" id="fr-confirm">Connect</button>
   <button type="button" class="fr-link" id="fr-cancel">Cancel</button>
   <small>Connect only your own review browser. It can read queued links and save film reports for 90 days.</small>
  </form>
  <div id="fr-error" role="alert" hidden></div>
 </div>
 <div id="fr-report" class="card" hidden></div>
 <details id="fr-settings" hidden><summary>Review settings</summary>
  <p>The reviewer can open queued Hudl links and save reports in Film. Live and season stats stay separate.</p>
  <button type="button" id="fr-disconnect" class="secondary">Disconnect reviewer</button>
 </details>`;
document.querySelector('main').append(view);
const $=id=>view.querySelector('#fr-'+id);
const selector=$('game'),input=$('url'),submit=$('save'),report=$('report');
let current=null,scope=null,loading=0,saving=false,shown=0;
const active=()=>view.classList.contains('active');
function message(text){$('message').textContent=text;}
function error(text=''){$('error').textContent=text;$('error').hidden=!text;}
function hudl(text){
 try{
  const u=new URL(text);
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/(^|\.)hudl\.com$/i.test(u.hostname);
 }catch{return false;}
}
function action(){
 const link=input.value.trim(),existing=current?.url||'',job=current?.reviewJob;
 const changed=link!==existing;
 const request=!changed&&existing&&(!job||job.status==='blocked');
 const open=!changed&&existing&&!request;
 submit.textContent=saving?'Saving…':!existing?'Attach film':changed?'Replace link':open?'Open Hudl ↗':job?'Retry review':'Request review';
 $('open').hidden=!hudl(existing)||!!open;
 if(hudl(existing))$('open').href=existing;else $('open').removeAttribute('href');
 selector.disabled=saving||!current;
 input.disabled=saving||!current;
 submit.disabled=saving||!current||!link;
 for(const key of ['connect','disconnect','confirm','refresh'])$(key).disabled=saving;
}
function status(){
 const g=current,j=g?.reviewJob;
 $('connect').hidden=!g||!!g.reviewConnected;
 $('settings').hidden=!g?.reviewConnected;
 if(!g||g.reviewConnected)$('pair').hidden=true;
 $('refresh').hidden=!g||!j||j.status==='ready';
 if(!g)return;
 const state={queued:'Queued for review',partial:'Review in progress',blocked:'Review needs attention',ready:'Film report ready'};
 let text=j?state[j.status]:g.url?'Film attached':'';
 if(!g.reviewConnected&&j?.status!=='ready'){
  text=[text,'Connect reviewer to start automatic reviews.'].filter(Boolean).join(' · ');
 }else if(!j&&!g.url)text='New links are checked hourly. Results appear here.';
 else if(j?.status==='queued')text+=' · Checked hourly';
 message(text);
}
function clear(){
 current=null;shown++;
 selector.replaceChildren(new Option('Select a saved game',''));input.value='';
 report.hidden=true;report.replaceChildren();$('pair').hidden=true;$('code').value='';
 $('settings').open=false;status();action();error();
}
let games=[];
function choose(g){
 current=g;selector.value=g.id;input.value=g.url||'';
 error();status();action();renderReport(g);
}
async function refresh(id,quiet=false){
 if(saving||!active())return;
 const ticket=++loading,room=api?.filmScope();
 if(!room){
  clear();message('Open your private box-score link to attach film to saved games.');return;
 }
 if(scope!==room){scope=room;games=[];clear();}
 if(!current)message('Loading saved games…');
 try{
  const data=await api.filmGames();
  if(ticket!==loading||room!==api.filmScope()||!active())return;
  games=data.games.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  if(!games.length){clear();message('Save a game in Games & Season first.');$('refresh').hidden=false;return;}
  const selected=games.find(g=>g.id===(id||current?.id))||games.find(g=>g.id===activeGameId)||games[0];
  selector.replaceChildren(...games.map(g=>new Option([g.date,g.opponent||'Opponent'].filter(Boolean).join(' · '),g.id)));
  selector.value=selected.id;
  if(quiet&&current?.id===selected.id){
   const changed=current.url!==selected.url;
   const edited=input.value.trim()!==(current.url||'');
   const updated=current.reviewJob?.id!==selected.reviewJob?.id||current.reviewJob?.revision!==selected.reviewJob?.revision;
   current=selected;
   if(changed&&!edited)input.value=selected.url||'';
   status();action();if(updated||changed)renderReport(selected);
  }else choose(selected);
 }catch(e){
  if(ticket!==loading)return;
  if(!current)message('Could not load saved games.');
  $('refresh').hidden=false;error(e.message||'Please try again.');
 }
}
async function save(body){
 if(!current||saving||scope!==api.filmScope())return;
 const id=current.id;
 ++loading;saving=true;action();error();
 try{
  await api.save({...body,gameId:id});
  $('pair').hidden=true;$('code').value='';
  saving=false;
  if(body.action==='hudl')message('Film saved. Checking review status…');
  await refresh(id,body.action==='pairFilm');
 }catch(e){error(e.message||'Could not save. Try again.');}
 finally{saving=false;action();}
}
selector.onchange=()=>{
 const selected=games.find(g=>g.id===selector.value);
 if(selected){++loading;choose(selected);}
};
input.oninput=()=>{error();action();};
$('attach').onsubmit=ev=>{
 ev.preventDefault();
 if(!current||saving)return;
 const url=input.value.trim(),same=url===current.url,job=current.reviewJob;
 if(!hudl(url)){error('Paste an HTTPS link from Hudl.');input.focus();return;}
 if(same&&job&&job.status!=='blocked'){window.open(url,'_blank','noopener,noreferrer');return;}
 if(!same&&current.url&&!confirm('Replace this game’s Hudl link? This resets its film review. Live and season stats will stay the same.'))return;
 save({action:'hudl',url,retry:!!(same&&job?.status==='blocked')});
};
$('connect').onclick=()=>{$('pair').hidden=false;$('code').focus();};
$('cancel').onclick=()=>{$('pair').hidden=true;$('code').value='';error();};
$('pair').onsubmit=ev=>{
 ev.preventDefault();
 const code=$('code').value.replace(/[\s-]/g,'');
 if(!/^[a-f0-9]{16}$/i.test(code))return error('Enter the 16 characters from your ChatGPT reviewer code.');
 save({action:'pairFilm',code});
};
$('disconnect').onclick=()=>{
 if(confirm('Disconnect this team’s review browser? Saved film reports will stay here.'))save({action:'pairFilm',code:''});
};
$('refresh').onclick=()=>{error();refresh(null,true);};
setInterval(()=>{
 if(active()&&!document.hidden&&['queued','partial'].includes(current?.reviewJob?.status))refresh(null,true);
},60000).unref?.();

async function renderReport(g){
 const ticket=++shown,j=g.reviewJob;
 report.hidden=true;report.replaceChildren();
 if(!j?.rows?.length&&!j?.note)return;
 if(j.note){
  const note=document.createElement('p');note.textContent=j.note;report.append(note);report.hidden=false;
 }
 if(!j.rows.length)return;
 try{
  const [{compute,stamp,kinds,period},{columns,values}]=await Promise.all([import('./film-stats.mjs'),import('./film-report.mjs')]);
  if(ticket!==shown)return;
  const roster=new Map();
  for(const [name,num,pos] of g.roster||[])roster.set(String(num),roster.has(String(num))?null:{name,pos});
  const who=n=>n?'#'+n+' '+(roster.get(n)?.name||''):'Team';
  const positions=Object.fromEntries([...roster].map(([n,p])=>[n,p?.pos]));
  const r=compute(j.rows,positions);
  const summary=document.createElement('div');summary.className='fr-heading';
  const title=document.createElement('h2');
  title.textContent='Heritage Hall '+r.us.pts+' · '+g.opponent+' '+r.opp.pts;
  const exportBtn=document.createElement('button');exportBtn.className='secondary';exportBtn.textContent='Export CSV';
  summary.append(title,exportBtn);report.prepend(summary);
  const description=document.createElement('p');
  description.textContent=(j.status==='ready'?'Film estimates':'Partial results')+' · '+j.rows.length+' plays'+(r.unassigned?' · '+r.unassigned+' unassigned':'');
  summary.after(description);
  const box=[['Player',...columns.box],...r.players.map(p=>[who(p.id),...values(p,r.us,'box')]),
   ['Heritage Hall',...values(r.us,r.us,'box')],[g.opponent,...values(r.opp,r.opp,'box')]];
  const coach=[['Team','Charges taken','Floor touches','Kills'],['Heritage Hall',r.us.charge,r.us.floor,r.us.kill],[g.opponent,r.opp.charge,r.opp.floor,r.opp.kill]];
  const advanced=[['Player',...columns.advanced],...r.players.map(p=>[who(p.id),...values(p,r.us,'advanced')])];
  const minutes=[['Player','MIN','+/−','Off MIN','Off +/−','On/off Δ/32','PTS/32','USG%','BPM*','Sub in','Sub out'],
   ...r.players.map(p=>[who(p.id),stamp(p.sec),p.pm,stamp(p.off),p.offPm,p.delta?.toFixed(1),p.per32?.toFixed(1),p.usage?.toFixed(1),p.bpm?.toFixed(1),p.subIn,p.subOut])];
  const rotations=[['Period','In','Out','Five on court','MIN','For','Against','+/−'],...r.stints.map(s=>[period(s.q),stamp(s.start),stamp(s.end),s.ids.map(n=>'#'+n).join('  '),stamp(s.start-s.end),s.us,s.opp,s.us-s.opp])];
  const plays=[['Video','Q','Clock','Team','Play','Player','Assist / In','Notes'],...j.rows.map(e=>[stamp(e.at),e.q,stamp(e.left),e.side==='us'?'HH':g.opponent,kinds[e.kind],e.n,e.a,e.note])];
  function table(rows,parent=report){
   const wrap=document.createElement('div');wrap.className='tablewrap';
   const tab=document.createElement('table'),head=tab.createTHead(),body=tab.createTBody();
   rows.forEach((row,i)=>{
    const tr=(i?body:head).insertRow();
    for(const value of row){
     const cell=document.createElement(i?'td':'th');
     cell.textContent=value??'—';tr.append(cell);
    }
   });
   wrap.append(tab);parent.append(wrap);
  }
  function detail(label){
   const details=document.createElement('details'),summary=document.createElement('summary');
   summary.textContent=label;details.append(summary);report.append(details);return details;
  }
  table(box);table(coach);
  const extra=detail('Advanced stats and rotations');table(advanced,extra);
  if(r.finished){table(minutes,extra);table(rotations,extra);}
  else{const p=document.createElement('p');p.textContent='Minutes and on/off need complete lineups and game clocks.';extra.append(p);}
  table(plays,detail('Film play log'));
  exportBtn.onclick=()=>{
   const sections=[box,coach,advanced,...(r.finished?[minutes,rotations]:[]),plays];
   const content=sections.map(rows=>rows.map(row=>row.map(v=>{
    const text=String(v??'');
    return '"'+(typeof v==='string'&&/^[\s]*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
   }).join(',')).join('\r\n')).join('\r\n\r\n');
   download('Film-'+g.date+'.csv',content);
  };
  report.hidden=false;
 }catch{if(ticket===shown)error('Could not display this report. Refresh Film to try again.');}
}
function open(id){
 if(api?.role()==='coach')return;
 document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('active',el===btn));
 document.querySelectorAll('main .view').forEach(el=>el.classList.toggle('active',el===view));
 if(id&&current?.id!==id)clear();
 window.scrollTo(0,0);
 refresh(id);
}
function sync(){
 const owner=api?.role()==='box';
 btn.hidden=api?.role()==='coach';
 document.body.classList.toggle('film-review-ready',owner);
 if(scope&&scope!==api?.filmScope()){++loading;scope=null;games=[];clear();}
 if(btn.hidden)view.classList.remove('active');
 if(active()&&owner&&scope!==api.filmScope())refresh();
 if(!owner)return;
 for(const card of document.querySelectorAll('#gameLibrary .game-card')){
  const open=card.querySelector('[data-open-game]'),footer=card.querySelector('.game-card-footer');
  if(!open||!footer||footer.querySelector('[data-review-game]'))continue;
  const shortcut=document.createElement('button');shortcut.type='button';
  shortcut.className='secondary film-review-shortcut';shortcut.textContent='Film';
  shortcut.dataset.reviewGame=open.dataset.openGame;footer.append(shortcut);
 }
}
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
