import {BufferGeometry, Matrix4, Mesh, Raycaster, Vector3} from 'three';
import {eyeHeight,playerFits} from '../src/player-collision.js';
import {random} from '../src/world-kit.js';

// Count the scene's geometry, including artwork outside worldKit.flush().
// A batch may draw many instances, or only one group of a multi-material mesh.
function visitBatches(scene,visit){
  scene.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const {material,geometry:g}=mesh;
    const instances=mesh.isInstancedMesh?mesh.count:1;
    const {start,count}=g.drawRange;
    const limit=Math.min(start+count,g.index?.count??g.attributes.position.count);
    function submit(mat,lo,hi){
      if(mat?.visible && instances && lo<hi)visit(mesh,mat,lo,hi,instances);
    }
    if(!Array.isArray(material))return submit(material,start,limit);
    for(const group of g.groups)submit(material[group.materialIndex],Math.max(start,group.start),Math.min(limit,group.start+group.count));
  });
}

export function sceneBudget(scene){
  let batches=0, triangles=0;
  visitBatches(scene,(_mesh,_mat,lo,hi,instances)=>{
    batches++;
    triangles+=Math.floor((hi-lo)/3)*instances;
  });
  return {batches,triangles};
}

// A horizontal ray can only hit triangles straddling its plane. Reuse the
// original material sidedness, vertex buffers and world transform in Three.
export function eyeSlice(scene,y) {
  const slices=[], matrix=new Matrix4();
  scene.updateMatrixWorld(true);
  visitBatches(scene,(mesh,material,lo,hi,instances)=>{
    if (material.transparent || material.alphaTest) return;
    const {position}=mesh.geometry.attributes, ix=mesh.geometry.index?.array;
    const height=new Float64Array(position.count), p=new Vector3();
    for(let copy=0;copy<instances;copy++){
      if(mesh.isInstancedMesh){
        mesh.getMatrixAt(copy,matrix);
        matrix.premultiply(mesh.matrixWorld);
      }else matrix.copy(mesh.matrixWorld);
      for (let i=0;i<height.length;i++) height[i]=p.fromBufferAttribute(position,i).applyMatrix4(matrix).y;
      const indices=[];
      for (let i=lo;i+2<hi;i+=3) {
        const a=ix?.[i]??i, b=ix?.[i+1]??i+1, c=ix?.[i+2]??i+2;
        if (Math.min(height[a],height[b],height[c])<=y && Math.max(height[a],height[b],height[c])>=y)
          indices.push(a,b,c);
      }
      if (!indices.length) continue;
      const slice=new Mesh(new BufferGeometry().setAttribute('position',position).setIndex(indices),material);
      slice.matrixWorld.copy(matrix);
      slices.push(slice);
    }
  });
  const ray=new Raycaster(), hits=[];
  return (a,dir,distance,omit)=>{
    ray.ray.origin.set(a.x,y,a.z);
    ray.ray.direction.set(dir.x,0,dir.z);
    ray.far=distance;
    hits.length=0;
    ray.intersectObjects(slices,false,hits);
    const first=omit===undefined ? hits[0] : hits.find(h=>h.object.material.name!==omit);
    return first?.object.material.name ?? null;
  };
}

// Conditional disagreement in *both* directions. Use the very same pairs
// for both postures. No textures, lighting or screen-space claims here.
export function sightAudit(scene,world,nodes) {
  return [0,1].map(crouch=>{
    const y=eyeHeight(crouch), hit=eyeSlice(scene,y);
    const rng=random(508), pick=()=>nodes[Math.floor(nodes.length*rng())];
    let open=0,closed=0,visualOnly=0,solidOnly=0;
    const materials=new Map();
    for (let i=0;i<6000;i++) {
      const a=pick(), b=pick();
      if (a===b) continue;
      const dx=b.x-a.x, dz=b.z-a.z, d=Math.hypot(dx,dz), dir={x:dx/d,y:0,z:dz/d};
      const solid=world.raycast({x:a.x,y,z:a.z},dir,d)<d;
      const name=hit(a,dir,d);
      if (solid) {
        closed++;
        if (name===null) solidOnly++;
      } else {
        open++;
        if (name!==null) {
          visualOnly++;
          materials.set(name,(materials.get(name)??0)+1);
        }
      }
    }
    const [material='',count=0]=[...materials].sort((a,b)=>b[1]-a[1])[0]??[];
    // A new, continuous sample avoids grid-edge aliasing. Remove only the
    // leading visual material in the query, never the collision geometry.
    const b=world.bounds, draw=random(2049);
    function point() {
      for (;;) {
        const x=b.minX+draw()*(b.maxX-b.minX),z=b.minZ+draw()*(b.maxZ-b.minZ);
        if (playerFits(world,x,0,z)) return {x,y,z};
      }
    }
    let checkOpen=0,checkVisual=0,without=0;
    for (let i=0;i<10000;i++) {
      const p=point(),q=point(),dx=q.x-p.x,dz=q.z-p.z,d=Math.hypot(dx,dz),dir={x:dx/d,y:0,z:dz/d};
      if (world.raycast(p,dir,d)<d) continue;
      checkOpen++;
      if (hit(p,dir,d)===null) continue;
      checkVisual++;
      if (!count || hit(p,dir,d,material)!==null) without++;
    }
    return {crouch,open,visualOnly,closed,solidOnly,material,count,checkOpen,checkVisual,without};
  });
}
