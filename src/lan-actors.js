import { Color, Group, MathUtils } from 'three';
import { createBotModelKit } from './bot-model.js';
import { advanceFootstep } from './footsteps.js';

const { damp, clamp } = MathUtils;
const turn = (from, to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const BOT_UNIFORMS = 6;
const PISTOL_RECOVERY = .125;
// Human uniforms use four fabric dyes; AI keeps the six original workwear cuts.
const humanDyes = [0x3c8aa8, 0xad5349, 0x7b5bad, 0xc29b48].map(hex => new Color(hex));
const luma = (r,g,b) => .2126*r+.7152*g+.0722*b;
function uniform({kind,appearance}) {
  const bot = kind === 'bot';
  const count = bot ? BOT_UNIFORMS : humanDyes.length;
  const index = Number.isInteger(appearance) && appearance >= 0 && appearance < count ? appearance : 0;
  return bot ? index : BOT_UNIFORMS + index;
}

function dyeUniform(root,dye) {
  const light = luma(dye.r,dye.g,dye.b);
  root.traverse(obj => {
    if (!obj.isSkinnedMesh) return;
    const colors = obj.geometry.getAttribute('color');
    for (let i=0;i<colors.count;i++) {
      const r=colors.getX(i),g=colors.getY(i),b=colors.getZ(i);
      const shade = luma(r,g,b)/light;
      // Tint the rig's cloth only; preserve seams, shading and non-cloth meshes.
      colors.setXYZ(i, r*.2+dye.r*shade*.8, g*.2+dye.g*shade*.8, b*.2+dye.b*shade*.8);
    }
    colors.needsUpdate = true;
  });
}

export function createLanActors(scene, kit = createBotModelKit(), onStep) {
  const byId = new Map(), models = new Map();
  const pool = new Group();
  pool.visible = false;
  pool.raycast = () => false; // Three's recursive raycaster ignores visibility.
  let actors = [];

  function createModel(style) {
    const human = style >= BOT_UNIFORMS, index = human ? style - BOT_UNIFORMS : style;
    const model = kit.create(index,{remote:true});
    if (human) dyeUniform(model.root,humanDyes[index]);
    return model;
  }

  function park(style,model) {
    model.root.visible = false;
    pool.add(model.root);
    if (!models.has(style)) models.set(style,[]);
    models.get(style).push(model);
  }

  // Desktop rooms warm before the first snapshot. Reuse parked rigs across maps.
  function detach() {
    for (const [id, actor] of byId) remove(id, actor);
    actors = [];
    pool.removeFromParent();
    scene = null;
  }
  function prime(peers,self,world = scene) {
    scene = world;
    function reserve(style) {
      if (!models.get(style)?.length) park(style,createModel(style));
    }
    const freeSeats = new Set(humanDyes.map((_,i) => BOT_UNIFORMS + i));
    for (const peer of peers) {
      const style = uniform(peer);
      freeSeats.delete(style);
      if (peer.id !== self) reserve(style);
    }
    for (const style of freeSeats) reserve(style);
    scene.add(pool);
    return pool;
  }

  function add(peer,style) {
    const model = models.get(style)?.pop() ?? createModel(style);
    scene.add(model.root);
    const actor = { ...peer, model, style, stride:0, clock:0 };
    byId.set(peer.id,actor);
    reset(actor,peer);
    return actor;
  }

  function remove(id,actor) {
    park(actor.style,actor.model);
    byId.delete(id);
  }

  function reset(a,peer) {
    a.stepTravel = 0;
    Object.assign(a,{x:peer.x,y:peer.y,z:peer.z,yaw:peer.yaw,weapon:peer.weapon??'rifle',flash:0,slash:0,pistolKick:0,gait:0,fall:0,crouch:peer.crouch??0});
    a.model.root.scale.set(1,1,1);
    a.model.collapse(null,0);
    a.model.pose({weapon:a.weapon,crouch:a.crouch});
  }

  function update(peers,self,dt,shots=[]) {
    // Release a vacated seat before its replacement can request the same uniform.
    const next = [], visible = new Map();
    for (const p of peers) {
      if (p.id===self || p.connected===false || p.staged) continue;
      visible.set(p.id,uniform(p));
    }
    for (const [id,a] of byId) if (visible.get(id)!==a.style) remove(id,a);
    for (const p of peers) {
      const style = visible.get(p.id);
      if (style === undefined) continue;
      const a = byId.get(p.id) ?? add(p,style);
      const movedLife = p.deaths!==a.deaths || p.alive!==a.alive;
      if (movedLife || Math.hypot(p.x-a.x,p.y-a.y,p.z-a.z)>3) reset(a,p);
      const {x,y,z} = p;
      const distance = Math.hypot(x-a.x,z-a.z);
      if (onStep) {
        const step = advanceFootstep(a.stepTravel, distance, dt, p);
        a.stepTravel = step.travel;
        if (step.speed) onStep(p, step.speed);
      }
      const targetGait = p.grounded && p.alive ? clamp(distance/Math.max(dt*5.35,1e-6),0,1) : 0;
      a.x=x;a.y=y;a.z=z;a.yaw+=turn(a.yaw,p.yaw)*(1-Math.exp(-dt*22));
      a.hp=p.hp;a.alive=p.alive;a.deaths=p.deaths;
      a.gait=damp(a.gait,targetGait,12,dt);a.crouch=damp(a.crouch,p.crouch??0,14,dt);a.stride+=distance*3.55;a.clock+=dt;
      const shot=shots.findLast(event=>event.shooter===p.id);
      // Shot events, not the interpolated weapon field, own the discharge frame.
      const weapon=shot?.weapon??p.weapon??'rifle';
      if(weapon!==a.weapon){a.weapon=weapon;a.flash=a.slash=a.pistolKick=0;}
      a.flash=Math.max(0,a.flash-dt);a.slash=Math.max(0,a.slash-dt);a.pistolKick=Math.max(0,a.pistolKick-dt);
      if(shot?.weapon==='knife')a.slash=.19;
      else if(shot){
        a.flash=weapon==='pistol'?.045:.065;
        if(weapon==='pistol')a.pistolKick=PISTOL_RECOVERY;
      }
      a.model.root.position.set(x,y,z);
      a.model.root.rotation.y=a.yaw+Math.PI;
      a.model.root.scale.set(1,1,1);
      a.model.root.visible=p.alive || a.fall<.85;
      if (!p.alive) {
        a.fall+=dt;
        a.model.collapse(null,MathUtils.smoothstep(a.fall,0,.42)*1.36);
      } else {
        a.model.pose({ gait:a.gait,stride:a.stride,aim:p.aim?1:0,pitch:p.pitch,crouch:a.crouch,flashTime:a.flash,idle:a.clock,
          weapon,recoil:(a.pistolKick/PISTOL_RECOVERY)**2,slash:a.slash>0?Math.sin(a.slash/.19*Math.PI):0,motion:true,dt });
      }
      next.push(a);
    }
    actors=next;
  }

  return { prime, detach, update, flashMeshes:kit.flashMeshes, get actors(){return actors;}, muzzle(id,out){
    const actor=byId.get(id);
    if(actor?.alive && actor.weapon!=='knife' && actor.model.root.visible) return actor.model.visualMuzzle.getWorldPosition(out);
  } };
}
