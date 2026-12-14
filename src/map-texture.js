import * as T from 'three';

// The drawing callback is purely cosmetic. Headless map builds can supply a
// painter that returns null without invoking it; all placement code still runs.
export function paintMapTexture(width,height,draw,{anisotropy=8,repeat=false}={}) {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d'));
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;
  texture.anisotropy=anisotropy;
  if(repeat)texture.wrapS=texture.wrapT=T.RepeatWrapping;
  return texture;
}
