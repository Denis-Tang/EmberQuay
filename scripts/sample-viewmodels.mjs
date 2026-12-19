import * as T from 'three';
import { checkRifleFlashes } from './muzzle-projection.mjs';
import { createViewmodel } from '../src/viewmodel.js';
import { createKnifeViewmodel } from '../src/knife-viewmodel.js';
import { STYLE_CATALOG, STYLE_IDS } from '../src/viewmodel-styles.js';

const width = 384, height = 216, tile = 48, cols = width / tile;

export function unstable(row) {
  return row.flat ? row.spikes > 0 :
    row.samples < 256 || row.local > 16 || row.spikes > .015 * row.samples;
}

// Hold animation and lighting fixed. A half-pixel displacement should interpolate
// existing highlights, not create a new one. Exclude silhouettes in the full rig.
export function measure(a, b, x0, y0, w, h, flat) {
  const blocks = new Uint16Array(Math.ceil(width/16)*Math.ceil(height/16));
  let spikes = 0, samples = 0, peak = 0;
  for (let y = y0 + 2; y < y0 + h - 2; y++) {
    for (let x = x0 + 2; x < x0 + w - 2; x++) {
      const i = y * width + x;
      let delta = Math.abs(b[i] - (a[i] + a[i + 1] + a[i + width] + a[i + width + 1]) / 4);
      if (!flat) {
        if (!a[i] && !b[i]) continue;
        const hi = Math.max(a[i], a[i+1], a[i+width], a[i+width+1]);
        const lo = Math.min(a[i], a[i+1], a[i+width], a[i+width+1]);
        delta = Math.max(b[i] - hi, lo - b[i], 0);
      }
      samples++;
      peak = Math.max(peak, delta);
      if (delta > 64) {
        spikes++;
        blocks[(y >> 4) * (width/16) + (x >> 4)]++;
      }
    }
  }
  return { flat, spikes, samples, local: Math.max(...blocks), peak: Math.round(peak) };
}

const angles = [0, 15];
function* loadouts() {
  const kinds = ['knife', 'rifle', 'sniper'];
  for (const key of [...kinds, 'hand']) {
    const ids = new Set(STYLE_CATALOG[key].map(s => s.id));
    if (!ids.size || ids.size !== STYLE_CATALOG[key].length || STYLE_IDS.some(id => !ids.has(id)))
      throw Error('Incomplete style catalog: ' + key);
  }
  for (const lighting of ['cyber', 'harbor']) for (const kind of kinds)
    for (const {id:style} of STYLE_CATALOG[kind]) for (const {id:handStyle} of STYLE_CATALOG.hand) {
      const knife = kind === 'knife', label = kind + '/' + style + '/' + handStyle;
      const model = knife ? createKnifeViewmodel({knifeStyle: style, handStyle})
        : createViewmodel(kind, {weaponStyle: style, handStyle});
      yield {lighting, knife, label, style, handStyle, model};
    }
}

function materialNames(scene) {
  const materials = new Map();
  scene.traverse(o => {
    if (!o.material) return;
    for (const mat of [o.material].flat()) materials.set(mat, o.name || o.parent.name || o.geometry.type);
  });
  return materials;
}

// Rebuild the expected poses and material identities in Node without a renderer.
// Two distinct materials can share the same descriptive name and colour.
export function viewmodelSamples() {
  const rows = [];
  for (const {lighting, knife, label, model} of loadouts()) {
    const actions = knife ? ['slash','heavy'] : ['fire','reload','aim'];
    for (const name of ['equip','turn','inspect',...actions,'wide'])
      rows.push({label, lighting, name, flat:false});
    let patch = 0;
    for (const [m, name] of materialNames(model.scene)) {
      if (!m.isMeshStandardMaterial) continue;
      for (const angle of angles)
        rows.push({label, lighting, name:name+'/'+m.color.getHexString()+'/'+angle, flat:true, patch});
      patch++;
    }
    if (!patch) throw Error(label + ' missing materials');
  }
  return rows;
}

export function sampleViewmodels() {
  const renderer = new T.WebGLRenderer();
  renderer.setSize(width, height);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (!ext || !/SwiftShader/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) throw Error('Expected SwiftShader');
  const rgba = new Uint8Array(width * height * 4);
  const rows = [];
  function pair(scene, camera) {
    // WebGL readPixels starts at the bottom, hence the inverted viewport Y.
    const frames = [0, .5].map(d => {
      camera.setViewOffset(width, height, d, -d, width, height);
      renderer.render(scene, camera);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      if (!renderer.info.render.triangles || gl.isContextLost() || gl.getError()) throw Error('Invalid viewmodel render');
      return Uint8Array.from({length: width * height}, (_, i) =>
        Math.round(.2126 * rgba[4*i] + .7152 * rgba[4*i+1] + .0722 * rgba[4*i+2]));
    });
    camera.clearViewOffset();
    if (frames[0].every((v,i) => v === frames[1][i])) throw Error('Frozen viewmodel');
    return frames;
  }

  for (const {lighting, knife, label, style, handStyle, model} of loadouts()) {
    const {scene, camera} = model;
    const styles = model.getStyles();
    if (styles.hand !== handStyle || (knife ? styles.knife : styles.weapon) !== style) throw Error('Wrong loadout: ' + label);
    model.resize(width / height);
    model.setLighting(lighting);
    const materials = materialNames(scene), drawn = new Set(), active = new Set();
    scene.traverse(o => {
      if (!o.material) return;
      const before = o.onBeforeRender;
      o.onBeforeRender = function (...args) { drawn.add(args[4]); before.apply(this, args); };
    });
    function pose(name, steps, state) {
      for (let i = 0; i < steps; i++) model.update(1/60, state);
      scene.traverseVisible(o => {
        if (o.material) for (const m of [o.material].flat()) if (m.visible) active.add(m);
      });
      const [a,b] = pair(scene, camera);
      rows.push({label, lighting, name, ...measure(a,b,0,0,width,height,false)});
    }
    model.reset();
    pose('equip', 1, {equip:.8});
    pose('turn', 20, {moving:1, lookX:4, lookY:-2});
    model.inspect();
    pose('inspect', 45);
    model.cancelInspect();
    model.reset();
    model.update(0, {equip:1});
    if (knife) {
      model.slash();
      pose('slash', 7);
      model.heavySlash();
      pose('heavy', 14);
    } else {
      model.fire();
      pose('fire', 1);
      pose('reload', 18, {reload:.5});
      pose('aim', 25, {aim:true});
    }

    // Include off-axis cuffs and magazine parts cropped by the gameplay lens.
    camera.fov = 110;
    camera.position.z += .35;
    pose('wide', 0);
    // Independent swatches include small or partly occluded physical surfaces.
    const atlas = new T.Scene();
    for (const light of scene.children.filter(o => o.isLight)) atlas.add(light.clone());
    const lens = new T.OrthographicCamera(-width/8000,width/8000,height/8000,-height/8000,.01,2);
    lens.position.z = 1;
    const plane = new T.PlaneGeometry(.012,.012);
    // 12 mm sample from a longitudinal UV strip, not the whole blade compressed to 48 px.
    const uv = plane.attributes.uv;
    for (let i=0; i<uv.count; i++) uv.setY(i, .4 + .1 * uv.getY(i));
    const surfaces = [...materials.keys()].filter(m => m.isMeshStandardMaterial);
    const capacity = cols * Math.floor(height/tile);
    for (let start = 0; start < surfaces.length; start += capacity) {
      const patches = surfaces.slice(start,start+capacity).map((m,i) => {
        const mesh = new T.Mesh(plane,m);
        mesh.position.set(((i%cols+.5)*tile-width/2)/4000,((Math.floor(i/cols)+.5)*tile-height/2)/4000,0);
        atlas.add(mesh);
        return mesh;
      });
      for (const angle of angles) {
        for (const mesh of patches) mesh.rotation.set(-angle*Math.PI/180,-angle*Math.PI/180,0);
        const [a,b] = pair(atlas,lens);
        patches.forEach(({material:m},i) => {
          const x = i%cols*tile, y = Math.floor(i/cols)*tile;
          rows.push({label, lighting, patch:start+i, name:materials.get(m)+'/'+m.color.getHexString()+'/'+angle,
            ...measure(a,b,x+4,y+4,tile-8,tile-8,true)});
        });
      }
      atlas.remove(...patches);
    }
    plane.dispose();
    const missing = [...active].filter(m => !drawn.has(m) && !surfaces.includes(m));
    if (!surfaces.length || missing.length) throw Error(label + ' missing materials: ' + missing.map(m => materials.get(m)));
    scene.traverse(o => o.geometry?.dispose());
    for (const m of materials.keys()) m.dispose();
  }
  checkRifleFlashes(renderer);
  renderer.dispose();
  return rows;
}
