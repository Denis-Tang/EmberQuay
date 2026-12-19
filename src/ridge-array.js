import * as T from 'three';

const tau=2*Math.PI, focus=3.85, radius=5.88;
const steel=0x556e81, frame=0x3c5062, dark=0x263747, zinc=0x91a7b4, amber=0xcc672f;
const bowlDepth=r=>r*r/(4*focus);
// Positive axial distance points out of the reflector and toward the receiver.
const axis=(z,u,v,d)=>[u,9.70+.8*v+.6*d,z-.6*v+.8*d];
const dish=(z,a,r,t=0)=>axis(z,r*Math.cos(a),r*Math.sin(a),bowlDepth(r)+t);
const normal=(u,v,d)=>[u,.8*v+.6*d,-.6*v+.8*d];

function submit(k,z,positions,normals,indices,color,part){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setIndex(indices);
  // Vertices are already oriented; use the array's actual center for world bucketing.
  k.mesh(g,0,0,z,1,1,1,0,0,0,color,'metal',part);
  g.dispose();
}

// Turn a radial profile. Each edge has its own normals (a polished lip must
// not borrow the face normal of the return), but the curve is smooth around the axis.
function turn(k,z,profile,color,part,reverse=false){
  const steps=48,p=[],n=[],ix=[];
  for(let i=1;i<profile.length;i++){
    const [r0,t0]=profile[i-1],[r1,t1]=profile[i],dr=r1-r0,dt=t1-t0;
    const [b,c]=[[r0,t0],[r1,t1]].map(([r,t])=>{
      const base=p.length/3,slope=r*dr/(2*focus)+dt;
      const scale=(reverse?-1:1)/Math.hypot(dr,slope);
      for(let j=0;j<(r===0?1:steps);j++){
        const a=j*tau/steps;
        p.push(...dish(0,a,r,t));
        n.push(...normal(-slope*Math.cos(a)*scale,-slope*Math.sin(a)*scale,dr*scale));
      }
      return base;
    });
    const tri=(a,b,c)=>reverse?ix.push(a,c,b):ix.push(a,b,c);
    for(let j=0;j<steps;j++){
      const next=(j+1)%steps;
      if(r1>0)tri(b+(r0?j:0),c+j,c+next);
      if(r0>0)tri(b+j,c+(r1?next:0),b+next);
    }
  }
  submit(k,z,p,n,ix,color,part);
}

function reflector(k,z){
  const bed=[0,.81,1.48,2.21,2.94,3.68,4.42,5.16,5.86];
  turn(k,z,bed.map(r=>[r,0]),0x9bafbc,'reflector-bed');
  turn(k,z,[0,1.79,3.17,4.56,5.86].map(r=>[r,-.10]),0x7e949f,'reflector-shell',true);
  turn(k,z,[[0,.09],[.78,.09],[.81,.045]],0xb9cad4,'reflector-hub');
  // Not grille lines: three curved courses of replaceable aluminum skins.
  // Each skin has its own edge walls over the continuous support shell.
  const oxide=[0xc9d8de,0xc1d2dc,0xc6d5dd,0xc7d7de];
  for(const [row,[inner,outer,count]] of [[.81,2.53,8],[2.53,4.24,12],[4.24,5.75,16]].entries()){
    for(let i=0;i<count;i++){
      const start=i*tau/count,span=tau/count,cols=48/count,rows=3;
      const p=[],n=[],ix=[];
      for(let j=0;j<=rows;j++){
        const r=T.MathUtils.lerp(inner+.027,outer-.027,j/rows),gap=.027/r;
        const slope=r/(2*focus),unit=1/Math.hypot(1,slope);
        for(let h=0;h<=cols;h++){
          const a=start+T.MathUtils.lerp(gap,span-gap,h/cols);
          p.push(...dish(0,a,r,.083));
          n.push(...normal(-slope*Math.cos(a)*unit,-slope*Math.sin(a)*unit,unit));
          if(j>0&&h>0){
            const v=p.length/3-1,b=v-cols-1;
            ix.push(b-1,v-1,v,b-1,v,b);
          }
        }
      }
      function edge(a,b){
        const l=p.slice(a*3,a*3+3),r=p.slice(b*3,b*3+3);
        const lower=([x,y,z])=>[x,y-.6*.046,z-.8*.046];
        const base=p.length/3, normal=new T.Vector3().fromArray(r).sub(new T.Vector3().fromArray(l))
          .cross(new T.Vector3(0,-.6,-.8)).normalize().toArray();
        p.push(...l,...r,...lower(r),...lower(l));
        n.push(...normal,...normal,...normal,...normal);
        ix.push(base,base+1,base+2,base,base+2,base+3);
      }
      for(let j=0;j<rows;j++){
        const a=j*(cols+1),b=a+cols+1;
        edge(b,a);edge(a+cols,b+cols);
      }
      const outerStart=rows*(cols+1);
      for(let h=0;h<cols;h++){
        edge(h,h+1);edge(outerStart+h+1,outerStart+h);
      }
      submit(k,z,p,n,ix,oxide[(i*5+Math.floor(i/3)+row*3)%oxide.length],'reflector-panel');
    }
  }
  turn(k,z,[[5.72,-.105],[5.73,.093],[5.89,.093],[5.96,.047],[5.96,-.15],[5.86,-.19],[5.72,-.105]],amber,'reflector-rim');
}

function backStructure(k,z){
  const rod=(a,b,r,c,s=6)=>k.rod(...a,...b,r,c,'metal',s);
  for(let i=0;i<8;i++){
    const a=(i+.5)*tau/8,b=a+tau/8;
    const root=dish(z,a,1.06,-.56),heel=dish(z,a,2.38,-1.18),knee=dish(z,a,3.88,-1.09);
    const j1=dish(z,a,2.38,-.20),j2=dish(z,a,3.88,-.20),lip=dish(z,a,5.77,-.145);
    // Triangulated depth gives the rim a load path back to the elevation cradle.
    rod(root,j1,.085,zinc);rod(j1,j2,.084,zinc);rod(j2,lip,.092,zinc);
    rod(root,heel,.123,frame);rod(heel,knee,.115,frame);rod(knee,lip,.096,steel);
    rod(heel,j1,.071,steel);rod(heel,j2,.067,steel);rod(knee,j2,.075,steel);
    rod(heel,dish(z,b,2.38,-1.18),.102,steel);
    rod(knee,dish(z,b,3.88,-1.09),.091,frame);
  }
  rod(axis(z,0,0,-.065),axis(z,0,0,-.66),1.04,zinc,16);
  rod(axis(z,0,0,-.59),axis(z,0,0,-.97),.83,frame,16);
  for(const s of [-1,1]){
    const pin=[s*1.14,7.55,z-.12];
    rod(pin,axis(z,s*.53,-.26,-.83),.22,steel,8);
    rod(pin,dish(z,-Math.PI/2+s*Math.PI/8,2.38,-1.18),.145,zinc,8);
  }
}

function receiver(k,z){
  const rod=(a,b,r,c,s=6)=>k.rod(...a,...b,r,c,'metal',s);
  const center=(d)=>axis(z,0,0,d);
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4;
    const collar=axis(z,.26*Math.cos(a),.26*Math.sin(a),focus+.14);
    const foot=dish(z,a,5.68,.29);
    rod(foot,collar,.074,steel,8);
    rod(dish(z,a,5.78,.05),foot,.129,zinc,8);
  }
  // Flared waveguide faces the bowl; the insulated receiver sits behind its phase center.
  const horn=new T.CylinderGeometry(.19,.38,.30,16,1);
  k.mesh(horn,...center(focus-.18),1,1,1,Math.acos(.6),0,0,zinc,'metal','feed-horn');
  horn.dispose();
  rod(center(focus-.04),center(focus+.38),.29,amber,16);
  rod(center(focus+.35),center(focus+.47),.31,frame,16);
  rod(center(focus-.335),center(focus-.31),.24,dark,12);
}

function drive(k,z){
  // Stationary azimuth bearing, rotating fork, then a transverse elevation axis.
  k.cyl(0,5.14,z,2.14,2.22,.30,frame,'metal',24);
  k.cyl(0,5.36,z,2.08,2.08,.17,zinc,'metal',24);
  k.cyl(0,5.55,z,1.98,2.10,.24,amber,'metal',24);
  k.box(0,5.76,z,3.55,.26,2.50,steel,'metal');
  const cheek=new T.Shape();
  [[-1.17,5.73],[1.18,5.73],[.69,7.28],[.44,7.85],[-.46,7.85],[-.75,7.38]].forEach(([u,y],i)=>i?cheek.lineTo(u,y):cheek.moveTo(u,y));
  cheek.closePath();
  const casting=new T.ExtrudeGeometry(cheek,{depth:.49,bevelEnabled:false});
  for(const s of [-1,1]){
    k.mesh(casting,s*1.47-.245,0,z,1,1,1,0,Math.PI/2,0,amber,'metal','elevation-fork');
    const bearing=(a,b,r,c,n=16)=>k.rod(s*a,7.55,z-.12,s*b,7.55,z-.12,r,c,'metal',n);
    bearing(1.03,1.35,.49,zinc);bearing(1.62,1.90,.57,frame);bearing(1.88,1.97,.44,zinc);
    bearing(1.96,2.05,.29,steel,12);
  }
  casting.dispose();
  // A reducer, motor and cable sweep on one end distinguish the driven trunnion.
  k.box(1.79,6.89,z+.08,.68,.77,.63,frame,'metal');
  k.rod(1.77,6.89,z+.32,1.77,6.89,z+.95,.226,zinc,'metal',12);
  k.rod(1.77,6.89,z+.89,1.77,6.89,z+1.07,.197,dark,'metal',12);
  k.rod(1.70,6.60,z+.15,1.49,6.12,z+.48,.045,frame);
  k.rod(1.49,6.12,z+.48,1.10,5.84,z+.55,.045,frame);

  // Locked inspection landing on the stationary roof, outside the swept bearing.
  k.box(2.76,5.09,z-1.91,1.35,.18,.89,steel,'metal');
  k.box(2.76,5.21,z-1.90,.69,.065,.56,zinc,'metal');
  k.box(2.76,5.262,z-1.99,.24,.044,.064,frame,'metal');
  for(const [x,d] of [[2.12,-2.32],[3.39,-2.32],[3.39,-1.49]]){
    k.rod(x,5.16,z+d,x,6.04,z+d,.05,steel);
  }
  for(const y of [5.62,6.04]){
    k.rod(2.12,y,z-2.32,3.39,y,z-2.32,.047,amber);
    k.rod(3.39,y,z-2.32,3.39,y,z-1.49,.047,amber);
  }
}

export function ridgeArray(k,z){
  reflector(k,z);
  backStructure(k,z);
  receiver(k,z);
  drive(k,z);
}
