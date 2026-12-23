import * as THREE from 'three';
import { advanceFootstep } from '../footsteps.js';
import { eyeHeight } from '../player-collision.js';

export const MELEE_WINDUP = 0.35;
export const MELEE_TRIGGER_RANGE = 1.85;
export const MELEE_REACH = 2.05;
export const MELEE_VERTICAL_REACH = 1.65;
export const MELEE_COOLDOWN = 0.72;
export const MELEE_SPEED = 5.35;
export const MELEE_DAMAGE = 25;
export const MELEE_RADIUS = 0.34;
export const MELEE_TARGET_INTERVAL = 0.25;

const TAU = Math.PI * 2;
const VIEW_RANGE = 37;
const EPS = 1e-9;

const sq = (x) => x * x;
const d2 = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
const offset = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const groundY = (actor) => actor.y ?? 0;
const chestHeight = (actor) => 1.31 - (actor.crouch ?? 0) * 0.55;
const headHeight = (actor) => (actor.model ? 1.61 : eyeHeight(actor.crouch ?? 0) - 0.006);

const sightOrigin = new THREE.Vector3();
const sightDir = new THREE.Vector3();

function isAlly(a, b, rules) {
  if (!rules || rules.rivalry !== 'teams' || !a || !b) return false;
  return a.team !== undefined && a.team !== null && a.team === b.team;
}

export function hasMeleeSight(map, actor, target, canSeeFn = null) {
  if (!actor || !target) return false;
  const ax = actor.x;
  const ay = groundY(actor) + 1.50;
  const az = actor.z;
  const tx = target.x;
  const tz = target.z;
  const tyChest = groundY(target) + chestHeight(target);
  const tyHead = groundY(target) + headHeight(target);

  const check = (ty) => {
    if (typeof canSeeFn === 'function') {
      return Boolean(canSeeFn(ax, ay, az, tx, ty, tz));
    }
    if (!map || typeof map.raycast !== 'function') return true;
    sightOrigin.set(ax, ay, az);
    sightDir.set(tx - ax, ty - ay, tz - az);
    const distance = sightDir.length();
    if (distance <= 0.01) return true;
    sightDir.multiplyScalar(1 / distance);
    return map.raycast(sightOrigin, sightDir, distance) >= distance - 0.008;
  };

  return check(tyChest) || check(tyHead);
}

export function createMeleeState(options = {}) {
  return {
    phase: 'chase',
    windup: 0,
    cooldown: 0,
    slash: 0,
    repath: 0,
    targetTimer: 0,
    targetInterval: Number.isFinite(options.targetInterval) && options.targetInterval > 0
      ? options.targetInterval : MELEE_TARGET_INTERVAL,
    targetId: null,
    lastGoalX: null,
    lastGoalZ: null,
    damage: Number.isFinite(options.damage) ? options.damage : MELEE_DAMAGE,
    reach: Number.isFinite(options.reach) ? options.reach : MELEE_REACH,
    triggerRange: Number.isFinite(options.triggerRange) ? options.triggerRange : MELEE_TRIGGER_RANGE,
    windupDuration: Number.isFinite(options.windup) ? options.windup : MELEE_WINDUP,
    cooldownDuration: Number.isFinite(options.cooldown) ? options.cooldown : MELEE_COOLDOWN,
    speed: Number.isFinite(options.speed) ? options.speed : MELEE_SPEED,
    stepWeight: Number.isFinite(options.stepWeight) ? options.stepWeight : 1.15,
  };
}

function pickTarget(actor, targets, map, rules, canSeeFn) {
  let visibleBest = null;
  let visibleDist = Infinity;
  let fallbackBest = null;
  let fallbackDist = Infinity;
  const detectScale = rules?.player?.detectRange;

  for (const target of targets) {
    if (!target?.alive || target === actor || isAlly(actor, target, rules)) continue;
    const distSq = d2(actor, target);
    if (target.id === 'player' && Number.isFinite(detectScale) && detectScale > 0 && detectScale < 1) {
      const maxDetect = VIEW_RANGE * detectScale;
      if (distSq > maxDetect * maxDetect) continue;
    }
    if (distSq < fallbackDist) {
      fallbackBest = target;
      fallbackDist = distSq;
    }
    if (distSq < visibleDist && hasMeleeSight(map, actor, target, canSeeFn)) {
      visibleBest = target;
      visibleDist = distSq;
    }
  }
  return visibleBest ?? fallbackBest;
}

function applyPose(actor, dt, slash, setPose, windup = 0) {
  const extra = {
    weapon: 'knife',
    slash,
    infected: actor.kind === 'infected',
    windup,
  };
  if (typeof setPose === 'function') {
    setPose(actor, dt, extra);
    return;
  }
  if (!actor.model) return;
  actor.model.root.position.set(actor.x, groundY(actor), actor.z);
  actor.model.root.rotation.y = actor.yaw ?? 0;
  actor.model.pose?.({
    stride: actor.phase ?? 0,
    gait: actor.gait ?? 0,
    legYaw: actor.legYaw ?? 0,
    aim: 0,
    pitch: actor.pitch ?? 0,
    recoil: 0,
    flashTime: 0,
    idle: actor.clock ?? 0,
    motion: true,
    dt,
    ...extra,
  });
  if (actor.model.skull && actor.skull) {
    actor.model.skull.getWorldPosition(actor.skull);
  }
}

export function stepMelee(actor, {
  dt,
  map,
  navigation,
  targets = [],
  actors = targets,
  rules = null,
  canSee = null,
  onHit = null,
  onStep = null,
  setPose = null,
} = {}) {
  if (!actor?.alive || !Number.isFinite(dt) || dt <= 0) {
    return { attacked: false, hit: false, phase: actor?.melee?.phase ?? 'chase' };
  }

  const m = actor.melee ?? (actor.melee = createMeleeState());
  const ease = 1 - Math.exp(-dt * 13);
  if (m.cooldown > 0) m.cooldown = Math.max(0, m.cooldown - dt);
  if (m.slash > 0) m.slash = Math.max(0, m.slash - dt * 3.8);
  if (m.repath > 0) m.repath = Math.max(0, m.repath - dt);
  if (m.targetTimer > 0) m.targetTimer = Math.max(0, m.targetTimer - dt);

  actor.aim = 0;
  actor.flash = 0;
  actor.burst = 0;

  if (m.phase === 'windup') {
    const locked = targets.find((t) => t?.id === m.targetId && t.alive && !isAlly(actor, t, rules)) ?? null;
    if (!locked) {
      m.phase = 'chase';
      m.windup = 0;
      m.targetId = null;
      actor.focus = null;
    } else {
      actor.focus = locked;
      const dxLock = locked.x - actor.x;
      const dzLock = locked.z - actor.z;
      const horizBefore = Math.hypot(dxLock, dzLock);
      const targetYaw = Math.atan2(dxLock, dzLock);
      actor.yaw = (actor.yaw ?? 0) + offset(actor.yaw ?? 0, targetYaw) * (1 - Math.exp(-dt * 16));
      if (horizBefore > 0.72) {
        const lungeSpeed = m.speed * (actor.speedScale ?? 1) * 0.42;
        const dirX = dxLock / horizBefore;
        const dirZ = dzLock / horizBefore;
        actor.vx = dirX * lungeSpeed;
        actor.vz = dirZ * lungeSpeed;
        const stepX = actor.vx * dt;
        const stepZ = actor.vz * dt;
        if (!map?.blocked || !map.blocked(actor.x + stepX, actor.z + stepZ, MELEE_RADIUS)) {
          actor.x += stepX;
          actor.z += stepZ;
        } else {
          if (!map.blocked(actor.x + stepX, actor.z, MELEE_RADIUS)) actor.x += stepX;
          else actor.vx = 0;
          if (!map.blocked(actor.x, actor.z + stepZ, MELEE_RADIUS)) actor.z += stepZ;
          else actor.vz = 0;
        }
      } else {
        actor.vx = 0;
        actor.vz = 0;
      }
      actor.gait = (actor.gait ?? 0) * Math.exp(-dt * 10);
      actor.legYaw = (actor.legYaw ?? 0) * Math.exp(-dt * 14);
      const horiz = Math.hypot(locked.x - actor.x, locked.z - actor.z);
      const vert = Math.abs(groundY(locked) - groundY(actor));
      actor.pitch = Math.atan2(groundY(locked) + chestHeight(locked) - groundY(actor) - 1.34, Math.max(0.1, horiz));

      m.windup = Math.max(0, m.windup - dt);
      const windupProgress = 1 - m.windup / Math.max(EPS, m.windupDuration);
      if (m.windup <= EPS) {
        const sight = hasMeleeSight(map, actor, locked, canSee);
        const hit = horiz <= m.reach && vert <= MELEE_VERTICAL_REACH && sight;
        m.phase = 'recover';
        m.cooldown = m.cooldownDuration;
        m.slash = 1;
        if (hit) {
          const damage = m.damage * (actor.damageScale ?? 1);
          onHit?.({
            attacker: actor,
            victim: locked,
            weapon: 'knife',
            damage,
            head: false,
            distance: horiz,
          });
        }
        applyPose(actor, dt, m.slash, setPose, 0);
        return { attacked: true, hit, phase: m.phase, target: locked };
      }

      applyPose(actor, dt, m.slash, setPose, windupProgress);
      return { attacked: false, hit: false, phase: m.phase, target: locked };
    }
  }

  if (m.phase === 'recover' && m.cooldown <= EPS) {
    m.phase = 'chase';
  }

  let target = m.targetId
    ? (targets.find((t) => t?.id === m.targetId && t.alive && !isAlly(actor, t, rules)) ?? null)
    : null;
  if (target && target.id === 'player') {
    const detectScale = rules?.player?.detectRange;
    if (Number.isFinite(detectScale) && detectScale > 0 && detectScale < 1) {
      const maxDetect = VIEW_RANGE * detectScale;
      if (d2(actor, target) > maxDetect * maxDetect) target = null;
    }
  }
  if (!target || m.targetTimer <= EPS) {
    target = pickTarget(actor, targets, map, rules, canSee);
    m.targetTimer = m.targetInterval;
  }
  actor.focus = target;
  if (!target) {
    m.targetId = null;
    actor.vx = (actor.vx ?? 0) * Math.exp(-dt * 12);
    actor.vz = (actor.vz ?? 0) * Math.exp(-dt * 12);
    actor.gait = (actor.gait ?? 0) * Math.exp(-dt * 12);
    applyPose(actor, dt, m.slash, setPose);
    return { attacked: false, hit: false, phase: m.phase };
  }

  m.targetId = target.id;
  const dxTarget = target.x - actor.x;
  const dzTarget = target.z - actor.z;
  const horiz = Math.hypot(dxTarget, dzTarget);
  const vert = Math.abs(groundY(target) - groundY(actor));

  if (
    m.phase === 'chase' &&
    m.cooldown <= EPS &&
    horiz <= m.triggerRange &&
    vert <= MELEE_VERTICAL_REACH &&
    hasMeleeSight(map, actor, target, canSee)
  ) {
    m.phase = 'windup';
    m.windup = m.windupDuration;
    actor.vx = 0;
    actor.vz = 0;
    actor.path = [];
    const targetYaw = Math.atan2(dxTarget, dzTarget);
    actor.yaw = (actor.yaw ?? 0) + offset(actor.yaw ?? 0, targetYaw) * (1 - Math.exp(-dt * 16));
    actor.gait = (actor.gait ?? 0) * Math.exp(-dt * 14);
    applyPose(actor, dt, m.slash, setPose);
    return { attacked: false, hit: false, phase: m.phase, target };
  }

  let mx = 0;
  let mz = 0;
  const direct = navigation && typeof navigation.clear === 'function'
    ? navigation.clear(actor.x, actor.z, target.x, target.z, MELEE_RADIUS)
    : (!map?.blocked || !map.blocked((actor.x + target.x) * 0.5, (actor.z + target.z) * 0.5, MELEE_RADIUS));

  if (direct) {
    actor.path = [{ x: target.x, z: target.z }];
    if (horiz > 0.05) {
      mx = dxTarget / horiz;
      mz = dzTarget / horiz;
    }
  } else if (navigation && typeof navigation.route === 'function') {
    const goalMoved = m.lastGoalX == null || sq(target.x - m.lastGoalX) + sq(target.z - m.lastGoalZ) > 1.2 * 1.2;
    if (!Array.isArray(actor.path) || actor.path.length === 0 || m.repath <= 0 || (actor.stuck ?? 0) > 0.45 || goalMoved) {
      actor.path = navigation.route(actor.x, actor.z, { x: target.x, z: target.z });
      m.repath = 0.35;
      m.lastGoalX = target.x;
      m.lastGoalZ = target.z;
      while (actor.path.length > 1 && navigation.clear(actor.x, actor.z, actor.path[1].x, actor.path[1].z)) {
        actor.path.shift();
      }
    }
    while (actor.path.length > 1 && d2(actor, actor.path[0]) < 0.32 * 0.32) {
      actor.path.shift();
      while (actor.path.length > 1 && navigation.clear(actor.x, actor.z, actor.path[1].x, actor.path[1].z)) {
        actor.path.shift();
      }
    }
    const wp = actor.path[0];
    if (wp) {
      const dist = Math.hypot(wp.x - actor.x, wp.z - actor.z);
      if (dist > 0.05) {
        mx = (wp.x - actor.x) / dist;
        mz = (wp.z - actor.z) / dist;
      }
    } else if (horiz > 0.05) {
      mx = dxTarget / horiz;
      mz = dzTarget / horiz;
    }
  } else if (horiz > 0.05) {
    mx = dxTarget / horiz;
    mz = dzTarget / horiz;
  }

  const walkLen = Math.hypot(mx, mz);
  if (walkLen > 0.03 && Array.isArray(actors)) {
    for (const other of actors) {
      if (other === actor || !other?.alive || other === target) continue;
      const sx = actor.x - other.x;
      const sz = actor.z - other.z;
      const dist = Math.hypot(sx, sz);
      if (dist >= 0.86 || dist < 0.001) continue;
      const weight = (0.86 - dist) * 1.65 / dist;
      mx += sx * weight;
      mz += sz * weight;
    }
  }

  const len = Math.hypot(mx, mz);
  const speed = m.speed * (actor.speedScale ?? 1) * (m.phase === 'recover' ? 0.55 : 1);
  actor.vx = (actor.vx ?? 0) + ((len > 0 ? (mx / Math.max(1, len)) * speed : 0) - (actor.vx ?? 0)) * ease;
  actor.vz = (actor.vz ?? 0) + ((len > 0 ? (mz / Math.max(1, len)) * speed : 0) - (actor.vz ?? 0)) * ease;

  const stepX = actor.vx * dt;
  const stepZ = actor.vz * dt;
  let moved = 0;
  if (Math.abs(stepX) + Math.abs(stepZ) > 0.0003) {
    const startX = actor.x;
    const startZ = actor.z;
    if (!map?.blocked || !map.blocked(actor.x + stepX, actor.z + stepZ, MELEE_RADIUS)) {
      actor.x += stepX;
      actor.z += stepZ;
    } else {
      if (!map.blocked(actor.x + stepX, actor.z, MELEE_RADIUS)) actor.x += stepX;
      else actor.vx = 0;
      if (!map.blocked(actor.x, actor.z + stepZ, MELEE_RADIUS)) actor.z += stepZ;
      else actor.vz = 0;
    }
    moved = Math.hypot(actor.x - startX, actor.z - startZ);
  }

  actor.stuck = walkLen > 0.3 && moved < dt * 0.27 ? (actor.stuck ?? 0) + dt : Math.max(0, (actor.stuck ?? 0) - dt * 2);
  if ((actor.stuck ?? 0) > 0.55 && walkLen > 0.05) {
    const nudgeSign = ((actor.phase ?? 0) % 2) > 1 ? 1 : -1;
    const perpX = -mz * nudgeSign;
    const perpZ = mx * nudgeSign;
    const nudge = 0.22;
    if (!map?.blocked || !map.blocked(actor.x + perpX * nudge, actor.z + perpZ * nudge, MELEE_RADIUS)) {
      actor.x += perpX * nudge * Math.min(1, dt * 8);
      actor.z += perpZ * nudge * Math.min(1, dt * 8);
    }
    m.repath = 0;
  }
  const targetYaw = walkLen > 0.05 ? Math.atan2(mx, mz) : Math.atan2(dxTarget, dzTarget);
  actor.yaw = (actor.yaw ?? 0) + offset(actor.yaw ?? 0, targetYaw) * (1 - Math.exp(-dt * 12));
  const v = moved / dt;
  actor.gait = (actor.gait ?? 0) + (Math.min(1, v / 3.3) - (actor.gait ?? 0)) * (1 - Math.exp(-dt * 12));
  actor.phase = ((actor.phase ?? 0) + v * 3.55 * dt) % TAU;
  const legYaw = v > 0.15 ? THREE.MathUtils.clamp(offset(actor.yaw, Math.atan2(actor.vx, actor.vz)), -1.2, 1.2) : 0;
  actor.legYaw = (actor.legYaw ?? 0) + (legYaw - (actor.legYaw ?? 0)) * ease;
  actor.pitch = (actor.pitch ?? 0) * (1 - ease);

  applyPose(actor, dt, m.slash, setPose);

  if (typeof onStep === 'function') {
    const step = advanceFootstep(actor.stepTravel ?? 0, moved, dt, actor);
    actor.stepTravel = step.travel;
    if (step.speed) onStep(actor, step.speed * m.stepWeight);
  }

  return { attacked: false, hit: false, phase: m.phase, target };
}

export function createMeleeController({ map, navigation, rules = null, canSee = null, onHit = null, onStep = null } = {}) {
  return {
    step(actor, dt, targets, actors = targets) {
      return stepMelee(actor, { dt, map, navigation, targets, actors, rules, canSee, onHit, onStep });
    },
  };
}
