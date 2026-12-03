const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../public');
const fixtureWords=JSON.parse(fs.readFileSync(path.join(root,'words.json'))),fixtureDetails=JSON.parse(fs.readFileSync(path.join(root,'details.json')));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function phone(saved=new Map()){
 const listeners={},windowListeners={},media=[],view={innerHTML:''},nav={innerHTML:''},toolbar={innerHTML:''};let gesture=false,reject=false,defer=null;
 class MediaAudio{
  constructor(){media.push(this);this.paused=true;this.plays=[]}
  setAttribute(){} removeAttribute(){} load(){} remove(){} pause(){this.paused=true}
  play(){this.plays.push({source:this.src,gesture});if(defer)return defer;if(reject||!gesture&&!this.allowed)return Promise.reject(Object.assign(Error('gesture required'),{name:'NotAllowedError'}));this.allowed=true;this.paused=false;this.onplaying?.();return Promise.resolve()}
 }
 class LocalURL extends URL{static createObjectURL(blob){return 'blob:'+blob.type+':'+Math.random()}static revokeObjectURL(){}}
 const ctx={assert,console,fixtureWords,fixtureDetails,Learning:require('../public/learning.js'),Date,Math,JSON,performance:{now:()=>0},innerHeight:844,Blob,URL:LocalURL,Response,Audio:MediaAudio,navigator:{audioSession:{type:'auto'}},location:{href:'https://test.example/app/'},
  localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},
  document:{hidden:false,body:{appendChild(){}},addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn),querySelector:s=>s==='#view'?view:s==='#nav'?nav:null,getElementById:id=>id==='toolbar'?toolbar:null},
  window:{addEventListener:(type,fn)=>(windowListeners[type]??=[]).push(fn),removeEventListener(){}},
  fetch:async url=>String(url).includes('.mp3')?new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'audio/mpeg'}}):new Promise(()=>{}),setTimeout,clearTimeout,setInterval(){},matchMedia:()=>({matches:false})};
 vm.createContext(ctx);for(const file of ['voice-pack.js','audio.js','quantity-art.js','artwork.js','library.js','experience.js','app.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);
 const run=code=>vm.runInContext(code,ctx);run('words=fixtureWords;details=fixtureDetails;toast=()=>{};nav("feed")');
 return{run,ctx,saved,media,toolbar,dispatch(type){gesture=true;for(const fn of listeners[type]||[])fn({isTrusted:true});gesture=false},deny(v){reject=v},defer(p){defer=p},hide(){ctx.document.hidden=true;for(const fn of listeners.visibilitychange||[])fn()},show(){ctx.document.hidden=false;for(const fn of listeners.visibilitychange||[])fn()}};
}
(async()=>{
 const saved=new Map([['little-sprout-kids-v1',JSON.stringify({records:{},logs:[],autoSpeak:true,soundChoiceMade:true})]]);
 const a=phone(saved);assert(a.run('state.autoSpeak'));assert(!a.run('soundUnlocked'));assert.match(a.toolbar.innerHTML,/关闭声音/);
 a.run('swipeBusy=true');a.dispatch('touchend');assert(a.media[0].plays[0].gesture,'the initial play call is synchronous in touchend');assert(a.media[0].plays[0].source.startsWith('blob:audio/wav'));assert.notEqual(typeof a.media[0].onended,'function','activation silence has no listening completion callback');
 await tick();assert(a.run('soundUnlocked'));assert.equal(a.media[0].plays.length,1,'do not read the departing card during the animation');a.run('swipeBusy=false;move()');await tick();assert.equal(a.run('current()[0]'),'dog');assert.equal(a.media.length,1,'the activated element must be reused');assert(!a.media[0].paused);assert(a.media[0].plays.at(-1).source.includes('dog')||a.media[0].plays.at(-1).source.startsWith('blob:audio/mpeg'));assert.equal(a.run('state.logs.length'),0);assert.equal(a.run('state.records.cat.wordHeard||0'),0);
 const restored=phone(saved);assert.equal(restored.run('current()[0]'),'dog');assert(restored.run('state.autoSpeak'));restored.run('move()');restored.dispatch('click');await tick();assert(restored.run('soundUnlocked'));assert(!restored.media[0].paused);assert.equal(restored.run('current()[0]'),'rabbit');
 const quiet=phone(new Map());quiet.dispatch('touchend');await tick();assert(quiet.run('state.autoSpeak'),'fresh users start with autoplay enabled');assert.equal(quiet.media.length,1,'fresh users can activate autoplay on first gesture');
 const rejected=phone(saved);rejected.deny(true);rejected.dispatch('touchend');await tick();assert(!rejected.run('soundUnlocked'));assert(rejected.run('state.autoSpeak'),'a rejected gesture must preserve the preference');assert.match(rejected.toolbar.innerHTML,/关闭声音/);rejected.deny(false);rejected.dispatch('click');await tick();assert(rejected.run('soundUnlocked'),'a later valid gesture retries');
 restored.hide();assert(!restored.run('soundUnlocked'));assert(restored.media[0].paused);restored.show();restored.dispatch('touchend');await tick();assert(restored.run('soundUnlocked'),'background and home-screen returns rearm on the next interaction');
 let release;const pending=phone(saved);pending.defer(new Promise(resolve=>release=resolve));pending.dispatch('touchend');pending.hide();release();await tick();assert(!pending.run('soundUnlocked'),'a late activation must not restart sound in the background');
 console.log('PASS: saved autoplay resumes on first touch/click after relaunch; synchronous gesture activation; one shared media element; no outgoing-card audio during animation; opt-out; rejection retry; background cancellation; progress retained');
})().catch(error=>{console.error(error);process.exitCode=1});
