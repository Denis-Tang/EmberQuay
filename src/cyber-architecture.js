import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';
import {ink,coloredBoxes,shutters,venetians} from './cyber-props.js';

const PI=Math.PI, half=PI*.5;

export function way(k,signs,f,u,y,v,w,h,title,sub,tint,opts){
  f.box(u,y,v-.005,w+.11,h+.09,.11,ink.frame,'metal');
  signs.put(f,u,y,v+.062,w,h,title,sub,tint,opts);
}

export function solid(k,x,z,w,d,h,c,m='stone',bottom=0){
  k.box(x,(h+bottom)*.5,z,w,h-bottom,d,c,m);
  k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h,bottom,m);
}

function pad(f,u,y,v,width,depth){
  f.box(u,y,v,width,.16,depth,0x747c7d,'metal');
  f.box(u,y+.015,v+depth*.5,width+.028,.11,.081,0xa7a59a,'metal');
  f.rod(u-width*.45,y+.10,v+depth*.44,u-width*.45,y-.55,v-depth*.32,.041,ink.frame,'metal');
  f.rod(u+width*.45,y+.10,v+depth*.44,u+width*.45,y-.55,v-depth*.32,.041,ink.frame,'metal');
  for(const offset of [-.5,-.22,.22,.5])f.box(u+offset*width,y+.43,v+depth*.49,.04,.70,.044,0x7d8a86,'metal');
  for(const a of [.28,.78])f.box(u,y+a,v+depth*.535,width+.064,.044,.044,0x9ba6a4,'metal');
}

function fan(f,u,y,v,c){
  f.box(u,y,v,1.01,1.03,.49,0x616d70,'metal');
  f.box(u,y,v+.275,.88,.90,.100,0x81908e,'metal');
  f.geo(fanRing,u,y,v+.356,0x465957,'metal');
  f.geo(fanDisc,u,y,v+.337,0x3a454a,'metal');
  for(let i=0;i<5;i++){
    const a=i*PI*.4;
    f.tilt(u+Math.cos(a)*.119,y+Math.sin(a)*.119,v+.358,.285,.088,.014,c,'metal',0,a-.51);
  }
  for(let j=-3;j<=3;j++)f.box(u,y+j*.076,v+.396,.537,.015,.017,0x899493,'metal');
  f.box(u+.31,y-.34,v+.335,.127,.06,.020,0xa3967f,'metal');
}
const fanRing=new T.TorusGeometry(.328,.036,6,24);
const fanDisc=new T.CircleGeometry(.318,24);

function conduit(f,route,r,c,strap=0x809192){
  for(let j=1;j<route.length;j++){
    f.rod(...route[j-1],...route[j],r,c,'metal',8);
    if(j<route.length-1)f.ball(...route[j],r+.010,r+.010,r+.010,c,'metal',1);
    const [x,y,z]=route[j], [a,b,d]=route[j-1];
    const sr=Math.max(r*1.38,r+.013);
    for(const t of [.18,.72]){
      const u=T.MathUtils.lerp(a,x,t), v=T.MathUtils.lerp(b,y,t), w=T.MathUtils.lerp(d,z,t);
      f.rod(u-(x-a)*.013,v-(y-b)*.013,w-(z-d)*.013,u+(x-a)*.013,v+(y-b)*.013,w+(z-d)*.013,sr,strap,'metal',8);
    }
  }
}

function mechanicalBay(f,glow,signs,k,len,live,tint){
  const h=3.37,a=len*.22,y=4.225;
  f.box(a,3.40,.115,len*.49,3.14,.23,0x667579,'metal');
  f.box(a,3.40,.230,len*.45,2.96,.080,0x505f65,'metal');
  pad(f,a,h,.49,len*.47,.76);
  for(const x of [-.26,.25])fan(f,a+x*len*.38,y,.47,0x758b88);
  for(const [i,c] of [0x9a7c58,0x7c8d87,0x587a79].entries()){
    const u=-len*.46+i*.244,v=.412+i*.065,b=3.45+i*.25;
    conduit(f,[[u,.99,v],[u,b-.13,v],[u+.13,b,v],[len*.43,b,v],[len*.46,b+.14,v],[len*.46,5.3+i*.21,v]],i===0?.061:.039,c);
    f.box(u,.89,v,.17,.29,.16,ink.frame,'metal');
  }
  f.box(-len*.37,2.71,.32,.41,.55,.312,0x879799,'metal');
  glow.add(f.px(-len*.37,.489),2.83,f.pz(-len*.37,.489),.25,.081,.029,tint,f.angle);
  if(live){
    way(k,signs,f,a,2.50,.316,2.53,.46,'PUMP BUS','01  /  TIDAL RETURN','#e5bb81',{panel:'#47504d'});
    const pts=[f.px(a-len*.24,.10),f.px(a+len*.24,.90)], zs=[f.pz(a-len*.24,.10),f.pz(a+len*.24,.90)];
    k.block(Math.min(...pts),Math.max(...pts),Math.min(...zs),Math.max(...zs),4.17,3.27);
  }
}

function glazing(f,u,y,w,h,frame=0x78868c,glass=0x617c85){
  f.box(u,y,.086,w+.096,h+.116,.177,frame,'metal');
  f.box(u,y,.183,w,h,.032,glass,'glass');
  f.box(u,y-h*.5+.02,.220,w+.126,.078,.160,0x889498,'metal');
}

function northlight(f,u,y,n,w,lit,glow){
  glazing(f,u,y,w,1.60,0x667984,0x64858f);
  for(let i=0;i<n;i++){
    const a=u+((i+.5)/n-.5)*w;
    f.box(a,y,.232,.088,1.62,.106,0x93a0a0,'metal');
    if(i%3===1&&lit)glow.add(f.px(a+.18,.212),y+.53,f.pz(a+.18,.212),.28,.035,.016,lit,f.angle);
  }
}

export function hall(k,glow,signs,x0,x1,z0,z1,h,coat,trim,side,title,sub,tint){
  const x=(x0+x1)*.5,z=(z0+z1)*.5,w=x1-x0,d=z1-z0;
  const style=title==='PUMP SERVICE'?'pump':title==='NIGHT SERVICE'?'market':title==='PLATFORM 02'?'station':'freight';
  const cap=h-(style==='station'?2.63:1.78);
  solid(k,x,z,w,d,cap,coat);
  const xUp=x+(style==='market'?.61:-.39),zUp=z+(style==='pump'?.46:-.36);
  const wUp=w-1.62,dUp=d-(style==='freight'?3.3:2.4);
  solid(k,xUp,zUp,wUp,dUp,h,style==='market'?0x706e7d:0x71868e,'metal',cap);
  k.box(x,cap+.022,z,w+.23,.125,d+.18,0x889497,'metal');
  k.box(xUp,h+.055,zUp,wUp+.18,.12,dUp+.16,0x84949b,'metal');
  k.box(xUp+wUp*.21,h+.45,zUp-dUp*.26,wUp*.35,.89,dUp*.26,0x5d6d79,'metal');
  for(let j=0;j<4;j++)k.box(xUp+wUp*.21,h+.93,zUp-dUp*.26+(j-1.5)*.19,wUp*.32,.067,.10,0x8e9ca0,'metal');
  for(const s of [-1,1]){
    k.rod(xUp+s*wUp*.37,h,zUp-dUp*.28,xUp+s*wUp*.37,h+.99,zUp-dUp*.28,.062,ink.frame,'metal',8);
    k.cyl(xUp+s*wUp*.37,h+1.01,zUp-dUp*.28,.14,.095,.08,0x8d9997,'metal',8);
  }
  const angles=[['south',0,w,d],['north',PI,w,d],['east',half,d,w],['west',-half,d,w]];
  for(const [face,yaw,len,depth] of angles)k.withArt(`${style}-${face}-facade`,()=>{
    const live=yaw===side, sn=Math.sin(yaw),cs=Math.cos(yaw), f=frontage(k,x+sn*depth*.5,z+cs*depth*.5,yaw);
    const upper=frontage(k,xUp+sn*(Math.abs(sn)>.5?wUp:dUp)*.5,zUp+cs*(Math.abs(cs)>.5?dUp:wUp)*.5,yaw);
    // Keep the darker splash course below body height on the freight-facing wall.
    const freightFoot=style==='freight'&&live;
    f.box(0,freightFoot?.231:.17,.045,len-.74,freightFoot?.462:.34,.09,freightFoot?0x6a7470:0x626d75);
    for(const u of [-len*.5+.19,len*.5-.19]){
      f.box(u,cap*.50,.15,.38,cap,.31,style==='market'?0x9e8088:0x859599,'metal');
      f.box(u,1.32,.32,.052,2.1,.051,style==='market'?0xb28b91:0x869c98,'metal');
    }
    const span=Math.abs(sn)>.5?dUp:wUp;
    if(style==='pump'){
      f.box(-len*.275,cap-.36,.18,len*.31,.55,.37,0x6b797d,'metal');
      for(let u=-len*.405;u<-len*.16;u+=.25)f.box(u,cap-.36,.392,.075,.40,.09,0xa8a89b,'metal');
      if(live||yaw===PI)mechanicalBay(f,glow,signs,k,len,live,0xffc485);
      else for(const u of [-len*.25,len*.26])venetians(f,u,3.42,.093,len*.33,1.35,0x788785);
      for(let u=-span*.39;u<span*.4;u+=.49)upper.box(u,cap+.82,.089,.10,.91,.21,0x8d9b9d,'metal');
    }else if(style==='market'){
      for(const [u,a] of [[-len*.273,.345],[len*.052,.18],[len*.33,.193]]){
        f.box(u,4.57,.19,len*a,2.44,.39,0x7e697a,'metal');
        northlight(f,u,4.83,Math.ceil(len*a*1.45),len*a-.26,0xdeb1bc,glow);
        f.box(u,3.55,.484,len*a+.085,.105,.198,0xa4898d,'metal');
      }
      for(const u of [-span*.25,span*.26])glazing(upper,u,cap+.86,span*.36,.97,0x746979,0x6b7588);
      if(yaw===-half||live){
        for(const [u,y] of [[len*.30,2.68],[len*.41,2.68]])fan(f,u,y,.32,0x8e8187);
        conduit(f,[[-len*.39,1.10,.30],[-len*.39,3.30,.30],[-len*.31,3.49,.30],[len*.44,3.49,.30]],.042,0x856b77);
        conduit(f,[[-len*.35,.98,.37],[-len*.35,3.16,.37],[-len*.25,3.33,.37],[len*.34,3.33,.37]],.030,0xa18a8d);
      }
    }else if(style==='station'){
      for(const [u,a,top] of [[-len*.295,.302,cap-.58],[len*.035,.282,cap-.95],[len*.32,.198,cap-.38]]){
        f.box(u,(top+2.9)*.5,.18,len*a,top-2.9,.36,0x6e858a,'metal');
        f.box(u,(top+3.20)*.5,.371,len*a-.28,top-3.30,.044,0x556f7c,'glass');
        for(let m=u-len*a*.37;m<u+len*a*.4;m+=.43)f.box(m,(top+2.96)*.5,.428,.083,top-3.04,.18,0x9aa4a0,'metal');
        glow.add(f.px(u,.427),top-.41,f.pz(u,.427),len*a*.7,.044,.065,0xb3d3d9,yaw);
      }
      northlight(upper,span*.04,cap+1.06,Math.floor(span*.96),span*.79,0xa7cfcf,glow);
    }else{
      for(const y of [3.42,cap-.88])f.box(0,y,.085,len-.74,.16,.169,0x928776,'metal');
      for(const [u,a,y] of [[-len*.277,.34,4.6],[len*.10,.33,cap-1.62]]){
        f.box(u,y,.18,len*a,1.49,.36,0x647477,'metal');
        venetians(f,u,y,.372,len*a-.29,1.27,0x84908c);
      }
      for(let u=-len*.42;u<=len*.421;u+=len*.105)f.box(u,(cap+3.6)*.5,.133,.108,cap-3.78,.216,0x788282,'metal');
      upper.box(0,cap+.75,.088,span*.82,.91,.176,0x6c797c,'metal');
      for(let u=-span*.37;u<span*.39;u+=.26)upper.box(u,cap+.76,.208,.053,.78,.11,0x858a80,'metal');
    }
    if(live){
      shutters(f,-len*.18,Math.min(3.2,len*.38),2.58,trim);
      way(k,signs,f,-len*.15,2.96,style==='pump'?.300:.187,Math.min(4.4,len*.65),.51,title,sub,tint);
      if(style!=='pump')venetians(f,style==='freight'?-len*.39:len*.28,1.69,.088,Math.min(1.69,len*.23),.82);
    }
  });
}

export function skyline(k){
  const forms=coloredBoxes(k.world,'Night Tide / remote architecture');
  const lines=coloredBoxes(k.world,'Night Tide / layered skyline',.89,new T.PlaneGeometry());
  const r=random(182710);
  const paints=[0x40485f,0x4c5066,0x4c586d,0x584f66,0x414e66,0x53586c];
  const lamps=[0xbfae9b,0xb6cbd4,0x91a6bc,0xce9ca6,0xa4b0b3];
  for(const [id,axis,side,count,back] of [['north','z',-1,19,61],['far-north','z',-1,18,102],['east','x',1,14,58],['west','x',-1,13,57],['south','z',1,17,60]])k.withArt(`skyline-${id}-row`,()=>{
    const distant=back>75;
    for(let i=0;i<count;i++)k.withArt(`skyline-${id}-building-${i}`,()=>{
      const kind=(i*3+(axis==='x'?2:1)+(side===1?2:0))%5;
      const q=(i-(count-1)/2)*(distant?8.1:7.1)+(r()-.5)*3.2;
      const v=side*(back+8*r()),x=axis==='z'?q:v,z=axis==='z'?v:q;
      const w=3.6+r()*4.9,d=3.9+r()*4.8;
      const h=10+r()*21+(i%7===4?12:0)+(distant?17:0),c=paints[i%paints.length], dim=paints[(i+1)%paints.length];
      const yaw=axis==='z'?(side<0?0:PI):(side<0?half:-half);
      const sn=Math.sin(yaw),cs=Math.cos(yaw), face=axis==='z'?w:d, depth=axis==='z'?d:w;
      const slab=(u,y,v,a,b,ink)=>lines.add(x+u*cs+v*sn,y,z-u*sn+v*cs,a,b,1,ink,yaw);
      const mass=(u,y,v,a,b,g,ink)=>forms.add(x+u*cs+v*sn,y,z-u*sn+v*cs,a,b,g,ink,yaw);
      const top=kind===0?h-5.3:kind===1?h-3.25:kind===3?h-8.1:h-1.26;
      mass(0,top*.5-1,0,face,top+2,depth,c);
      mass(kind===1?-face*.17:0,(top+h)*.5,-depth*.072,face*(kind===3?.51:kind===1?.63:.81),h-top,depth*.75,dim);
      if(kind===0){
        for(const s of [-1,1])mass(s*face*.36,h-2.75,0,face*.145,5.5,depth*.64,c);
        mass(0,h+.22,-depth*.072,face*.81,.44,depth*.78,c);
        for(const s of [-1,1])mass(s*face*.27,h+2.15,-depth*.07,.17,3.8,.17,0x636a7f);
      }else if(kind===1){
        mass(-face*.24,h+.95,-depth*.075,face*.36,1.90,depth*.46,c);
        mass(-face*.35,h+2.34,-depth*.08,face*.16,1.14,depth*.21,dim);
      }else if(kind===2){
        mass(face*.22,h+.75,-depth*.19,face*.37,1.5,depth*.25,c);
        mass(face*.25,h+3.10,-depth*.19,.115,4.7,.115,0x657187);
        mass(face*.25,h+5.48,-depth*.19,.18,.18,.16,0xc88e92);
      }else if(kind===3){
        mass(face*.34,top-1.77,0,face*.32,.49,depth*1.16,0x728095);
        mass(-face*.34,top-3.8,0,face*.31,.39,depth*1.15,0x657386);
        for(let y=top+.89;y<h-.24;y+=1.71)slab(0,y,depth*.303+(distant?.22:.12),face*.43,.12,0x93aab2);
      }else{
        mass(-face*.20,h-.36,-depth*.096,face*.25,.81,depth*.92,0x655f76);
        mass(face*.21,h-.36,-depth*.099,face*.25,.81,depth*.92,0x655f76);
      }
      if(!distant){
        const a=depth*.5+.08;
        if(kind!==4)for(let y=4.3;y<top-1;y+=1.48+(kind%2)*.20)slab(0,y,a,face*.984,.073,0x647182);
        else for(let u=-face*.41;u<face*.42;u+=face*.158)slab(u,(top+3)*.5,a,.066,top-3,0x727384);
        if(kind===2||kind===3){
          slab(face*.34,(top+5)*.5,a+.12,.08,top-5,0x82aebd);
          slab(face*.382,(top+7)*.5,a+.16,.030,top-7,0xabb8bf);
        }
      }
      for(const floorOffset of [0,1]){
        const cols=kind===3?4:kind===2?6:kind===4?7:5;
        const ys=distant?2.73:kind===0?1.62:1.44;
        const onFace=depth*.5+(distant?.24:.14);
        const dy=floorOffset*.48;
        for(let y=5+dy;y<top-.65;y+=ys)for(let j=0;j<cols;j++){
          const bright=r();if(bright<(floorOffset===0?.40:.87))continue;
          const u=((j+.5)/cols-.5)*face, c=lamps[(i+j+Math.floor(r()*3))%lamps.length];
          slab(u,y,onFace,face/cols*(kind===4?.58:kind===2?.27:.49),.16+r()*.21,c);
          if(!distant&&floorOffset===0&&r()>.87){
            const flank=j%2?half:-half,sub=depth/cols*(kind===2?.28:.51);
            lines.add(x+cs*Math.sign(j-cols*.5)*(face*.5+.12)+sn*u,y,z-sn*Math.sign(j-cols*.5)*(face*.5+.12)+cs*u,sub,.21,1,c,yaw+flank);
          }
        }
      }
    });
  });
  // Distinct silhouettes between blocks: a radio mast and layered floodwall ventilation towers.
  for(const [id,x,z,h,shape] of [['radio-mast',-15,-57,43,'mast'],['north-stack',33,-51,30,'stack'],['east-stack',47,-8,33,'stack'],['west-stack',-39,-22,24,'stack']])k.withArt(id,()=>{
    const c=0x505d70;
    if(shape==='mast'){
      forms.add(x,h*.5-2,z,4.15,h-5,4.15,c);
      forms.add(x,h-4,z,6.9,2.14,5.8,0x5d6378);
      forms.add(x,h-2.42,z,4.6,1.04,4.4,c);
      for(const q of [-1,1])forms.add(x+q*1.44,h+.10,z,.18,4.8,.19,0x747889);
      forms.add(x,h+2.54,z,.091,6.96,.091,0x788190);
      forms.add(x,h+6.02,z,.13,.15,.14,0xcf9ca3);
    }else{
      forms.add(x,h*.5-1,z,5.72,h+2,5.78,c);
      for(const y of [h*.58,h*.82,h-.8])forms.add(x,y,z,6.31,.39,6.31,0x667383);
      for(const dx of [0,.38,.76])forms.add(x-dx*3.0,h+dx*1.37,z+1.7,.31,2.62+dx*2,.31,0x637186);
    }
  });
  return [forms.flush(),lines.flush()];
}
