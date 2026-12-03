const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').resolve(__dirname,'../public/progress.js'),'utf8')+';this.store=PollyProgress';
// Simulate actual asynchronous transactions, separate persistent disk and local stores.
function browser(disk=new Map(),local=new Map(),denyLocal=false,denyDisk=false,options={}){
 const database={objectStoreNames:{contains:()=>true},transaction(name,mode){
  let wrote=false;
  const t={objectStore(){return {
   get(k){const r={};setTimeout(()=>{
    if(options.readError){r.onerror?.();t.onerror?.();return}
    r.result=disk.get(k);r.onsuccess?.();
    if(!wrote&&mode==='readwrite')t.oncomplete?.();
   },options.readDelay||0);return r},
   put(value,k){wrote=true;queueMicrotask(()=>{
    if(options.writeError){t.onabort?.();return}
    disk.set(k,structuredClone(value));t.oncomplete?.();
   })}
  }}};return t;
 },close(){}};
 const ctx={console,JSON,Date,Promise,setTimeout,clearTimeout,localStorage:{getItem(k){if(denyLocal)throw Error('denied');return local.get(k)||null},setItem(k,v){if(denyLocal)throw Error('denied');local.set(k,v)},removeItem:k=>local.delete(k)},indexedDB:{open(){const r={};setTimeout(()=>{if(denyDisk)r.onerror?.();else{r.result=database;r.onsuccess?.()}},options.openDelay||0);return r}}};vm.createContext(ctx);vm.runInContext(source,ctx);return ctx.store;
}
(async()=>{
 const key='test-device',disk=new Map(),local=new Map();let store=browser(disk,local);await store.load(key,{records:{},logs:[]});const progress={records:{pear:{completedOn:'2026-11-23',wrong:2,due:'2026-11-24'}},logs:[{id:'pear',ok:false}],activeRound:{index:4}};
 store.save(key,progress);await store.flush();assert(store.status().local&&store.status().durable);assert.equal(disk.get(key).activeRound.index,4);
 // Closing a tab/reopening works with a fresh JS runtime. Loss/denial of localStorage
 // still recovers the independent IndexedDB copy, including errors and the cursor.
 store=browser(disk,new Map(),true);const restored=await store.load(key,{records:{},logs:[]});assert.equal(restored.records.pear.wrong,2);assert.equal(restored.activeRound.index,4);restored.activeRound.index=9;store.save(key,restored);await store.flush();assert.equal(disk.get(key).activeRound.index,9);
 const stale=new Map([[key,JSON.stringify(progress)]]);const newest=await browser(disk,stale).load(key,{records:{},logs:[]});assert.equal(newest.activeRound.index,9,'a stale local copy must not reset a newer disk checkpoint');
 const separate=await browser().load(key,{records:{},logs:[]});assert.equal(Object.keys(separate.records).length,0,'different devices stay separate');
 const localOnly=browser(new Map(),local,false,true);assert.equal((await localOnly.load(key,{})).activeRound.index,4,'local progress still works if IndexedDB is unavailable');
 const blocked=browser(new Map(),new Map(),true,true);await blocked.load(key,{records:{},logs:[]});assert.equal(blocked.save(key,{records:{},logs:[]}),false,'blocked storage is reported instead of claiming saved');
 const slowDisk=new Map(disk),slow=browser(slowDisk,new Map(),true,false,{openDelay:850,readDelay:450});const loading=slow.load(key,{records:{},logs:[]});assert.equal(slow.save(key,{records:{},logs:[]}),false,'startup cannot write before the durable checkpoint has been read');const recovered=await loading;assert.equal(recovered.activeRound.index,9,'cold launch waits for storage beyond the former 700/300 ms cutoffs');assert.equal(slowDisk.get(key).activeRound.index,9);
 const failed=browser(new Map(disk),new Map(),true,false,{readError:true});await assert.rejects(failed.load(key,{records:{},logs:[]}));assert.equal(failed.save(key,{records:{},logs:[]}),false,'failed restoration must not replace a checkpoint with empty progress');assert.equal(failed.status().phase,'error');
 // A confirmed reset replaces all checkpoints and prevents stale writes in other tabs.
 const resetLocal=new Map([[key,JSON.stringify(progress)],[key+'-backup',JSON.stringify(progress)]]);
 const resetDisk=new Map([[key,structuredClone(progress)]]);
 const primary=browser(resetDisk,resetLocal);
 const staleTab=browser(resetDisk,resetLocal),diskOnlyTab=browser(resetDisk,resetLocal,true);
 const [old,staleState,staleDiskState]=await Promise.all([primary.load(key,{}),staleTab.load(key,{}),diskOnlyTab.load(key,{})]);
 primary.save(key,old);
 diskOnlyTab.save(key,staleDiskState);
 const empty={records:{},logs:[],favorites:[],readingMode:'read'};
 assert(await primary.reset(key,empty));
 assert.equal(resetLocal.has(key+'-backup'),false);
 assert.equal(staleTab.save(key,staleState),false);
 assert.equal(await diskOnlyTab.flush(),false);
 for(const [noLocal,noDisk] of [[false,false],[true,false],[false,true]]){
  const after=await browser(resetDisk,resetLocal,noLocal,noDisk).load(key,{});
  assert.equal(Object.keys(after.records).length,0);
  assert.equal(after.activeRound,undefined);
  assert.equal(after.readingMode,'read');
 }
 const readOnly=browser(new Map([[key,progress]]),new Map(),true,false,{writeError:true});
 assert.equal((await readOnly.load(key,{})).activeRound.index,4);
 assert.equal(await readOnly.reset(key,{records:{},logs:[]}),false);
 assert.equal((await readOnly.load(key,{})).activeRound.index,4);
 console.log('PASS: restart clears both copies and pending writes, rejects stale tabs, and reports denied writes');
 console.log('PASS: fresh-runtime restore; independent local/IndexedDB checkpoints; denied storage fallback; latest checkpoint wins; errors and cursor retained; device isolation; save failure reporting');
})().catch(e=>{console.error(e);process.exitCode=1});
