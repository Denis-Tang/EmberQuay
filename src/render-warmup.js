import { HalfFloatType, Vector4, WebGLRenderTarget } from 'three';

// Draw the actual materials and buffers before the first match. Use a one-pixel
// scissor on the default framebuffer for its display-space shader variants.
export function warmCombatRendering(renderer, scene, camera, effects, models, { display, hdr, normalMaterial }) {
  const scissor = renderer.getScissor(new Vector4()), scissorTest = renderer.getScissorTest();
  const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  const background = scene.background, override = scene.overrideMaterial, autoClear = renderer.autoClear;
  const shadowUpdate = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
  const visible = new Map(), culled = new Map(), layers = new Map(), attached = [];
  const layer = 31;
  function reveal(mesh) {
    for (let node = mesh; node; node = node.parent) {
      if (node.visible) continue;
      visible.set(node, false);
      node.visible = true;
    }
    if (!culled.has(mesh)) culled.set(mesh, mesh.frustumCulled);
    mesh.frustumCulled = false;
  }
  function include(object) {
    layers.set(object, object.layers.mask);
    object.layers.enable(layer);
  }
  try {
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    scene.background = null;
    const effectCamera = camera.clone();
    effectCamera.layers.set(layer);
    scene.traverseVisible(object => {
      if (object.isLight && object.layers.test(camera.layers)) include(object);
    });
    for (const object of effects) {
      if (!object.parent) {
        scene.add(object);
        attached.push(object);
      }
      reveal(object);
      include(object);
    }
    if (display) renderer.render(scene, effectCamera);
    if (target) {
      renderer.setRenderTarget(target);
      renderer.render(scene, effectCamera);
      if (normalMaterial) {
        scene.overrideMaterial = normalMaterial;
        renderer.render(scene, effectCamera);
      }
      renderer.setRenderTarget(null);
    }
    for (const model of models) {
      for (const object of model.warmupMeshes) reveal(object);
      model.scene.traverseVisible(object => { if (object.geometry) reveal(object); });
      renderer.render(model.scene, model.camera);
    }
  } finally {
    scene.remove(...attached);
    for (const [object, mask] of layers) object.layers.mask = mask;
    for (const [object, saved] of visible) object.visible = saved;
    for (const [object, saved] of culled) object.frustumCulled = saved;
    scene.background = background;
    scene.overrideMaterial = override;
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowUpdate;
    renderer.shadowMap.needsUpdate = shadowDirty;
    renderer.setRenderTarget(null);
    renderer.setScissor(scissor);
    renderer.setScissorTest(scissorTest);
    target?.dispose();
  }
}
