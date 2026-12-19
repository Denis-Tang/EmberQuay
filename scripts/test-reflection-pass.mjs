import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { createStreetReflection } from '../src/cyber-reflections.js';

function fixture(aspect=16/9) {
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(90,aspect,.045,265);
  camera.position.y=2;
  const material=new T.MeshStandardMaterial();
  const wet=material.userData.streetMirror={
    texture:{value:null},matrix:{value:new T.Matrix4()},active:{value:0},time:{value:0},
  };
  const pavement=[], draws=[];
  let target=null;
  const renderer={
    domElement:{width:2560},xr:{enabled:false},shadowMap:{autoUpdate:true},autoClear:true,
    state:{buffers:{depth:{setMask(){}}}},
    getRenderTarget:()=>target,
    setRenderTarget:next=>{target=next;},
    render(renderedScene,reflectionCamera){
      assert.equal(renderedScene,scene);
      assert.notEqual(reflectionCamera,camera);
      assert.ok(target.isWebGLRenderTarget);
      assert.ok(pavement.every(mesh=>mesh.visible===false),'pavement must not read its own target');
      draws.push([target.width,target.height,target.samples]);
    },
  };
  function slab(x=0,parent=scene,mat=material) {
    const mesh=new T.Mesh(new T.BoxGeometry(2,.1,.25),mat);
    mesh.position.set(x,0,-8);
    parent.add(mesh);
    pavement.push(mesh);
    return mesh;
  }
  function start() {
    const pass=createStreetReflection(scene);
    return (time,quality='ultra',enabled=true,reference=false)=>pass.update(renderer,camera,quality,time,enabled,reference);
  }
  return {scene,camera,renderer,material,wet,draws,slab,start};
}

test('the raised lily pool mirrors the eye about the water, not the street',()=>{
  const {scene,camera,renderer,slab,draws}=fixture();
  const waterY=1.46;
  slab().position.y=waterY;
  const render=renderer.render;
  renderer.render=(world,eye)=>{
    assert.ok(Math.abs(eye.position.y-(2*waterY-camera.position.y))<1e-6);
    render(world,eye);
  };
  const pass=createStreetReflection(scene,waterY);
  try {
    pass.update(renderer,camera,'high',0);
    assert.equal(draws.length,1);
  } finally { pass.dispose(); }
});

test('an off-frustum slab skips the draw; reference mode still runs the old schedule',()=>{
  const {wet,draws,slab,start}=fixture();
  slab(40);
  const update=start();
  update(1);
  assert.equal(draws.length,0);
  assert.equal(wet.texture.value,null);
  assert.equal(wet.time.value,1);
  assert.equal(wet.active.value,1);
  update(2,'ultra',true,true);
  assert.deepEqual(draws,[[1920,1080,2]]);
  const texture=wet.texture.value, matrix=wet.matrix.value.clone();
  assert.ok(texture.isTexture);
  update(3);
  assert.equal(draws.length,1);
  assert.equal(wet.time.value,3);
  assert.equal(wet.texture.value,texture);
  assert.ok(wet.matrix.value.equals(matrix));
});

test('any visible sampler in world space requires a draw; hidden flags survive both paths',()=>{
  const {scene,draws,material,slab,start}=fixture();
  const translated=new T.Group(), hiddenParent=new T.Group();
  scene.add(translated,hiddenParent);
  translated.position.x=40;
  hiddenParent.visible=false;
  const offscreen=slab(0,translated), hiddenChild=slab(0,hiddenParent), hiddenMesh=slab();
  hiddenMesh.visible=false;
  const hiddenMaterial=material.clone();
  hiddenMaterial.visible=false;
  // An array slot may sample the same shared target even though this mesh does not draw it yet.
  hiddenMaterial.userData.streetMirror=material.userData.streetMirror;
  slab(0,scene,Array(6).fill(hiddenMaterial));
  const update=start();
  update(1);
  assert.equal(draws.length,0);
  translated.position.x=0;
  update(2);
  assert.equal(draws.length,1,'use current parent transform, not the prior frame world matrix');
  assert.equal(offscreen.visible,true);
  assert.equal(hiddenMesh.visible,false);
  assert.equal(hiddenChild.visible,true);
  assert.equal(hiddenParent.visible,false);
  translated.position.x=40;
  update(3);
  assert.equal(draws.length,1);
  hiddenParent.visible=true;
  update(4);
  assert.equal(draws.length,2);
  hiddenParent.visible=false;
  hiddenMaterial.visible=true;
  update(5);
  assert.equal(draws.length,3);
});

test('camera re-entry refreshes projection and texture in that update, without frame throttling',()=>{
  const {camera,wet,draws,slab,start}=fixture();
  const baseline=fixture();
  slab();baseline.slab();
  const update=start(), updateReference=baseline.start();
  update(1);
  const first=wet.matrix.value.clone();
  camera.rotation.y=Math.PI;
  update(2);
  assert.equal(draws.length,1);
  assert.equal(wet.time.value,2);
  assert.ok(wet.matrix.value.equals(first));
  camera.rotation.y=baseline.camera.rotation.y=.18;
  update(3);
  updateReference(3,'ultra',true,true);
  assert.equal(draws.length,2,'the very first returning update must draw');
  assert.ok(!wet.matrix.value.equals(first));
  assert.ok(wet.matrix.value.equals(baseline.wet.matrix.value));
  update(4);
  assert.equal(draws.length,3,'no alternating or stale visible frames');
});

test('partly clipped and grazing bounds still draw; only a separated world box skips',()=>{
  const {draws,slab,start}=fixture(1);
  const edge=slab(8.75); // Center is outside x=z at this depth; the box overlaps the view.
  const update=start();
  update(1);
  assert.equal(draws.length,1);
  edge.position.x=9.125; // min x and maximum depth both 8.125: tangent to the side plane.
  update(2);
  assert.equal(draws.length,2);
  edge.position.x=9.15; // Just outside in double precision, within the edge margin.
  update(3);
  assert.equal(draws.length,3);
  edge.position.x=9.5;
  update(4);
  assert.equal(draws.length,3);
  // The main camera's Float32 projection places the GPU far clip slightly beyond 265.
  edge.position.set(0,0,-265.15);
  update(5);
  assert.equal(draws.length,4);
  edge.position.z=-266;
  update(6);
  assert.equal(draws.length,4);
});

test('frustumCulled=false and unknown bounds fall back to rendering',()=>{
  const {draws,slab,start}=fixture();
  const mesh=slab(40);
  mesh.frustumCulled=false;
  const update=start();
  update(1);
  assert.equal(draws.length,1);
  mesh.frustumCulled=true;
  mesh.geometry.boundingBox=new T.Box3();
  update(2);
  assert.equal(draws.length,2,'empty bounds are not proof of exclusion');
  mesh.geometry=new T.BufferGeometry();
  update(3);
  assert.equal(draws.length,3,'missing positions are not proof of exclusion');
  mesh.visible=false;
  update(4);
  assert.equal(draws.length,3);
});

// 'ultra' keeps the original 2K mirror; 'high' (native resolution) uses the smaller preset budget.
test('scale, caps, MSAA and disabled/fast material time are unchanged',()=>{
  const {renderer,wet,draws,slab,start}=fixture();
  slab();
  const update=start();
  renderer.domElement.width=1600;
  update(1);
  renderer.domElement.width=3000;
  update(2);
  renderer.domElement.width=900;
  update(3,'balanced');
  renderer.domElement.width=1600;
  update(4,'balanced');
  const texture=wet.texture.value;
  update(5,'fast',true,true);
  assert.equal(wet.active.value,0);
  assert.equal(wet.time.value,5);
  update(6,'high',false,true);
  assert.equal(wet.active.value,0);
  assert.equal(wet.time.value,6);
  assert.equal(wet.texture.value,texture);
  assert.deepEqual(draws,[[1200,675,2],[1920,1080,2],[405,228,0],[480,270,0]]);
});

test('high mirror follows its preset budget at native resolution',()=>{
  const {renderer,draws,slab,start}=fixture();
  slab();
  const update=start();
  renderer.domElement.width=1920;
  update(1,'high');
  assert.deepEqual(draws,[[960,540,2]]);
});
