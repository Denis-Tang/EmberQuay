import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { openRoomStore } from './room-store.mjs';

const derive = promisify(scrypt);
const params = { N: 16384, r: 8, p: 1 };
const digest = key => createHash('sha256').update(key).digest('hex');
const validPassword = value => typeof value === 'string' && value.length <= 128;
const changed = { code: 'password', message: '房间密码已修改，请重新加入。' };

export function createFriends(store = openRoomStore(), now) {
  const { settings, friends } = store;
  const failures = new Map(), checking = new Set();
  let setting = false;
  async function setPassword(value) {
    if (!validPassword(value)) return '密码最长 128 个字符。';
    if (setting) return '正在修改密码，请稍后再试。';
    setting = true;
    try {
      const salt = randomBytes(16);
      settings.password = value ? { salt: salt.toString('hex'),
        hash: (await derive(value, salt, 32, params)).toString('hex') } : null;
      failures.clear();
      store.saveSettings();
    } catch { return '密码设置失败，请重试。'; }
    finally { setting = false; }
  }

  async function verify(value, address) {
    const password = settings.password;
    const last = failures.get(address);
    const remaining = Math.ceil(last?.until - now());
    if (remaining > 0) return { code: 'rate', message: '尝试过于频繁。', retryMs: remaining };
    if (checking.has(address)) return { code: 'rate', message: '正在校验，请稍后再试。', retryMs: 1000 };
    checking.add(address);
    try {
      const ok = validPassword(value) && value && timingSafeEqual(Buffer.from(password.hash, 'hex'),
        await derive(value, Buffer.from(password.salt, 'hex'), 32, params));
      if (settings.password !== password) return changed;
      if (ok) {
        failures.delete(address);
        return;
      }
      const count = (last?.count ?? 0) + 1;
      const retryMs = count < 3 ? 0 : Math.min(30000, 1000 * 2 ** (count - 3));
      failures.set(address, { count, until: now() + retryMs });
      return { code: 'password', message: '房间密码错误。', ...(retryMs && { retryMs }) };
    } catch { return { code: 'password', message: '密码校验失败，请重试。' }; }
    finally { checking.delete(address); }
  }

  function lookup(key) {
    return typeof key === 'string' && /^[\w-]{43}$/.test(key) ? friends[digest(key)] : undefined;
  }
  function register(player, profile) {
    const date = new Date().toISOString();
    let key;
    if (!profile) {
      key = randomBytes(32).toString('base64url');
      profile = friends[digest(key)] = { firstJoined: date, stats: { games: 0, kills: 0, deaths: 0, wins: 0 } };
    }
    Object.assign(profile, { lastJoined: date, name: player.name, appearance: player.appearance });
    player.profile = profile;
    store.saveFriends();
    return key;
  }

  // A fresh seat in the same match starts at zero. A short reconnect keeps
  // the old seat and is never settled until it leaves or the match ends.
  const counted = new Set();
  function settle(match, players, leaving) {
    const snapshot = match.snapshot();
    const rows = snapshot.players.filter(p => p.kind === 'bot' || match.hasEntered(p.id));
    const winner = !leaving && snapshot.over
      ? rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)[0]?.id : null;
    let dirty = false;
    for (const row of rows) {
      if (leaving && row.id !== leaving.id) continue;
      const profile = players.get(row.id)?.profile;
      if (!profile) continue;
      const { stats } = profile;
      if (!counted.has(profile)) stats.games++;
      counted.add(profile);
      stats.kills += row.kills;
      stats.deaths += row.deaths;
      if (winner === row.id) stats.wins++;
      dirty = true;
    }
    if (!leaving) counted.clear();
    if (dirty) store.saveFriends();
  }
  return { lookup, register, settle, setPassword, verify, get required() { return Boolean(settings.password); } };
}
