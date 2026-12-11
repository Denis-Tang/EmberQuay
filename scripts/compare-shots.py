"""Compare two capture-quality-shots.mjs directories image by image.

    python scripts/compare-shots.py BASE_DIR CANDIDATE_DIR [--min-ssim 0.97] [--diff-out DIR]

Reports mean absolute difference (0-255), PSNR and luminance SSIM (8x8 windows) per shot.
SSIM approximates perceived structural similarity, so it tolerates the small noise changes
of a cheaper AO or reflection while still flagging missing geometry, lighting or shadows.
Exits 1 if any shot falls below --min-ssim. Requires Pillow and NumPy.
"""
import argparse, json, sys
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('base'); ap.add_argument('candidate')
    ap.add_argument('--min-ssim', type=float, default=0.97)
    ap.add_argument('--diff-out')
    args = ap.parse_args()
    base, cand = Path(args.base), Path(args.candidate)
    shots = json.loads((base / 'shots.json').read_text(encoding='utf-8'))['shots']
    present = {s['file'] for s in json.loads((cand / 'shots.json').read_text(encoding='utf-8'))['shots']}
    shots = [s for s in shots if s['file'] in present]
    if args.diff_out:
        Path(args.diff_out).mkdir(parents=True, exist_ok=False)
    failed = False
    print(f"{'shot':<22}{'meanAbs':>9}{'PSNR':>8}{'SSIM':>8}")
    for shot in shots:
        a, b = Image.open(base / shot['file']), Image.open(cand / shot['file'])
        if a.size != b.size:
            print(f"{shot['file']:<22} size mismatch {a.size} vs {b.size}"); failed = True; continue
        ra, rb = np.asarray(a.convert('RGB'), dtype=np.float64), np.asarray(b.convert('RGB'), dtype=np.float64)
        diff = np.abs(ra - rb)
        mse = float((diff ** 2).mean())
        psnr = float('inf') if mse == 0 else 10 * np.log10(255 ** 2 / mse)
        s = ssim(luminance(a), luminance(b))
        bad = s < args.min_ssim
        failed |= bad
        print(f"{shot['file']:<22}{diff.mean():>9.3f}{psnr:>8.2f}{s:>8.4f}{'  LOW' if bad else ''}")
        if args.diff_out:
            # Amplified difference map for eyeballing where the change landed.
            Image.fromarray(np.clip(diff.mean(2) * 8, 0, 255).astype(np.uint8)).save(Path(args.diff_out) / shot['file'])
    sys.exit(1 if failed else 0)


main()
