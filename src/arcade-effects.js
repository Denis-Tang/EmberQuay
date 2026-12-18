import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';
import {random} from './world-kit.js';

// One depth-tested batch for the wall washes and occasional high service faults.
export function districtEffects(root){
  const positions=[],uv=[],colors=[],events=[],indices=[],time={value:0},rng=random(913);
  function patch(f,u,y,v,w,h,tint,kind){
    const start=positions.length/3,color=new T.Color(tint),phase=rng(),period=9+8*rng();
    for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]){
      const x=u+(a-.5)*w;
      // Expand only in the colour pass so the AO/depth prepass sees no solid panel.
      positions.push(f.px(x,v),y,f.pz(x,v));
      uv.push(a,b);colors.push(color.r,color.g,color.b);
      events.push(kind,phase,period,h);
    }
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  function finish(){
    const g=new T.BufferGeometry();
    for(const [name,data,n] of [['position',positions,3],['uv',uv,2],['tint',colors,3],['cycle',events,4]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,n));
    g.setIndex(indices);
    g.computeBoundingSphere();
    g.boundingSphere.radius+=2.13; // Include the height expanded in the vertex shader.
    const material=new T.ShaderMaterial({
      uniforms:{time},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`attribute vec3 tint; attribute vec4 cycle;
        varying vec2 p; varying vec3 tone,clock;
        void main(){
          p=uv; tone=tint; clock=cycle.xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(0.,uv.y*cycle.w,0.),1.);
        }`,
      fragmentShader:`uniform float time;
        varying vec2 p; varying vec3 tone,clock;
        void main(){
          float amount;
          if(clock.x<.5){
            float width=mix(.28,.455,p.y);
            float edge=1.-smoothstep(width-.145,width+.045,abs(p.x-.5));
            amount=.088*edge*smoothstep(0.,1.,p.y);
          }else{
            float age=mod(time+clock.y*clock.z,clock.z);
            if(clock.x<1.5){
              if(age>2.35)discard;
              float drift=.085*sin(7.*p.y-2.4*age+clock.y*6.);
              vec2 d=vec2((p.x-.5-drift)/(.13+.29*p.y),(p.y-.39*age)/.36);
              amount=.13*exp(-dot(d,d)*1.6)*smoothstep(0.,.24,age)
                *(1.-smoothstep(1.1,2.35,age))*smoothstep(0.,.1,p.y)
                *(1.-smoothstep(.65,1.,p.y))*(1.-smoothstep(.34,.5,abs(p.x-.5)));
            }else{
              if(age>.48)discard;
              float y=p.y*7.,i=floor(y);
              float bend=mix(sin(i*13.7+clock.y*30.),sin((i+1.)*13.7+clock.y*30.),fract(y));
              float x=abs(p.x-.5-.18*bend*sin(3.14159*p.y)-.10*sin(6.*age+p.y*4.));
              amount=(.52*exp(-x*72.)+.09*exp(-x*10.))*sin(3.14159*p.y)
                *smoothstep(0.,.085,age)*(1.-smoothstep(.16,.48,age));
            }
          }
          gl_FragColor=vec4(tone*amount,1.);
        }`,
    });
    const mesh=new T.Mesh(g,material),art=artCatalogFor(root);
    mesh.name='Arc Undercity / service lights';
    if(art)art.withArt('service-lights',()=>{mesh.userData.artAuditRanges=[art.record('geometry',{
      first:0,count:indices.length,firstVertex:0,vertexCount:positions.length/3,material:mesh.name,materialSlot:0,
    })];});
    root.add(mesh);
    return {batches:1,triangles:indices.length/3};
  }
  return {
    wash:(f,u,tint)=>patch(f,u,.88,.012,2.74,2.13,tint,0),
    steam:(f,u,v)=>patch(f,u,4.46,v,1.26,1.62,0xbeddea,1),
    arc:(f,u,v)=>patch(f,u,6.08,v,.52,.48,0xffcb65,2),
    update:t=>{time.value=t;},finish,
  };
}
