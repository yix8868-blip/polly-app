"""Prepare lossless original crops and package approved, restored learning art and matching library covers."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path
import tarfile

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
STAGE = ROOT / 'tmp/content600'
CONTENT = ROOT / 'scripts/content'
TILE_MANIFEST = ROOT / 'client/public/tiles.js'
PROVENANCE = CONTENT / 'upgraded-artwork-provenance.json'
REVIEW_COVERS = {'duck', 'strawberry', 'ball', 'bike'}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def output_name(row):
    return Path(row['file']).stem


def approved_words():
    return json.loads(TILE_MANIFEST.read_text().split('=', 1)[1].strip().rstrip(';'))


def original_scenes(tiles):
    rows = json.loads((CONTENT / 'tile-provenance.json').read_text())
    return [row for row in rows if row['kind'] == 'review' or not tiles[row['id']].get('hd', '').startswith(
        ('assets/bright-v166/', 'assets/sharp-v168/'))]


def prepare(rows, directory):
    directory.mkdir(parents=True, exist_ok=True)
    atlases = {}
    for row in rows:
        source = row['source']
        if source not in atlases:
            atlases[source] = Image.open(STAGE / source).convert('RGB')
        crop = atlases[source].crop(row['box'])
        crop.save(directory / f'{output_name(row)}.png', compress_level=2)
    print(f'Prepared {len(rows)} lossless crops', flush=True)


def encode(im, relative, dimension, max_bytes):
    width, height = im.size
    scale = dimension / min(width, height)
    if scale > 1:
        raise ValueError(f'{relative} lacks sufficient source pixels')
    im = im.resize((round(width * scale), round(height * scale)), Image.Resampling.LANCZOS)
    target = STAGE / relative
    for quality in range(88, 69, -3):
        im.save(target, 'WEBP', quality=quality, method=5)
        if target.stat().st_size <= max_bytes:
            return {'file': relative, 'pixels': list(im.size), 'bytes': target.stat().st_size, 'sha256': digest(target)}
    raise ValueError(f'{relative} remains too large')


def pack_groups(group, files, count):
    specs, index = [], {}
    for offset in range(0, len(files), count):
        batch = files[offset:offset + count]
        key = f'upgrade_{group}_{offset // count + 1:02}'
        target = STAGE / f'{key}.tar.gz'
        with target.open('wb') as stream, gzip.GzipFile(filename='', mode='wb', fileobj=stream, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode='w', format=tarfile.USTAR_FORMAT) as archive:
                for relative in batch:
                    info = tarfile.TarInfo(relative)
                    path = STAGE / relative
                    info.size = path.stat().st_size
                    with path.open('rb') as member:
                        archive.addfile(info, member)
                    index[relative] = key
        specs.append({'key': key, 'local': str(target.relative_to(ROOT)), 'count': len(batch),
                      'bytes': target.stat().st_size, 'sha256': digest(target)})
    return specs, index


def package(rows, directory, tiles, model):
    for asset_directory in ('restored-v170', 'covers-v170'):
        (STAGE / 'assets' / asset_directory).mkdir(exist_ok=True)
    model_map = directory / 'models.json'
    models = json.loads(model_map.read_text()) if model_map.exists() else {}

    def restored(row):
        name = output_name(row)
        with Image.open(directory / f'{name}.png') as image:
            result = encode(image.convert('RGB'), f'assets/restored-v170/{name}.webp', 768, 60000)
        return {'id': row['id'], 'role': 'reviewHd' if row['kind'] == 'review' else 'hd',
                'original': row['file'], 'model': models.get(f'{name}.png', model), **result}

    def cover(item):
        word, tile = item
        source = tile['reviewHd'] if word in REVIEW_COVERS else tile['hd']
        with Image.open(STAGE / source) as image:
            result = encode(image.convert('RGB'), f"assets/covers-v170/{word.replace(' ', '_')}.webp", 420, 30000)
        return {'id': word, 'source': source, **result}

    with ThreadPoolExecutor(max_workers=6) as pool:
        restored_rows = list(pool.map(restored, rows))
        for row in restored_rows:
            tiles[row['id']][row['role']] = row['file']
        cover_rows = list(pool.map(cover, tiles.items()))
    for row in cover_rows:
        tile = tiles[row['id']]
        tile['cover'] = row['source']
        tile['thumb'] = row['file']

    full_specs, full_index = pack_groups('full', [row['file'] for row in restored_rows], 24)
    cover_specs, cover_index = pack_groups('cover', [row['file'] for row in cover_rows], 48)
    (STAGE / 'pack-specs-upgrade.json').write_text(json.dumps(full_specs + cover_specs, indent=2))
    (STAGE / 'media-index-upgrade.json').write_text(json.dumps(full_index | cover_index))
    PROVENANCE.write_text(json.dumps({'model': model, 'restored': restored_rows, 'covers': cover_rows}, indent=2) + '\n')
    TILE_MANIFEST.write_text('const POLLY_TILES=' + json.dumps(tiles, separators=(',', ':')) + ';\n')
    print(f'Packaged {len(restored_rows)} restored images and {len(cover_rows)} matching library thumbnails', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('step', choices=('prepare', 'package'))
    parser.add_argument('directory', type=Path, help='Lossless input crops (prepare) or restored PNG files (package)')
    parser.add_argument('--model', help='Name and version of the image restoration model that produced the PNG files')
    args = parser.parse_args()
    tiles = approved_words()
    rows = original_scenes(tiles)
    if args.step == 'prepare':
        prepare(rows, args.directory)
    elif args.model:
        package(rows, args.directory, tiles, args.model)
    else:
        parser.error('--model is required for packaging')


if __name__ == '__main__':
    main()
