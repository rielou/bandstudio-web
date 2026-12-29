import {extractMp4Excerpt,isMovie} from './mp4-audio.js';
const MAX_SECONDS=40,MAX_BYTES=16*1024*1024;
const txt=(a,p,n=4)=>String.fromCharCode(...a.subarray(p,p+n));
const dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
function wavHeader(fmt,n){const pad=fmt.length%2,head=new Uint8Array(12+8+fmt.length+pad+8),v=dv(head);const str=(p,s)=>{for(let i=0;i<s.length;i++)head[p+i]=s.charCodeAt(i);};str(0,'RIFF');v.setUint32(4,head.length-8+n,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,fmt.length,true);head.set(fmt,20);const p=20+fmt.length+pad;str(p,'data');v.setUint32(p+4,n,true);return head;}
async function waveSample(file,seconds,length=MAX_SECONDS){
 const first=new Uint8Array(await file.slice(0,12).arrayBuffer());if(txt(first,0)!=='RIFF'||txt(first,8)!=='WAVE')throw Error('En-tête WAV non reconnu.');
 let fmt,data;for(let p=12;p+8<=file.size;){const a=new Uint8Array(await file.slice(p,p+8).arrayBuffer()),n=dv(a).getUint32(4,true),type=txt(a,0);if(p+8+n>file.size)throw Error('Fichier WAV incomplet.');if(type==='fmt '&&n<=256)fmt=new Uint8Array(await file.slice(p+8,p+8+n).arrayBuffer());if(type==='data'){data={p:p+8,n};if(fmt)break;}p+=8+n+(n%2);}
 if(!fmt||!data||fmt.length<16)throw Error('Piste WAV non reconnue.');const v=dv(fmt),rate=v.getUint32(4,true),align=v.getUint16(12,true),byteRate=v.getUint32(8,true);if(!rate||!align||!byteRate)throw Error('Format WAV invalide.');
 let start=Math.min(Math.floor(seconds*rate)*align,Math.max(0,data.n-rate*align*4));start-=start%align;
 const n=Math.floor(Math.min(data.n-start,Math.floor(length*rate)*align,MAX_BYTES)/align)*align;
 return {blob:new Blob([wavHeader(fmt,n),file.slice(data.p+start,data.p+start+n)],{type:'audio/wav'}),start:start/(rate*align),duration:n/(rate*align)};
}
function mp3Frame(a,p){if(p+4>a.length||a[p]!==255||(a[p+1]&0xe0)!==0xe0)return null;const ver=(a[p+1]>>3)&3,layer=(a[p+1]>>1)&3,br=(a[p+2]>>4)&15,sri=(a[p+2]>>2)&3;if(ver===1||layer!==1||!br||br===15||sri===3)return null;const bitrates=ver===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];const sr=[44100,48000,32000][sri]/(ver===3?1:ver===2?2:4),bps=bitrates[br]*1000,n=Math.floor((ver===3?144:72)*bps/sr)+((a[p+2]>>1)&1);return {n,dt:(ver===3?1152:576)/sr,sr};}
async function mp3Sample(file,seconds,duration,length=MAX_SECONDS){
 const header=new Uint8Array(await file.slice(0,10).arrayBuffer());let audioStart=0;if(txt(header,0,3)==='ID3'&&header.length>=10)audioStart=10+((header[6]&127)<<21)+((header[7]&127)<<14)+((header[8]&127)<<7)+(header[9]&127)+((header[5]&16)?10:0);
 const fraction=Number.isFinite(duration)&&duration>0?Math.min(.98,seconds/duration):0,from=Math.max(audioStart,Math.floor(audioStart+(file.size-audioStart)*fraction)-4096);
 const a=new Uint8Array(await file.slice(from,Math.min(file.size,from+Math.min(MAX_BYTES,3*1024*1024))).arrayBuffer());let p=0;while(p<a.length-8){const f=mp3Frame(a,p);if(f&&mp3Frame(a,p+f.n))break;p++;}
 const begin=p;let elapsed=0,frames=0;while(p<a.length-4&&elapsed<length){const f=mp3Frame(a,p);if(!f||p+f.n>a.length)break;elapsed+=f.dt;p+=f.n;frames++;}
 if(frames<3)throw Error('Impossible de retrouver les trames MP3.');return {blob:new Blob([a.subarray(begin,p)],{type:'audio/mpeg'}),start:duration?Math.max(0,(from+begin-audioStart)/(file.size-audioStart)*duration):0,duration:elapsed};
}
export function analysisPoint(duration,at){if(!Number.isFinite(duration)||duration<MAX_SECONDS+8)return 0;return Number.isFinite(at)?Math.min(Math.max(0,at),Math.max(0,duration-10)):Math.min(15,Math.max(0,duration-MAX_SECONDS));}
export async function extractSample(file,{name='',duration=0,at}={}){
 const label=name||file.name||'',type=file.type||'',start=analysisPoint(duration,at);
 if(/\.(mp4|mov|m4a|m4v|3gp|3g2|qt)$/i.test(label)||/^(audio|video)\/(mp4|quicktime|x-m4a)/i.test(type)){
  return extractMp4Excerpt(file,start,MAX_SECONDS);
 }
 if(/\.wav$/i.test(label)||/audio\/(wav|wave|x-wav)/i.test(type))return waveSample(file,start);
 if(/\.mp3$/i.test(label)||type==='audio/mpeg')return mp3Sample(file,start,duration);
 if(!isMovie({name:label,type})&&duration>0&&duration<=60&&file.size<=MAX_BYTES)return {blob:file,start:0,duration};
 throw Error('La lecture de ce format est possible, mais l’analyse d’un fichier long nécessite MP3, WAV, M4A, MP4 ou MOV.');
}
