// Schedule the public game cues on one clock. Keep the live level relationships
// intact, including compressors, overlapping tails and the automatic-fire cadence.
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { eyeHeight } from '../src/player-collision.js';
import { shotSpatial, stepSpatial } from '../src/footsteps.js';

// Short, unnormalised demo at game volume: start with rifle fire so listeners
// don't turn up quiet distant steps just before a shot.
export function footstepPreview(preview) {
  const cues = [];
  for (const [t,...args] of preview.cues) {
    if (t < 10) cues.push([t,...args]);
    if (t >= 30 && t < 40) cues.push([t-20,...args]);
  }
  const fire = 21;
  cues.push([fire,'shot','sniper'],[fire,'step',.89,'stone']);
  for (let i=-3;i<=3;i++) {
    cues.push([fire+i*1.45/5.35,'enemyStep',5-i*1.45,.8,5.35,{id:3,surface:'stone'}]);
  }
  return {seconds:24, cues:cues.sort((a,b)=>a[0]-b[0])};
}

export function audioPreview() {
  const cues=[], chapters=[];
  const chapter=(time,name)=>chapters.push([time,name]);
  const play=(time,name,...args)=>cues.push([time,name,...args]);
  const listener={x:0,y:0,z:0,yaw:0};
  const surfaces=['stone','metal','wood','snow','grit','wet'];
  const {rifle,sniper}=LAN_WEAPONS;
  const contact=(time,surface,pan,weapon='rifle')=>play(time,'impact',{surface,pan,distance:2},weapon);
  function fire(t,n=1,weapon='rifle',surface='stone') {
    for(let i=0;i<n;i++) {
      const at=t+i*rifle.cadence;
      play(at,'shot',weapon);
      play(at,'casing',surface,eyeHeight(),weapon==='sniper');
    }
  }
  function pass(t,side) {
    const path=shotSpatial(listener,{x:side*7,y:1.66,z:-10},{x:-side*.92,y:1.57,z:2});
    play(t,'enemyShot',path.distance,path.pan,'rifle',path);
  }

  chapter(0,'模拟交火 · 左侧湿地脚步，右侧来枪擦过，步枪还击，换弹后右侧金属脚步靠近');
  play(.1,'ambience','cyber');
  for(let i=0;i<10;i++) play(.22+.27*i,'enemyStep',12-i,-.86,5.35,{id:1,surface:'wet'});
  pass(1.68,1); contact(1.68,'metal',-.52);
  play(1.78,'enemyShot',12,.56,'rifle');
  fire(2.02,7,'rifle','wet');
  play(2.02+4*rifle.cadence,'hit');
  play(2.02+6*rifle.cadence,'hit',true);
  play(2.02+6*rifle.cadence,'kill',1,{weapon:'rifle',style:'tactical',quality:'full',head:true});
  play(3.08,'reload',rifle.reload);
  for(let i=0;i<7;i++) play(4.05+.228*i,'step',1.21,'wet');
  play(5.68,'step',.89,'wet','jump');
  play(6.33,'step',.89,'metal','land');
  for(let i=0;i<8;i++) play(6.48+.27*i,'enemyStep',12-i,.8,5.35,{id:2,surface:'metal',occluded:i<3});
  pass(7.74,-1); play(7.83,'enemyShot',8,-.65); play(7.83,'hurt',-.65);
  fire(8.03,6,'rifle','metal'); play(8.03+4*rifle.cadence,'hit');
  play(8.03+5*rifle.cadence,'kill',2,{weapon:'rifle',style:'tactical',quality:'full'});

  chapter(10,'六种地面 · 每两秒换一次，依次为石面、金属、木面、积雪、砂砾、湿地');
  surfaces.forEach((s,i)=>{
    for(let j=0;j<6;j++) play(10.2+2*i+.27*j,'step',.89,s);
  });
  chapter(22,'本人移动 · 蹲走、瞄准走、普通走、冲刺、木面起跳和石面落地');
  for(const [t,n,gain,dt] of [[22.1,3,.38,1.45/2.32],[24,4,.59,1.18/3],[25.8,5,.89,1.45/5.35],[27.35,6,1.21,1.61/7.05]]) {
    for(let i=0;i<n;i++) play(t+i*dt,'step',gain,'stone');
  }
  play(28.82,'step',.89,'wood','jump'); play(29.47,'step',.89,'stone','land');
  chapter(30,'敌人经过 · 从左远处走近，在前方横穿，向右远离');
  for(let i=-11;i<=11;i++) {
    const path=stepSpatial(listener,{x:i*1.45,y:0,z:-2.8});
    play(33.18+i*1.45/5.35,'enemyStep',path.distance,path.pan,5.35,path);
  }
  chapter(36.5,'五米脚步 · 正前、隔墙、正后，每组走三步');
  [{},{occluded:true},{rear:1}].forEach((path,i)=>{
    for(let j=0;j<3;j++) play(36.58+i+.27*j,'enemyStep',5,0,5.35,path);
  });
  chapter(40,'步枪 · 取枪、检视、瞄准、单发、连射、空仓、换弹，敌枪左近右远');
  play(40.05,'equip','rifle'); play(40.51,'inspectGun','rifle'); play(41.03,'scope',true,false);
  fire(41.41); fire(42.44,8); play(43.17,'scope',false,false);
  play(43.7,'empty'); play(43.99,'reload',rifle.reload);
  play(45.26,'enemyShot',8,-.8); play(45.88,'enemyShot',40,.8);
  chapter(46.5,'狙击枪 · 取枪、检视、开镜、击发、退镜、枪机、装填，敌枪右近左远');
  play(46.56,'equip','sniper'); play(47.21,'inspectGun','sniper');
  play(47.78,'scope',true,true); fire(48.22,1,'sniper'); play(48.31,'scope',false,true);
  play(49.83,'reload',sniper.reload);
  play(52.1,'enemyShot',8,.8,'sniper'); play(53.48,'enemyShot',40,-.8,'sniper');
  chapter(55,'弹着与弹壳 · 按六种地面顺序左右交替，随后为硬地与软地的落壳');
  surfaces.forEach((s,i)=>contact(55.15+i*.5,s,i%2 ? .7 : -.7));
  play(57.72,'casing','metal',eyeHeight(),false); play(58.52,'casing','snow',eyeHeight(),true);
  chapter(60,'刀 · 展刀、翻刀、轻挥、重挥、左侧来刀、刮金属、命中');
  play(60.12,'equip','knife'); play(60.83,'inspectKnife');
  play(61.39,'slash'); play(61.94,'slash',true); play(62.76,'remoteSlash',2,-.85);
  play(63.32,'slash'); contact(63.47,'metal',.5,'knife');
  play(64,'slash',true); play(64.22,'hit',false,'knife');
  chapter(65,'战斗反馈 · 躯干命中、爆头、左侧受伤、右侧致死、重生');
  play(65.11,'hit'); play(65.76,'hit',true); play(66.41,'hurt',-1);
  play(67.08,'hurt',1); play(67.08,'death'); play(69.08,'spawn');
  chapter(70,'击杀 · 五档连杀音阶，随后依次为灰烬、冰晶、矩阵、电弧、虚空、圣羽');
  for(let i=1;i<=5;i++) play(70.12+(i-1)*.52,'kill',i);
  const finishes=[['rifle','tactical'],['rifle','luminous'],['rifle','shadow'],
    ['sniper','tactical'],['sniper','shadow'],['sniper','luminous']];
  finishes.forEach(([weapon,style],i)=>play(72.98+i*.81,'kill',Math.min(5,i+1),{weapon,style,head:i%2===1,quality:'full'}));
  chapter(78,'环境近听 · 每两秒换图，依次为余烬港、夜汐枢纽、雪岭观测站、赤岩遗迹、云端温室、弧光夜市');
  ['harbor','cyber','ridge','ruins','garden','arcade'].forEach((id,i)=>play(78.08+i*2,'ambience',id));
  chapter(90,'菜单和对局 · 选择、取消、确认、错误、领先、落后、最后十秒、未夺冠、胜利');
  ['select','close','confirm','error'].forEach((kind,i)=>play(90.12+.42*i,'ui',kind));
  ['lead','behind','clock','end','win'].forEach((kind,i)=>play(92+[0,.58,1.16,1.93,3][i],'round',kind));
  return {seconds:96,cues:cues.sort((a,b)=>a[0]-b[0]),chapters};
}
