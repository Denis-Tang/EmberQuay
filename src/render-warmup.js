import { HalfFloatType, Vector4, WebGLRenderTarget } from 'three';

// Viewmodels compile alongside the world. Display and offscreen world variants run in
// sequence because compileAsync tracks only a material's latest program. The same timeout
// bounds each wait without cancelling Three's own polling or the driver's compilation.
export async function precompileScene(renderer, scene, camera,
  { display, offscreen, models = [], allowed = () => true, timeoutMs = 10000 }) {
  const settle = promise => {
    let timer;
    return Promise.race([promise, new Promise(resolve => { timer = setTimeout(resolve, timeoutMs); })])
      .finally(() => clearTimeout(timer));
  };
  async function world() {
    if (display) await settle(renderer.compileAsync(scene, camera));
    if (!offscreen || !allowed()) return;
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType }), previous = renderer.getRenderTarget();
    try {
      let pending;
      renderer.setRenderTarget(target);
      try { pending = renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(previous); }
      await settle(pending);
    } finally { target.dispose(); }
  }
  if (!allowed()) return;
  await Promise.all([...models.map(model => settle(renderer.compileAsync(model.scene, model.camera))), world()]);
}

// Draw the actual materials and buffers before the first match. Use a 1x1 logical-pixel
// scissor on the default framebuffer for its display-space shader variants.
// `world` also draws every scene mesh once, hidden or out of view, so that the shader variants,
// textures and vertex buffers the menu camera never touched are ready before the player turns
// toward them (a first sight of new content cost 2 programs and a 54 ms GPU world pass in a match).
// `worldDisplay` says whether the world itself is drawn to the canvas (no composite), so the world
// pass skips the canvas variants the preset never uses. Shadows ignore this scissor. Warmup adds
// one full shadow-map draw to link depth variants. Redraw the full map from the restored
// scene before the street mirror can sample shadows of the temporarily revealed objects.
export function warmCombatRendering(renderer, scene, camera, effects, models,
  { display, hdr, normalMaterial, world = false, worldDisplay = display }) {
  const scissor = renderer.getScissor(new Vector4()), scissorTest = renderer.getScissorTest();
  const previous = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace?.(), level = renderer.getActiveMipmapLevel?.();
  const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  const background = scene.background, override = scene.overrideMaterial, autoClear = renderer.autoClear;
  const shadowUpdate = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
  const visible = new Map(), culled = new Map(), layers = new Map(), attached = [], casters = new Map();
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
  function restoreRenderer() {
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowUpdate;
    renderer.shadowMap.needsUpdate = shadowDirty;
    for (const [light, dirty] of casters) light.shadow.needsUpdate = dirty;
    renderer.setScissor(scissor);
    renderer.setScissorTest(scissorTest);
    renderer.setRenderTarget(previous, face, level);
  }
  function beginDraw() {
    renderer.setRenderTarget(null);
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  }
  function updateShadows() {
    for (const light of casters.keys()) light.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }
  function warm() {
    beginDraw();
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
        scene.traverseVisible(object => {
          if (object.isLight && object.castShadow && object.shadow) casters.set(object, object.shadow.needsUpdate);
        });
        updateShadows();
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
  }
  try {
    try {
      warm();
    } finally {
      scene.remove(...attached);
      for (const [object, mask] of layers) object.layers.mask = mask;
      for (const [object, saved] of visible) object.visible = saved;
      for (const [object, saved] of culled) object.frustumCulled = saved;
      scene.background = background;
      scene.overrideMaterial = override;
      restoreRenderer();
    }
    if (casters.size) {
      try {
        beginDraw();
        updateShadows();
        if (!worldDisplay) renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally { restoreRenderer(); }
    }
  } finally {
    target?.dispose();
  }
}
