import {SR,context,decode,readPCM,audioBuffer,wav,mix,download,time,waveform} from './audio.js';
import {isMovie,extractMp4Audio} from './mp4-audio.js';
import {listSongs,getSong,saveSong,deleteSong} from './db.js';
import {transposedKey} from './dsp.js';
import {extract,mp3} from './ffmpeg.js';

const $=id=>document.getElementById(id);
const names={vocals:'Voix',drums:'Batterie',bass:'Basse',guitar:'Guitare',piano:'Piano',other:'Autres instruments',original:'Original'};
const colors={vocals:'#f6c982',drums:'#e6a1cb',bass:'#7ccaff',guitar:'#e4a5a0',piano:'#ad9bff',other:'#c8f76d'};
let song=null,raw=[],rendered=[],mode='mix',settings={tempo:1,pitch:0},vols={},muted=new Set(),solos=new Set(),playing=false,offset=0,started=0,sources=[],nodes=[],buffers=new Map(),loop=false,locked=false,worker=null,models=[],catalogPromise=null,toastTimer,peaks=[],dbOK=true,raf=0,currentCancel=null;
function toast(message,error=false){$('toast').hidden=false;$('toast').textContent=message;$('toast').className=error?'error':'';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,error?9500:4500);}
function progress(title,detail='',fraction){$('busy').hidden=false;$('busyTitle').textContent=title;$('busyDetail').textContent=detail;if(Number.isFinite(fraction)){$('progress').max=1;$('progress').value=Math.max(0,Math.min(1,fraction));}else $('progress').removeAttribute('value');}
function setLock(value,canCancel=false){locked=value;$('cancel').hidden=!canCancel;$('back').disabled=value;$('apply').disabled=value;$('reset').disabled=value;$('export').disabled=value;$('exportMp3').disabled=value;$('separate').disabled=value||!models.length;$('reseparate').disabled=value;for(const el of document.querySelectorAll('#individualExports button'))el.disabled=value;if(!value){$('busy').hidden=true;currentCancel=null;}}
$('cancel').addEventListener('click',()=>currentCancel?.());
function error(e){const msg=e?.message||String(e);$('diagnostic').hidden=false;$('diagnosticText').textContent=msg;toast(msg,true);}
$('copyDiagnostic').onclick=async()=>{try{await navigator.clipboard.writeText('Band Studio 0.2 — '+$('diagnosticText').textContent);toast('Diagnostic copié.');}catch{toast('Tu peux faire une capture du diagnostic.');}};
function makeWorker(path){return new Worker(new URL(path,import.meta.url),{type:'module'});}
function ensureEngine(){if(!worker){worker=makeWorker('./separate-worker.js');}return worker;}
async function catalog(){if(models.length)return models;if(catalogPromise)return catalogPromise;catalogPromise=new Promise((resolve,reject)=>{
 const w=ensureEngine(),onMsg=({data})=>{if(data.type==='catalog'){cleanup();resolve(data.models);}else if(data.type==='error'){cleanup();reject(new Error(data.message));}},onErr=()=>{cleanup();reject(new Error('Le moteur Demucs est indisponible. Vérifie que le site a bien été construit par GitHub Actions.'));},cleanup=()=>{w.removeEventListener('message',onMsg);w.removeEventListener('error',onErr);};w.addEventListener('message',onMsg);w.addEventListener('error',onErr);w.postMessage({type:'catalog'});
 }).then(m=>{models=m.filter(x=>Array.isArray(x.stems)&&x.stems.length>=4).sort((a,b)=>Number(b.id==='onnx-wasm')-Number(a.id==='onnx-wasm')||a.stems.length-b.stems.length||a.size_mb-b.size_mb);if(!models.length)throw Error('Aucun modèle compatible');$('model').replaceChildren();for(const x of models){let o=document.createElement('option');o.value=x.id;o.textContent=x.id==='onnx-wasm'?'4 pistes · CPU (mode secours)':x.id==='onnx-gpu'?'4 pistes · ONNX GPU (expérimental)':x.stems.length+' pistes · '+x.label+' · GPU';$('model').appendChild(o);}if(!locked)$('separate').disabled=false;return models;}).catch(e=>{catalogPromise=null;worker?.terminate();worker=null;$('model').replaceChildren(new Option('Moteur non chargé',''));$('separate').disabled=true;toast(e.message,true);throw e;});return catalogPromise;}
function runDSP(data,onProgress){return new Promise((resolve,reject)=>{const w=makeWorker('./dsp-worker.js');w.onmessage=({data:m})=>{if(m.type==='progress')onProgress?.(m.fraction);else{w.terminate();m.type==='error'?reject(new Error(m.message)):resolve(m.result);}};w.onerror=()=>{w.terminate();reject(Error('Calcul audio interrompu. Mémoire insuffisante ou navigateur incompatible.'));};w.postMessage(data);});}
async function refresh(){let rows=[];try{rows=await listSongs();dbOK=true;}catch{dbOK=false;}$('songList').replaceChildren();$('songCount').textContent=rows.length;if(!rows.length){let d=document.createElement('div');d.className='empty';d.textContent='Aucun morceau enregistré pour le moment.';$('songList').appendChild(d);}
 for(const s of rows.sort((a,b)=>b.created-a.created)){let row=document.createElement('div');row.className='song';let open=document.createElement('button');open.className='song-open';const icon=document.createElement('span');icon.className='mini-cover';icon.textContent='♫';const info=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=s.name;meta.textContent=time(s.duration)+(s.stems?.length?' · '+s.stems.length+' pistes':' · Original');info.append(title,meta);open.append(icon,info);open.onclick=()=>loadSong(s.id);const del=document.createElement('button');del.className='song-delete';del.textContent='×';del.setAttribute('aria-label','Supprimer '+s.name);del.onclick=async()=>{if(locked||!confirm('Supprimer ce morceau de cet appareil ?'))return;try{await deleteSong(s.id);await refresh();}catch(e){error(e);}};row.append(open,del);$('songList').appendChild(row);}
}
async function persist(){try{await saveSong(song);dbOK=true;}catch{toast('Stockage local indisponible ou saturé. Exporte tes pistes avant de fermer.',true);dbOK=false;}}
async function importFile(file){
 if(locked||!file)return;const movie=isMovie(file);if(file.size>(movie?1024:150)*1024*1024){error(Error(movie?'Vidéo trop volumineuse (1 Go maximum).':'Fichier audio trop volumineux (150 Mo maximum).'));return;}
 setLock(true);stop();$('diagnostic').hidden=true;progress('Importation','Lecture du fichier…');
 try{
  let pcm,source=file,nativeError;
  if(movie){progress('Extraction de l’audio','Lecture de la piste audio, sans charger la vidéo…');try{source=await extractMp4Audio(file);}catch(e){nativeError=e;source=file;}}
  if(!movie||source!==file||file.size<45*1024*1024){
    try{pcm=await readPCM(source);}catch(e){nativeError=e;if(e.message.includes('8 minutes'))throw e;}
  }
  if(!pcm){
   if(source.size>150*1024*1024)throw Error('Cette vidéo ne peut pas être extraite directement. Essaie une vidéo MP4/MOV plus courte, ou exporte son audio en M4A.');
   progress('Extraction de l’audio','Conversion locale de la piste audio…');
   let converted;try{converted=await extract(source,p=>progress('Extraction de l’audio','Conversion locale…',p));}catch(e){throw Error('Impossible de convertir ce fichier. '+(e.message||e)+ (nativeError?' · Décodage : '+nativeError.message:''));}
   pcm=await readPCM(converted);
  }
  if(pcm.left.length<SR*.25)throw Error('Le fichier audio est trop court ou ne contient pas de son utilisable.');
  const track={name:'original',...pcm};
  const item={id:crypto.randomUUID?.()||String(Date.now()),name:(file.name||'Enregistrement').replace(/\.[^.]+$/,''),created:Date.now(),duration:pcm.left.length/SR,original:wav(track),analysis:null,stems:[]};
  // Show the playable track before expensive analysis and database persistence.
  song=item;dbOK=true;showSong(item,[track]);progress('Analyse musicale','Estimation du BPM et de la tonalité…');
  try{const seconds=Math.min(track.left.length,SR*90),short={left:track.left.slice(0,seconds),right:track.right.slice(0,seconds)};item.analysis=await runDSP({type:'analyze',track:short,sampleRate:SR});refreshSettings();}catch{item.analysis={bpm:null,key:null,mode:null};toast('Analyse indisponible ; la lecture reste possible.',true);}
  await persist();$('songMeta').textContent='Original importé · '+(dbOK?'Sur cet appareil':'Non enregistré');if(item.duration>150)toast('Morceau long : la séparation peut être limitée par la mémoire de l’iPhone.');
 }catch(e){error(e);}finally{setLock(false);}
}
async function loadSong(id){if(locked)return;setLock(true);progress('Ouverture du morceau','Chargement local…');try{const item=await getSong(id);if(!item)throw Error('Ce morceau n’existe plus');const tracks=[{name:'original',...await readPCM(item.original)}];for(const s of item.stems||[]){tracks.push({name:s.name,...await readPCM(s.blob)});}showSong(item,tracks);}catch(e){error(e);}finally{setLock(false);}}
function showSong(item,tracks){stop();releaseNative();song=item;raw=tracks;rendered=raw;settings={tempo:1,pitch:0};vols={};muted.clear();solos.clear();for(const t of raw)vols[t.name]=1;mode=raw.length>1?'mix':'original';offset=0;buffers.clear();$('library').hidden=true;$('studio').hidden=false;$('songTitle').textContent=item.name;$('songMeta').textContent=(raw.length>1?raw.length-1+' pistes séparées':'Original importé')+' · '+(dbOK?'Sur cet appareil':'Non enregistré');$('duration').textContent=time(item.duration);$('seek').value=0;$('tempo').value=100;$('pitch').value=0;refreshSettings();renderTracks();peaks=waveform(raw[0],120);drawWave(0);updateTime();window.scrollTo(0,0);catalog().catch(()=>{});}
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';importFile(f);};$('video').onchange=e=>{const f=e.target.files[0];e.target.value='';importFile(f);};$('dropzone').ondragover=e=>{e.preventDefault();$('dropzone').classList.add('drag');};$('dropzone').ondragleave=()=>$('dropzone').classList.remove('drag');$('dropzone').ondrop=e=>{e.preventDefault();$('dropzone').classList.remove('drag');importFile(e.dataTransfer.files[0]);};
$('demo').onclick=async()=>{if(locked)return;try{const res=await fetch('./demo.mp3');if(!res.ok)throw Error('Extrait indisponible');await importFile(new File([await res.blob()],'Extrait Band Studio.mp3',{type:'audio/mpeg'}));}catch(e){error(e);}};
$('back').onclick=()=>{if(locked)return;stop();releaseNative();song=null;raw=[];rendered=[];buffers.clear();$('studio').hidden=true;$('library').hidden=false;refresh();window.scrollTo(0,0);};
function selectedTracks(){return mode==='mix'&&rendered.length>1?rendered.slice(1):rendered.slice(0,1);}
function gain(t){if(t.name==='original')return 1;return muted.has(t.name)||(solos.size&&!solos.has(t.name))?0:vols[t.name]??1;}
function duration(){return rendered.length?rendered[0].left.length/SR:0;}
function position(){return Math.max(0,playing?(nativeActive?nativeAudio.currentTime:offset+context().currentTime-started):offset);}
function drawWave(fraction){const c=$('wave'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;if(c.width!==Math.round(w*devicePixelRatio)||c.height!==Math.round(h*devicePixelRatio)){c.width=w*devicePixelRatio;c.height=h*devicePixelRatio;}const g=c.getContext('2d');g.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);g.clearRect(0,0,w,h);for(let i=0;i<peaks.length;i++){const x=i*w/peaks.length,y=Math.max(3,peaks[i]*h*.93);g.fillStyle=i/peaks.length<=fraction?'#c8f76d':'#546260';g.fillRect(x,(h-y)/2,Math.max(1,w/peaks.length-2),y);}}
function updateTime(){const dur=duration(),pos=Math.min(dur,position());$('current').textContent=time(pos);$('end').textContent=time(dur);$('seek').value=dur?pos/dur:0;drawWave(dur?pos/dur:0);}
// Use iOS's native media player for the original or transformed original. Only the
// multi-track mixer uses Web Audio, where a single clock keeps the stems aligned.
const nativeAudio=document.createElement('audio');nativeAudio.preload='metadata';nativeAudio.playsInline=true;nativeAudio.hidden=true;document.body.appendChild(nativeAudio);
let nativeActive=false,nativeURL=null,nativeTrack=null,playSerial=0;
function releaseNative(){nativeAudio.pause();nativeAudio.removeAttribute('src');nativeAudio.load();if(nativeURL)URL.revokeObjectURL(nativeURL);nativeURL=null;nativeTrack=null;nativeActive=false;}
function markPlaying(){playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause');tick();}
nativeAudio.addEventListener('ended',()=>{if(nativeActive){stop();offset=0;updateTime();}});
nativeAudio.addEventListener('error',()=>{if(nativeActive){stop();error(Error('Le lecteur natif n’a pas pu lire cette piste. Réessaie après réouverture du morceau.'));}});
function tick(){if(!playing)return;const d=duration();if(position()>=d){if(loop){start(0).catch(error);return;}stop();offset=0;updateTime();return;}updateTime();raf=requestAnimationFrame(tick);}
function stop(){if(playing)offset=Math.min(duration(),position());playSerial++;playing=false;nativeAudio.pause();nativeActive=false;cancelAnimationFrame(raf);for(const s of sources){try{s.stop();s.disconnect();}catch{}}for(const n of nodes){try{n.disconnect();}catch{}}sources=[];nodes=[];$('play').textContent='▶';$('play').setAttribute('aria-label','Lire');}
async function start(at=offset){
 if(!rendered.length)return;stop();const serial=playSerial,d=duration();offset=Math.min(Math.max(0,at),Math.max(0,d-.01));const tracks=selectedTracks();
 if(tracks.length===1&&tracks[0].name==='original'){
  const track=tracks[0];if(nativeTrack!==track){releaseNative();nativeTrack=track;nativeURL=URL.createObjectURL(track===raw[0]&&song.original?song.original:wav(track));nativeAudio.src=nativeURL;}
  nativeActive=true;nativeAudio.loop=loop;
  const target=offset;try{nativeAudio.currentTime=target;}catch{}
  // Calling play before any await preserves Safari's user activation.
  const promise=nativeAudio.play();try{await promise;if(serial!==playSerial)return;try{if(Math.abs(nativeAudio.currentTime-target)>.5)nativeAudio.currentTime=target;}catch{}markPlaying();}catch(e){if(serial===playSerial){nativeActive=false;error(Error('Lecture audio bloquée : touche à nouveau Lire. '+(e.message||e)));}}return;
 }
 const c=context();try{await Promise.race([c.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Le moteur du mixeur n’a pas démarré. Ferme et rouvre le morceau, puis touche Lire.')),4000))]);}catch(e){error(e);return;}if(serial!==playSerial)return;if(c.state!=='running'){error(Error('Le moteur du mixeur est interrompu. Relance la lecture.'));return;}
 const when=c.currentTime+.035;for(const t of tracks){let b=buffers.get(t.name);if(!b){b=audioBuffer(t);buffers.set(t.name,b);}const s=c.createBufferSource(),g=c.createGain();s.buffer=b;g.gain.value=gain(t);s.connect(g);g.connect(c.destination);s.start(when,Math.max(0,Math.min(offset,b.duration-.001)));sources.push(s);nodes.push(g);}started=when;markPlaying();
}
function setPosition(p){const was=playing;stop();offset=Math.min(Math.max(0,p),Math.max(0,duration()-.01));updateTime();if(was)start(offset).catch(error);}
$('play').onclick=()=>playing?(stop(),updateTime()):start().catch(error);$('rewind').onclick=()=>setPosition(position()-10);$('forward').onclick=()=>setPosition(position()+10);$('seek').oninput=e=>setPosition(+e.target.value*duration());$('loop').onclick=()=>{loop=!loop;nativeAudio.loop=loop;$('loop').setAttribute('aria-pressed',loop);};window.addEventListener('resize',()=>{if(song)updateTime()});
function changeMode(m){if(mode===m)return;const was=playing;stop();mode=m;renderTracks();if(was)start(offset).catch(error);}
$('originalMode').onclick=()=>changeMode('original');$('mixMode').onclick=()=>changeMode('mix');
function updateGains(){const t=selectedTracks();nodes.forEach((g,i)=>g.gain.setTargetAtTime(gain(t[i]),context().currentTime,.015));}
function renderTracks(){
 const has=raw.length>1;$('trackControls').hidden=!has;$('separationControls').hidden=has;$('separationHint').textContent=has?(raw.length-1)+' pistes disponibles sur cet appareil.':'Les pistes sont calculées sur ton appareil.';$('originalMode').setAttribute('aria-pressed',mode==='original');$('mixMode').setAttribute('aria-pressed',mode==='mix');$('tracks').replaceChildren();$('individualExports').replaceChildren();
 for(const t of raw.slice(1)){const n=t.name,row=document.createElement('div');row.className='track';const header=document.createElement('div');header.className='track-heading';const label=document.createElement('span');label.className='track-name';const dot=document.createElement('i');dot.className='track-dot';dot.style.background=colors[n]||'#c8f76d';label.append(dot,document.createTextNode(names[n]||n));const actions=document.createElement('div');actions.className='track-actions';const percent=document.createElement('span');percent.textContent=Math.round((vols[n]??1)*100)+'%';const mute=document.createElement('button');mute.textContent='M';mute.title='Muet';mute.setAttribute('aria-label','Muet '+(names[n]||n));mute.setAttribute('aria-pressed',muted.has(n));mute.onclick=()=>{muted.has(n)?muted.delete(n):muted.add(n);mute.setAttribute('aria-pressed',muted.has(n));updateGains();};const solo=document.createElement('button');solo.textContent='S';solo.title='Solo';solo.setAttribute('aria-label','Solo '+(names[n]||n));solo.setAttribute('aria-pressed',solos.has(n));solo.onclick=()=>{solos.has(n)?solos.delete(n):solos.add(n);solo.setAttribute('aria-pressed',solos.has(n));updateGains();};actions.append(percent,mute,solo);header.append(label,actions);const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=100;slider.step=1;slider.value=(vols[n]??1)*100;slider.setAttribute('aria-label','Volume '+(names[n]||n));slider.oninput=()=>{vols[n]=+slider.value/100;percent.textContent=slider.value+'%';updateGains();};row.append(header,slider);$('tracks').appendChild(row);
 const exp=document.createElement('button');exp.className='button secondary';exp.textContent=(names[n]||n)+' · WAV';exp.disabled=locked;exp.onclick=()=>{if(!locked){const tr=rendered.find(x=>x.name===n);download(wav(tr),safeName(song.name)+'-'+n+'.wav');}};$('individualExports').appendChild(exp);
 }
}
$('reseparate').onclick=()=>{if(locked)return;$('separationControls').hidden=false;$('trackControls').hidden=true;catalog().catch(()=>{});};
$('separate').onclick=async()=>{
 if(locked||!song||!models.length)return;const model=models.find(m=>m.id===$('model').value);if(!model)return;
 if(model.id==='onnx-wasm'&&song.duration>60&&!confirm('Le mode CPU peut être très lent, surtout sur iPhone. Pour le premier essai, utilise de préférence l’extrait intégré de 20 secondes. Continuer ?'))return;
 if(song.duration>180&&!confirm('Ce morceau dure plus de 3 minutes. La séparation peut être très lente ou manquer de mémoire sur iPhone. Continuer ?'))return;
 if(raw.length>1&&!confirm('Remplacer les pistes séparées précédentes ?'))return;
 stop();setLock(true,true);$('diagnostic').hidden=true;progress('Préparation du modèle','Chargement…');
 try{
 async function runModel(chosen){worker?.terminate();worker=null;const w=ensureEngine();return new Promise((resolve,reject)=>{let settled=false;let watchdog;function arm(){clearTimeout(watchdog);watchdog=setTimeout(()=>fail(Error('Aucun progrès depuis 5 minutes. Le moteur peut être bloqué ou trop lent pour cet appareil.')),300000);}function clean(){clearTimeout(watchdog);w.removeEventListener('message',msg);w.removeEventListener('error',err);}function fail(e){if(settled)return;settled=true;clean();reject(e);}function msg({data}){if(data.type==='progress'){arm();progress(data.stage,data.detail,data.fraction);}else if(data.type==='result'){if(settled)return;settled=true;clean();resolve(data);}else if(data.type==='error')fail(Error(data.message));}function err(e){e.preventDefault();fail(Error('Le moteur '+chosen.label+' s’est arrêté : '+(e.message||'erreur du navigateur ou mémoire insuffisante')));}currentCancel=()=>{w.terminate();worker=null;catalogPromise=null;fail(Error('Séparation annulée'));};w.addEventListener('message',msg);w.addEventListener('error',err);arm();const left=raw[0].left.slice(),right=raw[0].right.slice();w.postMessage({type:'separate',model:chosen,left,right,sampleRate:SR},[left.buffer,right.buffer]);});}
 let result;
 try{result=await runModel(model);}catch(e){
  if(e.message==='Séparation annulée'||model.id==='onnx-wasm'||model.stems.length!==4)throw e;
  const fallback=models.find(x=>x.id==='onnx-wasm');if(!fallback)throw e;
  if(!confirm('Le moteur GPU a échoué. Essayer le moteur CPU à 4 pistes ? Il est plus lent.'))throw e;
  $('model').value=fallback.id;progress('Mode secours CPU','Le moteur GPU a échoué. Nouveau calcul…');result=await runModel(fallback);
 }
 const tracks=[];for(let i=0;i<result.names.length;i++){const len=result.samples,base=i*2*len;tracks.push({name:result.names[i],left:new Float32Array(result.audio.buffer,base*4,len),right:new Float32Array(result.audio.buffer,(base+len)*4,len)});}
 progress('Enregistrement','Préparation des pistes WAV…');song.stems=tracks.map(t=>({name:t.name,blob:wav(t)}));await persist();raw=[raw[0],...tracks];rendered=raw;mode='mix';settings={tempo:1,pitch:0};vols={};muted.clear();solos.clear();for(const t of raw)vols[t.name]=1;buffers.clear();offset=0;$('tempo').value=100;$('pitch').value=0;$('songMeta').textContent=tracks.length+' pistes séparées · '+(dbOK?'Sur cet appareil':'Non enregistré');refreshSettings();renderTracks();updateTime();toast('Séparation terminée.');
 }catch(e){error(e);renderTracks();}finally{worker?.terminate();worker=null;catalogPromise=null;setLock(false);}
};
function refreshSettings(){
 const a=song?.analysis||{},t=+$('tempo').value,p=+$('pitch').value;$('tempoVal').textContent=t+' %';$('pitchVal').textContent=(p>0?'+':'')+p+' demi-ton'+(Math.abs(p)>1?'s':'');const k=transposedKey(a.key,p);$('pitchPreview').textContent=(k?'Tonalité prévue : '+k+' '+(a.mode||'')+' · ':'')+(a.bpm?'Tempo prévu : '+Math.round(a.bpm*t/100)+' BPM':'Vitesse et tonalité indépendantes.');
 $('bpm').textContent=a.bpm?Math.round(a.bpm*settings.tempo):'—';$('key').textContent=transposedKey(a.key,settings.pitch)||'—';$('keyMode').textContent=a.mode?a.mode+' · estimée':'Estimation';
}
$('tempo').oninput=refreshSettings;$('pitch').oninput=refreshSettings;
async function apply(){if(locked||!song)return;const tempo=+$('tempo').value/100,pitch=+$('pitch').value;if(tempo===settings.tempo&&pitch===settings.pitch)return;stop();const originalPosition=offset*settings.tempo;setLock(true);try{buffers.clear();rendered=raw;progress('Réglages audio','Modification de la vitesse et de la hauteur…');if(tempo!==1||pitch!==0)rendered=await runDSP({type:'transform',tracks:raw,tempo,pitch},p=>progress('Réglages audio','Rendu synchronisé des pistes',p));settings={tempo,pitch};offset=Math.min(duration(),originalPosition/tempo);refreshSettings();updateTime();toast('Réglages appliqués.');}catch(e){rendered=raw;settings={tempo:1,pitch:0};offset=0;$('tempo').value=100;$('pitch').value=0;refreshSettings();updateTime();error(e);}finally{setLock(false);}}
$('apply').onclick=apply;$('reset').onclick=()=>{$('tempo').value=100;$('pitch').value=0;refreshSettings();apply();};
function safeName(s){return s.replace(/[^\p{L}\p{N} _.-]/gu,'_').slice(0,80)||'BandStudio';}
function mixBlob(){const t=selectedTracks();return wav(mix(t,t.map(gain)));}
$('export').onclick=()=>{if(!locked&&song)download(mixBlob(),safeName(song.name)+'-mix.wav');};
$('exportMp3').onclick=async()=>{if(locked||!song)return;setLock(true);progress('Export MP3','Encodage local…');try{const blob=await mp3(mixBlob(),p=>progress('Export MP3','Encodage local…',p));download(blob,safeName(song.name)+'-mix.mp3');}catch(e){error(e);}finally{setLock(false);}};
refresh();
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js?v=02',{updateViaCache:'none'}).then(r=>r.update().catch(()=>{})).catch(()=>{});let updating=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!updating&&!song&&!locked){updating=true;location.reload();}});}
