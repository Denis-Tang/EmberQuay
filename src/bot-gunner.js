export const VIEW_RANGE = 37;
export const SHOT_RANGE = 44;
export const BOT_SPAWN_SHIELD = .88;
const AIM_RATE = 12;
const FIRE_AIM = .65;
const FIRE_ANGLE = .195;
const TAU = Math.PI * 2;

export function botStyle(random) {
  return {combatSpeed: 3.05 + random()*.75, range: 8.3 + random()*5, accuracy: .91 + random()*.15};
}

export const botFirstShot = random => .68+random()*.43;
export const botReaction = random => .28+random()*.32;
export const botInitialThink = random => .06+random()*.28;
export const botThink = random => .16+random()*.15;

export function advanceBotAim(aim, hasTarget, dt) {
  return aim + ((hasTarget ? 1 : 0) - aim) * (1-Math.exp(-dt*AIM_RATE));
}

export function botReadyToFire({shotIn, aim}, shield) {
  return !(shotIn > 0 || shield > 0 || aim < FIRE_AIM);
}

export function botShotAligned(horizontal, angle) {
  return !(horizontal > VIEW_RANGE || Math.abs(angle) > FIRE_ANGLE);
}

// Lateral is scaled by horizontal muzzle-to-target distance when placing the aim point.
export function botShotError(horizontal, styleAccuracy, planar, headLift, random) {
  const accuracy = Math.max(.25, Math.min(.83, (.79-horizontal*.014) * styleAccuracy));
  const precise = random() < accuracy;
  const tight = random() < .09;
  const error = precise ? random() * (.090 + horizontal*.002) : .36 + random()*(.72+horizontal*.014);
  const scatter = random()*TAU;
  const lateral = Math.cos(scatter)*error/planar;
  const vertical = Math.sin(scatter)*error + (precise && tight ? headLift : 0);
  return {lateral, vertical};
}

export function botDamage(head, random) {
  return (head ? 41 : 19) + Math.floor(random()*7);
}

export function advanceBotBurst(gun, random) {
  if (gun.burst <= 0) gun.burst = 2 + Math.floor(random()*3);
  gun.burst--;
  gun.shotIn = gun.burst ? .16 + random()*.09 : .46 + random()*.63;
}
