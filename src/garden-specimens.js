import * as T from 'three';

// Collection companions are planted in mixed groups, not recolours of the
// same inflorescence. All coordinates are local to the inside of a window.
const tau = Math.PI*2;
const pitcher = new T.LatheGeometry([[.01,0],[.48,.04],[.83,.16],[.91,.34],[.73,.56],[.69,.77],[.84,.94],[.88,1],[.69,.98],[.58,.77]]
  .map(([r,y])=>new T.Vector2(r,y)),16);
const lip = new T.TorusGeometry(.86,.14,6,20).rotateX(Math.PI/2);
const skirt = new T.LatheGeometry([[.03,0],[.36,-.12],[.57,-.46],[.68,-.78],[.88,-1],[.75,-.93],[.5,-.64]]
  .map(([r,y])=>new T.Vector2(r,y)),12);
const blade = new T.SphereGeometry(1,10,6);

function orchid({f,leaf,rng,stem,x,y,z,r,dir,rise,reach}) {
  const at = t=>[x+dir*reach*t*t,y+rise*(1.6*t-.65*t*t),z-.07*(1-t)];
  for (let j=1;j<=9;j++) {
    stem(...at((j-1)/9),...at(j/9));
    if (j<4) continue;
    const [u,b,v] = at(j/9), sign = j%2 ? 1 : -1;
    const size = r*(1.36-j*.068)*(.87+rng()*.22), cx = u+sign*size*.68, cy = b+size*.22;
    stem(u,b,v,cx,cy,v+.02);
    const twist = rng()*.74-.37;
    for (let p=0;p<5;p++) {
      const broad = p>=3;
      const a = twist+(broad ? (p===3 ? 1.18 : -1.18) : p*2.094);
      leaf(3,cx,cy,v+.02+(broad ? .012 : 0),size*(broad ? 1.18 : .74),size*(broad ? 1.04 : .91),a,
        size*(broad ? .3 : .13),broad ? 0xffa6cc : 0xe75995,.98);
    }
    leaf(3,cx,cy,v+.045,size*.55,size*.58,Math.PI+twist,size*.28,0xc32d4d,1);
    f.ball(cx,cy,v+.056,size*.135,size*.11,size*.1,0xffb328,'leaf',0);
  }
}

function fuchsia({f,leaf,stem,x,top,z,r,dir,rise,reach}) {
  const at = t=>[x+dir*reach*(t-.32),top-rise*(.23*t+.22*t*t),z-.04*(1-t)];
  stem(...at(0),x-dir*reach*.32,top+.06,z-.04);
  for (let j=1;j<=5;j++) {
    const [u,b,v]=at(j/5), s=r*(.69+.1*(j%3)), neck=b-s*(.72+j%2);
    stem(...at((j-1)/5),u,b,v);
    leaf(2,u,b,v,.95*s,1.9*s,-dir*1.96,.035,0xcef789,.86);
    stem(u,b,v,u,neck,v);
    f.geo(skirt,u,neck,v,0x88319d,'leaf',s,s*1.27,s);
    for (const side of [-1,1]) {
      leaf(3,u,neck,v+.012,s*.65,s*1.42,side*2.12,.046,0xff3962,1.35);
      f.rod(u,neck-s,v,u+side*s*.23,neck-2.05*s,v,.006,0xe27b94,'leaf',4);
      f.ball(u+side*s*.23,neck-2.05*s,v,s*.092,s*.16,s*.092,0xffc88e,'leaf',0);
    }
    f.ball(u,neck,v,s*.34,s*.48,s*.34,0xeb205e,'leaf');
  }
}

function nepenthes({f,leaf,stem,x,y,z,r,dir,rise,reach}) {
  // Tendrils curve down from the ends of leaves to three different traps.
  for (let j=0;j<3;j++) {
    const u=x+dir*reach*(j-.93)*.76, b=y+rise*(j===1 ? .99 : .65+.07*j);
    const s=r*(.63+.08*j), v=z-.02*j;
    stem(x,y,z-.07,u,b,v);
    leaf(2,u,b,v,.98*r,2*r,-dir*1.15,.027,0xb1ef84,1.12);
    const lipY=b-.8*s, cx=u+dir*.77*s;
    stem(u,b,v,cx,lipY,v);
    f.geo(pitcher,cx,lipY-2.95*s,v,j===1 ? 0xc35149 : 0x9db13b,'leaf',s,2.95*s,s);
    f.geo(lip,cx,lipY,v,0xc23242,'leaf',s,s,s);
    f.cyl(cx,lipY-.09*s,v,s*.66,s*.66,.02,0x512033,'leaf',12);
    f.geo(blade,cx-dir*.37*s,lipY+.55*s,v-.48*s,0xe08748,'leaf',.85*s,.12*s,.65*s,-dir*.53);
    for (let a=0;a<4;a++) f.ball(cx+(a%2 ? .31 : -.23)*s,lipY-(.56+a*.46)*s,v+s*.71,s*.12,s*.16,s*.09,0x882e3b,'leaf',0);
  }
}

function fiddlehead({leaf,stem,x,y,z,r,dir,rise,reach}) {
  for (const side of [-1,1]) {
    const u=x+side*reach*.42, b=y+rise*(side===dir ? .92 : .66);
    const at = t=>[x+(u-x)*t*t,y+(b-y)*t,z];
    for (let j=1;j<=6;j++) {
      const pos=at(j/6);
      stem(...at((j-1)/6),...pos,.018);
      if (j<6) leaf(0,...pos,r*1.1,r*(4-j*.38),side*(.92+.1*j),.054,0xc2f593,1.36);
    }
    const coil = t=>[u-side*r*(1-(1-.84*t)*Math.cos(t*tau*1.55)),b+r*(1-.84*t)*Math.sin(t*tau*1.55),z];
    for (let j=0;j<22;j++) stem(...coil(j/22),...coil((j+1)/22),r*(.17-.003*j),0xa2c84a);
  }
}

function paradise({f,leaf,stem,x,y,z,r,dir,rise,reach}) {
  const u=x+dir*reach*.36, b=y+rise*.76;
  stem(x,y,z,u,b,z,.021);
  for (let j=0;j<3;j++) leaf(2,x,y,z-.04,r*1.38,rise*.72,(j-1)*.72,.094,0x8ad5be,1.08);
  f.geo(blade,u,b,z,0x8d374c,'leaf',r*2.52,r*.39,r*.42,.22*dir);
  for (let j=0;j<5;j++) leaf(3,u+dir*r*(j*.25-.67),b,z+.02,.58*r,r*(2.57-.17*j),dir*(j*.29-.52),.04,
    j%2 ? 0xff8108 : 0xffb21b,1.42);
  for (const side of [-1,1]) leaf(3,u,b,z+.045,.4*r,2.17*r,dir*(1.16+side*.12),.037,0x585aff,1.34);
}

function heliconia({f,leaf,stem,x,top,z,r,dir,rise}) {
  const at=t=>[x+dir*r*Math.sin(t*3.8),top+.055-rise*.84*t,z];
  for (let j=1;j<=7;j++) {
    const [u,b,v]=at(j/7), side=j%2 ? -1 : 1, s=r*(1.15-.055*j);
    stem(...at((j-1)/7),u,b,v,.014,0x953e27);
    f.geo(blade,u+side*.76*s,b+.36*s,v,0xe83219,'leaf',s,.4*s,.36*s,side*.55);
    leaf(3,u+side*1.31*s,b+.71*s,v,.42*s,.86*s,side*.57,.036,0xffcd28,1.3);
  }
}

function citrusTree({f,leaf,stem,x,y,z,r,dir,rise,reach,rng},lemon) {
  const fork = [x+dir*reach*.12,y+rise*.41,z-.04];
  stem(x,y,z-.06,...fork,.032,0x694b2d);
  const phase=rng()*tau, count=lemon ? 4 : 6;
  for (let j=0;j<count;j++) {
    const a=phase+j*tau/count, u=fork[0]+reach*(.47+.23*rng())*Math.sin(a);
    const b=y+rise*(.67+.24*Math.cos(a)+.09*rng());
    stem(...fork,u,b,z,.017,0x836037);
    for (const sign of [-1,1]) leaf(2,u,b,z,1.18*r,(1.65+rng())*r,sign*(1.04+.47*Math.sin(a)),.052,0xb6ed79,1.15);
    const s=r*(.58+.27*rng());
    f.ball(u,b-s,z,s*.92,s*(lemon ? 1.29 : .95),s*.86,lemon ? 0xffd636 : 0xff8a15,'leaf');
    if (lemon) f.ball(u,b-s*2.25,z,s*.2,s*.21,s*.2,0xe9b822,'leaf',0);
    if (j%2===0) {
      for (let p=0;p<5;p++) leaf(3,u-r*.72,b,z+.035,r*.29,r*.52,p*tau/5,.026,0xfff7de,1.18);
      f.ball(u-r*.72,b,z+.052,.018,.018,.015,0xffbf39,'leaf',0);
    }
  }
}

function flytrap({f,leaf,stem,x,y,z,r,rise,reach}) {
  // Hinged leaf lobes with a red lining and opposed rows of marginal cilia.
  for (const j of [-1,0,1]) {
    const u=x+j*reach*.62, b=y+rise*(j===0 ? .88 : .58+j*.06), s=r*(j===0 ? 1 : .69);
    stem(x,y,z,u,b,z,.017,0x85a52f);
    leaf(2,x,y,z-.04,s*1.24,(b-y)*.82,.43*j,.035,0xd5f467,1.09);
    for (const side of [-1,1]) {
      const angle=.65*side, c=Math.cos(angle), a=Math.sin(angle);
      const cx=u+side*s*c, cy=b+s*Math.abs(a);
      f.geo(blade,cx,cy,z,0x90b72a,'leaf',s*1.16,s*.54,s*.52,angle);
      f.geo(blade,cx,cy+.09*s,z+.23*s,0xc53242,'leaf',s*.99,s*.39,s*.34,angle);
      for (let k=-2;k<=2;k++) {
        const dx=k*.37*s, dy=s*Math.sqrt(1-(k*.37)**2)*.5;
        const tx=cx+dx*c-dy*a, ty=cy+dx*a+dy*c;
        stem(tx,ty,z,tx-.55*s*a,ty+.55*s*c,z,s*.052,0xe6eb88);
      }
    }
  }
}

function passionflower({f,leaf,stem,x,y,z,r,rise,reach,dir}) {
  const u=x+dir*reach*.17, b=y+rise*.78;
  stem(x,y,z,u,b,z,.012);
  for (let i=0;i<10;i++) {
    const a=i*tau/10;
    leaf(3,u,b,z,.98*r,1.95*r,a,.032,i%2 ? 0xe2baff : 0xfff4ec,1.23);
    leaf(3,u,b,z+.041,.45*r,1.34*r,a+.18,.024,0x783db4,1.16);
  }
  f.ball(u,b,z+.057,.48*r,.48*r,.27*r,0x56276a,'leaf');
  for (let i=0;i<5;i++) {
    const a=i*tau/5;
    f.ball(u+Math.sin(a)*.46*r,b+Math.cos(a)*.46*r,z+.09,.15*r,.15*r,.12*r,0xfcd457,'leaf',0);
  }
}

function bromeliad({leaf,stem,x,y,z,r,rise}) {
  stem(x,y,z,x,y+rise*.84,z,.017);
  for (let i=0;i<7;i++) {
    const t=i/6, b=y+rise*(.16+.64*t);
    for (const side of [-1,1]) {
      leaf(3,x,b,z+t*.064,r*(1.19-.51*t),r*(3.6-2.23*t),side*(1.34-.91*t),.046,
        [0x488075,0x8cbd62,0xc63a39,0xf23528,0xff6721,0xff912b,0xffca32][i],1.04);
    }
  }
}

const collections = {
  ORCHIDS:[['Phalaenopsis',orchid],['Fuchsia',fuchsia],['Passiflora',passionflower]],
  FERNS:[['Nepenthes',nepenthes],['Nephrolepis',fiddlehead],['Dionaea',flytrap]],
  PALMS:[['Strelitzia',paradise],['Heliconia',heliconia],['Bromelia',bromeliad]],
  CITRUS:[['Citrus sinensis',p=>citrusTree(p,false)],['Citrus limon',p=>citrusTree(p,true)]],
};

export function specimens(f,key,leaf,rng,w,lo,h,depth) {
  const variants=collections[key], n=Math.max(1,Math.ceil(w/1.64));
  const first=Math.abs(Math.round(f.x*3+f.z*7))%variants.length;
  const featured = variants[(first+Math.floor(n/2))%variants.length][0];
  const stem=(x,y,z,u,b,v,r=.009,color=0x77904c)=>f.rod(x,y,z,u,b,v,r,color,'leaf',5);
  for (let i=0;i<n;i++) {
    const cell=w/n, x=cell*(i+.5-n/2)+cell*(rng()-.5)*.14;
    const dir=x>0 ? -1 : 1, rise=h*(.68+.16*rng());
    const r=Math.min(.194,h*.109,depth*.28,cell*.142);
    const [,draw]=variants[(i+first)%variants.length];
    draw({f,leaf,rng,stem,x,y:lo+.05,z:-depth*.38,r,dir,rise,top:lo+h-.05,reach:Math.min(cell*.49,rise*.61)});
  }
  return featured;
}
