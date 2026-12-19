// Read the real framebuffer and depth-tested art IDs in the same
// fixed tick. This art direction applies only to these two districts.
export const cyberStages = {
  arcade: {
    street: [-.6, 20.6, 0], flank: [24, -15, Math.PI],
    landmarks: {'arc-stack': .025, 'power-bus': .002, 'skyway': .009},
  },
  cyber: {
    street: [.9, 22.8, 0], flank: [-22.15, 17.45, 0],
    landmarks: {'turbine': .035, 'turbine-rim': .003, 'tide-platform': .002},
  },
};
const shots = [['arrival', 'street', 0], ['near', 'street', 3.6], ['mid', 'street', 11.6], ['far', 'flank', 18]];
const viewports = {high:'960x540',ultra:'640x360'};
export function cyberArtRuns(quality) {
  const qualities = quality === undefined ? Object.keys(viewports) : [quality];
  return qualities.flatMap(preset => {
    if (!Object.hasOwn(viewports,preset)) throw Error(`Unknown cyber art preset: ${preset}`);
    return Object.keys(cyberStages).map(map => ({map,quality:preset,size:viewports[preset]}));
  });
}
const luma = (p, i) => .2126*p[i] + .7152*p[i+1] + .0722*p[i+2];

// Glare in the fighting lane and palette in the upper architecture are
// independent. Leave room for changing silhouettes and amounts of sky.
export function streetscape(map, pixels, width, height) {
  let upper=0, pink=0, blue=0, shadow=0, glow=0, amber=0, teal=0, magenta=0, belt=0, glare=0, edges=0;
  for(let y=0; y<height*.64; y++) for(let x=0; x<width; x++) {
    const i=(y*width+x)*4, r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    if(y<height*.44) {
      upper++;
      if(r>99 && r-g>38 && b-g>12) pink++;
      if(b>83 && b-r>27 && g-r>13) blue++;
      const value=luma(pixels,i);
      if(value<65) shadow++;
      if(value>164) glow++;
      if(r>128 && r-g>13 && g-b>15) amber++;
      if(r>110 && r-g>28 && b-g>10) magenta++;
      if(g-r>12 && b-r>12 && Math.abs(g-b)<32) teal++;
    } else if(x>=width*.20 && x<width*.80) {
      belt++;
      const light=luma(pixels,i);
      if(light>202) glare++;
      if(Math.max(Math.abs(light-luma(pixels,i-4)),Math.abs(light-luma(pixels,i-width*4)))>40) edges++;
    }
  }
  return {glare:glare/belt, edges:edges/belt, shadow:shadow/upper, glow:glow/upper, ...(map==='arcade'
    ? {pink:pink/upper, blue:blue/upper}
    : {amber:amber/upper, teal:teal/upper, magenta:magenta/upper})};
}

// The background plate is the same view without the bot. Only actual bot
// pixels count, never contact shadows, wet reflections or the HUD.
export function actorContrast(pixels, plate, mask, code, width, height, distance) {
  const scale = height/(2*Math.tan(65*Math.PI/360)*distance);
  let visible=0, distinct=0, head=0, headDistinct=0;
  for(let i=0;i<mask.length;i+=4) {
    if((mask[i] | mask[i+1]<<8 | mask[i+2]<<16)!==code) continue;
    const y=Math.floor(i/4/width);
    const delta=Math.abs(luma(pixels,i)-luma(plate,i));
    visible++;
    if(delta>=24) distinct++;
    if(y<height/2+.18*scale) {
      head++;
      if(delta>=24) headDistinct++;
    }
  }
  return {area:visible/(scale*scale), headArea:head/(scale*scale),
    bodyContrast:distinct/visible, headContrast:headDistinct/head};
}

export function sampleCyberArt(map, quality='high') {
  const api=window.__ember, stage=cyberStages[map];
  const canvas=document.querySelector('canvas.game-canvas'), gl=canvas.getContext('webgl2');
  const width=960, height=540;
  const correctSize=()=>canvas.width===width && canvas.height===height && gl?.drawingBufferWidth===width && gl.drawingBufferHeight===height;
  if(!stage || !Object.hasOwn(viewports,quality) || !correctSize() || !/SwiftShader/i.test(api.gpu()))
    throw Error('Wrong cyber art renderer or size');
  const copy=document.createElement('canvas');
  copy.width=width; copy.height=height;
  const ctx=copy.getContext('2d',{willReadFrequently:true});
  const read=ticks=>{
    api.step(ticks);
    const s=api.snapshot();
    if(s.district!==map || s.fov!==65 || s.quality!==quality || !correctSize() || !(s.stats.triangles>0) ||
        (quality==='ultra' && s.scannedMaterials!==true))
      throw Error('Invalid cyber art frame '+[s.district,s.fov,s.quality,s.stats.triangles]);
    ctx.drawImage(canvas,0,0);
    return ctx.getImageData(0,0,width,height).data;
  };
  api.freeze(true);
  return shots.map(([view,street,distance],index)=>{
    const [x,z,yaw]=stage[street], dz=Math.cos(yaw);
    const count=api.snapshot().actors.length;
    for(let i=0;i<count;i++) if(!api.target(x,z+1.5*dz,yaw,i,0)) throw Error(map+'/'+view+': no parking space');
    api.lookAt({x,z,y:1.626,yaw,pitch:0,fov:65});
    const plate=read(1);
    if(distance && !api.target(x,z-distance*dz,yaw,index-1,0)) throw Error(map+'/'+view+': blocked target');
    const pixels=distance?read(0):plate;
    const png=copy.toDataURL('image/png').split(',')[1];
    const mask=api.art.worldPixels(), entries=api.art.idTable();
    if(mask.length!==width*height*4) throw Error(map+'/'+quality+'/'+view+': wrong art mask size');
    let metrics;
    if(distance) {
      const actors=new Set(entries.filter(e=>e.category==='actor').map(e=>e.code));
      const seen=new Set();
      for(let i=0;i<mask.length;i+=4) {
        const code=mask[i] | mask[i+1]<<8 | mask[i+2]<<16;
        if(actors.has(code)) seen.add(code);
      }
      if(seen.size!==1) throw Error(map+'/'+view+': expected one visible actor, got '+seen.size);
      metrics=actorContrast(pixels,plate,mask,[...seen][0],width,height,distance);
    } else {
      metrics=streetscape(map,plate,width,height);
      const groups=new Map(entries.map(e=>[e.code,e.group]));
      for(const name of Object.keys(stage.landmarks)) metrics[name]=0;
      for(let i=0;i<mask.length;i+=4) {
        const name=groups.get(mask[i] | mask[i+1]<<8 | mask[i+2]<<16);
        if(Object.hasOwn(stage.landmarks,name)) metrics[name]++;
      }
      for(const name of Object.keys(stage.landmarks)) metrics[name]/=width*height;
    }
    return {quality,view,metrics,png};
  });
}

export function checkCyberArt(rows, runs=cyberArtRuns()) {
  const missing=new Set(runs.flatMap(({map,quality})=>shots.map(([view])=>map+'/'+quality+'/'+view)));
  const errors=[];
  for(const {map,quality,view,metrics} of rows) {
    const key=map+'/'+quality+'/'+view;
    if(!missing.delete(key)) { errors.push(key+' unexpected or duplicate'); continue; }
    function range(name,lo,hi=1) {
      const value=metrics?.[name];
      if(!Number.isFinite(value) || value<lo || value>hi)
        errors.push(key+' '+name+' = '+value+' outside '+lo+'..'+hi);
    }
    if(view==='arrival') {
      for(const [name,min] of Object.entries(cyberStages[map].landmarks)) range(name,min);
      range('glare',0,.018);
      range('edges',0,.095);
      range('shadow',.16,.90);
      range('glow',.012,.30);
      if(map==='arcade') {
        range('pink',.03,.52);
        range('blue',.045,.78);
      } else {
        range('amber',.04,.60);
        range('teal',.05,.82);
        range('magenta',0,.04);
      }
    } else {
      range('area',.32,1.18);
      range('headArea',.045,.28);
      range('bodyContrast',.50);
      range('headContrast',.50);
    }
  }
  return [...errors,...[...missing].map(key=>key+' missing')];
}
