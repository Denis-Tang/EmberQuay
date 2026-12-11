import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';
import {finishPavement} from './cyber-pavement.js';
import {populateMetropolis} from './cyber-metropolis.js';
import {ink,coloredBoxes,signPainter,casework,cargo,shutters,storefront,lamp} from './cyber-props.js';
import {hall,skyline,solid,way} from './cyber-architecture.js';

const PI=Math.PI, half=PI*.5;
const bounds={minX:-28,maxX:28,minZ:-27,maxZ:27};
const amber=0xbc9057, mint=0x699f9d, rose=0xb37d87;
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

function ground(k){
  const r=random(60832);
  k.withArt('paving-bed',()=>k.box(0,-.183,0,61,.35,59,0x515b66,'pave'));
  const tile=[0x636b70,0x687179,0x626d74,0x70777a,0x67737a,0x69747a];
  for(let iz=0;iz<23;iz++)for(let ix=0;ix<23;ix++){
    const x=(ix-11)*2.50,z=(iz-11)*2.46,h=.016+r()*.008;
    if((x>-16&&x<-6&&z>4.7&&z<14)||(x>7&&x<14&&z>4.7&&z<16)||(x>-17&&x<-9&&z>-19&&z<-8)||(x>10&&x<16&&z>-20&&z<-8))continue;
    k.withArt(`paver-${ix}-${iz}`,()=>{
      k.box(x,-h*.5+.004,z,2.48,h,2.44,tile[(r()*tile.length)|0],'pave');
      if(r()<.16)k.box(x-.89,.006,z-.66,.19,.012,.26,0x4c5d64,'pave');
    });
  }
  for(const [id,x,z0,z1,c] of [['freight-outer-lane',-25.0,-23,22,amber],['freight-inner-lane',-18.1,-24,1.5,amber],['concourse-lane',4.95,7,25,mint],['market-inner-lane',17.85,-24,23,rose],['market-outer-lane',24.58,-23,18,rose]])k.withArt(id,()=>{
    k.box(x,.011,(z0+z1)*.5,.078,.012,z1-z0,c,'pave');
    for(let z=z0+.3;z<z1-.2;z+=1.12)k.box(x+.22,.011,z,.092,.012,.57,c,'pave');
  });
  for(const [id,z] of [['north-crossing',-21.8],['south-crossing',18.55]])k.withArt(id,()=>{
    for(let i=0;i<12;i++)k.box((i-5.5)*.66,.013,z,.36,.009,1.33,0x9ba7a3,'pave');
  });
  for(const [id,x,z,a] of [['freight-mid',-21.65,1.6,0],['freight-apron',-20.4,-21.1,0],['market-south',16.8,12,half],['market-north',19.35,-11.3,half],['clock-east',4.9,-4.9,0],['pump-east',-5.85,7.1,0],['link-north',-3.62,-15.8,0]])k.withArt(`drain-${id}`,()=>{
    const f=frontage(k,x,z,a);
    f.box(0,.007,0,.53,.024,1.41,ink.frame,'pave');
    for(let i=0;i<14;i++)f.box(0,.023,(i-6.5)*.094,.467,.013,.035,0x6b7d82,'metal');
  });
}

function utilityPerimeter(k,glow,signs){
  const perimeter=[['north',0,-26.80,0,56],['south',0,26.94,PI,56],['freight',-27.8,0,half,53.8],['market',27.8,0,-half,53.8]];
  for(const [id,x,z,yaw,len] of perimeter)k.withArt(`floodwall-${id}`,()=>{
    const f=frontage(k,x,z,yaw), lateral=id==='freight'||id==='market';
    // Low, quieter coats give silhouettes a backing without neutralizing the
    // spill from street lights. Market panels read as warm enamel, freight as zinc.
    const coat=id==='market'?0x787875:id==='freight'?0x707779:0x656a79;
    const panels=id==='market'?[0x88827c,0x817d79]:id==='freight'?[0x7d8987,0x788183]:[0x6b7c83,0x6e7380];
    f.box(0,1.66,-.16,len,3.32,.80,coat);
    f.box(0,.26,.23,len,.52,.14,lateral?0x687471:0x68747a);
    f.box(0,3.31,.13,len,.18,.33,0x8b929b,'metal');
    f.box(0,2.21,.28,len,.069,.06,lateral?0x7b8283:0x7e8a90,'metal');
    for(let u=-len*.5+.65,j=0;u<len*.5-.3;u+=3.06,j++)k.withArt(`${id}-bay-${j}`,()=>{
      f.box(u,1.71,.189,.207,3.41,.21,lateral?0x7e8584:0x82898d,'metal');
      f.box(u+1.49,1.30,.255,2.65,1.45,.059,panels[j%3===0?0:1],'metal');
      if(j%2===0)f.box(u+1.5,2.66,.253,1.79,.34,.066,0x5d6b76,'metal');
      if(j%4===2)glow.add(f.px(u+.15,.306),2.64,f.pz(u+.15,.306),.19,.094,.057,0xd8c5ac,yaw);
    });
  });
  k.block(-28,28,-27,-26.56,3.41);k.block(-28,28,26.60,27,3.41);
  k.block(-28,-27.54,-27,27,3.41);k.block(27.54,28,-27,27,3.41);
  k.withArt('north-lock',()=>{
    const f=frontage(k,1.24,-26.55,0);
    shutters(f,0,7.21,3.23,0x596d78);way(k,signs,f,0,3.53,.31,5.80,.74,'NORTH LOCK','03:20  ·  SERVICE SHUTTLE','#a7cfda');
  });
  k.withArt('south-gate',()=>{
    const f=frontage(k,1.44,26.57,PI);
    shutters(f,0,6.65,3.21,0x657786);way(k,signs,f,0,3.57,.26,5.38,.64,'SOUTH GATE','NIGHT TIDE  /  TRANSIT AUTHORITY','#b4dfd3');
  });
}

function condenser(k,glow,signs){
  const x=-.86,z=-2.78;
  // The clock's iris is the luminous landmark. At pedestrian height, the
  // lower machine and coping are neutral enough to separate boots and torsos.
  solid(k,x,z,4.56,2.76,1.06,0x7f8988);
  k.box(x,.957,z,4.60,.159,2.79,0x8d9691,'metal');
  solid(k,x,z,1.47,1.21,4.40,0x707c7a,'metal');
  for(const s of [-1,1]){
    k.box(x+s*1.33,1.35,z,.35,.76,1.61,0x78796f,'metal');
    k.rod(x+s*1.58,1.09,z+.33,x+s*2.37,4.73,z-.01,.125,0x849695,'metal',10);
    k.rod(x+s*1.47,1.09,z-.30,x+s*2.31,4.48,z-.20,.111,0x53666c,'metal',10);
    k.box(x+s*1.82,.583,z+1.407,.337,.42,.073,0x5f7477,'metal');
    glow.add(x+s*1.83,.62,z+1.453,.23,.07,.024,0x91e2d4);
  }
  const y=6.12;
  for(const [rad,tube,d,co] of [[2.70,.265,0,0x647c87],[2.68,.14,.257,0x8caaa7],[2.47,.095,.32,0x536d76],[2.34,.085,-.285,0x91a3a3],[1.99,.072,.216,0x87a6aa],[.91,.102,.23,0x899592]]){
    const g=new T.TorusGeometry(rad,tube,8,48);
    k.mesh(g,x,y,z+d,1,1,1,0,0,0,co,'metal');g.dispose();
  }
  for(let i=0;i<36;i++){
    const a=i*PI/18, xx=Math.cos(a),yy=Math.sin(a);
    k.box(x+xx*2.53,y+yy*2.53,z+.173,.21,.31,.37,i%3===0?0xbb9b73:0x657b82,'metal');
    if(i%4!==1)glow.add(x+xx*2.625,y+yy*2.625,z+.393,.087,.103,.067,i%6===0?0xffca88:0x83eedc);
    if(i%3===0){
      k.rod(x+xx*.86,y+yy*.86,z+.10,x+Math.cos(a+.41)*2.24,y+Math.sin(a+.41)*2.24,z+.12,.069,0x6c8790,'metal');
      k.rod(x+xx*1.94,y+yy*1.94,z-.23,x+Math.cos(a-.32)*2.46,y+Math.sin(a-.32)*2.46,z-.13,.039,0x85a1a6,'metal');
    }
  }
  const f=frontage(k,x,z,0);
  for(const yaw of [0,PI]){
    const side=frontage(k,x,z,yaw);
    way(k,signs,side,0,.54,1.411,2.42,.49,'NIGHT TIDE','夜汐枢纽  /  TIDAL EXCHANGE','#99decf');
  }
  // A transit clock reads from either approach. The bronze minute hand and
  // counterweight are the only warm parts on its green-patinated open face.
  for(const side of [f,frontage(k,x,z,PI)]){
    const face=(u,h,v,a,b,c)=>glow.add(side.px(u,v),h,side.pz(u,v),a,b,.035,c,side.angle);
    side.box(0,2.34,.634,1.26,2.27,.12,0x455657,'metal');
    for(const yy of [1.38,3.31])side.box(0,yy,.713,1.14,.052,.055,0x849593,'metal');
    signs.put(side,0,2.54,.703,1.10,.68,'03 : 20','LAST SERVICE','#aadfd3',{panel:'#183a42'});
    for(let i=0;i<3;i++)face(-.40+i*.18,1.62,.718,.088,.035,0xefbc85);
    for(let i=0;i<12;i++){
      const a=PI*i/6,u=Math.sin(a),v=Math.cos(a);side.rod(u*2.04,y+v*2.04,.45,u*2.29,y+v*2.29,.45,i%3===0?.044:.024,0xb5c9bd,'metal',8);
    }
    side.rod(-.38,y+.14,.48,1.60,y-.78,.48,.071,0xdbc48e,'metal',8);side.rod(-.22,y-.19,.52,-.95,y+1.24,.52,.10,0xd3e0ca,'metal',8);
    side.ball(0,y,.56,.19,.19,.10,0xb78c5b,'metal',2);face(0,y,.677,.063,.063,0xfedaba);
  }
  // The lower end of the sculpture reads as machinery; the iris is above reachable eye height.
  k.block(x-2.38,x+2.38,z-.48,z+.48,3.88,3.14);
}

function bridge(k,glow,signs){
  const x=.50,z=-9.95,w=19,d=2.48;
  solid(k,x,z,w,d,6.81,0x546674,'metal',4.24);
  k.box(x,4.45,z,w+.08,.48,d+.19,0x83949a,'metal');
  k.box(x,6.80,z,w+.20,.22,d+.24,0x8b9c9c,'metal');
  for(const yaw of [0,PI]){
    const f=frontage(k,x,z,yaw);
    f.box(0,5.57,1.249,w,1.82,.092,0x627d88,'glass');
    f.box(0,4.76,1.31,w,.118,.095,ink.frame,'metal');
    f.box(0,6.46,1.30,w,.141,.108,ink.frame,'metal');
    glow.add(x,4.746,f.pz(0,1.367),w-.23,.046,.046,0x8abfbf);
    for(let i=0;i<13;i++){
      const u=(i-6)*1.435;
      f.box(u,5.60,1.32,.142,1.79,.127,ink.edge,'metal');
      if(i%2===0)f.rod(u-.63,4.89,1.361,u+.57,6.36,1.361,.029,0x849ba0,'metal');
      if(i%5===1)f.box(u+.32,5.40,1.304,.24,1.13,.04,0x51646b,'metal');
      // Back-lit passenger bays in the upper concourse. The sill cuts the
      // silhouettes at different heights; this is not a solid glowing ribbon.
      if(i===1||i===2||i===7||i===9||i===10){
        const col=i===7?0x858b9e:i===2?0xa6ab97:0x8daba9;
        glow.add(f.px(u+.61,1.306),5.70,f.pz(u+.61,1.306),1.03,1.19,.035,col,yaw);
        f.box(u+.60,5.14,1.35,1.04,.125,.062,0x697775,'metal');
        f.box(u+.58,6.27,1.336,1.06,.045,.048,0xa6b29e,'metal');
        if(i!==2){const xp=u+(i===7?.43:.67);f.ball(xp,5.81,1.343,.105,.127,.035,0x424e51,'metal',1);f.ball(xp,5.47,1.342,.175,.257,.036,0x48565a,'metal',1);}
      }
    }
    const u=yaw===0?4.77:-3.62;
    f.box(u,5.42,1.43,6.73,1.79,.169,0x546574,'metal');
    way(k,signs,f,u,5.41,1.535,6.56,1.53,'TIDE LINK','NT / 02  ·  NETWORK','#addfce',{panel:'#304753',diagram:true});
    for(const s of [-1,1])f.box(u+s*3.37,5.39,1.53,.097,1.64,.13,s<0?0xaca084:0x9d7c8a,'metal');
  }
  for(const u of [-6,-3,0,3,6])glow.add(x+u,4.224,z,.19,.047,1.74,0xd6ede0);
}

function freight(k,glow,signs){
  k.withArt('cargo-nt-018',()=>cargo(k,-24.45,-13.54,2.47,5.62,2.55,0x63827c,'NT 018',signs));
  k.withArt('cargo-nt-026',()=>cargo(k,-21.95,-19.2,2.40,5.76,2.60,0x7f755e,'NT 026',signs));
  k.withArt('cargo-nt-049',()=>cargo(k,-18.88,-5.06,2.57,4.91,2.48,0x777185,'NT 049',signs));
  k.withArt('cargo-nt-071',()=>cargo(k,-24.98,20.87,2.62,5.92,2.63,0x628780,'NT 071',signs));
  k.withArt('case-svc-07',()=>casework(k,-19.7,11.4,1.49,1.22,.68,0x8b795e,'SVC 07',signs));
  k.withArt('case-svc-12',()=>casework(k,-25.3,-.66,1.76,1.34,1.18,0x929271,'SVC 12',signs));
  k.withArt('case-freight-inner',()=>casework(k,-17.38,1.73,1.03,1.06,.86,0x838376,'',signs));
  k.withArt('pipe-gantry',()=>pipeGantry(k));
  k.withArt('loading-apron',()=>loadingApron(k,glow,signs));
}

function pipeGantry(k){
  const {x,z,bottom,top}=testSites.lowCeiling;
  solid(k,x,z,2.48,2.76,top,0x667678,'metal',bottom);
  for(const s of [-1,1])for(const t of [-1,1])solid(k,x+s*1.16,z+t*1.22,.16,.21,bottom,0x778689,'metal');
  for(const s of [-1,1]){
    const f=frontage(k,x,z,s===1?0:PI);
    f.box(0,1.60,1.39,2.51,.22,.075,0x8c8067,'metal');
    for(let j=0;j<7;j++)f.tilt((j-3)*.319,1.60,1.431,.067,.202,.014,amber,'metal',0,-.38);
  }
  k.rod(x-1.08,1.77,z-1.28,x-1.08,1.77,z+1.29,.076,0x82918e,'metal',10);
  k.rod(x-.80,1.77,z-1.28,x-.80,1.77,z+1.29,.064,0x8f9c99,'metal',10);
}

function loadingApron(k,glow,signs){
  // Jumpable staging on the inner side, leading up to the high loading deck.
  k.withArt('apron-staging-case',()=>casework(k,-18.0,-22.75,1.25,1.31,.52,0x88917a,'',signs));
  k.withArt('apron-staging-step',()=>solid(k,-16.58,-23.35,1.63,2.56,1.04,0x717d78,'metal'));
  k.withArt('apron-deck',()=>{
    solid(k,-14.30,-23.52,3.04,2.92,1.56,0x687477,'metal');
    k.box(-14.30,1.56,-24.87,3,.08,.211,amber,'metal');
  });
  const dock=frontage(k,-20.0,-24.43,0);
  for(const u of [-4.98,4.98]){
    dock.box(u,2.65,0,.38,5.30,.42,ink.frame,'metal');
    k.block(dock.px(u,0)-.19,dock.px(u,0)+.19,-24.64,-24.22,5.3);
  }
  dock.box(0,5.13,0,10.17,.42,.45,0x887d6c,'metal');
  k.block(-25.10,-14.90,-24.66,-24.21,5.35,4.92);
  way(k,signs,dock,0,4.68,.224,6.08,.80,'FREIGHT  /  01','AMBER ROUTE  ·  BAY CLEARANCE','#ffd396');
  glow.add(-20,4.883,-24.36,8,.081,.13,0xe7ba80);
}

function market(k,glow,signs){
  const stands=[
    ['kelp-and-koji',24.80,12.5,-half,['KELP & KOJI','HOT STALL 07  /  18:00–04:00',0x9f666d,0xebb4b0,'#f4b4b8','KELP SOUP','soup']],
    ['lantern-buns',24.35,6.83,-half,['LANTERN BUNS','STEAM KITCHEN  /  WARM COUNTER',0x77617d,0xeeb897,'#f1c49c','MISO BUNS','bakery']],
    ['after-rain',24.72,-2.15,-half,['AFTER RAIN','TEA SERVICE  /  REPAIR BENCH',0x816d86,0x88bbbf,'#b9dfd5','CITRUS TEA','tea']],
    ['third-shift',22.74,-15.55,PI,['THIRD SHIFT','NOODLES  /  TAKE OUT',0x976e76,0xeeb8a0,'#f1c49c','UDON 23','udon']],
  ];
  stands.forEach(([id,x,z,a,style],i)=>k.withArt(`stall-${id}`,()=>storefront(k,glow,signs,x,z,a,style,1502+i)));
  k.withArt('market-south-case',()=>casework(k,20.2,3.38,1.11,1.09,.66,0x8f7380,'',signs));
  k.withArt('market-inner-case',()=>casework(k,18.55,-6.51,1.25,1.54,1.26,0x79737d,'',signs));
  k.withArt('market-outer-case',()=>casework(k,24.74,-9.33,1.56,1.22,.91,0x936f79,'',signs));
  for(const [id,z] of [['south',16.85],['north',-6.85]])k.withArt(`market-${id}-gantry`,()=>{
    const f=frontage(k,25.05,z,0);
    for(const yaw of [0,PI])way(k,signs,frontage(k,25.05,z,yaw),0,3.40,.209,3.02,.63,'NIGHT MARKET','ROSE ROUTE  /  03','#f3bac1',{arrow:yaw===0?'left':'right',panel:'#453847'});
    for(const s of [-1,1])solid(k,25.05+s*1.41,z,.14,.20,3.42,ink.edge,'metal');
    f.box(0,3.41,0,3.13,.14,.34,ink.frame,'metal');
  });
}

function routeSigns(k,glow,signs){
  for(const [id,x,z] of [['freight-entrance',-17.23,18.1],['concourse-entry',7.07,19.36],['lock-approach',-7.45,-17.94],['platform-apron',16.55,-22.63],['freight-mid',-24.57,-9.25],['market-entry',19.49,16.92],['clock-east',6.83,-2.21],['pump-north',-6.34,2.09]]){
    k.withArt(`lamp-${id}`,()=>lamp(k,glow,x,z,x<0?half:-half));
  }
  k.withArt('south-concourse-gantry',()=>concourseGantry(k,glow,signs));
  for(const [id,x,z,yaw,title,sub,tint] of [['freight',-17.05,-8.25,-half,'FREIGHT','01  /  SOUTH APRON','#f6d08e'],['market',16.52,-10.77,half,'MARKET','03  /  NIGHT SERVICE','#f6b6bd'],['exchange',6.88,5.86,-half,'TIDE EXCHANGE','02  /  PUBLIC CONCOURSE','#9cdfd5']]){
    k.withArt(`marker-${id}`,()=>way(k,signs,frontage(k,x,z,yaw),0,2.5,.065,3.06,.58,title,sub,tint));
  }
}

function concourseGantry(k,glow,signs){
  const p=frontage(k,.85,17.7,0);
  p.box(0,4.18,0,8.98,.12,.28,ink.frame,'metal');
  k.block(-3.64,5.34,17.56,17.84,4.29,4.08);
  for(const s of [-1,1])solid(k,.85+s*4.43,17.7,.19,.26,4.24,ink.edge,'metal');
  way(k,signs,p,-3.21,3.92,.171,1.93,.42,'01  /  DOCK','CARGO WALK','#ffc47b',{arrow:'left'});
  way(k,signs,p,3.22,3.92,.171,1.93,.42,'03  /  MARKET','LATE COUNTER','#ffabbf',{arrow:'right'});
  for(const u of [-.78,0,.78])glow.add(p.px(u,.16),4.11,p.pz(u,.16),.32,.037,.069,0x8bdac9);
}

export function createMap(scene,options){
  const k=worldKit(scene,options);k.world.name='Night Tide / district';
  const glow=coloredBoxes(k.world,'Night Tide / practical fixtures',1.32),signs=signPainter(k.world,k.paintTexture);
  const extras=k.withArt('remote-skyline',()=>skyline(k));
  k.withArt('street-paving',()=>ground(k));
  k.withArt('utility-perimeter',()=>utilityPerimeter(k,glow,signs));
  // These staggered blocks separate the three lanes. Gaps at both ends and
  // between the blocks give the plaza two lateral routes on level ground.
  k.withArt('hall-pump-service',()=>hall(k,glow,signs,-16,-6,3.7,15.3,7.49,0x78868c,0x697a80,half,'PUMP SERVICE','TRANSFER  /  AUTHORIZED CREW','#c6d5d3'));
  k.withArt('hall-freight-control',()=>hall(k,glow,signs,-17,-9,-20.4,-6.45,10.10,0x7b8687,0x897e6a,-half,'FREIGHT CONTROL','01  /  AMBER CORRIDOR','#f5d5a2'));
  k.withArt('hall-night-service',()=>hall(k,glow,signs,7,14.4,3.85,17.02,8.95,0x807c8a,0x786d80,half,'NIGHT SERVICE','STORES  /  AFTER HOURS','#f3bbc6'));
  k.withArt('hall-platform-02',()=>hall(k,glow,signs,10,16.5,-20.9,-6.39,12.17,0x75838d,0x797982,half,'PLATFORM 02','SERVICE ENTRANCE','#badfdc'));
  k.withArt('freight',()=>freight(k,glow,signs));
  k.withArt('market',()=>market(k,glow,signs));
  k.withArt('concourse-clock',()=>condenser(k,glow,signs));
  k.withArt('tide-link-bridge',()=>bridge(k,glow,signs));
  k.withArt('route-fixtures',()=>routeSigns(k,glow,signs));
  k.withArt('exchange-west-case',()=>casework(k,-6.11,-4.76,1.42,1.34,.89,0x70898b,'',signs));
  k.withArt('link-north-case',()=>casework(k,5.75,-13.16,1.37,1.18,1.08,0x738796,'',signs));
  k.withArt('exchange-south-case',()=>casework(k,3.54,5.53,1.29,1.21,.66,0x768c88,'',signs));
  k.withArt('market-entry-case',()=>casework(k,19.45,20.17,1.42,1.65,.92,0x93818a,'',signs));
  for(const [c,n,r,x,y,z] of [[0xffa14e,61,12,23.15,4.0,10.3],[0xff637f,35,9,23.2,3.17,-1.9],[0x52f2ed,61,13,-.85,5.2,-.15],[0xffb264,52,12,-21.9,4.6,-8.65],[0x38cce8,52,12,-9.55,4.54,16.45],[0xe44b9a,58,13,7.15,4.9,15.7]]){
    const light=new T.PointLight(c,n,r,2);light.position.set(x,y,z);k.world.add(light);
  }
  // Custom metropolis batches attach their own submission ranges inside this scope.
  k.withArt('metropolis',()=>extras.push(...populateMetropolis(k,glow,signs)));
  extras.push(glow.flush(),signs.flush());
  const stat=k.flush();finishPavement(k.world);for(const s of extras){stat.batches+=s.batches;stat.triangles+=s.triangles;}
  const candidates=[defaultSpawn,{x:-2.46,z:22.3,yaw:-.12},{x:-20.7,z:24.2,yaw:.12},{x:22.5,z:23.1,yaw:.42},
    {x:-24.85,z:3.71,yaw:-.72},{x:21.95,z:.85,yaw:2.51},{x:-23.85,z:-23.21,yaw:3.10},{x:21.09,z:-22.91,yaw:2.84},
    {x:6.7,z:-23.5,yaw:2.86},{x:-4.44,z:-20.1,yaw:-2.81},{x:8.0,z:1.05,yaw:.98},{x:-11.26,z:-2.78,yaw:2.12}];
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,stat,spawnPoints:candidates.filter(s=>!collision.blocked(s.x,s.z,.44)),...collision};
}
