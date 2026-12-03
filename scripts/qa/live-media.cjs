/* Verify public delivery bytes, MIME and ranges against the approved local assets. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),base=process.argv[2];if(!base)throw Error('Pass the deployed app URL explicitly');
const stage=path.join(root,'tmp/content600'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const cases=[['assets/tiles-v16/cat.webp','image/webp'],['assets/tiles-v16/cat-review.webp','image/webp'],['assets/tiles-v16/penguin.webp','image/webp'],['assets/tiles-v16/mother.webp','image/webp'],['assets/tiles-v16/washing_machine.webp','image/webp'],['assets/polly-story-v5.png','image/png'],['assets/audio/fast-v4/cat-word.mp3','audio/mpeg','assets/audio/fast-v5/cat-word.mp3'],['assets/tiles-v16/cat.webp','image/webp',null,true],['assets/audio/fast-v5/cat-word.mp3','audio/mpeg',null,true]];
const hd=JSON.parse(fs.readFileSync(path.join(root,'scripts/content/bright-artwork-provenance.json'))).files;
const upgrade=JSON.parse(fs.readFileSync(path.join(root,'scripts/content/upgraded-artwork-provenance.json')));
const cutoutScript=fs.readFileSync(path.join(root,'client/public/artwork-transparent.js'),'utf8');
const cutouts=Object.values(JSON.parse(cutoutScript.split('=',2)[1].trim().replace(/;$/,''))).map(([file])=>({file}));
const illustrated=process.argv.includes('--transparent-only')?cutouts:[...hd,...upgrade.restored,...upgrade.covers,...cutouts];
const verify=async([file,type,local,range])=>{
 const expected=fs.readFileSync(path.join(stage,local||file)),start=Date.now(),response=await fetch(new URL(file,base),{headers:range?{Range:'bytes=0-63'}:{},signal:AbortSignal.timeout(30000)}),bytes=Buffer.from(await response.arrayBuffer());
 assert.equal(response.status,range?206:200,file);assert(response.headers.get('content-type')?.startsWith(type),file+' MIME');assert.equal(hash(bytes),hash(range?expected.subarray(0,64):expected),file+' bytes');if(range)assert.equal(response.headers.get('content-range'),'bytes 0-63/'+expected.length);
 return {file,range:!!range,status:response.status,bytes:bytes.length,milliseconds:Date.now()-start,sha256:hash(bytes),mime:response.headers.get('content-type')};
};
(async()=>{
 const checks=await Promise.all(cases.map(verify));
 for(let i=0;i<illustrated.length;i+=12){
  checks.push(...await Promise.all(illustrated.slice(i,i+12).map(({file})=>verify([file,'image/webp']))));
 }
 fs.writeFileSync(path.join(root,'tmp/qa/live-media.json'),JSON.stringify({checkedAt:new Date().toISOString(),url:base,checks},null,2));
 console.log(JSON.stringify({verified:checks.length,highResolutionImages:hd.length+upgrade.restored.length,libraryCovers:upgrade.covers.length,transparentArtwork:cutouts.length}));
})().catch(error=>{console.error(error);process.exitCode=1});
