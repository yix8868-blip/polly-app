"""Restore only the app's approved, checksum-verified packs for a fresh QA checkout."""
import json,re,tarfile,hashlib,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';stage.mkdir(parents=True,exist_ok=True)
s=(root/'server/modules/polly/polly-media.manifest.ts').read_text();packs=json.loads(re.search(r'POLLY_MEDIA_PACKS[^=]+=\s*(\{.*?\});\nexport',s,re.S).group(1))
for key,pack in packs.items():
 target=stage/(key+'.restore.gz')
 if not target.exists() or hashlib.sha256(target.read_bytes()).hexdigest()!=pack['sha256']:
  p=subprocess.run(['lark-cli','apps','+file-download','--app-id','app_17jkynjutj0','--path',pack['path'],'--output',str(target.relative_to(root)),'--as','user'],cwd=root,capture_output=True,text=True)
  if p.returncode:raise RuntimeError('Download failed for '+key)
 if hashlib.sha256(target.read_bytes()).hexdigest()!=pack['sha256']:raise RuntimeError('Checksum mismatch: '+key)
 with tarfile.open(target,'r:gz') as t:
  members=t.getmembers()
  if len(members)!=pack['count']:raise RuntimeError('Pack count mismatch: '+key)
  for m in members:
   p=(stage/m.name).resolve()
   if not m.isfile() or not p.is_relative_to(stage.resolve()) or m.size>80*1024*1024:raise RuntimeError('Unsafe media member')
   p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(t.extractfile(m).read())
 print('Restored',key,flush=True)
a=(root/'client/public/artwork.js').read_text();(stage/'artwork-manifest.json').write_text(a.split('=',1)[1].strip().rstrip(';'))
