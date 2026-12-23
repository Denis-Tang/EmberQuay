// Three-phase boss encounter rules for Expedition station 6.
// Phase 1: bursts & repositioning.
// Phase 2: summons 3 soldiers + sweeping laser telegraph (blocked by cover).
// Phase 3: solo fight, faster repositioning, 2s vulnerable window after each volley.
import { enemyHp } from './enemies.js';

export const BOSS_PHASES = 3;

export function bossIdForPhase(phase) {
  return `boss-${phase}`;
}

export function bossPhaseFromId(id) {
  if (typeof id !== 'string') return 0;
  if (id === 'boss-1') return 1;
  if (id === 'boss-2') return 2;
  if (id === 'boss-3') return 3;
  return 0;
}

export function buildBossPhaseSpawn({ phase, difficulty, heat, nextSeq }) {
  let seq = nextSeq;
  const bossHp = enemyHp('boss', difficulty, heat);
  const bossEntry = {
    id: bossIdForPhase(phase),
    name: '沈铁',
    kind: 'boss',
    team: 'enemy',
    hp: bossHp,
    shield: 0,
    weapon: 'rifle',
    place: phase === 1 ? 'far' : 'here',
  };

  if (phase === 2) {
    const soldierHp = enemyHp('soldier', difficulty, heat);
    const escort = [];
    for (let i = 0; i < 3; i++) {
      seq += 1;
      escort.push({
        id: `e-boss-escort-${seq}`,
        kind: 'soldier',
        team: 'enemy',
        hp: soldierHp,
        shield: 0,
        weapon: 'rifle',
        place: 'far',
      });
    }
    // Escort first so automated contract/test drains clear summons cleanly, while
    // the boss still spawns in-place in the exact same command list.
    return { list: [...escort, bossEntry], nextSeq: seq };
  }

  return { list: [bossEntry], nextSeq: seq };
}
