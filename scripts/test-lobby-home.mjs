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
          export { version, releaseNotes } from '/src/release-notes.js';`;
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
  const calls = { modes: [], oldStart: 0, weapons: [], joins: [], invites: 0, connects: [], maps: [] };
  if (fault === 'unavailable') {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  } else if (fault) {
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
  });
  ui.screen('start');

  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const find = selector => [...document.querySelectorAll(selector)].filter(visible);
  function copy(root = document.body) {
    const texts = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement, textContent } = walker.currentNode;
      if (textContent.trim() && visible(parentElement)) texts.push(textContent.trim());
    }
    return texts;
  }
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
  // Existing controls can be found either by their old test handles or by
  // their localized label. Only the new §1.1 handles are assertions.
  function control(id, label) {
    const byId = id && find(tid(id))[0];
    if (byId) return byId;
    const match = find('button').find(el => [el.innerText, el.ariaLabel, el.title]
      .some(text => text && (label instanceof RegExp ? label.test(text) : text.includes(label))));
    if (!match) throw Error('Missing control: ' + (id || label));
    return match;
  }
  function press(code) {
    const key = ({ Digit1: '1', Digit2: '2', KeyB: 'b', Space: ' ' })[code] ?? code;
    const target = document.activeElement;
    const send = type => target.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
    // Synthetic key events have no browser default action. Model only native
    // button activation, respecting cancellation by the actual key handlers.
    const down = send('keydown');
    if (down && code === 'Enter' && target instanceof HTMLButtonElement) target.click();
    const up = send('keyup');
    if (down && up && code === 'Space' && target instanceof HTMLButtonElement) target.click();
  }
  // Walk the component's tab stops without sending trusted keyboard input.
  function tabTo(button) {
    const stops = find('button, input, select, textarea, a[href], [tabindex]')
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]'))
      .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
    if (!stops.includes(button)) throw Error('Not a tab stop: ' + button.innerText);
    for (let i = 0; document.activeElement !== button && i <= stops.length; i++) {
      const from = document.activeElement;
      const event = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true });
      if (from.dispatchEvent(event) && document.activeElement === from) {
        stops[(stops.indexOf(from) + 1) % stops.length].focus({ preventScroll: true });
      }
      document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', code: 'Tab', bubbles: true }));
    }
    if (document.activeElement !== button) throw Error('Tab did not reach ' + button.innerText);
    focus(button);
  }
  function switchTo(lang) {
    click(control('lang-' + lang, lang === 'en' ? /^(EN|English)$/i : /中文|^ZH$/i));
    if (getLocale() !== lang) throw Error('Locale did not change to ' + lang);
  }
  const entries = () => find('[data-eq-mode], ' + tid('lobby-primary'));
  function home() {
    const main = one(tid('lobby-primary'));
    return {
      main: copy(main).join(' '), mainId: main.dataset.eqMode,
      others: entries().filter(el => el !== main).map(el => el.dataset.eqMode),
      pressed: entries().filter(el => el.ariaPressed === 'true').map(el => el === main ? 'primary' : el.dataset.eqMode),
      starts: find(tid('mode-start')).length,
    };
  }
  Object.assign(window, { ui, calls, find, one, tid, focusButton: focus, activate: click, home, entries,
    t, control, press, switchTo, copy, tabTo });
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

// Compare rendered copy with the dictionaries, never with the mock-up.
// Test both directions: an English fallback to Chinese can otherwise look valid.
async function checkCopy(page, ids, lang) {
  const { words, titles, keys, dict, attributes } = await page.evaluate(() => {
    const keys = Lobby.listTranslationKeys();
    const dict = Object.fromEntries(keys.zh.concat(keys.en).filter(k => k.startsWith('lobby.') || k === 'lang.zh')
      .map(k => [k, t(k)]));
    const titles = Object.fromEntries(entries().map(el => [
      el.dataset.testid === 'lobby-primary' ? 'primary' : el.dataset.eqMode,
      [copy(el).join(' '), el.ariaLabel, el.ariaLabelledByElements?.map(n => n.innerText).join(' ')].join(' '),
    ]));
    const attributes = find('[aria-label],[title],[placeholder],[alt]')
      .flatMap(el => [el.ariaLabel, el.title, el.placeholder, el.alt]).filter(Boolean);
    const controls = [...find(tid('lobby-friends')), control('open-settings', t('topbar.settings')),
      control('open-backpack', t('topbar.loadout')), control('open-release-notes', t('updates.entry'))];
    for (const button of controls) {
      if (!copy(button).length && !button.ariaLabel && !button.title && !button.ariaLabelledByElements?.length) {
        throw Error('Unnamed lobby control: ' + button.outerHTML.slice(0, 100));
      }
    }
    return { words: copy(), titles, keys, dict, attributes };
  });
  const compact = text => text.replace(/\s+/g, '').toLowerCase();
  const body = compact(words.join(' '));
  const labels = [...words, ...attributes];
  const full = compact(labels.join(' '));
  const main = primary(ids);
  const tagline = main === 'expedition' ? 'lobby.tagline' : 'lobby.tagline.basic';
  const required = [tagline, ...ids.flatMap(id => ['title', 'line'].map(part => `lobby.mode.${id}.${part}`))];
  for (const k of required) {
    assert.ok(keys[lang].includes(k), `missing ${lang}: ${k}`);
    assert.match(dict[k], lang === 'zh' ? /\p{Script=Han}/u : /[a-z]/i, k);
    assert.ok(body.includes(compact(dict[k])), `not visible: ${lang} ${k}`);
  }
  assert.equal(await page.evaluate(() => find(tid('lobby-friends')).length), 1);
  for (const id of ids) {
    const name = dict[`lobby.mode.${id}.title`];
    const label = titles[id === main ? 'primary' : id];
    assert.ok(label?.trim(), 'unnamed entry: ' + id);
    // Titles may also sit beside the buttons. Catch a different mode on a named entry.
    if (!compact(label).includes(compact(name))) {
      for (const other of ids.filter(other => other !== id)) {
        assert.ok(!compact(label).includes(compact(dict[`lobby.mode.${other}.title`])), 'wrong entry: ' + id);
      }
    }
  }
  const absent = all.filter(id => !ids.includes(id)).flatMap(id =>
    [`lobby.mode.${id}.title`, `lobby.mode.${id}.line`]);
  if (main !== 'expedition') absent.push('lobby.tagline');
  for (const k of absent) {
    if (dict[k]) assert.ok(!full.includes(compact(dict[k])), 'advertising unavailable content: ' + k);
  }
  checkLabels(labels, lang, dict['lang.zh']);
  return labels;
}

function checkLabels(labels, lang, chineseOption) {
  for (const text of labels) {
    assert.doesNotMatch(text, /\b(?:lobby|mode|solo|topbar|updates|settings|lang|bot)\.[\w.-]+|\{\w+\}|\b(?:undefined|null|NaN)\b/);
    if (lang === 'en' && ![chineseOption, '中文'].includes(text)) assert.doesNotMatch(text, /\p{Script=Han}/u);
    for (const token of text.split(/[^A-Za-z0-9_-]+/)) assert.ok(!all.includes(token), 'raw mode id in ' + text);
  }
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

  for (const lang of ['zh', 'en']) {
    scenario(`2 · resume and invalid stations (${lang})`, async (open, page) => {
      async function label(modes, resume) {
        await open({ modes, resume, lang });
        return (await readHome(page)).main;
      }
      const fresh = await label(all, null);
      for (const station of [0, -2, 1.5, NaN, '3', Infinity, undefined]) {
        assert.equal(await label(all, { station }), fresh, 'invalid station ' + station);
      }
      for (const station of [1, 4]) {
        const resumed = await label(all, { station });
        assert.ok(resumed.match(/\d+/g)?.includes(String(station)), resumed);
        // Require a changed localized action in addition to the changing station number.
        const action = resumed.replace(/(?:第\s*)?\d+\s*站|\b(?:station|stage|stop)\s*#?\d+\b/gi, '');
        const extra = action.match(lang === 'zh' ? /\p{Script=Han}/gu : /[a-z]+/gi) ?? [];
        assert.ok(extra.some(word => !fresh.toLowerCase().includes(word.toLowerCase())), resumed);
        await page.evaluate(next => switchTo(next), lang === 'zh' ? 'en' : 'zh');
        const toggled = (await readHome(page)).main;
        assert.notEqual(toggled, resumed);
        assert.ok(toggled.match(/\d+/g)?.includes(String(station)), toggled);
        assert.doesNotMatch(toggled, /lobby\.|\{\w+\}/);
        if (lang === 'zh') assert.doesNotMatch(toggled, /\p{Script=Han}/u);
        else assert.match(toggled, /\p{Script=Han}/u);
        await play(page, all, 'expedition');
      }
      assert.equal(await label(basic, { station: 4 }), await label(basic, null));
    });
  }

  for (const modes of [undefined, all, basic, ['deathmatch'], ['expedition'], ['deathmatch', 'expedition']]) {
    scenario(`1/6 · localized home and immediate toggle: ${modes?.join(', ') ?? 'defaults'}`, async (open, page) => {
      const ids = modes ?? MODE_IDS;
      await open(modes ? { modes } : {});
      const zh = await checkCopy(page, ids, 'zh');
      await page.evaluate(() => switchTo('en'));
      const en = await checkCopy(page, ids, 'en');
      for (const label of en) {
        if (/[a-z]{3}/.test(label) && !['English', 'Ember Quay'].includes(label)) {
          assert.ok(!zh.includes(label), 'unchanged English copy: ' + label);
        }
      }
      await page.evaluate(() => switchTo('zh'));
      assert.deepEqual((await checkCopy(page, ids, 'zh')).sort(), zh.sort());
      await play(page, ids, primary(ids));
    });
  }

  for (const mode of basic) {
    scenario(`3 · map, bot count and difficulty for ${mode}`, async (open, page) => {
      await open({ modes: all });
      await expand(page, mode);
      for (const lang of ['zh', 'en']) {
        const { labels, action, chinese } = await page.evaluate(lang => {
          Lobby.setLocale(lang);
          const start = one(tid('mode-start'));
          return { labels: copy(), action: copy(start).join(' ') || start.ariaLabel, chinese: t('lang.zh') };
        }, lang);
        checkLabels(labels, lang, chinese);
        assert.match(action, lang === 'zh' ? /\p{Script=Han}/u : /[a-z]/i);
      }
      // 生化感染固定 10 人，不提供调了也没用的人数。
      const fixedCast = mode === 'infection';
      assert.equal(await page.locator('[data-testid="solo-bot-dec"]').isVisible(), !fixedCast);
      const result = await page.evaluate(fixedCast => {
        const { botCount, botDifficulty } = ui.settings;
        const other = Lobby.BOT_DIFFICULTY_IDS.find(id => id !== botDifficulty);
        activate(control(null, Lobby.localizedDistrict('harbor').name));
        if (!fixedCast) activate(control('solo-bot-dec', t('bot.decAria')));
        activate(control('solo-bot-diff-' + other, Lobby.botDifficultyLabel(other)));
        return { maps: calls.maps, botCount, other, count: ui.settings.botCount, difficulty: ui.settings.botDifficulty };
      }, fixedCast);
      assert.deepEqual(result.maps, ['harbor']);
      assert.equal(result.count, result.botCount - (fixedCast ? 0 : 1));
      assert.equal(result.difficulty, result.other);
      await started(page);
      await click(page, 'mode-start');
      await started(page, mode);
      await open({ modes: all });
      assert.deepEqual(await page.evaluate(() => [ui.settings.botCount, ui.settings.botDifficulty]),
        [result.count, result.other]);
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
      { fault: 'unavailable' }, { saved: 'arsenal', fault: 'getItem' }, { saved: '', fault: 'setItem' }]) {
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

  scenario('5 · web invitation opens the join form directly', async (open, page) => {
    await open({ guestMode: true, capabilities: { mode: 'web-only', hasDesktop: false } });
    const joins = await page.evaluate(() => {
      ui.setLobbyState({ sessionStatus: { connection: 'open',
        summary: { map: 'harbor', phase: 'menu', humans: 1, maxPlayers: 4, accepting: true, joinable: true } } });
      if (entries().length) throw Error('Solo entries on invitation screen');
      const name = find(tid('lan-name'))[0] ?? one('input[autocomplete=nickname]');
      name.value = 'Harbor';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      activate(control('lan-join', t('guest.joinMatch')));
      return calls.joins;
    });
    assert.deepEqual(joins, ['Harbor']);
    await started(page);
  });

  scenario('5 · friends opens LAN hosting and joining, never starts solo', async (open, page) => {
    await open({ modes: all });
    await click(page, 'lobby-friends');
    const invite = 'http://192.168.1.42:9000/?lan=1';
    await page.evaluate(url => {
      activate(control('lan-open-invite', t('lan.openInvite')));
      activate(control('lan-tab-join', t('lan.tabJoin')));
      const field = find(tid('dg-invite'))[0] ?? find('input').find(el => el.placeholder === t('dg.addrPlaceholder'));
      field.value = url;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      activate(control('dg-connect', t('dg.connect')));
    }, invite);
    const { invites, connects } = await page.evaluate(() => calls);
    assert.equal(invites, 1);
    assert.deepEqual(connects, [invite]);
    await started(page);
  });

  scenario('5 · version and updates opens the shipped notes', async (open, page) => {
    await open();
    assert.ok(await page.evaluate(() => {
      const notes = Lobby.releaseNotes[Lobby.getLocale()];
      const before = copy();
      activate(control('open-release-notes', t('updates.entry')));
      const after = copy().join(' ');
      return !before.includes(notes.title) && [Lobby.version, notes.title, ...notes.items].every(s => after.includes(s));
    }));
    await started(page);
  });

  scenario('5/7 · equipment selection, saved weapon and existing shortcuts', async (open, page) => {
    await open();
    const weapons = await page.evaluate(() => {
      const pack = () => control('open-backpack', t('topbar.loadout'));
      activate(pack());
      activate(control('backpack-sniper', t('weapon.sniper.name')));
      if (ui.primary !== 'sniper' || Lobby.loadPrimary() !== 'sniper') throw Error('Sniper not saved');
      press('Digit1');
      press('Digit2');
      for (const code of ['Escape', 'KeyB']) {
        press(code);
        if (find(tid('backpack-sniper')).length) throw Error(code + ' did not close loadout');
        if (code === 'Escape') activate(pack());
      }
      return calls.weapons;
    });
    assert.deepEqual(weapons, [['sniper', true], ['rifle', true], ['sniper', true]]);
    await started(page);
  });

  scenario('5/8 · settings, Escape, and the key bindings themselves', async (open, page) => {
    await open();
    assert.ok(await page.evaluate(() => {
      const settings = () => activate(control('open-settings', t('topbar.settings')));
      settings();
      if (!document.body.innerText.includes(t('settings.title'))) throw Error('Settings did not open');
      press('Escape');
      if (document.body.innerText.includes(t('settings.title'))) throw Error('Settings did not close');
      settings();
      activate(control(null, t('settings.editBindings')));
      const text = document.body.innerText;
      return ['forward', 'reload', 'jump'].every(action =>
        text.includes(Lobby.bindingLabel(action)) && text.includes(Lobby.keyLabel(ui.settings.bindings[action])));
    }), 'missing actions or assigned keys');
    await started(page);
  });

  scenario('7 · keyboard activation from home through every mode and friends', async (open, page) => {
    for (const id of [...all, 'friends']) {
      await open({ modes: all });
      await page.evaluate(id => {
        for (const button of find('button')) focusButton(button);
        document.activeElement.blur();
        tabTo(one(id === 'friends' ? tid('lobby-friends') :
          id === 'expedition' ? tid('lobby-primary') : `[data-eq-mode="${id}"]`));
        press('Enter');
        if (id === 'friends') {
          tabTo(control('lan-open-invite', t('lan.openInvite')));
        } else if (id !== 'expedition') {
          if (calls.modes.length) throw Error('Premature keyboard start');
          tabTo(one(tid('mode-start')));
          press('Space');
        }
      }, id);
      await started(page, ...(id === 'friends' ? [] : [id]));
    }
  });

  scenario('8 · no key instructions on either home screen', async (open, page) => {
    for (const lang of ['zh', 'en']) {
      await open({ lang });
      const hints = await page.evaluate(() => {
        const text = copy().join(' ');
        return [...find('kbd').map(el => el.innerText),
          ...['strip.allControls', 'settings.editBindings', 'bind.title', 'hud.lmb', 'hud.rmb']
            .map(k => t(k)).filter(hint => text.includes(hint)),
          ...text.match(/W\s*A\s*S\s*D|\b(?:F11|Esc|Space|Shift|Ctrl|LMB|RMB)\b/gi) ?? []];
      });
      assert.deepEqual(hints, []);
    }
  });
});
