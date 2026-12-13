import {SUBSTEP} from './lan-movement.js';

const renderTick = e => e.tick + (e.shotOffset ?? 0)/SUBSTEP;

// Each accepted state supplies the complete, ordered batch for one server tick.
export function createLanShotTimeline(self, { own, hurt }) {
  const queued = [], keys = new Set(), shown = new Set();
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
    takeThrough(tick, peers, loopbackHost = false) {
      if (!queued.length) return [];
      queued.sort((a, b) => renderTick(a) - renderTick(b) || a.eventIndex - b.eventIndex);
      const end = queued.findIndex(event => renderTick(event) > tick);
      const due = queued.splice(0, end === -1 ? queued.length : end);
      for (const event of due) keys.delete(`${event.tick}:${event.eventIndex}`);
      if (due.length) retiredThrough = due.at(-1).tick;
      // Keep an early BOT hit queued for deduplication until its normal render
      // tick. Advancing retiredThrough here would discard unrelated shots.
      const shots = due.filter(event => !shown.delete(event) && !peers.some(peer => peer.id === event.shooter &&
        peer.alive && peer.deaths > event.shooterDeaths));
      if (loopbackHost) for (const event of queued) {
        if (event.hit !== self || event.protected || shown.has(event)) continue;
        const bot = peers.find(p => p.id === event.shooter && p.kind === 'bot');
        if (bot?.alive && bot.deaths === event.shooterDeaths) {
          shown.add(event);
          shots.push(event);
        }
      }
      return shots;
    },
    reset(through = -Infinity) {
      queued.length = 0;
      keys.clear();
      shown.clear();
      retiredThrough = through;
    },
  };
}
