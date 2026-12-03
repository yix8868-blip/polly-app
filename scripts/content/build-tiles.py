"""Encode the exact existing sprite crops as small per-word WebP assets."""
import json,subprocess,hashlib,tarfile,math
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';public=root/'client/public'
js="""const fs=require('fs'),vm=require('vm'),s=fs.readFileSync('client/public/app.js','utf8'),ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('client/public/artwork.js','utf8'),ctx);vm.runInContext(s.slice(s.indexOf('const SPRITE_URL='),s.indexOf('function sheetFor('))+s.slice(s.indexOf('function spriteCrop('),s.indexOf('function wordImage(')),ctx);const words=JSON.parse(fs.readFileSync('client/public/words.json')),details=JSON.parse(fs.readFileSync('client/public/details.json'));ctx.words=words;ctx.details=details;console.log(vm.runInContext('JSON.stringify(words.map(w=>{const d=details[w[0]],sheet=SPRITE_SHEETS[d.sheet||"classic"],review=SPRITE_SHEETS[d.reviewSheet];return {id:w[0],diagram:!!d.diagram,main:{src:sheet.src,...spriteCrop(sheet,d.tile)},review:review?{src:review.src,...spriteCrop(review,d.tile)}:null}}))',ctx));"""
rows=json.loads(subprocess.check_output(['node','-e',js],cwd=root,text=True));cache={};tiles={};evidence=[];files=[]
for row in rows:
 if row['diagram']:continue
 tile={}
 for kind in ['main','review']:
  spec=row[kind]
  if not spec:continue
  path=stage/spec['src']
  if path not in cache:cache[path]=Image.open(path).convert('RGB')
  im=cache[path];w=im.width/(spec['sx']/100);h=im.height/(spec['sy']/100);x=-spec['left']/100*w;y=-spec['top']/100*h
  box=tuple(round(v) for v in [x,y,x+w,y+h]);crop=im.crop(box);crop.thumbnail((384,384),Image.Resampling.LANCZOS)
  name='assets/tiles-v16/'+row['id'].replace(' ','_')+('-review' if kind=='review' else '')+'.webp';target=stage/name;target.parent.mkdir(parents=True,exist_ok=True);crop.save(target,'WEBP',quality=86,method=6)
  tile['src' if kind=='main' else 'review']=name;files.append(name)
  evidence.append({'id':row['id'],'kind':kind,'source':spec['src'],'box':box,'file':name,'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()})
 tiles[row['id']]=tile
assert len(set(files))==len(files)
for entry in json.loads((root/'scripts/content/bright-artwork-provenance.json').read_text())['files']:
 tiles[entry['id']]['hd']=entry['file']
upgrade=root/'scripts/content/upgraded-artwork-provenance.json'
if upgrade.exists():
 artwork=json.loads(upgrade.read_text())
 for entry in artwork['restored']:
  tiles[entry['id']][entry['role']]=entry['file']
 for entry in artwork['covers']:
  tiles[entry['id']].update(cover=entry['source'],thumb=entry['file'])
(public/'tiles.js').write_text('const POLLY_TILES='+json.dumps(tiles,separators=(',',':'))+';\n')
(stage/'tile-provenance.json').write_text(json.dumps(evidence,indent=2));specs=[];index={}
# Small groups limit the first server fetch to a few hundred KB, not MB atlases.
for n in range(0,len(files),20):
 key='tiles_'+str(n//20+1);target=stage/(key+'.tar.gz');batch=files[n:n+20]
 with tarfile.open(target,'w:gz',format=tarfile.USTAR_FORMAT) as t:
  for name in batch:
   info=t.gettarinfo(stage/name,arcname=name);info.mtime=0;info.uid=info.gid=0;info.uname=info.gname=''
   with (stage/name).open('rb') as f:t.addfile(info,f)
   index[name]=key
 specs.append({'key':key,'local':str(target.relative_to(root)),'count':len(batch),'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'bytes':target.stat().st_size})
(stage/'pack-specs-tiles.json').write_text(json.dumps(specs,indent=2));(stage/'media-index-tiles.json').write_text(json.dumps(index))
print(json.dumps({'words':len(tiles),'files':len(files),'medianBytes':sorted(r['bytes'] for r in evidence)[len(evidence)//2],'maxBytes':max(r['bytes'] for r in evidence),'packs':len(specs),'maxPackBytes':max(r['bytes'] for r in specs),'totalBytes':sum(r['bytes'] for r in specs)},indent=2))
