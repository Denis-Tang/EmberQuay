/**
 * EmberQuay High-Impact Kill Feedback Badge System (Strictly Bilaterally Symmetrical)
 *
 * Zero-dependency standalone ES module shared by:
 * - Game HUD (`src/ui.js`)
 * - Standalone Interactive Review Demo
 *
 * Design pillars:
 * 1. Strict bilateral symmetry across the vertical center axis x = 150 (viewBox="0 0 300 148"):
 *    - Every SVG path, gradient, emblem, weapon centerpiece, impact VFX, orbital halo, sheen wing,
 *      CSS keyframe, and WAAPI particle pair is mathematically mirrored across x = 150.
 * 2. Instant weapon silhouette clarity:
 *    - `knife`  (蝴蝶刀): Vertical symmetrical double-edged balisong + mirrored articulated twin handles + symmetrical `×` twin slash
 *    - `rifle`  (步枪): Symmetrical X-crossed twin EQ-17 assault rifles locked into an armored core crest + twin up-left/up-right muzzle bursts
 *    - `sniper` (狙击枪): Giant central precision optical scope/crosshair + ultra-wide mirrored horizontal twin-rail barrels + bi-directional rail beam
 * 3. Authentic skin architecture matching `src/viewmodel-styles.js` (NOT recolors):
 *    - `tactical` (写实战术): Chamfered industrial armor plates, copper coils/heat-cages, molten gold fuller, warm ceramic + gunmetal
 *    - `luminous` (高能流光): Floating split-shell ceramic panels, orbital accelerator rings, chrome halo pivot, ice-blue plasma
 *    - `shadow`   (暗影机能): 16-vertex stealth carbon prism, jagged talon wings, serrated/bullpup/suppressed silhouettes, crimson core
 * 4. Non-uniform high-impact motion choreography:
 *    - Snap-slam with overshoot -> micro hit-stop -> explosive weapon-specific secondary burst -> alive hold -> snappy exit
 *    - Full `--kb-speed` & WAAPI `playbackRate` support for slow-motion inspection (0.25x / 0.5x / 1x)
 */

import { isEnglish } from './i18n.js';
import { STYLE_CATALOG } from './viewmodel-styles.js';

export const KILL_BADGE_VIEWBOX = '0 0 300 148';
export const SIDEARM_ICON_PATH = 'm3 6 17-1 1 2v4h-6l-2 4H9l-2 5H3l3-10H3Zm8 5-1 2h2l1-2';

export const KILL_BADGE_WEAPON_IDS = Object.freeze(['knife', 'rifle', 'sniper', 'pistol']);
export const KILL_BADGE_SKIN_IDS = Object.freeze(['tactical', 'luminous', 'shadow']);

export const KILL_BADGE_WEAPONS = Object.freeze({
  knife: Object.freeze({
    id: 'knife',
    cn: '蝴蝶刀',
    en: 'BALISONG',
    pill: '刀杀',
    headshotPill: '爆头 · 刀杀',
    enPill: 'MELEE',
    enHeadshotPill: 'HEADSHOT · MELEE',
    code: 'MELEE // 03',
  }),
  rifle: Object.freeze({
    id: 'rifle',
    cn: '步枪',
    en: 'EQ-17 AR',
    pill: '步枪',
    headshotPill: '爆头 · 步枪',
    enPill: 'RIFLE',
    enHeadshotPill: 'HEADSHOT · RIFLE',
    code: 'PRIMARY // AR',
  }),
  sniper: Object.freeze({
    id: 'sniper',
    cn: '狙击枪',
    en: 'NT-90 SR',
    pill: '狙杀',
    headshotPill: '爆头 · 狙杀',
    enPill: 'SNIPER',
    enHeadshotPill: 'HEADSHOT · SNIPER',
    code: 'PRIMARY // SR',
  }),
  pistol: Object.freeze({
    id: 'pistol',
    cn: '手枪',
    en: 'SIDEARM',
    pill: '手枪击杀',
    headshotPill: '爆头 · 手枪击杀',
    enPill: 'PISTOL KILL',
    enHeadshotPill: 'HEADSHOT · PISTOL',
    code: 'SIDEARM // 02',
  }),
});

export const KILL_BADGE_SKINS = Object.freeze({
  tactical: Object.freeze({
    id: 'tactical',
    cn: '写实战术',
    en: 'TACTICAL',
    tag: '军工近未来',
    shockShape: 'chamfer',
    palette: Object.freeze({
      bodyLight: '#e6e1d7',
      bodyMid: '#6b7988',
      bodyDark: '#2a323c',
      backing: '#10171ff2',
      backingDeep: '#070c12f8',
      primary: '#f4aa46',
      secondary: '#d97c42',
      tertiary: '#42f5c8',
      edge: '#fff4d8',
      glow: '#f4aa467c',
      shadow: '#d97c4268',
      flash: '#ffe9b8',
      sparkSet: Object.freeze(['#fff5da', '#ffb948', '#de8144', '#42f5c8']),
      pillBg: '#f4aa4626',
      pillBorder: '#f4aa4694',
      pillInk: '#fff2d2',
    }),
  }),
  luminous: Object.freeze({
    id: 'luminous',
    cn: '高能流光',
    en: 'LUMINOUS',
    tag: '英雄级星穹',
    shockShape: 'halo',
    palette: Object.freeze({
      bodyLight: '#f2f8ff',
      bodyMid: '#b5d3ef',
      bodyDark: '#1b3556',
      backing: '#08162cf2',
      backingDeep: '#040a16f8',
      primary: '#56eeff',
      secondary: '#2f8cff',
      tertiary: '#d8fcff',
      edge: '#f2feff',
      glow: '#56eeff88',
      shadow: '#2f8cff6e',
      flash: '#cffbff',
      sparkSet: Object.freeze(['#ffffff', '#56eeff', '#3a95ff', '#b9f8ff']),
      pillBg: '#56eeff24',
      pillBorder: '#7af4ff96',
      pillInk: '#e8feff',
    }),
  }),
  shadow: Object.freeze({
    id: 'shadow',
    cn: '暗影机能',
    en: 'SHADOW',
    tag: '暗影电磁',
    shockShape: 'prism',
    palette: Object.freeze({
      bodyLight: '#495163',
      bodyMid: '#232834',
      bodyDark: '#11141c',
      backing: '#15080ff5',
      backingDeep: '#090307fa',
      primary: '#ff2b55',
      secondary: '#c45d4a',
      tertiary: '#ff7043',
      edge: '#ffdae2',
      glow: '#ff2b558c',
      shadow: '#ff184276',
      flash: '#ffa2b4',
      sparkSet: Object.freeze(['#ffe3e8', '#ff2b55', '#ff7043', '#c8604c']),
      pillBg: '#ff2b552b',
      pillBorder: '#ff5c7c9e',
      pillInk: '#ffe2e8',
    }),
  }),
});

export const KILL_BADGE_VARIANTS = Object.freeze({
  knife: Object.freeze({
    tactical: Object.freeze({ name: '钛金碳纤战术刀', enName: 'Titanium Carbon Balisong', tag: 'CS 写实凌厉', motif: '对称双刃 M390 炽金分节血槽 · CNC 镂空碳纤双柄' }),
    luminous: Object.freeze({ name: '冰蓝脉冲能量刀', enName: 'Frost Pulse Energy Blade', tag: '英雄级光刃', motif: '对称分体冰蓝脉冲光刃 · 珍珠白双柄与镀铬光环主轴' }),
    shadow: Object.freeze({ name: '暗影绯红双锋刀', enName: 'Umbra Crimson Recurve', tag: '暗影爆发', motif: '曜石大马士革双侧锯齿刃 · 绯红中脉与钩爪双柄' }),
  }),
  rifle: Object.freeze({
    tactical: Object.freeze({ name: 'EQ-17 战术近未来步枪', enName: 'EQ-17 Tactical Carbine', tag: '军工科幻', motif: 'X 型双枪交锋 · 暖白陶瓷机匣、铜芯散热笼与六角装甲徽' }),
    luminous: Object.freeze({ name: 'EQ-17 等离子脉冲步枪', enName: 'EQ-17 Plasma Pulse Rifle', tag: '英雄级流光', motif: 'X 型双枪交锋 · 珍珠白分体装甲、双加速环与星穹棱核' }),
    shadow: Object.freeze({ name: 'EQ-17 暗影电磁无托枪', enName: 'EQ-17 Umbra Rail Bullpup', tag: '暗影电磁', motif: 'X 型双枪交锋 · 紧凑折面无托布局、绯铜加速窗与碳纤锋徽' }),
  }),
  sniper: Object.freeze({
    tactical: Object.freeze({ name: 'NT-90 双轨电磁狙击枪', enName: 'NT-90 Twin-Rail Marksman', tag: '军工电磁', motif: '中央八角战术瞄具 · 左右对称分裂双轨与六组外露铜线圈' }),
    luminous: Object.freeze({ name: 'NT-90 星穹能量狙击枪', enName: 'NT-90 Astral Rail Sniper', tag: '英雄级悬浮', motif: '中央星穹全息棱镜 · 左右对称悬浮磁轨与六道轨道加速环' }),
    shadow: Object.freeze({ name: 'NT-90 暗影反器材狙击枪', enName: 'NT-90 Umbra Anti-Materiel', tag: '暗影重狙', motif: '中央绯红夜视棱镜 · 左右对称隐身消音磁轨与脉冲电容槽' }),
  }),
  pistol: Object.freeze(Object.fromEntries(STYLE_CATALOG.pistol.map(({ id, name, enName, tag, desc }) =>
    [id, Object.freeze({ name, enName, tag, motif: desc })]))),
});

export const KILL_BADGE_TIERS = Object.freeze({
  1: Object.freeze({ tier: 1, cn: '击杀', en: 'KILL', slamScale: 1.50, ringScale: 1.58, sparkCount: 10, crownColor: null }),
  2: Object.freeze({ tier: 2, cn: '双杀', en: 'DOUBLE KILL', slamScale: 1.58, ringScale: 1.76, sparkCount: 14, crownColor: '#ffbe55' }),
  3: Object.freeze({ tier: 3, cn: '三杀', en: 'TRIPLE KILL', slamScale: 1.65, ringScale: 1.96, sparkCount: 18, crownColor: '#ff7847' }),
  4: Object.freeze({ tier: 4, cn: '四杀', en: 'QUADRA KILL', slamScale: 1.72, ringScale: 2.16, sparkCount: 22, crownColor: '#e066ff' }),
  5: Object.freeze({ tier: 5, cn: '五杀', en: 'PENTA KILL', slamScale: 1.80, ringScale: 2.38, sparkCount: 28, crownColor: '#ffd858' }),
});

const HEADSHOT_COLORS = Object.freeze({
  crimson: '#ff2b4a',
  gold: '#ffd559',
  white: '#fff8e2',
  pillBg: '#ff2b4a3b',
  pillBorder: '#ff8a5cb8',
  pillInk: '#ffefc4',
});

let svgUidCounter = 0;

export function normalizeWeapon(weapon) {
  return KILL_BADGE_WEAPON_IDS.includes(weapon) ? weapon : 'rifle';
}

export function normalizeSkin(skin) {
  return skin === 'tactical' || skin === 'luminous' || skin === 'shadow' ? skin : 'luminous';
}

export function normalizeStreak(streak) {
  const n = Number.isFinite(streak) ? Math.floor(streak) : 1;
  return Math.max(1, n);
}

export function getKillBadgeMeta(weapon = 'rifle', skin = 'luminous') {
  const w = normalizeWeapon(weapon);
  const s = normalizeSkin(skin);
  const weaponMeta = KILL_BADGE_WEAPONS[w];
  const skinMeta = KILL_BADGE_SKINS[s];
  const variant = KILL_BADGE_VARIANTS[w][s];
  return {
    weapon: w,
    skin: s,
    weaponMeta,
    skinMeta,
    variant,
    palette: skinMeta.palette,
  };
}

// ---------------------------------------------------------------------------
// Precision Symmetrical SVG Geometry Helpers (Vertical Axis: x = 150)
// ---------------------------------------------------------------------------

/**
 * Mirrors any left/half SVG fragment identically across x = 150.
 * Because the SVG transform sits on the outer mirror wrapper, even CSS-animated
 * children inside `halfSvg` execute exact mirrored trajectories at every millisecond.
 */
function mirrorPair(halfSvg, groupClass = '', dataPart = '') {
  const clsAttr = groupClass ? ` class="${groupClass}"` : '';
  const partAttr = dataPart ? ` data-part="${dataPart}"` : '';
  return `<g${clsAttr}${partAttr}><g class="eq-kb-sym-l">${halfSvg}</g><g class="eq-kb-sym-r" transform="translate(300 0) scale(-1 1)">${halfSvg}</g></g>`;
}

function buildRegularPolygon(cx, cy, r, sides, offsetDeg = -90) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((offsetDeg + (i * 360) / sides) * Math.PI) / 180;
    pts.push(`${(cx + Math.cos(rad) * r).toFixed(1)},${(cy + Math.sin(rad) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildChamferedPrism(cx, cy, rx, ry) {
  // 16-vertex strictly symmetrical stealth chamfered prism
  const angles = [
    -90, -68, -45, -22, 0, 22, 45, 68,
    90, 112, 135, 158, 180, 202, 225, 248,
  ];
  return angles.map((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const boost = idx % 2 === 0 ? 1.0 : 0.935;
    return `${(cx + Math.cos(rad) * rx * boost).toFixed(1)},${(cy + Math.sin(rad) * ry * boost).toFixed(1)}`;
  }).join(' ');
}

function buildArcPath(cx, cy, r, startDeg, endDeg) {
  const a0 = (startDeg * Math.PI) / 180;
  const a1 = (endDeg * Math.PI) / 180;
  const x0 = (cx + Math.cos(a0) * r).toFixed(1);
  const y0 = (cy + Math.sin(a0) * r).toFixed(1);
  const x1 = (cx + Math.cos(a1) * r).toFixed(1);
  const y1 = (cy + Math.sin(a1) * r).toFixed(1);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M${x0},${y0} A${r},${r} 0 ${largeArc},${sweep} ${x1},${y1}`;
}

function buildSymmetricRadialSpikes(cx, cy, rInner, rOuter, halfAnglesDeg, strokeMajor, strokeMinor, widthMajor = 2.2, widthMinor = 1.5) {
  // Builds strictly mirrored spike rays on the right half and reflects them across x = 150
  const half = halfAnglesDeg.map((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const major = idx % 2 === 0;
    const r0 = major ? rInner : rInner + 3;
    const r1 = major ? rOuter : rOuter - 7;
    return (
      `<line x1="${(cx + Math.cos(rad) * r0).toFixed(1)}" y1="${(cy + Math.sin(rad) * r0).toFixed(1)}" ` +
      `x2="${(cx + Math.cos(rad) * r1).toFixed(1)}" y2="${(cy + Math.sin(rad) * r1).toFixed(1)}" ` +
      `stroke="${major ? strokeMajor : strokeMinor}" stroke-width="${major ? widthMajor : widthMinor}" stroke-linecap="square"/>`
    );
  }).join('');
  return mirrorPair(half);
}

// ---------------------------------------------------------------------------
// Layer 1: Strictly Symmetrical Skin-Distinct Emblem Frame, Orbitals & Wings
// ---------------------------------------------------------------------------

function buildOrbitalLayer(skin, tier, p, idPrefix) {
  // Counter-rotating mirrored arc pairs: left half rotates CW (+deg) while its exact
  // mirror wrapper rotates CCW (-deg), guaranteeing 100% bilateral symmetry at every instant!
  const parts = [];
  if (skin === 'luminous') {
    const rMain = tier >= 4 ? 54 : 49;
    const outerHalf = `<g class="eq-kb-orbit-cw">
      <path d="${buildArcPath(150, 66, rMain, -74, -20)}" stroke="${p.primary}" stroke-opacity="${tier >= 3 ? '0.72' : '0.48'}" stroke-width="1.6" stroke-linecap="round"/>
      <path d="${buildArcPath(150, 66, rMain, -6, 16)}" stroke="${p.edge}" stroke-opacity="0.72" stroke-width="1.4" stroke-linecap="round"/>
      <path d="${buildArcPath(150, 66, rMain, 30, 74)}" stroke="${p.primary}" stroke-opacity="${tier >= 3 ? '0.68' : '0.44'}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="${buildArcPath(150, 66, rMain - 4.5, -52, 52)}" stroke="${p.secondary}" stroke-opacity="0.38" stroke-width="1" stroke-linecap="round"/>
    </g>`;
    parts.push(mirrorPair(outerHalf, 'eq-kb-orbit-layer', 'orbit-luminous-outer'));

    if (tier >= 2) {
      const innerHalf = `<g class="eq-kb-orbit-ccw">
        <path d="${buildArcPath(150, 66, rMain - 9, -62, -16)}" stroke="${p.edge}" stroke-opacity="0.6" stroke-width="1.2" stroke-linecap="round"/>
        <path d="${buildArcPath(150, 66, rMain - 9, 16, 62)}" stroke="${p.primary}" stroke-opacity="0.54" stroke-width="1.2" stroke-linecap="round"/>
      </g>`;
      parts.push(mirrorPair(innerHalf, 'eq-kb-orbit-layer', 'orbit-luminous-inner'));
    }
  } else if (skin === 'tactical') {
    if (tier >= 3) {
      const calHalf = `<g class="eq-kb-orbit-cw">
        <path d="${buildArcPath(150, 66, 52, -70, -28)}" stroke="${p.secondary}" stroke-opacity="0.56" stroke-width="1.5"/>
        <path d="${buildArcPath(150, 66, 52, -12, 12)}" stroke="${p.primary}" stroke-opacity="0.62" stroke-width="1.6"/>
        <path d="${buildArcPath(150, 66, 52, 28, 70)}" stroke="${p.secondary}" stroke-opacity="0.56" stroke-width="1.5"/>
      </g>`;
      parts.push(mirrorPair(calHalf, 'eq-kb-orbit-layer', 'orbit-tactical-caliper'));
    }
    if (tier >= 5) {
      const t5Half = `<g class="eq-kb-orbit-ccw">
        <path d="${buildArcPath(150, 66, 57, -64, -18)}" stroke="url(#${idPrefix}-t5)" stroke-opacity="0.76" stroke-width="1.6"/>
        <path d="${buildArcPath(150, 66, 57, 18, 64)}" stroke="url(#${idPrefix}-t5)" stroke-opacity="0.76" stroke-width="1.6"/>
      </g>`;
      parts.push(mirrorPair(t5Half, 'eq-kb-orbit-layer', 'orbit-tactical-t5'));
    }
  } else {
    if (tier >= 3) {
      const radarHalf = `<g class="eq-kb-orbit-ccw">
        <polyline points="178,20 197,39 204,66 197,93 178,112" fill="none" stroke="${p.primary}" stroke-opacity="0.52" stroke-width="1.4"/>
        <polyline points="190,46 196,66 190,86" fill="none" stroke="${p.secondary}" stroke-opacity="0.62" stroke-width="1.2"/>
      </g>`;
      parts.push(mirrorPair(radarHalf, 'eq-kb-orbit-layer', 'orbit-shadow-radar'));
    }
    if (tier >= 5) {
      const t5Half = `<g class="eq-kb-orbit-cw">
        <polyline points="174,14 202,36 209,66 202,96 174,118" fill="none" stroke="url(#${idPrefix}-t5)" stroke-opacity="0.78" stroke-width="1.6"/>
      </g>`;
      parts.push(mirrorPair(t5Half, 'eq-kb-orbit-layer', 'orbit-shadow-t5'));
    }
  }
  return parts.join('');
}

function buildSkinWings(skin, tier, p, idPrefix) {
  const rim = tier >= 5 ? `url(#${idPrefix}-t5)` : p.primary;
  if (skin === 'tactical') {
    // Chamfered military-industrial bolted wing plates with copper louver vents (built as left half, mirrored across x=150)
    const leftHalf = `
      <polygon points="104,50 64,46 56,56 64,66 56,76 66,84 104,80" fill="${p.backing}" stroke="${rim}" stroke-width="1.8"/>
      <path d="M96 56H68M94 66H64M96 76H70" stroke="${p.secondary}" stroke-width="1.9" stroke-linecap="square"/>
      <circle cx="100" cy="54" r="1.7" fill="${p.bodyLight}"/><circle cx="100" cy="76" r="1.7" fill="${p.bodyLight}"/>
      ${tier >= 2 ? `
        <polygon points="62,48 34,39 44,55 32,63 58,64" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.5"/>
        <path d="M58 53L41 47" stroke="${p.edge}" stroke-width="1.3" stroke-opacity="0.85"/>` : ''}
      ${tier >= 3 ? `
        <polygon points="60,69 36,74 48,86 68,84" fill="${p.backingDeep}" stroke="${p.tertiary}" stroke-width="1.35"/>` : ''}
      ${tier >= 4 ? `
        <polygon points="44,41 14,28 32,48 20,56 46,56" fill="${p.backing}" stroke="${rim}" stroke-width="1.6"/>
        <path d="M40 44L22 36" stroke="${p.edge}" stroke-width="1.4"/>` : ''}
      ${tier >= 5 ? `
        <polygon points="44,80 18,90 36,99 66,89" fill="${p.backingDeep}" stroke="url(#${idPrefix}-t5)" stroke-width="1.5"/>` : ''}`;
    return mirrorPair(leftHalf, 'eq-kb-wings', `wings-tactical-t${tier}`);
  }

  if (skin === 'luminous') {
    // Detached floating split-shell pearl ceramic feathers + sapphire energy arcs
    const leftHalf = `
      <polygon points="103,49 62,36 74,54 54,60 98,63" fill="${p.bodyLight}" fill-opacity="0.16" stroke="${rim}" stroke-width="1.75"/>
      <polygon points="100,69 64,73 78,84 104,80" fill="${p.backing}" stroke="${p.secondary}" stroke-width="1.4"/>
      <path d="M98 53L69 43" stroke="${p.edge}" stroke-width="1.5" stroke-opacity="0.92"/>
      <polygon points="56,66 49,62 42,66 49,70" fill="${p.primary}" fill-opacity="0.9"/>
      ${tier >= 2 ? `
        <polygon points="68,38 30,24 52,46 34,53 68,54" fill="${p.backing}" stroke="${p.primary}" stroke-width="1.55"/>
        <path d="M62 42L39 32" stroke="${p.edge}" stroke-width="1.25" stroke-opacity="0.86"/>` : ''}
      ${tier >= 3 ? `
        <polygon points="68,74 36,78 52,89 76,84" fill="${p.backingDeep}" stroke="${p.primary}" stroke-width="1.35"/>` : ''}
      ${tier >= 4 ? `
        <polygon points="44,30 10,16 34,40 16,46 46,48" fill="${p.bodyLight}" fill-opacity="0.18" stroke="${rim}" stroke-width="1.6"/>
        <polygon points="24,62 16,58 10,62 16,66" fill="${p.edge}"/>` : ''}
      ${tier >= 5 ? `
        <polygon points="52,85 20,97 44,104 78,92" fill="${p.backingDeep}" stroke="url(#${idPrefix}-t5)" stroke-width="1.5"/>` : ''}`;
    return mirrorPair(leftHalf, 'eq-kb-wings', `wings-luminous-t${tier}`);
  }

  // Shadow: jagged reverse-swept stealth predator talon wings with blazing crimson slits
  const leftHalf = `
    <polygon points="104,48 56,30 72,50 48,54 66,64 52,72 98,74" fill="${p.backing}" stroke="${rim}" stroke-width="1.85"/>
    <polygon points="100,76 62,84 74,93 108,85" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.45"/>
    <path d="M96 54L65 40M92 64L59 60" stroke="${p.primary}" stroke-width="1.75"/>
    <path d="M94 52L70 41" stroke="${p.edge}" stroke-width="0.9" stroke-opacity="0.85"/>
    ${tier >= 2 ? `
      <polygon points="62,36 26,20 46,44 28,48 56,56" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.55"/>` : ''}
    ${tier >= 3 ? `
      <polygon points="56,66 28,74 44,82 34,90 66,84" fill="${p.backingDeep}" stroke="${p.tertiary}" stroke-width="1.4"/>` : ''}
    ${tier >= 4 ? `
      <polygon points="40,28 8,12 30,38 14,44 42,48" fill="${p.backing}" stroke="${rim}" stroke-width="1.65"/>
      <path d="M34 30L16 19" stroke="${p.edge}" stroke-width="1.2"/>` : ''}
    ${tier >= 5 ? `
      <polygon points="48,86 16,100 42,106 78,94" fill="${p.backingDeep}" stroke="url(#${idPrefix}-t5)" stroke-width="1.55"/>` : ''}`;
  return mirrorPair(leftHalf, 'eq-kb-wings', `wings-shadow-t${tier}`);
}

function buildSkinCrest(skin, weapon, tier, headshot, p, idPrefix) {
  const rim = headshot ? HEADSHOT_COLORS.crimson : (tier >= 5 ? `url(#${idPrefix}-t5)` : p.primary);
  const wScale = weapon === 'sniper' ? 1.14 : weapon === 'knife' ? 0.92 : 1.04;

  if (skin === 'tactical') {
    const rx = 46 * wScale;
    const rxIn = 39 * wScale;
    const xL = (150 - rx).toFixed(1);
    const xR = (150 + rx).toFixed(1);
    const xL2 = (150 - 34 * wScale).toFixed(1);
    const xR2 = (150 + 34 * wScale).toFixed(1);
    const leftDet = `
      <path d="M${xL2} 31h-7v7M${xL2} 101h-7v-7" stroke="${p.secondary}" stroke-width="2" fill="none"/>
      <circle cx="${(150 - rx + 9).toFixed(1)}" cy="43" r="1.8" fill="${p.primary}"/>
      <circle cx="${(150 - rx + 9).toFixed(1)}" cy="89" r="1.8" fill="${p.primary}"/>`;
    return `<g class="eq-kb-crest eq-kb-shield" data-part="crest-tactical">
      <polygon points="${xL2},26 ${xR2},26 ${xR},40 ${xR},92 ${xR2},106 ${xL2},106 ${xL},92 ${xL},40"
        fill="url(#${idPrefix}-bg)" stroke="${rim}" stroke-width="${tier >= 4 ? '2.6' : '2.2'}"/>
      <polygon points="${(150 - 30 * wScale).toFixed(1)},32 ${(150 + 30 * wScale).toFixed(1)},32 ${(150 + rxIn).toFixed(1)},44 ${(150 + rxIn).toFixed(1)},88 ${(150 + 30 * wScale).toFixed(1)},100 ${(150 - 30 * wScale).toFixed(1)},100 ${(150 - rxIn).toFixed(1)},88 ${(150 - rxIn).toFixed(1)},44"
        fill="none" stroke="${p.bodyLight}" stroke-opacity="0.34" stroke-width="1.2"/>
      <rect x="134" y="24" width="32" height="3.2" fill="${p.secondary}"/>
      <rect x="134" y="104.8" width="32" height="3.2" fill="${p.secondary}"/>
      ${mirrorPair(leftDet)}
    </g>`;
  }

  if (skin === 'luminous') {
    const rOuter = 44 * wScale;
    const xL = (150 - rOuter).toFixed(1);
    const xR = (150 + rOuter).toFixed(1);
    const xL2 = (150 - rOuter * 0.62).toFixed(1);
    const xR2 = (150 + rOuter * 0.62).toFixed(1);
    const leftDet = `
      <path d="M${(150 - rOuter + 5).toFixed(1)},44 L${(150 - rOuter - 2).toFixed(1)},66 L${(150 - rOuter + 5).toFixed(1)},88"
        stroke="${p.primary}" stroke-width="2.2" fill="none"/>
      <polyline points="150,29 ${(150 - rOuter * 0.52).toFixed(1)},39 ${(150 - rOuter * 0.84).toFixed(1)},66 ${(150 - rOuter * 0.52).toFixed(1)},93 150,103"
        fill="none" stroke="${p.edge}" stroke-opacity="0.45" stroke-width="1.15" stroke-dasharray="16 6"/>`;
    return `<g class="eq-kb-crest eq-kb-shield" data-part="crest-luminous">
      <polygon points="150,21 ${xR2},32 ${xR},66 ${xR2},100 150,111 ${xL2},100 ${xL},66 ${xL2},32"
        fill="url(#${idPrefix}-bg)" stroke="${rim}" stroke-width="${tier >= 4 ? '2.5' : '2.1'}"/>
      <path d="M126,27 L150,18 L174,27" stroke="${p.bodyLight}" stroke-width="3.2" stroke-linecap="round" fill="none"/>
      <path d="M126,105 L150,114 L174,105" stroke="${p.bodyLight}" stroke-width="3.2" stroke-linecap="round" fill="none"/>
      ${mirrorPair(leftDet)}
    </g>`;
  }

  // Shadow: 16-vertex chamfered stealth carbon prism + symmetrical crimson thermal fang edges
  const prismOuter = buildChamferedPrism(150, 66, 48 * wScale, 43);
  const prismInner = buildChamferedPrism(150, 66, 40 * wScale, 35);
  const leftDet = `<path d="M116 32l-9 7M116 100l-9-7" stroke="${p.primary}" stroke-width="2" stroke-linecap="square"/>`;
  return `<g class="eq-kb-crest eq-kb-shield" data-part="crest-shadow">
    <polygon points="${prismOuter}" fill="url(#${idPrefix}-bg)" stroke="${rim}" stroke-width="${tier >= 4 ? '2.6' : '2.2'}"/>
    <polygon points="${prismInner}" fill="none" stroke="${p.secondary}" stroke-opacity="0.65" stroke-width="1.35"/>
    <polygon points="150,16 158,28 150,25 142,28" fill="${p.primary}" stroke="${p.edge}" stroke-width="0.9"/>
    <polygon points="150,116 157,104 150,107 143,104" fill="${p.primary}" stroke="${p.edge}" stroke-width="0.9"/>
    ${mirrorPair(leftDet)}
  </g>`;
}

// ---------------------------------------------------------------------------
// Layer 2: 9 Handcrafted STRICTLY SYMMETRICAL Weapon × Skin Centerpieces
// ---------------------------------------------------------------------------

function buildKnifeCenterpiece(skin, p, idPrefix) {
  // Strictly symmetrical vertical fanned balisong centered on x = 150:
  // - Double-edged vertical spear/dagger blade pointing straight UP (y: 65 -> 9)
  // - Left & right handles mirrored via mirrorPair around pivot (150, 66), snapping outward identically!
  let bladeSvg = '';
  let handleHalfSvg = '';
  let pivotSvg = '';
  let accentHalfSvg = '';

  if (skin === 'tactical') {
    // M390 brushed double-edged symmetrical spear-point blade + centered 4-segment molten-gold fuller
    const bladeBevelHalf = `
      <polygon points="150,10 142.2,24 140.8,58 150,65 150,62 145.6,55 146.5,27" fill="${p.bodyLight}" fill-opacity="0.94"/>
      <polygon points="150,10 146.5,27 145.6,55 150,62" fill="${p.bodyMid}" fill-opacity="0.92"/>
      <path d="M150,11 L142.5,24.5 L141.3,57" stroke="#ffffff" stroke-width="1.3" fill="none"/>`;
    bladeSvg = `<g class="eq-kb-knife-blade" data-part="knife-blade-tactical">
      <polygon points="150,10 157.8,24 159.2,58 150,65 140.8,58 142.2,24"
        fill="url(#${idPrefix}-metal)" stroke="#090d12" stroke-width="1.8" stroke-linejoin="miter"/>
      ${mirrorPair(bladeBevelHalf)}
      <!-- Centered 4-segment recessed molten-gold fuller groove -->
      <rect x="148.3" y="25" width="3.4" height="5.5" rx="0.6" fill="${p.primary}" stroke="#090d12" stroke-width="0.5"/>
      <rect x="148.3" y="33" width="3.4" height="5.5" rx="0.6" fill="${p.primary}" stroke="#090d12" stroke-width="0.5"/>
      <rect x="148.3" y="41" width="3.4" height="5.5" rx="0.6" fill="${p.primary}" stroke="#090d12" stroke-width="0.5"/>
      <rect x="148.3" y="49" width="3.4" height="5.5" rx="0.6" fill="${p.secondary}" stroke="#090d12" stroke-width="0.5"/>
    </g>`;

    // CNC gunmetal carbon handle (left half, mirrored identically to right)
    handleHalfSvg = `<g class="eq-kb-knife-handle-anim" data-part="knife-handle-tactical">
      <polygon points="145,65 150.5,70.5 106,108 97,105 96,97.5 139,62.5"
        fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.5" stroke-linejoin="miter"/>
      <polygon points="143,66 136,72 132,68 139,63" fill="${p.bodyLight}"/>
      <polygon points="106,108 97,105 96,97.5 103.5,99" fill="${p.secondary}"/>
      <circle cx="131" cy="77" r="2.7" fill="#090e14" stroke="${p.primary}" stroke-width="1.15"/>
      <circle cx="120.5" cy="85.8" r="2.7" fill="#090e14" stroke="${p.primary}" stroke-width="1.15"/>
      <circle cx="110" cy="94.5" r="2.7" fill="#090e14" stroke="${p.primary}" stroke-width="1.15"/>
    </g>`;

    pivotSvg = `<g class="eq-kb-knife-pivot" data-part="knife-pivot-tactical">
      <polygon points="${buildRegularPolygon(150, 66, 9.8, 6, 30)}" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="2"/>
      <polygon points="${buildRegularPolygon(150, 66, 4.9, 6, 30)}" fill="${p.primary}" stroke="${p.edge}" stroke-width="0.9"/>
    </g>`;

    accentHalfSvg = `
      <path d="M128,44 L118,52 L118,62" stroke="${p.tertiary}" stroke-width="1.7" fill="none"/>
      <rect x="115.5" y="61" width="5" height="3" fill="${p.primary}"/>`;
  } else if (skin === 'luminous') {
    // Symmetrical split-core ice-blue plasma energy blade with glowing centerline
    const splitWingHalf = `
      <polygon points="147.8,14 140.5,27 142,59 147.5,63.5 147.2,57 145.6,28"
        fill="${p.bodyLight}" stroke="#051326" stroke-width="1.5" stroke-linejoin="miter"/>
      <path d="M147.6,15 L140.8,27.2 L142.2,58.5" stroke="${p.primary}" stroke-width="1.6" fill="none"/>
      <path d="M146.5,24 L144.2,29 L145,55" stroke="#ffffff" stroke-width="0.9" fill="none"/>`;
    bladeSvg = `<g class="eq-kb-knife-blade" data-part="knife-blade-luminous">
      <!-- Glowing split-core plasma energy spine centered on x = 150 -->
      <polygon points="150,8 154.2,24 153.2,61 150,65 146.8,61 145.8,24" fill="${p.primary}" fill-opacity="0.88"/>
      <polygon points="150,11 152,25 151.4,59 150,63 148.6,59 148,25" fill="#ffffff"/>
      ${mirrorPair(splitWingHalf)}
      <polygon points="150,8 152.8,14 150,18 147.2,14" fill="#ffffff" stroke="${p.primary}" stroke-width="0.8"/>
    </g>`;

    // Pearl-white floating split-shell ceramic handles
    handleHalfSvg = `<g class="eq-kb-knife-handle-anim" data-part="knife-handle-luminous">
      <polygon points="145,65 150.5,70.5 103.5,109 93.5,104 96.5,95 139,62"
        fill="${p.bodyLight}" stroke="${p.secondary}" stroke-width="1.5"/>
      <path d="M139,71 L104,100" stroke="${p.bodyDark}" stroke-width="4.4" stroke-linecap="round"/>
      <path d="M138,71.8 L105,99.2" stroke="${p.primary}" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M134,75 L112,93.5" stroke="#ffffff" stroke-width="0.95" stroke-linecap="round"/>
    </g>`;

    pivotSvg = `<g class="eq-kb-knife-pivot" data-part="knife-pivot-luminous">
      <circle cx="150" cy="66" r="11.8" fill="${p.backingDeep}" stroke="${p.bodyLight}" stroke-width="2.4"/>
      <circle cx="150" cy="66" r="8.2" fill="none" stroke="${p.primary}" stroke-width="2"/>
      <circle cx="150" cy="66" r="3.4" fill="#ffffff"/>
    </g>`;

    accentHalfSvg = `
      <path d="M126,38 A28,28 0 0,0 121,64" stroke="${p.primary}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <polygon points="122,33 127,36 122,39 117,36" fill="#ffffff"/>`;
  } else {
    // Shadow: Symmetrical obsidian Damascus twin-barbed dagger blade with mirrored serrated edges & crimson center blood-vein
    const barbedEdgeHalf = `
      <path d="M150,9 L144.5,19 L139,25 L143.5,31 L138.5,37 L143.5,43 L139.5,49 L143,58 L150,65"
        fill="${p.bodyDark}" stroke="#060205" stroke-width="1.6" stroke-linejoin="miter"/>
      <path d="M150,9 L144.5,19 L139,25 L143.5,31 L138.5,37 L143.5,43 L139.5,49 L143,58"
        stroke="${p.primary}" stroke-width="2.1" fill="none" stroke-linejoin="miter"/>
      <path d="M150,11 L145,19.5 L140.5,25" stroke="${p.edge}" stroke-width="0.9" fill="none"/>
      <!-- Symmetrical Damascus chevron wave etchings -->
      <path d="M150,23 L144,27M150,33 L143,38M150,43 L143,48M150,53 L144,57"
        stroke="${p.bodyLight}" stroke-opacity="0.72" stroke-width="1.1" fill="none"/>`;
    bladeSvg = `<g class="eq-kb-knife-blade" data-part="knife-blade-shadow">
      ${mirrorPair(barbedEdgeHalf)}
      <!-- Centered blazing crimson blood-vein core -->
      <path d="M150,15 L150,58" stroke="${p.primary}" stroke-width="3" stroke-linecap="round"/>
      <path d="M150,17 L150,55" stroke="${p.edge}" stroke-width="1.15" stroke-linecap="round"/>
    </g>`;

    // Mirrored faceted stealth-carbon hooked predator talon handles + crimson thermal notches
    handleHalfSvg = `<g class="eq-kb-knife-handle-anim" data-part="knife-handle-shadow">
      <polygon points="145,65 150.5,70.5 106,107 91.5,107 99.5,98 93.5,95 139,62"
        fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.6" stroke-linejoin="miter"/>
      <path d="M140,68 L104,97" stroke="${p.secondary}" stroke-width="2.4"/>
      <path d="M137,74 L108,97" stroke="${p.primary}" stroke-width="1.65"/>
      <path d="M128,74 L125,79M118,82 L115,87" stroke="${p.edge}" stroke-width="1.1"/>
      <polygon points="91.5,107 99.5,98 106,107" fill="${p.primary}"/>
    </g>`;

    pivotSvg = `<g class="eq-kb-knife-pivot" data-part="knife-pivot-shadow">
      <polygon points="${buildRegularPolygon(150, 66, 10, 6, 0)}" fill="#0e050a" stroke="${p.primary}" stroke-width="2"/>
      <polygon points="150,60 155,66 150,72 145,66" fill="${p.primary}" stroke="#ffffff" stroke-width="0.9"/>
    </g>`;

    accentHalfSvg = `
      <polygon points="131,26 116,46 125,52 135,34" fill="${p.primary}" fill-opacity="0.28" stroke="${p.primary}" stroke-width="1.3"/>`;
  }

  return `<g class="eq-kb-weapon eq-kb-weapon-knife" data-part="weapon-knife-${skin}">
    ${mirrorPair(accentHalfSvg, 'eq-kb-skin-accent', `accent-knife-${skin}`)}
    ${mirrorPair(handleHalfSvg, 'eq-kb-knife-handles', `knife-handles-${skin}`)}
    ${bladeSvg}
    ${pivotSvg}
  </g>`;
}

function buildRifleSingleGeometry(skin, p) {
  // Single crisp EQ-17 assault rifle drawn horizontally around (150, 66), x: 74..234, y: 47..86.
  // Rotated -30deg around (150, 66) and mirrored identically across x = 150 so two rifles cross in an X,
  // with clean daylight between mag/optic/stock and a symmetrical armored crest locking the crossing!
  if (skin === 'tactical') {
    return `
      <!-- Tactical carbine buttstock -->
      <polygon points="74,60 108,58 112,68 96,71 78,78 74,75" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.35"/>
      <rect x="78" y="63" width="20" height="3.5" fill="${p.bodyMid}"/>
      <!-- Pistol grip -->
      <polygon points="116,71 125,71 120,88 111,86" fill="${p.bodyDark}" stroke="${p.bodyMid}" stroke-width="1.25"/>
      <!-- Forward curved tactical magazine (positioned cleanly outside center crossing) -->
      <polygon points="174,71 186,71 190,86 179,87" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.35"/>
      <path d="M178,74 L182,84M183,74 L186.5,84" stroke="${p.secondary}" stroke-width="1.3"/>
      <!-- CNC Gunmetal lower receiver + warm ceramic upper receiver -->
      <polygon points="108,65 186,65 184,73 116,73 108,69" fill="${p.bodyMid}" stroke="#0a0f15" stroke-width="1.4"/>
      <polygon points="106,57 186,57 188,65 108,65" fill="${p.bodyLight}" stroke="#0a0f15" stroke-width="1.4"/>
      <g class="eq-kb-skin-accent" data-part="rifle-tactical-gold-pips">
        <rect x="115" y="67.5" width="4" height="2.6" fill="${p.primary}"/>
        <rect x="122" y="67.5" width="4" height="2.6" fill="${p.primary}"/>
        <rect x="169" y="67.5" width="4" height="2.6" fill="${p.primary}"/>
        <rect x="176" y="67.5" width="4" height="2.6" fill="${p.primary}"/>
      </g>
      <!-- Open anodized copper heat-cage handguard -->
      <polygon points="186,57.5 218,57.5 216,70 186,70" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.6"/>
      <path d="M192,59v9.5M199,59v9.5M206,59v9.5M213,59v9.5" stroke="${p.secondary}" stroke-width="1.9"/>
      <line x1="187" y1="63.8" x2="216" y2="63.8" stroke="${p.primary}" stroke-width="2.2"/>
      <!-- Barrel + slotted compensator -->
      <rect x="217" y="61" width="11" height="4.6" fill="${p.bodyMid}" stroke="#090d12" stroke-width="1.1"/>
      <polygon points="227,59 236,60 236,66.5 227,67.5" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.25"/>
      <path d="M230.5,60.5v5.5M233.5,60.5v5.5" stroke="${p.primary}" stroke-width="1.1"/>
      <!-- Forward hooded holo optic with emerald-cyan dot -->
      <polygon points="164,57 167,48 187,48 190,57" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.35"/>
      <rect x="169" y="50.5" width="16" height="4.8" fill="#0d2624" stroke="${p.tertiary}" stroke-width="0.9"/>
      <circle cx="177" cy="52.9" r="1.6" fill="${p.tertiary}"/>`;
  }

  if (skin === 'luminous') {
    return `
      <!-- Sculpted pearl-white split stock -->
      <polygon points="73,59 109,57 112,67 96,71 77,78 72,73" fill="${p.bodyLight}" stroke="${p.secondary}" stroke-width="1.4"/>
      <path d="M79,66.5 L104,63" stroke="${p.primary}" stroke-width="1.9" stroke-linecap="round"/>
      <!-- Pistol grip -->
      <polygon points="116,71 125,71 120,88 111,86" fill="${p.bodyDark}" stroke="${p.bodyMid}" stroke-width="1.2"/>
      <!-- Sapphire translucent glowing crystal magazine -->
      <polygon points="174,70 186,70 190,86 178,87" fill="${p.primary}" fill-opacity="0.38" stroke="${p.primary}" stroke-width="1.6"/>
      <path d="M178,73 L182,84M183,73 L186.5,84" stroke="#ffffff" stroke-width="1.25" stroke-opacity="0.92"/>
      <!-- Pearl split-shell body + glowing ice-blue plasma channel -->
      <polygon points="107,56 212,56 207,71 110,71" fill="${p.bodyLight}" stroke="#06162c" stroke-width="1.55"/>
      <polygon points="112,66 206,66 203,71 114,71" fill="${p.bodyDark}"/>
      <path d="M110,63.5 L208,63.5" stroke="${p.primary}" stroke-width="2.5"/>
      <path d="M114,63.5 L204,63.5" stroke="#ffffff" stroke-width="0.95"/>
      <!-- Angled cyan plasma intake louvers -->
      <g class="eq-kb-skin-accent" data-part="rifle-luminous-louvers">
        <polygon points="184,58 189,58 186,62.5 181,62.5" fill="${p.primary}"/>
        <polygon points="193,58 198,58 195,62.5 190,62.5" fill="${p.primary}"/>
        <polygon points="202,58 207,58 204,62.5 199,62.5" fill="${p.primary}"/>
      </g>
      <!-- Plasma barrel + TWIN floating muzzle accelerator rings -->
      <rect x="208" y="61" width="27" height="4.6" rx="1.5" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.2"/>
      <line x1="210" y1="63.3" x2="234" y2="63.3" stroke="#ffffff" stroke-width="1.4"/>
      <ellipse cx="218" cy="63.3" rx="3" ry="7.8" fill="none" stroke="${p.primary}" stroke-width="2"/>
      <ellipse cx="218" cy="63.3" rx="3" ry="7.8" fill="none" stroke="#ffffff" stroke-width="0.8"/>
      <ellipse cx="229" cy="63.3" rx="2.7" ry="6.8" fill="none" stroke="${p.primary}" stroke-width="1.9"/>
      <ellipse cx="229" cy="63.3" rx="2.7" ry="6.8" fill="none" stroke="#ffffff" stroke-width="0.75"/>
      <!-- Sapphire twin-wing holo sight -->
      <polygon points="164,56 170,46.5 176,50.5 174,56" fill="${p.bodyLight}" stroke="${p.secondary}" stroke-width="1.2"/>
      <polygon points="192,56 186,46.5 180,50.5 182,56" fill="${p.bodyLight}" stroke="${p.secondary}" stroke-width="1.2"/>
      <polygon points="178,47 182,51.5 178,56 174,51.5" fill="${p.primary}" fill-opacity="0.5" stroke="#ffffff" stroke-width="1.1"/>`;
  }

  // Shadow: Unmistakable compact BULLPUP carbon electromagnetic rifle (REAR magazine behind pistol grip!)
  return `
    <!-- Rear BULLPUP magazine tucked behind pistol grip! -->
    <polygon points="94,71 107,71 111,90 98,91" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.45"/>
    <line x1="100" y1="74" x2="103.5" y2="87.5" stroke="${p.primary}" stroke-width="1.8"/>
    <!-- Forward bullpup pistol grip + trigger guard -->
    <polygon points="122,71 131,71 126,87 118,85.5" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.3"/>
    <!-- Compact faceted stealth-carbon bullpup monolith chassis -->
    <polygon points="80,59 92,56 208,56 218,62 214,72 84,72 78,66"
      fill="${p.bodyMid}" stroke="#060205" stroke-width="1.7"/>
    <polygon points="84,60 120,58 115,69 82,69" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-opacity="0.55" stroke-width="1"/>
    <!-- Anodized crimson-bronze side electromagnetic accelerator window -->
    <g class="eq-kb-skin-accent" data-part="rifle-shadow-accel-window">
      <polygon points="168,59 208,59 205,68 166,68" fill="#0d0409" stroke="${p.secondary}" stroke-width="1.65"/>
      <line x1="169" y1="63.5" x2="204" y2="63.5" stroke="${p.primary}" stroke-width="2.8"/>
      <line x1="171" y1="63.5" x2="202" y2="63.5" stroke="${p.edge}" stroke-width="0.95"/>
      <path d="M178,60v7M188,60v7M198,60v7" stroke="${p.secondary}" stroke-width="1.3"/>
    </g>
    <!-- Under-barrel crimson laser module -->
    <polygon points="186,72 208,72 205,78.5 188,78.5" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.2"/>
    <circle cx="204.5" cy="75.2" r="1.5" fill="${p.primary}"/>
    <!-- Heavy polygonal stealth muzzle brake -->
    <polygon points="215,60 234,59 238,63.5 234,68 215,67" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.45"/>
    <path d="M222,61 L225.5,66M229,61 L232.5,66" stroke="${p.primary}" stroke-width="1.35"/>
    <!-- Angular crimson prism sight -->
    <polygon points="164,56 170,47 188,47 193,56" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.45"/>
    <polygon points="172,49.5 185,49.5 182.5,54.5 170.5,54.5" fill="${p.primary}" fill-opacity="0.42" stroke="${p.edge}" stroke-width="0.95"/>`;
}

function buildRifleCoreCrest(skin, p, idPrefix) {
  // Centered symmetrical armored locking crest covering the exact X-crossing diamond (x: 130..170, y: 50..82)
  // so there is ZERO Z-order overlap asymmetry at (150, 66) while amplifying skin identity!
  if (skin === 'tactical') {
    return `<g class="eq-kb-rifle-core" data-part="rifle-core-tactical">
      <polygon points="139,49 161,49 172,60 172,72 161,83 139,83 128,72 128,60"
        fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="2"/>
      <polygon points="142,53 158,53 167,62 167,70 158,79 142,79 133,70 133,62"
        fill="${p.backing}" stroke="${p.bodyLight}" stroke-width="1.2"/>
      <!-- Centered tactical double-chevron armor inlay -->
      <polyline points="140,63 150,55 160,63" fill="none" stroke="${p.primary}" stroke-width="2.3" stroke-linecap="square"/>
      <polyline points="140,71 150,63 160,71" fill="none" stroke="${p.tertiary}" stroke-width="2" stroke-linecap="square"/>
      <rect x="145" y="74" width="10" height="2.4" fill="${p.secondary}"/>
      <circle cx="135" cy="66" r="1.6" fill="${p.secondary}"/>
      <circle cx="165" cy="66" r="1.6" fill="${p.secondary}"/>
    </g>`;
  }

  if (skin === 'luminous') {
    return `<g class="eq-kb-rifle-core" data-part="rifle-core-luminous">
      <polygon points="150,45 173,66 150,87 127,66"
        fill="${p.backingDeep}" stroke="${p.bodyLight}" stroke-width="2.1"/>
      <polygon points="150,50 167,66 150,82 133,66"
        fill="${p.primary}" fill-opacity="0.22" stroke="${p.primary}" stroke-width="1.7"/>
      <polygon points="150,56 159,66 150,76 141,66"
        fill="url(#${idPrefix}-metal)" stroke="#ffffff" stroke-width="1.1"/>
      <circle cx="150" cy="66" r="3" fill="#ffffff"/>
      <path d="M135,51 L150,42 L165,51M135,81 L150,90 L165,81" stroke="${p.primary}" stroke-width="1.5" fill="none"/>
    </g>`;
  }

  // Shadow: jagged obsidian stealth-carbon predator crest with blazing crimson core slit
  return `<g class="eq-kb-rifle-core" data-part="rifle-core-shadow">
    <polygon points="150,46 164,53 173,66 164,79 150,86 136,79 127,66 136,53"
      fill="#0d0409" stroke="${p.primary}" stroke-width="2.1"/>
    <polygon points="150,51 160,57 166,66 160,75 150,81 140,75 134,66 140,57"
      fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.35"/>
    <polygon points="150,54 155.5,66 150,78 144.5,66" fill="${p.primary}" stroke="${p.edge}" stroke-width="0.9"/>
    <line x1="150" y1="57" x2="150" y2="75" stroke="#ffffff" stroke-width="1.2"/>
    <path d="M136,66h5M159,66h5" stroke="${p.primary}" stroke-width="1.8"/>
  </g>`;
}

function buildRifleCenterpiece(skin, p, idPrefix) {
  // Symmetrical X-crossed twin EQ-17 assault rifles (`⚔`) + armored core crest!
  const rifleHalf = `<g class="eq-kb-weapon-body eq-kb-rifle-half-anim">
    <g transform="rotate(-30 150 66)">
      ${buildRifleSingleGeometry(skin, p)}
    </g>
  </g>`;

  return `<g class="eq-kb-weapon eq-kb-weapon-rifle" data-part="weapon-rifle-${skin}">
    ${mirrorPair(rifleHalf, 'eq-kb-rifle-crossed', `rifle-crossed-${skin}`)}
    ${buildRifleCoreCrest(skin, p, idPrefix)}
  </g>`;
}

function buildSniperCenterpiece(skin, p, idPrefix) {
  // Giant Central Precision Optical Scope / Crosshair Lens at (150, 66)
  // flanked LEFT & RIGHT by ultra-wide symmetrically mirrored horizontal NT-90 twin-rail barrels!
  let reticleSvg = '';
  let leftRailSvg = '';
  let centerScopeSvg = '';

  if (skin === 'tactical') {
    // Machined tactical rangefinder reticle + vertical elevation needles
    const retHalf = `
      <path d="${buildArcPath(150, 66, 36, -68, -18)}" stroke="${p.tertiary}" stroke-opacity="0.74" stroke-width="1.7"/>
      <path d="${buildArcPath(150, 66, 36, 18, 68)}" stroke="${p.tertiary}" stroke-opacity="0.74" stroke-width="1.7"/>
      <path d="M110,66h12" stroke="${p.tertiary}" stroke-width="1.8"/>`;
    reticleSvg = `<g class="eq-kb-sniper-reticle" data-part="sniper-reticle-tactical">
      ${mirrorPair(retHalf)}
      <path d="M150,13v17M150,102v17" stroke="${p.tertiary}" stroke-width="2" stroke-linecap="square"/>
      <path d="M144,21h12M146,26h8M144,111h12M146,106h8" stroke="${p.primary}" stroke-width="1.4"/>
    </g>`;

    // Left horizontal split twin-rail barrel (x: 18..126) with 3 exposed copper induction coils -> mirrored to right (3+3 = 6 coils!)
    leftRailSvg = `<g class="eq-kb-weapon-body eq-kb-sniper-rail-anim" data-part="sniper-rail-tactical">
      <!-- Split upper & lower tungsten electromagnetic rails -->
      <rect x="42" y="57" width="84" height="4.4" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.1"/>
      <rect x="42" y="70.6" width="84" height="4.4" fill="${p.bodyDark}" stroke="${p.bodyLight}" stroke-width="1.1"/>
      <!-- Inner emerald-cyan & white electromagnetic rail core -->
      <line x1="28" y1="66" x2="126" y2="66" stroke="${p.tertiary}" stroke-width="3.6"/>
      <line x1="30" y1="66" x2="125" y2="66" stroke="#ffffff" stroke-width="1.2"/>
      <!-- 3 mirrored anodized copper induction coils per side -->
      <g class="eq-kb-skin-accent eq-kb-sniper-rings" data-part="sniper-tactical-coils">
        <rect x="54" y="55" width="7.5" height="22" rx="1.2" fill="${p.secondary}" stroke="#0a0f15" stroke-width="1"/>
        <line x1="57.7" y1="56.5" x2="57.7" y2="75.5" stroke="${p.primary}" stroke-width="1.2"/>
        <rect x="74" y="55" width="7.5" height="22" rx="1.2" fill="${p.secondary}" stroke="#0a0f15" stroke-width="1"/>
        <line x1="77.7" y1="56.5" x2="77.7" y2="75.5" stroke="${p.primary}" stroke-width="1.2"/>
        <rect x="94" y="55" width="7.5" height="22" rx="1.2" fill="${p.secondary}" stroke="#0a0f15" stroke-width="1"/>
        <line x1="97.7" y1="56.5" x2="97.7" y2="75.5" stroke="${p.primary}" stroke-width="1.2"/>
      </g>
      <!-- Ceramic rail anchor collar -->
      <polygon points="108,56 126,54 126,78 108,76" fill="${p.bodyLight}" stroke="#0a0f15" stroke-width="1.4"/>
      <rect x="112" y="62.5" width="10" height="7" fill="${p.bodyMid}" stroke="${p.primary}" stroke-width="1"/>
      <!-- Heavy chamfered dual-port muzzle brake -->
      <polygon points="44,57.5 22,59 18,66 22,73 44,74.5" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.5"/>
      <path d="M36,59.5v13M29,60.5v11" stroke="${p.primary}" stroke-width="1.4"/>
    </g>`;

    // Giant central octagonal CNC tungsten sniper scope housing + top/bottom turrets + mil-dot crosshair
    centerScopeSvg = `<g class="eq-kb-sniper-scope" data-part="sniper-scope-tactical">
      <!-- Top & bottom CNC copper elevation turrets -->
      <rect x="142" y="31" width="16" height="9" rx="1.5" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.5"/>
      <line x1="145" y1="35.5" x2="155" y2="35.5" stroke="${p.primary}" stroke-width="1.5"/>
      <rect x="142" y="92" width="16" height="9" rx="1.5" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.5"/>
      <line x1="145" y1="96.5" x2="155" y2="96.5" stroke="${p.primary}" stroke-width="1.5"/>
      <!-- Heavy octagonal tungsten-ceramic housing -->
      <polygon points="${buildRegularPolygon(150, 66, 27.5, 8, 22.5)}" fill="${p.bodyLight}" stroke="#0a0f15" stroke-width="1.9"/>
      <polygon points="${buildRegularPolygon(150, 66, 23, 8, 22.5)}" fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.5"/>
      <!-- Coated optical lens + precision mil-dot crosshair -->
      <circle cx="150" cy="66" r="18.5" fill="#081c1f" stroke="${p.tertiary}" stroke-width="1.7"/>
      <circle cx="150" cy="66" r="13.5" fill="none" stroke="${p.tertiary}" stroke-opacity="0.38" stroke-width="1"/>
      <path d="M132,66h12M156,66h12M150,48v12M150,72v12" stroke="${p.tertiary}" stroke-width="1.5"/>
      <path d="M140,63.5v5M160,63.5v5M147.5,56h5M147.5,76h5" stroke="${p.primary}" stroke-width="1.3"/>
      <circle cx="150" cy="66" r="2.6" fill="${p.primary}" stroke="#ffffff" stroke-width="0.9"/>
    </g>`;
  } else if (skin === 'luminous') {
    // Astral luminous halo reticle + diamond starlight needles
    const retHalf = `
      <path d="${buildArcPath(150, 66, 38, -72, -16)}" stroke="${p.primary}" stroke-opacity="0.82" stroke-width="1.7" stroke-linecap="round"/>
      <path d="${buildArcPath(150, 66, 38, 16, 72)}" stroke="${p.primary}" stroke-opacity="0.82" stroke-width="1.7" stroke-linecap="round"/>`;
    reticleSvg = `<g class="eq-kb-sniper-reticle" data-part="sniper-reticle-luminous">
      ${mirrorPair(retHalf)}
      <path d="M150,12v18M150,102v18" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
      <polygon points="150,16 154.5,24 150,29 145.5,24" fill="${p.primary}" stroke="#ffffff" stroke-width="0.8"/>
      <polygon points="150,116 154.5,108 150,103 145.5,108" fill="${p.primary}" stroke="#ffffff" stroke-width="0.8"/>
    </g>`;

    // Pearl-white floating magnetic wing-rails + 3+3 mirrored floating orbital accelerator rings
    leftRailSvg = `<g class="eq-kb-weapon-body eq-kb-sniper-rail-anim" data-part="sniper-rail-luminous">
      <!-- Tapered pearl-white split ceramic wing-rails -->
      <path d="M124,55.5 L24,60.5" stroke="${p.bodyLight}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M124,76.5 L34,71.5" stroke="${p.bodyLight}" stroke-width="2.8" stroke-linecap="round"/>
      <polygon points="104,56 126,53 122,79 104,76" fill="${p.bodyLight}" stroke="${p.secondary}" stroke-width="1.4"/>
      <!-- Blazing ice-blue & white plasma rail filament -->
      <line x1="16" y1="66" x2="124" y2="66" stroke="${p.primary}" stroke-width="3.5"/>
      <line x1="18" y1="66" x2="122" y2="66" stroke="#ffffff" stroke-width="1.35"/>
      <!-- 3 mirrored floating orbital accelerator rings per side (6 total!) -->
      <g class="eq-kb-skin-accent eq-kb-sniper-rings" data-part="sniper-luminous-3rings">
        <ellipse cx="96" cy="66" rx="4.2" ry="13.5" fill="none" stroke="${p.primary}" stroke-width="2.3"/>
        <ellipse cx="96" cy="66" rx="4.2" ry="13.5" fill="none" stroke="#ffffff" stroke-width="0.9"/>
        <ellipse cx="70" cy="66" rx="3.8" ry="11.5" fill="none" stroke="${p.primary}" stroke-width="2.1"/>
        <ellipse cx="70" cy="66" rx="3.8" ry="11.5" fill="none" stroke="#ffffff" stroke-width="0.85"/>
        <ellipse cx="45" cy="66" rx="3.4" ry="9.4" fill="none" stroke="${p.primary}" stroke-width="2"/>
        <ellipse cx="45" cy="66" rx="3.4" ry="9.4" fill="none" stroke="#ffffff" stroke-width="0.8"/>
      </g>
    </g>`;

    // Floating sapphire holographic prism optic lens + concentric halo ring + twin pearl cradles
    centerScopeSvg = `<g class="eq-kb-sniper-scope" data-part="sniper-scope-luminous">
      <!-- Detached pearl-white top & bottom cradle wings -->
      <path d="M134,37 L150,31 L166,37" stroke="${p.bodyLight}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
      <path d="M134,95 L150,101 L166,95" stroke="${p.bodyLight}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
      <!-- Floating orbital center halo ring -->
      <circle cx="150" cy="66" r="27" fill="${p.backingDeep}" stroke="${p.bodyLight}" stroke-width="2.3"/>
      <circle cx="150" cy="66" r="22.5" fill="none" stroke="${p.primary}" stroke-width="1.8"/>
      <!-- Sapphire holographic prism lens -->
      <polygon points="150,46 167,56 167,76 150,86 133,76 133,56"
        fill="${p.primary}" fill-opacity="0.22" stroke="#ffffff" stroke-width="1.5"/>
      <path d="M131,66h12M157,66h12M150,47v12M150,73v12" stroke="#ffffff" stroke-width="1.6"/>
      <polygon points="150,59 157,66 150,73 143,66" fill="${p.primary}" fill-opacity="0.65" stroke="#ffffff" stroke-width="1.2"/>
      <circle cx="150" cy="66" r="2.4" fill="#ffffff"/>
    </g>`;
  } else {
    // Shadow: 16-vertex stealth prism reticle + razor crimson vertical fang needles
    const retHalf = `
      <polyline points="122,40 112,53 112,79 122,92" fill="none" stroke="${p.primary}" stroke-opacity="0.82" stroke-width="1.7"/>
      <polyline points="128,48 119,66 128,84" fill="none" stroke="${p.secondary}" stroke-opacity="0.72" stroke-width="1.3"/>`;
    reticleSvg = `<g class="eq-kb-sniper-reticle" data-part="sniper-reticle-shadow">
      ${mirrorPair(retHalf)}
      <path d="M150,12v18M150,102v18" stroke="${p.primary}" stroke-width="2.1"/>
      <polygon points="150,15 155,23 150,21 145,23" fill="${p.edge}"/>
      <polygon points="150,117 155,109 150,111 145,109" fill="${p.edge}"/>
    </g>`;

    // Sleek serrated carbon-stealth suppressed rails + 2+2 mirrored pulse capacitors + 4+4 crimson exhaust vents
    leftRailSvg = `<g class="eq-kb-weapon-body eq-kb-sniper-rail-anim" data-part="sniper-rail-shadow">
      <!-- Monolithic faceted stealth-carbon suppressed barrel shroud -->
      <polygon points="124,55 30,58.5 16,66 30,73.5 124,77"
        fill="${p.bodyDark}" stroke="${p.secondary}" stroke-width="1.65"/>
      <!-- Crimson-bronze structural rib -->
      <line x1="34" y1="71.2" x2="122" y2="73.2" stroke="${p.secondary}" stroke-width="1.8"/>
      <!-- 2 mirrored exposed pulse-capacitor cells near scope junction (4 total!) -->
      <g class="eq-kb-skin-accent eq-kb-sniper-rings" data-part="sniper-shadow-capacitors">
        <rect x="104" y="61" width="12" height="8" rx="1.2" fill="#0d0409" stroke="${p.secondary}" stroke-width="1.25"/>
        <line x1="106.5" y1="65" x2="113.5" y2="65" stroke="${p.primary}" stroke-width="2.6"/>
        <rect x="88" y="61.5" width="12" height="7.5" rx="1.2" fill="#0d0409" stroke="${p.secondary}" stroke-width="1.25"/>
        <line x1="90.5" y1="65.2" x2="97.5" y2="65.2" stroke="${p.primary}" stroke-width="2.6"/>
      </g>
      <!-- 4 mirrored slanted crimson thermal exhaust vents (8 total!) -->
      <path d="M77,60.5 L72,68M65,61 L60,68M53,61.5 L48,68M41,62 L36,68"
        stroke="${p.primary}" stroke-width="2.5" stroke-linecap="square"/>
      <!-- Spear-tip stealth flash-hider chevron -->
      <path d="M32,63 L21,66 L32,69" stroke="${p.primary}" stroke-width="1.7" fill="none"/>
    </g>`;

    // Angular diamond crimson night-vision prism optic at center
    centerScopeSvg = `<g class="eq-kb-sniper-scope" data-part="sniper-scope-shadow">
      <!-- Top & bottom spiked carbon rangefinder turrets -->
      <polygon points="141,38 150,30 159,38" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.5"/>
      <polygon points="141,94 150,102 159,94" fill="${p.bodyDark}" stroke="${p.primary}" stroke-width="1.5"/>
      <!-- 16-vertex stealth carbon scope prism -->
      <polygon points="${buildChamferedPrism(150, 66, 28, 28)}" fill="${p.bodyMid}" stroke="${p.primary}" stroke-width="2"/>
      <!-- Angular diamond crimson night-vision prism lens -->
      <polygon points="150,43 173,66 150,89 127,66" fill="#1b050d" stroke="${p.secondary}" stroke-width="1.7"/>
      <polygon points="150,49 167,66 150,83 133,66" fill="none" stroke="${p.primary}" stroke-opacity="0.72" stroke-width="1.2"/>
      <!-- Razor predator crosshair -->
      <path d="M131,66h12M157,66h12M150,47v12M150,73v12" stroke="${p.primary}" stroke-width="1.8"/>
      <polygon points="150,61 155,66 150,71 145,66" fill="${p.primary}" stroke="${p.edge}" stroke-width="0.95"/>
    </g>`;
  }

  return `<g class="eq-kb-weapon eq-kb-weapon-sniper" data-part="weapon-sniper-${skin}">
    ${reticleSvg}
    ${mirrorPair(leftRailSvg, 'eq-kb-sniper-rails', `sniper-rails-${skin}`)}
    ${centerScopeSvg}
  </g>`;
}

// ---------------------------------------------------------------------------
// Layer 3: Strictly Symmetrical Weapon-Specific Impact VFX & Headshot Overlay
// ---------------------------------------------------------------------------

function buildWeaponImpactFx(weapon, skin, headshot, tier, p, idPrefix) {
  if (weapon === 'pistol') {
    const burst = `<g class="eq-kb-fx-rifle-muzzle"><path d="m98 62-9-7 2 6-13 2 13 2-2 6Z" fill="${headshot ? HEADSHOT_COLORS.gold : p.primary}" stroke="${p.edge}" stroke-width="1.1"/></g>`;
    return `<g class="eq-kb-impact-fx eq-kb-type-fx" data-part="fx-pistol">${mirrorPair(burst)}</g>`;
  }
  if (weapon === 'knife') {
    // Strictly symmetrical crossed `×` twin slash cuts intersecting squarely at (150, 66)!
    const slashHalf = `<g class="eq-kb-fx-knife-slash">
      <path d="M40,20 Q150,58 260,112 L250,117 Q148,66 34,27 Z" fill="url(#${idPrefix}-slash)"/>
      <path d="M48,23 Q150,60 252,111" stroke="#ffffff" stroke-width="2.1" fill="none" stroke-linecap="round"/>
    </g>`;
    const echoHalf = (headshot || tier >= 2)
      ? `<g class="eq-kb-fx-knife-slash-sub">
          <path d="M62,16 Q150,55 240,104 L233,108 Q148,62 56,22 Z" fill="${headshot ? HEADSHOT_COLORS.crimson : p.primary}" fill-opacity="0.78"/>
        </g>`
      : '';
    return `<g class="eq-kb-impact-fx eq-kb-type-fx eq-kb-fx-knife" data-part="fx-knife">
      ${mirrorPair(slashHalf, 'eq-kb-fx-knife-x')}
      ${echoHalf ? mirrorPair(echoHalf, 'eq-kb-fx-knife-x-sub') : ''}
    </g>`;
  }

  if (weapon === 'sniper') {
    // Massive symmetrical horizontal piercing railgun beam expanding equally left & right from x = 150!
    const tipColor = headshot ? HEADSHOT_COLORS.gold : p.primary;
    const arrowHalf = `<polygon points="26,56 4,66 26,76 20,66" fill="${tipColor}"/>`;
    return `<g class="eq-kb-impact-fx eq-kb-type-fx eq-kb-fx-sniper" data-part="fx-sniper">
      <g class="eq-kb-fx-sniper-beam">
        <rect x="4" y="61.5" width="292" height="9" fill="url(#${idPrefix}-beam)" fill-opacity="0.84"/>
        <rect x="14" y="64.6" width="272" height="2.8" fill="#ffffff"/>
        ${mirrorPair(arrowHalf)}
      </g>
    </g>`;
  }

  // Rifle: Symmetrical twin muzzle-flash chevrons erupting identically up-right AND up-left from both muzzles!
  const burstColor = headshot ? HEADSHOT_COLORS.gold : p.primary;
  const muzzleHalf = `<g transform="rotate(-30 150 66)">
    <g class="eq-kb-fx-rifle-muzzle">
      <polygon points="236,63 247,51 244.5,60.5 264,63 244.5,65.5 247,75" fill="#ffffff"/>
      <polygon points="238,63 251,54.5 247,62 271,63 247,64 251,71.5" fill="${burstColor}" fill-opacity="0.9"/>
      <polyline points="249,52 260,63 249,74" fill="none" stroke="${burstColor}" stroke-width="2.3" stroke-linecap="square"/>
      <polyline points="259,55 268,63 259,71" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="square" stroke-opacity="0.92"/>
    </g>
  </g>`;
  return `<g class="eq-kb-impact-fx eq-kb-type-fx eq-kb-fx-rifle" data-part="fx-rifle">
    ${mirrorPair(muzzleHalf, 'eq-kb-fx-rifle-dual')}
  </g>`;
}

function buildHeadshotOverlay(headshot) {
  if (!headshot) return '';
  // Strictly symmetrical radial spikes (mirrored right-half angles: -75, -45, -15, +15, +45, +75)
  const spikes = buildSymmetricRadialSpikes(
    150,
    66,
    39,
    56,
    [-75, -45, -15, 15, 45, 75],
    HEADSHOT_COLORS.gold,
    HEADSHOT_COLORS.crimson,
    2.2,
    1.5
  );
  // Strictly symmetrical counter-locking shatter ring halves
  const ringHalf = `<g class="eq-kb-headshot-ring-half">
    <path d="${buildArcPath(150, 66, 39, -76, -34)}" stroke="${HEADSHOT_COLORS.crimson}" stroke-width="2.5" stroke-linecap="square"/>
    <path d="${buildArcPath(150, 66, 39, -20, 20)}" stroke="${HEADSHOT_COLORS.crimson}" stroke-width="2.5" stroke-linecap="square"/>
    <path d="${buildArcPath(150, 66, 39, 34, 76)}" stroke="${HEADSHOT_COLORS.crimson}" stroke-width="2.5" stroke-linecap="square"/>
  </g>`;

  return `<g class="eq-kb-headshot-fx" data-part="fx-headshot">
    ${mirrorPair(ringHalf)}
    ${spikes}
    <!-- Symmetrical critical shatter cross-notches -->
    <path d="M150,13v11M150,108v11M92,66h12M196,66h12" stroke="${HEADSHOT_COLORS.gold}" stroke-width="2.4" stroke-linecap="square"/>
    <!-- Headshot apex critical diamond-crown centered on x = 150 -->
    <polygon points="150,4 159,16 150,23 141,16" fill="${HEADSHOT_COLORS.crimson}" stroke="${HEADSHOT_COLORS.gold}" stroke-width="1.5"/>
    <polygon points="150,9 154,15 150,19 146,15" fill="${HEADSHOT_COLORS.white}"/>
  </g>`;
}

function buildStreakCrown(tier, headshot, p, idPrefix) {
  if (tier < 3) return '';
  const fill = tier >= 5 ? `url(#${idPrefix}-t5)` : (headshot ? HEADSHOT_COLORS.gold : p.primary);
  const yShift = headshot ? -3 : 0;
  if (tier === 3) {
    const half = `<polygon points="130,22 121,11 136,18" fill="${fill}" stroke="${p.edge}" stroke-width="0.9"/>`;
    return `<g class="eq-kb-crown" data-part="crown-t3" transform="translate(0 ${yShift})">${mirrorPair(half)}</g>`;
  }
  const half = `<polygon points="126,23 112,8 134,17" fill="${fill}" stroke="${p.edge}" stroke-width="1"/>`;
  return `<g class="eq-kb-crown" data-part="crown-t${tier}" transform="translate(0 ${yShift})">
    ${mirrorPair(half)}
    ${headshot ? '' : `<polygon points="150,4 158,17 150,22 142,17" fill="${p.edge}" stroke="${fill}" stroke-width="1.2"/>`}
    ${tier >= 5 ? `<polygon points="150,118 158,108 150,111 142,108" fill="${fill}" stroke="${p.edge}" stroke-width="0.9"/>` : ''}
  </g>`;
}

function buildStreakPips(streak, tier, skin, headshot, p) {
  const count = Math.min(5, Math.max(1, streak));
  const spacing = 16;
  const startX = 150 - ((count - 1) * spacing) / 2;
  const cy = 128;
  const stroke = headshot ? HEADSHOT_COLORS.gold : p.primary;
  const fill = tier >= 5 ? '#fffbe6' : p.edge;
  const pips = [];

  for (let i = 0; i < count; i++) {
    const cx = startX + i * spacing;
    if (tier >= 5) {
      pips.push(
        `<polygon points="${cx},${cy - 6} ${cx + 2.2},${cy - 2.1} ${cx + 6},${cy} ${cx + 2.2},${cy + 2.1} ` +
        `${cx},${cy + 6} ${cx - 2.2},${cy + 2.1} ${cx - 6},${cy} ${cx - 2.2},${cy - 2.1}" ` +
        `fill="${fill}" stroke="${stroke}" stroke-width="1"/>`
      );
    } else if (skin === 'tactical') {
      pips.push(
        `<polygon points="${cx - 4.8},${cy - 3} ${cx + 4.8},${cy - 3} ${cx + 3.2},${cy + 3.2} ${cx - 3.2},${cy + 3.2}" ` +
        `fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`
      );
    } else if (skin === 'shadow') {
      pips.push(
        `<polygon points="${cx},${cy - 5.5} ${cx + 4.2},${cy} ${cx},${cy + 5.5} ${cx - 4.2},${cy}" ` +
        `fill="${stroke}" stroke="${fill}" stroke-width="1.1"/>`
      );
    } else {
      pips.push(
        `<polygon points="${cx},${cy - 5} ${cx + 4.8},${cy} ${cx},${cy + 5} ${cx - 4.8},${cy}" ` +
        `fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`
      );
    }
  }
  return `<g class="eq-kb-pips" data-part="streak-pips">${pips.join('')}</g>`;
}

// ---------------------------------------------------------------------------
// Public SVG Builder
// ---------------------------------------------------------------------------

export function buildKillBadgeSvg({
  weapon = 'rifle',
  skin = 'luminous',
  headshot = false,
  head = false,
  streak = 1,
  idPrefix,
} = {}) {
  const w = normalizeWeapon(weapon);
  const s = normalizeSkin(skin);
  const isHead = Boolean(headshot || head);
  const cleanStreak = normalizeStreak(streak);
  const tier = Math.min(5, cleanStreak);
  const p = KILL_BADGE_SKINS[s].palette;
  const uid = idPrefix || `eqkb${++svgUidCounter}`;
  const slashTint = isHead ? HEADSHOT_COLORS.crimson : p.primary;
  const beamTint = isHead ? HEADSHOT_COLORS.crimson : (s === 'tactical' ? p.tertiary : p.primary);

  const weaponCenterpiece =
    w === 'knife' ? buildKnifeCenterpiece(s, p, uid)
      : w === 'sniper' ? buildSniperCenterpiece(s, p, uid)
        : w === 'pistol' ? mirrorPair(
          `<path d="${SIDEARM_ICON_PATH}" transform="translate(143 46) scale(-2 2)" fill="${p.bodyDark}" stroke="${p.edge}" stroke-width="1.1" stroke-linejoin="round"/>`,
          'eq-kb-weapon eq-kb-weapon-pistol', `weapon-pistol-${s}`,
        ) : buildRifleCenterpiece(s, p, uid);

  // Symmetrical center-out dual-wing prism gleam (mirrored left & right across x = 150)
  const sheenWingHalf = `<rect class="eq-kb-sheen-bar" x="150" y="6" width="32" height="118" fill="url(#${uid}-sheen)"/>`;

  return `<defs>
    <linearGradient id="${uid}-bg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${p.backing}"/>
      <stop offset="100%" stop-color="${p.backingDeep}"/>
    </linearGradient>
    <linearGradient id="${uid}-metal" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${p.bodyMid}"/>
      <stop offset="30%" stop-color="${p.bodyLight}"/>
      <stop offset="50%" stop-color="${p.edge}"/>
      <stop offset="70%" stop-color="${p.bodyLight}"/>
      <stop offset="100%" stop-color="${p.bodyMid}"/>
    </linearGradient>
    <linearGradient id="${uid}-t5" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fff8d6"/>
      <stop offset="48%" stop-color="#ffd24c"/>
      <stop offset="100%" stop-color="${p.primary}"/>
    </linearGradient>
    <linearGradient id="${uid}-beam" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${beamTint}" stop-opacity="0"/>
      <stop offset="16%" stop-color="${beamTint}" stop-opacity="0.92"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="84%" stop-color="${beamTint}" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="${beamTint}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${uid}-slash" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${slashTint}" stop-opacity="0"/>
      <stop offset="22%" stop-color="${slashTint}" stop-opacity="0.9"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.98"/>
      <stop offset="78%" stop-color="${slashTint}" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="${slashTint}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${uid}-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.68"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="${uid}-coreglow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${isHead ? HEADSHOT_COLORS.crimson : p.primary}" stop-opacity="0.46"/>
      <stop offset="62%" stop-color="${p.secondary}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${p.backingDeep}" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="${uid}-clip-sheen"><rect x="14" y="8" width="272" height="114" rx="6"/></clipPath>
  </defs>
  ${buildOrbitalLayer(s, tier, p, uid)}
  ${buildSkinWings(s, tier, p, uid)}
  ${buildSkinCrest(s, w, tier, isHead, p, uid)}
  <g class="eq-kb-core" data-part="core-aura">
    <ellipse cx="150" cy="66" rx="${w === 'sniper' ? 54 : 42}" ry="34" fill="url(#${uid}-coreglow)"/>
  </g>
  ${buildHeadshotOverlay(isHead)}
  ${buildStreakCrown(tier, isHead, p, uid)}
  ${weaponCenterpiece}
  ${buildWeaponImpactFx(w, s, isHead, tier, p, uid)}
  <g class="eq-kb-sheen" clip-path="url(#${uid}-clip-sheen)">
    ${mirrorPair(sheenWingHalf, 'eq-kb-sheen-wings')}
  </g>
  ${buildStreakPips(cleanStreak, tier, s, isHead, p)}`;
}

export function buildKillBadgeStandaloneSvg(params = {}) {
  return `<svg class="eq-kb-glyph" viewBox="${KILL_BADGE_VIEWBOX}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${buildKillBadgeSvg(params)}</svg>`;
}

export function buildKillBadgeMarkup({ testId = 'kill-badge', hidden = true, persistent = false } = {}) {
  const testAttr = testId ? ` data-testid="${testId}"` : '';
  const hiddenAttr = hidden ? ' hidden' : '';
  const cls = persistent ? 'eq-kill-badge is-persistent' : 'eq-kill-badge';
  return `<div class="${cls}"${testAttr} data-streak="0" data-headshot="false" data-weapon="rifle" data-skin="luminous" data-kill-type="normal" data-tier="1" data-active="false" role="status"${hiddenAttr}>
  <div class="eq-kb-halo" aria-hidden="true"></div>
  <div class="eq-kb-flash" aria-hidden="true"></div>
  <div class="eq-kb-shockwave eq-kb-shock-inner" aria-hidden="true"></div>
  <div class="eq-kb-shockwave eq-kb-shock-outer" aria-hidden="true"></div>
  <div class="eq-kb-particles" aria-hidden="true"></div>
  <svg class="eq-kb-glyph" data-eq="badge-glyph" viewBox="${KILL_BADGE_VIEWBOX}" fill="none" aria-hidden="true"></svg>
  <div class="eq-kb-caption">
    <span class="eq-kb-title" data-eq="kb-title">击杀</span>
    <span class="eq-kb-sub" data-eq="kb-sub">KILL · ×1</span>
    <span class="eq-kb-type-pill" data-eq="kb-pill" hidden>爆头</span>
  </div>
</div>`;
}

// ---------------------------------------------------------------------------
// Strictly Symmetrical High-Impact Particle / Shard System (WAAPI, speed-scaled)
// Every spark is emitted either in exact mirrored left/right pairs
// `(startX, startY, angle)` & `(-startX, startY, Math.PI - angle)`
// or centered strictly on the vertical axis (`startX = 0, angle = ±PI/2`).
// ---------------------------------------------------------------------------

function emitSpark(particlesEl, anims, { startX, startY, tx, ty, width, height, color, isShard, duration, delay, playbackRate }) {
  const spark = document.createElement('i');
  spark.className = isShard ? 'eq-kb-spark eq-kb-shard' : 'eq-kb-spark';
  const deg = (Math.atan2(ty - startY, tx - startX) * 180) / Math.PI;

  spark.style.setProperty('--sp-color', color);
  spark.style.setProperty('--sp-w', `${width}px`);
  spark.style.setProperty('--sp-h', `${height}px`);
  particlesEl.append(spark);

  if (typeof spark.animate === 'function') {
    const anim = spark.animate(
      [
        { opacity: 0, transform: `translate(${startX}px, ${startY}px) rotate(${deg}deg) scaleX(0.25) scaleY(1.4)` },
        { opacity: 1, transform: `translate(${startX + (tx - startX) * 0.28}px, ${startY + (ty - startY) * 0.28}px) rotate(${deg}deg) scaleX(1.55) scaleY(1)`, offset: 0.16 },
        { opacity: 0.92, transform: `translate(${startX + (tx - startX) * 0.76}px, ${startY + (ty - startY) * 0.76}px) rotate(${deg}deg) scaleX(1.05) scaleY(0.85)`, offset: 0.52 },
        { opacity: 0, transform: `translate(${tx}px, ${ty}px) rotate(${deg}deg) scaleX(0.25) scaleY(0.5)` },
      ],
      {
        duration,
        delay,
        easing: 'cubic-bezier(0.06, 0.92, 0.18, 1)',
        fill: 'forwards',
      }
    );
    if (Number.isFinite(playbackRate) && playbackRate > 0) {
      anim.playbackRate = playbackRate;
    }
    anims.push(anim);
  }
}

function emitMirroredSparkPair(particlesEl, anims, spec) {
  const { startX, startY, angle, dist, yScale, width, height, color, isShard, duration, delay, playbackRate } = spec;
  const dx = Math.cos(angle) * dist;
  const dy = Math.sin(angle) * dist * yScale;
  // Right spark
  emitSpark(particlesEl, anims, {
    startX,
    startY,
    tx: startX + dx,
    ty: startY + dy,
    width,
    height,
    color,
    isShard,
    duration,
    delay,
    playbackRate,
  });
  // Exact mirrored left spark across x = 0
  emitSpark(particlesEl, anims, {
    startX: -startX,
    startY,
    tx: -(startX + dx),
    ty: startY + dy,
    width,
    height,
    color,
    isShard,
    duration,
    delay,
    playbackRate,
  });
}

function spawnSparks(particlesEl, { weapon, headshot, tier, palette, playbackRate }) {
  if (!particlesEl) return [];
  const anims = [];
  const tierCfg = KILL_BADGE_TIERS[tier] || KILL_BADGE_TIERS[1];
  const pairCount = Math.max(4, Math.floor(tierCfg.sparkCount / 2));
  const colors = [...palette.sparkSet];
  if (headshot) colors.push(HEADSHOT_COLORS.crimson, HEADSHOT_COLORS.gold);

  for (let i = 0; i < pairCount; i++) {
    const isShard = i % 2 === 0 || (headshot && i % 3 === 0);
    const color = colors[i % colors.length];
    const duration = 340 + tier * 30 + (i % 4) * 44;
    const delay = (i % 3) * 18;
    const height = isShard ? 3.5 : (2 + (tier >= 4 ? 1 : 0));

    let angle;
    let dist;
    let startX = 0;
    let startY = 0;
    let width = 9 + (i % 4) * 4;
    let yScale = 0.72;

    if (weapon === 'knife') {
      // Symmetrical `×` twin-slash razor sparks spraying along BOTH diagonals (up-right/down-right & mirrored up-left/down-left)
      const upper = i % 2 === 0;
      const baseAngle = upper ? -0.46 : 0.46;
      const spread = (((i * 37) % 100) / 100 - 0.5) * (headshot ? 0.52 : 0.36);
      angle = baseAngle + spread;
      dist = 62 + tier * 15 + ((i * 29) % 36);
      width = 11 + (i % 4) * 5;
    } else if (weapon === 'sniper') {
      // Symmetrical horizontal piercing rail-jet streaks blasting right & left identically
      const spread = (((i * 23) % 100) / 100 - 0.5) * 0.28;
      angle = spread;
      dist = 82 + tier * 17 + ((i * 31) % 44);
      startX = 16;
      startY = 0;
      width = 14 + (i % 4) * 6;
      yScale = 0.48;
    } else if (weapon === 'pistol') {
      angle = (((i * 29) % 100) / 100 - 0.5) * 0.9;
      dist = 36 + tier * 9 + ((i * 17) % 20);
      startX = 42;
      startY = -4;
      width = 6 + (i % 4) * 3;
    } else {
      // Rifle: Symmetrical twin muzzle-cone blasts erupting up-right & up-left along the ±30° crossed barrels
      if (i % 4 === 3) {
        // Mirrored lower-side hot brass/ember sparks ejecting symmetrically downward-outward
        angle = 0.54 + (((i * 19) % 100) / 100 - 0.5) * 0.34;
        dist = 52 + tier * 12 + ((i * 17) % 24);
        startX = 18;
        startY = 10;
        width = 8 + (i % 3) * 3;
      } else {
        angle = -0.52 + (((i * 29) % 100) / 100 - 0.5) * 0.56;
        dist = 58 + tier * 14 + ((i * 27) % 34);
        startX = 44;
        startY = -24;
        width = 10 + (i % 4) * 4;
      }
    }

    emitMirroredSparkPair(particlesEl, anims, {
      startX,
      startY,
      angle,
      dist,
      yScale,
      width,
      height,
      color,
      isShard,
      duration,
      delay,
      playbackRate,
    });
  }

  // Sniper centered vertical top & bottom rangefinder glints (strictly on x = 0)
  if (weapon === 'sniper') {
    const vDist = 48 + tier * 10;
    for (const sign of [-1, 1]) {
      emitSpark(particlesEl, anims, {
        startX: 0,
        startY: sign * 12,
        tx: 0,
        ty: sign * (12 + vDist),
        width: 12,
        height: 2.8,
        color: colors[0],
        isShard: true,
        duration: 360 + tier * 26,
        delay: 14,
        playbackRate,
      });
    }
  }

  // Extra strictly symmetrical headshot critical radial crown shards (3 mirrored pairs + top/bottom axis)
  if (headshot) {
    const hsAngles = [-1.05, -0.35, 0.55];
    for (let j = 0; j < hsAngles.length; j++) {
      emitMirroredSparkPair(particlesEl, anims, {
        startX: 0,
        startY: 0,
        angle: hsAngles[j],
        dist: 60 + tier * 13 + j * 9,
        yScale: 0.78,
        width: 11 + (j % 2) * 4,
        height: 3.6,
        color: j % 2 === 0 ? HEADSHOT_COLORS.gold : HEADSHOT_COLORS.crimson,
        isShard: true,
        duration: 370 + tier * 28 + j * 24,
        delay: 12 + j * 14,
        playbackRate,
      });
    }
    // Centered top & bottom headshot critical needle sparks
    for (const sign of [-1, 1]) {
      emitSpark(particlesEl, anims, {
        startX: 0,
        startY: sign * 10,
        tx: 0,
        ty: sign * (56 + tier * 11),
        width: 13,
        height: 3.4,
        color: HEADSHOT_COLORS.gold,
        isShard: true,
        duration: 380 + tier * 28,
        delay: 10,
        playbackRate,
      });
    }
  }

  return anims;
}

// ---------------------------------------------------------------------------
// Kill Badge Lifecycle Engine (reusable in Game HUD & Standalone Demo)
// ---------------------------------------------------------------------------

function ensureChild(parent, selector, createFn) {
  let node = parent.querySelector(selector);
  if (!node) {
    node = createFn();
  }
  return node;
}

function setNodeText(node, value) {
  if (!node) return;
  const text = String(value ?? '');
  if (node.textContent !== text) node.textContent = text;
}

export function createKillBadgeEngine(targetEl, options = {}) {
  if (!targetEl) throw new Error('createKillBadgeEngine requires a target element');

  let badgeEl = targetEl.classList?.contains('eq-kill-badge')
    ? targetEl
    : targetEl.querySelector?.('.eq-kill-badge');

  if (!badgeEl) {
    targetEl.insertAdjacentHTML('beforeend', buildKillBadgeMarkup({
      testId: options.testId ?? 'kill-badge',
      hidden: options.hidden ?? true,
      persistent: Boolean(options.persistent),
    }));
    badgeEl = targetEl.querySelector('.eq-kill-badge');
  }

  // Ensure `.eq-kb-flash` exists even when mounting onto legacy DOM markup
  const haloEl = badgeEl.querySelector('.eq-kb-halo');
  ensureChild(badgeEl, '.eq-kb-flash', () => {
    const flash = document.createElement('div');
    flash.className = 'eq-kb-flash';
    flash.setAttribute('aria-hidden', 'true');
    if (haloEl) haloEl.after(flash);
    else badgeEl.prepend(flash);
    return flash;
  });

  const particlesEl = badgeEl.querySelector('.eq-kb-particles');
  const glyphEl = badgeEl.querySelector('[data-eq="badge-glyph"], .eq-kb-glyph');
  const titleEl = badgeEl.querySelector('[data-eq="kb-title"], .eq-kb-title');
  const subEl = badgeEl.querySelector('[data-eq="kb-sub"], .eq-kb-sub');
  const pillEl = badgeEl.querySelector('[data-eq="kb-pill"], .eq-kb-type-pill');

  if (glyphEl) {
    glyphEl.setAttribute('viewBox', KILL_BADGE_VIEWBOX);
  }

  let killStreak = 0;
  let playbackRate = Number.isFinite(options.playbackRate) && options.playbackRate > 0 ? options.playbackRate : 1;
  let persistent = Boolean(options.persistent);
  let activeAnims = [];
  const onPhaseChange = typeof options.onPhaseChange === 'function' ? options.onPhaseChange : null;

  const isReducedMotion = () => {
    if (typeof options.reducedMotion === 'boolean') return options.reducedMotion;
    if (typeof options.reducedMotion === 'function') return Boolean(options.reducedMotion());
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  };

  function applySpeed(rate) {
    const clean = Number.isFinite(rate) && rate > 0 ? rate : 1;
    playbackRate = clean;
    badgeEl.style.setProperty('--kb-speed', String(clean));
    for (const anim of activeAnims) {
      try { anim.playbackRate = clean; } catch { /* Animation may have finished. */ }
    }
  }

  function clearMotion() {
    for (const anim of activeAnims) {
      try { anim.cancel(); } catch {}
    }
    activeAnims = [];
    if (particlesEl) particlesEl.replaceChildren();
    badgeEl.classList.remove('is-active', 'is-holding', 'is-double-ring', 'is-headshot');
  }

  function onAnimationEnd(event) {
    if (event.target !== badgeEl || badgeEl.hidden) return;
    if (event.animationName === 'eq-kb-enter' || event.animationName === 'eq-kb-enter-reduced') {
      badgeEl.classList.add('is-holding');
      onPhaseChange?.('hold');
    } else if (
      !persistent &&
      badgeEl.classList.contains('is-holding') &&
      (event.animationName === 'eq-kb-exit' || event.animationName === 'eq-kb-exit-reduced')
    ) {
      clearMotion();
      badgeEl.hidden = true;
      badgeEl.dataset.active = 'false';
      onPhaseChange?.('idle');
    }
  }

  badgeEl.addEventListener('animationend', onAnimationEnd);
  badgeEl.style.setProperty('--kb-speed', String(playbackRate));
  if (persistent) badgeEl.classList.add('is-persistent');

  function trigger({
    weapon = 'rifle',
    skin = 'luminous',
    headshot = false,
    head = false,
    streak,
    victim = '',
    playbackRate: nextRate,
    persistent: nextPersistent,
  } = {}) {
    clearMotion();

    if (typeof nextPersistent === 'boolean') {
      persistent = nextPersistent;
      badgeEl.classList.toggle('is-persistent', persistent);
    }
    if (Number.isFinite(nextRate) && nextRate > 0) {
      playbackRate = nextRate;
    }

    const isHead = Boolean(headshot || head);
    const normWeapon = normalizeWeapon(weapon);
    const normSkin = normalizeSkin(skin);
    const nextStreak = Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : killStreak + 1;
    killStreak = nextStreak;
    const tier = Math.min(5, Math.max(1, nextStreak));
    const killType = isHead ? 'headshot' : normWeapon === 'rifle' ? 'normal' : normWeapon;

    const weaponMeta = KILL_BADGE_WEAPONS[normWeapon];
    const skinMeta = KILL_BADGE_SKINS[normSkin];
    const p = skinMeta.palette;
    const tierCfg = KILL_BADGE_TIERS[tier];

    badgeEl.dataset.streak = String(nextStreak);
    badgeEl.dataset.headshot = isHead ? 'true' : 'false';
    badgeEl.dataset.weapon = normWeapon;
    badgeEl.dataset.skin = normSkin;
    badgeEl.dataset.killType = killType;
    badgeEl.dataset.tier = String(tier);
    badgeEl.dataset.active = 'true';
    badgeEl.dataset.shockShape = skinMeta.shockShape;

    const accent = isHead ? HEADSHOT_COLORS.crimson : p.primary;
    const hot = isHead ? HEADSHOT_COLORS.gold : p.edge;
    const slamScale = +(tierCfg.slamScale + (isHead ? 0.12 : 0) + (normWeapon === 'sniper' ? 0.04 : 0)).toFixed(2);
    const ringScale = +(tierCfg.ringScale + (isHead ? 0.18 : 0)).toFixed(2);

    badgeEl.style.setProperty('--kb-speed', String(playbackRate));
    badgeEl.style.setProperty('--kb-accent', accent);
    badgeEl.style.setProperty('--kb-accent2', p.secondary);
    badgeEl.style.setProperty('--kb-hot', hot);
    badgeEl.style.setProperty('--kb-glow', isHead ? '#ff2b4a96' : p.glow);
    badgeEl.style.setProperty('--kb-shadow', isHead ? '#ff1f4280' : p.shadow);
    badgeEl.style.setProperty('--kb-line', `${accent}88`);
    badgeEl.style.setProperty('--kb-line-soft', `${p.primary}38`);
    badgeEl.style.setProperty('--kb-text', p.edge);
    badgeEl.style.setProperty('--kb-flash-color', isHead ? '#ffd9c2' : p.flash);
    badgeEl.style.setProperty('--kb-slam', String(slamScale));
    badgeEl.style.setProperty('--kb-ring-scale', String(ringScale));
    badgeEl.style.setProperty('--kb-type-bg', isHead ? HEADSHOT_COLORS.pillBg : p.pillBg);
    badgeEl.style.setProperty('--kb-type-border', isHead ? HEADSHOT_COLORS.pillBorder : p.pillBorder);
    badgeEl.style.setProperty('--kb-type-ink', isHead ? HEADSHOT_COLORS.pillInk : p.pillInk);

    if (glyphEl) {
      glyphEl.setAttribute('viewBox', KILL_BADGE_VIEWBOX);
      glyphEl.innerHTML = buildKillBadgeSvg({
        weapon: normWeapon,
        skin: normSkin,
        headshot: isHead,
        streak: nextStreak,
      });
    }

    const en = isEnglish();
    const titleText = en
      ? (nextStreak > 5 ? `${nextStreak} STREAK · UNSTOPPABLE` : tierCfg.en)
      : (nextStreak > 5 ? `${nextStreak}连杀 · 超神` : tierCfg.cn);
    const subText = en
      ? `${weaponMeta.en} · ×${nextStreak}`
      : (nextStreak > 5 ? `UNSTOPPABLE · ×${nextStreak}` : `${tierCfg.en} · ×${nextStreak}`);
    const pillText = en
      ? (isHead ? weaponMeta.enHeadshotPill : weaponMeta.enPill)
      : (isHead ? weaponMeta.headshotPill : weaponMeta.pill);

    setNodeText(titleEl, titleText);
    setNodeText(subEl, subText);
    if (pillEl) {
      if (pillText) {
        setNodeText(pillEl, pillText);
        pillEl.hidden = false;
      } else {
        pillEl.hidden = true;
      }
    }

    const variant = KILL_BADGE_VARIANTS[normWeapon][normSkin];
    badgeEl.setAttribute(
      'aria-label',
      `${titleText} ${pillText} ${en ? (variant.enName ?? variant.name) : variant.name}${victim ? ` ${victim}` : ''}`
    );

    badgeEl.hidden = false;
    void badgeEl.offsetWidth;
    badgeEl.classList.add('is-active');
    if (isHead) badgeEl.classList.add('is-headshot');
    if (tier >= 2 || isHead || normSkin === 'luminous') badgeEl.classList.add('is-double-ring');
    onPhaseChange?.('enter');

    if (!isReducedMotion()) {
      activeAnims = spawnSparks(particlesEl, {
        weapon: normWeapon,
        headshot: isHead,
        tier,
        palette: p,
        playbackRate,
      });
    }

    return {
      weapon: normWeapon,
      skin: normSkin,
      headshot: isHead,
      streak: nextStreak,
      tier,
      killType,
      variant,
    };
  }

  function reset() {
    clearMotion();
    killStreak = 0;
    badgeEl.hidden = true;
    badgeEl.dataset.streak = '0';
    badgeEl.dataset.headshot = 'false';
    badgeEl.dataset.weapon = 'rifle';
    badgeEl.dataset.skin = 'luminous';
    badgeEl.dataset.killType = 'normal';
    badgeEl.dataset.tier = '1';
    badgeEl.dataset.active = 'false';
    onPhaseChange?.('idle');
  }

  function destroy() {
    clearMotion();
    badgeEl.removeEventListener('animationend', onAnimationEnd);
  }

  return {
    trigger,
    reset,
    clearMotion,
    setPlaybackRate: applySpeed,
    getPlaybackRate: () => playbackRate,
    getStreak: () => killStreak,
    getElement: () => badgeEl,
    destroy,
  };
}

const badgeEngines = new WeakMap();

export function triggerKillBadge(badgeOrContainerEl, payload = {}) {
  let engine = badgeEngines.get(badgeOrContainerEl);
  if (!engine) {
    engine = createKillBadgeEngine(badgeOrContainerEl);
    badgeEngines.set(badgeOrContainerEl, engine);
  }
  return engine.trigger(payload);
}
