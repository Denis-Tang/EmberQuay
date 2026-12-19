// Update downloads use electron-updater's feed, cache and installer, while this
// shell decides when to download and whether a confirmed exit should install.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import updaterPkg from 'electron-updater';

// Use the same cancellation token as electron-updater, even if its dependency is nested.
const require = createRequire(import.meta.url);
const { CancellationToken } = createRequire(require.resolve('electron-updater'))('builder-util-runtime');
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

function readAutomatic(file, log) {
  if (!file) return true;
  try {
    return JSON.parse(readFileSync(file, 'utf8'))?.automatic !== false;
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn('[update] cannot read update settings', err);
    return true;
  }
}

function saveAutomatic(file, automatic) {
  if (!file) return;
  const tmp = `${file}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify({ automatic }));
    renameSync(tmp, file);
  } catch (err) {
    try { rmSync(tmp, { force: true }); } catch { /* Preserve the original error. */ }
    throw err;
  }
}

export function createUpdater({ log, userData, feed = null, channel = null, enabled = true,
  onChange = () => {}, backend = enabled ? updaterPkg.autoUpdater : null }) {
  const settingsFile = userData && join(userData, 'update-settings.json');
  let automatic = readAutomatic(settingsFile, log);
  let state = { state: enabled ? 'idle' : 'disabled', automatic, enabled };
  const set = next => { state = { ...next, automatic, enabled }; onChange(state); };
  const fail = err => set({ state: 'error', message: String(err?.message ?? err).split('\n')[0] });

  let checking = false, installing = false;
  let availableVersion = null, transfer = null;
  let firstCheck = null, periodicCheck = null;

  if (enabled) {
    backend.logger = { info: m => log.info(`[update] ${m}`), warn: m => log.warn(`[update] ${m}`),
      error: m => log.error(`[update] ${m}`), debug: () => {} };
    // Do not let electron-updater launch a download outside the shell's cancellation
    // policy, or install on quit before the shell has confirmed exit and closed LAN.
    backend.autoDownload = false;
    backend.autoInstallOnAppQuit = false;
    if (channel) {
      // Assigning channel enables allowDowngrade; explicitly undo that side effect.
      backend.allowPrerelease = true;
      backend.channel = channel;
      backend.allowDowngrade = false;
    }
    if (feed) {
      backend.setFeedURL({ provider: 'generic', url: feed, ...(channel ? { channel } : {}) });
      backend.forceDevUpdateConfig = true;
    }
    backend.on('download-progress', p => {
      if (transfer && !transfer.cancelled) set({ ...state, percent: Math.round(p.percent) });
    });
    backend.on('error', err => {
      // Check and download failures are handled by their promises. quitAndInstall
      // returns void and uses this event to report a launch failure.
      if (installing) {
        installing = false;
        fail(err);
      }
    });
  }

  const ready = () => state.state === 'ready';

  async function check() {
    if (!enabled || checking || transfer || ready() || installing) return state;
    checking = true;
    availableVersion = null;
    set({ state: 'checking' });
    let result;
    try {
      result = await backend.checkForUpdates();
      if (!result) throw new Error('update check skipped');
    } catch (err) {
      fail(err);
      return state;
    } finally {
      checking = false;
    }
    if (result.isUpdateAvailable) {
      availableVersion = result.updateInfo.version;
      if (automatic) download();
      else set({ state: 'available', version: availableVersion });
    } else {
      set({ state: 'current', version: result.updateInfo?.version });
    }
    return state;
  }

  function download() {
    if (!enabled || checking || transfer || !availableVersion || ready() || installing) return state;
    const token = transfer = new CancellationToken();
    set({ state: 'downloading', version: availableVersion, percent: 0 });
    void finishDownload(token, availableVersion);
    return state;
  }

  async function finishDownload(token, version) {
    let error;
    try {
      await backend.downloadUpdate(token);
    } catch (err) {
      error = err;
    }
    transfer = null;
    if (token.cancelled) {
      set({ state: 'available', version });
      if (automatic) download(); // The player may have turned it back on during cleanup.
    } else if (error) {
      fail(error);
    } else {
      set({ state: 'ready', version });
    }
  }

  function setAutomatic(value) {
    if (typeof value !== 'boolean') throw new TypeError('automatic must be a boolean');
    if (!enabled || value === automatic) return state;
    saveAutomatic(settingsFile, value);
    automatic = value;
    if (!automatic) transfer?.cancel();
    set(state);
    if (automatic && availableVersion) download();
    return state;
  }

  /** Silent NSIS install; relaunch only on explicit request from the lobby. */
  function install({ relaunch = true } = {}) {
    if (!ready() || installing) return false;
    installing = true;
    try {
      backend.quitAndInstall(true, relaunch);
    } catch (err) {
      installing = false;
      fail(err);
    }
    if (installing) {
      clearTimeout(firstCheck);
      clearInterval(periodicCheck);
    }
    return installing;
  }

  return {
    status: () => state,
    check,
    download,
    setAutomatic,
    /** Checking for a newer version does not download anything when automatic is off. */
    schedule(delayMs = 15_000) {
      if (!enabled || periodicCheck) return;
      firstCheck = setTimeout(check, delayMs);
      periodicCheck = setInterval(check, CHECK_EVERY_MS);
    },
    ready,
    install,
    installOnQuit: () => automatic && install({ relaunch: false }),
  };
}
