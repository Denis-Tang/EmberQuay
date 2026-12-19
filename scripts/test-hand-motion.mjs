import assert from 'node:assert/strict';
import test from 'node:test';
import {BackSide, Box3, FrontSide, Matrix4, Mesh, Ray, Raycaster, Vector3} from 'three';
import {magazineHold, boltSlap} from '../src/reload-kinetics.js';
import {createArmSpring} from '../src/hand-motion.js';
import {createEquipMotion, createViewmodel} from '../src/viewmodel.js';
import {STYLE_IDS} from '../src/viewmodel-styles.js';

const times = {rifle: .34, sniper: .56};
const keys = ['leftWrist', 'rightWrist', 'palm', 'cell'];
const tips = ['LeftMiddleTip', 'RightMiddleTip', 'Reload cell'];
const epsilon = 1e-6;

// artPose updates matrixWorld. Also track the rendered finger chains and the
// moving object, so stationary contact markers alone cannot satisfy the test.
function observe(model) {
  const nodes = tips.map(name => model.rig.getObjectByName(name));
  return () => {
    const pose = model.artPose();
    const points = keys.map(k => new Vector3(...pose[k]));
    for (const node of nodes) points.push(new Vector3().setFromMatrixPosition(node.matrixWorld));
    if (pose.cellExtension > 0) assert.ok(points[2].distanceTo(points[3]) < 1e-10, 'lost palm contact');
    return {points, grip: pose.reloadGrip, extension: pose.cellExtension, raised: pose.raised};
  };
}

function compare(a, b, label) {
  assert.equal(a.raised, b.raised, label);
  assert.ok(Math.abs(a.grip - b.grip) < epsilon && Math.abs(a.extension - b.extension) < epsilon, label);
  a.points.forEach((p, i) => {
    const distance = p.distanceTo(b.points[i]);
    assert.ok(distance < epsilon, `${label} ${[...keys, ...tips][i]} error ${distance}`);
  });
}

function play(kind, style, path, hz) {
  const other = kind === 'rifle' ? 'sniper' : 'rifle';
  const make = id => createViewmodel(id, {weaponStyle: style, handStyle: style});
  function build() {
    const model = make(kind);
    if (path === 'cancel') return {driver: model, read: observe(model), kind: () => kind};
    const models = {[kind]: model, [other]: make(other)};
    const driver = createEquipMotion(models, kind, times);
    const readers = {[kind]: observe(model), [other]: observe(models[other])};
    return {driver, read: () => readers[driver.snapshot().kind](), kind: () => driver.snapshot().kind};
  }
  const active = build(), control = build();
  active.driver.update(0, {reload: magazineHold.extended});
  const start = active.read();
  assert.equal(start.extension, 1);
  assert.equal(start.grip, 1);
  function select(next) {
    const before = active.read();
    for (const {driver} of [active, control]) driver.select(next);
    compare(active.read(), before, 'select changed pose before time advanced');
  }
  if (path !== 'cancel') select(other);
  const frames = [];
  let previous, peak = 0, first = 0;
  for (let tick = 0; tick <= hz * .75; tick++) {
    if (tick !== 0) {
      if (path === 'reverse' && tick === hz / 20 + 1) select(kind); // exactly 50 ms into holster
      for (const {driver} of [active, control]) driver.update(1 / hz, {reload: 0});
    }
    const pose = active.read(), neutral = control.read(), shown = active.kind();
    assert.equal(shown, control.kind());
    if (path !== 'switch') assert.equal(shown, kind);
    if (tick === 1) assert.ok(pose.extension > .8 && pose.extension < 1, 'abrupt or stalled cancellation');
    // Subtract the exact same idle sway and deliberate holster/draw animation.
    // The exchange between different models is already checked offscreen by test-equip-motion.
    const residual = pose.points.map((v, i) => v.clone().sub(neutral.points[i]));
    if (previous && shown === kind) {
      const step = Math.max(...residual.map((v, i) => v.distanceTo(previous[i]))) * hz / 120;
      if (tick === 1) first = step;
      peak = Math.max(peak, step);
    }
    if (tick >= hz / 2 || shown !== kind) compare(pose, neutral, 'handoff still affecting the rig');
    previous = residual;
    frames.push({shown, ...pose});
  }
  if (path !== 'cancel') {
    const finalKind = path === 'switch' ? other : kind;
    assert.deepEqual(active.driver.snapshot(), {kind: finalKind, target: finalKind, phase: 'ready', progress: 1, stow: 0});
  }
  return {first, peak, frames};
}

for (const path of ['cancel', 'switch', 'reverse']) {
  test(`mid-handoff ${path}: both hands and prop stay continuous and match at 60/120 Hz`, t => {
    let first = 0, peak = 0;
    for (const kind of Object.keys(times)) for (const style of STYLE_IDS) {
      const slow = play(kind, style, path, 60), fast = play(kind, style, path, 120);
      first = Math.max(first, slow.first, fast.first);
      peak = Math.max(peak, slow.peak, fast.peak);
      slow.frames.forEach((pose, i) => {
        const other = fast.frames[2 * i];
        assert.equal(pose.shown, other.shown);
        compare(pose, other, `${kind}/${style} at ${i}/60 s`);
      });
    }
    t.diagnostic(`maximum displacement per 1/120 s: first ${first.toFixed(5)}, overall ${peak.toFixed(5)}`);
    assert.ok(first <= .035, 'first cancellation step exceeds a normal handoff step');
    assert.ok(peak <= .060, 'visible discontinuity during recovery');
  });
}

test('reset immediately restores the initial hand pose and clears in-flight recovery', () => {
  for (const kind of Object.keys(times)) for (const style of STYLE_IDS) {
    const make = () => createViewmodel(kind, {weaponStyle: style, handStyle: style});
    const actual = make(), idle = make(), sample = observe(actual), reference = observe(idle);
    actual.update(1 / 60, {reload: magazineHold.extended});
    for (let i = 0; i < 4; i++) actual.update(1 / 120);
    actual.reset();
    compare(sample(), reference(), 'stale transforms immediately after reset');
    for (let i = 0; i <= 30; i++) {
      const dt = i ? 1 / 60 : 0;
      actual.update(dt);
      idle.update(dt);
      compare(sample(), reference(), 'recovery resumed after reset');
    }
  }
});

test('support glove: thumb seats on the side and cradling fingers meet the underside', t => {
  const ray = new Raycaster(), vertex = new Vector3(), hits = [], bounds = new Box3();
  let count = 0, worstThumb = 0, worstCradle = 0;
  for (const kind of Object.keys(times)) {
    const model = createViewmodel(kind);
    for (const weapon of STYLE_IDS) for (const hand of STYLE_IDS) {
      model.setStyles({weapon,hand});
      model.reset();
      model.update(1/60);
      model.scene.updateMatrixWorld(true);
      const part = name => model.rig.getObjectByName('Left'+name);
      const body = model.rig.getObjectByName('Reload cell').parent;
      const solids = solidMeshes(body).map(mesh => ({mesh, box:new Box3().setFromObject(mesh)}));
      const label = `${kind}/${weapon}/${hand}`;
      function contact(pads, axis, name) {
        const dir = ray.ray.direction.copy(axis).transformDirection(body.matrixWorld);
        let gap = Infinity;
        for (const pad of pads) {
          bounds.setFromObject(pad).expandByScalar(.003);
          const near = solids.filter(s => s.box.intersectsBox(bounds)).map(s => s.mesh);
          if (!near.length) continue;
          const pos = pad.geometry.attributes.position;
          for (let i=0; i<pos.count; i++) {
            vertex.fromBufferAttribute(pos,i).applyMatrix4(pad.matrixWorld);
            ray.ray.origin.copy(vertex).addScaledVector(dir,-.25);
            hits.length = 0;
            ray.intersectObjects(near,false,hits);
            if (hits.length) gap = Math.min(gap, hits[0].distance-.25);
          }
        }
        count++;
        assert.ok(Math.abs(gap) < .001, `${label} ${name}: ${gap*1000} mm`);
        return Math.abs(gap)*1000;
      }
      // EQ-17 wraps both flanks; test-rifle-craft measures that solid separately.
      if (kind === 'sniper') {
        const tip = part('ThumbIP').children.find(o=>o.isMesh);
        worstThumb = Math.max(worstThumb,contact([tip],new Vector3(1,0,0),'thumb'));
        for (const name of ['PalmPads','IndexMCP','MiddleMCP','RingMCP','PinkyMCP']) {
          worstCradle = Math.max(worstCradle,contact(solidMeshes(part(name)),new Vector3(0,1,0),name));
        }
      }
      // The moving end of the continuous thenar loft must cover the knuckle,
      // including while the fingers open. A rigid extra stump cannot follow it.
      const bridge = part('ThenarEminence'), mcp = part('ThumbMCP');
      for (const reload of [0, .12, .35, .66, .92, 1]) {
        model.update(1/120,{reload});
        model.scene.updateMatrixWorld(true);
        const end = vertex.fromBufferAttribute(bridge.geometry.attributes.position,bridge.geometry.attributes.position.count-1);
        mcp.parent.worldToLocal(bridge.localToWorld(end));
        assert.ok(end.sub(mcp.position).distanceTo(new Vector3(0,.007,0)) < .00001, `${label} detached thumb at ${reload}`);
      }
    }
  }
  t.diagnostic(`${count} surface checks: max thumb ${worstThumb.toFixed(3)} mm, cradle ${worstCradle.toFixed(3)} mm`);
});

// Probe the actual soft fingertip surface, including the thumb on the side.
// Distances are signed along the local normal of the cell, in scene units.
// Decorative transparent strips must never substitute for the solid surface.
test('all five finger pads follow the solid prop through catch, travel and return', t => {
  const ray = new Raycaster(), p = new Vector3(), hits = [];
  let count = 0, min = Infinity, max = -Infinity;
  for (const kind of Object.keys(times)) {
    const model = createViewmodel(kind);
    for (const weapon of STYLE_IDS) for (const hand of STYLE_IDS) {
      model.setStyles({ hand, weapon });
      const cell = model.rig.getObjectByName('Reload cell');
      const solid = solidMeshes(cell);
      const {grab, seated} = magazineHold;
      for (let step = 0; step <= 9; step++) {
        const reload = grab + (seated - grab) * (step / 9);
        model.update(1/120, { reload });
        const pose = model.artPose();
        assert.equal(pose.reloadGrip, 1);
        if (step === 9) assert.equal(pose.cellExtension, 0);
        for (const name of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
          const end = model.rig.getObjectByName('Left' + name + 'Tip').parent;
          const pad = end.children.find(o => o.isMesh);
          const pos = pad.geometry.attributes.position;
          const dir = ray.ray.direction;
          if (name === 'Thumb') dir.set(1, 0, 0);
          else dir.set(0, 0, 1);
          dir.transformDirection(cell.matrixWorld);
          let gap = Infinity;
          for (let i = 0; i < pos.count; i++) {
            p.fromBufferAttribute(pos, i).applyMatrix4(pad.matrixWorld);
            ray.ray.origin.copy(p).addScaledVector(dir, -.2);
            hits.length = 0;
            ray.intersectObjects(solid, false, hits);
            if (hits.length) gap = Math.min(gap, hits[0].distance - .2);
          }
          assert.ok(Math.abs(gap) < .001, [kind, weapon, hand, reload, name, gap].join(' '));
          min = Math.min(min, gap);
          max = Math.max(max, gap);
          count++;
        }
      }
    }
  }
  t.diagnostic(`${count} finger-pad samples, signed gap ${min.toFixed(6)} to ${max.toFixed(6)}, ` +
    `max |gap| ${(1000 * Math.max(-min, max)).toFixed(6)} mm`);
});

function solidMeshes(group) {
  const meshes = [];
  group.traverse(o => {
    if (o.isMesh && !o.material.transparent) meshes.push(o);
  });
  assert.ok(meshes.length);
  return meshes;
}

// An opaque material batch can span the whole weapon. Index its exact triangles
// in mesh space once; animation only changes the ray's transform into that space.
function triangleIndex(mesh) {
  const {index, attributes: {position}, drawRange} = mesh.geometry;
  const vertices = Array.from({length: position.count}, (_, i) => new Vector3().fromBufferAttribute(position, i));
  const vertex = i => vertices[index ? index.getX(i) : i];
  const triangles = [];
  const end = Math.min(index ? index.count : position.count, drawRange.start + drawRange.count);
  for (let i = Math.max(0, drawRange.start); i < end; i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
    const box = new Box3().setFromPoints([a, b, c]);
    triangles.push({a, b, c, box, center: box.getCenter(new Vector3())});
  }
  function build(faces) {
    const box = new Box3();
    for (const face of faces) box.union(face.box);
    // Pad only the broad phase so it cannot reject a ray on a shared edge.
    box.expandByScalar(epsilon);
    if (faces.length <= 16) return {box, faces};
    const {x, y, z} = box.getSize(new Vector3());
    const axis = x > y && x > z ? 'x' : y > z ? 'y' : 'z';
    faces.sort((a, b) => a.center[axis] - b.center[axis]);
    const middle = faces.length >> 1;
    return {box, left: build(faces.slice(0, middle)), right: build(faces.slice(middle))};
  }
  return build(triangles);
}

function anyTriangleOnRay(node, ray, visit) {
  if (!ray.intersectsBox(node.box)) return false;
  if (node.faces) return node.faces.some(visit);
  return anyTriangleOnRay(node.left, ray, visit) || anyTriangleOnRay(node.right, ray, visit);
}

function indexedSolid(mesh) {
  // Keep the stock query for any mesh whose raycast isn't just static triangles
  // with one material (e.g. skinned/morphed geometry or material groups).
  const tree = mesh.raycast === Mesh.prototype.raycast && !mesh.morphTargetInfluences &&
    !Array.isArray(mesh.material) ? triangleIndex(mesh) : null;
  return {mesh, tree, box: new Box3(), toLocal: new Matrix4()};
}

test('slap and return keep the cell seated and the left hand outside the solid model', t => {
  const {start, released, peak, end} = boltSlap;
  const samples = [released, peak, peak + .025];
  for (let i = 1; i <= 27; i++) samples.push(start + (end - start) * (i / 27));
  const steps = [...new Set(samples)].sort((a, b) => a - b);
  const ray = new Raycaster(), p = new Vector3(), across = new Vector3(), hits = [];
  const bounds = new Box3(), localRay = new Ray(), hit = new Vector3();
  // Enter the same opaque mesh from both sides. A finger wrapped around
  // the far side is outside it. Allow only 1e-6 scene units for roundoff.
  function hitsBeforeVertex({mesh, tree, toLocal}, side) {
    ray.ray.origin.copy(p).addScaledVector(across, -.25 * side);
    ray.ray.direction.copy(across).multiplyScalar(side);
    if (!tree) {
      hits.length = 0;
      ray.intersectObject(mesh, false, hits);
      return hits.length > 0 && hits[0].distance < .25 - epsilon;
    }
    if (!ray.layers.test(mesh.layers)) return false;
    localRay.copy(ray.ray).applyMatrix4(toLocal);
    const materialSide = mesh.material.side;
    // Existence before the cutoff is equivalent to sorting hits and testing the closest.
    // Match Mesh.raycast's winding and measure the cutoff in world units, not local ones.
    return anyTriangleOnRay(tree, localRay, ({a, b, c}) => {
      const intersection = materialSide === BackSide
        ? localRay.intersectTriangle(c, b, a, true, hit)
        : localRay.intersectTriangle(a, b, c, materialSide === FrontSide, hit);
      return intersection !== null &&
        hit.applyMatrix4(mesh.matrixWorld).distanceTo(ray.ray.origin) < .25 - epsilon;
    });
  }
  const penetrations = [];
  let count = 0;
  for (const kind of Object.keys(times)) {
    const model = createViewmodel(kind);
    for (const weapon of STYLE_IDS) for (const hand of STYLE_IDS) {
      model.setStyles({hand, weapon});
      const cell = model.rig.getObjectByName('Reload cell');
      const solids = solidMeshes(cell.parent).map(indexedSolid);
      const glove = solidMeshes(model.rig.getObjectByName('LeftHandMount'));
      for (const reload of steps) {
        model.update(1/120, {reload});
        const pose = model.artPose();
        const label = [kind, weapon, hand, reload].join(' ');
        assert.equal(pose.cellExtension, 0, label);
        if (reload >= released) assert.equal(pose.reloadGrip, 0, label);
        across.set(1, 0, 0).transformDirection(cell.matrixWorld);
        for (const {mesh, box, toLocal} of solids) {
          box.setFromObject(mesh);
          toLocal.copy(mesh.matrixWorld).invert();
        }
        let penetration;
        for (const part of glove) {
          bounds.setFromObject(part);
          const pos = part.geometry.attributes.position;
          for (const solid of solids) {
            const {mesh, box} = solid;
            if (!bounds.intersectsBox(box)) continue;
            for (let i = 0; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld);
              if (box.containsPoint(p) && hitsBeforeVertex(solid, 1) && hitsBeforeVertex(solid, -1)) {
                penetration ??= `${label} ${part.name || part.parent.name} vertex ${i} inside ${mesh.name || mesh.parent.name}`;
              }
            }
          }
        }
        if (penetration) penetrations.push(penetration);
        count++;
      }
    }
  }
  t.diagnostic(count + ' seated slap and return poses');
  assert.equal(penetrations.length, 0,
    `${penetrations.length} poses failed the two-sided probe:\n${penetrations.slice(0, 12).join('\n')}`);
});

test('inspection reveals the hand, survives immediate toggles and fades back to idle', () => {
  for (const kind of Object.keys(times)) for (const weaponStyle of STYLE_IDS) {
    const model = createViewmodel(kind, { weaponStyle });
    const sample = observe(model);
    const base = sample();
    model.inspect();
    for (let i = 0; i < 156; i++) model.update(1/120);
    const middle = sample();
    assert.ok(middle.points[0].distanceTo(base.points[0]) > .10);
    const center = new Raycaster();
    model.camera.updateMatrixWorld();
    center.setFromCamera({ x: 0, y: 0 }, model.camera);
    assert.ok(!center.intersectObject(model.rig).find(h => !h.object.material.transparent));
    model.cancelInspect();
    model.update(0);
    compare(middle, sample(), 'zero-time cancellation jumped');
    model.update(1/120);
    const reversing = sample();
    model.inspect();
    model.update(0);
    compare(reversing, sample(), 'restarting the inspection jumped');
    model.cancelInspect();
    for (let i = 0; i < 60; i++) model.update(1/120);
    const end = sample();
    end.points.forEach((p, i) => assert.ok(p.distanceTo(base.points[i]) < .005));
  }
});

test('landing compresses then rebounds, independently of simulation frequency', () => {
  const a = createArmSpring(), b = createArmSpring();
  let low = 0, high = 0;
  for (let i = 0; i < 90; i++) {
    const grounded = i >= 18;
    const x = a.update(1/60, grounded);
    b.update(1/120, grounded);
    const y = b.update(1/120, grounded);
    assert.ok(Math.abs(x - y) < epsilon);
    assert.equal(a.update(0, !grounded), x);
    low = Math.min(low, x);
    high = Math.max(high, x);
  }
  assert.ok(low < -.05 && high > .5 && high < 1.1);
  assert.equal(a.update(0, true), 0);
  b.update(.1, false);
  b.reset();
  assert.equal(b.update(1/60, true), 0);
});
