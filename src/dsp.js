const CHROMA=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const MAJOR=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],MINOR=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}for(let len=2;len<=n;len*=2){const angle=-2*Math.PI/len;for(let i=0;i<n;i+=len){for(let j=0;j<len/2;j++){const c=Math.cos(angle*j),s=Math.sin(angle*j),k=i+j,l=k+len/2,tr=re[l]*c-im[l]*s,ti=re[l]*s+im[l]*c;re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;}}}}
function correlation(a,b){let ma=a.reduce((s,x)=>s+x,0)/a.length,mb=b.reduce((s,x)=>s+x,0)/b.length,ab=0,aa=0,bb=0;for(let i=0;i<a.length;i++){let x=a[i]-ma,y=b[i]-mb;ab+=x*y;aa+=x*x;bb+=y*y;}return ab/Math.sqrt(aa*bb+1e-20);}
export function analyze(track,sampleRate=44100){
 const stride=Math.max(1,Math.round(sampleRate/11025)),sr=sampleRate/stride,N=2048,hop=256,n=Math.min(Math.floor(track.left.length/stride),sr*150),mono=new Float32Array(n);
 for(let i=0;i<n;i++){let v=0;for(let j=0;j<stride;j++)v+=(track.left[i*stride+j]+track.right[i*stride+j])*.5;mono[i]=v/stride;}
 const win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1))),re=new Float64Array(N),im=new Float64Array(N),prev=new Float64Array(N/2),flux=[],chroma=new Float64Array(12);
 let power=0;
 for(let p=0;p+N<=n;p+=hop){for(let k=0;k<N;k++){re[k]=mono[p+k]*win[k];im[k]=0;}fft(re,im);let f=0,energy=0;for(let k=2;k<N/2;k++){const mag=Math.hypot(re[k],im[k]),log=Math.log1p(mag);re[k]=mag;energy+=mag;f+=Math.max(0,log-prev[k]);prev[k]=log;}flux.push(f);power+=energy;
 // Local spectral peaks; use parabolic interpolation for pitch class estimation.
 if((flux.length%4)===0&&energy>1e-4){for(let k=Math.ceil(65*N/sr);k<Math.min(N/2-2,Math.floor(2300*N/sr));k++){let a=re[k-1],b=re[k],c=re[k+1];if(b<=a||b<c||b<energy*.012)continue;let d=.5*(a-c)/(a-2*b+c||1),freq=(k+Math.max(-.5,Math.min(.5,d)))*sr/N,midi=69+12*Math.log2(freq/440),pc=((Math.round(midi)%12)+12)%12;chroma[pc]+=Math.sqrt(b)*(freq<420?1.4:1);}}}
 if(power<1e-4||flux.length<20)return {bpm:null,key:null,mode:null,confidence:0};
 let mean=flux.reduce((a,b)=>a+b,0)/flux.length,env=flux.map(x=>Math.max(0,x-mean*.65));let best=-1,bpm=null;const fps=sr/hop;
 const scores={};for(let lag=Math.max(1,Math.round(fps*60/190));lag<=Math.round(fps*60/55);lag++){let sum=0,a=0,b=0;for(let i=lag;i<env.length;i++){sum+=env[i]*env[i-lag];a+=env[i]*env[i];b+=env[i-lag]*env[i-lag];}scores[lag]=sum/Math.sqrt(a*b+1e-12);}
 for(const key of Object.keys(scores)){const lag=+key;const rate=fps*60/lag;let s=scores[lag]+.25*(scores[lag*2]||0)+.08*(scores[Math.round(lag/2)]||0);s*=1-.09*Math.abs(Math.log2(rate/110));if(s>best){best=s;const y0=scores[lag-1]??scores[lag],y1=scores[lag],y2=scores[lag+1]??y1;const d=Math.max(-.5,Math.min(.5,.5*(y0-y2)/(y0-2*y1+y2||1)));bpm=Math.round(fps*60/(lag+d));}}
 let key=null,mode=null,score=-Infinity;
 if(chroma.reduce((a,b)=>a+b,0)>0)for(let k=0;k<12;k++)for(const [profile,m] of [[MAJOR,'majeur'],[MINOR,'mineur']]){const rotated=Array.from({length:12},(_,i)=>profile[(i-k+12)%12]),r=correlation(chroma,rotated);if(r>score){score=r;key=CHROMA[k];mode=m;}}
 return {bpm:best>.1?bpm:null,key,mode,confidence:Math.max(0,score)};
}
export function transposedKey(key,semitones){const i=CHROMA.indexOf(key);return i<0?null:CHROMA[(i+semitones+24)%12];}
// WSOLA: coherent overlap alignment from the original mix is shared by every stem.
// Pitch is altered by resampling after compensating the duration with WSOLA.
export function transform(tracks,tempo,pitch,onProgress=()=>{}){
 if(!tracks.length||!Number.isFinite(tempo)||tempo<=0||!Number.isFinite(pitch))throw Error('Réglages invalides');
 if(tempo===1&&pitch===0)return tracks.map(t=>({name:t.name,left:t.left.slice(),right:t.right.slice()}));
 const n=tracks[0].left.length,p=Math.pow(2,pitch/12),outLen=Math.max(1,Math.round(n/tempo)),interLen=Math.max(1,Math.ceil(outLen*p)+2),speed=tempo/p,W=2048,H=1024,search=384;
 if(n<4096){return tracks.map(t=>({name:t.name,left:resample(t.left,outLen,n/outLen),right:resample(t.right,outLen,n/outLen)}));}
 const ref=tracks[0],positions=[0],last=Math.max(0,n-W),get=i=>i>=0&&i<n?(ref.left[i]+ref.right[i])*.5:0;
 for(let o=H;o<interLen;o+=H){
  const target=Math.min(last,Math.round(o*speed)),previous=positions[positions.length-1],lo=Math.max(0,target-search),hi=Math.min(last,target+search);let best=target,bestScore=-Infinity;
  for(let pos=lo;pos<=hi;pos+=16){let cross=0,a=0,b=0;for(let k=0;k<H;k+=16){const x=get(previous+H+k),y=get(pos+k);cross+=x*y;a+=x*x;b+=y*y;}const score=cross/Math.sqrt(a*b+1e-14)-.035*Math.abs(pos-target)/search;if(score>bestScore){bestScore=score;best=pos;}}
  positions.push(best);
 }
 function stretch(a){const out=new Float32Array(interLen);for(let f=0;f<positions.length;f++){const start=f*H,src=positions[f];for(let j=0;j<W&&start+j<interLen;j++){const v=a[src+j]||0;if(f===0||j>=H)out[start+j]=v;else{const r=j/H;out[start+j]=out[start+j]*(1-r)+v*r;}}}return resample(out,outLen,p);}
 return tracks.map((t,i)=>{const left=stretch(t.left),right=stretch(t.right);onProgress((i+1)/tracks.length);return {name:t.name,left,right};});
}
function resample(a,n,ratio){const out=new Float32Array(n);for(let i=0;i<n;i++){const pos=i*ratio,j=Math.floor(pos),f=pos-j;out[i]=(a[j]||0)*(1-f)+(a[j+1]||0)*f;}return out;}
