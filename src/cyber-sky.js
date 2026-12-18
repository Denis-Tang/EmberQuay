import * as T from 'three';

// Spill lights shape faces and footpaths. The environment supplies only a
// cold fill so a recess stays dark a few metres behind its luminous edge.
export const cityLight = {
  arcade: {
    fog:0x485996, density:.021, direction:[-.33,.85,-.35],
    sun:[0xa4ceff,1.34], hemi:[0x9dcbff,0x7482b7,1.07], bounce:[0xfa70be,.35],
    sky:[0x17254d,0x8a5588,0x14182a], reflection:0x438cef,
  },
  cyber: {
    fog:0x698388, near:12, far:68, direction:[-.42,.78,-.36],
    sun:[0xffb762,3.6], hemi:[0x9bdaed,0x557285,1.23], bounce:[0x6ecae7,.38],
    sky:[0x2c4552,0xffaf44,0x152634], reflection:0x58c1ce,
  },
};

// The panorama lights the city and the separate first-person pass.
// Keep the softbox strips below the horizon: metal picks up crisp station colors
// without putting a bright billboard behind an opponent's head.
export function createCyberSky(scene, district) {
  const w=2048,h=1024,data=new Uint16Array(w*h*4), half=T.DataUtils.toHalfFloat;
  const ONE=half(1);
  const air=cityLight[district], gate=district==='cyber';
  const [zenith,horizon,night]=air.sky.map(c=>new T.Color(c));
  const reflected=new T.Color(air.reflection), rose=new T.Color(gate?0xffac51:0xff436f), amber=new T.Color(0xffb874);
  const zr=zenith.r,zg=zenith.g,zb=zenith.b;
  const hr=horizon.r,hg=horizon.g,hb=horizon.b;
  const nr=night.r,ng=night.g,nb=night.b;
  const rr=reflected.r,rg=reflected.g,rb=reflected.b;
  const sr=rose.r,sg=rose.g,sb=rose.b;
  const ar=amber.r,ag=amber.g,ab=amber.b;

  // Precompute azimuth-dependent terms once per column so 2048x1024 builds in milliseconds.
  const aArr=new Float32Array(w), sinA2=new Float32Array(w), a4=new Float32Array(w), a2=new Float32Array(w);
  const roseAz=new Float32Array(w), cyanAz=new Float32Array(w), warmAz=new Float32Array(w);
  const streakAz=new Float32Array(w), streakFineAz=new Float32Array(w), streakCyan=new Uint8Array(w);
  const cityMask=new Float32Array(w), sunBearing=new Float32Array(w);
  const sun=new T.Vector3(...air.direction).normalize(), bearing=Math.PI+Math.atan2(sun.z,sun.x);
  for(let x=0;x<w;x++){
    const a=x/w*2*Math.PI;
    sunBearing[x]=Math.cos(a-bearing)*Math.hypot(sun.x,sun.z);
    aArr[x]=a; a4[x]=a*4; a2[x]=a*2; sinA2[x]=.42*Math.sin(a*2);
    roseAz[x]=.095*Math.pow(.5+.5*Math.cos(a-.52),5);
    cyanAz[x]=.044*Math.pow(.5+.5*Math.cos(a+2.18),7);
    warmAz[x]=.028*Math.pow(.5+.5*Math.cos(a-2.05),9);
    streakAz[x]=Math.pow(Math.max(0,Math.cos(a*9+1.1*Math.sin(3*a))),19);
    streakFineAz[x]=Math.pow(Math.max(0,Math.cos(a*23-.7*Math.sin(5*a))),28);
    streakCyan[x]=Math.cos(a*3)>0?1:0;
    // Crisp distant megastructure skyline silhouette modulation along low horizon.
    const t1=Math.sin(a*19)+.6*Math.cos(a*37+1.1)+.35*Math.sin(a*73-.4);
    cityMask[x]=Math.max(0,Math.min(1,.018+.028*Math.max(0,t1)));
  }

  for(let y=0;y<h;y++){
    const elev=(y+.5)/h*Math.PI-Math.PI/2, v=Math.sin(elev);
    const rowOff=y*w;
    if(v>=0){
      const mixT=1-Math.exp(-(gate?2.15:5.9)*v), invT=1-mixT;
      const baseR=hr*invT+zr*mixT, baseG=hg*invT+zg*mixT, baseB=hb*invT+zb*mixT;
      const cloudEnv=Math.exp(-Math.pow((v-.25)/.21,2));
      const wispEnv=Math.exp(-Math.pow((v-.16)/.11,2));
      const roseV=Math.exp(-v*5), cyanV=Math.exp(-v*8), warmV=Math.exp(-v*11);
      const hazeBand=Math.exp(-Math.pow((v-.028)/.034,2))*.12;
      const v8=v*8, v24=v*24, v52=v*52, horizontal=Math.cos(elev);
      for(let x=0;x<w;x++){
        const bank=Math.sin(a4[x]+v8+sinA2[x])*Math.cos(v24-a2[x]);
        const wisp=Math.sin(aArr[x]*11-v*16)*Math.cos(v52+a4[x]);
        const cloud=Math.max(0,bank)*cloudEnv+Math.max(0,wisp)*wispEnv*.34;
        const shade=1-(gate?.32:.22)*cloud;
        // Subtle distant skyline dusk silhouette & horizon micro-glow.
        const skyCut=v<cityMask[x]?1-Math.min(1,(cityMask[x]-v)*34)*.22:1;
        let r=baseR*shade*skyCut, g=baseG*shade*skyCut, b=baseB*shade*skyCut;
        const rL=roseAz[x]*roseV, cL=cyanAz[x]*cyanV, wL=warmAz[x]*warmV;
        r+=sr*rL+rr*cL+ar*wL+hr*hazeBand;
        g+=sg*rL+rg*cL+ag*wL+hg*hazeBand;
        b+=sb*rL+rb*cL+ab*wL+hb*hazeBand;
        if(gate){
          const angular=Math.max(0,1-horizontal*sunBearing[x]-v*sun.y);
          const aureole=(.69*Math.exp(-6*angular)+1.9*Math.exp(-50*angular)+2.9*Math.exp(-475*angular))*shade;
          r+=aureole;g+=.57*aureole;b+=.135*aureole;
        }
        const i=(rowOff+x)*4;
        data[i]=half(r);data[i+1]=half(g);data[i+2]=half(b);data[i+3]=ONE;
      }
    }else{
      const mixT=Math.min(1,-v*5), invT=1-mixT;
      const baseR=hr*invT+nr*mixT, baseG=hg*invT+ng*mixT, baseB=hb*invT+nb*mixT;
      const band1=Math.exp(-Math.pow((v+.28)/.105,2))*1.95;
      const band2=Math.exp(-Math.pow((v+.14)/.055,2))*1.35;
      for(let x=0;x<w;x++){
        const s1=streakAz[x]*band1, s2=streakFineAz[x]*band2;
        const useCyan=streakCyan[x];
        const l1r=useCyan?rr:sr, l1g=useCyan?rg:sg, l1b=useCyan?rb:sb;
        const l2r=useCyan?ar:rr, l2g=useCyan?ag:rg, l2b=useCyan?ab:rb;
        const i=(rowOff+x)*4;
        data[i]=half(baseR+l1r*s1+l2r*s2);
        data[i+1]=half(baseG+l1g*s1+l2g*s2);
        data[i+2]=half(baseB+l1b*s1+l2b*s2);
        data[i+3]=ONE;
      }
    }
  }
  const sky=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  sky.mapping=T.EquirectangularReflectionMapping;sky.magFilter=T.LinearFilter;sky.minFilter=T.LinearFilter;
  sky.needsUpdate=true;scene.background=scene.environment=sky;scene.environmentIntensity=gate?.39:.43;
  return sky;
}
