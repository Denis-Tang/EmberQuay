import { localizedDistrict, DISTRICT_IDS } from './districts.js';
import { hostControls } from './desktop-bridge.js';
import { displayActorName, onLocaleChange, t, translateServerMessage } from './i18n.js';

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
  change.onclick = () => { changing = true; selected = null; draw(); };

  function syncStaticLabels() {
    find('#eq-lan-title').textContent = t('legacy.desktopTitle');
    find('form p').textContent = t('legacy.desktopFormHint');
    test('join').textContent = t('legacy.joinTitle');
    change.textContent = t('legacy.rmChangeMap');
  }
  syncStaticLabels();

  function draw() {
    if (!status) return;
    syncStaticLabels();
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
      controls.querySelector('[data-testid=room-set-password]').textContent = room?.passwordRequired ? t('desktop.updatePwd') : t('desktop.setPwd');
      controls.querySelector('[data-testid=room-clear-password]').hidden = !room?.passwordRequired;
      controls.querySelector('.eq-room-notice').textContent = translateServerMessage(warning || (showGame && problem) || '');
    }
    const results = screen === 'results';
    const picking = owner && (screen === 'menu' || results || changing);
    const open = connection === 'open';
    let message;
    if (connection === 'closed') message = t('legacy.rmClosed');
    else if (!open || joining || (owner && !room)) message = t('legacy.rmConnecting');
    else if (!room && !summary?.joinable) message = summary?.accepting ? t('legacy.rmFull') : t('legacy.rmClosedJoin');
    else if (!room) message = summary.passwordRequired ? t('legacy.rmFillPwd') : t('legacy.rmFillProfile');
    else if (changing) message = t('legacy.rmChanging');
    else if (screen === 'menu') message = t('legacy.rmMenu');
    else if (screen === 'waiting') message = t('legacy.rmWaiting');
    else if (results) message = owner ? t('legacy.rmResultsHost') : t('legacy.rmResultsGuest');
    else if (screen === 'paused') message = t('dg.hostPaused');
    else message = t('legacy.rmLoading');
    test('status').textContent = room ? localizedDistrict(room.map).name + ' · ' + message : message;
    const error = find('.eq-lan-error');
    const locProblem = translateServerMessage(problem);
    const locFailure = translateServerMessage(failure);
    error.textContent = wait ? t('guest.rateLimit', { problem: locProblem, sec: wait }) : locFailure || locProblem;
    error.hidden = !error.textContent;
    test('retry').hidden = connection !== 'closed';
    form.hidden = Boolean(owner || room);
    test('name').disabled = Boolean(joining);
    test('join').disabled = Boolean(!open || joining || wait || !summary?.joinable);
    find('.eq-lan-membership').hidden = Boolean(owner || !room);
    find('.eq-lan-joined').textContent = displayActorName(room?.players.find(p => p.id === session.id)?.name ?? '');
    card.querySelector('h2').textContent = owner ? t('legacy.inviteTitle') : room ? t('legacy.joinedTitle') : t('legacy.joinTitle');
    members.hidden = !room;
    maps.hidden = maps.previousElementSibling.hidden = !picking;
    for (const [id, button] of buttons) {
      button.disabled = !picking || (changing && id === room.map);
      button.setAttribute('aria-pressed', String(id === (changing || results ? selected : room?.map)));
    }
    confirm.hidden = !changing;
    confirm.disabled = !selected || selected === room?.map;
    confirm.textContent = confirm.disabled ? t('legacy.rmPickNewMap') : t('pause.confirmMap', { map: localizedDistrict(selected).name });
    start.hidden = !resume && (!picking || changing);
    start.disabled = !open;
    start.textContent = resume ? t('pause.resume') : results ? (selected === room.map ? t('results.replay') : t('legacy.rmStartNext')) : t('solo.start');
    back.hidden = !owner || Boolean(room && !changing && !results && screen !== 'menu' && !failure);
    back.textContent = changing ? t('legacy.rmCancelMap') : results ? t('pause.backMenu') : t('legacy.backSolo');
  }
  const offLocale = onLocaleChange(draw);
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
    dispose() { offLocale?.(); change.remove(); access?.dispose(); },
  };
}
