import {BODY_RADIUS, bodyHeight, eyeHeight, playerFits, stepPlayer} from '../src/player-collision.js';
import {BOT_NAMES, createLanBots} from './lan-bots.mjs';
import {traceLanHitboxes} from '../src/lan-hitboxes.js';

const BUTTONS = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'fire', 'aim', 'reload'];
const JUMP = 1, FIRE = 2, RELOAD = 4, HEAVY = 8;
const INPUT_TIMEOUT = .3, RESPAWN_SECONDS = 2.18, MAX_STEP = 1/60;
const PITCH_LIMIT = 86 * Math.PI / 180, TAU = 2 * Math.PI, EPS = 1e-8;
const WEAPONS = {
  rifle: {capacity: 30, spare: 120, reload: 1.2, draw: .34, cadence: 60/680},
  sniper: {capacity: 5, spare: 20, reload: 2, draw: .56, cadence: .94},
  knife: {capacity: 0, spare: 0, reload: 0, draw: .42, cadence: .42, heavyCadence: .72},
};
const KNIFE_REACH = 1.85, KNIFE_CONTACT = .09, KNIFE_HEAVY_CONTACT = .23;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function yawAngle(yaw) {
  const angle = yaw % TAU;
  return angle > Math.PI ? angle - TAU : angle < -Math.PI ? angle + TAU : angle;
}

// Matches the first-person YXZ camera: forward is -Z at yaw/pitch zero.
function direction(yaw, pitch, x = 0, y = 0) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const vertical = y*cp + sp, depth = y*sp - cp, len = Math.hypot(x, y, 1);
  return {x: (x*cy + depth*sy)/len, y: vertical/len, z: (depth*cy - x*sy)/len};
}

function move(world, p, dt, c, edges) {
  let ahead = Number(c?.forward ?? false) - Number(c?.back ?? false);
  let across = Number(c?.right ?? false) - Number(c?.left ?? false);
  const n = Math.hypot(ahead, across);
  if (n > 1) { ahead /= n; across /= n; }
  const crouch = c?.crouch ?? false, low = crouch || p.crouch > 0;
  if (p.sniperUnscopeLatch && (!c || !c.aim || p.weapon !== 'sniper')) p.sniperUnscopeLatch = false;
  const allowAim = Boolean(c?.aim && !(p.weapon === 'sniper' && p.sniperUnscopeLatch));
  p.aim = Boolean(allowAim && !p.equipFor && (p.weapon === 'sniper' || (p.weapon === 'rifle' && !p.reloadFor)));
  p.sprint = Boolean(c?.sprint && ahead > 0 && !low && !p.aim && !p.reloadFor && !c.fire && !c.heavy && !(edges & (FIRE | HEAVY)));
  const speed = (low ? (p.aim ? 1.76 : 2.32) : p.sprint ? 7.05 : p.aim ? 3.0 : 5.35) * (p.weapon === 'knife' ? 1.12 : 1);
  const s = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const response = n ? (p.grounded ? (crouch ? 22 : 17) : 4.4) : 22;
  const blend = 1 - Math.exp(-response*dt);
  p.vx += ((across*cos - ahead*s)*speed - p.vx)*blend;
  p.vz += ((-across*s - ahead*cos)*speed - p.vz)*blend;
  if ((edges & JUMP) && p.grounded) { p.vy = 5.51; p.grounded = false; }
  stepPlayer(world, p, dt, crouch);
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
    return [...roster.values()].filter(other => other !== p && other.connected && other.alive);
  }

  function occupied(s, opponents) {
    const y = s.y ?? 0;
    return opponents.some(other => y < other.y+bodyHeight(other.crouch) && other.y < y+bodyHeight(s.crouch) &&
      (s.x-other.x)**2 + (s.z-other.z)**2 < (2*BODY_RADIUS)**2);
  }

  function chooseSpawn(p, opponents = liveOpponents(p)) {
    // Prefer the legal authored position farthest from its nearest live opponent. Randomize ties only.
    let best = -Infinity, candidates = [];
    function consider(s) {
      if (occupied(s, opponents)) return;
      let nearest = Infinity;
      for (const other of opponents) nearest = Math.min(nearest, (s.x-other.x)**2 + (s.z-other.z)**2);
      if (nearest > best) { best = nearest; candidates = []; }
      if (nearest === best) candidates.push(s);
    }
    for (const s of spawns) consider(s);
    // A small layout can run out of clear authored markers. Try nearby legal space,
    // rather than putting a newly joined or respawning actor inside an existing one.
    if (!candidates.length) for (const s of spawns) {
      for (const distance of [.72, 1.44, 2.88]) for (let i = 0; i < 8; i++) {
        const angle = i*Math.PI/4;
        const x = s.x+Math.cos(angle)*distance, z = s.z+Math.sin(angle)*distance;
        if (playerFits(world, x, s.y ?? 0, z)) consider({...s, x, z});
      }
    }
    return candidates.length <= 1 ? candidates[0] : candidates[Math.floor(random()*candidates.length)];
  }

  function place(p, s) {
    Object.assign(p, {
      x: s.x, y: s.y ?? 0, z: s.z, yaw: yawAngle(s.yaw ?? 0), pitch: s.pitch ?? 0,
      vx: 0, vy: 0, vz: 0, crouch: 0, grounded: (s.y ?? 0) === 0,
    });
  }

  function spawn(p, s = chooseSpawn(p)) {
    if (!s) return false;
    place(p, s);
    Object.assign(p, {
      hp: 100, alive: true, sprint: false, aim: false, sniperUnscopeLatch: false, weapon: p.primary,
      reloadFor: 0, equipFor: 0, respawnFor: 0, slashFor: 0, slashHeavy: false, control: null, edges: 0,
      loadout: Object.fromEntries(Object.entries(WEAPONS).map(([name, w]) => [name, {ammo: w.capacity, reserve: w.spare, readyAt: 0}])),
    });
    if (p.kind === 'bot') bots.reset(p, clock);
    events.push({type: 'spawn', id: p.id});
    return true;
  }

  function join({id, name, appearance}, kind, s) {
    if (id == null || roster.has(id)) return false;
    const appearances = kind === 'human' ? 4 : BOT_NAMES.length;
    const look = Number.isInteger(appearance) && appearance >= 0 && appearance < appearances ? appearance : 0;
    const p = {id, name, kind, appearance: look, connected: true, kills: 0, deaths: 0, primary: 'rifle', lastSeq: -1};
    if (!spawn(p, s)) return false;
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
    Object.assign(p, {connected: false, control: null, edges: 0, slashFor: 0, slashHeavy: false, reloadFor: 0,
      aim: false, sniperUnscopeLatch: false, sprint: false, vx: 0, vy: 0, vz: 0});
    return true;
  }

  function resumePlayer(id) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || p.connected) return false;
    if (p.alive) {
      const opponents = liveOpponents(p);
      if (!playerFits(world, p.x, p.y, p.z, p.crouch) || occupied(p, opponents)) {
        const s = chooseSpawn(p, opponents);
        if (!s) return false;
        place(p, s);
      }
    }
    p.connected = true;
    p.lastSeq = -1;
    return true;
  }

  // Full held-state frames. For the sniper, aim is the client's latched scope state,
  // not the raw right mouse button. Keep short press/release edges until the next tick.
  function input(id, msg) {
    const p = roster.get(id);
    if (p?.kind !== 'human' || !p.connected || over || !msg || typeof msg !== 'object' || !Number.isSafeInteger(msg.seq) || msg.seq <= p.lastSeq ||
        !Number.isFinite(msg.yaw) || !Number.isFinite(msg.pitch) || typeof msg.weapon !== 'string' ||
        !Object.hasOwn(WEAPONS, msg.weapon) || BUTTONS.some(k => typeof msg[k] !== 'boolean') ||
        (msg.heavy !== undefined && typeof msg.heavy !== 'boolean')) return false;
    p.lastSeq = msg.seq;
    if (!p.alive) return true;
    const prev = p.control;
    if (prev && prev.weapon !== msg.weapon) p.edges &= JUMP;
    if (msg.jump && !prev?.jump) p.edges |= JUMP;
    if (msg.fire && !prev?.fire) p.edges |= FIRE;
    if (msg.heavy && !prev?.heavy) p.edges |= HEAVY;
    if (msg.reload && !prev?.reload) p.edges |= RELOAD;
    const next = {weapon: msg.weapon, yaw: yawAngle(msg.yaw), pitch: clamp(msg.pitch, -PITCH_LIMIT, PITCH_LIMIT), until: clock + INPUT_TIMEOUT, heavy: Boolean(msg.heavy)};
    for (const k of BUTTONS) next[k] = msg[k];
    p.control = next;
    return true;
  }

  function beginReload(p) {
    const w = WEAPONS[p.weapon], mag = p.loadout[p.weapon];
    if (!p.equipFor && !p.reloadFor && mag.ammo < w.capacity && mag.reserve > 0) p.reloadFor = w.reload;
  }

  function trace(p, o, d, max) {
    const wall = world.impact(o, d, max);
    const distance = wall?.distance ?? max;
    const hit = traceLanHitboxes(roster.values(), p.id, o, d, distance);
    return hit ? {...hit, d, wall: null} : {d, distance, victim: null, head: false, wall};
  }

  function shot(p) {
    const weapon = p.weapon, knife = weapon === 'knife', heavy = knife && Boolean(p.slashHeavy);
    if (knife) p.slashHeavy = false;
    const o = {x: p.x, y: p.y+eyeHeight(p.crouch), z: p.z};
    let result = trace(p, o, direction(p.yaw, p.pitch, 0, knife ? -.12 : 0), knife ? KNIFE_REACH : 98);
    if (knife && !result.victim) {
      for (const side of [-.18, .18, -.34, .34]) {
        const swing = trace(p, o, direction(p.yaw, p.pitch, side, -.12), KNIFE_REACH);
        if (swing.victim) { result = swing; break; }
      }
    }
    const {d, distance, victim, wall} = result, head = !knife && result.head;
    const reach = !victim && !wall && !knife ? 63 : distance;
    events.push({type: 'shot', shooter: p.id, weapon, ...(heavy ? {heavy: true} : {}), from: [o.x, o.y, o.z],
      to: [o.x+d.x*reach, o.y+d.y*reach, o.z+d.z*reach], hit: victim?.id ?? null, head,
      wall: wall ? [wall.normal.x, wall.normal.y, wall.normal.z] : null});
    if (!victim) return;
    const damage = knife ? (heavy ? 100 : 55) : weapon === 'sniper' ? (head ? 180 : 105) :
      (head ? 112 : 37) * Math.max(.76, 1-Math.max(0, distance-26)*.0063);
    victim.hp = Math.max(0, victim.hp-damage);
    if (victim.hp > 0) return;
    Object.assign(victim, {alive: false, respawnFor: RESPAWN_SECONDS, aim: false, sniperUnscopeLatch: false, sprint: false,
      equipFor: 0, reloadFor: 0, slashFor: 0, slashHeavy: false, control: null, edges: 0});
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
      if (p.control && p.control.until <= clock + EPS) { p.control = null; p.edges = 0; }
      const c = p.kind === 'bot' ? bots.control(p, roster, clock, dt) : p.control, edges = p.edges;
      p.edges = 0;
      p.equipFor = p.equipFor > dt+EPS ? p.equipFor-dt : 0;
      if (c) {
        p.yaw = c.yaw;
        p.pitch = clamp(c.pitch, -PITCH_LIMIT, PITCH_LIMIT);
        if (p.weapon !== c.weapon) {
          p.weapon = c.weapon;
          if (p.weapon !== 'knife') p.primary = p.weapon;
          p.equipFor = WEAPONS[p.weapon].draw;
          p.reloadFor = p.slashFor = 0;
          p.slashHeavy = false;
          p.sniperUnscopeLatch = false;
        }
      }
      const w = WEAPONS[p.weapon], mag = p.loadout[p.weapon];
      if (p.reloadFor > 0) {
        p.reloadFor = p.reloadFor > dt+EPS ? p.reloadFor-dt : 0;
        if (!p.reloadFor) {
          const amount = Math.min(w.capacity-mag.ammo, mag.reserve);
          mag.ammo += amount; mag.reserve -= amount;
        }
      }
      if (edges & RELOAD) beginReload(p);
      move(world, p, dt, c, edges);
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
      if (p.weapon !== 'knife') p.loadout[p.weapon].ammo--;
      shot(p);
      if (over) break;
    }
  }

  function step(dt) {
    if (over || !Number.isFinite(dt) || dt <= 0) return;
    const end = clock+dt >= seconds-EPS ? seconds : clock+dt;
    while (!over && end-clock > EPS) {
      const slice = Math.min(MAX_STEP, end-clock);
      clock += slice;
      tick(slice);
    }
    if (!over) { clock = end; over = clock >= seconds; }
  }

  function snapshot() {
    const players = [];
    for (const {id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
      weapon, primary, aim, loadout, reloadFor, equipFor, respawnFor, kind, appearance, connected} of roster.values()) {
      const {ammo, reserve} = loadout[weapon];
      players.push({id, name, x, y, z, yaw, pitch, hp, alive, kills, deaths, crouch, grounded, sprint,
        weapon, primary, aim, ammo, reserve, reloadFor, equipFor, respawnFor, kind, appearance, connected});
    }
    return {time: Math.max(0, seconds-clock), over, players};
  }

  return {step, input, snapshot, addPlayer, suspendPlayer, resumePlayer,
    remove: id => roster.get(id)?.kind === 'human' && roster.delete(id), drainEvents() {
    const batch = events;
    events = [];
    return batch;
  }};
}
