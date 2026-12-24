import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from './isolated-browser.mjs';
import { createServer } from 'vite';
import { gateArgs } from './isolated-gates.mjs';
import { lane } from './isolated-sites.mjs';

const {maps, values:{out:output}} = gateArgs({options:{out:{type:'string'}}});
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(path => path && existsSync(path));
const server = await createServer({ cacheDir: 'node_modules/.vite-death-check', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null } });
const viewport = { width: 960, height: 540 };
const report = { viewport, hz: 120, maps: {} };
let browser;

// Sample the actual composited screenshot, not computed styles alone.
async function pixels(page) {
  const png = (await page.screenshot()).toString('base64');
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), x => x.charCodeAt(0))], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    const { width, height } = canvas;
    return Object.fromEntries(Object.entries({ center: [.5,.5], NW: [.02,.02], NE: [.98,.02], SW: [.02,.98], SE: [.98,.98] })
      .map(([name, [x,y]]) => {
        const { data } = ctx.getImageData(Math.round(x*width)-6, Math.round(y*height)-6, 12, 12);
        let chroma = 0, brightness = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i+1], b = data[i+2];
          chroma += Math.max(r,g,b) - Math.min(r,g,b);
          brightness += (r+g+b)/3;
        }
        return [name, { chroma: chroma/144, brightness: brightness/144 }];
      }));
  }, png);
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath });
  const url = server.resolvedUrls.local[0];
  for (const map of maps) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(() => {
      let seed = 191;
      Math.random = () => ((seed = (Math.imul(seed, 1664525)+1013904223)>>>0)/4294967296);
    });
    await page.goto(`${url}?verify&stepped&map=${map}`);
    await page.waitForFunction(() => window.__ember?.snapshot().ready);
    assert.equal(await page.evaluate(()=>__ember.snapshot().district),map);
    const step = (n=1) => page.evaluate(n => { __ember.step(n); return __ember.snapshot(); }, n);
    const playing = () => page.waitForFunction(() => __ember.snapshot().mode==='playing' && !!document.pointerLockElement);
    const optic = page.getByTestId('sniper-scope');
    const countdown = page.locator('.eq-respawn');
    const filter = () => page.locator('#app').evaluate(node => getComputedStyle(node).filter);
    const damageFlash = () => page.locator('.eq-damage.is-active').count();
    const path = output && join(output,map);
    if (path) await mkdir(path,{ recursive: true });
    const frame = name => path && page.screenshot({ path: join(path,`${name}.jpg`), type: 'jpeg', quality: 85 });

    await page.getByTestId('quality').selectOption('fast');
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();
    await playing();
    await page.evaluate(() => __ember.freeze(true));
    if (map==='cyber') {
      await page.keyboard.press('KeyB');
      await page.getByTestId('backpack-sniper').click();
      await playing();
      await step(72);
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await step(72);
      assert.ok(await optic.isVisible());
    }
    const capacity = map==='cyber' ? 5 : 30;
    await page.mouse.down();
    assert.equal((await step()).ammo,capacity-1);
    await page.mouse.up();
    const positions = await lane(map);
    assert.ok(await page.evaluate(({x,z,enemyZ}) => {
      const valid = __ember.place(x,z,0,-.01) && __ember.target(x,enemyZ);
      __ember.freeze(false);
      return valid;
    }, positions));

    let state = await step(0);
    const stopAt = state.seq + 120*15;
    while (state.hp===100 && state.seq<stopAt) state=await step(6);
    assert.ok(state.hp>0 && state.hp<100, `${map}: expected nonfatal hit`);
    const injuredHP = state.hp;
    assert.equal(await filter(),'none');
    assert.equal(await damageFlash(),1);
    assert.ok(!(await countdown.isVisible()));
    await frame('00-injured');
    while (state.hp>0 && state.seq<stopAt) state=await step(6);
    assert.equal(state.hp,0,`${map}: the live AI must cause a death`);
    assert.equal(state.deaths,1);
    assert.ok(!state.scoped && !(await optic.isVisible()));
    assert.equal(await damageFlash(),0);
    assert.equal(await filter(),'grayscale(1)');
    assert.ok(await countdown.isVisible());
    assert.ok(Number(await countdown.locator('strong').innerText())>=2);

    const deadAt = state;
    const history = [];
    const sample = s => {
      const time = 2.18-s.respawnFor;
      history.push({ time, height:s.cameraY, angles:s.cameraAngles });
      assert.deepEqual(s.cameraAngles,deadAt.cameraAngles,`${map}: rotation at ${time}`);
      assert.ok(s.cameraY>=s.y+.4-1e-6,`${map}: above floor`);
      const last = history.at(-2);
      if (last) assert.ok(s.cameraY<=last.height+1e-7,`${map}: no upward movement`);
    };
    sample(state);
    await frame('01-dead-0000');
    let frameNumber=2;
    while (state.respawnFor>1.11) {
      state=await step();
      sample(state);
      if ((state.seq-deadAt.seq)%12===0) await frame(`${String(frameNumber++).padStart(2,'0')}-dead-${Math.round(1000*(2.18-state.respawnFor))}`);
    }
    const endHeight = state.cameraY;
    const drop = deadAt.cameraY-endHeight;
    assert.ok(drop>=.7 && drop<=1,`${map}: ${drop} downward travel`);
    const duration = history.find(s => s.height-endHeight<.005).time;
    assert.ok(duration>=.8 && duration<=1.2,`${map}: ${duration}s`);
    const grayscale = await pixels(page);
    for (const [region, value] of Object.entries(grayscale)) {
      assert.ok(value.chroma<=1,`${map}: ${region} is not grayscale`);
      if (region!=='center') assert.ok(value.brightness>=75,`${map}: ${region} misses the white wash`);
    }
    while (state.respawnFor>12/120) {
      state=await step(12);
      sample(state);
      assert.equal(state.cameraY,endHeight);
      await frame(`${String(frameNumber++).padStart(2,'0')}-dead-${Math.round(1000*(2.18-state.respawnFor))}`);
    }
    assert.equal(await filter(),'grayscale(1)');
    assert.ok(await countdown.isVisible());
    assert.ok(Number(await countdown.locator('strong').innerText())<=.1);
    do { state=await step(); } while (state.hp===0 && state.seq<deadAt.seq+270);
    assert.equal(state.hp,100);
    assert.equal(state.ammo,capacity);
    assert.ok(!state.scoped && !(await optic.isVisible()) && !(await countdown.isVisible()));
    assert.ok(state.cameraY>=state.y+1.6 && state.fov>64);
    assert.equal(await filter(),'none');
    const restored = await pixels(page);
    assert.ok(Object.values(restored).some(region => region.chroma>3),`${map}: should restore color in the live screenshot`);
    await frame('99-respawned');
    await page.keyboard.press('Space');
    assert.ok((await step(12)).y>state.y+.15,`${map}: input is available after respawning`);
    assert.deepEqual(errors,[]);
    report.maps[map]={ weapon: state.weapon, injuredHP, drop, durationWithin5mm:duration, grayscale, restored,
      respawn:{ hp:state.hp, ammo:state.ammo, scoped:state.scoped, fov:state.fov }, history };
    console.log(`PASS ${map}: live AI death (${state.weapon}), ${drop.toFixed(3)} units down in ~${duration.toFixed(2)}s, zero rotation, center and four corners gray, playable respawn`);
    await page.close();
  }
  if (output) await writeFile(join(output,'death.json'),JSON.stringify(report,null,2)+'\n');
} finally {
  await browser?.close();
  await server.close();
}
