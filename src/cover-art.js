import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

// Coordinates on a wall are measured from the original face, +u to the
// viewer's right and +v outwards. Keep the short ends in the design too.
export function coverFaces(k, [x,z,w,d,h], draw) {
  for (const angle of [0, Math.PI, Math.PI/2, -Math.PI/2]) {
    const side = Math.abs(angle) === Math.PI/2;
    const length = side ? d : w, depth = side ? w : d;
    const f = frontage(k, x + Math.sin(angle)*depth/2, z + Math.cos(angle)*depth/2, angle);
    draw(f, length, h, length >= depth);
  }
}

// One opaque, shadow-receiving mesh and one local atlas per district. A design
// is painted only once, even when wrapped around several sides of a building.
// v is the *frontmost* plane. The folded edges run back into the existing wall.
export function coverAtlas(k, name, {light = 0, roughness = .78} = {}) {
  const art = artCatalogFor(k.world), tiles = new Map(), ranges = [];
  const positions = [], indices = [], coordinates = [];
  let x = 0, y = 0, row = 0, width = 0;
  function panel(f, u, center, v, w, h, key, paint, {tw = 640, th = 320, bevel = 0, mirror = false} = {}) {
    let tile = tiles.get(key);
    if (!tile) {
      if (x + tw > 2048) { x = 0; y += row; row = 0; }
      tile = {x, y, tw, th, paint};
      tiles.set(key, tile);
      x += tw;
      width = Math.max(width, x);
      row = Math.max(row, th);
    }
    const first = indices.length, firstVertex = positions.length/3;
    const quad = points => {
      const base = positions.length/3;
      for (const [a,b,d] of points) {
        positions.push(f.px(u+a,d), center+b, f.pz(u+a,d));
        // Leave a gutter of painted edge pixels for the first mip levels.
        coordinates.push(tile.x + tile.tw/2 + (tile.tw-8)*(mirror?-a:a)/w, tile.y + tile.th/2 - (tile.th-8)*b/h);
      }
      indices.push(base,base+1,base+2,base,base+2,base+3);
    };
    const corners = (inset, z) => [[-1,-1],[1,-1],[1,1],[-1,1]]
      .map(([a,b]) => [a*(w/2-inset), b*(h/2-inset), z]);
    const front = corners(bevel,v);
    quad(front);
    if (bevel) {
      const back = corners(0,v-bevel);
      for (let i=0; i<4; i++) {
        const j=(i+1)%4;
        quad([back[i],back[j],front[j],front[i]]);
      }
    }
    if (art) ranges.push(art.record('geometry', {
      part:'inlay', designKey:key, first, count:indices.length-first,
      firstVertex, vertexCount:positions.length/3-firstVertex, material:name, materialSlot:0,
    }));
  }
  function flush() {
    if (!tiles.size) return {batches:0, triangles:0};
    const height = y + row;
    const map = k.paintTexture(width, height, ctx => {
      for (const {x,y,tw,th,paint} of tiles.values()) {
        ctx.save();
        ctx.translate(x,y);
        ctx.beginPath(); ctx.rect(0,0,tw,th); ctx.clip(); ctx.beginPath();
        // The same 2:1 drawing space works for wide strips and square end caps.
        ctx.scale(tw/640, th/320);
        paint(ctx);
        ctx.restore();
      }
    });
    for (let i=0; i<coordinates.length; i+=2) {
      coordinates[i] /= width;
      coordinates[i+1] = 1 - coordinates[i+1]/height;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(coordinates,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new T.MeshStandardMaterial({name, map, roughness,
      ...(light ? {emissive:0xffffff, emissiveMap:map, emissiveIntensity:light} : {})});
    const mesh = new T.Mesh(geometry,material);
    mesh.name = name;
    mesh.receiveShadow = true;
    if (art) mesh.userData.artAuditRanges = ranges;
    k.world.add(mesh);
    return {batches:1, triangles:indices.length/3};
  }
  return {panel,flush};
}

// Small vector drawing vocabulary for the local canvas painters.
export function brushes(ctx) {
  function rect(color,x,y,w,h,r=0) {
    ctx.fillStyle=color;
    if (!r) ctx.fillRect(x,y,w,h);
    else {ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
  }
  function ellipse(color,x,y,rx,ry=rx,angle=0) {
    ctx.fillStyle=color;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI);ctx.fill();
  }
  function path(color,svg,weight=0) {
    const p=new Path2D(svg);
    if (!weight) {ctx.fillStyle=color;ctx.fill(p);}
    else {ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke(p);}
  }
  function text(color,value,x,y,size,max=600,font='sans-serif') {
    ctx.fillStyle=color;
    ctx.font='bold '+size+'px '+font;
    ctx.fillText(value,x,y,max);
  }
  function fade(top,bottom,y0=0,y1=320) {
    const g=ctx.createLinearGradient(0,y0,0,y1);
    g.addColorStop(0,top);g.addColorStop(1,bottom);
    return g;
  }
  function grain(seed,count=1450) {
    const rng=random(seed);
    for(let i=0;i<count;i++)rect(i%2?'#fff6ce20':'#150d231c',rng()*640,rng()*320,1+rng()*2.5,.5+rng()*1.5);
  }
  return {rect,ellipse,path,text,fade,grain};
}
