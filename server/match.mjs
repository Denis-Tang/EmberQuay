import {BODY_RADIUS, bodyHeight, eyeHeight, playerFits} from '../src/player-collision.js';
import {BOT_NAMES, canSee, chest, createLanBots} from './lan-bots.mjs';
import {BOT_SPAWN_SHIELD, DEFAULT_BOT_DIFFICULTY, SHOT_RANGE, botDamage, isBotCount, isBotDifficulty} from '../src/bot-gunner.js';
import {traceLanHitboxes} from '../src/lan-hitboxes.js';
import {BUTTONS, EPS, FIRE, HEAVY, JUMP, LAN_WEAPONS as WEAPONS, PITCH_LIMIT, SUBSTEP as MAX_STEP,
  inputEdges, stepMovement, validInputButtons, yawAngle} from '../src/lan-movement.js';
import {gunDamage, newLanLoadout, packLanWeapons, shotDirection, stepLanWeapon} from '../src/lan-weapon.js';
import {STYLE_IDS} from '../src/viewmodel-styles.js';

const INPUT_TIMEOUT = .3, MAX_INPUTS = 6, RESPAWN_SECONDS = 2.18; // Timeout is measured in simulation seconds.
const FIRST_SPAWN_SHIELD = 1.25, RESPAWN_SHIELD = 1.55;
// At 60 Hz a sustained second queued frame adds a full 16.7 ms.
const DEEP_INPUT_DEPTH = 2, DEEP_INPUT_SLICES = 6;
const HISTORY_SECONDS = .3, MAX_REWIND = .2, HISTORY_SIZE = Math.ceil(HISTORY_SECONDS/MAX_STEP)+1;
const KNIFE_REACH = 1.85;
const BOT_UNIFORMS = 6;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b-a)*t;
const historySlice = time => Math.floor((time+EPS)/MAX_STEP);

function mergeOldestInput(inputs) {
  const skipped = inputs.shift(), next = inputs[0];
  if (skipped.control.weapon !== next.control.weapon) {
    next.edges |= skipped.edges & JUMP;
    return;
  }
  // Keep the source of each edge through repeated merges. The later frame still owns the ACK and pose.
  if (skipped.edges & FIRE) {
    const {yaw, pitch, fireEdge} = skipped.control;
    next.control.fireEdge = fireEdge ?? {seq: skipped.seq, yaw, pitch};
    // A second rifle press during cooldown owns the subsequent held rounds.
    if (next.control.weapon === 'rifle' && (next.edges & FIRE)) next.control.fireEdge.repress = next.seq;
  }
  if (skipped.edges & HEAVY) next.control.heavySeq = skipped.control.heavySeq ?? skipped.seq;
  next.edges |= skipped.edges;
}

export function createMatch(world, {players = [], botCount = 0, botDifficulty = DEFAULT_BOT_DIFFICULTY, seconds = 300, winScore = 30, random = Math.random, initialSpawns = []} = {}) {
  if (!Array.isArray(players) || players.length > 4 || !Number.isFinite(seconds) || seconds < 0 ||
      !isBotCount(botCount) || botCount > BOT_NAMES.length || !isBotDifficulty(botDifficulty) ||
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
  const bots = botCount ? createLanBots(world, spawns, random, botDifficulty) : null;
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
      hp: 100, alive: true, historyStart: clock, shieldUntil: clock+shield, sprint: false, aim: false, rezoom: false, weapon: p.primary,
      reloadFor: 0, equipFor: 0, respawnFor: 0, slashFor: 0, slash: null, control: null, edges: 0, inputs: [],
      deepInputSlices: 0, burst: 0, adsBlend: 0, emptyHeld: false, shotSeq: p.ack, shotIndex: 0, riflePress: undefined,
      loadout: newLanLoadout(),
    });
    if (p.kind === 'bot') bots.reset(p, clock);
    if (!p.staged) events.push({type: 'spawn', id: p.id});
    return true;
  }

  function join({id, name, appearance, primary}, kind, s) {
    if (id == null || roster.has(id)) return false;
    const appearances = kind === 'human' ? 4 : BOT_UNIFORMS;
    const look = Number.isInteger(appearance) && appearance >= 0 && appearance < appearances ? appearance : 0;
    const staged = kind === 'human';
    const startPrimary = kind === 'human' && (primary === 'rifle' || primary === 'sniper') ? primary : 'rifle';
    const p = {id, name, kind, appearance: look, connected: true, staged, firstEntry: staged, initialSpawn: s,
      kills: 0, deaths: 0, primary: startPrimary, lastSeq: -1, ack: -1,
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
    if (!join({id, name: BOT_NAMES[i], appearance: i % BOT_UNIFORMS}, 'bot', initialSpawns[players.length+i])) throw new Error('World has no clear bot spawn');
  }

  function addPlayer(player) {
    if (over || !player || [...roster.values()].filter(p => p.kind === 'human').length >= 4) return false;
    return join(player, 'human');
  }

  function suspendPlayer(id) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || !p.connected) return false;
    Object.assign(p, {connected: false, control: null, edges: 0, inputs: [], deepInputSlices: 0, slashFor: 0, slash: null, reloadFor: 0,
      aim: false, rezoom: false, burst: 0, adsBlend: 0, emptyHeld: false, riflePress: undefined,
      sprint: false, vx: 0, vy: 0, vz: 0});
    recordPose(p);
    return true;
  }

  function resumePlayer(id) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || p.connected) return false;
    Object.assign(p, {connected: true, staged: true,
      rejoinedAt: clock, lastSeq: -1, ack: -1, shotSeq: -1, shotIndex: 0, inputs: []});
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

  // Capture edges once on receipt. A reused held frame must never repeat a tap.
  function input(id, msg) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || !p.connected || over || !msg || typeof msg !== 'object' || !Number.isSafeInteger(msg.seq) || msg.seq <= p.lastSeq ||
        !Number.isFinite(msg.yaw) || !Number.isFinite(msg.pitch) || typeof msg.weapon !== 'string' ||
        !Object.hasOwn(WEAPONS, msg.weapon) || !validInputButtons(msg)) return false;
    p.lastSeq = msg.seq;
    // Cosmetics follow the latest valid input, independently of the movement queue.
    if (STYLE_IDS.includes(msg.handStyle)) p.handStyle = msg.handStyle;
    if (STYLE_IDS.includes(msg.weaponStyle)) (p.weaponStyles ??= {})[msg.weapon] = msg.weaponStyle;
    if (!p.alive) {
      if (msg.weapon === 'rifle' || msg.weapon === 'sniper') p.primary = msg.weapon;
      return true;
    }
    if (p.staged && (msg.active !== true || !activate(p))) return true;
    const prev = p.inputs.at(-1)?.control ?? p.control;
    const control = {weapon: msg.weapon, yaw: yawAngle(msg.yaw), pitch: clamp(msg.pitch, -PITCH_LIMIT, PITCH_LIMIT), heavy: Boolean(msg.heavy)};
    if (msg.weapon === 'sniper' || msg.weapon === 'pistol') control.fireTap = msg.fireTap;
    if (msg.weapon === 'sniper') {
      control.aimTap = msg.aimTap;
      control.autoRezoom = msg.autoRezoom;
    }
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
        const span = end - older.clock;
        const t = span > 0 ? (at - older.clock) / span : 0;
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

  function shot(p, botRay, attack) {
    const weapon = p.weapon, knife = weapon === 'knife', heavy = Boolean(attack?.heavy);
    const o = botRay?.o ?? attack?.origin ?? {x: p.x, y: p.y+eyeHeight(p.crouch), z: p.z};
    const control = p.kind === 'human' ? p.control : null;
    const shotOffset = attack?.shotOffset ?? 0;
    const view = control?.view === undefined ? clock+shotOffset : control.view+(clock-control.appliedAt)+shotOffset;
    const peers = view < clock ? rewindTargets(p, Math.max(view, clock-MAX_REWIND)) : undefined;
    let result = botRay ? trace(p, o, botRay.d, SHOT_RANGE) :
      trace(p, o, attack.direction, knife ? KNIFE_REACH : 98, peers);
    if (knife && !result.victim) {
      for (const side of [-.18, .18, -.34, .34]) {
        const swing = trace(p, o, shotDirection(p.yaw, p.pitch, side, -.12), KNIFE_REACH, peers);
        if (swing.victim) { result = swing; break; }
      }
    }
    const {d, distance, victim, wall} = result, head = !knife && result.head;
    const reach = !botRay && !victim && !wall && !knife ? 63 : distance;
    const protectedHit = victim?.shieldUntil > clock+shotOffset;
    const rolledDamage = botRay && victim && !protectedHit ? botDamage(head, random, botDifficulty) : undefined;
    events.push({type: 'shot', shooter: p.id, shooterDeaths: p.deaths, weapon,
      ...(attack ? {seq: attack.seq, shotIndex: attack.shotIndex} : {}),
      ...(attack?.pressSeq === undefined ? {} : {pressSeq: attack.pressSeq, pressShot: attack.pressShot, shotOffset}),
      ...(heavy ? {heavy: true} : {}), from: [o.x, o.y, o.z],
      to: [o.x+d.x*reach, o.y+d.y*reach, o.z+d.z*reach], hit: victim?.id ?? null, head,
      wall: wall ? [wall.normal.x, wall.normal.y, wall.normal.z] : null, ...(protectedHit ? {protected: true} : {}),
      ...(rolledDamage === undefined ? {} : {damage: rolledDamage})});
    if (!victim || protectedHit) return;
    const damage = rolledDamage ?? (knife ? (heavy ? 100 : 55) : gunDamage(weapon, head, distance));
    victim.hp = Math.max(0, victim.hp-damage);
    if (victim.hp > 0) return;
    Object.assign(victim, {alive: false, respawnFor: RESPAWN_SECONDS, aim: false, rezoom: false, sprint: false,
      equipFor: 0, reloadFor: 0, slashFor: 0, slash: null, control: null, edges: 0, inputs: []});
    victim.deaths++;
    p.kills++;
    // Use the current corpse position, not the rewound hitbox pose or a later respawn.
    events.push({type: 'kill', killer: p.id, victim: victim.id, head, weapon,
      style: p.weaponStyles?.[weapon] ?? 'tactical', victimDeaths: victim.deaths, pos: [victim.x, victim.y, victim.z]});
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
        attacks.push({p});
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
      const start = {yaw: p.yaw, pitch: p.pitch, x: p.x, y: p.y, z: p.z, crouch: p.crouch};
      const scope = stepMovement(world, p, dt, c, edges);
      const action = stepLanWeapon(p, dt, c, edges, p.ack, scope, start);
      if (action?.fired?.shotOffset < 0) {
        const t = 1+action.fired.shotOffset/dt;
        action.fired.origin = {x: mix(start.x, p.x, t), z: mix(start.z, p.z, t),
          y: mix(start.y, p.y, t)+eyeHeight(mix(start.crouch, p.crouch, t))};
      }
      // All attackers lose protection at fire/windup, before any hit is resolved.
      if (action?.fired) p.shieldUntil = Math.min(p.shieldUntil, clock+(action.fired.shotOffset ?? 0));
      if (action?.contact) attacks.push({p, attack: action.contact});
    }
    // Resolve only after movement. Keep roster order for simultaneous contacts.
    attacks.sort((a, b) => (a.attack?.shotOffset ?? 0)-(b.attack?.shotOffset ?? 0));
    for (const {p, attack} of attacks) {
      if (!p.alive || over) {
        // A prior attack killed this shooter or ended the round before their shot resolved.
        if (attack && attack.weapon !== 'knife') p.loadout[attack.weapon].ammo++;
        continue;
      }
      if (p.kind === 'bot') bots.shoot(p, clock, shot);
      else shot(p, null, attack);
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
    for (const p of roster.values()) {
      const {id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
      weapon, primary, aim, loadout, reloadFor, equipFor, respawnFor, kind, appearance, handStyle, connected, staged, shieldUntil,
      vx, vy, vz, rezoom, ack} = p;
      const {ammo, reserve} = loadout[weapon];
      players.push({id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
        weapon, primary, aim, ammo, reserve, reloadFor, equipFor, respawnFor, kind, appearance, connected,
        vx, vy, vz, rezoom, shield: Math.max(0, shieldUntil-clock), ...(staged ? {staged: true} : {}),
        ...(kind === 'human' ? {ack, arms: packLanWeapons(p), ...(handStyle && {handStyle})} : {})});
    }
    // LAN frames serialize clock explicitly. Keep the existing replay digest input stable.
    return Object.defineProperty({time: Math.max(0, seconds-clock), over, players}, 'clock', {value: clock});
  }

  return {step, input, inputQueueStats, liveInputDepth, snapshot, addPlayer, suspendPlayer, resumePlayer,
    hasEntered: id => roster.get(id)?.firstEntry === false,
    remove: id => roster.get(id)?.kind === 'human' && roster.delete(id), drainEvents() {
    const batch = events;
    events = [];
    return batch;
  }};
}
