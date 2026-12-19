// Fixed rays in the centre of a 960 x 540 frame. X/Z are camera positions.
const half = Math.PI / 2;
const walls = {
  arcade: {east:[20,0,-half], west:[-20,1,half], north:[-2,-18,0], south:[1,18,Math.PI],
    tower:[2,6.7,-half], cabinet:[-1,-12, -half]},
  cyber: {pump:[2,10,half], east:[-1,10,-half], north:[2,-12,-half], west:[-1,-12,half],
    outer:[-18,21,Math.PI]},
};
const turns = [0,.25,1,3,-3,-.25,0];

// Keep the synchronous run matrix used by both shard planning and aggregation.
// The sampler also runs in the browser, where probes arrive as plain data.
export const materialPacks = typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.node
  ? await (await import('./material-packs.mjs')).discoverMaterialPacks()
  : new Map();

export function sampleSurface(map, quality, probes) {
  const api = window.__ember;
  const ultra = quality === 'ultra';
  if (ultra && !Object.keys(probes ?? {}).length) throw Error(`${map}: missing Ultra surface probes`);
  if (ultra && api.snapshot().scannedMaterials !== true) throw Error(`${map}: missing Ultra scanned materials`);
  const gl = document.querySelector('canvas.game-canvas').getContext('webgl2');
  const width = 960, height = 540, fov = 65;
  if (!/SwiftShader/i.test(api.gpu())) throw Error('surface gate requires SwiftShader');
  const pixels = new Uint8Array(width * height * 4);
  const views = ultra ? probes : {};
  if (!ultra) {
    if (quality === 'high') Object.assign(views, api.comfortViews());
    for (const [view,[x,z,yaw]] of Object.entries(walls[map] ?? {}))
      views[view] = {x,y:1.75,z,yaw};
  }
  const rows = [];
  for (const [view,cam] of Object.entries(views)) {
    let base, first, peak = 0, area = 0, back = 0, worst = 0, detail, frames = 0;
    for (const [index,degrees] of turns.entries()) {
      const angle = degrees * Math.PI / 180, yaw = cam.yaw + angle;
      const pitch = ultra ? (cam.pitch ?? 0) : 0;
      api.lookAt({...cam,yaw,pitch,fov});
      api.step(2);
      const s = api.snapshot();
      if (s.district !== map || s.quality !== quality || s.fov !== fov || s.cameraAngles[1] !== yaw ||
          s.cameraAngles[0] !== pitch || s.cameraAngles[2] !== 0 || (ultra && s.scannedMaterials !== true) ||
          gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height || !(s.stats.triangles > 0))
        throw Error(map+'/'+view+': invalid surface camera or viewport');
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('surface readback failed');
      if (!index) first = pixels.slice();
      else if (degrees && pixels.every((v,i)=>v===first[i])) throw Error('frozen turn');
      frames++;
      const values = aligned(pixels,width,height,fov,angle,pitch);
      if (!index) {
        base = values;
        const mean = values.reduce((a,b)=>a+b)/values.length;
        detail = Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/values.length);
        continue;
      }
      const diff = values.map((v,i)=>Math.abs(v-base[i])).sort();
      const p95 = diff[Math.floor(.95*diff.length)];
      if (p95 > peak) { peak = p95; worst = degrees; }
      area = Math.max(area, diff.filter(v=>v>12).length/diff.length);
      if (!degrees) back = p95;
    }
    rows.push({map,quality,view,worst,peak,area,back,detail,frames});
  }
  return rows;
}

// Rotate each reference ray into the new camera, then bilinearly sample
// display luminance. Pure yaw needs no depth buffer or optical flow.
export function aligned(pixels,width,height,fov,angle,pitch=0) {
  const focal = height / (2 * Math.tan(fov * Math.PI / 360));
  const c = Math.cos(angle), t = Math.sin(angle), cp = Math.cos(pitch), sp = Math.sin(pitch);
  function luma(x,y) {
    const p = (y*width+x)*4;
    return .2126*pixels[p]+.7152*pixels[p+1]+.0722*pixels[p+2];
  }
  const values = new Float32Array(290*108);
  let k = 0;
  for (let j=-54;j<54;j++) for (let i=-145;i<145;i++) {
    // Undo pitch, yaw about world up, then return to the pitched camera.
    const y = j*cp+focal*sp, forward = focal*cp-j*sp, turned = forward*c-i*t;
    const depth = turned*cp+y*sp;
    const u = (i*c+forward*t)*focal/depth + width/2-.5;
    const v = (y*cp-turned*sp)*focal/depth + height/2-.5;
    const a = Math.floor(u), b = Math.floor(v);
    const line = y => luma(a,y)*(1-u+a)+luma(a+1,y)*(u-a);
    values[k++] = line(b)*(1-v+b)+line(b+1)*(v-b);
  }
  return values;
}

export function surfaceRuns(maps, packs = materialPacks) {
  if (!maps.length || Object.keys(walls).some(id => !maps.includes(id))) throw Error('incomplete surface map registry');
  return maps.flatMap(map => {
    const extra = Object.keys(walls[map] ?? {});
    const runs = [{map, quality:'high', views:['spawn','lane','facade',...extra]}];
    const pack = packs.get(map);
    // Ultra supersamples 640x360 to the same 960x540 readback at DPR 1.
    if (pack) runs.push({map,quality:'ultra',size:'640x360',views:Object.keys(pack.probes)});
    if (extra.length) for (const quality of ['balanced','fast']) runs.push({map,quality,views:extra});
    return runs;
  });
}

// Absolute limits catch bright surfaces. Relative error also catches a dark
// texture being replaced, even when its full contrast is only a few levels.
export function surfaceFailures(rows, {map,quality,views}) {
  const missing = new Set(views), failures = [];
  for (const row of rows) {
    const {view,peak,area,back,detail} = row, key = map+'/'+quality+'/'+view;
    if (row.map !== map || row.quality !== quality || !missing.delete(view) ||
        row.frames !== turns.length || ![peak,area,back,detail].every(v => Number.isFinite(v) && v >= 0) ||
        area > 1 || detail < 2) {
      failures.push(key+': invalid or duplicate capture');
      continue;
    }
    const limit = Math.max(5,.6*detail);
    if (peak > limit || area > .12 || back > 2)
      failures.push(key+': P95 '+peak.toFixed(2)+' (limit '+limit.toFixed(2)+') at '+row.worst+'°, changed '+(100*area).toFixed(2)+'%, return '+back.toFixed(2));
  }
  for (const view of missing) failures.push(map+'/'+quality+'/'+view+': missing capture');
  return failures;
}
