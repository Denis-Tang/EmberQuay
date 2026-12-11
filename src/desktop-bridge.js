// Desktop-only additions to the game UI. Loaded only when the Electron preload exposes
// window.emberDesktop; the browser build never runs this code.
import './desktop.css';

const SCREENS_WITH_NOTICES = new Set(['start', 'results']);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function installDesktopBridge(desktop, { district }) {
  const shell = document.querySelector('.eq-ui');
  if (!shell) return;
  const lobbyUrl = server => `app://ember-quay/?lan=1&map=${district}&server=${encodeURIComponent(server)}`;

  // --- LAN: the browser build links to /?lan=1 on the same server; the app hosts or joins instead.
  const dialog = document.createElement('dialog');
  dialog.className = 'eq-desktop-dialog eq-glass';
  dialog.innerHTML = `
    <form method="dialog" class="eq-desktop-close"><button aria-label="关闭">×</button></form>
    <h2>局域网对战</h2>
    <section>
      <h3>在这台电脑开房</h3>
      <p>选择和朋友连在同一网络的网卡。开房后把邀请链接发给朋友，他们用浏览器就能加入。</p>
      <div class="eq-desktop-nics" data-desktop="nics"></div>
      <button type="button" class="eq-desktop-primary" data-desktop="host">开房并进入大厅</button>
    </section>
    <section>
      <h3>加入别人的房间</h3>
      <p>粘贴房主发来的邀请链接，例如 http://192.168.1.23:4174/?lan=1</p>
      <input data-desktop="invite" placeholder="http://房主地址:4174/?lan=1" spellcheck="false">
      <button type="button" data-desktop="join">加入</button>
    </section>
    <p class="eq-desktop-error" data-desktop="error" role="alert"></p>`;
  shell.append(dialog);
  const $ = name => dialog.querySelector(`[data-desktop="${name}"]`);
  const showError = text => { $('error').textContent = text ?? ''; };

  async function openLanDialog() {
    showError('');
    const [nics, status] = await Promise.all([desktop.lan.interfaces(), desktop.lan.status()]);
    const box = $('nics');
    if (status.hosting) {
      box.innerHTML = `<p>你的房间已在运行：<code>${esc(status.invite)}</code></p>`;
      $('host').textContent = '回到我的房间';
      $('host').disabled = false;
      $('host').onclick = () => location.assign(lobbyUrl(status.url));
    } else if (!nics.length) {
      box.innerHTML = '<p>没有找到局域网网卡。请先连上 Wi-Fi 或网线。</p>';
      $('host').disabled = true;
    } else {
      box.innerHTML = nics.map((nic, i) => `<label><input type="radio" name="eq-nic" value="${esc(nic.address)}" ${i ? '' : 'checked'}>
        <span>${esc(nic.name)}${nic.virtual ? '<small>虚拟网卡，朋友通常连不上</small>' : ''}</span><code>${esc(nic.address)}</code></label>`).join('');
      $('host').textContent = '开房并进入大厅';
      $('host').disabled = false;
      $('host').onclick = async () => {
        const address = dialog.querySelector('input[name="eq-nic"]:checked')?.value;
        $('host').disabled = true;
        try { location.assign(lobbyUrl((await desktop.lan.host(address)).url)); }
        catch (err) { showError(cleanError(err)); $('host').disabled = false; }
      };
    }
    dialog.showModal();
  }
  $('join').addEventListener('click', async () => {
    const server = await desktop.lan.parseInvite($('invite').value);
    if (!server) return showError('链接格式不对。应类似 http://192.168.1.23:4174/?lan=1');
    location.assign(lobbyUrl(server));
  });
  document.addEventListener('click', event => {
    const link = event.target.closest?.('[data-testid="lan-entry"]');
    if (!link) return;
    event.preventDefault();
    openLanDialog();
  }, true);

  // --- Notices on the start and results screens only, never over a match.
  const notice = document.createElement('div');
  notice.className = 'eq-desktop-notice eq-glass';
  notice.hidden = true;
  shell.append(notice);
  let update = { state: 'idle' }, lan = { hosting: false };
  function renderNotice() {
    const visible = SCREENS_WITH_NOTICES.has(shell.dataset.screen);
    const parts = [];
    if (lan.hosting) parts.push(`<span>你的房间正在运行 · 邀请链接 <code>${esc(lan.invite)}</code></span>
      <button type="button" data-notice="stop">关闭房间</button>`);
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
  new MutationObserver(renderNotice).observe(shell, { attributes: true, attributeFilter: ['data-screen'] });
  desktop.update.onChange(state => { update = state; renderNotice(); });
  desktop.lan.onChange(state => { lan = state; renderNotice(); });
  Promise.all([desktop.update.status(), desktop.lan.status()]).then(([u, l]) => { update = u; lan = l; renderNotice(); });
}

function cleanError(err) {
  // ipcRenderer.invoke prefixes "Error invoking remote method 'lan:host': Error: ".
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
