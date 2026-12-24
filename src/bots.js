import * as THREE from 'three';
import { createBotModelKit } from './bot-model.js';
import { advanceFootstep } from './footsteps.js';
import { eyeHeight } from './player-collision.js';
import {BOT_SPAWN_SHIELD, DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, SHOT_RANGE, VIEW_RANGE,
  advanceBotAim, advanceBotBurst, botDamage, botFirstShot, botInitialThink, botReaction,
  botReadyToFire, botShotAligned, botShotError, botStyle, botThink,
  normalizeBotCount, normalizeBotDifficulty} from './bot-gunner.js';
import { createMeleeState, stepMelee } from './modes/melee.js';

const NAMES = ['岬鸦', '铁锚', '渡鸫', '砂雀', '白砾', '烟舟', '盐雁', '山鹞', '潮隼', '礁鸥'];
const RADIUS = .34;
const CELL = 1.25;
const TRAVEL_SPEED = 5.35; // Matches standing, unscoped rifle movement in main.js.
const TAU = Math.PI * 2;
const sq = x => x * x;
const d2 = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
const offset = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const groundY = actor => actor.y ?? 0;
const chestHeight = actor => 1.31 - (actor.crouch ?? 0)*.55;
const targetHeight = (actor, head) => head ? (actor.model ? 1.61 : eyeHeight(actor.crouch)-.006) : chestHeight(actor);
const protectedActor = actor => actor.shield > 0 || actor.invulnerable > 0 || actor.spawnProtected > 0;

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    let n = state = (state + 0x6D2B79F5) >>> 0;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildNavigation(map) {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const nx = Math.max(1, Math.ceil((maxX - minX) / CELL));
  const nz = Math.max(1, Math.ceil((maxZ - minZ) / CELL));
  const dx = (maxX - minX) / nx, dz = (maxZ - minZ) / nz;
  const n = nx * nz;
  const cells = Array.from({ length: n }, (_, i) => {
    const ix = i % nx, iz = Math.floor(i / nx);
    const x = minX + (ix + .5) * dx, z = minZ + (iz + .5) * dz;
    return { i, x, z, free: !map.blocked(x, z, RADIUS + .035), edges: [], component: -1 };
  });
  function clear(x, z, tx, tz, radius = RADIUS + .025) {
    const steps = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / .42));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (map.blocked(x + (tx - x) * t, z + (tz - z) * t, radius)) return false;
    }
    return true;
  }
  for (const point of cells) {
    if (!point.free) continue;
    const ix = point.i % nx, iz = Math.floor(point.i / nx);
    for (const [u, v] of [[1,0], [-1,1], [0,1], [1,1]]) {
      if (ix + u < 0 || ix + u >= nx || iz + v >= nz) continue;
      const other = cells[point.i + u + v * nx];
      if (!other.free || !clear(point.x, point.z, other.x, other.z)) continue;
      const step = Math.hypot(u * dx, v * dz);
      point.edges.push({ other, step });
      other.edges.push({ other: point, step });
    }
  }
  const components = [];
  let main = [];
  for (const cell of cells) {
    if (!cell.free || cell.component !== -1) continue;
    const cluster = [cell];
    cell.component = components.length;
    for (let j = 0; j < cluster.length; j++) {
      for (const { other } of cluster[j].edges) {
        if (other.component !== -1) continue;
        other.component = cell.component;
        cluster.push(other);
      }
    }
    components.push(cluster);
    if (cluster.length > main.length) main = cluster;
  }
  function near(x, z, component = -1) {
    const ix = THREE.MathUtils.clamp(Math.floor((x - minX) / dx), 0, nx - 1);
    const iz = THREE.MathUtils.clamp(Math.floor((z - minZ) / dz), 0, nz - 1);
    let pick = null, best = Infinity;
    for (let r = 0; r <= 4; r++) {
      for (let j = Math.max(0, iz - r); j <= Math.min(nz - 1, iz + r); j++) {
        for (let i = Math.max(0, ix - r); i <= Math.min(nx - 1, ix + r); i++) {
          if (Math.max(Math.abs(i - ix), Math.abs(j - iz)) !== r) continue;
          const p = cells[j * nx + i];
          if (!p.free || (component >= 0 && component !== p.component)) continue;
          const dist = sq(x - p.x) + sq(z - p.z);
          if (dist < best && clear(x, z, p.x, p.z, RADIUS)) { pick = p; best = dist; }
        }
      }
      if (pick && best <= sq((r + .5) * Math.min(dx,dz))) break;
    }
    return pick;
  }

  const cost = new Float64Array(n), parent = new Int32Array(n), closed = new Uint8Array(n);
  const heap = [];
  function push(p, priority) {
    let i = heap.length;
    const item = { p, priority };
    while (i > 0) {
      const prev = (i - 1) >> 1;
      if (heap[prev].priority <= priority) break;
      heap[i] = heap[prev];
      i = prev;
    }
    heap[i] = item;
  }
  function pop() {
    const first = heap[0];
    const end = heap.pop();
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1;
        if (child + 1 < heap.length && heap[child+1].priority < heap[child].priority) child++;
        if (heap[child].priority >= end.priority) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = end;
    }
    return first.p;
  }
  function route(x, z, goal) {
    if (clear(x, z, goal.x, goal.z, RADIUS)) return [goal];
    const start = near(x, z);
    if (!start) return [];
    const end = near(goal.x, goal.z, start.component);
    if (!end) return [];
    cost.fill(Infinity);
    closed.fill(0);
    heap.length = 0;
    cost[start.i] = 0;
    push(start, 0);
    while (heap.length) {
      const p = pop();
      if (closed[p.i]) continue;
      if (p === end) {
        const path = [goal];
        let at = p.i;
        while (at !== start.i) { path.push(cells[at]); at = parent[at]; }
        path.push(start);
        return path.reverse();
      }
      closed[p.i] = 1;
      for (const { other, step } of p.edges) {
        const g = cost[p.i] + step;
        if (closed[other.i] || cost[other.i] <= g) continue;
        cost[other.i] = g;
        parent[other.i] = p.i;
        push(other, g + Math.hypot(other.x - end.x, other.z - end.z));
      }
    }
    return [];
  }
  return { clear, near, route, components, main };
}

// Scalar intersections keep the frequently used traces allocation-free per candidate.
function sphereDistance(px, py, pz, dir, r) {
  const outside = px*px + py*py + pz*pz - r*r;
  if (outside <= 0) return 0;
  const projected = px*dir.x + py*dir.y + pz*dir.z;
  const discriminant = projected*projected - outside;
  return projected < 0 && discriminant >= 0 ? -projected - Math.sqrt(discriminant) : Infinity;
}

function capsuleDistance(px, py, pz, dir, low, high, r) {
  const radial = px*px + pz*pz - r*r;
  const dy = py - THREE.MathUtils.clamp(py, low, high);
  if (radial + dy*dy <= 0) return 0;
  const a = dir.x*dir.x + dir.z*dir.z;
  const b = px*dir.x + pz*dir.z;
  const discriminant = b*b - a*radial;
  if (a > 1e-9 && discriminant >= 0) {
    const t = (-b - Math.sqrt(discriminant)) / a;
    const y = py + t*dir.y;
    if (t >= 0 && y >= low && y <= high) return t;
  }
  return Math.min(sphereDistance(px, py-low, pz, dir, r), sphereDistance(px, py-high, pz, dir, r));
}

// The rigs survive map changes. Each map still owns its navigation, RNG and actors.
export function createBotPool(count = DEFAULT_BOT_COUNT) {
  const models = createBotModelKit();
  const group = new THREE.Group();
  group.name = 'Ember Quay · Rivals';
  const rigs = [];
  function ensure(target) {
    const needed = normalizeBotCount(target);
    while (rigs.length < needed) {
      const model = models.create(rigs.length);
      group.add(model.root);
      rigs.push(model);
    }
    return rigs;
  }
  ensure(count);
  return { group, rigs, ensure, flashMeshes: models.flashMeshes, dispose: models.dispose };
}

export function createBots({ scene, map, onShot, onKill, onStep, onMeleeHit, onBeforeDamage, onTelegraph, count, difficulty = DEFAULT_BOT_DIFFICULTY, seed = 0x454d4245, pool, rules = null }) {
  const targetCount = count === undefined ? (pool ? pool.rigs.length : DEFAULT_BOT_COUNT) : normalizeBotCount(count);
  const activeDifficulty = normalizeBotDifficulty(difficulty);
  let activeRules = rules;
  let meleeHitHandler = onMeleeHit ?? null;
  let beforeDamageHandler = onBeforeDamage ?? null;
  let telegraphHandler = onTelegraph ?? null;
  const resolveRules = () => (typeof activeRules === 'function' ? activeRules() : activeRules) ?? null;
  const actorProfile = (a, r) => {
    const profiles = r?.profiles;
    if (!profiles || typeof profiles !== 'object') return null;
    const kind = a?.kind ?? 'soldier';
    return profiles[kind] ?? null;
  };
  const isAlly = (a, b, r) => Boolean(
    r && r.rivalry === 'teams' && a && b && a.team !== undefined && a.team !== null && a.team === b.team
  );
  const isMeleeActor = (a) => Boolean(a && (a.melee || a.kind === 'melee' || a.kind === 'infected'));
  // 玩法可以固定敌人的枪法，不受大厅里的 AI 难度影响。
  const aimLevel = (r = resolveRules()) => r?.aim ?? activeDifficulty;
  const navigation = buildNavigation(map);
  if (pool) pool.ensure?.(targetCount);
  const models = pool ?? createBotPool(targetCount);
  scene.add(models.group);
  for (let i = targetCount; i < models.rigs.length; i++) models.rigs[i].root.visible = false;
  const rand = makeRandom(seed);
  const identity = index => ({
    id: `bot-${index+1}`, name: NAMES[index % NAMES.length] + (index >= NAMES.length ? ` ${Math.floor(index / NAMES.length) + 1}` : ''),
  });
  const createActor = (model, index) => {
    const style = botStyle(rand, activeDifficulty);
    return {
      ...identity(index),
      x: 0, y: 0, z: 0, hp: 0, alive: false, kills: 0, deaths: 0, model,
      style, ownStyle: style,
      skull: new THREE.Vector3(), fallAxis: new THREE.Vector3(),
    };
  };
  const actors = models.rigs.slice(0, targetCount).map(createActor);
  const owned = new Set(actors);
  const spawns = map.spawnPoints.filter(p => !map.blocked(p.x, p.z, RADIUS + .07));
  const fallbackSpawns = navigation.main.filter((_, i) => i % Math.max(1, Math.floor(navigation.main.length / 44)) === 0);
  const startPoints = spawns.length ? spawns : fallbackSpawns;
  let random = makeRandom((seed ^ 0x9E3779B9) >>> 0);
  let disposed = false;
  const eye = new THREE.Vector3(), sightRay = new THREE.Vector3();
  const directionScratch = new THREE.Vector3();
  let aimBeamGroup = null;
  let aimBeamMat = null;
  const aimBeamLines = new Map();

  function setAimBeam(a, active, from = null, to = null, kind = null) {
    if (!active || !from || !to) {
      if (a.aimBeam) a.aimBeam.active = false;
      const line = aimBeamLines.get(a);
      if (line) line.visible = false;
      return;
    }
    a.aimBeam = {
      active: true,
      kind,
      from: { x: from.x, y: from.y, z: from.z },
      to: { x: to.x, y: to.y, z: to.z },
    };
    if (!scene) return;
    let line = aimBeamLines.get(a);
    if (!line) {
      if (!aimBeamGroup) {
        aimBeamGroup = new THREE.Group();
        aimBeamGroup.name = 'Ember Quay · Aim Beams';
        aimBeamMat = new THREE.LineBasicMaterial({ color: 0xff6247, transparent: true, opacity: 0.72 });
        scene.add(aimBeamGroup);
      }
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      line = new THREE.Line(geo, aimBeamMat);
      line.frustumCulled = false;
      aimBeamGroup.add(line);
      aimBeamLines.set(a, line);
    }
    const pos = line.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    line.visible = true;
  }

  function findSafeModeSpawn(avoid, player) {
    if (!startPoints.length) throw new Error('Ember Quay: no wall-safe bot spawn found');
    const avoidance = Array.isArray(avoid) ? avoid : avoid ? [avoid] : [];
    const others = actors.filter(p => p.alive && !avoidance.some(a => p.id === a.id)).concat(avoidance);
    const candidates = startPoints.length >= 4 ? startPoints : [...startPoints, ...fallbackSpawns];
    const checkHidden = (p) => !player?.alive || !canSee(p.x, 1.47, p.z, player.x, groundY(player) + chestHeight(player) + .09, player.z);
    let best = null, score = -Infinity;
    for (const p of candidates) {
      const playerDist = player?.alive ? Math.sqrt(d2(p, player)) : 20;
      const hidden = checkHidden(p);
      let nearest = Infinity;
      for (const rival of others) {
        const d = d2(p, rival);
        if (d < nearest) nearest = d;
      }
      let value = Math.min(28, Math.sqrt(nearest)) + random() * 2.1;
      if (playerDist >= 12 && hidden) value += 40;
      else {
        if (playerDist < 12) value -= (12 - playerDist) * 3.5;
        if (!hidden) value -= 20;
      }
      if (nearest < 1.5 * 1.5) value -= 100;
      if (value > score) { score = value; best = p; }
    }
    return { x: best.x, z: best.z, yaw: best.yaw ?? random() * TAU };
  }

  function canSee(x, y, z, tx, ty, tz) {
    eye.set(x, y, z);
    sightRay.set(tx - x, ty - y, tz - z);
    const distance = sightRay.length();
    return distance <= .01 || map.raycast(eye, sightRay.multiplyScalar(1 / distance), distance) >= distance - .008;
  }

  function findSpawn(avoid) {
    if (!startPoints.length) throw new Error('Ember Quay: no wall-safe bot spawn found');
    const avoidance = Array.isArray(avoid) ? avoid : avoid ? [avoid] : [];
    // A list is the mode's explicit set of enemies for a far spawn.
    const others = Array.isArray(avoid) ? avoidance
      : actors.filter(p => p.alive && !avoidance.some(a => p.id === a.id)).concat(avoidance);
    let best = null, score = -Infinity;
    function consider(p) {
      let nearest = Infinity, second = Infinity, threat;
      for (const rival of others) {
        const distance = d2(p, rival);
        if (distance < nearest) { second = nearest; nearest = distance; threat = rival; }
        else if (distance < second) second = distance;
      }
      let value = Math.min(28, Math.sqrt(nearest)) + .24 * Math.min(24, Math.sqrt(second)) + random() * 2.1;
      if (nearest < 1.5 * 1.5) value -= 100;
      if (threat && nearest < 28 * 28 && canSee(p.x, 1.47, p.z, threat.x, groundY(threat)+chestHeight(threat)+.09, threat.z)) value -= 4.5;
      if (value > score) { score = value; best = p; }
    }
    startPoints.forEach(consider);
    if (score < 0 && startPoints !== fallbackSpawns) fallbackSpawns.forEach(consider);
    return { x: best.x, z: best.z, yaw: best.yaw ?? random()*TAU };
  }

  function hitActor(origin, dir, maxDist, a) {
    const px = origin.x - a.x, py = origin.y - groundY(a), pz = origin.z - a.z;
    // Reject bodies behind the ray or whose horizontal bounds cannot reach it.
    const projected = px*dir.x + pz*dir.z;
    const horizontal = dir.x*dir.x + dir.z*dir.z;
    const nearest = horizontal > 1e-9 ? THREE.MathUtils.clamp(-projected/horizontal, 0, maxDist) : 0;
    const bodyScale = a.kind === 'heavy' ? 1.15 : 1;
    if (sq(px + nearest*dir.x) + sq(pz + nearest*dir.z) > sq(.5 * bodyScale)) return null;
    const tall = (a.model?.tall ?? 1) * bodyScale, crouch = a.crouch ?? 0;
    const skullRadius = (a.model ? .139 * a.model.frame : .139) * bodyScale;
    const headDist = a.model
      ? sphereDistance(origin.x-a.skull.x, origin.y-a.skull.y, origin.z-a.skull.z, dir, skullRadius)
      : sphereDistance(px, py-targetHeight(a,true)*bodyScale, pz, dir, skullRadius);
    const torso = capsuleDistance(px, py, pz, dir, (.76-.28*crouch)*tall, chestHeight(a)*tall, .232*bodyScale);
    const lower = capsuleDistance(px, py, pz, dir, .18*tall, (.79-.29*crouch)*tall, .196*bodyScale);
    const distance = Math.min(headDist, torso, lower);
    return Number.isFinite(distance) && distance <= maxDist
      ? { actor: a, distance, head: headDist <= Math.min(torso, lower) } : null;
  }

  function traceActors(origin, dir, maxDist, skip, player) {
    let picked = null;
    for (const a of actors) {
      if (!a.alive || a === skip) continue;
      const hit = hitActor(origin, dir, picked?.distance ?? maxDist, a);
      if (hit) picked = hit;
    }
    if (player?.alive && player !== skip) return hitActor(origin, dir, picked?.distance ?? maxDist, player) ?? picked;
    return picked;
  }

  function trace(origin, direction, maxDist = Infinity) {
    if (!(maxDist >= 0) || disposed) return null;
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (!Number.isFinite(length) || length < 1e-9) return null;
    const dir = Math.abs(length - 1) < 1e-6
      ? direction : directionScratch.copy(direction).multiplyScalar(1 / length);
    return traceActors(origin, dir, maxDist);
  }

  function traceAll(origin, direction, maxDist = Infinity, skip = null) {
    if (!(maxDist >= 0) || disposed) return [];
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (!Number.isFinite(length) || length < 1e-9) return [];
    const dir = Math.abs(length - 1) < 1e-6
      ? direction : directionScratch.copy(direction).multiplyScalar(1 / length);
    const hits = [];
    for (const a of actors) {
      if (!a.alive || a === skip) continue;
      const hit = hitActor(origin, dir, maxDist, a);
      if (hit) hits.push(hit);
    }
    hits.sort((u, v) => u.distance - v.distance);
    return hits;
  }

  function setPose(a, dt = 0, extra = null) {
    a.model.root.position.set(a.x, a.y, a.z);
    a.model.root.rotation.y = a.yaw;
    // Zero-dt refresh after a shot preserves the footwork sample; only the
    // post-collision movement update advances its contact timeline.
    a.model.pose({ stride: a.phase, gait: a.gait, legYaw: a.legYaw, aim: a.aim,
      pitch: a.pitch, recoil: a.recoil, flashTime: a.flash, idle: a.clock, motion: true, dt,
      ...(extra ?? {}) });
    a.model.skull.getWorldPosition(a.skull);
  }

  function spawn(a, player) {
    const p = findSpawn(player);
    Object.assign(a, {
      x: p.x, y: 0, z: p.z, hp: 100, alive: true, shield: BOT_SPAWN_SHIELD, yaw: p.yaw + Math.PI,
      vx: 0, vz: 0, phase: random()*TAU, gait: 0, legYaw: 0, aim: 0, pitch: 0,
      recoil: 0, flash: 0, clock: random()*TAU, focus: null, memory: null, goal: null, path: [],
      think: botInitialThink(random, aimLevel()), aimHead: false, plan: 0, strafe: random() < .5 ? -1 : 1, switchIn: .5,
      shotIn: botFirstShot(random, aimLevel()), burst: 0, stuck: 0, respawnIn: 0, deadFor: 0,
      fallX: 0, fallZ: 0, notice: null, stepTravel: 0, life: (a.life ?? 0) + 1,
    });
    a.model.root.visible = true;
    a.model.collapse(null, 0);
    a.model.pose(); // Clear previous world contacts even on same-point respawns.
    setPose(a);
  }

  function reset(player) {
    if (disposed) return;
    random = makeRandom((seed ^ 0x9E3779B9) >>> 0);
    // The app owns both setting and clearing the public scoring fields.
    for (const a of actors) a.alive = false;
    for (const a of actors) spawn(a, player);
  }

  // 玩法中途需要更多 AI 时只追加，已在场的角色保持原样。
  function grow(total) {
    if (disposed) return;
    const wanted = normalizeBotCount(total);
    models.ensure?.(wanted);
    for (let i = actors.length; i < Math.min(wanted, models.rigs.length); i++) {
      const a = createActor(models.rigs[i], i);
      a.model.root.visible = false;
      actors.push(a);
      owned.add(a);
    }
  }

  // 玩法自己安排出场时，先撤下所有 AI。
  function clearField() {
    if (disposed) return;
    for (const a of actors) {
      a.alive = false;
      a.model.root.visible = false;
      setAimBeam(a, false);
    }
  }

  function hideCorpse(a, life) {
    if (!disposed && owned.has(a) && !a.alive && a.life === life) a.model.root.visible = false;
  }

  function equipActor(a, weapon, config) {
    a.weapon = weapon;
    a.melee = weapon === 'knife' ? createMeleeState(config) : null;
  }

  function spawnActor(a, spec = {}, player = null) {
    if (disposed || !owned.has(a)) return false;
    const place = spec.place ?? 'start';
    const r = resolveRules();
    let pos;
    if (place === 'here' && Number.isFinite(a.x) && Number.isFinite(a.z)) {
      pos = { x: a.x, z: a.z, yaw: a.yaw ?? 0 };
    } else if (place === 'far') {
      const avoid = [];
      if (player?.alive && !isAlly(spec, player, r)) avoid.push(player);
      for (const other of actors) {
        if (other !== a && other.alive && !isAlly(spec, other, r)) avoid.push(other);
      }
      pos = r ? findSafeModeSpawn(avoid.length ? avoid : player, player) : findSpawn(avoid.length ? avoid : player);
    } else {
      pos = r ? findSafeModeSpawn(player, player) : findSpawn(player);
    }
    a.style = r?.aim ? botStyle(random, r.aim) : a.ownStyle;
    const maxHp = Number.isFinite(spec.hp) && spec.hp > 0 ? spec.hp : (a.maxHp ?? 100);
    const kind = spec.kind ?? a.kind ?? 'soldier';
    const isMelee = kind === 'melee' || kind === 'infected' || spec.weapon === 'knife';
    const profile = r?.profiles?.[kind] ?? null;
    const reactScale = r && Number.isFinite(r.reactionTime) && r.reactionTime > 0 ? r.reactionTime : 1;
    const keepMotion = place === 'here' && kind === 'boss';
    const prevPhase = a.phase ?? 0;
    const prevGait = a.gait ?? 0;
    const prevLegYaw = a.legYaw ?? 0;
    const prevClock = a.clock ?? 0;
    const bossPhaseMatch = typeof spec.id === 'string' ? /^boss-(\d+)$/.exec(spec.id) : null;
    const bossPhase = kind === 'boss' ? (bossPhaseMatch ? Number(bossPhaseMatch[1]) : 1) : 0;
    if (typeof spec.id === 'string' && spec.id) a.id = spec.id;
    // 同一个模型会先后扮演不同敌人，没有指定名字就用回自己的。
    a.name = spec.name || identity(actors.indexOf(a)).name;
    const meleeDefaults = isMelee ? {
      ...(Number.isFinite(profile?.damage) ? { damage: profile.damage } : {}),
      ...(Number.isFinite(profile?.speed) ? { speed: profile.speed } : {}),
      ...(Number.isFinite(profile?.windup) ? { windup: profile.windup } : {}),
      ...(Number.isFinite(profile?.stepWeight) ? { stepWeight: profile.stepWeight } : {}),
      ...(spec.meleeConfig ?? {}),
    } : null;
    Object.assign(a, {
      x: pos.x, y: 0, z: pos.z, hp: maxHp, maxHp,
      shieldHp: Number.isFinite(spec.shield) ? spec.shield : (a.shieldHp ?? 0),
      maxShieldHp: Number.isFinite(spec.shield) ? spec.shield : (a.maxShieldHp ?? 0),
      alive: true, shield: place === 'here' ? 0 : BOT_SPAWN_SHIELD,
      yaw: place === 'here' ? pos.yaw : pos.yaw + Math.PI,
      vx: keepMotion ? (a.vx ?? 0) : 0, vz: keepMotion ? (a.vz ?? 0) : 0,
      phase: keepMotion ? prevPhase : random() * TAU,
      gait: keepMotion ? prevGait : 0,
      legYaw: keepMotion ? prevLegYaw : 0,
      aim: 0, pitch: 0,
      recoil: 0, flash: 0, clock: keepMotion ? prevClock : random() * TAU,
      focus: keepMotion ? a.focus : null, memory: null, goal: null, path: [],
      think: keepMotion ? 0 : botInitialThink(random, aimLevel()), aimHead: false, plan: 0,
      strafe: random() < .5 ? -1 : 1, switchIn: bossPhase === 3 ? .35 : .5,
      shotIn: keepMotion ? .25 : botFirstShot(random, aimLevel()) * reactScale,
      burst: 0, stuck: 0, respawnIn: 0, deadFor: 0,
      fallX: 0, fallZ: 0, notice: null, stepTravel: 0, life: (a.life ?? 0) + 1,
      kind,
      sniper: kind === 'sniper' ? { aimFor: 0, lockSounded: false } : null,
      heavy: kind === 'heavy' ? { phase: 'fire', timer: profile?.suppressTime ?? 2.5 } : null,
      elite: kind === 'elite' ? { repositionIn: profile?.repositionInterval ?? 8, movingFor: 0 } : null,
      boss: kind === 'boss' ? {
        phase: bossPhase,
        mode: bossPhase === 3 ? 'volley' : 'fight',
        timer: bossPhase === 2 ? 1.8 : bossPhase === 3 ? (profile?.volleyDuration ?? 1.6) : 0,
        sweepBaseYaw: pos.yaw,
        sweepProgress: 0,
        sweepHitCooldown: 0,
        telegraphed: false,
      } : null,
    });
    equipActor(a, isMelee ? 'knife' : (spec.weapon ?? 'rifle'), meleeDefaults ?? undefined);
    setAimBeam(a, false);
    if ('team' in spec) a.team = spec.team;
    if (Number.isFinite(spec.speedScale)) {
      a.baseSpeedScale = spec.speedScale;
      a.speedScale = spec.speedScale;
      a.speedTimer = 0;
    }
    if (Number.isFinite(spec.damageScale)) a.damageScale = spec.damageScale;
    a.model.root.scale?.setScalar?.(kind === 'heavy' ? 1.15 : 1);
    a.model.root.visible = true;
    a.model.collapse(null, 0);
    if (!keepMotion) a.model.pose();
    setPose(a, 0, isMelee ? { weapon: 'knife', slash: 0 } : null);
    if (place !== 'here' && r) {
      telegraphHandler?.({ kind: 'spawn', actor: a, x: pos.x, y: 1.4, z: pos.z });
    }
    return true;
  }

  function setActorSpeed(a, scale, seconds = null) {
    if (!owned.has(a) || !Number.isFinite(scale) || scale <= 0) return;
    if (seconds == null) {
      a.baseSpeedScale = scale;
      a.speedScale = scale;
      a.speedTimer = 0;
    } else {
      if (a.baseSpeedScale == null) a.baseSpeedScale = a.speedScale ?? 1;
      a.speedScale = scale;
      a.speedTimer = Math.max(0, seconds);
    }
  }

  function setActorMelee(a, enabled, config = {}) {
    if (!owned.has(a)) return;
    equipActor(a, enabled ? 'knife' : (config.weapon ?? 'rifle'), config);
    if (enabled) {
      a.burst = 0;
      a.flash = 0;
    }
  }

  function hurt(a, amount, source, head = false, hitPoint, weapon = 'rifle') {
    if (disposed || !owned.has(a) || !a.alive || protectedActor(a) || !Number.isFinite(amount) || amount <= 0) return false;
    const r = resolveRules();
    if (isAlly(a, source, r)) return false;
    if (beforeDamageHandler) {
      const prevTeam = a.team;
      if (beforeDamageHandler({ victim: a, attacker: source, weapon, head: Boolean(head), amount, hitPoint }) === false) return false;
      const rAfter = resolveRules();
      if (!a.alive || a.team !== prevTeam || isAlly(a, source, rAfter)) {
        return true;
      }
    }
    let remaining = amount;
    if (a.shieldHp > 0) {
      const absorbed = Math.min(a.shieldHp, remaining);
      a.shieldHp -= absorbed;
      remaining -= absorbed;
    }
    a.hp = Math.max(0, a.hp - remaining);
    if (a.hp > 0) {
      if (a.sniper) {
        a.sniper.aimFor = 0;
        a.sniper.lockSounded = false;
        setAimBeam(a, false);
      }
      if (source?.alive) {
        a.notice = { x: source.x, z: source.z, remaining: .85 };
        a.think = 0;
      }
      return true;
    }
    setAimBeam(a, false);
    a.alive = false;
    a.focus = a.goal = a.memory = null;
    a.path = [];
    a.respawnIn = 2.1 + random()*.65;
    a.deadFor = 0;
    let angle = source && d2(a, source) > .001 ? Math.atan2(a.x - source.x, a.z - source.z) : a.yaw + Math.PI;
    for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const x = Math.sin(angle + turn), z = Math.cos(angle + turn);
      if (navigation.clear(a.x, a.z, a.x+x*.92, a.z+z*.92, .24)) { angle += turn; break; }
    }
    const local = angle - a.yaw;
    a.fallAxis.set(Math.cos(local), 0, -Math.sin(local));
    const x = Math.sin(angle)*.24, z = Math.cos(angle)*.24;
    const canSlide = !map.blocked(a.x+x, a.z+z, RADIUS);
    a.fallX = canSlide ? x : 0;
    a.fallZ = canSlide ? z : 0;
    onKill?.({ victim: a, killer: source, head: !!head, hitPoint, weapon });
    return true;
  }

  function sense(a, player, r = null) {
    let best = null, bestScore = Infinity, aimHead = false;
    const detectScale = r?.player?.detectRange;
    const consider = target => {
      if (!target?.alive || target === a || isAlly(a, target, r)) return;
      const horizontal = d2(a, target);
      const maxView = target === player && Number.isFinite(detectScale) && detectScale > 0
        ? VIEW_RANGE * detectScale : VIEW_RANGE;
      if (horizontal > maxView * maxView) return;
      const angle = Math.atan2(target.x - a.x, target.z - a.z);
      const diff = Math.abs(offset(a.yaw, angle));
      if (horizontal > 8*8 && diff > 1.63 && target !== a.focus && !a.notice) return;
      const score = horizontal * (target === a.focus ? .73 : 1) + (target === player ? -5 : 0);
      if (score >= bestScore) return;
      const visible = head => canSee(a.x, a.y+1.55, a.z, target.x, groundY(target)+targetHeight(target,head), target.z);
      const head = !visible(false);
      if (head && !visible(true)) return;
      best = target;
      bestScore = score;
      aimHead = head;
    };
    consider(player);
    for (const other of actors) consider(other);
    if (best) {
      if (a.focus !== best) {
        const baseReact = botReaction(random, aimLevel());
        const reactScale = r && Number.isFinite(r.reactionTime) && r.reactionTime > 0 ? r.reactionTime : 1;
        a.shotIn = Math.max(a.shotIn, reactScale === 1 ? baseReact : baseReact * reactScale);
        a.burst = 0;
      }
      a.focus = best;
      a.aimHead = aimHead;
      a.memory = { x: best.x, z: best.z, remaining: 2.5 };
      a.goal = null;
      a.path = [];
      a.plan = 0;
      return;
    }
    a.focus = null;
    if (r && Number.isFinite(r.maxShooters) && r.maxShooters < actors.length) a.burst = 0;
    if (a.memory) {
      if (a.memory.remaining <= 0 || d2(a, a.memory) < .85*.85) {
        if (a.goal === a.memory) a.goal = null;
        a.memory = null;
      } else if (a.goal !== a.memory) {
        a.goal = a.memory;
        a.plan = 0;
      }
    }
    if (!a.goal || d2(a, a.goal) < .72*.72 || a.stuck > .95) {
      const anchor = navigation.near(a.x, a.z);
      const possibles = anchor ? navigation.components[anchor.component] : navigation.main;
      let pick = null, score = -Infinity;
      for (let i = 0; i < 10 && possibles.length; i++) {
        const p = possibles[Math.floor(random()*possibles.length)];
        const d = Math.sqrt(d2(a, p));
        const value = -Math.abs(d - 15) + 5*random();
        if (value > score) { pick = p; score = value; }
      }
      a.goal = pick;
      a.plan = 0;
      a.stuck = 0;
    }
    if (a.goal && a.plan <= 0) {
      a.path = navigation.route(a.x, a.z, a.goal);
      a.plan = .82 + random()*.66;
      if (!a.path.length) a.goal = null;
      while (a.path.length > 1 && navigation.clear(a.x, a.z, a.path[1].x, a.path[1].z)) a.path.shift();
    }
  }

  function move(a, dt, r = null) {
    let mx = 0, mz = 0, speed = TRAVEL_SPEED, targetYaw = a.yaw;
    const target = a.focus?.alive && !isAlly(a, a.focus, r) ? a.focus : null;
    const facing = target ?? a.notice;
    if (facing) targetYaw = Math.atan2(facing.x-a.x,facing.z-a.z);
    if (target) {
      const dx = target.x-a.x, dz = target.z-a.z, dist = Math.hypot(dx,dz) || 1;
      const advance = THREE.MathUtils.clamp((dist - a.style.range) * .31, -.82, .88);
      const strafe = (1 - Math.abs(advance)*.46) * a.strafe;
      mx = (dx * advance - dz * strafe) / dist;
      mz = (dz * advance + dx * strafe) / dist;
      speed = a.style.combatSpeed * (.55 + Math.abs(advance)*.32);
    } else {
      while (a.path.length > 1 && d2(a, a.path[0]) < .3*.3) {
        a.path.shift();
        while (a.path.length > 1 && navigation.clear(a.x, a.z, a.path[1].x, a.path[1].z)) a.path.shift();
      }
      const p = a.path[0];
      if (p && d2(a, p) > .27*.27) {
        const distance = Math.hypot(p.x-a.x, p.z-a.z);
        mx = (p.x-a.x)/distance;
        mz = (p.z-a.z)/distance;
        if (!facing) targetYaw = Math.atan2(mx, mz);
      }
    }
    const profile = actorProfile(a, r);
    if (profile && Number.isFinite(profile.speed) && profile.speed > 0) speed = profile.speed;
    if (r) {
      if (a.sniper && a.sniper.aimFor > 0) {
        mx = 0;
        mz = 0;
        speed = 0;
      } else if (a.elite && a.elite.movingFor > 0 && a.goal) {
        while (a.path.length > 1 && d2(a, a.path[0]) < .3 * .3) {
          a.path.shift();
          while (a.path.length > 1 && navigation.clear(a.x, a.z, a.path[1].x, a.path[1].z)) a.path.shift();
        }
        const gp = a.path[0] ?? a.goal;
        const gdist = Math.hypot(gp.x - a.x, gp.z - a.z);
        if (gdist > .35) {
          mx = (gp.x - a.x) / gdist;
          mz = (gp.z - a.z) / gdist;
          speed = (profile?.speed ?? TRAVEL_SPEED) * 1.1;
        }
      } else if (a.boss) {
        if (a.boss.phase === 2 && (a.boss.mode === 'telegraph' || a.boss.mode === 'sweep')) {
          mx = 0;
          mz = 0;
          speed = 0;
          if (a.boss.mode === 'sweep') {
            targetYaw = a.boss.sweepBaseYaw + (a.boss.sweepProgress * 2 - 1) * 0.55;
          }
        } else if (a.boss.phase === 3) {
          if (a.boss.mode === 'vulnerable') {
            mx *= 0.2;
            mz *= 0.2;
            speed *= 0.25;
          } else {
            speed = profile?.phase3Speed ?? 6.35;
          }
        }
      }
    }
    if (a.speedScale != null && a.speedScale !== 1) speed *= a.speedScale;
    const walkLength = Math.hypot(mx, mz);
    if (walkLength > .03) {
      for (const other of actors) {
        if (other === a || !other.alive) continue;
        const dx = a.x-other.x, dz = a.z-other.z;
        const distance = Math.hypot(dx,dz);
        if (distance >= .86 || distance < .001) continue;
        const weight = (.86-distance) * 1.65 / distance;
        mx += dx * weight;
        mz += dz * weight;
      }
    }
    const newLength = Math.hypot(mx,mz);
    const ease = 1 - Math.exp(-dt*13);
    a.vx += (mx/Math.max(1,newLength)*speed-a.vx)*ease;
    a.vz += (mz/Math.max(1,newLength)*speed-a.vz)*ease;
    const dx = a.vx * dt, dz = a.vz * dt;
    let moved = 0;
    if (Math.abs(dx)+Math.abs(dz) > .0003) {
      const startX = a.x, startZ = a.z;
      if (!map.blocked(a.x+dx, a.z+dz, RADIUS)) { a.x += dx; a.z += dz; }
      else {
        if (!map.blocked(a.x+dx, a.z, RADIUS)) a.x += dx;
        else a.vx = 0;
        if (!map.blocked(a.x, a.z+dz, RADIUS)) a.z += dz;
        else a.vz = 0;
      }
      moved = Math.hypot(a.x-startX,a.z-startZ);
    }
    a.stuck = walkLength > .3 && moved < dt*.27 ? a.stuck+dt : Math.max(0,a.stuck-dt*2);
    if (a.stuck > .34 && target) {
      a.strafe *= -1;
      a.switchIn = .62 + random()*.54;
      a.stuck = 0;
    }
    a.yaw += offset(a.yaw, targetYaw) * (1 - Math.exp(-dt*(target ? 14 : 10)));
    const v = moved / dt;
    a.gait += (Math.min(1,v/3.3)-a.gait)*(1-Math.exp(-dt*12));
    a.phase = (a.phase + v*3.55*dt) % TAU;
    const legYaw = v > .15 ? THREE.MathUtils.clamp(offset(a.yaw, Math.atan2(a.vx,a.vz)), -1.2, 1.2) : 0;
    a.legYaw += (legYaw-a.legYaw)*ease;
    a.aim = advanceBotAim(a.aim, target, dt);
    const pitch = target ? Math.atan2(groundY(target)+targetHeight(target,a.aimHead)-a.y-1.34, Math.hypot(a.x-target.x,a.z-target.z)) : 0;
    a.pitch += (pitch-a.pitch)*ease;
    setPose(a,dt);
    if (onStep) {
      const step = advanceFootstep(a.stepTravel, moved, dt, a);
      a.stepTravel = step.travel;
      if (step.speed) onStep(a, step.speed);
    }
  }

  function updateArchetypeAI(a, dt, player, r) {
    if (!r) return;
    const profile = actorProfile(a, r);
    const target = a.focus?.alive && !isAlly(a, a.focus, r) ? a.focus : null;

    if (a.heavy) {
      a.heavy.timer -= dt;
      if (a.heavy.timer <= 0) {
        if (a.heavy.phase === 'fire') {
          a.heavy.phase = 'pause';
          a.heavy.timer = profile?.pauseTime ?? 1.5;
          a.burst = 0;
        } else {
          a.heavy.phase = 'fire';
          a.heavy.timer = profile?.suppressTime ?? 2.5;
        }
      }
    }

    if (a.elite) {
      if (a.elite.movingFor > 0) {
        a.elite.movingFor = Math.max(0, a.elite.movingFor - dt);
        if (!a.goal || d2(a, a.goal) < 1.1 * 1.1 || a.elite.movingFor <= 0) {
          a.elite.movingFor = 0;
          a.elite.repositionIn = profile?.repositionInterval ?? 8;
          a.goal = null;
          a.path = [];
        }
      } else {
        a.elite.repositionIn -= dt;
        if (a.elite.repositionIn <= 0) {
          const anchor = navigation.near(a.x, a.z);
          const poolNodes = anchor ? navigation.components[anchor.component] : navigation.main;
          let pick = null, bestScore = -Infinity;
          for (let i = 0; i < 12 && poolNodes.length; i++) {
            const p = poolNodes[Math.floor(random() * poolNodes.length)];
            const dist = Math.sqrt(d2(a, p));
            const score = -Math.abs(dist - 11) + random() * 3;
            if (dist >= 5 && score > bestScore) { pick = p; bestScore = score; }
          }
          if (pick) {
            a.goal = pick;
            a.path = navigation.route(a.x, a.z, pick);
            a.elite.movingFor = 2.6;
          } else {
            a.elite.repositionIn = profile?.repositionInterval ?? 8;
          }
        }
      }
    }

    if (a.sniper) {
      const aimTime = profile?.aimTime ?? 1.2;
      const hasSight = target && canSee(a.x, a.y + 1.53, a.z, target.x, groundY(target) + targetHeight(target, a.aimHead), target.z);
      if (!hasSight || a.shield > 0) {
        a.sniper.aimFor = 0;
        a.sniper.lockSounded = false;
        setAimBeam(a, false);
      } else {
        if (!a.sniper.lockSounded) {
          a.sniper.lockSounded = true;
          telegraphHandler?.({ kind: 'sniper', actor: a, x: a.x, y: a.y + 1.48, z: a.z });
        }
        a.sniper.aimFor += dt;
        const from = a.model.muzzle.getWorldPosition(new THREE.Vector3());
        if (!canSee(a.x, a.y + 1.42, a.z, from.x, from.y, from.z)) from.set(a.x, a.y + 1.42, a.z);
        const aimTo = new THREE.Vector3(target.x, groundY(target) + targetHeight(target, a.aimHead), target.z);
        const beamDir = aimTo.clone().sub(from).normalize();
        const wallDist = map.raycast(from, beamDir, SHOT_RANGE);
        const endDist = Math.min(wallDist, from.distanceTo(aimTo));
        setAimBeam(a, true, from, from.clone().addScaledVector(beamDir, endDist), 'sniper');
        if (a.sniper.aimFor >= aimTime) {
          a.sniper.aimFor = 0;
          a.sniper.lockSounded = false;
          setAimBeam(a, false);
          const limit = Math.min(SHOT_RANGE, wallDist);
          const contact = traceActors(from, beamDir, limit - .005, a, player);
          const hitTarget = contact?.actor;
          const hit = Boolean(hitTarget && !protectedActor(hitTarget) && !isAlly(a, hitTarget, r));
          let damage = 0;
          if (hit) {
            damage = (profile?.damage ?? 45) * (a.damageScale ?? 1);
          }
          a.recoil = 1;
          a.flash = .064;
          a.shotIn = 1.4;
          setPose(a);
          const hitPos = from.clone().addScaledVector(beamDir, contact?.distance ?? limit);
          onShot?.({ x: from.x, y: from.y, z: from.z, target: hitTarget, hit, head: Boolean(contact?.head), damage, from, to: hitPos, actor: a, weapon: 'sniper', wall: !contact && wallDist < SHOT_RANGE });
          if (hit && owned.has(hitTarget)) hurt(hitTarget, damage, a, contact.head, hitPos, 'sniper');
        }
      }
    }

    if (a.boss) {
      if (a.boss.phase === 2) {
        a.boss.sweepHitCooldown = Math.max(0, a.boss.sweepHitCooldown - dt);
        if (a.boss.mode === 'fight') {
          setAimBeam(a, false);
          a.boss.timer -= dt;
          if (a.boss.timer <= 0 && target) {
            a.boss.mode = 'telegraph';
            a.boss.timer = profile?.sweepTelegraph ?? 0.9;
            a.boss.sweepBaseYaw = Math.atan2(target.x - a.x, target.z - a.z);
            a.boss.sweepProgress = 0;
            a.boss.telegraphed = false;
            a.burst = 0;
          }
        } else if (a.boss.mode === 'telegraph') {
          if (!a.boss.telegraphed) {
            a.boss.telegraphed = true;
            telegraphHandler?.({ kind: 'boss-sweep', actor: a, x: a.x, y: a.y + 1.45, z: a.z });
          }
          const from = a.model.muzzle.getWorldPosition(new THREE.Vector3());
          if (!canSee(a.x, a.y + 1.42, a.z, from.x, from.y, from.z)) from.set(a.x, a.y + 1.42, a.z);
          const startYaw = a.boss.sweepBaseYaw - 0.55;
          const beamDir = new THREE.Vector3(Math.sin(startYaw), 0, Math.cos(startYaw)).normalize();
          const wallDist = map.raycast(from, beamDir, SHOT_RANGE);
          setAimBeam(a, true, from, from.clone().addScaledVector(beamDir, Math.min(SHOT_RANGE, wallDist)), 'boss-sweep');
          a.boss.timer -= dt;
          if (a.boss.timer <= 0) {
            a.boss.mode = 'sweep';
            a.boss.timer = profile?.sweepDuration ?? 1.4;
            a.boss.sweepProgress = 0;
          }
        } else if (a.boss.mode === 'sweep') {
          const duration = profile?.sweepDuration ?? 1.4;
          a.boss.timer -= dt;
          a.boss.sweepProgress = THREE.MathUtils.clamp(1 - a.boss.timer / duration, 0, 1);
          const yaw = a.boss.sweepBaseYaw + (a.boss.sweepProgress * 2 - 1) * 0.55;
          const from = a.model.muzzle.getWorldPosition(new THREE.Vector3());
          if (!canSee(a.x, a.y + 1.42, a.z, from.x, from.y, from.z)) from.set(a.x, a.y + 1.42, a.z);
          const beamDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
          const wallDist = map.raycast(from, beamDir, SHOT_RANGE);
          const limit = Math.min(SHOT_RANGE, wallDist);
          const contact = traceActors(from, beamDir, limit - .005, a, player);
          const beamEnd = from.clone().addScaledVector(beamDir, contact?.distance ?? limit);
          setAimBeam(a, true, from, beamEnd, 'boss-sweep');
          const hitTarget = contact?.actor;
          if (hitTarget && !protectedActor(hitTarget) && !isAlly(a, hitTarget, r) && a.boss.sweepHitCooldown <= 0) {
            a.boss.sweepHitCooldown = 0.45;
            const damage = (profile?.damage ?? 12) * 1.4 * (a.damageScale ?? 1);
            onShot?.({ x: from.x, y: from.y, z: from.z, target: hitTarget, hit: true, head: false, damage, from, to: beamEnd, actor: a, wall: false });
            if (owned.has(hitTarget)) hurt(hitTarget, damage, a, false, beamEnd, 'rifle');
          }
          if (a.boss.timer <= 0) {
            a.boss.mode = 'fight';
            a.boss.timer = profile?.sweepInterval ?? 5.2;
            setAimBeam(a, false);
          }
        }
      } else if (a.boss.phase === 3) {
        setAimBeam(a, false);
        a.boss.timer -= dt;
        if (a.boss.timer <= 0) {
          if (a.boss.mode === 'volley') {
            a.boss.mode = 'vulnerable';
            a.boss.timer = profile?.vulnerableDuration ?? 2.0;
            a.burst = 0;
          } else {
            a.boss.mode = 'volley';
            a.boss.timer = profile?.volleyDuration ?? 1.6;
            a.shotIn = Math.min(a.shotIn, 0.08);
          }
        }
      } else {
        setAimBeam(a, false);
      }
    }
  }

  function shoot(a, player, r = null, activeShooters = null, shooterBudget = null) {
    if (r) {
      if (a.sniper) return;
      if (a.heavy && a.heavy.phase === 'pause') return;
      if (a.boss) {
        if (a.boss.phase === 2 && (a.boss.mode === 'telegraph' || a.boss.mode === 'sweep')) return;
        if (a.boss.phase === 3 && a.boss.mode === 'vulnerable') return;
      }
    }
    const intended = a.focus;
    if (!intended?.alive || isAlly(a, intended, r) || !botReadyToFire(a, a.shield)) return;
    if (shooterBudget !== null) {
      if (shooterBudget <= 0) return;
      if (!activeShooters.has(a) && activeShooters.size >= shooterBudget) return;
    }
    const horizontal = Math.sqrt(d2(a, intended));
    if (!botShotAligned(horizontal, offset(a.yaw, Math.atan2(intended.x-a.x,intended.z-a.z)))) return;
    const tx = intended.x, ty = groundY(intended)+targetHeight(intended,a.aimHead), tz = intended.z;
    if (!canSee(a.x, a.y+1.53, a.z, tx, ty, tz)) { a.think = 0; a.shotIn = .12; return; }
    if (activeShooters) activeShooters.add(a);
    const from = a.model.muzzle.getWorldPosition(new THREE.Vector3());
    // Use a safe origin if the animated muzzle extends across a thin piece of cover.
    if (!canSee(a.x, a.y+1.42, a.z, from.x, from.y, from.z)) from.set(a.x,a.y+1.42,a.z);
    const planar = Math.hypot(tx-from.x,tz-from.z) || 1;
    const headLift = a.aimHead ? 0 : targetHeight(intended,true)-targetHeight(intended,false);
    const {lateral, vertical} = botShotError(horizontal, a.style.accuracy, planar, headLift, random, aimLevel());
    const aimAt = new THREE.Vector3(tx + (tz-from.z)*lateral, ty + vertical, tz - (tx-from.x)*lateral);
    const dir = aimAt.sub(from).normalize();
    const world = map.raycast(from,dir,SHOT_RANGE);
    const limit = Math.min(SHOT_RANGE,world);
    const contact = traceActors(from,dir,limit-.005,a,player);
    const target = contact?.actor;
    const friendly = isAlly(a, target, r);
    const hit = !!target && !protectedActor(target) && !friendly;
    const profile = actorProfile(a, r);
    let damage = 0;
    if (hit) {
      if (profile && Number.isFinite(profile.damage)) {
        const headMult = contact.head && Number.isFinite(profile.headMultiplier) ? profile.headMultiplier : 1;
        damage = contact.head && Number.isFinite(profile.headDamage)
          ? profile.headDamage : profile.damage * headMult;
      } else {
        damage = botDamage(contact.head, random, aimLevel());
      }
      if (a.damageScale != null && a.damageScale !== 1) damage *= a.damageScale;
    }
    advanceBotBurst(a, random, aimLevel());
    a.recoil = 1;
    a.flash = .056;
    setPose(a);
    const to = from.clone().addScaledVector(dir,contact?.distance ?? limit);
    onShot?.({ x: from.x, y: from.y, z: from.z, target, hit, head: Boolean(contact?.head), damage, from, to, actor: a,
      wall: !contact && world<SHOT_RANGE });
    if (hit && owned.has(target)) hurt(target,damage,a,contact.head,to,a.weapon ?? 'rifle');
  }

  function handleMeleeHit(event) {
    if (owned.has(event.victim)) {
      hurt(event.victim, event.damage, event.attacker, false, undefined, 'knife');
      return;
    }
    meleeHitHandler?.(event);
  }

  function update(dt, player) {
    if (disposed || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt,.1);
    const r = resolveRules();
    const meleeTargets = player ? [player, ...actors] : actors;
    for (const a of actors) {
      if (!a.alive) {
        a.deadFor += dt;
        if (!r || r.autoRespawn !== false) {
          a.respawnIn -= dt;
          if (a.respawnIn <= 0) { spawn(a,player); continue; }
        }
        if (a.model.root.visible && a.deadFor < .86) {
          const t = Math.min(1,a.deadFor/.51);
          const fall = t*t*(3-2*t);
          const drop = fall*Math.PI*.5 + Math.sin(t*Math.PI)*.07;
          a.model.root.position.set(a.x+a.fallX*fall,a.y,a.z+a.fallZ*fall);
          a.model.pose({ stride: a.phase,gait: a.gait*(1-t),aim: a.aim*(1-t),pitch: a.pitch,idle: a.clock });
          a.model.collapse(a.fallAxis,drop,Math.max(0,a.deadFor-.56)*.1);
        }
        continue;
      }
      if (a.speedTimer > 0) {
        a.speedTimer -= dt;
        if (a.speedTimer <= 0) {
          a.speedTimer = 0;
          a.speedScale = a.baseSpeedScale ?? 1;
        }
      }
      a.clock += dt*2.3;
      a.shield -= dt;
      if (isMeleeActor(a)) {
        a.flash = 0;
        a.recoil = 0;
        const profile = actorProfile(a, r);
        if (profile && a.melee) {
          if (Number.isFinite(profile.damage)) a.melee.damage = profile.damage;
          if (Number.isFinite(profile.speed) && profile.speed > 0) a.melee.speed = profile.speed;
          if (Number.isFinite(profile.cooldown) && profile.cooldown >= 0) a.melee.cooldownDuration = profile.cooldown;
        }
        stepMelee(a, {
          dt,
          map,
          navigation,
          targets: meleeTargets,
          actors,
          rules: r,
          canSee,
          onHit: handleMeleeHit,
          onStep,
          setPose,
        });
        continue;
      }
      a.flash = Math.max(0,a.flash-dt);
      a.recoil *= Math.exp(-dt*17);
      a.think -= dt;
      a.shotIn -= dt;
      a.plan -= dt;
      a.switchIn -= dt;
      if (a.memory) a.memory.remaining -= dt;
      if (a.notice && (a.notice.remaining -= dt) <= 0) a.notice = null;
      if (a.switchIn <= 0) {
        a.strafe *= -1;
        a.switchIn = a.boss?.phase === 3 ? .32 + random()*.38 : .68 + random()*.89;
      }
      if (a.think <= 0 || (a.focus && (!a.focus.alive || isAlly(a, a.focus, r)))) {
        sense(a,player,r);
        a.think = botThink(random, aimLevel());
      }
      if (r && (a.sniper || a.heavy || a.elite || a.boss)) {
        updateArchetypeAI(a, dt, player, r);
      }
      move(a,dt,r);
    }
    const useBudget = Boolean(r && Number.isFinite(r.maxShooters) && r.maxShooters < actors.length);
    const shooterBudget = useBudget ? Math.max(0, Math.floor(r.maxShooters)) : null;
    let activeShooters = null;
    if (useBudget) {
      activeShooters = new Set();
      for (const a of actors) {
        if (a.alive && !isMeleeActor(a) && (a.burst > 0 || a.flash > 0)) {
          if (activeShooters.size < shooterBudget) activeShooters.add(a);
          else a.burst = 0;
        }
      }
    }
    for (const a of actors) {
      if (a.alive && !isMeleeActor(a)) shoot(a, player, r, activeShooters, shooterBudget);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (aimBeamGroup) {
      for (const line of aimBeamLines.values()) line.geometry.dispose();
      aimBeamLines.clear();
      aimBeamMat?.dispose();
      aimBeamGroup.removeFromParent();
      aimBeamGroup = null;
      aimBeamMat = null;
    }
    models.group.removeFromParent();
    if (!pool) models.dispose();
  }

  function setRules(next) {
    if (activeRules && !next) {
      // reset() reuses the actors and rigs; normal deathmatch spawns never set these fields.
      for (const [i, a] of actors.entries()) {
        setAimBeam(a, false);
        Object.assign(a, identity(i), { style: a.ownStyle });
        for (const key of ['team', 'kind', 'melee', 'sniper', 'heavy', 'elite', 'boss', 'weapon',
          'maxHp', 'shieldHp', 'maxShieldHp', 'speedScale', 'baseSpeedScale', 'speedTimer', 'damageScale']) {
          delete a[key];
        }
        a.model.root.scale.setScalar(1);
        a.model.setInfected?.(false);
        a.model.setAccent?.(null);
      }
    }
    activeRules = next ?? null;
  }

  function setMeleeHit(fn) {
    meleeHitHandler = typeof fn === 'function' ? fn : null;
  }

  function setBeforeDamage(fn) {
    beforeDamageHandler = typeof fn === 'function' ? fn : null;
  }

  function setTelegraph(fn) {
    telegraphHandler = typeof fn === 'function' ? fn : null;
  }

  reset();
  return {
    actors, get count() { return actors.length; }, difficulty: activeDifficulty,
    grow, clearField, identity, update, trace, traceAll, hurt, hideCorpse, reset, findSpawn, dispose,
    spawnActor, setActorSpeed, setActorMelee, setRules, setMeleeHit, setBeforeDamage, setTelegraph, getRules: resolveRules,
    navigation, canSee, flashMeshes: models.flashMeshes,
  };
}
