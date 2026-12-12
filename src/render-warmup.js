import { HalfFloatType, Vector4, WebGLRenderTarget } from 'three';

// Link every scene material, hidden ones included, through KHR_parallel_shader_compile so the
// driver compiles them off the main thread; the warmup draw below then only uploads buffers and
// textures. Variants depend on the bound target (tone mapping, color space), so the HDR target is
// bound while its variants are requested.
export async function precompileScene(renderer, scene, camera, { display, hdr }) {
  const pending = [];
  if (display) pending.push(renderer.compileAsync(scene, camera));
  const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  if (target) {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try { pending.push(renderer.compileAsync(scene, camera)); } finally { renderer.setRenderTarget(previous); }
  }
  try { await Promise.all(pending); } finally { target?.dispose(); }
}

// Draw the actual materials and buffers before the first match. Use a one-pixel
// scissor on the default framebuffer for its display-space shader variants.
// `world` also draws every scene mesh once, hidden or out of view, so that the shader variants,
// textures and vertex buffers the menu camera never touched are ready before the player turns
// toward them (a first sight of new content cost 2 programs and a 54 ms GPU world pass in a match).
// That draw also renders the shadow map once, which links the depth variants used only by shadow
// updates; every shadow is then marked dirty so the next real frame redraws it without the
// temporarily revealed objects.
export function warmCombatRendering(renderer, scene, camera, effects, models, { display, hdr, normalMaterial, world = false }) {
  const scissor = renderer.getScissor(new Vector4()), scissorTest = renderer.getScissorTest();
  const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  const background = scene.background, override = scene.overrideMaterial, autoClear = renderer.autoClear;
  const shadowUpdate = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
  const visible = new Map(), culled = new Map(), layers = new Map(), attached = [], casters = [];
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
    function draw(view) {
      if (display) renderer.render(scene, view);
      if (!target) return;
      renderer.setRenderTarget(target);
      renderer.render(scene, view);
      if (normalMaterial) {
        scene.overrideMaterial = normalMaterial;
        renderer.render(scene, view);
        scene.overrideMaterial = override;
      }
      renderer.setRenderTarget(null);
    }
    if (world) {
      const meshes = [];
      scene.traverse(object => { if (object.isMesh || object.isPoints || object.isLine || object.isSprite) meshes.push(object); });
      for (const mesh of meshes) reveal(mesh);
      if (renderer.shadowMap.enabled) {
        scene.traverseVisible(object => { if (object.isLight && object.castShadow && object.shadow) casters.push(object); });
        for (const light of casters) light.shadow.needsUpdate = true;
        renderer.shadowMap.needsUpdate = true;
      }
      draw(camera);
      renderer.shadowMap.needsUpdate = false;
    }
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
    draw(effectCamera);
    for (const model of models) {
      for (const object of model.warmupMeshes) reveal(object);
      model.scene.traverseVisible(object => { if (object.geometry) reveal(object); });
      renderer.render(model.scene, model.camera);
    }
  } finally {
    for (const light of casters) light.shadow.needsUpdate = true;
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
