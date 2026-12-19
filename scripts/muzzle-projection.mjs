import * as T from 'three';
import { createViewmodel } from '../src/viewmodel.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

// Coordinates are in readPixels order. The muzzle is centred, the barrel points
// right in profile and up in the elevated rear view. Ignore faint smoke/noise.
export function checkPlume(on, off, w, h, rear) {
  let pixels = 0, core = 0, colour = 0, forward = 0, lateral = 0, root = 0;
  for (let i = 0; i < w*h; i++) {
    const j = i*4;
    const r = on[j]-off[j], g = on[j+1]-off[j+1], b = on[j+2]-off[j+2];
    const peak = Math.max(r,g,b), low = Math.min(r,g,b);
    if (peak < 42) continue;
    const x = i%w + .5 - w/2, y = Math.floor(i/w) + .5 - h/2;
    const along = rear ? y : x, across = rear ? x : y;
    pixels++;
    forward += Math.max(0, along);
    lateral += Math.abs(across) + Math.max(0, -along);
    if (along > 0 && along < 6 && Math.abs(across) < 5) root++;
    if (low > 145) core++;
    if (peak-low > .32*peak && peak > 75) colour++;
  }
  if (pixels < 35 || root < 3) throw Error(`Missing or detached flame: ${pixels} px, ${root} at muzzle`);
  if (forward < 3*lateral) throw Error(`Off-axis plume: forward ${forward}, transverse ${lateral}`);
  if (core < 2 || colour < pixels*.22) throw Error(`Flat flame: ${core} hot, ${colour}/${pixels} coloured`);
}

// Reuse the silent viewmodel gate's software renderer, not a second browser.
export function checkRifleFlashes(renderer) {
  const {width:w, height:h} = renderer.domElement;
  const gl = renderer.getContext();
  const on = new Uint8Array(w*h*4), off = new Uint8Array(on.length);
  const camera = new T.OrthographicCamera(-.88, .88, .88*h/w, -.88*h/w, .01, 8);
  for (const style of STYLE_IDS) {
    const vm = createViewmodel('rifle', {weaponStyle:style, handStyle:style});
    vm.resize(w/h);
    vm.reset();
    vm.update(0, {equip:1});
    vm.fire();
    vm.update(0, {equip:1});
    vm.update(1/72, {equip:1});
    const flash = vm.scene.getObjectByName('ConicalMuzzleFlash');
    const origin = vm.muzzle();
    for (const rear of [false,true]) {
      const from = rear ? new T.Vector3(0,.55,1) : new T.Vector3(1,0,0);
      camera.position.copy(vm.rig.localToWorld(from.add(flash.parent.position)));
      camera.up.set(0,1,0).applyQuaternion(vm.rig.getWorldQuaternion(new T.Quaternion()));
      camera.lookAt(origin);
      // Subtract the same frame without the effect to exclude luminous gun details.
      for (const frame of [off,on]) {
        flash.visible = frame === on;
        renderer.render(vm.scene,camera);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,frame);
      }
      try { checkPlume(on,off,w,h,rear); }
      catch (e) { throw Error(`${style}/${rear?'rear':'side'}: ${e.message}`); }
    }
    vm.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }
}
