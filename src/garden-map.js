import * as T from 'three';
import { frontage } from './facades.js';
import { signPainter } from './cyber-props.js';
import { collisionWorld, random, worldKit } from './world-kit.js';
import { eyeHeight } from './player-collision.js';

const TAU = 2 * Math.PI;
const canopyBase = 6.55;
const ivory = 0xf1eee0, teal = 0x087e79, ink = 0x24475a, gold = 0xeaa443;
const leaves = [0x146451, 0x278556, 0x7eb73c, 0x309966, 0x195a4c, 0x9ccc55];
const corals = [0xe82861, 0xff4c63, 0xff7971, 0xffab80];
const sunset = [0xeb591d, 0xff802e, 0xffae27, 0xffdc57];

// Long center crease and a swept tip. The same folded surface describes
// the arching foliage and the nested whorls of a flower.
function blade(profile) {
  const p = [], faces = [];
  for (const [z, y, width] of profile) {
    for (const i of [-1, 0, 1]) p.push(i * width, y + (i ? 0 : width * 0.36), z);
    const n = p.length / 3 - 3;
    if (n) for (const a of [n - 3, n - 2]) faces.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
const frond = blade([[0,0,.025],[.24,.57,.16],[.63,.78,.19],[1,.41,.008]]);
const petal = blade([[0,0,.045],[.25,.17,.21],[.54,.46,.29],[.83,.62,.20],[1,.94,.012]]);

function rosette(k, rng, x, y, z, scale, count = 9, ceiling = Infinity) {
  const offset = rng() * TAU;
  for (let j = 0; j < count; j++) {
    const size = scale * (.62 + rng() * .48);
    k.mesh(frond, x,y,z, size, Math.min(ceiling, size * (.58 + rng())), size, 0, offset + j * 2.4, 0,
      leaves[Math.floor(rng() * leaves.length)], 'leaf');
  }
}

function bloom(k, x,y,z, size, colors) {
  for (const [n, width, height, offset] of [[10,1,.34,0],[8,.81,.81,.3],[6,.48,1.03,.5]]) {
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n + offset;
      k.mesh(petal,x,y,z, size * width, size * height * (1 + .13 * Math.cos(3*a)), size * width,
        0,a,0, colors[(i % 2) + (offset ? 2 : 0)], 'leaf');
    }
  }
  k.sphere(x,y + size * .42,z, size * .33,size * .45,size * .33,0xffbf30,'leaf');
}

// Rib courses and balcony rails share the same cylindrical profile.
function ring(k, x,y,z, radius, thickness, color, steps = 32) {
  for (let i = 0; i < steps; i++) {
    const a = (i + .5) * TAU / steps;
    k.box(x + Math.sin(a) * radius,y,z + Math.cos(a) * radius,
      2 * radius * Math.tan(Math.PI / steps),thickness,thickness,color,'metal',a);
  }
}

function dome(k,x,y,z,radius,height) {
  const point = (a,t) => [x + Math.sin(a)*radius*Math.cos(t), y + height*Math.sin(t), z + Math.cos(a)*radius*Math.cos(t)];
  const ribs = 16, levels = 8;
  for (let i = 0; i < ribs; i++) {
    const a = TAU * i / ribs;
    for (let j = 0; j < levels; j++) {
      const t = j * .17;
      k.rod(...point(a,t), ...point(a,t+.17), i % 2 ? .066 : .15, ivory,'metal',8);
    }
  }
  for (const j of [0,3,6,8]) ring(k,x,y+height*Math.sin(.17*j),z,
    radius*Math.cos(.17*j), j === 0 ? .42 : j === 8 ? .30 : .072, j === 8 ? gold : ivory);
  // A single transparent shell spans the lattice. The oculus stays open.
  const panels = new T.SphereGeometry(1,32,8,0,TAU,Math.PI/2 - 1.36,1.36);
  k.mesh(panels,x,y,z,radius,height,radius,0,0,0,0x83e9f4,'water');
  panels.dispose();
}

function centerpiece(k,rng) {
  dome(k,0,canopyBase,0,Math.sqrt(128),13.4-canopyBase);
  k.cyl(0,2.92,0,.35,.65,4.14,0x297452,'leaf');
  for (let i = 0; i < 9; i++) {
    const a = i * TAU / 9;
    k.rod(Math.sin(a)*.32,1,Math.cos(a)*.32,Math.sin(a)*1.55,4.9,Math.cos(a)*1.55,.17,0x5a913b,'leaf');
    k.mesh(frond,0,2.35+i*.21,0,3.4,2.9,3.5,0,a,0,leaves[i%6],'leaf');
  }
  bloom(k,0,4.82,0,4.65,corals);
  // Lit filaments rise above the inner petals. A second, pendulous row of
  // golden anthers is readable from the paths directly below the blossom.
  ring(k,0,5.64,0,3.3,.061,gold,42);
  for (let j = 0; j < 14; j++) {
    const a = TAU * j / 14, x = Math.sin(a), z = Math.cos(a);
    const high = 9.12 + .92 * Math.sin(j*2.1);
    k.rod(x*.7,6.7,z*.7,x*1.43,high,z*1.43,.055,0xffc74b,'leaf');
    k.sphere(x*1.43,high,z*1.43,.17,.31,.17,0xffde51,'leaf');
    const low = 4.46 + .42 * Math.cos(4*a);
    k.rod(x*3.3,5.64,z*3.3,x*3.57,low,z*3.57,.027,0xf8dfa1,'leaf');
    k.cyl(x*3.57,low,z*3.57,.095,.18,.27,0xffac26,'leaf',8);
    k.cyl(x*3.57,low-.25,z*3.57,.18,.018,.23,0xffdf75,'leaf',8);
  }
  // A hanging ring of warm brass seed pods beneath the roof aperture.
  ring(k,0,10.8,0,3.4,.09,gold);
  for (let j = 0; j < 12; j++) {
    const a = TAU * j / 12, x = 3.4*Math.sin(a), z = 3.4*Math.cos(a);
    k.rod(x,10.8,z,x*.69,13.2,z*.69,.026,ink);
    k.sphere(x,10.5,z,.13,.36,.13,gold,'metal',0);
  }
  for (let j = 0; j < 24; j++) {
    const a = TAU*j/24;
    rosette(k,rng,2.05*Math.sin(a),1.03,2.05*Math.cos(a),.56,9,.5);
  }
}

function gardenBed(k,rng,x,z,w,d,h) {
  k.box(x,h*.50,z,w-.11,h,d-.11,ivory,'stone');
  k.box(x,.12,z,w,.24,d,ink,'metal');
  k.box(x,h-.13,z,w,.075,d,teal,'metal');
  k.box(x,h-.035,z,w,.07,d,ivory,'stone');
  k.box(x,h+.003,z,w-.3,.016,d-.3,0x204934,'leaf');
  const nx = Math.ceil(w), nz = Math.ceil(d);
  // The planter rim defines cover. Keep each plant inside that footprint and
  // below the lowest eye level that can see over the rim, including crouch.
  const clearance = eyeHeight(h < eyeHeight(1) ? 1 : 0) - h - .025;
  for (let i=0;i<nx;i++) for (let j=0;j<nz;j++) {
    const bx = x + (i/(nx-1)-.5)*(w-1.18), bz = z + (j/(nz-1)-.5)*(d-1.18);
    rosette(k,rng,bx,h,bz,.37+rng()*.15,8,clearance);
    if (rng()<.29) bloom(k,bx,h+clearance*.2,bz,clearance*(.48+rng()*.2), x>0 ? sunset : corals);
  }
}

function pavilion(k,rng,x,z,w,d,h) {
  const accent = x < 0 ? teal : gold;
  k.box(x,h*.5,z,w-.19,h,d-.19,0x245a65,'glass');
  for (const [rise,depth,col,over] of [[.4,.8,ivory,0],[.93,.09,accent,.02],
    [h-.62,.16,ink,.06],[h-.29,.58,ivory,.28],[h-.13,.07,accent,.32]]) {
    k.box(x,rise,z,w+over,depth,d+over,col,'metal');
  }
  for (const dir of [-1,1]) {
    for (let u=-w/2+.1;u<=w/2;u+=1.5) k.box(x+u,h/2,z+dir*(d/2-.07),.105,h,.16,ivory,'metal');
    for (let u=-d/2+.1;u<=d/2;u+=1.5) k.box(x+dir*(w/2-.07),h/2,z+u,.16,h,.105,ivory,'metal');
    for (let j = 0; j < 4; j++) {
      k.box(x,h-1-j*.16,z+dir*(d/2+.025),w,.045,.34,ivory,'metal');
    }
    for (const side of [-1,1]) {
      const bx=x+side*(w/2-.21), bz=z+dir*(d/2-.21);
      k.cyl(bx,h/2,bz,.28,.22,h,ivory,'metal');
      k.cyl(bx,1.28,bz,.29,.29,.38,accent,'metal');
    }
  }
  for (let i=0;i<26;i++) {
    const a = TAU*i/26;
    rosette(k,rng,x+Math.sin(a)*w*.42,h,z+Math.cos(a)*d*.42,1.14,9);
  }
  k.cyl(x,h+.51,z,2.06,2.24,1.02,0x59a8a2,'glass',24);
  dome(k,x,h+1,z,2.3,1.95);
  bloom(k,x,h+1,z,1.5,x<0 ? corals : sunset);
}

function walkway(k,x,z) {
  for (let i=0;i<18;i++) {
    const a=i*Math.PI/18,b=(i+1)*Math.PI/18;
    for (const [r,thickness,col] of [[8,.23,ivory],[7.53,.047,gold]]) {
      k.rod(x+r*Math.cos(a),2.6+r*.74*Math.sin(a),z,
        x+r*Math.cos(b),2.6+r*.74*Math.sin(b),z,thickness,col,'metal',8);
    }
  }
  for (const side of [-1,1]) {
    k.cyl(x+side*8,1.30,z,.24,.38,2.6,ivory,'metal');
    k.cyl(x+side*8,1.69,z,.31,.32,.16,teal,'metal');
    k.rod(x+side*8,.75,z,x+side*7.53,2.6,z,.076,gold);
  }
}

// Identification bands sit above the foliage. A single canvas atlas covers
// all four houses. The placement geometry still works without a painter.
function labelHouse(k,signs,x,z,w,d,h) {
  const west = x < 0, south = z > 0;
  const number = west ? south ? '01' : '02' : south ? '03' : '04';
  const title = west ? south ? 'ORCHIDS' : 'FERNS' : south ? 'CITRUS' : 'PALMS';
  const color = west ? teal : gold, tint = west ? '#94ffdf' : '#ffd88c';
  for (const [a, depth] of [[0,d/2],[Math.PI,d/2],[Math.PI/2,w/2],[-Math.PI/2,w/2]]) {
    const f=frontage(k,x,z,a);
    // Narrow vertical fins shade individual bays in otherwise broad glass walls.
    for (const side of [-1,1]) {
      for (let i=0;i<4;i++) {
        f.box(side*(3.27+i*.26),h*.48,depth+.04,.11,h-.38,.29,ivory,'metal');
      }
      f.box(side*2.98,1.83,depth,.18,3.56,.11,color,'metal');
      f.box(side*2.98,2.78,depth+.071,.075,.53,.024,ivory,'metal');
    }
    f.box(0,2.38,depth+.025,3.79,1.19,.14,ink,'metal');
    f.box(0,1.78,depth+.056,3.79,.06,.2,color,'metal');
    signs?.put(f,0,2.38,depth+.10,3.72,1.12,number+'  /  '+title,'SKY BLOOM    •    CONSERVATORY',tint,
      {panel:west?'#134343':'#60442d'});
  }
}

function hangingGarden(k,rng,x,y,z) {
  for (let i=0;i<3;i++) {
    const angle = i * TAU / 3;
    k.rod(x,y+1.59,z,x+.66*Math.cos(angle),y,z+.66*Math.sin(angle),.025,ink);
  }
  k.cyl(x,y-.23,z,.73,.31,.46,ivory,'metal',14);
  k.cyl(x,y-.044,z,.76,.76,.085,gold,'metal',14);
  rosette(k,rng,x,y,z,1.12);
  for (let j=0;j<8;j++) {
    const a = j * TAU / 8, bx = x + Math.sin(a)*.73,bz = z + Math.cos(a)*.73;
    const n=3+Math.floor(rng()*6);
    for(let i=0;i<n;i++) {
      k.mesh(frond,bx,y+.09-i*.126,bz,.21,.21,.21,Math.PI/2,a+i*2.4,0,leaves[(i+j)%6],'leaf');
    }
  }
}

function flowerTree(k,rng,x,y,z,size,color) {
  k.cyl(x,y+size*1.19,z,.12*size,.21*size,2.4*size,0x356b43,'leaf',9);
  for (let j = 0; j < 8; j++) {
    const a=j*2.4;
    k.mesh(frond,x,y+size*(.53+j*.17),z,size*1.72,size,size*1.43,0,a,0,leaves[j%6],'leaf');
  }
  bloom(k,x,y+2.39*size,z,size*1.67,color);
}

function floor(k,rng) {
  k.box(0,-.48,0,64,.92,64,ink,'pave');
  const finish = [0xcacfc5,0xd1d4c7,0xcbd1c9,0xd4d7cc];
  for (let i=-16;i<16;i++) for (let j=-16;j<16;j++) {
    const x=i*2+1,z=j*2+1;
    const band=Math.abs(x)===7 || Math.abs(z)===7;
    k.box(x,-.022,z,1.979,.044,1.979,band?0x7da59d:finish[Math.floor(rng()*4)],'pave');
  }
  for (const side of [-1,1]) {
    for (const x of [-5.5,5.5]) {
      const route = x < 0 ? teal : gold;
      k.box(x,.005,side*20,.21,.01,22,route,'pave');
      k.box(x+.24,.005,side*20,.046,.01,22,route,'pave');
      for (let j=11;j<30;j+=3) {
        for (const dir of [-1,1]) k.box(x+dir*.18,.012,side*j,.49,.012,.12,ivory,'pave',-dir*side*.60);
      }
    }
    for (const radius of [4.3,4.7,8.55]) {
      if (side>0) ring(k,0,.004,0,radius,.04,radius===4.3 ? gold : teal,56);
    }
    k.box(0,.23,side*31.8,64,.46,.38,ivory,'metal');
    k.box(side*31.8,.23,0,.38,.46,64,ivory,'metal');
    for (const y of [.77,1.12]) {
      k.box(0,y,side*31.8,64,.08,.09,ink,'metal');
      k.box(side*31.8,y,0,.09,.08,64,ink,'metal');
    }
    for (let i=-31.5;i<=31.5;i+=3) {
      k.box(i,.74,side*31.8,.09,.82,.1,ink,'metal');
      k.box(side*31.8,.74,i,.1,.82,.09,ink,'metal');
    }
  }
}

function skyline(k,rng) {
  for (let j=0;j<24;j++) {
    const a=TAU*(j+rng()*.65)/24, r=48+rng()*34;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    const h=5+rng()*23, s=1.9+rng()*4;
    k.cyl(x,h/2-16,z,s*.86,s*.38,h+32,0x85afbc,'metal',12);
    for (let t=h;t>-7;t-=4.1) {
      k.cyl(x,t,z,s*1.18,s,.67,0xe4f5f3,'metal',16);
      k.cyl(x,t-.79,z,s*.98,s*.95,.96,0x487a89,'metal',16);
    }
    k.cyl(x,h+.56,z,s*.84,s*.9,.72,0x6da26e,'metal',16);
    for (let i=0;i<7;i++) {
      const angle=i*2.4;
      k.sphere(x+s*.57*Math.cos(angle),h+1,z+s*.57*Math.sin(angle),
        s*.4,1+rng()*2.6,s*.4,0x559375,'metal',0);
    }
    k.rod(x,h,z,x,h+6,z,.105,ivory);
  }
}

export const defaultSpawn = {x:1.8,z:26.6,yaw:.067};
export const shots = {
  vista: {x:-2.62,z:21.1,y:1.76,yaw:-.13,pitch:.14},
  facade: {x:6.15,z:4.25,y:1.58,yaw:-2.53,pitch:.19},
  lane: {x:-21.72,z:16.4,y:1.67,yaw:.015,pitch:.10},
  // Keep the results camera above the outer planters throughout its drift.
  quay: {x:25.2,z:-28.6,y:8.75,yaw:2.39,pitch:-.185,fov:61},
};

export function createMap(scene,options) {
  const k = worldKit(scene,options);
  k.world.name = 'Sky Bloom / conservatory';
  const rng = random(4319), ornament = random(805);
  const signs = options?.batchGeometry !== false && typeof document !== 'undefined'
    ? signPainter(k.world,k.paintTexture) : null;
  const bounds={minX:-31.6,maxX:31.6,minZ:-31.6,maxZ:31.6};
  // Keep the server path independent of every decorative random draw.
  const art=(id,fn)=>{if(options?.batchGeometry!==false)k.withArt('garden/'+id,fn);};
  const solid=(x,z,w,d,h)=>k.block(x-w/2,x+w/2,z-d/2,z+d/2,h);
  art('deck',()=>floor(k,rng));
  art('skyline',()=>skyline(k,rng));
  for (const s of [-1,1]) {
    solid(0,s*31.8,64,.38,.46);
    solid(s*31.8,0,.38,64,.46);
    for (const z of [10,16,22]) {
      art('arcade/'+(s*z),()=>{
        walkway(k,0,s*z);
        if (z !== 10) for(const side of [-1,1]) {
          hangingGarden(k,ornament,side*5.66,5.20,s*z);
        }
      });
      for(const x of [-8,8])solid(x,s*z,.66,.66,2.65);
    }
    for (const q of [-1,1]) {
      const x=s*13.5,z=q*12.5;
      solid(x,z,10,10,4.7);
      art('house/'+s+'/'+q,()=>{
        pavilion(k,rng,x,z,10,10,4.7);
        labelHouse(k,signs,x,z,10,10,4.7);
      });
      solid(8*s,8*q,.68,.68,canopyBase);
      art('pier/'+s+'/'+q,()=>{
        k.cyl(8*s,canopyBase/2,8*q,.31,.39,canopyBase,ivory,'metal');
        k.cyl(8*s,canopyBase-.38,8*q,.54,.32,.69,ivory,'metal');
        k.cyl(8*s,canopyBase-.66,8*q,.37,.37,.10,gold,'metal');
      });
    }
  }
  const beds = [
    [0,0,5.5,5.5,1.03],
    [-5,12,3,3,.87],[5,-12,3,3,.87], [4,18,3.2,2,.83],[-4,-18,3.2,2,.83],
    [-11,24,6.5,3,1.28],[11,-24,6.5,3,1.28], [15,23,4,6,.94],[-15,-23,4,6,.94],
    [-25,20,4,7,1.17],[25,-20,4,7,1.17], [24,11,5,3,.79],[-24,-11,5,3,.79],
    [-12,2,4,4,.94],[12,-2,4,4,.94],[20,2,5,3,1.20],[-20,-2,5,3,1.20],
    [-27,5,3,5,.92],[27,-5,3,5,.92],[-1,-26,5,2.8,1.24],
  ];
  for(const [x,z,w,d,h] of beds) {
    solid(x,z,w,d,h);
    art('bed/'+x+'/'+z,()=>gardenBed(k,rng,x,z,w,d,h));
  }
  for(const [x,z,h,size] of [[-20,-2,1.2,1.53],[20,2,1.2,1.53],[-25,20,1.17,1.72],
    [25,-20,1.17,1.72],[15,23,.94,1.15],[-15,-23,.94,1.15],[-11,24,1.28,1.38],[11,-24,1.28,1.38]]) {
    solid(x,z,.36*size,.36*size,h+size*2.4);
    art('flower/'+x+'/'+z,()=>flowerTree(k,ornament,x,h,z,size,x>0?sunset:corals));
  }
  solid(0,0,.97,.97,4.98);
  art('landmark/lotus',()=>centerpiece(k,rng));
  const stat=k.flush();
  // Transmitted daylight is strongest on the warm petals. The calculation
  // uses their baked vertex colors, with no extra passes or light sources.
  const foliage = k.world.children.find(mesh=>mesh.material.name==='World / leaf')?.material;
  if (foliage) {
    foliage.side = T.DoubleSide;
    const baseShader = foliage.onBeforeCompile;
    foliage.customProgramCacheKey = ()=>'garden-foliage';
    foliage.onBeforeCompile = (shader,renderer)=>{
      baseShader(shader,renderer);
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float petal = smoothstep(.02,.5,diffuseColor.r - diffuseColor.g * .65);
        totalEmissiveRadiance += diffuseColor.rgb * mix(.085, .48, petal);`);
    };
  }
  for(const mesh of k.world.children) {
    if(mesh.material.name==='World / water') {
      Object.assign(mesh.material,{transparent:true,opacity:.19,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    }
  }
  if (signs) {
    const atlas = signs.flush();
    k.world.children.at(-1).name = 'Sky Bloom / conservatory labels';
    stat.triangles += atlas.triangles;
    stat.batches += atlas.batches;
  }
  const spawnPoints=[defaultSpawn,...[
    [-27,-27],[27,-27],[-27,27],[27,27],[-20,13],[20,-13],[20,21],[-20,-21],
    [7,-28],[-9,-20],[28,3],[-28,-4],[1,-14],[-4,5],[5,-6],[-7,28],
  ].map(([x,z])=>({x,z,yaw:Math.atan2(x,z)}))];
  return {bounds,blocks:k.blocks,stat,spawnPoints,...collisionWorld(k.blocks,bounds)};
}
