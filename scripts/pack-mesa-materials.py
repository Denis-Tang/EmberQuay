"""Bake CC0 scans into linear colour multipliers and packed XY-normal/roughness.
Run from repo root with Python, Pillow and NumPy. No network access: use the
original Poly Haven JPEGs listed in docs/RED-MESA.md as the input directory.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

SOURCES = [('stone', 'sandstone_cracks', 2, 1.15), ('pave', 'sand_03', 2, 1.4),
           ('plaster', 'damaged_plaster', 2, 1.0), ('wood', 'wood_table_worn', 1, 1.3)]


def bake(src, dest, name, asset, size, gain):
    def channel(part, res, mode):
        with Image.open(src / f'{asset}_{part}_{res}k.jpg') as image:
            if image.size != (1024 * res, 1024 * res):
                raise ValueError(image.filename)
            return np.asarray(image.convert(mode).resize((1024 * size,) * 2, Image.Resampling.BICUBIC), dtype=np.float32)

    def save(kind, data):
        pixels = np.clip(data, 0, 255).round().astype('uint8')
        Image.fromarray(pixels).save(dest / f'{name}-{kind}.webp', quality=92, method=5)

    # Centre each scan on the existing palette instead of baking its lighting
    # or absolute hue into every painted surface that shares the same material.
    color = channel('diff', size, 'RGB')
    mean = color.mean(axis=(0, 1), dtype=np.float64).astype(np.float32)
    tint = (color - mean) / np.maximum(mean, 64)
    ao = channel('ao', 1, 'L')
    shade = (ao - ao.mean()) / 255
    save('tone', 128 + gain * 235 * tint + 72 * shade[..., None])
    xy = channel('nor_gl', size, 'RGB')[:, :, :2]
    xy -= xy.mean(axis=(0, 1), dtype=np.float64)
    # Expand before encoding to preserve subtle wood and sand normals in WebP.
    xy *= 2 if name == 'wood' else 1.25
    rough = channel('rough', 1, 'L')
    save('surface', np.dstack((xy + 128, rough)))


if __name__ == '__main__':
    dst = Path('public/art/ruins/pbr')
    dst.mkdir(parents=True, exist_ok=True)
    for entry in SOURCES:
        bake(Path(sys.argv[1]), dst, *entry)
