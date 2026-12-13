import {collisionWorld, worldKit} from '../src/world-kit.js';

// Offline prototype. One footprint drives both the visible solid and its collider.
export function createMap(scene, options) {
  const k = worldKit(scene, options);
  const bounds = {minX:-26, maxX:26, minZ:-26, maxZ:26};
  const spawnPoints = [];
  const ivory = 0xe6e4d6, teal = 0x247975, leaf = 0x76ac73;
  k.box(0,-.1,0,52,.2,52,ivory);
  function solid(x,z,w,d,h,color) {
    k.block(x-w/2,x+w/2,z-d/2,z+d/2,h);
    k.box(x,h/2,z,w,h,d,color);
  }
  solid(0,0,5,5,3.8,0xe98166); // flower dome core
  for (let i=0; i<4; i++) {
    const turn = (x,z) => [[x,z],[-z,x],[-x,-z],[z,-x]][i];
    function place(x,z,w,d,h,color=teal) {
      solid(...turn(x,z),i%2 ? d:w,i%2 ? w:d,h,color);
    }
    place(.25,25.75,51.5,.5,1.15,leaf);
    // Two parts of each pavilion leave a walk-through gallery.
    place(10,11,4,10,4);
    place(16.5,13,2,4,3);
    place(4,8,4,1.5,1.12,leaf);
    place(-3,14,5,2,1.12,leaf);
    place(6,20,2,4,2.4);
    place(-9,21,5,2,1.12,leaf);
    place(18,19,6,2,2.4);
    place(-5,4,2,3,1.12,leaf);
    for (const [a,b,dx,dz] of [[21,22,1,-5],[3,22,-3,-22],[-10,18,10,-18],[14,8,0,-1]]) {
      const [x,z] = turn(a,b);
      const [fx,fz] = turn(dx,dz);
      spawnPoints.push({x,z,yaw:Math.atan2(-fx,-fz)});
    }
  }
  return {bounds,blocks:k.blocks,spawnPoints,stat:k.flush(),...collisionWorld(k.blocks,bounds)};
}
