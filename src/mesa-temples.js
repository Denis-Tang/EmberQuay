import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

const pi=Math.PI, limestone=0xd9b17d, iron=0x78382a, bronze=0x835530, gilt=0xd79a42;

// The lintels start at the same clearance as the navigation solids. Keep the
// whole silhouette different from the round solar gate, including in shadow.
export function lintel(k,x,z,yaw,r,rise){
  const f=frontage(k,x,z,yaw), bottom=rise+r*.65, top=rise+r+.9;
  const west=x<0;
  for(const s of [-1,1]){
    const u=s*(r+.57);
    f.box(u,(rise+bottom)/2,0,1.065,bottom-rise+.012,1.24,west?0xca9765:0x995137);
    f.box(u,bottom-.16,0,1.32,.28,1.39,west?limestone:iron);
  }
  const w=2*r+2.28;
  if(west){
    f.box(0,bottom+.21,0,w,.42,1.31,0x764931);
    f.box(0,bottom+.64,0,w+.48,.46,1.52,limestone);
    f.box(0,bottom+.97,0,w+.24,.22,1.39,0x366965);
    for(const s of [-1,1])f.box(0,top-.24,s*.55,w+.32,.50,.28,0xbd895b);
    for(const s of [-1,1])garden(frontage(k,x,z,yaw+(s<0?pi:0)),w,top,.78,random(s+391));
  }else{
    f.box(0,bottom+.38,0,w,.76,1.32,0x995038);
    f.box(0,bottom+.82,0,w+.28,.16,1.41,iron);
    f.box(0,top-.35,0,w+.16,.72,1.34,0xc48756);
    for(const s of [-1,1]){
      const side=frontage(k,x,z,yaw+(s<0?pi:0));
      side.box(0,bottom+.39,.68,w-.18,.36,.07,0x70332a);
      side.box(0,bottom+.62,.70,.64,1.18,.16,bronze);
      side.tilt(0,bottom+.55,.8,.34,.34,.08,gilt,'metal',0,pi/4);
      for(let i=0;i<3;i++)side.box(w/2-1.03+i*.26,top+.16+i*.24,0,.245,.38+i*.48,1.16,0x9d5737);
    }
  }
}

// Tufts are rooted on the parapet. Only the trailing tips cross the wall
// plane, so the plants never obscure a ground-level opponent.
function garden(f,w,h,depth,rng){
  for(const s of [-1,1]){
    const center=s*w*(.21+rng()*.15);
    for(let i=0;i<7;i++){
      const u=center+(rng()-.5)*1.32, size=.16+rng()*.25;
      f.ball(u,h+.02,depth-.17,size*1.38,size,size, [0x405c39,0x62783c,0x879049][i%3],'leaf',0);
      if(i%2)continue;
      const n=2+Math.floor(rng()*5);
      for(let j=0;j<n;j++){
        const r=.17-.085*j/n;
        f.ball(u+.07*Math.sin(j*2+i),h-.13-j*.19,depth+.055,r,.23,r*.76,j%2?0x607b43:0x456441,'leaf',0);
      }
    }
  }
}

// A single eclipse disk: gilded boss toward the avenue, a cold crescent on
// the back. Thick spokes and open sky replace the old fringe of thin spikes.
export function eclipse(f){
  const y=10.02;
  for(const [r,t,c] of [[2.27,.21,bronze],[2.03,.085,gilt],[1.30,.13,0x245654]]){
    const ring=new T.TorusGeometry(r,t,8,48);
    f.geo(ring,0,y,0,c);ring.dispose();
  }
  for(let i=0;i<12;i++){
    const a=i*pi/6, sx=Math.sin(a), sy=Math.cos(a);
    f.tilt(sx*1.78,y+sy*1.78,0,i%3?.19:.39,1.02,.24,gilt,'stone',0,-a);
    if(i===6)continue;
    const length=i%3?.54:1.08;
    const tip=new T.ConeGeometry(i%3?.24:.44,length,4);
    f.geo(tip,sx*(2.34+length/2),y+sy*(2.34+length/2),0,gilt,'stone',1,1,.68,-a);tip.dispose();
  }
  f.ball(0,y,0,1.27,1.27,.25,0x283f48,'stone',2);
  f.ball(0,y,.19,1.12,1.12,.38,0xf1b64e,'metal',2);
  const moon=new T.Shape();
  moon.moveTo(.34,.99);moon.bezierCurveTo(-1.47,.80,-1.47,-.80,.34,-.99);
  moon.bezierCurveTo(-.58,-.53,-.58,.53,.34,.99);
  const g=new T.ExtrudeGeometry(moon,{depth:.16,bevelEnabled:false});
  f.geo(g,0,y,-.32,0xead7b0);g.dispose();
}
