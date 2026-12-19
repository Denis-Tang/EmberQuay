import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMatch} from '../server/match.mjs';
import {SUBSTEP} from '../src/lan-movement.js';
import {shotDirection} from '../src/lan-weapon.js';
import {BODY_RADIUS, eyeHeight, playerFits} from '../src/player-collision.js';
import {collisionWorld} from '../src/world-kit.js';

const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
const wall = {minX: -2, maxX: 2, minZ: -4.1, maxZ: -4, bottom: 0, top: 3};
const spawns = [{x: 0, z: 0, yaw: 0}, {x: 0, z: -8, yaw: Math.PI}];
const fixture = (blocks = [], spawnPoints = spawns) => ({bounds, blocks, spawnPoints, ...collisionWorld(blocks, bounds)});
const roster = (...ids) => ids.map(id => ({id, name: id.toUpperCase()}));
const buttons = {forward: false, back: false, left: false, right: false, jump: false, crouch: false,
  sprint: false, fire: false, aim: false, reload: false};
const frame = (seq, intent) => ({seq, ...buttons, active: true, weapon: 'rifle', yaw: 0, pitch: 0, ...intent});
const member = (match, id = 'a') => match.snapshot().players.find(p => p.id === id);
const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual-expected) <= tolerance, `${actual} ≉ ${expected}`);
const dt = 2 * SUBSTEP; // Several rules here deliberately exercise a batch of two simulation slices.
const shots = match => match.drainEvents().filter(e => e.type === 'shot');

function start(world = fixture(), options) {
  const match = createMatch(world, {players: roster('a', 'b'), random: () => 0, ...options});
  const seq = new Map();
  const send = (id, intent) => {
    const n = (seq.get(id) ?? -1) + 1;
    assert.equal(match.input(id, frame(n, intent)), true);
    seq.set(id, n);
  };
  const hold = (id, intent, ticks) => {
    for (let i = 0; i < ticks; i++) { send(id, intent); match.step(dt); }
  };
  const enter = (...ids) => { for (const id of ids) send(id); };
  const ready = (...ids) => { enter(...ids); match.step(1.25); };
  return {match, send, hold, enter, ready, tap(id, intent) {
    send(id, {...intent, fire: true});
    send(id, {...intent, fire: false});
    match.step(dt);
  }};
}

test('four-player FFA starts on legal distinct spawns and only returns detached state', () => {
  const world = fixture([wall], [{x: 0, z: -4.05}, ...spawns, {x: 4, z: 4}, {x: -8, z: 4}]);
  const players = roster('a', 'b', 'c', 'd').map((p, appearance) => ({...p, appearance}));
  const {match, enter} = start(world, {players});
  enter(...players.map(p => p.id));
  const snap = match.snapshot();
  assert.equal(snap.time, 300);
  assert.equal(snap.over, false);
  assert.deepEqual(snap.players.map(p => [p.kind, p.appearance, p.connected]), players.map(p => ['human', p.appearance, true]));
  assert.equal(new Set(snap.players.map(p => `${p.x},${p.z}`)).size, 4);
  for (const p of snap.players) {
    assert.equal(playerFits(world, p.x, p.y, p.z), true);
    assert.deepEqual([p.hp, p.alive, p.kills, p.deaths, p.crouch, p.grounded, p.sprint, p.weapon, p.aim,
      p.ammo, p.reserve, p.reloadFor, p.equipFor, p.respawnFor],
    [100, true, 0, 0, 0, true, false, 'rifle', false, 30, 120, 0, 0, 0]);
  }
  snap.players[0].hp = -1;
  snap.players.pop();
  assert.equal(member(match).hp, 100);
  assert.equal(match.snapshot().players.length, 4);
  assert.deepEqual(match.drainEvents(), ['a', 'b', 'c', 'd'].map(id => ({type: 'spawn', id})));
  assert.deepEqual(match.drainEvents(), []);
});

test('protected players trading body hits lose both shields before resolution in either roster order', () => {
  function trade(ids) {
    const {match, send} = start(fixture(), {players: roster(...ids),
      initialSpawns: ids.map(id => spawns[id === 'a' ? 0 : 1])});
    send('a', {fire: true, pitch: -.06});
    send('b', {fire: true, yaw: Math.PI, pitch: -.06});
    assert.ok(match.snapshot().players.every(p => p.shield > 0));
    match.step(SUBSTEP);
    const events = shots(match);
    return ['a', 'b'].map(id => {
      const {hp, shield, ammo} = member(match, id);
      const {hit, protected: blocked} = events.find(e => e.shooter === id);
      return [hp, shield, ammo, hit, Boolean(blocked)];
    });
  }
  const ab = trade(['a', 'b']), ba = trade(['b', 'a']);
  assert.deepEqual(ab, ba);
  assert.deepEqual(ab, [[63, 0, 29, 'b', false], [63, 0, 29, 'a', false]]);
});

test('subtick: an in-step shot is still blocked if protection expires before the step ends', () => {
  const {match, enter, send} = start(fixture(), {initialSpawns: spawns});
  enter('a', 'b');
  match.step(1.14);
  send('a', {fire: true, pitch: -.04});
  match.step(7*SUBSTEP);
  const events = shots(match);
  assert.equal(events.length, 2);
  assert.ok(match.snapshot().clock > 1.25 && match.snapshot().clock+events[1].shotOffset < 1.25);
  assert.equal(events[1].hit, 'b');
  assert.equal(events[1].protected, true);
  assert.equal(member(match, 'b').hp, 100);
});

test('subtick: resolve earlier held contact before a simultaneous step-end press in either roster order', () => {
  for (const ids of [['a','b'], ['b','a']]) {
    const {match, ready, send} = start(fixture(), {players: roster(...ids),
      initialSpawns: ids.map(id => spawns[id === 'a' ? 0 : 1])});
    ready('a', 'b');
    send('a', {fire: true, pitch: -.04});
    match.step(6*SUBSTEP);
    shots(match);
    send('b', {fire: true, yaw: Math.PI, pitch: -.04});
    match.step(SUBSTEP);
    assert.deepEqual(shots(match).map(e => e.shooter), ['a', 'b']);
  }
});

test('reconnect before first activation still selects a spawn, grants protection and announces entry once', () => {
  const {match, send} = start(fixture(), {initialSpawns: [{x: 1, z: 0, yaw: 0}]});
  send('a');
  send('b', {active: false});
  match.step(2);
  match.drainEvents();
  assert.ok(match.suspendPlayer('b'));
  assert.ok(match.resumePlayer('b'));
  send('b', {active: false});
  match.step(SUBSTEP);
  assert.equal(member(match, 'b').staged, true);
  assert.deepEqual(match.drainEvents(), []);
  send('b');
  const b = member(match, 'b');
  assert.deepEqual([b.x, b.z, b.shield, Boolean(b.staged)], [0, -8, 1.25, false]);
  send('b');
  assert.deepEqual(match.drainEvents(), [{type: 'spawn', id: 'b'}]);
});

test('verification start poses are validated, indexed and never reused for respawn', () => {
  const initialSpawns = [{x: 3, y: .4, z: 1, yaw: .2, pitch: .125}, {x: 3, y: .4, z: -4, yaw: .3, pitch: -.15}];
  const {match, tap, send, ready} = start(fixture(), {initialSpawns});
  for (const [index, id] of ['a', 'b'].entries()) {
    const p = member(match, id), expected = initialSpawns[index];
    assert.deepEqual([p.x, p.y, p.z, p.yaw, p.pitch], [expected.x, expected.y, expected.z, expected.yaw, expected.pitch]);
  }
  ready('a', 'b');
  send('b', {});
  send('b', {forward: true, jump: true});
  tap('a');
  assert.equal(member(match, 'b').alive, false);
  assert.equal(member(match, 'b').ack, 1, 'death discards later queued inputs');
  match.step(2.2);
  const b = member(match, 'b');
  assert.equal(b.ack, 1, 'respawn preserves the last consumed sequence');
  assert.deepEqual([b.x, b.y, b.z, b.yaw, b.pitch, b.alive], [0, 0, -8, Math.PI, 0, true]);
  for (const invalid of [{x: 0, z: -4.05, yaw: 0}, {x: 20, z: 0, yaw: 0}, {x: NaN, z: 0, yaw: 0},
    {x: 0, z: 0, yaw: 0, pitch: 2}, {x: 0, z: 0, yaw: Infinity}]) {
    assert.throws(() => start(fixture([wall]), {initialSpawns: [invalid]}), /Invalid initial spawn at index 0/);
  }
});

test('authority validates identity, sequence, button types, angles and weapon atomically', () => {
  const {match} = start(fixture(), {initialSpawns: spawns});
  assert.equal(match.input('unknown', frame(0)), false);
  for (const k of Object.keys(buttons)) assert.equal(match.input('a', frame(100, {[k]: 1})), false, k);
  for (const [key, value] of [['seq', -.5], ['seq', -1], ['seq', 2**53], ['yaw', Infinity], ['pitch', NaN],
    ['weapon', 'constructor'], ['weapon', 'secondary'], ['fire', undefined], ['fireTap', 'true']]) {
    assert.equal(match.input('a', frame(100, {[key]: value})), false, key);
  }
  const valid = frame(0, {id: 'b', x: 19, alive: false, hp: 1, kills: 99, yaw: 8*Math.PI+.4, pitch: 99});
  assert.equal(match.input('a', valid), true);
  valid.yaw = 0;
  valid.forward = valid.fire = true;
  assert.equal(match.input('a', frame(0, {fire: true})), false);
  match.step(dt);
  near(member(match).yaw, .4);
  near(member(match).pitch, 86*Math.PI/180);
  assert.deepEqual([member(match).x, member(match).hp, member(match).alive, member(match).kills, member(match).ammo], [0, 100, true, 0, 30]);
  assert.equal(member(match, 'b').yaw, Math.PI);
  assert.deepEqual(shots(match), []);
});

test('player accelerates and collides with the authored wall; a held jump is only one jump', () => {
  const world = fixture([wall]);
  const {match, send, hold} = start(world);
  hold('a', {forward: true, sprint: true}, 30);
  let a = member(match);
  near(a.z, wall.maxZ+BODY_RADIUS);
  assert.ok(a.sprint);
  assert.ok(playerFits(world, a.x, a.y, a.z, a.crouch));
  send('a', {jump: true, crouch: true});
  send('a', {jump: false, crouch: true});
  match.step(dt);
  assert.ok(member(match).y > .1, 'short jump edge survives release before step');
  hold('a', {jump: false, crouch: true}, 25);
  a = member(match);
  assert.deepEqual([a.y, a.grounded, a.crouch], [0, true, 1]);
  hold('a', {jump: true}, 30);
  assert.deepEqual([member(match).y, member(match).grounded], [0, true], 'held jump does not bounce');
  hold('a', {jump: true}, 10);
  assert.equal(member(match).y, 0);
  hold('a', {}, 1);
  hold('a', {jump: true}, 1);
  assert.ok(member(match).y > .1);
});

test('expired input clears move, auto-fire and aim without resetting view; duplicate packets cannot keep it alive', () => {
  const {match, send} = start();
  send('a', {forward: true, fire: true, aim: true, yaw: Math.PI/2});
  for (let i = 0; i < 30; i++) {
    assert.equal(match.input('a', frame(0, {forward: true, fire: true, aim: true})), false);
    match.step(dt);
  }
  const a = member(match);
  assert.ok(a.x < -.5 && a.x > -1.1);
  near(a.yaw, Math.PI/2);
  assert.equal(a.aim, false);
  assert.equal(a.sprint, false);
  assert.equal(a.ammo, 26);
  assert.equal(shots(match).length, 4);
  match.step(.5);
  near(member(match).x, a.x);
  assert.equal(shots(match).length, 0);
  send('a', {fire: true, yaw: Math.PI/2});
  match.step(dt);
  assert.equal(shots(match).length, 1);
});

test('server spread stays within the camera aim cone and reports the nearest legal target', () => {
  const world = fixture([], [{x: 0, z: 0}, {x: 8, z: 0}, {x: 4, z: 0}, {x: -3, z: 4}]);
  const {match, tap, ready} = start(world, {players: roster('a', 'b', 'c', 'd')});
  ready('a', 'b', 'c', 'd');
  const target = match.snapshot().players.find(p => p.x === 4);
  const yaw = -Math.PI/2, pitch = Math.atan2(1.3-eyeHeight(), 4);
  tap('a', {yaw, pitch});
  const [hit] = shots(match);
  assert.deepEqual([hit.shooter, hit.weapon, hit.hit, hit.head, hit.wall], ['a', 'rifle', target.id, false, null]);
  assert.deepEqual(hit.from, [0, eyeHeight(), 0]);
  assert.ok(hit.to[0] > 3.7 && hit.to[0] < 4);
  const delta = hit.to.map((v, i) => v-hit.from[i]), length = Math.hypot(...delta);
  const center = shotDirection(yaw, pitch);
  const spread = Math.hypot(delta[0]/length-center.x, delta[1]/length-center.y, delta[2]/length-center.z);
  assert.ok(spread > 0 && spread <= Math.SQRT2*(.003+.00048), `unexpected first-round spread: ${spread}`);
  assert.equal(member(match, target.id).hp, 63);
  assert.equal(match.snapshot().players.find(p => p.x === 8).hp, 100);
});

test('walls win an obstructed ray and crouch lowers the target without changing the standing crosshair', () => {
  const blocked = start(fixture([wall]));
  blocked.enter('a', 'b');
  blocked.tap('a');
  const [hit] = shots(blocked.match);
  assert.deepEqual([hit.hit, hit.head, hit.wall], [null, false, [0, 0, 1]]);
  near(hit.to[2], wall.maxZ);
  assert.equal(member(blocked.match, 'b').hp, 100);

  const {match, hold, tap, ready} = start();
  ready('a', 'b');
  hold('b', {crouch: true}, 5);
  tap('a');
  assert.equal(shots(match)[0].hit, null);
  match.step(.1);
  tap('a', {pitch: Math.atan2(-.60, 8)});
  assert.equal(shots(match)[0].head, true);
  assert.equal(member(match, 'b').alive, false);
});

function strafeShot({weapon = 'rifle', age = .067, viewAge, blocks = []} = {}) {
  const initialSpawns = [spawns[0], {x: -4, z: -8, yaw: 0}];
  const {match, send, hold, ready} = start(fixture(blocks), {initialSpawns});
  assert.equal(match.snapshot().clock, 0);
  ready('b');
  hold('a', {weapon}, 18);
  const poses = [];
  for (let i = 0; i < 42; i++) {
    send('b', {right: true});
    if (weapon === 'sniper' && i >= 34) send('a', {weapon, aim: true});
    match.step(SUBSTEP);
    const {clock, players: [, {x, vx}]} = match.snapshot();
    poses.push({clock, x, vx});
  }
  const at = match.snapshot().clock+SUBSTEP-age;
  const after = poses.findIndex(p => p.clock > at);
  const a = poses[after-1], b = poses[after];
  const x = a.x+(b.x-a.x)*(at-a.clock)/(b.clock-a.clock);
  near(poses.at(-1).vx, 5.35, .0001);
  send('a', {weapon, aim: weapon === 'sniper', yaw: Math.atan2(-x, 8), fire: true,
    view: viewAge === undefined ? undefined : at+age-viewAge});
  send('a', {weapon});
  match.step(SUBSTEP);
  const [shot, ...extra] = shots(match);
  assert.deepEqual(extra, []);
  assert.deepEqual([shot.weapon, member(match).ack], [weapon, weapon === 'sniper' ? 26 : 18]);
  if (shot.hit) {
    near(Math.hypot(shot.to[0]-x, shot.to[1]-eyeHeight()+.006, shot.to[2]+8), .139);
    assert.equal(member(match, 'b').hp, 0);
  }
  return shot;
}

test('rifle and sniper use the queued 67 ms view to hit an interpolated full-speed strafe', () => {
  for (const weapon of ['rifle', 'sniper']) {
    assert.equal(strafeShot({weapon}).hit, null);
    const {hit, head} = strafeShot({weapon, viewAge: .067});
    assert.deepEqual([hit, head], ['b', true]);
  }
  const covered = strafeShot({viewAge: .067, blocks: [wall]});
  assert.equal(covered.hit, null);
  assert.ok(covered.wall);
});

test('a held firing control advances its view even without a new input', () => {
  const initialSpawns = [spawns[0], {x: -4, z: -8, yaw: 0}];
  const {match, send} = start(fixture(), {initialSpawns});
  send('b', {right: true});
  match.step(.2);
  send('b', {right: true});
  match.step(.2);
  const {clock: targetAt} = match.snapshot(), {x} = member(match, 'b');
  match.step(2*SUBSTEP);
  send('a', {yaw: Math.atan2(-x, 8), fire: true, view: targetAt-6*SUBSTEP});
  match.step(7*SUBSTEP);
  assert.deepEqual(shots(match).map(e => e.hit), [null, 'b']);
  assert.equal(member(match).ack, 0);
});

test('a view older than 200 ms is clamped even when the older pose is in history', () => {
  assert.equal(strafeShot({age: .2, viewAge: .29}).hit, 'b');
  assert.equal(strafeShot({age: .25, viewAge: .29}).hit, null);
});

test('rewind skips a same-slice kill and cannot hit a respawn at its old position', () => {
  const initialSpawns = [...spawns, {x: 1, z: 0, yaw: 0}];
  const respawn = {x: 8, z: 8, yaw: 0};
  const {match, send, ready} = start(fixture([], [...spawns, respawn]), {players: roster('a', 'b', 'c'), initialSpawns});
  ready('a', 'b', 'c');
  match.step(.15);
  const view = match.snapshot().clock;
  send('a', {fire: true, view});
  send('c', {fire: true, yaw: Math.atan2(1, 8), view});
  match.step(SUBSTEP);
  const events = match.drainEvents();
  assert.deepEqual(events.filter(e => e.type === 'shot').map(e => e.hit), ['b', null]);
  assert.equal(events.filter(e => e.type === 'kill').length, 1);
  send('a', {});
  send('c', {});
  match.step(2.2);
  const b = member(match, 'b');
  assert.deepEqual([b.x, b.z, b.hp, b.deaths], [8, 8, 100, 1]);

  const deadView = match.snapshot().clock-.067;
  const newYaw = Math.atan2(1-b.x, -b.z);
  send('a', {fire: true, view});
  send('c', {fire: true, yaw: newYaw, view: deadView});
  match.step(SUBSTEP);
  assert.deepEqual(shots(match).map(e => e.hit), [null, null]);
  assert.equal(member(match, 'b').hp, 100);
});

test('rewind cannot hit a target before its current connection period', () => {
  const initialSpawns = [...spawns, {x: 1, z: 0, yaw: 0}];
  const {match, send, enter} = start(fixture(), {players: roster('a', 'b', 'c'), initialSpawns});
  enter('a', 'b', 'c');
  match.step(.1);
  const online = match.snapshot().clock-.03;
  assert.equal(match.suspendPlayer('b'), true);
  match.step(.08);
  const offline = match.snapshot().clock-.03;
  assert.equal(match.resumePlayer('b'), true);
  assert.equal(match.input('b', frame(0)), true);
  send('a', {fire: true, view: offline});
  send('c', {fire: true, yaw: Math.atan2(1, 8), view: online});
  match.step(SUBSTEP);
  assert.deepEqual(shots(match).map(e => e.hit), [null, null]);
});

test('knife contact uses the applied view at contact time', () => {
  for (const rewind of [false, true]) {
    const initialSpawns = [spawns[0], {x: 0, z: -1.47, yaw: 0}];
    const {match, hold, send, ready} = start(fixture(), {initialSpawns});
    const knife = {weapon: 'knife', pitch: -.16};
    ready('b');
    hold('a', knife, 15);
    hold('b', {forward: true}, 2);
    send('a', {...knife, fire: true, view: 10});
    match.step(SUBSTEP);
    assert.deepEqual(shots(match), []);
    send('a', {...knife, view: rewind ? match.snapshot().clock+SUBSTEP-.067 : undefined});
    match.step(6*SUBSTEP);
    const [slash] = shots(match);
    assert.deepEqual([slash.weapon, slash.hit], ['knife', rewind ? 'b' : null]);
    assert.equal(member(match, 'b').hp, rewind ? 45 : 100);
  }
});

test('rifle cadence, death accounting, and automatic respawn are server owned', () => {
  const {match, hold, ready} = start();
  ready('a', 'b');
  const pitch = Math.atan2(1.3-eyeHeight(), 8);
  hold('a', {fire: true, pitch}, 12);
  const events = match.drainEvents().slice(2);
  const fired = events.filter(e => e.type === 'shot');
  assert.equal(fired.length, 5);
  assert.deepEqual(fired.map(e => e.hit), ['b', 'b', 'b', null, null]);
  assert.deepEqual(events.filter(e => e.type === 'kill'), [{type: 'kill', killer: 'a', victim: 'b', head: false, weapon: 'rifle',
    style: 'tactical', victimDeaths: 1, pos: [0, 0, -8]}]);
  assert.deepEqual([member(match).ammo, member(match).kills, member(match, 'b').hp, member(match, 'b').deaths], [25, 1, 0, 1]);
  assert.equal(member(match, 'b').alive, false);
  const respawnFor = member(match, 'b').respawnFor;
  assert.equal(match.input('b', frame(10, {fire: true, forward: true})), true);
  assert.equal(member(match, 'b').ack, 0, 'dead inputs are accepted without being consumed');
  match.step(respawnFor-.02);
  assert.equal(member(match, 'b').alive, false);
  match.step(.021);
  assert.deepEqual(match.drainEvents().filter(e => e.type !== 'shot'), [{type: 'spawn', id: 'b'}]);
  const b = member(match, 'b');
  assert.deepEqual([b.alive, b.hp, b.ammo, b.reserve, b.deaths, b.respawnFor, b.z], [true, 100, 30, 120, 1, 0, -8]);
  match.step(.15);
  assert.equal(member(match, 'b').z, -8, 'dead-player controls do not leak into respawn');
  assert.equal(match.input('b', frame(10, {fire: true})), false, 'respawn does not reset the sequence');
  assert.equal(shots(match).length, 0);
});

test('pistol damage is authoritative and respawn restores ammo without replacing the primary', () => {
  for (const head of [false, true]) {
    const {match, hold, send, ready} = start(fixture(), {initialSpawns: spawns});
    const pistol = {weapon: 'pistol'};
    ready('a', 'b');
    hold('b', {weapon: 'sniper'}, 1);
    hold('b', pistol, 9);
    send('b', {...pistol, yaw: Math.PI/2, fireTap: true});
    match.step(dt);
    assert.deepEqual(shots(match).map(e => [e.weapon, e.hit]), [['pistol', null]]);
    assert.deepEqual([member(match, 'b').primary, member(match, 'b').ammo], ['sniper', 11]);

    hold('a', pistol, 9);
    const pitch = head ? 0 : Math.atan2(1.3-eyeHeight(), 8);
    send('a', {...pistol, pitch, fireTap: true, damage: 999, handStyle: 'shadow', weaponStyle: 'luminous'});
    match.step(dt);
    assert.deepEqual(shots(match).map(e => [e.weapon, e.hit, e.head]), [['pistol', 'b', head]]);
    assert.equal(member(match, 'b').hp, head ? 4 : 68);
    assert.equal(member(match).handStyle, 'shadow');
    if (!head) continue;

    match.step(.18);
    send('a', {...pistol, pitch, fireTap: true});
    match.step(dt);
    assert.deepEqual(match.drainEvents().filter(e => e.type === 'kill'),
      [{type: 'kill', killer: 'a', victim: 'b', head: true, weapon: 'pistol',
        style: 'luminous', victimDeaths: 1, pos: [0, 0, -8]}]);
    assert.equal(member(match, 'b').alive, false);
    send('b', {...pistol, fireTap: true}); // A tap while dead cannot survive into the new life.
    match.step(2.2);
    const b = member(match, 'b');
    assert.deepEqual([b.alive, b.hp, b.weapon, b.primary, b.ammo, b.reserve, b.arms.mags[3]],
      [true, 100, 'sniper', 'sniper', 5, 20, [12, 48, -1]]);
    assert.deepEqual(shots(match), []);
  }
});

test('sniper uses distinct down edges; switching cannot bypass cadence or queue scope', () => {
  const {match, send, hold, tap} = start();
  const scoped = {weapon: 'sniper', aim: true, yaw: Math.PI/2};
  send('a', {...scoped, fire: true});
  match.step(dt);
  assert.equal(member(match).aim, false);
  near(member(match).equipFor, .56-dt/2);
  hold('a', {...scoped, fire: true}, 40);
  assert.equal(member(match).aim, false, 'holding right from the draw cannot queue scope');
  hold('a', {...scoped, aim: false, fire: true}, 1);
  hold('a', {...scoped, fire: true}, 1);
  assert.equal(member(match).aim, true);
  assert.equal(member(match).ammo, 5, 'held trigger does not carry the draw-time tap forward');
  tap('a', scoped); // the preceding frame already held fire; release first
  assert.equal(shots(match).length, 0);
  hold('a', {...scoped, fire: true}, 28);
  assert.equal(shots(match).length, 1);
  assert.equal(member(match).ammo, 4);
  assert.equal(member(match).aim, false, 'sniper stays closed throughout the bolt');
  hold('a', {...scoped, fire: true}, 6);
  assert.equal(shots(match).length, 0, 'held left never repeats on rezoom');
  assert.equal(member(match).aim, true, 'held right does not cancel automatic rezoom');
  hold('a', {...scoped, aim: false}, 1);
  assert.equal(member(match).aim, true, 'release leaves scope open');
  hold('a', scoped, 1);
  assert.equal(member(match).aim, false);
  tap('a', {...scoped, aim: false});
  assert.equal(shots(match).length, 1, 'unscoped tap also fires');
  hold('a', {weapon: 'knife'}, 1);
  hold('a', scoped, 19);
  assert.equal(member(match).aim, false, 'switching back cannot reopen during cooldown');
  tap('a', scoped);
  assert.equal(shots(match).length, 0, 'drawing another weapon does not reset sniper cooldown');
  assert.equal(member(match).aim, false, 'rejected cooldown shot stays unscoped');
  hold('a', scoped, 12);
  assert.equal(member(match).aim, false, 'hip shot never schedules rezoom');
  hold('a', {...scoped, aim: false}, 1);
  hold('a', scoped, 1);
  assert.equal(member(match).aim, true, 'fresh right edge reopens after readiness');
  tap('a', scoped);
  assert.equal(shots(match).length, 1);
  assert.equal(member(match).ammo, 2);
  assert.equal(member(match).aim, false, 'second sniper shot also auto-unscopes');
});

test('reload fills only missing rounds; switching cancels it and retains both magazines', () => {
  const {match, tap, hold} = start();
  const look = {yaw: Math.PI/2};
  const sniper = {...look, weapon: 'sniper'};
  tap('a', look);
  hold('a', {...look, reload: true}, 1);
  assert.ok(member(match).reloadFor > 1);
  hold('a', sniper, 19);
  assert.deepEqual([member(match).ammo, member(match).reserve, member(match).reloadFor], [5, 20, 0]);
  tap('a', sniper);
  hold('a', look, 12);
  assert.deepEqual([member(match).ammo, member(match).reserve, member(match).reloadFor], [29, 120, 0]);
  hold('a', {...look, reload: true}, 1);
  hold('a', {...look, reload: true, fire: true}, 32);
  assert.equal(member(match).ammo, 29, 'cannot shoot while reloading');
  hold('a', {...look, reload: true}, 7);
  assert.deepEqual([member(match).ammo, member(match).reserve, member(match).reloadFor], [30, 119, 0]);
  hold('a', {...look, reload: true, fire: true}, 3);
  assert.deepEqual([member(match).ammo, member(match).reloadFor], [29, 0], 'held reload does not retry after a shot');
  hold('a', sniper, 19);
  assert.deepEqual([member(match).ammo, member(match).reserve], [4, 20]);
});

test('knife attack has contact delay, limited range, occlusion and fixed damage without using ammunition', () => {
  const nearSpawns = [{x: 0, z: 0}, {x: 0, z: -1.4}];
  for (const [world, expected] of [[fixture([], nearSpawns), 'b'], [fixture([{...wall, minZ: -.8, maxZ: -.75}], nearSpawns), null], [fixture(), null]]) {
    const {match, hold, tap, ready} = start(world);
    ready('a', 'b');
    hold('a', {weapon: 'knife'}, 15);
    tap('a', {weapon: 'knife'});
    assert.deepEqual(shots(match), []);
    match.step(.1);
    const [slash] = shots(match);
    assert.deepEqual([slash.weapon, slash.hit, slash.head], ['knife', expected, false]);
    assert.equal(member(match, 'b').hp, expected ? 45 : 100);
    assert.deepEqual([member(match).ammo, member(match).reserve], [0, 0]);
    hold('a', {}, 12);
    assert.deepEqual([member(match).ammo, member(match).reserve], [30, 120]);
  }
  // Heavy stab: 0.23s contact delay, 100 lethal damage, emits heavy: true on shot & weapon: 'knife' on kill.
  const {match: hMatch, hold: hHold, send: hSend, ready} = start(fixture([], nearSpawns));
  ready('a', 'b');
  hHold('a', {weapon: 'knife'}, 15);
  hSend('a', {weapon: 'knife', heavy: true, weaponStyle: 'shadow'});
  hSend('a', {weapon: 'knife', heavy: false, weaponStyle: 'unknown'});
  hMatch.step(dt);
  assert.deepEqual(shots(hMatch), []);
  hMatch.step(0.14);
  assert.deepEqual(shots(hMatch), [], 'heavy stab waits for synchronized 0.23s visual thrust peak');
  hMatch.step(0.12);
  const ev = hMatch.drainEvents();
  const [hSlash] = ev.filter(e => e.type === 'shot');
  const [hKill] = ev.filter(e => e.type === 'kill');
  assert.deepEqual([hSlash.weapon, hSlash.heavy, hSlash.hit], ['knife', true, 'b']);
  assert.deepEqual(hKill, {type: 'kill', killer: 'a', victim: 'b', head: false, weapon: 'knife',
    style: 'shadow', victimDeaths: 1, pos: [0, 0, -1.4]});
  assert.equal(member(hMatch, 'b').alive, false);
});

test('disconnect discards pending actions while other participants continue; time and score end rounds', () => {
  const {match, send} = start(fixture(), {seconds: 1});
  send('a', {fire: true});
  send('b', {forward: true});
  assert.equal(match.remove('a'), true);
  assert.equal(match.remove('a'), false);
  assert.equal(match.input('a', frame(1)), false);
  match.step(dt);
  assert.ok(member(match, 'b').z < -8);
  for (let i = 1; i < 30; i++) match.step(dt);
  assert.deepEqual([match.snapshot().time, match.snapshot().over], [0, true]);
  assert.equal(shots(match).length, 0);
  assert.equal(match.input('b', frame(20)), false);

  const scored = start(fixture(), {winScore: 1});
  scored.ready('a', 'b');
  const timeBeforeShot = scored.match.snapshot().time;
  scored.send('b', {fire: true, yaw: Math.PI});
  scored.tap('a');
  const finished = scored.match.snapshot();
  assert.equal(finished.over, true);
  assert.ok(finished.time > timeBeforeShot-1);
  assert.deepEqual([member(scored.match).kills, member(scored.match, 'b').deaths, member(scored.match, 'b').ammo], [1, 1, 30]);
  assert.deepEqual(scored.match.drainEvents().slice(2).map(e => e.type), ['shot', 'kill']);
  scored.match.step(10);
  assert.deepEqual(scored.match.snapshot(), finished);
});

test('late joins are legal, initialized participants; suspended humans keep their room slot', () => {
  const world = fixture([], [{x: 0, z: 0, yaw: 0}]);
  const {match, enter} = start(world, {players: roster('a')});
  enter('a');
  match.step(.25);
  const before = match.snapshot();
  match.drainEvents();
  const newPlayer = {id: 'b', name: 'Friend', appearance: 3};
  assert.equal(match.addPlayer(newPlayer), true);
  assert.equal(match.addPlayer(newPlayer), false);
  assert.equal(match.addPlayer(null), false);
  assert.deepEqual(match.drainEvents(), []);
  assert.equal(member(match, 'b').staged, true);
  enter('b');
  assert.deepEqual(match.drainEvents(), [{type: 'spawn', id: 'b'}]);
  assert.equal(match.snapshot().time, before.time);
  assert.deepEqual(member(match), before.players[0]);
  const b = member(match, 'b');
  assert.deepEqual([b.name, b.kind, b.appearance, b.connected, b.hp, b.alive, b.weapon, b.ammo, b.reserve, b.kills, b.deaths],
    ['Friend', 'human', 3, true, 100, true, 'rifle', 30, 120, 0, 0]);
  assert.equal(match.suspendPlayer('a'), true);
  assert.equal(match.addPlayer({id: 'c', appearance: 5}), true);
  assert.equal(member(match, 'c').appearance, 0);
  assert.equal(match.addPlayer({id: 'd'}), true);
  assert.equal(match.addPlayer({id: 'e'}), false);
  assert.equal(match.remove('a'), true);
  assert.equal(match.resumePlayer('a'), false);
  assert.equal(match.addPlayer({id: 'e'}), true);
  enter('c', 'd', 'e');
  const {players} = match.snapshot();
  for (const p of players) {
    assert.ok(playerFits(world, p.x, p.y, p.z));
    for (const q of players) if (q !== p) assert.ok(Math.hypot(q.x-p.x, q.z-p.z) >= 2*BODY_RADIUS);
  }
});

test('suspended human is frozen and transparent to shots; resume preserves gear, damage and score', () => {
  const poses = [{x: 0, z: 0, yaw: 0}, {x: 0, z: -8, yaw: Math.PI}, {x: 0, z: 8, yaw: 0}];
  const {match, hold, tap, send, ready} = start(fixture([], poses), {players: roster('a', 'b', 'c'), initialSpawns: poses});
  ready('a', 'b', 'c');
  const opposing = {yaw: Math.PI, pitch: Math.atan2(1.3-eyeHeight(), 8)};
  tap('a', {yaw: Math.PI});
  match.step(2.2);
  tap('b', opposing);
  assert.equal(member(match).hp, 63);
  hold('a', {weapon: 'knife'}, 15);
  tap('a', {weapon: 'knife'}); // Already scheduled a contact, not just a queued fire input.
  send('a', {weapon: 'knife', fire: true, forward: true, jump: true});
  match.drainEvents();

  assert.equal(match.suspendPlayer('a'), true);
  assert.equal(match.suspendPlayer('a'), false);
  assert.equal(match.input('a', frame(500, {fire: true, forward: true})), false);
  const offline = member(match);
  assert.deepEqual([offline.connected, offline.hp, offline.kills, offline.weapon], [false, 63, 1, 'knife']);
  match.step(.35);
  tap('b', opposing);
  assert.deepEqual(shots(match).map(e => [e.shooter, e.hit]), [['b', 'c']], 'offline actor does not shoot or stop another shot');
  assert.deepEqual(member(match), offline);

  assert.equal(match.resumePlayer('a'), true);
  assert.equal(match.resumePlayer('a'), false);
  match.step(.2);
  assert.deepEqual(member(match), {...offline, connected: true, staged: true, ack: -1});
  assert.deepEqual(shots(match), []);
  assert.equal(match.input('a', frame(0, {weapon: 'knife', yaw: .6, forward: true})), true, 'new input stream starts at seq 0');
  assert.equal(match.input('a', frame(0)), false);
  match.step(dt);
  assert.equal(member(match).ack, 0);
  near(member(match).yaw, .6);
  assert.ok(member(match).z < offline.z);
});

test('reconnect relocates an occupied live pose without respawning and pauses a dead pose until connected', () => {
  const {match, tap, enter, ready} = start(fixture(), {players: roster('a', 'b')});
  ready('a', 'b');
  tap('b', {yaw: Math.PI, pitch: Math.atan2(1.3-eyeHeight(), 8)});
  const saved = member(match);
  assert.equal(saved.hp, 63);
  assert.equal(match.suspendPlayer('a'), true);
  assert.equal(match.addPlayer({id: 'c', name: 'C'}), true);
  enter('c');
  assert.deepEqual([member(match, 'c').x, member(match, 'c').z], [saved.x, saved.z]);
  match.drainEvents();
  assert.equal(match.resumePlayer('a'), true);
  assert.equal(member(match).staged, true);
  assert.equal(match.input('a', frame(0)), true);
  const a = member(match);
  assert.ok(Math.hypot(a.x-saved.x, a.z-saved.z) >= 2*BODY_RADIUS);
  assert.equal(a.hp, 63);
  assert.deepEqual(match.drainEvents(), [], 'relocation is not a death or respawn');

  const shotAt = Math.atan2(-a.x, -a.z);
  tap('c', {yaw: shotAt});
  const dead = member(match);
  assert.deepEqual([dead.alive, dead.hp, dead.deaths], [false, 0, 1]);
  assert.equal(match.suspendPlayer('a'), true);
  match.step(4);
  assert.deepEqual(member(match), {...dead, connected: false});
  assert.equal(match.resumePlayer('a'), true);
  assert.equal(member(match).alive, false);
  match.step(dead.respawnFor+.01);
  assert.deepEqual([member(match).alive, member(match).hp, member(match).deaths], [true, 100, 1]);
});

test('six autonomous bots move, shoot, score and respawn deterministically while humans join', () => {
  const positions = [[0, 0], [-12, -12], [12, -12], [-12, 12], [12, 12], [-12, 0], [12, 0], [0, 12], [0, -12], [0, -6]];
  const world = fixture([], positions.map(([x, z]) => ({x, z, yaw: 0})));
  function run() {
    let seed = 191;
    const random = () => (seed = (Math.imul(seed, 1664525)+1013904223) >>> 0)/2**32;
    const match = createMatch(world, {players: [{id: 'host', appearance: 2}], botCount: 6, winScore: 100, random});
    assert.equal(match.input('host', frame(0)), true);
    const botIds = match.snapshot().players.filter(p => p.kind === 'bot').map(p => p.id);
    assert.equal(new Set(botIds).size, 6);
    assert.deepEqual(botIds.map(id => member(match, id).appearance), [0, 1, 2, 3, 4, 5]);
    assert.equal(match.input(botIds[0], frame(0, {fire: true})), false);
    assert.equal(match.suspendPlayer(botIds[0]), false);
    const trace = [{state: match.snapshot(), events: match.drainEvents()}];
    for (let i = 0; i < 300; i++) {
      if (i === 60) {
        const before = match.snapshot();
        assert.equal(match.addPlayer({id: 'friend', name: 'Friend', appearance: 1}), true);
        const after = match.snapshot();
        assert.equal(after.time, before.time);
        assert.deepEqual(after.players.slice(0, -1), before.players);
        assert.deepEqual(after.players.filter(p => p.kind === 'bot').map(p => p.id), botIds);
        assert.equal(match.input('friend', frame(0)), true);
      }
      match.step(dt);
      trace.push({state: match.snapshot(), events: match.drainEvents()});
    }
    return trace;
  }
  const trace = run(), events = trace.flatMap(f => f.events);
  const bots = trace[0].state.players.filter(p => p.kind === 'bot');
  const ids = new Set(bots.map(p => p.id));
  assert.ok(bots.every(p => trace.some(f => {
    const moved = f.state.players.find(q => q.id === p.id);
    return Math.hypot(moved.x-p.x, moved.z-p.z) > 1;
  })));
  const hit = events.find(e => e.type === 'shot' && ids.has(e.shooter) && e.hit !== null);
  assert.ok(hit, 'a bot shot must reach a real actor');
  const kill = events.find(e => e.type === 'kill' && ids.has(e.killer) && ids.has(e.victim));
  assert.ok(kill, 'bots play the same FFA including fighting each other');
  assert.ok(events.slice(events.indexOf(kill)+1).some(e => e.type === 'spawn' && e.id === kill.victim));
  assert.ok(trace.at(-1).state.players.find(p => p.id === kill.killer).kills > 0);
  assert.deepEqual(run(), trace);
});

test('a bot drops a suspended opponent even in the middle of its attack', () => {
  const {match, enter} = start(fixture(), {players: roster('a'), botCount: 1, initialSpawns: [spawns[1]]});
  enter('a');
  let hit;
  for (let i = 0; i < 90 && !hit; i++) {
    match.step(dt);
    hit = shots(match).find(e => e.hit === 'a');
  }
  assert.ok(hit, 'the bot was actively attacking before suspension');
  const hp = member(match).hp;
  assert.equal(match.suspendPlayer('a'), true);
  match.step(.8);
  assert.deepEqual(shots(match), []);
  assert.equal(member(match).hp, hp);
});

test('bots stay on their side of a solid partition and cannot shoot a hidden human', () => {
  const barrier = {...wall, minX: bounds.minX, maxX: bounds.maxX};
  const world = fixture([barrier], [spawns[1], spawns[0]]);
  const {match, enter} = start(world, {players: roster('a'), botCount: 1, initialSpawns: [spawns[0]]});
  enter('a');
  const bot = match.snapshot().players.find(p => p.kind === 'bot');
  let moved = false;
  for (let i = 0; i < 150; i++) {
    match.step(dt);
    const p = member(match, bot.id);
    assert.ok(playerFits(world, p.x, p.y, p.z, p.crouch));
    assert.ok(p.z <= barrier.minZ-BODY_RADIUS+1e-7);
    moved ||= Math.hypot(p.x-bot.x, p.z-bot.z) > 1;
  }
  assert.ok(moved, 'even without a target the bot patrols');
  assert.deepEqual(shots(match), []);
  assert.equal(member(match).hp, 100);
});
