import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createMatch } from '../server/match.mjs';
import { loadSettings, saveSettings } from '../src/controls.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { createKnifeViewmodel, KNIFE_DRAW_TIME } from '../src/knife-viewmodel.js';
import { createScopeOverlay } from '../src/scope-designs.js';
import { createEquipMotion, createViewmodel } from '../src/viewmodel.js';

const dt = 1 / 120;
function randomFrom(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function digest(trace) {
  return createHash('sha256').update(JSON.stringify(trace)).digest('hex');
}
function poses(seed) {
  const random = Math.random;
  Math.random = randomFrom(seed);
  try {
    const rifle = createViewmodel('rifle'), sniper = createViewmodel('sniper');
    const knife = createKnifeViewmodel();
    const team = createEquipMotion({ rifle, sniper, knife }, 'rifle', { rifle: .34, sniper: .56, knife: KNIFE_DRAW_TIME });
    const take = new Map();
    const sample = new Set([0, 15, 18, 22, 44, 61, 67, 78, 135, 146, 150, 152, 190, 210, 218, 234, 278, 303, 368]);
    for (let tick = 0; tick <= 368; tick++) {
      if (tick === 18) { Math.random = randomFrom(seed + tick); rifle.fire(); }
      if (tick === 64) {
        rifle.artGlow(false);
        rifle.setStyles({ hand: 'shadow', weapon: 'luminous' });
      }
      if (tick === 70) team.select('sniper');
      if (tick === 146) { Math.random = randomFrom(seed + tick); sniper.fire(); }
      if (tick === 150) team.select('knife', true); // The sniper rig was hidden by its full-screen optic.
      if (tick === 211) knife.slash();
      if (tick === 267) knife.heavySlash();
      if (tick === 330) knife.inspect();
      team.update(dt, {
        aim: tick >= 10 && tick < 29 || tick >= 140 && tick < 150,
        reload: tick >= 32 && tick < 62 ? (tick - 31) / 32 : 0,
        moving: tick < 8 ? .75 : 0,
      });
      if (!sample.has(tick)) continue;
      const model = team.view(), mesh = [];
      const pose = model.artPose(); // Updates matrices of the actual submitted rig.
      model.scene.traverseVisible(node => {
        if (!node.isMesh && !node.isPoints) return;
        const uniforms = Object.entries(node.material?.uniforms ?? {})
          .filter(([, uniform]) => typeof uniform.value === 'number')
          .map(([key, uniform]) => [key, uniform.value]);
        assert.ok(node.matrixWorld.elements.every(Number.isFinite));
        mesh.push([node.name, [...node.matrixWorld.elements], uniforms]);
      });
      take.set(tick, { selection: team.snapshot(), pose, mesh });
    }
    return [...take];
  } finally { Math.random = random; }
}

test('fresh 120 Hz first-person replays match across fire, reload, style, scoped swap and knife actions', t => {
  const replay = poses(191);
  const frames = new Map(replay);
  for (const [tick, kind] of [[0, 'rifle'], [135, 'sniper'], [210, 'knife']]) {
    assert.equal(frames.get(tick).selection.kind, kind);
  }
  assert.equal(frames.get(67).pose.weaponStyle, 'luminous');
  assert.ok(frames.get(44).pose.cellExtension > 0, 'the reload trace must include the cell in motion');
  assert.notDeepEqual(frames.get(218).pose.bladeTip, frames.get(210).pose.bladeTip);
  assert.notDeepEqual(frames.get(278).pose.bladeTip, frames.get(218).pose.bladeTip);
  assert.equal(frames.get(368).pose.inspecting, true);
  assert.deepEqual(poses(191), replay);
  // Prove the recorded state can distinguish a different RNG in a real muzzle effect.
  assert.notEqual(digest(poses(192)), digest(replay));
  t.diagnostic(`${replay.length} observed phases, SHA256 ${digest(replay)}`);
});

test('older custom F/B/C settings get an inspect slot without remapping earlier controls', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map([['ember-quay.settings', JSON.stringify({
    quality: 'balanced', bindings: { reload: 'KeyF', scores: 'KeyB', knife: 'KeyC' },
  })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  try {
    const settings = loadSettings();
    const bindings = settings.bindings;
    assert.deepEqual([bindings.reload, bindings.scores, bindings.knife], ['KeyF', 'KeyB', 'KeyC']);
    assert.equal(new Set(Object.values(bindings)).size, Object.keys(bindings).length);
    assert.notEqual(bindings.inspect, 'KeyF');
    assert.equal(settings.quality, 'balanced');
    saveSettings(settings);
    assert.deepEqual(loadSettings(), settings);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});

test('scope controller replays its CSS state on simulation time, ignoring zero-tick repaints', () => {
  // Observe CSS inputs with a minimal DOM substitute; this is not a screenshot test.
  const original = globalThis.document;
  const styleNode = () => ({ style: {} });
  function play() {
    const arcs = new Map();
    const properties = {}, classes = new Set();
    const stage = { dataset: {}, offsetWidth: 1, style: { setProperty: (k, v) => { properties[k] = v; } },
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, yes) => yes ? classes.add(c) : classes.delete(c) },
      querySelector: k => { if (!arcs.has(k)) arcs.set(k, styleNode()); return arcs.get(k); } };
    globalThis.document = { getElementById: () => null, head: { appendChild() {} },
      createElement: tag => tag === 'div' ? stage : {} };
    const scope = createScopeOverlay({ replaceChildren: node => assert.equal(node, stage) });
    const snapshot = () => [{ ...stage.dataset }, [...classes], { ...properties }, [...arcs.values()].map(a => a.style.strokeDashoffset)];
    scope.setVisible(true);
    scope.triggerFire();
    const input = { style: 'shadow', charge: .4, ammo: 1, swayX: .5, swayY: -.2 };
    scope.update({ ...input, dt });
    const first = snapshot();
    for (let i = 0; i < 40; i++) scope.update({ ...input, dt: 0 });
    assert.deepEqual(snapshot(), first);
    assert.ok(classes.has('is-firing') && classes.has('is-low-ammo') && classes.has('is-charging'));
    const track = [first];
    for (let i = 1; i <= 60; i++) {
      scope.update({ ...input, charge: .4 + i * .01, dt });
      track.push(snapshot());
    }
    assert.ok(!classes.has('is-firing') && !classes.has('is-charging'));
    assert.notDeepEqual(track.at(-1), first);
    return track;
  }
  try { assert.deepEqual(play(), play()); }
  finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

const arenas = {
  harbor: { x: -1.75, z: 25.05, exposed: -8.05 },
  cyber: { x: 1.50, z: 10.15, exposed: -4.90 },
};
for (const [id, { x, z, exposed }] of Object.entries(arenas)) {
  test(`${id}: two server replays agree on authoritative state, damage, reload and respawn`, async t => {
    const world = await loadLanLayout(id);
    function play() {
      const yaw = Math.PI / 2;
      const match = createMatch(world, { players: [{ id: 'a' }, { id: 'b' }],
        initialSpawns: [{ x, z, yaw }, { x: exposed, z, yaw: -yaw }], random: randomFrom(191) });
      const idle = {active: true, forward: false, back: false, left: false, right: false,
        jump: false, crouch: false, sprint: false, aim: false, fire: false, reload: false};
      assert.equal(match.input('b', {...idle, seq: 0, weapon: 'rifle', yaw: -yaw, pitch: 0}), true);
      match.step(1.25);
      const trace = [];
      for (let seq = 1; seq <= 470; seq++) {
        const weapon = seq >= 20 ? 'sniper' : 'rifle';
        assert.equal(match.input('a', {
          ...idle, seq, weapon, yaw, pitch: -.065, aim: weapon === 'sniper', fire: seq === 4 || seq === 100,
          reload: seq === 110,
        }), true);
        match.step(dt);
        trace.push({ state: match.snapshot(), events: match.drainEvents() });
      }
      return trace;
    }
    const trace = play();
    const events = trace.flatMap(frame => frame.events);
    assert.deepEqual(events.filter(e => e.type === 'shot').map(e => [e.weapon, e.hit]), [['rifle', 'b'], ['sniper', 'b']]);
    assert.equal(events.filter(e => e.type === 'kill').length, 1);
    assert.equal(events.filter(e => e.type === 'spawn' && e.id === 'b').length, 2);
    const [a, b] = trace.at(-1).state.players;
    assert.deepEqual([a.ammo, a.reserve, a.kills, b.hp], [5, 19, 1, 100]);
    assert.deepEqual(play(), trace);
    t.diagnostic(`${trace.length} ticks, ${world.layoutVersion}, SHA256 ${digest(trace)}`);
  });
}
