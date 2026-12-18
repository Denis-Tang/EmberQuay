import * as T from 'three';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';
import {paintMapTexture} from './map-texture.js';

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
