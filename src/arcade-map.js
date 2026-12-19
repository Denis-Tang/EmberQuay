import {industrialDistrict,cover,plinth,cyan,pink,iron} from './cyber-architecture.js';
import {buildUndercity,insulators} from './arcade-undercity.js';

const bounds={minX:-26,maxX:26,minZ:-24,maxZ:24};
export const defaultSpawn={x:-.6,z:20.6,yaw:0};
export const shots={
  vista:{x:-.6,y:2.35,z:20.6,yaw:0,pitch:.164,fov:67},
  facade:{x:4.4,y:1.68,z:4.2,yaw:.95,pitch:.25,fov:67},
  quay:{x:-16.8,y:2.1,z:-1.5,yaw:-1.32,pitch:.14,fov:68},
  lane:{x:19.8,y:1.626,z:-16.8,yaw:2.73,pitch:.06},
};

// [x,z,width,depth,top]. Two diagonal corners have a substation with a
// walk-through ground floor. The upper storey spans the two foundations.
const towers=[
  [-10.9,-10.7,9.6,9.8,8.2], [10.35,-9.8,6.8,10.8,7.1],
  [-10,10.5,9,10.4,7.4], [11.75,10,9.5,10.8,9.1],
];
const halls=towers.map(([x,z,w,d,h],i)=>{
  if(i===1||i===2)return null;
  const wing=(d-3.4)/2;
  return [-1,1].map(s=>[x,z+s*(d-wing)/2,w,wing,3.28]);
});
const stack=[-.6,-2.5,4.6,3.2,3.95];
const pylons=[
  [-21,-6,4,3.5,3.6], [21,5,4,4,3.9],
  [2,-19,6,2.6,3.8], [-6,19,5,2.8,3.5],
  [-9.1,-1.4,4.5,2.7,2.85], [9.2,.8,4.6,2.7,3.1],
  [-16.8,13.3,3.8,2.4,2.35], [15.5,-13,3.5,2.6,2.45],
];
// Each raised landing has two approaches, with a clear drop to ground.
const landings=[
  [-16.5,5.6,4,5.4,1.4], [-16.5,2,3.5,1.8,.7], [-16.5,9.2,3.5,1.8,.7],
  [15.75,-6,4,4,1.5], [15.75,-8.9,3.5,1.8,.75], [15.75,-3.1,3.5,1.8,.75],
  // A pair of jump approaches to the switchyard, open to both side streets.
  [-.6,.5,4.6,2.8,1.36], [-.6,2.75,3.3,1.7,.68], [2.6,.5,1.8,2.4,.68],
];
const freight=[
  [-12,-18.9,4.2,2.2,1.24], [-20.5,-15.4,2.4,3.5,2.2], [-22,12,2.6,4.2,1.22],
  [11.4,18,4.2,2,1.24], [21,14.8,2.4,3,2.2], [22,-8,2.4,4,1.25],
  [-2.4,-12.7,3.4,2.1,1.25], [4.3,12.8,3.6,2,1.26],
  [-3.4,6,2.4,3.1,1.2], [4.2,-5.2,2.1,4.3,1.23],
  [5.8,17.6,2.3,2.2,2.15], [-6.75,-18.5,2.5,2.3,2.2],
];
const spawns=[defaultSpawn,
  {x:-13,z:21.4,yaw:-.52}, {x:-22.5,z:20,yaw:-.9}, {x:-23.3,z:5,yaw:.08},
  {x:-18,z:-10.5,yaw:0}, {x:-23,z:-20.6,yaw:-1.36}, {x:-8.4,z:-21,yaw:2.95},
  {x:7.6,z:-21.3,yaw:-2.4}, {x:17.6,z:-19.6,yaw:-1.91}, {x:23.4,z:-12.5,yaw:3.14},
  {x:22,z:.1,yaw:1.61}, {x:19,z:10.6,yaw:3.14}, {x:22.5,z:21.1,yaw:.92},
  {x:9,z:21.3,yaw:1.5}, {x:4.4,z:-13.7,yaw:3.1}, {x:-4.5,z:12.7,yaw:.05},
];

function layout(hull,block){
  for(const s of [-1,1]){
    hull('retaining-wall',[s*26.3,0,.6,48,3.6],0x526479);
    hull('retaining-wall',[0,s*24.3,53.2,.6,3.6],0x526479);
  }
  towers.forEach((box,i)=>{
    if(halls[i])for(const wing of halls[i])hull('undercroft',wing,0x647385);
    hull('tower',[...box,halls[i]?.[0][4]??0],0x677587);
    // Model the projecting service belt above the passage, not a full-height wall.
    const [x,z,w,d]=box;
    for(const s of [-1,1]){
      const a=x+s*(w/2+.42), b=z+s*(d/2+.42);
      block(a-.42,a+.42,z-d/2-.46,z+d/2+.46,3.87,3.285,'metal');
      block(x-w/2-.46,x+w/2+.46,b-.42,b+.42,3.87,3.285,'metal');
      // The compressor bays above the belt also overhang the landing.
      block(a-.42,a+.42,z-d/2,z+d/2,6.74,3.87,'metal');
      block(x-w/2,x+w/2,b-.42,b+.42,6.74,3.87,'metal');
    }
  });
  hull('arc-stack',stack,0x829099);
  for(const box of pylons){
    hull('pylon',box,0x657280);
    for(const [x,h,z] of insulators(box)){
      // Two overlapping boxes approximate the round body for hitscan and movement.
      for(const [a,b] of [[.36,.21],[.21,.36]])
        block(x-a,x+a,z-b,z+b,h+1.25,h,'metal');
    }
  }
  for(const box of landings)hull('landing',box,0x495665,'metal');
  for(const box of freight)hull('equipment',box,0x586977,'metal');
}

function dress(kit){
  const {k}=kit;
  k.withArt('cover',()=>{
    for(const box of landings)cover(kit,box,iron,true);
    for(const box of freight)cover(kit,box,box[0]<0?pink:cyan);
    for(const box of pylons)plinth(kit,box,box[0]<0?pink:cyan);
  });
  return buildUndercity(kit,towers,halls,pylons,stack);
}

export function createMap(scene,options){
  scene.userData.wallLightBounds=[bounds.maxX,bounds.maxZ];
  return industrialDistrict(scene,options,{name:'Arc Undercity',bounds,spawns,layout,dress,openAir:true});
}
