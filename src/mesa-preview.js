import * as T from 'three';
import { createMapScene } from './match-scene.js';
import { applyAnisotropy, drawingScale, QUALITY_PRESETS } from './render-budget.js';

// Same world and lighting as a match. The first nine stops are at standing eye level.
const views = [
  { name: '日门市集', detail: '从南侧出生点沿市集走向日门。', eye: [-1.4, 1.62, 20.8], target: [0, 4.15, -2], fov: 69 },
  { name: '穹顶水院', detail: '从西侧水道看蓄水院。', eye: [-7.7, 1.62, .7], target: [-13, 3.95, -9], fov: 70 },
  { name: '断崖王陵', detail: '从北路斜望岩壁。', eye: [18.6, 1.62, -21.7], target: [12.65, 3.65, -12.6], fov: 68 },
  { name: '发掘营地', detail: '从南巷看东侧发掘工地。', eye: [6.25, 1.62, 18.7], target: [13.1, 3.2, 11.6], fov: 69 },
  { name: '北庭星仪', detail: '沿北墙回看星仪与日门背面的月牙。', eye: [-3.8, 1.62, -22.4], target: [.3, 3.7, -14.2], fov: 70 },
  { name: '染坊街角', detail: '从西南巷口看晾布阳台和转角。', eye: [-19.7, 1.62, 17.9], target: [-13.4, 2.65, 11.6], fov: 68 },
  { name: '西岸水道', detail: '从巷口望向绿洲和水渠。', eye: [-19.6, 1.62, 5.1], target: [-27, 3.5, -.4], fov: 69 },
  { name: '猎隼与石王', detail: '从东廊外沿看石隼和远处倒下的王冠。', eye: [21.3, 1.62, 5.15], target: [27.5, 2.35, 3.2], fov: 66 },
  { name: '花与陶罐', detail: '沿水院墙根近看花丛和陶器。', eye: [-14.17, 1.62, -4.36], target: [-12.17, .38, -6.29], fov: 62 },
  { name: '遗迹鸟瞰', detail: '从正南上空辨认中央大道和两侧地标。', eye: [0, 54, 27], target: [0, 0, 0], fov: 58 },
  { name: '睡莲池', detail: '站在南侧石阶，沿池边移动看水中倒影。', eye: [-17.99, 2.34, 2.48], target: [-17.16, 1.44, -.55], fov: 65 },
  { name: '染坊总览', detail: '从街对面同时看砂岩墙脚、木门、铺地与灰泥。', eye: [-16.85, 1.78, 19.45], target: [-13.25, 2.25, 13.55], fov: 65 },
  { name: '砂岩近看', detail: '贴近染坊墙脚，看露出的砌石和砂岩表面。', eye: [-15.85, 1.1, 15.15], target: [-15.56, .59, 13.53], fov: 52 },
  { name: '木材近看', detail: '对准染坊正面的蓝绿木门，看竖向门板和横档。', eye: [-10.4, 1.57, 15.4], target: [-10.76, 1.4, 13.72], fov: 50 },
  { name: '地面近看', detail: '压低视线，看染坊门前石板的纹理和接缝。', eye: [-13.55, 1.50, 17.15], target: [-13.45, .01, 15.35], fov: 56 },
  { name: '灰泥近看', detail: '靠近转角的剥蚀处，对比浅色石灰灰泥与露出的底层。', eye: [-15.8, 1.9, 15.0], target: [-15.74, 1.82, 13.58], fov: 52 },
];
const firstMaterialView = 11;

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
  realistic: '半写实表面 · 仅替换四类试点材质',
};
const countFormat = new Intl.NumberFormat('zh-CN');
const { clamp, degToRad, radToDeg } = T.MathUtils;
const pitchLimit = Math.PI / 2 - .035;
const travelKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
const lookKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

async function openPreview() {
  const { scene, camera, sun, streetMirror, map } = await createMapScene('ruins');
  const { materialPilot } = map;
  let pilotReady = false;
  try {
    if (!materialPilot) throw new Error('地图未提供材质试点接口。');
    await materialPilot.load();
    pilotReady = true;
  } catch (error) {
    const notice = $('material-error');
    notice.textContent = `半写实材质未能加载，已保留原版。${error?.message || ''}`;
    notice.hidden = false;
    console.warn('Red Mesa material pilot unavailable:', error);
  }
  materialPilot?.setEnabled(false);

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const preset = matchMedia('(pointer: coarse)').matches ? 'balanced' : 'high';
  const quality = QUALITY_PRESETS[preset];
  sun.shadow.mapSize.set(quality.shadow, quality.shadow);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  applyAnisotropy(scene, quality.anisotropy, anisotropy);
  if (pilotReady) {
    materialPilot.setEnabled(true);
    applyAnisotropy(scene, quality.anisotropy, anisotropy);
    materialPilot.setEnabled(false);
  }

  const keys = new Set();
  const touchMoves = new Map();
  const displacement = new T.Vector3();
  const aim = new T.Vector3();
  const stats = { original: $('stats-original'), realistic: $('stats-realistic') };
  let viewIndex = firstMaterialView, drag = null, splitDrag = null, frame = 0, previous = 0, lost = false;
  let running = false, pilotEnabled = false, mode, split = .5;

  const buttons = views.map(({ name }, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'stop';
    if (i < firstMaterialView) button.setAttribute('aria-keyshortcuts', i === 10 ? 'P' : String((i + 1) % 10));
    const label = document.createElement('small');
    label.textContent = String(i + 1).padStart(2, '0');
    label.setAttribute('aria-hidden', 'true');
    button.append(label, name);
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
    $('view-detail').textContent = view.detail;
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
    if (mode === next || (next !== 'original' && !pilotReady)) return;
    mode = next;
    divider.hidden = mode !== 'split';
    if (divider.hidden) splitDrag = null;
    $('mode-note').textContent = modeNotes[mode];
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
    if (pilotEnabled === enabled) return;
    materialPilot.setEnabled(enabled);
    pilotEnabled = enabled;
  }
  function renderVariant(variant, x, width) {
    enablePilot(variant === 'realistic');
    const start = performance.now();
    renderer.info.reset();
    renderer.setScissorTest(false);
    // The reflection target is shared. Render each variant's mirror with the
    // full camera before scissoring, then consume it before changing materials.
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
    if (renderer.shadowMap.needsUpdate) {
      // Bake once from the complete original scene, not from the reflected
      // camera (which temporarily hides receivers). Both modes reuse the map.
      enablePilot(false);
      renderer.setScissorTest(false);
      renderer.render(scene, camera);
    }
    if (mode === 'split') {
      const cut = Math.round(canvas.width * split);
      // Leave viewport and projection unchanged: the scissor only clips pixels.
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
    button.disabled = !pilotReady && button.dataset.materialMode !== 'original';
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
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { code } = event;
    if (travelKeys.has(code) || lookKeys.has(code) || code === 'ShiftLeft' || code === 'ShiftRight') {
      event.preventDefault();
      keys.add(code);
      invalidate();
    } else if (!event.repeat) {
      const slot = /^Digit([0-9])$/.exec(code);
      if (slot) setView((Number(slot[1]) + 9) % 10);
      else if (code === 'KeyP') setView(10);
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
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = sun.shadow.needsUpdate = true;
    renderer.info.autoReset = false;
    resize();
  });

  resize();
  setView(firstMaterialView);
  setMode(pilotReady ? 'split' : 'original');
  running = true;
  draw(performance.now());
  hud.hidden = false;
}

openPreview().catch(error => {
  console.error(error);
  status.firstElementChild.textContent = '未能载入赤岩遗迹。请确认浏览器支持 WebGL 2，并通过项目开发服务打开 /mesa.html 后重试。';
});
