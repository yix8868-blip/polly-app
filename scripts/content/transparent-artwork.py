"""Remove the pale paper from approved Polly artwork without resampling the full-size images."""
from concurrent.futures import ThreadPoolExecutor
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from importlib.util import spec_from_file_location, module_from_spec

PACKER_SPEC = spec_from_file_location("polly_artwork_pack", Path(__file__).with_name("upgrade-artwork.py"))
PACKER = module_from_spec(PACKER_SPEC)
import sys
sys.dont_write_bytecode = True
PACKER_SPEC.loader.exec_module(PACKER)

ROOT = Path(__file__).resolve().parents[2]
STAGE = ROOT / 'tmp/content600'
FOLDER = 'assets/transparent-v179'
TILES = ROOT / 'client/public/tiles.js'
QA = ROOT / 'tmp/qa'
MASKS = STAGE / 'foreground-masks'
# Reviewed against the original and both mattes. These isolated props
# leave scraps of a warm decorative panel with color-based removal.
SUBJECT_ONLY = {
    'belt', 'boots', 'button', 'cap', 'gloves', 'helmet', 'jacket', 'jeans',
    'notebook', 'pajamas', 'passport', 'pocket', 'raincoat', 'scarf',
    'sharpener', 'shorts', 'skirt', 'slippers', 'sunglasses', 'suitcase',
    'sweater', 't-shirt', 'tape', 'trousers', 'uniform',
}


def remove_paper(image, subject):
    rgb = np.asarray(image.convert('RGB'), dtype=np.float32)
    light = rgb.max(axis=2)
    chroma = light - rgb.min(axis=2)

    # Neutral cream and the gray dividers in that cream are both paper.
    # Filled holes protect light eyes, white clothing and other enclosed detail.
    paper = (rgb.min(axis=2) >= 220) & (chroma <= 24) & (rgb[:, :, 0] >= rgb[:, :, 2] - 6)
    foreground = ndimage.binary_fill_holes(~paper)
    labels, count = ndimage.label(foreground)
    sizes = np.bincount(labels.ravel(), minlength=count + 1)
    sizes[0] = 0
    # The outline detector recovers light subjects such as white fur, a
    # feather or a plate. Keep the paper cutout too: the detector may omit
    # teaching details such as arrows, props and scenery.
    supporting = subject >= .35
    strong = (rgb.min(axis=2) < 188) | (chroma >= 34)
    support_count = np.bincount(labels[supporting], minlength=count + 1)
    strong_count = np.bincount(labels[strong], minlength=count + 1)
    edge_labels = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
    allowed = sizes >= max(14, image.width * image.height // 35000)
    allowed &= (strong_count > 2) | (support_count > 2)
    fragments = (support_count == 0) & (sizes < image.width * image.height * .045)
    allowed[edge_labels[fragments[edge_labels]]] = False
    foreground = allowed[labels]

    alpha = ndimage.gaussian_filter(foreground.astype(np.float32), .75)
    alpha[alpha < .03] = 0
    alpha[alpha > .97] = 1

    # Sample the nearest solid foreground at the cut edge to remove cream halos.
    fringe = (alpha > 0) & (alpha < 1)
    if fringe.any() and foreground.any():
        nearest = ndimage.distance_transform_edt(~foreground, return_distances=False, return_indices=True)
        rgb[fringe] = rgb[nearest[0][fringe], nearest[1][fringe]]
    alpha = np.maximum(alpha, subject)

    # Some lessons teach a whole scene (forest, bathroom, waterfall). Keep
    # the scenery and ease its existing outer boundary into transparent pixels.
    height, width = alpha.shape
    x = np.minimum(np.arange(width), np.arange(width)[::-1])
    y = np.minimum(np.arange(height), np.arange(height)[::-1])
    taper = np.clip(np.minimum(x[None, :], y[:, None]) / (min(width, height) * .018), 0, 1)
    alpha *= taper * taper * (3 - 2 * taper)
    rgba = np.dstack((rgb, np.round(alpha * 255))).astype(np.uint8)
    return Image.fromarray(rgba)


def output_path(source):
    folder, name = Path(source).parts[-2:]
    return f'{FOLDER}/{folder}/{name}'


def mask_path(source):
    return MASKS / Path(source).parent.name / (Path(source).stem + '.png')


def prepare_masks(sources):
    binary = STAGE.parent / 'polly-foreground'
    subprocess.run(['swiftc', str(Path(__file__).with_name('foreground-mask.swift')), '-o', str(binary)], check=True)
    pending = []
    for source in sources:
        dest = mask_path(source)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists():
            pending.extend((str(STAGE / source), str(dest)))
    for start in range(0, len(pending), 80):
        subprocess.run([str(binary), *pending[start:start + 80]], check=True)


def process(source, cover_source=None):
    dest = output_path(source)
    target = STAGE / dest
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(STAGE / source) as original:
        if cover_source:
            with Image.open(STAGE / output_path(cover_source)) as cover:
                output = cover.resize(original.size, Image.Resampling.LANCZOS)
        else:
            with Image.open(mask_path(source)) as subject:
                mask = np.asarray(subject.getchannel('A'), dtype=np.float32) / 255
            output = remove_paper(original, mask)
            if Path(source).stem in SUBJECT_ONLY:
                with Image.open(mask_path(source)) as subject:
                    output = subject.copy()
            if Path(source).stem == 'ask':
                alpha = output.getchannel('A')
                alpha.paste(0, (0, 0, output.width, int(output.height * .07)))
                output.putalpha(alpha)
    output.save(target, format='WEBP', quality=82 if cover_source else 88, method=3)
    with Image.open(target) as decoded:
        alpha = np.asarray(decoded.getchannel('A'))
        solid = alpha >= 240
        coverage = float(solid.mean())
        corners = [int(alpha[y, x]) for y in (0, alpha.shape[0] - 1) for x in (0, alpha.shape[1] - 1)]
        # Flag non-paper scenes and low-confidence cutouts for visual inspection.
        flags = []
        if coverage < .075 or coverage > .88:
            flags.append('foreground-coverage')
        if any(corners):
            flags.append('opaque-corner')
        if not (alpha == 0).any():
            flags.append('no-transparent-paper')
        bounds = decoded.getchannel('A').point(lambda value: 255 if value >= 128 else 0).getbbox()
    return dict(source=source, file=dest, pixels=list(output.size), bounds=bounds,
                coverage=round(coverage, 4), bytes=target.stat().st_size, flags=flags)


def proof(rows, name):
    columns = 5
    for start in range(0, len(rows), 50):
        batch = rows[start:start + 50]
        sheet = Image.new('RGB', (columns * 150, ((len(batch) + columns - 1) // columns) * 145), '#dfd3ed')
        draw = ImageDraw.Draw(sheet)
        for i, row in enumerate(batch):
            with Image.open(STAGE / row['file']) as file:
                im = file.convert('RGBA')
            im.thumbnail((142, 120), Image.Resampling.LANCZOS)
            x, y = i % columns * 150, i // columns * 145
            sheet.paste(im, (x + (150 - im.width) // 2, y), im)
            draw.text((x + 3, y + 121), Path(row['source']).stem[:23], fill='#251831')
        sheet.save(QA / f'{name}-{start // 50 + 1:02}.jpg', quality=91)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pilot', action='store_true')
    args = parser.parse_args()
    tiles = json.loads(TILES.read_text().split('=', 1)[1].strip().rstrip(';'))
    roles = ('hd', 'reviewHd', 'cover')
    if args.pilot:
        tiles = {word: tiles[word] for word in ('flower', 'umbrella', 'rabbit', 'cat', 'cloud', 'snow', 'forest', 'kitchen')}
    sources = sorted({tile[role] for tile in tiles.values() for role in roles if tile.get(role)})
    QA.mkdir(parents=True, exist_ok=True)
    prepare_masks(sources)
    with ThreadPoolExecutor(max_workers=6) as pool:
        rows = list(pool.map(process, sources))
        thumbs = [(tile['thumb'], tile['cover']) for tile in tiles.values()]
        rows.extend(pool.map(lambda item: process(*item), thumbs))
    name = 'transparent-pilot' if args.pilot else 'transparent-flagged'
    proof(rows if args.pilot else [row for row in rows if row['flags']], name)
    (QA / (name + '.json')).write_text(json.dumps(rows, indent=2) + '\n')
    print(len(rows), 'images processed,', sum(bool(row['flags']) for row in rows), 'flagged')
    if args.pilot:
        return

    lookup = {}
    for row in rows:
        width, height = row['pixels']
        x0, y0, x1, y1 = row['bounds']
        lookup[row['source']] = [
            row['file'],
            [round(v, 4) for v in (x0 / width, y0 / height, x1 / width, y1 / height)],
        ]
    target = ROOT / 'client/public/artwork-transparent.js'
    target.write_text('// Generated from the approved source artwork and its measured alpha bounds.\n'
                      'const POLLY_TRANSPARENT_ART=' + json.dumps(lookup, separators=(',', ':')) + ';\n')
    # Keep the thumbnail and study bundles separate so cold starts only load
    # the few relevant compressed bundles, not the entire illustration library.
    specs, index = [], {}
    for group, group_rows, count in (
            ('cutout_hd', [row for row in rows if '/covers-v170/' not in row['source']], 24),
            ('cutout_thumb', [row for row in rows if '/covers-v170/' in row['source']], 48)):
        batch, mapping = PACKER.pack_groups(group, [row['file'] for row in group_rows], count)
        specs.extend(batch)
        index.update(mapping)
    (STAGE / 'pack-specs-transparent.json').write_text(json.dumps(specs, indent=2))
    (STAGE / 'media-index-transparent.json').write_text(json.dumps(index))
    proof([row for row in rows if '/covers-v170/' not in row['source']], 'transparent-hd')
    print(len(specs), 'media packs prepared')


if __name__ == '__main__':
    main()
