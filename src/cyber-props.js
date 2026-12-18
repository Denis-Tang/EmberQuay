import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';
import {paintMapTexture} from './map-texture.js';

export const ink={frame:0x485860,edge:0x829499,recess:0x3c4854,white:0xa9b6b5,
  amber:0xffc676, mint:0x79e6da, rose:0xf4a8b1, depot:0x927252, market:0x885965, transit:0x517b80};
const PI=Math.PI, half=PI*.5;
const cube=new T.BoxGeometry();

// Window lights and tube cores are grouped separately from the opaque, shadowed shells.
export function coloredBoxes(root,name,energy=1,geometry=cube){
  const boxes=[], art=artCatalogFor(root), instances=art?[]:null;
  const elements=geometry.index?.count??geometry.getAttribute('position').count;
  return {
    add(x,y,z,w,h,d,c,yaw=0){
      if(art)instances.push(art.record('instance',{
        instanceId:boxes.length,first:boxes.length,count:1,geometryFirst:0,geometryCount:elements,material:name,materialSlot:0,
      }));
      boxes.push([x,y,z,w,h,d,c,yaw]);
    },
    flush(){
      const material=new T.MeshBasicMaterial({color:0xffffff});
      const mesh=new T.InstancedMesh(geometry,material,boxes.length), matrix=new T.Matrix4();
      const at=new T.Vector3(), scale=new T.Vector3(), rotation=new T.Quaternion(), up=new T.Vector3(0,1,0), paint=new T.Color();
      boxes.forEach(([x,y,z,w,h,d,c,yaw],i)=>{
        mesh.setMatrixAt(i,matrix.compose(at.set(x,y,z),rotation.setFromAxisAngle(up,yaw),scale.set(w,h,d)));
        mesh.setColorAt(i,paint.set(c).multiplyScalar(energy));
      });
      mesh.name=name;
      if(art)mesh.userData.artAuditInstances=instances;
      mesh.computeBoundingSphere();root.add(mesh);
      return {batches:1,triangles:boxes.length*elements/3};
    },
  };
}

// Locally painted signs: a single shared atlas/draw call, no downloads or webfonts.
export function signPainter(root,paintTexture=paintMapTexture){
  const specs=[], surfaces=[], art=artCatalogFor(root);
  const name='Night Tide / painted wayfinding atlas',cols=4,tw=512,th=160;
  return {
    put(f,u,y,v,w,h,title,sub,tint,{arrow='',panel='#253846',diagram=false}={}){
      const aspect=Math.round(w/h*8)/8, key=JSON.stringify([title,sub,tint,arrow,panel,aspect,diagram]);
      let index=specs.findIndex(s=>s.key===key);
      if(index<0){
        index=specs.length;
        const spec={key,title,sub,tint,arrow,panel,aspect,diagram};
        if(art)spec.design=art.record('sign-design',{
          atlasIndex:index,rect:{x:index%cols*tw,y:Math.floor(index/cols)*th,width:tw,height:th},
          title,sub,tint,arrow,panel,aspect,diagram,
        },{unscoped:true}); // A shared tile has classified placements, not its own region.
        specs.push(spec);
      }
      const surface={f,u,y,v,w,h,index};
      if(art)surface.range=art.record('sign',{
        first:surfaces.length*6,count:6,firstVertex:surfaces.length*4,vertexCount:4,
        designId:specs[index].design.id,material:name,materialSlot:0,
      });
      surfaces.push(surface);
    },
    flush(){
      const rows=Math.ceil(specs.length/cols),width=cols*tw,height=2**Math.ceil(Math.log2(rows*th));
      const texture=paintTexture(width,height,ctx=>specs.forEach(({title,sub,tint,arrow,panel,aspect,diagram},i)=>{
        ctx.save();ctx.translate(i%cols*tw,Math.floor(i/cols)*th);
        ctx.fillStyle=panel;ctx.fillRect(0,0,tw,th);
        // Brushed face, edge lighting and a recessed lower lip stay in the
        // wayfinding atlas. Leave the title and route diagram unobstructed.
        ctx.fillStyle='#ffffff08';
        for(let y=10;y<th-10;y+=4)ctx.fillRect(15,y,tw-25,1);
        ctx.fillStyle='#ffffff22';ctx.fillRect(8,8,tw-16,3);
        ctx.fillStyle='#00000055';ctx.fillRect(8,th-13,tw-16,5);
        ctx.globalAlpha=.55;ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.strokeRect(7,7,tw-14,th-14);ctx.globalAlpha=1;
        ctx.fillStyle=tint;ctx.fillRect(7,7,7,th-14);ctx.fillRect(25,122,32,4);
        for(let j=0;j<5;j++)ctx.fillRect(tw-30-j*11,16,7,3);
        const r=random(840+i);
        for(let j=0;j<100;j++){
          ctx.fillStyle=j%2?'#ffffff0c':'#00000016';ctx.fillRect(15+r()*476,9+r()*140,.5+r()*7,1+r()*2);
        }
        const letterWidth=T.MathUtils.clamp(tw/th/aspect,.31,3.6);
        const line=(text,x,y,max)=>{
          ctx.save();ctx.translate(x,y);ctx.scale(letterWidth,1);ctx.fillText(text,0,0,max/letterWidth);ctx.restore();
        };
        if(diagram){
          for(const [y,color,points] of [[50,'#eabb80',[[249,50],[302,50],[348,85],[488,85]]],[85,'#a6e6d8',[[249,85],[488,85]]],[121,'#efadba',[[249,121],[302,121],[348,85],[488,85]]]]){
            ctx.strokeStyle=color;ctx.lineWidth=3;ctx.beginPath();points.forEach(([x,p],j)=>j?ctx.lineTo(x,p):ctx.moveTo(x,p));ctx.stroke();
            ctx.fillStyle=color;ctx.beginPath();ctx.arc(249,y,6,0,PI*2);ctx.fill();
          }
          for(const x of [348,405,486]){ctx.fillStyle='#294456';ctx.strokeStyle='#d9ece5';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,85,6,0,PI*2);ctx.fill();ctx.stroke();}
        }
        ctx.fillStyle='#f3f0dc';ctx.textBaseline='alphabetic';ctx.font='700 61px "Bahnschrift", "Microsoft YaHei", "Segoe UI", sans-serif';
        line(title,25,82,diagram?210:arrow?392:462);
        ctx.fillStyle=tint;ctx.font='600 27px "Bahnschrift", "Microsoft YaHei", "Segoe UI", sans-serif';line(sub,66,130,diagram?168:415);
        if(arrow){
          ctx.save();ctx.translate(455,58);ctx.rotate(arrow==='left'?PI:arrow==='up'?-half:0);
          ctx.beginPath();ctx.moveTo(-23,-5);ctx.lineTo(5,-5);ctx.lineTo(5,-18);ctx.lineTo(25,0);ctx.lineTo(5,18);
          ctx.lineTo(5,5);ctx.lineTo(-23,5);ctx.closePath();ctx.fill();ctx.restore();
        }
        ctx.restore();
      }),{anisotropy:4});
      const p=[],uv=[],ids=[];
      for(const {f,u,y,v,w,h,index} of surfaces){
        const bx=(index%cols)*tw,by=Math.floor(index/cols)*th,s=p.length/3;
        for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
          const x=u+a*w*.5;p.push(f.px(x,v),y+b*h*.5,f.pz(x,v));
          uv.push((bx+(a<0?1:tw-1))/width,1-(by+(b>0?1:th-1))/height);
        }
        ids.push(s,s+1,s+2,s,s+2,s+3);
      }
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(ids);
      const obj=new T.Mesh(geometry,new T.MeshBasicMaterial({map:texture,color:0xe2e3e4}));
      obj.name=name;
      if(art){
        obj.userData.artAuditRanges=surfaces.map(s=>s.range);
        // Pixel rectangles use canvas coordinates (top-left origin); the mesh
        // UVs inset one pixel on each edge of the tile.
        obj.userData.artAuditDesigns=specs.map(s=>s.design);
      }
      root.add(obj);
      return {batches:1,triangles:ids.length/3};
    },
  };
}

export function casework(k,x,z,w,d,h,color,label,signs){
  k.box(x,h*.49,z,w-.06,h*.96,d-.06,0x485358,'metal');
  k.box(x,.075,z,w,.15,d,0x576469,'metal');
  k.box(x,h-.064,z,w-.018,.128,d-.018,color,'metal');
  for(const [angle,len,depth] of [[0,w,d],[PI,w,d],[half,d,w],[-half,d,w]]){
    const f=frontage(k,x,z,angle), front=depth*.5;
    f.box(0,h*.5+.0125,front-.025,len-.305,h-.295,.018,color,'metal');
    for(const u of [-len*.5+.090,len*.5-.090]){
      f.box(u,h*.5,front-.005,.14,h-.035,.030,ink.edge,'metal');
      for(const y of [.11,h-.095])f.cyl(u,y,front+.004,.024,.025,.026,0x3f4a50,'metal',6);
    }
    const louverH=h*.30, louverY=Math.max(h*.355,.165+louverH*.5);
    for(let u=-len*.5+.20;u<len*.5-.16;u+=.162)f.box(u,louverY,front-.010,.034,louverH,.020,0x677578,'metal');
    f.box(0,h*.7,front+.006,len-.11,.046,.032,0xa8ada0,'metal');
    if(label&&angle===0){
      f.box(len*.23,h*.49,front+.020,.44,.17,.036,ink.frame,'metal');
      signs.put(f,len*.23,h*.49,front+.050,.425,.153,label,'TIDE SERVICE','#f1cc8b');
    }
  }
  for(const s of [-1,1])k.box(x+s*w*.32,h+.006,z,.062,.012,d*.88,0x778486,'metal');
  k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h,0,'metal');
}

export function cargo(k,x,z,w,d,h,color,serial,signs){
  k.box(x,h*.50,z,w-.14,h-.06,d-.14,color,'metal');
  // Four corner posts placed once so adjacent walls never double-draw or Z-fight at corners or roofline.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    k.box(x+sx*(w*.5-.085),h*.5,z+sz*(d*.5-.085),.17,h,.17,ink.frame,'metal');
  }
  for(const [a,len,depth] of [[0,w,d],[PI,w,d],[half,d,w],[-half,d,w]]){
    const f=frontage(k,x,z,a), v=depth*.5;
    for(const y of [.125,h-.125])f.box(0,y,v-.06,len-.34,.22,.10,0x5c6970,'metal');
    for(const u of [-len*.5+.085,len*.5-.085]){
      for(const y of [.15,h-.15])f.box(u,y,v+.006,.127,.104,.019,ink.edge,'metal');
    }
    const gates=len<depth;
    if(gates){
      f.box(0,h*.5,v-.04,len-.37,h-.53,.059,color,'metal');
      f.box(0,h*.5,v-.001,.037,h-.49,.034,ink.recess,'metal');
      for(const u of [-len*.30,-len*.13,len*.13,len*.30]){
        f.rod(u,.22,v+.034,u,h-.20,v+.034,.028,ink.edge,'metal',8);
        for(const y of [.37,h*.50,h-.36])f.box(u,y,v+.035,.12,.075,.070,0x617277,'metal');
      }
    }else{
      for(let u=-len*.5+.3;u<len*.5-.18;u+=.235)f.box(u,h*.51,v-.03,.105,h-.43,.092,color,'metal');
      f.box(-len*.21,h*.66,v+.048,len*.37,.42,.064,0x384a51,'metal');
      signs.put(f,-len*.21,h*.66,v+.091,len*.355,.385,serial,'TIDAL FREIGHT  /  NT','#edd496');
    }
  }
  k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h);
}

export function shutters(f,u,width,height,coat){
  f.box(u,height*.5,.068,width+.34,height+.07,.135,ink.frame,'metal');
  f.box(u,height*.5,.149,width,height,.065,coat,'metal');
  for(let y=.09;y<height-.24;y+=.127)f.box(u,y,.186,width-.05,.023,.025,0x67717c,'metal');
  f.box(u,height-.10,.202,width+.04,.23,.135,ink.edge,'metal');
}

export function storefront(k,glow,signs,x,z,yaw,style,seed){
  const [title,sub,cover,light,tint,food,form]=style, f=frontage(k,x,z,yaw), r=random(seed);
  const kelp=form==='soup', buns=form==='bakery', tea=form==='tea';
  const w=kelp?4.44:buns?2.94:tea?3.41:3.77, height=kelp?2.93:buns?2.73:tea?3.14:2.82;
  const counter=buns?.86:tea?1.015:.94, fascia=buns?0x817382:tea?0x617e79:kelp?0x755b63:0x625f78;
  const back=tea?0x5e6a6d:buns?0x806770:0x69626a;
  const tube=(u,y,v,a,b,c,co=light)=>glow.add(f.px(u,v),y,f.pz(u,v),a,b,c,co,yaw);
  const sign=(u,y,v,a,b,title,sub,panel='#443644')=>{
    f.box(u,y,v-.004,a+.09,b+.08,.074,ink.frame,'metal');signs.put(f,u,y,v+.044,a,b,title,sub,tint,{panel});
  };
  const hull=(u0,u1,v0,v1,top,bottom=0)=>{
    const [xa,xb]=[f.px(u0,v0),f.px(u1,v1)], [za,zb]=[f.pz(u0,v0),f.pz(u1,v1)];
    k.block(Math.min(xa,xb),Math.max(xa,xb),Math.min(za,zb),Math.max(za,zb),top,bottom);
  };
  f.box(0,height*.456,-.34,w,height*.915,.16,back,'metal');
  f.box(0,.18,.17,w+.06,.36,.89,fascia,'metal');
  f.box(0,counter*.53,.38,w-.12,counter*.87,.275,fascia,buns?'wood':'metal');
  f.box(0,counter,.32,w+.015,.099,.61,buns?0xa28a79:tea?0x8e9b8e:0xadb2a6,buns?'wood':'metal');
  for(const u of [-w*.475,w*.475]){
    f.box(u,height*.48,-.294,.13,height*.96,.16,ink.frame,'metal');
    f.box(u,height*.484,.284,.102,height*.968,.103,ink.frame,'metal');
    f.rod(u,height-.21,-.26,u,height-.44,.97,.027,0x849290,'metal');
  }
  if(kelp){
    // Salt-stained service cabin, deep canopy frame, inset glazed soup pots.
    f.box(0,2.88,.13,w+.25,.27,1.26,cover,'metal');
    f.tilt(0,2.70,.79,w+.15,.12,.97,0xa37176,'metal',.28);
    f.box(0,2.56,1.25,w+.18,.121,.092,0xa99393,'metal');
    f.box(0,2.50,1.257,w-.16,.031,.044,ink.frame,'metal');tube(0,2.484,1.25,w-.42,.022,.054,0xffcb9e);
    sign(-.35,2.93,.78,3.72,.49,title,sub,'#64444d');
    for(let j=-1;j<=1;j++){
      f.box(j*1.38,.519,.543,1.23,.54,.069,0x886f76,'metal');
      f.box(j*1.38,.519,.581,1.14,.46,.017,j===0?0x9d7680:0x956f77,'metal');
    }
    for(let i=0;i<3;i++){
      const u=-1.45+i*.61, a=.18+i*.043;
      f.cyl(u,1.065,.35,a+.024,a-.017,.21,0x79888c,'metal',16);
      f.cyl(u,1.178,.35,a+.044,a+.028,.048,0xa1adab,'metal',16);
      f.cyl(u,1.217,.35,.047,.053,.047,0x67696a,'metal',8);
      f.rod(u-.10,1.27,.19,u+.16,1.41,.04,.017,0x939d9a,'metal',8);
    }
    f.box(1.33,1.215,.18,1.15,.056,.424,0x8a8988,'metal');
    for(let i=0;i<9;i++){
      const u=1.1+(i%3)*.20, y=1.27+Math.floor(i/3)*.046;
      f.cyl(u,y,.15,.124,.074,.06,0x9caaa5,'metal',12);
    }
    sign(1.16,1.87,-.14,1.42,.68,food,'NO. 07  /  HOT COUNTER');
    // The night cook leaves ladles, condiments and a hand towel at the pass.
    f.rod(-1.65,2.16,-.11,-.38,2.16,-.11,.021,0xbdb8a5,'metal',8);
    for(let i=0;i<4;i++){const u=-1.5+i*.25;f.rod(u,2.14,-.087,u-.036,1.82+i%2*.08,-.069,.013,0xb2aea0,'metal',6);f.ball(u-.036,1.79+i%2*.08,-.059,.057,.070,.028,0x9eaaa2,'metal',1);}
    for(let i=0;i<3;i++){const u=.25+i*.125;f.cyl(u,1.10,.34,.041,.045,.18,[0x995a42,0x974149,0xb69873][i],'glass',10);f.cyl(u,1.20,.34,.022,.030,.041,0xd2b19a,'metal',8);}
    for(let i=0;i<4;i++)f.tilt(-1.69+i*.074,.835,.627+(i%2)*.012,.068,.32+(i%2)*.04,.035,i%2?0x92a1a2:0x6c8e92,'fabric',.01,.035);
  }else if(buns){
    // A little bakery beneath a high ridge and five split noren cloth panels.
    for(const s of [-1,1])f.tilt(s*w*.246,2.91,.12,w*.56,.084,1.50,s<0?0xa87a64:0x9f6b6d,'fabric',0,-s*.36);
    f.rod(-w*.51,2.54,.91,w*.51,2.54,.91,.036,0xa59480,'wood',8);
    for(let i=0;i<5;i++){
      const u=(i-2)*w/5;
      for(let j=0;j<5;j++)f.tilt(u+(j-2)*.106,2.285-.025*Math.cos((j+i)*2),.927+.031*(j%2),.113,.49+(i%2)*.094,.037,i%2?0x9d747e:0xb28a80,'fabric',0,.023*Math.sin(i+j));
      tube(u,2.447,.808,.31,.029,.049,0xf7d09a);
      // The dyed split curtain has a little printed seed crest on each panel.
      f.ball(u,2.30,.986,.056,.069,.008,0xd2ae8c,'fabric',1);f.tilt(u+.036,2.36,.987,.021,.076,.012,0xb9a47d,'fabric',0,-.62);
    }
    sign(-.99,2.816,.98,1.48,.38,title,'MADE AFTER DARK','#63463c');
    sign(.78,1.76,-.141,.94,.56,food,'FRESH BATCH');
    for(let i=0;i<13;i++)f.box((i-6)*.213,.498,.53,.132,.547,.052,i%3===0?0xab8d82:0x887680,'wood');
    for(let j=0;j<3;j++){
      const u=-.83+.57*j;
      for(let i=0;i<j+2;i++){
        f.cyl(u,.977+i*.09,.40,.189,.184,.081,i%2?0xa28d70:0xb69a71,'wood',14);
        f.cyl(u,1.013+i*.09,.40,.192,.194,.025,0xaa956e,'wood',14);
      }
      f.cyl(u,1.04+(j+1)*.091,.40,.092,.189,.051,0xb99b6c,'wood',14);
    }
    for(let i=0;i<10;i++)f.ball(.74+(i%3)*.13,.962+r()*.03,.22+Math.floor(i/3)*.105,.062,.038,.050,i%3?0xd6ad77:0xe2b982,'leaf',1);
  }else if(tea){
    // Taller asymmetrical roof, oversailing teal canvas and a wall of tea canisters.
    f.box(-w*.10,2.92,.068,w*.85,.24,1.06,0x5c7375,'metal');
    f.box(w*.424,2.98,-.03,.36,.68,.60,0x829192,'metal');
    venetians(f,w*.424,3.1,.295,.49,.40,0x9ba59f);
    for(let i=0;i<6;i++){
      const u=(i-2.5)*w/6;
      f.tilt(u,2.61-.041*i,.72,w*.171,.056,.961,i%3?0x718481:0xa59a72,'fabric',.24);
      f.box(u,2.49-.041*i,1.19,w*.162,.168,.056,i%3?0x7e8f89:0xb2a178,'fabric');
    }
    sign(-.65,2.97,.645,1.90,.46,title,'TEA  /  LEFT OPEN','#3e5453');
    sign(1.11,1.88,.35,.81,.794,food,'COLD BREW','#465a58');
    for(const y of [1.30,1.68,2.05]){
      f.box(-.63,y,-.02,1.83,.053,.417,0x9a8d79,'wood');
      for(let i=0;i<5;i++){
        const u=-1.34+i*.338, a=.075+r()*.033;
        f.cyl(u,y+.13,-.024,a*.87,a,.156+r()*.071,[0xa5936a,0xb39e67,0x869179,0x837f71][i%4],'metal',10);
        f.cyl(u,y+.237,-.024,a,a*.89,.028,0xb1a181,'wood',10);
      }
    }
    for(let i=0;i<4;i++){
      const u=.61+i*.195;
      f.cyl(u,1.16,.36,.075,.076,.26,0x738b79,'glass',12);
      f.cyl(u,1.304,.36,.045,.046,.035,0xb5a886,'metal',8);
    }
    for(let i=0;i<6;i++)f.box((i-2.5)*.52,.51,.545,.433,.61,.06,i%2?0x718981:0x80918a,'metal');
    tube(-.54,2.466,.462,1.87,.025,.047,0xffdfb4);
    for(let i=0;i<5;i++){const u=.47+i*.17;f.rod(u,2.56,-.06,u+.02,2.37,-.04,.009,0xab956e,'wood',5);for(const a of [-1,1])f.ball(u+a*.028,2.34+i%2*.035,-.06,.047,.092,.031,i%2?0x6b8062:0x758763,'leaf',1);}
  }else{
    for(let i=0;i<6;i++)f.tilt((i-2.5)*w/6,2.72,.54,w/6,.08,1.19,i%2?cover:0x986b79,'fabric',.15);
    sign(0,2.91,.32,w*.66,.45,title,sub);
    sign(.61,1.72,-.145,1.32,.50,food,'LATE WINDOW');
    for(const s of [-1,1]){
      const u=s*w*.41;
      f.ball(u,2.14,.65,.159,.255,.154,0xb68b72,'fabric',2);
      f.cyl(u,2.34,.65,.09,.11,.10,ink.frame,'metal',8);
      f.cyl(u,1.93,.65,.093,.09,.064,ink.frame,'metal',8);
      tube(u,2.11,.805,.067,.215,.012,0xf2b691);
    }
    for(let i=0;i<6;i++){
      const u=-1.33+i*.29;
      f.cyl(u,1.021,.38,.146,.078,.072,0xa19b91,'metal',12);
      f.rod(u-.092,1.087,.48,u+.16,1.24,.23,.010,0xb7956a,'wood');
    }
    for(let i=0;i<8;i++)f.box((i-3.5)*.426,.51,.55,.386,.42,.053,0x79697d,'wood');
  }
  const openX=w*.438;
  sign(openX,1.315,.423,.267,.38,'OPEN','营业中');
  tube(openX,1.55,.475,.121,.028,.024,0xd8d4a8);
  hull(-w*.5,w*.5,-.42,.63,height);
  hull(-w*.53,w*.53,.63,kelp?1.30:tea?1.22:.99,height,kelp?2.50:buns?2.00:tea?2.23:2.00);
}

export function venetians(f,u,y,v,w,h,shade=0x61717a){
  f.box(u,y,v,w,h,.101,ink.frame,'metal');
  for(let a=-h*.38;a<h*.44;a+=.131)f.box(u,y+a,v+.059,w-.106,.043,.05,shade,'metal');
}

export function lamp(k,glow,x,z,yaw,collides=true){
  const f=frontage(k,x,z,yaw);
  f.box(0,.06,0,.38,.12,.38,ink.frame,'metal');
  f.rod(0,.04,0,0,4.24,0,.053,0x64757e,'metal',8);
  f.rod(0,3.78,0,.09,4.13,.65,.034,0x64757e,'metal');
  f.box(.09,4.14,.69,.23,.124,.71,ink.frame,'metal');
  glow.add(f.px(.09,.70),4.066,f.pz(.09,.70),.178,.023,.596,0xffe9bc,yaw);
  if(collides)k.block(x-.15,x+.15,z-.15,z+.15,4.15);
}
