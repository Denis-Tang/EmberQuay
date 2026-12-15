import * as T from 'three';
import { createKnifeViewmodel, KNIFE_DRAW_TIME, KNIFE_LIGHT_CADENCE } from '../../src/knife-viewmodel.js';

const $ = selector => document.querySelector(selector);
const stage = $('#stage'), canvas = $('canvas'), slider = $('#time');
const clips = [...document.querySelectorAll('[data-clip]')];
const views = [...document.querySelectorAll('[data-view]')];
const hz = 120;
const repeat = $('#repeat');
const secondHit = Math.ceil(KNIFE_LIGHT_CADENCE * hz);
const sequences = {
  idle:    { end: 360, inputs: [] },
  inspect: { end: 360, inputs: [[0, 'inspect', true]] },
  slash:   { end: 138, inputs: [[0, 'slash'], [secondHit, 'slash']] },
  heavy:   { end: 120, inputs: [[0, 'heavySlash']] },
  draw:    { end: 96, inputs: [] },
  chain:   { end: 390, inputs: [[0, 'inspect', true], [252, 'slash'], [252 + secondHit, 'slash']] },
};
const hand = $('#hand'), knife = $('#knife'), bg = $('#bg');
const movie = $('video');
const mode = $('#switch');
function showMovie(on) {
  $('#interactive').hidden = on;
  $('#film').hidden = !on;
  $('#help').hidden = on;
  mode.textContent = on ? '看 3D' : '看视频';
  if (!on) movie.pause();
}
const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
if (gl) {
  startReview();
} else {
  $('#error').hidden = false;
  showMovie(true);
  if (movie) movie.preload = 'auto';
}

function startReview() {
  if (movie) {
    mode.hidden = false;
    mode.onclick = () => {
      setPlaying(false);
      showMovie($('#film').hidden);
      if (!$('#film').hidden) movie.play().catch(() => {});
    };
  }
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const vm = createKnifeViewmodel({ handStyle: hand.value, knifeStyle: knife.value });
  const orbit = new T.PerspectiveCamera(40, 1.6, .005, 10);
  const target = new T.Vector3(), eye = new T.Vector3();
  const root = vm.scene.getObjectByName('BalisongSpinHub');
  let clip, frame = 0, playing = false, last = 0, remainder = 0;
  let side = false, yaw = .96, pitch = .14, distance = .70;
  let events;
  if (!getComputedStyle(document.body).getPropertyValue('--harbor')) bg.options[0].remove();

  function render() {
    if (side) {
      root.getWorldPosition(target);
      eye.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw);
      orbit.position.copy(target).add(eye);
      orbit.lookAt(target);
    }
    renderer.render(vm.scene, side ? orbit : vm.camera);
    slider.value = frame;
    slider.style.setProperty('--t', (frame / slider.max) * 100 + '%');
    $('#clock').textContent = (frame / hz).toFixed(2) + ' / ' + (slider.max / hz).toFixed(2) + ' s';
  }
  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, 2048 / width));
    renderer.setSize(width, height, false);
    orbit.aspect = width / height;
    orbit.updateProjectionMatrix();
    vm.resize(orbit.aspect);
    vm.update(0);
    render();
  }
  function background() {
    stage.dataset.bg = side ? 'gray' : bg.value;
    bg.disabled = side;
    vm.setLighting(bg.value === 'harbor' ? 'harbor' : 'cyber');
    render();
  }
  function setPlaying(on) {
    playing = on;
    last = performance.now();
    remainder = 0;
    $('#run use').setAttribute('href', on ? '#pause' : '#play');
  }

  function dispatch() {
    for (const [at, action, state] of events) {
      if (frame === at) vm[action](state);
    }
  }

  // Seeking backwards replays the same input events, including any F presses.
  // The match's equip clock differs from the longer armory presentation.
  function rewind() {
    frame = 0;
    vm.reset();
    vm.update(0, { equip: clip === 'draw' ? 0 : 1 });
    dispatch();
  }
  function advance(to) {
    while (frame < to) {
      frame++;
      const equip = clip === 'draw' ? Math.min(1, frame / (KNIFE_DRAW_TIME * hz)) : 1;
      vm.update(1 / hz, { equip });
      dispatch();
    }
    render();
  }
  function select(next) {
    clip = next;
    for (const item of clips) {
      const selected = item.dataset.clip === clip;
      item.setAttribute('aria-pressed', selected);
      if (selected) $('#clipName').textContent = item.firstChild.data;
    }
  }
  function seek(next, at, fresh = false) {
    setPlaying(false);
    if (next !== clip || fresh) {
      select(next);
      const { end, inputs } = sequences[clip];
      slider.max = end;
      events = inputs.slice();
      rewind();
    } else if (at < frame) rewind();
    advance(Math.max(0, Math.min(Math.round(at), Number(slider.max))));
  }
  function play(next) {
    if (clip === 'inspect' && frame > 0 && (next === 'slash' || next === 'heavy')) {
      // Keep the current rig and append the chosen interruption to the timeline.
      // Rewinding then reproduces both the original F presses and the interruption.
      select(next);
      const { end, inputs } = sequences[next];
      events = events.filter(([at]) => at < frame);
      events.push(...inputs.map(([at, action]) => [frame + at, action]));
      slider.max = frame + end;
      $('#clipName').textContent = next === 'slash' ? '检视接轻击' : '检视接重击';
      dispatch();
      render();
    } else seek(next, 0, true);
    setPlaying(true);
  }
  function inspect() {
    if (clip !== 'inspect') return play('inspect');
    const on = !vm.artPose().inspecting;
    events = events.filter(([at]) => at < frame);
    events.push([frame, 'inspect', on]);
    vm.inspect(on);
    slider.max = frame + (on ? sequences.inspect.end : hz);
    setPlaying(true);
  }
  function toggle() {
    if (frame >= Number(slider.max)) seek(clip, 0);
    setPlaying(!playing);
  }
  function tick(now) {
    if (playing) {
      remainder += Math.min(.1, Math.max(0, now - last) / 1000) * hz * Number($('#speed').value);
      last = now;
      const steps = Math.floor(remainder);
      if (steps > 0) {
        remainder -= steps;
        advance(Math.min(Number(slider.max), frame + steps));
        if (frame >= Number(slider.max)) {
          if (repeat.getAttribute('aria-pressed') === 'true') rewind();
          else setPlaying(false);
        }
      }
    }
    requestAnimationFrame(tick);
  }
  for (const item of clips) item.onclick = () => item.dataset.clip === 'inspect' ? inspect() : play(item.dataset.clip);
  repeat.onclick = () => repeat.setAttribute('aria-pressed', repeat.getAttribute('aria-pressed') !== 'true');
  for (const item of views) item.onclick = () => {
    side = item.dataset.view === 'orbit';
    stage.classList.toggle('orbit', side);
    $('#hint').hidden = !side;
    for (const b of views) b.setAttribute('aria-pressed', b === item);
    background();
  };
  let drag;
  canvas.onpointerdown = e => {
    if (!side) return;
    drag = [e.clientX, e.clientY, yaw, pitch];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (!drag) return;
    yaw = drag[2] - (e.clientX - drag[0]) * .01;
    pitch = T.MathUtils.clamp(drag[3] + (e.clientY - drag[1]) * .01, -1.48, 1.48);
    render();
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onwheel = e => {
    if (!side) return;
    e.preventDefault();
    distance = T.MathUtils.clamp(distance * Math.exp(e.deltaY * .001), .2, 1.1);
    render();
  };
  slider.oninput = () => seek(clip, Number(slider.value));
  $('#run').onclick = toggle;
  function restart() {
    seek(clip, 0);
    setPlaying(true);
  }
  $('#again').onclick = restart;
  $('#back').onclick = () => seek(clip, frame - 1);
  $('#next').onclick = () => seek(clip, frame + 1);
  $('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('#player').requestFullscreen();
  $('#full').hidden = !document.fullscreenEnabled;
  bg.onchange = background;
  hand.onchange = knife.onchange = () => {
    vm.setStyles({ hand: hand.value, knife: knife.value });
    const at = frame;
    rewind();
    advance(at);
  };
  for (const menu of document.querySelectorAll('select')) menu.addEventListener('change', () => menu.blur());
  window.addEventListener('keydown', e => {
    if (!$('#film').hidden || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return;
    const action = {
      KeyF: inspect, KeyR: restart, Space: toggle,
      Digit1: () => play('idle'), Digit2: () => play('slash'), Digit3: () => play('heavy'), Digit4: () => play('draw'), Digit5: () => play('chain'),
      ArrowLeft: () => seek(clip, frame - 1), ArrowRight: () => seek(clip, frame + 1),
    }[e.code];
    if (!action) return;
    e.preventDefault();
    if (!e.repeat || e.code.startsWith('Arrow')) action();
  });
  seek('idle', 0);
  background();
  resize();
  new ResizeObserver(resize).observe(stage);
  requestAnimationFrame(tick);
  window.review = { seek, play, inspect };
}
