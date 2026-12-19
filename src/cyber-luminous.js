import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';

// The normal/depth pass sees the centerline only (zero area). The city and
// mirror cameras each expand its envelope in their own view; no halo can shine
// through opaque buildings and no transparent cards participate in ambient AO.
export function bentGlass(root){
  const p=[],dir=[],width=[],offset=[],color=[],index=[],ranges=[];const v=new T.Vector3(),col=new T.Color();
  const art=artCatalogFor(root),material='Discharge tubes and light scatter';
  function stroke(path,tint,r=.065,power=1,scatter=false){
    if(path.length<2)return;const base=p.length/3,first=index.length;col.set(tint).multiplyScalar(power);
    for(let i=0;i<path.length;i++){
      const prev=path[Math.max(0,i-1)],next=path[Math.min(path.length-1,i+1)];v.set(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      for(const side of [-1,1]){p.push(...path[i]);dir.push(v.x,v.y,v.z);width.push(scatter?-r:r);offset.push(side);color.push(col.r,col.g,col.b);}
      if(i){const j=base+i*2;index.push(j-2,j-1,j,j,j-1,j+1);}
    }
    // The submitted ribbon expands in the shader; range metadata does not
    // certify its screen-space coverage in the opaque diagnostic mask.
    if(art)ranges.push(art.record('geometry',{part:'glass-tube-stroke',first,count:index.length-first,
      firstVertex:base,vertexCount:p.length/3-base,material,materialSlot:0,tint,radius:r}));
  }
  return {stroke,flush(){const g=new T.BufferGeometry();for(const [key,vals,n] of [['position',p,3],['axis',dir,3],['tubeWidth',width,1],['flank',offset,1],['ink',color,3]])g.setAttribute(key,new T.Float32BufferAttribute(vals,n));g.setIndex(index);
    const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`attribute vec3 axis,ink; attribute float tubeWidth,flank; varying float d,depth,scatter; varying vec3 rgb;
        void main(){vec4 at=modelViewMatrix*vec4(position,1.);vec3 a=mat3(modelViewMatrix)*axis;vec3 n=cross(normalize(-at.xyz),a);scatter=step(tubeWidth,0.);at.xyz+=n/max(length(n),.025)*flank*abs(tubeWidth)*4.;gl_Position=projectionMatrix*at;d=flank;depth=-at.z;rgb=ink;}`,
      fragmentShader:`varying float d,depth,scatter;varying vec3 rgb;void main(){float x=abs(d);float edge=max(fwidth(d),.012);float bore=1.-smoothstep(.10,.10+edge,x);float aura=exp(-5.*x*x)*exp(-4.2*x)*(1.-smoothstep(.82,1.,x));float fog=exp(-depth*depth*.00010);vec3 neon=rgb*(aura*.64+bore*1.55)+vec3(.12)*bore;
        vec3 halo=rgb*exp(-6.8*x*x);
        gl_FragColor=vec4(mix(neon,halo,scatter)*fog,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});const m=new T.Mesh(g,mat);m.name=material;m.renderOrder=2;
    if(art)m.userData.artAuditRanges=ranges;
    root.add(m);return{batches:1,triangles:index.length/3};}};
}
