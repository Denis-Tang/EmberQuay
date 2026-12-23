import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import notes from '../src/release-notes.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };
import preview from '../desktop/preview-builder.json' with { type: 'json' };

export function checkNotes(version, entries = notes) {
  const entry = typeof version === 'string' && Object.hasOwn(entries, version) ? entries[version] : null;
  assert.ok(entry, `缺少 ${version} 的大厅更新说明：src/release-notes.json`);
  for (const lang of ['zh', 'en']) {
    const { title, items, thanks } = entry[lang] ?? {};
    const label = `${version} / ${lang}`;
    const zh = lang === 'zh';
    assert.ok(Array.isArray(items) && items.length >= 1 && items.length <= 4, `${label}: 需要 1–4 条变化`);
    for (const [text, limit] of [[title, zh ? 20 : 55], [thanks, zh ? 36 : 90], ...items.map(s => [s, zh ? 42 : 105])]) {
      assert.ok(typeof text === 'string' && text.trim() === text && [...text].length <= limit &&
        (zh ? /\p{Script=Han}/u : /[a-z]/i).test(text), `${label}: 需要本语言短句，最多 ${limit} 字符：${text}`);
      assert.doesNotMatch(text, /[<>`\r\n]|https?:|TODO|TBD|待补|占位|重构|底层|依赖升级|\b(?:IPC|API|SDK|refactor|chore|commit)\b/i, `${label}: 请改用玩家能读懂的纯文本`);
    }
    for (const item of items) {
      assert.doesNotMatch(item, /^(?:优化了?(?:游戏|用户)?体验|修复了?(?:一些|若干|已知)?问题|提升了?性能|bug fixes|performance improvements|miscellaneous improvements)[。.!！]?$/i, `${label}: 请说明玩家能感受到的具体变化`);
    }
    assert.equal(new Set(items).size, items.length, `${label}: 更新条目重复`);
    assert.match(thanks, zh ? /谢谢|感谢|祝你|欢迎|玩得开心/ : /\b(thanks|thank you|enjoy|welcome|have fun)\b/i, `${label}: 请用一句感谢或祝福收尾`);
  }
  assert.equal(entry.zh.items.length, entry.en.items.length, `${version}: 中英文条目数不同`);
  for (const [other, old] of Object.entries(entries)) {
    if (other !== version) for (const lang of ['zh', 'en']) {
      assert.notDeepEqual(entry[lang].items, old[lang].items, `${version}: 请勿原样复用 ${other} 的 ${lang} 更新内容`);
    }
  }
  return entry;
}

export function targetVersion(mode) {
  return mode === 'local-preview' ? preview.extraMetadata.version : process.env.PREVIEW_VERSION || pkg.version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const modeEq = process.argv.find(a => a.startsWith('--mode='));
  const modeIdx = process.argv.indexOf('--mode');
  const mode = modeEq ? modeEq.slice('--mode='.length) : (modeIdx >= 0 ? process.argv[modeIdx + 1] : undefined);
  const version = targetVersion(mode);
  checkNotes(version);
  console.log(`大厅更新说明通过：${version} (zh, en)`);
}
