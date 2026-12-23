// Pure helpers for the desktop shell (no Electron imports, so Node tests can load them).
import { isIPv4 } from 'node:net';
import { isAbsolute, join, normalize, relative } from 'node:path';

export const APP_ORIGIN = 'app://ember-quay';

export function roomPolicy({ inMatch, friends }) {
  return {
    install: inMatch ? 'defer' : friends > 0 ? 'confirm' : 'allow',
    confirmExit: inMatch || friends > 0,
  };
}

/**
 * Map an app:// URL path to a file inside webRoot. Returns null for anything that would
 * leave webRoot (`..`, encoded separators, drive letters) so the protocol handler can 404.
 */
export function resolveWebPath(webRoot, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.includes(':')) return null;
  const rel = decoded === '/' || decoded === '' ? 'index.html' : decoded.replace(/^\/+/, '');
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return null;
  const file = normalize(join(webRoot, rel));
  const inside = relative(webRoot, file);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;
  return file;
}

/** Desktop command line: normal launch, `--smoke --out DIR`, plus the smoke test's helpers. */
export function parseDesktopArgs(argv) {
  const out = { smoke: false, smokeSecond: false, smokeUpdate: false, out: null, userData: null, updateFeed: null };
  // Values may follow as `--key=value` or as the next token. Prefer `--key=value` for URLs:
  // a bare http:// token on the command line made Electron exit at once (exit -1, no output).
  for (let i = 0; i < argv.length; i++) {
    const token = String(argv[i] ?? '');
    const eq = token.startsWith('--') ? token.indexOf('=') : -1;
    const [arg, inline] = eq !== -1 ? [token.slice(0, eq), token.slice(eq + 1)] : [token, undefined];
    const next = () => {
      if (inline !== undefined) return inline || null;
      const candidate = argv[i + 1];
      if (typeof candidate !== 'string' || !candidate || candidate.startsWith('--')) return null;
      i++;
      return candidate;
    };
    if (arg === '--smoke') out.smoke = true;
    else if (arg === '--smoke-second') out.smokeSecond = true;
    else if (arg === '--smoke-update') out.smokeUpdate = true;
    else if (arg === '--out') out.out = next();
    else if (arg === '--smoke-user-data') out.userData = next();
    else if (arg === '--update-feed') out.updateFeed = next();
  }
  out.hidden = out.smoke || out.smokeSecond || out.smokeUpdate;
  return out;
}

/** Only allow loopback http:// update feeds (used by local `--smoke-update` tests). */
export function sanitizeUpdateFeed(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url;
  try { url = new URL(trimmed); } catch { return null; }
  if (url.protocol !== 'http:' || url.username || url.password) return null;
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost' && url.hostname !== '[::1]' && url.hostname !== '::1') {
    return null;
  }
  return url.href;
}

export const DEFAULT_LAN_PORT = 4174;

/** Private, loopback or link-local IPv4 — the same rule the LAN server enforces. */
export function isLanAddress(address) {
  if (!isIPv4(address ?? '')) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/** Private RFC1918 IPv4 (10/8, 172.16/12, 192.168/16), excluding loopback and link-local. */
export function isPrivateLanAddress(address) {
  if (!isIPv4(address ?? '')) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// Adapters that exist on this PC but that a friend on the same Wi-Fi or switch cannot reach.
const VIRTUAL = /vEthernet|Hyper-V|VMware|VirtualBox|WSL|Docker|TAP|TUN|WireGuard|Tailscale|ZeroTier|Npcap|Bluetooth|Loopback|Clash|Meta/i;

/**
 * Network adapters a friend could reach, from os.networkInterfaces().
 * Priority: physical RFC1918 > physical link-local > virtual adapters.
 */
export function lanCandidates(interfaces) {
  const all = Object.entries(interfaces).flatMap(([name, addresses]) => (addresses ?? [])
    .filter(({ family, internal, address }) => (family === 'IPv4' || family === 4) && !internal && isLanAddress(address))
    .map(({ address }) => ({ name, address, virtual: VIRTUAL.test(name) })));
  const rank = c => (c.virtual ? 2 : 0) + (isPrivateLanAddress(c.address) ? 0 : 1);
  return all.sort((a, b) => rank(a) - rank(b));
}

/**
 * Validate an invite link or LAN address typed by the player:
 * accepts `http://IPv4[:port]/...`, `IPv4:port`, or bare private/LAN IPv4 (defaulting to :4174).
 * Returns the normalized `http://IPv4[:port]` origin, or null if invalid.
 */
export function parseInvite(text) {
  const raw = String(text ?? '').trim();
  if (!raw || /\s/.test(raw)) return null;
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  const authority = hasScheme ? null : raw.split(/[/?#]/, 1)[0];
  if (authority !== null) {
    const colon = authority.indexOf(':');
    const rawHost = colon === -1 ? authority : authority.slice(0, colon);
    if (!isLanAddress(rawHost)) return null;
    if (colon !== -1) {
      const rawPort = authority.slice(colon + 1);
      if (!/^\d+$/.test(rawPort) || Number(rawPort) === 0) return null;
    }
  }
  let url;
  try { url = new URL(hasScheme ? raw : `http://${raw}`); } catch { return null; }
  if (url.protocol !== 'http:' || url.username || url.password || !isLanAddress(url.hostname)) return null;
  if (url.port === '0') return null;
  if (!hasScheme && authority !== null && !authority.includes(':')) {
    url.port = String(DEFAULT_LAN_PORT);
  }
  return url.origin;
}

/**
 * Guard desktop main-window navigations against stray `app://ember-quay/?lan=1` URLs
 * without breaking `?server=` (used by desktop smoke tests) or non-root app pages.
 */
export function sanitizeAppNavigation(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { return null; }
  if (url.protocol !== 'app:' || url.host !== 'ember-quay') return null;
  if ((url.pathname === '/' || url.pathname === '/index.html') && url.searchParams.has('lan') && !url.searchParams.has('server')) {
    url.searchParams.delete('lan');
    return { allowed: true, redirect: url.href };
  }
  return { allowed: true, redirect: null };
}

/**
 * Update channel derived from the app version. Preview builds (`x.y.z-preview.n`) stay sealed
 * on the `preview` channel (`preview.yml` + `v*-preview.*` GitHub pre-releases) so they never
 * cross-update with stable releases.
 */
export function updateChannelForVersion(version) {
  return /^\d+\.\d+\.\d+-preview(?:\.[0-9A-Za-z-]+)*$/.test(String(version ?? '').trim()) ? 'preview' : null;
}

/**
 * Parse Electron WebContents `console-message` arguments cleanly across Electron 35+/45
 * (where argument 0 is `Event<WebContentsConsoleMessageEventParams>`) and legacy positional args.
 */
export function parseConsoleMessage(event, ...rest) {
  if (event && typeof event === 'object' && ('level' in event || 'message' in event)) {
    return {
      level: event.level,
      message: event.message ?? '',
      line: event.lineNumber ?? event.line ?? 0,
      source: event.sourceId ?? event.source ?? '',
    };
  }
  const first = rest[0];
  if (first && typeof first === 'object') {
    return {
      level: first.level,
      message: first.message ?? '',
      line: first.lineNumber ?? first.line ?? 0,
      source: first.sourceId ?? first.source ?? '',
    };
  }
  return {
    level: first,
    message: rest[1] ?? '',
    line: rest[2] ?? 0,
    source: rest[3] ?? '',
  };
}

/** Strict URL checks for desktop Armory popup and main page navigation. */
export function isArmoryUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'app:' && url.host === 'ember-quay' && url.pathname === '/armory.html';
  } catch {
    return false;
  }
}

export function isMainIndexUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'app:' && url.host === 'ember-quay' && (url.pathname === '/' || url.pathname === '/index.html');
  } catch {
    return false;
  }
}

/**
 * Validate persisted window bounds against active display workAreas so unplugging a secondary
 * monitor or corrupting window.json never restores the game window off-screen.
 */
export function sanitizeWindowBounds(saved, displays = [], fallback = { width: 1600, height: 900 }, min = { width: 1024, height: 600 }) {
  const defaultBounds = { width: fallback.width, height: fallback.height };
  if (!saved || typeof saved !== 'object') return defaultBounds;
  if (!Number.isFinite(saved.width) || !Number.isFinite(saved.height) || saved.width <= 0 || saved.height <= 0) {
    return defaultBounds;
  }
  const areas = (Array.isArray(displays) ? displays : [])
    .map(d => d?.workArea ?? d?.bounds)
    .filter(a => a && [a.x, a.y, a.width, a.height].every(Number.isFinite) && a.width > 0 && a.height > 0);
  let width = Math.max(min.width, Math.round(saved.width));
  let height = Math.max(min.height, Math.round(saved.height));
  if (areas.length === 0) return { width, height };

  const minLeft = Math.min(...areas.map(a => a.x));
  const minTop = Math.min(...areas.map(a => a.y));
  const maxRight = Math.max(...areas.map(a => a.x + a.width));
  const maxBottom = Math.max(...areas.map(a => a.y + a.height));
  const totalW = Math.max(min.width, Math.round(maxRight - minLeft));
  const totalH = Math.max(min.height, Math.round(maxBottom - minTop));

  if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const x = Math.round(saved.x);
    const y = Math.round(saved.y);
    const clampedW = Math.min(width, totalW);
    const clampedH = Math.min(height, totalH);
    const visible = areas.some(area => {
      const overlapW = Math.min(x + clampedW, area.x + area.width) - Math.max(x, area.x);
      const overlapH = Math.min(y + clampedH, area.y + area.height) - Math.max(y, area.y);
      const titleVisible = y >= area.y - 16 && y <= area.y + area.height - 40;
      return overlapW >= Math.min(100, area.width) && overlapH >= Math.min(50, area.height) && titleVisible;
    });
    if (visible) return { width: clampedW, height: clampedH, x, y };
  }

  // Off-screen or missing coordinates: omit x/y so Electron centers on the primary display.
  const primary = areas[0];
  return {
    width: Math.min(width, Math.max(min.width, Math.round(primary.width))),
    height: Math.min(height, Math.max(min.height, Math.round(primary.height))),
  };
}

/**
 * Coordinate desktop exit and restart-to-update without deadlocking when LAN shutdown fails
 * or silently swallowing synchronous update-installer launch failures.
 */
export function createExitCoordinator({ lan, updater, confirm, flushStorage, quit, log }) {
  let deciding = false;
  let quitting = false;

  async function requestExit(install) {
    if (deciding || quitting || (install && !updater.ready())) return { ok: false };
    deciding = true;
    try {
      const activity = lan.activity();
      const policy = roomPolicy(activity);
      if (install && policy.install === 'defer') {
        return { ok: false, reason: '对局结束后才能安装更新。' };
      }
      if (install ? policy.install === 'confirm' : policy.confirmExit) {
        let confirmed = false;
        try {
          confirmed = Boolean(await confirm({ install, activity }));
        } catch (err) {
          log?.error?.('exit confirmation dialog failed', err);
          if (install) return { ok: false, reason: '更新安装启动失败。' };
          confirmed = true;
        }
        if (!confirmed) return { ok: false };
        if (install && lan.activity().inMatch) {
          return { ok: false, reason: '对局结束后才能安装更新。' };
        }
      }
      try { flushStorage?.(); } catch (err) { log?.warn?.('flushing storage failed', err); }
      try { await lan.close(); } catch (err) { log?.error?.('closing room failed', err); }
      quitting = true;
      if (install) {
        const started = Boolean(updater.install());
        quitting = started;
        if (!started) {
          return { ok: false, reason: updater.status?.()?.message || '更新安装启动失败。' };
        }
        return { ok: true };
      }
      if (!updater.installOnQuit()) quit();
      return { ok: true };
    } finally {
      deciding = false;
    }
  }

  return {
    requestExit,
    isQuitting: () => quitting,
  };
}


