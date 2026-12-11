import {eyeHeight} from './player-collision.js';

export const HIT_EPSILON = 1e-8;

function sphereDistance(x, y, z, d, r) {
  const outside = x*x + y*y + z*z - r*r;
  if (outside <= 0) return 0;
  const projected = x*d.x + y*d.y + z*d.z;
  const disc = projected*projected - outside;
  return projected < 0 && disc >= 0 ? -projected - Math.sqrt(disc) : Infinity;
}

function capsuleDistance(x, y, z, d, low, high, r) {
  const radial = x*x + z*z - r*r, offset = y - Math.max(low, Math.min(high, y));
  if (radial + offset*offset <= 0) return 0;
  const a = d.x*d.x + d.z*d.z, b = x*d.x + z*d.z, disc = b*b - a*radial;
  if (a > HIT_EPSILON && disc >= 0) {
    const t = (-b - Math.sqrt(disc)) / a, height = y + t*d.y;
    if (t >= 0 && height >= low && height <= high) return t;
  }
  return Math.min(sphereDistance(x, y-low, z, d, r), sphereDistance(x, y-high, z, d, r));
}

// Shared by LAN damage and local aim highlighting. Use a normalized ray and the
// existing roster/snapshot; each hitbox is scalar math, not a scene object.
export function traceLanHitboxes(peers, selfId, o, d, max) {
  let distance = max, victim = null, head = false;
  for (const other of peers) {
    if (other.id === selfId || !other.connected || !other.alive || other.staged) continue;
    const x = o.x-other.x, y = o.y-other.y, z = o.z-other.z, c = other.crouch;
    const skull = sphereDistance(x, y-eyeHeight(c)+.006, z, d, .139);
    const torso = capsuleDistance(x, y, z, d, .76-.28*c, 1.31-.55*c, .232);
    const lower = capsuleDistance(x, y, z, d, .18, .79-.29*c, .196);
    const hit = Math.min(skull, torso, lower);
    if (hit < distance - HIT_EPSILON) { distance = hit; victim = other; head = skull === hit; }
  }
  return victim ? {distance, victim, head} : null;
}
