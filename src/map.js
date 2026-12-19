import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {house,frontage,portal,chapel,bellTower,loggia,streetSign,framedArtwork} from './facades.js';
import {fountain,crateStack,wineBarrels,wineBarrelLayout,cafeTable,terracottaPlanter,oliveTree,cypress,flowerSprays,streetLamp,drainGrate,streetSetts,fishingBoat,cargoCart} from './props.js';
import {wallArt} from './wall-art.js';
import {coverAtlas,coverFaces} from './cover-art.js';
import {dressQuay,finishes,tileCourse} from './quay-craft.js';
import {homecoming} from './quay-festival.js';
import {portQuarter} from './quay-quarter.js';

const PI=Math.PI;
const sand=0xc1af93, granite=0x9b9180, rope=0x776750, iron=0x3a3d37;
const setts=[0x998d81,0xa09485,0x948a83,0xa5988a,0x9d8e7d,0xa3988b,0x9c9490,0x998c7e,0xa19484,0xaaa091];
const flags=[0xaea293,0xa3998d,0xb0a598,0x9c9287,0xa59a8e,0xa69a88,0xb3a291];
const docks=[0xa1998a,0xa9a092,0x9f9586,0xaa9d8e,0xa99b89,0xa99e92];

function shape(points,idx){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));g.setIndex(idx);
  const out=g.toNonIndexed();out.computeVertexNormals();g.dispose();return out;
}

// Hand-set Voronoi polygonal flagstones across the tightened 60x55.6 harbor footprint.
function pave(kit,rng){
  kit.withArt('harbor/paving/mortar-bed',()=>kit.box(1,-.536,.8,60.4,1.012,55.8,0x786c60,'pave'));
  const rects=kit.blocks.filter(b=>b.top>4&&b.bottom===0);
  const covered=(x,z)=>rects.some(b=>x>b.minX+.33&&x<b.maxX-.33&&z>b.minZ+.33&&z<b.maxZ-.33);
  function field(x0,x1,z0,z1,row,width,palette,jitter=.64){
    const cols=Math.round((x1-x0)/width), rows=Math.round((z1-z0)/row);
    const dx=(x1-x0)/cols, dz=(z1-z0)/rows;
    const sites=Array.from({length:rows*cols},(_,i)=>{
      const x=i%cols, z=Math.floor(i/cols), offset=(z%2-.5)*.40;
      return [x0+(x+.5+offset+(rng()-.5)*jitter)*dx,z0+(z+.5+(rng()-.5)*jitter)*dz];
    });
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const a=y*cols+x, [cx,cz]=sites[a]; if(covered(cx,cz))continue;
      let poly=[[Math.max(x0,cx-2.3*dx),Math.max(z0,cz-2.3*dz)],[Math.max(x0,cx-2.3*dx),Math.min(z1,cz+2.3*dz)],
        [Math.min(x1,cx+2.3*dx),Math.min(z1,cz+2.3*dz)],[Math.min(x1,cx+2.3*dx),Math.max(z0,cz-2.3*dz)]];
      for(let j=Math.max(y-2,0);j<=Math.min(y+2,rows-1);j++)for(let i=Math.max(x-2,0);i<=Math.min(x+2,cols-1);i++){
        if(i===x&&j===y)continue;
        const [xx,zz]=sites[j*cols+i], nx=xx-cx, nz=zz-cz, mx=(xx+cx)*.5, mz=(zz+cz)*.5;
        const inside=([px,pz])=>(px-mx)*nx+(pz-mz)*nz;
        let prev=poly.at(-1), pVal=inside(prev), next=[];
        for(const point of poly){
          const val=inside(point);
          if((val>0)!==(pVal>0)){
            const t=pVal/(pVal-val);
            next.push([prev[0]+(point[0]-prev[0])*t,prev[1]+(point[1]-prev[1])*t]);
          }
          if(val<=0)next.push(point);
          prev=point; pVal=val;
        }
        poly=next;
      }
      const c=palette[(rng()*palette.length)|0], peak=-.004+rng()*.011;
      kit.groundStone(cx,cz,poly,c,peak,.015+rng()*.013,rng()*32);
    }
  }
  for(const [id,...args] of [
    ['south-quay',-29.0,31.0,21.0,28.8,.78,1.06,docks,.42],
    ['west-lanes',-29.0,-8.5,-27.0,21.0,.62,.84,setts,.55],
    ['north-lanes',-8.5,20.0,-27.0,-9.5,.62,.86,setts,.62],
    ['piazza-della-fonte',-8.5,20.0,-9.5,11.5,.74,.98,flags,.74],
    ['market-street',-8.5,20.0,11.5,21.0,.62,.84,setts,.62],
    ['east-lanes',20.0,31.0,-27.0,21.0,.62,.84,setts,.60],
  ])kit.withArt(`harbor/paving/${id}`,()=>field(...args));
  kit.withArt('harbor/paving/piazza-border',()=>{
    for(let i=0;i<33;i++)for(const z of [-9.4,10.2]){
      const x=-3.12+i*.5115;
      kit.box(x+.24,.014,z,.48,.055,.32,i%2?0xa49780:0xb4a48b,'stone');
    }
    for(let z=-8.98;z<9.8;z+=.52)for(const x of [-2.96,13.6])
      kit.box(x,.014,z,.32,.055,.48,z%2<1?0xa89a87:0xafa28c,'stone');
  });
  kit.withArt('harbor/paving/quay-curb',()=>{
    for(let x=-28.8;x<30.8;x+=.60)kit.box(x,.022,21.0,.56,.095,.28,(Math.floor(x)%3?0xa59988:0xb8aa98),'stone');
  });
}

function lowWall(k,x,z,length,yaw,height=.92){
  const f=frontage(k,x,z,yaw);
  f.box(0,height*.48,0,length,height*.96,.48,0xa29682,'stone');
  const layers=Math.round(height/.24), faceH=height-.065;
  for(const side of [-1,1])for(let j=0;j<layers;j++)for(let u=-length*.5+.26;u<length*.5-.12;u+=.54){
    const a=u+(j%2)*.10, width=Math.max(.16,Math.min(.50,2*(length*.5-Math.abs(a))));
    f.box(a,(j+.5)*faceH/layers,side*.245,width,faceH/layers-.015,.038,flags[(j+Math.round(Math.abs(u)*7))%flags.length]);
  }
  const n=Math.ceil(length/.72);
  for(let i=0;i<n;i++)f.box((i+.5-n/2)*length/n,height,0,length/n-.014,.12,.56,sand);
  const b=Math.abs(Math.cos(yaw))>.5;
  k.block(x-(b?length:.56)*.5,x+(b?length:.56)*.5,z-(b?.56:length)*.5,z+(b?.56:length)*.5,height+.06);
}

function quayShelter(k,atlas,kind,x,z,w,d,h=2.45){
  const [wall,base,coping,corner]=finishes[kind];
  k.box(x,h*.5,z,w,h,d,wall,'plaster');
  k.box(x,.28,z,w+.03,.56,d+.03,base,'stone');
  k.box(x,h-.08,z,w+.06,.18,d+.06,coping,'stone');
  const ph=h-.73;
  for(const sx of [-1,1])for(const sz of [-1,1]){
    k.box(x+sx*(w*.5-.15),.56+ph*.5,z+sz*(d*.5-.15),.34,ph,.34,corner,'stone');
  }
  if(atlas)dressQuay(k,atlas,[x,z,w,d,h],kind);
  k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h);
}

// Dual-approach Mediterranean travertine stone terrace (0 -> 0.74 -> 1.48).
function stoneTerrace(k,atlas,x,z,topW,topD,stepW,stepD){
  const build=(cx,cz,w,d,h)=>{
    k.box(cx,h*.5,cz,w,h,d,x<0?0xaaa997:0xc1997e,'stone');
    k.box(cx,h-.05,cz,w+.03,.12,d+.03,0xdac6a1,'stone');
    k.box(cx,.16,cz,w+.02,.32,d+.02,granite,'stone');
    k.block(cx-w*.5,cx+w*.5,cz-d*.5,cz+d*.5,h);
  };
  build(x,z,topW,topD,1.48);
  if(atlas)coverFaces(k,[x,z,topW,topD,1.48],(f,len)=>tileCourse(atlas,f,len,1.255,x>0));
  k.box(x,1.495,z,topW-.36,.018,topD-.36,flags[2],'pave');
  for(const s of [-1,1])build(x,z+s*(topD*.5+stepD*.5),stepW,stepD,.74);
}

function seawall(k,x,z,length,yaw){
  const f=frontage(k,x,z,yaw);
  f.box(0,-.45,.12,length,1.25,.35,granite);
  const r=random(15+(x+z)*71), n=Math.ceil(length/1.05);
  for(let i=0;i<n;i++){
    const p=(i+.5-n/2)*length/n;
    f.box(p,.029,.009,length/n-.016,.137,.435,i%3===2?0xb7a990:0xaa9d89);
    for(let j=0;j<3;j++)f.box(p+(j%2)*.148,-.24-j*.28,.224,(length/n-.03)-(j%2)*.08,.26,.20,flags[(r()*flags.length)|0]);
    if(i%6===0&&i!==n-1){
      f.cyl(p,.195,-1.15,.15,.209,.312,iron,'metal',10);
      f.cyl(p,.34,-1.15,.17,.15,.097,0x5f5a4a,'metal',10);
      f.box(p,.075,-1.15,.48,.117,.47,granite);
    }
  }
  for(let u=-length*.5+.47;u<length*.5-.30;u+=2.6){
    f.box(u,.423,-.55,.141,.84,.15,iron,'metal');
    f.ball(u,.893,-.547,.112,.055,.112,iron,'metal');
  }
  f.box(0,.805,-.55,length,.068,.102,iron,'metal');
  f.box(0,.414,-.55,length,.036,.071,iron,'metal');
  for(let u=-length*.5+.68;u<length*.5-.29;u+=.45)f.box(u,.59,-.55,.026,.40,.026,iron,'metal');
}

function boundary(k){
  const n=frontage(k,1,-26.75,0), west=frontage(k,-28.75,.8,PI*.5), r=random(111);
  for(const [id,f,len,h] of [['north',n,60.6,3.67],['west',west,56.2,4.12]])k.withArt(`harbor/boundary/${id}-curtain-wall`,()=>{
    f.box(0,h*.5,-.08,len,h,.48,id==='west'?0xd49368:0xc8b696,'plaster');
    f.box(0,h+.072,-.03,len+.11,.15,.64,0x9d8772);
    f.box(0,.32,.105,len+.04,.67,.25,0xa69782);
    for(let u=-len*.5+.60;u<len*.5-.24;u+=4.8){
      f.box(u,h*.49,.16,.50,h*.98,.38,0xbba991);
      f.box(u,h+.08,.15,.66,.22,.50,0xc2b299);
      f.box(u,.21,.14,.68,.42,.56,0xae9d84);
      for(let i=0;i<6;i++){
        const a=u+.35+r()*2.11, y=.41+r()*1.36;
        if(a<len*.5-.17)f.box(a,y,.14,.24+r()*.15,.10+r()*.035,.08,(i%2?0xae9b81:0xa5927d));
      }
    }
  });
  k.block(-29.0,31.0,-27.0,-26.45,3.67);
  k.block(-29.0,-28.45,-27.0,28.6,4.12);
  // Seawall perimeter curbs on South & East waterfronts
  k.block(-29.0,31.0,28.15,28.6,.90);
  k.block(30.55,31.0,-27.0,28.6,.90);
  k.withArt('harbor/boundary/north-service-doors',()=>{
    for(let i=0;i<5;i++){
      const u=-23+i*11.6;
      n.box(u,1.08,.17,.93,2.05,.15,0x655a4e,'wood');
      n.box(u,2.16,.19,1.12,.11,.19,sand);
      for(let a=0;a<6;a++)n.box(u+(a-2.5)*.143,1.07,.25,.13,2.02,.03,a%2?0x74685a:0x6c5e50,'wood');
    }
  });
}

function awning(k,x,z,yaw,width,{seed=1,reach=1.45,height=3.08,drop=.38,striped=true}={}){
  const f=frontage(k,x,z,yaw), r=random(seed), n=Math.ceil(width/(striped?.36:.50));
  const back=.14, lip=back+reach, hem=height-drop;
  for(let i=0;i<n;i++){
    const u=(i-n*.5)*width/n, w=width/n, pts=[], idx=[];
    for(let j=0;j<=4;j++)for(let a=0;a<3;a++){
      const t=j/4, belly=Math.sin(t*PI)*(-.05+(a===1?.03:0));
      pts.push([u+w*a*.5,height-t*drop+belly,back+t*reach]);
    }
    for(let j=0;j<4;j++)for(let a=0;a<2;a++){
      const b=j*3+a; idx.push(b,b+3,b+1,b+1,b+3,b+4,b,b+1,b+3,b+1,b+4,b+3);
    }
    const g=shape(pts,idx), col=striped?(i%2?0x226379:0xe4d5af):(r()<.28?0xbc4933:0xcb5536);
    f.geo(g,0,0,0,col,'fabric'); g.dispose();
  }
  for(const s of [-1,1]){
    const u=s*width*.46;
    f.box(u,hem+.12,.11,.10,.30,.10,0x5c564a,'metal');
    f.rod(u,hem+.01,lip,u,height-.02,back,.024,0x61594a);
  }
  f.rod(-width*.5,hem,lip-.015,width*.5,hem,lip-.015,.024,0x665a4a);
  f.rod(-width*.5,height,back,width*.5,height,back,.030,0x675a4a);
}

function strings(k,x1,y1,z1,x2,y2,z2,sag,n,light=true){
  const p=t=>[x1+(x2-x1)*t,y1+(y2-y1)*t-sag*Math.sin(t*PI),z1+(z2-z1)*t];
  for(let i=0;i<n;i++)k.rod(...p(i/n),...p((i+1)/n),light?.009:.010,0x4c4a3e,'metal',5);
  if(light)for(let i=1;i<n;i++){
    const [x,y,z]=p(i/n);
    k.cyl(x,y-.034,z,.024,.021,.068,0x3a3d31,'metal',8);
    k.sphere(x,y-.088,z,.029,.043,.030,0xd3b37e,'emissive',1);
  }
  return p;
}

function laundry(k,xa,ya,za,xb,yb,zb){
  const p=strings(k,xa,ya,za,xb,yb,zb,.42,12,false);
  for(const [a,w,l,col,wind] of [[.17,.14,.92,0xca5946,.22],[.35,.08,.68,0xf2bf69,.16],[.48,.18,1.15,0xe8dbbc,.26],[.70,.12,.86,0x488e9c,.21]]){
    const pts=[], ids=[], N=10, rows=6;
    for(let i=0;i<=N;i++)for(let j=0;j<=rows;j++){
      const t=i/N, v=j/rows, [x,y,z]=p(a+w*t);
      const fold=.028*Math.sin(t*18+v*2.4);
      pts.push([x+(xb-xa)*.002*v,y-l*v,z+(wind*.5+fold)*Math.sin(v*2.0)]);
    }
    for(let i=0;i<N;i++)for(let j=0;j<rows;j++){
      const c=i*(rows+1)+j, b=c+rows+1; ids.push(c,b,c+1,c+1,b,b+1);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));g.setIndex(ids);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,col,'fabric');
    const idx=g.index.array;for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];
    g.computeVertexNormals();k.mesh(g,0,0,.002,1,1,1,0,0,0,col,'fabric');g.dispose();
  }
}

function lightStrings(scene,k){
  const positions=[];
  for(const [i,[site,z]] of [['north',2.0],['mid',3.0],['south',4.0]].entries()){
    const n=8;
    const p=k.withArt(`harbor/detail/vico-low-light-string-${site}`,
      ()=>strings(k,-12.55,3.85+i*.05,z,-8.45,3.92-i*.03,z+(i%2?.35:-.20),.26,n));
    for(let j=1;j<n;j++){
      const [x,y,z]=p(j/n); positions.push(x,y-.087,z-.008);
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
  const glow=new T.Points(g,mat);glow.name='Vico / additive bulb halos';glow.renderOrder=3;scene.add(glow);
  const lantern=new T.PointLight(0xffcc97,4.2,4.2,2);lantern.position.set(-10.5,3.17,2.4);scene.add(lantern);
  const bounce=new T.PointLight(0xffe3be,2.35,3.55,2);bounce.position.set(-10.5,3.12,4.1);scene.add(bounce);
}

function cypressCourt(k,x,z){
  const radius=1.05, r=random(9189);
  k.cyl(x,.078,z,radius*.91,radius,.153,0x887965,'stone',16,PI/16);
  k.cyl(x,.164,z,radius*.80,radius*.81,.118,0x6e6451,'wood',20);
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    k.box(x+radius*.915*Math.sin(a),.176,z+radius*.915*Math.cos(a),.359,.181,.242,flags[i%flags.length],'stone',a);
  }
  for(let i=0;i<18;i++){
    const a=i*2.39996, rad=.60+r()*.20, xx=x+rad*Math.sin(a), zz=z+rad*Math.cos(a);
    flowerSprays(k,xx,.223,zz,{yaw:a,width:.105+r()*.03,depth:.084,height:.12+r()*.11,seed:916+i*1371});
  }
  cypress(k,x,z,{scale:1.45,seed:99,detail:.7});
  k.block(x-1.05,x+1.05,z-1.05,z+1.05,.269);
  k.block(x-.21,x+.21,z-.21,z+.21,2.1);
}

function harborDetails(k){
  for(const [id,x,z,spin] of [
    ['south-boat',-7.4,26.1,.17],['southwest',-21.0,26.0,2.8],['east-boat',29.6,12.2,.86],
  ])k.withArt(`harbor/detail/${id}-rope-coil`,()=>{
    const f=frontage(k,x,z,spin);
    const p=t=>[Math.cos(t*PI*2)*(.36-t*.018)+t*.03,.04+t*.005,Math.sin(t*PI*2)*(.30-t*.012)];
    for(let j=0;j<55;j++)f.rod(...p(j/18),...p((j+1)/18),.016,0x8f7c60,'wood',5);
  });
}

function cover(k,atlas){
  const prop=(id,build)=>k.withArt(`harbor/prop/${id}`,build);
  function bbox(x,z,w,d,h,surface){k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h,0,surface);}
  // Piazza della Fonte centerpiece
  prop('piazza-fountain',()=>fountain(k,4.2,1.0));bbox(4.2,1.0,3.78,3.78,.77);bbox(4.2,1.0,.75,.88,2.76);
  prop('piazza-handcart',()=>cargoCart(k,-2.2,5.6,{yaw:.22,seed:39}));
  bbox(-2.2,5.56,2.18,1.88,.67,'wood');bbox(-2.22,5.62,1.47,1.41,1.26,'wood');
  // Two iconic Mediterranean olive trees (saves ~150k tris vs four while keeping foliage warmth).
  for(const [id,x,z,scale,seed] of [
    ['piazza',10.2,5.0,.90,18],['west-quay',-21.4,23.2,1.05,24],
  ]){prop(`${id}-olive`,()=>oliveTree(k,x,z,{scale,seed}));bbox(x,z,.96*scale,.96*scale,.70);}
  // Three Mediterranean cypresses (well clear of spawns and AI paths).
  prop('salt-loggia-tree-bed',()=>cypressCourt(k,4.6,-10.8));
  prop('northwest-cypress',()=>cypress(k,-24.2,-25.0,{scale:1.18,seed:91,detail:.58}));bbox(-24.2,-25.0,.56,.56,1.6);
  prop('northeast-cypress',()=>cypress(k,21.0,-25.0,{scale:1.05,seed:37,detail:.58}));bbox(21.0,-25.0,.52,.52,1.6);
  // Three low stone parapets framing Piazza & Chapel forecourt
  prop('western-piazza-parapet',()=>lowWall(k,-.6,-2.8,3.0,0,.92));
  prop('chapel-court-parapet',()=>lowWall(k,9.8,-5.8,3.2,0,.92));
  prop('chapel-forecourt-parapet',()=>lowWall(k,3.4,-7.8,3.0,0,1.08));
  // Tactical stone quay & alley shelters (break perimeter highways & preserve legacy westWall/shotLane/7.94)
  prop('market-street-shelter',()=>quayShelter(k,atlas,'pescheria',-1.6,12.2,3.4,1.6));
  prop('south-west-quay-shelter',()=>quayShelter(k,atlas,'octopus',-11.4,24.2,2.0,3.8));
  prop('south-east-quay-shelter',()=>quayShelter(k,atlas,'regatta',9.14,23.6,2.0,4.0));
  prop('north-west-alley-shelter',()=>quayShelter(k,atlas,'cantina',-11.2,-23.6,2.0,4.0));
  prop('north-east-alley-shelter',()=>quayShelter(k,atlas,'limoni',4.8,-24.0,3.2,1.8));
  // Crate stacks
  for(const [id,x,z,level,yaw,seed] of [
    ['piazza-se',9.8,6.8,2,-.09,83],['vico-north',-12.6,-5.2,2,.14,15],
    ['northwest-lane',-22.6,-20.8,2,-.35,58],['east-quay',17.6,22.8,2,.28,31],
  ]){
    prop(`${id}-crates`,()=>crateStack(k,x,z,{level,yaw,seed}));
    bbox(x,z,Math.abs(Math.cos(yaw))*1.41+Math.abs(Math.sin(yaw))*.99,Math.abs(Math.sin(yaw))*1.41+Math.abs(Math.cos(yaw))*.99,[0,.80,1.41,1.93][level],'wood');
  }
  // Five jumpable wine barrel pairs (exposed approach sides verified in test-harbor-quay-barrel.mjs).
  for(const [id,x,z,yaw,seed] of [
    ['vico-west',-11.8,6.8,PI*.5,56],
    ['vico-south',-6.8,9.4,PI*.5,87],
    ['emporio',5.2,18.2,PI*.5,54],
    ['chapel-east',20.6,-12.4,.15,32],
    ['west-quay',-17.6,23.6,.09,53],
  ]){
    prop(`${id}-barrels`,()=>wineBarrels(k,x,z,{yaw,seed}));
    for(const b of wineBarrelLayout(x,z,yaw))bbox(b.x,b.z,2*b.radius,2*b.radius,b.top,'wood');
  }
  // Four clean corner planters (no concave traps).
  for(const [id,x,z,scale,seed] of [
    ['osteria',-7.6,18.6,1.0,7],['chapel-west',9.6,-9.6,1.05,45],
    ['chapel-east',18.6,-9.6,1.1,42],['emporio-south',6.6,19.8,1.05,61],
  ]){prop(`${id}-planter`,()=>terracottaPlanter(k,x,z,{scale,seed,flowers:true}));bbox(x,z,.57*scale,.57*scale,.53*scale);}
  prop('osteria-table',()=>cafeTable(k,-6.6,15.4,{yaw:.4,seed:46,parasol:false}));bbox(-6.6,15.4,1.03,1.03,.90);
  prop('forno-table',()=>cafeTable(k,-14.6,6.6,{yaw:.52,seed:53,parasol:false}));bbox(-14.6,6.6,1.03,1.03,.90);
  for(const [i,[id,x,z]] of [
    ['osteria',-7.8,20.2],['emporio',6.8,14.8],['piazza-south',-2.8,9.6],
    ['chapel-court',15.6,-6.8],['west-lane',-20.4,-6.8],['south-quay',14.8,25.6],['east-lane',27.4,2.8],
  ].entries())prop(`${id}-lamp`,()=>streetLamp(k,x,z,{height:2.95+(i%3)*.18,yaw:i*1.4}));
  prop('market-street-drain',()=>drainGrate(k,-.4,16.8));
  prop('vico-drain',()=>drainGrate(k,-10.5,.2,{yaw:PI*.5}));
  k.withArt('harbor/paving/vico-threshold-setts',()=>streetSetts(k,-10.5,6.2,{length:2.2,seed:15,yaw:PI*.5}));
}

export const defaultSpawn={x:.2,z:23.0,yaw:0};
export const shots={
  vista:{x:2.2,z:21.6,y:1.78,yaw:.05,pitch:.09},
  facade:{x:4.8,z:-2.6,y:1.72,yaw:-.48,pitch:.24},
  lane:{x:-10.5,z:8.8,y:1.62,yaw:.02,pitch:.04},
  quay:{x:-17.0,z:25.4,y:1.82,yaw:-2.35,pitch:-.04},
};

export function createMap(scene,options){
  const k=worldKit(scene,options), bounds={minX:-29.0,maxX:31.0,minZ:-27.0,maxZ:28.6};
  const atlas=options?.batchGeometry===false?null:coverAtlas(k,'Ember Quay / maiolica & shopfronts');
  const r=random(47297);
  const buildHouse=(id,...args)=>k.withArt(`harbor/house/${id}`,()=>house(k,...args));
  // Ten compact Mediterranean townhouses (4 with shop signs + 2 numbered = 10 applique plates).
  buildHouse('osteria-del-molo',-11.4,15.8,7.8,6.6,{yaw:PI*.5,wall:0xcf6344,shutter:0x285749,seed:14,sign:['OSTERIA DEL MOLO','CUCINA  ·  DAL  1928','dark'],shop:true});
  buildHouse('west-market-terrace',-21.8,16.4,6.8,5.6,{yaw:-PI*.5,wall:0xd68797,shutter:0x435773,tiers:1,seed:95,roofType:'terrace'});
  buildHouse('emporio-marino',10.6,16.4,7.8,7.0,{yaw:-PI*.5,wall:0x41a89e,shutter:0x244967,seed:55,sign:['EMPORIO MARINO','RETI  ·  CORDE  ·  SALE','dark'],shop:true,terrace:true});
  buildHouse('east-quay-rowhouse',21.8,16.2,6.0,7.2,{wall:0xe2b456,shutter:0x246c76,seed:41,tiers:2,number:true});
  buildHouse('forno-di-rocca',-16.2,2.2,7.2,6.2,{wall:0xefa83c,shutter:0x285578,seed:33,sign:['FORNO DI ROCCA','PANE E FOCACCIA','rust'],shop:true});
  buildHouse('vico-balcony-house',-5.8,3.6,5.2,5.4,{wall:0xdf5740,shutter:0x245b54,seed:24,tiers:2,terrace:true,sideDoor:true});
  buildHouse('northwest-numbered-house',-17.8,-14.8,7.4,8.4,{wall:0xe59165,shutter:0x366875,seed:12,tiers:2,number:true});
  buildHouse('vico-north-rowhouse',-9.2,-14.8,4.8,7.2,{wall:0xd57788,shutter:0x503e59,seed:45,tiers:2});
  buildHouse('casa-del-sale',25.4,-16.0,5.6,8.4,{wall:0x598cbc,shutter:0x233f60,seed:65,shop:'warehouse',sign:['CASA DEL SALE','MAGAZZINO  No.  07','cream']});
  buildHouse('east-piazza-rowhouse',23.6,2.2,8.2,6.2,{yaw:-PI*.5,wall:0x449baf,shutter:0x254364,seed:74,tiers:2,doorColor:0x6e7163});
  // Iconic North Piazza landmarks with a full northern back-alley loop behind them and 3.55m chapel-east passage.
  k.withArt('harbor/landmark/san-vero-chapel',()=>chapel(k,14.2,-16.0,56));
  k.withArt('harbor/landmark/san-vero-bell-tower',()=>bellTower(k,7.425,-15.4,34));
  k.withArt('harbor/landmark/salt-loggia',()=>loggia(k,-.8,-18.0));
  // Vico del Sale & East Lane arches
  k.withArt('harbor/arch/vico-del-sale',()=>portal(k,-10.5,3.0,{span:3.2,total:4.2,wall:0xbb583c,trim:0xd9af78,depth:1.12,topExtra:.76}));
  k.withArt('harbor/arch/east-lane',()=>portal(k,23.6,-7.2,{span:4.0,total:6.4,wall:0x357988,trim:0xcac8b3,depth:1.25}));
  k.withArt('harbor/house/vico-bridge-room',()=>{
    const bridge=frontage(k,-10.5,2.95,0);
    bridge.box(0,5.65,0,4.24,1.81,1.80,0xba593c,'plaster');
    bridge.box(0,6.59,0,4.46,.18,2.04,sand);
    bridge.box(0,5.62,.93,1.50,.86,.14,0xa59782);
    bridge.box(0,5.61,1.02,1.30,.70,.05,0x4c5757,'dark');
    for(const a of [-.45,0,.45])bridge.box(a,5.61,1.07,.04,.72,.06,0x56676a,'wood');
    bridge.box(0,5.24,1.09,1.62,.13,.32,sand);
  });
  // Two dual-approach Mediterranean travertine stone terraces (0 -> 0.74 -> 1.48).
  k.withArt('harbor/terrace/west-harbor',()=>stoneTerrace(k,atlas,-24.2,1.4,3.6,4.8,3.0,1.8));
  k.withArt('harbor/terrace/east-piazza',()=>stoneTerrace(k,atlas,15.2,2.2,3.4,4.8,3.0,1.8));
  // Overhead atmosphere: light strings, laundry & raised awnings (>2.7m clear).
  k.withArt('harbor/detail/vico-low-light-strings',()=>lightStrings(scene,k));
  k.withArt('harbor/detail/market-light-string',()=>strings(k,-8.1,5.75,18.2,7.1,5.30,17.2,.95,18));
  k.withArt('harbor/detail/market-laundry',()=>laundry(k,-8.1,6.65,14.8,7.1,6.65,14.2));
  k.withArt('harbor/detail/vico-laundry',()=>laundry(k,-12.6,5.45,2.4,-8.4,5.30,1.6));
  k.withArt('harbor/detail/emporio-awning',()=>awning(k,7.08,16.4,-PI*.5,4.2,{seed:15,height:3.08,reach:1.40}));
  k.withArt('harbor/detail/fioraio-awning',()=>awning(k,-28.57,-12.5,PI*.5,3.9,{height:3.22,reach:1.04,drop:.36}));
  k.withArt('harbor/detail/forno-awning',()=>awning(k,-16.2,5.32,0,3.0,{seed:24,height:3.00,drop:.30,reach:1.15,striped:false}));
  // 4 Street signs + 4 Framed artworks (+ 10 house plates = 18 painted planes for test-districts.mjs).
  k.withArt('harbor/sign/via-del-faro',()=>streetSign(k,-8.08,1.94,18.4,PI*.5,'VIA DEL FARO','PORTO DI ROCCA','cream',1.01,.308));
  k.withArt('harbor/sign/vico-del-sale',()=>streetSign(k,-8.42,2.44,4.4,-PI*.5,'VICO DEL SALE','','cream',1.43,.31));
  k.withArt('harbor/sign/san-vero',()=>streetSign(k,17.8,1.72,-10.12,0,'S. VERO','PIAZZA  DELLA  FONTE','cream',1.11,.37));
  k.withArt('harbor/sign/cantina-no-07',()=>streetSign(k,-8.42,2.92,5.3,-PI*.5,'CANTINA N. 07','VINO  ·  OLIO','rust',1.43,.39));
  const pending=[];
  let muralStat=null;
  if(options?.batchGeometry!==false){
    k.withArt('harbor/artwork/east-piazza-fresco',()=>framedArtwork(k,20.48,1.92,3.4,-PI*.5,2.24,1.68,'fresco',{style:'stone',pending}));
    k.withArt('harbor/artwork/vico-cantina',()=>framedArtwork(k,-4.42,1.86,6.32,0,1.00,1.34,'cantina',{pending}));
    k.withArt('harbor/artwork/emporio-west',()=>framedArtwork(k,7.08,1.86,16.22,-PI*.5,1.02,1.36,'emporio',{pending}));
    k.withArt('harbor/artwork/emporio-south',()=>framedArtwork(k,10.6,1.88,20.32,0,1.14,1.52,'emporio',{pending}));
  }
  boundary(k);
  k.withArt('harbor/boundary/south-seawall',()=>seawall(k,1,28.85,60.6,0));
  k.withArt('harbor/boundary/east-seawall',()=>seawall(k,31.35,.8,56.2,PI*.5));
  k.withArt('harbor/boat/south-quay',()=>fishingBoat(k,-6.0,33.6,{yaw:PI*.5,scale:1.12}));
  k.withArt('harbor/boat/east-quay',()=>fishingBoat(k,36.1,11.0,{yaw:0,scale:1.10}));
  k.withArt('harbor/detail/south-mooring-line',()=>k.rod(-7.4,.17,28.0,-8.1,-.54,32.5,.033,rope,'wood'));
  k.withArt('harbor/detail/east-mooring-line',()=>k.rod(30.6,.13,12.2,35.2,-.64,13.2,.027,rope,'wood'));
  cover(k,atlas);
  harborDetails(k);
  if(atlas){
    homecoming(k,atlas);
    portQuarter(k,atlas);
  }
  pave(k,r);
  if(options?.batchGeometry!==false){
    const murals=wallArt(k,'Ember Quay');
    k.withArt('harbor/mural/quay-octopus',()=>{
      // Keep the cobalt octopus a single recognisable location from either approach.
      murals.decal('/art/harbor/graffiti-octopus.png',-12.422,1.42,24.2,-PI*.5,1.58,1.58,{opacity:.92,roughness:.93});
      murals.decal('/art/harbor/graffiti-octopus.png',-10.378,1.42,24.2,PI*.5,1.58,1.58,{opacity:.92,roughness:.93});
    });
    muralStat=murals.flush();
    if(muralStat.ready)pending.push(muralStat.ready);
  }
  const stat=k.flush();
  if(atlas){const art=atlas.flush();stat.batches+=art.batches;stat.triangles+=art.triangles;}
  if(muralStat){stat.batches+=muralStat.batches;stat.triangles+=muralStat.triangles;}
  const ready=pending.length?Promise.all(pending):undefined;
  // 16 sheltered balanced spawns (index 2 near east wall for test-lan-predict.mjs).
  const spawnPoints=[
    defaultSpawn,
    {x:-6.4,z:23.6,yaw:-PI*.5},
    {x:28.2,z:23.2,yaw:0},
    {x:-14.8,z:23.6,yaw:PI*.5},
    {x:-26.2,z:23.2,yaw:0},
    {x:13.8,z:23.6,yaw:-PI*.5},
    {x:-26.6,z:8.6,yaw:PI},
    {x:-26.6,z:-7.6,yaw:0},
    {x:-25.8,z:-23.6,yaw:-PI*.5},
    {x:-16.4,z:-23.6,yaw:PI*.5},
    {x:-2.4,z:-23.6,yaw:-PI*.5},
    {x:16.4,z:-24.2,yaw:-PI*.5},
    {x:29.2,z:-23.2,yaw:PI},
    {x:28.6,z:-7.6,yaw:0},
    {x:28.6,z:8.8,yaw:PI},
    {x:6.6,z:-10.8,yaw:PI*.5},
  ];
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,stat,ready,spawnPoints:spawnPoints.filter(s=>!collision.blocked(s.x,s.z,.4)),...collision};
}
