// Browser module for capture-reload-frames.mjs. Plays the production first-person rig
// through a real-time reload at 120 Hz and returns the frames at the requested progress points.
import * as THREE from 'three';
import { createViewmodel } from '../src/viewmodel.js';

export async function playReload({ kind, hand, weapon, duration, marks, width, height }) {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x6f7780, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const model = createViewmodel(kind, { handStyle: hand, weaponStyle: weapon });
  model.resize(width / height);
  model.reset();
  const dt = 1 / 120, frames = [];
  for (let i = 0; i < 60; i++) model.update(dt, { raise: 1 });
  let next = 0;
  for (let t = 0; next < marks.length; t += dt) {
    const reload = Math.min(1, t / duration);
    model.update(dt, { raise: 1, reload: reload < 1 ? reload : 0 });
    if (reload + 1e-9 >= marks[next]) {
      renderer.render(model.scene, model.camera);
      frames.push({ mark: marks[next], progress: reload, png: canvas.toDataURL('image/png') });
      next++;
    }
  }
  renderer.dispose();
  return frames;
}

// Fires once from a settled hip pose and returns the frames at the requested times (seconds).
export async function playFire({ kind, hand, weapon, marks, width, height }) {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x6f7780, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const model = createViewmodel(kind, { handStyle: hand, weaponStyle: weapon });
  model.resize(width / height);
  model.reset();
  const dt = 1 / 120, frames = [];
  for (let i = 0; i < 120; i++) model.update(dt, { raise: 1 });
  renderer.render(model.scene, model.camera);
  frames.push({ mark: -1, progress: -1, png: canvas.toDataURL('image/png') });
  model.fire();
  let next = 0;
  for (let t = dt; next < marks.length; t += dt) {
    model.update(dt, { raise: 1 });
    if (t + 1e-9 >= marks[next]) {
      renderer.render(model.scene, model.camera);
      frames.push({ mark: marks[next], progress: t, png: canvas.toDataURL('image/png') });
      next++;
    }
  }
  renderer.dispose();
  return frames;
}
