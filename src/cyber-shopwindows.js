import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';

// Painted rear rooms behind real mullions and sills. Swapping shelves, product
// silhouettes and lamp shapes makes each occupied lease legible even at a grazing angle.
export function shopWindows(k,glow,signs){
  const atlasWidth=2048, tileHeight=1024;
  const texture=k.paintTexture(atlasWidth,tileHeight*2,c=>{
    for(let style=0;style<2;style++){
      c.save();c.translate(0,style*tileHeight);c.beginPath();c.rect(0,0,atlasWidth,tileHeight);c.clip();c.scale(2,2);
      paintInterior(c,style);
      c.restore();
    }
  },{anisotropy:16});
  function paintInterior(c,style){
    const r=random(1823+style);
    const grad=c.createLinearGradient(0,0,210,512);grad.addColorStop(0,style?'#345559':'#583d3b');grad.addColorStop(.52,style?'#637b72':'#9e7351');grad.addColorStop(1,style?'#274248':'#523733');c.fillStyle=grad;c.fillRect(0,0,1024,512);
    // Crisp timber wall panelling with bevelled groove & specular catch-line
    for(let x=0;x<=1024;x+=105){
      c.fillStyle='#13242e72';c.fillRect(x+2.5,0,3.5,512);
      c.fillStyle='#0a131a55';c.fillRect(x+5.5,0,1,512);
      c.fillStyle='#f2e6c242';c.fillRect(x+7,0,1.5,512);
    }
    // Fine plaster/wood surface texture at 2K
    for(let i=0;i<2600;i++){c.fillStyle=i%2?'#00000014':'#ffdfb016';c.fillRect(r()*1024,r()*512,.5+r()*2.2,.5+r()*2.2);}
    // Two detailed shelving tiers
    for(const [y,count] of [[235,28],[376,32]]){
      // Soft ambient shadow cast onto back wall below shelf & behind stock
      const under=c.createLinearGradient(0,y+16,0,y+52);under.addColorStop(0,'#0c121678');under.addColorStop(1,'#0c121600');
      c.fillStyle=under;c.fillRect(0,y+16,1024,36);
      const backShade=c.createLinearGradient(0,y-58,0,y);backShade.addColorStop(0,'#0c121600');backShade.addColorStop(1,'#14121444');
      c.fillStyle=backShade;c.fillRect(0,y-58,1024,58);
      for(let j=0;j<count;j++){
        const x=24+j*982/count,w=11.5+r()*14.5,h=19+r()*37;
        if(style){
          // Cylindrical tea tins with metallic sheen, engraved paper band & double-lidded brass cap
          const g=c.createLinearGradient(x,0,x+w,0);
          g.addColorStop(0,'#263832');g.addColorStop(.22,['#c4be9b','#a8bab0','#b29d82'][j%3]);
          g.addColorStop(.45,'#dce2cf');g.addColorStop(.78,'#6c7e74');g.addColorStop(1,'#394b45');
          c.fillStyle=g;c.fillRect(x,y-h,w,h);
          c.fillStyle='#131c1a40';c.fillRect(x+w-1.2,y-h,2.2,h);
          // Stepped brass/parchment lid
          c.fillStyle='#e5d4b6';c.fillRect(x+.8,y-h-3.5,w-1.6,3.8);
          c.fillStyle='#fff4dc99';c.fillRect(x+1.5,y-h-3.2,w*.35,1.2);
          c.fillStyle='#8c7960';c.fillRect(x+2,y-h-5.2,w-4,1.8);
          // Crisp tea label with typographic rules
          const ly=y-h*.66, lh=Math.max(8,h*.32);
          c.fillStyle='#ece4d1';c.fillRect(x+2.2,ly,w-4.4,lh);
          c.fillStyle='#3f5a57';c.fillRect(x+3.4,ly+2,w-6.8,1.5);
          c.fillStyle='#6c7f7a';c.fillRect(x+3.4,ly+4.8,Math.max(2,w-8.2),1);
          c.fillStyle='#6c7f7a88';c.fillRect(x+3.4,ly+7.2,Math.max(2,w-9.4),1);
          // Rim contact shadow
          c.fillStyle='#101a1b70';c.fillRect(x-.5,y-1.2,w+1,1.2);
        }else{
          // Sharp paperback & clothbound spines with gilded headbands, ridges & title rules
          const palette=['#7d4b4d','#5c7e71','#c49065','#687276','#9e6347','#4d5d6b'];
          c.save();c.translate(x,y);c.rotate((r()-.5)*.14);
          c.fillStyle='#140d0e40';c.fillRect(w-.5,-h+1,2.2,h-1);
          const bg=c.createLinearGradient(0,0,w,0);
          bg.addColorStop(0,'#24161644');bg.addColorStop(.18,palette[j%palette.length]);
          bg.addColorStop(.82,palette[j%palette.length]);bg.addColorStop(1,'#180f1055');
          c.fillStyle=palette[j%palette.length];c.fillRect(0,-h,w,h);
          c.fillStyle=bg;c.fillRect(0,-h,w,h);
          // Spine highlight & gilded bands
          c.fillStyle='#fff2dc28';c.fillRect(1.2,-h+.8,1.4,h-1.6);
          c.fillStyle='#e8cfa4';c.fillRect(1.6,-h+4,w-3.2,2.2);c.fillRect(1.6,-h+8,w-3.2,1);
          c.fillStyle='#e8cfa4cc';c.fillRect(w*.45,-h*.62,1.4,h*.34);
          if(w>16){c.fillStyle='#f4e4c499';c.fillRect(w*.62,-h*.56,1,h*.24);}
          c.fillStyle='#e8cfa4aa';c.fillRect(1.6,-6.5,w-3.2,1.2);
          c.restore();
        }
      }
      // Shelf plank with front bevel, highlight lip & brass support brackets
      c.fillStyle=style?'#2a4246':'#4d3b3c';c.fillRect(0,y,1024,17);
      c.fillStyle=style?'#ccd3b7':'#e4c196';c.fillRect(0,y,1024,3.2);
      c.fillStyle='#ffffff44';c.fillRect(0,y,1024,.9);
      c.fillStyle='#12161860';c.fillRect(0,y+15.5,1024,1.8);
      for(let bx=78;bx<980;bx+=210){
        c.fillStyle='#1c262a';c.fillRect(bx,y+17,7,20);
        c.fillStyle='#9fa89d55';c.fillRect(bx+1,y+17,1.5,18);
      }
    }
    // Three detailed pendant lamps with braided cord, collar, shade rim & warm diffuser glow
    for(let i=0;i<3;i++){
      const x=151+i*348,y=75+(i%2)*26;
      c.fillStyle='#1d2a2e';c.fillRect(x-2.2,0,4.4,y);
      c.fillStyle='#8c9e9a40';c.fillRect(x-.8,0,1.2,y);
      // Wide atmospheric pool + tight filament core glow
      const radial=c.createRadialGradient(x,y+23,2,x,y+34,132);
      radial.addColorStop(0,style?'#d8ffea9e':'#ffeaadcc');
      radial.addColorStop(.32,style?'#9cefd045':'#ffd18062');
      radial.addColorStop(1,'#ffc69200');
      c.fillStyle=radial;c.fillRect(x-145,y-95,290,290);
      // Brass socket collar
      c.fillStyle='#9b8462';c.fillRect(x-8,y-12,16,7);
      c.fillStyle='#f0dfb466';c.fillRect(x-6,y-11,5,5);
      // Faceted metal shade
      const sg=c.createLinearGradient(x-52,0,x+52,0);
      sg.addColorStop(0,'#2e3332');sg.addColorStop(.34,'#60645f');sg.addColorStop(.68,'#434643');sg.addColorStop(1,'#262928');
      c.fillStyle=sg;c.beginPath();c.moveTo(x-53,y+20);c.lineTo(x-18,y-6);c.lineTo(x+18,y-6);c.lineTo(x+53,y+20);c.closePath();c.fill();
      c.strokeStyle='#b9c2b244';c.lineWidth=1;c.beginPath();c.moveTo(x-18,y-6);c.lineTo(x+18,y-6);c.stroke();
      // Glowing inner diffuser & bright lower rim
      c.fillStyle=style?'#e4f9e2':'#ffefc2';c.fillRect(x-49,y+18.5,98,4.8);
      c.fillStyle='#ffffffcc';c.fillRect(x-24,y+19.5,48,2.2);
    }
    // Foreground window counter / sill with crisp highlight & seated ceramics/stools
    const sill=c.createLinearGradient(0,395,0,512);sill.addColorStop(0,style?'#6b8281':'#cb9e7b');sill.addColorStop(.14,style?'#4d6667':'#a97c5e');sill.addColorStop(1,style?'#264548':'#6f4d45');
    c.fillStyle=sill;c.fillRect(0,400,1024,112);
    c.fillStyle=style?'#d8e8dc55':'#ffe4c466';c.fillRect(0,400,1024,2.2);
    for(let i=0;i<4;i++){
      const x=123+i*213;
      c.fillStyle='#1d2a30';c.fillRect(x,440,24,72);
      c.fillStyle='#72878c33';c.fillRect(x+3,440,4,72);
      c.fillStyle='#24333a';c.beginPath();c.ellipse(x+12,439,44,11.5,0,0,Math.PI*2);c.fill();
      c.strokeStyle='#b4c5be35';c.lineWidth=1.2;c.beginPath();c.ellipse(x+12,437.5,41,9.5,0,Math.PI*1.1,Math.PI*1.9);c.stroke();
    }
    // Subtle warm interior window-glass reflection streaks
    const sheen=c.createLinearGradient(0,0,1024,512);
    sheen.addColorStop(0,'#ffffff00');sheen.addColorStop(.32,'#ffffff09');sheen.addColorStop(.36,'#ffffff00');
    sheen.addColorStop(.68,'#ffffff00');sheen.addColorStop(.72,'#ffdcb40b');sheen.addColorStop(.77,'#ffffff00');
    c.fillStyle=sheen;c.fillRect(0,0,1024,512);
  }
  const pos=[],uv=[],idx=[],norm=[],ranges=[],art=artCatalogFor(k.world),material='Night Tide / occupied shop leases';
  function window(x,z,yaw,w,style,title,sub){
    const f=frontage(k,x,z,yaw),y=1.66,h=1.34;
    f.box(0,y,.054,w+.20,h+.19,.108,0x31434a,'metal');
    const a=pos.length/3,first=idx.length;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){pos.push(f.px((u-.5)*w,.120),y+(v-.5)*h,f.pz((u-.5)*w,.120));uv.push(.055+u*.89,1-(style+.95-v*.90)*.5);norm.push(Math.sin(yaw),0,Math.cos(yaw));}idx.push(a,a+1,a+2,a,a+2,a+3);
    // This is a painted room below a parallax glaze, not a fixed-UV sign.
    if(art)ranges.push(art.record('geometry',{
      part:'painted-interior',designKey:style?'tea-shelves':'bookshelves',atlasTile:{x:0,y:style*tileHeight,width:atlasWidth,height:tileHeight},
      first,count:idx.length-first,firstVertex:a,vertexCount:pos.length/3-a,material,materialSlot:0,
    }));
    for(const u of [-.33,-.02,.32]){f.box(u*w,y+.06,.148,.06,h+.06,.056,0x475b5a,'metal');f.box(u*w+.024,y+.04,.183,.013,h*.95,.014,0x7b8b80,'metal');}
    f.box(0,y-h*.50,.153,w+.27,.092,.17,0x8c9389,'metal');f.box(0,y+h*.31,.168,w,.031,.068,0x617778,'metal');
    f.box(0,2.66,.095,w+.23,.519,.18,0x34434b,'metal');signs.put(f,.025,2.67,.197,w-.05,.39,title,sub,style?'#a6e6d6':'#ffca91',{panel:style?'#234749':'#543b36'});
    for(const u of [-.35,.35])glow.add(f.px(u*w,.12),2.38,f.pz(u*w,.12),w*.23,.037,.066,style?0x9ce5cc:0xffc188,yaw);
  }
  k.withArt('paper-moon',()=>window(6.998,9.56,-Math.PI/2,5.05,0,'PAPER MOON','夜读书局   /   PAPERBACKS UNTIL DAWN'));
  k.withArt('infusion-04',()=>window(-16.995,-11.35,-Math.PI/2,3.46,1,'INFUSION 04','散茶   /   TEA DISPENSARY'));
  k.withArt('green-cup',()=>window(13.60,-20.904,Math.PI,3.54,1,'GREEN CUP','TEA AND ROASTED RICE'));
  const mat=new T.MeshBasicMaterial({map:texture,color:new T.Color(1.21,1.21,1.21)});
  mat.userData.anisoTextures=[texture];
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 bayP,bayN;').replace('#include <begin_vertex>','#include <begin_vertex>\nbayP=(modelMatrix*vec4(position,1.)).xyz;bayN=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 bayP,bayN;').replace('#include <map_fragment>',`vec3 toEye=normalize(cameraPosition-bayP);
      vec2 shift=vec2(dot(toEye,vec3(bayN.z,0.,-bayN.x))*.042,toEye.y*.017);
      diffuseColor*=texture2D(map,vMapUv+shift);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.16,.19),.19*pow(1.-max(.0,dot(bayN,toEye)),3.));`);
  };
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);const mesh=new T.Mesh(g,mat);mesh.name=material;
  if(art)mesh.userData.artAuditRanges=ranges;
  k.world.add(mesh);return{batches:1,triangles:idx.length/3};
}
