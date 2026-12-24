// Persistence, save-corruption recovery, daily seed, and unlock progression for Expedition.
// Only stores choices and progression—never permanent damage, health, or shield stats.
import { PERK_IDS, STATION_IDS } from './story.js';
import { PERK_PRICES, STARTER_PERK_IDS } from './perks.js';
import { normalizeHeat } from './enemies.js';

export const STORAGE_VERSION = 1;
export const RUN_KEY = 'ember-quay.run';
export const PROGRESS_KEY = 'ember-quay.progress';
export const SETTLED_KEY = 'ember-quay.run.settled';
export { PERK_PRICES };

const MAX_SETTLED_HISTORY = 32;
const VALID_PERKS = new Set(PERK_IDS);
const VALID_STATIONS = new Set(STATION_IDS);
const VALID_DIFFICULTIES = new Set(['easy', 'standard', 'hard']);
const VALID_PRIMARIES = new Set(['rifle', 'sniper']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeGet(storage, key) {
  try {
    return storage?.getItem?.(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem?.(key, String(value));
    return true;
  } catch {
    return false;
  }
}

function safeRemove(storage, key) {
  try {
    storage?.removeItem?.(key);
    return true;
  } catch {
    return false;
  }
}

function backupBad(storage, key, raw) {
  if (typeof raw === 'string') {
    safeSet(storage, `${key}.bad`, raw);
  }
}

export function defaultProgress() {
  return {
    marks: 0,
    heat: 0,
    unlocked: [...STARTER_PERK_IDS],
  };
}

export function todayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dailySeed(dateStr = todayDateKey()) {
  const text = `ember-quay:daily:${String(dateStr)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  // SplitMix32 finalizer spreads adjacent calendar days far apart.
  hash = (hash + 0x9e3779b9) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return (hash & 0x7fffffff) || 1;
}

function isNonNegativeInt(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isValidRunState(state) {
  if (!isPlainObject(state)) return false;
  if (!Number.isInteger(state.seed)) return false;
  if (!VALID_PRIMARIES.has(state.primary)) return false;
  if (!VALID_DIFFICULTIES.has(state.difficulty)) return false;
  if (!Number.isInteger(state.heat) || state.heat < 0 || state.heat > 8) return false;
  if (!Number.isInteger(state.station) || state.station < 1 || state.station > 6) return false;
  if (!VALID_STATIONS.has(state.district)) return false;
  if (!Array.isArray(state.remainingMaps)) return false;
  for (const id of state.remainingMaps) {
    if (!VALID_STATIONS.has(id)) return false;
  }
  if (!Array.isArray(state.unlocked) || state.unlocked.length === 0) return false;
  for (const id of state.unlocked) {
    if (typeof id !== 'string' || !VALID_PERKS.has(id)) return false;
  }
  if (!isPlainObject(state.perks)) return false;
  for (const [id, level] of Object.entries(state.perks)) {
    if (!VALID_PERKS.has(id)) return false;
    if (!Number.isInteger(level) || level < 1 || level > 2) return false;
  }
  if (!isPlainObject(state.rng)) return false;
  for (const stream of ['route', 'perk', 'enemy', 'story']) {
    if (!Number.isInteger(state.rng[stream])) return false;
  }
  for (const field of ['marks', 'kills', 'deaths', 'nextSeq', 'revivesLeft', 'wave', 'bossPhase']) {
    if (!isNonNegativeInt(state[field])) return false;
  }
  if (typeof state.started !== 'boolean' || typeof state.finished !== 'boolean') return false;
  if (state.pending !== null) {
    if (!isPlainObject(state.pending)) return false;
    if (state.pending.type === 'loadMap') {
      if (!VALID_STATIONS.has(state.pending.district)) return false;
    } else if (state.pending.type === 'offer') {
      if (!Array.isArray(state.pending.ids) || state.pending.ids.length === 0) return false;
      if (state.pending.slot === 'perk') {
        if (!state.pending.ids.every(id => typeof id === 'string' && VALID_PERKS.has(id))) return false;
      } else if (state.pending.slot === 'route') {
        if (!state.pending.ids.every(id => typeof id === 'string' && VALID_STATIONS.has(id))) return false;
      } else {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

export function saveRun(storage, state) {
  if (!isPlainObject(state)) return false;
  return safeSet(storage, RUN_KEY, JSON.stringify({ version: STORAGE_VERSION, state }));
}

export function clearRun(storage) {
  return safeRemove(storage, RUN_KEY);
}

export function loadRun(storage) {
  const raw = safeGet(storage, RUN_KEY);
  if (raw == null || raw === '') return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupBad(storage, RUN_KEY, raw);
    return null;
  }
  if (!isPlainObject(parsed) || parsed.version !== STORAGE_VERSION || !isValidRunState(parsed.state)) {
    backupBad(storage, RUN_KEY, raw);
    return null;
  }
  return parsed.state;
}

function sanitizeProgress(raw) {
  const base = defaultProgress();
  if (!isPlainObject(raw)) return base;

  const marks = isNonNegativeInt(raw.marks) ? raw.marks : 0;
  const heat = Number.isInteger(raw.heat) && raw.heat >= 0 && raw.heat <= 8 ? raw.heat : 0;

  const seen = new Set(STARTER_PERK_IDS);
  const unlocked = [...STARTER_PERK_IDS];
  if (Array.isArray(raw.unlocked)) {
    for (const id of raw.unlocked) {
      if (typeof id === 'string' && VALID_PERKS.has(id) && !seen.has(id)) {
        seen.add(id);
        unlocked.push(id);
      }
    }
  }
  return { marks, heat, unlocked };
}

export function saveProgress(storage, progress) {
  const clean = sanitizeProgress(progress);
  return safeSet(storage, PROGRESS_KEY, JSON.stringify({
    version: STORAGE_VERSION,
    marks: clean.marks,
    heat: clean.heat,
    unlocked: clean.unlocked,
  }));
}

export function loadProgress(storage) {
  const raw = safeGet(storage, PROGRESS_KEY);
  if (raw == null || raw === '') return defaultProgress();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupBad(storage, PROGRESS_KEY, raw);
    return defaultProgress();
  }

  if (!isPlainObject(parsed)) {
    backupBad(storage, PROGRESS_KEY, raw);
    return defaultProgress();
  }

  const hasIntVersion = Number.isInteger(parsed.version);
  const isOldVersion = hasIntVersion && parsed.version < STORAGE_VERSION;
  const isBadVersion = !hasIntVersion || parsed.version > STORAGE_VERSION;

  let corrupted = false;
  let marks = 0;
  if (isNonNegativeInt(parsed.marks)) {
    marks = parsed.marks;
  } else if (parsed.marks !== undefined) {
    corrupted = true;
  }

  let heat = 0;
  if (Number.isInteger(parsed.heat) && parsed.heat >= 0 && parsed.heat <= 8) {
    heat = parsed.heat;
  } else if (parsed.heat !== undefined) {
    corrupted = true;
  }

  const seen = new Set(STARTER_PERK_IDS);
  const unlocked = [...STARTER_PERK_IDS];
  if (Array.isArray(parsed.unlocked)) {
    for (const id of parsed.unlocked) {
      if (typeof id === 'string' && VALID_PERKS.has(id)) {
        if (!seen.has(id)) {
          seen.add(id);
          unlocked.push(id);
        }
      } else {
        corrupted = true;
      }
    }
  } else if (parsed.unlocked !== undefined) {
    corrupted = true;
  }

  if (isBadVersion || corrupted) {
    backupBad(storage, PROGRESS_KEY, raw);
  }

  return { marks, heat, unlocked };
}

export function unlockPerk(progress, perkId) {
  if (!isPlainObject(progress) || typeof perkId !== 'string' || !Object.hasOwn(PERK_PRICES, perkId)) {
    return progress;
  }
  const unlocked = Array.isArray(progress.unlocked) ? progress.unlocked : [];
  if (unlocked.includes(perkId)) return progress;
  const price = PERK_PRICES[perkId];
  if (!isNonNegativeInt(progress.marks) || progress.marks < price) return progress;
  return {
    ...progress,
    marks: progress.marks - price,
    unlocked: [...unlocked, perkId],
  };
}

export function settleRun(progress, { won = false, marks = 0, difficulty = 'standard', heat = 0 } = {}) {
  const clean = sanitizeProgress(progress);
  const gained = typeof marks === 'number' && Number.isFinite(marks) && marks > 0 ? Math.floor(marks) : 0;
  const runHeat = normalizeHeat(heat);
  const nextHeat = won === true && difficulty !== 'easy' && runHeat === clean.heat && clean.heat < 8
    ? clean.heat + 1
    : clean.heat;
  return {
    marks: clean.marks + gained,
    heat: nextHeat,
    unlocked: [...clean.unlocked],
  };
}

function readSettledIds(storage) {
  const raw = safeGet(storage, SETTLED_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function settleRunOnce(storage, state, result) {
  clearRun(storage);
  const runKey = typeof state?.runId === 'string' && state.runId ? state.runId : null;
  if (runKey) {
    const settled = readSettledIds(storage);
    if (settled.includes(runKey)) {
      return { settled: false, progress: loadProgress(storage) };
    }
    const nextList = [...settled.slice(-(MAX_SETTLED_HISTORY - 1)), runKey];
    safeSet(storage, SETTLED_KEY, JSON.stringify(nextList));
  }
  const current = loadProgress(storage);
  const next = settleRun(current, {
    won: result?.winner === 'player',
    marks: result?.marks ?? 0,
    difficulty: state?.difficulty ?? 'standard',
    heat: state?.heat ?? 0,
  });
  saveProgress(storage, next);
  return { settled: true, progress: next };
}

function readQueryParam(query, key) {
  if (!query) return null;
  if (typeof query.get === 'function') return query.get(key);
  if (typeof query === 'object' && Object.hasOwn(query, key)) return query[key];
  return null;
}

export function resolveRunOptions(storage, query = null) {
  const progress = loadProgress(storage);
  const saved = loadRun(storage);
  const resumeFlag = readQueryParam(query, 'resume');
  const freshFlag = readQueryParam(query, 'fresh');
  const dailyFlag = readQueryParam(query, 'daily');
  const rawHeat = readQueryParam(query, 'heat');

  const isDaily = dailyFlag === '1' || dailyFlag === 'true';
  const wantsResume = resumeFlag === '1' || resumeFlag === 'true';
  const wantsFresh = freshFlag === '1' || freshFlag === 'true' || isDaily;

  const useSaved = wantsResume ? saved : (!wantsFresh && saved ? saved : null);
  const parsedHeat = rawHeat !== null && rawHeat !== '' ? Number(rawHeat) : 0;
  const heat = Number.isFinite(parsedHeat)
    ? Math.max(0, Math.min(progress.heat, Math.trunc(parsedHeat)))
    : 0;
  const first = !useSaved
    && progress.marks === 0
    && progress.heat === 0
    && progress.unlocked.length === STARTER_PERK_IDS.length;

  return {
    heat,
    unlocked: [...progress.unlocked],
    first,
    saved: useSaved,
  };
}
