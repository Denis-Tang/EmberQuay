import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { MathUtils } from 'three';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';

// Run the actual boot listeners and LAN frame functions without starting the DOM/WebGL app.
// Only slice at boot's indentation level. Missing entry points must fail the fixture.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replaceAll('\r', '');
function block(start) {
  const end = main.indexOf('\n  }', start);
  assert.ok(start >= 0 && end > start);
  return main.slice(start, end + 4);
}
const functions = ['cancelEntry', 'finish', 'clearKillFinishers', 'applyLanState', 'lanEvents', 'lanSimulation']
  .map(name => block(main.indexOf(`  function ${name}(`))).join('\n');
const listeners = block(main.lastIndexOf('  if(legacy){', main.indexOf('session.onRoomChange(')));
const shot = tick => ({ type: 'shot', shooter: 'bot', tick, eventIndex: 0 });
const noop = () => {};

function fixture() {
  const self = { id: 'me', alive: true, deaths: 0, hp: 100, ack: 1, weapon: 'rifle' };
  const room = { phase: 'playing', matchId: 'one' };
  const events = [shot(9)];
  const session = {
    id: self.id, room, connected: true, latest: { tick: 10, matchId: room.matchId, players: [self] },
    onRoomChange(fn) { this.change = fn; }, onDisconnect(fn) { this.disconnect = fn; },
    takeEvents: () => events.splice(0), sampleRemote: () => ({ players: [], tick: 8 }),
  };
  const timeline = createLanShotTimeline(self.id, { own: assert.fail, hurt: assert.fail });
  const { simulate, startRamp } = runInNewContext(`(function () {
    ${functions}
    ${listeners}
    return { simulate: lanSimulation, startRamp(value) { mode='start'; pending='new'; ramp=value; } };
  })()`, {
    session, legacy: true, bootRoom: room, lanShotTimeline: timeline, mode: 'playing', ramp: null, lanSelf: null, lanFrame: null,
    lanNames: new Map(), lanPendingShots: [], lanPendingFinishers: [], lanShots: { acknowledge: noop }, lanProbe: null,
    player: {}, mouseX: 0, mouseY: 0, reloadFor: 0, lanCorrection: { set: noop, multiplyScalar: noop, x: 0, y: 0, z: 0 },
    predictor: { reset: noop, reconcile: () => ({ snap: true }), sample: () => self },
    equipment: { reset: noop, update: noop }, audio: { spawn: noop }, ui: { screen: noop, notice: noop, clearOnboarding: noop },
    document: { pointerLockElement: null }, surface: {}, sun: { shadow: {} }, guestCameras: null,
    fx: { update: noop, clearKillFinishers: noop }, camera: { position: {} },
    remote: { update: noop }, warmScene: { resume: noop }, syncLanWeapon: noop, inputsOff: noop, tickHud: noop, poseCamera: noop,
    rankRows: () => [], returnToLan: noop, performance, clamp: MathUtils.clamp, seq: 1, config: { tick: 2 },
  });
  simulate(1 / 60, 1 / 60); // Queues tick 9 behind the rendered tick 8.
  return { session, timeline, simulate, self, startRamp };
}

test('round end and disconnect cancel an in-flight entry before accepting controls', () => {
  for (const end of ['results', 'disconnect']) {
    const { session, startRamp } = fixture();
    const menu = { inert: true }, resolved = [];
    startRamp({ menu, resolve: value => resolved.push(value) });
    if (end === 'disconnect') session.disconnect();
    else {
      session.latest = { ...session.latest, over: true };
      session.change({ ...session.room, phase: 'results' });
    }
    assert.equal(menu.inert, false);
    assert.deepEqual(resolved, [null]);
  }
});

test('main.js holds a remote shot until the rendered tick reaches it', () => {
  assert.deepEqual(fixture().timeline.takeThrough(9, []), [shot(9)]);
});

for (const boundary of ['round end', 'disconnect', 'new match', 'respawn']) {
  test(`main.js clears pending remote shots on ${boundary}`, () => {
    const { session, timeline, simulate, self } = fixture();
    switch (boundary) {
      case 'round end':
        session.latest = { ...session.latest, over: true };
        session.change({ ...session.room, phase: 'results' });
        break;
      case 'disconnect': session.disconnect(); break;
      case 'new match': session.change({ ...session.room, matchId: 'two' }); break;
      case 'respawn':
        session.latest = { ...session.latest, tick: 12, players: [{ ...self, deaths: 1 }] };
        simulate(1 / 60, 1 / 60);
        break;
    }
    assert.deepEqual(timeline.takeThrough(20, []), []);
    // Respawn retires old ticks through 11. Other boundaries allow a fresh tick 1.
    timeline.receive(shot(1));
    timeline.receive(shot(12));
    assert.deepEqual(timeline.takeThrough(20, []), boundary === 'respawn' ? [shot(12)] : [shot(1), shot(12)]);
  });
}
