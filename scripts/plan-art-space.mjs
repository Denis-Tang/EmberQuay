// Offline spatial inventory, not a visual pass. Each discovered ground edge is swept with the game's collision solver.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {BODY_RADIUS,playerFits,stepPlayer} from '../src/player-collision.js';
const eps=1e-5;
export function groundTravel(world){
  const {bounds:b,blocks}=world;
  function canTravel(ax,az,bx,bz,crouch,y=0){
    if(!playerFits(world,ax,y,az,crouch))return false;
    const dx=bx-ax,dz=bz-az,d=Math.hypot(dx,dz);if(d<eps)return true;
    const r=BODY_RADIUS+eps,minX=Math.min(ax,bx)-r,maxX=Math.max(ax,bx)+r,minZ=Math.min(az,bz)-r,maxZ=Math.max(az,bz)+r;
    const near=blocks.filter(q=>q.maxX>=minX&&q.minX<=maxX&&q.maxZ>=minZ&&q.minZ<=maxZ);
    const s={x:ax,y,z:az,vx:2*dx/d,vy:0,vz:2*dz/d,grounded:true,crouch};
    stepPlayer({bounds:b,blocks:near},s,d/2,!!crouch);
    return Math.hypot(s.x-bx,s.y-y,s.z-bz)<eps && s.grounded;
  }
  return canTravel;
}

export function planSpace(world,scale=2){
  const {bounds:b,blocks,spawns}=world;
  if(!b||!['minX','maxX','minZ','maxZ'].every(k=>Number.isFinite(b[k]))||b.maxX<=b.minX||b.maxZ<=b.minZ||!Array.isArray(blocks)||!Array.isArray(spawns))throw Error('Expected live __ember.layout()');
  const xmin=Math.ceil(b.minX*scale),zmin=Math.ceil(b.minZ*scale),nx=Math.floor(b.maxX*scale)-xmin+1,nz=Math.floor(b.maxZ*scale)-zmin+1;
  if(nx*nz>1e6||nx<1||nz<1)throw Error('Unexpected grid bounds');
  const n=nx*nz,flags=new Uint8Array(n),x=i=>(xmin+(i%nx))/scale,z=i=>(zmin+Math.floor(i/nx))/scale;
  for(let i=0;i<n;i++)flags[i]=playerFits(world,x(i),0,z(i))?3:playerFits(world,x(i),0,z(i),1)?2:0;
  const canTravel=groundTravel(world);
  const routes={};
  for(const crouch of [0,1]){
    const allowed=crouch?2:1,found=crouch?8:4,q=[];
    // No teleport to a rounded spawn: require a collision-checked segment from the actual spawn to the grid.
    const linkedSpawns=spawns.map(({x:ax,z:az})=>{
      const px=ax*scale-xmin,pz=az*scale-zmin;let linked=false;
      for(const iz of new Set([Math.floor(pz),Math.ceil(pz)]))for(const ix of new Set([Math.floor(px),Math.ceil(px)])){
        if(ix<0||ix>=nx||iz<0||iz>=nz)continue;const j=iz*nx+ix;
        if(!(flags[j]&allowed)||!canTravel(ax,az,x(j),z(j),crouch))continue;
        linked=true;if(!(flags[j]&found)){flags[j]|=found;q.push(j);}
      }return linked;
    });
    for(let h=0;h<q.length;h++){
      const i=q[h],ix=i%nx,neighbors=[];
      if(ix>0)neighbors.push(i-1);if(ix+1<nx)neighbors.push(i+1);if(i>=nx)neighbors.push(i-nx);if(i+nx<n)neighbors.push(i+nx);
      for(const j of neighbors)if((flags[j]&allowed)&&!(flags[j]&found)&&canTravel(x(i),z(i),x(j),z(j),crouch)){flags[j]|=found;q.push(j);}
    }
    routes[crouch?'crouched':'standing']={connected:q.length,spawnLinks:linkedSpawns};
  }
  // Include tops as candidate surfaces rather than silently dropping height layers or calling rooftops reachable.
  const topCandidates=[];
  for(const [index,block] of blocks.entries()){
    if(!(block.top>0))continue;let standing=0,crouched=0;
    for(let iz=Math.max(zmin,Math.ceil((block.minZ-BODY_RADIUS)*scale));iz<=Math.min(zmin+nz-1,Math.floor((block.maxZ+BODY_RADIUS)*scale));iz++)
      for(let ix=Math.max(xmin,Math.ceil((block.minX-BODY_RADIUS)*scale));ix<=Math.min(xmin+nx-1,Math.floor((block.maxX+BODY_RADIUS)*scale));ix++){
        const wx=ix/scale,wz=iz/scale,dx=Math.max(block.minX-wx,wx-block.maxX,0),dz=Math.max(block.minZ-wz,wz-block.maxZ,0);
        if(dx*dx+dz*dz>=BODY_RADIUS**2-1e-7)continue;
        if(playerFits(world,wx,block.top,wz))standing++;if(playerFits(world,wx,block.top,wz,1))crouched++;
      }
    if(standing||crouched)topCandidates.push({block:index,y:block.top,standing,crouched,state:'approach-unverified'});
  }
  const rows=[];for(let iz=0;iz<nz;iz++){
    const runs=[];for(let ix=0;ix<nx;){const v=flags[iz*nx+ix];let end=ix+1;while(end<nx&&flags[iz*nx+end]===v)end++;runs.push([end-ix,v]);ix=end;}rows.push(runs);
  }
  return {format:'eq-art-space/1',grid:{minX:xmin/scale,minZ:zmin/scale,nx,nz,step:1/scale,footY:0},
    flags:{1:'standing fits',2:'crouched fits',4:'standing ground path',8:'crouched ground path'},rowEncoding:'increasing Z; [length,flags] from minX per row',
    counts:{samples:n,standingFits:flags.filter(v=>v&1).length,crouchOnlyFits:flags.filter(v=>(v&3)===2).length},routes,topCandidates,rows,
    scope:'Ground solver only: 4-neighbor continuous sweeps at fixed posture. Not a proof of in-game POV, all alternate routes, jumps, sub-grid access, or visible art. No visual score.'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [src,dst]=process.argv.slice(2);if(!src||!dst)throw Error('Usage: node scripts/plan-art-space.mjs <map-layout.json> <new-plan.json>');
  const bytes=await readFile(src),data=JSON.parse(bytes),r=planSpace(data.layout??data);
  await writeFile(dst,JSON.stringify({...r,layoutSha256:createHash('sha256').update(bytes).digest('hex')})+'\n',{flag:'wx'});
  console.log(JSON.stringify({grid:r.counts,standingPaths:r.routes.standing.connected,crouchPaths:r.routes.crouched.connected,candidateTops:r.topCandidates.length}));
}
