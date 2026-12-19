import {createLocator} from './locator.js';

const maps=__COLLECTION__;
const $=selector=>document.querySelector(selector);
const app=$('#app'),slider=$('#split'),picker=$('#picker'),instructions=$('#instructions');
const offline=Boolean(window.__EQ_IMAGES__);
$('#maps').style.setProperty('--map-count',maps.length);
const vista=map=>Math.max(0,map.views.findIndex(v=>v.key==='vista'));
const locator=createLocator($('#locator'),i=>select(map,i));
const modes=['view','compare','walk'];
let map=maps[0],index=0,mode='view',autoplay=false,playTimer,walk,walkModule;
let generation=0,loadTimer,toastTimer,hintTimer,held=false,swipe;
const imageURL=(id,key,tag)=>{
  const file=tag+'/'+id+'-'+key+'.webp';
  return window.__EQ_IMAGES__?.[file]??'./'+file;
};

function toast(message) {
  const bubble=$('.toast');
  clearTimeout(toastTimer);bubble.textContent=message;bubble.hidden=false;
  toastTimer=setTimeout(()=>{bubble.hidden=true;},4600);
}
function loading(message) {
  clearTimeout(loadTimer);
  $('#stage').setAttribute('aria-busy',String(Boolean(message)));
  $('.busy').hidden=true;
  if(message)loadTimer=setTimeout(()=>{
    $('#progress').textContent=message;
    $('.busy').hidden=false;
  },240);
}
function setSplit(value) {
  slider.value=String(value);
  $('#stage').style.setProperty('--split',slider.value+'%');
  slider.setAttribute('aria-valuetext','原版占画面 '+slider.value+'%');
  $('.old').hidden=Number(slider.value)<12;
  $('.new').hidden=Number(slider.value)>88;
}
function replaceIcon(button,icon,label){
  button.querySelector('use').setAttribute('href','#i-'+icon);
  button.title=label;button.setAttribute('aria-label',label);
}
function pause(){
  clearTimeout(playTimer);autoplay=false;
  $('#play').setAttribute('aria-pressed','false');
  replaceIcon($('#play'),'play','连续播放所有地图');
}
function scheduleNext(){
  clearTimeout(playTimer);
  if(!autoplay)return;
  // Visit each district once per viewpoint. Manual paging stays local.
  const next=maps[(maps.indexOf(map)+1)%maps.length];
  const i=next===maps[0]?(index+1)%next.views.length:index;
  preload(imageURL(next.id,next.views[i].key,'after')).catch(()=>{});
  // Count the five seconds from decode, so a slow image still gets its turn.
  playTimer=setTimeout(()=>{map=next;index=i;showView();},5100);
}
function tile(title,src,select){
  const button=document.createElement('button'),image=new Image(),text=document.createElement('span');
  button.className='tile';
  image.alt='';image.src=src;image.draggable=false;
  text.textContent=title;button.append(image,text);
  button.addEventListener('click',select);
  return button;
}
const mapButtons=maps.map(item=>{
  const btn=tile(item.name,imageURL(item.id,item.views[vista(item)].key,'thumb'),()=>select(item,vista(item)));
  $('#maps').append(btn);
  return btn;
});
function showPoints(){
  pause();walk?.release();
  const grid=$('#points');
  $('#pick-title').textContent=map.name+' · 选择机位';
  const points=map.views.map(({key,title,reference},i)=>{
    const point=tile(title,imageURL(map.id,key,'thumb'),()=>{picker.close();select(map,i);});
    point.setAttribute('aria-pressed',String(index===i));
    if(reference){
      const tag=document.createElement('small');
      tag.textContent='参照';point.append(tag);
    }
    return point;
  });
  const heading=(label,note)=>{
    const title=document.createElement('h3'),detail=document.createElement('span');
    title.textContent=label;detail.textContent=note;title.append(detail);
    return title;
  };
  grid.replaceChildren(
    heading('街边近景','看掩体正面和转角'),...points.filter((_,i)=>map.views[i].street),
    heading('路线与地标','从原有机位看街道视野'),...points.filter((_,i)=>!map.views[i].street),
  );
  picker.showModal();
  points[index].focus();
}

async function preload(src){
  const probe=new Image();
  probe.fetchPriority='high';
  probe.src=src;
  await probe.decode();
  return src;
}
function presentMode(){
  app.dataset.mode=mode;
  for(const button of document.querySelectorAll('.modes button')){
    button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
  }
  const hash='#'+[map.id,map.views[index].key,mode].join('/');
  if(!offline&&location.hash!==hash){
    try{history.replaceState(null,'',hash);}catch{ /* Some embedded viewers disallow changing the URL. */ }
  }
}
async function showView(){
  const token=++generation,view=map.views[index],id=map.id;
  const current=imageURL(id,view.key,'after');
  const thumb=imageURL(id,view.key,'thumb');
  app.dataset.ready='false';
  presentMode();
  // Place the right scene under its caption while the HD pair is in flight.
  // Switching modes on the same camera keeps the already decoded original size.
  if($('#after').getAttribute('src')!==current){
    $('#after').src=thumb;
    $('#ambient').src=thumb;
  }
  $('#after').alt=map.name+'的'+view.title+'，改造后';
  $('#before').alt=map.name+'的'+view.title+'，改造前';
  clearTimeout(hintTimer);$('.toast').hidden=true;
  mapButtons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(maps[i]===map)));
  $('#name').textContent=map.name;$('#english').textContent=map.en;
  $('#note').textContent=view.note;
  $('#spot').textContent=view.title;
  $('#reference').hidden=!view.reference;
  $('#reference').textContent=view.reference?'参照 · '+view.reference+'保留原貌':'';
  $('#counter').textContent=(index+1)+' / '+map.views.length;
  $('#shots').setAttribute('aria-label','选择机位，当前为'+view.title);
  $('#announce').textContent=map.name+'，'+view.title;
  document.title=map.name+' · '+view.title+' | 余烬港';
  if(mode==='walk'){
    loading('正在载入'+map.name+'…');
    $('#after').src=current;
    try{
      walkModule??=import('./walk.js');
      const {createWalkView}=await walkModule;
      if(generation!==token)return;
      walk??=createWalkView({
        canvas:$('#world'),stick:$('#stick'),duck:$('#duck'),jump:$('#jump'),reset:$('#reset'),locator,
        onError(){
          if(mode!=='walk')return;
          select(map,index,'view');
          toast('3D 场景暂时不可用，已回到街景。');
        },
      });
      await walk.show(map,view.camera);
      if(generation!==token)return;
      app.dataset.ready='true';
      const hint=$('#hint');
      hint.textContent=matchMedia('(pointer:coarse)').matches?'拖动画面转头，左下摇杆移动':'拖动转头 · WASD 移动 · 空格跳跃 · C 蹲下';
      hint.style.opacity=1;
      hintTimer=setTimeout(()=>{hint.style.opacity=0;},5200);
    }catch(error){
      if(generation!==token)return;
      console.warn('3D 地图未加载',error);
      walkModule=undefined;
      select(map,index,'view');
      toast('无法载入 3D 场景，仍可查看街景和前后对比。');
    }finally{if(generation===token)loading();}
    return;
  }
  walk?.hide();
  loading('正在载入街景…');
  const [result,old]=await Promise.allSettled([
    preload(current),
    mode==='compare'?preload(imageURL(id,view.key,'before')):null,
  ]);
  if(generation!==token)return;
  // Do not compare a missing original or a low-resolution stand-in.
  $('#after').src=result.value??thumb;
  if(result.status==='rejected'||old.status==='rejected'){
    pause();
    $('#before').removeAttribute('src');
    if(mode==='compare'){mode='view';presentMode();}
    toast(result.status==='rejected'?'高清画面载入失败，请稍后重新选择机位。':'原版暂时无法载入，已显示改造后街景。');
  }else if(old.value)$('#before').src=old.value;
  app.dataset.ready='true';
  loading();
  scheduleNext();
}
function select(next,i,nextMode=mode){
  pause();held=false;swipe=null;map=next;index=i;mode=nextMode;setSplit(50);
  showView();
}
function followHash(){
  const [id,key,presentation]=location.hash.slice(1).split('/');
  const next=maps.find(item=>item.id===id)??maps[0];
  select(next,key?Math.max(0,next.views.findIndex(v=>v.key===key)):vista(next),modes.includes(presentation)?presentation:'view');
}
function cycle(delta,changeMap=false){
  if(changeMap)select(maps[(maps.indexOf(map)+delta+maps.length)%maps.length],index);
  else select(map,(index+delta+map.views.length)%map.views.length);
}
function expand(open){
  app.classList.toggle('expanded',open);
  replaceIcon($('#full'),open?'fit':'full',open?'收起全屏':'全屏查看');
}
$('#full').addEventListener('click',async()=>{
  const open=!app.classList.contains('expanded');
  expand(open);
  try{
    if(open)await document.documentElement.requestFullscreen?.();
    else if(document.fullscreenElement)await document.exitFullscreen();
  }catch{ /* The in-page view works in embedded browsers too. */ }
});
document.addEventListener('fullscreenchange',()=>expand(Boolean(document.fullscreenElement)));
for(const btn of document.querySelectorAll('.modes button')){
  btn.addEventListener('click',()=>select(map,index,btn.dataset.mode));
}
slider.addEventListener('input',()=>setSplit(slider.value));
$('#shots').addEventListener('click',showPoints);
$('#prev').addEventListener('click',()=>cycle(-1));
$('#next').addEventListener('click',()=>cycle(1));
const frames=$('.frames');
frames.addEventListener('pointerdown',event=>{
  if(mode!=='view'||event.pointerType!=='touch'||!event.isPrimary){swipe=null;return;}
  swipe={id:event.pointerId,x:event.clientX,y:event.clientY};
});
frames.addEventListener('pointercancel',()=>{swipe=null;});
frames.addEventListener('pointerup',event=>{
  if(mode!=='view'||swipe?.id!==event.pointerId)return;
  const dx=event.clientX-swipe.x,dy=event.clientY-swipe.y;
  swipe=null;
  if(Math.abs(dx)>Math.max(45,Math.abs(dy)*1.6))cycle(dx<0?1:-1);
});
$('#play').addEventListener('click',()=>{
  if(autoplay){pause();return;}
  autoplay=true;
  replaceIcon($('#play'),'pause','暂停轮播');
  $('#play').setAttribute('aria-pressed','true');
  if(app.dataset.ready==='true')scheduleNext();
});
$('#help').addEventListener('click',()=>{pause();walk?.release();instructions.showModal();});
for(const dialog of [picker,instructions]){
  dialog.querySelector('.close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{
    const {left,right,top,bottom}=dialog.getBoundingClientRect();
    if(event.target===dialog&&(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom))dialog.close();
  });
}
function release(){
  swipe=null;
  walk?.release();
  if(held){setSplit(held);held=false;}
}
window.addEventListener('keydown',e=>{
  if(picker.open||instructions.open||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='Escape'){
    if(locator.open())locator.visible(false);
    else if(app.classList.contains('expanded')){expand(false);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}
    else if(mode!=='view')select(map,index,'view');
    else pause();
    return;
  }
  if(mode==='walk'){
    if(e.code==='KeyM'&&app.dataset.ready==='true'){
      if(!e.repeat)locator.visible(!locator.open());
      e.preventDefault();
    }else if(walk?.key(e.code,true))e.preventDefault();
    return;
  }
  if(e.code==='Space'&&mode==='compare'){
    e.preventDefault();
    if(!e.repeat){held=slider.value;setSplit(100);}
  }else if(e.target!==slider){
    const step={ArrowLeft:-1,ArrowRight:1,ArrowDown:1,ArrowUp:-1}[e.key];
    if(step){e.preventDefault();cycle(step,e.key==='ArrowDown'||e.key==='ArrowUp');}
  }
});
window.addEventListener('keyup',e=>{
  if(e.code==='Space'&&held)release();
  if(mode==='walk')walk?.key(e.code,false);
});
window.addEventListener('blur',release);
window.addEventListener('hashchange',followHash);
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();release();}});
followHash();
