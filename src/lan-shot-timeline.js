import {SUBSTEP} from './lan-movement.js';

const renderTick = e => e.tick + (e.shotOffset ?? 0)/SUBSTEP;

// Each accepted state supplies the complete, ordered batch for one server tick.
export function createLanShotTimeline(self, { own, hurt }) {
  const queued = [], keys = new Set();
  let retiredThrough = -Infinity;
  return {
    receive(event, deaths) {
      if (event.shooter === self) {
        if (event.shooterDeaths === deaths) own(event);
        return;
      }
      const key = `${event.tick}:${event.eventIndex}`;
      if (event.tick <= retiredThrough || keys.has(key)) return;
      keys.add(key);
      queued.push(event);
      if (event.hit === self && !event.protected) hurt(event);
    },
    takeThrough(tick, peers) {
      if (!queued.length) return [];
      queued.sort((a, b) => renderTick(a) - renderTick(b) || a.eventIndex - b.eventIndex);
      const end = queued.findIndex(event => renderTick(event) > tick);
      const due = queued.splice(0, end === -1 ? queued.length : end);
      for (const event of due) keys.delete(`${event.tick}:${event.eventIndex}`);
      if (due.length) retiredThrough = due.at(-1).tick;
      // A late render can skip directly to the shooter's new life.
      return due.filter(event => !peers.some(peer => peer.id === event.shooter &&
        peer.alive && peer.deaths > event.shooterDeaths));
    },
    reset(through = -Infinity) {
      queued.length = 0;
      keys.clear();
      retiredThrough = through;
    },
  };
}
