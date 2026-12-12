import { WebGLRenderer, ACESFilmicToneMapping, SRGBColorSpace, Vector3 } from 'three';
import { createViewmodel as original } from 'previous-rig';
import { createViewmodel as current } from '../../src/viewmodel.js';

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const stage = $('#panes'), canvas = $('#view'), slider = $('#timeline'), msg = $('#status');
const plates = $$('.plate'), readings = $$('[data-palm]'), help = $('#help');
$('#info').onclick = () => help.showModal();
const hz = 120, dt = 1/hz;
const state = { kind: 'rifle', hand: 'shadow', action: 'handoff', zoom: 2.1, speed: .25 };
const length = () => state.kind === 'rifle' ? 144 : 240;
const end = () => state.action === 'inspect' ? 312 : state.action === 'cancel' ? length()/2+60 : length();
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
let pair = [], tick = -1, playing = false, loop = true, start = 0, offset = 0;
let renderer, drag, dx = 0, dy = 0, boxes = [], raf = 0;
const palm = new Vector3();
const format = n => String(n).padStart(3,'0');
function createPair() {
  const previous = pair;
  pair = [original, current].map(make => {
    const m = make(state.kind, { handStyle: state.hand, weaponStyle: 'luminous' });
    m.resize(16/9);
    m.camera.updateMatrixWorld();
    return m;
  });
  tick = -1;
  for (const model of previous) {
    const resources = new Set();
    model.scene.traverse(obj => {
      if (!obj.isMesh) return;
      resources.add(obj.geometry);
      if (obj.isInstancedMesh) resources.add(obj);
      for (const mat of [obj.material].flat()) resources.add(mat);
    });
    for (const r of resources) r.dispose();
  }
}

function resize() {
  const dpr = Math.min(2,window.devicePixelRatio||1);
  const b = stage.getBoundingClientRect();
  const px = v => Math.round(v*dpr);
  renderer.setSize(px(b.width),px(b.height),false);
  boxes = plates.map(plate => {
    const r = plate.getBoundingClientRect();
    return [px(r.left-b.left),px(b.bottom-r.bottom),px(r.width),px(r.height)];
  });
  render();
}
function render() {
  if (tick < 0 || !boxes.length) return;
  const zoom = state.zoom, span = 1/zoom;
  let x = state.action === 'inspect' ? .49 : state.kind === 'rifle' ? .71 : .744;
  let y = 1-span/2;
  // A shared crop keeps any displacement visible, even when the rigs disagree.
  if (zoom === 4) { x = .5; y = state.action==='inspect' ? .45 : .48; }
  pair.forEach((m,i) => {
    m.camera.clearViewOffset();
    m.rig.getObjectByName('LeftPalm').getWorldPosition(palm).project(m.camera);
    const value = (1-palm.y)*50;
    readings[i].textContent = value.toFixed(1)+'%';
    readings[i].classList.toggle('off',value<0 || value>100);
    if(zoom === 4){ x += palm.x / 4; y -= palm.y / 4; }
  });
  const left = clamp(x+dx-span/2,0,1-span), top = clamp(y+dy-span/2,0,1-span);
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  pair.forEach((m,i) => {
    if (zoom!==1) m.camera.setViewOffset(16,9,left*16,top*9,span*16,span*9);
    renderer.setViewport(...boxes[i]);
    renderer.setScissor(...boxes[i]);
    renderer.render(m.scene,m.camera);
  });
  renderer.setScissorTest(false);
}
function cues() {
  if (state.action==='inspect') return [[0,'起始'],[62,'展开'],[156,'中段'],[250,'回转'],[312,'复位']];
  if (state.action==='cancel') return [[0,'起始'],[Math.round(length()/5),'接触'],[length()/2,'中断'],[end(),'复位']];
  return [[0,'起始'],[Math.round(length()/5),'接触'],[length()/2,'中段'],[Math.round(length()*.74),'回收'],[end(),'复位']];
}
function sync() {
  for(const [name,value] of Object.entries(state)) {
    for(const button of $$('[data-'+name+']')) button.setAttribute('aria-pressed',String(button.dataset[name]===String(value)));
  }
  $('#total').textContent = '/ '+end()+' 帧';
  $('#note').textContent = {
    handoff:'对比掌心与道具的贴合，以及指节弯曲时的轮廓。',
    inspect:'留意手背的体积、指尖轮廓和袖口衔接。',
    cancel:'动作在中段取消，逐帧观察手腕与手指如何回位。',
  }[state.action];
  slider.max = end();
  $('#cue').replaceChildren(...cues().map(([t,label])=>{
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.title = '第 '+t+' 帧';
    btn.dataset.at = t;
    btn.style.left = (t/end()*100)+'%';
    btn.onclick = () => jump(t);
    return btn;
  }));
  stage.classList.toggle('zoom', state.zoom!==1);
}

function seek(target) {
  target = clamp(Math.round(target),0,end());
  if(tick < 0 || target < tick) {
    for(const m of pair) {
      m.reset();
      if(state.action==='inspect') m.inspect();
      m.update(0);
    }
    tick=0;
  }
  while(tick<target) {
    tick++;
    const reload = state.action==='inspect' || (state.action==='cancel' && tick>length()/2) ? 0 : tick/length();
    for(const m of pair) m.update(dt,{reload});
  }
  slider.value=tick;
  slider.setAttribute('aria-valuetext','第 '+tick+' 帧，共 '+end()+' 帧');
  $('.track').style.setProperty('--seek',(tick/end()*100)+'%');
  $('#frame').textContent=format(tick);
  $('#seconds').textContent=(tick/hz).toFixed(3)+' s';
  $('#prev').disabled=tick===0;
  $('#next').disabled=tick===end();
  for(const b of $$('#cue button')) b.setAttribute('aria-current',String(+b.dataset.at===tick));
  render();
}
function advance(now) {
  if(!playing)return;
  let raw=offset+Math.max(0,now-start)*hz*state.speed/1000;
  if(raw>=end()+1) {
    if(!loop){seek(end());play(false);return;}
    raw %= end()+1;
    offset=raw;
    start=now;
  }
  const next=Math.floor(raw);
  if(next!==tick) seek(next);
  raf=requestAnimationFrame(advance);
}
function play(on) {
  if(on===playing)return;
  playing=on;
  const btn=$('#play'), label=on?'暂停':'播放';
  btn.title=label+'（空格）';
  btn.setAttribute('aria-label',label);
  btn.querySelector('use').setAttribute('href',on?'#i-pause':'#i-play');
  cancelAnimationFrame(raf);
  if(on){
    if(tick===end())seek(0);
    offset=tick;
    start=performance.now();
    raf=requestAnimationFrame(advance);
  }
}
function jump(t){play(false);seek(t);}
function reset(){dx=dy=0;render();}
function bind() {
  for(const key of Object.keys(state)) for(const b of $$('[data-'+key+']')) b.onclick = () => {
    const v = typeof state[key]==='number' ? Number(b.dataset[key]) : b.dataset[key];
    if (v===state[key])return;
    const running=playing, previous=tick, ratio=tick/end();
    play(false);
    state[key]=v;
    if(key==='hand'||key==='kind')createPair();
    if(key==='action')tick=-1;
    if(key!=='speed'&&key!=='hand')dx=dy=0;
    sync();
    seek(key==='action'?state.action==='inspect'?156:state.action==='cancel'?length()/2:Math.round(length()/5):key==='kind'?Math.round(ratio*end()):previous);
    if(running)play(true);
  };
  slider.oninput=()=>jump(+slider.value);
  slider.onpointerdown=()=>play(false);
  $('#play').onclick=()=>play(!playing);
  $('#prev').onclick=()=>jump(tick-1);
  $('#next').onclick=()=>jump(tick+1);
  $('#loop').onclick=()=>$('#loop').setAttribute('aria-pressed',String(loop=!loop));
  $('#reset').onclick=reset;
  stage.ondblclick=reset;
  stage.onpointerdown=e=>{
    if(state.zoom===1||!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx,dy};
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('drag');
  };
  stage.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    dx=clamp(drag.dx-(e.clientX-drag.x)/(plates[0].clientWidth*state.zoom),-.78,.78);
    dy=clamp(drag.dy-(e.clientY-drag.y)/(plates[0].clientHeight*state.zoom),-.78,.78);
    render();
  };
  stage.onlostpointercapture=()=>{drag=null;stage.classList.remove('drag')};
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||help.open)return;
    if(e.code==='Space'){
      if(e.target.closest('button')&&e.target.matches(':focus-visible'))return;
      e.preventDefault();
      if(!e.repeat)play(!playing);
    }else if(['ArrowLeft','ArrowRight'].includes(e.code)){
      e.preventDefault();
      jump(tick+(e.code==='ArrowLeft'?-1:1));
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)});
  new ResizeObserver(resize).observe(stage);
}
try {
  renderer = new WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace=SRGBColorSpace;
  renderer.toneMapping=ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  createPair();
  sync();
  seek(Math.round(length()/5));
  resize();
  bind();
  msg.hidden=true;
  document.documentElement.dataset.ready='true';
} catch(e) {
  console.error(e);
  msg.textContent='无法加载 3D 画面。请在支持 WebGL 2 的新版浏览器中开启硬件加速后重试。';
}
