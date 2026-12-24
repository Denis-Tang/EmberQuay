// Isolated VM/CI only. Follow the real district buttons across rounds.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gateArgs} from './isolated-gates.mjs';
import {createServer} from 'vite';
import {chromium} from './isolated-browser.mjs';
import {DISTRICT_IDS, districtInfo} from '../src/districts.js';
import {loadLanWorld} from '../server/lan-world.mjs';

const {values: {out}, maps:order} = gateArgs({options: {out: {type: 'string'}}});
assert.ok(out, 'Use --out <new-directory>');
await mkdir(out);
const executablePath = [process.env.BROWSER_PATH, '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
  .find(p => p && existsSync(p));
const server = await createServer({mode: 'development', logLevel: 'error', cacheDir: 'node_modules/.vite-districts',
  server: {host: '127.0.0.1', port: 0, watch: null, hmr: false}});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({executablePath, headless: true});
  const page = await browser.newPage({viewport: {width: 1120, height: 630}});
  page.setDefaultTimeout(60000);
  const errors = [], states = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {if (m.type() === 'error') errors.push(m.text());});
  await page.route('**/*', request => new URL(request.request().url()).origin === origin ? request.continue() : request.abort());
  await page.addInitScript(() => {
    let seed = 191;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    localStorage.setItem('ember-quay.settings', JSON.stringify({quality: 'fast', volume: 0}));
  });
  const picker = mode => page.locator('[data-eq-panel="' + mode + '"] [data-eq="district"]');
  const checkPicker = async (mode, id) => {
    const selected = await picker(mode).locator('button').evaluateAll(buttons => buttons.map(button => {
      const r = button.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return [button.dataset.map, button.getAttribute('aria-pressed'), button.contains(hit)];
    }));
    assert.deepEqual(selected, DISTRICT_IDS.map(name => [name, String(name === id), true]), mode + ' ' + id);
  };
  const step = n => page.evaluate(n => { __ember.step(n); return __ember.snapshot(); }, n);
  const capture = file => page.screenshot({path: join(out, file + '.png'), animations: 'disabled'});
  // Solo readiness includes the loading warm-up. LAN staging is exercised by verify-lan.
  const first = order[0] === DISTRICT_IDS[0] ? '' : '&map=' + order[0];
  await page.goto(origin + '/?verify&stepped' + first, {waitUntil: 'domcontentloaded'});
  for (const [i, id] of order.entries()) {
    if (i) {
      await picker('results').locator('[data-map="' + id + '"]').click();
      await page.waitForURL(url => url.searchParams.get('map') === id);
    }
    await page.waitForFunction(() => window.__ember?.snapshot().ready || document.querySelector('.eq-ui')?.dataset.screen === 'error');
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(()=>window.__ember?.snapshot().ready), id+' failed to finish loading');
    assert.ok(await page.getByTestId('lobby-friends').isVisible());
    assert.equal(await page.locator('a[href*="/?lan=1"]').count(), 0);
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await checkPicker('start', id);
    const world = await loadLanWorld(id);
    const live = await page.evaluate(async () => {
      const {layoutVersion} = await import('/src/lan-world.js');
      const {bounds, blocks, spawns:spawnPoints} = __ember.layout();
      const {mode, district, quality, map} = __ember.snapshot();
      return {mode, district, quality, map, layout:layoutVersion({bounds, blocks, spawnPoints}), locked:!!document.pointerLockElement};
    });
    assert.deepEqual([live.mode, live.district, live.quality, live.layout, live.locked],
      ['start', id, 'fast', world.layoutVersion, false]);
    assert.ok(live.map.triangles > 0);
    await capture(id + '-menu');
    await page.getByTestId('mode-start').click();
    await page.waitForFunction(() => __ember.snapshot().mode === 'playing' && Boolean(document.pointerLockElement));
    const initial = await step(12);
    assert.equal(initial.actors.length, 6);
    assert.equal(await page.locator('.eq-radar-label span').first().textContent(), districtInfo(id).radar);
    await page.keyboard.down('KeyW');
    const moved = await step(42);
    await page.keyboard.up('KeyW');
    const distance = Math.hypot(moved.x - initial.x, moved.z - initial.z);
    assert.ok(distance > .2 && moved.mode === 'playing' && moved.hp > 0, id + ': movement from default spawn');
    await capture(id + '-play');
    await page.evaluate(() => __ember.expire(.01));
    await step(3);
    await page.waitForFunction(() => __ember.snapshot().mode === 'results' && !document.pointerLockElement);
    await checkPicker('results', id);
    assert.deepEqual(errors, []);
    states.push({...live, distance, bots: initial.actors.length});
    console.log('PASS', id, live.layout, 'menu, LAN layout, movement, 6 AI, results');
  }
  await writeFile(join(out, 'districts.json'), JSON.stringify(states, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
