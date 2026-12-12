import { Vector3, Vector4 } from 'three';

// Only the two touched surfaces need this shader. Five rounded pads and
// the heel of the glove approximate local occlusion in camera space. The
// falloff is zero outside the glove, including when the hand lets go.
export function bindHandShading(mesh, getHand) {
  const material = mesh.material;
  const shaded = material.clone();
  const probes = Array.from({ length: 6 }, () => new Vector4());
  const point = new Vector3();
  const sample = (i, node, radius, camera) => {
    point.setFromMatrixPosition(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    probes[i].set(point.x, point.y, point.z, 1 / (radius * radius));
  };
  mesh.material = shaded;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    // Read this frame's world matrices, after animation and any skin changes.
    const { digits, thumb, root } = getHand();
    sample(0, digits.Index.tipMarker, .021, camera);
    sample(1, digits.Middle.tipMarker, .022, camera);
    sample(2, digits.Ring.tipMarker, .021, camera);
    sample(3, digits.Pinky.tipMarker, .018, camera);
    sample(4, thumb.tip, .024, camera);
    sample(5, root, .066, camera);
  };
  shaded.customProgramCacheKey = () => material.customProgramCacheKey() + '-contact';
  shaded.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.uniforms.eqPads = { value: probes };
    shader.fragmentShader = 'uniform vec4 eqPads[6];\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float eqOcclusion = 0.0;
       for (int i = 0; i < 6; i++) {
         vec3 delta = eqPads[i].xyz + vViewPosition;
         float falloff = max(0.0, 1.0 - dot(delta, delta) * eqPads[i].w);
         eqOcclusion = max(eqOcclusion, falloff * falloff);
       }
       outgoingLight *= 1.0 - .72 * eqOcclusion;
       #include <opaque_fragment>`,
    );
  };
}
