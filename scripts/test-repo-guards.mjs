// Positive and negative unit tests for scripts/silent-browser.mjs and scripts/repo-guards.mjs,
// plus live repository assertions wired into CI via `npm run test:gates`.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  AGENTS_MAX_BYTES,
  checkAgentDocContracts,
  checkBrowserLaunchers,
  checkMarkdownLinks,
  checkTestWiring,
  headingSlugs,
  stripJsComments,
} from './repo-guards.mjs';
import {
  buildSilentLaunchArgs,
  launchSilent,
  pointerLockInitScript,
  virtualPointerLockInitScript,
} from './silent-browser.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const PW_PKG = 'playwright' + '-core';

function withTempRepo(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-repo-guards-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const abs = join(dir, rel);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content, 'utf8');
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function makeFakeBrowser({ cdpArgs = ['--enable-automation', '--mute-audio'], cdpError = null } = {}) {
  const state = { closed: 0, exposed: [], initScripts: [], evaluated: [] };
  const makeContext = () => {
    const exposedFns = new Map();
    return {
      exposedFns,
      async exposeFunction(name, fn) {
        state.exposed.push(name);
        exposedFns.set(name, fn);
      },
      async addInitScript(fn) {
        state.initScripts.push(fn);
      },
    };
  };
  const browser = {
    state,
    version() { return 'Chromium-test-1.0'; },
    async newBrowserCDPSession() {
      if (cdpError) throw cdpError;
      return {
        async send(method) {
          assert.equal(method, 'Browser.getBrowserCommandLine');
          return { arguments: cdpArgs };
        },
        async detach() {},
      };
    },
    async newContext() { return makeContext(); },
    async newPage() {
      const ctx = makeContext();
      return {
        context: () => ctx,
        async evaluate(fn) { state.evaluated.push(fn); },
      };
    },
    async close() { state.closed += 1; },
  };
  return browser;
}

test('silent-browser: buildSilentLaunchArgs enforces required switches and rejects bypass flags', () => {
  assert.deepEqual(buildSilentLaunchArgs([]), ['--enable-automation', '--mute-audio']);
  assert.deepEqual(
    buildSilentLaunchArgs(['--mute-audio', '--use-gl=angle']),
    ['--mute-audio', '--use-gl=angle', '--enable-automation'],
  );
  for (const bad of [['--mute-audio=false'], ['--headless=false'], ['--no-headless'], [123]]) {
    assert.throws(() => buildSilentLaunchArgs(bad), /Disallowed Chromium argument/);
  }
  assert.throws(() => buildSilentLaunchArgs('not-array'), /must be an array/);
});

test('silent-browser: launchSilent verifies CDP mute, guards newContext/newPage, and fails closed on lock attempts', async () => {
  const seen = [];
  const fake = makeFakeBrowser();
  const logs = [];
  const browser = await launchSilent(
    { executablePath: '/bin/chrome', args: ['--use-gl=angle'] },
    { launch: async opts => { seen.push(opts); return fake; }, log: msg => logs.push(msg) },
  );
  assert.equal(seen[0].headless, true);
  assert.ok(seen[0].args.includes('--mute-audio'));
  assert.ok(seen[0].args.includes('--enable-automation'));
  assert.equal(browser.version(), 'Chromium-test-1.0');
  assert.match(logs[0], /Audio isolation PASS/);

  const ctx = await browser.newContext();
  assert.ok(fake.state.exposed.includes('__emberSilentPointerLock'));
  assert.equal(fake.state.initScripts.at(-1), pointerLockInitScript);

  const page = await browser.newPage();
  assert.equal(fake.state.evaluated.at(-1), pointerLockInitScript);
  assert.equal(browser.pointerLockAttempts, 0);
  await browser.close();
  assert.equal(fake.state.closed, 1);

  // Triggering a pointer lock through the exposed callback must still close the browser and fail closed.
  const fake2 = makeFakeBrowser();
  const browser2 = await launchSilent(
    { executablePath: '/bin/chrome' },
    { launch: async () => fake2, log() {} },
  );
  const ctx2 = await browser2.newContext();
  ctx2.exposedFns.get('__emberSilentPointerLock')();
  assert.equal(browser2.pointerLockAttempts, 1);
  await assert.rejects(() => browser2.close(), /detected 1 pointer lock attempt/);
  assert.equal(fake2.state.closed, 1);
  assert.ok(page);
});

test('silent-browser: launchSilent closes browser on unmuted CDP or forbidden launch options', async () => {
  const unmuted = makeFakeBrowser({ cdpArgs: ['--enable-automation'] });
  await assert.rejects(
    () => launchSilent({ executablePath: '/bin/chrome' }, { launch: async () => unmuted, log() {} }),
    /Chromium not muted/,
  );
  assert.equal(unmuted.state.closed, 1);

  const cdpBroken = makeFakeBrowser({ cdpError: new Error('CDP failed') });
  await assert.rejects(
    () => launchSilent({ executablePath: '/bin/chrome' }, { launch: async () => cdpBroken, log() {} }),
    /CDP failed/,
  );
  assert.equal(cdpBroken.state.closed, 1);

  await assert.rejects(
    () => launchSilent({ executablePath: '/bin/chrome', headless: false }, { launch: async () => makeFakeBrowser(), log() {} }),
    /forbids headless: false/,
  );
  await assert.rejects(
    () => launchSilent({ executablePath: '/bin/chrome', ignoreDefaultArgs: ['--mute-audio'] }, { launch: async () => makeFakeBrowser(), log() {} }),
    /forbids ignoreDefaultArgs/,
  );
});

test('silent-browser: pointerLockInitScript blocks default requests and preserves host counting across caller overrides', async () => {
  let hostCount = 0;
  const ElementCtor = function Element() {};
  const sandbox = {
    Element: ElementCtor,
    Promise,
    Error,
    Object,
    __emberSilentPointerLock() { hostCount += 1; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`(${pointerLockInitScript.toString()})();`, sandbox);

  const el = new ElementCtor();
  await assert.rejects(() => el.requestPointerLock(), /pointer lock forbidden/);
  assert.equal(hostCount, 1);
  assert.equal(sandbox.__pointerLockAttempts, 1);

  // Even if a script assigns its own requestPointerLock hook (or tries to swallow it), hostCount still increments.
  let customCount = 0;
  ElementCtor.prototype.requestPointerLock = function () {
    customCount += 1;
    return 'custom';
  };
  assert.equal(el.requestPointerLock(), 'custom');
  assert.equal(customCount, 1);
  assert.equal(hostCount, 2);
});

test('repo-guards: stripJsComments removes comments without corrupting URLs or strings', () => {
  const src = [
    "const url = 'http://127.0.0.1:4173'; // trailing comment",
    '/* block comment with chromium.launch() */',
    'const ok = `https://example.com/*not-a-comment*/`;',
  ].join('\n');
  const out = stripJsComments(src);
  assert.match(out, /http:\/\/127\.0\.0\.1:4173/);
  assert.match(out, /https:\/\/example\.com\/\*not-a-comment\*\//);
  assert.doesNotMatch(out, /trailing comment/);
  assert.doesNotMatch(out, /chromium\.launch/);
});

test('repo-guards: checkBrowserLaunchers catches direct playwright-core & chromium.launch while honoring exemptions', () => {
  withTempRepo({
    'scripts/silent-browser.mjs': `import { chromium } from '${PW_PKG}'; export const x = () => chromium.launch({});`,
    'scripts/isolated-browser.mjs': `export { chromium } from '${PW_PKG}';`,
    'scripts/good-host.mjs': `import { launchSilent } from './silent-browser.mjs'; await launchSilent({});`,
    'scripts/good-isolated.mjs': `import { chromium } from './isolated-browser.mjs'; await chromium.launch({});`,
    'scripts/nested/good-nested-isolated.mjs': `import { chromium } from '../isolated-browser.mjs'; await chromium.launch({});`,
    'scripts/comment-only.mjs': `// import { chromium } from '${PW_PKG}';\n/* chromium.launch({}) */\nexport const msg = "avoid chromium.launch() directly";`,
    'scripts/bad-esm.mjs': `import { chromium } from '${PW_PKG}'; await chromium.launch({});`,
    'scripts/bad-cjs.mjs': `const { chromium } = createRequire(import.meta.url)('${PW_PKG}');`,
    'scripts/bad-dynamic.mjs': `const pw = await import('${PW_PKG}');`,
    'scripts/bad-sneaky-launch.mjs': `import { launchSilent } from './silent-browser.mjs'; await chromium.launch({});`,
    'desktop/bad-desktop.mjs': `import { chromium } from '${PW_PKG}';`,
  }, dir => {
    const violations = checkBrowserLaunchers(dir);
    assert.equal(violations.length, 5, violations.join('\n'));
    assert.ok(violations.some(v => v.startsWith('scripts/bad-esm.mjs:')));
    assert.ok(violations.some(v => v.startsWith('scripts/bad-cjs.mjs:')));
    assert.ok(violations.some(v => v.startsWith('scripts/bad-dynamic.mjs:')));
    assert.ok(violations.some(v => v.startsWith('scripts/bad-sneaky-launch.mjs:')));
    assert.ok(violations.some(v => v.startsWith('desktop/bad-desktop.mjs:')));
  });
});

test('repo-guards: checkMarkdownLinks validates paths, Unicode anchors, duplicates, special filenames, and ignores code blocks', () => {
  assert.deepEqual(
    [...headingSlugs('# 标题\n## 重复节\n## 重复节\n### `v1.4.1-preview.18` 说明\n')].sort(),
    ['v141-preview18-说明', '标题', '重复节', '重复节-1'].sort(),
  );
  withTempRepo({
    'docs/guide (v1.4.1-preview.1).md': '# 指南\n## 小节\n## 小节\n',
    'README.md': [
      '# 首页',
      '[ok file](docs/guide%20(v1.4.1-preview.1).md#小节-1)',
      '[ok external](https://example.com/missing#nope)',
      '```md',
      '[ignored in fence](does/not/exist.md#bad)',
      '```',
      'Inline `[ignored inline](also/missing.md)` text.',
      '[bad file](docs/missing.md)',
      '[bad anchor](docs/guide%20(v1.4.1-preview.1).md#不存在)',
    ].join('\n'),
  }, dir => {
    const violations = checkMarkdownLinks(dir);
    assert.equal(violations.length, 2, violations.join('\n'));
    assert.match(violations[0], /docs\/missing\.md/);
    assert.match(violations[1], /#不存在/);
  });
});

test('repo-guards: checkTestWiring catches orphaned root & nested suites and stale exemptions', () => {
  withTempRepo({
    'package.json': JSON.stringify({ scripts: { 'test:gates': 'node --test scripts/test-a.mjs' } }),
    'scripts/test-regression.mjs': "const tests = ['scripts/test-b.mjs', 'scripts/sub/test.mjs'];",
    'scripts/test-a.mjs': '',
    'scripts/test-b.mjs': '',
    'scripts/sub/test.mjs': '',
    'scripts/studio/test-exempt.mjs': '',
    'scripts/test-orphan.mjs': '',
    'scripts/deep/test-orphan-nested.mjs': '',
  }, dir => {
    const violations = checkTestWiring(dir, {
      'scripts/studio/test-exempt.mjs': 'valid exemption',
      'scripts/studio/test-deleted.mjs': 'stale exemption',
    });
    assert.equal(violations.length, 3, violations.join('\n'));
    assert.ok(violations.some(v => v.startsWith('scripts/test-orphan.mjs:')));
    assert.ok(violations.some(v => v.startsWith('scripts/deep/test-orphan-nested.mjs:')));
    assert.ok(violations.some(v => v.startsWith('scripts/studio/test-deleted.mjs:')));
  });
});

test('repo-guards: checkAgentDocContracts checks npm script existence and AGENTS.md size cap', () => {
  withTempRepo({
    'package.json': JSON.stringify({ scripts: { 'check:quick': 'echo ok' } }),
    'AGENTS.md': 'Run `npm run check:quick` and `npm run typo:cmd`.',
    '.agents/skills/demo/SKILL.md': 'Use `npm run ghost:task`.',
  }, dir => {
    const violations = checkAgentDocContracts(dir, { maxAgentsBytes: 32 });
    assert.equal(violations.length, 3, violations.join('\n'));
    assert.match(violations[0], /AGENTS\.md:.*exceeds 32-byte/);
    assert.match(violations[1], /npm run typo:cmd/);
    assert.match(violations[2], /npm run ghost:task/);
  });
});

test('repository passes browser-launcher, markdown-link, test-wiring, and agent-doc guards', () => {
  assert.deepEqual(checkBrowserLaunchers(REPO_ROOT), []);
  assert.deepEqual(checkMarkdownLinks(REPO_ROOT), []);
  assert.deepEqual(checkTestWiring(REPO_ROOT), []);
  assert.deepEqual(checkAgentDocContracts(REPO_ROOT, { maxAgentsBytes: AGENTS_MAX_BYTES }), []);
});

test('silent-browser: the virtual lock never reaches the native request and cannot be replaced', async () => {
  let native = 0;
  class FakeElement {}
  FakeElement.prototype.requestPointerLock = () => { native++; };
  class FakeDocument extends EventTarget {}
  const document = new FakeDocument(), element = new FakeElement();
  let changes = 0;
  document.addEventListener('pointerlockchange', () => { changes++; });
  vm.runInNewContext(`(${virtualPointerLockInitScript})()`, { window: {}, document, Document: FakeDocument, Element: FakeElement, Event, setTimeout, Promise });
  assert.throws(() => { 'use strict'; FakeElement.prototype.requestPointerLock = () => { native++; }; }, TypeError);
  await element.requestPointerLock({ unadjustedMovement: true });
  assert.equal(document.pointerLockElement, element);
  await new Promise(resolve => setTimeout(resolve, 5));
  document.exitPointerLock();
  assert.equal(document.pointerLockElement, null);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual([native, changes], [0, 2]);
});
