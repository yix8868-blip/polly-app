import subprocess,json,sys
from pathlib import Path
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';kind=sys.argv[1];specs=json.loads((stage/f'pack-specs-{kind}.json').read_text());receipts=stage/f'pack-receipts-{kind}.json';done=json.loads(receipts.read_text()) if receipts.exists() else []
for spec in specs:
 if any(x['sha256']==spec['sha256'] for x in done):continue
 p=subprocess.run(['lark-cli','apps','+file-upload','--app-id','app_17jkynjutj0','--file',spec['local'],'--as','user'],cwd=root,text=True,capture_output=True)
 if p.returncode:print('Upload failed',spec['key'],p.stderr[-1500:]);sys.exit(p.returncode)
 result=json.loads(p.stdout)
 if not result.get('ok'):raise RuntimeError('Upload failed: '+spec['key'])
 data=result['data'];remote=data.get('path') or data.get('file',{}).get('path')
 if not remote:print('Unexpected response fields',list(data));raise RuntimeError('No storage path')
 done.append({**spec,'path':remote});receipts.write_text(json.dumps(done,indent=2));print('Uploaded',spec['key'],spec['count'],'files',flush=True)
