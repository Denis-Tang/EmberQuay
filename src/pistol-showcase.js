import * as THREE from 'three';
import { buildPistolModel, PISTOL_SIGHT_HEIGHT } from './pistol-models.js';
import { createArticulatedHand, HAND_POSES } from './viewmodel-hands.js';
import { normalizeStyles, STYLE_IDS } from './viewmodel-styles.js';
import { createConicalMuzzleFlash, disposeObject3D } from './weapon-fx.js';
import { computeViewmodelFraming } from './adaptive-viewport.js';

const INSPECT_DURATION = 2.6;
const { clamp, damp, smoothstep } = THREE.MathUtils;

const shots = {
  tactical: { color: 0xff6514, core: 0xffefba, duration: .062, fpsDuration: .112, scale: .23, light: .0032, sparks: 3 },
  luminous: { color: 0x218aff, core: 0xe5faff, duration: .067, fpsDuration: .116, scale: .22, light: .0036, sparks: 2 },
  shadow: { color: 0xf67b36, core: 0xffddab, duration: .040, fpsDuration: .082, scale: .085, light: .00048, sparks: 0 },
};
const SHOT_FRAME = 1 / 120;
const SMOKE_LIFE = .24;

// A soft cross-section facing the viewer keeps the hot gas visible when the
// barrel hides the axial plume. It is depth-tested against the front sight.
function createGasBloom(age, energy, seed, tint) {
  const bloom = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { age, energy, seed, tint, radius: { value: 0 }, ads: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 plume;
      uniform float radius;
      void main() {
        plume = uv * 2. - 1.;
        vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
        center.xy += plume * radius;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `varying vec2 plume;
      uniform float age, energy, seed, ads;
      uniform vec3 tint;
      void main() {
        vec2 p = plume;
        float r = length(p);
        float a = atan(p.y, p.x + .00001) + seed;
        float edge = .51 + .11*sin(5.*a + 4.*age) + .09*sin(3.*a - 6.*age)
                   + .04*sin(11.*a + 13.*r - 5.*age);
        float gas = 1. - smoothstep(.06, edge, r);
        float halo = (1. - smoothstep(.08, 1., r)) * .18;
        // Short lateral gas jets stay visible beside the sight, not over the target.
        vec2 lateral = vec2(abs(p.x), p.y - .17 * abs(p.x) + .04 * sin(seed + 9. * p.x));
        float jet = ads * (1. - smoothstep(.28, .92, length(lateral * vec2(1., 4.))));
        gas = max(gas, jet);
        float hot = max(1. - smoothstep(.03, .32, r), .68 * jet);
        vec3 color = mix(tint, vec3(1.,.95,.81), hot);
        gl_FragColor = vec4(color, energy * (gas + halo));
        #include <colorspace_fragment>
      }`,
  }));
  bloom.name = 'PistolGasBloom';
  bloom.visible = false;
  bloom.renderOrder = 5;
  return bloom;
}

function createAfterSmoke(seed) {
  const smoke = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { age: { value: 0 }, seed }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 field;
      uniform float age;
      void main() {
        field = uv * 2.0 - 1.0;
        vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
        center.xy += position.xy * vec2(.035 + age * .066, .042 + age * .082);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `varying vec2 field;
      uniform float age, seed;
      void main() {
        vec2 p = field;
        p.x += .16 * sin(p.y * 6.0 - age * 4.0 + seed) + .09 * sin(p.y * 13.0 + seed);
        float plume = exp(-dot(p * vec2(5., 2.), p));
        float wisp = .6 + .4 * sin(12. * p.x + 3. * p.y - 4. * age);
        float fade = smoothstep(.04, .23, age) * (1. - smoothstep(.25, 1., age));
        float edge = 1. - smoothstep(.6, 1., length(field));
        gl_FragColor = vec4(vec3(.46,.50,.53), .28 * edge * fade * wisp * plume);
        #include <colorspace_fragment>
      }`,
  }));
  smoke.name = 'PistolAfterSmoke';
  smoke.visible = false;
  return smoke;
}

// Shared FPS rig. The Armory can also center it for its external turntable camera.
export function createPistolShowcase(styles) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, .015, 14);
  let framing = computeViewmodelFraming('pistol', camera.aspect);
  const rig = new THREE.Group();
  rig.name = 'pistol viewmodel';
  const glove = new THREE.Group();
  rig.add(glove);
  const sky = new THREE.HemisphereLight(0xd8ecff, 0x62566e, 1.65);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.3);
  key.position.set(-2, 3, 1);
  const rim = new THREE.DirectionalLight(0x79dfff, 1.65);
  rim.position.set(2, 1, -2);
  scene.add(rig, sky, key, rim);
  const clock = { value: 0 };
  const flowClock = { value: 0 };
  let flowSpeed = 1, flowEnabled = true;
  const center = new THREE.Vector3();
  const gripCenter = new THREE.Vector3(0, -.047, -.039);
  const magRest = new THREE.Vector3();
  let body, slide, magazine, nozzle, slideRest, wrist, weaponStyle, handStyle;
  let shot = 1, recoiling = false, shotSpeed = 1, advance = 0, shotIndex = 0;
  let aimWeight = 0, inspectWeight = 0, inspectTimer = 0;
  let stride = 0, run = 0, phase = 0, raised = 1, airborne = 0, swayX = 0, swayY = 0;
  let inOrbit = false, aiming = false;
  const flashTime = { value: 1 }, flashEnergy = { value: 0 }, flashSeed = { value: 0 };
  const flashInnerColor = { value: new THREE.Color() }, flashOuterColor = { value: new THREE.Color() };
  const flash = createConicalMuzzleFlash({ compact: true, flashTime, flashEnergy, flashSeed, flashInnerColor, flashOuterColor });
  const bloom = createGasBloom(flashTime, flashEnergy, flashSeed, flashOuterColor);
  const spill = new THREE.PointLight(0xffffff, 0, .19);
  spill.position.set(0, .012, -.022);
  const smoke = createAfterSmoke(flashSeed);
  const origin = new THREE.Vector3(), direction = new THREE.Vector3();
  scene.add(smoke);
  const warmupMeshes = [...flash.group.children, bloom, smoke];

  function clearShot() {
    shot = 1;
    advance = 0;
    recoiling = false;
    flashTime.value = 1;
    flashEnergy.value = 0;
    flash.resetSparks();
    flash.group.visible = smoke.visible = bloom.visible = false;
    spill.intensity = 0;
    slide.position.z = slideRest;
  }

  function muzzle(out = new THREE.Vector3()) {
    return nozzle.getWorldPosition(out);
  }

  function startShot(kick) {
    if (!rig.visible) return;
    shot = 0;
    advance = 0;
    recoiling = kick;
    flashSeed.value = (++shotIndex * 2.39996323) % (2 * Math.PI);
    flash.ignite({ style: weaponStyle });
    flash.setCoaxialRoll();
    if (!shots[weaponStyle].sparks) flash.resetSparks();
    // Let smoke drift from the actual shot position rather than following recoil.
    muzzle(origin);
    nozzle.getWorldDirection(direction).negate();
    updateShot(0, inOrbit, aiming);
  }

  function fire() {
    cancelInspect();
    startShot(true);
  }

  function updateShot(dt, isOrbit, aim) {
    if (shot >= SMOKE_LIFE) return;
    const spec = shots[weaponStyle];
    // Always show the ignition even on a long first frame.
    const delta = advance || (shot === 0 ? Math.min(dt * shotSpeed, 1 / 60) : dt * shotSpeed);
    advance = 0;
    shot += delta;
    // Looking down the bore foreshortens the flame. Spread it radially, not just
    // lengthwise, and keep a colored body through the recoil peak. ADS stays compact.
    const boost = isOrbit ? 0 : 1 - .64 * Math.max(aimWeight, Number(aim));
    const radius = spec.scale * (1 + boost * (weaponStyle === 'shadow' ? 2.8 : 1.25));
    flash.group.scale.set(radius, radius, spec.scale * (1 + .85 * boost));
    const progress = Math.min(shot / (isOrbit ? spec.duration : spec.fpsDuration), 1);
    const age = flashTime.value = isOrbit ? progress : progress * (.38 + .62 * progress);
    const energy = flashEnergy.value = .8 * (1 - THREE.MathUtils.smoothstep(age, .08 + .22 * boost, 1));
    flash.updateVisual(age, energy, delta, { baseLength: .42, baseRadius: 1.45 });
    // In FPS the stretched sparks read as white floating lines after the plume dies.
    flash.sparkMesh.visible = isOrbit && flash.sparkMesh.visible;
    if (!isOrbit) {
      // Replace the shell seen edge-on with soft gas, retaining the hot axial core.
      flash.group.visible = energy > .002;
      flash.outerCone.visible = false;
      for (const jet of flash.sideCones) jet.visible = false;
    }
    bloom.visible = !isOrbit && energy > .002;
    // The sight occludes the center of the gas disc in ADS. Keep a narrow rim
    // beyond the slide instead of pushing the flare above the point of aim.
    bloom.material.uniforms.ads.value = Math.max(aimWeight, Number(aim));
    bloom.material.uniforms.radius.value = (weaponStyle === 'shadow' ? .047 : .079) * (.76 + .24 * boost) *
      (.78 + .3 * Math.sin(age * Math.PI));
    flash.shockRing.visible = false;
    spill.intensity = spec.light * (1 + boost) * energy * energy;
    const t = shot / SMOKE_LIFE;
    smoke.visible = t > .04 && t < 1;
    smoke.material.uniforms.age.value = t;
    smoke.position.copy(origin).addScaledVector(direction, .009 + .04 * t);
    smoke.position.y += .042 * t * t;
  }

  function setStyles({ pistol, hand } = {}) {
    if (STYLE_IDS.includes(pistol) && weaponStyle !== pistol) {
      if (body) {
        nozzle.remove(flash.group, spill, bloom);
        rig.remove(body);
        disposeObject3D(body);
      }
      body = buildPistolModel(pistol, flowClock);
      // Measure before parenting: the previous style may still be tilted or in FPS pose.
      new THREE.Box3().setFromObject(body).getCenter(center);
      rig.add(body);
      slide = body.getObjectByName('Slide');
      slideRest = slide.position.z;
      magazine = body.getObjectByName('Magazine');
      magRest.copy(magazine.position);
      const spec = shots[pistol];
      flashOuterColor.value.setHex(spec.color);
      flashInnerColor.value.setHex(spec.core);
      flash.group.scale.setScalar(spec.scale);
      flash.sparkMesh.count = spec.sparks;
      spill.color.setHex(spec.color);
      nozzle = body.getObjectByName('Muzzle');
      bloom.position.z = pistol === 'shadow' ? -.014 : -.035;
      nozzle.add(flash.group, spill, bloom);
      weaponStyle = pistol;
      clearShot();
    }
    if (STYLE_IDS.includes(hand) && handStyle !== hand) {
      disposeObject3D(glove);
      glove.clear();
      const palm = createArticulatedHand({ side: 'right', style: hand, clock, sleeveParent: glove, extendForearm: true });
      // A shorter reach than the rifle: the index wraps inside the guard while
      // the middle finger braces below it, not through the same opening.
      palm.setPose({ ...HAND_POSES.gunRight, Index: { mcp: -.20, pip: 1.316, dip: .493, splay: .153 } });
      const mount = new THREE.Group();
      mount.scale.setScalar(.88);
      mount.position.set(.034, -.087, .032);
      const forward = new THREE.Vector3(-.16, .10, -.97).normalize();
      const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(.95, .04, .30)).normalize();
      const dorsal = new THREE.Vector3().crossVectors(side, forward);
      mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, forward, dorsal));
      mount.add(palm.root);
      glove.add(mount);
      wrist = palm.wristMarker;
      palm.updateSleeve(glove.worldToLocal(wrist.getWorldPosition(new THREE.Vector3())), new THREE.Vector3(.16, -.22, .32), dorsal);
      handStyle = hand;
    }
  }

  function cancelInspect() { inspectTimer = 0; }

  function inspect() {
    inspectTimer = inspectTimer > 0 ? 0 : INSPECT_DURATION;
    return inspectTimer > 0;
  }

  function update(dt, {
    isOrbit = false, showGrip = false, inspecting,
    moving = 0, sprinting = false, grounded = true, aim = false,
    lookX = 0, lookY = 0, raise = 1, reload = 0, equip = 1, stow = 0,
  } = {}) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    clock.value = (clock.value + dt) % 60;
    if (flowEnabled) flowClock.value += dt * flowSpeed;
    inOrbit = isOrbit;
    const transitioning = equip < .98 || stow > 0;
    const lowered = raise < .5;
    aiming = Boolean(aim && !sprinting && !reload && !transitioning && !lowered);
    const inspectBlocked = aiming || sprinting || reload > 0 || transitioning || lowered;
    if (inspectBlocked || inspecting === false) cancelInspect();
    inspectTimer = Math.max(0, inspectTimer - dt);
    const active = !inspectBlocked && (inspecting ?? (inspectTimer > 0));
    if ((reload > 0 || active || transitioning || lowered) && shot < SMOKE_LIFE) clearShot();
    updateShot(dt, isOrbit, aiming);
    const kick = recoiling ? smoothstep(shot, 0, .035) * (1 - smoothstep(shot, .035, .16)) : 0;
    const swap = Math.sin(Math.PI * clamp(reload, 0, 1)) ** 2;
    slide.position.z = slideRest + .018 * kick;
    magazine.position.copy(magRest);
    magazine.position.y -= .114 * swap;
    magazine.position.z += .027 * swap;
    aimWeight = damp(aimWeight, Number(aiming), 17, dt);
    inspectWeight = damp(inspectWeight, Number(active), 9, dt);
    raised = damp(raised, clamp(raise, 0, 1), 11, dt);
    rig.visible = raised > .035 && equip > 0 && stow < 1;
    glove.visible = !isOrbit || showGrip;
    if (isOrbit) {
      rig.rotation.set(.09 * kick, -.68 * aimWeight, -.32 * swap + .6 * inspectWeight);
      rig.position.copy(showGrip ? gripCenter : center).negate().applyQuaternion(rig.quaternion);
      return;
    }

    const move = grounded ? clamp(moving, 0, 1) : 0;
    stride = damp(stride, move, 13, dt);
    run = damp(run, sprinting ? move : 0, 9, dt);
    airborne = damp(airborne, grounded ? 0 : 1, 8, dt);
    swayX = damp(swayX, clamp(lookX, -36, 36) * .002, 16, dt);
    swayY = damp(swayY, clamp(lookY, -32, 32) * .002, 16, dt);
    phase += dt * (5.2 + run * 3.3);
    const hip = 1 - aimWeight;
    const motion = stride * (1 - .86 * aimWeight);
    const step = motion * Math.sin(phase);
    const bob = motion * Math.cos(phase * 2);
    const drawProgress = clamp(equip, 0, 1);
    const draw = (1 - drawProgress) ** 2.4;
    const belowFrame = (1 - clamp(drawProgress / .24, 0, 1)) ** 2;
    const drop = 1 - raised;
    const sight = PISTOL_SIGHT_HEIGHT[weaponStyle];
    const narrow = framing.hipXScale;
    rig.position.set((.103 * hip - .025 * inspectWeight + .007 * step + .034 * run + .061 * draw + .075 * stow) * narrow,
      -.093 * hip - sight * aimWeight + .064 * inspectWeight + .021 * swap + .005 * bob
        - .038 * run - .018 * airborne - .17 * draw - .19 * belowFrame - .40 * stow - .38 * drop,
      -.326 - framing.zPullback * hip + .025 * kick - .042 * swap + .025 * run + .030 * draw + .028 * stow);
    rig.rotation.set(.085 * hip + .15 * kick + .23 * swap - swayY * hip
        + .016 * bob - .20 * run - .30 * draw - .23 * stow - .32 * drop,
      .19 * hip + 1.02 * inspectWeight - swayX * hip + .21 * run + .24 * draw + .16 * stow,
      -.055 * hip - .55 * swap + .31 * inspectWeight + .027 * step + .13 * run + .31 * draw + .28 * stow, 'YXZ');
  }

  function reset() {
    clearShot();
    cancelInspect();
    aimWeight = inspectWeight = stride = run = phase = airborne = swayX = swayY = 0;
    raised = 1;
    update(0);
  }

  setStyles(normalizeStyles(styles));
  reset();
  return {
    scene, camera, rig, warmupMeshes, setStyles, update, reset, inspect, cancelInspect, fire, muzzle,
    flash() { startShot(false); },
    getStyles() { return { hand: handStyle, weapon: weaponStyle }; },
    artPose() {
      return { raised: rig.visible, handStyle, weaponStyle, inspecting: inspectTimer > 0,
        cellExtension: magRest.y - magazine.position.y, rightWrist: wrist.getWorldPosition(new THREE.Vector3()).toArray() };
    },
    // Keep the authored finishes lit, but pause their flow independently of the Armory speed slider.
    artGlow(enabled) { flowEnabled = Boolean(enabled); },
    setFlowSpeed(speed) { flowSpeed = speed; },
    resize(aspect) {
      if (!Number.isFinite(aspect) || aspect <= 0) return;
      framing = computeViewmodelFraming('pistol', aspect);
      camera.aspect = aspect;
      camera.fov = framing.fov;
      camera.updateProjectionMatrix();
    },
    setLighting(mode = 'cyber') {
      const warm = mode !== 'cyber' && mode !== 'arcade';
      sky.groundColor.setHex(warm ? 0xa78f76 : 0x62566e);
      rim.color.setHex(warm ? 0xffd7a8 : 0x79dfff);
    },
    setShotSpeed(speed) { shotSpeed = speed; },
    stepShot() {
      shotSpeed = 0;
      if (shot >= SMOKE_LIFE) fire();
      advance += SHOT_FRAME;
    },
  };
}
