// Bilingual localization (Simplified Chinese / English) shared across the main game,
// LAN lobbies, 3D Armory showcase, Kill-Finisher Lab, and Electron desktop shell.
// Defaults to Simplified Chinese (`zh`) unless overridden via `?lang=en` or saved in localStorage.

export const LOCALE_STORAGE_KEY = 'ember-quay.lang';
export const SUPPORTED_LOCALES = Object.freeze(['zh', 'en']);

export function normalizeLocale(value) {
  if (typeof value !== 'string') return 'zh';
  const low = value.trim().toLowerCase();
  if (low === 'en' || low.startsWith('en-') || low.startsWith('en_') || low === 'english') return 'en';
  return 'zh';
}

function readInitialLocale() {
  try {
    const href = globalThis.location?.href;
    if (href) {
      const param = new URL(href).searchParams.get('lang');
      if (param) return normalizeLocale(param);
    }
  } catch { /* Non-URL or Node environment. */ }
  try {
    const saved = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
    if (saved) return normalizeLocale(saved);
  } catch { /* Storage may be unavailable. */ }
  return 'zh';
}

let currentLocale = readInitialLocale();
const listeners = new Set();

function applyDocumentLang(locale) {
  try {
    const root = globalThis.document?.documentElement;
    if (root) {
      root.lang = locale === 'en' ? 'en' : 'zh-CN';
      root.dataset.lang = locale;
    }
  } catch { /* Non-DOM environment. */ }
}

function notifyDesktopLocale(locale) {
  try {
    globalThis.window?.emberDesktop?.setLocale?.(locale)?.catch?.(() => {});
  } catch { /* Browser-only environment. */ }
}

applyDocumentLang(currentLocale);

if (typeof globalThis.window?.addEventListener === 'function') {
  globalThis.window.addEventListener('storage', (event) => {
    if (event.key !== LOCALE_STORAGE_KEY || !event.newValue) return;
    const next = normalizeLocale(event.newValue);
    if (next === currentLocale) return;
    currentLocale = next;
    applyDocumentLang(currentLocale);
    notifyDesktopLocale(currentLocale);
    for (const fn of [...listeners]) {
      try { fn(currentLocale); } catch { /* Listener errors must not break sync. */ }
    }
  });
}

export function getLocale() {
  return currentLocale;
}

export function isEnglish(locale = currentLocale) {
  return normalizeLocale(locale) === 'en';
}

export function pick(zh, en, locale = currentLocale) {
  return isEnglish(locale) ? en : zh;
}

export function setLocale(next, { persist = true, syncDesktop = true } = {}) {
  const normalized = normalizeLocale(next);
  if (persist) {
    try { globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, normalized); } catch { /* Storage may be unavailable. */ }
  }
  const changed = normalized !== currentLocale;
  currentLocale = normalized;
  applyDocumentLang(currentLocale);
  if (syncDesktop) notifyDesktopLocale(currentLocale);
  if (changed) {
    for (const fn of [...listeners]) {
      try { fn(currentLocale); } catch { /* Listener errors must not break switching. */ }
    }
  }
  return currentLocale;
}

export function toggleLocale() {
  return setLocale(currentLocale === 'en' ? 'zh' : 'en');
}

export function onLocaleChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function syncDesktopLocale() {
  notifyDesktopLocale(currentLocale);
}

// ---------------------------------------------------------------------------
// Actor / Bot Display Names (UI-layer translation; preserves simulation IDs)
// ---------------------------------------------------------------------------
export const BOT_EN_NAMES = Object.freeze({
  '岬鸦': 'Cape Crow',
  '铁锚': 'Anchor',
  '渡鸫': 'Thrush',
  '砂雀': 'Sandlark',
  '白砾': 'Shingle',
  '烟舟': 'Skiff',
  '盐雁': 'Brant',
  '山鹞': 'Harrier',
  '潮隼': 'Tidehawk',
  '礁鸥': 'Reefgull',
});

export function displayActorName(name, locale = currentLocale) {
  const raw = String(name ?? '');
  if (!isEnglish(locale)) return raw;
  if (raw === '你') return 'You';
  if (raw === '房主') return 'Host';
  if (raw === '玩家') return 'Player';
  if (raw === '余烬特工') return 'Ember Agent';
  if (Object.hasOwn(BOT_EN_NAMES, raw)) return BOT_EN_NAMES[raw];
  const numbered = raw.match(/^(房主|玩家|余烬特工)(#\d+)$/);
  if (numbered) {
    const base = displayActorName(numbered[1], 'en');
    return `${base}${numbered[2]}`;
  }
  return raw;
}

export function defaultNickForLocale(locale = currentLocale) {
  return isEnglish(locale) ? 'Ember Agent' : '余烬特工';
}

export function displayRole(role, locale = currentLocale) {
  if (!isEnglish(locale)) return String(role ?? '');
  if (role === '房主') return 'Host';
  if (role === '玩家') return 'Player';
  if (role === 'BOT') return 'BOT';
  return String(role ?? '');
}

// ---------------------------------------------------------------------------
// Server & Desktop-Host Error / Close-Reason Translation
// Keeps server-side messages intact for protocol/test compatibility while
// letting every connected player view errors in their own chosen language.
// ---------------------------------------------------------------------------
const EXACT_SERVER_MESSAGES_EN = Object.freeze({
  '房间密码已修改，请重新加入。': 'Room password was changed. Please rejoin.',
  '密码最长 128 个字符。': 'Password can be at most 128 characters.',
  '正在修改密码，请稍后再试。': 'Updating password. Please try again in a moment.',
  '密码设置失败，请重试。': 'Failed to update password. Please try again.',
  '尝试过于频繁。': 'Too many attempts.',
  '正在校验，请稍后再试。': 'Verifying password. Please try again shortly.',
  '房间密码错误。': 'Incorrect room password.',
  '密码校验失败，请重试。': 'Password verification failed. Please try again.',
  '房主入口仅允许本机回环地址。': 'Host entry is restricted to the local loopback address.',
  '请指定回环、私网或链路本地 IPv4 地址，不允许监听全部地址或公网地址。': 'Specify a loopback, private, or link-local IPv4 address (wildcard or public addresses are not allowed).',
  '指定局域网地址时必须同时指定端口。': 'A port must be specified when binding to a LAN address.',
  '端口必须是 0 到 65535 之间的整数。': 'Port must be an integer between 0 and 65535.',
  '消息过于频繁': 'Too many messages.',
  '消息必须是包含类型的 JSON 对象。': 'Message must be a JSON object with a type field.',
  '你已在房间中。': 'You are already in a room.',
  '正在加入，请稍候。': 'Joining room, please wait.',
  '没有这个对局。': 'Match room not found.',
  '没有这个对局。局域网最多同时开两场。': 'Match room not found. LAN hosts up to 2 matches at once.',
  '房主会话无效，请从桌面重新连接。': 'Invalid host session. Please reconnect from the desktop app.',
  '请先加入房间。': 'Please join a room first.',
  '不能操作其他对局。': 'Cannot control another match.',
  '已离开房间': 'Left the room.',
  '已取消重连': 'Reconnect canceled.',
  '端口必须是整数。': 'Port must be an integer.',
  '地图无效，请从大厅的地图列表中选择。': 'Invalid map. Please choose from the lobby map list.',
  '房主已断开朋友连接': 'Host disconnected friends.',
  '房主已关闭房间': 'Host closed the room.',
  '房主与本机版本不一致，请更新到相同版本后重新加入。': 'Version mismatch with the host. Update to the same version and rejoin.',
  '房主与本机版本不一致，请双方更新到相同版本后重新加入。': 'Version mismatch with the host. Update both sides to the same version and rejoin.',
  '请选择有效的主武器。': 'Please choose a valid primary weapon.',
  'BOT 数量须为 0 到 10 的整数。': 'Bot count must be an integer from 0 to 10.',
  '请选择有效的 BOT 难度。': 'Please choose a valid bot difficulty.',
  '房主页面已重载': 'Host page reloaded.',
  '恢复凭证已失效，请重新加入房间。': 'Session resume token expired. Please rejoin the room.',
  '恢复凭证已失效': 'Session resume token expired.',
  '此玩家已在线，请关闭原页面后再试。': 'This player is already online. Close the other tab and try again.',
  '此玩家仍在线，请关闭原页面后再试。': 'This player is still online. Close the other tab and try again.',
  '房主已关闭新加入。': 'Host is not accepting new players right now.',
  '此档案已在线或正在等待重连。': 'This profile is already online or reconnecting.',
  '昵称须为 1–24 个字符，且不能包含控制字符。': 'Nickname must be 1–24 characters without control characters.',
  '请输入 1–24 个字符的昵称，不可包含控制字符或文字方向控制符。': 'Enter a nickname of 1–24 characters without control or bidirectional characters.',
  '房间已满（最多 4 名真人）。': 'Room is full (up to 4 players).',
  '请选择有效外观。': 'Please select a valid color.',
  '没有可用的出生点，请重新加入。': 'No spawn point available. Please rejoin.',
  '只能在等待区修改资料。': 'Profile can only be edited while waiting in the lobby.',
  '请确认当前对局。': 'Please confirm the active match.',
  '地图已切换，请确认当前地图。': 'Map changed. Please confirm the current map.',
  '地图布局版本与房主不一致。请刷新页面后重新加入。': 'Map layout version does not match the host. Refresh and rejoin.',
  '只能在大厅开始对局。': 'Matches can only be started from the lobby.',
  '请等待所有在线玩家确认当前地图后再开始。': 'Wait for all online players to confirm the map before starting.',
  '只能在大厅调整 BOT 设置。': 'Bot settings can only be changed in the lobby or results screen.',
  '请指定要调整的 BOT 设置。': 'Specify a bot setting to update.',
  '无效的游戏输入。': 'Invalid gameplay input.',
  '此操作仅限房主。': 'Only the host can perform this action.',
  '不支持的消息类型。': 'Unsupported message type.',
  '请在菜单或结算后开始对局。': 'Start a match from the lobby or results screen.',
  '只能在大厅选择地图。': 'Maps can only be selected in the lobby.',
  '只能在结算后返回大厅。': 'Can only return to the lobby after match results.',
  '请先关闭旧版大厅。': 'Please close the legacy lobby first.',
  '未检测到局域网连接，请先连上 Wi-Fi 或网线。': 'No LAN connection detected. Connect to Wi-Fi or Ethernet first.',
  '只能在局域网地址上开房。': 'Hosting is only allowed on a local network address.',
  '这块网卡已经不可用，请重新选择。': 'This network adapter is no longer available. Choose another one.',
  '仅限桌面主窗口操作。': 'Action restricted to the main desktop window.',
  '对局结束后才能安装更新。': 'Updates can only be installed after the match ends.',
  '联机连接已断开。请确认房主的服务器仍在运行。': 'Disconnected from LAN server. Make sure the host is still running.',
  '重连超时，请重新加入房间。': 'Reconnect timed out. Please rejoin the room.',
  '无法发送加入请求，请重试。': 'Failed to send join request. Please retry.',
  '服务器拒绝了这项操作。': 'The server rejected that action.',
  '无法连接桌面房间。': 'Could not connect to the desktop room.',
  '无法发送地图确认。请刷新页面后重新加入。': 'Could not send map confirmation. Refresh and rejoin.',
  '无法加载当前地图布局。请刷新页面后重新加入。': 'Could not load the current map layout. Refresh and rejoin.',
});

export function translateServerMessage(raw, locale = currentLocale) {
  if (raw == null) return '';
  const text = String(raw);
  if (!text || !isEnglish(locale)) return text;
  if (Object.hasOwn(EXACT_SERVER_MESSAGES_EN, text)) return EXACT_SERVER_MESSAGES_EN[text];

  let m;
  if ((m = text.match(/^(.+:\d+) 已被其他程序占用。/))) {
    return `${m[1]} is already in use by another program (such as another open room). Close it and try again.`;
  }
  if ((m = text.match(/^(\S+) 不是这台电脑当前的地址，请重新选择网卡。$/))) {
    return `${m[1]} is no longer an active address on this PC. Please pick another network adapter.`;
  }
  if ((m = text.match(/^无法开始对局：(.+)$/))) {
    return `Could not start match: ${translateServerMessage(m[1], 'en')}`;
  }
  if ((m = text.match(/^地图 (\S+) 缺少布局版本。$/))) {
    return `Map ${m[1]} is missing a layout version.`;
  }
  if ((m = text.match(/^(\S+) 读取失败，本次使用临时数据。$/))) {
    return `Failed to read ${m[1]}; using temporary data for this session.`;
  }
  if ((m = text.match(/^(\S+) 已损坏，已备份并重置。$/))) {
    return `${m[1]} was corrupted and has been backed up and reset.`;
  }
  if ((m = text.match(/^(\S+) 已损坏，备份失败，本次使用临时数据。$/))) {
    return `${m[1]} was corrupted and backup failed; using temporary data for this session.`;
  }
  if (text.includes('无法恢复邀请，请重新选择网卡并检查端口。')) {
    return text.replace('无法恢复邀请，请重新选择网卡并检查端口。', 'Could not restore the invite. Choose a network adapter and check the port.');
  }
  return text;
}

// ---------------------------------------------------------------------------
// Core Translation Table + Formatter
// ---------------------------------------------------------------------------
const MESSAGES = {
  zh: {
    'app.title': '余烬港 · Ember Quay',
    'app.brandSub': '余烬港',
    'lang.label': '语言',
    'lang.zh': '简体中文',
    'lang.en': 'English',
    'lang.switchAria': '切换界面语言',

    // Top bar & modes
    'mode.switchAria': '模式切换',
    'mode.solo': '单人模式',
    'mode.lan': '局域网联机',
    'mode.lanInfo': '局域网联机？',
    'topbar.loadout': '装备与外观',
    'topbar.settings': '设置',
    'topbar.roomOpen': '房间开放中 · {count}/4 人',
    'topbar.copy': '复制',
    'topbar.copied': '✓ 已复制',

    // Solo start
    'solo.rulesMode': '自由死斗',
    'solo.rulesWin': '5 分钟或先达 30 击倒胜',
    'solo.rulesRespawn': '2 秒复活',
    'solo.pickDistrict': '选择战区',
    'solo.pickNextDistrict': '选择下一张地图',
    'solo.pickMap': '选择地图',
    'solo.mapCurrent': '当前',
    'solo.loadoutLine': '主武器：{weapon} · 近战：蝴蝶刀',
    'solo.skinLine': '当前外观：{skin}',
    'solo.customSkin': '自定义搭配',
    'solo.change': '更换',
    'solo.start': '开始对局',
    'solo.enter': '进入对局',
    'solo.startHint': '点击即开战，支持 Esc 随时暂停',
    'solo.leaveLegacy': '离开对局，返回联机房间',
    'solo.legacyDesc': '与同一房间的玩家对战，淘汰得分，阵亡后自动重生。',

    // Bot config bar
    'bot.difficulty': 'BOT 难度',
    'bot.count': 'BOT 数量',
    'bot.decAria': '减少 BOT 数量',
    'bot.incAria': '增加 BOT 数量',
    'bot.countVal': '{count} 名',
    'bot.countNone': '无 AI',
    'bot.summary': '{count} 名 AI · {diff}',
    'bot.summaryNone': '无 AI · 自由跑图',

    // Primary weapons
    'weapon.rifle.name': 'EQ-17 步枪',
    'weapon.rifle.role': '突击 / ASSAULT',
    'weapon.rifle.desc': '适合街巷交火与持续压制，右键轻度瞄准稳定弹道。',
    'weapon.sniper.name': 'NT-90 狙击枪',
    'weapon.sniper.role': '精确 / PRECISION',
    'weapon.sniper.desc': '点击右键开镜精确瞄准，射击后自动关镜。',
    'weapon.knife.name': '蝴蝶刀',
    'weapon.selected': '已装配',
    'weapon.select': '选用',

    // Style categories
    'style.cat.hand': '人物/手',
    'style.cat.knife': '蝴蝶刀',
    'style.cat.rifle': '步枪',
    'style.cat.sniper': '狙击枪',

    // Dyes
    'dye.0': '海蓝',
    'dye.1': '砖红',
    'dye.2': '紫罗兰',
    'dye.3': '金黄',
    'dye.chooseAria': '选择角色配色',
    'dye.selected': '已选：{name}',

    // HUD
    'hud.modeSolo': '个人死斗',
    'hud.modeLan': '联机死斗',
    'hud.kills': '淘汰',
    'hud.deaths': '阵亡',
    'hud.radarProximity': '近距感应',
    'hud.radarAria': '{name}雷达',
    'hud.obBanner': '自由死斗：先达 30 击倒或 5 分钟内最高分胜 · 2 秒复活',
    'hud.feedAria': '淘汰记录',
    'hud.respawning': '重生中',
    'hud.respawnUnit': '秒后返回对局',
    'hud.respawnTip': '复活后按 {key} 可随时换枪与外观',
    'hud.obMove': '移动',
    'hud.obCombat': '{lmb} 开火 / {rmb} 瞄准',
    'hud.obSwap': '切枪刀',
    'hud.lmb': '左键',
    'hud.rmb': '右键',
    'hud.wheel': '滚轮',
    'hud.vitals': '状态',
    'hud.vitalsEn': 'VITALS',
    'hud.hp': '生命值',
    'hud.postureStanding': '姿势 / 站立',
    'hud.postureCrouched': '姿势 / 蹲下',
    'hud.primarySlot': '主武器',
    'hud.meleeSlot': '近战武器',
    'hud.magReserve': '弹匣 / 备弹',
    'hud.waitingRespawn': '等待重生',
    'hud.equipping': '切换中…',
    'hud.knifeHint': '左键轻挥 · 右键重刺 · {key} 检视',
    'hud.reloading': '换弹中…',
    'hud.ammoEmpty': '弹药耗尽',
    'hud.pressReload': '按 {key} 换弹',
    'hud.boltingCancel': '拉栓中 · 右键取消回镜',
    'hud.bolting': '拉栓中…',
    'hud.rmbUnscope': '右键关镜',
    'hud.rmbScope': '右键开镜',
    'hud.shortcutScores': '战绩',
    'hud.shortcutLoadout': '装备',
    'hud.pause': '暂停',
    'hud.matchMenu': '对局菜单',
    'hud.boardAria': '计分板',
    'hud.boardTitle': '对局战绩',
    'hud.boardHold': '暂显',
    'hud.colRank': '排名',
    'hud.colPlayer': '玩家',
    'hud.colRole': '角色',
    'hud.colKills': '淘汰',
    'hud.colDeaths': '阵亡',
    'hud.headshotAria': '爆头',
    'hud.offlineSuffix': '（掉线）',

    // Footer controls strip
    'strip.move': '移动',
    'strip.fire': '开火',
    'strip.aim': '瞄准/重刺',
    'strip.swap': '切枪刀',
    'strip.allControls': '查看全部键位',

    // LAN host & join
    'lan.modeAria': '局域网模式',
    'lan.tabHost': '开房间',
    'lan.tabJoin': '加入朋友房间',
    'lan.statusOpen': '开放中 · {count}/4 人',
    'lan.syncedMap': '当前已同步地图 · {map}',
    'lan.offLead': '一键开放本机局域网房间，自动挑选最优网络地址，无需繁琐配置。',
    'lan.offSub': '开启后可复制链接发给同一 Wi-Fi 下的朋友，浏览器直接加入，无需安装客户端。',
    'lan.openInvite': '开启局域网邀请',
    'lan.offHintBots': '最多 4 名真人同场 + {count} 名{diff} AI · 朋友可随时中途加入',
    'lan.offHintNoBots': '最多 4 名真人同场（无 AI）· 朋友可随时中途加入',
    'lan.inviteAria': '局域网邀请链接',
    'lan.copyLink': '复制链接',
    'lan.copiedToast': '邀请链接已复制，发给同一 Wi-Fi 下的朋友即可加入',
    'lan.helpToggle': '连不上？ {arrow}',
    'lan.helpTitle': '快速排查（3 步解决常见连接问题）',
    'lan.helpStep1Lead': '电脑同时连多个网络时可一键切换地址：',
    'lan.helpCycleNic': '换一个局域网地址',
    'lan.helpCurNic': '（当前：{nic}）',
    'lan.helpStep2': '确认双方连在同一个路由器或 Wi-Fi 下，避开酒店/校园访客隔离网。',
    'lan.helpStep3': '若系统弹出防火墙询问，请勾选「专用网络」并允许访问。',
    'lan.cfgToggle': '房间设置 {arrow}',
    'lan.dropinSoloBots': '无需等人齐，可先与 {count} 名{diff} AI 开打，朋友随时中途加入',
    'lan.dropinSoloNoBots': '当前未配置 AI，可先进入地图热身，朋友随时中途加入',
    'lan.dropinFriends': '房间内已有 {count} 位朋友，开局后全体同步进场',
    'lan.pwdLabel': '房间密码（可选）',
    'lan.pwdPlaceholder': '留空表示无需密码',
    'lan.pwdSave': '保存',
    'lan.pwdUpdate': '修改',
    'lan.pwdClear': '清除',
    'lan.nicLabel': '局域网分享地址',
    'lan.nicLocalFallback': '本机地址',
    'lan.nicVirtual': '（虚拟网卡）',
    'lan.closeInvite': '关闭局域网邀请',
    'lan.disconnectAll': '断开全部朋友 ({count})',
    'lan.rosterLabel': '房间成员：',
    'lan.hostYou': '房主（你）',
    'lan.youSuffix': '（你）',
    'lan.kick': '移出',
    'lan.kickTitle': '移出房间',
    'lan.rosterBots': '+ {count} 名 AI（{diff}）',
    'lan.rosterNoBots': '无 AI（纯真人）',
    'lan.rosterPwd': '已设房间密码',
    'lan.statsTooltip': '{games} 局 · {kills} 淘汰 · {deaths} 阵亡 · {wins} 胜',

    // Desktop guest join & waiting
    'dg.lead': '粘贴朋友发来的邀请链接，或直接输入局域网 IPv4 地址即可加入。',
    'dg.localRender': '本机渲染 · 原画质',
    'dg.addrLabel': '房间链接或局域网地址',
    'dg.addrPlaceholder': '例如 192.168.1.88 或 http://192.168.1.88:4174/?lan=1',
    'dg.connect': '连接房间',
    'dg.connecting': '连接中…',
    'dg.pwdLabel': '此房间已设密码',
    'dg.pwdPlaceholder': '输入房主告知的房间密码',
    'dg.nickLabel': '你的昵称',
    'dg.nickPlaceholder': '输入你的昵称',
    'dg.dyeLabel': '外观配色',
    'dg.roomConnected': '{host}的房间 · 已连接',
    'dg.hostPaused': '房主已暂停',
    'dg.waitStart': '等待房主开始对局…',
    'dg.hostTag': '房主 · {host}',
    'dg.waitProfileLabel': '等待期间可直接修改昵称与外观配色（实时同步，无需重连）',
    'dg.waitNickPlaceholder': '修改昵称',
    'dg.waitLoadout': '装备与外观（{weapon} · {skin}）',
    'dg.leaveRoom': '离开房间',

    // Browser guest join / waiting / recovery
    'guest.badgeJoin': '加入局域网对局',
    'guest.connecting': '正在连接房主房间…',
    'guest.connectingNote': '轻量化直连，正在获取当前地图与空余席位',
    'guest.joinedHost': '已加入房主的房间',
    'guest.hostRender': '房主代渲染（省显卡）',
    'guest.localRenderLowLat': '本机渲染（低延迟）',
    'guest.waitProfileLabel': '等待期间可直接修改昵称与角色配色（免重连实时同步）',
    'guest.disconnected': '连接已断开',
    'guest.closedTitle': '房主暂未开启新加入',
    'guest.disconnectedDetail': '无法连接到房主房间。请确认房主仍在运行游戏，且双方连在同一 Wi-Fi 下。',
    'guest.closedDetail': '房主已暂停接受新成员加入，稍后可点击重试连接。',
    'guest.pillDisconnected': '连接断开',
    'guest.pillClosed': '房间未开放',
    'guest.retry': '重试连接',
    'guest.soloFallback': '单人练习（本机）',
    'guest.aiSummary': '{count} {diff} AI',
    'guest.statusFull': '房间已满 ({humans}/{max})',
    'guest.statusInMatch': '进行中 · 可中途加入',
    'guest.statusWaiting': '等待开局',
    'guest.rateLimit': '{problem} 请等待 {sec} 秒后重试。',
    'guest.rateLimitFallback': '尝试过于频繁。',
    'guest.roomInfo': '{host}的房间 · 真人 {humans}/{max} · {ai}',
    'guest.nickLabel': '你的游戏昵称',
    'guest.dyeTitle': '选择角色配色',
    'guest.fullButton': '房间已满 ({humans}/{max}) · 暂无法加入',
    'guest.joining': '正在加入…',
    'guest.joinInMatch': '加入进行中的对局',
    'guest.joinMatch': '加入对局',

    // Loading & Ready Gate
    'loading.title': '正在准备战区…',
    'loading.titleMap': '正在准备{map}…',
    'loading.sub': '正在同步地图与预热着色器',
    'loading.videoTitle': '正在连接房主的实时画面…',
    'loading.videoSub': '等待视频流首帧就绪',
    'ready.sourceSynced': '已同步对局',
    'ready.sourceHostRender': '房主代渲染',
    'ready.sourceLocalRender': '本机渲染',
    'ready.title': '已就绪 · 点击画面进入战斗',
    'ready.sub': '点击下方按钮或画面任意位置即可锁定鼠标开战',
    'ready.subSource': '{source} · 点击画面或下方按钮进入战斗',
    'ready.enter': '进入战斗',

    // Pause menu
    'pause.badgePaused': '已暂停',
    'pause.badgeLive': '联机进行中（战场不会暂停）',
    'pause.descPaused': '对局已暂停，点击继续对局以重新锁定鼠标。',
    'pause.descLive': '联机战局仍在实时进行，点击继续对局以重新锁定鼠标。',
    'pause.resume': '继续对局',
    'pause.copyInvite': '复制邀请链接',
    'pause.copiedInvite': '✓ 邀请链接已复制',
    'pause.playersCount': '{count}/4 人',
    'pause.loadout': '装备与外观',
    'pause.changeMap': '更换地图（当前：{map}）',
    'pause.changeMapPlain': '更换地图',
    'pause.confirmMap': '确认结束本局，前往{map}',
    'pause.confirmMapDefault': '确认结束本局并切换地图',
    'pause.roomMgr': '房间管理',
    'pause.restart': '重新开始',
    'pause.backMenu': '返回主菜单',
    'pause.returnRoom': '结束本局回房间（保持朋友在线）',
    'pause.toSolo': '返回单人模式',

    // Results & Error
    'results.title': '对局结束',
    'results.aria': '本局战绩',
    'results.guestNote': '本局结束，等待房主开始下一局…',
    'results.replay': '再来一局',
    'results.returnRoom': '返回房间大厅',
    'error.title': '无法进入对局',
    'error.default': '游戏未能启动。请尝试刷新页面。',
    'error.backLan': '返回联机房间',

    // Settings drawer
    'settings.aria': '对局设置',
    'settings.title': '画面与操作设置',
    'settings.closeAria': '关闭设置',
    'settings.quality': '画面质量',
    'settings.renderMode': '画面渲染方式',
    'settings.q.auto': '自动（推荐）',
    'settings.q.autoPick': '自动（当前：{name}）',
    'settings.q.ultra': '极清 2K 超采样',
    'settings.q.high': '极清',
    'settings.q.balanced': '均衡',
    'settings.q.fast': '流畅',
    'settings.frameRate': '帧率',
    'settings.fps.full': '跟随显示器',
    'settings.fps.half': '半帧（省电）',
    'settings.volume': '主音量',
    'settings.sensitivity': '鼠标灵敏度',
    'settings.killFx': '击杀特效',
    'settings.killFx.full': '完整',
    'settings.killFx.clean': '简洁',
    'settings.killFx.off': '关闭',
    'settings.crosshair': '准星',
    'settings.crosshair.cross': '十字',
    'settings.crosshair.dot': '点',
    'settings.autoRezoom': '狙击枪开枪后自动回镜',
    'settings.on': '开启',
    'settings.off': '关闭',
    'settings.controls': '操作键位',
    'settings.editBindings': '编辑键位',
    'settings.armory': '模型展示台',
    'settings.openArmory': '打开 3D 展示台',
    'settings.f11Hint': '桌面端随时按 F11 快速切换全屏 / 窗口模式',

    // Reconnect overlay
    'rc.title': '网络短暂波动，正在自动重连…',
    'rc.desc': '已启动 8 秒席位保护，你的房间席位、外观配色与战绩不会丢失。',
    'rc.step': '第 {n} 次 ({sec}s)',
    'rc.trying': '重试中…',
    'rc.tried': '已尝试',
    'rc.standby': '待命',
    'rc.cancel': '放弃重连并返回',

    // Backpack dialog
    'bp.title': '装备与外观',
    'bp.closeAria': '关闭装备与外观',
    'bp.close': '关闭',
    'bp.desc': '选择主武器与外观方案，大厅与局内随时同步生效。近战槽位固定为蝴蝶刀。',
    'bp.descLive': '选择本局主武器与外观方案。联机对局仍在进行，近战固定为蝴蝶刀。',
    'bp.styleHeading': '外观方案自选',
    'bp.presetsAria': '整套外观预设',
    'bp.catAria': '{label}外观',
    'bp.footerSelect': '{k1} {k2} 选择主武器',
    'bp.footerArmory': '打开 3D 模型展示台 ↗',
    'bp.footerClose': '{kb} / {esc} 关闭',

    // Keybindings dialog
    'bind.title': '全部操作键位',
    'bind.desc': '选择要修改的键位，再按下新键。按 Esc 取消输入。',
    'bind.rightClick': '步枪按住瞄准／狙击点击开镜（射击后自动关镜）／持刀重刺',
    'bind.fixed': '左键 攻击 · 右键 {rmb} · 滚轮 切换武器 · Esc {esc}{f11}（固定）',
    'bind.f11Part': ' · F11 全屏',
    'bind.reset': '恢复默认键位',
    'bind.cancel': '取消输入',
    'bind.swap': '交换键位',
    'bind.conflict': '{key} 已用于「{action}」。可交换键位，或另按一个键。',
    'bind.prompt': '请按下「{action}」的新键，或按 Esc 取消。',
    'bind.invalid': '此按键不可用于绑定。请选择字母、数字、方向键、空格、Tab、Shift 或 Ctrl。',

    // Confirm & Web LAN dialogs
    'confirm.title': '确认操作',
    'confirm.cancel': '取消',
    'confirm.ok': '确认',
    'confirm.keepLan': '留在局域网房间',
    'confirm.closeRoom': '确认关闭',
    'weblan.title': '关于局域网联机',
    'weblan.body1': '局域网联机请使用 <strong>Windows 桌面版</strong>，或通过房主分享的链接加入。',
    'weblan.body2': '当前纯网页环境未启动本地联机服务，你可以在此直接畅玩完整的单人 6 战区死斗模式。',
    'weblan.ok': '知道了',

    // Main.js dynamic toasts / notices / errors
    'main.drawingMap': '正在绘制{map}…',
    'main.surfaceAria': '{map} 3D 游戏画面',
    'main.webglError': '无法初始化 WebGL 2。请用新版 Chrome 或 Edge，并开启浏览器的图形加速。',
    'main.mapVersionError': '地图版本与房主不一致。请回联机房间重新加入。',
    'main.mapVersionOrDisc': '地图版本与房主不一致或连接已断开，无法确认地图。',
    'main.mapInitError': '地图初始化失败。请刷新页面后重试。',
    'main.mapInitBootError': '地图初始化失败。请刷新页面，或在新版 Chrome / Edge 中重试。',
    'main.roomFullError': '房间已满 (4/4)，暂无法加入。',
    'main.connectFailed': '无法连接到该局域网地址，请确认房主已开启房间且在同一 Wi-Fi 下。',
    'main.undoInviteClosed': '局域网邀请已关闭，之前分享的链接已失效',
    'main.undoReopen': '重新开启',
    'main.toastInviteOpen': '局域网邀请已开启{nic}',
    'main.toastInviteNic': '（自动选用 {name} · {addr}）',
    'main.toastInviteClosed': '已关闭局域网邀请',
    'main.toastInviteClosedFriends': '已关闭局域网邀请并断开 {count} 位朋友',
    'main.confirmCloseTitle': '关闭局域网房间？',
    'main.confirmCloseBody': '当前有 {count} 位朋友在你的房间中{names}，关闭局域网邀请将断开所有朋友。',
    'main.confirmCloseBtn': '关闭房间并断开朋友',
    'main.toastNicSwitched': '局域网分享地址已切换为 {target}',
    'main.toastPwdUpdated': '房间密码已更新',
    'main.toastPwdCleared': '已清除房间密码（公开房间）',
    'main.toastDiscAll': '已断开全部 {count} 位朋友，房间保持开放',
    'main.confirmSoloTitle': '关闭房间并切回单人模式？',
    'main.confirmSoloBody': '当前有 {count} 位朋友在你的房间中{names}，切回单人将关闭房间并断开所有朋友。',
    'main.confirmSoloBtn': '关闭房间并切回单人',
    'main.joinEmptyAddr': '请输入朋友的局域网地址（例如 192.168.1.88）或粘贴完整链接。',
    'main.joinBadAddr': '地址格式无效，请输入有效的局域网 IPv4（如 192.168.1.88）或完整 http:// 邀请链接。',
    'main.confirmSwitchRoomTitle': '关闭你的房间并加入朋友房间？',
    'main.confirmSwitchRoomBody': '当前有 {count} 位朋友在你的房间中{names}，加入其他房间将先关闭你的房间并断开所有朋友。',
    'main.confirmKeepMyRoom': '留在我的房间',
    'main.confirmSwitchRoomBtn': '关闭并加入朋友房间',
    'main.toastSoloFallback': '已切至单人模式（本机），可随时练习 6 张地图',
    'main.toastJoinedMatch': '{name} 已加入战局',
    'main.lockFailed': '无法锁定鼠标。请将此标签页切到前台，再点击进入；若仍失败，请用 Chrome 或 Edge。',
    'main.noPointerLock': '此浏览器不支持鼠标锁定。请用电脑上的 Chrome 或 Edge 打开。',
    'main.noticeLanFfa': '联机死斗 · 击倒任意对手得分',
    'main.noticeSoloFfa': '个人死斗 · 击倒任意对手得分',
    'main.contextLost': '浏览器已释放显卡资源。请刷新页面重新开始。',
    'main.respawned': '已重生',
    'main.hostBackToLobby': '房主已回到等待区。点击「返回联机房间」加入下一局。',
    'main.hostDisconnected': '与房主的连接已断开。可返回联机房间重试。',
    'main.warmFailed': '画面预热失败，请刷新页面后重试。',
    'main.syncedInProgress': '已同步进行中的对局。点击「进入对局」后才会锁定鼠标。',
    'main.bootNoLan': '当前网页环境未运行局域网服务，已为你开启单人模式',
    'main.videoAria': '房主实时渲染的游戏画面',

    // Lobby version information and desktop updater
    'updates.entry': '版本与更新',
    'updates.entryWithUpdate': '版本与更新，有新版本',
    'updates.version': '版本 {version}',
    'updates.close': '关闭',
    'updates.desktop': '桌面版更新',
    'updates.check': '检查更新',
    'updates.download': '下载这次更新',
    'updates.install': '立即重启安装',
    'updates.automaticLabel': '自动下载，退出游戏时安装',
    'updates.automaticHelp': '关闭后仍可检查更新，何时下载和安装由你决定。',
    'updates.state.disabled': '这个桌面版本不支持应用内更新。',
    'updates.state.idle': '可以手动检查有没有新版本。',
    'updates.state.checking': '正在检查更新…',
    'updates.state.current': '你已经在用最新版本。',
    'updates.state.available': '发现新版本 {version}。',
    'updates.state.downloading': '正在下载 {version} · {percent}%',
    'updates.state.ready': '{version} 已下载，退出游戏时会安装，也可以现在重启。',
    'updates.state.readyManual': '{version} 已下载。准备好了，再重启安装。',
    'updates.state.error': '这次没能完成更新，请检查网络后再试。',
    'updates.failed.status': '暂时读不到更新状态，可以手动检查。',
    'updates.failed.check': '检查更新失败，请稍后再试。',
    'updates.failed.download': '下载没完成，请稍后再试。',
    'updates.failed.install': '这次没能安装，请稍后再试。',
    'updates.failed.preference': '没能保存自动更新设置，请再试一次。',

    // Desktop legacy controls
    'desktop.allowFriends': '允许朋友加入',
    'desktop.disconnectAll': '断开所有朋友',
    'desktop.newPwdPlaceholder': '新房间密码',
    'desktop.setPwd': '设置密码',
    'desktop.updatePwd': '修改密码',
    'desktop.clearPwd': '清除密码',
    'desktop.inviteAria': '邀请链接',

    // Legacy LAN lobby (lan-client.js & room-menu.js)
    'legacy.title': '局域网大厅',
    'legacy.desktopTitle': '桌面房间',
    'legacy.backSolo': '返回单机',
    'legacy.roomsAria': '选择房间',
    'legacy.roomTitle': '房间 {id}',
    'legacy.waitServer': '等待服务器',
    'legacy.phase.empty': '可创建',
    'legacy.phase.lobby': '等待开局',
    'legacy.phase.playing': '正在进行',
    'legacy.phase.results': '本局结算',
    'legacy.hostLine': '房主：{host}',
    'legacy.mapLine': '地图：{map}',
    'legacy.humansLine': '真人：{val}',
    'legacy.botsLine': 'BOT：{val}',
    'legacy.timeLine': '剩余时间：{time}',
    'legacy.unavailable': '暂不可加入',
    'legacy.joinTitle': '加入房间',
    'legacy.inviteTitle': '邀请朋友',
    'legacy.joinedTitle': '已加入',
    'legacy.nickLabel': '昵称',
    'legacy.appearanceLabel': '外观',
    'legacy.pwdPlaceholder': '房间密码',
    'legacy.joinCreate': '创建 / 加入',
    'legacy.createRoom': '创建房间',
    'legacy.joinResults': '加入结算区',
    'legacy.formHint': '昵称最长 24 个字符。空房由首位加入的玩家创建；进行中可以加入有真人空位的对局，保留当前 BOT 配置。',
    'legacy.desktopFormHint': '昵称最长 24 个字符。加入后会自动跟随房主换图。',
    'legacy.inviteAddr': '邀请地址',
    'legacy.membersTitle': '房间成员',
    'legacy.membersEmpty': '加入房间后查看成员',
    'legacy.scoresTitle': '本局战绩',
    'legacy.mapsAria': '地图',
    'legacy.noAiOpt': '无 AI (0)',
    'legacy.inviteLocalHelp': '当前是本机地址，队友无法使用。请用房主的局域网 IP 打开游戏，再分享这里的地址。',
    'legacy.inviteLanHelp': '点「复制」后发给同一局域网的朋友，对方用 Chrome 或 Edge 打开就能加入。两场对局共用此地址。',
    'legacy.memberCount': '真人 {online}/{max} · BOT {bots}{diff}',
    'legacy.online': '在线',
    'legacy.offline': '掉线',
    'legacy.mapReady': '地图已确认',
    'legacy.mapPending': '地图待确认',
    'legacy.hostRender': '房主渲染',
    'legacy.localRender': '本机渲染',
    'legacy.aiOpponents': '{count} 名 AI 对手',
    'legacy.aiDiff': '{diff}难度',
    'legacy.scoreLine': '{kills} 淘汰 · {deaths} 阵亡',
    'legacy.stClosed': '{disc} 你可以重试连接，或返回单机。',
    'legacy.stConnecting': '正在连接联机服务器…',
    'legacy.stResuming': '正在恢复房间 {id}…',
    'legacy.stJoining': '正在加入房间 {id}…',
    'legacy.stPickRoom': '选择一场对局，输入昵称后创建或加入。',
    'legacy.stFetching': '正在获取房间列表…',
    'legacy.stSyncing': '已加入，正在同步房间…',
    'legacy.stResultsHost': '本局已结束。返回等待区后可以选图并开启下一局。',
    'legacy.stResultsGuest': '本局已结束，等待房主返回等待区。',
    'legacy.stLayoutPending': '当前地图尚未确认。',
    'legacy.stLayoutCheck': '正在确认当前地图布局…',
    'legacy.stPlayingSync': '对局正在进行，正在同步你的玩家状态…',
    'legacy.stWaitHost': '已加入，等待房主选图并开始对局。',
    'legacy.stWaitConfirm': '等待在线玩家确认当前地图。',
    'legacy.stReady': '房间就绪。可单人开局，也可等待朋友加入。',
    'legacy.resumeRoom': '恢复房间 {id}',
    'legacy.joinedSummary': '已加入房间 {id}{name}{host}',
    'legacy.hostSuffix': ' · 房主',
    'legacy.backToWait': '返回等待区',
    'legacy.copyCtrlC': '请按 Ctrl+C',
    'legacy.rmChangeMap': '换图（结束本局）',
    'legacy.rmClosed': '已断开连接。',
    'legacy.rmConnecting': '正在连接桌面房间…',
    'legacy.rmFull': '房间已满。',
    'legacy.rmClosedJoin': '房主已关闭新加入。',
    'legacy.rmFillPwd': '请填写昵称和房间密码。',
    'legacy.rmFillProfile': '填写昵称并选择外观。',
    'legacy.rmChanging': '选择新地图并确认，所有玩家将一起结束本局。',
    'legacy.rmMenu': '选好地图即可开始，也可以先邀请朋友。',
    'legacy.rmWaiting': '等待房主开始对局。',
    'legacy.rmResultsHost': '本局结束。可再来一局或选择新图。',
    'legacy.rmResultsGuest': '本局结束，等待房主开始下一局。',
    'legacy.rmLoading': '加载地图并预热画面中…',
    'legacy.rmPickNewMap': '请选择新地图',
    'legacy.rmStartNext': '开始下一局',
    'legacy.rmCancelMap': '取消换图',

    // Armory 3D Showcase
    'armory.title': '夜汐军械库 · 3D 建模与动作展示台',
    'armory.canvasAria': '夜汐军械库 3D 武器与手部展示视口',
    'armory.viewAria': '观察视角切换',
    'armory.viewFps': '第一人称实战视角',
    'armory.viewOrbit': '360° 自由审视',
    'armory.lightAria': '展示台光照切换',
    'armory.lightCyber': '夜汐雨夜光照',
    'armory.lightHarbor': '余烬港晴天光照',
    'armory.back': '返回游戏',
    'armory.dockAria': '武器与外观配置面板',
    'armory.catHeading': '展示品类',
    'armory.catAria': '武器与手部品类',
    'armory.cat.knife': '蝴蝶刀',
    'armory.cat.rifle': '未来步枪',
    'armory.cat.sniper': '未来狙击枪',
    'armory.cat.hands': '双手特写',
    'armory.cat.character': '人物形象',
    'armory.fullBodyBadge': '360° 全身',
    'armory.presetsHeading': '一键套装方案',
    'armory.agentHeading': '人物形象 <small>(同步手部)</small>',
    'armory.handsHeading': '手部与人物 <small>(1/2/3)</small>',
    'armory.weaponFinishHeading': '{category}外观 <small>(1/2/3)</small>',
    'armory.syncHandTag': '同步手部 #{index}',
    'armory.agentNote': '当前搭配「{hand}」。按 1/2/3 预览，应用后同步切换第一人称双手和其他玩家看到的角色，房间配色不变。',
    'armory.handSlotTag': '方案 #{index}',
    'armory.handsNote': '双手特写模式：支持 5 种独立手势平滑过渡与 360° 审视，并同步绑定全身形象「{agent}」。',
    'armory.pairedWith': '搭配：{hand}',
    'armory.handSleeveNote': '手部护臂 · {desc}',
    'armory.applyBtn': '应用当前搭配到主游戏',
    'armory.appliedBtn': '已应用到主游戏',
    'armory.appliedToast': '已保存当前武器、手部与人物搭配 · 返回游戏即可生效',
    'armory.orbitHint': '左键拖拽 360° 审视 · 滚轮缩放 · 双击复位视角',
    'armory.autoSpin': '自动旋转',
    'armory.resetView': '重置角度',
    'armory.actionBarAria': '武器动作演示触发栏',
    'armory.scopePreviewToast': '开镜预览：{name} · 按 1/2/3 切换款式，左键试射',
    'armory.scopeSwitchToast': '已切换 {index} 号瞄准镜：{name}',
    'armory.act.draw': '切刀甩出',
    'armory.act.inspectKnife': '检视蝴蝶刀',
    'armory.act.slash': '轻挥连击',
    'armory.act.heavy': '爆发重刺',
    'armory.act.fire': '开火光效',
    'armory.act.aim': '瞄准姿态',
    'armory.act.reload': '换弹动画',
    'armory.act.inspectWeapon': '检视武器',
    'armory.act.scope': '开镜效果预览',
    'armory.act.aimSniper': '举枪姿态',
    'armory.act.poseRelaxed': '自然备战',
    'armory.act.poseKnifeGrip': '握刀手势',
    'armory.act.poseKnifePinch': '甩刀张指',
    'armory.act.poseKnifeSplay': '转刀舒展',
    'armory.act.poseGunRight': '持枪握姿',
    'armory.act.charReady': '持枪戒备',
    'armory.act.charAim': '举枪瞄准',
    'armory.act.charRun': '战术冲刺',
    'armory.act.charCrouch': '战术下蹲',
    'armory.act.charKnife': '近战拔刀',
    'armory.key.lmbJ': '左键/J',
    'armory.key.rmbK': '右键/K',
    'armory.key.lmbSpace': '左键/Space',
    'armory.key.rmbV': '右键/V',
    'armory.key.rmbZ': '右键/Z',

    // Kill-Finisher Lab (kill-demo.html / src/kill-demo.js)
    'kd.docTitle': '余烬港 · 击杀特效实验室 (Kill-Finisher 3D + Audio Lab)',
    'kd.canvasAria': '余烬港击杀特效 3D 实验室视口',
    'kd.title': '余烬港 · 击杀特效实验室',
    'kd.backdropAria': '光照与场景切换',
    'kd.backdropCyber': '霓虹夜汐',
    'kd.backdropHarbor': '白昼旧港',
    'kd.qualityAria': '特效质量档位',
    'kd.navArmory': '军械库',
    'kd.navGame': '主游戏',
    'kd.dockAria': '击杀特效控制面板',
    'kd.sec1': '皮肤专属击杀特效 (1-6)',
    'kd.sec1Aria': '选择武器皮肤击杀特效',
    'kd.sec2': '打击与连杀测试',
    'kd.fireBtn': '开火击杀',
    'kd.chainBtn': '1x–5x 连杀',
    'kd.bodyBtn': '躯干击杀',
    'kd.headBtn': '精准爆头',
    'kd.sightlineOn': '视线活靶：开',
    'kd.sightlineOff': '视线活靶：关',
    'kd.camReset': '重置镜头',
    'kd.sec3': '慢动作与单帧审视',
    'kd.pause': '暂停',
    'kd.resume': '继续',
    'kd.sec4': '击杀音效与实时电平',
    'kd.soundOn': '声音：开',
    'kd.soundMuted': '已静音',
    'kd.volAria': '击杀音效音量',
    'kd.waveAria': '实时音频波形',
    'kd.hint': '左键点击视口开火击杀 · 拖拽旋转视角 · 滚轮缩放 · 无指针锁定',
    'kd.stagesAria': '三阶段毫秒级演出进度',
    'kd.stage1': '1. 0–45ms 冲击',
    'kd.stage2': '2. 45–380ms 演出',
    'kd.stage3': '3. 380–850ms 退场',
    'kd.headshotPill': '爆头',
    'kd.streak.1': '击杀',
    'kd.streak.2': '双杀 · DOUBLE',
    'kd.streak.3': '三杀 · TRIPLE',
    'kd.streak.4': '四杀 · QUADRA',
    'kd.streak.5': '五杀 · ACE',
  },

  en: {
    'app.title': 'Ember Quay',
    'app.brandSub': 'TACTICAL ARENA',
    'lang.label': 'Language',
    'lang.zh': '简体中文',
    'lang.en': 'English',
    'lang.switchAria': 'Switch interface language',

    // Top bar & modes
    'mode.switchAria': 'Game mode',
    'mode.solo': 'Solo',
    'mode.lan': 'LAN Play',
    'mode.lanInfo': 'LAN Play?',
    'topbar.loadout': 'Loadout',
    'topbar.settings': 'Settings',
    'topbar.roomOpen': 'Room Open · {count}/4',
    'topbar.copy': 'Copy',
    'topbar.copied': '✓ Copied',

    // Solo start
    'solo.rulesMode': 'Free-For-All',
    'solo.rulesWin': '5 min or first to 30 KOs',
    'solo.rulesRespawn': '2s respawn',
    'solo.pickDistrict': 'Select Arena',
    'solo.pickNextDistrict': 'Next Arena',
    'solo.pickMap': 'Select Map',
    'solo.mapCurrent': 'Active',
    'solo.loadoutLine': 'Primary: {weapon} · Melee: Balisong',
    'solo.skinLine': 'Active Style: {skin}',
    'solo.customSkin': 'Custom Mix',
    'solo.change': 'Change',
    'solo.start': 'Start Match',
    'solo.enter': 'Enter Match',
    'solo.startHint': 'Click to deploy · Press Esc anytime to pause',
    'solo.leaveLegacy': 'Leave Match & Return to Lobby',
    'solo.legacyDesc': 'Battle everyone in the room. Score eliminations with automatic respawn.',

    // Bot config bar
    'bot.difficulty': 'Bot Skill',
    'bot.count': 'Bots',
    'bot.decAria': 'Decrease bot count',
    'bot.incAria': 'Increase bot count',
    'bot.countVal': '{count} Bots',
    'bot.countNone': 'No Bots',
    'bot.summary': '{count} Bots · {diff}',
    'bot.summaryNone': 'No Bots · Free Roam',

    // Primary weapons
    'weapon.rifle.name': 'EQ-17 Rifle',
    'weapon.rifle.role': 'ASSAULT',
    'weapon.rifle.desc': 'Built for street skirmishes and sustained fire. Hold RMB to steady your aim.',
    'weapon.sniper.name': 'NT-90 Sniper',
    'weapon.sniper.role': 'PRECISION',
    'weapon.sniper.desc': 'Click RMB to scope in for precision shots; auto-unscopes after firing.',
    'weapon.knife.name': 'Balisong',
    'weapon.selected': 'Equipped',
    'weapon.select': 'Equip',

    // Style categories
    'style.cat.hand': 'Agent / Hands',
    'style.cat.knife': 'Knife',
    'style.cat.rifle': 'Rifle',
    'style.cat.sniper': 'Sniper',

    // Dyes
    'dye.0': 'Ocean Blue',
    'dye.1': 'Brick Red',
    'dye.2': 'Violet',
    'dye.3': 'Amber Gold',
    'dye.chooseAria': 'Choose agent color',
    'dye.selected': 'Selected: {name}',

    // HUD
    'hud.modeSolo': 'SOLO FFA',
    'hud.modeLan': 'LAN FFA',
    'hud.kills': 'KOs',
    'hud.deaths': 'Deaths',
    'hud.radarProximity': 'PROXIMITY',
    'hud.radarAria': '{name} Radar',
    'hud.obBanner': 'Free-For-All: First to 30 KOs or highest score in 5 min · 2s respawn',
    'hud.feedAria': 'Elimination feed',
    'hud.respawning': 'RESPAWNING',
    'hud.respawnUnit': 'sec to redeploy',
    'hud.respawnTip': 'Press {key} after respawning to swap loadout or skins',
    'hud.obMove': 'Move',
    'hud.obCombat': '{lmb} Fire / {rmb} Aim',
    'hud.obSwap': 'Swap Weapon',
    'hud.lmb': 'LMB',
    'hud.rmb': 'RMB',
    'hud.wheel': 'Wheel',
    'hud.vitals': 'Health',
    'hud.vitalsEn': 'VITALS',
    'hud.hp': 'HP',
    'hud.postureStanding': 'STANCE / STANDING',
    'hud.postureCrouched': 'STANCE / CROUCHED',
    'hud.primarySlot': 'Primary',
    'hud.meleeSlot': 'Melee',
    'hud.magReserve': 'MAG / RESERVE',
    'hud.waitingRespawn': 'Respawning…',
    'hud.equipping': 'Drawing…',
    'hud.knifeHint': 'LMB Slash · RMB Heavy · {key} Inspect',
    'hud.reloading': 'Reloading…',
    'hud.ammoEmpty': 'Out of Ammo',
    'hud.pressReload': 'Press {key} to Reload',
    'hud.boltingCancel': 'Cycling · RMB Cancel Re-scope',
    'hud.bolting': 'Cycling Bolt…',
    'hud.rmbUnscope': 'RMB Unscope',
    'hud.rmbScope': 'RMB Scope',
    'hud.shortcutScores': 'Scores',
    'hud.shortcutLoadout': 'Loadout',
    'hud.pause': 'Pause',
    'hud.matchMenu': 'Match Menu',
    'hud.boardAria': 'Scoreboard',
    'hud.boardTitle': 'Scoreboard',
    'hud.boardHold': 'Hold',
    'hud.colRank': 'Rank',
    'hud.colPlayer': 'Player',
    'hud.colRole': 'Role',
    'hud.colKills': 'KOs',
    'hud.colDeaths': 'Deaths',
    'hud.headshotAria': 'Headshot',
    'hud.offlineSuffix': ' (Offline)',

    // Footer controls strip
    'strip.move': 'Move',
    'strip.fire': 'Fire',
    'strip.aim': 'Aim / Heavy',
    'strip.swap': 'Swap',
    'strip.allControls': 'All Controls',

    // LAN host & join
    'lan.modeAria': 'LAN mode',
    'lan.tabHost': 'Host Room',
    'lan.tabJoin': 'Join Friend',
    'lan.statusOpen': 'Open · {count}/4',
    'lan.syncedMap': 'Synced Map · {map}',
    'lan.offLead': 'Open a local LAN room in one click with automatic network selection.',
    'lan.offSub': 'Share the invite link with friends on the same Wi-Fi — they join straight from a browser with no install.',
    'lan.openInvite': 'Open LAN Invite',
    'lan.offHintBots': 'Up to 4 players + {count} {diff} bots · Friends can drop in anytime',
    'lan.offHintNoBots': 'Up to 4 players (no bots) · Friends can drop in anytime',
    'lan.inviteAria': 'LAN invite link',
    'lan.copyLink': 'Copy Link',
    'lan.copiedToast': 'Invite link copied! Share it with friends on the same Wi-Fi.',
    'lan.helpToggle': 'Can\'t Connect? {arrow}',
    'lan.helpTitle': 'Quick Troubleshooting (3 Steps)',
    'lan.helpStep1Lead': 'Using multiple networks? Switch the shared address in one click: ',
    'lan.helpCycleNic': 'Switch LAN Address',
    'lan.helpCurNic': ' (Current: {nic})',
    'lan.helpStep2': 'Make sure everyone is on the same router or Wi-Fi (avoid isolated guest/campus Wi-Fi).',
    'lan.helpStep3': 'If Windows Firewall prompts, check "Private networks" and allow access.',
    'lan.cfgToggle': 'Room Settings {arrow}',
    'lan.dropinSoloBots': 'No need to wait — start with {count} {diff} bots while friends drop in anytime',
    'lan.dropinSoloNoBots': 'No bots configured — warm up on the map while friends drop in anytime',
    'lan.dropinFriends': '{count} friend(s) in room — everyone deploys together on start',
    'lan.pwdLabel': 'Room Password (Optional)',
    'lan.pwdPlaceholder': 'Leave blank for no password',
    'lan.pwdSave': 'Save',
    'lan.pwdUpdate': 'Update',
    'lan.pwdClear': 'Clear',
    'lan.nicLabel': 'LAN Share Address',
    'lan.nicLocalFallback': 'Local Address',
    'lan.nicVirtual': ' (Virtual)',
    'lan.closeInvite': 'Close LAN Invite',
    'lan.disconnectAll': 'Disconnect All Friends ({count})',
    'lan.rosterLabel': 'Players:',
    'lan.hostYou': 'Host (You)',
    'lan.youSuffix': ' (You)',
    'lan.kick': 'Kick',
    'lan.kickTitle': 'Remove from room',
    'lan.rosterBots': '+ {count} Bots ({diff})',
    'lan.rosterNoBots': 'No Bots (PvP Only)',
    'lan.rosterPwd': 'Password Set',
    'lan.statsTooltip': '{games} Matches · {kills} KOs · {deaths} Deaths · {wins} Wins',

    // Desktop guest join & waiting
    'dg.lead': 'Paste a friend\'s invite link or enter their LAN IPv4 address to join.',
    'dg.localRender': 'Local Render · Native',
    'dg.addrLabel': 'Invite Link or LAN Address',
    'dg.addrPlaceholder': 'e.g. 192.168.1.88 or http://192.168.1.88:4174/?lan=1',
    'dg.connect': 'Connect',
    'dg.connecting': 'Connecting…',
    'dg.pwdLabel': 'Room Password Required',
    'dg.pwdPlaceholder': 'Enter the room password from the host',
    'dg.nickLabel': 'Your Nickname',
    'dg.nickPlaceholder': 'Enter your nickname',
    'dg.dyeLabel': 'Agent Color',
    'dg.roomConnected': '{host}\'s Room · Connected',
    'dg.hostPaused': 'Paused by Host',
    'dg.waitStart': 'Waiting for host to start…',
    'dg.hostTag': 'Host · {host}',
    'dg.waitProfileLabel': 'You can update your nickname and color while waiting (syncs live)',
    'dg.waitNickPlaceholder': 'Edit nickname',
    'dg.waitLoadout': 'Loadout ({weapon} · {skin})',
    'dg.leaveRoom': 'Leave Room',

    // Browser guest join / waiting / recovery
    'guest.badgeJoin': 'Join LAN Match',
    'guest.connecting': 'Connecting to host room…',
    'guest.connectingNote': 'Lightweight direct connection — fetching current map and open seats',
    'guest.joinedHost': 'Joined Host Room',
    'guest.hostRender': 'Host-Rendered (Low GPU)',
    'guest.localRenderLowLat': 'Local Render (Low Latency)',
    'guest.waitProfileLabel': 'Edit your nickname and color while waiting (syncs live without reconnecting)',
    'guest.disconnected': 'Connection Lost',
    'guest.closedTitle': 'Host Not Accepting New Players',
    'guest.disconnectedDetail': 'Could not reach the host room. Make sure the host is still running on the same Wi-Fi.',
    'guest.closedDetail': 'The host has paused new joins. Try reconnecting later.',
    'guest.pillDisconnected': 'Disconnected',
    'guest.pillClosed': 'Room Closed',
    'guest.retry': 'Retry Connection',
    'guest.soloFallback': 'Solo Practice (Local)',
    'guest.aiSummary': '{count} {diff} Bots',
    'guest.statusFull': 'Room Full ({humans}/{max})',
    'guest.statusInMatch': 'Live · Drop-in Open',
    'guest.statusWaiting': 'Waiting to Start',
    'guest.rateLimit': '{problem} Wait {sec}s before trying again.',
    'guest.rateLimitFallback': 'Too many attempts.',
    'guest.roomInfo': '{host}\'s Room · Players {humans}/{max} · {ai}',
    'guest.nickLabel': 'Your Nickname',
    'guest.dyeTitle': 'Choose Agent Color',
    'guest.fullButton': 'Room Full ({humans}/{max}) · Cannot Join',
    'guest.joining': 'Joining…',
    'guest.joinInMatch': 'Join Live Match',
    'guest.joinMatch': 'Join Match',

    // Loading & Ready Gate
    'loading.title': 'Preparing Arena…',
    'loading.titleMap': 'Preparing {map}…',
    'loading.sub': 'Syncing map geometry and warming shaders',
    'loading.videoTitle': 'Connecting to host video stream…',
    'loading.videoSub': 'Waiting for first video frame',
    'ready.sourceSynced': 'Match Synced',
    'ready.sourceHostRender': 'Host-Rendered',
    'ready.sourceLocalRender': 'Local Render',
    'ready.title': 'Ready · Click Anywhere to Deploy',
    'ready.sub': 'Click the button or anywhere on screen to lock mouse and enter combat',
    'ready.subSource': '{source} · Click anywhere or press below to enter combat',
    'ready.enter': 'Enter Combat',

    // Pause menu
    'pause.badgePaused': 'Paused',
    'pause.badgeLive': 'Match Live (Action Does Not Pause)',
    'pause.descPaused': 'Match paused. Click Resume to lock your mouse again.',
    'pause.descLive': 'LAN match is still live. Click Resume to lock your mouse again.',
    'pause.resume': 'Resume Match',
    'pause.copyInvite': 'Copy Invite Link',
    'pause.copiedInvite': '✓ Invite Link Copied',
    'pause.playersCount': '{count}/4 Players',
    'pause.loadout': 'Loadout',
    'pause.changeMap': 'Change Map (Current: {map})',
    'pause.changeMapPlain': 'Change Map',
    'pause.confirmMap': 'End Match & Switch to {map}',
    'pause.confirmMapDefault': 'End Match & Switch Map',
    'pause.roomMgr': 'Room Management',
    'pause.restart': 'Restart Match',
    'pause.backMenu': 'Main Menu',
    'pause.returnRoom': 'End Match & Return to Lobby (Keep Friends)',
    'pause.toSolo': 'Switch to Solo Mode',

    // Results & Error
    'results.title': 'Match Over',
    'results.aria': 'Match Results',
    'results.guestNote': 'Match finished. Waiting for host to start the next round…',
    'results.replay': 'Play Again',
    'results.returnRoom': 'Return to Lobby',
    'error.title': 'Unable to Enter Match',
    'error.default': 'Failed to start the game. Please refresh the page.',
    'error.backLan': 'Back to LAN Lobby',

    // Settings drawer
    'settings.aria': 'Match Settings',
    'settings.title': 'Graphics & Controls',
    'settings.closeAria': 'Close settings',
    'settings.quality': 'Graphics Quality',
    'settings.renderMode': 'Render Mode',
    'settings.q.auto': 'Auto (Recommended)',
    'settings.q.autoPick': 'Auto (Active: {name})',
    'settings.q.ultra': 'Ultra 2K Supersampled',
    'settings.q.high': 'High',
    'settings.q.balanced': 'Balanced',
    'settings.q.fast': 'Fast',
    'settings.frameRate': 'Frame Rate',
    'settings.fps.full': 'Match Display',
    'settings.fps.half': 'Half Rate (Power Save)',
    'settings.volume': 'Master Volume',
    'settings.sensitivity': 'Mouse Sensitivity',
    'settings.killFx': 'Kill-Finisher VFX',
    'settings.killFx.full': 'Full',
    'settings.killFx.clean': 'Clean',
    'settings.killFx.off': 'Off',
    'settings.crosshair': 'Crosshair',
    'settings.crosshair.cross': 'Cross',
    'settings.crosshair.dot': 'Dot',
    'settings.autoRezoom': 'Auto Re-scope After Sniper Shot',
    'settings.on': 'On',
    'settings.off': 'Off',
    'settings.controls': 'Keybindings',
    'settings.editBindings': 'Edit Controls',
    'settings.armory': '3D Armory',
    'settings.openArmory': 'Open 3D Showcase',
    'settings.f11Hint': 'Press F11 anytime on desktop to toggle Fullscreen / Windowed',

    // Reconnect overlay
    'rc.title': 'Connection Hiccup — Reconnecting…',
    'rc.desc': '8-second seat protection active. Your slot, color, and match score are preserved.',
    'rc.step': 'Try {n} ({sec}s)',
    'rc.trying': 'Retrying…',
    'rc.tried': 'Tried',
    'rc.standby': 'Queued',
    'rc.cancel': 'Cancel & Leave',

    // Backpack dialog
    'bp.title': 'Loadout & Cosmetics',
    'bp.closeAria': 'Close loadout and cosmetics',
    'bp.close': 'Close',
    'bp.desc': 'Choose your primary weapon and visual finishes. Syncs immediately in lobby and matches. Melee is always the Balisong.',
    'bp.descLive': 'Choose your primary weapon and finishes. LAN match stays live; melee is fixed to the Balisong.',
    'bp.styleHeading': 'Custom Finishes',
    'bp.presetsAria': 'Full loadout presets',
    'bp.catAria': '{label} finishes',
    'bp.footerSelect': '{k1} {k2} Pick Primary',
    'bp.footerArmory': 'Open 3D Armory Showcase ↗',
    'bp.footerClose': '{kb} / {esc} Close',

    // Keybindings dialog
    'bind.title': 'All Keybindings',
    'bind.desc': 'Click an action, then press a new key. Press Esc to cancel.',
    'bind.rightClick': 'Hold to ADS (Rifle) / Click to Scope (Sniper) / Heavy Stab (Knife)',
    'bind.fixed': 'LMB Attack · RMB {rmb} · Wheel Switch Weapon · Esc {esc}{f11} (Fixed)',
    'bind.f11Part': ' · F11 Fullscreen',
    'bind.reset': 'Reset Defaults',
    'bind.cancel': 'Cancel',
    'bind.swap': 'Swap Keys',
    'bind.conflict': '{key} is already bound to "{action}". Swap keys or press another key.',
    'bind.prompt': 'Press a new key for "{action}", or Esc to cancel.',
    'bind.invalid': 'That key cannot be bound. Choose letters, digits, arrows, Space, Tab, Shift, or Ctrl.',

    // Confirm & Web LAN dialogs
    'confirm.title': 'Confirm Action',
    'confirm.cancel': 'Cancel',
    'confirm.ok': 'Confirm',
    'confirm.keepLan': 'Stay in LAN Room',
    'confirm.closeRoom': 'Close Room',
    'weblan.title': 'About LAN Multiplayer',
    'weblan.body1': 'To host a LAN match, use the <strong>Windows Desktop App</strong>, or open an invite link shared by a host.',
    'weblan.body2': 'This standalone web page has no local LAN host running, but you can play the full 6-arena Solo Free-For-All right here.',
    'weblan.ok': 'Got It',

    // Main.js dynamic toasts / notices / errors
    'main.drawingMap': 'Loading {map}…',
    'main.surfaceAria': '{map} 3D Game Viewport',
    'main.webglError': 'Could not initialize WebGL 2. Use an up-to-date Chrome or Edge with hardware acceleration enabled.',
    'main.mapVersionError': 'Map version does not match the host. Return to the LAN lobby and rejoin.',
    'main.mapVersionOrDisc': 'Map version mismatch or connection lost — could not confirm map.',
    'main.mapInitError': 'Map failed to initialize. Refresh the page and try again.',
    'main.mapInitBootError': 'Map failed to initialize. Refresh the page or try an up-to-date Chrome / Edge.',
    'main.roomFullError': 'Room is full (4/4) and cannot accept more players.',
    'main.connectFailed': 'Could not connect to that LAN address. Verify the host room is open on the same Wi-Fi.',
    'main.undoInviteClosed': 'LAN invite closed — previously shared links are no longer valid',
    'main.undoReopen': 'Reopen',
    'main.toastInviteOpen': 'LAN invite opened{nic}',
    'main.toastInviteNic': ' (auto-selected {name} · {addr})',
    'main.toastInviteClosed': 'LAN invite closed',
    'main.toastInviteClosedFriends': 'Closed LAN invite and disconnected {count} friend(s)',
    'main.confirmCloseTitle': 'Close LAN Room?',
    'main.confirmCloseBody': '{count} friend(s) are currently in your room{names}. Closing the LAN invite will disconnect everyone.',
    'main.confirmCloseBtn': 'Close & Disconnect Friends',
    'main.toastNicSwitched': 'LAN share address switched to {target}',
    'main.toastPwdUpdated': 'Room password updated',
    'main.toastPwdCleared': 'Room password cleared (public room)',
    'main.toastDiscAll': 'Disconnected all {count} friend(s); room remains open',
    'main.confirmSoloTitle': 'Close Room & Switch to Solo?',
    'main.confirmSoloBody': '{count} friend(s) are in your room{names}. Switching to Solo will close the room and disconnect them.',
    'main.confirmSoloBtn': 'Close & Switch to Solo',
    'main.joinEmptyAddr': 'Enter a friend\'s LAN IPv4 (e.g. 192.168.1.88) or paste a full invite link.',
    'main.joinBadAddr': 'Invalid address format. Enter a private IPv4 (e.g. 192.168.1.88) or full http:// invite URL.',
    'main.confirmSwitchRoomTitle': 'Close Your Room & Join Friend?',
    'main.confirmSwitchRoomBody': '{count} friend(s) are in your room{names}. Joining another room will close yours and disconnect them.',
    'main.confirmKeepMyRoom': 'Keep My Room',
    'main.confirmSwitchRoomBtn': 'Close & Join Friend',
    'main.toastSoloFallback': 'Switched to local Solo mode — practice all 6 arenas anytime',
    'main.toastJoinedMatch': '{name} joined the match',
    'main.lockFailed': 'Could not lock mouse pointer. Bring this tab to the foreground and click again (Chrome or Edge recommended).',
    'main.noPointerLock': 'This browser does not support Pointer Lock. Open the game in desktop Chrome or Edge.',
    'main.noticeLanFfa': 'LAN FREE-FOR-ALL · ELIMINATE ANY RIVAL TO SCORE',
    'main.noticeSoloFfa': 'SOLO FREE-FOR-ALL · ELIMINATE ANY RIVAL TO SCORE',
    'main.contextLost': 'Browser released GPU resources. Please refresh to restart.',
    'main.respawned': 'RESPAWNED',
    'main.hostBackToLobby': 'Host returned to the waiting room. Click "Back to LAN Lobby" for the next round.',
    'main.hostDisconnected': 'Lost connection to the host. Return to the LAN lobby to retry.',
    'main.warmFailed': 'Shader warmup failed. Please refresh and try again.',
    'main.syncedInProgress': 'Live match synced. Click "Enter Match" to lock your mouse.',
    'main.bootNoLan': 'No local LAN server detected on this page — switched to Solo mode',
    'main.videoAria': 'Live host-rendered gameplay stream',

    // Lobby version information and desktop updater
    'updates.entry': 'Version & Updates',
    'updates.entryWithUpdate': 'Version & Updates, new version available',
    'updates.version': 'Version {version}',
    'updates.close': 'Close',
    'updates.desktop': 'Desktop Updates',
    'updates.check': 'Check for Updates',
    'updates.download': 'Download This Update',
    'updates.install': 'Restart & Install Now',
    'updates.automaticLabel': 'Download automatically and install when I quit',
    'updates.automaticHelp': 'With this off, you can still check for updates and decide when to download and install.',
    'updates.state.disabled': 'This desktop build doesn’t support in-app updates.',
    'updates.state.idle': 'You can check for a new version anytime.',
    'updates.state.checking': 'Checking for updates…',
    'updates.state.current': 'You’re already on the latest version.',
    'updates.state.available': 'Version {version} is available.',
    'updates.state.downloading': 'Downloading {version} · {percent}%',
    'updates.state.ready': '{version} is downloaded. It will install when you quit, or you can restart now.',
    'updates.state.readyManual': '{version} is downloaded. Restart to install it when you’re ready.',
    'updates.state.error': 'The update couldn’t finish. Check your connection and try again.',
    'updates.failed.status': 'Couldn’t read the update status. You can still check manually.',
    'updates.failed.check': 'Couldn’t check for updates. Please try again later.',
    'updates.failed.download': 'Couldn’t finish downloading. Please try again later.',
    'updates.failed.install': 'Couldn’t install the update. Please try again later.',
    'updates.failed.preference': 'Couldn’t save your update preference. Please try again.',

    // Desktop legacy controls
    'desktop.allowFriends': 'Allow Friends to Join',
    'desktop.disconnectAll': 'Disconnect All Friends',
    'desktop.newPwdPlaceholder': 'New room password',
    'desktop.setPwd': 'Set Password',
    'desktop.updatePwd': 'Change Password',
    'desktop.clearPwd': 'Clear Password',
    'desktop.inviteAria': 'Invite link',

    // Legacy LAN lobby (lan-client.js & room-menu.js)
    'legacy.title': 'LAN Lobby',
    'legacy.desktopTitle': 'Desktop Room',
    'legacy.backSolo': 'Back to Solo',
    'legacy.roomsAria': 'Select room',
    'legacy.roomTitle': 'Room {id}',
    'legacy.waitServer': 'Waiting for server',
    'legacy.phase.empty': 'Open',
    'legacy.phase.lobby': 'Waiting',
    'legacy.phase.playing': 'In Match',
    'legacy.phase.results': 'Results',
    'legacy.hostLine': 'Host: {host}',
    'legacy.mapLine': 'Map: {map}',
    'legacy.humansLine': 'Players: {val}',
    'legacy.botsLine': 'Bots: {val}',
    'legacy.timeLine': 'Time Left: {time}',
    'legacy.unavailable': 'Unavailable',
    'legacy.joinTitle': 'Join Room',
    'legacy.inviteTitle': 'Invite Friends',
    'legacy.joinedTitle': 'Joined',
    'legacy.nickLabel': 'Nickname',
    'legacy.appearanceLabel': 'Color',
    'legacy.pwdPlaceholder': 'Room password',
    'legacy.joinCreate': 'Create / Join',
    'legacy.createRoom': 'Create Room',
    'legacy.joinResults': 'Join Results',
    'legacy.formHint': 'Up to 24 characters. The first player creates an empty room; live matches accept drop-ins while keeping current bot settings.',
    'legacy.desktopFormHint': 'Up to 24 characters. You will follow the host automatically when they switch maps.',
    'legacy.inviteAddr': 'Invite URL',
    'legacy.membersTitle': 'Players',
    'legacy.membersEmpty': 'Join a room to see players',
    'legacy.scoresTitle': 'Match Scoreboard',
    'legacy.mapsAria': 'Maps',
    'legacy.noAiOpt': 'No Bots (0)',
    'legacy.inviteLocalHelp': 'This is a localhost address — teammates cannot reach it. Open the game via your LAN IP before sharing.',
    'legacy.inviteLanHelp': 'Click "Copy" and share with friends on the same LAN. They can join directly in Chrome or Edge.',
    'legacy.memberCount': 'Players {online}/{max} · Bots {bots}{diff}',
    'legacy.online': 'Online',
    'legacy.offline': 'Offline',
    'legacy.mapReady': 'Map Ready',
    'legacy.mapPending': 'Confirming Map',
    'legacy.hostRender': 'Host Render',
    'legacy.localRender': 'Local Render',
    'legacy.aiOpponents': '{count} AI Bots',
    'legacy.aiDiff': '{diff} Skill',
    'legacy.scoreLine': '{kills} KOs · {deaths} Deaths',
    'legacy.stClosed': '{disc} Retry connecting or return to Solo.',
    'legacy.stConnecting': 'Connecting to LAN server…',
    'legacy.stResuming': 'Resuming Room {id}…',
    'legacy.stJoining': 'Joining Room {id}…',
    'legacy.stPickRoom': 'Pick a room and enter your nickname to create or join.',
    'legacy.stFetching': 'Fetching room list…',
    'legacy.stSyncing': 'Joined — syncing room…',
    'legacy.stResultsHost': 'Match ended. Return to the waiting room to pick a map and start again.',
    'legacy.stResultsGuest': 'Match ended. Waiting for host to return to the waiting room.',
    'legacy.stLayoutPending': 'Current map is not confirmed yet.',
    'legacy.stLayoutCheck': 'Verifying map layout…',
    'legacy.stPlayingSync': 'Match is live — syncing your player state…',
    'legacy.stWaitHost': 'Joined. Waiting for host to select a map and start.',
    'legacy.stWaitConfirm': 'Waiting for online players to confirm the map.',
    'legacy.stReady': 'Room ready. Start solo now or wait for friends to join.',
    'legacy.resumeRoom': 'Resume Room {id}',
    'legacy.joinedSummary': 'Joined Room {id}{name}{host}',
    'legacy.hostSuffix': ' · Host',
    'legacy.backToWait': 'Return to Waiting Room',
    'legacy.copyCtrlC': 'Press Ctrl+C',
    'legacy.rmChangeMap': 'Change Map (End Match)',
    'legacy.rmClosed': 'Disconnected.',
    'legacy.rmConnecting': 'Connecting to desktop room…',
    'legacy.rmFull': 'Room is full.',
    'legacy.rmClosedJoin': 'Host is not accepting new players.',
    'legacy.rmFillPwd': 'Enter your nickname and room password.',
    'legacy.rmFillProfile': 'Enter your nickname and choose a color.',
    'legacy.rmChanging': 'Select a new map and confirm — this will end the current match for everyone.',
    'legacy.rmMenu': 'Pick a map to start, or invite friends first.',
    'legacy.rmWaiting': 'Waiting for host to start the match.',
    'legacy.rmResultsHost': 'Match over. Play again or pick a new map.',
    'legacy.rmResultsGuest': 'Match over. Waiting for host to start the next round.',
    'legacy.rmLoading': 'Loading map and warming shaders…',
    'legacy.rmPickNewMap': 'Select a new map',
    'legacy.rmStartNext': 'Start Next Match',
    'legacy.rmCancelMap': 'Cancel Map Change',

    // Armory 3D Showcase
    'armory.title': 'Night Tide Armory · 3D Model & Motion Showcase',
    'armory.canvasAria': 'Night Tide Armory 3D weapon and hands showcase viewport',
    'armory.viewAria': 'Camera view mode',
    'armory.viewFps': 'First-Person View',
    'armory.viewOrbit': '360° Free Orbit',
    'armory.lightAria': 'Studio lighting preset',
    'armory.lightCyber': 'Night Tide Rain',
    'armory.lightHarbor': 'Ember Quay Sun',
    'armory.back': 'Back to Game',
    'armory.dockAria': 'Weapon and cosmetics dock',
    'armory.catHeading': 'Category',
    'armory.catAria': 'Weapon and character categories',
    'armory.cat.knife': 'Butterfly Knife',
    'armory.cat.rifle': 'Assault Rifle',
    'armory.cat.sniper': 'Sniper Rifle',
    'armory.cat.hands': 'Hands Close-Up',
    'armory.cat.character': 'Agent Model',
    'armory.fullBodyBadge': '360° Full Body',
    'armory.presetsHeading': 'One-Click Sets',
    'armory.agentHeading': 'Agent Model <small>(Synced w/ Hands)</small>',
    'armory.handsHeading': 'Hands & Agent <small>(1/2/3)</small>',
    'armory.weaponFinishHeading': '{category} Finish <small>(1/2/3)</small>',
    'armory.syncHandTag': 'Synced Hands #{index}',
    'armory.agentNote': 'Paired with "{hand}". Press 1/2/3 to preview; applying syncs both first-person hands and your third-person agent model while keeping your room color.',
    'armory.handSlotTag': 'Preset #{index}',
    'armory.handsNote': 'Hands Close-Up: smooth blending across 5 gestures with 360° inspection, synced to full-body agent "{agent}".',
    'armory.pairedWith': 'Paired: {hand}',
    'armory.handSleeveNote': 'Gloves & Sleeves · {desc}',
    'armory.applyBtn': 'Apply Loadout to Game',
    'armory.appliedBtn': 'Applied to Main Game',
    'armory.appliedToast': 'Saved weapon, glove, and agent styles · Ready in main game',
    'armory.orbitHint': 'Left-drag to orbit 360° · Scroll to zoom · Double-click to reset',
    'armory.autoSpin': 'Auto-Spin',
    'armory.resetView': 'Reset View',
    'armory.actionBarAria': 'Weapon motion showcase triggers',
    'armory.scopePreviewToast': 'Scope Preview: {name} · Press 1/2/3 to switch styles, LMB to test fire',
    'armory.scopeSwitchToast': 'Switched to Scope #{index}: {name}',
    'armory.act.draw': 'Draw & Flip',
    'armory.act.inspectKnife': 'Inspect Knife',
    'armory.act.slash': 'Light Slash',
    'armory.act.heavy': 'Heavy Stab',
    'armory.act.fire': 'Muzzle Flash',
    'armory.act.aim': 'ADS Aim',
    'armory.act.reload': 'Reload',
    'armory.act.inspectWeapon': 'Inspect Weapon',
    'armory.act.scope': 'Scope Preview',
    'armory.act.aimSniper': 'Aim Stance',
    'armory.act.poseRelaxed': 'Combat Idle',
    'armory.act.poseKnifeGrip': 'Knife Grip',
    'armory.act.poseKnifePinch': 'Flip Pinch',
    'armory.act.poseKnifeSplay': 'Spin Splay',
    'armory.act.poseGunRight': 'Rifle Hold',
    'armory.act.charReady': 'Combat Ready',
    'armory.act.charAim': 'Aiming',
    'armory.act.charRun': 'Tactical Sprint',
    'armory.act.charCrouch': 'Tactical Crouch',
    'armory.act.charKnife': 'Melee Draw',
    'armory.key.lmbJ': 'LMB/J',
    'armory.key.rmbK': 'RMB/K',
    'armory.key.lmbSpace': 'LMB/Space',
    'armory.key.rmbV': 'RMB/V',
    'armory.key.rmbZ': 'RMB/Z',

    // Kill-Finisher Lab (kill-demo.html / src/kill-demo.js)
    'kd.docTitle': 'Ember Quay · Kill-Finisher VFX & Audio Lab',
    'kd.canvasAria': 'Ember Quay Kill-Finisher 3D Lab Viewport',
    'kd.title': 'Ember Quay · Kill-Finisher Lab',
    'kd.backdropAria': 'Lighting and arena backdrop',
    'kd.backdropCyber': 'Night Tide Neon',
    'kd.backdropHarbor': 'Ember Quay Day',
    'kd.qualityAria': 'VFX quality tier',
    'kd.navArmory': 'Armory',
    'kd.navGame': 'Main Game',
    'kd.dockAria': 'Kill-Finisher control panel',
    'kd.sec1': 'Skin Finishers (1-6)',
    'kd.sec1Aria': 'Select weapon skin kill-finisher VFX',
    'kd.sec2': 'Combat & Streak Triggers',
    'kd.fireBtn': 'Fire Kill',
    'kd.chainBtn': '1x–5x Streak',
    'kd.bodyBtn': 'Body Kill',
    'kd.headBtn': 'Headshot',
    'kd.sightlineOn': 'Sightline Dummy: On',
    'kd.sightlineOff': 'Sightline Dummy: Off',
    'kd.camReset': 'Reset Camera',
    'kd.sec3': 'Slow-Mo & Frame Step',
    'kd.pause': 'Pause',
    'kd.resume': 'Resume',
    'kd.sec4': 'WebAudio SFX & Live Meter',
    'kd.soundOn': 'Audio: On',
    'kd.soundMuted': 'Muted',
    'kd.volAria': 'Kill SFX volume',
    'kd.waveAria': 'Live audio waveform',
    'kd.hint': 'Click viewport to trigger kill · Drag to orbit · Scroll to zoom · Zero pointer lock',
    'kd.stagesAria': 'Three-stage millisecond VFX timeline',
    'kd.stage1': '1. 0–45ms Impact',
    'kd.stage2': '2. 45–380ms Motif',
    'kd.stage3': '3. 380–850ms Clear',
    'kd.headshotPill': 'HEADSHOT',
    'kd.streak.1': 'KILL',
    'kd.streak.2': 'DOUBLE KILL',
    'kd.streak.3': 'TRIPLE KILL',
    'kd.streak.4': 'QUADRA KILL',
    'kd.streak.5': 'ACE · PENTA',
  },
};

export function t(key, params = null, locale = currentLocale) {
  const lang = normalizeLocale(locale);
  const dict = MESSAGES[lang] ?? MESSAGES.zh;
  let template = Object.hasOwn(dict, key) ? dict[key] : (MESSAGES.zh[key] ?? key);
  if (params) {
    template = template.replace(/\{(\w+)\}/g, (_m, k) => (params[k] !== undefined && params[k] !== null ? String(params[k]) : ''));
  }
  return template;
}

export function listTranslationKeys() {
  return Object.freeze({
    zh: Object.freeze(Object.keys(MESSAGES.zh)),
    en: Object.freeze(Object.keys(MESSAGES.en)),
  });
}
