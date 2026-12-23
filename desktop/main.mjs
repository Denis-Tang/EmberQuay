// Ember Quay desktop shell (Electron main process).
//
// - One instance per Windows user: a second launch focuses the running window.
// - The game is served from app://ember-quay/ so settings in localStorage survive updates.
// - LAN rooms are hosted in-process with the same server the browser launcher uses.
// - Updates come from GitHub Releases and install silently on quit (or from the menu).
// - `--smoke --out DIR` runs a hidden self-test in a throwaway profile (see smoke.mjs).
import { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, screen, session } from 'electron';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLanHost } from './lan-host.mjs';
import { createLogger } from './log.mjs';
import { APP_ORIGIN, createExitCoordinator, isArmoryUrl, isMainIndexUrl, parseConsoleMessage, parseDesktopArgs, parseInvite, resolveWebPath, sanitizeAppNavigation, sanitizeUpdateFeed, sanitizeWindowBounds, updateChannelForVersion } from './paths.mjs';
import { createUpdater } from './updater.mjs';

// Ask for immediate playout and drain the sender queue within three 60 Hz
// frames. The guest's jitterBufferTarget alone still allows a long queue.
app.commandLine.appendSwitch('force-fieldtrials',
  'WebRTC-ForceSendPlayoutDelay/min_ms:0,max_ms:0/WebRTC-Video-Pacing/max_delay:50ms/');

const here = dirname(fileURLToPath(import.meta.url));
import { guardSmokeAudio } from './smoke-audio.mjs';
const args = parseDesktopArgs(process.argv);
guardSmokeAudio(app, args);

// 1. Pick the profile directory first: the single-instance lock is keyed on userData, so a
//    smoke test in its own directory never collides with (or focuses) the player's instance.
let smokeTempDir = null;
if (args.userData) app.setPath('userData', args.userData);
else if (args.smoke || args.smokeUpdate) {
  smokeTempDir = mkdtempSync(join(tmpdir(), 'ember-quay-smoke-'));
  app.setPath('userData', smokeTempDir);
}
const log = createLogger(join(app.getPath('userData'), 'logs'));

protocol.registerSchemesAsPrivileged([{ scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) {
  log.info('another instance holds the lock; handing over and exiting');
  app.exit(args.smokeSecond ? 3 : 0);
} else {
  start().catch(err => {
    log.error('startup failed', err);
    if (!args.hidden) dialog.showErrorBox('余烬港无法启动', `${err.message}\n\n日志：${log.file}`);
    app.exit(1);
  });
}

async function start() {
  const webRoot = app.isPackaged ? join(process.resourcesPath, 'web') : join(here, '..', 'dist');
  const updateChannel = updateChannelForVersion(app.getVersion());
  log.info(`Ember Quay ${app.getVersion()} (channel=${updateChannel ?? 'latest'}, Electron ${process.versions.electron}, Chrome ${process.versions.chrome}) web=${webRoot}`);
  let mainWindow = null;
  let locale = 'zh';
  const isEn = () => locale === 'en';
  const normalizeDesktopLocale = v => (typeof v === 'string' && v.trim().toLowerCase().startsWith('en') ? 'en' : 'zh');
  const armoryTitle = () => (isEn() ? 'Night Tide Armory · 3D Showcase' : '夜汐军械库 · 3D 展示台');
  const defaultWindowTitle = () => (updateChannel === 'preview'
    ? (isEn() ? 'Ember Quay Preview' : '余烬港 体验服 · Ember Quay Preview')
    : (isEn() ? 'Ember Quay' : '余烬港 · Ember Quay'));
  const previewTitle = title => (isEn() ? `[Preview ${app.getVersion()}] ${title}` : `[体验服 ${app.getVersion()}] ${title}`);
  const broadcast = (channel, value) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send(channel, value);
    }
  };
  const lan = createLanHost({ webRoot, log, userData: app.getPath('userData'),
    onActivity({inMatch,friends}) {
      // A minimized owner window must keep producing frames for active guests.
      if (!args.hidden && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.backgroundThrottling = !(inMatch && friends);
      }
    },
    onStatus: state => broadcast('lan:changed', state),
  });
  let armoryWindow = null;
  const updateFeed = args.smokeUpdate ? sanitizeUpdateFeed(args.updateFeed) : null;
  if (args.updateFeed && !updateFeed) {
    log.warn('[update] ignoring disallowed --update-feed (requires --smoke-update and loopback http:// URL)');
  }
  const updater = createUpdater({ log, userData: app.getPath('userData'), feed: updateFeed, channel: updateChannel,
    enabled: (app.isPackaged || Boolean(updateFeed)) && !args.smoke && !args.smokeSecond,
    onChange: state => broadcast('update:changed', state) });

  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed() || args.hidden) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  await app.whenReady();
  Menu.setApplicationMenu(null);

  protocol.handle('app', request => {
    const url = new URL(request.url);
    // Node's URL reports origin "null" for custom schemes, so compare protocol and host.
    const file = url.protocol === 'app:' && url.host === 'ember-quay' ? resolveWebPath(webRoot, url.pathname) : null;
    if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).href).catch(() => new Response('Not found', { status: 404 }));
  });

  // Only the permissions a first-person game needs; smoke runs also refuse pointer lock.
  const pointerLockRequests = { count: 0 };
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    if (permission === 'pointerLock') pointerLockRequests.count++;
    callback(!args.hidden && (permission === 'pointerLock' || permission === 'fullscreen'));
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, url) => {
      const decision = sanitizeAppNavigation(url);
      if (!decision?.allowed) { event.preventDefault(); return; }
      if (decision.redirect && contents === mainWindow?.webContents) {
        event.preventDefault();
        contents.loadURL(decision.redirect).catch(err => log.warn('redirect failed', err));
      }
    });
    contents.on('will-frame-navigate', details => {
      if (details.isMainFrame) return;
      if (!sanitizeAppNavigation(details.url)?.allowed) details.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (!isArmoryUrl(url)) return { action: 'deny' };
      if (armoryWindow && !armoryWindow.isDestroyed()) {
        if (armoryWindow.webContents.getURL() !== url) {
          armoryWindow.loadURL(url).catch(err => log.warn('armory reuse navigation failed', err));
        }
        if (!args.hidden) {
          if (armoryWindow.isMinimized()) armoryWindow.restore();
          armoryWindow.show();
          armoryWindow.focus();
        }
        return { action: 'deny' };
      }
      const extra = args.hidden
        ? { width: 1280, height: 800, title: armoryTitle(), show: false, focusable: false, skipTaskbar: true }
        : { width: 1280, height: 800, title: armoryTitle() };
      const opts = windowOptions(extra);
      if (args.hidden) opts.webPreferences = { ...opts.webPreferences, offscreen: true };
      return { action: 'allow', overrideBrowserWindowOptions: opts };
    });
    contents.on('did-create-window', (childWin, details) => {
      if (!isArmoryUrl(details?.url)) return;
      armoryWindow = childWin;
      childWin.on('closed', () => { if (armoryWindow === childWin) armoryWindow = null; });
      childWin.webContents.on('will-navigate', (navEvent, navUrl) => {
        if (isMainIndexUrl(navUrl)) {
          navEvent.preventDefault();
          if (mainWindow && !mainWindow.isDestroyed() && !args.hidden) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
          childWin.close();
        }
      });
      if (args.hidden) {
        childWin.webContents.setFrameRate(30);
        return;
      }
      const reveal = () => {
        if (childWin.isDestroyed()) return;
        if (childWin.isMinimized()) childWin.restore();
        childWin.show();
        childWin.focus();
      };
      childWin.once('ready-to-show', reveal);
      childWin.webContents.once('did-finish-load', () => {
        if (!childWin.isDestroyed() && !childWin.isVisible()) reveal();
      });
    });
    contents.on('render-process-gone', (_e, details) => log.error('renderer gone', details));
    contents.on('unresponsive', () => log.warn('renderer unresponsive'));
    contents.on('console-message', (event, ...rest) => {
      const { level, message, line, source } = parseConsoleMessage(event, ...rest);
      if (level === 'error' || level === 'warning' || level >= 2) log.warn(`[page] ${message} (${source}:${line})`);
    });
  });

  function windowOptions(extra = {}) {
    return { minWidth: 1024, minHeight: 600, show: false, backgroundColor: '#0b1018', autoHideMenuBar: true,
      title: defaultWindowTitle(),
      webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false,
        spellcheck: false, backgroundThrottling: !args.hidden },
      ...extra };
  }

  ipcMain.handle('app:info', () => ({ version: app.getVersion(), packaged: app.isPackaged, logFile: log.file, locale }));
  ipcMain.handle('app:set-locale', (_e, next) => {
    locale = normalizeDesktopLocale(next);
    if (armoryWindow && !armoryWindow.isDestroyed()) {
      armoryWindow.setTitle(armoryTitle());
    }
    if (updateChannel === 'preview' && mainWindow && !mainWindow.isDestroyed()) {
      const raw = mainWindow.webContents.getTitle() || defaultWindowTitle();
      mainWindow.setTitle(previewTitle(raw));
    }
    return { locale };
  });
  ipcMain.handle('lan:interfaces', () => lan.interfaces());
  ipcMain.handle('lan:status', () => lan.status());
  ipcMain.handle('lan:parse-invite', (_e, text) => parseInvite(text));
  function requireMainPage(event) {
    const frame = event.senderFrame;
    if (!frame || !mainWindow || mainWindow.isDestroyed() || frame !== mainWindow.webContents.mainFrame || !frame.url.startsWith(`${APP_ORIGIN}/`)) {
      throw new Error('仅限桌面主窗口操作。');
    }
  }
  ipcMain.handle('lan:session', async event => {
    requireMainPage(event);
    const ticket = await lan.session();
    broadcast('lan:changed', lan.status());
    return ticket;
  });
  ipcMain.handle('lan:disconnect-friends', async event => {
    requireMainPage(event);
    const status = await lan.disconnectFriends();
    broadcast('lan:changed', status);
    return status;
  });
  ipcMain.handle('lan:host', async (event, address) => {
    requireMainPage(event);
    const status = await lan.start(address);
    broadcast('lan:changed', status);
    return status;
  });
  ipcMain.handle('lan:stop', async event => {
    requireMainPage(event);
    const status = await lan.stop();
    broadcast('lan:changed', status);
    return status;
  });
  ipcMain.handle('lan:close-to-solo', async event => {
    requireMainPage(event);
    const status = await lan.closeToSolo();
    broadcast('lan:changed', status);
    return status;
  });
  ipcMain.handle('update:status', () => updater.status());
  ipcMain.handle('update:check', event => {
    requireMainPage(event);
    return updater.check();
  });
  ipcMain.handle('update:set-automatic', (event, value) => {
    requireMainPage(event);
    return updater.setAutomatic(value);
  });
  ipcMain.handle('update:download', event => {
    requireMainPage(event);
    return updater.download();
  });
  ipcMain.handle('update:install', event => {
    requireMainPage(event);
    return exitCoordinator.requestExit(true);
  });

  // Keep pumping the room during confirmation. Only the final quit may pass the event handlers.
  const exitCoordinator = createExitCoordinator({
    lan,
    updater,
    log,
    flushStorage: () => session.defaultSession.flushStorageData(),
    quit: () => app.quit(),
    confirm: async ({ install, activity }) => {
      const action = isEn()
        ? (install ? 'Restart & Update' : 'Exit Game')
        : (install ? '重启更新' : '退出游戏');
      const cancelLabel = isEn() ? 'Cancel' : '取消';
      const detail = isEn()
        ? [activity.inMatch && 'The active match will end.', activity.friends && 'Connected friends will be disconnected.']
          .filter(Boolean).join(' ')
        : [activity.inMatch && '当前对局将结束。', activity.friends && '在线的朋友会断开连接。']
          .filter(Boolean).join('');
      const message = isEn() ? `Confirm ${action}?` : `确认${action}？`;
      const options = { type: 'question', buttons: [action, cancelLabel], defaultId: 1, cancelId: 1, message, detail };
      const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
      const { response } = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      return response === 0;
    },
  });

  function beforeExit(event) {
    if (exitCoordinator.isQuitting() || args.hidden) return;
    event.preventDefault();
    exitCoordinator.requestExit(false).catch(err => log.error('closing room failed', err));
  }
  app.on('before-quit', beforeExit);
  app.on('window-all-closed', () => app.quit());

  if (args.smoke || args.smokeUpdate) {
    const { runSmoke } = await import('./smoke.mjs');
    const code = await runSmoke({ args, log, lan, updater, windowOptions, pointerLockRequests, webRoot,
      registerMain: win => { mainWindow = win; } });
    await lan.close().catch(() => {});
    session.defaultSession.flushStorageData();
    if (smokeTempDir && args.smoke && !args.smokeUpdate && args.out && code === 0) {
      try { rmSync(smokeTempDir, { recursive: true, force: true }); } catch { /* Best-effort temp profile cleanup. */ }
    }
    app.exit(code);
    return;
  }
  if (args.smokeSecond) { app.exit(0); return; } // Reached only if the lock was free: report "no conflict".

  mainWindow = new BrowserWindow(windowOptions(restoreBounds()));
  if (updateChannel === 'preview') {
    mainWindow.on('page-title-updated', (event, title) => {
      event.preventDefault();
      mainWindow.setTitle(previewTitle(title));
    });
  }
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });
  mainWindow.on('close', event => {
    saveBounds(mainWindow);
    beforeExit(event);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (armoryWindow && !armoryWindow.isDestroyed()) armoryWindow.close();
  });
  await mainWindow.loadURL(`${APP_ORIGIN}/`);
  updater.schedule();
}

function boundsFile() { return join(app.getPath('userData'), 'window.json'); }
function restoreBounds() {
  try {
    const saved = JSON.parse(readFileSync(boundsFile(), 'utf8'));
    return sanitizeWindowBounds(saved, screen.getAllDisplays());
  } catch { /* First launch or unreadable: use defaults. */ }
  return { width: 1600, height: 900 };
}
function saveBounds(win) {
  if (win.isFullScreen() || win.isMinimized()) return;
  try { writeFileSync(boundsFile(), JSON.stringify(win.getNormalBounds())); } catch { /* Not essential. */ }
}
