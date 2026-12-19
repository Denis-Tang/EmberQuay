"""Bake local scans into packed WebP materials (requires Pillow and NumPy).

Usage: python scripts/pack-map-materials.py MAP_ID INPUT_DIR CONFIG.json
CONFIG is a JSON array of [key, asset, size_in_k, gain] arrays.
"""
import argparse
import json
import math
from pathlib import Path
import re

import numpy as np
from PIL import Image


IDENTIFIER = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]*\Z')


def identifier(value):
    return isinstance(value, str) and IDENTIFIER.fullmatch(value) is not None


def load_config(path, src):
    with path.open(encoding='utf-8') as file:
        entries = json.load(file)
    if not isinstance(entries, list) or not entries:
        raise ValueError('config must be a non-empty array')
    seen = set()
    for entry in entries:
        if not isinstance(entry, list) or len(entry) != 4:
            raise ValueError('each entry must be [key, asset, size_in_k, gain]')
        name, asset, size, gain = entry
        if not identifier(name) or not identifier(asset):
            raise ValueError('key and asset must contain only letters, digits, underscores or hyphens, starting with a letter or digit')
        if name.lower() in seen:
            raise ValueError(f'duplicate key: {name}')
        seen.add(name.lower())
        if type(size) is not int or size <= 0:
            raise ValueError(f'{name}: size must be a positive integer')
        if type(gain) not in (int, float) or not math.isfinite(gain) or gain <= 0:
            raise ValueError(f'{name}: gain must be a positive finite number')
        for part, res in (('diff', size), ('ao', 1), ('nor_gl', size), ('rough', 1)):
            image_path = src / f'{asset}_{part}_{res}k.jpg'
            with Image.open(image_path) as image:
                if image.size != (1024 * res, 1024 * res):
                    raise ValueError(f'{image_path}: expected {1024 * res}x{1024 * res}')
                image.verify()
    return entries


def bake(src, dest, name, asset, size, gain):
    def channel(part, res, mode):
        with Image.open(src / f'{asset}_{part}_{res}k.jpg') as image:
            if image.size != (1024 * res, 1024 * res):
                raise ValueError(image.filename)
            return np.asarray(image.convert(mode).resize((1024 * size,) * 2, Image.Resampling.BICUBIC), dtype=np.float32)

    def save(kind, data):
        pixels = np.clip(data, 0, 255).round().astype('uint8')
        Image.fromarray(pixels).save(dest / f'{name}-{kind}.webp', quality=92, method=5)

    # Preserve the original palette-relative tint and ambient-occlusion shading.
    color = channel('diff', size, 'RGB')
    mean = color.mean(axis=(0, 1), dtype=np.float64).astype(np.float32)
    tint = (color - mean) / np.maximum(mean, 64)
    ao = channel('ao', 1, 'L')
    shade = (ao - ao.mean()) / 255
    save('tone', 128 + gain * 235 * tint + 72 * shade[..., None])
    xy = channel('nor_gl', size, 'RGB')[:, :, :2]
    xy -= xy.mean(axis=(0, 1), dtype=np.float64)
    # Keep the original key-dependent normal expansion for byte compatibility.
    xy *= 2 if name == 'wood' else 1.25
    rough = channel('rough', 1, 'L')
    save('surface', np.dstack((xy + 128, rough)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('map_id', help='output map ID')
    parser.add_argument('input_dir', type=Path, help='directory containing source JPEGs')
    parser.add_argument('config', type=Path, help='JSON material configuration')
    args = parser.parse_args()
    if not identifier(args.map_id):
        parser.error('map ID must contain only letters, digits, underscores or hyphens, starting with a letter or digit')
    try:
        entries = load_config(args.config, args.input_dir)
        dest = Path(__file__).resolve().parent.parent / 'public' / 'art' / args.map_id / 'pbr'
        dest.mkdir(parents=True, exist_ok=True)
        for entry in entries:
            bake(args.input_dir, dest, *entry)
    except (OSError, ValueError, OverflowError) as error:
        parser.exit(1, f'error: {error}\n')


if __name__ == '__main__':
    main()
