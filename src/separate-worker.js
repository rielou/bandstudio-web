let engine,ready;
const MODEL_CACHE='bandstudio-models-v1';
const fallback={id:'onnx-wasm',label:'Compatibilité CPU (lent)',size_mb:172,stems:['drums','bass','other','vocals'],download_url:'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx'};
async function getCatalog(){if(!self.navigator.gpu)return [fallback];try{const models=await init();return [...models,fallback];}catch{return [fallback];}}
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
 const length=Number(res.headers.get('content-length')),chunks=[];let total=0;
 if(res.body){const reader=res.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);total+=value.length;notify('Téléchargement du modèle',(total/1048576).toFixed(1)+' Mo reçus',length?total/length:undefined);}}
 else{const a=new Uint8Array(await res.arrayBuffer());chunks.push(a);total=a.length;}
 const arr=new Uint8Array(total);let offset=0;for(const c of chunks){arr.set(c,offset);offset+=c.length;}chunks.length=0;
 if(model.id!==fallback.id){const validation=engine.validate_model_weights(arr,model.id);if(!validation.valid)throw new Error('Modèle invalide : '+(validation.error||'poids incompatibles'));}
 if(cache){try{await cache.put(url,new Response(arr,{headers:{'Content-Type':'application/octet-stream'}}));}catch{}}
 return arr;
}
self.onmessage=async({data})=>{
 try{
  const catalog=await getCatalog();
  if(data.type==='catalog'){self.postMessage({type:'catalog',models:catalog});return;}
  if(data.type!=='separate')return;
  const model=catalog.find(m=>m.id===data.modelId);if(!model)throw new Error('Modèle inconnu');
  const bytes=await weights(model);notify('Séparation IA','Calcul local en cours…',undefined);
  if(model.id===fallback.id){
   const ort=await import('../vendor/onnx/ort.wasm.min.mjs');
   const {DemucsProcessor}=await import('../vendor/onnx/processor.js');
   ort.env.wasm.numThreads=1;
   ort.env.wasm.wasmPaths=new URL('../vendor/onnx/',import.meta.url).href;
   const processor=new DemucsProcessor({ort,sessionOptions:{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false},onProgress:({progress,currentSegment,totalSegments})=>notify('Séparation CPU',currentSegment+' / '+totalSegments+' segments',progress),onLog:()=>{}});
   await processor.loadModel(bytes.buffer);
   const output=await processor.separate(data.left,data.right);
   const names=model.stems,samples=data.left.length,audio=new Float32Array(names.length*2*samples);
   for(let i=0;i<names.length;i++){const t=output[names[i]];audio.set(t.left.subarray(0,samples),i*2*samples);audio.set(t.right.subarray(0,samples),(i*2+1)*samples);}
   self.postMessage({type:'result',names,samples,audio},[audio.buffer]);return;
  }
  const result=await engine.separate(bytes,model.id,model.stems,data.left,data.right,data.sampleRate,event=>{
    // Different Demucs events expose different fields; avoid displaying fabricated percentages.
    const msg=event?.message||event?.stage||event?.type||'Calcul des pistes';
    const ratio=typeof event?.progress==='number'&&event.progress>=0&&event.progress<=1?event.progress:undefined;
    notify('Séparation IA',String(msg),ratio);
  });
  const names=result.stem_names(),samples=result.n_samples,count=result.num_stems,audio=result.take_audio();
  if(count!==names.length||audio.length!==count*2*samples)throw new Error('Sortie de séparation incompatible');
  self.postMessage({type:'result',names,samples,audio},[audio.buffer]);
 }catch(e){self.postMessage({type:'error',message:e?.message||String(e)});}
};
