import { computeAdaptiveFov } from './adaptive-viewport.js';

// Vertical field of view of the world camera, in degrees. Only aiming changes it at >=16:9;
// narrower/portrait viewports expand smoothly via computeAdaptiveFov.
export function gameplayFov(weapon, aiming, aspect) {
  const base = 65 - aiming * (weapon === 'sniper' ? 47 : 17);
  return computeAdaptiveFov(base, aspect);
}

export const SCOPE_VISIBLE_AT = .68;

// Both buttons are edge-triggered. A tap can begin and end between held-state samples.
export function sniperEdges(prev, next) {
  return {
    aimTap: next.aimTap ?? (next.aim && !prev?.aim),
    fireTap: next.fireTap ?? (next.fire && !prev?.fire),
  };
}

// Right clicks belong to the start of the step, even when a timer expires during it.
export function scopeLocked(equipFor, reloadFor, cooldown) {
  return equipFor > 0 || reloadFor > 0 || cooldown > 0;
}

// aiming is the pose used for movement and this shot. aim and rezoom survive the step.
export function stepSniperScope({aim, rezoom}, {
  alive = true, equipFor, reloadFor, cooldown, ammo, reserve, aimTap, fireTap, lockedAtPress, autoRezoom = true,
}) {
  const blocked = !alive || equipFor > 0 || reloadFor > 0;
  const pending = Boolean(!blocked && rezoom && autoRezoom && !aimTap);
  if (blocked || cooldown > 0) {
    return {aiming: false, aim: false, rezoom: pending, fire: false, empty: false};
  }
  const aiming = aimTap ? !lockedAtPress && !aim : Boolean(aim || pending);
  const fire = Boolean(fireTap && ammo > 0);
  const empty = Boolean(fireTap && !ammo);
  return {aiming, fire, empty, aim: aiming && !fire && !(empty && reserve > 0),
    rezoom: fire && aiming && autoRezoom};
}

export function shouldTriggerScopeFire(visible, previousShot, shot) {
  return visible && shot > previousShot;
}
