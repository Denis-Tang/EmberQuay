// Deterministic source/wiring contract gate for multi-device adaptive viewport support.
// Verifies HTML safe-area metadata, CSS safe-area & zero-squash rules, src/adaptive-viewport.js
// canonical exports, and integration across camera FOV, viewmodels, planar reflections, and main.js.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './repo-guards.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const REQUIRED_VIEWPORT_EXPORTS = Object.freeze([
  'REFERENCE_ASPECT',
  'MIN_HIP_FOV',
  'MAX_HIP_FOV',
  'DEVICE_PROFILES',
  'horizontalFovFromVertical',
  'computeAdaptiveFov',
  'computeViewmodelFraming',
  'computeReflectionTargetSize',
  'classifyViewportLayout',
  'computeViewportMetrics',
]);

function readUtf8IfExists(absPath) {
  return existsSync(absPath) ? readFileSync(absPath, 'utf8') : null;
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Extract leaf CSS rules (selector + declaration body), descending through @media/@supports/@layer.
 */
function extractCssRules(css) {
  const cleaned = stripCssComments(css);
  const rules = [];
  let i = 0;
  const n = cleaned.length;

  function skipWs() {
    while (i < n && /\s/.test(cleaned[i])) i += 1;
  }

  function readBlock() {
    while (i < n) {
      skipWs();
      if (i >= n || cleaned[i] === '}') {
        if (cleaned[i] === '}') i += 1;
        return;
      }
      const start = i;
      let quote = null;
      while (i < n) {
        const ch = cleaned[i];
        if (quote) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          i += 1;
          continue;
        }
        if (ch === '{' || ch === ';' || ch === '}') break;
        i += 1;
      }
      if (i >= n) break;
      const header = cleaned.slice(start, i).trim();
      const term = cleaned[i];
      if (term === ';') {
        i += 1;
        continue;
      }
      if (term === '}') {
        i += 1;
        return;
      }
      // term === '{'
      i += 1;
      if (/^@(?:media|supports|layer|container|scope|document)\b/i.test(header)) {
        readBlock();
        continue;
      }
      const bodyStart = i;
      let depth = 1;
      quote = null;
      while (i < n && depth > 0) {
        const ch = cleaned[i];
        if (quote) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          i += 1;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        if (depth > 0) i += 1;
      }
      const body = cleaned.slice(bodyStart, i);
      if (cleaned[i] === '}') i += 1;
      if (header && !header.startsWith('@')) {
        rules.push({ selector: header, body });
      }
    }
  }

  readBlock();
  return rules;
}

/**
 * Collect exported symbol names from an ES module without executing it.
 * Supports export function/class/const/let/var (including comma lists) and export { ... }.
 */
export function collectExportedNames(source) {
  const code = stripJsComments(source, { blankStrings: true });
  const names = new Set();

  for (const m of code.matchAll(/\bexport\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }

  // Handle `export const/let/var a = ..., b = ...;` respecting balanced (), [], {}.
  for (const m of code.matchAll(/\bexport\s+(?:const|let|var)\s+/g)) {
    let i = m.index + m[0].length;
    let depth = 0;
    let expectIdent = true;
    while (i < code.length) {
      const ch = code[i];
      if (depth === 0 && (ch === ';' || ch === '\n')) {
        // Keep scanning across newlines if previous non-space was a comma or operator; stop on ';'.
        if (ch === ';') break;
      }
      if (ch === '(' || ch === '[' || ch === '{') {
        if (depth === 0 && expectIdent && ch === '{') {
          // Destructuring export: export const { A, B } = ...
          let end = i + 1;
          let d = 1;
          while (end < code.length && d > 0) {
            if (code[end] === '{') d += 1;
            else if (code[end] === '}') d -= 1;
            end += 1;
          }
          const inner = code.slice(i + 1, end - 1);
          for (const part of inner.split(',')) {
            const trimmed = part.trim();
            const colon = trimmed.split(':');
            const target = (colon.length > 1 ? colon[1] : colon[0]).split('=')[0].trim();
            if (/^[A-Za-z_$][\w$]*$/.test(target)) names.add(target);
          }
          i = end;
          expectIdent = false;
          continue;
        }
        depth += 1;
        i += 1;
        continue;
      }
      if (ch === ')' || ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1);
        i += 1;
        continue;
      }
      if (depth === 0 && ch === ',') {
        expectIdent = true;
        i += 1;
        continue;
      }
      if (depth === 0 && expectIdent) {
        if (/\s/.test(ch)) {
          i += 1;
          continue;
        }
        const ident = code.slice(i).match(/^([A-Za-z_$][\w$]*)/);
        if (ident) {
          names.add(ident[1]);
          i += ident[1].length;
          expectIdent = false;
          continue;
        }
        break;
      }
      if (depth === 0 && ch === '\n') {
        const rest = code.slice(i + 1).trimStart();
        if (/^(?:export|import|function|class|const|let|var|if|for|while|return)\b/.test(rest)) {
          break;
        }
      }
      i += 1;
    }
  }

  for (const m of code.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const asMatch = cleaned.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      if (asMatch) names.add(asMatch[2]);
      else if (/^[A-Za-z_$][\w$]*$/.test(cleaned)) names.add(cleaned);
    }
  }

  return names;
}

/**
 * Extract the brace-balanced body starting at the first '{' at or after `fromIndex`.
 */
function extractBracedBody(code, fromIndex) {
  const open = code.indexOf('{', fromIndex);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return null;
}

function importsSymbolFrom(code, symbol, moduleSuffix) {
  const escapedMod = moduleSuffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedSym = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `\\bimport\\s*\\{[^}]*\\b${escapedSym}\\b[^}]*\\}\\s*from\\s*['"][^'"]*${escapedMod}['"]`,
  );
  return re.test(code);
}

function hasViewportFitCover(html) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\bname\s*=\s*(?:"viewport"|'viewport')/i.test(tag)) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const content = contentMatch ? (contentMatch[1] ?? contentMatch[2] ?? '') : '';
    if (/(?:^|[,\s])viewport-fit\s*=\s*cover(?:$|[,\s])/i.test(content)) {
      return true;
    }
  }
  return false;
}

/**
 * Check all adaptive-viewport source & wiring contracts across the repository.
 * Pure, synchronous Node check — zero browser launches.
 */
export function checkViewportContract(repoRoot = REPO_ROOT) {
  const errors = [];
  const checks = [];

  const record = (id, localErrors, okDetail) => {
    const passed = localErrors.length === 0;
    checks.push({ id, passed, detail: passed ? okDetail : localErrors.join('; ') });
    errors.push(...localErrors);
  };

  // 1. HTML viewport-fit=cover in index.html and armory.html
  {
    const localErrors = [];
    for (const rel of ['index.html', 'armory.html']) {
      const html = readUtf8IfExists(resolve(repoRoot, rel));
      if (html === null) {
        localErrors.push(`${rel}: file not found`);
      } else if (!hasViewportFitCover(html)) {
        localErrors.push(`${rel}: <meta name="viewport"> must declare viewport-fit=cover`);
      }
    }
    record('html-viewport-fit', localErrors, 'index.html & armory.html declare viewport-fit=cover');
  }

  // 2. CSS safe-area variables, 100dvh/100dvw, touch-action:none on .game-canvas, zero SVG squash
  {
    const localErrors = [];
    const css = readUtf8IfExists(resolve(repoRoot, 'src/style.css'));
    if (css === null) {
      localErrors.push('src/style.css: file not found');
    } else {
      const stripped = stripCssComments(css);
      const rules = extractCssRules(css);

      for (const side of ['top', 'right', 'bottom', 'left']) {
        const declRe = new RegExp(`--eq-safe-${side}\\s*:\\s*([^;}]+)`, 'g');
        const matches = [...stripped.matchAll(declRe)];
        if (matches.length === 0) {
          localErrors.push(`src/style.css: missing --eq-safe-${side} custom property`);
          continue;
        }
        const envRe = new RegExp(`env\\(\\s*safe-area-inset-${side}\\b`);
        const nativeRe = new RegExp(`--eq-native-safe-${side}\\b`);
        const backed = matches.some(m => envRe.test(m[1]) && nativeRe.test(m[1]));
        if (!backed) {
          localErrors.push(
            `src/style.css: --eq-safe-${side} must combine env(safe-area-inset-${side}) and --eq-native-safe-${side}`,
          );
        }
      }

      if (!/\b100dvh\b/.test(stripped)) {
        localErrors.push('src/style.css: must use 100dvh for dynamic mobile viewport height');
      }
      if (!/\b100dvw\b/.test(stripped)) {
        localErrors.push('src/style.css: must use 100dvw for dynamic mobile viewport width');
      }

      const canvasHasTouchNone = rules.some(rule => {
        const selectors = rule.selector.split(',').map(s => s.trim());
        const targetsCanvas = selectors.some(sel => /(?:^|[\s>+~])(?:canvas)?\.game-canvas(?=$|[:[\s])/.test(sel));
        return targetsCanvas && /\btouch-action\s*:\s*none\b/i.test(rule.body);
      });
      if (!canvasHasTouchNone) {
        localErrors.push('src/style.css: .game-canvas must declare touch-action: none');
      }

      if (/scaleY\s*\(\s*0?\.834\s*\)/i.test(stripped) || /scaleY\s*\(\s*0?\.69\s*\)/i.test(stripped)) {
        localErrors.push('src/style.css: contains legacy non-uniform SVG squash bug (scaleY(.834) / scaleY(.69))');
      }
      for (const rule of rules) {
        if (/\.eq-mcard-art\b[\s\S]*\bsvg\b/.test(rule.selector)) {
          if (/\bscale[XY]\s*\(/i.test(rule.body)) {
            localErrors.push(`src/style.css: non-uniform scaleX/scaleY transform on "${rule.selector}"`);
          }
        }
      }
    }
    record('css-adaptive-rules', localErrors, 'src/style.css safe-area, dvh/dvw, touch-action & zero-squash rules pass');
  }

  // 3. src/adaptive-viewport.js canonical exports
  {
    const localErrors = [];
    const src = readUtf8IfExists(resolve(repoRoot, 'src/adaptive-viewport.js'));
    if (src === null) {
      localErrors.push('src/adaptive-viewport.js: file not found');
    } else {
      const exported = collectExportedNames(src);
      const missing = REQUIRED_VIEWPORT_EXPORTS.filter(name => !exported.has(name));
      if (missing.length > 0) {
        localErrors.push(`src/adaptive-viewport.js: missing required export(s): ${missing.join(', ')}`);
      }
    }
    record('adaptive-viewport-exports', localErrors, `src/adaptive-viewport.js exports all ${REQUIRED_VIEWPORT_EXPORTS.length} symbols`);
  }

  // 4. src/sniper-scope.js integrates computeAdaptiveFov into gameplayFov(weapon, aiming, aspect)
  {
    const localErrors = [];
    const src = readUtf8IfExists(resolve(repoRoot, 'src/sniper-scope.js'));
    if (src === null) {
      localErrors.push('src/sniper-scope.js: file not found');
    } else {
      const stripped = stripJsComments(src);
      if (!importsSymbolFrom(stripped, 'computeAdaptiveFov', 'adaptive-viewport.js')) {
        localErrors.push('src/sniper-scope.js: must import computeAdaptiveFov from ./adaptive-viewport.js');
      }
      const fnMatch = stripped.match(/\bexport\s+function\s+gameplayFov\s*\(([^)]*)\)/);
      if (!fnMatch) {
        localErrors.push('src/sniper-scope.js: missing exported gameplayFov function');
      } else {
        const params = fnMatch[1].split(',').map(p => p.trim()).filter(Boolean);
        if (params.length < 3) {
          localErrors.push('src/sniper-scope.js: gameplayFov(weapon, aiming, aspect) must accept aspect parameter');
        }
        const body = extractBracedBody(stripped, fnMatch.index);
        if (!body || !/\bcomputeAdaptiveFov\s*\(/.test(body)) {
          localErrors.push('src/sniper-scope.js: gameplayFov must delegate to computeAdaptiveFov(...)');
        }
        if (!body || !/65/.test(body) || !/47/.test(body) || !/17/.test(body)) {
          localErrors.push('src/sniper-scope.js: gameplayFov must preserve base 65/48/18 FOV constants');
        }
      }
    }
    record('sniper-scope-adaptive-fov', localErrors, 'src/sniper-scope.js integrates computeAdaptiveFov into gameplayFov');
  }

  // 5. src/main.js viewport observers, layout classification, gameplayFov(camera.aspect), session?.single resize fix
  {
    const localErrors = [];
    const src = readUtf8IfExists(resolve(repoRoot, 'src/main.js'));
    if (src === null) {
      localErrors.push('src/main.js: file not found');
    } else {
      const stripped = stripJsComments(src);
      const codeOnly = stripJsComments(src, { blankStrings: true });

      if (!/\bfrom\s+['"][^'"]*adaptive-viewport\.js['"]/.test(stripped)) {
        localErrors.push('src/main.js: must import adaptive viewport helpers from ./adaptive-viewport.js');
      }
      if (!/\bnew\s+ResizeObserver\s*\(/.test(codeOnly)) {
        localErrors.push('src/main.js: must wire ResizeObserver on viewport container');
      }
      if (!/\bvisualViewport\b/.test(codeOnly)) {
        localErrors.push('src/main.js: must listen to window.visualViewport resize events');
      }
      if (!/['"]orientationchange['"]/.test(stripped)) {
        localErrors.push('src/main.js: must listen to orientationchange events');
      }
      const callsClassify = /\b(?:classifyViewportLayout|computeViewportMetrics)\s*\(/.test(codeOnly);
      const setsViewportAttr =
        /\bdataset\.(?:layout|layoutClass|viewport|viewportClass|portrait|compactHud|ultrawide)\s*=/.test(codeOnly) ||
        /\bsetAttribute\s*\(\s*['"]data-(?:layout|viewport|portrait|compact|ultrawide)/.test(stripped);
      if (!callsClassify || !setsViewportAttr) {
        localErrors.push('src/main.js: must call classifyViewportLayout/computeViewportMetrics and apply viewport data attributes');
      }
      if (!/\bgameplayFov\s*\([^)]*camera\.aspect/.test(codeOnly)) {
        localErrors.push('src/main.js: must pass camera.aspect to gameplayFov(...)');
      }

      // Verify session?.single initial resize bug is fixed (resize or changeQuality called on mount/single boot).
      let singleResizeFixed = false;
      const singleBranch = stripped.match(/else\s+if\s*\(\s*session\?\.single\s*\)/);
      if (singleBranch) {
        const body = extractBracedBody(stripped, singleBranch.index);
        if (body && /\b(?:resize|changeQuality)\s*\(/.test(body)) {
          singleResizeFixed = true;
        }
      }
      if (!singleResizeFixed) {
        const mountFn = stripped.match(/\basync\s+function\s+mountMatch\s*\(/);
        if (mountFn) {
          const body = extractBracedBody(stripped, mountFn.index);
          if (body && /\b(?:resize|changeQuality)\s*\(/.test(body)) {
            singleResizeFixed = true;
          }
        }
      }
      if (!singleResizeFixed) {
        const prepFn = stripped.match(/\basync\s+function\s+prepareMatch\s*\(/);
        if (prepFn) {
          const body = extractBracedBody(stripped, prepFn.index);
          if (body && /\b(?:resize|changeQuality)\s*\(/.test(body)) {
            singleResizeFixed = true;
          }
        }
      }
      if (!singleResizeFixed) {
        localErrors.push('src/main.js: must fix session?.single initial resize (call resize() or changeQuality() on mount/single boot)');
      }
    }
    record('main-viewport-wiring', localErrors, 'src/main.js wires observers, layout attributes, adaptive FOV & session?.single resize');
  }

  // 6. Viewmodels use computeViewmodelFraming & cyber-reflections uses computeReflectionTargetSize
  {
    const localErrors = [];
    const vmFiles = [
      'src/viewmodel.js',
      'src/knife-viewmodel.js',
      'src/pistol-showcase.js',
    ];
    for (const rel of vmFiles) {
      const src = readUtf8IfExists(resolve(repoRoot, rel));
      if (src === null) {
        localErrors.push(`${rel}: file not found`);
        continue;
      }
      const stripped = stripJsComments(src);
      const codeOnly = stripJsComments(src, { blankStrings: true });
      if (!importsSymbolFrom(stripped, 'computeViewmodelFraming', 'adaptive-viewport.js')) {
        localErrors.push(`${rel}: must import computeViewmodelFraming from ./adaptive-viewport.js`);
      }
      if (!/\bcomputeViewmodelFraming\s*\(/.test(codeOnly)) {
        localErrors.push(`${rel}: must call computeViewmodelFraming(...)`);
      }
    }

    const reflRel = 'src/cyber-reflections.js';
    const reflSrc = readUtf8IfExists(resolve(repoRoot, reflRel));
    if (reflSrc === null) {
      localErrors.push(`${reflRel}: file not found`);
    } else {
      const stripped = stripJsComments(reflSrc);
      const codeOnly = stripJsComments(reflSrc, { blankStrings: true });
      if (!importsSymbolFrom(stripped, 'computeReflectionTargetSize', 'adaptive-viewport.js')) {
        localErrors.push(`${reflRel}: must import computeReflectionTargetSize from ./adaptive-viewport.js`);
      }
      if (!/\bcomputeReflectionTargetSize\s*\(/.test(codeOnly)) {
        localErrors.push(`${reflRel}: must call computeReflectionTargetSize(...)`);
      }
    }
    record('viewmodel-reflection-wiring', localErrors, 'viewmodels & cyber-reflections use adaptive framing/target helpers');
  }

  return { passed: errors.length === 0, errors, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootArgIdx = process.argv.indexOf('--root');
  const root = rootArgIdx >= 0 && process.argv[rootArgIdx + 1]
    ? resolve(process.argv[rootArgIdx + 1])
    : REPO_ROOT;
  const result = checkViewportContract(root);
  for (const check of result.checks) {
    console.log(`${check.passed ? 'PASS' : 'FAIL'} [${check.id}] ${check.detail}`);
  }
  if (!result.passed) {
    console.error(`\nAdaptive viewport contract gate FAILED (${result.errors.length} error(s)).`);
    process.exit(1);
  }
  console.log(`\nAdaptive viewport contract gate PASS (${result.checks.length}/${result.checks.length} checks).`);
}
