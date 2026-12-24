// Pure repository safety & doc-contract guards (run in CI via scripts/test-repo-guards.mjs).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, posix, relative, resolve, sep } from 'node:path';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.cache', 'dist', 'release', '.gradle']);

export const BROWSER_ENTRYPOINT_EXEMPTIONS = new Set([
  'scripts/silent-browser.mjs',
  'scripts/isolated-browser.mjs',
]);

export const STANDALONE_TEST_EXEMPTIONS = Object.freeze({
  'scripts/hand-demo-studio/test-hand-demos.mjs': 'standalone hand-demo studio check (~24s)',
  'scripts/rifle-demo-studio/test-rifle-demos.mjs': 'standalone rifle-demo concept studio check',
});

export const AGENTS_MAX_BYTES = 5120;

const toPosix = p => p.split(sep).join('/');

export function walkFiles(rootDir, predicate, startDir = rootDir, out = []) {
  if (!existsSync(startDir)) return out;
  for (const entry of readdirSync(startDir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const abs = resolve(startDir, entry.name);
    const rel = toPosix(relative(rootDir, abs));
    if (entry.isDirectory()) {
      if (entry.name === 'build' && rel.startsWith('android/')) continue;
      walkFiles(rootDir, predicate, abs, out);
    } else {
      if (predicate(rel, abs)) out.push(rel);
    }
  }
  return out.sort();
}

/**
 * Strip JS single-line and block comments while keeping string/template/regex literals intact
 * so comment mentions never trigger false positives and URLs inside strings stay untouched.
 */
export function stripJsComments(source, { blankStrings = false } = {}) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += blankStrings ? ' ' : ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += blankStrings ? (c === '\n' ? '\n' : ' ') : c;
        i += 1;
        if (c === '\\' && i < n) {
          out += blankStrings ? (source[i] === '\n' ? '\n' : ' ') : source[i];
          i += 1;
          continue;
        }
        if (c === quote) break;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function importsIsolatedBrowser(relPath, strippedSource) {
  const dir = posix.dirname(relPath);
  for (const match of strippedSource.matchAll(/(?:from\s+|\bimport\s*\(\s*)['"]([^'"]+)['"]/g)) {
    const spec = match[1];
    if (!spec.startsWith('.')) continue;
    const resolved = posix.normalize(posix.join(dir, spec));
    if (resolved === 'scripts/isolated-browser.mjs') return true;
  }
  return false;
}

/**
 * Enforce that every browser automation script under scripts/ or desktop/ routes through
 * scripts/silent-browser.mjs (host-safe) or scripts/isolated-browser.mjs (isolated CI/VM).
 */
export function checkBrowserLaunchers(repoRoot) {
  const files = [
    ...walkFiles(repoRoot, rel => /\.(?:mjs|js|cjs)$/.test(rel), resolve(repoRoot, 'scripts')),
    ...walkFiles(repoRoot, rel => /\.(?:mjs|js|cjs)$/.test(rel), resolve(repoRoot, 'desktop')),
  ];
  const violations = [];
  for (const rel of files) {
    if (BROWSER_ENTRYPOINT_EXEMPTIONS.has(rel)) continue;
    const raw = readFileSync(resolve(repoRoot, rel), 'utf8');
    const stripped = stripJsComments(raw);
    if (/(?:\bfrom\s+|\(\s*)['"]playwright-core['"]/.test(stripped)) {
      violations.push(`${rel}: direct playwright-core import/require; use scripts/silent-browser.mjs or scripts/isolated-browser.mjs`);
      continue;
    }
    const codeOnly = stripJsComments(raw, { blankStrings: true });
    if (/(?<![.\\/])\bchromium\s*\.\s*launch\s*\(/.test(codeOnly) && !importsIsolatedBrowser(rel, stripped)) {
      violations.push(`${rel}: calls chromium.launch() without scripts/isolated-browser.mjs; use launchSilent() for host scripts`);
    }
  }
  return violations;
}

function stripMarkdownFences(markdown) {
  const lines = markdown.split(/\r?\n/);
  const kept = [];
  let fence = null;
  for (const line of lines) {
    const open = line.match(/^\s*(`{3,}|~{3,})/);
    if (open) {
      const marker = open[1][0];
      const len = open[1].length;
      if (!fence) {
        fence = { marker, len };
        continue;
      }
      if (fence.marker === marker && len >= fence.len && new RegExp(`^\\s*${marker}{${fence.len},}\\s*$`).test(line)) {
        fence = null;
        continue;
      }
    }
    if (!fence) kept.push(line);
  }
  return kept.join('\n');
}

export function stripMarkdownCode(markdown) {
  return stripMarkdownFences(markdown)
    .split('\n')
    .map(line => line.replace(/`[^`\n]+`/g, ''))
    .join('\n');
}

export function headingSlugs(markdown) {
  const counts = new Map();
  const slugs = new Set();
  for (const match of stripMarkdownFences(markdown).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const plain = match[1]
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .trim()
      .toLowerCase();
    const base = plain
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s+/g, '-');
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
  }
  return slugs;
}

function parseLinkTarget(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) return trimmed.slice(1, -1);
  return trimmed.replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, '');
}

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Verify that every relative file link and same/cross-file Markdown #anchor resolves.
 */
export function checkMarkdownLinks(repoRoot, files = walkFiles(repoRoot, rel => rel.endsWith('.md'))) {
  const violations = [];
  const slugCache = new Map();
  const getSlugs = absPath => {
    if (!slugCache.has(absPath)) {
      slugCache.set(absPath, headingSlugs(readFileSync(absPath, 'utf8')));
    }
    return slugCache.get(absPath);
  };

  for (const rel of files) {
    const abs = resolve(repoRoot, rel);
    const cleaned = stripMarkdownCode(readFileSync(abs, 'utf8'));
    for (const match of cleaned.matchAll(/!?\[[^\]]*\]\((<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\)/g)) {
      const href = parseLinkTarget(match[1]);
      if (!href || /^(?:https?:|mailto:|data:|tel:)/i.test(href)) continue;
      const hashIdx = href.indexOf('#');
      const rawPath = hashIdx === -1 ? href : href.slice(0, hashIdx);
      const rawAnchor = hashIdx === -1 ? '' : href.slice(hashIdx + 1);
      const cleanPath = safeDecode(rawPath.split('?')[0]);
      const target = cleanPath ? resolve(dirname(abs), cleanPath) : abs;
      if (!existsSync(target)) {
        violations.push(`${rel}: broken link target "${href}"`);
        continue;
      }
      if (rawAnchor && target.endsWith('.md') && statSync(target).isFile()) {
        const anchor = safeDecode(rawAnchor).toLowerCase();
        if (!getSlugs(target).has(anchor)) {
          violations.push(`${rel}: missing heading anchor "#${rawAnchor}" in ${toPosix(relative(repoRoot, target))}`);
        }
      }
    }
  }
  return violations;
}

/**
 * Verify that every scripts/** test suite is wired into test-regression.mjs or package.json test:gates,
 * or explicitly registered in standaloneExemptions (which must not contain stale entries).
 */
export function checkTestWiring(repoRoot, standaloneExemptions = STANDALONE_TEST_EXEMPTIONS) {
  const discovered = walkFiles(
    repoRoot,
    rel => /(?:^|\/)(?:test|test-[^/]+)\.mjs$/.test(rel) && rel !== 'scripts/test-regression.mjs',
    resolve(repoRoot, 'scripts'),
  );
  const regressionSrc = readFileSync(resolve(repoRoot, 'scripts/test-regression.mjs'), 'utf8');
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const gateScript = pkg.scripts?.['test:gates'] ?? '';
  const violations = [];

  for (const file of discovered) {
    if (Object.hasOwn(standaloneExemptions, file)) continue;
    if (!regressionSrc.includes(file) && !gateScript.includes(file)) {
      violations.push(`${file}: orphaned test suite (wire into scripts/test-regression.mjs or package.json test:gates)`);
    }
  }
  for (const exempt of Object.keys(standaloneExemptions)) {
    if (!existsSync(resolve(repoRoot, exempt))) {
      violations.push(`${exempt}: stale standalone test exemption (file does not exist)`);
    }
  }
  return violations;
}

/**
 * Verify active agent-facing docs (AGENTS.md and .agents/skills/*.md) stay within context budget
 * and only reference npm scripts that actually exist in package.json.
 */
export function checkAgentDocContracts(repoRoot, { maxAgentsBytes = AGENTS_MAX_BYTES } = {}) {
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const scripts = new Set(Object.keys(pkg.scripts ?? {}));
  const violations = [];

  const agentsPath = resolve(repoRoot, 'AGENTS.md');
  if (existsSync(agentsPath)) {
    const bytes = Buffer.byteLength(readFileSync(agentsPath, 'utf8'), 'utf8');
    if (bytes > maxAgentsBytes) {
      violations.push(`AGENTS.md: ${bytes} bytes exceeds ${maxAgentsBytes}-byte active-prose budget`);
    }
  }

  const activeDocs = [
    ...(existsSync(agentsPath) ? ['AGENTS.md'] : []),
    ...walkFiles(repoRoot, rel => rel.endsWith('.md'), resolve(repoRoot, '.agents/skills')),
  ];

  for (const rel of activeDocs) {
    const text = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const match of text.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
      const name = match[1];
      if (!scripts.has(name)) {
        violations.push(`${rel}: references unknown npm script "npm run ${name}"`);
      }
    }
  }
  return violations;
}
