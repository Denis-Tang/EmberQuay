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

// Same unlock and entry as a click, without pointer lock. No await or presentation
// opportunity separates them, so report their combined wall time as one blocking span.
export function startBenchMatch(audio, enterPlay, now = () => performance.now()) {
  const start = now();
  audio.unlock();
  enterPlay('new');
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
