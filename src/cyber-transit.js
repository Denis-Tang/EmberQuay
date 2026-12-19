import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {artCatalogFor} from './art-catalog.js';
import {random} from './world-kit.js';

// A few banks of rain catch the light in the open gaps between roofs. Fold
// each streak to a point outside the colour pass, like the neon tubes.
function shower(root){
  const positions=[],corners=[],indices=[],r=random(6365);
  for(const [x,z,w,d] of [[0,13.6,9.4,8],[0,-15.6,10,6],[-22,1,6,34],[22,1,6,34]]){
    for(let j=0;j<380;j++){
      const u=x+(r()-.5)*w,v=z+(r()-.5)*d-root.position.z,y=r()*14;
      const i=positions.length/3;
      for(const [side,tip] of [[-1,0],[1,0],[1,1],[-1,1]]){
        positions.push(u,y,v);corners.push(side,tip);
      }
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(corners,2));
  geometry.setIndex(indices);
  const time={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{time},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`uniform float time; varying vec3 light;
      void main(){
        vec3 p=position;
        p.y=mod(position.y-time*(6.7+.07*position.x),14.);
        float fade=smoothstep(2.45,4.8,p.y)*(1.-smoothstep(8.,13.,p.y));
        p.x+=.079*(p.y-7.);
        p+=vec3(.014,.198,.012)*uv.y;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.x+=uv.x*.006;
        light=mix(vec3(.81,.13,.26),vec3(.08,.64,.94),smoothstep(-3.,3.,position.x))
          *fade*smoothstep(1.4,4.,-eye.z)*(.01+.073*uv.y);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec3 light;
      void main(){gl_FragColor=vec4(light,1.);}`,
  });
  const drops=new T.Mesh(geometry,material),art=artCatalogFor(root);
  drops.name='Arc Undercity / backlit rain';
  if(art)art.withArt('rain',()=>{drops.userData.artAuditRanges=[art.record('geometry',{
    first:0,count:indices.length,firstVertex:0,vertexCount:positions.length/3,material:drops.name,materialSlot:0,
  })];});
  root.add(drops);
  return time;
}

// City scale and movement behind the playable district, above the cross-street sightlines.
export function createTransit(scene){
  const track=new T.Group(),train=new T.Group();track.name='Arc Undercity / outer loop viaduct';train.name='Arc Undercity / last commuter service';
  scene.add(track,train);track.position.z=train.position.z=-34.6;train.position.y=10.3;
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.6,metalness:.32});
  const glow=new T.MeshBasicMaterial({vertexColors:true});
  const box=new T.BoxGeometry().toNonIndexed(), matrix=new T.Matrix4(), color=new T.Color();
  function batch(root){
    const parts=[[],[]],art=artCatalogFor(root),ranges=[[],[]],indices=[0,0],vertices=[0,0];
    const withArt=art?.withArt??((id,fn)=>fn());
    function add(g,x,y,z,a,b,c,shade,lit=false,tilt=0){
      const copy=g.clone();matrix.makeRotationZ(tilt);matrix.scale(new T.Vector3(a,b,c));matrix.setPosition(x,y,z);copy.applyMatrix4(matrix);
      color.setHex(shade);const n=copy.attributes.position.count,tint=new Float32Array(n*3);for(let i=0;i<n;i++)color.toArray(tint,i*3);
      const i=+lit;
      if(art){
        const count=copy.index?.count??n;
        ranges[i].push(art.record('geometry',{first:indices[i],count,firstVertex:vertices[i],vertexCount:n,
          material:`${root.name} / ${lit?'lighting':'metal'}`,materialSlot:0}));
        indices[i]+=count;vertices[i]+=n;
      }
      copy.setAttribute('color',new T.BufferAttribute(tint,3));parts[i].push(copy);
    }
    function finish(){parts.forEach((list,i)=>{if(!list.length)return;const geometry=mergeGeometries(list),mesh=new T.Mesh(geometry,i?glow:metal);
      if(art)mesh.userData.artAuditRanges=ranges[i];
      root.add(mesh);list.forEach(g=>g.dispose());});}
    return {withArt,add,beam:(...p)=>add(box,...p),finish};
  }
  const rail=batch(track);
  rail.withArt('outer-loop-viaduct-deck',()=>{
    rail.beam(0,9.71,0,126,.83,2.33,0x596774);rail.beam(0,10.14,0,126.06,.18,2.58,0x9aabb3);
  });
  for(let x=-60;x<=60;x+=12)rail.withArt(`outer-loop-viaduct-bay-${x}`,()=>{
    rail.beam(x,4.6,0,1.05,9.2,1.51,0x566472);rail.beam(x,8.7,0,2.1,1.2,1.8,0x687a87);
    rail.beam(x+2.6,9.73,1.17,4.9,.059,.06,0xf5b779,true);
    rail.beam(x,9.64,1.18,.13,.71,.09,0x343f50);
  });
  rail.finish();
  const car=batch(train), outline=new T.Shape();
  const side=[[-3.60,.28],[-3.83,.60],[-3.59,1.47],[-3.08,2.24],[-2.65,2.45],[2.65,2.45],[3.08,2.24],[3.59,1.47],[3.83,.60],[3.60,.28]];
  side.forEach(([x,y],i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));outline.closePath();
  const hull=new T.ExtrudeGeometry(outline,{depth:1.86,bevelEnabled:true,bevelSize:.08,bevelThickness:.08,bevelSegments:1,steps:1});
  for(const [id,x] of [['west',-7.76],['middle',0],['east',7.76]])car.withArt(`last-commuter-car-${id}`,()=>{
    car.add(hull,x,0,-.93,1,1,1,0xb8bfc0);car.beam(x,.28,0,6.5,.42,1.5,0x273846);
    car.beam(x,.94,1.016,7.04,.13,.04,0x803b58);car.beam(x,.78,1.023,7.1,.042,.04,0xff9c74,true);
    car.beam(x,1.69,1.015,6.34,.95,.036,0x233445);
    for(let j=0;j<8;j++){
      const dx=x+(j-3.5)*.75;
      car.beam(dx,1.71,1.039,.64,.62,.036,j%4===1?0x447d92:j%3?0xa5c2b7:0xddbd83,true);
      car.beam(dx+.13,1.44,1.064,.19,.23,.028,0x4c6163);
    }
    car.beam(x+.75,1.08,1.073,.031,1.58,.018,0x45535d);car.beam(x,2.5,0,2.97,.20,1.32,0x667580);
  });
  for(const [id,x] of [['west',-3.88],['east',3.88]])car.withArt(`last-commuter-coupler-${id}`,()=>car.beam(x,1.15,0,.32,1.75,1.51,0x27313d));
  car.withArt('last-commuter-headlamp',()=>car.beam(11.54,.81,0,.10,.17,1.5,0xffe2b0,true));
  car.finish();hull.dispose();box.dispose();
  const rain=shower(track);
  function update(t){train.position.x=((t*4.2+78)%164)-82;rain.value=t;}
  update(0);return {update};
}
