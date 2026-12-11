const recoilPattern = [0, -.0018, .0011, .0028, .0039, .0007, -.0037, -.0029, -.0016, .0021, .0035, .0014];

export function shotRecoil(x, y, {precision, aim, burst}) {
  return {
    x: x+recoilPattern[(burst-1)%recoilPattern.length]*(aim ? .69 : 1),
    y: Math.min(.097, Math.max(0, y+(precision ? .032 : aim ? .0055 : .0082)+Math.min(burst, 9)*.00115)),
  };
}

export function emitLocalTracer({weapon, scoped, model, camera, direction, start, end, fx, style}) {
  if (weapon === 'sniper' && scoped) {
    start.set(.095, -.075, 0).applyQuaternion(camera.quaternion).add(camera.position).addScaledVector(direction, .55);
  } else {
    // Preserve the nozzle's screen coordinates across viewmodel and world camera FOVs.
    model.muzzle(start);
    const projection = model.camera.projectionMatrix.elements[5]/camera.projectionMatrix.elements[5];
    start.x *= projection;
    start.y *= projection;
    start.applyQuaternion(camera.quaternion).add(camera.position);
  }
  fx.tracer(start, end, true);
  if (weapon === 'sniper') fx.spawnSniperTrail?.(start, end, style);
}

export function createLanShotPresentation({predicted, fallback, hit, wall}) {
  // Keep identities for the match so replay, delayed knife contact and repeated events
  // cannot replay either presentation or confirmed feedback after an ack.
  const shown = new Map();
  function key({seq, shotIndex, pressSeq, pressShot}) {
    if (Number.isSafeInteger(pressSeq) && Number.isSafeInteger(pressShot)) return `rifle:${pressSeq}:${pressShot}`;
    if (Number.isSafeInteger(seq) && Number.isSafeInteger(shotIndex)) return `${seq}:${shotIndex}`;
  }
  return {
    predict(attack) {
      const id = key(attack);
      if (shown.has(id)) return;
      shown.set(id, 'predicted');
      predicted(attack);
    },
    confirm(event) {
      const id = key(event), state = shown.get(id);
      if (state === 'confirmed') return;
      if (id !== undefined) shown.set(id, 'confirmed');
      if (state !== 'predicted') fallback(event);
      if (event.hit && !event.protected) hit(event);
      else if (event.wall) wall(event);
    },
  };
}
