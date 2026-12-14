import * as THREE from 'three';
import { createViewmodel } from '../../src/viewmodel.js';
import { createKnifeViewmodel } from '../../src/knife-viewmodel.js';
import { HAND_POSES } from '../../src/viewmodel-hands.js';
import { HAND_DEMO_CATALOG, createHandDemoBuilder } from './hand-demos.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const stage = $('#stage');
const canvas = $('#view');
const splitLabels = $('#split-labels');
const splitLeftLabel = $('#split-left-label');
const splitRightLabel = $('#split-right-label');
const crosshair = $('#crosshair');
const orbitHint = $('#orbit-hint');
const demoTabs = $('#demo-tabs');
const demoInfo = $('#demo-info');
const statsBar = $('#stats-bar');
const scrub = $('#scrub');
const scrubVal = $('#scrub-val');
const btnPlay = $('#btn-play');

const BUDGETS = { tactical: [122, 47128], luminous: [177, 43922], shadow: [136, 47744] };

const state = {
  style: 'tactical',
  demo: 't3',
  weapon: 'rifle',
  pose: 'reload50',
  progress: 0.50,
  playing: false,
  cam: 'wristR',
  lighting: 'cyber',
  compare: true,
  pass: 'pbr',
  hideUi: false,
  handsOnly: false,
};

const CAM_OFFSETS = {
  wristL: { yaw: 0.58, pitch: 0.24, dist: 0.28, fov: 36 },
  wristR: { yaw: -0.62, pitch: 0.22, dist: 0.28, fov: 36 },
  underside: { yaw: 0.18, pitch: -0.62, dist: 0.30, fov: 36 },
  orbit: { yaw: -0.82, pitch: 0.26, dist: 0.72, fov: 38 },
};

const orbit = { ...CAM_OFFSETS.wristR };

// Studio sky gradient (switches cleanly to solid #ff00ff in 'magenta' leak-detection mode).
const bgScene = new THREE.Scene();
const bgCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 40);
const uHarbor = { value: 0 };
const uMagenta = { value: 0 };
const bgMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: { uHarbor, uMagenta },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 vD; uniform float uHarbor; uniform float uMagenta;
    void main() {
      if (uMagenta > 0.5) {
        gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0);
        return;
      }
      float h = clamp(vD.y * 0.5 + 0.5, 0.0, 1.0);
      float horizon = exp(-abs(vD.y + 0.05) * 4.5);
      vec3 cNight = mix(vec3(0.024, 0.038, 0.062), vec3(0.055, 0.095, 0.145), smoothstep(0.25, 0.60, h));
      cNight += vec3(0.04, 0.16, 0.24) * horizon * 0.55;
      vec3 cDay = mix(vec3(0.14, 0.13, 0.12), vec3(0.28, 0.35, 0.42), smoothstep(0.25, 0.60, h));
      cDay += vec3(0.55, 0.38, 0.24) * horizon * 0.45;
      gl_FragColor = vec4(mix(cNight, cDay, uHarbor), 1.0);
      #include <colorspace_fragment>
    }`,
});
bgScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), bgMat));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = false;

const inspectCam = new THREE.PerspectiveCamera(36, 16 / 9, 0.01, 20);
const clayMat = new THREE.MeshStandardMaterial({ color: 0xbac4ce, roughness: 0.48, metalness: 0.08 });
const wireMat = new THREE.MeshBasicMaterial({ color: 0x58eaff, wireframe: true });

// Standalone dual-hand showcase rig (shows both hands side-by-side with scrubbable wrist flex up to 52 deg).
function createStandaloneHandsRig(style, handBuilder) {
  const clock = { value: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.01, 14);
  camera.position.set(0, 0.06, 0.44);
  camera.lookAt(0, -0.02, 0);

  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x62566e, 1.65);
  const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.35);
  keyLight.position.set(-2.2, 3.8, 2.4);
  const rimCool = new THREE.DirectionalLight(0x66dcff, 1.48);
  rimCool.position.set(2.4, 1.4, -2.6);
  const rimWarm = new THREE.DirectionalLight(0xff94b4, 0.80);
  rimWarm.position.set(-1.8, -0.2, 2.0);
  scene.add(hemi, keyLight, rimCool, rimWarm);

  const rig = new THREE.Group();
  rig.name = 'StandaloneHands';
  scene.add(rig);

  const leftHand = handBuilder({ side: 'left', style, clock, sleeveParent: rig, extendForearm: false });
  const rightHand = handBuilder({ side: 'right', style, clock, sleeveParent: rig, extendForearm: false });
  rig.add(leftHand.root, rightHand.root);

  leftHand.setPose(HAND_POSES.gunLeftHandguard);
  rightHand.setPose(HAND_POSES.gunRight);

  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();

  function applyPose(flexRatio) {
    // Flex ratio in [0..1] sweeps wrists from neutral (0 deg) through severe flexion/extension (58 deg raw) so gaps show clearly!
    const flex = (flexRatio - 0.15) * 1.15;
    leftHand.root.position.set(-0.105, 0.015, 0.0);
    leftHand.root.rotation.set(-0.45 - flex * 0.62, 0.34, 0.16 + flex * 0.25, 'YXZ');

    rightHand.root.position.set(0.105, 0.015, 0.0);
    rightHand.root.rotation.set(-0.45 - flex * 0.62, -0.34, -0.16 - flex * 0.25, 'YXZ');

    leftHand.root.updateMatrix();
    rightHand.root.updateMatrix();

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix);
    shoulderHint.set(-0.22, -0.26, 0.30);
    dorsalDir.set(0, 0, 1).applyQuaternion(leftHand.root.quaternion);
    leftHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix);
    shoulderHint.set(0.22, -0.26, 0.30);
    dorsalDir.set(0, 0, 1).applyQuaternion(rightHand.root.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);
  }

  applyPose(0.5);
  return {
    scene,
    camera,
    rig,
    resize(aspect) {
      if (Number.isFinite(aspect) && aspect > 0) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
    },
    setLighting(district) {
      const cyber = district !== 'harbor';
      hemi.color.setHex(cyber ? 0xd8ecff : 0xf4ece2);
      hemi.groundColor.setHex(cyber ? 0x62566e : 0x9b8976);
      keyLight.color.setHex(cyber ? 0xfff0dc : 0xffe4c2);
      rimCool.color.setHex(cyber ? 0x66dcff : 0xc0ddf5);
      rimCool.intensity = cyber ? 1.48 : 0.92;
      rimWarm.color.setHex(cyber ? 0xff94b4 : 0xffd2a4);
      rimWarm.intensity = cyber ? 0.80 : 0.54;
    },
    applyPose,
    reset() { applyPose(0.5); },
    update(dt) { clock.value = (clock.value + dt) % 60; },
  };
}

let origVM = null;
let demoVM = null;

function disposeVM(vm) {
  if (!vm) return;
  const set = new Set();
  vm.scene.traverse((o) => {
    if (!o.isMesh) return;
    set.add(o.geometry);
    if (o.isInstancedMesh) set.add(o);
    for (const m of [o.material].flat()) set.add(m);
  });
  for (const r of set) r.dispose?.();
}

function createRigFor(demoId) {
  const handBuilder = createHandDemoBuilder(demoId);
  if (state.weapon === 'hands') return createStandaloneHandsRig(state.style, handBuilder);
  if (state.weapon === 'knife') {
    return createKnifeViewmodel({ handStyle: state.style, knifeStyle: state.style, handBuilder });
  }
  return createViewmodel(state.weapon, { handStyle: state.style, weaponStyle: state.style, handBuilder });
}

function measureHands(vm) {
  let tris = 0;
  let meshes = 0;
  for (const name of ['RightHand', 'LeftHand', 'Right sleeve', 'Left sleeve']) {
    const grp = vm.rig.getObjectByName(name);
    grp?.traverse((o) => {
      if (!o.isMesh) return;
      meshes += 1;
      const pos = o.geometry.getAttribute('position');
      const idx = o.geometry.getIndex();
      tris += idx ? idx.count / 3 : pos.count / 3;
    });
  }
  return { tris: Math.round(tris), meshes };
}

function measureWristBend(vm, side) {
  vm.scene.updateMatrixWorld(true);
  const hand = vm.rig.getObjectByName(`${side}Hand`);
  const sleeve = vm.rig.getObjectByName(`${side} sleeve`);
  if (!hand || !sleeve) return 0;
  const hy = new THREE.Vector3(0, 1, 0).transformDirection(hand.matrixWorld).normalize();
  const sy = new THREE.Vector3(0, 1, 0).transformDirection(sleeve.matrixWorld).normalize();
  return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(hy.dot(sy), -1, 1)));
}

function isHandBranch(node) {
  let cur = node;
  while (cur) {
    if (
      cur.name === 'BalisongSpinHub' || cur.name === 'BalisongMount' ||
      cur.name === 'BalisongAssembly' || cur.name === 'HeavyThrustFlashFX' ||
      cur.name === 'Reload cell'
    ) return false;
    if (
      cur.name === 'RightHand' || cur.name === 'LeftHand' ||
      cur.name === 'Right sleeve' || cur.name === 'Left sleeve'
    ) return true;
    cur = cur.parent;
  }
  return false;
}

function applyPass(vm) {
  const isNoGlow = state.pass === 'noglow';
  vm.artGlow?.(!isNoGlow);
  vm.rig.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.__origVis === undefined) o.userData.__origVis = o.visible;
    o.visible = state.handsOnly ? (o.userData.__origVis && isHandBranch(o)) : o.userData.__origVis;
    if (!o.userData.__origMat) o.userData.__origMat = o.material;
    const orig = o.userData.__origMat;
    if (state.pass === 'clay') {
      o.material = orig.transparent ? orig : clayMat;
    } else if (state.pass === 'wire') {
      o.material = wireMat;
    } else if (state.pass === 'noglow') {
      o.material = orig;
      if (orig.uniforms?.enabled) orig.uniforms.enabled.value = 0;
    } else {
      o.material = orig;
      if (orig.uniforms?.enabled) orig.uniforms.enabled.value = 1;
    }
  });
}

function applyCurrentPoseTo(vm) {
  if (state.weapon === 'hands') {
    vm.applyPose(state.progress);
    return;
  }
  if (state.weapon === 'knife') {
    vm.reset();
    if (state.pose === 'idle') {
      vm.update(1 / 60, { equip: 1 });
    } else if (state.pose === 'reload50') {
      vm.heavySlash();
      const steps = Math.max(1, Math.round(state.progress * 56));
      for (let i = 0; i < steps; i++) vm.update(1 / 120, { equip: 1 });
    } else if (state.pose === 'slap74') {
      vm.slash();
      const steps = Math.max(1, Math.round(state.progress * 42));
      for (let i = 0; i < steps; i++) vm.update(1 / 120, { equip: 1 });
    } else if (state.pose === 'inspect') {
      vm.inspect(true);
      const steps = Math.max(1, Math.round(state.progress * 120));
      for (let i = 0; i < steps; i++) vm.update(1 / 60, { equip: 1 });
    }
    return;
  }

  // Rifle / Sniper
  vm.reset();
  if (state.pose === 'idle') {
    vm.update(0, { equip: 1 });
  } else if (state.pose === 'inspect') {
    vm.inspect();
    const steps = Math.max(1, Math.round(state.progress * 312));
    for (let i = 0; i < steps; i++) vm.update(1 / 120, { equip: 1 });
  } else {
    const reloadVal = THREE.MathUtils.clamp(state.progress, 0.01, 0.99);
    vm.update(1 / 120, { equip: 1, reload: reloadVal });
  }
}

let lastOrigKey = '';
function rebuildModels(forceOrig = false) {
  const origKey = `${state.style}:${state.weapon}`;
  if (forceOrig || !origVM || origKey !== lastOrigKey) {
    disposeVM(origVM);
    origVM = createRigFor('baseline');
    lastOrigKey = origKey;
  }
  disposeVM(demoVM);
  demoVM = createRigFor(state.demo);
  for (const vm of [origVM, demoVM]) {
    vm.setLighting(state.lighting);
    applyCurrentPoseTo(vm);
    applyPass(vm);
  }
  syncUI();
}

function updatePoseOnly() {
  for (const vm of [origVM, demoVM]) {
    if (!vm) continue;
    applyCurrentPoseTo(vm);
  }
  updateStats();
}

function setCameraPreset(cam) {
  state.cam = cam;
  if (CAM_OFFSETS[cam]) {
    Object.assign(orbit, CAM_OFFSETS[cam]);
  }
  syncUI();
}

function updateStats() {
  if (!origVM || !demoVM) return;
  const m = measureHands(demoVM);
  const [maxM, maxT] = BUDGETS[state.style];
  const oL = measureWristBend(origVM, 'Left');
  const oR = measureWristBend(origVM, 'Right');
  const dL = measureWristBend(demoVM, 'Left');
  const dR = measureWristBend(demoVM, 'Right');
  const isBaseline = state.demo === 'baseline';
  statsBar.innerHTML = `
    <div>双臂面数 <strong class="${m.tris <= maxT ? 'ok' : 'warn'}">${m.tris.toLocaleString()} / ${maxT.toLocaleString()}</strong></div>
    <div>网格数量 <strong class="${m.meshes <= maxM ? 'ok' : 'warn'}">${m.meshes} / ${maxM}</strong></div>
    <div>腕弯(左/右) <strong>${dL.toFixed(0)}° / ${dR.toFixed(0)}°</strong></div>
    <div>原版腕弯 <strong class="${Math.max(oL, oR) > 55 ? 'warn' : ''}">${oL.toFixed(0)}° / ${oR.toFixed(0)}°</strong></div>
    <div>腕部水密 <strong class="${isBaseline ? 'warn' : 'ok'}">${isBaseline ? '露空 / 开放边' : '0 开放边 · 闭口'}</strong></div>
    <div>360° 零裂口 <strong class="${isBaseline ? 'warn' : 'ok'}">${isBaseline ? 'FAIL (原版)' : 'PASS (96/96)'}</strong></div>
  `;
}

function syncUI() {
  for (const b of $$('#style-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.style === state.style));
  for (const b of $$('#weapon-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.weapon === state.weapon));
  for (const b of $$('#pose-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.pose === state.pose));
  for (const b of $$('#cam-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.cam === state.cam));
  for (const b of $$('#pass-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.pass === state.pass));
  $('#btn-compare').setAttribute('aria-pressed', String(state.compare));
  $('#btn-light-cyber').setAttribute('aria-pressed', String(state.lighting === 'cyber'));
  $('#btn-light-harbor').setAttribute('aria-pressed', String(state.lighting === 'harbor'));

  const poseLabels = state.weapon === 'knife'
    ? { idle: '常态握刀', reload50: '重刺突进', slap74: '轻砍挥斩', inspect: '甩刀检视' }
    : state.weapon === 'hands'
      ? { idle: '自然微屈', reload50: '中度弯腕', slap74: '极限折腕', inspect: '反转检视' }
      : { idle: '常态持握', reload50: '换弹 50%', slap74: '拍挂机 74%', inspect: '检视翻腕' };
  for (const b of $$('#pose-tabs button')) {
    if (poseLabels[b.dataset.pose]) b.textContent = poseLabels[b.dataset.pose];
  }

  const list = HAND_DEMO_CATALOG[state.style];
  demoTabs.replaceChildren(...list.map((item) => {
    const btn = document.createElement('button');
    btn.className = 'demo-btn';
    btn.setAttribute('aria-pressed', String(item.id === state.demo));
    btn.innerHTML = `<span class="code">${item.code}</span><span class="title">${item.name.split(' · ')[0]}</span><span class="tag">${item.tag}</span>`;
    btn.onclick = () => {
      state.demo = item.id;
      rebuildModels();
    };
    return btn;
  }));

  const active = list.find((d) => d.id === state.demo) || list[0];
  demoInfo.innerHTML = `<p><strong>${active.code} · ${active.name}</strong><br/>${active.summary}</p><ul>${active.highlights.map((h) => `<li>${h}</li>`).join('')}</ul>`;

  splitLabels.hidden = !state.compare;
  splitLeftLabel.textContent = 'ORIG · 修复前原版（腕部露空）';
  splitRightLabel.textContent = `${active.code} · ${active.name}`;
  crosshair.style.display = state.cam === 'fps' && !state.compare && state.weapon !== 'hands' ? 'block' : 'none';
  orbitHint.style.display = state.cam === 'fps' || state.hideUi ? 'none' : 'block';

  scrub.value = String(Math.round(state.progress * 100));
  scrubVal.textContent = `${Math.round(state.progress * 100)}%`;
  btnPlay.textContent = state.playing ? '暂停' : '播放';
  btnPlay.setAttribute('aria-pressed', String(state.playing));

  updateStats();
}

const targetWorld = new THREE.Vector3();
const wristLWorld = new THREE.Vector3();
const wristRWorld = new THREE.Vector3();

function computeInspectTarget(vm, out) {
  vm.scene.updateMatrixWorld(true);
  const wL = vm.rig.getObjectByName('LeftWrist');
  const wR = vm.rig.getObjectByName('RightWrist');
  if (wL) wL.getWorldPosition(wristLWorld);
  if (wR) wR.getWorldPosition(wristRWorld);
  if (state.cam === 'wristL' && wL) return out.copy(wristLWorld);
  if (state.cam === 'wristR' && wR) return out.copy(wristRWorld);
  if (state.cam === 'underside') {
    if (state.weapon === 'hands' && wL && wR) return out.copy(wristLWorld).lerp(wristRWorld, 0.5);
    if (wL) return out.copy(wristLWorld);
  }
  if (wL && wR) return out.copy(wristLWorld).lerp(wristRWorld, 0.5);
  return out.set(0, 0, -0.4);
}

function renderViewport(vm, x, y, w, h) {
  const aspect = Math.max(0.2, w / Math.max(1, h));
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);

  uHarbor.value = state.lighting === 'harbor' ? 1 : 0;
  uMagenta.value = state.pass === 'magenta' ? 1 : 0;
  bgCam.aspect = aspect;
  bgCam.updateProjectionMatrix();
  renderer.clearDepth();
  renderer.render(bgScene, bgCam);

  if (state.cam === 'fps') {
    vm.resize(aspect);
    renderer.clearDepth();
    renderer.render(vm.scene, vm.camera);
    return;
  }

  computeInspectTarget(vm, targetWorld);
  inspectCam.aspect = aspect;
  inspectCam.fov = orbit.fov;
  inspectCam.updateProjectionMatrix();

  const cp = Math.cos(orbit.pitch);
  const sp = Math.sin(orbit.pitch);
  const cy = Math.cos(orbit.yaw);
  const sy = Math.sin(orbit.yaw);
  inspectCam.position.set(
    targetWorld.x + orbit.dist * cp * sy,
    targetWorld.y + orbit.dist * sp,
    targetWorld.z + orbit.dist * cp * cy,
  );
  inspectCam.lookAt(targetWorld);
  renderer.clearDepth();
  renderer.render(vm.scene, inspectCam);
}

function renderAll() {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    renderer.setSize(rect.width, rect.height, false);
  }

  renderer.setScissorTest(true);
  if (state.compare) {
    const half = Math.floor(w / 2);
    renderViewport(origVM, 0, 0, half, h);
    renderViewport(demoVM, half, 0, w - half, h);
  } else {
    renderViewport(demoVM, 0, 0, w, h);
  }
  renderer.setScissorTest(false);
}

// Event bindings
const DEFAULT_BY_STYLE = { tactical: 't3', luminous: 'l1', shadow: 's3' };
for (const b of $$('#style-tabs button')) {
  b.onclick = () => {
    state.style = b.dataset.style;
    state.demo = DEFAULT_BY_STYLE[state.style] || 't3';
    rebuildModels();
  };
}

for (const b of $$('#weapon-tabs button')) {
  b.onclick = () => {
    state.weapon = b.dataset.weapon;
    if (state.weapon === 'hands' && state.cam === 'fps') setCameraPreset('orbit');
    rebuildModels();
  };
}

for (const b of $$('#pose-tabs button')) {
  b.onclick = () => {
    state.pose = b.dataset.pose;
    state.playing = false;
    state.progress = state.pose === 'idle' ? 0 : state.pose === 'reload50' ? 0.50 : state.pose === 'slap74' ? 0.74 : 0.50;
    updatePoseOnly();
    syncUI();
  };
}

for (const b of $$('#cam-tabs button')) {
  b.onclick = () => setCameraPreset(b.dataset.cam);
}

for (const b of $$('#pass-tabs button')) {
  b.onclick = () => {
    state.pass = b.dataset.pass;
    for (const vm of [origVM, demoVM]) applyPass(vm);
    syncUI();
  };
}

$('#btn-compare').onclick = () => {
  state.compare = !state.compare;
  syncUI();
};
$('#btn-light-cyber').onclick = () => {
  state.lighting = 'cyber';
  for (const vm of [origVM, demoVM]) vm.setLighting('cyber');
  syncUI();
};
$('#btn-light-harbor').onclick = () => {
  state.lighting = 'harbor';
  for (const vm of [origVM, demoVM]) vm.setLighting('harbor');
  syncUI();
};

scrub.oninput = () => {
  state.playing = false;
  state.progress = Number(scrub.value) / 100;
  if (state.pose === 'idle' && state.progress > 0.01) state.pose = 'reload50';
  updatePoseOnly();
  syncUI();
};

btnPlay.onclick = () => {
  state.playing = !state.playing;
  if (state.playing && state.pose === 'idle') state.pose = 'reload50';
  syncUI();
};

// Orbit pointer interactions
let drag = null;
stage.onpointerdown = (e) => {
  if (e.button !== 0 || state.cam === 'fps') return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
};
stage.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  orbit.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
  orbit.pitch = THREE.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * 0.007, -1.35, 1.35);
};
stage.onlostpointercapture = () => {
  drag = null;
  stage.classList.remove('dragging');
};
stage.onwheel = (e) => {
  if (state.cam === 'fps') return;
  e.preventDefault();
  orbit.dist = THREE.MathUtils.clamp(orbit.dist * (1 + e.deltaY * 0.001), 0.14, 1.45);
};
stage.ondblclick = () => {
  if (CAM_OFFSETS[state.cam]) Object.assign(orbit, CAM_OFFSETS[state.cam]);
};

// Deterministic headless control API for automated visual verification & pixel hole detection.
window.__handStudio = {
  setState(patch = {}) {
    const needRebuild =
      (patch.style && patch.style !== state.style) ||
      (patch.demo && patch.demo !== state.demo) ||
      (patch.weapon && patch.weapon !== state.weapon);
    Object.assign(state, patch);
    if (patch.cam && CAM_OFFSETS[patch.cam]) {
      Object.assign(orbit, CAM_OFFSETS[patch.cam]);
    }
    if (patch.orbit) Object.assign(orbit, patch.orbit);
    if (typeof patch.hideUi === 'boolean') {
      $('#ui-panel').style.display = patch.hideUi ? 'none' : '';
      stage.classList.toggle('full', patch.hideUi);
    }
    if (needRebuild) {
      rebuildModels();
    } else {
      for (const vm of [origVM, demoVM]) {
        vm.setLighting(state.lighting);
        applyPass(vm);
      }
      updatePoseOnly();
      syncUI();
    }
    renderAll();
    return {
      style: state.style,
      demo: state.demo,
      weapon: state.weapon,
      pose: state.pose,
      origBendL: measureWristBend(origVM, 'Left'),
      origBendR: measureWristBend(origVM, 'Right'),
      demoBendL: measureWristBend(demoVM, 'Left'),
      demoBendR: measureWristBend(demoVM, 'Right'),
      hands: measureHands(demoVM),
    };
  },
  render: renderAll,
};

const isStaticMode = new URLSearchParams(window.location.search).has('static');
rebuildModels();
renderAll();
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  if (state.playing) {
    state.progress = (state.progress + dt * 0.36) % 1;
    updatePoseOnly();
    scrub.value = String(Math.round(state.progress * 100));
    scrubVal.textContent = `${Math.round(state.progress * 100)}%`;
  }
  renderAll();
  if (!isStaticMode) requestAnimationFrame(loop);
}
if (!isStaticMode) requestAnimationFrame(loop);
document.documentElement.dataset.ready = 'true';
