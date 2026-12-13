import * as THREE from 'three';
import { createArticulatedHand, HAND_POSES, lerpHandPose } from './viewmodel-hands.js';
import { buildWeaponModel } from './viewmodel-weapons.js';
import { DEFAULT_STYLES } from './viewmodel-styles.js';
import { computeCollinearHipAim, createConicalMuzzleFlash } from './weapon-fx.js';
import { evalKineticReload } from './reload-kinetics.js';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const ramp = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

const HOLSTER_TIME = { rifle: 0.11, sniper: 0.13, knife: 0.10 };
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
      view().update(slice, { ...state, equip: progress, stow, reload: kind === target ? state.reload : 0 });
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
  const puffs = Array.from({ length: 3 }, () => ({ age: smokeLife, origin: new THREE.Vector3(), seed: 0 }));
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
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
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
  rig.add(rightMount, leftMount);

  const reloadGripRotation = new THREE.Quaternion();
  const reloadRotation = new THREE.Quaternion();
  const leftRestRotation = new THREE.Quaternion();
  const boltSlapRotation = new THREE.Quaternion();
  const leftBaseRot = new THREE.Quaternion();
  const palmOffset = new THREE.Vector3();
  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();
  const leftReload = new THREE.Vector3();
  const leftBasePos = new THREE.Vector3();
  const boltSlapPos = new THREE.Vector3();
  const handPoseBuf = {};
  const handPoseSlapBuf = {};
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

    // Right hand: web behind beavertail, palm pressing right-rear of pistol grip, index straight to trigger.
    const rFwd = new THREE.Vector3(-0.24, 0.08, -0.97).normalize();
    const rDors = new THREE.Vector3(0.95, 0.04, 0.30).normalize();
    quatFromForwardAndDorsal(rFwd, rDors, rightMount.quaternion);
    rightMount.position.copy(rs.palmTarget)
      .addScaledVector(_bz, 0.0225)
      .addScaledVector(_by, -0.010)
      .addScaledVector(_bx, -0.002);

    // Left hand: distinct vertical foregrip wrap vs modern handguard C-clamp/cradle.
    if (ls.mode === 'foregrip') {
      leftBasePose = HAND_POSES.gunLeftForegrip;
      const lFwd = new THREE.Vector3(0.30, 0.16, -0.94).normalize();
      const lDors = new THREE.Vector3(-0.92, -0.06, -0.38).normalize();
      quatFromForwardAndDorsal(lFwd, lDors, leftRestRotation);
      leftRest.copy(ls.palmTarget)
        .addScaledVector(_bz, 0.021)
        .addScaledVector(_by, -0.012)
        .addScaledVector(_bx, -0.004);
    } else {
      leftBasePose = HAND_POSES.gunLeftHandguard;
      const lFwd = new THREE.Vector3(0.30, 0.06, -0.95).normalize();
      const lDors = new THREE.Vector3(-0.56, -0.82, -0.08).normalize();
      quatFromForwardAndDorsal(lFwd, lDors, leftRestRotation);
      leftRest.copy(ls.palmTarget)
        .addScaledVector(_bz, 0.0245)
        .addScaledVector(_by, -0.010);
    }
    if (leftHand) leftHand.setPose(leftBasePose);

    // Reload grip orientation (left hand wraps magazine side cleanly below receiver).
    const relFwd = new THREE.Vector3(0.28, 0.24, -0.93).normalize();
    const relDors = new THREE.Vector3(-0.92, -0.18, -0.34).normalize();
    quatFromForwardAndDorsal(relFwd, relDors, reloadGripRotation);

    // Beat 5 bolt-release palm slap orientation (open palm facing +X onto left receiver flank).
    const slapFwd = new THREE.Vector3(0.18, 0.62, -0.76).normalize();
    const slapDors = new THREE.Vector3(-0.96, 0.14, -0.24).normalize();
    quatFromForwardAndDorsal(slapFwd, slapDors, boltSlapRotation);
  }

  function rebuildWeapon(style) {
    if (weaponBuild) {
      rig.remove(weaponBuild.body);
      weaponBuild.dispose?.();
    }
    currentWeaponStyle = style;
    weaponBuild = buildWeaponModel(kind, style, clock);
    rig.add(weaponBuild.body);
    cell = weaponBuild.cell;
    cellRest.copy(weaponBuild.cellRest);
    cellPalmContact = new THREE.Object3D();
    cellPalmContact.name = 'CellPalmContact';
    cellPalmContact.position.copy(weaponBuild.reloadSocket.palmContact);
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
    if (rightHand) {
      rightMount.remove(rightHand.root);
      rig.remove(rightHand.sleeve);
    }
    if (leftHand) {
      leftMount.remove(leftHand.root);
      rig.remove(leftHand.sleeve);
    }
    currentHandStyle = style;
    rightHand = createArticulatedHand({ side: 'right', style, clock, sleeveParent: rig });
    leftHand = createArticulatedHand({ side: 'left', style, clock, sleeveParent: rig });
    rightHand.setPose(HAND_POSES.gunRight);
    leftHand.setPose(leftBasePose);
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
      const { x, y, z } = puff.origin;
      puffScale.set(0.08 + 0.12 * drift, 0.12 + 0.14 * drift, 1);
      puffMatrix.makeRotationZ(-0.30 + puff.seed * 0.36).scale(puffScale).setPosition(
        x + 0.03 + (0.02 + puff.seed * 0.05) * drift,
        y + 0.04 + 0.11 * drift,
        z - 0.10 - 0.22 * drift,
      );
      smoke.setMatrixAt(count, puffMatrix);
      smokeData.setXYZ(count++, age, puff.seed, opacity);
    }
    smoke.visible = count > 0;
    smoke.count = count;
    if (count) smoke.instanceMatrix.needsUpdate = smokeData.needsUpdate = true;
  }

  let kick = 0, kickVelocity = 0, phase = 0;
  let flashAge = 1, flashLife = 0.078, falloff = 1.22, sprayHeat = 0;
  let freshFlash = false;
  let stride = 0, run = 0, sightBlend = 0, swayX = 0, swayY = 0, raised = 1, lower = 0;
  let fold = 0, drop = 0, reach = 0, magSwapArc = 0, slapWeight = 0, slapStrike = 0, boltKick = 0;
  let reloadRigX = 0, reloadRigY = 0, reloadRigZ = 0, reloadRigPitch = 0, reloadRigYaw = 0, reloadRigRoll = 0;
  let inspectTimer = 0;
  let aspect = camera.aspect;

  function resize(nextAspect) {
    if (!Number.isFinite(nextAspect) || nextAspect <= 0) return;
    camera.aspect = aspect = smokeAspect.value = nextAspect;
    camera.updateProjectionMatrix();
  }

  function drawFlash(dt = 0) {
    if (!rig.visible) {
      flare.visible = false;
      muzzleLight.intensity = 0;
      return;
    }
    const age = Math.min(1, flashAge / flashLife);
    const energy = age < 1 ? Math.pow(1 - age, falloff) : 0;
    flashTime.value = age;
    flashEnergy.value = energy;
    coneFlash.updateVisual(age, energy, dt, {
      baseLength: sniper ? 1.30 : 1.14,
      baseRadius: sniper ? 1.04 : 0.94,
    });
    muzzleLight.intensity = age < 1 ? Math.pow(1 - age, 2.2) * (sniper ? 3.8 : 3.2 + sprayHeat * 0.5) : 0;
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
    drawFlash(0);
    drawSmoke(0);
  }

  function fire() {
    inspectTimer = 0;
    kick = Math.min(kick + (sniper ? 0.44 : 0.28), 1);
    kickVelocity = Math.min(kickVelocity + (sniper ? 13.5 : 10.6), 16);
    weaponBuild?.triggerOverload?.(sniper ? 1.0 : 0.72);
    flash();
  }

  function inspect() {
    inspectTimer = inspectTimer > 0 ? 0 : INSPECT_DURATION;
    return inspectTimer > 0;
  }

  function cancelInspect() {
    inspectTimer = 0;
  }

  function muzzle(out = new THREE.Vector3()) {
    return nozzle.getWorldPosition(out);
  }

  function reset() {
    kick = kickVelocity = stride = run = sightBlend = swayX = swayY = lower = 0;
    fold = drop = reach = magSwapArc = slapWeight = slapStrike = boltKick = 0;
    reloadRigX = reloadRigY = reloadRigZ = reloadRigPitch = reloadRigYaw = reloadRigRoll = 0;
    inspectTimer = sprayHeat = 0;
    raised = 1;
    freshFlash = false;
    flashAge = flashLife;
    coneFlash.resetSparks();
    drawFlash(0);
    drawSmoke(0, true);
  }

  function setStyles({ hand, weapon } = {}) {
    const changeWeapon = weapon && weapon !== currentWeaponStyle;
    const changeHand = hand && hand !== currentHandStyle;
    if (changeWeapon) rebuildWeapon(weapon);
    if (changeHand) rebuildHands(hand);
    if (changeWeapon || changeHand) poseHands();
  }

  function getStyles() {
    return { hand: currentHandStyle, weapon: currentWeaponStyle };
  }

  function setLighting(district = 'cyber') {
    const cyber = district !== 'harbor';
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

    if (aim || sprinting || reload > 0 || equip < 0.98) inspectTimer = 0;
    if (inspectTimer > 0) inspectTimer = Math.max(0, inspectTimer - dt);

    const move = clamp(moving, 0, 1);
    const dampVal = (value, to, response) => mix(value, to, 1 - Math.exp(-response * dt));
    stride = dampVal(stride, grounded ? move : 0, 13);
    run = dampVal(run, sprinting && grounded ? move : 0, 9);
    sightBlend = dampVal(sightBlend, aim && !sprinting && !reload ? 1 : 0, 13);
    raised = dampVal(raised, clamp(raise, 0, 1), 11);
    lower = dampVal(lower, grounded ? 0 : 1, 8);
    swayX = dampVal(swayX, clamp(lookX * 0.0014, -0.060, 0.060), 16);
    swayY = dampVal(swayY, clamp(lookY * 0.0012, -0.046, 0.046), 16);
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

    if (reload > 0) {
      const k = evalKineticReload(reload, {
        isBullpup: !sniper && currentWeaponStyle === 'shadow',
        isSniper: sniper,
      });
      fold = k.cant;
      reach = k.reach;
      drop = k.drop;
      magSwapArc = k.magSwapArc;
      slapWeight = k.slapWeight;
      slapStrike = k.slapStrike;
      boltKick = k.boltKick;
      reloadRigX = k.rigX;
      reloadRigY = k.rigY;
      reloadRigZ = k.rigZ;
      reloadRigPitch = k.rigPitch;
      reloadRigYaw = k.rigYaw;
      reloadRigRoll = k.rigRoll;
    } else {
      // A cancelled reload still reseats the cell before the support hand lets go.
      const snapZero = (v) => (Math.abs(v) < 1e-5 ? 0 : v);
      fold = snapZero(dampVal(fold, 0, 18));
      drop = Math.max(0, drop - dt * 10);
      if (!drop) reach = Math.max(0, reach - dt * 12);
      magSwapArc = snapZero(dampVal(magSwapArc, 0, 18));
      slapWeight = snapZero(dampVal(slapWeight, 0, 20));
      slapStrike = snapZero(dampVal(slapStrike, 0, 20));
      boltKick = snapZero(dampVal(boltKick, 0, 22));
      reloadRigX = snapZero(dampVal(reloadRigX, 0, 18));
      reloadRigY = snapZero(dampVal(reloadRigY, 0, 18));
      reloadRigZ = snapZero(dampVal(reloadRigZ, 0, 18));
      reloadRigPitch = snapZero(dampVal(reloadRigPitch, 0, 18));
      reloadRigYaw = snapZero(dampVal(reloadRigYaw, 0, 18));
      reloadRigRoll = snapZero(dampVal(reloadRigRoll, 0, 18));
    }

    poseHands();

    // Smooth weapon showcase tilt during inspect (F key).
    const insT = inspectTimer > 0 ? 1 - inspectTimer / INSPECT_DURATION : 0;
    const insEnv = inspectTimer > 0 ? ramp(0, 0.18, insT) * (1 - ramp(0.80, 1.0, insT)) : 0;
    const insRoll = insEnv * (-0.52 + Math.sin(insT * Math.PI * 2) * 0.18);
    const insYaw = insEnv * (0.46 + Math.sin(insT * Math.PI) * 0.16);
    const insPitch = insEnv * 0.12;

    const hipX = (sniper ? 0.365 : 0.315) * clamp(aspect / 1.45, 0.58, 1.06);
    const hipY = sniper ? -0.360 : -0.308;
    const hipZ = sniper ? -0.845 : -0.785;
    const collinearAim = sniper ? null : computeCollinearHipAim(hipX, hipY, hipZ, nozzle.position.y, rigScale, 3.6);
    const hipPitch = sniper ? 0.035 : collinearAim.pitch;
    const hipYaw = sniper ? 0.168 : collinearAim.yaw;

    const motion = (1 - sightBlend * 0.82) * stride;
    const draw = (1 - clamp(equip, 0, 1)) ** 2.6;
    const belowFrame = (1 - clamp(equip / 0.25, 0, 1)) ** 3;
    const settle = Math.sin(Math.PI * ramp(0.62, 1, equip));
    const sin = Math.sin(phase);
    const bob = Math.cos(phase * 2);

    rig.position.set(
      mix(hipX, 0, sightBlend) + reloadRigX - insEnv * 0.11 + motion * sin * 0.009 - swayX * (0.28 - sightBlend * 0.21) + run * 0.045 + draw * 0.10 + stow * 0.13,
      mix(hipY, -sightY * rigScale, sightBlend) + reloadRigY + insEnv * 0.045 + motion * bob * 0.005 + Math.sin(phase * 0.57) * 0.002 * (1 - sightBlend)
        - (1 - raised) * 0.66 - run * 0.043 - lower * 0.016 - swayY * 0.28 - draw * 0.26 - belowFrame * 0.38 - stow * 0.70 + settle * 0.010,
      mix(hipZ, -0.725, sightBlend) + reloadRigZ + insEnv * 0.10 + kick * 0.086 + run * 0.032 + draw * 0.12 + stow * 0.07,
    );
    rig.rotation.set(
      mix(hipPitch, 0, sightBlend) + reloadRigPitch + insPitch + kick * 0.105 - swayY * 0.64 - run * 0.095 - (1 - raised) * 0.43 - draw * 0.19 - belowFrame * 0.15 - stow * 0.29 + settle * 0.026,
      mix(hipYaw, 0, sightBlend) + reloadRigYaw + insYaw + swayX * (1.1 - sightBlend * 0.7) + run * 0.20 + draw * 0.17 + stow * 0.15,
      mix(-0.042, 0, sightBlend) + reloadRigRoll + insRoll + motion * sin * 0.013 - swayX * 0.33 + run * 0.13 + draw * 0.30 + stow * 0.18,
    );

    rig.visible = raised > 0.035 && equip > 0 && stow < 1;
    drawFlash(sparkDt);
    drawSmoke(dt, stow >= 1, 1 - ramp(0.05, 0.88, stow));
  }

  function poseHands() {
    const socket = weaponBuild.reloadSocket;
    cell.position.copy(cellRest).addScaledVector(socket.dropOffset, drop);
    cell.position.x += magSwapArc * 0.048;
    cell.position.z -= magSwapArc * 0.028;
    cell.rotation.z = drop * socket.pullTiltZ + magSwapArc * 0.16;
    if (weaponBuild.chargingHandle) weaponBuild.chargingHandle.position.z = boltKick;

    // Align the two actual surfaces in rig space throughout the pull, tilt, and reseat.
    reloadRotation.copy(cell.quaternion).multiply(reloadGripRotation);
    palmOffset.copy(leftPalmContact.position).applyQuaternion(reloadRotation);
    leftReload.copy(cellPalmContact.position).applyQuaternion(cell.quaternion).add(cell.position).sub(palmOffset);
    leftBasePos.copy(leftRest).lerp(leftReload, reach);
    leftBaseRot.copy(leftRestRotation).slerp(reloadRotation, reach);
    lerpHandPose(leftBasePose, HAND_POSES.gunReload, reach, handPoseBuf);

    // Beat 5: crisp left-hand bolt-release / charging-handle palm slap (only once magazine is seated).
    if (slapWeight > 1e-4 && drop === 0) {
      const target = weaponBuild.boltSlapTarget;
      const windX = slapStrike < 0 ? slapStrike * 0.11 : -0.026 * (1 - slapStrike);
      boltSlapPos.set(
        (target ? target.x : -0.084) + windX,
        (target ? target.y : 0.032) - 0.006,
        (target ? target.z : -0.14) + boltKick * 0.65,
      );
      leftMount.position.copy(leftBasePos).lerp(boltSlapPos, slapWeight);
      leftMount.quaternion.copy(leftBaseRot).slerp(boltSlapRotation, slapWeight);
      leftHand.setPose(lerpHandPose(handPoseBuf, HAND_POSES.gunBoltSlap, slapWeight, handPoseSlapBuf));
    } else {
      leftMount.position.copy(leftBasePos);
      leftMount.quaternion.copy(leftBaseRot);
      leftHand.setPose(handPoseBuf);
    }

    // Keep each sleeve attached to its articulated wrist.
    rightHand.root.updateMatrix();
    leftHand.root.updateMatrix();
    rightMount.updateMatrix();
    leftMount.updateMatrix();
    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix).applyMatrix4(rightMount.matrix);
    shoulderHint.copy(weaponBuild.rightSocket.shoulderHint);
    dorsalDir.set(0, 0, 1).applyQuaternion(rightMount.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix).applyMatrix4(leftMount.matrix);
    shoulderHint.copy(weaponBuild.leftSocket.shoulderHint);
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
      reloadGrip: reach,
      cellExtension: drop,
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
  };
}
