import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {rainMarks} from './weathering.js';
import {artCatalogFor} from './art-catalog.js';
import {paintMapTexture} from './map-texture.js';

export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let n = Math.imul(s ^ s >>> 15, 1 | s);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const TAU = Math.PI * 2;
const groundStart = -43, groundSize = 86;
// Batched vertex data is written straight into typed arrays that double when full. Plain arrays
// held every float as an 8-byte double and became ~400 MB of old-generation garbage once flushed,
// which a 26-29 ms major GC collected shortly after the player entered a match (measured).
// Values are rounded to float32 on write, exactly as the former Float32Array conversion did.
class Grow {
  constructor(Type) { this.array = new Type(1024); this.length = 0; }
  room(count) {
    const need = this.length + count;
    if (need <= this.array.length) return;
    let size = this.array.length * 2;
    while (size < need) size *= 2;
    const next = new this.array.constructor(size);
    next.set(this.array.subarray(0, this.length));
    this.array = next;
  }
  push(value) {
    this.room(1);
    this.array[this.length++] = value;
  }
  push3(x, y, z) {
    this.room(3);
    const a = this.array, l = this.length;
    a[l] = x; a[l + 1] = y; a[l + 2] = z;
    this.length = l + 3;
  }
  trimmed() { return this.array.slice(0, this.length); }
}
// three's setIndex(Array) picks 32-bit storage once any index reaches 65535; keep that choice.
function indexArray(grow) {
  const values = grow.array.subarray(0, grow.length);
  let max = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  return max >= 65535 ? values.slice() : Uint16Array.from(values);
}
const cube = new T.BoxGeometry(1, 1, 1);
// One shared, flat-faced chamfer for the small dressed blocks. Long mouldings
// and ashlar wall slabs stay square; only exposed shoulders catch a thin glint.
function cutStone() {
  const positions=[], indices=[], edge=.043, h=.5;
  const point=(sign,axis)=>sign.map((s,i)=>s*(i===axis?h:h-edge));
  function face(vertices,outward){
    const [a,b,c]=vertices.map(p=>new T.Vector3(...p));
    if(b.sub(a).cross(c.sub(a)).dot(new T.Vector3(...outward))<0)vertices.reverse();
    const base=positions.length/3;
    for(const p of vertices)positions.push(...p);
    for(let i=2;i<vertices.length;i++)indices.push(base,base+i-1,base+i);
  }
  for(let axis=0;axis<3;axis++){
    const j=(axis+1)%3,k=(axis+2)%3;
    for(const side of [-1,1]){
      const n=[0,0,0];n[axis]=side;
      face([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{const s=[...n];s[j]=u;s[k]=v;return point(s,axis);}),n);
    }
    for(const a of [-1,1])for(const b of [-1,1]){
      const n=[0,0,0];n[j]=a;n[k]=b;
      const lo=[...n],hi=[...n];lo[axis]=-1;hi[axis]=1;
      face([point(lo,j),point(hi,j),point(hi,k),point(lo,k)],n);
    }
  }
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    const s=[x,y,z];face([point(s,0),point(s,1),point(s,2)],s);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}
const dressedStone=cutStone();
const cylinders = new Map();
// The world uses projected coordinates. Weld the UV seams once per template,
// keeping distinct normals at hard edges and every triangle in its original order.
const projected = geometry => mergeVertices(geometry.deleteAttribute('uv'), 1e-7);
const spheres = [0,1,2,3].map(level=>projected(new T.IcosahedronGeometry(1,level)));

// Positions stay Float32. WebGL converts normalized integer attributes back to
// linear floats at vertex fetch. Retain full-range color for any future HDR batch.
function packedXYZ(values,signed) {
  const packed=signed?new Int16Array(values.length):new Uint16Array(values.length);
  const scale=signed?32767:65535;
  for(let i=0;i<values.length;i++){
    if(!signed&&(values[i]<0||values[i]>1))return new T.Float32BufferAttribute(values,3);
    packed[i]=Math.round(values[i]*scale);
  }
  return new T.BufferAttribute(packed,3,true);
}

function groundContact(blocks){
  // Splat each footprint into its own padded rectangle. Only the strongest
  // contact shadow at each texel is needed, even where two objects overlap.
  const size=384, step=groundSize/size, data=new Uint8Array(size*size);
  const pixel=x=>clamp(Math.floor((x-groundStart)/step),0,size-1);
  for(const b of blocks){
    if(b.bottom>.16)continue;
    const reach=b.top>2.6?1.02:.62, invReach=1/reach;
    const x0=pixel(b.minX-reach),x1=pixel(b.maxX+reach);
    const z0=pixel(b.minZ-reach),z1=pixel(b.maxZ+reach);
    for(let z=z0;z<=z1;z++){
      const wz=groundStart+(z+.5)*step, dz=Math.max(0,b.minZ-wz,wz-b.maxZ);
      for(let x=x0;x<=x1;x++){
        const wx=groundStart+(x+.5)*step, dx=Math.max(0,b.minX-wx,wx-b.maxX);
        const v=Math.max(0,1-Math.hypot(dx,dz)*invReach), i=z*size+x;
        data[i]=Math.max(data[i],Math.round(v*v*255));
      }
    }
  }
  const texture=new T.DataTexture(data,size,size,T.RedFormat);
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;texture.anisotropy=16;texture.needsUpdate=true;
  return texture;
}

// One 1024x1024 tile shared by all masonry, plaster, metal and timber. Its channels hold
// multi-scale procedural signals (micro-grain, fibres, weathering stains and fissures).
function makeGrain() {
  const n = 1024, r = random(15187);
  const octaves = [4, 8, 16, 32, 64, 128, 256].map(s => {
    const data = Float32Array.from({length: s * s}, r);
    const mask = s - 1, ix = new Uint16Array(n), nx = new Uint16Array(n), tx = new Float32Array(n);
    for (let x = 0; x < n; x++) {
      const fx = (x * s) / n, i = fx | 0, t = fx - i;
      ix[x] = i & mask; nx[x] = (i + 1) & mask; tx[x] = t * t * (3 - 2 * t);
    }
    return {s, mask, data, ix, nx, tx};
  });
  const bytes = new Uint8Array(n * n * 4);
  const [o0, o1, o2, o3, o4, o5, o6] = octaves;
  const rows = octaves.map(o => ({y0: 0, y1: 0, ty: 0, o}));
  let seed = 0x5f3759df;
  for (let y = 0; y < n; y++) {
    for (let k = 0; k < rows.length; k++) {
      const rw = rows[k], {s, mask} = rw.o;
      const fy = (y * s) / n, iy = fy | 0, t = fy - iy;
      rw.y0 = (iy & mask) * s; rw.y1 = ((iy + 1) & mask) * s; rw.ty = t * t * (3 - 2 * t);
    }
    const r0 = rows[0], r1 = rows[1], r2 = rows[2], r3 = rows[3], r4 = rows[4], r5 = rows[5], r6 = rows[6];
    const rowOff = y * n;
    for (let x = 0; x < n; x++) {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let f = Math.imul(seed ^ seed >>> 15, 1 | seed);
      f = f + Math.imul(f ^ f >>> 7, 61 | f) ^ f;
      const fine = ((f ^ f >>> 14) >>> 0) / 4294967296;

      let d = o0.data, a = o0.ix[x], b = o0.nx[x], t = o0.tx[x];
      const large = (d[r0.y0 + a] * (1 - t) + d[r0.y0 + b] * t) * (1 - r0.ty) + (d[r0.y1 + a] * (1 - t) + d[r0.y1 + b] * t) * r0.ty;
      d = o1.data; a = o1.ix[x]; b = o1.nx[x]; t = o1.tx[x];
      const coarse = (d[r1.y0 + a] * (1 - t) + d[r1.y0 + b] * t) * (1 - r1.ty) + (d[r1.y1 + a] * (1 - t) + d[r1.y1 + b] * t) * r1.ty;
      d = o2.data; a = o2.ix[x]; b = o2.nx[x]; t = o2.tx[x];
      const p = (d[r2.y0 + a] * (1 - t) + d[r2.y0 + b] * t) * (1 - r2.ty) + (d[r2.y1 + a] * (1 - t) + d[r2.y1 + b] * t) * r2.ty;
      d = o3.data; a = o3.ix[x]; b = o3.nx[x]; t = o3.tx[x];
      const med = (d[r3.y0 + a] * (1 - t) + d[r3.y0 + b] * t) * (1 - r3.ty) + (d[r3.y1 + a] * (1 - t) + d[r3.y1 + b] * t) * r3.ty;
      d = o4.data; a = o4.ix[x]; b = o4.nx[x]; t = o4.tx[x];
      const grit = (d[r4.y0 + a] * (1 - t) + d[r4.y0 + b] * t) * (1 - r4.ty) + (d[r4.y1 + a] * (1 - t) + d[r4.y1 + b] * t) * r4.ty;
      d = o5.data; a = o5.ix[x]; b = o5.nx[x]; t = o5.tx[x];
      const pores = (d[r5.y0 + a] * (1 - t) + d[r5.y0 + b] * t) * (1 - r5.ty) + (d[r5.y1 + a] * (1 - t) + d[r5.y1 + b] * t) * r5.ty;
      d = o6.data; a = o6.ix[x]; b = o6.nx[x]; t = o6.tx[x];
      const micro = (d[r6.y0 + a] * (1 - t) + d[r6.y0 + b] * t) * (1 - r6.ty) + (d[r6.y1 + a] * (1 - t) + d[r6.y1 + b] * t) * r6.ty;

      const u = x / n, o = (rowOff + x) * 4;
      bytes[o] = clamp(126 + (p - .5) * 42 + (grit - .5) * 76 + (pores - .5) * 68 + (micro - .5) * 62 + (fine - .5) * 44, 0, 255);
      const phase = u * TAU * 34 + large * 3.7 + coarse * 1.9 + p * .8;
      const fiber = Math.sin(phase) * .76 + Math.sin(phase * 2.0 + med * 1.6) * .24;
      bytes[o + 1] = clamp(126 + fiber * 54 + (grit - .5) * 56 + (micro - .5) * 38 + (fine - .5) * 40, 0, 255);
      bytes[o + 2] = clamp(127 + (large - .5) * 126 + (coarse - .5) * 94 + (p - .5) * 46 + (med - .5) * 28, 0, 255);
      // Sharper fissure & porous-stone pit field for 2K close inspection.
      const trough = Math.abs((coarse - .5) * 1.18 + (p - .5) * .42 + (grit - .5) * .13 + (pores - .5) * .045);
      bytes[o + 3] = clamp(228 - Math.max(0, 1 - trough * 72.0) * 92 + (grit - .5) * 54 + (pores - .5) * 34 + (micro - .5) * 22, 0, 255);
    }
  }
  const t = new T.DataTexture(bytes, n, n);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true;
  return t;
}

const profile = {
  // roughness, metalness, fine, stain, fibre, scale, normal-grain
  stone:   [.92,.01,.55,.91,0,1.22,.24],
  pave:    [.95,.01,.68,1.07,0,1.10,.27],
  fabric:  [.96,.00,.15,.36,.24,2.60,.032],
  plaster: [.96,.00,.41,.97,0,1.04,.17],
  wood:    [.78,.00,.34,.53,.61,.79,.15],
  metal:   [.57,.52,.27,.32,0,1.56,.056],
  roof:    [.91,.01,.39,.58,0,1.32,.18],
  leaf:    [.84,.00,.09,.23,0,1.48,0],
  glass:   [.26,.41,.055,.27,0,.64,0],
  dark:    [.97,  0,.16,.21,0,1.1,0],
  water:   [.31,.22,.10,.16,0,1.15,0],
  emissive:[.68,.00,.03,.17,0,1.,0],
};

function makeMaterials(ao,runoff) {
  const grain=makeGrain(), materials={};
  for (const [name,[roughness,metalness,fine,stain,fibre,scale,bump]] of Object.entries(profile)) {
    const mat = new T.MeshStandardMaterial({vertexColors:true,roughness,metalness,
      ...(name==='emissive' ? {emissive:0xffb462,emissiveIntensity:.92} : {})});
    mat.name=`World / ${name}`;
    // Only bumped materials expose the seam mask and derivative-based fade.
    if(bump>0)mat.userData.worldSurface=name;
    mat.userData.anisoTextures = name==='plaster' ? [grain, ao, runoff.texture] : [grain, ao];
    mat.customProgramCacheKey=()=>`quay-${name}-2k`;
    mat.onBeforeCompile=(shader)=>{
      shader.uniforms.quayGrain={value:grain};
      shader.uniforms.quayAO={value:ao};
      if(name==='plaster'){
        shader.uniforms.rainMap={value:runoff.texture};shader.uniforms.rainGrid={value:runoff.grid};
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 sillUV; varying vec3 rainUV;')
          .replace('#include <begin_vertex>','#include <begin_vertex>\nrainUV=sillUV;');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D rainMap; uniform vec2 rainGrid; varying vec3 rainUV;');
      }
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        varying vec3 qP; varying vec3 qN;`).replace('#include <begin_vertex>',`#include <begin_vertex>
        qP = (modelMatrix * vec4(position,1.)).xyz; qN = normal;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 qP; varying vec3 qN; uniform sampler2D quayGrain; uniform sampler2D quayAO;`)
        .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 nq = abs(normalize(qN));
        vec3 qPdx = dFdx(qP), qPdy = dFdy(qP);
        bool qTop = nq.y > .66;
        bool qSideX = !qTop && (nq.x > nq.z + 1e-4);
        vec2 q = qTop ? qP.xz : (qSideX ? qP.zy : qP.xy);
        vec2 qDx = qTop ? qPdx.xz : (qSideX ? qPdx.zy : qPdx.xy);
        vec2 qDy = qTop ? qPdy.xz : (qSideX ? qPdy.zy : qPdy.xy);
        vec4 gq = textureGrad(quayGrain, q * ${scale.toFixed(3)} + vec2(qP.y*.019, qP.x*.037),
          qDx * ${scale.toFixed(3)} + vec2(qPdx.y*.019, qPdx.x*.037),
          qDy * ${scale.toFixed(3)} + vec2(qPdy.y*.019, qPdy.x*.037));
        vec4 gqFine = textureGrad(quayGrain, q * ${(scale*2.31).toFixed(3)} + vec2(.417,.283),
          qDx * ${(scale*2.31).toFixed(3)}, qDy * ${(scale*2.31).toFixed(3)});
        float sq = textureGrad(quayGrain, q * .241 + vec2(.381,.171), qDx * .241, qDy * .241).b;
        float mq = textureGrad(quayGrain, q * .674 + vec2(.113,.691), qDx * .674, qDy * .674).b;
        float ageField = sq*.52 + mq*.27 + gq.b*.21;
        float microGrain = (gqFine.r - .5) * .42 + (gqFine.a - .72) * .18;
        float wear = (gq.r - .5) * ${fine.toFixed(3)} + microGrain * ${(fine*.55).toFixed(3)} + (gq.g - .5) * ${fibre.toFixed(3)} +
          (ageField - .49) * ${stain.toFixed(3)};
        float contact = texture2D(quayAO,(qP.xz + ${(-groundStart).toFixed(1)}) / ${groundSize.toFixed(1)}).r;
        contact *= 1. - smoothstep(.02, .89, abs(qP.y));
        float qHeight = .56*gq.r + .22*gqFine.r + .12*gq.a + .10*mq;
        float qRoughMod = (1. - gq.a) * .16 + (gqFine.r - .5) * .12 - (ageField - .5) * .08;
        diffuseColor.rgb *= (1. + wear) * (1. - contact * .43);
        diffuseColor.rgb *= mix(vec3(.83,.87,.87), vec3(1.10,1.05,.96), ageField);
        ${name==='plaster' ? `
        float streak = textureGrad(quayGrain, vec2(q.x * .81, q.y * .095) + vec2(.661,.091),
          vec2(qDx.x * .81, qDx.y * .095), vec2(qDy.x * .81, qDy.y * .095)).b;
        float flakes = textureGrad(quayGrain, q * 2.58 + vec2(.714,.127), qDx * 2.58, qDy * 2.58).b;
        float splash = (1. - smoothstep(.14,2.18,qP.y)) * (1.-smoothstep(.43,.60,ageField));
        float liftSrc = ageField*.84 + flakes*.16 + splash*.077 + (gq.r-.5)*.063;
        float liftW = max(.041, fwidth(liftSrc) * .75);
        float lift = smoothstep(.584 - liftW, .584 + liftW, liftSrc);
        float fallSrc = ageField*.75 + flakes*.25 + (gq.a-.68)*.14;
        float fallW = max(.0365, fwidth(fallSrc) * .75);
        float fallen = smoothstep(.6175 - fallW, .6175 + fallW, fallSrc) * (1.-smoothstep(1.35,5.90,qP.y));
        float rain = smoothstep(.53,.77,streak*.77+mq*.23)*(1.-smoothstep(.22,.86,flakes));
        float plasterGrey = dot(diffuseColor.rgb,vec3(.24,.61,.15));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb,vec3(plasterGrey)*vec3(1.17,1.11,1.05),.63)*1.31, lift*.82);
        diffuseColor.rgb *= (1.-splash*.33) * (1.-fallen*.30) * (1.-rain*.21);
        float tileIdx = floor(rainUV.z + .5);
        vec2 tile = vec2(mod(tileIdx, rainGrid.x), floor(tileIdx / rainGrid.x));
        vec2 rClamped = clamp(rainUV.xy, vec2(.021, .042), vec2(.979, .958));
        vec2 rMaxG = vec2(2.0 / 192.0, 2.0 / 96.0) / rainGrid;
        vec2 rDx = clamp(dFdx(rainUV.xy) / rainGrid, -rMaxG, rMaxG);
        vec2 rDy = clamp(dFdy(rainUV.xy) / rainGrid, -rMaxG, rMaxG);
        float gutter = step(.5, tileIdx) * textureGrad(rainMap, (tile + rClamped) / rainGrid, rDx, rDy).r;
        float wash = gutter * (.72+.58*streak+.38*(gq.r-.5));
        diffuseColor.rgb *= vec3(1.) - wash*vec3(.33,.35,.38);
        qHeight += lift*.158 - fallen*.233 + (flakes-.5)*.18;` : ''}
        ${name==='pave'||name==='stone' ? `
        float saltSrc = ageField + (gq.a - .73)*.141;
        float saltW = max(.0695, fwidth(saltSrc) * .75);
        float salt = smoothstep(.5835 - saltW, .5835 + saltW, saltSrc);
        float etchW = max(.1525, fwidth(gq.a) * .75);
        float etched = smoothstep(.5875 - etchW, .5875 + etchW, gq.a);
        diffuseColor.rgb *= (1.+salt*.19)*(.79+etched*.19);
        // Shallow mineral veins run through the porous limestone. The pale
        // lip and darker recess also affect the surface under grazing light.
        float vein = (1.-etched)*smoothstep(.36,.62,sq);
        diffuseColor.rgb *= 1.+vein*(.36*etched-.16);
        qHeight += etched*.165 - vein*.05;
        qRoughMod -= .09*salt*etched;` : ''}
        ${name==='wood' ? `
        float scuffSrc = mq*.59+gq.b*.29+gq.g*.12;
        float scuffW = max(.0545, fwidth(scuffSrc) * .75);
        float scuff = smoothstep(.5995 - scuffW, .5995 + scuffW, scuffSrc);
        diffuseColor.rgb += vec3(.064,.048,.032)*scuff;
        qHeight += (gq.g-.5)*.18;` : ''}`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        ${bump>0 ? `roughnessFactor = clamp(roughnessFactor + qRoughMod * ${(name==='metal'?.95:.68).toFixed(2)}, .16, .99);` : ''}`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${bump>0 ? `vec3 qdx = dFdx(-vViewPosition), qdy = dFdy(-vViewPosition);
        vec3 qR1 = cross(qdy,normal), qR2 = cross(normal,qdx);
        float qDet = dot(qdx,qR1);
        float qFoot = max(length(qdx), length(qdy));
        float qSeamOk = step(length(fwidth(q)), length(abs(qDx) + abs(qDy)) * 2.0 + 1e-4);
        float qGrazing = smoothstep(.06, .32, abs(dot(normal, normalize(vViewPosition))));
        float qBumpFade = (1. - smoothstep(.006, .032, qFoot)) * qSeamOk * qGrazing;
        vec2 qD = vec2(dFdx(qHeight),dFdy(qHeight)) * ${(bump*.024).toFixed(5)} * qBumpFade;
        vec3 qGrad = sign(qDet) * (qD.x*qR1 + qD.y*qR2);
        if(abs(qDet)>1e-9 && qBumpFade>1e-4){
          vec3 qSurf = qGrad / abs(qDet);
          float qLen = length(qSurf);
          if(qLen>.45) qSurf *= (.45 / qLen);
          normal = normalize(normal - qSurf);
        }` : ''}
        // world-detail-before-specular-aa
        vec3 qNdx = dFdx(normal), qNdy = dFdy(normal);
        float qSpecAA = clamp(.25 * (dot(qNdx, qNdx) + dot(qNdy, qNdy)), .0, .18);
        roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + qSpecAA, .0256, .9801));`);
      if(name==='glass')shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 facing=normalize(qN), toEye=normalize(cameraPosition-qP);
        vec3 turn=reflect(-toEye,facing);
        float edge=pow(1.-max(dot(toEye,facing),0.),3.0);
        float outside=smoothstep(-.29,.66,turn.y);
        vec3 sky=mix(vec3(.085,.095,.081),vec3(.26,.38,.53),outside);
        outgoingLight += sky*(.038+.44*edge)*(1.+wear*.6);
        #include <opaque_fragment>`);
    };
    materials[name]=mat;
  }
  return materials;
}

export function worldKit(scene,{paintTexture=paintMapTexture,batchGeometry=true}={}) {
  const rain=rainMarks();
  const layers = new Map(), blocks=[], mat = new T.Matrix4(), normalMat=new T.Matrix3();
  const p = new T.Vector3(), n = new T.Vector3(), at=new T.Vector3(), dir=new T.Vector3(), scale=new T.Vector3();
  const rotation=new T.Euler(), quat=new T.Quaternion(), up=new T.Vector3(0,1,0);
  const palette=new Map(), world=new T.Group(), art=artCatalogFor(world);
  const withArt=art?.withArt??((id,fn)=>fn());
  world.name='Ember Quay / static geometry';
  scene.add(world);
  function shadeAt(color) {
    if(color?.isColor)return color;
    let shade=palette.get(color);
    if(!shade){shade=new T.Color(color);palette.set(color,shade);}
    return shade;
  }
  function bucketAt(cx,cz,key) {
    const cell = `${Math.floor(cx/18)}:${Math.floor(cz/18)}/${key}`;
    let out=layers.get(cell);
    if(!out){
      out={key,p:new Grow(Float32Array),n:new Grow(Float32Array),c:new Grow(Float32Array),i:new Grow(Uint32Array)};
      if(art)out.ranges=[];
      layers.set(cell,out);
    }
    return out;
  }
  function record(out,primitive,count,vertexCount){
    if(count>0)out.ranges.push(art.record('geometry',{
      first:out.i.length,count,firstVertex:out.p.length/3,vertexCount,
      primitive,material:out.key,materialSlot:0,
    }));
  }
  function add(geom,key,color,cx,cz,primitive) {
    if(!batchGeometry)return;
    const shade=shadeAt(color),out=bucketAt(cx,cz,key);
    const base=out.p.length/3, position=geom.getAttribute('position'), normal=geom.getAttribute('normal');
    if(art)record(out,primitive,geom.index?.count??position.count,position.count);
    normalMat.getNormalMatrix(mat);
    for (let i=0;i<position.count;i++) {
      p.fromBufferAttribute(position,i).applyMatrix4(mat);
      n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMat);
      out.p.push3(p.x,p.y,p.z);out.n.push3(n.x,n.y,n.z);out.c.push3(shade.r,shade.g,shade.b);
      if(!geom.index)out.i.push(base+i);
    }
    if(geom.index)for (let i=0;i<geom.index.count;i++) out.i.push(base+geom.index.getX(i));
  }
  function mesh(geom,x,y,z,sx,sy,sz,rx,ry,rz,color,key='stone',primitive='mesh') {
    at.set(x,y,z);scale.set(sx,sy,sz);rotation.set(rx,ry,rz);quat.setFromEuler(rotation);
    mat.compose(at,quat,scale);add(geom,key,color,x,z,primitive);
  }
  function box(x,y,z,w,h,d,color,key='stone',yaw=0) {
    const large=Math.max(w,h,d),small=Math.min(w,h,d);
    const dressed=key==='stone'&&y>.14&&small>.09&&large<1.65&&large<small*6;
    mesh(dressed?dressedStone:cube,x,y,z,w,h,d,0,yaw,0,color,key,'box');
  }
  function cylGeom(t,b,s) {
    const ratio=t/b;
    const id=`${ratio.toFixed(4)}:${s}`;
    if(!cylinders.has(id))cylinders.set(id,projected(new T.CylinderGeometry(ratio,1,1,s)));
    return cylinders.get(id);
  }
  function cyl(x,y,z,t,b,h,color,key='stone',sides=12,yaw=0) {
    if (b<=0) {mesh(cylGeom(0,1,sides),x,y,z,t,h,t,Math.PI,yaw,0,color,key,'cylinder');return;}
    mesh(cylGeom(t,b,sides),x,y,z,b,h,b,0,yaw,0,color,key,'cylinder');
  }
  function rod(x1,y1,z1,x2,y2,z2,r,color,key='metal',sides=6) {
    const cx=(x1+x2)*.5,cy=(y1+y2)*.5,cz=(z1+z2)*.5;
    dir.set(x2-x1,y2-y1,z2-z1);const length=dir.length();if(length<1e-5)return;
    quat.setFromUnitVectors(up,dir.multiplyScalar(1/length));at.set(cx,cy,cz);scale.set(r,length,r);
    mat.compose(at,quat,scale);add(cylGeom(1,1,sides),key,color,cx,cz,'rod');
  }
  function sphere(x,y,z,rx,ry,rz,color,key='leaf',detail=1) {
    mesh(spheres[Math.min(3,Math.max(0,detail|0))],x,y,z,rx,ry,rz,0,0,0,color,key,'sphere');
  }
  function groundStone(cx,cz,outline,color,peak,bevel,phase,whole=true) {
    if(!batchGeometry)return;
    // A few weathered flags have lost a corner. Model both pieces so the
    // split follows the layout rather than repeating across a surface texture.
    if(whole&&outline.length>=4&&Math.sin(phase*13.7)>.978){
      const i=Math.floor(phase*17)%outline.length, corner=outline[i];
      const split=(v,t)=>[corner[0]+(v[0]-corner[0])*t,corner[1]+(v[1]-corner[1])*t];
      const a=split(outline[(i+outline.length-1)%outline.length],.30+.08*Math.cos(phase));
      const b=split(outline[(i+1)%outline.length],.27+.11*Math.sin(phase));
      const body=[...outline.slice(0,i),a,b,...outline.slice(i+1)], chip=[a,corner,b];
      for(const polygon of [body,chip]){
        const center=polygon.reduce(([x,z],p)=>[x+p[0],z+p[1]],[0,0]);
        groundStone(center[0]/polygon.length,center[1]/polygon.length,polygon,color,
          polygon===chip?peak-.006:peak,polygon===chip?bevel*.42:bevel,phase,false);
      }
      return;
    }
    const out=bucketAt(cx,cz,'pave'), shade=shadeAt(color), lo=[],hi=[];
    if(art){
      const count=3*(Math.max(0,outline.length-2)+2*outline.length);
      record(out,'groundStone',count,5*outline.length);
    }
    // Worn stones sit close to the mortar; only a few chipped shoulders open up the joint.
    const wear=.52+.19*(1+Math.sin(phase*1.7));
    for(let i=0;i<outline.length;i++){
      const [x,z]=outline[i],dx=cx-x,dz=cz-z,dist=Math.hypot(dx,dz)||1;
      const shift=(.94+.47*Math.sin(phase+i*153.7))*bevel*wear/dist;
      lo.push([x+dx*shift*.30,-.013,z+dz*shift*.30]);
      hi.push([x+dx*shift,peak+Math.sin(phase*2.7+i*2.33)*.0028,z+dz*shift]);
    }
    // A single facet for the crown and one for each bevel. Area weighting
    // avoids diagonal glints on very narrow triangles. The bevel darkens down
    // into the mortar without changing geometry or requiring a decal pass.
    function face(vertices,beveled) {
      const off=out.p.length/3,a=vertices[0];
      n.set(0,0,0);
      for(let i=2;i<vertices.length;i++){
        const b=vertices[i-1],c=vertices[i];
        p.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
        dir.set(c[0]-a[0],c[1]-a[1],c[2]-a[2]);
        n.add(p.cross(dir));
        out.i.push3(off,off+i-1,off+i);
      }
      n.normalize();
      for(let i=0;i<vertices.length;i++){
        const k=beveled&&i<2?.62:1, v=vertices[i];
        out.p.push3(v[0],v[1],v[2]);out.n.push3(n.x,n.y,n.z);
        out.c.push3(shade.r*k,shade.g*k,shade.b*k);
      }
    }
    face(hi,false);
    for(let i=0;i<hi.length;i++){
      const j=(i+1)%hi.length;
      face([lo[i],lo[j],hi[j],hi[i]],true);
    }
  }
  function block(minX,maxX,minZ,maxZ,top,bottom=0,surface) {
    const box={minX,maxX,minZ,maxZ,top,bottom};
    if(surface)box.surface=surface;
    blocks.push(box);
  }
  function flush() {
    if(!batchGeometry)return {batches:0,triangles:0};
    const ao=groundContact(blocks);
    const runoff=rain.bake(), materials=makeMaterials(ao,runoff);
    const stat={batches:layers.size,triangles:0};
    for(const [,out] of layers) {
      const geom=new T.BufferGeometry();
      geom.setAttribute('position',new T.BufferAttribute(out.p.trimmed(),3));
      geom.setAttribute('normal',packedXYZ(out.n.array.subarray(0,out.n.length),true));
      geom.setAttribute('color',packedXYZ(out.c.array.subarray(0,out.c.length),false));
      if(out.key==='plaster')geom.setAttribute('sillUV',runoff.attribute(geom.attributes.position,geom.attributes.normal));
      geom.setIndex(new T.BufferAttribute(indexArray(out.i),1));geom.computeBoundingSphere();geom.computeBoundingBox();
      const obj=new T.Mesh(geom,materials[out.key]||materials.stone);
      if(art)obj.userData.artAuditRanges=out.ranges;
      obj.receiveShadow=true;
      // Pavers and surface inlays do not cast into the very shallow grout.
      obj.castShadow=geom.boundingBox.max.y>.16 && out.key!=='water' && out.key!=='pave';
      world.add(obj);stat.triangles+=out.i.length/3;
    }
    layers.clear();return stat;
  }
  return {world,blocks,withArt,mesh,box,cyl,rod,sphere,groundStone,weatherSill:rain.sill,block,flush,paintTexture};
}

// No triangle traversal for the movement or hitscan paths. The same authored
// boxes also drive the radar, spawn legality and bot navigation.
export function collisionWorld(blocks,bounds) {
  function blocked(x,z,r=.32,bottom=.02,top=bottom+1.72) {
    if(x-r<bounds.minX||x+r>bounds.maxX||z-r<bounds.minZ||z+r>bounds.maxZ)return true;
    for(const b of blocks) {
      if(top<=b.bottom+.001||bottom>=b.top-.001)continue;
      if(x>b.minX-r&&x<b.maxX+r&&z>b.minZ-r&&z<b.maxZ+r){
        const dx=x-clamp(x,b.minX,b.maxX),dz=z-clamp(z,b.minZ,b.maxZ);
        if(dx*dx+dz*dz<r*r||(!r&&!dx&&!dz))return true;
      }
    }
    return false;
  }
  function trace(o,d,limit,details=false) {
    let best=limit,axis=-1,sign=0,hit=false;
    if(d.y<-.0001) {
      const t=-o.y/d.y;
      if(t>=0&&t<best) {best=t;axis=1;sign=1;hit=true;}
    }
    const invX=1/d.x,invY=1/d.y,invZ=1/d.z;
    for(const b of blocks) {
      let lo=0,hi=best,a=-1,s=0;
      if(Math.abs(d.x)<1e-9) {if(o.x<b.minX||o.x>b.maxX)continue;}
      else {
        const l=(b.minX-o.x)*invX,h=(b.maxX-o.x)*invX;
        if(Math.min(l,h)>lo) {lo=Math.min(l,h);a=0;s=d.x>0?-1:1;}
        hi=Math.min(hi,Math.max(l,h));if(hi<lo)continue;
      }
      if(Math.abs(d.y)<1e-9) {if(o.y<b.bottom||o.y>b.top)continue;}
      else {
        const l=(b.bottom-o.y)*invY,h=(b.top-o.y)*invY;
        if(Math.min(l,h)>lo) {lo=Math.min(l,h);a=1;s=d.y>0?-1:1;}
        hi=Math.min(hi,Math.max(l,h));if(hi<lo)continue;
      }
      if(Math.abs(d.z)<1e-9) {if(o.z<b.minZ||o.z>b.maxZ)continue;}
      else {
        const l=(b.minZ-o.z)*invZ,h=(b.maxZ-o.z)*invZ;
        if(Math.min(l,h)>lo) {lo=Math.min(l,h);a=2;s=d.z>0?-1:1;}
        hi=Math.min(hi,Math.max(l,h));if(hi<lo)continue;
      }
      if(lo<best){best=lo;axis=a;sign=s;hit=true;}
    }
    if(!details)return hit?best:Infinity;
    return hit?{distance:best,normal:new T.Vector3(axis===0?sign:0,axis===1?sign:0,axis===2?sign:0)}:null;
  }
  return {blocked,raycast:(o,d,max=100)=>trace(o,d,max),impact:(o,d,max=100)=>trace(o,d,max,true)};
}
