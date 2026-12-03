"""Check delivered WebP crops against the original source window and receipts."""
import json,hashlib,re,tarfile,sys
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
root=Path(__file__).resolve().parents[2];stage=root/'tmp/content600';out=root/'tmp/qa';rows=json.loads((root/'scripts/content/tile-provenance.json').read_text());issues=[];hashes=set();sizes=[];max_rms=0
manifest=(root/'server/modules/polly/polly-media.manifest.ts').read_text();packs=json.loads(re.search(r'POLLY_MEDIA_PACKS[^=]+=\s*(\{.*?\});\nexport',manifest,re.S).group(1));index=json.loads(manifest.split('POLLY_MEDIA_INDEX: Record<string, string> = ',1)[1].strip().rstrip(';'))
for row in rows:
 p=stage/row['file']
 if not p.exists():issues.append({'code':'MISSING_TILE','file':row['file']});continue
 raw=p.read_bytes();h=hashlib.sha256(raw).hexdigest()
 if h!=row['sha256']:issues.append({'code':'CHANGED_TILE','file':row['file']})
 im=Image.open(p).convert('RGB');source=Image.open(stage/row['source']).convert('RGB').crop(tuple(row['box']));source.thumbnail((384,384),Image.Resampling.LANCZOS)
 if im.size!=source.size:issues.append({'code':'WRONG_CROP_SIZE','file':row['file']});continue
 rms=max(ImageStat.Stat(ImageChops.difference(im,source)).rms);max_rms=max(max_rms,rms)
 if rms>16:issues.append({'code':'CROP_DIFFERS_FROM_SOURCE','file':row['file'],'rms':rms})
 if h in hashes:issues.append({'code':'DUPLICATE_DELIVERED_TILE','file':row['file']})
 hashes.add(h);sizes.append(len(raw))
 if row['file'] not in index or index[row['file']] not in packs:issues.append({'code':'TILE_NOT_PUBLISHED','file':row['file']})
bright=json.loads((root/'scripts/content/bright-artwork-provenance.json').read_text())['files']
tiles=json.loads((root/'client/public/tiles.js').read_text().split('=',1)[1].strip().rstrip(';'))
words=json.loads((root/'client/public/words.json').read_text())
bright_ids={row['id'] for row in bright}
if not {word[0] for word in words[:60]} <= bright_ids or len(bright)!=len(bright_ids):
 issues.append({'code':'BRIGHT_ART_COVERAGE'})
for row in bright:
 if tiles[row['id']].get('hd')!=row['file']:
  issues.append({'code':'BRIGHT_ART_WRONG_MAPPING','file':row['file']})
 p=stage/row['file']
 if not p.exists():issues.append({'code':'MISSING_BRIGHT_ART','file':row['file']});continue
 raw=p.read_bytes(); im=Image.open(p)
 if hashlib.sha256(raw).hexdigest()!=row['sha256'] or list(im.size)!=row['pixels'] or min(im.size)<600 or len(raw)>60000:
  issues.append({'code':'BRIGHT_ART_QUALITY_OR_SIZE','file':row['file']})
 if row['file'] not in index or index[row['file']] not in packs:issues.append({'code':'BRIGHT_ART_NOT_PUBLISHED','file':row['file']})
upgrade=json.loads((root/'scripts/content/upgraded-artwork-provenance.json').read_text())
restored={(row['id'],row['role']):row for row in upgrade['restored']}
covers={row['id']:row for row in upgrade['covers']}
expected_restored={(row['id'],'reviewHd' if row['kind']=='review' else 'hd') for row in rows
                   if row['kind']=='review' or row['id'] not in bright_ids}
if set(restored)!=expected_restored or len(restored)!=len(upgrade['restored']) or set(covers)!=set(tiles):
 issues.append({'code':'UPGRADED_ASSET_COVERAGE'})

def upgraded_image(row,min_dim,byte_limit):
 p=stage/row['file']
 if not p.exists():
  issues.append({'code':'MISSING_UPGRADED_ART','file':row['file']});return None
 raw=p.read_bytes();im=Image.open(p).convert('RGB')
 if min(im.size)<min_dim or list(im.size)!=row['pixels'] or len(raw)!=row['bytes'] or len(raw)>byte_limit or hashlib.sha256(raw).hexdigest()!=row['sha256']:
  issues.append({'code':'UPGRADED_ART_QUALITY_OR_SIZE','file':row['file']})
 if row['file'] not in index or index[row['file']] not in packs:
  issues.append({'code':'UPGRADED_ART_NOT_PUBLISHED','file':row['file']})
 return im

def compare_scene(image,source_path):
 with Image.open(stage/source_path) as source:
  size=(128,128)
  actual=image.resize(size,Image.Resampling.LANCZOS)
  expected=source.convert('RGB').resize(size,Image.Resampling.LANCZOS)
 return max(ImageStat.Stat(ImageChops.difference(actual,expected)).rms)

restored_rms=[]
for (word,role),row in restored.items():
 tile=tiles[word]
 original=tile['review' if role=='reviewHd' else 'src']
 if tile.get(role)!=row['file'] or original!=row['original']:
  issues.append({'code':'RESTORED_WRONG_MAPPING','file':row['file']})
 # A redraw intentionally changes the scene. Verify its approved file and
 # dimensions here, and its corresponding thumbnail and cutout below.
 redrawn=row.get('redrawn',False)
 im=upgraded_image(row,1024 if redrawn else 768,120000 if redrawn else 60000)
 if im is not None and not redrawn:
  rms=compare_scene(im,original);restored_rms.append((rms,word,role))
  if rms>18:issues.append({'code':'RESTORATION_DIFFERS_FROM_SCENE','file':row['file'],'rms':round(rms,2)})

for word,row in covers.items():
 tile=tiles[word]
 if tile.get('thumb')!=row['file'] or tile.get('cover')!=row['source'] or row['source'] not in (tile.get('hd'),tile.get('reviewHd')):
  issues.append({'code':'COVER_WRONG_MAPPING','file':row['file']})
 im=upgraded_image(row,420,30000)
 if im is not None and compare_scene(im,row['source'])>7:
  issues.append({'code':'THUMBNAIL_DIFFERS_FROM_COVER','file':row['file']})
assert len(rows)==617
result={'files':len(rows),'words':len({r['id'] for r in rows}),'highResolutionWords':len(bright_ids)+sum(role=='hd' for _,role in restored),'restoredReviews':sum(role=='reviewHd' for _,role in restored),'libraryCovers':len(covers),'maxRestorationRms':round(max(restored_rms)[0],3) if restored_rms else None,'medianBytes':sorted(sizes)[len(sizes)//2],'maxBytes':max(sizes),'maxCropRms':round(max_rms,3),'issues':issues,'limits':['Compression comparison does not establish teaching meaning.']};(out/'tiles.json').write_text(json.dumps(result,indent=2));print(json.dumps(result));sys.exit(1 if issues else 0)
