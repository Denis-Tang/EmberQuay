import * as THREE from 'three';
import {
  CLOTH, WEBBING, LEATHER, METAL, RUBBER, POLYMER, COATED, LENS, SKIN,
  CERAMIC, CARBON, GLOW_CYAN, GLOW_CRIMSON, GLOW_AMBER,
} from '../bot-geometry.js';
import { skinFace } from './tailoring.js';

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const clip = THREE.MathUtils.clamp;

// A woven strap follows the torso with real 4mm thickness and two selvages, avoiding zero-thickness coplanar faces.
function strap(b, knots, w, color, edge, zone = .88, finish = WEBBING, edgeFinish = WEBBING) {
  const src = knots.map(k => new THREE.Vector3(...k)), path = new THREE.CatmullRomCurve3(src);
  const xyz = [], one = [], rim = [[], []];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, p = path.getPoint(t), d = path.getTangent(t), dx = Math.sqrt(Math.max(.06, 1 - d.x * d.x));
    const u = new THREE.Vector3(1, 0, 0).addScaledVector(d, -d.x).multiplyScalar(w / (2 * dx));
    for (const s of [-1, 1]) {
      const q = p.clone().addScaledVector(u, s);
      // Seat the outer edge on the slope of the shoulder.
      q.y -= .013 * THREE.MathUtils.smoothstep(q.y, .49, .565) * THREE.MathUtils.smoothstep(Math.abs(q.x), .095, .134);
      xyz.push(...q.toArray());
      if (i % 3 === 0) rim[s < 0 ? 0 : 1].push(q.toArray());
    }
    if (i) { const k = i * 2; one.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(one); g.computeVertexNormals();
  const nrm = g.attributes.normal, front = new Float32Array(xyz.length), back = new Float32Array(xyz.length);
  for (let i = 0; i < nrm.count; i++) {
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    front[i * 3] = xyz[i * 3] + nx * .0022; front[i * 3 + 1] = xyz[i * 3 + 1] + ny * .0022; front[i * 3 + 2] = xyz[i * 3 + 2] + nz * .0022;
    back[i * 3] = xyz[i * 3] - nx * .0022; back[i * 3 + 1] = xyz[i * 3 + 1] - ny * .0022; back[i * 3 + 2] = xyz[i * 3 + 2] - nz * .0022;
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(front, 3)); g.computeVertexNormals();
  const solid = new THREE.BufferGeometry(); solid.setAttribute('position', new THREE.Float32BufferAttribute(back, 3));
  solid.setIndex(one.slice().reverse()); solid.computeVertexNormals();
  b.surface(g, color, finish, zone); b.surface(solid, color, finish, zone);
  for (const edgeLine of rim) b.piping(edge, edgeLine, .0022, edgeFinish, zone);
}

// ============================================================================
// 1. CHEST LOADOUT, COLLAR & WAIST BELT
// ============================================================================

function tacticalCollar(b, pal, i) {
  const c = i % 3 === 0 ? mix(pal.shirt, 0x3b4342, .35) : mix(pal.shirt, 0x494d46, .42);
  const scarf = (x, y, z, a, f) => {
    const low = clip((.572 - y) / .062, 0, 1), bias = Math.cos(a - .22);
    return [
      x + .003 * Math.sin(a * 2),
      y + .025 - .048 * Math.pow(Math.max(0, bias), 7) * low + .010 * Math.sin(a + .5),
      1.08 * z - .016 + .042 * Math.max(0, f) * low,
      .87 + .13 * Math.cos(a * 4 + y * 42),
    ];
  };
  const weave = [.95, 0, .96, -9];
  b.form(c, [
    [.510, .080, .081], [.518, .085, .087], [.528, .088, .091], [.539, .084, .086],
    [.551, .080, .081], [.562, .076, .077], [.572, .071, .071],
  ], { sides: 28, sculpt: scarf, folds: [[.528, 0, .007, .006, 1.7, .008], [.547, 1.4, .007, .007, 1.5, -.010]] }, weave, .94);
}

function tacticalLoadout(builder, chest, waist, pal, i) {
  const b = builder(chest, 'Compact JPC plate carrier, radio harness and assault pack', .76);
  const carrier = pal.canvas, web = mix(carrier, 0x343937, .48), edge = mix(carrier, 0xd8cdb6, .24);
  const armorDark = pal.armor, metal = pal.trim, mark = pal.mark, magTan = 0x6f685a;

  // Compact hexagonal SAPI ballistic plate carrier
  const sapi = [[-.090, .106], [.090, .106], [.125, .046], [.123, -.118], [.095, -.139], [-.095, -.139], [-.123, -.118], [-.125, .046]];
  b.plate(carrier, sapi, .026, 0, .332, .134, -.05, 0, 0, CLOTH, 1.38, .78);
  // Upper admin panel & laser-cut MOLLE webbing rows.
  b.plate(mix(carrier, 0x3b3d37, .18), [[-.080, .035], [.080, .035], [.103, -.014], [.093, -.046], [-.093, -.046], [-.103, -.014]], .010, 0, .392, .146, -.11, 0, 0, WEBBING, 1.45, .88);
  for (let k = 0; k < 3; k++) b.piping(web, [[-.080, .338 + k * .019, .147], [0, .340 + k * .019, .155], [.080, .338 + k * .019, .147]], .0030, WEBBING, .80);

  // Sand/accent identification morale patch on upper chest.
  const sx = pal.variant % 2 === 0 ? 1 : -1;
  b.plate(mark, [[-.031, .012], [.031, .012], [.031, -.012], [-.031, -.012]], .004, sx * .052, .398, .153, -.14, sx * .16, 0, WEBBING, .6, .92);

  // Contoured shoulder straps, brushed metal quick-release buckles & skeletonized cummerbund.
  b.form(mix(web, armorDark, .48), [[.202, .162, .124], [.214, .169, .129], [.281, .171, .129], [.297, .167, .125]],
    { sides: 24, squareness: .71 }, WEBBING, .49);
  for (const s of [-1, 1]) {
    strap(b, [
      [s * .091, .404, .134], [s * .099, .488, .097], [s * .114, .548, .050], [s * .118, .573, -.020],
      [s * .115, .547, -.096], [s * .102, .480, -.131], [s * .090, .382, -.129],
    ], .046, mix(web, armorDark, .54), web, .90);
    b.part('pad', armorDark, s * .099, .455, .118, .057, .040, .016, -.46, s * .10, 0, POLYMER, .90);
    b.part('box', edge, s * .099, .456, .129, .039, .016, .006, -.46, s * .10, 0, WEBBING, .90);
    for (let r = 0; r < 3; r++) {
      const ry = .218 + r * .033;
      b.piping(web, [[s * .122, ry, .112], [s * .169, ry, .048], [s * .170, ry, -.034], [s * .120, ry, -.112]], .0058, WEBBING, .52);
    }
  }

  // Three slim front rifle magazine pouches with peeking polymer magazines & pull tabs.
  for (let k = -1; k <= 1; k++) {
    const px = k * .070, pz = .152 - Math.abs(k) * .010;
    b.part('pad', mix(carrier, 0x3b3e38, .22), px, .248, pz, .062, .110, .035, -.03, k * .14, 0, WEBBING, .65);
    b.part('box', magTan, px, .306, pz - .002, .048, .030, .023, -.03, k * .14, 0, POLYMER, .70);
    b.part('box', mark, px, .317, pz + .011, .017, .011, .006, -.03, k * .14, 0, WEBBING, .74);
  }

  // Radio PTT & rear-MOLLE routed flexible whip antenna on support side (+X).
  b.part('pad', armorDark, .150, .296, .078, .040, .100, .036, 0, .44, .05, POLYMER, .70);
  b.part('box', metal, .096, .398, .138, .025, .036, .012, -.20, .24, 0, METAL, .88);
  b.piping(armorDark, [[.156, .346, .070], [.148, .382, -.055], [.148, .468, -.126], [.136, .560, -.148], [.124, .640, -.156]], .0028, RUBBER, .90);

  // Rear SAPI plate + slim hydration/assault pack with metallic drag handle & retention cord.
  b.plate(carrier, sapi, .023, 0, .338, -.126, .05, Math.PI, 0, CLOTH, 1.25, .72);
  b.part('pad', web, 0, .322, -.161, .178, .246, .063, .04, 0, 0, WEBBING, .66);
  b.part('pad', carrier, 0, .406, -.176, .158, .080, .046, .06, 0, 0, CLOTH, .78);
  b.piping(metal, [[-.042, .446, -.150], [-.032, .466, -.156], [.032, .466, -.156], [.042, .446, -.150]], .0048, METAL, .86);
  for (const s of [-1, 1]) {
    b.piping(mark, [[s * .060, .366, -.180], [-s * .058, .316, -.194], [s * .058, .267, -.192], [-s * .055, .228, -.171]], .0026, WEBBING, .72);
    b.part('box', web, s * .048, .403, -.201, .022, .071, .009, .06, 0, 0, WEBBING, .78);
    b.part('box', edge, s * .048, .390, -.206, .026, .014, .005, .06, 0, 0, WEBBING, .78);
  }
  tacticalCollar(b, pal, i);
  b.finish();

  // Snug 2-piece tactical battle belt & hip pouches.
  const w = builder(waist, 'Woven duty belt and split utility pouch', .34);
  w.form(web, [[.030, .176, .132, .015], [.036, .184, .137, .015], [.070, .184, .137, .015], [.075, .178, .133, .015]], { sides: 24, squareness: .82 }, WEBBING, .36);
  w.part('pad', metal, 0, .053, .155, .055, .033, .015, 0, 0, 0, METAL, .44);
  w.part('pad', armorDark, 0, .053, .165, .023, .019, .006, 0, 0, 0, POLYMER, .40);
  w.part('pad', carrier, .190, .052, .032, .027, .082, .043, .04, .22, -.04, WEBBING, .36);
  w.part('pad', carrier, -.186, .050, -.038, .031, .082, .053, 0, -.40, .04, WEBBING, .34);
  w.part('pad', web, .016, .048, -.126, .086, .074, .022, -.02, .05, 0, WEBBING, .30);
  w.finish();
}

function luminousLoadout(builder, chest, waist, pal) {
  const b = builder(chest, 'Ceramic exo-chestplate, clavicle armor and twin back thruster pods', .82);
  const ceramic = pal.armor, ceramicAlt = pal.armorAlt, joint = pal.joint, trim = pal.trim, glow = pal.glow;

  // Inner dark graphite mechanical core chassis under segmented ceramic plates
  b.form(joint, [
    [.188, .156, .118], [.225, .167, .127], [.305, .172, .129], [.395, .168, .122], [.468, .148, .106],
  ], { sides: 22, squareness: .74 }, CARBON, .56);

  // Sculpted V-chevron pearl-white ceramic upper sternum carapace
  const sternum = [
    [-.116, .092], [.116, .092], [.146, .034], [.122, -.046], [.042, -.088], [0, -.098],
    [-.042, -.088], [-.122, -.046], [-.146, .034],
  ];
  b.plate(ceramic, sternum, .030, 0, .380, .138, -.08, 0, 0, CERAMIC, 1.55, .88);

  // Layered ceramic collarbone / clavicle yoke plates + raised sculpted exo-collar
  for (const s of [-1, 1]) {
    b.plate(ceramic, [[-.052, .028], [.052, .028], [.062, -.022], [-.044, -.026]], .020, s * .108, .506, .078, -.58, s * .22, -s * .20, CERAMIC, .9, .92);
    b.plate(ceramicAlt, [[-.044, .022], [.044, .022], [.050, -.024], [-.042, -.020]], .016, s * .114, .556, -.018, .10, s * .14, -s * .10, CERAMIC, .6, .92);
    b.part('box', trim, s * .106, .474, .118, .034, .014, .012, -.48, s * .18, 0, METAL, .92);
    // Lateral metallic rib connectors linking chest to back carapace
    for (let r = 0; r < 2; r++) {
      const ry = .238 + r * .052;
      b.piping(trim, [[s * .128, ry, .108], [s * .174, ry + .008, .042], [s * .174, ry + .006, -.042], [s * .126, ry, -.112]], .0062, METAL, .64);
    }
  }
  // Sculpted high-tech ceramic & dark-seal exo-collar framing helmet base
  b.form(joint, [[.512, .084, .084], [.536, .086, .086], [.566, .080, .080], [.582, .074, .074]], { sides: 22, squareness: .82 }, CARBON, .92);
  b.form(ceramic, [[.510, .094, .092], [.532, .099, .097], [.558, .096, .094], [.572, .088, .086]], {
    sides: 22, squareness: .76,
    sculpt: (x, y, z, a, cos) => [x, y - Math.max(0, cos) * .022, z, 1 + .04 * cos],
  }, CERAMIC, .94);

  // Segmented lower abdominal pearl-white ceramic plates (2 clean layered chevrons)
  b.plate(ceramicAlt, [[-.098, .034], [.098, .034], [.084, -.028], [0, -.040], [-.084, -.028]], .022, 0, .272, .142, -.02, 0, 0, CERAMIC, 1.35, .74);
  b.plate(ceramic, [[-.084, .024], [.084, .024], [.072, -.024], [0, -.032], [-.072, -.024]], .020, 0, .214, .140, .02, 0, 0, CERAMIC, 1.25, .66);

  // Recessed dark channel & glowing ice-cyan chest conduit V-chevron & vertical reactor core lines
  b.piping(joint, [[-.084, .418, .141], [-.037, .361, .155], [0, .343, .158], [.037, .361, .155], [.084, .418, .141]], .0076, CARBON, .92);
  b.piping(glow, [[-.082, .418, .144], [-.036, .362, .158], [0, .344, .161], [.036, .362, .158], [.082, .418, .144]], .0042, GLOW_CYAN, .98);
  b.part('box', joint, 0, .384, .155, .022, .054, .008, -.10, 0, 0, CARBON, .94);
  b.part('box', glow, 0, .384, .159, .012, .048, .008, -.10, 0, 0, GLOW_CYAN, 1.0);
  for (const s of [-1, 1]) {
    b.part('box', glow, s * .066, .276, .151, .028, .007, .006, 0, s * .24, -s * .14, GLOW_CYAN, .88);
  }

  // Sculpted pearl-white back carapace + twin angled high-energy exo-thruster/capacitor pods
  b.plate(ceramic, [[-.104, .106], [.104, .106], [.126, .036], [.094, -.112], [0, -.132], [-.094, -.112], [-.126, .036]], .026, 0, .346, -.126, .05, Math.PI, 0, CERAMIC, 1.25, .82);
  // Central metallic spine conduit + glowing cyan core strip
  b.part('pad', joint, 0, .348, -.150, .048, .225, .036, .04, 0, 0, METAL, .78);
  b.part('box', glow, 0, .354, -.169, .011, .168, .009, .04, 0, 0, GLOW_CYAN, .98);

  // Twin angled dorsal thruster / capacitor pods — unmistakable sci-fi rear silhouette!
  for (const s of [-1, 1]) {
    // Upper armored thruster cowl (pearl-white ceramic)
    b.part('pad', ceramic, s * .090, .388, -.166, .072, .186, .076, .14, -s * .18, -s * .20, CERAMIC, .88);
    // Brushed titanium upper intake fin
    b.plate(trim, [[-.020, .048], [.020, .048], [.026, -.036], [-.026, -.036]], .012, s * .108, .454, -.174, .22, -s * .24, -s * .24, METAL, 0, .92);
    // Dark mechanical thruster nozzle base
    b.part('round', joint, s * .076, .292, -.158, .044, .054, .044, .22, 0, -s * .18, METAL, .74);
    // Glowing ice-cyan thruster exhaust core + side capacitor light strip
    b.part('round', glow, s * .074, .268, -.154, .030, .016, .030, .22, 0, -s * .18, GLOW_CYAN, .96);
    b.part('box', glow, s * .120, .392, -.166, .008, .112, .012, .14, -s * .18, -s * .20, GLOW_CYAN, .96);
  }
  b.finish();

  // Sleek metallic & pearl-white ceramic exo-belt with glowing cyan power cells
  const w = builder(waist, 'Ceramic exo-belt and cryo-capacitor hip pods', .42);
  w.form(joint, [[.030, .174, .130, .015], [.037, .182, .136, .015], [.071, .182, .136, .015], [.076, .176, .131, .015]], { sides: 24, squareness: .80 }, CARBON, .44);
  w.plate(ceramic, [[-.044, .022], [.044, .022], [.036, -.022], [-.036, -.022]], .016, 0, .054, .154, 0, 0, 0, CERAMIC, .8, .54);
  w.part('box', glow, 0, .054, .163, .036, .008, .005, 0, 0, 0, GLOW_CYAN, .64);
  for (const s of [-1, 1]) {
    w.part('pad', ceramic, s * .188, .054, .010, .030, .088, .058, 0, s * .14, -s * .06, CERAMIC, .48);
    w.part('box', glow, s * .203, .054, .012, .006, .054, .012, 0, s * .14, -s * .06, GLOW_CYAN, .58);
  }
  w.plate(ceramicAlt, [[-.056, .026], [.056, .026], [.046, -.026], [-.046, -.026]], .018, 0, .052, -.124, -.04, Math.PI, 0, CERAMIC, .6, .42);
  w.finish();
}

function shadowLoadout(builder, chest, waist, pal) {
  const b = builder(chest, 'Obsidian carbon stealth harness, asymmetrical chest rig and spine pack', .76);
  const carbon = pal.armor, carbonAlt = pal.armorAlt, trim = pal.trim, joint = pal.joint, glow = pal.glow;

  // High-standing structured cyber-techwear collar with crimson-copper inner trim
  b.form(carbon, [
    [.506, .086, .086], [.526, .092, .091], [.554, .094, .092], [.580, .090, .088], [.596, .084, .082],
  ], {
    sides: 24, squareness: .74,
    sculpt: (x, y, z, a, cos) => {
      const frontNotch = Math.max(0, cos) * clip((y - .535) / .06, 0, 1);
      return [x * (1 + .05 * clip((y - .54) / .06, 0, 1)), y - frontNotch * .034, z * 1.03 - .006, .92 + .08 * cos];
    },
  }, CARBON, .92);
  // Anodized crimson-copper collar rim piping
  b.piping(trim, [
    [-.052, .568, .072], [-.088, .584, .022], [-.082, .592, -.052], [0, .596, -.084],
    [.082, .592, -.052], [.088, .584, .022], [.052, .568, .072],
  ], .0036, METAL, .96);

  // Low-profile faceted obsidian carbon micro-armor chest plates (sleek split assassin chestplate)
  const microPlate = [[-.084, .082], [.084, .082], [.114, .028], [.098, -.088], [.046, -.112], [-.046, -.112], [-.098, -.088], [-.114, .028]];
  b.plate(carbon, microPlate, .022, 0, .354, .133, -.06, 0, 0, CARBON, 1.48, .78);
  // Subtle faceted upper chest bevel panel in lighter graphite-carbon
  b.plate(carbonAlt, [[-.074, .036], [.074, .036], [.092, -.018], [0, -.036], [-.092, -.018]], .012, 0, .404, .144, -.12, 0, 0, CARBON, 1.45, .86);

  // Asymmetrical diagonal techwear chest sling strap (left shoulder +X to right waist -X) with crimson-copper hardware!
  strap(b, [
    [.104, .540, .054], [.088, .462, .128], [.032, .384, .154], [-.036, .308, .154], [-.098, .232, .132], [-.156, .206, .040],
  ], .044, carbonAlt, trim, .90, CARBON, METAL);
  // Secondary over-shoulder stabilizer strap on right (-X)
  strap(b, [
    [-.086, .412, .134], [-.096, .492, .096], [-.108, .556, .036], [-.106, .546, -.072], [-.090, .436, -.126],
  ], .032, carbon, joint, .86, CARBON, POLYMER);
  // Back continuation of diagonal sling
  strap(b, [
    [.104, .540, .054], [.108, .548, -.058], [.076, .456, -.134], [-.012, .340, -.148], [-.110, .236, -.126], [-.156, .206, .040],
  ], .036, carbonAlt, trim, .82, CARBON, METAL);

  // Anodized crimson-copper quick-release diagonal chest buckle + crimson micro-LED telemetry slit
  b.part('pad', trim, .038, .392, .157, .054, .034, .016, -.14, .10, -.52, METAL, .92);
  b.part('box', carbon, .038, .392, .165, .024, .018, .006, -.14, .10, -.52, CARBON, .92);
  b.part('box', glow, .064, .418, .152, .020, .005, .006, -.16, .16, -.52, GLOW_CRIMSON, .98);

  // Twin angled stealth utility pouches & horizontal chest blade sheath
  b.part('pad', carbon, -.072, .254, .150, .056, .098, .030, -.04, -.16, -.18, CARBON, .66);
  b.part('box', trim, -.072, .282, .165, .042, .009, .006, -.04, -.16, -.18, METAL, .74);
  b.part('pad', carbon, .062, .258, .152, .058, .092, .028, -.04, .14, .12, CARBON, .66);
  b.part('box', trim, .062, .284, .166, .044, .009, .006, -.04, .14, .12, METAL, .74);
  // Streamlined dark side tension straps (instead of bulky JPC cummerbund)
  for (const s of [-1, 1]) {
    for (let r = 0; r < 2; r++) {
      const ry = .224 + r * .044;
      b.piping(carbonAlt, [[s * .114, ry, .112], [s * .168, ry, .036], [s * .168, ry, -.044], [s * .112, ry, -.112]], .0052, CARBON, .54);
    }
  }

  // Compact angular obsidian carbon stealth spine-pack with vertical crimson luminous pulse bar!
  const spineHex = [[-.072, .118], [.072, .118], [.098, .032], [.062, -.126], [0, -.146], [-.062, -.126], [-.098, .032]];
  b.plate(carbon, spineHex, .036, 0, .350, -.144, .05, Math.PI, 0, CARBON, .95, .78);
  b.plate(carbonAlt, [[-.054, .082], [.054, .082], [.066, -.088], [0, -.106], [-.066, -.088]], .020, 0, .354, -.166, .05, Math.PI, 0, CARBON, .6, .84);
  // Razor-sharp vertical glowing crimson spine pulse bar + copper bracket clips
  b.part('box', glow, 0, .356, -.178, .009, .162, .007, .05, 0, 0, GLOW_CRIMSON, .98);
  for (const vy of [.416, .292]) {
    b.part('box', trim, 0, vy, -.174, .068, .011, .010, .05, 0, 0, METAL, .86);
  }
  b.finish();

  // Sleek dark techwear utility belt with anodized crimson-copper hardware
  const w = builder(waist, 'Techwear carbon utility belt and copper hardware', .36);
  w.form(carbon, [[.032, .174, .130, .015], [.038, .182, .135, .015], [.068, .182, .135, .015], [.073, .176, .130, .015]], { sides: 24, squareness: .82 }, CARBON, .38);
  w.part('pad', trim, 0, .052, .154, .052, .028, .014, 0, 0, 0, METAL, .48);
  w.part('box', carbon, 0, .052, .162, .020, .014, .005, 0, 0, 0, CARBON, .44);
  // Asymmetrical flat stealth hip pouch & rear copper clasp
  w.part('pad', carbonAlt, .186, .050, .022, .022, .078, .048, .04, .20, -.04, CARBON, .38);
  w.part('box', trim, .198, .064, .022, .006, .012, .034, .04, .20, -.04, METAL, .44);
  w.part('pad', carbon, -.184, .048, -.032, .024, .076, .050, 0, -.34, .04, CARBON, .36);
  w.part('box', trim, 0, .052, -.124, .062, .018, .012, -.02, 0, 0, METAL, .36);
  w.finish();
}

export function fieldLoadout(builder, chest, waist, pal, i) {
  const arch = pal.archetype ?? 'tactical';
  if (arch === 'luminous') return luminousLoadout(builder, chest, waist, pal);
  if (arch === 'shadow') return shadowLoadout(builder, chest, waist, pal);
  return tacticalLoadout(builder, chest, waist, pal, i);
}

// ============================================================================
// 2. HEADWEAR & VISOR (HARD CONTRACT: LENS on 18 eye samples, POLYMER on (0, .140))
// ============================================================================

// Curved wrap-around visor with raised nose saddle.
// Guarantees head raycasts from (x, y, 0.25) -> (x, y, 0) hit:
//   - LENS at x in [-.052, -.038, -.023, .023, .038, .052], y in [.122, .130, .140]
//   - POLYMER at (0, .140)
function visor(b, frame, lensTint = 0x39637a, style = 'tactical') {
  const profile = style === 'luminous'
    ? [[0, 127, 132, 148], [8, 126, 130, 148], [16, 124, 115, 148],
      [29, 120, 110, 148], [47, 113, 110, 147], [60, 104, 114, 146], [70, 88, 120, 144], [75, 72, 124, 142]]
    : style === 'shadow'
      ? [[0, 125, 133, 147], [8, 124, 131, 147], [17, 122, 117, 147],
        [29, 118, 111, 147], [46, 111, 111, 146], [58, 102, 115, 145], [67, 88, 121, 143], [71, 77, 125, 141]]
      : [[0, 124, 134, 146], [9, 123, 132, 146], [17, 121, 118, 146],
        [29, 117, 111, 146], [46, 110, 111, 146], [58, 102, 115, 145], [67, 88, 122, 143], [70, 78, 126, 141]];
  const lensInset = style === 'luminous' ? 2.2 : style === 'shadow' ? 2.5 : 3;
  const lensZOut = style === 'luminous' ? 5.2 : style === 'shadow' ? 4.8 : 4.5;
  for (const side of [-1, 1]) {
    for (const lens of [false, true]) {
      const xyz = [], index = [], tone = [];
      for (const [x, z, bottom, top] of lens ? profile.slice(1, -1) : profile) {
        const start = xyz.length / 3;
        const inset = lens ? lensInset : 0;
        const zOut = lens ? lensZOut : 0;
        const xOut = lens ? Math.max(0, (x - 35) * .05) : 0;
        for (const [y, shade] of [[bottom + inset, .58], [(top + bottom) * .5, 1], [top - inset, 1.55]]) {
          xyz.push(side * (x + xOut) * .001, y * .001, (z + zOut) * .001);
          tone.push(lens ? shade : 1);
        }
        if (start) for (let j = start; j < start + 2; j++) index.push(j - 3, j, j - 2, j - 2, j, j + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
      g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1));
      g.setIndex(side < 0 ? index.reverse() : index); g.computeVertexNormals();
      b.surface(g, lens ? lensTint : frame, lens ? LENS : POLYMER, 1);
    }
    const browY = style === 'luminous' ? .1495 : .1475;
    b.piping(frame, [[0, browY, .126], [side * .029, browY, .119], [side * .053, browY - .001, .107], [side * .069, .144, .081]], .0026, POLYMER, 1);
    b.part('pad', frame, side * .073, .134, .065, .010, .012, .055, -.05, -side * .12, 0, POLYMER, 1);
  }
}

function tacticalHeadwear(builder, parent, pal, i) {
  const b = builder(parent, 'Exposed face, tactical eyewear, comms headset and headwear', 1.0);
  const atlasLayer = pal.faceAtlasSlot ?? [2, 1, 0, 0, 1, 2][i % 6];
  b.surface(skinFace(i), pal.variant % 2 ? 0xfff5e7 : 0xfff6e9, [.76, 0, -1, -1 - atlasLayer], 1.0);
  const helmetCol = pal.hat, armorDark = pal.armor, web = 0x444947, metal = pal.trim;
  visor(b, pal.visorFrame, pal.visor, 'tactical');
  b.part('pad', armorDark, .034, .071, .125, .023, .012, .013, .04, .23, .16, RUBBER, 1);

  if (pal.variant === 1) {
    // Tactical operator cap + active comms headset for variant 1 (slot 3)
    const crown = [[.151, .085, .103, .020], [.165, .091, .109, .020], [.188, .092, .109, .018], [.212, .087, .103, .015], [.232, .074, .087, .013], [.244, .046, .056, .012], [.248, .014, .020, .012]];
    b.form(helmetCol, crown, { sides: 28, squareness: .78 }, CLOTH, 1.0);
    const bill = [[-.076, -.020], [-.083, .004], [-.073, .029], [-.046, .048], [-.010, .056], [.032, .054], [.062, .041], [.081, .017], [.079, -.020], [.037, -.042], [-.034, -.041]];
    b.plate(helmetCol, bill, .0045, -.002, .180, .117, 1.44, 0, -.02, CLOTH, -1.6, 1.0);
    b.plate(pal.mark, [[-.022, .011], [.022, .011], [.022, -.011], [-.022, -.011]], .003, 0, .197, .129, -.25, 0, 0, WEBBING, 1.0, 1.0);
    // Comms headband & Peltor ear cups
    b.piping(armorDark, [[-.092, .149, .016], [-.098, .189, .016], [-.068, .248, .014], [0, .262, .012], [.068, .248, .014], [.098, .189, .016], [.092, .149, .016]], .0052, WEBBING, 1.0);
    for (const s of [-1, 1]) {
      b.part('pad', web, s * .087, .115, .017, .023, .063, .052, 0, 0, s * .06, POLYMER, 1.0);
      b.part('pad', helmetCol, s * .096, .115, .017, .010, .046, .038, 0, 0, s * .06, POLYMER, 1.0);
    }
    b.piping(armorDark, [[.090, .102, .028], [.076, .078, .084], [.036, .071, .124]], .0025, RUBBER, 1.0);
  } else {
    // Modular FAST high-cut composite ballistic helmet + NVG shroud + ARC rails + Peltor comms
    b.form(helmetCol, [
      [.149, .083, .101, .020], [.163, .088, .107, .019], [.184, .089, .107, .016],
      [.209, .082, .099, .012], [.232, .066, .081, .009], [.247, .040, .052, .008], [.253, .011, .017, .008],
    ], {
      sides: 32, squareness: .84,
      sculpt: (x, y, z, a, cos, sin) => {
        const sideMask = Math.pow(Math.abs(sin), 2.2) * Math.max(0, 1 - Math.abs(cos) * 1.35);
        const lowMask = clip((.178 - y) / .040, 0, 1);
        const rearDrop = Math.max(0, -cos) * lowMask * .028;
        const earCut = sideMask * lowMask * .025;
        const browLip = Math.max(0, cos) * lowMask * .008;
        const arch = Math.max(0, cos) * lowMask * .010;
        return [x, y + earCut - rearDrop + arch, z + browLip, (1 + .04 * cos) * (1 - .38 * lowMask)];
      },
    }, POLYMER, 1.0);
    // Forehead aluminum NVG shroud mount
    b.plate(metal, [[-.020, .025], [.020, .025], [.025, -.015], [.014, -.025], [-.014, -.025], [-.025, -.015]], .010, 0, .187, .126, -.28, 0, 0, METAL, .6, 1.0);
    b.part('box', armorDark, 0, .185, .131, .019, .021, .007, -.28, 0, 0, POLYMER, 1.0);
    for (const s of [-1, 1]) {
      b.part('pad', armorDark, s * .088, .169, .025, .011, .020, .107, -.10, s * .08, 0, POLYMER, 1.0);
      b.part('pad', web, s * .087, .115, .017, .023, .063, .052, 0, 0, s * .06, POLYMER, 1.0);
      b.part('pad', helmetCol, s * .096, .115, .017, .010, .046, .038, 0, 0, s * .06, POLYMER, 1.0);
      b.piping(metal, [[s * .096, .165, .019], [s * .102, .140, .019], [s * .096, .122, .019]], .0025, METAL, 1.0);
      b.piping(web, [[s * .081, .134, .025], [s * .078, .086, .042], [s * .058, .044, .068], [0, .021, .089]], .0024, WEBBING, .96);
    }
    b.part('round', metal, -.099, .180, .048, .016, .055, .016, Math.PI / 2 - .08, 0, 0, METAL, 1.0);
    b.piping(armorDark, [[.090, .102, .028], [.076, .078, .084], [.036, .071, .124]], .0025, RUBBER, 1.0);
    b.part('pad', web, 0, .159, -.097, .082, .050, .024, -.16, 0, 0, WEBBING, .98);
    b.part('box', pal.mark, 0, .192, -.093, .044, .017, .006, -.22, 0, 0, WEBBING, 1.0);
  }
  return b.finish();
}

function luminousHeadwear(builder, parent, pal) {
  const b = builder(parent, 'Aerodynamic pearl-white ceramic vanguard helmet and cryo-cyan HUD visor', 1.0);
  const ceramic = pal.armor, ceramicAlt = pal.armorAlt, joint = pal.joint, trim = pal.trim, glow = pal.glow;

  // Inner dark titanium-slate undershell sealing neck & interior behind visor (zero skin gaps)
  b.form(joint, [
    [.018, .062, .068, .008], [.058, .072, .084, .015], [.108, .076, .094, .017],
    [.156, .079, .095, .015], [.212, .069, .083, .010], [.242, .034, .044, .006],
  ], { sides: 22, squareness: .86 }, CARBON, .96);

  // Wrap-around cryo-cyan HUD visor (strictly satisfies 18 LENS samples & (0, .140) POLYMER bridge)
  visor(b, pal.visorFrame, pal.visor, 'luminous');

  // Sleek aerodynamic pearl-white ceramic dome (front brow starts cleanly >= y=0.151 so visor stays 100% clear)
  b.form(ceramic, [
    [.152, .088, .106, .016],
    [.168, .094, .114, .014],
    [.192, .094, .114, .008],
    [.220, .085, .106, .000],
    [.244, .064, .086, -.010],
    [.258, .036, .054, -.016],
    [.264, .010, .020, -.018],
  ], {
    sides: 28, squareness: .78,
    sculpt: (x, y, z, a, cos) => {
      const low = clip((.176 - y) / .028, 0, 1);
      // Aerodynamic rear occipital drop & angular forward brow crest (never below y=0.151 in front!)
      const rearDrop = Math.max(0, -cos) * low * .066;
      const browCrest = Math.max(0, cos) * low * .011;
      const browLift = Math.max(0, cos) * low * .006;
      return [x, y - rearDrop + browLift, z + browCrest, 1 + .05 * cos];
    },
  }, CERAMIC, 1.0);

  // Sculpted angular brow ridge accent & forehead cyan optical sensor bar (strictly above y=0.154)
  b.plate(ceramicAlt, [[-.052, .014], [.052, .014], [.066, -.010], [-.066, -.010]], .012, 0, .172, .122, -.28, 0, 0, CERAMIC, 1.3, 1.0);
  b.part('box', glow, 0, .173, .129, .040, .006, .006, -.28, 0, 0, GLOW_CYAN, 1.0);

  // Low, sleek aerodynamic occipital stabilizer ridges hugging the rear crown (swept back, NOT vertical ears!)
  for (const s of [-1, 1]) {
    b.piping(ceramic, [
      [s * .032, .240, -.020],
      [s * .038, .222, -.072],
      [s * .042, .186, -.104],
      [s * .038, .148, -.112],
    ], .0085, CERAMIC, 1.0);
    b.piping(trim, [
      [s * .032, .244, -.026],
      [s * .039, .226, -.078],
      [s * .043, .188, -.110],
    ], .0042, METAL, 1.0);
    b.part('box', glow, s * .039, .156, -.116, .005, .022, .006, -.14, s * .14, 0, GLOW_CYAN, 1.0);
  }

  // Faceted V-shaped pearl-white ceramic mandible / chin guard (strictly <= y=0.110 in front so visor is 100% clear)
  b.form(ceramic, [
    [.028, .052, .072, .026],
    [.050, .068, .088, .028],
    [.078, .078, .096, .024],
    [.104, .080, .094, .018],
  ], {
    sides: 18, squareness: .64,
    sculpt: (x, y, z, a, cos) => {
      const chinV = Math.pow(Math.max(0, cos), 2.0) * clip((.095 - y) / .065, 0, 1);
      const jawTaper = 1 - .14 * clip((.068 - y) / .042, 0, 1) * Math.max(0, cos);
      return [x * jawTaper, y - chinV * .009, z + chinV * .022, 1 + .05 * cos];
    },
  }, CERAMIC, 1.0);
  // Crisp faceted pearl-white V-prow mandible armor plate (solid white center — NO dark mouth hole!)
  b.plate(ceramic, [
    [-.038, .034], [.038, .034], [.044, .004], [.022, -.032], [0, -.038], [-.022, -.032], [-.044, .004],
  ], .014, 0, .068, .120, .18, 0, 0, CERAMIC, 2.2, 1.0);
  b.plate(ceramicAlt, [
    [-.016, .024], [.016, .024], [.012, -.022], [0, -.028], [-.012, -.022],
  ], .006, 0, .068, .128, .18, 0, 0, CERAMIC, 1.2, 1.0);
  // Slim glowing ice-cyan chin-edge telemetry accent bar along the lower V-mandible
  b.part('box', glow, 0, .042, .124, .028, .0045, .006, .30, 0, 0, GLOW_CYAN, 1.0);

  // Twin angled dark cheek breather vents (one on each cheek side) + aerodynamic ear pods + cyan temple strips
  for (const s of [-1, 1]) {
    // Angled side cheek breather housing & twin slim louvers
    b.part('pad', joint, s * .050, .072, .098, .024, .022, .010, .10, s * .56, -s * .22, METAL, 1.0);
    b.part('box', trim, s * .052, .076, .102, .018, .004, .005, .10, s * .56, -s * .22, METAL, 1.0);
    b.part('box', trim, s * .051, .068, .102, .016, .004, .005, .10, s * .56, -s * .22, METAL, 1.0);
    // Side aerodynamic ceramic ear pods + brushed chrome gimbal rings
    b.part('pad', ceramic, s * .091, .126, .012, .022, .064, .058, -.08, 0, s * .08, CERAMIC, 1.0);
    b.part('round', trim, s * .100, .126, .012, .030, .010, .030, 0, 0, Math.PI / 2, METAL, 1.0);
    // Glowing ice-cyan temple strip (safely outside |x| > 0.080) & crisp jawline accent
    b.part('box', glow, s * .090, .148, .048, .006, .007, .052, -.12, s * .24, 0, GLOW_CYAN, 1.0);
    b.piping(glow, [[s * .082, .098, .046], [s * .066, .078, .084]], .0026, GLOW_CYAN, 1.0);
  }
  return b.finish();
}

function shadowHeadwear(builder, parent, pal, i) {
  const b = builder(parent, 'Angular stealth cowl, obsidian carbon respirator mask and smoked crimson visor', 1.0);
  const carbon = pal.armor, carbonAlt = pal.armorAlt, trim = pal.trim, glow = pal.glow;
  const atlasLayer = pal.faceAtlasSlot ?? 0;

  // Exposed subtle upper cheekbones/temples underneath mask & visor
  b.surface(skinFace(i), 0xf4e4d6, [.76, 0, -1, -1 - atlasLayer], 1.0);

  // Angular dark smoked stealth visor (strictly satisfies 18 LENS samples & (0, .140) POLYMER bridge)
  visor(b, pal.visorFrame, pal.visor, 'shadow');

  // Sleek cyber-techwear angular tactical hood/cowl:
  // Tighter temple profile, sharp forward-peaked brow ridge (>= y=0.154 across front), draped rear hood fold & central crown seam!
  b.form(carbon, [
    [.018, .080, .086, -.018],
    [.064, .088, .096, -.014],
    [.116, .092, .104, -.010],
    [.162, .094, .112, -.002],
    [.202, .090, .112, .000],
    [.236, .074, .096, -.008],
    [.256, .044, .064, -.018],
    [.266, .012, .022, -.024],
  ], {
    sides: 28, squareness: .66,
    sculpt: (x, y, z, a, cos, sin) => {
      // Open angular front aperture cleanly above y=0.154 while keeping tapered draped side walls into collar
      const frontMask = Math.max(0, cos - .16);
      const aperture = frontMask * clip((.158 - y) / .042, 0, 1);
      // Sharp triangular forward-draped techwear brow peak at centerline (x = 0)
      const centerPeak = Math.pow(Math.max(0, cos), 3.2) * clip((y - .156) / .055, 0, 1) * (1 - clip((y - .225) / .040, 0, 1));
      // Subtle folded hood drape & central vertical spine crease on rear crown (breaks helmet roundness!)
      const rearFold = Math.max(0, -cos) * Math.exp(-Math.pow((y - .085) / .038, 2)) * .018;
      const spineRidge = Math.pow(Math.abs(cos), 6) * clip((y - .160) / .08, 0, 1) * .009;
      // Taper lower sides smoothly into the collar so there's zero "bob-cut" flare
      const neckTaper = 1 - .14 * Math.abs(sin) * clip((.110 - y) / .075, 0, 1);
      return [
        x * neckTaper,
        y + aperture * .066 + spineRidge * .55,
        z + centerPeak * .026 - aperture * .058 - rearFold + (cos < 0 ? -spineRidge : 0),
        .90 + .10 * cos + .06 * centerPeak,
      ];
    },
  }, CARBON, 1.0);

  // Subtle folded hood collar drape crease on the back of the neck
  b.piping(carbonAlt, [
    [-.074, .064, -.042], [-.056, .052, -.092], [0, .046, -.108], [.056, .052, -.092], [.074, .064, -.042],
  ], .012, CARBON, 1.0);

  // Sharp angular anodized crimson-copper rim piping framing the peaked hood opening (strictly >= y=0.155 across front)
  b.piping(trim, [
    [-.084, .058, .036], [-.092, .122, .058], [-.078, .170, .092], [-.036, .184, .118], [0, .192, .132],
    [.036, .184, .118], [.078, .170, .092], [.092, .122, .058], [.084, .058, .036],
  ], .0030, METAL, 1.0);

  // Sleek V-tapered faceted obsidian carbon half-face mandible mask (strictly <= y=0.111 in front, hugs jaw tightly!)
  b.form(carbonAlt, [
    [.026, .044, .064, .024],
    [.048, .058, .078, .028],
    [.076, .066, .086, .026],
    [.104, .060, .080, .022],
  ], {
    sides: 12, squareness: .56,
    sculpt: (x, y, z, a, cos) => {
      const prow = Math.pow(Math.max(0, cos), 2.4) * clip((y - .026) / .06, 0, 1) * .024;
      const chinV = 1 - .20 * clip((.066 - y) / .042, 0, 1) * Math.max(0, cos);
      return [x * chinV, y - Math.max(0, cos) * clip((.052 - y) / .028, 0, 1) * .006, z + prow, .92 + .10 * cos];
    },
  }, CARBON, 1.0);
  // Crisp faceted angular front nose/mandible V-shield (strictly <= y=0.110)
  b.plate(carbon, [
    [-.030, .034], [0, .042], [.030, .034], [.034, -.004], [.016, -.034], [0, -.040], [-.016, -.034], [-.034, -.004],
  ], .012, 0, .068, .116, .20, 0, 0, CARBON, 2.4, 1.0);
  // Crisp diagonal anodized crimson-copper cheek filter louver vents (instead of puffy round cylinders!)
  for (const s of [-1, 1]) {
    b.part('box', trim, s * .044, .076, .096, .024, .0055, .007, .14, s * .62, -s * .30, METAL, 1.0);
    b.part('box', trim, s * .042, .066, .098, .020, .0055, .007, .14, s * .62, -s * .30, METAL, 1.0);
    b.part('box', trim, s * .038, .056, .100, .016, .0050, .007, .14, s * .62, -s * .30, METAL, 1.0);
  }
  // Razor-thin glowing crimson chin vent micro-slit
  b.part('box', glow, 0, .046, .122, .018, .004, .005, .24, 0, 0, GLOW_CRIMSON, 1.0);

  // Glowing crimson micro-LED temple optic mounted on right temple (strictly outside |x| > 0.072)
  b.part('pad', carbonAlt, -.080, .136, .048, .015, .022, .046, -.06, -.12, 0, CARBON, 1.0);
  b.part('box', trim, -.087, .136, .056, .006, .015, .024, -.06, -.12, 0, METAL, 1.0);
  b.part('box', glow, -.082, .136, .072, .009, .009, .005, -.06, -.12, 0, GLOW_CRIMSON, 1.0);

  return b.finish();
}

export function headwear(builder, parent, pal, i) {
  const arch = pal.archetype ?? 'tactical';
  if (arch === 'luminous') return luminousHeadwear(builder, parent, pal);
  if (arch === 'shadow') return shadowHeadwear(builder, parent, pal, i);
  return tacticalHeadwear(builder, parent, pal, i);
}

// ============================================================================
// 3. UPPER ARM (SLEEVE POCKET / EXO-PAULDRON / CARBON SHOULDER ARMOR)
// ============================================================================

export function sleevePocket(builder, upper, s, pal) {
  const arch = pal.archetype ?? 'tactical';
  const w = builder(upper, 'Pleated sleeve pocket and stitched watch tab', .80);
  if (arch === 'luminous') {
    // Sculpted pearl-white ceramic shoulder pauldron with silver hinge flange & ice-cyan accent tick
    w.plate(pal.armor, [
      [-.058, .062], [.058, .062], [.072, .014], [.052, -.064], [0, -.076], [-.052, -.064], [-.072, .014],
    ], .024, s * .072, -.072, .002, .04, s * Math.PI / 2, s * .14, CERAMIC, 2.2, .88);
    w.plate(pal.armorAlt, [[-.042, .022], [.042, .022], [.048, -.026], [-.048, -.026]], .012, s * .083, -.042, .002, .04, s * Math.PI / 2, s * .20, CERAMIC, 1.6, .92);
    w.part('box', pal.trim, s * .074, -.124, .002, .016, .018, .064, .04, 0, s * .08, METAL, .84);
    w.part('box', pal.glow, s * .088, -.084, .002, .006, .042, .010, .04, 0, s * .14, GLOW_CYAN, .96);
  } else if (arch === 'shadow') {
    // Asymmetrical faceted obsidian carbon shoulder plate (bolder layered guard on lead arm +X)
    const lead = s > 0;
    const h = lead ? .066 : .048;
    w.plate(pal.armor, [
      [-.050, h], [.050, h], [.062, .006], [.040, -h * .92], [-.040, -h * .92], [-.062, .006],
    ], .018, s * .073, -.086, .002, .04, s * Math.PI / 2, s * .12, CARBON, 2.0, .86);
    // Anodized crimson-copper diagonal retention straps & micro-LED
    w.part('box', pal.trim, s * .082, -.062, .002, .009, .013, .072, .22, 0, s * .10, METAL, .88);
    if (lead) {
      w.part('box', pal.trim, s * .080, -.112, .002, .009, .011, .064, -.18, 0, s * .08, METAL, .86);
      w.part('box', pal.glow, s * .085, -.088, .018, .005, .022, .007, .04, 0, s * .10, GLOW_CRIMSON, .96);
    }
  } else {
    // Tactical pleated sleeve pocket & morale patch
    w.part('pad', mix(pal.shirt, 0x303539, .40), s * .071, -.108, .002, .022, .103, .075, .04, 0, s * .06, CLOTH, .80);
    w.part('box', pal.canvas, s * .080, -.081, .002, .012, .029, .065, .04, 0, s * .06, WEBBING, .84);
    w.plate(pal.mark, [[-.021, .007], [.021, .007], [.021, -.007], [-.021, -.007]], .003, s * .0885, -.081, .002, 0, s * Math.PI / 2, 0, WEBBING, .5, .88);
  }
  w.finish();
}

// ============================================================================
// 4. WRIST CUFF / GAUNTLET / BRACER & REMOTE FREE GLOVE
//    HARD CONTRACT:
//    - Cuff group name MUST be 'Cuff turnback' and stay >= -l2 - 0.006
//    - Free glove group name MUST be 'Relaxed free glove' and overlap cuff,
//      with sleeve.min.y - hand.min.y > 0.09
// ============================================================================

export function wristCuff(builder, lower, s, l2, pal) {
  const arch = pal.archetype ?? 'tactical';
  const cuff = builder(lower, 'Cuff turnback', .56);
  if (arch === 'luminous') {
    // Sleek athletic tapered pearl-white ceramic forearm exo-bracer + metallic wrist bellows + holo display
    cuff.form(pal.joint, [
      [-l2 - .003, .042, .040], [-l2 + .008, .046, .044], [-l2 + .020, .047, .045],
    ], { sides: 16, squareness: .84 }, METAL, .58);
    cuff.form(pal.armor, [
      [-l2 + .016, .048, .046], [-l2 + .052, .052, .050], [-l2 + .092, .055, .053], [-l2 + .106, .050, .049],
    ], { sides: 18, squareness: .74 }, CERAMIC, .66);
    cuff.part('box', pal.trim, 0, -l2 + .018, .048, .042, .010, .007, 0, 0, 0, METAL, .68);
    cuff.part('box', pal.glow, 0, -l2 + .060, .054, .010, .044, .005, 0, 0, 0, GLOW_CYAN, .76);
    if (s > 0) {
      // Sleek glowing ice-cyan holographic wrist display on left support forearm
      cuff.part('pad', pal.trim, .014, -l2 + .054, .055, .030, .040, .009, 0, .28, 0, METAL, .74);
      cuff.part('box', pal.glow, .020, -l2 + .054, .068, .046, .032, .004, -.06, .34, 0, GLOW_CYAN, .88);
    }
  } else if (arch === 'shadow') {
    // Slim contoured obsidian carbon bracer cuff + crisp anodized crimson-copper edge trim
    cuff.form(pal.armor, [
      [-l2 - .003, .043, .042], [-l2 + .008, .048, .047], [-l2 + .046, .052, .050], [-l2 + .082, .054, .052], [-l2 + .092, .050, .048],
    ], { sides: 18, squareness: .78 }, CARBON, .60);
    cuff.part('pad', pal.trim, s * .005, -l2 + .040, .053, .028, .040, .008, 0, s * .14, 0, METAL, .68);
    cuff.part('box', pal.trim, 0, -l2 + .012, .049, .046, .007, .006, 0, 0, .12 * s, METAL, .68);
    if (s > 0) {
      cuff.part('box', pal.glow, .005, -l2 + .040, .058, .019, .0045, .004, 0, .14, 0, GLOW_CRIMSON, .82);
    }
  } else {
    // Tactical ribbed cuff & GPS watch on support wrist (+X)
    cuff.form(pal.shirt, [
      [-l2 - .004, .045, .044], [-l2 + .004, .053, .052], [-l2 + .028, .057, .058], [-l2 + .044, .057, .058],
    ], { sides: 18, sculpt: (x, y, z, a, f) => [x, y + .003 * Math.sin(a), z, 1 + .07 * f] }, WEBBING, .56);
    if (s > 0) {
      cuff.part('pad', pal.trim, .010, -l2 + .018, .057, .025, .027, .011, 0, .30, 0, METAL, .66);
      cuff.part('box', 0x456b78, .011, -l2 + .018, .0635, .017, .019, .003, 0, .30, 0, LENS, .70);
    }
  }
  cuff.finish();
}

// The two-handed prop carries both gloves in its batch. When it is hidden
// the free hand has to follow the wrist independently of the other arm.
export function freeGlove(builder, forearm, length, pal = null) {
  const arch = pal?.archetype ?? 'tactical';
  const b = builder(forearm, 'Relaxed free glove', .58);
  const hide = pal?.glovePalm ?? 0x504939;
  const back = pal?.gloveBack ?? 0x323539;
  const tip = pal?.gloveTip ?? hide;

  if (arch === 'luminous') {
    b.form(hide, [[-.072, .022, .033], [-.041, .025, .043], [-.016, .023, .036], [.012, .027, .029]], { sides: 10, squareness: .74 }, CARBON);
    b.part('pad', back, .023, -.044, 0, .015, .040, .070, .09, 0, 0, CERAMIC, .66);
    b.part('box', pal.glow, .031, -.044, 0, .004, .016, .036, .09, 0, 0, GLOW_CYAN, .74);
    for (let j = 0; j < 4; j++) {
      const z = .030 - .020 * j, tipY = .096 - .005 * Math.abs(j - 1) - .005 * (j === 3);
      b.piping(tip, [[.012, -.061, z], [.007, -tipY, z], [-.022, -tipY - .010, z - .002], [-.035, -tipY + .008, z - .004]], .0092 - .0004 * j, CERAMIC);
    }
    b.piping(hide, [[-.008, -.029, .024], [-.030, -.053, .039], [-.043, -.082, .018]], .012, CARBON);
  } else if (arch === 'shadow') {
    // Fingerless dark carbon glove with crimson-copper knuckle bar & exposed warm skin fingertips!
    b.form(hide, [[-.072, .022, .033], [-.041, .025, .043], [-.016, .023, .036], [.012, .027, .029]], { sides: 10, squareness: .74 }, CARBON);
    b.part('pad', back, .022, -.046, 0, .013, .032, .066, .09, 0, 0, CARBON, .62);
    b.part('box', pal.trim, .029, -.054, 0, .005, .011, .064, .09, 0, 0, METAL, .68);
    for (let j = 0; j < 4; j++) {
      const z = .030 - .020 * j, tipY = .096 - .005 * Math.abs(j - 1) - .005 * (j === 3);
      // Proximal carbon finger sleeve + distal bare warm skin fingertip
      b.piping(hide, [[.012, -.061, z], [.009, -.079, z]], .0094 - .0004 * j, CARBON);
      b.piping(tip, [[.009, -.077, z], [.007, -tipY, z], [-.022, -tipY - .010, z - .002], [-.035, -tipY + .008, z - .004]], .0088 - .0004 * j, SKIN);
    }
    b.piping(hide, [[-.008, -.029, .024], [-.022, -.044, .034]], .012, CARBON);
    b.piping(tip, [[-.022, -.044, .034], [-.030, -.053, .039], [-.043, -.082, .018]], .011, SKIN);
  } else {
    // Tactical matte leather + brushed titanium/polymer knuckle guard
    b.form(hide, [[-.072, .022, .033], [-.041, .025, .043], [-.016, .023, .036], [.012, .027, .029]], { sides: 10, squareness: .74 }, LEATHER);
    b.part('pad', back, .022, -.048, 0, .013, .031, .067, .09, 0, 0, POLYMER);
    for (let j = 0; j < 4; j++) {
      const z = .030 - .020 * j, tipY = .096 - .005 * Math.abs(j - 1) - .005 * (j === 3);
      b.piping(hide, [[.012, -.061, z], [.007, -tipY, z], [-.022, -tipY - .010, z - .002], [-.035, -tipY + .008, z - .004]], .0092 - .0004 * j, LEATHER);
    }
    b.piping(hide, [[-.008, -.029, .024], [-.030, -.053, .039], [-.043, -.082, .018]], .012, LEATHER);
  }
  const glove = b.finish();
  glove.position.y = -length;
  glove.visible = false;
  return glove;
}

// ============================================================================
// 5. KNEE PROTECTION (TACTICAL PAD / LUMINOUS GREAVE / SHADOW CARBON GUARD)
// ============================================================================

export function kneePad(builder, kneeFlex, s, pal) {
  const arch = pal.archetype ?? 'tactical';
  const kp = builder(kneeFlex, 'Ergonomic hard-shell tactical knee pad', .26);
  if (arch === 'luminous') {
    // Angular pearl-white ceramic knee greave with brushed chrome hinge pins & ice-cyan side ticks
    kp.plate(pal.armor, [
      [-.038, .054], [.038, .054], [.048, .012], [.034, -.060], [0, -.072], [-.034, -.060], [-.048, .012],
    ], .016, 0, -.004, .080, .05, 0, 0, CERAMIC, 2.4, .34);
    kp.plate(pal.joint, [[-.022, .028], [.022, .028], [.024, -.024], [0, -.034], [-.024, -.024]], .008, 0, .002, .088, .05, 0, 0, METAL, 2.2, .36);
    for (const hs of [-1, 1]) {
      kp.part('round', pal.trim, hs * .048, .004, .056, .016, .010, .016, 0, 0, Math.PI / 2, METAL, .36);
      kp.part('box', pal.glow, hs * .040, -.016, .074, .006, .024, .006, .05, hs * .42, 0, GLOW_CYAN, .44);
    }
  } else if (arch === 'shadow') {
    // Low-profile angular faceted obsidian carbon knee guard with crimson-copper rivets & crimson side tick
    kp.plate(pal.armor, [
      [-.030, .044], [.030, .044], [.042, .004], [.026, -.044], [0, -.052], [-.026, -.044], [-.042, .004],
    ], .012, 0, .002, .078, .05, 0, 0, CARBON, 2.5, .30);
    kp.part('box', pal.trim, 0, .026, .084, .044, .008, .005, .05, 0, 0, METAL, .36);
    for (const hs of [-1, 1]) {
      kp.part('round', pal.trim, hs * .034, -.004, .076, .009, .006, .009, Math.PI / 2, 0, 0, METAL, .36);
    }
    kp.part('box', pal.glow, s * .036, .008, .076, .005, .018, .005, .05, s * .38, 0, GLOW_CRIMSON, .44);
  } else {
    kp.plate(pal.armor, [[-.035, .043], [.035, .043], [.043, .006], [.033, -.041], [0, -.049], [-.033, -.041], [-.043, .006]], .014, 0, .002, .078, .05, 0, 0, POLYMER, 2.5, .26);
    kp.plate(pal.hat, [[-.021, .023], [.021, .023], [.023, -.019], [0, -.027], [-.023, -.019]], .006, 0, .004, .086, .05, 0, 0, POLYMER, 2.4, .30);
  }
  kp.finish();
}

// ============================================================================
// 6. THIGH RIGS & BOOTS
//    HARD CONTRACT:
//    - Boot group name MUST be 'Leather field boot with stitched quarters and a lug sole'
//    - Row 0 of the sole MUST remain unmodified at:
//        [BOOT_SOLE_Y, .046, BOOT_SOLE_HALF_LENGTH, BOOT_SOLE_CENTER] with sides: 24!
// ============================================================================

export const BOOT_SOLE_Y = -.076, BOOT_SOLE_CENTER = .040, BOOT_SOLE_HALF_LENGTH = .113;

export function bootsAndPockets(builder, thigh, foot, s, pal) {
  const arch = pal.archetype ?? 'tactical';
  const t = builder(thigh, 'Pleated thigh patch pocket', .26);
  if (arch === 'luminous') {
    // Sculpted pearl-white ceramic thigh exo-struts & cryo-capacitor pod
    t.plate(pal.armor, [
      [-.032, .078], [.032, .078], [.040, .006], [.026, -.080], [-.026, -.080], [-.040, .006],
    ], .020, s * .092, -.172, .006, .04, s * Math.PI / 2, -s * .05, CERAMIC, 1.4, .32);
    t.part('box', pal.trim, s * .096, -.128, .008, .014, .022, .054, .04, 0, -s * .05, METAL, .36);
    t.part('box', pal.glow, s * .104, -.174, .008, .006, .058, .010, .04, 0, -s * .05, GLOW_CYAN, .44);
  } else if (arch === 'shadow') {
    // Stealth drop-leg carbon blade sheath (-X) + techwear thigh harness & slim pouch (+X)
    t.form(pal.armorAlt, [[-.218, .089, .086], [-.204, .091, .088], [-.192, .090, .087]], { sides: 18, squareness: .82 }, CARBON, .26);
    if (s < 0) {
      // Carbon stealth tanto sheath with anodized crimson-copper hilt guard
      t.part('pad', pal.armor, -.092, -.186, .006, .022, .148, .044, .06, 0, .06, CARBON, .30);
      t.part('box', pal.trim, -.096, -.116, .010, .026, .016, .052, .06, 0, .06, METAL, .38);
      t.part('pad', pal.armorAlt, -.094, -.084, .012, .018, .056, .028, .06, 0, .06, RUBBER, .34);
    } else {
      t.part('pad', pal.armor, .092, -.178, .004, .020, .112, .066, .04, 0, -.04, CARBON, .28);
      t.part('box', pal.trim, .103, -.154, .008, .006, .014, .044, .04, 0, -.04, METAL, .36);
    }
  } else {
    if (s < 0) {
      // Right thigh (-X): low-profile molded drop-leg tactical holster
      t.part('pad', pal.armor, -.090, -.178, .008, .031, .124, .066, .06, 0, .04, POLYMER, .28);
      t.part('pad', pal.trim, -.106, -.140, .014, .012, .040, .040, .06, 0, .04, METAL, .32);
    } else {
      // Left thigh (+X): flat pleated Crye tactical cargo pocket
      t.part('pad', mix(pal.trouser, pal.canvas, .26), .090, -.178, .004, .023, .122, .085, .04, 0, -.04, CLOTH, .26);
      t.part('box', pal.mark, .103, -.150, .010, .006, .015, .046, .04, 0, -.04, WEBBING, .30);
    }
  }
  t.finish();

  const f = builder(foot, 'Leather field boot with stitched quarters and a lug sole', .14);
  // Row 0 of sole MUST remain identical across all archetypes for exact heel/toe ground contact (< 1e-6).
  f.form(pal.bootSole, [
    [BOOT_SOLE_Y, .046, BOOT_SOLE_HALF_LENGTH, BOOT_SOLE_CENTER],
    [-.069, .052, .122, .040], [-.056, .053, .125, .040], [-.049, .052, .122, .039],
  ], { sides: 24, squareness: .72 }, RUBBER, .10);

  if (arch === 'luminous') {
    // Futuristic pearl-white & graphite armored exo-boots with glowing cyan heel stabilizer accent
    f.form(pal.bootUpper, [
      [-.053, .046, .114, .039], [-.040, .052, .118, .039], [-.016, .052, .110, .033],
      [.008, .051, .094, .022], [.038, .056, .078, .010], [.072, .062, .074, .005],
    ], { sides: 20, squareness: .74 }, CARBON, .18);
    // Pearl-white ceramic toe armor cap & upper shin greave cuff
    f.part('pad', pal.armor, 0, -.026, .112, .078, .044, .086, .16, 0, 0, CERAMIC, .22);
    f.plate(pal.armor, [[-.040, .036], [.040, .036], [.046, -.032], [-.046, -.032]], .014, 0, .042, .078, -.16, 0, 0, CERAMIC, 2.6, .24);
    // Brushed chrome ankle gimbal bolts + glowing ice-cyan heel stabilizer bar!
    for (const hs of [-1, 1]) {
      f.part('round', pal.trim, hs * .056, .012, .014, .020, .010, .020, 0, 0, Math.PI / 2, METAL, .24);
    }
    f.part('pad', pal.armorAlt, 0, -.024, -.068, .072, .052, .026, -.12, 0, 0, CERAMIC, .22);
    f.part('box', pal.glow, 0, -.032, -.081, .050, .010, .007, -.12, 0, 0, GLOW_CYAN, .34);
  } else if (arch === 'shadow') {
    // Sleek matte obsidian high-top techwear boots with anodized crimson-copper welt & heel accent
    f.form(pal.bootUpper, [
      [-.053, .046, .114, .039], [-.040, .051, .118, .039], [-.016, .051, .110, .033],
      [.006, .050, .095, .023], [.032, .055, .079, .011], [.066, .061, .073, .005],
    ], { sides: 20, squareness: .76 }, CARBON, .16);
    // Crimson-copper angled ankle collar strap & heel stabilizer clip
    f.part('box', pal.trim, 0, .046, .076, .072, .013, .012, -.10, 0, 0, METAL, .22);
    f.part('box', pal.trim, 0, -.038, -.074, .066, .016, .014, -.08, 0, 0, METAL, .22);
    for (let k = 0; k < 3; k++) {
      const y = .030 - k * .018, z = .088 + k * .014;
      f.part('box', pal.armorAlt, 0, y, z, .054, .008, .008, .28, 0, 0, RUBBER, .18);
    }
  } else {
    // Classic heavy leather lug boots with stitched quarters and crossed laces
    f.form(pal.bootUpper, [
      [-.053, .046, .114, .039], [-.040, .052, .119, .039], [-.016, .053, .112, .034],
      [.004, .052, .097, .024], [.028, .056, .081, .012], [.052, .061, .074, .006], [.068, .064, .074, .005],
    ], { sides: 22, squareness: .78, folds: [[.016, .3, .005, .012, 1.1, .010]] }, LEATHER, .16);
    for (let k = 0; k < 4; k++) {
      const y = .062 - k * .016, z = .078 + k * .013;
      f.piping(0x888475, [[-.024, y + .001, z + .002], [.019, y - .009, z + .012]], .0022, WEBBING, .18);
      f.piping(0x747267, [[.024, y, z + .006], [-.019, y - .009, z + .016]], .0022, WEBBING, .18);
    }
  }
  f.finish();
}
