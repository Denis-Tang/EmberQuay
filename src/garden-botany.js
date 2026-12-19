import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';
import { paintMapTexture } from './map-texture.js';
import { coverAtlas } from './cover-art.js';

// Each quarter holds one botanical element, never a photograph of a planting.
// Fold the blade along the midrib and curl the tip in depth. Keep a single
// mipmapped material, but cull the beds behind the camera in 13 m cells.
export function botanicalAtlas(k) {
  const backing = coverAtlas(k,'Sky Bloom / botanical glass',{light:.12,roughness:.85});
  const catalog = artCatalogFor(k.world), cells = new Map();
  const name = 'Sky Bloom / living collections';
  function leaf(f, tile, x, y, z, width, length, angle, curl, tint, light) {
    const cell = Math.floor(f.px(x,z)/13)+4*Math.floor(f.pz(x,z)/13);
    if (!cells.has(cell)) cells.set(cell,{positions:[],uv:[],colors:[],indices:[],ranges:[]});
    const {positions,uv,colors,indices,ranges} = cells.get(cell);
    const first = indices.length, firstVertex = positions.length/3;
    const c = Math.cos(angle), s = Math.sin(angle), color = new T.Color(tint);
    const rows = length<.25 ? 2 : tile===0 ? 5 : 4;
    for (let j=0; j<=rows; j++) {
      const t = j/rows, bend = Math.sin(t*Math.PI);
      for (const side of [-1,0,1]) {
        const span = width*.5*side, along = length*(t+.07*bend);
        const u = T.MathUtils.clamp(x+span*c+along*s,-f.limit,f.limit);
        const b = Math.min(f.top,y+along*c-span*s);
        const v = Math.min(f.front,z+curl*(.35*t+.65*t*t)+Math.min(.037,width*.11)*bend*(side===0 ? 1 : -.45));
        positions.push(f.px(u,v),b,f.pz(u,v));
        uv.push(((tile%2)*512+256+side*248)/1024,1-(Math.floor(tile/2)*512+504-496*t)/1024);
        // Contact shade at the root, soft transmitted light at the edge.
        const height = T.MathUtils.clamp((b-f.soil)/f.height,0,1);
        const sky = .2+.8*Math.sqrt(height);
        const beam = Math.exp(-(((u+.48*b-f.sun)/.48)**2));
        const l = light*(.39+.61*t+.09*bend)*(1+.14*side)*sky;
        const warm = tile===3 ? 1.35 : .82;
        colors.push(color.r*l*warm*(.85+beam*.95),color.g*l*warm*(.8+beam*.65),color.b*l*(1.12+beam*.14));
        if (j && side!==-1) {
          const n = positions.length/3-1;
          indices.push(n-4,n-3,n-1,n-3,n,n-1);
        }
      }
    }
    if (catalog) ranges.push(catalog.record('geometry',{part:'botany',material:name,materialSlot:0,
      first,firstVertex,count:indices.length-first,vertexCount:positions.length/3-firstVertex}));
  }
  function flush() {
    const stat = backing.flush();
    let map;
    if (k.paintTexture===paintMapTexture) {
      stat.ready = new Promise((resolve,reject)=>{
        map = new T.TextureLoader().load('/art/garden/botany.webp',resolve,undefined,reject);
      });
    } else map = k.paintTexture(1024,1024);
    if (map) {
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
    }
    const material = new T.MeshStandardMaterial({name,map,vertexColors:true,side:T.DoubleSide,
      roughness:.69,alphaTest:.34,alphaToCoverage:true});
    material.onBeforeCompile = shader=>{
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.26,.31,.22);`)
        .replace('#include <opaque_fragment>', `
          // Suppress the contrast of tiny leaf edges beyond the near beds.
          float distanceFade = smoothstep(7.,24.,length(vViewPosition));
          outgoingLight = mix(outgoingLight,vec3(.043,.107,.062),.53*distanceFade);
          #include <opaque_fragment>`);
    };
    for (const {positions,uv,colors,indices,ranges} of cells.values()) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(geometry,material);
      mesh.name = name;
      mesh.receiveShadow = true;
      if (catalog) mesh.userData.artAuditRanges = ranges;
      k.world.add(mesh);
      stat.batches++;
      stat.triangles += indices.length/3;
    }
    return stat;
  }
  return {panel:backing.panel,leaf,flush};
}

// A continuous bed, with one off-centre flowering stem rather than one
// identical potted specimen per pane. Positive Z faces the glass.
export function plantBed(atlas,f,key,rng,w,lo,h,depth) {
  const fern = key==='FERNS', palm = key==='PALMS', citrus = key==='CITRUS';
  const focus = (rng()>.5 ? 1 : -1)*w*(.12+rng()*.19);
  const bed = {...f,limit:w*.5-.012,top:lo+h-.025,front:-.03,soil:lo,height:h,sun:focus+.48*(lo+h*.6)};
  const leaf = (...args)=>atlas.leaf(bed,...args);
  const groups = Math.ceil(w/.54);
  for (let i=0;i<groups;i++) {
    const x = w*((i+.32+rng()*.36)/groups-.5), y = lo+.05;
    const canopy = .43+.33*rng()+.19*Math.cos(5*(x-focus)/w);
    const l = h*canopy;
    // Deep green silhouette behind a brighter staggered middle storey.
    for (let j=-2;j<=2;j++) {
      const a = j*(.24+rng()*.24)+.15*(rng()-.5);
      const tile = (fern || palm) && j%2===0 ? 0 : 2;
      const length = l*(.69+rng()*.51);
      leaf(tile,x,y,-depth*.87,Math.min(.64,length*(tile ? .59 : .26)),length,a,depth*(.18+rng()*.31),
        j%2 ? 0x92e5bc : 0xc3eab8,.48+rng()*.52);
    }
    for (let j=0;j<7;j++) {
      const tile = (fern || palm) && j%3 ? 0 : j%3 ? 2 : 1;
      const length = (.18+rng()*.39)*Math.min(h,1.72);
      leaf(tile,x,y,-depth*(.49+.12*rng()),length*(tile===0 ? .32 : .5+rng()*.27),length,
        (rng()-.5)*2.9,depth*(.11+rng()*.22),j%2 ? 0x87e3df : 0xeaf2ba,.68+rng()*.54);
    }
    // Trailing leaves spill from a shaded ledge on one side only.
    if (x*focus<0 && Math.abs(x)>w*.23) {
      for (let j=0;j<5;j++) leaf(j%2 ? 0 : 1,x,lo+h,-depth*.7,.12+rng()*.15,
        h*(.12+rng()*.34),Math.PI+(rng()-.5)*1.7,.12,0xb8ed9a,.72);
    }
  }
  const palette = fern ? [0xffeee2,0xffc886] : palm ? [0xff8655,0xf45225] : citrus ? [0xfff5cc,0xffcf75] : [0xffa6cc,0xe75995];
  const sprays = Math.max(1,Math.ceil(w/1.25));
  for (let i=0;i<sprays;i++) {
    const root = i===0 ? focus : (rng()-.5)*w*.68;
    const rise = h*(i===0 ? .83 : .42+rng()*.31), dir = root>0 ? -1 : 1;
    const reach = Math.min(w*.34,rise*.62);
    const at = t=>[root+dir*reach*t*t,lo+.05+rise*(1.6*t-.65*t*t),-depth*(.44-.18*t)];
    for (let j=1;j<=9;j++) {
      f.rod(...at((j-1)/9),...at(j/9),.009,0x687435,'leaf',5);
      if (j<4) continue;
      const [x,y,z] = at(j/9), sign = j%2 ? 1 : -1;
      const r = Math.min(.155,h*.105)*(1.36-j*.068)*(.87+rng()*.22);
      const u = x+sign*r*.68, b = y+r*.22;
      f.rod(x,y,z,u,b,z+.02,.007,0x6f803d,'leaf',4);
      if (citrus && j%2) {
        f.ball(u,b,z+.018,r*.74,r*.79,r*.74,0xf99216,'leaf',1);
        leaf(2,u,b+r*.6,z,r*.67,r*1.25,sign*1.24,.04,0xceef92,1);
      } else {
        const twist = rng()*.74-.37;
        for (let p=0;p<5;p++) {
          const broad = p>=3;
          const a = twist+(broad ? (p===3 ? 1.18 : -1.18) : p*2.094);
          leaf(3,u,b,z+.02+(broad ? .012 : 0),r*(broad ? 1.18 : .74),r*(broad ? 1.04 : .91),a,
            r*(broad ? .3 : .13),palette[broad ? 0 : 1],.98);
        }
        leaf(3,u,b,z+.045,r*.55,r*.58,Math.PI+twist,r*.28,0xc32d4d,1);
        f.ball(u,b,z+.056,r*.135,r*.11,r*.1,0xffb328,'leaf',0);
      }
    }
  }
}
