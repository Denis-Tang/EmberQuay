import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DISTRICT_IDS } from '../src/districts.js';
import { stripJsComments } from './repo-guards.mjs';
import {
  DOWN_BUCKETS,
  INFECTION_SLOTS,
  PERK_IDS,
  STATION_IDS,
  STORY,
  downBucket,
  formatStory,
  pickFrom,
  pickStory,
} from '../src/run/story.js';

const EXPECTED_PERK_IDS = [
  'weakpoint', 'shell-return', 'steady-breath', 'first-round', 'pierce', 'one-line',
  'extended-mag', 'quick-hands', 'spray-control', 'last-rounds', 'rapid-fire', 'no-ceasefire',
  'thick-shield', 'fast-charge', 'shield-break', 'first-aid', 'hold-ground', 'last-breath',
  'light-step', 'quick-draw', 'sidearm-relay', 'close-quarters', 'blade-guard', 'shadow-step',
];

const EXPECTED_INFECTION_SLOTS = ['start', 'firstTurn', 'lastSurvivor', 'dawn', 'overrun'];
const EXPECTED_DOWN_BUCKETS = ['early', 'middle', 'late'];

const CLICHE_ZH = /(?:不是[^。！？\n]{1,20}而是|并非[^。！？\n]{1,20}而是)/;
const PLACEHOLDER = /\b(?:TODO|TBD|FIXME|XXX)\b/i;

function zhLength(text) {
  return Array.from(text).length;
}

function collectEntries(story) {
  const rows = [];
  const push = (path, entry, maxZh) => rows.push({ path, entry, maxZh });

  story.intro.forEach((entry, i) => push(`intro.${i + 1}`, entry, 60));
  for (const id of Object.keys(story.station)) {
    story.station[id].forEach((entry, i) => push(`station.${id}[${i}]`, entry, 24));
  }
  story.elite.forEach((entry, i) => push(`elite[${i}]`, entry, 20));
  story.boss.forEach((phase, p) => {
    phase.forEach((entry, i) => push(`boss.${p + 1}[${i}]`, entry, 20));
  });
  for (const bucket of Object.keys(story.down)) {
    story.down[bucket].forEach((entry, i) => push(`down.${bucket}[${i}]`, entry, 40));
  }
  push('clear.first', story.clear.first, 80);
  story.clear.repeat.forEach((entry, i) => push(`clear.repeat[${i}]`, entry, 80));
  for (const id of Object.keys(story.unlock)) {
    push(`unlock.${id}`, story.unlock[id], 30);
  }
  story.heat.forEach((entry, i) => push(`heat.${i + 1}`, entry, 40));
  for (const slot of Object.keys(story.infection)) {
    story.infection[slot].forEach((entry, i) => push(`infection.${slot}[${i}]`, entry, 24));
  }
  return rows;
}

test('STORY covers every required section, district, perk ID, and minimum count', () => {
  assert.deepEqual(
    Object.keys(STORY).sort(),
    ['boss', 'clear', 'down', 'elite', 'heat', 'infection', 'intro', 'station', 'unlock'],
  );

  // intro: 3 paragraphs (60 chars x 3)
  assert.ok(Array.isArray(STORY.intro));
  assert.equal(STORY.intro.length, 3);

  // station: exact 6 districts from src/districts.js, >= 4 lines each
  assert.deepEqual([...STATION_IDS].sort(), [...DISTRICT_IDS].sort());
  assert.deepEqual(Object.keys(STORY.station).sort(), [...DISTRICT_IDS].sort());
  for (const id of DISTRICT_IDS) {
    assert.ok(Array.isArray(STORY.station[id]), `station.${id} must be an array`);
    assert.ok(STORY.station[id].length >= 4, `station.${id} needs >= 4 lines`);
  }

  // elite & boss (3 phases): >= 3 lines each
  assert.ok(Array.isArray(STORY.elite) && STORY.elite.length >= 3);
  assert.ok(Array.isArray(STORY.boss) && STORY.boss.length === 3);
  STORY.boss.forEach((phase, i) => {
    assert.ok(Array.isArray(phase) && phase.length >= 3, `boss.${i + 1} needs >= 3 lines`);
  });

  // down: early/middle/late grouped, >= 12 total
  assert.deepEqual([...DOWN_BUCKETS], EXPECTED_DOWN_BUCKETS);
  assert.deepEqual(Object.keys(STORY.down).sort(), [...EXPECTED_DOWN_BUCKETS].sort());
  let downTotal = 0;
  for (const bucket of EXPECTED_DOWN_BUCKETS) {
    assert.ok(Array.isArray(STORY.down[bucket]) && STORY.down[bucket].length >= 3, `down.${bucket} needs >= 3 lines`);
    downTotal += STORY.down[bucket].length;
  }
  assert.ok(downTotal >= 12, `down total ${downTotal} must be >= 12`);

  // clear: dedicated first line + repeat pool, >= 4 total
  assert.deepEqual(Object.keys(STORY.clear).sort(), ['first', 'repeat']);
  assert.equal(typeof STORY.clear.first, 'object');
  assert.ok(!Array.isArray(STORY.clear.first));
  assert.ok(Array.isArray(STORY.clear.repeat) && STORY.clear.repeat.length >= 3);
  assert.ok(1 + STORY.clear.repeat.length >= 4);

  // unlock: exact 24 specified perk IDs
  assert.deepEqual([...PERK_IDS], EXPECTED_PERK_IDS);
  assert.deepEqual(Object.keys(STORY.unlock).sort(), [...EXPECTED_PERK_IDS].sort());

  // heat: exact 8 tiers
  assert.ok(Array.isArray(STORY.heat));
  assert.equal(STORY.heat.length, 8);

  // infection: exact 5 slots, >= 3 lines each
  assert.deepEqual([...INFECTION_SLOTS], EXPECTED_INFECTION_SLOTS);
  assert.deepEqual(Object.keys(STORY.infection).sort(), [...EXPECTED_INFECTION_SLOTS].sort());
  for (const slot of EXPECTED_INFECTION_SLOTS) {
    assert.ok(Array.isArray(STORY.infection[slot]) && STORY.infection[slot].length >= 3, `infection.${slot} needs >= 3 lines`);
  }
});

test('every story entry is bilingual, non-empty, within Chinese character caps, and free of duplicates or cliches', () => {
  const rows = collectEntries(STORY);
  assert.ok(rows.length > 0);

  const seenZh = new Map();
  const seenEn = new Map();

  for (const { path, entry, maxZh } of rows) {
    assert.ok(entry && typeof entry === 'object' && !Array.isArray(entry), `${path} must be an object`);
    assert.deepEqual(Object.keys(entry).sort(), ['en', 'zh'], `${path} must have exact { zh, en } keys`);

    for (const lang of ['zh', 'en']) {
      const value = entry[lang];
      assert.equal(typeof value, 'string', `${path}.${lang} must be a string`);
      assert.ok(value.trim().length > 0, `${path}.${lang} must not be empty`);
      assert.equal(value, value.trim(), `${path}.${lang} must not have leading/trailing whitespace`);
      assert.doesNotMatch(value, PLACEHOLDER, `${path}.${lang} must not contain placeholders`);
    }

    assert.match(entry.zh, /[\u4e00-\u9fff]/, `${path}.zh must contain Chinese characters`);
    assert.match(entry.en, /[A-Za-z]/, `${path}.en must contain English letters`);
    assert.doesNotMatch(entry.zh, CLICHE_ZH, `${path}.zh must avoid formulaic cliches`);

    const len = zhLength(entry.zh);
    assert.ok(len <= maxZh, `${path}.zh is ${len} chars, exceeds limit ${maxZh}: ${entry.zh}`);

    const normZh = entry.zh.replace(/\s+/g, '');
    assert.ok(!seenZh.has(normZh), `duplicate zh at ${path} and ${seenZh.get(normZh)}: ${entry.zh}`);
    seenZh.set(normZh, path);

    const normEn = entry.en.toLowerCase().replace(/\s+/g, ' ');
    assert.ok(!seenEn.has(normEn), `duplicate en at ${path} and ${seenEn.get(normEn)}: ${entry.en}`);
    seenEn.set(normEn, path);
  }
});

test('story module is pure, frozen, avoids Math.random, and selects deterministically from external rolls', (t) => {
  const source = stripJsComments(readFileSync(fileURLToPath(new URL('../src/run/story.js', import.meta.url)), 'utf8'));
  assert.doesNotMatch(source, /\bMath\.random\b/, 'story.js must not call Math.random');

  const originalRandom = Math.random;
  Math.random = () => { throw new Error('Math.random must never be called'); };
  t.after(() => { Math.random = originalRandom; });

  assert.ok(Object.isFrozen(STORY));
  assert.ok(Object.isFrozen(STORY.station.harbor));
  assert.ok(Object.isFrozen(STORY.station.harbor[0]));
  assert.throws(() => { STORY.elite[0].zh = 'tampered'; }, TypeError);

  // Deterministic and full pool coverage across all multi-line slots
  const poolSlots = [
    ['elite', STORY.elite],
    ...DISTRICT_IDS.map(id => [`station.${id}`, STORY.station[id]]),
    ...STORY.boss.map((list, i) => [`boss.${i + 1}`, list]),
    ...EXPECTED_DOWN_BUCKETS.map(bucket => [`down.${bucket}`, STORY.down[bucket]]),
    ['clear.repeat', STORY.clear.repeat],
    ...EXPECTED_INFECTION_SLOTS.map(slot => [`infection.${slot}`, STORY.infection[slot]]),
  ];

  for (const [slot, list] of poolSlots) {
    assert.equal(pickStory(slot, 0), list[0], `${slot} at roll 0`);
    assert.equal(pickStory(slot, 1), list.at(-1), `${slot} at roll 1`);
    const hits = new Set();
    for (let i = 0; i < list.length; i++) {
      const roll = (i + 0.5) / list.length;
      const first = pickStory(slot, roll);
      const second = pickStory(slot, roll);
      assert.equal(first, second, `${slot} must be deterministic for roll ${roll}`);
      hits.add(first);
    }
    assert.equal(hits.size, list.length, `${slot} rolls should cover every line`);
  }

  // Single-entry and structured slots
  const intro = pickStory('intro', 0.25);
  assert.deepEqual(intro, STORY.intro);
  assert.notEqual(intro, STORY.intro, 'intro returns a fresh shallow copy');
  assert.equal(pickStory('intro.1', 0), STORY.intro[0]);
  assert.equal(pickStory('intro.3', 0), STORY.intro[2]);
  assert.equal(pickStory('clear.first', 0.5), STORY.clear.first);
  for (const id of EXPECTED_PERK_IDS) {
    assert.equal(pickStory(`unlock.${id}`, 0.5), STORY.unlock[id]);
  }
  for (let tier = 1; tier <= 8; tier++) {
    assert.equal(pickStory(`heat.${tier}`, 0.5), STORY.heat[tier - 1]);
  }

  // Localization helper and downBucket mapping
  assert.equal(formatStory(STORY.clear.first, 'zh'), STORY.clear.first.zh);
  assert.equal(formatStory(STORY.clear.first, 'en'), STORY.clear.first.en);
  assert.equal(formatStory(STORY.clear.first, 'en-US'), STORY.clear.first.en);
  assert.deepEqual(formatStory(pickStory('intro'), 'en'), STORY.intro.map(p => p.en));
  assert.equal(formatStory(null, 'zh'), null);

  // Boundary check: 1-3 early, 4-5 middle, 6 late (explicitly covering 3/4 and 5/6 edges)
  assert.equal(downBucket(1), 'early');
  assert.equal(downBucket(2), 'early');
  assert.equal(downBucket(3), 'early');
  assert.equal(downBucket(4), 'middle');
  assert.equal(downBucket(5), 'middle');
  assert.equal(downBucket(6), 'late');
  assert.equal(downBucket(Number.NaN), 'early');

  // Invalid rolls and unknown / prototype-polluting slots
  for (const badRoll of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, '0.5']) {
    assert.throws(() => pickStory('elite', badRoll), RangeError);
    assert.throws(() => pickFrom(STORY.elite, badRoll), RangeError);
  }
  assert.equal(pickFrom([], 0), null);

  for (const badSlot of [
    '', 'unknown', 'station.unknown', 'station.__proto__', 'station.constructor',
    'unlock.toString', 'unlock.constructor', 'down.valueOf', 'infection.__proto__',
    'boss.0', 'boss.4', 'boss.1.5', 'heat.0', 'heat.9', 'intro.0', 'intro.4', 'clear.second',
  ]) {
    assert.equal(pickStory(badSlot, 0.5), null, `invalid slot ${badSlot} must return null`);
  }
});
