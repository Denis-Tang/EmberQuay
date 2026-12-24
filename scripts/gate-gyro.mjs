// Pure Node FS/source contract gate for EmberQuay gyroscope aiming & Android SensorManager bridge.
// Zero browser launches; importable by tests and executable as a standalone CLI gate.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './repo-guards.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const REQUIRED_GYRO_EXPORTS = Object.freeze([
  'GYRO_MODES',
  'GYRO_DEFAULTS',
  'normalizeScreenAngle',
  'remapGyroAxes',
  'createGyroController',
]);

export const REQUIRED_CONTROLLER_METHODS = Object.freeze([
  'setConfig',
  'setScreenAngle',
  'startCalibration',
  'getCalibration',
  'pushNativeSample',
  'pushAngularVelocity',
  'pushDeviceMotion',
  'consume',
  'flush',
  'reset',
  'getStatus',
]);

const HAS_HAN = /\p{Script=Han}/u;
const HAS_CJK = /[\u4e00-\u9fff]/;

/**
 * Strip Java single-line and block comments while keeping string and char literals intact.
 */
function stripJavaComments(source) {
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

/**
 * Extract the brace-balanced block starting at the `{` at `openIdx` (comments already stripped).
 */
function extractBraceBlock(code, openIdx) {
  if (openIdx < 0 || code[openIdx] !== '{') return null;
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
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(openIdx, i + 1);
    }
    i += 1;
  }
  return null;
}

function hasExportedSymbol(code, symbol) {
  const direct = new RegExp(`\\bexport\\s+(?:async\\s+)?(?:const|let|var|function|class)\\s+${symbol}\\b`);
  if (direct.test(code)) return true;
  for (const match of code.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    const entries = match[1].split(',');
    for (const rawEntry of entries) {
      const entry = rawEntry.trim();
      if (!entry) continue;
      const alias = entry.match(/^(?:[A-Za-z_$][\w$]*\s+as\s+)?([A-Za-z_$][\w$]*)$/);
      if (alias && alias[1] === symbol) return true;
    }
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

function readStripped(repoRoot, relPath, kind = 'js') {
  const absPath = resolve(repoRoot, relPath);
  if (!existsSync(absPath)) return { exists: false, absPath, raw: '', code: '' };
  const raw = readFileSync(absPath, 'utf8');
  const code = kind === 'java' ? stripJavaComments(raw) : stripJsComments(raw);
  return { exists: true, absPath, raw, code };
}

function extractNamedFunctionBodies(code, names) {
  const bodies = [];
  for (const name of names) {
    const fnRe = new RegExp(`\\bfunction\\s+${name}\\s*\\([^)]*\\)\\s*\\{`, 'g');
    for (const match of code.matchAll(fnRe)) {
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(code, openIdx);
      if (body) bodies.push({ name, body });
    }
    const arrowRe = new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s+)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>\\s*\\{`, 'g');
    for (const match of code.matchAll(arrowRe)) {
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(code, openIdx);
      if (body) bodies.push({ name, body });
    }
  }
  return bodies;
}

function extractJavaMethodBodies(javaCode, names) {
  const bodies = [];
  for (const name of names) {
    const methodRe = new RegExp(`\\b${name}\\s*\\([^)]*\\)\\s*(?:throws\\s+[\\w.,\\s]+)?\\{`, 'g');
    for (const match of javaCode.matchAll(methodRe)) {
      const openIdx = match.index + match[0].lastIndexOf('{');
      const body = extractBraceBlock(javaCode, openIdx);
      if (body) bodies.push({ name, body });
    }
  }
  return bodies;
}

/**
 * Pure Node FS/source contract checker for EmberQuay gyroscope aiming & Android native sensor wiring.
 * Returns { passed, errors, checks }.
 */
export function checkGyroContract(repoRoot = REPO_ROOT) {
  const errors = [];
  const checks = [];
  const record = (id, ok, detail) => {
    checks.push({ id, ok, detail });
    if (!ok) errors.push(`[${id}] ${detail}`);
  };

  // 1. src/gyro-aim.js exists and exports all required canonical symbols.
  const gyroFile = readStripped(repoRoot, 'src/gyro-aim.js', 'js');
  if (!gyroFile.exists) {
    record('gyro-module:exists', false, 'Missing required module src/gyro-aim.js');
  } else {
    record('gyro-module:exists', true, 'src/gyro-aim.js exists');
    const missingExports = REQUIRED_GYRO_EXPORTS.filter((sym) => !hasExportedSymbol(gyroFile.code, sym));
    record(
      'gyro-module:exports',
      missingExports.length === 0,
      missingExports.length === 0
        ? `src/gyro-aim.js exports all ${REQUIRED_GYRO_EXPORTS.length} canonical symbols`
        : `src/gyro-aim.js missing exports: ${missingExports.join(', ')}`,
    );
    const missingMethods = REQUIRED_CONTROLLER_METHODS.filter(
      (method) => !new RegExp(`\\b${method}\\b`).test(gyroFile.code),
    );
    record(
      'gyro-module:controller-methods',
      missingMethods.length === 0,
      missingMethods.length === 0
        ? `src/gyro-aim.js defines all ${REQUIRED_CONTROLLER_METHODS.length} controller methods`
        : `src/gyro-aim.js missing controller methods: ${missingMethods.join(', ')}`,
    );
    const zeroRoll = /\brollDelta\s*:\s*0\b/.test(gyroFile.code);
    record(
      'gyro-module:zero-roll',
      zeroRoll,
      zeroRoll
        ? 'src/gyro-aim.js explicitly enforces rollDelta: 0'
        : 'src/gyro-aim.js must explicitly return rollDelta: 0',
    );
  }

  // 2. src/controls.js persists & clamps gyroMode, gyroSensitivity, gyroInvertY.
  const controlsFile = readStripped(repoRoot, 'src/controls.js', 'js');
  if (!controlsFile.exists) {
    record('controls:exists', false, 'Missing src/controls.js');
  } else {
    const hasGyroMode = /\bgyroMode\s*:/.test(controlsFile.code)
      && (/\bGYRO_MODES\b/.test(controlsFile.code)
        || (/\boff\b/.test(controlsFile.code) && /\bads\b/.test(controlsFile.code) && /\balways\b/.test(controlsFile.code)));
    const hasGyroSensClamp = /\bgyroSensitivity\s*:[\s\S]{0,160}(?:numberSetting|clamp|Math\.min|Math\.max)/.test(controlsFile.code);
    const hasGyroInvertY = /\bgyroInvertY\s*:/.test(controlsFile.code);
    const controlsMissing = [];
    if (!hasGyroMode) controlsMissing.push('gyroMode validation/persistence');
    if (!hasGyroSensClamp) controlsMissing.push('gyroSensitivity clamped persistence');
    if (!hasGyroInvertY) controlsMissing.push('gyroInvertY persistence');
    record(
      'controls:gyro-settings',
      controlsMissing.length === 0,
      controlsMissing.length === 0
        ? 'src/controls.js persists and clamps gyroMode, gyroSensitivity, and gyroInvertY'
        : `src/controls.js missing: ${controlsMissing.join(', ')}`,
    );
  }

  // 3. src/main.js imports ./gyro-aim.js, wires look application, ui.addScopeSway, pause/inputsOff flush,
  //    and native __emberGyroPush / devicemotion bridge.
  const mainFile = readStripped(repoRoot, 'src/main.js', 'js');
  if (!mainFile.exists) {
    record('main:exists', false, 'Missing src/main.js');
  } else {
    const importsGyro = /\bfrom\s+['"]\.\/gyro-aim\.js['"]/.test(mainFile.code)
      && /\bcreateGyroController\s*\(/.test(mainFile.code);
    record(
      'main:gyro-import',
      importsGyro,
      importsGyro
        ? 'src/main.js imports ./gyro-aim.js and instantiates createGyroController()'
        : 'src/main.js must import ./gyro-aim.js and call createGyroController()',
    );

    const wiresConsume = /\b\w*gyro\w*\s*\??\.\s*consume\s*(?:\?\.\s*)?\(/i.test(mainFile.code)
      && /\byawDelta\b/.test(mainFile.code)
      && /\bpitchDelta\b/.test(mainFile.code);
    const zeroCameraRoll = /camera\s*\.\s*rotation\s*\.\s*set\s*\([^,\n]+,\s*[^,\n]+,\s*0(?:\.0+)?\s*\)/.test(mainFile.code)
      && !/camera\s*\.\s*rotation\s*\.\s*z\s*=\s*(?!0(?:\.0+)?(?:\b|[^\d.]))/.test(mainFile.code);
    record(
      'main:gyro-look-wiring',
      wiresConsume && zeroCameraRoll,
      wiresConsume && zeroCameraRoll
        ? 'src/main.js consumes gyro yawDelta/pitchDelta into look application with zero camera roll'
        : `src/main.js look wiring incomplete (${!wiresConsume ? 'missing gyro.consume()/yawDelta/pitchDelta' : 'camera.rotation zero-roll violated'})`,
    );

    const wiresScopeSway = /\bui\s*\??\.\s*addScopeSway\s*(?:\?\.\s*)?\(/.test(mainFile.code);
    record(
      'main:scope-sway',
      wiresScopeSway,
      wiresScopeSway
        ? 'src/main.js wires gyro/look sway into ui.addScopeSway()'
        : 'src/main.js must call ui.addScopeSway() for sniper scope sway integration',
    );

    const inputsOffBodies = extractNamedFunctionBodies(mainFile.code, ['inputsOff']);
    const gyroFlushRe = /\b\w*gyro\w*\s*\??\.\s*(?:flush|reset)\s*(?:\?\.\s*)?\(/i;
    const inputsOffFlushes = inputsOffBodies.some(({ body }) => {
      if (gyroFlushRe.test(body)) return true;
      for (const call of body.matchAll(/\b([A-Za-z_$][\w$]*gyro[\w$]*)\s*(?:\?\.\s*)?\(/gi)) {
        const helperBodies = extractNamedFunctionBodies(mainFile.code, [call[1]]);
        if (helperBodies.some((h) => gyroFlushRe.test(h.body))) return true;
      }
      return false;
    });
    record(
      'main:inputs-off-flush',
      inputsOffFlushes,
      inputsOffFlushes
        ? 'src/main.js flushes/resets gyro state inside inputsOff() for pause/resume safety'
        : 'src/main.js must flush/reset the gyro controller inside inputsOff()',
    );

    const hasNativeBridge = /(?:\b(?:window|globalThis)\s*\.\s*__emberGyroPush\s*=|defineProperty\s*\(\s*(?:window|globalThis)\s*,\s*['"]__emberGyroPush['"])/.test(mainFile.code)
      && /\b\w*gyro\w*\s*\??\.\s*pushNativeSample\s*(?:\?\.\s*)?\(/i.test(mainFile.code);
    const hasDeviceMotionBridge = /addEventListener\s*\(\s*['"]devicemotion['"]/.test(mainFile.code)
      && /\b\w*gyro\w*\s*\??\.\s*pushDeviceMotion\s*(?:\?\.\s*)?\(/i.test(mainFile.code);
    const missingBridges = [];
    if (!hasNativeBridge) missingBridges.push('window.__emberGyroPush -> pushNativeSample()');
    if (!hasDeviceMotionBridge) missingBridges.push('devicemotion listener -> pushDeviceMotion()');
    record(
      'main:gyro-bridges',
      missingBridges.length === 0,
      missingBridges.length === 0
        ? 'src/main.js wires native __emberGyroPush and browser devicemotion bridges'
        : `src/main.js missing sensor bridge(s): ${missingBridges.join(', ')}`,
    );
  }

  // 4. src/ui.js and src/i18n.js expose bilingual (ZH/EN) gyroscope settings.
  const uiFile = readStripped(repoRoot, 'src/ui.js', 'js');
  if (!uiFile.exists) {
    record('ui:exists', false, 'Missing src/ui.js');
  } else {
    const uiMissing = [];
    if (!(/\bgyroMode\b/.test(uiFile.code) && /gyro[-_]?mode/i.test(uiFile.code))) {
      uiMissing.push('gyroMode control');
    }
    if (!(/\bgyroSensitivity\b/.test(uiFile.code) && /gyro[-_]?sens/i.test(uiFile.code))) {
      uiMissing.push('gyroSensitivity control');
    }
    if (!(/\bgyroInvertY\b/.test(uiFile.code) && /gyro[-_]?invert/i.test(uiFile.code))) {
      uiMissing.push('gyroInvertY control');
    }
    if (!/(?:gyro[-_]?calibrat|calibrat\w*gyro|onGyroCalibrat)/i.test(uiFile.code)) {
      uiMissing.push('gyro calibration trigger');
    }
    if (!/(?:gyro[-_]?status|setGyroStatus)/i.test(uiFile.code)) {
      uiMissing.push('gyro status readout');
    }
    if (!/\baddScopeSway\b/.test(uiFile.code)) {
      uiMissing.push('addScopeSway() UI hook');
    }
    if (!/\bt\s*\(\s*['"][^'"]*gyro[^'"]*['"]/i.test(uiFile.code)) {
      uiMissing.push('localized t(...) gyro keys');
    }
    record(
      'ui:gyro-controls',
      uiMissing.length === 0,
      uiMissing.length === 0
        ? 'src/ui.js exposes gyroMode, gyroSensitivity, gyroInvertY, calibration trigger, status readout, and addScopeSway()'
        : `src/ui.js missing: ${uiMissing.join(', ')}`,
    );
  }

  const i18nFile = readStripped(repoRoot, 'src/i18n.js', 'js');
  if (!i18nFile.exists) {
    record('i18n:exists', false, 'Missing src/i18n.js');
  } else {
    const zhEntries = extractLocaleEntries(i18nFile.code, 'zh');
    const enEntries = extractLocaleEntries(i18nFile.code, 'en');
    if (!zhEntries || !enEntries) {
      record('i18n:gyro-bilingual', false, 'src/i18n.js missing parseable zh/en MESSAGES dictionaries');
    } else {
      const zhGyroKeys = [...zhEntries.keys()].filter((k) => /gyro/i.test(k)).sort();
      const enGyroKeys = [...enEntries.keys()].filter((k) => /gyro/i.test(k)).sort();
      const i18nIssues = [];

      if (zhGyroKeys.length === 0) i18nIssues.push('no zh gyro translation keys');
      if (enGyroKeys.length === 0) i18nIssues.push('no en gyro translation keys');

      const missingInEn = zhGyroKeys.filter((k) => !enEntries.has(k));
      const missingInZh = enGyroKeys.filter((k) => !zhEntries.has(k));
      if (missingInEn.length > 0) i18nIssues.push(`en missing keys: ${missingInEn.join(', ')}`);
      if (missingInZh.length > 0) i18nIssues.push(`zh missing keys: ${missingInZh.join(', ')}`);

      const requiredCategories = [
        ['mode', /gyro.*mode|^settings\.gyro$/i],
        ['sensitivity', /gyro.*sens/i],
        ['invertY', /gyro.*invert/i],
        ['calibration', /gyro.*calibrat|calibrat.*gyro/i],
        ['status', /gyro.*(?:status|state|ready|active|unavail|calibrating)/i],
      ];
      for (const [label, re] of requiredCategories) {
        if (!zhGyroKeys.some((k) => re.test(k))) {
          i18nIssues.push(`missing ${label} gyro i18n key`);
        }
      }

      for (const k of zhGyroKeys) {
        const val = zhEntries.get(k) ?? '';
        if (!HAS_HAN.test(val)) {
          i18nIssues.push(`zh key "${k}" lacks Chinese text: "${val}"`);
        }
      }
      for (const k of enGyroKeys) {
        const val = enEntries.get(k) ?? '';
        if (!/[a-z]/i.test(val) || HAS_CJK.test(val)) {
          i18nIssues.push(`en key "${k}" must be non-empty English without CJK: "${val}"`);
        }
      }

      record(
        'i18n:gyro-bilingual',
        i18nIssues.length === 0,
        i18nIssues.length === 0
          ? `src/i18n.js provides bilingual ZH/EN parity across ${zhGyroKeys.length} gyro keys`
          : `src/i18n.js bilingual gyro issues: ${i18nIssues.join('; ')}`,
      );
    }
  }

  // 5. Android GyroBridge.java exists, registers TYPE_GYROSCOPE with TYPE_GAME_ROTATION_VECTOR fallback,
  //    unregisters in stop()/onPause(), and pushes to __emberGyroPush.
  const javaRel = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
  const javaFile = readStripped(repoRoot, javaRel, 'java');
  if (!javaFile.exists) {
    record('android:gyro-bridge-exists', false, `Missing ${javaRel}`);
  } else {
    record('android:gyro-bridge-exists', true, `${javaRel} exists`);

    const hasPackage = /\bpackage\s+io\.github\.denistang\.emberquay\s*;/.test(javaFile.code);
    const hasPrimaryGyro = /\bSensor\s*\.\s*TYPE_GYROSCOPE\b/.test(javaFile.code);
    const hasFallback = /\bSensor\s*\.\s*TYPE_GAME_ROTATION_VECTOR\b/.test(javaFile.code);
    const hasRegister = /\bregisterListener\s*\(/.test(javaFile.code);
    const hasPush = /"[^"\n]*__emberGyroPush[^"\n]*"/.test(javaFile.code);

    const stopMethods = extractJavaMethodBodies(javaFile.code, ['stop', 'onPause', 'pause']);
    const unregistersInLifecycle = stopMethods.some(({ body }) => /\bunregisterListener\s*\(/.test(body));

    const javaMissing = [];
    if (!hasPackage) javaMissing.push('package io.github.denistang.emberquay');
    if (!hasPrimaryGyro) javaMissing.push('Sensor.TYPE_GYROSCOPE registration');
    if (!hasFallback) javaMissing.push('Sensor.TYPE_GAME_ROTATION_VECTOR fallback');
    if (!hasRegister) javaMissing.push('SensorManager.registerListener(...)');
    if (!unregistersInLifecycle) javaMissing.push('unregisterListener(...) inside stop()/onPause()');
    if (!hasPush) javaMissing.push('__emberGyroPush dispatch');

    record(
      'android:gyro-bridge-contract',
      javaMissing.length === 0,
      javaMissing.length === 0
        ? 'GyroBridge.java registers TYPE_GYROSCOPE with TYPE_GAME_ROTATION_VECTOR fallback, unregisters in stop()/onPause(), and pushes to __emberGyroPush'
        : `${javaRel} missing: ${javaMissing.join(', ')}`,
    );
  }

  return {
    passed: errors.length === 0,
    errors,
    checks,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = checkGyroContract(REPO_ROOT);
  for (const check of result.checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'} [${check.id}] ${check.detail}`);
  }
  if (!result.passed) {
    console.error(`\nGyro contract gate FAILED (${result.errors.length} issue${result.errors.length === 1 ? '' : 's'}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`\nGyro contract gate PASSED (${result.checks.length}/${result.checks.length} checks).`);
}
