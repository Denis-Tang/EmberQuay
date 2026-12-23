import { BUTTONS, EPS, LAN_WEAPONS, SUBSTEP, inputEdges, moveActor, stepMovement, yawAngle } from './lan-movement.js';
import { stepLanWeapon, unpackLanWeapons } from './lan-weapon.js';

const HISTORY_LIMIT = Math.round(2/SUBSTEP);
const mix = (a, b, t) => a + (b-a)*t;

export function lanInputDue(accumulated, weaponEdge) {
  // A press can borrow the next fixed step. The negative balance delays the
  // following send, preserving the 60 Hz cadence without delaying this frame.
  return accumulated >= SUBSTEP || (weaponEdge && accumulated >= 0);
}

export function createLanPredictor(world) {
  const history = [], before = {x: 0, y: 0, z: 0, crouch: 0}, prior = {...before};
  let authoritative, previousControl, predictWeapons, hold;
  let state = {...before, alive: false, grounded: false};

  function rememberPose() {
    Object.assign(prior, before);
    before.x = state.x; before.y = state.y; before.z = state.z; before.crouch = state.crouch;
  }

  function adopt(self, keepSegment = false) {
    const {x, y, z, vx, vy, vz, yaw, pitch, crouch, grounded, sprint, aim, rezoom,
      weapon, primary, ammo, reserve, reloadFor, equipFor, alive, id, arms, ack} = self;
    if (keepSegment) for (const pose of [before, prior]) {
      pose.x += x-state.x; pose.y += y-state.y; pose.z += z-state.z;
      pose.crouch = Math.max(0, Math.min(1, pose.crouch+crouch-state.crouch));
    }
    predictWeapons = Boolean(arms);
    const weapons = arms ? unpackLanWeapons(arms, ack) : {loadout: {[weapon]: {ammo, reserve}}};
    state = {id, x, y, z, vx, vy, vz, yaw, pitch, crouch, grounded, sprint, aim, rezoom,
      weapon, primary, ...weapons, reloadFor, equipFor, alive};
    if (!keepSegment) {
      rememberPose();
      Object.assign(prior, before);
    }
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

  // Read-only preview of this frame's post-substep aim and weapon state, reusing the
  // exact movement and weapon rules without mutating predictor state or emitting shots.
  function previewAim(control, stepTime, rawDt, { host = false } = {}) {
    if (!state.alive || !control?.active) return { aim: false, weapon: state.weapon };
    if (!predictWeapons) {
      const aim = state.weapon === 'sniper'
        ? Boolean(state.aim)
        : Boolean(control.aim && (state.weapon === 'rifle' || state.weapon === 'pistol') && !state.equipFor && !state.reloadFor);
      return { aim, weapon: state.weapon };
    }
    const copy = {
      ...state,
      slash: state.slash ? { ...state.slash } : null,
      loadout: Object.fromEntries(Object.entries(state.loadout).map(([weapon, mag]) => [weapon, { ...mag }])),
    };
    let prev = previousControl;
    let acc = Math.min(stepTime + rawDt, 6 * SUBSTEP);
    let next = { ...control };
    let seq = copy.shotSeq ?? 0;
    let first = true;
    while (true) {
      if (first && host && acc > SUBSTEP / 2 && pendingIdle(next)) break;
      first = false;
      const weaponEdge = Boolean(next.fireTap || next.aimTap || next.heavy || next.reload || copy.weapon !== next.weapon);
      if (!lanInputDue(acc, weaponEdge)) break;
      acc -= SUBSTEP;
      const edges = inputEdges(prev, next);
      const start = { yaw: copy.yaw, pitch: copy.pitch };
      const scope = stepMovement(world, copy, SUBSTEP, next, edges);
      stepLanWeapon(copy, SUBSTEP, next, edges, ++seq, scope, start);
      prev = next;
      next = { ...next, fireTap: false, aimTap: false, heavy: false, jump: false, reload: false };
    }
    const aim = copy.weapon === 'sniper'
      ? Boolean(copy.aim)
      : Boolean(control.aim && (copy.weapon === 'rifle' || copy.weapon === 'pistol') && !copy.equipFor && !copy.reloadFor);
    return { aim, weapon: copy.weapon };
  }

  // The press can borrow a tick. Anchor the render clock to that frame, not
  // to the next send. Preview only the next ordinal on a private weapon copy.
  function previewHeld(now, look) {
    if (!hold || state.riflePress !== hold.press || state.reloadFor || state.equipFor ||
        !state.loadout.rifle.ammo || state.weapon !== 'rifle') return;
    const due = hold.at + (state.rifleRound-hold.round)*LAN_WEAPONS.rifle.cadence;
    if (now+EPS < due || state.rifleRound <= hold.round || state.loadout.rifle.cooldown <= 0 || pendingHeld()) return;
    const copy = {...state, yaw: look.yaw, pitch: look.pitch,
      loadout: Object.fromEntries(Object.entries(state.loadout).map(([weapon, mag]) => [weapon, {...mag}]))};
    const shot = stepLanWeapon(copy, copy.loadout.rifle.cooldown, {fire: true}, 0, state.shotSeq)?.fired;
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

  // A render hitch can leave a permanent extra tick in the server queue.
  // Never spend a sequence on a second identical, still unacknowledged idle.
  function pendingIdle(c) {
    // No keys can also mean braking or falling. Keep the motion clock
    // running until horizontal travel is below 0.01 mm per step.
    return history.length > 0 && state.grounded && !state.crouch &&
      Math.hypot(state.vx, state.vz)*SUBSTEP < 1e-5 && !c.heavy && !c.fireTap && !c.aimTap && !BUTTONS.some(k => c[k]) &&
      Object.keys(c).every(k => k === 'view' || c[k] === previousControl[k]);
  }

  function sample(alpha, control) {
    let a = before, b = state, next;
    // Interpolate step midpoints on loopback. Movement starts this frame,
    // but at speed the camera only leads the old sample by half a tick.
    // A borrowed step already has its endpoint, even if the ACK arrived.
    if (control && alpha < 0) {
      alpha += 1;
      a = prior; b = before; next = state;
    } else if (control) {
      next = {...state, yaw: control.yaw};
      moveActor(world, next, SUBSTEP, control, inputEdges(previousControl, control), yawAngle(control.yaw - state.yaw));
    }
    const value = k => next ? (b[k]+mix(a[k], next[k], alpha))/2 : mix(a[k], b[k], alpha);
    return {x: value('x'), y: value('y'), z: value('z'), crouch: value('crouch'),
      vx: state.vx, vy: state.vy, vz: state.vz, grounded: state.grounded,
      // Horizontal travel of the latest simulated step; zero while collision holds the actor.
      step: Math.hypot(state.x-before.x, state.z-before.z)};
  }

  return {reset, advance, previewAim, previewHeld, pendingHeld, pendingIdle, reconcile, sample, weaponState: () => state};
}
