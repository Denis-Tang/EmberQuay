import * as T from 'three';
import {createLanActors} from './lan-actors.js';
import {createViewmodel} from './viewmodel.js';
import {createPistolShowcase} from './pistol-showcase.js';
import {createKnifeViewmodel} from './knife-viewmodel.js';
import {disposeObject3D} from './weapon-fx.js';
import {eyeHeight} from './player-collision.js';
import {LAN_WEAPONS} from './lan-movement.js';
import {DEFAULT_STYLES} from './viewmodel-styles.js';
import {gameplayFov,SCOPE_VISIBLE_AT} from './sniper-scope.js';
import {precompileScene} from './render-warmup.js';
import {sendView} from './lan-video.js';

// A preview changes only this camera's orientation. Stop using it as soon
// as a newer input is simulated, or if the client stopped sending inputs.
export function guestLook(p, preview, now) {
  return preview && p.alive && !p.staged && p.deaths === preview.life &&
    p.ack <= preview.afterSeq && now - preview.at < 100 ? preview : p;
}

// Guests share the host's scene and have separate canvas tracks. Capture
// directly from each WebGL canvas, never a window or the desktop.
export function createGuestCameras(session, refreshMs) {
  const seats = new Map();
  const body = new T.Group();
  const host = createLanActors(body);
  const camera = new T.PerspectiveCamera(65, 16/9, .12, 265);
  // A high-refresh host can dip below 120 Hz while still feeding every
  // camera at 60 Hz. Reserve 90 Hz on fast displays, not the panel maximum.
  const hostTarget = Math.min(90, 1000 / (refreshMs ?? 1000 / 60));
  let sampleStart = performance.now(), frames = 0, warmUntil = 0;
  let previous = 0, count = 0;
  body.visible = false;

  function join(id) {
    const renderer = new T.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const link = sendView(session, id, renderer.domElement);
    seats.set(id, {link,renderer,models:new Map(),styles:DEFAULT_STYLES,previous:0,ads:0});
    count=0;
  }
  function remove(id) {
    const seat = seats.get(id);
    if (!seat) return;
    seat.link.close();
    seat.renderer.dispose();
    seat.renderer.forceContextLoss();
    for (const model of seat.models.values()) {
      model.scene.environment = null;
      if (model.dispose) model.dispose();
      else disposeObject3D(model.scene);
    }
    seats.delete(id);
  }
  function pose(seat,p,dt,scene) {
    let model = seat.models.get(p.weapon);
    if (!model) {
      const handStyle=seat.styles.hand;
      model = p.weapon === 'knife' ? createKnifeViewmodel({handStyle,knifeStyle:seat.styles.knife})
        : p.weapon === 'pistol' ? createPistolShowcase(seat.styles)
        : createViewmodel(p.weapon,{handStyle,weaponStyle:seat.styles[p.weapon]});
      model.resize(camera.aspect);
      model.setLighting?.(session.room.map);
      model.scene.environment = scene.environment;
      model.scene.environmentIntensity = .72;
      seat.models.set(p.weapon, model);
    }
    if (seat.weapon !== p.weapon || seat.life !== p.deaths) {
      seat.weapon = p.weapon;
      seat.life = p.deaths;
      model.reset();
    }
    if (seat.inspect) model.inspect?.();
    seat.inspect = false;
    if (seat.fired?.weapon === p.weapon) {
      if (p.weapon === 'knife') seat.fired.heavy ? model.heavySlash() : model.slash();
      else model.fire();
    }
    seat.fired = null;
    model.update(dt, {moving:Math.min(1,Math.hypot(p.vx,p.vz)/5.35), sprinting:p.sprint,
      grounded:p.grounded, aim:p.aim, raise:p.alive?1:0,
      reload:p.reloadFor>0 ? 1-p.reloadFor/LAN_WEAPONS[p.weapon].reload : 0});
    return model;
  }
  function draw(seat,p,scene,now) {
    const {renderer}=seat, {width}=seat.link.profile;
    if(renderer.domElement.width!==width)renderer.setSize(width,width*9/16,false);
    const dt = Math.min(.1, (now-seat.previous)/1000);
    seat.previous = now;
    seat.ads = T.MathUtils.damp(seat.ads, p.aim&&p.alive?1:0, 15, dt);
    if (p.aim) seat.zoom = p.weapon;
    camera.fov = gameplayFov(seat.zoom,seat.ads);
    camera.updateProjectionMatrix();
    camera.position.set(p.x,p.y+eyeHeight(p.crouch),p.z);
    const look = guestLook(p,seat.look,now);
    camera.rotation.set(look.pitch,look.yaw,0,'YXZ');
    renderer.autoClear = true;
    renderer.render(scene,camera);
    if (p.alive && !p.staged && !(p.weapon==='sniper' && p.aim && seat.ads>SCOPE_VISIBLE_AT)) {
      const model = pose(seat,p,dt,scene);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(model.scene,model.camera);
    }
    seat.link.submit();
  }
  function sync(room) {
    // Remove the prior connection immediately, even if the same player
    // reconnects between animation frames while another guest stays online.
    const ids = new Set(room.players.filter(p=>p.video && p.ready && p.connected).map(p=>p.id));
    for (const id of seats.keys()) if (!ids.has(id)) remove(id);
  }
  function render(scene,actors,state,now) {
    for (const p of session.room.players) if (p.video && p.ready && p.connected && !seats.has(p.id)) join(p.id);
    if (count !== seats.size) {
      count = seats.size;
      let i = 0;
      for(const seat of seats.values())seat.due = now + 1000/seat.link.profile.fps*i++/count;
    }
    // Measure every animation frame, including the host's 30 Hz menus and
    // half-rate mode. A joining camera's shader warmup isn't sustained load.
    frames++;
    if (now - sampleStart >= 1000) {
      const hostRatio = frames * 1000 / (now - sampleStart) / hostTarget;
      for (const seat of seats.values()) seat.link.sample(hostRatio, now < warmUntil);
      sampleStart = now;
      frames = 0;
    }
    const due = [...seats].filter(([,s])=>s.link.ready && s.due <= now+.8);
    if (!due.length) return;
    const dt = Math.min(.1,(now-previous)/1000);
    previous = now;
    if (body.parent !== scene) scene.add(body);
    const owner = state.players.find(p=>p.id===session.id);
    if (owner) host.update([owner],null,dt);
    for (const [id,seat] of due) {
      const interval = 1000 / seat.link.profile.fps;
      seat.due = Math.max(now+.5*interval,seat.due+interval);
      const p = state.players.find(p=>p.id===id);
      if (!p) continue;
      // Each WebGL context has its own programs. Prepare this seat's first
      // view before sending frames so activation doesn't stall every player.
      if (!seat.prepared) {
        // The first draw uploads textures. Its hitch also arrives in the
        // following second's playback report from the other browsers.
        warmUntil = now + 2000;
        if (!seat.models.size) {
          const first = pose(seat,p,1/60,scene);
          precompileScene(seat.renderer,scene,camera,{display:true,models:[first]}).then(
            () => { seat.prepared = true; },
            () => { if (seats.get(id)===seat) session.signal(id,'stop'); },
          );
        }
        continue;
      }
      const own = actors.find(a=>a.id===id)?.model.root;
      const visible = own?.visible;
      if (own) own.visible = false;
      body.visible = Boolean(owner);
      try { draw(seat,p,scene,now); }
      finally {
        if (own) own.visible = visible;
        body.visible = false;
      }
    }
  }
  session.onVideo(message=>{
    const seat=seats.get(message.from);
    if(!seat)return;
    if(message.kind==='look'){
      const p=session.latest?.players.find(p=>p.id===message.from);
      if(p?.alive&&!p.staged)seat.look={...message,life:p.deaths,at:performance.now()};
    }else if(message.kind==='styles'){
      seat.styles=message.styles;
      for(const [id,model] of seat.models){
        model.setStyles({...seat.styles,weapon:seat.styles[id]});
      }
    }else if(message.kind==='inspect')seat.inspect=true;
    else seat.link.receive(message);
  });
  return {render, sync, shot(event) {
    const seat=seats.get(event.shooter);
    if(seat)seat.fired=event;
  }, dispose() {
    session.onVideo(null);
    for (const id of [...seats.keys()]) remove(id);
    host.dispose();
    body.removeFromParent();
    disposeObject3D(body);
  }};
}
