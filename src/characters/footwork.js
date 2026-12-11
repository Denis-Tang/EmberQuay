import {MathUtils, Vector3} from 'three';

const {clamp, lerp, smoothstep} = MathUtils;
const angleTo = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const FOOT_WIDTH = .145;
const sides = [-1,1];

// Owns only visual contact state. The actor root has already been moved by AI
// and collision when we sample it; changing a contact never moves the actor.
export function createFootwork(frame){
  const feet=sides.map(s=>({s,sole:new Vector3(),yaw:0,roll:0,support:true}));
  const previous=new Vector3(),velocity=new Vector3(),accel=new Vector3(),landing=new Vector3(),start=new Vector3(),neutral=new Vector3();
  const travel=new Vector3(),load=new Vector3();
  let active=false,swing=-1,last=-1,progress=0,duration=0,startYaw=0,landYaw=0,gaitYaw=0,speed=0;
  const neutralAt=(out,root,yaw,s,fore=0)=>out.set(
    root.x+Math.cos(yaw)*s*FOOT_WIDTH*frame+Math.sin(yaw)*fore,root.y,
    root.z-Math.sin(yaw)*s*FOOT_WIDTH*frame+Math.cos(yaw)*fore);

  function reset(root,yaw){
    active=true;swing=last=-1;gaitYaw=yaw;speed=0;
    previous.copy(root);velocity.set(0,0,0);accel.set(0,0,0);
    for(const f of feet){neutralAt(f.sole,root,yaw,f.s,f.s*.072);f.yaw=yaw+f.s*.09;f.roll=0;f.support=true;}
  }
  function advance(dt,root,yaw){
    if(!active || previous.distanceToSquared(root)>.72**2){reset(root,yaw);return;}
    if(!dt)return;
    const vx=(root.x-previous.x)/dt,vz=(root.z-previous.z)/dt;
    previous.copy(root);speed=Math.hypot(vx,vz);
    const ease=1-Math.exp(-dt*19);
    const ax=clamp((vx-velocity.x)*19,-21,21),az=clamp((vz-velocity.z)*19,-21,21);
    accel.x=lerp(accel.x,ax,ease);accel.z=lerp(accel.z,az,ease);
    velocity.x=lerp(velocity.x,vx,ease);velocity.z=lerp(velocity.z,vz,ease);
    const motionYaw=speed>.12 ? Math.atan2(vx,vz) : gaitYaw;
    const hipYaw=yaw+clamp(angleTo(yaw,motionYaw),-1.02,1.02)*smoothstep(speed,.12,1.4);
    gaitYaw+=angleTo(gaitYaw,hipYaw)*ease;
    travel.set(Math.sin(motionYaw),0,Math.cos(motionYaw));
    if(swing<0){
      if(speed>.19){
        // Alternate in a steady gait. A reversal can make the just-landed
        // shoe the trailing one again, so let it recover while the other holds.
        const separation=(feet[0].sole.x-feet[1].sole.x)*travel.x+(feet[0].sole.z-feet[1].sole.z)*travel.z;
        const trailing=separation<=0?0:1;
        const behind=(root.x-feet[trailing].sole.x)*travel.x+(root.z-feet[trailing].sole.z)*travel.z;
        swing=last<0||(Math.abs(separation)>.16&&behind>.27) ? trailing : 1-last;
        duration=clamp(.76/Math.max(speed,2.85),.195,.267);
        if(last<0)duration=Math.min(duration,.190);
      }else{
        let worst=.23;
        for(let i=0;i<feet.length;i++){
          const f=feet[i];neutralAt(neutral,root,gaitYaw,f.s,f.s*.085);
          const displaced=f.sole.distanceTo(neutral);
          const error=Math.max(displaced,Math.abs(angleTo(f.yaw,gaitYaw+f.s*.09))*.63);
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
    const running=speed>.19,lead=clamp(speed*.105,0,.39);
    // Distance can finish a swing sooner on a fast restart; a short time
    // floor still completes it when braking or turning on the spot.
    const dx=root.x-opposite.sole.x,dz=root.z-opposite.sole.z,plantedSpan=Math.hypot(dx,dz);
    const phaseRateBase=Math.max(1/duration,speed/(.68*frame));
    // Anticipate a trailing leg reaching its extension limit on a corner.
    // Waiting for the current span alone can run out of reach one tick before
    // the other shoe lands. Ignore approach speed while moving toward the plant.
    const outward=Math.max(0,(dx*vx+dz*vz)/Math.max(plantedSpan,.001));
    const projectedSpan=(plantedSpan+outward*Math.min(.065,(1-u)/phaseRateBase))/frame;
    const phaseRate=phaseRateBase*(1+.95*smoothstep(projectedSpan,.56,.90));
    const remaining=(1-u)/phaseRate;
    neutralAt(neutral,root,gaitYaw,f.s,running?0:f.s*.085);
    neutral.addScaledVector(travel,speed*remaining+(running?lead:0));
    const sideX=Math.cos(gaitYaw),sideZ=-Math.sin(gaitYaw);
    const between=(neutral.x-opposite.sole.x)*sideX+(neutral.z-opposite.sole.z)*sideZ;
    const clear=clamp(.11-between*f.s,0,.31);
    neutral.x+=f.s*clear*sideX;neutral.z+=f.s*clear*sideZ;
    // Don't overstride if the projected direction changed during swing. Limit
    // the span from the other shoe as well as from the predicted hip position.
    const px=root.x+travel.x*speed*remaining,pz=root.z+travel.z*speed*remaining;
    const cap=(x,z,max)=>{
      const dx=neutral.x-x,dz=neutral.z-z,scale=Math.min(1,max/Math.hypot(dx,dz));
      neutral.x=x+dx*scale;neutral.z=z+dz*scale;
    };
    cap(opposite.sole.x,opposite.sole.z,.84*frame);cap(px,pz,.43*frame);
    if(u===0){landing.copy(neutral);landYaw=gaitYaw+f.s*.09;}
    else {
      const tracking=(1-Math.exp(-43*dt))*(1-.52*smoothstep(u,.65,1));
      landing.lerp(neutral,tracking);landYaw+=angleTo(landYaw,gaitYaw+f.s*.09)*tracking;
    }
    // Roll around the sole midpoint, not around the ankle. The same envelope
    // raises the sole so the toe/heel cannot poke through the ground in swing.
    progress=Math.min(1,progress+dt*phaseRate);
    const blend=smoothstep(progress,0,1),lift=Math.sin(Math.PI*progress)**2;
    f.sole.lerpVectors(start,landing,blend);
    f.sole.y=root.y+lift*(.069+.051*smoothstep(speed,.18,3.5));
    f.roll=lift*(.25-.49*progress);f.yaw=startYaw+angleTo(startYaw,landYaw)*blend;
    if(progress===1){f.sole.y=root.y;f.roll=0;f.support=true;last=swing;swing=-1;}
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
  return {feet,velocity,accel,centerOfLoad,advance,clear:()=>{active=false;},get gaitYaw(){return gaitYaw;},get speed(){return speed;}};
}
