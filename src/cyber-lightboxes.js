import * as T from 'three';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';
import {paintMapTexture} from './map-texture.js';

// Four original, back-lit illustrations. The drawing coordinate system is editorial
// (600 x 800), independent of texture resolution and of the face's physical size.
const TAU=Math.PI*2;
function label(c,text,x,y,size,color,weight=700,max=560){c.fillStyle=color;c.font=`${weight} ${size}px "Bahnschrift", "Microsoft YaHei", sans-serif`;c.fillText(text,x,y,max);}
function path(c,svg,fill,stroke,w=1){const p=new Path2D(svg);if(fill){c.fillStyle=fill;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p);}}
function oval(c,x,y,rx,ry,col,angle=0){c.beginPath();c.ellipse(x,y,rx,ry,angle,0,TAU);c.fillStyle=col;c.fill();}
function gradient(c,colors,x=0,y=800){const g=c.createLinearGradient(0,0,x,y);colors.forEach(([t,col])=>g.addColorStop(t,col));c.fillStyle=g;c.fillRect(0,0,600,800);}
function common(c,id,name,col){label(c,`NIGHT TIDE     /     ${id}`,23,35,18,col);label(c,name,23,776,16,col,500);c.fillStyle=col;c.fillRect(25,46,548,2);for(let i=0;i<23;i++)c.fillRect(420+i*6,759,1+(i*3%5),17);}
function jelly(c){
  gradient(c,[[0,'#180b39'],[.48,'#83255f'],[.77,'#3d1646'],[1,'#140e29']],420,800);
  const r=random(85465);for(let i=0;i<170;i++){const x=r()*600,y=r()*690;oval(c,x,y,r()*2.2+.4,r()*2+.4,i%4?'#e29dae':'#ffd5ba');}
  c.save();c.translate(304,303);c.rotate(-.29);
  const bell='M-199 34 C-189 -186 -42 -230 86 -161 C146 -129 191 -59 202 22 C147 5 134 44 82 29 C29 20 3 73 -45 42 C-85 26 -116 70 -149 44 C-168 30 -182 54 -199 34Z';
  const g=c.createLinearGradient(0,-185,60,43);g.addColorStop(0,'#ffb5b1');g.addColorStop(.38,'#f86ca4');g.addColorStop(.86,'#b32672');g.addColorStop(1,'#ffb395');path(c,bell,g,'#ffcfbd',4);
  c.save();c.clip(new Path2D(bell));for(let i=-18;i<=18;i++){const u=i/18;path(c,`M ${u*29} -189 Q ${u*238} -122 ${u*193} 52`,null,i%3?'#ff9ba68c':'#ffd2baaf',i%3?2:4);}
  for(let i=0;i<420;i++){const x=r()*402-201,y=r()*237-196;oval(c,x,y,1+r()*4,1+r()*2,'#fab0bd85',-.4);}c.restore();
  for(let i=0;i<31;i++){
    const u=(i-15)/15,x=u*172,end=130+r()*235;
    c.beginPath();for(let s=0;s<=56;s++){const t=s/56,xx=x+t*(38+28*Math.sin(6*u))+Math.sin(2.2*u+t*8.6)*t*53+Math.sin(i+t*16.5)*t*7,yy=31+16*Math.cos(u*8)+t*end;s?c.lineTo(xx,yy):c.moveTo(xx,yy);}
    c.lineWidth=i%5===1?4.5:1.7;c.strokeStyle=['#f793ad','#ffbcaa','#b95d92','#ed769b'][i%4];c.stroke();
  }c.restore();label(c,'PELAGIA',23,687,108,'#ffe3cd',800,550);label(c,'海 月     /     THE DEEP AFTER DARK',28,729,24,'#ffbdd0');common(c,'A  07','PELAGIC CULTURE INSTITUTE        20:30—04:10','#ffc2cc');
}
function portrait(c){
  gradient(c,[[0,'#0d3e50'],[.51,'#187581'],[1,'#0b3346']],590,740);c.fillStyle='#80d5ca';c.beginPath();c.arc(369,275,218,0,TAU);c.fill();
  path(c,'M72 681 Q95 562 189 502 L241 468 Q179 391 166 305 Q139 143 255 107 Q364 62 421 125 Q460 158 459 194 L451 221 Q476 244 499 262 Q507 270 489 280 L463 288 Q472 302 457 309 Q470 323 454 331 Q456 375 412 383 L361 393 L365 456 Q428 485 477 526 L558 681Z','#20394b','#1b5363',4);
  path(c,'M262 463 Q295 423 278 364 Q246 336 245 289 Q237 250 259 230 Q279 212 302 239 Q306 216 346 187 Q411 170 420 141 Q447 155 455 194 L445 222 Q474 249 497 264 Q502 271 481 277 L455 283 Q449 288 459 299 L445 305 L457 313 Q461 319 448 329 Q450 362 416 373 Q395 382 360 371 L351 401 L366 455 L323 493Z','#e9c0a4');
  path(c,'M257 291 Q259 247 275 248 Q301 251 298 290 Q288 277 280 272 Q270 267 273 296 L285 313 M392 228 Q417 216 445 224 M402 239 Q424 233 438 238 M442 307 L457 302 M354 402 L370 376','#ab8081');
  path(c,'M211 535 L268 451 L331 488 L369 452 L462 509 L545 671 L82 671Z','#295d72');path(c,'M126 671 Q180 542 254 488 L296 515 L259 659Z','#357f88');
  for(let i=0;i<10;i++)path(c,`M${150+i*12} 673 Q${170+i*10} 567 ${238+i*5} 531`,null,'#65b8b4',2);
  for(let i=0;i<9;i++)path(c,`M${184+i*4} ${298-i*5} Q${148+i*4} ${86+i*4} ${354+i*6} ${109+i}`,null,'#498595',3);
  for(const [rx,col] of [[46,'#154750'],[39,'#a1e9d9'],[33,'#426f7b'],[26,'#86c9be'],[17,'#244d61']])oval(c,262,291,rx,rx*1.11,col,-.2);
  path(c,'M260 338 Q258 414 313 438 L342 474',null,'#a8e6d6',5);label(c,'A U R A L',25,687,75,'#d8f7df',800);label(c,'听见潮汐     /     TIDAL AUDIO',26,729,25,'#b3f2df');common(c,'B  14','DISTRICT LISTENING ROOM         SERIES : 04','#bcf5e1');
}
function citrus(c){
  gradient(c,[[0,'#67263b'],[.62,'#a94238'],[1,'#482c3a']],350,800);
  for(let i=0;i<17;i++){const a=i*TAU/17;path(c,`M 323 397 L ${323+700*Math.cos(a)} ${397+700*Math.sin(a)} L ${323+700*Math.cos(a+.09)} ${397+700*Math.sin(a+.09)} Z`,'#dc704e');}
  c.save();c.translate(312,312);c.rotate(-.48);for(const [a,b,col] of [[192,161,'#f7984c'],[183,150,'#ffdb67'],[165,138,'#f6af39']])oval(c,0,0,a,b,col);for(let i=0;i<11;i++){const a=i*TAU/11;c.beginPath();c.moveTo(Math.cos(a+.03)*13,Math.sin(a+.03)*10);c.ellipse(0,0,156,129,0,a+.03,a+.52);c.closePath();c.fillStyle=i%2?'#ffbb52':'#f7933d';c.fill();c.strokeStyle='#ffe28d';c.lineWidth=4;c.stroke();}c.restore();
  path(c,'M258 171 Q326 65 445 101 Q400 165 258 171Z','#49746a');path(c,'M266 164 Q362 121 418 111',null,'#9db58a',3);
  label(c,'柑 橘',29,598,110,'#ffe7a2',800);label(c,'CITRUS CLUB',25,677,65,'#fff0c7',800,550);label(c,'NIGHT PRESSES     /     DRINK COUNTER',29,727,25,'#ffd28d');common(c,'M  23','THE LOWER MARKET      •      OPEN LATE','#ffddb0');
}
function lunar(c){
  gradient(c,[[0,'#172f43'],[.65,'#3f4856'],[1,'#242637']],410,800);const r=random(775);for(let i=0;i<310;i++)oval(c,r()*600,r()*655,r()*2+.4,r()*1.2+.35,'#c8d4c7');
  const g=c.createRadialGradient(248,253,10,330,319,193);g.addColorStop(0,'#ffdc96');g.addColorStop(.56,'#e5ae76');g.addColorStop(1,'#ac6858');oval(c,302,323,182,182,g);
  c.save();const arc=new Path2D();arc.arc(302,323,182,0,TAU);c.clip(arc);for(let i=0;i<210;i++){const a=r()*TAU,rad=Math.sqrt(r())*181,rx=2+r()**3*21;oval(c,302+Math.cos(a)*rad,323+Math.sin(a)*rad,rx,rx*.60,'#885f6038',.4);}c.restore();
  for(let i=0;i<4;i++){c.beginPath();c.ellipse(302,323,256+i*5,66+i*3,-.52,0,Math.PI);c.strokeStyle=i%2?'#f4b473':'#ffe6a5';c.lineWidth=i%2?3:6;c.stroke();}
  label(c,'APOGEE',25,677,103,'#ffe0a7');label(c,'望  月    /    LUNAR EXPRESS',28,729,28,'#f6bd84');common(c,'T  09','OBSERVATORY SHUTTLE      /      UPPER LINE','#ffd498');
}
const POSTER_SLOTS = [
  {id: 'pelagia', draw: jelly, glowTint: [1.04, 0.96, 1.02]},
  {id: 'aural',   draw: portrait, glowTint: [0.96, 1.03, 1.02]},
  {id: 'citrus-club', draw: citrus, glowTint: [1.05, 0.99, 0.94]},
  {id: 'apogee',  draw: lunar, glowTint: [1.02, 1.00, 0.95]},
];

// Dimensions used by the illustrated posters and the catalog's one-pixel-inset UVs.
const posterWidth=768, posterHeight=1024;
function createLightboxMaterial(paintTexture,slot,pending) {
  let map;
  if (paintTexture === paintMapTexture) {
    pending.push(new Promise((resolve, reject) => {
      map = new T.TextureLoader().load(`/art/cyber/lightbox-${slot.id}.jpg`, resolve, undefined, reject);
    }));
    if (map) {
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 16;
    }
  } else {
    map = paintTexture(posterWidth, posterHeight, ctx => {
      ctx.scale(posterWidth / 600, posterHeight / 800);
      slot.draw(ctx);
    }, { anisotropy: 16 });
  }
  const mat = new T.MeshBasicMaterial({map, vertexColors: true});
  mat.name = `Night Tide / lightbox ${slot.id}`;
  mat.customProgramCacheKey = () => `nt-lightbox-2k-${slot.id}`;
  const [tr, tg, tb] = slot.glowTint;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 lbUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nlbUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 lbUv;')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        // Crisp backlit diffuser profile: preserve artwork micro-contrast & deep blacks
        // while giving bright highlights a luminous billboard lift without clipping.
        vec2 edge = abs(lbUv - 0.5) * 2.0;
        float bezel = 1.0 - 0.08 * smoothstep(0.86, 1.0, max(edge.x, edge.y));
        float panelCenter = 0.96 + 0.06 * exp(-dot(edge, edge) * 0.65);
        vec3 lit = diffuseColor.rgb * vec3(${tr.toFixed(3)}, ${tg.toFixed(3)}, ${tb.toFixed(3)});
        // Soft highlight shoulder keeps neon billboards rich under high power values
        lit = lit / (1.0 + max(vec3(0.0), lit - 1.12) * 0.30);
        diffuseColor.rgb = lit * bezel * panelCenter;
      `);
  };

  return mat;
}

export function cityPosters(k){
  const art=artCatalogFor(k.world), material='Night Tide / commissioned city lightboxes';
  const buckets=POSTER_SLOTS.map(slot=>({slot,p:[],uv:[],idx:[],tints:[],ranges:[]}));
  const pending=[];

  function put(id,x,y,z,w,h,angle,i,power=1.3){
    const b=buckets[i];
    if(art&&!b.design){
      const designKey=b.slot.id;
      b.design=k.withArt(`poster-design-${designKey}`,()=>art.record('sign-design',{
        designKey,atlasIndex:i,rect:{x:0,y:0,width:posterWidth,height:posterHeight},
        tileRect:{x:0,y:0,width:posterWidth,height:posterHeight},
      }));
    }
    k.withArt(`lightbox-${id}`,()=>{
      const sn=Math.sin(angle),cs=Math.cos(angle);
      k.box(x-sn*.14,y,z-cs*.14,w+.19,h+.2,.3,0x263442,'metal',angle);
      const start=b.p.length/3,first=b.idx.length;
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        b.p.push(x+(u-.5)*w*cs+sn*.025,y+(v-.5)*h,z-(u-.5)*w*sn+cs*.025);
        b.uv.push((1+u*(posterWidth-2))/posterWidth,(1+v*(posterHeight-2))/posterHeight);
        b.tints.push(power,power,power);
      }
      b.idx.push(start,start+1,start+2,start,start+2,start+3);
      if(art)b.ranges.push(art.record('sign',{
        first,count:6,firstVertex:start,vertexCount:4,material,materialSlot:0,designId:b.design.id,
      }));
    });
  }

  return {
    put,
    flush(){
      let batches = 0, triangles = 0;
      for (const bucket of buckets) {
        if (!bucket.idx.length) continue;
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(bucket.p, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(bucket.uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(bucket.tints, 3));
        g.setIndex(bucket.idx);
        const mesh = new T.Mesh(g, createLightboxMaterial(k.paintTexture,bucket.slot,pending));
        mesh.name = `Night Tide / city lightbox (${bucket.slot.id})`;
        if(art){mesh.userData.artAuditRanges=bucket.ranges;mesh.userData.artAuditDesigns=[bucket.design];}
        k.world.add(mesh);
        batches += 1;
        triangles += bucket.idx.length / 3;
      }
      return {batches, triangles, ready: Promise.all(pending)};
    },
  };
}
