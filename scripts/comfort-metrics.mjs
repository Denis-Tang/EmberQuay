// Uniform engineering budgets at 480 × 270, not medical exposure limits.
export const LIMITS = Object.freeze({
  repeatedFlashArea: .01,
  fineLineArea: .08,
  unstableLumaArea: .02,
  screenPulseArea: .10,
  exposureJump: .18,
});

const FLASH_STEP = .28;       // linear luminance on [0, 1]
const LINE_CONTRAST = .18;
const TURN_STEP = .075;
const LINE_RADIUS = 2;
const linear = Float64Array.from({length: 256}, (_, n) => {
  const s = n / 255;
  return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
});

function luminance(rgba, size) {
  const y = new Float32Array(size);
  for (let i = 0, p = 0; i < size; i++, p += 4) {
    y[i] = .2126 * linear[rgba[p]] + .7152 * linear[rgba[p + 1]] + .0722 * linear[rgba[p + 2]];
  }
  return y;
}

// Also inspect the unwarped screen. Alternating bands swept past the eye
// can strobe even though each world surface is perfectly stable.
function screenChanges(lumas, size) {
  let pulses = 0;
  const sums = new Float64Array(lumas.length);
  for (let p = 0; p < size; p++) {
    let anchor = lumas[0][p], direction = 0, changes = 0;
    for (let i = 0; i < lumas.length; i++) {
      const value = lumas[i][p];
      sums[i] += value;
      const delta = value - anchor;
      if (direction * delta > 0) anchor = value;
      else if (Math.abs(delta) >= FLASH_STEP) {
        changes++;
        direction = Math.sign(delta);
        anchor = value;
      }
    }
    if (changes >= 4) pulses++;
  }
  let jump = 0;
  for (let i = 1; i < sums.length; i++) jump = Math.max(jump, Math.abs(sums[i] - sums[i-1]));
  return {screenPulseArea: pulses / size, exposureJump: jump / size};
}

function hasRidge(value, a, b) {
  return value - Math.max(a, b) >= LINE_CONTRAST || Math.min(a, b) - value >= LINE_CONTRAST;
}

function fineLineArea(luma, width, height) {
  let count = 0;
  const r = LINE_RADIUS;
  for (let y = r; y < height - r; y++) for (let x = r; x < width - r; x++) {
    const i = y * width + x, v = luma[i];
    // A pixel must stand out on BOTH sides of an axis. A single step edge
    // does not qualify; 1 px alternation and ridges up to 3 px wide can.
    if (hasRidge(v, luma[i - 1], luma[i + 1]) || hasRidge(v, luma[i - width], luma[i + width]) ||
        hasRidge(v, luma[i - 2], luma[i + 2]) || hasRidge(v, luma[i - 2 * width], luma[i + 2 * width])) count++;
  }
  return count / ((width - 2 * r) * (height - 2 * r));
}

function warpColumns(relativeYaw, width, focal, cx) {
  const cos = Math.cos(relativeYaw), sin = Math.sin(relativeYaw);
  const xs = new Int32Array(width).fill(-1), yScales = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    // Three.js looks along -Z. Rotate the reference ray into the target
    // camera, then divide by its new depth (also changes its projected Y).
    const rayX = (x - cx) / focal;
    const depth = cos + sin * rayX;
    if (depth <= 0) continue;
    xs[x] = Math.round(cx + focal * (cos * rayX - sin) / depth);
    yScales[x] = 1 / depth;
  }
  return {xs, yScales};
}

// Opaque sRGB RGBA8 frames, fixed camera origin/pitch, same vertical FOV.
// A leftward (+yaw) turn sends the same world ray to the right in the image.
export function measureComfort({frames, width, height, fov, yaws}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 5 || height < 5) {
    throw new RangeError('comfort capture requires integer dimensions of at least 5 × 5');
  }
  if (!Number.isFinite(fov) || fov <= 0 || fov >= 180) throw new RangeError('invalid vertical FOV');
  if (!Array.isArray(frames) || !frames.length || frames.length !== yaws?.length) {
    throw new TypeError('comfort capture requires one yaw per RGBA frame');
  }
  const size = width * height;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const rgba8 = frame instanceof Uint8Array || frame instanceof Uint8ClampedArray;
    if (!Number.isFinite(yaws[i]) || !rgba8 || frame.length !== size * 4) {
      throw new TypeError(`invalid comfort frame or yaw at index ${i}`);
    }
  }

  const lumas = frames.map(frame => luminance(frame, size));
  const lines = Math.max(...lumas.map(luma => fineLineArea(luma, width, height)));
  const n = frames.length, reference = yaws[n >> 1];
  const turned = lumas.map((_, i) => i > 0 && yaws[i] !== yaws[i - 1]);
  const rotating = turned.some(Boolean);
  const margin = rotating ? 1 : 0;
  const cx = (width - 1) / 2, cy = (height - 1) / 2;
  const focal = height / (2 * Math.tan(fov * Math.PI / 360));
  const warps = lumas.map((_, i) => warpColumns(reference - yaws[i], width, focal, cx));
  const indices = new Int32Array(n), unstable = new Uint32Array(n);
  let commonArea = 0, flashArea = 0;
  for (let y = margin; y < height - margin; y++) {
    rays: for (let x = margin; x < width - margin; x++) {
      for (let i = 0; i < n; i++) {
        const {xs, yScales} = warps[i];
        const tx = xs[x], ty = Math.round(cy + (y - cy) * yScales[x]);
        if (tx < margin || tx >= width - margin || ty < margin || ty >= height - margin) continue rays;
        indices[i] = ty * width + tx;
      }
      commonArea++;
      let prevLo, prevHi, peak = -Infinity, trough = Infinity, direction = 0, steps = 0;
      for (let i = 0; i < n; i++) {
        const luma = lumas[i], p = indices[i];
        let lo = luma[p], hi = lo;
        if (rotating) {
          // A subpixel footprint crossing a texture/silhouette edge can mix
          // either side. Use a 1 px neighborhood envelope and score only
          // changes beyond it, rather than treating resampling as flicker.
          const a = p - width, b = p + width;
          lo = Math.min(lo, luma[p - 1], luma[p + 1], luma[a - 1], luma[a], luma[a + 1], luma[b - 1], luma[b], luma[b + 1]);
          hi = Math.max(hi, luma[p - 1], luma[p + 1], luma[a - 1], luma[a], luma[a + 1], luma[b - 1], luma[b], luma[b + 1]);
        }
        if (turned[i] && Math.max(lo - prevHi, prevLo - hi) >= TURN_STEP) unstable[i]++;
        prevLo = lo;
        prevHi = hi;

        // Hysteresis measures peak-to-trough, even across intermediate
        // levels. Three opposite strong transitions exceed a single pulse.
        if (direction <= 0 && lo - trough >= FLASH_STEP) {
          direction = 1;
          steps++;
          peak = lo;
        } else if (direction >= 0 && peak - hi >= FLASH_STEP) {
          direction = -1;
          steps++;
          trough = hi;
        } else {
          if (direction >= 0) peak = Math.max(peak, lo);
          if (direction <= 0) trough = Math.min(trough, hi);
        }
      }
      if (steps >= 3) flashArea++;
    }
  }
  if (!commonArea) throw new RangeError('comfort frames have no common view');

  return {
    ...screenChanges(lumas, size),
    repeatedFlashArea: flashArea / commonArea,
    fineLineArea: lines,
    unstableLumaArea: Math.max(...unstable) / commonArea,
  };
}

export function comfortFailures(metrics) {
  const failures = [];
  for (const [name, limit] of Object.entries(LIMITS)) {
    const fraction = metrics?.[name];
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) failures.push(`${name}: invalid fraction`);
    else if (fraction > limit) failures.push(`${name}: ${(100 * fraction).toFixed(2)}% > ${(100 * limit).toFixed(2)}%`);
  }
  return failures;
}
