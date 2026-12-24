import * as THREE from 'three';
import {
  createBotGeometry, LEATHER, RUBBER, WEBBING, METAL, POLYMER, LENS, SKIN,
  CERAMIC, CARBON, GLOW_CYAN, GLOW_CRIMSON,
} from './bot-geometry.js';
import { ARCHETYPE_IDS, archetypeForIndex, normalizeArchetype, getArchetypePalette } from './characters/archetypes.js';
import { ANCHOR, cutUniform, headBase, point, pivot } from './characters/tailoring.js';
import {
  bootsAndPockets, fieldLoadout, freeGlove, headwear, kneePad, sleevePocket, wristCuff,
  BOOT_SOLE_Y, BOOT_SOLE_CENTER, BOOT_SOLE_HALF_LENGTH,
} from './characters/field-kit.js';
import { createFootwork } from './characters/footwork.js';

export { ARCHETYPE_IDS, archetypeForIndex };

const DOWN = new THREE.Vector3(0, -1, 0), RX = new THREE.Vector3(1, 0, 0), clamp = THREE.MathUtils.clamp;
const _legY = new THREE.Vector3(), _legZ = new THREE.Vector3(), _legX = new THREE.Vector3(), _legBasis = new THREE.Matrix4();
const rest = (key, s) => { const [x, y, z] = pivot[key]; return point(s * x, y, z); };
const between = (a, b) => new THREE.Quaternion().setFromUnitVectors(DOWN, new THREE.Vector3().subVectors(b, a).normalize());
const anchor = ANCHOR;
const soleOffset = new THREE.Vector3(0, BOOT_SOLE_Y, BOOT_SOLE_CENTER);
const worldArray = g => g.getWorldPosition(new THREE.Vector3()).toArray();
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Orient a leg bone (-Y along boneDir) so its +Z front stays strictly coplanar with the knee bend pole.
function orientLegBone(outQuat, boneDir, forwardHint) {
  _legY.copy(boneDir).negate();
  _legZ.copy(forwardHint).addScaledVector(_legY, -forwardHint.dot(_legY));
  if (_legZ.lengthSq() < 1e-8) return outQuat.setFromUnitVectors(DOWN, boneDir);
  _legZ.normalize();
  _legX.crossVectors(_legY, _legZ).normalize();
  _legBasis.makeBasis(_legX, _legY, _legZ);
  return outQuat.setFromRotationMatrix(_legBasis);
}

function node(parent, name, bone = false) { const g = bone ? new THREE.Bone() : new THREE.Group(); g.name = name; parent.add(g); return g; }

function carbineGloves(b, pal) {
  const q = b.part, arch = pal.archetype ?? 'tactical';
  const palm = pal.glovePalm, back = pal.gloveBack, tip = pal.gloveTip;

  if (arch === 'luminous') {
    // Firing hand (-X): dark mechanical palm + pearl-white ceramic dorsal carapace + cyan tick
    q('soft', palm, -.023, -.065, -.063, .054, .079, .063, .28, 0, -.10, CARBON, .60);
    q('pad', back, -.039, -.058, -.056, .020, .052, .048, .28, 0, -.10, CERAMIC, .68);
    q('box', pal.glow, -.049, -.058, -.056, .004, .024, .012, .28, 0, -.10, GLOW_CYAN, .76);
    for (let k = 0; k < 4; k++) {
      const y = -.044 - k * .0135;
      b.piping(tip, [[-.035, y, -.069], [-.031, y + .001, -.038], [-.006, y, -.025], [.013, y, -.033]], .0082 - k * .0003, CERAMIC, .64);
    }
    b.piping(palm, [[-.033, -.046, -.082], [-.025, -.025, -.061], [-.004, -.027, -.044], [.011, -.033, -.058]], .0095, CARBON, .60);

    // Support hand (+X): dark mechanical palm + pearl-white ceramic dorsal carapace + cyan tick
    q('soft', palm, .027, -.035, .114, .054, .068, .084, -.38, 0, .14, CARBON, .62);
    q('pad', back, .041, -.039, .114, .018, .042, .054, -.38, 0, .14, CERAMIC, .70);
    q('box', pal.glow, .050, -.039, .114, .004, .012, .026, -.38, 0, .14, GLOW_CYAN, .78);
    for (let k = 0; k < 4; k++) {
      const z = .088 + k * .0165;
      b.piping(tip, [[.036, -.048, z], [.012, -.054, z + .005], [-.017, -.042, z + .006], [-.027, -.019, z + .002]], .0086 - k * .0004, CERAMIC, .66);
    }
    b.piping(tip, [[.035, -.033, .092], [.036, -.010, .094], [.027, .004, .114], [.021, .006, .130]], .0095, CERAMIC, .66);
  } else if (arch === 'shadow') {
    // Fingerless obsidian carbon gloves with anodized crimson-copper knuckle bar & exposed warm skin fingertips!
    q('soft', palm, -.023, -.065, -.063, .054, .079, .063, .28, 0, -.10, CARBON, .58);
    q('pad', back, -.038, -.060, -.056, .019, .046, .044, .28, 0, -.10, CARBON, .62);
    q('box', pal.trim, -.048, -.056, -.050, .006, .044, .012, .28, 0, -.10, METAL, .68);
    for (let k = 0; k < 4; k++) {
      const y = -.044 - k * .0135;
      b.piping(palm, [[-.035, y, -.069], [-.031, y + .001, -.042]], .0084 - k * .0003, CARBON, .58);
      b.piping(tip, [[-.031, y + .001, -.042], [-.006, y, -.025], [.013, y, -.033]], .0078 - k * .0003, SKIN, .62);
    }
    b.piping(palm, [[-.033, -.046, -.082], [-.025, -.025, -.061]], .0095, CARBON, .58);
    b.piping(tip, [[-.025, -.025, -.061], [-.004, -.027, -.044], [.011, -.033, -.058]], .0090, SKIN, .62);

    q('soft', palm, .027, -.035, .114, .054, .068, .084, -.38, 0, .14, CARBON, .60);
    q('pad', back, .040, -.040, .114, .017, .038, .050, -.38, 0, .14, CARBON, .64);
    q('box', pal.trim, .049, -.038, .114, .006, .011, .046, -.38, 0, .14, METAL, .70);
    for (let k = 0; k < 4; k++) {
      const z = .088 + k * .0165;
      b.piping(palm, [[.036, -.048, z], [.016, -.053, z + .004]], .0088 - k * .0004, CARBON, .60);
      b.piping(tip, [[.016, -.053, z + .004], [-.017, -.042, z + .006], [-.027, -.019, z + .002]], .0082 - k * .0004, SKIN, .64);
    }
    b.piping(palm, [[.035, -.033, .092], [.036, -.014, .094]], .0095, CARBON, .60);
    b.piping(tip, [[.036, -.014, .094], [.027, .004, .114], [.021, .006, .130]], .0088, SKIN, .64);
  } else {
    // Tactical matte leather + brushed titanium/polymer knuckle guard
    q('soft', palm, -.023, -.065, -.063, .054, .079, .063, .28, 0, -.10, LEATHER, .58);
    q('pad', back, -.038, -.060, -.056, .019, .046, .044, .28, 0, -.10, POLYMER, .60);
    for (let k = 0; k < 4; k++) {
      const y = -.044 - k * .0135;
      b.piping(palm, [[-.035, y, -.069], [-.031, y + .001, -.038], [-.006, y, -.025], [.013, y, -.033]], .0082 - k * .0003, LEATHER, .58);
    }
    b.piping(palm, [[-.033, -.046, -.082], [-.025, -.025, -.061], [-.004, -.027, -.044], [.011, -.033, -.058]], .0095, LEATHER, .58);

    q('soft', palm, .027, -.035, .114, .054, .068, .084, -.38, 0, .14, LEATHER, .60);
    q('pad', back, .040, -.040, .114, .017, .038, .050, -.38, 0, .14, POLYMER, .62);
    for (let k = 0; k < 4; k++) {
      const z = .088 + k * .0165;
      b.piping(palm, [[.036, -.048, z], [.012, -.054, z + .005], [-.017, -.042, z + .006], [-.027, -.019, z + .002]], .0086 - k * .0004, LEATHER, .60);
    }
    b.piping(palm, [[.035, -.033, .092], [.036, -.010, .094], [.027, .004, .114], [.021, .006, .130]], .0095, LEATHER, .60);
  }
}

function carbine(builder, chest, pal) {
  const b = builder(chest, 'Original field carbine and articulated grip contacts', .62), q = b.part;
  const arch = pal.archetype ?? 'tactical';

  if (arch === 'luminous') {
    // Futuristic pearl-white ceramic & titanium-slate pulse carbine with glowing cyan barrel rail
    const white = pal.gunPrimary, slate = pal.gunSecondary, trim = pal.gunMetal, cyan = pal.gunAccent;
    // Sculpted ceramic upper receiver shroud & dark slate core chassis
    q('pad', slate, 0, -.004, .026, .052, .068, .252, 0, 0, 0, CARBON, .62);
    q('pad', white, 0, .024, .042, .058, .042, .270, 0, 0, 0, CERAMIC, .72);
    // Sleek angular white pulse shroud & twin glowing ice-cyan accelerator rails
    q('pad', white, 0, .014, .236, .054, .058, .218, 0, 0, 0, CERAMIC, .70);
    q('box', slate, 0, .042, .220, .030, .010, .218, 0, 0, 0, METAL, .70);
    for (const s of [-1, 1]) {
      q('box', cyan, s * .028, .018, .240, .006, .009, .195, 0, 0, 0, GLOW_CYAN, .86);
    }
    // Pulse barrel & split ceramic-metal muzzle brake
    q('round', slate, 0, .021, .392, .022, .135, .022, Math.PI / 2, 0, 0, METAL, .68);
    q('pad', white, 0, .021, .456, .034, .036, .072, 0, 0, 0, CERAMIC, .74);
    q('box', cyan, 0, .021, .474, .036, .008, .032, 0, 0, 0, GLOW_CYAN, .86);
    // Angled ceramic exo-stock (buttpad strictly at z = -0.215 for identical shoulder seat)
    q('pad', slate, 0, .002, -.126, .036, .044, .112, 0, 0, 0, METAL, .62);
    q('pad', white, 0, -.014, -.174, .044, .092, .090, -.05, 0, 0, CERAMIC, .68);
    q('pad', slate, 0, -.017, -.215, .046, .098, .021, -.05, 0, 0, RUBBER, .60);
    // Cryo-cell pulse magazine with glowing cyan charge bar
    q('pad', slate, 0, -.088, .068, .040, .128, .062, -.16, 0, 0, CARBON, .58);
    q('box', cyan, 0, -.088, .070, .042, .054, .012, -.16, 0, 0, GLOW_CYAN, .76);
    q('box', white, 0, -.144, .078, .044, .014, .060, -.16, 0, 0, CERAMIC, .60);
    // Pistol grip & angled foregrip (exact grip contact positions preserved)
    q('pad', slate, 0, -.069, -.050, .035, .094, .046, .28, 0, 0, RUBBER, .58);
    q('pad', slate, 0, -.025, .121, .035, .040, .072, -.38, 0, 0, RUBBER, .60);
    // Panoramic cryo-cyan holographic sight
    q('pad', white, 0, .062, -.002, .044, .040, .088, 0, 0, 0, CERAMIC, .78);
    q('box', pal.visor, 0, .065, -.002, .029, .024, .090, 0, 0, 0, LENS, .84);
    q('box', trim, 0, .054, .264, .038, .016, .058, 0, 0, 0, METAL, .74);
  } else if (arch === 'shadow') {
    // Obsidian carbon stealth carbine with anodized crimson-copper rail & integrated suppressor
    const carbon = pal.gunPrimary, carbonAlt = pal.gunSecondary, copper = pal.gunMetal, crimson = pal.gunAccent;
    // Matte obsidian carbon receiver + anodized crimson-copper upper rail
    q('pad', carbon, 0, .002, .022, .052, .072, .248, 0, 0, 0, CARBON, .60);
    q('pad', copper, 0, .034, .024, .050, .018, .254, 0, 0, 0, METAL, .72);
    // Sleek faceted stealth carbon handguard with copper side accents
    q('pad', carbonAlt, 0, .012, .224, .048, .052, .206, 0, 0, 0, CARBON, .62);
    q('box', copper, 0, .038, .218, .024, .008, .210, 0, 0, 0, METAL, .72);
    for (const s of [-1, 1]) {
      q('box', copper, s * .025, .014, .220, .005, .010, .142, 0, 0, 0, METAL, .70);
    }
    // Integrated matte obsidian stealth suppressor (ends cleanly at z = 0.494)
    q('round', carbon, 0, .021, .410, .034, .172, .034, Math.PI / 2, 0, 0, CARBON, .68);
    q('round', copper, 0, .021, .340, .036, .016, .036, Math.PI / 2, 0, 0, METAL, .72);
    // Minimalist stealth skeleton stock (buttpad strictly at z = -0.215)
    q('box', carbonAlt, 0, .014, -.136, .022, .020, .130, 0, 0, 0, CARBON, .60);
    q('box', copper, 0, -.026, -.156, .018, .014, .105, .28, 0, 0, METAL, .64);
    q('pad', carbon, 0, -.017, -.215, .044, .096, .021, -.05, 0, 0, RUBBER, .60);
    // Curved obsidian magazine with anodized crimson-copper baseplate
    q('pad', carbonAlt, 0, -.092, .069, .036, .134, .060, -.20, 0, 0, CARBON, .56);
    q('box', copper, 0, -.148, .081, .042, .015, .058, -.20, 0, 0, METAL, .64);
    // Pistol grip & compact angled handstop
    q('pad', carbon, 0, -.069, -.050, .035, .094, .046, .28, 0, 0, RUBBER, .58);
    q('pad', carbon, 0, -.025, .121, .035, .040, .072, -.38, 0, 0, RUBBER, .60);
    // Low-profile stealth reflex sight with glowing crimson reticle/emitter accent
    q('pad', carbon, 0, .060, -.004, .040, .038, .076, 0, 0, 0, CARBON, .74);
    q('box', pal.visor, 0, .063, -.004, .026, .022, .078, 0, 0, 0, LENS, .80);
    q('box', crimson, 0, .049, .028, .018, .006, .016, 0, 0, 0, GLOW_CRIMSON, .86);
    q('pad', carbon, 0, .050, .268, .036, .018, .058, 0, 0, 0, CARBON, .68);
    q('box', crimson, 0, .050, .298, .010, .008, .005, 0, 0, 0, GLOW_CRIMSON, .86);
  } else {
    // Classic tactical military carbine (dark/tan M-LOK)
    const dark = pal.gunPrimary, body = pal.gunSecondary, metal = pal.gunMetal, tan = pal.gunAccent;
    q('pad', dark, 0, .002, .022, .054, .075, .248, 0, 0, 0, POLYMER, .60);
    q('pad', metal, 0, .032, .024, .056, .027, .254, 0, 0, 0, METAL, .68);
    q('pad', body, 0, .012, .226, .052, .056, .206, 0, 0, 0, POLYMER, .62);
    q('box', dark, 0, .039, .218, .034, .010, .210, 0, 0, 0, METAL, .68);
    for (let k = 0; k < 5; k++) q('box', metal, 0, .044, .140 + k * .034, .052, .010, .009, 0, 0, 0, METAL, .68);
    q('round', dark, 0, .021, .390, .022, .140, .022, Math.PI / 2, 0, 0, METAL, .66);
    q('round', metal, 0, .021, .468, .031, .060, .031, Math.PI / 2, 0, 0, METAL, .70);
    q('round', metal, 0, .006, -.131, .030, .108, .030, Math.PI / 2, 0, 0, METAL, .60);
    q('pad', tan, 0, -.014, -.173, .042, .090, .088, -.05, 0, 0, POLYMER, .62);
    q('pad', dark, 0, -.017, -.215, .046, .098, .021, -.05, 0, 0, RUBBER, .60);
    q('pad', tan, 0, -.092, .069, .038, .134, .062, -.20, 0, 0, POLYMER, .56);
    q('box', dark, 0, -.148, .081, .042, .013, .058, -.20, 0, 0, RUBBER, .54);
    q('pad', dark, 0, -.069, -.050, .035, .094, .046, .28, 0, 0, RUBBER, .58);
    q('pad', dark, 0, -.025, .121, .035, .040, .072, -.38, 0, 0, RUBBER, .60);
    q('pad', dark, 0, .062, -.004, .042, .042, .081, 0, 0, 0, POLYMER, .74);
    q('box', 0x6a8694, 0, .065, -.004, .027, .023, .083, 0, 0, 0, LENS, .78);
    q('pad', tan, 0, .052, .268, .042, .021, .062, 0, 0, 0, POLYMER, .68);
  }

  carbineGloves(b, pal);
  return b.finish();
}

function buildSidearm(builder, parent, pal) {
  // Compact prop and both gloves share one draw; the gloves follow the character palette.
  const b = builder(parent, 'Remote compact sidearm and grip contacts', .61), q = b.part;
  const dark = 0x2c3137, metal = 0x646d76, glove = pal.glovePalm;
  const palmMaterial = pal.archetype === 'tactical' ? LEATHER : CARBON;
  q('pad', metal, 0, .023, .022, .051, .040, .190, 0, 0, 0, METAL);
  q('box', dark, 0, .024, .117, .028, .026, .006, 0, 0, 0, POLYMER);
  q('pad', dark, 0, -.007, .018, .046, .027, .162, 0, 0, 0, POLYMER);
  q('pad', dark, 0, -.066, -.046, .041, .112, .062, .24, 0, 0, RUBBER);
  q('box', 0x88806c, 0, .045, -.057, .021, .009, .024, 0, 0, 0, METAL);
  b.piping(dark, [[0, -.018, .053], [0, -.056, .043], [0, -.062, .006], [0, -.032, -.017]], .006, POLYMER);
  q('soft', glove, -.024, -.067, -.052, .051, .078, .070, .24, 0, -.18, palmMaterial);
  q('pad', pal.gloveBack, -.044, -.058, -.048, .015, .043, .042, .24, 0, -.18, POLYMER);
  q('soft', glove, .023, -.066, -.035, .052, .065, .077, .17, 0, .26, palmMaterial);
  b.piping(glove, [[.034, -.055, -.041], [.033, -.047, -.017], [.018, -.044, .017], [-.005, -.049, .018]], .008, palmMaterial);
  return b.finish();
}

function remoteKnife(builder, chest, pal) {
  const b = builder(chest, 'Remote field knife and grip', .60), q = b.part;
  const arch = pal.archetype ?? 'tactical';
  if (arch === 'luminous') {
    q('pad', pal.armor, -.045, -.085, -.082, .046, .049, .13, 0, 0, 0, CERAMIC, .66);
    q('pad', pal.trim, -.045, -.085, .082, .012, .045, .21, 0, 0, 0, METAL, .72);
    q('box', pal.glow, -.045, -.066, .082, .006, .009, .19, 0, 0, 0, GLOW_CYAN, .86);
    q('soft', pal.glovePalm, -.038, -.082, -.091, .062, .077, .075, .18, 0, -.14, CARBON, .60);
    q('pad', pal.gloveBack, -.058, -.082, -.091, .018, .050, .052, .18, 0, -.14, CERAMIC, .68);
  } else if (arch === 'shadow') {
    q('pad', pal.armor, -.045, -.085, -.082, .046, .049, .13, 0, 0, 0, CARBON, .60);
    q('pad', pal.armorAlt, -.045, -.085, .082, .012, .045, .21, 0, 0, 0, METAL, .68);
    q('box', pal.trim, -.045, -.085, -.016, .050, .054, .016, 0, 0, 0, METAL, .72);
    q('box', pal.glow, -.045, -.066, .082, .005, .007, .17, 0, 0, 0, GLOW_CRIMSON, .84);
    q('soft', pal.glovePalm, -.038, -.082, -.091, .062, .077, .075, .18, 0, -.14, CARBON, .58);
    q('box', pal.trim, -.064, -.082, -.088, .008, .048, .016, .18, 0, -.14, METAL, .66);
  } else {
    q('pad', 0x302c28, -.045, -.085, -.082, .046, .049, .13, 0, 0, 0, POLYMER, .60);
    q('pad', 0xbbbcb0, -.045, -.085, .082, .012, .045, .21, 0, 0, 0, METAL, .68);
    q('soft', pal.glovePalm, -.038, -.082, -.091, .062, .077, .075, .18, 0, -.14, LEATHER, .58);
  }
  const knife = b.finish();
  knife.visible = false;
  return knife;
}

function buildInfectedHand(builder, forearm, length, s) {
  const b = builder(forearm, 'Infected clawed hand', .58);
  const palm = 0x6f4385;
  const claw = 0x9b80aa;
  const sx = s < 0 ? -1 : 1;
  b.form(palm, [[-.070, .022, .032], [-.040, .025, .042], [-.015, .023, .035], [.012, .026, .028]], { sides: 10, squareness: .74 }, LEATHER);
  b.part('pad', palm, sx * .022, -.044, 0, .016, .040, .068, .09, 0, 0, LEATHER, .60);
  for (let j = 0; j < 4; j++) {
    const z = .030 - .020 * j, tipY = .102 - .005 * Math.abs(j - 1) - .005 * (j === 3);
    b.piping(claw, [[sx * .012, -.060, z], [sx * .006, -tipY, z], [-sx * .024, -tipY - .012, z - .002]], .0088 - .0004 * j, SKIN);
  }
  b.piping(claw, [[-sx * .008, -.029, .024], [-sx * .030, -.054, .040], [-sx * .044, -.084, .018]], .011, SKIN);
  const hand = b.finish();
  hand.position.y = -length;
  hand.visible = false;
  return hand;
}

function tintInfectedGeometry(geometry, backup) {
  const col = geometry.attributes.color;
  const fin = geometry.attributes.botFinish;
  if (!col || !fin) return;
  const srcCol = backup.color;
  const srcFin = backup.finish;
  for (let i = 0; i < col.count; i++) {
    const r = srcCol[i * 3], g = srcCol[i * 3 + 1], b = srcCol[i * 3 + 2];
    const fx = srcFin[i * 4], fy = srcFin[i * 4 + 1], fz = srcFin[i * 4 + 2], fw = srcFin[i * 4 + 3];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const shade = clamp(0.32 + Math.sqrt(Math.max(0, luma)) * 0.78, 0.24, 1.02);
    const isSkin = fz < -0.5 || (fy === 0 && fz > 0.05 && fz < 0.20 && fx > 0.70);
    const isLens = fx < 0.22 && fy > 0.20;
    const isArmor = !isSkin && !isLens && fx < 0.45;
    let tr, tg, tb;
    if (isSkin) {
      tr = 0.371 * shade * 0.86;
      tg = 0.262 * shade * 0.86;
      tb = 0.445 * shade * 0.86;
    } else if (isLens) {
      tr = 0.085 * shade;
      tg = 0.050 * shade;
      tb = 0.115 * shade;
    } else if (isArmor) {
      tr = 0.128 * shade;
      tg = 0.048 * shade;
      tb = 0.188 * shade;
    } else {
      tr = 0.212 * shade;
      tg = 0.076 * shade;
      tb = 0.296 * shade;
    }
    col.setXYZ(i, tr, tg, tb);
    const nextW = fw > 0 ? 0 : fw;
    const nextX = isLens ? fx : Math.max(fx, fw > 0 ? 0.74 : 0.62);
    fin.setXYZW(i, nextX, isLens ? fy : Math.min(fy, 0.25), fz, nextW);
  }
  col.needsUpdate = true;
  fin.needsUpdate = true;
}

// 衣服染成指定颜色，皮肤和镜片不动，用来一眼认出首领和精英。
const ACCENTS = { boss: { cloth: [.36, .045, .035], armor: [.075, .066, .07] }, elite: { cloth: [.46, .235, .045], armor: null } };
function tintAccentGeometry(geometry, backup, { armor, cloth }) {
  const col = geometry.attributes.color, src = backup.color, fin = backup.finish;
  for (let i = 0; i < col.count; i++) {
    const r = src[i * 3], g = src[i * 3 + 1], b = src[i * 3 + 2];
    const fx = fin[i * 4], fy = fin[i * 4 + 1], fz = fin[i * 4 + 2];
    const isSkin = fz < -0.5 || (fy === 0 && fz > 0.05 && fz < 0.20 && fx > 0.70);
    const isLens = fx < 0.22 && fy > 0.20;
    const tint = isSkin || isLens ? null : fx < 0.45 ? armor : cloth;
    if (!tint) { col.setXYZ(i, r, g, b); continue; }
    const shade = clamp(0.42 + Math.sqrt(Math.max(0, 0.2126 * r + 0.7152 * g + 0.0722 * b)) * 0.9, 0.4, 1.1);
    col.setXYZ(i, tint[0] * shade, tint[1] * shade, tint[2] * shade);
  }
  col.needsUpdate = true;
}

function restoreGeometry(geometry, backup) {
  const col = geometry.attributes.color;
  const fin = geometry.attributes.botFinish;
  if (col && backup.color) {
    col.array.set(backup.color);
    col.needsUpdate = true;
  }
  if (fin && backup.finish) {
    fin.array.set(backup.finish);
    fin.needsUpdate = true;
  }
}

export function createBotModelKit() {
  const { builder, material, dispose: disposeParts } = createBotGeometry(); const suits = [];
  const pistolTemplates = new Map();
  const flashGeo = new THREE.OctahedronGeometry(.5), amber = new THREE.MeshBasicMaterial({ color: 0xffbf70, toneMapped: false }), white = new THREE.MeshBasicMaterial({ color: 0xfff1ce, toneMapped: false });
  const flashMeshes = [new THREE.Mesh(flashGeo, amber), new THREE.Mesh(flashGeo, white)];

  function create(index, { remote = false, archetype } = {}) {
    const safeIdx = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0;
    const arch = normalizeArchetype(archetype, safeIdx);
    const pal = getArchetypePalette(arch, safeIdx);
    const i = safeIdx % 6;
    const tall = 1 + (((safeIdx * 7) % 5) - 2) * .009, frame = .980 + (safeIdx % 3) * .022;
    const root = new THREE.Group(), fall = node(root, 'fall'), body = node(fall, 'stature'); fall.position.y = .9; body.position.y = -.9;
    root.name = `Rival ${safeIdx + 1} · ${arch} ${pal.variant + 1}`;
    const waist = node(body, 'pelvis', true), chest = node(body, 'rib cage', true); waist.position.y = chest.position.y = anchor;
    const head = node(chest, 'head'); head.position.copy(headBase).y -= anchor; headwear(builder, head, pal, i);
    fieldLoadout(builder, chest, waist, pal, i);
    const gun = carbine(builder, chest, pal), flashSocket = node(gun, 'visual muzzle'); flashSocket.position.set(0, .021, .498);
    let knife = null, pistol = null, offhand = null;
    if (remote) {
      knife = remoteKnife(builder, chest, pal);
      if (!pistolTemplates.has(pal)) pistolTemplates.set(pal, buildSidearm(builder, new THREE.Group(), pal));
      pistol = pistolTemplates.get(pal).clone(); pistol.visible = false; chest.add(pistol);
    }
    // Non-rendered gameplay hit/muzzle trace anchors aligned tightly with visual eyes/skull & muzzle.
    const traceChest = node(body, 'legacy trace chest'), traceHead = node(traceChest, 'legacy trace head'), traceGun = node(traceChest, 'legacy trace prop');
    const skull = node(traceHead, 'skull hit anchor'), muzzle = node(traceGun, 'muzzle trace anchor');
    skull.position.set(0, .128, .028); muzzle.position.copy(flashSocket.position);
    const [flash, core] = flashMeshes.map(mesh => mesh.clone()); flash.position.z = .10; flash.scale.set(.15, .13, .36); core.position.z = .06; core.scale.set(.104, .093, .24); flashSocket.add(flash, core);

    const limbs = [], bones = [waist, chest];
    for (const s of [-1, 1]) {
      // Keep exact bone/node naming contract ('left' for s<0, 'right' for s>0) required by art tests.
      const side = s < 0 ? 'left' : 'right';
      const shoulder = rest('shoulder', s), elbow = rest('elbow', s), wrist = rest('wrist', s), hip = rest('hip', s), knee = rest('knee', s), ankle = rest('ankle', s);
      const upper = node(chest, `${side} upper arm`, true), lower = node(chest, `${side} elbow`, true);
      const thigh = node(waist, `${side} femur`, true), shin = node(waist, `${side} knee`, true), foot = node(body, `${side} boot`);
      const elbowFlex = node(chest, `${side} elbow sleeve bend`, true), kneeFlex = node(waist, `${side} knee trouser bend`, true);
      bones.push(upper, lower, thigh, shin, elbowFlex, kneeFlex);
      for (const [part, position] of [[upper, shoulder], [lower, elbow], [thigh, hip], [shin, knee], [elbowFlex, elbow], [kneeFlex, knee]]) { part.position.copy(position).y -= anchor; }
      foot.position.copy(ankle);
      upper.quaternion.copy(between(shoulder, elbow)); lower.quaternion.copy(between(elbow, wrist)); thigh.quaternion.copy(between(hip, knee)); shin.quaternion.copy(between(knee, ankle));
      elbowFlex.quaternion.slerpQuaternions(upper.quaternion, lower.quaternion, .5); kneeFlex.quaternion.slerpQuaternions(thigh.quaternion, shin.quaternion, .5);
      const sole = node(foot, `${side} sole center`), heel = node(foot, `${side} heel contact`), toe = node(foot, `${side} toe contact`);
      sole.position.copy(soleOffset); heel.position.copy(soleOffset).z -= BOOT_SOLE_HALF_LENGTH; toe.position.copy(soleOffset).z += BOOT_SOLE_HALF_LENGTH;
      bootsAndPockets(builder, thigh, foot, s, pal, i);
      kneePad(builder, kneeFlex, s, pal, i);
      sleevePocket(builder, upper, s, pal, i);
      const l2 = elbow.distanceTo(wrist);
      wristCuff(builder, lower, s, l2, pal);
      if (s > 0 && remote) offhand = freeGlove(builder, lower, l2, pal);
      limbs.push({
        s, upper, lower, thigh, shin, foot, elbowFlex, kneeFlex, sole, heel, toe, ankle: new THREE.Vector3(),
        ul: elbow.distanceTo(shoulder), ll: l2, tl: hip.distanceTo(knee), sl: knee.distanceTo(ankle),
      });
    }
    // Bind continuous SkinnedMesh in neutral rest pose, then apply slight squad height/frame variation.
    root.updateMatrixWorld(true); const suit = cutUniform(material, bones, pal, i); body.add(suit); suits.push(suit); body.scale.set(frame, tall, frame);

    const hand = new THREE.Vector3(), axis = new THREE.Vector3(), bend = new THREE.Vector3(), dir = new THREE.Vector3();
    const anklePos = new THREE.Vector3(), kneePos = new THREE.Vector3(), offset = new THREE.Vector3(), hipPos = new THREE.Vector3();
    const origin = new THREE.Vector3(), heading = new THREE.Vector3(), load = new THREE.Vector3(), pelvisOffset = new THREE.Vector3();
    const inverseBody = new THREE.Matrix4(), inverseWaist = new THREE.Quaternion(), bodyRotation = new THREE.Quaternion();
    const footwork = createFootwork(frame); let movingPose = false;
    let infectedState = false;
    let accentState = null;
    let infectedBackup = null;
    let infectedHands = null;
    const excludedVisuals = new Set([gun, flash, core, knife, pistol, offhand].filter(Boolean));

    function isExcludedMesh(obj) {
      for (let cur = obj; cur && cur !== root; cur = cur.parent) {
        if (excludedVisuals.has(cur)) return true;
        if (infectedHands && infectedHands.includes(cur)) return true;
      }
      return false;
    }

    function ensureKnifeVisuals() {
      if (!knife) {
        knife = remoteKnife(builder, chest, pal);
        excludedVisuals.add(knife);
      }
      if (!offhand) {
        const rightLimb = limbs[1];
        offhand = freeGlove(builder, rightLimb.lower, rightLimb.ll, pal);
        excludedVisuals.add(offhand);
      }
    }

    function ensureInfectedVisuals() {
      if (!infectedHands) {
        infectedHands = limbs.map((limb) => buildInfectedHand(builder, limb.lower, limb.ll, limb.s));
      }
      backupColors();
    }

    function backupColors() {
      if (!infectedBackup) {
        infectedBackup = new Map();
        root.traverse((obj) => {
          if (!obj.isMesh || isExcludedMesh(obj)) return;
          const geo = obj.geometry;
          if (!geo?.attributes?.color || !geo?.attributes?.botFinish || infectedBackup.has(geo)) return;
          infectedBackup.set(geo, {
            color: Float32Array.from(geo.attributes.color.array),
            finish: Float32Array.from(geo.attributes.botFinish.array),
          });
        });
      }
    }

    function setAccent(kind) {
      const next = Object.hasOwn(ACCENTS, kind ?? '') ? kind : null;
      if (next === accentState) return;
      accentState = next;
      if (infectedState) return;
      backupColors();
      for (const [geo, backup] of infectedBackup) {
        if (next) tintAccentGeometry(geo, backup, ACCENTS[next]);
        else restoreGeometry(geo, backup);
      }
    }

    function setInfected(active) {
      const next = Boolean(active);
      if (next === infectedState) return;
      infectedState = next;
      if (next) {
        ensureInfectedVisuals();
        for (const [geo, backup] of infectedBackup) tintInfectedGeometry(geo, backup);
        gun.visible = false;
        if (knife) knife.visible = false;
        if (pistol) pistol.visible = false;
        if (offhand) offhand.visible = false;
        flash.visible = core.visible = false;
        for (const h of infectedHands) h.visible = true;
      } else {
        if (infectedBackup) {
          for (const [geo, backup] of infectedBackup) restoreGeometry(geo, backup);
        }
        if (infectedHands) {
          for (const h of infectedHands) h.visible = false;
        }
        gun.visible = true;
      }
    }

    function pose({ stride = 0, gait = 0, legYaw = 0, aim = 0, pitch = 0, recoil = 0, flashTime = 0, idle = 0, motion = false, dt = 0, weapon = 'rifle', slash = 0, crouch = 0, infected = false, windup = 0 } = {}) {
      const isInfected = infectedState || Boolean(infected);
      const wantBlade = !isInfected && weapon === 'knife';
      if (wantBlade && (!knife || !offhand)) ensureKnifeVisuals();
      const blade = wantBlade && Boolean(knife), sidearm = !isInfected && pistol && weapon === 'pistol';
      const g = clamp(gait, 0, 1), c = clamp(crouch, 0, 1), sway = Math.sin(stride), wave = Math.cos(stride);
      const bounce = Math.abs(sway);
      const lunge = isInfected ? clamp(slash, 0, 1) : 0;
      const coil = isInfected ? clamp(windup, 0, 1) : 0;

      // Unified straight pelvis + chest spine lean (zero arched back / protruding buttocks).
      const drop = .018 + aim * .018 + g * (.032 + .024 * (1 - bounce)) + c * .505;
      const waistRX = .024 + .145 * g + .010 * aim + .230 * c;
      const waistYaw = legYaw + .12 * (1 - g) + .08 * aim + .20 * c + g * .11 * sway;
      const waistZ = .095 * g - .055 * c;

      waist.position.set(g * .018 * wave + .012 * c, anchor - drop, waistZ);
      waist.rotation.set(waistRX, waistYaw, 0, 'YXZ');

      const chestRX = waistRX + .024 + .042 * g + .145 * c;
      const chestRY = -.23 - .05 * aim - .04 * c + g * .082 * sway;
      const chestRZ = -.018 * aim + .018 * g * wave;
      traceChest.position.set(waist.position.x * .88, waist.position.y + .004 * Math.sin(idle) * (1 - g), waist.position.z);
      traceChest.rotation.set(chestRX, chestRY, chestRZ, 'YXZ');

      traceHead.position.set(-.014 * aim, headBase.y - anchor - .010 * aim - .026 * c, headBase.z + .010 * aim + .016 * c);
      traceHead.rotation.set(.045 * aim - chestRX * .88 - pitch * .32, -chestRY + (1 - aim) * (1 - g) * Math.sin(idle * .71) * .08, .11 * aim - chestRZ * .68);

      // Shoulder-pocket carbine placement: buttpad seats firmly inside right shoulder pocket (-X)
      // while mid-handguard grip keeps left support elbow naturally flexed (~66°-70°).
      const readyPitch = .24 * (1 - aim) * (1 - c * .58) + .07 * g;
      traceGun.position.set(-.106 - .004 * aim + .006 * g * wave, .412 + .056 * aim - .012 * c + .004 * Math.sin(idle) * (1 - g) - .010 * g * bounce, .226 + .006 * aim - .016 * c - recoil * .020);
      traceGun.rotation.set(readyPitch - pitch - chestRX * .88 - recoil * .060, -chestRY * .92 + .11 * (1 - aim) * (1 - c * .55) + .11 * g, -.04 * (1 - aim) - .02 * aim - .03 * g);

      chest.position.copy(traceChest.position); chest.rotation.copy(traceChest.rotation);
      head.position.copy(traceHead.position); head.rotation.copy(traceHead.rotation);
      gun.position.copy(traceGun.position); gun.rotation.copy(traceGun.rotation);
      movingPose = motion;

      if (motion) {
        body.updateWorldMatrix(true, false);
        origin.setFromMatrixPosition(body.matrixWorld); body.getWorldQuaternion(bodyRotation);
        heading.set(0, 0, 1).applyQuaternion(bodyRotation);
        const worldYaw = Math.atan2(heading.x, heading.z);
        footwork.advance(dt, origin, worldYaw, c);
        inverseBody.copy(body.matrixWorld).invert();
        load.copy(footwork.centerOfLoad()).applyMatrix4(inverseBody);
        const cos = Math.cos(worldYaw), sin = Math.sin(worldYaw), v = footwork.velocity, a = footwork.accel;
        const smoothSpeed = Math.hypot(v.x, v.z);
        const runT = THREE.MathUtils.smoothstep(smoothSpeed, .22, 4.2);
        const strafeT = footwork.strafeWeight;
        const vLocalFwd = v.x * sin + v.z * cos, vLocalLat = v.x * cos - v.z * sin;
        const fwdRunT = THREE.MathUtils.smoothstep(vLocalFwd, .25, 4.2);
        const liveWaistYaw = wrapAngle(footwork.gaitYaw - worldYaw);
        const liveWaistRX = .022 + (.125 * fwdRunT + .058 * strafeT * runT) * (1 - c) + .225 * c;
        waist.rotation.set(liveWaistRX, liveWaistYaw, 0, 'YXZ');
        waist.position.x = clamp(load.x * .39, -.11, .11);
        waist.position.z = clamp(load.z * .14 + (.042 * fwdRunT - .014 * strafeT * runT) * (1 - c) - .048 * c, -.10, .10);
        // Grounded CS2 athletic combat stance: ~0.058-0.070m pelvis drop keeps both knees visibly flexed (>=18°).
        waist.position.y = anchor - .034 - aim * .020 - (runT * .046 + strafeT * runT * .034) * (1 - c) - c * .470;
        for (let k = 0; k < limbs.length; k++) {
          const limb = limbs[k], contact = footwork.feet[k], foot = limb.foot;
          foot.rotation.set(contact.roll, contact.yaw - worldYaw, contact.bank || 0, 'YXZ');
          limb.ankle.copy(contact.sole).applyMatrix4(inverseBody).sub(offset.copy(soleOffset).applyQuaternion(foot.quaternion));
        }
        load.set(0, 0, 0);
        for (const limb of limbs) {
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          offset.subVectors(limb.ankle, hipPos).y = 0;
          const span = offset.length(), shift = clamp((span - .285 - Math.max(0, limb.ankle.y - .076) * 1.05) * .68, 0, .22);
          load.addScaledVector(offset, shift / Math.max(span, .001));
        }
        waist.position.add(load.clampLength(0, .21));
        offset.set(waist.position.x, 0, waist.position.z).applyQuaternion(bodyRotation);
        pelvisOffset.lerp(offset, 1 - Math.exp(-dt * 16));
        offset.copy(pelvisOffset).applyQuaternion(bodyRotation.invert());
        waist.position.x = offset.x; waist.position.z = offset.z;
        const lowest = anchor - .185 - c * .44;
        for (const limb of limbs) {
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          const dy = lowest + limb.thigh.position.y - limb.ankle.y, reach = limb.tl + limb.sl - .007;
          const radius = Math.sqrt(Math.max(0, reach * reach - dy * dy));
          offset.subVectors(limb.ankle, hipPos).y = 0;
          const span = offset.length();
          if (span > radius) waist.position.addScaledVector(offset, Math.min(.145, span - radius) / span);
        }
        for (const limb of limbs) {
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          const reach = limb.tl + limb.sl - .007, dx = limb.ankle.x - hipPos.x, dz = limb.ankle.z - hipPos.z;
          const limit = limb.ankle.y - limb.thigh.position.y + Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz));
          waist.position.y = Math.min(waist.position.y, Math.max(lowest, limit));
        }
        // Keep chest smoothly aligned over pelvis with crisp CS2 athletic counter-lean and rock-steady aim.
        chest.position.set(waist.position.x * .86, waist.position.y + .005 * Math.sin(idle) * (1 - runT), waist.position.z * .88);
        const fore = clamp(vLocalFwd * .022 + (a.x * sin + a.z * cos) * .004, -.09, .11);
        const latAccel = a.x * cos - a.z * sin;
        const lateral = clamp(vLocalLat * .014 + latAccel * .0035, -.070, .070);
        const liveChestRX = liveWaistRX + .022 + .035 * runT + .145 * c + fore * .45;
        const liveChestRY = -.20 - .035 * aim + liveWaistYaw * .32;
        const liveChestRZ = -lateral - .018 * aim - (chest.position.x - waist.position.x) * .16;
        chest.rotation.set(liveChestRX, liveChestRY, liveChestRZ, 'YXZ');
        head.rotation.x -= .85 * (chest.rotation.x - traceChest.rotation.x);
        head.rotation.y -= chest.rotation.y - traceChest.rotation.y;
        head.rotation.z -= .82 * (chest.rotation.z - traceChest.rotation.z);
        gun.rotation.x -= .92 * (chest.rotation.x - traceChest.rotation.x);
        gun.rotation.y -= .96 * (chest.rotation.y - traceChest.rotation.y);
        gun.rotation.z -= .65 * (chest.rotation.z - traceChest.rotation.z);
        // Keep traceChest aligned in height/crouch so skull hit anchor tracks crouched heads accurately.
        traceChest.position.y = chest.position.y;
      } else { footwork.clear(); pelvisOffset.set(0, 0, 0); }

      const held = sidearm ? pistol : gun;
      if (isInfected) {
        const hunch = 0.28 + 0.08 * g + 0.07 * lunge - 0.06 * coil;
        const stanceDrop = 0.042 * (1 - c);
        waist.position.y -= stanceDrop;
        chest.position.y -= stanceDrop;
        traceChest.position.y = chest.position.y;
        chest.rotation.x += hunch;
        chest.rotation.y += 0.18 + 0.09 * sway * g - 0.24 * lunge + 0.14 * coil;
        chest.rotation.z += 0.08 * wave * g;
        head.rotation.x -= hunch * 0.78;
        head.rotation.y -= 0.16 - 0.14 * lunge;
        head.rotation.z += 0.06 * sway;
        gun.visible = false;
        if (knife) knife.visible = false;
        if (pistol) pistol.visible = false;
        if (offhand) offhand.visible = false;
        if (infectedHands) {
          for (const h of infectedHands) h.visible = true;
        }
      } else {
        if (infectedHands) {
          for (const h of infectedHands) h.visible = false;
        }
        if (remote) {
          gun.visible = !blade && !sidearm; knife.visible = offhand.visible = blade; pistol.visible = sidearm;
          if (blade) {
            gun.position.set(-.11, .29 + slash * .10, .24 + slash * .16);
            gun.rotation.set(.12 - pitch + slash * .16, .36 - slash * 1.04, -.12 - slash * .30);
            knife.position.copy(gun.position); knife.rotation.copy(gun.rotation);
          } else if (sidearm) {
            // Both wrists converge on the grip and follow the compact weapon's recoil.
            pistol.position.copy(gun.position);
            pistol.position.x += .070; pistol.position.y += .020 + recoil * .018; pistol.position.z += .143;
            pistol.rotation.copy(gun.rotation);
            pistol.rotation.x -= .145 * (1 - aim) + recoil * .18;
            pistol.rotation.y -= .105 * (1 - aim) + .075 * g;
            pistol.rotation.z += .025;
          }
          if (flashSocket.parent !== held) {
            held.add(flashSocket);
            flashSocket.position.set(0, sidearm ? .024 : .021, sidearm ? .120 : .498);
            flashSocket.scale.setScalar(sidearm ? .60 : 1);
          }
        } else {
          gun.visible = !blade;
          if (knife) knife.visible = blade;
          if (offhand) offhand.visible = blade;
          if (blade) {
            gun.position.set(-.11, .29 + slash * .10, .24 + slash * .16);
            gun.rotation.set(.12 - pitch + slash * .16, .36 - slash * 1.04, -.12 - slash * .30);
            knife.position.copy(gun.position); knife.rotation.copy(gun.rotation);
          }
        }
      }

      inverseWaist.copy(waist.quaternion).invert(); held.updateMatrix();
      for (const { s, upper, lower, thigh, shin, foot, elbowFlex, kneeFlex, ankle, ul, ll, tl, sl } of limbs) {
        const t = stride + (s < 0 ? Math.PI : 0), cycle = Math.sin(t), step = Math.cos(t), swing = Math.max(0, cycle);
        const lift = g * .165 * Math.pow(swing, 1.35), roll = g * (.35 * swing + .22 * Math.min(0, step) * Math.min(1, -cycle * 2));
        if (motion) {
          anklePos.copy(ankle).sub(waist.position).applyQuaternion(inverseWaist);
        } else {
          const standX = s * (.128 + .016 * aim), standZ = s * (.082 + .024 * aim) - .010, standY = .076;
          const runX = s * .116, runZ = .350 * step + .040, runY = .076 + lift + Math.max(0, -roll) * .085;
          const crouchX = s > 0 ? .162 : -.178, crouchZ = s > 0 ? .245 : -.235, crouchY = s > 0 ? .076 : .154;
          const wx = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standX, runX, g), crouchX, c);
          const wy = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standY, runY, g), crouchY, c);
          const wz = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standZ, runZ, g), crouchZ, c);
          anklePos.set(wx, wy, wz).sub(waist.position).applyQuaternion(inverseWaist);
        }
        axis.subVectors(anklePos, thigh.position); const distance = clamp(axis.length(), Math.abs(tl - sl) + .001, tl + sl - .0002); axis.normalize();
        anklePos.copy(thigh.position).addScaledVector(axis, distance);
        // Compute azimuth-preserving knee bend pole from foot yaw blended with pelvis yaw so thigh, knee-pad, shin & boot stay coplanar even in deep crouch.
        if (motion) {
          const footYaw = wrapAngle(foot.rotation.y);
          const waistShare = THREE.MathUtils.lerp(.30, .08, c);
          const kneeYaw = footYaw + wrapAngle(waist.rotation.y - footYaw) * waistShare;
          const poleYaw = kneeYaw + s * (.025 + .02 * c);
          const px = Math.sin(poleYaw), pz = Math.cos(poleYaw);
          offset.copy(axis).applyQuaternion(waist.quaternion);
          const py = offset.y < -.20 ? clamp(-(px * offset.x + pz * offset.z) / offset.y, -.65, .65) : .16 * c;
          bend.set(px, py, pz).applyQuaternion(inverseWaist);
        } else {
          bend.set(s * (.13 + .58 * c), .20 * c, 1).applyQuaternion(inverseWaist);
        }
        bend.addScaledVector(axis, -bend.dot(axis)).normalize();
        const along = (tl * tl - sl * sl + distance * distance) / (2 * distance);
        kneePos.copy(thigh.position).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, tl * tl - along * along)));
        shin.position.copy(kneePos);
        dir.subVectors(kneePos, thigh.position).normalize();
        orientLegBone(thigh.quaternion, dir, bend);
        dir.subVectors(anklePos, kneePos).normalize();
        orientLegBone(shin.quaternion, dir, bend);
        kneeFlex.position.copy(shin.position); kneeFlex.quaternion.slerpQuaternions(thigh.quaternion, shin.quaternion, .5);
        const fold = s < 0 ? 0 : 2;
        suit.morphTargetInfluences[fold + 1] = THREE.MathUtils.smoothstep(1 - dir.dot(axis.copy(kneePos).sub(thigh.position).normalize()), .04, .56);
        foot.position.copy(anklePos).applyQuaternion(waist.quaternion).add(waist.position);
        if (!motion) {
          const fRoll = THREE.MathUtils.lerp(roll, s > 0 ? 0 : .60, c);
          const fYaw = THREE.MathUtils.lerp(s * (.12 - .06 * g) + waist.rotation.y * .42, s > 0 ? .20 : -.24, c);
          foot.rotation.set(fRoll, fYaw, 0, 'YXZ');
        }

        // Natural CS2 third-person arm IK:
        // Right firing arm (-X): elbow hangs naturally ~40° downward-outward;
        // Left support arm (+X): mid-handguard grip keeps left elbow naturally bent (~66°-70°).
        if (isInfected) {
          const armWave = Math.sin(stride + (s < 0 ? 0 : Math.PI));
          const swipe = s < 0 ? lunge : lunge * 0.45;
          const reachX = s * (0.245 - 0.12 * swipe) + (s < 0 ? 0.14 * swipe : 0);
          const reachY = 0.135 + 0.045 * g + 0.11 * coil - 0.06 * swipe + 0.035 * armWave * g;
          const reachZ = 0.365 + 0.075 * armWave * g - 0.10 * coil + 0.12 * swipe;
          hand.set(reachX, reachY, reachZ);
        } else if (blade && s > 0) hand.set(.254, .124 + .046 * c + .035 * g, .238 + .082 * g * wave);
        else if (sidearm) hand.set(s < 0 ? -.035 : .036, s < 0 ? -.073 : -.069, s < 0 ? -.080 : -.064).applyMatrix4(held.matrix);
        else hand.set(s < 0 ? -.031 : .029, s < 0 ? -.071 : -.042, s < 0 ? -.081 : .100).applyMatrix4(held.matrix);
        axis.subVectors(hand, upper.position); const reach = clamp(axis.length(), Math.abs(ul - ll) + .001, ul + ll - .0002); axis.normalize();
        bend.set(s < 0 ? -.52 : .24, s < 0 ? -.82 : -.94, s < 0 ? -.26 : .14).addScaledVector(axis, -bend.dot(axis)).normalize();
        const proj = (ul * ul - ll * ll + reach * reach) / (2 * reach);
        lower.position.copy(upper.position).addScaledVector(axis, proj).addScaledVector(bend, Math.sqrt(Math.max(0, ul * ul - proj * proj)));
        upper.quaternion.setFromUnitVectors(DOWN, dir.subVectors(lower.position, upper.position).normalize());
        lower.quaternion.setFromUnitVectors(DOWN, dir.subVectors(hand, lower.position).normalize());
        elbowFlex.position.copy(lower.position); elbowFlex.quaternion.slerpQuaternions(upper.quaternion, lower.quaternion, .5);
        suit.morphTargetInfluences[fold] = THREE.MathUtils.smoothstep(1 - dir.dot(axis.copy(lower.position).sub(upper.position).normalize()), s < 0 ? .85 : .04, s < 0 ? 1.85 : .58);
      }
      flash.visible = core.visible = !isInfected && !blade && flashTime > 0; flash.rotation.z = idle * 35; core.rotation.z = -idle * 25;
    }

    function collapse(direction, amount, sink = 0) { fall.quaternion.setFromAxisAngle(direction ?? RX, amount); fall.position.y = .9 - .727 * (1 - Math.cos(amount)) - sink; }
    function artPose() {
      const limb = (l, k) => ({
        support: movingPose ? footwork.feet[k].support : null,
        sole: worldArray(l.sole), heel: worldArray(l.heel), toe: worldArray(l.toe), ankle: worldArray(l.foot), knee: worldArray(l.shin), elbow: worldArray(l.lower),
      });
      return {
        mode: movingPose ? 'locomotion' : 'staged', root: worldArray(root), facing: root.getWorldDirection(new THREE.Vector3()).toArray(),
        pelvis: worldArray(waist), left: limb(limbs[0], 0), right: limb(limbs[1], 1),
      };
    }
    pose(); return { root, muzzle, skull, pose, collapse, artPose, setInfected, setAccent, isInfected: () => infectedState, tall, frame, visualMuzzle: flashSocket, archetype: arch };
  }
  function dispose() { for (const suit of suits) { suit.geometry.dispose(); suit.skeleton.dispose(); } disposeParts(); flashGeo.dispose(); amber.dispose(); white.dispose(); }
  return { create, dispose, flashMeshes };
}
