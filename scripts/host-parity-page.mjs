// Serialized by Playwright before any page code. No OS input or pointer lock.
export function installParity({ origin, ticket, spawns, quality }) {
  Element.prototype.requestPointerLock = function () {
    void window.__countLock();
    return Promise.reject(new Error('Pointer lock forbidden'));
  };
  window.WebSocket = class extends WebSocket {
    constructor(url, ...args) {
      const dest = new URL(url, location.href);
      if (dest.origin !== origin.replace('http:', 'ws:') ||
          !(ticket && dest.pathname === '/ws' || args[0] === 'vite-hmr' && dest.pathname === '/')) {
        void window.__external();
        throw Error('Unexpected socket');
      }
      super(url, ...args);
    }
  };
  if (location.origin !== origin || !navigator.webdriver || !new URLSearchParams(location.search).has('hostparity')) return;
  localStorage.setItem('ember-quay.settings', JSON.stringify({ quality }));
  const frames = [], arrivals = [], samples = [];
  let move, shot, walking, hit, marker;
  window.__hostParity = {
    owner: ticket && {
      session: async () => ({ url: origin, hostToken: ticket }),
      status: async () => ({ hosting: false }), onChange: () => () => {},
    },
    place(player, actors) {
      Object.assign(player, spawns[0]);
      Object.assign(actors[0], spawns[1]);
      actors[0].model.root.position.set(actors[0].x, 0, actors[0].z);
    },
    // Record the order of push/sample, including same-time events and menu samples.
    track(buffer) {
      const { push, sample } = buffer;
      buffer.push = (state, at) => {
        arrivals.push({ at, tick: state.tick, clock: state.clock });
        push(state, at);
      };
      buffer.sample = at => {
        samples.push({ at, received: arrivals.length });
        return sample(at);
      };
    },
    record(frame, actors) {
      frame.done = performance.now();
      frame.remoteLife = {};
      frame.remote = {};
      frame.local = {};
      for (const a of actors) {
        frame.remoteLife[a.id] = a.alive ? a.deaths : null;
        if (a.model.root.visible) frame.remote[a.id] = a.model.root.position.toArray();
        if (!ticket) frame.local[a.id] = [a.x, a.z];
      }
      if (ticket) frame.sample = samples.length - 1;
      else frame.serverClock = frame.remoteClock = frame.t / 1000;
      frames.push(frame);
      marker ??= document.querySelector('.eq-hit');
      if (shot && hit == null && marker.getAnimations().length) hit = frame.done;

      // Schedule edges immediately after a rendered frame. The following game ticks
      // consume the same bindings and mouse deltas as the normal input handlers.
      const probe = window.__emberLanProbe, ms = frame.t - frames[0].t;
      if (!move && ms >= 300 && frame.life != null) {
        move = { at: performance.now(), index: frames.length - 1 };
        probe.hold(['forward']);
        probe.turn(.4);
      } else if (move && ms >= 500 && !shot && !walking) {
        probe.hold([]);
        probe.turn(0);
        if (ms >= 1100) {
          const target = actors[0].model.root.position;
          const dx = frame.cam[0] - target.x, dz = frame.cam[2] - target.z;
          probe.look(Math.atan2(dx, dz), Math.atan2(target.y + 1.1 - frame.cam[1], Math.hypot(dx, dz)));
          shot = performance.now();
          probe.hold(['fire']);
        }
      } else if (shot && frame.fire) probe.hold([]);
      if (!walking && ms >= 1800) {
        walking = true;
        probe.turn(-1.15);
        probe.hold(['forward']);
      }
    },
    complete: () => frames.length && frames.at(-1).t - frames[0].t >= 8000,
    collect: () => ({ frames, arrivals, samples, move, shot, hit, origin: performance.timeOrigin }),
  };
}
