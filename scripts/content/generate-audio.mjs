import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const tooling=process.env.POLLY_MEDIA_TOOLS||path.resolve(root,'../polly-voice-work');
const req=createRequire(path.join(tooling,'package.json'));
const {KokoroTTS}=await import(req.resolve('kokoro-js'));
const phonemizer=await import(req.resolve('phonemizer'));
const phonemize=phonemizer.phonemize||phonemizer.default.phonemize;
const scope={};vm.runInNewContext(fs.readFileSync(path.join(tooling,'node_modules/lamejs/lame.all.js'),'utf8'),scope);
const out=path.join(root,'tmp/content600'),cache=path.join(tooling,'clips-v15');fs.mkdirSync(cache,{recursive:true});fs.mkdirSync(path.join(out,'assets/audio/fast-v5'),{recursive:true});
const jobs=JSON.parse(fs.readFileSync(path.join(out,'speech-jobs.json'))),details=JSON.parse(fs.readFileSync(path.join(out,'details.json'))),words=JSON.parse(fs.readFileSync(path.join(out,'words.json')));
const tts=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'cpu'});
const key=s=>s.trim().toLowerCase().replace(/[.!?]+$/,'');const clips={},files=[],audit=[];const started=Date.now();
function readRaw(file){const b=fs.readFileSync(file);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))}
function trim(raw){const frame=120,energies=[];for(let i=0;i<raw.length;i+=frame){let e=0;for(let j=i;j<Math.min(raw.length,i+frame);j++)e+=raw[j]*raw[j];energies.push(Math.sqrt(e/Math.min(frame,raw.length-i)))}const peak=Math.max(...energies),threshold=Math.max(.0003,Math.min(.0012,peak*.01));let first=energies.findIndex(e=>e>threshold),last=energies.length-1;while(last>first&&energies[last]<=threshold)last--;if(first<0)throw Error('Silent speech');return raw.subarray(Math.max(0,first*frame-1200),Math.min(raw.length,(last+1)*frame+2880))}
function mp3(data,file){const pcm=new Int16Array(data.length);let peak=0;for(let i=0;i<data.length;i++){peak=Math.max(peak,Math.abs(data[i]));pcm[i]=Math.round(Math.max(-.99,Math.min(.99,data[i]))*30000)}const encoder=new scope.lamejs.Mp3Encoder(1,24000,64),parts=[];for(let i=0;i<pcm.length;i+=1152){const b=encoder.encodeBuffer(pcm.subarray(i,i+1152));if(b.length)parts.push(Buffer.from(b))}parts.push(Buffer.from(encoder.flush()));fs.writeFileSync(file,Buffer.concat(parts));return peak}
for(const job of jobs){const k=key(job.text);if(clips[k])continue;const cacheFile=path.join(cache,encodeURIComponent(job.id)+'-'+job.kind+'.f32');let raw;
 if(fs.existsSync(cacheFile))raw=readRaw(cacheFile);
 else if(job.existingWord){raw=readRaw(path.join(tooling,'clips-v3',job.id+'.f32'));fs.writeFileSync(cacheFile,Buffer.from(raw.buffer,raw.byteOffset,raw.byteLength))}
 else {const text=job.text.replace(/[.!?]+$/,'')+'.';raw=(await tts.generate(text,{voice:'af_heart',speed:1})).audio;fs.writeFileSync(cacheFile,Buffer.from(raw.buffer,raw.byteOffset,raw.byteLength))}
 const data=trim(raw),file='assets/audio/fast-v5/'+encodeURIComponent(job.id)+'-'+job.kind+'.mp3';const peak=mp3(data,path.join(out,file));
 if(data.length/24000<.15||data.length/24000>15||peak<.005)throw Error('Invalid speech '+job.id+' '+job.kind);
 clips[k]={file,text:job.text,id:job.id,kind:job.kind,standalone:true,duration:Number((data.length/24000).toFixed(4))};files.push(file);audit.push({...job,cacheFile,file,seconds:data.length/24000,peak});
 if(files.length%20===0){console.log(JSON.stringify({done:files.length,total:jobs.length,elapsed:Math.round((Date.now()-started)/1000),last:job.id+' '+job.kind}));fs.writeFileSync(path.join(out,'speech-generation.json'),JSON.stringify(audit));}
}
for(const w of words){const phonemes=await phonemize(w[1],'en-us');w[3]='/'+phonemes.join(' ').trim()+'/';}
fs.writeFileSync(path.join(out,'words.json'),JSON.stringify(words));
const manifest={version:5,voice:'af_heart',language:'en-US',clips,files};fs.writeFileSync(path.join(out,'voice-pack.js'),'const POLLY_VOICE_PACK='+JSON.stringify(manifest)+';\n');fs.writeFileSync(path.join(out,'speech-generation.json'),JSON.stringify(audit,null,2));console.log('COMPLETE',files.length,'recordings',Math.round((Date.now()-started)/1000),'seconds');
