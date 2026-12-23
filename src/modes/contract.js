// Single source of truth for the gameplay mode protocol, events, and commands.
import { isBotDifficulty } from '../bot-gunner.js';

export const EVENTS = Object.freeze([
  'start',
  'tick',
  'down',
  'hit',
  'choose',
  'mapReady',
]);

export const COMMANDS = Object.freeze([
  'spawn',
  'respawn',
  'convert',
  'loadout',
  'refill',
  'heal',
  'speed',
  'damageScale',
  'offer',
  'loadMap',
  'notice',
  'finish',
]);

export const RIVALRY = Object.freeze(['ffa', 'teams']);
export const SPAWN_KINDS = Object.freeze([
  'soldier',
  'melee',
  'sniper',
  'heavy',
  'elite',
  'boss',
  'infected',
]);
export const PLACES = Object.freeze(['start', 'far', 'here']);
export const WEAPONS = Object.freeze(['rifle', 'sniper', 'pistol', 'knife']);
export const REFILL_TARGETS = Object.freeze(['mag', 'reserve', 'all']);
export const OFFER_SLOTS = Object.freeze(['perk', 'route']);

const EVENT_SET = new Set(EVENTS);
const COMMAND_SET = new Set(COMMANDS);
const RIVALRY_SET = new Set(RIVALRY);
const SPAWN_KIND_SET = new Set(SPAWN_KINDS);
const PLACE_SET = new Set(PLACES);
const WEAPON_SET = new Set(WEAPONS);
const REFILL_SET = new Set(REFILL_TARGETS);
const OFFER_SLOT_SET = new Set(OFFER_SLOTS);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
const isPositiveNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isNonNegativeNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isValidTeam = (value) => isNonEmptyString(value) || (typeof value === 'number' && Number.isFinite(value));

export function isKnownEvent(type) {
  return EVENT_SET.has(type);
}

export function checkMode(mode) {
  if (!isObject(mode)) throw new TypeError('Mode must be an object');
  if (!isNonEmptyString(mode.id)) throw new TypeError('Mode must define a non-empty string id');
  for (const method of ['create', 'reduce', 'rules', 'hud']) {
    if (typeof mode[method] !== 'function') {
      throw new TypeError(`Mode "${mode.id}" is missing function "${method}"`);
    }
  }
  if (mode.damage !== undefined && typeof mode.damage !== 'function') {
    throw new TypeError(`Mode "${mode.id}" field "damage" must be a function when provided`);
  }
  if (mode.persist !== undefined) {
    if (!isObject(mode.persist)) {
      throw new TypeError(`Mode "${mode.id}" field "persist" must be an object when provided`);
    }
    for (const hook of ['options', 'save', 'settle']) {
      if (mode.persist[hook] !== undefined && typeof mode.persist[hook] !== 'function') {
        throw new TypeError(`Mode "${mode.id}" persist.${hook} must be a function when provided`);
      }
    }
  }
  return true;
}

export function checkRules(rules) {
  if (!isObject(rules)) throw new TypeError('Mode rules must be an object');
  if (!RIVALRY_SET.has(rules.rivalry)) {
    throw new TypeError(`Invalid rules.rivalry: ${String(rules.rivalry)}`);
  }
  if (typeof rules.autoRespawn !== 'boolean') {
    throw new TypeError('rules.autoRespawn must be a boolean');
  }
  if (typeof rules.maxShooters !== 'number' || !Number.isFinite(rules.maxShooters) || rules.maxShooters < 0) {
    throw new TypeError(`Invalid rules.maxShooters: ${String(rules.maxShooters)}`);
  }
  if (rules.player !== undefined && rules.player !== null && !isObject(rules.player)) {
    throw new TypeError('rules.player must be an object when provided');
  }
  if (rules.reactionTime !== undefined && !isPositiveNumber(rules.reactionTime)) {
    throw new TypeError(`Invalid rules.reactionTime: ${String(rules.reactionTime)}`);
  }
  if (rules.reveal !== undefined && typeof rules.reveal !== 'boolean') {
    throw new TypeError('rules.reveal must be a boolean when provided');
  }
  if (rules.aim !== undefined && !isBotDifficulty(rules.aim)) {
    throw new TypeError(`Invalid rules.aim: ${String(rules.aim)}`);
  }
  if (rules.profiles !== undefined && rules.profiles !== null && !isObject(rules.profiles)) {
    throw new TypeError('rules.profiles must be an object when provided');
  }
  return true;
}

function assertField(condition, type, message) {
  if (!condition) throw new TypeError(`Invalid "${type}" command: ${message}`);
}

export function checkCommand(command) {
  if (!isObject(command) || !isNonEmptyString(command.type)) {
    throw new TypeError('Command must be an object with a non-empty string type');
  }
  const { type } = command;
  if (!COMMAND_SET.has(type)) {
    throw new TypeError(`Unknown command "${type}"`);
  }

  switch (type) {
    case 'spawn': {
      assertField(Array.isArray(command.list) && command.list.length > 0, type, 'list must be a non-empty array');
      for (const item of command.list) {
        assertField(isObject(item), type, 'each spawn entry must be an object');
        assertField(isNonEmptyString(item.id), type, 'entry requires a non-empty string id');
        assertField(SPAWN_KIND_SET.has(item.kind), type, `invalid kind "${String(item.kind)}"`);
        assertField(isPositiveNumber(item.hp), type, 'entry requires positive hp');
        assertField(PLACE_SET.has(item.place), type, `invalid place "${String(item.place)}"`);
        if (item.team !== undefined && item.team !== null) {
          assertField(isValidTeam(item.team), type, `invalid team "${String(item.team)}"`);
        }
        if (item.shield !== undefined) {
          assertField(isNonNegativeNumber(item.shield), type, 'shield must be a non-negative number');
        }
        if (item.weapon !== undefined && item.weapon !== null) {
          assertField(WEAPON_SET.has(item.weapon), type, `invalid weapon "${String(item.weapon)}"`);
        }
      }
      break;
    }
    case 'respawn': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(isPositiveNumber(command.hp), type, 'requires positive hp');
      assertField(PLACE_SET.has(command.place), type, `invalid place "${String(command.place)}"`);
      if (command.shield !== undefined) {
        assertField(isNonNegativeNumber(command.shield), type, 'shield must be a non-negative number');
      }
      break;
    }
    case 'convert': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(command.team === null || isValidTeam(command.team), type, `invalid team "${String(command.team)}"`);
      assertField(SPAWN_KIND_SET.has(command.kind), type, `invalid kind "${String(command.kind)}"`);
      assertField(isPositiveNumber(command.hp), type, 'requires positive hp');
      if (command.shield !== undefined) {
        assertField(isNonNegativeNumber(command.shield), type, 'shield must be a non-negative number');
      }
      break;
    }
    case 'loadout': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(WEAPON_SET.has(command.weapon), type, `invalid weapon "${String(command.weapon)}"`);
      assertField(typeof command.lock === 'boolean', type, 'lock must be a boolean');
      break;
    }
    case 'refill': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(REFILL_SET.has(command.what), type, `invalid what "${String(command.what)}"`);
      if (command.rounds !== undefined) {
        assertField(isPositiveNumber(command.rounds), type, 'rounds must be a positive number');
      }
      break;
    }
    case 'heal': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      const hasHp = command.hp !== undefined;
      const hasShield = command.shield !== undefined;
      assertField(hasHp || hasShield, type, 'requires hp or shield');
      if (hasHp) assertField(isNonNegativeNumber(command.hp), type, 'hp must be a non-negative number');
      if (hasShield) assertField(isNonNegativeNumber(command.shield), type, 'shield must be a non-negative number');
      break;
    }
    case 'speed': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(isPositiveNumber(command.scale), type, 'requires positive scale');
      if (command.seconds !== undefined && command.seconds !== null) {
        assertField(isPositiveNumber(command.seconds), type, 'seconds must be a positive number');
      }
      break;
    }
    case 'damageScale': {
      assertField(isNonEmptyString(command.id), type, 'requires a non-empty string id');
      assertField(isNonNegativeNumber(command.scale), type, 'requires non-negative scale');
      break;
    }
    case 'offer': {
      assertField(OFFER_SLOT_SET.has(command.slot), type, `invalid slot "${String(command.slot)}"`);
      assertField(
        Array.isArray(command.ids) && command.ids.length > 0 && command.ids.every(isNonEmptyString),
        type,
        'ids must be a non-empty array of non-empty strings',
      );
      if (command.rewards !== undefined) {
        assertField(isObject(command.rewards), type, 'rewards must be an object');
        for (const value of Object.values(command.rewards)) {
          assertField(isNonEmptyString(value), type, 'each reward value must be a non-empty string');
        }
      }
      break;
    }
    case 'loadMap': {
      assertField(isNonEmptyString(command.district), type, 'requires a non-empty string district');
      break;
    }
    case 'notice': {
      assertField(isNonEmptyString(command.key), type, 'requires a non-empty string key');
      break;
    }
    case 'finish': {
      assertField(isObject(command.result), type, 'requires a result object');
      assertField('winner' in command.result, type, 'result requires winner');
      assertField(
        command.result.winner === null || isNonEmptyString(command.result.winner),
        type,
        'result.winner must be null or a non-empty string',
      );
      if (command.result.marks !== undefined) {
        assertField(isNonNegativeNumber(command.result.marks), type, 'result.marks must be a non-negative number');
      }
      if (command.result.ranks !== undefined) {
        assertField(Array.isArray(command.result.ranks), type, 'result.ranks must be an array');
        for (const row of command.result.ranks) {
          assertField(isObject(row), type, 'rank row must be an object');
          assertField(isNonEmptyString(row.id), type, 'rank row requires id');
          assertField(
            typeof row.score === 'number' && Number.isFinite(row.score),
            type,
            'rank row requires finite score',
          );
        }
      }
      break;
    }
  }
  return true;
}

export function checkCommands(list) {
  if (!Array.isArray(list)) {
    throw new TypeError('Commands must be an array');
  }
  let finishIndex = -1;
  for (let i = 0; i < list.length; i++) {
    checkCommand(list[i]);
    if (list[i].type === 'finish') {
      if (finishIndex !== -1 || i !== list.length - 1) {
        throw new TypeError('No commands are allowed after "finish"');
      }
      finishIndex = i;
    }
  }
  return true;
}
