import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Matrix4,Quaternion,Scene,Vector3} from 'three';
import {createBots} from '../src/bots.js';
import {createBotModelKit} from '../src/bot-model.js';
import {collisionWorld} from '../src/world-kit.js';

const sides=['left','right'];
const plane=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));

function bootSamples(root,side){
  const boot=root.getObjectByName(`${side} boot`);
  const mesh=boot.getObjectByName('Leather field boot with stitched quarters and a lug sole').children[0];
  const p=mesh.geometry.attributes.position;
  let minY=Infinity,heel,toe;
  for(let i=0;i<p.count;i++) minY=Math.min(minY,p.getY(i));
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>minY+1e-6)continue;
    if(heel===undefined || p.getZ(i)<p.getZ(heel))heel=i;
    if(toe===undefined || p.getZ(i)>p.getZ(toe))toe=i;
  }
  const v=new Vector3();
  return ()=>[heel,toe].map(i=>mesh.localToWorld(mesh.getVertexPosition(i,v)).toArray());
}

for(const hz of [60,120]) test(`${hz} Hz AI gait: six uniforms plant the rendered sole through start, reverse, brake and corner`,t=>{
  // Use the actual AI mover. Script goals to isolate transitions without
  // bypassing velocity easing, actor separation, path following or collision.
  const map={bounds:{minX:-22,maxX:22,minZ:-13,maxZ:18},spawnPoints:[{x:0,z:0,yaw:Math.PI}],
    blocked:(x,z,r)=>Math.abs(x)+r>22||z-r< -13||z+r>18,raycast:(_p,_d,length)=>length};
  const bots=createBots({scene:new Scene(),map});t.after(()=>bots.dispose());
  const actors=bots.actors.map((a,i)=>{
    Object.assign(a,{x:(i-2.5)*5,z:0,yaw:0,think:Infinity,shotIn:Infinity});
    a.model.pose();
    return {a,feet:sides.map(side=>({vertices:bootSamples(a.model.root,side),plants:0,lifts:0})),move:0,minPelvis:Infinity,maxPelvis:-Infinity};
  });
  bots.update(1/hz);
  let worstSlide=0,worstHeight=0,worstPelvisStep=0,activePlantTravel=0;
  function run(time,goal){
    for(const {a} of actors) a.path=goal?[goal(a)]:[];
    for(let i=0;i<Math.round(time*hz);i++){
      bots.update(1/hz);
      for(const entry of actors){
        const {a,feet}=entry,pose=a.model.artPose(),root=[a.x,a.y,a.z];
        assert.equal(pose.mode,'locomotion');
        assert.ok(pose.left.support||pose.right.support,'at least one shoe must support every live tick');
        entry.move+=entry.prevRoot?plane(root,entry.prevRoot):0;entry.prevRoot=root;
        entry.minPelvis=Math.min(entry.minPelvis,pose.pelvis[1]);entry.maxPelvis=Math.max(entry.maxPelvis,pose.pelvis[1]);
        if(entry.prevPelvis) worstPelvisStep=Math.max(worstPelvisStep,distance(pose.pelvis,entry.prevPelvis));
        entry.prevPelvis=pose.pelvis;
        for(const [j,side] of sides.entries()){
          const f=feet[j],foot=pose[side],[heel,toe]=f.vertices();
          assert.ok(distance(heel,foot.heel)<1e-6&&distance(toe,foot.toe)<1e-6,'diagnostic markers follow the visible sole');
          assert.ok(Math.min(heel[1],toe[1])>-.001,'the boot does not tunnel below the floor');
          if(foot.support){
            if(!f.plant){f.plant={heel,toe,root};f.plants++;}
            activePlantTravel=Math.max(activePlantTravel,plane(root,f.plant.root)/distance(heel,toe));
            worstSlide=Math.max(worstSlide,plane(heel,f.plant.heel)/distance(heel,toe),plane(toe,f.plant.toe)/distance(heel,toe));
            worstHeight=Math.max(worstHeight,Math.abs(heel[1]),Math.abs(toe[1]));
          }else{
            if(f.plant)f.lifts++;
            f.plant=null;
          }
        }
      }
    }
  }
  run(2,a=>({x:a.x,z:a.z+6}));
  run(1.42,a=>({x:a.x+.5,z:a.z-4}));
  run(.83);
  run(1.17,a=>({x:a.x+4,z:a.z}));
  run(.83);
  for(const {a,feet,move,minPelvis,maxPelvis} of actors){
    assert.ok(move>11&&feet.every(f=>f.plants>=7&&f.lifts>=7),`${a.id}: meaningful live travel and both sets of contacts`);
    assert.ok(maxPelvis-minPelvis>.03,`${a.id}: visible pelvis lowers and settles`);
    const end=a.model.artPose();assert.ok(end.left.support&&end.right.support,`${a.id}: both feet settle after stopping`);
  }
  // Local regression tolerances (game world units / rendered boot lengths),
  // not Counter-Strike measurements or appearance scores.
  t.diagnostic(`max support slip ${(100*worstSlide).toFixed(2)}% of boot length; max ground gap ${worstHeight.toFixed(4)}; max planted root travel ${activePlantTravel.toFixed(2)} boot lengths; max pelvis delta ${worstPelvisStep.toFixed(4)}/tick`);
  assert.ok(activePlantTravel>1.5,'contact phase covers meaningful root displacement');
  assert.ok(worstSlide<.09&&worstHeight<.020,'world-locked support remains visually grounded');
  assert.ok(worstPelvisStep<8/hz,'pelvis does not snap during transfers');
});

test('60 Hz autonomous AI: do not overreach the trailing boot on a fast turn',t=>{
  // Repro from a freely simulated match: no target placement or path overrides.
  const bounds={minX:-15,maxX:15,minZ:-15,maxZ:15};
  const blocks=[[-1,1,-7,7],[-8,-4,6,9],[4,10,-9,-7]].map(([minX,maxX,minZ,maxZ])=>({minX,maxX,minZ,maxZ,bottom:0,top:2}));
  const spawnPoints=Array.from({length:12},(_,i)=>({x:12*Math.sin(i*.524),z:12*Math.cos(i*.524),yaw:i*.524}));
  const bots=createBots({scene:new Scene(),map:{bounds,blocks,spawnPoints,...collisionWorld(blocks,bounds)},seed:0x454d4245});
  t.after(()=>bots.dispose());
  const a=bots.actors[3],soleSamples=sides.map(side=>bootSamples(a.model.root,side));
  const plants=[null,null],window=[];let worstSlide=0,worstGap=0;
  for(let tick=0;tick<=1432;tick++){
    bots.update(1/60);
    if(tick<1380)continue;
    const p=a.model.artPose(),observed={tick,mode:p.mode,root:p.root,pelvis:p.pelvis};
    for(const [i,side] of sides.entries()){
      const [heel,toe]=soleSamples[i](),{support}=p[side];observed[side]={heel,toe,support};
      if(!support){plants[i]=null;continue;}
      const start=plants[i]??={heel,toe};
      worstSlide=Math.max(worstSlide,plane(start.heel,heel),plane(start.toe,toe));
      worstGap=Math.max(worstGap,Math.abs(heel[1]),Math.abs(toe[1]));
    }
    if(tick>=1420)window.push(observed);
  }
  t.diagnostic(`autonomous turning regression: max ${worstSlide.toFixed(6)} slide / ${worstGap.toFixed(6)} gap (world units)`);
  assert.ok(worstSlide<.020&&worstGap<.020,`bot-4 fails the planted-boot tolerance: ${JSON.stringify(window)}`);
});

test('staged stride retains real posed geometry and does not claim movement evidence',t=>{
  const kit=createBotModelKit();t.after(()=>kit.dispose());
  const model=kit.create(0);model.root.position.set(4,1,-3);model.root.rotation.y=.8;
  model.pose({aim:1,idle:0});const still=model.artPose();
  model.pose({aim:1,stride:Math.PI,gait:.8,idle:0});const posed=model.artPose();
  assert.equal(posed.mode,'staged');assert.equal(posed.left.support,null);assert.equal(posed.right.support,null);
  assert.ok(distance(still.right.toe,posed.right.toe)>.13,'same actor root, different rendered stride pose');
  const [heel,toe]=bootSamples(model.root,'right')();
  assert.ok(distance(heel,posed.right.heel)<1e-6&&distance(toe,posed.right.toe)<1e-6);
  model.pose({motion:true});const first=model.artPose();
  assert.ok(first.left.support&&first.right.support&&Math.abs(first.right.sole[1]-1)<1e-6,'staging discards world contact history');
});

test('elbow and knee inserts preserve skinned cloth cross sections in all six uniforms',t=>{
  const kit=createBotModelKit();t.after(()=>kit.dispose());
  const joints=[['elbow sleeve bend','upper arm','elbow'],['knee trouser bend','femur','knee']];
  const gain=[Infinity,Infinity];
  for(let i=0;i<6;i++){
    const model=kit.create(i),mesh=model.root.getObjectByName('One-piece fitted and articulated field uniform');
    const {bones,boneInverses}=mesh.skeleton,{skinIndex,skinWeight}=mesh.geometry.attributes;
    for(const [s,side] of sides.entries()){
      // The opposite staged strides bend each knee; aim/low ready bend the
      // sleeves differently. Sample evaluated skinned vertices, not weights.
      model.pose({aim:1-s,gait:.8,stride:s===0?-Math.PI/2:Math.PI/2});model.root.updateMatrixWorld(true);
      for(const [j,[name,upper,lower]] of joints.entries()){
        const index=name=>bones.findIndex(b=>b.name===`${side} ${name}`);
        const id=index(name),bridge=bones[id],original=bridge.matrixWorld.clone(),toJoint=original.clone().invert();
        const vertexIds=[];
        for(let k=0;k<skinIndex.count;k++){
          if(['X','Y','Z','W'].some(c=>skinIndex[`get${c}`](k)===id&&skinWeight[`get${c}`](k)>.47))vertexIds.push(k);
        }
        assert.ok(vertexIds.length>30,`uniform ${i+1}: ${side} ${name} has a continuous vertex sample`);
        function crossSection(){
          const vertices=vertexIds.map(k=>mesh.getVertexPosition(k,new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(toJoint));
          const mean=vertices.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(vertices.length);
          let xx=0,xz=0,zz=0;
          for(const v of vertices){const x=v.x-mean.x,z=v.z-mean.z;xx+=x*x;xz+=x*z;zz+=z*z;}
          // Determinant of the covariance in the joint's transverse plane:
          // stretching only one axis cannot hide collapse of the other.
          return Math.sqrt(xx*zz-xz*xz)/vertices.length;
        }
        const actual=crossSection();
        // Ablate the corrective transform only: replace it with the 50/50
        // linear skin transform of the neighboring bones in the same pose.
        const strip=new Matrix4(),skin=i=>bones[i].matrixWorld.clone().multiply(boneInverses[i]);
        const u=skin(index(upper)),l=skin(index(lower));
        for(let k=0;k<16;k++)strip.elements[k]=(u.elements[k]+l.elements[k])*.5;
        bridge.matrixWorld.copy(strip.multiply(boneInverses[id].clone().invert()));
        const ablated=crossSection();bridge.matrixWorld.copy(original);
        gain[j]=Math.min(gain[j],actual/ablated);
        assert.ok(actual>ablated*1.025,`uniform ${i+1}: ${side} ${name} loses volume without its bend transform`);
      }
    }
  }
  t.diagnostic(`minimum projected spread vs. linear-blend ablation: elbow ${gain[0].toFixed(3)}×, knee ${gain[1].toFixed(3)}×`);
});

test('120 Hz CS2 locomotion: lateral strafe, ADAD counter-strafe, backpedal and crouch strafe stay coplanar without crossing',t=>{
  const RAD2DEG=180/Math.PI;
  const angleDiff=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
  const kit=createBotModelKit();t.after(()=>kit.dispose());
  const hz=120,dt=1/hz;

  function measureScenario(name,seconds,drive){
    const model=kit.create(0);
    const pelvis=model.root.getObjectByName('pelvis');
    const chest=model.root.getObjectByName('rib cage');
    const legs=sides.map(side=>({
      side,
      thigh:model.root.getObjectByName(`${side} femur`),
      shin:model.root.getObjectByName(`${side} knee`),
      kneeFlex:model.root.getObjectByName(`${side} knee trouser bend`),
      foot:model.root.getObjectByName(`${side} boot`),
      vertices:bootSamples(model.root,side),
      plant:null,
    }));
    const q=new Quaternion(),fwd=new Vector3(),vHip=new Vector3(),vKnee=new Vector3(),vAnkle=new Vector3(),vAxis=new Vector3(),vBend=new Vector3(),vRootFwd=new Vector3(),uDir=new Vector3(),lDir=new Vector3();
    const {aim:initAim=1,crouch:initCrouch=0}=drive(0);
    model.root.position.set(0,0,0);model.root.rotation.set(0,0,0);
    model.pose({aim:initAim,crouch:initCrouch,motion:false,dt:0,idle:0});
    model.pose({aim:initAim,crouch:initCrouch,motion:true,dt:0,idle:0});

    let maxPelvisYawDeg=0,maxTorsoTwistDeg=0,maxKneeFootAngleDeg=0,maxKneePadFootAngleDeg=0;
    let minSignedLateralSep=Infinity,maxSignedLateralSep=-Infinity,minKneeBendDeg=Infinity,maxSlip=0,maxGap=0,minSoleY=Infinity;
    const ticks=Math.round(seconds*hz);
    let idle=0;
    for(let tick=1;tick<=ticks;tick++){
      idle+=dt;
      const {vx=0,vz=0,aim=1,crouch=0}=drive(tick*dt);
      model.root.position.x+=vx*dt;model.root.position.z+=vz*dt;
      model.pose({aim,crouch,motion:true,dt,idle});
      model.root.updateMatrixWorld(true);
      const ap=model.artPose();
      assert.ok(ap.left.support||ap.right.support,`${name}: at least one boot supports at tick ${tick}`);

      model.root.getWorldDirection(vRootFwd);
      const facingYaw=Math.atan2(vRootFwd.x,vRootFwd.z);
      pelvis.getWorldQuaternion(q);fwd.set(0,0,1).applyQuaternion(q);
      const pelvisYaw=Math.atan2(fwd.x,fwd.z);
      chest.getWorldQuaternion(q);fwd.set(0,0,1).applyQuaternion(q);
      const chestYaw=Math.atan2(fwd.x,fwd.z);
      maxPelvisYawDeg=Math.max(maxPelvisYawDeg,Math.abs(angleDiff(facingYaw,pelvisYaw)*RAD2DEG));
      maxTorsoTwistDeg=Math.max(maxTorsoTwistDeg,Math.abs(angleDiff(pelvisYaw,chestYaw)*RAD2DEG));

      const rightX=Math.cos(facingYaw),rightZ=-Math.sin(facingYaw);
      const signedSep=(ap.right.sole[0]-ap.left.sole[0])*rightX+(ap.right.sole[2]-ap.left.sole[2])*rightZ;
      minSignedLateralSep=Math.min(minSignedLateralSep,signedSep);
      maxSignedLateralSep=Math.max(maxSignedLateralSep,signedSep);

      for(const leg of legs){
        const f=ap[leg.side],[heel,toe]=leg.vertices();
        minSoleY=Math.min(minSoleY,heel[1],toe[1]);
        if(f.support){
          if(!leg.plant)leg.plant={heel,toe};
          maxSlip=Math.max(maxSlip,plane(heel,leg.plant.heel),plane(toe,leg.plant.toe));
          maxGap=Math.max(maxGap,Math.abs(heel[1]),Math.abs(toe[1]));
        }else leg.plant=null;

        const footYaw=Math.atan2(toe[0]-heel[0],toe[2]-heel[2]);
        leg.thigh.getWorldPosition(vHip);leg.shin.getWorldPosition(vKnee);leg.foot.getWorldPosition(vAnkle);
        uDir.subVectors(vKnee,vHip).normalize();lDir.subVectors(vAnkle,vKnee).normalize();
        const kneeBend=Math.acos(Math.max(-1,Math.min(1,uDir.dot(lDir))))*RAD2DEG;
        minKneeBendDeg=Math.min(minKneeBendDeg,kneeBend);
        vAxis.subVectors(vAnkle,vHip);
        const projT=vBend.subVectors(vKnee,vHip).dot(vAxis)/Math.max(1e-6,vAxis.lengthSq());
        vBend.subVectors(vKnee,vHip).addScaledVector(vAxis,-projT);
        const kneeYaw=Math.hypot(vBend.x,vBend.z)>1e-4 ? Math.atan2(vBend.x,vBend.z) : footYaw;
        maxKneeFootAngleDeg=Math.max(maxKneeFootAngleDeg,Math.abs(angleDiff(footYaw,kneeYaw)*RAD2DEG));

        leg.kneeFlex.getWorldQuaternion(q);fwd.set(0,0,1).applyQuaternion(q);
        const padYaw=Math.atan2(fwd.x,fwd.z);
        maxKneePadFootAngleDeg=Math.max(maxKneePadFootAngleDeg,Math.abs(angleDiff(footYaw,padYaw)*RAD2DEG));
      }
    }
    return {name,maxPelvisYawDeg,maxTorsoTwistDeg,maxKneeFootAngleDeg,maxKneePadFootAngleDeg,minSignedLateralSep,maxSignedLateralSep,minKneeBendDeg,maxSlip,maxGap,minSoleY};
  }

  const cases=[
    measureScenario('strafe-right',1.20,()=>({vx:3.35,aim:1})),
    measureScenario('strafe-adad',1.45,time=>({vx:time<=.55?3.35:(time<=1.10?-3.35:3.35),aim:1})),
    measureScenario('backpedal',1.00,()=>({vz:-3.0,aim:1})),
    measureScenario('crouch-strafe',1.00,()=>({vx:2.1,aim:1,crouch:1})),
  ];

  for(const r of cases){
    t.diagnostic(`${r.name}: pelvis ${r.maxPelvisYawDeg.toFixed(1)}°, twist ${r.maxTorsoTwistDeg.toFixed(1)}°, kneeFoot ${r.maxKneeFootAngleDeg.toFixed(1)}°, padFoot ${r.maxKneePadFootAngleDeg.toFixed(1)}°, sep [${r.minSignedLateralSep.toFixed(3)}, ${r.maxSignedLateralSep.toFixed(3)}]m, minKneeBend ${r.minKneeBendDeg.toFixed(1)}°, slip ${r.maxSlip.toFixed(4)}m, gap ${r.maxGap.toFixed(4)}m`);
    assert.ok(r.maxPelvisYawDeg<=28,`${r.name}: pelvis yaw ${r.maxPelvisYawDeg.toFixed(2)}° exceeds 28°`);
    assert.ok(r.maxTorsoTwistDeg<=36,`${r.name}: torso twist ${r.maxTorsoTwistDeg.toFixed(2)}° exceeds 36°`);
    assert.ok(r.maxKneeFootAngleDeg<=14,`${r.name}: knee-foot angle ${r.maxKneeFootAngleDeg.toFixed(2)}° exceeds 14°`);
    assert.ok(r.maxKneePadFootAngleDeg<=14,`${r.name}: knee-pad vs foot angle ${r.maxKneePadFootAngleDeg.toFixed(2)}° exceeds 14°`);
    assert.ok(r.minSignedLateralSep>.12,`${r.name}: insufficient lateral separation (${r.minSignedLateralSep.toFixed(4)}m)`);
    if(r.name.startsWith('strafe')){
      assert.ok(r.maxSignedLateralSep<=.54,`${r.name}: wide A-frame split (${r.maxSignedLateralSep.toFixed(3)}m > 0.54m)`);
      assert.ok(r.minKneeBendDeg>=18,`${r.name}: straight-leg lockout (minKneeBend=${r.minKneeBendDeg.toFixed(1)}° < 18°)`);
    }
    assert.ok(r.maxSlip<.05,`${r.name}: support foot slipped (${r.maxSlip.toFixed(4)}m)`);
    assert.ok(r.maxGap<.02,`${r.name}: support foot ground gap (${r.maxGap.toFixed(4)}m)`);
    assert.ok(r.minSoleY>-.001,`${r.name}: sole penetrated ground (${r.minSoleY.toFixed(4)}m)`);
  }
});
