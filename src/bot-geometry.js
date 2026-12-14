import * as THREE from 'three';
import {width,height,faces} from './characters/face-atlas.js';
import {FACE_SCALE} from './characters/tailoring.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Roughness, metalness, grain and optional emission travel with the vertex
// colors so fabric, glass, hardware and lamps share one draw per segment.
export const CLOTH = [.90, .01, 1, 0];
export const WEBBING = [.93, .01, .72, 0];
export const RUBBER = [.68, .02, .28, 0];
export const METAL = [.34, .62, .16, 0];
export const SKIN = [.76, 0, .12, 0];
export const LEATHER = [.64, .02, .42, 0];
export const POLYMER = [.54, .08, .26, 0];
export const COATED = [.83, .005, .84, 0];
export const LENS = [.16, .28, .04, 0];
export const LAMP = [.32, .02, 0, 1.85];

// Profile rows are [height, half-width, half-depth, z-offset, x-offset].
// The seam is at the front (+Z); the rings are shared to keep normals smooth.
function loft(profile, { sides = 14, squareness = 1, folds = [], sculpt, sewn } = {}) {
  const positions = [], tones = [], panels = [], indices = [];
  const arc = (v) => Math.sign(v) * Math.pow(Math.abs(v), squareness);
  for (const [y, rx, rz, z = 0, x = 0] of profile) {
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      let dr = 0, tone = 1;
      for (const [center, toward, height, breadth, width, slope = 0] of folds) {
        const delta = angle - toward;
        const around = Math.atan2(Math.sin(delta), Math.cos(delta));
        const v = (y - center - around*slope) / breadth;
        const u = around / width;
        if (Math.abs(v) > 2.6 || Math.abs(u) > 2.6) continue;
        const across = Math.exp(-u*u);
        const ridge = Math.exp(-v*v) - .60*Math.exp(-Math.pow(v+.92, 2)*1.8);
        dr += height*across*ridge;
        tone *= 1 + across*(height>.014 ? .34 : .18)*ridge;
      }
      const px = x + (rx + dr) * arc(sin), pz = z + (rz + dr) * arc(cos);
      const [sx, sy, sz, shade = 1] = sculpt?.(px, y, pz, angle, cos, sin) ?? [px, y, pz];
      positions.push(sx, sy, sz);
      tones.push(tone*shade);
      if (sewn) panels.push(sewn(y,angle));
    }
  }
  for (let r = 0; r < profile.length-1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r*sides + i, b = r*sides + (i+1)%sides;
      indices.push(a,b,a+sides, b,b+sides,a+sides);
    }
  }
  for (const r of [0, profile.length-1]) {
    const base = r*sides, center = positions.length/3;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < sides; i++) {
      x += positions[(base+i)*3];y += positions[(base+i)*3+1];z += positions[(base+i)*3+2];
      positions.push(positions[(base+i)*3],positions[(base+i)*3+1],positions[(base+i)*3+2]);
      tones.push(tones[base+i]);
      if (sewn) panels.push(panels[base+i]);
    }
    positions.push(x/sides,y/sides,z/sides);tones.push(1);
    if (sewn) panels.push(-1);
    const c = center+sides;
    for (let i = 0; i < sides; i++) {
      if (r === 0) indices.push(c, center+(i+1)%sides, center+i);
      else indices.push(c, center+i, center+(i+1)%sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tone',new THREE.Float32BufferAttribute(tones,1));
  if (sewn) geometry.setAttribute('botPanel',new THREE.Float32BufferAttribute(panels,1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createBotGeometry() {
  const pad = loft([[-.5,.37,.37],[-.24,.50,.50],[.29,.47,.47],[.5,.34,.37]],
    { sides: 10, squareness: .54 }).rotateX(Math.PI/2);
  const geos = {
    box: new THREE.BoxGeometry(1,1,1), pad,
    soft: new THREE.SphereGeometry(.5,12,8),
    round: new THREE.CylinderGeometry(.5,.5,1,12),
  };
  const texels=new Uint8Array(width*height*faces.length*4);
  faces.forEach(([pal,idx],layer)=>{const rgb=atob(pal),data=atob(idx);
    for(let i=0;i<data.length;i++){const p=data.charCodeAt(i)*3,k=(layer*width*height+i)*4;
      texels[k]=rgb.charCodeAt(p);texels[k+1]=rgb.charCodeAt(p+1);texels[k+2]=rgb.charCodeAt(p+2);texels[k+3]=255;}});
  const complexion=new THREE.DataTexture(texels,width,height*faces.length);complexion.colorSpace=THREE.SRGBColorSpace;
  complexion.minFilter=THREE.LinearMipmapLinearFilter;complexion.magFilter=THREE.LinearFilter;complexion.generateMipmaps=true;complexion.wrapS=THREE.RepeatWrapping;complexion.needsUpdate=true;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .90, metalness: .02, shadowSide: THREE.BackSide });
  const invFaceScale = (1 / FACE_SCALE).toFixed(5);
  material.onBeforeCompile = shader => {
    shader.uniforms.botFaceAtlas={value:complexion};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 botFinish;
        attribute float botPanel;
        attribute float botZone;
        varying float vBotPanel;
        varying float vBotZone;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;
        varying vec3 vBotWorldNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBotFinish = botFinish;
        vBotPanel = botPanel;
        vBotZone = botZone;
        vBotPosition = position;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vBotWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D botFaceAtlas;
        varying float vBotPanel;
        varying float vBotZone;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;
        varying vec3 vBotWorldNormal;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Dual-scale woven loom + tactical ripstop check fabric grain & dye mottling.
        // Band-limit every periodic pattern strictly below Nyquist (fwidth < 0.25 cycles/px)
        // with mean-preserving fade so moving bots and rotating cameras never shimmer or Moiré.
        vec3 grainP = vBotPosition * 1260.0;
        vec3 grainFW = fwidth(grainP);
        float grainAA = 1.0 - smoothstep(0.35, 1.35, max(grainFW.x, max(grainFW.y, grainFW.z)));
        vec3 thread = cos(grainP + sin(grainP.yzx * 0.31));
        vec3 dyeP = vBotPosition * 72.0;
        vec3 dyeFW = fwidth(dyeP);
        float dyeAA = 1.0 - smoothstep(0.60, 1.80, max(dyeFW.x, max(dyeFW.y, dyeFW.z)));
        float mottling = dyeAA * sin(dyeP.x + cos(dyeP.z * 1.4)) * cos(dyeP.y - dyeP.z * 0.8);
        vec2 loomUV = vec2(vBotPosition.x + 0.62*vBotPosition.z, vBotPosition.y + 0.29*vBotPosition.z) * 152.8;
        vec2 loomFW = fwidth(loomUV);
        vec2 warp = 1.0 - smoothstep(vec2(0.04), vec2(0.10) + loomFW*0.75, abs(fract(loomUV)-0.5));
        float loomAA = 1.0 - smoothstep(0.06, 0.22, max(loomFW.x, loomFW.y));
        float grid = mix(0.14, max(warp.x, warp.y), loomAA) * (1.0 - smoothstep(0.12, 0.32, max(loomFW.x, loomFW.y)));
        vec2 ripUV = vec2(vBotPosition.x + 0.45*vBotPosition.z, vBotPosition.y) * 165.0;
        vec2 ripFW = fwidth(ripUV);
        vec2 ripLine = 1.0 - smoothstep(vec2(0.04), vec2(0.10) + ripFW*0.75, abs(fract(ripUV)-0.5));
        float ripAA = 1.0 - smoothstep(0.06, 0.22, max(ripFW.x, ripFW.y));
        float ripstop = mix(0.12, max(ripLine.x, ripLine.y), ripAA) * (1.0 - smoothstep(0.12, 0.32, max(ripFW.x, ripFW.y)));
        float wear = (0.105*mottling + 0.17*grid + 0.065*ripstop + 0.11*grainAA*thread.x*thread.y*thread.z) * max(0.0,vBotFinish.z);
        if (vBotFinish.w < -6.0 && vBotFinish.z > 0.0) {
          vec2 bias=vec2(vBotPosition.x*.77+vBotPosition.y*.42+vBotPosition.z*.38,vBotPosition.y*.83-vBotPosition.x*.48+vBotPosition.z*.25)*48.0;
          vec2 biasFW=fwidth(bias);
          vec2 biasAA=1.0-smoothstep(vec2(0.08),vec2(0.28),biasFW);
          vec2 band=mix(vec2(0.14),1.0-smoothstep(vec2(.045),vec2(.078)+biasFW*.75,abs(fract(bias)-.5)),biasAA);
          diffuseColor.rgb*=.82+.32*band.x+.20*band.y;
        }
        if (vBotFinish.z < -0.5) {
          vec3 p=vBotPosition*${invFaceScale};
          float u=atan(p.x,p.z-.0162)/6.2831853+.5;
          float v=clamp((p.y/.108+.31)/3.0,.005,.995);
          diffuseColor.rgb *= texture2D(botFaceAtlas,vec2(u,(v+(-vBotFinish.w-1.0))/3.0)).rgb;
          vec3 pores=p*1350.0;
          float follicles=sin(pores.y+sin(pores.x*1.7))*cos(pores.x+pores.z+sin(pores.y*0.84));
          float cheekLine=0.085+0.62*abs(p.x)+0.003*sin(82.0*p.x+25.0*p.z);
          float beard=(1.0-smoothstep(cheekLine-.008,cheekLine+.003,p.y))*smoothstep(.038,.096,p.z)*smoothstep(.010,.052,p.y);
          float aa=1.0-smoothstep(.4,3.0,length(fwidth(pores)));
          diffuseColor.rgb *= 1.0 - beard*(0.10+0.24*aa*smoothstep(-.40,.55,follicles));
          diffuseColor.rgb *= 1.0 + aa*.024*follicles;
        }
        // Double-stitched reinforcement insert seams on elbows & knees.
        float aa = max(0.0008, fwidth(vBotPanel));
        float panel = smoothstep(-aa, aa, vBotPanel);
        float welt = 1.0 - smoothstep(0.0015, 0.0015 + aa, abs(vBotPanel + 0.003));
        float stitch = (1.0 - smoothstep(0.0009, 0.0009 + aa, abs(vBotPanel - 0.004))) * (1.0 - smoothstep(0.002, 0.016, aa));
        float dash = 0.76 + 0.24 * smoothstep(-0.2, 0.2, sin(dot(vBotPosition, vec3(485.0, 311.0, 373.0))));
        diffuseColor.rgb *= (1.0 + wear) * mix(vec3(1.0), vec3(0.68, 0.72, 0.75), panel) * (1.0 - 0.20*welt);
        diffuseColor.rgb += 0.042 * dash * stitch * vec3(0.96, 0.90, 0.78);
        // Subtle solid head-shoulder value hierarchy (100% opaque matte fabric).
        diffuseColor.rgb *= (1.0 + 0.08 * vBotZone);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(vBotFinish.x + wear * 0.30 + panel * 0.06, 0.16, 0.98);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = clamp(vBotFinish.y, 0.0, 0.85);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * max(0.0,vBotFinish.w);`)
      .replace('#include <dithering_fragment>', `
        // Automatic restrained CS2-style solid rim contrast separation (<= 0.195 max).
        // Adapts automatically to camera distance & local shadow darkness; zero transparency.
        vec3 rimV = normalize(vViewPosition);
        vec3 rimN = normalize(normal);
        vec3 rimWN = normalize(vBotWorldNormal);
        float rimNdotV = clamp(dot(rimN, rimV), 0.0, 1.0);
        float rimDistT = smoothstep(3.5, 14.0, length(vViewPosition));
        float litLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float darkLit = 1.0 - smoothstep(0.08, 0.34, litLuma);
        // 1) Solid diffuse shadow lift in dark urban alleys (preserves weave & folds).
        float fillAmt = darkLit * mix(0.026, 0.062, rimDistT) * (0.55 + 0.45 * vBotZone);
        gl_FragColor.rgb += (gl_FragColor.rgb * 0.62 + vec3(0.64, 0.71, 0.78) * 0.38) * fillAmt;
        // 2) Restrained outer grazing catchlight strictly capped <= 0.195.
        float rimF = pow(1.0 - rimNdotV, mix(3.45, 2.65, rimDistT));
        float rimEdge = smoothstep(0.25, 0.88, rimF);
        float rimUp = 0.54 + 0.46 * clamp(rimWN.y * 0.5 + 0.5, 0.0, 1.0);
        float rimZone = mix(0.66, 1.22, vBotZone);
        float maxRim = mix(0.14, 0.195, rimDistT);
        float rimGain = mix(mix(0.08, 0.14, darkLit), mix(0.14, 0.195, darkLit), rimDistT);
        vec3 rimTint = mix(gl_FragColor.rgb * 1.40 + vec3(0.055), vec3(0.87, 0.90, 0.93), 0.58);
        gl_FragColor.rgb += min(rimTint * (rimEdge * rimUp * rimZone * rimGain), vec3(maxRim));
        #include <dithering_fragment>`);
  };
  const batches = [];
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const quat = new THREE.Quaternion(), euler = new THREE.Euler();

  function builder(parent, name, defaultZone = .48) {
    const group = new THREE.Group();
    group.name = name;
    parent.add(group);
    const chunks = [];
    function add(geometry, tint, finish, zone = defaultZone) {
      const normals = geometry.attributes.normal, tone = geometry.attributes.tone, dye = geometry.attributes.dye;
      const colors = new Float32Array(normals.count*3), finishes = new Float32Array(normals.count*4);
      const zones = new Float32Array(normals.count).fill(zone);
      color.setHex(tint);
      for (let i = 0; i < normals.count; i++) {
        const lit = (.95 + normals.getY(i)*.068 + normals.getZ(i)*.025)*(tone?.getX(i) ?? 1);
        colors[i*3] = color.r*lit*(dye?.getX(i) ?? 1);
        colors[i*3+1] = color.g*lit*(dye?.getY(i) ?? 1);
        colors[i*3+2] = color.b*lit*(dye?.getZ(i) ?? 1);
        finishes.set(finish.length === 4 ? finish : [finish[0], finish[1], finish[2], 0], i*4);
      }
      geometry.deleteAttribute('uv');
      geometry.deleteAttribute('tone');
      geometry.deleteAttribute('dye');
      geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
      geometry.setAttribute('botFinish',new THREE.BufferAttribute(finishes,4));
      geometry.setAttribute('botZone',new THREE.BufferAttribute(zones,1));
      if (!geometry.hasAttribute('botPanel')) {
        geometry.setAttribute('botPanel',new THREE.BufferAttribute(new Float32Array(normals.count).fill(-1),1));
      }
      chunks.push(geometry);
    }
    function part(shape, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, finish = WEBBING, zone = defaultZone) {
      const geometry = geos[shape].clone();
      matrix.compose(pos.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz)),scale.set(w,h,d));
      add(geometry.applyMatrix4(matrix),tint,finish,zone);
    }
    function form(tint, rows, options = {}, finish = CLOTH, zone = defaultZone) {
      const mesh = loft(rows,options);
      if (options.tension) {
        const bunched = loft(rows,{...options,folds:[...(options.folds ?? []),...options.tension]});
        for (const key of ['position','normal']) {
          const delta = bunched.attributes[key], base = mesh.attributes[key];
          for (let i=0;i<delta.array.length;i++) delta.array[i] -= base.array[i];
          mesh.morphAttributes[key] = [delta];
        }
        mesh.morphTargetsRelative = true;
        bunched.dispose();
      }
      add(mesh,tint,finish,zone);
    }
    function plate(tint, outline, depth, x, y, z, rx = 0, ry = 0, rz = 0, finish = POLYMER, bow = 0, zone = defaultZone) {
      const shape = new THREE.Shape();
      outline.forEach(([u,v],i)=>i ? shape.lineTo(u,v) : shape.moveTo(u,v));
      shape.closePath();
      const bevel = Math.min(depth*.26,.004);
      const source = new THREE.ExtrudeGeometry(shape,{depth:Math.max(.001,depth-2*bevel),bevelThickness:bevel,
        bevelSize:bevel,bevelSegments:2,curveSegments:2});
      source.deleteAttribute('uv');
      source.translate(0,0,bevel-depth*.5);
      if (bow) {
        const verts = source.attributes.position, normal = source.attributes.normal;
        for (let i=0;i<verts.count;i++) {
          const u = verts.getX(i);
          verts.setZ(i,verts.getZ(i)-u*u*bow);
          pos.set(normal.getX(i)+2*u*bow*normal.getZ(i),normal.getY(i),normal.getZ(i)).normalize();
          normal.setXYZ(i,pos.x,pos.y,pos.z);
        }
      }
      const geometry = mergeVertices(source);
      source.dispose();
      matrix.compose(pos.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz)),scale.set(1,1,1));
      add(geometry.applyMatrix4(matrix),tint,finish,zone);
    }
    function piping(tint, knots, radius = .0025, finish = WEBBING, zone = defaultZone) {
      const curve = new THREE.CatmullRomCurve3(knots.map(p => new THREE.Vector3(...p)));
      // Straight stretches (e.g. laces) need only the two end rings.
      const steps = knots.length === 2 ? 1 : (knots.length-1)*2;
      add(new THREE.TubeGeometry(curve,steps,radius,5,false),tint,finish,zone);
    }
    function finish() {
      if (chunks.some(geometry=>geometry.morphTargetsRelative)) {
        for (const geometry of chunks) {
          if (geometry.morphTargetsRelative) continue;
          const length = geometry.attributes.position.array.length;
          geometry.morphTargetsRelative = true;
          for (const key of ['position','normal']) geometry.morphAttributes[key] = [new THREE.BufferAttribute(new Float32Array(length),3)];
        }
      }
      const geometry = mergeGeometries(chunks);
      for (const chunk of chunks) chunk.dispose();
      batches.push(geometry);
      const mesh = new THREE.Mesh(geometry,material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return group;
    }
    return { part, form, plate, piping, finish,
      surface:(geometry,tint,finish=CLOTH,zone=defaultZone)=>add(geometry,tint,finish,zone) };
  }

  function dispose() {
    for (const geometry of Object.values(geos)) geometry.dispose();
    for (const geometry of batches) geometry.dispose();
    complexion.dispose();material.dispose();
  }
  return { builder, material, dispose };
}
