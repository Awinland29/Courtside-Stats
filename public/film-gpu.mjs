// A separate worker has no access to the page DOM, its URL fragment or localStorage.
// Only send the sheet for this window, jersey numbers, uniform color and instructions.
export async function gpuReady(){
 try{
  if(typeof Worker==='undefined'||!navigator.gpu)return false;
  const adapter=await navigator.gpu.requestAdapter();
  return !!adapter?.features.has('shader-f16');
 }catch{return false;}
}
export async function startGPU(signal,notify){
 signal.throwIfAborted();
 const worker=new Worker(new URL('./film-inference.mjs',import.meta.url),{type:'module',credentials:'omit'});
 let pending,stopped=false;
 const destroy=()=>{
  if(stopped)return;
  stopped=true;signal.removeEventListener('abort',destroy);worker.terminate();
  pending?.reject(signal.reason||Error('Local player scan stopped.'));
 };
 signal.addEventListener('abort',destroy,{once:true});
 worker.onerror=()=>{pending?.reject(Error('Could not load local AI. Check browser and school network settings.'));destroy();};
 worker.onmessage=({data})=>{
  if(data.status){notify(data.status);return;}
  if(data.error)pending?.reject(Error(data.error));
  else pending?.resolve(data.result);
  pending=null;
 };
 function request(message,transfer=[]){
  signal.throwIfAborted();
  if(stopped||pending)throw Error('Local model unavailable. Restart the scan.');
  return new Promise((resolve,reject)=>{
   pending={resolve,reject};
   worker.postMessage(message,transfer);
  });
 }
 try{await request({init:true});}catch(e){destroy();throw e;}
 return {destroy,async infer(canvas,instruction){
  const {width,height}=canvas;
  const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
  return request({width,height,pixels,instruction},[pixels.buffer]);
 }};
}
