import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createUpdater } from '../desktop/updater.mjs';

const log = { info() {}, warn() {}, error() {} };
const newVersion = '1.4.1';

class FakeUpdater extends EventEmitter {
  checks = 0;
  downloads = [];
  installs = [];
  result = { isUpdateAvailable: true, updateInfo: { version: newVersion } };

  set channel(value) {
    this.updateChannel = value;
    this.allowDowngrade = true; // electron-updater does this on assignment.
  }

  setFeedURL(feed) { this.feed = feed; }
  checkForUpdates() { this.checks++; return this.result; }

  downloadUpdate(token) {
    const task = Promise.withResolvers();
    this.downloads.push({ token, ...task });
    return task.promise;
  }

  quitAndInstall(...args) { this.installs.push(args); }
}

function setup(options = {}) {
  const backend = new FakeUpdater();
  const changes = [];
  const updater = createUpdater({ log, backend, onChange: state => changes.push(state), ...options });
  return { updater, backend, changes };
}

test('new profiles still automatically download and install on confirmed quit', async () => {
  const { updater, backend, changes } = setup();
  assert.deepEqual(updater.status(), { state: 'idle', automatic: true, enabled: true });
  assert.equal(backend.autoDownload, false, 'the shell owns download initiation');
  assert.equal(backend.autoInstallOnAppQuit, false, 'Electron cannot bypass the shell quit policy');
  assert.equal((await updater.check()).state, 'downloading');
  assert.equal(backend.checks, 1);
  assert.equal(backend.downloads.length, 1);
  backend.emit('download-progress', { percent: 38.6 });
  assert.equal(updater.status().percent, 39);
  assert.equal(updater.installOnQuit(), false, 'a partial download cannot install');
  backend.downloads[0].resolve();
  await backend.downloads[0].promise;
  assert.deepEqual(updater.status(), { state: 'ready', version: newVersion, automatic: true, enabled: true });
  assert.deepEqual(changes.map(s => s.state), ['checking', 'downloading', 'downloading', 'ready']);
  assert.equal(updater.installOnQuit(), true);
  assert.equal(updater.install(), false, 'install cannot run twice');
  assert.deepEqual(backend.installs, [[true, false]]);
});

test('opt-out survives a new controller and manual check/download/install still work', async t => {
  const userData = mkdtempSync(join(tmpdir(), 'ember-update-policy-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const initial = setup({ userData });
  assert.equal(initial.updater.setAutomatic(false).automatic, false);
  assert.equal(initial.changes.at(-1).automatic, false);

  const { updater, backend } = setup({ userData });
  assert.equal(updater.status().automatic, false);
  assert.deepEqual(await updater.check(), { state: 'available', version: newVersion, automatic: false, enabled: true });
  assert.equal(backend.downloads.length, 0);
  assert.equal(updater.download().state, 'downloading');
  assert.equal(updater.download().state, 'downloading');
  await updater.check();
  assert.equal(backend.checks, 1, 'checking does not overlap a download');
  assert.equal(backend.downloads.length, 1, 'repeated clicks cannot start two downloads');
  backend.downloads[0].resolve();
  await backend.downloads[0].promise;
  assert.equal(updater.ready(), true);
  assert.equal(updater.installOnQuit(), false, 'even a completed manual download does not install on quit');
  assert.deepEqual(backend.installs, []);
  assert.equal(updater.install(), true);
  assert.deepEqual(backend.installs, [[true, true]]);

  updater.setAutomatic(true);
  assert.equal(setup({ userData }).updater.status().automatic, true);
});

test('scheduled checks are single-instance and remain metadata-only when opted out', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { updater, backend } = setup();
  updater.setAutomatic(false);
  updater.schedule(10);
  updater.schedule(10);
  t.mock.timers.tick(10);
  await Promise.resolve();
  assert.equal(backend.checks, 1);
  assert.equal(updater.status().state, 'available');
  assert.equal(backend.downloads.length, 0);
});

test('switching off during a check keeps it metadata-only and overlapping requests are ignored', async () => {
  const { updater, backend } = setup();
  const feed = Promise.withResolvers();
  const result = backend.result;
  backend.result = feed.promise;
  const pending = updater.check();
  assert.equal((await updater.check()).state, 'checking');
  assert.equal(updater.download().state, 'checking');
  assert.equal(backend.checks, 1);
  updater.setAutomatic(false);
  feed.resolve(result);
  assert.equal((await pending).state, 'available');
  assert.equal(backend.downloads.length, 0);
  assert.equal(updater.setAutomatic(true).state, 'downloading');
  assert.equal(backend.downloads.length, 1);
});

test('switching off cancels the live transfer and allows a fresh manual download', async () => {
  const { updater, backend } = setup();
  await updater.check();
  const first = backend.downloads[0];
  const cancelled = first.token.createPromise(() => {});
  const aborted = assert.rejects(cancelled, { message: 'cancelled' });
  updater.setAutomatic(false);
  await aborted;
  backend.emit('download-progress', { percent: 99 });
  assert.equal(updater.status().percent, 0, 'late progress after cancellation is ignored');
  updater.download();
  assert.equal(backend.downloads.length, 1, 'cleanup must finish before a new transfer starts');
  first.reject(new Error('cancelled'));
  await first.promise.catch(() => {});
  assert.deepEqual(updater.status(), { state: 'available', version: newVersion, automatic: false, enabled: true });
  assert.equal(updater.installOnQuit(), false);
  updater.download();
  assert.equal(backend.downloads.length, 2);
  assert.notEqual(backend.downloads[1].token, first.token);
  assert.equal(backend.downloads[1].token.cancelled, false);
});

test('a cancelled transfer resolving late never makes the installer ready', async () => {
  const { updater, backend, changes } = setup();
  await updater.check();
  const first = backend.downloads[0];
  updater.setAutomatic(false);
  updater.setAutomatic(true);
  assert.equal(backend.downloads.length, 1);
  first.resolve(); // Cancellation can race with a cache hit or final file verification.
  await first.promise;
  assert.equal(changes.some(s => s.state === 'ready'), false);
  assert.equal(updater.status().state, 'downloading');
  assert.equal(backend.downloads.length, 2, 're-enabled automation restarts after cancellation cleanup');
});

test('turning off after download keeps the installer available only for explicit install', async () => {
  const { updater, backend } = setup();
  await updater.check();
  backend.downloads[0].resolve();
  await backend.downloads[0].promise;
  assert.equal(updater.setAutomatic(false).state, 'ready');
  assert.equal(updater.installOnQuit(), false);
  assert.equal(updater.install(), true);
  assert.deepEqual(backend.installs, [[true, true]]);
});

test('offline, current, and download failure states are recoverable', async () => {
  const { updater, backend } = setup();
  assert.throws(() => updater.setAutomatic('false'), TypeError);
  backend.result = null;
  assert.equal((await updater.check()).message, 'update check skipped');
  backend.result = { isUpdateAvailable: false, updateInfo: { version: '1.4.0' } };
  assert.equal((await updater.check()).state, 'current');
  backend.result = { isUpdateAvailable: true, updateInfo: { version: newVersion } };
  await updater.check();
  backend.downloads[0].reject(new Error('offline\nextra detail'));
  await backend.downloads[0].promise.catch(() => {});
  assert.equal(updater.status().state, 'error');
  assert.equal(updater.status().message, 'offline');
  assert.equal(updater.download().state, 'downloading');
  assert.equal(backend.downloads.length, 2);
});

test('synchronous installer failure is reported to the caller', async () => {
  const { updater, backend } = setup();
  await updater.check();
  backend.downloads[0].resolve();
  await backend.downloads[0].promise;
  backend.quitAndInstall = () => backend.emit('error', new Error('installer unavailable'));
  assert.equal(updater.installOnQuit(), false);
  assert.equal(updater.status().message, 'installer unavailable');
});

test('disabled and preview configurations preserve their update boundaries', async () => {
  const disabled = setup({ enabled: false });
  assert.deepEqual(await disabled.updater.check(), { state: 'disabled', automatic: true, enabled: false });
  assert.equal(disabled.updater.setAutomatic(false).automatic, true);
  assert.equal(disabled.updater.download().state, 'disabled');
  assert.equal(disabled.updater.installOnQuit(), false);
  assert.equal(disabled.backend.checks, 0);
  assert.equal(disabled.backend.downloads.length, 0);

  const url = 'http://127.0.0.1:47811/';
  const { backend } = setup({ channel: 'preview', feed: url });
  assert.equal(backend.allowPrerelease, true);
  assert.equal(backend.updateChannel, 'preview');
  assert.equal(backend.allowDowngrade, false);
  assert.deepEqual(backend.feed, { provider: 'generic', url, channel: 'preview' });
  assert.equal(backend.forceDevUpdateConfig, true);
});
