import * as THREE from 'three';
import {createBotGeometry} from './bot-geometry.js';
import {ANCHOR,cutUniform,headBase,point,pivot} from './characters/tailoring.js';
import {bootsAndPockets,fieldLoadout,headwear,kneePad,sleevePocket,BOOT_SOLE_Y,BOOT_SOLE_CENTER,BOOT_SOLE_HALF_LENGTH} from './characters/field-kit.js';
import {UNIFORMS,carbine,remoteKnife,wristCuff} from './characters/carbine-kit.js';
import {createFootwork} from './characters/footwork.js';

const DOWN=new THREE.Vector3(0,-1,0),RX=new THREE.Vector3(1,0,0),clamp=THREE.MathUtils.clamp;
const _legY=new THREE.Vector3(),_legZ=new THREE.Vector3(),_legX=new THREE.Vector3(),_legBasis=new THREE.Matrix4();
const rest=(key,s)=>{const [x,y,z]=pivot[key];return point(s*x,y,z);};
const between=(a,b)=>new THREE.Quaternion().setFromUnitVectors(DOWN,new THREE.Vector3().subVectors(b,a).normalize());
const anchor=ANCHOR;
const soleOffset=new THREE.Vector3(0,BOOT_SOLE_Y,BOOT_SOLE_CENTER);
const worldArray=g=>g.getWorldPosition(new THREE.Vector3()).toArray();
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Orient a leg bone (-Y along boneDir) so its +Z front stays strictly coplanar with the knee bend pole.
function orientLegBone(outQuat,boneDir,forwardHint){
  _legY.copy(boneDir).negate();
  _legZ.copy(forwardHint).addScaledVector(_legY,-forwardHint.dot(_legY));
  if(_legZ.lengthSq()<1e-8) return outQuat.setFromUnitVectors(DOWN,boneDir);
  _legZ.normalize();
  _legX.crossVectors(_legY,_legZ).normalize();
  _legBasis.makeBasis(_legX,_legY,_legZ);
  return outQuat.setFromRotationMatrix(_legBasis);
}

function node(parent,name,bone=false){const g=bone?new THREE.Bone():new THREE.Group();g.name=name;parent.add(g);return g;}

export function createBotModelKit(){
  const {builder,material,dispose:disposeParts}=createBotGeometry();const suits=[];
  const flashGeo=new THREE.OctahedronGeometry(.5),amber=new THREE.MeshBasicMaterial({color:0xffbf70,toneMapped:false}),white=new THREE.MeshBasicMaterial({color:0xfff1ce,toneMapped:false});
  const flashMeshes=[new THREE.Mesh(flashGeo,amber),new THREE.Mesh(flashGeo,white)];

  function create(index,{remote=false}={}){
    const i=index%UNIFORMS.length,pal=UNIFORMS[i],tall=1+(((index*7)%5)-2)*.009,frame=.980+(index%3)*.022;
    const root=new THREE.Group(),fall=node(root,'fall'),body=node(fall,'stature');fall.position.y=.9;body.position.y=-.9;
    root.name=`Rival ${index+1} · uniform ${i+1}`;
    const waist=node(body,'pelvis',true),chest=node(body,'rib cage',true);waist.position.y=chest.position.y=anchor;
    const head=node(chest,'head');head.position.copy(headBase).y-=anchor;headwear(builder,head,pal,i);
    fieldLoadout(builder,chest,waist,pal,i);
    const gun=carbine(builder,chest),flashSocket=node(gun,'visual muzzle');flashSocket.position.set(0,.021,.498);
    let knife=null,offhand=null;
    if(remote) knife=remoteKnife(builder,chest);
    // Non-rendered gameplay hit/muzzle trace anchors aligned tightly with visual eyes/skull & muzzle.
    const traceChest=node(body,'legacy trace chest'),traceHead=node(traceChest,'legacy trace head'),traceGun=node(traceChest,'legacy trace prop');
    const skull=node(traceHead,'skull hit anchor'),muzzle=node(traceGun,'muzzle trace anchor');
    skull.position.set(0,.128,.028);muzzle.position.copy(flashSocket.position);
    const [flash,core]=flashMeshes.map(mesh=>mesh.clone());flash.position.z=.10;flash.scale.set(.15,.13,.36);core.position.z=.06;core.scale.set(.104,.093,.24);flashSocket.add(flash,core);

    const limbs=[],bones=[waist,chest];
    for(const s of [-1,1]){
      // Keep exact bone/node naming contract ('left' for s<0, 'right' for s>0) required by art tests.
      const side=s<0?'left':'right';
      const shoulder=rest('shoulder',s),elbow=rest('elbow',s),wrist=rest('wrist',s),hip=rest('hip',s),knee=rest('knee',s),ankle=rest('ankle',s);
      const upper=node(chest,`${side} upper arm`,true),lower=node(chest,`${side} elbow`,true);
      const thigh=node(waist,`${side} femur`,true),shin=node(waist,`${side} knee`,true),foot=node(body,`${side} boot`);
      const elbowFlex=node(chest,`${side} elbow sleeve bend`,true),kneeFlex=node(waist,`${side} knee trouser bend`,true);
      bones.push(upper,lower,thigh,shin,elbowFlex,kneeFlex);
      for(const [part,position] of [[upper,shoulder],[lower,elbow],[thigh,hip],[shin,knee],[elbowFlex,elbow],[kneeFlex,knee]]){part.position.copy(position).y-=anchor;}
      foot.position.copy(ankle);
      upper.quaternion.copy(between(shoulder,elbow));lower.quaternion.copy(between(elbow,wrist));thigh.quaternion.copy(between(hip,knee));shin.quaternion.copy(between(knee,ankle));
      elbowFlex.quaternion.slerpQuaternions(upper.quaternion,lower.quaternion,.5);kneeFlex.quaternion.slerpQuaternions(thigh.quaternion,shin.quaternion,.5);
      const sole=node(foot,`${side} sole center`),heel=node(foot,`${side} heel contact`),toe=node(foot,`${side} toe contact`);
      sole.position.copy(soleOffset);heel.position.copy(soleOffset).z-=BOOT_SOLE_HALF_LENGTH;toe.position.copy(soleOffset).z+=BOOT_SOLE_HALF_LENGTH;
      bootsAndPockets(builder,thigh,foot,s,pal,i);
      kneePad(builder,kneeFlex,s,pal,i);
      sleevePocket(builder,upper,s,pal,i);
      const l2=elbow.distanceTo(wrist);
      const maybeOffhand=wristCuff(builder,lower,s,l2,pal,{remote});
      if(maybeOffhand) offhand=maybeOffhand;
      limbs.push({s,upper,lower,thigh,shin,foot,elbowFlex,kneeFlex,sole,heel,toe,ankle:new THREE.Vector3(),
        ul:elbow.distanceTo(shoulder),ll:l2,tl:hip.distanceTo(knee),sl:knee.distanceTo(ankle)});
    }
    // Bind continuous SkinnedMesh in neutral rest pose, then apply slight squad height/frame variation.
    root.updateMatrixWorld(true);const suit=cutUniform(material,bones,pal,i);body.add(suit);suits.push(suit);body.scale.set(frame,tall,frame);

    const hand=new THREE.Vector3(),axis=new THREE.Vector3(),bend=new THREE.Vector3(),dir=new THREE.Vector3();
    const anklePos=new THREE.Vector3(),kneePos=new THREE.Vector3(),offset=new THREE.Vector3(),hipPos=new THREE.Vector3();
    const origin=new THREE.Vector3(),heading=new THREE.Vector3(),load=new THREE.Vector3(),pelvisOffset=new THREE.Vector3();
    const inverseBody=new THREE.Matrix4(),inverseWaist=new THREE.Quaternion(),bodyRotation=new THREE.Quaternion();
    const footwork=createFootwork(frame);let movingPose=false;

    function pose({stride=0,gait=0,legYaw=0,aim=0,pitch=0,recoil=0,flashTime=0,idle=0,motion=false,dt=0,weapon='rifle',slash=0,crouch=0}={}){
      const blade=knife&&weapon==='knife';
      const g=clamp(gait,0,1),c=clamp(crouch,0,1),sway=Math.sin(stride),wave=Math.cos(stride);
      const bounce=Math.abs(sway);

      // Unified straight pelvis + chest spine lean (zero arched back / protruding buttocks).
      const drop=.018+aim*.018+g*(.032+.024*(1-bounce))+c*.505;
      const waistRX=.024+.145*g+.010*aim+.230*c;
      const waistYaw=legYaw+.12*(1-g)+.08*aim+.20*c+g*.11*sway;
      const waistZ=.095*g-.055*c;

      waist.position.set(g*.018*wave+.012*c,anchor-drop,waistZ);
      waist.rotation.set(waistRX,waistYaw,0,'YXZ');

      const chestRX=waistRX+.024+.042*g+.145*c;
      const chestRY=-.23-.05*aim-.04*c+g*.082*sway;
      const chestRZ=-.018*aim+.018*g*wave;
      traceChest.position.set(waist.position.x*.88,waist.position.y+.004*Math.sin(idle)*(1-g),waist.position.z);
      traceChest.rotation.set(chestRX,chestRY,chestRZ,'YXZ');

      traceHead.position.set(-.014*aim,headBase.y-anchor-.010*aim-.026*c,headBase.z+.010*aim+.016*c);
      traceHead.rotation.set(.045*aim-chestRX*.88-pitch*.32,-chestRY+(1-aim)*(1-g)*Math.sin(idle*.71)*.08,.11*aim-chestRZ*.68);

      // Shoulder-pocket carbine placement: buttpad seats firmly inside right shoulder pocket (-X)
      // while mid-handguard grip keeps left support elbow naturally flexed (~66°-70°).
      const readyPitch=.24*(1-aim)*(1-c*.58)+.07*g;
      traceGun.position.set(-.106-.004*aim+.006*g*wave,.412+.056*aim-.012*c+.004*Math.sin(idle)*(1-g)-.010*g*bounce,.226+.006*aim-.016*c-recoil*.020);
      traceGun.rotation.set(readyPitch-pitch-chestRX*.88-recoil*.060,-chestRY*.92+.11*(1-aim)*(1-c*.55)+.11*g,-.04*(1-aim)-.02*aim-.03*g);

      chest.position.copy(traceChest.position);chest.rotation.copy(traceChest.rotation);
      head.position.copy(traceHead.position);head.rotation.copy(traceHead.rotation);
      gun.position.copy(traceGun.position);gun.rotation.copy(traceGun.rotation);
      movingPose=motion;

      if(motion){
        body.updateWorldMatrix(true,false);
        origin.setFromMatrixPosition(body.matrixWorld);body.getWorldQuaternion(bodyRotation);
        heading.set(0,0,1).applyQuaternion(bodyRotation);
        const worldYaw=Math.atan2(heading.x,heading.z);
        footwork.advance(dt,origin,worldYaw,c);
        inverseBody.copy(body.matrixWorld).invert();
        load.copy(footwork.centerOfLoad()).applyMatrix4(inverseBody);
        const cos=Math.cos(worldYaw),sin=Math.sin(worldYaw),v=footwork.velocity,a=footwork.accel;
        const smoothSpeed=Math.hypot(v.x,v.z);
        const runT=THREE.MathUtils.smoothstep(smoothSpeed,.22,4.2);
        const strafeT=footwork.strafeWeight;
        const vLocalFwd=v.x*sin+v.z*cos,vLocalLat=v.x*cos-v.z*sin;
        const fwdRunT=THREE.MathUtils.smoothstep(vLocalFwd,.25,4.2);
        const liveWaistYaw=wrapAngle(footwork.gaitYaw-worldYaw);
        const liveWaistRX=.022+(.125*fwdRunT+.058*strafeT*runT)*(1-c)+.225*c;
        waist.rotation.set(liveWaistRX,liveWaistYaw,0,'YXZ');
        waist.position.x=clamp(load.x*.39,-.11,.11);
        waist.position.z=clamp(load.z*.14+(.042*fwdRunT-.014*strafeT*runT)*(1-c)-.048*c,-.10,.10);
        // Grounded CS2 athletic combat stance: ~0.058-0.070m pelvis drop keeps both knees visibly flexed (>=18°).
        waist.position.y=anchor-.034-aim*.020-(runT*.046+strafeT*runT*.034)*(1-c)-c*.470;
        for(let k=0;k<limbs.length;k++){
          const limb=limbs[k],contact=footwork.feet[k],foot=limb.foot;
          foot.rotation.set(contact.roll,contact.yaw-worldYaw,contact.bank||0,'YXZ');
          limb.ankle.copy(contact.sole).applyMatrix4(inverseBody).sub(offset.copy(soleOffset).applyQuaternion(foot.quaternion));
        }
        load.set(0,0,0);
        for(const limb of limbs){
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          offset.subVectors(limb.ankle,hipPos).y=0;
          const span=offset.length(),shift=clamp((span-.285-Math.max(0,limb.ankle.y-.076)*1.05)*.68,0,.22);
          load.addScaledVector(offset,shift/Math.max(span,.001));
        }
        waist.position.add(load.clampLength(0,.21));
        offset.set(waist.position.x,0,waist.position.z).applyQuaternion(bodyRotation);
        pelvisOffset.lerp(offset,1-Math.exp(-dt*16));
        offset.copy(pelvisOffset).applyQuaternion(bodyRotation.invert());
        waist.position.x=offset.x;waist.position.z=offset.z;
        const lowest=anchor-.185-c*.44;
        for(const limb of limbs){
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          const dy=lowest+limb.thigh.position.y-limb.ankle.y,reach=limb.tl+limb.sl-.007;
          const radius=Math.sqrt(Math.max(0,reach*reach-dy*dy));
          offset.subVectors(limb.ankle,hipPos).y=0;
          const span=offset.length();
          if(span>radius)waist.position.addScaledVector(offset,Math.min(.145,span-radius)/span);
        }
        for(const limb of limbs){
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          const reach=limb.tl+limb.sl-.007,dx=limb.ankle.x-hipPos.x,dz=limb.ankle.z-hipPos.z;
          const limit=limb.ankle.y-limb.thigh.position.y+Math.sqrt(Math.max(0,reach*reach-dx*dx-dz*dz));
          waist.position.y=Math.min(waist.position.y,Math.max(lowest,limit));
        }
        // Keep chest smoothly aligned over pelvis with crisp CS2 athletic counter-lean and rock-steady aim.
        chest.position.set(waist.position.x*.86,waist.position.y+.005*Math.sin(idle)*(1-runT),waist.position.z*.88);
        const fore=clamp(vLocalFwd*.022+(a.x*sin+a.z*cos)*.004,-.09,.11);
        const latAccel=a.x*cos-a.z*sin;
        const lateral=clamp(vLocalLat*.014+latAccel*.0035,-.070,.070);
        const liveChestRX=liveWaistRX+.022+.035*runT+.145*c+fore*.45;
        const liveChestRY=-.20-.035*aim+liveWaistYaw*.32;
        const liveChestRZ=-lateral-.018*aim-(chest.position.x-waist.position.x)*.16;
        chest.rotation.set(liveChestRX,liveChestRY,liveChestRZ,'YXZ');
        head.rotation.x-=.85*(chest.rotation.x-traceChest.rotation.x);
        head.rotation.y-=chest.rotation.y-traceChest.rotation.y;
        head.rotation.z-=.82*(chest.rotation.z-traceChest.rotation.z);
        gun.rotation.x-=.92*(chest.rotation.x-traceChest.rotation.x);
        gun.rotation.y-=.96*(chest.rotation.y-traceChest.rotation.y);
        gun.rotation.z-=.65*(chest.rotation.z-traceChest.rotation.z);
        // Keep traceChest aligned in height/crouch so skull hit anchor tracks crouched heads accurately.
        traceChest.position.y=chest.position.y;
      }else{footwork.clear();pelvisOffset.set(0,0,0);}

      if(knife){
        gun.visible=!blade;knife.visible=offhand.visible=blade;
        if(blade){
          gun.position.set(-.11,.29+slash*.10,.24+slash*.16);
          gun.rotation.set(.12-pitch+slash*.16,.36-slash*1.04,-.12-slash*.30);
          knife.position.copy(gun.position);knife.rotation.copy(gun.rotation);
        }
      }

      inverseWaist.copy(waist.quaternion).invert();gun.updateMatrix();
      for(const {s,upper,lower,thigh,shin,foot,elbowFlex,kneeFlex,ankle,ul,ll,tl,sl} of limbs){
        const t=stride+(s<0?Math.PI:0),cycle=Math.sin(t),step=Math.cos(t),swing=Math.max(0,cycle);
        const lift=g*.165*Math.pow(swing,1.35),roll=g*(.35*swing+.22*Math.min(0,step)*Math.min(1,-cycle*2));
        if(motion){
          anklePos.copy(ankle).sub(waist.position).applyQuaternion(inverseWaist);
        }else{
          const standX=s*(.128+.016*aim), standZ=s*(.082+.024*aim)-.010, standY=.076;
          const runX=s*.116, runZ=.350*step+.040, runY=.076+lift+Math.max(0,-roll)*.085;
          const crouchX=s>0?.162:-.178, crouchZ=s>0?.245:-.235, crouchY=s>0?.076:.154;
          const wx=THREE.MathUtils.lerp(THREE.MathUtils.lerp(standX,runX,g),crouchX,c);
          const wy=THREE.MathUtils.lerp(THREE.MathUtils.lerp(standY,runY,g),crouchY,c);
          const wz=THREE.MathUtils.lerp(THREE.MathUtils.lerp(standZ,runZ,g),crouchZ,c);
          anklePos.set(wx,wy,wz).sub(waist.position).applyQuaternion(inverseWaist);
        }
        axis.subVectors(anklePos,thigh.position);const distance=clamp(axis.length(),Math.abs(tl-sl)+.001,tl+sl-.0002);axis.normalize();
        anklePos.copy(thigh.position).addScaledVector(axis,distance);
        // Compute azimuth-preserving knee bend pole from foot yaw blended with pelvis yaw so thigh, knee-pad, shin & boot stay coplanar even in deep crouch.
        if(motion){
          const footYaw=wrapAngle(foot.rotation.y);
          const waistShare=THREE.MathUtils.lerp(.30,.08,c);
          const kneeYaw=footYaw+wrapAngle(waist.rotation.y-footYaw)*waistShare;
          const poleYaw=kneeYaw+s*(.025+.02*c);
          const px=Math.sin(poleYaw),pz=Math.cos(poleYaw);
          offset.copy(axis).applyQuaternion(waist.quaternion);
          const py=offset.y<-.20 ? clamp(-(px*offset.x+pz*offset.z)/offset.y,-.65,.65) : .16*c;
          bend.set(px,py,pz).applyQuaternion(inverseWaist);
        }else{
          bend.set(s*(.13+.58*c),.20*c,1).applyQuaternion(inverseWaist);
        }
        bend.addScaledVector(axis,-bend.dot(axis)).normalize();
        const along=(tl*tl-sl*sl+distance*distance)/(2*distance);
        kneePos.copy(thigh.position).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,tl*tl-along*along)));
        shin.position.copy(kneePos);
        dir.subVectors(kneePos,thigh.position).normalize();
        orientLegBone(thigh.quaternion,dir,bend);
        dir.subVectors(anklePos,kneePos).normalize();
        orientLegBone(shin.quaternion,dir,bend);
        kneeFlex.position.copy(shin.position);kneeFlex.quaternion.slerpQuaternions(thigh.quaternion,shin.quaternion,.5);
        const fold=s<0?0:2;
        suit.morphTargetInfluences[fold+1]=THREE.MathUtils.smoothstep(1-dir.dot(axis.copy(kneePos).sub(thigh.position).normalize()),.04,.56);
        foot.position.copy(anklePos).applyQuaternion(waist.quaternion).add(waist.position);
        if(!motion){
          const fRoll=THREE.MathUtils.lerp(roll,s>0?0:.60,c);
          const fYaw=THREE.MathUtils.lerp(s*(.12-.06*g)+waist.rotation.y*.42,s>0?.20:-.24,c);
          foot.rotation.set(fRoll,fYaw,0,'YXZ');
        }

        // Natural CS2 third-person arm IK:
        // Right firing arm (-X): elbow hangs naturally ~40° downward-outward;
        // Left support arm (+X): mid-handguard grip keeps left elbow naturally bent (~66°-70°).
        if(blade&&s>0)hand.set(.254,.124+.046*c+.035*g,.238+.082*g*wave);
        else hand.set(s<0?-.031:.029,s<0?-.071:-.042,s<0?-.081:.100).applyMatrix4(gun.matrix);
        axis.subVectors(hand,upper.position);const reach=clamp(axis.length(),Math.abs(ul-ll)+.001,ul+ll-.0002);axis.normalize();
        bend.set(s<0?-.52:.24,s<0?-.82:-.94,s<0?-.26:.14).addScaledVector(axis,-bend.dot(axis)).normalize();
        const proj=(ul*ul-ll*ll+reach*reach)/(2*reach);
        lower.position.copy(upper.position).addScaledVector(axis,proj).addScaledVector(bend,Math.sqrt(Math.max(0,ul*ul-proj*proj)));
        upper.quaternion.setFromUnitVectors(DOWN,dir.subVectors(lower.position,upper.position).normalize());
        lower.quaternion.setFromUnitVectors(DOWN,dir.subVectors(hand,lower.position).normalize());
        elbowFlex.position.copy(lower.position);elbowFlex.quaternion.slerpQuaternions(upper.quaternion,lower.quaternion,.5);
        suit.morphTargetInfluences[fold]=THREE.MathUtils.smoothstep(1-dir.dot(axis.copy(lower.position).sub(upper.position).normalize()),s<0?.85:.04,s<0?1.85:.58);
      }
      flash.visible=core.visible=flashTime>0;flash.rotation.z=idle*35;core.rotation.z=-idle*25;
    }

    function collapse(direction,amount,sink=0){fall.quaternion.setFromAxisAngle(direction??RX,amount);fall.position.y=.9-.727*(1-Math.cos(amount))-sink;}
    function artPose(){
      const limb=(l,k)=>({support:movingPose ? footwork.feet[k].support:null,
        sole:worldArray(l.sole),heel:worldArray(l.heel),toe:worldArray(l.toe),ankle:worldArray(l.foot),knee:worldArray(l.shin),elbow:worldArray(l.lower)});
      return {mode:movingPose?'locomotion':'staged',root:worldArray(root),facing:root.getWorldDirection(new THREE.Vector3()).toArray(),
        pelvis:worldArray(waist),left:limb(limbs[0],0),right:limb(limbs[1],1)};
    }
    pose();return {root,muzzle,skull,pose,collapse,artPose,tall,frame,visualMuzzle:flashSocket};
  }
  function dispose(){for(const suit of suits){suit.geometry.dispose();suit.skeleton.dispose();}disposeParts();flashGeo.dispose();amber.dispose();white.dispose();}
  return {create,dispose,flashMeshes};
}
