// CI/VM only: npm run build, then EMBER_ISOLATED_BROWSER=1 node scripts/verify-lan.mjs --out <new directory>.
// Use BROWSER_PATH if Chromium is not installed at Playwright's default location.
import { chromium } from './isolated-browser.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, platform, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gateArgs, latencySummary, entered } from './isolated-gates.mjs';
import { lanCases } from './isolated-sites.mjs';
import { startLanServer } from '../server/index.mjs';

const { values: { out }, maps } = gateArgs({ options: { out: { type: 'string' } } });
assert.ok(out, 'Usage: node scripts/verify-lan.mjs --out <new evidence directory>');
const output = resolve(out);
const staticRoot = fileURLToPath(new URL('../dist/', import.meta.url));
const viewport = { width: 960, height: 540 };
const executablePath = process.env.BROWSER_PATH ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const cases = await lanCases(maps);
const started = performance.now();
const now = () => performance.now() - started;
const report = {
  scope: 'isolated browser production build via loopback; not a cross-device deployment test',
  manualReview: 'Check the 3D captures for remote motion/turn and the received shot effects; wire frames alone do not prove 3D visibility.',
  outsideThisRun: ['cross-device LAN/Wi-Fi', 'full offline single-player regression'],
  environment: { platform: platform(), release: release(), arch: arch(), node: process.version,
    viewport, browser: [], network: '127.0.0.1, no shaping by this script',
    clock: 'single Node process performance.now(), including Playwright observation overhead' },
  scenarios: {}, latency: { samples: [], thresholdMs: 150 },
};
const browsers = [];
let server, interrupted;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  interrupted = signal;
  void Promise.allSettled([server?.close(), ...browsers.map(browser => browser.close())]);
});

const json = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');
const timeout = 12_000;
const angular = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const panel = peer => peer.page.locator('.eq-ui[data-screen]');
const player = (state, peer) => state.players.find(p => p.id === peer.id);
const test = (peer, id) => peer.page.getByTestId(id);

async function until(probe, description, limit = timeout) {
  for (const end = performance.now() + limit; performance.now() < end;) {
    assert.ok(!interrupted, `Interrupted: ${interrupted}`);
    const result = await probe();
    if (result) return result;
    await delay(12);
  }
  throw new Error(`Timed out: ${description}`);
}

function observePage(peer) {
  peer.page.on('pageerror', error => peer.errors.push(error.message));
  peer.page.on('websocket', socket => {
    if (new URL(socket.url()).pathname !== '/ws') return;
    socket.on('framereceived', ({ payload }) => {
      let message;
      try { message = JSON.parse(String(payload)); } catch { return; }
      if (message?.type === 'room' || message?.type === 'state') {
        const frame = { atMs: now(), message };
        peer.frames.push(frame);
        if (message.type === 'room') peer.room = message;
        else peer.state = message;
      } else if (message?.type === 'error') {
        peer.errors.push(`server: ${message.message}`);
      }
    });
  });
  return peer.page.addInitScript(() => {
    // Passive witnesses only; never synthesize events or mutate game state.
    const events = window.__lanWitness = [];
    for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'pointerlockchange', 'blur']) {
      window.addEventListener(type, e => {
        const locked = document.pointerLockElement?.classList.contains('game-canvas') ?? false;
        if (type === 'mousemove' && (!locked || !(e.movementX || e.movementY))) return;
        events.push({ type, trusted: e.isTrusted, locked, browserAtMs: performance.now(), code: e.code,
          button: e.button, dx: e.movementX, dy: e.movementY });
      }, { capture: true, passive: true });
    }
    window.__lanRadarMarker = () => {
      const radar = document.querySelector('.eq-radar-canvas');
      if (!radar?.checkVisibility({ visibilityProperty: true })) return null;
      // Match enemyInk in src/ui.js. Reading the world-colored background would
      // measure the wrong pixels and could produce a spurious latency result.
      const [r, g, b] = {
        cyber:[255,106,183], harbor:[255,145,107], ridge:[255,148,78],
        ruins:[255,137,108], garden:[253,136,139],
      }[radar.closest('.eq-ui').dataset.district];
      const { width, height } = radar;
      const { data } = radar.getContext('2d').getImageData(0, 0, width, height);
      let cx = 0, cy = 0, weight = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - r) > 3 || Math.abs(data[i+1] - g) > 3 || Math.abs(data[i+2] - b) > 3) continue;
        const alpha = data[i+3] / 255;
        cx += ((i / 4) % width) * alpha;
        cy += Math.floor(i / 4 / width) * alpha;
        weight += alpha;
      }
      return weight ? { x: cx / weight, y: cy / weight } : null;
    };
  });
}

async function screenshotChroma(page, png) {
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let maxChroma = 0, brightness = 0, count = 0;
    for (let i = 0; i < data.length; i += 4 * 7) {
      const r = data[i], g = data[i+1], b = data[i+2];
      maxChroma = Math.max(maxChroma, Math.max(r, g, b) - Math.min(r, g, b));
      brightness += (r + g + b) / 3;
      count++;
    }
    return { maxChroma, meanBrightness: brightness / count, samples: count };
  }, png.toString('base64'));
}

async function scenario(config) {
  const { label, map, spawns, winner, returnToLobby, lateJoin } = config;
  const dir = join(output, label);
  await mkdir(dir);
  const trace = report.scenarios[label] = { map, firstSpawns: spawns, actions: [], observations: [] };
  const peers = [];
  const note = (name, evidence) => trace.observations.push({ atMs: now(), name, evidence });
  const action = async (peer, name, run, details = {}) => {
    assert.ok(!interrupted, `Interrupted: ${interrupted}`);
    trace.actions.push({ atMs: now(), player: peer.label, name, ...details });
    return run();
  };
  const click = (peer, id) => action(peer, `click ${id}`, () => test(peer, id).click());
  const key = (peer, code, fn = 'press') => action(peer, `key ${fn}`, () => peer.page.keyboard[fn](code), { code });
  const mouse = (peer, fn, button = 'left') => action(peer, `mouse ${fn}`, () => peer.page.mouse[fn]({ button }), { button });
  const photo = (peer, name, options = {}) => peer.page.screenshot({ path: join(dir, `${peer.label}-${name}.png`), ...options });
  const waitTick = (peer, tick) => until(() => peer.state?.tick >= tick && peer.state, `${peer.label} tick ≥ ${tick}`);
  const waitText = (peer, id, value) => until(async () => (await test(peer, id).textContent())?.trim() === String(value), `${peer.label} ${id}=${value}`);
  const timeShown = async peer => {
    const text = await test(peer, 'timer').innerText();
    assert.match(text, /^\d{2}:\d{2}$/);
    const [minutes, seconds] = text.split(':').map(Number);
    return minutes * 60 + seconds;
  };
  const waitScreen = (peer, value) => peer.page.locator(`.eq-ui[data-screen="${value}"]`).waitFor();
  const waitLock = (peer, yes) => peer.page.waitForFunction(locked => Boolean(document.pointerLockElement?.matches('.game-canvas')) === locked, yes);

  async function lock(peer, id) {
    await test(peer, id).waitFor();
    const box = await test(peer, id).boundingBox();
    assert.ok(box, `${peer.label} ${id} is not clickable`);
    peer.pointer = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    await action(peer, `click ${id}`, () => peer.page.mouse.click(peer.pointer.x, peer.pointer.y), peer.pointer);
    await waitLock(peer, true);
    await waitScreen(peer, 'playing');
    if (id === 'start') await until(() => {
      const self = peer.state && player(peer.state, peer);
      return self && !self.staged;
    }, peer.label + ' activated by the server');
  }

  async function aim(peer, yaw, pitch) {
    const self = player(peer.state, peer);
    const dx = Math.round(-angular(yaw, self.yaw) / .00176);
    const dy = Math.round(-(pitch - self.pitch) / .00176);
    if (!(dx || dy)) return;
    peer.pointer = { x: peer.pointer.x + dx, y: peer.pointer.y + dy };
    await action(peer, 'move mouse under pointer lock', () => peer.page.mouse.move(peer.pointer.x, peer.pointer.y), { dx, dy });
    await until(() => {
      const moved = player(peer.state, peer);
      return Math.abs(angular(moved.yaw, yaw)) < .008 && Math.abs(moved.pitch - pitch) < .008;
    }, `${peer.label} trusted mouse look reached desired orientation`);
  }

  async function sharedFrame(state) {
    const copies = await Promise.all(peers.map(peer => until(() => peer.frames.find(({ message }) =>
      message.type === 'state' && message.matchId === state.matchId && message.tick === state.tick), `${peer.label} shared tick ${state.tick}`)));
    assert.deepEqual(copies[0].message, copies[1].message, `two browsers received different tick ${state.tick}`);
    return copies;
  }

  async function moveForEvidence(actor, viewer, anchor, count) {
    for (let i = 0; i < count; i++) {
      const before = viewer.state;
      const self = player(before, actor);
      const outward = Math.sign(self.z - player(before, viewer).z);
      const direction = (self.z - anchor) * outward > .32 ? -outward : outward;
      const keyCode = direction * Math.cos(self.yaw) < 0 ? 'KeyW' : 'KeyS';
      const baseline = await until(() => viewer.page.evaluate(() => window.__lanRadarMarker()), `${viewer.label} rendered remote marker`);
      const atInput = now();
      await key(actor, keyCode, 'down');
      let moved, measurements;
      try {
        const wire = until(() => viewer.frames.find(({ message, atMs }) => message.type === 'state' &&
          atMs >= atInput && message.tick > before.tick && (player(message, actor).z - self.z) * direction > .015), `peer receives ${actor.label} motion`);
        const radar = viewer.page.waitForFunction(({ baseline, direction }) => {
          const mark = window.__lanRadarMarker();
          return mark && (mark.y - baseline.y) * direction > .06 ? mark : null;
        }, { baseline, direction }, { polling: 'raf', timeout: 3000 }).then(async handle => {
          const atMs = now();
          try { return { atMs, marker: await handle.jsonValue() }; } finally { await handle.dispose(); }
        });
        measurements = Promise.allSettled([wire, radar]);
        moved = await until(() => (player(viewer.state, actor).z - self.z) * direction > .36 && viewer.state, `movement pulse ${actor.label}`);
      } finally {
        await key(actor, keyCode, 'up');
      }
      const [received, painted] = (await measurements).map(result => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
      });
      if (count > 1) report.latency.samples.push({ scenario: label, actor: actor.label, viewer: viewer.label,
        inputAtMs: atInput, networkMs: received.atMs - atInput, visibleRadarMs: painted.atMs - atInput,
        tick: received.message.tick, baseline, marker: painted.marker });
      const settled = await waitTick(viewer, moved.tick + 14);
      if (!i) {
        note(`remote movement ${actor.label}`, { tick: moved.tick, from: self.z, to: player(moved, actor).z });
        await photo(viewer, `remote-${actor.label}-moved`);
      }
      assert.ok(Math.abs(player(settled, actor).z - anchor) < 2, `${actor.label} left the clear lane`);
    }
  }

  async function shot(shooter, target) {
    const before = shooter.state;
    await mouse(shooter, 'down');
    await mouse(shooter, 'up');
    const state = await until(() => shooter.frames.find(({ message }) => message.type === 'state' &&
      message.tick > before.tick && message.events.some(e => e.type === 'shot' && e.shooter === shooter.id))?.message,
    `${shooter.label} fires by left click`);
    const eventIndex = state.events.findIndex(e => e.type === 'shot' && e.shooter === shooter.id);
    const event = state.events[eventIndex];
    assert.equal(event.weapon, 'rifle');
    assert.equal(player(state, shooter).ammo, player(before, shooter).ammo - 1);
    const frames = await sharedFrame(state);
    note('shot', { tick: state.tick, eventIndex, event, receivedAtMs: frames.map(frame => frame.atMs), hp: player(state, target).hp });
    return { state, event };
  }

  async function recordFire(viewer, shoot) {
    const cdp = await viewer.page.context().newCDPSession(viewer.page);
    const frames = [];
    cdp.on('Page.screencastFrame', frame => {
      void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
      if (frames.length < 90) frames.push({ atMs: now(), data: frame.data });
    });
    try {
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 83, maxWidth: viewport.width, maxHeight: viewport.height });
      await until(() => frames.length, `${viewer.label} visible game frames`);
      const atInput = now();
      const result = await shoot();
      await until(() => frames.some(frame => frame.atMs > atInput), `${viewer.label} screencast kept recording during incoming fire`);
      await delay(180);
      return result;
    } finally {
      try { await cdp.send('Page.stopScreencast'); } finally { await cdp.detach(); }
      for (const [i, frame] of frames.entries()) {
        const name = `${viewer.label}-incoming-${String(i).padStart(2, '0')}.jpg`;
        await writeFile(join(dir, name), Buffer.from(frame.data, 'base64'));
        note('incoming shot screencast frame', { player: viewer.label, name, atMs: frame.atMs });
      }
    }
  }

  async function inputRelease(actor, viewer, kind, moveKey) {
    const before = viewer.state;
    await key(actor, moveKey, 'down');
    await mouse(actor, 'down');
    let otherTab, losingFocus;
    try {
      await until(() => distance(player(before, actor), player(viewer.state, actor)) > .09 &&
        player(viewer.state, actor).ammo < player(before, actor).ammo, `${kind}: movement and fire held before UI transition`);
      if (kind === 'blur') {
        losingFocus = await actor.page.evaluate(() => window.__lanWitness.length);
        otherTab = await actor.page.context().newPage();
        await action(actor, 'switch to independent blank tab in same browser', () => otherTab.bringToFront());
        await until(() => actor.page.evaluate(from => window.__lanWitness.slice(from).some(e => e.type === 'blur' && e.trusted), losingFocus), 'trusted focus loss');
      } else {
        await key(actor, kind === 'pause' ? 'Escape' : 'KeyB');
        await waitScreen(actor, kind);
        await waitLock(actor, false);
      }
      const rested = await waitTick(viewer, viewer.state.tick + 18);
      const displayed = await timeShown(viewer);
      const still = await waitTick(viewer, rested.tick + 35);
      assert.ok(distance(player(rested, actor), player(still, actor)) < .015, `${kind}: movement got stuck`);
      assert.equal(player(still, actor).ammo, player(rested, actor).ammo, `${kind}: firing got stuck`);
      assert.ok(rested.time - still.time > 1, `${kind}: peer clock stalled`);
      await until(async () => await timeShown(viewer) < displayed, `${kind}: peer HUD clock kept running`);
      await waitScreen(viewer, 'playing');
      await waitLock(viewer, true);
      note(`input released by ${kind}`, { firstTick: rested.tick, lastTick: still.tick, clock: [rested.time, still.time] });
      await photo(actor, `input-${kind}`);
    } finally {
      if (otherTab) {
        await otherTab.close();
        await action(actor, 'return focus to game', () => actor.page.bringToFront());
      }
      await key(actor, moveKey, 'up');
      await mouse(actor, 'up');
    }
    if (kind === 'backpack') {
      await click(actor, 'backpack-close');
      await waitLock(actor, true);
      await waitScreen(actor, 'playing');
    } else if (await panel(actor).getAttribute('data-screen') === 'pause') await lock(actor, 'resume');
    await waitLock(actor, true);
  }

  try {
    server = await startLanServer({ host: '127.0.0.1', port: 0, staticRoot, botCount: lateJoin ? 6 : 0,
      matchOptions: selected => ({ seconds: returnToLobby ? 30 : 240, ...(spawns && selected === map ? { initialSpawns: spawns } : {}) }) });
    const firstMap = maps.length===1 ? map : maps[0];
    trace.url = new URL('/?lan=1&map='+firstMap, server.url).href;
    for (const [i, browser] of browsers.entries()) {
      const side = i === 0 ? 'A' : 'B';
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      const peer = { label: side, name: lateJoin ? '联机玩家' : `LAN-${side}`, context, errors: [], frames: [] };
      peers.push(peer);
      peer.page = await context.newPage();
      peer.page.setDefaultTimeout(timeout);
      await observePage(peer);
      const response = await action(peer, 'open production LAN menu', () => peer.page.goto(trace.url));
      assert.ok(response?.ok(), `production page HTTP status: ${response?.status()}`);
      const roomId = lateJoin ? '2' : '1';
      const card = test(peer, `lan-room-${roomId}`);
      if (lateJoin && i === 1) {
        await card.locator('[data-room="phase"]').getByText('正在进行', { exact: true }).waitFor();
        for (const field of ['房主：联机玩家', '地图：余烬港', '真人：1/4', 'BOT：6']) {
          await card.getByText(field, { exact: true }).waitFor();
        }
        assert.match(await card.locator('[data-room="time"]').innerText(), /剩余时间：\d+:\d{2}/);
        await photo(peer, 'active-discovery');
      }
      await click(peer, `lan-room-${roomId}`);
      if (lateJoin && i === 0) await click(peer, `lan-map-${map}`);
      await action(peer, 'enter nickname', () => test(peer, 'lan-name').fill(peer.name), { name: peer.name });
      await click(peer, 'lan-join');
      if (lateJoin && i === 1) peer.name += '#2';
      await until(() => peer.room?.players.some(p => p.name === peer.name && p.connected), `${side} joined via lobby`);
      peer.id = peer.room.players.find(p => p.name === peer.name).id;
      if (lateJoin && i === 0) {
        await click(peer, 'lan-start');
        await waitTick(peer, 1);
        await peer.page.getByText(/已同步进行中的对局/).waitFor({ timeout: 60_000 });
        await action(peer, 'select fast graphics via settings', () => test(peer, 'quality').selectOption('fast'));
        await lock(peer, 'start');
        await photo(peer, 'solo-with-bots');
      }
    }
    const [a, b] = peers;
    if (lateJoin) {
      const opening = a.frames.find(({ message }) => message.type === 'state').message;
      const scene = await until(() => b.frames.find(({ message }) => message.type === 'state' && player(message, b))?.message,
        'friend entered the running round');
      assert.equal(opening.roomId, '2');
      assert.equal(scene.matchId, opening.matchId);
      assert.ok(scene.tick > opening.tick && scene.time < opening.time);
      const botIds = state => state.players.filter(p => p.kind === 'bot').map(p => p.id);
      assert.equal(botIds(opening).length, 6);
      assert.deepEqual(botIds(scene), botIds(opening));
      const arrival = player(scene, b);
      assert.equal(arrival.staged, true, 'late entrant stays staged until Start');
      assert.deepEqual([arrival.name, arrival.hp, arrival.weapon, arrival.kills, arrival.deaths], [b.name, 100, 'rifle', 0, 0]);
      assert.notEqual(arrival.appearance, player(scene, a).appearance);
      await b.page.getByText(/已同步进行中的对局/).waitFor({ timeout: 60_000 });
      await waitLock(b, false);
      await action(b, 'select fast graphics via settings', () => test(b, 'quality').selectOption('fast'));
      await lock(b, 'start');
      await key(b, 'Tab', 'down');
      try {
        const board = b.page.locator('.eq-board');
        await board.waitFor();
        const rows = await board.locator('tbody tr').evaluateAll(elements => elements.map(row => [...row.cells].map(td => td.textContent)));
        assert.equal(rows.length, 8);
        assert.ok(rows.some(([, name, role]) => name === a.name && role === '房主'));
        assert.ok(rows.some(([, name, role]) => name === b.name && role === '玩家'));
        assert.equal(rows.filter(([, , role]) => role === 'BOT').length, 6);
        await photo(b, 'drop-in-scoreboard');
      } finally { await key(b, 'Tab', 'up'); }
      note('late entrant retained match and all Bot IDs', { tick: scene.tick, matchId: scene.matchId, bots: botIds(scene), arrival });
      for (const peer of peers) assert.deepEqual(peer.errors, [], `${label} ${peer.label} browser/protocol errors`);
      trace.result = 'passed';
      console.log(`PASS ${label} (loopback)`);
      return;
    }
    const roomA = await until(() => peers.every(peer => peer.room?.players.length===2&&peer.room.players.every(p=>p.ready))&&a.room,
      'both joined and confirmed the same layout');
    assert.deepEqual(roomA, b.room);
    assert.equal(roomA.hostId, a.id);
    for (const peer of peers) {
      for (const member of peers) await test(peer, 'lan-player-list').getByText(member.name, { exact: true }).waitFor();
    }
    assert.ok(await test(b, 'lan-start').isDisabled() && await test(b, `lan-map-${map}`).isDisabled());
    if (roomA.map === map && maps.length>1) {
      const other = maps.find(id=>id!==map);
      await click(a, `lan-map-${other}`);
      await until(() => peers.every(peer => peer.room?.map === other), `both received ${other}`);
    }
    await click(a, `lan-map-${map}`);
    await until(() => peers.every(peer => peer.room?.map === map), `both received ${map}`);
    for (const peer of peers) {
      await until(async () => await test(peer, `lan-map-${map}`).getAttribute('aria-pressed') === 'true', `${peer.label} selected map UI`);
      await photo(peer, 'lobby');
    }
    await until(() => peers.every(peer => peer.room.map===map && peer.room.players.every(p=>p.ready)),
      'both confirmed the selected map layout');
    await click(a, 'lan-start');
    const opening = await until(() => a.frames.find(({ message }) => message.type === 'state')?.message, 'initial shared state');
    const room = await until(() => peers.every(peer => peer.room?.phase === 'playing' && peer.room.matchId === opening.matchId) && a.room, 'same live round');
    assert.deepEqual(room, b.room);
    assert.equal(room.map, map);
    assert.ok(room.layoutVersion && opening.matchId);
    await sharedFrame(opening);
    trace.round = { matchId: room.matchId, layoutVersion: room.layoutVersion, players: room.players };
    for (const [i, peer] of peers.entries()) {
      const self = player(opening, peer), expected = spawns[i];
      assert.equal(self.staged, true, 'opening frame must precede activation');
      assert.ok(distance(self, expected) < .0001 && Math.abs(angular(self.yaw, expected.yaw)) < .0001 && self.pitch === expected.pitch);
    }
    // The start control already exists while the scene is loading; wait for the playable production menu.
    await Promise.all(peers.map(async peer => {
      await peer.page.getByText(/已同步进行中的对局/).waitFor({ timeout: 60_000 });
      assert.equal(await panel(peer).getAttribute('data-district'), map);
      await action(peer, 'select fast graphics via settings', () => test(peer, 'quality').selectOption('fast'));
      await lock(peer, 'start');
      await waitText(peer, 'hp', 100);
      await waitText(peer, 'ammo', 30);
      await test(peer, 'timer').waitFor();
      await photo(peer, 'entered');
    }));
    await until(() => peers.every(peer => peers.every(other => entered(player(peer.state,other)))),
      'both peers see active players after initial protection');
    const clocks = await Promise.all(peers.map(timeShown));
    assert.ok(clocks.every(value => value > 0) && Math.abs(clocks[0] - clocks[1]) <= 1, `round clocks differ: ${clocks}`);
    note('both entered live round', { clocks });

    if (returnToLobby) {
      const lobbyButton = peer=>peer.page.locator('[data-eq-panel="results"] [data-eq-action="lobby"]');
      await key(b,'Escape');await waitScreen(b,'pause');
      await Promise.all(peers.map(peer=>lobbyButton(peer).waitFor({timeout:45_000})));
      await Promise.all(peers.map(peer=>photo(peer,'results')));
      for(const peer of peers)assert.ok(peer.frames.some(({message})=>message.matchId===opening.matchId&&message.over));
      await action(a,'host opens waiting room',()=>lobbyButton(a).click());
      await test(a,'lan-start').waitFor();
      await waitScreen(b,'results');
      await b.page.getByText(/房主已回到等待区/).waitFor();
      assert.ok(await test(a,'lan-start').isDisabled(),'host must wait for the guest to return from results');
      await action(b,'guest returns after seeing results',()=>lobbyButton(b).click());
      await until(()=>peers.every(peer=>peer.room?.phase==='lobby'&&peer.room.hostId===a.id&&
        [a.id,b.id].every(id=>peer.room.players.some(p=>p.id===id&&p.connected&&p.ready))), 'same identities and host after reloading');
      await click(a,'lan-map-harbor');
      await until(()=>peers.every(peer=>peer.room?.map==='harbor'&&peer.room.players.every(p=>p.ready)),'both confirmed the next map');
      await click(a,'lan-start');
      await until(()=>peers.every(peer=>peer.room?.phase==='playing'&&peer.room.matchId!==opening.matchId&&peer.room.map==='harbor'), 'second shared round');
      for(const peer of peers){
        await peer.page.getByText(/已同步进行中的对局/).waitFor({timeout:60_000});
        assert.equal(await panel(peer).getAttribute('data-district'),'harbor');
      }
      note('settlement, stable host, guest return and second map', { previous:opening.matchId,next:a.room.matchId,host:a.room.hostId });
    } else if (config.wall) {
      for (const [shooter, target] of [[a, b], [b, a]]) {
        const { event, state } = await shot(shooter, target);
        assert.ok(event.wall && !event.hit, 'aimed shot must stop on solid cover');
        const [x, y, z] = event.to;
        const victim = player(state, target);
        assert.ok(Math.abs(x - victim.x) < .1 && y > 1 && y < 1.6 && Math.abs(z - event.from[2]) < Math.abs(victim.z - event.from[2]));
        await waitText(target, 'hp', 100);
        await photo(shooter, 'wall');
      }
      await key(b, 'Escape');
      await waitScreen(b, 'pause');
      b.native = await b.page.evaluate(() => window.__lanWitness);
      await action(b, 'return to LAN menu and leave active round', () => b.page.locator('[data-eq-panel="pause"] [data-eq-action="lobby"]').click());
      await test(b, 'lan-back').waitFor();
      const afterLeave = await until(() => a.state?.players.length === 1 && a.state, 'remaining player gets updated roster');
      assert.equal(afterLeave.matchId, opening.matchId);
      assert.equal(player(afterLeave, a).id, a.id);
      const later = await waitTick(a, afterLeave.tick + 32);
      assert.ok(later.time < afterLeave.time);
      await waitScreen(a, 'playing');
      // Keep this verifier focused on C; this confirms the leave link goes to the ordinary offline entry.
      await click(b, 'lan-back');
      await b.page.waitForURL(url => url.origin === new URL(trace.url).origin && !url.searchParams.has('lan'));
      note('guest left; host remained in the same round', { tick: later.tick, remaining: later.players.map(p => p.id) });
    } else {
      for (const [i, actor] of peers.entries()) {
        const viewer = peers[1-i];
        await moveForEvidence(actor, viewer, spawns[i].z, config.pulses);
        const self = player(actor.state, actor);
        await aim(actor, self.yaw + (actor.pointer.x < viewport.width / 2 ? -.48 : .48), self.pitch);
        const turned = actor.state;
        await sharedFrame(turned);
        await waitTick(viewer, turned.tick + 4);
        note(`remote turn ${actor.label}`, { tick: turned.tick, from: self.yaw, to: player(turned, actor).yaw });
        await photo(viewer, `remote-${actor.label}-turned`);
        await aim(actor, self.yaw, self.pitch);
      }
      for (const [shooter, target] of [[a, b], [b, a]]) {
        const self = player(shooter.state, shooter), other = player(shooter.state, target);
        await aim(shooter, Math.atan2(self.x - other.x, self.z - other.z), Math.atan2(other.y + 1.21 - self.y - 1.626, distance(self, other)));
        const { event, state } = await recordFire(target, () => shot(shooter, target));
        assert.equal(event.hit, target.id);
        assert.equal(event.head, false);
        assert.equal(player(state, target).hp, 63);
        await waitText(shooter, 'ammo', 29);
        await waitText(target, 'hp', 63);
        await photo(target, 'injured');
      }
      const killer = peers[winner], victim = peers[1-winner];
      const second = await shot(killer, victim);
      assert.equal(second.event.hit, victim.id);
      assert.equal(player(second.state, victim).hp, 26);
      await waitText(victim, 'hp', 26);
      await waitTick(killer, second.state.tick + 4);
      const death = await shot(killer, victim);
      assert.equal(death.event.hit, victim.id);
      assert.deepEqual(death.state.events.filter(e => e.type === 'kill').map(e => [e.killer, e.victim]), [[killer.id, victim.id]]);
      assert.equal(player(death.state, killer).kills, 1);
      assert.equal(player(death.state, victim).deaths, 1);
      assert.equal(player(death.state, victim).alive, false);
      await victim.page.waitForFunction(() => {
        const countdown = document.querySelector('.eq-respawn');
        return countdown && !countdown.hidden && getComputedStyle(document.querySelector('#app')).filter === 'grayscale(1)' &&
          document.querySelector('[data-testid="hp"]')?.textContent === '0';
      }, undefined, { timeout: 2000 });
      const deadPicture = await photo(victim, 'death-grayscale', { timeout: 1800 });
      const pixels = await screenshotChroma(victim.page, deadPicture);
      assert.ok(pixels.maxChroma <= 1 && pixels.meanBrightness > 5, `death screenshot not gray: ${JSON.stringify(pixels)}`);
      note('victim grayscale screenshot', { player: victim.label, tick: death.state.tick, ...pixels });
      for (const peer of peers) {
        const row = peer.page.locator('.eq-feed .eq-feed-row').filter({ hasText: killer.name }).filter({ hasText: victim.name });
        await row.waitFor();
      }
      await photo(killer, 'kill-feed');
      const respawn = await until(() => victim.frames.find(({ message }) => message.type === 'state' && message.tick > death.state.tick &&
        message.events.some(e => e.type === 'spawn' && e.id === victim.id))?.message, 'real server respawn');
      await sharedFrame(respawn);
      assert.deepEqual([player(respawn, victim).hp, player(respawn, victim).ammo, player(respawn, victim).alive], [100, 30, true]);
      await waitText(victim, 'hp', 100);
      await waitText(victim, 'ammo', 30);
      await victim.page.locator('.eq-respawn').waitFor({ state: 'hidden' });
      assert.equal(await victim.page.locator('#app').evaluate(el => getComputedStyle(el).filter), 'none');
      await waitLock(victim, true);
      await photo(victim, 'respawned');
      let moveKey;
      for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
        const preMove = player(killer.state, victim);
        await key(victim, code, 'down');
        try {
          const state = await waitTick(killer, killer.state.tick + 8);
          if (distance(player(state, victim), preMove) > .16) { moveKey = code; break; }
        } finally { await key(victim, code, 'up'); }
      }
      assert.ok(moveKey, 'peer sees victim move after respawn');
      for (const peer of peers) {
        await key(peer, 'Tab', 'down');
        try {
          const board = peer.page.locator('.eq-board');
          await board.waitFor();
          const rows = await board.locator('tbody tr').evaluateAll(elements => elements.map(row => [...row.cells].map(td => td.textContent)));
          assert.deepEqual(rows, [
            ['01', killer.name, killer.id === a.id ? '房主' : '玩家', '1', '0'],
            ['02', victim.name, victim.id === a.id ? '房主' : '玩家', '0', '1'],
          ]);
          await photo(peer, 'scoreboard');
        } finally { await key(peer, 'Tab', 'up'); }
      }
      if (map === 'harbor') {
        // Look down to keep the held-fire checks independent from combat scores.
        const self = player(victim.state, victim);
        await aim(victim, self.yaw, -.15);
        for (const kind of ['backpack', 'pause', 'blur']) await inputRelease(victim, killer, kind, moveKey);
      }
      for (const peer of peers) {
        const native = await peer.page.evaluate(() => window.__lanWitness);
        assert.ok(native.some(e => e.trusted && e.locked && e.type === 'mousedown' && e.button === 0));
        assert.ok(native.some(e => e.trusted && e.locked && e.type === 'mousemove'));
        assert.ok(native.some(e => e.trusted && e.locked && e.type === 'keydown' && ['KeyW', 'KeyS'].includes(e.code)));
      }
      await server.close();
      for (const peer of peers) {
        await waitScreen(peer, 'error');
        await peer.page.getByText(/与房主的连接已断开/).waitFor();
        await waitLock(peer, false);
        await photo(peer, 'server-stopped');
      }
    }
    for (const peer of peers) assert.deepEqual(peer.errors, [], `${label} ${peer.label} browser/protocol errors`);
    trace.result = 'passed';
    console.log(`PASS ${label} (loopback)`);
  } catch (error) {
    trace.result = 'failed';
    trace.error = String(error.stack ?? error);
    await Promise.allSettled(peers.filter(p => p.page && !p.page.isClosed()).map(p => photo(p, 'failed', { timeout: 1500 })));
    throw error;
  } finally {
    const saved = await Promise.allSettled(peers.map(async peer => {
      const native = peer.native ?? await peer.page?.evaluate(() => window.__lanWitness).catch(() => null);
      await json(join(dir, `${peer.label}-observed.json`), { player: peer.id, errors: peer.errors, frames: peer.frames, native });
    }));
    const closed = await Promise.allSettled([...peers.map(peer => peer.context.close()), server?.close()]);
    server = undefined;
    for (const result of [...saved, ...closed]) if (result.status === 'rejected') {
      (trace.cleanupErrors ??= []).push(String(result.reason));
      process.exitCode = 1;
    }
  }
}

await mkdir(dirname(output), { recursive: true });
await mkdir(output); // Existing evidence is never overwritten.
try {
  const entry = await readFile(join(staticRoot, 'index.html'));
  report.build = { staticRoot, entrySha256: createHash('sha256').update(entry).digest('hex') };
  for (let i = 0; i < 2; i++) {
    const browser = await chromium.launch({ executablePath, headless: true, handleSIGINT: false, handleSIGTERM: false,
      args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
    browsers.push(browser);
    report.environment.browser.push(browser.version());
  }
  const failures = [];
  for (const config of cases) {
    if (interrupted) break;
    try { await scenario(config); }
    catch (error) { failures.push(config.label); console.error(`FAIL ${config.label}: ${error.message}`); }
  }
  const latency = report.latency;
  Object.assign(latency, latencySummary(latency.samples, latency.thresholdMs));
  latency.byMap = {};
  for (const config of cases.filter(c=>c.pulses)) {
    const samples = latency.samples.filter(s=>s.scenario===config.label);
    const result = latency.byMap[config.map] = latencySummary(samples,latency.thresholdMs);
    console.log(config.map, 'Loopback P95', result);
  }
  assert.ok(!interrupted, `Interrupted: ${interrupted}`);
  assert.deepEqual(failures, [], 'One or more isolated scenarios failed; see C-report.json');
  for (const [id,result] of Object.entries(latency.byMap))
    assert.ok(result.pass, id+' needs at least 30 samples and rendered remote radar P95 ≤150 ms');
  assert.ok(report.latency.samples.length >= 30, 'At least 30 movement samples are required');
  assert.ok(report.latency.visibleRadarP95Ms <= report.latency.thresholdMs, 'P95 input → rendered remote radar exceeded 150 ms');
} catch (error) {
  report.error = String(error.stack ?? error);
  console.error(report.error);
  process.exitCode = 1;
} finally {
  const closed = await Promise.allSettled([server?.close(), ...browsers.map(browser => browser.close())]);
  report.cleanupErrors = closed.filter(result => result.status === 'rejected').map(result => String(result.reason));
  if (report.cleanupErrors.length) process.exitCode = 1;
  report.exitCode = process.exitCode ?? 0;
  await json(join(output, 'C-report.json'), report);
}
