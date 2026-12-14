import * as T from 'three';

// Bake dirt running off actual window sills into one small single-channel tile
// per facade plane. No decals, external textures, or extra scene draws.
const W=192,H=96;
const key=(nx,nz,x,z)=>`${Math.round(nx*100)},${Math.round(nz*100)},${Math.round((nx*x+nz*z)*8)}`;
export function rainMarks(){
  const planes=new Map();
  function sill(x,y,z,angle,width){
    const nx=Math.sin(angle),nz=Math.cos(angle),id=key(nx,nz,x,z),u=x*nz-z*nx;
    let p=planes.get(id);
    if(!p)planes.set(id,p={index:planes.size+1,sills:[],lo:Infinity,hi:-Infinity,top:0});
    p.sills.push({u,y,width});p.lo=Math.min(p.lo,u-width-1);p.hi=Math.max(p.hi,u+width+1);p.top=Math.max(p.top,y+1);
  }
  function bake(){
    const cols=Math.ceil(Math.sqrt(planes.size+1)), rows=Math.ceil((planes.size+1)/cols);
    const stride=cols*W, bytes=new Uint8Array(stride*H*rows);
    for(const p of planes.values()){
      const offset=(p.index%cols)*W+Math.floor(p.index/cols)*H*stride, du=(p.hi-p.lo)/W,dy=p.top/H;
      for(const {u,y,width} of p.sills){
        const seed=Math.sin(u*7.03+y*2.3), length=.54+(.5+.5*seed)*.86;
        for(let iy=Math.max(4,Math.floor((y-length)/dy));iy<Math.min(H-4,Math.ceil(y/dy));iy++){
          const down=(y-(iy+.5)*dy)/length;if(down<0||down>1)continue;
          const fadeY=Math.min(1,Math.min(iy-3,H-4-iy)*.5);
          for(let ix=Math.max(4,Math.floor((u-width-p.lo)/du));ix<Math.min(W-4,Math.ceil((u+width-p.lo)/du));ix++){
            const x=((ix+.5)*du+p.lo-u)/width, bank=x>0?1:-1;
            const reach=.72+.23*bank*seed, spread=.043+.035*down;
            const v=(x-bank*(.40+.026*Math.sin(down*7+seed*5)))/spread;
            const bead=Math.exp(-v*v)*Math.max(0,1-down/reach);
            const lip=Math.exp(-3.5*x*x)*Math.exp(-down*8);
            const fade=fadeY*Math.min(1,Math.min(ix-3,W-4-ix)*.5);
            const i=offset+iy*stride+ix;bytes[i]=Math.max(bytes[i],Math.round(218*fade*Math.min(1,.80*bead+.46*lip)));
          }
        }
      }
    }
    const texture=new T.DataTexture(bytes,stride,H*rows,T.RedFormat);
    texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
    texture.generateMipmaps=true;texture.anisotropy=16;texture.unpackAlignment=1;texture.needsUpdate=true;
    function attribute(pos,norm){
      const out=new Float32Array(pos.count*3);
      for(let i=0;i<pos.count;i++){
        if(Math.abs(norm.getY(i))>.02)continue;
        const nx=norm.getX(i),nz=norm.getZ(i),x=pos.getX(i),z=pos.getZ(i),p=planes.get(key(nx,nz,x,z));
        if(!p)continue;
        out[i*3]=(x*nz-z*nx-p.lo)/(p.hi-p.lo);out[i*3+1]=pos.getY(i)/p.top;out[i*3+2]=p.index;
      }
      return new T.BufferAttribute(out,3);
    }
    return {texture,grid:new T.Vector2(cols,rows),attribute};
  }
  return {sill,bake};
}
