import json,sys
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2];out=root/'tmp/content600';groups=json.loads((out/'groups.json').read_text());sheets={};missing=[]
for g in groups:
 filename=f'polly-expand-{g["id"]}-v15.png';p=out/'assets'/filename
 if not p.exists():missing.append(filename);continue
 with Image.open(p) as im:w,h=im.size
 with Image.open(p) as im: gray=im.convert('L')
 def dividers(axis,length,count):
  raw=list(gray.resize((1,h) if axis=='y' else (w,1),Image.Resampling.BOX).getdata())
  score=[sum(raw[max(0,i-1):min(len(raw),i+2)])/len(raw[max(0,i-1):min(len(raw),i+2)]) for i in range(len(raw))];bounds=[0]
  for i in range(1,count):
   center=length*i/count;radius=length/count*.17;lo=round(center-radius);hi=round(center+radius);peak=max(score[lo:hi]);best=[j for j in range(lo,hi) if score[j]>=peak-.6]
   runs=[]
   for j in best:
    if not runs or j>runs[-1][-1]+1:runs.append([j])
    else:runs[-1].append(j)
   run=min(runs,key=lambda a:abs(sum(a)/len(a)-center));bounds.append(round(sum(run)/len(run)))
  return bounds+[length]
 x=dividers('x',w,4);y=dividers('y',h,5)
 sheets['expand_'+g['id']]={'src':'assets/'+filename,'cols':4,'rows':5,'boundsX':x,'boundsY':y}
 print(g['id'],x,y)
(out/'artwork-manifest.json').write_text(json.dumps(sheets,indent=2));(out/'artwork.js').write_text('const POLLY_ARTWORK='+json.dumps(sheets,separators=(',',':'))+';\n')
print('Prepared',len(sheets),'illustration atlases; missing:',missing)
sys.exit(1 if missing else 0)
