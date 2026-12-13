import { districtInfo, DISTRICT_IDS } from './districts.js';
import { hostControls } from './desktop-bridge.js';

// Reuse the lobby's nickname form, roster, scores and map buttons. The panel stays
// mounted across matches, including while the player is controlling the game.
export function createRoomMenu(panel, session, { owner, onSolo, send }) {
  const find = selector => panel.querySelector(selector);
  const test = id => find(`[data-testid="lan-${id}"]`);
  const form = find('form'), card = form.parentElement, members = test('player-list').parentElement;
  const maps = find('.eq-lan-maps'), start = test('start'), back = test('back');
  const buttons = DISTRICT_IDS.map(map => [map, test('map-' + map)]);
  const invite = find('.eq-lan-invite-row');
  const access = owner && hostControls(owner, invite, send);
  const roster = test('player-list'), empty = find('.eq-lan-empty');
  if (owner) card.append(access.controls);
  else invite.hidden = true;
  find('[for="eq-lan-invite"]').hidden = find('#eq-lan-invite-help').hidden = true;
  test('rooms').hidden = true;
  find('.eq-lan-kicker').textContent = 'EMBER QUAY / LAN';
  find('#eq-lan-title').textContent = '桌面房间';
  find('form p').textContent = '昵称最长 24 个字符。加入后会自动跟随房主换图。';
  test('join').textContent = '加入房间';
  test('resume').hidden = true;
  const confirm = document.createElement('button');
  confirm.className = 'eq-lan-start';
  confirm.dataset.testid = 'room-confirm';
  maps.after(confirm);
  let changing = false, selected, previous, status, liveContainer, failure;
  const change = document.createElement('button');
  change.type = 'button';
  change.className = 'eq-quiet';
  change.dataset.testid = 'room-change';
  change.textContent = '换图（结束本局）';
  change.onclick = () => { changing = true; selected = null; draw(); };

  function draw() {
    const { room, view } = session;
    const { problem, connection, joining, summary, wait, warning } = status;
    const screen = view?.screen;
    const live = screen === 'playing' || (screen === 'paused' && owner);
    if (previous !== view?.cache) {
      previous = view?.cache;
      failure = '';
      selected = room?.map;
    }
    if (!live && changing) { changing = false; selected = room?.map; }
    if (screen === 'menu') selected = room.map;
    const resume = screen === 'paused' && owner && !session.latest && room.players.some(p => p.id === session.id && p.ready);
    const showGame = live && Boolean(session.latest) && !changing && !failure;
    panel.hidden = showGame;
    const shell = document.querySelector('.eq-ui');
    if (shell) {
      shell.inert = !showGame;
      const target = showGame ? liveContainer : card;
      if (access && target && access.controls.parentElement !== target) target.append(access.controls);
      if (access && showGame && roster.parentElement !== access.controls) access.controls.append(roster);
      if (access && !showGame && roster.parentElement !== members) empty.after(roster);
    }
    if (access) {
      const controls = access.controls;
      controls.querySelector('[data-testid=room-set-password]').textContent = room?.passwordRequired ? '修改密码' : '设置密码';
      controls.querySelector('[data-testid=room-clear-password]').hidden = !room?.passwordRequired;
      controls.querySelector('.eq-room-notice').textContent = warning || (showGame && problem) || '';
    }
    const results = screen === 'results';
    const picking = owner && (screen === 'menu' || results || changing);
    const open = connection === 'open';
    let message;
    if (connection === 'closed') message = '已断开连接。';
    else if (!open || joining || (owner && !room)) message = '正在连接桌面房间…';
    else if (!room && !summary?.joinable) message = summary?.accepting ? '房间已满。' : '房主已关闭新加入。';
    else if (!room) message = summary.passwordRequired ? '请填写昵称和房间密码。' : '填写昵称并选择外观。';
    else if (changing) message = '选择新地图并确认，所有玩家将一起结束本局。';
    else if (screen === 'menu') message = '选好地图即可开始，也可以先邀请朋友。';
    else if (screen === 'waiting') message = '等待房主开始对局。';
    else if (results) message = owner ? '本局结束。可再来一局或选择新图。' : '本局结束，等待房主开始下一局。';
    else if (screen === 'paused') message = '房主已暂停';
    else message = '加载地图并预热画面中…';
    test('status').textContent = room ? districtInfo(room.map).name + ' · ' + message : message;
    const error = find('.eq-lan-error');
    error.textContent = wait ? problem + ' 请等待 ' + wait + ' 秒后重试。' : failure || problem;
    error.hidden = !error.textContent;
    test('retry').hidden = connection !== 'closed';
    form.hidden = Boolean(owner || room);
    test('name').disabled = Boolean(joining);
    test('join').disabled = Boolean(!open || joining || wait || !summary?.joinable);
    find('.eq-lan-membership').hidden = Boolean(owner || !room);
    find('.eq-lan-joined').textContent = room?.players.find(p => p.id === session.id)?.name ?? '';
    card.querySelector('h2').textContent = owner ? '邀请朋友' : room ? '已加入' : '加入房间';
    members.hidden = !room;
    maps.hidden = maps.previousElementSibling.hidden = !picking;
    for (const [id, button] of buttons) {
      button.disabled = !picking || (changing && id === room.map);
      button.setAttribute('aria-pressed', String(id === (changing || results ? selected : room?.map)));
    }
    confirm.hidden = !changing;
    confirm.disabled = !selected || selected === room?.map;
    confirm.textContent = confirm.disabled ? '请选择新地图' : '确认结束本局，前往' + districtInfo(selected).name;
    start.hidden = !resume && (!picking || changing);
    start.disabled = !open;
    start.textContent = resume ? '继续对局' : results ? (selected === room.map ? '再来一局' : '开始下一局') : '开始对局';
    back.hidden = !owner || Boolean(room && !changing && !results && screen !== 'menu' && !failure);
    back.textContent = changing ? '取消换图' : results ? '返回主菜单' : '返回单机';
  }
  confirm.onclick = () => {
    if (changing && session.room.phase === 'playing') session.command('changeMap', selected);
  };
  return {
    error(problem) { failure = problem; draw(); },
    render(next) { status = next; draw(); },
    mountControls(container) {
      liveContainer = container;
      if (!access) return;
      if (change.parentElement !== container) container.append(change);
      if (panel.hidden && access.controls.parentElement !== container) container.append(access.controls);
    },
    select(map) {
      if (changing || session.room.phase === 'results') { selected = map; draw(); }
      else send({ type: 'map', map });
    },
    start() {
      if (session.room.paused) session.command('resume');
      else send({ type: 'start', map: session.room.phase === 'results' ? selected : undefined });
    },
    back() {
      if (changing) { changing = false; draw(); }
      else if (session.room?.phase === 'results') session.requestLobby();
      else { session.leave(); onSolo(); }
    },
    dispose() { change.remove(); access?.dispose(); },
  };
}
