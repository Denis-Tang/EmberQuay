import assert from 'node:assert/strict';
import {createLanBots} from '../server/lan-bots.mjs';
import {createMatch} from '../server/match.mjs';
import {eyeHeight} from '../src/player-collision.js';
import {gameplayFov,SCOPE_VISIBLE_AT} from '../src/sniper-scope.js';
import {random} from '../src/world-kit.js';
import {cell,scopeFraction} from './ffa-space.mjs';

const percent=(n,d)=>d ? 100*n/d : null;
const dt=.1;
export const scenarios=[
  {name:'3AI',bots:3,seats:[]},
  {name:'6AI',bots:6,seats:[]},
  {name:'7R',bots:6,seats:['rifle']},
  {name:'7S',bots:6,seats:['sniper']},
  {name:'10R',bots:6,seats:['rifle','rifle','rifle','rifle']},
  {name:'10M',bots:6,seats:['rifle','sniper','rifle','sniper']},
  {name:'7Run',bots:6,seats:['rifle'],run:true},
  {name:'7Wide',bots:6,seats:['sniper'],wide:true},
];

// Camera projection in YXZ order, 16:9. Only the default circular overlay
// is represented. This bounds perception; the NPC still checks occlusion.
export function inView(p,q,wide=false) {
  const ads=wide ? 0 : p.arms?.ads??0;
  const x=q.x-p.x,y=q.y+eyeHeight(q.crouch)-p.y-eyeHeight(p.crouch),z=q.z-p.z;
  const side=x*Math.cos(p.yaw)-z*Math.sin(p.yaw);
  const ahead=-x*Math.sin(p.yaw)-z*Math.cos(p.yaw);
  const depth=ahead*Math.cos(p.pitch)+y*Math.sin(p.pitch);
  if (depth<=0) return false;
  const up=y*Math.cos(p.pitch)-ahead*Math.sin(p.pitch);
  const half=depth*Math.tan(gameplayFov(p.weapon,ads,p.sprint)*Math.PI/360);
  if (p.weapon==='sniper' && p.aim && ads>SCOPE_VISIBLE_AT) return Math.hypot(side,up)<=scopeFraction*half;
  return Math.abs(up)<=half && Math.abs(side)<=half*16/9;
}

// An offline comparison using the game's own NPC steering, quantized into
// player inputs. Same controller and seeds for both 7-seat equipment arms.
function participants(world,{seats,wide,run},seed) {
  const ai=createLanBots(world,world.spawnPoints,random(seed+9000));
  const roster=new Map();
  return (game,frame,seq)=>{
    for (const p of frame.players) {
      const old=roster.get(p.id);
      if (!old) roster.set(p.id,{...p});
      // The snapshot omits staged=false. Keep references used by brain.focus
      // but do not carry the pre-entry state over to the next observation.
      else Object.assign(old,p,{staged:Boolean(p.staged)});
    }
    for (const [i,weapon] of seats.entries()) {
      const p=roster.get(frame.players[i].id);
      if (!p.alive) {p.brain=null;continue;}
      if (!p.brain) ai.reset(p,frame.clock);
      const visible=new Map([...roster].filter(([,q])=>q!==p && q.alive && !q.staged && inView(p,q,wide)));
      const c=ai.control(p,visible,frame.clock,dt);
      let fire=false;
      ai.shoot({...p,shieldUntil:p.shield+frame.clock},frame.clock,()=>{fire=true;});
      const msg={seq,weapon,active:true,yaw:c.yaw,pitch:c.pitch,
        forward:c.forward>.38,back:c.forward<-.38,right:c.right>.38,left:c.right<-.38,
        crouch:false,jump:false,sprint:Boolean(run && !c.aim),aim:c.aim,fire,reload:p.ammo===0};
      if (weapon==='sniper') Object.assign(msg,{aimTap:c.aim!==p.aim && !p.rezoom,fireTap:fire});
      assert.ok(game.input(p.id,msg));
    }
  };
}

function geometricContact(world,p,players) {
  const y=p.y+eyeHeight(p.crouch);
  return players.some(q=>{
    if (q===p || !q.alive || q.staged) return false;
    const dx=q.x-p.x,dy=q.y+eyeHeight(q.crouch)-y,dz=q.z-p.z,d=Math.hypot(dx,dy,dz);
    return d>0 && world.raycast({x:p.x,y,z:p.z},{x:dx/d,y:dy/d,z:dz/d},d)===Infinity;
  });
}

function evenness(counts,n) {
  const sum=counts.reduce((a,b)=>a+b,0);
  if (!sum) return null;
  const entropy=counts.reduce((h,k)=>k ? h-k/sum*Math.log(k/sum) : h,0);
  return percent(Math.exp(entropy),n);
}

// A region must persist for two observations. Respawns never connect two routes.
export function visit(path,key) {
  if (path.pending!==key) {path.pending=key;return;}
  if (path.current===key) return;
  if (path.previous!==undefined) {
    path.triples++;
    if (path.previous===key) path.returns++;
  }
  path.previous=path.current;
  path.current=key;
}

export function runRound(world,scenario,seed) {
  const {name,bots,seats}=scenario;
  const players=seats.map((_,id)=>({id:'script-'+id}));
  const game=createMatch(world,{players,botCount:bots,random:random(seed)});
  const drive=seats.length ? participants(world,scenario,seed) : null;
  const spawns=world.spawnPoints.map(()=>0), traffic=new Map();
  let prev=game.snapshot(),seq=0,meters=0,active=0,seatPairs=0,still=0,periods=0;
  const paths=prev.players.map(()=>({returns:0,triples:0}));
  const motion=prev.players.map(()=>({time:0,length:0,shot:false}));
  const lives=[],current=[],bySeat=players.map(()=>({seconds:0,aim:0,sprint:0,shots:0}));
  while (!prev.over) {
    drive?.(game,prev,++seq);
    game.step(dt);
    const now=game.snapshot(),elapsed=now.clock-prev.clock;
    for (const event of game.drainEvents()) if (event.type==='shot') {
      const actor=now.players.findIndex(p=>p.id===event.shooter);
      motion[actor].shot=true;
      if (!seats.length) continue;
      const i=players.findIndex(p=>p.id===event.shooter);
      if (i>=0 && event.weapon===seats[i]) bySeat[i].shots++;
      if (i>=0 && players.some(p=>p.id===event.hit)) seatPairs++;
    }
    for (const [i,p] of now.players.entries()) {
      const prior=prev.players[i],path=paths[i];
      assert.ok(!p.staged);
      if (!p.alive) {
        motion[i]={time:0,length:0,shot:false};
        if (current[i]) current[i].death=now.clock-current[i].start;
        current[i]=null;
        path.pending=path.previous=path.current=undefined;
        continue;
      }
      if (!prior.alive) {
        const nearest=world.spawnPoints.reduce((a,b,k)=>Math.hypot(b.x-p.x,b.z-p.z)<
          Math.hypot(world.spawnPoints[a].x-p.x,world.spawnPoints[a].z-p.z)?k:a,0);
        spawns[nearest]++;
        current[i]={start:now.clock,seen:Infinity,death:Infinity};
        lives.push(current[i]);
      }
      const life=current[i];
      if (life && life.seen===Infinity && now.clock-life.start<=3+1e-6 && geometricContact(world,p,now.players))
        life.seen=now.clock-life.start;
      if (prior.alive && !prior.staged) {
        const length=Math.hypot(p.x-prior.x,p.z-prior.z);
        meters+=length;
        const m=motion[i];
        m.time+=elapsed;
        m.length+=length;
        // Non-overlapping windows within one life. Report inactivity, not
        // a diagnosis of a collision or a conscious player decision.
        if (m.time>=10-1e-6) {
          periods++;
          if (!m.shot && m.length<1) still++;
          motion[i]={time:0,length:0,shot:false};
        }
        active+=elapsed;
        const key=cell(p.x,p.z);
        traffic.set(key,(traffic.get(key)??0)+elapsed);
        visit(path,key);
        if (bySeat[i]) {
          bySeat[i].seconds+=elapsed;
          if (p.aim) bySeat[i].aim+=elapsed;
          if (p.sprint) bySeat[i].sprint+=elapsed;
        }
      }
    }
    prev=now;
  }
  const total=prev.players.reduce((s,p)=>s+p.kills,0);
  assert.equal(total,prev.players.reduce((s,p)=>s+p.deaths,0));
  assert.ok(Math.abs([...traffic.values()].reduce((a,b)=>a+b,0)-active)<1e-5);
  if (players.length) assert.ok(bySeat.every(p=>p.seconds>0));
  // Equal follow-up: drop the *entire* last three seconds of respawns,
  // including quick deaths, instead of excluding survivors only.
  const full=lives.filter(l=>prev.clock-l.start>=3-1e-6);
  const count=fn=>full.filter(fn).length;
  const sum=k=>paths.reduce((s,p)=>s+p[k],0);
  return {traffic,row:{scenario:name,seed,seconds:prev.clock,kills:total,tempo:total*60/prev.clock,
    move:meters/active,spawnUse:evenness(spawns,spawns.length),periods,still,still10:percent(still,periods),windows:full.length,
    instant:percent(count(l=>l.seen===0),full.length),quiet3:percent(count(l=>l.death>3+1e-6 && l.seen===Infinity),full.length),
    dead3:percent(count(l=>l.death<=3+1e-6),full.length),returns:percent(sum('returns'),sum('triples')),
    seatRate:players.length ? 60*prev.players.slice(0,players.length).reduce((s,p)=>s+p.kills,0)/players.length/prev.clock : null,
    seatAim:percent(bySeat.reduce((s,p)=>s+p.aim,0),bySeat.reduce((s,p)=>s+p.seconds,0)),
    seatRun:percent(bySeat.reduce((s,p)=>s+p.sprint,0),bySeat.reduce((s,p)=>s+p.seconds,0)),
    seatShots:players.length ? bySeat.reduce((s,p)=>s+p.shots,0) : null,seatPairs:seats.length>1 ? seatPairs : null}};
}

// Each round carries equal weight, even when a match ends before the clock.
export function series(id,world) {
  const rounds=[],cells=[];
  for (const scenario of scenarios) {
    const dwell=new Map();
    for (let seed=101;seed<=124;seed++) {
      const {row,traffic}=runRound(world,scenario,seed);
      rounds.push({id,...row});
      const seconds=[...traffic.values()].reduce((a,b)=>a+b,0);
      for (const [key,t] of traffic) dwell.set(key,(dwell.get(key)??0)+t/seconds);
    }
    for (const [key,t] of dwell) {
      const [column,line]=key.split(',').map(Number);
      cells.push({id,scenario:scenario.name,column,line,share:t/24});
    }
  }
  return {rounds,cells};
}

// Separate seeds for checking a prediction after calibration. No test
// trajectory participates in the fitting or primary match comparisons.
export function validation(id,world) {
  const samples=[];
  for (const s of scenarios.filter(s=>['7R','10M'].includes(s.name))) {
    for (let seed=501;seed<=512;seed++) {
      const {row,traffic}=runRound(world,s,seed);
      const seconds=[...traffic.values()].reduce((a,b)=>a+b,0);
      samples.push({row:{id,...row},observed:new Map([...traffic].map(([k,t])=>[k,t/seconds]))});
    }
  }
  return samples;
}
