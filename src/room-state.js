import { createSnapshotBuffer, lanInterpolationOptions } from './lan-interp.js';

// A roster or pause update keeps the same cache. Even a replay on the same map gets a new one.
export function roomTransition(previous, room, id) {
  const host = room.hostId === id;
  const canPause = host && room.phase === 'playing' && !room.players.some(p => p.connected && p.id !== id);
  let screen = room.phase;
  if (screen === 'menu' && !host) screen = 'waiting';
  if (screen === 'playing') {
    if (room.paused) screen = 'paused';
    else if (!room.players.some(p => p.id === id && p.ready)) screen = 'loading';
  }
  const cache = previous?.matchId === room.matchId ? previous.cache : {
    latest: null, events: [], seq: 0, predictor: null,
    // Only the desktop single room calls this transition. Its owner must have
    // joined through the private loopback listener, even when friends are online.
    snapshots: createSnapshotBuffer(lanInterpolationOptions(room.tickRate), host && room.tickRate === 60),
  };
  return { matchId: room.matchId, host, canPause, screen, cache };
}
