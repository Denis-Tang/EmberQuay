import { advanceFootstep, stepSpatial, STEP_RANGE } from '../../src/footsteps.js';
import { LAN_WEAPONS } from '../../src/lan-movement.js';

export const WIDTH=30, HEIGHT=19, RATE=24000;
export const kinds = {
  thin:{name:'普通墙',w:6,h:.44}, thick:{name:'厚掩体',w:5,h:1.6}, house:{name:'楼体',w:7,h:5.4},
};
export const wall = (kind,x,z,w=kinds[kind].w,h=kinds[kind].h)=>({kind,x,z,w,h});
const point=(x,z)=>({x,z,y:0});
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const presets=[
  ['横穿掩体','BOT 在左右两侧露出，经过中间时会被掩体挡住。', [wall('thick',15,9.5,6)], [2,5,28,5]],
  ['空地','无遮挡基准。与下面三张图的路线和听音位置完全一致。', []],
  ['普通墙','隔着 0.44 米的墙，听鞋底和枪口的高频变化。',[wall('thin',15,9.5,21)]],
  ['厚掩体','隔着 1.6 米厚的掩体，注意低频和高频的衰减差异。',[wall('thick',15,9.5,21)]],
  ['整栋楼','隔着 5.4 米楼体。默认站位应当无声，移到楼体侧面再听。',[wall('house',15,9.5,21)]],
  ['远近往返','从脚步听距外跑近再折返。超过 18 米仍能听见无遮挡的枪声。',[],[3,2,18,16],[20,17.8]],
  ['错位双墙','两道错开的实墙。听厚度叠加以及两侧墙角的绕行声。',[wall('thick',9,8,14),wall('thick',21,11,14)],[3,4,27,4]],
];
export function scene(index){
  const [name,hint,walls,[ax,az,bx,bz]=[8,5,22,5],[x,z]=[15,14]]=presets[index];
  return {name,hint,walls:walls.map(w=>({...w})),a:point(ax,az),b:point(bx,bz),listener:{...point(x,z),yaw:0}};
}
// Parametric segment / rectangle intersection. Disjoint solids are enforced
// by the editor, so summing the actual chord lengths cannot double-count.
export function chord(a,b,w,pad=0){
  let start=0,end=1;
  for(const [axis,size] of [['x',w.w],['z',w.h]]){
    const d=b[axis]-a[axis], r=size/2+pad, off=w[axis]-a[axis];
    if(Math.abs(d)<1e-8){ if(Math.abs(off)>=r)return 0; continue; }
    const t1=(off-r)/d,t2=(off+r)/d;
    start=Math.max(start,Math.min(t1,t2));end=Math.min(end,Math.max(t1,t2));
    if(end<=start)return 0;
  }
  return (end-start)*distance(a,b);
}
export function valid(s){
  const {a,b,listener,walls}=s;
  if(distance(a,b)<2)return false;
  if([a,b,listener].some(p=>p.x<.6||p.z<.6||p.x>WIDTH-.6||p.z>HEIGHT-.6))return false;
  return walls.every((w,i)=>w.x>=w.w/2&&w.x<=WIDTH-w.w/2&&w.z>=w.h/2&&w.z<=HEIGHT-w.h/2 &&
    !chord(a,b,w,.34) && (Math.abs(w.x-listener.x)>=w.w/2+.34||Math.abs(w.z-listener.z)>=w.h/2+.34) &&
    !walls.slice(0,i).some(v=>Math.abs(w.x-v.x)<(w.w+v.w)/2-1e-6 && Math.abs(w.z-v.z)<(w.h+v.h)/2-1e-6));
}
export function position(s,travel){
  const length=distance(s.a,s.b), f=1-Math.abs(travel/length%2-1);
  return point(s.a.x+(s.b.x-s.a.x)*f,s.a.z+(s.b.z-s.a.z)*f);
}
export function tick(state,dt,speed){
  const moved=dt*speed;
  state.travel+=moved;
  const step=advanceFootstep(state.stride,moved,dt,{alive:true,grounded:true,sprint:speed>6});
  state.stride=step.travel;
  return !!step.speed;
}
function loss(d){
  // Same piecewise dB law as src/audio.js, without importing the game mixer.
  if(d<=2)return .18*d;
  if(d<=5)return .36+.8*(d-2);
  if(d<=9)return 2.76+1.25*(d-5);
  return 7.76+.85*(d-9);
}
// At most one exposed edge around a single rectangular obstacle. Trace both
// bends and reject detours through other walls, including touching seams.
function edgePath(a,b,w,walls,d,range){
  const e=.015, l=w.x-w.w/2-e,r=w.x+w.w/2+e,t=w.z-w.h/2-e,u=w.z+w.h/2+e;
  const corners=[point(l,t),point(r,t),point(r,u),point(l,u)];
  const clear=(v,z)=>!walls.some(k=>chord(v,z,k,k===w?0:.025)>1e-5);
  let best;
  for(const c of corners) for(const q of corners){
    if(!clear(a,c)||!clear(c,q)||!clear(q,b))continue;
    const length=distance(a,c)+distance(c,q)+distance(q,b);
    if(length>range||length-d>1.6||length>=(best?.length??Infinity))continue;
    const bend=Math.acos(clamp(((c.x-a.x)*(b.x-q.x)+(c.z-a.z)*(b.z-q.z))/(distance(a,c)*distance(q,b)),-1,1));
    if(bend>1.58)continue;
    best={length,bend,c,q};
  }
  return best;
}
// Reflect the source in a finite, same-side face. A bounce may not pass
// through more solid material than the main path. Never open a sealed route.
function echoes(s,bot,d,depth){
  const a=s.listener,candidates=[];
  function face(axis,value,min,max){
    if((bot[axis]-value)*(a[axis]-value)<=0)return;
    const other=axis==='x'?'z':'x';
    const image={...bot,[axis]:2*value-bot[axis]};
    const length=distance(a,image),extra=length-d;
    if(extra<1.2||extra>11)return;
    const along=a[other]+(image[other]-a[other])*(value-a[axis])/(image[axis]-a[axis]);
    if(along<min||along>max)return;
    const hit={y:0,[axis]:value,[other]:along};
    if(s.walls.reduce((n,w)=>n+chord(a,hit,w)+chord(hit,bot,w),0)>depth+.001)return;
    const angle=stepSpatial(a,point(a.x+(image.x-a.x)*5/length,a.z+(image.z-a.z)*5/length));
    candidates.push({length,angle});
  }
  face('x',0,0,HEIGHT);face('x',WIDTH,0,HEIGHT);face('z',0,0,WIDTH);face('z',HEIGHT,0,WIDTH);
  for(const w of s.walls)for(const sign of [-1,1]){
    face('x',w.x+sign*w.w/2,w.z-w.h/2,w.z+w.h/2);
    face('z',w.z+sign*w.h/2,w.x-w.w/2,w.x+w.w/2);
  }
  return candidates.sort((a,b)=>a.length-b.length).slice(0,2);
}
const ratio=db=>10**(-db/20);
// Beyond footstep range only the bearing is needed; don't clip gunshots at 18 m.
function bearing(a,b){
  const k=Math.min(1,5/Math.max(1,distance(a,b)));
  return stepSpatial(a,point(a.x+(b.x-a.x)*k,a.z+(b.z-a.z)*k));
}
export function acoustics(s,bot,legacy=false,reflections=true,weapon=null){
  const a=s.listener,d=distance(a,bot),sniper=weapon==='sniper';
  const range=weapon?(sniper?165:61):STEP_RANGE;
  const hits=s.walls.map(w=>({w,n:chord(a,bot,w)})).filter(h=>h.n>1e-5);
  const depth=hits.reduce((sum,h)=>sum+h.n,0);
  const result={d,depth,paths:[],status:'听距外',edge:null};
  if(weapon ? d>=range : d>range)return result;
  const direct=bearing(a,bot);
  // src/audio.js enemyShot, neutral muzzle orientation. Geometry is shared;
  // source roll-off, colour and audible range belong to each type of sound.
  const level=m=>!weapon ? ratio(loss(m)) : sniper ? 1/(1+.052*m+.00055*m*m) : 1.045/(1+.067*m+.0012*m*m);
  const gain=level(d);
  const add=(g,hz,angle,delay=0)=>result.paths.push({gain:g,cutoff:hz,pan:angle.pan*.84,rear:angle.rear,delay});
  const air=weapon ? (sniper?7488/(1+.024*d):7224/(1+.026*d))*(1-.26*direct.rear)
    : 10500/(1+.2*Math.max(0,d-2)+.6*direct.rear);
  if(legacy||!depth){
    if(!depth)add(gain,air,direct);
    else if(weapon)add(gain*.71,air*.64,direct);
    else add(gain*.78,10500/(5.35+.018*d+.6*direct.rear),direct);
    result.status=depth?'现版遮挡':'无遮挡';
  }else{
    // A ray barely grazing a corner must not apply a full wall filter.
    const coverage=Math.min(1,depth/.3);
    const cost=2*hits.reduce((n,h)=>n+Math.min(1,h.n/.3),0)+5.5*depth;
    const cutoff=Math.min(air,1250/(1+.85*depth));
    if(cost<24)add(gain*ratio(cost),air*(cutoff/air)**coverage,direct);
    const edge=hits.length===1 && edgePath(a,bot,hits[0].w,s.walls,d,range);
    if(edge){
      const amount=.76*Math.exp(-.5*edge.bend)*(1-(edge.length-d)/1.6)*Math.min(1,depth/.65);
      if(amount>.06){
        result.edge=edge;
        add(level(edge.length)*amount,Math.min(air,4200/(1+1.3*edge.bend)),bearing(a,edge.c),(edge.length-d)/343);
      }
    }
    result.status=result.edge?'墙角绕行':!result.paths.length?'完全阻断':depth>=1.5?'厚遮挡':'部分遮挡';
  }
  if(reflections&&!legacy&&result.paths.length){
    const main=result.paths[0];
    for(const {length,angle} of echoes(s,bot,d,depth)){
      add(main.gain*.38*d/length,Math.min(1450,main.cutoff),angle,(length-d)/343);
    }
  }
  return result;
}

// Biquads on short mono contacts. This same PCM path runs in the browser and
// in the hardware-free Node test. Nothing is normalised per step or per map.
function filter(x,hz,q,db){
  const w=2*Math.PI*hz/RATE, c=Math.cos(w), alpha=Math.sin(w)/(2*q), A=db===undefined?1:10**(db/40);
  const a0=1+alpha/A,a1=-2*c,a2=1-alpha/A;
  const [b0,b1,b2]=db===undefined?[(1-c)/2,1-c,(1-c)/2]:[1+alpha*A,-2*c,1-alpha*A];
  let m=0,n=0;
  for(let i=0;i<x.length;i++){
    const v=x[i], y=(v*b0+m)/a0;
    m=b1*v-a1*y+n;n=b2*v-a2*y;x[i]=y;
  }
}
function waveReader(bytes,size){
  if(bytes.length!==size)throw Error('音库长度不符');
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(data.getUint32(24,true)!==RATE||data.getUint16(22,true)!==1||data.getUint16(34,true)!==16)throw Error('音库格式不符');
  return (start,length)=>Float32Array.from({length},(_,j)=>data.getInt16(44+2*(start+j),true)/32768);
}
export function loadBank(bytes){
  const read=waveReader(bytes,345644);
  return Array.from({length:36},(_,i)=>{
    const x=read(4800*i,4560);
    filter(x,1900,1.1,6);
    for(let j=0;j<x.length;j++){
      const t=j/RATE-.002;
      x[j]*=Math.min(1,j/17,(x.length-1-j)/288);
      if(t>=0&&t<.07)x[j]+=.28*Math.sin(2*Math.PI*t*(105-26*t/.07))*Math.min(t/.003,1)*Math.exp(-88*t);
    }
    return x;
  });
}
export function loadGuns(bytes){
  // First 800 ms only: four 100 ms rifle reports and two 200 ms sniper cracks.
  const read=waveReader(bytes,76844);
  function report(sniper,i){
    const x=new Float32Array(Math.round(RATE*(sniper?.38:.15)));
    x.set(sniper?read(9600+i*4800,4800):read(i*2400,2400));
    // A dry pressure layer, not a second echo. It goes through the same wall
    // filters as the report, so a sealed building cannot leak the low end.
    const start=(sniper?128:156)*(1+.013*i), end=sniper?32:54, duration=sniper?.32:.13;
    for(let j=0;j<x.length;j++){
      const t=j/RATE;
      if(t>=duration)break;
      const phase=2*Math.PI*t*(start+(end-start)*t/(2*duration));
      x[j]+=(sniper?.52:.28)*Math.sin(phase)*Math.min(1,t/.002)*Math.exp(-6*t/duration)*Math.min(1,(duration-t)/.01);
    }
    return x;
  }
  return {rifle:Array.from({length:4},(_,i)=>report(false,i)),sniper:[report(true,0),report(true,1)]};
}
function mixPaths(channels,sample,paths,level,offset=0){
  for(const path of paths){
    const x=sample.slice();filter(x,path.cutoff,Math.SQRT1_2);
    if(path.rear>0)filter(x,3200,.94,-9*path.rear);
    const start=offset+Math.round(path.delay*RATE), angle=(1+path.pan)*Math.PI/4;
    const g=level*path.gain;
    const l=g*Math.cos(angle),r=g*Math.sin(angle);
    for(let j=0;j<x.length;j++){channels[0][start+j]+=x[j]*l;channels[1][start+j]+=x[j]*r;}
  }
}
function limit(channels){
  for(const ch of channels)for(let i=0;i<ch.length;i++)ch[i]=.84*Math.tanh(ch[i]/.84);
  return channels;
}
export function renderStep(sample,paths,speed){
  if(!paths.length)return null;
  const channels=[new Float32Array(5520),new Float32Array(5520)];
  mixPaths(channels,sample,paths,.49*(.9+.1*Math.min(1.32,speed/5.35)));
  return limit(channels);
}

export const weaponFor=pattern=>pattern==='sniper'?'sniper':'rifle';
export function renderFire(guns,s,travel,speed,pattern,take,legacy,reflections){
  const weapon=weaponFor(pattern), bank=guns[weapon], count=pattern==='burst'?3:1;
  const cadence=LAN_WEAPONS[weapon].cadence;
  // Schedule inside one PCM buffer: burst spacing is independent of display FPS.
  const length=bank[0].length+Math.round(((count-1)*cadence+.04)*RATE);
  let channels=null;
  for(let i=0;i<count;i++){
    const t=i*cadence,bot=position(s,travel+speed*t);
    const {paths}=acoustics(s,bot,legacy,reflections,weapon);
    if(!paths.length)continue;
    channels??=[new Float32Array(length),new Float32Array(length)];
    mixPaths(channels,bank[(take+i)%bank.length],paths,weapon==='sniper'?.89:.72,Math.round(t*RATE));
  }
  return channels && limit(channels);
}
