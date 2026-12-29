export const SR=44100;
let ctx;
export function context(){return ctx??=new (window.AudioContext||window.webkitAudioContext)({sampleRate:SR});}
export async function decode(data){
 const c=context(); const b=await c.decodeAudioData(data);
 if(b.duration>480)throw new Error('Ce premier prototype accepte au maximum 8 minutes par morceau.');
 let out=b;
 if(b.sampleRate!==SR){const o=new OfflineAudioContext(2,Math.round(b.duration*SR),SR),s=o.createBufferSource();s.buffer=b;s.connect(o.destination);s.start();out=await o.startRendering();}
 const left=out.getChannelData(0).slice(),right=out.getChannelData(Math.min(1,out.numberOfChannels-1)).slice();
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
