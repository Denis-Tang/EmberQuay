// ============================================================================
// Ember Quay · 日蚀潮闸城 (Solstice Citadel) — AAA Interactive Studio Web UI
// Zero-CDN self-contained ES module wrapping ./pkg/ember_quay_web.js
// ============================================================================

const SOLSTICE_DISTRICTS = [
  {
    id: 'north_bastion',
    zh: '观星礼拜堂与海岬烽火台',
    en: 'Solstice Observatory & Sea-Cliff Bastion',
    shortZh: '北岬烽台',
    accent: '#89a8ff',
    minX: -68, maxX: 68, minZ: -62, maxZ: -24,
  },
  {
    id: 'salt_alleys',
    zh: '盐仓拱巷与高架水道',
    en: 'Salt Foundry & Aqueduct Terrace',
    shortZh: '盐仓拱巷',
    accent: '#e69f52',
    minX: -68, maxX: -28, minZ: -24, maxZ: 62,
  },
  {
    id: 'drydock_foundry',
    zh: '船坞干船台与铜铸作坊',
    en: 'Drydock Slipway & Bronze Foundry',
    shortZh: '船坞作坊',
    accent: '#f06c3c',
    minX: 28, maxX: 68, minZ: -24, maxZ: 62,
  },
  {
    id: 'tidal_quay',
    zh: '潮汐船闸广场',
    en: 'Tidal Lock Basin & Quay',
    shortZh: '潮汐船闸',
    accent: '#52cfc2',
    minX: -28, maxX: 28, minZ: 18, maxZ: 62,
  },
  {
    id: 'astrolabe_plaza',
    zh: '星晷中庭与双层拱廊',
    en: 'Astrolabe Plaza & Double Viaduct',
    shortZh: '星晷中庭',
    accent: '#f0c46c',
    minX: -28, maxX: 28, minZ: -24, maxZ: 18,
  },
];

// Exact world-architect foot-elevation POIs for solstice (136m x 124m)
const SOLSTICE_POIS = [
  {
    id: 'astrolabe_plaza',
    zh: '星晷大钟塔',
    en: 'Hero Astrolabe Bell-Tower',
    tag: '52m 宏观地标 · 中庭仰角',
    accent: '#f0c46c',
    x: -6.5, y: 0.0, z: 5.5, yaw: -0.28, pitch: 0.16,
  },
  {
    id: 'hero_arrival',
    zh: '潮汐船闸广场',
    en: 'Tidal Lock Quay',
    tag: '英雄抵达构图 · 黄金水影',
    accent: '#52cfc2',
    x: 0.0, y: 0.0, z: 56.5, yaw: 0.0, pitch: 0.08,
  },
  {
    id: 'double_viaduct',
    zh: '双层高架水道',
    en: 'Double Aqueduct Viaduct',
    tag: '三层 6.8m 空中通廊俯瞰',
    accent: '#e8b86d',
    x: -18.0, y: 6.8, z: 11.5, yaw: -0.62, pitch: -0.04,
  },
  {
    id: 'salt_alleys',
    zh: '盐仓阶梯拱巷',
    en: 'Salt Foundry Alleys',
    tag: '西翼赭石拱廊与柏树梯田',
    accent: '#e69f52',
    x: -53.0, y: 3.2, z: 14.0, yaw: -1.10, pitch: 0.05,
  },
  {
    id: 'drydock_caravel',
    zh: '船坞干船台',
    en: 'Bronze Caravel Drydock',
    tag: '东翼 22m 帆船肋骨与熔炉',
    accent: '#f06c3c',
    x: 32.5, y: 0.0, z: 22.0, yaw: -0.52, pitch: 0.05,
  },
  {
    id: 'north_bastion',
    zh: '北岬观星烽台',
    en: 'Sea-Cliff Bastion',
    tag: '北崖全景海平线与要塞城垛',
    accent: '#89a8ff',
    x: 0.0, y: 3.2, z: -43.0, yaw: 0.0, pitch: 0.02,
  },
];

// Exact world-architect Live-Ops Solstice Ritual Beacons (7.0m ignition ring)
const RITUAL_BEACONS = [
  {
    id: 'south',
    zh: '南闸潮汐烽火',
    en: 'South Quay Beacon',
    districtZh: '潮汐船闸广场',
    center: { x: 0.0, y: 0.0, z: 48.0 },
    teleport: { x: 0.0, y: 0.0, z: 54.0, yaw: 0.0, pitch: 0.05 },
  },
  {
    id: 'center',
    zh: '星晷中庭日晷',
    en: 'Central Astrolabe Sundial Beacon',
    districtZh: '星晷中庭与双层拱廊',
    center: { x: 0.0, y: 0.0, z: 0.0 },
    teleport: { x: -5.2, y: 0.0, z: 5.2, yaw: -0.78, pitch: 0.08 },
  },
  {
    id: 'north',
    zh: '北岬观星烽台',
    en: 'North Bastion Lighthouse Beacon',
    districtZh: '观星礼拜堂与海岬烽火台',
    center: { x: 0.0, y: 3.2, z: -50.0 },
    teleport: { x: 0.0, y: 3.2, z: -43.5, yaw: 0.0, pitch: 0.04 },
  },
];

const ALL_MAPS = [
  { id: 'solstice', zh: '日蚀潮闸城', en: 'SOLSTICE CITADEL', w: 136.0, d: 124.0, area: 16864, hero: true, ratioLabel: '5.06× 面积' },
  { id: 'harbor', zh: '余烬港', en: 'EMBER QUAY', w: 60.0, d: 55.6, area: 3336, hero: false, ratioLabel: '1.00× 基准' },
  { id: 'cyber', zh: '夜汐机厅', en: 'TIDEWORKS', w: 56.0, d: 54.0, area: 3024, hero: false, ratioLabel: '0.91×' },
  { id: 'garden', zh: '云端温室', en: 'SKY BLOOM', w: 52.0, d: 52.0, area: 2704, hero: false, ratioLabel: '0.81×' },
  { id: 'arcade', zh: '弧光下城', en: 'ARC UNDERCITY', w: 52.0, d: 48.0, area: 2496, hero: false, ratioLabel: '0.75×' },
  { id: 'ridge', zh: '雪岭观测站', en: 'FROST PEAK', w: 52.0, d: 48.0, area: 2496, hero: false, ratioLabel: '0.75×' },
  { id: 'ruins', zh: '赤岩遗迹', en: 'RED MESA', w: 52.0, d: 48.0, area: 2496, hero: false, ratioLabel: '0.75×' },
];

const SHADER_LENSES = [
  {
    mode: 0,
    code: 'MODE 0',
    zh: '正常电影渲染',
    en: 'Cinematic Golden Hour',
    swatch: 'linear-gradient(135deg, #f3be72, #7a8fa6 60%, #1c2432)',
    desc: '单 Pass 4×MSAA 物理渲染，结合离线软阴影、环境遮蔽、水波法线抗闪烁与地中海大气散射，为全部确定性视觉门禁的实测画面。',
    keys: [
      { color: '#f3be72', label: '黄金主光与暖反光' },
      { color: '#52cfc2', label: '水面菲涅尔反射' },
      { color: '#8ea4ba', label: '远景空气透视雾' },
    ],
  },
  {
    mode: 1,
    code: 'MODE 1',
    zh: '去色灰度辨路检查',
    en: 'Grayscale Wayfinding (MAP-DESIGN §5)',
    swatch: 'linear-gradient(135deg, #e2e5ea, #7b8088 55%, #1d2024)',
    desc: '剥离全部色相与饱和度，仅保留 Rec.709 亮度通道。检验玩家在无色彩提示时，能否仅靠天际线剪影、墙体明暗与结构节奏分辨五大城区。',
    keys: [
      { color: '#d8dce2', label: '门禁要求：各区结构差异度 ≥ 0.22' },
      { color: '#525760', label: '无色相依赖的可读性验证' },
    ],
  },
  {
    mode: 2,
    code: 'MODE 2',
    zh: '明暗与眩光热图',
    en: 'Chiaroscuro Value & Glare Heatmap',
    swatch: 'linear-gradient(135deg, #3c78f0 0%, #44c79c 45%, #f5b951 75%, #f048b8 100%)',
    desc: '实时映射帧缓冲亮度分层：检查电影级明暗跨度（P95−P10 ≥ 105）、压暗死黑与高亮刺眼眩光区（Y > 212）。',
    keys: [
      { color: '#4c88ff', label: 'P10 深影锚点' },
      { color: '#45c79e', label: '舒适中调主体' },
      { color: '#f2b857', label: '暖高光受光面' },
      { color: '#f447b8', label: 'Y > 212 眩光预警' },
    ],
  },
  {
    mode: 3,
    code: 'MODE 3',
    zh: '交火带安静度与边缘',
    en: 'Combat-Band Quietness & Edge Clutter',
    swatch: 'linear-gradient(135deg, #1b2a36, #42d4c2 50%, #ff6b4a)',
    desc: '框定屏幕中央视平交火带（y ∈ [42%, 66%], x ∈ [18%, 82%]），高亮局部亮度梯度突变边缘，确保 5m / 16m / 30m 敌方轮廓瞬间跳出。',
    keys: [
      { color: '#52cfc2', label: '安静低噪交火背景' },
      { color: '#ff704d', label: '|∇Y| > 42 边缘杂讯（预算 ≤ 12%）' },
      { color: '#f7d694', label: '交火带眩光预算 ≤ 3.5%' },
    ],
  },
  {
    mode: 4,
    code: 'MODE 4',
    zh: '开放世界前中后景纵深',
    en: 'Open-World Depth & Aerial Strata',
    swatch: 'linear-gradient(135deg, #f29d4b 0%, #52cfc2 38%, #5b8af5 72%, #8e6bf5 100%)',
    desc: '按真实世界相机距离将 136×124m 要塞与 ±240m 外海崖壁分为四层纵深，直观审核开放世界大尺度的前景/中景/远景空间剥离。',
    keys: [
      { color: '#f29d4b', label: '近景 < 18m' },
      { color: '#52cfc2', label: '中景 18–55m' },
      { color: '#5b8af5', label: '远景建筑 55–125m' },
      { color: '#9c78ff', label: '海岬天际 > 125m' },
    ],
  },
];

const DISTRICT_SHORT_LABELS = {
  tidal_quay: '潮汐船闸',
  salt_alleys: '盐仓拱巷',
  drydock_foundry: '船坞作坊',
  north_bastion: '北岬烽台',
  astrolabe_plaza: '星晷中庭',
};

const BEACON_IGNITE_RADIUS = 7.0;
const BEACON_APPROACH_RADIUS = 13.5;
const BEACON_IGNITE_SECONDS = 1.35;
const RING_CIRCUMFERENCE = 2 * Math.PI * 18; // r = 18 => 113.097

// ============================================================================
// Defensive WASM Engine Bridge
// ============================================================================
class WasmBridge {
  constructor() {
    this.mod = null;
    this.ready = false;
    this.fallbackReason = '';
    this.simState = {
      mapId: 'solstice',
      playing: false,
      paused: false,
      tourMode: true,
      x: 0.0,
      y: 0.0,
      z: 56.5,
      yaw: 0.0,
      pitch: 0.08,
      hp: 100,
      ammo: 30,
      reserve: 120,
      kills: 0,
      deaths: 0,
      weaponIdx: 0,
      presetIdx: 0,
      fps: 60,
      frameMs: 16.6,
      drawCalls: 0,
      visibleTris: 0,
      visibleChunks: 0,
      totalChunks: 0,
      diagMode: 0,
      twilight: 0.0,
      botCount: 0,
      pointerLocked: false,
      adapter: 'Preview Shell',
    };
  }

  async init(canvasId, initialMap, wsUrl) {
    try {
      const mod = await import('./pkg/ember_quay_web.js');
      if (typeof mod.default === 'function') {
        await mod.default();
      }
      this.mod = mod;
      if (typeof mod.start_web_game === 'function') {
        mod.start_web_game(canvasId, initialMap, wsUrl || undefined);
      }
      this.ready = true;
      this.simState.mapId = initialMap;
      return { ok: true };
    } catch (err) {
      this.ready = false;
      this.fallbackReason = err?.message || String(err);
      console.warn('[EmberQuay Web] WASM bundle unavailable, running interactive UI preview mode:', err);
      return { ok: false, error: this.fallbackReason };
    }
  }

  call(fnName, ...args) {
    if (!this.ready || !this.mod) return false;
    const fn = this.mod[fnName];
    if (typeof fn !== 'function') return false;
    try {
      fn(...args);
      return true;
    } catch (err) {
      console.warn(`[EmberQuay Web] WASM call ${fnName} failed:`, err);
      return false;
    }
  }

  setMap(mapId) {
    this.simState.mapId = mapId;
    this.call('set_web_map', mapId);
  }

  teleport(x, y, z, yaw, pitch) {
    this.simState.x = x;
    this.simState.y = y;
    this.simState.z = z;
    this.simState.yaw = yaw;
    this.simState.pitch = pitch;
    this.call('teleport_player', x, y, z, yaw, pitch);
  }

  setDiagMode(mode) {
    this.simState.diagMode = mode;
    this.call('set_diag_mode', mode);
  }

  setFestivalTwilight(amount) {
    const clamped = Math.max(0, Math.min(1, Number(amount) || 0));
    this.simState.twilight = clamped;
    this.call('set_festival_twilight', clamped);
  }

  setTourMode(enabled) {
    this.simState.tourMode = Boolean(enabled);
    if (enabled) this.simState.botCount = 0;
    this.call('set_tour_mode', Boolean(enabled));
  }

  setBotCount(count) {
    const clamped = Math.max(0, Math.min(10, Math.round(Number(count) || 0)));
    this.simState.botCount = clamped;
    this.call('set_bot_count', clamped);
  }

  setWeapon(idx) {
    this.simState.weaponIdx = idx;
    this.call('set_weapon', idx);
  }

  setRenderPreset(idx) {
    this.simState.presetIdx = idx;
    this.call('set_render_preset', idx);
  }

  resumePlay() {
    this.simState.playing = true;
    this.simState.paused = false;
    this.call('resume_play');
  }

  pausePlay() {
    this.simState.paused = true;
    this.call('pause_play');
  }

  getTelemetry() {
    if (this.ready && this.mod && typeof this.mod.get_web_telemetry_json === 'function') {
      try {
        const raw = this.mod.get_web_telemetry_json();
        if (raw && typeof raw === 'string') {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            Object.assign(this.simState, parsed);
            return this.simState;
          }
        }
      } catch (err) {
        // Keep last good telemetry snapshot
      }
    }
    return this.simState;
  }
}

// ============================================================================
// Application State & DOM Handles
// ============================================================================
const bridge = new WasmBridge();
const params = new URLSearchParams(location.search);
const INITIAL_MAP = ALL_MAPS.some(m => m.id === params.get('map')) ? params.get('map') : 'solstice';
const WS_URL = params.get('ws') || (params.get('lan') === '1'
  ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
  : '');

const state = {
  splashOpen: true,
  drawerOpen: false,
  activeTab: 'landmarks',
  tourMode: true,
  combatBotsSaved: 6,
  botCount: 0,
  weaponIdx: 0,
  presetIdx: 0,
  diagMode: 0,
  twilight: 0.0,
  activeMapId: INITIAL_MAP,
  activePoiId: 'hero_arrival',
  activeDistrictId: 'tidal_quay',
  dragLookFallback: false,
  lastRustPaused: false,
  finaleTriggered: false,
  twilightAnimRaf: 0,
  beacons: RITUAL_BEACONS.map(b => ({
    ...b,
    progress: 0, // 0..1
    lit: false,
    dist: 999,
    relArrow: '↑',
  })),
  lastTickMs: performance.now(),
  gateData: null,
};

const el = {
  canvas: document.getElementById('eq-canvas'),
  bootBanner: document.getElementById('boot-banner'),
  bootText: document.getElementById('boot-text'),
  splashOverlay: document.getElementById('splash-overlay'),
  splashEngineStatus: document.getElementById('splash-engine-status'),
  splashEngineText: document.getElementById('splash-engine-text'),
  studioDrawer: document.getElementById('studio-drawer'),
  btnToggleDrawer: document.getElementById('btn-toggle-drawer'),
  btnCloseDrawer: document.getElementById('btn-close-drawer'),
  btnModePill: document.getElementById('btn-mode-pill'),
  modePillLabel: document.getElementById('mode-pill-label'),
  btnEventPill: document.getElementById('btn-event-pill'),
  topBeaconCount: document.getElementById('top-beacon-count'),
  hudMapZh: document.getElementById('hud-map-zh'),
  hudMapEn: document.getElementById('hud-map-en'),
  hudScaleTag: document.getElementById('hud-scale-tag'),
  zonePill: document.getElementById('zone-pill'),
  zoneAccentDot: document.getElementById('zone-accent-dot'),
  zoneNameZh: document.getElementById('zone-name-zh'),
  zoneNameEn: document.getElementById('zone-name-en'),
  zoneTierBadge: document.getElementById('zone-tier-badge'),
  zoneCoords: document.getElementById('zone-coords'),
  teleFps: document.getElementById('tele-fps'),
  teleMs: document.getElementById('tele-ms'),
  teleTris: document.getElementById('tele-tris'),
  teleChunks: document.getElementById('tele-chunks'),
  teleAdapter: document.getElementById('tele-adapter'),
  teleLensChip: document.getElementById('tele-lens-chip'),
  teleTwilightChip: document.getElementById('tele-twilight-chip'),
  poiGrid: document.getElementById('poi-grid'),
  mapList: document.getElementById('map-list'),
  lensList: document.getElementById('lens-list'),
  lensLegend: document.getElementById('lens-legend'),
  twilightSlider: document.getElementById('twilight-slider'),
  twilightReadout: document.getElementById('twilight-readout'),
  beaconList: document.getElementById('beacon-list'),
  eventHeroCard: document.getElementById('event-hero-card'),
  eventProgressPill: document.getElementById('event-progress-pill'),
  eventProgressFill: document.getElementById('event-progress-fill'),
  finaleStatusText: document.getElementById('finale-status-text'),
  beaconProxHud: document.getElementById('beacon-proximity-hud'),
  proxRingFill: document.getElementById('prox-ring-fill'),
  proxPct: document.getElementById('prox-pct'),
  proxTitle: document.getElementById('prox-title'),
  proxSub: document.getElementById('prox-sub'),
  gateSummaryBar: document.getElementById('gate-summary-bar'),
  gateStatusHeadline: document.getElementById('gate-status-headline'),
  gateMetaSub: document.getElementById('gate-meta-sub'),
  gateOverallPill: document.getElementById('gate-overall-pill'),
  gateDashboardContent: document.getElementById('gate-dashboard-content'),
  botSlider: document.getElementById('bot-slider'),
  botCountVal: document.getElementById('bot-count-val'),
  dragFallbackBadge: document.getElementById('drag-fallback-badge'),
  tourModeBadge: document.getElementById('tour-mode-badge'),
  toastStack: document.getElementById('toast-stack'),
};

// ============================================================================
// Toast Notifications & Formatting Helpers
// ============================================================================
function showToast(message, variant = 'normal', durationMs = 3200) {
  const node = document.createElement('div');
  node.className = `toast ${variant === 'celebrate' ? 'celebrate' : ''}`;
  node.textContent = message;
  el.toastStack.appendChild(node);
  while (el.toastStack.children.length > 3) {
    el.toastStack.firstElementChild.remove();
  }
  window.setTimeout(() => {
    node.classList.add('fade-out');
    window.setTimeout(() => node.remove(), 280);
  }, durationMs);
}

function fmtPct(ratio, digits = 1) {
  if (!Number.isFinite(ratio)) return '--';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function fmtNum(val, digits = 1) {
  if (!Number.isFinite(val)) return '--';
  return Number(val).toFixed(digits);
}

function fmtTris(tris) {
  if (!Number.isFinite(tris) || tris <= 0) return '--';
  if (tris >= 1000) return `${(tris / 1000).toFixed(1)}K`;
  return String(Math.round(tris));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function relativeDirectionArrow(px, pz, yaw, tx, tz) {
  const dx = tx - px;
  const dz = tz - pz;
  if (Math.hypot(dx, dz) < 0.6) return '◎';
  // EmberQuay forward vector: (-sin(yaw), -cos(yaw)); right vector: (cos(yaw), -sin(yaw))
  const fwd = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
  const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
  const angle = Math.atan2(right, fwd); // 0 = ahead, +PI/2 = right
  const octant = Math.round(angle / (Math.PI / 4));
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  return arrows[((octant % 8) + 8) % 8];
}

function resolveSolsticeDistrict(x, z) {
  for (const d of SOLSTICE_DISTRICTS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d;
    }
  }
  return SOLSTICE_DISTRICTS[4]; // Astrolabe Plaza fallback
}

function tierLabel(y) {
  if (y >= 5.5) return `T3 · ${y.toFixed(1)}m`;
  if (y >= 2.2) return `T2 · ${y.toFixed(1)}m`;
  return `T1 · ${Math.max(0, y).toFixed(1)}m`;
}

// ============================================================================
// Pointer Lock & Layout Mode Choreography
// ============================================================================
function tryRequestPointerLock() {
  if (!el.canvas || typeof el.canvas.requestPointerLock !== 'function') {
    enableDragLookFallback(true);
    return;
  }
  try {
    const res = el.canvas.requestPointerLock();
    if (res && typeof res.catch === 'function') {
      res.catch(() => enableDragLookFallback(true));
    }
  } catch {
    enableDragLookFallback(true);
  }
}

function releasePointerLock() {
  if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
    try {
      document.exitPointerLock();
    } catch {
      // Ignore browser exitPointerLock errors
    }
  }
}

function enableDragLookFallback(notify = false) {
  const wasFallback = state.dragLookFallback;
  state.dragLookFallback = true;
  el.dragFallbackBadge.classList.remove('hidden');
  if (notify && !wasFallback) {
    showToast('已自动启用拖拽视角模式：按住画布拖拽即可环视，随时可点击画布尝试锁鼠', 'normal', 4000);
  }
}

function syncBodyLayoutClasses() {
  const inCombatActive = !state.splashOpen && !state.drawerOpen && !state.tourMode;
  document.body.classList.toggle('in-combat', inCombatActive);
  document.body.classList.toggle('in-studio', !inCombatActive);
  document.body.classList.toggle('splash-open', state.splashOpen);
  document.body.classList.toggle('twilight-mode', state.twilight >= 0.45);
  el.tourModeBadge.classList.toggle('hidden', !state.tourMode);
  el.btnModePill.classList.toggle('combat', !state.tourMode);
  el.modePillLabel.textContent = state.tourMode
    ? '和平漫游'
    : `实战 · ${state.botCount} Bot`;
}

function setDrawerOpen(open, { syncPause = true } = {}) {
  state.drawerOpen = Boolean(open);
  el.studioDrawer.classList.toggle('open', state.drawerOpen);
  el.studioDrawer.setAttribute('aria-hidden', String(!state.drawerOpen));
  el.btnToggleDrawer.setAttribute('aria-expanded', String(state.drawerOpen));

  if (state.drawerOpen) {
    releasePointerLock();
    if (syncPause && !state.tourMode) {
      bridge.pausePlay();
    }
  } else if (syncPause && !state.splashOpen) {
    bridge.resumePlay();
  }
  syncBodyLayoutClasses();
}

function setActiveTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `panel-${tabId}`);
  });
}

function enterCombatMode() {
  state.splashOpen = false;
  el.splashOverlay.classList.add('dismissed');
  state.tourMode = false;
  state.botCount = Math.max(1, state.combatBotsSaved || 6);
  bridge.setTourMode(false);
  bridge.setBotCount(state.botCount);
  setDrawerOpen(false, { syncPause: false });
  bridge.resumePlay();
  syncControlsUI();
  syncBodyLayoutClasses();
  tryRequestPointerLock();
  showToast('已进入 6-Bot 实战模式 · 按 Tab 随时唤出工作室面板');
}

function enterExploreTourMode() {
  state.splashOpen = false;
  el.splashOverlay.classList.add('dismissed');
  state.tourMode = true;
  state.botCount = 0;
  bridge.setTourMode(true);
  bridge.setBotCount(0);
  bridge.resumePlay();
  setActiveTab('landmarks');
  setDrawerOpen(true, { syncPause: false });
  syncControlsUI();
  syncBodyLayoutClasses();
  showToast('已进入 0-Bot 地标漫游与美学审查模式 · 点击地标瞬移或直接拖拽环视');
}

function showSplashCard() {
  state.splashOpen = true;
  el.splashOverlay.classList.remove('dismissed');
  releasePointerLock();
  setDrawerOpen(false, { syncPause: false });
  bridge.pausePlay();
  syncBodyLayoutClasses();
}

// ============================================================================
// Tab 1: Render POIs, Controls & All 7 Rust Maps
// ============================================================================
function renderPoiGrid() {
  el.poiGrid.innerHTML = SOLSTICE_POIS.map(poi => `
    <button
      type="button"
      class="poi-card ${poi.id === state.activePoiId ? 'active' : ''}"
      data-poi="${poi.id}"
      style="--poi-accent: ${poi.accent}"
    >
      <div class="poi-top">
        <span class="poi-name-zh">${escapeHtml(poi.zh)}</span>
        <span class="poi-elev">y=${poi.y.toFixed(1)}m</span>
      </div>
      <span class="poi-name-en">${escapeHtml(poi.en)}</span>
      <span class="poi-tag">${escapeHtml(poi.tag)}</span>
    </button>
  `).join('');

  el.poiGrid.querySelectorAll('.poi-card').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      const poi = SOLSTICE_POIS.find(p => p.id === btn.dataset.poi);
      if (!poi) return;
      if (state.activeMapId !== 'solstice') {
        selectMap('solstice', false);
      }
      state.activePoiId = poi.id;
      bridge.teleport(poi.x, poi.y, poi.z, poi.yaw, poi.pitch);
      el.poiGrid.querySelectorAll('.poi-card').forEach(c => {
        c.classList.toggle('active', c.dataset.poi === poi.id);
      });
      showToast(`已传送至：${poi.zh} (${poi.en})`);
    });
  });
}

function renderMapList() {
  const maxArea = Math.max(...ALL_MAPS.map(m => m.area));
  el.mapList.innerHTML = ALL_MAPS.map(m => {
    const pct = Math.max(10, Math.round((m.area / maxArea) * 100));
    return `
      <button
        type="button"
        class="map-card ${m.hero ? 'hero-map' : ''} ${m.id === state.activeMapId ? 'active' : ''}"
        data-map="${m.id}"
      >
        <div class="map-card-top">
          <span class="map-names">
            <span class="map-zh">${escapeHtml(m.zh)}</span>
            <span class="map-en">${escapeHtml(m.en)}</span>
          </span>
          <span class="scale-badge ${m.hero ? 'hero' : ''}">${escapeHtml(m.ratioLabel)}</span>
        </div>
        <div class="map-bar-row">
          <div class="map-bar-track">
            <div class="map-bar-fill" style="width: ${pct}%"></div>
          </div>
          <span class="map-dims">${m.w.toFixed(0)}×${m.d.toFixed(0)}m · ${m.area.toLocaleString()} m²</span>
        </div>
      </button>
    `;
  }).join('');

  el.mapList.querySelectorAll('.map-card').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      selectMap(btn.dataset.map, true);
    });
  });
}

function syncMapHeaderUI(mapId) {
  const info = ALL_MAPS.find(m => m.id === mapId);
  if (!info) return;
  el.hudMapZh.textContent = info.zh;
  el.hudMapEn.textContent = info.en;
  el.hudScaleTag.textContent = info.hero
    ? `${info.area.toLocaleString()} m² · 5.06×`
    : `${info.area.toLocaleString()} m² · ${info.w.toFixed(0)}×${info.d.toFixed(0)}m`;
  el.mapList.querySelectorAll('.map-card').forEach(c => {
    c.classList.toggle('active', c.dataset.map === info.id);
  });
  if (info.id !== 'solstice') {
    el.zoneNameZh.textContent = `${info.zh} · 标准战区`;
    el.zoneNameEn.textContent = `${info.en} · Standard Arena`;
    el.zoneAccentDot.style.background = '#52cfc2';
  } else {
    const d = SOLSTICE_DISTRICTS.find(x => x.id === state.activeDistrictId) || SOLSTICE_DISTRICTS[3];
    el.zoneNameZh.textContent = d.zh;
    el.zoneNameEn.textContent = d.en;
    el.zoneAccentDot.style.background = d.accent;
  }
}

function selectMap(mapId, notify = true) {
  const info = ALL_MAPS.find(m => m.id === mapId);
  if (!info) return;
  state.activeMapId = info.id;
  bridge.setMap(info.id);
  syncMapHeaderUI(info.id);
  if (notify) {
    showToast(`已切换实时地图：${info.zh} (${info.area.toLocaleString()} m²)`);
  }
}

function syncControlsUI() {
  document.querySelectorAll('#seg-mode .seg-btn').forEach(b => {
    b.classList.toggle('active', (b.dataset.mode === 'tour') === state.tourMode);
  });
  el.botSlider.value = String(state.botCount);
  el.botCountVal.textContent = String(state.botCount);
  document.querySelectorAll('#seg-weapon .seg-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.weapon) === state.weaponIdx);
  });
  document.querySelectorAll('#seg-preset .seg-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.preset) === state.presetIdx);
  });
}

// ============================================================================
// Tab 2: Live Shader Gate Lenses & Festival Twilight Slider
// ============================================================================
function renderLenses() {
  el.lensList.innerHTML = SHADER_LENSES.map(lens => `
    <button
      type="button"
      class="lens-card ${lens.mode === state.diagMode ? 'active' : ''}"
      data-mode="${lens.mode}"
    >
      <span class="lens-swatch" style="background: ${lens.swatch}"></span>
      <div class="lens-copy">
        <div class="lens-title-row">
          <span class="lens-zh">${escapeHtml(lens.zh)}</span>
          <span class="lens-code">${lens.code}</span>
        </div>
        <div class="lens-en">${escapeHtml(lens.en)}</div>
      </div>
    </button>
  `).join('');

  el.lensList.querySelectorAll('.lens-card').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      applyDiagMode(Number(btn.dataset.mode), true);
    });
  });

  renderLensLegend();
}

function renderLensLegend() {
  const lens = SHADER_LENSES.find(l => l.mode === state.diagMode) || SHADER_LENSES[0];
  el.lensLegend.innerHTML = `
    <div class="legend-title">当前检验门禁：${escapeHtml(lens.zh)}</div>
    <p class="legend-desc">${escapeHtml(lens.desc)}</p>
    <div class="legend-keys">
      ${lens.keys.map(k => `
        <span class="legend-key">
          <span class="legend-dot" style="background:${k.color}"></span>
          ${escapeHtml(k.label)}
        </span>
      `).join('')}
    </div>
  `;
}

function applyDiagMode(mode, notify = false) {
  const next = Math.max(0, Math.min(4, Math.round(mode)));
  state.diagMode = next;
  bridge.setDiagMode(next);
  el.lensList.querySelectorAll('.lens-card').forEach(c => {
    c.classList.toggle('active', Number(c.dataset.mode) === next);
  });
  renderLensLegend();
  const lens = SHADER_LENSES[next];
  if (next === 0) {
    el.teleLensChip.classList.add('hidden');
  } else {
    el.teleLensChip.textContent = lens.zh;
    el.teleLensChip.classList.remove('hidden');
  }
  if (notify) {
    showToast(`实时着色器滤镜：${lens.zh}`);
  }
}

function applyTwilight(amount, { cancelAnim = true } = {}) {
  if (cancelAnim && state.twilightAnimRaf) {
    cancelAnimationFrame(state.twilightAnimRaf);
    state.twilightAnimRaf = 0;
  }
  const v = Math.max(0, Math.min(1, Number(amount) || 0));
  state.twilight = v;
  bridge.setFestivalTwilight(v);
  const pct = Math.round(v * 100);
  el.twilightSlider.value = String(pct);
  el.twilightReadout.textContent = `${pct}%`;
  document.querySelectorAll('.preset-chip[data-twilight]').forEach(chip => {
    const target = Number(chip.dataset.twilight);
    chip.classList.toggle('active', Math.abs(target - v) < 0.06);
  });
  if (pct >= 5) {
    el.teleTwilightChip.textContent = `大潮暮光 ${pct}%`;
    el.teleTwilightChip.classList.remove('hidden');
  } else {
    el.teleTwilightChip.classList.add('hidden');
  }
  syncBodyLayoutClasses();
}

function animateTwilightTo(target, durationMs = 3000) {
  if (state.twilightAnimRaf) cancelAnimationFrame(state.twilightAnimRaf);
  const startVal = state.twilight;
  const startTime = performance.now();
  const step = now => {
    const t = Math.min(1, (now - startTime) / durationMs);
    // Smooth cubic ease-in-out
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    applyTwilight(startVal + (target - startVal) * eased, { cancelAnim: false });
    if (t < 1) {
      state.twilightAnimRaf = requestAnimationFrame(step);
    } else {
      state.twilightAnimRaf = 0;
    }
  };
  state.twilightAnimRaf = requestAnimationFrame(step);
}

// ============================================================================
// Tab 3: Live-Ops 《朔望大潮祭》 3-Beacon Ritual Tracker
// ============================================================================
function renderBeaconList() {
  el.beaconList.innerHTML = state.beacons.map(b => `
    <div class="beacon-card" data-beacon-card="${b.id}">
      <div class="beacon-ring-box">
        <svg viewBox="0 0 44 44" width="44" height="44">
          <circle class="ring-track" cx="22" cy="22" r="18" />
          <circle
            class="ring-fill"
            data-beacon-ring="${b.id}"
            cx="22" cy="22" r="18"
            stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(1)}"
            stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(1)}"
          />
        </svg>
        <span class="beacon-ring-icon" data-beacon-pct="${b.id}">0%</span>
      </div>
      <div class="beacon-info">
        <div class="beacon-name-row">
          <span class="beacon-zh">${escapeHtml(b.zh)}</span>
          <span class="beacon-state-chip" data-beacon-chip="${b.id}">待点亮</span>
        </div>
        <div class="beacon-en">${escapeHtml(b.en)} · ${escapeHtml(b.districtZh)}</div>
        <div class="beacon-dist-row">
          <span class="beacon-dir" data-beacon-dir="${b.id}">↑</span>
          <span data-beacon-dist="${b.id}">-- m</span>
          <span>(${b.center.x.toFixed(0)}, ${b.center.y.toFixed(1)}, ${b.center.z.toFixed(0)})</span>
        </div>
      </div>
      <button type="button" class="beacon-warp-btn" data-beacon-warp="${b.id}">传送导航</button>
    </div>
  `).join('');

  el.beaconList.querySelectorAll('[data-beacon-warp]').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      const b = state.beacons.find(item => item.id === btn.dataset.beaconWarp);
      if (!b) return;
      if (state.activeMapId !== 'solstice') {
        selectMap('solstice', false);
      }
      bridge.teleport(b.teleport.x, b.teleport.y, b.teleport.z, b.teleport.yaw, b.teleport.pitch);
      showToast(`已导航至：${b.zh} 近侧（7m 内自动引燃共鸣环）`);
    });
  });

  updateBeaconsDOM();
}

function triggerSolsticeFinale(manualPreview = false) {
  state.finaleTriggered = true;
  if (manualPreview) {
    state.beacons.forEach(b => {
      b.progress = 1;
      b.lit = true;
    });
    updateBeaconsDOM();
  }
  el.eventHeroCard.classList.add('complete');
  el.finaleStatusText.innerHTML =
    '<strong>朔望大潮合相达成！</strong> 全城三座烽火已完成潮汐共振，天光已平滑过渡至《朔望大潮祭·暮光灯火》庆典状态。';
  animateTwilightTo(1.0, 3200);
  showToast('✦ 朔望大潮合相达成 · SOLSTICE TIDE ALIGNMENT FINALE ✦ 暮光庆典已降临！', 'celebrate', 5200);
}

function resetSolsticeRitual() {
  state.finaleTriggered = false;
  state.beacons.forEach(b => {
    b.progress = 0;
    b.lit = false;
  });
  el.eventHeroCard.classList.remove('complete');
  el.finaleStatusText.innerHTML =
    '提示：点击任意烽火台的<strong>「传送导航」</strong>可立即抵达祭坛近侧，体验实地走入 7m 共鸣圈的完整仪式。';
  animateTwilightTo(0.0, 1400);
  updateBeaconsDOM();
  showToast('已重置《朔望大潮祭》三烽火仪式，天光恢复黄金时刻日落');
}

function tickRitualBeacons(telemetry, dtSec) {
  const onSolstice = (telemetry.mapId || state.activeMapId) === 'solstice';
  if (!onSolstice) {
    el.beaconProxHud.classList.add('hidden');
    return;
  }

  let closestActive = null;
  let litCount = 0;

  for (const b of state.beacons) {
    const dx = telemetry.x - b.center.x;
    const dy = telemetry.y - b.center.y;
    const dz = telemetry.z - b.center.z;
    const dist = Math.hypot(dx, dy, dz);
    b.dist = dist;
    b.relArrow = relativeDirectionArrow(telemetry.x, telemetry.z, telemetry.yaw, b.center.x, b.center.z);

    if (!b.lit) {
      if (dist <= BEACON_IGNITE_RADIUS) {
        b.progress = Math.min(1, b.progress + dtSec / BEACON_IGNITE_SECONDS);
        if (b.progress >= 1) {
          b.lit = true;
          b.progress = 1;
          const nowLit = state.beacons.filter(x => x.lit).length;
          showToast(`🔥 已点燃 ${b.zh} (${b.en}) · 仪式进度 ${nowLit}/3`, 'celebrate', 3800);
          // Subtle warm mood boost for each ignited beacon before the 3/3 finale
          if (nowLit < 3 && state.twilight < nowLit * 0.24) {
            animateTwilightTo(nowLit * 0.24, 1000);
          }
        }
      } else if (b.progress > 0) {
        b.progress = Math.max(0, b.progress - dtSec * 0.45);
      }

      if (dist <= BEACON_APPROACH_RADIUS && (!closestActive || dist < closestActive.dist)) {
        closestActive = b;
      }
    }

    if (b.lit) litCount += 1;
  }

  if (litCount === state.beacons.length && !state.finaleTriggered) {
    triggerSolsticeFinale(false);
  }

  // Update floating Proximity HUD Banner
  if (closestActive && !closestActive.lit && !state.splashOpen) {
    const pct = Math.round(closestActive.progress * 100);
    const offset = RING_CIRCUMFERENCE * (1 - closestActive.progress);
    el.proxRingFill.setAttribute('stroke-dashoffset', offset.toFixed(2));
    el.proxPct.textContent = `${pct}%`;
    if (closestActive.dist <= BEACON_IGNITE_RADIUS) {
      el.proxTitle.textContent = `${closestActive.zh} · 正在引燃共鸣…`;
      el.proxSub.textContent = `距离 ${closestActive.dist.toFixed(1)}m · 保持在 7.0m 祭坛范围内`;
    } else {
      const gap = Math.max(0.1, closestActive.dist - BEACON_IGNITE_RADIUS);
      el.proxTitle.textContent = `${closestActive.zh} · 即将抵达 (${closestActive.relArrow})`;
      el.proxSub.textContent = `距 7.0m 共鸣环仅 ${gap.toFixed(1)}m · 向前迈步即可点燃`;
    }
    el.beaconProxHud.classList.remove('hidden');
  } else {
    el.beaconProxHud.classList.add('hidden');
  }

  updateBeaconsDOM();
}

function updateBeaconsDOM() {
  const litCount = state.beacons.filter(b => b.lit).length;
  el.topBeaconCount.textContent = `${litCount}/${state.beacons.length}`;
  el.eventProgressPill.textContent = `${litCount} / ${state.beacons.length} 烽火已燃`;
  el.eventProgressFill.style.width = `${Math.round((litCount / state.beacons.length) * 100)}%`;

  for (const b of state.beacons) {
    const card = el.beaconList.querySelector(`[data-beacon-card="${b.id}"]`);
    if (!card) continue;
    const ring = card.querySelector(`[data-beacon-ring="${b.id}"]`);
    const pctEl = card.querySelector(`[data-beacon-pct="${b.id}"]`);
    const chipEl = card.querySelector(`[data-beacon-chip="${b.id}"]`);
    const dirEl = card.querySelector(`[data-beacon-dir="${b.id}"]`);
    const distEl = card.querySelector(`[data-beacon-dist="${b.id}"]`);

    const isNear = !b.lit && b.dist <= BEACON_IGNITE_RADIUS;
    card.classList.toggle('lit', b.lit);
    card.classList.toggle('near', isNear);

    const offset = RING_CIRCUMFERENCE * (1 - b.progress);
    ring.setAttribute('stroke-dashoffset', offset.toFixed(2));
    pctEl.textContent = b.lit ? '✓' : `${Math.round(b.progress * 100)}%`;
    chipEl.textContent = b.lit ? '已点燃 · LIT' : (isNear ? '引燃中…' : '待点亮');
    dirEl.textContent = b.relArrow;
    distEl.textContent = Number.isFinite(b.dist) && b.dist < 900 ? `${b.dist.toFixed(1)} m` : '-- m';
  }
}

// ============================================================================
// Tab 4: Deterministic 2-Layer, 10-Pillar Gate Dashboard
// ============================================================================
async function loadGateData(showFeedback = false) {
  el.gateStatusHeadline.textContent = '正在读取 ./gate-data.json…';
  el.gateOverallPill.className = 'gate-badge pending';
  el.gateOverallPill.textContent = 'LOADING';

  try {
    const res = await fetch(`./gate-data.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.gateData = data;
    renderGateDashboard(data);
    if (showFeedback) showToast('已刷新确定性门禁数据 (gate-data.json)');
  } catch (err) {
    el.gateStatusHeadline.textContent = '尚未生成 gate-data.json';
    el.gateMetaSub.textContent = `读取失败 (${err?.message || err}) · 可运行 Rust --gate 后刷新`;
    el.gateOverallPill.className = 'gate-badge pending';
    el.gateOverallPill.textContent = 'PENDING';
    el.gateDashboardContent.innerHTML = `
      <div class="gate-card">
        <div class="gate-card-title">等待 Rust 确定性门禁产物</div>
        <p class="legend-desc">
          运行 <code>ember-quay --gate</code> 并将生成的 <code>gate-report.json</code> 同步至 <code>rust/web/gate-data.json</code> 后，点击右上角刷新按钮即可查看完整的双层十柱量化结果。
        </p>
      </div>
    `;
  }
}

function renderGateDashboard(data) {
  const summary = data?.summary || data || {};
  const isPlaceholder = data?._status === 'pending_gate_run';
  const failures = Array.isArray(summary.failures) ? summary.failures : [];
  const openWorld = summary.cinematic_open_world || summary.cinematicOpenWorld || null;

  const overallPass = !isPlaceholder && failures.length === 0 && (openWorld ? openWorld.all_passed !== false : true);
  if (isPlaceholder) {
    el.gateOverallPill.className = 'gate-badge pending';
    el.gateOverallPill.textContent = 'SCHEMA PREVIEW';
    el.gateStatusHeadline.textContent = '双层 10 柱架构就绪 · 待写入实测数据';
  } else if (overallPass) {
    el.gateOverallPill.className = 'gate-badge pass';
    el.gateOverallPill.textContent = 'ALL PASS';
    el.gateStatusHeadline.textContent = `全套门禁 0 失败通过 · ${summary.comfort_segments ?? 0} 段舒缓采样`;
  } else {
    el.gateOverallPill.className = 'gate-badge fail';
    el.gateOverallPill.textContent = `${failures.length} FAIL`;
    el.gateStatusHeadline.textContent = `发现 ${failures.length} 项门禁超限，需修复`;
  }
  el.gateMetaSub.textContent = `Adapter: ${summary.adapter || 'Unknown'} · Surface ${summary.surface_sequences ?? 0} · Viewmodel ${summary.viewmodel_checks ?? 0}`;

  const wc = summary.worst_comfort || {};
  const scale = openWorld?.scale || {};
  const landmarks = Array.isArray(openWorld?.landmark_visibility) ? openWorld.landmark_visibility : [];
  const values = Array.isArray(openWorld?.value_hierarchy) ? openWorld.value_hierarchy : [];
  const combatBands = Array.isArray(openWorld?.combat_band) ? openWorld.combat_band : [];
  const actors = Array.isArray(openWorld?.open_world_actors) ? openWorld.open_world_actors : [];
  const districts = Array.isArray(openWorld?.grayscale_districts) ? openWorld.grayscale_districts : [];
  const grayPairs = Array.isArray(openWorld?.grayscale_wayfinding) ? openWorld.grayscale_wayfinding : [];
  const atmos = Array.isArray(openWorld?.atmospheric_depth) ? openWorld.atmospheric_depth : [];
  const palettes = Array.isArray(openWorld?.palette_discipline) ? openWorld.palette_discipline : [];

  const heroVal = values[0] || {};
  const heroPal = palettes[0] || {};
  const worstGlare = combatBands.reduce((m, r) => Math.max(m, r.glare_ratio || 0), 0);
  const worstClutter = combatBands.reduce((m, r) => Math.max(m, r.edge_clutter_ratio || 0), 0);
  const minSkyContrast = landmarks.length
    ? Math.min(...landmarks.map(l => Number(l.skyline_contrast) || 0))
    : NaN;
  const minUpperNonSky = landmarks.length
    ? Math.min(...landmarks.map(l => Number(l.upper_non_sky_ratio) || 0))
    : NaN;
  const worstAtmos = atmos.length
    ? atmos.reduce((a, b) => ((a.separation_score ?? 1) < (b.separation_score ?? 1) ? a : b))
    : {};

  const badgeHtml = (passed) => {
    if (isPlaceholder) return '<span class="gate-badge pending">PREVIEW</span>';
    return passed
      ? '<span class="gate-badge pass">PASS</span>'
      : '<span class="gate-badge fail">FAIL</span>';
  };

  const comfortPass =
    (wc.repeated_flash_area ?? 0) <= 0.01 &&
    (wc.fine_line_area ?? 0) <= 0.08 &&
    (wc.unstable_luma_area ?? 0) <= 0.02 &&
    (wc.screen_pulse_area ?? 0) <= 0.10 &&
    (wc.exposure_jump ?? 0) <= 0.18;

  const surfacePass = (summary.worst_surface_peak ?? 0) <= 48.0;
  const vmPass = (summary.worst_viewmodel_spike_ratio ?? 0) <= 0.015;
  const landmarkPass = landmarks.length > 0 && landmarks.every(l => l.passed);
  const valuePass = values.length > 0 && values.every(v => v.passed);
  const combatPass = combatBands.length > 0 && combatBands.every(c => c.passed) &&
    actors.every(a => (a.body_contrast ?? 0) >= 0.5 && (a.head_contrast ?? 0) >= 0.5);
  const grayPass = grayPairs.length > 0 && grayPairs.every(g => g.passed);
  const atmosPass = atmos.length > 0 && atmos.every(a => a.passed);
  const palPass = palettes.length > 0 && palettes.every(p => p.passed);

  // Build 4x4 Grayscale Dissimilarity Matrix
  const pairLookup = new Map();
  for (const row of grayPairs) {
    pairLookup.set(`${row.view_a}|${row.view_b}`, row);
    pairLookup.set(`${row.view_b}|${row.view_a}`, row);
  }
  const matrixHtml = districts.length >= 2 ? `
    <div class="dissim-matrix">
      <div class="dm-head"></div>
      ${districts.map(d => `<div class="dm-head">${escapeHtml(DISTRICT_SHORT_LABELS[d] || d)}</div>`).join('')}
      ${districts.map(r => `
        <div class="dm-row-lbl">${escapeHtml(DISTRICT_SHORT_LABELS[r] || r)}</div>
        ${districts.map(c => {
          if (r === c) return '<div class="dm-cell diag">—</div>';
          const hit = pairLookup.get(`${r}|${c}`);
          if (!hit) return '<div class="dm-cell diag">--</div>';
          return `<div class="dm-cell ${hit.passed ? 'pass' : 'fail'}">${hit.dissimilarity.toFixed(2)}</div>`;
        }).join('')}
      `).join('')}
    </div>
  ` : '<div class="gate-card-sub">等待 4 区灰度样本数据…</div>';

  // Chiaroscuro P10/P50/P95 markers on 0..255 scale
  const p10Pct = Math.max(0, Math.min(100, ((heroVal.p10 ?? 0) / 255) * 100));
  const p50Pct = Math.max(0, Math.min(100, ((heroVal.p50 ?? 128) / 255) * 100));
  const p95Pct = Math.max(0, Math.min(100, ((heroVal.p95 ?? 220) / 255) * 100));

  // 60-30-10 Palette widths
  const nPct = Math.round((heroPal.neutral_ratio ?? 0.63) * 100);
  const mPct = Math.round((heroPal.mid_chroma_ratio ?? 0.31) * 100);
  const aPct = Math.max(0, 100 - nPct - mPct);

  el.gateDashboardContent.innerHTML = `
    ${failures.length > 0 ? `
      <div class="gate-card" style="border-color: rgba(239, 90, 90, 0.55)">
        <div class="gate-card-title" style="color:#ff9c9c">门禁失败项 (${failures.length})</div>
        ${failures.slice(0, 6).map(f => `<div class="gate-card-sub" style="color:#ffb6b6">• ${escapeHtml(f)}</div>`).join('')}
      </div>
    ` : ''}

    <div class="gate-layer-label">
      <span>LAYER 1 · 视觉舒缓、抗闪烁与工程底线</span>
      <span>4 Pillars</span>
    </div>

    <!-- Pillar 1: Visual Comfort -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">1. 视觉舒缓门禁 (Visual Comfort)</div>
          <div class="gate-card-sub">全 7 图 ${summary.comfort_segments ?? 0} 段旋转与平移采样的最差值</div>
        </div>
        ${badgeHtml(comfortPass)}
      </div>
      <div class="kv-grid tri">
        <div class="kv-cell">
          <span class="kv-k">重复闪光</span>
          <span class="kv-v ${(wc.repeated_flash_area ?? 0) <= 0.01 ? 'ok' : 'bad'}">${fmtPct(wc.repeated_flash_area, 2)}</span>
          <span class="kv-budget">≤ 1.00%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">细线摩尔纹</span>
          <span class="kv-v ${(wc.fine_line_area ?? 0) <= 0.08 ? 'ok' : 'bad'}">${fmtPct(wc.fine_line_area, 2)}</span>
          <span class="kv-budget">≤ 8.00%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">不稳定亮度</span>
          <span class="kv-v ${(wc.unstable_luma_area ?? 0) <= 0.02 ? 'ok' : 'bad'}">${fmtPct(wc.unstable_luma_area, 2)}</span>
          <span class="kv-budget">≤ 2.00%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">全屏脉动</span>
          <span class="kv-v ${(wc.screen_pulse_area ?? 0) <= 0.10 ? 'ok' : 'bad'}">${fmtPct(wc.screen_pulse_area, 2)}</span>
          <span class="kv-budget">≤ 10.0%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">曝光跳变</span>
          <span class="kv-v ${(wc.exposure_jump ?? 0) <= 0.18 ? 'ok' : 'bad'}">${fmtPct(wc.exposure_jump, 2)}</span>
          <span class="kv-budget">≤ 18.0%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">视点覆盖</span>
          <span class="kv-v ok">7 Maps</span>
          <span class="kv-budget">零跳过</span>
        </div>
      </div>
    </div>

    <!-- Pillar 2 & 4: Surface Anti-Flicker + Viewmodel/Preset -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">2 &amp; 4. 转向抗闪烁、武器与分辨率缩放</div>
          <div class="gate-card-sub">Surface Anti-Flicker · 14 Viewmodel Poses · Multi-Preset</div>
        </div>
        ${badgeHtml(surfacePass && vmPass)}
      </div>
      <div class="kv-grid tri">
        <div class="kv-cell">
          <span class="kv-k">表面最差峰值</span>
          <span class="kv-v ${surfacePass ? 'ok' : 'bad'}">${fmtNum(summary.worst_surface_peak, 1)}</span>
          <span class="kv-budget">≤ 48.0 (${summary.surface_sequences ?? 0} 序列)</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">武器尖刺比</span>
          <span class="kv-v ${vmPass ? 'ok' : 'bad'}">${fmtPct(summary.worst_viewmodel_spike_ratio, 2)}</span>
          <span class="kv-budget">≤ 1.50% (${summary.viewmodel_checks ?? 0} 姿态)</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">缩放画质档</span>
          <span class="kv-v ok">${summary.preset_checks ?? 0} 档</span>
          <span class="kv-budget">2K / Eco / 1080p</span>
        </div>
      </div>
    </div>

    <!-- Pillar 3: Open-World Scale & Connectivity -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">3. 开放世界尺度与三维连通性 (Scale &amp; Budget)</div>
          <div class="gate-card-sub">Solstice Citadel vs 最大旧图 Harbor (3,336 m²)</div>
        </div>
        ${badgeHtml(scale.passed !== false)}
      </div>
      <div class="kv-grid tri">
        <div class="kv-cell">
          <span class="kv-k">可游玩面积</span>
          <span class="kv-v warn">${scale.area_m2 ? Math.round(scale.area_m2).toLocaleString() : '16,864'} m²</span>
          <span class="kv-budget">${fmtNum(scale.area_ratio_vs_max_legacy || 5.06, 2)}× (≥ 4.0×)</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">长 × 宽比例</span>
          <span class="kv-v ok">${fmtNum(scale.width_ratio_vs_max_legacy || 2.27, 2)}× / ${fmtNum(scale.depth_ratio_vs_max_legacy || 2.23, 2)}×</span>
          <span class="kv-budget">${scale.width_m ?? 136}×${scale.depth_m ?? 124}m</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">几何与显存</span>
          <span class="kv-v ok">${scale.triangles ? (scale.triangles / 1000).toFixed(1) + 'K' : '--'}</span>
          <span class="kv-budget">${fmtNum(scale.gpu_geometry_mb, 2)} MB · ${scale.spawns ?? 24} 出生点</span>
        </div>
      </div>
    </div>

    <div class="gate-layer-label">
      <span>LAYER 2 · 电影级开放世界六大美学柱</span>
      <span>6 Pillars</span>
    </div>

    <!-- Pillar 5: Landmark Visibility & Triangulation -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">5. 地标三角定位可见性 (Landmark Triangulation)</div>
          <div class="gate-card-sub">四方位外围抵近机位对 52m 星晷大钟塔的剪影对比</div>
        </div>
        ${badgeHtml(landmarkPass)}
      </div>
      <div class="kv-grid">
        <div class="kv-cell">
          <span class="kv-k">最低天际线对比 ΔY</span>
          <span class="kv-v ${minSkyContrast >= 20 ? 'ok' : 'bad'}">${fmtNum(minSkyContrast, 1)}</span>
          <span class="kv-budget">预算 ≥ 20.0 (${landmarks.length} 方位)</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">上屏非天空构图占比</span>
          <span class="kv-v ok">${fmtPct(minUpperNonSky, 1)}</span>
          <span class="kv-budget">y ∈ [5%, 45%] 宏观剪影</span>
        </div>
      </div>
      ${landmarks.length ? `
        <div class="kv-grid">
          ${landmarks.map(l => {
            const labels = {
              south_quay: '南闸抵近',
              west_salt: '西盐仓梯田',
              east_drydock: '东船坞作坊',
              north_bastion: '北岬烽火台',
            };
            return `
              <div class="kv-cell">
                <span class="kv-k">${escapeHtml(labels[l.view] || l.view)}</span>
                <span class="kv-v ${l.passed ? 'ok' : 'bad'}">ΔY ${fmtNum(l.skyline_contrast, 1)}</span>
                <span class="kv-budget">上屏 ${fmtPct(l.upper_non_sky_ratio, 0)}</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>

    <!-- Pillar 6: Chiaroscuro Value Hierarchy -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">6. 明暗层次影调结构 (Chiaroscuro Value Hierarchy)</div>
          <div class="gate-card-sub">P10 暗部锚点 / P50 主体中调 / P95 高光峰值分布</div>
        </div>
        ${badgeHtml(valuePass)}
      </div>
      <div class="luma-scale-wrap">
        <div class="luma-gradient-bar" title="0–255 亮度轴">
          <span class="luma-marker p10" style="left:${p10Pct.toFixed(1)}%" title="P10"></span>
          <span class="luma-marker p50" style="left:${p50Pct.toFixed(1)}%" title="P50"></span>
          <span class="luma-marker p95" style="left:${p95Pct.toFixed(1)}%" title="P95"></span>
        </div>
        <div class="luma-marker-labels">
          <span style="color:#7db8ff">P10: ${fmtNum(heroVal.p10, 0)}</span>
          <span style="color:#7ee9dc">P50: ${fmtNum(heroVal.p50, 0)}</span>
          <span style="color:#f7d694">P95: ${fmtNum(heroVal.p95, 0)}</span>
          <span>跨度: ${fmtNum(heroVal.dynamic_range, 0)} (≥105)</span>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv-cell">
          <span class="kv-k">高光过曝 (Y ≥ 250)</span>
          <span class="kv-v ${(heroVal.clipped_white_ratio ?? 0) <= 0.045 ? 'ok' : 'bad'}">${fmtPct(heroVal.clipped_white_ratio, 2)}</span>
          <span class="kv-budget">≤ 4.50%</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">死黑裁切 (Y ≤ 6)</span>
          <span class="kv-v ${(heroVal.crushed_black_ratio ?? 0) <= 0.05 ? 'ok' : 'bad'}">${fmtPct(heroVal.crushed_black_ratio, 2)}</span>
          <span class="kv-budget">≤ 5.00%</span>
        </div>
      </div>
    </div>

    <!-- Pillar 7: Combat-Band Quietness & 5m/16m/30m Actor Contrast -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">7. 交火带安静度与 5m/16m/30m 角色可读性</div>
          <div class="gate-card-sub">Combat-Band Quietness &amp; Open-World Actor Contrast</div>
        </div>
        ${badgeHtml(combatPass)}
      </div>
      <div class="kv-grid">
        <div class="kv-cell">
          <span class="kv-k">交火带眩光比</span>
          <span class="kv-v ${worstGlare <= 0.035 ? 'ok' : 'bad'}">${fmtPct(worstGlare, 2)}</span>
          <span class="kv-budget">≤ 3.50% (Y &gt; 212)</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">边缘杂讯比</span>
          <span class="kv-v ${worstClutter <= 0.12 ? 'ok' : 'bad'}">${fmtPct(worstClutter, 2)}</span>
          <span class="kv-budget">≤ 12.0% (|∇Y| &gt; 42)</span>
        </div>
      </div>
      <div class="contrast-rows">
        ${actors.map(a => {
          const bodyPct = Math.min(100, Math.round((a.body_contrast || 0) * 100));
          const headPct = Math.min(100, Math.round((a.head_contrast || 0) * 100));
          return `
            <div class="contrast-row" style="grid-template-columns: 62px 1fr 82px">
              <span style="color:var(--text-secondary)">${fmtNum(a.distance, 0)}m 视距</span>
              <div class="contrast-track" title="躯干 ${bodyPct}% / 头部 ${headPct}% (门禁 ≥ 50%)">
                <div class="contrast-fill" style="width:${bodyPct}%"></div>
                <span class="contrast-threshold" title="50% 门禁线"></span>
              </div>
              <span style="font-family:var(--font-mono);color:var(--teal-bright);text-align:right">${bodyPct}%/${headPct}%</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Pillar 8: Grayscale District Dissimilarity Matrix -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">8. 去色灰度五区辨路矩阵 (Grayscale Wayfinding)</div>
          <div class="gate-card-sub">最小两两结构差异度 ${fmtNum(openWorld?.min_grayscale_dissimilarity, 2)} · 门禁 ≥ 0.22</div>
        </div>
        ${badgeHtml(grayPass)}
      </div>
      ${matrixHtml}
    </div>

    <!-- Pillar 9: Atmospheric Depth Attenuation -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">9. 开放世界大气纵深衰减 (Atmospheric Depth)</div>
          <div class="gate-card-sub">前景 vs 远景地平线的微对比与色度空气透视剥离</div>
        </div>
        ${badgeHtml(atmosPass)}
      </div>
      <div class="kv-grid tri">
        <div class="kv-cell">
          <span class="kv-k">对比度衰减</span>
          <span class="kv-v ok">${fmtPct(worstAtmos.contrast_attenuation, 1)}</span>
          <span class="kv-budget">近 ${fmtNum(worstAtmos.near_contrast, 1)} → 远 ${fmtNum(worstAtmos.far_contrast, 1)}</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">色度空气柔化</span>
          <span class="kv-v ok">${fmtPct(worstAtmos.chroma_attenuation, 1)}</span>
          <span class="kv-budget">近 ${fmtNum(worstAtmos.near_chroma, 2)} → 远 ${fmtNum(worstAtmos.far_chroma, 2)}</span>
        </div>
        <div class="kv-cell">
          <span class="kv-k">纵深剥离分</span>
          <span class="kv-v warn">${fmtNum(worstAtmos.separation_score, 2)}</span>
          <span class="kv-budget">前/中/后景分层</span>
        </div>
      </div>
    </div>

    <!-- Pillar 10: 60-30-10 Palette Discipline Bar -->
    <div class="gate-card">
      <div class="gate-card-head">
        <div>
          <div class="gate-card-title">10. 60-30-10 色彩纪律分布 (Palette Discipline)</div>
          <div class="gate-card-sub">中性石材基底 / 暖色主题中彩 / 高饱和点缀色比例</div>
        </div>
        ${badgeHtml(palPass)}
      </div>
      <div class="palette-bar" role="img" aria-label="60-30-10 色彩比例条">
        <div class="pal-seg neutral" style="width:${nPct}%" title="中性基底 ${nPct}%"></div>
        <div class="pal-seg mid" style="width:${mPct}%" title="主题中彩 ${mPct}%"></div>
        <div class="pal-seg accent" style="width:${aPct}%" title="高饱和点缀 ${aPct}%"></div>
      </div>
      <div class="palette-legend">
        <div class="pal-item">
          <strong>${nPct}%</strong>
          <span>中性基底 (40–90%)</span>
        </div>
        <div class="pal-item">
          <strong>${mPct}%</strong>
          <span>主题中彩 (8–52%)</span>
        </div>
        <div class="pal-item">
          <strong>${aPct}%</strong>
          <span>点缀亮色 (≤ 12%)</span>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// Telemetry & Live World Polling Loop
// ============================================================================
function pollTelemetry() {
  const now = performance.now();
  const dtSec = Math.min(0.25, Math.max(0.01, (now - state.lastTickMs) / 1000));
  state.lastTickMs = now;

  const t = bridge.getTelemetry();

  // Sync map badge if Rust switched map via keyboard shortcut
  if (t.mapId && t.mapId !== state.activeMapId && ALL_MAPS.some(m => m.id === t.mapId)) {
    state.activeMapId = t.mapId;
    syncMapHeaderUI(t.mapId);
  }

  // Sync Rust weapon / preset / bot hotkey changes back into drawer UI
  let controlsDirty = false;
  if (Number.isInteger(t.weaponIdx) && t.weaponIdx !== state.weaponIdx) {
    state.weaponIdx = t.weaponIdx;
    controlsDirty = true;
  }
  if (Number.isInteger(t.presetIdx) && t.presetIdx !== state.presetIdx) {
    state.presetIdx = t.presetIdx;
    controlsDirty = true;
  }
  if (Number.isInteger(t.botCount) && t.botCount !== state.botCount && document.activeElement !== el.botSlider) {
    state.botCount = t.botCount;
    controlsDirty = true;
  }
  if (controlsDirty) {
    syncControlsUI();
    syncBodyLayoutClasses();
  }

  // Bidirectional sync when Rust pauses/resumes via Esc or Enter in Combat Mode
  const rustPaused = Boolean(t.paused);
  if (bridge.ready && !state.splashOpen && !state.tourMode && t.playing) {
    if (rustPaused && !state.lastRustPaused && !state.drawerOpen) {
      setDrawerOpen(true, { syncPause: false });
      showToast('对局已暂停 · 点击画面或按 Tab 继续实战');
    } else if (!rustPaused && state.lastRustPaused && state.drawerOpen) {
      setDrawerOpen(false, { syncPause: false });
    }
  }
  state.lastRustPaused = rustPaused;

  // Update telemetry pill
  el.teleFps.textContent = Number.isFinite(t.fps) && t.fps > 0 ? Math.round(t.fps) : '--';
  el.teleMs.textContent = Number.isFinite(t.frameMs) && t.frameMs > 0 ? t.frameMs.toFixed(1) : '--';
  el.teleTris.textContent = fmtTris(t.visibleTris);
  el.teleChunks.textContent = (t.totalChunks > 0) ? `${t.visibleChunks}/${t.totalChunks}` : '--/--';
  if (t.adapter) {
    el.teleAdapter.textContent = t.adapter;
    el.teleAdapter.title = t.adapter;
  }

  // Update live Zone Callout Pill
  const x = Number(t.x) || 0;
  const y = Number(t.y) || 0;
  const z = Number(t.z) || 0;
  el.zoneCoords.textContent = `${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`;
  el.zoneTierBadge.textContent = tierLabel(y);

  if ((t.mapId || state.activeMapId) === 'solstice') {
    const district = resolveSolsticeDistrict(x, z);
    if (district.id !== state.activeDistrictId) {
      state.activeDistrictId = district.id;
      el.zoneNameZh.textContent = district.zh;
      el.zoneNameEn.textContent = district.en;
      el.zoneAccentDot.style.background = district.accent;
      el.zonePill.classList.remove('zone-flash');
      void el.zonePill.offsetWidth;
      el.zonePill.classList.add('zone-flash');
    }
  }

  // Sync pointer lock badge
  const isLocked = document.pointerLockElement === el.canvas || Boolean(t.pointerLocked);
  if (isLocked && state.dragLookFallback) {
    state.dragLookFallback = false;
    el.dragFallbackBadge.classList.add('hidden');
  }

  // Update Live-Ops 3-Beacon proximity & ignition state
  tickRitualBeacons(t, dtSec);
}

// ============================================================================
// Event Wiring & Input Isolation (HUD NEVER Steals Pointer Lock!)
// ============================================================================
function wireEventHandlers() {
  // Isolate interactive UI containers so clicking controls never propagates to #eq-canvas
  for (const container of [el.studioDrawer, el.splashOverlay, document.getElementById('top-right-controls'), document.getElementById('top-left-hud')]) {
    if (!container) continue;
    for (const evName of ['mousedown', 'pointerdown', 'mouseup', 'click', 'wheel']) {
      container.addEventListener(evName, e => e.stopPropagation());
    }
  }

  // Splash CTAs
  document.getElementById('btn-start-combat').addEventListener('click', e => {
    e.currentTarget.blur();
    enterCombatMode();
  });
  document.getElementById('btn-start-tour').addEventListener('click', e => {
    e.currentTarget.blur();
    enterExploreTourMode();
  });

  // Top-right quick controls
  el.btnToggleDrawer.addEventListener('click', e => {
    e.currentTarget.blur();
    if (state.splashOpen) {
      enterExploreTourMode();
    } else {
      setDrawerOpen(!state.drawerOpen);
    }
  });
  el.btnCloseDrawer.addEventListener('click', e => {
    e.currentTarget.blur();
    setDrawerOpen(false);
  });

  el.btnModePill.addEventListener('click', e => {
    e.currentTarget.blur();
    if (state.tourMode) {
      state.tourMode = false;
      state.botCount = Math.max(1, state.combatBotsSaved || 6);
      bridge.setTourMode(false);
      bridge.setBotCount(state.botCount);
      showToast(`已切换至实战模式 (${state.botCount} Bot)`);
    } else {
      state.combatBotsSaved = Math.max(1, state.botCount);
      state.tourMode = true;
      state.botCount = 0;
      bridge.setTourMode(true);
      bridge.setBotCount(0);
      showToast('已切换至和平漫游模式 (0 Bot)');
    }
    syncControlsUI();
    syncBodyLayoutClasses();
  });

  el.btnEventPill.addEventListener('click', e => {
    e.currentTarget.blur();
    if (state.splashOpen) {
      state.splashOpen = false;
      el.splashOverlay.classList.add('dismissed');
      bridge.resumePlay();
    }
    setActiveTab('liveops');
    setDrawerOpen(true, { syncPause: !state.tourMode });
  });

  // Drawer tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      setActiveTab(btn.dataset.tab);
    });
  });

  // Mode segmented toggle
  document.querySelectorAll('#seg-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      const wantTour = btn.dataset.mode === 'tour';
      state.tourMode = wantTour;
      if (wantTour) {
        if (state.botCount > 0) state.combatBotsSaved = state.botCount;
        state.botCount = 0;
        bridge.setTourMode(true);
        bridge.setBotCount(0);
      } else {
        state.botCount = Math.max(1, state.combatBotsSaved || 6);
        bridge.setTourMode(false);
        bridge.setBotCount(state.botCount);
      }
      syncControlsUI();
      syncBodyLayoutClasses();
    });
  });

  // Bot count slider + steppers
  const setBots = val => {
    const clamped = Math.max(0, Math.min(10, val));
    state.botCount = clamped;
    if (clamped > 0) {
      state.combatBotsSaved = clamped;
      if (state.tourMode) {
        state.tourMode = false;
        bridge.setTourMode(false);
      }
    }
    bridge.setBotCount(clamped);
    syncControlsUI();
    syncBodyLayoutClasses();
  };
  el.botSlider.addEventListener('input', () => setBots(Number(el.botSlider.value)));
  document.getElementById('btn-bot-dec').addEventListener('click', e => {
    e.currentTarget.blur();
    setBots(state.botCount - 1);
  });
  document.getElementById('btn-bot-inc').addEventListener('click', e => {
    e.currentTarget.blur();
    setBots(state.botCount + 1);
  });

  // Weapon selector
  document.querySelectorAll('#seg-weapon .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      const idx = Number(btn.dataset.weapon);
      state.weaponIdx = idx;
      bridge.setWeapon(idx);
      syncControlsUI();
    });
  });

  // Render preset selector
  document.querySelectorAll('#seg-preset .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.blur();
      const idx = Number(btn.dataset.preset);
      state.presetIdx = idx;
      bridge.setRenderPreset(idx);
      syncControlsUI();
      showToast(`已切换渲染档位：${btn.textContent}`);
    });
  });

  document.getElementById('btn-resume-canvas').addEventListener('click', e => {
    e.currentTarget.blur();
    setDrawerOpen(false);
    bridge.resumePlay();
    if (!state.tourMode) {
      tryRequestPointerLock();
    }
  });

  document.getElementById('btn-show-splash').addEventListener('click', e => {
    e.currentTarget.blur();
    showSplashCard();
  });

  // Twilight mood slider & quick presets
  el.twilightSlider.addEventListener('input', () => {
    applyTwilight(Number(el.twilightSlider.value) / 100);
  });
  document.querySelectorAll('.preset-chip[data-twilight]').forEach(chip => {
    chip.addEventListener('click', () => {
      chip.blur();
      animateTwilightTo(Number(chip.dataset.twilight), 900);
    });
  });

  // Live-Ops Finale preview & Reset
  document.getElementById('btn-trigger-finale').addEventListener('click', e => {
    e.currentTarget.blur();
    triggerSolsticeFinale(true);
  });
  document.getElementById('btn-reset-ritual').addEventListener('click', e => {
    e.currentTarget.blur();
    resetSolsticeRitual();
  });

  // Gate Dashboard reload
  document.getElementById('btn-reload-gates').addEventListener('click', e => {
    e.currentTarget.blur();
    loadGateData(true);
  });

  // Canvas interaction: in Combat Mode, clicking canvas closes drawer & locks pointer;
  // in Tour Mode, dragging on canvas rotates camera seamlessly while keeping Studio Drawer open!
  el.canvas.addEventListener('mousedown', () => {
    if (state.splashOpen) return;
    if (document.activeElement && document.activeElement !== el.canvas && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (state.drawerOpen && !state.tourMode) {
      setDrawerOpen(false, { syncPause: false });
    }
    bridge.resumePlay();
    if (!state.tourMode && document.pointerLockElement !== el.canvas) {
      tryRequestPointerLock();
    }
  });

  // Pointer lock lifecycle listeners
  document.addEventListener('pointerlockerror', () => {
    enableDragLookFallback(true);
  });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === el.canvas;
    if (locked) {
      state.dragLookFallback = false;
      el.dragFallbackBadge.classList.add('hidden');
    }
  });

  // Global keyboard shortcuts (capture phase for Tab so focus never traps in browser chrome)
  window.addEventListener('keydown', e => {
    if (e.code === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      if (state.splashOpen) {
        enterExploreTourMode();
      } else {
        setDrawerOpen(!state.drawerOpen);
      }
      return;
    }

    if (e.code === 'Escape' && state.drawerOpen && !state.splashOpen) {
      setDrawerOpen(false);
      return;
    }

    // Quick shader lens switching with Alt+0..4
    if (e.altKey && e.code.startsWith('Digit')) {
      const n = Number(e.code.replace('Digit', ''));
      if (n >= 0 && n <= 4) {
        e.preventDefault();
        applyDiagMode(n, true);
      }
    }
  }, true);
}

// ============================================================================
// Bootstrap Sequence
// ============================================================================
async function boot() {
  renderPoiGrid();
  renderMapList();
  renderLenses();
  renderBeaconList();
  syncMapHeaderUI(INITIAL_MAP);
  syncControlsUI();
  syncBodyLayoutClasses();
  wireEventHandlers();

  // Load deterministic gate dashboard in parallel with WASM init
  loadGateData(false);

  // Start Rust WASM engine defaulting to `solstice`
  const result = await bridge.init('eq-canvas', INITIAL_MAP, WS_URL);

  el.bootBanner.classList.add('hidden');
  if (result.ok) {
    el.splashEngineStatus.classList.remove('loading');
    el.splashEngineStatus.classList.add('ready');
    el.splashEngineText.textContent = 'Rust 2K WebGPU/WebGL2 引擎已就绪';
    // Ensure peaceful initial showcase framing on the Hero Arrival vista
    bridge.setTourMode(true);
    bridge.setBotCount(0);
    if (INITIAL_MAP === 'solstice') {
      const hero = SOLSTICE_POIS.find(p => p.id === 'hero_arrival');
      if (hero) bridge.teleport(hero.x, hero.y, hero.z, hero.yaw, hero.pitch);
    }
  } else {
    el.splashEngineStatus.classList.remove('loading');
    el.splashEngineStatus.classList.add('fallback');
    el.splashEngineText.textContent = 'UI 预览模式（待编译 ./pkg/ember_quay_web.js）';
  }

  // Keep telemetry, zone callout, and 3-beacon tracker updating smoothly (~16 Hz)
  pollTelemetry();
  window.setInterval(pollTelemetry, 62);
}

boot();
