"""Inspect actual cropped pixels; shared sprite URLs are not themselves duplicates."""
import json,hashlib,collections,sys
from pathlib import Path
from PIL import Image,ImageStat,ImageDraw
root=Path(__file__).resolve().parents[2];catalog=root/'client/public';media=root/'tmp/content600';out=root/'tmp/qa';out.mkdir(exist_ok=True)
words=json.loads((catalog/'words.json').read_text());details=json.loads((catalog/'details.json').read_text())
sheets=json.loads((media/'artwork-manifest.json').read_text());old={'story':('polly-story-v5.png',[0,272,558,821,1122],[0,286,563,838,1113,1402]),'storyReview':('polly-story-review-v5.png',[0,271,558,829,1122],[0,286,565,837,1114,1402])}
names={'classic':'polly-word-atlas-v1.png','animals':'polly-animals-v3.png','food':'polly-food-v3.png','home':'polly-home-v3.png','nature':'polly-nature-v3.png','animals2':'polly-animals2-v4.png','food2':'polly-food2-v4.png','home2':'polly-home2-v4.png','outside':'polly-outside-v4.png','actions':'polly-actions-v4.png'}
for key,name in names.items():
 p=media/'assets'/name;im=Image.open(p);sheets[key]={'src':'assets/'+name,'boundsX':[i*im.width/4 for i in range(5)],'boundsY':[i*im.height/5 for i in range(6)]}
for k,(name,x,y) in old.items():sheets[k]={'src':'assets/'+name,'boundsX':x,'boundsY':y}
cache={};hashes=collections.defaultdict(list);issues=[];entries=[];diagrams=0
for w in words:
 id=w[0];d=details[id]
 if d.get('diagram'):
  diagrams+=1;tile=Image.new('RGB',(144,144),'#fffaf3');dr=ImageDraw.Draw(tile);dr.text((48,50),str(d['diagram']['count']),fill='#8464a6');dr.text((17,80),'Native SVG diagram',fill='#8464a6');entries.append((w,tile));continue
 s=sheets[d.get('sheet','classic')];p=media/s['src']
 if p not in cache:cache[p]=Image.open(p).convert('RGB')
 im=cache[p];col=d['tile']%4;row=d['tile']//4;x=s['boundsX'];y=s['boundsY'];box=(round(x[col]+3),round(y[row]+3),round(x[col+1]-3),round(y[row+1]-3));tile=im.crop(box);small=tile.resize((64,64));h=hashlib.sha256(small.tobytes()).hexdigest();hashes[h].append(id)
 if max(ImageStat.Stat(small).stddev)<5:issues.append({'severity':'error','code':'BLANK_ARTWORK','word':id})
 entries.append((w,tile))
for ids in hashes.values():
 if len(ids)>1:issues.append({'severity':'error','code':'IDENTICAL_CROPPED_PIXELS','words':ids})
for start in range(0,len(entries),100):
 board=Image.new('RGB',(1500,1800),'#fffaf4');draw=ImageDraw.Draw(board)
 for n,(w,tile) in enumerate(entries[start:start+100]):
  x=n%10*150;y=n//10*180;tile.thumbnail((144,144));board.paste(tile,(x+(150-tile.width)//2,y));draw.text((x+5,y+146),w[1][:21],fill='#392b4c');draw.text((x+5,y+160),str(start+n+1),fill='#8e7d9a')
 board.save(out/f'artwork-{start+1}-{min(start+100,len(entries))}.png')
report={'checked':len(entries),'rasterWords':len(entries)-diagrams,'nativeQuantityDiagrams':diagrams,'uniqueRasterPixelHashes':len(hashes),'issues':issues,'limitations':['Pixel uniqueness does not establish teaching meaning or age suitability.','Near-duplicate compositions and wrong objects require visual inspection.']};(out/'artwork.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False));sys.exit(1 if issues else 0)
