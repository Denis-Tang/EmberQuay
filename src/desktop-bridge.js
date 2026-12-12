// Desktop-only additions to the game UI. Loaded only when the Electron preload exposes
// window.emberDesktop; the browser build never runs this code.
import './desktop.css';

const SCREENS_WITH_NOTICES = new Set(['start', 'results']);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function installDesktopBridge(desktop, enterRoom) {
  const shell = document.querySelector('.eq-ui');
  shell.querySelector('[data-testid="lan-entry"]')?.addEventListener('click', event => {
    event.preventDefault();
    enterRoom();
  });

  // --- Notices on the start and results screens only, never over a match.
  const notice = document.createElement('div');
  notice.className = 'eq-desktop-notice eq-glass';
  notice.hidden = true;
  shell.append(notice);
  let update = { state: 'idle' }, lan = { hosting: false };
  function renderNotice() {
    const visible = SCREENS_WITH_NOTICES.has(shell.dataset.screen);
    const parts = [];
    if (lan.hosting && !shell.dataset.room) parts.push(`<span>你的房间正在运行 · 邀请链接 <code>${esc(lan.invite)}</code></span>
      <button type="button" data-notice="stop">停止新加入</button>`);
    if (update.state === 'downloading') parts.push(`<span>正在下载新版本 ${esc(update.version)} · ${Number(update.percent) || 0}%</span>`);
    if (update.state === 'ready') parts.push(`<span>新版本 ${esc(update.version)} 已下载，退出游戏时会自动安装</span>
      <button type="button" data-notice="install">立即重启更新</button>`);
    notice.innerHTML = parts.join('');
    notice.hidden = !visible || !parts.length;
  }
  notice.addEventListener('click', async event => {
    const action = event.target.dataset?.notice;
    if (action === 'stop') { lan = await desktop.lan.stop(); renderNotice(); }
    if (action === 'install') {
      const result = await desktop.update.install();
      if (!result.ok && result.reason) { notice.querySelector('span:last-of-type').textContent = result.reason; }
    }
  });
  new MutationObserver(renderNotice).observe(shell, { attributes: true, attributeFilter: ['data-screen', 'data-room'] });
  desktop.update.onChange(state => { update = state; renderNotice(); });
  desktop.lan.onChange(state => { lan = state; renderNotice(); });
  Promise.all([desktop.update.status(), desktop.lan.status()]).then(([u, l]) => { update = u; lan = l; renderNotice(); });
}

function cleanError(err) {
  // ipcRenderer.invoke prefixes "Error invoking remote method 'lan:host': Error: ".
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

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
    <span role="status" class="eq-room-notice"></span>
    <dialog class="eq-desktop-dialog eq-glass">
      <form method="dialog" class="eq-desktop-close"><button aria-label="关闭">×</button></form>
      <h2>允许朋友加入</h2>
      <p>选择和朋友连在同一网络的网卡。开启后把邀请链接发给朋友。</p>
      <div class="eq-desktop-nics"></div>
      <button type="button" class="eq-desktop-primary">开启邀请</button>
      <p class="eq-desktop-error" role="alert"></p>
    </dialog>`;
  controls.append(inviteRow);
  const toggle = controls.querySelector('input'), kick = controls.querySelector('button');
  const dialog = controls.querySelector('dialog'), nics = dialog.querySelector('.eq-desktop-nics');
  const confirm = dialog.querySelector('.eq-desktop-primary');
  const error = controls.querySelector('p'), dialogError = dialog.querySelector('.eq-desktop-error');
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
    error.textContent = dialogError.textContent = '';
    try {
      sync(await action());
      dialog.close();
    } catch (err) {
      (dialog.open ? dialogError : error).textContent = cleanError(err);
    } finally { button.disabled = false; }
  }
  kick.onclick = () => apply(kick, () => lan.disconnectFriends());
  toggle.onchange = async () => {
    toggle.checked = !toggle.checked;
    if (toggle.checked) return apply(toggle, () => lan.stop());
    try {
      const cards = await lan.interfaces();
      nics.innerHTML = cards.length ? cards.map((nic, i) => `<label><input type="radio" name="eq-nic" value="${esc(nic.address)}" ${i ? '' : 'checked'}>
        <span>${esc(nic.name)}${nic.virtual ? '<small>虚拟网卡，朋友通常连不上</small>' : ''}</span><code>${esc(nic.address)}</code></label>`).join('')
        : '<p>没有找到局域网网卡。请先连上 Wi-Fi 或网线。</p>';
      confirm.disabled = !cards.length;
      dialogError.textContent = '';
      dialog.showModal();
    } catch (err) { error.textContent = cleanError(err); }
  };
  confirm.onclick = () => apply(confirm, () => lan.host(nics.querySelector(':checked').value));
  return { controls, dispose() { unsubscribe(); controls.remove(); } };
}
