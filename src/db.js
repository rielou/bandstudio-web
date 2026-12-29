const DB='bandstudio-web-v1';
let db;
function open(){return db??=(new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('songs',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}));}
async function request(mode,fn){const d=await open();return new Promise((resolve,reject)=>{const tx=d.transaction('songs',mode);const r=fn(tx.objectStore('songs'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error||r.error);tx.onabort=()=>reject(tx.error||new Error('Stockage interrompu'));});}
export const listSongs=()=>request('readonly',s=>s.getAll());
export const getSong=id=>request('readonly',s=>s.get(id));
export const saveSong=song=>request('readwrite',s=>s.put(song));
export const deleteSong=id=>request('readwrite',s=>s.delete(id));
