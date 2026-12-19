import * as T from 'three';

// A separate receiver keeps the aqueduct, cascade and dye bath out of the
// horizontal reflection pass. The same height drives the mesh and mirror.
export function lilyPool(world,[x,z,w,d,h]){
  const mat=new T.MeshStandardMaterial({color:0x277f7c,roughness:.68,metalness:0});
  const mirror=mat.userData.streetMirror={texture:{value:null},matrix:{value:new T.Matrix4()},active:{value:0},time:{value:0}};
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{poolImage:mirror.texture,poolProject:mirror.matrix,poolOn:mirror.active,poolTime:mirror.time});
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 poolPoint;`).replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      poolPoint=(modelMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 poolPoint;
      uniform mat4 poolProject;
      uniform sampler2D poolImage;
      uniform float poolOn, poolTime;`).replace('#include <opaque_fragment>',`
      if(poolOn>.5){
        vec4 projected=poolProject*vec4(poolPoint,1.);
        vec2 p=poolPoint.xz;
        float wave=sin(p.x*5.3+p.y*9.2+poolTime*.53);
        float swell=sin(p.y*15.4-p.x*3.2-poolTime*.69+wave*.52);
        vec2 uv=projected.xy/max(.0001,projected.w)+vec2(wave*.0011,swell*.0023);
        vec2 edge=min(uv,1.-uv);
        float valid=smoothstep(.001,.016,min(edge.x,edge.y))*step(.0001,projected.w);
        vec3 reflection=texture2D(poolImage,clamp(uv,vec2(.002),vec2(.998))).rgb;
        float grazing=1.-abs(normalize(cameraPosition-poolPoint).y);
        outgoingLight=mix(outgoingLight,reflection*vec3(.72,.91,.88),valid*(.41+.45*grazing*grazing));
      }
      #include <opaque_fragment>`);
  };
  const pool=new T.Mesh(new T.PlaneGeometry(w-.65,d-.85),mat);
  pool.name='Red Mesa / lily pool';
  pool.rotation.x=-Math.PI/2;
  pool.position.set(x,h+.02,z);
  pool.receiveShadow=true;
  world.add(pool);
  return pool.position.y;
}
