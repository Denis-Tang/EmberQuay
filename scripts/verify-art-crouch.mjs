import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gateArgs,crouchSummary} from './isolated-gates.mjs';
import {chromium} from './isolated-browser.mjs';
import {createServer} from 'vite';
import {loadDistrict} from '../src/districts.js';
import {playerFits, stepPlayer} from '../src/player-collision.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const HZ = 120, GRID = .5, RADIUS = .20, STEER = .035, SEED = 0x7151de;
const MOUSE = .00176, CROUCH_SPEED = 2.32, VIEW_PITCH = -.04;
const VIEWPORT = {width: 640, height: 360};
const usage = 'node scripts/verify-art-crouch.mjs --out <new-dir> [--maps a,b] (optional BROWSER_PATH)';
const {values,maps} = gateArgs({options: {out: {type: 'string'}, help: {type: 'boolean'}}});
if (values.help) { console.log(usage); process.exit(0); }
assert.ok(values.out?.trim(), usage);
const root = resolve(values.out);
await mkdir(dirname(root), {recursive: true});
await mkdir(root); // Reject even an empty existing directory, before launching a browser.
function json(out,name,value) { return writeFile(join(out, name), JSON.stringify(value, null, 2) + '\n', {flag: 'wx'}); }
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const dist = (a, b) => Math.hypot(a.x-b.x, a.z-b.z);
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const pose = ({seq, x, y, z, yaw, pitch, cameraY, crouched, grounded, mode, deaths, hp}) =>
  ({tick: seq, x, y, z, yaw, pitch, cameraY, crouched, grounded, mode, deaths, hp});

function makeGrid(world) {
  const {bounds} = world;
  const minX = Math.ceil(bounds.minX/GRID), minZ = Math.ceil(bounds.minZ/GRID);
  const nx = Math.floor(bounds.maxX/GRID)-minX+1, nz = Math.floor(bounds.maxZ/GRID)-minZ+1;
  const cells = [], candidates = [];
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = (minX+ix)*GRID, z = (minZ+iz)*GRID, i = iz*nx+ix;
    const low = playerFits(world, x, 0, z, 1);
    cells.push(low ? {x, z, i} : null);
    if (low && !playerFits(world, x, 0, z)) candidates.push({id: candidates.length+1, x, y: 0, z, status: 'not-run'});
  }
  // This solver is only an offline steering suggestion. No results from it count as arrivals.
  const clear = (a, b) => {
    if (!playerFits(world, a.x, 0, a.z, 1)) return false;
    const d = dist(a, b);
    if (!d) return true;
    const s = {x: a.x, y: 0, z: a.z, vx: 2*(b.x-a.x)/d, vy: 0, vz: 2*(b.z-a.z)/d, crouch: 1, grounded: true};
    stepPlayer(world, s, d/2, true);
    return s.grounded && s.y === 0 && dist(s,b) < 1e-6;
  };
  const key = ({x,z}) => (Math.round(z/GRID)-minZ)*nx + Math.round(x/GRID)-minX;
  function route(start, target) {
    if (clear(start, target)) return [{x:target.x,z:target.z}];
    const links = new Int32Array(cells.length).fill(-2), queue = [];
    // Link to nearby grid points only via a swept segment from the actual browser pose.
    for (const cell of cells) if (cell && dist(start,cell) <= GRID*2 && clear(start,cell)) {
      links[cell.i] = -1;
      queue.push(cell.i);
    }
    const goal = key(target);
    for (let head = 0; head < queue.length && links[goal] === -2; head++) {
      const i = queue[head], col = i%nx;
      for (const j of [col > 0 ? i-1 : -1, col+1 < nx ? i+1 : -1, i-nx, i+nx]) {
        if (cells[j] && links[j] === -2 && clear(cells[i],cells[j])) { links[j] = i; queue.push(j); }
      }
    }
    if (links[goal] === -2) return null;
    const path = [];
    for (let i = goal; i >= 0; i = links[i]) path.push(cells[i]);
    path.reverse();
    const short = [];
    for (let from = -1; from < path.length-1;) {
      let next = path.length-1;
      while (next > from+1 && !clear(from < 0 ? start : path[from], path[next])) next--;
      short.push({x: path[next].x, z: path[next].z});
      from = next;
    }
    return short;
  }
  return {route, candidates};
}

// A sanity gate against a camera inside a collider or pointed straight into a nearby wall.
// Collision boxes are not rendered occlusion masks; the saved frame is the visual evidence.
function viewDistances(world, {x,y,z}, yaw, pitch) {
  return [0,-.20,.20,-.38,.38].map(offset => {
    const ray = [-Math.sin(yaw+offset)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw+offset)*Math.cos(pitch)];
    let distance = 18;
    for (const b of world.blocks) {
      let first = 0, last = distance;
      for (const [o,d,min,max] of [[x,ray[0],b.minX,b.maxX],[y,ray[1],b.bottom,b.top],[z,ray[2],b.minZ,b.maxZ]]) {
        if (Math.abs(d) < 1e-9) { if (o < min || o > max) { first = Infinity; break; } continue; }
        const a = (min-o)/d, c = (max-o)/d;
        first = Math.max(first,Math.min(a,c)); last = Math.min(last,Math.max(a,c));
      }
      if (first <= last) distance = first;
    }
    return distance;
  });
}
const viewOK = distances => distances[0] >= 1.5 && distances.filter(d => d >= 1.5).length >= 3;
function viewYaw(world, s) {
  const eye = {x: s.x, y: s.cameraY, z: s.z};
  const looks = Array.from({length: 16}, (_,i) => {
    const yaw = i*Math.PI/8, rays = viewDistances(world,eye,yaw,VIEW_PITCH);
    return {yaw, rays, score: rays.reduce((sum,d) => sum+d, rays[0]*2)};
  });
  return looks.filter(l => viewOK(l.rays)).sort((a,b) => b.score-a.score)[0]?.yaw;
}

for (const district of maps) await runMap(district);

async function runMap(district) {
  const {defaultSpawn}=await loadDistrict(district);
  const QUERY = '/?map='+district+'&verify&stepped&art';
  const out = maps.length===1 ? root : join(root,district);
  if (out!==root) await mkdir(out);
  const actions = [], errors = [];
  const report = {schema: 'ember-art-crouch/v1', district, status: 'blocked', query: QUERY,
    scope: 'From the default district spawn: only ground-height crouch-only grid centers actually reached, and only the single recorded crouched POV per cell. No whole-map, all directions, raised surfaces, art quality, or arbitrary reachability claims.',
    grid: {origin: [0,0], step: GRID, footY: 0, horizontalTolerance: RADIUS, classifier: '!playerFits(layout,x,0,z,0) && playerFits(layout,x,0,z,1)'},
    setup: {seed: SEED, hertz: HZ, quality: 'balanced', viewport: VIEWPORT, sensitivity: 1, botsFrozen: true, crouchKey: 'KeyC', forwardKey: 'KeyW'},
    input: 'input.json', layout: null, candidates: [], errors};
  let server, browser, page, state, world, inputEvents = [];
  let mouseX, mouseY;
  const held = new Set();
  const act = (type, detail = {}) => actions.push({type, tick: state?.seq ?? null, ...detail});
  const playing = (s, locked) => s.mode === 'playing' && locked && s.deaths === 0 && s.hp === 100;
  async function step(count) {
    act('step', {count, keys: [...held]});
    const next = await page.evaluate(n => {
      __ember.step(n);
      return {snapshot: __ember.snapshot(), locked: document.pointerLockElement === document.querySelector('.game-canvas')};
    }, count);
    assert.equal(next.snapshot.seq, state.seq+count, 'fixed tick discontinuity');
    assert.ok(playing(next.snapshot,next.locked), 'lost live player/pointer lock');
    state = next.snapshot;
    actions.at(-1).after = pose(state);
  }
  async function key(code, down) {
    act(down ? 'key-down' : 'key-up', {code});
    if (down) { await page.keyboard.down(code); held.add(code); }
    else { await page.keyboard.up(code); held.delete(code); }
  }
  async function turn(yaw, pitch = state.pitch) {
    for (let i = 0; i < 4; i++) {
      const dx = Math.round(angle(state.yaw-yaw)/MOUSE), dy = Math.round((state.pitch-pitch)/MOUSE);
      if (!dx && !dy) return true;
      mouseX += dx; mouseY += dy;
      act('mouse-move', {x: mouseX, y: mouseY, requestedDelta: [dx,dy], targetYaw: yaw, targetPitch: pitch});
      await page.mouse.move(mouseX, mouseY);
      await step(1);
    }
    return Math.abs(angle(state.yaw-yaw)) <= MOUSE && Math.abs(state.pitch-pitch) <= MOUSE;
  }
  async function walk(goal) {
    for (let i = 0; i < 3; i++) {
      const error = dist(state, goal);
      if (error <= STEER) return null;
      if (!await turn(Math.atan2(state.x-goal.x,state.z-goal.z))) return 'trusted mouse motion could not align route';
      await key('KeyW',true);
      // With C continuously held, crouched forward target speed is 2.32; acceleration
      // and coast both use the same damping. Correct from measured position, not prediction.
      await step(Math.min(1200, Math.max(1,Math.round(error*HZ/CROUCH_SPEED))));
      await key('KeyW',false);
      await step(36);
    }
    return dist(state, goal) <= STEER ? null : 'live movement did not converge on route waypoint';
  }
  const sampleTicks = new Set();
  async function record(cell) {
    const horizontalError = dist(state,cell);
    cell.lastPose = pose(state);
    cell.horizontalError = horizontalError;
    cell.actualCrouchOnly = !playerFits(world,state.x,state.y,state.z) && playerFits(world,state.x,state.y,state.z,1);
    if (horizontalError > RADIUS || !state.crouched || !state.grounded || state.y !== 0 || !cell.actualCrouchOnly || !held.has('KeyC')) return 'live pose did not meet the ground/crouch/radius tests';
    cell.status = 'pose-reached-view-blocked';
    const yaw = viewYaw(world,state);
    if (yaw === undefined || !await turn(yaw,VIEW_PITCH)) return 'could not select and align a usable view';
    // Render and read in one browser task; no DOM menu, inspection pose, masks or postprocessing.
    act('capture', {id: cell.id});
    const frame = await page.evaluate(() => {
      __ember.step(0);
      return {snapshot: __ember.snapshot(), locked: document.pointerLockElement === document.querySelector('.game-canvas'), ...__ember.art.capture()};
    });
    assert.equal(frame.snapshot.seq,state.seq,'capture advanced simulation');
    state = frame.snapshot;
    cell.lastPose = pose(state);
    cell.horizontalError = dist(state,cell);
    cell.actualCrouchOnly = !playerFits(world,state.x,state.y,state.z) && playerFits(world,state.x,state.y,state.z,1);
    if (!playing(state,frame.locked) || state.photo || !state.crouched || !state.grounded || state.y !== 0 || cell.horizontalError > RADIUS || !cell.actualCrouchOnly) return 'pose no longer met tests at capture';
    const [x,y,z] = frame.camera.position;
    const [qx,qy,qz,qw] = frame.camera.quaternion;
    const direction = [-2*(qx*qz+qw*qy), 2*(qw*qx-qy*qz), 2*(qx*qx+qy*qy)-1];
    const actualYaw = Math.atan2(-direction[0],-direction[2]), actualPitch = Math.asin(direction[1]);
    const rays = viewDistances(world,{x,y,z},actualYaw,actualPitch);
    if (!viewOK(rays) || Math.hypot(x-state.x,z-state.z) > 1e-6 || !(y-state.y > .9 && y-state.y < 1.16)) return 'captured camera is too blocked or not at the player crouch POV';
    assert.ok(!sampleTicks.has(state.seq),'cannot assign one tick to two cells');
    const png = Buffer.from(frame.png,'base64');
    if (png.length < 4096 || png.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') return 'empty or invalid canvas PNG';
    const file = `cell-${String(cell.id).padStart(2,'0')}.png`;
    await writeFile(join(out,file),png,{flag:'wx'});
    sampleTicks.add(state.seq);
    Object.assign(cell,{status:'recorded', frame: {file, sha256:sha(png), size:frame.size, tick:state.seq, camera:frame.camera,
      direction, collisionRayDistances:rays, inputAction:actions.length-1}});
    return null;
  }

  try {
    const env = process.env.BROWSER_PATH;
    assert.ok(!env || existsSync(env), `BROWSER_PATH not found: ${env}`);
    const executablePath = [env, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && existsSync(p));
    // The fixed-step hook is gated by import.meta.env.DEV, not Vite's mode name.
    process.env.NODE_ENV = 'development';
    server = await createServer({root:ROOT,cacheDir:'node_modules/.vite-art-crouch',mode:'development',logLevel:'error',
      server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
    await server.listen();
    browser = await chromium.launch({executablePath,headless:true,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
    report.setup.browser = browser.version();
    const context = await browser.newContext({viewport:VIEWPORT,deviceScaleFactor:1,reducedMotion:'reduce'});
    await context.addInitScript(seed => {
      let random = seed;
      Math.random = () => { random = (Math.imul(random,1664525)+1013904223)>>>0; return random/4294967296; };
      localStorage.setItem('ember-quay.settings',JSON.stringify({quality:'balanced',volume:0,sensitivity:1}));
      window.__crouchInput = [];
      for (const type of ['keydown','keyup','pointerlockchange','mousemove','mousedown','mouseup','click','blur']) window.addEventListener(type,e => {
        window.__crouchInput.push({type,tick:window.__ember?.snapshot().seq??null,trusted:e.isTrusted,code:e.code,button:e.button,repeat:e.repeat,
          clientX:e.clientX,clientY:e.clientY,movementX:e.movementX,movementY:e.movementY,pointerLocked:Boolean(document.pointerLockElement)});
      },true);
    },SEED);
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    await context.route('**/*',r => {
      if (new URL(r.request().url()).origin === origin) return r.continue();
      errors.push(`External request blocked: ${r.request().url()}`);
      return r.abort();
    });
    page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
    page.on('requestfailed', r => errors.push(`${r.failure()?.errorText}: ${r.url()}`));
    const response = await page.goto(origin+QUERY,{waitUntil:'domcontentloaded'});
    assert.ok(response?.ok(),`Navigation failed: HTTP ${response?.status()}`);
    await page.waitForFunction(() => window.__ember?.snapshot().ready || document.querySelector('.eq-ui')?.dataset.screen === 'error',null,{timeout:45_000,polling:100});
    const initial = await page.evaluate(() => ({state:window.__ember?.snapshot(), world:window.__ember?.layout(), gpu:window.__ember?.gpu(), probe:window.__ember?.art?.schema}));
    assert.ok(initial.state?.ready && initial.state.district === district && initial.probe === 'ember-art-probe/v1',district+' browser probe not ready');
    state = initial.state;
    world = initial.world;
    report.setup.gpu = initial.gpu;
    const layoutBytes = JSON.stringify(world,null,2)+'\n';
    await writeFile(join(out,'layout.json'),layoutBytes,{flag:'wx'});
    report.layout = 'layout.json';
    report.layoutSha256 = sha(layoutBytes);
    const {candidates,route} = makeGrid(world);
    report.candidates = candidates;
    act('start-click');
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();
    await page.waitForFunction(() => __ember.snapshot().mode === 'playing' && document.pointerLockElement === document.querySelector('.game-canvas'),null,{timeout:15_000});
    const begun = await page.evaluate(() => ({state:__ember.snapshot(), click:window.__crouchInput.find(e => e.type === 'click' && e.trusted)}));
    state = begun.state;
    report.spawn = {expected:defaultSpawn, measured:pose(state)};
    assert.ok(state.seq === 0 && state.y === 0 && state.grounded && !state.crouched && dist(state,defaultSpawn) < 1e-9 && state.yaw === defaultSpawn.yaw,
      'did not start at the unmodified default spawn');
    assert.ok(begun.click,'no trusted start click');
    mouseX = begun.click.clientX; mouseY = begun.click.clientY;
    act('freeze-bots');
    await page.evaluate(() => __ember.freeze(true));
    await key('KeyC',true);
    await step(15);
    assert.ok(state.crouched,'crouch key did not lower player');
    assert.ok(candidates.length,district+': no crouch-only grid centers, no POV evidence');
    const pending = [...candidates];
    while (pending.length) {
      pending.sort((a,b) => dist(state,a)-dist(state,b) || a.id-b.id);
      const cell = pending.shift();
      cell.status = 'blocked';
      cell.inputStart = actions.length;
      cell.planned = route(state,cell);
      if (!cell.planned) cell.reason = 'no continuous world-solver route from live pose on this grid';
      else {
        for (const waypoint of cell.planned) {
          const fault = await walk(waypoint);
          // Intermediate waypoints must converge. The final waypoint uses the fixed evidence radius.
          if (fault && waypoint !== cell.planned.at(-1)) { cell.reason = fault; break; }
          if (fault) cell.steeringNote = fault;
        }
        if (!cell.reason) cell.reason = await record(cell) ?? undefined;
      }
      cell.lastPose ??= pose(state);
      cell.horizontalError ??= dist(state,cell);
      cell.inputEnd = actions.length;
    }
    await key('KeyC',false);
    inputEvents = await page.evaluate(() => window.__crouchInput);
    assert.ok(inputEvents.some(e => e.type === 'keydown' && e.code === 'KeyC' && e.trusted && e.pointerLocked), 'no trusted crouch input');
    assert.ok(inputEvents.some(e => e.type === 'keydown' && e.code === 'KeyW' && e.trusted && e.pointerLocked), 'no trusted route input');
    assert.ok(inputEvents.some(e => e.type === 'mousemove' && e.trusted && e.pointerLocked && (e.movementX || e.movementY)), 'no trusted camera input');
  } catch (error) {
    errors.push(error.stack ?? String(error));
  } finally {
    if (page && !inputEvents.length) inputEvents = await page.evaluate(() => window.__crouchInput ?? []).catch(() => []);
    await browser?.close().catch(error => errors.push(String(error)));
    await server?.close().catch(error => errors.push(String(error)));
    const {status,...summary}=crouchSummary(report.candidates, errors);
    report.summary = {candidateCount:report.layout ? report.candidates.length : null, ...summary, lastTick:state?.seq ?? null};
    report.status = status;
    await json(out,report.input,{actions, browserEvents:inputEvents, scope:'Actions in order; ticks are before input or step. Browser events report isTrusted and real movementX/Y. The same command in a new directory replans deterministically from live readbacks.'});
    await json(out,'report.json',report);
    console.log(JSON.stringify({district,status:report.status,...report.summary,evidence:join(out,'report.json')}));
    if (report.status !== 'recorded') { if (errors.length) console.error(errors.join('\n')); process.exitCode = 1; }
  }
}
