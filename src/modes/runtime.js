import { checkCommands, checkMode } from './contract.js';

export function createRuntime({ mode, options = {}, host = () => {}, onSave = null, onSettle = null } = {}) {
  checkMode(mode);
  if (typeof host !== 'function') {
    throw new TypeError('Runtime host must be a function');
  }
  if (onSave !== null && typeof onSave !== 'function') {
    throw new TypeError('Runtime onSave must be a function or null');
  }
  if (onSettle !== null && typeof onSettle !== 'function') {
    throw new TypeError('Runtime onSettle must be a function or null');
  }

  let state = mode.create(options);
  let finished = false;
  let settled = false;
  let dispatching = false;
  const queue = [];

  function stepOne(event) {
    const result = mode.reduce(state, event);
    if (!result || typeof result !== 'object' || !('state' in result) || !('commands' in result)) {
      throw new TypeError(`Mode "${mode.id}" reduce must return { state, commands }`);
    }
    const { state: nextState, commands } = result;
    checkCommands(commands);
    if (finished && commands.length > 0) {
      throw new Error(`Mode "${mode.id}" emitted commands after finish`);
    }
    state = nextState;
    for (const command of commands) {
      if (command.type === 'finish') {
        finished = true;
        if (!settled) {
          settled = true;
          onSettle?.(state, command.result);
        }
      }
      host(command);
      if (command.type === 'offer' || command.type === 'loadMap') {
        onSave?.(state, command);
      }
    }
    return commands;
  }

  function dispatch(event) {
    if (dispatching) {
      queue.push(event);
      return [];
    }
    dispatching = true;
    try {
      const emitted = stepOne(event);
      while (queue.length > 0) {
        stepOne(queue.shift());
      }
      return emitted;
    } finally {
      queue.length = 0;
      dispatching = false;
    }
  }

  function damage(shot) {
    if (typeof mode.damage !== 'function') return 1;
    const scale = mode.damage(state, shot);
    if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 0) {
      throw new TypeError(`Mode "${mode.id}" damage() must return a non-negative finite number`);
    }
    return scale;
  }

  return {
    dispatch,
    get state() { return state; },
    get finished() { return finished; },
    hud: () => mode.hud(state),
    rules: () => mode.rules(state),
    damage,
  };
}
