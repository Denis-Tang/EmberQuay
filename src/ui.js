import { districtSvg } from './district-cards.js';
import { BINDING_LABELS, DEFAULT_BINDINGS, bindingLabel, isBindingCode, keyLabel, loadSettings, resolveBindingEdit, saveSettings } from './controls.js';
import { createScopeOverlay } from './scope-designs.js';
import { shouldTriggerScopeFire } from './sniper-scope.js';
import { DISTRICT_IDS, localizedDistrict } from './districts.js';
import { LAN_WEAPONS } from './lan-movement.js';
import {
  DEFAULT_STYLES, STYLE_CATALOG, STYLE_PRESETS,
  loadStyles, localizedStyleMeta, localizedStylePresetName, saveStyles,
} from './viewmodel-styles.js';
import {
  KILL_BADGE_SKIN_IDS, SIDEARM_ICON_PATH,
  buildKillBadgeMarkup,
  createKillBadgeEngine,
  normalizeSkin,
  normalizeWeapon,
} from './kill-badge.js';
import { RECONNECT_BACKOFF_MS, RECONNECT_WINDOW_MS } from './room-state.js';
import {
  BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS,
  DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, botDifficultyDesc, botDifficultyLabel,
  normalizeBotCount, normalizeBotDifficulty,
} from './bot-gunner.js';
import {
  defaultNickForLocale, displayActorName, displayRole, getLocale,
  isEnglish, onLocaleChange, setLocale, t, translateServerMessage,
} from './i18n.js';
import { createLobbyUpdates, lobbyUpdatesButton } from './lobby-updates.js';
import {
  HUD_CONTROL_IDS,
  HUD_LAYOUT_PRESETS,
  decodeHudLayoutCode,
  encodeHudLayoutCode,
  loadHudLayout,
  sanitizeHudLayout,
  saveHudLayout,
} from './hud-customizer.js';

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

const esc = (value) => String(value ?? '').replace(/[&<>\x22\x27]/g, (c) => `&#${c.charCodeAt(0)};`);

const marker = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <path d="M20 2.5 37.5 20 20 37.5 2.5 20 20 2.5Z" stroke="currentColor" stroke-width="1.3"/>
  <path d="M10 22h20M14 26h12M18 30h4m-5-8v-8l3-3 3 3v8" stroke="currentColor" stroke-width="1.6"/>
  <path d="M7 20h4m18 0h4m-13-13v3" stroke="currentColor" stroke-width="1.3"/>
</svg>`;
const arrow = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const reticle = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2v5m0 10v5M2 12h5m10 0h5" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="6.5" stroke="currentColor"/></svg>`;
const sidearmGlyph = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${SIDEARM_ICON_PATH}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const iconPack = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6 7V5a4 4 0 0 1 8 0v2m-9 0h10l1 10H4L5 7Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const iconGear = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2m-12.3-5.3 1.4 1.4m7.8 7.8 1.4 1.4m0-10.6-1.4 1.4m-7.8 7.8-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

function districtOption(id, attr = 'data-map', testPrefix = '') {
  const info = localizedDistrict(id);
  const tid = testPrefix ? ` data-testid="${testPrefix}${id}"` : '';
  return `<button type="button" ${attr}="${id}"${tid} aria-label="${esc(info.name)}" aria-pressed="false">
    <div class="eq-mcard-art">
      ${districtSvg(id)}
      <span class="eq-mcard-num" aria-hidden="true">${info.number}</span>
      <span class="eq-mcard-cur" aria-hidden="true" hidden>${esc(t('solo.mapCurrent'))}</span>
    </div>
    <div class="eq-mcard-foot">
      <strong class="eq-mcard-name">${esc(info.name)}</strong>
      <span class="eq-mcard-code" aria-hidden="true">${info.code}</span>
    </div>
  </button>`;
}

const styleCategoryKeys = ['hand', 'knife', 'rifle', 'sniper'];
function styleOptions(key) {
  const label = t(`style.cat.${key}`);
  return `<div class="eq-style-options" data-style-options="${key}" role="group" aria-label="${esc(t('bp.catAria', { label }))}">
    ${STYLE_CATALOG[key].map((item) => {
      const meta = localizedStyleMeta(key, item.id);
      return `<button class="eq-style-option" type="button" data-style-cat="${key}" data-style-id="${item.id}" title="${esc(`${meta.name} · ${meta.desc}`)}" aria-pressed="false"><span class="eq-style-index">${item.index}</span><span class="eq-style-name">${esc(meta.name)}</span></button>`;
    }).join('')}
  </div>`;
}
const primaryShapes = {
  rifle: { kind: 'rifle', key: 1, shape: 'M14 39h48l9-9h48l5-7h31l4 7h14l5 7h31v7h-32l-5 7h-37l2 22h-15l-10-22h-10l-7 18H84l3-18H60L24 62H14Z', detail: 'M24 50h34l13-11h37m19 1h34m-38 6h33m-39 12 6 9m61-26h21' },
  sniper: { kind: 'sniper', key: 2, shape: 'M10 45h48l12-7h55l9 5h76v-3h15v11h-94l-9 7h-16l-2 15H91l-5-15H73l-6 13H56l5-13H49L19 70h-9Zm64-23h8l7 4h20l6-6h17v14h-17l-7-4H89l-7 5h-8Z', detail: 'M19 59l29-9h36m3-4h34m-7 7h10l7-5h72m-105 16v5' },
};
function primaryOption(kind) {
  const base = kind === 'sniper' ? primaryShapes.sniper : primaryShapes.rifle;
  return {
    ...base,
    name: t(`weapon.${base.kind}.name`),
    role: t(`weapon.${base.kind}.role`),
    description: t(`weapon.${base.kind}.desc`),
  };
}
const primaryArt = ({ shape, detail }, cls = 'eq-primary-art') => `<svg class="${cls}" viewBox="0 0 236 92" fill="none" aria-hidden="true">
  <path class="eq-art-guide" d="M5 11h17M5 11v12m226-12h-17m17 0v12M5 81h17M5 81V69m226 12h-17m17 0V69M5 46h226"/>
  <path class="eq-art-shape" d="${shape}"/><path class="eq-art-detail" d="${detail}"/>
</svg>`;

function langToggleMarkup(small = false, withTestIds = false) {
  const en = isEnglish();
  return `<div class="eq-lang-toggle eq-glass${small ? ' eq-lang-toggle-sm' : ''}" role="group"${withTestIds ? ' data-testid="lang-toggle"' : ''} aria-label="${esc(t('lang.switchAria'))}">
    <button type="button" data-lang-pick="zh"${withTestIds ? ' data-testid="lang-zh"' : ''} aria-pressed="${!en}">中文</button>
    <button type="button" data-lang-pick="en"${withTestIds ? ' data-testid="lang-en"' : ''} aria-pressed="${en}">EN</button>
  </div>`;
}

const matchScreen = (kind) => kind === 'playing' || kind === 'backpack';
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const clock = (seconds = 0) => {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
const dyeHex = (index) => GUEST_DYES[Number(index)]?.hex ?? GUEST_DYES[0].hex;
const dyeName = (index) => {
  const idx = GUEST_DYES[Number(index)]?.index ?? 0;
  return t(`dye.${idx}`);
};

function readSavedDesktopNick() {
  try {
    const saved = localStorage.getItem(DESKTOP_NICK_KEY);
    return saved || defaultNickForLocale();
  } catch { return defaultNickForLocale(); }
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
  if (found) return localizedStylePresetName(found);
  const weaponMeta = localizedStyleMeta(primary, styles[primary]);
  const handMeta = localizedStyleMeta('hand', styles.hand);
  return weaponMeta && handMeta ? `${weaponMeta.tag} · ${handMeta.tag}` : t('solo.customSkin');
}

function isAndroidApp() {
  try {
    return Boolean(globalThis.window?.emberAndroid?.isAndroid?.());
  } catch {
    return false;
  }
}

function armoryTargetAttrs() {
  return isAndroidApp() ? '' : ' target="_blank" rel="opener"';
}

export function createUI(root, {
  district = 'arcade',
  lan = false,
  guestMode = false,
  capabilities = { mode: 'web-only', hasDesktop: false },
  desktopUpdate,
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
  onResult,
  onReady,
  onSensitivity,
  onSettingsChange,
  onGyroCalibrate,
  onHudLayoutChange,
  onApplyPerfAdvice,
  onBatterySaver,
  onPrimary,
  onCloseBackpack,
  onStyles,
  onScopeFire,
} = {}) {
  let currentDistrict = localizedDistrict(district).id;
  let caps = { ...capabilities };
  let primary = initialPrimary === 'sniper' ? 'sniper' : 'rifle';
  let isGuestMode = Boolean(guestMode);
  let roomSession = null;

  const settings = loadSettings();
  if (typeof settings.dynamicResolution !== 'boolean') settings.dynamicResolution = true;
  if (typeof settings.fireDragAim !== 'boolean') settings.fireDragAim = true;
  if (typeof settings.floatingStick !== 'boolean') settings.floatingStick = true;
  if (typeof settings.haptics !== 'boolean') settings.haptics = true;
  if (typeof settings.gyroBreathFocus !== 'boolean') settings.gyroBreathFocus = true;
  if (typeof settings.kineticGestures !== 'boolean') settings.kineticGestures = false;
  if (typeof settings.gyroPeekLean !== 'boolean') settings.gyroPeekLean = true;
  if (typeof settings.tacticalSlide !== 'boolean') settings.tacticalSlide = true;
  if (typeof settings.sniperReleaseFire !== 'boolean') settings.sniperReleaseFire = true;
  if (typeof settings.acousticCompass !== 'boolean') settings.acousticCompass = true;
  if (!['studio', 'speaker', 'earbuds'].includes(settings.audioProfile)) settings.audioProfile = 'studio';
  if (!Object.hasOwn(HUD_LAYOUT_PRESETS, settings.hudPreset)) settings.hudPreset = '2-finger';
  let activeHudLayout = loadHudLayout();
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

  const legacyLan = Boolean(lan);
  const districtPicker = (labelKey) => {
    const label = t(labelKey);
    return `<div class="eq-district" data-eq="district" data-label-key="${labelKey}" role="group" aria-label="${esc(label)}">
    <strong>${esc(label)}</strong>
    <div class="eq-district-options">
      ${DISTRICT_IDS.map((id) => districtOption(id, 'data-map')).join('')}
    </div>
  </div>`;
  };
  const lanDistrictPicker = `<div class="eq-district eq-district-compact" data-eq="lan-district" data-label-key="solo.pickMap" role="group" aria-label="${esc(t('solo.pickMap'))}">
    <strong>${esc(t('solo.pickMap'))}</strong>
    <div class="eq-district-options">
      ${DISTRICT_IDS.map((id) => districtOption(id, 'data-lan-map', 'lan-map-')).join('')}
    </div>
  </div>`;
  const botConfigBar = (prefix, compact = false) => `<div class="eq-bot-bar${compact ? ' eq-bot-bar-compact' : ' eq-glass'}" data-testid="${prefix}-bot-config">
    <div class="eq-bot-group">
      <span class="eq-bot-label" data-eq="${prefix}-bot-diff-label">${esc(t('bot.difficulty'))}</span>
      <div class="eq-bot-diff" role="group" aria-label="${esc(t('bot.difficulty'))}">
        ${BOT_DIFFICULTY_IDS.map((id) => `<button type="button" class="eq-bot-pill" data-bot-scope="${prefix}" data-bot-diff="${id}" data-testid="${prefix}-bot-diff-${id}" title="${esc(botDifficultyDesc(id))}" aria-pressed="false">${esc(botDifficultyLabel(id))}</button>`).join('')}
      </div>
    </div>
    <div class="eq-bot-group eq-bot-count-group">
      <span class="eq-bot-label" data-eq="${prefix}-bot-count-label">${esc(t('bot.count'))}</span>
      <div class="eq-bot-stepper">
        <button type="button" class="eq-bot-step" data-bot-scope="${prefix}" data-bot-step="-1" data-testid="${prefix}-bot-dec" aria-label="${esc(t('bot.decAria'))}">−</button>
        <input type="range" class="eq-bot-range" min="${BOT_COUNT_MIN}" max="${BOT_COUNT_MAX}" step="1" data-bot-scope="${prefix}" data-testid="${prefix}-bot-range" aria-label="${esc(t('bot.count'))}">
        <button type="button" class="eq-bot-step" data-bot-scope="${prefix}" data-bot-step="1" data-testid="${prefix}-bot-inc" aria-label="${esc(t('bot.incAria'))}">+</button>
        <output class="eq-bot-val" data-testid="${prefix}-bot-count">${esc(t('bot.countVal', { count: DEFAULT_BOT_COUNT }))}</output>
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
        <div class="eq-radar-caption"><i></i> <b data-eq="radar-prox" style="font-weight:inherit">${esc(t('hud.radarProximity'))}</b> <span></span></div>
      </div>
      <div class="eq-clock eq-glass">
        <span class="eq-eyebrow">${esc(legacyLan ? t('hud.modeLan') : t('hud.modeSolo'))}</span>
        <strong data-testid="timer">00:00</strong>
        <div><span data-eq="kills">0</span> <span data-eq="hud-kills-lbl">${esc(t('hud.kills'))}</span> <i></i> <span data-eq="deaths">0</span> <span data-eq="hud-deaths-lbl">${esc(t('hud.deaths'))}</span></div>
      </div>
      <div class="eq-ob-banner eq-glass" data-testid="ob-banner" hidden>
        ${esc(t('hud.obBanner'))}
      </div>
      <div class="eq-feed" aria-label="${esc(t('hud.feedAria'))}"></div>
      <div class="eq-acoustic-compass" data-eq="acoustic-compass" aria-label="${esc(t('hud.acousticCompassAria'))}" aria-hidden="true" hidden>
        <svg class="eq-compass-svg" viewBox="-100 -100 200 200" aria-hidden="true">
          <circle class="eq-compass-ring" cx="0" cy="0" r="82"/>
          <g class="eq-compass-arcs" data-eq="compass-arcs">
            <path class="eq-compass-arc" data-arc-idx="0" hidden/>
            <path class="eq-compass-arc" data-arc-idx="1" hidden/>
            <path class="eq-compass-arc" data-arc-idx="2" hidden/>
            <path class="eq-compass-arc" data-arc-idx="3" hidden/>
            <path class="eq-compass-arc" data-arc-idx="4" hidden/>
            <path class="eq-compass-arc" data-arc-idx="5" hidden/>
          </g>
        </svg>
      </div>
      <div class="eq-cross" aria-hidden="true" hidden><span class="eq-cross-focus" aria-hidden="true"></span><i></i><i></i><i></i><i></i><b></b></div>
      <div class="eq-hit" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="eq-tactical-pings" data-eq="tactical-pings" aria-hidden="true" hidden>
        <div class="eq-tactical-ping" data-ping-idx="0" hidden><i class="eq-ping-diamond"></i><span class="eq-ping-dist"></span></div>
        <div class="eq-tactical-ping" data-ping-idx="1" hidden><i class="eq-ping-diamond"></i><span class="eq-ping-dist"></span></div>
        <div class="eq-tactical-ping" data-ping-idx="2" hidden><i class="eq-ping-diamond"></i><span class="eq-ping-dist"></span></div>
      </div>
      <div class="eq-kb-stage" aria-live="polite">
        ${buildKillBadgeMarkup({ testId: 'kill-badge', hidden: true })}
      </div>
      <div class="eq-notice" role="status" hidden></div>
      <div class="eq-respawn eq-glass" hidden>
        <span class="eq-eyebrow" data-eq="respawn-eyebrow">${esc(t('hud.respawning'))}</span>
        <strong>0.0</strong>
        <span data-eq="respawn-unit">${esc(t('hud.respawnUnit'))}</span>
        <p class="eq-respawn-tip" data-eq="respawn-tip"></p>
      </div>
      <div class="eq-ob-checklist eq-glass" data-testid="ob-checklist" hidden>
        <div class="eq-ob-item" data-ob-step="move"><i></i><span><kbd data-eq="ob-move-key">WASD</kbd> <span data-eq="ob-move-lbl">${esc(t('hud.obMove'))}</span></span></div>
        <div class="eq-ob-item" data-ob-step="combat"><i></i><span data-eq="ob-combat-lbl"></span></div>
        <div class="eq-ob-item" data-ob-step="swap"><i></i><span><kbd data-eq="ob-swap-key">${esc(swapKeysLabel())}</kbd> <span data-eq="ob-swap-lbl">${esc(t('hud.obSwap'))}</span></span></div>
      </div>
      <div class="eq-status eq-glass">
        <div class="eq-hud-label"><span data-eq="hud-vitals-lbl">${esc(t('hud.vitals'))}</span><span class="eq-label-en">${esc(t('hud.vitalsEn'))}</span></div>
        <div class="eq-vitals"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12h4l3-6 4 12 3-6h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><strong data-testid="hp">100</strong><span data-eq="hud-hp-lbl">${esc(t('hud.hp'))}</span></div>
        <div class="eq-healthbar" aria-hidden="true"><i></i></div>
        <div class="eq-posture" data-eq="posture">${esc(t('hud.postureStanding'))}</div>
      </div>
      <div class="eq-loadout eq-glass">
        <div class="eq-hud-label"><span data-eq="weapon-slot">${esc(t('hud.primarySlot'))}</span><span class="eq-label-en" data-eq="weapon-slot-en">01 / PRIMARY</span></div>
        <div class="eq-vitals" data-eq="weapon-ammo"><strong data-testid="ammo">0</strong><i>/</i><span data-testid="reserve">0</span></div>
        <strong class="eq-weapon-name" data-eq="knife-name" hidden>${esc(t('weapon.knife.name'))}</strong>
        <div class="eq-weapon-state" data-eq="weapon-state">${esc(t('hud.magReserve'))}</div>
      </div>
      <div class="eq-shortcuts"><kbd data-bindings="scores"></kbd> <span data-eq="hud-sc-scores">${esc(t('hud.shortcutScores'))}</span> <i></i> <kbd data-bindings="backpack"></kbd> <span data-eq="hud-sc-bp">${esc(t('hud.shortcutLoadout'))}</span> <i></i> <kbd>Esc</kbd> <span data-eq="hud-esc-label">${esc(legacyLan ? t('hud.matchMenu') : t('hud.pause'))}</span></div>
      <div class="eq-fps" data-eq="fps-pill" data-tone="ok" aria-label="${esc(t('hud.telemetryAria'))}"><span data-eq="fps">0</span><span class="eq-fps-unit" data-eq="fps-unit"> FPS</span><span class="eq-fps-meta" data-eq="fps-meta" hidden></span></div>
      <div class="eq-board eq-glass${legacyLan ? ' eq-board-lan' : ''}" aria-label="${esc(t('hud.boardAria'))}" hidden>
        <div class="eq-board-top"><div><span class="eq-eyebrow">MATCH REPORT</span><h2 data-eq="board-title">${esc(t('hud.boardTitle'))}</h2></div><span><kbd data-bindings="scores"></kbd> <span data-eq="board-hold">${esc(t('hud.boardHold'))}</span></span></div>
        <table><thead><tr><th scope="col" data-eq="th-rank">${esc(t('hud.colRank'))}</th><th scope="col" data-eq="th-player">${esc(t('hud.colPlayer'))}</th>${legacyLan ? `<th scope="col" data-eq="th-role">${esc(t('hud.colRole'))}</th>` : ''}<th scope="col" data-eq="th-kills">${esc(t('hud.colKills'))}</th><th scope="col" data-eq="th-deaths">${esc(t('hud.colDeaths'))}</th></tr></thead><tbody></tbody></table>
      </div>
    </div>

    <div class="eq-menu">
      <div class="eq-scrim" aria-hidden="true"></div>
      <div class="eq-menu-frame" aria-hidden="true"></div>
      <div class="eq-menu-scroll">
        <header class="eq-masthead" data-eq="masthead">
          <div class="eq-brand">${marker}<div><strong>EMBER QUAY</strong><span data-eq="brand-sub">${esc(t('app.brandSub'))}</span></div></div>
          <div class="eq-mode-slot" data-eq="mode-slot"></div>
          <div class="eq-top-actions">
            <div class="eq-topbar-lan-pill eq-glass" data-testid="topbar-lan-pill" hidden>
              <button type="button" class="eq-topbar-lan-jump" data-eq="topbar-lan-jump"><i class="eq-dot-live"></i><span data-eq="topbar-lan-text"></span></button>
              <button type="button" class="eq-mini-btn" data-eq="topbar-copy">${esc(t('topbar.copy'))}</button>
            </div>
            ${langToggleMarkup(false, true)}
            ${lobbyUpdatesButton()}
            <button type="button" class="eq-top-btn" data-testid="open-backpack">${iconPack}<span data-eq="top-bp-lbl">${esc(t('topbar.loadout'))}</span></button>
            <button type="button" class="eq-top-btn" data-testid="open-settings">${iconGear}<span data-eq="top-set-lbl">${esc(t('topbar.settings'))}</span></button>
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
                <strong data-eq="rules-mode">${esc(t('solo.rulesMode'))}</strong><i>·</i><span data-eq="rules-win">${esc(t('solo.rulesWin'))}</span><i>·</i><span data-eq="rules-ai"></span><i>·</i><span data-eq="rules-respawn">${esc(t('solo.rulesRespawn'))}</span>
              </div>
              ${legacyLan ? '' : districtPicker('solo.pickDistrict')}
              ${legacyLan ? '' : botConfigBar('solo', false)}
              <div class="eq-loadout-chip eq-glass" data-testid="loadout-chip">
                <div class="eq-loadout-chip-art" data-eq="chip-art"></div>
                <div class="eq-loadout-chip-info">
                  <div class="eq-loadout-chip-title" data-eq="chip-weapon"></div>
                  <div class="eq-loadout-chip-sub" data-eq="chip-skin"></div>
                </div>
                <button type="button" class="eq-config-button eq-chip-btn" data-testid="loadout-change">${esc(t('solo.change'))}</button>
              </div>
              <div class="eq-start-actions">
                <button class="eq-button eq-primary" type="button" data-testid="start"><span>${reticle} <span data-eq="start-label">${esc(legacyLan ? t('solo.enter') : t('solo.start'))}</span></span>${arrow}</button>
                <span class="eq-start-hint" data-eq="start-hint">${legacyLan ? '' : esc(t('solo.startHint'))}</span>
              </div>
              ${legacyLan ? `<button class="eq-quiet" type="button" data-eq-action="lobby" data-eq="legacy-leave-btn">${esc(t('solo.leaveLegacy'))}</button>` : ''}
            </div>

            <!-- UNIFIED DESKTOP LAN CARD (inside .eq-ui, zero .eq-lan reparenting) -->
            <div class="eq-lan-card eq-glass" data-eq="lan-stage" data-testid="lan-panel" hidden>
              <div class="eq-lan-card-head">
                <div class="eq-subseg" role="tablist" data-eq="lan-subseg" aria-label="${esc(t('lan.modeAria'))}">
                  <button type="button" role="tab" data-lan-tab="host" data-testid="lan-tab-host" aria-selected="true">${esc(t('lan.tabHost'))}</button>
                  <button type="button" role="tab" data-lan-tab="join" data-testid="lan-tab-join" aria-selected="false">${esc(t('lan.tabJoin'))}</button>
                </div>
                <span class="eq-live-pill" data-testid="lan-status-pill" hidden><i class="eq-dot-live"></i><span data-eq="lan-status-text"></span></span>
              </div>
              <div class="eq-lan-card-body" data-eq="lan-host-off">
                <div class="eq-lan-off-preview">
                  <div class="eq-lan-off-thumb" data-eq="lan-off-thumb"></div>
                  <div class="eq-lan-off-copy">
                    <div class="eq-eyebrow" data-eq="lan-off-map"></div>
                    <p class="eq-lan-off-lead" data-eq="lan-off-lead">${esc(t('lan.offLead'))}</p>
                    <p class="eq-lan-off-sub" data-eq="lan-off-sub">${esc(t('lan.offSub'))}</p>
                  </div>
                </div>
                <div class="eq-lan-off-actions">
                  <button type="button" class="eq-button eq-primary" data-testid="lan-open-invite"><span data-eq="lan-open-invite-lbl">${esc(t('lan.openInvite'))}</span>${arrow}</button>
                  <span class="eq-start-hint" data-eq="lan-off-hint"></span>
                </div>
                <p class="eq-inline-error" data-eq="lan-off-error" role="alert" hidden></p>
              </div>
              <div class="eq-lan-card-body" data-eq="lan-host-open" hidden>
                <div class="eq-invite-bar">
                  <input type="text" readonly class="eq-invite-url" data-testid="lan-invite" aria-label="${esc(t('lan.inviteAria'))}" value="">
                  <button type="button" class="eq-pill-accent" data-testid="lan-copy-invite">${esc(t('lan.copyLink'))}</button>
                  <button type="button" class="eq-config-button" data-testid="lan-help-toggle">${esc(t('lan.helpToggle', { arrow: '▾' }))}</button>
                </div>
                <div class="eq-help-box" data-eq="lan-help-box" hidden>
                  <strong data-eq="lan-help-title">${esc(t('lan.helpTitle'))}</strong>
                  <ol>
                    <li><span data-eq="lan-help-s1">${esc(t('lan.helpStep1Lead'))}</span><button type="button" class="eq-pill-accent eq-pill-sm" data-testid="lan-cycle-nic">${esc(t('lan.helpCycleNic'))}</button> <span data-eq="lan-cur-nic"></span></li>
                    <li data-eq="lan-help-s2">${esc(t('lan.helpStep2'))}</li>
                    <li data-eq="lan-help-s3">${esc(t('lan.helpStep3'))}</li>
                  </ol>
                </div>
                <div class="eq-roster-bar" data-testid="lan-roster"></div>
                ${lanDistrictPicker}
                ${botConfigBar('lan', true)}
                <div class="eq-lan-start-row">
                  <button type="button" class="eq-button eq-primary" data-testid="lan-start"><span>${reticle} <span data-eq="lan-start-lbl">${esc(t('solo.start'))}</span></span>${arrow}</button>
                  <button type="button" class="eq-config-button eq-cfg-toggle" data-testid="lan-cfg-toggle">${esc(t('lan.cfgToggle', { arrow: '▾' }))}</button>
                </div>
                <p class="eq-dropin-note" data-eq="lan-dropin-note"></p>
                <p class="eq-inline-error" data-eq="lan-open-error" role="alert" hidden></p>
                <div class="eq-cfg-panel" data-testid="lan-cfg-panel" hidden>
                  <div class="eq-cfg-grid">
                    <form class="eq-cfg-field" data-eq="lan-pwd-form">
                      <label for="eq-room-pwd" data-eq="lan-pwd-lbl">${esc(t('lan.pwdLabel'))}</label>
                      <div class="eq-cfg-input-row">
                        <input id="eq-room-pwd" type="password" maxlength="128" placeholder="${esc(t('lan.pwdPlaceholder'))}" autocomplete="new-password" data-testid="room-password">
                        <button type="submit" class="eq-config-button" data-testid="room-set-password">${esc(t('lan.pwdSave'))}</button>
                        <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="room-clear-password" hidden>${esc(t('lan.pwdClear'))}</button>
                      </div>
                    </form>
                    <div class="eq-cfg-field">
                      <label for="eq-nic-select" data-eq="lan-nic-lbl">${esc(t('lan.nicLabel'))}</label>
                      <select id="eq-nic-select" data-testid="lan-nic-select"></select>
                    </div>
                  </div>
                  <div class="eq-cfg-foot">
                    <button type="button" class="eq-config-button" data-testid="lan-close-invite">${esc(t('lan.closeInvite'))}</button>
                    <button type="button" class="eq-btn-danger" data-testid="room-disconnect" hidden>${esc(t('lan.disconnectAll', { count: 0 }))}</button>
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
                <strong data-eq="loading-title">${esc(t('loading.title'))}</strong>
                <p data-eq="loading-sub">${esc(t('loading.sub'))}</p>
              </div>
            </div>
          </div>

          <!-- SINGLE-GATE TRANSLUCENT READY OVERLAY -->
          <div data-eq-panel="ready_gate" hidden>
            <div class="eq-ready-backdrop" data-testid="ready-gate">
              <div class="eq-ready-card eq-glass">
                <div class="eq-eyebrow" data-eq="ready-source">${esc(t('ready.sourceSynced'))}</div>
                <h2 data-eq="ready-title">${esc(t('ready.title'))}</h2>
                <p class="eq-ready-sub" data-eq="ready-sub">${esc(t('ready.sub'))}</p>
                <div class="eq-ready-actions">
                  <button type="button" class="eq-button eq-primary" data-testid="ready-enter"><span>${reticle} <span data-eq="ready-enter-lbl">${esc(t('ready.enter'))}</span></span>${arrow}</button>
                  <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="ready-leave" data-eq-action="lobby" hidden>${esc(t('dg.leaveRoom'))}</button>
                </div>
              </div>
            </div>
          </div>

          <!-- COMPLETE ESC PAUSE MENU -->
          <div data-eq-panel="pause" hidden>
            <div class="eq-pause-card eq-glass" data-testid="pause-card">
              <div class="eq-pause-head">
                <span class="eq-pause-badge" data-testid="pause-badge">${esc(t('pause.badgePaused'))}</span>
                <span class="eq-pause-map" data-eq="pause-map-label"></span>
              </div>
              <p class="eq-pause-desc" data-eq="pause-desc">${esc(t('pause.descPaused'))}</p>
              <div class="eq-pause-actions">
                <button class="eq-button eq-primary eq-btn-full" type="button" data-testid="resume"><span>${reticle} <span data-eq="pause-resume-lbl">${esc(t('pause.resume'))}</span></span>${arrow}</button>
                <button class="eq-config-button eq-btn-full eq-pause-invite" type="button" data-testid="pause-copy-invite" hidden></button>
                <div class="eq-pause-pair">
                  <button class="eq-config-button" type="button" data-testid="pause-backpack"><span data-eq="pause-bp-lbl">${esc(t('pause.loadout'))}</span> (<kbd data-bindings="backpack"></kbd>)</button>
                  <button class="eq-config-button" type="button" data-testid="pause-settings">${esc(t('topbar.settings'))}</button>
                </div>
                <div class="eq-pause-fold" data-eq="pause-map-fold">
                  <button class="eq-config-button eq-btn-full eq-fold-btn" type="button" data-testid="pause-map-toggle"><span>${esc(t('pause.changeMapPlain'))}</span><span>▾</span></button>
                  <div class="eq-pause-fold-body" data-eq="pause-map-body" hidden>
                    <div class="eq-pause-map-grid">
                      ${DISTRICT_IDS.map((id) => `<button type="button" class="eq-pause-map-btn" data-pause-map="${id}">${districtSvg(id)}<span>${esc(localizedDistrict(id).name)}</span></button>`).join('')}
                    </div>
                    <button type="button" class="eq-button eq-primary eq-btn-full eq-pause-map-confirm" data-testid="room-confirm" hidden>${esc(t('pause.confirmMapDefault'))}</button>
                  </div>
                </div>
                <div class="eq-pause-fold" data-eq="pause-room-fold" hidden>
                  <button class="eq-config-button eq-btn-full eq-fold-btn" type="button" data-testid="pause-room-toggle"><span>${esc(t('pause.roomMgr'))}</span><span>▾</span></button>
                  <div class="eq-pause-fold-body" data-eq="pause-room-body" hidden></div>
                </div>
              </div>
              <div class="eq-pause-foot">
                <button class="eq-quiet" type="button" data-eq-action="restart" data-eq="pause-restart-btn">${esc(t('pause.restart'))}</button>
                <button class="eq-quiet" type="button" data-eq-action="menu" data-eq="pause-menu-btn">${esc(t('pause.backMenu'))}</button>
                <button class="eq-quiet" type="button" data-testid="pause-return-room" hidden>${esc(t('pause.returnRoom'))}</button>
                <button class="eq-quiet eq-text-danger" type="button" data-testid="pause-to-solo" hidden>${esc(t('pause.toSolo'))}</button>
                <button class="eq-quiet eq-text-danger" type="button" data-eq-action="lobby" data-eq="pause-leave-btn" hidden>${esc(t('dg.leaveRoom'))}</button>
              </div>
            </div>
          </div>

          <!-- SINGLE UNIFIED RESULTS SCREEN -->
          <div data-eq-panel="results" hidden>
            <div class="eq-results-card eq-glass" data-testid="results-card">
              <div class="eq-results-head">
                <h1 class="eq-section-title" data-eq="results-title">${esc(t('results.title'))}<span>.</span></h1>
                <span class="eq-eyebrow" data-eq="results-map-label"></span>
              </div>
              <div class="eq-results" data-eq="results-summary" aria-label="${esc(t('results.aria'))}">
                <div><span data-eq="res-rank-lbl">${esc(t('hud.colRank'))}</span><strong data-eq="rank">—</strong></div>
                <div><span data-eq="res-kills-lbl">${esc(t('hud.colKills'))}</span><strong data-eq="result-kills">0</strong></div>
                <div><span data-eq="res-deaths-lbl">${esc(t('hud.colDeaths'))}</span><strong data-eq="result-deaths">0</strong></div>
              </div>
              <div class="eq-results-board" data-eq="results-board"></div>
              <section class="eq-perf-passport" data-eq="perf-passport" data-testid="perf-passport" hidden>
                <div class="eq-passport-head">
                  <div class="eq-passport-title-wrap">
                    <span class="eq-eyebrow" data-eq="passport-title">${esc(t('passport.title'))}</span>
                    <span class="eq-passport-advice" data-eq="passport-advice"></span>
                  </div>
                  <div class="eq-passport-grade-wrap">
                    <span class="eq-passport-grade-lbl" data-eq="passport-grade-lbl">${esc(t('passport.grade'))}</span>
                    <strong class="eq-passport-grade" data-eq="passport-grade" data-grade="S">S</strong>
                  </div>
                </div>
                <div class="eq-passport-grid">
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-avg">${esc(t('passport.avgFps'))}</span><strong data-eq="pp-val-avg">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-low1">${esc(t('passport.low1Fps'))}</span><strong data-eq="pp-val-low1">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-low01">${esc(t('passport.low01Fps'))}</span><strong data-eq="pp-val-low01">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-p95">${esc(t('passport.p95Ms'))}</span><strong data-eq="pp-val-p95">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-drs">${esc(t('passport.avgDrs'))}</span><strong data-eq="pp-val-drs">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-hold">${esc(t('passport.hzHold'))}</span><strong data-eq="pp-val-hold">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-gyro">${esc(t('passport.gyroHz'))}</span><strong data-eq="pp-val-gyro">—</strong></div>
                  <div class="eq-passport-stat"><span data-eq="pp-lbl-thermal">${esc(t('passport.thermal'))}</span><strong data-eq="pp-val-thermal">—</strong></div>
                </div>
                <div class="eq-passport-actions">
                  <button type="button" class="eq-config-button eq-passport-advice-btn" data-eq="passport-apply-btn" data-testid="passport-apply-advice" hidden>${esc(t('passport.applyAdvice'))}</button>
                  <button type="button" class="eq-config-button eq-passport-copy-btn" data-eq="passport-copy-btn" data-testid="passport-copy">${esc(t('passport.copySummary'))}</button>
                </div>
              </section>
              ${legacyLan ? '' : districtPicker('solo.pickNextDistrict')}
              <p class="eq-results-guest-note" data-eq="results-guest-note" hidden>${esc(t('results.guestNote'))}</p>
              <div class="eq-results-actions">
                <button class="eq-button eq-primary" type="button" data-testid="replay" data-eq-action="restart"><span>${reticle} <span data-eq="replay-lbl">${esc(t('results.replay'))}</span></span>${arrow}</button>
                <button class="eq-config-button" type="button" data-testid="results-return-room" hidden>${esc(t('results.returnRoom'))}</button>
                <button class="eq-config-button" type="button" data-testid="results-menu" data-eq-action="menu">${esc(t('pause.backMenu'))}</button>
                <button class="eq-config-button eq-btn-danger-ghost" type="button" data-testid="results-to-solo" hidden>${esc(t('pause.toSolo'))}</button>
                <button class="eq-config-button eq-btn-danger-ghost" type="button" data-testid="results-leave" data-eq-action="lobby" hidden>${esc(t('dg.leaveRoom'))}</button>
              </div>
            </div>
          </div>

          <!-- ERROR PANEL -->
          <div data-eq-panel="error" hidden>
            <h1 class="eq-section-title" data-eq="error-title">${esc(t('error.title'))}<span>.</span></h1>
            <p class="eq-description" data-eq="error-message">${esc(t('error.default'))}</p>
            <button class="eq-button eq-primary" type="button" data-eq-action="lobby" hidden><span data-eq="error-lobby-lbl">${esc(t('error.backLan'))}</span>${arrow}</button>
          </div>

          <p class="eq-menu-message" data-eq="menu-message" role="status" hidden></p>
        </div>

        <footer class="eq-menu-footer" data-eq="menu-footer">
          <div class="eq-instructions" data-eq="core-strip">
            <div class="eq-core-keys" data-eq="core-keys">
              <span><kbd data-eq="strip-move">WASD</kbd> <span data-eq="strip-move-lbl">${esc(t('strip.move'))}</span></span>
              <i>·</i>
              <span><kbd data-eq="strip-lmb-key">${esc(t('hud.lmb'))}</kbd> <span data-eq="strip-fire-lbl">${esc(t('strip.fire'))}</span></span>
              <i>·</i>
              <span><kbd data-eq="strip-rmb-key">${esc(t('hud.rmb'))}</kbd> <span data-eq="strip-aim-lbl">${esc(t('strip.aim'))}</span></span>
              <i>·</i>
              <span><kbd data-eq="strip-swap">${esc(swapKeysLabel())}</kbd> <span data-eq="strip-swap-lbl">${esc(t('strip.swap'))}</span></span>
            </div>
            <button class="eq-config-button eq-strip-btn" type="button" data-testid="edit-bindings" aria-haspopup="dialog" aria-controls="eq-bindings">${esc(t('strip.allControls'))}</button>
          </div>
          <span class="eq-footer-id"></span>
        </footer>
      </div>
    </div>

    <!-- SLIDE-OVER SETTINGS DRAWER (all #eq-* controls stay mounted in DOM at all times!) -->
    <div class="eq-drawer-backdrop" data-eq="settings-drawer" data-open="false" aria-hidden="true">
      <aside class="eq-settings eq-glass" data-eq="settings-aside" aria-label="${esc(t('settings.aria'))}">
        <header>
          <div><span class="eq-eyebrow">CONFIG / 01</span><h2 data-eq="settings-title">${esc(t('settings.title'))}</h2></div>
          <button type="button" class="eq-config-button eq-drawer-close" data-testid="close-settings" aria-label="${esc(t('settings.closeAria'))}">✕</button>
        </header>
        <div class="eq-settings-list">
          <label class="eq-setting-row" for="eq-language"><span data-eq="lang-setting-label">${esc(t('lang.label'))}</span><select id="eq-language" data-testid="language"><option value="zh">简体中文</option><option value="en">English</option></select></label>
          <label class="eq-setting-row" for="eq-quality"><span data-eq="quality-label">${esc(t('settings.quality'))}</span><select id="eq-quality" data-testid="quality"><option value="auto" selected>${esc(t('settings.q.auto'))}</option><option value="ultra3k">${esc(t('settings.q.ultra3k'))}</option><option value="ultra">${esc(t('settings.q.ultra'))}</option><option value="high">${esc(t('settings.q.high'))}</option><option value="balanced">${esc(t('settings.q.balanced'))}</option><option value="fast">${esc(t('settings.q.fast'))}</option><option value="lite">${esc(t('settings.q.lite'))}</option></select></label>
          <label class="eq-setting-row" for="eq-frame-rate"><span data-eq="fps-label">${esc(t('settings.frameRate'))}</span><select id="eq-frame-rate" data-testid="frame-rate"><option value="full" selected>${esc(t('settings.fps.full'))}</option><option value="165">${esc(t('settings.fps.165'))}</option><option value="144">${esc(t('settings.fps.144'))}</option><option value="120">${esc(t('settings.fps.120'))}</option><option value="90">${esc(t('settings.fps.90'))}</option><option value="60">${esc(t('settings.fps.60'))}</option><option value="half">${esc(t('settings.fps.half'))}</option></select></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-dynamic-resolution" data-eq="drs-row" title="${esc(t('settings.dynamicResolutionHint'))}"><span data-eq="drs-label">${esc(t('settings.dynamicResolution'))}</span><span class="eq-toggle-control"><input id="eq-dynamic-resolution" data-testid="dynamic-resolution" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row" for="eq-volume"><span><span data-eq="vol-label">${esc(t('settings.volume'))}</span> <output for="eq-volume">65%</output></span><input id="eq-volume" data-testid="volume" type="range" min="0" max="1" step="0.01" value="0.65"></label>
          <label class="eq-setting-row" for="eq-audio-profile"><span data-eq="audio-profile-label">${esc(t('settings.audioProfile'))}</span><select id="eq-audio-profile" data-testid="audio-profile"><option value="studio">${esc(t('settings.audioProfile.studio'))}</option><option value="speaker">${esc(t('settings.audioProfile.speaker'))}</option><option value="earbuds">${esc(t('settings.audioProfile.earbuds'))}</option></select></label>
          <label class="eq-setting-row" for="eq-sensitivity"><span><span data-eq="sens-label">${esc(t('settings.sensitivity'))}</span> <output for="eq-sensitivity">1.00</output></span><input id="eq-sensitivity" data-testid="sensitivity" type="range" min="0.3" max="2.5" step="0.05" value="1"></label>
          <label class="eq-setting-row" for="eq-kill-fx"><span data-eq="kill-fx-label">${esc(t('settings.killFx'))}</span><select id="eq-kill-fx" data-testid="kill-fx"><option value="full">${esc(t('settings.killFx.full'))}</option><option value="clean">${esc(t('settings.killFx.clean'))}</option><option value="off">${esc(t('settings.killFx.off'))}</option></select></label>
          <label class="eq-setting-row" for="eq-crosshair-style"><span data-eq="cross-label">${esc(t('settings.crosshair'))}</span><select id="eq-crosshair-style" data-testid="crosshair-style"><option value="cross">${esc(t('settings.crosshair.cross'))}</option><option value="dot">${esc(t('settings.crosshair.dot'))}</option></select></label>
          <label class="eq-setting-row" for="eq-auto-rezoom"><span data-eq="rezoom-label">${esc(t('settings.autoRezoom'))}</span><select id="eq-auto-rezoom" data-testid="auto-rezoom"><option value="on">${esc(t('settings.on'))}</option><option value="off">${esc(t('settings.off'))}</option></select></label>
          <div class="eq-setting-row"><span data-eq="controls-label">${esc(t('settings.controls'))}</span><button class="eq-config-button" type="button" data-eq="drawer-bindings" aria-haspopup="dialog" aria-controls="eq-bindings">${esc(t('settings.editBindings'))}</button></div>
          <div class="eq-setting-row"><span data-eq="armory-label">${esc(t('settings.armory'))}</span><a class="eq-config-button" data-eq="armory-open-link" href="./armory.html"${armoryTargetAttrs()}>${esc(t('settings.openArmory'))}</a></div>
          <div class="eq-setting-section-title" data-eq="mobile-section-label">${esc(t('settings.mobileSection'))}</div>
          <div class="eq-setting-row eq-setting-row-stack">
            <span data-eq="gyro-mode-label">${esc(t('settings.gyroMode'))}</span>
            <div class="eq-gyro-mode-seg" id="eq-gyro-mode" data-testid="gyro-mode" role="group" aria-label="${esc(t('settings.gyroMode'))}">
              <button type="button" class="eq-gyro-mode-btn" data-gyro-mode="off" aria-pressed="false">${esc(t('settings.gyroMode.off'))}</button>
              <button type="button" class="eq-gyro-mode-btn" data-gyro-mode="ads" aria-pressed="false">${esc(t('settings.gyroMode.ads'))}</button>
              <button type="button" class="eq-gyro-mode-btn" data-gyro-mode="always" aria-pressed="false">${esc(t('settings.gyroMode.always'))}</button>
            </div>
          </div>
          <label class="eq-setting-row" for="eq-gyro-sensitivity"><span><span data-eq="gyro-sens-label">${esc(t('settings.gyroSensitivity'))}</span> <output for="eq-gyro-sensitivity">1.00</output></span><input id="eq-gyro-sensitivity" data-testid="gyro-sensitivity" type="range" min="0.2" max="3.0" step="0.05" value="1"></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-gyro-invert-y"><span data-eq="gyro-invert-label">${esc(t('settings.gyroInvertY'))}</span><span class="eq-toggle-control"><input id="eq-gyro-invert-y" data-testid="gyro-invert-y" type="checkbox"><i aria-hidden="true"></i></span></label>
          <div class="eq-setting-row eq-gyro-cal-row">
            <div class="eq-gyro-status-col">
              <span data-eq="gyro-status-label">${esc(t('settings.gyroStatus'))}</span>
              <span class="eq-gyro-status" data-eq="gyro-status" data-testid="gyro-status">${esc(t('settings.gyroStatus.unavailable'))}</span>
            </div>
            <button class="eq-config-button eq-gyro-cal-btn" type="button" data-action="gyro-calibrate" data-testid="gyro-calibrate">${esc(t('settings.gyroCalibrate'))}</button>
          </div>
          <div class="eq-setting-row eq-setting-row-stack eq-gyro-vis-row" data-eq="gyro-vis-row">
            <div class="eq-gyro-vis-head">
              <span data-eq="gyro-vis-label">${esc(t('settings.gyroVisualizer'))}</span>
              <span class="eq-gyro-vis-readout" data-eq="gyro-vis-readout">${esc(t('settings.gyroVisualizerIdle'))}</span>
            </div>
            <div class="eq-gyro-vis">
              <canvas class="eq-gyro-canvas" data-eq="gyro-canvas" data-testid="gyro-canvas" width="280" height="92" aria-label="${esc(t('settings.gyroVisualizerCanvasAria'))}"></canvas>
            </div>
            <span class="eq-gyro-vis-hint" data-eq="gyro-vis-hint">${esc(t('settings.gyroVisualizerHint'))}</span>
          </div>
          <label class="eq-setting-row eq-toggle-row" for="eq-gyro-breath-focus" data-eq="gyro-breath-row" title="${esc(t('settings.gyroBreathFocusHint'))}"><span data-eq="gyro-breath-label">${esc(t('settings.gyroBreathFocus'))}</span><span class="eq-toggle-control"><input id="eq-gyro-breath-focus" data-testid="gyro-breath-focus" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-kinetic-gestures" data-eq="kinetic-gestures-row" title="${esc(t('settings.kineticGesturesHint'))}"><span data-eq="kinetic-gestures-label">${esc(t('settings.kineticGestures'))}</span><span class="eq-toggle-control"><input id="eq-kinetic-gestures" data-testid="kinetic-gestures" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-gyro-peek-lean" data-eq="gyro-peek-row" title="${esc(t('settings.gyroPeekLeanHint'))}"><span data-eq="gyro-peek-label">${esc(t('settings.gyroPeekLean'))}</span><span class="eq-toggle-control"><input id="eq-gyro-peek-lean" data-testid="gyro-peek-lean" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row" for="eq-touch-sensitivity"><span><span data-eq="touch-sens-label">${esc(t('settings.touchSensitivity'))}</span> <output for="eq-touch-sensitivity">1.00</output></span><input id="eq-touch-sensitivity" data-testid="touch-sensitivity" type="range" min="0.3" max="2.5" step="0.05" value="1"></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-crouch-toggle"><span data-eq="crouch-toggle-label">${esc(t('settings.crouchToggle'))}</span><span class="eq-toggle-control"><input id="eq-crouch-toggle" data-testid="crouch-toggle" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-ads-toggle"><span data-eq="ads-toggle-label">${esc(t('settings.adsToggle'))}</span><span class="eq-toggle-control"><input id="eq-ads-toggle" data-testid="ads-toggle" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-fire-drag-aim" data-eq="fire-drag-row" title="${esc(t('settings.fireDragAimHint'))}"><span data-eq="fire-drag-label">${esc(t('settings.fireDragAim'))}</span><span class="eq-toggle-control"><input id="eq-fire-drag-aim" data-testid="fire-drag-aim" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-floating-stick" data-eq="floating-stick-row" title="${esc(t('settings.floatingStickHint'))}"><span data-eq="floating-stick-label">${esc(t('settings.floatingStick'))}</span><span class="eq-toggle-control"><input id="eq-floating-stick" data-testid="floating-stick" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-tactical-slide" data-eq="tactical-slide-row" title="${esc(t('settings.tacticalSlideHint'))}"><span data-eq="tactical-slide-label">${esc(t('settings.tacticalSlide'))}</span><span class="eq-toggle-control"><input id="eq-tactical-slide" data-testid="tactical-slide" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-sniper-release-fire" data-eq="sniper-release-row" title="${esc(t('settings.sniperReleaseFireHint'))}"><span data-eq="sniper-release-label">${esc(t('settings.sniperReleaseFire'))}</span><span class="eq-toggle-control"><input id="eq-sniper-release-fire" data-testid="sniper-release-fire" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-acoustic-compass" data-eq="acoustic-compass-row" title="${esc(t('settings.acousticCompassHint'))}"><span data-eq="acoustic-compass-label">${esc(t('settings.acousticCompass'))}</span><span class="eq-toggle-control"><input id="eq-acoustic-compass" data-testid="acoustic-compass" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row eq-toggle-row" for="eq-haptics" data-eq="haptics-row" title="${esc(t('settings.hapticsHint'))}"><span data-eq="haptics-label">${esc(t('settings.haptics'))}</span><span class="eq-toggle-control"><input id="eq-haptics" data-testid="haptics" type="checkbox"><i aria-hidden="true"></i></span></label>
          <label class="eq-setting-row" for="eq-hud-preset"><span data-eq="hud-preset-label">${esc(t('settings.hudPreset'))}</span><select id="eq-hud-preset" data-testid="hud-preset"><option value="2-finger">${esc(t('settings.hudPreset.2-finger'))}</option><option value="3-finger-claw">${esc(t('settings.hudPreset.3-finger-claw'))}</option><option value="4-finger-pro">${esc(t('settings.hudPreset.4-finger-pro'))}</option></select></label>
          <div class="eq-setting-row"><span data-eq="hud-studio-label">${esc(t('settings.hudStudio'))}</span><button class="eq-config-button" type="button" data-eq="open-hud-studio" data-testid="open-hud-studio" aria-haspopup="dialog">${esc(t('settings.hudStudioOpen'))}</button></div>
          <div class="eq-setting-hint" data-eq="desktop-f11-hint" hidden><kbd>F11</kbd> <span data-eq="desktop-f11-text">${esc(t('settings.f11Hint'))}</span></div>
          <div class="eq-setting-hint" data-eq="android-back-hint" hidden><span data-eq="android-back-text">${esc(t('settings.androidBackHint'))}</span></div>
        </div>
      </aside>
    </div>

    <!-- 4-STEP BACKOFF RECONNECT OVERLAY -->
    <div class="eq-reconnect-overlay" data-testid="reconnect-overlay" hidden>
      <div class="eq-reconnect-card eq-glass">
        <div class="eq-reconnect-head">
          <div class="eq-reconnect-title"><i class="eq-dot-warn"></i><h3 data-eq="rc-title">${esc(t('rc.title'))}</h3></div>
          <strong class="eq-reconnect-cd" data-eq="rc-cd">8.0s</strong>
        </div>
        <p class="eq-reconnect-desc" data-eq="rc-desc">${esc(t('rc.desc'))}</p>
        <div class="eq-reconnect-track"><i data-eq="rc-bar" style="width:100%"></i></div>
        <div class="eq-reconnect-steps" data-eq="rc-steps"></div>
        <div class="eq-reconnect-foot">
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="cancel-reconnect">${esc(t('rc.cancel'))}</button>
        </div>
      </div>
    </div>

    <!-- TOAST & 8s UNDO LAYERS -->
    <div class="eq-toast-layer" data-eq="toast-layer" aria-live="polite"></div>
    <div class="eq-undo-layer" data-eq="undo-layer" aria-live="polite"></div>

    <!-- UNIFIED LOADOUT & COSMETICS BACKPACK DIALOG -->
    <dialog class="eq-backpack eq-glass" data-testid="backpack" aria-labelledby="eq-backpack-title" aria-describedby="eq-backpack-description">
      <header>
        <div><span class="eq-eyebrow"></span><h2 id="eq-backpack-title"><span data-eq="bp-title-text">${esc(t('bp.title'))}</span><span>.</span></h2></div>
        <button class="eq-config-button eq-backpack-close" type="button" data-testid="backpack-close" aria-label="${esc(t('bp.closeAria'))}"><span data-eq="bp-close-text">${esc(t('bp.close'))}</span><kbd>Esc</kbd></button>
      </header>
      <div class="eq-backpack-body">
        <p id="eq-backpack-description">${esc(t('bp.desc'))}</p>
        <div class="eq-primary-grid">
          ${['rifle', 'sniper'].map((kind) => {
            const option = primaryOption(kind);
            return `<button class="eq-primary-card" type="button" data-testid="backpack-${option.kind}" aria-pressed="false">
            <span class="eq-primary-index"><kbd>${option.key}</kbd><span data-eq="primary-role-${option.kind}">${esc(option.role)}</span></span>
            ${primaryArt(option)}
            <strong data-eq="primary-name-${option.kind}">${esc(option.name)}</strong>
            <span class="eq-primary-desc" data-eq="primary-desc-${option.kind}">${esc(option.description)}</span>
            <span class="eq-primary-status" aria-hidden="true"><span>${esc(t('weapon.select'))}</span>${arrow}</span>
          </button>`;
          }).join('')}
        </div>
        <section class="eq-sidearm" data-testid="backpack-pistol" aria-labelledby="eq-sidearm-title">
          <div class="eq-sidearm-head">
            <div>
              <span class="eq-eyebrow" data-eq="sidearm-equipped">${esc(t('bp.sidearmEquipped'))}</span>
              <h3 id="eq-sidearm-title">${sidearmGlyph}<span data-eq="sidearm-name">${esc(localizedStyleMeta('pistol', styles.pistol).name)}</span></h3>
            </div>
            <span class="eq-sidearm-shortcut" data-eq="sidearm-shortcut"></span>
          </div>
          <p data-eq="sidearm-stats">${esc(t('bp.sidearmStats', LAN_WEAPONS.pistol))}</p>
          ${styleOptions('pistol')}
          <a class="eq-backpack-link" data-testid="pistol-armory-link" href="./armory.html?category=pistol&amp;view=orbit"${armoryTargetAttrs()}>${esc(t('bp.sidearmArmory'))}</a>
        </section>
        <section class="eq-style-picker" data-eq="style-picker" aria-label="${esc(t('bp.styleHeading'))}">
          <div class="eq-style-head">
            <div><span class="eq-eyebrow">ARMORY / STYLE</span><h3 data-eq="style-heading">${esc(t('bp.styleHeading'))}</h3></div>
            <div class="eq-preset-pills" data-eq="preset-pills" role="group" aria-label="${esc(t('bp.presetsAria'))}">
              ${STYLE_PRESETS.map((preset) => `<button class="eq-preset-pill" type="button" data-style-preset="${preset.id}" aria-pressed="false">${esc(localizedStylePresetName(preset))}</button>`).join('')}
            </div>
          </div>
          <div class="eq-style-rows">
            ${styleCategoryKeys.map((key) => `<div class="eq-style-row" data-style-category="${key}">
              <span class="eq-style-label" data-eq="style-cat-lbl-${key}">${esc(t(`style.cat.${key}`))}</span>
              ${styleOptions(key)}
            </div>`).join('')}
          </div>
        </section>
      </div>
      <footer><span data-eq="bp-footer-select"></span><a class="eq-backpack-link" data-eq="bp-footer-armory" href="./armory.html"${armoryTargetAttrs()}>${esc(t('bp.footerArmory'))}</a><span data-eq="bp-footer-close"></span></footer>
    </dialog>

    <!-- KEYBINDINGS DIALOG -->
    <dialog class="eq-binding-dialog eq-glass" id="eq-bindings" aria-labelledby="eq-binding-title">
      <header><div><span class="eq-eyebrow">CONFIG / 02</span><h2 id="eq-binding-title">${esc(t('bind.title'))}</h2></div><button class="eq-config-button" type="button" data-eq="close-bindings" autofocus>${esc(t('bp.close'))}</button></header>
      <div class="eq-binding-body">
        <p data-eq="bind-desc">${esc(t('bind.desc'))}</p>
        <div class="eq-binding-grid">${Object.keys(BINDING_LABELS).map((action) => `
          <div class="eq-binding-row"><span id="eq-bind-label-${action}">${esc(bindingLabel(action))}</span><button class="eq-config-button" type="button" data-bind-action="${action}" aria-labelledby="eq-bind-label-${action} eq-bind-key-${action}"><kbd id="eq-bind-key-${action}" data-bindings="${action}"></kbd></button></div>`).join('')}</div>
        <p class="eq-binding-fixed" data-eq="binding-fixed"></p>
      </div>
      <footer>
        <p class="eq-binding-status" data-eq="binding-status" role="status"></p>
        <div class="eq-binding-buttons">
          <button class="eq-config-button" type="button" data-eq="reset-bindings">${esc(t('bind.reset'))}</button>
          <button class="eq-config-button" type="button" data-eq="cancel-binding" hidden>${esc(t('bind.cancel'))}</button>
          <button class="eq-config-button" type="button" data-eq="swap-binding" hidden>${esc(t('bind.swap'))}</button>
        </div>
      </footer>
    </dialog>

    <!-- UNIFIED CONFIRMATION DIALOG -->
    <dialog class="eq-confirm-dialog eq-glass" data-testid="confirm-dialog" aria-labelledby="eq-confirm-title">
      <h3 id="eq-confirm-title" data-eq="confirm-title">${esc(t('confirm.title'))}</h3>
      <p data-eq="confirm-body"></p>
      <div class="eq-confirm-actions">
        <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="confirm-keep">${esc(t('confirm.cancel'))}</button>
        <button type="button" class="eq-btn-danger" data-testid="confirm-ok">${esc(t('confirm.ok'))}</button>
      </div>
    </dialog>

    <!-- PURE-WEB LAN INFO DIALOG -->
    <dialog class="eq-confirm-dialog eq-glass" data-testid="web-lan-dialog" aria-labelledby="eq-weblan-title">
      <h3 id="eq-weblan-title">${esc(t('weblan.title'))}</h3>
      <p data-eq="weblan-body1">${t('weblan.body1')}</p>
      <p class="eq-muted-note" data-eq="weblan-body2">${esc(t('weblan.body2'))}</p>
      <div class="eq-confirm-actions">
        <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="web-lan-close">${esc(t('weblan.ok'))}</button>
      </div>
    </dialog>

    <!-- LOW-BATTERY 1-TAP POWER-SAVE BANNER (#12b, hidden by default) -->
    <div class="eq-battery-banner eq-glass" data-eq="battery-banner" data-testid="battery-banner" role="status" hidden>
      <span class="eq-battery-icon" aria-hidden="true">⚡</span>
      <span class="eq-battery-text" data-eq="battery-text"></span>
      <button type="button" class="eq-pill-accent eq-pill-sm eq-battery-action" data-eq="battery-saver-btn" data-testid="battery-saver">${esc(t('hud.lowBatteryAction'))}</button>
      <button type="button" class="eq-battery-dismiss" data-eq="battery-dismiss" data-testid="battery-dismiss" aria-label="${esc(t('hud.lowBatteryDismissAria'))}">✕</button>
    </div>

    <!-- INTERACTIVE HUD LAYOUT STUDIO DIALOG (#7) -->
    <dialog class="eq-hud-studio eq-glass" data-eq="hud-studio" data-testid="hud-studio" aria-labelledby="eq-hud-studio-title">
      <header class="eq-hud-studio-head">
        <div>
          <span class="eq-eyebrow">HUD STUDIO / 03</span>
          <h2 id="eq-hud-studio-title" data-eq="hud-studio-title">${esc(t('hudStudio.title'))}</h2>
        </div>
        <button type="button" class="eq-config-button eq-drawer-close" data-eq="hud-studio-close" data-testid="hud-studio-close" aria-label="${esc(t('hudStudio.closeAria'))}">✕</button>
      </header>
      <div class="eq-hud-studio-body">
        <p class="eq-hud-studio-desc" data-eq="hud-studio-desc">${esc(t('hudStudio.desc'))}</p>
        <div class="eq-hud-studio-presets" role="group" aria-label="${esc(t('hudStudio.presets'))}">
          <button type="button" class="eq-hud-studio-preset-btn" data-studio-preset="2-finger" aria-pressed="false">${esc(t('settings.hudPreset.2-finger'))}</button>
          <button type="button" class="eq-hud-studio-preset-btn" data-studio-preset="3-finger-claw" aria-pressed="false">${esc(t('settings.hudPreset.3-finger-claw'))}</button>
          <button type="button" class="eq-hud-studio-preset-btn" data-studio-preset="4-finger-pro" aria-pressed="false">${esc(t('settings.hudPreset.4-finger-pro'))}</button>
        </div>
        <div class="eq-hud-studio-stage" data-eq="hud-studio-stage">
          <div class="eq-hud-studio-reticle" aria-hidden="true"></div>
          ${HUD_CONTROL_IDS.map((id) => `<button type="button" class="eq-hud-studio-token eq-hud-token-${id}" data-studio-ctrl="${id}" aria-pressed="false"><span>${esc(t(`hudStudio.ctrl.${id}`))}</span></button>`).join('')}
        </div>
        <div class="eq-hud-studio-inspector">
          <strong class="eq-hud-studio-selected" data-eq="hud-studio-selected"></strong>
          <div class="eq-hud-studio-sliders">
            <label class="eq-hud-studio-slider" for="eq-hud-scale">
              <span><span data-eq="hud-scale-lbl">${esc(t('hudStudio.scale'))}</span> <output data-eq="hud-scale-val">100%</output></span>
              <input id="eq-hud-scale" data-eq="hud-scale-input" type="range" min="0.8" max="1.4" step="0.05" value="1">
            </label>
            <label class="eq-hud-studio-slider" for="eq-hud-opacity">
              <span><span data-eq="hud-opacity-lbl">${esc(t('hudStudio.opacity'))}</span> <output data-eq="hud-opacity-val">100%</output></span>
              <input id="eq-hud-opacity" data-eq="hud-opacity-input" type="range" min="0.35" max="1" step="0.05" value="1">
            </label>
          </div>
        </div>
        <div class="eq-hud-studio-code-row">
          <label class="eq-hud-code-lbl" for="eq-hud-code-input" data-eq="hud-code-lbl">${esc(t('hudStudio.codeLabel'))}</label>
          <div class="eq-hud-code-bar">
            <input id="eq-hud-code-input" type="text" class="eq-hud-code-input" data-eq="hud-layout-code" data-testid="hud-layout-code" placeholder="${esc(t('hudStudio.codePlaceholder'))}" spellcheck="false" autocomplete="off">
            <button type="button" class="eq-config-button" data-eq="hud-code-copy" data-testid="hud-code-copy">${esc(t('hudStudio.copyCode'))}</button>
            <button type="button" class="eq-config-button" data-eq="hud-code-import" data-testid="hud-code-import">${esc(t('hudStudio.importCode'))}</button>
          </div>
          <p class="eq-hud-studio-status" data-eq="hud-studio-status" role="status"></p>
        </div>
      </div>
      <footer class="eq-hud-studio-foot">
        <button type="button" class="eq-config-button" data-eq="hud-studio-reset" data-testid="hud-studio-reset">${esc(t('hudStudio.reset'))}</button>
        <button type="button" class="eq-button eq-primary eq-btn-sm" data-eq="hud-studio-apply" data-testid="hud-studio-apply">${esc(t('hudStudio.apply'))}</button>
      </footer>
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
  const hudStudioDialog = test('hud-studio');
  const batteryBanner = named('battery-banner');
  const acousticCompassEl = named('acoustic-compass');
  const compassArcEls = [...shell.querySelectorAll('.eq-compass-arc')];
  const tacticalPingsEl = named('tactical-pings');
  const tacticalPingEls = [...shell.querySelectorAll('.eq-tactical-ping')];
  const gyroCanvas = named('gyro-canvas');
  const gyroCanvasCtx = gyroCanvas?.getContext?.('2d') ?? null;
  const gyroVisReadout = named('gyro-vis-readout');
  const perfPassportEl = named('perf-passport');
  const settingsDrawer = named('settings-drawer');
  const bindingDialog = find('.eq-binding-dialog');
  const backpackDialog = test('backpack');
  const sidearmName = named('sidearm-name');
  const pistolArmoryLink = test('pistol-armory-link');
  const confirmDialog = test('confirm-dialog');
  const webLanDialog = test('web-lan-dialog');
  const updatesDialog = createLobbyUpdates(shell, desktopUpdate);
  const reconnectOverlay = test('reconnect-overlay');
  const toastLayer = named('toast-layer');
  const undoLayer = named('undo-layer');
  const obBanner = test('ob-banner');
  const obChecklist = test('ob-checklist');

  const mapButtons = [...shell.querySelectorAll('[data-eq="district"] [data-map]')];
  const lanMapButtons = [...shell.querySelectorAll('[data-eq="lan-district"] [data-lan-map]')];
  const pauseMapButtons = [...shell.querySelectorAll('[data-pause-map]')];
  const primaryCards = Object.values(primaryShapes).map(({ kind, key }) => ({ kind, code: `Digit${key}`, button: test(`backpack-${kind}`) }));
  const bindingStatus = named('binding-status');
  const bindingButtons = [...bindingDialog.querySelectorAll('[data-bind-action]')];
  const cancelBinding = named('cancel-binding');
  const swapBinding = named('swap-binding');
  const hp = test('hp');
  const ammo = test('ammo');
  const reserve = test('reserve');
  const timer = test('timer');
  const matchClock = find('.eq-clock');
  const kills = named('kills');
  const deaths = named('deaths');
  const fpsPill = named('fps-pill');
  const fps = named('fps');
  const fpsUnit = named('fps-unit');
  const fpsMeta = named('fps-meta');
  const postureEl = named('posture');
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
  const killBadgeEngine = createKillBadgeEngine(killBadge, {
    reducedMotion: () => reducedMotion.matches,
  });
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
  let lastResultsDetails = null;
  let lastAutoQuality = null;
  let boardKey = '';
  let radarTime = -Infinity;
  let noticeTimeout;
  let wasDead = false;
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
  let touchModeEnabled = false;
  let lastGyroStatus = {
    available: false,
    source: 'none',
    active: false,
    calibrating: false,
    progress: 0,
    mode: settings.gyroMode,
  };

  const QUALITY_BADGE = Object.freeze({
    ultra3k: '3K',
    ultra: '2K',
    high: 'HQ',
    balanced: 'BAL',
    fast: 'FAST',
    lite: 'LITE',
  });
  const QUALITY_LABEL_KEY = Object.freeze({
    ultra3k: 'settings.q.ultra3k',
    ultra: 'settings.q.ultra',
    high: 'settings.q.high',
    balanced: 'settings.q.balanced',
    fast: 'settings.q.fast',
    lite: 'settings.q.lite',
  });
  const FRAME_RATE_NUMERIC_OPTIONS = Object.freeze(['165', '144', '120', '90', '60']);
  const displayCaps = { maxHz: null, supportedHz: [] };
  const perfTelemetry = {
    active: false,
    fps: 0,
    targetHz: 0,
    drsScale: 1,
    quality: null,
    thermalStatus: 0,
  };
  let lastTelemetryPaintAt = -Infinity;
  let lastFpsText = '0';
  let lastFpsUnit = ' FPS';
  let lastFpsMeta = '';
  let lastFpsMetaHidden = true;
  let lastFpsTone = 'ok';
  let lastFpsTitle = '';

  // HUD hot-loop dirty-checking caches to avoid redundant 165 Hz style/DOM mutations.
  let lastHudDead = null;
  let lastBoardHidden = null;
  let lastRespawnHidden = null;
  let lastRespawnText = null;
  let lastCrossGap = null;
  let lastHpVal = null;
  let lastHealthLow = null;
  let lastHealthPct = null;
  let lastCrouched = null;
  let lastWeaponKey = '';
  let lastAmmo = null;
  let lastReserve = null;
  let lastAmmoLow = null;
  let lastWeaponStateKey = '';
  let lastClockSec = null;
  let lastClockEnding = null;
  let lastKills = null;
  let lastDeaths = null;

  function setText(node, value) {
    if (!node) return;
    const text = String(value ?? '');
    if (node.textContent !== text) node.textContent = text;
  }

  function syncTouchCopy() {
    setText(named('start-hint'), legacyLan ? '' : t(touchModeEnabled ? 'solo.startHintTouch' : 'solo.startHint'));
    setText(named('ready-title'), t(touchModeEnabled ? 'ready.titleTouch' : 'ready.title'));
    if (current === 'pause') renderPausePanel();
  }

  function setTouchMode(enabled) {
    touchModeEnabled = Boolean(enabled);
    const flag = touchModeEnabled ? '1' : '0';
    root.dataset.touchMode = flag;
    shell.dataset.touchMode = flag;
    hud.classList.toggle('is-touch-mode', touchModeEnabled);
    menu.classList.toggle('is-touch-mode', touchModeEnabled);
    syncTouchCopy();
  }

  function moveKeysLabel() {
    const b = settings.bindings;
    const keys = [b.forward, b.left, b.back, b.right].map((c) => keyLabel(c));
    return keys.join('') === 'WASD' ? 'WASD' : keys.join('/');
  }

  function swapKeysLabel() {
    const b = settings.bindings;
    return [b.rifle, b.pistol, b.knife, b.lastWeapon].map((code) => keyLabel(code)).join('/');
  }

  function updateLoadoutChip() {
    const opt = primaryOption(primary);
    const artHost = named('chip-art');
    if (artHost) artHost.innerHTML = primaryArt(opt, 'eq-chip-art-svg');
    setText(named('chip-weapon'), t('solo.loadoutLine', { weapon: opt.name }));
    setText(named('chip-skin'), t('solo.skinLine', { skin: activeStylePresetName(styles, primary) }));
  }

  function paintBackpackSelection() {
    for (const { kind, button } of primaryCards) {
      const active = kind === primary;
      button.setAttribute('aria-pressed', String(active));
      setText(button.querySelector('.eq-primary-status > span'), active ? t('weapon.selected') : t('weapon.select'));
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
    toast(t('lan.copiedToast'), { tone: 's' });
    clearTimeout(lobby.copyTimer);
    lobby.copyTimer = setTimeout(() => {
      lobby.copied = false;
      syncCopyLabels();
    }, 2000);
  }

  function syncCopyLabels() {
    const topCopy = named('topbar-copy');
    if (topCopy) setText(topCopy, lobby.copied ? t('topbar.copied') : t('topbar.copy'));
    const mainCopy = test('lan-copy-invite');
    if (mainCopy) setText(mainCopy, lobby.copied ? t('topbar.copied') : t('lan.copyLink'));
    const pauseCopy = test('pause-copy-invite');
    if (pauseCopy && lobby.lanStatus.hosting) {
      pauseCopy.innerHTML = `<span>${esc(lobby.copied ? t('pause.copiedInvite') : t('pause.copyInvite'))}</span><span class="eq-mono-accent">${esc(t('pause.playersCount', { count: onlineHumansCount() }))}</span>`;
    }
  }

  function renderTopBar() {
    const inGuest = isGuestMode && current === 'start';
    masthead.hidden = inGuest || current === 'loading' || current === 'ready_gate' || current === 'error';
    test('open-release-notes').hidden = current !== 'start';
    menuFooter.hidden = inGuest || current !== 'start' || lobby.desktopGuestState === 'waiting';

    if (caps.mode === 'desktop' || caps.mode === 'legacy') {
      const soloActive = lobby.mode === 'solo';
      const lanActive = lobby.mode === 'lan';
      const showLanDot = !lanActive && Boolean(lobby.lanStatus.hosting);
      modeSlot.innerHTML = `<div class="eq-seg eq-glass" role="tablist" aria-label="${esc(t('mode.switchAria'))}">
        <button type="button" role="tab" data-mode="solo" data-testid="mode-solo" aria-selected="${soloActive}">
          ${soloActive ? '<i class="eq-seg-dot"></i>' : ''}<span>${esc(t('mode.solo'))}</span>
        </button>
        <button type="button" role="tab" data-mode="lan" data-testid="lan-entry" aria-selected="${lanActive}">
          ${lanActive ? '<i class="eq-seg-dot"></i>' : showLanDot ? '<i class="eq-dot-live"></i>' : ''}<span>${esc(t('mode.lan'))}</span>
        </button>
      </div>`;
    } else if (!legacyLan) {
      modeSlot.innerHTML = `<div class="eq-seg eq-glass">
        <span class="eq-seg-static"><i class="eq-seg-dot"></i><span>${esc(t('mode.solo'))}</span></span>
        <button type="button" class="eq-seg-quiet" data-testid="web-lan-info">${esc(t('mode.lanInfo'))}</button>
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
      setText(named('topbar-lan-text'), t('topbar.roomOpen', { count: onlineHumansCount() }));
    }
    syncCopyLabels();
    named('desktop-f11-hint').hidden = !caps.hasDesktop;
    const androidBackHint = named('android-back-hint');
    if (androidBackHint) androidBackHint.hidden = !isAndroidApp();
    setText(named('binding-fixed'), t('bind.fixed', {
      rmb: t('bind.rightClick'),
      esc: isMultiplayerLive() ? t('hud.matchMenu') : t('hud.pause'),
      f11: caps.hasDesktop ? t('bind.f11Part') : '',
    }));
  }

  function formatBotSummary(count, difficulty) {
    const n = normalizeBotCount(count);
    const label = botDifficultyLabel(difficulty);
    return n > 0 ? t('bot.summary', { count: n, diff: label }) : t('bot.summaryNone');
  }

  function renderRosterHtml({ hostLabel, selfEntry, friends, botCount = DEFAULT_BOT_COUNT, botDifficulty = DEFAULT_BOT_DIFFICULTY, passwordRequired, allowKick = false }) {
    const items = [
      `<span class="eq-roster-pill eq-roster-host"><i class="eq-dot-amber"></i>${esc(hostLabel)}</span>`,
    ];
    if (selfEntry) {
      items.push(`<span class="eq-roster-pill eq-roster-self" style="border-color:${esc(selfEntry.hex)}"><i style="background:${esc(selfEntry.hex)}"></i>${esc(displayActorName(selfEntry.name))}${esc(t('lan.youSuffix'))}</span>`);
    }
    for (const f of friends) {
      const hex = dyeHex(f.appearance);
      const statsText = f.stats ? ` title="${esc(t('lan.statsTooltip', f.stats))}"` : '';
      const kickBtn = allowKick ? `<button type="button" class="eq-roster-kick" data-kick-id="${esc(f.id)}" title="${esc(t('lan.kickTitle'))}">${esc(t('lan.kick'))}</button>` : '';
      items.push(`<span class="eq-roster-pill"${statsText} style="border-color:${hex}"><i style="background:${hex}"></i><span>${esc(displayActorName(f.name))}${f.connected === false ? esc(t('hud.offlineSuffix')) : ''}</span>${kickBtn}</span>`);
    }
    const aiCount = normalizeBotCount(botCount);
    const aiLabel = botDifficultyLabel(botDifficulty);
    items.push(`<span class="eq-roster-pill eq-roster-ai">${esc(aiCount > 0 ? t('lan.rosterBots', { count: aiCount, diff: aiLabel }) : t('lan.rosterNoBots'))}</span>`);
    if (passwordRequired) items.push(`<span class="eq-roster-pill eq-roster-pwd">${esc(t('lan.rosterPwd'))}</span>`);
    return `<span class="eq-roster-label">${esc(t('lan.rosterLabel'))}</span>${items.join('')}`;
  }

  function syncBotBar(prefix, count, difficulty, disabled = false) {
    const bar = test(`${prefix}-bot-config`);
    if (!bar) return;
    const n = normalizeBotCount(count);
    const diff = normalizeBotDifficulty(difficulty);
    setText(named(`${prefix}-bot-diff-label`), t('bot.difficulty'));
    setText(named(`${prefix}-bot-count-label`), t('bot.count'));
    bar.querySelector('.eq-bot-diff')?.setAttribute('aria-label', t('bot.difficulty'));
    for (const btn of bar.querySelectorAll('[data-bot-diff]')) {
      const id = btn.dataset.botDiff;
      btn.setAttribute('aria-pressed', String(id === diff));
      btn.disabled = disabled;
      setText(btn, botDifficultyLabel(id));
      btn.title = botDifficultyDesc(id);
    }
    const range = test(`${prefix}-bot-range`);
    if (range) {
      range.value = String(n);
      range.disabled = disabled;
      range.setAttribute('aria-label', t('bot.count'));
      range.style.setProperty('--eq-range', `${(100 * (n - BOT_COUNT_MIN)) / (BOT_COUNT_MAX - BOT_COUNT_MIN)}%`);
    }
    const dec = test(`${prefix}-bot-dec`);
    const inc = test(`${prefix}-bot-inc`);
    if (dec) { dec.disabled = disabled || n <= BOT_COUNT_MIN; dec.setAttribute('aria-label', t('bot.decAria')); }
    if (inc) { inc.disabled = disabled || n >= BOT_COUNT_MAX; inc.setAttribute('aria-label', t('bot.incAria')); }
    setText(test(`${prefix}-bot-count`), n > 0 ? t('bot.countVal', { count: n }) : t('bot.countNone'));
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
      ? t('lan.offHintBots', { count: lanCount, diff: lanDiffLabel })
      : t('lan.offHintNoBots'));
    syncBotBar('lan', lanCount, lanDiff, Boolean(lobby.room && lobby.room.phase !== 'menu' && lobby.room.phase !== 'results'));
  }

  function formatNicLabel(nic) {
    if (!nic) return '';
    return `${nic.name} · ${nic.address}${nic.virtual ? t('lan.nicVirtual') : ''}`;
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
      setText(named('lan-status-text'), t('lan.statusOpen', { count: onlineHumansCount() }));
    }

    const hostOff = named('lan-host-off');
    const hostOpen = named('lan-host-open');
    const joinBody = named('lan-join-body');

    hostOff.hidden = !(lobby.lanTab === 'host' && !isOpen);
    hostOpen.hidden = !(lobby.lanTab === 'host' && isOpen);
    joinBody.hidden = lobby.lanTab !== 'join';

    if (lobby.lanTab === 'host') {
      const info = localizedDistrict(currentDistrict);
      const roomBots = lobby.room?.botCount ?? settings.botCount;
      const roomDiff = lobby.room?.botDifficulty ?? settings.botDifficulty;
      if (!isOpen) {
        named('lan-off-thumb').innerHTML = districtSvg(currentDistrict);
        setText(named('lan-off-map'), t('lan.syncedMap', { map: info.name }));
        const offErr = named('lan-off-error');
        const errMsg = translateServerMessage(lobby.lanError);
        setText(offErr, errMsg);
        offErr.hidden = !errMsg;
      } else {
        const inviteInput = test('lan-invite');
        inviteInput.value = lobby.lanStatus.invite || '';
        const helpBox = named('lan-help-box');
        helpBox.hidden = !lobby.helpOpen;
        setText(test('lan-help-toggle'), t('lan.helpToggle', { arrow: lobby.helpOpen ? '▴' : '▾' }));
        const curNic = lobby.nics.find((n) => n.address === lobby.lanStatus.address) || lobby.nics[0];
        setText(named('lan-cur-nic'), curNic ? t('lan.helpCurNic', { nic: formatNicLabel(curNic) }) : '');

        const friends = (lobby.room?.players ?? []).filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId);
        const rosterEl = test('lan-roster');
        rosterEl.innerHTML = renderRosterHtml({
          hostLabel: t('lan.hostYou'),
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
          ? (aiN > 0 ? t('lan.dropinSoloBots', { count: aiN, diff: aiLbl }) : t('lan.dropinSoloNoBots'))
          : t('lan.dropinFriends', { count: fc }));

        const openErr = named('lan-open-error');
        const msg = translateServerMessage(lobby.lanError || lobby.sessionStatus?.warning || '');
        setText(openErr, msg);
        openErr.hidden = !msg;

        const cfgPanel = test('lan-cfg-panel');
        cfgPanel.hidden = !lobby.cfgOpen;
        setText(test('lan-cfg-toggle'), t('lan.cfgToggle', { arrow: lobby.cfgOpen ? '▴' : '▾' }));

        const pwdRequired = Boolean(lobby.room?.passwordRequired);
        setText(test('room-set-password'), pwdRequired ? t('lan.pwdUpdate') : t('lan.pwdSave'));
        test('room-clear-password').hidden = !pwdRequired;

        const nicSel = test('lan-nic-select');
        const nicKey = getLocale() + '|' + lobby.nics.map((n) => n.address).join(',') + '|' + (lobby.lanStatus.address || '');
        if (nicSel.dataset.key !== nicKey) {
          nicSel.dataset.key = nicKey;
          nicSel.innerHTML = lobby.nics.length
            ? lobby.nics.map((nic) => `<option value="${esc(nic.address)}" ${nic.address === lobby.lanStatus.address ? 'selected' : ''}>${esc(formatNicLabel(nic))}</option>`).join('')
            : `<option value="${esc(lobby.lanStatus.address || '')}">${esc(lobby.lanStatus.address || t('lan.nicLocalFallback'))}</option>`;
        }

        const kickAll = test('room-disconnect');
        kickAll.hidden = fc < 1;
        kickAll.disabled = fc < 1;
        if (fc >= 1) setText(kickAll, t('lan.disconnectAll', { count: fc }));
      }
      syncCopyLabels();
    } else {
      renderLanJoinBody();
    }
  }

  function renderDyeSwatches(selectedIndex, attr, styleMode = 'inline') {
    if (styleMode === 'card') {
      return `<div class="eq-dye-grid" role="radiogroup" aria-label="${esc(t('dye.chooseAria'))}">
        ${GUEST_DYES.map((d) => {
          const sel = Number(selectedIndex) === d.index;
          const label = dyeName(d.index);
          return `<button type="button" role="radio" aria-checked="${sel}" ${attr}="${d.index}" class="eq-dye-card${sel ? ' is-selected' : ''}" style="--dye:${d.hex}">
            <span class="eq-dye-swatch">${sel ? '✓' : ''}</span>
            <span class="eq-dye-name">${esc(label)}</span>
          </button>`;
        }).join('')}
      </div>`;
    }
    return `<div class="eq-dye-row" role="radiogroup" aria-label="${esc(t('dye.chooseAria'))}">
      ${GUEST_DYES.map((d) => {
        const sel = Number(selectedIndex) === d.index;
        const label = dyeName(d.index);
        return `<button type="button" role="radio" aria-checked="${sel}" ${attr}="${d.index}" title="${esc(label)}" class="eq-dye-pill${sel ? ' is-selected' : ''}" style="--dye:${d.hex}">
          <i class="eq-dye-dot"></i>${styleMode === 'compact' ? '' : `<span>${esc(label)}</span>`}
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

    const wOpt = primaryOption(primary);
    const skinName = activeStylePresetName(styles, primary);
    const key = JSON.stringify([
      getLocale(),
      lobby.desktopGuestState, lobby.joinPasswordRequired, lobby.joinError,
      lobby.dgDye, primary, skinName,
      lobby.room ? [lobby.room.map, lobby.room.phase, lobby.room.paused, lobby.room.botCount, lobby.room.botDifficulty, lobby.room.players] : null,
    ]);
    if (key === lastLanJoinKey && joinBody.firstElementChild) return;
    lastLanJoinKey = key;
    const focusSnap = captureFocus(joinBody);

    if (lobby.desktopGuestState === 'waiting' && lobby.room) {
      const info = localizedDistrict(lobby.room.map);
      const selfPlayer = lobby.room.players.find((p) => p.id === lobby.sessionStatus?.id);
      const otherFriends = lobby.room.players.filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId && p.id !== lobby.sessionStatus?.id);
      const hostPlayer = lobby.room.players.find((p) => p.id === lobby.room.hostId);
      const hostName = displayActorName(hostPlayer?.name || '房主');
      const selfName = selfPlayer?.name || lobby.dgNick || defaultNickForLocale();
      const selfDye = selfPlayer?.appearance ?? lobby.dgDye;

      joinBody.innerHTML = `<div class="eq-wait-box">
        <div class="eq-wait-head">
          <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
          <div class="eq-wait-meta">
            <div class="eq-eyebrow">${esc(t('dg.roomConnected', { host: hostName }))}</div>
            <strong>${esc(isEnglish() ? `${info.name} · ${info.code}` : `${info.name} · ${info.en}`)}</strong>
          </div>
          <span class="eq-pill-outline">${esc(t('dg.localRender'))}</span>
        </div>
        <div class="eq-wait-pulse"><i class="eq-dot-live"></i><span>${esc(lobby.room.paused ? t('dg.hostPaused') : t('dg.waitStart'))}</span></div>
        <div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: t('dg.hostTag', { host: hostName }),
          selfEntry: { name: selfName, hex: dyeHex(selfDye) },
          friends: otherFriends,
          botCount: lobby.room.botCount,
          botDifficulty: lobby.room.botDifficulty,
          passwordRequired: false,
        })}</div>
        <div class="eq-wait-profile">
          <div class="eq-wait-profile-label">${esc(t('dg.waitProfileLabel'))}</div>
          <div class="eq-wait-profile-row">
            <input type="text" maxlength="24" class="eq-field" data-testid="dg-wait-nick" value="${esc(lobby.dgNick)}" placeholder="${esc(t('dg.waitNickPlaceholder'))}">
            ${renderDyeSwatches(lobby.dgDye, 'data-dg-dye', 'compact')}
          </div>
        </div>
        <div class="eq-wait-foot">
          <div class="eq-wait-foot-left">
            <button type="button" class="eq-config-button" data-eq="wait-open-bp">${esc(t('dg.waitLoadout', { weapon: wOpt.name, skin: skinName }))}</button>
            <button type="button" class="eq-config-button" data-eq="wait-open-set">${esc(t('topbar.settings'))}</button>
          </div>
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="dg-leave">${esc(t('dg.leaveRoom'))}</button>
        </div>
      </div>`;
      restoreFocus(joinBody, focusSnap);
      return;
    }

    const busy = lobby.desktopGuestState === 'connecting';
    const needPwd = lobby.joinPasswordRequired || lobby.desktopGuestState === 'password';
    const joinErr = translateServerMessage(lobby.joinError);
    joinBody.innerHTML = `<form class="eq-join-form" data-eq="dg-join-form">
      <div class="eq-join-lead-row">
        <p class="eq-lan-off-sub">${esc(t('dg.lead'))}</p>
        <span class="eq-pill-outline">${esc(t('dg.localRender'))}</span>
      </div>
      <div class="eq-cfg-field">
        <label for="eq-dg-invite">${esc(t('dg.addrLabel'))}</label>
        <div class="eq-cfg-input-row">
          <input id="eq-dg-invite" type="text" class="eq-field eq-mono" data-testid="dg-invite" value="${esc(lobby.dgInvite)}" placeholder="${esc(t('dg.addrPlaceholder'))}" ${busy ? 'disabled' : ''}>
          <button type="submit" class="eq-button eq-primary eq-btn-sm" data-testid="dg-connect" ${busy ? 'disabled' : ''}><span>${esc(busy ? t('dg.connecting') : t('dg.connect'))}</span></button>
        </div>
      </div>
      ${needPwd ? `<div class="eq-cfg-field">
        <label for="eq-dg-password">${esc(t('dg.pwdLabel'))}</label>
        <input id="eq-dg-password" type="password" maxlength="128" class="eq-field" data-testid="dg-password" value="${esc(lobby.dgPassword)}" placeholder="${esc(t('dg.pwdPlaceholder'))}" autocomplete="off">
      </div>` : ''}
      ${joinErr ? `<p class="eq-inline-error" role="alert">${esc(joinErr)}</p>` : ''}
      <div class="eq-join-profile-box">
        <div class="eq-cfg-field">
          <label for="eq-dg-nick">${esc(t('dg.nickLabel'))}</label>
          <input id="eq-dg-nick" type="text" maxlength="24" class="eq-field" data-testid="dg-nick" value="${esc(lobby.dgNick)}" placeholder="${esc(t('dg.nickPlaceholder'))}">
        </div>
        <div class="eq-cfg-field">
          <span>${esc(t('dg.dyeLabel'))}</span>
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
    const info = localizedDistrict(mapId);
    guestSky.innerHTML = districtSvg(info.id, 'eq-guest-sky-svg');

    clearTimeout(guestBackoffTimer);
    const waitSec = st.retryUntil ? Math.max(0, Math.ceil((st.retryUntil - performance.now()) / 1000)) : 0;
    if (waitSec > 0) {
      guestBackoffTimer = setTimeout(renderGuestStage, Math.min(1000, st.retryUntil - performance.now() + 20));
    }

    const wOpt = primaryOption(primary);
    const skinName = activeStylePresetName(styles, primary);
    const guestKey = JSON.stringify([
      getLocale(),
      st.connection, Boolean(st.joining), st.problem, waitSec, Boolean(st.video),
      summary ? [summary.map, summary.phase, summary.accepting, summary.joinable, summary.humans, summary.maxPlayers, summary.botCount, summary.botDifficulty, summary.passwordRequired, summary.hostName] : null,
      room ? [room.map, room.phase, room.paused, room.botCount, room.botDifficulty, room.players] : null,
      lobby.guestDye, primary, skinName, moveKeysLabel(), swapKeysLabel(),
    ]);
    if (guestKey === lastGuestKey && guestStage.firstElementChild) return;
    lastGuestKey = guestKey;
    const focusSnap = captureFocus(guestStage);

    const coreStripHtml = `<div class="eq-guest-strip">
      <span><kbd>${esc(moveKeysLabel())}</kbd> ${esc(t('strip.move'))}</span><i>·</i>
      <span><kbd>${esc(t('hud.lmb'))}</kbd> ${esc(t('strip.fire'))}</span><i>·</i>
      <span><kbd>${esc(t('hud.rmb'))}</kbd> ${esc(t('strip.aim'))}</span><i>·</i>
      <span><kbd>${esc(swapKeysLabel())}</kbd> ${esc(t('strip.swap'))}</span>
    </div>`;

    // 1. Connecting skeleton (zero 2-room flash, zero "桌面房间")
    if (!room && !summary && st.connection !== 'closed') {
      guestStage.innerHTML = `<div class="eq-guest-card eq-glass" data-testid="guest-connecting">
        <div class="eq-guest-head">
          <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>${esc(t('app.brandSub'))}</span></div></div>
          <div class="eq-guest-head-right">${langToggleMarkup(true)}${lobbyUpdatesButton(true)}<span class="eq-pill-outline">${esc(t('guest.badgeJoin'))}</span></div>
        </div>
        <div class="eq-guest-skel">
          <div class="eq-wait-pulse"><i class="eq-dot-amber"></i><span>${esc(t('guest.connecting'))}</span></div>
          <div class="eq-skel-bar"></div>
          <div class="eq-skel-pair"><i></i><i></i></div>
          <p class="eq-muted-note">${esc(t('guest.connectingNote'))}</p>
        </div>
      </div>`;
      return;
    }

    // 2. Active GuestWaiting (joined while room is in menu or paused)
    if (room && (room.phase === 'menu' || room.paused)) {
      const selfPlayer = room.players.find((p) => p.id === st.id);
      const otherFriends = room.players.filter((p) => p.kind !== 'bot' && p.id !== room.hostId && p.id !== st.id);
      const hostPlayer = room.players.find((p) => p.id === room.hostId);
      const selfName = selfPlayer?.name || lobby.guestNick || displayActorName('玩家');
      const selfDye = selfPlayer?.appearance ?? lobby.guestDye;
      const renderBadge = st.video ? t('guest.hostRender') : t('guest.localRenderLowLat');

      guestStage.innerHTML = `<div class="eq-guest-card eq-guest-card-wide eq-glass" data-testid="guest-waiting-card">
        <div class="eq-wait-head">
          <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
          <div class="eq-wait-meta">
            <div class="eq-eyebrow">${esc(t('guest.joinedHost'))}</div>
            <strong>${esc(isEnglish() ? `${info.name} · ${info.code}` : `${info.name} · ${info.en}`)}</strong>
          </div>
          <div class="eq-guest-head-right">${langToggleMarkup(true)}${lobbyUpdatesButton(true)}<span class="eq-pill-outline">${esc(renderBadge)}</span></div>
        </div>
        <div class="eq-wait-pulse" data-testid="guest-waiting-status"><i class="eq-dot-live"></i><span>${esc(room.paused ? t('dg.hostPaused') : t('dg.waitStart'))}</span></div>
        <div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: displayActorName(hostPlayer?.name || '房主'),
          selfEntry: { name: selfName, hex: dyeHex(selfDye) },
          friends: otherFriends,
          botCount: room.botCount,
          botDifficulty: room.botDifficulty,
          passwordRequired: false,
        })}</div>
        ${room.phase === 'menu' ? `<div class="eq-wait-profile">
          <div class="eq-wait-profile-label">${esc(t('guest.waitProfileLabel'))}</div>
          <div class="eq-wait-profile-row">
            <input type="text" maxlength="24" class="eq-field" data-testid="guest-wait-nick" value="${esc(lobby.guestNick)}" placeholder="${esc(t('dg.waitNickPlaceholder'))}">
            ${renderDyeSwatches(lobby.guestDye, 'data-guest-dye', 'compact')}
          </div>
        </div>` : ''}
        <div class="eq-wait-foot">
          <div class="eq-wait-foot-left">
            <button type="button" class="eq-config-button" data-eq="wait-open-bp">${esc(t('dg.waitLoadout', { weapon: wOpt.name, skin: skinName }))}</button>
            <button type="button" class="eq-config-button" data-eq="wait-open-set">${esc(t('topbar.settings'))}</button>
          </div>
          <button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="lan-leave">${esc(t('dg.leaveRoom'))}</button>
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
      const title = disconnected ? t('guest.disconnected') : t('guest.closedTitle');
      const detail = disconnected
        ? (translateServerMessage(st.problem) || t('guest.disconnectedDetail'))
        : t('guest.closedDetail');
      guestStage.innerHTML = `<div class="eq-guest-card eq-glass" data-testid="guest-join-card" data-connection="${esc(st.connection || 'closed')}">
        <div class="eq-guest-head">
          <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>${esc(t('app.brandSub'))}</span></div></div>
          <div class="eq-guest-head-right">${langToggleMarkup(true)}${lobbyUpdatesButton(true)}<span class="eq-pill-danger">${esc(disconnected ? t('guest.pillDisconnected') : t('guest.pillClosed'))}</span></div>
        </div>
        <div class="eq-guest-recovery">
          <h2>${esc(title)}</h2>
          <p>${esc(detail)}</p>
          <div class="eq-guest-recovery-actions">
            <button type="button" class="eq-button eq-primary eq-btn-sm" data-testid="lan-retry"><span>${esc(t('guest.retry'))}</span></button>
            ${canSoloFallback ? `<button type="button" class="eq-config-button" data-testid="guest-fallback-solo">${esc(t('guest.soloFallback'))}</button>` : ''}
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
    const aiText = botCount > 0 ? t('guest.aiSummary', { count: botCount, diff: botDiffLabel }) : t('bot.countNone');
    const statusText = full ? t('guest.statusFull', { humans, max: maxPlayers }) : inMatch ? t('guest.statusInMatch') : t('guest.statusWaiting');
    const statusCls = full ? 'eq-pill-danger' : inMatch ? 'eq-pill-warn' : 'eq-pill-live';
    const problemText = translateServerMessage(st.problem);
    const errText = waitSec > 0 ? t('guest.rateLimit', { problem: problemText || t('guest.rateLimitFallback'), sec: waitSec }) : problemText;
    const joining = Boolean(st.joining);
    const submitDisabled = full || joining || waitSec > 0 || st.connection !== 'open';

    guestStage.innerHTML = `<form class="eq-guest-card eq-glass" data-testid="guest-join-card" data-eq="guest-join-form" data-connection="${esc(st.connection || 'open')}">
      <div class="eq-guest-head">
        <div class="eq-brand eq-brand-sm">${marker}<div><strong>EMBER QUAY</strong><span>${esc(t('app.brandSub'))}</span></div></div>
        <div class="eq-guest-head-right">${langToggleMarkup(true)}${lobbyUpdatesButton(true)}<span class="eq-pill-outline">${esc(t('guest.badgeJoin'))}</span></div>
      </div>
      <div class="eq-guest-context">
        <div class="eq-wait-thumb">${districtSvg(info.id)}</div>
        <div class="eq-guest-context-info">
          <div class="eq-guest-context-row">
            <strong>${esc(info.name)}</strong>
            <span class="${statusCls}">${esc(statusText)}</span>
          </div>
          <div class="eq-muted-note">${esc(t('guest.roomInfo', { host: displayActorName(summary?.hostName || '房主'), humans, max: maxPlayers, ai: aiText }))}</div>
        </div>
      </div>
      <div class="eq-cfg-field">
        <label for="eq-lan-name">${esc(t('guest.nickLabel'))}</label>
        <input id="eq-lan-name" type="text" maxlength="24" class="eq-field" data-testid="lan-name" value="${esc(lobby.guestNick)}" placeholder="${esc(t('dg.nickPlaceholder'))}" autocomplete="nickname" ${full || joining ? 'disabled' : ''}>
      </div>
      <div class="eq-cfg-field">
        <div class="eq-dye-head">
          <span>${esc(t('guest.dyeTitle'))}</span>
          <span class="eq-dye-selected"><i style="background:${dyeHex(lobby.guestDye)}"></i>${esc(t('dye.selected', { name: dyeName(lobby.guestDye) }))}</span>
        </div>
        ${renderDyeSwatches(lobby.guestDye, 'data-guest-dye', 'card')}
      </div>
      ${summary?.passwordRequired && !full ? `<div class="eq-cfg-field">
        <label for="eq-lan-password" class="eq-label-accent">${esc(t('dg.pwdLabel'))}</label>
        <input id="eq-lan-password" type="password" maxlength="128" class="eq-field" data-testid="lan-password" value="${esc(lobby.guestPassword)}" placeholder="${esc(t('dg.pwdPlaceholder'))}" autocomplete="off">
      </div>` : ''}
      ${errText ? `<p class="eq-inline-error eq-lan-error" role="alert">${esc(errText)}</p>` : `<p class="eq-inline-error eq-lan-error" role="alert" hidden></p>`}
      ${full ? `<div class="eq-guest-full-actions">
        <button type="button" class="eq-button eq-btn-full" disabled data-testid="lan-join">${esc(t('guest.fullButton', { humans, max: maxPlayers }))}</button>
        <div class="eq-guest-recovery-actions">
          <button type="button" class="eq-config-button" data-testid="lan-retry">${esc(t('guest.retry'))}</button>
          ${canSoloFallback ? `<button type="button" class="eq-config-button" data-testid="guest-fallback-solo">${esc(t('guest.soloFallback'))}</button>` : ''}
        </div>
      </div>` : `<button type="submit" class="eq-button eq-primary eq-btn-full" data-testid="lan-join" ${submitDisabled ? 'disabled' : ''}><span>${esc(joining ? t('guest.joining') : inMatch ? t('guest.joinInMatch') : t('guest.joinMatch'))}</span>${arrow}</button>`}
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
      ? `<i class="eq-dot-danger"></i>${esc(t('pause.badgeLive'))}`
      : esc(t('pause.badgePaused'));
    const curInfo = localizedDistrict(currentDistrict);
    setText(named('pause-map-label'), curInfo.name);
    setText(named('pause-desc'), liveMp
      ? t(touchModeEnabled ? 'pause.descLiveTouch' : 'pause.descLive')
      : t(touchModeEnabled ? 'pause.descPausedTouch' : 'pause.descPaused'));

    const copyBtn = test('pause-copy-invite');
    copyBtn.hidden = !isHost;
    if (isHost) {
      if (lobby.lanStatus.hosting) {
        syncCopyLabels();
      } else {
        copyBtn.innerHTML = `<span>${esc(t('lan.openInvite'))}</span><span class="eq-mono-accent">${esc(t('pause.playersCount', { count: 1 }))}</span>`;
      }
    }

    named('pause-map-fold').hidden = isGuest;
    named('pause-map-body').hidden = !lobby.pauseMapOpen;
    test('pause-map-toggle').innerHTML = `<span>${esc(t('pause.changeMap', { map: curInfo.name }))}</span><span>${lobby.pauseMapOpen ? '▴' : '▾'}</span>`;
    for (const btn of pauseMapButtons) {
      const id = btn.dataset.pauseMap;
      const sel = isHost ? id === lobby.pauseMapSelected : id === currentDistrict;
      btn.setAttribute('aria-pressed', String(sel));
      btn.disabled = isHost && id === currentDistrict;
      setText(btn.querySelector('span'), localizedDistrict(id).name);
    }
    const confirmMapBtn = test('room-confirm');
    const showConfirm = isHost && lobby.pauseMapOpen && lobby.pauseMapSelected && lobby.pauseMapSelected !== currentDistrict;
    confirmMapBtn.hidden = !showConfirm;
    if (showConfirm) {
      setText(confirmMapBtn, t('pause.confirmMap', { map: localizedDistrict(lobby.pauseMapSelected).name }));
    }

    const roomFold = named('pause-room-fold');
    roomFold.hidden = !isHost;
    const roomBody = named('pause-room-body');
    roomBody.hidden = !lobby.pauseCfgOpen;
    test('pause-room-toggle').innerHTML = `<span>${esc(t('pause.roomMgr'))}</span><span>${lobby.pauseCfgOpen ? '▴' : '▾'}</span>`;
    if (isHost && lobby.pauseCfgOpen) {
      const fc = onlineFriendsCount();
      const friends = (lobby.room?.players ?? []).filter((p) => p.kind !== 'bot' && p.id !== lobby.room.hostId);
      const pwdRequired = Boolean(lobby.room?.passwordRequired);
      roomBody.innerHTML = `<div class="eq-pause-room-mgr">
        <form class="eq-cfg-field" data-eq="pause-pwd-form">
          <label for="eq-pause-pwd">${esc(t('lan.pwdLabel'))}</label>
          <div class="eq-cfg-input-row">
            <input id="eq-pause-pwd" type="password" maxlength="128" placeholder="${esc(t('lan.pwdPlaceholder'))}" autocomplete="new-password" data-testid="pause-room-password">
            <button type="submit" class="eq-config-button" data-testid="pause-set-password">${esc(pwdRequired ? t('lan.pwdUpdate') : t('lan.pwdSave'))}</button>
            ${pwdRequired ? `<button type="button" class="eq-config-button eq-btn-danger-ghost" data-testid="pause-clear-password">${esc(t('lan.pwdClear'))}</button>` : ''}
          </div>
        </form>
        ${lobby.lanStatus.hosting && lobby.nics.length ? `<div class="eq-cfg-field">
          <label for="eq-pause-nic">${esc(t('lan.nicLabel'))}</label>
          <select id="eq-pause-nic" data-testid="pause-nic-select">${lobby.nics.map((nic) => `<option value="${esc(nic.address)}" ${nic.address === lobby.lanStatus.address ? 'selected' : ''}>${esc(formatNicLabel(nic))}</option>`).join('')}</select>
        </div>` : ''}
        ${friends.length ? `<div class="eq-roster-bar">${renderRosterHtml({
          hostLabel: t('lan.hostYou'),
          selfEntry: null,
          friends,
          botCount: lobby.room?.botCount ?? settings.botCount,
          botDifficulty: lobby.room?.botDifficulty ?? settings.botDifficulty,
          passwordRequired: false,
          allowKick: true,
        })}</div>` : ''}
        <div class="eq-cfg-foot">
          ${lobby.lanStatus.hosting
            ? `<button type="button" class="eq-config-button" data-testid="pause-close-invite">${esc(t('lan.closeInvite'))}</button>`
            : `<button type="button" class="eq-config-button" data-testid="pause-open-invite">${esc(t('lan.openInvite'))}</button>`}
          ${fc >= 1 ? `<button type="button" class="eq-btn-danger" data-testid="pause-disconnect">${esc(t('lan.disconnectAll', { count: fc }))}</button>` : ''}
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
    lastResultsDetails = details;
    const isHost = Boolean(roomSession?.view?.host);
    const isGuest = Boolean(roomSession && !isHost) || legacyLan;
    const isSolo = !roomSession && !legacyLan;
    const resPanel = find('[data-eq-panel="results"]');
    const picker = resPanel.querySelector('[data-eq="district"]');
    if (picker) picker.hidden = isGuest;
    setText(named('results-map-label'), localizedDistrict(currentDistrict).name);

    const ranked = rankedRows(details.rows ?? lastState?.rows ?? []);
    const index = ranked.findIndex((row) => row.isPlayer);
    const selfRow = ranked[index];
    setText(named('rank'), details.rank ?? (index === -1 ? '—' : `${index + 1} / ${ranked.length}`));
    setText(named('result-kills'), details.kills ?? selfRow?.kills ?? lastState?.kills ?? 0);
    setText(named('result-deaths'), details.deaths ?? selfRow?.deaths ?? lastState?.deaths ?? 0);

    const boardHost = named('results-board');
    if (ranked.length) {
      const showRole = Boolean(roomSession || legacyLan);
      boardHost.innerHTML = `<table class="eq-res-table"><thead><tr><th>${esc(t('hud.colRank'))}</th><th>${esc(t('hud.colPlayer'))}</th>${showRole ? `<th>${esc(t('hud.colRole'))}</th>` : ''}<th>${esc(t('hud.colKills'))}</th><th>${esc(t('hud.colDeaths'))}</th></tr></thead><tbody>
        ${ranked.map((row, i) => {
          const dispName = displayActorName(row.name);
          const nameCell = row.connected === false ? `${dispName}${t('hud.offlineSuffix')}` : dispName;
          return `<tr class="${row.isPlayer ? 'eq-player-row' : ''}"><td>${String(i + 1).padStart(2, '0')}</td><td>${esc(nameCell)}</td>${showRole ? `<td>${esc(displayRole(row.role ?? ''))}</td>` : ''}<td>${row.kills ?? 0}</td><td>${row.deaths ?? 0}</td></tr>`;
        }).join('')}
      </tbody></table>`;
    } else {
      boardHost.innerHTML = '';
    }

    named('results-guest-note').hidden = !isGuest;
    const replayBtn = test('replay');
    replayBtn.hidden = isGuest;
    setText(named('replay-lbl'), t('results.replay'));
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
        const lbl = i === idx ? t('rc.trying') : i < idx ? t('rc.tried') : t('rc.standby');
        return `<div class="eq-rc-step ${cls}"><span>${esc(t('rc.step', { n: i + 1, sec: (ms / 1000).toFixed(1) }))}</span><strong>${esc(lbl)}</strong></div>`;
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

  function showUndoBanner(text, { actionLabel = t('main.undoReopen'), seconds = 8, onAction } = {}) {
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

  function openConfirm({ title, body, keepLabel = t('confirm.keepLan'), confirmLabel = t('confirm.closeRoom'), onConfirm } = {}) {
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
    if (next) paintGyroVisualizerFrame();
  }

  function isSettingsOpen() {
    return settingsDrawer.dataset.open === 'true';
  }

  function closeActiveModal() {
    if (confirmDialog.open) {
      pendingConfirm = null;
      confirmDialog.close();
      return true;
    }
    if (webLanDialog.open) {
      webLanDialog.close();
      return true;
    }
    if (hudStudioDialog?.open) {
      hudStudioDialog.close();
      return true;
    }
    if (updatesDialog.open) {
      updatesDialog.close();
      return true;
    }
    if (bindingDialog.open) {
      if (editing) stopBinding();
      else bindingDialog.close();
      return true;
    }
    if (backpackDialog.open) {
      requestCloseBackpack();
      return true;
    }
    if (isSettingsOpen()) {
      openSettings(false);
      return true;
    }
    return false;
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
    if (nick) { lobby.dgNick = nick.value.trim() || defaultNickForLocale(); writeSavedDesktopNick(lobby.dgNick); }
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

  // Delegated EN/ZH toggle (top bar + guest cards) and Settings Language selector
  shell.addEventListener('click', (e) => {
    const langBtn = e.target.closest('[data-lang-pick]');
    if (!langBtn) return;
    setLocale(langBtn.dataset.langPick);
  });
  const languageSelect = test('language');
  if (languageSelect) {
    languageSelect.value = getLocale();
    languageSelect.addEventListener('change', () => {
      setLocale(languageSelect.value);
    });
  }

  function addScopeSway(dx = 0, dy = 0) {
    if (!scopeActive) return;
    if (Number.isFinite(dx)) scopeSwayX = clamp(scopeSwayX + dx * 0.012, -1, 1);
    if (Number.isFinite(dy)) scopeSwayY = clamp(scopeSwayY + dy * 0.012, -1, 1);
  }

  document.addEventListener('mousemove', (event) => {
    addScopeSway(event.movementX || 0, event.movementY || 0);
  }, { passive: true });

  function setDistrict(id) {
    const info = localizedDistrict(id);
    currentDistrict = shell.dataset.district = info.id;
    lastState = null;
    radarTime = -Infinity;
    setText(find('.eq-radar-label span'), info.radar);
    radar.setAttribute('aria-label', t('hud.radarAria', { name: info.radar.replace(/图$/, '') }));
    setText(find('.eq-radar-caption span'), `${info.code}·${info.number}`);
    chapter.innerHTML = `<span>${info.number}</span><i></i><span>${esc(info.chapter)}</span>`;
    setText(named('district-name'), info.name);
    setText(named('district-en'), isEnglish() ? `${info.code} // ${info.number}` : info.en);
    setText(named('solo-desc'), legacyLan ? t('solo.legacyDesc') : info.description);
    find('.eq-footer-id').innerHTML = `${esc(info.name)} <i></i> ${info.code} / ${info.number}`;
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
    onSettingsChange?.(settings);
  });
  const frameRate = test('frame-rate');
  function syncFrameRateOptions() {
    if (!frameRate) return;
    const supported = displayCaps.supportedHz;
    const rawMax = displayCaps.maxHz ?? (supported.length ? Math.max(...supported) : null);
    const effectiveMax = Number.isFinite(rawMax) && rawMax > 0 ? Math.round(rawMax) : null;
    const fullOpt = frameRate.querySelector('[value="full"]');
    if (fullOpt) {
      fullOpt.textContent = effectiveMax
        ? t('settings.fps.fullHz', { hz: Math.min(165, effectiveMax) })
        : t('settings.fps.full');
    }
    for (const val of FRAME_RATE_NUMERIC_OPTIONS) {
      const opt = frameRate.querySelector(`[value="${val}"]`);
      if (!opt) continue;
      const hz = Number(val);
      const baseLabel = t(`settings.fps.${val}`);
      const unsupported = effectiveMax !== null && hz > effectiveMax + 1;
      if (unsupported) {
        const isCurrent = settings.frameRate === val;
        opt.hidden = !isCurrent;
        opt.disabled = !isCurrent;
        opt.textContent = isCurrent
          ? `${baseLabel}${t('settings.fps.unsupportedTag', { maxHz: effectiveMax })}`
          : baseLabel;
      } else {
        opt.hidden = false;
        opt.disabled = false;
        opt.textContent = baseLabel;
      }
    }
    const halfOpt = frameRate.querySelector('[value="half"]');
    if (halfOpt) halfOpt.textContent = t('settings.fps.half');
    if ([...frameRate.options].some((o) => o.value === settings.frameRate)) {
      frameRate.value = settings.frameRate;
    } else {
      frameRate.value = 'full';
    }
  }
  function setDisplayCapabilities({ maxHz, supportedHz } = {}) {
    const cleanSupported = Array.isArray(supportedHz)
      ? supportedHz.map(Number).filter((hz) => Number.isFinite(hz) && hz >= 30 && hz <= 360).sort((a, b) => a - b)
      : [];
    const cleanMax = Number.isFinite(Number(maxHz)) && Number(maxHz) >= 30
      ? Number(maxHz)
      : (cleanSupported.length ? cleanSupported[cleanSupported.length - 1] : null);
    displayCaps.supportedHz = cleanSupported;
    displayCaps.maxHz = cleanMax;
    syncFrameRateOptions();
  }
  syncFrameRateOptions();
  frameRate.addEventListener('change', () => {
    settings.frameRate = frameRate.value;
    saveSettings(settings);
    syncFrameRateOptions();
    onSettingsChange?.(settings);
  });
  const killFx = test('kill-fx');
  killFx.value = settings.killFxQuality;
  killFx.addEventListener('change', () => {
    settings.killFxQuality = killFx.value;
    saveSettings(settings);
    onSettingsChange?.(settings);
  });
  const autoRezoom = test('auto-rezoom');
  autoRezoom.value = settings.autoRezoom ? 'on' : 'off';
  autoRezoom.addEventListener('change', () => {
    settings.autoRezoom = autoRezoom.value === 'on';
    saveSettings(settings);
    onSettingsChange?.(settings);
  });
  const autoOption = quality.querySelector('option[value="auto"]');
  function setAutoQuality(pick) {
    lastAutoQuality = pick ?? null;
    const nameKey = QUALITY_LABEL_KEY[pick];
    autoOption.textContent = nameKey ? t('settings.q.autoPick', { name: t(nameKey) }) : t('settings.q.auto');
  }
  const crosshairStyle = test('crosshair-style');
  const crosshairStyleKey = 'ember-quay.crosshair-style';
  try { if (localStorage.getItem(crosshairStyleKey) === 'dot') crosshairStyle.value = 'dot'; } catch {}
  cross.dataset.shape = crosshairStyle.value;
  crosshairStyle.addEventListener('change', () => {
    cross.dataset.shape = crosshairStyle.value;
    try { localStorage.setItem(crosshairStyleKey, crosshairStyle.value); } catch {}
  });
  for (const [testId, settingKey, handler, format] of [
    ['volume', 'volume', onVolume, (x) => `${Math.round(x * 100)}%`],
    ['sensitivity', 'sensitivity', onSensitivity, (x) => x.toFixed(2)],
    ['gyro-sensitivity', 'gyroSensitivity', null, (x) => x.toFixed(2)],
    ['touch-sensitivity', 'touchSensitivity', null, (x) => x.toFixed(2)],
  ]) {
    const slider = test(testId);
    if (!slider) continue;
    const output = slider.closest('label')?.querySelector('output');
    const paint = () => {
      const x = Number(slider.value);
      slider.style.setProperty('--eq-range', `${100 * (x - slider.min) / (slider.max - slider.min)}%`);
      if (output) output.value = format(x);
      return x;
    };
    slider.value = settings[settingKey];
    settings[settingKey] = paint();
    slider.addEventListener('input', () => {
      settings[settingKey] = paint();
      saveSettings(settings);
      handler?.(settings[settingKey]);
      onSettingsChange?.(settings);
    });
  }

  const gyroModeGroup = test('gyro-mode');
  const gyroModeButtons = [...shell.querySelectorAll('[data-gyro-mode]')];
  const gyroStatusEl = named('gyro-status');
  const gyroCalBtn = find('[data-action="gyro-calibrate"]');

  function paintGyroMode() {
    for (const btn of gyroModeButtons) {
      const active = btn.dataset.gyroMode === settings.gyroMode;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    }
  }

  function renderGyroStatus() {
    if (!gyroStatusEl && !gyroCalBtn) return;
    const st = lastGyroStatus;
    const mode = st.mode ?? settings.gyroMode;
    const pct = Math.round(clamp(Number(st.progress) || 0, 0, 1) * 100);
    if (gyroCalBtn) {
      gyroCalBtn.disabled = Boolean(st.calibrating);
      setText(gyroCalBtn, st.calibrating ? t('settings.gyroCalibrating', { percent: pct }) : t('settings.gyroCalibrate'));
    }
    if (!gyroStatusEl) return;
    if (st.calibrating) {
      gyroStatusEl.dataset.state = 'calibrating';
      setText(gyroStatusEl, t('settings.gyroStatus.calibrating', { percent: pct }));
      return;
    }
    if (mode === 'off') {
      gyroStatusEl.dataset.state = 'off';
      setText(gyroStatusEl, t('settings.gyroStatus.off'));
      return;
    }
    if (st.available) {
      const srcKey = st.source === 'native' ? 'settings.gyroStatus.native' : 'settings.gyroStatus.web';
      const modeKey = mode === 'ads' ? 'settings.gyroMode.ads' : 'settings.gyroMode.always';
      gyroStatusEl.dataset.state = st.source === 'native' ? 'native' : 'web';
      setText(gyroStatusEl, `${t(srcKey)} · ${t(modeKey)}`);
      return;
    }
    gyroStatusEl.dataset.state = 'unavailable';
    setText(gyroStatusEl, t('settings.gyroStatus.unavailable'));
  }

  function setGyroStatus(status = {}) {
    if (status && typeof status === 'object') {
      lastGyroStatus = { ...lastGyroStatus, ...status };
    }
    renderGyroStatus();
  }

  paintGyroMode();
  renderGyroStatus();
  for (const btn of gyroModeButtons) {
    btn.addEventListener('click', () => {
      const next = btn.dataset.gyroMode;
      if (!['off', 'ads', 'always'].includes(next) || next === settings.gyroMode) return;
      settings.gyroMode = next;
      lastGyroStatus.mode = next;
      saveSettings(settings);
      paintGyroMode();
      renderGyroStatus();
      onSettingsChange?.(settings);
    });
  }
  gyroCalBtn?.addEventListener('click', () => {
    onGyroCalibrate?.();
  });

  for (const [testId, settingKey] of [
    ['dynamic-resolution', 'dynamicResolution'],
    ['gyro-invert-y', 'gyroInvertY'],
    ['gyro-breath-focus', 'gyroBreathFocus'],
    ['kinetic-gestures', 'kineticGestures'],
    ['gyro-peek-lean', 'gyroPeekLean'],
    ['crouch-toggle', 'crouchToggle'],
    ['ads-toggle', 'adsToggle'],
    ['fire-drag-aim', 'fireDragAim'],
    ['floating-stick', 'floatingStick'],
    ['tactical-slide', 'tacticalSlide'],
    ['sniper-release-fire', 'sniperReleaseFire'],
    ['acoustic-compass', 'acousticCompass'],
    ['haptics', 'haptics'],
  ]) {
    const input = test(testId);
    if (!input) continue;
    input.checked = Boolean(settings[settingKey]);
    input.addEventListener('change', () => {
      settings[settingKey] = Boolean(input.checked);
      saveSettings(settings);
      onSettingsChange?.(settings);
    });
  }

  const audioProfileSelect = test('audio-profile');
  if (audioProfileSelect) {
    audioProfileSelect.value = settings.audioProfile;
    audioProfileSelect.addEventListener('change', () => {
      const next = audioProfileSelect.value;
      if (!['studio', 'speaker', 'earbuds'].includes(next)) return;
      settings.audioProfile = next;
      saveSettings(settings);
      onSettingsChange?.(settings);
    });
  }

  const hudPresetSelect = test('hud-preset');
  if (hudPresetSelect) {
    hudPresetSelect.value = settings.hudPreset;
    hudPresetSelect.addEventListener('change', () => {
      const next = hudPresetSelect.value;
      if (!Object.hasOwn(HUD_LAYOUT_PRESETS, next)) return;
      settings.hudPreset = next;
      saveSettings(settings);
      activeHudLayout = saveHudLayout(HUD_LAYOUT_PRESETS[next]);
      onHudLayoutChange?.(activeHudLayout);
      onSettingsChange?.(settings);
    });
  }

  // --- #8 Live Gyro Aim Visualizer (runs ONLY while Settings drawer is open!) ---
  const GYRO_VIS_TRAIL = 24;
  const gyroTrailX = new Float32Array(GYRO_VIS_TRAIL);
  const gyroTrailY = new Float32Array(GYRO_VIS_TRAIL);
  let gyroTrailHead = 0;
  let gyroTrailCount = 0;
  let lastGyroVisSample = {
    yawRate: 0,
    pitchRate: 0,
    rollRate: 0,
    breathFocus: 0,
    bias: null,
    calibrating: false,
    sensitivity: settings.gyroSensitivity,
  };
  let lastGyroReadoutText = '';
  let lastGyroReadoutAt = -Infinity;

  function paintGyroVisualizerFrame() {
    if (!gyroCanvas || !gyroCanvasCtx) return;
    const ctx = gyroCanvasCtx;
    const w = gyroCanvas.width || 280;
    const h = gyroCanvas.height || 92;
    const cx = w * 0.5;
    const cy = h * 0.44;
    const radius = Math.min(w * 0.34, h * 0.36);
    const s = lastGyroVisSample;
    const sens = Number.isFinite(s.sensitivity) ? clamp(s.sensitivity, 0.2, 3.0) : settings.gyroSensitivity;
    const scale = radius / Math.max(0.6, 2.2 / Math.sqrt(sens));

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070e17';
    ctx.fillRect(0, 0, w, h);

    // Reference crosshairs & outer scope ring
    ctx.strokeStyle = 'rgba(255, 244, 228, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - radius - 14, cy);
    ctx.lineTo(cx + radius + 14, cy);
    ctx.moveTo(cx, cy - radius - 4);
    ctx.lineTo(cx, cy + radius + 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner deadzone circle (emerald dashed)
    const dzRadius = Math.max(5, radius * 0.22);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(110, 240, 189, 0.52)';
    ctx.beginPath();
    ctx.arc(cx, cy, dzRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Breath-hold stabilization halo
    const breath = clamp(Number(s.breathFocus) || 0, 0, 1);
    if (breath > 0.02) {
      ctx.strokeStyle = `rgba(100, 243, 237, ${(0.28 + breath * 0.58).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, dzRadius + (radius - dzRadius) * (1 - breath * 0.65), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Recent motion trail
    if (gyroTrailCount > 1) {
      ctx.strokeStyle = 'rgba(244, 184, 114, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < gyroTrailCount; i += 1) {
        const idx = (gyroTrailHead - gyroTrailCount + i + GYRO_VIS_TRAIL) % GYRO_VIS_TRAIL;
        const px = cx + clamp(-gyroTrailX[idx] * scale, -radius, radius);
        const py = cy + clamp(-gyroTrailY[idx] * scale, -radius, radius);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Live reticle dot
    const dotX = cx + clamp(-(Number(s.yawRate) || 0) * scale, -radius, radius);
    const dotY = cy + clamp(-(Number(s.pitchRate) || 0) * scale, -radius, radius);
    ctx.fillStyle = s.calibrating ? '#fbbf24' : breath > 0.2 ? '#64f3ed' : '#ffbf7a';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Bottom horizontal roll tilt bar (informational gauge for peek-lean / wrist-flick)
    const barW = Math.min(w - 28, 176);
    const barX = cx - barW * 0.5;
    const barY = h - 11;
    ctx.fillStyle = 'rgba(255, 244, 228, 0.14)';
    ctx.fillRect(barX, barY, barW, 4);
    const rollNorm = clamp((Number(s.rollRate) || 0) / 4.0, -1, 1);
    const fillW = Math.abs(rollNorm) * (barW * 0.5);
    ctx.fillStyle = Math.abs(rollNorm) >= 0.78 ? '#ff7778' : '#64f3ed';
    ctx.fillRect(rollNorm >= 0 ? cx : cx - fillW, barY, fillW, 4);
    ctx.fillStyle = 'rgba(255, 244, 228, 0.55)';
    ctx.fillRect(cx - 0.5, barY - 2, 1, 8);
  }

  function updateGyroVisualizer(sample = {}) {
    if (!isSettingsOpen() || !gyroCanvas || !gyroCanvasCtx) return;
    if (!sample || typeof sample !== 'object') return;
    const yawRate = Number.isFinite(sample.yawRate) ? sample.yawRate : 0;
    const pitchRate = Number.isFinite(sample.pitchRate) ? sample.pitchRate : 0;
    const rollRate = Number.isFinite(sample.rollRate) ? sample.rollRate : 0;
    const breathFocus = Number.isFinite(sample.breathFocus) ? clamp(sample.breathFocus, 0, 1) : 0;
    lastGyroVisSample = {
      yawRate,
      pitchRate,
      rollRate,
      breathFocus,
      bias: sample.bias && typeof sample.bias === 'object' ? sample.bias : lastGyroVisSample.bias,
      calibrating: Boolean(sample.calibrating),
      sensitivity: Number.isFinite(sample.sensitivity) ? sample.sensitivity : settings.gyroSensitivity,
    };
    gyroTrailX[gyroTrailHead] = yawRate;
    gyroTrailY[gyroTrailHead] = pitchRate;
    gyroTrailHead = (gyroTrailHead + 1) % GYRO_VIS_TRAIL;
    if (gyroTrailCount < GYRO_VIS_TRAIL) gyroTrailCount += 1;

    paintGyroVisualizerFrame();

    const now = performance.now();
    if (gyroVisReadout && now - lastGyroReadoutAt >= 100) {
      lastGyroReadoutAt = now;
      let nextText;
      if (breathFocus > 0.05) {
        nextText = t('settings.gyroVisualizerBreath', { pct: Math.round(breathFocus * 100) });
      } else if (lastGyroVisSample.bias) {
        const bx = Number(lastGyroVisSample.bias.x ?? lastGyroVisSample.bias.yaw ?? 0).toFixed(3);
        const by = Number(lastGyroVisSample.bias.y ?? lastGyroVisSample.bias.pitch ?? 0).toFixed(3);
        nextText = t('settings.gyroVisualizerBias', { bx, by });
      } else {
        nextText = `${yawRate.toFixed(2)} / ${pitchRate.toFixed(2)} rad/s`;
      }
      if (nextText !== lastGyroReadoutText) {
        lastGyroReadoutText = nextText;
        setText(gyroVisReadout, nextText);
      }
    }
  }

  // --- #7 Interactive HUD Layout Studio ---
  const HUD_STAGE_BASE = Object.freeze({
    stick: { x: 13, y: 69 },
    fire: { x: 84, y: 71 },
    aim: { x: 69, y: 72 },
    heavy: { x: 69, y: 56 },
    reload: { x: 69, y: 40 },
    crouch: { x: 79, y: 40 },
    jump: { x: 89, y: 40 },
    weapons: { x: 50, y: 88 },
    pause: { x: 89, y: 12 },
  });
  const studioPresetBtns = [...hudStudioDialog.querySelectorAll('[data-studio-preset]')];
  const studioTokenEls = [...hudStudioDialog.querySelectorAll('[data-studio-ctrl]')];
  const studioStageEl = named('hud-studio-stage');
  const studioSelectedEl = named('hud-studio-selected');
  const studioScaleInput = named('hud-scale-input');
  const studioScaleVal = named('hud-scale-val');
  const studioOpacityInput = named('hud-opacity-input');
  const studioOpacityVal = named('hud-opacity-val');
  const studioCodeInput = named('hud-layout-code');
  const studioStatusEl = named('hud-studio-status');
  let draftHudLayout = sanitizeHudLayout(activeHudLayout);
  let selectedHudCtrl = 'fire';
  let studioDrag = null;

  function setStudioStatus(text, isError = false) {
    if (!studioStatusEl) return;
    setText(studioStatusEl, text);
    studioStatusEl.classList.toggle('is-error', Boolean(isError));
  }

  function paintHudStudio() {
    if (!hudStudioDialog) return;
    for (const btn of studioPresetBtns) {
      const active = btn.dataset.studioPreset === draftHudLayout.preset;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    }
    for (const token of studioTokenEls) {
      const id = token.dataset.studioCtrl;
      const base = HUD_STAGE_BASE[id] ?? { x: 50, y: 50 };
      const c = draftHudLayout.controls[id] ?? { dx: 0, dy: 0, scale: 1, opacity: 1 };
      const leftPct = clamp(base.x + c.dx * 100, 6, 94);
      const topPct = clamp(base.y + c.dy * 100, 9, 91);
      token.style.left = `${leftPct.toFixed(2)}%`;
      token.style.top = `${topPct.toFixed(2)}%`;
      token.style.setProperty('--eq-token-scale', c.scale.toFixed(3));
      token.style.opacity = c.opacity.toFixed(3);
      const sel = id === selectedHudCtrl;
      token.classList.toggle('is-selected', sel);
      token.setAttribute('aria-pressed', String(sel));
    }
    const selCtrl = draftHudLayout.controls[selectedHudCtrl] ?? { dx: 0, dy: 0, scale: 1, opacity: 1 };
    setText(studioSelectedEl, t('hudStudio.selected', { name: t(`hudStudio.ctrl.${selectedHudCtrl}`) }));
    if (studioScaleInput) {
      studioScaleInput.value = selCtrl.scale.toFixed(2);
      studioScaleInput.style.setProperty('--eq-range', `${((selCtrl.scale - 0.8) / 0.6) * 100}%`);
    }
    if (studioScaleVal) studioScaleVal.value = `${Math.round(selCtrl.scale * 100)}%`;
    if (studioOpacityInput) {
      studioOpacityInput.value = selCtrl.opacity.toFixed(2);
      studioOpacityInput.style.setProperty('--eq-range', `${((selCtrl.opacity - 0.35) / 0.65) * 100}%`);
    }
    if (studioOpacityVal) studioOpacityVal.value = `${Math.round(selCtrl.opacity * 100)}%`;
    if (studioCodeInput && document.activeElement !== studioCodeInput) {
      studioCodeInput.value = encodeHudLayoutCode(draftHudLayout);
    }
  }

  function setHudLayout(layout) {
    activeHudLayout = sanitizeHudLayout(layout);
    draftHudLayout = sanitizeHudLayout(activeHudLayout);
    if (settings.hudPreset !== activeHudLayout.preset) {
      settings.hudPreset = activeHudLayout.preset;
      if (hudPresetSelect) hudPresetSelect.value = settings.hudPreset;
    }
    if (hudStudioDialog?.open) paintHudStudio();
  }

  function openHudStudio(layout) {
    openSettings(false);
    draftHudLayout = sanitizeHudLayout(layout ?? activeHudLayout);
    setStudioStatus('');
    paintHudStudio();
    if (!hudStudioDialog.open) hudStudioDialog.showModal();
  }

  named('open-hud-studio')?.addEventListener('click', () => openHudStudio());
  named('hud-studio-close')?.addEventListener('click', () => hudStudioDialog.close());

  for (const btn of studioPresetBtns) {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.studioPreset;
      if (!Object.hasOwn(HUD_LAYOUT_PRESETS, preset)) return;
      draftHudLayout = sanitizeHudLayout(HUD_LAYOUT_PRESETS[preset]);
      setStudioStatus('');
      paintHudStudio();
    });
  }

  for (const token of studioTokenEls) {
    token.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const id = token.dataset.studioCtrl;
      selectedHudCtrl = id;
      const rect = studioStageEl?.getBoundingClientRect();
      if (rect && rect.width > 1 && rect.height > 1) {
        const cur = draftHudLayout.controls[id];
        studioDrag = {
          id,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origDx: cur.dx,
          origDy: cur.dy,
          stageW: rect.width,
          stageH: rect.height,
        };
        try { token.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      }
      paintHudStudio();
    });
    token.addEventListener('pointermove', (e) => {
      if (!studioDrag || e.pointerId !== studioDrag.pointerId) return;
      e.preventDefault();
      const ddx = (e.clientX - studioDrag.startX) / studioDrag.stageW;
      const ddy = (e.clientY - studioDrag.startY) / studioDrag.stageH;
      const base = HUD_STAGE_BASE[studioDrag.id] ?? { x: 50, y: 50 };
      const minDx = Math.max(-0.75, (6 - base.x) / 100);
      const maxDx = Math.min(0.75, (94 - base.x) / 100);
      const minDy = Math.max(-0.75, (9 - base.y) / 100);
      const maxDy = Math.min(0.75, (91 - base.y) / 100);
      draftHudLayout.controls[studioDrag.id].dx = clamp(studioDrag.origDx + ddx, minDx, maxDx);
      draftHudLayout.controls[studioDrag.id].dy = clamp(studioDrag.origDy + ddy, minDy, maxDy);
      paintHudStudio();
    });
    const endStudioDrag = (e) => {
      if (!studioDrag || e.pointerId !== studioDrag.pointerId) return;
      studioDrag = null;
      try {
        if (token.hasPointerCapture?.(e.pointerId)) token.releasePointerCapture(e.pointerId);
      } catch { /* ignore */ }
    };
    token.addEventListener('pointerup', endStudioDrag);
    token.addEventListener('pointercancel', endStudioDrag);
  }

  studioScaleInput?.addEventListener('input', () => {
    const val = clamp(Number(studioScaleInput.value) || 1, 0.8, 1.4);
    draftHudLayout.controls[selectedHudCtrl].scale = val;
    paintHudStudio();
  });
  studioOpacityInput?.addEventListener('input', () => {
    const val = clamp(Number(studioOpacityInput.value) || 1, 0.35, 1.0);
    draftHudLayout.controls[selectedHudCtrl].opacity = val;
    paintHudStudio();
  });

  named('hud-code-copy')?.addEventListener('click', () => {
    const code = encodeHudLayoutCode(draftHudLayout);
    if (studioCodeInput) studioCodeInput.value = code;
    navigator.clipboard?.writeText?.(code).catch(() => {});
    setStudioStatus(t('hudStudio.copiedCode'), false);
  });

  named('hud-code-import')?.addEventListener('click', () => {
    const rawCode = String(studioCodeInput?.value ?? '').trim();
    const decoded = decodeHudLayoutCode(rawCode);
    if (!decoded) {
      setStudioStatus(t('hudStudio.importInvalid'), true);
      return;
    }
    draftHudLayout = sanitizeHudLayout(decoded);
    paintHudStudio();
    setStudioStatus(t('hudStudio.importSuccess'), false);
  });

  named('hud-studio-reset')?.addEventListener('click', () => {
    const preset = Object.hasOwn(HUD_LAYOUT_PRESETS, draftHudLayout.preset) ? draftHudLayout.preset : '2-finger';
    draftHudLayout = sanitizeHudLayout(HUD_LAYOUT_PRESETS[preset]);
    setStudioStatus('');
    paintHudStudio();
  });

  named('hud-studio-apply')?.addEventListener('click', () => {
    activeHudLayout = saveHudLayout(draftHudLayout);
    settings.hudPreset = activeHudLayout.preset;
    if (hudPresetSelect) hudPresetSelect.value = settings.hudPreset;
    saveSettings(settings);
    onHudLayoutChange?.(activeHudLayout);
    onSettingsChange?.(settings);
    hudStudioDialog.close();
  });

  // --- #3 360° Acoustic Combat Compass (dirty-checked pooled 6-arc SVG) ---
  let lastCompassVisible = false;
  const lastCompassArcKeys = new Array(compassArcEls.length).fill('');

  function updateAcousticCompass(arcs, enabled = true) {
    if (!acousticCompassEl) return;
    const validList = enabled && Array.isArray(arcs) ? arcs : null;
    const count = validList ? Math.min(validList.length, compassArcEls.length) : 0;
    const shouldShow = count > 0;
    if (shouldShow !== lastCompassVisible) {
      lastCompassVisible = shouldShow;
      acousticCompassEl.hidden = !shouldShow;
    }
    if (!shouldShow) return;

    const R = 82;
    for (let i = 0; i < compassArcEls.length; i += 1) {
      const pathEl = compassArcEls[i];
      if (i >= count) {
        if (lastCompassArcKeys[i] !== 'off') {
          lastCompassArcKeys[i] = 'off';
          pathEl.hidden = true;
        }
        continue;
      }
      const arc = validList[i];
      if (!arc || !Number.isFinite(arc.bearingRad)) {
        if (lastCompassArcKeys[i] !== 'off') {
          lastCompassArcKeys[i] = 'off';
          pathEl.hidden = true;
        }
        continue;
      }
      const kind = arc.kind === 'gunshot' || arc.kind === 'reload' ? arc.kind : 'footstep';
      const qBearing = Math.round(arc.bearingRad * 50) / 50;
      const qHalfSpan = Math.round(clamp((Number(arc.width) || 0.44) * 0.5, 0.12, 0.6) * 50) / 50;
      const qOpacity = Math.round(clamp(Number(arc.opacity) || 0, 0.06, 0.78) * 50) / 50;
      const arcKey = `${kind}|${qBearing}|${qHalfSpan}|${qOpacity}`;
      if (arcKey === lastCompassArcKeys[i]) continue;
      lastCompassArcKeys[i] = arcKey;

      const a0 = qBearing - qHalfSpan;
      const a1 = qBearing + qHalfSpan;
      const x0 = R * Math.sin(a0);
      const y0 = -R * Math.cos(a0);
      const x1 = R * Math.sin(a1);
      const y1 = -R * Math.cos(a1);
      pathEl.setAttribute('d', `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`);
      pathEl.dataset.kind = kind;
      pathEl.style.opacity = String(qOpacity);
      pathEl.hidden = false;
    }
  }

  // --- #6 Diegetic Barrel-Heat / Tap-Beat & Breath-Focus HUD Hooks (zero-flash, dirty-checked) ---
  let lastDynHeat = -1;
  let lastDynBreath = -1;
  let lastDynTapReady = null;
  let lastDynSliding = null;
  let lastDynPeek = 'none';
  let lastDynStreakTier = 'none';

  function updateCombatDynamics(dyn = {}) {
    if (!dyn || typeof dyn !== 'object') return;
    if (dyn.heat !== undefined) {
      const qHeat = Math.round(clamp(Number(dyn.heat) || 0, 0, 1) * 40) / 40;
      if (qHeat !== lastDynHeat) {
        lastDynHeat = qHeat;
        cross.style.setProperty('--eq-barrel-heat', String(qHeat));
      }
    }
    if (dyn.breathFocus !== undefined) {
      const qBreath = Math.round(clamp(Number(dyn.breathFocus) || 0, 0, 1) * 40) / 40;
      if (qBreath !== lastDynBreath) {
        lastDynBreath = qBreath;
        cross.style.setProperty('--eq-breath-focus', String(qBreath));
        cross.classList.toggle('is-breath-focused', qBreath > 0.15);
      }
    }
    if (dyn.tapReady !== undefined) {
      const ready = Boolean(dyn.tapReady);
      if (ready !== lastDynTapReady) {
        lastDynTapReady = ready;
        cross.dataset.tapReady = ready ? 'true' : 'false';
      }
    }
    if (dyn.sliding !== undefined) {
      const isSlide = Boolean(dyn.sliding);
      if (isSlide !== lastDynSliding) {
        lastDynSliding = isSlide;
        hud.classList.toggle('is-sliding', isSlide);
      }
    }
    if (dyn.peekOffset !== undefined) {
      const off = Number(dyn.peekOffset) || 0;
      const nextPeek = off > 0.04 ? 'right' : off < -0.04 ? 'left' : 'none';
      if (nextPeek !== lastDynPeek) {
        lastDynPeek = nextPeek;
        hud.dataset.peek = nextPeek;
      }
    }
    if (dyn.streakTier !== undefined) {
      const tier = typeof dyn.streakTier === 'string' && dyn.streakTier ? dyn.streakTier : 'none';
      if (tier !== lastDynStreakTier) {
        lastDynStreakTier = tier;
        cross.dataset.streakTier = tier;
      }
    }
  }

  // --- #12a Tactical Ping Projected Badges (dirty-checked 3-slot pool) ---
  let lastPingsVisible = false;
  const lastPingKeys = new Array(tacticalPingEls.length).fill('');

  function updateTacticalPings(projectedPings = []) {
    if (!tacticalPingsEl) return;
    const list = Array.isArray(projectedPings) ? projectedPings : [];
    let visibleCount = 0;
    for (let i = 0; i < tacticalPingEls.length; i += 1) {
      const el = tacticalPingEls[i];
      const item = list[i];
      const ok = item && item.visible !== false && Number.isFinite(item.x) && Number.isFinite(item.y)
        && (item.lifeRatio === undefined || item.lifeRatio > 0.01);
      if (!ok) {
        if (lastPingKeys[i] !== 'off') {
          lastPingKeys[i] = 'off';
          el.hidden = true;
        }
        continue;
      }
      visibleCount += 1;
      const isNormalized = item.unit !== 'px' && item.x >= -0.2 && item.x <= 1.2 && item.y >= -0.2 && item.y <= 1.2;
      const leftStr = isNormalized
        ? `${clamp(item.x * 100, 4, 96).toFixed(1)}%`
        : `${Math.round(item.x)}px`;
      const topStr = isNormalized
        ? `${clamp(item.y * 100, 6, 94).toFixed(1)}%`
        : `${Math.round(item.y)}px`;
      const dist = Number.isFinite(item.distance) ? `${Math.max(1, Math.round(item.distance))}m` : '';
      const kind = item.kind === 'enemy' ? 'enemy' : 'spot';
      const qOp = Math.round(clamp(Number(item.lifeRatio ?? 1), 0.15, 0.92) * 25) / 25;
      const key = `${leftStr}|${topStr}|${dist}|${kind}|${qOp}`;
      if (key === lastPingKeys[i]) continue;
      lastPingKeys[i] = key;
      el.style.left = leftStr;
      el.style.top = topStr;
      el.style.opacity = String(qOp);
      el.dataset.kind = kind;
      setText(el.querySelector('.eq-ping-dist'), dist);
      el.hidden = false;
    }
    const shouldShow = visibleCount > 0;
    if (shouldShow !== lastPingsVisible) {
      lastPingsVisible = shouldShow;
      tacticalPingsEl.hidden = !shouldShow;
    }
  }

  // --- #10 Match Performance Passport on Results Screen ---
  let lastPerfPassport = null;
  let lastPassportApplied = false;

  function resolvePassportAdviceText(adviceKey) {
    if (typeof adviceKey === 'string' && adviceKey.length > 0) {
      const direct = t(adviceKey);
      if (direct !== adviceKey) return direct;
      if (/thermal.*severe/i.test(adviceKey)) return t('passport.advice.thermalSevere');
      if (/thermal/i.test(adviceKey)) return t('passport.advice.thermalModerate');
      if (/quality|lower/i.test(adviceKey)) return t('passport.advice.lowerQuality');
      if (/drs|balance/i.test(adviceKey)) return t('passport.advice.enableDrsBalance');
      if (/nodata|short/i.test(adviceKey)) return t('passport.advice.nodata');
    }
    return t('passport.advice.optimal');
  }

  function isActionablePassportAdvice(adviceKey) {
    if (typeof adviceKey !== 'string' || !adviceKey) return false;
    return !/(?:optimal|nodata)/i.test(adviceKey);
  }

  function renderPerfPassport() {
    if (!perfPassportEl) return;
    const s = lastPerfPassport;
    if (!s || !Number.isFinite(s.frames) || s.frames <= 0) {
      perfPassportEl.hidden = true;
      return;
    }
    perfPassportEl.hidden = false;
    const grade = ['S+', 'S', 'A', 'B', 'C'].includes(s.grade) ? s.grade : 'B';
    const gradeEl = named('passport-grade');
    if (gradeEl) {
      gradeEl.dataset.grade = grade;
      setText(gradeEl, grade);
    }
    setText(named('passport-advice'), resolvePassportAdviceText(s.adviceKey));
    setText(named('pp-val-avg'), Number.isFinite(s.avgFps) ? `${Math.round(s.avgFps)} FPS` : '—');
    setText(named('pp-val-low1'), Number.isFinite(s.low1Fps) ? `${Math.round(s.low1Fps)} FPS` : '—');
    setText(named('pp-val-low01'), Number.isFinite(s.low01Fps) ? `${Math.round(s.low01Fps)} FPS` : '—');
    setText(named('pp-val-p95'), Number.isFinite(s.p95Ms) ? `${Number(s.p95Ms).toFixed(1)} ms` : '—');
    setText(named('pp-val-drs'), Number.isFinite(s.avgDrsPct) ? `${Math.round(s.avgDrsPct)}%` : '—');
    setText(named('pp-val-hold'), Number.isFinite(s.hzHoldPct) ? `${Math.round(s.hzHoldPct)}%` : '—');
    setText(named('pp-val-gyro'), Number.isFinite(s.gyroHz) && s.gyroHz > 0 ? `${Math.round(s.gyroHz)} Hz` : '—');
    const thermalLvl = clamp(Math.floor(Number(s.peakThermal) || 0), 0, 3);
    setText(named('pp-val-thermal'), t(`passport.thermal.${thermalLvl}`));

    const applyBtn = named('passport-apply-btn');
    if (applyBtn) {
      const actionable = isActionablePassportAdvice(s.adviceKey);
      applyBtn.hidden = !actionable;
      applyBtn.disabled = lastPassportApplied;
      setText(applyBtn, lastPassportApplied ? t('passport.appliedAdvice') : t('passport.applyAdvice'));
    }
  }

  function setPerfPassport(summary) {
    lastPassportApplied = false;
    if (!summary || typeof summary !== 'object' || !Number.isFinite(summary.frames) || summary.frames <= 0) {
      lastPerfPassport = null;
      if (perfPassportEl) perfPassportEl.hidden = true;
      return;
    }
    lastPerfPassport = { ...summary };
    renderPerfPassport();
  }

  named('passport-apply-btn')?.addEventListener('click', () => {
    if (!lastPerfPassport || lastPassportApplied) return;
    lastPassportApplied = true;
    renderPerfPassport();
    onApplyPerfAdvice?.(lastPerfPassport.adviceKey, lastPerfPassport);
  });

  named('passport-copy-btn')?.addEventListener('click', () => {
    const s = lastPerfPassport;
    if (!s) return;
    const summaryText = [
      `EmberQuay Passport [${s.grade}]`,
      `Avg ${Math.round(s.avgFps ?? 0)} FPS`,
      `1% ${Math.round(s.low1Fps ?? 0)}`,
      `0.1% ${Math.round(s.low01Fps ?? 0)}`,
      `P95 ${Number(s.p95Ms ?? 0).toFixed(1)}ms`,
      `DRS ${Math.round(s.avgDrsPct ?? 100)}%`,
      `Hold ${Math.round(s.hzHoldPct ?? 0)}%`,
      s.gyroHz > 0 ? `Gyro ${Math.round(s.gyroHz)}Hz` : null,
    ].filter(Boolean).join(' · ');
    navigator.clipboard?.writeText?.(summaryText).catch(() => {});
    const copyBtn = named('passport-copy-btn');
    if (copyBtn) {
      setText(copyBtn, t('passport.copiedSummary'));
      setTimeout(() => setText(copyBtn, t('passport.copySummary')), 1800);
    }
  });

  // --- #12b Low-Battery 1-Tap Lite 60Hz Banner ---
  let batteryState = { batteryPct: 100, charging: true };
  let batteryDismissed = false;

  function renderBatteryBanner() {
    if (!batteryBanner) return;
    const pct = batteryState.batteryPct;
    const show = !batteryDismissed && Number.isFinite(pct) && pct >= 0 && pct <= 15 && !batteryState.charging;
    batteryBanner.hidden = !show;
    if (show) {
      setText(named('battery-text'), t('hud.lowBattery', { pct: Math.round(pct) }));
    }
  }

  function setBatteryState(info = {}) {
    if (!info || typeof info !== 'object') return;
    const rawPct = info.batteryPct !== undefined ? info.batteryPct : info.pct;
    const pct = Number(rawPct);
    if (!Number.isFinite(pct)) return;
    const charging = Boolean(info.charging);
    batteryState = { batteryPct: clamp(pct, 0, 100), charging };
    if (charging || batteryState.batteryPct > 18) {
      batteryDismissed = false;
    }
    renderBatteryBanner();
  }

  named('battery-saver-btn')?.addEventListener('click', () => {
    batteryDismissed = true;
    renderBatteryBanner();
    onBatterySaver?.();
  });

  named('battery-dismiss')?.addEventListener('click', () => {
    batteryDismissed = true;
    renderBatteryBanner();
  });

  function paintBindings() {
    lastWeaponStateKey = '';
    for (const node of shell.querySelectorAll('[data-bindings]')) {
      const actions = node.dataset.bindings.split(' ');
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
    swapBinding.hidden = !conflict?.canSwap;
    bindingStatus.classList.toggle('is-warning', Boolean(conflict));
    if (conflict) {
      setText(bindingStatus, t('bind.conflict', { key: keyLabel(conflict.code), action: bindingLabel(conflict.other) }));
    } else if (editing) {
      setText(bindingStatus, t('bind.prompt', { action: bindingLabel(editing) }));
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
    if (!conflict?.canSwap) return;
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
    const result = resolveBindingEdit(settings.bindings, editing, event.code);
    if (!result.ok && result.reason === 'invalid') {
      conflict = null;
      paintBindings();
      bindingStatus.classList.add('is-warning');
      setText(bindingStatus, t('bind.invalid'));
      return;
    }
    if (!result.ok && result.reason === 'conflict') {
      conflict = { action: editing, other: result.other, code: event.code, canSwap: result.canSwap };
      paintBindings();
      return;
    }
    settings.bindings[editing] = event.code;
    saveSettings(settings);
    stopBinding();
  }, true);

  // Close settings drawer on Escape when open outside dialogs
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && settingsDrawer.dataset.open === 'true' && !bindingDialog.open && !backpackDialog.open && !confirmDialog.open && !updatesDialog.open) {
      event.preventDefault();
      openSettings(false);
    }
  });

  function clearKillBadgeMotion() {
    killBadgeEngine.clearMotion();
  }

  function resetKillBadge() {
    killBadgeEngine.reset();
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
    setText(sidearmName, localizedStyleMeta('pistol', styles.pistol).name);
    pistolArmoryLink.setAttribute('href', `./armory.html?category=pistol&view=orbit&pistol=${styles.pistol}`);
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
    lastWeaponKey = '';
    Object.assign(styles, saveStyles(next));
    scopeOverlay.setStyle(styles.sniper);
    paintStyles();
    onStyles?.({ ...styles });
  }
  function syncStylesFromStorage() {
    const loaded = loadStyles();
    const changed = Object.keys(loaded).some((k) => styles[k] !== loaded[k]);
    if (!changed) return false;
    lastWeaponKey = '';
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
        ? t('bp.descLive')
        : t('bp.desc'));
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
    const signature = JSON.stringify([getLocale(), hasLanCols, ranked.map((row) => [row.name, row.kills, row.deaths, row.isPlayer, row.role, row.connected])]);
    if (signature === boardKey) return;
    boardKey = signature;
    tbody.replaceChildren(...ranked.map((row, i) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('eq-player-row', Boolean(row.isPlayer));
      const disp = displayActorName(row.name);
      const name = row.connected === false ? `${disp}${t('hud.offlineSuffix')}` : disp;
      for (const value of [String(i + 1).padStart(2, '0'), name, ...(hasLanCols ? [displayRole(row.role)] : []), row.kills ?? 0, row.deaths ?? 0]) {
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
    quality.querySelector('[value="fast"]').textContent = t('settings.q.fast');
    setText(named('quality-label'), t('settings.quality'));
    quality.value = settings.quality;
  }

  function localRendering() {
    quality.querySelector('[value="stream"]')?.remove();
    for (const option of quality.options) option.hidden = false;
    quality.querySelector('[value="fast"]').textContent = t('settings.q.fast');
    setText(named('quality-label'), t('settings.quality'));
    // This session's video fallback must not overwrite the solo preset.
    quality.value = 'fast';
  }

  function syncQualityLabels() {
    setAutoQuality(lastAutoQuality);
    const optUltra3k = quality.querySelector('[value="ultra3k"]');
    const optUltra = quality.querySelector('[value="ultra"]');
    const optHigh = quality.querySelector('[value="high"]');
    const optBalanced = quality.querySelector('[value="balanced"]');
    const optFast = quality.querySelector('[value="fast"]');
    const optLite = quality.querySelector('[value="lite"]');
    const optStream = quality.querySelector('[value="stream"]');
    if (optUltra3k) optUltra3k.textContent = t('settings.q.ultra3k');
    if (optUltra) optUltra.textContent = t('settings.q.ultra');
    if (optHigh) optHigh.textContent = t('settings.q.high');
    if (optBalanced) optBalanced.textContent = t('settings.q.balanced');
    if (optLite) optLite.textContent = t('settings.q.lite');
    if (optStream) {
      optStream.textContent = t('guest.hostRender');
      if (optFast) optFast.textContent = t('guest.localRenderLowLat');
      setText(named('quality-label'), t('settings.renderMode'));
    } else {
      if (optFast) optFast.textContent = t('settings.q.fast');
      setText(named('quality-label'), t('settings.quality'));
    }
  }

  function paintPerfTelemetry(force = false) {
    const now = performance.now();
    if (!force && now - lastTelemetryPaintAt < 450) return;
    lastTelemetryPaintAt = now;

    const fpsVal = Math.max(0, Math.round(Number.isFinite(perfTelemetry.fps) ? perfTelemetry.fps : 0));
    const hzVal = Number.isFinite(perfTelemetry.targetHz) && perfTelemetry.targetHz > 0
      ? Math.round(perfTelemetry.targetHz)
      : 0;
    const drsScale = Number.isFinite(perfTelemetry.drsScale) && perfTelemetry.drsScale > 0
      ? clamp(perfTelemetry.drsScale, 0.1, 1.0)
      : 1.0;
    const drsPct = Math.round(drsScale * 100);
    const qualityId = perfTelemetry.quality;
    const tierCode = QUALITY_BADGE[qualityId] ?? '';
    const thermal = Number.isFinite(perfTelemetry.thermalStatus) ? perfTelemetry.thermalStatus : 0;

    const nextFpsText = String(fpsVal);
    const nextUnitText = hzVal > 0 ? `/${hzVal}Hz` : ' FPS';
    const metaParts = [];
    if (drsPct > 0) metaParts.push(`${drsPct}%`);
    if (tierCode) metaParts.push(tierCode);
    const nextMetaText = metaParts.length ? ` · ${metaParts.join(' · ')}` : '';
    const nextMetaHidden = !nextMetaText;

    const refHz = hzVal > 0 ? hzVal : 60;
    const ratio = fpsVal > 0 ? fpsVal / refHz : 1;
    let nextTone = 'ok';
    if (thermal >= 3 || (fpsVal > 0 && ratio < 0.72) || drsScale <= 0.65) {
      nextTone = 'danger';
    } else if (thermal >= 2 || (fpsVal > 0 && ratio < 0.90) || drsScale < 0.95) {
      nextTone = 'warn';
    }

    const qualityLabel = QUALITY_LABEL_KEY[qualityId] ? t(QUALITY_LABEL_KEY[qualityId]) : (tierCode || '—');
    const baseTip = t('hud.telemetryTooltip', {
      fps: fpsVal,
      targetHz: refHz,
      drs: drsPct,
      quality: qualityLabel,
    });
    const nextTitle = thermal >= 2 ? `${baseTip} · ${t('hud.telemetryThermal')}` : baseTip;

    if (nextFpsText !== lastFpsText) {
      lastFpsText = nextFpsText;
      setText(fps, nextFpsText);
    }
    if (nextUnitText !== lastFpsUnit) {
      lastFpsUnit = nextUnitText;
      setText(fpsUnit, nextUnitText);
    }
    if (nextMetaText !== lastFpsMeta) {
      lastFpsMeta = nextMetaText;
      setText(fpsMeta, nextMetaText);
    }
    if (nextMetaHidden !== lastFpsMetaHidden) {
      lastFpsMetaHidden = nextMetaHidden;
      if (fpsMeta) fpsMeta.hidden = nextMetaHidden;
    }
    if (nextTone !== lastFpsTone) {
      lastFpsTone = nextTone;
      if (fpsPill) fpsPill.dataset.tone = nextTone;
    }
    if (nextTitle !== lastFpsTitle) {
      lastFpsTitle = nextTitle;
      if (fpsPill) fpsPill.title = nextTitle;
    }
  }

  function setPerfTelemetry(data = {}, options = {}) {
    if (!data || typeof data !== 'object') return;
    perfTelemetry.active = true;
    if (Number.isFinite(data.fps)) perfTelemetry.fps = data.fps;
    if (Number.isFinite(data.targetHz) && data.targetHz > 0) perfTelemetry.targetHz = data.targetHz;
    if (Number.isFinite(data.drsScale) && data.drsScale > 0) perfTelemetry.drsScale = data.drsScale;
    if (typeof data.quality === 'string' && data.quality.length > 0) perfTelemetry.quality = data.quality;
    if (Number.isFinite(data.thermalStatus)) perfTelemetry.thermalStatus = data.thermalStatus;
    paintPerfTelemetry(Boolean(options?.force));
  }

  function setRoom(session) {
    roomSession = session;
    if (session?.video) {
      if (!quality.querySelector('[value="stream"]')) {
        quality.prepend(new Option(t('guest.hostRender'), 'stream'));
      }
      quality.value = 'stream';
      for (const option of quality.options) option.hidden = !['stream', 'fast'].includes(option.value);
      quality.querySelector('[value="fast"]').textContent = t('guest.localRenderLowLat');
      setText(named('quality-label'), t('settings.renderMode'));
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
    setText(find('.eq-clock .eq-eyebrow'), isLan ? t('hud.modeLan') : t('hud.modeSolo'));
    setText(named('hud-esc-label'), isMultiplayerLive() ? t('hud.matchMenu') : t('hud.pause'));
    if (board.classList.contains('eq-board-lan') !== isLan) {
      board.classList.toggle('eq-board-lan', isLan);
      const row = board.querySelector('thead tr');
      if (isLan) row.children[1].insertAdjacentHTML('afterend', `<th scope="col" data-eq="th-role">${esc(t('hud.colRole'))}</th>`);
      else if (row.children.length > 4) row.children[2].remove();
    }
    renderLobbyAll();
  }

  function screen(kind, details = {}) {
    if (roomSession && details.loading) clearFeedback();
    menu.inert = Boolean(details.loading);
    if (kind === 'loading') {
      setText(named('loading-title'), details.title ?? details.message ?? t('loading.titleMap', { map: localizedDistrict(currentDistrict).name }));
      setText(named('loading-sub'), details.sub ?? t('loading.sub'));
    }
    if (kind === 'ready_gate') {
      setText(named('ready-source'), details.source ?? t('ready.sourceSynced'));
      setText(named('ready-title'), t(touchModeEnabled ? 'ready.titleTouch' : 'ready.title'));
      setText(named('ready-sub'), details.message ?? t(touchModeEnabled ? 'ready.subTouch' : 'ready.sub'));
      test('ready-leave').hidden = !Boolean(roomSession && !roomSession.view?.host);
    }
    if (kind === 'error') {
      const errTitleEl = named('error-title');
      if (errTitleEl) errTitleEl.innerHTML = `${esc(details.title ?? t('error.title'))}<span>.</span>`;
      const rawErr = details.message ?? details.error?.message ?? details.error ?? t('error.default');
      setText(named('error-message'), translateServerMessage(rawErr));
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
      if (kind === 'results') onResult?.(Boolean(rankedRows(details.rows ?? lastState?.rows)[0]?.isPlayer));
      if (kind === 'ready_gate') onReady?.();
      if (updatesDialog.open) updatesDialog.close();
      if (bindingDialog.open) bindingDialog.close();
      if (hudStudioDialog?.open) hudStudioDialog.close();
      openSettings(false);
      const play = matchScreen(kind);
      const leavingBackpack = prev === 'backpack' && kind === 'playing';
      if (!play || leavingBackpack) backpack(false);
      menu.hidden = play;
      hud.hidden = !play;
      for (const panel of panels) panel.hidden = panel.dataset.eqPanel !== kind;
      if (play) {
        board.hidden = true;
        lastBoardHidden = true;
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
        updateAcousticCompass([], false);
        updateTacticalPings([]);
        updateCombatDynamics({ heat: 0, breathFocus: 0, tapReady: true, sliding: false, peekOffset: 0, streakTier: 'none' });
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
    const dead = Boolean(state.dead);
    const scoped = Boolean(sniper && state.scoped && !dead && !showBoard && !inBackpack);
    const sniperCharge = Number.isFinite(state.sniperCharge) ? state.sniperCharge : 1;
    const now = performance.now();

    const boardHidden = !showBoard;
    if (boardHidden !== lastBoardHidden) {
      lastBoardHidden = boardHidden;
      board.hidden = boardHidden;
    }
    if (dead !== lastHudDead) {
      lastHudDead = dead;
      hud.classList.toggle('is-dead', dead);
    }
    if (dead) {
      if (!wasDead || killBadgeEngine.getStreak() > 0 || !killBadge.hidden) resetKillBadge();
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

    const gap = clamp(Math.round(state.spread ?? 5), 2, 36);
    if (gap !== lastCrossGap) {
      lastCrossGap = gap;
      cross.style.setProperty('--eq-gap', `${gap}px`);
    }

    const life = Math.ceil(state.hp ?? 0);
    const hpShown = Math.max(0, life);
    if (hpShown !== lastHpVal) {
      lastHpVal = hpShown;
      setText(hp, hpShown);
    }
    const healthLow = life <= 30;
    if (healthLow !== lastHealthLow) {
      lastHealthLow = healthLow;
      health.classList.toggle('is-low', healthLow);
    }
    const healthPct = clamp(life, 0, 100);
    if (healthPct !== lastHealthPct) {
      lastHealthPct = healthPct;
      healthBar.style.setProperty('--eq-health', `${healthPct}%`);
    }

    const crouched = Boolean(state.crouched);
    if (crouched !== lastCrouched) {
      lastCrouched = crouched;
      setText(postureEl, crouched ? t('hud.postureCrouched') : t('hud.postureStanding'));
    }

    const knife = state.weapon === 'knife';
    const pistol = state.weapon === 'pistol';
    const lang = getLocale();
    const weaponKey = `${state.weapon}|${styles.pistol}|${lang}`;
    if (weaponKey !== lastWeaponKey) {
      lastWeaponKey = weaponKey;
      setText(weaponSlot, knife ? t('hud.meleeSlot') : pistol ? localizedStyleMeta('pistol', styles.pistol).name : primaryOption(sniper ? 'sniper' : 'rifle').name);
      setText(weaponSlotEn, knife ? '03 / MELEE' : pistol ? '02 / SIDEARM' : sniper ? 'PRIMARY / SR' : 'PRIMARY / AR');
      weaponAmmo.hidden = knife;
      knifeName.hidden = !knife;
      setText(knifeName, t('weapon.knife.name'));
    }

    const ammoVal = state.ammo ?? 0;
    const reserveVal = state.reserve ?? 0;
    if (!knife) {
      if (ammoVal !== lastAmmo) {
        lastAmmo = ammoVal;
        setText(ammo, ammoVal);
      }
      if (reserveVal !== lastReserve) {
        lastReserve = reserveVal;
        setText(reserve, reserveVal);
      }
    }
    const ammoLow = !knife && ammoVal <= (sniper ? 1 : pistol ? 3 : 5);
    if (ammoLow !== lastAmmoLow) {
      lastAmmoLow = ammoLow;
      loadout.classList.toggle('is-low', ammoLow);
    }

    const wsCode = dead ? 1
      : state.equipping ? 2
        : knife ? 3
          : state.reloading ? 4
            : ammoVal === 0 && reserveVal === 0 ? 5
              : ammoVal === 0 ? 6
                : sniper && sniperCharge < 1 ? (state.rezoom ? 7 : 8)
                  : sniper ? (scoped ? 9 : 10)
                    : pistol ? 11 : 12;
    const weaponStateKey = `${wsCode}|${lang}`;
    if (weaponStateKey !== lastWeaponStateKey) {
      lastWeaponStateKey = weaponStateKey;
      const nextStateText = wsCode === 1 ? t('hud.waitingRespawn')
        : wsCode === 2 ? t('hud.equipping')
          : wsCode === 3 ? t('hud.knifeHint', { key: keyLabel(settings.bindings.inspect) })
            : wsCode === 4 ? t('hud.reloading')
              : wsCode === 5 ? t('hud.ammoEmpty')
                : wsCode === 6 ? t('hud.pressReload', { key: keyLabel(settings.bindings.reload) })
                  : wsCode === 7 ? t('hud.boltingCancel')
                    : wsCode === 8 ? t('hud.bolting')
                      : wsCode === 9 ? t('hud.rmbUnscope')
                        : wsCode === 10 ? t('hud.rmbScope')
                          : wsCode === 11 ? t('hud.sidearmHint')
                            : t('hud.magReserve');
      setText(weaponState, nextStateText);
    }

    const clockSec = Math.max(0, Math.ceil(state.time ?? 0));
    if (clockSec !== lastClockSec) {
      lastClockSec = clockSec;
      setText(timer, clock(state.time));
    }
    const clockEnding = (state.time ?? 0) <= 20;
    if (clockEnding !== lastClockEnding) {
      lastClockEnding = clockEnding;
      matchClock.classList.toggle('is-ending', clockEnding);
    }

    const killsVal = state.kills ?? 0;
    if (killsVal !== lastKills) {
      lastKills = killsVal;
      setText(kills, killsVal);
    }
    const deathsVal = state.deaths ?? 0;
    if (deathsVal !== lastDeaths) {
      lastDeaths = deathsVal;
      setText(deaths, deathsVal);
    }

    const rate = Math.round(state.fps ?? 0);
    if (state.videoHeight) {
      const nextText = `${state.videoHeight}p · ${rate}`;
      if (nextText !== lastFpsText) {
        lastFpsText = nextText;
        setText(fps, nextText);
      }
      if (lastFpsUnit !== ' FPS') {
        lastFpsUnit = ' FPS';
        setText(fpsUnit, ' FPS');
      }
      if (!lastFpsMetaHidden) {
        lastFpsMetaHidden = true;
        if (fpsMeta) fpsMeta.hidden = true;
      }
    } else if (state.telemetry && typeof state.telemetry === 'object') {
      setPerfTelemetry({ fps: state.fps, ...state.telemetry });
    } else if (
      state.targetHz !== undefined
      || state.drsScale !== undefined
      || state.quality !== undefined
      || state.thermalStatus !== undefined
    ) {
      setPerfTelemetry({
        fps: state.fps,
        targetHz: state.targetHz,
        drsScale: state.drsScale,
        quality: state.quality,
        thermalStatus: state.thermalStatus,
      });
    } else if (perfTelemetry.active) {
      if (Number.isFinite(state.fps)) perfTelemetry.fps = state.fps;
      paintPerfTelemetry(false);
    } else if (now - lastTelemetryPaintAt >= 450 || lastTelemetryPaintAt === -Infinity) {
      lastTelemetryPaintAt = now;
      const nextText = String(rate);
      if (nextText !== lastFpsText) {
        lastFpsText = nextText;
        setText(fps, nextText);
      }
      if (lastFpsUnit !== ' FPS') {
        lastFpsUnit = ' FPS';
        setText(fpsUnit, ' FPS');
      }
      if (!lastFpsMetaHidden) {
        lastFpsMetaHidden = true;
        if (fpsMeta) fpsMeta.hidden = true;
      }
    }

    const respawnHidden = !dead || showBoard;
    if (respawnHidden !== lastRespawnHidden) {
      lastRespawnHidden = respawnHidden;
      respawn.hidden = respawnHidden;
    }
    if (dead) {
      const nextRespawn = Math.max(0, state.respawn ?? 0).toFixed(1);
      if (nextRespawn !== lastRespawnText) {
        lastRespawnText = nextRespawn;
        setText(respawnTime, nextRespawn);
      }
    }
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

  function paintFeedGlyph(glyph) {
    const label = t(glyph.dataset.feedLabel);
    glyph.setAttribute('aria-label', label);
    glyph.title = label;
  }

  function killfeed({ killer, victim, head = false, local = false, weapon }) {
    const pistol = weapon === 'pistol';
    const row = document.createElement('div');
    row.className = 'eq-feed-row';
    row.classList.toggle('is-local', local);
    const source = document.createElement('span');
    const target = document.createElement('span');
    const glyph = document.createElement('span');
    setText(source, displayActorName(killer));
    setText(target, displayActorName(victim));
    glyph.className = 'eq-feed-icon';
    glyph.classList.toggle('is-head', head);
    glyph.classList.toggle('is-pistol', pistol);
    glyph.innerHTML = pistol ? sidearmGlyph + (head ? reticle : '') : head ? reticle : arrow;
    if (pistol || head) {
      glyph.dataset.feedLabel = pistol ? (head ? 'hud.sidearmHeadshot' : 'hud.sidearmKill') : 'hud.headshotAria';
      glyph.setAttribute('role', 'img');
      paintFeedGlyph(glyph);
    }
    row.append(source, glyph, target);
    feed.prepend(row);
    while (feed.children.length > 5) feed.lastElementChild.remove();
    window.setTimeout(() => row.remove(), 5800);
  }

  function showKillBadge({ headshot = false, head, weapon = 'rifle', skin, streak, victim = '', playbackRate } = {}) {
    const normWeapon = normalizeWeapon(weapon);
    const fallbackSkin = normalizeSkin(styles[normWeapon] ?? DEFAULT_STYLES[normWeapon]);
    const resolvedSkin = KILL_BADGE_SKIN_IDS.includes(skin) ? skin : fallbackSkin;
    return killBadgeEngine.trigger({
      headshot,
      head,
      weapon: normWeapon,
      skin: resolvedSkin,
      streak,
      victim: displayActorName(victim),
      playbackRate,
    });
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

  function applyLocale() {
    const lang = getLocale();
    const en = isEnglish(lang);

    // Language toggle controls & settings select
    for (const grp of shell.querySelectorAll('.eq-lang-toggle')) {
      grp.setAttribute('aria-label', t('lang.switchAria'));
    }
    for (const btn of shell.querySelectorAll('[data-lang-pick]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.langPick === lang));
    }
    if (languageSelect) languageSelect.value = lang;

    // Default desktop guest nick switches if user hasn't customized it
    if (lobby.dgNick === '余烬特工' || lobby.dgNick === 'Ember Agent') {
      let saved = null;
      try { saved = localStorage.getItem(DESKTOP_NICK_KEY); } catch {}
      if (!saved) lobby.dgNick = defaultNickForLocale(lang);
    }

    // Masthead & top actions
    setText(named('brand-sub'), t('app.brandSub'));
    setText(named('top-bp-lbl'), t('topbar.loadout'));
    setText(named('top-set-lbl'), t('topbar.settings'));

    // HUD static labels
    const isLan = Boolean(roomSession || legacyLan);
    setText(named('radar-prox'), t('hud.radarProximity'));
    setText(find('.eq-clock .eq-eyebrow'), isLan ? t('hud.modeLan') : t('hud.modeSolo'));
    setText(named('hud-kills-lbl'), t('hud.kills'));
    setText(named('hud-deaths-lbl'), t('hud.deaths'));
    setText(obBanner, t('hud.obBanner'));
    feed.setAttribute('aria-label', t('hud.feedAria'));
    for (const glyph of feed.querySelectorAll('[data-feed-label]')) paintFeedGlyph(glyph);
    setText(named('respawn-eyebrow'), t('hud.respawning'));
    setText(named('respawn-unit'), t('hud.respawnUnit'));
    const respawnTip = named('respawn-tip');
    if (respawnTip) respawnTip.innerHTML = esc(t('hud.respawnTip', { key: '__KEY__' })).replace('__KEY__', '<kbd data-bindings="backpack"></kbd>');
    setText(named('ob-move-lbl'), t('hud.obMove'));
    const obCombat = named('ob-combat-lbl');
    if (obCombat) {
      obCombat.innerHTML = esc(t('hud.obCombat', { lmb: '__LMB__', rmb: '__RMB__' }))
        .replace('__LMB__', `<kbd>${esc(t('hud.lmb'))}</kbd>`)
        .replace('__RMB__', `<kbd>${esc(t('hud.rmb'))}</kbd>`);
    }
    setText(named('ob-swap-lbl'), t('hud.obSwap'));
    setText(named('hud-vitals-lbl'), t('hud.vitals'));
    setText(named('hud-hp-lbl'), t('hud.hp'));
    setText(knifeName, t('weapon.knife.name'));
    setText(named('hud-sc-scores'), t('hud.shortcutScores'));
    setText(named('hud-sc-bp'), t('hud.shortcutLoadout'));
    setText(named('hud-esc-label'), isMultiplayerLive() ? t('hud.matchMenu') : t('hud.pause'));
    board.setAttribute('aria-label', t('hud.boardAria'));
    setText(named('board-title'), t('hud.boardTitle'));
    setText(named('board-hold'), t('hud.boardHold'));
    setText(named('th-rank'), t('hud.colRank'));
    setText(named('th-player'), t('hud.colPlayer'));
    setText(named('th-role'), t('hud.colRole'));
    setText(named('th-kills'), t('hud.colKills'));
    setText(named('th-deaths'), t('hud.colDeaths'));

    // Solo start panel & all district pickers
    setText(named('rules-mode'), t('solo.rulesMode'));
    setText(named('rules-win'), t('solo.rulesWin'));
    setText(named('rules-respawn'), t('solo.rulesRespawn'));
    for (const picker of shell.querySelectorAll('[data-label-key]')) {
      const lbl = t(picker.dataset.labelKey);
      picker.setAttribute('aria-label', lbl);
      setText(picker.querySelector('strong'), lbl);
    }
    for (const btn of [...mapButtons, ...lanMapButtons]) {
      const id = btn.dataset.map || btn.dataset.lanMap;
      const info = localizedDistrict(id);
      btn.setAttribute('aria-label', info.name);
      setText(btn.querySelector('.eq-mcard-name'), info.name);
      setText(btn.querySelector('.eq-mcard-cur'), t('solo.mapCurrent'));
    }
    setText(test('loadout-change'), t('solo.change'));
    setText(named('start-label'), legacyLan ? t('solo.enter') : t('solo.start'));
    setText(named('start-hint'), legacyLan ? '' : t('solo.startHint'));
    setText(named('legacy-leave-btn'), t('solo.leaveLegacy'));

    // LAN host panel static elements
    named('lan-subseg')?.setAttribute('aria-label', t('lan.modeAria'));
    setText(test('lan-tab-host'), t('lan.tabHost'));
    setText(test('lan-tab-join'), t('lan.tabJoin'));
    setText(named('lan-off-lead'), t('lan.offLead'));
    setText(named('lan-off-sub'), t('lan.offSub'));
    setText(named('lan-open-invite-lbl'), t('lan.openInvite'));
    test('lan-invite')?.setAttribute('aria-label', t('lan.inviteAria'));
    setText(named('lan-help-title'), t('lan.helpTitle'));
    setText(named('lan-help-s1'), t('lan.helpStep1Lead'));
    setText(test('lan-cycle-nic'), t('lan.helpCycleNic'));
    setText(named('lan-help-s2'), t('lan.helpStep2'));
    setText(named('lan-help-s3'), t('lan.helpStep3'));
    setText(named('lan-start-lbl'), t('solo.start'));
    setText(named('lan-pwd-lbl'), t('lan.pwdLabel'));
    const roomPwd = test('room-password');
    if (roomPwd) roomPwd.placeholder = t('lan.pwdPlaceholder');
    setText(test('room-clear-password'), t('lan.pwdClear'));
    setText(named('lan-nic-lbl'), t('lan.nicLabel'));
    setText(test('lan-close-invite'), t('lan.closeInvite'));

    // Ready gate & Pause & Results & Error static elements
    setText(named('ready-title'), t('ready.title'));
    setText(named('ready-enter-lbl'), t('ready.enter'));
    setText(test('ready-leave'), t('dg.leaveRoom'));
    setText(named('pause-resume-lbl'), t('pause.resume'));
    setText(named('pause-bp-lbl'), t('pause.loadout'));
    setText(test('pause-settings'), t('topbar.settings'));
    setText(named('pause-restart-btn'), t('pause.restart'));
    setText(named('pause-menu-btn'), t('pause.backMenu'));
    setText(test('pause-return-room'), t('pause.returnRoom'));
    setText(test('pause-to-solo'), t('pause.toSolo'));
    setText(named('pause-leave-btn'), t('dg.leaveRoom'));

    const resTitle = named('results-title');
    if (resTitle) resTitle.innerHTML = `${esc(t('results.title'))}<span>.</span>`;
    named('results-summary')?.setAttribute('aria-label', t('results.aria'));
    setText(named('res-rank-lbl'), t('hud.colRank'));
    setText(named('res-kills-lbl'), t('hud.colKills'));
    setText(named('res-deaths-lbl'), t('hud.colDeaths'));
    setText(named('results-guest-note'), t('results.guestNote'));
    setText(named('replay-lbl'), t('results.replay'));
    setText(test('results-return-room'), t('results.returnRoom'));
    setText(test('results-menu'), t('pause.backMenu'));
    setText(test('results-to-solo'), t('pause.toSolo'));
    setText(test('results-leave'), t('dg.leaveRoom'));
    setText(named('error-lobby-lbl'), t('error.backLan'));

    // Footer control strip
    setText(named('strip-move-lbl'), t('strip.move'));
    setText(named('strip-lmb-key'), t('hud.lmb'));
    setText(named('strip-fire-lbl'), t('strip.fire'));
    setText(named('strip-rmb-key'), t('hud.rmb'));
    setText(named('strip-aim-lbl'), t('strip.aim'));
    setText(named('strip-swap-lbl'), t('strip.swap'));
    setText(test('edit-bindings'), t('strip.allControls'));

    // Settings drawer
    named('settings-aside')?.setAttribute('aria-label', t('settings.aria'));
    setText(named('settings-title'), t('settings.title'));
    test('close-settings')?.setAttribute('aria-label', t('settings.closeAria'));
    setText(named('lang-setting-label'), t('lang.label'));
    syncQualityLabels();
    setText(named('fps-label'), t('settings.frameRate'));
    syncFrameRateOptions();
    setText(named('drs-label'), t('settings.dynamicResolution'));
    named('drs-row')?.setAttribute('title', t('settings.dynamicResolutionHint'));
    setText(named('vol-label'), t('settings.volume'));
    setText(named('audio-profile-label'), t('settings.audioProfile'));
    if (audioProfileSelect) {
      const apStudio = audioProfileSelect.querySelector('[value="studio"]');
      const apSpeaker = audioProfileSelect.querySelector('[value="speaker"]');
      const apEarbuds = audioProfileSelect.querySelector('[value="earbuds"]');
      if (apStudio) apStudio.textContent = t('settings.audioProfile.studio');
      if (apSpeaker) apSpeaker.textContent = t('settings.audioProfile.speaker');
      if (apEarbuds) apEarbuds.textContent = t('settings.audioProfile.earbuds');
    }
    setText(named('sens-label'), t('settings.sensitivity'));
    setText(named('kill-fx-label'), t('settings.killFx'));
    const kfxFull = killFx.querySelector('[value="full"]');
    const kfxClean = killFx.querySelector('[value="clean"]');
    const kfxOff = killFx.querySelector('[value="off"]');
    if (kfxFull) kfxFull.textContent = t('settings.killFx.full');
    if (kfxClean) kfxClean.textContent = t('settings.killFx.clean');
    if (kfxOff) kfxOff.textContent = t('settings.killFx.off');
    setText(named('cross-label'), t('settings.crosshair'));
    const crossCross = crosshairStyle.querySelector('[value="cross"]');
    const crossDot = crosshairStyle.querySelector('[value="dot"]');
    if (crossCross) crossCross.textContent = t('settings.crosshair.cross');
    if (crossDot) crossDot.textContent = t('settings.crosshair.dot');
    setText(named('rezoom-label'), t('settings.autoRezoom'));
    const rzOn = autoRezoom.querySelector('[value="on"]');
    const rzOff = autoRezoom.querySelector('[value="off"]');
    if (rzOn) rzOn.textContent = t('settings.on');
    if (rzOff) rzOff.textContent = t('settings.off');
    setText(named('controls-label'), t('settings.controls'));
    setText(named('drawer-bindings'), t('settings.editBindings'));
    setText(named('armory-label'), t('settings.armory'));
    setText(named('armory-open-link'), t('settings.openArmory'));
    setText(named('mobile-section-label'), t('settings.mobileSection'));
    setText(named('gyro-mode-label'), t('settings.gyroMode'));
    gyroModeGroup?.setAttribute('aria-label', t('settings.gyroMode'));
    for (const btn of gyroModeButtons) {
      const mode = btn.dataset.gyroMode;
      const modeKey = mode === 'off' ? 'settings.gyroMode.off' : mode === 'ads' ? 'settings.gyroMode.ads' : 'settings.gyroMode.always';
      setText(btn, t(modeKey));
    }
    setText(named('gyro-sens-label'), t('settings.gyroSensitivity'));
    setText(named('gyro-invert-label'), t('settings.gyroInvertY'));
    setText(named('gyro-status-label'), t('settings.gyroStatus'));
    renderGyroStatus();
    setText(named('gyro-vis-label'), t('settings.gyroVisualizer'));
    setText(named('gyro-vis-hint'), t('settings.gyroVisualizerHint'));
    gyroCanvas?.setAttribute('aria-label', t('settings.gyroVisualizerCanvasAria'));
    if (!lastGyroReadoutText) setText(gyroVisReadout, t('settings.gyroVisualizerIdle'));
    setText(named('gyro-breath-label'), t('settings.gyroBreathFocus'));
    named('gyro-breath-row')?.setAttribute('title', t('settings.gyroBreathFocusHint'));
    setText(named('kinetic-gestures-label'), t('settings.kineticGestures'));
    named('kinetic-gestures-row')?.setAttribute('title', t('settings.kineticGesturesHint'));
    setText(named('gyro-peek-label'), t('settings.gyroPeekLean'));
    named('gyro-peek-row')?.setAttribute('title', t('settings.gyroPeekLeanHint'));
    setText(named('touch-sens-label'), t('settings.touchSensitivity'));
    setText(named('crouch-toggle-label'), t('settings.crouchToggle'));
    setText(named('ads-toggle-label'), t('settings.adsToggle'));
    setText(named('fire-drag-label'), t('settings.fireDragAim'));
    named('fire-drag-row')?.setAttribute('title', t('settings.fireDragAimHint'));
    setText(named('floating-stick-label'), t('settings.floatingStick'));
    named('floating-stick-row')?.setAttribute('title', t('settings.floatingStickHint'));
    setText(named('tactical-slide-label'), t('settings.tacticalSlide'));
    named('tactical-slide-row')?.setAttribute('title', t('settings.tacticalSlideHint'));
    setText(named('sniper-release-label'), t('settings.sniperReleaseFire'));
    named('sniper-release-row')?.setAttribute('title', t('settings.sniperReleaseFireHint'));
    setText(named('acoustic-compass-label'), t('settings.acousticCompass'));
    named('acoustic-compass-row')?.setAttribute('title', t('settings.acousticCompassHint'));
    setText(named('haptics-label'), t('settings.haptics'));
    named('haptics-row')?.setAttribute('title', t('settings.hapticsHint'));
    setText(named('hud-preset-label'), t('settings.hudPreset'));
    if (hudPresetSelect) {
      for (const presetId of ['2-finger', '3-finger-claw', '4-finger-pro']) {
        const opt = hudPresetSelect.querySelector(`[value="${presetId}"]`);
        if (opt) opt.textContent = t(`settings.hudPreset.${presetId}`);
      }
    }
    setText(named('hud-studio-label'), t('settings.hudStudio'));
    setText(named('open-hud-studio'), t('settings.hudStudioOpen'));
    setText(named('desktop-f11-text'), t('settings.f11Hint'));
    setText(named('android-back-text'), t('settings.androidBackHint'));

    // Interactive HUD Layout Studio dialog
    setText(named('hud-studio-title'), t('hudStudio.title'));
    named('hud-studio-close')?.setAttribute('aria-label', t('hudStudio.closeAria'));
    setText(named('hud-studio-desc'), t('hudStudio.desc'));
    hudStudioDialog?.querySelector('.eq-hud-studio-presets')?.setAttribute('aria-label', t('hudStudio.presets'));
    for (const btn of studioPresetBtns) {
      setText(btn, t(`settings.hudPreset.${btn.dataset.studioPreset}`));
    }
    for (const token of studioTokenEls) {
      setText(token.querySelector('span'), t(`hudStudio.ctrl.${token.dataset.studioCtrl}`));
    }
    setText(named('hud-scale-lbl'), t('hudStudio.scale'));
    setText(named('hud-opacity-lbl'), t('hudStudio.opacity'));
    setText(named('hud-code-lbl'), t('hudStudio.codeLabel'));
    if (studioCodeInput) studioCodeInput.placeholder = t('hudStudio.codePlaceholder');
    setText(named('hud-code-copy'), t('hudStudio.copyCode'));
    setText(named('hud-code-import'), t('hudStudio.importCode'));
    setText(named('hud-studio-reset'), t('hudStudio.reset'));
    setText(named('hud-studio-apply'), t('hudStudio.apply'));
    if (hudStudioDialog?.open) paintHudStudio();

    // Match Performance Passport & Battery Banner & Acoustic Compass
    setText(named('passport-title'), t('passport.title'));
    setText(named('passport-grade-lbl'), t('passport.grade'));
    setText(named('pp-lbl-avg'), t('passport.avgFps'));
    setText(named('pp-lbl-low1'), t('passport.low1Fps'));
    setText(named('pp-lbl-low01'), t('passport.low01Fps'));
    setText(named('pp-lbl-p95'), t('passport.p95Ms'));
    setText(named('pp-lbl-drs'), t('passport.avgDrs'));
    setText(named('pp-lbl-hold'), t('passport.hzHold'));
    setText(named('pp-lbl-gyro'), t('passport.gyroHz'));
    setText(named('pp-lbl-thermal'), t('passport.thermal'));
    setText(named('passport-copy-btn'), t('passport.copySummary'));
    renderPerfPassport();
    setText(named('battery-saver-btn'), t('hud.lowBatteryAction'));
    named('battery-dismiss')?.setAttribute('aria-label', t('hud.lowBatteryDismissAria'));
    renderBatteryBanner();
    acousticCompassEl?.setAttribute('aria-label', t('hud.acousticCompassAria'));

    // Reconnect overlay
    setText(named('rc-title'), t('rc.title'));
    setText(named('rc-desc'), t('rc.desc'));
    setText(test('cancel-reconnect'), t('rc.cancel'));

    // Backpack dialog
    setText(named('bp-title-text'), t('bp.title'));
    test('backpack-close')?.setAttribute('aria-label', t('bp.closeAria'));
    setText(named('bp-close-text'), t('bp.close'));
    setText(find('#eq-backpack-description'), matchScreen(current) && isMultiplayerLive() ? t('bp.descLive') : t('bp.desc'));
    for (const kind of ['rifle', 'sniper']) {
      const opt = primaryOption(kind);
      setText(named(`primary-role-${kind}`), opt.role);
      setText(named(`primary-name-${kind}`), opt.name);
      setText(named(`primary-desc-${kind}`), opt.description);
    }
    setText(named('sidearm-equipped'), t('bp.sidearmEquipped'));
    setText(sidearmName, localizedStyleMeta('pistol', styles.pistol).name);
    setText(named('sidearm-stats'), t('bp.sidearmStats', LAN_WEAPONS.pistol));
    setText(pistolArmoryLink, t('bp.sidearmArmory'));
    named('sidearm-shortcut').innerHTML = esc(t('bp.sidearmShortcut', { key: '__KEY__' }))
      .replace('__KEY__', '<kbd data-bindings="pistol"></kbd>');
    named('style-picker')?.setAttribute('aria-label', t('bp.styleHeading'));
    setText(named('style-heading'), t('bp.styleHeading'));
    named('preset-pills')?.setAttribute('aria-label', t('bp.presetsAria'));
    for (const btn of presetButtons) {
      const preset = STYLE_PRESETS.find((item) => item.id === btn.dataset.stylePreset);
      if (preset) setText(btn, localizedStylePresetName(preset));
    }
    for (const group of backpackDialog.querySelectorAll('[data-style-options]')) {
      const key = group.dataset.styleOptions;
      const label = t(`style.cat.${key}`);
      setText(named(`style-cat-lbl-${key}`), label);
      group.setAttribute('aria-label', t('bp.catAria', { label }));
    }
    for (const btn of styleButtons) {
      const meta = localizedStyleMeta(btn.dataset.styleCat, btn.dataset.styleId);
      if (meta) {
        btn.title = `${meta.name} · ${meta.desc}`;
        setText(btn.querySelector('.eq-style-name'), meta.name);
      }
    }
    const bpFootSel = named('bp-footer-select');
    if (bpFootSel) {
      bpFootSel.innerHTML = esc(t('bp.footerSelect', { k1: '__K1__', k2: '__K2__' }))
        .replace('__K1__', '<kbd>1</kbd>')
        .replace('__K2__', '<kbd>2</kbd>');
    }
    setText(named('bp-footer-armory'), t('bp.footerArmory'));
    const bpFootClose = named('bp-footer-close');
    if (bpFootClose) {
      bpFootClose.innerHTML = esc(t('bp.footerClose', { kb: '__KB__', esc: '__ESC__' }))
        .replace('__KB__', '<kbd data-bindings="backpack"></kbd>')
        .replace('__ESC__', '<kbd>Esc</kbd>');
    }

    // Keybindings dialog
    setText(find('#eq-binding-title'), t('bind.title'));
    setText(named('close-bindings'), t('bp.close'));
    setText(named('bind-desc'), t('bind.desc'));
    for (const action of Object.keys(BINDING_LABELS)) {
      setText(find(`#eq-bind-label-${action}`), bindingLabel(action));
    }
    setText(named('reset-bindings'), t('bind.reset'));
    setText(cancelBinding, t('bind.cancel'));
    setText(swapBinding, t('bind.swap'));

    // Confirmation dialog defaults (when not open)
    if (!confirmDialog.open) {
      setText(named('confirm-title'), t('confirm.title'));
      setText(test('confirm-keep'), t('confirm.cancel'));
      setText(test('confirm-ok'), t('confirm.ok'));
    }

    // Pure-Web LAN Info dialog
    setText(find('#eq-weblan-title'), t('weblan.title'));
    const wl1 = named('weblan-body1');
    if (wl1) wl1.innerHTML = t('weblan.body1');
    setText(named('weblan-body2'), t('weblan.body2'));
    setText(test('web-lan-close'), t('weblan.ok'));

    // Telemetry pill localization & HUD dirty-cache invalidation
    fpsPill?.setAttribute('aria-label', t('hud.telemetryAria'));
    lastCrouched = null;
    lastWeaponKey = '';
    lastWeaponStateKey = '';
    lastTelemetryPaintAt = -Infinity;
    if (perfTelemetry.active) paintPerfTelemetry(true);

    // Invalidate memoized panels & refresh active views
    lastLanJoinKey = '';
    lastGuestKey = '';
    boardKey = '';
    const savedLastState = lastState;
    setDistrict(currentDistrict);
    lastState = savedLastState;
    paintBackpackSelection();
    paintBindings();
    syncTouchCopy();
    renderLobbyAll();
    if (current === 'results' && lastResultsDetails) renderResultsPanel(lastResultsDetails);
    if (lastState && matchScreen(current)) update(lastState);
    void en;
  }

  onLocaleChange(applyLocale);
  applyLocale();
  screen('start');

  return {
    get quality() { return quality.value; },
    killFxQuality: () => settings.killFxQuality,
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
    setDisplayCapabilities,
    setPerfTelemetry,
    setLobbyState,
    setPrimary,
    localRendering,
    setDistrict,
    update,
    warmHud,
    setCrosshair,
    addScopeSway,
    setGyroStatus,
    updateGyroVisualizer,
    openHudStudio,
    setHudLayout,
    updateAcousticCompass,
    setAcousticCompass: updateAcousticCompass,
    updateCombatDynamics,
    updateTacticalPings,
    setPerfPassport,
    setBatteryState,
    setBatteryStatus: setBatteryState,
    setTouchMode,
    backpack,
    openSettings,
    isSettingsOpen,
    closeActiveModal,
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
