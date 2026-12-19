import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

const iron=0x303849, snow=0xe6e4ed, lacquer=0xb42d34, copper=0xd88a43, patina=0x207277, lamp=0xffbf77;
const pi=Math.PI;

// Roof furniture replaces the generic radio/HVAC cluster. Opposite silhouettes
// stay recognizable from both approaches, even with the signs out of view.
export function lodge(k,x,z,w,d,h){
  const run=w/2+.42,rise=run*.81,angle=Math.atan2(rise,run),length=Math.hypot(run,rise);
  const roof=frontage(k,x,z);
  for(const s of [-1,1]){
    const f=frontage(k,x,z,s<0?pi:0);
    const shape=new T.Shape();shape.moveTo(-run,0);shape.lineTo(run,0);shape.lineTo(0,rise);
    const g=new T.ExtrudeGeometry(shape,{depth:.18,bevelEnabled:false});
    f.geo(g,0,h+.17,d/2-.18,0x843433,'wood');g.dispose();
    for(let i=-2;i<=2;i++){
      const height=rise-.9-Math.abs(i)*.52;
      f.box(i*.64,h+.48+height/2,d/2+.03,.57,height,.1,iron,'metal');
      f.box(i*.64,h+.48+height/2,d/2+.09,.46,height-.15,.06,lamp,'emissive');
    }
    roof.tilt(s*run/2,h+.17+rise/2,0,length+.12,.38,d+.88,lacquer,'metal',0,-s*angle);
    roof.tilt(s*run/2,h+.41+rise/2,0,length+.15,.15,d+.69,snow,'pave',0,-s*angle);
    roof.box(s*run,h+.2,0,.24,.36,d+.96,lacquer,'metal');
    f.rod(-run,h+.11,d/2+.19,run,h+.11,d/2+.19,.116,0x5b3731,'wood');
    for(const end of [-1,1]){
      f.rod(end*run,h+.14,d/2+.24,0,h+rise+.16,d/2+.24,.13,0x6a352d,'wood');
      f.rod(end*(run-.59),h+.18,d/2+.13,end*1.69,h+rise-1.37,d/2+.13,.086,0x704334,'wood');
    }
    roof.rod(s*run,h+.17,-d/2-.51,s*run,h+.17,d/2+.51,.14,iron,'metal',10);
    for(let i=-3;i<=3;i++)roof.rod(s*(run-.48),h-.26,i,s*run,h+.07,i,.055,iron);
  }
  roof.box(0,h+rise+.43,0,.45,.32,d+1,lacquer,'metal');
  roof.box(1.96,h+rise-.28,-1.2,.86,2.86,.9,iron,'metal');
  roof.box(1.96,h+rise+1.15,-1.2,1.04,.22,1.08,copper,'metal');
  roof.cyl(1.96,h+rise+1.55,-1.2,.29,.29,.62,iron,'metal',12);
  roof.cyl(1.96,h+rise+1.94,-1.2,.11,.46,.22,0x644944,'metal',12);
}

// The meridian ring is a real thick rim, not a glowing alpha card.
export function meridian(k,x,z,h,r){
  const y=h+.93;
  k.cyl(x,h+.56,z,r,r+.22,.76,iron,'metal',32);
  k.sphere(x,y,z,r,r*.92,r,patina,'metal',3);
  k.cyl(x,y+.07,z,r+.07,r+.07,.24,copper,'metal',32);
  // Standing seams converge on the azimuth bearing at the crown.
  for(let i=0;i<14;i++){
    const a=i*pi/7;
    const at=t=>[x+r*Math.cos(a)*Math.cos(t),y+r*.92*Math.sin(t),z+r*Math.sin(a)*Math.cos(t)];
    for(let j=0;j<8;j++)k.rod(...at(j*.175),...at((j+1)*.175),.036,0x3a6664,'metal',5);
  }
  k.cyl(x,y+r*.93,z,r*.32,r*.36,.32,iron,'metal',20);
  k.cyl(x,y+r*1.005,z,r*.27,r*.27,.19,copper,'metal',20);
  const hoop=new T.TorusGeometry(1,.046,8,48);
  k.mesh(hoop,x,y,z,r*1.02,r*1.02,r*1.02,0,-.62,0,copper,'metal');
  const cy=y+1.48*r;
  k.mesh(hoop,x,cy,z,r*.81,r*.81,r*.81,0,-.62,0,copper,'metal');
  k.mesh(hoop,x,cy,z,r*.77,r*.77,r*.77,1.15,0,-.36,patina,'metal');
  hoop.dispose();
  k.rod(x-r*.41,cy-r*.87,z,x+r*.41,cy+r*.87,z,.043*r,iron,'metal');
  k.sphere(x,cy,z,r*.24,r*.24,r*.24,0xffb248,'metal',2);
  k.sphere(x+r*.41,cy+r*.87,z,r*.088,r*.088,r*.088,copper,'metal',1);
}

export function cableway(k){
  // Cross the western sightline beyond the north parapet, descending into the valley.
  const line=x=>15.8+.23*(x+15);
  for(const s of [-1,1]){
    k.rod(-14+s*3.7,0,-31,-14+s*.99,line(-14),-31,.56,lacquer);
    k.rod(-66,line(-66),-31+s*1.5,-14,line(-14),-31+s*1.5,.083,iron);
  }
  for(const h of [6,11,15.5])k.box(-14,h,-31,7-h*.32,.49,2.4,lacquer,'metal');
  for(const s of [-1,1]){
    k.rod(-14+s*2.68,6,-31,-14-s*1.84,11,-31,.14,iron);
    k.rod(-14+s*1.84,11,-31,-14-s*1.04,15.5,-31,.13,iron);
    k.rod(-14,14,-31,-14,15.9,-31+s*2.16,.19,iron);
  }
  k.box(-14,line(-14),-31,3.6,.68,4.8,iron,'metal');
  k.box(-14,line(-14)+.42,-31,3.8,.21,4.9,snow,'pave');
  for(const [x,z] of [[-25,-29.5],[-39,-32.5]]){
    const y=line(x)-3.8;
    k.rod(x,y+1.38,z,x,line(x),z,.17,iron);
    k.box(x,line(x),z,1.36,.38,.5,iron,'metal');
    k.box(x,y,z,4.6,3.1,2.8,lacquer,'metal');
    k.box(x,y+.34,z,4.68,1.57,2.88,0x25374c,'glass');
    for(const u of [-2.24,-.83,.83,2.24])k.box(x+u,y+.34,z,.14,1.64,2.94,lacquer,'metal');
    k.box(x,y-.57,z,4.65,.17,2.86,0xffca86,'metal');
    k.box(x,y+1.59,z,4.8,.2,3,snow,'pave');
    k.box(x,y-1.59,z,4.1,.19,2.52,iron,'metal');
    for(const s of [-1,1]){
      const f=frontage(k,x,z,s<0?pi:0);
      f.box(0,y-.06,1.485,.074,2.94,.055,iron,'metal');
      for(const u of [-.84,.84]){
        f.box(u,y-1.07,1.435,.065,.92,.09,iron,'metal');
        f.box(u*.36,y-.81,1.459,.29,.07,.085,iron,'metal');
        f.rod(u,y+1.64,.69,0,y+2.62,0,.08,iron);
      }
      f.box(0,y-1.62,1.32,1.96,.16,.51,iron,'metal');
      f.box(0,y+1.1,1.48,4.42,.094,.091,iron,'metal');
    }
  }
}

const enamel=0xc7c8bd, rubber=0x343b3f, rescue=0xbc573a, sampleBlue=0x87b8bc;

// A shallow work surface on screwed ledgers, not furniture in the walk lane.
function ledge(f,w,top,reach,color,material){
  f.box(0,top-.041,(reach+.027)/2,w,.082,reach-.027,color,material);
  for(const s of [-1,1]){
    const u=s*(w/2-.15);
    f.box(u,top-.175,.032,.088,.26,.104,iron,'metal');
    f.rod(u,top-.267,.066,u,top-.074,reach-.065,.029,iron,'metal',4);
  }
}

function breakBench(f){
  const top=.63;
  ledge(f,1.94,top,.43,0x9a6948,'wood');
  f.box(0,top-.041,.386,1.78,.092,.095,0x744b38,'wood');
  f.cyl(-.61,top+.161,.245,.099,.107,.327,0x476b62,'metal',10);
  f.cyl(-.61,top+.343,.245,.085,.088,.052,iron,'metal',10);
  f.cyl(-.61,top+.381,.245,.077,.085,.042,0xb4865c,'metal',10);
  f.cyl(-.61,top+.081,.245,.109,.111,.074,0xa49b75,'metal',10);
  for(const [u,v,c,s] of [[-.23,.273,enamel,1],[.095,.185,0x874047,.88]]){
    f.geo(cupBody,u,top-.003,v,c,'metal',s,s,s);
    f.cyl(u,top+.007*s,v,.060*s,.057*s,.02*s,c,'metal',10);
    f.cyl(u,top+.111*s,v,.065*s,.064*s,.01*s,0x6b4a38,'wood',10);
    f.geo(cupLoop,u+.077*s,top+.081*s,v,c,'metal',.042*s,.051*s,.042*s);
  }
  // A pair of used mitts, cuffs toward the door, left against the edge of the seat.
  for(const [u,y,v,c] of [[.54,top+.037,.279,0x746257],[.76,top+.048,.225,0x8d7463]]){
    f.ball(u,y,v,.08,.048,.125,c,'fabric',0);
    f.ball(u-.058,y-.008,v-.017,.043,.034,.067,c,'fabric',0);
    f.box(u,y-.012,v+.082,.128,.052,.087,0x544c45,'fabric');
  }
}

const cupBody=new T.LatheGeometry([
  [.059,0],[.063,.009],[.078,.133],[.081,.142],[.076,.151],
  [.068,.145],[.066,.129],[.056,.01],
].map(([r,y])=>new T.Vector2(r,y)),10);
const cupLoop=new T.TorusGeometry(1,.24,5,10);
const ropeLoop=new T.TorusGeometry(1,.095,5,14);

function rescueMark(f,u,y,v,size){
  f.box(u,y,v,.31*size,size,.024,enamel,'metal');
  for(const s of [-1,1])f.box(u+s*.3275*size,y,v,.345*size,.31*size,.024,enamel,'metal');
}

function rescueBay(f){
  // Folded rescue litter in a wall cradle; both rail ends seat into the lower clips.
  f.box(-.22,.20,.14,.79,.14,.30,iron,'metal');
  f.box(-.22,1.24,.034,.82,.109,.171,iron,'metal');
  f.box(-.22,.98,.178,.54,1.43,.09,rescue,'fabric');
  for(const s of [-1,1]){
    const u=-.22+s*.313;
    f.rod(u,.25,.205,u,1.68,.162,.039,0xa3a5a1,'metal',7);
    f.rod(u,.25,.205,u,.25,.122,.044,iron,'metal',6);
    f.box(u,1.24,.114,.131,.11,.158,iron,'metal');
    f.rod(u,1.53,.166,u,1.66,.163,.047,rubber,'fabric',6);
  }
  for(const [y,v] of [[.38,.198],[1.584,.166]])f.rod(-.52,y,v,.08,y,v,.032,iron,'metal');
  for(const y of [.62,1.14]){
    f.box(-.22,y,.222,.55,.095,.052,0x6b443c,'fabric');
    f.box(-.09,y,.252,.097,.094,.041,iron,'metal');
  }
  f.box(.56,1.43,.028,.47,.44,.161,0x9f3c32,'metal');
  rescueMark(f,.56,1.43,.12,.253);
  f.box(.56,.995,.035,.23,.18,.171,iron,'metal');
  f.rod(.56,.99,.099,.56,1.03,.267,.038,iron,'metal');
  for(const [u,y,v,roll] of [[.55,.822,.154,-.17],[.57,.813,.198,.10],[.56,.811,.24,-.04]]){
    f.geo(ropeLoop,u,y,v,0xbd8e58,'fabric',.159,.186,.163,roll);
  }
  f.rod(.67,.72,.218,.71,.51,.212,.025,0xa37d51,'fabric',5);
}

function mountainCache(f){
  // The spare trauma kit lives out of the doorway, in a weatherproof wall cabinet.
  f.box(0,.997,.046,.67,.71,.191,iron,'metal');
  f.box(0,.999,.171,.646,.684,.091,0x9b4d3d,'metal');
  f.box(0,1.351,.126,.706,.086,.281,0x673e35,'metal');
  rescueMark(f,-.067,1.037,.225,.245);
  f.box(.228,1,.224,.1,.24,.032,iron,'metal');
  for(const y of [.922,1.078])f.box(.228,y,.258,.078,.054,.071,iron,'metal');
  f.rod(.228,.919,.286,.228,1.082,.286,.022,0x8b969c,'metal',6);
  for(const y of [.756,1.237])f.box(-.307,y,.222,.085,.092,.067,iron,'metal');
}

// Extruded side profile: the curved tips are part of the ski, not floating caps.
const skiBlank=(()=>{
  const p=new T.Shape();
  p.moveTo(.024,0);p.lineTo(.027,.86);
  p.quadraticCurveTo(.027,.96,.089,1);p.lineTo(.104,.985);
  p.quadraticCurveTo(.066,.947,.066,.857);p.lineTo(.058,0);
  const g=new T.ExtrudeGeometry(p,{depth:.124,bevelEnabled:false,curveSegments:3});
  g.rotateY(-pi/2);g.translate(.062,0,0);
  return g;
})();

function skiRack(f){
  f.box(-.08,.098,.151,.91,.196,.29,0x604838,'wood');
  f.box(-.08,1.02,.052,.96,.132,.205,0x77563f,'wood');
  for(const [i,u] of [-.433,-.28,-.083,.074].entries()){
    const h=i<2?1.59:1.45,c=i<2?0xb47642:0x5e6562;
    f.geo(skiBlank,u,.191,.178,c,'metal',1,h,1);
    f.box(u,.275,.256,.145,.146,.099,iron,'metal');
    f.box(u,1.02,.156,.161,.128,.117,iron,'metal');
    f.box(u,.19+h*.83,.247,.122,.105,.04,enamel,'metal');
    for(const y of [.63,.87])f.box(u,y,.258,.1,.078,.075,rubber,'metal');
  }
  for(const [u,v,h] of [[.31,.197,1.42],[.46,.141,1.30]]){
    f.rod(u-.085,.017,v+.094,u,h,v,.02,0x8f846f,'metal',6);
    f.rod(u-.014,h-.21,v+.015,u+.001,h+.013,v-.001,.039,rubber,'fabric',6);
    f.cyl(u-.078,.14,v+.08,.065,.065,.027,iron,'metal',7);
    f.box(u-.025,.998,v-.074,.103,.105,.157,iron,'metal');
  }
}

function sampleTube(f,a,b,y,v,c){
  f.rod(a-.008,y,v,b+.008,y,v,.075,c,'metal',10);
  f.rod(a-.054,y,v,a+.026,y,v,.086,0x6e9295,'metal',10);
  f.rod(b-.028,y,v,b+.055,y,v,.086,0x657885,'metal',10);
  f.rod(a+.147,y,v,a+.265,y,v,.078,0xb3c4b9,'metal',10);
}

function sampleSleeves(f,workbench){
  const y=.86;
  if(workbench){
    ledge(f,1.18,y,.30,0x687f8b,'metal');
    f.box(-.204,y+.017,.185,.743,.048,.215,0x374d59,'metal');
    for(const u of [-.43,.045])f.box(u,y+.061,.19,.077,.122,.192,0x758b91,'metal');
    sampleTube(f,-.522,.085,y+.195,.198,sampleBlue);
    // The shallow tray protects a single core, with the capped transit case alongside.
    f.box(-.204,y+.066,.28,.743,.11,.033,0x597884,'metal');
    f.box(.393,y+.117,.181,.33,.244,.193,0x46656e,'metal');
    f.box(.393,y+.26,.181,.35,.065,.203,0x9db2b2,'metal');
    f.box(.393,y+.155,.282,.142,.069,.035,iron,'metal');
    f.box(-.10,1.38,.017,.73,.55,.146,0x37545d,'metal');
    f.box(-.10,1.38,.096,.61,.407,.021,0xadbdb9,'metal');
    f.box(-.10,1.574,.111,.235,.086,.045,iron,'metal');
    for(const [u,len] of [[-.176,.34],[-.139,.414],[-.201,.29]]){
      f.box(u,1.435-(.414-len)*.78,.111,len,.037,.014,0x657f86,'metal');
    }
  }else{
    // Transit rack: individual end collars on the clips, not another workbench.
    f.box(0,.775,.04,1.27,.77,.186,0x435b65,'metal');
    for(const [low,yy,c] of [[-.49,.59,0xa1b6bb],[-.48,.94,sampleBlue]]){
      f.box(-.42,yy,.121,.142,.2,.188,iron,'metal');
      f.box(.42,yy,.121,.142,.2,.188,iron,'metal');
      sampleTube(f,low,.47,yy,.223,c);
      f.box(-.42,yy,.281,.094,.18,.066,0x506b75,'metal');
      f.box(.42,yy,.281,.094,.18,.066,0x506b75,'metal');
    }
  }
}

function alpinePatches(k){
  const r=random(9157),moss=[0x555945,0x66644f,0x615c48],grass=[0x827458,0x928465,0x68664d];
  // Exposed spots in the wind scour between drifts, not a row of identical flower beds.
  // Mud, gravel and tight alpine mats remain low; only a few dried sedges break the snow line.
  for(const [side,z,len] of [[-1,17.13,1.69],[-1,8.84,.99],[-1,.74,1.29],[-1,-8.19,1.43],[-1,-17.02,.96],[1,16.89,1.26],[1,.08,1.52],[1,-8.43,1.82]]){
    const f=frontage(k,side*26,z,-side*pi/2),n=Math.round(len*4);
    for(let i=0;i<n;i++){
      const t=i/(n-1), u=(t-.5)*len+r()*.11,v=.205+r()*.13+Math.sin(pi*t)*.21;
      const spread=.65+.42*Math.sin(pi*t);
      f.ball(u,.011,v,.25*spread,.043+r()*.056,.15*spread,0x5e5c5a,'stone',0);
      f.ball(u-.04,.032,v+.025,.16*spread,.052+r()*.046,.12*spread,moss[Math.floor(r()*moss.length)],'leaf',0);
      if(i===1||i===n-2){
        for(let j=0;j<4;j++){
          const du=(r()-.5)*.21,dv=.07+r()*.09,h=.11+r()*.12;
          f.rod(u,.051,v,u+du,h,v+dv,.019,grass[j%grass.length],'leaf',3);
        }
      }
    }
  }
}

export function shiftChange(k){
  // Recess mounting hardware into the cabin shells. Keep detail in the wall
  // margin, clear of corners, vents and doors; no extra hitscan or movement blocks.
  breakBench(frontage(k,-10.24,13.247));
  rescueBay(frontage(k,-15.56,6.865,-pi/2));
  mountainCache(frontage(k,-15.847,-7.14,-pi/2));
  skiRack(frontage(k,-7.953,6.85,pi/2));
  sampleSleeves(frontage(k,16,12.35,pi/2),true);
  sampleSleeves(frontage(k,9.553,7.44,-pi/2),false);
  sampleSleeves(frontage(k,9.95,-13.047,pi),false);
  alpinePatches(k);
}
