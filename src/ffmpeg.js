// FFmpeg est téléchargé seulement pour les fichiers non reconnus par Web Audio ou l'export MP3.
const base=new URL('../vendor/ffmpeg/',import.meta.url);
let loading;
function loadScript(){return loading??=new Promise((resolve,reject)=>{if(window.FFmpegWASM){resolve();return;}const script=document.createElement('script');script.src=new URL('ffmpeg.js',base).href;script.onload=resolve;script.onerror=()=>{loading=null;reject(new Error('Moteur de conversion indisponible. Connecte-toi à Internet et réessaie.'))};document.head.appendChild(script);});}
async function run(input,filename,args,out,progress){await loadScript();const ff=new window.FFmpegWASM.FFmpeg();ff.on('progress',p=>progress?.(Math.max(0,Math.min(1,p.progress))));try{
 await ff.load({coreURL:new URL('ffmpeg-core.js',base).href,wasmURL:new URL('ffmpeg-core.wasm',base).href});
 await ff.writeFile(filename,new Uint8Array(await input.arrayBuffer()));
 const code=await ff.exec(['-hide_banner','-i',filename,...args,out]);if(code!==0)throw new Error('Conversion impossible : fichier non reconnu ou piste audio absente.');
 const data=await ff.readFile(out);return new Blob([data],{type:out.endsWith('.mp3')?'audio/mpeg':'audio/wav'});
 }finally{ff.terminate();}}
export function extract(file,progress){const ext=file.name?.split('.').pop()?.replace(/[^a-zA-Z0-9]/g,'').slice(0,8)||'bin';return run(file,'input.'+ext,['-map','0:a:0','-vn','-sn','-dn','-t','481','-ac','2','-ar','44100','-c:a','pcm_s16le'],'audio.wav',progress);}
export function mp3(wave,progress){return run(wave,'input.wav',['-c:a','libmp3lame','-b:a','192k'],'mix.mp3',progress);}
