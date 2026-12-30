export const DATA_CACHE='esri-poc-data-v2';
export const DB='esri-poc-state-v2';
export const urlFor=(revision,area,file)=>`/offline-data/v${revision}/${area}/${file}`;
export const sourceFor=(revision,area,file)=>`/source/v${revision}/${area}/${file}`;
const reqResult=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
async function db(){const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('state');return reqResult(request);}
export async function getState(key){const d=await db();try{return await reqResult(d.transaction('state').objectStore('state').get(key));}finally{d.close();}}
export async function putState(key,value){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('state','readwrite');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Aborted'));tx.objectStore('state').put(value,key);});}finally{d.close();}}
export async function digest(buffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');}
export async function checkedFetch(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(`${r.status} ${url}`);return r;}
export async function latest(){return (await (await checkedFetch('/source/latest.json')).json()).revision;}
export async function downloadArea(area,revision,onProgress=()=>{}){const manifest=await (await checkedFetch(sourceFor(revision,area,'manifest.json'))).json();if(manifest.area!==area||manifest.revision!==revision||!manifest.files.length)throw Error('Invalid manifest');const cache=await caches.open(DATA_CACHE);const expected=manifest.files.reduce((n,f)=>n+f.bytes,0);let done=0,bytes=0;let storage=await navigator.storage?.estimate?.();if(storage?.quota&&storage.quota-storage.usage<expected)throw Error('Insufficient browser storage');for(const f of manifest.files){if(!/^[\w./-]+$/.test(f.path)||f.path.includes('..'))throw Error('Invalid package path');const key=urlFor(revision,area,f.path);const r=await checkedFetch(sourceFor(revision,area,f.path));const b=await r.arrayBuffer();if(b.byteLength!==f.bytes||await digest(b)!==f.sha256)throw Error(`Integrity check failed: ${f.path}`);await cache.put(key,new Response(b,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}}));bytes+=b.byteLength;onProgress(++done,manifest.files.length,bytes);}
 // Commit only after every object is present and verified; failed downloads never replace previous active revision.
 await cache.put(urlFor(revision,area,'__ready.json'),new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));await putState(`area:${area}`,manifest);return manifest;}
export async function verifyArea(manifest){const cache=await caches.open(DATA_CACHE);const bad=[];let bytes=0;for(const f of manifest.files){const r=await cache.match(urlFor(manifest.revision,manifest.area,f.path));if(!r){bad.push(f.path);continue;}const b=await r.arrayBuffer();bytes+=b.byteLength;if(b.byteLength!==f.bytes||await digest(b)!==f.sha256)bad.push(f.path);}return {files:manifest.files.length,bad,bytes};}
export async function clearOfflineReadyFlag(area){const cache=await caches.open(DATA_CACHE);for(const r of await cache.keys()){const p=new URL(r.url).pathname;if(/^\/offline-data\/v\d+\/(west|east|phoenix)\/__ready\.json$/.test(p)&&p.split('/')[3]===area)await cache.delete(r);}}
export async function clearArea(area){const cache=await caches.open(DATA_CACHE);for(const r of await cache.keys()){const p=new URL(r.url).pathname;if(p.startsWith('/offline-data/')&&p.split('/')[3]===area)await cache.delete(r);}await putState(`area:${area}`,null);}

export async function readDownloadedJson(manifest, file) {
  const {area, revision, files} = manifest;
  const entry = files.find(resource => resource.path === file);
  if (!entry) throw Error('File is not part of the downloaded map: ' + file);
  const cache = await caches.open(DATA_CACHE);
  const resource = await cache.match(urlFor(revision, area, file));
  if (!resource) throw Error('Downloaded map is incomplete. Reconnect and download the area again.');
  return resource.json();
}
