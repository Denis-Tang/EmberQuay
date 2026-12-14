import * as THREE from 'three';
import { createViewmodel } from '../../src/viewmodel.js';
import { RIFLE_DEMO_CATALOG, createRifleDemoBuilder } from './rifle-demos.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const stage = $('#stage');
const canvas = $('#view');
const splitLabels = $('#split-labels');
const splitRightLabel = $('#split-right-label');
const crosshair = $('#crosshair');
const demoTabs = $('#demo-tabs');
const demoInfo = $('#demo-info');
const statsBar = $('#stats-bar');

const CAM_PRESETS = {
  orbit: { yaw: -1.16, pitch: 0.14, dist: 1.50, target: [0.0, -0.02, -0.17], fov: 36 },
  receiver: { yaw: -1.12, pitch: 0.16, dist: 0.72, target: [0.0, 0.02, 0.02], fov: 34 },
  forend: { yaw: -1.04, pitch: 0.14, dist: 0.78, target: [0.0, 0.01, -0.60], fov: 34 },
};

const state = {
  style: 'tactical',
  demo: 't2',
  cam: 'fps',
  lighting: 'cyber',
  compare: false,
  pass: 'pbr',
  burstRemaining: 0,
  burstCooldown: 0,
  reloading: false,
  reloadElapsed: 0,
  inspecting: false,
  hideUi: false,
};

const orbit = { ...CAM_PRESETS.orbit, target: new THREE.Vector3(...CAM_PRESETS.orbit.target) };

// Subtle gradient studio backdrop matching Cyber Night Tide & Ember Harbor lighting.
const bgScene = new THREE.Scene();
const bgCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 40);
const uHarbor = { value: 0 };
const bgMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: { uHarbor },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 vD; uniform float uHarbor;
    void main() {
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

const orbitCam = new THREE.PerspectiveCamera(36, 16 / 9, 0.015, 20);
const clayMat = new THREE.MeshStandardMaterial({ color: 0xbac4ce, roughness: 0.48, metalness: 0.08 });
const wireMat = new THREE.MeshBasicMaterial({ color: 0x58eaff, wireframe: true });

let origVM = null;
let demoVM = null;
let paused = false;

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

function measureWeapon(vm) {
  const body = vm.rig.children.find((c) => c.name.startsWith('EQ-17'));
  let tris = 0;
  let meshes = 0;
  let glowMats = 0;
  body?.traverse((o) => {
    if (!o.isMesh) return;
    meshes += 1;
    const pos = o.geometry.getAttribute('position');
    const idx = o.geometry.getIndex();
    tris += idx ? idx.count / 3 : pos.count / 3;
    if (o.material?.uniforms?.enabled) glowMats += 1;
  });
  return { tris: Math.round(tris), meshes, glowMats };
}

function setHandsVisible(vm, visible) {
  for (const name of ['RightHandMount', 'LeftHandMount', 'Right sleeve', 'Left sleeve']) {
    const obj = vm.rig.getObjectByName(name);
    if (obj) obj.visible = visible;
  }
}

function applyPass(vm) {
  const isNoGlow = state.pass === 'noglow';
  vm.artGlow(!isNoGlow);
  const body = vm.rig.children.find((c) => c.name.startsWith('EQ-17'));
  if (!body) return;
  body.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.__origMat) o.userData.__origMat = o.material;
    if (state.pass === 'clay') {
      o.material = o.userData.__origMat.transparent ? o.userData.__origMat : clayMat;
    } else if (state.pass === 'wire') {
      o.material = wireMat;
    } else {
      o.material = o.userData.__origMat;
    }
  });
}

function rebuildModels() {
  disposeVM(origVM);
  disposeVM(demoVM);
  origVM = createViewmodel('rifle', {
    handStyle: state.style,
    weaponStyle: state.style,
    weaponBuilder: createRifleDemoBuilder('baseline'),
  });
  demoVM = createViewmodel('rifle', {
    handStyle: state.style,
    weaponStyle: state.style,
    weaponBuilder: createRifleDemoBuilder(state.demo),
  });
  for (const vm of [origVM, demoVM]) {
    vm.setLighting(state.lighting);
    vm.reset();
    vm.update(0.016);
    applyPass(vm);
  }
  syncUI();
}

function setCameraPreset(cam) {
  state.cam = cam;
  if (CAM_PRESETS[cam]) {
    const p = CAM_PRESETS[cam];
    orbit.yaw = p.yaw;
    orbit.pitch = p.pitch;
    orbit.dist = p.dist;
    orbit.fov = p.fov;
    orbit.target.set(...p.target);
  }
  syncUI();
}

function syncUI() {
  for (const b of $$('#style-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.style === state.style));
  for (const b of $$('#cam-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.cam === state.cam));
  for (const b of $$('#pass-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.pass === state.pass));
  $('#btn-compare').setAttribute('aria-pressed', String(state.compare));
  $('#btn-light-cyber').setAttribute('aria-pressed', String(state.lighting === 'cyber'));
  $('#btn-light-harbor').setAttribute('aria-pressed', String(state.lighting === 'harbor'));

  const list = RIFLE_DEMO_CATALOG[state.style];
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
  splitRightLabel.textContent = `${active.code} · ${active.name}`;
  crosshair.style.display = state.cam === 'fps' && !state.compare ? 'block' : 'none';

  const m = measureWeapon(demoVM);
  statsBar.innerHTML = `
    <div>面数预算 <strong>${m.tris.toLocaleString()} / 15,000</strong></div>
    <div>网格数量 <strong>${m.meshes}</strong></div>
    <div>点睛光效件 <strong>${m.glowMats}</strong></div>
    <div>枪焰/共轴 <strong>原版锁定</strong></div>
  `;
}

function stepSim(dt) {
  if (state.burstRemaining > 0) {
    state.burstCooldown -= dt;
    if (state.burstCooldown <= 0) {
      origVM.fire();
      demoVM.fire();
      state.burstRemaining -= 1;
      state.burstCooldown = 0.095;
    }
  }
  let reloadP = 0;
  if (state.reloading) {
    state.reloadElapsed += dt;
    reloadP = Math.min(1, state.reloadElapsed / 1.25);
    if (reloadP >= 1) {
      state.reloading = false;
      state.reloadElapsed = 0;
      reloadP = 0;
    }
  }
  for (const vm of [origVM, demoVM]) {
    vm.update(dt, { equip: 1, reload: reloadP, grounded: true, moving: 0 });
  }
}

function renderViewport(vm, x, y, w, h) {
  const aspect = Math.max(0.2, w / Math.max(1, h));
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);

  uHarbor.value = state.lighting === 'harbor' ? 1 : 0;
  bgCam.aspect = aspect;
  bgCam.updateProjectionMatrix();
  renderer.clearDepth();
  renderer.render(bgScene, bgCam);

  if (state.cam === 'fps') {
    setHandsVisible(vm, true);
    vm.resize(aspect);
    renderer.clearDepth();
    renderer.render(vm.scene, vm.camera);
  } else {
    setHandsVisible(vm, false);
    // Position orbit camera cleanly in rig-local space so weapon sits centered & level!
    vm.rig.updateMatrixWorld(true);
    const savedPos = vm.rig.position.clone();
    const savedRot = vm.rig.rotation.clone();
    vm.rig.position.set(0, 0, 0);
    vm.rig.rotation.set(0, 0, 0);
    vm.rig.updateMatrixWorld(true);

    orbitCam.fov = orbit.fov;
    orbitCam.aspect = aspect;
    orbitCam.updateProjectionMatrix();
    const cp = Math.cos(orbit.pitch);
    orbitCam.position.set(
      orbit.target.x + orbit.dist * cp * Math.sin(orbit.yaw),
      orbit.target.y + orbit.dist * Math.sin(orbit.pitch),
      orbit.target.z + orbit.dist * cp * Math.cos(orbit.yaw),
    );
    orbitCam.lookAt(orbit.target);
    renderer.clearDepth();
    renderer.render(vm.scene, orbitCam);

    vm.rig.position.copy(savedPos);
    vm.rig.rotation.copy(savedRot);
    vm.rig.updateMatrixWorld(true);
  }
}

function renderNow() {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.max(1, Math.round(rect.width * dpr));
  const ph = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== pw || canvas.height !== ph) renderer.setSize(rect.width, rect.height, false);

  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  if (state.compare) {
    const half = Math.floor(rect.width / 2);
    renderViewport(origVM, 0, 0, half, rect.height);
    renderViewport(demoVM, half, 0, rect.width - half, rect.height);
  } else {
    renderViewport(demoVM, 0, 0, rect.width, rect.height);
  }
  renderer.setScissorTest(false);
}

// UI bindings
for (const b of $$('#style-tabs button')) {
  b.onclick = () => {
    state.style = b.dataset.style;
    const list = RIFLE_DEMO_CATALOG[state.style];
    if (!list.some((d) => d.id === state.demo)) state.demo = (list[2] || list[1]).id;
    rebuildModels();
  };
}
for (const b of $$('#cam-tabs button')) b.onclick = () => setCameraPreset(b.dataset.cam);
for (const b of $$('#pass-tabs button')) {
  b.onclick = () => {
    state.pass = b.dataset.pass;
    applyPass(origVM);
    applyPass(demoVM);
    syncUI();
  };
}
$('#btn-compare').onclick = () => { state.compare = !state.compare; syncUI(); };
$('#btn-light-cyber').onclick = () => {
  state.lighting = 'cyber';
  origVM.setLighting('cyber'); demoVM.setLighting('cyber'); syncUI();
};
$('#btn-light-harbor').onclick = () => {
  state.lighting = 'harbor';
  origVM.setLighting('harbor'); demoVM.setLighting('harbor'); syncUI();
};
$('#btn-fire').onclick = () => { origVM.fire(); demoVM.fire(); };
$('#btn-burst').onclick = () => { state.burstRemaining = 6; state.burstCooldown = 0; };
$('#btn-reload').onclick = () => { state.reloading = true; state.reloadElapsed = 0; };
$('#btn-inspect').onclick = () => { origVM.inspect(); demoVM.inspect(); };

// Orbit pointer drag & zoom (works in non-FPS views without any Pointer Lock!)
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  if (state.cam === 'fps' || e.button !== 0) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  orbit.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
  orbit.pitch = THREE.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * 0.006, -0.75, 0.95);
});
stage.addEventListener('pointerup', () => { drag = null; stage.classList.remove('dragging'); });
stage.addEventListener('wheel', (e) => {
  if (state.cam === 'fps') return;
  e.preventDefault();
  orbit.dist = THREE.MathUtils.clamp(orbit.dist * (1 + Math.sign(e.deltaY) * 0.08), 0.42, 2.4);
}, { passive: false });

let last = performance.now();
function loop(now) {
  if (!paused) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    stepSim(dt);
    renderNow();
  }
  requestAnimationFrame(loop);
}

// Deterministic headless capture & test bridge.
window.__RIFLE_DEMO_STUDIO__ = {
  pause(on = true) { paused = Boolean(on); },
  setUiHidden(hide) {
    $('#ui-panel').style.display = hide ? 'none' : '';
    stage.classList.toggle('full', Boolean(hide));
    crosshair.style.display = !hide && state.cam === 'fps' && !state.compare ? 'block' : 'none';
  },
  configure({ style, demo, cam, lighting, compare, pass, orbitOverride } = {}) {
    let needRebuild = false;
    if (style && style !== state.style) { state.style = style; needRebuild = true; }
    if (demo && demo !== state.demo) { state.demo = demo; needRebuild = true; }
    if (lighting) state.lighting = lighting;
    if (typeof compare === 'boolean') state.compare = compare;
    if (pass) state.pass = pass;
    if (needRebuild) rebuildModels();
    else {
      origVM.setLighting(state.lighting);
      demoVM.setLighting(state.lighting);
      applyPass(origVM);
      applyPass(demoVM);
    }
    if (cam) setCameraPreset(cam);
    if (orbitOverride) {
      if (orbitOverride.yaw !== undefined) orbit.yaw = orbitOverride.yaw;
      if (orbitOverride.pitch !== undefined) orbit.pitch = orbitOverride.pitch;
      if (orbitOverride.dist !== undefined) orbit.dist = orbitOverride.dist;
      if (orbitOverride.target) orbit.target.set(...orbitOverride.target);
    }
    syncUI();
    for (const vm of [origVM, demoVM]) {
      vm.reset();
      vm.update(0.45, { equip: 1, grounded: true });
    }
    renderNow();
  },
  triggerFireFrame(overloadLevel = 0.85, showCrosshair = true) {
    for (const vm of [origVM, demoVM]) {
      vm.reset();
      vm.update(0.25, { equip: 1, grounded: true });
      vm.fire();
      vm.update(0.008, { equip: 1, grounded: true });
    }
    crosshair.style.display = showCrosshair && state.cam === 'fps' ? 'block' : 'none';
    renderNow();
  },
  measure: () => measureWeapon(demoVM),
  renderNow,
};

rebuildModels();
requestAnimationFrame(loop);
