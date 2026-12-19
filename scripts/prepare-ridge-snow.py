"""Isolate clean powder from Poly Haven snow_02 without adding repeated boot prints."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

source = Path(sys.argv[1])
for part, size in [('diff', 2), ('nor_gl', 2), ('ao', 1), ('rough', 1)]:
    with Image.open(source / f'snow_02_{part}_{size}k.jpg') as photo:
        if photo.size != (1024 * size,) * 2:
            raise ValueError(photo.filename)
        # Same untracked 50 cm square in each channel, between the two trails.
        patch = photo.convert('RGB').crop(tuple(v * size for v in (210, 196, 466, 452)))
        a = np.array(patch.resize((512, 512), Image.Resampling.BICUBIC))
    tile = np.pad(a, ((0, 512), (0, 512), (0, 0)), mode='symmetric')
    if part == 'nor_gl':
        # Reflect the tangent vector as well as its position.
        tile[:, 512:, 0] = 255 - tile[:, 512:, 0]
        tile[512:, :, 1] = 255 - tile[512:, :, 1]
    Image.fromarray(tile).save(source / f'ridge_powder_{part}_1k.jpg', quality=100, subsampling=0)
