// Updates from GitHub Releases (configured in electron-builder's `publish`), or from a local
// HTTP feed passed with --update-feed for testing. New versions download in the background and
// install only after the main process has confirmed exit and closed the room.
import updaterPkg from 'electron-updater';

const { autoUpdater } = updaterPkg;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

export function createUpdater({ log, feed = null, channel = null, enabled = true, onChange = () => {} }) {
  let state = { state: enabled ? 'idle' : 'disabled' };
  const set = next => { state = next; onChange(state); };
  if (!enabled) return { status: () => state, check: async () => state, install: () => false, ready: () => false,
    allowInstallOnQuit() {} };

  autoUpdater.logger = { info: m => log.info(`[update] ${m}`), warn: m => log.warn(`[update] ${m}`),
    error: m => log.error(`[update] ${m}`), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  if (channel) {
    // Custom channel (e.g. `preview`) stays sealed on its own prerelease tags and `<channel>.yml`.
    // Reset allowDowngrade after assigning channel because electron-updater's channel setter enables it.
    autoUpdater.allowPrerelease = true;
    autoUpdater.channel = channel;
    autoUpdater.allowDowngrade = false;
  }
  if (feed) {
    autoUpdater.setFeedURL({ provider: 'generic', url: feed, ...(channel ? { channel } : {}) });
    autoUpdater.forceDevUpdateConfig = true; // An explicit test feed also works in an unpackaged checkout.
  }

  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-not-available', info => set({ state: 'current', version: info?.version }));
  autoUpdater.on('update-available', info => set({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('download-progress', p => set({ ...state, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', info => set({ state: 'ready', version: info.version }));
  autoUpdater.on('error', err => set({ state: 'error', message: String(err?.message ?? err).split('\n')[0] }));

  let timer = null;
  async function check() {
    if (state.state === 'checking' || state.state === 'downloading' || state.state === 'ready') return state;
    try {
      // Resolves null without any event when electron-updater skips the check (e.g. unpackaged app).
      if (!(await autoUpdater.checkForUpdates())) set({ state: 'error', message: 'update check skipped' });
    }
    catch (err) { set({ state: 'error', message: String(err?.message ?? err).split('\n')[0] }); }
    return state;
  }
  return {
    status: () => state,
    check,
    /** Begin periodic checks; failures (offline, rate limits) only show as a quiet status. */
    schedule(delayMs = 15_000) {
      setTimeout(check, delayMs);
      timer ??= setInterval(check, CHECK_EVERY_MS);
    },
    ready: () => state.state === 'ready',
    allowInstallOnQuit() { autoUpdater.autoInstallOnAppQuit = true; },
    /** Silent NSIS install, then relaunch (or exit, for the update smoke test). */
    install({ relaunch = true } = {}) {
      if (state.state !== 'ready') return false;
      clearInterval(timer);
      autoUpdater.quitAndInstall(true, relaunch);
      return true;
    },
  };
}
