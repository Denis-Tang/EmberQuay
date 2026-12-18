import {industrialDistrict,cover,plinth,iron,edge,cyan,amber} from './cyber-architecture.js';
import {buildTurbineHall} from './cyber-turbine.js';

const PI=Math.PI, half=PI*.5;
const bounds={minX:-28,maxX:28,minZ:-27,maxZ:27};
export const defaultSpawn={x:.9,z:22.8,yaw:0};
export const shots={
  vista:{x:1.48,y:2.20,z:23.60,yaw:.078,pitch:.228,fov:68},
  facade:{x:17.83,y:1.67,z:11.88,yaw:-1.117,pitch:.144,fov:64},
  lane:{x:-22.15,y:1.626,z:17.45,yaw:-.012,pitch:.033},
  quay:{x:6.70,y:1.85,z:2.42,yaw:1.02,pitch:.152,fov:67},
};

// Yaw=0 faces north (-Z). All foot positions are at ground height unless noted.
export const testSites={
  spawn:{...defaultSpawn,forwardClearToZ:10,description:'出生朝北；保持 W 直到 z=10 都无挡路物，常规起跳无低顶。'},
  range:{player:{x:.9,z:22,yaw:0,pitch:-.041},target:{x:.9,z:15},near:{x:.9,z:20.65},far:{x:.9,z:18.65},
    description:'南站中路平直，无摆设；供冻结机器人后的射击、近/远距离检测。近战时建议俯仰 -0.025。'},
  wall:{x:-4.2,z:11,yaw:half,stopX:-5.69,description:'W 朝西抵达泵房平墙 x=-6。'},
  jump:{top:.68,minX:-20.445,maxX:-18.955,minZ:10.79,maxZ:12.01,
    south:{x:-19.7,z:13.68,yaw:0},north:{x:-19.7,z:9.12,yaw:PI},landing:{x:-19.7,y:.68,z:11.4},
    description:'货运走廊独立矮箱；南北均可碰到边缘后 W+跳跃上箱。'},
  lowCeiling:{x:-23.7,z:9.8,bottom:1.49,top:1.70,minX:-24.94,maxX:-22.46,minZ:8.42,maxZ:11.18,
    entrance:{x:-23.7,z:12.05,yaw:0},description:'设备管廊净高 1.49；南北敞开。供接入蹲伏后检查站起受阻，普通站姿不可进入。'},
};

// Principal masses and service shafts. The perimeter dimensions are shared
// by the exterior galleries, sightline tests and the player collision model.
const halls=[
  [-11,9.5,10,11.6,5.71],[-13,-13.425,8,13.95,8.32],
  [10.7,10.435,7.4,13.17,7.17],[13.25,-13.645,6.5,14.51,9.54],
];
const doors=[
  [-10.7,15.51,5.1,.42,3.55],[10.68,17.24,5.1,.44,3.55],
  [-10.85,3.49,5.1,.42,3.55],[13.16,-6.155,5.1,.47,3.55],
];
const plinths=[
  [-21.2,-13.2,2.5,5.2,2.55],[-24.8,-2.4,2.5,4.8,2.5],[-25,20.6,2.5,5.4,2.6],
  [-4.4,19.6,3.6,2.2,2.55],[6,19.4,3.4,2.2,2.55],[-17.2,20.4,2.2,3.8,2.55],
  [16.8,19.6,2.2,3.8,2.55],[1.4,-15.6,4.4,2.2,2.55],[-5.6,-12.6,2.2,4,2.55],
  [5.6,-23.6,2.2,4.2,2.55],[-21.4,-23.6,2.2,4.2,2.55],[19.2,-23.4,2.2,4.2,2.55],
  [-4.2,24.4,2.2,3.4,2.5],
];
const steps=[
  [-19.7,11.4,1.49,1.22,.68],[-12.7,-23.8,5,3.2,1.48],[-16.1,-23.8,1.8,2.8,.74],
  [-9.3,-23.8,1.8,2.8,.74],[19.2,-1.4,3.6,4.8,1.48],[19.2,1.9,3.2,1.8,.74],
  [19.2,-4.7,3.2,1.8,.74],[-2.2,6.2,2.2,1.6,.76],
];
const cases=[
  [-19.8,3.6,2,2.2,1.18],[18.6,8.2,1.8,2,1.18],[4.4,6.2,2.2,1.8,1.18],
  [-12.2,-1.4,2.6,1.8,1.22],[12.4,-1.4,2.6,1.8,1.22],
];
const pumps=[
  [24.695,12.5,1.05,4.44,2.93],[24.245,6.83,1.05,2.94,2.73],
  [24.615,-2.15,1.05,3.41,3.14],[22.74,-15.655,3.77,1.05,2.82],
];
const bridge=[.9,-6.8,8.8,2.32,2.96,2.12];
const piers=[-3.98,5.78].map(x=>[x,-1.68,3.24,3.6,16.8]);
const stairs=[];
for(const side of [-1,1])for(let i=0;i<3;i++){
  stairs.push([bridge[0]+side*(bridge[2]/2+(i+.5)*1.15),bridge[1],1.15,bridge[3],(3-i)*.74]);
}
const spawns=[
  defaultSpawn,
  {x:-10.8,z:24.2,yaw:half},
  {x:-20.6,z:24.2,yaw:0},
  {x:22.4,z:24.0,yaw:0},
  {x:11.4,z:24.0,yaw:half},
  {x:-25.4,z:4.0,yaw:PI},
  {x:-25.4,z:-13.2,yaw:0},
  {x:-25.0,z:-23.6,yaw:PI},
  {x:-1.4,z:-24.2,yaw:half},
  {x:11.4,z:-24.2,yaw:-half},
  {x:24.4,z:-23.6,yaw:PI},
  {x:23.4,z:-1.4,yaw:0},
  {x:21.6,z:12.0,yaw:PI},
  {x:-13.7,z:-4.2,yaw:-half},
  {x:14.35,z:-4.2,yaw:half},
  {x:-3.6,z:10.6,yaw:-half},
];

function layout(hull){
  for(const box of [[0,-26.78,56,.44,3.41],[0,26.8,56,.4,3.41],[-27.77,0,.46,54,3.41],[27.77,0,.46,54,3.41]])
    hull('retaining-wall',box,0x75807d);
  for(const box of halls)hull('generator',box,0x7d8786);
  for(const box of doors)hull('bulkhead',box,iron,'metal');
  for(const box of plinths)hull('buttress',box,0x8e948d);
  for(const box of pumps)hull('pump',box,edge,'metal');
  for(const box of [...steps,...cases])hull('machinery',box,0x606c6d,'metal');
  hull('duct',[-23.7,9.8,2.48,2.76,1.7,1.49],0x516374,'metal');
  for(const x of [-24.86,-22.54])for(const z of [8.58,11.02])hull('duct-leg',[x,z,.16,.21,1.49],edge,'metal');
  for(const box of [bridge,...stairs])hull('tide-platform',box,iron,'metal');
  for(const box of piers)hull('turbine',box,0x81908d);
  hull('turbine',[.9,-1.68,6.52,2.18,15.46,5.67],iron,'metal');
}

function dress(kit){
  kit.k.withArt('machinery',()=>{
    for(const box of plinths)plinth(kit,box,box[0]>0?cyan:amber);
    for(const box of cases)cover(kit,box,cyan);
    for(const box of steps)cover(kit,box,amber,true);
  });
  return buildTurbineHall(kit,{halls,doors,plinths,pumps,bridge,stairs,piers});
}

export function createMap(scene,options){
  return industrialDistrict(scene,options,{name:'Tideworks',bounds,spawns,layout,dress,openAir:false,groundSurface:'wet'});
}
