// Expedition mode entry point combining pure run-state rules, persistence, and bilingual strings.
import {
  createRunState,
  reduceRunState,
  runDamage,
  runHud,
  runRules,
} from '../run/run-state.js';
import {
  resolveRunOptions,
  saveRun,
  settleRunOnce,
} from '../run/progress.js';
import { registerExpeditionStrings } from '../run/strings.js';

registerExpeditionStrings();

export default {
  id: 'expedition',
  create: createRunState,
  reduce: reduceRunState,
  rules: runRules,
  damage: runDamage,
  hud: runHud,
  persist: {
    options: resolveRunOptions,
    save: (storage, state) => {
      if (state && !state.finished) saveRun(storage, state);
    },
    settle: (storage, state, result) => {
      settleRunOnce(storage, state, result);
    },
  },
};
