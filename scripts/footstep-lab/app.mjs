import { scene, presets, kinds, wall, position, valid, tick, acoustics, loadBank, loadGuns, renderStep, renderFire, weaponFor, RATE, distance } from './model.mjs';
import { STEP_RANGE } from '../../src/footsteps.js';
import { LAN_WEAPONS } from '../../src/lan-movement.js';

const $=id=>document.getElementById(id), map=$('map');
const layouts=presets.map((_,i)=>scene(i)), histories=layouts.map(()=>[]);
let index=0, s=layouts[0], selected=-1, tool='move', vertical=false, drag=null;
let legacy=false, playing=false, muted=false, pending=false, context, output, bank, guns;
let mode='feet',shotTake=0,fireIn=.65,lastShot=-Infinity,flashTimer;
const hasGun=()=>mode!=='feet';
const voices=new Set();
const clock={travel:0,stride:0};
let take=0,last=0,beat=-1,frame;
const speed=()=>Number($('speed').value);
const snap=x=>Math.round(x*4)/4;
const coords=p=>`${p.x*30} ${p.z*30}`;
const locationOf=e=>{
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
  return {x:snap(pt.x/30),z:snap(pt.y/30),y:0};
};
const transform=(name,p,angle=0)=>$(name).setAttribute('transform',`translate(${coords(p)}) rotate(${angle})`);

function volume(){
  const db=Number($('volume').value);
  $('db').textContent=`+${db} dB`;
  $('mute').textContent=muted?'取消静音':'静音';
  $('fire').disabled=muted;
  if(output)output.gain.setTargetAtTime(muted?0:10**((db-16)/20),context.currentTime,.008);
  $('sound').textContent=muted?'● 已静音':playing?'● 试听中':'● 已暂停';
  $('sound').classList.toggle('playing',playing&&!muted);
}
function stopVoices(){
  for(const v of voices)v.stop();
  voices.clear();lastShot=-Infinity;
  clearTimeout(flashTimer);$('shotMark').classList.remove('firing');
}
function emit(pcm){
  if(!pcm)return;
  const buffer=context.createBuffer(2,pcm[0].length,RATE);
  pcm.forEach((ch,i)=>buffer.copyToChannel(ch,i));
  const source=context.createBufferSource();source.buffer=buffer;source.connect(output);
  source.onended=()=>{source.disconnect();voices.delete(source)};
  voices.add(source);source.start();
}
function fire(){
  if(!hasGun()||muted||document.hidden)return;
  const pattern=$('pattern').value, weapon=weaponFor(pattern);
  const now=context.currentTime;
  if(now-lastShot<Math.max(.32,LAN_WEAPONS[weapon].cadence))return;
  lastShot=now;
  fireIn=weapon==='sniper'?1.9:pattern==='burst'?1.4:1.05;
  // Paused comparisons always use the same sample at the same location.
  emit(renderFire(guns,s,clock.travel,playing?speed():0,pattern,playing?shotTake:0,legacy,$('echo').checked));
  if(playing)shotTake+=pattern==='burst'?3:1;
  $('shotMark').classList.add('firing');
  clearTimeout(flashTimer);flashTimer=setTimeout(()=>$('shotMark').classList.remove('firing'),pattern==='burst'?280:155);
}
function pause(){
  playing=false;cancelAnimationFrame(frame);stopVoices();
  $('play').textContent='▶ 继续试听';$('play').classList.remove('running');volume();
}
async function startAudio(manual){
  if(pending)return;
  pending=true;
  try{
    if(!context){
      bank=loadBank(Uint8Array.from(atob(FOOTFALL_BYTES),c=>c.charCodeAt(0)));
      guns=loadGuns(Uint8Array.from(atob(GUN_BYTES),c=>c.charCodeAt(0)));
      context=new AudioContext();output=context.createGain();
      // Preserve the level of either source alone, bound coincident shots and steps.
      const ceiling=context.createWaveShaper();
      ceiling.curve=Float32Array.from({length:2049},(_,i)=>{
        const x=i/1024-1;
        return Math.abs(x)<=.75?x:Math.sign(x)*(.75+.12*Math.tanh((Math.abs(x)-.75)/.12));
      });
      output.gain.value=muted?0:10**((Number($('volume').value)-16)/20);
      output.connect(ceiling).connect(context.destination);
    }
    await context.resume();
    if(document.hidden)return;
    if(context.state!=='running')throw Error('AudioContext suspended');
    if(manual)return fire();
    playing=true;$('play').textContent='Ⅱ 暂停';$('play').classList.add('running');
    volume();last=performance.now();frame=requestAnimationFrame(run);
  }catch(error){pause();message('声音无法启动，请用 Chrome 或 Edge 打开本地 HTML 后重试。',true);}
  finally{pending=false;}
}
$('play').onclick=()=>playing?pause():startAudio(false);
$('fire').onclick=()=>startAudio(true);
function run(now){
  if(!playing)return;
  const dt=Math.max(0,Math.min(.08,(now-last)/1000));last=now;
  const contact=tick(clock,dt,speed());
  const bot=drawMotion(now);
  if(contact&&mode!=='guns'){
    beat=now;
    const sample=bank[6*$('surface').selectedIndex+take++%6];
    if(!muted)emit(renderStep(sample,acoustics(s,bot,legacy,$('echo').checked).paths,speed()));
  }
  if(hasGun()&&$('auto').checked&&!muted){
    fireIn-=dt;
    if(fireIn<=0)fire();
  }
  frame=requestAnimationFrame(run);
}
function restart(){
  stopVoices();clock.travel=clock.stride=take=shotTake=0;beat=-1;fireIn=.65;drawMotion();
}
$('restart').onclick=restart;
$('center').onclick=()=>{
  pause();clock.travel=distance(s.a,s.b)/2;clock.stride=take=shotTake=0;fireIn=.65;beat=-1;drawMotion();
};
$('volume').oninput=volume;
$('mute').onclick=()=>{muted=!muted;stopVoices();volume()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',pause);

function message(text,warn=false){$('message').textContent=text;$('message').classList.toggle('warn',warn)}
function advice(){
  if(tool!=='move')return message(`点击空地放置${vertical?'纵向':'横向'}${kinds[tool].name}，可先旋转。不要压住巡逻线或听者。`);
  message(selected>=0?`已选${kinds[s.walls[selected].kind].name} · 拖动调整，或旋转、删除。`:'点空地移动听者，拖 A / B 改路线。选墙体后点地图拼放；拖墙可移动。');
}
function controls(){
  for(const b of $('tools').querySelectorAll('[data-tool]'))b.classList.toggle('on',b.dataset.tool===tool);
  $('turn').disabled=tool==='move'&&selected<0;$('remove').disabled=selected<0;
  $('undo').disabled=histories[index].length===0;
  $('title').textContent=s.name;$('hint').textContent=s.hint;
  $('surface').disabled=mode==='guns';$('gunControls').hidden=!hasGun();
  for(const b of $('sources').children)b.classList.toggle('on',b.dataset.mode===mode);
  const deg=Math.round(-s.listener.yaw*180/Math.PI);
  $('direction').value=deg;$('angle').textContent=deg===0?'正北':`${deg>0?'右':'左'} ${Math.abs(deg)}°`;
  $('game').classList.toggle('on',legacy);$('lab').classList.toggle('on',!legacy);
  $('modeNote').textContent=legacy?'有墙就用同一档滤波，不区分厚度。':'按穿过的厚度衰减。完全阻断且无绕行路径时，脚步和枪声都静音。';
  $('echo').disabled=legacy;
}
function drawLayout(){
  controls();
  $('route').innerHTML=`<path d="M${coords(s.a)}L${coords(s.b)}" stroke="#f8aa68" stroke-dasharray="8 7" stroke-width="2" opacity=".7"/>`+
    ['a','b'].map(k=>`<g transform="translate(${coords(s[k])})" class="handle" data-pick="${k}"><circle r="24" fill="transparent"/><circle r="15" fill="#412f26" stroke="#ffac6a" stroke-width="2"/><text y="5" text-anchor="middle" font-size="15" fill="#ffbf8c" font-weight="bold">${k.toUpperCase()}</text></g>`).join('');
  $('blocks').innerHTML=s.walls.map(({kind,x,z,w,h},i)=>{
    const a=w*30,b=h*30,c=i===selected?'#fff6ba':'#9bb3b9';
    return `<g data-pick="wall" data-idx="${i}" transform="translate(${x*30-a/2} ${z*30-b/2})" class="handle">
      <rect width="${a}" height="${b}" rx="3" y="5" fill="#09171b"/>
      <rect width="${a}" height="${b}" rx="3" fill="${kind==='house'?'#3a4c5e':kind==='thin'?'#8ca2a6':'#536871'}" stroke="${c}" stroke-width="${i===selected?3:1.5}"/>
      <rect width="${a}" height="${b}" rx="3" fill="url(#hatch)"/>
      ${kind==='thin'?`<rect x="${Math.min(0,(a-26)/2)}" y="${Math.min(0,(b-26)/2)}" width="${Math.max(a,26)}" height="${Math.max(b,26)}" fill="transparent"/>`:`<text transform="translate(${a/2} ${b/2}) rotate(${h>w?-90:0})" text-anchor="middle" y="5" fill="#ebf4f5" font-size="15" font-weight="600">${kinds[kind].name} · ${Math.min(w,h)} m</text>`}</g>`;
  }).join('');
  $('rings').innerHTML=[5,10,18].map(r=>`<circle r="${r*30}" fill="none" stroke="#86d8c4" stroke-dasharray="3 8" opacity=".34"/>`).join('');
  transform('rings',s.listener);transform('listener',s.listener,-s.listener.yaw*180/Math.PI);drawMotion();
}
function drawMotion(now=performance.now()){
  const bot=position(s,clock.travel), weapon=hasGun()?weaponFor($('pattern').value):null;
  const info=acoustics(s,bot,legacy,$('echo').checked,weapon);
  const age=beat<0?1:Math.min(1,Math.max(0,(now-beat)/275));
  transform('bot',bot);$('pulse').setAttribute('r',16+age*20);$('pulse').setAttribute('opacity',1-age);
  const facing=Math.atan2(s.b.x-s.a.x,s.a.z-s.b.z)*180/Math.PI+(clock.travel/distance(s.a,s.b)%2>=1?180:0);
  $('nose').setAttribute('transform',`rotate(${facing})`);
  $('botname').setAttribute('y',bot.z<1.6?34:-26);
  const line=(points,c,dash)=>`<polyline points="${points.map(coords).join(' ')}" stroke="${c}" fill="none" stroke-width="2" stroke-dasharray="${dash}" opacity=".8"/>`;
  $('rays').innerHTML=!$('showRays').checked?'':line([s.listener,bot],!info.paths.length?'#8a9295':info.depth?'#ffa363':'#72e9c9','5 5')+
    (info.edge?line([s.listener,info.edge.c,info.edge.q,bot],'#f4e097','2 3'):'');
  $('state').textContent=mode==='both'&&info.d>STEP_RANGE?'脚步听距外 · 枪声'+info.status:info.status;
  $('state').classList.toggle('blocked',!!info.depth||!info.paths.length);
  $('distance').textContent=info.d.toFixed(1);$('depth').textContent=info.depth.toFixed(2);
  const relative=Math.atan2(bot.x-s.listener.x,s.listener.z-bot.z)+s.listener.yaw;
  const degrees=Math.round(Math.atan2(Math.sin(relative),Math.cos(relative))*180/Math.PI);
  $('bearing').textContent=info.d<.1?'重合':`${Math.abs(degrees)>90?'后':'前'}方 · ${degrees<0?'左':'右'} ${Math.abs(degrees)}°`;
  return bot;
}
function remember(previous){const h=histories[index];h.push(previous);if(h.length>40)h.shift()}
function install(next){s=layouts[index]=next;}
function change(next){
  if(!valid(next)){message('这里放不下。请避开听者、巡逻线、其他墙体和边界。',true);return false;}
  remember(s);install(next);return true;
}
function cancelEdit(){drag=null;tool='move';selected=-1;vertical=false;}
function refresh(){drawLayout();advice()}
for(const [i,[name]] of presets.entries()){
  const b=document.createElement('button');b.innerHTML=`<i>0${i+1}</i>${name}`;b.classList.toggle('on',i===0);
  b.onclick=()=>{
    index=i;s=layouts[i];cancelEdit();restart();refresh();
    for(const item of $('scenes').children)item.classList.toggle('on',b===item);
  };
  $('scenes').append(b);
}
for(const b of $('tools').querySelectorAll('[data-tool]'))b.onclick=()=>{cancelEdit();tool=b.dataset.tool;refresh()};
$('turn').onclick=()=>{
  if(tool!=='move'){vertical=!vertical;advice();return;}
  if(selected<0)return;
  const next=structuredClone(s),w=next.walls[selected];[w.w,w.h]=[w.h,w.w];
  if(change(next))refresh();
};
$('remove').onclick=()=>{
  if(selected<0)return;
  const next=structuredClone(s);next.walls.splice(selected,1);change(next);cancelEdit();refresh();
};
$('undo').onclick=()=>{const prev=histories[index].pop();if(prev){install(prev);cancelEdit();restart();refresh()}};
$('reset').onclick=()=>{change(scene(index));cancelEdit();restart();refresh()};
$('direction').oninput=()=>{s.listener.yaw=-Number($('direction').value)*Math.PI/180;drawLayout()};
$('game').onclick=()=>{legacy=true;stopVoices();drawLayout()};
$('lab').onclick=()=>{legacy=false;stopVoices();drawLayout()};
for(const b of $('sources').children)b.onclick=()=>{
  mode=b.dataset.mode;stopVoices();beat=-1;fireIn=.65;shotTake=0;drawLayout();
};
$('pattern').onchange=()=>{stopVoices();shotTake=0;fireIn=.65;drawMotion()};
$('auto').onchange=()=>{fireIn=.65};
$('showRays').onchange=()=>drawMotion();
$('echo').onchange=()=>drawMotion();
function mask(hidden){
  $('mask').hidden=!hidden;$('reading').hidden=hidden;$('hide').textContent=hidden?'显示地图':'遮住地图';
}
$('hide').onclick=()=>mask($('mask').hidden);$('reveal').onclick=()=>mask(false);
map.addEventListener('pointerdown',e=>{
  if(e.button!==0||drag)return;
  const p=locationOf(e);
  if(tool!=='move'){
    if(s.walls.length>=20){message('每张图最多 20 个障碍物，请先移除一个。',true);return;}
    const n=structuredClone(s),w=wall(tool,p.x,p.z);
    if(vertical)[w.w,w.h]=[w.h,w.w];
    n.walls.push(w);
    if(change(n)){cancelEdit();selected=n.walls.length-1;refresh();}
    return;
  }
  const node=e.target.closest('[data-pick]'),pick=node?.dataset.pick??'listener';
  selected=pick==='wall'?Number(node.dataset.idx):-1;
  const obj=selected>=0?s.walls[selected]:s[pick];
  drag={id:e.pointerId,pick,before:structuredClone(s),dx:node?obj.x-p.x:0,dz:node?obj.z-p.z:0,changed:false};
  map.setPointerCapture(e.pointerId);refresh();
  if(!node)move(e);
});
function move(e){
  if(!drag||e.pointerId!==drag.id)return;
  const p=locationOf(e),n=structuredClone(s),obj=selected>=0?n.walls[selected]:n[drag.pick];
  obj.x=p.x+drag.dx;obj.z=p.z+drag.dz;
  if(!valid(n)){message('不能穿墙、重叠或压住路线，已保留最后可用位置。',true);return;}
  drag.changed=true;install(n);refresh();
}
map.addEventListener('pointermove',move);
function end(e){
  if(!drag||e.pointerId!==drag.id)return;
  if(drag.changed)remember(drag.before);
  drag=null;controls();
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(event,end);
refresh();
