// Pure Node FS/source contract gate for EmberQuay Phase 3 Mobile FPS Innovations (#1-#12):
// Gyro Micro-Stabilizer & Breath-Hold Lock, Kinetic Wrist-Flick Gestures, Comfort-Safe Gyro
// Peek-Lean (strict cameraRoll === 0), 360° Acoustic Combat Compass, Tactical Momentum Slide,
// Sniper Release-to-Fire Quick-Scope + Fire/Cancel Rings, Barrel-Heat & Kill-Streak Telemetry,
// Interactive HUD Layout Studio, Live Gyro Visualizer <canvas>, Linear-Actuator Haptic Wiring,
// Match Performance Passport, Mobile Audio Mix Profiles, Tactical Quick-Ping & Low-Battery Guard.
// Zero browser launches; importable by tests and executable as a standalone CLI gate.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripJsComments } from './repo-guards.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const REQUIRED_MOBILE_INNOVATIONS_EXPORTS = Object.freeze([
  'createGyroStabilizer',
  'createKineticGestureRecognizer',
  'createGyroPeekController',
  'createTacticalSlideController',
  'createQuickScopeController',
  'createBarrelHeatTracker',
  'createTacticalPingTracker',
]);

export const REQUIRED_ACOUSTIC_COMPASS_EXPORTS = Object.freeze([
  'createAcousticCompass',
]);

export const REQUIRED_HUD_CUSTOMIZER_EXPORTS = Object.freeze([
  'HUD_CONTROL_IDS',
  'HUD_LAYOUT_PRESETS',
  'clampControlBox',
  'sanitizeHudLayout',
  'encodeHudLayoutCode',
  'decodeHudLayoutCode',
  'loadHudLayout',
  'saveHudLayout',
]);

export const REQUIRED_HUD_CONTROL_IDS = Object.freeze([
  'stick',
  'fire',
  'aim',
  'jump',
  'crouch',
  'reload',
  'heavy',
  'weapons',
  'pause',
]);

export const REQUIRED_HUD_PRESETS = Object.freeze([
  '2-finger',
  '3-finger-claw',
  '4-finger-pro',
]);

export const REQUIRED_PERF_PASSPORT_EXPORTS = Object.freeze([
  'createPerfPassport',
]);

export const REQUIRED_AUDIO_EXPORTS = Object.freeze([
  'AUDIO_PROFILES',
  'getAudioProfileConfig',
  'createAudio',
]);

export const REQUIRED_AUDIO_PROFILES = Object.freeze([
  'studio',
  'speaker',
  'earbuds',
]);

export const REQUIRED_INNOVATION_SETTINGS = Object.freeze([
  'gyroBreathFocus',
  'kineticGestures',
  'gyroPeekLean',
  'tacticalSlide',
  'sniperReleaseFire',
  'acousticCompass',
  'audioProfile',
  'hudPreset',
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
 * Strip CSS block comments while preserving quoted string literals.
 */
function stripCssComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    if (ch === "'" || ch === '"') {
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
    if (ch === '/' && source[i + 1] === '*') {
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

function hasMethodDefinitionAndExposure(code, name) {
  const defined = new RegExp(
    `(?:\\bfunction\\s+${name}\\s*\\(|\\b(?:const|let|var)\\s+${name}\\s*=|(?:^|[,{\\s])${name}\\s*\\([^)]*\\)\\s*\\{|(?:^|[,{\\s])${name}\\s*:\\s*(?:async\\s+)?(?:function|\\([^)]*\\)\\s*=>|[A-Za-z_$][\\w$]*\\s*=>))`,
    'm',
  ).test(code);
  if (!defined) return false;
  const returnMatches = [...code.matchAll(/\breturn\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\{/g)];
  for (const match of returnMatches) {
    const openIdx = match.index + match[0].lastIndexOf('{');
    const block = extractBraceBlock(code, openIdx);
    if (block && new RegExp(`\\b${name}\\b`).test(block)) return true;
  }
  return false;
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

/**
 * Split top-level comma-separated argument expressions inside a balanced `(...)` slice.
 */
function splitTopLevelArgs(parenBlock) {
  const inner = parenBlock.slice(1, -1);
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail.length > 0) args.push(tail);
  return args;
}

/**
 * Verify that src/main.js strictly preserves camera.rotation.z === 0:
 * - Every camera.rotation.set(pitch, yaw, roll) call passes literal 0 for roll.
 * - Zero non-zero assignments or compound mutations to camera.rotation.z.
 */
function auditZeroCameraRoll(codeOnly) {
  const violations = [];
  let setCalls = 0;
  for (const m of codeOnly.matchAll(/\bcamera\s*\.\s*rotation\s*\.\s*set\s*\(/g)) {
    setCalls += 1;
    const openIdx = m.index + m[0].length - 1;
    const paren = extractBalancedBlock(codeOnly, openIdx, '(', ')');
    if (!paren) {
      violations.push('unbalanced camera.rotation.set(...) call');
      continue;
    }
    const args = splitTopLevelArgs(paren);
    if (args.length < 3) {
      violations.push(`camera.rotation.set(${args.join(', ')}) missing explicit 0 roll arg`);
      continue;
    }
    if (!/^\+?\s*0(?:\.0+)?$/.test(args[2])) {
      violations.push(`non-zero roll in camera.rotation.set(..., ${args[2]})`);
    }
  }

  for (const m of codeOnly.matchAll(/\bcamera\s*\.\s*rotation\s*\.\s*z\s*([+\-*/%]?=)(?!=)\s*([^;\n,)]+)/g)) {
    const op = m[1];
    const rhs = m[2].trim();
    if (op !== '=' || !/^\+?\s*0(?:\.0+)?$/.test(rhs)) {
      violations.push(`camera.rotation.z ${op} ${rhs} violates zero-roll comfort invariant`);
    }
  }

  if (setCalls === 0) {
    violations.push('no camera.rotation.set(..., 0) pose enforcement found');
  }

  return violations;
}

/**
 * Pure Node FS/source contract checker for all 12 Phase 3 Mobile FPS Innovations.
 * Returns { passed, errors, checks }.
 */
export function checkMobileInnovationsContract(repoRoot = REPO_ROOT) {
  const errors = [];
  const checks = [];
  const record = (id, ok, detail) => {
    checks.push({ id, ok, detail });
    if (!ok) errors.push(`[${id}] ${detail}`);
  };

  // 1. src/mobile-innovations.js (#1, #2a/2b, #2c, #4, #5a, #6, #12a)
  const innovFile = readStripped(repoRoot, 'src/mobile-innovations.js');
  if (!innovFile.exists) {
    record('mobile-innovations:exists', false, 'Missing required module src/mobile-innovations.js');
  } else {
    record('mobile-innovations:exists', true, 'src/mobile-innovations.js exists');

    const exported = collectExportedNames(innovFile.raw);
    const missing = REQUIRED_MOBILE_INNOVATIONS_EXPORTS.filter((sym) => !exported.has(sym));
    record(
      'mobile-innovations:exports',
      missing.length === 0,
      missing.length === 0
        ? `src/mobile-innovations.js exports all ${REQUIRED_MOBILE_INNOVATIONS_EXPORTS.length} canonical innovation controllers`
        : `src/mobile-innovations.js missing export(s): ${missing.join(', ')}`,
    );

    const zeroRollIssues = [];
    if (!/\brollDelta\s*:\s*\+?0\b/.test(innovFile.codeOnly)) {
      zeroRollIssues.push('explicit rollDelta: 0 enforcement (Gyro Micro-Stabilizer)');
    }
    if (!/\bcameraRoll\s*:\s*\+?0\b/.test(innovFile.codeOnly)) {
      zeroRollIssues.push('explicit cameraRoll: 0 enforcement (Gyro Peek-Lean & Tactical Slide)');
    }
    record(
      'mobile-innovations:zero-roll-invariants',
      zeroRollIssues.length === 0,
      zeroRollIssues.length === 0
        ? 'src/mobile-innovations.js enforces explicit rollDelta: 0 and cameraRoll: 0'
        : `src/mobile-innovations.js missing: ${zeroRollIssues.join('; ')}`,
    );
  }

  // 2. src/acoustic-compass.js (#3 360° Acoustic Combat Compass)
  const compassFile = readStripped(repoRoot, 'src/acoustic-compass.js');
  if (!compassFile.exists) {
    record('acoustic-compass:exists', false, 'Missing required module src/acoustic-compass.js');
  } else {
    record('acoustic-compass:exists', true, 'src/acoustic-compass.js exists');

    const exported = collectExportedNames(compassFile.raw);
    const missing = REQUIRED_ACOUSTIC_COMPASS_EXPORTS.filter((sym) => !exported.has(sym));
    record(
      'acoustic-compass:exports',
      missing.length === 0,
      missing.length === 0
        ? 'src/acoustic-compass.js exports createAcousticCompass'
        : `src/acoustic-compass.js missing export(s): ${missing.join(', ')}`,
    );

    const compassIssues = [];
    for (const method of ['pushEvent', 'getArcs', 'clear']) {
      if (!hasMethodDefinitionAndExposure(compassFile.code, method)) {
        compassIssues.push(`${method}() method`);
      }
    }
    for (const kind of ['footstep', 'gunshot', 'reload']) {
      if (!new RegExp(`['"]${kind}['"]`).test(compassFile.code)) {
        compassIssues.push(`'${kind}' event kind`);
      }
    }
    if (!/\bMath\s*\.\s*atan2\s*\(/.test(compassFile.codeOnly)) {
      compassIssues.push('Math.atan2() relative bearing computation');
    }
    record(
      'acoustic-compass:contract',
      compassIssues.length === 0,
      compassIssues.length === 0
        ? 'src/acoustic-compass.js defines pushEvent/getArcs/clear, footstep/gunshot/reload kinds, and Math.atan2 bearing math'
        : `src/acoustic-compass.js missing: ${compassIssues.join('; ')}`,
    );
  }

  // 3. src/hud-customizer.js (#7 Interactive HUD Layout Studio)
  const hudFile = readStripped(repoRoot, 'src/hud-customizer.js');
  if (!hudFile.exists) {
    record('hud-customizer:exists', false, 'Missing required module src/hud-customizer.js');
  } else {
    record('hud-customizer:exists', true, 'src/hud-customizer.js exists');

    const exported = collectExportedNames(hudFile.raw);
    const missing = REQUIRED_HUD_CUSTOMIZER_EXPORTS.filter((sym) => !exported.has(sym));
    record(
      'hud-customizer:exports',
      missing.length === 0,
      missing.length === 0
        ? `src/hud-customizer.js exports all ${REQUIRED_HUD_CUSTOMIZER_EXPORTS.length} HUD layout studio symbols`
        : `src/hud-customizer.js missing export(s): ${missing.join(', ')}`,
    );

    const hudIssues = [];
    const ctrlMatch = hudFile.code.match(/\bHUD_CONTROL_IDS\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\[/);
    const ctrlBlock = ctrlMatch
      ? extractBalancedBlock(hudFile.code, ctrlMatch.index + ctrlMatch[0].lastIndexOf('['), '[', ']')
      : null;
    if (!ctrlBlock) {
      hudIssues.push('HUD_CONTROL_IDS array');
    } else {
      const missingIds = REQUIRED_HUD_CONTROL_IDS.filter(
        (id) => !new RegExp(`['"]${id}['"]`).test(ctrlBlock),
      );
      if (missingIds.length > 0) hudIssues.push(`HUD_CONTROL_IDS missing: ${missingIds.join(', ')}`);
    }

    const presetsMatch = hudFile.code.match(/\bHUD_LAYOUT_PRESETS\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\{/);
    const presetsBlock = presetsMatch
      ? extractBraceBlock(hudFile.code, presetsMatch.index + presetsMatch[0].lastIndexOf('{'))
      : null;
    if (!presetsBlock) {
      hudIssues.push('HUD_LAYOUT_PRESETS object');
    } else {
      const missingPresets = REQUIRED_HUD_PRESETS.filter(
        (preset) => !new RegExp(`['"]${preset}['"]\\s*:`).test(presetsBlock),
      );
      if (missingPresets.length > 0) hudIssues.push(`HUD_LAYOUT_PRESETS missing: ${missingPresets.join(', ')}`);
    }

    if (!/['"`]EQHUD1:['"`]/.test(hudFile.code)) {
      hudIssues.push("'EQHUD1:' shareable layout code prefix");
    }

    record(
      'hud-customizer:presets-and-codec',
      hudIssues.length === 0,
      hudIssues.length === 0
        ? 'src/hud-customizer.js defines all 9 control IDs, 3 layout presets, and EQHUD1: share codec'
        : `src/hud-customizer.js missing: ${hudIssues.join('; ')}`,
    );
  }

  // 4. src/perf-passport.js (#10 Match Performance Passport)
  const passportFile = readStripped(repoRoot, 'src/perf-passport.js');
  if (!passportFile.exists) {
    record('perf-passport:exists', false, 'Missing required module src/perf-passport.js');
  } else {
    record('perf-passport:exists', true, 'src/perf-passport.js exists');

    const exported = collectExportedNames(passportFile.raw);
    const missing = REQUIRED_PERF_PASSPORT_EXPORTS.filter((sym) => !exported.has(sym));
    record(
      'perf-passport:exports',
      missing.length === 0,
      missing.length === 0
        ? 'src/perf-passport.js exports createPerfPassport'
        : `src/perf-passport.js missing export(s): ${missing.join(', ')}`,
    );

    const passportIssues = [];
    if (!/\bnew\s+Uint32Array\s*\(/.test(passportFile.codeOnly)) {
      passportIssues.push('zero-alloc Uint32Array histogram');
    }
    for (const method of ['recordFrame', 'summarize', 'reset']) {
      if (!hasMethodDefinitionAndExposure(passportFile.code, method)) {
        passportIssues.push(`${method}() method`);
      }
    }
    for (const grade of ['S\\+', 'S', 'A', 'B', 'C']) {
      if (!new RegExp(`['"]${grade}['"]`).test(passportFile.code)) {
        passportIssues.push(`grade '${grade.replace('\\', '')}'`);
      }
    }
    record(
      'perf-passport:typed-histogram',
      passportIssues.length === 0,
      passportIssues.length === 0
        ? 'src/perf-passport.js uses Uint32Array histogram, exposes recordFrame/summarize/reset, and grades S+..C'
        : `src/perf-passport.js missing: ${passportIssues.join('; ')}`,
    );
  }

  // 5. src/audio.js (#11 Mobile Audio Mix Profile)
  const audioFile = readStripped(repoRoot, 'src/audio.js');
  if (!audioFile.exists) {
    record('audio:exists', false, 'Missing src/audio.js');
  } else {
    record('audio:exists', true, 'src/audio.js exists');

    const exported = collectExportedNames(audioFile.raw);
    const audioIssues = [];
    for (const sym of REQUIRED_AUDIO_EXPORTS) {
      if (!exported.has(sym)) audioIssues.push(`export ${sym}`);
    }
    const profilesMatch = audioFile.code.match(/\bAUDIO_PROFILES\s*=\s*(?:Object\s*\.\s*freeze\s*\(\s*)?\[/);
    const profilesBlock = profilesMatch
      ? extractBalancedBlock(audioFile.code, profilesMatch.index + profilesMatch[0].lastIndexOf('['), '[', ']')
      : null;
    if (!profilesBlock) {
      audioIssues.push('AUDIO_PROFILES array');
    } else {
      const missingProfiles = REQUIRED_AUDIO_PROFILES.filter(
        (p) => !new RegExp(`['"]${p}['"]`).test(profilesBlock),
      );
      if (missingProfiles.length > 0) {
        audioIssues.push(`AUDIO_PROFILES missing: ${missingProfiles.join(', ')}`);
      }
    }
    if (!hasMethodDefinitionAndExposure(audioFile.code, 'setProfile')) {
      audioIssues.push('audio.setProfile(profile) method');
    }
    record(
      'audio:mobile-profiles',
      audioIssues.length === 0,
      audioIssues.length === 0
        ? 'src/audio.js exports AUDIO_PROFILES (studio/speaker/earbuds), getAudioProfileConfig, and setProfile()'
        : `src/audio.js missing: ${audioIssues.join('; ')}`,
    );
  }

  // 6. src/controls.js persists all 8 innovation settings
  const controlsFile = readStripped(repoRoot, 'src/controls.js');
  if (!controlsFile.exists) {
    record('controls:exists', false, 'Missing src/controls.js');
  } else {
    record('controls:exists', true, 'src/controls.js exists');

    const ctrlIssues = [];
    const missingSettings = REQUIRED_INNOVATION_SETTINGS.filter(
      (key) => !new RegExp(`\\b${key}\\s*:`).test(controlsFile.codeOnly),
    );
    if (missingSettings.length > 0) {
      ctrlIssues.push(`persisted setting(s): ${missingSettings.join(', ')}`);
    }
    const validatesAudioProfile = /\bAUDIO_PROFILES\b/.test(controlsFile.codeOnly)
      || REQUIRED_AUDIO_PROFILES.every((p) => new RegExp(`['"]${p}['"]`).test(controlsFile.code));
    if (!validatesAudioProfile) {
      ctrlIssues.push('audioProfile validation against studio/speaker/earbuds');
    }
    const validatesHudPreset = /\bHUD_LAYOUT_PRESETS\b|\bHUD_PRESET_IDS\b/.test(controlsFile.codeOnly)
      || REQUIRED_HUD_PRESETS.every((p) => new RegExp(`['"]${p}['"]`).test(controlsFile.code));
    if (!validatesHudPreset) {
      ctrlIssues.push('hudPreset validation against 2-finger/3-finger-claw/4-finger-pro');
    }

    record(
      'controls:innovation-settings',
      ctrlIssues.length === 0,
      ctrlIssues.length === 0
        ? `src/controls.js persists & validates all ${REQUIRED_INNOVATION_SETTINGS.length} mobile innovation settings`
        : `src/controls.js missing: ${ctrlIssues.join('; ')}`,
    );
  }

  // 7. src/touch-controls.js (#5b fire ammo/heat ring + cancel ring + #7 custom HUD layout)
  const touchFile = readStripped(repoRoot, 'src/touch-controls.js');
  if (!touchFile.exists) {
    record('touch:exists', false, 'Missing src/touch-controls.js');
  } else {
    record('touch:exists', true, 'src/touch-controls.js exists');

    const touchIssues = [];
    const hasFireRing = /(?:eq-touch-fire-ring|fire-ring|fireRing|ammo-ring|heat-ring)/i.test(touchFile.code)
      && /\b(?:barrelHeat|heat|ammoRatio|tapReady)\b/i.test(touchFile.codeOnly);
    if (!hasFireRing) {
      touchIssues.push('fire button ammo/heat ring indicator');
    }
    const hasCancelRing = /(?:eq-touch-cancel-ring|cancel-ring|cancelRing|cancel-zone|cancelZone|inCancelZone)/i.test(touchFile.code);
    if (!hasCancelRing) {
      touchIssues.push('sniper release-to-fire cancel ring');
    }
    const hasCustomLayout = /\b(?:applyHudLayout|setHudLayout|applyCustomLayout|hudLayout|sanitizeHudLayout|clampControlBox)\b/.test(touchFile.codeOnly);
    if (!hasCustomLayout) {
      touchIssues.push('custom HUD layout application');
    }
    record(
      'touch:fire-rings-and-custom-layout',
      touchIssues.length === 0,
      touchIssues.length === 0
        ? 'src/touch-controls.js includes fire ammo/heat ring, cancel ring, and custom HUD layout application'
        : `src/touch-controls.js missing: ${touchIssues.join('; ')}`,
    );
  }

  // 8. src/ui.js wires HUD Studio, Gyro Visualizer <canvas>, Acoustic Compass, Perf Passport, Low-Battery banner & settings
  const uiFile = readStripped(repoRoot, 'src/ui.js');
  if (!uiFile.exists) {
    record('ui:exists', false, 'Missing src/ui.js');
  } else {
    record('ui:exists', true, 'src/ui.js exists');

    const uiIssues = [];
    const missingSettingRefs = REQUIRED_INNOVATION_SETTINGS.filter(
      (key) => !new RegExp(`\\b${key}\\b`).test(uiFile.codeOnly),
    );
    if (missingSettingRefs.length > 0) {
      uiIssues.push(`settings controls for: ${missingSettingRefs.join(', ')}`);
    }

    const hasHudStudio = /(?:eq-hud-studio|hud-studio|hudStudio|openHudStudio)/i.test(uiFile.code)
      && /(?:EQHUD1|layoutCode|hudCode|encodeHudLayoutCode|decodeHudLayoutCode|exportLayout|importLayout)/i.test(uiFile.code);
    if (!hasHudStudio) {
      uiIssues.push('HUD Layout Studio surface & layout code import/export');
    }

    const hasGyroCanvas = /<canvas\b[^>]{0,220}(?:gyro|eq-gyro)/i.test(uiFile.code)
      || (/<canvas\b/i.test(uiFile.code) && /\b(?:gyroVis|gyroCanvas|gyroVisualizer)\w*\b/i.test(uiFile.codeOnly));
    if (!hasGyroCanvas) {
      uiIssues.push('Live Gyro Visualizer <canvas>');
    }

    const hasCompass = /(?:eq-acoustic-compass|acoustic-compass)/i.test(uiFile.code)
      && /\b(?:setAcousticCompass|updateAcousticCompass|renderAcousticCompass|acousticCompass|compassArcs)\b/i.test(uiFile.codeOnly);
    if (!hasCompass) {
      uiIssues.push('360° Acoustic Compass HUD element & updater');
    }

    const hasPassport = /(?:eq-perf-passport|perf-passport|perfPassport|setPerfPassport)/i.test(uiFile.code);
    if (!hasPassport) {
      uiIssues.push('Match Performance Passport on Results screen');
    }

    const hasBatteryBanner = /(?:eq-battery-banner|battery-banner|batteryBanner|setBatteryStatus|lowBattery)/i.test(uiFile.code);
    if (!hasBatteryBanner) {
      uiIssues.push('Low-Battery banner');
    }

    record(
      'ui:innovations-controls-and-surfaces',
      uiIssues.length === 0,
      uiIssues.length === 0
        ? 'src/ui.js wires all 8 innovation settings, HUD Studio, Gyro Visualizer <canvas>, Acoustic Compass, Perf Passport, and Low-Battery banner'
        : `src/ui.js missing: ${uiIssues.join('; ')}`,
    );
  }

  // 9. src/i18n.js provides bilingual ZH/EN parity for all innovation UI surfaces & settings
  const i18nFile = readStripped(repoRoot, 'src/i18n.js');
  if (!i18nFile.exists) {
    record('i18n:exists', false, 'Missing src/i18n.js');
  } else {
    record('i18n:exists', true, 'src/i18n.js exists');

    const zhEntries = extractLocaleEntries(i18nFile.code, 'zh');
    const enEntries = extractLocaleEntries(i18nFile.code, 'en');
    if (!zhEntries || !enEntries) {
      record('i18n:innovations-bilingual', false, 'src/i18n.js missing parseable zh/en MESSAGES dictionaries');
    } else {
      const i18nIssues = [];
      const zhKeys = [...zhEntries.keys()];
      const enKeys = [...enEntries.keys()];
      const innovKeyRe = /(?:breathFocus|gyroStabiliz|breathHold|kineticGesture|wristFlick|peekLean|gyroPeek|tacticalSlide|sniperRelease|releaseFire|quickScope|barrelHeat|hudStudio|hudPreset|hudLayout|gyroVis|gyroCanvas|gyroVisualizer|acousticCompass|perfPassport|passport|audioProfile|lowBattery|batteryBanner|batterySave|battery\.|tacticalPing|quickPing)/i;
      const zhInnovKeys = zhKeys.filter((k) => innovKeyRe.test(k)).sort();
      const enInnovKeys = enKeys.filter((k) => innovKeyRe.test(k)).sort();

      const missingInEn = zhInnovKeys.filter((k) => !enEntries.has(k));
      const missingInZh = enInnovKeys.filter((k) => !zhEntries.has(k));
      if (missingInEn.length > 0) i18nIssues.push(`en missing keys: ${missingInEn.join(', ')}`);
      if (missingInZh.length > 0) i18nIssues.push(`zh missing keys: ${missingInZh.join(', ')}`);

      const requireCategory = (label, matcher) => {
        const matched = zhKeys.filter((k) => matcher.test(k) && enEntries.has(k));
        if (matched.length === 0) {
          i18nIssues.push(`missing bilingual ${label} key`);
          return;
        }
        for (const k of matched) {
          const zhVal = zhEntries.get(k) ?? '';
          const enVal = enEntries.get(k) ?? '';
          if (!zhVal.trim() || !HAS_HAN.test(zhVal)) {
            i18nIssues.push(`zh key "${k}" lacks Chinese text: "${zhVal}"`);
          }
          if (!enVal.trim() || HAS_CJK.test(enVal) || !/[a-z]/i.test(enVal)) {
            i18nIssues.push(`en key "${k}" must be non-empty CJK-free English: "${enVal}"`);
          }
        }
      };

      requireCategory('gyro breath-hold stabilizer', /(?:breathFocus|gyroStabiliz|breathHold)/i);
      requireCategory('kinetic wrist-flick gestures', /(?:kineticGesture|wristFlick)/i);
      requireCategory('gyro peek-lean', /(?:peekLean|gyroPeek)/i);
      requireCategory('tactical slide', /(?:tacticalSlide)/i);
      requireCategory('sniper release-to-fire', /(?:sniperRelease|releaseFire|quickScope)/i);
      requireCategory('acoustic compass', /(?:acousticCompass)/i);
      requireCategory('HUD Layout Studio', /(?:hudStudio|hudPreset|hudLayout)/i);
      requireCategory('gyro visualizer', /(?:gyroVis|gyroCanvas|gyroVisualizer)/i);
      requireCategory('perf passport', /(?:perfPassport|passport)/i);
      requireCategory('audio profile', /(?:audioProfile)/i);
      requireCategory('low-battery banner', /(?:lowBattery|batteryBanner|batterySave|battery\.)/i);
      requireCategory('tactical quick-ping', /(?:tacticalPing|quickPing)/i);

      record(
        'i18n:innovations-bilingual',
        i18nIssues.length === 0,
        i18nIssues.length === 0
          ? `src/i18n.js provides bilingual ZH/EN parity across ${zhInnovKeys.length} mobile innovation keys`
          : `src/i18n.js bilingual innovation issues: ${i18nIssues.join('; ')}`,
      );
    }
  }

  // 10. src/style.css styles all new visual surfaces (comment-stripped!)
  const styleFile = readStripped(repoRoot, 'src/style.css');
  if (!styleFile.exists) {
    record('style:exists', false, 'Missing src/style.css');
  } else {
    record('style:exists', true, 'src/style.css exists');
    const css = stripCssComments(styleFile.raw);
    const cssIssues = [];
    if (!/\.(?:eq-acoustic-compass|eq-compass-arc)\b/.test(css)) {
      cssIssues.push('Acoustic Compass CSS (.eq-acoustic-compass)');
    }
    if (!/\.(?:eq-hud-studio)\b/.test(css)) {
      cssIssues.push('HUD Layout Studio CSS (.eq-hud-studio)');
    }
    if (!/\.(?:eq-gyro-vis|eq-gyro-canvas|eq-gyro-visualizer)\b/.test(css)) {
      cssIssues.push('Gyro Visualizer CSS (.eq-gyro-vis / .eq-gyro-canvas)');
    }
    if (!/\.(?:eq-touch-fire-ring|eq-fire-ring)\b/.test(css)) {
      cssIssues.push('Fire ammo/heat ring CSS (.eq-touch-fire-ring)');
    }
    if (!/\.(?:eq-touch-cancel-ring|eq-cancel-ring|eq-touch-cancel-zone)\b/.test(css)) {
      cssIssues.push('Sniper cancel ring CSS (.eq-touch-cancel-ring)');
    }
    if (!/\.(?:eq-perf-passport|eq-passport)\b/.test(css)) {
      cssIssues.push('Match Performance Passport CSS (.eq-perf-passport)');
    }
    if (!/\.(?:eq-battery-banner|eq-low-battery)\b/.test(css)) {
      cssIssues.push('Low-Battery banner CSS (.eq-battery-banner)');
    }
    record(
      'style:innovations-css',
      cssIssues.length === 0,
      cssIssues.length === 0
        ? 'src/style.css defines rules for Acoustic Compass, HUD Studio, Gyro Visualizer, Fire/Cancel Rings, Perf Passport, and Low-Battery Banner'
        : `src/style.css missing: ${cssIssues.join('; ')}`,
    );
  }

  // 11. src/main.js wires all 12 innovations and preserves strict camera.rotation.z === 0
  const mainFile = readStripped(repoRoot, 'src/main.js');
  if (!mainFile.exists) {
    record('main:exists', false, 'Missing src/main.js');
  } else {
    record('main:exists', true, 'src/main.js exists');

    const wiringIssues = [];
    for (const sym of REQUIRED_MOBILE_INNOVATIONS_EXPORTS) {
      if (!importsSymbolFrom(mainFile.code, sym, 'mobile-innovations.js')) {
        wiringIssues.push(`import ${sym} from ./mobile-innovations.js`);
      } else if (!new RegExp(`\\b${sym}\\s*\\(`).test(mainFile.codeOnly)) {
        wiringIssues.push(`${sym}() instantiation`);
      }
    }

    if (!importsSymbolFrom(mainFile.code, 'createAcousticCompass', 'acoustic-compass.js')) {
      wiringIssues.push('import createAcousticCompass from ./acoustic-compass.js');
    } else if (!/\bcreateAcousticCompass\s*\(/.test(mainFile.codeOnly)) {
      wiringIssues.push('createAcousticCompass() instantiation');
    }

    const importsHud = ['loadHudLayout', 'saveHudLayout', 'sanitizeHudLayout', 'HUD_LAYOUT_PRESETS']
      .some((sym) => importsSymbolFrom(mainFile.code, sym, 'hud-customizer.js'));
    if (!importsHud) {
      wiringIssues.push('import HUD customizer helper from ./hud-customizer.js');
    }

    if (!importsSymbolFrom(mainFile.code, 'createPerfPassport', 'perf-passport.js')) {
      wiringIssues.push('import createPerfPassport from ./perf-passport.js');
    } else if (!/\bcreatePerfPassport\s*\(/.test(mainFile.codeOnly)) {
      wiringIssues.push('createPerfPassport() instantiation');
    }

    if (!/\bsetProfile\s*(?:\?\.\s*)?\(/.test(mainFile.codeOnly)) {
      wiringIssues.push('audio.setProfile() wiring');
    }

    const hasBatteryHook = /(?:\b(?:window|globalThis)\s*\.\s*__emberAndroidBattery\s*=|defineProperty\s*\(\s*(?:window|globalThis)\s*,\s*['"]__emberAndroidBattery['"])/.test(mainFile.code);
    if (!hasBatteryHook) {
      wiringIssues.push('window.__emberAndroidBattery hook');
    }

    if (!/\bhapticTap\s*(?:\?\.\s*)?\(/.test(mainFile.codeOnly)) {
      wiringIssues.push('hapticTap() wiring');
    }

    record(
      'main:innovations-wiring',
      wiringIssues.length === 0,
      wiringIssues.length === 0
        ? 'src/main.js wires all 12 mobile innovations (controllers, compass, HUD layout, passport, audio profile, battery hook, haptics)'
        : `src/main.js innovation wiring missing: ${wiringIssues.join('; ')}`,
    );

    const rollViolations = auditZeroCameraRoll(mainFile.codeOnly);
    record(
      'main:zero-camera-roll',
      rollViolations.length === 0,
      rollViolations.length === 0
        ? 'src/main.js strictly preserves camera.rotation.z === 0 across all pose assignments'
        : `src/main.js zero-roll comfort violations: ${rollViolations.join('; ')}`,
    );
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
  const result = checkMobileInnovationsContract(root);
  for (const check of result.checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'} [${check.id}] ${check.detail}`);
  }
  if (!result.passed) {
    console.error(`\nMobile innovations contract gate FAILED (${result.errors.length} issue${result.errors.length === 1 ? '' : 's'}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`\nMobile innovations contract gate PASSED (${result.checks.length}/${result.checks.length} checks).`);
}
