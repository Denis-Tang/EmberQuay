import { BINDING_LABELS, DEFAULT_BINDINGS, isBindingCode, keyLabel, loadSettings, saveSettings } from './controls.js';
import { createScopeOverlay } from './scope-designs.js';
import { shouldTriggerScopeFire } from './sniper-scope.js';
import { DISTRICT_IDS, districtInfo } from './districts.js';
import { STYLE_CATALOG, STYLE_PRESETS, loadStyles, saveStyles } from './viewmodel-styles.js';
import { RECONNECT_BACKOFF_MS, RECONNECT_WINDOW_MS } from './room-state.js';
import {
  BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS, BOT_DIFFICULTY_META,
  DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, botDifficultyLabel,
  normalizeBotCount, normalizeBotDifficulty,
} from './bot-gunner.js';

export const PRIMARY_STORAGE_KEY = 'ember-quay.primary';
export const ONBOARDING_STORAGE_KEY = 'ember-quay.onboarding.v1';
const DESKTOP_NICK_KEY = 'ember-quay.desktop-nick';
const DESKTOP_DYE_KEY = 'ember-quay.desktop-dye';

export function loadPrimary() {
  try {
    return localStorage.getItem(PRIMARY_STORAGE_KEY) === 'sniper' ? 'sniper' : 'rifle';
  } catch {
    return 'rifle';
  }
}

export function savePrimary(kind) {
  const normalized = kind === 'sniper' ? 'sniper' : 'rifle';
  try { localStorage.setItem(PRIMARY_STORAGE_KEY, normalized); } catch { /* Storage may be unavailable. */ }
  return normalized;
}

export const GUEST_DYES = [
  { index: 0, name: '海蓝', hex: '#3c8aa8' },
  { index: 1, name: '砖红', hex: '#ad5349' },
  { index: 2, name: '紫罗兰', hex: '#7b5bad' },
  { index: 3, name: '金黄', hex: '#c29b48' },
];

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const marker = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <path d="M20 2.5 37.5 20 20 37.5 2.5 20 20 2.5Z" stroke="currentColor" stroke-width="1.3"/>
  <path d="M10 22h20M14 26h12M18 30h4m-5-8v-8l3-3 3 3v8" stroke="currentColor" stroke-width="1.6"/>
  <path d="M7 20h4m18 0h4m-13-13v3" stroke="currentColor" stroke-width="1.3"/>
</svg>`;
const arrow = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const reticle = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2v5m0 10v5M2 12h5m10 0h5" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="6.5" stroke="currentColor"/></svg>`;
const iconPack = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6 7V5a4 4 0 0 1 8 0v2m-9 0h10l1 10H4L5 7Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const iconGear = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2m-12.3-5.3 1.4 1.4m7.8 7.8 1.4 1.4m0-10.6-1.4 1.4m-7.8 7.8-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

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

function districtSvg(id, cls = '') {
  return `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true" viewBox="0 0 120 50" preserveAspectRatio="none">${districtPrints[id] ?? districtPrints.arcade}</svg>`;
}

function districtOption(id, attr = 'data-map', testPrefix = '') {
  const info = districtInfo(id);
  const tid = testPrefix ? ` data-testid="${testPrefix}${id}"` : '';
  return `<button type="button" ${attr}="${id}"${tid} aria-label="${info.name}" aria-pressed="false">
    <div class="eq-mcard-art">
      ${districtSvg(id)}
      <span class="eq-mcard-num" aria-hidden="true">${info.number}</span>
      <span class="eq-mcard-cur" aria-hidden="true" hidden>当前</span>
    </div>
    <div class="eq-mcard-foot">
      <strong class="eq-mcard-name">${info.name}</strong>
      <span class="eq-mcard-code" aria-hidden="true">${info.code}</span>
    </div>
  </button>`;
}

const styleCategories = [
  { key: 'hand', label: '手部' },
  { key: 'knife', label: '蝴蝶刀' },
  { key: 'rifle', label: '步枪' },
  { key: 'sniper', label: '狙击枪' },
];
const primaryOptions = [
  { kind: 'rifle', key: 1, name: 'EQ-17 步枪', role: '突击 / ASSAULT', description: '适合街巷交火与持续压制，右键轻度瞄准稳定弹道。', shape: 'M14 39h48l9-9h48l5-7h31l4 7h14l5 7h31v7h-32l-5 7h-37l2 22h-15l-10-22h-10l-7 18H84l3-18H60L24 62H14Z', detail: 'M24 50h34l13-11h37m19 1h34m-38 6h33m-39 12 6 9m61-26h21' },
  { kind: 'sniper', key: 2, name: 'NT-90 狙击枪', role: '精确 / PRECISION', description: '点击右键开镜精确瞄准，射击后自动关镜。', shape: 'M10 45h48l12-7h55l9 5h76v-3h15v11h-94l-9 7h-16l-2 15H91l-5-15H73l-6 13H56l5-13H49L19 70h-9Zm64-23h8l7 4h20l6-6h17v14h-17l-7-4H89l-7 5h-8Z', detail: 'M19 59l29-9h36m3-4h34m-7 7h10l7-5h72m-105 16v5' },
];
const primaryArt = ({ shape, detail }, cls = 'eq-primary-art') => `<svg class="${cls}" viewBox="0 0 236 92" fill="none" aria-hidden="true">
  <path class="eq-art-guide" d="M5 11h17M5 11v12m226-12h-17m17 0v12M5 81h17M5 81V69m226 12h-17m17 0V69M5 46h226"/>
  <path class="eq-art-shape" d="${shape}"/><path class="eq-art-detail" d="${detail}"/>
</svg>`;

const KB_TIERS = {
  1: { cn: '击杀', en: 'KILL', primary: '#5ee6f5', secondary: '#9cf6ff', edge: '#e8fcff', backing: '#0a1621eb', backingDeep: '#050b12f4', glow: '#5ee6f566', shadow: '#4ad6e655', sparkCount: 6, slamScale: 1.44, ringScale: 1.55 },
  2: { cn: '双杀', en: 'DOUBLE KILL', primary: '#ffaa3b', secondary: '#ffd478', edge: '#fff4d6', backing: '#1d1309ee', backingDeep: '#0f0904f5', glow: '#ffaa3b75', shadow: '#ff962466', sparkCount: 9, slamScale: 1.52, ringScale: 1.72 },
  3: { cn: '三杀', en: 'TRIPLE KILL', primary: '#ff523b', secondary: '#ff9e66', edge: '#ffe8d9', backing: '#220b0bef', backingDeep: '#120506f6', glow: '#ff4d3b85', shadow: '#ff3b2872', sparkCount: 12, slamScale: 1.60, ringScale: 1.92 },
  4: { cn: '四杀', en: 'QUADRA KILL', primary: '#d85cff', secondary: '#ff70c8', edge: '#fff0ff', backing: '#190a24f2', backingDeep: '#0d0414f7', glow: '#d85cff8c', shadow: '#c842ff7a', sparkCount: 15, slamScale: 1.68, ringScale: 2.12 },
  5: { cn: '五杀', en: 'PENTA KILL', primary: '#ffd24c', secondary: '#ff3d6e', edge: '#fffce8', backing: '#1a0c15f5', backingDeep: '#0d050af9', glow: '#ffd24c9e', shadow: '#ff6e4a88', sparkCount: 20, slamScale: 1.76, ringScale: 2.35 },
};

const KB_TYPES = {
  normal: { pill: '', hot: null, hotGold: null, pillBg: '#ffffff14', pillBorder: '#ffffff33', pillInk: '#eefcff' },
  headshot: { pill: '爆头', hot: '#ff3b4f', hotGold: '#ffd559', pillBg: '#ff3b4f33', pillBorder: '#ff8a5c99', pillInk: '#ffe9b8' },
  knife: { pill: '刀杀', hot: '#b97aff', hotGold: '#e8f7ff', pillBg: '#b97aff30', pillBorder: '#d7b5ff99', pillInk: '#f4e8ff' },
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
      <stop offset="0%" stop-color="${cfg.backing}"/><stop offset="100%" stop-color="${cfg.backingDeep}"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-t5" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff8d6"/><stop offset="48%" stop-color="#ffd24c"/><stop offset="100%" stop-color="#ff3d6e"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-beam" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#6ef7ff" stop-opacity="0"/><stop offset="18%" stop-color="#6ef7ff" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/><stop offset="82%" stop-color="#6ef7ff" stop-opacity="0.95"/><stop offset="100%" stop-color="#6ef7ff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="eq-kb-grad-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/><stop offset="50%" stop-color="#ffffff" stop-opacity="0.62"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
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
const dyeHex = (index) => GUEST_DYES[Number(index)]?.hex ?? GUEST_DYES[0].hex;
const dyeName = (index) => GUEST_DYES[Number(index)]?.name ?? GUEST_DYES[0].name;

function readSavedDesktopNick() {
  try { return localStorage.getItem(DESKTOP_NICK_KEY) || '余烬特工'; } catch { return '余烬特工'; }
}
function writeSavedDesktopNick(value) {
  try { localStorage.setItem(DESKTOP_NICK_KEY, value); } catch {}
}
function readSavedDesktopDye() {
  try {
    const n = Number(localStorage.getItem(DESKTOP_DYE_KEY));
    return Number.isInteger(n) && n >= 0 && n < GUEST_DYES.length ? n : 0;
  } catch { return 0; }
}
function writeSavedDesktopDye(value) {
  try { localStorage.setItem(DESKTOP_DYE_KEY, String(value)); } catch {}
}

function activeStylePresetName(styles, primary = 'rifle') {
  const found = STYLE_PRESETS.find((preset) => Object.entries(preset.styles).every(([k, v]) => styles[k] === v));
  if (found) return found.name;
  const weaponMeta = STYLE_CATALOG[primary]?.find((item) => item.id === styles[primary]);
  const handMeta = STYLE_CATALOG.hand?.find((item) => item.id === styles.hand);
  return weaponMeta && handMeta ? `${weaponMeta.tag} · ${handMeta.tag}` : '自定义搭配';
}

export function createUI(root, {
  district = 'arcade',
  lan = false,
  guestMode = false,
  capabilities = { mode: 'web-only', hasDesktop: false },
  initialPrimary = loadPrimary(),
  onLobby,
  onDistrict,
  onModeChange,
  onLanTabChange,
  onLanOpenInvite,
  onLanCloseInvite,
  onLanSwitchNic,
  onLanSetPassword,
  onLanKick,
  onLanDisconnectAll,
  onLanStartMatch,
  onLanChangeMap,
  onLanReturnToLobby,
  onLanToSolo,
  onBotConfig,
  onDesktopGuestConnect,
  onDesktopGuestLeave,
  onGuestJoin,
  onGuestRetry,
  onGuestFallbackSolo,
  onGuestLeave,
  onProfileUpdate,
  onCancelReconnect,
  onMenu,
  onStart,
  onResume,
  onRestart,
  onQuality,
  onVolume,
  onSensitivity,
  onPrimary,
  onCloseBackpack,
  onStyles,
  onScopeFire,
} = {}) {
  let currentDistrict = districtInfo(district).id;
  let caps = { ...capabilities };
  let primary = initialPrimary === 'sniper' ? 'sniper' : 'rifle';
  let isGuestMode = Boolean(guestMode);
  let roomSession = null;

  const settings = loadSettings();
  const styles = loadStyles();

  // Unified lobby state (all rendered cleanly inside .eq-ui, zero .eq-lan reparenting).
  const lobby = {
    mode: 'solo', // 'solo' | 'lan'
    lanTab: 'host', // 'host' | 'join'
    lanStatus: { hosting: false, invite: null, address: null, listenerActive: false, friends: 0, inMatch: false },
    nics: [],
    lanError: '',
    joinError: '',
    joinPasswordRequired: false,
    desktopGuestState: 'idle', // 'idle' | 'connecting' | 'password' | 'waiting' | 'live'
    dgInvite: '',
    dgNick: readSavedDesktopNick(),
    dgDye: readSavedDesktopDye(),
    dgPassword: '',
    guestView: isGuestMode ? 'connecting' : null, // 'connecting' | 'join' | 'waiting' | 'live' | null
    guestNick: '',
    guestDye: 0,
    guestPassword: '',
    guestPrefilled: false,
    room: null,
    sessionStatus: null,
    helpOpen: false,
    cfgOpen: false,
    pauseCfgOpen: false,
    pauseMapOpen: false,
    pauseMapSelected: null,
    copied: false,
    copyTimer: null,
    hostParity: false,
  };

  const rightClickLabel = '步枪按住瞄准／狙击点击开镜（射击后自动关镜）／持刀重刺';
  const legacyLan = Boolean(lan);
  const districtPicker = (label) => `<div class="eq-district" data-eq="district" role="group" aria-label="${label}">
    <strong>${label}</strong>
    <div class="eq-district-options">
      ${DISTRICT_IDS.map((id) => districtOption(id, 'data-map')).join('')}
    </div>
  </div>`;
  const lanDistrictPicker = `<div class="eq-district eq-district-compact" data-eq="lan-district" role="group" aria-label="选择地图">
    <strong>选择地图</strong>
    <div class="eq-district-options">
      ${DISTRICT_IDS.map((id) => districtOption(id, 'data-lan-map', 'lan-map-')).join('')}
    </div>
  </div>`;
  const botConfigBar = (prefix, compact = false) => `<div class="eq-bot-bar${compact ? ' eq-bot-bar-compact' : ' eq-glass'}" data-testid="${prefix}-bot-config">
    <div class="eq-bot-group">
      <span class="eq-bot-label">BOT 难度</span>
      <div class="eq-bot-diff" role="group" aria-label="BOT 难度">
        ${BOT_DIFFICULTY_IDS.map((id) => `<button type="button" class="eq-bot-pill" data-bot-scope="${prefix}" data-bot-diff="${id}" data-testid="${prefix}-bot-diff-${id}" title="${BOT_DIFFICULTY_META[id].desc}" aria-pressed="false">${BOT_DIFFICULTY_META[id].label}</button>`).join('')}
      </div>
    </div>
    <div class="eq-bot-group eq-bot-count-group">
      <span class="eq-bot-label">BOT 数量</span>
      <div class="eq-bot-stepper">
        <button type="button" class="eq-bot-step" data-bot-scope="${prefix}" data-bot-step="-1" data-testid="${prefix}-bot-dec" aria-label="减少 BOT 数量">−</button>
        <input type="range" class="eq-bot-range" min="${BOT_COUNT_MIN}" max="${BOT_COUNT_MAX}" step="1" data-bot-scope="${prefix}" data-testid="${prefix}-bot-range" aria-label="BOT 数量">
        <button type="button" class="eq-bot-step" data-bot-scope="${prefix}" data-bot-step="1" data-testid="${prefix}-bot-inc" aria-label="增加 BOT 数量">+</button>
        <output class="eq-bot-val" data-testid="${prefix}-bot-count">6 名</output>
      </div>
    </div>
  </div>`;

  const shell = document.createElement('div');
  shell.className = 'eq-ui';
  shell.dataset.guestMode = isGuestMode ? '1' : '0';
  shell.innerHTML = `
    <div class="eq-guest-bg" data-eq="guest-bg" hidden>
      <div class="eq-guest-sky" data-eq="guest-sky" aria-hidden="true"></div>
    </div>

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
        <span class="eq-eyebrow">${legacyLan ? '联机死斗' : '个人死斗'}</span>
        <strong data-testid="timer">00:00</strong>
        <div><span data-eq="kills">0</span> 淘汰 <i></i> <span data-eq="deaths">0</span> 阵亡</div>
      </div>
      <div class="eq-ob-banner eq-glass" data-testid="ob-banner" hidden>
        自由死斗：先达 30 击倒或 5 分钟内最高分胜 · 2 秒复活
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
        <span class="eq-eyebrow">重生中</span>
        <strong>0.0</strong>
        <span>秒后返回对局</span>
        <p class="eq-respawn-tip">复活后按 <kbd data-bindings="backpack"></kbd> 可随时换枪与外观</p>
      </div>
      <div class="eq-ob-checklist eq-glass" data-testid="ob-checklist" hidden>
        <div class="eq-ob-item" data-ob-step="move"><i></i><span><kbd data-eq="ob-move-key">WASD</kbd> 移动</span></div>
        <div class="eq-ob-item" data-ob-step="combat"><i></i><span><kbd>左键</kbd> 开火 / <kbd>右键</kbd> 瞄准</span></div>
        <div class="eq-ob-item" data-ob-step="swap"><i></i><span><kbd data-eq="ob-swap-key">1/3/Q</kbd> 切枪刀</span></div>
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
      <div class="eq-shortcuts"><kbd data-bindings="scores"></kbd> 战绩 <i></i> <kbd data-bindings="backpack"></kbd> 装备 <i></i> <kbd>Esc</kbd> <span data-eq="hud-esc-label">${legacyLan ? '对局菜单' : '暂停'}</span></div>
      <div class="eq-fps"><span data-eq="fps">0</span> FPS</div>
      <div class="eq-board eq-glass${legacyLan ? ' eq-board-lan' : ''}" aria-label="计分板" hidden>
        <div class="eq-board-top"><div><span class="eq-eyebrow">MATCH REPORT</span><h2>对局战绩</h2></div><span><kbd data-bindings="scores"></kbd> 暂显</span></div>
        <table><thead><tr><th scope="col">排名</th><th scope="col">玩家</th>${legacyLan ? '<th scope="col">角色</th>' : ''}<th scope="col">淘汰</th><th scope="col">阵亡</th></tr></thead><tbody></tbody></table>
      </div>
    </div>

    <div class="eq-menu">
      <div class="eq-scrim" aria-hidden="true"></div>
      <div class="eq-menu-frame" aria-hidden="true"></div>
      <div class="eq-menu-scroll">
        <header class="eq-masthead" data-eq="masthead">
          <div class="eq-brand">${marker}<div><strong>EMBER QUAY</strong><span>余烬港</span></div></div>
          <div class="eq-mode-slot" data-eq="mode-slot"></div>
          <div class="eq-top-actions">
            <div class="eq-topbar-lan-pill eq-glass" data-testid="topbar-lan-pill" hidden>
              <button type="button" class="eq-topbar-lan-jump" data-eq="topbar-lan-jump"><i class="eq-dot-live"></i><span data-eq="topbar-lan-text">房间开放中 · 1/4 人</span></button>
              <button type="button" class="eq-mini-btn" data-eq="topbar-copy">复制</button>
            </div>
            <button type="button" class="eq-top-btn" data-testid="open-backpack">${iconPack}<span>装备与外观</span></button>
            <button type="button" class="eq-top-btn" data-testid="open-settings">${iconGear}<span>设置</span></button>
          </div>
        </header>

        <div class="eq-menu-main">
          <!-- SOLO / LAN START PANEL -->
          <div data-eq-panel="start">
            <div class="eq-solo-stage" data-eq="solo-stage">
              <div class="eq-chapter" data-eq="chapter"></div>
              <div class="eq-hero-row">
                <h1 class="eq-hero-title" data-eq="district-name"></h1>
                <span class="eq-hero-en" data-eq="district-en" lang="en"></span>
              </div>
              <p class="eq-description" data-eq="solo-desc"></p>
              <div class="eq-rules-strip eq-glass" data-testid="rules-strip">
                <strong>自由死斗</strong><i>·</i><span>5 分钟或先达 30 击倒胜</span><i>·</i><span data-eq="rules-ai">6 名 AI · 标准</span><i>·</i><span>2 秒复活</span>
              </div>
              ${legacyLan ? '' : districtPicker('选择战区')}
              ${legacyLan ? '' : botConfigBar('solo', false)}
              <div class="eq-loadout-chip eq-glass" data-testid="loadout-chip">
                <div class="eq-loadout-chip-art" data-eq="chip-art"></div>
                <div class="eq-loadout-chip-info">
                  <div class="eq-loadout-chip-title" data-eq="chip-weapon">主武器：EQ-17 步枪 · 近战：蝴蝶刀</div>
                  <div class="eq-loadout-chip-sub" data-eq="chip-skin">当前外观：写实近未来套装</div>
                </div>
                <button type="button" class="eq-config-button eq-chip-btn" data-testid="loadout-change">更换</button>
              </div>
              <div class="eq-start-actions">
                <button class="eq-button eq-primary" type="button" data-testid="start"><span>${reticle} ${legacyLan ? '进入对局' : '开始对局'}</span>${arrow}</button>
                <span class="eq-start-hint" data-eq="start-hint">${legacyLan ? '' : '点击即开战，支持 Esc 随时暂停'}</span>
              </div>
              ${legacyLan ? '<button class="eq-quiet" type="button" data-eq-action="lobby">离开对局，返回联机房间</button>' : ''}
            </div>

            <!-- UNIFIED DESKTOP LAN CARD (inside .eq-ui, zero .eq-lan reparenting) -->
            <div class="eq-lan-card eq-glass" data-eq="lan-stage" data-testid="lan-panel" hidden>
              <div class="eq-lan-card-head">
                <div class="eq-subseg" role="tablist" aria-label="局域网模式">
                  <button type="button" role="tab" data-lan-tab="host" data-testid="lan-tab-host" aria-selected="true">开房间</button>
                  <button type="button" role="tab" data-lan-tab="join" data-testid="lan-tab-join" aria-selected="false">加入朋友房间</button>
                </div>
                <span class="eq-live-pill" data-testid="lan-status-pill" hidden><i class="eq-dot-live"></i><span data-eq="lan-status-text">开放中 · 1/4 人</span></span>
              </div>
              <div class="eq-lan-card-body" data-eq="lan-host-off">
                <div class="eq-lan-off-preview">
                  <div class="eq-lan-off-thumb" data-eq="lan-off-thumb"></div>
                  <div class="eq-lan-off-copy">
                    <div class="eq-eyebrow" data-eq="lan-off-map">当前已同步地图 · 弧光夜市</div>
                    <p class="eq-lan-off-lead">一键开放本机局域网房间，自动挑选最优网络地址，无需繁琐配置。</p>
                    <p class="eq-lan-off-sub">开启后可复制链接发给同一 Wi-Fi 下的朋友，浏览器直接加入，无需安装客户端。</p>
                  </div>
                </div>
                <div class="eq-lan-off-actions">
                  <button type="button" class="eq-button eq-primary" data-testid="lan-open-invite"><span>开启局域网邀请</span>${arrow}</button>
                  <span class="eq-start-hint" data-eq="lan-off-hint">最多 4 名真人同场 + 6 名标准 AI · 朋友可随时中途加入</span>
                </div>
                <p class="eq-inline-error" data-eq="lan-off-error" role="alert" hidden></p>
              </div>
              <div class="eq-lan-card-body" data-eq="lan-host-open" hidden>
                <div class="eq-invite-bar">
                  <input type="text" readonly class="eq-invite-url" data-testid="lan-invite" aria-label="局域网邀请链接" value="">
                  <button type="button" class="eq-pill-accent" data-testid="lan-copy-invite">复制链接</button>
                  <button type="button" class="eq-config-button" data-testid="lan-help-toggle">连不上？ ▾</button>
                </div>
                <div class="eq-help-box" data-eq="lan-help-box" hidden>
                  <strong>快速排查（3 步解决常见连接问题）</strong>
                  <ol>
                    <li>电脑同时连多个网络时可一键切换地址：<button type="button" class="eq-pill-accent eq-pill-sm" data-testid="lan-cycle-nic">换一个局域网地址</button> <span data-eq="lan-cur-nic"></span></li>
                    <li>确认双方连在同一个路由器或 Wi-Fi 下，避开酒店/校园访客隔离网。</li>
                    <li>若系统弹出防火墙询问，请勾选「专用网络」并允许访问。</li>
                  </ol>
                </div>
                <div class="eq-roster-bar" data-testid="lan-roster"></div>
                ${lanDistrictPicker}
                ${botConfigBar('lan', true)}
                <div class="eq-lan-start-row">
                  <button type="button" class="eq-button eq-primary" data-testid="lan-start"><span>${reticle} 开始对局</span>${arrow}</button>
                  <button type="button" class="eq-config-button eq-cfg-toggle" data-testid="lan-cfg-toggle">房间设置 ▾</button>
                </div>
                <p class="eq-dropin-note" data-eq="lan-dropin-note">无需等人齐，可先与 6 名标准 AI 开打，朋友随时中途加入</p>
                <p class="eq-inline-error" data-eq="lan-open-error" role="alert" hidden></p>
                <div class="eq-cfg-panel" data-testid="lan-cfg-panel" hidden>
                  <div class="eq-cfg-grid">
                    <form class="eq-cfg-field" data-eq="lan-pwd-form">
                      <label for="eq-room-pwd">房间密码（可选）</label>
                      <div class="eq-cfg-input-row">
                        <input id="eq-room-pwd" type="password" maxlength="128" placeholder="留空表示无需密码" autocomplete="new-password" data-testid="room-password">
                        <button type="submit" class="eq-config-button" data-testid="room-set-password">保存</button>
                        <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="room-clear-password" hidden>清除</button>
                      </div>
                    </form>
                    <div class="eq-cfg-field">
                      <label for="eq-nic-select">局域网分享地址</label>
                      <select id="eq-nic-select" data-testid="lan-nic-select"></select>
                    </div>
                  </div>
                  <div class="eq-cfg-foot">
                    <button type="button" class="eq-config-button" data-testid="lan-close-invite">关闭局域网邀请</button>
                    <button type="button" class="eq-btn-danger" data-testid="room-disconnect" hidden>断开全部朋友 (0)</button>
                  </div>
                </div>
              </div>
              <div class="eq-lan-card-body" data-eq="lan-join-body" hidden></div>
            </div>

            <!-- ZERO-WEBGL BROWSER GUEST STAGE (Join Card / Waiting Room) -->
            <div class="eq-guest-stage" data-eq="guest-stage" hidden></div>
          </div>

          <!-- LIGHTWEIGHT LOADING PANEL OVER 3D -->
          <div data-eq-panel="loading" hidden>
            <div class="eq-gate-card eq-glass">
              <span class="eq-dot-live"></span>
              <div>
                <strong data-eq="loading-title">正在准备战区…</strong>
                <p data-eq="loading-sub">同步地图与着色器中</p>
              </div>
            </div>
          </div>

          <!-- SINGLE-GATE TRANSLUCENT READY OVERLAY -->
          <div data-eq-panel="ready_gate" hidden>
            <div class="eq-ready-backdrop" data-testid="ready-gate">
              <div class="eq-ready-card eq-glass">
                <div class="eq-eyebrow" data-eq="ready-source">已同步对局</div>
                <h2>已就绪 · 点击画面进入战斗</h2>
                <p class="eq-ready-sub" data-eq="ready-sub">点击下方按钮或画面任意位置即可锁定鼠标开战</p>
                <div class="eq-ready-actions">
                  <button type="button" class="eq-button eq-primary" data-testid="ready-enter"><span>${reticle} 进入战斗</span>${arrow}</button>
                  <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="ready-leave" data-eq-action="lobby" hidden>离开房间</button>
                </div>
              </div>
            </div>
          </div>

          <!-- COMPLETE ESC PAUSE MENU -->
          <div data-eq-panel="pause" hidden>
            <div class="eq-pause-card eq-glass" data-testid="pause-card">
              <div class="eq-pause-head">
                <span class="eq-pause-badge" data-testid="pause-badge">已暂停</span>
                <span class="eq-pause-map" data-eq="pause-map-label"></span>
              </div>
              <p class="eq-pause-desc" data-eq="pause-desc">点击继续对局以重新锁定鼠标。</p>
              <div class="eq-pause-actions">
                <button class="eq-button eq-primary eq-btn-full" type="button" data-testid="resume"><span>${reticle} 继续对局</span>${arrow}</button>
                <button class="eq-config-button eq-btn-full eq-pause-invite" type="button" data-testid="pause-copy-invite" hidden></button>
                <div class="eq-pause-pair">
                  <button class="eq-config-button" type="button" data-testid="pause-backpack">装备与外观 (<kbd data-bindings="backpack"></kbd>)</button>
                  <button class="eq-config-button" type="button" data-testid="pause-settings">设置</button>
                </div>
                <div class="eq-pause-fold" data-eq="pause-map-fold">
                  <button class="eq-config-button eq-btn-full eq-fold-btn" type="button" data-testid="pause-map-toggle"><span>更换地图</span><span>▾</span></button>
                  <div class="eq-pause-fold-body" data-eq="pause-map-body" hidden>
                    <div class="eq-pause-map-grid">
                      ${DISTRICT_IDS.map((id) => `<button type="button" class="eq-pause-map-btn" data-pause-map="${id}">${districtSvg(id)}<span>${districtInfo(id).name}</span></button>`).join('')}
                    </div>
                    <button type="button" class="eq-button eq-primary eq-btn-full eq-pause-map-confirm" data-testid="room-confirm" hidden>确认结束本局并切换地图</button>
                  </div>
                </div>
                <div class="eq-pause-fold" data-eq="pause-room-fold" hidden>
                  <button class="eq-config-button eq-btn-full eq-fold-btn" type="button" data-testid="pause-room-toggle"><span>房间管理</span><span>▾</span></button>
                  <div class="eq-pause-fold-body" data-eq="pause-room-body" hidden></div>
                </div>
              </div>
              <div class="eq-pause-foot">
                <button class="eq-quiet" type="button" data-eq-action="restart">重新开始</button>
                <button class="eq-quiet" type="button" data-eq-action="menu">返回主菜单</button>
                <button class="eq-quiet" type="button" data-testid="pause-return-room" hidden>结束本局回房间（保持朋友在线）</button>
                <button class="eq-quiet eq-text-danger" type="button" data-testid="pause-to-solo" hidden>返回单人模式</button>
                <button class="eq-quiet eq-text-danger" type="button" data-eq-action="lobby" hidden>离开房间</button>
              </div>
            </div>
          </div>

          <!-- SINGLE UNIFIED RESULTS SCREEN -->
          <div data-eq-panel="results" hidden>
            <div class="eq-results-card eq-glass" data-testid="results-card">
              <div class="eq-results-head">
                <h1 class="eq-section-title">对局结束<span>.</span></h1>
                <span class="eq-eyebrow" data-eq="results-map-label"></span>
              </div>
              <div class="eq-results" aria-label="本局战绩">
                <div><span>排名</span><strong data-eq="rank">—</strong></div>
                <div><span>淘汰</span><strong data-eq="result-kills">0</strong></div>
                <div><span>阵亡</span><strong data-eq="result-deaths">0</strong></div>
              </div>
              <div class="eq-results-board" data-eq="results-board"></div>
              ${legacyLan ? '' : districtPicker('选择下一张地图')}
              <p class="eq-results-guest-note" data-eq="results-guest-note" hidden>本局结束，等待房主开始下一局…</p>
              <div class="eq-results-actions">
                <button class="eq-button eq-primary" type="button" data-testid="replay" data-eq-action="restart"><span>${reticle} 再来一局</span>${arrow}</button>
                <button class="eq-config-button" type="button" data-testid="results-return-room" hidden>返回房间大厅</button>
                <button class="eq-config-button" type="button" data-testid="results-menu" data-eq-action="menu">返回主菜单</button>
                <button class="eq-config-button eq-btn-danger-ghost" type="button" data-testid="results-to-solo" hidden>返回单人模式</button>
                <button class="eq-config-button eq-btn-danger-ghost" type="button" data-testid="results-leave" data-eq-action="lobby" hidden>离开房间</button>
              </div>
            </div>
          </div>

          <!-- ERROR PANEL -->
          <div data-eq-panel="error" hidden>
            <h1 class="eq-section-title" data-eq="error-title">无法进入对局<span>.</span></h1>
            <p class="eq-description" data-eq="error-message">游戏未能启动。请尝试刷新页面。</p>
            <button class="eq-button eq-primary" type="button" data-eq-action="lobby" hidden><span>返回联机房间</span>${arrow}</button>
          </div>

          <p class="eq-menu-message" data-eq="menu-message" role="status" hidden></p>
        </div>

        <footer class="eq-menu-footer" data-eq="menu-footer">
          <div class="eq-instructions" data-eq="core-strip">
            <div class="eq-core-keys">
              <span><kbd data-eq="strip-move">WASD</kbd> 移动</span>
              <i>·</i>
              <span><kbd>左键</kbd> 开火</span>
              <i>·</i>
              <span><kbd>右键</kbd> 瞄准/重刺</span>
              <i>·</i>
              <span><kbd data-eq="strip-swap">1/3/Q</kbd> 切枪刀</span>
            </div>
            <button class="eq-config-button eq-strip-btn" type="button" data-testid="edit-bindings" aria-haspopup="dialog" aria-controls="eq-bindings">查看全部键位</button>
          </div>
          <span class="eq-footer-id"></span>
        </footer>
      </div>
    </div>

    <!-- SLIDE-OVER SETTINGS DRAWER (all #eq-* controls stay mounted in DOM at all times!) -->
    <div class="eq-drawer-backdrop" data-eq="settings-drawer" data-open="false" aria-hidden="true">
      <aside class="eq-settings eq-glass" aria-label="对局设置">
        <header>
          <div><span class="eq-eyebrow">CONFIG / 01</span><h2>画面与操作设置</h2></div>
          <button type="button" class="eq-config-button eq-drawer-close" data-testid="close-settings" aria-label="关闭设置">✕</button>
        </header>
        <div class="eq-settings-list">
          <label class="eq-setting-row" for="eq-quality"><span data-eq="quality-label">画面质量</span><select id="eq-quality" data-testid="quality"><option value="auto" selected>自动（推荐）</option><option value="ultra">极清 2K 超采样</option><option value="high">极清</option><option value="balanced">均衡</option><option value="fast">流畅</option></select></label>
          <label class="eq-setting-row" for="eq-frame-rate"><span>帧率</span><select id="eq-frame-rate" data-testid="frame-rate"><option value="full" selected>跟随显示器</option><option value="half">半帧（省电）</option></select></label>
          <label class="eq-setting-row" for="eq-volume"><span>主音量 <output for="eq-volume">65%</output></span><input id="eq-volume" data-testid="volume" type="range" min="0" max="1" step="0.01" value="0.65"></label>
          <label class="eq-setting-row" for="eq-sensitivity"><span>鼠标灵敏度 <output for="eq-sensitivity">1.00</output></span><input id="eq-sensitivity" data-testid="sensitivity" type="range" min="0.3" max="2.5" step="0.05" value="1"></label>
          <label class="eq-setting-row" for="eq-crosshair-style"><span>准星</span><select id="eq-crosshair-style" data-testid="crosshair-style"><option value="cross">十字</option><option value="dot">点</option></select></label>
          <label class="eq-setting-row" for="eq-auto-rezoom"><span>狙击枪开枪后自动回镜</span><select id="eq-auto-rezoom" data-testid="auto-rezoom"><option value="on">开启</option><option value="off">关闭</option></select></label>
          <div class="eq-setting-row"><span>操作键位</span><button class="eq-config-button" type="button" data-eq="drawer-bindings" aria-haspopup="dialog" aria-controls="eq-bindings">编辑键位</button></div>
          <div class="eq-setting-row"><span>模型展示台</span><a class="eq-config-button" href="./armory.html" target="_blank" rel="opener">打开 3D 展示台</a></div>
          <div class="eq-setting-hint" data-eq="desktop-f11-hint" hidden><kbd>F11</kbd> <span>桌面端随时按 F11 快速切换全屏 / 窗口模式</span></div>
        </div>
      </aside>
    </div>

    <!-- 4-STEP BACKOFF RECONNECT OVERLAY -->
    <div class="eq-reconnect-overlay" data-testid="reconnect-overlay" hidden>
      <div class="eq-reconnect-card eq-glass">
        <div class="eq-reconnect-head">
          <div class="eq-reconnect-title"><i class="eq-dot-warn"></i><h3>网络短暂波动，正在自动重连…</h3></div>
          <strong class="eq-reconnect-cd" data-eq="rc-cd">8.0s</strong>
        </div>
        <p class="eq-reconnect-desc">已启动 8 秒席位保护，你的房间席位、外观配色与战绩不会丢失。</p>
        <div class="eq-reconnect-track"><i data-eq="rc-bar" style="width:100%"></i></div>
        <div class="eq-reconnect-steps" data-eq="rc-steps"></div>
        <div class="eq-reconnect-foot">
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="cancel-reconnect">放弃重连并返回</button>
        </div>
      </div>
    </div>

    <!-- TOAST & 8s UNDO LAYERS -->
    <div class="eq-toast-layer" data-eq="toast-layer" aria-live="polite"></div>
    <div class="eq-undo-layer" data-eq="undo-layer" aria-live="polite"></div>

    <!-- UNIFIED LOADOUT & COSMETICS BACKPACK DIALOG -->
    <dialog class="eq-backpack eq-glass" data-testid="backpack" aria-labelledby="eq-backpack-title" aria-describedby="eq-backpack-description">
      <header>
        <div><span class="eq-eyebrow"></span><h2 id="eq-backpack-title">装备与外观<span>.</span></h2></div>
        <button class="eq-config-button eq-backpack-close" type="button" data-testid="backpack-close" aria-label="关闭装备与外观"><span>关闭</span><kbd>Esc</kbd></button>
      </header>
      <div class="eq-backpack-body">
        <p id="eq-backpack-description">选择主武器与外观方案，大厅与局内随时同步生效。近战槽位固定为蝴蝶刀。</p>
        <div class="eq-primary-grid">
          ${primaryOptions.map((option) => `<button class="eq-primary-card" type="button" data-testid="backpack-${option.kind}" aria-pressed="false">
            <span class="eq-primary-index"><kbd>${option.key}</kbd><span>${option.role}</span></span>
            ${primaryArt(option)}
            <strong>${option.name}</strong>
            <span class="eq-primary-desc">${option.description}</span>
            <span class="eq-primary-status" aria-hidden="true"><span>选用</span>${arrow}</span>
          </button>`).join('')}
        </div>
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
              <div class="eq-style-options" role="group" aria-label="${label}外观">
                ${STYLE_CATALOG[key].map((item) => `<button class="eq-style-option" type="button" data-style-cat="${key}" data-style-id="${item.id}" title="${item.name} · ${item.desc}" aria-pressed="false"><span class="eq-style-index">${item.index}</span><span class="eq-style-name">${item.name}</span></button>`).join('')}
              </div>
            </div>`).join('')}
          </div>
        </section>
      </div>
      <footer><span><kbd>1</kbd> <kbd>2</kbd> 选择主武器</span><a class="eq-backpack-link" href="./armory.html" target="_blank" rel="opener">打开 3D 模型展示台 ↗</a><span><kbd data-bindings="backpack"></kbd> / <kbd>Esc</kbd> 关闭</span></footer>
    </dialog>

    <!-- KEYBINDINGS DIALOG -->
    <dialog class="eq-binding-dialog eq-glass" id="eq-bindings" aria-labelledby="eq-binding-title">
      <header><div><span class="eq-eyebrow">CONFIG / 02</span><h2 id="eq-binding-title">全部操作键位</h2></div><button class="eq-config-button" type="button" data-eq="close-bindings" autofocus>关闭</button></header>
      <div class="eq-binding-body">
        <p>选择要修改的键位，再按下新键。按 Esc 取消输入。</p>
        <div class="eq-binding-grid">${Object.entries(BINDING_LABELS).map(([action, label]) => `
          <div class="eq-binding-row"><span id="eq-bind-label-${action}">${label}</span><button class="eq-config-button" type="button" data-bind-action="${action}" aria-labelledby="eq-bind-label-${action} eq-bind-key-${action}"><kbd id="eq-bind-key-${action}" data-bindings="${action}"></kbd></button></div>`).join('')}</div>
        <p class="eq-binding-fixed" data-eq="binding-fixed"><kbd>左键</kbd> 攻击 · <kbd>右键</kbd> ${rightClickLabel} · <kbd>滚轮</kbd> 切换武器 · <kbd>Esc</kbd> 暂停（固定）</p>
      </div>
      <footer>
        <p class="eq-binding-status" data-eq="binding-status" role="status"></p>
        <div class="eq-binding-buttons">
          <button class="eq-config-button" type="button" data-eq="reset-bindings">恢复默认键位</button>
          <button class="eq-config-button" type="button" data-eq="cancel-binding" hidden>取消输入</button>
          <button class="eq-config-button" type="button" data-eq="swap-binding" hidden>交换键位</button>
        </div>
      </footer>
    </dialog>

    <!-- UNIFIED CONFIRMATION DIALOG -->
    <dialog class="eq-confirm-dialog eq-glass" data-testid="confirm-dialog" aria-labelledby="eq-confirm-title">
      <h3 id="eq-confirm-title" data-eq="confirm-title">确认操作</h3>
      <p data-eq="confirm-body"></p>
      <div class="eq-confirm-actions">
        <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="confirm-keep">取消</button>
        <button type="button" class="eq-btn-danger" data-testid="confirm-ok">确认</button>
      </div>
    </dialog>

    <!-- PURE-WEB LAN INFO DIALOG -->
    <dialog class="eq-confirm-dialog eq-glass" data-testid="web-lan-dialog" aria-labelledby="eq-weblan-title">
      <h3 id="eq-weblan-title">关于局域网联机</h3>
      <p>局域网联机请使用 <strong>Windows 桌面版</strong>，或通过房主分享的链接加入。</p>
      <p class="eq-muted-note">当前纯网页环境未启动本地联机服务，你可以在此直接畅玩完整的单人 6 战区死斗模式。</p>
      <div class="eq-confirm-actions">
        <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="web-lan-close">知道了</button>
      </div>
    </dialog>`;
  root.append(shell);

  const find = (selector) => shell.querySelector(selector);
  const named = (name) => find(`[data-eq="${name}"]`);
  const test = (name) => find(`[data-testid="${name}"]`);
  const panels = [...shell.querySelectorAll('[data-eq-panel]')];
  const hud = find('.eq-hud');
  const menu = find('.eq-menu');
  const menuScroll = find('.eq-menu-scroll');
  const menuMessage = named('menu-message');
  const masthead = named('masthead');
  const modeSlot = named('mode-slot');
  const soloStage = named('solo-stage');
  const lanStage = named('lan-stage');
  const guestStage = named('guest-stage');
  const guestBg = named('guest-bg');
  const guestSky = named('guest-sky');
  const menuFooter = named('menu-footer');
  const chapter = named('chapter');
  const settingsDrawer = named('settings-drawer');
  const bindingDialog = find('.eq-binding-dialog');
  const backpackDialog = test('backpack');
  const confirmDialog = test('confirm-dialog');
  const webLanDialog = test('web-lan-dialog');
  const reconnectOverlay = test('reconnect-overlay');
  const toastLayer = named('toast-layer');
  const undoLayer = named('undo-layer');
  const obBanner = test('ob-banner');
  const obChecklist = test('ob-checklist');

  const mapButtons = [...shell.querySelectorAll('[data-eq="district"] [data-map]')];
  const lanMapButtons = [...shell.querySelectorAll('[data-eq="lan-district"] [data-lan-map]')];
  const pauseMapButtons = [...shell.querySelectorAll('[data-pause-map]')];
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

  const scopeOverlay = createScopeOverlay(scope, { style: styles.sniper });
  const presetButtons = [...backpackDialog.querySelectorAll('[data-style-preset]')];
  const styleButtons = [...backpackDialog.querySelectorAll('[data-style-cat]')];

  let editing = null;
  let conflict = null;
  let current = '';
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
  let pendingConfirm = null;
  let undoTimer = null;
  let rcInterval = null;
  let profileDebounce = null;
  let guestBackoffTimer = null;
  let obTimers = [];
  let obState = { active: false, move: false, combat: false, swap: false };

  function setText(node, value) {
    if (!node) return;
    const text = String(value ?? '');
    if (node.textContent !== text) node.textContent = text;
  }

  function moveKeysLabel() {
    const b = settings.bindings;
    const keys = [b.forward, b.left, b.back, b.right].map(keyLabel);
    return keys.join('') === 'WASD' ? 'WASD' : keys.join('/');
  }

  function swapKeysLabel() {
    const b = settings.bindings;
    return `${keyLabel(b.rifle)}/${keyLabel(b.knife)}/${keyLabel(b.lastWeapon)}`;
  }

  function updateLoadoutChip() {
    const opt = primary === 'sniper' ? primaryOptions[1] : primaryOptions[0];
    const artHost = named('chip-art');
    if (artHost) artHost.innerHTML = primaryArt(opt, 'eq-chip-art-svg');
    setText(named('chip-weapon'), `主武器：${opt.name} · 近战：蝴蝶刀`);
    setText(named('chip-skin'), `当前外观：${activeStylePresetName(styles)}`);
  }

  function paintBackpackSelection() {
    for (const { kind, button } of primaryCards) {
      const active = kind === primary;
      button.setAttribute('aria-pressed', String(active));
      setText(button.querySelector('.eq-primary-status > span'), active ? '已装配' : '选用');
    }
    updateLoadoutChip();
  }

  function setPrimary(kind) {
    primary = savePrimary(kind);
    paintBackpackSelection();
    renderGuestStage();
    renderLanJoinBody();
  }

  function onlineFriendsCount() {
    if (lobby.room?.players) {
      return lobby.room.players.filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId && p.connected !== false).length;
    }
    return Number(lobby.lanStatus.friends) || 0;
  }

  function onlineHumansCount() {
    if (lobby.room?.players) {
      return lobby.room.players.filter((p) => p.kind !== 'bot' && p.connected !== false).length;
    }
    return 1 + (Number(lobby.lanStatus.friends) || 0);
  }

  function isMultiplayerLive() {
    if (legacyLan || isGuestMode) return true;
    if (!roomSession) return false;
    if (!roomSession.view?.host) return true;
    return onlineFriendsCount() >= 1;
  }

  function copyInviteText(url) {
    if (!url) return;
    try { navigator.clipboard?.writeText?.(url).catch(() => {}); } catch {}
    lobby.copied = true;
    syncCopyLabels();
    toast('邀请链接已复制，发给同一 Wi-Fi 下的朋友即可加入', { tone: 's' });
    clearTimeout(lobby.copyTimer);
    lobby.copyTimer = setTimeout(() => {
      lobby.copied = false;
      syncCopyLabels();
    }, 2000);
  }

  function syncCopyLabels() {
    const topCopy = named('topbar-copy');
    if (topCopy) setText(topCopy, lobby.copied ? '✓ 已复制' : '复制');
    const mainCopy = test('lan-copy-invite');
    if (mainCopy) setText(mainCopy, lobby.copied ? '✓ 已复制' : '复制链接');
    const pauseCopy = test('pause-copy-invite');
    if (pauseCopy && lobby.lanStatus.hosting) {
      pauseCopy.innerHTML = `<span>${lobby.copied ? '✓ 邀请链接已复制' : '复制邀请链接'}</span><span class="eq-mono-accent">${onlineHumansCount()}/4 人</span>`;
    }
  }

  function renderTopBar() {
    const inGuest = isGuestMode && current === 'start';
    masthead.hidden = inGuest || current === 'loading' || current === 'ready_gate' || current === 'error';
    menuFooter.hidden = inGuest || current !== 'start' || lobby.desktopGuestState === 'waiting';

    if (caps.mode === 'desktop' || caps.mode === 'legacy') {
      const soloActive = lobby.mode === 'solo';
      const lanActive = lobby.mode === 'lan';
      const showLanDot = !lanActive && Boolean(lobby.lanStatus.hosting);
      modeSlot.innerHTML = `<div class="eq-seg eq-glass" role="tablist" aria-label="模式切换">
        <button type="button" role="tab" data-mode="solo" data-testid="mode-solo" aria-selected="${soloActive}">
          ${soloActive ? '<i class="eq-seg-dot"></i>' : ''}<span>单人模式</span>
        </button>
        <button type="button" role="tab" data-mode="lan" data-testid="lan-entry" aria-selected="${lanActive}">
          ${lanActive ? '<i class="eq-seg-dot"></i>' : showLanDot ? '<i class="eq-dot-live"></i>' : ''}<span>局域网联机</span>
        </button>
      </div>`;
    } else if (!legacyLan) {
      modeSlot.innerHTML = `<div class="eq-seg eq-glass">
        <span class="eq-seg-static"><i class="eq-seg-dot"></i><span>单人模式</span></span>
        <button type="button" class="eq-seg-quiet" data-testid="web-lan-info">局域网联机？</button>
      </div>`;
    } else {
      modeSlot.innerHTML = '';
    }

    // Strict #25 trim: NEVER show top-bar hosting pill when already viewing LAN · 开房间!
    const pill = test('topbar-lan-pill');
    const showTopPill = caps.mode === 'desktop' && lobby.lanStatus.hosting &&
      !(lobby.mode === 'lan' && lobby.lanTab === 'host' && current === 'start');
    pill.hidden = !showTopPill;
    if (showTopPill) {
      setText(named('topbar-lan-text'), `房间开放中 · ${onlineHumansCount()}/4 人`);
    }
    syncCopyLabels();
    named('desktop-f11-hint').hidden = !caps.hasDesktop;
    setText(named('binding-fixed'),
      `左键 攻击 · 右键 ${rightClickLabel} · 滚轮 切换武器 · Esc ${isMultiplayerLive() ? '对局菜单' : '暂停'}${caps.hasDesktop ? ' · F11 全屏' : ''}（固定）`);
  }

  function formatBotSummary(count, difficulty) {
    const n = normalizeBotCount(count);
    const label = botDifficultyLabel(difficulty);
    return n > 0 ? `${n} 名 AI · ${label}` : '无 AI · 自由跑图';
  }

  function renderRosterHtml({ hostLabel, selfEntry, friends, botCount = DEFAULT_BOT_COUNT, botDifficulty = DEFAULT_BOT_DIFFICULTY, passwordRequired, allowKick = false }) {
    const items = [
      `<span class="eq-roster-pill eq-roster-host"><i class="eq-dot-amber"></i>${esc(hostLabel)}</span>`,
    ];
    if (selfEntry) {
      items.push(`<span class="eq-roster-pill eq-roster-self" style="border-color:${esc(selfEntry.hex)}"><i style="background:${esc(selfEntry.hex)}"></i>${esc(selfEntry.name)}（你）</span>`);
    }
    for (const f of friends) {
      const hex = dyeHex(f.appearance);
      const statsText = f.stats ? ` title="${esc(`${f.stats.games} 局 · ${f.stats.kills} 淘汰 · ${f.stats.deaths} 阵亡 · ${f.stats.wins} 胜`)}"` : '';
      const kickBtn = allowKick ? `<button type="button" class="eq-roster-kick" data-kick-id="${esc(f.id)}" title="移出房间">移出</button>` : '';
      items.push(`<span class="eq-roster-pill"${statsText} style="border-color:${hex}"><i style="background:${hex}"></i><span>${esc(f.name)}${f.connected === false ? '（掉线）' : ''}</span>${kickBtn}</span>`);
    }
    const aiCount = normalizeBotCount(botCount);
    const aiLabel = botDifficultyLabel(botDifficulty);
    items.push(`<span class="eq-roster-pill eq-roster-ai">${aiCount > 0 ? `+ ${aiCount} 名 AI（${aiLabel}）` : '无 AI（纯真人）'}</span>`);
    if (passwordRequired) items.push(`<span class="eq-roster-pill eq-roster-pwd">已设房间密码</span>`);
    return `<span class="eq-roster-label">房间成员：</span>${items.join('')}`;
  }

  function syncBotBar(prefix, count, difficulty, disabled = false) {
    const bar = test(`${prefix}-bot-config`);
    if (!bar) return;
    const n = normalizeBotCount(count);
    const diff = normalizeBotDifficulty(difficulty);
    for (const btn of bar.querySelectorAll('[data-bot-diff]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.botDiff === diff));
      btn.disabled = disabled;
    }
    const range = test(`${prefix}-bot-range`);
    if (range) {
      range.value = String(n);
      range.disabled = disabled;
      range.style.setProperty('--eq-range', `${(100 * (n - BOT_COUNT_MIN)) / (BOT_COUNT_MAX - BOT_COUNT_MIN)}%`);
    }
    const dec = test(`${prefix}-bot-dec`);
    const inc = test(`${prefix}-bot-inc`);
    if (dec) dec.disabled = disabled || n <= BOT_COUNT_MIN;
    if (inc) inc.disabled = disabled || n >= BOT_COUNT_MAX;
    setText(test(`${prefix}-bot-count`), n > 0 ? `${n} 名` : '无 AI');
  }

  function syncBotControls() {
    const soloCount = normalizeBotCount(settings.botCount);
    const soloDiff = normalizeBotDifficulty(settings.botDifficulty);
    setText(named('rules-ai'), formatBotSummary(soloCount, soloDiff));
    syncBotBar('solo', soloCount, soloDiff, false);

    const lanCount = lobby.room?.botCount !== undefined ? normalizeBotCount(lobby.room.botCount) : soloCount;
    const lanDiff = lobby.room?.botDifficulty !== undefined ? normalizeBotDifficulty(lobby.room.botDifficulty) : soloDiff;
    const lanDiffLabel = botDifficultyLabel(lanDiff);
    setText(named('lan-off-hint'), lanCount > 0
      ? `最多 4 名真人同场 + ${lanCount} 名${lanDiffLabel} AI · 朋友可随时中途加入`
      : '最多 4 名真人同场（无 AI）· 朋友可随时中途加入');
    syncBotBar('lan', lanCount, lanDiff, Boolean(lobby.room && lobby.room.phase !== 'menu' && lobby.room.phase !== 'results'));
  }

  function formatNicLabel(nic) {
    if (!nic) return '';
    return `${nic.name} · ${nic.address}${nic.virtual ? '（虚拟网卡）' : ''}`;
  }

  function renderLanPanel() {
    const inLan = !isGuestMode && lobby.mode === 'lan' && current === 'start';
    soloStage.hidden = isGuestMode || lobby.mode !== 'solo';
    lanStage.hidden = !inLan;
    if (!inLan) return;

    const tabHost = test('lan-tab-host');
    const tabJoin = test('lan-tab-join');
    tabHost.setAttribute('aria-selected', String(lobby.lanTab === 'host'));
    tabJoin.setAttribute('aria-selected', String(lobby.lanTab === 'join'));

    const isOpen = Boolean(lobby.lanStatus.hosting || lobby.hostParity);
    const statusPill = test('lan-status-pill');
    statusPill.hidden = !(lobby.lanTab === 'host' && isOpen);
    if (!statusPill.hidden) {
      setText(named('lan-status-text'), `开放中 · ${onlineHumansCount()}/4 人`);
    }

    const hostOff = named('lan-host-off');
    const hostOpen = named('lan-host-open');
    const joinBody = named('lan-join-body');

    hostOff.hidden = !(lobby.lanTab === 'host' && !isOpen);
    hostOpen.hidden = !(lobby.lanTab === 'host' && isOpen);
    joinBody.hidden = lobby.lanTab !== 'join';

    if (lobby.lanTab === 'host') {
      const info = districtInfo(currentDistrict);
      const roomBots = lobby.room?.botCount ?? settings.botCount;
      const roomDiff = lobby.room?.botDifficulty ?? settings.botDifficulty;
      if (!isOpen) {
        named('lan-off-thumb').innerHTML = districtSvg(currentDistrict);
        setText(named('lan-off-map'), `当前已同步地图 · ${info.name}`);
        const offErr = named('lan-off-error');
        setText(offErr, lobby.lanError);
        offErr.hidden = !lobby.lanError;
      } else {
        const inviteInput = test('lan-invite');
        inviteInput.value = lobby.lanStatus.invite || '';
        const helpBox = named('lan-help-box');
        helpBox.hidden = !lobby.helpOpen;
        setText(test('lan-help-toggle'), `连不上？ ${lobby.helpOpen ? '▴' : '▾'}`);
        const curNic = lobby.nics.find((n) => n.address === lobby.lanStatus.address) || lobby.nics[0];
        setText(named('lan-cur-nic'), curNic ? `（当前：${formatNicLabel(curNic)}）` : '');

        const friends = (lobby.room?.players ?? []).filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId);
        const rosterEl = test('lan-roster');
        rosterEl.innerHTML = renderRosterHtml({
          hostLabel: '房主（你）',
          selfEntry: null,
          friends,
          botCount: roomBots,
          botDifficulty: roomDiff,
          passwordRequired: Boolean(lobby.room?.passwordRequired),
          allowKick: true,
        });

        for (const btn of lanMapButtons) {
          const sel = btn.dataset.lanMap === currentDistrict;
          btn.setAttribute('aria-pressed', String(sel));
          const cur = btn.querySelector('.eq-mcard-cur');
          if (cur) cur.hidden = !sel;
        }

        const fc = onlineFriendsCount();
        const aiN = normalizeBotCount(roomBots);
        const aiLbl = botDifficultyLabel(roomDiff);
        setText(named('lan-dropin-note'), fc === 0
          ? (aiN > 0 ? `无需等人齐，可先与 ${aiN} 名${aiLbl} AI 开打，朋友随时中途加入` : '当前未配置 AI，可先进入地图热身，朋友随时中途加入')
          : `房间内已有 ${fc} 位朋友，开局后全体同步进场`);

        const openErr = named('lan-open-error');
        const msg = lobby.lanError || lobby.sessionStatus?.warning || '';
        setText(openErr, msg);
        openErr.hidden = !msg;

        const cfgPanel = test('lan-cfg-panel');
        cfgPanel.hidden = !lobby.cfgOpen;
        setText(test('lan-cfg-toggle'), `房间设置 ${lobby.cfgOpen ? '▴' : '▾'}`);

        const pwdRequired = Boolean(lobby.room?.passwordRequired);
        setText(test('room-set-password'), pwdRequired ? '修改' : '保存');
        test('room-clear-password').hidden = !pwdRequired;

        const nicSel = test('lan-nic-select');
        const nicKey = lobby.nics.map((n) => n.address).join(',') + '|' + (lobby.lanStatus.address || '');
        if (nicSel.dataset.key !== nicKey) {
          nicSel.dataset.key = nicKey;
          nicSel.innerHTML = lobby.nics.length
            ? lobby.nics.map((nic) => `<option value="${esc(nic.address)}" ${nic.address === lobby.lanStatus.address ? 'selected' : ''}>${esc(formatNicLabel(nic))}</option>`).join('')
            : `<option value="${esc(lobby.lanStatus.address || '')}">${esc(lobby.lanStatus.address || '本机地址')}</option>`;
        }

        const kickAll = test('room-disconnect');
        kickAll.hidden = fc < 1;
        kickAll.disabled = fc < 1;
        if (fc >= 1) setText(kickAll, `断开全部朋友 (${fc})`);
      }
      syncCopyLabels();
    } else {
      renderLanJoinBody();
    }
  }

  function renderDyeSwatches(selectedIndex, attr, styleMode = 'inline') {
    if (styleMode === 'card') {
      return `<div class="eq-dye-grid" role="radiogroup" aria-label="选择角色配色">
        ${GUEST_DYES.map((d) => {
          const sel = Number(selectedIndex) === d.index;
          return `<button type="button" role="radio" aria-checked="${sel}" ${attr}="${d.index}" class="eq-dye-card${sel ? ' is-selected' : ''}" style="--dye:${d.hex}">
            <span class="eq-dye-swatch">${sel ? '✓' : ''}</span>
            <span class="eq-dye-name">${d.name}</span>
          </button>`;
        }).join('')}
      </div>`;
    }
    return `<div class="eq-dye-row" role="radiogroup" aria-label="选择角色配色">
      ${GUEST_DYES.map((d) => {
        const sel = Number(selectedIndex) === d.index;
        return `<button type="button" role="radio" aria-checked="${sel}" ${attr}="${d.index}" title="${d.name}" class="eq-dye-pill${sel ? ' is-selected' : ''}" style="--dye:${d.hex}">
          <i class="eq-dye-dot"></i>${styleMode === 'compact' ? '' : `<span>${d.name}</span>`}
        </button>`;
      }).join('')}
    </div>`;
  }

  function captureFocus(container) {
    const active = document.activeElement;
    if (!active || !container.contains(active)) return null;
    const tid = active.getAttribute('data-testid');
    if (!tid) return null;
    return {
      tid,
      start: typeof active.selectionStart === 'number' ? active.selectionStart : null,
      end: typeof active.selectionEnd === 'number' ? active.selectionEnd : null,
    };
  }
  function restoreFocus(container, snap) {
    if (!snap) return;
    const next = container.querySelector(`[data-testid="${snap.tid}"]`);
    if (!next || next.disabled) return;
    next.focus({ preventScroll: true });
    if (snap.start != null && typeof next.setSelectionRange === 'function') {
      try { next.setSelectionRange(snap.start, snap.end ?? snap.start); } catch {}
    }
  }

  let lastLanJoinKey = '';
  let lastGuestKey = '';

  function renderLanJoinBody() {
    const joinBody = named('lan-join-body');
    if (!joinBody || lobby.mode !== 'lan' || lobby.lanTab !== 'join') return;

    const wOpt = primary === 'sniper' ? primaryOptions[1] : primaryOptions[0];
    const skinName = activeStylePresetName(styles);
    const key = JSON.stringify([
      lobby.desktopGuestState, lobby.joinPasswordRequired, lobby.joinError,
      lobby.dgDye, primary, skinName,
      lobby.room ? [lobby.room.map, lobby.room.phase, lobby.room.paused, lobby.room.botCount, lobby.room.botDifficulty, lobby.room.players] : null,
    ]);
    if (key === lastLanJoinKey && joinBody.firstElementChild) return;
    lastLanJoinKey = key;
    const focusSnap = captureFocus(joinBody);

    if (lobby.desktopGuestState === 'waiting' && lobby.room) {
      const info = districtInfo(lobby.room.map);
      const selfPlayer = lobby.room.players.find((p) => p.id === lobby.sessionStatus?.id);
      const otherFriends = lobby.room.players.filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId && p.id !== lobby.sessionStatus?.id);
      const hostPlayer = lobby.room.players.find((p) => p.id === lobby.room.hostId);
      const selfName = selfPlayer?.name || lobby.dgNick || '余烬特工';
      const selfDye = selfPlayer?.appearance ?? lobby.dgDye;

      joinBody.innerHTML = `<div class="eq-wait-box">
        <div class="eq-wait-head">
          <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
          <div class="eq-wait-meta">
            <div class="eq-eyebrow">${esc(hostPlayer?.name || '房主')}的房间 · 已连接</div>
            <strong>${esc(info.name)} · ${esc(info.en)}</strong>
          </div>
          <span class="eq-pill-outline">本机渲染 · 原画质</span>
        </div>
        <div class="eq-wait-pulse"><i class="eq-dot-live"></i><span>${lobby.room.paused ? '房主已暂停' : '等待房主开始对局…'}</span></div>
        <div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: `房主 · ${hostPlayer?.name || '房主'}`,
          selfEntry: { name: selfName, hex: dyeHex(selfDye) },
          friends: otherFriends,
          botCount: lobby.room.botCount,
          botDifficulty: lobby.room.botDifficulty,
          passwordRequired: false,
        })}</div>
        <div class="eq-wait-profile">
          <div class="eq-wait-profile-label">等待期间可直接修改昵称与外观配色（实时同步，无需重连）</div>
          <div class="eq-wait-profile-row">
            <input type="text" maxlength="24" class="eq-field" data-testid="dg-wait-nick" value="${esc(lobby.dgNick)}" placeholder="修改昵称">
            ${renderDyeSwatches(lobby.dgDye, 'data-dg-dye', 'compact')}
          </div>
        </div>
        <div class="eq-wait-foot">
          <div class="eq-wait-foot-left">
            <button type="button" class="eq-config-button" data-eq="wait-open-bp">装备与外观（${esc(wOpt.name)} · ${esc(skinName)}）</button>
            <button type="button" class="eq-config-button" data-eq="wait-open-set">设置</button>
          </div>
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="dg-leave">离开房间</button>
        </div>
      </div>`;
      restoreFocus(joinBody, focusSnap);
      return;
    }

    const busy = lobby.desktopGuestState === 'connecting';
    const needPwd = lobby.joinPasswordRequired || lobby.desktopGuestState === 'password';
    joinBody.innerHTML = `<form class="eq-join-form" data-eq="dg-join-form">
      <div class="eq-join-lead-row">
        <p class="eq-lan-off-sub">粘贴朋友发来的邀请链接，或直接输入局域网 IPv4 地址即可加入。</p>
        <span class="eq-pill-outline">本机渲染 · 原画质</span>
      </div>
      <div class="eq-cfg-field">
        <label for="eq-dg-invite">房间链接或局域网地址</label>
        <div class="eq-cfg-input-row">
          <input id="eq-dg-invite" type="text" class="eq-field eq-mono" data-testid="dg-invite" value="${esc(lobby.dgInvite)}" placeholder="例如 192.168.1.88 或 http://192.168.1.88:4174/?lan=1" ${busy ? 'disabled' : ''}>
          <button type="submit" class="eq-button eq-primary eq-btn-sm" data-testid="dg-connect" ${busy ? 'disabled' : ''}><span>${busy ? '连接中…' : '连接房间'}</span></button>
        </div>
      </div>
      ${needPwd ? `<div class="eq-cfg-field">
        <label for="eq-dg-password">此房间已设密码</label>
        <input id="eq-dg-password" type="password" maxlength="128" class="eq-field" data-testid="dg-password" value="${esc(lobby.dgPassword)}" placeholder="输入房主告知的房间密码" autocomplete="off">
      </div>` : ''}
      ${lobby.joinError ? `<p class="eq-inline-error" role="alert">${esc(lobby.joinError)}</p>` : ''}
      <div class="eq-join-profile-box">
        <div class="eq-cfg-field">
          <label for="eq-dg-nick">你的昵称</label>
          <input id="eq-dg-nick" type="text" maxlength="24" class="eq-field" data-testid="dg-nick" value="${esc(lobby.dgNick)}" placeholder="输入你的昵称">
        </div>
        <div class="eq-cfg-field">
          <span>外观配色</span>
          ${renderDyeSwatches(lobby.dgDye, 'data-dg-dye', 'inline')}
        </div>
      </div>
    </form>`;
    restoreFocus(joinBody, focusSnap);
  }

  function renderGuestStage() {
    const show = isGuestMode && current === 'start';
    guestBg.hidden = !show;
    guestStage.hidden = !show;
    if (!show) return;

    const st = lobby.sessionStatus || {};
    const summary = st.summary;
    const room = lobby.room;
    const mapId = room?.map || summary?.map || currentDistrict;
    if (mapId && mapId !== currentDistrict) {
      currentDistrict = shell.dataset.district = mapId;
    }
    const info = districtInfo(mapId);
    guestSky.innerHTML = districtSvg(info.id, 'eq-guest-sky-svg');

    clearTimeout(guestBackoffTimer);
    const waitSec = st.retryUntil ? Math.max(0, Math.ceil((st.retryUntil - performance.now()) / 1000)) : 0;
    if (waitSec > 0) {
      guestBackoffTimer = setTimeout(renderGuestStage, Math.min(1000, st.retryUntil - performance.now() + 20));
    }

    const wOpt = primary === 'sniper' ? primaryOptions[1] : primaryOptions[0];
    const skinName = activeStylePresetName(styles);
    const guestKey = JSON.stringify([
      st.connection, Boolean(st.joining), st.problem, waitSec, Boolean(st.video),
      summary ? [summary.map, summary.phase, summary.accepting, summary.joinable, summary.humans, summary.maxPlayers, summary.botCount, summary.botDifficulty, summary.passwordRequired, summary.hostName] : null,
      room ? [room.map, room.phase, room.paused, room.botCount, room.botDifficulty, room.players] : null,
      lobby.guestDye, primary, skinName, moveKeysLabel(), swapKeysLabel(),
    ]);
    if (guestKey === lastGuestKey && guestStage.firstElementChild) return;
    lastGuestKey = guestKey;
    const focusSnap = captureFocus(guestStage);

    const coreStripHtml = `<div class="eq-guest-strip">
      <span><kbd>${esc(moveKeysLabel())}</kbd> 移动</span><i>·</i>
      <span><kbd>左键</kbd> 开火</span><i>·</i>
      <span><kbd>右键</kbd> 瞄准/重刺</span><i>·</i>
      <span><kbd>${esc(swapKeysLabel())}</kbd> 切枪刀</span>
    </div>`;

    // 1. Connecting skeleton (zero 2-room flash, zero "桌面房间")
    if (!room && !summary && st.connection !== 'closed') {
      guestStage.innerHTML = `<div class="eq-guest-card eq-glass" data-testid="guest-connecting">
        <div class="eq-guest-head">
          <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>余烬港</span></div></div>
          <span class="eq-pill-outline">加入局域网对局</span>
        </div>
        <div class="eq-guest-skel">
          <div class="eq-wait-pulse"><i class="eq-dot-amber"></i><span>正在连接房主房间…</span></div>
          <div class="eq-skel-bar"></div>
          <div class="eq-skel-pair"><i></i><i></i></div>
          <p class="eq-muted-note">轻量化直连，正在获取当前地图与空余席位</p>
        </div>
      </div>`;
      return;
    }

    // 2. Active GuestWaiting (joined while room is in menu or paused)
    if (room && (room.phase === 'menu' || room.paused)) {
      const selfPlayer = room.players.find((p) => p.id === st.id);
      const otherFriends = room.players.filter((p) => p.kind !== 'bot' && p.id !== room.hostId && p.id !== st.id);
      const hostPlayer = room.players.find((p) => p.id === room.hostId);
      const selfName = selfPlayer?.name || lobby.guestNick || '玩家';
      const selfDye = selfPlayer?.appearance ?? lobby.guestDye;
      const renderBadge = st.video ? '房主代渲染（省显卡）' : '本机渲染（低延迟）';

      guestStage.innerHTML = `<div class="eq-guest-card eq-guest-card-wide eq-glass" data-testid="guest-waiting-card">
        <div class="eq-wait-head">
          <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
          <div class="eq-wait-meta">
            <div class="eq-eyebrow">已加入房主的房间</div>
            <strong>${esc(info.name)} · ${esc(info.en)}</strong>
          </div>
          <span class="eq-pill-outline">${renderBadge}</span>
        </div>
        <div class="eq-wait-pulse" data-testid="guest-waiting-status"><i class="eq-dot-live"></i><span>${room.paused ? '房主已暂停' : '等待房主开始对局…'}</span></div>
        <div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: hostPlayer?.name || '房主',
          selfEntry: { name: selfName, hex: dyeHex(selfDye) },
          friends: otherFriends,
          botCount: room.botCount,
          botDifficulty: room.botDifficulty,
          passwordRequired: false,
        })}</div>
        ${room.phase === 'menu' ? `<div class="eq-wait-profile">
          <div class="eq-wait-profile-label">等待期间可直接修改昵称与角色配色（免重连实时同步）</div>
          <div class="eq-wait-profile-row">
            <input type="text" maxlength="24" class="eq-field" data-testid="guest-wait-nick" value="${esc(lobby.guestNick)}" placeholder="修改昵称">
            ${renderDyeSwatches(lobby.guestDye, 'data-guest-dye', 'compact')}
          </div>
        </div>` : ''}
        <div class="eq-wait-foot">
          <div class="eq-wait-foot-left">
            <button type="button" class="eq-config-button" data-eq="wait-open-bp">装备与外观（${esc(wOpt.name)} · ${esc(skinName)}）</button>
            <button type="button" class="eq-config-button" data-eq="wait-open-set">设置</button>
          </div>
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="lan-leave">离开房间</button>
        </div>
      </div>`;
      restoreFocus(guestStage, focusSnap);
      return;
    }

    // 3. Jackbox Zero-WebGL Browser Guest Join Card
    const disconnected = st.connection === 'closed';
    const closed = !disconnected && summary && !summary.accepting;
    const full = !disconnected && summary && summary.accepting && !summary.joinable;
    const inMatch = summary?.phase === 'playing' || summary?.phase === 'loading';
    const canSoloFallback = typeof WebGL2RenderingContext !== 'undefined';

    if (disconnected || closed) {
      const title = disconnected ? '连接已断开' : '房主暂未开启新加入';
      const detail = disconnected
        ? (st.problem || '无法连接到房主房间。请确认房主仍在运行游戏，且双方连在同一 Wi-Fi 下。')
        : '房主已暂停接受新成员加入，稍后可点击重试连接。';
      guestStage.innerHTML = `<div class="eq-guest-card eq-glass" data-testid="guest-join-card" data-connection="${esc(st.connection || 'closed')}">
        <div class="eq-guest-head">
          <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>余烬港</span></div></div>
          <span class="eq-pill-danger">${disconnected ? '连接断开' : '房间未开放'}</span>
        </div>
        <div class="eq-guest-recovery">
          <h2>${title}</h2>
          <p>${esc(detail)}</p>
          <div class="eq-guest-recovery-actions">
            <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="lan-retry"><span>重试连接</span></button>
            ${canSoloFallback ? `<button type="button" class="eq-config-button" data-testid="guest-fallback-solo">单人练习（本机）</button>` : ''}
          </div>
        </div>
        ${coreStripHtml}
      </div>`;
      return;
    }

    const humans = summary?.humans ?? 1;
    const maxPlayers = summary?.maxPlayers ?? 4;
    const botCount = normalizeBotCount(summary?.botCount ?? DEFAULT_BOT_COUNT);
    const botDiffLabel = botDifficultyLabel(summary?.botDifficulty ?? DEFAULT_BOT_DIFFICULTY);
    const aiText = botCount > 0 ? `${botCount} ${botDiffLabel} AI` : '无 AI';
    const statusText = full ? `房间已满 (${humans}/${maxPlayers})` : inMatch ? '进行中 · 可中途加入' : '等待开局';
    const statusCls = full ? 'eq-pill-danger' : inMatch ? 'eq-pill-warn' : 'eq-pill-live';
    const errText = waitSec > 0 ? `${st.problem || '尝试过于频繁。'} 请等待 ${waitSec} 秒后重试。` : (st.problem || '');
    const joining = Boolean(st.joining);
    const submitDisabled = full || joining || waitSec > 0 || st.connection !== 'open';

    guestStage.innerHTML = `<form class="eq-guest-card eq-glass" data-testid="guest-join-card" data-eq="guest-join-form" data-connection="${esc(st.connection || 'open')}">
      <div class="eq-guest-head">
        <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>余烬港</span></div></div>
        <span class="eq-pill-outline">加入局域网对局</span>
      </div>
      <div class="eq-guest-context">
        <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
        <div class="eq-guest-context-info">
          <div class="eq-guest-context-row">
            <strong>${esc(info.name)}</strong>
            <span class="${statusCls}">${statusText}</span>
          </div>
          <div class="eq-muted-note">${esc(summary?.hostName || '房主')}的房间 · 真人 ${humans}/${maxPlayers} · ${aiText}</div>
        </div>
      </div>
      <div class="eq-cfg-field">
        <label for="eq-lan-name">你的游戏昵称</label>
        <input id="eq-lan-name" type="text" maxlength="24" class="eq-field" data-testid="lan-name" value="${esc(lobby.guestNick)}" placeholder="输入你的昵称" autocomplete="nickname" ${full || joining ? 'disabled' : ''}>
      </div>
      <div class="eq-cfg-field">
        <div class="eq-dye-head">
          <span>选择角色配色</span>
          <span class="eq-dye-selected"><i style="background:${dyeHex(lobby.guestDye)}"></i>已选：${dyeName(lobby.guestDye)}</span>
        </div>
        ${renderDyeSwatches(lobby.guestDye, 'data-guest-dye', 'card')}
      </div>
      ${summary?.passwordRequired && !full ? `<div class="eq-cfg-field">
        <label for="eq-lan-password" class="eq-label-accent">此房间已设密码</label>
        <input id="eq-lan-password" type="password" maxlength="128" class="eq-field" data-testid="lan-password" value="${esc(lobby.guestPassword)}" placeholder="输入房主告知的房间密码" autocomplete="off">
      </div>` : ''}
      ${errText ? `<p class="eq-inline-error eq-lan-error" role="alert">${esc(errText)}</p>` : `<p class="eq-inline-error eq-lan-error" role="alert" hidden></p>`}
      ${full ? `<div class="eq-guest-full-actions">
        <button type="button" class="eq-button eq-btn-full" disabled data-testid="lan-join">房间已满 (${humans}/${maxPlayers}) · 暂无法加入</button>
        <div class="eq-guest-recovery-actions">
          <button type="button" class="eq-config-button" data-testid="lan-retry">重试连接</button>
          ${canSoloFallback ? `<button type="button" class="eq-config-button" data-testid="guest-fallback-solo">单人练习（本机）</button>` : ''}
        </div>
      </div>` : `<button type="submit" class="eq-button eq-primary eq-btn-full" data-testid="lan-join" ${submitDisabled ? 'disabled' : ''}><span>${joining ? '正在加入…' : inMatch ? '加入进行中的对局' : '加入对局'}</span>${arrow}</button>`}
      ${coreStripHtml}
    </form>`;
    restoreFocus(guestStage, focusSnap);
  }

  function renderPausePanel() {
    if (current !== 'pause') return;
    const isHost = Boolean(roomSession?.view?.host);
    const isGuest = Boolean(roomSession && !isHost) || legacyLan;
    const isSolo = !roomSession && !legacyLan;
    const liveMp = isMultiplayerLive();
    const badge = test('pause-badge');
    badge.classList.toggle('is-live', liveMp);
    badge.innerHTML = liveMp
      ? `<i class="eq-dot-danger"></i>联机进行中（战场不会暂停）`
      : '已暂停';
    setText(named('pause-map-label'), districtInfo(currentDistrict).name);
    setText(named('pause-desc'), liveMp
      ? '联机战局仍在实时进行，点击继续对局以重新锁定鼠标。'
      : '对局已暂停，点击继续对局以重新锁定鼠标。');

    const copyBtn = test('pause-copy-invite');
    copyBtn.hidden = !isHost;
    if (isHost) {
      if (lobby.lanStatus.hosting) {
        syncCopyLabels();
      } else {
        copyBtn.innerHTML = `<span>开启局域网邀请</span><span class="eq-mono-accent">1/4 人</span>`;
      }
    }

    named('pause-map-fold').hidden = isGuest;
    named('pause-map-body').hidden = !lobby.pauseMapOpen;
    test('pause-map-toggle').innerHTML = `<span>更换地图（当前：${esc(districtInfo(currentDistrict).name)}）</span><span>${lobby.pauseMapOpen ? '▴' : '▾'}</span>`;
    for (const btn of pauseMapButtons) {
      const id = btn.dataset.pauseMap;
      const sel = isHost ? id === lobby.pauseMapSelected : id === currentDistrict;
      btn.setAttribute('aria-pressed', String(sel));
      btn.disabled = isHost && id === currentDistrict;
    }
    const confirmMapBtn = test('room-confirm');
    const showConfirm = isHost && lobby.pauseMapOpen && lobby.pauseMapSelected && lobby.pauseMapSelected !== currentDistrict;
    confirmMapBtn.hidden = !showConfirm;
    if (showConfirm) {
      setText(confirmMapBtn, `确认结束本局，前往${districtInfo(lobby.pauseMapSelected).name}`);
    }

    const roomFold = named('pause-room-fold');
    roomFold.hidden = !isHost;
    const roomBody = named('pause-room-body');
    roomBody.hidden = !lobby.pauseCfgOpen;
    test('pause-room-toggle').innerHTML = `<span>房间管理</span><span>${lobby.pauseCfgOpen ? '▴' : '▾'}</span>`;
    if (isHost && lobby.pauseCfgOpen) {
      const fc = onlineFriendsCount();
      const friends = (lobby.room?.players ?? []).filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId);
      const pwdRequired = Boolean(lobby.room?.passwordRequired);
      roomBody.innerHTML = `<div class="eq-pause-room-mgr">
        <form class="eq-cfg-field" data-eq="pause-pwd-form">
          <label for="eq-pause-pwd">房间密码（可选）</label>
          <div class="eq-cfg-input-row">
            <input id="eq-pause-pwd" type="password" maxlength="128" placeholder="留空表示无需密码" autocomplete="new-password" data-testid="pause-room-password">
            <button type="submit" class="eq-config-button" data-testid="pause-set-password">${pwdRequired ? '修改' : '保存'}</button>
            ${pwdRequired ? `<button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="pause-clear-password">清除</button>` : ''}
          </div>
        </form>
        ${lobby.lanStatus.hosting && lobby.nics.length ? `<div class="eq-cfg-field">
          <label for="eq-pause-nic">局域网分享地址</label>
          <select id="eq-pause-nic" data-testid="pause-nic-select">${lobby.nics.map((nic) => `<option value="${esc(nic.address)}" ${nic.address === lobby.lanStatus.address ? 'selected' : ''}>${esc(formatNicLabel(nic))}</option>`).join('')}</select>
        </div>` : ''}
        ${friends.length ? `<div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: '房主（你）',
          selfEntry: null,
          friends,
          passwordRequired: false,
          allowKick: true,
        })}</div>` : ''}
        <div class="eq-cfg-foot">
          ${lobby.lanStatus.hosting
            ? `<button type="button" class="eq-config-button" data-testid="pause-close-invite">关闭局域网邀请</button>`
            : `<button type="button" class="eq-config-button" data-testid="pause-open-invite">开启局域网邀请</button>`}
          ${fc >= 1 ? `<button type="button" class="eq-btn-danger" data-testid="pause-disconnect">断开全部朋友 (${fc})</button>` : ''}
        </div>
      </div>`;
    }

    const pausePanel = find('[data-eq-panel="pause"]');
    pausePanel.querySelector('[data-eq-action="restart"]').hidden = !isSolo;
    pausePanel.querySelector('[data-eq-action="menu"]').hidden = !isSolo;
    test('pause-return-room').hidden = !isHost;
    test('pause-to-solo').hidden = !isHost;
    pausePanel.querySelector('[data-eq-action="lobby"]').hidden = !isGuest;
  }

  function renderResultsPanel(details = {}) {
    const isHost = Boolean(roomSession?.view?.host);
    const isGuest = Boolean(roomSession && !isHost) || legacyLan;
    const isSolo = !roomSession && !legacyLan;
    const resPanel = find('[data-eq-panel="results"]');
    const picker = resPanel.querySelector('[data-eq="district"]');
    if (picker) picker.hidden = isGuest;
    setText(named('results-map-label'), districtInfo(currentDistrict).name);

    const ranked = rankedRows(details.rows ?? lastState?.rows ?? []);
    const index = ranked.findIndex((row) => row.isPlayer);
    const selfRow = ranked[index];
    setText(named('rank'), details.rank ?? (index === -1 ? '—' : `${index + 1} / ${ranked.length}`));
    setText(named('result-kills'), details.kills ?? selfRow?.kills ?? lastState?.kills ?? 0);
    setText(named('result-deaths'), details.deaths ?? selfRow?.deaths ?? lastState?.deaths ?? 0);

    const boardHost = named('results-board');
    if (ranked.length) {
      boardHost.innerHTML = `<table class="eq-res-table"><thead><tr><th>排名</th><th>玩家</th>${roomSession || legacyLan ? '<th>角色</th>' : ''}<th>淘汰</th><th>阵亡</th></tr></thead><tbody>
        ${ranked.map((row, i) => `<tr class="${row.isPlayer ? 'eq-player-row' : ''}"><td>${String(i + 1).padStart(2, '0')}</td><td>${esc(row.connected === false ? `${row.name}（掉线）` : row.name)}</td>${roomSession || legacyLan ? `<td>${esc(row.role ?? '')}</td>` : ''}<td>${row.kills ?? 0}</td><td>${row.deaths ?? 0}</td></tr>`).join('')}
      </tbody></table>`;
    } else {
      boardHost.innerHTML = '';
    }

    named('results-guest-note').hidden = !isGuest;
    const replayBtn = test('replay');
    replayBtn.hidden = isGuest;
    setText(replayBtn.querySelector('span').lastChild, ' 再来一局');
    test('results-return-room').hidden = !isHost;
    test('results-menu').hidden = !isSolo;
    test('results-to-solo').hidden = !isHost;
    test('results-leave').hidden = !isGuest;
  }

  function renderReconnectOverlay() {
    const rc = lobby.sessionStatus?.reconnecting;
    if (!rc) {
      reconnectOverlay.hidden = true;
      if (rcInterval) { clearInterval(rcInterval); rcInterval = null; }
      return;
    }
    reconnectOverlay.hidden = false;
    const paint = () => {
      const cur = lobby.sessionStatus?.reconnecting;
      if (!cur) { reconnectOverlay.hidden = true; clearInterval(rcInterval); rcInterval = null; return; }
      const rem = Math.max(0, (cur.deadline - performance.now()) / 1000);
      setText(named('rc-cd'), `${rem.toFixed(1)}s`);
      const bar = named('rc-bar');
      if (bar) bar.style.width = `${clamp((rem / (RECONNECT_WINDOW_MS / 1000)) * 100, 0, 100).toFixed(1)}%`;
      const stepsEl = named('rc-steps');
      const idx = Math.max(0, (cur.attempt || 1) - 1);
      stepsEl.innerHTML = RECONNECT_BACKOFF_MS.map((ms, i) => {
        const cls = i === idx ? 'is-active' : i < idx ? 'is-done' : '';
        const lbl = i === idx ? '重试中…' : i < idx ? '已尝试' : '待命';
        return `<div class="eq-rc-step ${cls}"><span>第 ${i + 1} 次 (${(ms / 1000).toFixed(1)}s)</span><strong>${lbl}</strong></div>`;
      }).join('');
    };
    paint();
    if (!rcInterval) rcInterval = setInterval(paint, 120);
  }

  function renderLobbyAll() {
    renderTopBar();
    syncBotControls();
    renderLanPanel();
    renderGuestStage();
    renderReconnectOverlay();
    if (current === 'pause') renderPausePanel();
  }

  function setCapabilities(nextCaps) {
    caps = { ...caps, ...nextCaps };
    renderTopBar();
  }

  function setLobbyState(patch = {}) {
    Object.assign(lobby, patch);
    if (patch.sessionStatus && isGuestMode && !lobby.guestPrefilled) {
      const saved = patch.sessionStatus.savedFriendProfile;
      if (saved) {
        lobby.guestNick = saved.name || '';
        lobby.guestDye = Number.isInteger(saved.appearance) ? saved.appearance : 0;
        lobby.guestPrefilled = true;
      }
    }
    renderLobbyAll();
  }

  // --- Toast & 8s Undo Banner ---
  let toastSeq = 0;
  function toast(text, { dot = null, tone = 'd', ms = 3600 } = {}) {
    const id = ++toastSeq;
    const item = document.createElement('div');
    item.className = `eq-toast eq-glass is-${tone}`;
    item.dataset.toastId = String(id);
    item.innerHTML = `${dot ? `<i class="eq-toast-dot" style="background:${esc(dot)}"></i>` : ''}<span>${esc(text)}</span>`;
    toastLayer.append(item);
    while (toastLayer.children.length > 4) toastLayer.firstElementChild.remove();
    setTimeout(() => item.remove(), ms);
  }

  function clearUndoBanner() {
    if (undoTimer) { clearInterval(undoTimer); undoTimer = null; }
    undoLayer.replaceChildren();
  }

  function showUndoBanner(text, { actionLabel = '重新开启', seconds = 8, onAction } = {}) {
    clearUndoBanner();
    let rem = seconds;
    const bar = document.createElement('div');
    bar.className = 'eq-undo-bar eq-glass';
    bar.dataset.testid = 'undo-banner';
    bar.innerHTML = `<div class="eq-undo-text"><strong data-eq="undo-sec">${rem}s</strong><span>${esc(text)}</span></div>
      <button type="button" class="eq-pill-accent" data-testid="undo-action">${esc(actionLabel)}</button>`;
    bar.querySelector('[data-testid="undo-action"]').addEventListener('click', () => {
      clearUndoBanner();
      onAction?.();
    });
    undoLayer.append(bar);
    undoTimer = setInterval(() => {
      rem -= 1;
      if (rem <= 0) clearUndoBanner();
      else setText(bar.querySelector('[data-eq="undo-sec"]'), `${rem}s`);
    }, 1000);
  }

  function openConfirm({ title, body, keepLabel = '留在局域网房间', confirmLabel = '确认关闭', onConfirm } = {}) {
    pendingConfirm = onConfirm ?? null;
    setText(named('confirm-title'), title);
    setText(named('confirm-body'), body);
    setText(test('confirm-keep'), keepLabel);
    setText(test('confirm-ok'), confirmLabel);
    if (!confirmDialog.open) confirmDialog.showModal();
  }

  function openSettings(open) {
    const next = Boolean(open);
    settingsDrawer.dataset.open = String(next);
    settingsDrawer.setAttribute('aria-hidden', String(!next));
  }

  // --- Novice Front-60s FTUE ---
  function clearOnboarding() {
    for (const id of obTimers) clearTimeout(id);
    obTimers = [];
    obState.active = false;
    obBanner.hidden = true;
    obChecklist.hidden = true;
  }

  function startOnboarding() {
    try {
      if (localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'done') return;
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'done');
    } catch { /* Proceed in-memory if storage blocked. */ }
    clearOnboarding();
    obState = { active: true, move: false, combat: false, swap: false };
    setText(named('ob-move-key'), moveKeysLabel());
    setText(named('ob-swap-key'), swapKeysLabel());
    for (const row of obChecklist.querySelectorAll('.eq-ob-item')) row.classList.remove('is-done');
    obBanner.hidden = false;
    obChecklist.hidden = false;
    obTimers.push(
      setTimeout(() => { obBanner.hidden = true; }, 5000),
      setTimeout(() => { obChecklist.hidden = true; obState.active = false; }, 20000),
    );
  }

  function completeOnboardingStep(step) {
    if (!obState.active || !['move', 'combat', 'swap'].includes(step) || obState[step]) return;
    obState[step] = true;
    const row = obChecklist.querySelector(`[data-ob-step="${step}"]`);
    if (row) row.classList.add('is-done');
    if (obState.move && obState.combat && obState.swap) {
      obState.active = false;
      obTimers.push(setTimeout(() => { obChecklist.hidden = true; }, 1800));
    }
  }

  // --- Event wiring (all registered ONCE at createUI time — zero listener leaks!) ---
  for (const button of mapButtons) {
    button.addEventListener('click', () => {
      if (button.dataset.map !== currentDistrict) onDistrict?.(button.dataset.map);
    });
  }
  for (const button of lanMapButtons) {
    button.addEventListener('click', () => {
      if (button.dataset.lanMap !== currentDistrict) onDistrict?.(button.dataset.lanMap);
    });
  }
  for (const button of pauseMapButtons) {
    button.addEventListener('click', () => {
      const id = button.dataset.pauseMap;
      if (roomSession?.view?.host) {
        lobby.pauseMapSelected = id;
        renderPausePanel();
      } else if (id !== currentDistrict) {
        lobby.pauseMapOpen = false;
        onDistrict?.(id);
      }
    });
  }
  test('room-confirm').addEventListener('click', () => {
    if (roomSession?.view?.host && lobby.pauseMapSelected && lobby.pauseMapSelected !== currentDistrict) {
      const target = lobby.pauseMapSelected;
      lobby.pauseMapOpen = false;
      lobby.pauseMapSelected = null;
      onLanChangeMap?.(target);
    }
  });

  modeSlot.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn) {
      onModeChange?.(modeBtn.dataset.mode);
      return;
    }
    if (e.target.closest('[data-testid="web-lan-info"]')) {
      if (!webLanDialog.open) webLanDialog.showModal();
    }
  });
  test('web-lan-close').addEventListener('click', () => webLanDialog.close());

  named('topbar-lan-jump').addEventListener('click', () => {
    onModeChange?.('lan');
    onLanTabChange?.('host');
  });
  named('topbar-copy').addEventListener('click', () => copyInviteText(lobby.lanStatus.invite));
  test('lan-copy-invite').addEventListener('click', () => copyInviteText(lobby.lanStatus.invite));
  test('lan-tab-host').addEventListener('click', () => onLanTabChange?.('host'));
  test('lan-tab-join').addEventListener('click', () => onLanTabChange?.('join'));
  test('lan-open-invite').addEventListener('click', () => onLanOpenInvite?.());
  test('lan-help-toggle').addEventListener('click', () => { lobby.helpOpen = !lobby.helpOpen; renderLanPanel(); });
  test('lan-cfg-toggle').addEventListener('click', () => { lobby.cfgOpen = !lobby.cfgOpen; renderLanPanel(); });
  test('lan-cycle-nic').addEventListener('click', () => {
    if (!lobby.nics.length) return;
    const idx = lobby.nics.findIndex((n) => n.address === lobby.lanStatus.address);
    const next = lobby.nics[(idx + 1) % lobby.nics.length];
    if (next) onLanSwitchNic?.(next.address);
  });
  test('lan-nic-select').addEventListener('change', (e) => {
    if (e.target.value) onLanSwitchNic?.(e.target.value);
  });
  named('lan-pwd-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = test('room-password');
    const val = input.value;
    onLanSetPassword?.(val);
    input.value = '';
  });
  test('room-clear-password').addEventListener('click', () => {
    test('room-password').value = '';
    onLanSetPassword?.('');
  });
  test('lan-close-invite').addEventListener('click', () => onLanCloseInvite?.());
  test('room-disconnect').addEventListener('click', () => onLanDisconnectAll?.());
  test('lan-start').addEventListener('click', () => {
    clearFeedback();
    onLanStartMatch?.(currentDistrict);
  });
  test('lan-roster').addEventListener('click', (e) => {
    const kick = e.target.closest('[data-kick-id]');
    if (kick) onLanKick?.(kick.dataset.kickId);
  });

  function applyBotConfig({ botCount: nextCount, botDifficulty: nextDiff, scope }) {
    const currentCount = scope === 'lan' && lobby.room?.botCount !== undefined
      ? normalizeBotCount(lobby.room.botCount) : normalizeBotCount(settings.botCount);
    const currentDiff = scope === 'lan' && lobby.room?.botDifficulty !== undefined
      ? normalizeBotDifficulty(lobby.room.botDifficulty) : normalizeBotDifficulty(settings.botDifficulty);
    const botCount = nextCount !== undefined ? normalizeBotCount(nextCount) : currentCount;
    const botDifficulty = nextDiff !== undefined ? normalizeBotDifficulty(nextDiff) : currentDiff;
    const changed = botCount !== settings.botCount || botDifficulty !== settings.botDifficulty ||
      (scope === 'lan' && lobby.room && (botCount !== lobby.room.botCount || botDifficulty !== lobby.room.botDifficulty));
    if (!changed) return;
    settings.botCount = botCount;
    settings.botDifficulty = botDifficulty;
    saveSettings(settings);
    syncBotControls();
    if (scope === 'lan') renderLanPanel();
    onBotConfig?.({ botCount, botDifficulty, scope });
  }
  for (const scope of ['solo', 'lan']) {
    const bar = test(`${scope}-bot-config`);
    if (!bar) continue;
    bar.addEventListener('click', (e) => {
      const diffBtn = e.target.closest('[data-bot-diff]');
      if (diffBtn && !diffBtn.disabled) {
        applyBotConfig({ botDifficulty: diffBtn.dataset.botDiff, scope });
        return;
      }
      const stepBtn = e.target.closest('[data-bot-step]');
      if (stepBtn && !stepBtn.disabled) {
        const base = scope === 'lan' && lobby.room?.botCount !== undefined
          ? normalizeBotCount(lobby.room.botCount) : normalizeBotCount(settings.botCount);
        applyBotConfig({ botCount: base + Number(stepBtn.dataset.botStep), scope });
      }
    });
    const range = test(`${scope}-bot-range`);
    range?.addEventListener('input', () => {
      applyBotConfig({ botCount: Number(range.value), scope });
    });
  }

  // Desktop Join / Waiting delegation
  named('lan-join-body').addEventListener('submit', (e) => {
    if (!e.target.matches('[data-eq="dg-join-form"]')) return;
    e.preventDefault();
    const inv = named('lan-join-body').querySelector('[data-testid="dg-invite"]');
    const nick = named('lan-join-body').querySelector('[data-testid="dg-nick"]');
    const pwd = named('lan-join-body').querySelector('[data-testid="dg-password"]');
    if (inv) lobby.dgInvite = inv.value.trim();
    if (nick) { lobby.dgNick = nick.value.trim() || '余烬特工'; writeSavedDesktopNick(lobby.dgNick); }
    if (pwd) lobby.dgPassword = pwd.value;
    onDesktopGuestConnect?.({
      address: lobby.dgInvite,
      name: lobby.dgNick,
      appearance: lobby.dgDye,
      password: pwd ? lobby.dgPassword : undefined,
    });
    if (pwd) { pwd.value = ''; lobby.dgPassword = ''; }
  });
  named('lan-join-body').addEventListener('click', (e) => {
    const dyeBtn = e.target.closest('[data-dg-dye]');
    if (dyeBtn) {
      lobby.dgDye = Number(dyeBtn.dataset.dgDye);
      writeSavedDesktopDye(lobby.dgDye);
      if (lobby.desktopGuestState === 'waiting') onProfileUpdate?.({ appearance: lobby.dgDye });
      renderLanJoinBody();
      return;
    }
    if (e.target.closest('[data-testid="dg-leave"]')) { onDesktopGuestLeave?.(); return; }
    if (e.target.closest('[data-eq="wait-open-bp"]')) { openBackpackModal(); return; }
    if (e.target.closest('[data-eq="wait-open-set"]')) { openSettings(true); return; }
  });
  named('lan-join-body').addEventListener('input', (e) => {
    if (e.target.matches('[data-testid="dg-invite"]')) { lobby.dgInvite = e.target.value; lobby.joinError = ''; }
    else if (e.target.matches('[data-testid="dg-nick"]')) { lobby.dgNick = e.target.value; writeSavedDesktopNick(e.target.value); }
    else if (e.target.matches('[data-testid="dg-password"]')) { lobby.dgPassword = e.target.value; }
    else if (e.target.matches('[data-testid="dg-wait-nick"]')) {
      lobby.dgNick = e.target.value;
      writeSavedDesktopNick(e.target.value);
      clearTimeout(profileDebounce);
      const val = e.target.value.trim();
      if (val) profileDebounce = setTimeout(() => onProfileUpdate?.({ name: val }), 250);
    }
  });

  // Browser Guest stage delegation
  guestStage.addEventListener('submit', (e) => {
    if (!e.target.matches('[data-eq="guest-join-form"]')) return;
    e.preventDefault();
    const nickEl = guestStage.querySelector('[data-testid="lan-name"]');
    const pwdEl = guestStage.querySelector('[data-testid="lan-password"]');
    if (nickEl) lobby.guestNick = nickEl.value.trim();
    const pwd = pwdEl ? pwdEl.value : undefined;
    if (pwdEl) { pwdEl.value = ''; lobby.guestPassword = ''; }
    onGuestJoin?.({ name: lobby.guestNick, appearance: lobby.guestDye, password: pwd });
  });
  guestStage.addEventListener('click', (e) => {
    const dyeBtn = e.target.closest('[data-guest-dye]');
    if (dyeBtn) {
      lobby.guestDye = Number(dyeBtn.dataset.guestDye);
      if (lobby.room?.phase === 'menu') onProfileUpdate?.({ appearance: lobby.guestDye });
      renderGuestStage();
      return;
    }
    if (e.target.closest('[data-testid="lan-retry"]')) { onGuestRetry?.(); return; }
    if (e.target.closest('[data-testid="guest-fallback-solo"]')) { onGuestFallbackSolo?.(); return; }
    if (e.target.closest('[data-testid="lan-leave"]')) { onGuestLeave?.(); return; }
    if (e.target.closest('[data-eq="wait-open-bp"]')) { openBackpackModal(); return; }
    if (e.target.closest('[data-eq="wait-open-set"]')) { openSettings(true); return; }
  });
  guestStage.addEventListener('input', (e) => {
    if (e.target.matches('[data-testid="lan-name"]')) lobby.guestNick = e.target.value;
    else if (e.target.matches('[data-testid="lan-password"]')) lobby.guestPassword = e.target.value;
    else if (e.target.matches('[data-testid="guest-wait-nick"]')) {
      lobby.guestNick = e.target.value;
      clearTimeout(profileDebounce);
      const val = e.target.value.trim();
      if (val) profileDebounce = setTimeout(() => onProfileUpdate?.({ name: val }), 250);
    }
  });

  // Ready gate click (entire backdrop or button enters battle)
  test('ready-gate').addEventListener('click', (e) => {
    if (e.target.closest('[data-eq-action="lobby"]')) return;
    clearFeedback();
    onStart?.();
  });

  // Pause menu handlers
  test('pause-copy-invite').addEventListener('click', () => {
    if (lobby.lanStatus.hosting) copyInviteText(lobby.lanStatus.invite);
    else onLanOpenInvite?.();
  });
  test('pause-backpack').addEventListener('click', () => openBackpackModal());
  test('pause-settings').addEventListener('click', () => openSettings(true));
  test('pause-map-toggle').addEventListener('click', () => {
    lobby.pauseMapOpen = !lobby.pauseMapOpen;
    if (!lobby.pauseMapOpen) lobby.pauseMapSelected = null;
    renderPausePanel();
  });
  test('pause-room-toggle').addEventListener('click', () => {
    lobby.pauseCfgOpen = !lobby.pauseCfgOpen;
    renderPausePanel();
  });
  named('pause-room-body').addEventListener('submit', (e) => {
    if (!e.target.matches('[data-eq="pause-pwd-form"]')) return;
    e.preventDefault();
    const inp = named('pause-room-body').querySelector('[data-testid="pause-room-password"]');
    if (!inp) return;
    onLanSetPassword?.(inp.value);
    inp.value = '';
  });
  named('pause-room-body').addEventListener('click', (e) => {
    if (e.target.closest('[data-testid="pause-clear-password"]')) { onLanSetPassword?.(''); return; }
    if (e.target.closest('[data-testid="pause-close-invite"]')) { onLanCloseInvite?.(); return; }
    if (e.target.closest('[data-testid="pause-open-invite"]')) { onLanOpenInvite?.(); return; }
    if (e.target.closest('[data-testid="pause-disconnect"]')) { onLanDisconnectAll?.(); return; }
    const kick = e.target.closest('[data-kick-id]');
    if (kick) onLanKick?.(kick.dataset.kickId);
  });
  named('pause-room-body').addEventListener('change', (e) => {
    if (e.target.matches('[data-testid="pause-nic-select"]') && e.target.value) onLanSwitchNic?.(e.target.value);
  });
  test('pause-return-room').addEventListener('click', () => onLanReturnToLobby?.());
  test('pause-to-solo').addEventListener('click', () => onLanToSolo?.('pause'));

  // Results extra buttons
  test('results-return-room').addEventListener('click', () => onLanReturnToLobby?.());
  test('results-to-solo').addEventListener('click', () => onLanToSolo?.('results'));
  test('cancel-reconnect').addEventListener('click', () => onCancelReconnect?.());

  // Top bar & Settings Drawer & Confirm Dialog
  function openBackpackModal() {
    openSettings(false);
    backpack(true, primary);
  }
  test('open-backpack').addEventListener('click', openBackpackModal);
  test('loadout-change').addEventListener('click', openBackpackModal);
  test('open-settings').addEventListener('click', () => openSettings(settingsDrawer.dataset.open !== 'true'));
  test('close-settings').addEventListener('click', () => openSettings(false));
  settingsDrawer.addEventListener('click', (e) => {
    if (e.target === settingsDrawer) openSettings(false);
  });
  test('confirm-keep').addEventListener('click', () => { pendingConfirm = null; confirmDialog.close(); });
  test('confirm-ok').addEventListener('click', () => {
    const fn = pendingConfirm;
    pendingConfirm = null;
    confirmDialog.close();
    fn?.();
  });

  for (const menuBtn of shell.querySelectorAll('[data-eq-action="menu"]')) {
    menuBtn.addEventListener('click', () => onMenu?.());
  }

  document.addEventListener('mousemove', (event) => {
    if (!scopeActive) return;
    scopeSwayX = clamp(scopeSwayX + (event.movementX || 0) * 0.012, -1, 1);
    scopeSwayY = clamp(scopeSwayY + (event.movementY || 0) * 0.012, -1, 1);
  }, { passive: true });

  function setDistrict(id) {
    const info = districtInfo(id);
    currentDistrict = shell.dataset.district = info.id;
    lastState = null;
    radarTime = -Infinity;
    setText(find('.eq-radar-label span'), info.radar);
    radar.setAttribute('aria-label', info.radar.replace(/图$/, '') + '雷达');
    setText(find('.eq-radar-caption span'), `${info.code}·${info.number}`);
    chapter.innerHTML = `<span>${info.number}</span><i></i><span>${info.chapter}</span>`;
    setText(named('district-name'), info.name);
    setText(named('district-en'), info.en);
    setText(named('solo-desc'), legacyLan ? '与同一房间的玩家对战，淘汰得分，阵亡后自动重生。' : info.description);
    find('.eq-footer-id').innerHTML = `${info.name} <i></i> ${info.code} / ${info.number}`;
    setText(backpackDialog.querySelector('.eq-eyebrow'), `${info.code} / ${info.number} · FIELD LOADOUT`);
    for (const button of mapButtons) {
      const selected = button.dataset.map === currentDistrict;
      button.setAttribute('aria-pressed', String(selected));
      const cur = button.querySelector('.eq-mcard-cur');
      if (cur) cur.hidden = !selected;
    }
    renderLanPanel();
    renderGuestStage();
    if (current === 'pause') renderPausePanel();
    if (current === 'results') setText(named('results-map-label'), info.name);
  }

  const quality = test('quality');
  quality.value = settings.quality;
  quality.addEventListener('change', () => {
    if (roomSession?.video) {
      if (quality.value === 'fast') onQuality?.('fast');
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
  try { if (localStorage.getItem(crosshairStyleKey) === 'dot') crosshairStyle.value = 'dot'; } catch {}
  cross.dataset.shape = crosshairStyle.value;
  crosshairStyle.addEventListener('change', () => {
    cross.dataset.shape = crosshairStyle.value;
    try { localStorage.setItem(crosshairStyleKey, crosshairStyle.value); } catch {}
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
    setText(named('strip-move'), moveKeysLabel());
    setText(named('strip-swap'), swapKeysLabel());
    setText(named('ob-move-key'), moveKeysLabel());
    setText(named('ob-swap-key'), swapKeysLabel());
    for (const button of bindingButtons) {
      button.classList.toggle('is-editing', button.dataset.bindAction === editing);
    }
    cancelBinding.hidden = !editing;
    swapBinding.hidden = !conflict;
    bindingStatus.classList.toggle('is-warning', Boolean(conflict));
    if (conflict) {
      setText(bindingStatus, `${keyLabel(conflict.code)} 已用于「${BINDING_LABELS[conflict.other]}」。可交换键位，或另按一个键。`);
    } else if (editing) {
      setText(bindingStatus, `请按下「${BINDING_LABELS[editing]}」的新键，或按 Esc 取消。`);
    } else {
      setText(bindingStatus, '');
    }
    renderGuestStage();
  }
  function stopBinding() {
    editing = null;
    conflict = null;
    paintBindings();
  }
  function openBindingsDialog() {
    openSettings(false);
    stopBinding();
    if (!bindingDialog.open) bindingDialog.showModal();
  }
  test('edit-bindings').addEventListener('click', openBindingsDialog);
  named('drawer-bindings').addEventListener('click', openBindingsDialog);
  named('close-bindings').addEventListener('click', () => { stopBinding(); bindingDialog.close(); });
  bindingDialog.addEventListener('cancel', (event) => {
    if (!editing) return;
    event.preventDefault();
    stopBinding();
  });
  bindingDialog.addEventListener('close', stopBinding);
  for (const button of bindingButtons) {
    button.addEventListener('click', () => {
      editing = button.dataset.bindAction;
      conflict = null;
      paintBindings();
    });
  }
  cancelBinding.addEventListener('click', stopBinding);
  swapBinding.addEventListener('click', () => {
    if (!conflict) return;
    const { action, other, code } = conflict;
    settings.bindings[other] = settings.bindings[action];
    settings.bindings[action] = code;
    saveSettings(settings);
    stopBinding();
  });
  named('reset-bindings').addEventListener('click', () => {
    Object.assign(settings.bindings, DEFAULT_BINDINGS);
    saveSettings(settings);
    stopBinding();
  });
  window.addEventListener('keydown', (event) => {
    if (!editing || !bindingDialog.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === 'Escape') { stopBinding(); return; }
    if (!isBindingCode(event.code)) {
      conflict = null;
      paintBindings();
      bindingStatus.classList.add('is-warning');
      setText(bindingStatus, '此按键不可用于绑定。请选择字母、数字、方向键、空格、Tab、Shift 或 Ctrl。');
      return;
    }
    const other = Object.keys(BINDING_LABELS).find((action) => action !== editing && settings.bindings[action] === event.code);
    if (other) {
      conflict = { action: editing, other, code: event.code };
      paintBindings();
      return;
    }
    settings.bindings[editing] = event.code;
    saveSettings(settings);
    stopBinding();
  }, true);

  // Close settings drawer on Escape when open outside dialogs
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && settingsDrawer.dataset.open === 'true' && !bindingDialog.open && !backpackDialog.open && !confirmDialog.open) {
      event.preventDefault();
      openSettings(false);
    }
  });

  function clearKillBadgeMotion() {
    for (const anim of badgeAnims) anim.cancel();
    badgeAnims = [];
    killBadgeParticles.replaceChildren();
    killBadge.classList.remove('is-active', 'is-holding', 'is-double-ring');
  }
  killBadge.addEventListener('animationend', (event) => {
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
      if (roomSession?.view?.host) onLanStartMatch?.(currentDistrict);
      else onRestart?.();
    });
  }
  for (const button of shell.querySelectorAll('[data-eq-action="lobby"]')) {
    button.addEventListener('click', () => onLobby?.());
  }

  const requestCloseBackpack = () => {
    const fromLobby = !matchScreen(current);
    if (fromLobby) {
      if (backpackDialog.open) backpackDialog.close();
      onCloseBackpack?.({ fromLobby: true });
    } else {
      onCloseBackpack?.({ fromLobby: false });
    }
  };
  test('backpack-close').addEventListener('click', requestCloseBackpack);
  for (const { kind, button } of primaryCards) {
    button.addEventListener('click', () => {
      const fromLobby = !matchScreen(current);
      setPrimary(kind);
      onPrimary?.(kind, { fromLobby });
    });
  }

  function paintStyles() {
    for (const button of styleButtons) {
      button.setAttribute('aria-pressed', String(styles[button.dataset.styleCat] === button.dataset.styleId));
    }
    for (const button of presetButtons) {
      const preset = STYLE_PRESETS.find((item) => item.id === button.dataset.stylePreset);
      const active = Boolean(preset && Object.entries(preset.styles).every(([key, value]) => styles[key] === value));
      button.setAttribute('aria-pressed', String(active));
    }
    updateLoadoutChip();
    renderGuestStage();
    renderLanJoinBody();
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
  paintBackpackSelection();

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
      if (!event.repeat) {
        const fromLobby = !matchScreen(current);
        setPrimary(option.kind);
        onPrimary?.(option.kind, { fromLobby });
      }
    }
  }, true);

  function backpack(open, next = primary) {
    if (!open) {
      if (backpackDialog.open) backpackDialog.close();
    } else {
      primary = next === 'sniper' ? 'sniper' : 'rifle';
      paintBackpackSelection();
      paintStyles();
      const desc = find('#eq-backpack-description');
      setText(desc, matchScreen(current) && isMultiplayerLive()
        ? '选择本局主武器与外观方案。联机对局仍在进行，近战固定为蝴蝶刀。'
        : '选择主武器与外观方案，大厅与局内随时同步生效。近战槽位固定为蝴蝶刀。');
      if (!backpackDialog.open) {
        backpackDialog.showModal();
        primaryCards.find(({ kind }) => kind === primary)?.button.focus({ preventScroll: true });
      }
    }
    if (lastState && matchScreen(current)) update(lastState);
  }

  function rankedRows(rows = []) {
    return [...rows].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0) || (a.deaths ?? 0) - (b.deaths ?? 0));
  }

  function paintBoard(rows) {
    const ranked = rankedRows(rows);
    const hasLanCols = Boolean(roomSession || legacyLan);
    const signature = JSON.stringify([hasLanCols, ranked.map((row) => [row.name, row.kills, row.deaths, row.isPlayer, row.role, row.connected])]);
    if (signature === boardKey) return;
    boardKey = signature;
    tbody.replaceChildren(...ranked.map((row, i) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('eq-player-row', Boolean(row.isPlayer));
      const name = row.connected === false ? `${row.name}（掉线）` : row.name;
      for (const value of [String(i + 1).padStart(2, '0'), name, ...(hasLanCols ? [row.role] : []), row.kills ?? 0, row.deaths ?? 0]) {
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

  function restoreQualityOptions() {
    quality.querySelector('[value="stream"]')?.remove();
    for (const option of quality.options) option.hidden = false;
    quality.querySelector('[value="fast"]').textContent = '流畅';
    setText(named('quality-label'), '画面质量');
    quality.value = settings.quality;
  }

  function localRendering() {
    quality.querySelector('[value="stream"]')?.remove();
    for (const option of quality.options) option.hidden = false;
    quality.querySelector('[value="fast"]').textContent = '流畅';
    setText(named('quality-label'), '画面质量');
    // This session's video fallback must not overwrite the solo preset.
    quality.value = 'fast';
  }

  function setRoom(session) {
    roomSession = session;
    if (session?.video) {
      if (!quality.querySelector('[value="stream"]')) {
        quality.prepend(new Option('房主代渲染（省显卡）', 'stream'));
      }
      quality.value = 'stream';
      for (const option of quality.options) option.hidden = !['stream', 'fast'].includes(option.value);
      quality.querySelector('[value="fast"]').textContent = '本机渲染（低延迟）';
      setText(named('quality-label'), '画面渲染方式');
    } else if (session?.localVideoFallback) {
      localRendering();
    } else {
      restoreQualityOptions();
    }
    const isLan = Boolean(session || legacyLan);
    if (session) shell.dataset.room = session.view?.host ? 'host' : 'friend';
    else delete shell.dataset.room;
    shell.inert = false; // NEVER lock .eq-ui inert!
    clearFeedback();
    setText(find('.eq-clock .eq-eyebrow'), isLan ? '联机死斗' : '个人死斗');
    setText(named('hud-esc-label'), isMultiplayerLive() ? '对局菜单' : '暂停');
    if (board.classList.contains('eq-board-lan') !== isLan) {
      board.classList.toggle('eq-board-lan', isLan);
      const row = board.querySelector('thead tr');
      if (isLan) row.children[1].insertAdjacentHTML('afterend', '<th scope="col">角色</th>');
      else if (row.children.length > 4) row.children[2].remove();
    }
    renderLobbyAll();
  }

  function screen(kind, details = {}) {
    if (roomSession && details.loading) clearFeedback();
    menu.inert = Boolean(details.loading);
    if (kind === 'loading') {
      setText(named('loading-title'), details.title ?? details.message ?? `正在准备${districtInfo(currentDistrict).name}…`);
      setText(named('loading-sub'), details.sub ?? '正在同步地图与预热着色器');
    }
    if (kind === 'ready_gate') {
      setText(named('ready-source'), details.source ?? '已同步对局');
      setText(named('ready-sub'), details.message ?? '点击按钮或画面任意位置即可锁定鼠标开战');
      test('ready-leave').hidden = !Boolean(roomSession && !roomSession.view?.host);
    }
    if (kind === 'error') {
      setText(named('error-title'), details.title ?? '无法进入对局');
      setText(named('error-message'), details.message ?? details.error?.message ?? details.error ?? '游戏未能启动。请尝试刷新页面。');
      const errLobby = find('[data-eq-panel="error"] [data-eq-action="lobby"]');
      if (errLobby) errLobby.hidden = !(roomSession || legacyLan);
    }
    const message = kind === 'error' ? '' : (details.message ?? '');
    setText(menuMessage, message);
    menuMessage.hidden = !message || kind === 'loading' || kind === 'ready_gate';

    const prev = current;
    current = kind;
    shell.dataset.screen = kind;

    if (kind === 'results') renderResultsPanel(details);
    if (kind === 'pause') renderPausePanel();
    if (prev !== kind) {
      if (bindingDialog.open) bindingDialog.close();
      openSettings(false);
      const play = matchScreen(kind);
      const leavingBackpack = prev === 'backpack' && kind === 'playing';
      if (!play || leavingBackpack) backpack(false);
      menu.hidden = play;
      hud.hidden = !play;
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
    renderLobbyAll();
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
    setText(weaponSlot, knife ? '近战武器' : primaryOptions[sniper ? 1 : 0].name);
    setText(weaponSlotEn, knife ? '03 / MELEE' : sniper ? 'PRIMARY / SR' : 'PRIMARY / AR');
    weaponAmmo.hidden = knife;
    knifeName.hidden = !knife;
    if (!knife) {
      setText(ammo, state.ammo ?? 0);
      setText(reserve, state.reserve ?? 0);
    }
    loadout.classList.toggle('is-low', !knife && (state.ammo ?? 0) <= (sniper ? 1 : 5));
    const knifeHint = `左键轻挥 · 右键重刺 · ${keyLabel(settings.bindings.inspect)} 转刀`;
    setText(weaponState, state.dead ? '等待重生' : state.equipping ? '切换中…' : knife ? knifeHint : state.reloading ? '换弹中…'
      : state.ammo === 0 && state.reserve === 0 ? '弹药耗尽' : state.ammo === 0 ? `按 ${keyLabel(settings.bindings.reload)} 换弹`
        : sniper && sniperCharge < 1 ? (state.rezoom ? '拉栓中 · 右键取消回镜' : '拉栓中…')
          : sniper ? (scoped ? '右键关镜' : '右键开镜') : '弹匣 / 备弹');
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
    void node.offsetWidth;
    node.classList.add('is-active');
  }

  function impact(head = false) {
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

  function hurt(direction) {
    damage.classList.toggle('is-directed', Number.isFinite(direction));
    if (Number.isFinite(direction)) damage.style.setProperty('--eq-direction', `${direction}rad`);
    flash(damage);
  }

  function killfeed({ killer, victim, head = false, local = false }) {
    const row = document.createElement('div');
    row.className = 'eq-feed-row';
    row.classList.toggle('is-local', local);
    const source = document.createElement('span');
    const target = document.createElement('span');
    const glyph = document.createElement('span');
    setText(source, killer);
    setText(target, victim);
    glyph.className = head ? 'eq-feed-icon is-head' : 'eq-feed-icon';
    glyph.innerHTML = head ? reticle : arrow;
    if (head) glyph.setAttribute('aria-label', '爆头');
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
    const normWeapon = weapon === 'knife' || weapon === 'sniper' ? weapon : 'rifle';
    const nextStreak = Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : killStreak + 1;
    killStreak = nextStreak;
    const tier = Math.min(5, Math.max(1, nextStreak));
    const killType = isHead ? 'headshot' : (normWeapon === 'knife' ? 'knife' : normWeapon === 'sniper' ? 'sniper' : 'normal');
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
      ? (normWeapon === 'sniper' ? '爆头 · 狙杀' : normWeapon === 'knife' ? '爆头 · 刀杀' : '爆头')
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
    void killBadge.offsetWidth;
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

  async function warmHud(radarState, frames = 3) {
    if (!hud.hidden) return;
    hud.classList.add('is-warming');
    hud.hidden = false;
    try {
      if (radarState) paintRadar(radarState);
      for (let i = 0; i < frames; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
    } finally {
      if (radarState) radarContext?.clearRect(0, 0, radar.width, radar.height);
      hud.hidden = !matchScreen(current);
      hud.classList.remove('is-warming');
    }
  }

  paintBindings();
  setDistrict(currentDistrict);
  screen('start');

  return {
    get quality() { return quality.value; },
    get primary() { return primary; },
    get guestMode() { return isGuestMode; },
    setGuestMode(next) {
      isGuestMode = Boolean(next);
      shell.dataset.guestMode = isGuestMode ? '1' : '0';
      renderLobbyAll();
    },
    screen,
    setRoom,
    setCapabilities,
    setLobbyState,
    setPrimary,
    localRendering,
    setDistrict,
    update,
    warmHud,
    setCrosshair,
    backpack,
    openSettings,
    openConfirm,
    toast,
    showUndoBanner,
    clearUndoBanner,
    startOnboarding,
    completeOnboardingStep,
    clearOnboarding,
    impact,
    hurt,
    killfeed,
    notice,
    showKillBadge,
    resetKillBadge,
    syncStylesFromStorage,
    settings,
    styles,
    setAutoQuality,
  };
}
