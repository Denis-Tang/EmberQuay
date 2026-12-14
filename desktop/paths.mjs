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
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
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
    const [arg, inline] = argv[i].startsWith('--') && argv[i].includes('=')
      ? [argv[i].slice(0, argv[i].indexOf('=')), argv[i].slice(argv[i].indexOf('=') + 1)] : [argv[i], undefined];
    const next = () => inline ?? argv[++i] ?? null;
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

/** Private, loopback or link-local IPv4 — the same rule the LAN server enforces. */
export function isLanAddress(address) {
  if (!isIPv4(address ?? '')) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

// Adapters that exist on this PC but that a friend on the same Wi-Fi or switch cannot reach.
const VIRTUAL = /vEthernet|Hyper-V|VMware|VirtualBox|WSL|Docker|TAP|TUN|WireGuard|Tailscale|ZeroTier|Npcap|Bluetooth|Loopback|Clash|Meta/i;

/** Network adapters a friend could reach, from os.networkInterfaces(); physical ones first. */
export function lanCandidates(interfaces) {
  const all = Object.entries(interfaces).flatMap(([name, addresses]) => (addresses ?? [])
    .filter(({ family, internal, address }) => (family === 'IPv4' || family === 4) && !internal && isLanAddress(address))
    .map(({ address }) => ({ name, address, virtual: VIRTUAL.test(name) })));
  return [...all.filter(c => !c.virtual), ...all.filter(c => c.virtual)];
}

/** Validate an invite link typed by the player: http, LAN IPv4 host, any port. */
export function parseInvite(text) {
  let url;
  try { url = new URL(String(text).trim()); } catch { return null; }
  if (url.protocol !== 'http:' || url.username || url.password || !isLanAddress(url.hostname)) return null;
  return url.origin;
}

/**
 * Update channel derived from the app version. Preview builds (`x.y.z-preview.n`) stay sealed
 * on the `preview` channel (`preview.yml` + `v*-preview.*` GitHub pre-releases) so they never
 * cross-update with stable releases.
 */
export function updateChannelForVersion(version) {
  return /^\d+\.\d+\.\d+-preview(?:\.[0-9A-Za-z-]+)*$/.test(String(version ?? '').trim()) ? 'preview' : null;
}

