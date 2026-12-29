let engine,ready;
const MODEL_CACHE='bandstudio-models-v1';
const fallback={id:'onnx-wasm',label:'CPU ONNX',size_mb:172,stems:['drums','bass','other','vocals'],download_url:'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx'};
const onnxGPU={...fallback,id:'onnx-gpu',label:'ONNX GPU'};
async function hasGPU(){try{return !!(self.navigator.gpu&&await self.navigator.gpu.requestAdapter());}catch{return false;}}
async function getCatalog(){if(!await hasGPU())return [fallback];try{const models=await init();return [fallback,onnxGPU,...models];}catch{return [fallback,onnxGPU];}}
async function init(){
 if(!ready)ready=(async()=>{engine=await import('../vendor/demucs/demucs_wasm.js');await engine.default(new URL('../vendor/demucs/demucs_wasm_bg.wasm',import.meta.url));return engine.get_model_registry();})();
 return ready;
}
function notify(stage,detail,fraction){self.postMessage({type:'progress',stage,detail,fraction});}
async function weights(model){
 const url=model.download_url;
 let cache;try{cache=await caches.open(MODEL_CACHE);const hit=await cache.match(url);if(hit){notify('Modèle en cache','Préparation du moteur',1);return new Uint8Array(await hit.arrayBuffer());}}catch{}
 notify('Téléchargement du modèle',model.label,0);
 const res=await fetch(url);if(!res.ok)throw new Error('Téléchargement du modèle impossible (HTTP '+res.status+')');
 const length=Number(res.headers.get('content-length'));let arr,total=0;
 // Preallocate only when length is known; avoid a second full copy on iOS.
 if(res.body&&Number.isSafeInteger(length)&&length>0&&length<600*1024*1024){
  arr=new Uint8Array(length);const reader=res.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;if(total+value.length>arr.length)throw Error('Taille de modèle inattendue');arr.set(value,total);total+=value.length;notify('Téléchargement du modèle',(total/1048576).toFixed(1)+' Mo reçus',total/length);}
  if(total!==length)throw Error('Téléchargement du modèle incomplet. Réessaie avec une connexion stable.');
 }else{arr=new Uint8Array(await res.arrayBuffer());notify('Téléchargement du modèle',(arr.length/1048576).toFixed(1)+' Mo reçus',1);}
 if(!model.id.startsWith('onnx-')){const validation=engine.validate_model_weights(arr,model.id);if(!validation.valid)throw new Error('Modèle invalide : '+(validation.error||'poids incompatibles'));}
 if(cache){try{notify('Mise en cache','Enregistrement du modèle sur cet appareil',1);await cache.put(url,new Response(arr,{headers:{'Content-Type':'application/octet-stream'}}));}catch{}}
 return arr;
}
self.onmessage=async({data})=>{
 try{
  if(data.type==='catalog'){self.postMessage({type:'catalog',models:await getCatalog()});return;}
  if(data.type!=='separate')return;
  const model=data.model;
  if(!model||!model.id)throw Error('Modèle inconnu');
  const onnx=model.id.startsWith('onnx-');
  if(!onnx){if(!await hasGPU())throw Error('WebGPU indisponible sur cet appareil. Utilise le mode CPU.');await init();}
  const gpu=model.id==='onnx-gpu';
  if(gpu&&!await hasGPU())throw Error('WebGPU indisponible.');
  let bytes=await weights(model);
  if(onnx){
   notify('Initialisation IA',gpu?'Préparation de ONNX WebGPU':'Préparation de ONNX WebAssembly');
   const ort=gpu?await import('../vendor/onnx/ort.webgpu.min.mjs'):await import('../vendor/onnx/ort.wasm.min.mjs');
   const {DemucsProcessor}=await import('../vendor/onnx/processor.js');
   ort.env.wasm.numThreads=1;
   ort.env.wasm.wasmPaths=new URL('../vendor/onnx/',import.meta.url).href;
   const processor=new DemucsProcessor({ort,sessionOptions:{executionProviders:gpu?['webgpu','wasm']:['wasm'],enableCpuMemArena:false,enableMemPattern:false},onProgress:({progress,currentSegment,totalSegments})=>notify(gpu?'Séparation GPU':'Séparation CPU',currentSegment+' / '+totalSegments+' segments',progress),onLog:()=>{}});
   await processor.loadModel(bytes.buffer);bytes=null;
   notify(gpu?'Séparation GPU':'Séparation CPU','Modèle chargé. Calcul du premier segment…');
   const output=await processor.separate(data.left,data.right);
   const names=model.stems,samples=data.left.length,audio=new Float32Array(names.length*2*samples);
   for(let i=0;i<names.length;i++){const t=output[names[i]];audio.set(t.left.subarray(0,samples),i*2*samples);audio.set(t.right.subarray(0,samples),(i*2+1)*samples);}
   self.postMessage({type:'result',names,samples,audio},[audio.buffer]);return;
  }
  notify('Séparation IA','Calcul local en cours…',undefined);
  const result=await engine.separate(bytes,model.id,model.stems,data.left,data.right,data.sampleRate,event=>{
    const msg=event?.message||event?.stage||event?.type||'Calcul des pistes';
    const ratio=typeof event?.progress==='number'&&event.progress>=0&&event.progress<=1?event.progress:undefined;
    notify('Séparation IA',String(msg),ratio);
  });
  const names=result.stem_names(),samples=result.n_samples,count=result.num_stems,audio=result.take_audio();
  if(count!==names.length||audio.length!==count*2*samples)throw new Error('Sortie de séparation incompatible');
  self.postMessage({type:'result',names,samples,audio},[audio.buffer]);
 }catch(e){self.postMessage({type:'error',message:(data.model?.label?data.model.label+' : ':'')+(e?.message||String(e))});}
};
