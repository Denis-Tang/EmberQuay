import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';
import { random } from './world-kit.js';

const tau = 2*Math.PI;

// Model the cup and the underside together: at player height the silhouette
// is formed by the rolled outer lip, not the stamens in the middle.
export function lotus(k, floor) {
  const rng = random(9721), base = floor+2.18;
  const p = [], uv = [], colors = [], index = [];
  const catalog = artCatalogFor(k.world), ranges = [];
  const name = 'Sky Bloom / sunrise lotus';
  function surface(part,cols,rows,vertex) {
    const first = index.length, firstVertex = p.length/3;
    for (let row=0;row<=rows;row++) for (let col=0;col<=cols;col++) {
      const i = p.length/3;
      const [x,y,z,tint] = vertex(col/cols,row/rows);
      p.push(x,y,z);
      colors.push(tint.r,tint.g,tint.b);
      uv.push(col/cols,row/rows);
      if (row && col) index.push(i-cols-2,i-1,i,i-cols-2,i,i-cols-1);
    }
    if (catalog) ranges.push(catalog.record('geometry',{part,first,firstVertex,
      count:index.length-first,vertexCount:p.length/3-firstVertex,material:name,materialSlot:0}));
  }

  // Pleated lotus pads on stems, tipped towards the sun. A narrow split
  // runs from the petiole to the edge of each pad.
  k.cyl(0,floor+1.14,0,.31,.45,2.28,0x427448,'leaf',20);
  for (let j=0;j<9;j++) {
    const a = j*tau/9, r = 1.5+rng()*.66, size = .91+rng()*.58;
    const x = r*Math.sin(a), z = r*Math.cos(a), y = floor+.67+.79*rng();
    k.rod(.22*Math.sin(a),floor,.22*Math.cos(a),x,y,z,.068,0x629354,'leaf',8);
    const root = new T.Color(0x0c5546), tip = new T.Color(j%2 ? 0x79a945 : 0x43a67c);
    surface('pad',48,7,(u,t)=>{
      const angle = a+.11+u*(tau-.22), radial = size*(.015+t)*(.96+.04*Math.sin(angle*6));
      const fold = .095*Math.sin(angle*8+j)+.04*Math.sin(angle*12);
      const height = y+radial*(.16*Math.cos(angle-a)+t*(.23+fold));
      return [x+radial*Math.sin(angle),height,z+radial*Math.cos(angle),root.clone().lerp(tip,t*.83+fold)];
    });
  }

  // Each whorl opens a little further. Width, twist, lip and blush vary
  // independently, so adjacent petals never look like rotated copies.
  const whorls = [
    [13,4.68,1.16,1.14,0x932443,0xfa6f87,0xffb99e],
    [12,4.03,2.24,1.21,0xbd335c,0xff97a2,0xffd0af],
    [10,3.11,3.15,1.07,0xde5965,0xffb6a0,0xffe8bf],
    [8,2.02,3.73,.89,0xf28652,0xffcc8c,0xffedd0],
  ];
  for (const [layer,[count,radius,height,width,heart,body,edge]] of whorls.entries()) {
    const start = new T.Color(heart), blush = new T.Color(body), rim = new T.Color(edge);
    for (let i=0;i<count;i++) {
      const a = (i+.39*layer)*tau/count+.048*rng(), tilt = .88+rng()*.22;
      const twist = (rng()-.5)*.69, reach = radius*(.94+rng()*.11);
      const spread = width*(.9+rng()*.22), shade = .81+rng()*.19;
      surface('petal',12,16,(u,t)=>{
        const side = u*2-1, wave = Math.sin(Math.PI*t);
        const w = spread*(.012+Math.pow(wave,.67)*(.71+.53*t));
        const across = w*side, yaw = a+twist*t*.33;
        const roll = w*(.36*side*side+.27*side*twist+.03*Math.cos(4*side+3*t));
        const radial = .2+reach*(t+.09*wave)-roll*layer*.26;
        const lift = height*tilt*(t-.18*wave)+(.48-.12*layer)*Math.sin(t*t*Math.PI);
        const y = base+.14*layer+lift+roll+.11*Math.sin(t*6+i)*t;
        const tint = start.clone().lerp(blush,t*t).lerp(rim,Math.pow(t,5)*.82+side*side*.14);
        tint.multiplyScalar(shade*(.78+.22*t+.1*side));
        return [radial*Math.sin(yaw)+across*Math.cos(yaw),y,radial*Math.cos(yaw)-across*Math.sin(yaw),tint];
      });
    }
  }
  k.cyl(0,base+1.6,0,.81,.31,3.2,0xde8b26,'leaf',24);
  for (let i=0;i<32;i++) {
    const a = i*tau/32, r = .91+rng()*.44, y = base+3.65+rng()*.54;
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    k.rod(x*.46,base+2.4,z*.46,x,y,z,.031,0xe5a641,'leaf');
    k.sphere(x,y,z,.093,.19,.093,0xffcd51,'leaf');
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({name,vertexColors:true,roughness:.61,side:T.DoubleSide});
  material.defines = {USE_UV:''};
  material.onBeforeCompile = shader=>{
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // Fine radial veins soften away below two pixels per period.
      float phase = (vUv.x-.5)*(52.+17.*vUv.y)+.3*sin(vUv.y*9.);
      float visible = 1.-smoothstep(1.,3.,fwidth(phase));
      diffuseColor.rgb *= 1.+visible*.042*cos(phase)*sin(3.14159*vUv.y);`)
      .replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * mix(.17,.58,smoothstep(.025,.31,diffuseColor.r));`);
  };
  const mesh = new T.Mesh(geometry,material);
  mesh.name = name;
  // Thin curled petals transmit daylight; avoid self-shadow speckle on the rim.
  mesh.castShadow = true;
  if (catalog) mesh.userData.artAuditRanges = ranges;
  k.world.add(mesh);
  return {batches:1,triangles:index.length/3};
}
