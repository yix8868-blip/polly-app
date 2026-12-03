/* Two browser-local copies. No account, device fingerprint, or server upload. */
const PollyProgress=(()=>{
 let db=null,opening=null,key='',pending=null,timer=null,localOK=false,diskOK=false,lastSaved=0,phase='idle';
 const valid=s=>s&&typeof s==='object'&&s.records&&typeof s.records==='object'&&Array.isArray(s.logs);
 // A slow read is not an empty database. Never let startup write over a checkpoint
 // merely because iOS took longer to reopen its storage after a cold launch.
 const deadline=(p,ms)=>new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('STORAGE_TIMEOUT')),ms);p.then(v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)})});
 function open(){
  if(db)return Promise.resolve(db);if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
   try{if(typeof indexedDB==='undefined')return resolve(null);const r=indexedDB.open('polly-device-progress',1);
    r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('snapshots'))r.result.createObjectStore('snapshots')};
    r.onsuccess=()=>{db=r.result;db.onversionchange=()=>{db.close();db=null;opening=null};resolve(db)};r.onerror=()=>{opening=null;resolve(null)};r.onblocked=()=>{opening=null;reject(Error('STORAGE_BUSY'))};
   }catch{resolve(null)}
  });return opening;
 }
 function read(database,id){return new Promise((resolve,reject)=>{try{const r=database.transaction('snapshots').objectStore('snapshots').get(id);r.onsuccess=()=>resolve(valid(r.result)?r.result:null);r.onerror=()=>reject(Error('STORAGE_READ_FAILED'))}catch(error){reject(error)}})}
 const epoch=s=>Number(s?.resetAt)||0;
 function localEpoch(id){try{return Number(localStorage.getItem(id+'-reset'))||0}catch{return 0}}
 function writeDisk(value){
  if(!db)return Promise.resolve(false);
  return new Promise(resolve=>{
   try{
    const t=db.transaction('snapshots','readwrite');
    const store=t.objectStore('snapshots'),previous=store.get(key);
    let accepted=false;
    // A queued save in an older tab must not resurrect deleted progress.
    previous.onsuccess=()=>{
     if(epoch(previous.result)>epoch(value))return;
     store.put(value,key);accepted=true;
    };
    t.oncomplete=()=>resolve(accepted);
    t.onerror=t.onabort=()=>resolve(false);
   }catch{resolve(false)}
  });
 }
 async function flush(){
  clearTimeout(timer);timer=null;if(phase!=='ready'||!pending||!db)return false;
  const value=pending;pending=null;
  if(localEpoch(key)>epoch(value))return false;
  diskOK=await writeDisk(value);
  if(diskOK)lastSaved=Math.max(lastSaved,value.savedAt||0);
  return diskOK;
 }
 async function load(id,fallback){
  key=id;phase='loading';const candidates=valid(fallback)?[fallback]:[];
  for(const k of [id,id+'-backup'])try{const s=JSON.parse(localStorage.getItem(k));if(valid(s))candidates.push(s)}catch{}
  try{const database=await deadline(open(),12000);
   if(database){const s=await deadline(read(database,id),12000);if(s){candidates.push(s);diskOK=true}}
  }catch(error){phase='error';throw error}
  // An older reset generation loses even when a stale tab has a later timestamp.
  let chosen=candidates.reduce((best,s)=>{
   if(!best||epoch(s)>epoch(best))return s;
   return epoch(s)===epoch(best)&&(s.savedAt||0)>(best.savedAt||0)?s:best;
  },null)||fallback;
  const resetAt=localEpoch(id);
  if(resetAt>epoch(chosen))chosen={records:{},logs:[],resetAt,savedAt:resetAt};
  lastSaved=chosen?.savedAt||0;phase='ready';return chosen;
 }
 function save(id,state){
  if(phase!=='ready'||key!==id||localEpoch(id)>epoch(state))return false;
  state.savedAt=Math.max(Date.now(),(state.savedAt||0)+1);const json=JSON.stringify(state);
  try{localStorage.setItem(id,json);localOK=localStorage.getItem(id)===json;if(localOK)lastSaved=state.savedAt}catch{localOK=false}
  pending=JSON.parse(json);clearTimeout(timer);if(db)timer=setTimeout(flush,100);return localOK||diskOK;
 }
 async function reset(id,state){
  if(phase!=='ready'||key!==id||!valid(state))return false;
  phase='resetting';clearTimeout(timer);timer=null;
  const time=Math.max(Date.now(),lastSaved+1,localEpoch(id)+1);
  const value={...state,resetAt:time,savedAt:time};
  const durable=await writeDisk(value);
  const json=JSON.stringify(value);
  let local=false;
  try{localStorage.setItem(id,json);local=localStorage.getItem(id)===json}catch{}
  if(!durable&&!local){
   phase='ready';
   if(pending&&db)timer=setTimeout(flush,100);
   return false;
  }
  try{localStorage.setItem(id+'-reset',String(time));localStorage.removeItem(id+'-backup')}catch{}
  pending=null;localOK=local;diskOK=durable;lastSaved=time;phase='ready';
  state.resetAt=time;state.savedAt=time;
  return true;
 }
 function status(){return {local:localOK,durable:diskOK,savedAt:lastSaved,phase}}
 return {load,save,flush,reset,status};
})();
