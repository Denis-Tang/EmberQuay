import {BODY_RADIUS, bodyHeight, eyeHeight, playerFits} from '../src/player-collision.js';
import {BOT_NAMES, canSee, chest, createLanBots} from './lan-bots.mjs';
import {BOT_SPAWN_SHIELD, SHOT_RANGE, botDamage} from '../src/bot-gunner.js';
import {traceLanHitboxes} from '../src/lan-hitboxes.js';
import {BUTTONS, EPS, FIRE, HEAVY, JUMP, LAN_WEAPONS as WEAPONS, PITCH_LIMIT, RELOAD, SUBSTEP as MAX_STEP,
  beginReload, inputEdges, stepMovement} from '../src/lan-movement.js';

const INPUT_TIMEOUT = .3, MAX_INPUTS = 6, RESPAWN_SECONDS = 2.18; // Timeout is measured in simulation seconds.
const FIRST_SPAWN_SHIELD = 1.25, RESPAWN_SHIELD = 1.55;
// At 60 Hz a sustained second queued frame adds a full 16.7 ms.
const DEEP_INPUT_DEPTH = 2, DEEP_INPUT_SLICES = 6;
const HISTORY_SECONDS = .3, MAX_REWIND = .2, HISTORY_SIZE = Math.ceil(HISTORY_SECONDS/MAX_STEP)+1;
const TAU = 2 * Math.PI;
const KNIFE_REACH = 1.85, KNIFE_CONTACT = .09, KNIFE_HEAVY_CONTACT = .23;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b-a)*t;
const historySlice = time => Math.floor((time+EPS)/MAX_STEP);
function yawAngle(yaw) {
  const angle = yaw % TAU;
  return angle > Math.PI ? angle - TAU : angle < -Math.PI ? angle + TAU : angle;
}

function mergeOldestInput(inputs) {
  const skipped = inputs.shift(), next = inputs[0];
  next.edges |= skipped.control.weapon === next.control.weapon ? skipped.edges : skipped.edges & JUMP;
}

// Matches the first-person YXZ camera: forward is -Z at yaw/pitch zero.
function direction(yaw, pitch, x = 0, y = 0) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const vertical = y*cp + sp, depth = y*sp - cp, len = Math.hypot(x, y, 1);
  return {x: (x*cy + depth*sy)/len, y: vertical/len, z: (depth*cy - x*sy)/len};
}

export function createMatch(world, {players = [], botCount = 0, seconds = 300, winScore = 30, random = Math.random, initialSpawns = []} = {}) {
  if (!Array.isArray(players) || players.length > 4 || !Number.isFinite(seconds) || seconds < 0 ||
      !Number.isInteger(botCount) || botCount < 0 || botCount > BOT_NAMES.length ||
      !Number.isSafeInteger(winScore) || winScore < 1 || !Array.isArray(initialSpawns)) throw new RangeError('Invalid match options');
  // Node verification can arrange starting poses; these never replace map respawns.
  for (const [index, pose] of initialSpawns.entries()) {
    const {x, y = 0, z, yaw, pitch = 0} = pose ?? {};
    if (![x, y, z, yaw, pitch].every(Number.isFinite) || Math.abs(pitch) > PITCH_LIMIT || !playerFits(world, x, y, z)) {
      throw new RangeError(`Invalid initial spawn at index ${index}`);
    }
  }
  const spawns = world.spawnPoints.filter(s => playerFits(world, s.x, s.y ?? 0, s.z));
  if ((players.length || botCount) && !spawns.length) throw new Error('World has no valid player spawns');
  const roster = new Map();
  const bots = botCount ? createLanBots(world, spawns, random) : null;
  let clock = 0, over = seconds === 0, events = [];

  function liveOpponents(p) {
    return [...roster.values()].filter(other => other !== p && other.connected && other.alive && !other.staged);
  }

  function occupied(s, opponents) {
    const y = s.y ?? 0;
    return opponents.some(other => y < other.y+bodyHeight(other.crouch) && other.y < y+bodyHeight(s.crouch) &&
      (s.x-other.x)**2 + (s.z-other.z)**2 < (2*BODY_RADIUS)**2);
  }

  function chooseSpawn(p, opponents = liveOpponents(p)) {
    let best, score = -Infinity;
    function consider(s) {
      if (occupied(s, opponents)) return;
      let nearest = Infinity, second = Infinity, threat;
      for (const other of opponents) {
        const distance = (s.x-other.x)**2 + (s.z-other.z)**2;
        if (distance < nearest) { second = nearest; nearest = distance; threat = other; }
        else if (distance < second) second = distance;
      }
      let value = Math.min(28, Math.sqrt(nearest)) + .24 * Math.min(24, Math.sqrt(second)) + random() * 2.1;
      if (nearest < 1.5 * 1.5) value -= 100;
      if (threat && nearest < 28 * 28 && canSee(world, s.x, (s.y ?? 0)+1.47, s.z, threat.x, chest(threat)+.09, threat.z)) value -= 4.5;
      if (value > score) { score = value; best = s; }
    }
    for (const s of spawns) consider(s);
    // A small layout can run out of clear authored markers. Try nearby legal space,
    // rather than putting a newly joined or respawning actor inside an existing one.
    if (!best) for (const s of spawns) {
      for (const distance of [.72, 1.44, 2.88]) for (let i = 0; i < 8; i++) {
        const angle = i*Math.PI/4;
        const x = s.x+Math.cos(angle)*distance, z = s.z+Math.sin(angle)*distance;
        if (playerFits(world, x, s.y ?? 0, z)) consider({...s, x, z});
      }
    }
    return best;
  }

  function place(p, s) {
    Object.assign(p, {
      x: s.x, y: s.y ?? 0, z: s.z, yaw: yawAngle(s.yaw ?? 0), pitch: s.pitch ?? 0,
      vx: 0, vy: 0, vz: 0, crouch: 0, grounded: (s.y ?? 0) === 0,
    });
  }

  function spawn(p, s = chooseSpawn(p), shield = p.kind === 'bot' ? BOT_SPAWN_SHIELD : RESPAWN_SHIELD) {
    if (!s) return false;
    place(p, s);
    Object.assign(p, {
      hp: 100, alive: true, historyStart: clock, shieldUntil: clock+shield, sprint: false, aim: false, sniperUnscopeLatch: false, weapon: p.primary,
      reloadFor: 0, equipFor: 0, respawnFor: 0, slashFor: 0, slashHeavy: false, control: null, edges: 0, inputs: [],
      deepInputSlices: 0,
      loadout: Object.fromEntries(Object.entries(WEAPONS).map(([name, w]) => [name, {ammo: w.capacity, reserve: w.spare, readyAt: 0}])),
    });
    if (p.kind === 'bot') bots.reset(p, clock);
    if (!p.staged) events.push({type: 'spawn', id: p.id});
    return true;
  }

  function join({id, name, appearance}, kind, s) {
    if (id == null || roster.has(id)) return false;
    const appearances = kind === 'human' ? 4 : BOT_NAMES.length;
    const look = Number.isInteger(appearance) && appearance >= 0 && appearance < appearances ? appearance : 0;
    const staged = kind === 'human';
    const p = {id, name, kind, appearance: look, connected: true, staged, firstEntry: staged, initialSpawn: s,
      kills: 0, deaths: 0, primary: 'rifle', lastSeq: -1, ack: -1,
      overflowDrops: 0, inputMerges: 0, history: new Array(HISTORY_SIZE)};
    const pose = s ?? (staged ? spawns[0] : undefined);
    if (!spawn(p, pose, staged ? 0 : undefined)) return false;
    recordPose(p);
    roster.set(id, p);
    return true;
  }

  for (const [index, player] of players.entries()) {
    if (player?.id == null || roster.has(player.id)) throw new Error('Player IDs must be unique');
    if (!join(player, 'human', initialSpawns[index])) throw new Error('World has no clear player spawn');
  }
  for (let i = 0, serial = 0; i < botCount; i++) {
    let id;
    do { id = `bot:${++serial}`; } while (roster.has(id));
    if (!join({id, name: BOT_NAMES[i], appearance: i}, 'bot')) throw new Error('World has no clear bot spawn');
  }

  function addPlayer(player) {
    if (over || !player || [...roster.values()].filter(p => p.kind === 'human').length >= 4) return false;
    return join(player, 'human');
  }

  function suspendPlayer(id) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || !p.connected) return false;
    Object.assign(p, {connected: false, control: null, edges: 0, inputs: [], deepInputSlices: 0, slashFor: 0, slashHeavy: false, reloadFor: 0,
      aim: false, sniperUnscopeLatch: false, sprint: false, vx: 0, vy: 0, vz: 0});
    recordPose(p);
    return true;
  }

  function resumePlayer(id) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || p.connected) return false;
    Object.assign(p, {connected: true, staged: true, firstEntry: false, initialSpawn: undefined,
      rejoinedAt: clock, lastSeq: -1, ack: -1, inputs: []});
    recordPose(p);
    return true;
  }

  function activate(p) {
    if (p.firstEntry) {
      const s = p.initialSpawn ?? chooseSpawn(p);
      if (!s) return false;
      place(p, s);
      p.shieldUntil = clock+FIRST_SPAWN_SHIELD;
      p.firstEntry = false;
      p.initialSpawn = undefined;
      events.push({type: 'spawn', id: p.id});
    } else {
      const opponents = liveOpponents(p);
      if (!playerFits(world, p.x, p.y, p.z, p.crouch) || occupied(p, opponents)) {
        const s = chooseSpawn(p, opponents);
        if (!s) return false;
        place(p, s);
      }
    }
    p.staged = false;
    // Keep the previous staged pose at this clock until the next simulation step records an active one.
    p.historyStart = clock;
    return true;
  }

  // Full held-state frames. For the sniper, aim is the client's latched scope state,
  // not the raw right mouse button. Keep short press/release edges even on queue overflow.
  function input(id, msg) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || !p.connected || over || !msg || typeof msg !== 'object' || !Number.isSafeInteger(msg.seq) || msg.seq <= p.lastSeq ||
        !Number.isFinite(msg.yaw) || !Number.isFinite(msg.pitch) || typeof msg.weapon !== 'string' ||
        !Object.hasOwn(WEAPONS, msg.weapon) || BUTTONS.some(k => typeof msg[k] !== 'boolean') ||
        (msg.heavy !== undefined && typeof msg.heavy !== 'boolean') ||
        (msg.active !== undefined && typeof msg.active !== 'boolean')) return false;
    p.lastSeq = msg.seq;
    if (!p.alive) return true;
    if (p.staged && (msg.active !== true || !activate(p))) return true;
    const prev = p.inputs.at(-1)?.control ?? p.control;
    const control = {weapon: msg.weapon, yaw: yawAngle(msg.yaw), pitch: clamp(msg.pitch, -PITCH_LIMIT, PITCH_LIMIT), heavy: Boolean(msg.heavy)};
    if (Number.isFinite(msg.view)) control.view = msg.view;
    for (const k of BUTTONS) control[k] = msg[k];
    p.inputs.push({seq: msg.seq, control, edges: inputEdges(prev, control)});
    if (p.inputs.length > MAX_INPUTS) {
      mergeOldestInput(p.inputs);
      p.overflowDrops++;
    }
    return true;
  }

  function inputQueueStats(id) {
    const p = roster.get(id);
    if (p?.kind === 'human') return {depth: p.inputs.length, overflowDrops: p.overflowDrops, merges: p.inputMerges};
  }

  function liveInputDepth(id) {
    const p = roster.get(id);
    if (p?.kind === 'human' && p.connected && p.alive && !p.staged) return p.inputs.length;
  }

  function recordPose(p) {
    // Partial steps in the same 60 Hz interval refresh its slot.
    const slice = historySlice(clock);
    const pose = p.history[slice%HISTORY_SIZE] ??= {id: p.id};
    pose.clock = clock;
    pose.x = p.x;
    pose.y = p.y;
    pose.z = p.z;
    pose.yaw = p.yaw;
    pose.pitch = p.pitch;
    pose.crouch = p.crouch;
    pose.alive = p.alive;
    pose.connected = p.connected;
    pose.staged = p.staged;
    pose.rejoinedAt = p.rejoinedAt;
  }

  function rewindTargets(shooter, at) {
    const poses = [], latest = historySlice(clock);
    for (const p of roster.values()) {
      // Current eligibility also excludes actors killed by an earlier attack in this slice.
      if (p === shooter || !p.connected || !p.alive || p.staged || at < p.historyStart) continue;
      let newer = p, end = clock;
      const first = Math.max(latest-HISTORY_SIZE+1, historySlice(p.historyStart));
      for (let slice = latest; slice >= first; slice--) {
        const older = p.history[slice%HISTORY_SIZE];
        if (!older || older.clock < p.historyStart || historySlice(older.clock) !== slice) continue;
        if (older.clock > at) { newer = older; end = older.clock; continue; }
        if (!older.alive || !older.connected || older.staged || older.rejoinedAt !== p.rejoinedAt) break;
        const t = (at-older.clock)/(end-older.clock);
        poses.push({id: p.id, connected: true, alive: true,
          x: mix(older.x, newer.x, t), y: mix(older.y, newer.y, t), z: mix(older.z, newer.z, t),
          yaw: older.yaw+yawAngle(newer.yaw-older.yaw)*t, pitch: mix(older.pitch, newer.pitch, t),
          crouch: mix(older.crouch, newer.crouch, t)});
        break;
      }
    }
    return poses;
  }

  function trace(p, o, d, max, peers = roster.values()) {
    const wall = world.impact(o, d, max);
    const distance = wall?.distance ?? max;
    const hit = traceLanHitboxes(peers, p.id, o, d, distance);
    return hit ? {...hit, victim: roster.get(hit.victim.id), d, wall: null} : {d, distance, victim: null, head: false, wall};
  }

  function shot(p, botRay) {
    const weapon = p.weapon, knife = weapon === 'knife', heavy = knife && Boolean(p.slashHeavy);
    if (knife) p.slashHeavy = false;
    const o = botRay?.o ?? {x: p.x, y: p.y+eyeHeight(p.crouch), z: p.z};
    const control = p.kind === 'human' ? p.control : null;
    const view = control?.view === undefined ? undefined : control.view+(clock-control.appliedAt);
    const peers = view !== undefined && view < clock ? rewindTargets(p, Math.max(view, clock-MAX_REWIND)) : undefined;
    let result = botRay ? trace(p, o, botRay.d, SHOT_RANGE) :
      trace(p, o, direction(p.yaw, p.pitch, 0, knife ? -.12 : 0), knife ? KNIFE_REACH : 98, peers);
    if (knife && !result.victim) {
      for (const side of [-.18, .18, -.34, .34]) {
        const swing = trace(p, o, direction(p.yaw, p.pitch, side, -.12), KNIFE_REACH, peers);
        if (swing.victim) { result = swing; break; }
      }
    }
    const {d, distance, victim, wall} = result, head = !knife && result.head;
    const reach = !botRay && !victim && !wall && !knife ? 63 : distance;
    const protectedHit = victim?.shieldUntil > clock;
    const rolledDamage = botRay && victim && !protectedHit ? botDamage(head, random) : undefined;
    events.push({type: 'shot', shooter: p.id, weapon, ...(heavy ? {heavy: true} : {}), from: [o.x, o.y, o.z],
      to: [o.x+d.x*reach, o.y+d.y*reach, o.z+d.z*reach], hit: victim?.id ?? null, head,
      wall: wall ? [wall.normal.x, wall.normal.y, wall.normal.z] : null, ...(protectedHit ? {protected: true} : {}),
      ...(rolledDamage === undefined ? {} : {damage: rolledDamage})});
    if (!victim || protectedHit) return;
    const damage = rolledDamage ?? (knife ? (heavy ? 100 : 55) : weapon === 'sniper' ? (head ? 180 : 105) :
      (head ? 112 : 37) * Math.max(.76, 1-Math.max(0, distance-26)*.0063));
    victim.hp = Math.max(0, victim.hp-damage);
    if (victim.hp > 0) return;
    Object.assign(victim, {alive: false, respawnFor: RESPAWN_SECONDS, aim: false, sniperUnscopeLatch: false, sprint: false,
      equipFor: 0, reloadFor: 0, slashFor: 0, slashHeavy: false, control: null, edges: 0, inputs: []});
    victim.deaths++;
    p.kills++;
    events.push({type: 'kill', killer: p.id, victim: victim.id, head, weapon});
    if (p.kills >= winScore) over = true;
  }

  function tick(dt) {
    const attacks = [];
    for (const p of roster.values()) {
      if (!p.connected) continue;
      if (!p.alive) {
        p.respawnFor = Math.max(0, p.respawnFor-dt);
        if (p.respawnFor <= EPS) spawn(p);
        continue;
      }
      if (p.staged) continue;
      if (p.kind === 'bot') {
        stepMovement(world, p, dt, bots.control(p, roster, clock, dt), 0);
        attacks.push(p);
        continue;
      }
      p.deepInputSlices = p.inputs.length >= DEEP_INPUT_DEPTH ? p.deepInputSlices + 1 : 0;
      if (p.deepInputSlices === DEEP_INPUT_SLICES) {
        mergeOldestInput(p.inputs);
        p.deepInputSlices = 0;
        p.inputMerges++;
      }
      if (p.inputs.length) {
        const {seq, control, edges} = p.inputs.shift();
        if (p.control && p.control.weapon !== control.weapon) p.edges &= JUMP;
        p.edges |= edges;
        p.control = {...control, appliedAt: clock, until: clock + INPUT_TIMEOUT};
        p.ack = seq;
      }
      if (p.control && p.control.until <= clock + EPS) { p.control = null; p.edges = 0; }
      const c = p.control, edges = p.edges;
      p.edges = 0;
      stepMovement(world, p, dt, c, edges);
      const w = WEAPONS[p.weapon], mag = p.loadout[p.weapon];
      if (p.slashFor > 0) {
        p.slashFor = p.slashFor > dt+EPS ? p.slashFor-dt : 0;
        if (!p.slashFor) attacks.push(p);
      }
      const wantsHeavy = Boolean(p.weapon === 'knife' && (edges & HEAVY));
      const wantsFire = Boolean((edges & FIRE) || (p.weapon === 'rifle' && c?.fire) || wantsHeavy);
      if (!wantsFire || p.equipFor || p.reloadFor || p.sprint || mag.readyAt > clock+EPS) continue;
      if (!mag.ammo && p.weapon !== 'knife') { beginReload(p); continue; }
      // Keep rifle cadence at discrete tick rates while held, without banking missed shots.
      const scheduled = p.weapon === 'rifle' && c?.fire && mag.readyAt > clock-dt ? mag.readyAt : clock;
      if (p.weapon === 'knife') {
        p.shieldUntil = clock;
        const heavy = wantsHeavy && !(edges & FIRE);
        mag.readyAt = scheduled + (heavy ? w.heavyCadence : w.cadence);
        p.slashHeavy = heavy;
        p.slashFor = heavy ? KNIFE_HEAVY_CONTACT : KNIFE_CONTACT;
      } else {
        mag.readyAt = scheduled + w.cadence;
        if (p.weapon === 'sniper') {
          // Auto-unscope immediately on actual sniper shot; ignore stale in-flight aim:true until released.
          p.aim = false;
          p.sniperUnscopeLatch = Boolean(c?.aim);
        }
        attacks.push(p);
      }
    }
    // Resolve after all movements so every shot in the tick sees the same positions.
    for (const p of attacks) {
      if (!p.alive) continue;
      if (p.kind === 'bot') bots.shoot(p, clock, shot);
      else {
        if (p.weapon !== 'knife') {
          p.shieldUntil = clock;
          p.loadout[p.weapon].ammo--;
        }
        shot(p);
      }
      if (over) break;
    }
  }

  function step(dt) {
    if (over || !Number.isFinite(dt) || dt <= 0) return;
    const end = clock+dt >= seconds-EPS ? seconds : clock+dt;
    while (!over && end-clock > EPS) {
      // Subtracting absolute clocks can shave bits off a nominal full slice.
      const remaining = end-clock;
      const slice = remaining >= MAX_STEP-EPS ? MAX_STEP : remaining;
      clock = Math.min(end, clock+slice);
      tick(slice);
      for (const p of roster.values()) if (p.connected) recordPose(p);
    }
    if (!over) { clock = end; over = clock >= seconds; }
  }

  function snapshot() {
    const players = [];
    for (const {id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
      weapon, primary, aim, loadout, reloadFor, equipFor, respawnFor, kind, appearance, connected, staged, shieldUntil,
      vx, vy, vz, sniperUnscopeLatch: latch, ack} of roster.values()) {
      const {ammo, reserve} = loadout[weapon];
      players.push({id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
        weapon, primary, aim, ammo, reserve, reloadFor, equipFor, respawnFor, kind, appearance, connected,
        vx, vy, vz, latch, shield: Math.max(0, shieldUntil-clock), ...(staged ? {staged: true} : {}), ...(kind === 'human' ? {ack} : {})});
    }
    // LAN frames serialize clock explicitly. Keep the existing replay digest input stable.
    return Object.defineProperty({time: Math.max(0, seconds-clock), over, players}, 'clock', {value: clock});
  }

  return {step, input, inputQueueStats, liveInputDepth, snapshot, addPlayer, suspendPlayer, resumePlayer,
    remove: id => roster.get(id)?.kind === 'human' && roster.delete(id), drainEvents() {
    const batch = events;
    events = [];
    return batch;
  }};
}
