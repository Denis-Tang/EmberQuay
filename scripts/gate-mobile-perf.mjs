// Pure Node FS/source contract gate for EmberQuay mobile high-refresh (120-165 Hz),
// 3K-to-Lite quality presets, Dynamic Resolution Scaling (DRS), 200+ Hz native gyro pull,
// and pro-touch UX wiring. Zero browser launches; importable by tests and executable as a CLI gate.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './repo-guards.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const REQUIRED_RENDER_BUDGET_EXPORTS = Object.freeze([
  'QUALITY_PRESETS',
  'QUALITY_IDS',
  'HRR_MIN_HZ',
  'HRR_MAX_HZ',
  'FRAME_RATE_OPTIONS',
  'DRS_SCALE_LADDER',
  'applyAnisotropy',
  'createSceneWarmup',
  'drawingScale',
  'IDLE_FPS',
  'renderDue',
  'pickAutoQuality',
  'estimateRefreshMs',
  'targetFpsForSetting',
  'resolveRefreshRateTarget',
  'effectiveShadowTick',
  'pickHardwareAutoQuality',
  'createDrsController',
]);

export const REQUIRED_QUALITY_PRESET_IDS = Object.freeze([
  'ultra3k',
  'ultra',
  'high',
  'balanced',
  'fast',
  'lite',
]);

export const REQUIRED_FRAME_RATE_OPTIONS = Object.freeze([
  'full',
  '165',
  '144',
  '120',
  '90',
  '60',
  'half',
]);

export const REQUIRED_DRS_LADDER = Object.freeze([
  1.0,
  0.9,
  0.8,
  0.72,
  0.65,
  0.55,
]);

export const REQUIRED_PERF_SETTINGS = Object.freeze([
  'dynamicResolution',
  'fireDragAim',
  'floatingStick',
  'haptics',
]);

const GAMEPLAY_HAPTIC_KINDS = Object.freeze([
  'fire',
  'sniper',
  'hit',
  'headshot',
  'kill',
  'reload',
  'reloadDone',
  'swap',
  'hurt',
  'tick',
]);

const HAS_HAN = /\p{Script=Han}/u;
const HAS_CJK = /[\u4e00-\u9fff]/;

function readStripped(repoRoot, relPath) {
  const absPath = resolve(repoRoot, relPath);
  if (!existsSync(absPath)) {
    return { exists: false, absPath, raw: '', code: '', codeOnly: '' };
  }
  const raw = readFileSync(absPath, 'utf8');
  return {
    exists: true,
    absPath,
    raw,
    code: stripJsComments(raw),
    codeOnly: stripJsComments(raw, { blankStrings: true }),
  };
}

/**
 * Collect exported symbol names from an ES module without executing it.
 * Comment/string-stripped so comment-only spoofs cannot pass.
 */
export function collectExportedNames(source) {
  const code = stripJsComments(source, { blankStrings: true });
  const names = new Set();

  for (const m of code.matchAll(/\bexport\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }

  for (const m of code.matchAll(/\bexport\s+(?:const|let|var)\s+/g)) {
    let i = m.index + m[0].length;
    let depth = 0;
    let expectIdent = true;
    while (i < code.length) {
      const ch = code[i];
      if (depth === 0 && ch === ';') break;
      if (ch === '(' || ch === '[' || ch === '{') {
        if (depth === 0 && expectIdent && ch === '{') {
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
 * Extract the brace-balanced block starting at the `{` (or `[`) at `openIdx` (comments already stripped).
 */
function extractBalancedBlock(code, openIdx, openChar = '{', closeChar = '}') {
  if (openIdx < 0 || code[openIdx] !== openChar) return null;
  let depth = 0;
  let i = openIdx;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < n) {
        const c = code[i];
        i += 1;
        if (c === '\\' && i < n) {
          i += 1;
          continue;
        }
        if (c === quote) break;
      }
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return code.slice(openIdx, i + 1);
    }
    i += 1;
  }
  return null;
}

function extractBraceBlock(code, openIdx) {
  return extractBalancedBlock(code, openIdx, '{', '}');
}

function extractNamedFunctionBodies(code, names) {
  const bodies = [];
  for (const name of names) {
    const fnRe = new RegExp(`\\bfunction\\s+${name}\\s*\\([^)]*\\)\\s*\\{`, 'g');
    for (const match of code.matchAll(fnRe)) {
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(code, openIdx);
      if (body) bodies.push({ name, header: match[0], body });
    }
    const arrowRe = new RegExp(
      `\\b(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s+)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>\\s*\\{`,
      'g',
    );
    for (const match of code.matchAll(arrowRe)) {
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(code, openIdx);
      if (body) bodies.push({ name, header: match[0], body });
    }
    const methodRe = new RegExp(`(?:^|[,{\\s;])${name}\\s*\\([^)]*\\)\\s*\\{`, 'gm');
    for (const match of code.matchAll(methodRe)) {
      const prefix = code.slice(Math.max(0, match.index - 16), match.index);
      if (/\bfunction\s*$/.test(prefix)) continue;
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(code, openIdx);
      if (body) bodies.push({ name, header: match[0], body });
    }
  }
  return bodies;
}

function importsSymbolFrom(code, symbol, moduleSuffix) {
  const escapedMod = moduleSuffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedSym = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const namedRe = new RegExp(
    `\\bimport\\s*\\{[^}]*\\b${escapedSym}\\b[^}]*\\}\\s*from\\s*['"][^'"]*${escapedMod}['"]`,
  );
  if (namedRe.test(code)) return true;
  const nsRe = new RegExp(
    `\\bimport\\s*\\*\\s+as\\s+([A-Za-z_$][\\w$]*)\\s+from\\s*['"][^'"]*${escapedMod}['"]`,
  );
  const nsMatch = code.match(nsRe);
  if (nsMatch) {
    return new RegExp(`\\b${nsMatch[1]}\\s*\\.\\s*${escapedSym}\\b`).test(code);
  }
  return false;
}

function extractLocaleEntries(i18nCode, locale) {
  const messagesMatch = i18nCode.match(/\bconst\s+MESSAGES\s*=\s*\{/);
  const searchBase = messagesMatch ? messagesMatch.index + messagesMatch[0].length - 1 : 0;
  const scope = messagesMatch ? (extractBraceBlock(i18nCode, searchBase) ?? i18nCode) : i18nCode;
  const localeRegex = new RegExp(`(?:^|[,{\\s])${locale}\\s*:\\s*\\{`);
  const localeMatch = scope.match(localeRegex);
  if (!localeMatch) return null;
  const openIdx = localeMatch.index + localeMatch[0].lastIndexOf('{');
  const block = extractBraceBlock(scope, openIdx);
  if (!block) return null;
  const entries = new Map();
  const entryRe = /(['"])([^'"\n]+)\1\s*:\s*(['"`])((?:\\.|(?!\3)[\s\S])*)\3/g;
  for (const match of block.matchAll(entryRe)) {
    entries.set(match[2], match[4]);
  }
  return entries;
}

function hasEarlyReturnEqualityGuard(prefix) {
  for (const m of prefix.matchAll(/\bif\s*\(/g)) {
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < prefix.length && depth > 0) {
      if (prefix[i] === '(') depth += 1;
      else if (prefix[i] === ')') depth -= 1;
      i += 1;
    }
    if (depth !== 0) continue;
    const cond = prefix.slice(m.index + m[0].length, i - 1);
    const after = prefix.slice(i).trimStart();
    const returnsEarly = /^return\b/.test(after)
      || (after.startsWith('{') && /\breturn\b/.test(extractBraceBlock(after, 0) ?? ''));
    if (returnsEarly && /(?:===|==)/.test(cond)) return true;
  }
  return false;
}

function parseNumericArrayLiteral(arrayBlock) {
  if (!arrayBlock) return [];
  const inner = arrayBlock.slice(1, -1);
  return inner
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isFinite(n));
}

function hasMethodDefinitionAndExposure(code, name) {
  const defined = new RegExp(
    `(?:\\bfunction\\s+${name}\\s*\\(|\\b(?:const|let|var)\\s+${name}\\s*=|(?:^|[,{\\s])${name}\\s*\\([^)]*\\)\\s*\\{)`,
    'm',
  ).test(code);
  if (!defined) return false;
  // Returned/exposed either as shorthand property `{ ..., name, ... }`, `name: fn`, or inline method `name(...) {` inside return block.
  const returnMatches = [...code.matchAll(/\breturn\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\{/g)];
  for (const match of returnMatches) {
    const openIdx = match.index + match[0].lastIndexOf('{');
    const block = extractBraceBlock(code, openIdx);
    if (block && new RegExp(`\\b${name}\\b`).test(block)) return true;
  }
  return false;
}

/**
 * Pure Node FS/source contract checker for EmberQuay mobile 120-165 Hz HRR, 3K-to-Lite presets,
 * DRS, 200+ Hz native gyro pull, pro-touch UX, and bilingual telemetry/settings wiring.
 * Returns { passed, errors, checks }.
 */
export function checkMobilePerfContract(repoRoot = REPO_ROOT) {
  const errors = [];
  const checks = [];
  const record = (id, ok, detail) => {
    checks.push({ id, ok, detail });
    if (!ok) errors.push(`[${id}] ${detail}`);
  };

  // 1. src/render-budget.js canonical exports, presets (ultra3k..lite), HRR bounds, DRS ladder, targetFps renderDue
  const budgetFile = readStripped(repoRoot, 'src/render-budget.js');
  if (!budgetFile.exists) {
    record('render-budget:exists', false, 'Missing required module src/render-budget.js');
  } else {
    record('render-budget:exists', true, 'src/render-budget.js exists');

    const exported = collectExportedNames(budgetFile.raw);
    const missingExports = REQUIRED_RENDER_BUDGET_EXPORTS.filter((sym) => !exported.has(sym));
    const hasScannedHelper = exported.has('SCANNED_MATERIAL_PRESETS') || exported.has('usesScannedMaterials');
    if (!hasScannedHelper) {
      missingExports.push('SCANNED_MATERIAL_PRESETS|usesScannedMaterials');
    }
    record(
      'render-budget:exports',
      missingExports.length === 0,
      missingExports.length === 0
        ? `src/render-budget.js exports all ${REQUIRED_RENDER_BUDGET_EXPORTS.length + 1} canonical perf/budget symbols`
        : `src/render-budget.js missing export(s): ${missingExports.join(', ')}`,
    );

    const budgetIssues = [];
    const presetsMatch = budgetFile.code.match(/\bQUALITY_PRESETS\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\{/);
    const presetsBlock = presetsMatch
      ? extractBraceBlock(budgetFile.code, presetsMatch.index + presetsMatch[0].lastIndexOf('{'))
      : null;
    if (!presetsBlock) {
      budgetIssues.push('parseable QUALITY_PRESETS object');
    } else {
      for (const presetId of REQUIRED_QUALITY_PRESET_IDS) {
        if (!new RegExp(`(?:^|[,{\\s])${presetId}\\s*:`).test(presetsBlock)) {
          budgetIssues.push(`QUALITY_PRESETS.${presetId}`);
        }
      }
    }

    if (!/\bHRR_MIN_HZ\s*=\s*120\b/.test(budgetFile.codeOnly)) {
      budgetIssues.push('HRR_MIN_HZ = 120');
    }
    if (!/\bHRR_MAX_HZ\s*=\s*165\b/.test(budgetFile.codeOnly)) {
      budgetIssues.push('HRR_MAX_HZ = 165');
    }

    const fpsOptMatch = budgetFile.code.match(/\bFRAME_RATE_OPTIONS\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\[/);
    const fpsOptBlock = fpsOptMatch
      ? extractBalancedBlock(budgetFile.code, fpsOptMatch.index + fpsOptMatch[0].lastIndexOf('['), '[', ']')
      : null;
    if (!fpsOptBlock) {
      budgetIssues.push('FRAME_RATE_OPTIONS array');
    } else {
      const missingOpt = REQUIRED_FRAME_RATE_OPTIONS.filter(
        (opt) => !new RegExp(`['"]${opt}['"]`).test(fpsOptBlock),
      );
      if (missingOpt.length > 0) {
        budgetIssues.push(`FRAME_RATE_OPTIONS missing: ${missingOpt.join(', ')}`);
      }
    }

    const drsMatch = budgetFile.code.match(/\bDRS_SCALE_LADDER\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\[/);
    const drsBlock = drsMatch
      ? extractBalancedBlock(budgetFile.code, drsMatch.index + drsMatch[0].lastIndexOf('['), '[', ']')
      : null;
    const drsNums = parseNumericArrayLiteral(drsBlock);
    const ladderOk = drsNums.length === REQUIRED_DRS_LADDER.length
      && REQUIRED_DRS_LADDER.every((val, idx) => Math.abs(drsNums[idx] - val) < 1e-6);
    if (!ladderOk) {
      budgetIssues.push(`DRS_SCALE_LADDER [${REQUIRED_DRS_LADDER.join(', ')}]`);
    }

    const renderDueBodies = extractNamedFunctionBodies(budgetFile.codeOnly, ['renderDue']);
    const renderDueHandlesTargetFps = renderDueBodies.some(
      ({ header, body }) => /\btargetFps\b/.test(header) || /\btargetFps\b/.test(body),
    );
    if (!renderDueHandlesTargetFps) {
      budgetIssues.push('renderDue targetFps pacing support');
    }

    record(
      'render-budget:presets-hrr-drs',
      budgetIssues.length === 0,
      budgetIssues.length === 0
        ? 'src/render-budget.js defines ultra3k..lite presets, 120-165 Hz constants, 7 frame-rate options, 6-rung DRS ladder, and targetFps renderDue'
        : `src/render-budget.js missing: ${budgetIssues.join('; ')}`,
    );
  }

  // 2. src/controls.js supports 165/144/120/90/60 frameRate and persists DRS + pro-touch + haptics settings
  const controlsFile = readStripped(repoRoot, 'src/controls.js');
  if (!controlsFile.exists) {
    record('controls:exists', false, 'Missing src/controls.js');
  } else {
    record('controls:exists', true, 'src/controls.js exists');

    const usesFrameRateOptions = /\bFRAME_RATE_OPTIONS\b/.test(controlsFile.codeOnly)
      && /\bframeRate\s*:[\s\S]{0,160}\bFRAME_RATE_OPTIONS\b/.test(controlsFile.codeOnly);
    const listsAllFrameRates = /\bframeRate\s*:/.test(controlsFile.code)
      && REQUIRED_FRAME_RATE_OPTIONS.every((opt) => new RegExp(`['"]${opt}['"]`).test(controlsFile.code));
    record(
      'controls:frame-rate-options',
      usesFrameRateOptions || listsAllFrameRates,
      usesFrameRateOptions || listsAllFrameRates
        ? 'src/controls.js validates frameRate across full/165/144/120/90/60/half'
        : 'src/controls.js must support frameRate options full, 165, 144, 120, 90, 60, half (via FRAME_RATE_OPTIONS or explicit list)',
    );

    const missingSettings = REQUIRED_PERF_SETTINGS.filter(
      (key) => !new RegExp(`\\b${key}\\s*:`).test(controlsFile.codeOnly),
    );
    record(
      'controls:mobile-perf-settings',
      missingSettings.length === 0,
      missingSettings.length === 0
        ? `src/controls.js persists ${REQUIRED_PERF_SETTINGS.join(', ')}`
        : `src/controls.js missing persisted setting(s): ${missingSettings.join(', ')}`,
    );
  }

  // 3. src/gyro-aim.js exposes 200+ Hz pushNativeDelta preserving source='native' and rollDelta=0
  const gyroFile = readStripped(repoRoot, 'src/gyro-aim.js');
  if (!gyroFile.exists) {
    record('gyro:exists', false, 'Missing src/gyro-aim.js');
  } else {
    record('gyro:exists', true, 'src/gyro-aim.js exists');

    const gyroIssues = [];
    if (!hasMethodDefinitionAndExposure(gyroFile.code, 'pushNativeDelta')) {
      gyroIssues.push('pushNativeDelta controller method definition & return exposure');
    }
    const deltaBodies = extractNamedFunctionBodies(gyroFile.code, ['pushNativeDelta']);
    const setsNativeSource = deltaBodies.some(
      ({ body }) => /['"]native['"]/.test(body) || /\bpushNativeSample\s*\(/.test(body),
    );
    if (deltaBodies.length > 0 && !setsNativeSource) {
      gyroIssues.push("pushNativeDelta setting source = 'native'");
    }
    if (!/\brollDelta\s*:\s*0\b/.test(gyroFile.codeOnly)) {
      gyroIssues.push('explicit rollDelta: 0 enforcement');
    }

    record(
      'gyro:push-native-delta',
      gyroIssues.length === 0,
      gyroIssues.length === 0
        ? "src/gyro-aim.js exposes pushNativeDelta with source='native' and rollDelta: 0"
        : `src/gyro-aim.js missing: ${gyroIssues.join('; ')}`,
    );
  }

  // 4. src/touch-controls.js exports TOUCH_PRO_DEFAULTS, onActionMove, getHold, and eq-touch-move-zone
  const touchFile = readStripped(repoRoot, 'src/touch-controls.js');
  if (!touchFile.exists) {
    record('touch:exists', false, 'Missing src/touch-controls.js');
  } else {
    record('touch:exists', true, 'src/touch-controls.js exists');

    const touchExports = collectExportedNames(touchFile.raw);
    const touchIssues = [];
    if (!touchExports.has('TOUCH_DEFAULTS')) touchIssues.push('TOUCH_DEFAULTS export');
    if (!touchExports.has('TOUCH_PRO_DEFAULTS')) touchIssues.push('TOUCH_PRO_DEFAULTS export');
    if (!hasMethodDefinitionAndExposure(touchFile.code, 'onActionMove')) {
      touchIssues.push('onActionMove controller method');
    }
    if (!hasMethodDefinitionAndExposure(touchFile.code, 'getHold')) {
      touchIssues.push('getHold zero-alloc scalar method');
    }
    if (!/['"`][^'"`]*eq-touch-move-zone[^'"`]*['"`]/.test(touchFile.code)) {
      touchIssues.push('eq-touch-move-zone floating joystick zone');
    }

    record(
      'touch:pro-api-and-zone',
      touchIssues.length === 0,
      touchIssues.length === 0
        ? 'src/touch-controls.js exports TOUCH_PRO_DEFAULTS, onActionMove, getHold, and eq-touch-move-zone'
        : `src/touch-controls.js missing: ${touchIssues.join('; ')}`,
    );
  }

  // 5. src/high-quality-composite.js guards setSize against redundant same-size reallocations
  const compositeFile = readStripped(repoRoot, 'src/high-quality-composite.js');
  if (!compositeFile.exists) {
    record('composite:exists', false, 'Missing src/high-quality-composite.js');
  } else {
    record('composite:exists', true, 'src/high-quality-composite.js exists');

    const setSizeBodies = extractNamedFunctionBodies(compositeFile.codeOnly, ['setSize']);
    const hasNoopGuard = setSizeBodies.some(({ body }) => {
      const hdrIdx = body.search(/\bhdr\s*\.\s*setSize\s*\(/);
      if (hdrIdx < 0) return false;
      return hasEarlyReturnEqualityGuard(body.slice(0, hdrIdx));
    });
    record(
      'composite:noop-set-size',
      hasNoopGuard,
      hasNoopGuard
        ? 'src/high-quality-composite.js setSize() short-circuits same-size calls before FBO reallocation'
        : 'src/high-quality-composite.js setSize() must guard against redundant same-size reallocations with an early return',
    );
  }

  // 6. src/main.js perf/DRS/gyro-pull/shadow-0/ring-buffer/thermal+memory/haptics wiring
  const mainFile = readStripped(repoRoot, 'src/main.js');
  if (!mainFile.exists) {
    record('main:exists', false, 'Missing src/main.js');
  } else {
    record('main:exists', true, 'src/main.js exists');

    // 6a. shadow: 0 safe disable + scanned materials ultra3k support
    const applyQualityBodies = extractNamedFunctionBodies(mainFile.code, ['applyQuality']);
    const shadowScopeParts = applyQualityBodies.map((b) => b.body);
    for (const { body } of applyQualityBodies) {
      for (const call of body.matchAll(/\b([A-Za-z_$][\w$]*[Ss]hadow[\w$]*)\s*\(/g)) {
        for (const helper of extractNamedFunctionBodies(mainFile.code, [call[1]])) {
          shadowScopeParts.push(helper.body);
        }
      }
    }
    const shadowScope = shadowScopeParts.join('\n');
    const shadowIssues = [];
    if (!shadowScope) {
      shadowIssues.push('applyQuality() function');
    } else {
      const checksShadowZero = /\bconfig\s*\.\s*shadow\s*(?:<=|===|==|>)\s*0\b/.test(shadowScope)
        || /\bshadow\s*(?:<=|===|==|>)\s*0\b/.test(shadowScope);
      const togglesShadowMap = /\brenderer\s*\.\s*shadowMap\s*\.\s*enabled\s*=/.test(shadowScope);
      const togglesSunCast = /\bsun\s*\.\s*castShadow\s*=/.test(shadowScope);
      if (!checksShadowZero) shadowIssues.push('config.shadow > 0 / <= 0 guard');
      if (!togglesShadowMap) shadowIssues.push('renderer.shadowMap.enabled toggle');
      if (!togglesSunCast) shadowIssues.push('sun.castShadow toggle');
    }
    const supportsScannedUltra3k = Boolean(shadowScope) && (
      /\b(?:usesScannedMaterials|SCANNED_MATERIAL_PRESETS)\b/.test(shadowScope)
      || /\bconfig\s*\.\s*scannedMaterials\b/.test(shadowScope)
      || /['"]ultra3k['"]/.test(shadowScope)
    );
    if (!supportsScannedUltra3k) {
      shadowIssues.push('scanned material pilot support for ultra3k in applyQuality()');
    }
    record(
      'main:shadow-zero-and-ultra3k',
      shadowIssues.length === 0,
      shadowIssues.length === 0
        ? 'src/main.js safely disables shadows when shadow <= 0 and supports scanned materials on ultra3k'
        : `src/main.js applyQuality/shadow issues: ${shadowIssues.join('; ')}`,
    );

    // 6b. DRS controller + lightweight applyRenderScale path
    const drsIssues = [];
    if (!importsSymbolFrom(mainFile.code, 'createDrsController', 'render-budget.js')) {
      drsIssues.push('import createDrsController from ./render-budget.js');
    }
    if (!/\bcreateDrsController\s*\(/.test(mainFile.codeOnly)) {
      drsIssues.push('createDrsController() instantiation');
    }
    const applyRenderScaleBodies = extractNamedFunctionBodies(mainFile.codeOnly, ['applyRenderScale']);
    if (applyRenderScaleBodies.length === 0) {
      drsIssues.push('applyRenderScale() definition');
    } else {
      const callsApplyScale = (mainFile.codeOnly.match(/\bapplyRenderScale\s*\(/g) ?? []).length >= 2
        || /\bapplyRenderScale\s*\(/.test(mainFile.codeOnly.replace(/\bfunction\s+applyRenderScale\s*\(/g, ''));
      if (!callsApplyScale) drsIssues.push('applyRenderScale() invocation');
    }
    record(
      'main:drs-and-render-scale',
      drsIssues.length === 0,
      drsIssues.length === 0
        ? 'src/main.js wires createDrsController() and applyRenderScale()'
        : `src/main.js DRS wiring missing: ${drsIssues.join('; ')}`,
    );

    // 6c. 200+ Hz native gyro pull via drainGyroDeltas -> pushNativeDelta
    const hasDrainGyro = /\bemberAndroid\s*\??\.\s*drainGyroDeltas\b/.test(mainFile.codeOnly);
    const hasPushDelta = /\b\w*gyro\w*\s*\??\.\s*pushNativeDelta\s*(?:\?\.\s*)?\(/i.test(mainFile.codeOnly);
    const gyroPullMissing = [];
    if (!hasDrainGyro) gyroPullMissing.push('emberAndroid?.drainGyroDeltas');
    if (!hasPushDelta) gyroPullMissing.push('gyro.pushNativeDelta(...)');
    record(
      'main:native-gyro-pull',
      gyroPullMissing.length === 0,
      gyroPullMissing.length === 0
        ? 'src/main.js drains native gyro deltas via drainGyroDeltas() into pushNativeDelta()'
        : `src/main.js native gyro pull missing: ${gyroPullMissing.join(', ')}`,
    );

    // 6d. HRR effectiveShadowTick + Float64Array refresh ring buffer (no rafIntervals.shift() churn)
    const hrrLoopIssues = [];
    if (!importsSymbolFrom(mainFile.code, 'effectiveShadowTick', 'render-budget.js')) {
      hrrLoopIssues.push('import effectiveShadowTick from ./render-budget.js');
    }
    if (!/\beffectiveShadowTick\s*\(/.test(mainFile.codeOnly)) {
      hrrLoopIssues.push('effectiveShadowTick() call');
    }
    if (!/\bnew\s+Float64Array\s*\(/.test(mainFile.codeOnly)) {
      hrrLoopIssues.push('Float64Array refresh ring buffer');
    }
    if (/\brafIntervals\s*\.\s*shift\s*\(/.test(mainFile.codeOnly)) {
      hrrLoopIssues.push('remove O(n) rafIntervals.shift() hot-loop churn');
    }
    record(
      'main:hrr-shadow-tick-and-ring-buffer',
      hrrLoopIssues.length === 0,
      hrrLoopIssues.length === 0
        ? 'src/main.js scales shadows with effectiveShadowTick() and tracks refresh intervals in a Float64Array ring buffer'
        : `src/main.js HRR loop issues: ${hrrLoopIssues.join('; ')}`,
    );

    // 6e. Thermal & memory pressure hooks from Android native shell
    const pressureIssues = [];
    const hasThermalHook = /(?:\b(?:window|globalThis)\s*\.\s*__emberAndroidThermal\s*=|defineProperty\s*\(\s*(?:window|globalThis)\s*,\s*['"]__emberAndroidThermal['"])/.test(mainFile.code);
    const hasMemoryHook = /(?:\b(?:window|globalThis)\s*\.\s*__emberAndroidMemoryPressure\s*=|defineProperty\s*\(\s*(?:window|globalThis)\s*,\s*['"]__emberAndroidMemoryPressure['"])/.test(mainFile.code);
    const wiresThermalDrs = /\bsetThermalStatus\s*\(/.test(mainFile.codeOnly);
    const wiresMemoryDrs = /\bsetMemoryPressure\s*\(/.test(mainFile.codeOnly);
    if (!hasThermalHook) pressureIssues.push('window.__emberAndroidThermal handler');
    if (!wiresThermalDrs) pressureIssues.push('setThermalStatus() forwarding');
    if (!hasMemoryHook) pressureIssues.push('window.__emberAndroidMemoryPressure handler');
    if (!wiresMemoryDrs) pressureIssues.push('setMemoryPressure() forwarding');
    record(
      'main:thermal-and-memory-hooks',
      pressureIssues.length === 0,
      pressureIssues.length === 0
        ? 'src/main.js wires __emberAndroidThermal and __emberAndroidMemoryPressure into DRS'
        : `src/main.js thermal/memory hook missing: ${pressureIssues.join('; ')}`,
    );

    // 6f. Gameplay combat haptics via hapticTap
    const hasHapticTap = /\bhapticTap\s*(?:\?\.\s*)?\(/.test(mainFile.codeOnly);
    const matchedKinds = new Set();
    for (const m of mainFile.code.matchAll(
      /\b(?:[A-Za-z_$][\w$]*[Hh]aptic[\w$]*|hapticTap)\s*(?:\?\.\s*)?\(\s*['"]([A-Za-z]+)['"]/g,
    )) {
      if (GAMEPLAY_HAPTIC_KINDS.includes(m[1])) matchedKinds.add(m[1]);
    }
    const hapticsOk = hasHapticTap && matchedKinds.size >= 3;
    record(
      'main:gameplay-haptics',
      hapticsOk,
      hapticsOk
        ? `src/main.js wires gameplay hapticTap across ${matchedKinds.size} event kind(s): ${[...matchedKinds].sort().join(', ')}`
        : `src/main.js must wire gameplay hapticTap events (found ${matchedKinds.size} gameplay kind(s), need >= 3 from ${GAMEPLAY_HAPTIC_KINDS.join('/')})`,
    );
  }

  // 7. src/ui.js exposes ultra3k, lite, 120-165 Hz frameRate, DRS, pro-touch, haptics, and telemetry pill
  const uiFile = readStripped(repoRoot, 'src/ui.js');
  if (!uiFile.exists) {
    record('ui:exists', false, 'Missing src/ui.js');
  } else {
    record('ui:exists', true, 'src/ui.js exists');

    const uiMissing = [];
    if (!/(?:value\s*=\s*["']ultra3k["']|settings\.q\.ultra3k|['"]ultra3k['"])/.test(uiFile.code)) {
      uiMissing.push('ultra3k quality option');
    }
    if (!/(?:value\s*=\s*["']lite["']|settings\.q\.lite|['"]lite['"])/.test(uiFile.code)) {
      uiMissing.push('lite quality option');
    }

    const hasHrrOptions = /\bFRAME_RATE_OPTIONS\b/.test(uiFile.codeOnly)
      || ['165', '144', '120', '90', '60'].every((hz) => new RegExp(`(?:value\\s*=\\s*["']${hz}["']|settings\\.fps\\.${hz}|['"]${hz}['"])`).test(uiFile.code));
    if (!hasHrrOptions) uiMissing.push('165/144/120/90/60 frameRate options');

    if (!/\bdynamicResolution\b/.test(uiFile.codeOnly)) uiMissing.push('dynamicResolution (DRS) control');
    if (!/\bfireDragAim\b/.test(uiFile.codeOnly)) uiMissing.push('fireDragAim control');
    if (!/\bfloatingStick\b/.test(uiFile.codeOnly)) uiMissing.push('floatingStick control');
    if (!/\bhaptics\b/.test(uiFile.codeOnly)) uiMissing.push('haptics control');

    const hasFpsEl = /eq-fps/.test(uiFile.code);
    const telemetrySignals = [
      /\b(?:drsScale|drsPct|drs)\b/i.test(uiFile.codeOnly),
      /\b(?:targetHz|targetFps|displayHz)\b/i.test(uiFile.codeOnly),
      /(?:eq-fps-meta|telemetry|setPerfTelemetry|setTelemetry)/i.test(uiFile.code),
    ].filter(Boolean).length;
    if (!hasFpsEl || telemetrySignals < 2) {
      uiMissing.push('live telemetry pill (FPS / target Hz / DRS % / quality tier in .eq-fps)');
    }

    record(
      'ui:perf-pro-touch-and-telemetry',
      uiMissing.length === 0,
      uiMissing.length === 0
        ? 'src/ui.js exposes ultra3k/lite quality, 120-165 Hz frameRate, DRS, fireDragAim, floatingStick, haptics, and telemetry pill'
        : `src/ui.js missing: ${uiMissing.join(', ')}`,
    );
  }

  // 8. src/i18n.js provides bilingual ZH/EN parity for ultra3k, lite, 120-165 Hz, DRS, haptics, pro-touch, and telemetry pill
  const i18nFile = readStripped(repoRoot, 'src/i18n.js');
  if (!i18nFile.exists) {
    record('i18n:exists', false, 'Missing src/i18n.js');
  } else {
    record('i18n:exists', true, 'src/i18n.js exists');

    const zhEntries = extractLocaleEntries(i18nFile.code, 'zh');
    const enEntries = extractLocaleEntries(i18nFile.code, 'en');
    if (!zhEntries || !enEntries) {
      record('i18n:perf-bilingual', false, 'src/i18n.js missing parseable zh/en MESSAGES dictionaries');
    } else {
      const i18nIssues = [];
      const zhKeys = [...zhEntries.keys()];
      const enKeys = [...enEntries.keys()];
      const drsKeyRe = /(?:dynamicRes|(?:^|[._-])drs(?:[A-Z0-9._-]|$))/i;
      const perfKeyRe = /(?:ultra3k|\.lite$|fps\.(?:165|144|120|90|60|hz)|dynamicRes|(?:^|[._-])drs(?:[A-Z0-9._-]|$)|haptic|fireDrag|floatingStick|telemetry)/i;
      const zhPerfKeys = zhKeys.filter((k) => perfKeyRe.test(k)).sort();
      const enPerfKeys = enKeys.filter((k) => perfKeyRe.test(k)).sort();

      const missingInEn = zhPerfKeys.filter((k) => !enEntries.has(k));
      const missingInZh = enPerfKeys.filter((k) => !zhEntries.has(k));
      if (missingInEn.length > 0) i18nIssues.push(`en missing keys: ${missingInEn.join(', ')}`);
      if (missingInZh.length > 0) i18nIssues.push(`zh missing keys: ${missingInZh.join(', ')}`);

      const requireCategory = (label, matcher, { allowNumericZh = false } = {}) => {
        const matched = zhKeys.filter((k) => matcher.test(k) && enEntries.has(k));
        if (matched.length === 0) {
          i18nIssues.push(`missing bilingual ${label} key`);
          return;
        }
        for (const k of matched) {
          const zhVal = zhEntries.get(k) ?? '';
          const enVal = enEntries.get(k) ?? '';
          if (!zhVal.trim() || (!allowNumericZh && !HAS_HAN.test(zhVal))) {
            i18nIssues.push(`zh key "${k}" lacks Chinese text: "${zhVal}"`);
          }
          if (!enVal.trim() || HAS_CJK.test(enVal) || (!allowNumericZh && !/[a-z]/i.test(enVal))) {
            i18nIssues.push(`en key "${k}" must be non-empty CJK-free English: "${enVal}"`);
          }
        }
      };

      requireCategory('ultra3k quality', /(?:settings\.q\.ultra3k|ultra3k)/i);
      requireCategory('lite quality', /(?:settings\.q\.lite|\.lite$)/i);

      // 120-165 Hz frame-rate labels: either explicit 120/144/165 keys or a parameterized {hz} key
      const hasHzTemplate = zhKeys.some(
        (k) => /fps.*hz/i.test(k) && enEntries.has(k)
          && /\{hz\}|hz/i.test(zhEntries.get(k) ?? '')
          && /\{hz\}|hz/i.test(enEntries.get(k) ?? ''),
      );
      if (!hasHzTemplate) {
        for (const hz of ['120', '144', '165']) {
          requireCategory(`${hz} Hz frameRate`, new RegExp(`fps\\.${hz}$`, 'i'), { allowNumericZh: true });
        }
      } else {
        requireCategory('Hz frameRate template', /fps.*hz/i, { allowNumericZh: true });
      }

      requireCategory('DRS / dynamic resolution', drsKeyRe);
      requireCategory('haptics', /haptic/i);
      requireCategory('fireDragAim', /fireDrag/i);
      requireCategory('floatingStick', /floatingStick/i);
      requireCategory('telemetry pill', /(?:telemetry|perfHud|fpsMeta|fpsPill)/i);

      record(
        'i18n:perf-bilingual',
        i18nIssues.length === 0,
        i18nIssues.length === 0
          ? `src/i18n.js provides bilingual ZH/EN parity across ${zhPerfKeys.length} mobile perf/HRR/DRS/pro-touch keys`
          : `src/i18n.js bilingual perf issues: ${i18nIssues.join('; ')}`,
      );
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    checks,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootArgIdx = process.argv.indexOf('--root');
  const root = rootArgIdx >= 0 && process.argv[rootArgIdx + 1]
    ? resolve(process.argv[rootArgIdx + 1])
    : REPO_ROOT;
  const result = checkMobilePerfContract(root);
  for (const check of result.checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'} [${check.id}] ${check.detail}`);
  }
  if (!result.passed) {
    console.error(`\nMobile perf contract gate FAILED (${result.errors.length} issue${result.errors.length === 1 ? '' : 's'}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`\nMobile perf contract gate PASSED (${result.checks.length}/${result.checks.length} checks).`);
}
