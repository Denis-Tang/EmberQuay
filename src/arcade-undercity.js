import {districtEffects} from './arcade-effects.js';
import {random} from './world-kit.js';
import {frontage} from './facades.js';
import {towers} from './cyber-metropolis.js';
import {bar,cable,rail,plinth,iron,recess,edge,zinc,pink,cyan} from './cyber-architecture.js';

const pi=Math.PI, half=pi/2, tau=2*pi;
const point=(f,u,y,v)=>[f.px(u,v),y,f.pz(u,v)];

// The space between the foundations and the distant towers is occupied:
// service stories, bundled drains, external lifts and high voltage feeds.
function skyline(kit,city){
  const {k,glow}=kit,r=random(2774);
  for(const angle of [0,pi,half,-half]){
    const wall=frontage(k,-Math.sin(angle)*30,-Math.cos(angle)*30,angle);
    for(let j=-5;j<=5;j++){
      const far=j%2===1||j%2===-1, u=j*6.7, v=far?-20:-10;
      const x=wall.px(u,v),z=wall.pz(u,v);
      const h=23+r()*46,w=7+r()*5,d=7+r()*6;
      city.shell('tower-'+j,x,z,-1,w,d,h,Math.abs(j)%3,{seed:j+8,cut:.11,tx:far?2.6:0,topD:.94,yaw:angle});
      const f=frontage(k,x,z,angle);
      for(const s of [-1,1]){
        f.box(s*w*.34,h*.46,d*.5,.26,h*.94,.42,0x263849,'metal');
        if(s===1)glow.add(...point(f,s*w*.34,h*.64,d*.5+.24),.114,h*.48,.06,j%3?0x81deff:pink,angle);
      }
      for(let y=8;y<h-1;y+=7.25)f.box(0,y,d*.48,w*.87,.48,.97,0x425068,'metal');
      f.box(0,h,0,w*.69,2.3,d*.58,iron,'metal');
      f.cyl(0,h+2.2,0,.075,.1,5.51,zinc,'metal',6);
      glow.add(x,h+4.98,z,.18,.21,.18,0xff321e);
    }
    for(let j=-3;j<=3;j++){
      const u=j*8.95,h=5.22+Math.floor(r()*4)*2.92;
      const f=frontage(k,wall.px(u,-2.52),wall.pz(u,-2.52),angle);
      f.box(0,h/2,0,8.94,h,7.85,0x434e66);
      const tint=(j%3===0)?pink:j%2?0x7e95ff:cyan;
      for(let y=4.54;y<h-.23;y+=2.92){
        f.box(0,y,4.03,8.7,1.44,.245,iron,'metal');
        for(let i=0;i<8;i++){
          const v=i-3.51;
          if(r()<.54)bar(kit,f,v,y,4.18,.81,.56,r()<.72?0x446381:0xdc9769);
          f.box(v+.48,y,4.12,.092,1.48,.23,edge,'metal');
        }
        f.box(0,y-.78,4.1,9,.27,1.17,edge,'metal');
        if(j%2)bar(kit,f,-1.2,y-.79,4.71,4.9,.064,tint,.09);
      }
      for(const a of [-.35,0,.41])f.cyl(3.6+a,h*.6,4.46,.104,.104,h*.92,iron,'metal',8);
      f.box(-2,h+1.26,2,4.05,2.59,2.7,recess,'metal');
      f.cyl(1.49,h+2.1,1.51,1.13,1.13,4.6,0x4b5465,'metal');
      f.box(1.49,h+4.2,1.51,2.6,.25,2.6,iron,'metal');
    }
    const face=frontage(k,wall.px(0,Math.abs(angle)===half?4:6),wall.pz(0,Math.abs(angle)===half?4:6),angle);
    const span=Math.abs(angle)===half?48:52;
    face.box(0,.38,.041,span,.73,.085,0x333947,'metal');
    face.box(0,3.49,.115,span,.243,.24,iron,'metal');
    for(let u=-span/2+2;u<span/2;u+=4){
      face.box(u,2.1,.026,.19,2.84,.076,iron,'metal');
      face.box(u+1.71,3.03,.06,2.7,.32,.13,0x1c2c3c,'metal');
      const tint=u<0?0xee5780:0x619dc1;
      bar(kit,face,u+1.71,3.03,.141,2.3,.061,tint,.063);
      kit.effects.wash(face,u+1.71,tint);
    }
  }
}

function cooler(kit,f,u,v,face,tint){
  const r=Math.min(.97,.41*face);
  f.rod(u,5.22,v+.31,u,5.22,v+.56,r,edge,'metal',20);
  f.rod(u,5.22,v+.52,u,5.22,v+.58,r*.92,recess,'metal',20);
  for(let i=0;i<9;i++){
    const a=tau*i/9;
    f.tilt(u+r*.53*Math.cos(a),5.22+r*.53*Math.sin(a),v+.599,r*.68,r*.29,.13,0x536371,'metal',.35,a+.31);
  }
  f.rod(u,5.22,v+.55,u,5.22,v+.77,r*.24,iron,'metal',10);
  for(const y of [4.77,5.63])f.rod(u-face*.49,y,v+.83,u+face*.49,y,v+.83,.031,iron);
  bar(kit,f,u,6.34,v+.44,face-.18,.062,tint,.088);
}

function riser(kit,city,box,wings,i){
  const {k,glow,scatter}=kit, [x,z,w,d,h]=box;
  const tint=x<0?pink:cyan;
  const tall=[36,56,52,39][i];
  city.shell('control-bays',x,z,h-.16,w+.31,d+.31,tall,x>0?0:1,{cut:.09,seed:i*3});
  for(const angle of [0,pi,half,-half]){
    const side=Math.abs(angle)===half, span=side?d:w, depth=(side?w:d)*.5;
    const f=frontage(k,x,z,angle), v=depth;
    // A deep service belt bridges the opening. All cabinets sit on solid
    // sections of the wall and stop before either walk-through.
    f.box(0,3.58,v+.34,span+.76,.57,.89,iron,'metal');
    f.box(0,3.36,v+.72,span+.93,.15,.23,edge,'metal');
    bar(kit,f,0,3.51,v+.83,span-.21,.084,tint,.106);
    scatter([point(f,-span*.475,3.57,v+.88),point(f,span*.475,3.57,v+.88)],tint,.28,.048);
    const usable=side&&wings?[-1,1]:[0];
    for(const s of usable){
      const len=s?(span-3.4)*.5:span;
      const u=s*(span-len)*.5;
      f.box(u,.24,v+.033,len,.48,.079,iron,'metal');
      f.box(u,2.84,v+.066,len-.086,.47,.128,0x182631,'metal');
      for(const a of [-1,1]){
        const post=u+(len*.5-.18)*a;
        f.box(post,1.63,v+.038,.26,3.26,.091,edge,'metal');
        f.box(post,1.63,v+.093,.088,3.25,.031,iron,'metal');
      }
      if(len>4.45){
        const dock=u+(i%2?1:-1)*len*.19;
        f.box(dock,1.54,v+.022,len*.43,2.18,.052,iron,'metal');
        for(const a of [-1,1])f.box(dock+a*len*.101,1.54,v+.064,len*.196,2.07,.047,0x435467,'metal');
        f.box(dock,2.76,v+.18,len*.44,.17,.34,edge,'metal');
        bar(kit,f,dock,2.745,v+.36,len*.29,.053,0x9cdad7,.081);
      }
    }
    // Compressor grilles, suspended maintenance galleries and angled
    // structural extrusions form an alternating silhouette above the doors.
    f.box(0,(h+3.82)/2,v+.05,span-.2,h-3.82,.18,recess,'metal');
    const n=Math.floor(span/2.66);
    for(let j=0;j<n;j++){
      const width=(span-.44)/n, u=(j+.5-n/2)*width;
      const face=width-.19;
      f.box(u,5.21,v+.24,face,2.66,.29,0x33394c,'metal');
      f.box(u,5.24,v+.4,face-.25,2.14,.077,iron,'metal');
      f.box(u-width*.49,5.21,v+.29,.11,2.74,.74,edge,'metal');
      const module=(i+j+(side?1:0))%4;
      if(module===1){
        cooler(kit,f,u,v,face,tint);
      }else if(module===3||module===2&&i%2){
        const copper=0xa66b47;
        if(side && ((x<0)===(angle===-half)) && module===3)
          kit.effects.steam(f,u-.159*face,v+.76);
        for(let a=-2;a<=2;a++){
          const p=u+.159*face*a;
          f.cyl(p,5.19,v+.59,.10,.11,2.71,a===-1?copper:0x4c6074,'metal',8);
          for(const y of [4.33,5.97])f.cyl(p,y,v+.59,.14,.14,.17,iron,'metal',8);
        }
        for(const y of [4.11,5.77])f.box(u,y,v+.69,face,.117,.31,edge,'metal');
        f.tilt(u,5.21,v+.89,.143,Math.hypot(2.56,face-.26),.26,iron,'metal',0,Math.atan2(face-.26,2.56));
      }else{
        for(let a=-2;a<=2;a++)f.tilt(u,5.2+a*.347,v+.48,face-.28,.105,.258,edge,'metal',.37);
        if(!module)bar(kit,f,u,6.34,v+.44,face-.18,.083,tint,.104);
      }
    }
    f.box(0,6.74,v+.45,span+.51,.34,1.44,iron,'metal');
    rail(kit,f,span,6.87,v+1.08);
    if(side){
      const a=span*.47;
      if((x<0)===(angle===half))kit.effects.arc(f,a,v+1.25);
      for(const [o,dip,r] of [[0,1.1,.057],[.15,1.94,.034],[.31,1.47,.041]]){
        cable(kit,point(f,-a,6.7,v+.86+o),point(f,a,6.72,v+.79+o),dip,r,0x171725);
      }
      for(const t of [-1,1]){
        f.tilt(t*a,5.19,v+.8,.18,3.12,.26,iron,'metal',.27,t*.06);
        f.box(t*a,6.51,v+.92,.41,.38,.62,0x616579,'metal');
      }
    }
    for(let a=0;a<3;a++)f.cyl(span*.34+a*.21,11.19,v+.39,.082,.082,14.78,edge,'metal',8);
    for(const y of [8.38,14.45,21.66,29.8]){
      f.box(0,y,v+.35,span+.34,.68,1.31,0x374259);
      f.box(0,y+.32,v+.87,span+.43,.16,.52,iron,'metal');
      bar(kit,f,0,y-.221,v+1.06,span*.72,.062,tint,.075);
    }
    const u=-span*.323;
    f.box(u,13.41,v+.87,1.42,11,1.43,iron,'metal');
    for(const s of [-1,1]){
      f.box(u+s*.61,13.41,v+1.74,.24,11.23,.43,edge,'metal');
      bar(kit,f,u+s*.23,13.38,v+1.61,.255,10.53,tint,.18);
    }
    for(let j=-2;j<=2;j++)f.box(u,13.41+j*2.1,v+1.72,1.29,.122,.32,iron,'metal');
    for(const a of [-1,1]){
      const dx=a*span*.4;
      f.tilt(dx,7.87,v+.6,.24,2.48,1.14,0x485169,'metal',.19,a*.19);
    }
  }
  if(wings)for(const s of [-1,1]){
    const f=frontage(k,x,z-s*1.7,s>0?0:pi);
    for(const u of [-w*.34,0,w*.34]){
      f.box(u,2.94,.08,.38,.4,.16,iron,'metal');
      bar(kit,f,u,2.93,.176,.16,.32,0xff914c,.089);
    }
    glow.add(x,3.11,z+s*1.06,w-.06,.085,.11,tint);
  }
}

function skyway(kit,x,z,len,y,angle,tint){
  const {k}=kit,f=frontage(k,x,z,angle);
  f.box(0,y,0,len,1.01,2.31,0x525f6f);
  for(const s of [-1,1]){
    f.box(0,y-.4,s*.96,len,.54,.57,iron,'metal');
    f.box(0,y+.48,s*1.11,len,.25,.34,edge,'metal');
    rail(kit,f,len,y+.55,s*1.13);
    for(let i=-2;i<=2;i++)f.tilt(i*len/5,y,s*1.207,.13,1.2,.16,edge,'metal',0,.51*s);
    for(const u of [-.29,0,.29]){
      const a=u*len;
      f.box(a,y-.1,s*1.15,len*.266,.26,.28,recess,'metal');
      kit.glow.add(...point(f,a,y-.10,s*1.304),len*.228,.104,.048,tint,angle);
    }
    f.rod(-len/2,y-.39,s*1.23,-len/2+2.33,y+.43,s*1.23,.15,edge);
    f.rod(len/2,y-.39,s*1.23,len/2-2.33,y+.43,s*1.23,.15,edge);
  }
  for(let i=-3;i<=3;i++)f.box(i*len/7,y-.61,0,.24,.18,2.21,edge,'metal');
  for(const v of [-.37,.37])f.rod(-len/2,y-.62,v,len/2,y-.62,v,.073,0x846249);
}

function arcStack(kit,box){
  const {k,glow,line,scatter}=kit;
  const [x,z]=box;
  k.withArt('arc-stack',()=>{
    plinth(kit,box,cyan);
    for(const y of [4,4.81,9.49,10.2,13.49,14.14,18,18.7]){
      k.cyl(x,y,z,2.17,2.3,.41,iron,'metal',32);
      k.cyl(x,y+.205,z,2.18,2.18,.123,edge,'metal',32);
    }
    k.cyl(x,11,z,1.69,1.8,14.4,recess,'metal',32);
    for(let i=0;i<16;i++){
      const a=tau*i/16, f=frontage(k,x,z,a);
      f.box(0,11,1.86,.25,13.9,.23,i%4?0x43516c:0x8198a1,'metal');
      for(const y of [4.39,9.84,13.85,18.32])f.box(0,y,2.11,.49,.53,.22,edge,'metal');
    }
    for(const s of [-1,1])for(const q of [-1,1]){
      const px=x+s*1.99,pz=z+q*1.25;
      k.cyl(px,6.67,pz,.227,.27,6.32,iron,'metal',10);
      for(const y of [4.2,7.88,8.19,9.42])k.cyl(px,y,pz,.30,.30,.12,zinc,'metal',10);
    }
    // Strapped power couplings form a silhouette around the clear core.
    for(let j=0;j<8;j++){
      const f=frontage(k,x,z,j*tau/8);
      for(const y of [5.33,8.95]){
        f.box(0,y,2.04,.48,.64,.43,iron,'metal');
        f.box(0,y,2.25,.26,.34,.16,edge,'metal');
      }
      f.cyl(0,7.13,2.12,.114,.114,3.72,iron,'metal',8);
      for(const y of [5.76,6.01,8.28,8.53])f.cyl(0,y,2.12,.163,.163,.11,0x9d6953,'metal',8);
      f.tilt(.35,10.81,2.03,.21,1.58,.26,iron,'metal',0,-.48);
    }
    k.cyl(x,20.02,z,1.31,2.05,2.66,0x5a657d,'metal',32);
    k.cyl(x,25.91,z,.47,.95,10.55,iron,'metal',12);
  });
  k.withArt('power-bus',()=>{
    for(let i=0;i<16;i++){
      const a=tau*(i+.5)/16, f=frontage(k,x,z,a);
      const tint=i<8?cyan:pink;
      bar(kit,f,0,7.18,1.85,i%4===0?.22:.145,4.04,tint,.126);
      bar(kit,f,0,11.81,1.85,.25,2.73,tint,.125);
      if(i%2===0)bar(kit,f,0,15.92,1.86,.15,3.5,tint,.104);
    }
    for(const y of [4.98,9.22,14.45])line(Array.from({length:49},(_,i)=>[x+2.22*Math.sin(i*tau/48),y,z+2.22*Math.cos(i*tau/48)]),y===4.98?0xff825e:cyan,.102,1.66);
    for(const s of [-1,1]){
      scatter([[x+s*.98,5,z+2.1],[x+s*.98,9.4,z+2.1]],s<0?pink:cyan,.58,.14);
      for(let i=0;i<4;i++){
        const start=[x+s*1.22,13.31-i*.3,z-1.2+i*.54],end=[s*8.9,17.55-i*.65,-7.2+i*.67];
        cable(kit,start,end,4.82-i*.33,i===0?.19:.109,iron,i===2?(s<0?pink:cyan):null);
      }
      for(const dy of [0,1.44,1.89])cable(kit,[x+s*.92,18.55+dy,z],[s*10,20.94+dy,11],8.21,.063);
      for(let j=0;j<3;j++){
        const a=j*.34;
        cable(kit,[x+s*1.77,9.82,z+a],[s*8.63,9.24+a,7.83],2.41+a,.102-j*.024,iron);
      }
    }
    glow.add(x,31.27,z,.22,.26,.22,pink);
  });
}

export function insulators([x,z,w,,h]){
  return [-1,0,1].map(t=>[x+t*w*.246,h,z]);
}

export function buildUndercity(kit,blocks,halls,pylons,stack){
  const {k,light,extras}=kit,city=towers(k);
  kit.effects=districtEffects(k.world);
  k.withArt('city',()=>skyline(kit,city));
  blocks.forEach((b,i)=>k.withArt('substation-'+i,()=>riser(kit,city,b,halls[i],i)));
  k.withArt('distribution',()=>{
    for(const box of pylons){
      const [x,z,w,d,h]=box;
      const f=frontage(k,x,z);
      k.box(x,h-.155,z,w+.02,.31,d+.02,iron,'metal');
      for(const [cx] of insulators(box)){
        const u=cx-x;
        f.cyl(u,h+.625,0,.36,.36,1.25,edge,'metal',10);
        for(const dy of [.335,.455,1.085])f.cyl(u,h+dy,0,.421,.421,.068,recess,'metal',10);
        const a=Math.sign(x);
        const target=blocks[(z>0?2:0)+(a>0?1:0)];
        cable(kit,[cx,h+1.22,z],[target[0]+u,9.61+u,target[1]],1.2,.059,iron);
      }
    }
  });
  k.withArt('skyway',()=>{
    skyway(kit,.5,6.48,14.73,9.29,-.18,0xb9eaff);
    skyway(kit,0,-10.15,15.01,15.6,.22,pink);
    for(const s of [-1,1]){
      skyway(kit,s*19.54,1.34,22.97,10.01,half-.06,s<0?cyan:pink);
      for(const h of [6.56,6.73,7])cable(kit,[s*10,h,13],[s*20,h+3.14,6],1.62,.042);
      for(const z of [-8.14,8.29]){
        for(const o of [-.27,0,.48]){
          k.rod(s*10,8.33,z+o,s*30,8.33,z+o,o===.48?.22:.109,iron,'metal',8);
          for(const t of [17.21,22.63,27])k.rod(s*t,8.33,z+o,s*(t+.19),8.33,z+o,o===.48?.27:.15,edge,'metal',8);
        }
        for(const t of [18.54,20.29])k.rod(s*t,8.11,z,s*t,9.53,z,.091,edge,'metal',8);
        k.box(s*19.54,8.07,z,2.71,.14,1.46,iron,'metal');
      }
    }
  });
  arcStack(kit,stack);
  for(const args of [
    [-4.92,4.25,12.94,pink,103,15],[6.37,4.29,9.85,cyan,109,16],
    [-.56,2.49,2.06,0x89bfe8,29,7],[-2.63,5.24,.32,pink,63,11],[1.13,5.71,.22,cyan,78,11],
    [24.03,3.57,8.43,0x72e8ff,102,15],[11.84,2.69,9.97,0xff6426,30,7],[-11,2.57,-10.86,0x399aff,37,7],
    [-19,5.41,1.89,cyan,92,14],[18.81,4.78,-3.5,pink,55,11],
  ])light(...args);
  extras.push(city.flush(),kit.effects.finish());
  return {update:kit.effects.update};
}
