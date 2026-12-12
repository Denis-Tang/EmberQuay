import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { startLanServer } from '../server/index.mjs';
import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { BUTTONS, LAN_INPUT_PROTOCOL, SUBSTEP } from '../src/lan-movement.js';
import { playerFits } from '../src/player-collision.js';
import { createLanPredictor } from '../src/lan-predict.js';

const idle = Object.fromEntries(BUTTONS.map(button => [button, false]));
const seconds = 6, renderHz = 144, steps = seconds/SUBSTEP;
const straightYaw = -Math.PI/2;
const find = (state, id) => state.players.find(player => player.id === id);

async function connect(t, url) {
  const socket = new WebSocket(new URL('/ws', url.replace('http:', 'ws:')), {origin: url});
  t.after(() => socket.terminate());
  const inbox = [];
  let receive;
  socket.on('message', data => {
    const entry = {message: JSON.parse(data.toString()), at: performance.now()};
    if (receive) receive(entry); else inbox.push(entry);
  });
  await once(socket, 'open', {signal: AbortSignal.timeout(3000)});
  return {
    socket, send: message => socket.send(JSON.stringify(message)),
    async next(type, predicate = () => true) {
      const signal = AbortSignal.timeout(3000);
      for (;;) {
        const i = inbox.findIndex(({message}) => message.type === type && predicate(message));
        if (i >= 0) return inbox.splice(0, i+1).at(-1);
        await once(socket, 'message', {signal});
      }
    },
    listen(listener) { receive = listener; inbox.splice(0).forEach(listener); },
  };
}

function controls(step) {
  const yaw = step <= 120 ? straightYaw : straightYaw*Math.max(0, (144-step)/24);
  return {...idle, active: true, yaw, pitch: 0, weapon: 'rifle', heavy: false,
    forward: step > 0, right: step > 126 && step <= 259, jump: step === 184,
    crouch: step >= 242 && step < 288, sprint: step >= 300};
}

function walkingStart(map, world) {
  if (map === 'cyber') return {x: 14, z: 24.8, yaw: straightYaw};
  // At 5.35 units/s the straight segment needs 11 units before the turn.
  const x = world.bounds.maxX - 14;
  for (let z = world.bounds.maxZ - 2; z > world.bounds.minZ; z -= .5) {
    if (Array.from({length: 45}, (_, i) => x + i/4).every(px => playerFits(world, px, 0, z))) {
      return {x, z, yaw: straightYaw};
    }
  }
  assert.fail(`${map}: no clear eastbound approach to the perimeter`);
}

for (const map of GATE_MAPS) test(`live ${map} LAN reconciles 60 Hz controls and renders both views at 144 Hz`, {timeout: 14000}, async t => {
  const world = await loadLanLayout(map);
  // Walk across the clear south lane, then turn and strafe against the east perimeter.
  const initialSpawns = [walkingStart(map, world), world.spawnPoints[6]];
  for (const {x, z} of initialSpawns) assert.ok(playerFits(world, x, 0, z));
  const server = await startLanServer({host: '127.0.0.1', port: 0, botCount: 0,
    matchOptions: () => ({initialSpawns})});
  t.after(server.close);
  const a = await connect(t, server.url), b = await connect(t, server.url);
  async function join(peer, name) {
    peer.send({type: 'join', protocol: LAN_INPUT_PROTOCOL, name, map, roomId: '1'});
    return (await peer.next('joined')).message.id;
  }
  const aId = await join(a, 'Predictor'), bId = await join(b, 'Observer');
  for (const peer of [a, b]) peer.send({type: 'layout', map, layoutVersion: world.layoutVersion});
  await a.next('room', room => room.phase === 'lobby' && room.map === map &&
    room.players.length === 2 && room.players.every(player => player.ready));
  a.send({type: 'start'});
  const firstA = await a.next('state'), firstB = await b.next('state');
  const {matchId} = firstA.message, self = find(firstA.message, aId);
  assert.equal(firstB.message.matchId, matchId);
  assert.ok(find(firstB.message, bId)?.alive);
  b.send({type: 'input', ...controls(0), yaw: initialSpawns[1].yaw, seq: 0});

  const predictor = createLanPredictor(world), buffer = createSnapshotBuffer(lanInterpolationOptions(firstB.message.tickRate));
  const corrections = [], acks = [self.ack], localSteps = [], remoteSteps = [];
  const arrivals = [firstB];
  let sent = 0, localFrame = 0, previousLocal;
  let hitWall = false, jumped = false, crouched = false, sprinted = false;
  predictor.reset(self);

  function sendNext() {
    const step = ++sent, control = controls(step);
    a.send({type: 'input', ...control, seq: step});
    predictor.advance(control, step);
    while (localFrame / renderHz < step * SUBSTEP) {
      const alpha = localFrame / (renderHz * SUBSTEP) - (step - 1);
      const pose = predictor.sample(Math.max(0, alpha));
      if (localFrame >= 4) localSteps.push(Math.hypot(pose.x-previousLocal.x, pose.y-previousLocal.y, pose.z-previousLocal.z));
      previousLocal = pose;
      localFrame++;
    }
  }

  a.listen(({message}) => {
    if (message.type !== 'state' || message.matchId !== matchId || acks.at(-1) === steps) return;
    const p = find(message, aId);
    const {dx, dy, dz} = predictor.reconcile(p);
    corrections.push(Math.hypot(dx, dy, dz));
    acks.push(p.ack);
    hitWall ||= p.ack > 150 && p.ack < 242 && Math.abs(p.vx) < 1e-9 && p.vz < -1;
    jumped ||= p.y > .3 && !p.grounded;
    crouched ||= p.crouch === 1;
    sprinted ||= p.sprint;
    // Pace this reconciliation fixture from the server's 60 Hz acks to keep one input in flight.
    if (sent > 0 && p.ack === sent && sent < steps) sendNext();
  });
  b.listen(entry => {
    if (entry.message.type === 'state' && entry.message.matchId === matchId) arrivals.push(entry);
  });

  const start = performance.now();
  sendNext();
  const signal = AbortSignal.timeout(10000);
  while (acks.at(-1) < steps) await once(a.socket, 'message', {signal});

  let arrival = 0, previousRemote;
  for (let frame = 0; frame <= seconds*renderHz; frame++) {
    const time = frame/renderHz, at = start+time*1000;
    while (arrivals[arrival]?.at <= at) {
      const entry = arrivals[arrival++];
      buffer.push(entry.message, entry.at);
    }
    const peer = find(buffer.sample(at), aId);
    // Constant-speed window after acceleration, before the turn and wall contact.
    if (time >= .6 && time <= 1.85) remoteSteps.push(peer.x-previousRemote.x);
    previousRemote = peer;
  }

  const precise = corrections.filter(error => error < .001).length;
  const maxCorrection = Math.max(...corrections);
  const heldFrames = localSteps.filter(distance => distance <= 1e-9).length;
  const mean = remoteSteps.reduce((sum, distance) => sum+distance, 0)/remoteSteps.length;
  const deviation = Math.max(...remoteSteps.map(distance => Math.abs(distance-mean)/mean));
  t.diagnostic(`ack ${acks[0]} → ${acks.at(-1)}, ${precise}/${corrections.length} corrections <1 mm, max ${(maxCorrection*1000).toFixed(3)} mm`);
  t.diagnostic(`local ${localSteps.length} frames, ${heldFrames} holds; remote ${remoteSteps.length} frames, mean ${(mean*100).toFixed(3)} cm, max deviation ${(deviation*100).toFixed(2)}%`);
  assert.ok(acks.every((ack, i) => !i || ack >= acks[i-1]));
  assert.equal(acks.at(-1), steps);
  assert.ok(precise >= .95*corrections.length && maxCorrection <= .25, 'prediction correction bounds');
  assert.deepEqual({hitWall, jumped, crouched, sprinted}, {hitWall: true, jumped: true, crouched: true, sprinted: true});
  assert.equal(heldFrames, 0);
  assert.ok(remoteSteps.length >= 170 && remoteSteps.every(distance => distance > 0) && deviation <= .25);
});
