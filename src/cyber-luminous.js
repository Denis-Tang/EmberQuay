import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';

// The normal/depth pass sees the centerline only (zero area). The city and
// mirror cameras each expand its envelope in their own view; no halo can shine
// through opaque buildings and no transparent cards participate in ambient AO.
function bentGlass(root){
  const p=[],dir=[],width=[],offset=[],color=[],index=[],ranges=[];const v=new T.Vector3(),col=new T.Color();
  const art=artCatalogFor(root),material='Night Tide / glass discharge and atmospheric envelope';
  function stroke(path,tint,r=.065,power=1){
    if(path.length<2)return;const base=p.length/3,first=index.length;col.set(tint).multiplyScalar(power);
    for(let i=0;i<path.length;i++){
      const prev=path[Math.max(0,i-1)],next=path[Math.min(path.length-1,i+1)];v.set(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      for(const side of [-1,1]){p.push(...path[i]);dir.push(v.x,v.y,v.z);width.push(r);offset.push(side);color.push(col.r,col.g,col.b);}
      if(i){const j=base+i*2;index.push(j-2,j-1,j,j,j-1,j+1);}
    }
    // The submitted ribbon expands in the shader; range metadata does not
    // certify its screen-space coverage in the opaque diagnostic mask.
    if(art)ranges.push(art.record('geometry',{part:'glass-tube-stroke',first,count:index.length-first,
      firstVertex:base,vertexCount:p.length/3-base,material,materialSlot:0,tint,radius:r}));
  }
  return {stroke,flush(){const g=new T.BufferGeometry();for(const [key,vals,n] of [['position',p,3],['axis',dir,3],['tubeWidth',width,1],['flank',offset,1],['ink',color,3]])g.setAttribute(key,new T.Float32BufferAttribute(vals,n));g.setIndex(index);
    const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`attribute vec3 axis,ink; attribute float tubeWidth,flank; varying float d,depth; varying vec3 rgb;
        void main(){vec4 at=modelViewMatrix*vec4(position,1.);vec3 a=mat3(modelViewMatrix)*axis;vec3 n=cross(normalize(-at.xyz),a);at.xyz+=n/max(length(n),.025)*flank*tubeWidth*4.;gl_Position=projectionMatrix*at;d=flank;depth=-at.z;rgb=ink;}`,
      fragmentShader:`varying float d,depth;varying vec3 rgb;void main(){float x=abs(d);float edge=max(fwidth(d),.012);float bore=1.-smoothstep(.10,.10+edge,x);float aura=exp(-5.*x*x)*exp(-4.2*x)*(1.-smoothstep(.82,1.,x));float fog=exp(-depth*depth*.00010);gl_FragColor=vec4((rgb*(aura*.71+bore*1.20)+vec3(.21)*bore)*fog,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});const m=new T.Mesh(g,mat);m.name=material;m.renderOrder=2;
    if(art)m.userData.artAuditRanges=ranges;
    root.add(m);return{batches:1,triangles:index.length/3};}};
}
const PI=Math.PI,TAU=2*PI,cyan=0x38e7ed,rose=0xff498c,gold=0xffa553,iron=0x344b5a;
function circleCoords(fn,a=0,b=TAU,n=48){return Array.from({length:n+1},(_,i)=>fn(a+(b-a)*i/n));}
function structural(k,points,rad,col=iron){for(let i=1;i<points.length;i++)k.rod(...points[i-1],...points[i],rad,col,'metal',7);}
function face(route,x,z,yaw){const sn=Math.sin(yaw),cs=Math.cos(yaw);return route.map(([u,y,v=0])=>[x+u*cs+v*sn,y,z-u*sn+v*cs]);}
function ampoule(k,lights){
  // An oblique orbital instrument, carried beyond the building perimeter on
  // three oxbows. It reads as a floating broken ellipse from the street below.
  const arc=(a,r=12.85,y=28.4)=>[-3.9+r*Math.cos(a),y+4.4*Math.cos(a)+2.5*Math.sin(a),-45+r*.82*Math.sin(a)];
  structural(k,circleCoords(a=>arc(a),0,TAU,48),.37,0x596f7b);
  structural(k,circleCoords(a=>arc(a,12.65,27.62),-.62,4.88,37),.16,0x879297);
  for(let j=0;j<27;j++){const a=j*TAU/27;structural(k,[arc(a,12.65,27.62),arc(a+.016)],.083,0x6c8190);}
  for(const [from,to,tint] of [[-.22,1.20,cyan],[1.25,2.72,cyan],[2.79,3.70,0x8ed3d5],[4.15,5.03,gold],[5.27,5.99,0x6bb5bd]])lights.stroke(circleCoords(a=>arc(a,13.13,28.59),from,to,18),tint,.22,2.10);
  for(const a of [.27,2.03,3.86,5.26]){const p=arc(a);k.rod(-3.9+4.3*Math.cos(a),15.5,-45+4.04*Math.sin(a),...p,.23,0x536874,'metal',8);}
  // A dark negative-space cleft between unequal prongs is crossed only by the
  // suspended aperture. The station silhouette still reads with the lights off.
  const optic=a=>[-3.77+2.74*Math.cos(a),39.0+2.74*Math.sin(a),-43.2];
  structural(k,circleCoords(optic),.33,0x63798a);lights.stroke(circleCoords(a=>[-3.77+2.74*Math.cos(a),39.0+2.74*Math.sin(a),-42.85],.13,6.13,38),gold,.155,1.84);
  structural(k,[[-10.05,43.4,-44.0],[-5.86,40.63,-43.4]],.16,iron);structural(k,[[-1.46,40.53,-43.5],[1.66,46.0,-44]],.18,iron);
  // Azimuth spine: a fork surrounds both exterior lifts.
  for(const a of [-1,1]){const route=[[-4.1+a*2.42,10.7,-39.34],[-4.1+a*2.42,18.1,-39.34],[-4.1+a*3.8,21.5,-39.1],[-4.1+a*3.8,24.6,-40.25],[a<0?-10.63:2.4,a<0?44.75:51.85,-41.64]];
    structural(k,route,.15,iron);lights.stroke(route.map(([x,y,z])=>[x,y,z+.15]),a<0?cyan:0x70a4ba,.088,.94);}
}
function capsuleBank(k,lights,x,z,yaw,y0){
  const transform=(u,y,v)=>face([[u,y,v]],x,z,yaw)[0];
  // A real stack of offset cantilevered rooms; each has an octagonal prow,
  // deep round port, landing sill and a dark service connection at the rear.
  const port=new T.TorusGeometry(1,.106,6,20),disc=new T.CircleGeometry(1,20),body=new T.CylinderGeometry(1,1,1,8,1,false);body.rotateX(PI/2);body.rotateZ(PI/8);
  for(let i=0;i<6;i++)k.withArt(`capsule-${i}`,()=>{
    const row=i%3,y=y0+row*3.35+(i>2?1.30:0),u=(i>2?1:-1)*1.30,v=(i%2===0?1.45:1.0),[xx,yy,zz]=transform(u,y,v);
    k.box(...transform(u,y,v*.43),2.05,1.73,v*1.52,0x334551,'metal',yaw);
    k.mesh(body,xx,yy,zz,1.26,1.10,v,0,yaw,0,i%2?0x81919b:0x657987,'metal');
    const pv=v*1.5+.032;k.mesh(disc,...transform(u,y,pv),.70,.70,1,0,yaw,0,0x294453,'glass');k.mesh(port,...transform(u,y,pv+.035),.74,.74,.56,0,yaw,0,0x536c7a,'metal');
    const point=a=>transform(u+.75*Math.cos(a),y+.75*Math.sin(a),pv+.095);
    lights.stroke(circleCoords(point,.09,1.49*PI,20),i%3===0?gold:0x62d7df,.050,1.05);
    k.box(...transform(u,y-1.08,v-.18),2.38,.17,v+.67,0x5b707a,'metal',yaw);
  });
  port.dispose();disc.dispose();body.dispose();
}
function skyrail(k,lights,x,z,yaw,len,y0,tint){
  const map=(u,y,v)=>face([[u,y,v]],x,z,yaw)[0];
  // A glazed diagonal people-mover follows the outside of a tower. Flat landings
  // between climbs and its underside frame make the route readable in silhouette.
  const pts=[[-len*.50,y0],[-len*.36,y0],[-len*.06,y0+3.2],[len*.11,y0+3.2],[len*.39,y0+6.56],[len*.5,y0+6.56]];
  for(const side of [-.53,.53]){
    const lower=pts.map(([u,y])=>map(u,y,side));structural(k,lower,.11,iron);
    lights.stroke(pts.map(([u,y])=>map(u,y+.21,side)),side>0?tint:0x557d92,.088,side>0?1.32:.65);
    structural(k,pts.map(([u,y])=>map(u,y+1.42,side)),.076,0x6b838a);
  }
  for(let i=1;i<pts.length;i++){
    const [a,b]=[pts[i-1],pts[i]],n=Math.ceil((b[0]-a[0])/.67);
    for(let j=0;j<n;j++){
      const u=a[0]+(b[0]-a[0])*j/n,y=a[1]+(b[1]-a[1])*j/n;
      k.box(...map(u,y-.06,0),(b[0]-a[0])/n+.024,.20,1.27,0x526371,'metal',yaw);
      if(j%2===0){for(const v of [-.52,.52])k.rod(...map(u,y,v),...map(u,y+1.42,v),.031,0x7f9596,'metal',6);k.rod(...map(u,y+1.42,-.52),...map(u,y+1.42,.52),.047,0x6e8186,'metal',6);}
    }
  }
}
function cloudDeck(k,lights,x,z,yaw,base,scale=1){
  // Three inhabitable, lenticular sky salons open from the side of the main
  // core. Asymmetrical sweeps and setbacks leave real slots of sky between them.
  const shape=new T.Shape();shape.moveTo(-.50,.10);shape.lineTo(.44,.10);shape.quadraticCurveTo(.59,-.05,.44,-.33);shape.bezierCurveTo(.25,-.87,-.14,-1.07,-.42,-.82);shape.quadraticCurveTo(-.59,-.57,-.50,.1);
  const shell=new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false,curveSegments:8});shell.rotateX(-PI/2);
  for(let i=0;i<3;i++)k.withArt(`deck-${i}`,()=>{
    const u0=[-1.15,1.18,-.28][i]*scale,w=[11.8,9.1,6.85][i]*scale,d=[3.71,4.15,3.22][i]*scale,y=base+i*3.92*scale;
    const point=(u,v,up)=>face([[u0+u*w,y+up,v*d]],x,z,yaw)[0],pos=point(0,0,0);
    for(const [dy,ww,dd,h,c,m] of [[-.43,1.034,1.035,.49,0x768591,'metal'],[0,1,1,1.48,0x334e65,'glass'],[1.47,1.02,1.04,.29,0x99a5a4,'metal']])k.mesh(shell,pos[0],y+dy,pos[2],w*ww,h*scale,d*dd,0,yaw,0,c,m);
    const vertices=shape.getPoints(10).filter(v=>v.y<-.14);const lip=vertices.map(p=>point(p.x*1.021,-p.y*1.055,1.56*scale));
    lights.stroke(lip,i===1?0xffb77e:0xfc689e,.102*scale,1.7);const baseLine=vertices.map(p=>point(p.x*1.031,-p.y*1.051,-.25*scale));lights.stroke(baseLine.slice(0,Math.ceil(baseLine.length*.55)),0x69cbd1,.056*scale,1.15);
    for(let j=0;j<vertices.length;j+=3){const p=vertices[j];structural(k,[point(p.x,-p.y,.03),point(p.x,-p.y,1.46*scale)],.038*scale,0x758b91);}
    structural(k,[point(-.29,.66,-.44),point(-.24,.04,-2.51*scale)],.13*scale,iron);structural(k,[point(.25,.66,-.44),point(.22,.04,-2.51*scale)],.13*scale,iron);
  });
  shell.dispose();
}
function nightManta(k,lights){
  // A fishmonger advertises with a free-standing bent-glass ray, not a screen.
  // The ray is drawn in flight, with swept wings and a tail curling off its truss.
  const x=-8.75,z=-5.35,y=8.15,yaw=.23,world=route=>face(route.map(([u,v])=>[u*1.73,y+v*1.48,.16]),x,z,yaw);
  const smooth=coords=>{const path=new T.CatmullRomCurve3(world(coords).map(p=>new T.Vector3(...p)));return path.getPoints(coords.length*4).map(v=>v.toArray());};
  structural(k,face([[-1.9,y-1,-.12],[1.7,y-1,-.12],[1.04,y+.38,-.12],[-1.91,y-1,-.12]],x,z,yaw),.065,iron);
  structural(k,face([[-1.6,y-1.0,-.12],[-1.6,y-3.10,-.40]],x,z,yaw),.10,iron);
  lights.stroke(smooth([[-2.42,.73],[-1.45,.62],[-.56,1.00],[.02,1.12],[.51,.72],[1.84,1.30],[1.29,.11],[.57,-.48],[.21,-.60],[-.51,-.27],[-1.40,.31],[-2.42,.73]]),0x60f5de,.10,1.58);
  lights.stroke(smooth([[.22,-.55],[.47,-.74],[.86,-1.38],[1.29,-1.67],[1.82,-1.61],[2.32,-1.24]]),0xff8d76,.081,1.42);
  for(let i=0;i<3;i++)lights.stroke(smooth([[-.59+i*.17,.67],[-.31+i*.16,.28],[-.04+i*.15,.01]]),0xffb578,.044,1.07);
}
export function luminousCity(k){
  const l=bentGlass(k.world);
  k.withArt('northern-beacon-orbit',()=>ampoule(k,l));
  k.withArt('night-manta-neon',()=>nightManta(k,l));
  k.withArt('market-outer-cloud-decks',()=>cloudDeck(k,l,30.5,-5.92,-PI/2,6.08));
  k.withArt('freight-cloud-decks',()=>cloudDeck(k,l,-12.54,-8.53,.16,15.26,.81));
  k.withArt('south-gate-cloud-decks',()=>cloudDeck(k,l,4.72,33.10,PI+.08,13.15,.95));
  k.withArt('platform-capsule-bank',()=>capsuleBank(k,l,10.47,-9.99,-PI*.42,12.0));
  k.withArt('market-capsule-bank',()=>capsuleBank(k,l,28.35,11.55,-PI/2,10.15));
  k.withArt('freight-skyrail',()=>skyrail(k,l,-13.06,-7.91,0,8.85,12.0,gold));
  k.withArt('market-skyrail',()=>skyrail(k,l,31.31,5.44,-PI*.5,13.35,6.16,rose));
  k.withArt('outer-west-skyrail',()=>skyrail(k,l,-30.5,6.74,PI*.5,10.2,6.01,cyan));
  // Service trunks can be followed from street cabinets up to the elevated
  // decks. Their secondary return lines stop at junctions instead of outlining
  // every window and roof edge in the district.
  for(const [x,z,yaw,tint,route] of [
    [-5.58,9.61,PI/2,0x45c9cd,[[-4.85,1.25],[-4.85,3.31],[-4.43,3.73],[.41,3.73],[.75,4.06],[.75,6.15],[1.18,6.56],[3.12,6.56],[3.12,7.75]]],
    [6.55,10.35,-PI/2,0xd95195,[[-5.41,2.98],[-3.24,2.98],[-2.58,3.60],[1.86,3.60],[2.36,4.10],[2.36,6.75],[3.77,8.1],[3.77,9.21]]],
    [-16.47,9.5,-PI/2,0xf6a264,[[-4.76,2.05],[-4.76,4.54],[-4.1,5.2],[1.72,5.2],[2.2,5.68],[2.2,9.63]]],
    [-10.94,13.53,0,cyan,[[-2.24,7.9],[-2.24,10.35],[-.76,11.83],[-.76,16.40],[-2.30,17.94],[-2.30,22.2]]],
    [11.07,14.53,0,rose,[[-2.13,9.15],[-2.13,13.2],[-.55,14.77],[-.55,22.45],[1.7,24.65],[1.70,30]]],
    [13.30,-6.84,0,rose,[[1.7,12],[1.7,19.14],[.29,20.49],[.29,26.75],[1.65,28.05],[1.65,37.8]]],
    [-21.00,-31.95,.15,0xde995a,[[-2.1,3.8],[-2.1,11.8],[.0,13.95],[.0,20.10],[2.17,22.1],[2.17,32.01]]],
    [30.49,13.57,-PI/2,rose,[[-4.75,4.11],[.97,4.11],[1.43,4.67],[1.43,11.75],[2.56,12.91],[2.56,19.61]]],
    [4.64,32.55,PI,0x55cfd4,[[-1.7,4.1],[-1.7,12.8],[.31,14.83],[.31,21.3],[2.79,23.74],[2.79,31.5]]]
  ])k.withArt(`service-trunk-${x}-${z}`,()=>{
    const path=face(route,x,z,yaw);structural(k,path,.104,0x5b6875);l.stroke(face(route.map(([u,y])=>[u,y,.105]),x,z,yaw),tint,.067,1.33);
    const branch=route.slice(0,Math.min(4,route.length)).map(([u,y])=>[u+.19,y-.15,.016]);l.stroke(face(branch,x,z,yaw),tint,.032,.72);
    const last=route[2];k.box(...face([[last[0],last[1],.01]],x,z,yaw)[0],.37,.46,.28,0x637079,'metal',yaw);
  });
  return l.flush();
}
