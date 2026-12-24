import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from './isolated-browser.mjs';
import { createServer } from 'vite';
import { collisionWorld } from '../src/world-kit.js';

const bin = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!bin) throw new Error('请通过 BROWSER_PATH 指定本机 Chrome 或 Edge。');
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice(9) || 'verification/gameplay-r1/impact';
await mkdir(join(output, '..'), { recursive: true });
await mkdir(output); // Refuse to overwrite any previous capture.
const viewport = { width: 1280, height: 720 };
const fixtures = {
  cyber: { x: 1.50, z: 10.15, exposed: -4.90, covered: -17.20 },
  harbor: { x: -1.75, z: 25.05, exposed: -8.05, covered: -20.10 },
};
const yaw = Math.PI / 2, pitch = -.042;
const ticks = [0, ...Array.from({ length: 19 }, (_, i) => 1 + 4 * i)];
const samples = [9, 21, 37, 73];
const ms = tick => Math.round(tick * 1000 / 120);
const bytes = url => Buffer.from(url.split(',')[1], 'base64');
process.env.NODE_ENV = 'development'; // The existing verify hook is gated by import.meta.env.DEV.
const server = await createServer({ cacheDir: 'node_modules/.vite-impact-check', logLevel: 'error', mode: 'development',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;

function verifyLane({ blocks, bounds }, site, eye) {
  const world = collisionWorld(blocks, bounds);
  const ray = { x: -Math.cos(pitch), y: Math.sin(pitch), z: 0 };
  const wall = world.impact({ x: site.x, y: eye, z: site.z }, ray);
  assert.ok(wall, 'fixture must intersect a wall');
  const horizontalDistance = wall.distance * -ray.x;
  const exposed = site.x - site.exposed, covered = site.x - site.covered;
  assert.equal(wall.normal.x, 1, 'fixture must face a solid wall');
  assert.ok(exposed + .35 < horizontalDistance && horizontalDistance - exposed < 2,
    'visible torso and wall must be at similar distances on the same ray');
  assert.ok(covered > horizontalDistance + .4, 'second torso must be behind the wall');
  const chestHeights = [exposed, covered].map(d => eye + d * Math.tan(pitch));
  assert.ok(chestHeights.every(y => y > .77 && y < 1.45), 'ray must plausibly cross both torsos');
  return { wall: wall.distance, exposed, covered, chestHeights };
}

async function capture(origin, map, target, fire) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      errors.push(route.request().url());
      return route.abort();
    });
    await page.addInitScript(() => {
      let seed = 191;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto(`${origin}/?verify&stepped&map=${map}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ember?.snapshot().ready || document.querySelector('.eq-ui[data-screen="error"]'), null, { timeout: 40000 });
    assert.deepEqual(errors, [], `${map}: engine startup`);
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();
    await page.waitForFunction(() => __ember.snapshot().mode === 'playing' && document.pointerLockElement?.matches('.game-canvas'));
    const site = fixtures[map];
    const setup = await page.evaluate(({ site, yaw, pitch, target }) => {
      __ember.freeze(true);
      const placed = __ember.place(site.x, site.z, yaw, pitch);
      const placedTarget = __ember.target(site[target], site.z, -yaw);
      __ember.step(72);
      return { placed, placedTarget, layout: __ember.layout(), snapshot: __ember.snapshot(), gpu: __ember.gpu() };
    }, { site, yaw, pitch, target });
    assert.ok(setup.placed && setup.placedTarget, `${map}/${target}: invalid fixture position`);
    assert.equal(setup.snapshot.quality, 'high');
    assert.deepEqual(setup.snapshot.viewport, [viewport.width * 1.5, viewport.height * 1.5]);
    assert.equal(setup.snapshot.weapon, 'rifle');
    assert.equal(setup.snapshot.actors[0].hp, 100);
    const lane = verifyLane(setup.layout, site, setup.snapshot.cameraY);
    const frames = {}, states = {};
    let prior = 0;
    for (const tick of ticks) {
      if (fire && tick === 1) await page.mouse.down({ button: 'left' });
      const frame = await page.evaluate(({ count, capture }) => {
        __ember.step(count);
        const canvas = document.querySelector('.game-canvas');
        return { snapshot: __ember.snapshot(), image: capture ? canvas.toDataURL('image/png') : null };
      }, { count: tick - prior, capture: fire || tick === 0 || samples.includes(tick) });
      if (fire && tick === 1) await page.mouse.up({ button: 'left' });
      if (frame.image) frames[tick] = frame.image;
      const { seq, mode, ammo, actors } = frame.snapshot;
      assert.equal(mode, 'playing');
      assert.equal(seq, setup.snapshot.seq + tick);
      states[tick] = { ammo, hp: actors.map(a => a.hp), alive: actors[0].alive };
      prior = tick;
    }
    assert.deepEqual(errors, [], `${map}/${target} browser errors`);
    return { frames, states, lane, gpu: setup.gpu };
  } catch (error) {
    if (errors.length) console.error(`${map}/${target} browser errors:`, errors);
    throw error;
  } finally {
    await page.close();
  }
}

async function rasterEvidence(page, exposed, covered, idleExposed, idleCovered) {
  return page.evaluate(async ({ width, height, fired, idle, ticks, samples }) => {
    const load = async url => {
      const image = new Image(); image.src = url; await image.decode(); return image;
    };
    const crop = document.createElement('canvas');
    crop.width = 240; crop.height = 120;
    const ctx = crop.getContext('2d', { willReadFrequently: true });
    function centerCrop(context, image, w, h, x = 0, y = 0) {
      const sx = image.naturalWidth / width, sy = image.naturalHeight / height;
      context.drawImage(image, (width - w) * sx / 2, (height - h) * sy / 2, w * sx, h * sy, x, y, w, h);
    }
    const pixels = image => {
      centerCrop(ctx, image, 240, 120);
      return ctx.getImageData(0, 0, 240, 120).data;
    };
    const analyze = (a, b) => {
      const from = (x, y, c) => {
        const iy = Math.floor(y), f = y - iy, i = (iy * 240 + x) * 4 + c;
        return b[i] + (b[i + 960] - b[i]) * f;
      };
      // Register the slight natural vertical recoil against unaffected scenery alongside the impact.
      let shift = 0, minLoss = Infinity;
      for (let dy = -7; dy <= 7; dy += .25) {
        let loss = 0;
        for (let y = 24; y < 96; y += 2) for (let x = 20; x < 220; x += 2) {
          if (Math.abs(x - 120) < 46) continue;
          const i = (y * 240 + x) * 4;
          for (let c = 0; c < 3; c++) loss += Math.abs(a[i + c] - from(x, y + dy, c));
        }
        if (loss < minLoss) { minLoss = loss; shift = dy; }
      }
      let red = 0, changed = 0, darkCore = 0, peakRedShift = 0;
      let x0 = 240, y0 = 120, x1 = 0, y1 = 0;
      for (let y = 24; y < 96; y++) for (let x = 84; x < 156; x++) {
        const i = (y * 240 + x) * 4;
        const dr = a[i] - from(x, y + shift, 0), dg = a[i + 1] - from(x, y + shift, 1), db = a[i + 2] - from(x, y + shift, 2);
        const redShift = dr - (dg + db) / 2;
        peakRedShift = Math.max(peakRedShift, redShift);
        if (redShift >= 19 && a[i] - a[i + 1] >= 26 && a[i] - a[i + 2] >= 16) {
          red++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
        if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) >= 12) changed++;
        if (Math.hypot(x - 120, y - 60) < 7 && (dr + dg + db) / 3 <= -14) darkCore++;
      }
      return { red, changed, darkCore, peakRedShift: Math.round(peakRedShift), recoilOffsetPx: shift,
        redBoxPx: red ? [x0 - 120, y0 - 60, x1 - x0 + 1, y1 - y0 + 1] : null };
    };
    const frames = await Promise.all(fired.map(take => Promise.all(ticks.map(t => load(take[t])))));
    const metrics = await Promise.all(idle.map(async (take, lane) => Object.fromEntries(await Promise.all(samples.map(async tick =>
      [tick, analyze(pixels(frames[lane][ticks.indexOf(tick)]), pixels(await load(take[tick])))])))));
    // Record the paired fixed-step canvas crops (no HUD, no altered effect internals).
    const video = document.createElement('canvas');
    const w = 416, h = 232, header = 32;
    video.width = w * 2; video.height = h + header;
    const out = video.getContext('2d');
    const draw = i => {
      out.fillStyle = '#17171c'; out.fillRect(0, 0, video.width, video.height);
      frames.forEach((take, lane) => {
        centerCrop(out, take[i], w, h, lane * w, header);
        out.font = '16px sans-serif'; out.fillStyle = '#eee';
        const label = lane ? 'Wall / target behind cover' : 'Enemy torso';
        out.fillText(`${label} — ${i ? `${Math.round(ticks[i] * 1000 / 120)} ms` : 'before shot'}`, lane * w + 12, 22);
      });
    };
    draw(0);
    const stream = video.captureStream(0), [track] = stream.getVideoTracks();
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 3_000_000 });
    const chunks = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    const wait = delay => new Promise(resolve => setTimeout(resolve, delay));
    recorder.start();
    for (let i = 0; i < ticks.length; i++) {
      track.requestFrame(); draw(i);
      await wait(i === 0 || i === ticks.length - 1 ? 190 : 1000 / 30);
    }
    recorder.stop(); await stopped; track.stop();
    const clip = await new Promise((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject;
      reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
    });
    return { metrics, clip };
  }, { ...viewport, fired: [exposed.frames, covered.frames], idle: [idleExposed.frames, idleCovered.frames], ticks, samples });
}

try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: bin, args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
  const report = { stepHz: 120, pairTick: 9, pairMs: ms(9), viewport, quality: 'high', maps: {} };
  for (const map of Object.keys(fixtures)) {
    const dir = join(output, map);
    await mkdir(dir);
    const exposed = await capture(origin, map, 'exposed', true);
    const covered = await capture(origin, map, 'covered', true);
    const idleExposed = await capture(origin, map, 'exposed', false);
    const idleCovered = await capture(origin, map, 'covered', false);
    for (const [name, take] of [['enemy', exposed], ['wall', covered]]) {
      for (const tick of [0, 9, 73]) await writeFile(join(dir, `${name}-${ms(tick)}ms.png`), bytes(take.frames[tick]));
    }
    const page = await browser.newPage();
    const { metrics: [enemy, wall], clip } = await rasterEvidence(page, exposed, covered, idleExposed, idleCovered);
    await page.close();
    await writeFile(join(dir, 'dissipation.webm'), bytes(clip));
    const result = report.maps[map] = { fixture: fixtures[map], aim: { yaw, pitch }, lane: exposed.lane, gpu: exposed.gpu,
      states: { enemy: exposed.states, wall: covered.states, idleEnemy: idleExposed.states, idleWall: idleCovered.states },
      pixels: { enemy, wall }, status: 'pending' };
    try {
      for (const [take, damage, ammoUsed] of [[exposed, 37, 1], [covered, 0, 1], [idleExposed, 0, 0], [idleCovered, 0, 0]]) {
        const start = take.states[0];
        for (const tick of ticks.slice(1)) assert.deepEqual(take.states[tick], {
          ammo: start.ammo - ammoUsed, hp: [100 - damage, ...start.hp.slice(1)], alive: true,
        }, `${map}, tick ${tick}: one real torso hit, or no damage behind cover/control`);
      }
      assert.ok(enemy[9].red >= 35 && enemy[9].redBoxPx[2] <= 55 && enemy[9].redBoxPx[3] <= 55,
        `${map}: expected a small visible red cloud at 75 ms: ${JSON.stringify(enemy[9])}`);
      assert.ok(wall[9].red <= 5 && wall[9].changed >= 30,
        `${map}: expected wall dust but no red cloud: ${JSON.stringify(wall[9])}`);
      assert.ok(enemy[21].red < enemy[9].red && enemy[37].red <= 5 && enemy[73].red <= 5,
        `${map}: enemy mist did not fade: ${JSON.stringify(enemy)}`);
      assert.ok(wall[73].darkCore >= 4, `${map}: expected a lingering wall mark: ${JSON.stringify(wall[73])}`);
      result.status = 'pass';
    } catch (error) {
      result.status = 'fail'; result.error = error.message;
    }
    console.log(`${result.status.toUpperCase()} ${map}: HP ${exposed.states[0].hp[0]}→${exposed.states[9].hp[0]}, wall HP ${covered.states[0].hp[0]}→${covered.states[9].hp[0]}; 75 ms red pixels ${enemy[9].red}/${wall[9].red}; wall changed pixels ${wall[9].changed}, late dark mark ${wall[73].darkCore}; enemy red pixels 175/308 ms ${enemy[21].red}/${enemy[37].red}`);
    if (result.error) console.error(result.error);
  }
  await writeFile(join(output, 'impact.json'), JSON.stringify(report, null, 2) + '\n');
  assert.ok(Object.values(report.maps).every(r => r.status === 'pass'), `See ${join(output, 'impact.json')}`);
  console.log(`Evidence: ${output}`);
} finally {
  await browser?.close();
  await server.close();
}
