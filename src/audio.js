export const SR=44100;
let ctx;
export function context(){if(!ctx||ctx.state==='closed'){const C=window.AudioContext||window.webkitAudioContext;try{ctx=new C({sampleRate:SR});}catch{ctx=new C();}}return ctx;}
export async function resetContext(){const old=ctx;ctx=null;try{old?.close().catch(()=>{});}catch{}return context();}
export async function decode(data){
 // Decode independently of playback state: Safari can interrupt a live AudioContext.
 const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const decoder=C?new C(2,1,SR):context();
 const b=await new Promise((resolve,reject)=>{let p;try{p=decoder.decodeAudioData(data,resolve,reject);}catch(e){reject(e);}p?.then(resolve,reject);});
 if(b.duration>480)throw new Error('Ce premier prototype accepte au maximum 8 minutes par morceau.');
 const n=Math.round(b.duration*SR),l=b.getChannelData(0),r=b.getChannelData(Math.min(1,b.numberOfChannels-1));
 if(b.sampleRate===SR)return {left:l.slice(),right:r.slice()};
 const left=new Float32Array(n),right=new Float32Array(n),ratio=b.sampleRate/SR;
 for(let i=0;i<n;i++){const q=i*ratio,j=Math.min(l.length-1,Math.floor(q)),k=Math.min(l.length-1,j+1),f=q-j;left[i]=l[j]+(l[k]-l[j])*f;right[i]=r[j]+(r[k]-r[j])*f;}
 return {left,right};
}
// WAV PCM16 is the app’s interchange format: parse it directly without a Safari decoder.
export async function readPCM(blob){
 const a=await blob.arrayBuffer(),b=new Uint8Array(a),v=new DataView(a);
 const tag=i=>String.fromCharCode(...b.subarray(i,i+4));
 if(a.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')return decode(a);
 let fmt,data;for(let p=12;p+8<=a.byteLength;){const n=v.getUint32(p+4,true);if(p+8+n>a.byteLength)break;if(tag(p)==='fmt '&&n>=16)fmt={format:v.getUint16(p+8,true),channels:v.getUint16(p+10,true),sr:v.getUint32(p+12,true),bits:v.getUint16(p+22,true)};if(tag(p)==='data')data={p:p+8,n};p+=8+n+(n%2);}
 if(!fmt||!data||fmt.format!==1||fmt.bits!==16||fmt.sr!==SR||![1,2].includes(fmt.channels))return decode(a);
 const n=Math.floor(data.n/(fmt.channels*2)),left=new Float32Array(n),right=new Float32Array(n);
 if(n>SR*480)throw Error('Ce premier prototype accepte au maximum 8 minutes par morceau.');
 for(let i=0;i<n;i++){const p=data.p+i*fmt.channels*2;left[i]=v.getInt16(p,true)/32768;right[i]=fmt.channels===2?v.getInt16(p+2,true)/32768:left[i];}
 return {left,right};
}
export function audioBuffer(track){const b=context().createBuffer(2,track.left.length,SR);b.copyToChannel(track.left,0);b.copyToChannel(track.right,1);return b;}
export function wav(track){const n=track.left.length,a=new ArrayBuffer(44+n*4),v=new DataView(a);
 const str=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j))};
 str(0,'RIFF');v.setUint32(4,a.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,SR,true);v.setUint32(28,SR*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*4,true);
 for(let i=0;i<n;i++){for(let c=0;c<2;c++){let x=Math.max(-1,Math.min(1,c?track.right[i]:track.left[i]));v.setInt16(44+i*4+c*2,Math.round(x*(x<0?32768:32767)),true);}}
 return new Blob([a],{type:'audio/wav'});
}
export function mix(tracks,gains){const n=tracks[0].left.length,left=new Float32Array(n),right=new Float32Array(n);for(let t=0;t<tracks.length;t++){const g=gains[t];if(!g)continue;for(let i=0;i<n;i++){left[i]+=(tracks[t].left[i]||0)*g;right[i]+=(tracks[t].right[i]||0)*g;}}return {left,right};}
export function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
export function time(s){s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
export function waveform(t,count=100){const out=[];for(let i=0;i<count;i++){const start=Math.floor(t.left.length*i/count),end=Math.floor(t.left.length*(i+1)/count);let peak=0;for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/80)))peak=Math.max(peak,Math.abs(t.left[j]),Math.abs(t.right[j]));out.push(peak);}return out;}
