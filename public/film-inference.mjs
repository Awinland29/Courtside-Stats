// The optional model is downloaded only when a user starts a WebGPU scan.
let model,processor,RawImage;
const id='huggingworld/Qwen3.5-2B-ONNX';
async function init(){
 const lib=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0');
 lib.env.allowLocalModels=false;
 lib.env.backends.onnx.wasm.numThreads=1;
 RawImage=lib.RawImage;
 const progress_callback=event=>{
  if(event.status==='progress'&&Number.isFinite(event.progress))
   postMessage({status:'Loading local AI · '+event.file.split('/').pop()+' '+Math.floor(event.progress)+'%'});
 };
 processor=await lib.AutoProcessor.from_pretrained(id,{progress_callback});
 model=await lib.Qwen3_5ForConditionalGeneration.from_pretrained(id,{
  device:'webgpu',dtype:{embed_tokens:'q4',vision_encoder:'fp16',decoder_model_merged:'q4'},progress_callback
 });
}
async function infer({pixels,width,height,instruction}){
 const image=new RawImage(pixels,width,height,4).rgb();
 const text=processor.apply_chat_template([{role:'user',content:[
  {type:'image'},{type:'text',text:instruction}
 ]}],{add_generation_prompt:true,enable_thinking:false,tokenize:false});
 const inputs=await processor(text,image);
 const tokens=await model.generate({...inputs,do_sample:false,max_new_tokens:512});
 return processor.batch_decode(tokens.slice(null,[inputs.input_ids.dims.at(-1),null]),{skip_special_tokens:true})[0];
}
self.onmessage=async({data})=>{
 try{
  if(data.init){await init();postMessage({result:true});}
  else postMessage({result:await infer(data)});
 }catch{
  postMessage({error:data.init?'Could not load the WebGPU model. Check available memory and access to Hugging Face and jsDelivr.':'Local AI could not process this clip. Retry with other apps closed or review manually.'});
 }
};
