// Loaded only by the fixed-step, input-free shots runner. Read before WebGL
// discards the drawing buffer. WebGL rows run bottom to top.
import { measureComfort } from './comfort-metrics.mjs';

export function sampleMap(map) {
  const api = window.__ember;
  const gl = document.querySelector('canvas.game-canvas').getContext('webgl2');
  const width = 480, height = 270, fov = 65;
  const views = api.comfortViews();
  if (!/SwiftShader/i.test(api.gpu())) throw Error(`${map}: expected SwiftShader, got ${api.gpu()}`);
  const results = [];
  const names = ['spawn', 'lane', 'facade'];
  if (map === 'cyber') {
    views.turbine = {x: 4.5, y: 1.62, z: -10, yaw: Math.PI, pitch: .91};
    names.push('turbine');
  }
  for (const view of names) {
    const cam = views[view];
    if (!cam || ![cam.x, cam.y, cam.z, cam.yaw].every(Number.isFinite)) throw Error(`${map}/${view}: invalid camera`);
    const tilt = view === 'turbine' ? cam.pitch : 0;
    for (const [motion, degrees, ticks] of [['still', 0, 10], ['pan', .25, 2], ['turn', 3, 2]]) {
      const yaws = Array.from({length: 9}, (_, i) => cam.yaw + (i - 4) * degrees * Math.PI / 180);
      const frames = yaws.map(yaw => {
        api.lookAt({...cam, yaw, pitch: tilt, fov});
        api.step(ticks);
        const s = api.snapshot();
        const [pitch, heading, roll] = s.cameraAngles;
        if (s.district !== map || s.quality !== 'high' || s.fov !== fov || pitch !== tilt || heading !== yaw || roll !== 0 ||
            gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height || !(s.stats.triangles > 0))
          throw Error(`${map}/${view}: unexpected scene, preset, camera or viewport`);
        const rgba = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR || !rgba.some((v, i) => i % 4 !== 3 && v !== rgba[i % 4]))
          throw Error(`${map}/${view}: failed or blank readback`);
        return rgba;
      });
      if (degrees && !frames[0].some((v, i) => v !== frames.at(-1)[i])) throw Error(`${map}/${view}: frozen turn`);
      const metrics = measureComfort({frames, width, height, fov, yaws, pitch: tilt});
      results.push({map, view, motion, metrics});
    }
  }
  return results;
}
