"""Compare two capture-quality-shots.mjs directories image by image.

    python scripts/compare-shots.py BASE_DIR CANDIDATE_DIR [--maps all] [--cover] [--min-ssim 0.97] [--diff-out DIR]

Reports mean absolute difference (0-255), PSNR and luminance SSIM (8x8 windows) per shot.
SSIM approximates perceived structural similarity, so it tolerates the small noise changes
of a cheaper AO or reflection while still flagging missing geometry, lighting or shadows.
Use --maps cyber,harbor for a two-map comparison. Missing maps fail the run but
other complete maps are still compared. Exits 1 on invalid evidence or if any
shot falls below --min-ssim. Requires Node.js, Pillow and NumPy.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image


def luminance(img):
    a = np.asarray(img.convert('RGB'), dtype=np.float64)
    return a @ np.array([0.2126, 0.7152, 0.0722])


def ssim(x, y, win=8):
    h, w = (x.shape[0] // win) * win, (x.shape[1] // win) * win
    def blocks(a):
        return a[:h, :w].reshape(h // win, win, w // win, win).swapaxes(1, 2).reshape(-1, win * win)
    bx, by = blocks(x), blocks(y)
    mx, my = bx.mean(1), by.mean(1)
    vx, vy = bx.var(1), by.var(1)
    cov = ((bx - mx[:, None]) * (by - my[:, None])).mean(1)
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    return float((((2 * mx * my + c1) * (2 * cov + c2)) / ((mx ** 2 + my ** 2 + c1) * (vx + vy + c2))).mean())


def read_capture(root, cover_views=None):
    manifest = root / 'shots.json'
    if manifest.is_symlink():
        raise ValueError(f'{manifest}: expected a local manifest')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    quality = data['quality']
    size = data['width'], data['height']
    if not isinstance(quality, str) or not quality or not all(type(n) is int and n >= 8 for n in size):
        raise ValueError(f'{manifest}: invalid quality or image dimensions')
    if not isinstance(data['shots'], list) or not data['shots']:
        raise ValueError(f'{manifest}: empty or invalid shots list')
    shots = {}
    for shot in data['shots']:
        file = shot['file']
        # The capture script writes flat PNG names. Never follow links outside
        # the evidence directory or use an unchecked name for --diff-out.
        if not re.fullmatch(r'[A-Za-z0-9_-]+\.png', file) or file != f"{shot['map']}-{shot['name']}.png":
            raise ValueError(f'{manifest}: unexpected file name {file!r}')
        path = root / file
        if path.is_symlink() or not path.is_file():
            raise ValueError(f'{path}: expected a local image')
        if file in shots:
            raise ValueError(f'{manifest}: duplicate shot {file}')
        # Supersampling and resolution caps can make the drawing buffer differ
        # from the CSS-pixel screenshot. Compare each dimension separately.
        viewport = shot['viewport']
        if not isinstance(viewport, list) or len(viewport) != 2 or not all(type(n) is int and n > 0 for n in viewport):
            raise ValueError(f'{path}: invalid drawing buffer dimensions')
        if not isinstance(shot['quality'], str) or not shot['quality'] or (quality != 'auto' and shot['quality'] != quality):
            raise ValueError(f'{path}: unexpected quality {shot["quality"]!r}')
        if cover_views is not None:
            camera = cover_views.get(shot['map'], {}).get(shot['name'])
            if not camera or shot.get('camera') != camera:
                raise ValueError(f'{path}: street camera mismatch')
        shots[file] = shot['map'], shot['name'], shot['quality'], viewport
    # Catch views omitted from both manifests. The default set stays strict.
    for district in {shot[0] for shot in shots.values()}:
        views = cover_views[district] if cover_views is not None else ('vista', 'facade', 'quay', 'lane')
        missing = {f'{district}-{view}.png' for view in views} - shots.keys()
        if missing:
            raise ValueError(f'{manifest}: missing shots {sorted(missing)}')
    return quality, size, shots


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('base'); ap.add_argument('candidate')
    ap.add_argument('--maps', default='all')
    ap.add_argument('--cover', action='store_true', help='compare the four fixed street-level views per map')
    ap.add_argument('--min-ssim', type=float, default=0.97)
    ap.add_argument('--diff-out')
    args = ap.parse_args()
    if not np.isfinite(args.min_ssim):
        ap.error('--min-ssim must be finite')
    # Use the capture gate's registry and parser, including duplicate/unknown ID errors.
    selection = subprocess.run([
        'node', '--input-type=module', '-e',
        "import { GATE_MAPS, gateMaps } from './gate-maps.mjs';"
        "let poses = null;"
        "if (process.argv[2] === 'cover') {"
        "  const {coverViews} = await import('./cover-views.mjs');"
        "  poses = Object.fromEntries(GATE_MAPS.map(m => [m, Object.fromEntries(coverViews(m).map(([k,,v]) => [k,v]))]));"
        "}"
        "console.log(JSON.stringify([GATE_MAPS, gateMaps(process.argv[1]), poses]))",
        '--', args.maps, 'cover' if args.cover else 'default'
    ], cwd=Path(__file__).resolve().parent, capture_output=True, encoding='utf-8')
    if selection.returncode:
        raise ValueError(selection.stderr.strip())
    registered, maps, poses = json.loads(selection.stdout)
    base, cand = Path(args.base), Path(args.candidate)
    quality, size, shots = read_capture(base, poses)
    other_quality, other_size, other = read_capture(cand, poses)
    if (quality, size) != (other_quality, other_size):
        raise ValueError(f'capture mismatch: {quality} {size} vs {other_quality} {other_size}')
    baseline = {shot[0] for shot in shots.values()}
    candidate = {shot[0] for shot in other.values()}
    unknown = (baseline | candidate) - set(registered)
    if unknown:
        raise ValueError(f'unknown maps: {sorted(unknown)}')
    for district in maps:
        if district not in baseline:
            print(f'{district} 无基线')
        if district not in candidate:
            print(f'{district} 缺少候选截图')
    common = set(maps) & baseline & candidate
    failed = len(common) != len(maps)
    shots = {file: shot for file, shot in shots.items() if shot[0] in common}
    other = {file: shot for file, shot in other.items() if shot[0] in common}
    if shots.keys() != other.keys():
        raise ValueError(f'unmatched shots: {sorted(shots.keys() ^ other.keys())}')
    for file in shots:
        if shots[file] != other[file]:
            raise ValueError(f'{file}: camera, quality or drawing buffer mismatch')
    if args.diff_out:
        Path(args.diff_out).mkdir(parents=True, exist_ok=False)
    print(f"{'shot':<22}{'meanAbs':>9}{'PSNR':>8}{'SSIM':>8}")
    for file in shots:
        a, b = Image.open(base / file), Image.open(cand / file)
        if a.size != size or b.size != size:
            print(f"{file:<22} expected {size}, got {a.size} vs {b.size}"); failed = True; continue
        ra, rb = np.asarray(a.convert('RGB'), dtype=np.float64), np.asarray(b.convert('RGB'), dtype=np.float64)
        diff = np.abs(ra - rb)
        mse = float((diff ** 2).mean())
        psnr = float('inf') if mse == 0 else 10 * np.log10(255 ** 2 / mse)
        s = ssim(luminance(a), luminance(b))
        bad = s < args.min_ssim
        failed |= bad
        print(f"{file:<22}{diff.mean():>9.3f}{psnr:>8.2f}{s:>8.4f}{'  LOW' if bad else ''}")
        if args.diff_out:
            # Amplified difference map for eyeballing where the change landed.
            Image.fromarray(np.clip(diff.mean(2) * 8, 0, 255).astype(np.uint8)).save(Path(args.diff_out) / file)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(f'cannot compare shots: {error}')
