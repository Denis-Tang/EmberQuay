import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createArticulatedHand, HAND_POSES } from '../src/viewmodel-hands.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const SIDES = ['right', 'left'];
const MAX_TRIS_PER_HAND = 25_000;

// Frozen canonical bone pivot positions in hand-local space (left hand mirror=+1; right mirrors X).
const GOLDEN_LOCAL_PIVOTS = Object.freeze({
  Wrist:       [ 0.000, -0.056,  0.000],
  PalmDorsal:  [ 0.000,  0.004,  0.025],
  PalmVolar:   [ 0.000,  0.004, -0.025],
  IndexMCP:    [ 0.030,  0.050,  0.002],
  MiddleMCP:   [ 0.009,  0.054,  0.004],
  RingMCP:     [-0.013,  0.050,  0.002],
  PinkyMCP:    [-0.032,  0.042, -0.001],
  ThumbRadial: [ 0.036, -0.032, -0.015],
});

const GOLDEN_PHALANX_LEN = Object.freeze({
  Index:  [0.037, 0.025],
  Middle: [0.042, 0.028],
  Ring:   [0.038, 0.025],
  Pinky:  [0.030, 0.020],
  Thumb:  [0.044, 0.030],
});

function worldPos(node) {
  return node.getWorldPosition(new THREE.Vector3());
}

function surfaceDistance(mesh, point) {
  const tri = new THREE.Triangle();
  const closest = new THREE.Vector3();
  let minSq = Infinity;
  const { index, attributes: { position } } = mesh.geometry;
  const count = index ? index.count : position.count;
  for (let i = 0; i < count; i += 3) {
    tri.a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    tri.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
    tri.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
    tri.closestPointToPoint(point, closest);
    minSq = Math.min(minSq, closest.distanceToSquared(point));
  }
  return Math.sqrt(minSq);
}

test('hand skeleton pivots, phalanx lengths, and chirality remain locked across all 3 styles and both sides', () => {
  for (const style of STYLE_IDS) {
    for (const side of SIDES) {
      const mirror = side === 'right' ? -1 : 1;
      const label = side === 'right' ? 'Right' : 'Left';
      const rig = new THREE.Group();
      const hand = createArticulatedHand({ side, style, sleeveParent: rig });
      rig.add(hand.root);
      hand.setPose(HAND_POSES.relaxed);
      rig.updateMatrixWorld(true);

      for (const [key, [gx, gy, gz]] of Object.entries(GOLDEN_LOCAL_PIVOTS)) {
        const node = hand.root.getObjectByName(`${label}${key}`);
        assert.ok(node, `${style}/${side}: missing node ${label}${key}`);
        const expected = new THREE.Vector3(gx * mirror, gy, gz);
        const drift = node.position.distanceTo(expected);
        assert.ok(drift < 1e-6, `${style}/${side} ${key} pivot drifted by ${drift}m`);
      }

      for (const f of FINGERS) {
        const [l0, l1] = GOLDEN_PHALANX_LEN[f];
        const pip = hand.root.getObjectByName(`${label}${f}PIP`);
        const dip = hand.root.getObjectByName(`${label}${f}DIP`);
        assert.ok(Math.abs(pip.position.y - l0) < 1e-6, `${style}/${side} ${f} PIP length drift`);
        assert.ok(Math.abs(dip.position.y - l1) < 1e-6, `${style}/${side} ${f} DIP length drift`);
      }
      assert.ok(Math.abs(hand.thumb.mcp.position.y - GOLDEN_PHALANX_LEN.Thumb[0]) < 1e-6);
      assert.ok(Math.abs(hand.thumb.ip.position.y - GOLDEN_PHALANX_LEN.Thumb[1]) < 1e-6);

      // LeftPalmContact volar surface contract (< 2mm)
      if (side === 'left') {
        const palm = hand.root.getObjectByName('LeftPalm');
        const gapMm = surfaceDistance(palm, new THREE.Vector3(0.007, 0.006, -0.0205)) * 1000;
        assert.ok(gapMm < 2.0, `${style} LeftPalmContact surface gap ${gapMm.toFixed(3)}mm >= 2mm`);
      }
    }
  }
});

test('hand craft gate: zero raw BoxGeometry primitives, outward-facing fingernails, valid normals, and triangle budget', () => {
  for (const style of STYLE_IDS) {
    for (const side of SIDES) {
      const label = side === 'right' ? 'Right' : 'Left';
      const rig = new THREE.Group();
      const hand = createArticulatedHand({ side, style, sleeveParent: rig });
      rig.add(hand.root);
      rig.updateMatrixWorld(true);

      let tris = 0;
      let boxCount = 0;
      let nailCount = 0;

      rig.traverse((obj) => {
        if (!obj.isMesh) return;
        const geo = obj.geometry;
        if (geo.type === 'BoxGeometry') boxCount++;
        const pos = geo.getAttribute('position');
        const nrm = geo.getAttribute('normal');
        assert.ok(pos && pos.count > 0, `${style}/${side}: empty geometry on ${obj.name}`);
        assert.ok(nrm && nrm.count === pos.count, `${style}/${side}: missing normals on ${obj.name}`);

        for (let i = 0; i < pos.array.length; i++) {
          assert.ok(Number.isFinite(pos.array[i]), `${style}/${side}: non-finite vertex on ${obj.name}`);
        }
        for (let i = 0; i < nrm.count; i++) {
          const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
          assert.ok(Number.isFinite(len) && len > 0.01, `${style}/${side}: degenerate normal on ${obj.name}`);
        }

        const idx = geo.getIndex();
        tris += idx ? idx.count / 3 : pos.count / 3;

        // Fingernail front-face outward normal gate (+Z in local DIP/ThumbIP space).
        if (obj.name.endsWith('Nail')) {
          nailCount++;
          let avgNz = 0;
          for (let i = 0; i < nrm.count; i++) avgNz += nrm.getZ(i);
          avgNz /= nrm.count;
          assert.ok(avgNz > 0.65, `${style}/${side} ${obj.name} normals point inward/inverted (avgNz=${avgNz.toFixed(3)})`);
        }
      });

      assert.equal(boxCount, 0, `${style}/${side}: found ${boxCount} raw BoxGeometry primitives on upgraded hand`);
      assert.ok(tris <= MAX_TRIS_PER_HAND, `${style}/${side}: triangle count ${tris} exceeds budget ${MAX_TRIS_PER_HAND}`);
      if (style === 'shadow') {
        assert.equal(nailCount, 5, `${style}/${side}: expected 5 outward-facing fingernails, found ${nailCount}`);
      }
    }
  }
});

function countOpenBoundaryEdges(mesh) {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const count = idx ? idx.count : pos.count;
  const edges = new Map();
  const keyOf = (vi) => `${Math.round(pos.getX(vi) * 1e5)},${Math.round(pos.getY(vi) * 1e5)},${Math.round(pos.getZ(vi) * 1e5)}`;
  for (let i = 0; i < count; i += 3) {
    const tri = [idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2];
    for (let e = 0; e < 3; e++) {
      const ka = keyOf(tri[e]);
      const kb = keyOf(tri[(e + 1) % 3]);
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let open = 0;
  for (const c of edges.values()) {
    if (c === 1) open += 1;
  }
  return open;
}

test('wrist watertightness gate: palm-heel collar, wrist bridge, and opaque sleeve meshes have zero open boundary edges', () => {
  for (const style of STYLE_IDS) {
    for (const side of SIDES) {
      for (const extendForearm of [false, true]) {
        const label = side === 'right' ? 'Right' : 'Left';
        const rig = new THREE.Group();
        const hand = createArticulatedHand({ side, style, sleeveParent: rig, extendForearm });
        rig.add(hand.root);
        rig.updateMatrixWorld(true);

        const heelCollar = hand.root.getObjectByName('PalmHeelCollar');
        assert.ok(heelCollar, `${style}/${side}: missing PalmHeelCollar`);
        assert.equal(countOpenBoundaryEdges(heelCollar), 0, `${style}/${side}: PalmHeelCollar has open boundary edges`);

        const heelTrim = hand.root.getObjectByName('PalmHeelTrim');
        if (heelTrim) {
          assert.equal(countOpenBoundaryEdges(heelTrim), 0, `${style}/${side}: PalmHeelTrim has open boundary edges`);
        }

        const bridge = hand.sleeve.getObjectByName('WristBridge');
        assert.ok(bridge, `${style}/${side}: missing WristBridge`);
        assert.equal(countOpenBoundaryEdges(bridge), 0, `${style}/${side}: WristBridge has open boundary edges`);

        const forearm = hand.sleeve.getObjectByName(`${label}ForearmSleeve`);
        assert.ok(forearm, `${style}/${side}: missing ${label}ForearmSleeve`);
        assert.equal(countOpenBoundaryEdges(forearm), 0, `${style}/${side}: ${label}ForearmSleeve has open boundary edges`);

        hand.sleeve.traverse((obj) => {
          if (!obj.isMesh || obj.material?.transparent) return;
          if (obj.geometry.type === 'PlaneGeometry') return;
          const open = countOpenBoundaryEdges(obj);
          assert.equal(
            open,
            0,
            `${style}/${side} (extend=${extendForearm}): opaque sleeve mesh "${obj.name || obj.geometry.type}" has ${open} open edges`,
          );
        });
      }
    }
  }
});
