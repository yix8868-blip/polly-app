const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'../../public'),source=fs.readFileSync(path.join(root,'app.js'),'utf8'),words=JSON.parse(fs.readFileSync(path.join(root,'words.json'))),details=JSON.parse(fs.readFileSync(path.join(root,'details.json'))),key='little-sprout-kids-v1';
function phone(storage=new Map(),date='2026-11-20'){
 let now=date+'T12:00:00+08:00',blob;
 class Clock extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return new Date(now).getTime()}}
 const elements={view:{innerHTML:''},nav:{innerHTML:''}},listeners={};
 const ctx={assert,console,Learning:require('../../public/learning.js'),fixtureWords:words,fixtureDetails:details,Date:Clock,Math,JSON,performance:{now:()=>0},innerHeight:844,confirm:()=>true,
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},navigator:{},window:{addEventListener(){},removeEventListener(){}},
  document:{hidden:false,addEventListener:(k,f)=>listeners[k]=f,querySelector:s=>s==='#view'?elements.view:s==='#nav'?elements.nav:null,getElementById:()=>null,createElement:()=>({click(){}})},
  fetch:()=>new Promise(()=>{}),setTimeout(){},clearTimeout(){},setInterval(){},matchMedia:()=>({matches:false}),Blob,URL:{createObjectURL:b=>(blob=b,'blob:test'),revokeObjectURL(){}}};
 vm.createContext(ctx);for(const file of ['quantity-art.js','artwork.js','library.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);vm.runInContext(fs.readFileSync(path.join(root,'experience.js'),'utf8'),ctx);vm.runInContext(source,ctx);vm.runInContext('words=fixtureWords;details=fixtureDetails;toast=()=>{};nav("feed")',ctx);
 return {storage,run:code=>vm.runInContext(code,ctx),setDay:d=>now=d+'T12:00:00+08:00',listeners,exported:async()=>{vm.runInContext('exportData()',ctx);return JSON.parse(await blob.text())},import:async data=>{ctx.file={files:[{size:JSON.stringify(data).length,text:async()=>JSON.stringify(data)}],value:'x'};await vm.runInContext('importProgress(file)',ctx)}};
}
module.exports={phone,words,details,key};
