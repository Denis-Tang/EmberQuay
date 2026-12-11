import * as THREE from 'three';

// Original “tideline” pattern: a subdued tracer chases a brighter, narrow
// front through the panel seam. All lanes read the same model-local clock.
export function tideline(clock, enabled, tint, crest) {
  return new THREE.ShaderMaterial({
    uniforms: { clock, enabled, tint: { value: new THREE.Color(tint) }, crest: { value: new THREE.Color(crest) } },
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 lane;
      void main() {
        lane = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 lane;
      uniform float clock, enabled;
      uniform vec3 tint, crest;
      void main() {
        // The opaque bed remains on the same model; disable this layer only.
        if (enabled < 0.5) discard;
        float tide = fract(lane.x - clock * 0.25);
        float shoulder = smoothstep(0.01, 0.12, tide) * (1.0 - smoothstep(0.13, 0.40, tide));
        float front = smoothstep(0.045, 0.10, tide) * (1.0 - smoothstep(0.135, 0.20, tide));
        float edge = 1.0 - smoothstep(0.42, 1.0, abs(lane.y * 2.0 - 1.0));
        // A hot filament inside smoked glass, with a wider colored wake.
        float spine=exp(-18.0*(lane.y-.5)*(lane.y-.5));
        float wake=1.-smoothstep(.0,.13,abs(tide-.22));
        vec3 color=tint*(.20+.58*edge+.74*shoulder)+crest*(.16*spine+front*(1.6+1.9*spine)+.56*wake*spine);
        gl_FragColor=vec4(color*(.28+.72*edge),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// A strip in the side plane, generated from the same path as its inlaid bed.
// The phase is set by forward distance, so a pulse continues across breaks.
export function inlay(parent, material, x, path, width, phase = 0) {
  const pos = [], uv = [], index = [];
  for (const [i, [u, y]] of path.entries()) {
    const prev = path[Math.max(0, i - 1)], next = path[Math.min(path.length - 1, i + 1)];
    const du = next[0] - prev[0], dy = next[1] - prev[1];
    const r = width / (2 * Math.hypot(du, dy));
    pos.push(x, y - du * r, -u - dy * r, x, y + du * r, -u + dy * r);
    uv.push(u * 1.7 + phase, 0, u * 1.7 + phase, 1);
    const a = i * 2;
    if (i) {
      if (x > 0) index.push(a - 2, a, a - 1, a, a + 1, a - 1);
      else index.push(a - 2, a - 1, a, a, a - 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const strip = new THREE.Mesh(geo, material);
  parent.add(strip);
}

const glyphs = {
  E: [[3,6],[0,6],[0,0],[3,0],null,[0,3],[2.4,3]],
  Q: [[0,0],[0,6],[3,6],[3,0],[0,0],null,[1.8,1.9],[3.4,-0.4]],
  N: [[0,0],[0,6],[3,0],[3,6]], T: [[0,6],[3,6],null,[1.5,6],[1.5,0]],
  '-': [[0.35,2.8],[2.7,2.8]], '1': [[0.55,4.8],[1.5,6],[1.5,0],null,[0.28,0],[2.75,0]],
  '7': [[0,6],[3,6],[0.8,0]], '9': [[0,0],[3,0],[3,6],[0,6],[0,3],[3,3]],
  '0': [[0.5,0],[0,1],[0,5],[0.5,6],[2.5,6],[3,5],[3,1],[2.5,0],[0.5,0]],
};

// Mesh stencil instead of a system font: stable offline and at grazing angles.
export function stencil(parent, block, material, label, x, y, z, sx, sy, thickness) {
  for (const [letter, char] of [...label].entries()) {
    let last = null;
    for (const point of glyphs[char]) {
      if (last && point) {
        const dy = (point[1] - last[1]) * sy, dz = (point[0] - last[0]) * sx;
        const stroke = block(parent, material, 0.0015, Math.hypot(dz, dy) + thickness, thickness, x,
          y + (point[1] + last[1]) * sy / 2, z + ((point[0] + last[0]) / 2 + 4.7 * letter) * sx, 0);
        stroke.rotation.x = Math.atan2(dz, dy);
      }
      last = point;
    }
  }
}
