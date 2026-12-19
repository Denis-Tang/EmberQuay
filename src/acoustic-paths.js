// Geometry only: the mixer owns source level, distance roll-off and air absorption.
const EPS=1e-7, EDGE=.015, MAX_DETOUR=1.6, MIN_ECHO=.5, MAX_ECHO=11, ECHO_TRACES=8;
const MIN=['minX','bottom','minZ'], MAX=['maxX','top','maxZ'];
const FACES=[['x','z','minX','maxX','minZ','maxZ'],['z','x','minZ','maxZ','minX','maxX']];
const seamsByMap=new WeakMap();
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const ratio=db=>10**(-db/20);

function segment(a,b){
  const origin=[a.x,a.y,a.z], delta=[b.x-a.x,b.y-a.y,b.z-a.z];
  return {origin,delta,inv:delta.map(d=>1/d),length:Math.hypot(...delta)};
}

// Slab intersection of a finite segment with all three dimensions of a hull.
function chord({origin,delta,inv,length},box,pad=0){
  let lo=0,hi=1;
  for(let i=0;i<3;i++){
    const p=origin[i], min=box[MIN[i]]-pad, max=box[MAX[i]]+pad;
    if(Math.abs(delta[i])<EPS){
      if(p<min||p>max)return;
    }else{
      const a=(min-p)*inv[i], b=(max-p)*inv[i];
      lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b));
      if(hi<=lo)return;
    }
  }
  if((hi-lo)*length>EPS)return [lo,hi];
}

function trace(ray,blocks){
  const hits=[];
  for(const box of blocks){
    const span=chord(ray,box);
    if(!span)continue;
    const [lo,hi]=span, middle=(lo+hi)*.5;
    let cover=1;
    // Chord length handles corner grazes. Also soften near-parallel rays
    // skimming a face, where chord length alone would jump at the silhouette.
    for(let i=0;i<3;i++){
      const d=ray.delta[i], p=ray.origin[i]+d*middle;
      const feather=.12*(1-Math.abs(d)/ray.length);
      if(feather>EPS)cover=Math.min(cover,clamp(Math.min(p-box[MIN[i]],box[MAX[i]]-p)/feather,0,1));
    }
    hits.push({box,lo:lo*ray.length,hi:hi*ray.length,cover});
  }
  return hits;
}

// Touching hulls have no exposed edge on the shared face. Use the inscribed
// bridge across its common area, and union its chord with the authored hulls.
// Discover neighbours only for grazed hulls and cache per static block list.
function seams(box,blocks){
  let cache=seamsByMap.get(blocks);
  if(!cache){cache=new WeakMap();seamsByMap.set(blocks,cache);}
  if(cache.has(box))return cache.get(box);
  const joined=[];
  for(const other of blocks)if(other!==box)for(let i=0;i<3;i++){
    if(Math.abs(box[MAX[i]]-other[MIN[i]])>EPS&&Math.abs(other[MAX[i]]-box[MIN[i]])>EPS)continue;
    const bridge={};
    for(let j=0;j<3;j++){
      bridge[MIN[j]]=(i===j?Math.min:Math.max)(box[MIN[j]],other[MIN[j]]);
      bridge[MAX[j]]=(i===j?Math.max:Math.min)(box[MAX[j]],other[MAX[j]]);
    }
    if(MIN.every((min,j)=>bridge[MAX[j]]-bridge[min]>EPS))joined.push(bridge);
  }
  cache.set(box,joined);
  return joined;
}

function wallLoss(hits){
  if(!hits.length)return {depth:0,cost:0};
  const layerCost=n=>5.5*n+2*Math.min(1,n/.3);
  if(hits.length===1){
    const {lo,hi,cover}=hits[0], depth=(hi-lo)*cover;
    return {depth,cost:layerCost(depth)};
  }
  // Union the chords; overlapping solids contribute the strongest coverage,
  // not two material layers. Adjacent intervals form one continuous layer.
  const marks=hits.filter(h=>h.cover>0).flatMap(h=>[
    {t:h.lo,hit:h,enter:true},{t:h.hi,hit:h,enter:false},
  ]).sort((a,b)=>a.t-b.t||b.enter-a.enter);
  const active=new Set();
  let depth=0,cost=0,layer=0,previous=0;
  for(let i=0;i<marks.length;i++){
    const {t,hit,enter}=marks[i];
    let cover=0;
    for(const h of active)cover=Math.max(cover,h.cover);
    layer+=(t-previous)*cover;
    previous=t;
    if(enter)active.add(hit);
    else active.delete(hit);
    if(!active.size&&(marks[i+1]?.t??Infinity)>t+EPS){depth+=layer;cost+=layerCost(layer);layer=0;}
  }
  return {depth,cost};
}

function clear(a,b,blocks,pad=0){
  const ray=segment(a,b);
  return !blocks.some(box=>chord(ray,box,pad));
}

function inBounds({x,z},bounds){
  return !bounds || (x>=bounds.minX && x<=bounds.maxX && z>=bounds.minZ && z<=bounds.maxZ);
}

// One exposed vertical edge (or an adjacent pair on the same box). Heights
// follow the shortest sloping path for the horizontal bend, and all legs are
// tested in 3D. No searches around buildings from the middle of their faces.
function diffraction(a,b,box,map,directLength,budget,depth){
  const dx=b.x-a.x,dz=b.z-a.z,flat=Math.hypot(dx,dz);
  if(flat<=EPS)return;
  const corners=Array.from({length:4},(_,i)=>({
    x:i&1?box.maxX+EDGE:box.minX-EDGE,
    z:i&2?box.maxZ+EDGE:box.minZ-EDGE,
  }));
  const offset=p=>Math.abs(dx*(p.z-a.z)-dz*(p.x-a.x))/flat;
  let best;
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const c=corners[i], q=corners[j];
    if((i^j)===3||!inBounds(c,map.bounds)||!inBounds(q,map.bounds))continue;
    const edgeWeight=clamp((MAX_DETOUR-Math.max(offset(c),offset(q)))/1.05,0,1);
    if(!edgeWeight)continue;
    const first=Math.hypot(c.x-a.x,c.z-a.z), middle=Math.hypot(q.x-c.x,q.z-c.z), last=Math.hypot(b.x-q.x,b.z-q.z);
    if(first<EPS||last<EPS)continue;
    const line=first+middle+last, extra=Math.max(0,Math.hypot(line,b.y-a.y)-directLength);
    if(extra>budget||extra>=MAX_DETOUR||extra>=(best?.extra??Infinity))continue;
    const bend=Math.acos(clamp(((c.x-a.x)*(b.x-q.x)+(c.z-a.z)*(b.z-q.z))/(first*last),-1,1));
    if(bend>Math.PI/2)continue;
    const gain=.76*Math.exp(-.5*bend)*(1-extra/MAX_DETOUR)*Math.min(1,depth/.65)*edgeWeight;
    if(gain<=.06)continue;
    const p={...c,y:a.y+(b.y-a.y)*first/line}, r={...q,y:a.y+(b.y-a.y)*(first+middle)/line};
    if(clear(a,p,map.blocks,.01)&&clear(p,r,map.blocks,.01)&&clear(r,b,map.blocks,.01)){
      best={p,extra,gain,cutoff:4200/(1+1.3*bend)};
    }
  }
  return best;
}

// Rank cheap image-source candidates first, then trace only a bounded number
// of bounces. A face on a different floor, buried or behind a wall cannot echo.
function reflections(a,b,map,ray,budget){
  const candidates=[], result=[], far=Math.min(budget,MAX_ECHO);
  if(far<MIN_ECHO)return result;
  for(const box of map.blocks)for(const [axis,other,min,max,left,right] of FACES){
    const value=a[axis]<box[min]&&b[axis]<box[min]?box[min]:a[axis]>box[max]&&b[axis]>box[max]?box[max]:null;
    if(value===null)continue;
    const across=2*value-b[axis]-a[axis];
    const sideways=b[other]-a[other], rise=b.y-a.y;
    const extra=Math.hypot(across,sideways,rise)-ray;
    if(extra<MIN_ECHO||extra>far||(candidates.length===ECHO_TRACES&&extra>=candidates.at(-1).extra))continue;
    const t=(value-a[axis])/across, along=a[other]+t*sideways, y=a.y+t*rise;
    if(along<box[left]||along>box[right]||y<box.bottom||y>box.top)continue;
    const p={[axis]:value,[other]:along,y};
    if(!inBounds(p,map.bounds)||candidates.some(e=>Math.hypot(e.p.x-p.x,e.p.y-p.y,e.p.z-p.z)<.01))continue;
    candidates.push({p,extra});
    candidates.sort((x,y)=>x.extra-y.extra);
    if(candidates.length>ECHO_TRACES)candidates.pop();
  }
  for(const {p,extra} of candidates){
    if(clear(a,p,map.blocks)&&clear(p,b,map.blocks))result.push({p,extra});
    if(result.length===2)break;
  }
  return result;
}

export function addAcousticRoutes(path,ear,source,yaw,map,range){
  if(!map?.blocks?.length)return;
  const ray=segment(ear,source);
  if(ray.length<=EPS)return;
  const hits=trace(ray,map.blocks);
  for(let i=hits.length-1;i>=0;i--){
    const {box,cover}=hits[i];
    if(cover<1)hits.push(...trace(ray,seams(box,map.blocks)));
  }
  const {depth,cost}=wallLoss(hits);
  const blocked=hits.length>0 || path.occluded;
  path.occluded=blocked;
  const routes=[];
  if(cost<24){
    const coverage=Math.min(1,depth/.3);
    routes.push({gain:ratio(cost),cutoff:20000*(1250/(1+.85*depth)/20000)**coverage,
      pan:path.pan,rear:clamp(path.rear,0,1),delay:0});
  }
  const add=({p,extra},gain,cutoff)=>{
    const dx=p.x-ear.x,dz=p.z-ear.z, d=Math.max(1,Math.hypot(dx,p.y-ear.y,dz));
    const s=Math.sin(yaw),c=Math.cos(yaw);
    routes.push({gain,cutoff,pan:clamp((dx*c-dz*s)/d,-1,1),rear:clamp((dx*s+dz*c)/d,0,1),delay:extra/343});
  };
  const budget=range-path.distance;
  if(depth>0&&hits.length===1&&budget>0){
    const edge=diffraction(ear,source,hits[0].box,map,ray.length,budget,depth);
    if(edge)add(edge,edge.gain,edge.cutoff);
  }
  // Reflections colour a valid route, never reopen a completely sealed cue.
  if(routes.length){
    const {gain,cutoff}=routes[0];
    for(const echo of reflections(ear,source,map,ray.length,budget)){
      add(echo,.38*gain*ray.length/(ray.length+echo.extra),Math.min(1450,cutoff));
    }
  }
  if(blocked||routes.length>1)path.routes=routes;
}
