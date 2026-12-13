// Visual choreography for the first-person glove rig. Poses live in bone
// space, independent of the camera and of the simulation's action timers.
import { MathUtils } from 'three';
import { evalKineticReload, kineticProgress } from './reload-kinetics.js';
import { HAND_POSES, lerpHandPose } from './viewmodel-hands.js';

const { lerp } = MathUtils;
const ramp = (a, b, x) => MathUtils.smoothstep(x, a, b);
const pulse = (a, b, c, x) => ramp(a, b, x) * (1 - ramp(b, c, x));
const fingers = ['Index', 'Middle', 'Ring', 'Pinky'];

const spread = {
  Index:  { mcp: -.02, pip: .13, dip: .09, splay: .13 },
  Middle: { mcp: .08, pip: .19, dip: .10, splay: .025 },
  Ring:   { mcp: .16, pip: .26, dip: .16, splay: -.08 },
  Pinky:  { mcp: .26, pip: .35, dip: .24, splay: -.18 },
  Thumb:  { cmcX: -.04, cmcY: .15, cmcZ: -.76, mcp: .25, mcpOpp: .38, ip: .25 },
};

// Base knuckle rotations fitted to the six cell silhouettes in the art set.
// Constant in cell space. Check against the opaque mesh when profiles change.
const curls = {
  rifle: {
    tactical: [.566, .581, .474, .456],
    luminous: [.556, .567, .458, .434],
    shadow: [.470, .556, .520, .592],
  },
  sniper: {
    tactical: [.386, .536, .563, .786],
    luminous: [.418, .565, .594, .85],
    shadow: [.419, .566, .594, .866],
  },
};
const thumbChannels = ['cmcX', 'cmcY', 'cmcZ', 'mcp', 'mcpOpp', 'ip'];

export function createFingerMotion() {
  const { gunRight: carry, gunReload } = HAND_POSES;
  const right = lerpHandPose(carry, carry, 0), left = {};
  const wrap = lerpHandPose(gunReload, gunReload, 0);
  function fit(kind, style) {
    const angles = curls[kind][style] ?? curls[kind].tactical;
    wrap.Thumb.mcp = kind === 'rifle' ? .668 : .54;
    for (let i = 0; i < fingers.length; i++) wrap[fingers[i]].mcp = angles[i];
  }
  function pose(rightHand, leftHand, rest, reach, open, tension, slapWeight) {
    lerpHandPose(rest, wrap, reach, left);
    // The leading phalanx anticipates release. The last two follow in a wave,
    // with the little finger the last to extend and the first to recurl.
    for (let i = 0; i < fingers.length; i++) {
      const key = fingers[i], f = left[key], target = spread[key];
      const lead = .085 * i;
      const lift = ramp(lead, .73 + lead, open);
      const unfurl = ramp(lead + .08, .82 + lead * .7, open);
      f.mcp = lerp(f.mcp, target.mcp, lift);
      f.splay = lerp(f.splay, target.splay, lift);
      f.pip = lerp(f.pip, target.pip, unfurl);
      f.dip = lerp(f.dip, target.dip, ramp(.16 + lead, 1, open));
      // Take up the small amount of slack in the glove under load.
      const pressure = tension * (1 - open) * (i === 0 ? .35 : 1);
      right[key].pip = carry[key].pip + pressure * .037;
      right[key].dip = carry[key].dip - pressure * .024;
      f.pip += pressure * .026;
      f.dip -= pressure * .016;
    }
    const fan = ramp(0, .82, open);
    for (const k of thumbChannels) {
      left.Thumb[k] = lerp(left.Thumb[k], spread.Thumb[k], fan);
    }
    right.Thumb.ip = carry.Thumb.ip + .036 * tension;
    rightHand.setPose(right);
    if (slapWeight) lerpHandPose(left, HAND_POSES.gunBoltSlap, slapWeight, left);
    leftHand.setPose(left);
  }
  return { pose, fit };
}

// Absolute time through both stages of an interruption. A single render tick
// can straddle the change of parent from the moving prop back to the palm.
// Snapshot once so 60 Hz, 120 Hz and split equip ticks follow the same path.
export function createHandoff() {
  const rest = { fold: 0, reach: 0, drop: 0, returning: 0, tilt: 0, impulse: 0, pressure: 0,
    magSwapArc: 0, slapWeight: 0, slapStrike: 0, boltKick: 0,
    rigX: 0, rigY: 0, rigZ: 0, rigPitch: 0, rigYaw: 0, rigRoll: 0 };
  const offsets = ['rigX', 'rigY', 'rigZ', 'rigPitch', 'rigYaw', 'rigRoll', 'slapWeight', 'slapStrike', 'boltKick'];
  const state = { ...rest }, from = { ...rest };
  let age = -1;
  function reset() {
    Object.assign(state, rest);
    age = -1;
  }
  function update(dt, progress, options) {
    if (progress > 0) {
      age = -1;
      const motion = evalKineticReload(kineticProgress(progress), options);
      for (const key of offsets) state[key] = motion[key];
      state.fold = motion.cant;
      state.reach = progress < .2 ? ramp(.025, .2, progress) : motion.reach;
      state.drop = motion.drop;
      state.magSwapArc = motion.magSwapArc;
      state.returning = ramp(.3, .68, progress);
      state.tilt = state.drop * (pulse(.23, .475, .70, progress) - 1.5 * ramp(.46, .70, progress));
      state.impulse = motion.impulses.slamImp - motion.impulses.pullImp;
      state.pressure = .45 * pulse(.14, .22, .4, progress) + .45 * state.drop + .85 * pulse(.62, .72, .81, progress);
    } else if (age >= 0 || state.fold || state.reach || state.rigY) {
      if (age < 0) {
        Object.assign(from, state);
        age = 0;
      }
      age += dt;
      const seatTime = from.drop * .105;
      const duration = seatTime + .245;
      const seat = seatTime > 0 ? 1 - ramp(0, seatTime, age) : 0;
      const release = 1 - ramp(seatTime, duration, age);
      state.drop = from.drop * seat;
      state.tilt = from.tilt * seat;
      state.magSwapArc = from.magSwapArc * seat;
      const recover = 1 - ramp(0, duration, age);
      state.fold = from.fold * recover;
      for (const key of offsets) state[key] = from[key] * recover;
      state.reach = from.reach * release;
      state.returning = lerp(from.returning, 1, ramp(0, .12, age));
      state.pressure = from.pressure * release;
      state.impulse = from.impulse * (1 - ramp(0, .10, age));
      if (age >= duration) reset();
    }
    return state;
  }
  return { state, update, reset };
}

// Unitless compression of the two arms. Integrate a damped oscillator in
// closed form so one long render tick matches multiple small ones.
export function createArmSpring() {
  let airborne = 0, compression = 0, velocity = 0;
  function reset() { airborne = compression = velocity = 0; }
  function update(dt, grounded) {
    if (!dt) return compression;
    if (!grounded) airborne = Math.min(1, airborne + dt * 4);
    else if (airborne) {
      velocity = Math.min(52, velocity + 48 * airborne);
      airborne = 0;
    }
    if (!velocity && !compression) return 0;
    const decay = Math.exp(-15 * dt);
    const c = Math.cos(23 * dt), s = Math.sin(23 * dt);
    const offset = (velocity + 15 * compression) / 23;
    const next = decay * (compression * c + offset * s);
    velocity = 23 * decay * (offset * c - compression * s) - 15 * next;
    compression = next;
    if (Math.abs(velocity) + Math.abs(compression) * 23 < .0001) velocity = compression = 0;
    return compression;
  }
  return { reset, update };
}
