import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';
import { intervals, formatTiming, timingDistribution } from './lan-timing-metrics.mjs';

const { source, tickRate, arrivals } = JSON.parse(readFileSync(new URL('./fixtures/lan-t2b-browser-arrivals.json', import.meta.url)));

function replay(options) {
  const buffer = createSnapshotBuffer(options);
  let next = 0, lastClock, previousX, pairs = 0, moved = 0, samples = 0, extrapolated = 0;
  for (let frame = 0; frame * 1000 / 144 <= arrivals.at(-1)[1]; frame++) {
    const now = frame * 1000 / 144;
    while (next < arrivals.length && arrivals[next][1] <= now) {
      const [tick] = arrivals[next];
      lastClock = (tick - arrivals[0][0]) / tickRate;
      buffer.push({ matchId: 'replay', tick, clock: lastClock,
        players: [{ id: 'remote', x: 5 * lastClock, y: 0, z: 0, vx: 5, yaw: 0, pitch: 0, crouch: 0 }],
      }, arrivals[next++][1]);
    }
    if (now < 500) continue;
    const { players: [player], clock } = buffer.sample(now);
    samples++;
    if (clock > lastClock + 1e-8) extrapolated++;
    if (previousX !== undefined) {
      pairs++;
      if (Math.abs(player.x - previousX) > 1e-5) moved++;
    }
    previousX = player.x;
  }
  return { moving: moved / pairs, extrapolation: extrapolated / samples };
}

const passes = ({ moving, extrapolation }) => moving >= .99 && extrapolation <= .01;
const format = result => `${(100 * result.moving).toFixed(2)}% moving, ${(100 * result.extrapolation).toFixed(2)}% extrapolated`;

test('144 Hz playback picks the shortest supported delay on measured Chromium arrivals', t => {
  assert.match(source, /^verify:lan-smooth, Chromium client /);
  assert.ok(arrivals.length >= 60 * 29, 'use the full 30-second browser capture');
  const options = lanInterpolationOptions(tickRate);
  const actual = replay(options);
  const candidates = [33, 50, 67].map(delayMs => {
    const result = replay({ tickMs: 1000 / tickRate, delayMs });
    t.diagnostic(`${delayMs} ms: ${format(result)}`);
    return { delayMs, ...result };
  });
  t.diagnostic(`Client: ${format(actual)}; trace ${tickRate} Hz, ${formatTiming(timingDistribution(intervals(arrivals.map(([, at]) => at))))}`);
  assert.equal(tickRate, 60, 'the trace must be captured with the new room cadence');
  assert.equal(options.tickMs, 1000 / tickRate);
  assert.ok(passes(actual), format(actual));
  assert.equal(options.delayMs, candidates.find(passes)?.delayMs);
});

test('servers without a tick rate use 30 Hz snapshot timestamps', () => {
  assert.deepEqual(lanInterpolationOptions(), { tickMs: 1000 / 30, delayMs: 67 });
});

test('a stalled 60 Hz host cannot rewind the render tick or view clock on recovery', () => {
  const options = lanInterpolationOptions(60), buffer = createSnapshotBuffer(options);
  const push = (tick, at) => buffer.push({matchId: 'a', tick, clock: tick / 60, players: []}, at);
  for (let tick = 0; tick <= 10; tick++) push(tick, tick * options.tickMs);
  const held = buffer.sample(280);
  assert.equal(held.mode, 'starved');
  assert.equal(held.tick, 11);
  push(11, 300);
  const resumed = buffer.sample(300);
  assert.equal(resumed.tick, held.tick);
  assert.ok(Math.abs(resumed.clock - held.clock) < 1e-9);
  let previous = resumed.tick;
  for (let tick = 12; tick <= 20; tick++) {
    const now = 300 + (tick - 11) * options.tickMs;
    push(tick, now);
    const sample = buffer.sample(now);
    assert.ok(sample.tick >= previous && sample.tick - previous <= 1.12 + 1e-9);
    previous = sample.tick;
  }
  assert.ok(Math.abs(previous - 17) < 1e-9, 'returned to the 50 ms delay');
});

test('a recovered packet burst catches up at bounded speed even after buffer eviction', () => {
  const {tickMs} = lanInterpolationOptions(60), buffer = createSnapshotBuffer(lanInterpolationOptions(60));
  const push = (tick, at) => buffer.push({matchId: 'a', tick, clock: tick / 60, players: []}, at);
  push(10, 10 * tickMs);
  let previous = buffer.sample(500).tick;
  for (let tick = 11; tick <= 30; tick++) push(tick, 500);
  for (let tick = 31; tick <= 190; tick++) {
    const now = tick * tickMs;
    push(tick, now);
    const sample = buffer.sample(now);
    assert.ok(sample.tick >= previous && sample.tick - previous <= 1.12 + 1e-9,
      `tick ${previous} -> ${sample.tick}`);
    assert.ok(Math.abs(sample.clock * 60 - sample.tick) < 1e-9);
    previous = sample.tick;
  }
  assert.ok(Math.abs(previous - 187) < 1e-9, 'caught up to the new offset');
});

test('remote shots follow rendered snapshots while own shots and received damage stay immediate', () => {
  const buffer = createSnapshotBuffer({ tickMs: 20, delayMs: 50 });
  const remote = (tick, eventIndex = 0, hit = null) => ({ shooter: 'bot', tick, eventIndex, hit });
  const own = { shooter: 'me', tick: 3, eventIndex: 1 };
  const hit = remote(3, 0, 'me');
  const burst = [hit, remote(3, 2), remote(4)];
  const arrivals = [[0, 100], [1, 127], [2, 142], [3, 169, [hit, own, hit, burst[1]]],
    [4, 184, [burst[2]]], [5, 202], [6, 221]];
  const shown = [], crossed = new Map(), immediate = [];
  let now, packet = 0;
  const timeline = createLanShotTimeline('me', {
    own: event => immediate.push(['own', event, now]),
    hurt: event => immediate.push(['hurt', event, now]),
  });
  for (let frame = 0; frame < 28; frame++) {
    now = 100 + frame * 7;
    while (packet < arrivals.length && arrivals[packet][1] <= now) {
      const [tick, at, events = []] = arrivals[packet++];
      buffer.push({ matchId: 'round-a', tick, players: [
        { id: 'bot', x: tick, y: 0, z: 0, vx: 50, yaw: 0, pitch: 0, crouch: 0 },
      ] }, at);
      for (const event of events) timeline.receive(event);
    }
    const sample = buffer.sample(now);
    for (const { tick } of burst) {
      if (sample.players[0].x >= tick && !crossed.has(tick)) crossed.set(tick, frame);
    }
    for (const event of timeline.takeThrough(sample.tick, sample.players)) shown.push({ event, frame });
  }
  assert.deepEqual(immediate, [['hurt', hit, 170], ['own', own, 170]]);
  assert.deepEqual(shown.map(s => s.event), burst);
  for (const { event, frame } of shown) {
    assert.ok(frame >= crossed.get(event.tick) && frame - crossed.get(event.tick) <= 1);
  }
  timeline.receive(hit);
  assert.deepEqual(timeline.takeThrough(100, []), []);
  assert.equal(immediate.length, 2);
});

test('remote queue orders batches and resets at respawn, round end, disconnect and match change', () => {
  const timeline = createLanShotTimeline('me', { own: assert.fail, hurt: assert.fail });
  const shot = tick => ({ shooter: 'bot', tick, eventIndex: 0 });
  timeline.receive(shot(11));
  timeline.receive(shot(9));
  assert.deepEqual(timeline.takeThrough(10, []), [shot(9)]);
  timeline.reset(12); // Local respawn with a backlog from the previous life.
  timeline.receive(shot(11));
  timeline.receive(shot(13));
  assert.deepEqual(timeline.takeThrough(20, []), [shot(13)]);
  for (const boundary of ['round end', 'disconnect', 'new match']) {
    timeline.receive(shot(21));
    timeline.reset();
    assert.deepEqual(timeline.takeThrough(100, []), [], boundary);
    timeline.receive(shot(1));
    assert.deepEqual(timeline.takeThrough(1, []), [shot(1)], boundary);
  }
  const previousLife = { ...shot(2), shooterDeaths: 0 }, nextLife = { ...shot(3), shooterDeaths: 1 };
  timeline.receive(previousLife);
  timeline.receive(nextLife);
  assert.deepEqual(timeline.takeThrough(3, [{ id: 'bot', deaths: 1, alive: true }]), [nextLife]);
});

test('loopback BOT damage and the matching muzzle flash share a frame without retiring other shots', () => {
  const hurt = [], timeline = createLanShotTimeline('me', { own: assert.fail, hurt: e => hurt.push(e) });
  const peers = [{id: 'bot', kind: 'bot', alive: true, deaths: 0}, {id: 'guest', kind: 'human', alive: true, deaths: 0}];
  const hit = {shooter: 'bot', shooterDeaths: 0, tick: 6, eventIndex: 0, hit: 'me'};
  const miss = {...hit, tick: 5, hit: null};
  const guest = {...hit, shooter: 'guest', eventIndex: 1};
  const shield = {...hit, eventIndex: 2, protected: true};
  for (const e of [miss, hit, guest, shield]) timeline.receive(e);
  assert.deepEqual(timeline.takeThrough(4.2, peers, true), [hit]);
  timeline.receive({...hit});
  assert.deepEqual(timeline.takeThrough(4.6, peers, true), []);
  assert.deepEqual(timeline.takeThrough(5, peers, true), [miss]);
  assert.deepEqual(timeline.takeThrough(6, peers, true), [guest, shield]);
  assert.deepEqual(hurt, [hit, guest]);
  timeline.reset();
  timeline.receive(hit);
  assert.deepEqual(timeline.takeThrough(5, peers), []);
  assert.deepEqual(timeline.takeThrough(6, peers), [hit]);
  timeline.reset();
  timeline.receive(hit);
  peers[0].deaths++;
  assert.deepEqual(timeline.takeThrough(5, peers, true), []);
  assert.deepEqual(timeline.takeThrough(6, peers, true), []);
});
