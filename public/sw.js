const CACHE='bandstudio-shell-04';
const shell=['./','./index.html','./src-v04/style.css','./src-v04/app.js','./src-v04/audio.js','./src-v04/dsp.js','./src-v04/dsp-worker.js','./src-v04/db.js','./src-v04/mp4-audio.js','./src-v04/media-sample.js','./src-v04/audio-import.js','./vendor/soundtouch/node.js','./vendor/soundtouch/soundtouch-processor.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./demo.mp3'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('bandstudio-shell-')&&k!==CACHE)||k==='bandstudio-models-v1').map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(self.registration.scope))return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html')));return}
 e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(res=>{if(res.ok){const clone=res.clone();caches.open(CACHE).then(c=>c.put(e.request,clone)).catch(()=>{});}return res;})));
});
