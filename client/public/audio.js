/* Small prerecorded media clips, warmed ahead of the card and replayed locally. */
const PollyAudio=(()=>{
 const CACHE='polly-audio-clips-v5',ready=new Map(),pending=new Map(),mediaWarm=new Map();
 let mediaMode=false;
 let audio=null,generation=0,file=null,activeFile=null,running=0,queue=[],cachePromise=null,activation=null,silence=null;
 const key=text=>String(text).trim().toLowerCase().replace(/[.!?]+$/,'');
 const clipFor=item=>typeof POLLY_VOICE_PACK!=='undefined'&&item.lang?.startsWith('en')?POLLY_VOICE_PACK.clips[key(item.text)]:null;
 const cache=()=>cachePromise||(cachePromise=typeof caches==='undefined'?Promise.resolve(null):caches.open(CACHE).catch(()=>null));
 const cacheKey=clip=>new URL('./__polly_audio__/v5/'+encodeURIComponent(clip.id+'-'+clip.kind),location.href).href;
 function touch(src){const entry=ready.get(src);if(entry){ready.delete(src);ready.set(src,entry)}return entry}
 function trim(){for(const [src,entry]of ready){if(ready.size<=32)break;if(src===activeFile)continue;URL.revokeObjectURL(entry.url);ready.delete(src)}}
 function warmNative(clip){
  if(mediaWarm.has(clip.file))return;
  // Cross-origin media can play even when an embedded host blocks fetch/CORS.
  // These elements only buffer; the single unlocked player remains responsible for sound.
  const buffer=new Audio();buffer.preload='auto';buffer.hidden=true;buffer.setAttribute('aria-hidden','true');buffer.setAttribute('data-polly-buffer',clip.id);buffer.src=clip.file;document.body.appendChild(buffer);mediaWarm.set(clip.file,buffer);buffer.load();
  while(mediaWarm.size>8){const [src,old]=mediaWarm.entries().next().value;old.removeAttribute('src');old.load();old.remove();mediaWarm.delete(src)}
 }
 async function download(src){const response=await fetch(src,{cache:'force-cache',credentials:'omit'});if(!response.ok)throw Error('Audio unavailable');return response}
 async function warm(clip){
  const id=cacheKey(clip);let response,timeout;
  const readDisk=cache().then(store=>store?.match(id)).catch(()=>null);
  // Embedded/mobile storage may stall. Disk reads must not hold the fetch queue.
  try{response=await Promise.race([readDisk,new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),40)})])}finally{clearTimeout(timeout)}
  if(!response){response=await download(clip.file);const copy=response.clone();cache().then(store=>store?.put(id,copy)).catch(()=>{})}
  const blob=await response.blob();if(!blob.size)throw Error('Empty audio');
  const entry={url:URL.createObjectURL(blob.type==='audio/mpeg'?blob:new Blob([blob],{type:'audio/mpeg'}))};ready.set(clip.file,entry);trim();return entry;
 }
 function pump(){while(running<3&&queue.length){const task=queue.shift();running++;warm(task.clip).then(task.resolve,error=>{mediaMode=true;warmNative(task.clip);task.resolve(null)}).finally(()=>{pending.delete(task.clip.file);running--;pump()})}}
 function prepare(clip,priority=false){
  if(!clip)return Promise.resolve(null);
  if(mediaMode||typeof fetch!=='function'||typeof URL?.createObjectURL!=='function'){warmNative(clip);return Promise.resolve(null)}
  const hit=touch(clip.file);if(hit)return Promise.resolve(hit);
  if(pending.has(clip.file)){if(priority){const at=queue.findIndex(t=>t.clip.file===clip.file);if(at>0)queue.unshift(...queue.splice(at,1))}return pending.get(clip.file)}
  let resolve;const promise=new Promise(r=>resolve=r);pending.set(clip.file,promise);const task={clip,resolve};priority?queue.unshift(task):queue.push(task);pump();return promise;
 }
 function preload(items){
  const clips=items.map(clipFor).filter(Boolean),wanted=new Set(clips.map(c=>c.file));
  queue=queue.filter(task=>{if(wanted.has(task.clip.file))return true;pending.delete(task.clip.file);task.resolve(null);return false});
  return Promise.all(clips.map((clip,i)=>prepare(clip,i===0)));
 }
 function stop(){generation++;if(audio){audio.onplaying=audio.onended=audio.onerror=null;audio.pause()}}
 function player(){
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  if(!audio){audio=new Audio();audio.preload='auto';audio.setAttribute('playsinline','');audio.volume=1;audio.muted=false;audio.hidden=true;audio.setAttribute('aria-hidden','true');document.body.appendChild(audio)}
  return audio;
 }
 // A new document needs a real gesture again. Prime the SAME media element from
 // touchend/click, before the 240ms card animation; loading a clip later is too late
 // for Safari's transient user activation. This short PCM silence never scores.
 function activate(){
  if(activation)return activation;
  try{
   if(typeof Audio!=='function')return Promise.resolve(false);
   stop();player();const token=generation;
   if(!silence){
    const bytes=new ArrayBuffer(524),wave=new DataView(bytes);
    for(const [offset,text]of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<text.length;i++)wave.setUint8(offset+i,text.charCodeAt(i));
    wave.setUint32(4,516,true);wave.setUint32(16,16,true);wave.setUint16(20,1,true);wave.setUint16(22,1,true);wave.setUint32(24,8000,true);wave.setUint32(28,16000,true);wave.setUint16(32,2,true);wave.setUint16(34,16,true);wave.setUint32(40,480,true);
    silence=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
   }
   file=silence;activeFile=null;audio.src=silence;audio.playbackRate=1;
   const started=audio.play();
   activation=Promise.resolve(started).then(()=>token===generation,()=>false).finally(()=>{activation=null});
   return activation;
  }catch{return Promise.resolve(false)}
 }
 function play(items,rate,callbacks){
  if(typeof Audio!=='function'||!items.length||!items.every(clipFor))return false;
  stop();const token=generation,clips=items.map(clipFor);let index=0;
  player();
  const valid=()=>token===generation;
  function fail(error){if(!valid())return;stop();file=null;callbacks.error?.(error)}
  function advance(){
   if(!valid())return;if(index>=clips.length){callbacks.finish?.();return}
   const clip=clips[index],item=items[index];activeFile=clip.file;let complete=false,started=false,retried=false;
   audio.setAttribute('data-native-buffered',String([...mediaWarm.values()].filter(a=>a.readyState>=3).length));audio.setAttribute('data-prefetch-capable',String(typeof URL.createObjectURL==='function'));audio.setAttribute('data-prefetch-ready',String(ready.size));const requested=typeof performance!=='undefined'?performance.now():0;audio.setAttribute('data-start-ms','');
   const finish=()=>{if(!valid()||complete)return;complete=true;callbacks.complete?.(item);index++;advance()};
   audio.onplaying=()=>{if(!valid()||started)return;started=true;if(typeof performance!=='undefined')audio.setAttribute('data-start-ms',String(Math.round(performance.now()-requested)));callbacks.start?.()};
   audio.onended=finish;
   const start=src=>{if(file!==src){file=src;audio.src=src}audio.playbackRate=Math.max(.6,Math.min(1.2,rate/.85));audio.preservesPitch=true;try{audio.currentTime=0}catch{}try{const result=audio.play();result?.catch(error=>{if(valid()&&error.name!=='AbortError')fail(error)})}catch(error){fail(error)}};
   const cached=touch(clip.file);
   audio.onerror=()=>{if(!valid())return;if(cached&&!retried){retried=true;URL.revokeObjectURL(cached.url);ready.delete(clip.file);cache().then(store=>store?.delete?.(cacheKey(clip))).catch(()=>{});start(clip.file);return}if(!cached&&!retried){retried=true;prepare(clip,true).then(entry=>{if(!valid())return;if(entry)start(entry.url);else fail(new Error('Audio unavailable'))});return}fail(new Error('Audio unavailable'))};
   // Call play within the tap/first sound gesture. A cold clip can stream directly;
   // ready clips use a tiny local Blob, with no long-file seek or network wait.
   start(cached?.url||clip.file);prepare(clip,true);trim();
  }
  advance();return true;
 }
 return {play,stop,clipFor,preload,activate};
})();
