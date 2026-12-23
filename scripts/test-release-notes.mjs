import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNotes, targetVersion } from './gate-release-notes.mjs';
import entries from '../src/release-notes.json' with { type: 'json' };

const version = targetVersion('local-preview');
test('local preview has its own bilingual notes; unknown versions cannot fall back', () => {
  assert.equal(checkNotes(version), entries[version]);
  assert.throws(() => checkNotes('99.0.0-preview.999'), /缺少/);
});
for (const [name, change] of [
  ['missing translation', n => delete n.en],
  ['no player-facing change', n => n.zh.items = []],
  ['wall of text', n => n.zh.items[0] = '字'.repeat(43)],
  ['technical jargon', n => n.zh.items[0] = '重构 IPC'],
  ['placeholder', n => n.en.title = 'TODO'],
  ['vague summary', n => n.zh.items[0] = '优化了游戏体验。'],
  ['cold sign-off', n => n.zh.thanks = '更新结束。'],
  ['repeated bullet', n => n.zh.items.push(n.zh.items[0])],
  ['missing bullet', n => n.en.items.pop()],
]) test(`reject ${name}`, () => {
  const entry = structuredClone(entries[version]);
  change(entry);
  assert.throws(() => checkNotes(version, { [version]: entry }), assert.AssertionError);
});
test('a new version cannot just reuse the previous changes', () => {
  assert.throws(() => checkNotes(version, { ...entries, previous: entries[version] }), /原样复用/);
});
test('prototype property names cannot bypass missing-version check', () => {
  for (const key of ['toString', 'constructor', '__proto__', 'valueOf']) {
    assert.throws(() => checkNotes(key), /缺少/);
  }
});
