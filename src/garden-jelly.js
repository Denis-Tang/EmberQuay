import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';
import { random } from './world-kit.js';

const pi = Math.PI, tau = 2 * pi;
const name = 'Sky Bloom / cloud moon jelly';
const dusk = new T.Color(0x303365), lagoon = new T.Color(0x167a9c);
const opal = new T.Color(0xafe4e0), mauve = new T.Color(0x745188);
const blush = new T.Color(0xd7adc7);

// Keep the softness of transmitted daylight even in shadow. A broad satin rim
// (instead of a specular pinstripe) survives the view from across the deck.
const tissue = new T.MeshStandardMaterial({
  name, vertexColors: true, side: T.DoubleSide, roughness: .94,
  transparent: true, depthWrite: false, forceSinglePass: true,
});
tissue.onBeforeCompile = shader => {
  shader.vertexShader = `attribute float bellSkin; varying float vBellSkin;\n${shader.vertexShader}`
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBellSkin = bellSkin;');
  shader.fragmentShader = `varying float vBellSkin;\n${shader.fragmentShader}`
    .replace('#include <opaque_fragment>', `
      // The bell is a closed surface: blend only its entrance face. The open
      // oral arms, organs and fringe can be seen from either side.
      if (vBellSkin > .5 && !gl_FrontFacing) discard;
      float graze = 1. - abs(dot(normalize(vViewPosition), normal));
      float satin = smoothstep(.29, 1., graze);
      outgoingLight = mix(min(outgoingLight, diffuseColor.rgb * 1.5), diffuseColor.rgb, .76);
      outgoingLight += vec3(.07, .12, .13) * satin * (.31 + .69 * vBellSkin);
      diffuseColor.a = min(.91, diffuseColor.a + .13 * satin * vBellSkin);
      #include <opaque_fragment>`);
};

// An inflated crown rolls continuously over the margin into the shallow,
// concave swimming cavity. c is the cosine of the meridian angle.
const height = c => c >= 0 ? c * (.51 + .13*c) : .225*c + .395*c**4;

// One static indexed draw per animal, not one mesh per organ. The caller adds
// these counts alongside the other batches in the map's stat.
export function cloudBell(k, x, base, z, r, count) {
  const rng = random(Math.round(1009*x + 331*base + 729*z + 941*r));
  const phase = tau*rng(), skew = 2*rng() - 1;
  const sx = .94 + .13*rng(), sz = .88 + .13*rng();
  const p = [], rgba = [], skin = [], index = [], ranges = [];
  const catalog = artCatalogFor(k.world), color = new T.Color();
  const smooth = T.MathUtils.smoothstep;
  const fringeCount = T.MathUtils.clamp(Math.round(count), 8, 20);
  const scallops = Math.round(fringeCount*.5);

  function rim(a) {
    return .52*Math.sin(scallops*a + phase + .51*Math.sin(3*a))
      + .33*Math.sin(3*a + phase*1.9) + .15*Math.cos(2*a - phase);
  }
  function vertex(u, y, v, alpha, isBell = 0) {
    // A light cant of the whole animal keeps the organs, fringe and the fold
    // attached to the same body as it leans into the prevailing current.
    p.push(sx*u + (.08 + .055*skew)*y, y + .083*u - .049*skew*v, sz*v - .063*y);
    rgba.push(color.r, color.g, color.b, alpha);
    skin.push(isBell);
  }
  function part(label, draw) {
    const first = index.length, firstVertex = p.length/3;
    draw();
    if (catalog) ranges.push(catalog.record('geometry', {
      part: label, material: name, materialSlot: 0, first, firstVertex,
      count: index.length - first, vertexCount: p.length/3 - firstVertex,
    }));
  }
  function quad(a, b, c, d) {
    index.push(a, b, c, b, d, c);
  }

  // Loft a real open membrane along a curve. The cross-section twists around
  // the tangent and the flanks gather into the centre vein, like orchid silk.
  function ribbon(at, angle, rows, columns, twist, fold, measure) {
    const first = p.length/3;
    const tangent = new T.Vector3(), across = new T.Vector3(), normal = new T.Vector3();
    for (let row = 0; row <= rows; row++) {
      const t = row/rows;
      const [u,y,v] = at(t), prev = at(Math.max(0,t-.008)), next = at(Math.min(1,t+.008));
      tangent.set(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      across.set(-Math.sin(angle),0,Math.cos(angle));
      across.addScaledVector(tangent,-across.dot(tangent)).normalize().applyAxisAngle(tangent,twist(t));
      normal.crossVectors(across,tangent);
      for (let j = 0; j <= columns; j++) {
        const s = 2*j/columns - 1;
        const [width, alpha] = measure(t,s);
        const w = s*width, f = fold(t,s)*width;
        vertex(u + across.x*w + normal.x*f, y + across.y*w + normal.y*f,
          v + across.z*w + normal.z*f, alpha);
        if (row && j) {
          const here = first + row*(columns+1) + j, last = here - columns - 1;
          quad(last-1,last,here-1,here);
        }
      }
    }
  }

  k.withArt('moon-jelly', () => {
    // Four long, ruffled oral arms. The off-beat lengths and bends break up
    // the profile, while the open gaps keep the form legible against clouds.
    for (let i = 0; i < 4; i++) {
      const a = phase + i*pi/2 + .18*(rng()-.5), f = rng()*tau;
      const length = .93 + .33*rng(), breadth = .115 + .047*rng();
      const at = t => {
        const sweep = a + (.42 + .16*skew)*t + .35*t*Math.sin(5*t+f);
        const rad = .116 + .31*Math.sin(t*2.1) + .075*t*Math.sin(7*t+f);
        return [rad*Math.cos(sweep) + .42*t*t, .10 - length*t, rad*Math.sin(sweep) - .17*t*t];
      };
      part('ruffled oral arm', () => ribbon(at,a,28,8,
        t => .22*Math.sin(f) + 1.15*t + .63*Math.sin(5*t+f),
        (t,s) => .35*(1-s*s) + .35*s*s*Math.sin(19*t + f + 1.25*s),
        (t,s) => {
          const edge = Math.abs(s), sway = Math.sin(15*t+f+s*.9);
          const hem = smooth(edge,.38,1);
          const spread = (.24 + .81*Math.sin(pi*t**.78)**.66)*(1-.91*t*t*t);
          color.copy(dusk).lerp(mauve,.42 + .27*Math.sin(5*t+f))
            .lerp(lagoon,.16+.37*t).lerp(blush,hem*(.29+.11*sway));
          const alpha = (.91 - .54*hem) * (1-.88*smooth(t,.79,1));
          return [breadth*spread*(1+.22*sway*hem),alpha];
        }));
    }

    // The four horseshoe gonads sit just inside the cavity, not on the outside
    // like beads. Each open crescent turns its gap towards the bell's centre.
    for (let i = 0; i < 4; i++) {
      const a = phase + i*pi/2, spread = .142 + .021*rng();
      part('lunar horseshoe', () => {
        const first = p.length/3, rows = 24, columns = 6;
        for (let j = 0; j <= rows; j++) {
          const t = j/rows, d = a + 2.31*(2*t-1);
          const ends = Math.sin(pi*t)**.55;
          for (let l = 0; l <= columns; l++) {
            const s = 2*l/columns-1;
            const offset = spread + s*.059*(.15+.85*ends);
            const u = .328*Math.cos(a) + offset*Math.cos(d), v = .328*Math.sin(a) + offset*Math.sin(d);
            const rad = Math.hypot(u,v), y = height(-Math.sqrt(1-rad*rad));
            const core = 1-s*s;
            color.copy(mauve).lerp(blush,.19 + .54*core);
            vertex(u,y - .041 - .025*core + .020*rim(Math.atan2(v,u))*rad**4,v,ends*(.12+.65*core));
            if (j && l) {
              const here = first + j*(columns+1) + l, last = here - columns - 1;
              quad(last-1,last,here-1,here);
            }
          }
        }
      });
    }

    // Fine marginal tentacles are looser than the oral arms and never end in
    // beads. Soft cross-section alpha makes their tips dissolve at distance.
    for (let i = 0; i < fringeCount; i++) {
      const a = phase + (i+.4*(rng()-.5))*tau/fringeCount, f = rng()*tau;
      const scallop = rim(a), radius = 1 + .048*scallop;
      const length = .39 + .61*rng(), breadth = .028 + .017*rng();
      const c = Math.cos(a), s = Math.sin(a), start = .095*scallop;
      const at = t => {
        const rad = radius - .29*t + .12*t*Math.sin(6*t+f);
        const flow = .29*t*t + .081*t*Math.sin(8*t+f);
        return [c*rad+flow,start-length*t,s*rad-.12*t*t + .078*t*Math.cos(7*t+f)];
      };
      part('marginal tentacle', () => ribbon(at,a,16,4,
        t => .85*Math.sin(5*t+f) + t,
        (t,s) => .38*(1-s*s) + .32*s*Math.sin(9*t+f),
        (t,s) => {
          const core = 1-s*s;
          color.copy(lagoon).lerp(dusk,.49+.20*Math.sin(4*t+f)).lerp(opal,.13*(1-core));
          return [breadth*(.96+.22*Math.sin(6*t+f))*(1-.91*t*t),
            (.17+.64*core)*(1-.96*smooth(t,.64,1))];
        }));
    }

    // Last in the batch: the translucent cap veils the organs. The continuous
    // skin carries soft radial canals and a turned, scalloped lower margin.
    part('scalloped mesoglea bell', () => {
      const slices = 72, rings = 30, first = p.length/3;
      color.copy(opal).lerp(lagoon,.15);
      vertex(0,height(1),0,.59,1);
      for (let j = 1; j < rings; j++) {
        const meridian = pi*j/rings, c = Math.cos(meridian), rad = Math.sin(meridian);
        const margin = Math.exp(-((c/.20)**2));
        for (let i = 0; i < slices; i++) {
          const a = tau*i/slices, scallop = rim(a);
          const u = (1 + .048*scallop*rad**4)*rad;
          const y = height(c) + .095*scallop*rad**4;
          const fan = .5+.5*Math.cos(8*a+.7*Math.sin(3*a+phase)+2.2*rad);
          const channels = fan**3 * smooth(rad,.16,.52) * (1-.77*margin);
          if (c >= 0) {
            const crest = smooth(c,.17,.95);
            const warm = (.5+.5*Math.sin(2*a + .44 + phase))*rad;
            color.copy(lagoon).lerp(opal,.18+.67*crest)
              .lerp(dusk,margin*.69).lerp(blush,warm*(.16+.15*crest))
              .lerp(opal,channels*.35);
          } else {
            color.copy(lagoon).lerp(dusk,.41+.43*margin).lerp(mauve,smooth(-c,.2,.95)*.53)
              .lerp(opal,channels*.38);
          }
          const glint = margin*(.49+.4*scallop);
          color.lerp(opal,glint*.38);
          vertex(u*Math.cos(a),y,u*Math.sin(a),.67+.20*margin+.07*channels,1);
        }
      }
      const end = p.length/3;
      color.copy(dusk).lerp(lagoon,.59).lerp(mauve,.53);
      vertex(0,height(-1),0,.53,1);
      for (let i = 0; i < slices; i++) {
        const next = (i+1)%slices;
        index.push(first,first+1+next,first+1+i);
        for (let j = 1; j < rings-1; j++) {
          const top = first+1+(j-1)*slices, bottom = top+slices;
          quad(top+i,top+next,bottom+i,bottom+next);
        }
        index.push(end-slices+i,end-slices+next,end);
      }
    });
  });

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgba,4));
  geometry.setAttribute('bellSkin', new T.Float32BufferAttribute(skin,1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new T.Mesh(geometry,tissue);
  mesh.name = name;
  mesh.position.set(x,base + 1.42*r,z);
  mesh.scale.setScalar(r);
  if (catalog) mesh.userData.artAuditRanges = ranges;
  k.world.add(mesh);
  return {batches: 1, triangles: index.length/3};
}
