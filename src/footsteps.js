export const STEP_RANGE = 18;
const STEP_LENGTH = 1.45;

// Carry excess horizontal travel between frames. Solo bots walk on the y=0 plane.
export function advanceFootstep(travel, moved, dt, actor) {
  const grounded = actor.grounded ?? (actor.y === 0);
  if (!actor.alive || !grounded || actor.crouch >= .5) return {travel:0, speed:0};
  if (dt <= 0 || moved < dt*.25) return {travel, speed:0};
  const total = travel + moved;
  return {travel:total % STEP_LENGTH, speed:total >= STEP_LENGTH ? moved/dt : 0};
}

export function stepSpatial(listener, actor) {
  const dx = actor.x-listener.x, dz = actor.z-listener.z;
  const distance = Math.hypot(dx, actor.y-listener.y, dz);
  if (distance > STEP_RANGE) return null;
  const right = dx*Math.cos(listener.yaw) - dz*Math.sin(listener.yaw);
  return {distance, pan:Math.max(-1, Math.min(1, right/Math.max(1,distance)))};
}
