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
