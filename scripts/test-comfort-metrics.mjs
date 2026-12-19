import assert from 'node:assert/strict';
import test from 'node:test';
import {Euler, Vector3} from 'three';
import {comfortFailures, LIMITS, measureComfort} from './comfort-metrics.mjs';
import {reportFailures} from './comfort-report.mjs';
import {DISTRICT_IDS} from '../src/districts.js';

const width = 480, height = 270, fov = 58, n = 9;
const focal = height / (2 * Math.tan(fov * Math.PI / 360));
const cx = (width - 1) / 2, cy = (height - 1) / 2;

function capture(paint, yawStep = 0) {
  const yaws = Array.from({length: n}, (_, i) => i * yawStep * Math.PI / 180);
  const frames = yaws.map((yaw, i) => {
    const pixels = new Uint8Array(width * height * 4);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // Intersect a camera ray with a fixed textured plane several pixels
    // off-axis: a yaw projects features in both axes, not as a uniform pan.
    for (let x = 0; x < width; x++) {
      const rayX = (x - cx) / focal, depth = c + s * rayX;
      const worldX = (c * rayX - s) / depth;
      for (let y = 0; y < height; y++) {
        const worldY = (cy - y) / (focal * depth);
        const v = paint({x, y, worldX, worldY, i});
        const p = 4 * (y * width + x);
        pixels[p] = pixels[p + 1] = pixels[p + 2] = v;
        pixels[p + 3] = 255;
      }
    }
    return pixels;
  });
  return {frames, width, height, fov, yaws};
}

const measures = (paint, step) => measureComfort(capture(paint, step));
const failed = metrics => comfortFailures(metrics).map(failure => failure.split(':')[0]);

// Wide hard-edged texture blocks, including off-axis horizontal edges and
// diagonals. Different yaws change their raster positions but not the surface.
const architecture = ({worldX, worldY}) => (Math.floor((worldX + worldY * .6) / .55) +
  Math.floor(worldY / .45)) % 2 ? 245 : 25;

test('static and rotating architecture is stable despite normal sharp edges', () => {
  for (const step of [0, .25, 3]) {
    const captureInput = capture(architecture, step);
    const a = measureComfort(captureInput);
    assert.deepEqual(measureComfort(captureInput), a);
    assert.equal(a.repeatedFlashArea, 0);
    assert.equal(a.unstableLumaArea, 0);
    assert.ok(a.fineLineArea < .025, `normal edge false positives at ${step}°: ${a.fineLineArea}`);
    assert.deepEqual(failed(a), []);
  }
});

test('upward pan tracks a fixed surface and still catches changes on it', () => {
  const pitch = .91;
  const input = capture(() => 0, 3);
  const ray = new Vector3();
  input.frames.forEach((frame, i) => {
    const rotation = new Euler(pitch, input.yaws[i], 0, 'YXZ');
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      ray.set(x - cx, y - cy, -focal).normalize().applyEuler(rotation);
      const v = ray.x + ray.y > .7 ? 158 : 48;
      const p = 4 * (y * width + x);
      frame.fill(v, p, p + 3);
    }
  });
  const score = () => measureComfort({...input, pitch}).unstableLumaArea;
  assert.equal(score(), 0);
  input.frames[4].fill(210);
  assert.ok(score() > LIMITS.unstableLumaArea);
});

test('a stationary high-contrast pattern can strobe on screen only during a fast turn', () => {
  const bands = ({worldX, worldY}) => (Math.floor((worldX + worldY * .6) / .18) + Math.floor(worldY / .15)) % 2 ? 245 : 25;
  assert.deepEqual(failed(measures(bands, 0)), []);
  assert.deepEqual(failed(measures(bands, .25)), []);
  assert.deepEqual(failed(measures(bands, 3)), ['screenPulseArea']);
});

test('large repeated bright/dark flashes fail at rest and while turning', () => {
  for (const step of [0, .25, 3]) {
    const a = measures(({worldX, i}) => Math.abs(worldX + .15) < .23 ? (i % 2 ? 245 : 25) : 25, step);
    assert.ok(a.repeatedFlashArea > .2, `missed flash at ${step}°: ${a.repeatedFlashArea}`);
    assert.ok(failed(a).includes('repeatedFlashArea'));
    assert.equal(a.fineLineArea, 0);
  }
});

test('flash hysteresis detects strong gradual cycles but not one pulse or a small indicator', () => {
  const gradual = [20, 145, 220, 145, 20, 145, 220, 145, 20];
  const once = [20, 20, 145, 245, 245, 145, 20, 20, 20];
  assert.equal(measures(({i}) => gradual[i]).repeatedFlashArea, 1);
  assert.deepEqual(failed(measures(({i}) => once[i])), ['exposureJump']);
  assert.deepEqual(failed(measures(({x, i}) => x < 48 ? once[i] : 20)), []);
  const small = measures(({x, y, i}) => x < 30 && y < 30 && i % 2 ? 245 : 25);
  assert.equal(small.repeatedFlashArea, 30 * 30 / (width * height));
  assert.deepEqual(failed(small), []);
});

test('dense contrasting fine stripes fail; isolated details, weak texture and broad bands do not', () => {
  for (const paint of [
    ({x}) => x % 2 ? 230 : 30,
    ({y}) => y % 6 < 3 ? 230 : 30,
    ({x, y}) => (x + y) % 5 === 0 ? 30 : 230,
  ]) {
    assert.deepEqual(failed(measures(paint)), ['fineLineArea']);
  }
  for (const paint of [
    ({x}) => x === 220 ? 230 : 30,
    ({y}) => y % 2 ? 110 : 90,
    ({x}) => x % 48 < 24 ? 230 : 30,
  ]) {
    assert.deepEqual(failed(measures(paint)), []);
  }
});

test('moderate brightness changes on a fixed world patch during a turn fail without counting as flashes', () => {
  for (const step of [.25, 3]) {
    const a = measures(({worldX, worldY, i}) => worldX < .35 && worldY > -.3 && i % 2 ? 148 : 96, step);
    assert.ok(a.unstableLumaArea > .2, `missed unstable patch at ${step}°: ${a.unstableLumaArea}`);
    assert.deepEqual(failed(a), ['unstableLumaArea']);
  }
  const stable = measures(({i}) => 100 + i, .25);
  assert.deepEqual(failed(stable), []);
});

test('one missing, repeated or over-budget sequence blocks the entire map set', () => {
  const rows = DISTRICT_IDS.flatMap(map => ['spawn', 'lane', 'facade'].flatMap(view =>
    ['still', 'pan', 'turn'].map(motion => ({map, view, motion, metrics: LIMITS}))));
  assert.ok(reportFailures(rows).includes('cyber/turbine/pan: missing sample'));
  for (const motion of ['still', 'pan', 'turn']) rows.unshift({map:'cyber', view:'turbine', motion, metrics:LIMITS});
  assert.deepEqual(reportFailures(rows), []);
  const last = rows.pop();
  const key = `${last.map}/facade/turn`;
  assert.deepEqual(reportFailures(rows), [`${key}: missing sample`]);
  assert.equal(reportFailures([...rows, rows[0]]).length, 2);
  const metrics = {...LIMITS, screenPulseArea: LIMITS.screenPulseArea + .01};
  const issues = reportFailures([...rows, {...last, metrics}]);
  assert.equal(issues.length, 1);
  assert.ok(issues[0].startsWith(`${key}: screenPulseArea:`));
});

test('input and gate checks fail closed', () => {
  const rgba = new Uint8Array(5 * 5 * 4);
  const input = {frames: [rgba], width: 5, height: 5, fov, yaws: [0]};
  assert.deepEqual(failed(measureComfort(input)), []);
  assert.deepEqual(measureComfort({...input, frames: [new Uint8ClampedArray(rgba)]}), measureComfort(input));
  assert.throws(() => measureComfort({...input, yaws: []}), /one yaw/);
  assert.throws(() => measureComfort({...input, frames: [rgba.subarray(1)]}), /invalid comfort frame/);
  assert.deepEqual(failed(LIMITS), []);
  assert.deepEqual(failed({fineLineArea: NaN, unstableLumaArea: 2}), Object.keys(LIMITS));
});
