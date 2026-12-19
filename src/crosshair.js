import {HIT_EPSILON} from './lan-hitboxes.js';

export const CROSSHAIR_HIT_SECONDS = .12;
const SHOT_RANGE = 98;

export function crosshairMode(weapon, aiming, scoped, blocked) {
  if (blocked || scoped || (aiming && (weapon === 'rifle' || weapon === 'pistol'))) return 'hidden';
  if (weapon === 'sniper' && aiming) return 'sniper-transition';
  return weapon === 'knife' ? 'neutral' : 'hip';
}

export function crosshairTone(mode, onTarget, elapsed, confirmedUntil) {
  if (mode !== 'hip') return 'neutral';
  if (elapsed < confirmedUntil) return 'confirmed';
  return onTarget ? 'target' : 'neutral';
}

export function hasVisibleEnemy(map, origin, direction, trace) {
  const hit = trace(origin, direction, SHOT_RANGE);
  // Reuse collision, not the render meshes. Skip the world query on an actor miss.
  return Boolean(hit && !Number.isFinite(map.raycast(origin, direction, hit.distance + HIT_EPSILON)));
}
