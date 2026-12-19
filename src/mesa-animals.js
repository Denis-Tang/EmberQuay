import * as T from 'three';
import {frontage} from './facades.js';

const tau=Math.PI*2, sides=[-1,1];
const basalt=0x4e4a43, jackalStone=0x544841, graywacke=0x59625a;
const gold=0xad8545, rimGold=0xc5a064, lapis=0x4c6668, carnelian=0x9c634c;
const kohl=0x38342e, eyeStone=0xbcaa89;

function sculpt(f,points,triangles,color){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
  g.setIndex(triangles);g.computeVertexNormals();
  if(typeof color==='number')f.geo(g,0,0,0,color);
  else{
    // Partition an already smoothed surface: the inlay is part of the stone,
    // not a second skin competing for the same depth.
    const groups=new Map();
    for(let i=0;i<triangles.length;i+=3){
      const c=color(i/3);
      if(!groups.has(c))groups.set(c,[]);
      groups.get(c).push(triangles[i],triangles[i+1],triangles[i+2]);
    }
    for(const [c,idx] of groups){
      const p=[],n=[],used=new Map();
      const index=idx.map(j=>{
        if(!used.has(j)){
          used.set(j,p.length/3);
          p.push(...points[j]);
          n.push(...g.attributes.normal.array.subarray(j*3,j*3+3));
        }
        return used.get(j);
      });
      const part=new T.BufferGeometry();
      part.setAttribute('position',new T.Float32BufferAttribute(p,3));
      part.setAttribute('normal',new T.Float32BufferAttribute(n,3));part.setIndex(index);
      f.geo(part,0,0,0,c);part.dispose();
    }
  }
  g.dispose();
}

// Rings wind from the right flank towards the face. Loft profiles describe
// the actual silhouette, including the volume behind each carved front.
function loft(f,rings,color,closed=true){
  const n=rings[0].length,last=(rings.length-1)*n,idx=[];
  for(let at=0;at<last;at+=n)for(let i=0;i<n;i++){
    const a=at+i,b=at+(i+1)%n;
    idx.push(a,a+n,b+n,a,b+n,b);
  }
  if(closed)for(let i=1;i<n-1;i++)idx.push(0,i,i+1,last,last+i+1,last+i);
  sculpt(f,rings.flat(),idx,color);
}

// [height, half width, rear, front, x center] or, along +Z, [z, width, low, high, x].
function profile(f,rows,color,n=10,alongZ=false){
  loft(f,rows.map(([h,w,b,a,x=0])=>Array.from({length:n},(_,i)=>{
    const t=tau*i/n,u=x+w*Math.cos(t),v=(b+a)/2+(a-b)/2*Math.sin(t)*(alongZ?-1:1);
    return alongZ?[u,v,h]:[u,h,v];
  })),color);
}

function relief(f,rim,crest,color,out=[0,0,1]){
  const a=new T.Vector3().fromArray(rim[0]).sub(new T.Vector3().fromArray(crest));
  const b=new T.Vector3().fromArray(rim[1]).sub(new T.Vector3().fromArray(crest));
  const flip=a.cross(b).dot(new T.Vector3().fromArray(out))<0,idx=[];
  for(let i=0;i<rim.length;i++){
    const j=(i+1)%rim.length;
    idx.push(rim.length,flip?j:i,flip?i:j);
  }
  sculpt(f,[...rim,crest],idx,color);
}

function tail(f,rows,color){
  loft(f,rows.map(([x,y,z,r],i)=>{
    const a=rows[Math.max(0,i-1)],b=rows[Math.min(rows.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    return Array.from({length:7},(_,j)=>{
      const t=j*tau/7, d=r*Math.cos(t)/len;
      return [x+dz*d,y-r*Math.sin(t),z-dx*d];
    });
  }),color);
}

function plinth(f,depth){
  const rows=[[0,.413,depth-.028],[.028,.45,depth],[.099,.45,depth],
    [.119,.419,depth-.029],[.172,.419,depth-.029],[.203,.387,depth-.061]];
  loft(f,rows.map(([y,w,d])=>{
    const b=.057;
    return [[w,d-b],[w-b,d],[-w+b,d],[-w,d-b],[-w,-d+b],[-w+b,-d],[w-b,-d],[w,-d+b]]
      .map(([x,z])=>[x,y,z]);
  }),i=>[0x9f7652,0x896447,0xa27b56,0x78583f,0xb18a63][Math.floor(i/16)]??0x9f7752);
  // A small sun emblem on the broad, quiet sandstone face.
  const z=depth-.025;
  relief(f,[[-.086,.145,z],[0,.176,z],[.086,.145,z],[0,.117,z]],
    [0,.147,z+.007],0xb38b60);
}

// Wide usekh collar: [height, width, back, front, dip at the breast]. All
// colors occupy adjacent faces, and both rolled edges turn back into the neck.
function collar(f,[bottom,top]){
  const n=16,lerp=(a,b,t)=>a+(b-a)*t;
  const rows=[[-.04,-.021],[0,0],[.18,.004],[.72,.004],[1,0],[1.04,-.024]];
  const rings=rows.map(([h,bulge])=>{
    const [y,w,b,z,d]=bottom.map((v,i)=>lerp(v,top[i],h));
    return Array.from({length:n},(_,i)=>{
      const t=tau*i/n, front=Math.sin(t);
      return [(w+bulge)*Math.cos(t),y-d*Math.max(0,front)**2,(b+z)/2+((z-b)/2+bulge)*front];
    });
  });
  loft(f,rings,i=>{
    const row=Math.floor(i/(n*2)), panel=Math.floor(i/2)%n;
    return row===0||row===4?gold:row===1||row===3?rimGold:panel%4===0?carnelian:panel%2===0?gold:lapis;
  },false);
  const [y,,b,z,d]=bottom;
  relief(f,[[-.075,y-d+.031,z+.002],[0,y-d-.060,z-.015],[.075,y-d+.031,z+.002],
    [0,y-d+.081,z-.016]],[0,y-d+.026,z+.020],gold);
  relief(f,[[-.028,y-d+.024,z+.016],[0,y-d-.006,z+.019],[.028,y-d+.024,z+.016],
    [0,y-d+.054,z+.010]],[0,y-d+.024,z+.028],carnelian);
}

// Inlays follow the facets of the twelve-sided cheek profile so they wrap
// even in side view. Depth here is only the sculpted rise above the cheek.
function cheek(head,x,y,d){
  const i=head.findIndex(([h])=>h>=y),[a,w0,b0,f0]=head[i-1],[b,w1,b1,f1]=head[i];
  const t=(y-a)/(b-a),lerp=(l,r)=>l+(r-l)*t;
  const u=Math.min(1,Math.abs(x)/lerp(w0,w1)),step=tau/12;
  const angle=Math.floor(Math.acos(u)/step)*step;
  const along=(Math.cos(angle)-u)/(Math.cos(angle)-Math.cos(angle+step));
  const v=Math.sin(angle)+(Math.sin(angle+step)-Math.sin(angle))*along;
  return [x,y,lerp(b0,b1)*(1-v)/2+lerp(f0,f1)*(1+v)/2+d];
}

function eye(f,head,s,x,y,width,height,slant){
  const p=(u,v,d)=>cheek(head,s*(x+width*u),y+height*(v+slant*u),d);
  for(const [w,h,d,c] of [[1,1,.008,kohl],[.78,.66,.022,eyeStone]]){
    relief(f,[p(-w,0,d),p(-.35*w,-.61*h,d),p(.32*w,-.46*h,d),p(w,0,d),
      p(.35*w,.59*h,d),p(-.30*w,.64*h,d)],p(0,0,d+.010),c);
  }
  relief(f,[p(-.20,0,.033),p(0,-.39,.033),p(.20,0,.033),p(0,.41,.033)],
    p(0,0,.043),0x69553d);
}

function cat(f){
  profile(f,[[.193,.24,-.39,.15],[.34,.316,-.43,.19],[.52,.303,-.405,.198],
    [.72,.245,-.33,.214],[.91,.204,-.262,.24],[1.07,.216,-.23,.257],
    [1.22,.225,-.224,.257],[1.39,.161,-.181,.205],[1.54,.145,-.138,.198]],basalt,12);
  for(const s of sides){
    profile(f,[[.198,.093,-.28,.056,s*.19],[.31,.130,-.375,.062,s*.203],
      [.48,.114,-.329,.035,s*.206],[.60,.053,-.246,-.041,s*.198]],0x514c43,8);
    profile(f,[[.198,.072,.167,.437,s*.122],[.259,.096,.147,.493,s*.124],
      [.349,.081,.132,.433,s*.132],[.512,.057,.121,.319,s*.13],
      [.775,.056,.100,.281,s*.132],[.984,.067,.079,.259,s*.13],
      [1.13,.071,.051,.209,s*.121]],basalt,8);
    for(let i=-1;i<=1;i++){
      const x=s*.124+i*.046,z=.469-Math.abs(i)*.014;
      relief(f,[[x-.019,.233,z],[x+.019,.233,z],[x+.020,.274,z],[x,.294,z-.021],
        [x-.021,.274,z]],[x,.266,z+.026],0x60584a);
    }
  }
  tail(f,[[.11,.35,-.359,.055],[.276,.262,-.376,.058],[.351,.252,-.233,.051],
    [.354,.263,-.059,.046],[.327,.279,.098,.043],[.279,.294,.177,.034],[.228,.305,.188,.017]],0x585044);
  const head=[[1.433,.096,-.092,.212],[1.506,.141,-.123,.302],[1.594,.169,-.138,.319],
    [1.697,.189,-.117,.302],[1.77,.167,-.096,.235],[1.813,.112,-.054,.156]];
  profile(f,head,basalt,12);
  for(const s of sides){
    profile(f,[[1.719,.083,-.11,.155,s*.119],[1.799,.086,-.106,.126,s*.135],
      [1.898,.053,-.092,.068,s*.156],[2.012,.012,-.065,-.026,s*.177]],0x534c42,7);
    relief(f,[[s*.082,1.792,.104],[s*.199,1.797,.087],[s*.163,1.966,.002],
      [s*.125,1.879,.054]],[s*.150,1.837,.113],0x6b5847);
    eye(f,head,s,.103,1.662,.072,.035,.28);
    profile(f,[[.278,.055,1.515,1.595,s*.049],[.336,.055,1.518,1.59,s*.046],
      [.369,.029,1.535,1.575,s*.041]],0x5d5447,8,true);
  }
  relief(f,[[-.053,1.587,.351],[0,1.553,.373],[.053,1.587,.351],[0,1.605,.340]],
    [0,1.580,.384],kohl);
  collar(f,[[1.231,.238,-.246,.287,.061],[1.429,.176,-.181,.225,.017]]);
}

function jackal(f){
  profile(f,[[-.766,.149,.211,.406],[-.682,.237,.195,.54],[-.504,.282,.193,.616],
    [-.225,.253,.191,.642],[.027,.265,.203,.717],[.242,.236,.208,.736],[.371,.145,.252,.620]],jackalStone,12,true);
  profile(f,[[.434,.219,-.267,.327],[.655,.228,-.219,.363],[.815,.191,-.13,.374],
    [1.017,.153,-.035,.354],[1.200,.128,.027,.324],[1.437,.113,.083,.305]],jackalStone,12);
  for(const s of sides){
    profile(f,[[.194,.123,-.57,-.123,s*.20],[.279,.137,-.705,-.087,s*.207],
      [.446,.116,-.639,-.204,s*.205],[.547,.067,-.531,-.31,s*.192]],0x594a40,8);
    profile(f,[[.194,.075,.079,.757,s*.156],[.257,.088,.058,.805,s*.155],
      [.334,.080,.002,.712,s*.154],[.434,.084,-.05,.408,s*.163],[.533,.064,-.046,.276,s*.158]],jackalStone,8);
    for(let i=-1;i<=1;i++){
      const x=s*.155+i*.042,z=.768-Math.abs(i)*.014;
      relief(f,[[x-.017,.231,z],[x+.017,.231,z],[x+.021,.274,z],[x,.291,z-.021],
        [x-.019,.272,z]],[x,.257,z+.029],0x69574a);
    }
  }
  tail(f,[[-.052,.301,-.686,.065],[-.183,.255,-.776,.064],[-.345,.261,-.737,.059],
    [-.373,.272,-.562,.052],[-.371,.273,-.412,.043],[-.323,.274,-.311,.021]],0x615144);
  const head=[[1.308,.091,.108,.403],[1.431,.147,.048,.418],[1.548,.164,.016,.422],
    [1.640,.138,.026,.352],[1.685,.094,.068,.251]];
  profile(f,head,jackalStone,12);
  profile(f,[[.263,.135,1.330,1.554],[.392,.108,1.342,1.541],[.529,.078,1.366,1.492],
    [.661,.062,1.389,1.456],[.707,.053,1.397,1.45]],0x645345,10,true);
  profile(f,[[.663,.059,1.379,1.46],[.709,.060,1.382,1.461],[.741,.038,1.39,1.439]],kohl,8,true);
  for(const s of sides){
    profile(f,[[1.605,.067,.034,.231,s*.089],[1.704,.065,.025,.208,s*.119],
      [1.837,.040,.030,.145,s*.133],[1.967,.010,.042,.077,s*.130]],0x55483f,7);
    relief(f,[[s*.070,1.699,.188],[s*.158,1.704,.174],[s*.13,1.925,.087],
      [s*.112,1.81,.139]],[s*.128,1.759,.194],0x74584a);
    eye(f,head,s,.120,1.553,.040,.029,-.13);
    // Long closed jaw, a straight crease instead of a grin.
    relief(f,[[s*.108,1.409,.360],[s*.084,1.408,.516],[s*.063,1.415,.699],
      [s*.083,1.426,.534]],[s*.087,1.417,.519],kohl,[s,0,.18]);
  }
  collar(f,[[.945,.180,-.089,.398,.123],[1.229,.143,.022,.342,.047]]);
}

function falcon(f){
  // Splayed talons anchor the bird to the same step as the long folded tail.
  for(const s of sides){
    profile(f,[[.196,.050,.029,.198,s*.121],[.284,.058,.026,.207,s*.121],
      [.439,.041,.034,.154,s*.113],[.570,.069,-.008,.158,s*.112]],0x846c49,8);
    for(let i=-1;i<=1;i++){
      const x=s*.121+i*.054;
      profile(f,[[.099,.025,.208,.283,x-i*.015],[.212,.027,.205,.274,x],
        [.331-.024*Math.abs(i),.018,.201,.249,x+i*.015]],0x9b8054,6,true);
      profile(f,[[.291-.024*Math.abs(i),.019,.206,.251,x+i*.015],
        [.351-.024*Math.abs(i),.009,.194,.222,x+i*.021]],0x453b30,6,true);
    }
  }
  profile(f,[[.235,.144,-.515,-.402],[.318,.167,-.484,-.337],[.533,.150,-.375,-.208],
    [.855,.123,-.261,-.116]],0x4b554e,9);
  for(const i of [-1,0,1]){
    const x=i*.092;
    relief(f,[[x-.037,.27,-.507],[x+.038,.27,-.507],[x+.039,.51,-.385],
      [x,.758,-.29],[x-.040,.51,-.385]],[x,.397,-.453],0x677167,[0,0,-1]);
  }
  profile(f,[[.423,.119,-.247,.117],[.577,.182,-.256,.185],[.786,.237,-.281,.266],
    [1.078,.247,-.286,.304],[1.305,.212,-.248,.283],[1.445,.16,-.187,.223],
    [1.603,.135,-.143,.225]],graywacke,12);
  for(const s of sides){
    profile(f,[[.454,.035,-.403,-.278,s*.143],[.602,.062,-.365,-.174,s*.171],
      [.822,.096,-.309,-.095,s*.177],[1.067,.111,-.292,.076,s*.168],
      [1.242,.101,-.246,.112,s*.156],[1.369,.045,-.152,.044,s*.16]],0x515c55,9);
    // Overlapping flight-feather lobes, creased along their shafts. Their tips
    // sweep rearward and converge above the tail rather than fanning outward.
    for(let i=0;i<4;i++){
      const d=i*.065,x=.255-i*.014,y=1.14-i*.047,z=.029-d;
      relief(f,[[s*x,y,z],[s*(x-.012),y+.054,z-.058],
        [s*(x-.062),.583-i*.039,-.312-i*.023],
        [s*(x-.087),.559-i*.038,-.333-i*.017],
        [s*(x-.035),.858-i*.040,-.135-d*.63]],
      [s*(x+.014),.895-i*.029,-.120-d*.66],i%2?0x637067:0x71796d,[s,0,0]);
    }
  }
  const head=[[1.458,.134,-.13,.222],[1.586,.162,-.18,.274],[1.737,.186,-.191,.295],
    [1.852,.162,-.151,.243],[1.921,.109,-.094,.157],[1.944,.049,-.038,.092]];
  profile(f,head,graywacke,12);
  for(const s of sides){
    eye(f,head,s,.124,1.764,.046,.038,.20);
    // Peregrine-like cheek markings sharpen the eyes in both side profiles.
    const p=(u,v,d=.008)=>cheek(head,s*u,v,d);
    relief(f,[p(.159,1.740),p(.128,1.728),p(.124,1.652),p(.142,1.596),
      p(.163,1.681)],p(.145,1.674,.025),0x414c45);
  }
  profile(f,[[1.548,.019,.361,.396],[1.596,.043,.338,.442],[1.653,.066,.251,.455],
    [1.708,.081,.221,.420],[1.758,.054,.230,.323]],0x9b7748,9);
  collar(f,[[1.401,.189,-.228,.320,.110],[1.582,.180,-.197,.278,.031]]);
}

/** Static sculpture only; y is the bottom of the plinth, yaw 0 faces +Z. */
export function guardian(k,kind,x,y,z,yaw=0,scale=1){
  const build=kind==='cat'?cat:kind==='jackal'?jackal:kind==='falcon'?falcon:null;
  if(!build)throw new RangeError(`Unknown Mesa guardian: ${kind}`);
  const front=frontage(k,x,z,yaw);
  const f={geo:(g,u,h,v,c)=>front.geo(g,u*scale,y+h*scale,v*scale,c,'stone',scale,scale,scale)};
  plinth(f,kind==='jackal'?.90:.55);
  build(f);
}
