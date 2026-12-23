export const sample = {
  id: 'sample',
  create: ({ seed }) => ({ seed, timer: { remaining: 1 } }),
  reduce(state, event) {
    if (event.type !== 'tick' || !state.timer.remaining) return { state, commands: [] };
    const remaining = Math.max(0, state.timer.remaining - event.dt);
    return {
      state: { ...state, timer: { remaining } },
      commands: remaining ? [] : [{ type: 'finish', result: { winner: null } }],
    };
  },
  rules: () => ({ rivalry: 'ffa', autoRespawn: true, maxShooters: 1 }),
  hud: state => ({ title: 'Sample', clock: state.timer.remaining, lines: [], ranks: [] }),
};

export const unknownCommand = {
  ...sample,
  reduce: (state, event) => event.type === 'start'
    ? { state, commands: [{ type: 'unlisted' }] }
    : sample.reduce(state, event),
};

// One defect per case. Require the intended failure, not just any thrown error.
const original = new WeakSet();
let counter = 0;
export const violations = [
  ['state mutation', { reduce(state) { state.timer.remaining = 0; } }, /read only property 'remaining'/],
  ['event mutation', { reduce(state, event) { event.data.value = 1; } }, /read only property 'value'/],
  ['Math.random', { reduce() { Math.random(); } }, /Math\.random/],
  ['Date.now', { reduce() { Date.now(); } }, /Date\.now/],
  ['performance.now', { reduce() { performance.now(); } }, /performance\.now/],
  ['different runs', { reduce: state => ({ state: { ...state, counter: counter++ }, commands: [] }) }, /determinism/],
  ['lossy state', { create: () => ({ timer: { remaining: Infinity } }) }, /JSON/],
  ['hidden state', {
    create(options) {
      const state = sample.create(options);
      original.add(state);
      return state;
    },
    reduce: (state, event) => original.has(state) ? sample.reduce(state, event) : { state, commands: [{ type: 'refill' }] },
  }, /continuation/],
  ['unknown command', unknownCommand, /unlisted/],
  ['unknown event', { reduce: state => ({ state: { ...state }, commands: [] }) }, /unknown event/],
  ['repeat finish', {
    reduce: (state, event) => state.timer.remaining ? sample.reduce(state, event) : { state, commands: [{ type: 'finish' }] },
  }, /after finish/],
  ['never finishes', { reduce: state => ({ state, commands: [] }) }, /no finish/],
];
