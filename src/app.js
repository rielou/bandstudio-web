import {SR,decode,captureTrack,time,download,waveform} from './audio.js';
import {listSongs,getSong,saveSong,saveMeta,deleteSong} from './db.js';
import {transposedKey,analyze} from './dsp.js';
import {extractSample} from './media-sample.js';
import {isMovie} from './mp4-audio.js';
import {audioOnly} from './audio-import.js';

const $=id=>document.getElementById(id);
let song=null,media=null,mediaURL=null,mediaBlob=null,mediaVideo=false,metaReady=false,engine=null,audioSource=null,audioContext=null,settings={tempo:1,pitch:0},token=0,analysisToken=0,analyzing=false,loading=false,dbOK=true,raf=0,toastTimer,loop=false,peaks=[],saveChain=Promise.resolve(),storedIds=new Set(),captureAbort=null,needsCapture=false;
function notice(message,error=false){$('toast').hidden=false;$('toast').textContent=message;$('toast').className=error?'error':'';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,error?11000:4500);}
function fail(e){const msg=e?.message||(typeof e==='string'&&e?e:'Opération audio interrompue par le navigateur.');$('diagnostic').hidden=false;$('diagnosticText').textContent=msg;notice(msg,true);}
function progress(title,detail){$('busy').hidden=false;$('busyTitle').textContent=title;$('busyDetail').textContent=detail;}
function endProgress(){$('busy').hidden=true;}
$('copyDiagnostic').onclick=async()=>{try{await navigator.clipboard.writeText('Band Studio 0.4 — '+$('diagnosticText').textContent);notice('Diagnostic copié.');}catch{notice('Tu peux faire une capture du diagnostic.');}};
function formattedDuration(s){if(!Number.isFinite(s))return '—';const secs=Math.floor(Math.max(0,s));return secs>=3600?Math.floor(secs/3600)+':'+String(Math.floor(secs%3600/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0'):time(secs);}
function fileSize(n){return n>1024**3?(n/1024**3).toFixed(1)+' Go':(n/1024**2).toFixed(1)+' Mo';}
function titleFrom(name){return (name||'Enregistrement').replace(/\.[^.]+$/,'');}
function preserve(m,value){if('preservesPitch'in m)m.preservesPitch=value;if('webkitPreservesPitch'in m)m.webkitPreservesPitch=value;}
function currentDuration(){return Number.isFinite(media?.duration)?media.duration:Number.isFinite(song?.duration)?song.duration:0;}
function save(item,full=false){const version={...item};saveChain=saveChain.catch(()=>{}).then(async()=>{try{if(full){await saveSong(version);storedIds.add(version.id);}else if(storedIds.has(version.id)){await saveMeta(version);}else return;if(song?.id===version.id){dbOK=true;updateMeta();}}catch{if(song?.id===version.id){dbOK=false;updateMeta();notice('Stockage local saturé ou indisponible : tu peux écouter ce fichier tant que cette page reste ouverte.',true);}}});return saveChain;}
function updateMeta(){if(!song)return;$('songMeta').textContent='Audio · '+fileSize(song.original.size)+' · '+(dbOK?'Sur cet appareil':'Session en cours');}
async function refresh(){let rows=[];try{rows=await listSongs();}catch{}$('songList').replaceChildren();$('songCount').textContent=rows.length;if(!rows.length){let d=document.createElement('div');d.className='empty';d.textContent='Aucun morceau enregistré pour le moment.';$('songList').appendChild(d);}
 for(const s of rows.sort((a,b)=>b.created-a.created)){let row=document.createElement('div');row.className='song';let open=document.createElement('button');open.className='song-open';const icon=document.createElement('span');icon.className='mini-cover';icon.textContent='♫';const info=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=s.name;meta.textContent=(s.video?'À convertir en audio · ':'')+formattedDuration(s.duration)+' · '+(s.analysis?.bpm?s.analysis.bpm+' BPM':'BPM à analyser')+(s.analysis?.key?' · '+s.analysis.key+' '+(s.analysis.mode||''):'');info.append(title,meta);open.append(icon,info);open.onclick=async()=>{if(loading)return;try{const item=await getSong(s.id);if(item){storedIds.add(item.id);openSong(item);}}catch(e){fail(e);}};const del=document.createElement('button');del.className='song-delete';del.textContent='×';del.setAttribute('aria-label','Supprimer '+s.name);del.onclick=async()=>{if(!confirm('Supprimer ce morceau de cette bibliothèque locale ?'))return;try{await deleteSong(s.id);await refresh();}catch(e){fail(e);}};row.append(open,del);$('songList').appendChild(row);}
}
function drawWave(fraction){const c=$('wave'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;if(c.width!==Math.round(w*devicePixelRatio)||c.height!==Math.round(h*devicePixelRatio)){c.width=w*devicePixelRatio;c.height=h*devicePixelRatio;}const g=c.getContext('2d');g.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);g.clearRect(0,0,w,h);if(!peaks.length){$('waveLabel').hidden=true;g.fillStyle='#546260';g.fillRect(0,h/2,w,2);g.fillStyle='#c8f76d';g.fillRect(0,h/2,w*fraction,2);return;}$('waveLabel').hidden=false;for(let i=0;i<peaks.length;i++){const x=i*w/peaks.length,y=Math.max(2,peaks[i]*h*.8);g.fillStyle='#546260';g.fillRect(x,(h-y)/2,Math.max(1,w/peaks.length-2),y);}}
function updateTime(){const dur=currentDuration(),pos=Math.max(0,media?.currentTime||0);$('current').textContent=formattedDuration(pos);$('end').textContent=formattedDuration(dur);$('seek').value=dur?Math.min(1,pos/dur):0;$('duration').textContent=formattedDuration(dur);drawWave(dur?pos/dur:0);}
function refreshSettings(){
 const a=song?.analysis||{},t=+$('tempo').value,p=+$('pitch').value;
 $('tempoVal').textContent=t+' %';$('pitchVal').textContent=(p>0?'+':'')+p+' demi-ton'+(Math.abs(p)>1?'s':'');const preview=transposedKey(a.key,p);
 $('pitchPreview').textContent=(preview?'Tonalité prévue : '+preview+' '+(a.mode||'')+' · ':'')+(a.bpm?'Tempo prévu : '+Math.round(a.bpm*t/100)+' BPM':'Vitesse et tonalité indépendantes.');
 $('bpm').textContent=a.bpm?Math.round(a.bpm*settings.tempo):'—';$('key').textContent=transposedKey(a.key,settings.pitch)||'—';$('keyMode').textContent=a.mode?a.mode+' · estimée':'Estimation';
 if(a.bpm||a.key){$('analysisHint').textContent='Estimation sur '+(a.sampleDuration?formattedDuration(a.sampleDuration)+' à partir de '+formattedDuration(a.sampleStart||0):'un extrait du morceau')+'.';}
}
function playButton(){const playing=media&&!media.paused&&!media.ended;$('play').textContent=playing?'Ⅱ':'▶';$('play').setAttribute('aria-label',playing?'Pause':'Lire');}
function tick(){cancelAnimationFrame(raf);updateTime();if(media&&!media.paused)raf=requestAnimationFrame(tick);}
function clearGraph(){try{audioSource?.disconnect();}catch{}try{engine?.disconnect();}catch{}engine=null;audioSource=null;const c=audioContext;audioContext=null;if(c){try{c.close().catch(()=>{});}catch{}}}
function releaseMedia(){cancelAnimationFrame(raf);const old=media;media=null;if(old){old.pause();old.removeAttribute('src');old.load();old.remove();}clearGraph();if(mediaURL)URL.revokeObjectURL(mediaURL);mediaURL=null;metaReady=false;mediaBlob=null;}
function mediaError(m){return m.error?.message||(['','Lecture interrompue','Fichier inaccessible','Décodage impossible','Format non reconnu'][m.error?.code]||'Le navigateur ne peut pas lire ce format.');}
function mountMedia(blob,video,{position=0,allowFallback=true}={}){
 releaseMedia();mediaBlob=blob;mediaVideo=false;const m=document.createElement('audio');media=m;m.preload='metadata';m.playsInline=true;m.setAttribute('playsinline','');m.controls=false;m.loop=loop;preserve(m,true);m.playbackRate=settings.tempo;
 mediaURL=URL.createObjectURL(blob);m.src=mediaURL;$('mediaHost').replaceChildren(m);$('audioVisual').hidden=false;$('play').disabled=false;
 return new Promise((resolve,reject)=>{
  let done=false;const settle=(err)=>{if(done)return;done=true;clearTimeout(timer);if(err)reject(err);else resolve(m);};
  const timer=setTimeout(()=>settle(Error('Le navigateur n’a pas pu lire les métadonnées. Essaie un format MP3, M4A, MP4 ou MOV.')),15000);
  m.addEventListener('loadedmetadata',()=>{if(m!==media){settle(Error('Morceau remplacé'));return;}metaReady=true;if(position>0){try{m.currentTime=Math.min(position,Math.max(0,m.duration-.01));}catch{}}if(song&&Number.isFinite(m.duration)){song.duration=m.duration;updateMeta();}updateTime();$('analyze').disabled=analyzing;settle();},{once:true});
  m.addEventListener('error',()=>{if(m!==media)return;const err=Error(mediaError(m));if(!done)settle(err);else fail(err);});
  m.addEventListener('timeupdate',()=>{if(m===media)updateTime();});m.addEventListener('play',()=>{if(m===media){playButton();tick();}});m.addEventListener('pause',()=>{if(m===media){playButton();updateTime();}});m.addEventListener('ended',()=>{if(m===media){playButton();updateTime();}});m.load();
 });
}
async function setupSong(item,version,newFile){
 const filename=item.filename||item.name||'Enregistrement';
 const convert=!!item.video||isMovie({name:filename,type:item.original.type});
 if(convert){
  progress('Extraction audio','Récupération du son uniquement, sans décoder les images…');
  const converted=await audioOnly(item.original,filename,f=>{if(version===token)$('busyDetail').textContent='Préparation de l’audio · '+Math.round(f*100)+' %';});
  if(version!==token)return;
  if(!converted.converted)throw Error('Impossible d’identifier la piste audio de cette vidéo.');
  // Never save the input video. Existing video records are only replaced
  // after audio conversion and successful native playback metadata.
  item.original=converted.blob;item.filename=converted.filename;item.video=false;item.analysis=null;
 }
 await mountMedia(item.original,false);
 if(version!==token)return;
 await save(item,newFile||convert);if(version!==token)return;
 if(convert)notice('Audio extrait · '+fileSize(item.original.size)+' · vidéo non conservée.');
 if(!item.analysis||!item.analysis.bpm||!item.analysis.key)analyzeAt(undefined,version);else refreshSettings();
}
function openSong(item,newFile=false){
 const version=++token;analysisToken++;captureAbort?.abort();captureAbort=null;needsCapture=false;analyzing=false;loading=true;song=item;dbOK=!newFile;settings={tempo:1,pitch:0};peaks=[];$('tempo').value=100;$('pitch').value=0;$('diagnostic').hidden=true;$('library').hidden=true;$('studio').hidden=false;$('songTitle').textContent=item.name;$('analysisHint').textContent='Analyse du BPM et de la tonalité sur un extrait.';$('analyze').textContent='Analyser le passage actuel';$('analyze').disabled=true;$('play').disabled=true;$('duration').textContent=formattedDuration(item.duration);$('current').textContent='0:00';refreshSettings();progress('Ouverture du fichier','Lecture des métadonnées, sans charger tout le morceau…');window.scrollTo(0,0);
 setupSong(item,version,newFile).catch(e=>{if(version===token){releaseMedia();song=null;$('studio').hidden=true;$('library').hidden=false;refresh();fail(e);}}).finally(()=>{if(version===token){loading=false;if(!analyzing)endProgress();}});
}
function importFile(file){
 if(!file||loading)return;const name=file.name||'Enregistrement',video=isMovie(file);
 const item={id:crypto.randomUUID?.()||String(Date.now()),name:titleFrom(name),filename:name,created:Date.now(),duration:0,original:file,analysis:null,video};
 openSong(item,true);
}
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';importFile(f);};
$('dropzone').ondragover=e=>{e.preventDefault();$('dropzone').classList.add('drag');};$('dropzone').ondragleave=()=>$('dropzone').classList.remove('drag');$('dropzone').ondrop=e=>{e.preventDefault();$('dropzone').classList.remove('drag');importFile(e.dataTransfer.files[0]);};
$('demo').onclick=async()=>{if(loading)return;try{const res=await fetch('./demo.mp3');if(!res.ok)throw Error('Extrait indisponible.');importFile(new File([await res.blob()],'Extrait Band Studio.mp3',{type:'audio/mpeg'}));}catch(e){fail(e);}};
$('back').onclick=()=>{token++;analysisToken++;captureAbort?.abort();captureAbort=null;loading=false;analyzing=false;releaseMedia();song=null;endProgress();$('studio').hidden=true;$('library').hidden=false;$('diagnostic').hidden=true;refresh();window.scrollTo(0,0);};
function runAnalysis(track){
 // Keep PCM available for a direct fallback if Safari cannot start a
 // module worker. The bounded excerpt makes the direct fallback practical.
 return new Promise((resolve,reject)=>{
  let w,timer,settled=false;
  const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timer);w?.terminate();err?reject(err):resolve(result);};
  try{
   w=new Worker(new URL('./dsp-worker.js',import.meta.url),{type:'module'});
   timer=setTimeout(()=>finish(Error('Analyse trop longue.')),15000);
   w.onmessage=({data})=>data.type==='result'?finish(null,data.result):finish(Error(data.message||'Analyse interrompue.'));
   w.onerror=()=>finish(Error('Worker indisponible.'));
   w.postMessage({type:'analyze',track,sampleRate:SR});
  }catch(e){finish(e);}
 }).catch(async()=>{await new Promise(r=>setTimeout(r,20));return analyze(track,SR);});
}
async function analyzeAt(at,version=token,byPlayback=false){
 if(!song||analyzing||!metaReady)return;analyzing=true;const id=++analysisToken,item=song;$('analyze').disabled=true;$('diagnostic').hidden=true;
 $('analysisHint').textContent='Estimation du BPM et de la tonalité…';
 progress('Analyse musicale',byPlayback?'Analyse par lecture : garde l’application ouverte…':'Lecture d’un court extrait (40 secondes maximum)…');
 try{
  let sample,track;
  if(byPlayback){
   media.pause();captureAbort=new AbortController();const start=Math.max(0,Math.min(at||0,Math.max(0,currentDuration()-20)));
   track=await captureTrack(item.original,start,20,captureAbort.signal,(elapsed,total)=>{if(version===token)$('busyDetail').textContent='Analyse par lecture · '+Math.floor(elapsed)+' / '+total+' s';});sample={start};
  }else{
   const filename=item.filename||item.name;
   // For small, short audio, decode the complete audio with its original
   // metadata first: this avoids remuxing short recordings on Safari.
   if(currentDuration()<=40&&item.original.size<=16*1024*1024){
    sample={blob:item.original,start:0};
    try{track=await decode(await sample.blob.arrayBuffer());}catch{}
   }
   if(!track){
    sample=await extractSample(item.original,{name:filename,duration:currentDuration(),at});
    if(version!==token||id!==analysisToken)return;
    track=await decode(await sample.blob.arrayBuffer());
   }
  }
  if(version!==token||id!==analysisToken)return;
  const max=SR*45;if(track.left.length>max){track={left:track.left.slice(0,max),right:track.right.slice(0,max)};}
  const sampleDuration=track.left.length/SR;peaks=waveform(track,100);drawWave(0);
  const a=await runAnalysis(track);if(version!==token||id!==analysisToken)return;
  item.analysis={...a,sampleStart:sample.start||0,sampleDuration};refreshSettings();
  needsCapture=byPlayback;$('analyze').textContent=needsCapture?'Analyser par lecture (20 s)':'Analyser le passage actuel';
  if(!a.bpm&&!a.key)$('analysisHint').textContent='Pas assez de signal musical dans cet extrait. Essaie un autre passage.';
  await save(item);
 }catch(e){if(version===token&&id===analysisToken){
  needsCapture=true;$('analyze').textContent='Analyser par lecture (20 s)';
  $('analysisHint').textContent=byPlayback?'Analyse interrompue. Relance sur un passage musical.':'Décodage automatique incompatible. Touche « Analyser par lecture » : le son sera analysé pendant 20 secondes.';
  if(byPlayback)fail(e);else notice('Analyse automatique indisponible. Essaie l’analyse par lecture.',true);
 }}
 finally{if(version===token&&id===analysisToken){captureAbort=null;analyzing=false;$('analyze').disabled=!metaReady;endProgress();}}
}
$('analyze').onclick=()=>analyzeAt(media?.currentTime||0,token,needsCapture);
function setPosition(p){if(!media||!metaReady)return;try{media.currentTime=Math.max(0,Math.min(p,Math.max(0,currentDuration()-.001)));updateTime();}catch(e){fail(e);}}
$('seek').oninput=e=>setPosition(+e.target.value*currentDuration());$('rewind').onclick=()=>setPosition((media?.currentTime||0)-10);$('forward').onclick=()=>setPosition((media?.currentTime||0)+10);
$('loop').onclick=()=>{loop=!loop;if(media)media.loop=loop;$('loop').setAttribute('aria-pressed',loop);};
$('play').onclick=async()=>{if(!media)return;const m=media;if(!m.paused){m.pause();return;}try{
 // Start/resume both pieces from the same real tap before awaiting either.
 const resume=audioContext&&audioContext.state!=='running'?audioContext.resume():Promise.resolve();const playing=m.play();
 await Promise.all([resume,playing]);if(m===media)playButton();
 }catch(e){m.pause();fail(Error('Lecture bloquée : '+(e.message||e)+'. Réessaie en touchant Lire.'));}};
async function setupPitch(m){
 const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error('Ce navigateur ne prend pas en charge la transposition Web Audio.');
 const c=new C();if(!c.audioWorklet){await c.close();throw Error('AudioWorklet indisponible : ouvre le site dans une version récente de Safari.');}
 // Resume immediately in the click turn, then prepare the worklet. A later
 // explicit Play tap resumes it again if iOS suspended it during loading.
 audioContext=c;let resume;try{resume=c.resume().catch(()=>{});}catch{}
 const {SoundTouchNode}=await import('../vendor/soundtouch/node.js');
 await SoundTouchNode.register(c,new URL('../vendor/soundtouch/soundtouch-processor.js',import.meta.url).href);
 if(m!==media||audioContext!==c){try{await c.close();}catch{}throw Error('Morceau remplacé.');}
 const st=new SoundTouchNode({context:c});
 const source=c.createMediaElementSource(m);audioSource=source;engine=st;source.connect(st);st.connect(c.destination);
 await Promise.race([resume||Promise.resolve(),new Promise(r=>setTimeout(r,500))]);
}
function applyParams(tempo,pitch){if(engine){preserve(media,false);media.playbackRate=tempo;engine.pitch.value=1;engine.playbackRate.value=tempo;engine.pitchSemitones.value=pitch;}else{preserve(media,true);media.playbackRate=tempo;}settings={tempo,pitch};refreshSettings();}
$('tempo').oninput=refreshSettings;$('pitch').oninput=refreshSettings;
let applying=false;
async function apply(){
 if(!media||applying)return;const tempo=+$('tempo').value/100,pitch=+$('pitch').value;if(tempo===settings.tempo&&pitch===settings.pitch)return;applying=true;$('apply').disabled=true;$('reset').disabled=true;const m=media,position=m.currentTime||0,wasPlaying=!m.paused,version=token;
 try{
  // Native pitch-preserving playbackRate needs no AudioContext. Attach the
  // lightweight real-time worklet only when independent transposition is used.
  if(pitch!==0&&!engine){m.pause();progress('Transposition','Préparation du moteur audio en direct…');await setupPitch(m);if(version!==token)return;}
  if(pitch===0&&engine){m.pause();const blob=mediaBlob,video=mediaVideo;await mountMedia(blob,video,{position});if(version!==token)return;}
  applyParams(tempo,pitch);notice(wasPlaying&&media.paused?'Réglages appliqués. Touche Lire pour reprendre.':'Réglages appliqués.');
 }catch(e){if(version===token){const blob=mediaBlob,video=mediaVideo;if(audioContext){try{await mountMedia(blob,video,{position});}catch{}}
 settings={tempo,pitch:0};$('pitch').value=0;try{applyParams(tempo,0);}catch{}fail(Error('Transposition indisponible : '+(e.message||e)+'. La vitesse native reste utilisable.'));}}
 finally{applying=false;$('apply').disabled=false;$('reset').disabled=false;if(!analyzing)endProgress();}
}
$('apply').onclick=apply;$('reset').onclick=()=>{$('tempo').value=100;$('pitch').value=0;refreshSettings();apply();};
$('export').onclick=()=>{if(song)download(song.original,song.filename||song.name+'.wav');};
window.addEventListener('resize',updateTime);
refresh();
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js?v=04',{updateViaCache:'none'}).then(r=>r.update().catch(()=>{})).catch(()=>{});let updating=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!updating&&!song&&!loading){updating=true;location.reload();}});}
