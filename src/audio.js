export const SR=44100;
let ctx;
export function context(){if(!ctx||ctx.state==='closed'){const C=window.AudioContext||window.webkitAudioContext;try{ctx=new C({sampleRate:SR});}catch{ctx=new C();}}return ctx;}
export async function decode(data){
 // Decode independently of playback state: Safari can interrupt a live AudioContext.
 const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const decoder=C?new C(2,1,SR):context();
 const b=await new Promise((resolve,reject)=>{let p;try{p=decoder.decodeAudioData(data,resolve,reject);}catch(e){reject(e);}p?.then(resolve,reject);});
 if(b.duration>65)throw new Error('L’extrait d’analyse est trop long. Déplace le curseur et réessaie. Le fichier entier reste lisible.');
 const n=Math.round(b.duration*SR),l=b.getChannelData(0),r=b.getChannelData(Math.min(1,b.numberOfChannels-1));
 if(b.sampleRate===SR)return {left:l.slice(),right:r.slice()};
 const left=new Float32Array(n),right=new Float32Array(n),ratio=b.sampleRate/SR;
 for(let i=0;i<n;i++){const q=i*ratio,j=Math.min(l.length-1,Math.floor(q)),k=Math.min(l.length-1,j+1),f=q-j;left[i]=l[j]+(l[k]-l[j])*f;right[i]=r[j]+(r[k]-r[j])*f;}
 return {left,right};
}
export function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
export function time(s){s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
export function waveform(t,count=100){const out=[];for(let i=0;i<count;i++){const start=Math.floor(t.left.length*i/count),end=Math.floor(t.left.length*(i+1)/count);let peak=0;for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/80)))peak=Math.max(peak,Math.abs(t.left[j]),Math.abs(t.right[j]));out.push(peak);}return out;}
