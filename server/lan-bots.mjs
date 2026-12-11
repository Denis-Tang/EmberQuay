import {eyeHeight, playerFits} from '../src/player-collision.js';

export const BOT_NAMES = ['岬鸦', '铁锚', '渡鸫', '砂雀', '白砾', '烟舟'];

const VIEW_RANGE = 37, TAU = 2*Math.PI;
const offset = (a, b) => Math.atan2(Math.sin(b-a), Math.cos(b-a));
const chest = p => p.y+1.26-.55*p.crouch;
const distanceSq = (a, b) => (a.x-b.x)**2 + (a.z-b.z)**2;
const present = (p, roster) => p?.connected && p.alive && roster.get(p.id) === p;

// Produces private held-state intents. Match owns movement, weapon cadence,
// wall/actor traces, damage, scores and respawns for bots and humans alike.
export function createLanBots(world, spawns, random) {
  function reset(p, now) {
    p.brain = {nextThink: now+random()*.14, lastThink: now, lastX: p.x, lastZ: p.z,
      focus: null, goal: null, memory: null, stuckFor: 0,
      side: random() < .5 ? -1 : 1, nextStrafe: now+1+random(),
      mx: 0, mz: 0, nextBurst: now, burstEnds: now, lateral: 0, vertical: 0,
      intent: {weapon: 'rifle', yaw: p.yaw, pitch: 0, forward: 0, right: 0, aim: false, fire: false}};
  }

  function visible(origin, target) {
    const x = target.x-origin.x, y = chest(target)-origin.y, z = target.z-origin.z;
    const len = Math.hypot(x, y, z);
    if (len <= 1e-6) return true;
    const d = {x: x/len, y: y/len, z: z/len};
    return world.raycast ? world.raycast(origin, d, len) >= len : !world.impact(origin, d, len);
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
    const origin = {x: p.x, y: p.y+eyeHeight(p.crouch), z: p.z};
    let target = null, best = Infinity;
    for (const other of roster.values()) {
      if (other === p || !other.alive || !other.connected) continue;
      const d = distanceSq(p, other);
      if (d > VIEW_RANGE**2 || (d > 10**2 && other !== b.focus &&
          Math.abs(offset(p.yaw, Math.atan2(p.x-other.x, p.z-other.z))) > 1.8)) continue;
      const score = d*(other === b.focus ? .75 : 1);
      if (score >= best || !visible(origin, other)) continue;
      target = other;
      best = score;
    }
    if (target !== b.focus) {
      b.focus = target;
      b.burstEnds = now;
      b.nextBurst = now+.24+random()*.28;
    }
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
    b.nextThink = now+.14+random()*.10;
  }

  function control(p, roster, now, dt) {
    const b = p.brain;
    if (now >= b.nextThink || (b.focus && !present(b.focus, roster))) sense(p, b, roster, now);
    const target = b.focus, c = b.intent;
    let yaw = p.yaw, pitch = 0;
    if (target) {
      const dx = target.x-p.x, dz = target.z-p.z, d = Math.hypot(dx, dz);
      if (now >= b.nextBurst && !p.reloadFor) {
        // Aim mostly for the torso. Randomness sets the burst, not damage or a forced hit.
        const spread = .25+d*.013;
        b.lateral = (random()-random())*spread;
        b.vertical = (random()-random())*spread;
        b.burstEnds = now+.17+random()*.16;
        b.nextBurst = b.burstEnds+.4+random()*.5;
      }
      yaw = Math.atan2(-dx, -dz)+Math.atan2(b.lateral, d);
      pitch = Math.atan2(chest(target)+b.vertical-p.y-eyeHeight(p.crouch), d);
    } else if (b.mx || b.mz) yaw = Math.atan2(-b.mx, -b.mz);
    c.yaw = p.yaw+offset(p.yaw, yaw)*(1-Math.exp(-(target ? 15 : 9)*dt));
    c.yaw = Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw));
    c.pitch = p.pitch+(pitch-p.pitch)*(1-Math.exp(-15*dt));
    c.aim = Boolean(target);
    c.fire = Boolean(target && now < b.burstEnds && Math.abs(offset(c.yaw, yaw)) < .035 && Math.abs(c.pitch-pitch) < .035);
    const s = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    c.forward = -b.mx*s-b.mz*cos;
    c.right = b.mx*cos-b.mz*s;
    return c;
  }

  return {reset, control};
}
