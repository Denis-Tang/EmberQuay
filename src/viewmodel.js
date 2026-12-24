import * as THREE from 'three';
import { createArticulatedHand, HAND_POSES, RIFLE_SUPPORT_POSES } from './viewmodel-hands.js';
import { createArmSpring, createFingerMotion, createHandoff } from './hand-motion.js';
import { bindHandShading } from './hand-shading.js';
import { buildWeaponModel } from './viewmodel-weapons.js';
import { DEFAULT_STYLES } from './viewmodel-styles.js';
import { disposeObject3D, computeCollinearHipAim, createConicalMuzzleFlash } from './weapon-fx.js';
import { computeViewmodelFraming } from './adaptive-viewport.js';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const ramp = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

const HOLSTER_TIME = { rifle: 0.11, sniper: 0.13, knife: 0.10, pistol: 0.10 };
const INSPECT_DURATION = 2.6;

// Presentation only: gameplay selects immediately, but the rendered rig changes below the frame.
export function createEquipMotion(models, initial, drawTime) {
  let kind, target, phase, progress, stow, fromProgress, fromStow, age, duration, budget;
  const view = () => models[kind];
  const snapshot = () => ({ kind, target, phase, progress, stow });
  const begin = (nextPhase, seconds) => {
    phase = nextPhase;
    fromProgress = progress;
    fromStow = stow;
    age = 0;
    duration = seconds;
  };
  function reset(next) {
    kind = target = next;
    phase = 'ready';
    progress = 1;
    stow = budget = 0;
    view().reset();
    view().update(0, { equip: 1 });
  }
  function reveal() {
    kind = target;
    progress = stow = 0;
    view().reset();
    view().update(0, { equip: 0 });
    begin('draw', budget);
  }
  function select(next, wasHidden = false) {
    if (next === target) return;
    target = next;
    budget = drawTime[next];
    if (wasHidden) reveal(); // The scoped rig was already absent; do not flash it on scope exit.
    else if (target === kind) begin('draw', budget); // Reverse the displayed pose without resetting it.
    else if (phase !== 'holster') begin('holster', HOLSTER_TIME[kind] * (1 - stow));
    // Redirecting to a third item finishes the same holster.
  }
  function update(dt, state = {}) {
    let time = dt;
    do {
      const slice = phase === 'ready' ? time : Math.min(time, duration - age);
      time -= slice;
      budget = Math.max(0, budget - slice);
      const finished = phase !== 'ready' && duration - (age + slice) < 1e-10;
      if (phase !== 'ready') {
        age += slice;
        const t = finished ? 1 : clamp(age / duration, 0, 1);
        const ease = t * t * (3 - 2 * t);
        if (phase === 'holster') stow = mix(fromStow, 1, ease);
        else {
          progress = mix(fromProgress, 1, t);
          stow = mix(fromStow, 0, ease);
        }
      }
      // Each rig receives only its share of the frame when a swap spans two rigs.
      const lookDt = dt > 0 && state.lookDt !== undefined ? state.lookDt * slice / dt : undefined;
      view().update(slice, { ...state, lookDt, equip: progress, stow, reload: kind === target ? state.reload : 0 });
      if (finished) {
        if (phase === 'holster') reveal();
        else phase = 'ready';
      }
    } while (time > 0);
  }
  reset(initial);
  return { select, update, reset, view, snapshot };
}

export function createViewmodel(kind = 'rifle', {
  handStyle = DEFAULT_STYLES.hand,
  weaponStyle = kind === 'sniper' ? DEFAULT_STYLES.sniper : DEFAULT_STYLES.rifle,
  weaponBuilder = buildWeaponModel,
  handBuilder = createArticulatedHand,
} = {}) {
  const sniper = kind === 'sniper';
  const clock = { value: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(51, 16 / 9, 0.015, 14);
  const rig = new THREE.Group();
  rig.name = `${kind} viewmodel`;
  if (!sniper) rig.rotation.order = 'YXZ';
  const rigScale = 0.92;
  rig.scale.setScalar(rigScale);
  scene.add(rig);

  // Studio + cyber rim lighting so metallic bevels, ceramic clearcoat, and energy cores shine crisply.
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x62566e, 1.55);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.25);
  keyLight.position.set(-2.5, 4.0, 1.4);
  const rimCool = new THREE.DirectionalLight(0x66dcff, 1.42);
  rimCool.position.set(2.4, 1.4, -3.0);
  const rimWarm = new THREE.DirectionalLight(0xff94b4, 0.78);
  rimWarm.position.set(-1.8, 0.4, 2.2);
  scene.add(keyLight, rimCool, rimWarm);

  let currentHandStyle = handStyle;
  let currentWeaponStyle = weaponStyle;
  let currentWeaponBuilder = weaponBuilder;
  let currentHandBuilder = handBuilder;
  let weaponBuild = null;
  let rightHand = null;
  let leftHand = null;
  let cell = null;
  const cellRest = new THREE.Vector3();
  let cellPalmContact;
  let leftPalmContact;
  let sightY = 0.16;
  const leftRest = new THREE.Vector3();
  const inlayGlow = { value: 1 };

  const nozzle = new THREE.Object3D();
  const BORE_HOLD = 0.2, BORE_RELEASE = 0.22, BORE_SOFT_TURN = 0.3, BORE_MAX_TURN = 0.55;
  const boreMuzzle = new THREE.Vector3(), boreDir = new THREE.Vector3(), boreWant = new THREE.Vector3();
  const boreTurn = new THREE.Quaternion(), boreFull = new THREE.Quaternion(), boreIdentity = new THREE.Quaternion();
  const smoothstep01 = t => t * t * (3 - 2 * t);
  rig.add(nozzle);

  // V3 Multi-stage dynamic coaxial conical muzzle flash (recolored per weapon style).
  const flashTime = { value: 0 };
  const flashEnergy = { value: 0 };
  const flashSeed = { value: 0 };
  const flashInnerColor = { value: new THREE.Color(0xf4ffff) };
  const flashOuterColor = { value: new THREE.Color(0x24dcff) };
  const coneFlash = createConicalMuzzleFlash({
    flashTime,
    flashEnergy,
    flashSeed,
    flashInnerColor,
    flashOuterColor,
  });
  const flare = coneFlash.group;
  nozzle.add(flare);
  const muzzleLight = new THREE.PointLight(0x45e8ff, 0, 1.75, 2);
  nozzle.add(muzzleLight);

  // Subtle muzzle smoke pool.
  const smokeLife = 0.20;
  const puffs = Array.from({ length: 3 }, () => ({ age: smokeLife, origin: new THREE.Vector3(), forward: new THREE.Vector3(), seed: 0 }));
  let nextPuff = 0;
  const smokeGeometry = new THREE.PlaneGeometry(2, 2);
  const smokeData = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  smokeGeometry.setAttribute('puff', smokeData);
  const smokeAspect = { value: camera.aspect };
  const smoke = new THREE.InstancedMesh(smokeGeometry, new THREE.ShaderMaterial({
    uniforms: { aspect: smokeAspect },
    vertexShader: `attribute vec3 puff; varying vec2 coords, screen; varying vec3 state;
      void main() {
        coords = 2.0 * uv - 1.0; state = puff;
        // Keep the soft smoke facing the active camera, including the armory orbit.
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.xy += (mat3(instanceMatrix) * position).xy;
        gl_Position = projectionMatrix * center;
        screen = gl_Position.xy / gl_Position.w;
      }`,
    fragmentShader: `uniform float aspect; varying vec2 coords, screen; varying vec3 state;
      void main() {
        float age = state.x;
        float r = length(coords);
        float cloud = (1.0 - smoothstep(0.12, 0.95, r));
        float clearSight = smoothstep(0.05, 0.22, length(screen * vec2(aspect, 1.0)));
        gl_FragColor = vec4(vec3(0.32, 0.36, 0.42), cloud * state.z * clearSight);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  }), puffs.length);
  smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smoke.frustumCulled = false;
  smoke.renderOrder = 3;
  smoke.visible = false;
  scene.add(smoke);
  const puffMatrix = new THREE.Matrix4(), puffScale = new THREE.Vector3();

  // Articulated hands mount groups.
  const rightMount = new THREE.Group();
  rightMount.name = 'RightHandMount';
  const leftMount = new THREE.Group();
  leftMount.name = 'LeftHandMount';
  // The two primary props share larger silhouettes than the close-up knife rig.
  const handScale = 1.21;
  leftMount.scale.setScalar(handScale);
  rightMount.scale.setScalar(handScale);
  rig.add(rightMount, leftMount);

  const reloadGripRotation = new THREE.Quaternion();
  const reloadRotation = new THREE.Quaternion();
  const leftRestRotation = new THREE.Quaternion();
  const inspectRotation = new THREE.Quaternion();
  const boltSlapRotation = new THREE.Quaternion();
  const palmOffset = new THREE.Vector3();
  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();
  const leftReload = new THREE.Vector3();
  const fingers = createFingerMotion();
  const handoff = createHandoff();
  const armSpring = createArmSpring();
  const wristRoll = new THREE.Quaternion();
  const wristEuler = new THREE.Euler();
  const boltSlapPos = new THREE.Vector3();
  let leftBasePose = HAND_POSES.gunLeftHandguard;

  const _bx = new THREE.Vector3();
  const _by = new THREE.Vector3();
  const _bz = new THREE.Vector3();
  const _bm = new THREE.Matrix4();

  function quatFromForwardAndDorsal(forward, dorsal, out) {
    _by.copy(forward).normalize();
    _bz.copy(dorsal).addScaledVector(_by, -dorsal.dot(_by)).normalize();
    _bx.crossVectors(_by, _bz).normalize();
    _bm.makeBasis(_bx, _by, _bz);
    return out.setFromRotationMatrix(_bm);
  }

  function applySocketAlignment() {
    if (!weaponBuild) return;
    const rs = weaponBuild.rightSocket;
    const ls = weaponBuild.leftSocket;

    // Keep the web and thumb on the outer silhouette of the prop.
    const rFwd = new THREE.Vector3(-.16, .10, -.97);
    const rDors = new THREE.Vector3(.95, .04, .30);
    quatFromForwardAndDorsal(rFwd, rDors, rightMount.quaternion);
    rightMount.position.copy(rs.palmTarget).add(new THREE.Vector3(.028, -.005, .018));

    if (ls.wristForward) {
      leftBasePose = RIFLE_SUPPORT_POSES[currentWeaponStyle];
      quatFromForwardAndDorsal(ls.wristForward, ls.wristDorsal, leftRestRotation);
      // Bring the scaled hand's volar marker (0, .004, -.025) onto the fitted socket.
      leftRest.copy(ls.palmTarget)
        .addScaledVector(_bz, .025 * handScale)
        .addScaledVector(_by, -.004 * handScale);
    } else if (ls.mode === 'foregrip') {
      leftBasePose = HAND_POSES.gunLeftForegrip;
      const lFwd = new THREE.Vector3(0.30, 0.16, -0.94).normalize();
      const lDors = new THREE.Vector3(-0.92, -0.06, -0.38).normalize();
      quatFromForwardAndDorsal(lFwd, lDors, leftRestRotation);
      leftRest.copy(ls.palmTarget)
        .addScaledVector(_bz, .037)
        .addScaledVector(_by, -0.012)
        .addScaledVector(_bx, -0.004);
    } else {
      leftBasePose = { ...HAND_POSES.gunLeftHandguard, Thumb: ls.thumbPose };
      for (const [name, mcp] of Object.entries(ls.fingerCurl)) {
        leftBasePose[name] = { ...leftBasePose[name], mcp };
      }
      const lFwd = sniper ? new THREE.Vector3(.85, -.27, -.64) : new THREE.Vector3(.85, -.11, -.52);
      const lDors = new THREE.Vector3(-.3, -.93, .0).normalize();
      quatFromForwardAndDorsal(lFwd, lDors, leftRestRotation);
      leftRest.copy(ls.palmTarget)
        .addScaledVector(_bz, sniper ? .039 : .037)
        .addScaledVector(_by, sniper ? -.020 : -.010);
    }
    quatFromForwardAndDorsal(
      new THREE.Vector3(.59, .58, -.56), new THREE.Vector3(-.81, .06, .54), inspectRotation,
    );

    // Contact pose is cell-local so the wrist follows all three axes.
    const relFwd = new THREE.Vector3(-.035, .14, -.99).normalize();
    const relDors = new THREE.Vector3(-.995, -.01, .1).normalize();
    quatFromForwardAndDorsal(relFwd, relDors, reloadGripRotation);

    // Beat 5 bolt-release palm slap orientation (open palm facing +X onto left receiver flank).
    const slapFwd = new THREE.Vector3(-0.20, 0.62, -0.76).normalize();
    const slapDors = new THREE.Vector3(-0.96, -0.34, 0.04).normalize();
    quatFromForwardAndDorsal(slapFwd, slapDors, boltSlapRotation);
  }

  function rebuildWeapon(style) {
    if (weaponBuild) {
      rig.remove(weaponBuild.body);
      weaponBuild.dispose?.();
    }
    currentWeaponStyle = style;
    weaponBuild = currentWeaponBuilder(kind, style, clock);
    rig.add(weaponBuild.body);
    cell = weaponBuild.cell;
    bindHandShading(cell.children[0], () => leftHand);
    bindHandShading(weaponBuild.body.getObjectByName('PistolGrip'), () => rightHand);
    cellRest.copy(weaponBuild.cellRest);
    cellPalmContact = new THREE.Object3D();
    cellPalmContact.name = 'CellPalmContact';
    cellPalmContact.position.copy(weaponBuild.reloadSocket.palmContact);
    fingers.fit(kind, style);
    cell.add(cellPalmContact);
    sightY = weaponBuild.sightY;
    nozzle.position.copy(weaponBuild.nozzle);
    flashInnerColor.value.setHex(weaponBuild.flashColors.inner);
    flashOuterColor.value.setHex(weaponBuild.flashColors.outer);
    muzzleLight.color.setHex(weaponBuild.flashColors.light);
    applySocketAlignment();
    // Only the weapon body's energy inlays/cores, not optics, gloves, or muzzle effects.
    weaponBuild.body.traverse((obj) => {
      if (obj.isMesh && obj.material?.uniforms?.enabled) obj.material.uniforms.enabled = inlayGlow;
    });
  }

  function rebuildHands(style) {
    for (const hand of [rightHand, leftHand]) {
      if (!hand) continue;
      for (const part of [hand.root, hand.sleeve]) {
        part.removeFromParent();
        disposeObject3D(part);
      }
    }
    currentHandStyle = style;
    rightHand = currentHandBuilder({ side: 'right', style, clock, sleeveParent: rig, extendForearm: true });
    leftHand = currentHandBuilder({ side: 'left', style, clock, sleeveParent: rig, extendForearm: true, supportHand: true });
    leftPalmContact = new THREE.Object3D();
    leftPalmContact.name = 'LeftPalmContact';
    // Volar vertex on the mid-palm ring of the articulated left hand.
    leftPalmContact.position.set(0.007, 0.006, -0.0205);
    leftHand.root.add(leftPalmContact);
    rightMount.add(rightHand.root);
    leftMount.add(leftHand.root);
  }

  rebuildWeapon(currentWeaponStyle);
  rebuildHands(currentHandStyle);

  function drawSmoke(dt, stowed = false, visibility = 1) {
    let count = 0;
    for (let i = 0; i < puffs.length; i++) {
      const puff = puffs[i];
      if (stowed) puff.age = smokeLife;
      else puff.age = Math.min(smokeLife, puff.age + dt);
      if (!rig.visible || puff.age >= smokeLife) continue;
      const age = puff.age / smokeLife;
      const drift = 1 - (1 - age) ** 2;
      const opacity = visibility * (0.18 + 0.10 * ramp(0, 0.20, age)) * (1 - ramp(0.18, 1, age));
      const { origin, forward } = puff;
      const travel = 0.025 + 0.20 * drift;
      puffScale.set(0.045 + 0.13 * drift, 0.055 + 0.14 * drift, 1);
      puffMatrix.makeRotationZ(-0.30 + puff.seed * 0.36).scale(puffScale).setPosition(
        origin.x + forward.x * travel + (puff.seed - 0.5) * 0.05 * drift,
        origin.y + forward.y * travel + 0.11 * drift,
        origin.z + forward.z * travel,
      );
      smoke.setMatrixAt(count, puffMatrix);
      smokeData.setXYZ(count++, age, puff.seed, opacity);
    }
    smoke.visible = count > 0;
    smoke.count = count;
    if (count) smoke.instanceMatrix.needsUpdate = smokeData.needsUpdate = true;
  }

  let kick = 0, kickVelocity = 0, phase = 0;
  // Seconds left of the fire-time bore lock (hold, then ease back to the authored pose).
  let boreLock = 0;
  let flashAge = 1, flashLife = 0.078, falloff = 1.22, sprayHeat = 0;
  let freshFlash = false;
  let stride = 0, run = 0, sightBlend = 0, swayX = 0, swayY = 0, raised = 1, lower = 0;
  let load = 0, landing = 0;
  let inspectBlend = 0, inspectBeat = 0;
  let inspectTimer = 0;
  let aspect = camera.aspect;
  let framing = computeViewmodelFraming(kind, aspect);

  function resize(nextAspect) {
    if (!Number.isFinite(nextAspect) || nextAspect <= 0) return;
    framing = computeViewmodelFraming(kind, nextAspect);
    camera.aspect = aspect = smokeAspect.value = nextAspect;
    camera.fov = framing.fov;
    camera.updateProjectionMatrix();
  }

  function drawFlash(dt = 0) {
    if (!rig.visible) {
      flare.visible = false;
      muzzleLight.intensity = 0;
      return false;
    }
    const age = Math.min(1, flashAge / flashLife);
    const energy = age < 1 ? Math.pow(1 - age, falloff) : 0;
    flashTime.value = age;
    flashEnergy.value = energy;
    const { flameAlive } = coneFlash.updateVisual(age, energy, dt, {
      baseLength: sniper ? 1.30 : 1.14,
      baseRadius: sniper ? 1.04 : 0.94,
    });
    muzzleLight.intensity = age < 1 ? Math.pow(1 - age, 2.2) * (sniper ? 3.8 : 3.2 + sprayHeat * 0.5) : 0;
    return flameAlive;
  }

  function flash() {
    flashAge = 0;
    freshFlash = true;
    flashLife = mix(0.068, 0.088, Math.random());
    falloff = mix(1.12, 1.38, Math.random());
    flashSeed.value = Math.random() * Math.PI * 2;
    sprayHeat = Math.min(1, sprayHeat + 0.34);
    coneFlash.ignite({ style: currentWeaponStyle, sprayHeat });
    coneFlash.setCoaxialRoll();
    const puff = puffs[nextPuff];
    nextPuff = (nextPuff + 1) % puffs.length;
    puff.seed = Math.random();
    puff.age = 0;
    nozzle.getWorldPosition(puff.origin);
    nozzle.getWorldDirection(puff.forward).negate();
    drawFlash(0);
    drawSmoke(0);
  }

  function fire() {
    inspectTimer = 0;
    kick = Math.min(kick + (sniper ? 0.44 : 0.28), 1);
    boreLock = BORE_HOLD + BORE_RELEASE;
    kickVelocity = Math.min(kickVelocity + (sniper ? 13.5 : 10.6), 16);
    weaponBuild?.triggerOverload?.(sniper ? 1.0 : 0.72);
    flash();
  }

  function inspect() {
    // Reversing the fade should preserve both the wrist and its current roll.
    if (inspectTimer > 0) inspectTimer = 0;
    else inspectTimer = inspectBlend > 0 ? (1 - inspectBeat) * INSPECT_DURATION : INSPECT_DURATION;
    return inspectTimer > 0;
  }

  function cancelInspect() {
    inspectTimer = 0;
  }

  function muzzle(out = new THREE.Vector3()) {
    return nozzle.getWorldPosition(out);
  }

  function reset() {
    kick = kickVelocity = stride = run = sightBlend = swayX = swayY = lower = inspectTimer = phase = boreLock = 0;
    armSpring.reset();
    landing = load = inspectBlend = inspectBeat = 0;
    handoff.reset();
    sprayHeat = 0;
    raised = 1;
    freshFlash = false;
    flashAge = flashLife;
    coneFlash.resetSparks();
    drawFlash(0);
    drawSmoke(0, true);
    update(0);
  }

  function setStyles({ hand, weapon, weaponBuilder: nextBuilder, handBuilder: nextHandBuilder } = {}) {
    const changeBuilder = typeof nextBuilder === 'function' && nextBuilder !== currentWeaponBuilder;
    if (changeBuilder) currentWeaponBuilder = nextBuilder;
    const changeHandBuilder = typeof nextHandBuilder === 'function' && nextHandBuilder !== currentHandBuilder;
    if (changeHandBuilder) currentHandBuilder = nextHandBuilder;
    const changeWeapon = (weapon && weapon !== currentWeaponStyle) || changeBuilder;
    const changeHand = (hand && hand !== currentHandStyle) || changeHandBuilder;
    if (changeWeapon) rebuildWeapon(weapon || currentWeaponStyle);
    if (changeHand) rebuildHands(hand || currentHandStyle);
    if (changeWeapon || changeHand) poseHands();
  }

  function getStyles() {
    return { hand: currentHandStyle, weapon: currentWeaponStyle };
  }

  function setLighting(district = 'cyber') {
    const cyber = district === 'cyber' || district === 'arcade';
    hemi.color.setHex(cyber ? 0xd8ecff : 0xf4ece2);
    hemi.groundColor.setHex(cyber ? 0x62566e : 0x9b8976);
    keyLight.color.setHex(cyber ? 0xfff0dc : 0xffe4c2);
    rimCool.color.setHex(cyber ? 0x66dcff : 0xc0ddf5);
    rimCool.intensity = cyber ? 1.42 : 0.90;
    rimWarm.color.setHex(cyber ? 0xff94b4 : 0xffd2a4);
    rimWarm.intensity = cyber ? 0.78 : 0.52;
  }

  function update(dt, {
    moving = 0,
    sprinting = false,
    grounded = true,
    aim = false,
    lookX = 0,
    lookY = 0,
    lookDt,
    raise = 1,
    reload = 0,
    equip = 1,
    stow = 0,
  } = {}) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    clock.value = (clock.value + dt) % 60;
    dt = Math.min(dt, 0.05);

    for (const fn of weaponBuild.animated) fn(clock.value);
    if (weaponBuild.overload && weaponBuild.overload.value > 0.0005) {
      weaponBuild.overload.value *= Math.exp(-5.4 * dt);
      if (weaponBuild.overload.value < 0.001) weaponBuild.overload.value = 0;
    }

    if (aim || sprinting || reload > 0 || equip < 0.98 || stow > 0) inspectTimer = 0;
    if (inspectTimer > 0) inspectTimer = Math.max(0, inspectTimer - dt);

    const move = clamp(moving, 0, 1);
    const dampVal = (value, to, response) => mix(value, to, 1 - Math.exp(-response * dt));
    stride = dampVal(stride, grounded ? move : 0, 13);
    run = dampVal(run, sprinting && grounded ? move : 0, 9);
    sightBlend = dampVal(sightBlend, aim && !sprinting && !reload ? 1 : 0, 13);
    raised = dampVal(raised, clamp(raise, 0, 1), 11);
    lower = dampVal(lower, grounded ? 0 : 1, 8);
    swayX = THREE.MathUtils.damp(swayX, clamp(lookX * 0.0014, -0.060, 0.060), 16, lookDt ?? dt);
    swayY = THREE.MathUtils.damp(swayY, clamp(lookY * 0.0012, -0.046, 0.046), 16, lookDt ?? dt);
    phase += dt * (1.6 + stride * (3.45 + run * 1.35));
    sprayHeat *= Math.exp(-3.4 * dt);

    const decay = Math.exp(-19 * dt);
    const sine = Math.sin(16 * dt), cosine = Math.cos(16 * dt);
    const previousKick = kick;
    const transient = (kickVelocity + 19 * previousKick) / 16;
    kick = decay * (previousKick * cosine + transient * sine);
    kickVelocity = decay * (16 * (-previousKick * sine + transient * cosine) - 19 * (previousKick * cosine + transient * sine));

    // Fire is requested before update; reserve one advancing ignition frame even on a slow tick.
    let sparkDt = 0;
    if (dt > 0) {
      if (freshFlash) {
        freshFlash = false;
        sparkDt = Math.min(dt, 1 / 60);
      } else {
        flashAge = Math.min(flashLife, flashAge + dt);
        sparkDt = dt;
      }
    }

    const hipX = (sniper ? 0.365 : 0.315) * framing.hipXScale;
    const hipY = sniper ? -0.360 : -0.308;
    const hipZ = (sniper ? -0.845 : -0.785) - framing.zPullback;
    const collinearAim = sniper ? null : computeCollinearHipAim(hipX, hipY, hipZ, nozzle.position.y, rigScale, 3.6);
    const hipPitch = sniper ? 0.035 : collinearAim.pitch;
    const hipYaw = sniper ? 0.168 : collinearAim.yaw;

    const bullpup = !sniper && currentWeaponStyle === 'shadow';
    const motionOptions = reload > 0 ? {
      isSniper: sniper,
      isBullpup: bullpup,
    } : undefined;
    const motionState = handoff.update(dt, reload, motionOptions);
    const { pressure, fold, drop, slapWeight, rigYaw, rigRoll } = motionState;
    // Move the entire display with the cant, including its cancellation fade.
    // Back off during extraction to keep the palm above the bottom edge.
    // The rear magazine needs extra lateral clearance from the sleeve in portrait.
    const rigX = motionState.rigX + (bullpup ? .18 * fold + .14 * drop : .065 * fold);
    const rigY = motionState.rigY - .10 * fold - (bullpup ? .14 * slapWeight : 0);
    const rigZ = motionState.rigZ - (sniper ? .23 : .13) * fold - .29 * drop;
    const rigPitch = motionState.rigPitch - (bullpup ? 0 : .15 * fold);

    // Keep the same orientation on the first frame of a cancelled inspection.
    // Blend out even if a new action starts before the animation finishes.
    if (inspectTimer > 0) {
      inspectBeat = 1 - inspectTimer / INSPECT_DURATION;
      const envelope = ramp(0, .18, inspectBeat) * (1 - ramp(.80, 1, inspectBeat));
      inspectBlend = Math.min(inspectBlend + 10 * dt, envelope);
    } else {
      inspectBlend = dampVal(inspectBlend, 0, 21);
      if (inspectBlend < .0001) inspectBlend = 0;
    }
    const insEnv = inspectBlend;
    const insRoll = insEnv * (-.33 + Math.sin(inspectBeat * Math.PI * 2) * .26);
    const insYaw = insEnv * (.48 + Math.sin(inspectBeat * Math.PI) * .22);
    const highProfile = sniper && currentWeaponStyle !== 'luminous';
    const insPitch = insEnv * (highProfile ? .045 : .13);

    // Only the render rig absorbs the impact. Leave the real camera untouched.
    landing = armSpring.update(dt, grounded);
    load = Math.min(1, pressure + Math.max(0, kick) * 1.65 + Math.max(0, landing) * .7 + run * .26);
    poseHands();

    const motion = (1 - sightBlend * 0.82) * stride;
    const draw = (1 - clamp(equip, 0, 1)) ** 2.6;
    const belowFrame = (1 - clamp(equip / 0.25, 0, 1)) ** 3;
    const settle = Math.sin(Math.PI * ramp(0.62, 1, equip));
    const sin = Math.sin(phase);
    const bob = Math.cos(phase * 2);

    rig.position.set(
      mix(hipX, 0, sightBlend) - insEnv * .044 + rigX + motion * sin * 0.009 - swayX * (0.28 - sightBlend * 0.21) + run * 0.045 + draw * 0.10 + stow * 0.13,
      mix(hipY, -sightY * rigScale, sightBlend) + insEnv * (highProfile ? .015 : .098) + motion * bob * 0.005 + Math.sin(phase * 0.57) * 0.002 * (1 - sightBlend)
        - (1 - raised) * 0.66 - run * 0.043 - lower * 0.016 + rigY - landing * .018 - swayY * 0.28 - draw * 0.26 - belowFrame * 0.38 - stow * 0.70 + settle * 0.010,
      mix(hipZ, -0.725, sightBlend) + insEnv * 0.10 + kick * 0.086 + run * 0.032 + rigZ + draw * 0.12 + stow * 0.07,
    );
    rig.rotation.set(
      mix(hipPitch, 0, sightBlend) + insPitch + kick * 0.105 - swayY * 0.64 - run * 0.095 + rigPitch - landing * .032 - (1 - raised) * 0.43 - draw * 0.19 - belowFrame * 0.15 - stow * 0.29 + settle * 0.026,
      mix(hipYaw, 0, sightBlend) + insYaw + swayX * (1.1 - sightBlend * 0.7) + run * 0.20 + rigYaw + draw * 0.17 + stow * 0.15,
      mix(-0.042, 0, sightBlend) + insRoll + motion * sin * 0.013 - swayX * 0.33 + run * 0.13 + rigRoll + draw * 0.30 + stow * 0.18,
    );

    // A reload or weapon change swings the gun far within the flame's life (the rifle reload
    // needs ~0.54 rad to stay on centre): end the main flame there; sparks carry on.
    if (reload > 0 || stow > 0 || equip < 0.98) flashAge = Math.max(flashAge, flashLife);
    if (reload > 0 || inspectTimer > 0 || stow > 0 || equip < 0.98 || raise < 0.5 || sprinting) {
      boreLock = Math.min(boreLock, BORE_RELEASE + Math.max(0, flashLife - flashAge));
    }
    boreLock = Math.max(0, boreLock - dt);

    rig.visible = raised > 0.035 && equip > 0 && stow < 1;
    const flameAlive = drawFlash(sparkDt);
    // The release clock can cross its threshold during the last visible frame.
    // Hold the firing bore for that frame without shifting the subsequent easing.
    const hold = boreLock >= BORE_RELEASE || (boreLock > 0 && flameAlive);
    aimBore(hold ? 1 : smoothstep01(boreLock / BORE_RELEASE));
    drawSmoke(dt, stow >= 1, 1 - ramp(0.05, 0.88, stow));
  }

  // While firing, turn the whole rig about its muzzle so the bore, and the coaxial flash
  // along it, points at the screen centre. The muzzle stays put and the kick still moves
  // the rig; at rest the authored hip pose is untouched. The camera sits at the origin
  // looking down -Z, so the centre ray is the -Z axis.
  function aimBore(weight) {
    if (!(weight > 0)) return;
    rig.updateMatrix();
    nozzle.updateMatrix();
    boreMuzzle.setFromMatrixPosition(nozzle.matrix).applyMatrix4(rig.matrix);
    boreDir.set(0, 0, -1).applyQuaternion(rig.quaternion);
    // Bores from the muzzle to a point ahead on the centre ray all lie in the plane through
    // the camera, the centre ray and the muzzle, heading inward (radial < 0) and forward.
    // Projecting the bore onto that plane gives the smallest turn; outward bores take the
    // forward edge (it vanishes at the centre). Backward bores or large turns are left alone.
    const off = Math.hypot(boreMuzzle.x, boreMuzzle.y);
    if (off < 1e-6) return;
    const ux = boreMuzzle.x / off, uy = boreMuzzle.y / off;
    const radial = Math.min(0, boreDir.x * ux + boreDir.y * uy), forward = -boreDir.z;
    if (!(forward > 0)) return;
    boreWant.set(ux * radial, uy * radial, -forward).normalize();
    // Large turns only arise far from the hip pose (e.g. firing out of an inspection): fade the
    // lock out between BORE_SOFT_TURN and BORE_MAX_TURN so it never switches on in one frame.
    const turn = boreDir.angleTo(boreWant);
    const fade = 1 - smoothstep01(clamp((turn - BORE_SOFT_TURN) / (BORE_MAX_TURN - BORE_SOFT_TURN), 0, 1));
    if (!(fade > 0)) return;
    boreFull.setFromUnitVectors(boreDir, boreWant);
    boreTurn.slerpQuaternions(boreIdentity, boreFull, weight * fade);
    rig.position.sub(boreMuzzle).applyQuaternion(boreTurn).add(boreMuzzle);
    rig.quaternion.premultiply(boreTurn);
  }

  function poseHands() {
    const { fold, drop, reach, returning, impulse, magSwapArc, slapWeight, slapStrike, boltKick } = handoff.state;
    const socket = weaponBuild.reloadSocket;
    cell.position.copy(cellRest).addScaledVector(socket.dropOffset, drop);
    cell.position.x += magSwapArc * .048;
    cell.position.z -= magSwapArc * .028;
    cell.rotation.z = drop * socket.pullTiltZ + magSwapArc * .16;
    if (weaponBuild.chargingHandle) weaponBuild.chargingHandle.position.z = boltKick;

    // Align the two actual surfaces in rig space throughout the pull, tilt, and reseat.
    reloadRotation.copy(cell.quaternion).multiply(reloadGripRotation);
    palmOffset.copy(leftPalmContact.position).multiplyScalar(handScale).applyQuaternion(reloadRotation);
    leftReload.copy(cellPalmContact.position).applyQuaternion(cell.quaternion).add(cell.position).sub(palmOffset);
    leftMount.position.copy(leftRest).lerp(leftReload, reach);
    leftMount.quaternion.copy(leftRestRotation).slerp(reloadRotation, reach);

    // Take the wrist outward on the way in, then circle back underneath.
    // Twist, lift and finger spread all go to zero before the cell can move.
    const release = 4 * reach * (1 - reach);
    const inspectLift = inspectBlend * ramp(.20, .41, inspectBeat) * (1 - ramp(.57, .79, inspectBeat)) * (1 - reach);
    // Sweep the free hand alongside the inlay, letting the wrist lead.
    const sweep = ramp(.32, .66, inspectBeat);
    const clearance = sniper ? .151 : currentWeaponStyle === 'shadow' ? .164 : .151;
    leftMount.position.x -= release * (.126 - .029 * returning) + clearance * inspectLift;
    leftMount.position.y += release * (.005 - .023 * returning) + ((sniper ? .037 : .072) + .032 * sweep) * inspectLift;
    leftMount.position.z += (.086 + .142 * sweep) * inspectLift;
    leftMount.quaternion.slerp(inspectRotation, inspectLift);
    wristEuler.set(
      release * (.16 - .30 * returning) + .07 * inspectLift,
      release * (.17 - .24 * returning) + .05 * inspectLift,
      release * (-.17 + .39 * returning) - .14 * inspectLift,
    );
    leftMount.quaternion.multiply(wristRoll.setFromEuler(wristEuler));
    let supportHold = 0;

    // Beat 5: crisp left-hand bolt-release / charging-handle palm slap (only once magazine is seated).
    if (slapWeight > 1e-4 && drop === 0) {
      const target = weaponBuild.boltSlapTarget;
      const windX = slapStrike < 0 ? slapStrike * 0.11 : -0.026 * (1 - slapStrike);
      // Leave clearance for the sculpted pads and wrist collar at full scale.
      boltSlapPos.set(
        (target ? target.x - .0175 : -.1255) + windX,
        (target ? target.y : 0.032) - 0.006,
        (target ? target.z : -0.14) + boltKick * 0.65,
      );
      leftMount.position.lerp(boltSlapPos, slapWeight);
      // Curve around the side on approach, then down under the fore-end on return.
      const arc = 4 * slapWeight * (1 - slapWeight);
      leftMount.position.x -= .09 * arc;
      leftMount.position.y -= .092 * arc * (1 - reach);
      if (weaponBuild.leftSocket.mode === 'foregrip') leftMount.position.z -= .11 * arc * (1 - reach);
      // Keep curled fingertips under the sniper rail until the palm returns.
      if (sniper) leftMount.position.y -= .037 * Math.sqrt(arc) * (1 - slapWeight) * (1 - reach);
      leftMount.quaternion.slerp(boltSlapRotation, slapWeight);
    }

    if (weaponBuild.leftSocket.wristForward) {
      // Seat/unseat along the grip's length, not sideways through the fingers on
      // its far flank. Link up with the existing cell/slap once the hand is clear.
      const foregrip = weaponBuild.leftSocket.mode === 'foregrip';
      const travel = Math.max(reach, slapWeight);
      const slide = ramp(0, .32, travel);
      supportHold = (1 - ramp(.16, foregrip ? .72 : .55, travel)) * (1 - inspectLift);
      leftMount.position.x = mix(leftMount.position.x, leftRest.x, supportHold);
      leftMount.position.y = mix(leftMount.position.y, leftRest.y - slide * (foregrip ? .131 : .058), supportHold);
      if (foregrip) {
        const dip = mix(.010, .025, ramp(0, .20, slapWeight));
        leftMount.position.y -= dip * ramp(.23, .34, travel) * (1 - ramp(.43, .64, travel));
      }
      leftMount.position.z = mix(leftMount.position.z, leftRest.z + slide * (foregrip ? .015 : 0), supportHold);
      leftMount.quaternion.slerp(leftRestRotation, supportHold);
    }
    const freeHand = 1 - supportHold;
    fingers.pose(rightHand, leftHand, leftBasePose, reach * freeHand,
      Math.max(release * freeHand, inspectLift * .78), load, slapWeight * freeHand);

    // Keep each sleeve attached to its articulated wrist.
    rightHand.root.updateMatrix();
    leftHand.root.updateMatrix();
    rightMount.updateMatrix();
    leftMount.updateMatrix();
    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix).applyMatrix4(rightMount.matrix);
    // Lower the elbows as the prop rolls into view. Otherwise its rotation
    // swings the fixed shoulder hints up across the hands.
    shoulderHint.copy(weaponBuild.rightSocket.shoulderHint);
    shoulderHint.y -= fold * .73 + load * .05 - landing * .08;
    shoulderHint.x += .06 * load;
    dorsalDir.set(0, 0, 1).applyQuaternion(rightMount.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix).applyMatrix4(leftMount.matrix);
    shoulderHint.copy(weaponBuild.leftSocket.shoulderHint);
    shoulderHint.x += reach * .145 - release * .13 - inspectLift * .015 - .27;
    shoulderHint.y -= slapWeight * (2 - slapWeight) * .75 + reach * .54 + .08 * impulse + load * .035 - landing * .10;
    shoulderHint.z -= .16 - reach * .08;
    dorsalDir.set(0, 0, 1).applyQuaternion(leftMount.quaternion);
    leftHand.updateSleeve(wristPos, shoulderHint, dorsalDir);
  }

  function artPose() {
    scene.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    return {
      raised: rig.visible,
      handStyle: currentHandStyle,
      weaponStyle: currentWeaponStyle,
      reloadGrip: handoff.state.reach,
      cellExtension: handoff.state.drop,
      rightWrist: rightHand.wristMarker.getWorldPosition(p).toArray(),
      leftWrist: leftHand.wristMarker.getWorldPosition(p).toArray(),
      palm: leftPalmContact.getWorldPosition(p).toArray(),
      cell: cellPalmContact.getWorldPosition(p).toArray(),
    };
  }

  function artGlow(enabled) {
    inlayGlow.value = enabled ? 1 : 0;
  }

  update(0);
  return {
    scene,
    camera,
    rig,
    resize,
    update,
    reset,
    fire,
    flash,
    muzzle,
    inspect,
    cancelInspect,
    setStyles,
    getStyles,
    setLighting,
    artPose,
    artGlow,
    warmupMeshes: [...flare.children, smoke],
  };
}
