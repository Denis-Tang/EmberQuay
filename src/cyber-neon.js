import * as T from 'three';
import {frontage} from './facades.js';
import {artCatalogFor} from './art-catalog.js';
const PI=Math.PI,H=PI*.5;

// Individual bent-tube typography, transformers and mounting brackets. The glow
// belongs to the sign face itself; there are no additive fog cards or camera-facing sprites.
export function neonStreet(k,glow){
  const designs=[['潮音','AUDIO','03','#60fff0','#164b58'],['灯市','HOTEL','17','#ff76b6','#541c3d'],['夜航','DOCK','01','#ffc071','#513a28'],['水庭','BATH','06','#98faed','#225059'],['汤屋','SOUP','07','#ffaf74','#552a30'],['开映','CINÉ','23','#ff819e','#562339']];
  const pos=[],uv=[],idx=[];
  const art=artCatalogFor(k.world),ranges=[],material='Night Tide / bent tube marquees';
  const atlas=art?designs.map(([title,roman,number],i)=>k.withArt(`neon-design-${roman.toLowerCase()}`,()=>art.record('sign-design',{
    title,roman,number,atlasIndex:i,rect:{x:256*i+1,y:1,width:254,height:1022},tileRect:{x:256*i,y:0,width:256,height:1024},
  }))):[];
  const tex=k.paintTexture(1536,1024,c=>{
    designs.forEach(([words,roman,number,neon,panel],i)=>{
      c.save();c.translate(i*256,0);c.beginPath();c.rect(0,0,256,1024);c.clip();const g=c.createLinearGradient(0,0,256,20);g.addColorStop(0,'#101926');g.addColorStop(.42,panel);g.addColorStop(1,'#162032');c.fillStyle=g;c.fillRect(0,0,256,1024);
      c.strokeStyle=panel;c.lineWidth=8;c.strokeRect(10,12,236,1000);c.textAlign='center';c.textBaseline='middle';
      function tube(path){c.shadowColor=neon;c.shadowBlur=28;c.strokeStyle=neon;c.lineWidth=10;path();c.shadowBlur=8;c.strokeStyle='#fff2df';c.lineWidth=2.4;path();c.shadowBlur=0;}
      c.fillStyle=neon;c.font='600 29px Bahnschrift, sans-serif';c.fillText('N • T',128,55);
      c.font='700 175px "Microsoft YaHei",sans-serif';for(let n=0;n<2;n++){const y=318+n*245;c.fillStyle='#302330';c.fillText(words[n],128,y);tube(()=>c.strokeText(words[n],128,y,205));}
      tube(()=>{c.beginPath();c.arc(128,135,30,0,PI*2);c.stroke();});c.font='700 27px Bahnschrift, sans-serif';c.fillStyle='#fff6da';c.fillText(number,128,137);
      tube(()=>{c.beginPath();c.moveTo(40,723);c.lineTo(216,723);c.stroke();});c.fillStyle=neon;c.font='700 47px Bahnschrift, sans-serif';c.fillText(roman,128,805,218);
      c.strokeStyle=neon;c.lineWidth=4;for(let j=0;j<3;j++){c.beginPath();c.moveTo(80,876+j*18);c.lineTo(128,898+j*18);c.lineTo(176,876+j*18);c.stroke();}c.restore();
    });
  });
  function face(x,y,z,w,h,yaw,id,side){
    const s=pos.length/3,first=idx.length,sn=Math.sin(yaw),cs=Math.cos(yaw);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){pos.push(x+cs*(u-.5)*w,y+(v-.5)*h,z-sn*(u-.5)*w);uv.push((256*id+2+u*252)/1536,(2+v*1020)/1024);}idx.push(s,s+1,s+2,s,s+2,s+3);
    if(art)ranges.push(art.record('sign',{side,first,count:idx.length-first,firstVertex:s,vertexCount:pos.length/3-s,designId:atlas[id].id,material,materialSlot:0}));
  }
  function blade(x,y,z,w,h,yaw,id,bracket){
    const f=frontage(k,x,z,yaw),tube=[0x6effe3,0xff74b8,0xffba69,0x86ecdd,0xffa575,0xff809c][id];
    f.box(0,y,0,w+.11,h+.10,.26,0x293643,'metal');
    face(f.px(0,.142),y,f.pz(0,.142),w,h,yaw,id,'front');face(f.px(0,-.142),y,f.pz(0,-.142),w,h,yaw+PI,id,'rear');
    for(const a of [-.35,.36]){f.box(bracket*.51,y+a*h,0,Math.abs(bracket)+.12,.09,.14,0x394650,'metal');f.rod(bracket,y+(a+.12)*h,0,bracket*.37,y+a*h,0,.041,0x536266,'metal');}
    const edgeSign=-Math.sign(bracket);
    f.box(edgeSign*(w*.5+.092),y,0,.080,h+.124,.30,0x586775,'metal');for(const a of [-.40,.42])glow.add(f.px(edgeSign*(w*.5+.142),0),y+h*a,f.pz(edgeSign*(w*.5+.142),0),.042,h*.101,.324,tube,yaw);
  }
  for(const [site,...params] of [
    ['pump-audio',-5.41,5.49,6.35,1.02,4.24,.06,0,-1.1],['night-service-hotel',6.22,6.74,3.95,1.21,5.76,-.18,1,1.4],
    ['freight-dock',-16.83,5.90,6.52,1.02,4.65,-.20,2,1.15],['freight-bath',-26.69,6.31,-5.93,1.0,4.71,.21,3,-1.63],
    ['market-soup',24.60,5.1,2.24,1.12,4.3,-.84,4,1.5],['platform-cinema',16.9,6.29,-14.7,.91,4.0,PI-.22,5,-1.5],
    ['south-gate-bath',6.32,6.06,15.65,.89,3.54,PI+.18,3,-1.35],['exchange-cinema',-7.01,5.44,-8.55,.92,3.75,PI-.21,5,2.25],
  ])k.withArt(`marquee-${site}`,()=>blade(...params));
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map:tex,color:new T.Color(1.85,1.85,1.85)}));mesh.name=material;
  if(art){mesh.userData.artAuditRanges=ranges;mesh.userData.artAuditDesigns=atlas;}
  k.world.add(mesh);
  // Market alley: a suspended span of folded lanterns and an overhead cable.
  // Everything stays above the market hulls or behind the physical perimeter.
  const points=[];for(let j=0;j<=10;j++){const t=j/10;points.push([25.1-.39*Math.sin(PI*t),5.42-.70*Math.sin(PI*t),14.4-14.2*t]);if(j)k.rod(...points[j-1],...points[j],.013,0x374049,'metal',6);}
  for(const i of [1,2,4,7,8]){const [x,y,z]=points[i],drop=i===4?.58:.39;k.rod(x,y,z,x,y-drop,z,.016,0x414a50,'metal',6);const cy=y-drop-.22,r=i===4?.24:.18;
    k.cyl(x,cy,z,r*.72,r, .34,0xa05a53,'fabric',12);k.cyl(x,cy-.21,z,r,r*.52,.10,0xb26b51,'fabric',12);
    k.cyl(x,cy-.162,z,r*1.04,r*1.04,.036,0x5d4943,'metal',12);k.cyl(x,cy+.172,z,r*.78,r*.78,.030,0x5d4943,'metal',12);
    for(const a of [-.15,.16])glow.add(x-r*.94,cy+a*.26,z,.015,.026,r*.72,0xffc78b);
    glow.add(x-r*.85,cy,z,.03,.166,r*.67,0xffaa64);}
  return {batches:1,triangles:idx.length/3};
}
