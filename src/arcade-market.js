import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';
import {skyline} from './cyber-architecture.js';
import {coloredBoxes,signPainter} from './cyber-props.js';
import {frontage} from './facades.js';
import {paintMapTexture} from './map-texture.js';
import {random} from './world-kit.js';
import {coverAtlas,coverFaces as faces} from './cover-art.js';
import {counterBoard,marketCounters,marketMural,windowDisplay} from './market-windows.js';

const {PI}=Math, half=PI/2;
const ink=0x283048,steel=0x8796ae,aqua=0x46ffeb,mango=0xffad54,pink=0xff537c;

function deck(k,glow,atlas){
  const rng=random(488);
  for(let x=-25;x<26;x+=2)for(let z=-23;z<24;z+=2){
    const tile=new T.Color(x<-7?0x776777:x>7?0x536f80:0x64677e);
    k.box(x,-.012,z,1.98,.024,1.98,tile.multiplyScalar(.86+.26*rng()),'pave');
  }
  for(const s of [-1,1]){
    const color=s<0?mango:aqua;
    for(const x of [s*5.45,s*19.2]){
      k.box(x,.006,0,.09,.012,42.9,color,'pave');
      for(let i=-10;i<=10;i++)k.box(x+s*.24,.006,i*2,.12,.012,.62,color,'pave');
    }
    for(const z of [s*5,s*16])for(let j=-5;j<=5;j++){
      k.box(j*.79,.006,z,.43,.012,1.26,0x9babbd,'pave');
    }
    k.box(0,.006,s*21.6,51,.012,.11,0x9aa6b4,'pave');
    for(let j=-5;j<=5;j++){
      const x=j*4.5;
      k.box(x,.006,s*22.2,3,.012,.28,ink,'pave');
      for(let i=-8;i<=8;i++)k.box(x+i*.16,.018,s*22.2,.034,.012,.24,steel,'pave');
    }
  }
  for(const angle of [0,PI,half,-half]){
    const wide=angle===0||angle===PI, size=wide?26:24, r=wide?24:26;
    const f=frontage(k,-Math.sin(angle)*r,-Math.cos(angle)*r,angle);
    f.box(0,.28,.012,wide?2*size:2*size-.048,.56,.024,ink,'metal');
    f.box(0,3.5,.078,wide?2*size:2*size-.312,.23,.156,steel,'metal');
    for(let u=-size+2,j=0;u<size;u+=4,j++){
      const mural=j===1||j===2||j===8||j===9;
      f.box(u,1.72,.008,3.83,1.96,.022,[0x767f97,0x818ca2,0x6b8298][j%3],'metal');
      f.box(u,2.88,.024,3.83,.34,.048,ink,'metal');
      glow.add(f.px(u,.052),2.9,f.pz(u,.052),2.54,.055,.04,u%3?aqua:pink,angle);
      f.box(u-1.97,1.68,.016,.17,3.36,.04,steel,'metal');
      if(mural)marketMural(atlas,f,u,angle,j<4?j-1:j-8);
      else if(j%3===0){
        for(let t=0;t<4;t++)f.box(u+1.46,1.94+t*.13,.023,.44,.048,.015,ink,'metal');
      }else{
        for(const s of [-1,1])f.box(u,1.03+s*.077,.022,3.8,.067,.016,s>0?steel:0x445674,'metal');
      }
    }
  }
}

// The vertical disc and backlit posters share the same inventory and disposal
// path as the world. A server layout never requests an image or paints a canvas.
function displays(k){
  const art=artCatalogFor(k.world), pending=[];
  let batches=0, triangles=0;
  function face(id,geometry,texture,x,y,z,angle){
    const m=new T.MeshBasicMaterial({map:texture,toneMapped:false});
    m.name='Arc Market / '+id;
    const panel=new T.Mesh(geometry,m);
    panel.name=m.name;
    panel.position.set(x,y,z);
    panel.rotation.y=angle;
    if(art)panel.userData.artAuditRanges=[art.record('geometry',{
      part:'backlit',designKey:id,first:0,count:geometry.index.count,firstVertex:0,
      vertexCount:geometry.attributes.position.count,material:m.name,materialSlot:0,
    })];
    k.world.add(panel);
    batches++;
    triangles+=geometry.index.count/3;
  }
  function poster(id,f,y,w){
    const h=w*9/16;
    f.box(0,y,.13,w+.24,h+.24,.26,ink,'metal');
    let texture;
    if(k.paintTexture===paintMapTexture){
      pending.push(new Promise((resolve,reject)=>{
        texture=new T.TextureLoader().load('/arcade/'+id+'.jpg',resolve,undefined,reject);
      }));
    }else texture=k.paintTexture(1344,756);
    if(texture){
      texture.colorSpace=T.SRGBColorSpace;
      texture.anisotropy=16;
    }
    face(id,new T.PlaneGeometry(w,h),texture,f.px(0,.272),y,f.pz(0,.272),f.angle);
  }
  function record(){
    const texture=k.paintTexture(768,768,ctx=>{
      ctx.translate(384,384);
      const ring=(r,line,color)=>{
        ctx.lineWidth=line;ctx.strokeStyle=color;
        ctx.beginPath();ctx.arc(0,0,r,0,2*PI);ctx.stroke();
      };
      ctx.fillStyle='#16162f';ctx.fillRect(-384,-384,768,768);
      for(let i=0;i<27;i++)ring(152+i*6,2,'#454468');
      ctx.shadowColor='#ff305b';ctx.shadowBlur=21;
      ring(356,17,'#ff6485');ring(326,5,'#ffb979');
      ctx.shadowBlur=0;
      for(let i=0;i<72;i++){
        ctx.rotate(PI/36);
        if(i%6)ctx.fillStyle='#7185a8';else ctx.fillStyle='#fff5bb';
        ctx.fillRect(-3,284,6,i%6?13:24);
      }
      ctx.fillStyle='#112338';ctx.beginPath();ctx.arc(0,0,180,0,2*PI);ctx.fill();
      ctx.shadowColor='#00ffd9';ctx.shadowBlur=19;
      ring(183,8,'#58ffea');
      ctx.fillStyle='#a0fff2';
      [38,78,125,69,176,118,211,81,124,71,35].forEach((h,i)=>ctx.fillRect((i-5)*23-7,-h/2,14,h));
    });
    for(const sign of [-1,1])face('on-air',new T.CircleGeometry(3.14,72),texture,0,7.45,sign*.223,sign>0?0:PI);
  }
  return {poster,record,stats:()=>({batches,triangles,ready:Promise.all(pending)})};
}

function store(k,glow,signs,display,atlas,box,i){
  const [title,sub,,base,color]=marketCounters[i], [x,z,w,d,h]=box;
  const tint='#'+color.toString(16).padStart(6,'0');
  faces(k,box,(f,len)=>{
    const lit=(u,y,v,width,height,c=color)=>glow.add(f.px(u,v),y,f.pz(u,v),width,height,.045,c,f.angle);
    // Sales windows face the two inner streets. The back alleys retain
    // a wider, quiet shutter bay beside the lit service counter.
    const front=x<0?half:-half;
    const inner=f.angle===front||f.angle===(z<0?0:PI);
    f.box(0,.42,.012,len-.08,.84,.024,base,'metal');
    f.box(0,1.565,.011,len-.35,1.45,.022,ink,'metal');
    for(const s of [-1,1])f.box(s*(len/2-.13),1.36,.022,.2,2.72,.044,steel,'metal');
    const bay=Math.min(3.48,(len-.76)*(inner?.54:.40));
    const u=(len-.66-bay)/2*(i%2?1:-1);
    if(inner)windowDisplay(atlas,f,i,u,1.573,.034,bay,1.34);
    else counterBoard(atlas,f,i,bay+.49,u,1.575);
    const closed=len-.72-bay, mid=(bay+.06)*Math.sign(-u)/2;
    for(let j=0;j<7;j++)f.box(mid,.99+j*.191,.017,closed,.168,.034,j%2?0x747c97:0x7b839b,'metal');
    for(const s of [-1,1])f.box(u+s*(bay+.055)/2,1.56,.025,.089,1.42,.05,steel,'metal');
    for(const s of [-1,1])f.box(mid+s*closed*.34,1.16,.043,.34,.064,.022,ink,'metal');
    if(inner)lit(u,2.23,.054,bay-.14,.037);
    f.box(0,.84,.04,len-.04,.066,.08,steel,'metal');
    f.box(0,2.61,.06,len,.46,.12,base,'metal');
    f.box(0,2.97,.24,len+.55,.22,.68,ink,'metal');
    for(let j=0;j<18;j++){
      f.box((j-8.5)*len/18,3.09,.32,len/18-.011,.08,.46,j%2?base:0xb8a092,'metal');
    }
    lit(0,2.99,.589,len+.54,.086);
    lit(0,2.365,.088,len-.42,.048,0xffd9ac);
    signs.put(f,u,2.61,.132,bay+.22,.46,title,sub,tint,{panel:'#362b4b'});
    const billboard=i===0&&f.angle===0||i===3&&f.angle===front;
    if(billboard)display.poster(i===0?'midnight':'arc-fm',f,(h+3.22)/2,Math.min(len-.42,(h-3.65)*16/9));
    else{
      const cols=Math.floor(len/1.25);
      const rows=Math.max(1,Math.floor((h-3.6)/1.5));
      for(let j=0;j<rows;j++){
        const y=3.58+(j+.5)*(h-3.92)/rows;
        f.box(0,y+.04,.027,len-.25,1.23,.054,ink,'metal');
        for(let p=0;p<cols;p++){
          const u=((p+.5)/cols-.5)*(len-.4), span=(len-.4)/cols-.08;
          f.box(u,y,.07,span,1.04,.045,0x36506a,'glass');
          if((p+3*j+i)%4!==1)lit(u,y+.08,.113,span-.04,.7,(p+i+j)%2?0xeaac86:0x6b99b9);
          for(const t of [-.24,0,.25])f.box(u,y+t,.14,span,.035,.048,ink,'metal');
        }
        f.box(0,y-.6,.17,len,.11,.34,base,'metal');
      }
    }
    f.box(0,h-.08,.06,len+.23,.24,.24,ink,'metal');
    lit(0,h,.192,len+.19,.071);
    if(f.angle===front){
      const end=Math.sign(-u)*(len/2-.56);
      f.box(end,1.81,.036,.33,1.14,.072,base,'metal');
      for(let j=0;j<6;j++)lit(end,1.86+j*.094,.088,.16,.036);
    }
  });
  // Stagger the rooflines so they read across the market.
  k.box(x,h+.64,z,w*.67,1.28,d*.68,0x42455e,'metal');
  for(const s of [-1,1]){
    const px=x+s*w*.2;
    k.cyl(px,h+1.55,z,.74,.78,.69,steel,'metal',12);
    k.cyl(px,h+1.91,z,.61,.61,.08,ink,'metal',12);
  }
  k.rod(x,h+1,z,x,h+4+i,z,.07,steel,'metal');
  glow.add(x,h+4+i,z,.16,.24,.16,pink);
}

function kiosk(k,glow,signs,atlas,box,i){
  const kind=[0,4,1,2,5,6,7,3][i];
  const [title,sub,,trim,color]=marketCounters[kind]??['ARC FM','弧光电台   /   ON AIR',null,0x415676,aqua];
  const [x,z,w,d,h]=box;
  const abut=i===6?1:i===7?-1:0;
  faces(k,box,(f,len)=>{
    if(abut&&f.angle===abut*half)return;
    f.box(0,.47,.014,len-.14,.93,.028,trim,'metal');
    f.box(0,1.5,.012,len-.16,1.12,.024,0x314057,'glass');
    for(const s of [-1,1])f.box(s*(len*.5-.19),1.505,.019,.063,1.01,.038,steel,'metal');
    for(const y of [.28,.94,2.07])f.box(0,y,.025,len,.12,.05,ink,'metal');
    for(const s of [-1,1])f.box(s*(len/2-.085),h/2,.019,.12,h,.038,steel,'metal');
    const fasciaTop=h-.04, fasciaBot=Math.max(2.14,h-.34);
    f.box(0,(fasciaTop+fasciaBot)*.5,.09,len-.03,fasciaTop-fasciaBot,.18,trim,'metal');
    const side=Math.abs(f.angle)===half;
    const glowU=!side&&abut?(f.angle===0?-abut:abut)*.16:0;
    const glowW=side?len+.4:abut?len+.24:len+.56;
    glow.add(f.px(glowU,.24),h-.08,f.pz(glowU,.24),glowW,.076,.08,color,f.angle);
    const y=(h+1.77)*.5;
    const sales=!side;
    if(h>2.9&&(sales||i===-1)){
      signs.put(f,0,y,.054,len-.34,Math.min(.98,h-2.5),title,sub,'#'+color.toString(16),{panel:'#362649',diagram:i===-1});
    }else if(h>2.9){
      const slats=Math.floor(len/.165);
      for(let j=0;j<slats;j++)f.box((j+.5-slats/2)*.165,y,.021,.1,h-2.51,.04,trim,'metal');
      glow.add(f.px(0,.045),y,f.pz(0,.045),len*.46,.035,.024,color,f.angle);
    }
    // Recessed displays sit flush with the collision hull. Dark bands leave
    // quiet backgrounds behind the characters on either side of the counter.
    if(i===-1){
      for(let j=-10;j<=10;j++){
        const u=j*len/25, height=.08+.4*Math.cos(j*1.46)**2*(1-Math.abs(j)/14);
        glow.add(f.px(u,.045),1.38+height/2,f.pz(u,.045),.061,height,.018,j%4?0x48969e:0xcb6a8a,f.angle);
      }
    }else if(sales){
      const width=Math.min(len-.49,2.95);
      windowDisplay(atlas,f,kind,0,1.50,.038,width,.99);
      for(const s of [-1,1])f.box(s*(width+.03)/2,1.51,.026,.06,1.02,.047,steel,'metal');
      f.box(0,.955,.026,len-.19,.075,.052,steel,'metal');
    }else{
      if(h>2.9)counterBoard(atlas,f,kind,len);
      else signs.put(f,0,1.55,.036,len-.41,.78,title,sub,'#'+color.toString(16),{panel:'#334158'});
      for(const s of [-1,1])glow.add(f.px(s*(len*.5-.25),.043),1.53,f.pz(s*(len*.5-.25),.043),.038,.73,.019,color,f.angle);
    }
    glow.add(f.px(0,.052),1.99,f.pz(0,.052),len-.36,.026,.023,0xdaaa92,f.angle);
    for(const s of [-1,1])for(let j=0;j<4;j++)f.box(s*(len*.5-.48),.46+j*.066,.034,.44,.028,.03,ink,'metal');
  });
  k.box(x-abut*.1,h-.06,z,w+(abut?.2:.4),.16,d+.4,ink,'metal');
}

function cargo(k,glow,box,jump,index){
  const [x,z,w,d,h]=box;
  const cold=index%3===0||index===7;
  const paint=jump?0x617991:cold?0x5ba2ac:x<0?0xbb6a58:0x686ca5;
  const stripe=jump?0xf6c65b:cold?0xaee6da:0xf4b17f;
  k.box(x,h-.042,z,w+.024,.112,d+.024,jump?steel:paint,'metal');
  const ribs=Math.floor(w/.27);
  for(let i=0;i<ribs;i++)k.box(x+((i+.5)/ribs-.5)*(w-.17),h+.02,z,.047,.012,d-.18,jump?ink:steel,'metal');
  faces(k,box,(f,len,top,long)=>{
    f.box(0,h*.48,.009,len-.17,h*.88,.018,paint,'metal');
    for(const s of [-1,1])f.box(s*(len/2-.105),h/2,.019,.14,h,.038,ink,'metal');
    if(jump){
      for(const s of [-1,1])f.tilt(s*.16,h*.46,.027,.39,.072,.035,stripe,'metal',0,-s*.55);
      f.box(0,h*.77,.014,len-.36,.073,.028,stripe,'metal');
      glow.add(f.px(0,.031),h-.06,f.pz(0,.031),len-.21,.052,.062,mango,f.angle);
      return;
    }
    // Chilled delivery bins and stacked flight cases have different hardware.
    const rows=h>2?2:1;
    for(let i=0;i<rows;i++){
      const dh=h/rows, mid=(i+.5)*dh;
      f.box(0,mid+dh*.38,.014,len-.26,.08,.028,stripe,'metal');
      if(rows>1&&i===0)f.box(0,dh,.019,len-.16,.068,.038,ink,'metal');
      for(const s of [-1,1]){
        const latch=s*len*.30;
        f.box(latch,mid,.017,cold?.14:.071,dh*.77,.034,cold?steel:ink,'metal');
        f.box(latch,mid+.16,.026,.19,.15,.03,steel,'metal');
      }
      if(cold&&long){
        for(let j=-2;j<=2;j++)f.box(0,mid+.084*j,.013,len*.32,.035,.026,ink,'metal');
      }else{
        f.box(0,mid,.015,.61,.22,.03,ink,'metal');
        f.box(0,mid+.04,.023,.43,.055,.03,steel,'metal');
      }
    }
  });
}


function lanterns(k,glow){
  const shades=coloredBoxes(k.world,'Arc Market / silk',1.68,new T.SphereGeometry(.5,12,8));
  for(const s of [-1,1]){
    // Catenary-like runs over the back streets, above all reachable heads.
    const position=t=>[t*10,6.9+1.4*t*t,s*(10.7+t*.6)];
    for(const t of [-1,1])k.box(t*10,7.27,s*(10.7+t*.6),.127,2.3,.127,steel,'metal');
    for(let i=-8;i<8;i++){
      const [x,y,z]=position(i/8);
      k.rod(x,y,z,...position((i+1)/8),.026,ink,'metal');
      if(i%2===0)continue;
      k.cyl(x,y-.39,z,.12,.12,.73,ink,'metal',10);
      shades.add(x,y-.37,z,.44,.6,.44,i%3?0xff9560:0xff4168);
      for(let j=-2;j<=2;j++){
        const r=.228*Math.sqrt(1-(j*.32)**2);
        k.cyl(x,y-.37+j*.096,z,r,r,.009,0x97385c,'metal',12);
      }
      glow.add(x,y-.839,z,.055,.19,.055,mango);
    }
  }
  return shades.flush();
}

export function dressMarket(k,{shops,booth,stalls,landings,freight}){
  const glow=coloredBoxes(k.world,'Arc Market / light strips',1.45);
  const atlas=coverAtlas(k,'Arc Market / shop windows',{light:.45,roughness:.44});
  const signs=signPainter(k.world,k.paintTexture),display=displays(k);
  const stats=k.withArt('skyline',()=>skyline(k));
  k.withArt('paving',()=>deck(k,glow,atlas));
  shops.forEach((box,i)=>k.withArt('front-'+i,()=>store(k,glow,signs,display,atlas,box,i)));
  stalls.forEach((box,i)=>k.withArt('stand-'+i,()=>kiosk(k,glow,signs,atlas,box,i)));
  for(const list of [landings,freight])list.forEach((box,i)=>k.withArt((list===landings?'step-':'freight-')+i,()=>cargo(k,glow,box,list===landings,i)));
  k.withArt('radio-disc',()=>{
    kiosk(k,glow,signs,atlas,booth,-1);
    for(const x of [-1.36,1.36])k.box(x,4.94,0,.23,1.5,.28,steel,'metal');
    const shell=new T.CylinderGeometry(3.19,3.19,.42,72);
    k.mesh(shell,0,7.45,0,1,1,1,half,0,0,ink,'metal');
    shell.dispose();
    display.record();
  });
  stats.push(k.withArt('lanterns',()=>lanterns(k,glow)));
  for(const [x,z,color] of [[0,2.1,aqua],[0,-2.1,pink],[-5,10,0xff4278],[6,10,0x38bdff],[-6,-5,0xff7648],[6,-4,aqua]]){
    const light=new T.PointLight(color,56,10,2);
    light.position.set(x,3.42,z);k.world.add(light);
  }
  const total=display.stats();
  for(const s of [...stats,atlas.flush(),signs.flush(),glow.flush()]){
    total.batches+=s.batches;
    total.triangles+=s.triangles;
  }
  return total;
}
