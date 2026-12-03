import json,tarfile,hashlib
from pathlib import Path
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';words=json.loads((stage/'words.json').read_text());src=(stage/'voice-pack.js').read_text();pack=json.loads(src.split('=',1)[1].strip().rstrip(';'));index=json.loads((stage/'media-index-images.json').read_text());specs=[];groups={}
for i,w in enumerate(words):groups[w[0]]='audio_'+str(i//200+1)
for key in ['audio_1','audio_2','audio_3']:
 files=[file for file in pack['files'] if groups[next(c['id'] for c in pack['clips'].values() if c['file']==file)]==key];target=stage/(key+'.tar.gz')
 with tarfile.open(target,'w:gz',format=tarfile.USTAR_FORMAT) as t:
  for file in files:t.add(stage/file,arcname=file,recursive=False);index[file]=key
 specs.append({'key':key,'local':str(target.relative_to(root)),'count':len(files),'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'bytes':target.stat().st_size})
(stage/'pack-specs-audio.json').write_text(json.dumps(specs,indent=2));(stage/'media-index.json').write_text(json.dumps(index,separators=(',',':')));print('Audio packs:',[(s['key'],s['count'],round(s['bytes']/1024/1024,1)) for s in specs])
