// Compare with the last sample, including programs linked between callbacks. Released
// programs never subtract from the count or stay alive just for the probe.
export function createProgramCounter(programs) {
  const seen = new WeakSet(programs);
  return current => {
    let added = 0;
    for (const program of current) {
      if (seen.has(program)) continue;
      seen.add(program);
      added++;
    }
    return added;
  };
}

// Unlock and entry preparation share one blocking span. The final HUD switch
// after the full-rate draws is timed separately.
export function startBenchMatch(audio, beginEntry, now = () => performance.now()) {
  const start = now();
  audio.unlock();
  beginEntry('new');
  return [now() - start];
}

export function createBenchTrigger(shotDelay) {
  let firstFrame;
  return now => {
    firstFrame ??= now;
    const elapsed = now - firstFrame - shotDelay * 1000;
    return elapsed >= 0 && elapsed % 3000 < 1000;
  };
}

// Turning the same way twice brings a running player back along the lane.
// Alternate the side of each round trip. Integrate elapsed time, not
// frame count. Even a stall longer than the turn must land on its endpoint
// and show it for a full second before the next turn starts.
export const TURN_DIRECTIONS = [1, 1, -1, -1, 1, 1, -1, -1];
export function createBenchTurn(durationMs) {
  let next, runAt, index = 0, progress = 0, landed;
  return now => {
    next ??= now + 1800;
    runAt ??= now + 700;
    if (now > next && index < TURN_DIRECTIONS.length) {
      // A flick accelerates and slows down again. Sample the cumulative
      // angle so even an uneven sequence of frames sums to exactly 180°.
      const u = Math.min(1, (now - next) / durationMs);
      const step = (1 - Math.cos(Math.PI * u)) / 2;
      const delta = (step - progress) * Math.PI * TURN_DIRECTIONS[index];
      const turn = { index: index + 1, segment: 'turn', delta, forward: true };
      progress = step;
      if (step === 1) {
        landed = now;
        next = now + 1000;
        progress = 0;
        index++;
      }
      return turn;
    }
    const segment = index === 0 ? (now < next - 800 ? 'entry' : 'hold')
      : now - landed < 200 ? 'after' : 'hold';
    return { index, segment, delta: 0, forward: now >= runAt, done: index === TURN_DIRECTIONS.length && now >= next };
  };
}

// GPU time per render section via EXT_disjoint_timer_query_webgl2 (bench mode only).
// TIME_ELAPSED queries cannot nest, so sections must be sequential within a frame, and
// probes share one lock: while one probe's query is open, the others skip their sections.
let open = null;
// Results arrive a few frames late; poll() drains finished queries in order.
export function createGpuProbe(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const free = [], pending = [], samples = [];
  let active = null, frame = 0, tag = null, disjointFrames = 0;
  return {
    supported: Boolean(ext),
    get frameId() { return frame; },
    get frameTag() { return tag; },
    /** Start a new frame; `meta` is copied onto every sample from this frame. */
    frame(meta) { frame++; tag = meta; },
    begin(name) {
      if (!ext || active || open || !tag) return;
      const query = free.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      active = { query, name, frame, tag }; open = active;
    },
    end() {
      if (!active) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(active); active = null; open = null;
    },
    poll() {
      if (!ext) return;
      // A disjoint event (clock change, context switch) invalidates every in-flight result.
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (pending.length) {
        const item = pending[0];
        if (!disjoint && !gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)) break;
        pending.shift();
        if (disjoint) disjointFrames++;
        else samples.push({ frame: item.frame, name: item.name, ms: gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6, ...item.tag });
        free.push(item.query);
      }
    },
    /** Stop tagging new frames and hand back everything resolved so far. */
    drain() { tag = null; const out = samples.splice(0); return { samples: out, pending: pending.length, disjointFrames }; },
  };
}
