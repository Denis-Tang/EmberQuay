// Player hull: a vertical cylinder around the feet, against the map's authored boxes.
export const JUMP_SPEED = 5.51;
export const BODY_RADIUS = .31;
export const bodyHeight = (crouch = 0) => 1.76 - crouch * .60;
export const eyeHeight = (crouch = 0) => 1.626 - crouch * .60;

const EPS = 1e-7, GRAVITY = 17.1, MAX_STEP = 1/120;
const radiusSq = BODY_RADIUS * BODY_RADIUS;

export function overlapsFootprint(x, z, box) {
  const dx = Math.max(box.minX - x, x - box.maxX, 0);
  const dz = Math.max(box.minZ - z, z - box.maxZ, 0);
  return dx*dx + dz*dz < radiusSq - EPS;
}

function overlapsBody(x, y, z, height, b) {
  return y < b.top - EPS && y + height > b.bottom + EPS && overlapsFootprint(x, z, b);
}

export function playerFits({blocks, bounds}, x, y, z, crouch = 0) {
  if (y < -EPS || x < bounds.minX + BODY_RADIUS - EPS || x > bounds.maxX - BODY_RADIUS + EPS ||
      z < bounds.minZ + BODY_RADIUS - EPS || z > bounds.maxZ - BODY_RADIUS + EPS) return false;
  const height = bodyHeight(crouch);
  return !blocks.some(b => overlapsBody(x, y, z, height, b));
}

function entersFootprint(x, z, dx, dz, b) {
  const cx = x - Math.max(b.minX, Math.min(b.maxX, x));
  const cz = z - Math.max(b.minZ, Math.min(b.maxZ, z));
  const distSq = cx*cx + cz*cz;
  return distSq < radiusSq - EPS || (distSq <= radiusSq + EPS && cx*dx + cz*dz < 0);
}

function entersHeight(y, height, dy, b) {
  const above = y - b.top, below = b.bottom - y - height;
  return (above < -EPS || (above <= EPS && dy < 0)) && (below < -EPS || (below <= EPS && dy > 0));
}

function hasSupport({blocks}, {x, y, z}) {
  return y <= EPS || blocks.some(b => Math.abs(y - b.top) <= EPS && overlapsFootprint(x, z, b));
}

function sweep({blocks, bounds}, {x, y, z}, height, dx, dy, dz, hit) {
  hit.t = 1 + EPS;
  const top = y + height, r = BODY_RADIUS, horizontal = dx*dx + dz*dz;
  function report(t, nx, ny, nz, planeY) {
    if (t <= 1 && t < hit.t) {
      hit.t = t; hit.nx = nx; hit.ny = ny; hit.nz = nz; hit.y = planeY;
    }
  }
  if (dy < 0) report(Math.max(0, -y/dy), 0, 1, 0, 0);
  if (dx > 0) report(Math.max(0, (bounds.maxX - r - x)/dx), -1, 0, 0);
  if (dx < 0) report(Math.max(0, (bounds.minX + r - x)/dx), 1, 0, 0);
  if (dz > 0) report(Math.max(0, (bounds.maxZ - r - z)/dz), 0, 0, -1);
  if (dz < 0) report(Math.max(0, (bounds.minZ + r - z)/dz), 0, 0, 1);
  const minX = Math.min(x, x+dx) - r, maxX = Math.max(x, x+dx) + r;
  const minZ = Math.min(z, z+dz) - r, maxZ = Math.max(z, z+dz) + r;
  const minY = Math.min(y, y+dy), maxY = Math.max(top, top+dy);
  for (const b of blocks) {
    if (minX >= b.maxX || maxX <= b.minX || minZ >= b.maxZ || maxZ <= b.minZ ||
        minY > b.top + EPS || maxY < b.bottom - EPS) continue;
    // The same footprint determines support, blocking and overhead clearance.
    if (dy < 0 && y >= b.top - EPS) {
      const t = Math.max(0, (b.top - y)/dy);
      if (t <= 1 && t < hit.t && entersFootprint(x + dx*t, z + dz*t, dx, dz, b)) report(t, 0, 1, 0, b.top);
    } else if (dy > 0 && top <= b.bottom + EPS) {
      const t = Math.max(0, (b.bottom - top)/dy);
      if (t <= 1 && t < hit.t && entersFootprint(x + dx*t, z + dz*t, dx, dz, b)) report(t, 0, -1, 0, b.bottom - height);
    }
    // Even a tiny projected remainder can point back into an adjacent face.
    if (!horizontal) continue;
    // Flat faces, then rounded corners of the box expanded by the hull radius.
    if (dx) {
      const sign = dx > 0 ? -1 : 1, edge = dx > 0 ? b.minX : b.maxX;
      const gap = x - (edge + sign*r);
      const t = Math.max(0, -gap/dx), tz = z + dz*t, ty = y + dy*t;
      if (gap*sign >= -EPS && tz >= b.minZ && tz <= b.maxZ && entersHeight(ty, height, dy, b)) {
        report(t, sign, 0, 0);
      }
    }
    if (dz) {
      const sign = dz > 0 ? -1 : 1, edge = dz > 0 ? b.minZ : b.maxZ;
      const gap = z - (edge + sign*r);
      const t = Math.max(0, -gap/dz), tx = x + dx*t, ty = y + dy*t;
      if (gap*sign >= -EPS && tx >= b.minX && tx <= b.maxX && entersHeight(ty, height, dy, b)) {
        report(t, 0, 0, sign);
      }
    }
    const tangentTolerance = Math.sqrt(horizontal) * 1e-10;
    for (let corner = 0; corner < 4; corner++) {
      const sx = corner & 1 ? 1 : -1, sz = corner & 2 ? 1 : -1;
      const ox = x - (sx < 0 ? b.minX : b.maxX), oz = z - (sz < 0 ? b.minZ : b.maxZ);
      const approach = ox*dx + oz*dz;
      const gapSq = ox*ox + oz*oz - radiusSq;
      const disc = approach*approach - horizontal*gapSq;
      // A vector already projected along this corner is tangent, not a second hit.
      if (approach >= -tangentTolerance || disc <= 0 || gapSq < -EPS) continue;
      const t = gapSq <= 0 ? 0 : gapSq/(-approach + Math.sqrt(disc));
      if (t > 1 || t >= hit.t) continue;
      const cx = ox + dx*t, cz = oz + dz*t, ty = y + dy*t;
      if (sx*cx >= 0 && sz*cz >= 0 && entersHeight(ty, height, dy, b)) {
        const len = Math.hypot(cx, cz);
        report(t, cx/len, 0, cz/len);
      }
    }
  }
}

// An invalid initial pose can come from a changed map or a previously clipped
// hull. Separate only to a collider's surface, never through a clear obstacle.
function separate(world, state, hit) {
  const {bounds, blocks} = world, r = BODY_RADIUS;
  state.x = Math.max(bounds.minX+r, Math.min(bounds.maxX-r, state.x));
  state.y = Math.max(0, state.y);
  state.z = Math.max(bounds.minZ+r, Math.min(bounds.maxZ-r, state.z));
  const {x, y, z, crouch} = state, height = bodyHeight(crouch);
  const inside = blocks.filter(b => overlapsBody(x, y, z, height, b));
  if (!inside.length) return true;
  if (crouch < 1 && playerFits(world, x, y, z, 1)) {
    const clearance = Math.min(...inside.map(b => b.bottom-y));
    state.crouch = Math.min(1, (bodyHeight()-clearance)/.60);
    return true;
  }
  const clearWorld = {bounds, blocks: blocks.filter(b => !inside.includes(b))};
  const xs = [], zs = [];
  let best = Infinity, exit;
  function offer(tx, ty, tz) {
    const dx = tx-x, dy = ty-y, dz = tz-z, distance = dx*dx + dy*dy + dz*dz;
    if (distance >= best || !playerFits(world, tx, ty, tz, crouch)) return;
    sweep(clearWorld, state, height, dx, dy, dz, hit);
    if (hit.t < 1-EPS) return;
    best = distance; exit = {tx, ty, tz};
  }
  for (const b of inside) {
    const cx = Math.max(b.minX, Math.min(b.maxX, x)), cz = Math.max(b.minZ, Math.min(b.maxZ, z));
    const dist = Math.hypot(x-cx, z-cz);
    if (dist > EPS) offer(cx + (x-cx)*r/dist, y, cz + (z-cz)*r/dist);
    for (const edge of [b.minX-r, b.maxX+r]) { offer(edge, y, z); xs.push(edge); }
    for (const edge of [b.minZ-r, b.maxZ+r]) { offer(x, y, edge); zs.push(edge); }
    offer(x, b.top, z);
    offer(x, b.bottom-height, z);
  }
  for (const tx of xs) for (const tz of zs) offer(tx, y, tz);
  if (!exit) return false;
  const {tx, ty, tz} = exit;
  const radial = (tx-x)**2 + (tz-z)**2, inward = state.vx*(tx-x) + state.vz*(tz-z);
  if (radial > 0 && inward < 0) {
    state.vx -= (tx-x)*inward/radial;
    state.vz -= (tz-z)*inward/radial;
  }
  if (state.vy*(ty-y) < 0) state.vy = 0;
  state.x = tx; state.y = ty; state.z = tz;
  state.grounded = hasSupport(world, state) && state.vy <= 0;
  return true;
}

// Leave 0.15 of the crouch at the shoulders so 1.48 decks still need a step.
// Derive lift from pose alone so prediction replay needs no extra state.
const FOOT_LIFT = .45;
function adjustCrouch(world, state, step, wantCrouch, hit) {
  const old = state.crouch;
  const lower = wantCrouch || (state.grounded && old > 0 &&
    !playerFits(world, state.x, state.y, state.z));
  let next = lower ? Math.min(1, old + step*10) : Math.max(0, old - step*10);
  if (old === next) return;
  if (!state.grounded) {
    const height = bodyHeight(old);
    const shift = FOOT_LIFT * (next - old);
    // Extending the legs can meet a ledge before the torso lands.
    if (shift < 0) {
      sweep(world, state, height, 0, shift, 0, hit);
      if (hit.t <= 1) next = old + (next - old)*hit.t;
    }
    const y = state.y + FOOT_LIFT * (next - old);
    if (next < old && !playerFits(world, state.x, y, state.z, next)) return;
    state.y = y;
  }
  state.crouch = next;
}

// Short ballistic steps follow the jump arc at low FPS; each step sweeps all
// three axes together, then slides the remaining movement along contacts.
export function stepPlayer(world, state, dt, wantCrouch) {
  const steps = Math.ceil(dt / MAX_STEP), step = dt / steps;
  const hit = {t: 0, nx: 0, ny: 0, nz: 0};
  if (!playerFits(world, state.x, state.y, state.z, state.crouch) && !separate(world, state, hit)) return 0;
  let landing = 0;
  for (let i = 0; i < steps; i++) {
    adjustCrouch(world, state, step, wantCrouch, hit);
    const height = bodyHeight(state.crouch);
    let dx = state.vx*step, dy = (state.vy - GRAVITY*step*.5)*step, dz = state.vz*step;
    state.vy -= GRAVITY*step;
    for (let contact = 0; contact < 5; contact++) {
      sweep(world, state, height, dx, dy, dz, hit);
      const t = Math.min(hit.t, 1);
      state.x += dx*t; state.y += dy*t; state.z += dz*t;
      if (hit.t > 1) break;
      const {nx, ny, nz} = hit;
      if (ny) {
        if (ny > 0 && !state.grounded) landing = Math.max(landing, -state.vy);
        state.y = hit.y;
        state.vy = dy = 0;
      } else {
        const inward = dx*nx + dz*nz;
        dx -= nx*inward; dz -= nz*inward;
        const speed = state.vx*nx + state.vz*nz;
        if (speed < 0) { state.vx -= nx*speed; state.vz -= nz*speed; }
      }
      dx *= 1-t; dy *= 1-t; dz *= 1-t;
    }
    state.grounded = hasSupport(world, state) && state.vy <= 0;
  }
  return landing;
}
