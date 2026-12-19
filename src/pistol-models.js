import * as THREE from 'three';
import { plateGeometry, studioFinish } from './weapon-fx.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function finish(color, roughness, metalness = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function signal(color, strength) {
  return finish(color, 0.43, 0.12, { emissive: color, emissiveIntensity: strength });
}

// Only dedicated inserts get animation. Never attach the shader to a shared body finish.
function lamp(name, color, base, tint, energy, clock, pitch = .132) {
  const material = signal(color, base);
  material.name = name;
  material.userData.flowPitch = pitch;
  const light = new THREE.Color(tint).multiplyScalar(energy);
  material.customProgramCacheKey = () => 'pistol-flow-v1';
  material.onBeforeCompile = shader => {
    shader.uniforms.pistolTime = clock;
    shader.uniforms.pistolLight = { value: light };
    shader.vertexShader = `attribute float flowLane; varying float vLane;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLane = flowLane;');
    shader.fragmentShader = `uniform float pistolTime; uniform vec3 pistolLight; varying float vLane;\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // Continuous at the wrap: both ends of the wave fade to zero.
        float trail = fract(pistolTime * 0.52 - vLane + 0.33);
        float wake = smoothstep(0.02, 0.16, trail) * (1.0 - smoothstep(0.16, 0.74, trail));
        float crest = 1.0 - smoothstep(0.0, 0.115, abs(trail - 0.155));
        totalEmissiveRadiance += pistolLight * (0.38 * wake + 0.62 * crest);
      `);
  };
  return material;
}

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
  // Bake distance in the resting gun frame, not world space. Mirrored cheeks share
  // Y/Z offsets, so the same attribute serves both sides even during slide motion.
  const pitch = material.userData.flowPitch;
  if (pitch && !geometry.hasAttribute('flowLane')) {
    const pos = geometry.attributes.position;
    const forward = -(z + parent.position.z);
    const lane = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      // Each grille blade lights as one segment; longer strips carry a continuous wave.
      lane[i] = material.name === 'Grille' ? forward / pitch : (forward - pos.getZ(i) + .48 * (pos.getY(i) + y)) / pitch;
    }
    geometry.setAttribute('flowLane', new THREE.BufferAttribute(lane, 1));
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Side profiles are authored as [z, y], with depth measured across X.
function shellGeometry(outline, width, bevel) {
  const geometry = plateGeometry(outline, width, bevel, 5).rotateY(-Math.PI / 2);
  // Slightly crowned broad panels catch a gradient as the prop rotates. Keep the
  // machined bevels, narrow inserts and contact surfaces geometrically unchanged.
  if (width >= .010) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const { position, normal } = geometry.attributes;
    const n = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      if (Math.abs(normal.getX(i)) < .999) continue;
      n.set(normal.getX(i), .36 * ((position.getY(i) - min.y) / (max.y - min.y) - .5),
        .14 * ((position.getZ(i) - min.z) / (max.z - min.z) - .5)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }
  return geometry;
}

function closedPath(path, points) {
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

function cutPlate(shape, depth, bevel) {
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6,
  }).translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
}

function shell(parent, material, outline, width, bevel, x = 0, y = 0, z = 0) {
  return part(parent, shellGeometry(outline, width, bevel), material, x, y, z);
}

export const PISTOL_SIGHT_HEIGHT = { tactical: .037, luminous: .038, shadow: .027 };

// The rear notch must frame a physical, stationary dot when the HUD reticle is hidden.
function frontSight(slide, style, z, base, metal, color) {
  const y = PISTOL_SIGHT_HEIGHT[style];
  shell(slide, metal, [[z-.014,base],[z-.008,y+.002],[z,y+.002],[z,base]], .005, .00045);
  part(slide, new THREE.SphereGeometry(.00155, 12, 8), signal(color, 1.15), 0, y, z+.0007).name = 'FrontSight';
}

function cheeks(parent, material, outline, x, width, bevel, y = 0, z = 0) {
  const geometry = shellGeometry(outline, width, bevel);
  for (const side of [-1, 1]) part(parent, geometry, material, side * x, y, z);
}

function group(parent, name, y = 0, z = 0) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(0, y, z);
  parent.add(node);
  return node;
}

function lathe(parent, material, section, z, sides = 32) {
  // Radius and offset from the frontmost point. The dark blind recess is cosmetic.
  const geometry = new THREE.LatheGeometry(section.map(([r, dz]) => new THREE.Vector2(r, dz)), sides);
  if (sides === 8) geometry.rotateY(Math.PI / 8);
  geometry.rotateX(Math.PI / 2);
  return part(parent, geometry, material, 0, 0, z);
}

function nose(parent, z, radius, rim, dark, sides = 32) {
  const hole = radius * 0.45;
  lathe(parent, rim, [[hole, 0.0014], [hole + 0.0012, 0], [radius - 0.0015, 0], [radius, 0.002],
    [radius, 0.007], [radius - 0.0014, 0.009]], z, sides);
  lathe(parent, dark, [[0, 0.006], [hole + 0.0005, 0.006], [hole + 0.0005, 0.0019]], z, sides);
}

function guard(parent, material, trigger, reach, squared) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.023, -0.024);
  shape.lineTo(reach, -0.027);
  shape.lineTo(reach - 0.002, -0.043);
  shape.quadraticCurveTo(reach - 0.002, -0.061, reach + (squared ? 0.009 : 0.016), -0.064);
  shape.lineTo(-0.036, -0.068);
  shape.quadraticCurveTo(-0.023, -0.068, -0.018, -0.054);
  shape.lineTo(-0.014, -0.032);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-0.027, -0.031);
  hole.lineTo(-0.023, -0.044);
  hole.quadraticCurveTo(-0.028, -0.059, -0.038, -0.059);
  hole.lineTo(reach + 0.015, -0.055);
  hole.quadraticCurveTo(reach + 0.006, -0.052, reach + 0.006, -0.042);
  hole.lineTo(reach + 0.008, -0.033);
  hole.closePath();
  shape.holes.push(hole);
  part(parent, cutPlate(shape, 0.014, 0.0013), material).name = 'PistolGripGuard';
  shell(parent, trigger, [[-0.032, -0.030], [-0.041, -0.031], [-0.040, -0.042],
    [-0.036, -0.051], [-0.031, -0.054], [-0.034, -0.043]], 0.008, 0.0009).name = 'Trigger';
}

function magazine(parent, heelZ, base, trim, wide) {
  const mag = group(parent, 'Magazine', -0.116, heelZ);
  shell(mag, base, [[-0.018, 0.004], [-0.017, 0.041], [0.013, 0.043], [0.016, 0.004]],
    wide - 0.010, 0.0012);
  shell(mag, trim, [[-0.025, 0.004], [0.023, 0.005], [0.025, 0.001],
    [0.019, -0.007], [-0.021, -0.007]], wide, 0.002);
  cheeks(mag, base, [[-0.015, -0.001], [0.015, 0.001], [0.012, -0.004], [-0.012, -0.005]],
    wide * 0.5 + 0.0003, 0.002, 0.00065);
}

// Recessed-looking pivot with a contrasting hex insert on both flanks.
function pivot(root, rim, inset, y, z, width) {
  const ring = new THREE.CylinderGeometry(.0041, .0041, width, 24).rotateZ(Math.PI / 2);
  const pin = new THREE.CylinderGeometry(.0025, .0025, width + .0009, 6).rotateZ(Math.PI / 2);
  part(root, ring, rim, 0, y, z);
  part(root, pin, inset, 0, y, z);
}

// Small fixed hardware is batched per finish and parent, so the slide still recoils
// independently. Coordinates are in the same (Y,Z) profile as the shell outlines.
function fasteners(parent, rim, socket, points) {
  const heads = [], recesses = [];
  for (const [x, y, z, r = .00235] of points) {
    for (const s of [-1, 1]) {
      heads.push(new THREE.CylinderGeometry(r * .83, r, .00125, 16)
        .rotateZ(-s * Math.PI / 2).translate(s * x, y, z));
      recesses.push(new THREE.CylinderGeometry(r * .52, r * .52, .00055, 6)
        .rotateZ(-s * Math.PI / 2).translate(s * (x + .00068), y, z));
    }
  }
  part(parent, mergeGeometries(heads), rim);
  part(parent, mergeGeometries(recesses), socket);
}

// Sculpt the back of the slide, the closest face in the first-person camera.
function rearCap(slide, steel, dark, trim, height, width, style) {
  const cap = group(slide, 'RearCap', height, .047);
  function face(mat, outline, depth, bevel, z) {
    part(cap, plateGeometry(outline, depth, bevel), mat, 0, 0, z);
  }
  face(dark, [[-.011,-.007],[-.011,.005],[-.008,.009],[.008,.009],[.011,.005],
    [.011,-.007],[.007,-.011],[-.007,-.011]], .008, .001, -.002);
  face(steel, [[-.009,-.006],[-.009,.004],[-.006,.007],[.006,.007],[.009,.004],
    [.009,-.006],[.006,-.009],[-.006,-.009]], .002, .00065, .0023);
  if (style === 'luminous') {
    face(dark, [[-.007,.003],[0,.006],[.007,.003],[.007,-.002],[0,-.008],[-.007,-.002]], .0012,.0004,.0036);
    face(trim, [[-.006,.002],[0,-.002],[.006,.002],[.005,-.001],[0,-.005],[-.005,-.001]], .001,.0003,.0044);
  } else if (style === 'shadow') {
    for (let i = 0; i < 4; i++) {
      part(cap, new THREE.BoxGeometry(.014 - .001*i,.0014,.0011), dark, 0,.003-i*.0029,.0036);
    }
    for (const side of [-1,1]) part(cap, new THREE.BoxGeometry(.0018,.012,.0017), trim, side*.009,0,.0032);
  } else {
    part(cap, new THREE.CylinderGeometry(.0043, .0048, .0014, 20).rotateX(Math.PI / 2), dark, 0, .001, .0036);
    part(cap, new THREE.CylinderGeometry(.0026, .0032, .0015, 12).rotateX(Math.PI / 2), trim, 0, .001, .00425);
    for (const y of [-.0047, -.0068]) part(cap, new THREE.BoxGeometry(.011, .00085, .00075), dark, 0, y, .00345);
  }
  cap.scale.x = width / .024;
}

// Mipmapped factory stamp. Pixel glyphs keep the fine strokes stable on the small
// side plate and allow the same asset to be built in Node without canvas or fonts.
function stamp(parent, code, x, y, z) {
  const glyphs = {
    E: [31,16,16,30,16,16,31], Q: [14,17,17,17,21,18,13],
    T: [31,4,4,4,4,4,4], L: [16,16,16,16,16,16,31], S: [15,16,16,14,1,1,30],
    0: [14,17,19,21,25,17,14], 1: [4,12,4,4,4,4,14],
    2: [30,1,1,14,16,16,31], 3: [30,1,1,14,1,1,30], '-': [0,0,0,14,0,0,0],
  };
  const pixels = new Uint8Array(64 * 16 * 4);
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 64; i++) {
      const u = i - 4, v = 10 - j;
      const bits = glyphs[`EQ ${code}`[Math.floor(u / 7)]]?.[v] ?? 0;
      const mark = (u % 7 < 5 && bits & (16 >> (u % 7))) ||
        (i >= 54 && i < 61 && j > 3 && j < 12 && i % 3 !== 0);
      pixels.set(mark ? [192,199,194,255] : [36,43,48,255], (j * 64 + i) * 4);
    }
  }
  const map = new THREE.DataTexture(pixels, 64, 16);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const plate = finish(0xffffff, .59, .12, { map });
  plate.addEventListener('dispose', () => map.dispose());
  const geo = new THREE.PlaneGeometry(.029,.00725);
  for (const s of [-1,1]) part(parent, geo, plate, s*x, y, z).rotation.y = s * Math.PI/2;
}

// Angled checkered backstrap and a scalloped front pad break up the slab grip.
function gripWrap(root, rubber, edge, offset) {
  const strap = group(root, 'GripWrap', 0, offset);
  shell(strap, rubber, [[.018,-.034],[.035,-.029],[.030,-.037],[.025,-.044],
    [.027,-.056],[.037,-.077],[.039,-.090],[.035,-.106],[.030,-.112],
    [.023,-.104],[.025,-.081],[.015,-.049]], .0225, .0034);
  shell(strap, rubber, [[-.012,-.059],[-.021,-.062],[-.022,-.069],[-.019,-.075],
    [-.020,-.082],[-.017,-.088],[-.018,-.095],[-.013,-.107],[-.008,-.112],
    [-.005,-.106],[-.011,-.080]], .021, .0024);
  shell(strap, edge, [[-.013,-.111],[-.009,-.107],[.028,-.108],[.034,-.111],
    [.033,-.115],[-.012,-.115]], .0292, .001);
}

function tactical(root, slide, muzzleZ, clock) {
  const ceramic = studioFinish(0xa4aeb0, .43, .32, { surface: 9, strength: .32, reflection: .32 });
  const titanium = studioFinish(0x95846a, .44, .52, { surface: 1, strength: .29, reflection: .35 });
  const black = studioFinish(0x354048, .48, .43, { surface: 1, reflection: .24 });
  const rubber = studioFinish(0x252d31, .74, .03, { surface: 7, strength: .62, bump: .22, reflection: .08 });
  const socket = finish(0x131b1d, 0.72, 0.19);
  const copper = finish(0xaf7348, 0.43, 0.58);
  const teal = signal(0x479987, 0.27);
  const grille = lamp('Grille', 0xb3c4cf, .28, 0xdaf4ff, 2.2, clock, .0512);
  const strip = lamp('AmberStrip', 0xcc762d, .28, 0xff922b, 1.95, clock, .083);

  shell(slide, ceramic, [[-0.142, -0.005], [-0.138, 0.013], [-0.121, 0.023], [-0.031, 0.024],
    [-0.020, 0.027], [0.036, 0.027], [0.046, 0.017], [0.047, -0.001], [0.037, -0.010],
    [-0.099, -0.011], [-0.132, -0.009]], 0.030, 0.0032);
  cheeks(slide, black, [[-0.017, 0.006], [-0.007, 0.022], [0.036, 0.022], [0.040, 0.014], [0.032, 0.006]],
    0.0153, 0.0035, 0.001);
  for (let i = 0; i < 6; i++) {
    cheeks(slide, grille, [[-0.003, -0.005], [0, -0.005], [0.006, 0.006], [0.002, 0.006]],
      0.0172, 0.0021, 0.0007, 0.014, -0.007 + i * 0.0064);
  }
  cheeks(slide, black, [[-.133,.001],[-.120,.014],[-.063,.016],[-.072,.006]], .0153,.0021,.0006);
  cheeks(slide, strip, [[-.126,.004],[-.117,.012],[-.069,.0135],[-.075,.008]], .01635,.00135,.00042);
  cheeks(slide, black, [[-.134,-.004],[-.128,-.001],[-.067,.004],[-.040,-.004],
    [.034,-.003],[.030,-.008],[-.103,-.009]], .0148,.00225,.00065);
  cheeks(slide, socket, [[-.104,-.005],[-.097,-.002],[-.070,.0005],[-.074,-.004]], .016,.001,.00032);
  cheeks(slide, titanium, [[-.028,-.005],[.029,-.005],[.026,-.0065],[-.024,-.0065]], .016,.001,.0003);
  cheeks(slide, black, [[-.119,.016],[-.113,.021],[-.085,.021],[-.089,.017]], .0147,.0018,.0004);
  fasteners(slide, black, socket, [[.0152,.016,-.023],[.0153,.0003,.035,.0018]]);
  cheeks(slide, copper, [[-0.067, 0.001], [-0.061, 0.010], [-0.034, 0.010], [-0.040, 0.001]],
    0.0152, 0.0027, 0.0008);
  cheeks(slide, socket, [[-0.055, 0.004], [-0.053, 0.007], [-0.043, 0.007], [-0.045, 0.004]],
    0.0168, 0.0014, 0.00045);
  shell(slide, black, [[0.023, 0.025], [0.027, 0.033], [0.041, 0.033], [0.044, 0.028]], 0.022, 0.0013);
  cheeks(slide, black, [[.025,.031],[.030,.038],[.042,.038],[.043,.031]], .008,.006,.0008);
  const dot = new THREE.SphereGeometry(.00155, 12, 8);
  for (const s of [-1, 1]) part(slide, dot, teal, s * .008,.035,.0427);
  rearCap(slide, black, socket, titanium, .008, .026, 'tactical');
  stamp(slide, 'T-03', .01532,.015,-.049);
  // A stepped spine and a recessed-looking inspection port break up the top plane.
  shell(slide, black, [[-.112,.021],[-.104,.026],[-.031,.027],[-.018,.030],[.019,.030],[.024,.025]], .019,.0012);
  shell(slide, socket, [[-.083,.026],[-.078,.028],[-.036,.029],[-.033,.026]], .014,.00065);
  shell(slide, titanium, [[-.078,.027],[-.074,.029],[-.042,.0295],[-.039,.027]], .010,.00055);
  for (let i = 0; i < 5; i++) {
    part(slide, new THREE.BoxGeometry(.014,.0012,.0023), socket, 0,.03135,-.013+i*.006);
  }
  frontSight(slide, 'tactical', -.113, .021, black, 0x5ceac8);
  nose(root, muzzleZ, 0.0108, titanium, socket);

  shell(root, black, [[-0.129, -0.015], [-0.119, -0.010], [0.036, -0.009], [0.042, -0.015],
    [0.025, -0.033], [-0.025, -0.032], [-0.094, -0.029], [-0.124, -0.026]], 0.027, 0.0023);
  shell(root, titanium, [[-0.123, -0.024], [-0.102, -0.027], [-0.093, -0.038],
    [-0.068, -0.038], [-0.062, -0.027]], 0.0288, 0.0018);
  shell(root, titanium, [[-0.022, -0.027], [0.025, -0.027], [0.022, -0.048],
    [0.038, -0.091], [0.033, -0.114], [-0.010, -0.113], [-0.016, -0.092]], 0.0258, 0.0035).name = 'PistolGrip';
  cheeks(root, rubber, [[-0.014, -0.055], [0.017, -0.045], [0.030, -0.088], [0.029, -0.107],
    [-0.006, -0.107], [-0.012, -0.090]], 0.0133, 0.0034, 0.0012);
  gripWrap(root, rubber, black, 0);
  cheeks(root, black, [[-.012,-.057],[.016,-.047],[.018,-.055],[-.011,-.065]], .015,.0016,.0005);
  cheeks(root, socket, [[-.008,-.083],[.021,-.070],[.022,-.074],[-.006,-.087]], .0152,.0012,.00042);
  fasteners(root, titanium, socket, [[.0159,-.055,.010,.0031],[.0153,-.100,.013,.0031],
    [.0136,-.019,-.109],[.0137,-.024,.024]]);
  cheeks(root, socket, [[-.103,-.018],[-.096,-.014],[-.048,-.014],[-.056,-.022],[-.098,-.022]], .0136,.0014,.0005);
  for (let i = 0; i < 4; i++) {
    cheeks(root, black, [[-.004,0],[.001,.005],[.005,.005],[0,0]], .0143,.00155,.0004,-.021,-.093 + i*.010);
  }
  pivot(root, titanium, socket, -.020, -.032, .029);
  cheeks(root, socket, [[-.021, -.022], [-.014, -.016], [.016, -.016], [.012, -.022]], .0136, .002, .0005);
  cheeks(root, titanium, [[-.008, -.020], [-.005, -.017], [.011, -.017], [.009, -.020]], .0149, .0015, .0004);
  guard(root, black, copper, -0.082, true);
  magazine(root, 0.011, socket, titanium, 0.031);
}

// One depth-writing surface: simulate a dark glass jacket, twisted filaments and
// moving charge inside it without stacking transparent, nearly coincident shells.
function plasmaCore(clock) {
  return new THREE.ShaderMaterial({
    name: 'PlasmaCore', uniforms: { flowTime: clock }, toneMapped: false,
    vertexShader: `
      varying vec3 local, eye, norm;
      void main() {
        local = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        eye = -mv.xyz;
        norm = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 local, eye, norm;
      uniform float flowTime;
      float strand(vec2 around, float phase, float width) {
        float d = 1. - dot(around, vec2(cos(phase), sin(phase)));
        return 1. - smoothstep(.0, width + fwidth(d), d);
      }
      void main() {
        // The lathe's local Z increases from muzzle to receiver. All three
        // windows share this coordinate, so light travels through the clamps.
        float distanceToTip = local.z / .109;
        vec2 around = normalize(local.xy);
        float face = clamp(dot(normalize(eye), normalize(norm)), 0., 1.);
        float rim = pow(1. - face, 2.);
        float wave = 6.2831853 * (1.64 * distanceToTip + 1.22 * flowTime);
        float eddy = .24 * sin(wave * 1.6) + .11 * sin(wave * 3.2 - flowTime);
        float twist = .36 * wave + eddy;
        float beam = strand(around, twist, .052) + .8 * strand(around, twist + 3.14, .04);
        float thread = strand(around, -twist + .7, .02) + strand(around, -twist + 3.84, .025);
        // A bright axial filament splits into wisps under each passing surge.
        float axis = around.y + .16 * sin(wave + around.x) + .09 * sin(wave * 2.7);
        float spine = exp(-axis * axis * 24.);
        float split = axis + .36 + eddy;
        float wisps = exp(-split * split * 68.) + .65 * exp(-pow(abs(axis - .43 + eddy), 2.) * 55.);
        float packet = .5 + .5 * cos(wave + .85 * around.y + eddy);
        float front = pow(packet, 6.);
        vec3 rgb = mix(vec3(.001,.006,.04), vec3(.002,.046,.21), face);
        rgb += vec3(.004,.25,.68) * (packet * .52 + beam + .65 * wisps);
        rgb += vec3(.13,.72,.94) * (beam * (.26 + .58 * packet) + .42 * thread);
        rgb += vec3(.38,.91,1.) * (spine * (.52 + packet) + front * (.32 + .72 * wisps));
        rgb = mix(rgb, vec3(.025,.37,.84), rim * .74);
        float glint = pow(max(0., dot(normalize(norm), normalize(vec3(-.45,.75,.48)))), 30.);
        gl_FragColor = vec4(rgb + .42 * glint, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

// Four bevelled armor segments around a recessed carrier. Only the narrow
// inner lip emits light; the outside remains reflective even at peak charge.
function inductionRing(root, radius, z, alloy, slate, gold, light) {
  const ring = group(root, 'InductionRing', 0, z);
  const inner = radius - .0036;
  lathe(ring, slate, [[inner,-.0033],[radius-.001,-.0033],[radius-.001,.0033],
    [inner,.0033],[inner,-.0033]], 0, 40);
  const arc = new THREE.Shape();
  const a = .095, b = Math.PI / 2 - a;
  arc.absarc(0, 0, radius, a, b, false);
  arc.absarc(0, 0, inner + .0012, b, a, true);
  arc.closePath();
  const shoe = new THREE.ExtrudeGeometry(arc, { depth: .0058, bevelSize: .00045,
    bevelThickness: .00055, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -.0029);
  const sections = [0,1,2,3].map(i => shoe.clone().rotateZ(i * Math.PI / 2 + .32));
  part(ring, mergeGeometries(sections), alloy);
  lathe(ring, gold, [[inner+.0006,.0032],[inner+.0015,.0032],[inner+.0013,.00385],
    [inner+.0006,.00385],[inner+.0006,.0032]], 0, 40);
  lathe(ring, light, [[inner-.00065,-.0012],[inner+.0002,-.0012],[inner+.0002,.0012],
    [inner-.00065,.0012],[inner-.00065,-.0012]], 0, 40);
}

function luminous(root, slide, muzzleZ, clock) {
  const pearl = studioFinish(0xe1e7e7, .34, .22, { surface: 9, reflection: .42, clearcoat: .32, clearcoatRoughness: .29 });
  const slate = studioFinish(0x2c4255, .41, .52, { surface: 1, reflection: .28 });
  const gold = studioFinish(0xc49b57, .35, .62, { surface: 1, reflection: .39 });
  const alloy = studioFinish(0x768e9e, .34, .61, { surface: 1, reflection: .45 });
  const rubber = studioFinish(0x273242, .68, .08, { surface: 7, strength: .48, bump: .18, reflection: .09 });
  const frost = lamp('FrostTrim', 0x53c6f8, .36, 0x93edff, 2.25, clock);
  const cyan = lamp('BlueTrim', 0x168acb, .36, 0x4adcff, 2.1, clock);
  const core = plasmaCore(clock);
  const lip = lamp('RingLip', 0x167ca4, .32, 0x52dbff, 1.25, clock, .089);
  const recess = finish(0x102433, 0.63, 0.13);

  shell(slide, slate, [[-0.075, -0.008], [-0.063, 0.018], [-0.046, 0.028], [0.034, 0.028],
    [0.046, 0.015], [0.047, -0.002], [0.031, -0.014], [-0.054, -0.014]], 0.022, 0.003);
  cheeks(slide, gold, [[-0.078, 0.008], [-0.052, 0.029], [0.031, 0.030], [0.046, 0.018],
    [0.042, 0.009], [0.020, 0.004], [-0.038, 0.005]], 0.0117, 0.0103, 0.0016);
  cheeks(slide, pearl, [[-0.072, 0.011], [-0.050, 0.030], [0.032, 0.033], [0.042, 0.022],
    [0.038, 0.013], [0.017, 0.009], [-0.039, 0.009]], 0.012, 0.013, 0.0022);
  cheeks(slide, frost, [[-0.049, 0.014], [-0.037, 0.020], [0.016, 0.021], [0.026, 0.025],
    [0.033, 0.025], [0.016, 0.017], [-0.035, 0.017], [-0.043, 0.013]], 0.0188, 0.0016, 0.00055);
  cheeks(slide, pearl, [[-0.055, -0.016], [-0.045, -0.003], [0.011, -0.001], [0.036, 0.005],
    [0.035, -0.003], [0.022, -0.014], [-0.039, -0.020]], 0.0105, 0.0106, 0.002);
  cheeks(slide, gold, [[0.012, 0.032], [0.018, 0.040], [0.028, 0.036], [0.031, 0.032]],
    0.009, 0.005, 0.001);

  frontSight(slide, 'luminous', -.032, .026, slate, 0x78dfff);
  rearCap(slide, alloy, recess, gold, .008, .020, 'luminous');
  stamp(root, 'L-01', .01482,-.028,-.018);
  cheeks(slide, alloy, [[-.058,.019],[-.043,.030],[-.015,.032],[-.005,.029],[-.045,.025]], .0048,.004,.0008);
  cheeks(slide, slate, [[.007,.030],[.013,.035],[.027,.035],[.034,.029]], .009,.009,.0008);
  cheeks(slide, slate, [[-.052,.012],[-.038,.021],[.015,.022],[.025,.026],[.035,.026],
    [.016,.015],[-.034,.015],[-.043,.011]], .0182,.0018,.0005);
  cheeks(slide, alloy, [[-.043,.023],[-.034,.028],[.005,.030],[-.002,.025]], .01835,.0015,.0005);
  cheeks(slide, slate, [[-.047,-.011],[-.041,-.006],[-.004,-.005],[-.018,-.012]], .0156,.00165,.0005);
  for (let i = 0; i < 3; i++) {
    cheeks(slide, alloy, [[-.004,0],[.001,.005],[.004,.005],[-.001,0]], .0166,.00125,.00035,-.011,-.040+i*.008);
  }
  fasteners(slide, alloy, recess, [[.0186,.016,.027],[.0159,-.007,.016]]);

  // The core is housed in a split metal cradle, leaving the three light rings exposed.
  lathe(root, core, [[.007,0],[.0097,.013],[.0102,.085],[.007,.109]], -.184, 48).name = 'PlasmaCore';
  lathe(root, slate, [[0.009, 0], [0.014, 0.006], [0.016, 0.020], [0.014, 0.026]], -0.083, 16);
  for (const [radius, z] of [[0.018, -0.163], [0.021, -0.134], [0.019, -0.105]]) {
    inductionRing(root, radius, z, alloy, slate, gold, lip);
    lathe(root, alloy, [[.009,0],[.011,.001],[.011,.005],[.009,.006]], z - .003, 20);
    lathe(root, gold, [[.0111,0],[.0115,.0005],[.0115,.0017],[.0111,.0022]], z - .0011, 20);
  }
  lathe(root, slate, [[0.010, 0], [0.014, 0.007], [0.011, 0.015], [0.008, 0.020]], -0.195, 16);
  nose(root, muzzleZ, 0.0115, gold, recess, 24);
  lathe(root, alloy, [[.012,0],[.016,.003],[.016,.009],[.012,.013]], -.193, 12);
  cheeks(root, slate, [[-.194,.005],[-.187,.017],[-.175,.021],[-.150,.026],[-.098,.026],
    [-.058,.016],[-.064,.009],[-.102,.019],[-.156,.019],[-.181,.010]], .008,.006,.0012);
  cheeks(root, pearl, [[-.173,.020],[-.149,.027],[-.097,.028],[-.067,.021],[-.099,.022],[-.152,.022]], .0088,.0064,.0009);
  cheeks(root, alloy, [[-.193,-.006],[-.181,-.017],[-.152,-.026],[-.087,-.026],[-.076,-.018],
    [-.151,-.021],[-.177,-.012]], .008,.007,.0011);
  fasteners(root, gold, recess, [[.0119,.0234,-.144,.0017],[.0119,.0234,-.103,.0017]]);
  cheeks(root, pearl, [[-0.192, -0.007], [-0.187, -0.015], [-0.169, -0.019], [-0.180, -0.009]],
    0.010, 0.007, 0.0014);
  cheeks(root, gold, [[-0.159, -0.025], [-0.142, -0.026], [-0.073, -0.018], [-0.064, -0.012],
    [-0.087, -0.015], [-0.143, -0.019]], 0.0095, 0.0048, 0.0012);
  shell(root, slate, [[-0.104, -0.024], [-0.060, -0.014], [0.033, -0.010], [0.041, -0.017],
    [0.023, -0.039], [-0.063, -0.040], [-0.102, -0.032]], 0.029, 0.0026);
  shell(root, slate, [[-0.025, -0.030], [0.022, -0.028], [0.017, -0.047],
    [0.034, -0.096], [0.025, -0.115], [-0.018, -0.113], [-0.021, -0.080]], 0.0255, 0.0032).name = 'PistolGrip';
  cheeks(root, pearl, [[-0.021, -0.047], [0.009, -0.040], [0.016, -0.062], [-0.007, -0.080],
    [-0.016, -0.074]], 0.013, 0.0055, 0.0016);
  cheeks(root, pearl, [[-0.014, -0.090], [0.019, -0.067], [0.027, -0.095], [0.020, -0.108],
    [-0.009, -0.109]], 0.013, 0.0055, 0.0016);
  cheeks(root, frost, [[-0.005, -0.086], [0.012, -0.074], [0.013, -0.078], [-0.003, -0.090]],
    0.0159, 0.0018, 0.00055);
  pivot(root, gold, frost, -.029, -.049, .031);
  cheeks(root, cyan, [[-.085, -.027], [-.067, -.023], [-.058, -.023], [-.062, -.026]], .0146, .0015, .0005);
  shell(slide, cyan, [[-.044, .026], [-.040, .030], [.022, .030], [.025, .026]], .005, .0008);
  gripWrap(root, rubber, alloy, -.004);
  cheeks(root, slate, [[-.009,-.095],[.017,-.077],[.023,-.097],[.017,-.104],[-.006,-.104]], .0157,.0018,.0007);
  cheeks(root, gold, [[-.005,-.099],[.016,-.085],[.017,-.088],[.002,-.099]], .0166,.0012,.0004);
  fasteners(root, alloy, recess, [[.016,-.055,-.009],[.0167,-.099,.015]]);
  guard(root, alloy, gold, -0.091, false);
  magazine(root, 0.004, slate, gold, 0.032);
}

function carbonFinish() {
  // Mipmapped, low-contrast weave instead of microgeometry or high-frequency shader highlights.
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = ((x >> 3) + (y >> 3)) % 4 < 2;
      const crown = Math.sin(Math.PI * ((warp ? x : y) % 8 + 0.5) / 8);
      const gray = (warp ? 193 : 170) + 23 * crown;
      const i = (y * size + x) * 4;
      data.set([gray, gray, gray, 255], i);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(74, 74);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const carbon = finish(0x505461, 0.67, 0.21, { map });
  carbon.addEventListener('dispose', () => map.dispose());
  return carbon;
}

function shadow(root, slide, muzzleZ, clock) {
  const obsidian = studioFinish(0x313643, .46, .46, { surface: 1, reflection: .22 });
  const facets = studioFinish(0x424957, .43, .52, { surface: 1, reflection: .25 });
  facets.flatShading = true;
  const iron = studioFinish(0x616574, .42, .54, { surface: 1, reflection: .27 });
  const rubber = studioFinish(0x22232a, .68, .08, { surface: 7, strength: .58, bump: .18, reflection: .07 });
  const black = finish(0x181a20, 0.71, 0.19);
  const bronze = studioFinish(0x98694c, .42, .61, { surface: 1, reflection: .3 });
  const ember = lamp('Vent', 0x822834, .23, 0xff3726, 1.55, clock);
  const inlay = lamp('RedTrim', 0xb83e4b, .36, 0xff263b, 1.85, clock);
  const sightRed = signal(0xe35758, 0.45);

  shell(slide, obsidian, [[-0.118, -0.004], [-0.108, 0.010], [-0.066, 0.019], [-0.031, 0.018],
    [-0.019, 0.022], [0.034, 0.022], [0.048, 0.011], [0.044, -0.003], [0.024, -0.013],
    [-0.079, -0.014], [-0.106, -0.009]], 0.030, 0.0024);
  cheeks(slide, iron, [[-0.105, 0.002], [-0.060, 0.013], [-0.028, 0.012], [-0.043, 0.002],
    [-0.080, -0.005]], 0.015, 0.003, 0.0008);
  cheeks(slide, inlay, [[-0.096, 0.001], [-0.061, 0.010], [-0.036, 0.010],
    [-0.044, 0.007], [-0.061, 0.007], [-0.088, 0.000]], 0.0167, 0.0016, 0.00045);
  cheeks(slide, black, [[-0.013, -0.006], [0.004, 0.014], [0.036, 0.015], [0.035, 0.008],
    [0.011, -0.006]], 0.0153, 0.003, 0.0009);
  for (let i = 0; i < 4; i++) {
    cheeks(slide, obsidian, [[0, 0], [0.009, 0.009], [0.013, 0.009], [0.004, 0]],
      0.0171, 0.0021, 0.0007, 0.001, -0.004 + i * 0.007);
  }
  cheeks(slide, bronze, [[0.028, 0.022], [0.030, 0.028], [0.042, 0.028], [0.042, 0.021]], 0.008, 0.004, 0.0007);
  const sightDot = new THREE.SphereGeometry(0.00145, 12, 8);
  for (const side of [-1, 1]) part(slide, sightDot, sightRed, side * 0.008, 0.025, 0.0421);

  rearCap(slide, obsidian, black, bronze, .004, .024, 'shadow');
  stamp(root, 'S-02', .01388,-.0292,-.009);
  cheeks(slide, black, [[-.093,-.008],[-.073,-.006],[-.037,0],[-.023,.009],[-.016,.007],
    [-.029,-.006],[-.052,-.010]], .0154,.0017,.0005);
  cheeks(slide, iron, [[-.083,-.008],[-.042,-.003],[-.046,-.006],[-.071,-.009]], .0162,.0014,.0004);
  shell(slide, black, [[-.040,.017],[-.025,.023],[.028,.023],[.035,.019]], .015,.0009);
  cheeks(slide, iron, [[-.042,.016],[-.021,.022],[.021,.023],[.026,.020],[-.017,.019]], .011,.004,.00075);
  for (let i = 0; i < 4; i++) {
    part(slide, new THREE.BoxGeometry(.008,.001,.002), black, 0,.0246,-.011+i*.005);
  }
  shell(slide, iron, [[-.030,.021],[-.018,.024],[.009,.024],[.012,.021]], .010,.0007);
  fasteners(slide, iron, black, [[.0153,.012,-.020],[.0153,.003,.035,.00175]]);

  lathe(root, facets, [[0.0126, 0.004], [0.015, 0.011], [0.0173, 0.026], [0.0173, 0.123],
    [0.019, 0.142], [0.015, 0.156]], muzzleZ, 8);
  nose(root, muzzleZ, 0.0128, iron, black, 24);
  lathe(root, bronze, [[0.0172, 0], [0.020, 0.003], [0.020, 0.010], [0.018, 0.013]], -0.139, 8);
  lathe(root, iron, [[.014,0],[.016,.002],[.016,.006],[.0155,.007]], -.249, 16);
  lathe(root, black, [[.0152,0],[.0178,.002],[.0178,.006],[.016,.008]], -.242, 12);
  for (const z of [-.147,-.141,-.129,-.123]) {
    lathe(root, black, [[.017,0],[.0197,.0015],[.0197,.004],[.017,.005]], z, 16);
  }
  shell(root, black, [[-.233,.014],[-.222,.017],[-.158,.017],[-.146,.014]], .014,.0008);
  shell(root, iron, [[-.224,.016],[-.216,.018],[-.181,.018],[-.176,.016]], .008,.0006);
  const ventPlate = closedPath(new THREE.Shape(), [[-0.237, -0.006], [-0.221, 0.006], [-0.163, 0.007],
    [-0.148, 0.002], [-0.151, -0.010], [-0.223, -0.011]]);
  for (let i = 0; i < 6; i++) {
    const z = -0.222 + i * 0.011;
    ventPlate.holes.push(closedPath(new THREE.Path(), [[z - 0.004, -0.006], [z + 0.001, -0.006],
      [z + 0.006, 0.003], [z + 0.001, 0.003]]));
    cheeks(root, ember, [[-0.003, -0.006], [0.002, 0.003], [0.007, 0.003], [0.002, -0.006]],
      0.0169, 0.0015, 0.00045, -0.0009, z - 0.001);
  }
  const vents = cutPlate(ventPlate, 0.003, 0.00055);
  for (const side of [-1, 1]) part(root, vents, obsidian, side * 0.0175);

  shell(root, obsidian, [[-0.122, -0.016], [-0.072, -0.009], [0.037, -0.009], [0.043, -0.016],
    [0.025, -0.035], [-0.038, -0.034], [-0.084, -0.033], [-0.117, -0.027]], 0.027, 0.0026);
  shell(root, obsidian, [[-0.023, -0.030], [0.026, -0.031], [0.018, -0.051],
    [0.037, -0.101], [0.030, -0.114], [-0.012, -0.114], [-0.018, -0.088]], 0.0258, 0.0028).name = 'PistolGrip';
  cheeks(root, carbonFinish(), [[-0.018, -0.053], [0.014, -0.043], [0.030, -0.096],
    [0.025, -0.108], [-0.008, -0.108], [-0.013, -0.084]], 0.0134, 0.0036, 0.0012);
  cheeks(root, bronze, [[-0.013, -0.053], [0.007, -0.047], [0.011, -0.053], [0.001, -0.057],
    [-0.014, -0.063]], 0.0155, 0.0019, 0.0007);
  pivot(root, bronze, black, -.023, -.027, .029);
  cheeks(root, black, [[-.018, -.025], [-.010, -.019], [.017, -.019], [.012, -.025]], .0138, .002, .0005);
  frontSight(slide, 'shadow', -.057, .017, black, 0xff6262);
  gripWrap(root, rubber, black, -.001);
  cheeks(root, iron, [[-.105,-.025],[-.082,-.019],[-.047,-.019],[-.056,-.025],[-.092,-.028]], .0135,.0016,.0005);
  cheeks(root, black, [[-.095,-.024],[-.078,-.021],[-.054,-.021],[-.060,-.024]], .0144,.0014,.0004);
  cheeks(root, black, [[-.005,-.102],[.018,-.088],[.022,-.092],[.019,-.104]], .0151,.00165,.0005);
  fasteners(root, iron, black, [[.0167,-.054,.002],[.016,-.099,.014],[.0136,-.022,.022]]);
  guard(root, iron, bronze, -0.077, true);
  magazine(root, 0.009, black, obsidian, 0.031);
}

const models = new Map([
  ['tactical', ['T-03 游隼', -0.15, tactical]],
  ['luminous', ['L-01 星环', -0.20, luminous]],
  ['shadow', ['S-02 夜幕', -0.26, shadow]],
]);

/** Game art in meters: +Y up, -Z forward, muzzle axis at y = 0. */
export function buildPistolModel(style, clock = { value: 0 }) {
  const model = models.get(style);
  if (!model) throw new RangeError(`Unknown pistol style: ${style}`);
  const [name, muzzleZ, build] = model;
  const root = new THREE.Group();
  root.name = name;
  const slide = group(root, 'Slide');
  const muzzle = new THREE.Object3D();
  muzzle.name = 'Muzzle';
  muzzle.position.z = muzzleZ;
  root.add(muzzle);
  build(root, slide, muzzleZ, clock);
  return root;
}
