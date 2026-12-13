import { EPS, LAN_WEAPONS, SUBSTEP, inputEdges, stepMovement } from './lan-movement.js';
import { stepLanWeapon, unpackLanWeapons } from './lan-weapon.js';

const HISTORY_LIMIT = Math.round(2/SUBSTEP);
const mix = (a, b, t) => a + (b-a)*t;

export function lanInputDue(accumulated, weaponEdge) {
  // A press can borrow the next fixed step. The negative balance delays the
  // following send, preserving the 60 Hz cadence without delaying this frame.
  return accumulated >= SUBSTEP || (weaponEdge && accumulated >= 0);
}

export function createLanPredictor(world) {
  const history = [], before = {x: 0, y: 0, z: 0, crouch: 0};
  let authoritative, previousControl, predictWeapons, hold;
  let state = {...before, alive: false, grounded: false};

  function rememberPose() {
    before.x = state.x; before.y = state.y; before.z = state.z; before.crouch = state.crouch;
  }

  function adopt(self, keepSegment = false) {
    const {x, y, z, vx, vy, vz, yaw, pitch, crouch, grounded, sprint, aim, rezoom,
      weapon, primary, ammo, reserve, reloadFor, equipFor, alive, id, arms, ack} = self;
    if (keepSegment) {
      before.x += x-state.x; before.y += y-state.y; before.z += z-state.z;
      before.crouch = Math.max(0, Math.min(1, before.crouch+crouch-state.crouch));
    }
    predictWeapons = Boolean(arms);
    const weapons = arms ? unpackLanWeapons(arms, ack) : {loadout: {[weapon]: {ammo, reserve}}};
    state = {id, x, y, z, vx, vy, vz, yaw, pitch, crouch, grounded, sprint, aim, rezoom,
      weapon, primary, ...weapons, reloadFor, equipFor, alive};
    if (!keepSegment) rememberPose();
  }

  function reset(self) {
    authoritative = {...self};
    adopt(authoritative);
    history.length = 0;
    previousControl = undefined;
    hold = undefined;
  }

  function step(control, edges, seq) {
    rememberPose();
    const start = {yaw: state.yaw, pitch: state.pitch};
    const scope = stepMovement(world, state, SUBSTEP, control, edges);
    if (predictWeapons) return stepLanWeapon(state, SUBSTEP, control, edges, seq, scope, start);
  }

  function advance(control, seq, now) {
    if (!state.alive) return;
    const next = {...control};
    if (history.length === HISTORY_LIMIT) {
      reset(authoritative);
      // This input is still sent to the server and defines the next input's edges.
      previousControl = next;
      return;
    }
    const edges = inputEdges(previousControl, next);
    const action = step(next, edges, seq);
    const shot = action?.fired;
    if (!next.fire || state.weapon !== 'rifle' || state.reloadFor || state.equipFor) hold = undefined;
    else if (shot && Number.isFinite(now) && (!hold || shot.pressSeq !== hold.press)) {
      hold = {press: shot.pressSeq, round: shot.pressShot, at: now};
    }
    history.push({seq, control: next, edges});
    previousControl = next;
    return action;
  }

  // The press can borrow a tick. Anchor the render clock to that frame, not
  // to the next send. Preview only the next ordinal on a private weapon copy.
  function previewHeld(now, look) {
    if (!hold || state.riflePress !== hold.press || state.reloadFor || state.equipFor ||
        !state.loadout.rifle.ammo || state.weapon !== 'rifle') return;
    const due = hold.at + (state.rifleRound-hold.round)*LAN_WEAPONS.rifle.cadence;
    if (now+EPS < due || state.rifleRound <= hold.round || state.loadout.rifle.cooldown <= 0 || pendingHeld()) return;
    const {rifle, sniper, knife} = state.loadout;
    const copy = {...state, yaw: look.yaw, pitch: look.pitch,
      loadout: {rifle: {...rifle}, sniper: {...sniper}, knife: {...knife}}};
    const shot = stepLanWeapon(copy, rifle.cooldown, {fire: true}, 0, state.shotSeq)?.fired;
    if (shot) {
      hold.pending = shot.pressShot;
      hold.sample = {fire: true, yaw: look.yaw, pitch: look.pitch};
    }
    return shot;
  }

  // Keep a sampled trigger and look through its fixed step even if the user
  // releases between the render deadline and the next input transmission.
  function pendingHeld() {
    if (hold && state.riflePress === hold.press && state.rifleRound === hold.pending) return hold.sample;
  }

  function reconcile(self) {
    const {x, y, z} = state;
    if (!self.alive) reset(self);
    else {
      let consumed = 0;
      while (consumed < history.length && history[consumed].seq <= self.ack) consumed++;
      // A frame can render partway through the last step even after its ack arrives.
      const keepSegment = consumed > 0 && consumed === history.length && history.at(-1).seq === self.ack &&
        Math.hypot(self.x-x, self.y-y, self.z-z) <= 2;
      if (consumed) {
        history.copyWithin(0, consumed);
        history.length -= consumed;
      }
      authoritative = {...self};
      adopt(authoritative, keepSegment);
      for (const {control, edges, seq} of history) step(control, edges, seq);
    }
    const dx = state.x-x, dy = state.y-y, dz = state.z-z;
    return {dx, dy, dz, snap: Math.hypot(dx, dy, dz) > 2};
  }

  function sample(alpha) {
    return {x: mix(before.x, state.x, alpha), y: mix(before.y, state.y, alpha),
      z: mix(before.z, state.z, alpha), crouch: mix(before.crouch, state.crouch, alpha),
      vx: state.vx, vy: state.vy, vz: state.vz, grounded: state.grounded,
      // Horizontal travel of the latest simulated step; zero while collision holds the actor.
      step: Math.hypot(state.x-before.x, state.z-before.z)};
  }

  return {reset, advance, previewHeld, pendingHeld, reconcile, sample, weaponState: () => state};
}
