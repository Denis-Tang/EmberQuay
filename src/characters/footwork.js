import {MathUtils, Vector3} from 'three';

const {clamp, lerp, smoothstep} = MathUtils;
const angleTo = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const FOOT_WIDTH = .145;
const sides = [-1,1];

// Owns only visual contact state. The actor root has already been moved by AI
// and collision when we sample it; changing a contact never moves the actor.
export function createFootwork(frame){
  const feet=sides.map(s=>({s,sole:new Vector3(),yaw:0,roll:0,bank:0,support:true}));
  const previous=new Vector3(),velocity=new Vector3(),accel=new Vector3(),landing=new Vector3(),start=new Vector3(),neutral=new Vector3();
  const travel=new Vector3(),load=new Vector3();
  let active=false,swing=-1,last=-1,progress=0,duration=0,startYaw=0,landYaw=0,gaitYaw=0,speed=0,strafeWeight=0,latRatio=0,backRatio=0;
  const neutralAt=(out,root,yaw,s,fore=0)=>out.set(
    root.x+Math.cos(yaw)*s*FOOT_WIDTH*frame+Math.sin(yaw)*fore,root.y,
    root.z-Math.sin(yaw)*s*FOOT_WIDTH*frame+Math.cos(yaw)*fore);

  function reset(root,yaw,crouch=0){
    active=true;swing=last=-1;gaitYaw=yaw;speed=0;strafeWeight=0;latRatio=0;backRatio=0;
    previous.copy(root);velocity.set(0,0,0);accel.set(0,0,0);
    const toeOut=.09+.18*clamp(crouch,0,1);
    const widthScale=1+.18*clamp(crouch,0,1);
    for(const f of feet){
      neutralAt(f.sole,root,yaw,f.s*widthScale,f.s*(.072+.045*clamp(crouch,0,1)));
      f.yaw=yaw+f.s*toeOut;f.roll=0;f.bank=0;f.support=true;
    }
  }
  function advance(dt,root,yaw,crouch=0){
    const c=clamp(crouch,0,1);
    if(!active || previous.distanceToSquared(root)>.72**2){reset(root,yaw,c);return;}
    if(!dt)return;
    const vx=(root.x-previous.x)/dt,vz=(root.z-previous.z)/dt;
    previous.copy(root);speed=Math.hypot(vx,vz);
    const ease=1-Math.exp(-dt*19);
    const ax=clamp((vx-velocity.x)*19,-21,21),az=clamp((vz-velocity.z)*19,-21,21);
    accel.x=lerp(accel.x,ax,ease);accel.z=lerp(accel.z,az,ease);
    velocity.x=lerp(velocity.x,vx,ease);velocity.z=lerp(velocity.z,vz,ease);

    // Character-local velocity decomposition (+Z forward, +X local right / s=+1).
    const fwdX=Math.sin(yaw),fwdZ=Math.cos(yaw);
    const latX=Math.cos(yaw),latZ=-Math.sin(yaw);
    const vFwd=vx*fwdX+vz*fwdZ;
    const vLat=vx*latX+vz*latZ;
    const moveW=smoothstep(speed,.12,1.4);
    latRatio=speed>.05 ? Math.abs(vLat)/speed : 0;
    backRatio=speed>.05 ? clamp(-vFwd/speed,0,1) : 0;
    const rawStrafe=smoothstep(latRatio,.40,.80);
    strafeWeight=lerp(strafeWeight,rawStrafe*moveW,1-Math.exp(-dt*14));

    // Restrained CS2 pelvis yaw: smooth continuous angle across all 360° (no ±180° flip on backpedal).
    // Forward diagonal up to ±0.46 rad, pure lateral strafe capped at ±0.28 rad (~16°), backpedal ≤ ±0.24 rad.
    const steer=speed>.12 ? Math.atan2(vLat,Math.abs(vFwd)+.001) : 0;
    const hipCap=lerp(.46,.28,smoothstep(latRatio,.55,.95))*lerp(1,.55,backRatio);
    const hipYaw=yaw+clamp(steer*.52,-hipCap,hipCap)*moveW;
    const yawEase=1-Math.exp(-dt*13);
    gaitYaw+=angleTo(gaitYaw,hipYaw)*yawEase;

    const motionYaw=speed>.12 ? Math.atan2(vx,vz) : gaitYaw;
    travel.set(Math.sin(motionYaw),0,Math.cos(motionYaw));

    if(swing<0){
      if(speed>.19){
        const runDur=clamp(.76/Math.max(speed,2.85),.195,.267);
        // Crisp CS2 side-shuffle cadence keeps max lateral span compact (~0.48-0.52m) with zero drift or leg lockout.
        const shuffleDur=clamp(.18/Math.max(speed,1.55),.054,.125);
        duration=lerp(runDur,shuffleDur,rawStrafe);
        if(rawStrafe>.45){
          // Open-stance CS2 lateral shuffle: lead foot steps outward FIRST on start,
          // then alternate cleanly unless an instant reversal leaves `last` far behind an ahead opposite foot.
          const leadIdx=vLat>=0?1:0;
          if(last<0){
            swing=leadIdx;
          }else{
            const other=1-last;
            const otherBehind=(root.x-feet[other].sole.x)*travel.x+(root.z-feet[other].sole.z)*travel.z;
            const lastBehind=(root.x-feet[last].sole.x)*travel.x+(root.z-feet[last].sole.z)*travel.z;
            swing=(lastBehind>.20*frame && otherBehind<.05*frame) ? last : other;
          }
        }else{
          // Alternate in a steady fore/aft gait. A reversal can make the just-landed
          // shoe the trailing one again, so let it recover while the other holds.
          const separation=(feet[0].sole.x-feet[1].sole.x)*travel.x+(feet[0].sole.z-feet[1].sole.z)*travel.z;
          const trailing=separation<=0?0:1;
          const behind=(root.x-feet[trailing].sole.x)*travel.x+(root.z-feet[trailing].sole.z)*travel.z;
          swing=last<0||(Math.abs(separation)>.16&&behind>.27) ? trailing : 1-last;
          if(last<0)duration=Math.min(duration,.190);
        }
      }else{
        let worst=.23;
        for(let i=0;i<feet.length;i++){
          const f=feet[i];neutralAt(neutral,root,gaitYaw,f.s,f.s*.085);
          const displaced=f.sole.distanceTo(neutral);
          const error=Math.max(displaced,Math.abs(angleTo(f.yaw,gaitYaw+f.s*(.09+.18*c)))*.63);
          if(error>worst){worst=error;swing=i;}
        }
        if(swing<0){last=-1;return;}
        duration=.205;
      }
      const f=feet[swing];progress=0;start.copy(f.sole);landing.copy(start);startYaw=landYaw=f.yaw;f.support=false;
    }

    const f=feet[swing],opposite=feet[1-swing],u=progress;
    // Follow changes in observed movement early in swing. Shorten the remaining
    // projection continuously as the new contact approaches (including braking).
    const running=speed>.19;
    const leadRun=clamp(speed*.105,0,.39)*lerp(1,.76,backRatio);
    // Distance can finish a swing sooner on a fast restart; a short time
    // floor still completes it when braking or turning on the spot.
    const dx=root.x-opposite.sole.x,dz=root.z-opposite.sole.z,plantedSpan=Math.hypot(dx,dz);
    const strideSpan=lerp(.68,.178,rawStrafe)*frame;
    const phaseRateBase=Math.max(1/duration,speed/strideSpan);
    // Anticipate a trailing leg reaching its extension limit on a corner.
    // Waiting for the current span alone can run out of reach one tick before
    // the other shoe lands. Ignore approach speed while moving toward the plant.
    const outward=Math.max(0,(dx*vx+dz*vz)/Math.max(plantedSpan,.001));
    const projectedSpan=(plantedSpan+outward*Math.min(.065,(1-u)/phaseRateBase))/frame;
    const phaseRate=phaseRateBase*(1+.95*smoothstep(projectedSpan,.56,.90));
    const remaining=(1-u)/phaseRate;
    const px=root.x+vx*remaining,pz=root.z+vz*remaining;

    // 1. Fore/aft stride target
    const foreBias=running ? (backRatio>.5 ? f.s*.045 : 0) : f.s*.085;
    neutralAt(neutral,root,gaitYaw,f.s,foreBias);
    neutral.addScaledVector(travel,speed*remaining+(running?leadRun:0));

    // 2. Compact open-stance CS2 lateral shuffle target (max lateral span ~0.48-0.52m, zero A-frame split)
    if(rawStrafe>0&&running){
      const isLead=f.s*vLat>=0;
      const latOff=isLead
        ? f.s*(FOOT_WIDTH+clamp(Math.abs(vLat)*.022,.026,.074)+.018*c)*frame
        : f.s*(FOOT_WIDTH*(.74+.12*c))*frame;
      const stagger=f.s*(.055+.050*c)*frame+clamp(vFwd*.085,-.22,.28)*frame;
      const shufX=px+latX*latOff+fwdX*stagger;
      const shufZ=pz+latZ*latOff+fwdZ*stagger;
      neutral.x=lerp(neutral.x,shufX,rawStrafe);
      neutral.z=lerp(neutral.z,shufZ,rawStrafe);
    }

    // Enforce non-crossing lateral lane separation (character-lateral in strafe, pelvis-lateral in run).
    const sideYaw=yaw+angleTo(yaw,gaitYaw)*(1-rawStrafe);
    const sideX=Math.cos(sideYaw),sideZ=-Math.sin(sideYaw);
    const minSep=(lerp(.12,.158,rawStrafe)+.040*c)*frame;
    const between=(neutral.x-opposite.sole.x)*sideX+(neutral.z-opposite.sole.z)*sideZ;
    const clear=clamp(minSep-between*f.s,0,.38*frame);
    if(clear>0){neutral.x+=f.s*clear*sideX;neutral.z+=f.s*clear*sideZ;}

    // Always enforce leg reach limits from the planted shoe and predicted hip so fast 180° turns cannot overreach.
    const cap=(v,x,z,max)=>{
      const cx=v.x-x,cz=v.z-z,len=Math.hypot(cx,cz);
      if(len>max){const scale=max/len;v.x=x+cx*scale;v.z=z+cz*scale;}
    };
    const maxShoeSpan=lerp(.84,.54+.06*c,rawStrafe)*frame;
    cap(neutral,opposite.sole.x,opposite.sole.z,maxShoeSpan);
    cap(neutral,px,pz,lerp(.43,.38,rawStrafe)*frame);

    const targetFootYaw=gaitYaw+f.s*(.09+.18*c);
    if(u===0){landing.copy(neutral);landYaw=targetFootYaw;}
    else {
      const tracking=(1-Math.exp(-43*dt))*(1-.52*smoothstep(u,.65,1));
      landing.lerp(neutral,tracking);landYaw+=angleTo(landYaw,targetFootYaw)*tracking;
      // Preserve non-crossing invariant during mid-swing ADAD reversals while staying within compact span.
      if(rawStrafe>.35){
        const landBetween=(landing.x-opposite.sole.x)*sideX+(landing.z-opposite.sole.z)*sideZ;
        const landClear=clamp(minSep*.94-landBetween*f.s,0,.32*frame);
        if(landClear>0){
          landing.x+=f.s*landClear*sideX;landing.z+=f.s*landClear*sideZ;
        }
        cap(landing,opposite.sole.x,opposite.sole.z,maxShoeSpan*1.03);
        cap(landing,px,pz,.40*frame);
      }
    }

    // Roll around the sole midpoint, scaled by forward-aligned motion so lateral strafes stay flat & crisp.
    progress=Math.min(1,progress+dt*phaseRate);
    const blend=smoothstep(progress,0,1),lift=Math.sin(Math.PI*progress)**2;
    f.sole.lerpVectors(start,landing,blend);
    const liftAmp=lerp(.069+.051*smoothstep(speed,.18,3.5),.060+.038*smoothstep(speed,.18,3.5),rawStrafe);
    f.sole.y=root.y+lift*liftAmp;
    const fwdAlign=speed>.12 ? clamp(vFwd/speed,-1,1) : 0;
    const latAlign=speed>.12 ? clamp(vLat/speed,-1,1) : 0;
    const rollScale=fwdAlign>=0 ? fwdAlign : fwdAlign*.75;
    f.roll=lift*(.25-.49*progress)*rollScale;
    f.bank=-lift*latAlign*.070*(1-1.6*progress);
    f.yaw=startYaw+angleTo(startYaw,landYaw)*blend;
    if(progress===1){f.sole.y=root.y;f.roll=0;f.bank=0;f.support=true;last=swing;swing=-1;}
  }
  // A smooth load transfer from the previous stance onto the grounded foot.
  // This blended world point is used only for pelvis/chest animation.
  function centerOfLoad(){
    load.lerpVectors(feet[0].sole,feet[1].sole,.5);
    if(swing>=0){
      const t=smoothstep(progress,0,.28)*(1-smoothstep(progress,.70,1));
      const planted=feet[1-swing].sole,x=Math.cos(gaitYaw),z=-Math.sin(gaitYaw);
      const lateral=((planted.x-load.x)*x+(planted.z-load.z)*z)*t*.64;
      load.x+=x*lateral;load.z+=z*lateral;
    }
    return load;
  }
  return {
    feet,velocity,accel,centerOfLoad,advance,
    clear:()=>{active=false;},
    get gaitYaw(){return gaitYaw;},
    get speed(){return speed;},
    get strafeWeight(){return strafeWeight;},
    get latRatio(){return latRatio;},
    get backRatio(){return backRatio;},
  };
}
