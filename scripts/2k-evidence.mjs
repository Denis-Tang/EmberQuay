import assert from 'node:assert/strict';

// Run in the page against the existing game context, never a feature-probe canvas.
export function readUnmaskedRenderer() {
  const gl = document.querySelector('.game-canvas')?.getContext('webgl2');
  if (!gl || gl.isContextLost()) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
}

export function requireHardwareRenderer(renderer, label) {
  const software = /swiftshader|llvmpipe|softpipe|swrast|lavapipe|\bwarp\b|microsoft basic|software|gdi generic|mesa offscreen|virtualbox|vmware|virgl|svga3d/i;
  const model = /\b(?:geforce(?: (?:rtx|gtx|gts|gt|mx|fx))? +\d\w*|(?:quadro|tesla|rtx) +[a-z]*\d\w*|titan (?:x|v|rtx)|radeon(?:\(tm\))? +(?:(?:rx|pro|vega) *)?[a-z]*\d\w*|firepro +[a-z]*\d\w*|(?:uhd|hd|iris(?:\((?:r|tm)\))?(?: xe| plus| pro)?|xe) graphics +[a-z]*\d\w*|arc(?:\(tm\))? +(?:graphics +)?[a-z]*\d\w*|apple [ma]\d+\w*|adreno(?: *\(tm\))? +\d+|mali-[gt]\d+|powervr +[a-z]+\d\w*)\b/i;
  // Some integrated parts report a family name followed by a PCI device ID rather than a model number.
  const integrated = /\b(?:iris(?:\((?:r|tm)\))? xe|uhd|arc(?:\(tm\))?|radeon(?:\(tm\))?) graphics +\(0x[0-9a-f]{4,8}\)/i;
  assert.ok(typeof renderer === 'string' && !software.test(renderer) && (model.test(renderer) || integrated.test(renderer)),
    `${label}: recognizable hardware GPU from WEBGL_debug_renderer_info required (got ${renderer})`);
  return renderer.trim();
}

export function summarize2kWindow({ timeOrigin, actions, frames, interruptions }, { map, reference }) {
  assert.equal(actions.length, 6, `${map}: expected all six phases`);
  assert.deepEqual(interruptions, [], `${map}: lock, visibility, focus, or held movement changed unexpectedly`);
  const before = actions[0].start, after = actions.at(-1).end;
  const checkLive = (s, label) => {
    assert.ok(Number.isFinite(s.t) && s.ready && s.district === map && s.mode === 'playing' && s.hp > 0 &&
      s.respawnFor === 0 && Number.isInteger(s.deaths) && s.deaths === before.deaths && s.photo === false &&
      s.locked && s.visible && s.focused && s.moving &&
      s.quality === 'high' && s.viewport[0] === 2560 && s.viewport[1] === 1440 && s.actors === 6 && s.renderReference === reference,
    `${map}: not continuously alive, locked and in the expected live 2K game (${label}, t=${s.t})`);
    assert.ok(s.weapon === 'rifle' && s.equipFor === 0 && s.reloadFor === 0 && s.reserve === before.reserve,
      `${map}: reload or weapon change during live sampling (${label}, t=${s.t})`);
  };
  const window = frames.filter(s => s.t >= before.t && s.t <= after.t);
  assert.ok(Number.isFinite(timeOrigin) && window.length >= 2 && window.at(-1).t - window[0].t >= 12000,
    `${map}: less than 12 s of rAF inside the real input window`);
  const deltas = [];
  for (const [i, frame] of window.entries()) {
    checkLive(frame, 'frame');
    if (!i) continue;
    const prev = window[i - 1], dt = frame.t - prev.t;
    assert.ok(dt > 0 && frame.seq > prev.seq, `${map}: non-advancing rAF/game frame`);
    deltas.push(dt);
  }
  const verified = actions.map(({ start, preFire, postFire, end }, i) => {
    const label = `phase ${i + 1}`;
    for (const s of [start, preFire, postFire, end]) checkLive(s, label);
    const covered = (from, to) => window.some(f => f.t > from.t && f.t <= to.t && f.seq > from.seq && f.seq <= to.seq);
    assert.ok((i === 0 || start.t === actions[i - 1].end.t) && end.t - start.t >= 1900 &&
      covered(start, preFire) && covered(preFire, postFire) && covered(postFire, end),
    `${map}: missing or non-contiguous live frame coverage in ${label}`);
    const distance = Math.hypot(preFire.x - start.x, preFire.z - start.z);
    const returnDistance = Math.hypot(end.x - postFire.x, end.z - postFire.z);
    const yaw = preFire.yaw - start.yaw;
    const turn = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
    const shots = preFire.ammo - postFire.ammo;
    assert.ok(distance > .5 && returnDistance > .5 && turn > .10 && shots > 0 &&
      start.ammo === preFire.ammo && postFire.ammo === end.ammo,
    `${map}: missing verified movement, turn, or isolated rifle fire in ${label}`);
    return { distance, returnDistance, turn, shots, start, preFire, postFire, end };
  });
  const totalMs = window.at(-1).t - window[0].t;
  return { before, after, actions: verified, deltas, totalMs,
    startEpochMs: timeOrigin + window[0].t, endEpochMs: timeOrigin + window.at(-1).t,
    fps: deltas.length * 1000 / totalMs,
    p95Ms: [...deltas].sort((a, b) => a - b)[Math.ceil(deltas.length * .95) - 1] };
}
