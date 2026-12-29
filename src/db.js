const DB='bandstudio-web-v1';
let db;
function open(){return db??=(new Promise((resolve,reject)=>{const r=indexedDB.open(DB,2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('songs'))r.result.createObjectStore('songs',{keyPath:'id'});if(!r.result.objectStoreNames.contains('meta'))r.result.createObjectStore('meta',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Ferme les anciennes instances de Band Studio avant de réessayer.'));}));}
async function request(store,mode,fn){const d=await open();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode);const r=fn(tx.objectStore(store));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error||r.error);tx.onabort=()=>reject(tx.error||new Error('Stockage interrompu'));});}
const meta=s=>({id:s.id,duration:s.duration,analysis:s.analysis});
export async function listSongs(){const [rows,details]=await Promise.all([request('songs','readonly',s=>s.getAll()),request('meta','readonly',s=>s.getAll())]);const m=new Map(details.map(a=>[a.id,a]));return rows.map(s=>({...s,...m.get(s.id)}));}
export async function getSong(id){const [song,detail]=await Promise.all([request('songs','readonly',s=>s.get(id)),request('meta','readonly',s=>s.get(id))]);return song?{...song,...detail}:null;}
export async function saveSong(song){await request('songs','readwrite',s=>s.put(song));await saveMeta(song);}
export const saveMeta=song=>request('meta','readwrite',s=>s.put(meta(song)));
export async function deleteSong(id){const d=await open();return new Promise((resolve,reject)=>{const tx=d.transaction(['songs','meta'],'readwrite');tx.objectStore('songs').delete(id);tx.objectStore('meta').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Suppression interrompue'));});}
