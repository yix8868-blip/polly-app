"""Check every active transparent image against its approved source and route."""
import json
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
stage = root / 'tmp/content600'
public = root / 'client/public'
manifest = root / 'server/modules/polly/polly-media.manifest.ts'


def read_object(path):
    return json.loads(path.read_text().split('=', 1)[1].strip().rstrip(';'))


tiles = read_object(public / 'tiles.js')
cutouts = read_object(public / 'artwork-transparent.js')
media = json.loads(manifest.read_text().split('POLLY_MEDIA_INDEX: Record<string, string> = ', 1)[1].strip().rstrip(';'))
role_sources = {
    tile[role]
    for tile in tiles.values()
    for role in ('hd', 'reviewHd', 'cover', 'thumb')
    if tile.get(role)
}
assert set(cutouts) == role_sources, 'Missing or unreferenced transparent art'
assert len({entry[0] for entry in cutouts.values()}) == len(cutouts), 'Duplicate target URL'
issues = []
counts = {'highResolution': 0, 'thumbnails': 0}
min_full = float('inf')
max_bytes = 0

for source, (url, bounds) in cutouts.items():
    raw = stage / url
    with Image.open(raw) as output, Image.open(stage / source) as original:
        thumbnail = '/covers-v170/' in source
        counts['thumbnails' if thumbnail else 'highResolution'] += 1
        if not thumbnail:
            min_full = min(min_full, min(output.size))
        max_bytes = max(max_bytes, raw.stat().st_size)
        if url not in media or output.format != 'WEBP' or output.size != original.size:
            issues.append({'file': url, 'code': 'SOURCE_RESOLUTION_OR_ROUTE'})
        if min(output.size) < (420 if thumbnail else 600) or raw.stat().st_size > (55000 if thumbnail else 120000):
            issues.append({'file': url, 'code': 'RESOLUTION_OR_SIZE_BUDGET'})
        if 'A' not in output.getbands():
            issues.append({'file': url, 'code': 'MISSING_TRANSPARENCY'})
            continue
        alpha = output.getchannel('A')
        transparent, opaque = alpha.histogram()[0], sum(alpha.histogram()[240:])
        pixels = output.width * output.height
        if transparent < .005 * pixels or opaque < .065 * pixels:
            issues.append({'file': url, 'code': 'INVALID_FOREGROUND_COVERAGE'})
        if any(alpha.getpixel(corner) > 6 for corner in (
                (0, 0), (output.width - 1, 0), (0, output.height - 1), (output.width - 1, output.height - 1))):
            issues.append({'file': url, 'code': 'OPAQUE_OUTER_CORNER'})
        x0, y0, x1, y1 = alpha.point(lambda value: 255 if value >= 128 else 0).getbbox()
        actual = [round(v, 4) for v in (x0/output.width, y0/output.height, x1/output.width, y1/output.height)]
        if bounds != actual:
            issues.append({'file': url, 'code': 'INCORRECT_FRAMING_BOUNDS'})

report = {**counts, 'words': len(tiles), 'minimumFullSizePixels': min_full,
          'maximumBytes': max_bytes, 'issues': issues}
(root / 'tmp/qa/transparent-artwork.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report))
raise SystemExit(1 if issues else 0)
