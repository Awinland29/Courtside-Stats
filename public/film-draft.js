// Private film tags are an independent draft. Never call the live stat logger,
// change the active game or merge these rows into a season snapshot.
const types={
 m:'2pt make',x:'2pt miss',g:'3pt make',z:'3pt miss',p:'FT make',l:'FT miss',
 a:'Offensive rebound',r:'Defensive rebound',s:'Steal',b:'Block',t:'Turnover',
 f:'Foul',d:'Deflection',i:'Inbound',c:'Baseline inbound',y:'Sideline inbound',
 o:'Out of bounds',j:'Jump ball',v:'Won tip',
 w:'Timeout',u:'Substitution',e:'End of game',_:'Exclude'
};
const points=row=>({m:2,g:3,p:1}[row.k]||0);
const columns=['Player','PTS','FGM','FGA','3PM','3PA','FTM','FTA','ORB','DRB','REB','AST','STL','BLK','TO','PF','DEF'];
const total=(a,b)=>a.map((n,i)=>n+b[i]);
const scoreText=pair=>pair.join('–');
const madeFG=r=>r.k==='g'||r.k==='m';
const validAssist=r=>madeFG(r)&&r.a!==r.n?r.a:'';
const changed=r=>r.k!==r.type||r.n!==r.number||r.a!==r.assist;
const periods={
 full:['Q1','Q2','Q3','Q4'],'1H':['Q1','Q2'],'2H':['Q3','Q4'],
 Q1:['Q1'],Q2:['Q2'],Q3:['Q3'],Q4:['Q4']
};
const scoreFor=(game,period)=>periods[period].map(q=>game[q]).reduce(total);

export function readTags(game){
 return game.tags.map(([id,q,time,side,number,type,note=''])=>({
  id,q,time,side,number,type,note,n:number,k:type,done:false,
  assist:game.assists[id]||'',a:game.assists[id]||''
 }));
}
function line(rows,name,assists){
 const count=codes=>rows.filter(r=>codes.includes(r.k)).length;
 return [name,rows.reduce((sum,r)=>sum+points(r),0),count('mg'),count('mgxz'),
  count('g'),count('gz'),count('p'),count('pl'),count('a'),count('r'),
  count('ar'),assists,count('s'),count('b'),count('t'),count('f'),count('d')];
}
export function boxScore(game,rows){
 const home=rows.filter(r=>r.side==='HH');
 const away=rows.filter(r=>r.side===game.opponent);
 const passers=home.map(validAssist).filter(Boolean);
 return [
  ...Object.entries(game.names).map(([n,name])=>line(home.filter(r=>r.n===n),'#'+n+' '+name,passers.filter(p=>p===n).length)),
  line(home,'HH',passers.length),line(away,game.opponent,away.filter(validAssist).length)
 ];
}
const filters={
 flagged:r=>r.note&&!r.done,all:()=>true,scoring:r=>points(r)>0,assisted:validAssist,
 rebounds:r=>r.k==='r'||r.k==='a',turnovers:r=>r.k==='t',edited:changed,reviewed:r=>r.done
};
function options(mapping,value){
 return Object.entries(mapping).map(([key,label])=>
  '<option value="'+esc(key)+'"'+(value===key?' selected':'')+'>'+esc(label)+'</option>').join('');
}
function jerseyOptions(game,rows){
 const home={'':'Team'},away={'':'Team'};
 for(const [n,name] of Object.entries(game.names))home[n]='#'+n+' '+name;
 for(const row of rows)if(row.side===game.opponent&&row.number)away[row.number]='#'+row.number;
 return {HH:home,[game.opponent]:away};
}
function restore(rows,jerseys,key){
 const edits=JSON.parse(localStorage.getItem(key)||'{}');
 for(const r of rows){
  const edit=edits[r.id];
  if(!edit||!Object.hasOwn(types,edit.k)||!Object.hasOwn(jerseys[r.side]||{'':''},edit.n))continue;
  r.n=edit.n;r.k=edit.k;r.done=edit.done===true;
  // The first release grouped baseline and sideline inbounds together.
  if(edit.a==null&&r.k==='i'&&['c','y'].includes(r.type))r.k=r.type;
  if(edit.a!=null&&Object.hasOwn(jerseys[r.side]||{},edit.a))r.a=edit.a;
  r.a=validAssist(r);
 }
}
function setupVideo(root){
 const video=root.querySelector('video'),input=root.querySelector('input[type=file]');
 const status=root.querySelector('#draftVideoStatus'),close=root.querySelector('#draftClose');
 let pending='',url='';
 function detach(){
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(url);
  url='';input.value='';close.hidden=video.hidden=true;
  status.textContent='';
 }
 function seek(time){
  pending=time;
  if(!url){input.click();return;}
  if(video.readyState<1)return;
  const seconds=time.split(':').reduce((a,v)=>60*a+Number(v),0);
  pending='';
  if(seconds>video.duration){
   status.textContent='That timestamp is past the end of this file. Choose the full game recording.';
   return;
  }
  video.currentTime=Math.max(0,seconds-5);
  status.textContent='Reviewing '+time+' · 5 seconds of lead-in';
  video.scrollIntoView({block:'nearest'});
  video.play().catch(()=>{status.textContent='Press play to review '+time+'.';});
 }
 root.querySelector('#draftLoad').onclick=()=>{pending='';input.click();};
 input.onchange=()=>{
  const file=input.files[0];
  if(!file)return;
  detach();
  url=URL.createObjectURL(file);
  video.hidden=close.hidden=false;
  video.src=url;
  status.textContent='Select a film time to replay a tag.';
 };
 video.onloadedmetadata=()=>{if(pending)seek(pending);};
 video.onerror=()=>{
  if(!url)return;
  detach();status.textContent='This video could not play. Try a browser-compatible MP4.';
 };
 close.onclick=detach;
 return seek;
}

function showGame(root,game,scope){
 const rows=readTags(game),jerseys=jerseyOptions(game,rows);
 const key='hhFilmDraft:'+scope+':'+game.id;
 const final=scoreFor(game,'full');
 const $=id=>root.querySelector('#'+id);
 const opponent=esc(game.opponent);
 root.innerHTML=`
  <div class="fd-head">
   <div><div class="section-kicker">FILM REVIEW &nbsp; / &nbsp; FULL GAME</div>
    <h1>Heritage Hall ${final[0]} <span>–</span> ${final[1]} ${opponent}</h1>
    <p>Final &nbsp; · &nbsp; ${periods.full.map(q=>q+' '+scoreText(game[q])).join(' &nbsp; · &nbsp; ')} &nbsp; · &nbsp; Halftime ${scoreText(scoreFor(game,'1H'))}</p>
   </div>
   <div class="fd-tools">
    <a id="draftHudl" target="_blank" rel="noopener noreferrer">Open Hudl ↗</a>
    <input type="file" accept="video/*" hidden><button type="button" id="draftLoad">Load video</button>
    <button type="button" class="secondary" id="draftClose" hidden>Close video</button>
   </div>
  </div>
  <div class="card">
   <div class="fd-bar">
    <h2>Hudl player stats · unverified</h2>
    <select id="draftPeriod" aria-label="Period for box score and play log">
     <option value="full">Full game</option><option value="1H">First half</option><option value="2H">Second half</option>
     <option>Q1</option><option>Q2</option><option>Q3</option><option>Q4</option>
    </select>
    <strong id="draftMatch" role="status"></strong>
    <button type="button" class="secondary fd-export" id="draftBoxCSV">Export box CSV</button>
   </div>
   <div class="tablewrap"><table aria-label="Film draft box score">
    <thead><tr>${['Player','PTS','FG','3PT','FT',...columns.slice(8)].map(c=>'<th>'+c+'</th>').join('')}</tr></thead>
    <tbody id="draftStats"></tbody></table>
   </div>
   <p class="fd-help">Draft from ${rows.length} Hudl tags. Player credits need review. Assists are attached to made shots. Rebounds include team boards. DEF counts deflections. Coach stats remain unverified.</p>
  </div>
  <div class="card">
   <div class="fd-bar">
    <h2>Play log</h2>
    <select id="draftType" aria-label="Filter film plays">
     <option value="all">All plays</option><option value="flagged">Flagged</option>
     <option value="scoring">Scoring</option><option value="assisted">Assisted baskets</option><option value="rebounds">Rebounds</option>
     <option value="turnovers">Turnovers</option><option value="edited">Edited</option><option value="reviewed">Reviewed</option>
    </select>
    <select id="draftSide" aria-label="Filter film team"><option value="">Both teams</option>
     <option>HH</option><option>${opponent}</option></select>
    <span id="draftCount" role="status"></span>
    <button type="button" id="draftFlags" class="secondary"></button>
    <button type="button" id="draftLogCSV" class="secondary fd-export">Export full log</button>
   </div>
   <p class="fd-sub"><span id="draftSaved" role="status"></span> Live and season totals stay unchanged.</p>
   <div class="fd-film">
    <video controls playsinline hidden></video>
    <div id="draftVideoStatus" role="status"></div>
   </div>
   <div class="fd-log" id="draftRows"></div>
   <p class="fd-help">Times refer to the full Hudl recording. Select a time to replay from five seconds earlier with a local video. Video stays on this device.</p>
  </div>`;
 const hudl=new URL(game.hudl);
 if(hudl.origin==='https://app.hudl.com')$('draftHudl').href=hudl.href;
 else $('draftHudl').hidden=true;
 const seek=setupVideo(root);
 const period=$('draftPeriod'),filter=$('draftType'),team=$('draftSide'),list=$('draftRows');
 const saved=$('draftSaved');
 saved.textContent='Draft edits save in this browser.';
 try{restore(rows,jerseys,key);}catch{saved.textContent='Saved edits could not be read. Export your log before closing.';}
 function save(){
  try{
   const changes=rows.filter(r=>changed(r)||r.done).map(({id,n,k,a,done})=>[id,{n,k,a,done}]);
   localStorage.setItem(key,JSON.stringify(Object.fromEntries(changes)));
   saved.textContent='Draft saved in this browser.';
  }catch{saved.textContent='Edits are in memory only. Export your log before closing.';}
 }
 let box;
 function renderBox(selected){
  box=boxScore(game,selected);
  const actual=box.slice(-2).map(r=>r[1]);
  const expected=scoreFor(game,period.value);
  const ok=scoreText(actual)===scoreText(expected);
  const match=$('draftMatch');
  match.classList.toggle('fd-warn',!ok);
  match.textContent=scoreText(actual)+(ok?' · Matches scoreboard':' · Expected '+scoreText(expected));
  $('draftStats').innerHTML=box.map(([name,pts,m,a,g,z,p,l,...rest],i)=>{
   const cells=[name,pts,m+'/'+a,g+'/'+z,p+'/'+l,...rest];
   return '<tr class="'+(i>=box.length-2?'fd-team':'')+'">'+cells.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>';
  }).join('');
 }
 function play(r){
  const title=r.time+' '+r.side+' tag '+r.id;
  const before=changed(r)?'<button type="button" data-action="undo">Undo edit</button>':'';
  const credit=jerseys[r.side];
  const passers=credit&&madeFG(r)?{...credit,'':'No assist'}:null;
  if(passers&&r.n)delete passers[r.n];
  const assist=passers?`<label class="fd-pass">AST <select data-field="a" aria-label="Assist on ${esc(title)}">${options(passers,r.a)}</select></label>`:'';
  return `<div class="fd-item" data-tag="${r.id}">
   <button type="button" data-action="seek" title="Replay from local video">${esc(r.time)}</button>
   <span class="fd-side">${r.q} · ${esc(r.side)}</span>
   ${credit?`<select data-field="n" aria-label="Player for ${esc(title)}">${options(credit,r.n)}</select>
    <select data-field="k" aria-label="Event for ${esc(title)}">${options(types,r.k)}</select>`:'<span>End of game</span><span></span>'}
   <div class="fd-note">${assist}${esc(r.note)}${before}</div>
   <button type="button" data-action="done" aria-pressed="${r.done}" aria-label="${r.done?'Reopen':'Mark reviewed'} ${esc(title)}">${r.done?'Reopen':'Reviewed'}</button>
  </div>`;
 }
 function render(updated){
  const selected=rows.filter(r=>periods[period.value].includes(r.q));
  renderBox(selected);
  const subset=selected.filter(r=>!team.value||team.value===r.side);
  const flagged=subset.filter(filters.flagged).length;
  $('draftFlags').textContent=filter.value==='flagged'?'Show all':flagged+' flagged';
  $('draftFlags').hidden=!flagged&&filter.value!=='flagged';
  const shown=subset.filter(filters[filter.value]);
  $('draftCount').textContent=shown.length+' of '+selected.length+' tags';
  // Keep the rest of the full-game log and its scroll position intact on edits.
  if(updated&&shown.length){
   const item=list.querySelector('[data-tag="'+updated.id+'"]');
   if(item){
    if(shown.includes(updated))item.outerHTML=play(updated);
    else item.remove();
    return;
   }
  }
  list.innerHTML=shown.map(play).join('')||'<p class="film-empty">No plays match. Choose All plays or change the filters.</p>';
 }
 for(const select of [period,filter,team])select.onchange=()=>{render();list.scrollTop=0;};
 $('draftFlags').onclick=()=>{filter.value=filter.value==='flagged'?'all':'flagged';filter.onchange();};
 function rowFor(target){
  const id=target.closest('[data-tag]')?.dataset.tag;
  return rows.find(r=>String(r.id)===id);
 }
 list.onchange=({target})=>{
  const r=rowFor(target),field=target.dataset.field;
  if(!r||!['k','n','a'].includes(field))return;
  r[field]=target.value;r.a=validAssist(r);r.done=false;
  save();render(r);
  list.querySelector('[data-tag="'+r.id+'"] [data-field="'+field+'"]')?.focus({preventScroll:true});
 };
 list.onclick=({target})=>{
  const r=rowFor(target),action=target.dataset.action;
  if(!r||!action)return;
  if(action==='seek'){seek(r.time);return;}
  if(action==='undo'){r.n=r.number;r.k=r.type;r.a=r.assist;r.done=false;}
  if(action==='done')r.done=!r.done;
  save();render(r);
 };
 $('draftBoxCSV').onclick=()=>download(game.opponent+'-'+period.value+'-box.csv',csv([columns,...box]));
 $('draftLogCSV').onclick=()=>download(game.opponent+'-full-log.csv',csv([
  ['ID','Period','Film time','Team','Number','Event','Original number','Original event','Review','Reviewed','Assist #','Original assist #'],
  ...rows.map(r=>[r.id,r.q,r.time,r.side,r.n,types[r.k],r.number,types[r.type],r.note,r.done?'Yes':'No',validAssist(r),r.assist])
 ]));
 render();
}

// Only encrypted tags are shipped with the public app. A private link carries
// the opening key after #, so it never enters HTTP requests or access logs.
async function readDraft(token){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Invalid link');
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const raw=bytes(token.replaceAll('-','+').replaceAll('_','/'));
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const response=await fetch(new URL('./film-draft.dat',import.meta.url));
 if(!response.ok)throw Error('Could not fetch draft');
 const data=bytes(await response.text());
 const packed=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));
 const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).json();
}

export async function mountDraft(root,collab){
 if(collab?.role()==='coach')return false;
 const keyName='hhPrivateFilmLink:v1';
 const fromLink=location.hash.startsWith('#film=')?location.hash.slice(6):'';
 let token=fromLink;
 if(!token)try{token=localStorage.getItem(keyName);}catch{}
 if(!token){
  root.innerHTML=`<div class="card"><div class="section-kicker">FILM</div>
   <h1>Open a private review</h1>
   <p>Open your private Film link once in this browser. The draft will then appear here each time you select Film.</p>
   ${collab?.role()==='box'?'<p>Choose Logged games above to review live plays.</p>':'<p>Use your Box Score link to review logged games.</p>'}</div>`;
  return false;
 }
 const game=await readDraft(token);
 if(collab?.role()==='coach')return false;
 showGame(root,game,'local');
 if(fromLink){
  try{
   localStorage.setItem(keyName,fromLink);
   history.replaceState(history.state,'',location.pathname+location.search+'#film');
  }catch{}
 }
 return true;
}
