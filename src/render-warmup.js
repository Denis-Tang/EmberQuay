import { HalfFloatType, Vector4, WebGLRenderTarget } from 'three';

// Link every scene material, hidden ones included, through KHR_parallel_shader_compile so the
// driver compiles them off the main thread; the warmup draw below then only uploads buffers and
// textures. Variants depend on whether a target is bound (tone mapping, color space), so only the
// paths the current preset renders are requested: `display` when the world is drawn straight to
// the canvas, `offscreen` for the composite or mirror targets. The two batches run one after the
// other because compileAsync tracks a material's latest program only. A batch that never reports
// completion (e.g. a lost context) stops blocking after `timeoutMs`; the game then links on use.
export async function precompileScene(renderer, scene, camera, { display, offscreen, timeoutMs = 10000 }) {
  const settle = promise => {
    let timer;
    return Promise.race([promise, new Promise(resolve => { timer = setTimeout(resolve, timeoutMs); })])
      .finally(() => clearTimeout(timer));
  };
  if (display) await settle(renderer.compileAsync(scene, camera));
  if (!offscreen) return;
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType }), previous = renderer.getRenderTarget();
  let pending;
  renderer.setRenderTarget(target);
  try { pending = renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(previous); }
  try { await settle(pending); } finally { target.dispose(); }
}

// Draw the actual materials and buffers before the first match. Use a one-pixel
// scissor on the default framebuffer for its display-space shader variants.
// `world` also draws every scene mesh once, hidden or out of view, so that the shader variants,
// textures and vertex buffers the menu camera never touched are ready before the player turns
// toward them (a first sight of new content cost 2 programs and a 54 ms GPU world pass in a match).
// `worldDisplay` says whether the world itself is drawn to the canvas (no composite), so the world
// pass skips the canvas variants the preset never uses. The world pass also renders the shadow map,
// which links the depth variants used only by shadow updates; once the scene is restored the
// shadow map is drawn again from the real scene, so no frame (the street mirror renders before the
// main pass) can sample shadows of the temporarily revealed objects.
export function warmCombatRendering(renderer, scene, camera, effects, models,
  { display, hdr, normalMaterial, world = false, worldDisplay = display }) {
  const scissor = renderer.getScissor(new Vector4()), scissorTest = renderer.getScissorTest();
  const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  const background = scene.background, override = scene.overrideMaterial, autoClear = renderer.autoClear;
  const shadowUpdate = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
  const visible = new Map(), culled = new Map(), layers = new Map(), attached = [], casters = [];
  let completed = false;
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
    function draw(view, toDisplay = display) {
      if (toDisplay) renderer.render(scene, view);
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
      draw(camera, worldDisplay);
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
    completed = true;
  } finally {
    scene.remove(...attached);
    for (const [object, mask] of layers) object.layers.mask = mask;
    for (const [object, saved] of visible) object.visible = saved;
    for (const [object, saved] of culled) object.frustumCulled = saved;
    scene.background = background;
    scene.overrideMaterial = override;
    for (const light of casters) light.shadow.needsUpdate = true;
    if (completed && casters.length) {
      // Redraw the shadow map from the restored scene through an already linked path.
      renderer.shadowMap.needsUpdate = true;
      renderer.setRenderTarget(worldDisplay ? null : target);
      renderer.render(scene, camera);
    }
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowUpdate;
    renderer.shadowMap.needsUpdate = shadowDirty;
    renderer.setRenderTarget(null);
    renderer.setScissor(scissor);
    renderer.setScissorTest(scissorTest);
    target?.dispose();
  }
}
