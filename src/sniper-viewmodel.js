import * as THREE from 'three';
import { inlay, stencil, tideline } from './weapon-inlays.js';

// NT-90 is an original game prop. Blue ceramic slabs and transverse optic
// collars sit over a dark, elongated sculpture, not a scaled-up rifle shell.
export function buildSniper(rig, clock, glow, { finish, mesh, block, profile, tube, stud }) {
  const ceramic = finish(0x536d88, 0.40, 0.28, 0, 0.23);
  const indigo = finish(0x344956, 0.43, 0.43, 1, 0.33);
  const titanium = finish(0x7592a5, 0.30, 0.59, 1, 0.36);
  const basalt = finish(0x263038, 0.64, 0.25, 0, 0.32);
  const woven = finish(0x293942, 0.60, 0.14, 2, 0.46);
  const rubber = finish(0x181e24, 0.81, 0.05, 0, 0.27);
  const enamel = finish(0xb3c5ce, 0.63, 0.10, 0, 0.10);
  const amber = finish(0xb37d54, 0.41, 0.46, 1, 0.29);
  const flow = tideline(clock, glow, 0x299ebf, 0x9ce9fb);

  profile(rig, basalt, [[-.56,-.079],[-.53,.005],[-.40,.053],[-.22,.056],[.10,.080],[.34,.067],[.48,.043],[.56,.005],[.50,-.075],[.26,-.108],[-.19,-.103],[-.31,-.056],[-.51,-.105]], .134, 0, 0, 0, .013);
  profile(rig, rubber, [[-.566,-.119],[-.546,.011],[-.51,.003],[-.524,-.115],[-.540,-.132]], .135, 0, 0, 0, .008);
  profile(rig, woven, [[-.496,-.021],[-.413,.029],[-.276,.035],[-.258,.015],[-.321,-.034],[-.474,-.064]], .145, 0, 0, 0, .006);
  profile(rig, indigo, [[-.209,-.089],[-.112,-.081],[-.091,-.155],[-.133,-.310],[-.206,-.303],[-.218,-.265],[-.185,-.139]], .103, 0, 0, 0, .009);
  for (let i = 0; i < 5; i++) block(rig, woven, .111, .010, .053, 0, -.164 - i * .021, .147 + i * .009, .002).rotation.x = -.37;
  profile(rig, indigo, [[-.021,-.112],[.125,-.104],[.127,-.143],[.084,-.190],[-.029,-.191],[-.040,-.172],[.077,-.167],[.108,-.128],[-.018,-.135]], .073, 0, 0, 0, .004);
  profile(rig, titanium, [[-.016,-.124],[.017,-.130],[.002,-.161],[-.012,-.17],[-.011,-.146]], .025, 0, 0, 0, .002);

  // The lower cowl is swept upward in two breaks, leaving a slim dark nose.
  profile(rig, basalt, [[.32,.054],[.47,.087],[.74,.078],[.93,.060],[1.061,.025],[1.051,-.020],[.925,-.062],[.67,-.087],[.36,-.090],[.318,-.055]], .139, 0, 0, 0, .01);
  profile(rig, ceramic, [[.28,.059],[.49,.079],[.75,.066],[.946,.050],[1.062,.021],[1.002,.019],[.922,.035],[.528,.049],[.316,.027]], .155, 0, 0, 0, .006);
  profile(rig, woven, [[.466,-.037],[.90,-.024],[.949,-.042],[.868,-.076],[.493,-.093],[.431,-.074]], .158, 0, 0, 0, .004);
  for (const side of [-1, 1]) {
    profile(rig, indigo, [[-.258,.000],[-.161,.073],[.178,.066],[.336,.054],[.374,.027],[.30,-.050],[.15,-.074],[-.161,-.059],[-.24,-.033]], .038, side * .0655, 0, 0, .007);
    profile(rig, ceramic, [[-.230,.001],[-.147,.067],[.183,.062],[.289,.045],[.312,.025],[.274,-.013],[.137,-.028],[-.15,-.039],[-.221,-.024]], .025, side * .081, 0, 0, .006);
    profile(rig, titanium, [[-.226,.002],[-.147,.063],[-.093,.063],[-.159,.033],[-.190,.002]], .008, side * .094, 0, 0, .002);
    profile(rig, amber, [[-.227,-.008],[-.195,-.006],[-.173,-.033],[-.198,-.03]], .006, side * .094, 0, 0, .002);
    profile(rig, indigo, [[.313,.010],[.469,.047],[.651,.047],[.846,.035],[.965,.012],[.934,-.016],[.827,-.029],[.592,-.045],[.427,-.049],[.351,-.038]], .020, side * .071, 0, 0, .005);
    profile(rig, ceramic, [[.521,.033],[.653,.031],[.834,.014],[.897,.001],[.862,-.008],[.697,.005],[.538,.007],[.494,-.01]], .012, side * .083, 0, 0, .003);
    for (const [y, u] of [[-.052,-.119],[-.030,.281],[.021,.370],[-.017,.908]]) stud(rig, side * (u < .32 ? .094 : .082), y, -u, .007);
    for (let i = 0; i < 5; i++) {
      const z = -.814 + i * .035;
      block(rig, titanium, .009, .022, .011, side * .081, -.045, z, .0018).rotation.x = .60;
      block(rig, rubber, .002, .017, .007, side * .086, -.046, z, .0004).rotation.x = .60;
    }
    for (const [x, lane, width] of [
      [.095, [[-.132,-.020],[-.086,-.003],[.083,-.002],[.177,.019],[.254,.017]], .012],
      [.086, [[.377,-.027],[.452,-.014],[.596,-.014],[.697,-.019],[.819,-.012],[.889,-.006]], .009],
    ]) {
      inlay(rig, rubber, side * x, lane, width + .006);
      inlay(rig, flow, side * (x + .0009), lane, width);
    }
  }
  stencil(rig, block, enamel, 'NT-90', -.096, .014, -.118, .0068, .0052, .0034);
  for (let i = 0; i < 3; i++) block(rig, i ? enamel : amber, .002, .010 - i * .001, .003,
    -.096, .032, .126 + i * .008, .0004).rotation.x = .42;

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -.108, -.264);
  rig.add(cell);
  profile(cell, basalt, [[-.089,.010],[.093,.018],[.085,-.116],[.062,-.150],[-.062,-.145],[-.086,-.112]], .117, 0, 0, 0, .007);
  profile(cell, indigo, [[-.072,-.014],[.076,-.008],[.072,-.094],[.054,-.114],[-.053,-.11],[-.065,-.088]], .128, 0, 0, 0, .004);
  block(cell, amber, .133, .025, .164, 0, -.137, 0, .004);
  for (const sign of [-1,1]) for (let i = 0; i < 3; i++) {
    block(cell, woven, .005, .062, .013, sign * .066, -.064, .042 - i * .031, .001).rotation.x = -.25;
  }

  const axis = .216;
  function ring(mat, points, y = axis, segments = 32) {
    const geo = new THREE.LatheGeometry(points.map(([r, u]) => new THREE.Vector2(r, u)), segments);
    mesh(rig, geo, mat, 0, y, 0).rotation.x = -Math.PI / 2;
  }
  // Sweep the contour of the optic as one hollow silhouette. Layered collars
  // texture the outside while stacked tinted elements leave the center clear.
  const outline = [[.046,-.239],[.059,-.239],[.066,-.218],[.065,-.124],[.046,-.063],
    [.043,-.022],[.043,.298],[.052,.358],[.081,.439],[.081,.527],[.073,.546],
    [.061,.546],[.061,.488],[.035,.298],[.034,-.043],[.046,-.121],[.046,-.239]];
  ring(indigo, outline);
  ring(rubber, [[.045,-.255],[.058,-.255],[.068,-.241],[.067,-.208],
    [.061,-.200],[.049,-.201],[.045,-.255]]);
  ring(titanium, [[.060,-.195],[.068,-.195],[.068,-.183],[.062,-.176],[.060,-.195]]);
  ring(amber, [[.060,-.145],[.067,-.145],[.067,-.137],[.061,-.131],[.060,-.145]]);
  ring(basalt, [[.042,.250],[.050,.250],[.052,.263],[.052,.288],[.043,.298],[.042,.250]]);
  ring(titanium, [[.065,.498],[.081,.498],[.087,.507],[.087,.541],[.078,.554],[.063,.554],[.065,.498]]);
  ring(amber, [[.080,.472],[.084,.472],[.084,.480],[.080,.484],[.080,.472]]);
  ring(rubber, [[.057,.529],[.063,.529],[.063,.552],[.058,.552],[.057,.529]]);
  for (const at of [-.096,.264]) {
    block(rig, basalt, .104, .028, .070, 0, .110, -at, .005);
    profile(rig, titanium, [[-.023,-.035],[.020,-.035],[.034,-.002],[.027,.043],[-.027,.043],[-.034,.023]],
      .070, 0, .154, -at, .006);
  }
  for (let i = 0; i < 21; i++) {
    const a = 2 * Math.PI * i / 21;
    block(rig, woven, .010, .012, .029, .066 * Math.sin(a), axis + .066 * Math.cos(a), .224,
      .0024).rotation.z = -a;
  }
  profile(rig, basalt, [[-.015,-.008],[.193,-.008],[.195,.018],[.166,.042],[.035,.043],[-.008,.023]], .109, 0, axis, 0, .005);
  profile(rig, ceramic, [[.020,.005],[.162,.005],[.178,.014],[.165,.031],[.040,.032]], .011, -.056, axis, 0, .003);
  const opticLane = [[.043,axis+.020],[.069,axis+.013],[.144,axis+.013]];
  inlay(rig, rubber, -.0621, opticLane, .004);
  inlay(rig, flow, -.063, opticLane, .004, .35);
  tube(rig, basalt, .031, .028, [0,axis+.026,-.091], [0,axis+.077,-.091], 16);
  tube(rig, titanium, .029, .029, [0,axis+.065,-.091], [0,axis+.079,-.091], 12);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    block(rig, rubber, .006, .012, .007, .027 * Math.cos(a), axis + .071, -.091 + .027 * Math.sin(a), .001).rotation.y = -a;
  }
  block(rig, amber, .020, .0015, .006, 0, axis + .0797, -.079, .0003);
  const lens = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 plane; varying vec3 eye;
      void main() { plane = position.xy; vec4 mv=modelViewMatrix*vec4(position,1.);eye=normalize(-mv.xyz);gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 plane; varying vec3 eye;
      void main() {
        float rim = smoothstep(0.46, 1.0, length(plane));
        float arc = pow(max(dot(normalize(plane + vec2(0.00001)), vec2(-0.6, 0.8)), 0.0), 7.0);
        float polish = rim * arc;
        // Multicoated optical glass: a curved city-light band, a much weaker
        // secondary reflection, and a dark clear optical center. No flat decal.
        vec2 p=plane+eye.xy*.18;
        float camber=p.y-.18*p.x*p.x+.37*p.x;
        vec2 band=(camber-vec2(.32,-.41))/vec2(.11,.055);
        float stripe=exp(-band.x*band.x)*smoothstep(-.96,-.23,p.x)*(1.-smoothstep(.40,1.,p.x));
        float ghost=exp(-band.y*band.y)*(1.-smoothstep(.0,.9,abs(p.x+.20)));
        vec3 color=mix(vec3(.012,.038,.064),vec3(.043,.15,.18),rim);
        color+=vec3(.07,.43,.48)*stripe+vec3(.21,.073,.19)*ghost+vec3(.13,.22,.24)*polish;
        gl_FragColor=vec4(color,.54+.24*rim+.19*stripe);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const disk = new THREE.CircleGeometry(1, 48);
  for (const [radius, z] of [[.046, .212], [.060, -.532]]) {
    const element = mesh(rig, disk, lens, 0, axis, z);
    element.scale.setScalar(radius);
    element.renderOrder = 2;
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    block(rig, enamel, .003, .008, .0015, .053 * Math.cos(a), axis + .053 * Math.sin(a), .257, .0003).rotation.z = a - Math.PI / 2;
  }

  const crownY = .023;
  tube(rig, titanium, .039, .025, [0,crownY,-.93], [0,crownY,-1.36], 20);
  const housing = [[1.224,-.034],[1.253,-.052],[1.445,-.048],[1.505,-.020],[1.497,.029],
    [1.460,.051],[1.285,.054],[1.23,.038]];
  profile(rig, indigo, housing, .096, 0, crownY, 0, .007);
  ring(titanium, [[.031,1.469],[.047,1.469],[.046,1.511],[.037,1.524],[.026,1.523],[.026,1.48],[.031,1.469]], crownY, 24);
  tube(rig, rubber, .031, .030, [0,crownY,-1.510], [0,crownY,-1.514], 24);
  profile(rig, amber, [[1.274,.035],[1.294,.05],[1.313,.05],[1.296,.036]], .099, 0, crownY, 0, .001);
  for (const s of [-1,1]) {
    profile(rig, basalt, [[1.279,-.017],[1.315,.021],[1.441,.022],[1.467,.008],[1.432,-.024],[1.314,-.029]], .007, s * .049, crownY, 0, .002);
    for (let i = 0; i < 3; i++) block(rig, titanium, .006, .030, .011,
      s * .054, crownY - .002, -1.324 - i * .040, .002).rotation.x = .60;
  }
  return { cell, cellRest, sightY: axis, nozzle: new THREE.Vector3(0, crownY, -1.527) };
}
