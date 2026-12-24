import { shotLane } from './fixtures/shot-lane.mjs';
import { gateMaps } from './gate-maps.mjs';
import { loadDistrict } from '../src/districts.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Scene, Vector3 } from 'three';
import { createBots } from '../src/bots.js';
import { hasVisibleEnemy } from '../src/crosshair.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { BODY_RADIUS, eyeHeight, playerFits } from '../src/player-collision.js';
import { quayBarrelCenter, quayBarrelColliders } from './harbor-quay-fixture.mjs';

const { values: { out, maps, 'fixtures-only': fixturesOnly, 'crosshair-only': crosshairOnly, 'feedback-only': feedbackOnly, quality, size } } = parseArgs({ options: {
  ...(process.argv.includes('--fixtures-only') && { maps: { type: 'string' } }),
  out: { type: 'string' }, 'fixtures-only': { type: 'boolean' }, 'crosshair-only': { type: 'boolean' },
  'feedback-only': { type: 'boolean' }, quality: { type: 'string' },
  size: { type: 'string', default: '1120x630' },
} });
assert.ok(/^\d+x\d+$/.test(size), 'Use --size WIDTHxHEIGHT');
const [width, height] = size.split('x').map(Number);
assert.ok(width > 0 && height > 0, 'Expected a positive viewport size');
assert.ok([fixturesOnly, crosshairOnly, feedbackOnly].filter(Boolean).length <= 1, 'Choose one verification scope');
assert.ok(quality === undefined || ['high', 'balanced', 'fast', 'ultra'].includes(quality), 'Unknown preset');
const lanes = {
  cyber: { x: 1.50, z: 10.15, exposed: -4.90, covered: -17.20 },
  harbor: { x: -1.75, z: 25.05, exposed: -8.05, covered: -20.10 },
};
const yaw = Math.PI / 2, torsoPitch = -.065, headPitch = 0;
const shots = {
  wall: { site: 'covered', index: 0, pitch: torsoPitch },
  body: { site: 'exposed', index: 0, pitch: torsoPitch, head: false },
  sniper: { site: 'exposed', index: 1, pitch: torsoPitch, head: false },
  head: { site: 'exposed', index: 2, pitch: headPitch, head: true },
};

async function verifyFixtures(names = Object.keys(lanes)) {
  for (const name of names) {
    const map = await loadLanLayout(name);
    const lane = lanes[name] ?? shotLane(name, map);
    const { defaultSpawn } = await loadDistrict(name);
    const bots = createBots({ scene: new Scene(), map });
    try {
      bots.reset({ ...defaultSpawn, alive: true });
      const origin = new Vector3(lane.x, eyeHeight(), lane.z);
      assert.ok(playerFits(map, lane.x, 0, lane.z), `${name}: illegal player fixture`);
      for (const [kind, { site, index, pitch, head }] of Object.entries(shots)) {
        const x = lane[site];
        assert.ok(!map.blocked(x, lane.z, .32), `${name}/${kind}: illegal target fixture`);
        const a = bots.actors[index];
        Object.assign(a, { x, z: lane.z, alive: true });
        a.model.root.position.set(x, 0, lane.z);
        a.model.root.rotation.y = -yaw;
        a.model.pose({ stride: 0, gait: 0, aim: 1, pitch: 0, recoil: 0, flashTime: 0, idle: 0 });
        a.model.skull.getWorldPosition(a.skull);
        // Cover the shot cone conservatively. Browser outcomes still require real ammo/HP changes.
        for (const u of [-.005, 0, .005]) for (const v of [-.005, 0, .005]) {
          const ray = new Vector3(-1, Math.tan(pitch) + v, u).normalize();
          const wall = map.impact(origin, ray, 98);
          const hit = bots.trace(origin, ray, wall?.distance ?? 98);
          assert.equal(hasVisibleEnemy(map, origin, ray, bots.trace), kind !== 'wall', `${name}/${kind}: wrong crosshair target`);
          if (kind === 'wall') assert.ok(wall && wall.distance < lane.x - x && !hit, `${name}: wall must stop the shot`);
          else assert.ok(hit?.actor === a && hit.head === head, `${name}/${kind}: wrong actor or hit zone`);
        }
        a.alive = false;
      }
      console.log(`PASS ${name}: wall, rifle torso, sniper torso and rifle head (${4 * 9} ray samples)`);
    } finally { bots.dispose(); }
  }
}

if (fixturesOnly) {
  for (const name of gateMaps(maps)) {
    try { await verifyFixtures([name]); }
    catch (error) { console.error(`FAIL ${name}`, error); process.exitCode = 1; }
  }
} else {
  const { chromium } = await import('./isolated-browser.mjs');
  const { createServer } = await import('vite');
  if (!out) throw new Error('Usage: node scripts/verify-gameplay-feel.mjs [--crosshair-only | --feedback-only] [--quality fast] [--size 1120x630] --out <new-directory>');
  await verifyFixtures();
  await mkdir(out); // Keep earlier evidence intact.
  process.env.NODE_ENV = 'development';
  const server = await createServer({ logLevel: 'error', mode: 'development',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
  const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(p => p && existsSync(p));
  const report = {};
  let browser;
  try {
    await server.listen();
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    browser = await chromium.launch({ executablePath });
    for (const [map, lane] of Object.entries(lanes)) {
      const result = report[map] = { scope: feedbackOnly ? 'feedback' : crosshairOnly ? 'crosshair' : 'full', checks: {}, shots: [], errors: [] };
      try { await verifyMap(browser, origin, map, lane, result); }
      catch (error) { result.errors.push(error.message); }
      const failed = Object.entries(result.checks).filter(([, pass]) => !pass).map(([name]) => name);
      if (result.errors.length || failed.length) console.error(`FAIL ${map}:`, ...failed, ...result.errors);
      else console.log(`PASS ${map}: ${Object.keys(result.checks).length} gameplay checks`);
    }
    assert.ok(Object.values(report).every(r => !r.errors.length && Object.values(r.checks).every(Boolean)), `See ${join(out, 'feedback.json')}`);
  } finally {
    try { await writeFile(join(out, 'feedback.json'), JSON.stringify(report, null, 2) + '\n'); }
    finally {
      try { await browser?.close(); }
      finally { await server.close(); }
    }
  }
}

async function verifyMap(browser, origin, map, lane, result) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
  result.viewport = page.viewportSize();
  const check = (name, pass) => { result.checks[name] = Boolean(pass); };
  const phase = n => page.evaluate(readHUD, n);
  const playing = () => page.waitForFunction(() => window.__ember.snapshot().mode === 'playing' && Boolean(document.pointerLockElement));
  const photo = name => page.screenshot({ path: join(out, `${map}-${name}.png`), timeout: 60_000 });
  async function selectWeapon(kind) {
    await page.keyboard.press('KeyB');
    await page.waitForFunction(() => window.__ember.snapshot().mode === 'backpack' && !document.pointerLockElement);
    await page.getByTestId(`backpack-${kind}`).click();
    await playing();
    assert.equal((await phase(75)).weapon, kind);
  }
  async function clearLane() {
    const placed = await page.evaluate(laneZ => {
      const game = window.__ember;
      const spawns = game.layout().spawns.filter(s => Math.abs(s.z - laneZ) > 4);
      return game.snapshot().actors.every((_, index) => {
        const i = spawns.findIndex(s => game.target(s.x, s.z, s.yaw, index));
        if (i < 0) return false;
        spawns.splice(i, 1);
        return true;
      });
    }, lane.z);
    assert.ok(placed, `${map}: cannot place bystanders outside the shot lane`);
  }
  const style = page.getByTestId('crosshair-style');
  function red(ink) { return Boolean(ink && ink[0] >= 150 && ink[0] - ink[1] >= 60 && ink[0] - ink[2] >= 60); }
  function hitRed(state) { return state.cross.arms.some(red) || red(state.cross.dot); }
  function sameInk(a, b) { return JSON.stringify(a.cross) === JSON.stringify(b.cross); }
  async function lookAway() {
    assert.ok(await page.evaluate(({lane, yaw}) => window.__ember.place(lane.x, lane.z, yaw, .65), {lane, yaw}));
    return phase(1);
  }
  function kinetic(badge) {
    return badge?.visible && badge.animated && Boolean(badge.glyph);
  }
  async function staged(kind, target = true) {
    const { site, index, pitch } = shots[kind];
    assert.ok(await page.evaluate(({ lane, site, index, yaw, pitch, target }) =>
      window.__ember.place(lane.x, lane.z, yaw, pitch) && (!target || window.__ember.target(lane[site], lane.z, -yaw, index)),
    { lane, site, index, yaw, pitch, target }), `${map}/${kind}: stage rejected`);
    return phase(16);
  }
  async function fire(kind, hp, kills) {
    const before = await phase(0);
    const { index } = shots[kind];
    await page.mouse.down({ button: 'left' });
    const truth = await phase(1);
    await page.mouse.up({ button: 'left' });
    const after = await phase(null); // Let CSS paint, without firing or advancing another simulation tick.
    result.shots.push({ kind, index, before, truth, after });
    const expected = [before.ammo - 1, hp, hp > 0, before.kills + kills];
    assert.deepEqual([truth.ammo, truth.actors[index].hp, truth.actors[index].alive, truth.kills], expected,
      `${map}/${kind}: invalid shot witness (ammo, HP, alive, kills)`);
    for (const [i, actor] of truth.actors.entries()) {
      if (i !== index) assert.deepEqual(actor, before.actors[i], `${map}/${kind}: unintended rival hit`);
    }
    assert.equal(after.seq, truth.seq);
    if (!crosshairOnly && kills) {
      check('displayed score matches the same tick as the badge #' + result.shots.length,
        truth.score === truth.kills && after.score === truth.kills);
    }
    if (!crosshairOnly && kind !== 'wall') {
      const head = kind === 'head';
      check('confirmation is present on tick one with the correct tips and duration #' + result.shots.length,
        truth.hitActive && truth.hitHead === head && truth.splitTips === head && truth.pulseMs === (head ? 240 : 190));
    }
    return after;
  }
  try {
    page.on('pageerror', error => result.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') result.errors.push(message.text()); });
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      result.errors.push(`External request: ${route.request().url()}`);
      return route.abort();
    });
    await page.addInitScript(() => {
      let seed = 191;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    const url = `${origin}/?verify&stepped&map=${map}`;
    const ready = () => page.waitForFunction(() => window.__ember?.snapshot().ready, null, { timeout: 45_000 });
    await page.goto(url);
    await ready();
    if (quality) await page.getByTestId('quality').selectOption(quality);
    // Select through the real settings UI, never by pre-seeding localStorage.
    const hasStyle = await style.isVisible();
    check('settings exposes cross and dot', hasStyle && (await style.locator('option').evaluateAll(options => options.map(o => o.value))).includes('cross') &&
      (await style.locator('option[value="dot"]').count()) === 1 && (await style.inputValue()) === 'cross');
    if (hasStyle && await style.locator('option[value="dot"]').count()) {
      await style.selectOption('dot');
      await page.reload();
      await ready();
      check('dot persists after reload', await style.inputValue() === 'dot');
    } else check('dot persists after reload', false);
    result.renderer = await page.evaluate(() => __ember.gpu());
    result.quality = await page.evaluate(() => __ember.snapshot().quality);
    if (quality) assert.equal(result.quality, quality);
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();
    await playing();
    await page.evaluate(() => window.__ember.freeze(true));
    if (!crosshairOnly && !feedbackOnly && map === 'harbor') {
      result.barrel = await jumpQuayBarrel(page, photo);
      check('ground jump lands and stands on the quay barrel', result.barrel.standing);
    }
    await clearLane();
    const initial = await staged('wall');
    check('dot visibly has no arms', initial.cross.visible && initial.cross.arms.length === 0 && initial.cross.dot);
    await photo('hip');
    await page.mouse.down({ button: 'right' });
    const adsFirst = await phase(1);
    const ads = await phase(71);
    const rifleModel = await page.evaluate(() => window.__ember.artEquipment());
    check('rifle hides every HUD reticle part from the first ADS tick', !adsFirst.cross.visible && !adsFirst.cross.arms.length && !adsFirst.cross.dot &&
      ads.fov < 49 && !ads.cross.visible && !ads.scope);
    check('rifle viewmodel remains raised and composited in ADS', rifleModel.composited && rifleModel.selected === 'rifle' && rifleModel.pose.raised);
    await photo('rifle-ads'); // The original 3D optic remains available for visual review.
    await page.mouse.up({ button: 'right' });
    const hipFirst = await phase(1);
    const hip = await phase(71);
    check('rifle restores the reticle on the first release tick, before FOV settles', hipFirst.fov < 64 && sameInk(hipFirst, initial) &&
      hip.fov > 64 && hip.cross.visible);

    const wall = await fire('wall', 100, 0);
    check('covered live target and wall shot give no crosshair feedback', !hitRed(initial) && !hitRed(wall) && !wall.hitActive);
    if (!crosshairOnly) check('wall shot has no kill badge', !wall.badge?.visible);
    const beforeTorso = await staged('body');
    check('acquiring exposed target colors dot without a shot or hit marker', beforeTorso.cross.visible && !beforeTorso.cross.arms.length &&
      red(beforeTorso.cross.dot) && !beforeTorso.hitActive && beforeTorso.ammo === wall.ammo && beforeTorso.actors[0].hp === 100);
    await photo('target-dot');
    const aimLeave = await lookAway();
    check('leaving without firing restores neutral on the first tick', sameInk(aimLeave, initial) && !aimLeave.hitActive);
    await staged('body', false);
    const torso = await fire('body', 63, 0);
    check('dot confirmed hit has distinct red and keeps the existing hit marker', red(torso.cross.dot) && !sameInk(torso, beforeTorso) && torso.hitActive);
    if (!crosshairOnly) check('nonlethal body hit has no kill badge', !torso.badge?.visible);
    await photo('body-hit');
    const confirmLeave = await lookAway();
    check('a real hit briefly holds confirmation color after leaving', sameInk(confirmLeave, torso));
    const faded = await phase(15);
    check('confirmation expires to neutral if no longer aiming at an enemy', sameInk(faded, initial));

    // Exercise cross style in the same match; the damaged bot stays at 63 HP.
    await page.keyboard.press('Escape');
    const paused = () => window.__ember.snapshot().mode === 'pause' && !document.pointerLockElement;
    try { await page.waitForFunction(paused, null, { timeout: 750 }); }
    catch {
      await page.evaluate(() => window.__ember.unlock());
      await page.waitForFunction(paused);
    }
    check('pause does not display the HUD reticle', !((await phase(0)).cross.visible));
    if (hasStyle && await style.locator('option[value="cross"]').count()) await style.selectOption('cross');
    await page.getByTestId('resume').click();
    await playing();
    const cross = await staged('body', false);
    check('cross style visibly has four red arms on target', cross.cross.visible && cross.cross.arms.length === 4 && cross.cross.arms.every(red));
    const next = await fire('body', 26, 0);
    check('cross also shows distinct confirmation red and retains the hit marker', next.cross.arms.length === 4 && next.cross.arms.every(red) &&
      !sameInk(next, cross) && next.hitActive);
    await photo('cross-confirmed');
    const crossFaded = await phase(36);
    check('confirmation resolves to target red while still on the live target', sameInk(crossFaded, cross));
    const away = await lookAway();
    check('cross restores neutral on the first off-target tick', away.cross.visible && away.cross.arms.length === 4 && !hitRed(away));
    await staged('body', false);
    await page.mouse.down({ button: 'right' });
    await phase(72);
    const kill = await fire('body', 0, 1);
    check('rifle ADS hit is confirmed without restoring the HUD reticle', !kill.cross.visible && kill.hitActive && kill.localFeed > 0);
    if (!crosshairOnly) check('ordinary kill animates a visible icon', kinetic(kill.badge) && kill.badge.streak === 1 && !kill.badge.head);
    await photo('kill');
    await page.mouse.up({ button: 'right' });
    const deadTarget = await phase(1);
    check('dead enemy does not color the released hip reticle', deadTarget.cross.visible && !hitRed(deadTarget));

    await selectWeapon('sniper');
    await staged('sniper');
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    const transition = [];
    for (let i = 0; i < 16; i++) transition.push(await phase(1));
    check('scope, HUD reticle and viewmodel agree on each opening tick', transition.some(s => s.scoped) &&
      transition.some(s => !s.scoped) && transition.every(s => s.scope === s.scoped && s.cross.visible !== s.scoped && s.viewmodel !== s.scoped));
    const scope = await phase(56);
    check('sniper scope alone survives RMB release', scope.fov < 19 && scope.scope && !scope.cross.visible);
    await photo('sniper-scope');
    const second = await fire('sniper', 0, 1);
    check('scoped sniper shot auto-unscopes and confirms hit', !second.scope && second.hitActive);
    if (crosshairOnly) {
      check('bolt completes and scope reopens before the switch', (await phase(180)).scope);
      await page.keyboard.press('Digit3');
      const knife = await phase(1);
      check('switching from scope to knife immediately restores a neutral HUD reticle', knife.weapon === 'knife' && !knife.scope &&
        knife.viewmodel && knife.cross.visible && knife.cross.arms.length === 4 && !hitRed(knife));
      return;
    }
    check('second kill has a distinct animated streak visual', kinetic(second.badge) && !second.badge.head &&
      second.badge.streak === 2 && second.badge.visual !== kill.badge?.visual);
    await photo('streak-2');

    await selectWeapon('rifle');
    await staged('head');
    const head = await fire('head', 0, 1);
    check('headshot is labeled alongside the third streak kill', head.hitHead && kinetic(head.badge) && head.badge.head &&
      head.badge.streak === 3);
    await photo('headshot');

    // Reset the streak through real death and respawn, not a fixture clearing the score.
    const duel = map === 'cyber' ? [.9, 22, 17] : [.1, 25.5, 21.5];
    const life = await page.evaluate(([x, z, enemyZ]) => {
      const game = window.__ember;
      if (!game.place(x, z, 0, 0) || !game.target(x, enemyZ)) throw Error('Invalid death fixture');
      const start = game.snapshot();
      game.freeze(false);
      let dead = game.snapshot();
      while (dead.hp > 0 && dead.seq < start.seq + 1800 && dead.mode === 'playing') {
        game.step(48);
        dead = game.snapshot();
      }
      game.freeze(true);
      if (dead.hp !== 0) return { deaths: dead.deaths - start.deaths, dead: false };
      game.step(270);
      const respawn = game.snapshot();
      return { deaths: dead.deaths - start.deaths, dead: true, respawnHP: respawn.hp, kills: respawn.kills };
    }, duel);
    result.life = life;
    assert.deepEqual(life, { deaths: 1, dead: true, respawnHP: 100, kills: 3 }, `${map}: death/respawn witness`);
    await clearLane();
    await staged('head');
    const fresh = await fire('head', 0, 1);
    check('first kill after respawn restarts streak at one', kinetic(fresh.badge) && fresh.badge.streak === 1 && fresh.badge.head);
    check('headshot differs from a body kill at the same streak', kinetic(fresh.badge) && kinetic(kill.badge) &&
      fresh.badge.visual !== kill.badge.visual);
    await photo('headshot-streak-1');

    await page.evaluate(() => window.__ember.expire(.01)); // Set only the clock, then replay from real results UI.
    await phase(2);
    await page.waitForFunction(() => window.__ember.snapshot().mode === 'results' && !document.pointerLockElement);
    await page.getByTestId('replay').click();
    await playing();
    await clearLane();
    const restart = await staged('head');
    const first = await fire('head', 0, 1);
    check('replay starts a new score and streak', restart.kills === 0 && !restart.badge?.visible &&
      first.kills === 1 && kinetic(first.badge) && first.badge.streak === 1);
  } finally { await page.close(); }
}

async function jumpQuayBarrel(page, photo) {
  const { side, surface } = quayBarrelColliders(await page.evaluate(() => window.__ember.layout()));
  const { x, z } = quayBarrelCenter;
  const start = { x, z: side.minZ - BODY_RADIUS - .08, yaw: Math.PI, pitch: -.18 };
  assert.ok(await page.evaluate(({ x, z, yaw, pitch }) => window.__ember.place(x, z, yaw, pitch), start),
    'Harbor barrel start is obstructed');
  const gap = s => Math.hypot(Math.max(surface.minX - s.x, 0, s.x - surface.maxX), Math.max(surface.minZ - s.z, 0, s.z - surface.maxZ));
  const supported = s => s.grounded && Math.abs(s.y - surface.top) <= .002 && gap(s) < BODY_RADIUS;
  const initial = await page.evaluate(() => {
    window.__ember.step(1);
    const { seq, x, y, z, grounded } = window.__ember.snapshot();
    return { seq, x, y, z, grounded };
  });
  const trace = [initial];
  await photo('barrel-start');
  await page.keyboard.down('KeyW');
  try {
    await page.keyboard.press('Space');
    trace.push(...await page.evaluate(stopZ => {
      const game = window.__ember, travel = [];
      for (let i = 0; i < 48; i++) {
        game.step(4);
        const { seq, x, y, z, grounded } = game.snapshot();
        travel.push({ seq, x, y, z, grounded });
        if (z >= stopZ) break;
      }
      return travel;
    }, z - .15));
  } finally { await page.keyboard.up('KeyW'); }
  const settled = await page.evaluate(() => {
    window.__ember.step(90);
    const { seq, x, y, z, grounded } = window.__ember.snapshot();
    return { seq, x, y, z, grounded };
  });
  await photo('barrel-settled');
  const peak = Math.max(...trace.map(s => s.y));
  assert.ok(peak > .3, 'Harbor barrel: Space did not produce an actual jump');
  return { side, surface, start, peak, settled, trace, standing: supported(settled) };
}

// Serialized into the browser. Observe rendered DOM/color and actual keyframes, not a success flag.
async function readHUD(ticks) {
  if (ticks === null) await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  else window.__ember.step(ticks);
  const dom = selector => document.querySelector(selector);
  const ink = n => {
    const rgba = getComputedStyle(n).backgroundColor.match(/\d+(?:\.\d+)?/g)?.map(Number);
    return rgba?.length >= 3 && rgba[3] !== 0 ? rgba.slice(0, 3) : null;
  };
  const visible = n => n?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !n.closest('[hidden]');
  const cross = dom('.eq-cross'), hit = dom('.eq-hit'), badge = dom('[data-testid="kill-badge"]');
  const arms = [...cross.querySelectorAll('i')].filter(n => visible(n) && n.offsetWidth && n.offsetHeight);
  const dot = cross.querySelector('b');
  const glyph = badge?.querySelector('svg, img, [data-eq="badge-glyph"]');
  const motion = (badge?.getAnimations({ subtree: true }) ?? []).flatMap(({ effect }) => {
    const props = ['transform', 'opacity', 'scale', 'translate', 'rotate'];
    const keyframes = effect?.getKeyframes() ?? [];
    const changing = props.filter(p => new Set(keyframes.filter(f => p in f).map(f => f[p])).size > 1);
    return changing.length ? [{ duration: effect.getTiming().duration, frames: keyframes.map(f =>
      [f.computedOffset, ...changing.map(p => [p, f[p]])]) }] : [];
  });
  const glyphLooks = glyph && [glyph, ...glyph.querySelectorAll('path, circle, line, rect, polygon, polyline, ellipse')].map(n => {
    const css = getComputedStyle(n);
    return [n.localName, css.fill, css.stroke, css.backgroundColor, css.backgroundImage,
      ...['d', 'src', 'viewBox', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'x', 'y', 'x1', 'x2', 'y1', 'y2'].map(a => n.getAttribute(a))];
  });
  const { seq, fov, weapon, ammo, kills, actors, scoped } = window.__ember.snapshot();
  return { seq, fov, weapon, ammo, kills, scoped, viewmodel: window.__ember.artEquipment().composited, actors: actors.map(({ hp, alive }) => ({ hp, alive })),
    score: Number(dom('[data-eq="kills"]').textContent),
    scope: Boolean(visible(dom('.eq-scope'))), cross: { visible: Boolean(visible(cross)), arms: arms.map(ink),
      dot: visible(dot) && dot.offsetWidth && dot.offsetHeight ? ink(dot) : null },
    hitActive: visible(hit) && Number(getComputedStyle(hit).opacity) > .25,
    splitTips: [...hit.children].every(arm => getComputedStyle(arm, '::after').content !== 'none'),
    pulseMs: hit.getAnimations()[0]?.effect.getTiming().duration ?? 0,
    hitHead: hit.classList.contains('is-head'), localFeed: document.querySelectorAll('.eq-feed-row.is-local').length,
    badge: badge ? { visible: Boolean(visible(badge)), glyph: Boolean(visible(glyph)), streak: Number(badge.dataset.streak),
      head: badge.dataset.headshot === 'true',
      visual: JSON.stringify([glyphLooks, getComputedStyle(badge).backgroundColor, motion]), animated: motion.length > 0,
    } : null,
  };
}
