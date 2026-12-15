import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBotModelKit } from '/src/bot-model.js';

const RAD2DEG = 180 / Math.PI;
const angleDiff = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const planeDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const UNIFORM_META = [
  { id: 0, name: 'Night Watch', headwear: 'FAST' },
  { id: 1, name: 'Pilot Service', headwear: 'CAP' },
  { id: 2, name: 'Railyard', headwear: 'FAST' },
  { id: 3, name: 'Towpath', headwear: 'FAST' },
  { id: 4, name: 'Customs', headwear: 'CAP' },
  { id: 5, name: 'Shore Survey', headwear: 'FAST' },
];

// ---------------------------------------------------------------------------
// Renderer & Valorant-style Neutral-Dark Studio Scene
// ---------------------------------------------------------------------------
const glCanvas = document.getElementById('gl');
const sheetCanvas = document.getElementById('sheet');
const ctx2d = sheetCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b212b);
scene.fog = new THREE.FogExp2(0x1c222c, 0.026);

// Subtle studio reflections for eyewear lenses, metal buckles, and polymer trim.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

// Gradient backdrop dome so silhouette edges read cleanly against neutral-dark slate.
function createBackdropDome() {
  const geo = new THREE.SphereGeometry(48, 32, 24);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0x2a313e);
  const mid = new THREE.Color(0x1e2430);
  const high = new THREE.Color(0x12161e);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = THREE.MathUtils.clamp((pos.getY(i) + 4) / 36, 0, 1);
    if (ny < 0.35) tmp.copy(low).lerp(mid, ny / 0.35);
    else tmp.copy(mid).lerp(high, (ny - 0.35) / 0.65);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Mesh(geo, mat);
}
scene.add(createBackdropDome());

// Metric studio floor texture (1m major grid, 0.25m minor grid, subtle matte concrete grain).
function createFloorTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#252c37';
  g.fillRect(0, 0, size, size);

  // Subtle architectural noise so floor depth reads clearly without distracting from boots.
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 35 + ((Math.random() * 14) | 0);
    g.fillStyle = `rgba(${v},${v + 5},${v + 13},0.30)`;
    g.fillRect(x, y, 2, 2);
  }

  // Tile covers 2.0m x 2.0m -> 1m = 512px, 0.25m = 128px
  g.strokeStyle = '#313a48';
  g.lineWidth = 1.5;
  for (let p = 0; p <= size; p += 128) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
  }
  g.strokeStyle = '#475469';
  g.lineWidth = 3;
  for (let p = 0; p <= size; p += 512) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
  }
  // Metric crosshairs at 1m intersections
  g.strokeStyle = '#62738c';
  g.lineWidth = 2.5;
  for (const x of [0, 512, 1024]) {
    for (const y of [0, 512, 1024]) {
      g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x + 10, y); g.stroke();
      g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x, y + 10); g.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = 8;
  return tex;
}

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(72, 72),
  new THREE.MeshStandardMaterial({
    map: createFloorTexture(),
    roughness: 0.86,
    metalness: 0.04,
  })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = 0;
floor.receiveShadow = true;
scene.add(floor);

// Studio 3-point + hemisphere light rig (tracks active subject XZ so shadows stay sharp).
const hemiLight = new THREE.HemisphereLight(0xcde4ff, 0x3a404c, 1.32);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff0db, 2.85);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 20;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.014;
keyLight.shadow.radius = 2.2;
scene.add(keyLight, keyLight.target);

const rimLight = new THREE.DirectionalLight(0xa4d2ff, 1.60);
scene.add(rimLight, rimLight.target);

const fillLight = new THREE.DirectionalLight(0xd9e4f2, 0.58);
scene.add(fillLight, fillLight.target);

function aimLights(cx, cz, shadowHalfSpan = 2.2) {
  keyLight.position.set(cx + 3.6, 5.6, cz + 4.4);
  keyLight.target.position.set(cx, 0.85, cz);
  keyLight.target.updateMatrixWorld();
  const cam = keyLight.shadow.camera;
  cam.left = -shadowHalfSpan;
  cam.right = shadowHalfSpan;
  cam.top = shadowHalfSpan;
  cam.bottom = -shadowHalfSpan;
  cam.updateProjectionMatrix();

  rimLight.position.set(cx - 3.8, 3.9, cz - 4.8);
  rimLight.target.position.set(cx, 1.0, cz);
  rimLight.target.updateMatrixWorld();

  fillLight.position.set(cx - 3.6, 2.3, cz + 3.4);
  fillLight.target.position.set(cx, 0.9, cz);
  fillLight.target.updateMatrixWorld();
}

const camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.05, 100);
const actorStage = new THREE.Group();
scene.add(actorStage);

function enableShadows(root) {
  root.traverse(obj => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

function clearStage() {
  while (actorStage.children.length) actorStage.remove(actorStage.children[0]);
}

// ---------------------------------------------------------------------------
// Geometry & Telemetry Helpers
// ---------------------------------------------------------------------------
function measureBudget(model) {
  model.root.updateMatrixWorld(true);
  let meshes = 0;
  let triangles = 0;
  model.root.traverseVisible(part => {
    if (!part.isMesh) return;
    meshes++;
    const idx = part.geometry.index;
    triangles += idx ? idx.count / 3 : part.geometry.attributes.position.count / 3;
  });
  return { meshes, triangles: Math.round(triangles) };
}

function createTelemetrySampler(model) {
  const pelvis = model.root.getObjectByName('pelvis');
  const chest = model.root.getObjectByName('rib cage');
  const sides = ['left', 'right'].map(side => ({
    side,
    thigh: model.root.getObjectByName(`${side} femur`),
    shin: model.root.getObjectByName(`${side} knee`),
    kneeFlex: model.root.getObjectByName(`${side} knee trouser bend`),
    foot: model.root.getObjectByName(`${side} boot`),
    plant: null,
  }));

  const q = new THREE.Quaternion();
  const fwd = new THREE.Vector3();
  const vHip = new THREE.Vector3();
  const vKnee = new THREE.Vector3();
  const vAnkle = new THREE.Vector3();
  const vAxis = new THREE.Vector3();
  const vBend = new THREE.Vector3();
  const vRootFwd = new THREE.Vector3();

  let maxPelvisYawDeg = 0;
  let maxTorsoTwistDeg = 0;
  let maxKneeFootAngleDeg = 0;
  let maxKneePadFootAngleDeg = 0;
  let minInterFootClearanceM = Infinity;
  let minSignedLateralSepM = Infinity;
  let maxSupportFootSlipM = 0;
  let maxSupportFootSlipPct = 0;
  let maxGroundGapM = 0;
  let minSoleYM = Infinity;
  let ticks = 0;

  function sample() {
    model.root.updateMatrixWorld(true);
    const ap = model.artPose();
    ticks++;

    model.root.getWorldDirection(vRootFwd);
    const facingYaw = Math.atan2(vRootFwd.x, vRootFwd.z);

    pelvis.getWorldQuaternion(q);
    fwd.set(0, 0, 1).applyQuaternion(q);
    const pelvisYaw = Math.atan2(fwd.x, fwd.z);
    const pelvisYawDeg = angleDiff(facingYaw, pelvisYaw) * RAD2DEG;

    chest.getWorldQuaternion(q);
    fwd.set(0, 0, 1).applyQuaternion(q);
    const chestYaw = Math.atan2(fwd.x, fwd.z);
    const torsoTwistDeg = angleDiff(pelvisYaw, chestYaw) * RAD2DEG;

    maxPelvisYawDeg = Math.max(maxPelvisYawDeg, Math.abs(pelvisYawDeg));
    maxTorsoTwistDeg = Math.max(maxTorsoTwistDeg, Math.abs(torsoTwistDeg));

    const clearance = planeDist(ap.left.sole, ap.right.sole);
    minInterFootClearanceM = Math.min(minInterFootClearanceM, clearance);

    // Local +X axis of actor (where left is -X, right is +X in bot-model.js)
    const rightX = Math.cos(facingYaw);
    const rightZ = -Math.sin(facingYaw);
    const signedSep = (ap.right.sole[0] - ap.left.sole[0]) * rightX + (ap.right.sole[2] - ap.left.sole[2]) * rightZ;
    minSignedLateralSepM = Math.min(minSignedLateralSepM, signedSep);

    let tickMaxKneeFootDeg = 0;
    for (const s of sides) {
      const f = ap[s.side];
      const heel = f.heel;
      const toe = f.toe;
      const bootLen = Math.max(1e-4, dist3(heel, toe));
      minSoleYM = Math.min(minSoleYM, heel[1], toe[1]);

      if (f.support) {
        if (!s.plant) {
          s.plant = { heel: heel.slice(), toe: toe.slice() };
        }
        const slipM = Math.max(planeDist(heel, s.plant.heel), planeDist(toe, s.plant.toe));
        maxSupportFootSlipM = Math.max(maxSupportFootSlipM, slipM);
        maxSupportFootSlipPct = Math.max(maxSupportFootSlipPct, (slipM / bootLen) * 100);
        const gap = Math.max(Math.abs(heel[1]), Math.abs(toe[1]));
        maxGroundGapM = Math.max(maxGroundGapM, gap);
      } else {
        s.plant = null;
      }

      // Foot horizontal forward yaw from heel -> toe
      const footYaw = Math.atan2(toe[0] - heel[0], toe[2] - heel[2]);

      // Geometric knee bend pole in world XZ (perpendicular offset from hip-ankle line to knee)
      s.thigh.getWorldPosition(vHip);
      s.shin.getWorldPosition(vKnee);
      s.foot.getWorldPosition(vAnkle);
      vAxis.subVectors(vAnkle, vHip);
      const axisLenSq = Math.max(1e-6, vAxis.lengthSq());
      const projT = vBend.subVectors(vKnee, vHip).dot(vAxis) / axisLenSq;
      vBend.subVectors(vKnee, vHip).addScaledVector(vAxis, -projT);
      let kneeYaw;
      if (Math.hypot(vBend.x, vBend.z) > 1e-4) {
        kneeYaw = Math.atan2(vBend.x, vBend.z);
      } else {
        s.kneeFlex.getWorldQuaternion(q);
        fwd.set(0, 0, 1).applyQuaternion(q);
        kneeYaw = Math.atan2(fwd.x, fwd.z);
      }
      const kneeFootDeg = Math.abs(angleDiff(footYaw, kneeYaw) * RAD2DEG);
      maxKneeFootAngleDeg = Math.max(maxKneeFootAngleDeg, kneeFootDeg);
      tickMaxKneeFootDeg = Math.max(tickMaxKneeFootDeg, kneeFootDeg);

      // Knee pad forward (+Z of kneeFlex) vs foot forward
      s.kneeFlex.getWorldQuaternion(q);
      fwd.set(0, 0, 1).applyQuaternion(q);
      const padYaw = Math.atan2(fwd.x, fwd.z);
      const padFootDeg = Math.abs(angleDiff(footYaw, padYaw) * RAD2DEG);
      maxKneePadFootAngleDeg = Math.max(maxKneePadFootAngleDeg, padFootDeg);
    }

    return {
      pelvisYawDeg,
      torsoTwistDeg,
      kneeFootDeg: tickMaxKneeFootDeg,
      supportL: !!ap.left.support,
      supportR: !!ap.right.support,
      clearance,
      signedSep,
    };
  }

  function summary() {
    const r = (v, d = 2) => Number(v.toFixed(d));
    return {
      ticks,
      maxPelvisYawDeg: r(maxPelvisYawDeg, 2),
      maxTorsoTwistDeg: r(maxTorsoTwistDeg, 2),
      maxKneeFootAngleDeg: r(maxKneeFootAngleDeg, 2),
      maxKneePadFootAngleDeg: r(maxKneePadFootAngleDeg, 2),
      minInterFootClearanceM: r(minInterFootClearanceM, 4),
      minSignedLateralSeparationM: r(minSignedLateralSepM, 4),
      maxSupportFootSlipM: r(maxSupportFootSlipM, 4),
      maxSupportFootSlipPctBootLen: r(maxSupportFootSlipPct, 2),
      maxGroundGapM: r(maxGroundGapM, 4),
      minSoleYM: r(minSoleYM, 4),
    };
  }

  return { sample, summary };
}

// ---------------------------------------------------------------------------
// Compositing & Panel Rendering Helpers
// ---------------------------------------------------------------------------
function initSheet(width, height, title, subtitle = '') {
  sheetCanvas.width = width;
  sheetCanvas.height = height;
  ctx2d.fillStyle = '#141820';
  ctx2d.fillRect(0, 0, width, height);
  return { width, height, title, subtitle };
}

function drawHeaderBar(width, title, subtitle) {
  ctx2d.fillStyle = 'rgba(15, 19, 27, 0.84)';
  ctx2d.fillRect(0, 0, width, 40);
  ctx2d.fillStyle = '#d3a76a';
  ctx2d.fillRect(0, 39, width, 1);

  ctx2d.font = '700 16px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx2d.fillStyle = '#edf2f7';
  ctx2d.textAlign = 'left';
  ctx2d.textBaseline = 'middle';
  ctx2d.fillText(title, 18, 20);

  if (subtitle) {
    ctx2d.font = '500 13px "JetBrains Mono", "Fira Code", monospace';
    ctx2d.fillStyle = '#9aa8bd';
    ctx2d.textAlign = 'right';
    ctx2d.fillText(subtitle, width - 18, 20);
  }
}

function renderPanel({
  x, y, w, h,
  camPos, camTarget, fov = 28,
  lightCenter = [camTarget[0], camTarget[2]],
  shadowHalfSpan = 2.2,
  label = '',
  sublabel = '',
  footer = '',
  borderColor = 'rgba(130, 150, 178, 0.25)',
}) {
  renderer.setSize(w, h, false);
  camera.fov = fov;
  camera.aspect = w / h;
  camera.position.set(camPos[0], camPos[1], camPos[2]);
  camera.lookAt(camTarget[0], camTarget[1], camTarget[2]);
  camera.updateProjectionMatrix();

  aimLights(lightCenter[0], lightCenter[1], shadowHalfSpan);
  renderer.render(scene, camera);
  ctx2d.drawImage(glCanvas, 0, 0, w, h, x, y, w, h);

  // Subtle panel frame
  ctx2d.strokeStyle = borderColor;
  ctx2d.lineWidth = 1;
  ctx2d.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  if (label) {
    const padX = 10;
    const pillH = sublabel ? 40 : 26;
    ctx2d.fillStyle = 'rgba(14, 18, 26, 0.78)';
    ctx2d.fillRect(x + 8, y + 8, Math.min(w - 16, Math.max(110, label.length * 8.5 + 24)), pillH);
    ctx2d.fillStyle = '#d3a76a';
    ctx2d.fillRect(x + 8, y + 8, 3, pillH);

    ctx2d.font = '700 13px "JetBrains Mono", "Fira Code", monospace';
    ctx2d.fillStyle = '#f1f5f9';
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'top';
    ctx2d.fillText(label, x + 8 + padX, y + 14);
    if (sublabel) {
      ctx2d.font = '500 11px "JetBrains Mono", "Fira Code", monospace';
      ctx2d.fillStyle = '#a7b6cb';
      ctx2d.fillText(sublabel, x + 8 + padX, y + 31);
    }
  }

  if (footer) {
    ctx2d.fillStyle = 'rgba(14, 18, 26, 0.80)';
    ctx2d.fillRect(x + 1, y + h - 28, w - 2, 27);
    ctx2d.font = '500 11px "JetBrains Mono", "Fira Code", monospace';
    ctx2d.fillStyle = '#cbd5e1';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText(footer, x + w / 2, y + h - 14);
  }
}

function projectToPanel(worldVec, panelX, panelY, panelW, panelH) {
  const v = worldVec.clone().project(camera);
  return [
    panelX + (v.x * 0.5 + 0.5) * panelW,
    panelY + (-v.y * 0.5 + 0.5) * panelH,
  ];
}

// ---------------------------------------------------------------------------
// Build Kit & Capture Suites
// ---------------------------------------------------------------------------
const kit = createBotModelKit();
const models = [];
const uniformBudgets = [];
for (let i = 0; i < 6; i++) {
  const m = kit.create(i);
  enableShadows(m.root);
  m.pose({ aim: 0.4, idle: 0 });
  uniformBudgets.push({
    index: i,
    name: UNIFORM_META[i].name,
    headwear: UNIFORM_META[i].headwear,
    ...measureBudget(m),
  });
  models.push(m);
}

const telemetryReport = {};

function captureLineup() {
  const W = 1920, H = 1080;
  initSheet(W, H, 'SQUAD LINEUP · ALL 6 UNIFORMS');
  clearStage();

  const xs = [-1.92, -1.15, -0.38, 0.38, 1.15, 1.92];
  const zs = [-0.34, 0.04, 0.30, 0.30, 0.04, -0.34];
  for (let i = 0; i < 6; i++) {
    const m = models[i];
    m.root.position.set(xs[i], 0, zs[i]);
    m.root.rotation.set(0, 0.22, 0);
    m.pose({ aim: 0.45, idle: 0, motion: false });
    actorStage.add(m.root);
  }

  renderPanel({
    x: 0, y: 40, w: W, h: H - 40,
    camPos: [0.68, 1.16, 5.85],
    camTarget: [0.0, 0.87, 0.0],
    fov: 25,
    lightCenter: [0, 0],
    shadowHalfSpan: 3.6,
    borderColor: 'transparent',
  });

  // Project each uniform's ground anchor so labels sit cleanly beneath each boot pair.
  for (let i = 0; i < 6; i++) {
    const [sx, sy] = projectToPanel(new THREE.Vector3(xs[i], 0, zs[i]), 0, 40, W, H - 40);
    const meta = UNIFORM_META[i];
    const b = uniformBudgets[i];
    const boxW = 192;
    const boxH = 48;
    const bx = Math.round(sx - boxW / 2);
    const by = Math.min(H - boxH - 18, Math.round(sy + 26));
    ctx2d.fillStyle = 'rgba(14, 18, 26, 0.84)';
    ctx2d.fillRect(bx, by, boxW, boxH);
    ctx2d.fillStyle = meta.headwear === 'CAP' ? '#7dd3fc' : '#d3a76a';
    ctx2d.fillRect(bx, by, boxW, 2);

    ctx2d.font = '700 13px "JetBrains Mono", "Fira Code", monospace';
    ctx2d.fillStyle = '#f1f5f9';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'top';
    ctx2d.fillText(`U${i} · ${meta.name}`, bx + boxW / 2, by + 8);

    ctx2d.font = '500 11px "JetBrains Mono", "Fira Code", monospace';
    ctx2d.fillStyle = '#9aa8bd';
    ctx2d.fillText(`${meta.headwear} · ${b.meshes}m / ${(b.triangles / 1000).toFixed(1)}k tris`, bx + boxW / 2, by + 27);
  }

  drawHeaderBar(W, 'EMBER QUAY · SQUAD LINEUP (UNIFORMS 0–5)', 'Front-3/4 Studio · ACESFilmic · 1m Metric Grid');
  return sheetCanvas.toDataURL('image/png');
}

function captureHeroAngles() {
  const W = 1920, H = 1080;
  initSheet(W, H, 'HERO ANGLES · UNIFORM 0');
  clearStage();

  const hero = models[0];
  hero.root.position.set(0, 0, 0);
  hero.root.rotation.set(0, 0, 0);
  hero.pose({ aim: 0.50, idle: 0, motion: false });
  actorStage.add(hero.root);

  const panelW = W / 4;
  const panelH = H - 40;
  const dist = 5.10;
  const views = [
    { label: '01 · FRONT', sub: 'az 0° · Full Silhouette', az: 0, ty: 0.88, tz: 0.0, cy: 1.00 },
    { label: '02 · 3/4 FRONT', sub: 'az +36° · Support Side', az: 36, ty: 0.88, tz: 0.06, cy: 1.02 },
    { label: '03 · RIGHT PROFILE', sub: 'az -90° · Firing Side', az: -90, ty: 0.88, tz: 0.16, cy: 1.00 },
    { label: '04 · REAR 3/4', sub: 'az -145° · Pack & Nape', az: -145, ty: 0.88, tz: 0.02, cy: 1.02 },
  ];

  views.forEach((v, idx) => {
    const rad = (v.az * Math.PI) / 180;
    const cx = Math.sin(rad) * dist;
    const cz = v.tz + Math.cos(rad) * dist;
    renderPanel({
      x: idx * panelW,
      y: 40,
      w: panelW,
      h: panelH,
      camPos: [cx, v.cy, cz],
      camTarget: [0, v.ty, v.tz],
      fov: 28,
      lightCenter: [0, 0],
      shadowHalfSpan: 2.0,
      label: v.label,
      sublabel: v.sub,
    });
  });

  drawHeaderBar(W, 'HERO TURNAROUND · UNIFORM 0 (NIGHT WATCH · FAST HELMET)', `aim=0.50 · ${uniformBudgets[0].meshes} meshes / ${uniformBudgets[0].triangles} tris`);
  return sheetCanvas.toDataURL('image/png');
}

function captureCloseups() {
  const W = 1920, H = 1080;
  initSheet(W, H, 'DETAIL CLOSEUPS');
  const pw = W / 2;
  const ph = (H - 40) / 2;

  // TL: Uniform 0 Head / FAST Helmet / Eyewear / Headset
  clearStage();
  const u0 = models[0];
  u0.root.position.set(0, 0, 0);
  u0.root.rotation.set(0, 0, 0);
  u0.pose({ aim: 0.25, idle: 0, motion: false });
  actorStage.add(u0.root);
  renderPanel({
    x: 0, y: 40, w: pw, h: ph,
    camPos: [-0.26, 1.66, 0.70],
    camTarget: [0.0, 1.61, 0.02],
    fov: 28,
    lightCenter: [0, 0],
    shadowHalfSpan: 1.4,
    label: 'HEAD · UNIFORM 0 (FAST HELMET)',
    sublabel: 'Face · Visor Glint · NVG Shroud · Peltor Headset',
  });

  // TR: Uniform 1 Head / Cap / Eyewear / Headset
  clearStage();
  const u1 = models[1];
  u1.root.position.set(0, 0, 0);
  u1.root.rotation.set(0, 0, 0);
  u1.pose({ aim: 0.25, idle: 0, motion: false });
  actorStage.add(u1.root);
  renderPanel({
    x: pw, y: 40, w: pw, h: ph,
    camPos: [0.26, 1.66, 0.70],
    camTarget: [0.0, 1.61, 0.02],
    fov: 28,
    lightCenter: [0, 0],
    shadowHalfSpan: 1.4,
    label: 'HEAD · UNIFORM 1 (TACTICAL CAP)',
    sublabel: 'Face · Visor Glint · Cap Bill · Active Comms',
  });

  // BL: Uniform 0 Torso / Plate Carrier / Rifle / Gloves & Wrists
  clearStage();
  u0.root.position.set(0, 0, 0);
  u0.root.rotation.set(0, 0, 0);
  u0.pose({ aim: 0.72, idle: 0, motion: false });
  actorStage.add(u0.root);
  renderPanel({
    x: 0, y: 40 + ph, w: pw, h: ph,
    camPos: [0.64, 1.30, 1.38],
    camTarget: [-0.02, 1.24, 0.16],
    fov: 30,
    lightCenter: [0, 0],
    shadowHalfSpan: 1.6,
    label: 'TORSO · PLATE CARRIER, CARBINE & GLOVES',
    sublabel: 'Uniform 0 · aim=0.72 · JPC · Mag Pouches · Wrists & Watch',
  });

  // BR: Uniform 0 Lower Body / Holster / Cargo / Knee Pads / Boots
  clearStage();
  u0.root.position.set(0, 0, 0);
  u0.root.rotation.set(0, 0, 0);
  u0.pose({ aim: 0.45, idle: 0, motion: false });
  actorStage.add(u0.root);
  renderPanel({
    x: pw, y: 40 + ph, w: pw, h: ph,
    camPos: [-0.72, 0.58, 1.78],
    camTarget: [0.0, 0.48, 0.02],
    fov: 32,
    lightCenter: [0, 0],
    shadowHalfSpan: 1.6,
    label: 'LOWER BODY · HOLSTER, CARGO, KNEE PADS & BOOTS',
    sublabel: 'Uniform 0 · Drop-Leg Holster (-X) · Cargo (+X) · Ankle Tuck & Lug Soles',
  });

  drawHeaderBar(W, 'MATERIAL & DETAIL CLOSEUPS · HEAD, GEAR & FOOTWEAR', '2x2 Studio Inspection · 1920x1080');
  return sheetCanvas.toDataURL('image/png');
}

function captureStrafeRight() {
  const W = 1920, H = 800;
  initSheet(W, H, 'PURE LATERAL STRAFE RIGHT');
  clearStage();

  const actor = models[0];
  actor.root.position.set(0, 0, 0);
  actor.root.rotation.set(0, 0, 0); // Facing +Z
  actor.pose({ aim: 1, motion: false, dt: 0, idle: 0 });
  actor.pose({ aim: 1, motion: true, dt: 0, idle: 0 });
  actorStage.add(actor.root);

  const hz = 120;
  const dt = 1 / hz;
  const vx = 3.35;
  const totalTicks = 144; // 1.20s
  // 8 evenly-spaced frames from t = 0.08s to t = 1.20s
  const targetTimes = Array.from({ length: 8 }, (_, k) => 0.08 + (k * (1.20 - 0.08)) / 7);
  const captureTicks = new Map(targetTimes.map((t, idx) => [Math.round(t * hz), idx]));

  const telemetry = createTelemetrySampler(actor);
  const panelW = W / 8;
  const panelH = H - 40;
  const dist = 7.65;
  const camAz = (10 * Math.PI) / 180;

  let idle = 0;
  for (let tick = 1; tick <= totalTicks; tick++) {
    idle += dt;
    actor.root.position.x += vx * dt;
    actor.pose({ aim: 1, motion: true, dt, idle });
    const frameStats = telemetry.sample();

    if (captureTicks.has(tick)) {
      const idx = captureTicks.get(tick);
      const t = tick * dt;
      const ax = actor.root.position.x;
      const az = actor.root.position.z;
      const sup = (frameStats.supportL && frameStats.supportR)
        ? 'L+R'
        : (frameStats.supportL ? 'L' : (frameStats.supportR ? 'R' : 'AIR'));
      renderPanel({
        x: idx * panelW,
        y: 40,
        w: panelW,
        h: panelH,
        camPos: [ax + Math.sin(camAz) * dist, 1.06, az + Math.cos(camAz) * dist],
        camTarget: [ax, 0.86, az],
        fov: 28,
        lightCenter: [ax, az],
        shadowHalfSpan: 2.0,
        label: `t=${t.toFixed(2)}s`,
        sublabel: `SUP: ${sup}`,
        footer: `pelv ${frameStats.pelvisYawDeg.toFixed(0)}° · tw ${frameStats.torsoTwistDeg.toFixed(0)}° · kf ${frameStats.kneeFootDeg.toFixed(0)}°`,
      });
    }
  }

  const sum = telemetry.summary();
  telemetryReport['strafe-right'] = sum;
  drawHeaderBar(
    W,
    'LOCOMOTION · PURE LATERAL STRAFE RIGHT (vx=+3.35 m/s, facing +Z, aim=1, 120 Hz)',
    `maxPelvis ${sum.maxPelvisYawDeg}° · maxTwist ${sum.maxTorsoTwistDeg}° · maxKneeFoot ${sum.maxKneeFootAngleDeg}° · minClr ${sum.minInterFootClearanceM}m · slip ${sum.maxSupportFootSlipM}m`
  );
  return sheetCanvas.toDataURL('image/png');
}

function captureStrafeADAD() {
  const W = 1920, H = 800;
  initSheet(W, H, 'CS2 ADAD COUNTER-STRAFE REVERSAL');
  clearStage();

  const actor = models[0];
  actor.root.position.set(0, 0, 0);
  actor.root.rotation.set(0, 0, 0); // Facing +Z
  actor.pose({ aim: 1, motion: false, dt: 0, idle: 0 });
  actor.pose({ aim: 1, motion: true, dt: 0, idle: 0 });
  actorStage.add(actor.root);

  const hz = 120;
  const dt = 1 / hz;
  const t1 = 0.55; // +X for 0.55s (tick 66)
  const t2 = 1.10; // -X for 0.55s (tick 132)
  const t3 = 1.45; // +X for 0.35s (tick 174)
  const totalTicks = Math.round(t3 * hz);

  // 8 frames right across both direction reversals
  const shots = [
    { tick: 54, tag: '→' },
    { tick: 68, tag: '← REV1' },
    { tick: 80, tag: '←' },
    { tick: 102, tag: '←' },
    { tick: 124, tag: '←' },
    { tick: 136, tag: '→ REV2' },
    { tick: 150, tag: '→' },
    { tick: 168, tag: '→' },
  ];
  const captureMap = new Map(shots.map((s, idx) => [s.tick, { ...s, idx }]));

  const telemetry = createTelemetrySampler(actor);
  const panelW = W / 8;
  const panelH = H - 40;
  const dist = 7.65;
  const camAz = (10 * Math.PI) / 180;

  let idle = 0;
  for (let tick = 1; tick <= totalTicks; tick++) {
    const t = tick * dt;
    const vx = t <= t1 ? 3.35 : (t <= t2 ? -3.35 : 3.35);
    idle += dt;
    actor.root.position.x += vx * dt;
    actor.pose({ aim: 1, motion: true, dt, idle });
    const frameStats = telemetry.sample();

    if (captureMap.has(tick)) {
      const { idx, tag } = captureMap.get(tick);
      const ax = actor.root.position.x;
      const az = actor.root.position.z;
      const sup = (frameStats.supportL && frameStats.supportR)
        ? 'L+R'
        : (frameStats.supportL ? 'L' : (frameStats.supportR ? 'R' : 'AIR'));
      renderPanel({
        x: idx * panelW,
        y: 40,
        w: panelW,
        h: panelH,
        camPos: [ax + Math.sin(camAz) * dist, 1.06, az + Math.cos(camAz) * dist],
        camTarget: [ax, 0.86, az],
        fov: 28,
        lightCenter: [ax, az],
        shadowHalfSpan: 2.0,
        label: `t=${t.toFixed(2)}s ${tag}`,
        sublabel: `SUP: ${sup}`,
        footer: `pelv ${frameStats.pelvisYawDeg.toFixed(0)}° · tw ${frameStats.torsoTwistDeg.toFixed(0)}° · kf ${frameStats.kneeFootDeg.toFixed(0)}°`,
      });
    }
  }

  const sum = telemetry.summary();
  telemetryReport['strafe-adad'] = sum;
  drawHeaderBar(
    W,
    'LOCOMOTION · CS2 ADAD COUNTER-STRAFE (+0.55s → -0.55s → +0.35s, aim=1, 120 Hz)',
    `maxPelvis ${sum.maxPelvisYawDeg}° · maxTwist ${sum.maxTorsoTwistDeg}° · maxKneeFoot ${sum.maxKneeFootAngleDeg}° · minClr ${sum.minInterFootClearanceM}m · sep ${sum.minSignedLateralSeparationM}m`
  );
  return sheetCanvas.toDataURL('image/png');
}

function captureCrouchAndRun() {
  const W = 1920, H = 900;
  initSheet(W, H, 'SPRINT, BACKPEDAL & CROUCH');
  clearStage();

  const actor = models[0];
  actorStage.add(actor.root);

  const panelW = W / 4;
  const panelH = H - 40;
  const hz = 120;
  const dt = 1 / hz;

  function runScenario({ vx = 0, vz = 0, aim = 0, crouch = 0, duration = 0.65 }) {
    actor.root.position.set(0, 0, 0);
    actor.root.rotation.set(0, 0, 0);
    actor.pose({ aim, crouch, motion: false, dt: 0, idle: 0 });
    actor.pose({ aim, crouch, motion: true, dt: 0, idle: 0 });
    const ticks = Math.round(duration * hz);
    let idle = 0;
    for (let i = 1; i <= ticks; i++) {
      idle += dt;
      actor.root.position.x += vx * dt;
      actor.root.position.z += vz * dt;
      actor.pose({ aim, crouch, motion: true, dt, idle });
    }
    actor.root.updateMatrixWorld(true);
    return actor.artPose();
  }

  const scenarios = [
    {
      label: '01 · FORWARD SPRINT',
      sub: 'vz=+4.2 m/s · aim=0',
      cfg: { vz: 4.2, aim: 0, crouch: 0, duration: 0.64 },
      az: -42, dist: 5.05, ty: 0.88, cy: 1.02,
    },
    {
      label: '02 · BACKWARD BACKPEDAL',
      sub: 'vz=-3.0 m/s · aim=1',
      cfg: { vz: -3.0, aim: 1, crouch: 0, duration: 0.64 },
      az: 38, dist: 5.20, ty: 0.88, cy: 1.02,
    },
    {
      label: '03 · CROUCHED AIM',
      sub: 'crouch=1 · aim=1 · rest',
      cfg: { vx: 0, vz: 0, aim: 1, crouch: 1, duration: 0.30 },
      az: 32, dist: 4.25, ty: 0.68, cy: 0.86,
    },
    {
      label: '04 · CROUCHED STRAFE',
      sub: 'crouch=1 · vx=+2.1 m/s',
      cfg: { vx: 2.1, vz: 0, aim: 1, crouch: 1, duration: 0.65 },
      az: 18, dist: 4.45, ty: 0.68, cy: 0.86,
    },
  ];

  scenarios.forEach((sc, idx) => {
    const ap = runScenario(sc.cfg);
    const ax = actor.root.position.x;
    const azPos = actor.root.position.z;
    const rad = (sc.az * Math.PI) / 180;
    const sup = (ap.left.support && ap.right.support)
      ? 'L+R'
      : (ap.left.support ? 'L' : (ap.right.support ? 'R' : 'AIR'));
    renderPanel({
      x: idx * panelW,
      y: 40,
      w: panelW,
      h: panelH,
      camPos: [ax + Math.sin(rad) * sc.dist, sc.cy, azPos + Math.cos(rad) * sc.dist],
      camTarget: [ax, sc.ty, azPos],
      fov: 28,
      lightCenter: [ax, azPos],
      shadowHalfSpan: 2.0,
      label: sc.label,
      sublabel: sc.sub,
      footer: `t=${sc.cfg.duration.toFixed(2)}s · SUP: ${sup} · pelvisY=${ap.pelvis[1].toFixed(2)}m`,
    });
  });

  drawHeaderBar(W, 'LOCOMOTION & STANCES · SPRINT, BACKPEDAL, CROUCHED AIM & CROUCHED STRAFE', 'Uniform 0 · 120 Hz Motion Footwork');
  return sheetCanvas.toDataURL('image/png');
}

const SHEET_MAP = {
  'lineup': captureLineup,
  'hero-angles': captureHeroAngles,
  'closeups': captureCloseups,
  'strafe-right': captureStrafeRight,
  'strafe-adad': captureStrafeADAD,
  'crouch-and-run': captureCrouchAndRun,
};

window.__studio = {
  ready: true,
  sheetNames: Object.keys(SHEET_MAP),
  captureSheet(name) {
    const fn = SHEET_MAP[name];
    if (!fn) throw new Error(`Unknown sheet: ${name}`);
    return fn();
  },
  getMetrics() {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: {
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        toneMapping: 'ACESFilmicToneMapping',
        exposure: renderer.toneMappingExposure,
        outputColorSpace: renderer.outputColorSpace,
      },
      uniforms: uniformBudgets,
      strafe: telemetryReport,
    };
  },
};
