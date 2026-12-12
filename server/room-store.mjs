import fs from 'node:fs';
import { join } from 'node:path';

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const hex = (value, length) => typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value);
const validSettings = value => record(value) && typeof value.allowFriends === 'boolean' &&
  (!value.allowFriends || typeof value.address === 'string') &&
  (value.password === null || (hex(value.password?.salt, 32) && hex(value.password?.hash, 64)));
const validFriends = value => record(value) && Object.entries(value).every(([digest, p]) =>
  hex(digest, 64) && typeof p?.name === 'string' && [0, 1, 2, 3].includes(p.appearance) &&
  [p.firstJoined, p.lastJoined].every(date => typeof date === 'string' && Number.isFinite(Date.parse(date))) &&
  ['games', 'kills', 'deaths', 'wins'].every(key => Number.isSafeInteger(p.stats?.[key]) && p.stats[key] >= 0));

// A missing directory argument gives the room an in-memory store. Only the desktop
// host supplies userData. Small snapshots are replaced synchronously at event boundaries.
export function openRoomStore(dir, log = console) {
  const warnings = [], unreadable = new Set();
  function read(file, valid, fallback) {
    if (!dir) return fallback;
    const path = join(dir, file);
    let data;
    try {
      data = fs.readFileSync(path, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      unreadable.add(file);
      log.error('[room] read failed', file, err.code);
      warnings.push(file + ' 读取失败，本次使用临时数据。');
      return fallback;
    }
    try {
      const value = JSON.parse(data);
      if (valid(value)) return value;
    } catch { /* Invalid JSON and invalid records use the same recovery path. */ }
    try {
      fs.renameSync(path, path + '.corrupt-' + Date.now());
      warnings.push(file + ' 已损坏，已备份并重置。');
    } catch (err) {
      unreadable.add(file);
      log.error('[room] backup failed', file, err.code);
      warnings.push(file + ' 已损坏，备份失败，本次使用临时数据。');
    }
    return fallback;
  }
  function write(file, value) {
    if (!dir || unreadable.has(file)) return;
    const path = join(dir, file), tmp = path + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
      fs.renameSync(tmp, path);
    } catch (err) {
      log.error('[room] write failed', file, err.code);
      try { fs.unlinkSync(tmp); } catch { /* The temp file may never have been created. */ }
    }
  }
  const settings = read('room-settings.json', validSettings, { allowFriends: false, password: null });
  const friends = read('friends.json', validFriends, {});
  return { settings, friends, warning: warnings.join(' '),
    saveSettings: () => write('room-settings.json', settings),
    saveFriends: () => write('friends.json', friends) };
}
