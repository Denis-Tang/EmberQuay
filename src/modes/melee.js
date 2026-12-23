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
const CLIMB_BODY_RADIUS = 0.31;
const CLIMB_MAX_STEP = 1.50;
const CLIMB_MAX_GAP = 3.35;
const CLIMB_VERT_SPEED = 4.6;
const GRAVITY = 17.1;

const climbGraphCache = new WeakMap();

const sq = (x) => x * x;
const d2 = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
const offset = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const groundY = (actor) => actor.y ?? 0;
const chestHeight = (actor) => 1.31 - (actor.crouch ?? 0) * 0.55;
const headHeight = (actor) => (actor.model ? 1.61 : eyeHeight(actor.crouch ?? 0) - 0.006);

const sightOrigin = new THREE.Vector3();
const sightDir = new THREE.Vector3();

function blockContainsFootprint(x, z, r, b) {
  const dx = Math.max(b.minX - x, x - b.maxX, 0);
  const dz = Math.max(b.minZ - z, z - b.maxZ, 0);
  return dx * dx + dz * dz < r * r;
}

function fitsAtHeight(map, x, y, z, r = CLIMB_BODY_RADIUS) {
  if (!map || typeof map.blocked !== 'function') return true;
  return !map.blocked(x, z, r, y + 0.02, y + 1.72);
}

function clearAtHeight(map, x0, z0, x1, z1, y, r = CLIMB_BODY_RADIUS) {
  if (!map || typeof map.blocked !== 'function') return true;
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(dist / 0.35));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (map.blocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, r, y + 0.02, y + 1.72)) {
      return false;
    }
  }
  return true;
}

function supportHeightAt(map, x, z, currentY, maxStepUp = 0.45) {
  let best = -1;
  if (fitsAtHeight(map, x, 0, z, CLIMB_BODY_RADIUS)) best = 0;
  const blocks = map?.blocks;
  if (Array.isArray(blocks)) {
    for (const b of blocks) {
      if (b.top <= 0.02 || b.top > currentY + maxStepUp) continue;
      if (!blockContainsFootprint(x, z, CLIMB_BODY_RADIUS, b)) continue;
      if (b.top > best && fitsAtHeight(map, x, b.top, z, CLIMB_BODY_RADIUS)) {
        best = b.top;
      }
    }
  }
  return best >= 0 ? best : null;
}

function getClimbGraph(map, navigation) {
  if (!map || !Array.isArray(map.blocks) || map.blocks.length === 0) return null;
  const cached = climbGraphCache.get(map);
  if (cached) return cached;

  const groundPts = Array.isArray(navigation?.main) ? navigation.main : [];
  const nodes = [];

  for (let idx = 0; idx < map.blocks.length; idx++) {
    const b = map.blocks[idx];
    if (b.top <= 0.05) continue;
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    if (w < 0.2 || d < 0.2) continue;
    const pts = [];
    const step = 0.7;
    const x0 = b.minX + Math.min(0.25, w * 0.5);
    const x1 = b.maxX - Math.min(0.25, w * 0.5);
    const z0 = b.minZ + Math.min(0.25, d * 0.5);
    const z1 = b.maxZ - Math.min(0.25, d * 0.5);
    for (let x = x0; x <= x1 + 1e-6; x += step) {
      for (let z = z0; z <= z1 + 1e-6; z += step) {
        if (fitsAtHeight(map, x, b.top, z, CLIMB_BODY_RADIUS)) {
          pts.push({ x, z });
        }
      }
    }
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    if (fitsAtHeight(map, cx, b.top, cz, CLIMB_BODY_RADIUS)) {
      pts.push({ x: cx, z: cz });
    }
    if (!pts.length) continue;

    const entries = [];
    if (b.top <= CLIMB_MAX_STEP && groundPts.length) {
      // Collect up to 4 distinct perimeter ground approaches (one per quadrant around block center).
      const bestByQuad = [null, null, null, null];
      for (const p of pts) {
        for (const g of groundPts) {
          const dist = Math.hypot(p.x - g.x, p.z - g.z);
          if (dist > CLIMB_MAX_GAP) continue;
          const q = (g.x >= cx ? 1 : 0) + (g.z >= cz ? 2 : 0);
          if (bestByQuad[q] && dist >= bestByQuad[q].dist) continue;
          if (!clearAtHeight(map, g.x, g.z, p.x, p.z, b.top)) continue;
          bestByQuad[q] = { ground: g, mount: p, dist };
        }
      }
      for (const item of bestByQuad) {
        if (item) entries.push(item);
      }
    }

    nodes.push({
      id: nodes.length,
      blockIdx: idx,
      b,
      top: b.top,
      pts,
      entries,
      edges: [],
    });
  }

  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const b = nodes[j];
      if (b.top > a.top + CLIMB_MAX_STEP) continue;
      let bestDist = Infinity;
      let fromPt = null;
      let toPt = null;
      const linkY = Math.max(a.top, b.top);
      for (const pa of a.pts) {
        for (const pb of b.pts) {
          const dist = Math.hypot(pa.x - pb.x, pa.z - pb.z);
          if (dist > CLIMB_MAX_GAP || dist >= bestDist) continue;
          if (!clearAtHeight(map, pa.x, pa.z, pb.x, pb.z, linkY)) continue;
          bestDist = dist;
          fromPt = pa;
          toPt = pb;
        }
      }
      if (bestDist <= CLIMB_MAX_GAP) {
        a.edges.push({ to: b.id, fromPt, toPt, dist: bestDist });
      }
    }
  }

  const graph = { nodes, groundPts };
  climbGraphCache.set(map, graph);
  return graph;
}

function findNodeForActor(graph, x, y, z, { exactOnly = false } = {}) {
  if (!graph || y <= 0.05) return null;
  let exact = null;
  let exactDist = Infinity;
  let near = null;
  let nearDist = Infinity;
  for (const node of graph.nodes) {
    const dy = Math.abs(node.top - y);
    if (dy <= 0.30 && blockContainsFootprint(x, z, CLIMB_BODY_RADIUS + 0.15, node.b)) {
      const cx = (node.b.minX + node.b.maxX) * 0.5;
      const cz = (node.b.minZ + node.b.maxZ) * 0.5;
      const d = Math.hypot(x - cx, z - cz);
      if (d < exactDist) {
        exactDist = d;
        exact = node;
      }
    } else if (!exactOnly && dy <= 1.55) {
      for (const p of node.pts) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < nearDist) {
          nearDist = d;
          near = node;
        }
      }
    }
  }
  return exact ?? (!exactOnly && nearDist <= 1.85 ? near : null);
}

function bestEntryForActor(node, actor) {
  if (!node?.entries?.length) return null;
  let best = node.entries[0];
  let bestD = Infinity;
  for (const e of node.entries) {
    const d = Math.hypot(actor.x - e.ground.x, actor.z - e.ground.z);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

function findClimbPlan(graph, startNode, targetNode, actor) {
  if (!graph || !targetNode) return null;
  const n = graph.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const prevEdge = new Array(n).fill(null);
  const visited = new Uint8Array(n);

  if (startNode) {
    dist[startNode.id] = 0;
  } else {
    for (const node of graph.nodes) {
      const entry = bestEntryForActor(node, actor);
      if (!entry) continue;
      dist[node.id] = Math.hypot(actor.x - entry.ground.x, actor.z - entry.ground.z);
    }
  }

  for (let step = 0; step < n; step++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === targetNode.id) break;
    visited[u] = 1;
    for (const edge of graph.nodes[u].edges) {
      const next = dist[u] + edge.dist + 0.8;
      if (next < dist[edge.to]) {
        dist[edge.to] = next;
        prev[edge.to] = u;
        prevEdge[edge.to] = edge;
      }
    }
  }

  if (!Number.isFinite(dist[targetNode.id])) return null;
  const chain = [];
  for (let cur = targetNode.id; cur !== -1; cur = prev[cur]) {
    chain.push({ node: graph.nodes[cur], edge: prevEdge[cur] });
  }
  chain.reverse();
  return chain;
}

function findDescentPlan(graph, startNode, target) {
  if (!graph || !startNode) return null;
  const n = graph.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const prevEdge = new Array(n).fill(null);
  const visited = new Uint8Array(n);
  dist[startNode.id] = 0;

  let bestExit = -1;
  let bestScore = Infinity;

  for (let step = 0; step < n; step++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0) break;
    visited[u] = 1;
    const node = graph.nodes[u];
    if (node.entries.length > 0) {
      const entry = bestEntryForActor(node, target);
      const score = dist[u] + Math.hypot(entry.ground.x - target.x, entry.ground.z - target.z) * 0.5;
      if (score < bestScore) {
        bestScore = score;
        bestExit = u;
      }
    }
    for (const edge of node.edges) {
      const next = dist[u] + edge.dist + 0.4;
      if (next < dist[edge.to]) {
        dist[edge.to] = next;
        prev[edge.to] = u;
        prevEdge[edge.to] = edge;
      }
    }
  }

  if (bestExit < 0) return null;
  const chain = [];
  for (let cur = bestExit; cur !== -1; cur = prev[cur]) {
    chain.push({ node: graph.nodes[cur], edge: prevEdge[cur] });
  }
  chain.reverse();
  return chain;
}

function nearestGroundCell(graph, x, z) {
  if (!graph?.groundPts?.length) return null;
  let best = null;
  let bestD = Infinity;
  for (const g of graph.groundPts) {
    const d = sq(g.x - x) + sq(g.z - z);
    if (d < bestD) {
      bestD = d;
      best = g;
    }
  }
  return best;
}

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
    climbTargetId: null,
    climbChain: null,
    climbStep: 0,
    stuckTime: 0,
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
        const curY = groundY(actor);
        const canStep = (nx, nz) => {
          if (!map?.blocked) return true;
          if (curY > 0.05) return !map.blocked(nx, nz, MELEE_RADIUS, curY + 0.02, curY + 1.72);
          return !map.blocked(nx, nz, MELEE_RADIUS);
        };
        if (canStep(actor.x + stepX, actor.z + stepZ)) {
          actor.x += stepX;
          actor.z += stepZ;
        } else {
          if (canStep(actor.x + stepX, actor.z)) actor.x += stepX;
          else actor.vx = 0;
          if (canStep(actor.x, actor.z + stepZ)) actor.z += stepZ;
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

  const curY = groundY(actor);
  const targetY = groundY(target);
  const elevatedMode = targetY > 0.08 || curY > 0.08;

  let mx = 0;
  let mz = 0;
  let climbing = false;
  let climbGoalY = curY;

  if (elevatedMode) {
    const graph = getClimbGraph(map, navigation);
    const targetNode = findNodeForActor(graph, target.x, targetY, target.z);

    let goalX = target.x;
    let goalZ = target.z;
    let useGroundNav = false;

    if (targetNode) {
      if (m.climbTargetId !== targetNode.id || !Array.isArray(m.climbChain) || m.climbChain.length === 0) {
        const startNode = findNodeForActor(graph, actor.x, curY, actor.z, { exactOnly: true });
        m.climbTargetId = targetNode.id;
        m.climbChain = findClimbPlan(graph, startNode, targetNode, actor);
        m.climbStep = startNode && m.climbChain?.length > 1 ? 1 : 0;
      }

      const chain = m.climbChain;
      if (chain && chain.length > 0) {
        // Advance completed climb steps when actor has reached that block surface.
        while (m.climbStep < chain.length) {
          const stepNode = chain[m.climbStep].node;
          const onStep = Math.abs(curY - stepNode.top) <= 0.30
            && blockContainsFootprint(actor.x, actor.z, CLIMB_BODY_RADIUS + 0.25, stepNode.b);
          if (onStep) {
            m.climbStep++;
          } else {
            break;
          }
        }

        if (m.climbStep >= chain.length) {
          // On the target's elevated surface: chase target directly.
          climbing = true;
          climbGoalY = targetNode.top;
        } else {
          const entry = chain[m.climbStep];
          if (m.climbStep === 0 && !entry.edge) {
            const first = entry.node;
            const approach = bestEntryForActor(first, actor);
            if (approach) {
              const dEntry = Math.hypot(approach.ground.x - actor.x, approach.ground.z - actor.z);
              const dMount = Math.hypot(approach.mount.x - actor.x, approach.mount.z - actor.z);
              const canMountDirect = (dEntry <= 1.55 || dMount <= 2.45)
                && clearAtHeight(map, actor.x, actor.z, approach.mount.x, approach.mount.z, first.top);
              if (curY <= 0.08 && !canMountDirect) {
                goalX = approach.ground.x;
                goalZ = approach.ground.z;
                useGroundNav = true;
              } else {
                goalX = approach.mount.x;
                goalZ = approach.mount.z;
                climbing = true;
                climbGoalY = first.top;
              }
            } else {
              goalX = first.pts[0].x;
              goalZ = first.pts[0].z;
              climbing = true;
              climbGoalY = first.top;
            }
          } else if (entry.edge) {
            const edge = entry.edge;
            const prevNode = chain[m.climbStep - 1]?.node;
            const dFrom = Math.hypot(edge.fromPt.x - actor.x, edge.fromPt.z - actor.z);
            const dTo = Math.hypot(edge.toPt.x - actor.x, edge.toPt.z - actor.z);
            if (prevNode && dFrom > 0.85 && dTo > 1.85 && Math.abs(curY - prevNode.top) <= 0.35) {
              goalX = edge.fromPt.x;
              goalZ = edge.fromPt.z;
              climbing = true;
              climbGoalY = prevNode.top;
            } else {
              goalX = edge.toPt.x;
              goalZ = edge.toPt.z;
              climbing = true;
              climbGoalY = entry.node.top;
            }
          } else {
            goalX = entry.node.pts[0].x;
            goalZ = entry.node.pts[0].z;
            climbing = true;
            climbGoalY = entry.node.top;
          }
        }
      } else if (curY <= 0.08) {
        const fallbackGround = nearestGroundCell(graph, target.x, target.z);
        if (fallbackGround) {
          goalX = fallbackGround.x;
          goalZ = fallbackGround.z;
          useGroundNav = true;
        }
      }
    } else {
      if (curY > 0.08 && targetY <= 0.08) {
        if (m.climbTargetId !== -1 || !Array.isArray(m.climbChain) || m.climbChain.length === 0) {
          const startNode = findNodeForActor(graph, actor.x, curY, actor.z, { exactOnly: true });
          m.climbTargetId = -1;
          m.climbChain = startNode ? findDescentPlan(graph, startNode, target) : null;
          m.climbStep = startNode && m.climbChain?.length > 1 ? 1 : 0;
        }
        climbing = true;
        const chain = m.climbChain;
        if (chain && chain.length > 0) {
          while (m.climbStep < chain.length) {
            const stepNode = chain[m.climbStep].node;
            const onStep = Math.abs(curY - stepNode.top) <= 0.30
              && blockContainsFootprint(actor.x, actor.z, CLIMB_BODY_RADIUS + 0.25, stepNode.b);
            if (onStep) m.climbStep++;
            else break;
          }
          if (m.climbStep < chain.length) {
            const entry = chain[m.climbStep];
            if (entry.edge) {
              const prevNode = chain[m.climbStep - 1]?.node;
              const dFrom = Math.hypot(entry.edge.fromPt.x - actor.x, entry.edge.fromPt.z - actor.z);
              const dTo = Math.hypot(entry.edge.toPt.x - actor.x, entry.edge.toPt.z - actor.z);
              if (prevNode && dFrom > 0.85 && dTo > 1.85 && Math.abs(curY - prevNode.top) <= 0.35) {
                goalX = entry.edge.fromPt.x;
                goalZ = entry.edge.fromPt.z;
                climbGoalY = prevNode.top;
              } else {
                goalX = entry.edge.toPt.x;
                goalZ = entry.edge.toPt.z;
                climbGoalY = entry.node.top;
              }
            } else {
              const exit = bestEntryForActor(entry.node, target);
              goalX = exit ? exit.ground.x : target.x;
              goalZ = exit ? exit.ground.z : target.z;
              climbGoalY = 0;
            }
          } else {
            const lastNode = chain[chain.length - 1].node;
            const exit = bestEntryForActor(lastNode, target);
            goalX = exit ? exit.ground.x : target.x;
            goalZ = exit ? exit.ground.z : target.z;
            climbGoalY = 0;
          }
        } else {
          climbGoalY = 0;
        }
      } else {
        m.climbTargetId = null;
        m.climbChain = null;
        m.climbStep = 0;
      }
    }

    if (useGroundNav && navigation && typeof navigation.route === 'function') {
      const directGoal = navigation.clear(actor.x, actor.z, goalX, goalZ, MELEE_RADIUS);
      if (directGoal) {
        actor.path = [{ x: goalX, z: goalZ }];
      } else {
        const goalMoved = m.lastGoalX == null || sq(goalX - m.lastGoalX) + sq(goalZ - m.lastGoalZ) > 0.9 * 0.9;
        if (!Array.isArray(actor.path) || actor.path.length === 0 || m.repath <= 0 || (actor.stuck ?? 0) > 0.45 || goalMoved) {
          actor.path = navigation.route(actor.x, actor.z, { x: goalX, z: goalZ });
          m.repath = 0.35;
          m.lastGoalX = goalX;
          m.lastGoalZ = goalZ;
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
      }
      const wp = actor.path[0];
      const gx = wp ? wp.x : goalX;
      const gz = wp ? wp.z : goalZ;
      const dist = Math.hypot(gx - actor.x, gz - actor.z);
      if (dist > 0.05) {
        mx = (gx - actor.x) / dist;
        mz = (gz - actor.z) / dist;
      }
    } else {
      const dist = Math.hypot(goalX - actor.x, goalZ - actor.z);
      if (dist > 0.05) {
        mx = (goalX - actor.x) / dist;
        mz = (goalZ - actor.z) / dist;
      }
    }
  } else {
    m.climbTargetId = null;
    m.climbChain = null;
    m.climbStep = 0;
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
  }

  const walkLen = Math.hypot(mx, mz);
  if (climbing && (actor.stuck ?? 0) > 0.20 && walkLen > 0.05) {
    m.stuckTime = (m.stuckTime ?? 0) + dt;
    const side = Math.floor(m.stuckTime / 0.9) % 2 === 0 ? 1 : -1;
    const tx = -mz * side;
    const tz = mx * side;
    mx = mx * 0.25 + tx * 0.97;
    mz = mz * 0.25 + tz * 0.97;
  } else if (!climbing || (actor.stuck ?? 0) <= 0.05) {
    m.stuckTime = 0;
  }
  if (walkLen > 0.03 && Array.isArray(actors) && !climbing) {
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
  const climbScale = climbing && climbGoalY > curY + 0.05 ? 0.85 : 1;
  const speed = m.speed * (actor.speedScale ?? 1) * (m.phase === 'recover' ? 0.55 : 1) * climbScale;
  actor.vx = (actor.vx ?? 0) + ((len > 0 ? (mx / Math.max(1, len)) * speed : 0) - (actor.vx ?? 0)) * ease;
  actor.vz = (actor.vz ?? 0) + ((len > 0 ? (mz / Math.max(1, len)) * speed : 0) - (actor.vz ?? 0)) * ease;

  const stepX = actor.vx * dt;
  const stepZ = actor.vz * dt;
  let moved = 0;
  if (Math.abs(stepX) + Math.abs(stepZ) > 0.0003) {
    const startX = actor.x;
    const startZ = actor.z;
    if (climbing) {
      const checkY = Math.max(curY, climbGoalY);
      const canMoveTo = (nx, nz) => {
        if (!map?.blocked) return true;
        if (!map.blocked(nx, nz, CLIMB_BODY_RADIUS, checkY + 0.02, checkY + 1.72)) return true;
        const sup = supportHeightAt(map, nx, nz, curY, CLIMB_MAX_STEP);
        return sup !== null;
      };
      if (canMoveTo(actor.x + stepX, actor.z + stepZ)) {
        actor.x += stepX;
        actor.z += stepZ;
      } else {
        if (canMoveTo(actor.x + stepX, actor.z)) actor.x += stepX;
        else actor.vx = 0;
        if (canMoveTo(actor.x, actor.z + stepZ)) actor.z += stepZ;
        else actor.vz = 0;
      }
    } else if (!map?.blocked || !map.blocked(actor.x + stepX, actor.z + stepZ, MELEE_RADIUS)) {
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

  if (elevatedMode || curY > 0) {
    const localSupport = supportHeightAt(map, actor.x, actor.z, curY, climbing ? CLIMB_MAX_STEP : 0.45);
    const desiredY = climbing && climbGoalY > 0.05
      ? Math.max(localSupport ?? 0, climbGoalY)
      : (localSupport ?? 0);
    if (desiredY > curY + 0.005) {
      actor.y = Math.min(desiredY, curY + CLIMB_VERT_SPEED * dt);
      actor.vy = 0;
    } else if (curY > desiredY + 0.005) {
      actor.vy = (actor.vy ?? 0) - GRAVITY * dt;
      actor.y = Math.max(desiredY, curY + actor.vy * dt);
      if (actor.y <= desiredY + 0.005) {
        actor.y = desiredY;
        actor.vy = 0;
      }
    } else {
      actor.y = desiredY;
      actor.vy = 0;
    }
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
