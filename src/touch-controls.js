// Multi-touch FPS controller and DOM overlay for mobile/Android gameplay.
// Pure ESM module with zero top-level browser/DOM side effects so Node unit tests
// import cleanly without a DOM environment.
import { HUD_CONTROL_IDS, sanitizeHudLayout } from './hud-customizer.js';

export const TOUCH_DEFAULTS = Object.freeze({
  touchSensitivity: 1.0,
  crouchToggle: true,
  adsToggle: true,
  autoSprintThreshold: 0.78,
  stickDeadzone: 0.14,
  stickRadiusPx: 56,
});

export const TOUCH_PRO_DEFAULTS = Object.freeze({
  fireDragAim: true,
  fireDragSlopPx: 3,
  floatingStick: true,
  haptics: true,
});

// Radians of camera rotation per CSS pixel of right-side drag at touchSensitivity = 1.0.
// Matches Three.js YXZ sign convention: rightward drag -> negative yaw, downward drag -> negative pitch.
const BASE_TOUCH_LOOK_SCALE = 0.0052;
const ADS_SCALE_STANDARD = 0.72;
const ADS_SCALE_SNIPER = 0.30;
const SPRINT_MAX_STRAFE = 0.65;
const OCTANT_SIN = Math.sin(Math.PI / 8); // ~0.3826834323650898 (22.5 deg sector boundary)
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Tablet/i;

const ACTION_NAMES = Object.freeze([
  'fire',
  'aim',
  'crouch',
  'scores',
  'jump',
  'reload',
  'heavy',
  'pause',
  'backpack',
  'inspect',
  'ping',
  'primary',
  'pistol',
  'knife',
]);

const WEAPON_ACTIONS = Object.freeze(new Set(['primary', 'pistol', 'knife', 'rifle', 'sniper']));

function cleanZero(value) {
  return value === 0 || !Number.isFinite(value) ? 0 : value;
}

function finiteInRange(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : fallback;
}

function clampFinite(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function emptyStickButtons() {
  return { forward: false, back: false, left: false, right: false, sprint: false };
}

/**
 * Quantizes normalized virtual thumbstick coordinates (nx, ny) into strict booleans
 * directly compatible with LAN_INPUT_PROTOCOL = 4 (src/lan-movement.js).
 * Screen-space convention: +nx is right, -ny is forward (up on screen).
 */
export function quantizeStickToButtons(nx, ny, options = {}) {
  if (typeof nx !== 'number' || typeof ny !== 'number' || !Number.isFinite(nx) || !Number.isFinite(ny)) {
    return emptyStickButtons();
  }
  const deadzone = finiteInRange(
    options?.stickDeadzone ?? options?.deadzone,
    0,
    0.95,
    TOUCH_DEFAULTS.stickDeadzone,
  );
  const autoSprintThreshold = finiteInRange(
    options?.autoSprintThreshold,
    0.05,
    1.5,
    TOUCH_DEFAULTS.autoSprintThreshold,
  );
  const sprintMaxStrafe = finiteInRange(
    options?.sprintMaxStrafe,
    0.05,
    1.5,
    SPRINT_MAX_STRAFE,
  );

  const mag = Math.hypot(nx, ny);
  if (!Number.isFinite(mag) || mag === 0 || mag < deadzone) {
    return emptyStickButtons();
  }

  const ux = nx / mag;
  const uy = ny / mag;
  const forward = uy <= -OCTANT_SIN;
  const back = !forward && uy >= OCTANT_SIN;
  const right = ux >= OCTANT_SIN;
  const left = !right && ux <= -OCTANT_SIN;
  const sprint = Boolean(forward && -ny >= autoSprintThreshold && Math.abs(nx) < sprintMaxStrafe);

  return { forward, back, left, right, sprint };
}

function probeBrowserTouchEnv() {
  const win = typeof globalThis.window === 'object' && globalThis.window ? globalThis.window : null;
  if (!win) return null;
  let touchQuery = false;
  try {
    const search = win.location?.search ?? '';
    if (search) {
      const param = new URLSearchParams(search).get('touch');
      touchQuery = param === '1' || param === 'true';
    }
  } catch {
    touchQuery = false;
  }
  let coarsePointer = false;
  try {
    coarsePointer = Boolean(typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)')?.matches);
  } catch {
    coarsePointer = false;
  }
  const nav = win.navigator ?? globalThis.navigator;
  const maxTouchPoints = Number(nav?.maxTouchPoints ?? 0);
  const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
  return {
    emberAndroid: win.emberAndroid ?? null,
    touchQuery,
    coarsePointer,
    maxTouchPoints: Number.isFinite(maxTouchPoints) ? maxTouchPoints : 0,
    mobileUa: MOBILE_UA_RE.test(ua),
  };
}

/**
 * Detects whether the active runtime should use mobile touch controls instead of
 * desktop pointer-lock mouse/keyboard. Never false-triggers on desktop mice or
 * touchscreen Windows laptops (which have fine primary pointer and desktop UA).
 */
export function isMobileTouchEnvironment(env) {
  const src = arguments.length === 0 ? probeBrowserTouchEnv() : env;
  if (!src || typeof src !== 'object') return false;

  try {
    const bridge = src.emberAndroid;
    if (typeof bridge?.isAndroid === 'function') {
      if (bridge.isAndroid()) return true;
    } else if (bridge?.isAndroid === true) {
      return true;
    }
  } catch {
    // Ignore failing native bridge probes and continue checking fallback signals.
  }

  if (src.touchQuery === true) return true;
  if (src.touchQuery === undefined) {
    const search = typeof src.search === 'string' ? src.search : src.location?.search;
    if (typeof search === 'string' && search.length > 0) {
      try {
        const param = new URLSearchParams(search).get('touch');
        if (param === '1' || param === 'true') return true;
      } catch {
        // Ignore malformed query string.
      }
    }
  }

  if (src.coarsePointer === true) return true;
  if (src.coarsePointer === undefined && typeof src.matchMedia === 'function') {
    try {
      if (src.matchMedia('(pointer: coarse)')?.matches) return true;
    } catch {
      // Ignore matchMedia failure.
    }
  }

  const maxTouchPoints = Number(src.maxTouchPoints ?? src.navigator?.maxTouchPoints ?? 0);
  let mobileUa = false;
  if (typeof src.mobileUa === 'boolean') {
    mobileUa = src.mobileUa;
  } else {
    const ua = typeof src.userAgent === 'string'
      ? src.userAgent
      : (typeof src.navigator?.userAgent === 'string' ? src.navigator.userAgent : '');
    mobileUa = MOBILE_UA_RE.test(ua);
  }

  return Boolean(Number.isFinite(maxTouchPoints) && maxTouchPoints > 0 && mobileUa);
}

/**
 * Pointer-ID-isolated multi-touch FPS state machine.
 * Tracks virtual thumbstick, right-side look drag, and combat/utility buttons independently.
 */
export function createTouchController(options = {}) {
  const config = {
    touchSensitivity: TOUCH_DEFAULTS.touchSensitivity,
    crouchToggle: TOUCH_DEFAULTS.crouchToggle,
    adsToggle: TOUCH_DEFAULTS.adsToggle,
    autoSprintThreshold: TOUCH_DEFAULTS.autoSprintThreshold,
    stickDeadzone: TOUCH_DEFAULTS.stickDeadzone,
    stickRadiusPx: TOUCH_DEFAULTS.stickRadiusPx,
    fireDragAim: TOUCH_PRO_DEFAULTS.fireDragAim,
    fireDragSlopPx: TOUCH_PRO_DEFAULTS.fireDragSlopPx,
    floatingStick: TOUCH_PRO_DEFAULTS.floatingStick,
    invertY: false,
    lookScale: BASE_TOUCH_LOOK_SCALE,
  };

  let stickPointerId = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let stickRadius = TOUCH_DEFAULTS.stickRadiusPx;
  let stickDx = 0;
  let stickDy = 0;
  let stickButtons = emptyStickButtons();

  let lookPointerId = null;
  let lookLastX = 0;
  let lookLastY = 0;
  let pendingLookDx = 0;
  let pendingLookDy = 0;

  let actionLookPointerId = null;
  let actionLookAction = null;
  let actionLookStartX = 0;
  let actionLookStartY = 0;
  let actionLookLastX = 0;
  let actionLookLastY = 0;
  let actionLookEngaged = false;

  let aimToggled = false;
  let crouchToggled = false;

  const actionPointers = new Map();
  for (const name of ACTION_NAMES) actionPointers.set(name, new Set());
  const firePointers = actionPointers.get('fire');
  const aimPointers = actionPointers.get('aim');
  const crouchPointers = actionPointers.get('crouch');
  const scoresPointers = actionPointers.get('scores');

  const edges = {
    fireTap: false,
    aimTap: false,
    heavyTap: false,
    jumpTap: false,
    reloadTap: false,
    pauseTap: false,
    backpackTap: false,
    inspectTap: false,
    pingTap: false,
    weaponRequest: null,
  };

  function getPointerSet(action) {
    let set = actionPointers.get(action);
    if (!set) {
      set = new Set();
      actionPointers.set(action, set);
    }
    return set;
  }

  function clearActionLook(pointerId = null, action = null) {
    if (actionLookPointerId === null) return;
    if (pointerId !== null && pointerId !== actionLookPointerId) return;
    if (action !== null && action !== actionLookAction) return;
    actionLookPointerId = null;
    actionLookAction = null;
    actionLookStartX = 0;
    actionLookStartY = 0;
    actionLookLastX = 0;
    actionLookLastY = 0;
    actionLookEngaged = false;
  }

  function canActionDriveLook(action) {
    if (!config.fireDragAim) return false;
    return action === 'fire' || (action === 'aim' && !config.adsToggle);
  }

  function clearAimState() {
    aimToggled = false;
    aimPointers.clear();
    clearActionLook(null, 'aim');
  }

  function clearCrouchState() {
    crouchToggled = false;
    crouchPointers.clear();
  }

  function clearFireState() {
    firePointers.clear();
    clearActionLook(null, 'fire');
  }

  function recomputeStick(clientX, clientY) {
    const rawDx = (clientX - stickOriginX) / stickRadius;
    const rawDy = (clientY - stickOriginY) / stickRadius;
    if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) return;
    const mag = Math.hypot(rawDx, rawDy);
    const scale = mag > 1 ? 1 / mag : 1;
    stickDx = cleanZero(rawDx * scale);
    stickDy = cleanZero(rawDy * scale);
    stickButtons = quantizeStickToButtons(stickDx, stickDy, {
      stickDeadzone: config.stickDeadzone,
      autoSprintThreshold: config.autoSprintThreshold,
    });
  }

  function setConfig(partial = {}) {
    if (!partial || typeof partial !== 'object') return;
    if (partial.touchSensitivity !== undefined) {
      config.touchSensitivity = clampFinite(partial.touchSensitivity, 0.1, 5.0, config.touchSensitivity);
    }
    if (partial.invertY !== undefined) {
      config.invertY = Boolean(partial.invertY);
    }
    if (partial.crouchToggle !== undefined) {
      const next = Boolean(partial.crouchToggle);
      if (config.crouchToggle && !next) crouchToggled = false;
      config.crouchToggle = next;
    }
    if (partial.adsToggle !== undefined) {
      const next = Boolean(partial.adsToggle);
      if (config.adsToggle && !next) aimToggled = false;
      if (!config.adsToggle && next) clearActionLook(null, 'aim');
      config.adsToggle = next;
    }
    if (partial.autoSprintThreshold !== undefined) {
      config.autoSprintThreshold = finiteInRange(partial.autoSprintThreshold, 0.05, 1.0, config.autoSprintThreshold);
    }
    if (partial.stickDeadzone !== undefined) {
      config.stickDeadzone = finiteInRange(partial.stickDeadzone, 0, 0.9, config.stickDeadzone);
    }
    if (partial.stickRadiusPx !== undefined) {
      config.stickRadiusPx = finiteInRange(partial.stickRadiusPx, 16, 240, config.stickRadiusPx);
    }
    if (partial.fireDragAim !== undefined) {
      const next = Boolean(partial.fireDragAim);
      if (config.fireDragAim && !next) clearActionLook();
      config.fireDragAim = next;
    }
    if (partial.fireDragSlopPx !== undefined) {
      config.fireDragSlopPx = finiteInRange(partial.fireDragSlopPx, 0, 32, config.fireDragSlopPx);
    }
    if (partial.floatingStick !== undefined) {
      config.floatingStick = Boolean(partial.floatingStick);
    }
    if (partial.lookScale !== undefined) {
      config.lookScale = finiteInRange(partial.lookScale, 1e-5, 0.1, config.lookScale);
    }
    if (stickPointerId !== null) {
      stickButtons = quantizeStickToButtons(stickDx, stickDy, {
        stickDeadzone: config.stickDeadzone,
        autoSprintThreshold: config.autoSprintThreshold,
      });
    }
  }

  setConfig(options);

  function getConfig() {
    return {
      touchSensitivity: config.touchSensitivity,
      crouchToggle: config.crouchToggle,
      adsToggle: config.adsToggle,
      autoSprintThreshold: config.autoSprintThreshold,
      stickDeadzone: config.stickDeadzone,
      stickRadiusPx: config.stickRadiusPx,
      fireDragAim: config.fireDragAim,
      fireDragSlopPx: config.fireDragSlopPx,
      floatingStick: config.floatingStick,
      invertY: config.invertY,
    };
  }

  function onStickDown(pointerId, clientX, clientY, originX, originY, radiusPx) {
    if (pointerId === null || pointerId === undefined) return;
    if (stickPointerId !== null && stickPointerId !== pointerId) return;
    if (pointerId === lookPointerId || pointerId === actionLookPointerId) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    const ox = originX === undefined ? clientX : originX;
    const oy = originY === undefined ? clientY : originY;
    if (typeof ox !== 'number' || typeof oy !== 'number' || !Number.isFinite(ox) || !Number.isFinite(oy)) {
      return;
    }
    const rad = typeof radiusPx === 'number' && Number.isFinite(radiusPx) && radiusPx > 0
      ? radiusPx
      : config.stickRadiusPx;

    stickPointerId = pointerId;
    stickOriginX = ox;
    stickOriginY = oy;
    stickRadius = rad;
    recomputeStick(clientX, clientY);
  }

  function onStickMove(pointerId, clientX, clientY) {
    if (stickPointerId === null || pointerId !== stickPointerId) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    recomputeStick(clientX, clientY);
  }

  function onStickUp(pointerId) {
    if (stickPointerId === null || pointerId !== stickPointerId) return;
    stickPointerId = null;
    stickDx = 0;
    stickDy = 0;
    stickButtons = emptyStickButtons();
  }

  function onLookDown(pointerId, clientX, clientY) {
    if (pointerId === null || pointerId === undefined) return;
    if (lookPointerId !== null && lookPointerId !== pointerId) return;
    if (pointerId === stickPointerId) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    // Dedicated look-zone finger cleanly assumes look ownership without dropping fire/aim holds.
    if (actionLookPointerId !== null) {
      clearActionLook();
    }
    lookPointerId = pointerId;
    lookLastX = clientX;
    lookLastY = clientY;
  }

  function onLookMove(pointerId, clientX, clientY) {
    if (lookPointerId === null || pointerId !== lookPointerId) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    const dx = clientX - lookLastX;
    const dy = clientY - lookLastY;
    lookLastX = clientX;
    lookLastY = clientY;
    if (Number.isFinite(dx) && Number.isFinite(dy)) {
      pendingLookDx += dx;
      pendingLookDy += dy;
    }
  }

  function onLookUp(pointerId) {
    if (lookPointerId === null || pointerId !== lookPointerId) return;
    lookPointerId = null;
    lookLastX = 0;
    lookLastY = 0;
  }

  function onActionDown(action, pointerId, clientX, clientY) {
    if (typeof action !== 'string' || action.length === 0) return;
    const pid = pointerId === undefined || pointerId === null ? '__synthetic__' : pointerId;
    if (pid === stickPointerId || pid === lookPointerId) return;

    const set = getPointerSet(action);
    if (set.has(pid)) return;
    set.add(pid);

    switch (action) {
      case 'fire':
        edges.fireTap = true;
        break;
      case 'aim':
        edges.aimTap = true;
        if (config.adsToggle) aimToggled = !aimToggled;
        break;
      case 'crouch':
        if (config.crouchToggle) crouchToggled = !crouchToggled;
        break;
      case 'jump':
        edges.jumpTap = true;
        break;
      case 'reload':
        edges.reloadTap = true;
        clearAimState();
        break;
      case 'heavy':
        edges.heavyTap = true;
        break;
      case 'pause':
        edges.pauseTap = true;
        break;
      case 'backpack':
        edges.backpackTap = true;
        break;
      case 'inspect':
        edges.inspectTap = true;
        break;
      case 'ping':
        edges.pingTap = true;
        break;
      case 'scores':
        break;
      default:
        if (WEAPON_ACTIONS.has(action)) {
          edges.weaponRequest = action;
          clearAimState();
        }
        break;
    }

    if (
      canActionDriveLook(action)
      && lookPointerId === null
      && actionLookPointerId === null
      && pid !== stickPointerId
      && typeof clientX === 'number'
      && typeof clientY === 'number'
      && Number.isFinite(clientX)
      && Number.isFinite(clientY)
    ) {
      actionLookPointerId = pid;
      actionLookAction = action;
      actionLookStartX = clientX;
      actionLookStartY = clientY;
      actionLookLastX = clientX;
      actionLookLastY = clientY;
      actionLookEngaged = config.fireDragSlopPx <= 0;
    }
  }

  function onActionMove(action, pointerId, clientX, clientY) {
    if (typeof action !== 'string' || action.length === 0) return;
    if (!config.fireDragAim) {
      clearActionLook();
      return;
    }
    const pid = pointerId === undefined || pointerId === null ? '__synthetic__' : pointerId;
    if (lookPointerId !== null) {
      if (actionLookPointerId !== null) clearActionLook();
      return;
    }
    if (actionLookPointerId === null || pid !== actionLookPointerId || action !== actionLookAction) return;
    if (pid === stickPointerId) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    const set = actionPointers.get(action);
    if (!set || !set.has(pid)) {
      clearActionLook(pid, action);
      return;
    }

    if (!actionLookEngaged) {
      const totalDx = clientX - actionLookStartX;
      const totalDy = clientY - actionLookStartY;
      const dist = Math.hypot(totalDx, totalDy);
      if (!Number.isFinite(dist) || dist <= config.fireDragSlopPx) {
        return;
      }
      actionLookEngaged = true;
      const excess = (dist - config.fireDragSlopPx) / dist;
      const dx = totalDx * excess;
      const dy = totalDy * excess;
      actionLookLastX = clientX;
      actionLookLastY = clientY;
      if (Number.isFinite(dx) && Number.isFinite(dy)) {
        pendingLookDx += dx;
        pendingLookDy += dy;
      }
      return;
    }

    const dx = clientX - actionLookLastX;
    const dy = clientY - actionLookLastY;
    actionLookLastX = clientX;
    actionLookLastY = clientY;
    if (Number.isFinite(dx) && Number.isFinite(dy)) {
      pendingLookDx += dx;
      pendingLookDy += dy;
    }
  }

  function onActionUp(action, pointerId) {
    if (typeof action !== 'string' || action.length === 0) return;
    const pid = pointerId === undefined || pointerId === null ? '__synthetic__' : pointerId;
    clearActionLook(pid, action);
    const set = actionPointers.get(action);
    if (!set) return;
    set.delete(pid);
  }

  function releasePointer(pointerId) {
    if (pointerId === null || pointerId === undefined) return;
    if (pointerId === stickPointerId) onStickUp(pointerId);
    if (pointerId === lookPointerId) onLookUp(pointerId);
    clearActionLook(pointerId);
    for (const set of actionPointers.values()) set.delete(pointerId);
  }

  function consumeLook(lookOptions = {}) {
    const dx = pendingLookDx;
    const dy = pendingLookDy;
    pendingLookDx = 0;
    pendingLookDy = 0;

    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
      return { yawDelta: 0, pitchDelta: 0, rollDelta: 0 };
    }

    const aiming = Boolean(lookOptions?.aiming);
    const weapon = lookOptions?.weapon ?? 'rifle';
    const adsMult = aiming ? (weapon === 'sniper' ? ADS_SCALE_SNIPER : ADS_SCALE_STANDARD) : 1.0;
    const scale = config.lookScale * config.touchSensitivity * adsMult;
    const pitchSign = config.invertY ? 1 : -1;

    return {
      yawDelta: cleanZero(-dx * scale),
      pitchDelta: cleanZero(dy * scale * pitchSign),
      rollDelta: 0,
    };
  }

  function consumeEdges() {
    const out = {
      fireTap: Boolean(edges.fireTap),
      aimTap: Boolean(edges.aimTap),
      heavyTap: Boolean(edges.heavyTap),
      jumpTap: Boolean(edges.jumpTap),
      reloadTap: Boolean(edges.reloadTap),
      pauseTap: Boolean(edges.pauseTap),
      backpackTap: Boolean(edges.backpackTap),
      inspectTap: Boolean(edges.inspectTap),
      pingTap: Boolean(edges.pingTap),
      weaponRequest: edges.weaponRequest,
    };
    edges.fireTap = false;
    edges.aimTap = false;
    edges.heavyTap = false;
    edges.jumpTap = false;
    edges.reloadTap = false;
    edges.pauseTap = false;
    edges.backpackTap = false;
    edges.inspectTap = false;
    edges.pingTap = false;
    edges.weaponRequest = null;
    return out;
  }

  function getHold(action) {
    switch (action) {
      case 'forward': return Boolean(stickButtons.forward);
      case 'back': return Boolean(stickButtons.back);
      case 'left': return Boolean(stickButtons.left);
      case 'right': return Boolean(stickButtons.right);
      case 'sprint': return Boolean(stickButtons.sprint);
      case 'crouch': return Boolean(config.crouchToggle ? crouchToggled : crouchPointers.size > 0);
      case 'fire': return firePointers.size > 0;
      case 'aim': return Boolean(config.adsToggle ? aimToggled : aimPointers.size > 0);
      case 'scores': return scoresPointers.size > 0;
      default: return false;
    }
  }

  function getHolds() {
    return {
      forward: Boolean(stickButtons.forward),
      back: Boolean(stickButtons.back),
      left: Boolean(stickButtons.left),
      right: Boolean(stickButtons.right),
      sprint: Boolean(stickButtons.sprint),
      crouch: Boolean(config.crouchToggle ? crouchToggled : crouchPointers.size > 0),
      fire: firePointers.size > 0,
      aim: Boolean(config.adsToggle ? aimToggled : aimPointers.size > 0),
      scores: scoresPointers.size > 0,
    };
  }

  function getStickVisual() {
    return {
      active: stickPointerId !== null,
      dx: cleanZero(stickDx),
      dy: cleanZero(stickDy),
      sprint: Boolean(stickButtons.sprint),
    };
  }

  function onWeaponChanged(_weapon) {
    clearAimState();
    clearFireState();
    clearActionLook();
    edges.aimTap = false;
    edges.heavyTap = false;
  }

  function onDeath() {
    clearAimState();
    clearCrouchState();
    clearFireState();
    clearActionLook();
    edges.fireTap = false;
    edges.aimTap = false;
    edges.heavyTap = false;
    edges.reloadTap = false;
    edges.jumpTap = false;
    edges.pingTap = false;
  }

  function reset() {
    stickPointerId = null;
    stickOriginX = 0;
    stickOriginY = 0;
    stickDx = 0;
    stickDy = 0;
    stickButtons = emptyStickButtons();

    lookPointerId = null;
    lookLastX = 0;
    lookLastY = 0;
    pendingLookDx = 0;
    pendingLookDy = 0;
    clearActionLook();

    aimToggled = false;
    crouchToggled = false;
    for (const set of actionPointers.values()) set.clear();

    edges.fireTap = false;
    edges.aimTap = false;
    edges.heavyTap = false;
    edges.jumpTap = false;
    edges.reloadTap = false;
    edges.pauseTap = false;
    edges.backpackTap = false;
    edges.inspectTap = false;
    edges.pingTap = false;
    edges.weaponRequest = null;
  }

  return {
    setConfig,
    getConfig,
    onStickDown,
    onStickMove,
    onStickUp,
    onLookDown,
    onLookMove,
    onLookUp,
    onActionDown,
    onActionMove,
    onActionUp,
    releasePointer,
    consumeLook,
    consumeEdges,
    getHold,
    getHolds,
    getStickVisual,
    onWeaponChanged,
    onDeath,
    reset,
  };
}

// ---------------------------------------------------------------------------
// DOM Touch Overlay (browser-optional; never touches window/document on import)
// ---------------------------------------------------------------------------

const TOUCH_LABELS = Object.freeze({
  fire: { key: 'touch.fire', zh: '开火', en: 'FIRE' },
  slash: { key: 'touch.slash', zh: '挥刀', en: 'SLASH' },
  aim: { key: 'touch.aim', zh: '开镜', en: 'ADS' },
  scope: { key: 'touch.scope', zh: '倍镜', en: 'SCOPE' },
  heavy: { key: 'touch.heavy', zh: '重击', en: 'HEAVY' },
  jump: { key: 'touch.jump', zh: '跳跃', en: 'JUMP' },
  crouch: { key: 'touch.crouch', zh: '蹲下', en: 'CROUCH' },
  reload: { key: 'touch.reload', zh: '换弹', en: 'RELOAD' },
  pause: { key: 'touch.pause', zh: '暂停', en: 'MENU' },
  backpack: { key: 'touch.backpack', zh: '背包', en: 'PACK' },
  scores: { key: 'touch.scores', zh: '战绩', en: 'TAB' },
  rifle: { key: 'touch.rifle', zh: '步枪', en: 'RIFLE' },
  sniper: { key: 'touch.sniper', zh: '狙击', en: 'SNIPER' },
  pistol: { key: 'touch.pistol', zh: '手枪', en: 'PISTOL' },
  knife: { key: 'touch.knife', zh: '近战', en: 'KNIFE' },
  sprint: { key: 'touch.sprint', zh: '疾跑', en: 'SPRINT' },
  gyroOn: { key: 'touch.gyroOn', zh: '陀螺仪', en: 'GYRO' },
  stickAria: { key: 'touch.stickAria', zh: '移动摇杆', en: 'Movement stick' },
  moveZoneAria: { key: 'touch.moveZoneAria', zh: '左侧浮动移动区', en: 'Left floating movement area' },
  lookAria: { key: 'touch.lookAria', zh: '视角滑动区', en: 'Look drag area' },
  weaponsAria: { key: 'touch.weaponsAria', zh: '切换武器', en: 'Weapon slots' },
  cancelShot: { key: 'touch.cancelShot', zh: '取消', en: 'CANCEL' },
  cancelShotAria: { key: 'touch.cancelShotAria', zh: '拖至此处取消狙击射击', en: 'Drag here to cancel sniper shot' },
  ping: { key: 'touch.ping', zh: '标记', en: 'PING' },
});

const SPRINT_ARC_SVG = '<svg class="eq-touch-sprint-arc" viewBox="0 0 100 100" aria-hidden="true">'
  + '<path class="eq-touch-sprint-track" pathLength="100" d="M 18.9 18.9 A 44 44 0 0 1 81.1 18.9"/>'
  + '<path class="eq-touch-sprint-fill" pathLength="100" d="M 18.9 18.9 A 44 44 0 0 1 81.1 18.9"/>'
  + '<path class="eq-touch-sprint-chevron" d="M 44 13.5 L 50 8.5 L 56 13.5"/>'
  + '</svg>';

const FIRE_RING_SVG = '<svg class="eq-touch-fire-ring" viewBox="0 0 100 100" aria-hidden="true">'
  + '<circle class="eq-touch-fire-ring-track" cx="50" cy="50" r="44"/>'
  + '<circle class="eq-touch-fire-ring-ammo" cx="50" cy="50" r="44" pathLength="100"/>'
  + '<circle class="eq-touch-fire-ring-heat" cx="50" cy="50" r="38" pathLength="100"/>'
  + '</svg>';

const CANCEL_RING_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true">'
  + '<circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="6 4"/>'
  + '<path d="M17 17l14 14M31 17L17 31" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'
  + '</svg>';

const ICON_SVG = Object.freeze({
  fire: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  aim: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  heavy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L18 6M13 6h5v5M7 13l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  jump: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  crouch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  reload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95L19 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>',
  backpack: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7V6a4 4 0 0 1 8 0v1" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="5" y="7" width="14" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 13h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  scores: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
});

function isDocEnglish(doc) {
  const root = doc?.documentElement;
  const datasetLang = root?.dataset?.lang;
  if (typeof datasetLang === 'string') return datasetLang.toLowerCase().startsWith('en');
  const lang = root?.lang;
  if (typeof lang === 'string') return lang.toLowerCase().startsWith('en');
  return false;
}

function quantizeHalfPx(value) {
  if (!Number.isFinite(value)) return 0;
  const q = Math.round(value * 2) * 0.5;
  return q === 0 ? 0 : q;
}

function capturePointerSafe(el, pointerId) {
  try {
    el?.setPointerCapture?.(pointerId);
  } catch {
    // Synthetic events or unattached elements may throw; ignore safely.
  }
}

function releasePointerSafe(el, pointerId) {
  try {
    if (el?.hasPointerCapture?.(pointerId)) {
      el.releasePointerCapture?.(pointerId);
    }
  } catch {
    // Ignore release errors when capture was already lost.
  }
}

function createNoopMountHandle() {
  return {
    element: null,
    syncState() {},
    syncCombatVisuals() {},
    applyCustomLayout() {},
    applyHudLayout() {},
    updateLocale() {},
    resetVisuals() {},
    destroy() {},
  };
}

/**
 * Mounts the `.eq-touch-layer` multi-touch HUD overlay into `container` and binds
 * Pointer Events to `controller`. All DOM selectors & data attributes match
 * `scripts/gate-mobile-layout.mjs`.
 */
export function mountTouchControls(container, controller, options = {}) {
  const doc = container?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!container || !controller || !doc || typeof container.appendChild !== 'function') {
    return createNoopMountHandle();
  }

  const { onTriggerInput, onModeQuery } = options ?? {};
  let translateFn = typeof options?.t === 'function' ? options.t : null;
  let destroyed = false;

  const state = {
    weapon: 'rifle',
    primary: 'rifle',
    aiming: false,
    crouch: false,
    alive: true,
    visible: false,
    gyroActive: false,
    showScores: false,
  };

  let activeStickPointerId = null;
  let activeStickTarget = null;
  let activeLookPointerId = null;
  let lookDownTimeMs = 0;
  let lookDownX = 0;
  let lookDownY = 0;
  let lookMaxMovePx = 0;
  let lastLookTapTimeMs = 0;
  let lastLookTapX = 0;
  let lastLookTapY = 0;
  let activeStickRadius = controller.getConfig?.().stickRadiusPx ?? TOUCH_DEFAULTS.stickRadiusPx;
  let stickOffsetX = 0;
  let stickOffsetY = 0;

  // Dirty-checking caches eliminate redundant DOM/style writes at 120-165 Hz.
  let lastStickTx = NaN;
  let lastStickTy = NaN;
  let lastStickOffsetX = 0;
  let lastStickOffsetY = 0;
  let lastStickActive = null;
  let lastStickSprint = null;
  let lastSprintProgress = -1;
  let lastAimVisual = null;
  let lastCrouchVisual = null;
  let lastVisibleApplied = null;
  let lastAliveApplied = null;
  let lastWeaponApplied = null;
  let lastGyroApplied = null;
  let lastScoresApplied = null;
  let lastAmmoRatio = -1;
  let lastBarrelHeat = -1;
  let lastHeatTier = '';
  let lastTapReady = null;
  let lastReloadingVisual = null;
  let lastSniperScoping = null;
  let lastInCancelZone = null;
  let lastHudLayoutKey = '';

  const activeButtonPointers = new Map();
  const cleanups = [];

  function on(target, eventName, handler, listenerOptions) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(eventName, handler, listenerOptions);
    cleanups.push(() => {
      try {
        target.removeEventListener(eventName, handler, listenerOptions);
      } catch {
        // Ignore teardown errors.
      }
    });
  }

  function labelFor(entry) {
    if (typeof translateFn === 'function') {
      try {
        const value = translateFn(entry.key);
        if (typeof value === 'string' && value.length > 0 && value !== entry.key) {
          return value;
        }
      } catch {
        // Fall back to built-in bilingual label.
      }
    }
    return isDocEnglish(doc) ? entry.en : entry.zh;
  }

  function readControllerHold(action) {
    if (typeof controller.getHold === 'function') return Boolean(controller.getHold(action));
    return Boolean(controller.getHolds?.()[action]);
  }

  function createEl(tag, className, attrs = {}) {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function createActionButton({ action, className, controlId, combat = false, icon = null, slotNumber = null }) {
    const btn = createEl('button', className, {
      type: 'button',
      'data-touch-action': action,
      ...(controlId ? { 'data-touch-control': controlId } : {}),
      ...(combat ? { 'data-touch-combat': '1' } : {}),
      ...(slotNumber ? { 'data-weapon-slot': action } : {}),
    });
    btn.style.touchAction = 'none';

    if (slotNumber !== null) {
      const numEl = createEl('span', 'eq-touch-slot-num', { 'aria-hidden': 'true' });
      numEl.textContent = String(slotNumber);
      btn.appendChild(numEl);
    }

    if (icon && ICON_SVG[icon]) {
      const iconEl = createEl('span', 'eq-touch-icon', { 'aria-hidden': 'true' });
      iconEl.innerHTML = ICON_SVG[icon];
      iconEl.style.pointerEvents = 'none';
      btn.appendChild(iconEl);
    }

    const labelEl = createEl('span', 'eq-touch-label');
    labelEl.style.pointerEvents = 'none';
    btn.appendChild(labelEl);

    return { btn, labelEl };
  }

  // Root overlay container
  const layer = createEl('div', 'eq-touch-layer', {
    'data-touch-layer': 'true',
    'data-weapon': state.weapon,
    'data-alive': 'true',
    'data-aiming': 'false',
    'data-crouch': 'false',
    'data-gyro-active': 'false',
    'aria-hidden': 'true',
  });
  layer.hidden = true;
  layer.style.touchAction = 'none';

  // Background left-side floating joystick surface (z-index: 1, beneath stick & weapons)
  const moveZone = createEl('div', 'eq-touch-move-zone', {
    'data-touch-zone': 'move',
    role: 'presentation',
  });
  moveZone.style.touchAction = 'none';
  layer.appendChild(moveZone);

  // Background right-side look surface
  const lookZone = createEl('div', 'eq-touch-look', {
    'data-touch-zone': 'look',
    role: 'presentation',
  });
  lookZone.style.touchAction = 'none';
  layer.appendChild(lookZone);

  // Left virtual thumbstick
  const stickEl = createEl('div', 'eq-touch-stick', {
    'data-touch-control': 'stick',
    'data-active': 'false',
    'data-sprint': 'false',
    role: 'application',
  });
  stickEl.style.touchAction = 'none';
  const stickRingEl = createEl('div', 'eq-touch-stick-ring', { 'aria-hidden': 'true' });
  stickRingEl.innerHTML = SPRINT_ARC_SVG;
  const stickSprintEl = createEl('span', 'eq-touch-stick-sprint', { 'aria-hidden': 'true' });
  const stickKnobEl = createEl('div', 'eq-touch-stick-knob', { 'aria-hidden': 'true' });
  stickRingEl.style.pointerEvents = 'none';
  stickSprintEl.style.pointerEvents = 'none';
  stickKnobEl.style.pointerEvents = 'none';
  stickEl.append(stickRingEl, stickSprintEl, stickKnobEl);
  layer.appendChild(stickEl);

  // Right-hand combat button cluster
  const combatCluster = createEl('div', 'eq-touch-cluster', {
    'data-touch-group': 'combat',
  });

  const fireCtrl = createActionButton({
    action: 'fire',
    controlId: 'fire',
    className: 'eq-touch-btn eq-touch-fire',
    combat: true,
    icon: 'fire',
  });
  const fireRingWrap = createEl('span', 'eq-touch-fire-ring-wrap', { 'aria-hidden': 'true' });
  fireRingWrap.innerHTML = FIRE_RING_SVG;
  fireRingWrap.style.pointerEvents = 'none';
  fireCtrl.btn.prepend(fireRingWrap);
  const fireRingEl = fireRingWrap.querySelector('.eq-touch-fire-ring');

  const aimCtrl = createActionButton({
    action: 'aim',
    controlId: 'aim',
    className: 'eq-touch-btn eq-touch-aim',
    combat: true,
    icon: 'aim',
  });
  const heavyCtrl = createActionButton({
    action: 'heavy',
    controlId: 'heavy',
    className: 'eq-touch-btn eq-touch-heavy',
    combat: true,
    icon: 'heavy',
  });
  heavyCtrl.btn.hidden = true;

  const jumpCtrl = createActionButton({
    action: 'jump',
    controlId: 'jump',
    className: 'eq-touch-btn eq-touch-jump',
    combat: true,
    icon: 'jump',
  });
  const crouchCtrl = createActionButton({
    action: 'crouch',
    controlId: 'crouch',
    className: 'eq-touch-btn eq-touch-crouch',
    combat: true,
    icon: 'crouch',
  });
  const reloadCtrl = createActionButton({
    action: 'reload',
    controlId: 'reload',
    className: 'eq-touch-btn eq-touch-reload',
    combat: true,
    icon: 'reload',
  });

  combatCluster.append(
    fireCtrl.btn,
    aimCtrl.btn,
    heavyCtrl.btn,
    jumpCtrl.btn,
    crouchCtrl.btn,
    reloadCtrl.btn,
  );
  layer.appendChild(combatCluster);

  // Sniper Release-to-Fire cancel ring (hidden unless sniper quick-scope drag is active)
  const cancelRingEl = createEl('div', 'eq-touch-cancel-ring', {
    'data-touch-cancel-zone': 'true',
    'data-cancel': 'false',
    'aria-hidden': 'true',
  });
  cancelRingEl.hidden = true;
  cancelRingEl.style.pointerEvents = 'none';
  const cancelIconEl = createEl('span', 'eq-touch-cancel-icon', { 'aria-hidden': 'true' });
  cancelIconEl.innerHTML = CANCEL_RING_SVG;
  const cancelLabelEl = createEl('span', 'eq-touch-cancel-label');
  cancelRingEl.append(cancelIconEl, cancelLabelEl);
  layer.appendChild(cancelRingEl);

  // Weapon slot switcher strip
  const weaponsStrip = createEl('div', 'eq-touch-weapons', {
    'data-touch-control': 'weapons',
    role: 'group',
  });
  weaponsStrip.style.touchAction = 'none';

  const primarySlot = createActionButton({
    action: 'primary',
    className: 'eq-touch-weapon-slot eq-touch-slot-primary',
    slotNumber: 1,
  });
  const pistolSlot = createActionButton({
    action: 'pistol',
    className: 'eq-touch-weapon-slot eq-touch-slot-pistol',
    slotNumber: 2,
  });
  const knifeSlot = createActionButton({
    action: 'knife',
    className: 'eq-touch-weapon-slot eq-touch-slot-knife',
    slotNumber: 3,
  });
  weaponsStrip.append(primarySlot.btn, pistolSlot.btn, knifeSlot.btn);
  layer.appendChild(weaponsStrip);

  // Top utility controls (pause + backpack + optional LAN scoreboard + gyro badge)
  const utilsGroup = createEl('div', 'eq-touch-utils', {
    'data-touch-group': 'utils',
  });
  const pauseCtrl = createActionButton({
    action: 'pause',
    controlId: 'pause',
    className: 'eq-touch-util-btn eq-touch-pause',
    icon: 'pause',
  });
  const backpackCtrl = createActionButton({
    action: 'backpack',
    className: 'eq-touch-util-btn eq-touch-backpack',
    icon: 'backpack',
  });
  const scoresCtrl = createActionButton({
    action: 'scores',
    className: 'eq-touch-util-btn eq-touch-scores',
    icon: 'scores',
  });
  scoresCtrl.btn.hidden = true;

  const gyroBadge = createEl('span', 'eq-touch-gyro-badge', {
    'data-touch-indicator': 'gyro',
    'aria-hidden': 'true',
  });
  gyroBadge.hidden = true;

  utilsGroup.append(pauseCtrl.btn, backpackCtrl.btn, scoresCtrl.btn, gyroBadge);
  layer.appendChild(utilsGroup);

  const customLayoutTargets = Object.freeze({
    stick: stickEl,
    fire: fireCtrl.btn,
    aim: aimCtrl.btn,
    jump: jumpCtrl.btn,
    crouch: crouchCtrl.btn,
    reload: reloadCtrl.btn,
    heavy: heavyCtrl.btn,
    weapons: weaponsStrip,
    pause: pauseCtrl.btn,
  });

  const buttonEntries = [
    { action: 'fire', ...fireCtrl },
    { action: 'aim', ...aimCtrl },
    { action: 'heavy', ...heavyCtrl },
    { action: 'jump', ...jumpCtrl },
    { action: 'crouch', ...crouchCtrl },
    { action: 'reload', ...reloadCtrl },
    { action: 'primary', ...primarySlot },
    { action: 'pistol', ...pistolSlot },
    { action: 'knife', ...knifeSlot },
    { action: 'pause', ...pauseCtrl },
    { action: 'backpack', ...backpackCtrl },
    { action: 'scores', ...scoresCtrl },
  ];

  function isInputAllowed(action = null) {
    if (destroyed || layer.hidden) return false;
    if (typeof onModeQuery !== 'function') return true;
    const modeResult = onModeQuery(action);
    if (typeof modeResult === 'boolean') return modeResult;
    if (typeof modeResult === 'string') return modeResult === 'playing';
    return Boolean(modeResult);
  }

  function notifyInput(payload) {
    if (typeof onTriggerInput !== 'function') return;
    try {
      onTriggerInput(payload);
    } catch {
      // Never allow listener errors to break touch pointer release.
    }
  }

  function renderStickVisual() {
    const vis = controller.getStickVisual();
    const tx = quantizeHalfPx(vis.dx * activeStickRadius);
    const ty = quantizeHalfPx(vis.dy * activeStickRadius);
    if (tx !== lastStickTx || ty !== lastStickTy) {
      lastStickTx = tx;
      lastStickTy = ty;
      stickKnobEl.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    }

    const ox = vis.active ? stickOffsetX : 0;
    const oy = vis.active ? stickOffsetY : 0;
    if (ox !== lastStickOffsetX || oy !== lastStickOffsetY) {
      lastStickOffsetX = ox;
      lastStickOffsetY = oy;
      stickEl.style.transform = `translate3d(${ox}px, ${oy}px, 0)`;
    }

    if (vis.active !== lastStickActive) {
      lastStickActive = vis.active;
      stickEl.dataset.active = vis.active ? 'true' : 'false';
      stickEl.classList.toggle('is-active', vis.active);
    }

    if (vis.sprint !== lastStickSprint) {
      lastStickSprint = vis.sprint;
      stickEl.dataset.sprint = vis.sprint ? 'true' : 'false';
      stickEl.classList.toggle('is-sprint', vis.sprint);
    }

    let sprintProgress = 0;
    if (vis.active) {
      if (vis.sprint) {
        sprintProgress = 1;
      } else if (-vis.dy > 0 && Math.abs(vis.dx) < SPRINT_MAX_STRAFE) {
        const cfg = controller.getConfig?.();
        const threshold = cfg?.autoSprintThreshold ?? TOUCH_DEFAULTS.autoSprintThreshold;
        const deadzone = cfg?.stickDeadzone ?? TOUCH_DEFAULTS.stickDeadzone;
        const span = Math.max(0.05, threshold - deadzone);
        sprintProgress = Math.max(0, Math.min(1, (-vis.dy - deadzone) / span));
      }
    }
    const qProgress = Math.round(sprintProgress * 50) / 50;
    if (qProgress !== lastSprintProgress) {
      lastSprintProgress = qProgress;
      stickRingEl.style.setProperty('--eq-sprint-progress', String(qProgress));
    }
  }

  function applyToggleVisuals(aimActive, crouchActive) {
    const isAim = Boolean(aimActive);
    const isCrouch = Boolean(crouchActive);

    if (isAim !== lastAimVisual) {
      lastAimVisual = isAim;
      const flag = isAim ? 'true' : 'false';
      layer.dataset.aiming = flag;
      aimCtrl.btn.dataset.active = flag;
      aimCtrl.btn.classList.toggle('is-active', isAim);
      aimCtrl.btn.setAttribute('aria-pressed', flag);
    }

    if (isCrouch !== lastCrouchVisual) {
      lastCrouchVisual = isCrouch;
      const flag = isCrouch ? 'true' : 'false';
      layer.dataset.crouch = flag;
      crouchCtrl.btn.dataset.active = flag;
      crouchCtrl.btn.classList.toggle('is-active', isCrouch);
      crouchCtrl.btn.setAttribute('aria-pressed', flag);
    }
  }

  function syncToggleHighlightsFromController() {
    state.aiming = readControllerHold('aim');
    state.crouch = readControllerHold('crouch');
    applyToggleVisuals(state.aiming, state.crouch);
  }

  function applyWeaponLabels() {
    const isKnife = state.weapon === 'knife';
    const isSniper = state.weapon === 'sniper';
    const fireText = labelFor(isKnife ? TOUCH_LABELS.slash : TOUCH_LABELS.fire);
    fireCtrl.labelEl.textContent = fireText;
    fireCtrl.btn.setAttribute('aria-label', fireText);

    const aimText = labelFor(isSniper ? TOUCH_LABELS.scope : TOUCH_LABELS.aim);
    aimCtrl.labelEl.textContent = aimText;
    aimCtrl.btn.setAttribute('aria-label', aimText);

    const primaryText = labelFor(state.primary === 'sniper' ? TOUCH_LABELS.sniper : TOUCH_LABELS.rifle);
    primarySlot.labelEl.textContent = primaryText;
    primarySlot.btn.setAttribute('aria-label', primaryText);
    primarySlot.btn.dataset.primaryWeapon = state.primary;
  }

  function updateLocale(nextT) {
    if (typeof nextT === 'function') translateFn = nextT;

    applyWeaponLabels();

    const staticButtons = [
      [heavyCtrl, TOUCH_LABELS.heavy],
      [jumpCtrl, TOUCH_LABELS.jump],
      [crouchCtrl, TOUCH_LABELS.crouch],
      [reloadCtrl, TOUCH_LABELS.reload],
      [pauseCtrl, TOUCH_LABELS.pause],
      [backpackCtrl, TOUCH_LABELS.backpack],
      [scoresCtrl, TOUCH_LABELS.scores],
      [pistolSlot, TOUCH_LABELS.pistol],
      [knifeSlot, TOUCH_LABELS.knife],
    ];
    for (const [ctrl, entry] of staticButtons) {
      const text = labelFor(entry);
      ctrl.labelEl.textContent = text;
      ctrl.btn.setAttribute('aria-label', text);
    }

    stickSprintEl.textContent = labelFor(TOUCH_LABELS.sprint);
    gyroBadge.textContent = labelFor(TOUCH_LABELS.gyroOn);
    cancelLabelEl.textContent = labelFor(TOUCH_LABELS.cancelShot);
    cancelRingEl.setAttribute('aria-label', labelFor(TOUCH_LABELS.cancelShotAria));
    stickEl.setAttribute('aria-label', labelFor(TOUCH_LABELS.stickAria));
    moveZone.setAttribute('aria-label', labelFor(TOUCH_LABELS.moveZoneAria));
    lookZone.setAttribute('aria-label', labelFor(TOUCH_LABELS.lookAria));
    weaponsStrip.setAttribute('aria-label', labelFor(TOUCH_LABELS.weaponsAria));
  }

  function releaseButtonPointers(entry) {
    const set = activeButtonPointers.get(entry.action);
    if (set && set.size > 0) {
      for (const id of [...set]) {
        releasePointerSafe(entry.btn, id);
        controller.onActionUp(entry.action, id);
      }
      set.clear();
    }
    entry.btn.dataset.pressed = 'false';
    entry.btn.classList.remove('is-pressed');
  }

  function releaseAllDomPointers() {
    if (activeStickPointerId !== null) {
      const id = activeStickPointerId;
      const target = activeStickTarget ?? stickEl;
      activeStickPointerId = null;
      activeStickTarget = null;
      stickOffsetX = 0;
      stickOffsetY = 0;
      releasePointerSafe(target, id);
      controller.onStickUp(id);
    }
    if (activeLookPointerId !== null) {
      const id = activeLookPointerId;
      activeLookPointerId = null;
      releasePointerSafe(lookZone, id);
      controller.onLookUp(id);
    }
    for (const entry of buttonEntries) {
      releaseButtonPointers(entry);
    }
  }

  function syncCombatVisuals(info = {}) {
    if (destroyed || !info || typeof info !== 'object') return;

    if (info.ammoRatio !== undefined) {
      const qAmmo = Math.round(clampFinite(Number(info.ammoRatio), 0, 1, 1) * 100) / 100;
      if (qAmmo !== lastAmmoRatio) {
        lastAmmoRatio = qAmmo;
        if (fireRingEl) fireRingEl.style.setProperty('--eq-ammo-ratio', String(qAmmo));
      }
    }

    const rawHeat = info.heat !== undefined ? info.heat : info.barrelHeat;
    if (rawHeat !== undefined) {
      const qHeat = Math.round(clampFinite(Number(rawHeat), 0, 1, 0) * 50) / 50;
      if (qHeat !== lastBarrelHeat) {
        lastBarrelHeat = qHeat;
        fireCtrl.btn.style.setProperty('--eq-barrel-heat', String(qHeat));
        if (fireRingEl) fireRingEl.style.setProperty('--eq-barrel-heat', String(qHeat));
      }
      const nextTier = qHeat >= 0.72 ? 'hot' : qHeat >= 0.35 ? 'warm' : 'cool';
      if (nextTier !== lastHeatTier) {
        lastHeatTier = nextTier;
        fireCtrl.btn.dataset.heatTier = nextTier;
      }
    }

    if (info.tapReady !== undefined) {
      const ready = Boolean(info.tapReady);
      if (ready !== lastTapReady) {
        lastTapReady = ready;
        fireCtrl.btn.dataset.tapReady = ready ? 'true' : 'false';
      }
    }

    if (info.reloading !== undefined) {
      const isReloading = Boolean(info.reloading);
      if (isReloading !== lastReloadingVisual) {
        lastReloadingVisual = isReloading;
        fireCtrl.btn.classList.toggle('is-reloading', isReloading);
        fireCtrl.btn.dataset.reloading = isReloading ? 'true' : 'false';
      }
    }

    if (info.sniperScoping !== undefined || info.inCancelZone !== undefined) {
      const scoping = info.sniperScoping !== undefined
        ? Boolean(info.sniperScoping)
        : Boolean(lastSniperScoping);
      const inCancel = Boolean(scoping && (
        info.inCancelZone !== undefined ? info.inCancelZone : lastInCancelZone
      ));
      if (scoping !== lastSniperScoping) {
        lastSniperScoping = scoping;
        cancelRingEl.hidden = !scoping;
        cancelRingEl.setAttribute('aria-hidden', scoping ? 'false' : 'true');
        fireCtrl.btn.classList.toggle('is-quick-scoping', scoping);
      }
      if (inCancel !== lastInCancelZone) {
        lastInCancelZone = inCancel;
        const flag = inCancel ? 'true' : 'false';
        cancelRingEl.dataset.cancel = flag;
        cancelRingEl.classList.toggle('is-cancel-active', inCancel);
        fireCtrl.btn.dataset.cancelZone = flag;
      }
    }
  }

  function applyCustomLayout(layout) {
    if (destroyed) return;
    const hudLayout = sanitizeHudLayout(layout);
    const keyParts = [hudLayout.preset];
    for (const id of HUD_CONTROL_IDS) {
      const c = hudLayout.controls[id];
      keyParts.push(
        `${Math.round(c.dx * 1000)},${Math.round(c.dy * 1000)},${Math.round(c.scale * 100)},${Math.round(c.opacity * 100)}`,
      );
    }
    const nextKey = keyParts.join('|');
    if (nextKey === lastHudLayoutKey) return;
    lastHudLayoutKey = nextKey;

    layer.dataset.hudPreset = hudLayout.preset;
    const rect = layer.getBoundingClientRect?.();
    const viewW = rect && rect.width > 1 ? rect.width : (doc.defaultView?.innerWidth || 0);
    const viewH = rect && rect.height > 1 ? rect.height : (doc.defaultView?.innerHeight || 0);

    for (const id of HUD_CONTROL_IDS) {
      const el = customLayoutTargets[id];
      if (!el) continue;
      const c = hudLayout.controls[id];
      const isIdentity = Math.abs(c.dx) < 1e-4
        && Math.abs(c.dy) < 1e-4
        && Math.abs(c.scale - 1) < 1e-4
        && Math.abs(c.opacity - 1) < 1e-4;
      if (isIdentity) {
        el.style.removeProperty('--eq-hud-tx');
        el.style.removeProperty('--eq-hud-ty');
        el.style.removeProperty('--eq-hud-scale');
        el.style.removeProperty('--eq-hud-opacity');
        el.classList.remove('has-custom-hud');
        continue;
      }

      const tx = viewW > 0
        ? `${quantizeHalfPx(c.dx * viewW)}px`
        : `${(c.dx * 100).toFixed(2)}vw`;
      const ty = viewH > 0
        ? `${quantizeHalfPx(c.dy * viewH)}px`
        : `${(c.dy * 100).toFixed(2)}vh`;
      el.style.setProperty('--eq-hud-tx', tx);
      el.style.setProperty('--eq-hud-ty', ty);
      el.style.setProperty('--eq-hud-scale', c.scale.toFixed(3));
      el.style.setProperty('--eq-hud-opacity', c.opacity.toFixed(3));
      el.classList.add('has-custom-hud');
    }
  }

  function resetVisuals() {
    lastLookTapTimeMs = 0;
    releaseAllDomPointers();
    syncCombatVisuals({ sniperScoping: false, inCancelZone: false });
    renderStickVisual();
    syncToggleHighlightsFromController();
  }

  // Prevent browser context menu and ghost mouse leakage on the touch overlay.
  on(layer, 'contextmenu', (e) => {
    e.preventDefault();
  });
  for (const el of [moveZone, lookZone, stickEl, weaponsStrip, ...buttonEntries.map((b) => b.btn)]) {
    on(el, 'mousedown', (e) => {
      e.stopPropagation();
    });
    on(el, 'mouseup', (e) => {
      e.stopPropagation();
    });
  }

  // Stick & floating movement-zone pointer events
  const handleStickDown = (target, e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!isInputAllowed('stick')) return;
    if (activeStickPointerId !== null && activeStickPointerId !== e.pointerId) return;
    const cfg = controller.getConfig?.();
    const floatingEnabled = cfg?.floatingStick ?? TOUCH_PRO_DEFAULTS.floatingStick;
    if (target === moveZone && !floatingEnabled) return;
    e.preventDefault();
    e.stopPropagation();

    if (lastStickOffsetX !== 0 || lastStickOffsetY !== 0) {
      stickOffsetX = 0;
      stickOffsetY = 0;
      lastStickOffsetX = 0;
      lastStickOffsetY = 0;
      stickEl.style.transform = 'translate3d(0px, 0px, 0)';
    }

    const rect = stickEl.getBoundingClientRect();
    const defaultRadius = cfg?.stickRadiusPx ?? TOUCH_DEFAULTS.stickRadiusPx;
    const hasRect = rect.width > 1 && rect.height > 1;
    const radius = hasRect
      ? Math.max(24, Math.min(rect.width, rect.height) * 0.44)
      : defaultRadius;
    const restCx = hasRect ? rect.left + rect.width * 0.5 : e.clientX;
    const restCy = hasRect ? rect.top + rect.height * 0.5 : e.clientY;
    let originX = restCx;
    let originY = restCy;

    if (floatingEnabled && hasRect && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      const moveRect = moveZone.getBoundingClientRect();
      const halfW = rect.width * 0.5;
      const halfH = rect.height * 0.5;
      if (moveRect.width > rect.width && moveRect.height > rect.height) {
        const minCx = Math.min(restCx, moveRect.right - halfW - 6);
        const maxCx = Math.max(minCx, moveRect.right - halfW - 6);
        const maxCy = restCy;
        const minCy = Math.min(maxCy, Math.max(moveRect.top + halfH + 64, restCy - Math.max(120, moveRect.height * 0.42)));
        originX = Math.max(minCx, Math.min(maxCx, e.clientX));
        originY = Math.max(minCy, Math.min(maxCy, e.clientY));
        stickOffsetX = quantizeHalfPx(originX - restCx);
        stickOffsetY = quantizeHalfPx(originY - restCy);
      } else {
        stickOffsetX = 0;
        stickOffsetY = 0;
      }
    } else {
      stickOffsetX = 0;
      stickOffsetY = 0;
    }

    activeStickPointerId = e.pointerId;
    activeStickTarget = target;
    activeStickRadius = radius;
    capturePointerSafe(target, e.pointerId);
    controller.onStickDown(e.pointerId, e.clientX, e.clientY, originX, originY, radius);
    renderStickVisual();
    notifyInput({ type: 'stick', action: 'stick', phase: 'down', pointerId: e.pointerId });
  };

  const handleStickMove = (e) => {
    if (activeStickPointerId === null || e.pointerId !== activeStickPointerId) return;
    e.preventDefault();
    controller.onStickMove(e.pointerId, e.clientX, e.clientY);
    renderStickVisual();
  };

  const handleStickRelease = (e) => {
    if (activeStickPointerId === null || e.pointerId !== activeStickPointerId) return;
    if (e.cancelable) e.preventDefault();
    const target = activeStickTarget ?? stickEl;
    activeStickPointerId = null;
    activeStickTarget = null;
    stickOffsetX = 0;
    stickOffsetY = 0;
    releasePointerSafe(target, e.pointerId);
    controller.onStickUp(e.pointerId);
    renderStickVisual();
    notifyInput({ type: 'stick', action: 'stick', phase: 'up', pointerId: e.pointerId });
  };

  for (const stickTarget of [moveZone, stickEl]) {
    on(stickTarget, 'pointerdown', (e) => handleStickDown(stickTarget, e));
    on(stickTarget, 'pointermove', handleStickMove);
    on(stickTarget, 'pointerup', handleStickRelease);
    on(stickTarget, 'pointercancel', handleStickRelease);
    on(stickTarget, 'lostpointercapture', handleStickRelease);
  }

  // Right-side / background look drag pointer events (+ stationary double-tap Quick-Ping)
  on(lookZone, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!isInputAllowed('look')) return;
    if (activeLookPointerId !== null && activeLookPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    activeLookPointerId = e.pointerId;
    lookDownTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    lookDownX = Number.isFinite(e.clientX) ? e.clientX : 0;
    lookDownY = Number.isFinite(e.clientY) ? e.clientY : 0;
    lookMaxMovePx = 0;
    capturePointerSafe(lookZone, e.pointerId);
    controller.onLookDown(e.pointerId, e.clientX, e.clientY);
    notifyInput({ type: 'look', action: 'look', phase: 'down', pointerId: e.pointerId });
  });

  on(lookZone, 'pointermove', (e) => {
    if (activeLookPointerId === null || e.pointerId !== activeLookPointerId) return;
    e.preventDefault();
    if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      const d = Math.hypot(e.clientX - lookDownX, e.clientY - lookDownY);
      if (d > lookMaxMovePx) lookMaxMovePx = d;
    }
    controller.onLookMove(e.pointerId, e.clientX, e.clientY);
  });

  const handleLookRelease = (e) => {
    if (activeLookPointerId === null || e.pointerId !== activeLookPointerId) return;
    if (e.cancelable) e.preventDefault();
    activeLookPointerId = null;
    releasePointerSafe(lookZone, e.pointerId);
    controller.onLookUp(e.pointerId);
    notifyInput({ type: 'look', action: 'look', phase: 'up', pointerId: e.pointerId });

    if (e.type === 'pointerup' && isInputAllowed('ping')) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const tapDurMs = nowMs - lookDownTimeMs;
      if (tapDurMs >= 0 && tapDurMs <= 220 && lookMaxMovePx <= 14) {
        const sincePrev = nowMs - lastLookTapTimeMs;
        const distPrev = Math.hypot(lookDownX - lastLookTapX, lookDownY - lastLookTapY);
        if (lastLookTapTimeMs > 0 && sincePrev <= 300 && distPrev <= 34) {
          lastLookTapTimeMs = 0;
          controller.onActionDown('ping', `ping-${e.pointerId}`);
          controller.onActionUp('ping', `ping-${e.pointerId}`);
          notifyInput({ type: 'action', action: 'ping', phase: 'down', pointerId: e.pointerId });
        } else {
          lastLookTapTimeMs = nowMs;
          lastLookTapX = lookDownX;
          lastLookTapY = lookDownY;
        }
      } else {
        lastLookTapTimeMs = 0;
      }
    }
  };
  on(lookZone, 'pointerup', handleLookRelease);
  on(lookZone, 'pointercancel', handleLookRelease);
  on(lookZone, 'lostpointercapture', handleLookRelease);

  // Combat, weapon, and utility button pointer events
  for (const entry of buttonEntries) {
    const pointerSet = new Set();
    activeButtonPointers.set(entry.action, pointerSet);

    on(entry.btn, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!isInputAllowed(entry.action)) return;
      e.preventDefault();
      e.stopPropagation();

      pointerSet.add(e.pointerId);
      entry.btn.dataset.pressed = 'true';
      entry.btn.classList.add('is-pressed');
      capturePointerSafe(entry.btn, e.pointerId);
      controller.onActionDown(entry.action, e.pointerId, e.clientX, e.clientY);
      syncToggleHighlightsFromController();
      notifyInput({
        type: 'action',
        action: entry.action,
        phase: 'down',
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    });

    if (entry.action === 'fire' || entry.action === 'aim') {
      on(entry.btn, 'pointermove', (e) => {
        if (!pointerSet.has(e.pointerId)) return;
        e.preventDefault();
        controller.onActionMove?.(entry.action, e.pointerId, e.clientX, e.clientY);
        notifyInput({
          type: 'action',
          action: entry.action,
          phase: 'move',
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
        });
      });
    }

    const handleButtonRelease = (e) => {
      if (!pointerSet.has(e.pointerId)) return;
      if (e.cancelable) e.preventDefault();
      pointerSet.delete(e.pointerId);
      releasePointerSafe(entry.btn, e.pointerId);
      if (pointerSet.size === 0) {
        entry.btn.dataset.pressed = 'false';
        entry.btn.classList.remove('is-pressed');
      }
      controller.onActionUp(entry.action, e.pointerId);
      syncToggleHighlightsFromController();
      notifyInput({
        type: 'action',
        action: entry.action,
        phase: 'up',
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    on(entry.btn, 'pointerup', handleButtonRelease);
    on(entry.btn, 'pointercancel', handleButtonRelease);
    on(entry.btn, 'lostpointercapture', handleButtonRelease);
  }

  // Release DOM pointers if window loses focus or tab hides.
  const win = doc.defaultView;
  if (win) {
    on(win, 'blur', resetVisuals);
  }
  on(doc, 'visibilitychange', () => {
    if (doc.hidden) resetVisuals();
  });

  function syncState(next = {}) {
    if (destroyed || !next || typeof next !== 'object') return;

    if (next.visible !== undefined) {
      const show = Boolean(next.visible);
      const wasVisible = state.visible;
      state.visible = show;
      if (show !== lastVisibleApplied) {
        lastVisibleApplied = show;
        layer.hidden = !show;
        layer.setAttribute('aria-hidden', show ? 'false' : 'true');
      }
      if (wasVisible && !show) {
        releaseAllDomPointers();
        syncCombatVisuals({ sniperScoping: false, inCancelZone: false });
      }
    }

    if (next.alive !== undefined) {
      const isAlive = Boolean(next.alive);
      const wasAlive = state.alive;
      state.alive = isAlive;
      if (isAlive !== lastAliveApplied) {
        lastAliveApplied = isAlive;
        layer.dataset.alive = isAlive ? 'true' : 'false';
        layer.classList.toggle('is-dead', !isAlive);
      }
      if (wasAlive && !isAlive) {
        releaseAllDomPointers();
        syncCombatVisuals({ sniperScoping: false, inCancelZone: false });
      }
    }

    let labelsDirty = false;
    if (next.primary !== undefined) {
      const nextPrimary = next.primary === 'sniper' ? 'sniper' : 'rifle';
      if (nextPrimary !== state.primary) {
        state.primary = nextPrimary;
        labelsDirty = true;
      }
    }

    if (next.weapon !== undefined) {
      const nextWeapon = String(next.weapon);
      if (nextWeapon !== state.weapon) {
        state.weapon = nextWeapon;
        labelsDirty = true;
      }
      if (state.weapon !== lastWeaponApplied) {
        lastWeaponApplied = state.weapon;
        layer.dataset.weapon = state.weapon;
        const isKnife = state.weapon === 'knife';
        if (isKnife && !aimCtrl.btn.hidden) releaseButtonPointers(buttonEntries[1]);
        if (!isKnife && !heavyCtrl.btn.hidden) releaseButtonPointers(buttonEntries[2]);
        heavyCtrl.btn.hidden = !isKnife;
        aimCtrl.btn.hidden = isKnife;
        reloadCtrl.btn.dataset.disabled = isKnife ? 'true' : 'false';
        reloadCtrl.btn.classList.toggle('is-disabled', isKnife);

        const primaryActive = state.weapon === 'rifle' || state.weapon === 'sniper';
        const pistolActive = state.weapon === 'pistol';
        const knifeActive = isKnife;
        const slotStates = [
          [primarySlot.btn, primaryActive],
          [pistolSlot.btn, pistolActive],
          [knifeSlot.btn, knifeActive],
        ];
        for (const [btn, active] of slotStates) {
          const flag = active ? 'true' : 'false';
          btn.dataset.active = flag;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', flag);
        }
      }
    }

    if (labelsDirty) applyWeaponLabels();

    state.aiming = next.aiming !== undefined ? Boolean(next.aiming) : readControllerHold('aim');
    state.crouch = next.crouch !== undefined ? Boolean(next.crouch) : readControllerHold('crouch');

    if (next.gyroActive !== undefined) {
      const isGyro = Boolean(next.gyroActive);
      state.gyroActive = isGyro;
      if (isGyro !== lastGyroApplied) {
        lastGyroApplied = isGyro;
        layer.dataset.gyroActive = isGyro ? 'true' : 'false';
        layer.classList.toggle('is-gyro-active', isGyro);
        gyroBadge.hidden = !isGyro;
      }
    }

    if (next.showScores !== undefined || next.lan !== undefined) {
      const show = Boolean(next.showScores ?? next.lan);
      state.showScores = show;
      if (show !== lastScoresApplied) {
        lastScoresApplied = show;
        scoresCtrl.btn.hidden = !show;
      }
    }

    applyToggleVisuals(state.aiming, state.crouch);
    renderStickVisual();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    releaseAllDomPointers();
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      fn();
    }
    layer.remove();
  }

  updateLocale(translateFn);
  syncState({
    weapon: state.weapon,
    primary: state.primary,
    aiming: false,
    crouch: false,
    alive: true,
    visible: false,
    gyroActive: false,
  });
  container.appendChild(layer);

  return {
    element: layer,
    syncState,
    syncCombatVisuals,
    applyCustomLayout,
    applyHudLayout: applyCustomLayout,
    updateLocale,
    resetVisuals,
    destroy,
  };
}
