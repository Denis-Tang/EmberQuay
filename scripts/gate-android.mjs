// Deterministic Android native shell, asset parity, and APK packaging gate.
// Pure Node (zero external dependencies, zero browser launches).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ANDROID_PACKAGE_ID = 'io.github.denistang.emberquay';
export const ANDROID_APP_HOST = 'appassets.androidplatform.net';
export const ANDROID_APP_ORIGIN = `https://${ANDROID_APP_HOST}`;

export const REQUIRED_ANDROID_FILES = Object.freeze([
  'android/settings.gradle',
  'android/build.gradle',
  'android/gradle.properties',
  'android/app/build.gradle',
  'android/app/src/main/AndroidManifest.xml',
  'android/app/src/main/res/xml/network_security_config.xml',
  'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java',
  'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java',
  'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java',
  'android/app/src/main/java/io/github/denistang/emberquay/WebAssetHandler.java',
  'android/app/src/main/java/io/github/denistang/emberquay/AndroidBridge.java',
  'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java',
]);

export const REQUIRED_HAPTIC_KINDS = Object.freeze([
  'fire',
  'sniper',
  'pistol',
  'knife_light',
  'knife_heavy',
  'hit',
  'headshot',
  'kill',
  'reload',
  'reloadDone',
  'slide',
  'heartbeat',
]);

export const REQUIRED_CONFIG_CHANGES = Object.freeze([
  'orientation',
  'screenSize',
  'screenLayout',
  'smallestScreenSize',
  'uiMode',
  'density',
]);

export const REQUIRED_BRIDGE_METHODS = Object.freeze([
  'isAndroid',
  'getVersion',
  'getGyroInfo',
  'setGyroEnabled',
  'recenterGyro',
  'getSafeInsets',
  'getScreenAngle',
  'hapticTap',
  'drainGyroDeltas',
  'getDisplayInfo',
  'setTargetRefreshRate',
  'getDeviceTierInfo',
]);

export const REQUIRED_MIME_TYPES = Object.freeze([
  { ext: '.html', mimePattern: /text\/html/i },
  { ext: '.js', mimePattern: /(?:text|application)\/javascript/i },
  { ext: '.mjs', mimePattern: /(?:text|application)\/javascript/i },
  { ext: '.css', mimePattern: /text\/css/i },
  { ext: '.json', mimePattern: /application\/json/i },
  { ext: '.svg', mimePattern: /image\/svg\+xml/i },
  { ext: '.png', mimePattern: /image\/png/i },
  { ext: '.jpg', mimePattern: /image\/jpeg/i },
  { ext: '.webp', mimePattern: /image\/webp/i },
  { ext: '.wav', mimePattern: /audio\/(?:x-)?wav/i },
]);

const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_CD_SIG = 0x02014b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;

/**
 * Strip `//` and `/* ... * /` comments from Java/Groovy source while preserving
 * quoted string and character literals (so `https://...` stays intact).
 */
function stripCLikeComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += source[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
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

function stripXmlComments(source) {
  return source.replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Extract all brace-delimited bodies of a Java method by name (after comment stripping).
 */
function extractAllJavaMethodBodies(source, methodName) {
  const re = new RegExp(`\\b${methodName}\\s*\\([^)]*\\)\\s*(?:throws\\s+[A-Za-z0-9_.,\\s]+)?\\{`, 'g');
  const bodies = [];
  let match;
  while ((match = re.exec(source)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    const n = source.length;
    while (i < n && depth > 0) {
      const ch = source[i];
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i += 1;
        while (i < n) {
          if (source[i] === '\\') {
            i += 2;
            continue;
          }
          if (source[i] === quote) {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      i += 1;
    }
    if (depth === 0) {
      bodies.push(source.slice(match.index + match[0].length, i - 1));
    }
  }
  return bodies;
}

function extractJavaMethodBody(source, methodName) {
  return extractAllJavaMethodBodies(source, methodName)[0] ?? null;
}

const JAVA_CONTROL_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'catch', 'synchronized',
  'try', 'return', 'throw', 'new', 'super', 'this', 'assert', 'class',
  'interface', 'enum', 'case', 'default',
]);

function skipJavaStringOrChar(source, startIdx) {
  const quote = source[startIdx];
  const n = source.length;
  let i = startIdx + 1;
  while (i < n) {
    if (source[i] === '\\') {
      i += 2;
      continue;
    }
    if (source[i] === quote) {
      return i + 1;
    }
    i += 1;
  }
  return n;
}

function stripJavaStringLiterals(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    if (ch === '"' || ch === "'") {
      out += ch + ch;
      i = skipJavaStringOrChar(source, i);
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function findMatchingDelimiter(source, openIdx, openChar, closeChar) {
  let depth = 1;
  let i = openIdx + 1;
  const n = source.length;
  while (i < n && depth > 0) {
    const ch = source[i];
    if (ch === '"' || ch === "'") {
      i = skipJavaStringOrChar(source, i);
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) depth -= 1;
    if (depth === 0) return i;
    i += 1;
  }
  return -1;
}

function extractCallArgumentLists(source, calleeName) {
  const cleaned = stripJavaStringLiterals(source);
  const re = new RegExp(`\\b${calleeName}\\s*\\(`, 'g');
  const results = [];
  let match;
  while ((match = re.exec(cleaned)) !== null) {
    const openIdx = match.index + match[0].length - 1;
    const closeIdx = findMatchingDelimiter(cleaned, openIdx, '(', ')');
    if (closeIdx === -1) continue;
    const inner = cleaned.slice(openIdx + 1, closeIdx);
    const args = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
      else if (ch === ',' && depth === 0) {
        args.push(inner.slice(start, i).trim());
        start = i + 1;
      }
    }
    const tail = inner.slice(start).trim();
    if (tail || args.length > 0) args.push(tail);
    results.push(args);
  }
  return results;
}

function isWordBoundaryKeyword(source, idx, keyword) {
  if (!source.startsWith(keyword, idx)) return false;
  const prev = idx > 0 ? source[idx - 1] : '';
  const next = idx + keyword.length < source.length ? source[idx + keyword.length] : '';
  return !/[A-Za-z0-9_$]/.test(prev) && !/[A-Za-z0-9_$]/.test(next);
}

function skipWhitespace(source, idx) {
  let i = idx;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  return i;
}

function readJavaStatementOrBlock(source, startIdx) {
  const n = source.length;
  const i = skipWhitespace(source, startIdx);
  if (i >= n) return { start: i, end: i, isBlock: false, inner: '' };
  if (source[i] === '{') {
    const closeIdx = findMatchingDelimiter(source, i, '{', '}');
    if (closeIdx === -1) return { start: i, end: n, isBlock: true, inner: source.slice(i + 1) };
    return { start: i, end: closeIdx + 1, isBlock: true, inner: source.slice(i + 1, closeIdx) };
  }
  if (isWordBoundaryKeyword(source, i, 'if')) {
    const openParen = skipWhitespace(source, i + 2);
    if (source[openParen] === '(') {
      const closeParen = findMatchingDelimiter(source, openParen, '(', ')');
      if (closeParen !== -1) {
        const thenBranch = readJavaStatementOrBlock(source, closeParen + 1);
        let end = thenBranch.end;
        const afterThen = skipWhitespace(source, end);
        if (isWordBoundaryKeyword(source, afterThen, 'else')) {
          const elseBranch = readJavaStatementOrBlock(source, afterThen + 4);
          end = elseBranch.end;
        }
        return { start: i, end, isBlock: false, inner: source.slice(i, end) };
      }
    }
  }
  let pos = i;
  let parenDepth = 0;
  while (pos < n) {
    const ch = source[pos];
    if (ch === '"' || ch === "'") {
      pos = skipJavaStringOrChar(source, pos);
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '{') {
      const closeBrace = findMatchingDelimiter(source, pos, '{', '}');
      if (closeBrace === -1) return { start: i, end: n, isBlock: false, inner: source.slice(i) };
      pos = closeBrace + 1;
      continue;
    } else if (ch === ';' && parenDepth === 0) {
      return { start: i, end: pos + 1, isBlock: false, inner: source.slice(i, pos + 1) };
    }
    pos += 1;
  }
  return { start: i, end: n, isBlock: false, inner: source.slice(i) };
}

function alwaysReturnsAtTopLevel(stmtOrBlock) {
  if (!stmtOrBlock.isBlock) {
    return /^\s*return\b/.test(stmtOrBlock.inner);
  }
  const inner = stmtOrBlock.inner;
  const n = inner.length;
  let pos = 0;
  let stmtStart = 0;
  let parenDepth = 0;
  while (pos < n) {
    const ch = inner[pos];
    if (ch === '"' || ch === "'") {
      pos = skipJavaStringOrChar(inner, pos);
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '{') {
      const closeBrace = findMatchingDelimiter(inner, pos, '{', '}');
      if (closeBrace === -1) break;
      pos = closeBrace + 1;
      stmtStart = pos;
      continue;
    } else if (ch === ';' && parenDepth === 0) {
      const stmt = inner.slice(stmtStart, pos).trim();
      if (/^return\b/.test(stmt)) return true;
      stmtStart = pos + 1;
    }
    pos += 1;
  }
  return false;
}

const PULL_MODE_VAR_PATTERN = '(?:this\\.)?(?:pullMode|pullModeEnabled|usePullMode|isPullMode\\s*\\(\\s*\\))';
const POSITIVE_PULL_MODE_RE = new RegExp(
  `^(?:${PULL_MODE_VAR_PATTERN}(?:\\s*\\|\\|[\\s\\S]*)?|[\\s\\S]*\\|\\|\\s*${PULL_MODE_VAR_PATTERN})$`,
);
const NEGATIVE_PULL_MODE_RE = new RegExp(
  `^(?:!\\s*${PULL_MODE_VAR_PATTERN}(?:\\s*&&[\\s\\S]*)?|[\\s\\S]*&&\\s*!\\s*${PULL_MODE_VAR_PATTERN})$`,
);

function extractPullModeActiveCode(code) {
  let out = '';
  let pruned = false;
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const end = skipJavaStringOrChar(code, i);
      out += code.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '{') {
      const closeIdx = findMatchingDelimiter(code, i, '{', '}');
      if (closeIdx === -1) {
        out += code.slice(i);
        break;
      }
      const sub = extractPullModeActiveCode(code.slice(i + 1, closeIdx));
      if (sub.pruned) pruned = true;
      out += `{${sub.code}}`;
      i = closeIdx + 1;
      continue;
    }
    if (isWordBoundaryKeyword(code, i, 'if')) {
      const openParen = skipWhitespace(code, i + 2);
      if (code[openParen] === '(') {
        const closeParen = findMatchingDelimiter(code, openParen, '(', ')');
        if (closeParen !== -1) {
          const cond = code.slice(openParen + 1, closeParen).trim();
          const thenBranch = readJavaStatementOrBlock(code, closeParen + 1);
          let endPos = thenBranch.end;
          let elseBranch = null;
          const afterThen = skipWhitespace(code, endPos);
          if (isWordBoundaryKeyword(code, afterThen, 'else')) {
            elseBranch = readJavaStatementOrBlock(code, afterThen + 4);
            endPos = elseBranch.end;
          }

          if (POSITIVE_PULL_MODE_RE.test(cond)) {
            pruned = true;
            const thenSub = extractPullModeActiveCode(thenBranch.inner);
            out += thenBranch.isBlock ? `{${thenSub.code}}` : thenSub.code;
            if (alwaysReturnsAtTopLevel(thenBranch)) break;
            i = Math.max(i + 1, endPos);
            continue;
          }

          if (NEGATIVE_PULL_MODE_RE.test(cond)) {
            pruned = true;
            if (elseBranch) {
              const elseSub = extractPullModeActiveCode(elseBranch.inner);
              out += elseBranch.isBlock ? `{${elseSub.code}}` : elseSub.code;
              if (alwaysReturnsAtTopLevel(elseBranch)) break;
            }
            i = Math.max(i + 1, endPos);
            continue;
          }

          const thenSub = extractPullModeActiveCode(thenBranch.inner);
          if (thenSub.pruned) pruned = true;
          out += `if (${cond}) ${thenBranch.isBlock ? `{${thenSub.code}}` : thenSub.code}`;
          if (elseBranch) {
            const elseSub = extractPullModeActiveCode(elseBranch.inner);
            if (elseSub.pruned) pruned = true;
            out += ` else ${elseBranch.isBlock ? `{${elseSub.code}}` : elseSub.code}`;
          }
          i = Math.max(i + 1, endPos);
          continue;
        }
      }
    }
    out += ch;
    i += 1;
  }

  return { code: out, pruned };
}

function analyzeGyroPullMode(gyroCode) {
  const onSensorBodies = extractAllJavaMethodBodies(gyroCode, 'onSensorChanged');
  const visited = new Set(['onSensorChanged']);
  const queue = onSensorBodies.map(body => ({ body, depth: 0 }));
  let hasPullModeEval = false;
  let usedPullModeGate = false;
  let pullModeActiveClosure = '';

  while (queue.length > 0) {
    const { body, depth } = queue.shift();
    const { code: activeCode, pruned } = extractPullModeActiveCode(body);
    if (pruned) usedPullModeGate = true;
    const activeNoStr = stripJavaStringLiterals(activeCode);
    pullModeActiveClosure += `\n${activeNoStr}`;
    if (/\b(?:evaluateJs|evaluateJavascript)\s*\(/.test(activeNoStr)) {
      hasPullModeEval = true;
    }
    if (depth >= 3) continue;

    const callRe = /(?:^|[^.\w$])(?:this\.)?([A-Za-z_]\w*)\s*\(/g;
    let callMatch;
    while ((callMatch = callRe.exec(activeNoStr)) !== null) {
      const callee = callMatch[1];
      if (
        JAVA_CONTROL_KEYWORDS.has(callee) ||
        callee === 'evaluateJs' ||
        callee === 'evaluateJavascript' ||
        visited.has(callee)
      ) {
        continue;
      }
      const calleeBodies = extractAllJavaMethodBodies(gyroCode, callee);
      if (calleeBodies.length > 0) {
        visited.add(callee);
        for (const cb of calleeBodies) {
          queue.push({ body: cb, depth: depth + 1 });
        }
      }
    }
  }

  const pullModeDefaultsTrue =
    /\bboolean\s+(?:pullMode|pullModeEnabled|usePullMode)\s*=\s*true\b/.test(gyroCode) &&
    !/\bboolean\s+(?:pullMode|pullModeEnabled|usePullMode)\s*=\s*false\b/.test(gyroCode);

  return {
    hasOnSensorChanged: onSensorBodies.length > 0,
    hasPullModeEval,
    usedPullModeGate,
    pullModeDefaultsTrue,
    pullModeActiveClosure,
  };
}

function extractJunitTestMethods(source) {
  const re = /@Test(?:\s*\([^)]*\))?\s+(?:@[A-Za-z0-9_.]+(?:\([^)]*\))?\s+)*(?:public\s+)?void\s+([A-Za-z_]\w*)\s*\(\s*\)\s*(?:throws\s+[A-Za-z0-9_.,\s]+)?\{/g;
  const methods = [];
  let match;
  while ((match = re.exec(source)) !== null) {
    const openIdx = match.index + match[0].length - 1;
    const closeIdx = findMatchingDelimiter(source, openIdx, '{', '}');
    if (closeIdx !== -1) {
      methods.push({
        name: match[1],
        body: source.slice(openIdx + 1, closeIdx),
      });
    }
  }
  return methods;
}

function expandJavaMethodScope(source, rootMethodNames, maxDepth = 2) {
  const visited = new Set(rootMethodNames);
  const queue = [];
  for (const name of rootMethodNames) {
    for (const body of extractAllJavaMethodBodies(source, name)) {
      queue.push({ body, depth: 0 });
    }
  }
  const parts = [];
  while (queue.length > 0) {
    const { body, depth } = queue.shift();
    parts.push(body);
    if (depth >= maxDepth) continue;
    const noStr = stripJavaStringLiterals(body);
    const callRe = /(?:^|[^.\w$])(?:this\.)?([A-Za-z_]\w*)\s*\(/g;
    let match;
    while ((match = callRe.exec(noStr)) !== null) {
      const callee = match[1];
      if (JAVA_CONTROL_KEYWORDS.has(callee) || visited.has(callee)) continue;
      const calleeBodies = extractAllJavaMethodBodies(source, callee);
      if (calleeBodies.length > 0) {
        visited.add(callee);
        for (const cb of calleeBodies) {
          queue.push({ body: cb, depth: depth + 1 });
        }
      }
    }
  }
  return parts.join('\n');
}

/**
 * Reference JS implementation of WebAssetHandler.sanitizeAssetPath(rawPath).
 * Normalizes `/` -> `index.html` and returns a clean relative asset path inside `assets/web/`,
 * or `null` for any traversal, encoded separator, null byte, colon/scheme injection, or
 * non-leading-slash anomaly.
 */
export function sanitizeAndroidAssetPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.startsWith('/')) return null;
  // Reject raw control chars, backslashes, colons, query/fragment delimiters, or dot-dot.
  if (/[\0-\x1f\x7f\\:?#]/.test(rawPath)) return null;
  if (rawPath.includes('..')) return null;
  // Reject encoded null, dot, slash, backslash, colon, or double-encoding (%25).
  if (/%(?:00|2e|2f|5c|3a|25)/i.test(rawPath)) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }

  if (/[\0-\x1f\x7f\\:?#]/.test(decoded)) return null;
  if (decoded.includes('..')) return null;
  if (decoded === '/') return 'index.html';
  if (decoded.startsWith('//') || decoded.endsWith('/')) return null;

  const segments = decoded.slice(1).split('/');
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') return null;
  }
  return segments.join('/');
}

function isPrivateOrLoopbackIPv4(host) {
  if (!isIPv4(host)) return false;
  const [a, b] = host.split('.').map(Number);
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/**
 * Strict navigation allowlist for Android WebView:
 * - `https://appassets.androidplatform.net/...` (default HTTPS port only, no credentials)
 * - `http://` to private RFC1918 IPv4 (`10/8`, `172.16/12`, `192.168/16`) or loopback
 *   (`127/8`, `localhost`, `[::1]`) only, with no credentials and valid non-zero port.
 * Rejects external origins, `file://`, `javascript:`, public IPs, credentials, and malformed URLs.
 */
export function isAllowedAndroidOrigin(urlString) {
  if (typeof urlString !== 'string') return false;
  const raw = urlString.trim();
  if (!raw || /[\s\0-\x1f\x7f]/.test(raw)) return false;

  const schemeMatch = /^(https?):\/\/([^/?#]+)/i.exec(raw);
  if (!schemeMatch) return false;
  const rawAuthority = schemeMatch[2];
  // Reject credentials even if username/password are empty (e.g. `http://@127.0.0.1/`).
  if (rawAuthority.includes('@')) return false;

  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;

  // Parse raw host from authority to prevent octal/hex/integer IPv4 normalization bypasses.
  let rawHost;
  let rawPort = '';
  if (rawAuthority.startsWith('[')) {
    const closeIdx = rawAuthority.indexOf(']');
    if (closeIdx === -1) return false;
    rawHost = rawAuthority.slice(0, closeIdx + 1).toLowerCase();
    const rest = rawAuthority.slice(closeIdx + 1);
    if (rest) {
      if (!rest.startsWith(':')) return false;
      rawPort = rest.slice(1);
    }
  } else {
    const colonIdx = rawAuthority.indexOf(':');
    if (colonIdx !== -1) {
      rawHost = rawAuthority.slice(0, colonIdx).toLowerCase();
      rawPort = rawAuthority.slice(colonIdx + 1);
    } else {
      rawHost = rawAuthority.toLowerCase();
    }
  }

  if (rawPort !== '') {
    if (!/^\d+$/.test(rawPort)) return false;
    const portNum = Number(rawPort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return false;
  }

  if (url.protocol === 'https:') {
    if (rawHost !== ANDROID_APP_HOST || url.hostname !== ANDROID_APP_HOST) return false;
    // Allow default HTTPS port only (omitted or explicit 443).
    return url.port === '';
  }

  if (url.protocol === 'http:') {
    if (rawHost === 'localhost' || rawHost === '[::1]') {
      return url.hostname === rawHost;
    }
    if (!isPrivateOrLoopbackIPv4(rawHost)) return false;
    return url.hostname === rawHost;
  }

  return false;
}

function readExpectedVersions(repoRoot) {
  const expected = [];
  const sources = [];

  const previewPath = join(repoRoot, 'desktop/preview-builder.json');
  if (existsSync(previewPath)) {
    try {
      const previewJson = JSON.parse(readFileSync(previewPath, 'utf8'));
      const ver = previewJson?.extraMetadata?.version;
      if (typeof ver === 'string' && ver.trim()) {
        expected.push(ver.trim());
        sources.push(`desktop/preview-builder.json (${ver.trim()})`);
      }
    } catch {
      // Handled below if no valid version sources exist.
    }
  }

  const pkgPath = join(repoRoot, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkgJson = JSON.parse(readFileSync(pkgPath, 'utf8'));
      const ver = pkgJson?.version;
      if (typeof ver === 'string' && ver.trim() && !expected.includes(ver.trim())) {
        expected.push(ver.trim());
        sources.push(`package.json (${ver.trim()})`);
      }
    } catch {
      // Handled below if no valid version sources exist.
    }
  }

  return { expected, sources };
}

function checkGradleVersionSync(gradleCode, expectedVersions, versionSources) {
  const errors = [];
  if (expectedVersions.length === 0) {
    errors.push('android/app/build.gradle: unable to determine expected version from desktop/preview-builder.json or package.json');
    return errors;
  }

  // Locate versionName assignment line(s).
  const versionNameLine = gradleCode.match(/^\s*versionName\s*=?\s*(.+)$/m);
  if (!versionNameLine) {
    errors.push('android/app/build.gradle: missing versionName declaration');
  } else {
    const rhs = versionNameLine[1].trim();
    const directLiteral = /^["']([^"']+)["'](?:\s*;)?$/.exec(rhs);
    const fallbackLiteral = /(?:\?:|,)\s*["']([^"']+)["']/.exec(rhs);
    if (directLiteral) {
      if (!expectedVersions.includes(directLiteral[1])) {
        errors.push(
          `android/app/build.gradle: versionName "${directLiteral[1]}" does not match ${versionSources.join(' or ')}`,
        );
      }
    } else if (fallbackLiteral) {
      if (!expectedVersions.includes(fallbackLiteral[1])) {
        errors.push(
          `android/app/build.gradle: versionName fallback "${fallbackLiteral[1]}" does not match ${versionSources.join(' or ')}`,
        );
      }
    } else {
      const ident = /^([A-Za-z_]\w*)$/.exec(rhs.replace(/;$/, '').trim());
      const readsBaseline = /(?:preview-builder\.json|package\.json)/.test(gradleCode);
      if (ident) {
        const defMatch = gradleCode.match(
          new RegExp(`\\b${ident[1]}\\s*=\\s*([^\\n]+)`),
        );
        const defRhs = defMatch ? defMatch[1].trim() : '';
        const defLiteral = /^["']([^"']+)["']/.exec(defRhs) || /\?:\s*["']([^"']+)["']/.exec(defRhs);
        if (defLiteral && !expectedVersions.includes(defLiteral[1])) {
          errors.push(
            `android/app/build.gradle: versionName variable ${ident[1]} ("${defLiteral[1]}") does not match ${versionSources.join(' or ')}`,
          );
        } else if (!defLiteral && !readsBaseline) {
          errors.push(
            `android/app/build.gradle: versionName (${rhs}) does not match ${versionSources.join(' or ')}`,
          );
        }
      } else if (!readsBaseline) {
        errors.push(
          `android/app/build.gradle: versionName (${rhs}) does not match ${versionSources.join(' or ')}`,
        );
      }
    }
  }

  // Locate versionCode assignment line(s).
  const versionCodeLine = gradleCode.match(/^\s*versionCode\s*=?\s*(.+)$/m);
  if (!versionCodeLine) {
    errors.push('android/app/build.gradle: missing versionCode declaration');
  } else {
    const rhs = versionCodeLine[1].trim().replace(/;$/, '').trim();
    const directInt = /^(-?\d+)$/.exec(rhs);
    const fallbackInt = /(?:\?:|,)\s*["']?(-?\d+)["']?/.exec(rhs);
    if (directInt) {
      const code = Number(directInt[1]);
      if (!Number.isSafeInteger(code) || code < 1) {
        errors.push(`android/app/build.gradle: versionCode must be a positive integer, got ${directInt[1]}`);
      }
    } else if (fallbackInt) {
      const code = Number(fallbackInt[1]);
      if (!Number.isSafeInteger(code) || code < 1) {
        errors.push(`android/app/build.gradle: versionCode fallback must be a positive integer, got ${fallbackInt[1]}`);
      }
    } else {
      const ident = /^([A-Za-z_]\w*)$/.exec(rhs);
      const callMatch = /^([A-Za-z_]\w*)\s*\(/.exec(rhs);
      if (ident) {
        const defMatch = gradleCode.match(new RegExp(`\\b${ident[1]}\\s*=\\s*([^\\n]+)`));
        const defRhs = defMatch ? defMatch[1].trim() : '';
        const defInt = /^(-?\d+)\b/.exec(defRhs) || /\?:\s*["']?(-?\d+)["']?/.exec(defRhs);
        if (defInt) {
          const code = Number(defInt[1]);
          if (!Number.isSafeInteger(code) || code < 1) {
            errors.push(`android/app/build.gradle: versionCode variable ${ident[1]} must be >= 1, got ${defInt[1]}`);
          }
        } else if (!defMatch) {
          errors.push(`android/app/build.gradle: unable to verify positive integer versionCode (${rhs})`);
        }
      } else if (callMatch && new RegExp(`\\bdef\\s+${callMatch[1]}\\s*\\(`).test(gradleCode)) {
        // Computed via a local Groovy helper function in build.gradle.
      } else {
        errors.push(`android/app/build.gradle: unable to verify positive integer versionCode (${rhs})`);
      }
    }
  }

  return errors;
}

/**
 * Deterministic source/config contract check for the Android native shell project.
 * Returns `{ passed, errors, checks }`.
 */
export function checkAndroidProject(repoRoot) {
  const root = resolve(repoRoot);
  const errors = [];
  const checks = [];

  const record = (name, ok, errMsg, detail = '') => {
    checks.push({ name, passed: ok, detail: ok ? detail : errMsg });
    if (!ok) errors.push(errMsg);
  };

  // 1. Required files presence.
  const files = new Map();
  for (const rel of REQUIRED_ANDROID_FILES) {
    const abs = join(root, rel);
    let ok = false;
    try {
      if (statSync(abs).isFile()) {
        const content = readFileSync(abs, 'utf8');
        if (content.trim().length > 0) {
          files.set(rel, content);
          ok = true;
        }
      }
    } catch {
      ok = false;
    }
    record(`file:${rel}`, ok, `Missing or empty required Android file: ${rel}`);
  }

  // 2. settings.gradle includes :app
  const settingsRaw = files.get('android/settings.gradle');
  if (settingsRaw) {
    const settingsCode = stripCLikeComments(settingsRaw);
    record(
      'gradle:settings-app-module',
      /\binclude\b[^;\n]*['"]:app['"]/.test(settingsCode),
      'android/settings.gradle: must include :app module',
    );
  }

  // 3. app/build.gradle package ID, namespace, and version sync
  const appGradleRaw = files.get('android/app/build.gradle');
  if (appGradleRaw) {
    const appGradleCode = stripCLikeComments(appGradleRaw);
    const hasAppId = new RegExp(`\\bapplicationId\\s*=?\\s*["']${ANDROID_PACKAGE_ID.replaceAll('.', '\\.')}["']`).test(appGradleCode);
    record(
      'gradle:application-id',
      hasAppId,
      `android/app/build.gradle: must set applicationId "${ANDROID_PACKAGE_ID}"`,
    );

    const hasNamespace = new RegExp(`\\bnamespace\\s*=?\\s*["']${ANDROID_PACKAGE_ID.replaceAll('.', '\\.')}["']`).test(appGradleCode);
    record(
      'gradle:namespace',
      hasNamespace,
      `android/app/build.gradle: must set namespace "${ANDROID_PACKAGE_ID}"`,
    );

    const { expected, sources } = readExpectedVersions(root);
    const versionErrors = checkGradleVersionSync(appGradleCode, expected, sources);
    record(
      'gradle:version-sync',
      versionErrors.length === 0,
      versionErrors.join('; '),
      `matched ${sources.join(' / ')}`,
    );
  }

  // 4. AndroidManifest.xml invariants
  const manifestRaw = files.get('android/app/src/main/AndroidManifest.xml');
  if (manifestRaw) {
    const manifest = stripXmlComments(manifestRaw);

    record(
      'manifest:gyroscope-feature',
      /<uses-feature\b[^>]*android:name\s*=\s*["']android\.hardware\.sensor\.gyroscope["']/i.test(manifest),
      'AndroidManifest.xml: must declare <uses-feature android:name="android.hardware.sensor.gyroscope" ...>',
    );

    const hasResizeableTrue = /\bandroid:resizeableActivity\s*=\s*["']true["']/.test(manifest);
    const hasResizeableFalse = /\bandroid:resizeableActivity\s*=\s*["']false["']/.test(manifest);
    record(
      'manifest:resizeable-activity',
      hasResizeableTrue && !hasResizeableFalse,
      'AndroidManifest.xml: must declare android:resizeableActivity="true" (and never "false")',
    );

    const configMatch = manifest.match(/\bandroid:configChanges\s*=\s*["']([^"']+)["']/);
    const configTokens = new Set(
      configMatch ? configMatch[1].split('|').map(t => t.trim()).filter(Boolean) : [],
    );
    const missingConfig = REQUIRED_CONFIG_CHANGES.filter(tok => !configTokens.has(tok));
    record(
      'manifest:config-changes',
      missingConfig.length === 0,
      `AndroidManifest.xml: android:configChanges missing required flags: ${missingConfig.join(', ')}`,
    );

    const hasNetSecRef = /\bandroid:networkSecurityConfig\s*=\s*["']@xml\/network_security_config["']/.test(manifest);
    const hasGlobalCleartext = /\bandroid:usesCleartextTraffic\s*=\s*["']true["']/.test(manifest);
    record(
      'manifest:network-security-config',
      hasNetSecRef && !hasGlobalCleartext,
      hasGlobalCleartext
        ? 'AndroidManifest.xml: must NOT set android:usesCleartextTraffic="true"'
        : 'AndroidManifest.xml: must reference android:networkSecurityConfig="@xml/network_security_config"',
    );

    const hasInternet = /<uses-permission\b[^>]*android:name\s*=\s*["']android\.permission\.INTERNET["']/.test(manifest);
    const hasNetState = /<uses-permission\b[^>]*android:name\s*=\s*["']android\.permission\.ACCESS_NETWORK_STATE["']/.test(manifest);
    record(
      'manifest:permissions',
      hasInternet && hasNetState,
      `AndroidManifest.xml: missing required permission(s): ${[
        !hasInternet ? 'INTERNET' : null,
        !hasNetState ? 'ACCESS_NETWORK_STATE' : null,
      ].filter(Boolean).join(', ')}`,
    );

    const hasHighSamplingRateSensors =
      /<uses-permission\b[^>]*android:name\s*=\s*["']android\.permission\.HIGH_SAMPLING_RATE_SENSORS["']/.test(manifest);
    record(
      'manifest:high-sampling-rate-sensors',
      hasHighSamplingRateSensors,
      'AndroidManifest.xml: must declare <uses-permission android:name="android.permission.HIGH_SAMPLING_RATE_SENSORS" /> for >=200 Hz gyro sampling on Android 12+ (targetSdk 35)',
    );

    const hasVibratePermission =
      /<uses-permission\b[^>]*android:name\s*=\s*["']android\.permission\.VIBRATE["']/.test(manifest);
    record(
      'manifest:vibrate-permission',
      hasVibratePermission,
      'AndroidManifest.xml: must declare <uses-permission android:name="android.permission.VIBRATE" /> for Vibrator/VibrationEffect custom haptic waveforms',
    );
  }

  // 5. network_security_config.xml invariants
  const netSecRaw = files.get('android/app/src/main/res/xml/network_security_config.xml');
  if (netSecRaw) {
    const netSec = stripXmlComments(netSecRaw);
    const hasRoot = /<network-security-config\b/.test(netSec);
    const disablesBaseCleartext = /<base-config\b[^>]*cleartextTrafficPermitted\s*=\s*["']false["']/.test(netSec);
    const enablesBaseCleartext = /<base-config\b[^>]*cleartextTrafficPermitted\s*=\s*["']true["']/.test(netSec);
    record(
      'netsec:base-config-no-cleartext',
      hasRoot && disablesBaseCleartext && !enablesBaseCleartext,
      'network_security_config.xml: <base-config> must set cleartextTrafficPermitted="false"',
    );

    const badCleartextDomains = [];
    const domainBlockRe = /<domain-config\b[^>]*cleartextTrafficPermitted\s*=\s*["']true["'][^>]*>([\s\S]*?)<\/domain-config>/gi;
    let blockMatch;
    while ((blockMatch = domainBlockRe.exec(netSec)) !== null) {
      const domainRe = /<domain\b[^>]*>([^<]+)<\/domain>/gi;
      let domMatch;
      while ((domMatch = domainRe.exec(blockMatch[1])) !== null) {
        const host = domMatch[1].trim().toLowerCase();
        const isLocalLan =
          host === 'localhost' ||
          host === '::1' ||
          host.endsWith('.local') ||
          isPrivateOrLoopbackIPv4(host);
        if (!isLocalLan) badCleartextDomains.push(host);
      }
    }
    record(
      'netsec:cleartext-domains-local-only',
      badCleartextDomains.length === 0,
      `network_security_config.xml: cleartext domain-config permits non-LAN/public host(s): ${badCleartextDomains.join(', ')}`,
    );
  }

  // 6. Java package declarations across all Java files
  const javaFiles = REQUIRED_ANDROID_FILES.filter(f => f.endsWith('.java'));
  for (const rel of javaFiles) {
    const raw = files.get(rel);
    if (!raw) continue;
    const code = stripCLikeComments(raw);
    record(
      `java-package:${rel}`,
      new RegExp(`^\\s*package\\s+${ANDROID_PACKAGE_ID.replaceAll('.', '\\.')}\\s*;`, 'm').test(code),
      `${rel}: must declare package ${ANDROID_PACKAGE_ID};`,
    );
  }

  // 7. GyroBridge.java invariants
  const gyroRaw = files.get('android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java');
  if (gyroRaw) {
    const gyroCode = stripCLikeComments(gyroRaw);
    record(
      'gyro:type-gyroscope',
      /\bSensor\.TYPE_GYROSCOPE\b/.test(gyroCode),
      'GyroBridge.java: must use Sensor.TYPE_GYROSCOPE as primary sensor',
    );
    record(
      'gyro:type-game-rotation-vector-fallback',
      /\bSensor\.TYPE_GAME_ROTATION_VECTOR\b/.test(gyroCode),
      'GyroBridge.java: must support Sensor.TYPE_GAME_ROTATION_VECTOR fallback',
    );
    record(
      'gyro:sensor-delay-game',
      /\bSensorManager\.SENSOR_DELAY_GAME\b/.test(gyroCode),
      'GyroBridge.java: must register sensors at SensorManager.SENSOR_DELAY_GAME',
    );
    const hasUnregister = /\bunregisterListener\s*\(/.test(gyroCode);
    const hasStopOrPause = /\b(?:stop|pause|onPause)\s*\([^)]*\)\s*\{/.test(gyroCode);
    record(
      'gyro:unregister-on-stop',
      hasUnregister && hasStopOrPause,
      'GyroBridge.java: must unregister sensor listener in stop()/pause()',
    );
    const hasPureStaticMath = /\bstatic\s+(?:final\s+)?[A-Za-z_][A-Za-z0-9_<>,.?\s[\]]*\s+(?!main\b)[A-Za-z_]\w*\s*\([^)]*\)\s*(?:throws\s+[A-Za-z0-9_.,\s]+)?\{/.test(gyroCode);
    record(
      'gyro:static-math',
      hasPureStaticMath,
      'GyroBridge.java: must expose pure static orientation/delta math testable in JVM JUnit tests',
    );
    record(
      'gyro:dispatch-hook',
      /__emberGyroPush\b/.test(gyroCode),
      'GyroBridge.java: must dispatch samples to __emberGyroPush',
    );

    const hasHandlerThread = /\bHandlerThread\b/.test(gyroCode) && /\bnew\s+HandlerThread\s*\(/.test(gyroCode);
    const hasSensorHandler = /\bnew\s+Handler\s*\(/.test(gyroCode) && /\bgetLooper\s*\(\s*\)/.test(gyroCode);
    const registerArgLists = extractCallArgumentLists(gyroCode, 'registerListener');
    const registersOffUiThread = registerArgLists.some(
      args => args.length >= 4 && !/^(?:\d+[lL]?|null)$/.test(args[args.length - 1]),
    );
    const hasThreadCleanup = /\bquit(?:Safely)?\s*\(\s*\)/.test(gyroCode);
    record(
      'gyro:sensor-handler-thread',
      hasHandlerThread && hasSensorHandler && registersOffUiThread && hasThreadCleanup,
      `GyroBridge.java: must run sensor callbacks on dedicated off-UI-thread HandlerThread (${[
        !hasHandlerThread ? 'new HandlerThread(...)' : null,
        !hasSensorHandler ? 'new Handler(thread.getLooper())' : null,
        !registersOffUiThread ? 'registerListener(..., handler)' : null,
        !hasThreadCleanup ? 'quitSafely()/quit()' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasHighRateUs = /\b5_?000\b/.test(gyroCode);
    const hasMinDelay = /\bgetMinDelay\s*\(\s*\)/.test(gyroCode);
    const catchesSecEx = /\bcatch\s*\([^)]*\bSecurityException\b/.test(gyroCode);
    const hasDelayGameFallback = /\bSensorManager\.SENSOR_DELAY_GAME\b/.test(gyroCode);
    record(
      'gyro:high-rate-sampling',
      hasHighRateUs && hasMinDelay && catchesSecEx && hasDelayGameFallback,
      `GyroBridge.java: must request high-rate sampling (5000 us / getMinDelay()) with SecurityException fallback to SENSOR_DELAY_GAME (${[
        !hasHighRateUs ? '5000 us period' : null,
        !hasMinDelay ? 'getMinDelay()' : null,
        !catchesSecEx ? 'catch (SecurityException)' : null,
        !hasDelayGameFallback ? 'SENSOR_DELAY_GAME fallback' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const pullModeAnalysis = analyzeGyroPullMode(gyroCode);
    const hasAccumulatorClass = /\b(?:static\s+(?:final\s+)?|final\s+static\s+)class\s+GyroAccumulator\b/.test(gyroCode);
    const drainBodies = [
      ...extractAllJavaMethodBodies(gyroCode, 'drainGyroDeltas'),
      ...extractAllJavaMethodBodies(gyroCode, 'drain'),
    ];
    const hasDrainMethod = drainBodies.some(b => b.trim().length > 0);
    const drainHelperBodies = [...drainBodies];
    for (const db of drainBodies) {
      const noStr = stripJavaStringLiterals(db);
      for (const m of noStr.matchAll(/(?:^|[^.\w$])(?:this\.)?([A-Za-z_]\w*)\s*\(/g)) {
        const helper = m[1];
        if (!JAVA_CONTROL_KEYWORDS.has(helper)) {
          drainHelperBodies.push(...extractAllJavaMethodBodies(gyroCode, helper));
        }
      }
    }
    const drainZeroesDeltas = drainHelperBodies.some(b => /=\s*0(?:\.0+)?[dDfF]?\s*;/.test(b));
    const hasSync = /\bsynchronized\b/.test(gyroCode);
    const accumFieldNames = [...gyroCode.matchAll(/\bGyroAccumulator\s+([A-Za-z_]\w*)\b/g)].map(m => m[1]);
    const feedsAccumulator = accumFieldNames.some(
      name => new RegExp(`\\b${name}\\s*\\.\\s*[A-Za-z_]\\w*\\s*\\(`).test(pullModeAnalysis.pullModeActiveClosure),
    );
    record(
      'gyro:native-accumulator',
      hasAccumulatorClass && hasDrainMethod && drainZeroesDeltas && hasSync && feedsAccumulator,
      `GyroBridge.java: must provide synchronized native GyroAccumulator with drainGyroDeltas/drain() fed by onSensorChanged (${[
        !hasAccumulatorClass ? 'static class GyroAccumulator' : null,
        !hasDrainMethod ? 'drainGyroDeltas/drain()' : null,
        !drainZeroesDeltas ? 'drain zeroes deltas' : null,
        !hasSync ? 'synchronized lock' : null,
        !feedsAccumulator ? 'onSensorChanged feeds GyroAccumulator' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const pullModeNoEvalOk =
      pullModeAnalysis.hasOnSensorChanged &&
      !pullModeAnalysis.hasPullModeEval &&
      (!pullModeAnalysis.usedPullModeGate || pullModeAnalysis.pullModeDefaultsTrue);
    record(
      'gyro:pull-mode-no-per-event-eval',
      pullModeNoEvalOk,
      `GyroBridge.java: must perform zero per-event evaluateJavascript calls in onSensorChanged when pull mode is active (${[
        !pullModeAnalysis.hasOnSensorChanged ? 'missing onSensorChanged' : null,
        pullModeAnalysis.hasPullModeEval ? 'evaluateJs/evaluateJavascript reachable on pull-mode sensor path' : null,
        pullModeAnalysis.usedPullModeGate && !pullModeAnalysis.pullModeDefaultsTrue ? 'pullMode must default to true' : null,
      ].filter(Boolean).join(', ')})`,
    );
  }

  // 8. WebAssetHandler.java invariants
  const assetRaw = files.get('android/app/src/main/java/io/github/denistang/emberquay/WebAssetHandler.java');
  let assetCode = '';
  if (assetRaw) {
    assetCode = stripCLikeComments(assetRaw);
    record(
      'assets:appassets-origin',
      assetCode.includes(ANDROID_APP_HOST) && /["'][^"']*web(?:\/|["'])/.test(assetCode),
      `WebAssetHandler.java: must serve assets/web/ under https://${ANDROID_APP_HOST}/`,
    );
    const hasSanitizeMethod = /\bstatic\s+String\s+sanitizeAssetPath\s*\(\s*(?:final\s+)?String\s+[A-Za-z_]\w*\s*\)/.test(assetCode);
    const sanitizeBody = extractJavaMethodBody(assetCode, 'sanitizeAssetPath');
    const nonTrivialSanitize = Boolean(sanitizeBody && sanitizeBody.trim().length > 0 && !/^\s*return\s+\w+\s*;\s*$/.test(sanitizeBody));
    const guardsDotDot = assetCode.includes('".."');
    const guardsPct2e = /%2e/i.test(assetCode);
    const guardsBackslash = /\\\\|%5c/i.test(assetCode);
    const guardsNull = /\\0|\\u0000|%00|indexOf\s*\(\s*0\s*\)|(?:==|<=|<)\s*(?:0\b|0x1[fF]|0x20|32\b)/.test(assetCode);
    const guardsColon = /["'][^"']*:[^"']*["']|':'|%3a/i.test(assetCode);
    record(
      'assets:sanitize-asset-path',
      hasSanitizeMethod && nonTrivialSanitize && guardsDotDot && guardsPct2e && guardsBackslash && guardsNull && guardsColon,
      `WebAssetHandler.java: pure static sanitizeAssetPath(String) missing guards: ${[
        !hasSanitizeMethod ? 'method signature' : null,
        !nonTrivialSanitize ? 'non-trivial body' : null,
        !guardsDotDot ? '..' : null,
        !guardsPct2e ? '%2e' : null,
        !guardsBackslash ? 'backslash' : null,
        !guardsNull ? 'null-byte' : null,
        !guardsColon ? 'colon/scheme' : null,
      ].filter(Boolean).join(', ')}`,
    );

    const missingMimes = [];
    for (const { ext, mimePattern } of REQUIRED_MIME_TYPES) {
      const bare = ext.slice(1);
      const hasExt = new RegExp(`["']\\.${bare}["']|["']${bare}["']`).test(assetCode);
      const hasMime = mimePattern.test(assetCode);
      if (!hasExt || !hasMime) missingMimes.push(ext);
    }
    record(
      'assets:mime-types',
      missingMimes.length === 0,
      `WebAssetHandler.java: missing MIME mapping(s) for: ${missingMimes.join(', ')}`,
    );
  }

  // 8b. HapticEngine.java invariants (Linear-Actuator HapticEngine)
  const hapticRaw = files.get('android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java');
  if (hapticRaw) {
    const hapticCode = stripCLikeComments(hapticRaw);

    const hasHapticPackage = new RegExp(`^\\s*package\\s+${ANDROID_PACKAGE_ID.replaceAll('.', '\\.')}\\s*;`, 'm').test(hapticCode);
    const hasHapticClass = /\bpublic\s+(?:final\s+)?class\s+HapticEngine\b/.test(hapticCode);
    record(
      'haptic:class-declaration',
      hasHapticPackage && hasHapticClass,
      `HapticEngine.java: must declare package ${ANDROID_PACKAGE_ID} and public class HapticEngine`,
    );

    const hasVibrationEffect = /\bVibrationEffect\b/.test(hapticCode);
    const hasCreateWaveform = /\bcreateWaveform\s*\(/.test(hapticCode);
    const hasCreateOneShot = /\bcreateOneShot\s*\(/.test(hapticCode);
    const hasComposition =
      /\bstartComposition\s*\(\s*\)/.test(hapticCode) &&
      /\baddPrimitive\s*\(/.test(hapticCode);
    const hasPrimitiveClick = /\bPRIMITIVE_CLICK\b/.test(hapticCode);
    const hasPrimitiveThud = /\bPRIMITIVE_THUD\b/.test(hapticCode);
    const hasPrimitiveTick = /\bPRIMITIVE_TICK\b/.test(hapticCode);
    const hasApi30Guard =
      /\bBuild\.VERSION\.SDK_INT\b/.test(hapticCode) &&
      /\b(?:Build\.VERSION_CODES\.R|30)\b/.test(hapticCode);
    const hasVibrateCall = /\bvibrate\s*\(/.test(hapticCode);
    record(
      'haptic:vibration-effect-composition',
      hasVibrationEffect &&
        hasCreateWaveform &&
        hasCreateOneShot &&
        hasComposition &&
        hasPrimitiveClick &&
        hasPrimitiveThud &&
        hasPrimitiveTick &&
        hasApi30Guard &&
        hasVibrateCall,
      `HapticEngine.java: must use VibrationEffect (createWaveform & createOneShot) with API 30+ VibrationEffect.Composition primitives (PRIMITIVE_CLICK, PRIMITIVE_THUD, PRIMITIVE_TICK) (${[
        !hasVibrationEffect ? 'VibrationEffect' : null,
        !hasCreateWaveform ? 'createWaveform(...)' : null,
        !hasCreateOneShot ? 'createOneShot(...)' : null,
        !hasComposition ? 'startComposition() + addPrimitive(...)' : null,
        !hasPrimitiveClick ? 'PRIMITIVE_CLICK' : null,
        !hasPrimitiveThud ? 'PRIMITIVE_THUD' : null,
        !hasPrimitiveTick ? 'PRIMITIVE_TICK' : null,
        !hasApi30Guard ? 'API 30 (Build.VERSION_CODES.R) SDK_INT guard' : null,
        !hasVibrateCall ? 'vibrator.vibrate(...)' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasVibratorManager =
      /\bVibratorManager\b/.test(hapticCode) &&
      /\bVIBRATOR_MANAGER_SERVICE\b/.test(hapticCode) &&
      /\bgetDefaultVibrator\s*\(\s*\)/.test(hapticCode);
    const hasApi31Guard =
      /\bBuild\.VERSION\.SDK_INT\b/.test(hapticCode) &&
      /\b(?:Build\.VERSION_CODES\.S|31)\b/.test(hapticCode);
    const hasLegacyVibrator =
      /\bVibrator\b/.test(hapticCode) && /\bVIBRATOR_SERVICE\b/.test(hapticCode);
    const hasHapticFeedbackFallback = /\bperformHapticFeedback\s*\(/.test(hapticCode);
    record(
      'haptic:vibrator-manager-fallback',
      hasVibratorManager && hasApi31Guard && hasLegacyVibrator && hasHapticFeedbackFallback,
      `HapticEngine.java: must use API 31+ VibratorManager with graceful fallback to API 26-30 Vibrator and performHapticFeedback (${[
        !hasVibratorManager ? 'VibratorManager + VIBRATOR_MANAGER_SERVICE + getDefaultVibrator()' : null,
        !hasApi31Guard ? 'API 31 (Build.VERSION_CODES.S) SDK_INT guard' : null,
        !hasLegacyVibrator ? 'API 26-30 Vibrator + VIBRATOR_SERVICE fallback' : null,
        !hasHapticFeedbackFallback ? 'performHapticFeedback(...) fallback' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasBuildWaveformSpecSig =
      /\b(?:public\s+)?(?:(?:final\s+)?static|static\s+final)\s+[A-Za-z_][A-Za-z0-9_<>,.?\s[\]]*\s+buildWaveformSpec\s*\(\s*(?:final\s+)?String\s+[A-Za-z_]\w*\s*,\s*(?:final\s+)?float\s+[A-Za-z_]\w*\s*\)/.test(hapticCode);
    const specBodies = extractAllJavaMethodBodies(hapticCode, 'buildWaveformSpec');
    const hasNonTrivialSpecBody = specBodies.some(b => b.trim().length > 0);
    const specIsPureJvm =
      hasNonTrivialSpecBody &&
      specBodies.every(b => !/\b(?:createWaveform|createOneShot|startComposition)\s*\(/.test(stripJavaStringLiterals(b)));
    const hasWaveformArrays = /\blong\s*\[\s*\]/.test(hapticCode) && /\bint\s*\[\s*\]/.test(hapticCode);
    const missingHapticKinds = REQUIRED_HAPTIC_KINDS.filter(
      k => !new RegExp(`["']${k}["']`, 'i').test(hapticCode),
    );
    const distinctHapticPairs = [
      ['fire', 'pistol'],
      ['fire', 'sniper'],
      ['pistol', 'sniper'],
      ['knife_light', 'knife_heavy'],
      ['hit', 'headshot'],
      ['reload', 'reloadDone'],
    ];
    const aliasedHapticPairs = distinctHapticPairs.filter(([a, b]) => {
      const fallthroughAB = new RegExp(`\\bcase\\s+["']${a}["']\\s*:\\s*case\\s+["']${b}["']\\s*:`, 'i');
      const fallthroughBA = new RegExp(`\\bcase\\s+["']${b}["']\\s*:\\s*case\\s+["']${a}["']\\s*:`, 'i');
      const orAB = new RegExp(`["']${a}["']\\s*\\.\\s*equals(?:IgnoreCase)?\\s*\\([^)]*\\)\\s*\\|\\|\\s*["']${b}["']\\s*\\.\\s*equals`, 'i');
      const orBA = new RegExp(`["']${b}["']\\s*\\.\\s*equals(?:IgnoreCase)?\\s*\\([^)]*\\)\\s*\\|\\|\\s*["']${a}["']\\s*\\.\\s*equals`, 'i');
      return fallthroughAB.test(hapticCode) || fallthroughBA.test(hapticCode) || orAB.test(hapticCode) || orBA.test(hapticCode);
    });
    const specScope = expandJavaMethodScope(hapticCode, ['buildWaveformSpec'], 2);
    const guardsNullKind = /\bnull\b/.test(specScope);
    const guardsInvalidIntensity =
      /\bFloat\.(?:isFinite|isNaN|isInfinite)\s*\(/.test(specScope) &&
      /(?:<=|<)\s*0(?:\.0+)?[fFdD]?\b/.test(specScope);
    const returnsNullFailClosed = /\breturn\s+null\s*;/.test(specScope);
    record(
      'haptic:waveform-spec-contract',
      hasBuildWaveformSpecSig &&
        specIsPureJvm &&
        hasWaveformArrays &&
        missingHapticKinds.length === 0 &&
        aliasedHapticPairs.length === 0 &&
        guardsNullKind &&
        guardsInvalidIntensity &&
        returnsNullFailClosed,
      `HapticEngine.java: pure static buildWaveformSpec(String, float) contract violation (${[
        !hasBuildWaveformSpecSig ? 'public static buildWaveformSpec(String kind, float intensity)' : null,
        !specIsPureJvm ? 'pure JVM-testable body (no VibrationEffect factory calls inside buildWaveformSpec)' : null,
        !hasWaveformArrays ? 'long[] timings and int[] amplitudes' : null,
        missingHapticKinds.length > 0 ? `missing kind(s): ${missingHapticKinds.join(', ')}` : null,
        aliasedHapticPairs.length > 0 ? `aliased distinct pair(s): ${aliasedHapticPairs.map(p => p.join('/')).join(', ')}` : null,
        !guardsNullKind ? 'null kind guard' : null,
        !guardsInvalidIntensity ? 'non-finite & <=0 intensity guard' : null,
        !returnsNullFailClosed ? 'return null fail-closed on invalid/unknown inputs' : null,
      ].filter(Boolean).join(', ')})`,
    );
  }

  // 9. MainActivity.java invariants
  const mainRaw = files.get('android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java');
  if (mainRaw) {
    const mainCode = stripCLikeComments(mainRaw);
    record(
      'main:display-cutout-mode',
      /\bLAYOUT_IN_DISPLAY_CUTOUT_MODE_(?:SHORT_EDGES|ALWAYS)\b/.test(mainCode),
      'MainActivity.java: must configure LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES or LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS',
    );

    const hasWindowInsets = /\bWindowInsets(?:Compat)?\b/.test(mainCode);
    const hasCutoutRead = /\b(?:displayCutout|getDisplayCutout)\s*\(/.test(mainCode);
    const hasSystemBarsRead = /\b(?:systemBars|getSystemWindowInset(?:Top|Bottom|Left|Right))\s*\(/.test(mainCode);
    const pushesInsets = /__emberAndroidInsets\b/.test(mainCode);
    record(
      'main:window-insets-push',
      hasWindowInsets && hasCutoutRead && hasSystemBarsRead && pushesInsets,
      `MainActivity.java: missing WindowInsets cutout/systemBars push to __emberAndroidInsets (${[
        !hasWindowInsets ? 'WindowInsets' : null,
        !hasCutoutRead ? 'displayCutout' : null,
        !hasSystemBarsRead ? 'systemBars' : null,
        !pushesInsets ? '__emberAndroidInsets' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const fileAccessLocked =
      /\bsetAllowFileAccess\s*\(\s*false\s*\)/.test(mainCode) &&
      !/\bsetAllowFileAccess\s*\(\s*true\s*\)/.test(mainCode);
    const universalLocked =
      /\bsetAllowUniversalAccessFromFileURLs\s*\(\s*false\s*\)/.test(mainCode) &&
      !/\bsetAllowUniversalAccessFromFileURLs\s*\(\s*true\s*\)/.test(mainCode);
    const fileUrlsLocked =
      /\bsetAllowFileAccessFromFileURLs\s*\(\s*false\s*\)/.test(mainCode) &&
      !/\bsetAllowFileAccessFromFileURLs\s*\(\s*true\s*\)/.test(mainCode);
    record(
      'main:webview-file-access-locked',
      fileAccessLocked && universalLocked && fileUrlsLocked,
      `MainActivity.java: WebView file access locks violated (${[
        !fileAccessLocked ? 'setAllowFileAccess(false)' : null,
        !universalLocked ? 'setAllowUniversalAccessFromFileURLs(false)' : null,
        !fileUrlsLocked ? 'setAllowFileAccessFromFileURLs(false)' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasBackHook = /__emberAndroidBack\b/.test(mainCode);
    const hasBackHandler = /\b(?:onBackPressed|OnBackPressedCallback|OnBackInvokedCallback)\b/.test(mainCode);
    record(
      'main:back-press-bridge',
      hasBackHook && hasBackHandler,
      'MainActivity.java: must handle Android back press and dispatch to __emberAndroidBack',
    );

    const onPauseBody = extractJavaMethodBody(mainCode, 'onPause');
    const onResumeBody = extractJavaMethodBody(mainCode, 'onResume');
    const pauseStopsGyro = Boolean(
      onPauseBody &&
      /gyro/i.test(onPauseBody) &&
      /\b(?:stop|pause|onPause|disable|release|setActive|updateGyro)\w*\s*\(/i.test(onPauseBody),
    );
    const resumeStartsGyro = Boolean(
      onResumeBody &&
      /gyro/i.test(onResumeBody) &&
      /\b(?:start|resume|onResume|enable|setActive|updateGyro|syncGyro)\w*\s*\(/i.test(onResumeBody),
    );
    record(
      'main:gyro-lifecycle',
      pauseStopsGyro && resumeStartsGyro,
      `MainActivity.java: must pause/resume GyroBridge in onPause()/onResume() (${[
        !pauseStopsGyro ? 'onPause missing gyro stop/pause' : null,
        !resumeStartsGyro ? 'onResume missing gyro start/resume' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const navOverrideBodies = extractAllJavaMethodBodies(mainCode, 'shouldOverrideUrlLoading');
    const combinedNavCode = `${mainCode}\n${assetCode}`;
    const hasAppHostAllow = combinedNavCode.includes(ANDROID_APP_HOST);
    const hasPrivateLanCheck = (
      (/\b192\b/.test(combinedNavCode) && /\b168\b/.test(combinedNavCode) && /\b172\b/.test(combinedNavCode) && /\b10\b/.test(combinedNavCode) && /\b127\b/.test(combinedNavCode)) ||
      (/\bisSiteLocalAddress\s*\(/.test(combinedNavCode) && /\bisLoopbackAddress\s*\(/.test(combinedNavCode))
    );
    const navNotAlwaysFalse = navOverrideBodies.length > 0 &&
      navOverrideBodies.every(body => !/^\s*return\s+false\s*;\s*$/.test(body));
    record(
      'main:navigation-allowlist',
      navNotAlwaysFalse && hasAppHostAllow && hasPrivateLanCheck,
      'MainActivity.java: must enforce strict URL navigation allowlist (appassets.androidplatform.net + private RFC1918/loopback HTTP only) in shouldOverrideUrlLoading',
    );

    record(
      'main:registers-android-bridge',
      /\baddJavascriptInterface\s*\(/.test(mainCode) && /\bAndroidBridge\b/.test(mainCode),
      'MainActivity.java: must register AndroidBridge via addJavascriptInterface()',
    );

    const hasGetSupportedModes = /\bgetSupportedModes\s*\(\s*\)/.test(mainCode);
    const hasPreferredDisplayModeId = /\bpreferredDisplayModeId\s*=/.test(mainCode);
    const hasPreferredRefreshRate = /\bpreferredRefreshRate\s*=/.test(mainCode);
    const selectModeBodies = extractAllJavaMethodBodies(mainCode, 'selectBestDisplayMode');
    const hasSelectBestDisplayMode =
      /\b(?:final\s+)?static\s+(?:final\s+)?[A-Za-z_][A-Za-z0-9_<>,.?\s[\]]*\s+selectBestDisplayMode\s*\(/.test(mainCode);
    const hasSelectModeLogic = selectModeBodies.some(b => b.trim().length > 0 && /[<>]=?/.test(b));
    const invokesSelectMode =
      (stripJavaStringLiterals(mainCode).match(/\bselectBestDisplayMode\s*\(/g) || []).length >=
      selectModeBodies.length + 1;
    const hasMinHrrBound = /\b(?:120(?:\.0)?|119\.5)[fFdD]?\b/.test(mainCode);
    const hasMaxHrrBound = /\b165(?:\.0|\.5)?[fFdD]?\b/.test(mainCode);
    record(
      'main:high-refresh-rate-mode',
      hasGetSupportedModes &&
        hasPreferredDisplayModeId &&
        hasPreferredRefreshRate &&
        hasSelectBestDisplayMode &&
        hasSelectModeLogic &&
        invokesSelectMode &&
        hasMinHrrBound &&
        hasMaxHrrBound,
      `MainActivity.java: must implement 120-165 Hz display mode selection via pure static selectBestDisplayMode (${[
        !hasGetSupportedModes ? 'getSupportedModes()' : null,
        !hasPreferredDisplayModeId ? 'preferredDisplayModeId' : null,
        !hasPreferredRefreshRate ? 'preferredRefreshRate' : null,
        !hasSelectBestDisplayMode ? 'pure static selectBestDisplayMode' : null,
        !hasSelectModeLogic ? 'selectBestDisplayMode comparison logic' : null,
        !invokesSelectMode ? 'call site invoking selectBestDisplayMode' : null,
        !hasMinHrrBound ? '120 Hz lower bound' : null,
        !hasMaxHrrBound ? '165 Hz upper bound' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const arrPowerSavingsDisabled =
      /\bsetFrameRatePowerSavingsBalanced\s*\(\s*false\s*\)/.test(mainCode) &&
      !/\bsetFrameRatePowerSavingsBalanced\s*\(\s*true\s*\)/.test(mainCode);
    const hasRequestedFrameRate = /\bsetRequestedFrameRate\s*\(/.test(mainCode);
    const hasApi35Guard =
      /\bBuild\.VERSION\.SDK_INT\b/.test(mainCode) &&
      /\b(?:Build\.VERSION_CODES\.VANILLA_ICE_CREAM|35)\b/.test(mainCode);
    record(
      'main:android15-arr-opt-out',
      arrPowerSavingsDisabled && hasRequestedFrameRate && hasApi35Guard,
      `MainActivity.java: must opt out of Android 15 ARR throttling behind API 35 guard (${[
        !arrPowerSavingsDisabled ? 'setFrameRatePowerSavingsBalanced(false)' : null,
        !hasRequestedFrameRate ? 'setRequestedFrameRate(...)' : null,
        !hasApi35Guard ? 'API 35 (VANILLA_ICE_CREAM) SDK_INT guard' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const onTrimBody = extractJavaMethodBody(mainCode, 'onTrimMemory');
    const onLowBody = extractJavaMethodBody(mainCode, 'onLowMemory');
    const trimNonTrivial = Boolean(
      onTrimBody && onTrimBody.replace(/\bsuper\.onTrimMemory\s*\([^)]*\)\s*;/g, '').trim().length > 0,
    );
    const lowNonTrivial = Boolean(
      onLowBody && onLowBody.replace(/\bsuper\.onLowMemory\s*\([^)]*\)\s*;/g, '').trim().length > 0,
    );
    const hasMemoryHook = /__emberAndroidMemoryPressure\b/.test(mainCode);
    record(
      'main:memory-pressure-hooks',
      trimNonTrivial && lowNonTrivial && hasMemoryHook,
      `MainActivity.java: must override onTrimMemory() & onLowMemory() and dispatch to __emberAndroidMemoryPressure (${[
        !trimNonTrivial ? 'onTrimMemory(int)' : null,
        !lowNonTrivial ? 'onLowMemory()' : null,
        !hasMemoryHook ? '__emberAndroidMemoryPressure' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasAddThermal = /\baddThermalStatusListener\s*\(/.test(mainCode);
    const hasRemoveThermal = /\bremoveThermalStatusListener\s*\(/.test(mainCode);
    const hasThermalHook = /__emberAndroidThermal\b/.test(mainCode);
    const hasApi29Guard =
      /\bBuild\.VERSION\.SDK_INT\b/.test(mainCode) &&
      /\b(?:Build\.VERSION_CODES\.Q|29)\b/.test(mainCode);
    record(
      'main:thermal-status-listener',
      hasAddThermal && hasRemoveThermal && hasThermalHook && hasApi29Guard,
      `MainActivity.java: must register/unregister thermal status listener (API 29+) and dispatch to __emberAndroidThermal (${[
        !hasAddThermal ? 'addThermalStatusListener' : null,
        !hasRemoveThermal ? 'removeThermalStatusListener' : null,
        !hasThermalHook ? '__emberAndroidThermal' : null,
        !hasApi29Guard ? 'API 29 (Build.VERSION_CODES.Q) SDK_INT guard' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hasRendererPriority =
      /\bsetRendererPriorityPolicy\s*\(/.test(mainCode) && /\bRENDERER_PRIORITY_IMPORTANT\b/.test(mainCode);
    const renderGoneBody = extractJavaMethodBody(mainCode, 'onRenderProcessGone');
    const handlesRenderGone = Boolean(renderGoneBody && /\breturn\s+true\s*;/.test(renderGoneBody));
    record(
      'main:webview-lmk-resilience',
      hasRendererPriority && handlesRenderGone,
      `MainActivity.java: must configure WebView LMK/OOM resilience (${[
        !hasRendererPriority ? 'setRendererPriorityPolicy(RENDERER_PRIORITY_IMPORTANT, ...)' : null,
        !handlesRenderGone ? 'onRenderProcessGone returning true' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hapticFieldNames = [...mainCode.matchAll(/\bHapticEngine\s+([A-Za-z_]\w*)\b/g)].map(m => m[1]);
    const instantiatesHapticEngine = /\bnew\s+HapticEngine\s*\(/.test(mainCode);
    const performHapticBodies = extractAllJavaMethodBodies(mainCode, 'performHaptic');
    const performHapticScopeNoStr = stripJavaStringLiterals(expandJavaMethodScope(mainCode, ['performHaptic'], 2));
    const performHapticCallsEngine = performHapticBodies.length > 0 && (
      /\bHapticEngine\s*\./.test(performHapticScopeNoStr) ||
      hapticFieldNames.some(name =>
        new RegExp(`\\b${name}\\s*\\.\\s*[A-Za-z_]\\w*\\s*\\(`).test(performHapticScopeNoStr),
      )
    );
    record(
      'main:haptic-engine-integration',
      hapticFieldNames.length > 0 && instantiatesHapticEngine && performHapticCallsEngine,
      `MainActivity.java: must instantiate HapticEngine and integrate it into performHaptic(...) (${[
        hapticFieldNames.length === 0 ? 'HapticEngine field' : null,
        !instantiatesHapticEngine ? 'new HapticEngine(...)' : null,
        !performHapticCallsEngine ? 'performHaptic(...) calling HapticEngine' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const pauseDestroyScope = expandJavaMethodScope(mainCode, ['onPause', 'onDestroy'], 3);
    const hasActionBatteryChanged = /\bACTION_BATTERY_CHANGED\b/.test(mainCode);
    const hasBatteryManager = /\bBatteryManager\b/.test(mainCode);
    const hasBatteryReceiverLifecycle =
      /\bregisterReceiver\s*\(/.test(mainCode) &&
      /\bunregisterReceiver\s*\(/.test(pauseDestroyScope);
    const hasBatteryHook = /__emberAndroidBattery\b/.test(mainCode);
    const tierJsonScope = expandJavaMethodScope(mainCode, ['getDeviceTierInfoJson'], 2);
    const hasBatteryPctInTier = /(?:\\"|")batteryPct(?:\\"|")/.test(tierJsonScope);
    const hasChargingInTier = /(?:\\"|")charging(?:\\"|")/.test(tierJsonScope);
    record(
      'main:battery-monitoring',
      hasActionBatteryChanged &&
        hasBatteryManager &&
        hasBatteryReceiverLifecycle &&
        hasBatteryHook &&
        hasBatteryPctInTier &&
        hasChargingInTier,
      `MainActivity.java: must monitor battery level & charging (ACTION_BATTERY_CHANGED / BatteryManager), push window.__emberAndroidBattery, and include batteryPct/charging in getDeviceTierInfoJson() (${[
        !hasActionBatteryChanged ? 'Intent.ACTION_BATTERY_CHANGED' : null,
        !hasBatteryManager ? 'BatteryManager' : null,
        !hasBatteryReceiverLifecycle ? 'registerReceiver(...) + unregisterReceiver(...) in onPause/onDestroy' : null,
        !hasBatteryHook ? '__emberAndroidBattery' : null,
        !hasBatteryPctInTier ? 'batteryPct in getDeviceTierInfoJson()' : null,
        !hasChargingInTier ? 'charging in getDeviceTierInfoJson()' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const focusMatch = /\bonWindowFocusChanged\s*\(\s*(?:final\s+)?boolean\s+([A-Za-z_]\w*)\s*\)/.exec(mainCode);
    const focusParam = focusMatch ? focusMatch[1] : 'hasFocus';
    const focusBody = extractJavaMethodBody(mainCode, 'onWindowFocusChanged');
    const focusScope = expandJavaMethodScope(mainCode, ['onWindowFocusChanged'], 3);
    const focusHelperBodies = [];
    const assignedFocusFields = [];
    if (focusBody) {
      const focusNoStr = stripJavaStringLiterals(focusBody);
      const callWithParamRe = new RegExp(`(?:^|[^.\\w$])(?:this\\.)?([A-Za-z_]\\w*)\\s*\\([^)]*\\b${focusParam}\\b[^)]*\\)`, 'g');
      let cm;
      while ((cm = callWithParamRe.exec(focusNoStr)) !== null) {
        const callee = cm[1];
        if (!JAVA_CONTROL_KEYWORDS.has(callee) && callee !== 'onWindowFocusChanged') {
          focusHelperBodies.push(...extractAllJavaMethodBodies(mainCode, callee));
        }
      }
      for (const fm of focusNoStr.matchAll(new RegExp(`\\b([A-Za-z_]\\w*)\\s*=\\s*${focusParam}\\s*;`, 'g'))) {
        assignedFocusFields.push(fm[1]);
      }
    }
    const focusHandlesLoss = Boolean(
      focusBody && (
        /\belse\b/.test(focusBody) ||
        new RegExp(`!\\s*${focusParam}\\b|\\b${focusParam}\\s*(?:==\\s*false|\\?)`).test(focusBody) ||
        focusHelperBodies.some(hb => /\belse\b|!\s*[A-Za-z_]\w*|==\s*false|\?/.test(hb)) ||
        assignedFocusFields.some(f => new RegExp(`!\\s*(?:this\\.)?${f}\\b|\\b${f}\\s*(?:==\\s*false|\\?)`).test(focusScope))
      ),
    );
    const focusDispatchesPause =
      /(?:pushLifecycleToWeb|__emberAndroidLifecycle)\b/.test(focusScope) &&
      /["']pause["']/.test(focusScope);
    const hasProximityType = /\bSensor\.TYPE_PROXIMITY\b/.test(mainCode);
    const hasProximityLifecycle =
      /\bregisterListener\s*\(/.test(mainCode) &&
      /\bunregisterListener\s*\(/.test(pauseDestroyScope);
    const proximityScope = expandJavaMethodScope(mainCode, ['onSensorChanged'], 3);
    const proximityChecksDistance = proximityScope.length > 0 && /[<>]=?/.test(proximityScope);
    const proximityDispatchesPause =
      /(?:pushLifecycleToWeb|__emberAndroidLifecycle)\b/.test(proximityScope) &&
      /["']pause["']/.test(proximityScope);
    record(
      'main:pocket-focus-auto-pause',
      focusHandlesLoss &&
        focusDispatchesPause &&
        hasProximityType &&
        hasProximityLifecycle &&
        proximityChecksDistance &&
        proximityDispatchesPause,
      `MainActivity.java: must implement pocket/focus auto-pause via onWindowFocusChanged + Sensor.TYPE_PROXIMITY forwarding pause lifecycle (${[
        !focusHandlesLoss ? 'onWindowFocusChanged focus-lost branch' : null,
        !focusDispatchesPause ? 'onWindowFocusChanged dispatching pause lifecycle' : null,
        !hasProximityType ? 'Sensor.TYPE_PROXIMITY' : null,
        !hasProximityLifecycle ? 'proximity registerListener(...) + unregisterListener(...) in onPause/onDestroy' : null,
        !proximityChecksDistance ? 'proximity onSensorChanged distance threshold check' : null,
        !proximityDispatchesPause ? 'proximity onSensorChanged dispatching pause lifecycle' : null,
      ].filter(Boolean).join(', ')})`,
    );
  }

  // 10. AndroidBridge.java invariants
  const bridgeRaw = files.get('android/app/src/main/java/io/github/denistang/emberquay/AndroidBridge.java');
  if (bridgeRaw) {
    const bridgeCode = stripCLikeComments(bridgeRaw);
    const missingMethods = [];
    for (const methodName of REQUIRED_BRIDGE_METHODS) {
      const re = new RegExp(
        `@JavascriptInterface\\s+(?:@[A-Za-z0-9_.]+(?:\\([^)]*\\))?\\s+)*(?:public\\s+)?(?:synchronized\\s+)?[A-Za-z0-9_<>,.?\\[\\]\\s]+\\b${methodName}\\s*\\(`,
      );
      if (!re.test(bridgeCode)) missingMethods.push(methodName);
    }
    record(
      'bridge:javascript-interface-methods',
      missingMethods.length === 0,
      `AndroidBridge.java: missing @JavascriptInterface method(s): ${missingMethods.join(', ')}`,
    );
  }

  // 11. AndroidShellTest.java invariants
  const testRaw = files.get('android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java');
  if (testRaw) {
    const testCode = stripCLikeComments(testRaw);
    const hasJunitTest = /@Test\b/.test(testCode);
    const coversGyro = /\bGyroBridge\b/.test(testCode);
    const coversAssets = /\bWebAssetHandler\b/.test(testCode);
    record(
      'junit:android-shell-test',
      hasJunitTest && coversGyro && coversAssets,
      `AndroidShellTest.java: must contain JVM @Test cases covering GyroBridge and WebAssetHandler`,
    );

    const junitTests = extractJunitTestMethods(testCode);
    const expandTestScope = selectedTests => {
      const parts = selectedTests.map(t => t.body);
      for (const t of selectedTests) {
        const noStr = stripJavaStringLiterals(t.body);
        for (const m of noStr.matchAll(/(?:^|[^.\w$])(?:this\.)?([A-Za-z_]\w*)\s*\(/g)) {
          const helper = m[1];
          if (!JAVA_CONTROL_KEYWORDS.has(helper) && !/^assert[A-Z]/.test(helper)) {
            parts.push(...extractAllJavaMethodBodies(testCode, helper));
          }
        }
      }
      return parts.join('\n');
    };

    const displayTests = junitTests.filter(
      t => /\bselectBestDisplayMode\s*\(/.test(t.body) && /\bassert[A-Z]\w*\s*\(/.test(t.body),
    );
    const displayScope = expandTestScope(displayTests);
    const covers120 = /\b120(?:\.0)?[fFdD]?\b/.test(displayScope);
    const covers165 = /\b165(?:\.0)?[fFdD]?\b/.test(displayScope);
    const covers60 = /\b60(?:\.0)?[fFdD]?\b/.test(displayScope);
    const covers90 = /\b90(?:\.0)?[fFdD]?\b/.test(displayScope);
    record(
      'junit:display-mode-selection-tests',
      displayTests.length > 0 && covers120 && covers165 && covers60 && covers90,
      `AndroidShellTest.java: must contain JVM @Test cases covering selectBestDisplayMode across 120-165 Hz range and 60/90 Hz fallback (${[
        displayTests.length === 0 ? '@Test calling selectBestDisplayMode with assertions' : null,
        !covers120 ? '120 Hz' : null,
        !covers165 ? '165 Hz' : null,
        !covers60 ? '60 Hz fallback' : null,
        !covers90 ? '90 Hz fallback' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const accumTests = junitTests.filter(
      t =>
        /\bGyroAccumulator\b/.test(t.body) &&
        /\bdrain\s*\(/.test(t.body) &&
        /\bassert[A-Z]\w*\s*\(/.test(t.body),
    );
    const accumScope = expandTestScope(accumTests);
    const drainCallCount = (accumScope.match(/\bdrain\s*\(/g) || []).length;
    const hasRepeatDrain = drainCallCount >= 2 || /\b(?:for|while)\s*\(/.test(accumScope);
    const checksZeroing = /\b0(?:\.0+)?[dDfFL]?\b/.test(accumScope);
    record(
      'junit:gyro-accumulator-tests',
      accumTests.length > 0 && hasRepeatDrain && checksZeroing,
      `AndroidShellTest.java: must contain JVM @Test cases covering GyroAccumulator drain() preserving timestamp anchor and zeroing deltas (${[
        accumTests.length === 0 ? '@Test testing GyroAccumulator.drain() with assertions' : null,
        !hasRepeatDrain ? 'consecutive drain() calls verifying anchor preservation & zeroing' : null,
        !checksZeroing ? 'zero-delta assertion' : null,
      ].filter(Boolean).join(', ')})`,
    );

    const hapticTests = junitTests.filter(
      t =>
        /\bHapticEngine\b/.test(t.body) &&
        /\bbuildWaveformSpec\s*\(/.test(t.body) &&
        /\bassert[A-Z]\w*\s*\(/.test(t.body),
    );
    const hapticScope = expandTestScope(hapticTests);
    const coversHeadshot = /["']headshot["']/i.test(hapticScope);
    const coversSniper = /["']sniper["']/i.test(hapticScope);
    const coversFire = /["']fire["']/i.test(hapticScope);
    const coversPistol = /["']pistol["']/i.test(hapticScope);
    const checksWaveformStructure = /\b(?:timings|amplitudes|length|totalDuration\w*|duration\w*|pulse\w*)\b/i.test(hapticScope);
    const checksDistinction = /(?:\bassertNotEquals\s*\(|!=|[<>]=?)/.test(hapticScope);
    const checksAssertNull = /\bassertNull\s*\(/.test(hapticScope);
    const knownKindSet = new Set(REQUIRED_HAPTIC_KINDS.map(k => k.toLowerCase()));
    const buildSpecFirstArgs = [...hapticScope.matchAll(/\bbuildWaveformSpec\s*\(\s*([^,)]+)\s*,/g)].map(m => m[1].trim());
    const buildSpecSecondArgs = [...hapticScope.matchAll(/\bbuildWaveformSpec\s*\([^,)]+,\s*([^)]+)\)/g)].map(m => m[1].trim());
    const hasUnknownCallArg = buildSpecFirstArgs.some(arg => {
      if (arg === 'null' || arg === '""') return true;
      const strMatch = /^"([^"]*)"$/.exec(arg);
      return Boolean(strMatch && !knownKindSet.has(strMatch[1].toLowerCase()));
    });
    const hasUnknownArrayElem = [...hapticScope.matchAll(/new\s+String\s*\[\s*\]\s*\{([^}]*)\}/g)].some(m => {
      const items = m[1];
      if (/\bnull\b/.test(items) || /""/.test(items)) return true;
      return [...items.matchAll(/"([^"]*)"/g)].some(s => !knownKindSet.has(s[1].toLowerCase()));
    });
    const checksUnknownKind = hasUnknownCallArg || hasUnknownArrayElem;
    const hasZeroCallArg = buildSpecSecondArgs.some(arg =>
      /^(?:0(?:\.0+)?[fFdD]?|-\d+(?:\.\d+)?[fFdD]?|Float\.NaN|Float\.(?:POSITIVE|NEGATIVE)_INFINITY)$/.test(arg),
    );
    const hasZeroArrayElem = [...hapticScope.matchAll(/new\s+float\s*\[\s*\]\s*\{([^}]*)\}/g)].some(m =>
      /(?:^|[,{\s])(?:0(?:\.0+)?[fF]?|-\d+(?:\.\d+)?[fF]?|Float\.NaN)(?=$|[,\s}])/.test(m[1]),
    );
    const checksZeroIntensity = hasZeroCallArg || hasZeroArrayElem;
    record(
      'junit:haptic-engine-tests',
      hapticTests.length > 0 &&
        coversHeadshot &&
        coversSniper &&
        coversFire &&
        coversPistol &&
        checksWaveformStructure &&
        checksDistinction &&
        checksAssertNull &&
        checksZeroIntensity &&
        checksUnknownKind,
      `AndroidShellTest.java: must contain JVM @Test cases covering HapticEngine.buildWaveformSpec(...) (headshot double-tap, sniper heavy waveform, distinct fire vs pistol timing, and zero/unknown fail-closed) (${[
        hapticTests.length === 0 ? '@Test calling HapticEngine.buildWaveformSpec with assertions' : null,
        !coversHeadshot ? '"headshot" double-tap' : null,
        !coversSniper ? '"sniper" heavy waveform' : null,
        !coversFire ? '"fire" rifle timing' : null,
        !coversPistol ? '"pistol" timing' : null,
        !checksWaveformStructure ? 'waveform timings/amplitudes/length assertions' : null,
        !checksDistinction ? 'distinct timing/intensity comparison' : null,
        !checksAssertNull ? 'assertNull fail-closed check' : null,
        !checksZeroIntensity ? 'zero/invalid intensity fail-closed case' : null,
        !checksUnknownKind ? 'unknown/null kind fail-closed case' : null,
      ].filter(Boolean).join(', ')})`,
    );
  }

  return {
    passed: errors.length === 0,
    errors,
    checks,
  };
}

function walkFilesSorted(rootDir, baseRel = '') {
  const out = [];
  const entries = readdirSync(rootDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const rel = baseRel ? posix.join(baseRel, entry.name) : entry.name;
    const abs = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFilesSorted(abs, rel));
    } else if (entry.isFile()) {
      out.push({ rel, abs });
    }
  }
  return out;
}

function sha256File(absPath) {
  return createHash('sha256').update(readFileSync(absPath)).digest('hex');
}

/**
 * Verifies exact file list and SHA-256 hash parity between `dist/` and
 * `android/app/src/main/assets/web/`.
 * Returns `{ passed, errors, fileCount }`.
 */
export function checkSyncedAssets(distDir, androidAssetsDir) {
  const errors = [];
  const resolvedDist = resolve(distDir);
  const resolvedAssets = resolve(androidAssetsDir);

  if (!existsSync(resolvedDist) || !statSync(resolvedDist).isDirectory()) {
    errors.push(`dist directory does not exist: ${resolvedDist}`);
    return { passed: false, errors, fileCount: 0 };
  }
  if (!existsSync(resolvedAssets) || !statSync(resolvedAssets).isDirectory()) {
    errors.push(`Android synced assets directory does not exist: ${resolvedAssets}`);
    return { passed: false, errors, fileCount: 0 };
  }

  const distList = walkFilesSorted(resolvedDist);
  const assetList = walkFilesSorted(resolvedAssets);

  if (distList.length === 0) {
    errors.push(`dist directory is empty: ${resolvedDist}`);
    return { passed: false, errors, fileCount: 0 };
  }

  const distMap = new Map(distList.map(item => [item.rel, item.abs]));
  const assetMap = new Map(assetList.map(item => [item.rel, item.abs]));

  for (const [rel, distAbs] of distMap) {
    const assetAbs = assetMap.get(rel);
    if (!assetAbs) {
      errors.push(`Missing synced asset in Android assets/web: ${rel}`);
      continue;
    }
    const distHash = sha256File(distAbs);
    const assetHash = sha256File(assetAbs);
    if (distHash !== assetHash) {
      errors.push(`SHA-256 hash mismatch for ${rel}: dist=${distHash} android=${assetHash}`);
    }
  }

  for (const rel of assetMap.keys()) {
    if (!distMap.has(rel)) {
      errors.push(`Extra stale asset in Android assets/web (not in dist): ${rel}`);
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    fileCount: distList.length,
  };
}

/**
 * Parse ZIP Central Directory entries from a Buffer in pure Node (supports standard ZIP
 * and ZIP64, compatible with APK Signing Scheme v1/v2/v3).
 */
export function parseZipCentralDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('Not a valid ZIP archive: buffer too small');
  }

  const minEocdOffset = Math.max(0, buffer.length - 22 - 65535);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === ZIP_EOCD_SIG) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Not a valid ZIP archive: End of Central Directory (EOCD) record not found');
  }

  let totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let cdSize = buffer.readUInt32LE(eocdOffset + 12);
  let cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  // Handle ZIP64 EOCD if sentinel values are present.
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locatorOffset = eocdOffset - 20;
    if (locatorOffset < 0 || buffer.readUInt32LE(locatorOffset) !== ZIP64_LOCATOR_SIG) {
      throw new Error('Invalid ZIP64 archive: ZIP64 EOCD locator missing');
    }
    const zip64EocdOffset = Number(buffer.readBigUInt64LE(locatorOffset + 8));
    if (zip64EocdOffset < 0 || zip64EocdOffset + 56 > locatorOffset || buffer.readUInt32LE(zip64EocdOffset) !== ZIP64_EOCD_SIG) {
      throw new Error('Invalid ZIP64 archive: ZIP64 EOCD record malformed');
    }
    totalEntries = Number(buffer.readBigUInt64LE(zip64EocdOffset + 32));
    cdSize = Number(buffer.readBigUInt64LE(zip64EocdOffset + 40));
    cdOffset = Number(buffer.readBigUInt64LE(zip64EocdOffset + 48));
  }

  const cdEnd = cdOffset + cdSize;
  if (cdOffset < 0 || cdSize < 0 || cdEnd > eocdOffset) {
    throw new Error(`Invalid ZIP Central Directory bounds: offset=${cdOffset} size=${cdSize} eocd=${eocdOffset}`);
  }

  const entries = [];
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (pos + 46 > cdEnd) {
      throw new Error(`Truncated ZIP Central Directory entry at index ${idx}`);
    }
    if (buffer.readUInt32LE(pos) !== ZIP_CD_SIG) {
      throw new Error(`Invalid ZIP Central Directory header signature at offset ${pos}`);
    }
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const nextPos = pos + 46 + nameLen + extraLen + commentLen;
    if (nextPos > cdEnd) {
      throw new Error(`ZIP Central Directory entry ${idx} exceeds Central Directory size`);
    }
    const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    entries.push(name);
    pos = nextPos;
  }

  return entries;
}

/**
 * Inspects an Android APK (ZIP archive) in pure Node Buffer and verifies required
 * native & web bundle entries are present.
 * Returns `{ passed, errors, entriesCount }`.
 */
export function checkApkArtifact(apkPath) {
  const errors = [];
  const resolvedApk = resolve(apkPath);

  if (!existsSync(resolvedApk) || !statSync(resolvedApk).isFile()) {
    errors.push(`APK artifact not found: ${resolvedApk}`);
    return { passed: false, errors, entriesCount: 0 };
  }

  let entries;
  try {
    entries = parseZipCentralDirectory(readFileSync(resolvedApk));
  } catch (err) {
    errors.push(`Failed to parse APK ZIP Central Directory (${resolvedApk}): ${err.message}`);
    return { passed: false, errors, entriesCount: 0 };
  }

  const entrySet = new Set(entries);

  for (const required of ['AndroidManifest.xml', 'classes.dex', 'assets/web/index.html']) {
    if (!entrySet.has(required)) {
      errors.push(`APK missing required entry: ${required}`);
    }
  }

  const hasJsBundle = entries.some(name => /^assets\/web\/assets\/.+\.m?js$/.test(name));
  if (!hasJsBundle) {
    errors.push('APK missing required Vite JS bundle matching assets/web/assets/*.js');
  }

  const hasArtAsset = entries.some(name => /^assets\/web\/art\/.+[^/]$/.test(name));
  if (!hasArtAsset) {
    errors.push('APK missing required art assets under assets/web/art/...');
  }

  const hasAudioAsset = entries.some(name => /^assets\/web\/audio\/.+[^/]$/.test(name));
  if (!hasAudioAsset) {
    errors.push('APK missing required audio assets under assets/web/audio/...');
  }

  const unsafeEntries = entries.filter(name => name.startsWith('/') || name.split('/').includes('..') || name.includes('\\'));
  if (unsafeEntries.length > 0) {
    errors.push(`APK contains unsafe ZIP entry path(s): ${unsafeEntries.slice(0, 5).join(', ')}`);
  }

  return {
    passed: errors.length === 0,
    errors,
    entriesCount: entries.length,
  };
}

function parseCliArgs(argv) {
  const opts = {
    synced: false,
    apk: null,
    repo: resolve(fileURLToPath(import.meta.url), '../..'),
    dist: null,
    assets: null,
    error: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i] ?? '');
    if (token === '--synced') {
      opts.synced = true;
    } else if (token.startsWith('--apk=')) {
      const val = token.slice('--apk='.length);
      if (!val) opts.error = '--apk requires a file path';
      else opts.apk = val;
    } else if (token === '--apk') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--apk requires a file path';
      else {
        opts.apk = next;
        i += 1;
      }
    } else if (token.startsWith('--repo=')) {
      opts.repo = resolve(token.slice('--repo='.length));
    } else if (token === '--repo') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--repo requires a directory path';
      else {
        opts.repo = resolve(next);
        i += 1;
      }
    } else if (token.startsWith('--dist=')) {
      opts.dist = resolve(token.slice('--dist='.length));
    } else if (token === '--dist') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--dist requires a directory path';
      else {
        opts.dist = resolve(next);
        i += 1;
      }
    } else if (token.startsWith('--assets=')) {
      opts.assets = resolve(token.slice('--assets='.length));
    } else if (token === '--assets') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--assets requires a directory path';
      else {
        opts.assets = resolve(next);
        i += 1;
      }
    } else {
      opts.error = `Unknown argument: ${token}`;
    }
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.error) {
    console.error(`[FAIL] gate-android: ${opts.error}`);
    process.exit(1);
  }

  let ok = true;

  const projectResult = checkAndroidProject(opts.repo);
  if (projectResult.passed) {
    console.log(`[PASS] Android project contract (${projectResult.checks.length} checks)`);
  } else {
    ok = false;
    console.error(`[FAIL] Android project contract (${projectResult.errors.length} error(s)):`);
    for (const err of projectResult.errors) console.error(`  - ${err}`);
  }

  if (opts.synced) {
    const distDir = opts.dist ?? join(opts.repo, 'dist');
    const assetsDir = opts.assets ?? join(opts.repo, 'android/app/src/main/assets/web');
    const syncResult = checkSyncedAssets(distDir, assetsDir);
    if (syncResult.passed) {
      console.log(`[PASS] Android synced web assets (${syncResult.fileCount} files SHA-256 verified)`);
    } else {
      ok = false;
      console.error(`[FAIL] Android synced web assets (${syncResult.errors.length} error(s)):`);
      for (const err of syncResult.errors) console.error(`  - ${err}`);
    }
  }

  if (opts.apk) {
    const apkResult = checkApkArtifact(opts.apk);
    if (apkResult.passed) {
      console.log(`[PASS] Android APK artifact (${apkResult.entriesCount} ZIP entries verified)`);
    } else {
      ok = false;
      console.error(`[FAIL] Android APK artifact (${apkResult.errors.length} error(s)):`);
      for (const err of apkResult.errors) console.error(`  - ${err}`);
    }
  }

  if (!ok) process.exit(1);
}
