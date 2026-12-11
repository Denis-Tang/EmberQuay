import * as THREE from 'three';
import {createBotGeometry,LEATHER,RUBBER,WEBBING,METAL,POLYMER} from './bot-geometry.js';
import {cutUniform,headBase,point,pivot} from './characters/tailoring.js';
import {bootsAndPockets,collar,fieldLoadout,headwear,sleevePocket,BOOT_SOLE_Y,BOOT_SOLE_CENTER,BOOT_SOLE_HALF_LENGTH} from './characters/field-kit.js';
import {createFootwork} from './characters/footwork.js';

// Night watch, pilot service, railyard, towpath, customs and shore survey.
// Identification comes from tailoring, headwear and value grouping, not lamps.
const UNIFORMS=[
  [0x647570,0x525b57,0x887b60,0x515954,0xab805c,0xc48b67],
  [0x9c9d77,0x636858,0x697765,0x4d4f3e,0xc4af75,0xa77554],
  [0x99867b,0x585a59,0x7c8176,0x725d4c,0xc69668,0x9d674a],
  [0x818f82,0x555e64,0x848576,0x667165,0xbea267,0xce9a79],
  [0x92979b,0x515758,0x797462,0x4b4843,0xb58c71,0x815c47],
  [0xa49883,0x59615f,0x7b827a,0x817f69,0xc59863,0xa8765d],
].map(([shirt,trouser,canvas,hat,mark,skin])=>({shirt,trouser,canvas,hat,mark,skin}));
const DOWN=new THREE.Vector3(0,-1,0),RX=new THREE.Vector3(1,0,0),clamp=THREE.MathUtils.clamp;
const rest=(key,s)=>{const [x,y,z]=pivot[key];return point(s*x,y,z);};
const between=(a,b)=>new THREE.Quaternion().setFromUnitVectors(DOWN,new THREE.Vector3().subVectors(b,a).normalize());
const anchor=.94;
const soleOffset=new THREE.Vector3(0,BOOT_SOLE_Y,BOOT_SOLE_CENTER);
const worldArray=g=>g.getWorldPosition(new THREE.Vector3()).toArray();
function node(parent,name,bone=false){const g=bone?new THREE.Bone():new THREE.Group();g.name=name;parent.add(g);return g;}
function carbine(builder,chest,pal){
  const b=builder(chest,'Original field carbine and articulated grip contacts'),q=b.part;
  const dark=0x323634,body=0x50544d,metal=0x565852;
  q('pad',dark,0,0,.028,.067,.088,.302,0,0,0,POLYMER);q('pad',metal,0,.03,.032,.071,.036,.305,0,0,0,METAL);
  q('pad',body,0,.012,.232,.071,.073,.19,0,0,0,POLYMER);q('box',dark,0,.039,.212,.063,.013,.20);
  q('round',dark,0,.026,.386,.029,.166,.029,Math.PI/2,0,0,METAL);q('round',0x555955,0,.026,.468,.040,.07,.04,Math.PI/2,0,0,METAL);
  q('round',dark,0,.026,.504,.029,.005,.029,Math.PI/2);q('box',body,0,-.024,-.178,.056,.064,.170,-.15);q('pad',dark,0,-.03,-.262,.066,.098,.037,-.18,0,0,RUBBER);
  q('pad',body,0,-.106,.086,.051,.142,.078,-.21,0,0,POLYMER);q('box',dark,0,-.166,.099,.053,.013,.067,-.20);
  q('pad',dark,0,-.077,-.05,.038,.103,.052,.26);q('pad',dark,0,.061,-.034,.043,.038,.077,0,0,0,METAL);
  q('pad',0x768281,0,.063,-.073,.028,.018,.004,0,0,0,METAL);q('pad',dark,0,.052,.299,.036,.032,.029);
  for(let k=0;k<5;k++)q('box',body,0,.045,.152+k*.033,.072,.013,.009,0,0,0,METAL);
  const glove=0x544c40,seam=0x706758;
  // Palms meet the cuff at distinct wrists. Fingers taper and curl around the
  // prop; the thumb saddle is continuous with the back of each leather glove.
  q('soft',glove,-.032,-.073,-.068,.062,.093,.074,.33,0,-.14,LEATHER);
  q('soft',glove,.037,-.045,.212,.061,.078,.103,-.50,0,.13,LEATHER);
  for(let k=0;k<4;k++){
    const y=-.051-k*.015,z=.18+k*.019;
    b.piping(glove,[[-.043,y,-.074],[-.039,y+.001,-.041],[-.01,y,-.025],[.012,y,-.033]],.0091-k*.0004,LEATHER);
    b.piping(glove,[[.047,-.061,z],[.018,-.067,z+.006],[-.019,-.054,z+.008],[-.032,-.029,z+.003]],.0098-k*.00045,LEATHER);
  }
  b.piping(seam,[[-.043,-.052,-.091],[-.034,-.031,-.069],[-.008,-.035,-.046],[.009,-.040,-.063]],.011,LEATHER);
  b.piping(glove,[[.045,-.045,.184],[.045,-.021,.183],[.034,-.009,.205],[.029,-.009,.225]],.011,LEATHER);
  return b.finish();
}
export function createBotModelKit(){
  const {builder,material,dispose:disposeParts}=createBotGeometry();const suits=[];
  const flashGeo=new THREE.OctahedronGeometry(.5),amber=new THREE.MeshBasicMaterial({color:0xffbf70,toneMapped:false}),white=new THREE.MeshBasicMaterial({color:0xfff1ce,toneMapped:false});
  function create(index,{remote=false}={}){
    const i=index%UNIFORMS.length,pal=UNIFORMS[i],tall=1+(((index*7)%5)-2)*.011,frame=.975+(index%3)*.029;
    const root=new THREE.Group(),fall=node(root,'fall'),body=node(fall,'stature');fall.position.y=.9;body.position.y=-.9;
    root.name=`Rival ${index+1} · uniform ${i+1}`;
    const waist=node(body,'pelvis',true),chest=node(body,'rib cage',true);waist.position.y=chest.position.y=anchor;
    const head=node(chest,'head');head.position.copy(headBase).y-=anchor;headwear(builder,head,pal,i);
    fieldLoadout(builder,chest,waist,pal,i);collar(builder,chest,pal,i);
    const gun=carbine(builder,chest,pal),flashSocket=node(gun,'visual muzzle');flashSocket.position.set(0,.026,.505);
    let knife=null;
    if(remote){
      const b=builder(chest,'Remote field knife and grip'),q=b.part;
      q('pad',0x302c28,-.045,-.085,-.082,.046,.049,.13,0,0,0,POLYMER);
      q('pad',0xbbbcb0,-.045,-.085,.082,.012,.045,.21,0,0,0,METAL);
      q('soft',0x544c40,-.038,-.082,-.091,.062,.077,.075,.18,0,-.14,LEATHER);
      knife=b.finish();knife.visible=false;
    }
    // Keep the original traces stable when the visible upper body leans or
    // shifts its weight. These two non-rendered anchors still serve gameplay.
    const traceChest=node(body,'legacy trace chest'),traceHead=node(traceChest,'legacy trace head'),traceGun=node(traceChest,'legacy trace prop');
    const skull=node(traceHead,'skull hit anchor'),muzzle=node(traceGun,'muzzle trace anchor');
    skull.position.set(0,.152,.035);muzzle.position.copy(flashSocket.position);
    const flash=new THREE.Mesh(flashGeo,amber),core=new THREE.Mesh(flashGeo,white);flash.position.z=.10;flash.scale.set(.15,.13,.36);core.position.z=.06;core.scale.set(.104,.093,.24);flashSocket.add(flash,core);
    const limbs=[],bones=[waist,chest];
    for(const s of [-1,1]){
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
      bootsAndPockets(builder,thigh,foot,s,pal,i);if(s===(i%2?-1:1))sleevePocket(builder,upper,s,pal,i);
      // Woven ribbed wristband narrows into the glove, not a floating wrist ring.
      const cuff=builder(lower,'Cuff turnback'),l2=elbow.distanceTo(wrist);
      cuff.form(pal.shirt,[[-l2-.004,.038,.037],[-l2+.003,.043,.042],[-l2+.028,.047,.049],[-l2+.043,.048,.05]],{sides:18,sculpt:(x,y,z,a,f)=>[x,y+.003*Math.sin(a),z,1+.07*f]},WEBBING);cuff.finish();
      limbs.push({s,upper,lower,thigh,shin,foot,elbowFlex,kneeFlex,sole,heel,toe,ankle:new THREE.Vector3(),
        ul:elbow.distanceTo(shoulder),ll:l2,tl:hip.distanceTo(knee),sl:knee.distanceTo(ankle)});
    }
    // Inverse bind matrices are captured on the neutral human fitting block,
    // not on a posed dummy. Scale the complete rig after binding.
    root.updateMatrixWorld(true);const suit=cutUniform(material,bones,pal,i);body.add(suit);suits.push(suit);body.scale.set(frame,tall,frame);
    const hand=new THREE.Vector3(),axis=new THREE.Vector3(),bend=new THREE.Vector3(),dir=new THREE.Vector3();
    const anklePos=new THREE.Vector3(),kneePos=new THREE.Vector3(),offset=new THREE.Vector3(),hipPos=new THREE.Vector3();
    const origin=new THREE.Vector3(),heading=new THREE.Vector3(),load=new THREE.Vector3(),pelvisOffset=new THREE.Vector3();
    const inverseBody=new THREE.Matrix4(),inverseWaist=new THREE.Quaternion(),bodyRotation=new THREE.Quaternion();
    const footwork=createFootwork(frame);let movingPose=false;
    function pose({stride=0,gait=0,legYaw=0,aim=0,pitch=0,recoil=0,flashTime=0,idle=0,motion=false,dt=0,weapon='rifle',slash=0}={}){
      const blade=knife&&weapon==='knife';
      const g=clamp(gait,0,1),sway=Math.sin(stride),wave=Math.cos(stride);
      const drop=.027+aim*.025+g*(.014+.020*Math.abs(sway));
      waist.position.set(g*.013*wave,anchor-drop,0);waist.rotation.y=legYaw+g*.085*sway;
      traceChest.position.set(-g*.009*wave,anchor-drop+.004*Math.sin(idle)*(1-g),g*.018);
      traceChest.rotation.set(.037+.105*g-.021*aim, -.076+g*.08*sway,.014*g*wave-.017*aim);
      traceHead.position.set(-.014*aim,headBase.y-anchor-.011*aim,headBase.z+.008*aim);
      traceHead.rotation.set(.098*aim-traceChest.rotation.x*.81-pitch*.32,-traceChest.rotation.y+(1-aim)*Math.sin(idle*.71)*.11,.155*aim-traceChest.rotation.z*.68);
      traceGun.position.set(-.126+.012*aim,.392+.151*aim+.006*g*wave,.159+.041*aim-recoil*.023);
      traceGun.rotation.set(.50*(1-aim)-pitch-traceChest.rotation.x-recoil*.065,.13*(1-aim)+.063,-.10*(1-aim));
      chest.position.copy(traceChest.position);chest.rotation.copy(traceChest.rotation);
      head.position.copy(traceHead.position);head.rotation.copy(traceHead.rotation);
      gun.position.copy(traceGun.position);gun.rotation.copy(traceGun.rotation);
      movingPose=motion;
      if(motion){
        body.updateWorldMatrix(true,false);
        origin.setFromMatrixPosition(body.matrixWorld);body.getWorldQuaternion(bodyRotation);
        heading.set(0,0,1).applyQuaternion(bodyRotation);
        const worldYaw=Math.atan2(heading.x,heading.z);
        footwork.advance(dt,origin,worldYaw);
        inverseBody.copy(body.matrixWorld).invert();
        load.copy(footwork.centerOfLoad()).applyMatrix4(inverseBody);
        const cos=Math.cos(worldYaw),sin=Math.sin(worldYaw),v=footwork.velocity,a=footwork.accel;
        waist.rotation.y=Math.atan2(Math.sin(footwork.gaitYaw-worldYaw),Math.cos(footwork.gaitYaw-worldYaw));
        waist.position.x=clamp(load.x*.39,-.11,.11);waist.position.z=clamp(load.z*.14,-.07,.07);
        waist.position.y=anchor-.038-aim*.022-THREE.MathUtils.smoothstep(footwork.speed,.1,3.8)*.043;
        for(let i=0;i<limbs.length;i++){
          const limb=limbs[i],contact=footwork.feet[i],foot=limb.foot;
          foot.rotation.set(contact.roll,contact.yaw-worldYaw,0,'YXZ');
          limb.ankle.copy(contact.sole).applyMatrix4(inverseBody).sub(offset.copy(soleOffset).applyQuaternion(foot.quaternion));
        }
        // Keep the loaded hip over the support leg on a hard brake/turn. Bend
        // both knees as reach is used up instead of pulling the boot off its spot.
        load.set(0,0,0);
        for(const limb of limbs){
          hipPos.copy(limb.thigh.position).applyQuaternion(waist.quaternion).add(waist.position);
          offset.subVectors(limb.ankle,hipPos).y=0;
          const span=offset.length(),shift=clamp((span-.285-Math.max(0,limb.ankle.y-.076)*1.05)*.68,0,.22);
          load.addScaledVector(offset,shift/Math.max(span,.001));
        }
        waist.position.add(load.clampLength(0,.21));
        // Damp the visual center of mass in world axes; a change in facing
        // alone must not rotate a previously accumulated lateral offset.
        offset.set(waist.position.x,0,waist.position.z).applyQuaternion(bodyRotation);
        pelvisOffset.lerp(offset,1-Math.exp(-dt*16));
        offset.copy(pelvisOffset).applyQuaternion(bodyRotation.invert());
        waist.position.x=offset.x;waist.position.z=offset.z;
        const lowest=anchor-.174;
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
        chest.position.set(waist.position.x*.85,waist.position.y+.006*Math.sin(idle)*(1-g),waist.position.z*.82);
        const fore=clamp((v.x*sin+v.z*cos)*.029+(a.x*sin+a.z*cos)*.005,-.14,.16);
        const lateral=clamp((v.x*cos-v.z*sin)*.027+(a.x*cos-a.z*sin)*.0035,-.115,.115);
        chest.rotation.set(.037-.021*aim+fore,-.076+waist.rotation.y*.19,-lateral-.017*aim-(chest.position.x-waist.position.x)*.18);
        head.rotation.x-=.78*(chest.rotation.x-traceChest.rotation.x);
        head.rotation.y-=chest.rotation.y-traceChest.rotation.y;
        head.rotation.z-=.78*(chest.rotation.z-traceChest.rotation.z);
        gun.rotation.x-=chest.rotation.x-traceChest.rotation.x;
      }else{footwork.clear();pelvisOffset.set(0,0,0);}
      if(knife){
        gun.visible=!blade;knife.visible=blade;
        if(blade){
          gun.position.set(-.12,.30+slash*.10,.25+slash*.16);
          gun.rotation.set(.12-pitch+slash*.16,.36-slash*1.04,-.12-slash*.30);
          knife.position.copy(gun.position);knife.rotation.copy(gun.rotation);
        }
      }
      inverseWaist.copy(waist.quaternion).invert();gun.updateMatrix();
      for(const {s,upper,lower,thigh,shin,foot,elbowFlex,kneeFlex,ankle,ul,ll,tl,sl} of limbs){
        // Heel strike, weight-bearing roll, then toe clearance in swing. Both
        // ankles have a target on the same floor; no high-knee parade step.
        const t=stride+(s<0?Math.PI:0),cycle=Math.sin(t),step=Math.cos(t),swing=Math.max(0,cycle);
        const lift=g*.151*swing**1.45,roll=g*(.28*swing+.19*Math.min(0,step)*Math.min(1,-cycle*2));
        if(motion)anklePos.copy(ankle).sub(waist.position).applyQuaternion(inverseWaist);
        else anklePos.set(s*(.14+.043*(1-g)+.023*aim)-waist.position.x,.076+lift-waist.position.y,g*.279*step+s*(.112+.031*aim)*(1-g)-.018);
        axis.subVectors(anklePos,thigh.position);const distance=clamp(axis.length(),Math.abs(tl-sl)+.001,tl+sl-.0002);axis.normalize();
        anklePos.copy(thigh.position).addScaledVector(axis,distance);
        bend.set(s*.115,0,1).addScaledVector(axis,-bend.dot(axis)).normalize();
        const along=(tl*tl-sl*sl+distance*distance)/(2*distance);kneePos.copy(thigh.position).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,tl*tl-along*along)));
        shin.position.copy(kneePos);thigh.quaternion.setFromUnitVectors(DOWN,dir.subVectors(kneePos,thigh.position).normalize());shin.quaternion.setFromUnitVectors(DOWN,dir.subVectors(anklePos,kneePos).normalize());
        kneeFlex.position.copy(shin.position);kneeFlex.quaternion.slerpQuaternions(thigh.quaternion,shin.quaternion,.5);
        const fold=s<0?0:2;suit.morphTargetInfluences[fold+1]=THREE.MathUtils.smoothstep(1-dir.dot(axis.copy(kneePos).sub(thigh.position).normalize()),.04,.56);
        foot.position.copy(anklePos).applyQuaternion(waist.quaternion).add(waist.position);
        if(!motion){foot.rotation.set(roll,s*(.12-.064*g),0,'XYZ');foot.quaternion.premultiply(waist.quaternion);}
        if(blade&&s>0)hand.set(.25,-.16,.11);
        else hand.set(s<0?-.045:.051,s<0?-.085:-.062,s<0?-.089:.195).applyMatrix4(gun.matrix);
        axis.subVectors(hand,upper.position);const reach=clamp(axis.length(),Math.abs(ul-ll)+.001,ul+ll-.0002);axis.normalize();
        bend.set(s*(s<0?.72:.54),-1,s<0?-.38:.18).addScaledVector(axis,-bend.dot(axis)).normalize();
        const proj=(ul*ul-ll*ll+reach*reach)/(2*reach);lower.position.copy(upper.position).addScaledVector(axis,proj).addScaledVector(bend,Math.sqrt(Math.max(0,ul*ul-proj*proj)));
        upper.quaternion.setFromUnitVectors(DOWN,dir.subVectors(lower.position,upper.position).normalize());lower.quaternion.setFromUnitVectors(DOWN,dir.subVectors(hand,lower.position).normalize());
        elbowFlex.position.copy(lower.position);elbowFlex.quaternion.slerpQuaternions(upper.quaternion,lower.quaternion,.5);
        // Shooting elbow stays deeply flexed, support elbow nearly extended;
        // their different sleeve cuts accumulate creases over different ranges.
        suit.morphTargetInfluences[fold]=THREE.MathUtils.smoothstep(1-dir.dot(axis.copy(lower.position).sub(upper.position).normalize()),s<0?.98:.025,s<0?1.97:.55);
      }
      flash.visible=core.visible=flashTime>0;flash.rotation.z=idle*35;core.rotation.z=-idle*25;
    }
    function collapse(direction,amount,sink=0){fall.quaternion.setFromAxisAngle(direction??RX,amount);fall.position.y=.9-.727*(1-Math.cos(amount))-sink;}
    // Snapshot current render transforms, not IK destinations. Coordinates are
    // fresh world-space [x,y,z] arrays; only live poses declare load contacts.
    function artPose(){
      const limb=(l,i)=>({support:movingPose ? footwork.feet[i].support:null,
        sole:worldArray(l.sole),heel:worldArray(l.heel),toe:worldArray(l.toe),ankle:worldArray(l.foot),knee:worldArray(l.shin),elbow:worldArray(l.lower)});
      return {mode:movingPose?'locomotion':'staged',root:worldArray(root),facing:root.getWorldDirection(new THREE.Vector3()).toArray(),
        pelvis:worldArray(waist),left:limb(limbs[0],0),right:limb(limbs[1],1)};
    }
    pose();return {root,muzzle,skull,pose,collapse,artPose,tall,frame};
  }
  function dispose(){for(const suit of suits){suit.geometry.dispose();suit.skeleton.dispose();}disposeParts();flashGeo.dispose();amber.dispose();white.dispose();}
  return {create,dispose};
}
