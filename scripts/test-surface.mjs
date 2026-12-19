import test from 'node:test';
import assert from 'node:assert/strict';
import {aligned,surfaceRuns,surfaceFailures} from './sample-surface.mjs';
import {GATE_MAPS} from './gate-maps.mjs';
import {checkPlume} from './muzzle-projection.mjs';

test('muzzle gate rejects transverse, detached, white-only and missing flames in both projections', () => {
  const w = 64, off = new Uint8Array(w*w*4);
  for (const rear of [false, true]) {
    function plume({sideways=false, start=0, white=false} = {}) {
      const frame = off.slice();
      for (let d=start; d<26; d++) for (let r=-2; r<2; r++) {
        const [x,y] = rear !== sideways ? [r,d] : [d,r];
        frame.set(white || r === 0 ? [250,235,200] : [240,105,20], 4*((32+y)*w+32+x));
      }
      checkPlume(frame,off,w,w,rear);
    }
    plume();
    assert.throws(() => plume({sideways:true}), /Off-axis/);
    assert.throws(() => plume({start:8}), /detached/);
    assert.throws(() => plume({white:true}), /Flat flame/);
    assert.throws(() => checkPlume(off,off,w,w,rear), /Missing/);
  }
});

const run = {map:'example',quality:'high',views:['wall']};
const good = {map:'example',quality:'high',view:'wall',peak:2,area:.001,detail:10,back:0,frames:7};

test('fixed rays follow a textured plane in either direction and reject shifted pigmentation', () => {
  const w = 960, h = 540, fov = 65, focal = h/(2*Math.tan(fov*Math.PI/360));
  function plane(angle, offset) {
    const pixels = new Uint8Array(w*h*4), c = Math.cos(angle), s = Math.sin(angle);
    for (let x=0;x<w;x++) {
      const ray = (x+.5-w/2)/focal, depth = c+s*ray;
      for (let y=0;y<h;y++) {
        const u = (ray*c-s)/depth, v = (y+.5-h/2)/(depth*focal);
        const l = 70+10*Math.cos(84*u+offset)+8*Math.sin(75*v);
        pixels.fill(l,4*(y*w+x),4*(y*w+x)+3);
      }
    }
    return aligned(pixels,w,h,fov,angle);
  }
  const base = plane(0,0);
  for (const angle of [-.05,.05]) for (const offset of [0,Math.PI]) {
    const diff = plane(angle,offset).map((v,i)=>Math.abs(v-base[i])).sort();
    const peak = diff[Math.floor(.95*diff.length)];
    assert.equal(surfaceFailures([{...good,peak}],run).length, offset ? 1 : 0);
  }
});

test('missing, repeated, blank, unstable and incomplete passes fail closed', () => {
  assert.deepEqual(surfaceFailures([good],run),[]);
  for (const rows of [[],[good,good], ...[{area:.13},{back:3},{frames:6},{detail:0},{peak:NaN},
    {quality:'fast'},{map:'other'}].map(change=>[{...good,...change}])])
    assert.ok(surfaceFailures(rows,run).length);
});

test('all maps and both industrial maps on every auto preset are required', () => {
  const runs = surfaceRuns(GATE_MAPS);
  assert.deepEqual(runs.filter(r=>r.quality==='high').map(r=>r.map),GATE_MAPS);
  for (const map of ['arcade','cyber'])
    assert.deepEqual(runs.filter(r=>r.map===map).map(r=>r.quality),['high','balanced','fast']);
});

test('first-person gate preserves interpolated detail and rejects isolated or clustered glints', async () => {
  const { measure, unstable } = await import('./sample-viewmodels.mjs');
  const a = new Uint8Array(384*216), b = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) a[i] = i % 2 ? 190 : 10;
  b.fill(100);
  const swatch = () => measure(a,b,0,0,40,40,true);
  const pose = () => measure(a,b,0,0,384,216,false);
  assert.equal(unstable(swatch()), false);
  b[5*384+5] = 255;
  assert.equal(unstable(swatch()), true);
  assert.equal(unstable(pose()), false);
  for (let y=4; y<9; y++) b.fill(255, y*384+4, y*384+9);
  assert.equal(unstable(pose()), true);
  a.fill(0); b.fill(0);
  assert.equal(unstable(pose()), true);
});
