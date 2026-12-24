'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.resolve(__dirname,'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname,'data'));
const STORE = path.join(DATA_DIR,'sessions.json');
const cloud = !!process.env.DATABASE_URL;
let pool = null;
let rooms = {};
let persistQueue = Promise.resolve();
const subscribers = new Map();
const json = (res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
function save(){
 const snapshot=JSON.stringify(rooms);
 const job=persistQueue.then(async()=>{
  if(pool){
   await pool.query("INSERT INTO courtside_state (id, state) VALUES ('all_rooms', $1::jsonb) ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state",[snapshot]);
  }else{
   const tmp=STORE+'.tmp';fs.writeFileSync(tmp,snapshot);fs.renameSync(tmp,STORE);
  }
 });
 persistQueue=job.catch(e=>console.error('Persist failure:',e.message));
 return job;
}
function notify(id){const set=subscribers.get(id);if(!set)return;for(const res of set)try{res.write(`data: ${JSON.stringify({revision:rooms[id]?.revision||0})}\n\n`);}catch(_){set.delete(res);}}
async function bump(id){rooms[id].revision=(rooms[id].revision||0)+1;rooms[id].updatedAt=Date.now();await save();notify(id);}
function token(){return crypto.randomBytes(24).toString('base64url');}

// Convert the original full-school game to varsity once, then preserve each
// game-night roster independently (including late injury returns).
// Historical play logs, coach tags, box corrections, opponents and scores stay
// untouched. The original full roster remains in the roster library as backup.
const VARSITY_ROSTER_NAME='Heritage Hall Varsity';
// Game-specific Film defaults, matched only against the operator's roster.
// One-way lookup keeps literal roster names out of the source. A saved DNP
// list (including an empty list) always supersedes the initial suggestion.
const filmDnpKeys=new Set(['d928e65931f8743276ce92cd89922f3a58faca63daace3242376380b8a9f3f72']);
function filmDefaults(g){
 const ids=[];
 for(const [name,n] of g.roster||[]){
  const entry=[g.date,g.opponent,n,name].map(x=>String(x).trim().toLowerCase().replace(/\s+/g,' ')).join('|');
  if(filmDnpKeys.has(crypto.createHash('sha256').update(entry).digest('hex')))ids.push(String(n));
 }
 return ids;
}
function isHeritageRoster(name){return name==='Heritage Hall'||name===VARSITY_ROSTER_NAME;}
function sameRoster(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function normalizeVarsityGames(box){
 if(!box||typeof box!=='object')return false;
 const varsity=box.rosterProfiles?.[VARSITY_ROSTER_NAME];
 if(!Array.isArray(varsity)||!varsity.length||!varsity.every(p=>Array.isArray(p)&&typeof p[0]==='string'&&p[0]))return false;
 const canonical=JSON.parse(JSON.stringify(varsity));
 let changed=false;
 for(const game of box.season||[]){
  if(!game||game.rosterName!=='Heritage Hall')continue;
  {
   game.rosterName=VARSITY_ROSTER_NAME;
   game.roster=JSON.parse(JSON.stringify(canonical));
   changed=true;
  }
 }
 if(box.activeRosterName==='Heritage Hall'){
  {
   box.activeRosterName=VARSITY_ROSTER_NAME;
   box.roster=JSON.parse(JSON.stringify(canonical));
   changed=true;
  }
 }
 return changed;
}

// Keep a film verification truthful if an existing logged play is edited
// elsewhere in Courtside. An edited/deleted play must be reviewed again.
function fingerprintReviewEvent(e){
 if(!e)return null;
 return JSON.stringify([e.team,e.player,e.type,e.points,e.assistPlayer,e.related,e.detail,e.tag,e.notes]);
}
function findBoxReviewEvent(box,gameId,eventId){
 const sources=[
  ...(box?.activeGameId===gameId?box.events||[]:[]),
  ...((box?.season||[]).find(g=>g.id===gameId)?.events||[])
 ];
 return sources.find(e=>e.source!=='coach-support'&&String(e.id)===eventId)||null;
}
function invalidateEditedFilmReviews(room,newBox){
 if(!room.review)return;
 for(const [gid,review] of Object.entries(room.review)){
  if(!review?.entries)continue;
  for(const key of Object.keys(review.entries)){
   if(!key.startsWith('box:'))continue;
   const id=key.slice(4);
   const previous=findBoxReviewEvent(room.box,gid,id);
   const latest=findBoxReviewEvent(newBox,gid,id);
   if(!latest||!previous||fingerprintReviewEvent(previous)!==fingerprintReviewEvent(latest))
    delete review.entries[key];
  }
 }
}

function sanitizeEvent(e){if(!e || typeof e!=='object')return null;const trim=(v,max=180)=>String(v??'').slice(0,max);return {id:trim(e.id,120),gameId:trim(e.gameId,120),ts:Number(e.ts)||Date.now(),date:trim(e.date,30),period:trim(e.period,20),clock:trim(e.clock,20),player:trim(e.player,120),type:trim(e.type,50),related:trim(e.related,120),detail:trim(e.detail,250),notes:trim(e.notes,300)};}
const ALLOWED=new Set(['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','On the Floor','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other']);
// Dedicated, limited box-score support permissions for the coach role.
// Never allow the coach key to write full box-score snapshots.
const SUPPORT_TYPES={
 'Offensive Rebound':{team:'Our Team',points:0,needsPlayer:true},
 'Defensive Rebound':{team:'Our Team',points:0,needsPlayer:true},
 'Steal':{team:'Our Team',points:0,needsPlayer:true},
 'Block':{team:'Our Team',points:0,needsPlayer:true},
 'Foul':{team:'Our Team',points:0,needsPlayer:true},
 '2PT Made':{team:'Our Team',points:2,needsPlayer:true},
 '3PT Made':{team:'Our Team',points:3,needsPlayer:true},
 'FT Made':{team:'Our Team',points:1,needsPlayer:true},
 '2PT Missed':{team:'Our Team',points:0,needsPlayer:true},
 '3PT Missed':{team:'Our Team',points:0,needsPlayer:true},
 'FT Missed':{team:'Our Team',points:0,needsPlayer:true},
 'Turnover':{team:'Our Team',points:0,needsPlayer:true},
 'Assist':{team:'Our Team',points:0,needsPlayer:true},
 'Opponent Offensive Rebound':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent Defensive Rebound':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent FT Made':{team:'Opponent',points:1,needsPlayer:false},
 'Opponent 2PT Made':{team:'Opponent',points:2,needsPlayer:false},
 'Opponent 3PT Made':{team:'Opponent',points:3,needsPlayer:false},
 'Opponent 2PT Missed':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent 3PT Missed':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent FT Missed':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent Turnover':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent Kill':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent Charge Taken':{team:'Opponent',points:0,needsPlayer:false},
 'Opponent On the Floor':{team:'Opponent',points:0,needsPlayer:false}
};
function supportEvent(raw,room){
 if(!raw||typeof raw!=='object')return null;
 const type=String(raw.type||'').slice(0,60),def=SUPPORT_TYPES[type];
 if(!def)return null;
 const gameId=String(raw.gameId||'').slice(0,120);
 const isCurrent=gameId===room.box?.activeGameId;
 const savedGame=(room.box?.season||[]).find(g=>g.id===gameId);
 if(!isCurrent&&!savedGame)return null;
 const gameRoster=(isCurrent?room.box?.roster:savedGame?.roster)||room.box?.roster||[];
 const player=def.needsPlayer?String(raw.player||'').slice(0,120):'Opponent';
 if(def.needsPlayer&&!gameRoster.some(r=>r[0]===player))return null;
 const id=String(raw.id||'').slice(0,120);
 if(!/^support-[a-zA-Z0-9_-]{10,110}$/.test(id))return null;
 const clock=String(raw.clock||'').slice(0,20),period=String(raw.period||'').slice(0,20),date=String(raw.date||'').slice(0,30);
 const isMadeFg=type==='2PT Made'||type==='3PT Made';
 const assister=isMadeFg?String(raw.assistPlayer||'').slice(0,120):'';
 if(assister&&(assister===player||!gameRoster.some(r=>r[0]===assister)))return null;
 const ts=Number.isFinite(Number(raw.ts))?Math.min(Date.now()+86400000,Math.max(0,Number(raw.ts))):Date.now();
 return {id,gameId,ts,date,period,clock,team:def.team,player,type,points:def.points,related:assister,assistPlayer:assister,detail:'',tag:'',notes:'',source:'coach-support'};
}

// A coach-facing report contains only aggregate basketball statistics, not event
// timelines, session keys, or any edit permissions. Every report link has a
// distinct, high-entropy key, separate from both operators' credentials.
const REPORT_TAGS=['Kill','Gap','Tag','Deflection','Charge Taken','On the Floor','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other'];
const STAT_FIELDS=['pts','oreb','dreb','ast','stl','blk','to','pf','fgm','fga','tpm','tpa','ftm','fta'];
function sameReportSchool(name){return name==='Heritage Hall'||name==='Heritage Hall Varsity'?'Heritage Hall':String(name||'');}
function reportPercent(a,b){return b>0?Number((100*a/b).toFixed(1)):null;}
function buildReport(room){
 const box=room.box||{},varsity=box.rosterProfiles?.[VARSITY_ROSTER_NAME],canonical=Array.isArray(varsity)&&varsity.length?varsity:null,ownerRoster=Array.isArray(box.roster)?box.roster:[];
 const selectedSchool=sameReportSchool(box.activeRosterName);
 const games=new Map();
 for(const g of box.season||[]){
  if(!g||!g.id||!Array.isArray(g.events))continue;
  if(sameReportSchool(g.rosterName)!==selectedSchool)continue;
  games.set(g.id,g);
 }
 const currentId=box.activeGameId;
 if(currentId&&(Array.isArray(box.events)&&box.events.length||Object.keys(box.boxOverrides||{}).length||games.has(currentId))){
  const old=games.get(currentId)||{};
  games.set(currentId,{
   ...old,id:currentId,roster:ownerRoster.length?ownerRoster:(old.roster||[]),
   rosterName:box.activeRosterName||old.rosterName,events:box.events||[],
   boxOverrides:box.boxOverrides||{},finalScoreOverride:box.finalScoreOverride||{},
   status:box.activeGameStatus||old.status||'In progress',
   date:box.setup?.date||old.date||'',
   ourName:box.setup?.ourName||old.ourName||selectedSchool,
   opponent:box.setup?.oppName||old.opponent||'Opponent',
   label:box.gameLabel||old.label||'',note:box.resultNote||old.note||'',
   updatedAt:Date.now()
  });
 }
 const output=[];
 for(const g of games.values()){
  // Every game preserves the players selected on its own game night.
  const roster=Array.isArray(g.roster)&&g.roster.length?g.roster:(canonical&&isHeritageRoster(g.rosterName)?canonical:ownerRoster);
  const separate=(room.support?.[g.id]||[]).filter(e=>e&&e.source==='coach-support');
  const events=[...(g.events||[]).filter(e=>e.source!=='coach-support'),...separate];
  const players=new Map();
  for(const r of roster){
   if(!Array.isArray(r)||!r[0])continue;
   players.set(r[0],{name:String(r[0]),jersey:String(r[1]??''),...Object.fromEntries(STAT_FIELDS.map(k=>[k,0]))});
  }
  let ourScore=0,oppScore=0,oppOreb=0,oppDreb=0,oppFgm=0,oppFga=0,oppTpm=0,oppTpa=0,oppFtm=0,oppFta=0,oppMissedFg=0,oppTo=0,oppKills=0,oppCharges=0,oppFloor=0;
  for(const ev of events){
   const pts=Number(ev.points)||0;
   if(ev.team==='Our Team')ourScore+=pts;
   else if(ev.team==='Opponent')oppScore+=pts;
   if(ev.team==='Opponent'&&ev.type==='Opponent Offensive Rebound')oppOreb++;
   if(ev.team==='Opponent'&&ev.type==='Opponent Defensive Rebound')oppDreb++;
   if(ev.team==='Opponent'){
    const type=String(ev.type||'');
    if(['Opponent 2PT Made','Opponent 2PT Missed','Opponent 3PT Made','Opponent 3PT Missed'].includes(type)){
     oppFga++;
     if(type.endsWith('Made'))oppFgm++;
     else oppMissedFg++;
     if(type.startsWith('Opponent 3PT')){oppTpa++;if(type==='Opponent 3PT Made')oppTpm++;}
    }
    if(type==='Opponent FT Made'||type==='Opponent FT Missed'){oppFta++;if(type==='Opponent FT Made')oppFtm++;}
    if(type==='Opponent Turnover')oppTo++;
    if(type==='Opponent Kill')oppKills++;
    if(type==='Opponent Charge Taken')oppCharges++;
    if(type==='Opponent On the Floor')oppFloor++;
   }
   const p=players.get(ev.player);
   if(!p||ev.team!=='Our Team')continue;
   p.pts+=pts;
   if(['2PT Made','2PT Missed','3PT Made','3PT Missed'].includes(ev.type)){
    p.fga++;if(ev.type.endsWith('Made'))p.fgm++;
    if(ev.type.startsWith('3PT')){p.tpa++;if(ev.type==='3PT Made')p.tpm++;}
   }
   if(ev.type==='FT Made'||ev.type==='FT Missed'){p.fta++;if(ev.type==='FT Made')p.ftm++;}
   if(ev.type==='Offensive Rebound')p.oreb++;
   if(ev.type==='Defensive Rebound')p.dreb++;
   if(ev.type==='Assist')p.ast++;
   if(ev.assistPlayer&&players.has(ev.assistPlayer))players.get(ev.assistPlayer).ast++;
   if(ev.type==='Steal')p.stl++;
   if(ev.type==='Block')p.blk++;
   if(ev.type==='Turnover')p.to++;
   if(ev.type==='Foul')p.pf++;
  }
  for(const p of players.values()){
   const overrides=g.boxOverrides?.[p.name]||{};
   for(const key of STAT_FIELDS)if(overrides[key]!==undefined&&overrides[key]!==null&&overrides[key]!==''&&Number.isFinite(Number(overrides[key])))
    p[key]=Math.max(0,Number(overrides[key]));
   p.reb=p.oreb+p.dreb;
   p.fgPct=reportPercent(p.fgm,p.fga);
   p.threePct=reportPercent(p.tpm,p.tpa);
   p.ftPct=reportPercent(p.ftm,p.fta);
  }
  const playerList=[...players.values()].sort((a,b)=>{
   const num=x=>String(x.jersey)==='00'?-1:/^\d+$/.test(String(x.jersey))?Number(x.jersey):Infinity;
   return num(a)-num(b)||a.name.localeCompare(b.name);
  });
  const totals={...Object.fromEntries(STAT_FIELDS.map(k=>[k,0])),reb:0};
  for(const p of playerList)for(const k of STAT_FIELDS)totals[k]+=p[k];
  totals.reb=totals.oreb+totals.dreb;
  // These two historical games did not track opponent turnovers, kills or charges.
  const historicalOpponentStatsUnknown=(g.date==='2026-12-04'&&/\bwewoka\b/i.test([g.opponent,g.label,g.note].join(' ')))||(g.date==='2026-12-05'&&/\bcarl\s+albert\b/i.test([g.opponent,g.label,g.note].join(' ')));
  const opponent={
   oreb:oppOreb,dreb:oppDreb,reb:oppOreb+oppDreb,to:historicalOpponentStatsUnknown?null:oppTo,kills:historicalOpponentStatsUnknown?null:oppKills,chargesTaken:historicalOpponentStatsUnknown?null:oppCharges,
   onFloor:(String(g.date||'')>='2026-12-10'||oppFloor>0)?oppFloor:null,
   fgm:oppFgm,fga:oppFga,tpm:oppTpm,tpa:oppTpa,ftm:oppFtm,fta:oppFta,
   // Previously, the box UI only logged opponent makes. A perfect 100%
   // with zero missed shots recorded could misleadingly represent partial data.
   shootingRecorded:oppMissedFg>0,
   fgPct:oppMissedFg>0?reportPercent(oppFgm,oppFga):null,
   efgPct:oppMissedFg>0&&oppFga>0?Number((100*(oppFgm+0.5*oppTpm)/oppFga).toFixed(1)):null,
   rawFgPct:reportPercent(oppFgm,oppFga)
  };
  const stats={
   pts:totals.pts,oreb:totals.oreb,dreb:totals.dreb,reb:totals.reb,ast:totals.ast,
   fgm:totals.fgm,fga:totals.fga,tpm:totals.tpm,tpa:totals.tpa,ftm:totals.ftm,fta:totals.fta,
   fgPct:reportPercent(totals.fgm,totals.fga),
   efgPct:totals.fga>0?Number((100*(totals.fgm+0.5*totals.tpm)/totals.fga).toFixed(1)):null,
   threePct:reportPercent(totals.tpm,totals.tpa),
   ftPct:reportPercent(totals.ftm,totals.fta),
   orebPct:oppDreb>0?reportPercent(totals.oreb,totals.oreb+oppDreb):null,
   drebPct:oppOreb>0?reportPercent(totals.dreb,totals.dreb+oppOreb):null,
   rebPct:opponent.reb>0?reportPercent(totals.reb,totals.reb+opponent.reb):null,
   astPct:reportPercent(totals.ast,totals.fgm)
  };
  const tags=[
   ...(room.coach?.[g.id]||[]),
   ...(g.events||[]).filter(e=>e.team==='Our Team'&&REPORT_TAGS.includes(e.type))
  ].filter(e=>e&&REPORT_TAGS.includes(e.type));
  const tagTotals=Object.fromEntries(REPORT_TAGS.map(type=>[type,tags.filter(t=>t.type===type).length]));
  const tagRows=[{name:'Team',counts:tagTotals,total:tags.length}];
  const override=g.finalScoreOverride||{};
  const score={
   our:override.our!=null&&override.our!==''?Number(override.our):ourScore,
   opp:override.opp!=null&&override.opp!==''?Number(override.opp):oppScore
  };
  output.push({
   id:g.id,date:String(g.date||''),opponentName:String(g.opponent||'Opponent'),
   ourName:String(g.ourName||g.rosterName||selectedSchool),label:String(g.label||''),
   status:String(g.status||'In progress'),note:String(g.note||''),
   score,players:playerList,totals:{...totals,...stats},opponent,coach:{rows:tagRows,totals:tagTotals,count:tags.length,floorTracked:String(g.date||'')>='2026-12-10'||tagTotals['On the Floor']>0},
   updatedAt:Number(g.updatedAt)||0
  });
 }
 output.sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt-a.updatedAt);
 return {team:selectedSchool,games:output,updatedAt:room.updatedAt};
}
function validShareKey(room,key){
 if(!room.reportKey||!key)return false;
 const expected=Buffer.from(room.reportKey),provided=Buffer.from(String(key));
 return expected.length===provided.length&&crypto.timingSafeEqual(expected,provided);
}

function auth(req,room,role,url){const key=(req.headers.authorization||'').replace(/^Bearer\s+/i,'')||url.searchParams.get('key')||'';if(!key)return false;const expected=role==='box'?room.boxKey:role==='coach'?room.coachKey:'';try{return key.length===expected.length && crypto.timingSafeEqual(Buffer.from(key),Buffer.from(expected));}catch{return false;}}
function readJson(req){return new Promise((resolve,reject)=>{let size=0;let body='';req.on('data',part=>{size+=part.length;if(size>3_000_000){reject(new Error('Request too large'));req.destroy();return;}body+=part;});req.on('end',()=>{try{resolve(JSON.parse(body||'{}'));}catch{reject(new Error('Invalid JSON'));}});req.on('error',reject);});}
const err=(res,status,msg)=>json(res,status,{error:msg});
async function api(req,res,url){
 if(url.pathname==='/api/rooms'&&req.method==='POST'){
  const b=await readJson(req);if(!b.box||typeof b.box!=='object')return err(res,400,'Missing game data');
  const setupKey=process.env.ADMIN_SETUP_KEY||'';
  if(setupKey){
   const provided=String(req.headers['x-admin-setup-key']||'');
   if(!provided||provided.length!==setupKey.length||!crypto.timingSafeEqual(Buffer.from(provided),Buffer.from(setupKey)))return err(res,403,'Owner setup code required');
  }
  let id;do{id=crypto.randomBytes(8).toString('hex');}while(rooms[id]);
  normalizeVarsityGames(b.box);rooms[id]={boxKey:token(),coachKey:token(),box:b.box,coach:{},support:{},revision:1,createdAt:Date.now(),updatedAt:Date.now()};await save();
  return json(res,201,{room:id,boxKey:rooms[id].boxKey,coachKey:rooms[id].coachKey});
 }
 const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{16})(?:\/(state|box|coach|stream|coach-event|support|support-event|report|share-report|review|film)(?:\/([^/]+))?)?$/);
 if(!match)return err(res,404,'Not found');
 const [_,id,action='state',eventId] = match;const room=rooms[id];if(!room)return err(res,404,'Session not found');
 if(action==='report'&&req.method==='GET'){
  if(!validShareKey(room,url.searchParams.get('key')))return err(res,403,'Invalid or expired report link');
  return json(res,200,buildReport(room));
 }
 const role=auth(req,room,'box',url)?'box':auth(req,room,'coach',url)?'coach':null;
 if(!role)return err(res,403,'Invalid or missing invite link');
 if(action==='share-report'&&req.method==='POST'){
  if(role!=='box')return err(res,403,'Only the box-score operator can share reports');
  const b=await readJson(req);
  if(!room.reportKey||b.rotate===true){room.reportKey=token();await save();}
  return json(res,200,{reportKey:room.reportKey});
 }
 // Only the box operator can access film. Keep this record out of live
 // snapshots, public reports, season aggregates and the Hudl audit store.
 if(action==='film'){
  if(role!=='box')return err(res,403,'Only the box-score operator can access film');
  const games=(room.box?.season||[]).filter(g=>g&&typeof g.id==='string');
  if(!eventId&&req.method==='GET'){
   return json(res,200,{games:games.map(g=>({
    id:g.id,date:g.date,opponent:g.opponent,rosterName:g.rosterName,
    roster:(g.roster||[]).map(p=>p.slice(0,3)),defaultDnp:filmDefaults(g),
    url:room.review?.[g.id]?.hudlUrl||'',saved:!!room.film?.[g.id]
   }))});
  }
  const gid=decodeURIComponent(eventId||'');
  if(!gid||gid.length>120||Object.hasOwn(Object.prototype,gid)||gid==='prototype'||!games.some(g=>g.id===gid))
   return err(res,404,'Select a saved game');
  if(req.method==='GET')return json(res,200,room.film?.[gid]||{revision:0,draft:null});
  if(req.method!=='PUT')return err(res,405,'Unsupported film action');
  const {validate}=await import('./public/film-stats.mjs');
  const b=await readJson(req),d=b.draft;
  const isRow=e=>e&&typeof e==='object'&&['us','opp','unknown'].includes(e.side)&&
   ['ai','film','scoreboard'].includes(e.origin)&&(e.at===null||Number.isFinite(e.at)&&e.at>=0)&&
   (e.q===null||Number.isInteger(e.q))&&(e.left===null||Number.isInteger(e.left))&&
   ['note','n','a','kind'].every(k=>typeof e[k]==='string'&&e[k].length<160)&&
   Object.keys(e).every(k=>['q','left','kind','side','at','origin','note','n','a'].includes(k));
  if(!d||!Array.isArray(d.rows)||!Array.isArray(d.pending)||d.rows.length+d.pending.length>4000||
    !['','white','navy','dark','light','gold','blue','black'].includes(d.color)||
    (d.dnp!==undefined&&(!Array.isArray(d.dnp)||d.dnp.length>110||!d.dnp.every(n=>typeof n==='string'&&/^\d{1,2}$/.test(n))||new Set(d.dnp).size!==d.dnp.length))||
    (d.fullGame!==undefined&&typeof d.fullGame!=='boolean')||
    !d.rows.every(e=>isRow(e)&&!validate(e))||!d.pending.every(isRow)||
    JSON.stringify(d).length>800000)return err(res,400,'Invalid film data');
  room.film||={};
  const revision=room.film[gid]?.revision||0;
  if(b.revision!==revision)return err(res,409,'A newer film review is saved. Export this copy before reloading the saved review.');
  room.film[gid]={revision:revision+1,draft:{rows:d.rows,pending:d.pending,color:d.color,dnp:d.dnp,fullGame:d.fullGame}};
  await save();
  return json(res,200,{revision:revision+1});
 }
 if(action==='review'&&req.method==='GET'){
  if(role!=='box')return err(res,403,'Only the box-score operator can review game film');
  return json(res,200,{games:room.review||{}});
 }
 if(action==='review'&&req.method==='PATCH'){
  if(role!=='box')return err(res,403,'Only the box-score operator can review game film');
  const b=await readJson(req);
  const gameId=String(b.gameId||'').slice(0,120);
  const isKnown=gameId&&(room.box?.activeGameId===gameId||
   (room.box?.season||[]).some(g=>g.id===gameId));
  if(!isKnown)return err(res,404,'Unknown game');
  room.review ||= {};
  const record=room.review[gameId] ||= {hudlUrl:'',entries:{}};
  if(b.action==='hudl'){
   const urlText=String(b.url||'').trim();
   if(urlText.length>1000)return err(res,400,'Film link is too long');
   if(urlText){
    let u;try{u=new URL(urlText)}catch{return err(res,400,'Use the full HTTPS link copied from Hudl')}
    if(u.protocol!=='https:'||!u.hostname)return err(res,400,'Film link must start with https://');
   }
   record.hudlUrl=urlText;
  }else if(b.action==='event'){
   const kind=String(b.kind||''),eventId=String(b.eventId??'');
   const key=kind+':'+eventId;
   if(!['box','support','coach'].includes(kind)||!eventId||eventId.length>140)return err(res,400,'Invalid review entry');
   const sources=kind==='box'?[
    ...(room.box?.activeGameId===gameId?room.box?.events||[]:[]),
    ...((room.box?.season||[]).find(g=>g.id===gameId)?.events||[])
   ]:kind==='support'?(room.support?.[gameId]||[]):(room.coach?.[gameId]||[]);
   if(!sources.some(e=>String(e.id)===eventId&&(kind!=='box'||e.source!=='coach-support')))return err(res,404,'Play not found');
   const status=String(b.status||'unreviewed');
   const note=String(b.note||'').slice(0,400);
   if(!['unreviewed','verified','flagged'].includes(status))return err(res,400,'Unknown review status');
   if(status==='unreviewed'&&!note)delete record.entries[key];
   else record.entries[key]={status,note,updatedAt:Date.now()};
  }else return err(res,400,'Unknown review action');
  await bump(id);
  return json(res,200,{revision:room.revision});
 }

 if(action==='state'&&req.method==='GET')return json(res,200,{revision:room.revision,box:room.box,coach:room.coach,support:room.support||{},role});
 if(action==='stream'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
  res.write(`data: ${JSON.stringify({revision:room.revision})}\n\n`);
  let group=subscribers.get(id);if(!group){group=new Set();subscribers.set(id,group);}group.add(res);
  const keep=setInterval(()=>{try{res.write(': keepalive\n\n')}catch{}},15000);
  req.on('close',()=>{clearInterval(keep);group.delete(res);});return;
 }
 if(action==='box'&&req.method==='PUT'){
  if(role!=='box')return err(res,403,'Only the box-score operator can update game data');
  const b=await readJson(req);if(!b.box||typeof b.box!=='object')return err(res,400,'Invalid game data');
  // A tab open before a film replacement can still hold the previous live snapshot.
  const prior=room.filmReplacement?.game;
  if(prior){
   const stale=arr=>Array.isArray(arr)&&arr.some(e=>oldIds.has(e.id))&&!arr.some(e=>e.source==='film-review');
   const oldIds=new Set(prior.events.map(e=>e.id));
   if(stale(b.box.season?.find(g=>g.id===prior.id)?.events)||b.box.activeGameId===prior.id&&stale(b.box.events))
    return err(res,409,'Film box score updated. Refresh this tab before saving.');
  }
  // Refuse a stale or partner-only snapshot that would erase an existing game’s box plays.
  const ownerCount=arr=>(arr||[]).filter(e=>e&&e.source!=='coach-support').length;
  const snapshots=box=>{const m=new Map((box?.season||[]).map(g=>[g.id,ownerCount(g.events)]));if(box?.activeGameId)m.set(box.activeGameId,ownerCount(box.events));return m;};
  const before=snapshots(room.box),after=snapshots(b.box);
  for(const [gid,n] of before)if(n>=10&&after.has(gid)&&after.get(gid)===0)return err(res,409,'Protected saved game: upload would erase all recorded box-score plays. Use game recovery instead.');
  normalizeVarsityGames(b.box);invalidateEditedFilmReviews(room,b.box);room.box=b.box;await bump(id);return json(res,200,{revision:room.revision});
 }
 if(action==='support'&&req.method==='POST'){
  if(role!=='coach')return err(res,403,'Only the coach operator can add supported box-score events');
  const b=await readJson(req),e=supportEvent(b.event,room);
  if(!e)return err(res,400,'Invalid support event or wrong active game');
  room.support ||= {};
  room.support[e.gameId] ||= [];
  if(!room.support[e.gameId].some(x=>x.id===e.id)){room.support[e.gameId].push(e);await bump(id);}
  return json(res,200,{revision:room.revision});
 }
 if(action==='support-event'&&req.method==='DELETE'){
  if(role!=='coach'&&role!=='box')return err(res,403,'A live game operator is required to delete support events');
  const b=await readJson(req),gameId=String(b.gameId||'');
  room.support ||= {};
  if(!Array.isArray(room.support[gameId]))return err(res,404,'No support events for this game');
  const before=room.support[gameId].length;
  room.support[gameId]=room.support[gameId].filter(e=>e.id!==eventId);
  if(room.support[gameId].length!==before){delete room.review?.[gameId]?.entries?.['support:'+eventId];await bump(id);}
  return json(res,200,{revision:room.revision});
 }
 if(action==='coach'&&req.method==='POST'){
  if(role!=='coach')return err(res,403,'Only the coach operator can record coaching tags');
  const b=await readJson(req);const e=sanitizeEvent(b.event);
  if(!e||!e.id||!e.gameId||!ALLOWED.has(e.type))return err(res,400,'Invalid coach event');
  e.player='Team';
  const known=(room.box.activeGameId===e.gameId)||(Array.isArray(room.box.season)&&room.box.season.some(g=>g.id===e.gameId));
  if(!known)return err(res,409,'The active game changed. Please refresh.');
  if(!room.coach[e.gameId])room.coach[e.gameId]=[];
  if(!room.coach[e.gameId].some(x=>x.id===e.id)){room.coach[e.gameId].push(e);await bump(id);}
  return json(res,200,{revision:room.revision});
 }
 if(action==='coach-event'&&req.method==='DELETE'){
  if(role!=='coach'&&role!=='box')return err(res,403,'A live game operator is required to delete coach tags');
  const b=await readJson(req);const gameId=String(b.gameId||'');
  if(!room.coach[gameId])return err(res,404,'No coach events for game');
  const before=room.coach[gameId].length;
  room.coach[gameId]=room.coach[gameId].filter(e=>e.id!==eventId);
  if(before!==room.coach[gameId].length){delete room.review?.[gameId]?.entries?.['coach:'+eventId];await bump(id);}
  return json(res,200,{revision:room.revision});
 }
 return err(res,405,'Unsupported action');
}
function serve(req,res,url){let pathname;
 try{pathname=decodeURIComponent(url.pathname);}catch{return err(res,400,'Invalid path');}
 if(pathname==='/')pathname='/index.html';
 const file=path.resolve(ROOT,'.'+pathname);
 if(!file.startsWith(ROOT+path.sep))return err(res,403,'Forbidden');
 if(pathname==='/film-inference.mjs'){
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'wasm-unsafe-eval' https://cdn.jsdelivr.net blob:; worker-src blob:; connect-src https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co blob:");
 }
 const types={'.mjs':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
 fs.readFile(file,(e,bytes)=>{if(e)return err(res,404,'File not found');res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);});
}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);
 if(url.pathname.startsWith('/api/'))api(req,res,url).catch(e=>{console.error('API error',e);if(!res.headersSent)err(res,500,e.message)});
 else if(req.method==='GET'||req.method==='HEAD')serve(req,res,url);else err(res,405,'Method not allowed');
});
// One approved, private film replacement. No HTTP import or client-supplied data.
function stageFilm(state,packed){
 const data=JSON.parse(require('node:zlib').gunzipSync(Buffer.from(packed,'base64'),{maxOutputLength:500000}));
 const targets=[];
 for(const r of Object.values(state))for(const g of r.box?.season||[]){
  if(g.date===data.date&&g.opponent===data.opp&&isHeritageRoster(g.rosterName)&&filmDefaults(g).length)targets.push([r,g]);
 }
 if(targets.length!==1)throw Error('matches '+targets.length);
 const [r,g]=targets[0],b=r.box,id=g.id,active=b.activeGameId===id;
 if(r.filmReplacement)return false;
 if(!id||b.season.filter(x=>x.id===id||x.date===g.date&&x.opponent===g.opponent).length!==1)throw Error('duplicate');
 const tags=r.coach?.[id]||[],support=r.support?.[id]||[];
 const counts=['Charge Taken','On the Floor','Kill'].map(t=>tags.filter(e=>e.type===t).length);
 if(tags.length!==7||counts.join()!=='1,4,2')throw Error('partner counts '+counts.join());
 if(g.status==='Final'||g.events.length>220||active&&b.events.length>220)throw Error('game changed');
 const lookup=new Map(g.roster.map(p=>[String(p[1]),p[0]]));
 const player=n=>{
  if(!Object.hasOwn(data.ticks,n)||!lookup.get(n)||g.roster.filter(p=>String(p[1])===n).length!==1)throw Error('roster mismatch');
  return lookup.get(n);
 };
 const t0=Math.min(...g.events.map(e=>Number(e.ts)||Number(e.id)).filter(t=>t>1e12),...tags.map(t=>t.ts));
 if(!Number.isFinite(t0))throw Error('timeline');
 const rows=data.events.map(({sec,...e},i)=>{
  const assistPlayer=e.assistPlayer?player(e.assistPlayer):'';
  return {...e,id:'film-'+id+'-'+i,gameId:id,date:g.date,ts:t0+1000*(sec-data.events[0].sec)+i,
   source:'film-review',player:['Opponent','Team'].includes(e.player)?e.player:player(e.player),assistPlayer,related:assistPlayer,detail:'',tag:''};
 });
 const lineups=data.lineups.map(l=>({...l,players:l.players.map(player)}));
 const roster=g.roster.map(p=>{const row=p.slice();row[4]=(data.ticks[p[1]]||0)/600;row[5]=lineups[0].players.includes(p[0]);return row;});
 const before={game:g,coach:tags,support,review:r.review?.[id],active:active?{events:b.events,roster:b.roster,lineups:b.lineups,boxOverrides:b.boxOverrides,finalScoreOverride:b.finalScoreOverride,status:b.activeGameStatus,note:b.resultNote,setup:b.setup}:null};
 r.filmReplacement=structuredClone(before);
 const changes={events:rows,lineups,roster,boxOverrides:{},finalScoreOverride:{our:null,opp:null}};
 Object.assign(g,changes,{score:data.score,status:'Final',note:[g.note,data.note].filter(Boolean).join(' · '),updatedAt:Date.now()});
 if(active)Object.assign(b,structuredClone(changes),{activeGameStatus:g.status,resultNote:g.note});
 (r.support||={})[id]=[];
 if(r.review?.[id])r.review[id].entries={};
 r.revision=(r.revision||0)+1;r.updatedAt=Date.now();
 return true;
}
function verifyFilm(state){
 const rs=Object.values(state).filter(r=>r.filmReplacement);
 if(rs.length!==1)throw Error('backup count');
 const r=rs[0],id=r.filmReplacement.game.id;
 const saved=r.box.season.filter(g=>g.id===id);
 const games=buildReport(r).games.filter(g=>g.id===id);
 if(saved.length!==1||games.length!==1||games[0].status!=='Final')throw Error('season');
 const g=games[0],a=g.totals,o=g.opponent,c=g.coach.totals;
 const values=[g.score.our,g.score.opp,a.pts,a.fgm,a.fga,a.tpm,a.tpa,a.ftm,a.fta,a.reb,a.ast,a.stl,a.blk,a.to,a.pf,c.Kill,c['Charge Taken'],c['On the Floor'],o.reb,o.to,o.kills,o.chargesTaken,o.onFloor];
 if(values.join()!=='57,71,57,20,61,7,29,10,13,29,7,10,4,18,15,6,1,6,30,17,7,4,1')throw Error('totals '+values.join());
 return 'one final, backup retained, totals '+values.join();
}
async function replaceFilm(){
 const packed=process.env.FILM_REPLACEMENT_V1;
 if(!pool||!packed)return;
 const next=structuredClone(rooms);
 if(!stageFilm(next,packed)){console.log('Film result already saved');return;}
 verifyFilm(next);
 const result=await pool.query("UPDATE courtside_state SET state=$1::jsonb WHERE id='all_rooms' AND state=$2::jsonb RETURNING state",[JSON.stringify(next),JSON.stringify(rooms)]);
 if(result.rowCount!==1)throw Error('concurrent save');
 rooms=result.rows[0].state;
 console.log('Film result '+verifyFilm(rooms));
}

async function boot(){
 if(cloud){
  const {Pool}=require('pg');
  pool=new Pool({connectionString:process.env.DATABASE_URL,max:5});
  await pool.query('CREATE TABLE IF NOT EXISTS courtside_state (id TEXT PRIMARY KEY, state JSONB NOT NULL)');
  const result=await pool.query('SELECT state FROM courtside_state WHERE id=$1',['all_rooms']);
  rooms=result.rows[0]?.state||{};
  console.log('Connected to persistent PostgreSQL storage.');
 }else{
  if(process.env.NODE_ENV==='production')throw new Error('DATABASE_URL is required when hosted: local files are not persistent on many cloud services.');
  fs.mkdirSync(DATA_DIR,{recursive:true});
  try{rooms=JSON.parse(fs.readFileSync(STORE,'utf8'));}catch(err){if(err.code!=='ENOENT')console.warn('Cannot load sessions:',err.message);}
  console.log('Using local JSON storage (development only).');
 }
 // Apply a one-time, idempotent roster update to previously saved rooms.
 // Revision bump makes all connected devices refresh without modifying events.
 let migrated=0;
 for(const [id,room] of Object.entries(rooms)){
  if(normalizeVarsityGames(room.box)){
   room.revision=(room.revision||0)+1;
   room.updatedAt=Date.now();
   migrated++;
  }
 }
 if(migrated){await save();console.log('Updated varsity rosters for '+migrated+' shared session(s).');}
 if(process.env.NODE_ENV==='production'&&!process.env.ADMIN_SETUP_KEY)throw new Error('ADMIN_SETUP_KEY must be set in production.');
 try{await replaceFilm();}catch(e){console.warn('Film result skipped',e.message.slice(0,100));}
 server.listen(PORT,'0.0.0.0',()=>console.log(`Courtside shared server running on port ${PORT}`));
}
boot().catch(e=>{console.error('Startup failed:',e.message);process.exit(1);});