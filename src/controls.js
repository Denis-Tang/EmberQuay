import { QUALITY_IDS } from './render-budget.js';
import { DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, isBotCount, isBotDifficulty } from './bot-gunner.js';
import { isEnglish } from './i18n.js';

export const BINDING_LABELS = Object.freeze({
  forward: '向前', back: '向后', left: '向左', right: '向右',
  sprint: '疾跑', crouch: '蹲下', jump: '跳跃', reload: '换弹', scores: '查看战绩',
  rifle: '切换主武器', knife: '切换近战武器', lastWeapon: '切回上一件武器', backpack: '打开 / 关闭背包',
  inspect: '检视 / 收回',
});

export const BINDING_LABELS_EN = Object.freeze({
  forward: 'Move Forward', back: 'Move Back', left: 'Move Left', right: 'Move Right',
  sprint: 'Sprint', crouch: 'Crouch', jump: 'Jump', reload: 'Reload', scores: 'Scoreboard',
  rifle: 'Primary Weapon', knife: 'Melee Weapon', lastWeapon: 'Last Weapon', backpack: 'Loadout / Armory',
  inspect: 'Inspect / Holster',
});

export function bindingLabel(action, locale) {
  return (isEnglish(locale) ? BINDING_LABELS_EN[action] : BINDING_LABELS[action]) ?? BINDING_LABELS[action] ?? action;
}

export const DEFAULT_BINDINGS = Object.freeze({
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  sprint: 'ShiftLeft', crouch: 'KeyC', jump: 'Space', reload: 'KeyR', scores: 'Tab',
  rifle: 'Digit1', knife: 'Digit3', lastWeapon: 'KeyQ', backpack: 'KeyB',
  inspect: 'KeyF',
});

const specialKeys = new Map(Object.entries({
  Escape: 'Esc', Tab: 'Tab', Space: 'Space', Enter: 'Enter', Backspace: 'Backspace',
  ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/',
  IntlBackslash: 'Intl \\', NumpadAdd: '小键盘 +', NumpadSubtract: '小键盘 −',
  NumpadMultiply: '小键盘 ×', NumpadDivide: '小键盘 ÷', NumpadDecimal: '小键盘 .', NumpadEnter: '小键盘 Enter',
}));

const specialKeysEn = new Map(Object.entries({
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −',
  NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
}));

export function isBindingCode(code, action) {
  return typeof code === 'string' && code !== 'Escape'
    && !(action === 'backpack' && (code === 'Digit1' || code === 'Digit2'))
    && (specialKeys.has(code) || /^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code));
}

export function keyLabel(code, locale) {
  const en = isEnglish(locale);
  if (en && specialKeysEn.has(code)) return specialKeysEn.get(code);
  if (specialKeys.has(code)) return specialKeys.get(code);
  if (/^Numpad[0-9]$/.test(code)) return en ? `Num ${code.slice(-1)}` : `小键盘 ${code.slice(-1)}`;
  return code?.replace(/^(Key|Digit)/, '') ?? '';
}

const SETTINGS_KEY = 'ember-quay.settings';
const numberSetting = (value, fallback, low, high) => Number.isFinite(value)
  ? Math.max(low, Math.min(high, value)) : fallback;

export function loadSettings() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { /* Storage may be unavailable. */ }
  const bindings = Object.fromEntries(Object.entries(DEFAULT_BINDINGS).map(([action, fallback]) => {
    const code = saved?.bindings?.[action];
    return [action, isBindingCode(code, action) ? code : fallback];
  }));
  // Older settings may already use C for another action; keep those bindings intact.
  if (!saved?.bindings?.crouch && Object.entries(bindings).some(([action, code]) => action !== 'crouch' && code === bindings.crouch)) {
    bindings.crouch = ['ControlLeft', 'ControlRight', 'KeyV'].find((code) => !Object.values(bindings).includes(code)) ?? bindings.crouch;
  }
  // Adding the backpack must not reset an older layout if B is already in use.
  if (!isBindingCode(saved?.bindings?.backpack, 'backpack')) {
    const used = new Set(Object.entries(bindings).filter(([action]) => action !== 'backpack').map(([, code]) => code));
    if (used.has(bindings.backpack)) {
      bindings.backpack = [...'IVXACDEFGHJKLMNOPQRSTUWYZ'].map((letter) => `Key${letter}`).find((code) => !used.has(code));
    }
  }
  // Adding inspect must not reset an older layout if F is already in use.
  if (!isBindingCode(saved?.bindings?.inspect, 'inspect')) {
    const used = new Set(Object.entries(bindings).filter(([action]) => action !== 'inspect').map(([, code]) => code));
    if (used.has(bindings.inspect)) {
      bindings.inspect = [...'GVHTYNUJIOPXKMZACDEBLQRSW'].map((letter) => `Key${letter}`).find((code) => !used.has(code)) ?? bindings.inspect;
    }
  }
  return {
    // Older saves said 'high' for the supersampled 2K look; it now means native resolution,
    // and that look is the explicit 'ultra' choice. New players start on 'auto'.
    quality: QUALITY_IDS.includes(saved?.quality) ? saved.quality : 'auto',
    frameRate: ['full', 'half'].includes(saved?.frameRate) ? saved.frameRate : 'full',
    autoRezoom: saved?.autoRezoom !== false,
    killFxQuality: ['full', 'clean', 'off'].includes(saved?.killFxQuality) ? saved.killFxQuality : 'full',
    volume: numberSetting(saved?.volume, 0.65, 0, 1),
    sensitivity: numberSetting(saved?.sensitivity, 1, 0.3, 2.5),
    botCount: isBotCount(saved?.botCount) ? saved.botCount : DEFAULT_BOT_COUNT,
    botDifficulty: isBotDifficulty(saved?.botDifficulty) ? saved.botDifficulty : DEFAULT_BOT_DIFFICULTY,
    bindings: new Set(Object.values(bindings)).size === Object.keys(bindings).length ? bindings : { ...DEFAULT_BINDINGS },
  };
}

export function saveSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Keep using session settings. */ }
}
