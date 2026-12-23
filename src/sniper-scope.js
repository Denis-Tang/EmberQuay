export const DEFAULT_FOV = 65;
export const CS_RADIANS_PER_COUNT = Math.PI / 180 * 0.022;

// Vertical field of view of the world camera, in degrees. Only aiming changes it.
export function gameplayFov(weapon, aiming, baseFov = DEFAULT_FOV) {
  const base = Number.isFinite(baseFov) ? baseFov : DEFAULT_FOV;
  const target = weapon === 'sniper' ? 18 : 48;
  return base - aiming * (base - target);
}

// Radians per mouse count, keeping screen-centre speed matched to the displayed FOV.
export function lookScale({
  sensitivity = 1.5,
  adsSensitivity = 1,
  aiming = 0,
  fov,
  baseFov = DEFAULT_FOV,
  zoomWeapon = 'rifle',
} = {}) {
  const base = Number.isFinite(baseFov) ? baseFov : DEFAULT_FOV;
  const shown = Number.isFinite(fov) ? fov : gameplayFov(zoomWeapon, aiming, base);
  const ads = Number.isFinite(adsSensitivity) ? adsSensitivity : 1;
  const adsMultiplier = 1 + (ads - 1) * aiming;
  return CS_RADIANS_PER_COUNT * sensitivity * adsMultiplier
    * Math.tan(shown * Math.PI / 360) / Math.tan(base * Math.PI / 360);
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
