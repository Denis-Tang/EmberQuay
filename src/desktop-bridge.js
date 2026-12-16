// Desktop-only additions to the game UI. Loaded when window.emberDesktop is exposed
// by the Electron preload; the browser build never runs this code.
import './desktop.css';
import { onLocaleChange, t, translateServerMessage } from './i18n.js';

const SCREENS_WITH_NOTICES = new Set(['start', 'results']);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function cleanDesktopError(err) {
  // ipcRenderer.invoke prefixes "Error invoking remote method 'lan:host': Error: ".
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

/**
 * Installs non-overlapping desktop auto-update notifications onto `.eq-ui`.
 * LAN hosting status is managed directly inside the unified single-shell lobby.
 */
export function installDesktopUpdates(desktop, shell = document.querySelector('.eq-ui')) {
  if (!desktop?.update || !shell) return () => {};
  const notice = document.createElement('div');
  notice.className = 'eq-desktop-notice eq-glass';
  notice.dataset.testid = 'desktop-update-notice';
  notice.hidden = true;
  shell.append(notice);
  let update = { state: 'idle' };

  function renderNotice() {
    const visible = SCREENS_WITH_NOTICES.has(shell.dataset.screen);
    const parts = [];
    if (update.state === 'downloading') {
      parts.push(`<span>${esc(t('desktop.downloading', { version: update.version, percent: Number(update.percent) || 0 }))}</span>`);
    }
    if (update.state === 'ready') {
      parts.push(`<span>${esc(t('desktop.ready', { version: update.version }))}</span>
        <button type="button" data-notice="install">${esc(t('desktop.restartUpdate'))}</button>`);
    }
    notice.innerHTML = parts.join('');
    notice.hidden = !visible || !parts.length;
  }

  notice.addEventListener('click', async event => {
    const action = event.target.dataset?.notice;
    if (action === 'install') {
      const result = await desktop.update.install();
      if (!result?.ok && result?.reason) {
        const span = notice.querySelector('span:last-of-type');
        if (span) span.textContent = translateServerMessage(result.reason);
      }
    }
  });

  const observer = new MutationObserver(renderNotice);
  observer.observe(shell, { attributes: true, attributeFilter: ['data-screen'] });
  const offUpdate = desktop.update.onChange(state => { update = state; renderNotice(); });
  const offLocale = onLocaleChange(renderNotice);
  desktop.update.status().then(u => { update = u; renderNotice(); }).catch(() => {});

  return () => {
    observer.disconnect();
    offUpdate?.();
    offLocale?.();
    notice.remove();
  };
}

// Legacy alias kept for compatibility.
export function installDesktopBridge(desktop) {
  return installDesktopUpdates(desktop);
}

// Legacy hostControls kept only for room-menu.js / unit-test compatibility.
export function hostControls(lan, inviteRow, send) {
  const controls = document.createElement('section');
  controls.className = 'eq-host-controls';
  controls.innerHTML = `
    <label><input type="checkbox" data-testid="room-allow"> <span data-hc="allow">${esc(t('desktop.allowFriends'))}</span></label>
    <button type="button" data-testid="room-disconnect">${esc(t('desktop.disconnectAll'))}</button>
    <p role="alert"></p>
    <form class="eq-lan-fields">
      <input type="password" required maxlength="128" placeholder="${esc(t('desktop.newPwdPlaceholder'))}" aria-label="${esc(t('desktop.newPwdPlaceholder'))}"
        autocomplete="new-password" data-testid="room-password">
      <button type="submit" data-testid="room-set-password">${esc(t('desktop.setPwd'))}</button>
      <button type="button" data-testid="room-clear-password" hidden>${esc(t('desktop.clearPwd'))}</button>
    </form>
    <span role="status" class="eq-room-notice"></span>`;
  controls.append(inviteRow);
  const toggle = controls.querySelector('input'), kick = controls.querySelector('button');
  const error = controls.querySelector('p');
  const invite = inviteRow.querySelector('input');
  const password = controls.querySelector('[data-testid=room-password]');
  const clear = controls.querySelector('[data-testid=room-clear-password]');
  password.form.onsubmit = event => {
    event.preventDefault();
    if (send({ type: 'password', password: password.value })) password.value = '';
  };
  clear.onclick = () => {
    password.value = '';
    send({ type: 'password', password: '' });
  };
  invite.setAttribute('aria-label', t('desktop.inviteAria'));
  function sync(status) {
    toggle.checked = status.hosting;
    inviteRow.hidden = !status.hosting;
    invite.value = status.invite ?? '';
  }
  const unsubscribe = lan.onChange(sync);
  const offLocale = onLocaleChange(() => {
    const allow = controls.querySelector('[data-hc="allow"]');
    if (allow) allow.textContent = t('desktop.allowFriends');
    kick.textContent = t('desktop.disconnectAll');
    password.placeholder = t('desktop.newPwdPlaceholder');
    password.setAttribute('aria-label', t('desktop.newPwdPlaceholder'));
    clear.textContent = t('desktop.clearPwd');
    invite.setAttribute('aria-label', t('desktop.inviteAria'));
  });
  lan.status().then(sync);
  async function apply(button, action) {
    button.disabled = true;
    error.textContent = '';
    try {
      sync(await action());
    } catch (err) {
      error.textContent = translateServerMessage(cleanDesktopError(err));
    } finally { button.disabled = false; }
  }
  kick.onclick = () => apply(kick, () => lan.disconnectFriends());
  toggle.onchange = () => {
    toggle.checked = !toggle.checked;
    if (toggle.checked) return apply(toggle, () => lan.stop());
    return apply(toggle, () => lan.host());
  };
  return { controls, dispose() { unsubscribe(); offLocale(); controls.remove(); } };
}
