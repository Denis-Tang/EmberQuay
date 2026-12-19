import * as THREE from 'three';
import { createKnifeViewmodel } from './knife-viewmodel.js';
import { createPistolShowcase } from './pistol-showcase.js';
import { LAN_WEAPONS } from './lan-movement.js';
import { createViewmodel } from './viewmodel.js';
import { createArticulatedHand, HAND_POSES, lerpHandPose } from './viewmodel-hands.js';
import {
  STYLE_CATALOG,
  STYLE_PRESETS,
  getStyleMeta,
  loadStyles,
  normalizeStyles,
  saveStyles,
} from './viewmodel-styles.js';
import { SCOPE_META, createScopeOverlay } from './scope-designs.js';

const { clamp, damp } = THREE.MathUtils;

const CATEGORY_LABELS = {
  knife: '蝴蝶刀',
  pistol: '副武器 · 手枪',
  rifle: '未来步枪',
  sniper: '未来狙击枪',
  hands: '双手特写',
};

const ORBIT_PRESETS = {
  knife:  { yaw: -0.46, pitch: 0.22, dist: 0.64, minDist: 0.28, maxDist: 1.40, pedestalY: -0.34 },
  pistol: { yaw: -1.27, pitch: 0.16, dist: 0.40, minDist: 0.16, maxDist: 1.10, pedestalY: -0.19 },
  rifle:  { yaw: -0.96, pitch: 0.16, dist: 1.48, minDist: 0.58, maxDist: 2.90, pedestalY: -0.44 },
  sniper: { yaw: -1.04, pitch: 0.14, dist: 2.08, minDist: 0.78, maxDist: 3.60, pedestalY: -0.50 },
  hands:  { yaw:  0.00, pitch: 0.24, dist: 0.62, minDist: 0.30, maxDist: 1.35, pedestalY: -0.32 },
};

const gunActions = [
  { id: 'fire', label: '开火光效', key: '左键/Space' },
  { id: 'aim', label: '瞄准姿态', key: '右键/V', toggle: true },
  { id: 'reload', label: '换弹动画', key: 'R' },
  { id: 'inspect', label: '检视武器', key: 'F', toggle: true },
];

const ACTION_CONFIG = {
  knife: [
    { id: 'draw', label: '切刀甩出', key: '3' },
    { id: 'inspect', label: '检视连续转刀', key: 'F', toggle: true },
    { id: 'slash', label: '轻挥连击', key: '左键/J' },
    { id: 'heavy', label: '爆发重刺', key: '右键/K' },
  ],
  rifle: gunActions,
  pistol: gunActions,
  sniper: [
    { id: 'scope', label: '开镜效果预览', key: '右键/Z', toggle: true, featured: true },
    { id: 'fire', label: '开火光效', key: '左键/Space' },
    { id: 'aim', label: '举枪姿态', key: 'V', toggle: true },
    { id: 'reload', label: '换弹动画', key: 'R' },
    { id: 'inspect', label: '检视武器', key: 'F', toggle: true },
  ],
  hands: [
    { id: 'pose:relaxed', label: '自然备战', key: '1', pose: 'relaxed' },
    { id: 'pose:knifeGrip', label: '握刀手势', key: '2', pose: 'knifeGrip' },
    { id: 'pose:knifePinch', label: '甩刀张指', key: '3', pose: 'knifePinch' },
    { id: 'pose:knifeSplay', label: '转刀舒展', key: '4', pose: 'knifeSplay' },
    { id: 'pose:gunRight', label: '持枪握姿', key: '5', pose: 'gunRight' },
  ],
};

// ---------------------------------------------------------------------------
// Studio Backdrop Scene (Reflective Cyber Floor + Sky Dome + Orbit Pedestal)
// ---------------------------------------------------------------------------
function createStudioBackdrop() {
  const scene = new THREE.Scene();
  const uTime = { value: 0 };
  const uHarbor = { value: 0 };
  const uOrbit = { value: 0 };

  // Procedural studio sky dome with smooth cyber <-> harbor gradient & neon pillars.
  const skyGeo = new THREE.SphereGeometry(26, 36, 22);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime, uHarbor },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime, uHarbor;

      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        float horizon = exp(-abs(vDir.y + 0.02) * 5.8);

        // Night Tide cyber rainy studio backdrop.
        vec3 cyberLow = vec3(0.022, 0.036, 0.062);
        vec3 cyberMid = vec3(0.044, 0.088, 0.148);
        vec3 cyberTop = vec3(0.024, 0.045, 0.084);
        vec3 cyberSky = mix(cyberLow, cyberMid, smoothstep(0.28, 0.54, h));
        cyberSky = mix(cyberSky, cyberTop, smoothstep(0.56, 0.94, h));

        float az = atan(vDir.z, vDir.x);
        float pillarA = exp(-pow(sin(az * 2.0 + 0.45), 2.0) * 26.0) * smoothstep(-0.18, 0.35, vDir.y) * (1.0 - smoothstep(0.32, 0.80, vDir.y));
        float pillarB = exp(-pow(sin(az * 2.0 - 1.05), 2.0) * 32.0) * smoothstep(-0.15, 0.26, vDir.y) * (1.0 - smoothstep(0.25, 0.72, vDir.y));
        float pulse = 0.85 + 0.15 * sin(uTime * 1.4 + az * 3.0);
        cyberSky += vec3(0.06, 0.44, 0.58) * pillarA * 0.44 * pulse;
        cyberSky += vec3(0.46, 0.10, 0.28) * pillarB * 0.28;
        cyberSky += vec3(0.08, 0.24, 0.34) * horizon * 0.42;

        // Ember Quay sunlit coastal studio backdrop.
        vec3 harborLow = vec3(0.11, 0.10, 0.095);
        vec3 harborMid = vec3(0.24, 0.33, 0.42);
        vec3 harborTop = vec3(0.10, 0.18, 0.28);
        vec3 harborSky = mix(harborLow, harborMid, smoothstep(0.26, 0.52, h));
        harborSky = mix(harborSky, harborTop, smoothstep(0.54, 0.95, h));
        float sunGlow = pow(max(0.0, dot(normalize(vDir), normalize(vec3(-0.55, 0.28, -0.78)))), 6.0);
        harborSky += vec3(0.95, 0.64, 0.36) * (horizon * 0.42 + sunGlow * 0.48);

        vec3 col = mix(cyberSky, harborSky, uHarbor);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // Reflective studio floor grid (wet neon reflection in Cyber mode, sunlit slate terrace in Harbor mode).
  const floorGeo = new THREE.PlaneGeometry(24, 24);
  const floorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uHarbor, uOrbit },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime, uHarbor, uOrbit;

      float gridLine(vec2 coord, float scale, float width) {
        vec2 g = abs(fract(coord * scale - 0.5) - 0.5) / max(fwidth(coord * scale) * max(width, 0.001), vec2(0.001));
        return 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);
      }

      void main() {
        vec2 p = vWorld.xz;
        float dist = length(p);
        float fade = 1.0 - smoothstep(2.2, 11.5, dist);

        // Subtle wet ripple distortion in cyber mode.
        float ripple = sin(p.x * 16.0 + uTime * 1.4) * cos(p.y * 16.0 - uTime * 1.1) * 0.04;
        float major = clamp(gridLine(p, 1.5, 1.25), 0.0, 1.0);
        float minor = clamp(gridLine(p, 6.0, 0.85), 0.0, 1.0) * 0.38;

        // Concentric armory turntable telemetry rings.
        float ringA = exp(-pow((dist - 0.62) * 34.0, 2.0));
        float ringB = exp(-pow((dist - 1.15) * 26.0, 2.0));
        float ringC = exp(-pow((dist - 1.85) * 20.0, 2.0)) * 0.6;
        float rings = (ringA + ringB * 0.72 + ringC) * (0.45 + 0.55 * uOrbit);

        // Soft studio light pools reflected on the wet floor.
        float centerPool = exp(-dist * dist * 1.15);
        float cyanPool = exp(-dot(p - vec2(1.1, -0.7), p - vec2(1.1, -0.7)) * 0.45);
        float warmPool = exp(-dot(p - vec2(-1.2, 0.8), p - vec2(-1.2, 0.8)) * 0.45);

        vec3 cyberBase = vec3(0.024, 0.038, 0.060) + vec3(0.03, 0.14, 0.20) * (centerPool * 0.9 + cyanPool * 0.45 + ripple * 0.12);
        cyberBase += vec3(0.18, 0.04, 0.10) * warmPool * 0.38;
        vec3 cyberGridCol = vec3(0.16, 0.82, 0.98);
        vec3 cyberCol = cyberBase + cyberGridCol * (major * 0.24 + minor * 0.12 + rings * 0.62);

        vec3 harborBase = vec3(0.085, 0.078, 0.072) + vec3(0.24, 0.17, 0.11) * (centerPool * 0.75 + warmPool * 0.35);
        vec3 harborGridCol = vec3(0.95, 0.68, 0.42);
        vec3 harborCol = harborBase + harborGridCol * (major * 0.16 + minor * 0.08 + rings * 0.46);

        vec3 col = mix(cyberCol, harborCol, uHarbor);
        float alpha = clamp((0.76 + rings * 0.24) * fade, 0.0, 0.95);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.44;
  scene.add(floor);

  // Holographic turntable rings shown in 360° Orbit mode.
  const pedestal = new THREE.Group();
  pedestal.position.y = -0.42;
  scene.add(pedestal);

  const ringMatOuter = new THREE.MeshBasicMaterial({
    color: 0x3ee8ff,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringMatInner = new THREE.MeshBasicMaterial({
    color: 0x86f5ff,
    transparent: true,
    opacity: 0.30,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.0032, 8, 96), ringMatOuter);
  outerRing.rotation.x = Math.PI / 2;
  pedestal.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.0022, 8, 72), ringMatInner);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.012;
  pedestal.add(innerRing);

  // Subtle 4 cardinal tick marks around pedestal.
  const tickGroup = new THREE.Group();
  pedestal.add(tickGroup);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.0025, 0.005), ringMatOuter);
    tick.position.set(Math.cos(a) * 0.68, 0.002, Math.sin(a) * 0.68);
    tick.rotation.y = -a;
    tickGroup.add(tick);
  }

  // Distant holographic firing-range targets revealed when sighting through Sniper Scope Preview.
  const rangeGroup = new THREE.Group();
  rangeGroup.position.set(0, 0.12, -16.0);
  scene.add(rangeGroup);

  const rangeRingMat = new THREE.MeshBasicMaterial({
    color: 0x52f2ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const rangeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xff5484,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const rangeOuterRing = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.24, 64), rangeRingMat);
  const rangeInnerRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.50, 48), rangeRingMat);
  const rangeBullseye = new THREE.Mesh(new THREE.CircleGeometry(0.11, 32), rangeCoreMat);
  rangeGroup.add(rangeOuterRing, rangeInnerRing, rangeBullseye);

  // Subtle flanking range pylons for depth parallax during scope zoom.
  const pylonGeo = new THREE.BoxGeometry(0.12, 3.2, 0.12);
  for (const [px, pz] of [[-2.4, -14.2], [2.4, -14.2], [-4.2, -18.5], [4.2, -18.5]]) {
    const pylon = new THREE.Mesh(pylonGeo, rangeRingMat);
    pylon.position.set(px, 0.35, pz + 16.0);
    rangeGroup.add(pylon);
  }

  const fpsCamera = new THREE.PerspectiveCamera(52, 16 / 9, 0.05, 60);
  fpsCamera.position.set(0, 0.36, 1.35);
  fpsCamera.lookAt(0, -0.02, -2.5);

  const orbitCamera = new THREE.PerspectiveCamera(40, 16 / 9, 0.04, 60);

  let targetHarbor = 0;

  function setLighting(mode) {
    targetHarbor = mode === 'harbor' ? 1 : 0;
  }

  function resize(aspect) {
    fpsCamera.aspect = aspect;
    fpsCamera.updateProjectionMatrix();
    orbitCamera.aspect = aspect;
    orbitCamera.updateProjectionMatrix();
  }

  function update(dt, { isOrbit, pedestalY, parallaxX, parallaxY, targetFov = 52, scopeZoom = 0, recoilPitch = 0 }) {
    uTime.value = (uTime.value + dt) % 120;
    uHarbor.value = damp(uHarbor.value, targetHarbor, 6.5, dt);
    uOrbit.value = damp(uOrbit.value, isOrbit ? 1 : 0, 8.0, dt);

    const floorY = isOrbit ? pedestalY - 0.02 : -0.68;
    floor.position.y = damp(floor.position.y, floorY, 10, dt);
    pedestal.position.y = floor.position.y + 0.015;
    pedestal.visible = uOrbit.value > 0.02;

    const ringTint = uHarbor.value > 0.5 ? 0xf4ad68 : 0x3ee8ff;
    const innerTint = uHarbor.value > 0.5 ? 0xffd5a2 : 0x86f5ff;
    ringMatOuter.color.setHex(ringTint);
    ringMatInner.color.setHex(innerTint);
    ringMatOuter.opacity = 0.45 * uOrbit.value;
    ringMatInner.opacity = 0.28 * uOrbit.value;

    rangeRingMat.color.setHex(uHarbor.value > 0.5 ? 0xffc688 : 0x52f2ff);
    rangeCoreMat.color.setHex(uHarbor.value > 0.5 ? 0xff7b54 : 0xff467e);
    rangeRingMat.opacity = scopeZoom * 0.52;
    rangeCoreMat.opacity = scopeZoom * 0.72;
    rangeGroup.visible = scopeZoom > 0.02 && !isOrbit;
    rangeOuterRing.rotation.z += dt * 0.28;
    rangeInnerRing.rotation.z -= dt * 0.42;

    tickGroup.rotation.y += dt * 0.22;
    innerRing.rotation.z -= dt * 0.18;

    if (!isOrbit) {
      const nextFov = damp(fpsCamera.fov, targetFov, 13.5, dt);
      if (Math.abs(nextFov - fpsCamera.fov) > 0.01) {
        fpsCamera.fov = nextFov;
        fpsCamera.updateProjectionMatrix();
      }
      const posScale = 1 - scopeZoom * 0.72;
      const aimSpanX = 0.35 + scopeZoom * 1.45;
      const aimSpanY = 0.20 + scopeZoom * 0.92;
      fpsCamera.position.x = damp(fpsCamera.position.x, -parallaxX * 0.18 * posScale, 7, dt);
      fpsCamera.position.y = damp(fpsCamera.position.y, 0.36 + parallaxY * 0.12 * posScale, 7, dt);
      fpsCamera.lookAt(
        parallaxX * aimSpanX,
        -0.04 + scopeZoom * 0.16 - parallaxY * aimSpanY + recoilPitch * 2.4,
        -2.5 - scopeZoom * 13.5,
      );
    }
  }

  return { scene, fpsCamera, orbitCamera, setLighting, resize, update };
}

// ---------------------------------------------------------------------------
// Dedicated Twin-Hands Showcase Rig (matches H1/H2/H3 concept presentation)
// ---------------------------------------------------------------------------
function createHandsShowcase(initialStyle) {
  const clock = { value: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.015, 14);
  camera.position.set(0, 0.06, 0.58);
  camera.lookAt(0, 0.01, -0.02);

  const rig = new THREE.Group();
  rig.name = 'HandsShowcaseRig';
  scene.add(rig);

  // Studio 4-light setup synchronized with Night Tide / Ember Quay lighting.
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x605268, 1.55);
  const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.25);
  keyLight.position.set(-2.2, 3.6, 2.6);
  const rimCool = new THREE.DirectionalLight(0x66dcff, 1.48);
  rimCool.position.set(2.6, 1.6, -2.4);
  const rimWarm = new THREE.DirectionalLight(0xff8ca8, 0.80);
  rimWarm.position.set(-2.4, -0.5, -1.6);
  scene.add(hemi, keyLight, rimCool, rimWarm);

  let currentStyle = initialStyle;
  let leftHand = null;
  let rightHand = null;

  let activePoseKey = 'relaxed';
  let prevLeftPose = HAND_POSES.relaxed;
  let prevRightPose = HAND_POSES.relaxed;
  let targetLeftPose = HAND_POSES.relaxed;
  let targetRightPose = HAND_POSES.relaxed;
  let poseBlend = 1;
  const leftBuf = {};
  const rightBuf = {};
  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();

  const POSE_ORIENT = {
    relaxed:    { rx: -0.50, ry: 0.30, rz: -0.12 },
    knifeGrip:  { rx: -0.34, ry: 0.52, rz: -0.18 },
    knifePinch: { rx: -0.44, ry: 0.42, rz: -0.06 },
    knifeSplay: { rx: -0.64, ry: 0.20, rz: -0.04 },
    gunRight:   { rx: -0.38, ry: 0.58, rz: -0.20 },
  };
  let curRx = -0.50, curRy = 0.30, curRz = -0.12;
  let swayX = 0, swayY = 0;

  function resolvePairPoses(key) {
    switch (key) {
      case 'knifeGrip':
        return { left: HAND_POSES.knifeLeftIdle, right: HAND_POSES.knifeGrip };
      case 'knifePinch':
        return { left: HAND_POSES.knifeLeftIdle, right: HAND_POSES.knifePinch };
      case 'knifeSplay':
        return { left: HAND_POSES.knifeSplay, right: HAND_POSES.knifeSplay };
      case 'gunRight':
        return { left: HAND_POSES.gunLeft, right: HAND_POSES.gunRight };
      case 'relaxed':
      default:
        return { left: HAND_POSES.relaxed, right: HAND_POSES.relaxed };
    }
  }

  function rebuild(style) {
    if (leftHand) {
      rig.remove(leftHand.root);
      rig.remove(leftHand.sleeve);
    }
    if (rightHand) {
      rig.remove(rightHand.root);
      rig.remove(rightHand.sleeve);
    }
    currentStyle = style;
    leftHand = createArticulatedHand({ side: 'left', style, clock, sleeveParent: rig });
    rightHand = createArticulatedHand({ side: 'right', style, clock, sleeveParent: rig });
    rig.add(leftHand.root, rightHand.root);
    leftHand.setPose(targetLeftPose);
    rightHand.setPose(targetRightPose);
  }

  function setPose(poseKey) {
    if (!POSE_ORIENT[poseKey]) return;
    prevLeftPose = lerpHandPose(prevLeftPose, targetLeftPose, poseBlend, {});
    prevRightPose = lerpHandPose(prevRightPose, targetRightPose, poseBlend, {});
    const pair = resolvePairPoses(poseKey);
    targetLeftPose = pair.left;
    targetRightPose = pair.right;
    activePoseKey = poseKey;
    poseBlend = 0;
  }

  function setStyle(style) {
    if (style && style !== currentStyle) rebuild(style);
  }

  function setLighting(mode) {
    const cyber = mode !== 'harbor';
    hemi.color.setHex(cyber ? 0xd8ecff : 0xf4ece2);
    hemi.groundColor.setHex(cyber ? 0x605268 : 0x9b8976);
    keyLight.color.setHex(cyber ? 0xfff0dc : 0xffe4c2);
    rimCool.color.setHex(cyber ? 0x66dcff : 0xc0ddf5);
    rimCool.intensity = cyber ? 1.48 : 0.92;
    rimWarm.color.setHex(cyber ? 0xff7ca8 : 0xffd2a4);
    rimWarm.intensity = cyber ? 0.82 : 0.54;
  }

  function resize(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function update(dt, { parallaxX = 0, parallaxY = 0, isOrbit = false } = {}) {
    clock.value = (clock.value + dt) % 60;
    poseBlend = Math.min(1, poseBlend + dt / 0.30);
    const ease = poseBlend * poseBlend * (3 - 2 * poseBlend);

    leftHand.setPose(lerpHandPose(prevLeftPose, targetLeftPose, ease, leftBuf));
    rightHand.setPose(lerpHandPose(prevRightPose, targetRightPose, ease, rightBuf));

    const orient = POSE_ORIENT[activePoseKey] ?? POSE_ORIENT.relaxed;
    curRx = damp(curRx, orient.rx, 8, dt);
    curRy = damp(curRy, orient.ry, 8, dt);
    curRz = damp(curRz, orient.rz, 8, dt);

    const breathe = Math.sin(clock.value * 1.45) * 0.005;
    const microRoll = Math.cos(clock.value * 1.1) * 0.018;

    swayX = damp(swayX, isOrbit ? 0 : parallaxX, 8, dt);
    swayY = damp(swayY, isOrbit ? 0 : parallaxY, 8, dt);

    rig.position.set(isOrbit ? 0 : 0.065 - swayX * 0.032, breathe - swayY * 0.022, 0);
    rig.rotation.set(-swayY * 0.16, swayX * 0.24, 0, 'YXZ');

    leftHand.root.position.set(-0.118, 0.015, 0.0);
    leftHand.root.rotation.set(curRx, curRy, curRz + microRoll, 'YXZ');

    rightHand.root.position.set(0.118, 0.015, 0.0);
    rightHand.root.rotation.set(curRx, -curRy, -curRz - microRoll, 'YXZ');

    leftHand.root.updateMatrix();
    rightHand.root.updateMatrix();

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix);
    shoulderHint.set(-0.245, -0.255, 0.33);
    leftHand.updateSleeve(wristPos, shoulderHint);

    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix);
    shoulderHint.set(0.245, -0.255, 0.33);
    rightHand.updateSleeve(wristPos, shoulderHint);
  }

  rebuild(currentStyle);
  update(0);

  return {
    scene,
    camera,
    rig,
    setStyle,
    setPose,
    getPose: () => activePoseKey,
    setLighting,
    resize,
    update,
  };
}

// ---------------------------------------------------------------------------
// Main Armory Application Controller
// ---------------------------------------------------------------------------
function initArmory() {
  const canvas = document.getElementById('armory-canvas');
  if (!canvas) return;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  // Read optional URL params so links/bookmarks can jump straight to a mode.
  const params = new URLSearchParams(window.location.search);
  const paramCat = params.get('category');
  const paramView = params.get('view');
  const paramLight = params.get('lighting');
  const paramScope = params.get('scope') === '1';
  const styles = loadStyles();
  const pistol = params.get('pistol');
  if (paramCat === 'pistol' && STYLE_CATALOG.pistol.some(item => item.id === pistol)) styles.pistol = pistol;

  const state = {
    category: Object.hasOwn(CATEGORY_LABELS, paramCat) ? paramCat : 'knife',
    viewMode: paramView === 'orbit' ? 'orbit' : 'fps',
    lighting: paramLight === 'harbor' ? 'harbor' : 'cyber',
    styles,
    aiming: false,
    scopePreview: false,
    scopeZoom: 0,
    scopeCharge: 1,
    scopeAmmo: 5,
    scopeReserve: 20,
    scopeRecoilPitch: 0,
    reloading: false,
    reloadElapsed: 0,
    reloadDuration: 1.65,
    gunInspectRemaining: 0,
    autoSpin: false,
    handPose: 'relaxed',
    firingHeld: false,
    fireCooldown: 0,
  };

  // Instantiate all showcase rigs using exact main-game viewmodel factories.
  const studio = createStudioBackdrop();
  const knifeVM = createKnifeViewmodel({ handStyle: state.styles.hand, knifeStyle: state.styles.knife });
  const rifleVM = createViewmodel('rifle', { handStyle: state.styles.hand, weaponStyle: state.styles.rifle });
  const sniperVM = createViewmodel('sniper', { handStyle: state.styles.hand, weaponStyle: state.styles.sniper });
  const pistolVM = createPistolShowcase(state.styles);
  const guns = { rifle: rifleVM, sniper: sniperVM, pistol: pistolVM };
  const flowToggle = document.getElementById('flow-toggle');
  const flowSpeed = document.getElementById('flow-speed');
  const flowRate = document.getElementById('flow-rate');
  let flowPaused = false;
  function syncFlow() {
    pistolVM.setFlowSpeed(flowPaused ? 0 : flowSpeed.valueAsNumber);
    flowRate.value = `${flowSpeed.value}×`;
    flowToggle.textContent = flowPaused ? '继续流光' : '暂停流光';
    flowToggle.setAttribute('aria-pressed', String(flowPaused));
  }
  flowToggle.addEventListener('click', () => { flowPaused = !flowPaused; syncFlow(); });
  flowSpeed.addEventListener('input', syncFlow);
  const shotControls = document.getElementById('pistol-shot-controls');
  const speedButtons = [...shotControls.querySelectorAll('[data-shot-speed]')];
  let shotSpeed = 1;
  function setShotSpeed(speed) {
    shotSpeed = speed;
    pistolVM.setShotSpeed(speed);
    for (const btn of speedButtons) {
      const selected = Number(btn.dataset.shotSpeed) === speed;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }
  for (const btn of speedButtons) {
    btn.addEventListener('click', () => {
      const speed = Number(btn.dataset.shotSpeed);
      if (speed === 0) triggerAction('step');
      else setShotSpeed(speed);
    });
  }
  document.getElementById('pistol-fire').addEventListener('click', () => triggerAction('fire'));
  const handsShow = createHandsShowcase(state.styles.hand);

  const orbitCamera = new THREE.PerspectiveCamera(40, 16 / 9, 0.02, 40);
  const orbit = {
    yaw: ORBIT_PRESETS[state.category].yaw,
    pitch: ORBIT_PRESETS[state.category].pitch,
    dist: ORBIT_PRESETS[state.category].dist,
    targetYaw: ORBIT_PRESETS[state.category].yaw,
    targetPitch: ORBIT_PRESETS[state.category].pitch,
    targetDist: ORBIT_PRESETS[state.category].dist,
    dragging: false,
    lastX: 0,
    lastY: 0,
    pointerId: null,
  };

  const cursor = {
    normX: 0,
    normY: 0,
    lookX: 0,
    lookY: 0,
    lastClientX: null,
    lastClientY: null,
  };

  // DOM References
  const categoryButtons = [...document.querySelectorAll('[data-category]')];
  const viewButtons = [...document.querySelectorAll('[data-view-mode]')];
  const lightingButtons = [...document.querySelectorAll('[data-lighting-mode]')];
  const presetContainer = document.getElementById('preset-buttons');
  const handStyleList = document.getElementById('hand-style-list');
  const weaponStyleSection = document.getElementById('weapon-style-section');
  const weaponStyleHeading = document.getElementById('weapon-style-heading');
  const weaponStyleList = document.getElementById('weapon-style-list');
  const infoPrimaryTag = document.getElementById('info-primary-tag');
  const infoHandTag = document.getElementById('info-hand-tag');
  const infoTitle = document.getElementById('info-title');
  const infoDesc = document.getElementById('info-desc');
  const infoHandNote = document.getElementById('info-hand-note');
  const applyBtn = document.getElementById('apply-styles-btn');
  const actionBar = document.getElementById('action-bar');
  const orbitStrip = document.getElementById('orbit-strip');
  const autoSpinBtn = document.getElementById('orbit-autospin-btn');
  const gripBtn = document.getElementById('orbit-grip-btn');
  let showGrip = params.get('grip') === '1';
  function setGrip(on) {
    showGrip = on;
    gripBtn.setAttribute('aria-pressed', String(on));
    gripBtn.textContent = on ? '仅看枪身' : '查看握姿';
    if (state.category === 'pistol' && state.viewMode === 'orbit') resetOrbitToCategory(true);
  }
  gripBtn.addEventListener('click', () => setGrip(!showGrip));
  const orbitResetBtn = document.getElementById('orbit-reset-btn');
  const toastEl = document.getElementById('armory-toast');
  const toastText = document.getElementById('armory-toast-text');
  const scopeOverlayEl = document.getElementById('armory-scope');
  const scopeOverlay = scopeOverlayEl ? createScopeOverlay(scopeOverlayEl, { style: state.styles.sniper }) : null;

  let toastTimer = 0;

  function showToast(message) {
    toastText.textContent = message;
    toastEl.hidden = false;
    toastEl.style.animation = 'none';
    // Force reflow so rapid clicks replay entrance animation cleanly.
    void toastEl.offsetWidth;
    toastEl.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.hidden = true;
    }, 2400);
  }

  function applyLightingAll() {
    document.body.dataset.lighting = state.lighting;
    studio.setLighting(state.lighting);
    knifeVM.setLighting(state.lighting);
    pistolVM.setLighting(state.lighting);
    rifleVM.setLighting(state.lighting);
    sniperVM.setLighting(state.lighting);
    handsShow.setLighting(state.lighting);
    for (const btn of lightingButtons) {
      btn.classList.toggle('is-active', btn.dataset.lightingMode === state.lighting);
    }
  }

  function applyStylesToModels() {
    knifeVM.setStyles({ hand: state.styles.hand, knife: state.styles.knife });
    rifleVM.setStyles({ hand: state.styles.hand, weapon: state.styles.rifle });
    sniperVM.setStyles({ hand: state.styles.hand, weapon: state.styles.sniper });
    pistolVM.setStyles(state.styles);
    handsShow.setStyle(state.styles.hand);
    scopeOverlay?.setStyle(state.styles.sniper);
  }

  function setScopePreview(enabled, { silent = false } = {}) {
    const next = Boolean(enabled && state.category === 'sniper');
    if (next && state.viewMode === 'orbit') {
      setViewMode('fps');
    }
    state.scopePreview = next;
    document.body.dataset.scopePreview = String(next);
    if (next) {
      state.aiming = true;
      state.reloading = false;
      state.reloadElapsed = 0;
      state.gunInspectRemaining = 0;
      if (studio.fpsCamera.fov < 60 && state.scopeZoom < 0.05) {
        studio.fpsCamera.fov = 65;
        studio.fpsCamera.updateProjectionMatrix();
      }
      if (!silent) {
        const meta = SCOPE_META[state.styles.sniper] ?? SCOPE_META.luminous;
        showToast(`开镜预览：${meta.name} · 按 1/2/3 切换款式，左键试射`);
      }
    } else {
      state.aiming = false;
    }
    syncActionButtonStates();
  }

  function resetOrbitToCategory(snap = false) {
    const preset = state.category === 'pistol' && showGrip
      ? { yaw: 1.77, pitch: -.10, dist: .29 }
      : ORBIT_PRESETS[state.category];
    orbit.targetYaw = preset.yaw;
    orbit.targetPitch = preset.pitch;
    orbit.targetDist = preset.dist;
    if (snap) {
      orbit.yaw = preset.yaw;
      orbit.pitch = preset.pitch;
      orbit.dist = preset.dist;
      computeOrbitTarget(orbitTarget);
    }
  }

  function setViewMode(mode) {
    const next = mode === 'orbit' ? 'orbit' : 'fps';
    if (next === state.viewMode && document.body.dataset.view === next) return;
    state.viewMode = next;
    document.body.dataset.view = next;
    orbitStrip.hidden = next !== 'orbit';
    if (next === 'orbit') {
      state.aiming = false;
      if (state.scopePreview) {
        state.scopePreview = false;
        document.body.dataset.scopePreview = 'false';
      }
      resetOrbitToCategory(true);
    }
    for (const btn of viewButtons) {
      btn.classList.toggle('is-active', btn.dataset.viewMode === next);
    }
    handleResize();

  // In popup windows opened from the game, "返回游戏" closes this showcase window and focuses the game
  // instead of spawning a nested second copy of index.html inside the armory window.
  const backLinkEl = document.querySelector('.armory-back-link');
  backLinkEl?.addEventListener('click', (e) => {
    if (window.opener && !window.opener.closed) {
      e.preventDefault();
      try { window.opener.focus?.(); } catch { /* ignore */ }
      window.close();
    }
  });
    syncActionButtonStates();
  }

  function setCategory(cat) {
    if (!CATEGORY_LABELS[cat]) return;
    state.category = cat;
    state.aiming = false;
    state.scopePreview = false;
    state.scopeZoom = 0;
    document.body.dataset.scopePreview = 'false';
    if (scopeOverlayEl) {
      scopeOverlayEl.hidden = true;
      scopeOverlayEl.classList.remove('is-open');
    }
    scopeOverlay?.setVisible(false);
    state.reloading = false;
    state.reloadElapsed = 0;
    state.gunInspectRemaining = 0;
    state.firingHeld = false;
    document.body.dataset.category = cat;
    document.getElementById('pistol-flow-controls').hidden = cat !== 'pistol';
    shotControls.hidden = cat !== 'pistol';
    gripBtn.hidden = cat !== 'pistol';

    for (const btn of categoryButtons) {
      const active = btn.dataset.category === cat;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    if (cat === 'knife') {
      knifeVM.draw();
    } else if (guns[cat]) {
      guns[cat].reset();
    }

    if (cat === 'pistol') setGrip(showGrip);
    else if (state.viewMode === 'orbit') resetOrbitToCategory(true);

    renderWeaponStylePicker();
    renderInfoCard();
    renderActionBar();
    syncPresetHighlight();
  }

  function renderPresetButtons() {
    presetContainer.innerHTML = '';
    for (const preset of STYLE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'armory-preset-btn';
      btn.dataset.preset = preset.id;
      btn.textContent = preset.name;
      btn.addEventListener('click', () => {
        state.styles = normalizeStyles(preset.styles);
        applyStylesToModels();
        renderHandStylePicker();
        renderWeaponStylePicker();
        renderInfoCard();
        syncPresetHighlight();
      });
      presetContainer.appendChild(btn);
    }
    syncPresetHighlight();
  }

  function syncPresetHighlight() {
    for (const btn of presetContainer.querySelectorAll('.armory-preset-btn')) {
      const preset = STYLE_PRESETS.find((p) => p.id === btn.dataset.preset);
      const match =
        preset &&
        preset.styles.hand === state.styles.hand &&
        preset.styles.knife === state.styles.knife &&
        preset.styles.pistol === state.styles.pistol &&
        preset.styles.rifle === state.styles.rifle &&
        preset.styles.sniper === state.styles.sniper;
      btn.classList.toggle('is-active', Boolean(match));
    }
  }

  function buildStyleList(container, categoryKey, selectedId, onSelect) {
    container.innerHTML = '';
    const items = STYLE_CATALOG[categoryKey] ?? [];
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'armory-style-btn';
      btn.dataset.styleId = item.id;
      if (item.id === selectedId) btn.classList.add('is-active');
      btn.innerHTML = `
        <span class="style-idx">${item.index}</span>
        <span class="style-meta">
          <span class="style-name">${item.name}</span>
          <span class="style-tag">${item.tag}</span>
        </span>
        <span class="style-swatch" aria-hidden="true"></span>
      `;
      btn.addEventListener('click', () => onSelect(item.id));
      container.appendChild(btn);
    }
  }

  function renderHandStylePicker() {
    buildStyleList(handStyleList, 'hand', state.styles.hand, (id) => {
      state.styles.hand = id;
      applyStylesToModels();
      renderHandStylePicker();
      renderInfoCard();
      syncPresetHighlight();
    });
  }

  function renderWeaponStylePicker() {
    if (state.category === 'hands') {
      weaponStyleSection.hidden = true;
      return;
    }
    weaponStyleSection.hidden = false;
    weaponStyleHeading.innerHTML = `${CATEGORY_LABELS[state.category]}外观 <small>(1/2/3)</small>`;
    buildStyleList(weaponStyleList, state.category, state.styles[state.category], (id) => {
      state.styles[state.category] = id;
      applyStylesToModels();
      renderWeaponStylePicker();
      renderInfoCard();
      syncPresetHighlight();
    });
  }

  function renderInfoCard() {
    const handMeta = getStyleMeta('hand', state.styles.hand);
    if (state.category === 'hands') {
      infoPrimaryTag.textContent = handMeta.tag;
      infoHandTag.textContent = `方案 #${handMeta.index}`;
      infoTitle.textContent = handMeta.name;
      infoDesc.textContent = handMeta.desc;
      infoHandNote.textContent = '当前处于双手特写模式：支持 5 种独立手势平滑过渡与 360° 审视。';
      return;
    }
    const weaponMeta = getStyleMeta(state.category, state.styles[state.category]);
    infoPrimaryTag.textContent = weaponMeta.tag;
    infoHandTag.textContent = `搭配：${handMeta.name}`;
    infoTitle.textContent = weaponMeta.name;
    infoDesc.textContent = weaponMeta.desc;
    infoHandNote.textContent = state.category === 'pistol'
      ? `半自动 · ${LAN_WEAPONS.pistol.capacity} 发弹匣 / ${LAN_WEAPONS.pistol.spare} 发备弹 · 按住右键瞄准。三款外观共用实战属性。`
      : `手部护臂 · ${handMeta.desc}`;
  }

  function pulseActionButton(actionId) {
    const btn = actionBar.querySelector(`[data-action="${actionId}"]`);
    if (!btn) return;
    btn.classList.add('is-pulse');
    window.setTimeout(() => btn.classList.remove('is-pulse'), 180);
  }

  function fireArmorySniper() {
    state.gunInspectRemaining = 0;
    sniperVM.fire();
    if (state.scopePreview) {
      if (state.scopeAmmo <= 0) {
        state.scopeAmmo = 5;
        state.scopeReserve = 20;
      }
      state.scopeAmmo = Math.max(0, state.scopeAmmo - 1);
      state.scopeCharge = 0;
      state.scopeRecoilPitch = 0.052;
      scopeOverlay?.triggerFire();
      if (state.scopeAmmo === 0) {
        state.reloading = true;
        state.reloadElapsed = 0;
      }
    }
  }

  function triggerAction(actionId) {
    pulseActionButton(actionId);
    if (state.category === 'knife') {
      if (actionId === 'draw') knifeVM.draw();
      else if (actionId === 'inspect') knifeVM.inspect();
      else if (actionId === 'slash') knifeVM.slash();
      else if (actionId === 'heavy') knifeVM.heavySlash();
    } else if (guns[state.category]) {
      const vm = guns[state.category];
      if (actionId === 'step' && vm === pistolVM) {
        if (state.reloading) return;
        state.gunInspectRemaining = 0;
        setShotSpeed(0);
        pistolVM.stepShot();
      } else if (actionId === 'scope' && state.category === 'sniper') {
        setScopePreview(!state.scopePreview);
      } else if (actionId === 'fire') {
        if (state.category === 'sniper') {
          fireArmorySniper();
        } else {
          if (state.category === 'pistol' && state.reloading) return;
          state.gunInspectRemaining = 0;
          vm.fire();
          if (vm === pistolVM && shotSpeed === 0) pistolVM.stepShot();
        }
      } else if (actionId === 'aim') {
        if (state.scopePreview) setScopePreview(false, { silent: true });
        state.reloading = false;
        state.reloadElapsed = 0;
        state.gunInspectRemaining = 0;
        state.aiming = !state.aiming;
      } else if (actionId === 'reload') {
        if (state.scopePreview) {
          state.reloading = true;
          state.reloadElapsed = 0;
        } else {
          state.aiming = false;
          state.gunInspectRemaining = 0;
          state.reloading = true;
          state.reloadElapsed = 0;
        }
      } else if (actionId === 'inspect') {
        if (state.scopePreview) setScopePreview(false, { silent: true });
        state.aiming = false;
        state.reloading = false;
        state.reloadElapsed = 0;
        const active = vm.inspect();
        state.gunInspectRemaining = active ? 2.6 : 0;
      }
    } else if (state.category === 'hands' && actionId.startsWith('pose:')) {
      const poseKey = actionId.slice(5);
      state.handPose = poseKey;
      handsShow.setPose(poseKey);
    }
    syncActionButtonStates();
  }

  function renderActionBar() {
    actionBar.innerHTML = '';
    const actions = ACTION_CONFIG[state.category] ?? [];
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = act.featured ? 'armory-action-btn is-featured' : 'armory-action-btn';
      btn.dataset.action = act.id;
      const icon = act.id === 'scope'
        ? `<svg class="action-scope-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.5"/><path d="M10 1.5v4m0 9v4M1.5 10h4m9 0h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="10" cy="10" r="1.4" fill="currentColor"/></svg>`
        : '';
      btn.innerHTML = `${icon}<span>${act.label}</span><kbd>${act.key}</kbd>`;
      btn.addEventListener('click', () => triggerAction(act.id));
      actionBar.appendChild(btn);
    }
    syncActionButtonStates();
  }

  function syncActionButtonStates() {
    const btns = actionBar.querySelectorAll('.armory-action-btn');
    const knifeInspecting = state.category === 'knife' && knifeVM.artPose().inspecting;
    for (const btn of btns) {
      const id = btn.dataset.action;
      let active = false;
      if (state.category === 'knife' && id === 'inspect') active = knifeInspecting;
      else if (state.category === 'sniper' && id === 'scope') active = state.scopePreview;
      else if (guns[state.category] && id === 'aim') active = state.aiming && !state.scopePreview;
      else if (guns[state.category] && id === 'reload') active = state.reloading;
      else if (guns[state.category] && id === 'inspect') active = state.gunInspectRemaining > 0;
      else if (state.category === 'hands' && id === `pose:${state.handPose}`) active = true;
      btn.classList.toggle('is-active', active);
    }
    autoSpinBtn.classList.toggle('is-active', state.autoSpin);
  }

  // Wire Top Controls & Dock Events
  for (const btn of categoryButtons) {
    btn.addEventListener('click', () => setCategory(btn.dataset.category));
  }
  for (const btn of viewButtons) {
    btn.addEventListener('click', () => setViewMode(btn.dataset.viewMode));
  }
  for (const btn of lightingButtons) {
    btn.addEventListener('click', () => {
      state.lighting = btn.dataset.lightingMode === 'harbor' ? 'harbor' : 'cyber';
      applyLightingAll();
    });
  }

  autoSpinBtn.addEventListener('click', () => {
    state.autoSpin = !state.autoSpin;
    autoSpinBtn.classList.toggle('is-active', state.autoSpin);
  });

  orbitResetBtn.addEventListener('click', () => {
    resetOrbitToCategory(false);
  });

  applyBtn.addEventListener('click', () => {
    saveStyles(state.styles);
    applyBtn.classList.add('is-saved');
    const labelEl = applyBtn.querySelector('.apply-label');
    if (labelEl) labelEl.textContent = '已应用到主游戏';
    showToast('已保存当前武器与手部搭配 · 返回游戏即可生效');
    window.setTimeout(() => {
      applyBtn.classList.remove('is-saved');
      if (labelEl) labelEl.textContent = '应用当前搭配到主游戏';
    }, 1500);
  });

  // Canvas Interactions (Zero Pointer-Lock)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (state.viewMode === 'orbit') {
      if (e.button === 0) {
        orbit.dragging = true;
        orbit.pointerId = e.pointerId;
        orbit.lastX = e.clientX;
        orbit.lastY = e.clientY;
        canvas.classList.add('is-dragging');
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }

    // First-Person Interactive Triggers
    if (e.button === 0) {
      if (state.category === 'knife') {
        triggerAction('slash');
      } else if (guns[state.category]) {
        triggerAction('fire');
        state.firingHeld = state.category !== 'pistol';
        state.fireCooldown = state.category === 'sniper' ? 0.94 : 0.115;
      } else if (state.category === 'hands') {
        const poses = ACTION_CONFIG.hands.map((a) => a.pose);
        const nextPose = poses[(poses.indexOf(state.handPose) + 1) % poses.length];
        triggerAction(`pose:${nextPose}`);
      }
    } else if (e.button === 2) {
      if (state.category === 'knife') {
        triggerAction('heavy');
      } else if (state.category === 'sniper') {
        triggerAction('scope');
      } else if (guns[state.category]) {
        triggerAction('aim');
      }
    }
  });

  window.addEventListener('pointerup', (e) => {
    state.firingHeld = false;
    if (orbit.dragging && (orbit.pointerId === null || e.pointerId === orbit.pointerId)) {
      orbit.dragging = false;
      orbit.pointerId = null;
      canvas.classList.remove('is-dragging');
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      cursor.normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      cursor.normY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    }

    if (state.viewMode === 'orbit') {
      if (orbit.dragging) {
        const dx = e.clientX - orbit.lastX;
        const dy = e.clientY - orbit.lastY;
        orbit.lastX = e.clientX;
        orbit.lastY = e.clientY;
        orbit.targetYaw -= dx * 0.0082;
        orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.0068, -1.02, 1.16);
      }
      return;
    }

    if (cursor.lastClientX !== null) {
      const dx = clamp(e.clientX - cursor.lastClientX, -42, 42);
      const dy = clamp(e.clientY - cursor.lastClientY, -42, 42);
      cursor.lookX = clamp(cursor.lookX + dx * 0.65, -36, 36);
      cursor.lookY = clamp(cursor.lookY + dy * 0.65, -32, 32);
    }
    cursor.lastClientX = e.clientX;
    cursor.lastClientY = e.clientY;
  });

  canvas.addEventListener('pointerleave', () => {
    cursor.lastClientX = null;
    cursor.lastClientY = null;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (state.viewMode !== 'orbit') return;
      e.preventDefault();
      const preset = ORBIT_PRESETS[state.category];
      const factor = Math.exp(e.deltaY * 0.0011);
      orbit.targetDist = clamp(orbit.targetDist * factor, preset.minDist, preset.maxDist);
    },
    { passive: false },
  );

  canvas.addEventListener('dblclick', () => {
    if (state.viewMode === 'orbit') resetOrbitToCategory(false);
  });

  // Keyboard Hotkeys
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    const key = e.key.toLowerCase();
    if (state.category === 'knife') {
      if (key === '3') triggerAction('draw');
      else if (key === 'f') triggerAction('inspect');
      else if (key === 'j') triggerAction('slash');
      else if (key === 'k') triggerAction('heavy');
    } else if (guns[state.category]) {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) triggerAction('fire');
        state.firingHeld = state.category !== 'pistol';
      } else if (key === 'z' && state.category === 'sniper') {
        triggerAction('scope');
      } else if (key === 'escape' && state.scopePreview) {
        setScopePreview(false, { silent: true });
      } else if (['1', '2', '3'].includes(key)) {
        const items = STYLE_CATALOG[state.category] ?? [];
        const chosen = items[Number(key) - 1];
        if (chosen && chosen.id !== state.styles[state.category]) {
          state.styles[state.category] = chosen.id;
          applyStylesToModels();
          renderWeaponStylePicker();
          renderInfoCard();
          syncPresetHighlight();
          if (state.scopePreview && state.category === 'sniper') {
            const meta = SCOPE_META[chosen.id];
            if (meta) showToast(`已切换 ${meta.index} 号瞄准镜：${meta.name}`);
          }
        }
      } else if (key === 'v') {
        triggerAction('aim');
      } else if (key === 'r') {
        triggerAction('reload');
      } else if (key === 'f') {
        triggerAction('inspect');
      }
    } else if (state.category === 'hands') {
      const idx = Number(key) - 1;
      const poses = ACTION_CONFIG.hands;
      if (idx >= 0 && idx < poses.length) {
        triggerAction(poses[idx].id);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') state.firingHeld = false;
  });

  // Responsive Resize + Asymmetric Orbit Center Offset (keeps 3D weapon clear of left dock!)
  let viewportW = window.innerWidth;
  let viewportH = window.innerHeight;

  function applyOrbitViewOffset(cam) {
    if (state.viewMode === 'orbit' && viewportW > 900) {
      const dockWidth = clamp(viewportW * 0.21, 276, 316) + 16;
      cam.setViewOffset(viewportW, viewportH, -dockWidth * 0.44, 0, viewportW, viewportH);
    } else {
      cam.clearViewOffset();
    }
  }

  function handleResize() {
    viewportW = Math.max(1, window.innerWidth);
    viewportH = Math.max(1, window.innerHeight);
    const aspect = viewportW / viewportH;
    renderer.setSize(viewportW, viewportH, false);
    studio.resize(aspect);
    knifeVM.resize(aspect);
    pistolVM.resize(aspect);
    rifleVM.resize(aspect);
    sniperVM.resize(aspect);
    handsShow.resize(aspect);
    orbitCamera.aspect = aspect;
    applyOrbitViewOffset(orbitCamera);
    applyOrbitViewOffset(studio.orbitCamera);
    orbitCamera.updateProjectionMatrix();
    studio.orbitCamera.updateProjectionMatrix();
  }

  window.addEventListener('resize', handleResize);

  // Compute rock-solid world orbit target for each category so 360° orbit centers cleanly.
  const orbitTarget = new THREE.Vector3();
  const orbitOffset = new THREE.Vector3();

  function computeOrbitTarget(out) {
    const aspect = viewportW / Math.max(1, viewportH);
    if (state.category === 'knife') {
      const safeHandle = knifeVM.scene?.getObjectByName('RightGripRail');
      if (safeHandle) {
        knifeVM.scene.updateMatrixWorld(true);
        return out.set(0, -0.04, 0).applyMatrix4(safeHandle.matrixWorld);
      }
      const narrow = clamp(aspect / 1.55, 0.48, 1.0);
      return out.set(0.18 * narrow, -0.14, -0.43);
    }
    if (state.category === 'pistol') return out.set(0, 0, 0);
    if (state.category === 'rifle') {
      const narrow = clamp(aspect / 1.45, 0.58, 1.06);
      const baseX = state.aiming ? 0 : 0.315 * narrow - 0.025;
      const baseY = state.aiming ? -0.15 : -0.30;
      return out.set(baseX, baseY, -1.01);
    }
    if (state.category === 'sniper') {
      const narrow = clamp(aspect / 1.45, 0.58, 1.06);
      const baseX = state.aiming ? 0 : 0.365 * narrow - 0.065;
      const baseY = state.aiming ? -0.18 : -0.34;
      return out.set(baseX, baseY, -1.24);
    }
    return out.set(0, 0.015, -0.01);
  }
  const desiredOrbitTarget = new THREE.Vector3();

  // Initial UI & Scene Sync
  renderPresetButtons();
  renderHandStylePicker();
  applyLightingAll();
  setCategory(state.category);
  setViewMode(state.viewMode);
  if (paramScope && state.category === 'sniper') {
    setScopePreview(true, { silent: true });
  }
  handleResize();

  // In popup windows opened from the game, "返回游戏" closes this showcase window and focuses the game
  // instead of spawning a nested second copy of index.html inside the armory window.
  const backLinkEl = document.querySelector('.armory-back-link');
  backLinkEl?.addEventListener('click', (e) => {
    if (window.opener && !window.opener.closed) {
      e.preventDefault();
      try { window.opener.focus?.(); } catch { /* ignore */ }
      window.close();
    }
  });

  // Expose non-invasive control surface for programmatic inspection & verification.
  window.__ARMORY__ = {
    setCategory,
    setViewMode,
    setGrip,
    setScopePreview: (on) => setScopePreview(Boolean(on), { silent: true }),
    setLighting: (mode) => {
      state.lighting = mode === 'harbor' ? 'harbor' : 'cyber';
      applyLightingAll();
    },
    setStyles: (next) => {
      state.styles = normalizeStyles({ ...state.styles, ...next });
      applyStylesToModels();
      renderHandStylePicker();
      renderWeaponStylePicker();
      renderInfoCard();
      syncPresetHighlight();
    },
    triggerAction,
    getState: () => ({
      category: state.category,
      viewMode: state.viewMode,
      lighting: state.lighting,
      styles: { ...state.styles },
      aiming: state.aiming,
      scopePreview: state.scopePreview,
      reloading: state.reloading,
      autoSpin: state.autoSpin,
      handPose: state.handPose,
    }),
  };

  // Main Animation Loop
  let lastTime = performance.now();

  function frame(now) {
    const dt = clamp((now - lastTime) / 1000, 0, 0.05);
    lastTime = now;

    // Gentle non-locking parallax sway decay.
    cursor.lookX = damp(cursor.lookX, cursor.normX * 7.5, 6.5, dt);
    cursor.lookY = damp(cursor.lookY, cursor.normY * 6.5, 6.5, dt);

    // Rapid fire cadence while holding left mouse button or Space on guns.
    if (state.firingHeld && (state.category === 'rifle' || state.category === 'sniper')) {
      state.fireCooldown -= dt;
      if (state.fireCooldown <= 0) {
        if (state.category === 'sniper') {
          fireArmorySniper();
          state.fireCooldown = 0.94;
        } else {
          rifleVM.fire();
          state.fireCooldown = 0.115;
        }
      }
    }

    // Gun reload timer progression (0 -> 1 -> 0).
    let reloadProgress = 0;
    if (state.reloading) {
      const duration = state.category === 'pistol' ? LAN_WEAPONS.pistol.reload : state.reloadDuration;
      state.reloadElapsed += dt;
      if (state.reloadElapsed >= duration) {
        state.reloading = false;
        state.reloadElapsed = 0;
        if (state.category === 'sniper') {
          state.scopeAmmo = 5;
          state.scopeReserve = 20;
          state.scopeCharge = 1;
        }
        syncActionButtonStates();
      } else {
        reloadProgress = clamp(state.reloadElapsed / duration, 0.001, 1);
      }
    }

    // Sniper scope zoom, bolt/capacitor recharge, and recoil settling.
    const wantScope = state.category === 'sniper' && state.scopePreview && state.viewMode === 'fps';
    state.scopeZoom = damp(state.scopeZoom, wantScope ? 1 : 0, 14, dt);
    state.scopeRecoilPitch = damp(state.scopeRecoilPitch, 0, 11, dt);
    if (state.scopeCharge < 1 && !state.reloading) {
      state.scopeCharge = Math.min(1, state.scopeCharge + dt / 0.94);
    }
    const showScopeOverlay = wantScope && state.scopeZoom > 0.45;
    if (scopeOverlayEl && scopeOverlay) {
      scopeOverlayEl.hidden = !showScopeOverlay;
      scopeOverlayEl.classList.toggle('is-open', showScopeOverlay);
      scopeOverlay.setVisible(showScopeOverlay);
      if (showScopeOverlay) {
        scopeOverlay.update({
          style: state.styles.sniper,
          charge: state.reloading ? reloadProgress : state.scopeCharge,
          ammo: state.scopeAmmo,
          reserve: state.scopeReserve,
          reloading: state.reloading,
          swayX: cursor.normX,
          swayY: cursor.normY,
          dt,
        });
      }
    }

    // Track gun inspect timer so action button highlight turns off automatically.
    if (state.gunInspectRemaining > 0) {
      state.gunInspectRemaining = Math.max(0, state.gunInspectRemaining - dt);
      if (state.gunInspectRemaining === 0) syncActionButtonStates();
    }

    const isOrbit = state.viewMode === 'orbit';
    const lookX = isOrbit ? 0 : cursor.lookX;
    const lookY = isOrbit ? 0 : cursor.lookY;

    // Update active showcase rig.
    let activeScene;
    let activeFpsCam;
    if (state.category === 'knife') {
      knifeVM.update(dt, { moving: 0, grounded: true, lookX, lookY, raise: 1, stow: 0 });
      activeScene = knifeVM.scene;
      activeFpsCam = knifeVM.camera;
    } else if (guns[state.category]) {
      const vm = guns[state.category];
      vm.update(dt, {
        isOrbit, showGrip,
        inspecting: state.gunInspectRemaining > 0,
        moving: 0,
        grounded: true,
        aim: state.aiming,
        lookX,
        lookY,
        raise: 1,
        reload: reloadProgress,
        equip: 1,
        stow: 0,
      });
      activeScene = vm.scene;
      activeFpsCam = vm.camera;
    } else {
      handsShow.update(dt, { parallaxX: cursor.normX, parallaxY: cursor.normY, isOrbit });
      activeScene = handsShow.scene;
      activeFpsCam = handsShow.camera;
    }

    // Update Orbit Cameras (synchronized between studio backdrop and active weapon rig!).
    if (isOrbit) {
      if (state.autoSpin && !orbit.dragging) {
        orbit.targetYaw += dt * 0.48;
      }
      orbit.yaw = damp(orbit.yaw, orbit.targetYaw, 11, dt);
      orbit.pitch = damp(orbit.pitch, orbit.targetPitch, 11, dt);
      orbit.dist = damp(orbit.dist, orbit.targetDist, 11, dt);

      const cosP = Math.cos(orbit.pitch);
      orbitOffset.set(
        Math.sin(orbit.yaw) * cosP * orbit.dist,
        Math.sin(orbit.pitch) * orbit.dist,
        Math.cos(orbit.yaw) * cosP * orbit.dist,
      );

      computeOrbitTarget(desiredOrbitTarget);
      orbitTarget.x = damp(orbitTarget.x, desiredOrbitTarget.x, 10, dt);
      orbitTarget.y = damp(orbitTarget.y, desiredOrbitTarget.y, 10, dt);
      orbitTarget.z = damp(orbitTarget.z, desiredOrbitTarget.z, 10, dt);
      orbitCamera.position.copy(orbitTarget).add(orbitOffset);
      orbitCamera.lookAt(orbitTarget);

      studio.orbitCamera.position.copy(orbitOffset);
      studio.orbitCamera.lookAt(0, 0, 0);
    }

    const baseFov = state.category === 'sniper' ? 65 : state.category === 'knife' ? (knifeVM.camera?.fov ?? 64) : 52;
    const targetFov = wantScope ? 18 : baseFov;
    studio.update(dt, {
      isOrbit,
      pedestalY: ORBIT_PRESETS[state.category].pedestalY,
      parallaxX: cursor.normX,
      parallaxY: cursor.normY,
      targetFov,
      scopeZoom: state.scopeZoom,
      recoilPitch: state.scopeRecoilPitch,
    });

    // Two-pass studio render: backdrop first, clear depth, then crisp 3D weapon / hands rig.
    // Hide the hip-fire sniper rig when zoomed into full optical scope preview!
    renderer.clear();
    renderer.render(studio.scene, isOrbit ? studio.orbitCamera : studio.fpsCamera);
    if (!showScopeOverlay) {
      renderer.clearDepth();
      renderer.render(activeScene, isOrbit ? orbitCamera : activeFpsCam);
    }
    if (document.documentElement.dataset.armoryReady !== '1') {
      document.documentElement.dataset.armoryReady = '1';
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

initArmory();
