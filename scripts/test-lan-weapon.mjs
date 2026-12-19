import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PerspectiveCamera, Vector3} from 'three';
import {createMatch} from '../server/match.mjs';
import {BUTTONS, SUBSTEP, FIRE, LAN_WEAPONS} from '../src/lan-movement.js';
import {gunDamage, newLanLoadout, rifleCooldown, stepLanWeapon} from '../src/lan-weapon.js';
import {createLanPredictor} from '../src/lan-predict.js';
import {createLanShotTimeline} from '../src/lan-shot-timeline.js';
import {createLanShotPresentation} from '../src/weapon-presentation.js';
import {collisionWorld} from '../src/world-kit.js';

const bounds = {minX: -250, maxX: 250, minZ: -250, maxZ: 250};
const spawn = {x: 0, z: 0, yaw: 0};
const world = {bounds, blocks: [], spawnPoints: [spawn], ...collisionWorld([], bounds)};
const id = 'g2-player';
const idle = Object.fromEntries(BUTTONS.map(key => [key, false]));
const input = (seq, flags) => ({...idle, seq, active: true, weapon: 'rifle', yaw: 0, pitch: 0, ...flags});
const matchFor = () => createMatch(world, {players: [{id, name: 'G2'}], initialSpawns: [spawn], botCount: 0});
const snapshot = match => match.snapshot().players[0];
const near = (a, b, label) => assert.ok(Math.abs(a-b) < 1e-9, `${label}: ${a} vs ${b}`);

const cadence = LAN_WEAPONS.rifle.cadence;
test('shared gun damage keeps only rifle falloff and floors it at 76%', () => {
  for (const [head, rifle, sniper, pistol] of [[false, 37, 105, 32], [true, 112, 180, 96]]) {
    near(gunDamage('rifle', head, 26), rifle, 'rifle near');
    near(gunDamage('rifle', head, 46), rifle*.874, 'rifle falloff');
    near(gunDamage('rifle', head, 98), rifle*.76, 'rifle floor');
    for (const distance of [0, 26, 98]) {
      assert.equal(gunDamage('sniper', head, distance), sniper);
      assert.equal(gunDamage('pistol', head, distance), pistol);
    }
  }
});

test('solo: idle time cannot advance the second held round', () => {
  for (const dt of [1/144, 1/60, .052]) for (const idle of [0, .001, .034, 1, 600]) {
    const next = rifleCooldown(Math.max(-cadence, -idle-dt), dt, true);
    near(next, 60/680, 'second round');
    const elapsed = Math.ceil(next/dt)*dt;
    near(elapsed + rifleCooldown(next-elapsed, dt, true), 2*cadence, 'held phase');
  }
});

test('stepLanWeapon: idle time cannot advance the second held round', () => {
  for (const idle of [0, 1, 2, 60, 600]) {
    const p = {...spawn, id, pitch: 0, weapon: 'rifle', loadout: newLanLoadout(), burst: 0,
      adsBlend: 0, vx: 0, vz: 0, grounded: true};
    for (let i = 0; i < idle; i++) stepLanWeapon(p, SUBSTEP, input(i), 0, i);
    const held = input(idle, {fire: true});
    assert.ok(stepLanWeapon(p, SUBSTEP, held, FIRE, idle).fired);
    near(p.loadout.rifle.cooldown, 60/680, 'second round');
    const steps = Math.ceil(cadence/SUBSTEP);
    for (let j = 1; j <= steps; j++)
      assert.equal(Boolean(stepLanWeapon(p, SUBSTEP, held, 0, idle)?.fired), j === steps);
    near(steps*SUBSTEP + p.loadout.rifle.cooldown, 2*cadence, 'held phase');
  }
});

test('subtick: held shot interpolates the last two looks across wrap, never the queued next look', () => {
  const match = matchFor(), client = createLanPredictor(world);
  client.reset(snapshot(match));
  const controls = Array.from({length: 8}, (_, i) => input(i+1, {fire: true,
    yaw: i < 6 ? Math.PI-.5 : i === 6 ? -Math.PI+.5 : 0, pitch: i < 6 ? -.2 : .3}));
  const shots = [];
  for (const [i, c] of controls.entries()) {
    if (i < 7) match.input(id, c);
    if (i === 6) match.input(id, controls[7]);
    const predicted = client.advance(c, c.seq)?.fired;
    match.step(SUBSTEP);
    const events = match.drainEvents().filter(e => e.type === 'shot');
    assert.equal(events.length, Number(i === 0 || i === 6));
    if (!events.length) continue;
    const [shot] = events;
    near(shot.shotOffset, predicted.shotOffset, 'same offset');
    shots.push(match.snapshot().clock + shot.shotOffset);
    if (i === 6) {
      const t = cadence/SUBSTEP-5;
      const dir = new Vector3().fromArray(shot.to).sub(new Vector3().fromArray(shot.from)).normalize();
      assert.ok(Math.abs(Math.atan2(-dir.x, -dir.z) - (Math.PI-.5+t)) < .01);
      assert.ok(Math.abs(Math.asin(dir.y) - (-.2+.5*t)) < .01);
    }
  }
  near(shots[1]-shots[0], cadence, 'exact simulation interval');
});

test('subtick: remote batch can straddle a render frame and still retires once', () => {
  const timeline = createLanShotTimeline(id, {});
  const late = {tick: 4, eventIndex: 0}, early = {tick: 4, eventIndex: 1, shotOffset: -SUBSTEP/2};
  timeline.receive(late);
  timeline.receive(early);
  assert.deepEqual(timeline.takeThrough(3.49, []), []);
  assert.deepEqual(timeline.takeThrough(3.5, []), [early]);
  timeline.receive(early);
  assert.deepEqual(timeline.takeThrough(4, []), [late]);
});

test('subtick: render a full magazine at 144 Hz without changing fixed-step ammo or confirming hits', () => {
  const match = matchFor(), client = createLanPredictor(world), shown = [];
  client.reset(snapshot(match));
  let now = 0, balance = 1/144-SUBSTEP, seq = 1;
  const presentation = createLanShotPresentation({predicted: () => shown.push(now), fallback: assert.fail,
    hit: assert.fail, wall: assert.fail});
  const held = input(1, {fire: true});
  presentation.predict(client.advance(held, seq, now).fired);
  match.input(id, held);
  match.step(SUBSTEP);
  for (let frame = 1; frame <= 400; frame++) {
    now = frame/144;
    balance += 1/144;
    if (balance >= SUBSTEP) {
      balance -= SUBSTEP;
      const fired = client.advance(held, ++seq, now)?.fired;
      if (fired) presentation.predict(fired);
      match.input(id, {...held, seq});
      match.step(SUBSTEP);
      client.reconcile(snapshot(match));
    }
    const before = structuredClone(client.weaponState());
    const preview = client.previewHeld(now, held);
    if (preview) presentation.predict(preview);
    assert.deepEqual(client.weaponState(), before);
  }
  assert.equal(shown.length, 30);
  shown.forEach((at, i) => assert.ok(at >= i*cadence-1e-8 && at < i*cadence+1/144));
});

test('subtick: releasing after a preview still sends that round once, with its pre-recoil look', () => {
  const match = matchFor(), client = createLanPredictor(world);
  client.reset(snapshot(match));
  for (let seq = 1; seq <= 5; seq++) {
    const c = input(seq, {fire: true});
    client.advance(c, seq, (seq-1)*SUBSTEP);
    match.input(id, c);
    match.step(SUBSTEP);
  }
  assert.equal(client.previewHeld(cadence-.001, {yaw: .3, pitch: .1}), undefined);
  assert.equal(client.previewHeld(cadence, {yaw: .3, pitch: .1}).pressShot, 1);
  for (let seq = 6; seq <= 15; seq++) {
    const c = input(seq, client.pendingHeld());
    assert.equal(c.fire, seq <= 7);
    if (c.fire) near(c.pitch, .1, 'sampled pitch');
    client.advance(c, seq, seq*SUBSTEP);
    match.input(id, c);
    match.step(SUBSTEP);
    client.reconcile(snapshot(match));
  }
  assert.deepEqual(match.drainEvents().filter(e => e.type === 'shot').map(e => e.pressShot), [0, 1]);
  assert.equal(snapshot(match).ammo, 28);
});

test('G2a: server and prediction agree every substep across the scripted loadout', () => {
  const match = matchFor(), predictor = createLanPredictor(world);
  predictor.reset(snapshot(match));
  assert.equal(typeof predictor.weaponState, 'function', 'client has no predicted weapon state');
  const shots = [], swings = [], dry = [], reloads = new Set();
  for (let seq = 1; seq <= 650; seq++) {
    const weapon = seq < 305 || seq >= 590 ? 'rifle' : seq < 505 ? 'sniper' : 'knife';
    const c = input(seq, {
      weapon, yaw: Math.sin(seq/31)*.2, pitch: Math.cos(seq/25)*.14,
      fire: seq < 180 || [252, 260, 264, 345, 371, 416, 538, 630].includes(seq),
      forward: seq < 80, sprint: seq < 40, jump: seq === 21,
      aim: (seq >= 44 && seq < 90) || (seq >= 338 && seq < 362) || (seq >= 405 && seq < 425),
      reload: [265, 432].includes(seq), heavy: seq === 572,
    });
    const step = predictor.advance(c, seq);
    assert.ok(match.input(id, c));
    match.step(SUBSTEP);
    const actual = match.drainEvents().filter(e => e.type === 'shot');
    const expected = step?.contact;
    assert.equal(actual.length, Number(Boolean(expected)), `attack at step ${seq}`);
    if (expected) {
      const [e] = actual;
      assert.deepEqual([e.seq, e.shotIndex, e.weapon, Boolean(e.heavy)],
        [expected.seq, expected.shotIndex, expected.weapon, expected.heavy]);
      assert.deepEqual([e.pressSeq, e.pressShot], [expected.pressSeq, expected.pressShot]);
      const observed = new Vector3().fromArray(e.to).sub(new Vector3().fromArray(e.from)).normalize();
      for (const axis of ['x', 'y', 'z']) near(observed[axis], expected.direction[axis], `${seq} ${axis}`);
      if (e.weapon === 'knife') assert.ok(e.seq < seq, 'knife confirmation identifies the swing, not the contact input');
      else assert.equal(e.seq, seq);
      shots.push(e);
    }
    if (step?.fired?.weapon === 'knife') swings.push([seq, step.fired.heavy]);
    if (step?.empty) dry.push(seq);
    const local = predictor.weaponState(), self = snapshot(match);
    const {ammo, reserve} = local.loadout[local.weapon];
    assert.deepEqual([local.weapon, local.primary, local.aim, ammo, reserve],
      [self.weapon, self.primary, self.aim, self.ammo, self.reserve], `weapon state at ${seq}`);
    for (const [i, kind] of ['rifle', 'sniper', 'knife', 'pistol'].entries()) {
      const mag = local.loadout[kind];
      assert.deepEqual([mag.ammo, mag.reserve], self.arms.mags[i].slice(0, 2));
      near(mag.cooldown, self.arms.mags[i][2], `${seq} ${kind} cooldown`);
    }
    for (const timer of ['reloadFor', 'equipFor']) near(local[timer], self[timer], `${seq} ${timer}`);
    if (local.reloadFor) reloads.add(weapon);
    // Adopt real snapshots throughout the run, including mid-draw, mid-burst and mid-swing.
    if (seq % 3 === 0) assert.equal(predictor.reconcile(self).snap, false);
  }
  assert.ok(shots.filter(e => e.weapon === 'rifle').length >= 33);
  assert.deepEqual(shots.filter(e => e.weapon === 'sniper').map(e => e.seq), [345, 416]);
  assert.deepEqual(swings, [[538, false], [572, true]]);
  assert.ok(dry.length);
  assert.deepEqual([...reloads], ['rifle', 'sniper']);

  const held = matchFor();
  assert.ok(held.input(id, input(1, {fire: true})));
  held.step(.22);
  assert.deepEqual(held.drainEvents().filter(e => e.type === 'shot').map(e => [e.seq, e.shotIndex, e.pressSeq, e.pressShot]),
    [[1, 0, 1, 0], [1, 1, 1, 1], [1, 2, 1, 2]], 'reused held input has distinct shot identities');
});

test('pistol taps, hold-to-aim, switches and reload replay against delayed snapshots', () => {
  const match = matchFor(), client = createLanPredictor(world);
  const snapshots = [snapshot(match)];
  client.reset(snapshots[0]);
  function step(flags, fires = false) {
    const seq = snapshots.length;
    const c = input(seq, {weapon: 'pistol', fireTap: false, ...flags});
    const action = client.advance(c, seq);
    assert.equal(match.input(id, c), true);
    match.step(SUBSTEP);
    const self = snapshot(match);
    snapshots.push(self);
    assert.equal(Boolean(action?.fired), fires, `predicted fire at ${seq}`);
    const events = match.drainEvents().filter(e => e.type === 'shot');
    assert.deepEqual(events.map(e => [e.weapon, e.seq, e.shotIndex]), fires ? [['pistol', seq, 0]] : []);
    client.reconcile(snapshots.at(-4) ?? snapshots[0]);
    const local = client.weaponState(), pistol = local.loadout.pistol;
    assert.deepEqual([local.weapon, local.primary, local.aim, local.equipFor, local.reloadFor],
      [self.weapon, self.primary, self.aim, self.equipFor, self.reloadFor]);
    assert.deepEqual([pistol.ammo, pistol.reserve, pistol.cooldown], self.arms.mags[3]);
    return {self, action};
  }

  assert.deepEqual(snapshots[0].arms.mags.map(mag => mag.slice(0, 2)), [[30, 120], [5, 20], [0, 0], [12, 48]]);
  step({weapon: 'sniper'});
  const draw = step({fire: true, fireTap: true, aim: true}).self;
  assert.deepEqual([draw.primary, draw.equipFor, draw.aim], ['sniper', .26, false]);
  for (let i = 0; i < 16; i++) step({fire: true, aim: true});
  const first = step({fireTap: true, aim: true}, true).self;
  assert.deepEqual([first.ammo, first.aim, first.arms.mags[3][2]], [11, true, .18]);
  for (let i = 1; i <= 10; i++) step({fire: true, fireTap: i === 10, aim: true});
  assert.equal(step({fire: true, fireTap: true}, true).self.aim, false);
  for (let i = 0; i < 16; i++) step({fire: true});
  assert.equal(step({reload: true, aim: true}).self.reloadFor, 1.1);
  assert.equal(step({weapon: 'knife'}).self.reloadFor, 0);
  assert.deepEqual(step({weapon: 'pistol'}).self.arms.mags[3].slice(0, 2), [10, 48]);
  for (let i = 0; i < 16; i++) step();
  assert.equal(step({reload: true}).self.reloadFor, 1.1);
  for (let i = 0; i < 65; i++) step({fire: true, aim: true});
  const reloaded = step({fire: true, aim: true}).self;
  assert.deepEqual([reloaded.ammo, reloaded.reserve, reloaded.reloadFor, reloaded.aim], [12, 46, 0, true]);

  for (let i = 0; i < 12; i++) {
    step({fireTap: true}, true);
    for (let j = 0; j < 11; j++) step();
  }
  const dry = step({fireTap: true});
  assert.equal(dry.action.empty, true);
  assert.deepEqual([dry.self.ammo, dry.self.reserve, dry.self.reloadFor], [0, 46, 1.1]);
});

for (const autoRezoom of [true, false]) test(`sniper edges, replay and server agree every tick (autoRezoom=${autoRezoom})`, () => {
  const match = matchFor(), client = createLanPredictor(world);
  client.reset(snapshot(match));
  const snapshots = [], shots = [];
  for (let seq = 1; seq <= 321; seq++) {
    const control = input(seq, {weapon: 'sniper', autoRezoom,
      aim: [40, 60, 110, 182].includes(seq), fire: [50, 120].includes(seq), reload: seq === 180});
    const fired = client.advance(control, seq)?.fired;
    assert.equal(match.input(id, control), true);
    match.step(SUBSTEP);
    const events = match.drainEvents().filter(e => e.type === 'shot');
    assert.deepEqual(events.map(e => [e.seq, e.shotIndex, e.weapon]),
      fired ? [[fired.seq, fired.shotIndex, fired.weapon]] : [], `shot at ${seq}`);
    if (fired) {
      shots.push(seq);
      assert.equal(fired.scoped, true);
      const [e] = events;
      const dir = new Vector3().fromArray(e.to).sub(new Vector3().fromArray(e.from)).normalize();
      for (const axis of ['x', 'y', 'z']) near(dir[axis], fired.direction[axis], axis);
    }
    const self = snapshot(match);
    snapshots.push(self);
    const check = () => {
      const local = client.weaponState(), mag = local.loadout.sniper;
      assert.deepEqual([local.aim, local.rezoom, mag.ammo, mag.reserve, local.reloadFor, mag.cooldown],
        [self.aim, self.rezoom, self.ammo, self.reserve, self.reloadFor, self.arms.mags[1][2]], `prediction at ${seq}`);
    };
    check();
    if (seq > 3) { client.reconcile(snapshots.at(-4)); check(); }
    const expected = (seq >= 40 && seq < 50) || (seq >= 110 && seq < 120) || (autoRezoom && seq >= 177 && seq < 180);
    assert.equal(self.aim, expected, `scope at ${seq}`);
    assert.equal(self.ammo, seq < 50 || seq >= 300 ? 5 : seq < 120 ? 4 : 3);
  }
  assert.deepEqual(shots, [50, 120]);
});

test('right clicks sampled in the last slice of draw, bolt and reload are discarded', () => {
  const match = matchFor(), client = createLanPredictor(world);
  client.reset(snapshot(match));
  for (let seq = 1; seq <= 240; seq++) {
    const c = input(seq, {weapon: 'sniper', aimTap: [35, 40, 107, 230].includes(seq),
      fireTap: seq === 50, reload: seq === 110});
    client.advance(c, seq);
    assert.equal(match.input(id, c), true);
    match.step(SUBSTEP);
    const self = snapshot(match);
    assert.equal(self.aim, seq >= 40 && seq < 50, `scope at ${seq}`);
    assert.equal(client.weaponState().aim, self.aim);
    assert.equal(self.rezoom, seq >= 50 && seq < 107);
    if (seq % 3 === 0) client.reconcile(self);
  }
});

test('first ready sniper edge fires even on a rapid re-press, dry edge starts reload', () => {
  const match = matchFor(), client = createLanPredictor(world);
  client.reset(snapshot(match));
  for (let seq = 1; seq <= 336; seq++) {
    const shot = seq >= 50 && (seq-50)%57 === 0;
    const c = input(seq, {weapon: 'sniper', aim: seq === 40, fire: seq >= 50, fireTap: shot});
    const action = client.advance(c, seq);
    assert.equal(match.input(id, c), true);
    match.step(SUBSTEP);
    const self = snapshot(match);
    assert.equal(Boolean(action?.fired), shot && seq < 335, `fire at ${seq}`);
    assert.equal(Boolean(action?.empty), seq === 335);
    assert.equal(match.drainEvents().filter(e => e.type === 'shot').length, Number(shot && seq < 335));
    if (shot) assert.equal(self.aim, false);
    assert.equal(self.ammo, client.weaponState().loadout.sniper.ammo);
    if (seq === 335) assert.deepEqual([self.ammo, self.reloadFor, client.weaponState().reloadFor], [0, 2, 2]);
    if (seq % 3 === 0) client.reconcile(self);
  }
});

test('G2b: local fire presents on the input frame and only server hits get confirmed', async () => {
  const match = matchFor(), predictor = createLanPredictor(world);
  predictor.reset(snapshot(match));
  assert.ok(predictor.advance(input(1, {fire: true}), 1)?.fired, 'no presentation request on the input frame');
  const {lanInputDue} = await import('../src/lan-predict.js');
  for (const delay of [0, 33, 100, null]) {
    let now = 0;
    const recorded = [], live = matchFor(), client = createLanPredictor(world);
    const presentation = createLanShotPresentation({
      predicted: () => recorded.push(['shot', now]), fallback: () => recorded.push(['fallback', now]),
      hit: () => recorded.push(['hit', now]), wall: () => recorded.push(['wall', now]),
    });
    client.reset(snapshot(live));
    const fire = input(1, {fire: true});
    const balance = 1/144;
    assert.equal(lanInputDue(balance, false), false);
    assert.equal(lanInputDue(balance, true), true);
    assert.equal(lanInputDue(balance-SUBSTEP, true), false);
    presentation.predict(client.advance(fire, 1).fired);
    assert.deepEqual(recorded, [['shot', 0]]);
    assert.equal(client.weaponState().loadout.rifle.ammo, 29);
    // A snapshot which still has the input pending replays it without effects.
    assert.equal(client.reconcile(snapshot(live)).snap, false);
    assert.deepEqual(recorded, [['shot', 0]]);
    assert.equal(client.weaponState().loadout.rifle.ammo, 29);
    const accepted = delay !== null;
    live.input(id, input(1, {fire: accepted})); live.step(SUBSTEP);
    client.reconcile(snapshot(live));
    assert.equal(client.weaponState().loadout.rifle.ammo, accepted ? 29 : 30);
    if (accepted) {
      now = delay;
      const e = {...live.drainEvents().find(event => event.type === 'shot'), hit: 'target'};
      // A held-input step can resolve with an earlier/later seq than the predicted
      // step. Its press and ordinal still describe the same round.
      const shifted = {...e, seq: 2};
      presentation.confirm(shifted);
      presentation.confirm(shifted);
      assert.deepEqual(recorded, [['shot', 0], ['hit', delay]]);
      const missed = {...e, shotIndex: 1, pressShot: 1, protected: true};
      presentation.confirm(missed);
      presentation.confirm(missed);
      assert.deepEqual(recorded, [['shot', 0], ['hit', delay], ['fallback', delay]]);
      const unpredictedHit = {...e, seq: 5, pressSeq: 5};
      presentation.confirm(unpredictedHit);
      presentation.confirm(unpredictedHit);
      assert.deepEqual(recorded, [['shot', 0], ['hit', delay], ['fallback', delay], ['fallback', delay], ['hit', delay]]);
    } else assert.deepEqual(recorded, [['shot', 0]]);
  }
});

test('own shots queued across respawn cannot replay effects or confirm hits from the previous life', () => {
  const calls = [];
  const presentation = createLanShotPresentation({
    predicted: assert.fail, fallback: e => calls.push(['fallback', e.seq]),
    hit: e => calls.push(['hit', e.seq]), wall: assert.fail,
  });
  const timeline = createLanShotTimeline(id, {own: presentation.confirm, hurt: assert.fail});
  const old = {shooter: id, tick: 1, shooterDeaths: 0, seq: 4, shotIndex: 0, hit: 'bot'};
  timeline.reset(133);
  timeline.receive(old, 1);
  assert.deepEqual(calls, []);
  timeline.receive({...old, tick: 132, shooterDeaths: 1, seq: 5}, 1);
  assert.deepEqual(calls, [['fallback', 5], ['hit', 5]]);
});

test('shot presentation retires old acknowledged rounds without reviving late feedback', () => {
  const calls = [];
  const presentation = createLanShotPresentation({
    predicted: e => calls.push(['predicted', e.seq]), fallback: e => calls.push(['fallback', e.seq]),
    hit: e => calls.push(['hit', e.seq]), wall: e => calls.push(['wall', e.seq]),
  });
  const opener = {seq: 1, shotIndex: 0, pressSeq: 1, pressShot: 0, hit: 'bot'};
  const heldRound = {...opener, seq: 121, pressShot: 22};
  const knife = {seq: 122, shotIndex: 0, hit: 'bot'};
  presentation.predict(opener);
  presentation.confirm(opener);
  presentation.predict(heldRound);
  presentation.predict(knife);
  presentation.acknowledge(241);
  presentation.acknowledge(190);
  presentation.confirm(opener);
  presentation.predict(opener);
  presentation.confirm(heldRound);
  presentation.confirm(knife);
  presentation.confirm(knife);
  const next = {...heldRound, seq: 242, pressShot: 45};
  presentation.predict(next);
  presentation.confirm(next);
  presentation.acknowledge(400);
  presentation.confirm(next);
  assert.deepEqual(calls, [
    ['predicted', 1], ['hit', 1], ['predicted', 121], ['predicted', 122], ['hit', 122],
    ['predicted', 242], ['hit', 242],
  ]);
});

test('G2c: shared tracer projects the viewmodel muzzle and only sniper spawns a trail', async () => {
  let effects;
  try { effects = await import('../src/weapon-presentation.js'); }
  catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
  assert.ok(effects?.emitLocalTracer, 'single-player and LAN have no shared muzzle projection');
  const worldCamera = new PerspectiveCamera(65, 16/9), viewCamera = new PerspectiveCamera(47, 16/9);
  worldCamera.rotation.set(.21, -1.25, .001, 'YXZ');
  worldCamera.position.set(13, 2, -4);
  worldCamera.updateMatrixWorld();
  const nozzle = new Vector3(.26, -.18, -.8), end = new Vector3(50, 4, -8);
  const model = {camera: viewCamera, muzzle: out => out.copy(nozzle)};
  const sources = [], trails = [];
  const fx = {tracer: from => sources.push(from.clone()), spawnSniperTrail: from => trails.push(from.clone())};
  for (const weapon of ['rifle', 'sniper']) {
    effects.emitLocalTracer({weapon, model, camera: worldCamera, direction: worldCamera.getWorldDirection(new Vector3()),
      start: new Vector3(), end, fx});
    const projected = sources.at(-1).clone().project(worldCamera), expected = nozzle.clone().project(viewCamera);
    near(projected.x, expected.x, 'muzzle NDC x');
    near(projected.y, expected.y, 'muzzle NDC y');
    assert.equal(trails.length, Number(weapon === 'sniper'));
  }
  assert.deepEqual(sources[0], sources[1]);
  const direction = worldCamera.getWorldDirection(new Vector3());
  effects.emitLocalTracer({weapon: 'sniper', scoped: true, model, camera: worldCamera, direction,
    start: new Vector3(), end, fx});
  const scopedStart = worldCamera.position.clone().addScaledVector(direction, .55)
    .add(new Vector3(.095, 0, 0).applyQuaternion(worldCamera.quaternion))
    .add(new Vector3(0, -.075, 0).applyQuaternion(worldCamera.quaternion));
  near(sources.at(-1).distanceTo(scopedStart), 0, 'scoped sniper start');
  assert.equal(trails.length, 2);
});
