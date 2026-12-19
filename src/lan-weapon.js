import {EPS, FIRE, HEAVY, LAN_WEAPONS, beginReload, yawAngle} from './lan-movement.js';

const weapons = Object.keys(LAN_WEAPONS);
const KNIFE_CONTACT = .09, KNIFE_HEAVY_CONTACT = .23;

export function gunDamage(weapon, head, distance) {
  if (weapon === 'pistol') return head ? LAN_WEAPONS.pistol.headDamage : LAN_WEAPONS.pistol.damage;
  if (weapon === 'sniper') return head ? 180 : 105;
  return (head ? 112 : 37) * Math.max(.76, 1-Math.max(0, distance-26)*.0063);
}

export function rifleCooldown(left, dt, held) {
  // Only a deadline crossed inside this frame contributes to the next round.
  return LAN_WEAPONS.rifle.cadence + (held && left > -dt ? Math.min(0, left) : 0);
}

export function newLanLoadout() {
  return Object.fromEntries(weapons.map(weapon => {
    const {capacity, spare} = LAN_WEAPONS[weapon];
    return [weapon, {ammo: capacity, reserve: spare, cooldown: -1}];
  }));
}

// Match snapshots share one broadcast for all seats. Magazine order is rifle, sniper, knife, pistol.
export function packLanWeapons(p) {
  return {mags: weapons.map(weapon => {
    const {ammo, reserve, cooldown} = p.loadout[weapon];
    return [ammo, reserve, cooldown];
  }), ...(p.burst ? {burst: p.burst} : {}), ...(p.shotIndex ? {next: p.shotIndex} : {}),
  ...(p.adsBlend ? {ads: p.adsBlend} : {}), ...(p.emptyHeld ? {dry: true} : {}),
  ...(p.riflePress === undefined ? {} : {press: [p.riflePress, p.rifleRound]}),
  ...(p.slash ? {slash: [p.slashFor, p.slash.seq, p.slash.shotIndex, p.slash.heavy]} : {})};
}

export function unpackLanWeapons(arms, ack) {
  const loadout = Object.fromEntries(weapons.map((weapon, i) => {
    const [ammo, reserve, cooldown] = arms.mags[i];
    return [weapon, {ammo, reserve, cooldown}];
  }));
  const [slashFor, seq, shotIndex, heavy] = arms.slash ?? [0];
  const [riflePress, rifleRound] = arms.press ?? [undefined, 0];
  return {loadout, burst: arms.burst ?? 0, adsBlend: arms.ads ?? 0, emptyHeld: Boolean(arms.dry),
    shotSeq: ack, shotIndex: arms.next ?? 0, riflePress, rifleRound, slashFor,
    slash: slashFor ? {seq, shotIndex, heavy, weapon: 'knife'} : null};
}

// YXZ first-person camera basis. At zero yaw/pitch the player looks down -Z.
export function shotDirection(yaw, pitch, x = 0, y = 0) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const vertical = y*cp + sp, depth = y*sp - cp, len = Math.hypot(x, y, 1);
  return {x: (x*cy + depth*sy)/len, y: vertical/len, z: (depth*cy - x*sy)/len};
}

export function shotBloom({precision, scoped, aim, moving, burst, grounded}) {
  return (precision ? (scoped ? .00025 : .015) : (aim ? .0013 : .0030)) +
    moving*(aim ? .00068 : .00100) + (precision ? 0 : burst*.00048) + (grounded ? 0 : .012);
}

// Rifle seq tracks when a round was processed for ACK retirement. Only the press
// and its ordinal identify the round. Single-shot weapons fire once per edge.
export function lanShotIdentity({seq, shotIndex, pressSeq = seq, pressShot = shotIndex}) {
  return [pressSeq, pressShot];
}

function shotRandom(id, shot) {
  const [seq, shotIndex] = lanShotIdentity(shot);
  let seed = 2166136261;
  for (const char of String(id)) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
  seed ^= Math.imul(seq, 0x9e3779b1) ^ Math.imul(Math.floor(seq/2**32), 0x85ebca6b) ^ Math.imul(shotIndex, 0xc2b2ae35);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0)/2**32;
  };
}

// Run after stepMovement. A knife starts presenting at the press and resolves against
// the contact step's aim and targets. Both steps carry the initiating input's identity.
export function stepLanWeapon(p, dt, control, edges, seq, scope, start) {
  if (seq !== p.shotSeq) {
    p.shotSeq = seq;
    p.shotIndex = 0;
  }
  for (const weapon of weapons) {
    const mag = p.loadout[weapon], left = mag.cooldown-dt;
    // Keep the fractional readiness of this tick for rifle cadence. -1 means already ready.
    mag.cooldown = left > -dt+EPS ? left : -1;
  }
  p.adsBlend += ((p.aim ? 1 : 0)-p.adsBlend)*(1-Math.exp(-15*dt));
  if (p.adsBlend < .00001) p.adsBlend = 0;
  let contact;
  if (p.slashFor > 0) {
    p.slashFor = p.slashFor > dt+EPS ? p.slashFor-dt : 0;
    if (!p.slashFor) {
      contact = {...p.slash, direction: shotDirection(p.yaw, p.pitch, 0, -.12)};
      p.slash = null;
    }
  }
  const {weapon, aim, grounded} = p, w = LAN_WEAPONS[weapon], mag = p.loadout[weapon];
  const rifle = weapon === 'rifle', knife = weapon === 'knife', precision = weapon === 'sniper';
  const wantsHeavy = knife && Boolean(edges & HEAVY);
  const wantsFire = precision ? scope.fire || scope.empty : Boolean((edges & FIRE) || (rifle && control?.fire) || wantsHeavy);
  if (precision) p.aim = scope.aim;
  // Only the merged edge uses the earlier look. Held rounds use the current pose.
  const fireEdge = edges & FIRE ? control.fireEdge : undefined;
  const heavy = wantsHeavy && !(edges & FIRE);
  const pressSeq = (heavy ? control.heavySeq : fireEdge?.seq) ?? seq;
  if (!rifle || !wantsFire) p.riflePress = undefined;
  else if ((edges & FIRE) || p.riflePress === undefined) {
    // A held stretch can fire one substep apart on either side when the server
    // fills an empty queue. Keep its press and round identity for presentation.
    p.riflePress = fireEdge?.repress ?? pressSeq;
    p.rifleRound = 0;
  }
  if (!control?.fire) {
    p.emptyHeld = false;
    if (!(edges & FIRE) && mag.cooldown <= EPS) p.burst = 0;
  }
  if (!wantsFire || p.equipFor || p.reloadFor || p.sprint || mag.cooldown > EPS) return contact ? {contact} : undefined;
  if (!knife && !mag.ammo) {
    const empty = !rifle || !p.emptyHeld;
    p.emptyHeld = true;
    beginReload(p);
    return {empty};
  }
  const fired = {seq: rifle ? seq : pressSeq, shotIndex: p.shotIndex++, weapon, heavy};
  if (rifle) {
    fired.pressSeq = fireEdge?.seq ?? p.riflePress;
    fired.pressShot = fireEdge?.repress === undefined ? p.rifleRound++ : 0;
  }
  mag.cooldown = rifle ? rifleCooldown(mag.cooldown, dt, control?.fire) : heavy ? w.heavyCadence : w.cadence;
  if (rifle) fired.shotOffset = mag.cooldown-w.cadence;
  if (knife) {
    p.slash = fired;
    p.slashFor = heavy ? KNIFE_HEAVY_CONTACT : KNIFE_CONTACT;
    fired.direction = shotDirection(p.yaw, p.pitch, 0, -.12);
    return {fired, contact};
  }
  mag.ammo--;
  p.burst = Math.min(p.burst+1, 18);
  const scoped = precision && aim && p.adsBlend > .68;
  const bloom = shotBloom({precision, scoped, aim, moving: Math.hypot(p.vx, p.vz), burst: p.burst, grounded});
  const random = shotRandom(p.id, fired);
  let {yaw, pitch} = fireEdge ?? p;
  if (start && fired.shotOffset < 0 && !(edges & FIRE)) {
    const t = 1+fired.shotOffset/dt;
    yaw = start.yaw+yawAngle(yaw-start.yaw)*t;
    pitch = start.pitch+(pitch-start.pitch)*t;
  }
  fired.direction = shotDirection(yaw, pitch, (random()+random()-1)*bloom, (random()+random()-1)*bloom);
  Object.assign(fired, {aim, scoped, burst: p.burst});
  return {fired, contact: fired};
}
