// The URL fragment opens a private broadcast review, including optional film observations.
// No credentials, live events or provider tags are fetched here.
export function sameVideo(a,b){
 try{
  const video=s=>{
   const u=new URL(s);
   return u.hostname==='app.hudl.com'&&u.protocol==='https:'&&u.searchParams.get('v');
  };
  return !!video(a)&&video(a)===video(b);
 }catch{return false;}
}
export async function readCheckpoints(){
 const fromLink=location.hash.startsWith('#film-review=')?location.hash.slice(13):'';
 const keyName='hhScoreCheckpoints-v1';
 let token=fromLink;
 if(!token)try{token=localStorage.getItem(keyName);}catch{}
 if(!token)return {};
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Invalid film link.');
 const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('raw',decode(token),'AES-GCM',false,['decrypt']);
 const r=await fetch(new URL('./film-score.dat',import.meta.url),{cache:'no-store'});
 if(!r.ok)throw Error('Film checkpoints unavailable.');
 const data=decode(await r.text());
 const opened=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));
 const review=JSON.parse(new TextDecoder().decode(opened));
 if(fromLink)try{
  localStorage.setItem(keyName,token);
  history.replaceState(history.state,'',location.pathname+location.search+'#film-review');
 }catch{}
 return {review,focus:!!fromLink};
}
export function scoring(periods){
 const quarters=periods.map(([a,b],i)=>[a-(periods[i-1]?.[0]||0),b-(periods[i-1]?.[1]||0)]);
 return [...quarters,periods.at(-1)];
}
