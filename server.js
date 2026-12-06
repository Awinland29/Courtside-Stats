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
function sanitizeEvent(e){if(!e || typeof e!=='object')return null;const trim=(v,max=180)=>String(v??'').slice(0,max);return {id:trim(e.id,120),gameId:trim(e.gameId,120),ts:Number(e.ts)||Date.now(),date:trim(e.date,30),period:trim(e.period,20),clock:trim(e.clock,20),player:trim(e.player,120),type:trim(e.type,50),related:trim(e.related,120),detail:trim(e.detail,250),notes:trim(e.notes,300)};}
const ALLOWED=new Set(['Missed Open Pass','Kill','Gap','Tag','Deflection','Charge Taken','Box Out','Contested Shot','Screen Assist','Potential Assist','Forced Pickup','Paint Touch','Other']);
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
 'Opponent 3PT Made':{team:'Opponent',points:3,needsPlayer:false}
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
  rooms[id]={boxKey:token(),coachKey:token(),box:b.box,coach:{},support:{},revision:1,createdAt:Date.now(),updatedAt:Date.now()};await save();
  return json(res,201,{room:id,boxKey:rooms[id].boxKey,coachKey:rooms[id].coachKey});
 }
 const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{16})(?:\/(state|box|coach|stream|coach-event|support|support-event)(?:\/([^/]+))?)?$/);
 if(!match)return err(res,404,'Not found');
 const [_,id,action='state',eventId] = match;const room=rooms[id];if(!room)return err(res,404,'Session not found');
 const role=auth(req,room,'box',url)?'box':auth(req,room,'coach',url)?'coach':null;
 if(!role)return err(res,403,'Invalid or missing invite link');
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
  room.box=b.box;await bump(id);return json(res,200,{revision:room.revision});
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
  if(room.support[gameId].length!==before)await bump(id);
  return json(res,200,{revision:room.revision});
 }
 if(action==='coach'&&req.method==='POST'){
  if(role!=='coach')return err(res,403,'Only the coach operator can record coaching tags');
  const b=await readJson(req);const e=sanitizeEvent(b.event);
  if(!e||!e.id||!e.gameId||!ALLOWED.has(e.type))return err(res,400,'Invalid coach event');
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
  if(before!==room.coach[gameId].length)await bump(id);
  return json(res,200,{revision:room.revision});
 }
 return err(res,405,'Unsupported action');
}
function serve(req,res,url){let pathname;
 try{pathname=decodeURIComponent(url.pathname);}catch{return err(res,400,'Invalid path');}
 if(pathname==='/')pathname='/index.html';
 const file=path.resolve(ROOT,'.'+pathname);
 if(!file.startsWith(ROOT+path.sep))return err(res,403,'Forbidden');
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
 fs.readFile(file,(e,bytes)=>{if(e)return err(res,404,'File not found');res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);});
}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);
 if(url.pathname.startsWith('/api/'))api(req,res,url).catch(e=>{console.error('API error',e);if(!res.headersSent)err(res,500,e.message)});
 else if(req.method==='GET'||req.method==='HEAD')serve(req,res,url);else err(res,405,'Method not allowed');
});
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
 if(process.env.NODE_ENV==='production'&&!process.env.ADMIN_SETUP_KEY)throw new Error('ADMIN_SETUP_KEY must be set in production.');
 server.listen(PORT,'0.0.0.0',()=>console.log(`Courtside shared server running on port ${PORT}`));
}
boot().catch(e=>{console.error('Startup failed:',e.message);process.exit(1);});