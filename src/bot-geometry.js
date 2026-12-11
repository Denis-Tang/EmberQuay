import * as THREE from 'three';
import {width,height,faces} from './characters/face-atlas.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Roughness, metalness, grain and optional emission travel with the vertex
// colors so fabric, glass, hardware and lamps share one draw per segment.
export const CLOTH = [.87, .01, 1];
export const WEBBING = [.93, .01, .64];
export const RUBBER = [.68, .02, .28];
export const METAL = [.39, .46, .18];
export const SKIN = [.78, 0, .13];
export const LEATHER = [.70, .015, .43];
export const POLYMER = [.54, .09, .29];
export const COATED = [.83, .005, .84];
export const LENS = [.20, .20, .04];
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
        const ridge = Math.exp(-v*v) - .61*Math.exp(-((v+.92)**2)*1.8);
        dr += height*across*ridge;
        tone *= 1 + across*(height>.014 ? .36 : .18)*ridge;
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
      // Duplicate the caps' edges so their normals do not flatten the sides.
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
    { sides: 8, squareness: .54 }).rotateX(Math.PI/2);
  const geos = {
    box: new THREE.BoxGeometry(1,1,1), pad,
    soft: new THREE.SphereGeometry(.5,8,6),
    round: new THREE.CylinderGeometry(.5,.5,1,10),
  };
  const texels=new Uint8Array(width*height*faces.length*4);
  faces.forEach(([pal,idx],layer)=>{const rgb=atob(pal),data=atob(idx);
    for(let i=0;i<data.length;i++){const p=data.charCodeAt(i)*3,k=(layer*width*height+i)*4;
      texels[k]=rgb.charCodeAt(p);texels[k+1]=rgb.charCodeAt(p+1);texels[k+2]=rgb.charCodeAt(p+2);texels[k+3]=255;}});
  const complexion=new THREE.DataTexture(texels,width,height*faces.length);complexion.colorSpace=THREE.SRGBColorSpace;
  complexion.minFilter=THREE.LinearMipmapLinearFilter;complexion.magFilter=THREE.LinearFilter;complexion.generateMipmaps=true;complexion.wrapS=THREE.RepeatWrapping;complexion.needsUpdate=true;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.botFaceAtlas={value:complexion};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 botFinish;
        attribute float botPanel;
        varying float vBotPanel;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBotFinish = botFinish;
        vBotPanel = botPanel;
        vBotPosition = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D botFaceAtlas;
        varying float vBotPanel;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 grainP = vBotPosition * 1240.0;
        float grainAA = 1.0 - smoothstep(0.45, 2.25, length(fwidth(grainP)));
        vec3 thread = cos(grainP + sin(grainP.yzx * 0.31));
        vec3 dyeP = vBotPosition * 73.0;
        float mottling = sin(dyeP.x + cos(dyeP.z * 1.4)) * cos(dyeP.y - dyeP.z * 0.8);
        vec2 loom = vec2(vBotPosition.x + 0.62*vBotPosition.z, vBotPosition.y + 0.29*vBotPosition.z) * 960.0;
        vec2 warp = 1.0 - smoothstep(vec2(0.035), vec2(0.09) + fwidth(loom)*0.5, abs(fract(loom / 6.283)-0.5));
        float grid = max(warp.x,warp.y)*(1.0-smoothstep(0.18,1.6,length(fwidth(loom))));
        float wear = (0.115*mottling + 0.19*grid + 0.12*grainAA*thread.x*thread.y*thread.z) * max(0.0,vBotFinish.z);
        if (vBotFinish.w < -6.0 && vBotFinish.z > 0.0) {
          vec2 bias=vec2(vBotPosition.x*.77+vBotPosition.y*.42+vBotPosition.z*.38,vBotPosition.y*.83-vBotPosition.x*.48+vBotPosition.z*.25)*45.0;
          vec2 band=1.0-smoothstep(vec2(.045),vec2(.078)+fwidth(bias)*.64,abs(fract(bias)-.5));
          diffuseColor.rgb*=.81+.35*band.x+.22*band.y;
        }
        if (vBotFinish.z < -0.5) {
          vec3 p=vBotPosition;
          float u=atan(p.x,p.z-.0162)/6.2831853+.5;
          float v=clamp((p.y/.108+.31)/3.0,.005,.995);
          diffuseColor.rgb *= texture2D(botFaceAtlas,vec2(u,(v+(-vBotFinish.w-1.0))/3.0)).rgb;
          vec3 pores=p*1350.0;
          float follicles=sin(pores.y+sin(pores.x*1.7))*cos(pores.x+pores.z+sin(pores.y*0.84));
          float cheekLine=0.085+0.62*abs(p.x)+0.003*sin(82.0*p.x+25.0*p.z);
          float beard=(1.0-smoothstep(cheekLine-.008,cheekLine+.003,p.y))*smoothstep(.038,.096,p.z)*smoothstep(.010,.052,p.y);
          float aa=1.0-smoothstep(.4,3.0,length(fwidth(pores)));
          diffuseColor.rgb *= 1.0 - beard*(0.12+0.31*aa*smoothstep(-.40,.55,follicles));
          diffuseColor.rgb *= 1.0 + aa*.028*follicles;
        }
        // The signed cloth-panel edge is interpolated on the existing mesh.
        // Two narrow bands give the raised thread and the recessed seam lip.
        float aa = max(0.0008, fwidth(vBotPanel));
        float panel = smoothstep(-aa, aa, vBotPanel);
        float welt = 1.0 - smoothstep(0.0015, 0.0015 + aa, abs(vBotPanel + 0.003));
        float stitch = (1.0 - smoothstep(0.0009, 0.0009 + aa, abs(vBotPanel - 0.004))) * (1.0 - smoothstep(0.002, 0.016, aa));
        float dash = 0.76 + 0.24 * smoothstep(-0.2, 0.2, sin(dot(vBotPosition, vec3(485.0, 311.0, 373.0))));
        diffuseColor.rgb *= (1.0 + wear) * mix(vec3(1.0), vec3(0.48, 0.56, 0.59), panel) * (1.0 - 0.19*welt);
        diffuseColor.rgb += 0.047 * dash * stitch * vec3(1.0, 0.91, 0.74);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(vBotFinish.x + wear * 0.36 + panel * 0.08, 0.18, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vBotFinish.y;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * max(0.0,vBotFinish.w);`);
  };
  const batches = [];
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const quat = new THREE.Quaternion(), euler = new THREE.Euler();

  function builder(parent, name) {
    const group = new THREE.Group();
    group.name = name;
    parent.add(group);
    const chunks = [];
    function add(geometry, tint, finish) {
      const normals = geometry.attributes.normal, tone = geometry.attributes.tone, dye = geometry.attributes.dye;
      const colors = new Float32Array(normals.count*3), finishes = new Float32Array(normals.count*4);
      color.setHex(tint);
      for (let i = 0; i < normals.count; i++) {
        const lit = (.95 + normals.getY(i)*.065 + normals.getZ(i)*.024)*(tone?.getX(i) ?? 1);
        colors[i*3] = color.r*lit*(dye?.getX(i) ?? 1);
        colors[i*3+1] = color.g*lit*(dye?.getY(i) ?? 1);
        colors[i*3+2] = color.b*lit*(dye?.getZ(i) ?? 1);
        finishes.set(finish,i*4);
      }
      geometry.deleteAttribute('uv');
      geometry.deleteAttribute('tone');
      geometry.deleteAttribute('dye');
      geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
      geometry.setAttribute('botFinish',new THREE.BufferAttribute(finishes,4));
      if (!geometry.hasAttribute('botPanel')) {
        geometry.setAttribute('botPanel',new THREE.BufferAttribute(new Float32Array(normals.count).fill(-1),1));
      }
      chunks.push(geometry);
    }
    function part(shape, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, finish = WEBBING) {
      const geometry = geos[shape].clone();
      matrix.compose(pos.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz)),scale.set(w,h,d));
      add(geometry.applyMatrix4(matrix),tint,finish);
    }
    function form(tint, rows, options, finish = CLOTH) {
      const mesh = loft(rows,options);
      if (options.tension) {
        // Bake the compressed cloth once. Articulation drives one morph weight;
        // the attached hard parts keep their positions and there are no new draws.
        const bunched = loft(rows,{...options,folds:[...(options.folds ?? []),...options.tension]});
        for (const key of ['position','normal']) {
          const delta = bunched.attributes[key], base = mesh.attributes[key];
          for (let i=0;i<delta.array.length;i++) delta.array[i] -= base.array[i];
          mesh.morphAttributes[key] = [delta];
        }
        mesh.morphTargetsRelative = true;
        bunched.dispose();
      }
      add(mesh,tint,finish);
    }
    // A beveled cut pattern in XY; optional bow wraps it around a face or torso.
    function plate(tint, outline, depth, x, y, z, rx = 0, ry = 0, rz = 0, finish = POLYMER, bow = 0) {
      const shape = new THREE.Shape();
      outline.forEach(([u,v],i)=>i ? shape.lineTo(u,v) : shape.moveTo(u,v));
      shape.closePath();
      const bevel = Math.min(depth*.24,.004);
      const source = new THREE.ExtrudeGeometry(shape,{depth:depth-2*bevel,bevelThickness:bevel,
        bevelSize:bevel,bevelSegments:1,curveSegments:1});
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
      add(geometry.applyMatrix4(matrix),tint,finish);
    }
    function piping(tint, knots, radius = .0025, finish = WEBBING) {
      const curve = new THREE.CatmullRomCurve3(knots.map(p => new THREE.Vector3(...p)));
      add(new THREE.TubeGeometry(curve,knots.length*2,radius,4,false),tint,finish);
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
      surface:(geometry,tint,finish=CLOTH)=>add(geometry,tint,finish) };
  }

  function dispose() {
    for (const geometry of Object.values(geos)) geometry.dispose();
    for (const geometry of batches) geometry.dispose();
    complexion.dispose();material.dispose();
  }
  return { builder, material, dispose };
}
