// Desktop-only additions to the game UI. Loaded when window.emberDesktop is exposed
// by the Electron preload; the browser build never runs this code.
import './desktop.css';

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
      parts.push(`<span>正在下载新版本 ${esc(update.version)} · ${Number(update.percent) || 0}%</span>`);
    }
    if (update.state === 'ready') {
      parts.push(`<span>新版本 ${esc(update.version)} 已就绪，退出游戏时自动安装</span>
        <button type="button" data-notice="install">立即重启更新</button>`);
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
        if (span) span.textContent = result.reason;
      }
    }
  });

  const observer = new MutationObserver(renderNotice);
  observer.observe(shell, { attributes: true, attributeFilter: ['data-screen'] });
  const offUpdate = desktop.update.onChange(state => { update = state; renderNotice(); });
  desktop.update.status().then(u => { update = u; renderNotice(); }).catch(() => {});

  return () => {
    observer.disconnect();
    offUpdate?.();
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
    <label><input type="checkbox" data-testid="room-allow"> 允许朋友加入</label>
    <button type="button" data-testid="room-disconnect">断开所有朋友</button>
    <p role="alert"></p>
    <form class="eq-lan-fields">
      <input type="password" required maxlength="128" placeholder="新房间密码" aria-label="新房间密码"
        autocomplete="new-password" data-testid="room-password">
      <button type="submit" data-testid="room-set-password">设置密码</button>
      <button type="button" data-testid="room-clear-password" hidden>清除密码</button>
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
  invite.setAttribute('aria-label', '邀请链接');
  function sync(status) {
    toggle.checked = status.hosting;
    inviteRow.hidden = !status.hosting;
    invite.value = status.invite ?? '';
  }
  const unsubscribe = lan.onChange(sync);
  lan.status().then(sync);
  async function apply(button, action) {
    button.disabled = true;
    error.textContent = '';
    try {
      sync(await action());
    } catch (err) {
      error.textContent = cleanDesktopError(err);
    } finally { button.disabled = false; }
  }
  kick.onclick = () => apply(kick, () => lan.disconnectFriends());
  toggle.onchange = () => {
    toggle.checked = !toggle.checked;
    if (toggle.checked) return apply(toggle, () => lan.stop());
    return apply(toggle, () => lan.host());
  };
  return { controls, dispose() { unsubscribe(); controls.remove(); } };
}
