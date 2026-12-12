// Host-only offline PCM gate. Same headless launch and pointer-lock veto as bench-gpu.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { checkAudioLevels, distances, limits } from './audio-levels.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: { out, compare } } = parseArgs({ options: {
  out: { type: 'string' }, compare: { type: 'boolean' },
} });
if (!out || existsSync(out)) throw Error('Pass --out <new-dir>');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw Error('Set BROWSER_PATH to a Chromium executable');

const settings = { rate: 48000, windowMs: 120, renderMs: 320, seeds: 8, distances };
async function render({ rate, windowMs, renderMs, seeds, distances }) {
  const { createAudio } = await import('/src/audio.js');
  const frames = rate * windowMs / 1000;
  const offline = () => new OfflineAudioContext(2, rate * renderMs / 1000, rate);

  // Fourth-order Butterworth edges. Web Audio low/highpass Q is expressed in dB.
  async function bandpass(pcm) {
    const ctx = offline();
    const source = ctx.createBufferSource();
    source.buffer = pcm;
    let tail = source;
    for (const [type, hz] of [['highpass', 1000], ['lowpass', 5000]]) {
      for (const q of [.5411961, 1.306563]) {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = hz;
        filter.Q.value = 20 * Math.log10(q);
        tail = tail.connect(filter);
      }
    }
    tail.connect(ctx.destination);
    source.start();
    return ctx.startRendering();
  }

  async function measure(play) {
    let left = 0, right = 0, band = 0, peak = 0;
    for (let i = 0; i < seeds; i++) {
      let seed = 48 + i;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      const ctx = offline();
      // Satisfy unlock() without starting the offline clock before scheduling.
      ctx.resume = async () => { Object.defineProperty(ctx, 'state', { value: 'running' }); };
      window.AudioContext = function () { return ctx; };
      const audio = createAudio();
      if (!await audio.unlock()) throw Error('Offline synth failed to unlock');
      play(audio);
      const pcm = await ctx.startRendering();
      const filtered = await bandpass(pcm);
      const l = pcm.getChannelData(0), r = pcm.getChannelData(1);
      const bl = filtered.getChannelData(0), br = filtered.getChannelData(1);
      for (let j = 0; j < pcm.length; j++) {
        peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
        if (j >= frames) continue;
        left += l[j] ** 2;
        right += r[j] ** 2;
        band += bl[j] ** 2 + br[j] ** 2;
      }
    }
    const db = energy => 10 * Math.log10(energy / (2 * frames * seeds));
    return { rmsDbfs: db(left + right), bandDbfs: db(band), peakDbfs: 20 * Math.log10(peak),
      rightMinusLeftDb: 10 * Math.log10(right / left) };
  }

  const levels = { player: await measure(a => a.step(1)) };
  for (const d of distances) {
    levels[`step${d}`] = await measure(a => a.enemyStep(d, 0, 5.35));
    levels[`shot${d}`] = await measure(a => a.enemyShot(d, 0));
  }
  levels.left5 = await measure(a => a.enemyStep(5, -1, 5.35));
  levels.right5 = await measure(a => a.enemyStep(5, 1, 5.35));
  return levels;
}

const source = () => readFile(new URL('../src/audio.js', import.meta.url), 'utf8');
async function capture(browser, code, name) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.addInitScript(() => {
      window.__pointerLockAttempts = 0;
      Element.prototype.requestPointerLock = function () {
        window.__pointerLockAttempts++;
        return Promise.reject(Error('Pointer lock is forbidden'));
      };
    });
    // Fulfill the whole module graph locally. No HTTP server or game page.
    const origin = 'http://127.0.0.1';
    const errors = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url === origin + '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      if (url === origin + '/src/audio.js') return route.fulfill({ contentType: 'text/javascript', body: code });
      if (url === origin + '/src/footsteps.js') return route.fulfill({ path: 'src/footsteps.js', contentType: 'text/javascript' });
      errors.push('Unexpected request blocked');
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin);
    const levels = await page.evaluate(render, settings);
    const pointerLockAttempts = await page.evaluate(() => window.__pointerLockAttempts);
    if (pointerLockAttempts) errors.push(`${pointerLockAttempts} pointer lock attempts`);
    if (errors.length) throw Error(errors.join(' | '));
    const result = checkAudioLevels(levels);
    const report = { settings, limits, pointerLockAttempts, levels, ...result };
    await writeFile(`${out}/${name}.json`, JSON.stringify(report, null, 2) + '\n');
    console.table(levels);
    console.log(`${out}/${name}.json`, result.pass ? 'PASS' : 'FAIL', ...result.failures);
    return result.pass;
  } finally { await context.close(); }
}

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true,
  args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  let code = await source();
  if (compare) {
    await capture(browser, code, 'before');
    console.log('Waiting for an edit to src/audio.js...');
    const deadline = Date.now() + 200_000;
    const before = code;
    while (code === before) {
      if (Date.now() > deadline) throw Error('No audio.js edit within 200 seconds');
      await delay(500);
      code = await source();
    }
  }
  if (!await capture(browser, code, 'audio-levels')) process.exitCode = 1;
} finally { await browser.close(); }
