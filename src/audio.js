export const SR=44100;
let ctx;
export function context(){if(!ctx||ctx.state==='closed'){const C=window.AudioContext||window.webkitAudioContext;try{ctx=new C({sampleRate:SR});}catch{ctx=new C();}}return ctx;}
function decodeWith(decoder,data){return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('Le décodage de l’extrait a expiré.')),12000);
 const done=b=>{clearTimeout(timer);b?resolve(b):reject(Error('Le décodeur n’a renvoyé aucun audio.'));};
 const failed=e=>{clearTimeout(timer);reject(Error(e?.message||'Safari n’a pas décodé cet extrait audio.'));};
 try{const p=decoder.decodeAudioData(data,done,failed);p?.then(done,failed);}catch(e){failed(e);}
});}
export async function decode(data){
 // Some versions of Safari reject decodeAudioData with null, and an
 // OfflineAudioContext at 44.1 kHz can fail even when playback succeeds.
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const attempts=[()=>Offline?new Offline(2,1,SR):context(),()=>context()];
 let last;
 for(const create of attempts){
  let b;
  try{b=await decodeWith(create(),data.slice(0));}catch(e){last=e;continue;}
  if(b.duration>65)throw Error('Extrait trop long pour le décodage. Une analyse par lecture reste possible.');
  return toTrack(b.getChannelData(0),b.getChannelData(Math.min(1,b.numberOfChannels-1)),b.sampleRate);
 }
 throw last||Error('Décodage de l’extrait impossible.');
}
function toTrack(l,r,rate){
 if(rate===SR)return {left:l.slice(),right:r.slice()};
 const n=Math.floor(l.length*SR/rate),left=new Float32Array(n),right=new Float32Array(n),ratio=rate/SR;
 for(let i=0;i<n;i++){const q=i*ratio,j=Math.min(l.length-1,Math.floor(q)),k=Math.min(l.length-1,j+1),f=q-j;left[i]=l[j]+(l[k]-l[j])*f;right[i]=r[j]+(r[k]-r[j])*f;}
 return {left,right};
}
// Fallback for native-playable audio that decodeAudioData does not accept.
// Called directly from a tap to meet iOS playback/AudioContext restrictions.
// Reads no more than 20 seconds of unmodified audio through the native decoder.
export function captureTrack(blob,start=0,seconds=20,signal,onProgress=()=>{}){
 return new Promise((resolve,reject)=>{
  const C=window.AudioContext||window.webkitAudioContext;if(!C){reject(Error('Web Audio indisponible.'));return;}
  let c,m,url,source,processor,gain,timer,settled=false,filled=0,l,r,ready=false,rate;
  const abort=()=>finish(Error('Analyse annulée.'));
  const finish=err=>{
   if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
   try{m?.pause();m?.removeAttribute('src');m?.load();}catch{}try{source?.disconnect();processor?.disconnect();gain?.disconnect();}catch{}if(url)URL.revokeObjectURL(url);try{c?.close().catch(()=>{});}catch{}
   if(err)reject(err);else if(!rate||filled<rate*2)reject(Error('Passage trop court ou signal audio inaccessible.'));else resolve(toTrack(l.subarray(0,filled),r.subarray(0,filled),rate));
  };
  if(signal?.aborted){finish(Error('Analyse annulée.'));return;}
  try{
   c=new C();rate=c.sampleRate;l=new Float32Array(Math.ceil(seconds*rate));r=new Float32Array(l.length);
   m=document.createElement('audio');m.preload='auto';m.playsInline=true;url=URL.createObjectURL(blob);m.src=url;
   source=c.createMediaElementSource(m);processor=c.createScriptProcessor(4096,2,2);gain=c.createGain();gain.gain.value=0;
   source.connect(processor);processor.connect(gain);gain.connect(c.destination);
   m.onloadedmetadata=()=>{try{m.currentTime=Math.max(0,Math.min(start,Math.max(0,m.duration-2)));ready=!m.seeking;}catch(e){finish(e);}};
   m.onseeked=()=>{ready=true;};
   m.onerror=()=>finish(Error(m.error?.message||'Le lecteur ne peut pas décoder cet audio.'));
   m.onended=()=>finish();
   processor.onaudioprocess=e=>{
    if(!ready||m.seeking||m.paused||m.readyState<2||settled)return;
    const b=e.inputBuffer,a=b.getChannelData(0),z=b.getChannelData(Math.min(1,b.numberOfChannels-1)),n=Math.min(a.length,l.length-filled);l.set(a.subarray(0,n),filled);r.set(z.subarray(0,n),filled);filled+=n;onProgress(filled/rate,seconds);if(filled===l.length)finish();
   };
   signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>finish(Error('Analyse par lecture interrompue. Réessaie en laissant l’application ouverte.')),Math.max(35000,(seconds+15)*1000));
   // Both calls must start during the user's explicit tap.
   const resume=c.resume(),playing=m.play();Promise.all([resume,playing]).catch(e=>finish(Error(e?.message||'Lecture bloquée. Touche à nouveau Analyser.')));
  }catch(e){finish(Error(e?.message||'Analyse par lecture indisponible.'));}
 });
}
export function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
export function time(s){s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
export function waveform(t,count=100){const out=[];for(let i=0;i<count;i++){const start=Math.floor(t.left.length*i/count),end=Math.floor(t.left.length*(i+1)/count);let peak=0;for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/80)))peak=Math.max(peak,Math.abs(t.left[j]),Math.abs(t.right[j]));out.push(peak);}return out;}
