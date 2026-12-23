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

const EPS = 1e-8;
// Pure prediction of this frame's post-substep LAN aim state so LAN simulation and
// video-stream previews scale mouse deltas against the exact FOV about to be drawn.
export function predictLanAim({
  canAct, staged, alive, weapon, lanWeapon, aimMouse, aim, rezoom,
  equipFor, reloadFor, ammo, reserve, sniperCooldown,
  fireTap, aimTap, heavyTap, lanReload, autoRezoom = true,
  stepTime, rawDt, substep, weapons, hasArms, canPendIdle = false,
  inputDue,
}) {
  if (!canAct || staged || !alive) return false;
  let w = weapon;
  let curAim = Boolean(aim);
  let curRezoom = Boolean(rezoom);
  let curEquip = equipFor ?? 0;
  let curReload = reloadFor ?? 0;
  let curAmmo = ammo ?? 0;
  let curReserve = reserve ?? 0;
  let curCool = sniperCooldown ?? -1;
  if (hasArms && weapons && typeof inputDue === 'function') {
    let acc = Math.min((stepTime ?? 0) + (rawDt ?? 0), 6 * substep);
    let fTap = Boolean(fireTap), aTap = Boolean(aimTap), hTap = Boolean(heavyTap), rTap = Boolean(lanReload);
    let first = true;
    while (true) {
      if (first && canPendIdle && acc > substep / 2) break;
      first = false;
      if (!inputDue(acc, fTap || aTap || hTap || rTap || w !== lanWeapon)) break;
      acc -= substep;
      const curAimTap = w === 'sniper' && aTap;
      const curFireTap = w === 'sniper' && fTap;
      const curReloadEdge = rTap;
      fTap = aTap = hTap = rTap = false;
      const lockedAtPress = curAimTap && scopeLocked(curEquip, curReload, curCool);
      curEquip = curEquip > substep + EPS ? curEquip - substep : 0;
      if (w !== lanWeapon) {
        w = lanWeapon;
        curEquip = weapons[w]?.draw ?? 0;
        curReload = 0;
        curRezoom = false;
        curAim = false;
        continue;
      }
      const spec = weapons[w];
      if (curReload > 0) {
        curReload = curReload > substep + EPS ? curReload - substep : 0;
        if (!curReload && spec) {
          const n = Math.min(spec.capacity - curAmmo, curReserve);
          curAmmo += n;
          curReserve -= n;
        }
      }
      if (curReloadEdge && !curEquip && !curReload && spec && curAmmo < spec.capacity && curReserve > 0) {
        curReload = spec.reload;
      }
      if (w === 'sniper') {
        const readyCool = curCool > substep + EPS ? curCool - substep : 0;
        const scope = stepSniperScope({ aim: curAim, rezoom: curRezoom }, {
          alive, equipFor: curEquip, reloadFor: curReload,
          cooldown: readyCool, ammo: curAmmo, reserve: curReserve,
          aimTap: curAimTap, lockedAtPress, fireTap: curFireTap, autoRezoom,
        });
        curAim = scope.aim;
        curRezoom = scope.rezoom;
        const left = curCool - substep;
        curCool = left > -substep + EPS ? left : -1;
        if (scope.fire && !curEquip && !curReload && curCool <= EPS && curAmmo > 0) {
          curAmmo--;
          curCool = spec.cadence;
        } else if (scope.empty && !curEquip && !curReload && curCool <= EPS && curAmmo <= 0 && curReserve > 0) {
          curReload = spec.reload;
        }
      } else {
        curAim = (w === 'rifle' || w === 'pistol') && Boolean(aimMouse) && !curEquip && !curReload;
      }
    }
  }
  if (w !== lanWeapon) return false;
  if (w === 'sniper') return Boolean(curAim);
  return (w === 'rifle' || w === 'pistol') && Boolean(aimMouse) && !curEquip && !curReload;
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
