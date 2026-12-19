import * as T from 'three';

const timber=0x78543e, endgrain=0xa5845c, reed=0xb39565, dark=0x514238;
const blue=0x567c75, linen=0xc0a987, madder=0x9b5e50, clay=0xab7055;
const bedrock=0xa96749, rock=0xb87954, pale=0xc69a6f, old=0xb19372;
const TAU=Math.PI*2;

// Local coordinates: u is the long axis, v the short axis, both in [-1,1];
// y is in [0,1]. Even the trim is authored inside the unchanged collision hull.
function frame(k,x,z,w,d,h){
  const turn=d>w, a=Math.max(w,d)/2, b=Math.min(w,d)/2, yaw=turn?Math.PI/2:0;
  const px=(u,v)=>x+(turn?v*b:u*a), pz=(u,v)=>z+(turn?-u*a:v*b);
  const geometry=(g,v,c,m)=>{
    k.mesh(g,px(0,v),0,pz(0,v),a,h,b,0,yaw,0,c,m);
    g.dispose();
  };
  return {
    geometry,
    box(u,y,v,du,dy,dv,c,m){k.box(px(u,v),y*h,pz(u,v),du*a,dy*h,dv*b,c,m,yaw);},
    rod(u,y,v,U,Y,V,r,c,m='wood',s=6){k.rod(px(u,v),y*h,pz(u,v),px(U,V),Y*h,pz(U,V),r,c,m,s);},
    lathe(u,y,v,profile,r,height,c,m,n=10){
      const g=new T.LatheGeometry(profile.map(([x,Y])=>new T.Vector2(x,Y)),n);
      k.mesh(g,px(u,v),y*h,pz(u,v),r,height*h,r,0,0,0,c,m);
      g.dispose();
    },
  };
}

function prism(f,points,back,front,c,m='stone',hole){
  const shape=new T.Shape(points.map(([u,y])=>new T.Vector2(u,y)));
  if(hole)shape.holes.push(new T.Path(hole.map(([u,y])=>new T.Vector2(u,y))));
  f.geometry(new T.ExtrudeGeometry(shape,{depth:front-back,bevelEnabled:false}),back,c,m);
}

// Continuous chamfered footprint, with battered faces or a broad usable top.
// Ring: [height, left, right, back, front]. Quads have explicit flat normals.
function course(f,rings,c,m='stone',chamfer=.065){
  const verts=[], outline=([y,l,r,b,t])=>{
    const e=Math.min(chamfer,(r-l)*.25,(t-b)*.25);
    return [[l+e,y,b],[r-e,y,b],[r,y,b+e],[r,y,t-e],
      [r-e,y,t],[l+e,y,t],[l,y,t-e],[l,y,b+e]];
  };
  const face=points=>{
    for(let i=2;i<points.length;i++)verts.push(...points[0],...points[i-1],...points[i]);
  };
  let lo=outline(rings[0]);
  face(lo);
  for(const ring of rings.slice(1)){
    const hi=outline(ring);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      face([lo[i],hi[i],hi[j],lo[j]]);
    }
    lo=hi;
  }
  face(lo.reverse());
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  g.computeVertexNormals();
  f.geometry(g,0,c,m);
}

// Low-sided market vessels. Closed bases and inset interiors, not dark decals.
const basketProfile=[[0,0],[.72,0],[.85,.08],[1,.82],[1,.96],[.88,1],[.85,.83],[.71,.16],[0,.16]];
const jarProfile=[[0,0],[.58,0],[.75,.10],[1,.40],[.92,.61],[.51,.82],[.47,.92],[.56,.94],
  [.56,1],[.41,1],[.35,.88],[.40,.77],[.75,.58],[.82,.36],[.55,.13],[0,.13]];
function goods(f,u,y,v,r,h,c,basket=false){
  f.lathe(u,y,v,basket?basketProfile:jarProfile,r,h,c,basket?'wood':'plaster');
}

function wheelHouse(f){
  // The stationary wheel sits against a solid, battered stone headrace.
  prism(f,[[-.99,0],[.99,0],[.98,.76],[.72,.77],[.51,.86],[.13,.87],[-.21,.82],[-.53,.78],[-.98,.71]],-.987,.731,bedrock);
  prism(f,[[-.99,0],[.99,0],[.99,.24],[.71,.30],[-.79,.34],[-.985,.25]],.49,.97,rock);
  prism(f,[[-.983,.18],[-.464,.22],[-.489,.66],[-.64,.763],[-.979,.713]],.68,.984,pale);
  prism(f,[[.665,.19],[.991,.17],[.982,.752],[.76,.768],[.676,.61]],.67,.987,rock);
  const u=.10,y=.54,rx=.54,ry=.46,n=12;
  const point=(i,r)=>[u+Math.cos(i*TAU/n)*rx*r,y+Math.sin(i*TAU/n)*ry*r];
  const circle=r=>Array.from({length:n},(_,i)=>point(i+.5,r));
  for(const [v,V] of [[.60,.69],[.855,.943]]){
    prism(f,circle(1),v,V,timber,'wood',circle(.79));
  }
  for(let i=0;i<n;i++){
    prism(f,[point(i-.17,.78),point(i+.18,.78),point(i+.18,1),point(i-.17,1)],.67,.90,endgrain,'wood');
  }
  for(let i=0;i<6;i++){
    const [U,Y]=point(i*2+.5,.89);
    f.rod(u,y,.867,U,Y,.869,.048,timber);
  }
  f.rod(u,y,.45,u,y,.985,.112,endgrain,'wood',8);
  // The descending feed chute enters the wheel on the uphill side.
  prism(f,[[-.96,.71],[-.92,.82],[-.32,.74],[-.20,.67],[-.36,.64]],.54,.78,endgrain,'wood');
}

function sluice(f){
  // Reused boat timber: upturned ends, curved bottom and a split open trough above a solid base.
  prism(f,[[-.98,0],[.97,0],[.98,.78],[.82,.78],[.69,.68],[-.58,.68],[-.79,.77],[-.98,.83]],-.953,.954,0x9e7759);
  for(const side of [-1,1]){
    const back=side>0?.79:-.989, front=side>0?.987:-.81;
    prism(f,[[-.98,.69],[-.98,.97],[-.80,.99],[-.60,.86],[.51,.76],[.78,.79],[.98,.92],
      [.98,.69],[.72,.58],[-.61,.65]],back,front,timber,'wood');
    prism(f,[[-.925,.79],[-.65,.72],[.55,.65],[.89,.74],[.93,.79],[.56,.70],[-.64,.77]],
      side>0?.953:-.999,side>0?.999:-.955,endgrain,'wood');
  }
  for(const [u,y] of [[-.69,.782],[-.34,.722],[.10,.708],[.54,.72]]){
    f.box(u,y,0,.14,.10,1.86,endgrain,'wood');
  }
  prism(f,[[-.56,.708],[.39,.69],[.63,.72],[.52,.653],[-.59,.666]],-.64,.64,blue,'plaster');
  prism(f,[[.64,.24],[.92,.04],[.98,.13],[.89,.65],[.77,.70]],.91,.995,timber,'wood');
}

function dyeRack(f){
  // Two wide lengths of drying cloth wrap a full clay-backed dye screen.
  prism(f,[[-.99,0],[.99,0],[.99,.74],[.74,.78],[.57,.91],[-.55,.87],[-.97,.78]],-.965,.876,0x9e795f,'plaster');
  for(const [u,c,Y] of [[-.45,blue,.946],[.44,0x849387,.89]]){
    prism(f,[[u-.43,.23],[u+.37,.18],[u+.43,Y-.048],[u-.43,Y]],.74,.908,c,'fabric');
    prism(f,[[u-.42,.23],[u+.37,.18],[u+.368,.25],[u-.421,.31]],.883,.934,c===blue?0x789499:0x9aa591,'fabric');
  }
  f.rod(-.88,.954,.805,.91,.891,.805,.067,timber);
  prism(f,[[-.982,.07],[-.87,.05],[-.77,.925],[-.85,.982],[-.963,.91]],.77,.99,endgrain,'wood');
  prism(f,[[.79,.028],[.94,.04],[.95,.922],[.84,.94]],.77,.986,timber,'wood');
}

function fullersBench(f){
  // A sloped timber hand-work table with a low apron and coils on its top shelf.
  course(f,[[0,-.98,.98,-.986,.986],[.55,-.985,.984,-.98,.985],[.76,-.968,.961,-.96,.95]],0x9d7b5a,'plaster');
  prism(f,[[-.98,.71],[.98,.696],[.98,.81],[.43,.834],[-.67,.95],[-.98,.93]],-.981,.984,timber,'wood');
  prism(f,[[-.947,.89],[-.53,.911],[.13,.838],[.71,.786],[.87,.788],[.87,.835],[.10,.879],[-.54,.962],[-.947,.97]],
    .48,.98,endgrain,'wood');
  for(const [u,y,v,r,h] of [[-.28,.883,-.39,.19,.096],[.31,.838,-.35,.23,.12],[.68,.813,.14,.16,.102]]){
    f.lathe(u,y,v,[[.54,0],[.92,0],[1,.35],[.93,.81],[.79,1],[.53,.91],[.47,.47],[.54,0]],r,h,reed,'wood',10);
  }
  prism(f,[[-.68,.07],[-.54,.07],[-.14,.70],[-.24,.74]],.96,.998,timber,'wood');
}

function marketAwning(f){
  // Broad canvas canopy and solid stacked goods leave no fake walk-through.
  course(f,[[0,-.986,.985,-.985,.986],[.66,-.984,.984,-.981,.983],[.76,-.97,.973,-.93,.94]],0x9b785c,'wood');
  const fabric=[[-.983,.77],[-.67,.86],[-.29,.91],[.13,.886],[.58,.966],[.97,.984],
    [.98,.904],[.62,.882],[.14,.795],[-.29,.833],[-.69,.777],[-.98,.701]];
  prism(f,fabric,-.984,.987,0x964537,'fabric');
  for(const v of [-.91,.92]){
    for(const [u,top] of [[-.91,.778],[-.28,.89],[.37,.91],[.92,.963]]){
      f.rod(u,.04,v,u,top,v,.067,timber);
      f.rod(u,top-.135,v,u,top-.085,v,.077,reed,'fabric');
    }
  }
  for(let i=0;i<6;i++){
    const u=.42+i*.084;
    f.rod(u,.794,-.72,u,.794,.79,.088,[reed,blue,linen,madder][i%4],'fabric',9);
  }
  // Broad folded bolts drape over the counter; no thin pinstripes.
  for(const [u,y,w,h,c] of [[-.62,.23,.44,.43,linen],[-.10,.30,.49,.46,blue],[.53,.19,.48,.49,0xb98865]]){
    prism(f,[[u-w*.5,y],[u+w*.5,y+.02],[u+w*.48,y+h],[u-w*.48,y+h-.026]],.951,.985,c,'fabric');
    for(const t of [.035,.125])f.box(u,y+t,.99,w*.94,.021,.014,c===linen?madder:linen,'fabric');
    for(let i=-2;i<=2;i++){
      const a=u+i*w*.157, b=y+.079;
      prism(f,[[a-.025,b],[a,b+.028],[a+.025,b],[a,b-.028]],.975,.998,c===linen?blue:linen,'fabric');
    }
    for(let i=0;i<9;i++){
      const a=u+w*(i-4)/10;
      f.rod(a,y+.023,.973,a-.007,y-.028-(i%2)*.014,.981,.013,c,'fabric',5);
    }
  }
}

function potteryCounter(f){
  // A stepped adobe counter, bulging earthen vessels and a warm, low reed roof at one end.
  course(f,[[0,-.985,.985,-.986,.988],[.62,-.984,.981,-.97,.977],[.727,-.973,.98,-.963,.975]],0xad8967,'plaster');
  prism(f,[[-.985,.717],[.982,.715],[.982,.768],[.31,.779],[-.07,.82],[-.98,.822]],-.988,.988,timber,'wood');
  prism(f,[[-.979,.811],[-.97,.927],[-.55,.982],[-.23,.932],[.01,.85],[.03,.802],[-.38,.897]],-.965,.92,reed,'wood');
  goods(f,.39,.774,.24,.365,.226,clay);
  goods(f,.752,.766,-.09,.31,.182,linen,true);
  goods(f,.37,.773,-.56,.22,.155,0xa37959);
  prism(f,[[.05,.09],[.184,.09],[.88,.54],[.89,.616],[.75,.604]],.963,.995,endgrain,'wood');
}

function clothBundles(f){
  course(f,[[0,-.983,.986,-.983,.983],[.58,-.986,.982,-.983,.985],[.71,-.96,.97,-.96,.96]],0xad896b,'wood');
  // Laid on end: shortened corners, nearly level bale tops, two broad straps across each load.
  for(const [lo,hi,c,Y] of [[-.988,-.12,linen,.974],[-.096,.982,blue,.969]]){
    course(f,[[.688,lo+.024,hi-.027,-.956,.965],[.77,lo,hi,-.986,.983],
      [.917,lo,hi,-.985,.984],[Y,lo+.033,hi-.038,-.955,.953]],c,'fabric',.11);
    for(const t of [.26,.71]){
      const u=lo+(hi-lo)*t;
      f.box(u,Y+.002,0,.089,.032,1.91,0x977c5f,'fabric');
      prism(f,[[u-.047,.745],[u+.045,.746],[u+.045,.918],[u-.047,.919]],.974,.995,0x977c5f,'fabric');
    }
  }
}

function fracture(f,shape){
  prism(f,shape,-.985,.907,bedrock);
  prism(f,[[-.975,.04],[-.972,.40],[-.61,.48],[-.21,.63],[.23,.57],[.64,.68],[.97,.73],[.987,.42],
    [.62,.47],[.18,.38],[-.31,.44],[-.66,.31],[-.86,.26]],.819,.982,rock);
}

function splitRidge(f){
  fracture(f,[[-.993,0],[.992,0],[.98,.743],[.71,.816],[.42,.99],[.16,.955],[-.015,.85],
    [-.09,.925],[-.32,.9],[-.55,.862],[-.76,.779],[-.989,.725]]);
  prism(f,[[-.931,.724],[-.55,.853],[-.32,.889],[-.115,.914],[-.05,.785],[-.35,.768],[-.62,.655],[-.973,.57]],.84,.957,pale);
  prism(f,[[.09,.735],[.172,.927],[.413,.98],[.695,.804],[.749,.774],[.65,.705],[.28,.684]],.85,.932,0xb7865d);
}

function headFragment(f){
  fracture(f,[[-.993,0],[.986,0],[.987,.748],[.739,.785],[.553,.91],[.22,1],[-.287,.943],
    [-.46,.864],[-.64,.79],[-.983,.751]]);
  // A battered brow, nose bridge and chin on a larger rough fragment.
  prism(f,[[-.53,.39],[-.64,.56],[-.59,.765],[-.36,.899],[.12,.965],[.41,.886],[.57,.745],
    [.51,.624],[.59,.526],[.40,.4],[.21,.28],[-.15,.30],[-.31,.37]],.84,.944,pale);
  prism(f,[[-.515,.714],[-.329,.747],[-.124,.711],[-.071,.556],[-.017,.52],
    [.078,.533],[.12,.703],[.278,.748],[.474,.73],[.468,.66],[.19,.648],[.15,.491],
    [.025,.447],[-.136,.497],[-.183,.641],[-.494,.642]],.925,.996,0xb58661);
  prism(f,[[-.24,.42],[-.04,.424],[.195,.403],[.256,.362],[.12,.375],[-.194,.376]],.935,.973,0xa47757);
}

function quarryCut(f){
  fracture(f,[[-.994,0],[.99,0],[.99,.79],[.801,.85],[.57,.946],[.27,.978],[-.05,.97],
    [-.292,.893],[-.353,.824],[-.63,.846],[-.756,.774],[-.988,.75]]);
  // A half-cut column drum in the bedrock; hand wedges line only the open cut.
  const u=.31,y=.62,r=.37;
  const arc=Array.from({length:10},(_,i)=>[u+Math.cos(i*TAU/10)*r*1.17,y+Math.sin(i*TAU/10)*r*.89]);
  prism(f,arc,.843,.964,old);
  for(const [U,Y] of [[-.57,.71],[-.40,.68],[-.228,.645]]){
    prism(f,[[U-.056,Y+.047],[U+.074,Y+.025],[U+.032,Y-.024],[U-.044,Y-.021]],.869,.991,0x816951,'wood');
  }
  prism(f,[[-.945,.035],[-.68,.048],[-.26,.354],[-.45,.391],[-.72,.279]],.893,.996,pale);
}

function fallenHand(f){
  course(f,[[0,-.985,.983,-.986,.987],[.61,-.983,.982,-.982,.982],[.92,-.92,.96,-.942,.953]],bedrock);
  prism(f,[[-.89,.8],[-.77,.966],[-.29,.987],[.10,.971],[.33,.933],[.83,.934],
    [.945,.83],[.782,.72],[.585,.69],[.343,.685],[.139,.563],[-.25,.61],[-.50,.71]],.63,.986,pale);
  for(const [u,Y] of [[.07,.834],[.35,.867],[.61,.881]]){
    prism(f,[[u-.039,.734],[u+.04,.725],[u+.087,Y],[u+.031,Y+.044]],.97,.999,0xa67855);
  }
}

function brokenCrown(f){
  course(f,[[0,-.986,.983,-.983,.984],[.51,-.985,.984,-.98,.985],[.894,-.951,.92,-.941,.931]],rock);
  prism(f,[[-.973,.462],[-.93,.85],[-.67,.982],[-.43,.896],[-.29,.985],[-.05,.961],[.07,.844],
    [.29,.974],[.488,.94],[.608,.82],[.87,.874],[.958,.67],[.706,.51]],.68,.986,pale);
  prism(f,[[-.887,.555],[-.63,.557],[.414,.61],[.826,.727],[.864,.802],[.48,.715],[-.62,.644],[-.898,.633]],.954,.998,0xb47d53);
}

function fallenLintel(f){
  course(f,[[0,-.99,.989,-.989,.989],[.56,-.986,.99,-.986,.983],[.736,-.955,.974,-.967,.977]],0x98765b);
  // The broken lintel rests diagonally on two sealed stone piers, not over an open passage.
  prism(f,[[-.982,.59],[-.964,.822],[-.565,.90],[.23,.973],[.478,1],[.685,.914],[.923,.907],
    [.941,.735],[.75,.680],[.36,.735],[-.23,.66]],-.984,.988,old);
  prism(f,[[-.85,.045],[-.58,.04],[-.52,.581],[-.565,.761],[-.82,.72],[-.92,.632]],.938,.994,pale);
  prism(f,[[.48,.074],[.79,.054],[.87,.75],[.66,.759],[.519,.582]],.948,.997,0xb48c67);
}

function northernStep(f){
  // Long intact stone dais with a square shoulder and one sheared end.
  course(f,[[0,-.989,.986,-.987,.987],[.42,-.987,.985,-.985,.982],[.747,-.967,.962,-.974,.971]],0x9e7f63);
  prism(f,[[-.982,.681],[-.98,.803],[-.88,.868],[-.67,.858],[-.64,.944],[-.44,.945],[-.41,.992],
    [.214,.992],[.24,.939],[.65,.939],[.668,.853],[.85,.849],[.983,.788],[.983,.68]],-.988,.989,old);
  prism(f,[[-.88,.215],[-.45,.214],[-.39,.29],[.48,.288],[.617,.355],[.884,.351],[.88,.418],
    [.541,.419],[.45,.354],[-.428,.353],[-.48,.278],[-.88,.28]],.965,.996,pale);
}

function tiltedStela(f){
  course(f,[[0,-.988,.986,-.987,.988],[.62,-.981,.987,-.984,.984],[.761,-.96,.97,-.966,.97]],0x9a795d);
  // Top of a single displaced monolith, visible above the foundation rather than stacked ashlar.
  prism(f,[[-.976,.709],[-.927,.781],[-.584,.843],[-.446,.881],[-.29,.996],[-.002,.973],[.31,.89],
    [.725,.852],[.972,.794],[.981,.723],[.746,.621],[.066,.641],[-.48,.678]],-.982,.987,pale);
  prism(f,[[-.81,.201],[-.56,.208],[.11,.522],[.24,.6],[.179,.644],[.028,.622],[-.28,.47],[-.755,.29]],
    .956,.993,0xad8765);
}

function jumpDais(f){
  course(f,[[0,-.985,.986,-.988,.988],[.58,-.985,.986,-.985,.987],
    [.78,-.986,.986,-.988,.988],[.997,-.938,.947,-.933,.934]],old,'stone',.125);
  // The exposed fracture is a dull stone sliver along one side; the jump top stays flat.
  prism(f,[[-.77,.425],[-.45,.501],[-.38,.579],[-.24,.58],[-.33,.54],[-.40,.428],[-.75,.352]],.974,.999,0xa98766);
}

function offeringTable(f){
  course(f,[[0,-.982,.982,-.98,.983],[.21,-.984,.983,-.98,.985],
    [.63,-.942,.949,-.966,.966],[.765,-.981,.982,-.982,.983],
    [.931,-.983,.984,-.986,.986],[.997,-.918,.902,-.934,.932]],old,'stone',.135);
  prism(f,[[-.96,.13],[-.71,.109],[-.48,.291],[-.42,.497],[-.20,.738],[-.39,.731],[-.52,.587],[-.64,.348]],.929,.993,0xa48160);
}

export function districtCover(k,[x,z,w,d,h,kind,variant]){
  if(kind==='vat')return;
  const f=frame(k,x,z,w,d,h);
  // Districts come from the existing layout, not the old shared carving name.
  if(h<1.5){
    if(z>0)return x<0?clothBundles(f):fallenHand(f);
    if(x>10)return brokenCrown(f);
    return h<1?jumpDais(f):offeringTable(f);
  }
  if(x<-16)return variant==='pool'?sluice(f):wheelHouse(f);
  if(x>16)return z<0?quarryCut(f):headFragment(f);
  if(z<-16)return variant==='full'?northernStep(f):tiltedStela(f);
  if(z<0)return fallenLintel(f);
  if(z>10)return x<0?fullersBench(f):variant==='dawn'?potteryCounter(f):marketAwning(f);
  return x<0?dyeRack(f):splitRidge(f);
}
