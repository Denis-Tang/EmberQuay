import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';
import { Scene } from 'three';
import { createBotPool, createBots } from '../src/bots.js';
import { createMatch } from '../server/match.mjs';
import { canSee } from '../server/lan-bots.mjs';
import { loadLanLayout } from '../src/lan-layout.js';
import { random } from '../src/world-kit.js';
import { LAN_WEAPONS, SUBSTEP } from '../src/lan-movement.js';
import { lanShotIdentity } from '../src/lan-weapon.js';
import { entryFrameTiming, openingFrameTiming, intervals, timingDistribution } from './lan-timing-metrics.mjs';
import { ackP95LimitMs, motionMetrics, perceptibleSpeed, stallShareLimit, stepEpsilonMeters } from './lan-smooth-metrics.mjs';

// Replay the same socket deliveries and render instants with the friend buffer.
// This keeps the non-increase check paired even when the host misses a timer.
function referenceModes({ arrivals, samples }) {
  const buffer = createSnapshotBuffer(lanInterpolationOptions(60));
  let next = 0;
  return samples.map(({ at, received }) => {
    while (next < received) {
      const { tick, clock, at } = arrivals[next++];
      buffer.push({ tick, clock, at, players: [] }, at);
    }
    return buffer.sample(at).mode;
  });
}

function share(rows) {
  const count = rows.reduce((n, row) => n + row.expectedMovingFrames, 0);
  return count ? rows.reduce((n, row) => n + row.stalledFrames, 0) / count : null;
}

export function cadence(times, presses) {
  const gaps = intervals(times);
  const mean = gaps.length ? gaps.reduce((s, n) => s + n, 0) / gaps.length : null;
  return { count: times.length, mean, ...timingDistribution(gaps),
    p5: gaps.toSorted((a, b) => a - b)[Math.ceil(.05 * gaps.length) - 1] ?? null,
    rate: mean > 0 ? 1000 / mean : null,
    first: presses.map((t, i) => {
      const at = times.find(at => at >= t && at < (presses[i + 1] ?? Infinity));
      return at == null ? null : at - t;
    }) };
}

// Play the measured broadcast on a friend's 50 ms buffer with a fixed
// additional one-way delay. Record release to the remote renderer, not receipt.
export function observeShots(states, frames, delay) {
  const buffer = createSnapshotBuffer(lanInterpolationOptions(60));
  const timeline = createLanShotTimeline('observer', {});
  const shown = [];
  let next = 0;
  for (const { renderStarted: at } of frames) {
    while (next < states.length && states[next].at + delay <= at) {
      const { at: sent, clock, shots } = states[next++];
      buffer.push({ tick: next, clock, players: [] }, sent + delay);
      shots.forEach((e, eventIndex) => timeline.receive({ ...e, tick: next, eventIndex }));
    }
    const { tick, players } = buffer.sample(at);
    for (const e of timeline.takeThrough(tick, players)) shown.push({ ...e, at });
  }
  return shown;
}

const groups = ['hold', 'tap', 'sniper', 'light', 'heavy'];
function series(raw, rows, bySeq) {
  return Object.fromEntries(groups.map(group => {
    const presses = raw.presses.filter(p => p.group === group).map(p => p.at);
    const selected = rows.filter(e => e.group === group);
    const times = selected.map(e => e.at);
    const stats = cadence(times, presses);
    // A delayed observer may see a tap after the next press.
    if (bySeq) stats.first = presses.map(t => {
      const shot = selected.find(e => bySeq(e)?.at === t);
      return shot ? shot.at - t : null;
    });
    return [group, { ...stats, times }];
  }));
}

function presentation(raw) {
  const of = kind => raw.events.filter(e => e.kind === kind);
  const shots = of('show'), ends = of('soundEnd');
  return {
    shots: series(raw, shots),
    recoil: of('kick').length, silent: shots.filter((e, i) => !(ends[i]?.voices > e.voices)).length,
    double: shots.length - new Set(shots.map(e => e.frame)).size,
    ammoBack: raw.frames.filter((f, i, frames) => i && f.weapon === frames[i-1].weapon &&
      f.ammo > frames[i-1].ammo && !frames[i-1].reloadFor).length,
    fallback: raw.frames.flatMap(f => f.rounds).filter(([phase]) => phase === 'fallback').length,
  };
}

function comparePredictions(host, inputs, states) {
  const acks = new Map(states.toReversed().map(s => [s.ack, s]));
  const controls = new Map(inputs.map(c => [c.seq, c]));
  const rows = host.events.filter(e => e.kind === 'send' && acks.has(e.seq)).map(e => {
    const tick = acks.get(e.seq), input = controls.get(e.seq);
    const [ammo, , cooldown] = tick.arms.mags[Object.keys(LAN_WEAPONS).indexOf(input.weapon)];
    return { seq: e.seq, sent: e.at, wire: input.at - e.at, queued: tick.begin - input.at,
      ammo: e.ammo - ammo, cooldown: 1000 * (e.cooldown - cooldown) };
  });
  const rounds = host.frames.flatMap(f => f.rounds);
  const keys = phase => rounds.filter(r => r[0] === phase).map(([, seq, shotIndex, pressSeq, pressShot]) =>
    [pressSeq ?? seq, pressShot ?? shotIndex].join('/'));
  const predicted = keys('predicted'), confirmed = keys('confirmed');
  return { compared: rows.length, differences: rows.filter(r => r.ammo || Math.abs(r.cooldown) > .001),
    predicted: predicted.length, confirmed: confirmed.length,
    unconfirmed: predicted.filter(id => !confirmed.includes(id)), missing: confirmed.filter(id => !predicted.includes(id)),
    duplicate: predicted.length - new Set(predicted).size,
    send: timingDistribution(intervals(rows.map(r => r.sent))), wire: timingDistribution(rows.map(r => r.wire)),
    queued: timingDistribution(rows.map(r => r.queued)), step: timingDistribution(intervals(states
      .filter(s => s.at >= host.frames[0].done && s.at <= host.frames.at(-1).done).map(s => s.at))) };
}

// Shots can only appear on a rendered frame, and two runs sample frames independently.
// `frame` (the steady frame interval) is the only slack: the whole magazine may end one
// frame later, and any single interval may land one frame later.
export function cadencePass(a, b, frame = 0) {
  return a.count === LAN_WEAPONS.rifle.capacity && b.count === a.count &&
    b.mean > 0 && b.mean <= a.mean + frame / (a.count - 1) && b.p95 > 0 && b.p95 <= a.p95 + frame &&
    b.p5 > 0 && b.p95 - b.p5 <= a.p95 - a.p5 + frame;
}

// performance.timeOrigin can differ by ~1 ms across processes. A message
// cannot arrive before it was sent in either direction. Retain both bounds.
export function alignClocks(host, inputs, states) {
  const sent = new Map(host.events.filter(e => e.kind === 'send').map(e => [e.seq, e.at]));
  const steps = new Map(states.map(s => [s.clock, s.at]));
  const low = Math.max(...inputs.filter(i => sent.has(i.seq)).map(i => sent.get(i.seq) - i.at));
  const high = Math.min(...host.arrivals.filter(a => steps.has(a.clock)).map(a => a.at - steps.get(a.clock)));
  const shift = (low + high) / 2;
  if (!Number.isFinite(shift) || low > high) throw Error('No consistent browser/server clock alignment');
  return { alignment: { low, high, shift },
    states: states.map(s => ({ ...s, at: s.at + shift, begin: s.begin + shift })),
    inputs: inputs.map(i => ({ ...i, at: i.at + shift })) };
}

export async function measureFeel(raw) {
  const { local, host, map, spawns } = raw;
  const { alignment, states, inputs } = alignClocks(host, raw.inputs, raw.states);
  const failures = [];
  const solo = presentation(local), owner = presentation(host);
  solo.contact = series(local, local.events.filter(e => e.kind === 'contact'));
  const prediction = comparePredictions(host, inputs, states);
  const shots = states.flatMap(s => s.shots.map(e => ({ ...e, at: s.at, clock: s.clock })));
  const sends = new Map(host.events.filter(e => e.kind === 'send').map(e => [e.seq, e.at]));
  const byPress = e => host.presses.findLast(p => p.at <= sends.get(lanShotIdentity(e)[0]));
  const classify = e => ({ ...e, group: byPress(e)?.group });
  const own = shots.filter(e => e.shooter !== 'mirror').map(classify);
  const server = series(host, own, byPress);
  const remote = series(host, observeShots(states, host.frames, 25).filter(e => e.shooter !== 'mirror').map(classify), byPress);
  const mirror = series(host, shots.filter(e => e.shooter === 'mirror').map(classify), byPress);
  const observed = series(host, host.events.filter(e => e.kind === 'remote').map(classify), byPress);
  const simulation = cadence(own.filter(e => e.group === 'hold').map(e => (e.clock + e.shotOffset) * 1000), []);
  const base = solo.shots.hold, frame = timingDistribution(intervals(local.frames.map(f => f.t))).p50;
  if (!cadencePass(base, owner.shots.hold, frame)) failures.push('cadence');
  for (const [name, s] of [['owner', owner.shots.hold], ['simulation', simulation]]) {
    if (!(s.p95 > 0 && s.p5 > 0 && s.p95 <= base.p95+3 && s.p95-s.p5 <= base.p95-base.p5+frame))
      failures.push(name+'.cadence');
  }
  if (prediction.compared < 1212 || prediction.differences.length) failures.push('prediction');
  if (owner.double || owner.silent || solo.silent || owner.fallback || prediction.duplicate ||
      prediction.unconfirmed.length || prediction.missing.length) failures.push('presentation');
  for (const key of groups) {
    const n = solo.shots[key].count;
    if (n < 2 || [solo.shots, solo.contact, owner.shots, server, remote, mirror, observed].some(s =>
      s[key].count !== n || s[key].first.some(t => t == null))) failures.push(key + '.count');
  }
  const cover = await measureCover({ local, host, states, inputs, map, spawns });
  if (!coverPass(cover.local, cover.bot)) failures.push('cover.bot');
  return { alignment, solo, owner, server, remote, mirror, observed, simulation, prediction, cover, passed: !failures.length, failures };
}

export function coverPass(baseline, test) {
  return baseline.crossings > 0 && test.crossings > 0 && baseline.hits > 0 && test.hits > 0 &&
    test.late <= baseline.late && test.latest <= baseline.latest;
}

function coverStats(rows) {
  const valid = rows.filter(r => r.cover != null);
  const hits = valid.flatMap(r => r.hits.map(t => t - r.cover));
  const late = hits.filter(t => t > 0);
  return { crossings: valid.length, hits: hits.length, late: late.length, latest: Math.max(0, ...late), rows };
}

// Re-run actual AI and damage queries on the two recorded camera paths. No
// synthetic hits or health resets. Only score the first continuous occlusion.
export async function measureCover({ local, host, states, inputs, map, spawns }) {
  const world = await loadLanLayout(map);
  const visible = (f, enemy) => canSee(world, ...f.cam, enemy.x, 1.53, enemy.z);
  const walk = raw => raw.frames.filter(f => f.life != null && f.done < raw.presses[0].at + 950);
  const localFrames = walk(local), hostFrames = walk(host);
  const ticks = states.filter(s => s.at < hostFrames.at(-1).done);
  const frames = hostFrames.filter(f => f.done >= host.presses[0].at);
  const localRows = [], botRows = [];
  const pool = createBotPool(1);
  for (let seed = 1; seed <= 32; seed++) {
    const player = { ...spawns[0], y: 0, crouch: 0, alive: true, hp: 100 };
    const row = { seed, hits: [] };
    let at, elapsed = 0;
    const bots = createBots({ scene: new Scene(), map: world, pool, seed, onShot(e) {
      if (!e.hit || e.target !== player) return;
      row.hits.push(at);
      player.hp -= e.damage;
    } });
    const [enemy] = bots.actors;
    Object.assign(enemy, spawns[1], { yaw: 0 });
    for (const [i, f] of localFrames.entries()) {
      if (!i) continue;
      const dt = Math.min(.052, (f.t - localFrames[i - 1].t) / 1000);
      at = f.renderStarted;
      elapsed += dt;
      [player.x, player.z] = f.position;
      player.invulnerable = elapsed < 1.25;
      bots.update(dt, player);
      if (player.hp <= 0) break;
      if (f.done < local.presses[0].at) continue;
      if (row.cover && visible(f, enemy)) break;
      if (localFrames[i-1].done < local.presses[0].at && !visible(f, enemy)) break;
      if (!visible(f, enemy)) row.cover ??= f.done;
    }
    bots.dispose();
    localRows.push(row);
    const run = replay(seed);
    let i = 1;
    const covered = frames.map(f => {
      while (i < ticks.length - 1 && ticks[i].clock < f.remoteClock) i++;
      const a = run.enemies[i - 1], b = run.enemies[i], u = (f.remoteClock - ticks[i - 1].clock) / SUBSTEP;
      return !visible(f, { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u });
    });
    const j = covered.indexOf(true), cover = frames[j]?.done;
    const end = frames[covered.indexOf(false, j + 1)]?.done ?? Infinity;
    botRows.push({ seed, cover: j > 0 && cover < run.death ? cover : null, hits: run.hits.filter(t => t < end) });
  }
  pool.dispose();

  // Each trigger gets an independent match so a previous shot's cooldown,
  // damage and respawn cannot mask the last hittable tick.
  function replay(seed, shot) {
    const players = [{ id: 'victim' }];
    if (shot) players.push({ id: 'attacker' });
    const match = createMatch(world, { players, initialSpawns: spawns, random: random(seed), botCount: shot ? 0 : 1 });
    const hits = [], enemies = [];
    let next = 0, death = Infinity, fired = false;
    if (shot) match.input('attacker', { ...inputs[0], active: true, seq: 1, weapon: shot.weapon });
    for (const tick of ticks) {
      while (next < inputs.length && inputs[next].at <= tick.begin) match.input('victim', inputs[next++]);
      if (tick === shot?.tick) match.input('attacker', { ...inputs[0], ...shot.control,
        weapon: shot.weapon, seq: 2, fire: true, fireTap: true, active: true });
      match.step(SUBSTEP);
      const [v, enemy] = match.snapshot().players;
      if (v.alive && death === Infinity && (v.ack !== tick.ack || Math.hypot(v.x - tick.x, v.z - tick.z) > 1e-6)) {
        throw Error('Cover replay diverged at ' + tick.clock);
      }
      enemies.push(enemy);
      for (const e of match.drainEvents()) {
        if (e.type === 'shot' && e.shooter === 'attacker') fired = true;
        if (e.hit === 'victim' && !e.protected) hits.push(tick.at);
        if (e.victim === 'victim') death = tick.at;
      }
      if (tick === shot?.tick) break;
    }
    if (shot && !fired) throw Error('Missing cover shot');
    return { hits, enemies, death };
  }

  const enemy = spawns[1], cover = frames.find(f => !visible(f, enemy))?.done;
  if (!cover || !visible(frames[0], enemy) || frames.some(f => f.done > cover && visible(f, enemy))) {
    throw Error('No continuous crossing');
  }
  const attackRows = [];
  for (const delay of [0, 25, 90]) {
    const buffer = createSnapshotBuffer(lanInterpolationOptions(60));
    let next = 0;
    const views = hostFrames.map(({ renderStarted: at }) => {
      while (next < ticks.length && ticks[next].at + delay <= at) {
        const s = ticks[next++];
        buffer.push({ tick: next, clock: s.clock, players: [{ ...s, id: 'victim', y: 0, pitch: 0, yaw: 0, crouch: 0 }] }, s.at + delay);
      }
      const { clock, players } = buffer.sample(at);
      return { at, clock, target: players[0] };
    });
    for (const tick of ticks.filter(t => t.at >= cover - 120 && t.at <= cover + 300)) {
      const { at, clock, target } = views.findLast(v => v.at <= tick.begin - delay);
      const dx = enemy.x - target.x, dz = enemy.z - target.z;
      const aim = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(1.31 - 1.626, Math.hypot(dx, dz)) };
      const fire = (view, weapon = 'rifle') => replay(1, { tick, weapon, control: { ...aim, view } });
      const rewind = (tick.clock - clock) * 1000;
      const arrival = host.arrivals.find(a => a.clock >= tick.clock);
      const shown = host.frames.find(f => f.serverClock >= tick.clock);
      attackRows.push({ delay, cover, at, decision: tick.at, wait: tick.begin - at - delay,
        arrival: arrival?.at, shown: shown?.done, requestedMs: rewind,
        hits: fire(clock).hits, currentHits: fire(undefined).hits,
        cappedHits: fire(Math.max(clock, tick.clock - .14)).hits, killed: Number.isFinite(fire(clock, 'sniper').death) });
    }
  }
  return { local: coverStats(localRows), bot: coverStats(botRows), friend: coverStats(attackRows),
    authority: ticks.find(t => !canSee(world, t.x, 1.626, t.z, enemy.x, 1.53, enemy.z))?.at - cover };
}

function remoteMetrics(frames, states, ids) {
  const stats = ids.map(id => motionMetrics([], frames, states.map(s => s[id]), id).B);
  return { starvation: share(stats), modelStalls: share(stats.map(b => b.motion)),
    extrapolation: frames.filter(f => f.remoteMode === 'extrap').length / frames.length };
}

// Check actual model roots against authoritative movement. For a moving segment,
// recover the fraction displayed by projecting the model onto the simulation path.
// Use the server's wall timestamps, including early input-driven steps.
export function botAge(frames, states, ids) {
  const ages = [];
  let next = 1, mismatches = 0;
  for (const f of frames) {
    while (next < states.length && states[next].clock < f.remoteClock) next++;
    if (!states[next] || !Number.isFinite(f.remoteClock) || f.remoteMode === 'extrap' || f.remoteMode === 'starved') continue;
    for (const id of ids) {
      const a = states[next - 1][id], b = states[next][id], pos = f.remote[id];
      if (b.life == null || a.life !== b.life || b.life !== f.remoteLife[id]) continue;
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      if (length < perceptibleSpeed * (b.clock - a.clock)) continue;
      const u = (f.remoteClock - a.clock) / (b.clock - a.clock);
      if (!pos || Math.hypot(pos[0] - a.x - u * dx, pos[2] - a.z - u * dz) > stepEpsilonMeters) {
        mismatches++;
        continue;
      }
      const shown = ((pos[0] - a.x) * dx + (pos[2] - a.z) * dz) / (length * length);
      ages.push(f.renderStarted - (a.at + Math.min(1, Math.max(0, shown)) * (b.at - a.at)));
    }
  }
  return { ...timingDistribution(ages), mismatches };
}

export function summarize(raw, server) {
  const { frames, move, hit, blockingMs, arrivals, origin } = raw;
  const steady = frames.filter(f => f.t >= frames[0].t + 2000);
  const ids = Object.keys(steady[0].remoteLife);
  if (ids.length !== 6 || steady.some(f => Object.keys(f.remoteLife).length !== 6)) throw Error('Expected six bots');
  const states = server ? server.map(({ clock, at, players }) => {
    const row = { clock };
    for (const p of players) row[p.kind === 'bot' ? p.id : 'self'] =
      { clock, at: at - origin, x: p.x, z: p.z, life: p.alive && !p.staged ? p.deaths : null };
    return row;
  }) : frames.map(f => {
    const pose = ([x, z], life) => ({ clock: f.serverClock, at: f.renderStarted, x, z, life });
    return { clock: f.serverClock, self: pose(f.position, f.life),
      ...Object.fromEntries(ids.map(id => [id, pose(f.local[id], f.remoteLife[id])])) };
  });
  const { A } = motionMetrics(steady, [], states.map(s => s.self), 'self');
  const modes = server && referenceModes(raw);
  const reference = modes && remoteMetrics(steady.map(f => ({ ...f, remoteMode: modes[f.sample] })), states, ids);
  const start = frames[move?.index];
  function response(changed) {
    const response = start && frames.slice(move.index + 1).find(f => f.life === start.life && changed(f));
    return response && response.done - move.at < 200 ? response.done - move.at : null;
  }
  const fire = frames.find(f => f.shotTiming);
  return {
    entry: entryFrameTiming(frames, { blockingMs }), firstShot: openingFrameTiming(frames),
    steady: timingDistribution(intervals(steady.map(f => f.t))),
    moveMs: response(f => Math.hypot(f.cam[0] - start.cam[0], f.cam[2] - start.cam[2]) > stepEpsilonMeters),
    turnMs: response(f => Math.abs(f.yaw - start.yaw) > 1e-5),
    shotOnPress: Boolean(fire && frames.find(f => f.fire) === fire && fire.modelFires === 1 &&
      (!server || (fire.predictedShots === 1 && !frames.some(f => f.rounds.some(([phase]) => phase === 'fallback'))))),
    hitMs: hit != null && fire ? hit - fire.done : null,
    botMs: botAge(steady, states, ids), cameraStalls: A.stallShare, motionStalls: A.motion.stallShare,
    ...remoteMetrics(steady, states, ids), reference,
    arrivalMs: server && timingDistribution(intervals(arrivals.map(a => a.at))),
  };
}

export function compareParity(local, host) {
  const failures = [];
  const check = (label, ok) => { if (!ok) failures.push(label); };
  const within = (value, limit) => Number.isFinite(value) && value >= 0 && value <= limit;
  for (const [path, m] of Object.entries({ local, host })) {
    check(path + '.entry', m.entry.passed && m.entry.newPrograms === 0);
    check(path + '.firstShot', m.firstShot.passed && m.shotOnPress);
    check(path + '.steady', m.steady.samples >= 60 && m.steady.p50 > 0 && m.steady.p95 >= m.steady.p50);
    check(path + '.botMs', m.botMs.samples >= 60 && !m.botMs.mismatches && within(m.botMs.p95, path === 'local' ? .001 : 25));
    for (const key of ['cameraStalls', 'motionStalls', 'modelStalls', 'starvation', 'extrapolation']) {
      check(path + '.' + key, within(m[key], stallShareLimit));
    }
  }
  const frame = local.steady.p50;
  for (const key of ['entryMs', 'maxMs']) check(key, within(host.entry[key], local.entry[key] + frame));
  check('firstShotMs', within(host.firstShot.firstShotMs, local.firstShot.firstShotMs + frame));
  for (const key of ['moveMs', 'turnMs', 'hitMs']) {
    // Both the authority wait and the next render must fit in the hit budget.
    const extra = key === 'hitMs' ? ackP95LimitMs : key === 'moveMs' ? Math.min(frame, 6.9) : frame;
    check(key, within(local[key], Infinity) && within(host[key], local[key] + extra));
  }
  for (const key of ['p50', 'p95']) check(key, host.steady[key] <= local.steady[key] * 1.10);
  for (const key of ['starvation', 'extrapolation']) {
    check(key + ' vs 50ms', Number.isFinite(host.reference?.[key]) && host[key] <= host.reference[key]);
  }
  return { passed: failures.length === 0, failures };
}

// Resolve the first press by sequence, then its ACK by snapshot clock.
// Keep the split around the server step independent of process clock offsets.
export function feedbackTiming(host, inputs, states) {
  const input = inputs.find(i => i.fire);
  const sent = input && host.events.find(e => e.kind === 'send' && e.seq === input.seq);
  const ack = input && states.find(s => s.players[0].ack === input.seq);
  const arrival = ack && host.arrivals.find(a => a.clock === ack.clock);
  const fire = host.frames.find(f => f.shotTiming);
  if (!sent || !arrival || !fire || host.hit == null) return null;
  return { seq: input.seq, sendToFrame: fire.done - sent.at, queue: ack.begin - input.at,
    step: ack.at - ack.begin, transport: arrival.at - sent.at - (ack.at - input.at),
    arrivalToDisplay: host.hit - arrival.at };
}
