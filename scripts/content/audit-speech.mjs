import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),out=path.join(root,'tmp/content600'),tooling=process.env.POLLY_MEDIA_TOOLS||path.resolve(root,'../polly-voice-work');
const req=createRequire(path.join(tooling,'package.json')),transformers=await import(req.resolve('@huggingface/transformers'));
const pipeline=transformers.pipeline||transformers.default.pipeline;
const asr=await pipeline('automatic-speech-recognition','onnx-community/whisper-tiny.en',{dtype:'q8',device:'cpu',local_files_only:true});
const jobs=JSON.parse(fs.readFileSync(path.join(out,'speech-jobs.json'))),cache=path.join(tooling,'clips-v15'),normalize=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\bpaulie\b/g,'polly');
const reportFile=path.join(out,'speech-audit.json');const results=fs.existsSync(reportFile)?JSON.parse(fs.readFileSync(reportFile)):[];const done=new Set(results.map(r=>normalize(r.text)));const seen=new Set();const started=Date.now();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for(const job of jobs){const key=normalize(job.text);if(seen.has(key))continue;seen.add(key);if(done.has(key))continue;const file=path.join(cache,encodeURIComponent(job.id)+'-'+job.kind+'.f32');
 let ticks=0;while(!fs.existsSync(file)){if(++ticks>3600)throw Error('Timed out waiting for '+job.id);await wait(1000)}
 const b=fs.readFileSync(file),raw=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),padded=new Float32Array(raw.length+24000);padded.set(raw,12000);const input=new Float32Array(Math.floor(padded.length/1.5));for(let i=0;i<input.length;i++){const p=i*1.5,n=Math.floor(p),f=p-n;input[i]=padded[n]*(1-f)+(padded[n+1]||0)*f}
 const r=await asr(input),heard=normalize(r.text),expected=normalize(job.text),match=heard===expected;
 const suffix=heard.startsWith(expected+' ')?heard.slice(expected.length+1):null;
 results.push({...job,heard:r.text,match,suspectedSuffix:suffix,status:match?'no_asr_discrepancy':'needs_listening_review',file});
 if(results.length%20===0){fs.writeFileSync(reportFile,JSON.stringify(results,null,2));console.log(JSON.stringify({audited:results.length,flagged:results.filter(r=>!r.match).length,elapsed:Math.round((Date.now()-started)/1000)}))}
}
fs.writeFileSync(reportFile,JSON.stringify(results,null,2));console.log('COMPLETE',results.length,'audited;',results.filter(r=>!r.match).length,'need review; ASR agreement is not human pronunciation approval.');
