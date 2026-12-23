// Expedition mode entry point combining pure run-state rules with bilingual strings.
import {
  createRunState,
  reduceRunState,
  runDamage,
  runHud,
  runRules,
} from '../run/run-state.js';
import { registerExpeditionStrings } from '../run/strings.js';

registerExpeditionStrings();

export default {
  id: 'expedition',
  create: createRunState,
  reduce: reduceRunState,
  rules: runRules,
  damage: runDamage,
  hud: runHud,
};
