// Component tests only. No main.js, game, real input, server or on-disk build.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { build } from 'vite';
import { MODE_IDS } from '../src/modes/registry.js';
import { launchSilent } from './silent-browser.mjs';

const all = [...new Set([...MODE_IDS, 'deathmatch', 'infection', 'arsenal', 'expedition'])];
const basic = all.filter(id => id !== 'expedition');
const primary = modes => modes.includes('expedition') ? 'expedition' : 'deathmatch';
const key = 'ember-quay.lobby-mode';
let browser, html;

before(async () => {
  // Bundle the actual CSS too, so hidden panels cannot satisfy a visible-text assertion.
  const { output } = await build({
    configFile: false, logLevel: 'error',
    plugins: [{
      name: 'lobby-component',
      resolveId(id) { if (id === 'virtual:lobby') return id; },
      load(id) {
        if (id === 'virtual:lobby') return `
          import '/src/style.css';
          export { createUI, loadPrimary } from '/src/ui.js';
          export { t, getLocale, setLocale, listTranslationKeys } from '/src/i18n.js';
          export { localizedDistrict } from '/src/districts.js';
          export { botDifficultyLabel, BOT_DIFFICULTY_IDS } from '/src/bot-gunner.js';
          export { bindingLabel, keyLabel } from '/src/controls.js';
          export { version } from '/src/release-notes.js';`;
      },
    }],
    build: {
      write: false, minify: false, cssCodeSplit: false,
      rollupOptions: {
        input: 'virtual:lobby', preserveEntrySignatures: 'strict',
        output: { format: 'iife', name: 'Lobby', inlineDynamicImports: true },
      },
    },
  });
  const css = output.find(file => file.fileName.endsWith('.css')).source;
  const js = output.find(file => file.isEntry).code;
  html = `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="app"></div>
    <script>${js.replaceAll('</script', '<\\/script')}</script>`;
  const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => path && existsSync(path));
  browser = await launchSilent({ executablePath });
});
after(async () => { await browser?.close(); });

// Each case owns a fresh origin store. Remounting reloads the document (including
// locale listeners) but keeps the same localStorage, as a player returning would.
function scenario(name, run) {
  test(name, async t => {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
    async function open(options = {}) {
      await page.goto('http://lobby.test/');
      await page.evaluate(mount, { key, ...options });
    }
    await run(open, page);
    assert.deepEqual(errors, [], 'unhandled UI errors');
  });
}

function mount({ key, saved, fault, lang = 'zh', ...options }) {
  const { createUI, getLocale, setLocale, t } = Lobby;
  setLocale(lang);
  if (saved !== undefined) localStorage.setItem(key, saved);
  const calls = { modes: [], oldStart: 0, weapons: [], joins: [], invites: 0, connects: [], maps: [], bots: [] };
  if (fault) {
    const original = Storage.prototype[fault];
    Storage.prototype[fault] = function (name, ...args) {
      if (name === key) throw new DOMException('Storage unavailable', 'SecurityError');
      return original.call(this, name, ...args);
    };
  }
  const ui = createUI(document.querySelector('#app'), {
    district: 'arcade', capabilities: { mode: 'desktop', hasDesktop: true }, ...options,
    onModeSelect: id => calls.modes.push(id),
    onStart: () => calls.oldStart++,
    onModeChange: mode => ui.setLobbyState({ mode, lanTab: 'host' }),
    onLanTabChange: lanTab => ui.setLobbyState({ lanTab }),
    onLanOpenInvite: () => calls.invites++,
    onGuestJoin: ({ name }) => calls.joins.push(name),
    onDesktopGuestConnect: ({ address }) => calls.connects.push(address),
    onPrimary: (kind, meta) => calls.weapons.push([kind, meta.fromLobby]),
    onDistrict: id => { calls.maps.push(id); ui.setDistrict(id); },
    onBotConfig: config => calls.bots.push(config),
  });
  ui.screen('start');

  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const find = selector => [...document.querySelectorAll(selector)].filter(visible);
  const tid = id => `[data-testid="${id}"]`;
  function one(selector) {
    const matches = find(selector);
    if (matches.length !== 1) throw Error(`${selector}: expected one visible entry, got ${matches.length}`);
    return matches[0];
  }
  function focus(button) {
    if (!(button instanceof HTMLButtonElement) || !visible(button) || button.matches(':disabled,[aria-disabled=true]') ||
        button.tabIndex < 0 || button.closest('[inert],[aria-hidden=true]')) {
      throw Error('Not a focusable button: ' + button.outerHTML.slice(0, 130));
    }
    button.focus({ preventScroll: true });
    if (document.activeElement !== button) throw Error('Focus failed: ' + button.innerText);
  }
  function click(button) {
    focus(button);
    button.click();
  }
  const entries = () => find('[data-eq-mode], ' + tid('lobby-primary'));
  function home() {
    const main = one(tid('lobby-primary'));
    return {
      main: main.innerText, mainId: main.dataset.eqMode,
      others: entries().filter(el => el !== main).map(el => el.dataset.eqMode),
      pressed: entries().filter(el => el.ariaPressed === 'true').map(el => el === main ? 'primary' : el.dataset.eqMode),
      starts: find(tid('mode-start')).length,
    };
  }
  Object.assign(window, { ui, calls, find, one, tid, focusButton: focus, activate: click, home, entries, t, getLocale });
}

const readHome = page => page.evaluate(() => home());
const click = (page, id) => page.evaluate(id => activate(one(tid(id))), id);
const expand = (page, id) => page.evaluate(id => activate(one(`[data-eq-mode="${id}"]`)), id);
async function started(page, ...expected) {
  const { modes, oldStart } = await page.evaluate(() => calls);
  assert.deepEqual(modes, expected, 'onModeSelect calls');
  assert.equal(oldStart, 0, 'unexpected legacy onStart');
}
async function play(page, modes, id) {
  await started(page);
  if (id === primary(modes)) {
    await click(page, 'lobby-primary');
  } else {
    await expand(page, id);
    await started(page);
    await click(page, 'mode-start');
  }
  await started(page, id);
}

describe('G6 lobby home', { concurrency: 4 }, () => {
  for (const modes of [undefined, ['deathmatch'], ['expedition'], basic, ['arsenal', 'deathmatch'], all]) {
    const ids = modes ?? MODE_IDS;
    scenario(`1/2 · ${modes?.join(', ') ?? 'registry defaults'}`, async (open, page) => {
      await open(modes ? { modes } : {});
      const { mainId, others, starts } = await readHome(page);
      const id = primary(ids);
      if (mainId !== undefined) assert.equal(mainId, id);
      assert.deepEqual(others.sort(), ids.filter(mode => mode !== id).sort());
      assert.equal(starts, 0);
      await play(page, ids, id);
    });
  }

  for (const modes of [basic, all]) {
    scenario(`3 · every path with ${primary(modes)} primary`, async (open, page) => {
      for (const id of modes) {
        await open({ modes });
        await play(page, modes, id);
      }
    });
  }

  scenario('4 · last selection survives reload, including a change of primary', async (open, page) => {
    for (const id of ['arsenal', 'expedition', 'deathmatch']) {
      await open({ modes: all });
      await play(page, all, id);
      assert.equal(await page.evaluate(k => localStorage.getItem(k), key), id);
      await open({ modes: all });
      assert.deepEqual((await readHome(page)).pressed, [id === primary(all) ? 'primary' : id]);
    }
    await open({ modes: basic });
    assert.deepEqual((await readHome(page)).pressed, ['primary']);
  });

  scenario('4 · missing, corrupt, removed and throwing storage', async (open, page) => {
    for (const options of [{}, { saved: '{"broken' }, { saved: 'expedition' },
      { saved: 'arsenal', fault: 'getItem' }, { saved: '', fault: 'setItem' }]) {
      await open({ modes: basic, ...options });
      assert.deepEqual((await readHome(page)).pressed, [], JSON.stringify(options));
      await play(page, basic, 'deathmatch');
      if (options.fault === 'setItem') {
        assert.deepEqual((await readHome(page)).pressed, []);
        await open({ modes: basic, fault: 'setItem' });
        await play(page, basic, 'infection');
      }
    }
  });
});
