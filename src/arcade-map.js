import {worldKit,collisionWorld} from './world-kit.js';
import {solid} from './cyber-architecture.js';
import {dressMarket} from './arcade-market.js';

const bounds={minX:-26,maxX:26,minZ:-24,maxZ:24};
export const defaultSpawn={x:-.6,z:20.6,yaw:0};
export const shots={
  vista:{x:-.6,y:2.35,z:20.6,yaw:0,pitch:.164,fov:67},
  facade:{x:4.4,y:1.68,z:4.2,yaw:.95,pitch:.25,fov:67},
  quay:{x:-16.8,y:2.1,z:-1.5,yaw:-1.32,pitch:.14,fov:68},
  lane:{x:19.8,y:1.626,z:-16.8,yaw:2.73,pitch:.06},
};

// [x,z,width,depth,top]. The radio booth splits the plaza. Offset entrances
// give the east and west alleys different connections across the short axis.
const shops=[
  [-10.5,-10.5,9,8,8.2], [10,-10,7.5,10,6.6],
  [-10.5,10,8,9,6.8], [12,10,9,8,9.2],
];
const booth=[0,0,4.6,3.2,4.2];
const stalls=[
  [-21,-6,4,3.5,3.6], [21,5,4,4,3.9],
  [2,-19,6,2.6,3.8], [-6,19,5,2.8,3.5],
  [-8,-1,3,2.6,2.65], [8,.5,3,2.4,2.7],
  [-16.4,13.3,3.8,2.4,2.35], [15.5,-13,3.5,2.6,2.45],
];
// Each raised landing has two approaches, with a clear drop to ground.
const landings=[
  [-16.5,5.6,4,5.4,1.4], [-16.5,2,3.5,1.8,.7], [-16.5,9.2,3.5,1.8,.7],
  [15.75,-6,4,4,1.5], [15.75,-8.9,3.5,1.8,.75], [15.75,-3.1,3.5,1.8,.75],
];
const freight=[
  [-12,-18.9,4.2,2.2,1.24], [-20.5,-15.4,2.4,3.5,2.2], [-22,12,2.6,4.2,1.22],
  [11.4,18,4.2,2,1.24], [21,14.8,2.4,3,2.2], [22,-8,2.4,4,1.25],
  [-3,-10.8,2,4.2,1.25], [3.7,10,2.4,4,1.26],
  [-3.8,4,2.8,2,1.2], [3.5,-4.1,3.1,2,1.23],
  [5.8,17.6,2.3,2.2,2.15], [-5.2,-18.5,2.5,2.3,2.2],
];
const spawns=[defaultSpawn,
  {x:-13,z:21.4,yaw:-.52}, {x:-22.5,z:20,yaw:-.9}, {x:-23.3,z:5,yaw:.08},
  {x:-18,z:-10.5,yaw:0}, {x:-23,z:-20.6,yaw:-1.36}, {x:-8.4,z:-21,yaw:2.95},
  {x:7.6,z:-21.3,yaw:-2.4}, {x:17.6,z:-19.6,yaw:-1.91}, {x:23.4,z:-12.5,yaw:3.14},
  {x:22,z:.1,yaw:1.61}, {x:19,z:10.6,yaw:3.14}, {x:22.5,z:21.1,yaw:.92},
  {x:9,z:21.3,yaw:1.5}, {x:4.4,z:-13.7,yaw:3.1}, {x:-4.5,z:12.7,yaw:.05},
];

export function createMap(scene,options){
  const k=worldKit(scene,options);
  k.world.name='Arc Market / district';
  k.withArt('roof-edge',()=>{
    for(const s of [-1,1]){
      solid(k,s*26.3,0,.6,48,3.6,0x586580,'metal');
      solid(k,0,s*24.3,53.2,.6,3.6,0x586580,'metal');
    }
  });
  k.withArt('deck',()=>k.box(0,-.114,0,53,.2,49,0x53647c,'pave'));
  for(const [id,list,paint] of [
    ['shop',shops,0x676b83],['radio',[booth],0x48516c],['kiosk',stalls,0x67597a],
    ['landing',landings,0x608394],['case',freight,0x987061],
  ])list.forEach((box,i)=>k.withArt(id+'-'+i,()=>solid(k,...box,paint,'metal')));
  const extras=options?.batchGeometry===false?null:dressMarket(k,{shops,booth,stalls,landings,freight});
  const stat=k.flush();
  if(extras){
    stat.triangles+=extras.triangles;
    stat.batches+=extras.batches;
  }
  return {bounds,blocks:k.blocks,stat,ready:extras?.ready,spawnPoints:spawns,...collisionWorld(k.blocks,bounds)};
}
