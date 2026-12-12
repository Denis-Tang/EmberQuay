import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {house,frontage,portal,chapel,bellTower,loggia,streetSign,framedArtwork} from './facades.js';
import {fountain,crateStack,wineBarrels,wineBarrelLayout,cafeTable,terracottaPlanter,oliveTree,cypress,flowerSprays,streetLamp,drainGrate,streetSetts,fishingBoat,cargoCart} from './props.js';

const PI=Math.PI;
const sand=0xc1af93, granite=0x9b9180, rope=0x776750, iron=0x3a3d37;
const setts=[0x998d81,0xa09485,0x948a83,0xa5988a,0x9d8e7d,0xa3988b,0x9c9490,0x998c7e,0xa19484,0xaaa091];
const flags=[0xaea293,0xa3998d,0xb0a598,0x9c9287,0xa59a8e,0xa69a88,0xb3a291];
const docks=[0xa1998a,0xa9a092,0x9f9586,0xaa9d8e,0xa99b89,0xa99e92];

function shape(points, idx) {
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));g.setIndex(idx);
  const out=g.toNonIndexed();out.computeVertexNormals();g.dispose();return out;
}

// Split each field into hand-set polygons. The same seeds are clipped against
// one another, so the joints really meet and continue round every stone.
function pave(kit,rng) {
  kit.withArt('harbor/paving/mortar-bed',()=>kit.box(0,-.536,-.19,78.5,1.012,70.42,0x786c60,'pave'));
  const rects=kit.blocks.filter(b=>b.top>4&&b.bottom===0);
  const covered=(x,z)=>rects.some(b=>x>b.minX+.33&&x<b.maxX-.33&&z>b.minZ+.33&&z<b.maxZ-.33);
  function field(x0,x1,z0,z1,row,width,palette,jitter=.66) {
    const cols=Math.round((x1-x0)/width), rows=Math.round((z1-z0)/row);
    const dx=(x1-x0)/cols, dz=(z1-z0)/rows;
    const sites=Array.from({length:rows*cols},(_,i)=>{
      const x=i%cols,z=Math.floor(i/cols),offset=(z%2-.5)*.40;
      return [x0+(x+.5+offset+(rng()-.5)*jitter)*dx,z0+(z+.5+(rng()-.5)*jitter)*dz];
    });
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++) {
      const a=y*cols+x,[cx,cz]=sites[a];if(covered(cx,cz))continue;
      let poly=[[Math.max(x0,cx-2.3*dx),Math.max(z0,cz-2.3*dz)],[Math.max(x0,cx-2.3*dx),Math.min(z1,cz+2.3*dz)],
        [Math.min(x1,cx+2.3*dx),Math.min(z1,cz+2.3*dz)],[Math.min(x1,cx+2.3*dx),Math.max(z0,cz-2.3*dz)]];
      for(let j=Math.max(y-2,0);j<=Math.min(y+2,rows-1);j++)for(let i=Math.max(x-2,0);i<=Math.min(x+2,cols-1);i++){
        if(i===x&&j===y)continue;
        const [xx,zz]=sites[j*cols+i];const nx=xx-cx,nz=zz-cz,mx=(xx+cx)*.5,mz=(zz+cz)*.5;
        const inside=([px,pz])=>(px-mx)*nx+(pz-mz)*nz;
        let prev=poly.at(-1), pVal=inside(prev), next=[];
        for(const point of poly){
          const val=inside(point);
          if((val>0)!==(pVal>0)){
            const t=pVal/(pVal-val);
            next.push([prev[0]+(point[0]-prev[0])*t,prev[1]+(point[1]-prev[1])*t]);
          }
          if(val<=0)next.push(point);
          prev=point;pVal=val;
        }
        poly=next;
      }
      const c=palette[(rng()*palette.length)|0], peak=-.004+rng()*.012;
      kit.groundStone(cx,cz,poly,c,peak,.015+rng()*.014,rng()*32);
    }
  }
  for(const [id,...args] of [
    ['south-quay',-39.15,39.2,28.16,35.04,.52,.82,docks,.42],
    ['west-lanes',-39.15,-13.08,-35.4,28.16,.35,.54,setts,.53],
    ['chapel-approach',-13.08,17.27,-35.4,-10.48,.33,.59,setts],
    ['vico-del-sale',-13.08,-3.45,-10.48,12.48,.34,.54,setts,.76],
    ['piazza-della-fonte',-3.45,17.27,-10.48,12.48,.52,.73,flags,.77],
    ['market-street',-13.08,17.27,12.48,28.16,.39,.58,setts,.64],
    ['east-lanes',17.27,39.22,-35.4,28.16,.38,.54,setts,.62],
  ])kit.withArt(`harbor/paving/${id}`,()=>field(...args));
  // Decorative changes of coursing frame the piazza and interrupt the trade lane.
  kit.withArt('harbor/paving/piazza-border',()=>{
    for(let x=-3.45;x<17.26;x+=.445)for(const z of [-10.42,12.51]) {
      kit.box(x+.21,.016,z,.414,.063,.327,x%2<1?0xb4a48b:0xa49780,'stone');
    }
    for(let z=-10.16;z<12.22;z+=.47)for(const x of [-3.43,17.29])
      kit.box(x,.016,z,.333,.064,.441,z%2<1?0xa89a87:0xafa28c,'stone');
  });
  kit.withArt('harbor/paving/quay-curb',()=>{
    for(let x=-38.85;x<39;x+=.48)kit.box(x,.024,28.17,.454,.125,.304,(Math.floor(x)%3?0xa59988:0xb8aa98),'stone');
  });
}

function lowWall(k,x,z,length,yaw,height=.77) {
  const f=frontage(k,x,z,yaw);
  f.box(0,height*.48,0,length,height*.96,.43,0xa29682,'stone');
  const layers=Math.round(height/.22);
  for(const side of [-1,1]) for(let j=0;j<layers;j++)for(let u=-length*.5+.25;u<length*.5-.12;u+=.49) {
    const a=u+(j%2)*.10;
    const width=Math.max(.15,Math.min(.48,2*(length*.5-Math.abs(a))));
    f.box(a,(j+.5)*height/layers,side*.224,width,height/layers-.015,.043,flags[(j+Math.round(Math.abs(u)*7))%flags.length]);
  }
  for(let i=0;i<Math.ceil(length/.66);i++) {
    const n=Math.ceil(length/.66);
    f.box((i+.5-n/2)*length/n,height,0,length/n-.014,.132,.61,sand);
  }
  const b=Math.abs(Math.cos(yaw))>.5;k.block(x-(b?length:.54)*.5,x+(b?length:.54)*.5,z-(b?.54:length)*.5,z+(b?.54:length)*.5,height+.075);
}

function seawall(k,x,z,length,yaw) {
  const f=frontage(k,x,z,yaw);
  f.box(0,-.45,.12,length,1.25,.35,granite);
  const r=random(15+(x+z)*71);
  const n=Math.ceil(length/.9);
  for(let i=0;i<n;i++) {
    const p=(i+.5-n/2)*length/n;
    f.box(p,.029,.009,length/n-.016,.137,.435,i%3===2?0xb7a990:0xaa9d89);
    for(let j=0;j<4;j++)f.box(p+(j%2)*.148,-.21-j*.235,.224,(length/n-.03)-(j%2)*.08,.224,.203,flags[(r()*flags.length)|0]);
    if(i%5===0&&i!==n-1){
      f.cyl(p,.195,-1.32,.15,.209,.312,iron,'metal',10);
      f.cyl(p,.34,-1.32,.17,.15,.097,0x5f5a4a,'metal',10);
      f.box(p,.075,-1.32,.48,.117,.47,granite);
    }
  }
  for(let u=-length*.5+.47;u<length*.5-.30;u+=2.4) {
    f.box(u,.423,-.67,.141,.84,.15,iron,'metal');
    f.ball(u,.893,-.667,.112,.055,.112,iron,'metal');
  }
  f.box(0,.805,-.67,length,.068,.102,iron,'metal');
  f.box(0,.414,-.67,length,.036,.071,iron,'metal');
  for(let u=-length*.5+.68;u<length*.5-.29;u+=.325)f.box(u,.59,-.67,.026,.40,.026,iron,'metal');
}

function boundary(k) {
  const n=frontage(k,0,-34.2,0), west=frontage(k,-38.32,-1.3,PI*.5), r=random(111);
  for(const [id,f,len,h] of [['north',n,78,3.67],['west',west,64.9,4.12]])k.withArt(`harbor/boundary/${id}-curtain-wall`,()=>{
    f.box(0,h*.5,-.08,len,h,.44,0xb4a58d,'plaster');
    f.box(0,h+.072,-.03,len+.11,.15,.64,0x9d8772);
    f.box(0,.32,.105,len,.67,.25,0xa69782);
    for(let u=-len*.5+.48;u<len*.5-.24;u+=4.56) {
      f.box(u,h*.49,.19,.522,h*.98,.432,0xbba991);
      f.box(u,h+.08,.166,.70,.228,.55,0xc2b299);
      f.box(u,.21,.16,.72,.42,.62,0xae9d84);
      for(let i=0;i<10;i++){
        const a=u+.35+r()*2.11, y=.41+r()*1.36;
        if(a<len*.5-.17)f.box(a,y,.149,.245+r()*.15,.10+r()*.035,.095,(i%2?0xae9b81:0xa5927d));
      }
    }
  });
  k.block(-39,39,-34.55,-33.95,3.67);
  k.block(-38.63,-38.10,-34,32.1,4.12);
  // Varied closed doors and old shutters give the external wall a scale cue.
  k.withArt('harbor/boundary/north-service-doors',()=>{
    for(let i=0;i<6;i++){
      const u=-34+i*11.6;
      n.box(u,1.08,.176,.93,2.05,.16,0x655a4e,'wood');
      n.box(u,2.16,.20,1.12,.11,.20,sand);
      for(let a=0;a<6;a++)n.box(u+(a-2.5)*.143,1.07,.273,.13,2.02,.035,a%2?0x74685a:0x6c5e50,'wood');
    }
  });
}

function awning(k,x,z,yaw,width,{seed=1,reach=1.54,height=2.91,drop=.43,striped=true}={}) {
  const f=frontage(k,x,z,yaw),r=random(seed),n=Math.ceil(width/(striped?.32:.47));
  const back=.16, lip=back+reach, hem=height-drop;
  for(let i=0;i<n;i++){
    const u=(i-n*.5)*width/n, w=width/n;
    const pts=[],idx=[];
    for(let j=0;j<=5;j++)for(let a=0;a<3;a++){
      const t=j/5, belly=Math.sin(t*PI)*(-.057+(a===1?.036:0));
      pts.push([u+w*a*.5,height-t*drop+belly,back+t*reach]);
    }
    for(let j=0;j<5;j++)for(let a=0;a<2;a++){
      const b=j*3+a;idx.push(b,b+3,b+1,b+1,b+3,b+4,b,b+1,b+3,b+1,b+4,b+3);
    }
    const g=shape(pts,idx), col=striped?(i%2?0x5d766e:0xc0b49a):(r()<.28?0xa48b66:0xaf9872);
    f.geo(g,0,0,0,col,'fabric');g.dispose();
    const fall=striped?.16:.095;
    const drape=shape([[u,hem,lip],[u+w*.5,hem,lip],[u+w,hem,lip],
      [u,hem-fall,lip+.015],[u+w*.5,hem-fall-.043+r()*.019,lip+.041],[u+w,hem-fall,lip+.015]], [0,3,1,1,3,4,1,4,2,2,4,5,0,1,3,1,4,3,1,2,4,2,5,4]);
    f.geo(drape,0,0,0,col,'fabric');drape.dispose();
  }
  for(const s of [-1,1]){
    const u=s*width*.46;
    f.box(u,hem+.119,.113,.107,.333,.11,0x5c564a,'metal');
    f.rod(u,hem+.01,lip,u,height-.026,back,.025,0x61594a);
    f.rod(u,hem+.014,lip*.80,u,hem-.15,.113,.019,0x544e41);
    if(!striped)f.rod(u,hem+.006,lip,u,hem+.006,back,.024,0x595447,'metal',6);
  }
  f.rod(-width*.5,hem,lip-.016,width*.5,hem,lip-.016,.024,0x665a4a);
  f.rod(-width*.5,height,back,width*.5,height,back,.032,0x675a4a);
}

function strings(k, x1,y1,z1,x2,y2,z2,sag,n,light=true) {
  const p=t=>[x1+(x2-x1)*t,y1+(y2-y1)*t-sag*Math.sin(t*PI),z1+(z2-z1)*t];
  for(let i=0;i<n;i++)k.rod(...p(i/n),...p((i+1)/n),light?.0088:.0097,0x4c4a3e,'metal',5);
  if(light)for(let i=1;i<n;i++) {
    const [x,y,z]=p(i/n);
    k.cyl(x,y-.034,z,.024,.021,.068,0x3a3d31,'metal',8);
    k.sphere(x,y-.088,z,.029,.043,.030,0xd3b37e,'emissive',2);
  }
  return p;
}

function laundry(k,xa,ya,za,xb,yb,zb) {
  const p=strings(k,xa,ya,za,xb,yb,zb,.42,15,false);
  for(const [a,w,l,col,wind] of [[.172,.14,.96,0xa16053,.23],[.334,.075,.69,0xd0bd9d,.16],[.43,.18,1.22,0xc7b99f,.29],[.628,.115,.89,0x7e9992,.23],[.765,.051,.52,0xa38c65,.19]]){
    const pts=[],ids=[],N=22,rows=10;
    for(let i=0;i<=N;i++)for(let j=0;j<=rows;j++) {
      const t=i/N,v=j/rows,[x,y,z]=p(a+w*t);
      const fold=.032*Math.sin(t*25+v*2.43)+.022*Math.cos(t*47-v*5.1);
      pts.push([x+(xb-xa)*.002*v,y-l*v+.026*Math.cos(t*16)*v,z+(wind*.53+Math.sin(t*8)*wind*.24+fold)*Math.sin(v*2.03)]);
    }
    for(let i=0;i<N;i++)for(let j=0;j<rows;j++){
      const a=i*(rows+1)+j,b=a+rows+1;ids.push(a,b,a+1,a+1,b,b+1);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));g.setIndex(ids);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,col,'fabric');
    const idx=g.index.array;for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];
    g.computeVertexNormals();k.mesh(g,0,0,.002,1,1,1,0,0,0,col,'fabric');g.dispose();
    for(const n of [a+.005,a+w-.006]){const [x,y,z]=p(n);k.box(x,y+.012,z,.047,.095,.035,0xad8b65,'wood',.08);}
  }
}

function weeds(k,x,z,rng,wide=.23) {
  const count=4+Math.floor(rng()*5), points=[], idx=[];
  for(let i=0;i<count;i++) {
    const u=x+(rng()-.5)*wide,v=z+(rng()-.5)*wide,a=rng()*PI*2,dx=Math.sin(a),dz=Math.cos(a),h=.043+rng()*.106;
    const q=i*4;
    points.push([u+dx*.014,.009,v+dz*.014],[u-dx*.014,.009,v-dz*.014],[u+dz*h*.30,h*.71,v-dx*h*.30],[u+dz*h*.88,h,v-dx*h*.88]);
    idx.push(q,q+1,q+2,q,q+2,q+1,q+1,q+2,q+3,q+1,q+3,q+2);
  }
  const g=shape(points.map(([a,b,c])=>[a-x,b,c-z]),idx);
  k.mesh(g,x,0,z,1,1,1,0,0,0,rng()>.5?0x6f7650:0x65714c,'leaf');g.dispose();
}

function cantinaGate(k) {
  const gate=frontage(k,-9.77,6.50,-PI*.5);
  gate.box(0,1.246,.022,1.59,2.493,.083,0x312a25,'dark');
  gate.box(0,.055,.104,1.99,.104,.394,granite);
  for(const s of [-1,1]) {
    gate.box(s*.905,1.24,.04,.223,2.49,.249,sand);
    gate.box(s*.775,1.246,.143,.047,2.411,.039,iron,'metal');
    gate.box(s*.53,1.211,.074,.35,2.33,.034,0x4c3e2e,'wood');
  }
  gate.box(0,2.495,.09,2.08,.143,.402,sand);
  gate.box(0,2.582,.162,2.23,.065,.334,flags[0]);
  gate.box(0,2.615,.139,2.18,.05,.365,0xa89981);
  for(const s of [-1,1]) {
    gate.tilt(s*.843,2.639,.236,.315,.061,.20,0x776049,'wood',.19);
    gate.box(s*.825,.183,.132,.297,.253,.297,0x9a8c76);
  }
  gate.box(0,.229,.118,1.53,.27,.076,0x4d4233,'wood');
  for(let i=-6;i<=6;i++)gate.box(i*.114,.25,.158,.013,.236,.01,0x62533d,'wood');
  for(const y of [.04,.414,1.269,2.430])gate.box(0,y,.173,1.576,.036,.042,iron,'metal');
  function join(x1,y1,x2,y2) {
    const a=Math.max(-.751,Math.min(.751,x1)),b=Math.max(-.751,Math.min(.751,x2));
    if(a!==b)gate.rod(a,y1+(a-x1)/(x2-x1)*(y2-y1),.181,b,y1+(b-x1)/(x2-x1)*(y2-y1),.181,.011,0x44463e);
  }
  for(let j=-6;j<=5;j++)for(const s of [-1,1])join(j*.269+.04,.419,j*.269+s*1.801+.04,2.420);
  gate.box(0,1.243,.205,.111,.140,.044,0x514b3a,'metal');
  for(const s of [-1,1])gate.box(s*.803,1.422,.204,.111,.068,.034,0x78654c,'metal');
}

function vicoVent(k) {
  const vent=frontage(k,-14.699,5.73,PI*.5);
  vent.box(0,1.366,.025,.614,.409,.054,0x6e6453,'stone');
  vent.box(0,1.352,.059,.513,.322,.044,0x504c40,'dark');
  vent.box(0,1.143,.058,.724,.099,.201,sand);
  vent.box(0,1.584,.065,.721,.102,.182,flags[1]);
  for(const s of [-1,1])vent.box(s*.294,1.36,.064,.093,.374,.167,sand);
  for(let i=0;i<5;i++)vent.tilt(0,1.239+i*.056,.087,.497,.034,.045,0x636053,'metal',-.51);
}

function wallVines(k) {
  const r=random(82), leaves=[0x496341,0x596f44,0x6e7b4a,0x71804d,0x8a8e70];
  const filigree=[[.035,0,0],[.058,.035,.023],[.097,.016,.015],[.057,-.022,.021],[.019,-.028,.007]];
  const g=shape(filigree,[0,1,2,0,2,3,0,3,4,0,2,1,0,3,2,0,4,3]);
  for(const [id,x0,z0,angle,length] of [
    ['vico-east',-9.78,4.91,-PI*.5,3.25],['vico-west',-14.69,4.39,PI*.5,2.34],
    ['chapel-approach',20.23,-14.36,0,2.50],['east-piazza',21.33,-4.20,-PI*.5,2.68],
  ])k.withArt(`harbor/detail/${id}-wall-vine`,()=>{
    const f=frontage(k,x0,z0,angle);
    for(let j=0;j<5;j++) {
      const uu=(r()-.5)*.51, h=length*(.71+r()*.30),phase=r()*PI*2;
      const p=t=>[uu+.19*Math.sin(phase+t*7.4)*t+.09*t,t*h,.105+.04*Math.sin(t*PI)];
      for(let i=0;i<22;i++)f.rod(...p(i/22),...p((i+1)/22),.007,0x574d32,'wood',5);
      for(let i=0;i<51;i++){
        const t=.04+r()*.96,[u,y,v]=p(t), a=u+(r()-.5)*(.43-.21*t), b=v+r()*.11;
        const size=.74+r()*1.07;
        k.mesh(g,f.px(a,b),y+(r()-.5)*.18,f.pz(a,b),size,size,size,(r()-.5)*1.2,angle+(r()-.5)*2.27,r()*PI*2,leaves[(r()*leaves.length)|0],'leaf');
      }
    }
  });
  g.dispose();
}

function vicoGutter(k) {
  const segment=[[-12.55,9.9],[-12.53,7.83],[-12.4,5.05],[-12.32,2.63],[-12.12,-.53]];
  for(let n=0;n<segment.length-1;n++){
    const [x,z]=segment[n],[tx,tz]=segment[n+1];const step=Math.ceil(Math.hypot(x-tx,z-tz)/.336);
    for(let j=0;j<step;j++){
      const t=(j+.5)/step,xx=x+(tx-x)*t,zz=z+(tz-z)*t;
      k.box(xx+.106,-.004,zz,.126,.029,.309,0x958b7e,'pave');
      k.box(xx-.104,-.004,zz,.125,.027,.312,flags[(j+n)%flags.length],'pave');
      k.box(xx,-.007,zz,.076,.021,.330,0x6d665a,'pave');
    }
  }
}

function lightStrings(scene,k) {
  const positions=[];
  for(const [i,[site,z]] of [['north',2.86],['north-inner',3.61],['south-inner',4.47],['south',5.01]].entries()) {
    const n=i%2?10:9;
    const p=k.withArt(`harbor/detail/vico-low-light-string-${site}`,
      ()=>strings(k,-14.55,3.79+i*.058,z,-10.04,3.93-i*.037,z+(i%2?.49:-.25),.30,n));
    for(let j=1;j<n;j++){
      const [x,y,z]=p(j/n);positions.push(x,y-.087,z-.008);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const mat=new T.ShaderMaterial({name:'Warm bulbs / tiny optical halo',transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(114./max(1.,-eye.z),2.,28.);
    }`,
    fragmentShader:`void main(){
      vec2 q=(gl_PointCoord-.5)*2.;float r=dot(q,q);
      float flare=exp(-r*4.15)*(1.-smoothstep(.22,1.,r));
      gl_FragColor=vec4(vec3(1.48,1.05,.61),flare*.70);
      #include <colorspace_fragment>
    }`});
  // The opaque strings and bulbs live in k.world. This additive Points pass
  // intentionally remains an unregistered, named diagnostic exclusion.
  const glow=new T.Points(g,mat);glow.name='Vico / additive bulb halos';glow.renderOrder=3;scene.add(glow);
  // Keep the visible bulbs, but don't wash the vaulted soffit with two
  // overlapping amber pools. The weaker exit fill leaves daylight dominant.
  const lantern=new T.PointLight(0xffcc97,4.2,4.2,2);lantern.position.set(-12.37,3.17,2.81);scene.add(lantern);
  const bounce=new T.PointLight(0xffe3be,2.35,3.55,2);bounce.position.set(-12.49,3.12,5.17);scene.add(bounce);
}

// Shallow, fitted drainage setts. Like the original paving joints these are
// at floor level; they do not become invisible steps or change firing lanes.
function marketRunoff(k) {
  const rng=random(127);
  const line=t=>[-1.45+(18.47-t)*.122+.12*Math.sin((t-18.47)*.72),t];
  k.withArt('harbor/paving/market-runoff',()=>{
    for(let z=13.07;z<23.26;) {
      const end=z+.22+rng()*.24, [x0,z0]=line(z), [x1,z1]=line(end);
      if(end<18.19||z>18.75) {
        const cz=(z0+z1)*.5, cx=(x0+x1)*.5;
        k.groundStone(cx,cz,[[x0-.067,z0],[x1-.068,z1],[x1+.068,z1],[x0+.063,z0]],0x746f63,.013,.009,rng()*21);
        for(const s of [-1,1]){
          const edge=.174+rng()*.08, col=flags[(rng()*flags.length)|0];
          const a=s<0?-edge:.059, b=s<0?-.060:edge;
          k.groundStone(cx+(a+b)*.5,cz,[[x0+a,z0-.004],[x1+a+s*.016,z1+.008],[x1+b,z1],[x0+b,z0]],col,.021,.010,rng()*22);
        }
      }
      z=end;
    }
  });
  // Apron at the chapel wall: pieced sides and low thresholds, open to the court.
  k.withArt('harbor/paving/chapel-apron',()=>{
    for(let row=0;row<2;row++)for(let j=0;j<14;j++){
      const x=10.82+j*.649+(row?.17:0), z=-13.18+row*.32+rng()*.043;
      const dx=.29+rng()*.03, dz=.128+rng()*.019, tilt=(rng()-.5)*.077;
      k.groundStone(x,z,[[x-dx,z-dz],[x-dx+.014,z+dz],[x+dx,z+dz+tilt],[x+dx-.012,z-dz+tilt]],flags[(j+row*3)%flags.length],.018,.012,rng()*17);
    }
  });
}

function cypressCourt(k,x,z) {
  const radius=1.055,r=random(9189);
  k.cyl(x,.078,z,radius*.91,radius,.153,0x887965,'stone',16,PI/16);
  k.cyl(x,.164,z,radius*.80,radius*.81,.118,0x6e6451,'wood',25);
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    k.box(x+radius*.915*Math.sin(a),.176,z+radius*.915*Math.cos(a),.359,.181,.242,flags[i%flags.length],'stone',a);
  }
  for(let i=0;i<29;i++){
    const a=i*2.39996, rad=.60+r()*.201, xx=x+rad*Math.sin(a),zz=z+rad*Math.cos(a);
    flowerSprays(k,xx,.223,zz,{yaw:a,width:.105+r()*.031,depth:.084,height:.12+r()*.117,seed:916+i*1371});
  }
  cypress(k,x,z,{scale:1.50,seed:99});
  k.block(x-1.05,x+1.05,z-1.05,z+1.05,.269);
  k.block(x-.208,x+.209,z-.208,z+.207,2.1);
}

function harborDetails(k) {
  for(const [id,x,z,spin] of [
    ['south-boat',-8.52,33.24,.17],['southwest',-21.76,32.86,2.8],['south-center',4.6,32.56,2.0],
    ['south-east-end',31.3,32.82,5.6],['east-boat',37.61,17.25,.86],
  ])k.withArt(`harbor/detail/${id}-rope-coil`,()=>{
    const f=frontage(k,x,z,spin);
    const p=t=>[Math.cos(t*PI*2)*(.39-t*.020)+t*.033,.044+Math.sin(t*13)*.006+t*.006,Math.sin(t*PI*2)*(.32-t*.013)];
    for(let j=0;j<91;j++)f.rod(...p(j/22),...p((j+1)/22),.016,0x8f7c60,'wood',6);
    const last=p(91/22);
    f.rod(...last,.285,.04,.11,.016,0x98866a,'wood',6);
    f.rod(.285,.04,.11,.529,.021,.224,.016,0x8b785c,'wood',6);
  });
}

function cover(k) {
  const prop=(id,build)=>k.withArt(`harbor/prop/${id}`,build);
  function bbox(x,z,w,d,h){k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h);}
  prop('piazza-fountain',()=>fountain(k,6.3,1.1));bbox(6.3,1.1,3.78,3.78,.77);bbox(6.30,1.1,.75,.88,2.76);
  prop('piazza-handcart',()=>cargoCart(k,-1.13,4.30,{yaw:.22,seed:39}));
  bbox(-1.14,4.26,2.18,1.88,.67);bbox(-1.17,4.33,1.47,1.41,1.26);bbox(-.84,5.56,1.11,1.14,.46);
  for(const [id,x,z,scale,seed] of [
    ['piazza',11.94,4.87,.90,18],['west-lane',-29.0,-5.0,1.03,27],
    ['west-quay',-24.47,29.43,1.1,24],['east-lane',31.82,7.75,.91,14],
  ]){prop(`${id}-olive`,()=>oliveTree(k,x,z,{scale,seed}));bbox(x,z,1.04*scale,1.04*scale,.70);}
  prop('chapel-east-cypress',()=>cypress(k,20.64,-12.81,{scale:1.16,seed:17}));bbox(20.64,-12.81,.62,.62,1.6);
  prop('bell-tower-cypress',()=>cypress(k,5.76,-18.12,{scale:.86,seed:77}));bbox(5.76,-18.12,.55,.56,1.6);
  prop('salt-loggia-tree-bed',()=>cypressCourt(k,2.83,-11.52));
  prop('northwest-cypress',()=>cypress(k,-27.2,-29.88,{scale:1.26,seed:91,detail:.59}));
  prop('northeast-cypress',()=>cypress(k,32.15,-30.20,{scale:1.02,seed:37,detail:.59}));
  prop('western-piazza-parapet',()=>lowWall(k,-.45,-7.1,3.23,0,.91));
  prop('chapel-court-parapet',()=>lowWall(k,18.3,-9.35,3.8,0,.43));
  prop('east-lane-parapet',()=>lowWall(k,33.0,-4.88,4.05,PI*.5,1.02));
  for(const [id,x,z,level,yaw,seed] of [
    ['market-street',3.98,15.76,2,.12,93],['piazza',14.9,9.7,2,-.09,83],['vico-north',-7.6,-5.01,3,.17,15],['east-arch',29.5,-13.6,2,1.37,61],
    ['west-lane',-28.63,1.83,1,.22,9],['northwest-lane',-31.75,-23.61,2,-.45,58],['chapel-approach',-3.29,-24.77,2,.72,19],['east-quay',25.15,25.09,1,.40,31],
  ]) {
    prop(`${id}-crates`,()=>crateStack(k,x,z,{level,yaw,seed}));
    bbox(x,z,Math.abs(Math.cos(yaw))*1.41+Math.abs(Math.sin(yaw))*.99,Math.abs(Math.sin(yaw))*1.41+Math.abs(Math.cos(yaw))*.99,[0,.80,1.41,1.93][level]);
  }
  for(const [id,x,z,yaw,seed] of [
    ['vico-west',-13.97,7.85,PI*.5,56],['vico-south',-8.36,11.34,PI*.5,87],['emporio',7.52,20.8,PI*.5,54],
    ['chapel-east',22.43,-7.81,.15,32],['west-quay',-23.15,28.07,.09,53],
  ]) {
    prop(`${id}-barrels`,()=>wineBarrels(k,x,z,{yaw,seed}));
    for(const b of wineBarrelLayout(x,z,yaw))bbox(b.x,b.z,2*b.radius,2*b.radius,b.top);
  }
  for(const [id,x,z,scale,seed,flowers=true] of [
    ['osteria',-9.0,20.08,1,7],['via-del-faro',-9.4,24.12,.85,8],['vico-south',-4.17,9.31,.93,10],
    ['forno',-15.08,7.68,1.08,5],['chapel-east',18.95,-11.97,1.3,42],['chapel-door',12.43,-12.44,1.05,44],
    ['vico-north',-10.23,-8.31,1.13,11],['chapel-west',9.16,-11.92,1.08,45],['quay-road',5.8,27.97,1.05,13],
    ['east-quay',34.22,19.24,1.11,12],['west-lane',-24.63,-8.12,1.23,20],['emporio-south',6.94,25.25,1.22,61,false],
  ]){prop(`${id}-planter`,()=>terracottaPlanter(k,x,z,{scale,seed,flowers}));bbox(x,z,.57*scale,.57*scale,.53*scale);}
  prop('osteria-north-table',()=>cafeTable(k,-7.63,14.25,{yaw:.4,seed:46}));bbox(-7.63,14.25,1.12,1.15,.92);
  prop('osteria-south-table',()=>cafeTable(k,-8.15,17.07,{yaw:-.39,seed:43,parasol:false}));bbox(-8.15,17.07,1.03,1.03,.90);
  prop('forno-table',()=>cafeTable(k,-17.83,8.02,{yaw:.52,seed:53}));bbox(-17.83,8.02,1.15,1.15,.90);
  for(const [i,[id,x,z]] of [
    ['osteria',-8.85,22.16],['emporio',7.75,17.08],['piazza-south',-3.10,10.75],['chapel-court',15.91,-7.04],
    ['west-lane',-23,-7.32],['east-lane',35.89,2.8],['south-quay',16.80,29.77],['north-lane',-9.3,-24.47],['west-quay',-31.6,26.1],
  ].entries())prop(`${id}-lamp`,()=>streetLamp(k,x,z,{height:2.95+(i%4)*.19,yaw:i*1.4}));
  prop('market-street-drain',()=>drainGrate(k,-1.45,18.47));
  prop('vico-drain',()=>drainGrate(k,-11.3,.13,{yaw:PI*.5}));
  prop('piazza-east-drain',()=>drainGrate(k,16.75,11.07));
  k.withArt('harbor/paving/vico-threshold-setts',()=>streetSetts(k,-12.32,7.2,{length:2.35,seed:15,yaw:PI*.5}));
}

export const defaultSpawn = {x:.1,z:25.7,yaw:-.155};
export const shots = {
  vista: {x:-.70,z:23.15,y:1.61,yaw:-.215,pitch:.072},
  facade: {x:6.7,z:-3.45,y:1.63,yaw:-.257,pitch:.285},
  lane: {x:-12.08,z:10.32,y:1.62,yaw:.035,pitch:.028},
  quay: {x:-14.55,z:30.72,y:1.75,yaw:-2.40,pitch:-.052},
};

export function createMap(scene,options) {
  const k=worldKit(scene,options), bounds={minX:-37.92,maxX:37.66,minZ:-33.74,maxZ:33.78};
  const r=random(47297);
  // IDs identify authored buildings/placements, even when the geometry is
  // later merged with their neighbours. Keep them independent of RNG seeds.
  const buildHouse=(id,...args)=>k.withArt(`harbor/house/${id}`,()=>house(k,...args));
  buildHouse('osteria-del-molo',-14.4,16.6,10.6,9.2,{yaw:PI*.5,wall:0xba9376,shutter:0x59665b,seed:14,sign:['OSTERIA DEL MOLO','CUCINA  ·  DAL  1928','dark'],shop:true});
  buildHouse('via-del-faro-rowhouse',-14.81,24.98,5.95,9.16,{yaw:PI*.5,wall:0xcaaf8e,shutter:0x4f6d72,seed:41,tiers:2,number:true});
  buildHouse('west-market-rowhouse',-21.88,18.48,10.9,5.54,{yaw:-PI*.5,wall:0xb0a18d,shutter:0x586367,seed:92,sideDoor:true});
  buildHouse('west-market-terrace',-29.98,16.25,9.25,8.19,{yaw:-PI*.5,wall:0xb2a28b,shutter:0x666b5d,tiers:1,seed:95,roofType:'terrace'});
  buildHouse('emporio-marino',12.45,21.57,11.6,8.82,{yaw:-PI*.5,wall:0xb2a487,shutter:0x51716b,seed:55,sign:['EMPORIO MARINO','RETI  ·  CORDE  ·  SALE','dark'],shop:true,terrace:true});
  buildHouse('quay-rowhouse',22.18,18.25,9.73,9.91,{wall:0xbda481,shutter:0x66695c,seed:25,sideDoor:true});
  buildHouse('east-quay-terrace',30.0,18.25,5.74,9.57,{wall:0xaa8a72,shutter:0x555f57,seed:30,tiers:1,roofType:'terrace'});
  // Worn render beneath the alley vent and above the piazza-side splash line.
  buildHouse('forno-di-rocca',-19.72,2.67,10.03,8.14,{wall:0xc4ae8a,shutter:0x697986,seed:33,sign:['FORNO DI ROCCA','PANE E FOCACCIA','rust'],shop:true,plasterWear:{1:{id:'forno-vent-spall',u:-2.93,side:-1}}});
  buildHouse('vico-balcony-house',-6.65,5.18,6.22,6.39,{wall:0xbc8d78,shutter:0x687871,seed:24,tiers:2,terrace:true,sideDoor:true,plasterWear:{0:{id:'vico-balcony-spall',u:-1.79,side:1}}});
  buildHouse('northwest-numbered-house',-21.23,-15.18,11.7,12.20,{wall:0xbea382,shutter:0x577071,seed:12,tiers:2,number:true});
  buildHouse('vico-north-rowhouse',-10.98,-15.25,8.42,11.1,{wall:0xc0a685,shutter:0x75694f,seed:45,tiers:2});
  buildHouse('northwest-narrow-house',-28.95,-18.95,6.8,3.82,{yaw:-PI*.5,wall:0xaf8473,shutter:0x576361,seed:13,tiers:1});
  buildHouse('north-chapel-rowhouse',3.59,-29.05,7.08,6.6,{wall:0xad9d80,shutter:0x5e7469,seed:34,tiers:2});
  k.withArt('harbor/landmark/san-vero-chapel',()=>chapel(k,15.35,-19.84,56));
  k.withArt('harbor/landmark/san-vero-bell-tower',()=>bellTower(k,8.55,-18.87,34));
  k.withArt('harbor/landmark/salt-loggia',()=>loggia(k,1.75,-21.90));
  buildHouse('casa-del-sale',25.74,-19.86,9.81,8.64,{wall:0xc4927c,shutter:0x647567,seed:65,shop:'warehouse',sign:['CASA DEL SALE','MAGAZZINO  No.  07','cream']});
  buildHouse('east-piazza-rowhouse',26.16,.94,9.45,10.18,{yaw:-PI*.5,wall:0xbea489,shutter:0x657e78,seed:74,tiers:2,doorColor:0x6e7163});
  k.withArt('harbor/arch/vico-del-sale',()=>portal(k,-12.29,3.96,{span:3.15,total:5.68,wall:0xad9a81,trim:0xc9b89a,depth:1.12,topExtra:.76}));
  k.withArt('harbor/arch/east-lane',()=>portal(k,27.32,-9.62,{span:4.42,total:7.98,wall:0xb2a086,trim:0xc1b296,depth:1.25}));
  // A second layer just behind the arch gives the lane a crooked silhouette.
  k.withArt('harbor/house/vico-bridge-room',()=>{
    const bridge=frontage(k,-12.27,3.83,0);
    bridge.box(0,5.65,0,5.68,1.81,1.88,0xbb9a80,'plaster');
    bridge.box(0,6.59,0,5.90,.18,2.14,sand);
    bridge.box(0,5.62,.975,1.59,.88,.16,0xa59782);
    bridge.box(0,5.61,1.073,1.38,.72,.054,0x4c5757,'dark');
    for(const a of [-.48,0,.48])bridge.box(a,5.61,1.123,.04,.74,.068,0x56676a,'wood');
    bridge.box(0,5.24,1.147,1.71,.136,.36,sand);
    bridge.box(0,5.65,-1.02,5.71,.084,.17,sand);
  });
  k.withArt('harbor/detail/vico-low-light-strings',()=>lightStrings(scene,k));
  k.withArt('harbor/detail/vico-high-light-string',()=>strings(k,-14.57,4.95,.13,-9.66,5.01,5.51,.57,13));
  k.withArt('harbor/detail/market-light-string',()=>strings(k,-9.81,5.78,20.04,8.07,5.24,18.45,1.09,24));
  k.withArt('harbor/detail/market-laundry',()=>laundry(k,-9.76,6.78,15.62,8.08,6.78,15.0));
  k.withArt('harbor/detail/vico-laundry',()=>laundry(k,-14.9,5.5,3.04,-9.51,5.32,1.82));
  k.withArt('harbor/detail/emporio-awning',()=>awning(k,8.04,18.99,-PI*.5,4.42,{seed:15,height:2.78,reach:1.50}));
  k.withArt('harbor/detail/forno-awning',()=>awning(k,-21.97,6.74,0,3.11,{seed:24,height:2.74,drop:.31,reach:1.19,striped:false}));
  k.withArt('harbor/sign/via-del-faro',()=>streetSign(k,-9.80,1.94,25.93,PI*.5,'VIA DEL FARO','PORTO DI ROCCA','cream',1.01,.308));
  k.withArt('harbor/sign/vico-del-sale',()=>streetSign(k,-9.72,2.44,5.57,-PI*.5,'VICO DEL SALE','','cream',1.43,.31));
  k.withArt('harbor/sign/san-vero',()=>streetSign(k,19.58,1.67,-13.87,0,'S. VERO','PIAZZA  DELLA  FONTE','cream',1.11,.37));
  // Decorative facade mounts: leave collision and its DOM-free layout untouched.
  if(options?.batchGeometry!==false){
    k.withArt('harbor/artwork/east-piazza-fresco',()=>framedArtwork(k,21.07,1.90,3.70,-PI*.5,2.24,1.68,'fresco',{style:'stone'}));
    k.withArt('harbor/artwork/vico-cantina',()=>framedArtwork(k,-4.83,1.84,8.375,0,1.05,1.40,'cantina'));
    k.withArt('harbor/artwork/emporio-west',()=>framedArtwork(k,8.04,1.84,26.10,-PI*.5,1.05,1.40,'emporio'));
    k.withArt('harbor/artwork/emporio-south',()=>framedArtwork(k,12.45,1.88,27.37,0,1.14,1.52,'emporio'));
  }
  boundary(k);
  k.withArt('harbor/boundary/south-seawall',()=>seawall(k,0,35.0,78.3,0));
  k.withArt('harbor/boundary/east-seawall',()=>seawall(k,39.10,.21,69.25,PI*.5));
  k.withArt('harbor/boat/south-quay',()=>fishingBoat(k,-6.6,39.95,{yaw:PI*.5,scale:1.16}));
  k.withArt('harbor/boat/east-quay',()=>fishingBoat(k,43.9,14.02,{yaw:0,scale:1.12}));
  k.withArt('harbor/detail/south-mooring-line',()=>k.rod(-8.53,.17,34.14,-8.94,-.54,38.8,.033,rope,'wood'));
  k.withArt('harbor/detail/east-mooring-line',()=>k.rod(39.12,.13,17.23,42.99,-.64,16.35,.027,rope,'wood'));
  cover(k);
  k.withArt('harbor/detail/cantina-gate',()=>cantinaGate(k));
  k.withArt('harbor/sign/cantina-no-07',()=>streetSign(k,-9.86,2.81,6.5,-PI*.5,'CANTINA N. 07','VINO  ·  OLIO','rust',1.43,.39));
  k.withArt('harbor/detail/vico-wall-vent',()=>vicoVent(k));
  wallVines(k);
  k.withArt('harbor/paving/vico-gutter',()=>vicoGutter(k));
  harborDetails(k);
  pave(k,r);marketRunoff(k);
  k.withArt('harbor/detail/street-joint-weeds',()=>{
    for(let j=0;j<100;j++) {
      const x=-36+r()*72,z=-32+r()*65;
      if(k.blocks.some(b=>x>b.minX&&x<b.maxX&&z>b.minZ&&z<b.maxZ))continue;
      if(j%3!==0&&!k.blocks.some(b=>x>b.minX-.53&&x<b.maxX+.53&&z>b.minZ-.53&&z<b.maxZ+.53))continue;
      weeds(k,x,z,r,.31);
    }
  });
  k.withArt('harbor/detail/facade-joint-weeds',()=>{
    for(const [x,z] of [[-9.47,18.28],[-9.53,17.85],[-9.47,17.34],[-14.55,6.91],[7.98,18.52],[8.05,17.83],[11.08,-12.98],[11.47,-13.02],[19.3,-13.85],[-13.77,3.36],[-14.85,4.88],[24.03,-9.03],[-10.07,-9.45]])weeds(k,x,z,r,.29);
  });
  const stat=k.flush();
  const spawnPoints=[defaultSpawn, {x:-33.5,z:7.9,yaw:PI*.68},{x:33.8,z:28.4,yaw:.52},{x:3.61,z:-13.57,yaw:PI*.84},{x:-7.4,z:28.84,yaw:-.23},{x:32.5,z:-25.0,yaw:PI*.90},{x:-32.62,z:-27.32,yaw:-2.7},{x:-23.24,z:-3.7,yaw:-1.59},{x:36.4,z:3.5,yaw:-2.1},{x:9.3,z:-30.1,yaw:-2.75},{x:29.4,z:8.4,yaw:1.41},{x:-30,z:26.4,yaw:-.88}];
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,stat,spawnPoints:spawnPoints.filter(s=>!collision.blocked(s.x,s.z,.4)),...collision};
}
