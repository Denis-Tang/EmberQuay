import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Box3, Raycaster, Vector3} from 'three';
import {createBotModelKit} from '../src/bot-model.js';
import {LENS, POLYMER} from '../src/bot-geometry.js';

test('six uniforms keep visible lenses, a continuous bridge and the reduced mesh budget',t=>{
  const kit=createBotModelKit();
  t.after(()=>kit.dispose());
  const counts=[];
  for(let i=0;i<6;i++){
    const {root}=kit.create(i);
    root.updateMatrixWorld(true);
    let meshes=0,triangles=0;
    root.traverseVisible(part=>{
      if(!part.isMesh)return;
      meshes++;
      triangles+=part.geometry.index.count/3;
    });
    counts.push(triangles);
    assert.ok(meshes<=15&&triangles<=32000,`uniform ${i}: ${meshes} meshes, ${triangles} triangles`);

    // Intersect the actual merged geometry. An eye or cheek poking through
    // a lens must fail even if the visor vertices are present behind it.
    const head=root.getObjectByName('head');
    function surface(x,y,expected){
      const origin=head.localToWorld(new Vector3(x,y,.25));
      const direction=head.localToWorld(new Vector3(x,y,0)).sub(origin).normalize();
      const [hit]=new Raycaster(origin,direction).intersectObject(head);
      assert.ok(hit,`missing surface at (${x}, ${y})`);
      const attrs=hit.object.geometry.attributes.botFinish;
      const finish=Array.from(attrs.array.slice(hit.face.a*4,hit.face.a*4+4));
      assert.deepEqual(finish,expected.map(Math.fround),`uniform ${i}, local sample (${x}, ${y})`);
    }
    for(const x of [-.052,-.038,-.023,.023,.038,.052]){
      for(const y of [.122,.130,.140])surface(x,y,LENS);
    }
    surface(0,.140,POLYMER);
  }
  t.diagnostic(`visible triangles per standing actor: ${Math.min(...counts)}–${Math.max(...counts)}`);
});

test('remote free glove overlaps the cuff during movement and hides on swap back',t=>{
  const kit=createBotModelKit();
  t.after(()=>kit.dispose());
  const model=kit.create(0,{remote:true});
  const glove=model.root.getObjectByName('Relaxed free glove');
  const lower=model.root.getObjectByName('right elbow');
  const cuff=lower.getObjectByName('Cuff turnback');
  assert.equal(glove.visible,false);
  const inForearm=part=>{
    const mesh=part.children[0];
    const local=lower.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    return new Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(local);
  };
  for(let i=0;i<60;i++){
    model.root.position.z+=.04;
    model.pose({weapon:'knife',motion:true,dt:1/60,gait:1,stride:i*Math.PI/30,crouch:i/60});
    model.root.updateMatrixWorld(true);
    assert.equal(glove.visible,true);
    const sleeve=inForearm(cuff),hand=inForearm(glove);
    assert.ok(hand.intersectsBox(sleeve),'wrist connects to the visible cuff');
    assert.ok(sleeve.min.y-hand.min.y>.09,'fingers extend beyond the sleeve');
  }
  model.pose({weapon:'rifle'});
  assert.equal(glove.visible,false);
});
