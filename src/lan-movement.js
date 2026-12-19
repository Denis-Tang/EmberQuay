// Movement rules shared by the LAN server (server/match.mjs) and client-side prediction.
// Both sides must run exactly this code with the same SUBSTEP so a replay of the same
// inputs from the same authoritative state lands on the same position.
import {stepPlayer, JUMP_SPEED} from './player-collision.js';
import {scopeLocked, sniperEdges, stepSniperScope} from './sniper-scope.js';

// Version 4 keeps v3 substep shot timing and adds pistol taps and a fourth snapshot magazine.
export const LAN_INPUT_PROTOCOL = 4;
export const BUTTONS = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'fire', 'aim', 'reload'];
const optionalButtons = ['heavy', 'active', 'aimTap', 'fireTap', 'autoRezoom'];
export function validInputButtons(input) {
  return BUTTONS.every(k => typeof input[k] === 'boolean') &&
    optionalButtons.every(k => input[k] === undefined || typeof input[k] === 'boolean');
}
export const JUMP = 1, FIRE = 2, RELOAD = 4, HEAVY = 8, SCOPE = 16;
// Fixed simulation substep. The server advances in slices of at most this length.
export const SUBSTEP = 1/60;
export const PITCH_LIMIT = 86 * Math.PI / 180;
export const EPS = 1e-8;
export const LAN_WEAPONS = {
  rifle: {capacity: 30, spare: 120, reload: 1.2, draw: .34, cadence: 60/680},
  sniper: {capacity: 5, spare: 20, reload: 2, draw: .56, cadence: .94},
  knife: {capacity: 0, spare: 0, reload: 0, draw: .42, cadence: .42, heavyCadence: .72},
  pistol: {capacity: 12, spare: 48, reload: 1.1, draw: .26, cadence: .18, damage: 32, headDamage: 96},
};
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function yawAngle(yaw) {
  const tau = 2*Math.PI, angle = yaw % tau;
  return angle > Math.PI ? angle-tau : angle < -Math.PI ? angle+tau : angle;
}

/** Rising edges of `next` relative to the previously applied control `prev`. */
export function inputEdges(prev, next) {
  let edges = 0;
  if (next.jump && !prev?.jump) edges |= JUMP;
  if (next.weapon === 'sniper') {
    const {aimTap, fireTap} = sniperEdges(prev, next);
    if (aimTap) edges |= SCOPE;
    if (fireTap) edges |= FIRE;
  } else if (next.weapon === 'pistol') {
    // Only an explicit click fires; held state can outlive an input timeout or respawn.
    if (next.fireTap === true) edges |= FIRE;
  } else if (next.fire && !prev?.fire) edges |= FIRE;
  if (next.heavy && !prev?.heavy) edges |= HEAVY;
  if (next.reload && !prev?.reload) edges |= RELOAD;
  return edges;
}

export function beginReload(p) {
  const w = LAN_WEAPONS[p.weapon], mag = p.loadout[p.weapon];
  if (!p.equipFor && !p.reloadFor && mag && mag.ammo < w.capacity && mag.reserve > 0) {
    p.reloadFor = w.reload;
    p.burst = 0;
  }
}

/** Horizontal steering, aim/sprint flags, jump impulse and the collision step. */
export function moveActor(world, p, dt, c, edges, yawDelta = 0) {
  let ahead = Number(c?.forward ?? false) - Number(c?.back ?? false);
  let across = Number(c?.right ?? false) - Number(c?.left ?? false);
  const n = Math.hypot(ahead, across);
  if (n > 1) { ahead /= n; across /= n; }
  const crouch = c?.crouch ?? false, low = crouch || p.crouch > 0;
  if (p.weapon !== 'sniper') {
    p.aim = Boolean(c?.aim && (p.weapon === 'rifle' || p.weapon === 'pistol') && !p.equipFor && !p.reloadFor);
  }
  const wasSprinting = p.sprint;
  p.sprint = Boolean(c?.sprint && ahead > 0 && !low && !p.aim && !p.reloadFor && !c.fire && !c.heavy && !(edges & (FIRE | HEAVY)));
  const speed = (low ? (p.aim ? 1.76 : 2.32) : p.sprint ? 7.05 : p.aim ? 3.0 : 5.35) * (p.weapon === 'knife' ? 1.12 : 1);
  const s = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const response = n ? (p.grounded ? (crouch ? 22 : 17) : 4.4) : 22;
  const blend = 1 - Math.exp(-response*dt);
  if (wasSprinting && p.sprint && p.grounded && !(edges & JUMP) && !across && Math.abs(yawDelta) > Math.PI*dt) {
    const back = p.vx*s + p.vz*cos;
    if (back > 0 && back + (-speed-back)*blend > 0) {
      const side = (p.vx*cos - p.vz*s)*Math.max(0, 1-back/speed);
      p.vx = side*cos; p.vz = -side*s;
    }
  }
  p.vx += ((across*cos - ahead*s)*speed - p.vx)*blend;
  p.vz += ((-across*s - ahead*cos)*speed - p.vz)*blend;
  if ((edges & JUMP) && p.grounded) { p.vy = JUMP_SPEED; p.grounded = false; }
  stepPlayer(world, p, dt, crouch);
}

/**
 * Everything one living actor does in a tick before attacks resolve: equip timer, look,
 * weapon switch, reload timer and reload edge, then movement. `p.loadout[weapon]` holds
 * {ammo, reserve}; a missing entry simply cannot reload.
 */
export function stepMovement(world, p, dt, c, edges) {
  const oldYaw = p.yaw;
  const aimTap = Boolean(edges & SCOPE);
  const lockedAtPress = aimTap && scopeLocked(p.equipFor, p.reloadFor, p.loadout.sniper?.cooldown);
  p.equipFor = p.equipFor > dt+EPS ? p.equipFor-dt : 0;
  if (c) {
    p.yaw = yawAngle(c.yaw);
    p.pitch = clamp(c.pitch, -PITCH_LIMIT, PITCH_LIMIT);
    if (p.weapon !== c.weapon) {
      p.weapon = c.weapon;
      if (p.weapon === 'rifle' || p.weapon === 'sniper') p.primary = p.weapon;
      p.equipFor = LAN_WEAPONS[p.weapon].draw;
      p.reloadFor = p.slashFor = 0;
      p.slash = null;
      p.burst = 0;
      p.rezoom = false;
    }
  }
  const w = LAN_WEAPONS[p.weapon], mag = p.loadout[p.weapon];
  if (p.reloadFor > 0) {
    p.reloadFor = p.reloadFor > dt+EPS ? p.reloadFor-dt : 0;
    if (!p.reloadFor && mag) {
      const amount = Math.min(w.capacity-mag.ammo, mag.reserve);
      mag.ammo += amount; mag.reserve -= amount;
    }
  }
  if (edges & RELOAD) beginReload(p);
  let scope;
  if (p.weapon === 'sniper') {
    // stepLanWeapon decrements the magazine timer after movement. Use the same readiness here.
    scope = stepSniperScope(p, {alive: p.alive, equipFor: p.equipFor, reloadFor: p.reloadFor,
      cooldown: mag?.cooldown > dt+EPS ? mag.cooldown-dt : 0, ammo: mag?.ammo, reserve: mag?.reserve,
      aimTap, lockedAtPress, fireTap: Boolean(edges & FIRE), autoRezoom: c?.autoRezoom});
    p.aim = scope.aiming;
    p.rezoom = scope.rezoom;
  }
  moveActor(world, p, dt, c, edges, yawAngle(p.yaw-oldYaw));
  return scope;
}
