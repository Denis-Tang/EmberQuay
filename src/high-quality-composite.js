import { HalfFloatType, ShaderMaterial, WebGLRenderTarget } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export function createHighQualityComposite(scene, camera, ao, { reference = false } = {}) {
  const hdr = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  // For isolated A/B only: the original copy -> AO multiply -> output path.
  const shaded = reference ? new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }) : null;
  const output = reference ? new OutputPass() : null;
  let composite;
  if (output) {
    output.renderToScreen = true;
  } else {
    // OUTPUT.Off skips the copies, not the geometry, AO, or Poisson denoise passes.
    ao.output = GTAOPass.OUTPUT.Off;
    composite = new FullScreenQuad(new ShaderMaterial({
      name: 'WorldGTAOComposite',
      depthTest: false,
      depthWrite: false,
      uniforms: { hdr: { value: hdr.texture }, ao: { value: ao.gtaoMap }, intensity: { value: ao.blendIntensity } },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D hdr, ao;
        uniform float intensity;
        varying vec2 vUv;
        void main() {
          vec4 world = texture2D(hdr, vUv);
          vec3 lit = world.rgb * mix(vec3(1.0), texture2D(ao, vUv).rgb, intensity);
          // Preserve the precision of the removed RGBA16F output, before tone mapping.
          vec2 rg = unpackHalf2x16(packHalf2x16(lit.rg));
          vec2 ba = unpackHalf2x16(packHalf2x16(vec2(lit.b, world.a)));
          gl_FragColor = vec4(rg, ba);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }

  let lastWidth = 0;
  let lastHeight = 0;
  let lastAoWidth = 0;
  let lastAoHeight = 0;

  return {
    dispose() {
      hdr.dispose();
      shaded?.dispose();
      output?.dispose();
      composite?.material.dispose();
      // GTAOPass r187 releases the full-screen quad, targets and noise, but omits these materials.
      ao.gtaoMaterial.dispose();
      ao.blendMaterial.dispose();
      ao.dispose();
    },
    setSize(width, height, aoScale) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      const aoW = Math.max(1, Math.round(w * aoScale));
      const aoH = Math.max(1, Math.round(h * aoScale));
      if (w === lastWidth && h === lastHeight && aoW === lastAoWidth && aoH === lastAoHeight) return;
      lastWidth = w;
      lastHeight = h;
      lastAoWidth = aoW;
      lastAoHeight = aoH;
      hdr.setSize(w, h);
      shaded?.setSize(w, h);
      ao.setSize(aoW, aoH);
    },
    render(renderer, probe, killFinisherGroup) {
      probe?.begin('world');
      renderer.setRenderTarget(hdr);
      renderer.render(scene, camera);
      probe?.end(); probe?.begin('ao');
      // GTAO replaces the transparent flash shader with solid normals, casting a rectangular shadow.
      const visible = killFinisherGroup?.visible;
      if (visible) killFinisherGroup.visible = false;
      try {
        ao.render(renderer, shaded, hdr);
      } finally {
        if (visible) killFinisherGroup.visible = true;
      }
      probe?.end(); probe?.begin('composite');
      renderer.autoClear = false;
      if (output) output.render(renderer, null, shaded);
      else {
        renderer.setRenderTarget(null);
        composite.render(renderer);
      }
      probe?.end();
    },
  };
}
