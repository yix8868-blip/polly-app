import json
from pathlib import Path
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';packs={'images':{'path':'/1882628558526474.gz','sha256':'69edfe212e1269136063a408a39cebaaacab19f34a54a84dc4b8b8fc943ddaed','count':15}}
for kind in ['images','audio','tiles','bright','sharp','upgrade','transparent']:
 specs=json.loads((stage/f'pack-specs-{kind}.json').read_text());receipts=json.loads((stage/f'pack-receipts-{kind}.json').read_text())
 for s in specs:
  matches=[r for r in receipts if r['key']==s['key'] and r['sha256']==s['sha256']]
  if not matches:raise RuntimeError('Current media pack has not been uploaded: '+s['key'])
  r=matches[-1];packs[r['key']]={k:r[k] for k in ['path','sha256','count']}
index=json.loads((stage/'media-index.json').read_text())
for kind in ['tiles','bright','sharp','upgrade','transparent']:
 index.update(json.loads((stage/f'media-index-{kind}.json').read_text()))
target=root/'server/modules/polly/polly-media.manifest.ts'
target.write_text("// Generated from verified, app-owned media pack receipts. No caller controls storage paths.\nimport type { PollyMediaPack } from '@shared/api.interface';\nexport const POLLY_MEDIA_PACKS: Record<string, PollyMediaPack> = "+json.dumps(packs,indent=2)+";\nexport const POLLY_MEDIA_INDEX: Record<string, string> = "+json.dumps(index,indent=2)+";\n")
print('Wrote allowlist for',len(index),'media files in',len(packs),'packs')
