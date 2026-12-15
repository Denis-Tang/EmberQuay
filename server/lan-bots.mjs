import {eyeHeight, playerFits} from '../src/player-collision.js';
import {DEFAULT_BOT_DIFFICULTY, VIEW_RANGE, advanceBotAim, advanceBotBurst, botFirstShot, botInitialThink,
  botReaction, botReadyToFire, botShotAligned, botShotError, botStyle, botThink,
  normalizeBotDifficulty} from '../src/bot-gunner.js';

export const BOT_NAMES = ['岬鸦', '铁锚', '渡鸫', '砂雀', '白砾', '烟舟', '盐雁', '山鹞', '潮隼', '礁鸥'];

const TAU = 2*Math.PI;
const offset = (a, b) => Math.atan2(Math.sin(b-a), Math.cos(b-a));
const distanceSq = (a, b) => (a.x-b.x)**2 + (a.z-b.z)**2;
const present = p => p?.connected && p.alive && !p.staged;
export const chest = p => p.y+(1.31-p.crouch*.55);
const head = p => p.y+(eyeHeight(p.crouch)-.006);

export function canSee(world, x, y, z, tx, ty, tz) {
  const dx = tx-x, dy = ty-y, dz = tz-z, len = Math.hypot(dx, dy, dz);
  if (len <= .01) return true;
  const o = {x, y, z}, d = {x: dx/len, y: dy/len, z: dz/len};
  const distance = world.raycast ? world.raycast(o, d, len) : world.impact(o, d, len)?.distance ?? len;
  return distance >= len-.008;
}

export function createLanBots(world, spawns, random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const activeDifficulty = normalizeBotDifficulty(difficulty);
  function reset(p, now) {
    p.brain = {style: p.brain?.style ?? botStyle(random, activeDifficulty),
      nextThink: now+botInitialThink(random, activeDifficulty), lastThink: now, lastX: p.x, lastZ: p.z,
      focus: null, goal: null, memory: null, stuckFor: 0,
      side: random() < .5 ? -1 : 1, nextStrafe: now+1+random(),
      mx: 0, mz: 0, shotIn: botFirstShot(random, activeDifficulty), burst: 0, aim: 0, aimHead: false,
      intent: {weapon: 'rifle', yaw: p.yaw, pitch: 0, forward: 0, right: 0, aim: false}};
  }

  function patrolGoal(p) {
    let best, score = -Infinity;
    for (let i = 0; i < Math.min(6, spawns.length); i++) {
      const s = spawns[Math.floor(random()*spawns.length)], d = distanceSq(p, s);
      if (d < 4) continue;
      const value = -Math.abs(Math.sqrt(d)-15)+random()*6;
      if (value > score) { best = s; score = value; }
    }
    if (best) return best;
    const angle = random()*TAU;
    return {x: p.x+Math.cos(angle)*9, z: p.z+Math.sin(angle)*9};
  }

  // Cheap local steering at the perception rate, not a path search per frame.
  // Try to preserve the goal heading but take clear lateral routes at corners.
  function steer(p, b, x, z) {
    const length = Math.hypot(x, z);
    if (length < .04) { b.mx = b.mz = 0; return; }
    const angle = Math.atan2(z, x), speed = Math.min(1, length);
    let score = -Infinity, mx = 0, mz = 0;
    for (let i = 0; i < 8; i++) {
      const a = angle+Math.ceil(i/2)*(i % 2 ? b.side : -b.side)*Math.PI/4;
      const dx = Math.cos(a), dz = Math.sin(a);
      if (!playerFits(world, p.x+dx*.42, p.y, p.z+dz*.42, p.crouch)) continue;
      const far = playerFits(world, p.x+dx*1.35, p.y, p.z+dz*1.35, p.crouch);
      if (!i && far) { mx = dx; mz = dz; break; }
      const value = (far ? .9 : 0) + (dx*x+dz*z)/length + .24*(dx*b.mx+dz*b.mz);
      if (value > score) { score = value; mx = dx; mz = dz; }
    }
    b.mx = mx*speed;
    b.mz = mz*speed;
  }

  function sense(p, b, roster, now) {
    let target = null, best = Infinity, aimHead = false;
    for (const other of roster.values()) {
      if (other === p || !present(other)) continue;
      const d = distanceSq(p, other);
      if (d > VIEW_RANGE**2 || (d > 8**2 && other !== b.focus &&
          Math.abs(offset(p.yaw, Math.atan2(p.x-other.x, p.z-other.z))) > 1.63)) continue;
      const score = d*(other === b.focus ? .73 : 1) - (other.kind === 'human' ? 5 : 0);
      if (score >= best) continue;
      const blockedBody = !canSee(world, p.x, p.y+1.55, p.z, other.x, chest(other), other.z);
      if (blockedBody && !canSee(world, p.x, p.y+1.55, p.z, other.x, head(other), other.z)) continue;
      target = other;
      best = score;
      aimHead = blockedBody;
    }
    if (target && target !== b.focus) {
      b.shotIn = Math.max(b.shotIn, botReaction(random, activeDifficulty));
      b.burst = 0;
    }
    b.focus = target;
    b.aimHead = aimHead;
    if (now >= b.nextStrafe) { b.side *= -1; b.nextStrafe = now+.8+random(); }
    const moved = (p.x-b.lastX)**2 + (p.z-b.lastZ)**2;
    b.stuckFor = moved < .18**2 ? b.stuckFor+now-b.lastThink : 0;
    b.lastX = p.x; b.lastZ = p.z; b.lastThink = now;
    if (target) {
      b.memory = {x: target.x, z: target.z, until: now+1.6};
      b.goal = null;
      const dx = target.x-p.x, dz = target.z-p.z, d = Math.hypot(dx, dz) || 1;
      const advance = Math.max(-.65, Math.min(.95, (d-8)*.19));
      const strafe = (b.stuckFor > .45 ? .86 : .56)*b.side;
      steer(p, b, (dx*advance-dz*strafe)/d, (dz*advance+dx*strafe)/d);
    } else {
      if (b.memory && (now >= b.memory.until || distanceSq(p, b.memory) < 1 || b.stuckFor > .65)) b.memory = null;
      if (!b.goal || distanceSq(p, b.goal) < 1 || b.stuckFor > .65) {
        b.goal = patrolGoal(p);
        b.stuckFor = 0;
      }
      const goal = b.memory ?? b.goal;
      steer(p, b, goal.x-p.x, goal.z-p.z);
    }
    b.nextThink = now+botThink(random, activeDifficulty);
  }

  function control(p, roster, now, dt) {
    const b = p.brain;
    b.shotIn -= dt;
    if (now >= b.nextThink || (b.focus && (!present(b.focus) || roster.get(b.focus.id) !== b.focus))) sense(p, b, roster, now);
    const target = b.focus, c = b.intent;
    let yaw = p.yaw, pitch = 0;
    if (target) {
      const dx = target.x-p.x, dz = target.z-p.z, d = Math.hypot(dx, dz);
      yaw = Math.atan2(-dx, -dz);
      pitch = Math.atan2((b.aimHead ? head(target) : chest(target))-p.y-eyeHeight(p.crouch), d);
    } else if (b.mx || b.mz) yaw = Math.atan2(-b.mx, -b.mz);
    c.yaw = p.yaw+offset(p.yaw, yaw)*(1-Math.exp(-dt*(target ? 14 : 10)));
    c.yaw = Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw));
    c.pitch = p.pitch+(pitch-p.pitch)*(1-Math.exp(-15*dt));
    b.aim = advanceBotAim(b.aim, target, dt);
    c.aim = Boolean(target);
    const s = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    c.forward = -b.mx*s-b.mz*cos;
    c.right = b.mx*cos-b.mz*s;
    return c;
  }

  function shoot(p, now, traceShot) {
    const b = p.brain, target = b.focus;
    if (!present(target) || !botReadyToFire(b, p.shieldUntil-now)) return;
    const dx = target.x-p.x, dz = target.z-p.z;
    const horizontal = Math.hypot(dx, dz);
    if (!botShotAligned(horizontal, offset(p.yaw, Math.atan2(-dx, -dz)))) return;
    const ty = b.aimHead ? head(target) : chest(target);
    if (!canSee(world, p.x, p.y+1.53, p.z, target.x, ty, target.z)) {
      b.nextThink = now;
      b.shotIn = .12;
      return;
    }
    const o = {x: p.x, y: p.y+1.42, z: p.z};
    const lift = b.aimHead ? 0 : head(target)-chest(target);
    const {lateral, vertical} = botShotError(horizontal, b.style.accuracy, horizontal || 1, lift, random, activeDifficulty);
    const x = dx+dz*lateral, y = ty+vertical-o.y, z = dz-dx*lateral;
    const length = Math.hypot(x, y, z) || 1;
    traceShot(p, {o, d: {x: x/length, y: y/length, z: z/length}});
    advanceBotBurst(b, random, activeDifficulty);
  }

  return {reset, control, shoot};
}
