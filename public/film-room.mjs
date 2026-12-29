// Hall Film Room. No network video source, remote model, or live-stat inputs.
import net from './film-digits.mjs';
import {compute,lengthOf,stamp,validate} from './film-stats.mjs';
import {columns,values as metrics} from './film-report.mjs';

export function mount(root){
root.innerHTML=`<style>
*{box-sizing:border-box}
:host{display:block;min-width:0;background:#f1f3f6;color:#12253e;margin:0;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
header{background:#0c203b;color:white;border-bottom:3px solid #e3ad42}
header>div,main{max-width:1510px;margin:auto;padding:16px 3%}
header>div,.row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.grow{flex:1;min-width:0}
.brand{font-weight:800;font-size:19px;letter-spacing:-.5px}
.logo{background:#ebbd64;color:#102341;padding:6px 8px;transform:skew(-8deg);font-weight:1000;letter-spacing:-1px}
.tiny,small,label,summary{font-size:12px;font-weight:600;color:#52637a}
.tiny{text-transform:uppercase;letter-spacing:1.3px}
header .tiny{color:#c5d4e8}
.card{background:white;border:1px solid #dce2ea;border-radius:13px;padding:17px;margin:0 0 13px;box-shadow:0 2px 3px #182e4605}
h1,h2,h3,p{margin:0 0 10px}
h1{font-size:clamp(28px,4vw,48px);letter-spacing:-1.6px;line-height:1.1}
h2{font-size:18px;letter-spacing:-.3px}
h3{font-size:15px}
p{color:#516176}
button,.btn,input,select,textarea{background:white;border:1px solid #cdd6e2;border-radius:7px;padding:8px 10px;color:#152b48;font:inherit;max-width:100%}
button,.btn{font-weight:650;cursor:pointer;font-size:13px}
button:hover,.btn:hover{border-color:#a17520;background:#fff7dd;color:#102341}
button:disabled{opacity:.5;cursor:default}
button.active,.navy{background:#14365c;color:white;border-color:#14365c}
.gold{background:#f4c15a;border-color:#e6ac43;color:#142940}
input[type=file],[hidden]{display:none!important}
label input:not([type=checkbox]),label select{display:block;width:100%;margin:4px 0;font-size:14px;font-weight:500}
textarea{width:100%;display:block;resize:vertical;margin:6px 0;font-size:13px}
input[type=checkbox]{accent-color:#153959;vertical-align:middle}
summary{cursor:pointer;font-size:14px;color:#183b60}
details[open]>summary{margin-bottom:10px}
#intro{max-width:920px;margin:20px auto;padding:5%;border:2px dashed #b1bfd0}
#intro p{font-size:16px;max-width:610px;margin:16px 0 26px}
#intro .btn,#intro button{padding:13px 20px;font-size:15px}
.layout{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(360px,1fr);gap:16px}
#stage{scroll-margin-top:95px;position:relative;background:#071322;border-radius:10px;overflow:hidden}
video{width:100%;display:block}
#box{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#box.aim{pointer-events:auto;cursor:crosshair;touch-action:none}
.bar{margin:10px 0}
.clock{font:600 14px ui-monospace,monospace}
.note{padding:10px 12px;background:#fff3d6;border-radius:7px;color:#704609;margin:9px 0;font-size:13px}
.score{background:#112e50;color:white;padding:12px 14px;border-radius:10px;margin-bottom:12px}
.score b{font-size:28px}
.score small{color:#cbdcf3}
.score .grow{text-align:center}
.score .tiny{color:#f3c262}
progress{width:100%;accent-color:#206d66;height:11px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.list{max-height:325px;overflow:auto}
.entry{padding:9px 2px;border-bottom:1px solid #e6ebf1;font-size:13px;overflow-wrap:anywhere}
.entry button{padding:5px 8px;font-size:12px}
.entry small{display:block;font-weight:400}
.entry.done{opacity:.55}
.good{color:#087459}
#msg{font-size:13px;color:#ffe1a5}
.tabs{display:flex;gap:5px;margin-bottom:12px}
.tabs>*{flex:1}
table{width:100%;border-collapse:collapse;font-size:13px}
td,th{padding:5px;text-align:right;border-bottom:1px solid #e1e5ec}
td:first-child,th:first-child{text-align:left}
#filename{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#readings{font:600 13px ui-monospace,monospace;color:#185853}
#toast{position:fixed;bottom:15px;left:50%;transform:translateX(-50%);background:#102842;color:white;border-radius:10px;padding:12px 20px;max-width:90%;z-index:3}
#stage:fullscreen{display:flex;align-items:center}
#setup .row{margin-top:8px}
@media(max-width:910px){.layout{display:block}
.card{padding:12px}
#intro{margin-top:3vh}
.tiny{font-size:10px}
}


header{border-radius:12px}
main{padding:12px 0}

#intro{max-width:none;background:linear-gradient(110deg,#fff,#f7faff);border:1px solid #ccd8e5;margin:0}

#intro h2{font-size:clamp(24px,3vw,34px);letter-spacing:-1px}

#intro .tiny{color:#886324}

#work section,aside{min-width:0}

#archive-note{white-space:pre-wrap;overflow-wrap:anywhere}

#boxscore{overflow-x:auto}

#boxscore th,#boxscore td{white-space:nowrap}

#boxscore th:first-child,#boxscore td:first-child{position:sticky;left:0;background:white}

#toast{max-width:min(500px,90vw);width:max-content}

@media(max-width:600px){header>div{padding:12px}
.row>label.grow{flex-basis:115px}

.grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.layout .card{padding:10px}

#intro .btn,#intro button{font-size:14px;padding:10px 13px}

#msg{order:3;flex-basis:100%}
}

</style>
<main>
<div id=intro class=card>
 <div class=tiny>Heritage Hall Basketball &nbsp; / &nbsp; Local review</div>
 <h2 style="margin-top:14px" id=match>Choose a game video</h2>
 <p>Open the full, untagged game from your device. Scan for scoreboard changes, replay each flag and confirm the plays you see.</p>
 <div class=row><button class=navy id=browse>Choose game film</button><input id=choose type=file accept="video/*"><button id=demo>Try a 25-second demo</button></div>
 <br><small>Video and progress stay on this device. Reopen the same file to resume. A scan never awards stats.</small>
</div>
<div id=work hidden>
<header><div><strong id=game-name>Film Room</strong><span class=grow></span>
<span id=msg role=status>Local review</span><button class=gold id=change>Change film</button><input id=file type=file accept="video/*"></div></header>
<div class=note id=archive hidden><p id=archive-note></p><button id=continue>Continue previous review</button></div>
<div class="row bar"><strong id=filename class=grow></strong><button id=backup>Save backup</button><label class=btn>Restore backup<input type=file id=restore accept=".json"></label></div>
<div id=demoInfo class=note hidden>Practice only. Click <b>Scan film</b> to find three score changes, then try Replay. Demo scores are synthetic. Open your own film to start a separate project.</div>
<div class=layout><section>
<div id=stage tabindex=0 aria-label="Film playback"><video id=v controls playsinline preload=auto></video><canvas id=box></canvas></div>
<div class="row bar"><button id=toggle class=navy>Play</button><span id=pos class=clock>0:00</span><button data-j=-8>−8s</button><button data-j=-2>−2s</button><button data-j=-0.1>−0.1</button><button data-j=0.1>+0.1</button><button data-j=2>+2s</button><button data-j=8>+8s</button><select id=rate aria-label="Replay speed"><option>0.25</option><option>0.5</option><option selected>1</option><option>1.5</option><option>2</option><option>3</option></select>×<span class=grow></span><button id=pin>Flag moment</button></div>
<details class=card id=setup open><summary>1 &nbsp; Set up the film</summary>
<div class=row><label class=grow>Opponent<input id=opp placeholder="Opponent"></label><label class=grow>Hall uniform<input id=color placeholder="Color / halftime change"></label></div>
<div class=row><label class=grow>Hall jersey numbers<input id=roster placeholder="Space or comma separated"></label><label style="width:28%">DNP<input id=dnp placeholder="If listed"></label></div>
<p>Pause at the tip. Check the matchup and uniforms. Use an uncut file matching the Hudl timeline. Move to your last saved point if resuming.</p>
<div class=row><button id=start>Start scan here</button><button id=finish>End here</button><button id=all>Full film</button><strong id=range></strong></div>
<div class=row><label class=grow>Hudl time at local 0:00, in seconds<input id=offset type=number min=0 step=1 value=0></label><label class=grow>Last saved Hudl second, if any<input id=prior type=number min=0 placeholder="Leave empty for a new review"></label></div>
<small>Set any offset before logging. Use it only for a verified constant trim. For a cut or reordered film, keep notes and avoid exporting plays. A previous save excludes earlier seconds from new exports.</small>
</details>
<div class=card><h2>2 &nbsp; Scan for moments</h2>
<details id=cal open><summary>Optional scoreboard reader</summary><p>For a fixed scoreboard, pause where it's clear. Select a button, then drag a tight rectangle around just the digits in the film. Allow space for both score digits. Include M:SS for the clock. Keep labels and borders out. Check the preview at several times. Skip this if the clock moves with the camera.</p>
<div class=row><button data-area=us>Hall score</button><button data-area=opp>Guest score</button><button data-area=clock>Game clock</button><button id=clear>Clear boxes</button><label><input type=checkbox id=dark>Dark digits</label></div>
<div class="row bar"><button id=test>Read frame</button><span id=readings></span></div></details>
<div class="row bar"><button id=scan class=navy>Scan film</button><button id=pause disabled>Pause scan</button><button id=reset>Reset scan</button><span id=scanInfo class=grow></span></div>
<progress id=progress max=1 value=0></progress><small id=scanHelp>Scans one frame every half second. Keep this tab open and your Mac awake. Reopen the same file in Chrome to resume.</small>
</div>
<div class=card><div class=row><h2 class=grow>Replay queue</h2><select id=filter aria-label="Filter flags"><option>Open</option><option>Scores</option><option>All</option></select></div><p id=flagCount></p><div class=list id=flags></div><small>Replay starts 8 seconds before a flag. A flag is a prompt to check the film. It never awards a stat. Watch between flags for misses, off-ball plays and subs.</small></div>
</section><aside>
<div id=score class="score row"></div>
<div class=tabs><button data-tab=log class=active>Log play</button><button data-tab=stats>Totals</button><button data-tab=send>Export</button></div>
<section id=log class=card>
<h2>Confirm a play</h2>
<div class=row><label class=grow>Period<select id=q><option value=1>Q1</option><option value=2>Q2</option><option value=3>Q3</option><option value=4>Q4</option><option value=5>OT</option><option value=6>2OT</option><option value=7>3OT</option><option value=8>4OT</option></select></label><label class=grow>Clock left<input id=clock placeholder="7:42" size=6></label><button id=read>Read clock</button></div>
<div class="row bar"><button class="grow active" data-side=us>Hall</button><button class=grow data-side=opp>Opponent</button></div>
<div class=grid id=kinds></div>
<div class="row bar"><label class=grow><span id=who>Jersey</span><input id=num size=7 autocomplete=off placeholder="Unknown"></label><label class=grow id=extra>Assist<input id=aux size=6 autocomplete=off></label></div>
<div class=row id=nums></div>
<textarea id=note maxlength=159 rows=2 placeholder="Uncertain credit, angle or coverage gap"></textarea>
<small id=hint></small><div class="row bar"><button class="gold grow" id=add>Add confirmed play</button><button id=cancel hidden>Cancel edit</button></div>
<small>Space plays or pauses. Arrow keys move 2 seconds. Use actual clocks. For a hidden clock, flag the moment and leave it out of the play log.</small>
</section>
<section id=stats hidden class=card><h2>Logged plays only</h2><div id=lines></div><div id=boxscore></div><button id=csv>Export box score CSV</button><p>One stop per completed scoreless opposing possession. Offensive rebounds continue the same trip. Three stops earn a kill. Own offense and quarter breaks leave the streak intact.</p><h3>Hall minutes</h3><div id=minutes></div><small>Intervals require confirmed lineups and subs. Unknown or missing periods remain incomplete. Check the full rotation against film.</small></section>
<section id=send hidden class=card><h2>Export verified plays</h2><p>Progress saves automatically on this device. Save a backup to move your review. JSON includes only entries after the last saved second. CSV includes the entire local log.</p>
<label>Coverage, exact resume point and uncertainties<textarea id=coverage rows=4 placeholder="Last verified action, next film time, gaps, open questions"></textarea></label>
<button id=resume>Insert playhead</button>
<div class="bar row"><label><input type=checkbox id=verified> I checked the matchup, colors, coverage, clocks, timeline and previous plays.</label></div>
<div id=warnings class=note></div><button class=navy id=export>Build partial JSON</button>
<textarea readonly id=json rows=6 placeholder="Partial draft appears here"></textarea><div class=row><button id=copy>Copy</button><button id=download>Save JSON</button></div>
<p style="margin-top:12px">Exports stay separate from live and season stats. Opponent lineups and substitutions appear as notes in partial JSON.</p></section>
<section class=card><div class=row><h2 class=grow>Play log</h2><span id=nplay class=tiny></span></div><div id=plays class=list></div></section>
<details class=card><summary>How to review a game</summary><p>Try the first two minutes before scanning longer sections. The local digit model is trained on synthetic digits. It can misread small or obstructed scoreboards. Stable increases are queued after repeat readings. Motion flags use camera shifts and sudden scene changes. Neither method proves a possession or finds every play.</p>
<p>Log makes and misses, including each free throw. Use the assist field on a made basket. Count a rebound only on secured live control. On a turnover, add a separate steal only when verified. Use separate rows for blocks, fouls, charges taken and loose-ball floor touches. Stops from defensive rebounds, turnovers, steals and charges are automatic. Use Stop for other scoreless endings only. Never use a score change alone as evidence.</p>
<p>Enter Hall starters as five numbers at each period’s actual opening clock. Check uniform changes at halftime. Mark uncertain players in notes. Enter one End at 0:00 per period. Check minutes, gaps and the final score manually before any submission.</p>
<p>Browser storage can be cleared or unavailable. Save a backup before closing. Backups contain your review data, never film. If you move this page, open the same film and restore your backup. Only saved game details and any previous review you request come from the site. Video stays on your device.</p></details>
</aside></div></div></main><div role=status id=toast hidden></div>
`;

'use strict';
const $=id=>root.getElementById(id), all=s=>Array.from(root.querySelectorAll(s)), v=$('v'), box=$('box'), clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), times=t=>{t=Math.floor(t);return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(t>=3600?2:1,'0')+':'+String(t%60).padStart(2,'0')};
let timer;
function say(s){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4800)}
function el(tag,txt,c=''){let e=document.createElement(tag);e.textContent=txt;e.className=c;return e}
function btn(txt,fn){let e=el('button',txt);e.onclick=fn;return e}
function predict(mask,w,x0,x1,y0,y1){
 let W=x1-x0,H=y1-y0,a=new Float32Array(161),b=net[2].slice(),o=net[3].slice();
 for(let r=0;r<16;r++)for(let c=0;c<10;c++){
 let s=0,n=0;for(let y=Math.floor(r*H/16);y<Math.max(Math.floor(r*H/16)+1,Math.floor((r+1)*H/16));y++)for(let x=Math.floor(c*W/10);x<Math.max(Math.floor(c*W/10)+1,Math.floor((c+1)*W/10));x++){s+=mask[(y0+y)*w+x+x0];n++}a[10*r+c]=s/n}
 a[160]=Math.min(1.3,W/H)*3;for(let i=0;i<a.length;i++)if(a[i])for(let j=0;j<b.length;j++)b[j]+=a[i]*net[0][i][j];
 for(let i=0;i<b.length;i++)if(b[i]>0)for(let j=0;j<11;j++)o[j]+=b[i]*net[1][i][j];
 let m=Math.max(...o),k=o.indexOf(m),p=1/o.reduce((s,e)=>s+Math.exp(e-m),0);return k<10&&p>.82?String(k):'?'
}
const buf=document.createElement('canvas'),ctx=buf.getContext('2d',{willReadFrequently:true});
function digits(src,rect,clock){
 if(!rect||!src.videoWidth||src.readyState<2)return null;
 const dark=$('dark').checked;
 let [x,y,u,h]=rect,H=54,w=clamp(Math.round(H*u*src.videoWidth/(h*src.videoHeight)),8,410);
 buf.width=w;buf.height=H;ctx.drawImage(src,x*src.videoWidth,y*src.videoHeight,u*src.videoWidth,h*src.videoHeight,0,0,w,H);
 let a=ctx.getImageData(0,0,w,H).data,M=new Uint8Array(w*H),hist=new Uint32Array(256);
 for(let i=0;i<M.length;i++){let z=(a[4*i]*3+a[4*i+1]*6+a[4*i+2])/10;hist[M[i]=(dark?255-z:z)|0]++}
 function q(p){let n=0;for(let i=0;i<256;i++)if((n+=hist[i])>=p*M.length)return i}
 let l=q(.12),r=q(.965);if(r-l<45)return null;
 let cols=new Uint8Array(w),result='';
 for(let i=0;i<M.length;i++)cols[i%w]+=M[i]=+(M[i]>l+.54*(r-l));
 for(let i=0;i<w;){if(cols[i]<2){i++;continue}let start=i;while(i<w&&cols[i]>=2)i++;
 let top=H,end=0,ink=0;for(let j=start;j<i;j++)for(let k=0;k<H;k++)if(M[k*w+j]){top=Math.min(top,k);end=Math.max(end,k+1);ink++}
 if(end-top<23||i-start<2||ink<65)continue;
 if(clock&&end-top<32&&i-start<12)continue;
 result+=predict(M,w,start,i,top,end)
 }
 if(!/^\d+$/.test(result))return null;
 if(!clock)return result.length<=3?Number(result):null;
 if(![3,4].includes(result.length)||Number(result.slice(-2))>59)return null;
 return Number(result.slice(0,-2))*60+Number(result.slice(-2))
}
function values(src){return ['us','opp','clock'].map(k=>digits(src,P.boxes[k],k==='clock'))}
function preview(){if(!P)return;let [a,b,c]=values(v);$('readings').textContent='Hall '+(a??'—')+'   Guest '+(b??'—')+'   Clock '+(c===null?'—':times(c));return c}
let P,key,url,source,isDemo=false,run=0,scanning=false,editing=null,side='us',kind='two',aim=null,origin=null,lastSave=0;
const fields=['opp','color','roster','dnp','prior','offset','coverage','q'];
function persist(){if(!P)return;for(let k of fields)P[k]=$(k).value;P.dark=$('dark').checked;P.head=v.currentTime||0;lastSave=Date.now();
 try{localStorage.setItem(key,JSON.stringify(P));$('msg').textContent='Saved on this device'}catch{$('msg').textContent='Storage unavailable • Save a backup'}}
function invalidate(){$('json').value='';$('verified').checked=false}
for(let f of fields)$(f).oninput=()=>{invalidate();persist();if(['roster','dnp'].includes(f))players();if(['offset','prior'].includes(f))render()};
function download(obj,name){let a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
$('backup').onclick=()=>{persist();download(P,'Hall-'+(P.opp||'game')+'-backup.json')};
$('restore').onchange=async e=>{const current=P;try{let data=JSON.parse(await e.target.files[0].text());if(P!==current)return;if(!data||(data.key!==key&&data.key!==legacyKey)||!Array.isArray(data.plays)||!Array.isArray(data.flags)||!data.boxes||!data.track||!data.plays.every(a=>Array.isArray(a)&&a.length===8&&kinds[a[4]]&&Number.isFinite(a[0]))||!data.flags.every(a=>Number.isFinite(a.t)))throw Error();
 if(confirm('Replace this local review with the selected backup?')){pauseScan();P={...data,key};load();persist()}}catch{say('Use a Film Room backup for this exact video file.')}e.target.value=''};
function fresh(t){return {next:t,track:[{},{}],lastPan:-60,lastCut:-60,lastClock:null,bad:null,read:0,n:0}}
function openFilm(file,demo=false){
 pauseScan();persist();P=null;v.pause();if(url)URL.revokeObjectURL(url);isDemo=demo;url=URL.createObjectURL(file);legacyKey='HallRoom1:'+file.name+'|'+file.size+'|'+file.lastModified;
 key='HallRoom2:'+JSON.stringify([context,legacyKey]);
 $('game-name').textContent=demo?'Practice':$('match').textContent;
 $('archive').hidden=true;prev=null;
 $('work').inert=true;
 $('filename').textContent=file.name;$('demoInfo').hidden=!demo;$('intro').hidden=true;$('work').hidden=false;
 v.onloadedmetadata=()=>{
 if(!Number.isFinite(v.duration)||!v.duration||!v.videoWidth){
  $('intro').hidden=false;$('work').hidden=true;
  say('This file has no seekable video. Try a standard MP4.');return
 }
 $('work').inert=false;
 let saved;try{saved=JSON.parse(localStorage.getItem(key))}catch{}
 P=saved||{key,from:0,to:v.duration,plays:[],flags:[],boxes:demo?{us:[64/768,334/432,148/768,57/432],opp:[274/768,334/432,148/768,57/432],clock:[476/768,334/432,164/768,57/432]}:{},opp:demo?'Demo':game?.opponent||'',roster:demo?'1 2 3 4 5':(game?.numbers||[]).join(' '),dnp:demo?'':(game?.defaultDnp||[]).join(' '),offset:'0',q:'1',...fresh(0)};
 load();persist();if(saved)say('Restored the saved review for this file.')};
 v.onerror=()=>{say('Could not play this video. Try an MP4 with H.264 video.');$('intro').hidden=false;$('work').hidden=true};
 v.src=url;v.load()
}
function load(){
 prev=null;
 $('roster').readOnly=!!(!isDemo&&game?.numbers.length);
 if($('roster').readOnly)P.roster=game.numbers.join(' ');
 if(!isDemo&&game?.defaultDnp?.length)P.dnp=[...new Set([...split(P.dnp||''),...game.defaultDnp])].join(' ');
 $('archive').hidden=isDemo||!game?.previous||!!P.plays.length||!!P.imported;
 $('archive-note').textContent=game?.previous+' previous entries. Use only with the same matchup and original film timeline.';
 $('continue').textContent='Continue previous review';
 $('continue').disabled=false;showArchive();
 v.playbackRate=Number($('rate').value);$('filter').value='Open';for(let f of fields)$(f).value=P[f]??'';$('dark').checked=!!P.dark;v.currentTime=P.head||0;box.width=v.videoWidth;box.height=v.videoHeight;cancelAim();invalidate();cancelEdit();tab('log');$('setup').open=!isDemo;$('cal').open=!isDemo;render();showScan();showFlags();preview()}
for(let f of ['file','choose'])$(f).onchange=e=>{if(e.target.files.length)openFilm(e.target.files[0]);e.target.value=''};
$('demo').onclick=async()=>openFilm(new File([Uint8Array.from(atob((await import('./film-demo.mjs')).default),c=>c.charCodeAt(0))],'Practice.webm',{type:'video/webm',lastModified:1}),true);
window.addEventListener('pagehide',persist);
function pos(){return Math.floor(v.currentTime+Number($('offset').value||0))}
v.ontimeupdate=()=>{if(!P)return;$('pos').textContent=times(v.currentTime)+' / '+times(v.duration);if(Date.now()-lastSave>4000)persist()};
v.onseeked=v.onloadeddata=()=>{if(P&&v.paused)preview()};
v.onpause=()=>{if(P){persist();preview()}};
$('rate').onchange=()=>v.playbackRate=+$('rate').value;
$('toggle').onclick=()=>v.paused?v.play():v.pause();
v.onplay=()=>$('toggle').textContent='Pause';
v.addEventListener('pause',()=>$('toggle').textContent='Play');
function jump(t,play=false){if(play||$('stage').getBoundingClientRect().bottom<150)$('stage').scrollIntoView({block:'start'});v.pause();v.currentTime=clamp(t,0,v.duration);if(play)v.play().catch(()=>{})}
all('[data-j]').forEach(e=>e.onclick=()=>jump(v.currentTime+Number(e.dataset.j)));
root.addEventListener('keydown',e=>{if(!P||e.target.closest('input,textarea,button,select,summary,video')||e.metaKey||e.ctrlKey)return;if(e.key==='Escape')cancelAim();if(e.code==='Space'){e.preventDefault();v.paused?v.play():v.pause()}if(e.key.startsWith('Arrow')&&['Left','Right'].includes(e.key.slice(5))){e.preventDefault();jump(v.currentTime+(e.key==='ArrowLeft'?-2:2))}});
function draw(tmp){let g=box.getContext('2d');g.clearRect(0,0,box.width,box.height);g.lineWidth=box.width/440;
 for(let [k,[x,y,w,h]] of Object.entries({...P.boxes,...tmp})){g.strokeStyle=({us:'#ffcb51',opp:'#44efc3',clock:'#ff8ca5'})[k];g.strokeRect(x*box.width,y*box.height,w*box.width,h*box.height)}}
function cancelAim(){v.controls=true;aim=origin=null;box.classList.remove('aim');all('[data-area]').forEach(b=>b.classList.remove('active'));draw()}
function resetScan(){pauseScan();Object.assign(P,fresh(P.from));P.flags=P.flags.filter(f=>f.type==='Manual');showFlags();showScan();persist()}
function changeOK(){return !P.n||confirm('Reset scan progress and automated flags for these new settings? Confirmed plays and manual flags are preserved.')}
all('[data-area]').forEach(b=>b.onclick=()=>{let old=aim;cancelAim();if(old===b.dataset.area)return;v.pause();v.controls=false;aim=b.dataset.area;box.classList.add('aim');b.classList.add('active');$('stage').scrollIntoView({block:'center'})});
function xy(e){let r=box.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]}
function rect(e){let [a,b]=xy(e),[x,y]=origin;return [Math.min(x,a),Math.min(y,b),Math.abs(a-x),Math.abs(b-y)]}
box.onpointerdown=e=>{if(aim){origin=xy(e);box.setPointerCapture(e.pointerId)}};
box.onpointermove=e=>{if(origin)draw({[aim]:rect(e)})};
box.onpointerup=e=>{if(!origin)return;let a=rect(e);if(a[2]*box.width>=6&&a[3]*box.height>=6&&changeOK()){P.boxes[aim]=a;resetScan()}cancelAim();preview()};
$('test').onclick=()=>{v.pause();preview()};
$('clear').onclick=()=>{if(changeOK()){P.boxes={};cancelAim();resetScan();preview()}};
$('dark').onchange=()=>{if(changeOK()){resetScan();preview()}else $('dark').checked=P.dark};
$('read').onclick=()=>{v.pause();let c=preview();if(c==null||c>480)return say('No reliable clock. Type the time seen on film.');$('clock').value=times(c);say('Verify the suggested clock before adding the play.')};
for(let f of ['start','finish','all'])$(f).onclick=()=>{v.pause();let a=f==='all'?0:f==='start'?v.currentTime:P.from,b=f==='all'?v.duration:f==='finish'?v.currentTime:P.to;if(a>=b)return say('Choose an end after the start.');if(changeOK()){P.from=a;P.to=b;resetScan()}};
const motion=document.createElement('canvas');motion.width=112;motion.height=54;let mc=motion.getContext('2d',{willReadFrequently:true}),prev=null;
function movement(video){
 mc.drawImage(video,0,0,112,54);let p=mc.getImageData(0,0,112,54).data,Y=new Uint8Array(112*54);
 for(let i=0;i<Y.length;i++)Y[i]=(p[i*4]+p[i*4+1]*2+p[i*4+2])>>2;
 let best=Infinity,shift=0,zero=0;
 if(prev)for(let d=-20;d<=20;d++){let s=0;for(let y=7;y<47;y+=2)for(let x=20;x<92;x+=2){let i=112*y+x;s+=Math.abs(Y[i]-prev[i+d])}s/=720;if(!d)zero=s;if(s<best){best=s;shift=d}}
 prev=Y;return [zero,best,shift]
}
function flag(t,type,text){P.flags.push({t,type,text,done:false})}
function analyze(src,t){
 let [a,b,c]=values(src),[z,err,shift]=movement(src);P.n++;
 if(a!==null||b!==null)P.read++;
 if(z>43&&err>36&&t-P.lastCut>=6){flag(t,'Check cut','Large frame change. Verify continuity.');P.lastCut=t}
 else if(Math.abs(shift)>=7&&z>12&&err<.72*z&&t-P.lastPan>=8){flag(t,'Camera pan','Check transition or change of possession.');P.lastPan=t}
 for(let i=0;i<2;i++){let x=[a,b][i],m=P.track[i];if(x==null||x>150){m.n=0;continue}
 if(m.x!==x||!m.n){m.x=x;m.n=1;m.t=t}else m.n++;
 if(m.n===3&&m.base!==x){
 if(m.base!==undefined){let d=x-m.base,who=i?'Guest':'Hall';
 if(d>0&&d<=3)flag(m.t,'Score',who+' '+m.base+' → '+x+' • Check shot and clock.');
 else flag(m.t,'Check score',who+' '+m.base+' → '+x+' • Verify scoreboard, gap or reset.')}
 m.base=x}}
 if(c!=null&&c<=480){if(c===P.lastClock){if(P.bad==null)P.bad=t}
 else{if(P.bad!==null&&t-P.bad>=6)flag(t,'Clock restart','Check substitutions near '+times(P.lastClock)+'.');P.bad=null;P.lastClock=c}}
 P.next=Math.round((t+.5)*1000)/1000
}
function showScan(){if(!P)return;let done=P.next>=P.to;$('range').textContent=times(P.from)+' – '+times(P.to);$('scanInfo').textContent=(done?'Finished sampling':scanning?'Scanning':P.n?'Paused':'Ready')+' • '+times(Math.min(P.next,P.to));$('progress').value=clamp((P.next-P.from)/(P.to-P.from),0,1);$('scan').disabled=scanning||done;$('scan').textContent=done?'Scanned':scanning?'Scanning…':P.n?'Resume scan':'Scan film';$('pause').disabled=!scanning;
 $('scanHelp').textContent=(P.n?P.n+' samples. '+(P.boxes.us||P.boxes.opp?'Score digits detected in '+Math.round(100*P.read/P.n)+'% of samples. ':'Motion scan. '):'Samples every half second. ')+(done?'Sampling finished. Full review still required.':'Keep this tab open and Mac awake. You can review while scanning.')}
function pauseScan(){run++;scanning=false;if(source){source.pause();source.removeAttribute('src');source.load();source=null}if(P){persist();showScan();showFlags()}}
$('pause').onclick=pauseScan;$('reset').onclick=()=>{if(changeOK())resetScan()};
function waitFrame(s,event,fn){return new Promise((resolve,reject)=>{let t=setTimeout(()=>end(false),18000);function end(ok){clearTimeout(t);s.onseeked=s.onloadeddata=s.onerror=s.onabort=null;ok?resolve():reject(Error('Cannot decode frame'))}s['on'+event]=()=>end(true);s.onerror=s.onabort=()=>end(false);fn()})}
$('scan').onclick=async()=>{cancelAim();let id=++run,s=source=document.createElement('video');scanning=true;s.muted=true;s.preload='auto';prev=null;showScan();
 try{await waitFrame(s,'loadeddata',()=>s.src=url);
 while(run===id&&P.next<P.to){let t=P.next;if(Math.abs(t-s.currentTime)>.001)await waitFrame(s,'seeked',()=>s.currentTime=t);if(run!==id)return;analyze(s,t);
 if(P.n%12===0){showScan();if(P.flags.length!==visibleCount)showFlags();if(Date.now()-lastSave>2000)persist()}}
 if(id===run){pauseScan();say('Scan finished. Review flags and unflagged footage before assigning stats.')}}
 catch(e){if(id===run){pauseScan();say('Scan paused at '+times(P.next)+'. Check video playback and resume.')}}};
$('pin').onclick=()=>{v.pause();let note=prompt('What needs checking at '+times(v.currentTime)+'?','Check action and game clock');if(note!==null){flag(v.currentTime,'Manual',note);showFlags();persist()}};
let visibleCount=0;function showFlags(){visibleCount=P.flags.length;let list=$('flags'),f=$('filter').value,items=P.flags.filter(i=>f==='All'||(f==='Open'?!i.done:i.type.toLowerCase().includes('score'))).sort((a,b)=>a.t-b.t);
 $('flagCount').textContent=P.flags.filter(i=>!i.done).length+' open • '+P.flags.length+' total';list.replaceChildren();
 for(let i of items){let row=el('div','','entry row'+(i.done?' done':'')),desc=el('div',i.type,'grow');desc.append(el('small',i.text));row.append(btn('▶ '+times(i.t),()=>jump(i.t-8,true)),desc,btn(i.done?'Reopen':'Checked',()=>{i.done=!i.done;showFlags();persist()}));list.append(row)}
 if(!items.length)list.append(el('small','No matching flags. You can also flag a moment during playback.'))}
$('filter').onchange=showFlags;
const kinds={two:'2 made',twoMiss:'2 missed',three:'3 made',threeMiss:'3 missed',ft:'FT made',ftMiss:'FT missed',orb:'Off. reb',drb:'Def. reb',to:'Turnover',stl:'Steal',blk:'Block',pf:'Foul',charge:'Charge taken',floor:'Floor touch',stop:'Stop',lineup:'Starters',sub:'Sub',end:'End',mark:'Note'};
const points={two:2,three:3,ft:1},split=s=>s.trim().split(/[ ,]+/).filter(Boolean),ids=()=>split($('roster').value),out=()=>[...split($('dnp').value),...(!isDemo&&game?.defaultDnp||[])],byTime=(a,b)=>a[0]-b[0]||a[1]-b[1]||b[2]-a[2];
function tab(n){for(let b of all('[data-tab]')){b.classList.toggle('active',b.dataset.tab===n);$(b.dataset.tab).hidden=b.dataset.tab!==n}}
all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function players(){let list=$('nums');list.replaceChildren();if(side!=='us'||['mark','end','stop'].includes(kind))return;
 for(let x of ids().filter(n=>!out().includes(n))){let b=btn('#'+x,()=>{let f=$('num');if(kind==='lineup'){let a=split(f.value);f.value=(a.includes(x)?a.filter(n=>n!==x):[...a,x]).join(' ')}else if(f.value&&!$('extra').hidden&&f.value!==x)$('aux').value=x;else f.value=x});list.append(b)}}
function choose(s,k){side=s;kind=k;all('[data-side]').forEach(b=>b.classList.toggle('active',b.dataset.side===side));all('[data-k]').forEach(b=>b.classList.toggle('active',b.dataset.k===kind));
 $('num').value=$('aux').value='';$('who').textContent=k==='sub'?'Out':k==='lineup'?'Five jerseys':'Jersey';$('num').disabled=['stop','end','mark'].includes(k);
 $('extra').hidden=!['two','three','sub'].includes(k);$('extra').firstChild.textContent=k==='sub'?'In':'Assist';
 $('hint').textContent=({stop:'Choose the defense. Use only when no rebound, steal, charge or turnover already ends the trip.',lineup:'Enter all five. If uncertain, save a note instead.',end:'One end marker at 0:00 for both teams.',sub:'Record both jerseys at the actual substitution time.',floor:'Count a player going to the floor for a loose ball.',charge:'Credit the defender who took the charge.',drb:'Secured live control only.',orb:'Same possession. Do not record a stop.'})[kind]||'Leave unclear jerseys blank and explain in notes.';players()}
all('[data-side]').forEach(b=>b.onclick=()=>choose(b.dataset.side,kind));
for(let [k,n] of Object.entries(kinds)){let b=btn(n,()=>{v.pause();choose(side,k)});b.dataset.k=k;$('kinds').append(b)}
function cancelEdit(){editing=null;$('note').value=$('clock').value='';$('add').textContent='Add confirmed play';$('cancel').hidden=true;choose('us','two')}
$('cancel').onclick=cancelEdit;
function edit(a){if(archived(a))return say('This entry belongs to the previous review.');tab('log');jump(a[0]-Number(P.offset));editing=a;choose(a[3],a[4]);$('q').value=a[1];$('clock').value=times(a[2]);$('num').value=a[5];$('aux').value=a[6];$('note').value=a[7];$('add').textContent='Save edit at playhead';$('cancel').hidden=false;$('log').scrollIntoView({block:'nearest'})}
function valid(a){let [t,q,c,s,k,n,h,note]=a;
 if(!Number.isInteger(t)||t<0||!Number.isInteger(c)||c<0||c>480)return 'Check the time and film offset.';

 if(!Object.hasOwn(kinds,k)||!['us','opp'].includes(s)||!Number.isInteger(q)||q<1||q>8||c>lengthOf(q))return 'Check the period, team and game clock.';
 if(k==='lineup'&&c!==lengthOf(q))return 'Use the period opening clock for starters.';
 if(k==='end'&&c!==0)return 'End requires a visible 0:00.';
 if(k==='mark'&&!note)return 'Add a note.';
 let nums=[...split(n),...split(h)];if(k==='lineup'&&(nums.length!==5||new Set(nums).size!==5))return 'Enter five distinct numbers or use a note.';
 if(k==='sub'&&(!h||!n))return 'Both numbers are required. Flag an unclear sub.';
 if(n&&h&&n===h)return 'Use two different numbers.';
 if(k!=='lineup'&&[n,h].some(x=>x&&!/^\d{1,2}$/.test(x)))return 'Use a single jersey number per field.';
 if(nums.some(x=>!/^\d{1,2}$/.test(x)))return 'Check the jersey numbers.';
 if(s==='us'&&nums.some(x=>!ids().includes(x)||out().includes(x)))return 'Use only listed active Hall numbers. Check roster and DNP.';
 if(!n&&!['stop','mark','end'].includes(k)&&!note)return 'Note why the jersey is blank.'
}
function archived(a){return P.prior!==''&&a[0]<=Number(P.prior)}
function pendingRows(){return P.plays.filter(a=>!archived(a))}
function checkRows(arr){if(!/^\d+$/.test(P.offset)||!P.imported&&P.prior!==''&&!/^\d+$/.test(P.prior))return 'Use nonnegative whole seconds for the timeline fields.';let seen=new Set(),ended=new Set();for(let i=0;i<arr.length;i++){
 let a=arr[i],b=arr[i-1],err=P.imported&&archived(a)?'':valid(a);if(err)return times(a[0])+' • '+err;
 if(b&&(a[1]<b[1]||a[1]===b[1]&&a[2]>b[2]))return 'Clock or quarter out of order at '+times(a[0])+'.';
 if(ended.has(a[1]))return 'Check play after period end.';
 if(a[4]==='end')ended.add(a[1]);if(a[4]==='lineup'){let id=a[1]+a[3];if(seen.has(id))return 'Duplicate starters for the period.';seen.add(id)}
 }}
$('add').onclick=()=>{v.pause();persist();let x=$('clock').value.trim().match(/^(\d{1,2}):([0-5]\d)$/);if(!x)return say('Type the visible game clock as M:SS.');
 let a=[pos(),Number($('q').value),60*Number(x[1])+Number(x[2]),side,kind,split($('num').value).join(' '),$('extra').hidden?'':$('aux').value.trim(),$('note').value.trim()];
 if(archived(a))return say('This time overlaps the previous save. Check the original timestamp.');
 let rows=P.plays.filter(r=>r!==editing);if(rows.some(r=>(r.slice(0,7).join('|')===a.slice(0,7).join('|')&&!['mark','ft','ftMiss'].includes(kind))||(kind==='stop'&&r[4]==='stop'&&r[1]===a[1]&&r[2]===a[2]&&r[3]===side)))return say('Possible duplicate. Check existing entries.');
 if(['ft','ftMiss'].includes(kind)&&rows.some(r=>r.slice(0,7).join('|')===a.slice(0,7).join('|'))&&!confirm('Same film second and clock. Is this a separate free throw?'))return;
 if(editing)rows.splice(P.plays.indexOf(editing),0,a);else rows.push(a);rows.sort(byTime);let err=checkRows(rows);if(err)return say(err);
 P.plays=rows;$('archive').hidden=!P.imported;cancelEdit();invalidate();persist();render();say('Saved '+kinds[a[4]]+' at '+times(a[0]))};
function totals(rows){
 let d={us:{pts:0,streak:0,kills:0},opp:{pts:0,streak:0,kills:0}},mins={},issues=[],present=null,last=null,period=0;
 for(let [t,q,c,s,k,n,h] of rows){let r=d[s];r[k]=(r[k]||0)+1;
 if(points[k]){r.pts+=points[k];if(h)r.ast=(r.ast||0)+1}
 if(q!==period){period=q;present=null;last=null}
 if(present)for(let num of present)mins[num]=(mins[num]||0)+last-c;
 last=c;
 if(k==='lineup'&&s==='us')present=split(n);
 if(k==='sub'&&s==='us'){if(!present||!present.includes(n)||present.includes(h)){issues.push('Verify rotation at '+times(t));present=null}else present=present.map(i=>i===n?h:i)}
 if(k==='end')present=null
 }return {d,mins,issues}}
function render(){
 $('offset').disabled=P.plays.length>0; $('prior').disabled=!!P.imported||P.plays.length>0;

 let {d,mins,issues}=totals(P.plays);renderReport(d);let sc=$('score');sc.replaceChildren();
 for(let s of ['us','opp']){let b=el('div','','grow');b.append(el('div',s==='us'?'Hall':'Opponent','tiny'),el('b',d[s].pts),el('div',d[s].kills+' kills • '+d[s].streak+'/3'));sc.append(b);if(s==='us')sc.append(el('small','Local only'))}
 let table=el('table',''),head=el('tr','');for(let s of ['Stat','Hall','Opp'])head.append(el('th',s));table.append(head);
 for(let k of ['two','three','ft','ast','orb','drb','to','stl','blk','pf','charge','floor','stop']){
 let r=el('tr','');r.append(el('td',({two:'2PT',three:'3PT',ft:'FT',ast:'Assists'})[k]||kinds[k]));
 for(let a of [d.us,d.opp]){let m=a[k]||0;r.append(el('td',points[k]?m+' / '+(m+(a[k+'Miss']||0)):m))}table.append(r)}
 $('lines').replaceChildren(table);$('minutes').textContent=Object.entries(mins).map(([x,n])=>'#'+x+' · '+times(n)).join('  |  ')||'No confirmed intervals yet.';
 $('nplay').textContent=P.plays.length+(P.plays.length===1?' entry':' entries');let list=$('plays');list.replaceChildren();
 for(let a of P.plays.slice().reverse()){let [t,q,c,s,k,n,h,z]=a,row=el('div','','entry row'),desc=el('div',(s==='us'?'HH':'Opp')+' '+kinds[k]+(n?' #'+n:'')+(h?(k==='sub'?' → ':' ast ')+h:''),'grow');desc.append(el('small','Q'+q+' '+times(c)+' '+z));row.append(btn(times(t),()=>jump(t-Number(P.offset))),desc,btn('Edit',()=>edit(a)),btn('×',()=>{if(archived(a))return say('This entry belongs to the previous review.');if(confirm('Remove this local entry?')){P.plays=P.plays.filter(x=>x!==a);if(a===editing)cancelEdit();invalidate();persist();render()}}));list.append(row)}
 if(!P.plays.length)list.append(el('small','Confirmed plays will appear here.'));
 let periods=new Set(P.plays.map(a=>a[1]));for(let q of periods){if(!P.plays.some(a=>a[1]===q&&a[3]==='us'&&a[4]==='lineup'))issues.push('Q'+q+' Hall starters absent from local log.');if(!P.plays.some(a=>a[1]===q&&a[4]==='end'))issues.push('Q'+q+' still open.')}
 $('warnings').textContent=['Partial only. '+pendingRows().length+' new entries.',...issues,'Totals include this file’s local log only.'].join(' ')
}
$('resume').onclick=()=>{$('coverage').value+=' Resume at Hudl '+times(pos())+'. ';persist();invalidate()};
$('export').onclick=()=>{persist();$('json').value='';if(isDemo)return say('Demo is for practice only.');if(!pendingRows().length)return say('No new entries after the previous save.');
 if(!P.opp.trim()||!P.color.trim()||!P.coverage.trim()||!$('verified').checked)return say('Check the opponent, uniform, coverage note and verification box.');
 if(isDemo||P.coverage.length+P.opp.length+P.color.length+10>500)return say('Shorten the coverage note to fit 500 characters.');let err=checkRows(pendingRows());if(err)return say(err);
 let plays=pendingRows().map(a=>a[3]==='opp'&&['lineup','sub'].includes(a[4])?[...a.slice(0,4),'mark','','',a[4]+' '+a[5]+' '+a[6]+' '+a[7]]:a);
 $('json').value=JSON.stringify({action:'partial',note:P.opp+' • Hall '+P.color+'. '+P.coverage,plays});say('Partial draft prepared. Nothing was submitted.')};
$('copy').onclick=async()=>{if(!$('json').value)return say('Build the draft first.');try{await navigator.clipboard.writeText($('json').value);say('Copied.')}catch{$('json').select();say('Press Command+C to copy.')}};
$('download').onclick=()=>{if($('json').value)download(JSON.parse($('json').value),'Hall-partial.json');else say('Build the draft first.')};

let context,game,readPrevious,legacyKey;
$('dnp').onchange=()=>{
 if(!P||isDemo||!game?.defaultDnp?.length)return;
 $('dnp').value=[...new Set(out())].join(' ');
 persist();players();
};
$('browse').onclick=()=>$('choose').click();
$('change').onclick=()=>$('file').click();
function pause(){v.pause();pauseScan()}
function setGame(next,scope,read){
 const id=JSON.stringify([scope||null,next?.id||null]);
 readPrevious=read;
 game=next;
 if(id===context)return;
 pause();
 context=id;
 P=null;
 v.onloadedmetadata=v.onerror=null;
 v.removeAttribute('src');v.load();
 if(url)URL.revokeObjectURL(url);
 url=null;
 $('work').hidden=true;$('intro').hidden=false;
 $('match').textContent=game?[game.date,game.opponent].filter(Boolean).join(' · '):'Choose a game video';
 $('archive-note').textContent='';
 for(const area of ['plays','flags','lines','score','boxscore','nums','minutes','warnings','readings','filename','game-name'])$(area).replaceChildren();
 $('csv').onclick=null;editing=null;
 for(const field of ['clock','note','num','aux'])$(field).value='';
 $('json').value='';
 for(const field of fields)$(field).value='';
 $('toast').hidden=true;
}

// Import only on request, before starting a new log. The original is read-only.
$('continue').onclick=async()=>{
 const project=P;
 if(!P||P.plays.length||isDemo||!readPrevious)return;
 $('continue').disabled=true;
 try{
  const {rows,note}=await readPrevious();
  if(project!==P||P.plays.length)return;
  const offset=Number($('offset').value);
  if(!Number.isInteger(offset)||offset<0||!rows?.length)throw Error('Check the timeline offset and saved review.');
  const plays=rows.map(e=>[e.at,e.q,e.left,e.side,e.kind,e.n||'',e.a||'',e.note||'']);
  if(plays.some(a=>a[3]==='us'&&[...split(a[5]),...split(a[6])].some(n=>!ids().includes(n)||out().includes(n))))
   throw Error('Check the roster and DNP list before continuing.');
  if(plays.some(([t,q,c,s,k],i)=>validate(rows[i])||!Number.isFinite(t)||t<offset||t>offset+v.duration||
    !Object.hasOwn(kinds,k)||(i&&t<plays[i-1][0])))throw Error('The previous review does not match this film timeline. Check the uncut file.');
  if(!confirm('Copy '+plays.length+' entries into this local review? Confirm the matchup, team colors and timeline first. The original stays unchanged.\n\n'+(note||'')))return;
  pause();
  const last=plays.at(-1);
  const resume=note?.match(/\bResume(?: at)?(?: Hudl)?\s+((?:\d+:)?\d+:[0-5]\d)\b/i);
  const at=resume?resume[1].split(':').reduce((a,n)=>a*60+Number(n),0):last[0];
  const head=at>=last[0]&&at-offset<=v.duration?at-offset:last[0]-offset;
  Object.assign(P,{plays,imported:true,prior:String(last[0]),q:String(last[1]),head,archiveNote:note||''});
  load();persist();showArchive();
  say('Local copy opened. Check the previous notes before continuing.');
 }catch(e){if(project===P)say(e.message||'Could not read previous plays.');}
 finally{if(project===P)$('continue').disabled=false}
};
function showArchive(){
 $('continue').hidden=!!P.imported;
 if(!P.imported)return;
 $('archive').hidden=false;
 $('archive-note').textContent='Previous review · '+P.archiveNote+' Previous plays are read-only. JSON excludes entries through '+times(Number(P.prior))+'.';
}

function renderReport(d){
 const rows=P.plays.map(([at,q,left,side,kind,n,a,note])=>({at,q,left,side,kind,n,a,note}));
 // Opponent rotation entries stay in the log but do not change Hall minutes.
 const r=compute(rows.filter(e=>e.side==='us'||!['sub','lineup'].includes(e.kind)));
 const box=$('boxscore');
 box.replaceChildren();
 $('csv').disabled=!rows.length||isDemo;
 if(!rows.length){$('csv').onclick=null;return}
 for(const side of ['us','opp']){
  d[side].kills=r.kills.totals[side];
  d[side].streak=r.kills.streak[side].length;
 }
 const sections=[];
 function table(title,head,lines){
  if(!lines.length)return;
  sections.push([[title],head,...lines]);
  const table=el('table','');
  for(const [i,values] of [head,...lines].entries()){
   const tr=table.insertRow();
   for(const value of values)tr.append(el(i?'td':'th',value??'—'));
  }
  box.append(el('h3',title),table);
 }
 const who=p=>'#'+p.id;
 table('Box score',['Hall',...columns.box,'Charges','Floor'],[
 ...r.players.map(p=>[who(p),...metrics(p,r.us,'box'),p.charge,p.floor]),
 ...[r.us,r.opp].map((p,i)=>[i?'Opponent':'Hall',...metrics(p,p,'box'),p.charge,p.floor])]);
 table('Advanced',['Hall',...columns.advanced],r.players.map(p=>[who(p),...metrics(p,r.us,'advanced')]));
 if(r.finished){
  table('Rotation estimates',['Hall','MIN','+/−','Off MIN','Off +/−','Δ/32','USG%','BPM*'],
    r.players.map(p=>[who(p),stamp(p.sec),p.pm,stamp(p.off),p.offPm,p.delta?.toFixed(1),p.usage?.toFixed(1),p.bpm?.toFixed(1)]));
  table('Lineups',['Period','From','To','Five','For','Against'],r.stints.map(s=>[s.q,stamp(s.start),stamp(s.end),s.ids.join(' '),s.us,s.opp]));
 }else box.append(el('p','Full rotation estimates require verified starters, substitutions and period ends.'));
 if(r.issues.length)box.append(el('p',r.issues.slice(0,3).join(' • '),'note'));
 $('csv').onclick=()=>{
  if(!P||isDemo)return;
  const data=[['Film review • logged plays only',P.opp,P.color],['Notes',P.coverage],['Previous notes',P.archiveNote],
   ['Kills','Hall',r.us.kill,'Opponent',r.opp.kill],...sections.flatMap(s=>[[],...s]),[],
   ['Film seconds','Period','Seconds left','Team','Play','Jersey','Assist or in','Note'],...P.plays];
  const csv=data.map(row=>row.map(x=>{
   const t=String(x??'');
   return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const link=el('a','');
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  link.download='Hall-film-'+(P.opp||'game')+'.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
 };
}
return {setGame,pause};
}
