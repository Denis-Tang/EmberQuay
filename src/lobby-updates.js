import './desktop.css';
import { getLocale, onLocaleChange, t, translateServerMessage } from './i18n.js';
import { releaseNotes, version } from './release-notes.js';

const icon = `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M10 9.5v4.2m0-7.5v.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export function lobbyUpdatesButton(guest = false) {
  return `<button type="button" class="eq-top-btn" data-open-lobby-updates data-testid="${guest ? 'guest-release-notes' : 'open-release-notes'}" aria-haspopup="dialog" aria-controls="eq-lobby-updates"${guest ? '' : ' hidden'}>
    ${icon}<span>${t('updates.entry')}</span>${guest ? '' : '<i class="eq-dot-amber" data-update-badge aria-hidden="true" hidden></i>'}
  </button>`;
}

export function createLobbyUpdates(shell, api) {
  const entry = shell.querySelector('[data-testid="open-release-notes"]');
  const badge = entry.querySelector('[data-update-badge]');
  const dialog = document.createElement('dialog');
  dialog.id = 'eq-lobby-updates';
  dialog.className = 'eq-binding-dialog eq-glass';
  dialog.dataset.testid = 'release-notes-dialog';
  dialog.setAttribute('aria-labelledby', 'eq-lobby-updates-title');
  dialog.innerHTML = `
    <header class="eq-updates-header">
      <div><span class="eq-eyebrow" data-update="version"></span><h2 id="eq-lobby-updates-title"></h2></div>
      <button type="button" class="eq-config-button" data-update="close" autofocus></button>
    </header>
    <div class="eq-binding-body eq-updates-body">
      <ul data-update="items"></ul>
      <p class="eq-updates-thanks" data-update="thanks"></p>
      <section class="eq-updates-controls" aria-labelledby="eq-update-controls-title"${api ? '' : ' hidden'}>
        <h3 id="eq-update-controls-title" data-update="desktop"></h3>
        <div class="eq-updates-actions">
          <button type="button" class="eq-config-button" data-update="check" data-testid="update-check"></button>
          <button type="button" class="eq-config-button" data-update="download" data-testid="update-download" hidden></button>
          <button type="button" class="eq-config-button" data-update="install" data-testid="update-install" hidden></button>
        </div>
        <p data-update="status" data-testid="update-status" role="status"></p>
        <div data-update="preference" hidden>
          <label class="eq-updates-switch">
            <input type="checkbox" role="switch" data-update="automatic" data-testid="update-automatic" aria-describedby="eq-automatic-update-help">
            <span data-update="automaticLabel"></span>
          </label>
          <p id="eq-automatic-update-help" data-update="automaticHelp"></p>
        </div>
        <p class="eq-inline-error" data-update="failure" role="alert" hidden></p>
      </section>
    </div>`;
  shell.append(dialog);

  const field = name => dialog.querySelector(`[data-update="${name}"]`);
  const status = field('status');
  const check = field('check');
  const download = field('download');
  const install = field('install');
  const automatic = field('automatic');
  const preference = field('preference');
  const failureText = field('failure');
  let update;
  let pending = '';
  let savingPreference = false;
  let failure = null;
  let revision = 0;

  function renderState() {
    const enabled = Boolean(api) && update?.enabled !== false && update?.state !== 'disabled';
    const state = enabled ? update?.state ?? 'idle' : 'disabled';
    const newVersion = ['available', 'downloading', 'ready'].includes(state);
    badge.hidden = !newVersion;
    entry.setAttribute('aria-label', t(newVersion ? 'updates.entryWithUpdate' : 'updates.entry'));
    if (!api) return;

    const busy = Boolean(pending) || state === 'checking' || state === 'downloading';
    check.disabled = !enabled || busy || savingPreference || state === 'ready';
    download.hidden = state !== 'available';
    install.hidden = state !== 'ready';
    download.disabled = install.disabled = busy || savingPreference;
    preference.hidden = !enabled || typeof update?.automatic !== 'boolean';
    if (!savingPreference) automatic.checked = update?.automatic === true;
    automatic.disabled = savingPreference || pending === 'install';

    const statusKey = state === 'ready' && update?.automatic === false ? 'readyManual' : state;
    const percent = Math.min(100, Math.max(0, Math.round(Number(update?.percent) || 0)));
    const text = t(`updates.state.${statusKey}`, { version: update?.version, percent });
    if (status.textContent !== text) status.textContent = text;
    const failureMessage = failure?.reason ? translateServerMessage(failure.reason) : failure ? t(failure.key) : '';
    if (failureText.textContent !== failureMessage) failureText.textContent = failureMessage;
    failureText.hidden = !failureMessage;
  }

  function renderLocale() {
    const notes = releaseNotes[getLocale()];
    for (const button of shell.querySelectorAll('[data-open-lobby-updates]')) {
      const label = button.querySelector('span');
      if (label) label.textContent = t('updates.entry');
    }
    field('version').textContent = t('updates.version', { version });
    dialog.querySelector('h2').textContent = notes.title;
    field('items').replaceChildren(...notes.items.map(item => {
      const li = document.createElement('li');
      li.textContent = item;
      return li;
    }));
    field('thanks').textContent = notes.thanks;
    for (const name of ['close', 'desktop', 'check', 'download', 'install', 'automaticLabel', 'automaticHelp']) {
      field(name).textContent = t(`updates.${name}`);
    }
    renderState();
  }

  async function request(action, ...args) {
    const observed = revision;
    const next = await api[action](...args);
    // An event received during the request is newer than its initial snapshot.
    if (revision === observed && next?.state) update = next;
    return next;
  }

  async function run(action) {
    if (pending || savingPreference) return;
    pending = action;
    failure = null;
    renderState();
    try {
      const result = await request(action);
      if (result?.ok === false && (action !== 'install' || result.reason)) {
        failure = { key: `updates.failed.${action}`, reason: result.reason };
      }
    } catch {
      failure = { key: `updates.failed.${action}` };
    } finally {
      pending = '';
      renderState();
    }
  }

  shell.addEventListener('click', event => {
    if (event.target.closest('[data-open-lobby-updates]') && !dialog.open) dialog.showModal();
  });
  field('close').addEventListener('click', () => dialog.close());
  if (api) {
    check.addEventListener('click', () => run('check'));
    download.addEventListener('click', () => run('download'));
    install.addEventListener('click', () => run('install'));
    automatic.addEventListener('change', async () => {
      const next = automatic.checked;
      savingPreference = true;
      failure = null;
      renderState();
      try {
        const result = await request('setAutomatic', next);
        if (result?.ok === false) failure = { key: 'updates.failed.preference' };
      } catch {
        failure = { key: 'updates.failed.preference' };
      } finally {
        savingPreference = false;
        renderState();
      }
    });
    api.onChange(next => {
      revision++;
      update = next;
      if (failure?.key === 'updates.failed.status') failure = null;
      renderState();
    });
    const initialRevision = revision;
    request('status').then(renderState, () => {
      if (revision !== initialRevision || pending) return;
      failure = { key: 'updates.failed.status' };
      renderState();
    });
  }
  onLocaleChange(renderLocale);
  renderLocale();
  return dialog;
}
