import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BOT_EN_NAMES,
  SUPPORTED_LOCALES,
  defaultNickForLocale,
  displayActorName,
  displayRole,
  getLocale,
  isEnglish,
  listTranslationKeys,
  normalizeLocale,
  onLocaleChange,
  pick,
  setLocale,
  t,
  toggleLocale,
  translateServerMessage,
} from '../src/i18n.js';
import { DISTRICT_IDS, districtInfo, localizedDistrict } from '../src/districts.js';
import { BINDING_LABELS, bindingLabel, keyLabel } from '../src/controls.js';
import { BOT_DIFFICULTY_IDS, botDifficultyDesc, botDifficultyLabel } from '../src/bot-gunner.js';
import { STYLE_CATALOG, STYLE_PRESETS, localizedStyleMeta, localizedStylePresetName } from '../src/viewmodel-styles.js';
import { SCOPE_META, localizedScopeName } from '../src/scope-designs.js';
import { QUALITY_PRESETS } from '../src/render-budget.js';
import { KILL_FX_ARCHETYPES } from '../src/kill-fx.js';
import { buildKillBadgeSvg, getKillBadgeMeta } from '../src/kill-badge.js';

const HAS_CJK = /[\u4e00-\u9fff]/;

test('translation dictionaries have 100% key parity and valid English translations', () => {
  const { zh, en } = listTranslationKeys();
  assert.ok(zh.length > 200, `expected >200 translation keys, got ${zh.length}`);
  assert.deepEqual(en, zh, 'zh and en dictionaries must contain identical keys');

  for (const key of zh) {
    const zhVal = t(key, null, 'zh');
    const enVal = t(key, null, 'en');
    assert.ok(zhVal.length > 0, `zh value for ${key} must be non-empty`);
    assert.ok(enVal.length > 0, `en value for ${key} must be non-empty`);
    if (key !== 'lang.zh') {
      assert.ok(!HAS_CJK.test(enVal), `en value for "${key}" unexpectedly contains CJK: ${enVal}`);
    }
    // Verify identical placeholder variables between zh and en.
    const zhVars = [...zhVal.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    const enVars = [...enVal.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    assert.deepEqual(enVars, zhVars, `placeholder mismatch on key "${key}"`);
  }
});

test('locale switching, normalization, toggling, interpolation, and listeners work cleanly', () => {
  assert.deepEqual(SUPPORTED_LOCALES, ['zh', 'en']);
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('English'), 'en');
  assert.equal(normalizeLocale('zh-CN'), 'zh');
  assert.equal(normalizeLocale(null), 'zh');

  const seen = [];
  const off = onLocaleChange(lang => seen.push(lang));
  try {
    setLocale('zh', { persist: false, syncDesktop: false });
    assert.equal(getLocale(), 'zh');
    assert.equal(isEnglish(), false);
    assert.equal(pick('中文', 'English'), '中文');
    assert.equal(t('topbar.roomOpen', { count: 3 }), '房间开放中 · 3/4 人');

    assert.equal(toggleLocale(), 'en');
    assert.equal(getLocale(), 'en');
    assert.equal(isEnglish(), true);
    assert.equal(pick('中文', 'English'), 'English');
    assert.equal(t('topbar.roomOpen', { count: 3 }), 'Room Open · 3/4');

    assert.equal(toggleLocale(), 'zh');
    assert.deepEqual(seen, ['en', 'zh']);
  } finally {
    off();
    setLocale('zh', { persist: false, syncDesktop: false });
  }
});

test('actor names, roles, default nicknames, and server messages translate bidirectionally', () => {
  assert.equal(defaultNickForLocale('zh'), '余烬特工');
  assert.equal(defaultNickForLocale('en'), 'Ember Agent');

  assert.equal(displayActorName('你', 'zh'), '你');
  assert.equal(displayActorName('你', 'en'), 'You');
  assert.equal(displayActorName('房主', 'en'), 'Host');
  assert.equal(displayActorName('玩家#2', 'en'), 'Player#2');
  assert.equal(displayActorName('余烬特工#3', 'en'), 'Ember Agent#3');
  assert.equal(displayActorName('CustomNick', 'en'), 'CustomNick');
  for (const [zhName, enName] of Object.entries(BOT_EN_NAMES)) {
    assert.equal(displayActorName(zhName, 'zh'), zhName);
    assert.equal(displayActorName(zhName, 'en'), enName);
    assert.ok(!HAS_CJK.test(enName));
  }

  assert.equal(displayRole('房主', 'en'), 'Host');
  assert.equal(displayRole('玩家', 'en'), 'Player');
  assert.equal(displayRole('BOT', 'en'), 'BOT');
  assert.equal(displayRole('房主', 'zh'), '房主');

  const samples = [
    '房间密码错误。',
    '房主已关闭房间',
    '房主已关闭新加入。',
    '房间已满（最多 4 名真人）。',
    '192.168.1.10:4174 已被其他程序占用。可能是已经开着另一个房间，关闭后再试。',
    '192.168.1.99 不是这台电脑当前的地址，请重新选择网卡。',
    '无法开始对局：只能在大厅开始对局。',
    '地图 cyber 缺少布局版本。',
    'friends.json 已损坏，已备份并重置。',
    'room-settings.json 已损坏，已备份并重置。 friends.json 读取失败，本次使用临时数据。 无法恢复邀请，请重新选择网卡并检查端口。',
  ];
  for (const msg of samples) {
    assert.equal(translateServerMessage(msg, 'zh'), msg);
    const enMsg = translateServerMessage(msg, 'en');
    assert.notEqual(enMsg, msg, `server message not translated: ${msg}`);
    assert.ok(!HAS_CJK.test(enMsg), `translated server message still contains CJK: ${enMsg}`);
  }
});

test('shared game metadata modules return clean localized EN and original ZH fields', () => {
  for (const id of DISTRICT_IDS) {
    const raw = districtInfo(id);
    const zh = localizedDistrict(id, 'zh');
    const en = localizedDistrict(id, 'en');
    assert.equal(zh.name, raw.name);
    assert.notEqual(en.name, zh.name);
    for (const field of [en.name, en.chapter, en.radar, en.description]) {
      assert.ok(field && !HAS_CJK.test(field), `district ${id} EN field has CJK: ${field}`);
    }
  }

  for (const action of Object.keys(BINDING_LABELS)) {
    const enLabel = bindingLabel(action, 'en');
    assert.ok(enLabel && !HAS_CJK.test(enLabel), `bindingLabel(${action}) has CJK: ${enLabel}`);
  }
  assert.equal(keyLabel('ShiftLeft', 'zh'), '左 Shift');
  assert.equal(keyLabel('ShiftLeft', 'en'), 'Left Shift');
  assert.equal(keyLabel('NumpadAdd', 'en'), 'Num +');

  for (const diff of BOT_DIFFICULTY_IDS) {
    const enLabel = botDifficultyLabel(diff, 'en');
    const enDesc = botDifficultyDesc(diff, 'en');
    assert.ok(enLabel && !HAS_CJK.test(enLabel));
    assert.ok(enDesc && !HAS_CJK.test(enDesc));
  }

  for (const [cat, items] of Object.entries(STYLE_CATALOG)) {
    for (const item of items) {
      const en = localizedStyleMeta(cat, item.id, 'en');
      for (const field of [en.name, en.tag, en.desc]) {
        assert.ok(field && !HAS_CJK.test(field), `style ${cat}/${item.id} EN field has CJK: ${field}`);
      }
    }
  }
  for (const preset of STYLE_PRESETS) {
    const enName = localizedStylePresetName(preset, 'en');
    assert.ok(enName && !HAS_CJK.test(enName));
  }
  for (const styleId of Object.keys(SCOPE_META)) {
    const enName = localizedScopeName(styleId, 'en');
    assert.ok(enName && !HAS_CJK.test(enName));
  }
  for (const [id, preset] of Object.entries(QUALITY_PRESETS)) {
    assert.ok(preset.enLabel && !HAS_CJK.test(preset.enLabel), `quality preset ${id} missing enLabel`);
  }
  for (const arch of KILL_FX_ARCHETYPES) {
    assert.ok(arch.nameEn && !HAS_CJK.test(arch.nameEn));
    assert.ok(arch.skinLabelEn && !HAS_CJK.test(arch.skinLabelEn));
  }
});

test('the sidearm shares one localized identity across the loadout, armory presets and kill badge', () => {
  assert.equal(bindingLabel('pistol', 'en'), 'Sidearm (Pistol)');
  assert.match(t('bp.sidearmShortcut', { key: '2' }, 'zh'), /2/);
  assert.match(t('bp.sidearmStats', { capacity: 12, spare: 48 }, 'en'), /12-round magazine \/ 48 in reserve/);
  for (const preset of STYLE_PRESETS) {
    const skin = preset.styles.pistol;
    assert.equal(skin, preset.id);
    const meta = getKillBadgeMeta('pistol', skin);
    assert.equal(meta.weaponMeta.enHeadshotPill, 'HEADSHOT · PISTOL');
    assert.equal(meta.variant.enName, localizedStyleMeta('pistol', skin, 'en').name);
    const svg = buildKillBadgeSvg({ weapon: 'pistol', skin, headshot: true });
    assert.ok(svg.includes(`data-part="weapon-pistol-${skin}"`));
    assert.match(svg, /data-part="fx-pistol"/);
    assert.match(svg, /data-part="fx-headshot"/);
    assert.doesNotMatch(svg, /data-part="weapon-rifle-/);
  }
});

test('README.md and README.en.md exist and link to each other for language switching', () => {
  const zhReadme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const enReadme = readFileSync(new URL('../README.en.md', import.meta.url), 'utf8');
  assert.match(zhReadme, /href="README\.en\.md"/);
  assert.match(enReadme, /href="README\.md"/);
  const {version} = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(enReadme.split(/\r?\n/).includes(`## What's New in ${version}?`));
  assert.match(enReadme, /## Play with Friends/);
  assert.match(enReadme, /## Six Arenas/);
  assert.match(enReadme, /## Player Guide/);
  assert.match(enReadme, /## License & Credits/);
});

test('every static t() and data-*-i18n/aria key referenced across src/ and HTML exists in src/i18n.js', async () => {
  const { readdirSync } = await import('node:fs');
  const keySet = new Set(listTranslationKeys().zh);
  const rootUrl = new URL('../', import.meta.url);
  const srcFiles = readdirSync(new URL('src/', rootUrl))
    .filter(f => f.endsWith('.js') && f !== 'i18n.js')
    .map(f => `src/${f}`);
  const targets = [...srcFiles, 'armory.html', 'kill-demo.html'];
  const missing = [];
  for (const rel of targets) {
    const text = readFileSync(new URL(rel, rootUrl), 'utf8');
    for (const m of text.matchAll(/(?:\bt\(\s*|data-(?:arm|kd)-(?:i18n|aria)=)['"]([a-zA-Z0-9._-]+)['"]/g)) {
      if (!keySet.has(m[1])) missing.push(`${rel}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});
