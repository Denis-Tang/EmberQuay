import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { DISTRICT_IDS, districtInfo } from '../src/districts.js';
import { roomTransition } from '../src/room-state.js';

const menu = { phase: 'menu', map: 'cyber', matchId: null, hostId: 'h', players: [
  { id: 'h', connected: true }, { id: 'f', connected: true },
] };
const loading = { ...menu, phase: 'loading', matchId: 'first', tickRate: 60 };
const playing = { ...loading, phase: 'playing', players: menu.players.map(p => ({ ...p, ready: true })) };

test('desktop menu, warmup, live, pause and results follow the server for both roles', () => {
  for (const id of ['h', 'f']) {
    let state;
    const step = (room, screen) => {
      state = roomTransition(state, room, id);
      assert.equal(state.screen, screen);
      assert.equal(state.host, id === 'h');
    };
    step(menu, id === 'h' ? 'menu' : 'waiting');
    step(loading, 'loading');
    step({ ...loading, phase: 'playing' }, 'loading'); // slow join
    step(playing, 'playing');
    step({ ...playing, paused: true }, 'paused');
    step(playing, 'playing');
    step({ ...playing, phase: 'results' }, 'results');
    step(menu, id === 'h' ? 'menu' : 'waiting');
  }
});

test('online friends prevent pause, reserved seats do not', () => {
  assert.equal(roomTransition(null, playing, 'h').canPause, false);
  const alone = { ...playing, players: [playing.players[0], { id: 'f', connected: false }] };
  assert.equal(roomTransition(null, alone, 'h').canPause, true);
  assert.equal(roomTransition(null, alone, 'f').canPause, false);
  assert.equal(roomTransition(null, loading, 'h').canPause, false);
});

test('only the desktop owner shortens playout, including while friends are present', () => {
  const tickMs = 1000 / 60;
  for (const id of ['h', 'f']) {
    const { snapshots } = roomTransition(null, playing, id).cache;
    for (let tick = 0; tick <= 12; tick++) {
      snapshots.push({ matchId: 'first', tick, clock: tick / 60, players: [] }, tick * tickMs);
    }
    const initial = snapshots.sample(200);
    assert.ok(Math.abs(initial.tick - (id === 'h' ? 11.25 : 9)) < 1e-8);
    let previous = initial;
    for (const at of [207, 214, 221, 228, 235, 242, 249]) {
      const sample = snapshots.sample(at);
      assert.equal(sample.mode, 'interp');
      assert.ok(sample.tick > previous.tick && sample.tick <= 12);
      assert.ok(sample.tick - previous.tick <= 7 * 1.12 / tickMs + 1e-8);
      previous = sample;
    }
    assert.equal(snapshots.sample(257).mode, 'extrap');
    assert.equal(snapshots.sample(280).mode, 'starved');
  }
});

test('only the current match retains input, prediction, snapshots, interpolation and events', () => {
  const state = roomTransition(null, playing, 'f');
  const cache = state.cache;
  cache.latest = { matchId: 'first', tick: 99, players: [{ id: 'h' }] };
  cache.snapshots.push(cache.latest, 1000);
  cache.events.push({ tick: 99 });
  cache.predictor = {};
  cache.seq = 10;
  const results = roomTransition(state, { ...playing, phase: 'results' }, 'f');
  assert.equal(results.cache, cache);
  for (const next of [menu, { ...loading, matchId: 'second' }, { ...playing, map: 'ridge', matchId: 'third' }]) {
    const { cache: fresh } = roomTransition(results, next, 'f');
    assert.notEqual(fresh, cache);
    assert.equal(fresh.latest, null);
    assert.equal(fresh.predictor, null);
    assert.equal(fresh.seq, 0);
    assert.deepEqual(fresh.events, []);
    assert.deepEqual(fresh.snapshots.sample(1001).players, []);
  }
  assert.equal(cache.snapshots.sample(1001).players.length, 1);
});

// Like test-lan-protocol, exercise the actual handlers with no browser or desktop IPC.
test('results let only the host replay, select the next map or return to the same room', () => {
  const source = readFileSync(new URL('../src/room-menu.js', import.meta.url), 'utf8');
  const nodes = new Map();
  const element = () => ({
    dataset: {}, previousElementSibling: {}, append() {}, after() {}, setAttribute() {},
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { ...element(), parentElement: element() });
      return nodes.get(selector);
    },
  });
  const create = runInNewContext(source.slice(source.indexOf('export function')).replace('export function', 'function') +
    '\ncreateRoomMenu', { DISTRICT_IDS, districtInfo, hostControls: () => ({ controls: element() }),
    document: { createElement: element, querySelector: () => null } });
  const sent = [];
  const room = { ...playing, phase: 'results' };
  const panel = element(), get = name => panel.querySelector(`[data-testid="lan-${name}"]`);
  const session = { room, id: 'h', view: roomTransition(null, room, 'h'), requestLobby: () => sent.push('lobby') };
  const actions = create(panel, session, { owner: {}, send: m => sent.push([m.type, m.map]) });
  actions.render({ connection: 'open' });
  assert.equal(get('start').textContent, '再来一局');
  actions.start();
  actions.select('garden');
  actions.render({ connection: 'open' }); // a roster update must not undo the choice
  actions.start();
  actions.back();
  assert.deepEqual(sent, [['start', 'cyber'], ['start', 'garden'], 'lobby']);
  assert.equal(get('back').textContent, '返回主菜单');
  const guest = create(panel, { room, id: 'f', view: roomTransition(null, room, 'f') }, {});
  guest.render({ connection: 'open' });
  assert.equal(get('start').hidden, true);
  assert.equal(get('back').hidden, true);
  assert.match(get('status').textContent, /等待房主/);
});
