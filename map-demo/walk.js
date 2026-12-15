import * as T from 'three';
import {createMapScene,disposeMapScene} from '../src/match-scene.js';
import {QUALITY_PRESETS,drawingScale} from '../src/render-budget.js';
import {startPosition,move} from './walk-state.js';

function dispose(world) {
  if(!world)return;
  world.streetMirror?.dispose();
  disposeMapScene(world.scene);
}

// Dragging is limited to the canvas. No mouse capture outside the browser,
// Pointer Lock, motion permissions, audio, sign-in or multiplayer session.
export function createWalkView({canvas,stick,duck,jump,reset,locator,onError}) {
  // District textures use the game's root paths. Keep them beside the tour
  // even if its static directory is mounted below the origin's root.
  T.DefaultLoadingManager.setURLModifier(url=>{
    if(!url.startsWith('/art/')&&!url.startsWith('/arcade/'))return url;
    return window.__EQ_IMAGES__?.[url]??'.'+url;
  });
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  let current,body,view,id,seq=0,frame=0,last=0,movingUntil=0;
  let w=0,h=0,active=false,slow=0,crouching=false,jumping=false,pan,thumb;
  const held=new Set(),axis={x:0,y:0};
  const coarse=matchMedia('(pointer: coarse)').matches;
  let quality=coarse?'fast':'balanced';
  function resize(){
    const stage=canvas.parentElement;
    const width=Math.max(1,stage.clientWidth),height=Math.max(1,stage.clientHeight);
    if(width===w&&height===h)return;
    w=width; h=height;
    const scale=drawingScale({dpr:devicePixelRatio,width,height,preset:quality});
    renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);
    if(current){
      current.camera.aspect=w/h;
      current.camera.fov=w<h?77:view.fov??65;
      current.camera.updateProjectionMatrix();
    }
  }
  function release(){
    pan=thumb=null;axis.x=axis.y=0;
    held.clear();jumping=false;
    stick.firstElementChild.style.transform='';
  }
  function returnToView(){
    release();crouching=false;duck.textContent='蹲下';duck.setAttribute('aria-pressed','false');
    body=startPosition(current.map,view);
    movingUntil=performance.now()+450;
  }
  function hide(){
    ++seq;active=false;release();
    locator.clear();
    cancelAnimationFrame(frame);
    dispose(current);current=null;id=null;
    renderer.renderLists.dispose();
  }
  function render(time) {
    if(!active)return;
    frame=requestAnimationFrame(render);
    if(document.hidden){last=0;return;}
    const moving=held.size||pan||thumb||jumping||!body.grounded||time<movingUntil;
    if(last&&time-last<(moving?15:80))return;
    const dt=last?(time-last)/1000:0;
    last=time;
    const {map,scene,camera,landscape,streetMirror}=current;
    try{
      const down=code=>Number(held.has(code));
      const side=axis.x+down('KeyD')-down('KeyA');
      const forward=axis.y+down('KeyW')-down('KeyS');
      body.yaw+=(down('ArrowLeft')-down('ArrowRight'))*Math.min(.1,dt)*1.85;
      body.pitch=T.MathUtils.clamp(body.pitch+(down('ArrowUp')-down('ArrowDown'))*Math.min(.1,dt)*1.23,-1.3,1.35);
      const y=move(map,body,dt,side,forward,crouching||held.has('KeyC'),jumping);
      jumping=false;
      resize();
      camera.position.set(body.x,y,body.z);
      camera.rotation.set(body.pitch,body.yaw,0,'YXZ');
      locator.track(body);
      landscape?.update(time*.001);
      streetMirror?.update(renderer,camera,quality,time*.001);
      renderer.render(scene,camera);
      // Drop the mirror and lower pixel pressure if a sustained drag stalls.
      if(moving&&quality==='balanced'&&dt>0){
        slow=Math.max(0,slow+(dt>.073?1:-1));
        if(slow>=10){quality='fast';w=0;}
      }
    }catch(error){console.warn('3D 画面中断',error);hide();onError();}
  }
  async function show(district,point){
    const nextId=district.id;
    const request=++seq;
    active=false;cancelAnimationFrame(frame);release();
    if(!current||id!==nextId){
      dispose(current);current=null;
      renderer.renderLists.dispose();
      const next=await createMapScene(nextId);
      if(request!==seq){dispose(next);return;}
      current=next;id=nextId;
      const pixels=QUALITY_PRESETS[quality].shadow;
      current.sun.shadow.mapSize.set(pixels,pixels);
    }
    if(request!==seq)return;
    locator.configure(current.map,district);
    view=point;w=h=0;slow=0;last=0;
    returnToView();
    active=true;
    render(performance.now());
  }
  function key(code,pressed){
    if(!active||!['Space','KeyW','KeyA','KeyS','KeyD','KeyC','KeyR','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(code))return false;
    if(pressed){
      if(code==='Space'&&!held.has(code))jumping=true;
      if(code==='KeyR'&&!held.has(code))returnToView();
      held.add(code);
    }else held.delete(code);
    movingUntil=performance.now()+280;
    return true;
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();hide();onError();});
  canvas.addEventListener('pointerdown',e=>{
    if(!active||pan||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    pan={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active||pan?.id!==e.pointerId)return;
    const sensitivity=2.5/Math.max(360,Math.min(w,h));
    body.yaw-=(e.clientX-pan.x)*sensitivity;
    body.pitch=T.MathUtils.clamp(body.pitch-(e.clientY-pan.y)*sensitivity,-1.3,1.35);
    pan.x=e.clientX;pan.y=e.clientY;
  });
  function steer(e){
    if(thumb!==e.pointerId)return;
    const box=stick.getBoundingClientRect(),radius=box.width*.33;
    const x=e.clientX-box.x-box.width*.5,y=e.clientY-box.y-box.height*.5;
    const scale=Math.max(radius,Math.hypot(x,y));
    axis.x=x/scale;axis.y=-y/scale;
    stick.firstElementChild.style.transform='translate('+axis.x*radius+'px,'+-axis.y*radius+'px)';
  }
  stick.addEventListener('pointerdown',e=>{
    if(!active||thumb!=null)return;
    thumb=e.pointerId;stick.setPointerCapture(thumb);steer(e);
  });
  stick.addEventListener('pointermove',steer);
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(event,e=>{if(pan?.id===e.pointerId)pan=null;});
    stick.addEventListener(event,e=>{
      if(thumb!==e.pointerId)return;
      thumb=null;axis.x=axis.y=0;stick.firstElementChild.style.transform='';
    });
  }
  duck.addEventListener('click',()=>{
    crouching=!crouching;
    duck.setAttribute('aria-pressed',String(crouching));
    duck.textContent=crouching?'站起':'蹲下';
    movingUntil=performance.now()+300;
  });
  jump.addEventListener('click',()=>{jumping=true;});
  reset.addEventListener('click',()=>{if(active)returnToView();});
  return {show,hide,key,release};
}
