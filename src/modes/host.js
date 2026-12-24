import { LAN_WEAPONS } from '../lan-movement.js';
import { getLocale } from '../i18n.js';
import { BOSS_PHASES } from '../run/boss.js';
import { formatStory, pickStory } from '../run/story.js';
import { createRuntime } from './runtime.js';
import { modeText } from './strings.js';

const SHIELD_REGEN_DELAY = 5;
const SHIELD_REGEN_RATE = 15;
const REVEAL_LEFT = 2;
const REVEAL_AFTER = 15;
const GUN_KINDS = ['rifle', 'sniper', 'pistol'];
// 每张地图都会新建一个玩家对象；一局之内换图时，这些要跟着人走。
const CARRIED_PLAYER_FIELDS = ['team', 'kind', 'maxHp', 'hp', 'baseShieldMax', 'shieldHp', 'shieldDelayLeft', 'brokenFor',
  'speedScale', 'baseSpeedScale', 'speedTimer', 'damageScale', 'lockedPrimary', 'lockedGun', 'meleeOnly', 'kills', 'deaths'];

function safeStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function resolveModeSeed(query = null, random = Math.random) {
  let raw = null;
  if (query && typeof query.get === 'function') raw = query.get('seed');
  else if (query && typeof query === 'object' && 'seed' in query) raw = query.seed;
  if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return (buf[0] & 0x7fffffff) || 1;
  }
  return Math.floor(random() * 0x7fffffff) + 1;
}

export function createModeHost({
  mode,
  options = {},
  query = null,
  getPlayer,
  getBots,
  getDefaultSpawn = () => ({ x: 0, z: 0, yaw: 0 }),
  getWeaponState = () => ({ weapon: 'rifle', primary: 'rifle', stored: null, ammo: 0, reserve: 0 }),
  applyWeaponState = () => {},
  ensureBots = null,
  onPlayerSpawn = () => {},
  onActorVisual = null,
  onNotice = () => {},
  onTelegraph = null,
  onOffer = () => {},
  onClearOffer = () => {},
  onLoadMap = async () => {},
  onLoadMapError = () => {},
  onFinish = () => {},
  storage,
} = {}) {
  const store = safeStorage(storage);
  const persist = mode?.persist && typeof mode.persist === 'object' ? mode.persist : null;

  let runtime = null;
  let disposed = false;
  let loadToken = 0;
  let offerPending = null;
  let loadingMap = false;
  let handlingPlayerDown = false;
  let playerRescuedInDown = false;
  let lastResult = null;
  let storyCounter = 0;
  let quietFor = 0;
  let previousPrimary = null;

  let prevNoCooldown = false;
  let freeSniperShotReady = false;

  const hitStreak = { rifle: 0, sniper: 0, pistol: 0, knife: 0 };
  let primaryEmptied = false;
  let relayShot = null;

  const resolveRules = () => (runtime && !disposed ? runtime.rules() : null);
  const playerRules = () => resolveRules()?.player ?? null;

  function isAlly(a, b) {
    const r = resolveRules();
    if (!r || r.rivalry !== 'teams' || !a || !b) return false;
    return a.team !== undefined && a.team !== null && a.team === b.team;
  }

  function effectiveCapacity(kind) {
    const base = LAN_WEAPONS[kind]?.capacity ?? 0;
    if (base <= 0) return 0;
    const mult = playerRules()?.magazine ?? 1;
    return Math.max(1, Math.round(base * (Number.isFinite(mult) && mult > 0 ? mult : 1)));
  }

  function effectiveReload(kind) {
    const base = LAN_WEAPONS[kind]?.reload ?? 0;
    const mult = playerRules()?.reload ?? 1;
    return Math.max(0.05, base * (Number.isFinite(mult) && mult > 0 ? mult : 1));
  }

  function effectiveDrawTime(kind) {
    const base = LAN_WEAPONS[kind]?.draw ?? 0;
    const mult = playerRules()?.drawTime ?? 1;
    return Math.max(0.01, base * (Number.isFinite(mult) && mult > 0 ? mult : 1));
  }

  function effectiveFireInterval(baseInterval) {
    const rate = playerRules()?.fireRate ?? 1;
    return baseInterval / Math.max(0.1, Number.isFinite(rate) && rate > 0 ? rate : 1);
  }

  function effectiveSpread(baseBloom, burst) {
    const mult = playerRules()?.spread ?? 1;
    const safeMult = Number.isFinite(mult) && mult >= 0 ? mult : 1;
    if (safeMult < 1) {
      const count = Number.isFinite(burst) ? burst : getWeaponState?.()?.burst;
      if (!Number.isFinite(count) || count <= 10) return Math.max(0, baseBloom);
    }
    return Math.max(0, baseBloom * safeMult);
  }

  function playerMaxShield() {
    const player = getPlayer?.();
    const base = player?.baseShieldMax ?? 0;
    const extra = playerRules()?.shieldMax ?? 0;
    return Math.max(0, base + (Number.isFinite(extra) ? extra : 0));
  }

  function playerShieldDelay() {
    const delta = playerRules()?.shieldDelay ?? 0;
    return Math.max(0, SHIELD_REGEN_DELAY + (Number.isFinite(delta) ? delta : 0));
  }

  function pierceCount() {
    const value = playerRules()?.pierce ?? 0;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }

  function syncNoCooldown({ rearm = false } = {}) {
    const cur = Boolean(playerRules()?.noCooldown);
    if ((!prevNoCooldown && cur) || (rearm && cur)) {
      freeSniperShotReady = true;
      applyWeaponState({ sniperCooldown: 0 });
    } else if (!cur) {
      freeSniperShotReady = false;
    }
    prevNoCooldown = cur;
  }

  function resetCombatTracking() {
    hitStreak.rifle = 0;
    hitStreak.sniper = 0;
    hitStreak.pistol = 0;
    hitStreak.knife = 0;
    primaryEmptied = false;
    relayShot = null;
    prevNoCooldown = false;
    freeSniperShotReady = false;
  }

  function findActor(id) {
    const player = getPlayer?.();
    if (player && id === 'player') return player;
    const bots = getBots?.();
    return bots?.actors?.find((a) => a.id === id) ?? null;
  }

  function pickPlace(place, actor) {
    const player = getPlayer?.();
    const bots = getBots?.();
    if (place === 'here' && actor && Number.isFinite(actor.x) && Number.isFinite(actor.z)) {
      return { x: actor.x, z: actor.z, yaw: actor.yaw ?? 0 };
    }
    if (place === 'far' && bots?.findSpawn) {
      const threats = [];
      if (player?.alive && actor !== player && !isAlly(actor, player)) threats.push(player);
      for (const bot of bots.actors ?? []) {
        if (bot !== actor && bot.alive && !isAlly(actor, bot)) threats.push(bot);
      }
      return bots.findSpawn(threats.length ? threats : player);
    }
    if (actor === player) return getDefaultSpawn();
    return bots?.findSpawn ? bots.findSpawn(player) : getDefaultSpawn();
  }

  function fillWeapon(stored, kind, what, rounds) {
    const def = LAN_WEAPONS[kind];
    const slot = stored?.[kind];
    if (!def || !slot) return;
    const cap = effectiveCapacity(kind);
    if (what === 'mag' || what === 'all') {
      slot.ammo = rounds == null ? cap : Math.min(cap, slot.ammo + rounds);
    }
    if (what === 'reserve' || what === 'all') {
      slot.reserve = rounds == null ? def.spare : slot.reserve + rounds;
    }
  }

  function syncActiveWeaponFromStored(stored, currentWeapon) {
    if (!stored?.[currentWeapon]) return;
    applyWeaponState({
      ammo: stored[currentWeapon].ammo,
      reserve: stored[currentWeapon].reserve,
      reloadFor: 0,
    });
  }

  function armPlayer(weapon) {
    const ws = getWeaponState();
    previousPrimary ??= ws.primary;
    const knife = weapon === 'knife';
    if (!knife) fillWeapon(ws.stored, weapon, 'all', undefined);
    applyWeaponState({
      weapon,
      primary: weapon === 'rifle' || weapon === 'sniper' ? weapon : ws.primary,
      ammo: knife ? 0 : (ws.stored?.[weapon]?.ammo ?? effectiveCapacity(weapon)),
      reserve: knife ? 0 : (ws.stored?.[weapon]?.reserve ?? LAN_WEAPONS[weapon]?.spare ?? 0),
      reloadFor: 0,
      equipFor: 0,
      forceEquip: true,
    });
  }

  function applySpawnItem(item, { reserveBoss = false } = {}) {
    const player = getPlayer?.();
    if (item.id === 'player' && player) {
      player.kind = item.kind;
      player.team = item.team ?? null;
      const pos = pickPlace(item.place, player);
      player.maxHp = item.hp;
      player.hp = item.hp;
      player.baseShieldMax = item.shield ?? 0;
      player.shieldHp = item.shield ?? 0;
      player.shieldDelayLeft = 0;
      player.brokenFor = null;
      player.alive = true;
      const meleeOnly = item.kind === 'infected' || item.kind === 'melee';
      player.meleeOnly = meleeOnly;
      // 上一回合的锁定不带进这一回合。
      player.lockedPrimary = meleeOnly;
      player.lockedGun = meleeOnly ? 'knife' : null;
      onPlayerSpawn(pos, {
        fresh: item.place === 'start',
        keepWeapon: item.place === 'here',
        hp: item.hp,
        shield: player.shieldHp,
      });
      const targetWeapon = item.weapon ?? (meleeOnly ? 'knife' : null);
      if (targetWeapon) {
        armPlayer(targetWeapon);
      }
      return;
    }

    let bots = getBots?.();
    if (!bots) return;
    let bot = (item.kind === 'boss' && item.place === 'here'
      ? bots.actors.find((a) => a.kind === 'boss')
      : null)
      ?? bots.actors.find((a) => a.id === item.id)
      ?? bots.actors.find((a) => !a.alive && !(reserveBoss && item.kind !== 'boss' && a.kind === 'boss'));
    if (!bot && typeof ensureBots === 'function') {
      bots = ensureBots(bots.actors.length + 1);
      syncBotHooks();
      bot = bots?.actors?.find((a) => a.id === item.id) ?? bots?.actors?.find((a) => !a.alive);
    }
    if (!bot) return;
    bots.spawnActor(bot, item, player);
    onActorVisual?.(bot, item.kind, item.team ?? null);
  }

  function handleCommand(cmd) {
    if (disposed) return;
    const player = getPlayer?.();
    const bots = getBots?.();

    switch (cmd.type) {
      case 'spawn': {
        const reserveBoss = cmd.list.some((item) => item.kind === 'boss' && item.place === 'here');
        for (const item of cmd.list) applySpawnItem(item, { reserveBoss });
        break;
      }

      case 'respawn': {
        if (cmd.id === 'player' && player) {
          if (handlingPlayerDown) playerRescuedInDown = true;
          const pos = pickPlace(cmd.place, player);
          player.alive = true;
          player.maxHp = Math.max(player.maxHp ?? 100, cmd.hp);
          player.hp = cmd.hp;
          if (cmd.shield !== undefined) {
            const maxShield = Math.max(playerMaxShield(), cmd.shield);
            player.shieldHp = Math.min(maxShield, cmd.shield);
            if (player.shieldHp > 0) player.brokenFor = null;
          }
          player.shieldDelayLeft = 0;
          if (cmd.place !== 'here') resetCombatTracking();
          onPlayerSpawn(pos, {
            fresh: false,
            keepWeapon: cmd.place === 'here',
            respawnHere: cmd.place === 'here',
            hp: player.hp,
            shield: player.shieldHp ?? 0,
          });
          // 出生会换回自选主武器，玩法锁定的武器要重新拿上。
          if (cmd.place !== 'here' && player.lockedGun) armPlayer(player.lockedGun);
          break;
        }
        const bot = findActor(cmd.id);
        if (bot && bots?.spawnActor) {
          bots.spawnActor(bot, {
            hp: cmd.hp,
            place: cmd.place,
            shield: cmd.shield,
            kind: bot.kind,
            team: bot.team,
            weapon: bot.weapon,
          }, player);
          onActorVisual?.(bot, bot.kind ?? 'soldier', bot.team ?? null);
        }
        break;
      }

      case 'convert': {
        const actor = findActor(cmd.id);
        if (!actor) break;
        actor.team = cmd.team;
        actor.kind = cmd.kind;
        actor.maxHp = cmd.hp;
        actor.hp = cmd.hp;
        if (cmd.shield !== undefined) {
          if (actor === player) {
            actor.baseShieldMax = Math.max(actor.baseShieldMax ?? 0, cmd.shield);
            actor.shieldHp = cmd.shield;
          } else {
            actor.maxShieldHp = Math.max(actor.maxShieldHp ?? 0, cmd.shield);
            actor.shieldHp = cmd.shield;
          }
        }
        const isMelee = cmd.kind === 'infected' || cmd.kind === 'melee';
        if (actor === player) {
          player.meleeOnly = isMelee;
          if (isMelee) {
            player.lockedPrimary = true;
            player.lockedGun = 'knife';
            applyWeaponState({ weapon: 'knife', ammo: 0, reserve: 0, reloadFor: 0, equipFor: 0, forceEquip: true });
          } else {
            player.lockedPrimary = false;
            player.lockedGun = null;
          }
        } else {
          bots?.setActorMelee?.(actor, isMelee);
          actor.focus = null;
          onActorVisual?.(actor, cmd.kind, cmd.team);
        }
        break;
      }

      case 'loadout': {
        if (cmd.id === 'player' && player) {
          player.lockedPrimary = cmd.lock;
          player.lockedGun = cmd.lock ? cmd.weapon : null;
          player.meleeOnly = cmd.lock && cmd.weapon === 'knife';
          armPlayer(cmd.weapon);
          break;
        }
        const bot = findActor(cmd.id);
        if (bot) {
          bots?.setActorMelee?.(bot, cmd.weapon === 'knife', { weapon: cmd.weapon });
        }
        break;
      }

      case 'refill': {
        if (cmd.id !== 'player') break; // AI 弹药无限
        const ws = getWeaponState();
        const stored = ws.stored;
        if (!stored) break;
        if (ws.weapon !== 'knife' && stored[ws.weapon]) {
          stored[ws.weapon].ammo = ws.ammo;
          stored[ws.weapon].reserve = ws.reserve;
        }
        const activeGun = ws.weapon === 'knife' ? (ws.primary ?? 'rifle') : ws.weapon;
        if (cmd.what === 'all') {
          if (cmd.rounds == null) {
            for (const kind of GUN_KINDS) fillWeapon(stored, kind, 'all', undefined);
          } else {
            fillWeapon(stored, activeGun, 'all', cmd.rounds);
          }
        } else if (cmd.what === 'reserve') {
          if (cmd.rounds == null) {
            for (const kind of GUN_KINDS) fillWeapon(stored, kind, 'reserve', undefined);
          } else {
            fillWeapon(stored, activeGun, 'reserve', cmd.rounds);
          }
        } else if (cmd.what === 'mag') {
          fillWeapon(stored, activeGun, 'mag', cmd.rounds);
        }
        if (ws.weapon !== 'knife') {
          syncActiveWeaponFromStored(stored, ws.weapon);
        }
        break;
      }

      case 'heal': {
        const actor = findActor(cmd.id);
        if (!actor || !actor.alive) break;
        if (cmd.hp) {
          const maxHp = actor.maxHp ?? 100;
          actor.hp = Math.min(maxHp, actor.hp + cmd.hp);
        }
        if (cmd.shield) {
          if (actor === player) {
            const maxShield = playerMaxShield();
            if (maxShield > 0) {
              actor.shieldHp = Math.min(maxShield, (actor.shieldHp ?? 0) + cmd.shield);
              if (actor.shieldHp > 0) actor.brokenFor = null;
            }
          } else {
            const maxShield = actor.maxShieldHp ?? 0;
            if (maxShield > 0) {
              actor.shieldHp = Math.min(maxShield, (actor.shieldHp ?? 0) + cmd.shield);
            }
          }
        }
        break;
      }

      case 'speed': {
        if (cmd.id === 'player' && player) {
          if (cmd.seconds == null) {
            player.baseSpeedScale = cmd.scale;
            player.speedScale = cmd.scale;
            player.speedTimer = 0;
          } else {
            if (player.baseSpeedScale == null) player.baseSpeedScale = player.speedScale ?? 1;
            player.speedScale = cmd.scale;
            player.speedTimer = cmd.seconds;
          }
          break;
        }
        const bot = findActor(cmd.id);
        if (bot && bots?.setActorSpeed) {
          bots.setActorSpeed(bot, cmd.scale, cmd.seconds ?? null);
        }
        break;
      }

      case 'damageScale': {
        const actor = findActor(cmd.id);
        if (actor) actor.damageScale = cmd.scale;
        break;
      }

      case 'offer': {
        offerPending = cmd;
        onOffer(cmd);
        break;
      }

      case 'loadMap': {
        loadingMap = true;
        const token = ++loadToken;
        const before = getPlayer?.();
        const carried = before && Object.fromEntries(CARRIED_PLAYER_FIELDS
          .filter((key) => before[key] !== undefined).map((key) => [key, before[key]]));
        Promise.resolve()
          .then(() => {
            if (!disposed && token === loadToken) return onLoadMap(cmd.district);
          })
          .then(
            () => {
              if (disposed || token !== loadToken) return;
              loadingMap = false;
              const player = getPlayer?.();
              if (carried && player && player !== before) Object.assign(player, carried);
              syncBotHooks();
              if (runtime && !runtime.finished) {
                clearField();
                dispatchWithSync({ type: 'mapReady' });
              }
            },
            (error) => {
              if (disposed || token !== loadToken) return;
              loadingMap = false;
              offerPending = null;
              onClearOffer();
              onLoadMapError?.(error, cmd.district);
            },
          );
        break;
      }

      case 'notice': {
        const seedVal = Number.isFinite(runtime?.state?.seed) ? runtime.state.seed : 1;
        storyCounter += 1;
        const roll = ((((seedVal * 1103515245 + storyCounter * 12345) >>> 0) % 10000) / 10000);
        const storyEntry = pickStory(cmd.key, roll);
        if (storyEntry) {
          const text = formatStory(storyEntry, getLocale());
          onNotice(Array.isArray(text) ? text.join(' ') : text);
        } else {
          onNotice(modeText(cmd.key, cmd.params));
        }
        break;
      }

      case 'finish': {
        loadToken++;
        lastResult = cmd.result;
        offerPending = null;
        loadingMap = false;
        onClearOffer();
        onFinish(cmd.result);
        break;
      }
    }
  }

  const createOptions = { ...options };
  if (persist && typeof persist.options === 'function') {
    try {
      const runOptions = persist.options(store, query);
      if (runOptions !== undefined) createOptions.run = runOptions;
    } catch { /* Storage failures must not prevent starting a match. */ }
  }

  runtime = createRuntime({
    mode,
    options: createOptions,
    host: handleCommand,
    onSave: persist && typeof persist.save === 'function'
      ? (state) => {
          try { persist.save(store, state); } catch { /* Ignore storage errors. */ }
        }
      : null,
    onSettle: persist && typeof persist.settle === 'function'
      ? (state, result) => {
          try { persist.settle(store, state, result); } catch { /* Ignore storage errors. */ }
        }
      : null,
  });

  function dispatchWithSync(event, { rearmNoCooldown = false } = {}) {
    if (event.type === 'hit' || event.type === 'down') quietFor = 0;
    if (disposed || runtime.finished) return [];
    const emitted = runtime.dispatch(event);
    if (!runtime.finished) syncNoCooldown({ rearm: rearmNoCooldown });
    return emitted;
  }

  function syncBotHooks() {
    const bots = getBots?.();
    if (!bots) return;
    bots.setRules?.(() => runtime.rules());
    bots.setBeforeDamage?.(({ victim, attacker, weapon }) => {
      reportHit({ victim, attacker, weapon });
      return !runtime.finished;
    });
    if (typeof onTelegraph === 'function') {
      bots.setTelegraph?.(onTelegraph);
    }
  }

  function resetPlayerRules() {
    const player = getPlayer?.();
    if (player) {
      player.team = null;
      player.kind = 'soldier';
      player.maxHp = 100;
      player.baseShieldMax = 0;
      player.shieldHp = 0;
      player.shieldDelayLeft = 0;
      player.brokenFor = null;
      player.speedScale = 1;
      player.baseSpeedScale = 1;
      player.speedTimer = 0;
      player.damageScale = 1;
      player.lockedPrimary = false;
      player.lockedGun = null;
      player.meleeOnly = false;
    }
    resetCombatTracking();
  }

  // 复活由玩法安排时，出场也由玩法安排：引擎预先放好的 AI 要先撤下。
  function clearField() {
    if (runtime.rules()?.autoRespawn === false) getBots?.()?.clearField?.();
  }

  function start() {
    if (disposed || runtime.finished) return;
    resetPlayerRules();
    lastResult = null;
    offerPending = null;
    loadingMap = false;
    syncBotHooks();
    clearField();
    dispatchWithSync({ type: 'start' });
    syncBotHooks();
  }

  function canEquip(nextWeapon) {
    const player = getPlayer?.();
    if (!player) return true;
    if (player.meleeOnly) return nextWeapon === 'knife';
    if (player.lockedPrimary) {
      if (nextWeapon === 'knife') return true;
      return nextWeapon === player.lockedGun;
    }
    return true;
  }

  function onWeaponChanged(prevWeapon, nextWeapon, prevAmmo) {
    if ((prevWeapon === 'rifle' || prevWeapon === 'sniper') && prevAmmo <= 0) {
      primaryEmptied = true;
    }
    if (nextWeapon === 'pistol' && primaryEmptied) {
      relayShot = 0;
    } else if (nextWeapon !== 'pistol') {
      relayShot = null;
      if (nextWeapon === 'rifle' || nextWeapon === 'sniper') {
        primaryEmptied = false;
      }
    }
  }

  function onPlayerReloaded(weapon) {
    if (weapon === 'rifle' || weapon === 'sniper') {
      primaryEmptied = false;
    }
  }

  function beginPlayerShot(weapon, ammoBefore, burst) {
    const cap = effectiveCapacity(weapon);
    const round = weapon === 'knife' ? 0 : Math.max(1, cap - ammoBefore + 1);
    const freeAmmo = Boolean(playerRules()?.freeAmmo);
    const left = weapon === 'knife' ? 0 : (freeAmmo ? ammoBefore : Math.max(0, ammoBefore - 1));
    if (weapon === 'sniper' && freeSniperShotReady) {
      freeSniperShotReady = false;
    }
    if (weapon === 'pistol' && relayShot !== null) {
      relayShot += 1;
    }
    if ((weapon === 'rifle' || weapon === 'sniper') && left === 0) {
      primaryEmptied = true;
    }
    return {
      weapon,
      round,
      left,
      burst: weapon === 'knife' ? 0 : Math.max(1, burst),
      streak: hitStreak[weapon] ?? 0,
      relay: weapon === 'pistol' ? relayShot : null,
      brokenFor: getPlayer?.()?.brokenFor ?? null,
    };
  }

  function computeDamage({
    attacker,
    victim,
    weapon,
    head = false,
    distance = 0,
    baseDamage = 0,
    shotMeta = null,
    pierced = 0,
    victimSpeed = 0,
  }) {
    const player = getPlayer?.();
    const attackerIsPlayer = attacker?.id === 'player';
    const victimIsPlayer = victim?.id === 'player';
    const shot = {
      attacker: attacker?.id ?? 'unknown',
      victim: victim?.id ?? 'unknown',
      weapon,
      head: Boolean(head),
      distance: Number.isFinite(distance) ? distance : 0,
      round: shotMeta?.round ?? 0,
      left: shotMeta?.left ?? 0,
      burst: shotMeta?.burst ?? 0,
      streak: shotMeta?.streak ?? (attackerIsPlayer ? (hitStreak[weapon] ?? 0) : 0),
      pierced,
      brokenFor: shotMeta ? shotMeta.brokenFor : (attackerIsPlayer ? (player?.brokenFor ?? null) : null),
      relay: shotMeta ? shotMeta.relay : (attackerIsPlayer && weapon === 'pistol' ? relayShot : null),
      braced: Boolean((victim?.crouch ?? 0) > 0 && victimSpeed < 0.15),
    };
    const modeScale = runtime.damage(shot);
    // Bot shots and melee contacts already include the attacker's multiplier.
    const atkScale = attackerIsPlayer ? (attacker.damageScale ?? 1) : 1;
    const takenScale = victimIsPlayer ? (playerRules()?.damageTaken ?? 1) : 1;
    return Math.max(0, baseDamage * atkScale * modeScale * takenScale);
  }

  function finishPlayerShot(weapon, hitAny) {
    if (!Object.hasOwn(hitStreak, weapon)) return;
    hitStreak[weapon] = hitAny ? hitStreak[weapon] + 1 : 0;
  }

  function applyPlayerDamage({
    amount,
    attacker = null,
    weapon = 'rifle',
    head = false,
    distance = 0,
    playerSpeed = 0,
  }) {
    const player = getPlayer?.();
    if (disposed || runtime.finished || !player || !player.alive || player.invulnerable) {
      return { damaged: false, converted: false, downed: false, rescued: false, damage: 0 };
    }
    if (isAlly(player, attacker)) {
      return { damaged: false, converted: false, downed: false, rescued: false, damage: 0 };
    }
    // The solo gunshot callback supplies the default rifle even for other loadouts.
    weapon = attacker?.weapon ?? weapon;
    const damage = computeDamage({
      attacker,
      victim: player,
      weapon,
      head,
      distance,
      baseDamage: amount,
      victimSpeed: playerSpeed,
    });
    if (!(damage > 0)) {
      return { damaged: false, converted: false, downed: false, rescued: false, damage: 0 };
    }

    const prevTeam = player.team;
    dispatchWithSync({
      type: 'hit',
      victim: 'player',
      attacker: attacker?.id ?? null,
      weapon,
    });

    if (runtime.finished || !player.alive || player.team !== prevTeam || isAlly(player, attacker)) {
      return {
        damaged: true,
        converted: player.team !== prevTeam,
        downed: false,
        rescued: false,
        damage: 0,
      };
    }

    let remaining = damage;
    const hadShield = (player.shieldHp ?? 0) > 0;
    if (hadShield) {
      const absorbed = Math.min(player.shieldHp, remaining);
      player.shieldHp -= absorbed;
      remaining -= absorbed;
      if (player.shieldHp <= 0) {
        player.shieldHp = 0;
        player.brokenFor = 0;
      }
    }
    player.shieldDelayLeft = playerShieldDelay();
    player.hp = Math.max(0, player.hp - remaining);

    if (player.hp > 0) {
      return { damaged: true, converted: false, downed: false, rescued: false, damage };
    }

    handlingPlayerDown = true;
    playerRescuedInDown = false;
    try {
      dispatchWithSync({
        type: 'down',
        victim: 'player',
        killer: attacker?.id ?? null,
        weapon,
        head: Boolean(head),
      });
    } finally {
      handlingPlayerDown = false;
    }

    if (playerRescuedInDown || (player.alive && player.hp > 0)) {
      return { damaged: true, converted: false, downed: false, rescued: true, damage };
    }
    return { damaged: true, converted: false, downed: true, rescued: false, damage, finished: runtime.finished };
  }

  function reportHit({ victim, attacker, weapon }) {
    if (disposed || !victim) return;
    dispatchWithSync({
      type: 'hit',
      victim: typeof victim === 'string' ? victim : victim.id,
      attacker: typeof attacker === 'string' ? attacker : (attacker?.id ?? null),
      weapon,
    });
  }

  function reportDown({ victim, killer, weapon, head = false }) {
    if (disposed || !victim) return;
    const killerId = typeof killer === 'string' ? killer : (killer?.id ?? null);
    dispatchWithSync({
      type: 'down',
      victim: typeof victim === 'string' ? victim : victim.id,
      killer: killerId,
      weapon,
      head: Boolean(head),
    }, { rearmNoCooldown: killerId === 'player' && weapon === 'sniper' && head });
  }

  function choose(event) {
    if (disposed || runtime.finished) return [];
    offerPending = null;
    onClearOffer();
    return dispatchWithSync(event);
  }

  function tick(dt) {
    if (disposed || offerPending || loadingMap || runtime.finished) return;
    const player = getPlayer?.();
    if (player && dt > 0) {
      if (player.speedTimer > 0) {
        player.speedTimer -= dt;
        if (player.speedTimer <= 0) {
          player.speedTimer = 0;
          player.speedScale = player.baseSpeedScale ?? 1;
        }
      }
      if (player.brokenFor !== null && player.brokenFor !== undefined) {
        player.brokenFor += dt;
      }
      const maxShield = playerMaxShield();
      if (maxShield > 0 && player.alive) {
        if ((player.shieldHp ?? 0) < maxShield) {
          if ((player.shieldDelayLeft ?? 0) > 0) {
            player.shieldDelayLeft = Math.max(0, player.shieldDelayLeft - dt);
          } else {
            player.shieldHp = Math.min(maxShield, (player.shieldHp ?? 0) + SHIELD_REGEN_RATE * dt);
            if (player.shieldHp > 0) player.brokenFor = null;
          }
        }
      }
    }
    const bots = getBots?.();
    const foesLeft = bots?.actors.filter((a) => a.alive && !isAlly(player, a)).length ?? 0;
    quietFor = foesLeft > 0 && foesLeft <= REVEAL_LEFT ? quietFor + dt : 0;
    dispatchWithSync({ type: 'tick', dt });
  }

  // 只剩一两个敌人又迟迟碰不上时，把他们标在雷达上。
  const revealsFoes = () => Boolean(resolveRules()?.reveal) && quietFor >= REVEAL_AFTER;

  // 首领分段、精英单段的生命，供界面画血条；最后一段在最左边。
  function foes() {
    const list = [];
    for (const a of getBots?.()?.actors ?? []) {
      if (!a.alive || (a.kind !== 'boss' && a.kind !== 'elite')) continue;
      const left = Math.max(0, Math.min(1, a.hp / (a.maxHp || 1)));
      const phase = a.boss?.phase ?? BOSS_PHASES;
      list.push({ kind: a.kind, name: a.name,
        parts: [...Array(a.kind === 'boss' ? BOSS_PHASES - phase : 0).fill(1), left,
          ...Array(a.kind === 'boss' ? phase - 1 : 0).fill(0)] });
    }
    return list;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    resetPlayerRules();
    if (previousPrimary && getWeaponState().primary !== previousPrimary) {
      applyWeaponState({ primary: previousPrimary });
    }
    loadToken++;
    offerPending = null;
    loadingMap = false;
    onClearOffer();
    const bots = getBots?.();
    bots?.setBeforeDamage?.(null);
    bots?.setRules?.(null);
  }

  return {
    get runtime() { return runtime; },
    get state() { return runtime.state; },
    get finished() { return runtime.finished; },
    get disposed() { return disposed; },
    get pausedByMode() { return Boolean(offerPending || loadingMap); },
    get offerPending() { return offerPending; },
    get loadingMap() { return loadingMap; },
    get result() { return lastResult; },
    get freeSniperShotReady() { return freeSniperShotReady; },
    rules: resolveRules,
    hud: () => ({ ...runtime.hud(), foes: foes() }),
    playerRules,
    start,
    tick,
    choose,
    dispose,
    isAlly,
    revealsFoes,
    syncBotHooks,
    reportHit,
    reportDown,
    applyPlayerDamage,
    canEquip,
    onWeaponChanged,
    onPlayerReloaded,
    beginPlayerShot,
    computeDamage,
    finishPlayerShot,
    effectiveCapacity,
    effectiveReload,
    effectiveDrawTime,
    effectiveFireInterval,
    effectiveSpread,
    playerMaxShield,
    playerShieldDelay,
    pierceCount,
    isFreeAmmo: () => Boolean(playerRules()?.freeAmmo),
    isInfiniteReserve: () => Boolean(playerRules()?.infiniteReserve),
    isNoCooldown: () => Boolean(freeSniperShotReady),
    isAlly,
    dispatch: (event) => dispatchWithSync(event),
  };
}
