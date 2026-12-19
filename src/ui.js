import { BINDING_LABELS, DEFAULT_BINDINGS, isBindingCode, keyLabel, loadSettings, saveSettings } from './controls.js';
import { createScopeOverlay } from './scope-designs.js';
import { shouldTriggerScopeFire } from './sniper-scope.js';
import { DISTRICT_IDS, districtInfo } from './districts.js';
import { LAN_WEAPONS } from './lan-movement.js';
import { STYLE_CATALOG, STYLE_PRESETS, getStyleMeta, loadStyles, saveStyles } from './viewmodel-styles.js';

const marker = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <path d="M20 2.5 37.5 20 20 37.5 2.5 20 20 2.5Z" stroke="currentColor"/>
  <path d="M10 22h20M14 26h12M18 30h4m-5-8v-8l3-3 3 3v8" stroke="currentColor" stroke-width="1.6"/>
  <path d="M7 20h4m18 0h4m-13-13v3" stroke="currentColor"/>
</svg>`;
const arrow = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.5"/></svg>`;
const reticle = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2v5m0 10v5M2 12h5m10 0h5" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="6.5" stroke="currentColor"/></svg>`;
const sidearmPath = 'm3 6 17-1 1 2v4h-6l-2 4H9l-2 5H3l3-10H3Zm8 5-1 2h2l1-2';
const sidearmGlyph = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${sidearmPath}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
// Small skyline prints keep all choices visible without loading extra scenes or textures.
const districtPrints = {
  arcade: `<path fill="#333058" d="M0 0h120v50H0z"/><circle cx="60" cy="21" r="17" fill="#ff6979"/>
    <path fill="#161835" d="M0 10h16v10h14v8h13v10h34V19h16V8h12v12h15v30H0z"/>
    <path fill="none" stroke="#ffba66" stroke-width="3" d="M0 25h28v8H0m4 5h24m59-9h33"/>
    <path fill="none" stroke="#3de6dc" stroke-width="3" d="M88 23h24V12H88zm3 12h29M34 50l20-11h12l20 11"/>
    <circle cx="60" cy="23" r="13" stroke="#ffe7ac" stroke-width="2" fill="#211938"/>
    <path stroke="#7bf6ef" stroke-width="2" d="M52 20v6m4-11v16m4-13v10m4-12v14m4-10v6"/>`,
  cyber: `<path fill="#245072" d="M0 0h120v50H0z"/><circle cx="62" cy="29" r="24" fill="#357b93"/>
    <path fill="#122845" d="M0 6h17v16h8V9h6v21h8v-9h11v14h22V19h21V0h15v27h12v23H0z"/>
    <path fill="#081729" d="M0 19h13v9h17v7h16v10h31V32h12V9h11v7h20v34H0z"/>
    <path fill="none" stroke="#53e9ef" d="M6 21h18m-18 4h6m18-13v13m70-6h18m-17 3h10M43 50l17-22 18 22m-30-21h24"/>
    <circle cx="60" cy="28" r="14" fill="#0a465b" stroke="#64ffff" stroke-width="3"/>
    <path d="M60 18v20M50 28h20m-17-7 14 14m-14 0 14-14" stroke="#88fdff"/>
    <path stroke="#ff6bae" stroke-width="3" d="M16 12v15m19 5h11M85 20v8m9-16v20m12-4h11"/>`,
  harbor: `<path fill="#e79e67" d="M0 0h120v50H0z"/><circle cx="83" cy="19" r="13" fill="#ffe9ab"/>
    <path fill="#b26749" d="M0 31 22 19l29 14 21-6 10 4 26-13 12 5v27H0z"/>
    <path fill="#56343a" d="M0 21l14-6 13 6v11l14-8 6 3v-9h-3l9-13 10 13h-3v13h11l12 6 27-11 10 8v16H0z"/>
    <path fill="#ffce8d" d="M47 18h7v20h-7zM6 24h4v6H6zm10 0h4v6h-4zm13 8h9v3h-9z"/>
    <circle cx="51" cy="23" r="2.2" fill="#7e5842"/><path fill="#2f3441" d="M0 35h29l11 4h41l15-4h24v15H0z"/>
    <path stroke="#eba36e" d="M35 42h45m-64 2h29m12 1h38m-69 3h43"/>`,
  ridge: `<path fill="#89c5e5" d="M0 0h120v50H0z"/><path fill="#d6f6ff" d="M0 30 30 12l9 5 18-14 19 19 21-14 23 18v24H0z"/>
    <path fill="#5081aa" d="m0 37 30-25-3 11 8-4 9 6L57 3l-2 19 8-4 8 9L97 8l-2 8 7 1 18 10v23H0z"/>
    <path fill="#233e5a" d="m0 24 29 8 15 6 37-7 39-10v29H0z"/><path fill="#eeffff" d="M0 31l32 5 31 7 57-10v17H0z"/>
    <path fill="#f06e2e" d="M59 27h28v14H59z"/><path fill="#132d42" d="M59 30h28v4H59zm10-4a8 8 0 0 1 16 0zM63 25V10h1v15z"/>
    <path fill="#fff" d="M68 24a8 8 0 0 1 16 0z"/><path stroke="#f16d24" stroke-width="2" d="M63 11h7"/>`,
  ruins: `<path fill="#79c6c5" d="M0 0h120v50H0z"/><circle cx="77" cy="14" r="10" fill="#fff0c0"/>
    <path fill="#c57147" d="m0 10 15 1 3 17 16 6 7-15 20-1 6 10 18 1 7-13 19 1 9 6v27H0z"/>
    <path fill="#773735" d="M0 4h17v16h9l5 10 12 7V10h25v27l21-7 4-9 14-1 2-11h11v41H0z"/>
    <path fill="#e78b50" d="M37 11h26v6H37zm4 7h6v22h-6zm16 0h6v22h-6z"/>
    <path fill="#f9c78c" d="M35 8h28v3H35zm6 8h6v3h-6zm15 0h7v3h-7zM0 49l36-11h24l25 11z"/>
    <path fill="#271d28" d="M48 17h8v21h-8zM0 33l33 10 13 7H0zm65 17 24-12 31-9v21z"/><path stroke="#61e8d8" stroke-width="2" d="M37 13h24"/>`,
  garden: `<path fill="#8ed1b6" d="M0 0h120v50H0z"/><circle cx="82" cy="13" r="9" fill="#fffaca"/>
    <path fill="#579572" d="M0 8q15 0 20 17 10-8 25 8h37q7-20 16-10 4-12 22-16v43H0z"/>
    <path fill="#2f7366" stroke="#ddffed" stroke-width="2" d="M27 44V32a32 24 0 0 1 64 0v12z"/>
    <path fill="none" stroke="#ddffed" d="M29 29h62M59 9v35M59 9Q42 14 42 32v12M59 9q17 5 17 23v12M35 18h48"/>
    <path fill="#113e39" d="M0 17q20 0 23 20 8-9 22 4l14 9H0zm59 33q18-22 28-11 2-15 13-12 2-18 20-14v37z"/>
    <path fill="#a4db70" d="M25 44Q6 43 4 31q14-2 21 13zm2-3q2-14 14-16 0 10-14 16zm53 6q1-13 17-15-4 12-17 15z"/>`,
};

function districtOption(id) {
  const { name } = districtInfo(id);
  return `<button type="button" data-map="${id}" aria-label="${name}">
    <svg aria-hidden="true" viewBox="0 0 120 50" preserveAspectRatio="none">${districtPrints[id]}</svg>
    ${name}<span aria-hidden="true" hidden>当前</span>
  </button>`;
}

const controlItems = [
  [['forward', 'left', 'back', 'right'], '移动'], ['鼠标', '视角'], ['左键', '攻击'],
  [['reload'], '换弹'], [['sprint'], '疾跑'], [['crouch'], '蹲下'], [['jump'], '跳跃'], [['scores'], '战绩'],
  [['rifle'], '主武器'], [['pistol'], '手枪'], [['knife'], '刀'], [['lastWeapon'], '上一件武器'],
  [['inspect'], '检视 / 转刀'], [['backpack'], '背包'], ['滚轮', '循环武器'],
];
const styleCategories = [
  { key: 'hand', label: '手部' },
  { key: 'knife', label: '蝴蝶刀' },
  { key: 'rifle', label: '步枪' },
  { key: 'sniper', label: '狙击枪' },
];
const styleOptions = (key, label) => `<div class="eq-style-options" role="group" aria-label="${label}外观">
  ${STYLE_CATALOG[key].map((item) => `<button class="eq-style-option" type="button" data-style-cat="${key}" data-style-id="${item.id}" title="${item.name} · ${item.desc}" aria-pressed="false"><span class="eq-style-index">${item.index}</span><span class="eq-style-name">${item.name}</span></button>`).join('')}
</div>`;
const primaryOptions = [
  { kind: 'rifle', key: 1, name: 'EQ-17 步枪', role: '突击 / ASSAULT', description: '适合街巷交火与持续压制。', shape: 'M14 39h48l9-9h48l5-7h31l4 7h14l5 7h31v7h-32l-5 7h-37l2 22h-15l-10-22h-10l-7 18H84l3-18H60L24 62H14Z', detail: 'M24 50h34l13-11h37m19 1h34m-38 6h33m-39 12 6 9m61-26h21' },
  { kind: 'sniper', key: 2, name: 'NT-90 狙击枪', role: '精确 / PRECISION', description: '点击右键开镜，射击后自动关镜。', shape: 'M10 45h48l12-7h55l9 5h76v-3h15v11h-94l-9 7h-16l-2 15H91l-5-15H73l-6 13H56l5-13H49L19 70h-9Zm64-23h8l7 4h20l6-6h17v14h-17l-7-4H89l-7 5h-8Z', detail: 'M19 59l29-9h36m3-4h34m-7 7h10l7-5h72m-105 16v5' },
];
const primaryArt = ({ shape, detail }) => `<svg class="eq-primary-art" viewBox="0 0 236 92" fill="none" aria-hidden="true">
  <path class="eq-art-guide" d="M5 11h17M5 11v12m226-12h-17m17 0v12M5 81h17M5 81V69m226 12h-17m17 0V69M5 46h226"/>
  <path class="eq-art-shape" d="${shape}"/><path class="eq-art-detail" d="${detail}"/>
</svg>`;

const KB_TIERS = {
  1: {
    cn: '击杀', en: 'KILL', primary: '#5ee6f5', secondary: '#9cf6ff', edge: '#e8fcff',
    backing: '#0a1621eb', backingDeep: '#050b12f4', glow: '#5ee6f566', shadow: '#4ad6e655',
    sparkCount: 6, slamScale: 1.44, ringScale: 1.55,
  },
  2: {
    cn: '双杀', en: 'DOUBLE KILL', primary: '#ffaa3b', secondary: '#ffd478', edge: '#fff4d6',
    backing: '#1d1309ee', backingDeep: '#0f0904f5', glow: '#ffaa3b75', shadow: '#ff962466',
    sparkCount: 9, slamScale: 1.52, ringScale: 1.72,
  },
  3: {
    cn: '三杀', en: 'TRIPLE KILL', primary: '#ff523b', secondary: '#ff9e66', edge: '#ffe8d9',
    backing: '#220b0bef', backingDeep: '#120506f6', glow: '#ff4d3b85', shadow: '#ff3b2872',
    sparkCount: 12, slamScale: 1.60, ringScale: 1.92,
  },
  4: {
    cn: '四杀', en: 'QUADRA KILL', primary: '#d85cff', secondary: '#ff70c8', edge: '#fff0ff',
    backing: '#190a24f2', backingDeep: '#0d0414f7', glow: '#d85cff8c', shadow: '#c842ff7a',
    sparkCount: 15, slamScale: 1.68, ringScale: 2.12,
  },
  5: {
    cn: '五杀', en: 'PENTA KILL', primary: '#ffd24c', secondary: '#ff3d6e', edge: '#fffce8',
    backing: '#1a0c15f5', backingDeep: '#0d050af9', glow: '#ffd24c9e', shadow: '#ff6e4a88',
    sparkCount: 20, slamScale: 1.76, ringScale: 2.35,
  },
};

const KB_TYPES = {
  normal: { pill: '', hot: null, hotGold: null, pillBg: '#ffffff14', pillBorder: '#ffffff33', pillInk: '#eefcff' },
  headshot: { pill: '爆头', hot: '#ff3b4f', hotGold: '#ffd559', pillBg: '#ff3b4f33', pillBorder: '#ff8a5c99', pillInk: '#ffe9b8' },
  knife: { pill: '刀杀', hot: '#b97aff', hotGold: '#e8f7ff', pillBg: '#b97aff30', pillBorder: '#d7b5ff99', pillInk: '#f4e8ff' },
  pistol: { pill: '手枪击杀', hot: '#f1b675', hotGold: '#fff3d9', pillBg: '#f1b67530', pillBorder: '#f4ca9b99', pillInk: '#fff1dd' },
  sniper: { pill: '狙杀', hot: '#5af4ff', hotGold: '#ffffff', pillBg: '#5af4ff2b', pillBorder: '#9cfaff99', pillInk: '#e3feff' },
};

function buildKillBadgeWings(tier, cfg) {
  if (tier === 1) {
    return `<g class="eq-kb-wings" data-part="wings-t1">
      <path d="M84 58h-12M176 58h12" stroke="${cfg.primary}" stroke-width="2" stroke-linecap="square"/>
      <polygon points="88,53 82,58 88,63" fill="${cfg.primary}" fill-opacity="0.8"/>
      <polygon points="172,53 178,58 172,63" fill="${cfg.primary}" fill-opacity="0.8"/>
    </g>`;
  }
  if (tier === 2) {
    return `<g class="eq-kb-wings" data-part="wings-t2">
      <polygon points="94,48 64,42 74,58 60,67 93,68" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.6"/>
      <polygon points="166,48 196,42 186,58 200,67 167,68" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.6"/>
      <polyline points="90,52 72,49 79,58 70,63 90,63" stroke="${cfg.edge}" stroke-width="1.2" stroke-opacity="0.72"/>
      <polyline points="170,52 188,49 181,58 190,63 170,63" stroke="${cfg.edge}" stroke-width="1.2" stroke-opacity="0.72"/>
    </g>`;
  }
  if (tier === 3) {
    return `<g class="eq-kb-wings" data-part="wings-t3">
      <polygon points="96,46 44,34 62,51 48,58 92,60" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.7"/>
      <polygon points="164,46 216,34 198,51 212,58 168,60" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.7"/>
      <polygon points="94,63 58,66 72,76 96,74" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.4"/>
      <polygon points="166,63 202,66 188,76 164,74" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.4"/>
      <path d="M90 50L57 42M170 50L203 42M90 67L68 70M170 67L192 70" stroke="${cfg.edge}" stroke-width="1.35" stroke-opacity="0.85"/>
      <polygon points="130,9 144,22 138,26 130,18 122,26 116,22" fill="${cfg.primary}" stroke="${cfg.edge}" stroke-width="1"/>
    </g>`;
  }
  if (tier === 4) {
    return `<g class="eq-kb-wings" data-part="wings-t4">
      <polygon points="95,43 26,26 52,46 34,53 91,56" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.8"/>
      <polygon points="165,43 234,26 208,46 226,53 169,56" fill="${cfg.backing}" stroke="${cfg.primary}" stroke-width="1.8"/>
      <polygon points="93,59 42,61 62,72 95,70" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.5"/>
      <polygon points="167,59 218,61 198,72 165,70" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.5"/>
      <polygon points="97,73 66,80 78,87 104,80" fill="${cfg.backingDeep}" stroke="${cfg.primary}" stroke-width="1.3"/>
      <polygon points="163,73 194,80 182,87 156,80" fill="${cfg.backingDeep}" stroke="${cfg.primary}" stroke-width="1.3"/>
      <path d="M90 48L44 36M170 48L216 36M90 64L56 66M170 64L204 66" stroke="${cfg.edge}" stroke-width="1.4" stroke-opacity="0.88"/>
      <polygon points="116,23 108,8 124,18" fill="${cfg.secondary}" stroke="${cfg.edge}" stroke-width="0.9"/>
      <polygon points="144,23 152,8 136,18" fill="${cfg.secondary}" stroke="${cfg.edge}" stroke-width="0.9"/>
      <polygon points="130,6 138,19 130,24 122,19" fill="${cfg.edge}"/>
    </g>
    <g class="eq-kb-orbit-cw" data-part="orbit-t4">
      <circle cx="130" cy="58" r="45" stroke="${cfg.primary}" stroke-opacity="0.52" stroke-width="1.4" stroke-dasharray="16 12 6 12"/>
    </g>`;
  }
  return `<g class="eq-kb-orbit-cw" data-part="orbit-t5-outer">
    <circle cx="130" cy="58" r="50" stroke="${cfg.primary}" stroke-opacity="0.58" stroke-width="1.6" stroke-dasharray="22 10 5 10"/>
  </g>
  <g class="eq-kb-orbit-ccw" data-part="orbit-t5-inner">
    <circle cx="130" cy="58" r="43" stroke="${cfg.secondary}" stroke-opacity="0.72" stroke-width="1.3" stroke-dasharray="10 14 28 14"/>
  </g>
  <g class="eq-kb-wings" data-part="wings-t5">
    <polygon points="96,42 12,18 44,42 22,49 90,54" fill="${cfg.backing}" stroke="url(#eq-kb-grad-t5)" stroke-width="2"/>
    <polygon points="164,42 248,18 216,42 238,49 170,54" fill="${cfg.backing}" stroke="url(#eq-kb-grad-t5)" stroke-width="2"/>
    <polygon points="92,56 26,59 52,72 95,69" fill="${cfg.backingDeep}" stroke="${cfg.primary}" stroke-width="1.7"/>
    <polygon points="168,56 234,59 208,72 165,69" fill="${cfg.backingDeep}" stroke="${cfg.primary}" stroke-width="1.7"/>
    <polygon points="96,72 52,82 72,91 106,82" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.5"/>
    <polygon points="164,72 208,82 188,91 154,82" fill="${cfg.backingDeep}" stroke="${cfg.secondary}" stroke-width="1.5"/>
    <path d="M89 46L30 28M171 46L230 28M88 62L44 65M172 62L216 65M94 76L66 84M166 76L194 84" stroke="${cfg.edge}" stroke-width="1.5" stroke-opacity="0.92"/>
    <polygon points="130,3 139,18 130,25 121,18" fill="${cfg.edge}" stroke="${cfg.primary}" stroke-width="1.2"/>
    <polygon points="113,24 102,7 121,19" fill="${cfg.primary}" stroke="${cfg.edge}" stroke-width="0.9"/>
    <polygon points="147,24 158,7 139,19" fill="${cfg.primary}" stroke="${cfg.edge}" stroke-width="0.9"/>
    <polygon points="130,103 138,91 130,94 122,91" fill="${cfg.primary}" stroke="${cfg.edge}" stroke-width="0.9"/>
  </g>`;
}

function buildKillBadgeShield(tier, cfg, hotAccent) {
  const rimStroke = tier >= 5 ? 'url(#eq-kb-grad-t5)' : (hotAccent || cfg.primary);
  const innerStroke = tier >= 3 ? cfg.edge : cfg.secondary;
  if (tier === 1) {
    return `<g class="eq-kb-shield" data-part="shield-t1">
      <polygon points="130,22 166,58 130,94 94,58" fill="url(#eq-kb-grad-bg)" stroke="${rimStroke}" stroke-width="2.2"/>
      <polygon points="130,29 159,58 130,87 101,58" fill="none" stroke="${innerStroke}" stroke-opacity="0.45" stroke-width="1.1"/>
    </g>`;
  }
  if (tier === 2) {
    return `<g class="eq-kb-shield" data-part="shield-t2">
      <polygon points="130,19 164,37 168,68 130,96 92,68 96,37" fill="url(#eq-kb-grad-bg)" stroke="${rimStroke}" stroke-width="2.4"/>
      <polygon points="130,26 158,41 161,65 130,89 99,65 102,41" fill="none" stroke="${innerStroke}" stroke-opacity="0.55" stroke-width="1.2"/>
    </g>`;
  }
  return `<g class="eq-kb-shield" data-part="shield-t${tier}">
    <polygon points="130,18 162,32 172,58 159,81 130,97 101,81 88,58 98,32" fill="url(#eq-kb-grad-bg)" stroke="${rimStroke}" stroke-width="${tier >= 5 ? 2.8 : 2.5}"/>
    <polygon points="130,25 156,37 164,58 153,76 130,90 107,76 96,58 104,37" fill="none" stroke="${innerStroke}" stroke-opacity="0.62" stroke-width="1.25"/>
    <path d="M107 34l6-5M153 34l-6-5M105 82l7 5M155 82l-7 5" stroke="${cfg.edge}" stroke-width="1.5" stroke-opacity="0.82"/>
  </g>`;
}

function buildKillBadgeCore(type, cfg) {
  if (type === 'headshot') {
    const red = '#ff364c';
    const gold = '#ffd559';
    const spikes = [];
    for (let i = 0; i < 12; i++) {
      const rad = (i * 30 * Math.PI) / 180;
      const r0 = i % 2 === 0 ? 27 : 29;
      const r1 = i % 2 === 0 ? 41 : 35;
      spikes.push(`<line x1="${(130 + Math.cos(rad) * r0).toFixed(1)}" y1="${(58 + Math.sin(rad) * r0).toFixed(1)}" x2="${(130 + Math.cos(rad) * r1).toFixed(1)}" y2="${(58 + Math.sin(rad) * r1).toFixed(1)}" stroke="${i % 2 === 0 ? gold : red}" stroke-width="${i % 2 === 0 ? 2.1 : 1.5}"/>`);
    }
    return `<g class="eq-kb-type-fx eq-kb-fx-headshot" data-part="fx-headshot">
      <circle cx="130" cy="58" r="29" fill="none" stroke="${red}" stroke-width="2.4" stroke-dasharray="10 5"/>
      ${spikes.join('')}
    </g>
    <g class="eq-kb-core" data-part="core-headshot">
      <circle cx="130" cy="58" r="20" fill="${red}" fill-opacity="0.22" stroke="${gold}" stroke-width="2.2"/>
      <circle cx="130" cy="58" r="12" fill="none" stroke="${red}" stroke-width="1.8"/>
      <path d="M130 31v13M130 72v13M103 58h13M144 58h13" stroke="#fff7dc" stroke-width="2.3" stroke-linecap="square"/>
      <polygon points="130,50 138,58 130,66 122,58" fill="${gold}" stroke="#ffffff" stroke-width="1.2"/>
      <circle cx="130" cy="58" r="3" fill="#ffffff"/>
    </g>`;
  }
  if (type === 'knife') {
    const bladeBright = '#f0faff';
    const bladeEdge = '#c47dff';
    return `<g class="eq-kb-core" data-part="core-knife">
      <polygon points="103,33 114,35 153,74 157,83 148,79 109,40" fill="${bladeBright}" stroke="${bladeEdge}" stroke-width="1.2"/>
      <line x1="108" y1="38" x2="147" y2="77" stroke="#533273" stroke-width="1.2"/>
      <polygon points="157,33 146,35 107,74 103,83 112,79 151,40" fill="${bladeBright}" stroke="${bladeEdge}" stroke-width="1.2"/>
      <line x1="152" y1="38" x2="113" y2="77" stroke="#533273" stroke-width="1.2"/>
      <polygon points="130,49 139,58 130,67 121,58" fill="#180a26" stroke="#ffffff" stroke-width="1.6"/>
      <polygon points="130,53 135,58 130,63 125,58" fill="${bladeEdge}"/>
    </g>
    <g class="eq-kb-type-fx eq-kb-fx-knife" data-part="fx-knife">
      <polygon points="74,24 186,92 178,95 68,28" fill="#ffffff" fill-opacity="0.92"/>
      <polygon points="186,24 74,92 82,95 192,28" fill="${bladeEdge}" fill-opacity="0.9"/>
    </g>`;
  }
  if (type === 'sniper') {
    const beamCyan = '#6ef7ff';
    return `<g class="eq-kb-type-fx eq-kb-fx-sniper" data-part="fx-sniper">
      <rect x="6" y="55.5" width="248" height="5" fill="url(#eq-kb-grad-beam)" fill-opacity="0.65"/>
      <rect x="16" y="57.2" width="228" height="1.6" fill="#ffffff"/>
    </g>
    <g class="eq-kb-core" data-part="core-sniper">
      <circle cx="130" cy="58" r="21" fill="#071824b8" stroke="${beamCyan}" stroke-width="2"/>
      <circle cx="130" cy="58" r="14" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="6 4"/>
      <path d="M98 58h24M138 58h24M130 28v22M130 66v22" stroke="#e9feff" stroke-width="1.5"/>
      <path d="M114 55v6M120 56v4M140 56v4M146 55v6M127 42h6M127 74h6" stroke="${beamCyan}" stroke-width="1.2"/>
      <path d="M111 43l4-4h5M149 43l-4-4h-5M111 73l4 4h5M149 73l-4 4h-5" stroke="${cfg.edge}" stroke-width="1.3"/>
      <circle cx="130" cy="58" r="3.4" fill="#ff4d6a" stroke="#ffffff" stroke-width="1.2"/>
    </g>`;
  }
  if (type === 'pistol') {
    return `<g class="eq-kb-core" data-part="core-pistol">
      <circle cx="130" cy="58" r="22" fill="${cfg.backing}" stroke="${KB_TYPES.pistol.hot}" stroke-width="1.6"/>
      <path d="${sidearmPath}" transform="translate(109.6 37.6) scale(1.7)" fill="none" stroke="${KB_TYPES.pistol.hotGold}" stroke-width="1.4" stroke-linejoin="round"/>
    </g>`;
  }
  return `<g class="eq-kb-core" data-part="core-normal">
    <polygon points="130,38 148,50 144,69 130,78 116,69 112,50" fill="${cfg.primary}" fill-opacity="0.22" stroke="${cfg.edge}" stroke-width="1.9"/>
    <polygon points="120,54 128,58 121,61" fill="${cfg.edge}"/>
    <polygon points="140,54 132,58 139,61" fill="${cfg.edge}"/>
    <path d="M124 68h12M127 72h6" stroke="${cfg.primary}" stroke-width="1.8" stroke-linecap="square"/>
    <path d="M130 33v5M130 78v5M106 58h6M148 58h6" stroke="${cfg.primary}" stroke-width="1.6"/>
  </g>
  <g class="eq-kb-type-fx eq-kb-fx-normal" data-part="fx-normal">
    <polygon points="130,28 160,58 130,88 100,58" fill="none" stroke="${cfg.edge}" stroke-opacity="0.85" stroke-width="1.4"/>
  </g>`;
}

function buildKillBadgePips(streak, tier, cfg) {
  const count = Math.min(5, Math.max(1, streak));
  const spacing = 14;
  const startX = 130 - ((count - 1) * spacing) / 2;
  const pips = [];
  for (let i = 0; i < count; i++) {
    const cx = startX + i * spacing;
    const cy = 111;
    if (tier >= 5) {
      pips.push(`<polygon points="${cx},${cy - 5.5} ${cx + 2},${cy - 1.8} ${cx + 5.5},${cy} ${cx + 2},${cy + 1.8} ${cx},${cy + 5.5} ${cx - 2},${cy + 1.8} ${cx - 5.5},${cy} ${cx - 2},${cy - 1.8}" fill="${cfg.edge}" stroke="${cfg.primary}" stroke-width="0.9"/>`);
    } else {
      pips.push(`<polygon points="${cx},${cy - 4.4} ${cx + 4.4},${cy} ${cx},${cy + 4.4} ${cx - 4.4},${cy}" fill="${cfg.edge}" stroke="${cfg.primary}" stroke-width="1.1"/>`);
    }
  }
  return `<g class="eq-kb-pips" data-part="streak-pips">${pips.join('')}</g>`;
}

function buildKillBadgeSvg({ streak, tier, type }) {
  const cfg = KB_TIERS[tier];
  const hotAccent = type === 'headshot' ? '#ff4a4f' : (type === 'sniper' ? '#6ef7ff' : null);
  return `<defs>
    <linearGradient id="eq-kb-grad-bg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${cfg.backing}"/>
      <stop offset="100%" stop-color="${cfg.backingDeep}"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-t5" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff8d6"/>
      <stop offset="48%" stop-color="#ffd24c"/>
      <stop offset="100%" stop-color="#ff3d6e"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-beam" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#6ef7ff" stop-opacity="0"/>
      <stop offset="18%" stop-color="#6ef7ff" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="82%" stop-color="#6ef7ff" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#6ef7ff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="eq-kb-clip-sheen"><rect x="8" y="6" width="244" height="98" rx="4"/></clipPath>
  </defs>
  ${buildKillBadgeWings(tier, cfg)}
  ${buildKillBadgeShield(tier, cfg, hotAccent)}
  ${buildKillBadgeCore(type, cfg)}
  <g clip-path="url(#eq-kb-clip-sheen)"><rect class="eq-kb-sheen-bar" x="112" y="4" width="38" height="106" fill="url(#eq-kb-grad-sheen)"/></g>
  ${buildKillBadgePips(streak, tier, cfg)}`;
}
const matchScreen = (kind) => kind === 'playing' || kind === 'backpack';
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const clock = (seconds = 0) => {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export function createUI(root, { district = 'cyber', lan = false, onLobby, onDistrict, onMenu, onStart, onResume, onRestart, onQuality, onVolume, onSensitivity, onPrimary, onCloseBackpack, onStyles, onScopeFire } = {}) {
  let currentDistrict;
  const menuKeyLabel = lan ? '对局菜单' : '暂停';
  const rightClickLabel = '步枪与手枪按住瞄准／狙击点击开镜（射击后自动关镜）／持刀重刺';
  const districtPicker = lan ? '' : `<div class="eq-district" data-eq="district" role="group" aria-label="选择地图">
    <strong>选择地图</strong>
    <div class="eq-district-options">
      ${DISTRICT_IDS.map(districtOption).join('')}
    </div>
  </div>`;
  const shell = document.createElement('div');
  shell.className = 'eq-ui';
  shell.innerHTML = `
    <div class="eq-hud" hidden>
      <div class="eq-hud-shade" aria-hidden="true"></div>
      <div class="eq-scope" data-testid="sniper-scope" aria-hidden="true" hidden></div>
      <div class="eq-damage" aria-hidden="true"><i></i></div>
      <div class="eq-radar">
        <div class="eq-radar-label"><span></span><span>N&nbsp; ↑</span></div>
        <canvas class="eq-radar-canvas" width="176" height="176"></canvas>
        <div class="eq-radar-caption"><i></i> 近距感应 <span></span></div>
      </div>
      <div class="eq-clock eq-glass">
        <span class="eq-eyebrow">${lan ? '联机死斗' : '个人死斗'}</span>
        <strong data-testid="timer">00:00</strong>
        <div><span data-eq="kills">0</span> 淘汰 <i></i> <span data-eq="deaths">0</span> 阵亡</div>
      </div>
      <div class="eq-feed" aria-label="淘汰记录"></div>
      <div class="eq-cross" aria-hidden="true" hidden><i></i><i></i><i></i><i></i><b></b></div>
      <div class="eq-hit" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="eq-kb-stage" aria-live="polite">
        <div class="eq-kill-badge" data-testid="kill-badge" data-streak="0" data-headshot="false" data-weapon="rifle" data-kill-type="normal" data-tier="1" data-active="false" role="status" hidden>
          <div class="eq-kb-halo" aria-hidden="true"></div>
          <div class="eq-kb-shockwave eq-kb-shock-inner" aria-hidden="true"></div>
          <div class="eq-kb-shockwave eq-kb-shock-outer" aria-hidden="true"></div>
          <div class="eq-kb-particles" aria-hidden="true"></div>
          <svg class="eq-kb-glyph" data-eq="badge-glyph" viewBox="0 0 260 128" fill="none" aria-hidden="true"></svg>
          <div class="eq-kb-caption">
            <span class="eq-kb-title" data-eq="kb-title">击杀</span>
            <span class="eq-kb-sub" data-eq="kb-sub">KILL · ×1</span>
            <span class="eq-kb-type-pill" data-eq="kb-pill" hidden>爆头</span>
          </div>
        </div>
      </div>
      <div class="eq-notice" role="status" hidden></div>
      <div class="eq-respawn eq-glass" hidden>
        <span class="eq-eyebrow">重生中</span><strong>0.0</strong><span>秒后返回对局</span>
      </div>
      <div class="eq-status eq-glass">
        <div class="eq-hud-label"><span>状态</span><span class="eq-label-en">VITALS</span></div>
        <div class="eq-vitals"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12h4l3-6 4 12 3-6h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><strong data-testid="hp">100</strong><span>生命值</span></div>
        <div class="eq-healthbar" aria-hidden="true"><i></i></div>
        <div class="eq-posture" data-eq="posture">姿势 / 站立</div>
      </div>
      <div class="eq-loadout eq-glass">
        <div class="eq-hud-label"><span data-eq="weapon-slot">主武器</span><span class="eq-label-en" data-eq="weapon-slot-en">01 / PRIMARY</span></div>
        <div class="eq-vitals" data-eq="weapon-ammo"><strong data-testid="ammo">0</strong><i>/</i><span data-testid="reserve">0</span></div>
        <strong class="eq-weapon-name" data-eq="knife-name" hidden>蝴蝶刀</strong>
        <div class="eq-weapon-state" data-eq="weapon-state">弹匣 / 备弹</div>
      </div>
      <div class="eq-shortcuts"><kbd data-bindings="scores"></kbd> 战绩 <i></i> <kbd data-bindings="backpack"></kbd> 背包 <i></i> <kbd>Esc</kbd> ${menuKeyLabel}</div>
      <div class="eq-fps"><span data-eq="fps">0</span> FPS</div>
      <div class="eq-board eq-glass${lan ? ' eq-board-lan' : ''}" aria-label="计分板" hidden>
        <div class="eq-board-top"><div><span class="eq-eyebrow">MATCH REPORT</span><h2>对局战绩</h2></div><span><kbd data-bindings="scores"></kbd> 暂显</span></div>
        <table><thead><tr><th scope="col">排名</th><th scope="col">玩家</th>${lan ? '<th scope="col">角色</th>' : ''}<th scope="col">淘汰</th><th scope="col">阵亡</th></tr></thead><tbody></tbody></table>
      </div>
    </div>

    <div class="eq-menu">
      <div class="eq-scrim" aria-hidden="true"></div>
      <div class="eq-menu-frame" aria-hidden="true"></div>
      <div class="eq-menu-scroll">
        <header class="eq-masthead">
          <div class="eq-brand">${marker}<div><strong></strong><span></span></div></div>
          <div class="eq-mast-tag"><i></i><div><strong>${lan ? 'LAN 对战' : '本地对局'}</strong><span>${lan ? 'LOCAL NETWORK' : 'OFFLINE&nbsp; / &nbsp;PC'}</span></div></div>
        </header>

        <div class="eq-menu-main">
          <div class="eq-chapter" data-eq="chapter"></div>
          <div data-eq-panel="start">
            <h1 class="eq-hero" lang="en"></h1>
            <p class="eq-hero-cn"></p>
            <p class="eq-description"></p>
            ${districtPicker}
            <div class="eq-start-actions">
              <button class="eq-button eq-primary" type="button" data-testid="start"><span>${reticle} ${lan ? '进入对局' : '开始对局'}</span>${arrow}</button>
              ${lan ? '' : `<a class="eq-button eq-lan-entry" data-testid="lan-entry">局域网大厅${arrow}</a>`}
            </div>
            ${lan ? '<button class="eq-quiet" type="button" data-eq-action="lobby">离开对局，返回联机房间</button>' : ''}
          </div>
          <div data-eq-panel="pause" hidden>
            <h1 class="eq-section-title">${lan ? menuKeyLabel : '对局暂停'}<span>.</span></h1>
            <p class="eq-description">${lan ? '联机对局仍在进行。' : ''}点击继续对局以重新锁定鼠标。</p>
            <button class="eq-button eq-primary" type="button" data-testid="resume"><span>${reticle} 继续对局</span>${arrow}</button>
            ${lan ? '<button class="eq-quiet" type="button" data-eq-action="lobby">返回联机房间</button>' : '<button class="eq-quiet" type="button" data-eq-action="restart">重新开始</button>'}
            ${lan ? '' : '<button class="eq-quiet" type="button" data-eq-action="menu">返回主菜单</button>'}
          </div>
          <div data-eq-panel="results" hidden>
            <h1 class="eq-section-title">对局结束<span>.</span></h1>
            <div class="eq-results" aria-label="本局战绩">
              <div><span>排名</span><strong data-eq="rank">—</strong></div>
              <div><span>淘汰</span><strong data-eq="result-kills">0</strong></div>
              <div><span>阵亡</span><strong data-eq="result-deaths">0</strong></div>
            </div>
            ${districtPicker}
            <button class="eq-button eq-primary" type="button" ${lan ? 'data-eq-action="lobby"' : 'data-testid="replay" data-eq-action="restart"'}><span>${reticle} ${lan ? '返回联机房间' : '再来一局'}</span>${arrow}</button>
          </div>
          <div data-eq-panel="error" hidden>
            <h1 class="eq-section-title" data-eq="error-title">无法进入对局<span>.</span></h1>
            <p class="eq-description" data-eq="error-message">游戏未能启动。请尝试刷新页面。</p>
            ${lan ? `<button class="eq-button eq-primary" type="button" data-eq-action="lobby"><span>返回联机房间</span>${arrow}</button>` : ''}
          </div>
          <p class="eq-menu-message" data-eq="menu-message" role="status" hidden></p>
        </div>

        <aside class="eq-settings eq-glass" aria-label="对局设置">
          <header><div><span class="eq-eyebrow">CONFIG / 01</span><h2>对局设置</h2></div><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 4v16m7-16v16m7-16v16M2 9h6m1 6h6m1-8h6" stroke="currentColor" stroke-width="1.25"/></svg></header>
          <label class="eq-setting-row" for="eq-quality"><span>画面质量</span><select id="eq-quality" data-testid="quality"><option value="auto" selected>自动（推荐）</option><option value="ultra">极清 2K 超采样</option><option value="high">极清</option><option value="balanced">均衡</option><option value="fast">流畅</option></select></label>
          <label class="eq-setting-row" for="eq-frame-rate"><span>帧率</span><select id="eq-frame-rate" data-testid="frame-rate"><option value="full" selected>跟随显示器</option><option value="half">半帧（省电）</option></select></label>
          <label class="eq-setting-row" for="eq-volume"><span>主音量 <output for="eq-volume">65%</output></span><input id="eq-volume" data-testid="volume" type="range" min="0" max="1" step="0.01" value="0.65"></label>
          <label class="eq-setting-row" for="eq-sensitivity"><span>鼠标灵敏度 <output for="eq-sensitivity">1.00</output></span><input id="eq-sensitivity" data-testid="sensitivity" type="range" min="0.3" max="2.5" step="0.05" value="1"></label>
          <label class="eq-setting-row" for="eq-crosshair-style"><span>准星</span><select id="eq-crosshair-style" data-testid="crosshair-style"><option value="cross">十字</option><option value="dot">点</option></select></label>
          <label class="eq-setting-row" for="eq-auto-rezoom"><span>狙击枪开枪后自动回镜</span><select id="eq-auto-rezoom" data-testid="auto-rezoom"><option value="on">开启</option><option value="off">关闭</option></select></label>
          <div class="eq-setting-row"><span>操作键位</span><button class="eq-config-button" type="button" data-testid="edit-bindings" aria-haspopup="dialog" aria-controls="eq-bindings">编辑键位</button></div>
          <div class="eq-setting-row"><span>模型展示台</span><a class="eq-config-button" href="./armory.html" target="_blank" rel="noopener">打开 3D 展示台</a></div>
        </aside>

        <footer class="eq-menu-footer">
          <div class="eq-instructions"><span class="eq-eyebrow">操作指引</span><div>${controlItems.map(([key, label]) => `<span>${Array.isArray(key) ? `<kbd data-bindings="${key.join(' ')}"></kbd>` : `<kbd>${key}</kbd>`} ${label}</span>`).join('')}<span><kbd>右键</kbd> ${lan ? '瞄准' : '瞄准 / 重刺'}</span><span><kbd>Esc</kbd> ${menuKeyLabel}</span></div></div>
          <span class="eq-footer-id"></span>
        </footer>
      </div>
    </div>

    <dialog class="eq-backpack eq-glass" data-testid="backpack" aria-labelledby="eq-backpack-title" aria-describedby="eq-backpack-description">
      <header>
        <div><span class="eq-eyebrow"></span><h2 id="eq-backpack-title">对局背包<span>.</span></h2></div>
        <button class="eq-config-button eq-backpack-close" type="button" data-testid="backpack-close" aria-label="关闭背包"><span>关闭</span><kbd>Esc</kbd></button>
      </header>
      <div class="eq-backpack-body">
        <p id="eq-backpack-description">选择本局主武器。手枪始终在副武器槽，不受主武器选择影响。外观仅本机显示。${lan ? '联机对局仍在进行。' : ''}</p>
        <div class="eq-primary-grid">
          ${primaryOptions.map((option) => `<button class="eq-primary-card" type="button" data-testid="backpack-${option.kind}" aria-pressed="false">
            <span class="eq-primary-index"><kbd>${option.key}</kbd><span>${option.role}</span></span>
            ${primaryArt(option)}
            <strong>${option.name}</strong>
            <span class="eq-primary-desc">${option.description}</span>
            <span class="eq-primary-status" aria-hidden="true"><span>选用</span>${arrow}</span>
          </button>`).join('')}
        </div>
        <section class="eq-sidearm" data-testid="backpack-pistol" aria-labelledby="eq-sidearm-title">
          <div class="eq-sidearm-head">
            <div>
              <span class="eq-eyebrow">副武器 · 已装配</span>
              <h3 id="eq-sidearm-title">${sidearmGlyph}<span data-eq="sidearm-name">手枪</span></h3>
            </div>
            <span class="eq-sidearm-shortcut">对局中 <kbd data-bindings="pistol"></kbd> 切换</span>
          </div>
          <p>${LAN_WEAPONS.pistol.capacity} 发弹匣 / ${LAN_WEAPONS.pistol.spare} 发备弹 · 半自动 · 右键按住瞄准</p>
          ${styleOptions('pistol', '手枪')}
          <a class="eq-backpack-link" data-testid="pistol-armory-link" href="./armory.html?category=pistol&amp;view=orbit" target="_blank" rel="noopener">在 3D 展示台查看这款手枪 →</a>
        </section>
        <section class="eq-style-picker" aria-label="外观方案自选">
          <div class="eq-style-head">
            <div><span class="eq-eyebrow">ARMORY / STYLE</span><h3>外观方案自选</h3></div>
            <div class="eq-preset-pills" role="group" aria-label="整套外观预设">
              ${STYLE_PRESETS.map((preset) => `<button class="eq-preset-pill" type="button" data-style-preset="${preset.id}" aria-pressed="false">${preset.name}</button>`).join('')}
            </div>
          </div>
          <div class="eq-style-rows">
            ${styleCategories.map(({ key, label }) => `<div class="eq-style-row" data-style-category="${key}">
              <span class="eq-style-label">${label}</span>
              ${styleOptions(key, label)}
            </div>`).join('')}
          </div>
        </section>
      </div>
      <footer><span>背包内 <kbd>1</kbd> <kbd>2</kbd> 选主武器</span><a class="eq-backpack-link" href="./armory.html" target="_blank" rel="noopener">打开 3D 展示台 →</a><span><kbd data-bindings="backpack"></kbd> / <kbd>Esc</kbd> 关闭背包</span></footer>
    </dialog>

    <dialog class="eq-binding-dialog eq-glass" id="eq-bindings" aria-labelledby="eq-binding-title">
      <header><div><span class="eq-eyebrow">CONFIG / 02</span><h2 id="eq-binding-title">编辑键位</h2></div><button class="eq-config-button" type="button" data-eq="close-bindings" autofocus>关闭</button></header>
      <div class="eq-binding-body">
        <p>选择要修改的键位，再按下新键。按 Esc 取消输入。</p>
        <div class="eq-binding-grid">${Object.entries(BINDING_LABELS).map(([action, label]) => `
          <div class="eq-binding-row"><span id="eq-bind-label-${action}">${label}</span><button class="eq-config-button" type="button" data-bind-action="${action}" aria-labelledby="eq-bind-label-${action} eq-bind-key-${action}"><kbd id="eq-bind-key-${action}" data-bindings="${action}"></kbd></button></div>`).join('')}</div>
        <p class="eq-binding-fixed"><kbd>左键</kbd> 攻击 · <kbd>右键</kbd> ${rightClickLabel} · <kbd>滚轮</kbd> 切换武器 · <kbd>Esc</kbd> ${menuKeyLabel}（固定）</p>
      </div>
      <footer>
        <p class="eq-binding-status" data-eq="binding-status" role="status"></p>
        <div class="eq-binding-buttons">
          <button class="eq-config-button" type="button" data-eq="reset-bindings">恢复默认键位</button>
          <button class="eq-config-button" type="button" data-eq="cancel-binding" hidden>取消输入</button>
          <button class="eq-config-button" type="button" data-eq="swap-binding" hidden>交换键位</button>
        </div>
      </footer>
    </dialog>`;
  root.append(shell);
  const mapButtons = shell.querySelectorAll('[data-eq="district"] [data-map]');
  for (const button of mapButtons) {
    button.addEventListener('click', () => {
      if (button.dataset.map !== currentDistrict) onDistrict?.(button.dataset.map);
    });
  }
  shell.querySelector('[data-eq-action="menu"]')?.addEventListener('click', onMenu);

  const find = (selector) => shell.querySelector(selector);
  const named = (name) => find(`[data-eq="${name}"]`);
  const test = (name) => find(`[data-testid="${name}"]`);
  const panels = [...shell.querySelectorAll('[data-eq-panel]')];
  const hud = find('.eq-hud');
  const menu = find('.eq-menu');
  const menuScroll = find('.eq-menu-scroll');
  const menuMessage = named('menu-message');
  const chapter = named('chapter');
  const controls = find('.eq-settings');
  const instructions = find('.eq-instructions');
  const bindingDialog = find('.eq-binding-dialog');
  const backpackDialog = test('backpack');
  const sidearmName = named('sidearm-name');
  const pistolArmoryLink = test('pistol-armory-link');
  const primaryCards = primaryOptions.map(({ kind, key }) => ({ kind, code: `Digit${key}`, button: test(`backpack-${kind}`) }));
  const bindingStatus = named('binding-status');
  const bindingButtons = [...bindingDialog.querySelectorAll('[data-bind-action]')];
  const bindingHints = [...shell.querySelectorAll('[data-bindings]')].map((node) => [node, node.dataset.bindings.split(' ')]);
  const cancelBinding = named('cancel-binding');
  const swapBinding = named('swap-binding');
  const hp = test('hp');
  const ammo = test('ammo');
  const reserve = test('reserve');
  const timer = test('timer');
  const matchClock = find('.eq-clock');
  const kills = named('kills');
  const deaths = named('deaths');
  const fps = named('fps');
  const weaponSlot = named('weapon-slot');
  const weaponSlotEn = named('weapon-slot-en');
  const weaponAmmo = named('weapon-ammo');
  const knifeName = named('knife-name');
  const weaponState = named('weapon-state');
  const health = find('.eq-status');
  const healthBar = find('.eq-healthbar');
  const loadout = find('.eq-loadout');
  const board = find('.eq-board');
  const tbody = board.querySelector('tbody');
  const cross = find('.eq-cross');
  const scope = test('sniper-scope');
  const hit = find('.eq-hit');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let hitPulse;
  const damage = find('.eq-damage');
  const feed = find('.eq-feed');
  const killBadge = test('kill-badge');
  const killBadgeGlyph = killBadge.querySelector('[data-eq="badge-glyph"]');
  const killBadgeParticles = killBadge.querySelector('.eq-kb-particles');
  const killBadgeTitle = named('kb-title');
  const killBadgeSub = named('kb-sub');
  const killBadgePill = named('kb-pill');
  const callout = find('.eq-notice');
  const respawn = find('.eq-respawn');
  const respawnTime = respawn.querySelector('strong');
  const radar = find('.eq-radar-canvas');
  const radarContext = radar.getContext('2d');
  const radarInk = {
    arcade: ['#77ffe8', '#c9d5ed', '#64ffde', '#ff797c', '#fff0bd', '#141b35'],
    cyber: ['#5ce9f1', '#7cdde3', '#47edee', '#ff6ab7', '#d7ffff', '#081c28'],
    harbor: ['#efbc8c', '#d7ae83', '#f3a65b', '#ff916b', '#fff0cf', '#20150e'],
    ridge: ['#88cfff', '#bcdfff', '#83ceff', '#ff944e', '#f3ffff', '#092338'],
    ruins: ['#ffd2a6', '#ffc095', '#60eddb', '#ff896c', '#ddfffa', '#2f1414'],
    garden: ['#b9fbd3', '#aff8c2', '#7cffbb', '#fd888b', '#ecfffa', '#0e281d'],
  };
  const settings = loadSettings();
  const styles = loadStyles();
  const scopeOverlay = createScopeOverlay(scope, { style: styles.sniper });
  const presetButtons = [...backpackDialog.querySelectorAll('[data-style-preset]')];
  const styleButtons = [...backpackDialog.querySelectorAll('[data-style-cat]')];
  let editing = null;
  let conflict = null;
  let current = '';
  let primary = 'rifle';
  let lastState;
  let boardKey = '';
  let radarTime = -Infinity;
  let noticeTimeout;
  let killStreak = 0;
  let wasDead = false;
  let badgeAnims = [];
  let scopeActive = false;
  let scopeSwayX = 0;
  let scopeSwayY = 0;
  let lastScopeTick = null;
  let lastSniperShot = 0;
  let crossDisplay = 'hidden', crossTone = 'neutral';

  document.addEventListener('mousemove', (event) => {
    if (!scopeActive) return;
    scopeSwayX = clamp(scopeSwayX + (event.movementX || 0) * 0.012, -1, 1);
    scopeSwayY = clamp(scopeSwayY + (event.movementY || 0) * 0.012, -1, 1);
  }, { passive: true });

  function setDistrict(id) {
    const info = districtInfo(id);
    const [title, subtitle] = info.en.split(' ');
    currentDistrict = shell.dataset.district = info.id;
    lastState = null;
    radarTime = -Infinity;
    setText(find('.eq-radar-label span'), info.radar);
    radar.setAttribute('aria-label', info.radar.replace(/图$/, '') + '雷达');
    setText(find('.eq-radar-caption span'), `${info.code}·${info.number}`);
    setText(find('.eq-brand strong'), info.name);
    setText(find('.eq-brand span'), info.en);
    chapter.innerHTML = `<span>${info.number}</span><i></i><span>${info.chapter}</span>`;
    const hero = find('.eq-hero');
    hero.setAttribute('aria-label', info.en);
    hero.innerHTML = `${title}<span>${subtitle}<span class="eq-title-stop">.</span></span>`;
    find('.eq-hero-cn').innerHTML = `<i></i> ${[...info.name].join(' ')} <span>·</span> ${lan ? '联机死斗' : '单机死斗'}`;
    find('[data-eq-panel="start"] .eq-description').innerHTML =
      `${lan ? '与同一房间的玩家对战。' : info.description}<span>淘汰得分，阵亡后自动重生。</span>`;
    find('.eq-footer-id').innerHTML = `${info.name} <i></i> ${info.code} / ${info.number}`;
    setText(backpackDialog.querySelector('.eq-eyebrow'), `${info.code} / ${info.number} · FIELD LOADOUT`);
    if (test('lan-entry')) test('lan-entry').href = '/?lan=1&map=' + currentDistrict;
    for (const button of mapButtons) {
      const selected = button.dataset.map === currentDistrict;
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('span').hidden = !selected;
    }
  }
  setDistrict(district);

  const quality = test('quality');
  quality.value = settings.quality;
  quality.addEventListener('change', () => {
    if(roomSession?.video){
      if(quality.value==='fast')onQuality('fast');
      return;
    }
    settings.quality = quality.value;
    saveSettings(settings);
    onQuality?.(settings.quality);
  });
  const frameRate = test('frame-rate');
  frameRate.value = settings.frameRate;
  frameRate.addEventListener('change', () => {
    settings.frameRate = frameRate.value;
    saveSettings(settings);
  });
  const autoRezoom = test('auto-rezoom');
  autoRezoom.value = settings.autoRezoom ? 'on' : 'off';
  autoRezoom.addEventListener('change', () => {
    settings.autoRezoom = autoRezoom.value === 'on';
    saveSettings(settings);
  });
  const autoOption = quality.querySelector('option[value="auto"]');
  function setAutoQuality(pick) {
    const name = { ultra: '极清 2K 超采样', high: '极清', balanced: '均衡', fast: '流畅' }[pick];
    autoOption.textContent = name ? `自动（当前：${name}）` : '自动（推荐）';
  }
  const crosshairStyle = test('crosshair-style');
  const crosshairStyleKey = 'ember-quay.crosshair-style';
  try { if (localStorage.getItem(crosshairStyleKey) === 'dot') crosshairStyle.value = 'dot'; } catch { /* Storage may be unavailable. */ }
  cross.dataset.shape = crosshairStyle.value;
  crosshairStyle.addEventListener('change', () => {
    cross.dataset.shape = crosshairStyle.value;
    try { localStorage.setItem(crosshairStyleKey, crosshairStyle.value); } catch { /* Keep the live choice. */ }
  });
  for (const [key, handler, format] of [
    ['volume', onVolume, (x) => `${Math.round(x * 100)}%`],
    ['sensitivity', onSensitivity, (x) => x.toFixed(2)],
  ]) {
    const slider = test(key);
    const output = slider.closest('label').querySelector('output');
    const paint = () => {
      const x = Number(slider.value);
      slider.style.setProperty('--eq-range', `${100 * (x - slider.min) / (slider.max - slider.min)}%`);
      output.value = format(x);
      return x;
    };
    slider.value = settings[key];
    settings[key] = paint();
    slider.addEventListener('input', () => {
      settings[key] = paint();
      saveSettings(settings);
      handler?.(settings[key]);
    });
  }

  function paintBindings() {
    for (const [node, actions] of bindingHints) {
      setText(node, actions.map((action) => keyLabel(settings.bindings[action])).join(' '));
    }
    for (const button of bindingButtons) {
      button.classList.toggle('is-editing', button.dataset.bindAction === editing);
    }
    cancelBinding.hidden = !editing;
    swapBinding.hidden = !conflict;
  }

  function bindingMessage(text, warning = false) {
    setText(bindingStatus, text);
    bindingStatus.classList.toggle('is-warning', warning);
  }

  function endBinding(text, restoreFocus = true) {
    const action = editing;
    editing = conflict = null;
    paintBindings();
    bindingMessage(text);
    if (restoreFocus && action) {
      bindingButtons.find((button) => button.dataset.bindAction === action)?.focus();
    }
  }

  for (const button of bindingButtons) button.addEventListener('click', () => {
    editing = button.dataset.bindAction;
    conflict = null;
    paintBindings();
    bindingMessage(`正在设置「${BINDING_LABELS[editing]}」：请按下新键，或按 Esc 取消。`);
    button.focus();
  });
  test('edit-bindings').addEventListener('click', () => bindingDialog.showModal());
  named('close-bindings').addEventListener('click', () => bindingDialog.close());
  bindingDialog.addEventListener('close', () => endBinding('请选择要修改的键位。', false));
  bindingDialog.addEventListener('cancel', (event) => {
    if (!editing) return;
    event.preventDefault();
    endBinding('已取消，未修改键位。');
  });
  cancelBinding.addEventListener('click', () => endBinding('已取消，未修改键位。'));
  named('reset-bindings').addEventListener('click', () => {
    Object.assign(settings.bindings, DEFAULT_BINDINGS);
    saveSettings(settings);
    endBinding('已恢复默认键位。', false);
  });
  swapBinding.addEventListener('click', () => {
    if (!editing || !conflict) return;
    [settings.bindings[editing], settings.bindings[conflict]] = [settings.bindings[conflict], settings.bindings[editing]];
    saveSettings(settings);
    endBinding(`已交换「${BINDING_LABELS[editing]}」和「${BINDING_LABELS[conflict]}」的键位。`);
  });
  bindingDialog.addEventListener('keydown', (event) => {
    if (!editing || event.isComposing) return;
    const { code } = event;
    // Do not intercept browser shortcuts; a standalone Control key can itself be bound.
    const controlKey = code === 'ControlLeft' || code === 'ControlRight';
    if (event.altKey || event.metaKey || (event.ctrlKey && !controlKey)) return;
    // During conflict resolution, keep keyboard navigation and button activation available.
    if (conflict && !event.repeat && ['Tab', 'Enter', 'NumpadEnter', 'Space'].includes(code)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (code === 'Escape') {
      endBinding('已取消，未修改键位。');
      return;
    }
    const taken = Object.keys(settings.bindings).find((action) => action !== editing && settings.bindings[action] === code);
    if ((isBindingCode(code) && !isBindingCode(code, editing)) || (taken && !isBindingCode(settings.bindings[editing], taken))) {
      conflict = null;
      paintBindings();
      bindingMessage('主键区 1 / 2 在背包内用于选枪，请为背包选择其他按键。', true);
      return;
    }
    if (!isBindingCode(code)) {
      if (!conflict) bindingMessage('此键或组合键不可绑定，请换一个键。', true);
      return;
    }
    if (taken) {
      conflict = taken;
      paintBindings();
      bindingMessage(`${keyLabel(code)} 已用于「${BINDING_LABELS[taken]}」。按其他键重试，或选择交换键位。`, true);
      swapBinding.focus();
      return;
    }
    settings.bindings[editing] = code;
    saveSettings(settings);
    endBinding(`已将「${BINDING_LABELS[editing]}」设为 ${keyLabel(code)}。`);
  }, true);
  endBinding('请选择要修改的键位。', false);

  const clearKillBadgeMotion = () => {
    for (const anim of badgeAnims) {
      try { anim.cancel(); } catch { /* Animation already ended. */ }
    }
    badgeAnims = [];
    killBadge.classList.remove('is-active', 'is-holding', 'is-double-ring');
    killBadgeParticles.replaceChildren();
  };

  // Start the hold only once the entrance was presented. Wall-clock timers
  // can expire before the first paint during a long WebGL frame.
  killBadge.addEventListener('animationend', event => {
    if (event.target !== killBadge || killBadge.hidden) return;
    if (event.animationName === 'eq-kb-enter' || event.animationName === 'eq-kb-enter-reduced') {
      killBadge.classList.add('is-holding');
    } else if (killBadge.classList.contains('is-holding') &&
        (event.animationName === 'eq-kb-exit' || event.animationName === 'eq-kb-exit-reduced')) {
      clearKillBadgeMotion();
      killBadge.hidden = true;
      killBadge.dataset.active = 'false';
    }
  });

  function resetKillBadge() {
    clearKillBadgeMotion();
    killStreak = 0;
    killBadge.hidden = true;
    killBadge.dataset.streak = '0';
    killBadge.dataset.headshot = 'false';
    killBadge.dataset.weapon = 'rifle';
    killBadge.dataset.killType = 'normal';
    killBadge.dataset.tier = '1';
    killBadge.dataset.active = 'false';
  }

  const clearFeedback = () => {
    feed.replaceChildren();
    clearTimeout(noticeTimeout);
    callout.hidden = true;
    resetKillBadge();
    hitPulse?.cancel();
    damage.classList.remove('is-active');
  };
  test('start').addEventListener('click', () => {
    clearFeedback();
    onStart?.();
  });
  test('resume').addEventListener('click', () => onResume?.());
  for (const button of shell.querySelectorAll('[data-eq-action="restart"]')) {
    button.addEventListener('click', () => {
      clearFeedback();
      onRestart?.();
    });
  }

  for (const button of shell.querySelectorAll('[data-eq-action="lobby"]')) {
    button.addEventListener('click', () => onLobby?.());
  }

  const requestCloseBackpack = () => onCloseBackpack?.();
  test('backpack-close').addEventListener('click', requestCloseBackpack);
  for (const { kind, button } of primaryCards) button.addEventListener('click', () => onPrimary?.(kind));
  function paintStyles() {
    setText(sidearmName, getStyleMeta('pistol', styles.pistol).name);
    pistolArmoryLink.setAttribute('href', `./armory.html?category=pistol&view=orbit&pistol=${styles.pistol}`);
    for (const button of styleButtons) {
      button.setAttribute('aria-pressed', String(styles[button.dataset.styleCat] === button.dataset.styleId));
    }
    for (const button of presetButtons) {
      const preset = STYLE_PRESETS.find((item) => item.id === button.dataset.stylePreset);
      const active = Boolean(preset && Object.entries(preset.styles).every(([key, value]) => styles[key] === value));
      button.setAttribute('aria-pressed', String(active));
    }
  }
  function applyStyleChange(next) {
    Object.assign(styles, saveStyles(next));
    scopeOverlay.setStyle(styles.sniper);
    paintStyles();
    onStyles?.({ ...styles });
  }
  function syncStylesFromStorage() {
    const loaded = loadStyles();
    const changed = Object.keys(loaded).some((k) => styles[k] !== loaded[k]);
    if (!changed) return false;
    Object.assign(styles, loaded);
    scopeOverlay.setStyle(styles.sniper);
    paintStyles();
    onStyles?.({ ...styles });
    return true;
  }
  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      const preset = STYLE_PRESETS.find((item) => item.id === button.dataset.stylePreset);
      if (preset) applyStyleChange(preset.styles);
    });
  }
  for (const button of styleButtons) {
    button.addEventListener('click', () => {
      applyStyleChange({ ...styles, [button.dataset.styleCat]: button.dataset.styleId });
    });
  }
  paintStyles();
  backpackDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    requestCloseBackpack();
  });
  for (const type of ['mousedown', 'mouseup', 'mousemove', 'click', 'wheel', 'contextmenu']) {
    backpackDialog.addEventListener(type, (event) => {
      if (type === 'contextmenu') event.preventDefault();
      event.stopPropagation();
    });
  }
  window.addEventListener('keydown', (event) => {
    if (!backpackDialog.open) return;
    event.stopImmediatePropagation();
    const { code } = event;
    const control = code === 'ControlLeft' || code === 'ControlRight';
    if (event.isComposing || event.altKey || event.metaKey || (event.ctrlKey && !control)) return;
    if (code === 'Escape' || code === settings.bindings.backpack) {
      event.preventDefault();
      if (!event.repeat) requestCloseBackpack();
    } else {
      const option = primaryCards.find((item) => code === item.code);
      if (!option) return;
      event.preventDefault();
      if (!event.repeat) onPrimary?.(option.kind);
    }
  }, true);

  function backpack(open, next = primary) {
    if (!open || !matchScreen(current)) {
      if (backpackDialog.open) backpackDialog.close();
    } else {
      primary = next === 'sniper' ? 'sniper' : 'rifle';
      for (const { kind, button } of primaryCards) {
        const active = kind === primary;
        button.setAttribute('aria-pressed', String(active));
        setText(button.querySelector('.eq-primary-status > span'), active ? '已装配' : '选用');
      }
      paintStyles();
      if (!backpackDialog.open) {
        backpackDialog.showModal();
        primaryCards.find(({ kind }) => kind === primary)?.button.focus({ preventScroll: true });
      }
    }
    if (lastState && matchScreen(current)) update(lastState);
  }

  function setText(node, value) {
    const text = String(value ?? '');
    if (node.textContent !== text) node.textContent = text;
  }

  function rankedRows(rows = []) {
    return [...rows].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0) || (a.deaths ?? 0) - (b.deaths ?? 0));
  }

  function paintBoard(rows) {
    const ranked = rankedRows(rows);
    const signature = JSON.stringify(ranked.map((row) => [row.name, row.kills, row.deaths, row.isPlayer, row.role, row.connected]));
    if (signature === boardKey) return;
    boardKey = signature;
    tbody.replaceChildren(...ranked.map((row, i) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('eq-player-row', Boolean(row.isPlayer));
      const name = row.connected === false ? `${row.name}（掉线）` : row.name;
      for (const value of [String(i + 1).padStart(2, '0'), name, ...(lan ? [row.role] : []), row.kills ?? 0, row.deaths ?? 0]) {
        const td = document.createElement('td');
        setText(td, value);
        tr.append(td);
      }
      return tr;
    }));
  }

  function paintRadar({ player, enemies = [], map }) {
    if (!radarContext || !player || !map) return;
    const [gridInk, wallInk, rangeInk, enemyInk, playerInk, outlineInk] = radarInk[currentDistrict];
    const size = radar.width;
    const spanX = map.maxX - map.minX;
    const spanZ = map.maxZ - map.minZ;
    if (!(spanX > 0 && spanZ > 0)) return;
    const scale = (size - 22) / Math.max(spanX, spanZ);
    const width = spanX * scale;
    const depth = spanZ * scale;
    const marginX = (size - width) / 2;
    const marginZ = (size - depth) / 2;
    const x = (value) => marginX + (value - map.minX) * scale;
    const y = (value) => marginZ + (value - map.minZ) * scale;
    const px = x(player.x);
    const py = y(player.z);
    const ctx = radarContext;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = gridInk + '27';
    ctx.strokeRect(marginX, marginZ, width, depth);
    ctx.save();
    ctx.beginPath();
    ctx.rect(marginX, marginZ, width, depth);
    ctx.clip();
    ctx.fillStyle = wallInk + '44';
    for (const block of map.blocks ?? []) {
      ctx.fillRect(x(block.minX), y(block.minZ), (block.maxX - block.minX) * scale, (block.maxZ - block.minZ) * scale);
    }
    const range = 9;
    ctx.beginPath();
    ctx.arc(px, py, range * scale, 0, Math.PI * 2);
    ctx.strokeStyle = rangeInk + (currentDistrict === 'harbor' ? '46' : '66');
    ctx.stroke();
    ctx.fillStyle = enemyInk;
    for (const enemy of enemies) {
      if (enemy.alive && (enemy.x - player.x) ** 2 + (enemy.z - player.z) ** 2 < range ** 2) {
        ctx.beginPath();
        ctx.arc(x(enemy.x), y(enemy.z), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-(player.yaw ?? 0));
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = playerInk;
    ctx.strokeStyle = outlineInk;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  let roomSession;
  function localRendering() {
    quality.querySelector('[value="stream"]')?.remove();
    for(const option of quality.options)option.hidden=false;
    quality.querySelector('[value="fast"]').textContent='流畅';
    // This session's fallback must not overwrite the solo preset.
    quality.value='fast';
  }
  function setRoom(session) {
    roomSession = session;
    if(session?.video){
      quality.prepend(new Option('房主渲染（视频）','stream'));
      quality.value='stream';
      for(const option of quality.options)option.hidden=!['stream','fast'].includes(option.value);
      quality.querySelector('[value="fast"]').textContent='切换到本机流畅';
    }else if(session?.localVideoFallback)localRendering();
    lan = Boolean(session);
    if (lan) shell.dataset.room = session.view?.host ? 'host' : 'friend';
    else delete shell.dataset.room;
    shell.inert = lan;
    clearFeedback();
    const pause = find('[data-eq-panel="pause"]');
    for (const node of shell.querySelectorAll('.eq-district, .eq-lan-entry, [data-eq-action="restart"], [data-eq-action="menu"]')) node.hidden = lan;
    for (const node of shell.querySelectorAll('[data-eq-action="lobby"]')) node.textContent = '离开房间';
    test('start').querySelector('span').lastChild.textContent = lan ? ' 进入对局' : ' 开始对局';
    setText(find('.eq-clock .eq-eyebrow'), lan ? '联机死斗' : '个人死斗');
    setText(find('.eq-mast-tag strong'), lan ? 'LAN 对战' : '本地对局');
    setText(find('.eq-mast-tag span'), lan ? 'LOCAL NETWORK' : 'OFFLINE / PC');
    find('.eq-shortcuts').lastChild.textContent = lan ? ' 对局菜单' : ' 暂停';
    pause.querySelector('h1').firstChild.textContent = lan ? '对局菜单' : '对局暂停';
    if (!lan) setText(pause.querySelector('p'), '点击继续对局以重新锁定鼠标。');
    if (board.classList.contains('eq-board-lan') !== lan) {
      board.classList.toggle('eq-board-lan', lan);
      const row = board.querySelector('thead tr');
      if (lan) row.children[1].insertAdjacentHTML('afterend', '<th scope="col">角色</th>');
      else row.children[2].remove();
    }
  }

  function screen(kind, details = {}) {
    if (roomSession && details.loading) clearFeedback();
    if (roomSession && (kind === 'pause' || kind === 'start')) {
      const target = find(`[data-eq-panel="${kind}"]`);
      if (kind === 'pause') setText(target.querySelector('p'), roomSession.room?.paused
        ? '对局已暂停。点击继续以恢复对局。' : '联机对局仍在进行。点击继续对局以重新锁定鼠标。');
      roomSession.menu.mountControls(target);
    }
    menu.inert = Boolean(details.loading);
    if (kind === 'results') {
      const ranked = rankedRows(details.rows ?? lastState?.rows);
      const index = ranked.findIndex((row) => row.isPlayer);
      const player = ranked[index];
      setText(named('rank'), details.rank ?? (index === -1 ? '—' : `${index + 1} / ${ranked.length}`));
      setText(named('result-kills'), details.kills ?? player?.kills ?? lastState?.kills ?? 0);
      setText(named('result-deaths'), details.deaths ?? player?.deaths ?? lastState?.deaths ?? 0);
    }
    if (kind === 'error') {
      setText(named('error-title'), details.title ?? '无法进入对局');
      setText(named('error-message'), details.message ?? details.error?.message ?? details.error ?? '游戏未能启动。请尝试刷新页面。');
    }
    const message = kind === 'error' ? '' : (details.message ?? '');
    setText(menuMessage, message);
    menuMessage.hidden = !message;
    if (current === kind) return;
    if (bindingDialog.open) bindingDialog.close();
    const play = matchScreen(kind);
    const leavingBackpack = current === 'backpack' && kind === 'playing';
    current = kind;
    shell.dataset.screen = kind;
    if (!play || leavingBackpack) backpack(false);
    menu.hidden = play;
    hud.hidden = !play;
    controls.hidden = kind === 'error';
    instructions.hidden = kind === 'error';
    chapter.hidden = kind === 'error';
    for (const panel of panels) panel.hidden = panel.dataset.eqPanel !== kind;
    if (play) {
      board.hidden = true;
      radarTime = -Infinity;
      if (menu.contains(document.activeElement)) document.activeElement.blur();
      if (lastState) update(lastState);
    } else {
      if (kind === 'start' || kind === 'results') resetKillBadge();
      else {
        clearKillBadgeMotion();
        killBadge.hidden = true;
        killBadge.dataset.active = 'false';
      }
      hitPulse?.cancel();
      setCrosshair('hidden', 'neutral');
      scopeSwayX = scopeSwayY = 0;
      lastScopeTick = null;
      menuScroll.scrollTop = 0;
    }
  }

  function update(state) {
    lastState = state;
    if (!matchScreen(current)) return;
    const inBackpack = backpackDialog.open || current === 'backpack';
    const showBoard = Boolean(state.scores && !inBackpack);
    const sniper = state.weapon === 'sniper';
    const scoped = Boolean(sniper && state.scoped && !state.dead && !showBoard && !inBackpack);
    const sniperCharge = Number.isFinite(state.sniperCharge) ? state.sniperCharge : 1;
    const now = performance.now();
    board.hidden = !showBoard;
    const dead = Boolean(state.dead);
    hud.classList.toggle('is-dead', dead);
    if (dead) {
      if (!wasDead || killStreak > 0 || !killBadge.hidden) resetKillBadge();
      damage.classList.remove('is-active');
      if (!wasDead) hitPulse?.cancel();
    }
    wasDead = dead;
    if (scoped) {
      // UI repaints with the same simulation state must not advance optics.
      const scopeDt = lastScopeTick === null ? 0 : clamp(state.elapsed - lastScopeTick, 0, 0.1);
      const decay = Math.exp(-scopeDt * 7.5);
      scopeSwayX *= decay;
      scopeSwayY *= decay;
      scopeOverlay.update({
        style: styles.sniper,
        charge: sniperCharge,
        ammo: state.ammo ?? 0,
        reloading: Boolean(state.reloading),
        swayX: scopeSwayX,
        swayY: scopeSwayY,
        dt: scopeDt,
      });
    } else {
      scopeSwayX = scopeSwayY = 0;
    }
    // The shot already closed simulation aim. The camera hides the overlay later this tick.
    if (shouldTriggerScopeFire(scopeActive, lastSniperShot, state.sniperShots)) {
      scopeOverlay.triggerFire();
      onScopeFire?.();
    }
    lastSniperShot = state.sniperShots;
    lastScopeTick = state.elapsed;
    cross.style.setProperty('--eq-gap', `${clamp(Math.round(state.spread ?? 5), 2, 36)}px`);
    const life = Math.ceil(state.hp ?? 0);
    setText(hp, Math.max(0, life));
    health.classList.toggle('is-low', life <= 30);
    healthBar.style.setProperty('--eq-health', `${clamp(life, 0, 100)}%`);
    setText(named('posture'), state.crouched ? '姿势 / 蹲下' : '姿势 / 站立');
    const knife = state.weapon === 'knife';
    const pistol = state.weapon === 'pistol';
    setText(weaponSlot, knife ? '近战武器' : pistol ? getStyleMeta('pistol', styles.pistol).name : primaryOptions[sniper ? 1 : 0].name);
    setText(weaponSlotEn, knife ? '03 / MELEE' : pistol ? '02 / SIDEARM' : sniper ? 'PRIMARY / SR' : 'PRIMARY / AR');
    weaponAmmo.hidden = knife;
    knifeName.hidden = !knife;
    if (!knife) {
      setText(ammo, state.ammo ?? 0);
      setText(reserve, state.reserve ?? 0);
    }
    loadout.classList.toggle('is-low', !knife && (state.ammo ?? 0) <= (sniper ? 1 : pistol ? 3 : 5));
    const knifeHint = `左键轻挥 · 右键重刺 · ${keyLabel(settings.bindings.inspect)} 转刀`;
    setText(weaponState, state.dead ? '等待重生' : state.equipping ? '切换中…' : knife ? knifeHint : state.reloading ? '换弹中…'
      : state.ammo === 0 && state.reserve === 0 ? '弹药耗尽' : state.ammo === 0 ? `按 ${keyLabel(settings.bindings.reload)} 换弹`
        : sniper && sniperCharge < 1 ? (state.rezoom ? '拉栓中 · 右键取消回镜' : '拉栓中…')
          : sniper ? (scoped ? '右键关镜' : '右键开镜') : pistol ? '半自动 · 按住右键瞄准' : '弹匣 / 备弹');
    setText(timer, clock(state.time));
    matchClock.classList.toggle('is-ending', (state.time ?? 0) <= 20);
    setText(kills, state.kills ?? 0);
    setText(deaths, state.deaths ?? 0);
    const rate = Math.round(state.fps ?? 0);
    setText(fps, state.videoHeight ? `${state.videoHeight}p · ${rate}` : rate);
    respawn.hidden = !state.dead || showBoard;
    if (state.dead) setText(respawnTime, Math.max(0, state.respawn ?? 0).toFixed(1));
    if (showBoard) paintBoard(state.rows);
    if (now - radarTime > 80) {
      radarTime = now;
      paintRadar(state);
    }
  }

  function paintCrosshairVisibility() {
    const hidden = scopeActive || crossDisplay === 'hidden';
    if (cross.hidden !== hidden) cross.hidden = hidden;
  }

  // Switch the scope and reticle together on the camera tick; keep the stats/radar throttled.
  function setCrosshair(display, tone, showScope = false) {
    const switchScope = scopeActive !== showScope;
    const switchCross = crossDisplay !== display;
    if (switchScope) {
      scopeActive = showScope;
      scope.hidden = !showScope;
      hud.classList.toggle('is-scoped', showScope);
      scopeOverlay.setVisible(showScope);
    }
    if (switchCross) {
      crossDisplay = display;
      cross.classList.toggle('is-aimed', display === 'sniper-transition');
    }
    if (switchScope || switchCross) paintCrosshairVisibility();
    if (tone !== crossTone) {
      crossTone = tone;
      cross.dataset.ink = tone;
    }
  }

  function flash(node) {
    node.classList.remove('is-active');
    void node.offsetWidth; // Restart feedback even when several hits land in quick succession.
    node.classList.add('is-active');
  }

  function impact(head = false) {
    // Restart on the confirmed event, without forcing layout via offsetWidth.
    // The center stays empty, including when the regular reticle is hidden.
    hitPulse?.cancel();
    hit.classList.toggle('is-head', head);
    hitPulse = reducedMotion.matches
      ? hit.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'steps(1, end)' })
      : hit.animate([
        { opacity: 1, transform: 'scale(1.32)' },
        { opacity: 1, transform: 'scale(.95)', offset: .20 },
        { opacity: 1, transform: 'scale(1)', offset: .44 },
        { opacity: 0, transform: 'scale(1.1)' },
      ], { duration: head ? 240 : 190 });
  }

  // Optional relative direction in radians: 0 = front, positive turns toward the right.
  function hurt(direction) {
    damage.classList.toggle('is-directed', Number.isFinite(direction));
    if (Number.isFinite(direction)) damage.style.setProperty('--eq-direction', `${direction}rad`);
    flash(damage);
  }

  function killfeed({ killer, victim, head = false, local = false, weapon }) {
    const pistol = weapon === 'pistol';
    const row = document.createElement('div');
    row.className = 'eq-feed-row';
    row.classList.toggle('is-local', local);
    const source = document.createElement('span');
    const target = document.createElement('span');
    const glyph = document.createElement('span');
    setText(source, killer);
    setText(target, victim);
    glyph.className = 'eq-feed-icon';
    glyph.classList.toggle('is-head', head);
    glyph.classList.toggle('is-pistol', pistol);
    glyph.innerHTML = pistol ? sidearmGlyph + (head ? reticle : '') : head ? reticle : arrow;
    if (pistol || head) {
      const label = pistol ? (head ? '手枪爆头' : '手枪击杀') : '爆头';
      glyph.setAttribute('role', 'img');
      glyph.setAttribute('aria-label', label);
      glyph.title = label;
    }
    row.append(source, glyph, target);
    feed.prepend(row);
    while (feed.children.length > 5) feed.lastElementChild.remove();
    window.setTimeout(() => row.remove(), 5800);
  }

  function spawnKillBadgeSparks(tier, cfg, type) {
    if (reducedMotion.matches) return;
    const count = cfg.sparkCount + (type === 'headshot' ? 4 : 0);
    const colors = [cfg.edge, cfg.primary, cfg.secondary];
    if (type === 'headshot') colors.push('#ff3b4f', '#ffd559');
    if (type === 'knife') colors.push('#ffffff', '#c47dff');
    if (type === 'sniper') colors.push('#6ef7ff', '#ffffff');
    for (let i = 0; i < count; i++) {
      const spark = document.createElement('i');
      spark.className = 'eq-kb-spark';
      const angle = ((i / count) * Math.PI * 2) + (i % 2 === 0 ? 0.14 : -0.14);
      const dist = 46 + tier * 14 + ((i * 23) % 30);
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist * 0.62;
      const deg = (Math.atan2(ty, tx) * 180) / Math.PI;
      spark.style.setProperty('--sp-color', colors[i % colors.length]);
      spark.style.setProperty('--sp-w', `${6 + (i % 4) * 3}px`);
      spark.style.setProperty('--sp-h', `${2 + (tier >= 4 ? 1 : 0)}px`);
      killBadgeParticles.append(spark);
      if (typeof spark.animate === 'function') {
        badgeAnims.push(spark.animate(
          [
            { opacity: 1, transform: `translate(0px, 0px) rotate(${deg}deg) scaleX(0.4)` },
            { opacity: 0.95, transform: `translate(${tx * 0.65}px, ${ty * 0.65}px) rotate(${deg}deg) scaleX(1.35)`, offset: 0.35 },
            { opacity: 0, transform: `translate(${tx}px, ${ty}px) rotate(${deg}deg) scaleX(0.35)` },
          ],
          { duration: 350 + tier * 32 + (i % 3) * 50, easing: 'cubic-bezier(0.14, 0.84, 0.25, 1)', fill: 'forwards' }
        ));
      }
    }
  }

  function showKillBadge({ headshot = false, head, weapon = 'rifle', streak, victim = '' } = {}) {
    clearKillBadgeMotion();
    const isHead = Boolean(headshot || head);
    const normWeapon = ['knife', 'sniper', 'pistol'].includes(weapon) ? weapon : 'rifle';
    const nextStreak = Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : killStreak + 1;
    killStreak = nextStreak;

    const tier = Math.min(5, Math.max(1, nextStreak));
    const killType = isHead ? 'headshot' : normWeapon === 'rifle' ? 'normal' : normWeapon;
    const cfg = KB_TIERS[tier];
    const typeMeta = KB_TYPES[killType];

    killBadge.dataset.streak = String(nextStreak);
    killBadge.dataset.headshot = isHead ? 'true' : 'false';
    killBadge.dataset.weapon = normWeapon;
    killBadge.dataset.killType = killType;
    killBadge.dataset.tier = String(tier);
    killBadge.dataset.active = 'true';

    const accent = typeMeta.hot || cfg.primary;
    killBadge.style.setProperty('--kb-accent', accent);
    killBadge.style.setProperty('--kb-hot', typeMeta.hotGold || cfg.edge);
    killBadge.style.setProperty('--kb-glow', isHead ? '#ff465588' : cfg.glow);
    killBadge.style.setProperty('--kb-shadow', isHead ? '#ff404a78' : cfg.shadow);
    killBadge.style.setProperty('--kb-line', `${accent}66`);
    killBadge.style.setProperty('--kb-line-soft', `${accent}28`);
    killBadge.style.setProperty('--kb-text', cfg.edge);
    killBadge.style.setProperty('--kb-slam', String(cfg.slamScale));
    killBadge.style.setProperty('--kb-ring-scale', String(cfg.ringScale));
    killBadge.style.setProperty('--kb-type-bg', typeMeta.pillBg);
    killBadge.style.setProperty('--kb-type-border', typeMeta.pillBorder);
    killBadge.style.setProperty('--kb-type-ink', typeMeta.pillInk);

    killBadgeGlyph.innerHTML = buildKillBadgeSvg({ streak: nextStreak, tier, type: killType });

    const titleText = nextStreak > 5 ? `${nextStreak}连杀 · 超神` : cfg.cn;
    const subText = nextStreak > 5 ? `UNSTOPPABLE · ×${nextStreak}` : `${cfg.en} · ×${nextStreak}`;
    const pillText = isHead
      ? (normWeapon === 'rifle' ? '爆头' : `爆头 · ${KB_TYPES[normWeapon].pill}`)
      : typeMeta.pill;
    setText(killBadgeTitle, titleText);
    setText(killBadgeSub, subText);
    if (pillText) {
      setText(killBadgePill, pillText);
      killBadgePill.hidden = false;
    } else {
      killBadgePill.hidden = true;
    }
    killBadge.setAttribute('aria-label', `${titleText}${pillText ? ` ${pillText}` : ''}${victim ? ` ${victim}` : ''}`);

    killBadge.hidden = false;
    void killBadge.offsetWidth; // Guarantee instant restart of CSS @keyframes on rapid multi-kills.
    killBadge.classList.add('is-active');
    if (tier >= 2 || isHead) killBadge.classList.add('is-double-ring');
    spawnKillBadgeSparks(tier, cfg, killType);
  }

  function notice(text) {
    setText(callout, text);
    callout.hidden = !text;
    clearTimeout(noticeTimeout);
    if (text) noticeTimeout = window.setTimeout(() => { callout.hidden = true; }, 2200);
  }

  // The first HUD frame costs Chromium a one-time layout (~47 ms) and, for the first radar
  // paint, GPU-process raster pipeline setup (~110-136 ms), both measured on match entry.
  // Showing the HUD nearly transparent and painting the radar once during loading moves both
  // there; entering the match resets radarTime, so the real radar repaints on its first update.
  async function warmHud(radarState, frames = 3) {
    if (!hud.hidden) return;
    hud.classList.add('is-warming');
    hud.hidden = false;
    try {
      if (radarState) paintRadar(radarState);
      for (let i = 0; i < frames; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
    } finally {
      // Leave the canvas as blank as before the warmup; only the raster pipelines persist.
      if (radarState) radarContext?.clearRect(0, 0, radar.width, radar.height);
      hud.hidden = !matchScreen(current);
      hud.classList.remove('is-warming');
    }
  }

  screen('start');
  return {
    get quality() { return quality.value; },
    screen, setRoom, localRendering, setDistrict, update, warmHud, setCrosshair, backpack, impact, hurt, killfeed, notice,
    showKillBadge, resetKillBadge, syncStylesFromStorage, settings, styles, setAutoQuality,
  };
}
