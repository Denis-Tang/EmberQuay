import * as T from 'three';
import { cloudBell } from './garden-jelly.js';
import { sunWheel } from './garden-sun.js';
import { skyline } from './garden-skyline.js';
import { frontage } from './facades.js';
import { signPainter } from './cyber-props.js';
import { collisionWorld, random, worldKit } from './world-kit.js';
import { eyeHeight } from './player-collision.js';
import { wallArt } from './wall-art.js';
import { coverFaces as faces } from './cover-art.js';
import { botanicalAtlas } from './garden-botany.js';
import { lotus } from './garden-lotus.js';
import { caseBody, collection, gallery, glasshouse, glazing, lantern } from './garden-glass.js';

const TAU = 2 * Math.PI, half = Math.PI / 2;
const canopyBase = 6.4;
const ivory = 0xf1eee0, teal = 0x087e79, ink = 0x24475a, gold = 0xeaa443;


// Single-source-of-truth spatial layout ([x, z, w, d, h]).
// Every collider and visible architectural body shares the exact same footprint.
const bounds = { minX: -26, maxX: 26, minZ: -26, maxZ: 26 };
const centerCore = [0, 0, 5.2, 5.2, 2.8];
const domePiers = [[-7.8, -7.8], [7.8, -7.8], [-7.8, 7.8], [7.8, 7.8]].map(([x, z]) => [x, z, .72, .72, canopyBase]);

// Four staggered pinwheel glasshouses (main conservatory + outer gallery wing)
// leaving walk-through breezeways and breaking cross-map sniper corridors.
const pavilions = [
  { box: [-12.2, 11.6, 8.2, 5.8, 4.9], id: '01', title: 'ORCHIDS', main: true },
  { box: [-17.8, 19.8, 5.6, 3.4, 3.9], id: '01-w', title: 'ORCHIDS', main: false },
  { box: [-11.6, -12.2, 5.8, 8.2, 5.2], id: '02', title: 'FERNS', main: true },
  { box: [-19.8, -17.8, 3.4, 5.6, 4.0], id: '02-w', title: 'FERNS', main: false },
  { box: [12.2, -11.6, 8.2, 5.8, 5.0], id: '04', title: 'PALMS', main: true },
  { box: [17.8, -19.8, 5.6, 3.4, 3.9], id: '04-w', title: 'PALMS', main: false },
  { box: [11.6, 12.2, 5.8, 8.2, 4.7], id: '03', title: 'CITRUS', main: true },
  { box: [19.8, 17.8, 3.4, 5.6, 4.0], id: '03-w', title: 'CITRUS', main: false },
];

// Two dual-approach botanical viewing terraces (0 -> 0.74 -> 1.48) with clean drop-offs.
const terraces = [
  { box: [-16.2, .4, 3.8, 4.8, 1.48], upper: true },
  { box: [-16.2, 3.7, 3.2, 1.8, .74], upper: false },
  { box: [-16.2, -2.9, 3.2, 1.8, .74], upper: false },
  { box: [16.2, -.4, 3.8, 4.8, 1.48], upper: true },
  { box: [16.2, -3.7, 3.2, 1.8, .74], upper: false },
  { box: [16.2, 2.9, 3.2, 1.8, .74], upper: false },
];

// Solid botanical trellis screens breaking outer perimeter tracks and shielding spawns.
const screens = [
  [-5.2, 20.2, 5.0, 2.4, 2.85], [5.2, -20.2, 5.0, 2.4, 2.85],
  [-21.2, 5.6, 2.6, 4.8, 2.75], [21.2, -5.6, 2.6, 4.8, 2.75],
  [8.6, 21.8, 2.4, 3.6, 2.55], [-8.6, -21.8, 2.4, 3.6, 2.55],
  [-21.8, -8.6, 3.6, 2.4, 2.55], [21.8, 8.6, 3.6, 2.4, 2.55],
  [4.8, 9.8, 3.6, 2.2, 2.45], [-4.8, -9.8, 3.6, 2.2, 2.45],
  [-9.8, 4.8, 2.2, 3.6, 2.45], [9.8, -4.8, 2.2, 3.6, 2.45],
];

// Jumpable low plinth planters (0.78) and crouch-cover stone flowerbeds (1.22..1.24).
const planters = [
  [-3.8, 5.4, 2.6, 1.8, .78], [3.8, -5.4, 2.6, 1.8, .78],
  [5.4, 3.8, 1.8, 2.6, .78], [-5.4, -3.8, 1.8, 2.6, .78],
  [-11.8, 22.4, 3.4, 1.8, 1.24], [11.8, -22.4, 3.4, 1.8, 1.24],
  [-22.4, -11.8, 1.8, 3.4, 1.24], [22.4, 11.8, 1.8, 3.4, 1.24],
  [4.4, 17.8, 3.4, 2.0, 1.22], [-4.4, -17.8, 3.4, 2.0, 1.22],
];

export const defaultSpawn = { x: 1.6, z: 22.6, yaw: 0 };
const spawns = [
  defaultSpawn,
  { x: -1.6, z: -22.6, yaw: Math.PI },
  { x: -8.6, z: 23.2, yaw: -half },
  { x: 8.6, z: -23.2, yaw: half },
  { x: 13.6, z: 23.2, yaw: -1.45 },
  { x: -13.6, z: -23.2, yaw: 1.69 },
  { x: -23.2, z: 18.4, yaw: 0 },
  { x: 23.2, z: -18.4, yaw: Math.PI },
  { x: 23.6, z: 22.8, yaw: half },
  { x: -23.6, z: -22.8, yaw: -half },
  { x: -23.2, z: 11.2, yaw: .05 },
  { x: 23.2, z: -11.2, yaw: Math.PI + .05 },
  { x: -23.4, z: -1.4, yaw: Math.PI },
  { x: 23.4, z: 1.4, yaw: 0 },
  { x: -18.4, z: 16.0, yaw: -half },
  { x: 18.4, z: -16.0, yaw: half },
];

export const shots = {
  vista: { x: .4, z: 21.8, y: 2.15, yaw: .02, pitch: .14, fov: 65 },
  facade: { x: -10.5, z: -5.8, y: 2.1, yaw: 2.40, pitch: .02, fov: 65 },
  lane: { x: 1.6, z: 16.5, y: 1.626, yaw: 0, pitch: .08 },
  // Also anchors visual-staging at eye height, framing actors against the NE Palms pavilion.
  quay: { x: 11.6, z: 4.6, y: 8.4, yaw: 0, pitch: -.28, fov: 64 },
};

function rosette(atlas, rng, x, y, z, scale, ceiling = scale, petals) {
  const offset = rng()*TAU;
  const bed = {limit:scale,top:y+ceiling,front:scale,soil:y,height:ceiling,sun:y*.48};
  for (let j=0;j<9;j++) {
    const a = offset+j*2.4, size = scale*(.56+rng()*.44);
    const f = {...bed,px:(u,v)=>x+Math.cos(a)*u+Math.sin(a)*v,pz:(u,v)=>z-Math.sin(a)*u+Math.cos(a)*v};
    atlas.leaf(f,j%3 ? 0 : 2,0,y,0,size*.42,size*.8,.36+rng()*.94,size*.41,0xb0eec6,1.05);
    if (petals && j<3) {
      const center = y+Math.min(ceiling*.68,size*.56);
      const rays = [5,9,6][Math.floor(offset*3/TAU)];
      for (let i=0;i<rays;i++) {
        const a = rays===6 ? (i-2.5)*.52 : i*TAU/rays;
        atlas.leaf(f,3,0,center,0,size*(rays===9 ? .095 : .19),size*.25,a,.036,petals[j+1],1.22);
      }
    }
  }
}

function ring(k, x, y, z, radius, thickness, color, material='metal') {
  // Revolution of a bevelled section: no open outer corners between chords.
  const section = [[-.42,-.5],[.42,-.5],[.5,-.42],[.5,.42],[.42,.5],[-.42,.5],[-.5,.42],[-.5,-.42],[-.42,-.5]];
  const geometry = new T.LatheGeometry(section.map(([u,v])=>
    new T.Vector2(radius+u*thickness,v*thickness)),96);
  k.mesh(geometry,x,y,z,1,material==='pave' ? .12 : 1,1,0,0,0,color,material);
  geometry.dispose();
}

function dome(k, x, y, z, radius, height) {
  const point = (a, t) => [Math.sin(a) * radius * Math.cos(t), height * Math.sin(t), Math.cos(a) * radius * Math.cos(t)];
  const ribs = 16;
  for (let i = 0; i < ribs; i++) {
    const a = TAU * i / ribs;
    const arc = new T.CatmullRomCurve3(Array.from({length:17},(_,j)=>new T.Vector3(...point(a,j*.085))));
    const rib = new T.TubeGeometry(arc,32,i%2 ? .066 : .15,8,false);
    k.mesh(rib,x,y,z,1,1,1,0,0,0,ivory,'metal');
    rib.dispose();
  }
  for (const j of [0, 3, 6, 8]) {
    ring(k, x, y + height * Math.sin(.17 * j), z,
      radius * Math.cos(.17 * j), j === 0 ? .42 : j === 8 ? .30 : .072, j === 8 ? gold : ivory);
  }
  const panels = new T.SphereGeometry(1, 96, 32, 0, TAU, Math.PI / 2 - 1.36, 1.36);
  k.mesh(panels, x, y, z, radius, height, radius, 0, 0, 0, 0x83e9f4, 'water');
  panels.dispose();
}

const sealPetal = new T.SphereGeometry(1,14,10);
function rotunda(k, rng, atlas) {
  const [x, z, w, d, h] = centerCore;
  // Solid conservatory core blocks cross-map sightlines while the giant lotus
  // blooms above it under the open glass dome.
  const depth = .55;
  caseBody(k, centerCore, depth, .97, h-.43, 0x628581);
  k.box(x, .42, z, w + .02, .84, d + .02, ivory, 'stone');
  k.box(x, .92, z, w + .06, .10, d + .06, gold, 'metal');
  k.box(x, h - .21, z, w + .05, .44, d + .05, 0xc5c5ac, 'stone');
  k.box(x, h - .05, z, w + .07, .08, d + .07, 0x709790, 'metal');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .12), (h - .42) * .5, z + sz * (d * .5 - .12), .28, h - .42, .28, ivory, 'metal');
  }
  faces(k, centerCore, (f, len) => {
    glasshouse(atlas,f,'ORCHIDS',len,.97,h-.43,depth,3,false);
    // Cast lotus seal, aligned with the central window. The broad enamel
    // shapes remain legible from the opposite end of a lane.
    const disc = (r,v,color)=>f.rod(0,1.67,v,0,1.67,v+.032,r,color,'metal',40);
    disc(.64,.034,0xbd9050);
    disc(.582,.067,0x276058);
    for (let j=-2;j<=2;j++) {
      const a = j*.61;
      const width = .112, length = .37-.055*Math.abs(j);
      const u = Math.sin(a)*length, y = 1.43+Math.cos(a)*length;
      f.geo(sealPetal,u,y,.11+.015*(2-Math.abs(j)),j%2 ? 0xc18d50 : 0xdfb877,
        'metal',width,length,.025,-a);
    }
    f.box(0,1.39,.122,.64,.058,.05,0xb68552,'metal');
  });
  // Giant glowing lotus mounted cleanly above the plinth top (y >= 2.8).
  const baseY = h;
  k.box(x, baseY + .022, z, w - .4, .024, d - .4, 0x204934, 'leaf');
  for (let j = 0; j < 16; j++) {
    const a = TAU * j / 16;
    rosette(atlas, rng, 1.9 * Math.sin(a), baseY + .02, 1.9 * Math.cos(a), .62, .7);
  }
  // Open glass dome spanning the four conservatory piers.
  dome(k, 0, canopyBase, 0, Math.hypot(7.8, 7.8), 13.2 - canopyBase);
  ring(k, 0, 10.6, 0, 3.2, .085, gold);
  for (let j = 0; j < 10; j++) {
    const a = TAU * j / 10, sx = 3.2 * Math.sin(a), sz = 3.2 * Math.cos(a);
    k.rod(sx, 10.6, sz, sx * .68, 12.9, sz * .68, .024, ink);
    k.sphere(sx, 10.3, sz, .12, .32, .12, gold, 'metal', 0);
  }
}

function domePier(k, atlas, box) {
  const [x, z, w, d, h] = box;
  // Only the branches above the walkable space flare past the column.
  k.box(x, h * .5, z, w, h, d, ivory, 'metal');
  k.box(x, .35, z, w + .02, .70, d + .02, ink, 'metal');
  k.box(x, 1.15, z, w + .02, .16, d + .02, gold, 'metal');
  k.box(x, h - .27, z, w + .18, .56, d + .18, ivory, 'metal');
  k.box(x, h - .62, z, w + .08, .12, d + .08, gold, 'metal');
  const enamel = z < 0 ? '#164b61' : '#82432b';
  faces(k,box,f=>{
    // A fired enamel inlay: the upper end opens like the lotus above it.
    atlas.panel(f,0,3.43,.008,.49,4.16,'pillar-'+enamel,ctx=>{
      ctx.scale(640/100,320/800);
      ctx.fillStyle=enamel; ctx.fillRect(0,0,100,800);
      ctx.strokeStyle='#d4ad6e'; ctx.lineWidth=3;
      ctx.strokeRect(6,6,88,788);
      for (const dir of [-1,1]) {
        ctx.save(); ctx.translate(50,dir<0 ? 800 : 0); ctx.scale(1,dir);
        ctx.beginPath(); ctx.moveTo(0,20); ctx.bezierCurveTo(-37,92,-15,155,0,201);
        ctx.bezierCurveTo(15,155,37,92,0,20); ctx.closePath(); ctx.stroke();
        for (const side of [-1,1]) {
          ctx.beginPath(); ctx.moveTo(0,252); ctx.quadraticCurveTo(34*side,156,34*side,75);
          ctx.bezierCurveTo(20*side,195,8*side,284,0,400); ctx.stroke();
        }
        ctx.restore();
      }
    },{tw:128,th:768});
  });
  const radial = Math.atan2(x,z);
  for (const side of [-1,1]) {
    const point = t=>{
      const angle = radial+side*.245*t*t;
      return [11.03*Math.sin(angle),h-2.15*(1-t)**2,11.03*Math.cos(angle)];
    };
    for (let i=0; i<10; i++) {
      k.rod(...point(i/10),...point((i+1)/10),.124-i*.006,ivory,'metal',10);
    }
  }
}

function pavilion(k, rng, signs, atlas, { box, id, title, main }) {
  const [x, z, w, d, h] = box;
  const {trim:accent, panel, tint} = collection(title);
  const north = z < 0;
  const frame = north ? 0x356580 : 0xad5031;
  const cornice = north ? 0x68c6c6 : 0xeaaa4b;
  // Flush architectural skin at body/eye height; overhangs sit strictly above y = 3.2.
  const depth = main ? .86 : .65;
  caseBody(k, box, depth, .97, h-.64, frame);
  k.box(x, .42, z, w + .016, .84, d + .016, north ? 0x84acb3 : 0xd3a277, 'stone');
  k.box(x, .92, z, w + .024, .09, d + .024, accent, 'metal');
  k.box(x, h - .56, z, w + .06, .16, d + .06, ink, 'metal');
  k.box(x, h - .25, z, w + .24, .52, d + .24, frame, 'metal');
  k.box(x, h - .11, z, w + .36, .10, d + .36, cornice, 'metal');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * (w * .5 - .12), cz = z + sz * (d * .5 - .12);
    k.box(cx, (h - .54) * .5, cz, .28, h - .54, .28, frame, 'metal');
    k.box(cx, 1.32, cz, .30, .24, .30, accent, 'metal');
  }
  faces(k, box, (f, len, height, long) => {
    const cols = Math.max(2, Math.round((len-2*depth) / 1.42));
    glasshouse(atlas,f,title,len,.97,h-.64,depth,cols);
    // A recessed rail and brass knuckles on each side of the glazed bay.
    for (const side of [-1,1]) {
      const u = side*(len*.5-depth*.64);
      f.box(u,(h+.33)/2,.012,depth*.36,h-1.67,.04,north ? 0x204359 : 0x763923,'metal');
      f.box(u,(h+.33)/2,.04,.051,h-1.84,.056,0xb09161,'metal');
      for (const y of [1.23,h-.9]) {
        f.tilt(u,y,.071,.135,.135,.038,0xe1b566,'metal',0,Math.PI/4);
      }
    }
    // High-mounted conservatory identification bands (strictly above eye height).
    if (main && long) {
      const sw = Math.min(3.5, len - 1.2);
      f.box(0, 2.52, .014, sw + .08, 1.02, .048, ink, 'metal');
      f.box(0, 2.00, .022, sw + .08, .06, .048, accent, 'metal');
      signs?.put(f, 0, 2.52, .046, sw, .94, id + '  /  ' + title, north ? 'NORTH    /    JELLYFISH' : 'SOUTH    /    SUNWHEEL', tint, {panel});
    }
  });
  // Rooftop botanical silhouette (strictly above y = h >= 3.9).
  const crown = main ? 14 : 8;
  for (let i = 0; i < crown; i++) {
    const a = TAU * i / crown;
    rosette(atlas, rng, x + Math.sin(a) * w * .41, h + .01, z + Math.cos(a) * d * .41, .96);
  }
  if (north) return cloudBell(k, x, h, z, main ? 2.55 : 1.5, main ? 14 : 10);
  sunWheel(k, x, h, z, main ? 2.82 : 1.65, main ? 14 : 10);
}

function terrace(k, { box, upper }) {
  const [x, z, w, d, h] = box;
  const accent = x < 0 ? teal : gold;
  k.box(x, h * .5, z, w, h, d, ivory, 'stone');
  k.box(x, .14, z, w + .016, .28, d + .016, ink, 'metal');
  k.box(x, h - .09, z, w + .03, .12, d + .03, accent, 'metal');
  // Slatted conservatory viewing deck clearly reads as a climbable tactical terrace.
  k.box(x, h + .001, z, w - .12, .018, d - .12, upper ? 0x6f8d88 : 0x8ea69f, 'pave');
  const slats = Math.max(4, Math.floor(d / .48));
  for (let i = 0; i < slats; i++) {
    const sz = z + ((i + .5) / slats - .5) * (d - .22);
    k.box(x, h + .014, sz, w - .24, .008, .05, ink, 'metal');
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .09), (h - .15) * .5, z + sz * (d * .5 - .09), .22, h - .15, .22, ink, 'metal');
  }
  if (upper) {
    faces(k, box, (f, len) => {
      f.box(0, h * .52, .003, len - .5, h * .42, .020, x<0 ? 0x275246 : 0x854934, 'glass');
      if (x>0) {
        const bay = (len-.72)/5;
        for (let j=-2; j<=2; j++) {
          const u = bay*j;
          for (let i=0; i<8; i++) {
            const a = (i+.5)*Math.PI/8;
            f.tilt(u+Math.cos(a)*bay*.46,.61+Math.sin(a)*bay*.46,.023,
              bay*.19,.067,.024,0xd8aa71,'metal',0,a+half);
          }
        }
      }
    });
  }
}

function trellisScreen(k, rng, atlas, box) {
  const [x, z, w, d, h] = box;
  const key = gallery(x,z);
  const {trim:accent, petals} = collection(key);
  const wood = key==='FERNS' || key==='PALMS';
  const depth = .44;
  caseBody(k, box, depth, .94, h-.11, wood ? 0x60442e : 0x376060);
  lantern(k,box);
  k.box(x, .42, z, w + .016, .84, d + .016, ivory, 'stone');
  k.box(x, .90, z, w + .024, .08, d + .024, accent, 'metal');
  k.box(x, h - .055, z, w + .03, .11, d + .03, 0x345454, 'metal');
  k.box(x, h - .085, z, w + .038, .028, d + .038, 0xc79c58, 'metal');
  k.box(x, h + .019, z, w - .26, .016, d - .26, 0x204934, 'leaf');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .10), (h - .11) * .5, z + sz * (d * .5 - .10), .24, h - .11, .24, ivory, 'metal');
  }
  faces(k, box, (f, len) => {
    const bays = Math.max(1, Math.round((len-2*depth) / 1.04));
    glasshouse(atlas,f,key,len,.94,h-.11,depth,bays);
    if (wood) {
      for (let j=0;j<4;j++) f.box(0,.18+j*.17,.009,len-.46,.11,.014,0xbd9468,'wood');
    } else {
      f.box(0,.17,.01,len-.46,.053,.018,accent,'metal');
    }
  });
  // Lush botanical crest sits strictly above y = h (>= 2.45), clear of all sightlines.
  const nx = Math.max(2, Math.round(w / 1.4)), nz = Math.max(2, Math.round(d / 1.4));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const bx = x + (i / (nx - 1) - .5) * Math.max(.4, w - .9);
    const bz = z + (j / (nz - 1) - .5) * Math.max(.4, d - .9);
    rosette(atlas, rng, bx, h + .02, bz, .19 + rng() * .08, .12, (i+j)%2 ? null : petals);
  }
}

function gardenBed(k, rng, atlas, [x, z, w, d, h]) {
  const {trim:accent, petals} = collection(gallery(x,z));
  k.box(x, h * .50, z, w, h, d, 0xc5c6af, 'stone');
  k.box(x, .11, z, w + .016, .22, d + .016, 0x516461, 'metal');
  k.box(x, h - .13, z, w + .026, .075, d + .026, accent, 'metal');
  k.box(x, h + .011, z, w - .3, .018, d - .3, 0x393727, 'stone');
  // Keep every plant inside the planter rim and strictly below the lowest eye
  // plane that can see over the rim (crouch for low jumpable beds, stand for mid beds).
  const clearance = eyeHeight(h < eyeHeight(1) ? 1 : 0) - h - .03;
  const nx = Math.ceil(w*1.18), nz = Math.ceil(d*1.18);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const bx = x + (i / (nx - 1) - .5) * Math.max(.4, w - 1.0);
    const bz = z + (j / (nz - 1) - .5) * Math.max(.4, d - 1.0);
    rosette(atlas, rng, bx+(rng()-.5)*.13, h + .015, bz+(rng()-.5)*.13,
      .37 + rng()*.09, clearance, rng()<.45 ? petals : null);
  }
}

function floor(k, rng) {
  k.box(0, -.48, 0, 53.6, .92, 53.6, ink, 'pave');
  const mist = [0xa2bfc4, 0xa6c2c7, 0xa8c3c5, 0xabc6ca];
  const sand = [0xd9b998, 0xdbbda4, 0xd8b398, 0xe1c3a5];
  const finish = [0xcacfc5, 0xd1d4c7, 0xcbd1c9, 0xd4d7cc];
  for (let i = -13; i < 13; i++) for (let j = -13; j < 13; j++) {
    const x = i * 2 + 1, z = j * 2 + 1;
    const band = Math.abs(x) === 7 || Math.abs(z) === 7;
    const tiles = z < -7 ? mist : z > 7 ? sand : finish;
    k.box(x, -.022, z, 1.979, .044, 1.979, band ? (z < 0 ? 0x538998 : 0xbf875a) : tiles[Math.floor(rng() * 4)], 'pave');
  }
  for (const side of [-1, 1]) {
    for (const x of [-4.2, 4.2]) {
      const route = side < 0 ? 0x32768d : 0xb86531;
      k.box(x, .005, side * 16.5, .22, .01, 17, route, 'pave');
      if (side < 0) k.box(x + Math.sign(x) * .37, .005, side * 16.5, .12, .01, 17, route, 'pave');
    }
    if (side > 0) {
      // Broad stone inlays stay continuous at a grazing angle. Polished
      // metal strips here collapsed into a row of flashing subpixel dashes.
      ring(k,0,.007,0,4.35,.24,0xb9a27c,'pave');
      ring(k,0,.007,0,8.2,.19,0x819d92,'pave');
    }
    // Perimeter conservatory balustrade sits cleanly outside the +-26 playable deck.
    k.box(0, .26, side * 26.25, 53, .52, .50, ivory, 'metal');
    k.box(side * 26.25, .26, 0, .50, .52, 51.96, ivory, 'metal');
    for (const y of [.80, 1.09]) {
      k.box(0, y, side * 26.25, 53, .08, .12, ink, 'metal');
      k.box(side * 26.25, y, 0, .12, .08, 52.34, ink, 'metal');
    }
    for (let i = -25.5; i <= 25.5; i += 3) {
      k.box(i, .74, side * 26.25, .10, .82, .15, ink, 'metal');
      k.box(side * 26.25, .74, i, .15, .82, .10, ink, 'metal');
    }
  }
}

function horizon(k, extras) {
  sunWheel(k,-6,-2,36,11,18);
  extras.push(cloudBell(k,7,1,-36,8.6,18), cloudBell(k,-9,4,-42,5.4,14), cloudBell(k,20,7,-39,3.4,12));
}

export function createMap(scene, options) {
  const k = worldKit(scene, options);
  k.world.name = 'Sky Bloom / conservatory';
  const rng = random(4319);
  const atlas = options?.batchGeometry === false ? null : botanicalAtlas(k);
  const signs = options?.batchGeometry !== false && typeof document !== 'undefined'
    ? signPainter(k.world, k.paintTexture) : null;
  // Keep the server collision layout independent of decorative random draws.
  const art = (id, fn) => { if (options?.batchGeometry !== false) k.withArt('garden/' + id, fn); };
  const solid = (x, z, w, d, h, surface) => k.block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h, 0, surface);

  art('deck', () => floor(k, rng));
  const extras = [];
  art('skyline', () => skyline(k,atlas));
  art('landmark/horizon', () => horizon(k,extras));
  for (const s of [-1, 1]) {
    solid(0, s * 26.25, 53, .5, 1.12);
    solid(s * 26.25, 0, .5, 53, 1.12);
  }

  solid(...centerCore);
  art('landmark/rotunda', () => rotunda(k, rng, atlas));
  art('landmark/lotus', () => extras.push(lotus(k,centerCore[4])));

  domePiers.forEach((p, i) => {
    solid(...p);
    art('pier/' + i, () => domePier(k, atlas, p));
  });

  pavilions.forEach(item => {
    solid(...item.box);
    art('house/' + item.id, () => extras.push(pavilion(k, rng, signs, atlas, item)));
  });

  terraces.forEach((item, i) => {
    solid(...item.box, 'metal');
    art('terrace/' + i, () => terrace(k, item));
  });

  screens.forEach((box, i) => {
    solid(...box);
    art('screen/' + i, () => trellisScreen(k, rng, atlas, box));
  });

  planters.forEach((box, i) => {
    solid(...box);
    art('bed/' + i, () => gardenBed(k, rng, atlas, box));
  });

  let wallStat = null;
  if (options?.batchGeometry !== false) {
    const wa = wallArt(k, 'Sky Bloom');
    const framed = (url, x, y, z, yaw, w, h, border = gold) => {
      const f = frontage(k, x, z, yaw);
      f.box(0, y, 0, w + .09, h + .09, .026, border, 'metal');
      wa.poster(url, f.px(0, .021), y, f.pz(0, .021), yaw, w, h, { roughness: .62 });
    };
    art('wall-art', () => {
      framed('/art/garden/sign-orchids.jpg', -8.675, 1.61, 4.8, half, 2.04, 1.15);
      // A single hummingbird landmark on the west terrace.
      wa.decal('/art/garden/graffiti-flora.png', -14.275, .78, .4, half, 1.52, 1.16, { opacity: .95 });
    });
    wallStat = wa.flush();
  }

  const stat = k.flush();
  const glass = atlas?.flush();
  for (const extra of [glass,wallStat,...extras]) {
    if (!extra) continue;
    stat.batches += extra.batches;
    stat.triangles += extra.triangles;
  }
  const foliage = k.world.children.find(mesh => mesh.material.name === 'World / leaf')?.material;
  if (foliage) {
    foliage.side = T.DoubleSide;
    const baseShader = foliage.onBeforeCompile;
    foliage.customProgramCacheKey = () => 'garden-foliage';
    foliage.onBeforeCompile = (shader, renderer) => {
      baseShader(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float petal = smoothstep(.02,.5,diffuseColor.r - diffuseColor.g * .65);
        totalEmissiveRadiance += diffuseColor.rgb * mix(.085, .48, petal);`);
    };
  }
  // All spatial buckets share the same material and shader hook.
  const panes = k.world.children.find(mesh => mesh.material.name === 'World / water');
  if (panes) glazing(panes.material);
  if (signs) {
    const labels = signs.flush();
    k.world.children.at(-1).name = 'Sky Bloom / conservatory labels';
    stat.triangles += labels.triangles;
    stat.batches += labels.batches;
  }
  return { bounds, blocks: k.blocks, stat, ready: Promise.all([wallStat?.ready, glass?.ready]), spawnPoints: spawns, ...collisionWorld(k.blocks, bounds) };
}
