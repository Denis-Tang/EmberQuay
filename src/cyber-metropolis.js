import * as T from 'three';
import {random} from './world-kit.js';
import {frontage} from './facades.js';
import {cityPosters} from './cyber-lightboxes.js';
import {neonStreet} from './cyber-neon.js';
import {shopWindows} from './cyber-shopwindows.js';
import {luminousCity} from './cyber-luminous.js';
import {artCatalogFor} from './art-catalog.js';

const PI=Math.PI,half=PI/2;
// An occupied bay, not a lit pixel: blinds stop at different heights, curtains,
// doorframes and the dark shapes of furniture break up the panes at street scale.
function curtainWall(k,style){
  const t=k.paintTexture(1024,1024,c=>{
    const r=random(83241+style*371),cols=16,rows=12,cw=1024/cols,ch=1024/rows;
    const skins=[['#13253b','#254b62','#355977'],['#242638','#424156','#50506b'],['#202f36','#3b4950','#546468']][style];
    const lights=[['#84c9cc','#4e899a','#eac78d','#8caea1'],['#dbb493','#d79589','#86a5ac','#b5ad97'],['#d2bc90','#94a79c','#c8866f','#708f95']][style];
    c.fillStyle=skins[0];c.fillRect(0,0,1024,1024);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const x=i*cw,y=j*ch,col=lights[Math.floor(r()*4)],on=r()<(style===0?.33:style===1?.50:.42),gl=c.createLinearGradient(x,y,x+cw*.23,y+ch);
      gl.addColorStop(0,on?col:skins[1]);gl.addColorStop(1,on?skins[1]:skins[0]);c.fillStyle=gl;c.fillRect(x+3,y+4,cw-5,ch*(style===2?.70:.85));
      if(on){c.fillStyle='#15293978';c.fillRect(x+3+r()*19,y+4,cw*(.11+r()*.25),ch*.71);c.fillStyle=col;c.fillRect(x+5,y+5,cw*.69,2.8);
        if(r()<.56){c.fillStyle='#172432b0';for(let h=4,max=ch*(.2+r()*.47);h<max;h+=6)c.fillRect(x+4,y+h,cw-7,2.4);}
        if(r()<.53){c.fillStyle='#20303cbd';c.fillRect(x+cw*.24,y+ch*.59,cw*.44,ch*.25);c.fillRect(x+cw*.61,y+ch*.51,cw*.12,ch*.21);}
      }else{c.fillStyle=skins[2]+'77';c.fillRect(x+3,y+4,cw*.13,ch*.7);if(r()<.3)c.fillRect(x+6,y+ch*.2,cw-14,2);}
      c.fillStyle='#101d2ad9';c.fillRect(x+cw*.57,y+3,2,ch*.85);c.fillStyle=skins[2];c.fillRect(x,y+ch-4,cw,2);if(style===2){c.fillRect(x+2,y+ch*.73,cw-4,4);c.fillRect(x+cw*.81,y+ch*.79,cw*.15,ch*.12);}
    }
  },{repeat:true});
  const mat=new T.MeshBasicMaterial({map:t,vertexColors:true});
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 glassP,glassN;').replace('#include <begin_vertex>','#include <begin_vertex>\nglassP=(modelMatrix*vec4(position,1.)).xyz;glassN=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 glassP,glassN;
      float spill(vec3 p,vec3 c,vec3 scale){vec3 v=(p-c)/scale;return exp(-dot(v,v));}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        // Large fixtures wash the skin immediately around their own mounting.
        // The occupied windows are still lit independently behind the reflective glazing.
        vec3 p=glassP; vec3 light=vec3(.016,.23,.27)*spill(p,vec3(-8.4,12.4,10.),vec3(6.,7.8,8.))
          +vec3(.38,.021,.108)*spill(p,vec3(10.5,13.6,9.0),vec3(5.2,8.5,8.))
          +vec3(.27,.10,.028)*spill(p,vec3(-12.9,17.2,-8.9),vec3(4.8,9.,7.5))
          +vec3(.021,.19,.22)*spill(p,vec3(-4.,29.,-45.),vec3(12.,9.2,8.))
          +vec3(.29,.030,.090)*spill(p,vec3(30.3,12.9,-4.9),vec3(7.,11.,10.))
          +vec3(.26,.078,.024)*spill(p,vec3(-21.,18.,-35.),vec3(7.,10.,8.));
        float fres=pow(1.-abs(dot(normalize(glassN),normalize(cameraPosition-p))),2.0);
        diffuseColor.rgb+=light*(.10+.46*fres+.47*max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b));`);
  };return mat;
}
function towers(k){
  const art=artCatalogFor(k.world),name='Night Tide / occupied curtain walls';
  const batches=['cobalt-glazing','rose-glazing','zinc-glazing'].map((designKey,style)=>({pos:[],uv:[],col:[],ids:[],ranges:[],mat:curtainWall(k,style),designKey}));
  // Faceted lofts. Each section can recede, cantilever or shear independently;
  // the glass follows the true perimeter, retaining constant room/floor scale.
  function shell(x,z,y,w,d,h,style,{yaw=0,cut=.17,tx=0,tz=0,topW=1,topD=1,round=false,seed=0}={}){
    const batch=batches[style],cs=Math.cos(yaw),sn=Math.sin(yaw);
    const record=(part,first,firstVertex)=>{if(art)batch.ranges.push(art.record('geometry',{
      part,first,count:batch.ids.length-first,firstVertex,vertexCount:batch.pos.length/3-firstVertex,
      designKey:batch.designKey,material:`${name} / ${batch.designKey}`,materialSlot:0,
    }));};
    const pts=round?Array.from({length:16},(_,i)=>[Math.sin(i*PI/8)/2,Math.cos(i*PI/8)/2]):[[-.5+cut,.5],[.5-cut,.5],[.5,.5-cut],[.5,-.5+cut],[.5-cut,-.5],[-.5+cut,-.5],[-.5,-.5+cut],[-.5,.5-cut]];
    const at=(p,upper)=>{const a=p[0]*w*(upper?topW:1)+(upper?tx:0),b=p[1]*d*(upper?topD:1)+(upper?tz:0);return [x+a*cs+b*sn,y+(upper?h:0),z-a*sn+b*cs];};
    let offset=seed;for(let j=0;j<pts.length;j++){
      const a=pts[j],b=pts[(j+1)%pts.length],p=at(a,false),q=at(b,false),dx=q[0]-p[0],dz=q[2]-p[2],len=Math.hypot(dx,dz),start=batch.pos.length/3;
      const shade=.76+.30*(dx/len*.57-dz/len*.82);for(const [p3,u,v,lit] of [[p,0,0,.80],[q,len,0,.80],[at(b,true),len,h,1.12],[at(a,true),0,h,1.12]]){
        batch.pos.push(...p3);batch.uv.push((offset+u)/(style===0?14.7:17.6),(seed*2+y+v)/(12*(style===2?2.15:1.84)));batch.col.push(shade*lit,shade*lit,shade*lit);}
      const first=batch.ids.length;
      batch.ids.push(start,start+1,start+2,start,start+2,start+3);record(`facade-${j}`,first,start);offset+=len;
    }
    const start=batch.pos.length/3,first=batch.ids.length;
    for(const p of pts){batch.pos.push(...at(p,true));batch.uv.push(.02,.02);batch.col.push(.44,.48,.53);}for(let j=1;j<pts.length-1;j++)batch.ids.push(start,start+j+1,start+j);
    record('roof-cap',first,start);
  }
  function flush(){let triangles=0;for(const {pos,uv,col,ids,mat,ranges} of batches){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(ids);g.computeVertexNormals();const mesh=new T.Mesh(g,mat);mesh.name=name;
    if(art)mesh.userData.artAuditRanges=ranges;
    k.world.add(mesh);triangles+=ids.length/3;}return{batches:3,triangles};}
  return {shell:(id,...params)=>k.withArt(id,()=>shell(...params)),flush};
}
const frame=0x233440,edge=0x50616a;
function streetsAbove(k,g,signs){
  const span=(x,z,y,w,d)=>{k.box(x,y,z,w,.34,d,frame,'metal');k.box(x,y+.13,z,w+.04,.13,d+.16,edge,'metal');for(const zz of [-1,1]){k.box(x,y+.62,z+zz*d*.47,w,.68,.09,0x385461,'glass');k.box(x,y+1,z+zz*d*.47,w,.045,.085,edge,'metal');}for(let u=-w*.46;u<w*.49;u+=1.72)k.box(x+u,y+.65,z+d*.47,.065,.92,.14,frame,'metal');};
  k.withArt('north-lock-skywalk',()=>span(.2,-23.8,15.5,25,1.3));
  k.withArt('freight-skywalk',()=>span(-18.1,-31.5,19,17.5,1.6));
  k.withArt('south-gate-skywalk',()=>span(15.4,31.1,10.2,32.1,1.8));
  k.withArt('north-lock-skywalk-stays',()=>{
    for(const s of [-1,1]){
      k.rod(-11.1,19.2,-23.8+s*.53,-5.1,15.49,-23.8+s*.53,.085,edge,'metal');k.rod(13.4,20.6,-23.8+s*.53,6.3,15.49,-23.8+s*.53,.085,edge,'metal');
    }
  });
  // Pods on only two towers have deep, wrap-around residential terraces;
  // staggered planters, partitions and canopies distinguish these from glass offices.
  for(const [id,x,z,w,d,y0,ct] of [['night-service',10.73,9.55,7.05,10.15,10.1,5],['freight-control',-13,-13.5,6.4,10.6,11.5,4],['freight-outer',-29,-1,6.35,10.5,7.2,5]])k.withArt(`terraces-${id}`,()=>{
    for(let i=0;i<ct;i++)k.withArt(`terrace-${id}-${i}`,()=>{
      const y=y0+i*3.65,dx=i%3===1?.38:0; k.box(x+dx,y,z,w+.34,.23,d+.28,0x51606b,'metal');
      for(const u of [-1,1]){const xx=x+dx+u*(w*.50+.09);k.box(xx,y+.43,z,.085,.69,d-.24,0x516573,'glass');k.box(xx,y+.83,z,.09,.043,d-.12,0x788a90,'metal');}
      k.box(x+dx,y+.55,z+d*.5+.11,w-.33,.69,.087,0x526776,'glass');k.box(x+dx,y+.91,z+d*.5+.11,w-.29,.043,.08,0x849799,'metal');
      for(const [u,v] of [[-.30,.40],[.09,.4]]){k.box(x+u*w,y+.32,z+v*d,w*.21,.44,.42,0x354c50,'metal');for(let a=0;a<3;a++)k.sphere(x+u*w+a*.27-.27,y+.65+(a%2)*.08,z+v*d,.28,.29,.24,0x496159,'leaf',0);}
      if(i===0||i===3)g.add(x+dx-w*.17,y-.135,z+d*.50+.128,w*.48,.04,.061,0xffc184);
    });
  });
}
function sculptedSkins(k,glow,signs){
  // The beacon's offset sail is held between external steel ribs; cobalt and
  // silver skin panels wrap only its leeward side, leaving a glazed convex face.
  for(const a of [-1.17,-.57,.54,1.16]){
    const at=(cx,cy,z,r,d)=>[cx+r*Math.sin(a),cy,z+d*Math.cos(a)];
    const v=[at(-4.4,4,-45,6,5.9),at(-4.4,23.84,-45,6,5.9),at(a<0?-7.79:-.81,24.26,-45,2.47,4.41),at(a<0?-10.33:2.55,a<0?45.19:52.24,-45,1.75,3.39)];
    for(let i=1;i<v.length;i++)k.rod(...v[i-1],...v[i],.082,0x76969e,'metal',8);
  }
  k.rod(2.50,51.9,-44,3.13,57.4,-44,.10,edge,'metal',8);glow.add(3.13,57.46,-44,.18,.28,.18,0xff735e);
  // Structural web of the south-west tower. A vertical wedge of uninterrupted
  // glass separates the hollow fork from its heavily bracketed podium.
  for(const dx of [-2.2,1.6]){
    k.rod(-11.22+dx,7.84,13.33,-11.22+dx*.23,17.5,13.30,.17,0x526e78,'metal',8);
    k.rod(-11.22+dx*.23,17.5,13.30,-11.82+dx*.91,24.2,13.32,.14,0x48626d,'metal',8);
  }
  for(const [u,z,y,max] of [[-15.68,-13.7,11.2,27.2],[16.1,-12,13,35.8]])for(const q of [-.9,0,.9])k.box(u,(y+max)*.5,z+q,.24,max-y,.24,0x71838b,'metal');
  k.withArt('south-parcel-lockers',()=>{
    const west=frontage(k,-27.49,3.35,half);west.box(0,1.92,.06,8.65,2.63,.12,0x59646a,'metal');
    // The slits are visible up close but shouldn't run as near-black stripes
    // through every figure seen from the neighboring freight lane.
    for(const [i,u] of [-3.64,-1.43,.78,2.99].entries())k.withArt(`parcel-locker-${i}`,()=>{
      west.box(u,1.62,.16,1.85,2.1,.09,0x7e8481,'metal');
      for(let j=0;j<3;j++)west.box(u,1.93+j*.13,.22,1.54,.055,.035,0x5c686a,'metal');
      west.box(u+.61,1.21,.25,.053,.29,.057,0x899394,'metal');
    });
    west.box(-1.7,3.01,.18,4.58,.69,.18,frame,'metal');signs.put(west,-1.7,3.03,.289,4.33,.48,'SOUTH PARCEL LOCKERS','晚班派送   /   COLLECT : 24 H','#efc48c',{panel:'#494940'});
  });
  for(const xx of [-32.1,29.3])for(const z of [-4,3.5])k.rod(xx,4.79,z,xx+(xx<0?2.72:-1.61),7.12,z,.16,edge,'metal',8);
  const east=frontage(k,27.48,8.82,-half);for(const u of [-4.12,3.94]){
    east.box(u,3.76,-.12,.16,5.30,.35,frame,'metal');east.rod(u,3.83,-.08,u,5.41,-1.52,.094,edge,'metal');
  }
  for(let j=0;j<3;j++)east.box(4.58+j*.17,3.19,-.04,.045,4.1,.13,edge,'metal');
}
function occupiedArcade(k,glow,signs,x,z,yaw,title,sub,light){
  const f=frontage(k,x,z,yaw);f.box(0,1.87,.21,5.10,3.38,.28,0x273a43,'metal');
  f.box(0,1.53,.365,4.74,2.33,.065,0x57767b,'glass');for(let i=0;i<4;i++){
    const u=(i-1.5)*1.16;f.box(u,1.51,.412,1.04,2.10,.045,i===1?0x3d5762:0x51656d,'glass');glow.add(f.px(u,.45),2.39,f.pz(u,.45),.94,.14,.026,light,yaw);
    for(let a=0;a<4;a++){const ih=.42+(a%3)*.12;f.box(u-.37+a*.21,.755+ih*.5,.48,.12,ih,.044,[0x8e5a58,0x9c8573,0x67867b,0x88919b][(a+i)%4],'metal');}f.box(u,.72,.475,.96,.07,.095,edge,'metal');}
  f.box(0,2.90,.45,5.30,.64,.35,0x344052,'metal');signs.put(f,0,2.92,.637,4.92,.46,title,sub,light===0xffae76?'#ffcf98':'#a5efdf',{panel:'#19303c'});
  for(const s of [-1,1])f.rod(2.3*s,3.14,.1,2.3*s,2.89,.72,.039,edge,'metal');
}
export function populateMetropolis(k,glow,signs){
  const tower=towers(k),s=tower.shell,posters=cityPosters(k);
  // The four playable halls are podiums; new solids are deliberately above the
  // highest reachable roof. Nothing changes the ground-level traversable layout.
  s('pump-tower-base',-11.22,8.65,7.48,7.22,9.35,17,0,{cut:.22,tx:-.6,topW:.89,seed:3});s('pump-tower-crown',-11.65,8.25,24.48,5.83,8.62,17,0,{cut:.22,tx:-.85,topW:.66});
  s('night-service-tower-base',10.82,9.59,8.94,6.58,9.67,21,1,{cut:.12,seed:11});s('night-service-tower-crown',11.76,8.72,29.94,5.53,7.28,11,1,{tx:.48,topD:.76});
  s('freight-tower-base',-13.02,-13.5,10.09,6.4,10.5,22.05,2,{cut:.10,seed:6});s('freight-tower-crown',-13.76,-14.73,32.14,4.2,6.54,7.2,0,{cut:.23});
  s('platform-tower-base',13.22,-13.65,12.16,6.84,12.93,26.5,0,{cut:.32,tx:1.65,topW:.84});s('platform-tower-crown',15.14,-14.2,38.66,4.91,8.54,9.8,0,{cut:.23,tx:.74,topW:.64});
  // Prominent off-axis landmarks at the ends of streets rather than a continuous wall.
  // Northern beacon has twin shoulders and a tapered curved-glass sail.
  s('northern-beacon-base',-4.4,-45,0,11.8,11.5,24,0,{round:true,seed:8});
  s('northern-beacon-west-sail',-7.79,-45,24,4.85,8.55,21.2,0,{cut:.30,tx:-2.54,topW:.76,topD:.81});
  s('northern-beacon-east-sail',-.81,-45.4,24,4.45,9.14,28.4,0,{cut:.30,tx:3.36,topW:.68,topD:.71,seed:5});
  s('northern-beacon-west-shoulder',-10.05,-45,0,4.8,9.1,39,2,{cut:.25,tx:1.5,topW:.72});s('northern-beacon-east-shoulder',4.75,-43,0,6.5,7.3,24.1,1,{cut:.15,seed:5});
  for(const [x,z,w,d,y,h,style,yaw,a,seed] of [
    [-24,-36.6,10,12,0,29,2,.16,-.8,2],[-19.7,-36.6,6.8,9.1,0,39.2,0,.16,-1.4,7],[-28.6,-48,10.5,9,0,46.7,1,-.28,1.5,0],
    [19.1,-32,10,8.9,0,30.8,1,-.14,1.7,5],[27.7,-34.6,6.2,10,0,38.7,0,-.14,.5,7],[-31.8,2.5,8.9,9.4,0,27.4,2,0,-.5,9],[-33.3,14.6,9.4,11.7,0,40.2,0,.17,-.8,8],
    [31.1,10.75,7.05,11.8,0,28,1,-.1,.9,11],[35.2,-4.9,12,12,0,41.9,0,.24,2.8,3],[30.6,-18.5,6.9,6.7,0,26.7,2,.13,-.8,1],
    [-12.8,34.7,11.4,10.8,0,31.4,1,-.23,-1.3,2],[2.8,37.7,9.5,9.3,0,39.6,0,.12,1.7,8],[20.1,38.5,11.9,12.5,0,28.5,2,.19,-1.8,4]]){
    // The authored site, not its insertion order in this loop, names each tower.
    const site=`outer-tower-${x}-${z}`;
    s(`${site}-base`,x,z,y,w,d,h,style,{yaw,cut:style===0?.24:.13,tx:a,seed,topW:.89,topD:.95});if(style===0)s(`${site}-crown`,x+a,z-.65,y+h,w*.69,d*.76,5.85,style,{yaw,cut:.24,topW:.65,tx:.64});
  }
  k.withArt('tower-structures',()=>sculptedSkins(k,glow,signs));
  k.withArt('streets-above',()=>streetsAbove(k,glow,signs));
  // Route-specific focal art: jelly at the axis seen through the entry gantry;
  // portrait above the music shop, a citrus mural behind real market counters.
  posters.put('north-axis-pelagia',6.45,11.0,-24.3,7.4,12.3,-.17,0,1.75);
  k.withArt('jelly-poster-mount',()=>{
    for(const dx of [-2.63,2.63]){k.box(6.45+dx,9.42,-24.78,.26,15.1,.37,frame,'metal');k.rod(6.45+dx,13.1,-24.8,6.45+dx,9.35,-27.6,.092,edge,'metal');}
  });
  posters.put('listening-room-aural',-10.45,8.74,15.55,5.48,6.75,.02,1,1.42);
  posters.put('market-citrus-club',27.42,6.90,8.82,8.9,6.09,-half,2,1.45);posters.put('freight-apogee',-20.28,8.15,-28.96,7.1,8.9,.14,3,1.75);
  posters.put('south-gate-aural',5.95,11.75,28.45,7.95,12.5,PI+.13,1,1.42);posters.put('outer-west-citrus-club',-30,9.34,1.63,6.52,8.85,half+.05,2,1.25);
  for(const [id,x,z,yaw,title,sub,l] of [['aural',-10.7,15.38,0,'AURAL  /  LISTENING ROOM','VINYL   ·   TAPE   ·   TUNER',0x82ebd9],['vesper',10.68,17.12,0,'VESPER  /  PHARMACY','NIGHT DISPENSARY   /   24 H',0x82ebd9],['low-water-film',-10.85,3.62,PI,'LOW WATER FILM','AFTER HOURS   /   SCREEN 02',0xffae76],['platform-coffee',13.16,-6.26,0,'PLATFORM COFFEE','BREAKFAST SERVED ALL NIGHT',0xffae76]]){
    k.withArt(`arcade-${id}`,()=>occupiedArcade(k,glow,signs,x,z,yaw,title,sub,l));
  }
  const stats=[tower.flush(),posters.flush()];
  k.withArt('neon-street-structures',()=>stats.push(neonStreet(k,glow)));
  k.withArt('shop-window-structures',()=>stats.push(shopWindows(k,glow,signs)));
  k.withArt('luminous-city-structures',()=>stats.push(luminousCity(k)));
  return stats;
}
