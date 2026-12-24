import * as T from 'three';
import { DISTRICT_IDS, districtInfo } from './districts.js';
import { createMapScene, disposeMapScene } from './match-scene.js';
import { eyeHeight } from './player-collision.js';
import { applyAnisotropy, drawingScale, QUALITY_PRESETS } from './render-budget.js';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const status = $('status');
const hud = $('hud');
const hide = $('hide-ui');
const show = $('show-ui');
const mono = $('mono');
const divider = $('divider');
const grip = $('split-grip');
const modeButtons = [...document.querySelectorAll('[data-material-mode]')];
const modeNotes = {
  original: '原版表面 · 保留同一机位与光照',
  split: '左：原版　右：半写实 · 拖动分界对比同一画面',
  realistic: '半写实表面 · 仅替换已接入的试点材质',
};
const countFormat = new Intl.NumberFormat('zh-CN');
const { clamp, degToRad, radToDeg } = T.MathUtils;
const pitchLimit = Math.PI / 2 - .035;
const travelKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
const lookKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const shotNames = { vista: '全景', facade: '立面', lane: '通道', quay: '地标' };
const originUrl = new URL(window.location.href);
const district = districtInfo(originUrl.searchParams.get('map'));
const qualityParam = originUrl.searchParams.get('quality');
const preset = Object.hasOwn(QUALITY_PRESETS, qualityParam) ? qualityParam : 'high';
const quality = QUALITY_PRESETS[preset];

function fillPicker(id, options, selected, param) {
  const picker = $(id);
  for (const [value, label] of options) picker.add(new Option(label, value));
  picker.value = selected;
  picker.addEventListener('change', () => {
    const url = new URL(originUrl);
    url.searchParams.set('map', district.id);
    url.searchParams.set('quality', preset);
    url.searchParams.set(param, picker.value);
    picker.value = selected; // A back/forward-cache restore still shows this page's scene.
    window.location.assign(url);
  });
}

function viewFromShot(name, detail, { x, y = eyeHeight(), z, yaw = 0, pitch = 0, fov = 65 }) {
  // The match camera takes pitch/yaw as YXZ Euler angles, not world-space offsets.
  const direction = new T.Vector3(0, 0, -1).applyEuler(new T.Euler(pitch, yaw, 0, 'YXZ'));
  return { name, detail, eye: [x, y, z], target: direction.add(new T.Vector3(x, y, z)).toArray(), fov };
}
function fallbackViews(shots, spawn) {
  return [
    viewFromShot('出生点', '从默认出生点开始巡览。', spawn),
    ...Object.entries(shots).map(([key, shot]) => viewFromShot(shotNames[key] ?? key, '地图预设机位', shot)),
  ];
}
function keyLabel(code) {
  return code.replace(/^(?:Key|Digit)/, '');
}

async function openPreview() {
  $('district-number').textContent = `EMBER QUAY / ${district.number}`;
  $('district-name').textContent = district.name;
  canvas.setAttribute('aria-label', `可自由移动的${district.name}三维实景`);
  document.title = `${district.name} · 地图美术实验室`;
  status.firstElementChild.textContent = `正在载入${district.name}实景…`;
  fillPicker('map-select', DISTRICT_IDS.map(id => [id, districtInfo(id).name]), district.id, 'map');
  fillPicker('quality-select', Object.entries(QUALITY_PRESETS).map(([id, { label }]) => [id, label]), preset, 'quality');

  const { scene, camera, sun, landscape, streetMirror, map, shots, defaultSpawn } = await createMapScene(district.id);
  // An authored tour can add detail stops and key bindings without a page fork.
  const { artLab } = map;
  const views = artLab?.views?.length ? artLab.views : fallbackViews(shots, defaultSpawn);
  const isView = index => Number.isInteger(index) && index >= 0 && index < views.length;
  const firstMaterialView = isView(artLab?.firstMaterialView) ? artLab.firstMaterialView : views.length;
  const initialView = firstMaterialView < views.length ? firstMaterialView : 0;
  const shortcuts = new Map();
  const digitCount = Math.min(10, views.length);
  for (let i = 0; i < digitCount; i++) shortcuts.set(`Digit${(i + 1) % 10}`, i);
  for (const [code, index] of Object.entries(artLab?.shortcuts ?? {})) {
    if (/^(?:Key[A-Z]|Digit\d)$/.test(code) && !travelKeys.has(code) && code !== 'KeyG' && code !== 'KeyH' && isView(index)) {
      shortcuts.set(code, index);
    }
  }
  const digitGuide = digitCount === 10 ? '1–9 / 0' : digitCount > 1 ? `1–${digitCount}` : '1';
  const guide = [...shortcuts].filter(([code]) => code.startsWith('Key')).map(([code, index]) => `${keyLabel(code)} ${views[index].name}`);
  $('guide-key').textContent = [
    '拖拽或方向键转头', 'WASD 平移', 'Q/E 升降', 'Shift 加速', `${digitGuide} 机位`, ...guide, 'G 灰度', 'H 隐藏',
  ].join(' · ');

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.info.autoReset = false;
  const hasShadows = quality.shadow > 0;
  renderer.shadowMap.enabled = hasShadows;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = hasShadows;
  if (hasShadows) {
    sun.shadow.mapSize.set(quality.shadow, quality.shadow);
  }
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = hasShadows;
  // Freeze the map's ambient animation at the match's initial state for repeatable comparisons.
  landscape?.update(0);

  let materialPilot = map.materialPilot;
  let pilotNotice = '';
  if (materialPilot) {
    try {
      await materialPilot.load();
    } catch (error) {
      materialPilot.dispose();
      materialPilot = null;
      pilotNotice = `半写实材质未能加载，已保留原版。${error?.message ?? ''}`;
      console.warn('Map art material pilot unavailable:', error);
    }
  } else {
    pilotNotice = '此地图尚未接入材质对比，可正常浏览原版。';
  }
  if (pilotNotice) {
    $('material-error').textContent = pilotNotice;
    $('material-error').hidden = false;
  }

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  enablePilot(false);
  applyAnisotropy(scene, quality.anisotropy, anisotropy);
  if (materialPilot) {
    enablePilot(true);
    applyAnisotropy(scene, quality.anisotropy, anisotropy);
    enablePilot(false);
  }

  const keys = new Set();
  const touchMoves = new Map();
  const displacement = new T.Vector3();
  const aim = new T.Vector3();
  const stats = { original: $('stats-original'), realistic: $('stats-realistic') };
  let viewIndex = initialView, drag = null, splitDrag = null, frame = 0, previous = 0, lost = false;
  let running = false, mode, split = .5;

  $('tour-stops').hidden = firstMaterialView === 0;
  $('material-stops').hidden = firstMaterialView === views.length;
  const buttons = views.map(({ name }, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'stop';
    const bindings = [...shortcuts].filter(([, index]) => index === i).map(([code]) => keyLabel(code));
    if (bindings.length) button.setAttribute('aria-keyshortcuts', bindings.join(' '));
    const label = document.createElement('small');
    label.textContent = String(i + 1).padStart(2, '0');
    label.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = name;
    button.title = name;
    button.append(label, title);
    button.addEventListener('click', () => setView(i));
    $(i < firstMaterialView ? 'tour-stops' : 'material-stops').append(button);
    return button;
  });

  function setFov() {
    // On portrait screens keep more of the scene horizontally without cropping the canvas.
    const angle = Math.tan(degToRad(views[viewIndex].fov) / 2);
    camera.fov = Math.min(94, 2 * radToDeg(Math.atan(angle * Math.max(1, .9 / camera.aspect))));
    camera.updateProjectionMatrix();
  }
  function setView(index) {
    const view = views[index];
    viewIndex = index;
    camera.position.fromArray(view.eye);
    camera.lookAt(aim.fromArray(view.target));
    setFov();
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    $('view-index').textContent = `机位 ${String(index + 1).padStart(2, '0')} / ${String(views.length).padStart(2, '0')}`;
    $('view-name').textContent = view.name;
    $('view-detail').textContent = view.detail ?? '';
    invalidate();
  }
  function resize() {
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    camera.aspect = width / height;
    setFov();
    renderer.setDrawingBufferSize(width, height, drawingScale({ width, height, dpr: devicePixelRatio, preset }));
    $('resolution').textContent = `${canvas.width} × ${canvas.height} px`;
    invalidate();
  }
  function setMode(next) {
    if (mode === next || (next !== 'original' && !materialPilot)) return;
    mode = next;
    divider.hidden = mode !== 'split';
    if (divider.hidden) splitDrag = null;
    $('mode-note').textContent = materialPilot ? modeNotes[mode] : '';
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.materialMode === mode));
    for (const [variant, row] of Object.entries(stats)) row.hidden = mode !== 'split' && mode !== variant;
    invalidate();
  }
  function setSplit(next) {
    next = clamp(next, .08, .92);
    if (split === next) return;
    split = next;
    divider.style.setProperty('--split', `${split * 100}%`);
    const percent = Math.round(split * 100);
    grip.setAttribute('aria-valuenow', String(percent));
    grip.setAttribute('aria-valuetext', `原版占 ${percent}%`);
    invalidate();
  }
  function turn(yaw, pitch) {
    // createMapScene uses YXZ: yaw stays on world up, with no camera roll.
    camera.rotation.y += yaw;
    camera.rotation.x = clamp(camera.rotation.x + pitch, -pitchLimit, pitchLimit);
  }
  function down(code) {
    if (keys.has(code)) return true;
    for (const held of touchMoves.values()) if (held === code) return true;
    return false;
  }
  function motion(dt) {
    const axis = (positive, negative) => Number(down(positive)) - Number(down(negative));
    turn(axis('ArrowLeft', 'ArrowRight') * dt * 1.45, axis('ArrowUp', 'ArrowDown') * dt * 1.45);
    const yaw = camera.rotation.y;
    const forward = axis('KeyW', 'KeyS'), strafe = axis('KeyD', 'KeyA');
    displacement.set(strafe * Math.cos(yaw) - forward * Math.sin(yaw), axis('KeyE', 'KeyQ'),
      -strafe * Math.sin(yaw) - forward * Math.cos(yaw));
    const speed = down('ShiftLeft') || down('ShiftRight') ? 18 : 6;
    camera.position.addScaledVector(displacement.normalize(), speed * dt).clampScalar(-100, 100);
    camera.position.y = clamp(camera.position.y, .3, 100);
  }
  function invalidate() {
    if (running && !frame && !lost) frame = requestAnimationFrame(draw);
  }
  function enablePilot(enabled) {
    if (materialPilot && materialPilot.active !== enabled) materialPilot.setEnabled(enabled);
  }
  function renderVariant(variant, x, width) {
    enablePilot(variant === 'realistic');
    const start = performance.now();
    renderer.info.reset();
    renderer.setScissorTest(false);
    // Update the shared reflection target for this variant before clipping either side.
    streetMirror?.update(renderer, camera, quality.reflection, 0);
    if (width !== undefined) {
      const ratio = renderer.getPixelRatio();
      renderer.setScissor(x / ratio, 0, width / ratio, canvas.height / ratio);
      renderer.setScissorTest(true);
    }
    renderer.render(scene, camera);
    const ms = performance.now() - start;
    const { calls, triangles } = renderer.info.render;
    const cells = stats[variant].cells;
    cells[1].textContent = countFormat.format(calls);
    cells[2].textContent = countFormat.format(triangles);
    cells[3].textContent = `${ms.toFixed(2)} ms`;
  }
  function draw(now) {
    frame = 0;
    const moving = touchMoves.size || [...keys].some(code => travelKeys.has(code) || lookKeys.has(code));
    if (moving) motion(previous ? Math.min((now - previous) / 1000, .05) : 1 / 60);
    if (renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate) {
      // Bake from the complete original scene, not the mirror or a clipped view.
      enablePilot(false);
      renderer.setScissorTest(false);
      renderer.render(scene, camera);
    }
    if (mode === 'split') {
      const cut = Math.round(canvas.width * split);
      // Both variants use one full viewport and projection. Only the scissor changes.
      renderVariant('original', 0, cut);
      renderVariant('realistic', cut, canvas.width - cut);
      renderer.setScissorTest(false);
    } else {
      renderVariant(mode);
    }
    status.hidden = true;
    previous = moving ? now : 0;
    if (moving) invalidate();
  }

  function toggleMono() {
    mono.setAttribute('aria-pressed', String(canvas.classList.toggle('mono')));
  }
  function setUi(visible, focus) {
    hud.hidden = !visible;
    show.hidden = visible;
    touchMoves.clear();
    splitDrag = null;
    if (focus) (visible ? hide : show).focus();
  }
  for (const button of modeButtons) {
    button.disabled = !materialPilot && button.dataset.materialMode !== 'original';
    button.addEventListener('click', () => setMode(button.dataset.materialMode));
  }
  grip.addEventListener('pointerdown', event => {
    if (splitDrag || event.button !== 0) return;
    splitDrag = { id: event.pointerId, offset: event.clientX - divider.getBoundingClientRect().left };
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => {
    if (splitDrag?.id !== event.pointerId) return;
    const { left, width } = canvas.getBoundingClientRect();
    if (width) setSplit((event.clientX - left - splitDrag.offset) / width);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    grip.addEventListener(name, event => { if (splitDrag?.id === event.pointerId) splitDrag = null; });
  }
  grip.addEventListener('keydown', event => {
    const next = { ArrowLeft: split - .02, ArrowDown: split - .02, ArrowRight: split + .02, ArrowUp: split + .02, Home: .08, End: .92 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    setSplit(next);
  });
  mono.addEventListener('click', toggleMono);
  hide.addEventListener('click', () => setUi(false, true));
  show.addEventListener('click', () => setUi(true, true));

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLSelectElement) return;
    const { code } = event;
    if (travelKeys.has(code) || lookKeys.has(code) || code === 'ShiftLeft' || code === 'ShiftRight') {
      event.preventDefault();
      keys.add(code);
      invalidate();
    } else if (!event.repeat) {
      if (shortcuts.has(code)) setView(shortcuts.get(code));
      else if (code === 'KeyG') toggleMono();
      else if (code === 'KeyH' || (code === 'Escape' && hud.hidden)) setUi(hud.hidden, false);
    }
  });
  window.addEventListener('keyup', event => keys.delete(event.code));

  canvas.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(drag.id);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const sensitivity = event.pointerType === 'mouse' ? .004 : .005;
    turn((drag.x - event.clientX) * sensitivity, (drag.y - event.clientY) * sensitivity);
    drag.x = event.clientX;
    drag.y = event.clientY;
    invalidate();
  });
  function stopDrag(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    canvas.classList.remove('dragging');
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, stopDrag);
  for (const button of document.querySelectorAll('[data-move]')) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      touchMoves.set(event.pointerId, button.dataset.move);
      invalidate();
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(name, event => touchMoves.delete(event.pointerId));
    }
  }
  function clearInput() {
    drag = splitDrag = null;
    canvas.classList.remove('dragging');
    keys.clear();
    touchMoves.clear();
    previous = 0;
  }
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', event => {
    clearInput();
    if (event.persisted) return;
    running = false;
    cancelAnimationFrame(frame);
    materialPilot?.dispose();
    streetMirror?.dispose();
    disposeMapScene(scene);
    renderer.dispose();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
    clearInput();
    status.hidden = false;
    status.firstElementChild.textContent = '图形上下文已暂停，等待恢复。若未恢复，请刷新页面。';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    renderer.shadowMap.enabled = hasShadows;
    renderer.shadowMap.type = T.PCFShadowMap;
    sun.castShadow = hasShadows;
    if (hasShadows) {
      sun.shadow.mapSize.set(quality.shadow, quality.shadow);
    }
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = sun.shadow.needsUpdate = hasShadows;
    renderer.info.autoReset = false;
    resize();
  });

  resize();
  setView(initialView);
  setMode(materialPilot ? 'split' : 'original');
  running = true;
  draw(performance.now());
  hud.hidden = false;
}

openPreview().catch(error => {
  console.error(error);
  status.firstElementChild.textContent = `未能载入${district.name}。请确认浏览器支持 WebGL 2，并通过项目开发服务打开 /map-art.html 后重试。`;
});
