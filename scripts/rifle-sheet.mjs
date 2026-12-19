// npm run shots -- --rifles --out .cache/rig-check
// One row per rifle. Compare foregrip contact, rear/side muzzle projection and gameplay.
import * as T from 'three';
import { createViewmodel } from '../src/viewmodel.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

export function rifleSheet() {
  const width = 390, height = 310;
  const sheet = document.createElement('canvas');
  sheet.width = width * 4;
  sheet.height = height * STYLE_IDS.length;
  const ctx = sheet.getContext('2d');
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setSize(width, height);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x263444);
  const orbit = new T.PerspectiveCamera(40, width / height, .005, 40);
  STYLE_IDS.forEach((style, row) => {
    const vm = createViewmodel('rifle', {handStyle:style, weaponStyle:style});
    vm.resize(width / height);
    vm.reset();
    for (let i=0; i<24; i++) vm.update(1/60, {equip:1, raise:1});
    const nozzle = vm.scene.getObjectByName('ConicalMuzzleFlash').parent;
    function capture(col, target, offset) {
      if (target) {
        orbit.position.copy(vm.rig.localToWorld(offset.add(target)));
        orbit.lookAt(vm.rig.localToWorld(target));
      }
      renderer.render(vm.scene, target ? orbit : vm.camera);
      ctx.drawImage(renderer.domElement, width * col, height * row);
    }
    const grip = vm.scene.getObjectByName('LeftHandMount');
    capture(0, grip.position.clone(), new T.Vector3(.32,-.10,.25));
    vm.fire();
    vm.update(0, {equip:1, raise:1});
    vm.update(1/72, {equip:1, raise:1});
    capture(1, nozzle.position.clone().add(new T.Vector3(0,0,-.08)), new T.Vector3(0,.57,1.28));
    capture(2, nozzle.position.clone().add(new T.Vector3(0,0,-.32)), new T.Vector3(-1.5,.22,.15));
    capture(3);
  });
  renderer.dispose();
  return sheet.toDataURL();
}
