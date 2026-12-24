import * as T from 'three';
import {createMatchScene} from './match-scene.js';
import {districtInfo,isDistrict,localizedDistrict} from './districts.js';
import {createBotPool} from './bots.js';
import {QUALITY_PRESETS,applyAnisotropy,createSceneWarmup,drawingScale,estimateRefreshMs,pickAutoQuality,renderDue,HRR_MIN_HZ,HRR_MAX_HZ,targetFpsForSetting,resolveRefreshRateTarget,effectiveShadowTick,pickHardwareAutoQuality,createDrsController,usesScannedMaterials} from './render-budget.js';
import {createBenchTrigger,createBenchTurn,createGpuProbe,createProgramCounter,startBenchMatch} from './perf-probe.js';
import {eyeHeight,playerFits,stepPlayer, JUMP_SPEED} from './player-collision.js';
import {createEquipMotion,createViewmodel} from './viewmodel.js';
import {createPistolShowcase} from './pistol-showcase.js';
import * as knifeModel from './knife-viewmodel.js';
import {createAudio} from './audio.js';
import {advanceFootstep,createLanFootsteps,impactSpatial,shotSpatial,stepSpatial,stepSurface} from './footsteps.js';
import {bindMenuAudio} from './action-audio.js';
import {createEffects} from './effects.js';
import {STYLE_IDS} from './viewmodel-styles.js';
import {precompileScene,warmCombatRendering} from './render-warmup.js';
import {createUI,GUEST_DYES,loadPrimary,savePrimary} from './ui.js';
import {cycleWeapon,saveSettings} from './controls.js';
import {createLanActors} from './lan-actors.js';
import {createGuestCameras} from './lan-cameras.js';
import {receiveView} from './lan-video.js';
import {createLanShotTimeline} from './lan-shot-timeline.js';
import {loadLanLayout} from './lan-layout.js';
import {LAN_WEAPONS,PITCH_LIMIT as maxAng,SUBSTEP} from './lan-movement.js';
import {gameplayFov,SCOPE_VISIBLE_AT,scopeLocked,stepSniperScope} from './sniper-scope.js';
import {createLanPredictor,lanInputDue} from './lan-predict.js';
import {gunDamage,newLanLoadout,rifleCooldown,shotBloom} from './lan-weapon.js';
import {layoutVersion} from './lan-world.js';
import {traceLanHitboxes} from './lan-hitboxes.js';
import {createLanShotPresentation,emitLocalTracer,shotRecoil} from './weapon-presentation.js';
import {CROSSHAIR_HIT_SECONDS,crosshairMode,crosshairTone,hasVisibleEnemy} from './crosshair.js';
import {connectLanSession,openDesktopRoomSession} from './room-state.js';
import {cleanDesktopError} from './desktop-bridge.js';
import {displayActorName,isEnglish,onLocaleChange,syncDesktopLocale,t} from './i18n.js';
import {createGyroController,normalizeScreenAngle,remapGyroAxes} from './gyro-aim.js';
import {classifyViewportLayout,computeViewportMetrics} from './adaptive-viewport.js';
import {createTouchController,isMobileTouchEnvironment,mountTouchControls} from './touch-controls.js';
import {androidServer} from './lan-endpoint.js';
import {
  createGyroStabilizer,
  createKineticGestureRecognizer,
  createGyroPeekController,
  createTacticalSlideController,
  createQuickScopeController,
  createBarrelHeatTracker,
  createTacticalPingTracker,
} from './mobile-innovations.js';
import {createAcousticCompass} from './acoustic-compass.js';
import {loadHudLayout,saveHudLayout,sanitizeHudLayout,HUD_LAYOUT_PRESETS} from './hud-customizer.js';
import {createPerfPassport} from './perf-passport.js';
import './style.css';

const ROUND_SECONDS=300, WIN_SCORE=30, RESPAWN_SECONDS=2.18, DEATH_FALL_SECONDS=1;
const DRAW_TIME=Object.fromEntries(Object.entries(LAN_WEAPONS).map(([kind,w])=>[kind,w.draw]));
const KNIFE_REACH=1.85;
const SNIPER_CADENCE=LAN_WEAPONS.sniper.cadence;
const {clamp,damp}=T.MathUtils;
const TAU=2*Math.PI;
const root=document.querySelector('#app');
const query=new URLSearchParams(location.search);
const parity=import.meta.env.DEV&&navigator.webdriver===true&&query.has('hostparity')&&window.__hostParity;
const defaultDistrict=districtInfo(query.get('map')).id;
let bootDistrict=defaultDistrict;
const returnToLan=()=>location.reload();
const dyeHex=(i)=>GUEST_DYES[Number(i)]?.hex??GUEST_DYES[0].hex;

async function probeBackendMode() {
  const controller=new AbortController();
  const tid=setTimeout(()=>controller.abort(),2500);
  try{
    const res=await fetch('/healthz',{cache:'no-store',signal:controller.signal});
    if(!res.ok)return null;
    const header=(res.headers.get('X-Ember-Room-Mode')||'').toLowerCase();
    if(header==='desktop'||header==='legacy')return header;
    return null;
  }catch{
    return null;
  }finally{
    clearTimeout(tid);
  }
}

let nativeSafeInsets={top:0,right:0,bottom:0,left:0};

function cleanInset(value) {
  const n=typeof value==='string'?Number.parseFloat(value):Number(value);
  return Number.isFinite(n)&&n>0?n:0;
}

function readCssNativeInsets() {
  const style=document.documentElement?.style;
  const computed=typeof getComputedStyle==='function'?getComputedStyle(document.documentElement):null;
  const read=prop=>{
    const inlineVal=style?.getPropertyValue(prop);
    if(inlineVal)return cleanInset(inlineVal);
    return computed?cleanInset(computed.getPropertyValue(prop)):0;
  };
  return {
    top:read('--eq-native-safe-top'),
    right:read('--eq-native-safe-right'),
    bottom:read('--eq-native-safe-bottom'),
    left:read('--eq-native-safe-left'),
  };
}

function readInitialNativeInsets() {
  const fromCss=readCssNativeInsets();
  let fromBridge=null;
  try{
    const raw=window.emberAndroid?.getSafeInsets?.();
    if(typeof raw==='string'&&raw)fromBridge=JSON.parse(raw);
    else if(raw&&typeof raw==='object')fromBridge=raw;
  }catch{/* Ignore malformed bridge insets. */}
  return {
    top:Math.max(fromCss.top,cleanInset(fromBridge?.top)),
    right:Math.max(fromCss.right,cleanInset(fromBridge?.right)),
    bottom:Math.max(fromCss.bottom,cleanInset(fromBridge?.bottom)),
    left:Math.max(fromCss.left,cleanInset(fromBridge?.left)),
  };
}

function parseInsetArgs(topOrObj,right,bottom,left) {
  if(topOrObj&&typeof topOrObj==='object'){
    return {
      top:cleanInset(topOrObj.top),
      right:cleanInset(topOrObj.right),
      bottom:cleanInset(topOrObj.bottom),
      left:cleanInset(topOrObj.left),
    };
  }
  return {
    top:cleanInset(topOrObj),
    right:cleanInset(right),
    bottom:cleanInset(bottom),
    left:cleanInset(left),
  };
}

function writeNativeSafeCss(insets) {
  const s=document.documentElement?.style;
  if(!s)return;
  s.setProperty('--eq-native-safe-top',`${insets.top}px`);
  s.setProperty('--eq-native-safe-right',`${insets.right}px`);
  s.setProperty('--eq-native-safe-bottom',`${insets.bottom}px`);
  s.setProperty('--eq-native-safe-left',`${insets.left}px`);
}

function applyViewportLayout({width,height,dpr=window.devicePixelRatio||1,preset='high',touch=false}={}) {
  const cssInsets=readCssNativeInsets();
  const safeInsets={
    top:Math.max(nativeSafeInsets.top,cssInsets.top),
    right:Math.max(nativeSafeInsets.right,cssInsets.right),
    bottom:Math.max(nativeSafeInsets.bottom,cssInsets.bottom),
    left:Math.max(nativeSafeInsets.left,cssInsets.left),
  };
  const metrics=computeViewportMetrics({width,height,dpr,safeInsets,preset,touch});
  const layout=metrics.layout??classifyViewportLayout({width,height,touch,safeInsets});
  root.dataset.layoutClass=layout.layoutClass;
  root.dataset.compactHud=layout.compactHud?'1':'0';
  root.dataset.portrait=layout.portrait?'1':'0';
  root.dataset.ultrawide=layout.ultrawide?'1':'0';
  root.style.setProperty('--eq-hud-scale',layout.hudScale.toFixed(3));
  root.style.setProperty('--eq-touch-scale',layout.touchScale.toFixed(3));
  return {metrics,layout};
}

function currentScreenAngle() {
  try{
    const nativeAngle=window.emberAndroid?.getScreenAngle?.();
    if(typeof nativeAngle==='number'&&Number.isFinite(nativeAngle)){
      return normalizeScreenAngle(nativeAngle);
    }
  }catch{/* Fall back to browser orientation APIs. */}
  const raw=window.screen?.orientation?.angle??window.orientation;
  if(typeof raw==='number'&&Number.isFinite(raw))return normalizeScreenAngle(raw);
  return 90;
}

function detectTouchMode() {
  return isMobileTouchEnvironment({
    emberAndroid:window.emberAndroid,
    touchQuery:query.get('touch')==='1'||query.get('touch')==='true',
    coarsePointer:Boolean(window.matchMedia?.('(pointer: coarse)')?.matches),
    maxTouchPoints:Number(navigator.maxTouchPoints||0),
    mobileUa:/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Tablet/i.test(navigator.userAgent||''),
  });
}

async function bootLayoutAudit({district=defaultDistrict}={}) {
  bootDistrict=district;
  nativeSafeInsets=readInitialNativeInsets();
  writeNativeSafeCss(nativeSafeInsets);
  const touchMode=detectTouchMode();

  const surface=document.createElement('canvas');
  surface.className='game-canvas';
  surface.setAttribute('aria-label',t('main.surfaceAria',{map:localizedDistrict(district).name}));
  root.replaceChildren(surface);

  let gyro, touch, touchOverlay=null;
  const ui=createUI(root,{
    district,
    lan:false,
    guestMode:false,
    capabilities:{mode:'web-only',hasDesktop:false},
    initialPrimary:'rifle',
    onSettingsChange:next=>{
      gyro?.setConfig({mode:next.gyroMode,sensitivity:next.gyroSensitivity,invertY:next.gyroInvertY});
      touch?.setConfig({
        touchSensitivity:next.touchSensitivity,
        crouchToggle:next.crouchToggle,
        adsToggle:next.adsToggle,
        invertY:Boolean(next.invertY),
        fireDragAim:next.fireDragAim!==false,
        floatingStick:next.floatingStick!==false,
      });
      ui.setGyroStatus?.({...gyro.getStatus(),progress:gyro.getCalibration().progress});
    },
    onGyroCalibrate:()=>{
      gyro?.startCalibration();
      ui.setGyroStatus?.({...gyro.getStatus(),progress:gyro.getCalibration().progress});
    },
  });
  gyro=createGyroController({
    mode:ui.settings.gyroMode,
    sensitivity:ui.settings.gyroSensitivity,
    invertY:ui.settings.gyroInvertY,
    screenAngle:currentScreenAngle(),
  });
  touch=createTouchController({
    touchSensitivity:ui.settings.touchSensitivity,
    crouchToggle:ui.settings.crouchToggle,
    adsToggle:ui.settings.adsToggle,
    invertY:Boolean(ui.settings.invertY),
    fireDragAim:ui.settings.fireDragAim!==false,
    floatingStick:ui.settings.floatingStick!==false,
  });
  if(touchMode)touchOverlay=mountTouchControls(root,touch,{t});
  ui.setTouchMode?.(touchMode);
  ui.setDisplayCapabilities?.({maxHz:165,supportedHz:[60,90,120,144,165]});
  ui.setGyroStatus?.({...gyro.getStatus(),progress:gyro.getCalibration().progress});

  function auditResize() {
    const w=Math.max(1,root.clientWidth||window.innerWidth);
    const h=Math.max(1,root.clientHeight||window.innerHeight);
    const {metrics}=applyViewportLayout({width:w,height:h,dpr:window.devicePixelRatio||1,preset:'high',touch:touchMode});
    surface.width=metrics.backingWidth;
    surface.height=metrics.backingHeight;
  }
  auditResize();
  window.addEventListener('resize',auditResize);
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(()=>auditResize());
    observer.observe(root);
  }
  window.visualViewport?.addEventListener('resize',auditResize);
  window.addEventListener('orientationchange',()=>{auditResize();requestAnimationFrame(auditResize);});
  document.addEventListener('fullscreenchange',auditResize);
  window.__emberAndroidInsets=(topOrObj,right,bottom,left)=>{
    nativeSafeInsets=parseInsetArgs(topOrObj,right,bottom,left);
    writeNativeSafeCss(nativeSafeInsets);
    auditResize();
  };

  const samplePlayer={x:0,z:0,yaw:0,alive:true,hp:84};
  const sampleEnemies=[
    {x:12,z:-9,alive:true},
    {x:-14,z:7,alive:true},
    {x:6,z:15,alive:true},
  ];
  const sampleMap={minX:-40,maxX:40,minZ:-40,maxZ:40,blocks:[]};
  const sampleRows=[
    {name:'你',kills:5,deaths:2,isPlayer:true},
    {name:'岬鸦',kills:4,deaths:3,isPlayer:false},
    {name:'白鹭',kills:3,deaths:4,isPlayer:false},
  ];

  function populateFeed() {
    const feedEl=root.querySelector('.eq-feed');
    if(feedEl)feedEl.replaceChildren();
    ui.killfeed({killer:'白鹭',victim:'潮汐',head:false,weapon:'rifle',local:false});
    ui.killfeed({killer:'你',victim:'岬鸦',head:true,weapon:'rifle',local:true});
  }

  function setState(state) {
    if(state==='lobby'){
      touchOverlay?.syncState({visible:false});
      ui.openSettings?.(false);
      ui.setCrosshair('hidden','neutral',false);
      ui.screen('start');
      auditResize();
      return;
    }
    if(state==='settings'){
      touchOverlay?.syncState({visible:false});
      ui.setCrosshair('hidden','neutral',false);
      ui.screen('start');
      ui.openSettings?.(true);
      auditResize();
      return;
    }
    if(state==='hud'){
      ui.openSettings?.(false);
      ui.screen('playing');
      ui.setCrosshair('hip','neutral',false);
      ui.update({
        hp:84,weapon:'rifle',primary:'rifle',scoped:false,equipping:false,
        ammo:24,reserve:90,kills:5,deaths:2,time:252,fps:144,reloading:false,
        dead:false,respawn:0,spread:5,crouched:false,
        sniperCharge:1,sniperShots:0,rezoom:false,elapsed:12,
        rows:sampleRows,scores:false,player:samplePlayer,enemies:sampleEnemies,map:sampleMap,
      });
      ui.setPerfTelemetry?.({fps:144,targetHz:165,drsScale:1,quality:'ultra3k',thermalStatus:0},{force:true});
      populateFeed();
      ui.resetKillBadge?.();
      ui.showKillBadge({head:true,weapon:'rifle',skin:ui.styles.rifle,streak:3,victim:'岬鸦'});
      ui.notice(t('main.noticeSoloFfa'));
      touchOverlay?.syncState({visible:touchMode,weapon:'rifle',primary:'rifle',alive:true,aiming:false,crouch:false,gyroActive:true,showScores:false});
      auditResize();
      return;
    }
    if(state==='scoped'){
      ui.openSettings?.(false);
      ui.screen('playing');
      ui.setCrosshair('hidden','neutral',true);
      ui.update({
        hp:84,weapon:'sniper',primary:'sniper',scoped:true,equipping:false,
        ammo:4,reserve:20,kills:6,deaths:2,time:246,fps:144,reloading:false,
        dead:false,respawn:0,spread:2,crouched:false,
        sniperCharge:1,sniperShots:1,rezoom:false,elapsed:18,
        rows:sampleRows,scores:false,player:samplePlayer,enemies:sampleEnemies,map:sampleMap,
      });
      ui.setPerfTelemetry?.({fps:144,targetHz:165,drsScale:1,quality:'ultra3k',thermalStatus:0},{force:true});
      populateFeed();
      ui.resetKillBadge?.();
      ui.showKillBadge({head:true,weapon:'sniper',skin:ui.styles.sniper,streak:4,victim:'白鹭'});
      ui.notice(t('main.noticeSoloFfa'));
      touchOverlay?.syncState({visible:touchMode,weapon:'sniper',primary:'sniper',alive:true,aiming:true,crouch:false,gyroActive:true,showScores:false});
      auditResize();
    }
  }

  setState('lobby');
  window.__emberLayoutAudit={setState};
  document.documentElement.dataset.emberReady='1';
}

async function boot({
  district=defaultDistrict,
  session=null,
  guestMode=false,
  capabilities={mode:'web-only',hasDesktop:false},
  initialDesktopGuestUrl=null,
  initialAndroidServerUrl=null,
  hostParity=false,
  bootNotice='',
}={}) {
  const desktop=window.emberDesktop??null;
  const bootRoom=session?.room;
  let guestCameras, videoUnavailable=false;
  const verifyMode=!session&&!guestMode&&import.meta.env.DEV&&query.has('verify');
  const renderReference=verifyMode&&query.has('render-reference');
  const stepped=verifyMode&&query.has('stepped');
  // Headless GPU benchmark: scripted input, never requests pointer lock or reads OS input.
  const benchMode=!session&&!guestMode&&import.meta.env.DEV&&query.has('bench');
  const lanProbeMode=(session||desktop||guestMode||parity)&&navigator.webdriver===true&&query.has('lanprobe');
  const measureFrames=benchMode||(lanProbeMode&&!session?.video);
  let loadingStarted=measureFrames?performance.now():0;
  let loadMs, menuMs, shotTiming;
  let ready=false;
  bootDistrict=district;
  const audio=createAudio();

  let primary=loadPrimary();
  let changeQuality=()=>{};
  let startInput=()=>{};
  let lanReturning=false;
  let applyStyles=()=>{};

  let stream=null, renderer, match, scene, camera, sun, map, player, bots;
  let mode='start', pending=null, quality='high', config=QUALITY_PRESETS.high, fps=0;

  let lobbyMode=hostParity?'lan':'solo';
  let lanTab='host';
  let lanStatus={hosting:false,invite:null,address:null,listenerActive:false,friends:0,inMatch:false};
  let nics=[];
  let desktopGuestPending=null;
  let knownFriendIds=new Set();
  let prewarmedDistrict=null;
  let lanActorsWarmed=null;
  let lanActorsWarmedCount=0;
  let prewarmedLayout=null;
  let prewarmToken=0;
  let lanStartTimer=null;
  let sessionUnsubStatus=null;
  let sessionUnsubRoom=null;

  let syncInputSettings=()=>{};
  let handleGyroCalibrate=()=>{};
  let handleHudLayoutChange=()=>{};
  let handleApplyPerfAdvice=()=>{};
  let handleBatterySaver=()=>{};

  const ui=createUI(root,{
    district,
    lan:Boolean(session&&!session.single),
    guestMode,
    capabilities,
    desktopUpdate:desktop?.update,
    initialPrimary:primary,
    onDistrict:handleDistrictSelect,
    onModeChange:handleModeChange,
    onLanTabChange:handleLanTabChange,
    onLanOpenInvite:handleLanOpenInvite,
    onLanCloseInvite:handleLanCloseInvite,
    onLanSwitchNic:handleLanSwitchNic,
    onLanSetPassword:handleLanSetPassword,
    onLanKick:handleLanKick,
    onLanDisconnectAll:handleLanDisconnectAll,
    onLanStartMatch:handleLanStartMatch,
    onLanChangeMap:handleLanChangeMap,
    onLanReturnToLobby:handleLanReturnToLobby,
    onLanToSolo:handleLanToSolo,
    onBotConfig:handleBotConfig,
    onDesktopGuestConnect:handleDesktopGuestConnect,
    onDesktopGuestLeave:handleDesktopGuestLeave,
    onGuestJoin:handleGuestJoin,
    onGuestRetry:handleGuestRetry,
    onGuestFallbackSolo:handleGuestFallbackSolo,
    onGuestLeave:handleGuestLeave,
    onProfileUpdate:handleProfileUpdate,
    onCancelReconnect:handleCancelReconnect,
    onMenu:returnToMenu,
    onLobby:handleLobbyLeave,
    onStart:()=>startInput('new'),
    onResume:()=>startInput('resume'),
    onRestart:()=>startInput('new'),
    onPrimary:(kind,meta)=>handlePrimaryChange(kind,meta),
    onCloseBackpack:(meta)=>handleCloseBackpack(meta),
    onScopeFire:lanProbeMode?()=>lanProbe.scopeFired():undefined,
    onQuality:value=>changeQuality(value),
    onVolume:value=>audio.setVolume(value),
    onSettingsChange:next=>syncInputSettings(next),
    onGyroCalibrate:()=>handleGyroCalibrate(),
    onHudLayoutChange:next=>handleHudLayoutChange(next),
    onApplyPerfAdvice:key=>handleApplyPerfAdvice(key),
    onBatterySaver:()=>handleBatterySaver(),
    onResult:won=>audio.round(won?'win':'end'),
    onReady:()=>audio.ui('confirm'),
    onStyles:next=>applyStyles(next),
  });

  nativeSafeInsets=readInitialNativeInsets();
  writeNativeSafeCss(nativeSafeInsets);
  let touchMode=detectTouchMode();
  let touchSessionActive=false;
  let touchFireHeld=false;
  let lastTouchSprint=false;
  let touchOverlay=null;
  let nativeGyroActive=false;
  let lastDeviceMotionMs=null;
  let motionPermissionRequested=false;
  let lastGyroUiSync=0;
  let lastGyroStatusKey='';
  let lastGyroAvail=false;
  let lastGyroCal=false;

  let displayMaxHz=0;
  let displaySupportedHz=[];
  let currentThermalStatus=0;
  let thermalRecommendedMaxHz=null;
  let currentDrsScale=1;
  let currentShedHeavyPasses=false;
  let cachedRefreshMs=1000/60;
  let hasMeasuredRefresh=false;
  let activeTargetFps=60;
  let lastNativeTargetHz=-1;
  let viewportCssW=1;
  let viewportCssH=1;
  let viewportBaseScale=1;

  const drsAllowed=()=>Boolean(ui.settings.dynamicResolution!==false&&!verifyMode&&!stepped&&!benchMode&&!lanProbeMode);
  const drs=createDrsController({
    targetFps:activeTargetFps,
    enabled:drsAllowed(),
  });

  function readDisplayCapabilities(){
    let info=null;
    try{
      const raw=window.emberAndroid?.getDisplayInfo?.();
      if(typeof raw==='string'&&raw)info=JSON.parse(raw);
      else if(raw&&typeof raw==='object')info=raw;
    }catch{/* Ignore malformed bridge display info. */}
    if(!info)return;
    const supported=Array.isArray(info.supportedHz)
      ?info.supportedHz.map(Number).filter(hz=>Number.isFinite(hz)&&hz>=30&&hz<=360)
      :[];
    const maxRaw=Number(info.maxHz);
    const prefRaw=Number(info.preferredHz);
    const curRaw=Number(info.currentHz);
    displaySupportedHz=supported;
    displayMaxHz=Number.isFinite(maxRaw)&&maxRaw>=30
      ?maxRaw
      :(supported.length?Math.max(...supported):(Number.isFinite(prefRaw)&&prefRaw>=30?prefRaw:(Number.isFinite(curRaw)&&curRaw>=30?curRaw:0)));
    ui.setDisplayCapabilities?.({maxHz:displayMaxHz||undefined,supportedHz:displaySupportedHz});
  }

  function telemetryTargetHz(){
    const measuredHz=1000/Math.max(4,cachedRefreshMs);
    if(displayMaxHz>0)return Math.round(activeTargetFps||Math.min(HRR_MAX_HZ,displayMaxHz));
    if(hasMeasuredRefresh&&Number.isFinite(activeTargetFps)&&activeTargetFps>0){
      return Math.round(Math.min(activeTargetFps,measuredHz));
    }
    return Math.round(Number.isFinite(activeTargetFps)&&activeTargetFps>0?activeTargetFps:measuredHz);
  }

  function applyRenderScale(nextScale){
    const clamped=Number.isFinite(nextScale)&&nextScale>0?clamp(nextScale,0.4,1):1;
    currentDrsScale=clamped;
    if(!match||stream||!renderer)return;
    const w=viewportCssW>0?viewportCssW:Math.max(1,root.clientWidth||window.innerWidth);
    const h=viewportCssH>0?viewportCssH:Math.max(1,root.clientHeight||window.innerHeight);
    const baseScale=viewportBaseScale>0?viewportBaseScale:drawingScale({dpr:window.devicePixelRatio||1,width:w,height:h,preset:quality});
    renderer.setPixelRatio(baseScale*clamped);
    renderer.setSize(w,h,false);
    if(config.composite&&match.highComposite){
      const bw=Math.max(1,surface.width), bh=Math.max(1,surface.height);
      match.highComposite.setSize(bw,bh,config.ao.scale);
    }
  }

  function syncDisplayRefreshTarget(){
    const isAndroidShell=Boolean(window.emberAndroid?.isAndroid?.());
    const setting=ui.settings.frameRate;
    let panelHz;
    if(displaySupportedHz.length>0){
      panelHz=resolveRefreshRateTarget({
        supportedHz:displaySupportedHz,
        requestedHz:0,
        minHrrHz:HRR_MIN_HZ,
        maxHrrHz:HRR_MAX_HZ,
      });
    }else if(displayMaxHz>0){
      panelHz=Math.min(HRR_MAX_HZ,displayMaxHz);
    }else{
      panelHz=1000/Math.max(4,cachedRefreshMs);
    }
    let desired=targetFpsForSetting(setting,panelHz);
    if(Number.isFinite(thermalRecommendedMaxHz)&&thermalRecommendedMaxHz>0){
      desired=Math.min(desired,thermalRecommendedMaxHz);
    }
    if(displayMaxHz>0){
      desired=Math.min(desired,Math.min(HRR_MAX_HZ,displayMaxHz));
    }
    activeTargetFps=Number.isFinite(desired)&&desired>0?desired:60;
    const drsTarget=hasMeasuredRefresh
      ?Math.min(activeTargetFps,1000/Math.max(4,cachedRefreshMs))
      :activeTargetFps;
    drs.setTargetFps(drsTarget);
    if(isAndroidShell&&typeof window.emberAndroid?.setTargetRefreshRate==='function'){
      const requestedNative=(setting==='full'&&!thermalRecommendedMaxHz)?0:activeTargetFps;
      const nativeHz=displaySupportedHz.length>0
        ?resolveRefreshRateTarget({
          supportedHz:displaySupportedHz,
          requestedHz:requestedNative,
          minHrrHz:HRR_MIN_HZ,
          maxHrrHz:HRR_MAX_HZ,
        })
        :Math.max(30,Math.min(HRR_MAX_HZ,requestedNative>0?requestedNative:panelHz));
      if(Math.abs(nativeHz-lastNativeTargetHz)>0.1){
        lastNativeTargetHz=nativeHz;
        try{window.emberAndroid.setTargetRefreshRate(nativeHz);}catch{/* Ignore bridge error. */}
      }
    }
  }

  function applyDrsPressureState(){
    const st=drs.getState();
    currentShedHeavyPasses=Boolean(st.shedHeavyPasses);
    const nextMaxHz=Number.isFinite(st.recommendedMaxHz)&&st.recommendedMaxHz>0?st.recommendedMaxHz:null;
    const hzChanged=nextMaxHz!==thermalRecommendedMaxHz;
    thermalRecommendedMaxHz=nextMaxHz;
    if(Math.abs(st.scale-currentDrsScale)>1e-6){
      applyRenderScale(st.scale);
    }
    if(hzChanged){
      syncDisplayRefreshTarget();
    }
    if(!stream?.video?.videoHeight){
      ui.setPerfTelemetry?.({
        fps:stream?.fps??fps,
        targetHz:telemetryTargetHz(),
        drsScale:currentDrsScale,
        quality,
        thermalStatus:currentThermalStatus,
      },{force:true});
    }
  }

  function shadowStride(){
    if(!sun||!config||config.shadow<=0||!(config.tick>0))return 0;
    if(stepped||verifyMode)return config.tick;
    return effectiveShadowTick(config.tick,cachedRefreshMs);
  }

  function readHardwareInfo(){
    let nativeInfo=null;
    try{
      const raw=window.emberAndroid?.getDeviceTierInfo?.();
      if(typeof raw==='string'&&raw)nativeInfo=JSON.parse(raw);
      else if(raw&&typeof raw==='object')nativeInfo=raw;
    }catch{/* Ignore malformed bridge device tier info. */}
    let rendererStr='';
    let maxTexSize=0;
    if(renderer){
      try{
        const gl=renderer.getContext();
        const dbg=gl?.getExtension('WEBGL_debug_renderer_info');
        rendererStr=String((dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER))||'');
        maxTexSize=Number(gl?.getParameter(gl.MAX_TEXTURE_SIZE))||0;
      }catch{/* Ignore WebGL capability probe errors. */}
    }
    const nativeRamMb=Number(nativeInfo?.totalRamMb);
    const navMemGb=Number(navigator.deviceMemory);
    const nativeCores=Number(nativeInfo?.cpuCores);
    const navCores=Number(navigator.hardwareConcurrency);
    const nativeMaxHz=Number(nativeInfo?.maxRefreshHz);
    const maxRefreshHz=displayMaxHz||(Number.isFinite(nativeMaxHz)&&nativeMaxHz>0?nativeMaxHz:Math.round(1000/cachedRefreshMs));
    return {
      totalRamMb:Number.isFinite(nativeRamMb)&&nativeRamMb>0?nativeRamMb:undefined,
      deviceMemoryGb:Number.isFinite(navMemGb)&&navMemGb>0?navMemGb:undefined,
      cpuCores:Number.isFinite(nativeCores)&&nativeCores>0?nativeCores:(Number.isFinite(navCores)&&navCores>0?navCores:undefined),
      renderer:rendererStr,
      maxTextureSize:maxTexSize,
      socModel:typeof nativeInfo?.socModel==='string'?nativeInfo.socModel:'',
      isLowRam:Boolean(nativeInfo?.isLowRam)||(maxTexSize>0&&maxTexSize<=4096&&Boolean(touchMode||window.emberAndroid?.isAndroid?.())),
      powerSave:Boolean(nativeInfo?.powerSave),
      maxRefreshHz,
      supportedHz:displaySupportedHz.length?displaySupportedHz:undefined,
      thermalStatus:Number.isFinite(Number(nativeInfo?.thermalStatus))?Math.max(0,Math.floor(Number(nativeInfo.thermalStatus))):0,
    };
  }

  const HAPTIC_POLICY=Object.freeze({
    kill:{priority:5,cooldownMs:40},
    headshot:{priority:4,cooldownMs:35},
    hurt:{priority:4,cooldownMs:90},
    hit:{priority:3,cooldownMs:45},
    sniper:{priority:3,cooldownMs:80},
    knife_heavy:{priority:3,cooldownMs:100},
    reloadDone:{priority:2,cooldownMs:60},
    reload:{priority:2,cooldownMs:80},
    swap:{priority:2,cooldownMs:70},
    slide:{priority:2,cooldownMs:180},
    pistol:{priority:2,cooldownMs:70},
    knife_light:{priority:2,cooldownMs:80},
    fire:{priority:1,cooldownMs:80},
    heartbeat:{priority:1,cooldownMs:260},
    tick:{priority:0,cooldownMs:120},
  });
  let lastHapticAt=-Infinity;
  let lastHapticPriority=-1;
  const lastHapticKindAt=Object.create(null);
  function triggerHaptic(kind){
    if(ui.settings.haptics===false||verifyMode||benchMode||lanProbeMode)return;
    if(!window.emberAndroid?.hapticTap)return;
    const policy=HAPTIC_POLICY[kind];
    if(!policy)return;
    const now=performance.now();
    const prevKindAt=lastHapticKindAt[kind]??-Infinity;
    if(now-prevKindAt<policy.cooldownMs)return;
    if(policy.priority<lastHapticPriority&&now-lastHapticAt<55)return;
    lastHapticAt=now;
    lastHapticPriority=policy.priority;
    lastHapticKindAt[kind]=now;
    try{window.emberAndroid?.hapticTap?.(kind);}catch{/* Ignore bridge error. */}
  }

  const gyro=createGyroController({
    mode:ui.settings.gyroMode,
    sensitivity:ui.settings.gyroSensitivity,
    invertY:ui.settings.gyroInvertY,
    screenAngle:currentScreenAngle(),
  });
  const touch=createTouchController({
    touchSensitivity:ui.settings.touchSensitivity,
    crouchToggle:ui.settings.crouchToggle,
    adsToggle:ui.settings.adsToggle,
    invertY:Boolean(ui.settings.invertY),
    fireDragAim:ui.settings.fireDragAim!==false,
    floatingStick:ui.settings.floatingStick!==false,
  });

  // Phase 3 Mobile FPS Innovations (#1-#12)
  const gyroStabilizer=createGyroStabilizer();
  const kineticGestures=createKineticGestureRecognizer();
  const gyroPeek=createGyroPeekController();
  const tacticalSlide=createTacticalSlideController();
  const quickScope=createQuickScopeController();
  const barrelHeat=createBarrelHeatTracker();
  const tacticalPings=createTacticalPingTracker();
  const acousticCompass=createAcousticCompass();
  const perfPassport=createPerfPassport();
  const lanPeerReloading=new Map();
  const DEG_TO_RAD=Math.PI/180;
  let lastNativePushNs=null;
  let lastGyroYawRate=0;
  let lastGyroPitchRate=0;
  let lastGyroRollRate=0;
  let gyroRollAngle=0;
  let lastGyroSampleAt=0;
  let lastGyroRateHz=0;
  let lastGyroVisSync=0;
  let lastBreathFocus=0;
  let prevBreathFocused=false;
  let prevCrouchHeld=false;
  let quickScopeActive=false;
  let quickScopePointerId=null;
  let quickScopeSuppressEdge=false;
  let quickScopePendingAimTap=false;
  let quickScopePendingFireTap=false;
  let quickScopePendingUnscopeTap=false;
  let lastHardwareTier='unknown';

  let hudLayout=loadHudLayout();
  let lastAppliedHudPreset=hudLayout.preset;
  if(Object.hasOwn(HUD_LAYOUT_PRESETS,ui.settings.hudPreset)&&ui.settings.hudPreset!==hudLayout.preset){
    let hasStoredLayout=false;
    try{hasStoredLayout=Boolean(localStorage.getItem('ember-quay.hud-layout'));}catch{}
    if(!hasStoredLayout){
      hudLayout=sanitizeHudLayout(HUD_LAYOUT_PRESETS[ui.settings.hudPreset]);
      saveHudLayout(hudLayout);
      lastAppliedHudPreset=hudLayout.preset;
    }else{
      ui.settings.hudPreset=hudLayout.preset;
      saveSettings(ui.settings);
    }
  }
  ui.setHudLayout?.(hudLayout);

  function syncSettingsControlsToDom(){
    const qEl=root.querySelector('[data-testid="quality"]');
    if(qEl&&qEl.value!==ui.settings.quality)qEl.value=ui.settings.quality;
    const fEl=root.querySelector('[data-testid="frame-rate"]');
    if(fEl&&fEl.value!==ui.settings.frameRate)fEl.value=ui.settings.frameRate;
    const drsEl=root.querySelector('[data-testid="dynamic-resolution"]');
    if(drsEl&&drsEl.checked!==Boolean(ui.settings.dynamicResolution))drsEl.checked=Boolean(ui.settings.dynamicResolution);
    ui.syncSettings?.();
  }

  function pushGyroVisualizerToUi(force=false){
    if(!ui.isSettingsOpen?.()||typeof ui.updateGyroVisualizer!=='function')return;
    const now=performance.now();
    if(!force&&now-lastGyroVisSync<16)return;
    lastGyroVisSync=now;
    const cal=gyro.getCalibration();
    ui.updateGyroVisualizer({
      yawRate:lastGyroYawRate,
      pitchRate:lastGyroPitchRate,
      rollRate:lastGyroRollRate,
      breathFocus:lastBreathFocus,
      bias:{x:cal.bias.wx,y:cal.bias.wy,z:cal.bias.wz,wx:cal.bias.wx,wy:cal.bias.wy,wz:cal.bias.wz},
      calibrating:Boolean(cal.active),
      sensitivity:ui.settings.gyroSensitivity,
    });
  }

  function recordGyroRates(wx,wy,wz,dtSec,angle,sampleCount=1){
    if(!Number.isFinite(wx)||!Number.isFinite(wy)||!Number.isFinite(wz))return;
    const cal=gyro.getCalibration();
    const b=cal.bias;
    const effAngle=angle!==undefined&&angle!==null?normalizeScreenAngle(angle):currentScreenAngle();
    const mapped=remapGyroAxes(wx-b.wx,wy-b.wy,wz-b.wz,effAngle);
    lastGyroYawRate=mapped.yawRate;
    lastGyroPitchRate=mapped.pitchRate;
    lastGyroRollRate=mapped.rollRate;
    lastGyroSampleAt=performance.now();
    if(Number.isFinite(dtSec)&&dtSec>1e-4){
      const safeDt=Math.min(dtSec,0.05);
      if(Math.abs(mapped.rollRate)>0.025){
        gyroRollAngle=clamp(gyroRollAngle+mapped.rollRate*safeDt,-0.9,0.9);
      }
      const instHz=clamp((Number.isFinite(sampleCount)&&sampleCount>0?sampleCount:1)/dtSec,1,1000);
      lastGyroRateHz=lastGyroRateHz>0?lastGyroRateHz*0.85+instHz*0.15:instHz;
    }
    if(ui.isSettingsOpen?.())pushGyroVisualizerToUi();
  }

  function readInitialBatteryState(){
    try{
      const raw=window.emberAndroid?.getDeviceTierInfo?.();
      let info=null;
      if(typeof raw==='string'&&raw)info=JSON.parse(raw);
      else if(raw&&typeof raw==='object')info=raw;
      if(info&&Number.isFinite(Number(info.batteryPct))){
        ui.setBatteryState?.({batteryPct:Number(info.batteryPct),charging:Boolean(info.charging)});
      }
    }catch{/* Ignore malformed bridge battery state. */}
  }

  handleHudLayoutChange=nextLayout=>{
    hudLayout=sanitizeHudLayout(nextLayout);
    lastAppliedHudPreset=hudLayout.preset;
    saveHudLayout(hudLayout);
    touchOverlay?.applyCustomLayout?.(hudLayout);
    if(ui.settings.hudPreset!==hudLayout.preset){
      ui.settings.hudPreset=hudLayout.preset;
      saveSettings(ui.settings);
    }
  };

  const QUALITY_STEP_DOWN=Object.freeze({
    ultra3k:'ultra',
    ultra:'high',
    high:'balanced',
    auto:'balanced',
    balanced:'fast',
    fast:'lite',
    lite:'lite',
  });
  handleApplyPerfAdvice=adviceKey=>{
    if(adviceKey==='passport.advice.thermalSevere'){
      ui.settings.quality='lite';
      ui.settings.frameRate='60';
      ui.settings.dynamicResolution=true;
    }else if(adviceKey==='passport.advice.thermalModerate'){
      ui.settings.quality=QUALITY_STEP_DOWN[quality]??'balanced';
      if(ui.settings.frameRate==='full'||ui.settings.frameRate==='165'||ui.settings.frameRate==='144'){
        ui.settings.frameRate='120';
      }
      ui.settings.dynamicResolution=true;
    }else if(adviceKey==='passport.advice.lowerQuality'){
      ui.settings.quality=QUALITY_STEP_DOWN[quality]??'balanced';
      ui.settings.dynamicResolution=true;
    }else if(adviceKey==='passport.advice.enableDrsBalance'){
      ui.settings.dynamicResolution=true;
      if(quality==='ultra3k'||quality==='ultra'||quality==='high')ui.settings.quality='balanced';
    }else{
      return;
    }
    saveSettings(ui.settings);
    changeQuality(ui.settings.quality);
    syncInputSettings(ui.settings);
    syncSettingsControlsToDom();
  };

  handleBatterySaver=()=>{
    ui.settings.quality='lite';
    ui.settings.frameRate='60';
    ui.settings.dynamicResolution=true;
    saveSettings(ui.settings);
    changeQuality('lite');
    syncInputSettings(ui.settings);
    syncDisplayRefreshTarget();
    syncSettingsControlsToDom();
  };

  function pushGyroStatusToUi(force=false){
    const status=gyro.getStatus();
    const cal=gyro.getCalibration();
    const payload={...status,progress:cal.progress};
    const key=`${payload.available}|${payload.source}|${payload.active}|${payload.calibrating}|${payload.mode}|${Math.round((payload.progress||0)*100)}`;
    lastGyroAvail=Boolean(payload.available);
    lastGyroCal=Boolean(payload.calibrating);
    if(!force&&key===lastGyroStatusKey)return;
    lastGyroStatusKey=key;
    ui.setGyroStatus?.(payload);
  }
  syncInputSettings=(nextSettings=ui.settings)=>{
    gyro.setConfig({
      mode:nextSettings.gyroMode,
      sensitivity:nextSettings.gyroSensitivity,
      invertY:nextSettings.gyroInvertY,
    });
    touch.setConfig({
      touchSensitivity:nextSettings.touchSensitivity,
      crouchToggle:nextSettings.crouchToggle,
      adsToggle:nextSettings.adsToggle,
      invertY:Boolean(nextSettings.invertY),
      fireDragAim:nextSettings.fireDragAim!==false,
      floatingStick:nextSettings.floatingStick!==false,
    });
    audio.setProfile?.(nextSettings.audioProfile);
    if(nextSettings.hudPreset&&nextSettings.hudPreset!==lastAppliedHudPreset&&Object.hasOwn(HUD_LAYOUT_PRESETS,nextSettings.hudPreset)){
      hudLayout=sanitizeHudLayout(HUD_LAYOUT_PRESETS[nextSettings.hudPreset]);
      lastAppliedHudPreset=hudLayout.preset;
      saveHudLayout(hudLayout);
      touchOverlay?.applyCustomLayout?.(hudLayout);
      ui.setHudLayout?.(hudLayout);
    }
    drs.setEnabled(drsAllowed());
    const drsState=drs.getState();
    currentShedHeavyPasses=Boolean(drsState.shedHeavyPasses);
    if(Math.abs(drsState.scale-currentDrsScale)>1e-6){
      applyRenderScale(drsState.scale);
    }
    syncDisplayRefreshTarget();
    try{window.emberAndroid?.setGyroEnabled?.(nextSettings.gyroMode!=='off');}catch{/* Ignore bridge error. */}
    pushGyroStatusToUi(true);
    pushGyroVisualizerToUi(true);
  };
  handleGyroCalibrate=()=>{
    gyro.startCalibration();
    gyroRollAngle=0;
    gyroPeek.reset();
    gyroStabilizer.reset();
    try{window.emberAndroid?.recenterGyro?.();}catch{/* Ignore bridge error. */}
    pushGyroStatusToUi(true);
    pushGyroVisualizerToUi(true);
  };
  function ensureTouchOverlay(){
    if(touchOverlay)return touchOverlay;
    touchOverlay=mountTouchControls(root,touch,{
      t,
      onModeQuery:()=>mode==='playing'&&touchSessionActive,
      onTriggerInput:payload=>{
        audio.unlock();
        if(typeof handleTouchTriggerInput==='function')handleTouchTriggerInput(payload);
      },
    });
    touchOverlay.applyCustomLayout?.(hudLayout);
    return touchOverlay;
  }
  readDisplayCapabilities();
  readInitialBatteryState();
  if(touchMode)ensureTouchOverlay();
  ui.setTouchMode?.(touchMode);
  syncInputSettings(ui.settings);

  if(hostParity)ui.setLobbyState({mode:'lan',lanTab:'host',hostParity:true});
  if(bootNotice)ui.toast(bootNotice,{tone:'w',ms:4800});
  if(desktop)syncDesktopLocale();

  stream=session?.video ? receiveView(session,localFallback,ui.styles) : null;
  audio.setVolume(ui.settings.volume);
  audio.setProfile?.(ui.settings.audioProfile);
  bindMenuAudio(root,audio);

  let surface;
  function updateDocumentTitle(){
    if(guestMode){
      document.title=t('app.title');
      return;
    }
    const info=localizedDistrict(district);
    const enCap=info.en.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
    document.title=isEnglish()?`${info.name} · Ember Quay`:`${info.name} · ${enCap}`;
  }
  onLocaleChange(()=>{
    updateDocumentTitle();
    if(surface)surface.setAttribute('aria-label',t('main.surfaceAria',{map:localizedDistrict(district).name}));
    touchOverlay?.updateLocale?.(t);
    pushGyroStatusToUi(true);
  });
  function showLoading(){
    updateDocumentTitle();
    if(!guestMode){
      ui.screen('start',{loading:!session||session.single,message:t('main.drawingMap',{map:localizedDistrict(district).name})});
    }
  }
  if(!guestMode)showLoading();
  else updateDocumentTitle();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));

  // Keep one input target through a video failure. The empty canvas doesn't
  // acquire a WebGL context unless the player actually needs local rendering.
  surface=document.createElement('canvas');
  surface.className='game-canvas';
  root.prepend(surface);
  function attachStreamVideo(nextStream){
    stream=nextStream;
    stream.video.className='game-canvas';
    surface.after(stream.video);
    stream.video.addEventListener('loadeddata',()=>{
      if(stream&&mode==='start'&&lanFrame)showRoomEntry();
    });
  }
  if(stream)attachStreamVideo(stream);

  const effectsRoot=new T.Group();
  let maxAnisotropy,fx,models,vm,sniperVM,knifeVM,modelList,equipment;
  function initRenderer(){
    if(renderer)return true;
    try{
      renderer=new T.WebGLRenderer({canvas:surface,antialias:true,alpha:false,powerPreference:'high-performance'});
    }catch(error){
      console.error(error);
      const message=t('main.webglError');
      ui.screen('error',{message});
      return false;
    }
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.08;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    maxAnisotropy=Math.min(16,Math.max(1,renderer.capabilities.getMaxAnisotropy()));
    fx=createEffects(effectsRoot,{reference:renderReference,killFxQuality:ui.killFxQuality()});
    models={
      rifle:createViewmodel('rifle',{handStyle:ui.styles.hand,weaponStyle:ui.styles.rifle}),
      pistol:createPistolShowcase(ui.styles),
      sniper:createViewmodel('sniper',{handStyle:ui.styles.hand,weaponStyle:ui.styles.sniper}),
      knife:knifeModel.createKnifeViewmodel({handStyle:ui.styles.hand,knifeStyle:ui.styles.knife}),
    };
    ({rifle:vm,sniper:sniperVM,knife:knifeVM}=models);
    modelList=Object.values(models);
    equipment=createEquipMotion(models,primary,DRAW_TIME);
    return true;
  }

  // Zero-WebGL Browser Guest skips WebGL initialization completely!
  if(!guestMode&&!stream&&!initRenderer())return;

  const probe=benchMode&&renderer?createGpuProbe(renderer.getContext()):null;

  // Page lifetime. Only the effects and actor roots are attached to the active world.
  let botPool=null;
  function ensureBotPool(count=ui.settings.botCount){
    if(!botPool)botPool=createBotPool(count);
    else botPool.ensure?.(count);
    return botPool;
  }
  const legacy=Boolean(session&&!session.single);

  // Only these bindings are shared by the input handlers, simulation and frame loop.
  function bindMatch(next){
    match=next;
    scene=match?.scene;
    camera=match?.camera;
    sun=match?.sun;
    map=match?.map;
    player=match?.player;
    bots=match?.bots??null;
  }
  async function mountMatch({withBots=!session&&!guestMode}={}){
    surface.setAttribute('aria-label',t('main.surfaceAria',{map:localizedDistrict(district).name}));
    const next=await createMatchScene(district,{
      renderReference,
      effectsRoot,
      botPool:withBots?ensureBotPool(ui.settings.botCount):null,
      botCount:withBots?ui.settings.botCount:undefined,
      botDifficulty:withBots?ui.settings.botDifficulty:undefined,
      onShot:botShot,
      onKill,
      onStep:enemyStep,
    });
    bindMatch(next);
    if(vm.scene.environment!==scene.environment)modelList=Object.values(models);
    for(const model of Object.values(models)){
      model.setLighting?.(district);
      model.scene.environment=scene.environment;
      model.scene.environmentIntensity=scene.environment ? .72 : 1;
    }
  }
  if(!guestMode&&!session?.single)await mountMatch({withBots:!session});

  let predictor=legacy?createLanPredictor(await loadLanLayout(district)):null;
  if(legacy){
    if(session.room.matchId!==bootRoom.matchId||session.room.map!==bootRoom.map){returnToLan();return;}
    if(bootRoom.layoutVersion!==layoutVersion(map)){
      session.leave();
      ui.screen('error',{message:t('main.mapVersionError')});
      return;
    }
  }

  let mirrorEnabled=true;
  let weapon=primary, equipFor=0, slashContact=0, slashDamage=55, lastWheel=-Infinity, killStreak=0, lastHitWeapon=primary;
  const view=()=>equipment?.view();
  let sniperCooldown=0,sniperShots=0,rezoom=false,aimTap=false;
  let stored,previousSlot='knife'; // Solo magazines are reset together on each spawn, never used for LAN ammo.
  const scoped=()=>weapon==='sniper'&&aim&&aiming>SCOPE_VISIBLE_AT&&player?.alive;
  let warmScene, ramp=null, entryPrograms=0;
  let duration=ROUND_SECONDS, seq=0, fpsAccum=0,fpsCount=0,elapsed=0, hudClock=0,warmTime=0;
  let displayedKills=0;
  let ammo=LAN_WEAPONS[primary].capacity, reserve=LAN_WEAPONS[primary].spare, reloadFor=0, shotCool=0, respawnFor=0, shield=0;
  let aim=false, sprint=false, aiming=0, zoomWeapon=primary, packFromScope=false, moveX=0, moveZ=0, dy=0, grounded=true, xKick=0, yKick=0;
  let aimWobble=0, stepDist=0, trigger=false, fireTap=false, aimMouse=false, heavyTap=false, emptyHeld=false;
  let jumpTap=false, mouseX=0,mouseY=0, burst=0, deathEyeY=0;
  const rifleAim=()=>(weapon==='rifle'||weapon==='pistol')&&(aimMouse||(typeof readTouchHold==='function'&&readTouchHold('aim')))&&!equipFor&&!reloadFor;
  const keys=new Set();
  const held=action=>keys.has(ui.settings.bindings[action])||readTouchHold(action);
  const lanFootsteps=createLanFootsteps(enemyStep);
  let roomActors,remote=legacy?createLanActors(scene):null;
  let lanSampleMode, lanPoseStep=0;
  let lanWeapon=primary, lanFrame=null, lanSelf=null, lanPeers=[], lanRenderedPeers=[], lanStepTime=0, lanView, lanReload=false, lanEquipFromScope=false;
  const lanCorrection=new T.Vector3();
  const lanNames=new Map();
  const lanFrom=new T.Vector3(),lanTo=new T.Vector3();
  const lanPendingShots=[],lanPendingFinishers=[];
  const createShots=()=>createLanShotPresentation({
    predicted:presentLanShot,fallback:presentLanFallback,
    hit:e=>{
      fx?.impact(lanTo,side.subVectors(lanFrom,lanTo).normalize(),true);
      if(mode==='playing'){
        confirmCrosshairHit(e.weapon);ui.impact(e.head);audio.hit(e.head,e.weapon);
        if(e.head)triggerHaptic('headshot');else triggerHaptic('hit');
      }
    },
    wall:e=>{
      fx?.impact(lanTo,side.fromArray(e.wall),false);
      if(mode==='playing')audio.impact(impactSpatial(player,lanTo,map),e.weapon);
    },
  });
  let lanShots=legacy?createShots():null;
  let lanShotTimeline=legacy?createLanShotTimeline(session.id,{own:confirmLanShot,hurt:showLanHurt}):null;
  const lanFireFrame={predictedShots:0,modelFires:0,muzzles:[],rounds:[]};
  const crosshairRay=new T.Vector3();
  const traceAimTargets=(o,d,max)=>session?traceLanHitboxes(lanRenderedPeers,session.id,o,d,max):bots.trace(o,d,max);
  let confirmedUntil=0;
  const dir=new T.Vector3(), side=new T.Vector3(), upper=new T.Vector3(), impactPoint=new T.Vector3(), start=new T.Vector3();
  const ejection=new T.Vector3(), velocity=new T.Vector3();
  let inspection=null, freezeBots=false, frameOnFire=false;
  let stats={calls:0,triangles:0};

  function resize() {
    const w=Math.max(1,root.clientWidth||window.innerWidth), h=Math.max(1,root.clientHeight||window.innerHeight);
    viewportCssW=w;
    viewportCssH=h;
    applyViewportLayout({width:w,height:h,dpr:window.devicePixelRatio||1,preset:quality,touch:touchMode});
    if(!match||stream||!renderer)return;
    viewportBaseScale=drawingScale({dpr:window.devicePixelRatio||1,width:w,height:h,preset:quality});
    applyRenderScale(currentDrsScale);
    camera.aspect=w/h;
    camera.fov=gameplayFov(zoomWeapon,aiming,camera.aspect);
    camera.updateProjectionMatrix();
    for(const model of Object.values(models))model.resize(w/h);
  }
  let autoTune=null, materialReady=null;
  function applyQuality(value){
    if(!QUALITY_PRESETS[value]||!renderer||!match)return;
    quality=value;config=QUALITY_PRESETS[quality];
    drs.reset();
    currentDrsScale=drs.getScale();
    if(config.shadow<=0){
      renderer.shadowMap.enabled=false;
      if(sun){
        sun.castShadow=false;
        sun.shadow.map?.dispose();sun.shadow.map=null;
        sun.shadow.needsUpdate=false;
      }
    }else{
      renderer.shadowMap.enabled=true;
      if(sun){
        sun.castShadow=true;
        if(sun.shadow.mapSize.x!==config.shadow||!sun.shadow.map){
          sun.shadow.map?.dispose();sun.shadow.map=null;
          sun.shadow.mapSize.set(config.shadow,config.shadow);sun.shadow.needsUpdate=true;
        }
      }
    }
    applyAnisotropy(scene,config.anisotropy,maxAnisotropy);
    for(const model of Object.values(models))applyAnisotropy(model.scene,config.anisotropy,maxAnisotropy);
    resize();
    const pilot=map?.materialPilot;
    if(pilot&&usesScannedMaterials(value)){
      const pending=pilot.load().then(()=>{
        if(materialReady!==pending||map?.materialPilot!==pilot)return;
        pilot.setEnabled(true);
        applyAnisotropy(scene,config.anisotropy,maxAnisotropy);
        return warmScene?.request();
      },error=>console.warn(`${district}: using original surfaces`,error)).finally(()=>{
        if(materialReady===pending)materialReady=null;
      });
      materialReady=pending;
      return pending;
    }
    materialReady=null;
    pilot?.dispose();
    warmScene?.request();
  }
  changeQuality=(setting)=>{
    if(stream)return localFallback();
    if(!renderer||!match)return;
    if(setting!=='auto'){if(autoTune&&!autoTune.pick)autoTune.cancelled=true;return applyQuality(setting);}
    if(!autoTune||autoTune.cancelled){
      const tuneProbe=createGpuProbe(renderer.getContext());
      const isMobileOrAndroid=Boolean(touchMode||window.emberAndroid?.isAndroid?.());
      if(isMobileOrAndroid||!tuneProbe.supported){
        const hwInfo=readHardwareInfo();
        if(hwInfo.thermalStatus>0&&currentThermalStatus===0){
          currentThermalStatus=hwInfo.thermalStatus;
          drs.setThermalStatus(currentThermalStatus);
          const st=drs.getState();
          currentShedHeavyPasses=Boolean(st.shedHeavyPasses);
          thermalRecommendedMaxHz=Number.isFinite(st.recommendedMaxHz)&&st.recommendedMaxHz>0?st.recommendedMaxHz:null;
          syncDisplayRefreshTarget();
        }
        const hw=pickHardwareAutoQuality(hwInfo);
        lastHardwareTier=hw.tier;
        drs.setMinScale(hw.drsFloor);
        autoTune={probe:tuneProbe,samples:[],pick:hw.quality,hardware:hw,cancelled:false};
      }else{
        autoTune={probe:tuneProbe,samples:[],pick:null,cancelled:false};
      }
    }
    applyQuality(autoTune.pick??'high');
    ui.setAutoQuality?.(autoTune.pick);
  };
  if(match&&renderer)changeQuality(ui.settings.quality);
  else resize();
  window.addEventListener('resize',resize);
  if(typeof ResizeObserver==='function'){
    const viewportObserver=new ResizeObserver(()=>resize());
    viewportObserver.observe(root);
  }
  window.visualViewport?.addEventListener('resize',resize);
  function syncScreenOrientation(){
    gyro.setScreenAngle(currentScreenAngle());
  }
  window.addEventListener('orientationchange',()=>{
    syncScreenOrientation();
    readDisplayCapabilities();
    syncDisplayRefreshTarget();
    resize();
    requestAnimationFrame(resize);
  });
  document.addEventListener('fullscreenchange',resize);

  window.__emberAndroidInsets=(topOrObj,right,bottom,left)=>{
    nativeSafeInsets=parseInsetArgs(topOrObj,right,bottom,left);
    writeNativeSafeCss(nativeSafeInsets);
    resize();
  };
  window.__emberAndroidScreenAngle=angle=>{
    gyro.setScreenAngle(normalizeScreenAngle(angle));
  };
  window.__emberAndroidThermal=status=>{
    currentThermalStatus=Number.isFinite(Number(status))?Math.max(0,Math.floor(Number(status))):0;
    drs.setThermalStatus(currentThermalStatus);
    applyDrsPressureState();
  };
  window.__emberAndroidMemoryPressure=level=>{
    const pressure=Number.isFinite(Number(level))?Math.max(0,Math.floor(Number(level))):0;
    drs.setMemoryPressure(pressure);
    applyDrsPressureState();
  };
  window.__emberAndroidBattery=(pctOrObj,chargingArg)=>{
    let batteryPct, charging;
    if(pctOrObj&&typeof pctOrObj==='object'){
      batteryPct=Number(pctOrObj.batteryPct??pctOrObj.pct);
      charging=Boolean(pctOrObj.charging);
    }else{
      batteryPct=Number(pctOrObj);
      charging=Boolean(chargingArg);
    }
    if(!Number.isFinite(batteryPct))return;
    ui.setBatteryState?.({batteryPct,charging});
  };
  window.__emberGyroRecenter=()=>{
    gyro.flush();
    gyroRollAngle=0;
    lastGyroRollRate=0;
    gyroPeek.reset();
    gyroStabilizer.reset();
  };
  window.__emberGyroPush=(wx,wy,wz,timestampNs,screenAngle)=>{
    nativeGyroActive=true;
    const prevCal=gyro.isCalibrating?.()??false;
    const prevAvail=gyro.isAvailable?.()??false;
    const prevTs=lastNativePushNs;
    const dtSec=(prevTs!==null&&Number.isFinite(timestampNs)&&timestampNs>prevTs)?(timestampNs-prevTs)/1e9:0;
    if(Number.isFinite(timestampNs)&&timestampNs>=0)lastNativePushNs=timestampNs;
    gyro.pushNativeSample(wx,wy,wz,timestampNs,screenAngle);
    recordGyroRates(Number(wx),Number(wy),Number(wz),dtSec,screenAngle,1);
    const calNow=gyro.isCalibrating?.()??false;
    const availNow=gyro.isAvailable?.()??false;
    if(availNow!==prevAvail||prevCal!==calNow||(calNow&&performance.now()-lastGyroUiSync>=80)){
      lastGyroUiSync=performance.now();
      pushGyroStatusToUi(true);
    }
  };
  window.addEventListener('devicemotion',event=>{
    if(nativeGyroActive)return;
    const rr=event?.rotationRate;
    if(!rr)return;
    const nowMs=typeof event.timeStamp==='number'&&Number.isFinite(event.timeStamp)&&event.timeStamp>0
      ?event.timeStamp:performance.now();
    let dtSec;
    if(typeof event.interval==='number'&&Number.isFinite(event.interval)&&event.interval>0){
      dtSec=event.interval>1?event.interval/1000:event.interval;
    }else if(lastDeviceMotionMs!==null&&nowMs>lastDeviceMotionMs){
      dtSec=(nowMs-lastDeviceMotionMs)/1000;
    }else{
      dtSec=1/60;
    }
    lastDeviceMotionMs=nowMs;
    const prevCal=gyro.isCalibrating?.()??false;
    const prevAvail=gyro.isAvailable?.()??false;
    const angle=currentScreenAngle();
    gyro.pushDeviceMotion(rr,dtSec,angle);
    if(Number.isFinite(rr.beta)&&Number.isFinite(rr.gamma)&&Number.isFinite(rr.alpha)){
      recordGyroRates(rr.beta*DEG_TO_RAD,rr.gamma*DEG_TO_RAD,rr.alpha*DEG_TO_RAD,dtSec,angle,1);
    }
    const calNow=gyro.isCalibrating?.()??false;
    const availNow=gyro.isAvailable?.()??false;
    if(availNow!==prevAvail||prevCal!==calNow||(calNow&&performance.now()-lastGyroUiSync>=80)){
      lastGyroUiSync=performance.now();
      pushGyroStatusToUi(true);
    }
  },{passive:true});
  window.__emberAndroidLifecycle=state=>{
    if(state==='pause'){
      gyro.flush();
      touch.reset();
      touchFireHeld=false;
      lastTouchSprint=false;
      resetInnovationsInput();
      touchOverlay?.resetVisuals?.();
      if(mode==='playing'||ramp){cancelEntry();pause();}
    }else if(state==='resume'){
      gyro.flush();
      lastDeviceMotionMs=null;
      lastNativePushNs=null;
      syncScreenOrientation();
      readDisplayCapabilities();
      syncDisplayRefreshTarget();
      resize();
      pushGyroStatusToUi(true);
    }
  };
  window.__emberAndroidBack=()=>{
    if(ui.closeActiveModal?.())return true;
    if(ui.isSettingsOpen?.()){ui.openSettings?.(false);return true;}
    const settingsEl=root.querySelector('.eq-settings');
    if(settingsEl?.dataset.open==='true'){ui.openSettings?.(false);return true;}
    const openDialog=root.querySelector('dialog[open]');
    if(openDialog){openDialog.close();return true;}
    if(mode==='backpack'){closePack();return true;}
    if(mode==='playing'||ramp){cancelEntry();pause();return true;}
    if(mode==='pause'&&!session){returnToMenu();return true;}
    return false;
  };
  if(!touchMode&&!verifyMode&&!benchMode&&!lanProbeMode){
    root.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='touch'||touchMode)return;
      touchMode=true;
      ensureTouchOverlay();
      ui.setTouchMode?.(true);
      resize();
      if(mode==='playing'){
        touchSessionActive=true;
        syncTouchUi();
      }
    },{passive:true});
  }

  function shouldUseTouchEntry(){return touchMode;}
  function isTouchSessionActive(){return touchSessionActive;}
  function inputCaptured(){return Boolean(lanProbe?.active||touchSessionActive||document.pointerLockElement===surface);}
  function requestWebMotionPermission(){
    if(motionPermissionRequested||window.emberAndroid?.isAndroid?.())return;
    motionPermissionRequested=true;
    const req=window.DeviceMotionEvent?.requestPermission;
    if(typeof req==='function'){
      Promise.resolve().then(()=>req.call(window.DeviceMotionEvent)).catch(()=>{});
    }
  }
  function prepareTouchEntry(){
    ensureTouchOverlay();
    touchSessionActive=true;
    touchFireHeld=false;
    lastTouchSprint=false;
    requestWebMotionPermission();
    syncScreenOrientation();
    gyro.flush();
    touch.reset();
    resetInnovationsInput();
    touchOverlay?.resetVisuals?.();
    void warmScene?.resume?.();
  }
  function endTouchSession(){
    touchSessionActive=false;
    touchFireHeld=false;
    lastTouchSprint=false;
    touch.reset();
    resetInnovationsInput();
    touchOverlay?.syncState({visible:false});
  }
  function readTouchHold(action){
    if(!touchMode||!touchSessionActive)return false;
    return typeof touch.getHold==='function'?touch.getHold(action):Boolean(touch.getHolds()[action]);
  }
  function resetQuickScopeState(){
    quickScope.reset();
    quickScopeActive=false;
    quickScopePointerId=null;
    quickScopeSuppressEdge=false;
    quickScopePendingAimTap=false;
    quickScopePendingFireTap=false;
    quickScopePendingUnscopeTap=false;
  }
  function resetInnovationsInput(){
    gyroStabilizer.reset();
    kineticGestures.reset();
    gyroPeek.reset();
    tacticalSlide.cancel();
    resetQuickScopeState();
    gyroRollAngle=0;
    lastGyroYawRate=0;
    lastGyroPitchRate=0;
    lastGyroRollRate=0;
    lastBreathFocus=0;
    prevBreathFocused=false;
    prevCrouchHeld=false;
  }
  function resetInnovationsOnWeaponChange(){
    resetQuickScopeState();
    gyroStabilizer.reset();
    lastBreathFocus=0;
    prevBreathFocused=false;
  }
  function resetInnovationsOnDeath(){
    resetInnovationsInput();
    barrelHeat.reset();
    tacticalSlide.reset();
    ui.updateCombatDynamics?.({heat:0,tapReady:true,breathFocus:0,sliding:false,peekOffset:0,streak:0,streakTier:'none'});
  }
  function resetMatchInnovations(){
    resetInnovationsOnDeath();
    acousticCompass.clear();
    tacticalPings.clear();
    perfPassport.reset();
    lanPeerReloading.clear();
    ui.updateAcousticCompass?.([],false);
    ui.updateTacticalPings?.([]);
  }
  function handleTouchTriggerInput(payload){
    if(!payload||payload.action!=='fire')return;
    const activeWeapon=session?lanWeapon:weapon;
    const releaseEnabled=Boolean(ui.settings.sniperReleaseFire!==false&&activeWeapon==='sniper'&&mode==='playing'&&player?.alive&&!lanSelf?.staged);
    if(payload.phase==='down'){
      const res=quickScope.onFireDown({
        weapon:activeWeapon,
        enabled:releaseEnabled,
        alive:Boolean(player?.alive),
        x:payload.clientX,
        y:payload.clientY,
      });
      if(res.scoping){
        quickScopeActive=true;
        quickScopePointerId=payload.pointerId??null;
        quickScopeSuppressEdge=true;
        if(!aim)quickScopePendingAimTap=true;
      }else{
        quickScopeActive=false;
        quickScopePointerId=null;
      }
      return;
    }
    if(!quickScopeActive)return;
    if(quickScopePointerId!==null&&payload.pointerId!==undefined&&payload.pointerId!==quickScopePointerId)return;
    if(payload.phase==='move'){
      const prevCancel=quickScope.getState().inCancelZone;
      const mv=quickScope.onFireMove({x:payload.clientX,y:payload.clientY,cancelZoneRadius:72});
      if(mv.inCancelZone&&!prevCancel)triggerHaptic('tick');
    }else if(payload.phase==='up'){
      const up=quickScope.onFireUp();
      quickScopeActive=false;
      quickScopePointerId=null;
      if(up.fireTap){
        quickScopePendingFireTap=true;
      }else if(up.cancelled){
        if(aim)quickScopePendingUnscopeTap=true;
        triggerHaptic('tick');
      }
    }
  }
  function readGyroPeekOffset(){
    if(!touchMode||!player?.alive)return 0;
    return gyroPeek.getState().lateralOffset;
  }
  function stepTacticalSlide(dt,wantCrouch,wasSprinting){
    const crouchEdge=Boolean(wantCrouch&&!prevCrouchHeld);
    prevCrouchHeld=Boolean(wantCrouch);
    if(session||verifyMode||benchMode||lanProbeMode||parity||!player)return null;
    if(crouchEdge){
      const curSpeed=Math.hypot(moveX,moveZ);
      const dirX=curSpeed>0.1?moveX/curSpeed:-Math.sin(player.yaw);
      const dirZ=curSpeed>0.1?moveZ/curSpeed:-Math.cos(player.yaw);
      const started=tacticalSlide.tryStart({
        sprinting:Boolean(wasSprinting),
        speed:curSpeed,
        grounded:Boolean(grounded),
        crouchPressed:true,
        alive:Boolean(player.alive),
        enabled:ui.settings.tacticalSlide!==false,
        nowMs:performance.now(),
        dirX,
        dirZ,
      });
      if(started){
        triggerHaptic('slide');
        audio.step(1.35,stepSurface(map,player),'land');
      }
    }
    return tacticalSlide.step({
      dtSec:dt,
      grounded:Boolean(grounded),
      jumpPressed:Boolean(jumpTap),
      alive:Boolean(player.alive),
      moveDirX:-Math.sin(player.yaw),
      moveDirZ:-Math.cos(player.yaw),
    });
  }
  function pushAcousticEvent(sourceX,sourceZ,kind,occluded,distance){
    if(mode!=='playing'||!player?.alive||lanSelf?.staged||ui.settings.acousticCompass===false)return;
    acousticCompass.pushEvent({
      sourceX,
      sourceZ,
      listenerX:player.x,
      listenerZ:player.z,
      listenerYaw:player.yaw,
      kind,
      occluded:Boolean(occluded),
      distance,
      nowMs:performance.now(),
    });
  }
  function trackLanEnemyReloads(peers){
    if(mode!=='playing'||!player?.alive||lanSelf?.staged||!Array.isArray(peers))return;
    const seen=new Set();
    for(const p of peers){
      if(!p||p.id===session?.id||!p.alive||p.staged||p.connected===false)continue;
      seen.add(p.id);
      const nowReload=Boolean(p.reloadFor>0);
      const prevReload=lanPeerReloading.get(p.id)===true;
      lanPeerReloading.set(p.id,nowReload);
      if(nowReload&&!prevReload){
        const path=stepSpatial(player,p,map);
        if(path&&path.distance<=16){
          pushAcousticEvent(p.x,p.z,'reload',Boolean(path.occluded),path.distance);
        }
      }
    }
    for(const id of lanPeerReloading.keys()){
      if(!seen.has(id))lanPeerReloading.delete(id);
    }
  }
  const pingDir=new T.Vector3(), pingPoint=new T.Vector3(), pingProj=new T.Vector3();
  function placeQuickPing(){
    if(!camera||!map||!player?.alive||lanSelf?.staged)return;
    pingDir.set(0,0,-1).applyQuaternion(camera.quaternion).normalize();
    const wallDist=typeof map.raycast==='function'?map.raycast(camera.position,pingDir,40):40;
    const maxDist=Number.isFinite(wallDist)?Math.min(40,wallDist):40;
    let enemyHit=null;
    try{
      enemyHit=session?traceLanHitboxes(lanRenderedPeers,session.id,camera.position,pingDir,maxDist):bots?.trace?.(camera.position,pingDir,maxDist);
    }catch{enemyHit=null;}
    const hitEnemy=Boolean(enemyHit&&Number.isFinite(enemyHit.distance)&&enemyHit.distance<=maxDist);
    const dist=hitEnemy?enemyHit.distance:maxDist;
    pingPoint.copy(camera.position).addScaledVector(pingDir,Math.max(1,Math.min(40,dist)));
    const placedPing=tacticalPings.placePing({
      x:pingPoint.x,
      y:pingPoint.y,
      z:pingPoint.z,
      distance:dist,
      kind:hitEnemy?'enemy':'spot',
      nowMs:performance.now(),
    });
    if(placedPing){
      triggerHaptic('tick');
      hudClock=.045;
    }
  }
  function recordWeaponShot(kind){
    barrelHeat.onShot({weapon:kind,nowMs:performance.now()});
  }
  function recordBarrelKill(head){
    barrelHeat.onKill({nowMs:performance.now(),headshot:Boolean(head)});
  }
  function recordPerfPassportFrame(frameMs){
    if(lanSelf?.staged)return;
    perfPassport.recordFrame({
      frameMs,
      drsScale:currentDrsScale,
      targetHz:activeTargetFps||Math.round(1000/Math.max(4,cachedRefreshMs)),
      gyroRateHz:gyro.isAvailable?.()?lastGyroRateHz:0,
      thermalStatus:currentThermalStatus,
    });
  }
  function publishPerfPassport(){
    if(lastHardwareTier==='unknown'&&renderer){
      try{lastHardwareTier=pickHardwareAutoQuality(readHardwareInfo()).tier;}catch{/* Ignore probe errors. */}
    }
    const summary=perfPassport.summarize({quality,deviceTier:lastHardwareTier,mapId:district});
    ui.setPerfPassport?.(summary);
  }
  function syncInnovationsHud(){
    const nowMs=performance.now();
    const live=mode==='playing'&&Boolean(player?.alive)&&!lanSelf?.staged;
    const compassEnabled=Boolean(live&&ui.settings.acousticCompass!==false);
    ui.updateAcousticCompass?.(compassEnabled?acousticCompass.getArcs(nowMs):[],compassEnabled);

    const heatState=barrelHeat.getState();
    const slideState=tacticalSlide.getState();
    const peekState=gyroPeek.getState();
    ui.updateCombatDynamics?.({
      heat:heatState.heat,
      tapReady:heatState.tapReady,
      breathFocus:lastBreathFocus,
      sliding:slideState.active,
      peekOffset:peekState.lateralOffset,
      streak:heatState.streak,
      streakTier:heatState.streakTier,
    });

    const activePings=live?tacticalPings.getActivePings(nowMs):[];
    if(activePings.length>0&&camera){
      const projected=[];
      pingDir.set(0,0,-1).applyQuaternion(camera.quaternion);
      for(const p of activePings){
        pingPoint.set(p.x,p.y,p.z);
        pingProj.copy(pingPoint).sub(camera.position);
        if(pingProj.dot(pingDir)<=0.15)continue;
        pingProj.copy(pingPoint).project(camera);
        if(pingProj.z<-1||pingProj.z>1)continue;
        const nx=(pingProj.x+1)*0.5;
        const ny=(1-pingProj.y)*0.5;
        if(nx<-0.1||nx>1.1||ny<-0.1||ny>1.1)continue;
        projected.push({
          id:p.id,
          x:nx,
          y:ny,
          distance:Math.round(camera.position.distanceTo(pingPoint)),
          kind:p.kind,
          lifeRatio:p.lifeRatio,
          visible:true,
        });
      }
      ui.updateTacticalPings?.(projected);
    }else{
      ui.updateTacticalPings?.([]);
    }
  }
  function pullNativeGyroDeltas(){
    const raw=window.emberAndroid?.drainGyroDeltas?.();
    if(!raw)return;
    let delta=null;
    if(typeof raw==='string'){
      try{delta=JSON.parse(raw);}catch{return;}
    }else if(typeof raw==='object'){
      delta=raw;
    }
    if(!delta)return;
    nativeGyroActive=true;
    const prevAvail=gyro.isAvailable?.()??false;
    const prevCal=gyro.isCalibrating?.()??false;
    const dx=Number(delta.dx), dyDelta=Number(delta.dy), dz=Number(delta.dz), dtSec=Number(delta.dt), count=Number(delta.count);
    const angle=delta.angle!==undefined?Number(delta.angle):undefined;
    const ok=gyro.pushNativeDelta(dx,dyDelta,dz,dtSec,count,angle);
    if(!ok)return;
    if(Number.isFinite(dtSec)&&dtSec>0){
      recordGyroRates(dx/dtSec,dyDelta/dtSec,dz/dtSec,dtSec,angle,count||1);
    }
    const availNow=gyro.isAvailable?.()??false;
    const calNow=gyro.isCalibrating?.()??false;
    if(availNow!==prevAvail||calNow!==prevCal||(calNow&&performance.now()-lastGyroUiSync>=80)){
      lastGyroUiSync=performance.now();
      pushGyroStatusToUi(true);
    }
  }
  function consumeExtraLook(rawDt){
    pullNativeGyroDeltas();
    const dtSec=Number.isFinite(rawDt)&&rawDt>0?rawDt:1/60;
    const nowMs=performance.now();
    if(nowMs-lastGyroSampleAt>120){
      const decay=Math.exp(-12*dtSec);
      lastGyroYawRate*=decay;
      lastGyroPitchRate*=decay;
      lastGyroRollRate*=decay;
      if(Math.abs(lastGyroRollRate)<1e-3)lastGyroRollRate=0;
    }
    const activeWeapon=session?lanWeapon:weapon;
    const gyroDelta=gyro.consume({aiming:aim,weapon:activeWeapon});
    const stab=gyroStabilizer.process({
      yawDelta:gyroDelta?.yawDelta||0,
      pitchDelta:gyroDelta?.pitchDelta||0,
      dtSec,
      aiming:Boolean(aim),
      weapon:activeWeapon,
      focusHeld:false,
      enabled:ui.settings.gyroBreathFocus!==false&&Boolean(gyroDelta?.active),
    });
    lastBreathFocus=stab.breathFocus;
    const nowBreathFocused=stab.breathFocus>=0.35&&Boolean(aim)&&Boolean(player?.alive);
    if(nowBreathFocused&&!prevBreathFocused){
      triggerHaptic('heartbeat');
    }
    prevBreathFocused=nowBreathFocused;

    if(mode==='playing'&&player?.alive&&!lanSelf?.staged){
      const cap=LAN_WEAPONS[activeWeapon]?.capacity??0;
      const gestureRes=kineticGestures.sample({
        rollRate:lastGyroRollRate,
        dtSec,
        enabled:Boolean(ui.settings.kineticGestures),
        magFull:cap>0&&ammo>=cap,
        magEmpty:ammo<=0&&activeWeapon!=='knife',
        alive:Boolean(player.alive),
        weapon:activeWeapon,
        nowMs,
      });
      if(gestureRes.gesture==='reload'){
        if(session){
          if(activeWeapon!=='knife'&&reloadFor<=0&&ammo<cap&&reserve>0){
            lanReload=true;
            triggerHaptic('reload');
          }
        }else if(beginReload()){
          triggerHaptic('reload');
        }
      }else if(gestureRes.gesture==='quickSidearm'){
        if(activeWeapon!=='pistol'){
          equip('pistol');
          triggerHaptic('swap');
        }
      }
    }

    const rollDecay=aim?0.65:4.5;
    gyroRollAngle*=Math.exp(-rollDecay*dtSec);
    if(Math.abs(gyroRollAngle)<1e-4&&Math.abs(lastGyroRollRate)<0.05)gyroRollAngle=0;
    gyroPeek.update({
      rollRad:gyroRollAngle,
      aiming:Boolean(aim),
      alive:Boolean(player?.alive),
      enabled:Boolean(ui.settings.gyroPeekLean&&touchMode),
      dtSec,
      canOccupyOffset:offset=>{
        if(!map||!player)return true;
        return playerFits(map,player.x+Math.cos(player.yaw)*offset,player.y,player.z-Math.sin(player.yaw)*offset);
      },
    });

    const touchDelta=touchMode&&touchSessionActive?touch.consumeLook({aiming:aim,weapon:activeWeapon}):null;
    const yawDelta=(stab.yawDelta||0)+(touchDelta?.yawDelta||0);
    const pitchDelta=(stab.pitchDelta||0)+(touchDelta?.pitchDelta||0);
    if(!yawDelta&&!pitchDelta)return null;
    return {yawDelta,pitchDelta,rollDelta:0};
  }
  function reportAuxLook(extraYawDelta,extraPitchDelta){
    if(scoped()){
      const denom=BASE_MOUSE_SCALE*0.30;
      ui.addScopeSway?.(-extraYawDelta/denom,-extraPitchDelta/denom);
    }
    if(session?.video&&player?.alive&&!lanSelf?.staged){
      const now=performance.now();
      if(now-lastVideoLook>=8){
        lastVideoLook=now;
        const look=cameraLook(player.yaw,player.pitch);
        session.signal(session.room.hostId,'look',look);
      }
    }
  }
  function syncTouchUi(){
    const avail=gyro.isAvailable?.()??false;
    const cal=gyro.isCalibrating?.()??false;
    if(avail!==lastGyroAvail||cal!==lastGyroCal||ui.isSettingsOpen?.()){
      pushGyroStatusToUi();
    }
    if(ui.isSettingsOpen?.()){
      pushGyroVisualizerToUi();
    }
    if(!touchOverlay)return;
    const visible=Boolean(touchMode&&touchSessionActive&&mode==='playing'&&!lanSelf?.staged);
    touchOverlay.syncState({
      visible,
      weapon,
      primary,
      aiming:Boolean(aim),
      crouch:Boolean(player?.crouch>0||held('crouch')),
      alive:Boolean(player?.alive),
      gyroActive:Boolean(gyro.isActive?.()),
      showScores:Boolean(session),
    });
    const cap=LAN_WEAPONS[weapon]?.capacity??0;
    const ammoRatio=weapon==='knife'?1:(cap>0?clamp(ammo/cap,0,1):0);
    const heatState=barrelHeat.getState();
    const qs=quickScope.getState();
    touchOverlay.syncCombatVisuals?.({
      ammoRatio,
      heat:heatState.heat,
      tapReady:heatState.tapReady,
      reloading:reloadFor>0,
      sniperScoping:qs.scoping,
      inCancelZone:qs.inCancelZone,
    });
  }
  function pumpTouchInputs(){
    if(!touchMode||!touchSessionActive)return true;
    const edges=touch.consumeEdges();
    if(edges.pauseTap){pause();return false;}
    if(edges.backpackTap&&player?.alive&&!lanSelf?.staged){openPack();return false;}
    const moveHeld=readTouchHold('forward')||readTouchHold('back')||readTouchHold('left')||readTouchHold('right');
    const fireHeld=readTouchHold('fire');
    if(moveHeld)ui.completeOnboardingStep('move');
    if(edges.fireTap||edges.aimTap||edges.heavyTap||fireHeld)ui.completeOnboardingStep('combat');
    if(!player?.alive||lanSelf?.staged){
      lastTouchSprint=false;
      resetQuickScopeState();
      if(touchFireHeld){touchFireHeld=false;trigger=false;emptyHeld=false;}
      return true;
    }
    const sprintHeld=readTouchHold('sprint');
    if(sprintHeld&&!lastTouchSprint)triggerHaptic('tick');
    lastTouchSprint=sprintHeld;
    if(edges.pingTap)placeQuickPing();
    if(edges.weaponRequest){
      equip(edges.weaponRequest==='primary'?primary:edges.weaponRequest);
      touchFireHeld=false;
      return true;
    }
    if(edges.reloadTap){if(session)lanReload=true;else beginReload();}
    if(edges.jumpTap)jumpTap=true;
    if(edges.inspectTap&&!equipFor&&!reloadFor&&!sprint&&!aim&&
      (!session||lanWeapon===weapon)&&(stream||equipment?.snapshot?.().phase==='ready')){
      const inspecting=stream?session.signal(session.room.hostId,'inspect'):view()?.inspect?.();
      if(inspecting){
        if(weapon==='knife')audio.inspectKnife();
        else audio.inspectGun(weapon);
      }
    }
    const activeWeapon=session?lanWeapon:weapon;
    const suppressFire=quickScopeActive||quickScopeSuppressEdge;
    quickScopeSuppressEdge=false;
    if(quickScopePendingAimTap){
      quickScopePendingAimTap=false;
      if(activeWeapon==='sniper'&&!aim&&(!session||lanWeapon===weapon))aimTap=true;
    }
    if(quickScopePendingUnscopeTap){
      quickScopePendingUnscopeTap=false;
      if(activeWeapon==='sniper'&&aim&&(!session||lanWeapon===weapon))aimTap=true;
    }
    if(quickScopePendingFireTap){
      quickScopePendingFireTap=false;
      fireTap=true;
    }else if(edges.fireTap&&!suppressFire){
      fireTap=true;
    }
    if(!quickScopeActive){
      if(fireHeld&&!touchFireHeld){touchFireHeld=true;trigger=true;}
      else if(!fireHeld&&touchFireHeld){touchFireHeld=false;trigger=false;emptyHeld=false;}
    }else if(touchFireHeld){
      touchFireHeld=false;trigger=false;emptyHeld=false;
    }
    if(edges.aimTap&&activeWeapon==='sniper'&&(!session||lanWeapon===weapon))aimTap=true;
    if(edges.heavyTap&&activeWeapon==='knife'&&(!session||lanWeapon==='knife'))heavyTap=true;
    return true;
  }

  applyStyles=({hand,rifle,sniper,knife,pistol})=>{
    if(stream)return session?.signal(session.room?.hostId,'styles',ui.styles);
    if(!vm)return;
    const current=vm.getStyles();
    if(hand===current.hand&&rifle===current.weapon&&pistol===models.pistol.getStyles().weapon&&
      sniper===sniperVM.getStyles().weapon&&knife===knifeVM.getStyles().knife)return;
    vm.setStyles?.({hand,weapon:rifle});
    models.pistol.setStyles({hand,pistol});
    sniperVM.setStyles?.({hand,weapon:sniper});
    knifeVM.setStyles?.({hand,knife});
    modelList=Object.values(models);
    for(const model of Object.values(models))applyAnisotropy(model.scene,config.anisotropy,maxAnisotropy);
    warmScene?.request();
  };
  let armoryDirty=false;
  function syncArmory(){
    if(!armoryDirty||mode==='playing'||ramp)return;
    armoryDirty=false;
    ui.syncStylesFromStorage();
  }
  window.addEventListener('storage',(e)=>{
    if(e.key&&e.key!=='ember-quay.viewmodel-styles')return;
    armoryDirty=true;
    syncArmory();
  });

  function inputsOff(){
    confirmedUntil=0;ui.setCrosshair('hidden','neutral');
    keys.clear();trigger=fireTap=aimTap=aimMouse=heavyTap=jumpTap=emptyHeld=lanReload=false;mouseX=mouseY=0;
    if(typeof gyro!=='undefined')gyro.flush();
    if(typeof touch!=='undefined')touch.reset();
    if(typeof touchFireHeld!=='undefined')touchFireHeld=false;
    if(typeof lastTouchSprint!=='undefined')lastTouchSprint=false;
    if(typeof resetInnovationsInput==='function')resetInnovationsInput();
    if(typeof touchOverlay!=='undefined')touchOverlay?.resetVisuals?.();
    if(session&&lanSelf&&!ramp){lanStepTime=0;sendLanInput(false);}
  }
  function resetWeapon() {
    stored=newLanLoadout();previousSlot='knife';
    ({ammo,reserve}=stored[primary]);
    weapon=primary;equipment?.reset(weapon);audio.stopActions();
    reloadFor=shotCool=sniperCooldown=equipFor=slashContact=aiming=burst=0;
    lastWheel=-Infinity;aim=rezoom=false;
    if(typeof resetInnovationsOnWeaponChange==='function')resetInnovationsOnWeaponChange();
  }
  function spawn(p,fresh=false) {
    Object.assign(player,{x:p.x,y:0,z:p.z,yaw:p.yaw??0,pitch:fresh?.007:0,alive:true,hp:100,invulnerable:true,crouch:0});
    resetWeapon();
    respawnFor=dy=moveX=moveZ=stepDist=0;sprint=false;inputsOff();
    xKick=yKick=aimWobble=0;
    shield=fresh?1.25:1.55;grounded=true;killStreak=0;ui.resetKillBadge?.();
    if(typeof resetInnovationsOnDeath==='function')resetInnovationsOnDeath();
  }
  function resetRound() {
    duration=ROUND_SECONDS;player.kills=player.deaths=0;
    if(typeof resetMatchInnovations==='function')resetMatchInnovations();
    if(bots){
      for(const a of bots.actors)a.kills=a.deaths=0;
      fx?.reset();
      spawn(match.defaultSpawn,true);
      bots.reset(player);
      if(parity)parity.place(player,bots.actors);
    }else if(match){
      fx?.reset();
      spawn(match.defaultSpawn,true);
    }
    syncHud();
  }
  function returnToMenu(){
    if(session||(mode!=='pause'&&mode!=='results')||pending)return;
    if(typeof endTouchSession==='function')endTouchSession();
    if(typeof resetMatchInnovations==='function')resetMatchInnovations();
    ui.clearOnboarding();
    mode='start';
    resetRound();
    if(sun&&(typeof config==='undefined'||config.shadow>0))sun.shadow.needsUpdate=true;
    ui.screen('start');
  }

  let sceneWork=Promise.resolve(), activeCache;
  async function unmountMatch() {
    const previous=warmScene;
    warmScene=null;
    if(previous)await previous.resume();
    prewarmedDistrict=null;
    lanActorsWarmed=null;
    lanActorsWarmedCount=0;
    prewarmedLayout=null;
    clearKillFinishers();
    if(!match)return;
    audio.stopActions();
    stopVideo();
    if(stream){bindMatch(null);return;}
    fx?.reset();
    remote?.detach();
    materialReady=null;
    match.dispose();
    bindMatch(null);
    if(vm?.scene.environment)modelList=Object.values(models);
    if(models)for(const model of Object.values(models))model.scene.environment=null;
    if(verifyMode&&window.__ember)delete window.__ember.art;
    renderer?.renderLists.dispose();
  }

  async function rebuildMatch(next, cache, {withBots=!session&&!guestMode}={}) {
    district=next;
    if(measureFrames)loadingStarted=performance.now();
    ui.setDistrict(district);
    updateDocumentTitle();
    if(!cache&&!guestMode)ui.screen('start',{loading:true,message:t('main.drawingMap',{map:localizedDistrict(district).name})});
    if(!stream){
      if(!renderer&&!initRenderer())return;
      await mountMatch({withBots:cache?false:withBots});
    }
    if(cache){
      const layout=await loadLanLayout(district);
      if(cache!==activeCache)return;
      prewarmedLayout=layout;
      prewarmedDistrict=district;
      if(stream){
        // The local prediction and radar need collision boxes and camera math
        // only. Do not allocate a WebGL context, 3D actors or GPU effects.
        const lens=new T.PerspectiveCamera(65,16/9,.12,265);
        lens.rotation.order='YXZ';
        const radar={...layout.bounds,blocks:layout.blocks.filter(b=>b.top>2.1&&b.bottom<.01)};
        bindMatch({camera:lens,player:{},map:layout,defaultSpawn:layout.spawnPoints[0],radar});
      }else{
        roomActors??=createLanActors(scene);
        remote=roomActors;
      }
      cache.predictor=createLanPredictor(layout);
      predictor=cache.predictor;
      lanShots=createShots();
      lanShotTimeline=createLanShotTimeline(session.id,{own:confirmLanShot,hurt:showLanHurt});
    }else{
      remote=null;
    }
    duration=ROUND_SECONDS;
    seq=elapsed=warmTime=hudClock=displayedKills=sniperShots=0;
    inspection=null;freezeBots=frameOnFire=false;mirrorEnabled=true;
    spawn(match.defaultSpawn);
    if(stream){
      ready=true;
      document.documentElement.dataset.emberReady='1';
      then=performance.now();
      return;
    }
    changeQuality(ui.quality);
    await prepareMatch(false,cache);
  }

  function loadFailed(error){
    console.error(error);
    clearLanStartTimer();
    mode='error';
    ui.screen('error',{message:t('main.mapInitError')});
  }

  async function switchDistrict(next, {withBots=!session&&!guestMode}={}){
    if(!ready||pending||!isDistrict(next)||next===district)return;
    if(!session&&mode!=='start'&&mode!=='results'&&mode!=='pause')return;
    ready=false;
    delete document.documentElement.dataset.emberReady;
    mode='start';
    ui.screen('start',{loading:true,message:t('main.drawingMap',{map:localizedDistrict(next).name})});
    try{
      const url=new URL(location.href);
      url.searchParams.set('map',next);
      history.replaceState(history.state,'',url);
      inputsOff();
      await Promise.all([unmountMatch(),new Promise(resolve=>requestAnimationFrame(resolve))]);
      if(mode!=='error')await rebuildMatch(next,undefined,{withBots});
      if(mode==='start'&&session?.view?.host&&session.room?.phase==='menu'){
        // Single-room preparation leaves screen transitions to the lobby. End
        // its loading state here so the host can start after changing maps.
        ui.screen('start');
        prewarmLanDistrict(district);
      }
    }catch(error){loadFailed(error);}
  }

  async function handleDistrictSelect(next){
    if(!isDistrict(next)||next===district)return;
    if(session?.view?.host){
      if(session.room?.phase==='menu'){
        session.selectMap(next);
        await switchDistrict(next,{withBots:false});
      }else if(session.room?.phase==='results'){
        // Results screen map selection updates target district cleanly for next match.
        district=next;
        ui.setDistrict(next);
      }
      return;
    }
    await switchDistrict(next,{withBots:lobbyMode==='solo'});
  }

  function clearLanStartTimer(){
    if(lanStartTimer){clearTimeout(lanStartTimer);lanStartTimer=null;}
  }

  function stopRoomMatch({keepLock=false,showLoadingPanel=true}={}){
    clearLanStartTimer();
    clearKillFinishers();
    if(!keepLock){
      cancelEntry();
      if(document.pointerLockElement===surface)document.exitPointerLock();
    }
    ready=false;
    delete document.documentElement.dataset.emberReady;
    mode='start';
    lanShotTimeline?.reset();
    lanShotTimeline=lanShots=predictor=lanFrame=lanSelf=null;
    lanPeers=[];lanRenderedPeers=[];lanPendingShots.length=0;
    lanNames.clear();lanCorrection.set(0,0,0);
    lanView=lanSampleMode=undefined;lanPoseStep=lanStepTime=0;
    lanWeapon=primary;lanEquipFromScope=false;
    resetWeapon(); // Same-map reuse skips spawn; the next server frame owns the live ammo.
    inputsOff();
    if(typeof resetMatchInnovations==='function')resetMatchInnovations();
    if(showLoadingPanel)ui.screen('loading',{title:t('loading.titleMap',{map:localizedDistrict(district).name})});
  }

  // Silently prewarm LAN actor shaders & layout on the mounted 3D district while in LanHostLobby.
  async function prewarmLanDistrict(targetMap){
    if(!match||stream||!renderer||targetMap!==district)return;
    const token=++prewarmToken;
    try{
      const layout=await loadLanLayout(targetMap);
      if(token!==prewarmToken||targetMap!==district||!match)return;
      prewarmedLayout=layout;
      prewarmedDistrict=targetMap;
      roomActors??=createLanActors(scene);
      remote=roomActors;
      const botTotal=session?.room?.botCount??ui.settings.botCount;
      const peers=[...(session?.room?.players??[]),
        ...Array.from({length:botTotal},(_,i)=>({kind:'bot',appearance:i%6}))];
      const remotePool=remote.prime(peers,session?.id,scene);
      if(warmScene){
        if(remotePool&&!remotePool.parent)scene.add(remotePool);
        try{
          await warmScene.request();
        }finally{
          remotePool?.removeFromParent();
        }
      }else{
        remotePool?.removeFromParent();
      }
      if(token===prewarmToken&&targetMap===district&&match){
        lanActorsWarmed=targetMap;
        lanActorsWarmedCount=Math.max(lanActorsWarmedCount,botTotal);
      }
    }catch(err){
      console.warn('LAN prewarm skipped:',err);
    }
  }

  function countOnlineFriends(){
    if(session?.room?.players){
      return session.room.players.filter(p=>p.kind!=='bot'&&p.id!==session.room.hostId&&p.connected!==false).length;
    }
    return Number(lanStatus.friends)||0;
  }

  function detachSessionListeners(){
    sessionUnsubRoom?.();sessionUnsubRoom=null;
    sessionUnsubStatus?.();sessionUnsubStatus=null;
  }

  let hostSessionPending=null, hostSessionToken=0;
  function disposeActiveSession(){
    hostSessionToken++;
    hostSessionPending=null;
    detachSessionListeners();
    clearKillFinishers();
    if(stream){stream.dispose();stream=null;}
    const old=session;
    session=null;
    knownFriendIds.clear();
    // CRITICAL: clear UI room state BEFORE any scene/screen updates (prevents #4 Bug #1 permanently!).
    ui.setRoom(null);
    old?.dispose();
  }

  async function refreshDesktopLanInfo(){
    if(!desktop?.lan)return;
    try{
      const [st,cards]=await Promise.all([desktop.lan.status(),desktop.lan.interfaces()]);
      lanStatus=st;
      nics=cards;
      ui.setLobbyState({lanStatus,nics});
    }catch(err){
      console.warn('LAN status refresh failed:',err);
    }
  }

  async function ensureHostSession(){
    if(!desktop?.lan)return null;
    if(session&&session.view?.host&&session.connected)return session;
    if(hostSessionPending)return hostSessionPending;
    disposeActiveSession();
    const token=++hostSessionToken;
    const pendingSession=(async()=>{
      try{
        const next=await openDesktopRoomSession({
          owner:desktop.lan,
          map:district,
          primary,
          botCount:ui.settings.botCount,
          botDifficulty:ui.settings.botDifficulty,
        });
        if(token!==hostSessionToken){
          next.dispose();
          return null;
        }
        attachUnifiedSession(next);
        return next;
      }catch(err){
        if(token===hostSessionToken)ui.setLobbyState({lanError:cleanDesktopError(err)});
        return null;
      }finally{
        if(hostSessionPending===pendingSession)hostSessionPending=null;
      }
    })();
    hostSessionPending=pendingSession;
    return pendingSession;
  }

  function handleBotConfig({botCount,botDifficulty}){
    if(session?.view?.host){
      session.setBotConfig({botCount,botDifficulty});
      return;
    }
    if(!session&&match&&lobbyMode==='solo'&&mode==='start'){
      bots=match.attachBots(ensureBotPool(botCount),{
        onShot:botShot,onKill,onStep:enemyStep,
        count:botCount,difficulty:botDifficulty,
      });
      resetRound();
      if(sun&&(typeof config==='undefined'||config.shadow>0))sun.shadow.needsUpdate=true;
    }
  }

  function attachUnifiedSession(next){
    detachSessionListeners();
    session=next;
    knownFriendIds=new Set((next.room?.players??[])
      .filter(p=>p.kind!=='bot'&&p.id!==next.id&&p.connected!==false).map(p=>p.id));
    ui.setRoom(next);
    let connection,problem;
    const syncStatus=()=>{
      if(session!==next)return;
      const st=next.status();
      if((st.problem&&st.problem!==problem)||(st.connection==='closed'&&connection!=='closed'))audio.ui('error');
      else if(connection&&connection!=='open'&&st.connection==='open')audio.ui('confirm');
      connection=st.connection;
      problem=st.problem;
      ui.setLobbyState({
        room:next.room,
        sessionStatus:{...st,savedFriendProfile:next.savedFriendProfile},
      });
      // Handle Desktop Guest auto-join on first rooms summary.
      if(desktopGuestPending&&!next.view&&st.connection==='open'&&st.summary&&!st.joining&&next.id==null){
        const req=desktopGuestPending;
        if(st.summary.passwordRequired&&req.password===undefined){
          desktopGuestPending=null;
          ui.setLobbyState({desktopGuestState:'password',joinPasswordRequired:true,joinError:''});
        }else if(!st.summary.joinable){
          desktopGuestPending=null;
          const msg=st.summary.accepting?t('main.roomFullError'):t('legacy.rmClosedJoin');
          ui.setLobbyState({desktopGuestState:'idle',joinError:msg});
          disposeActiveSession();
        }else{
          desktopGuestPending=null;
          next.join({name:req.name,appearance:req.appearance,password:req.password,primary});
        }
      }else if(desktopGuestPending&&st.connection==='closed'){
        desktopGuestPending=null;
        ui.setLobbyState({desktopGuestState:'idle',joinError:st.problem||t('main.connectFailed')});
        disposeActiveSession();
      }else if(lanTab==='join'&&lobbyMode==='lan'&&!next.view&&st.problem&&next.id==null&&!st.joining){
        ui.setLobbyState({desktopGuestState:st.summary?.passwordRequired?'password':'idle',joinPasswordRequired:Boolean(st.summary?.passwordRequired),joinError:st.problem});
      }
    };
    sessionUnsubStatus=next.onStatus(syncStatus);
    sessionUnsubRoom=next.onRoomChange(room=>{
      if(session!==next)return;
      followRoom(room);
    });
    syncStatus();
    if(next.room)followRoom(next.room);
  }

  async function returnToSoloInPlace({closeLan=false,showUndo=false}={}){
    clearLanStartTimer();
    cancelEntry();
    if(document.pointerLockElement===surface)document.exitPointerLock();
    ui.clearOnboarding();
    ui.clearUndoBanner();
    desktopGuestPending=null;

    // 1. Dispose session & clear UI room FIRST (strict ordering!).
    disposeActiveSession();

    // 2. Atomically shut down desktop LAN listener if requested.
    if(closeLan&&desktop?.lan){
      try{
        lanStatus=await desktop.lan.closeToSolo();
      }catch(err){
        console.warn('closeToSolo failed:',err);
      }
    }

    // 3. Reset LAN match state and re-attach Solo bots onto the EXISTING 3D scene (NO unmountMatch()!).
    activeCache=undefined;
    lanShotTimeline?.reset();
    lanShotTimeline=lanShots=predictor=lanFrame=lanSelf=null;
    lanPeers=[];lanRenderedPeers=[];lanPendingShots.length=0;
    lanNames.clear();lanCorrection.set(0,0,0);
    lanView=lanSampleMode=undefined;lanPoseStep=lanStepTime=0;
    lanWeapon=primary;lanEquipFromScope=false;
    prewarmedDistrict=null;
    lanActorsWarmed=null;
    lanActorsWarmedCount=0;
    prewarmedLayout=null;
    ++prewarmToken;
    remote?.detach();remote=null;
    lobbyMode='solo';
    lanTab='host';
    mode='start';

    if(match&&renderer){
      bots=match.attachBots(ensureBotPool(ui.settings.botCount),{
        onShot:botShot,onKill,onStep:enemyStep,
        count:ui.settings.botCount,difficulty:ui.settings.botDifficulty,
      });
      fx?.reset();
      resetRound();
      if(sun&&(typeof config==='undefined'||config.shadow>0))sun.shadow.needsUpdate=true;
      ready=true;
      document.documentElement.dataset.emberReady='1';
    }else if(renderer){
      await rebuildMatch(district,undefined,{withBots:true});
    }

    ui.setLobbyState({
      mode:'solo',
      lanTab:'host',
      desktopGuestState:'idle',
      joinPasswordRequired:false,
      room:null,
      sessionStatus:null,
      lanStatus,
      lanError:'',
      joinError:'',
    });
    ui.screen('start');

    if(showUndo){
      ui.showUndoBanner(t('main.undoInviteClosed'),{
        actionLabel:t('main.undoReopen'),
        seconds:8,
        onAction:async()=>{
          await handleModeChange('lan');
          await handleLanOpenInvite();
        },
      });
    }
  }

  function formatOnlineFriendNames(){
    const sep=isEnglish()?', ':'、';
    const names=(session?.room?.players??[])
      .filter(p=>p.kind!=='bot'&&p.id!==session.room.hostId&&p.connected!==false)
      .map(p=>displayActorName(p.name)).join(sep);
    return names?(isEnglish()?` (${names})`:`（${names}）`):'';
  }

  async function handleModeChange(nextMode){
    if(nextMode===lobbyMode&&mode==='start')return;
    if(nextMode==='solo'){
      handleLanToSolo('tab');
      return;
    }
    if(nextMode==='lan'){
      if(capabilities.mode==='legacy'){
        location.href='/?lan=1&map='+district;
        return;
      }
      if(!desktop)return;
      ui.clearUndoBanner();
      lobbyMode='lan';
      lanTab='host';
      // Keep live 3D scene mounted! Detach Solo bots only.
      if(match){
        match.detachBots();
        bots=null;
        fx?.reset();
      }
      ui.setLobbyState({mode:'lan',lanTab:'host',lanError:'',joinError:''});
      await refreshDesktopLanInfo();
      const s=await ensureHostSession();
      if(s&&s.room?.phase==='menu')prewarmLanDistrict(district);
    }
  }

  function handleLanTabChange(nextTab){
    if(nextTab===lanTab)return;
    lanTab=nextTab;
    ui.setLobbyState({lanTab,joinError:'',lanError:''});
    if(nextTab==='host'&&desktop&&!session?.view?.host&&!desktopGuestPending){
      ensureHostSession().then(s=>{if(s?.room?.phase==='menu')prewarmLanDistrict(district);});
    }
  }

  async function handleLanOpenInvite(){
    if(!desktop?.lan)return;
    ui.clearUndoBanner();
    ui.setLobbyState({lanError:''});
    try{
      await ensureHostSession();
      lanStatus=await desktop.lan.host();
      nics=await desktop.lan.interfaces();
      ui.setLobbyState({lanStatus,nics,lanError:''});
      const nic=nics.find(n=>n.address===lanStatus.address);
      ui.toast(t('main.toastInviteOpen',{nic:nic?t('main.toastInviteNic',{name:nic.name,addr:nic.address}):''}),{tone:'s'});
      if(session?.room?.phase==='menu')prewarmLanDistrict(district);
    }catch(err){
      ui.setLobbyState({lanError:cleanDesktopError(err)});
    }
  }

  async function handleLanCloseInvite(){
    if(!desktop?.lan)return;
    const friends=countOnlineFriends();
    const doClose=async()=>{
      try{
        lanStatus=await desktop.lan.closeToSolo();
        ui.setLobbyState({lanStatus,lanError:''});
        // Re-establish idle host session only if staying in LAN host view.
        if(lobbyMode==='lan'&&lanTab==='host'){
          await ensureHostSession();
        }
        ui.toast(friends>=1?t('main.toastInviteClosedFriends',{count:friends}):t('main.toastInviteClosed'),{tone:friends>=1?'w':'d'});
      }catch(err){
        ui.setLobbyState({lanError:cleanDesktopError(err)});
      }
    };
    if(friends>=1){
      ui.openConfirm({
        title:t('main.confirmCloseTitle'),
        body:t('main.confirmCloseBody',{count:friends,names:formatOnlineFriendNames()}),
        keepLabel:t('confirm.keepLan'),
        confirmLabel:t('main.confirmCloseBtn'),
        onConfirm:doClose,
      });
    }else{
      await doClose();
    }
  }

  async function handleLanSwitchNic(address){
    if(!desktop?.lan||!address)return;
    try{
      lanStatus=await desktop.lan.host(address);
      nics=await desktop.lan.interfaces();
      ui.setLobbyState({lanStatus,nics,lanError:''});
      const nic=nics.find(n=>n.address===address);
      ui.toast(t('main.toastNicSwitched',{target:nic?`${nic.name} · ${nic.address}`:address}),{tone:'s'});
    }catch(err){
      ui.setLobbyState({lanError:cleanDesktopError(err)});
    }
  }

  function handleLanSetPassword(password){
    if(!session?.view?.host)return;
    const trimmed=String(password??'');
    session.setPassword(trimmed);
    ui.toast(trimmed?t('main.toastPwdUpdated'):t('main.toastPwdCleared'),{tone:'s'});
  }

  function handleLanKick(playerId){
    if(!session?.view?.host||!playerId)return;
    session.kick(playerId);
  }

  async function handleLanDisconnectAll(){
    if(!desktop?.lan)return;
    const friends=countOnlineFriends();
    if(friends<1)return;
    try{
      lanStatus=await desktop.lan.disconnectFriends();
      ui.setLobbyState({lanStatus});
      ui.toast(t('main.toastDiscAll',{count:friends}),{tone:'w'});
    }catch(err){
      ui.setLobbyState({lanError:cleanDesktopError(err)});
    }
  }

  function handleLanToSolo(source){
    const friends=countOnlineFriends();
    const isHosting=Boolean(lanStatus.hosting||lanStatus.listenerActive||friends>0);
    if(desktop&&isHosting&&friends>=1){
      ui.openConfirm({
        title:t('main.confirmSoloTitle'),
        body:t('main.confirmSoloBody',{count:friends,names:formatOnlineFriendNames()}),
        keepLabel:t('confirm.keepLan'),
        confirmLabel:t('main.confirmSoloBtn'),
        onConfirm:()=>returnToSoloInPlace({closeLan:true,showUndo:false}),
      });
      return;
    }
    returnToSoloInPlace({closeLan:Boolean(desktop&&isHosting),showUndo:Boolean(desktop&&lanStatus.hosting&&friends===0)});
  }

  function maybeCompleteFastLanStart(){
    if(pending!=='lan-start'||!lanSelf||document.pointerLockElement!==surface)return;
    clearLanStartTimer();
    const run=async()=>{
      await warmScene?.resume();
      if(pending==='lan-start'&&lanSelf&&mode!=='error'&&document.pointerLockElement===surface){
        beginEntry('new');
      }
    };
    run();
  }

  function handleLanStartMatch(targetMap=district){
    if(!session?.view?.host)return;
    const mapId=isDistrict(targetMap)?targetMap:district;
    const canFastStart=Boolean(
      match&&!stream&&
      district===mapId&&
      prewarmedDistrict===mapId&&
      lanActorsWarmed===mapId&&
      prewarmedLayout&&
      !lanProbe?.active&&
      !navigator.webdriver&&
      surface.requestPointerLock
    );
    if(!session.startMatch(mapId))return;
    if(canFastStart){
      syncArmory();
      pending='lan-start';
      audio.unlock();
      requestGameLock();
      clearLanStartTimer();
      lanStartTimer=setTimeout(()=>{
        if(pending!=='lan-start')return;
        pending=null;
        if(document.pointerLockElement===surface)document.exitPointerLock();
        if(lanFrame)showRoomEntry();
      },2500);
    }else{
      ui.screen('loading',{title:t('loading.titleMap',{map:localizedDistrict(mapId).name})});
    }
  }

  function handleLanChangeMap(nextMap){
    if(!session?.view?.host||!isDistrict(nextMap))return;
    session.changeMap(nextMap);
  }

  function handleLanReturnToLobby(){
    if(!session?.view?.host)return;
    ui.clearOnboarding();
    session.returnToLobby();
  }

  async function handleDesktopGuestConnect({address,name,appearance,password}){
    if(!desktop?.lan)return;
    const raw=String(address??'').trim();
    if(!raw){
      ui.setLobbyState({joinError:t('main.joinEmptyAddr')});
      return;
    }
    const parsed=await desktop.lan.parseInvite(raw);
    if(!parsed){
      ui.setLobbyState({joinError:t('main.joinBadAddr')});
      return;
    }

    const executeConnect=async(closedOwn=false)=>{
      if(closedOwn){
        disposeActiveSession();
        try{lanStatus=await desktop.lan.closeToSolo();}catch{}
        ui.setLobbyState({lanStatus});
      }else if(session?.view?.host){
        disposeActiveSession();
      }
      // Reuse existing password-prompt session if already connected to the same server!
      if(session&&!session.view&&session.connected&&password!==undefined){
        ui.setLobbyState({desktopGuestState:'connecting',joinError:''});
        session.join({name,appearance,password,primary});
        return;
      }
      disposeActiveSession();
      desktopGuestPending={name,appearance,password};
      ui.setLobbyState({desktopGuestState:'connecting',joinError:'',joinPasswordRequired:false});
      // Desktop Guest defaults to video: false (native local WebGL at player's configured quality!).
      const guestSession=connectLanSession({
        serverUrl:parsed,
        owner:false,
        single:true,
        video:false,
        primary,
      });
      attachUnifiedSession(guestSession);
    };

    const friends=countOnlineFriends();
    if((lanStatus.hosting||lanStatus.listenerActive)&&friends>=1){
      ui.openConfirm({
        title:t('main.confirmSwitchRoomTitle'),
        body:t('main.confirmSwitchRoomBody',{count:friends,names:formatOnlineFriendNames()}),
        keepLabel:t('main.confirmKeepMyRoom'),
        confirmLabel:t('main.confirmSwitchRoomBtn'),
        onConfirm:()=>executeConnect(true),
      });
      return;
    }
    await executeConnect(Boolean(lanStatus.hosting||lanStatus.listenerActive));
  }

  async function handleDesktopGuestLeave(){
    ui.clearOnboarding();
    disposeActiveSession();
    activeCache=undefined;
    lanFrame=lanSelf=predictor=lanShots=lanShotTimeline=null;
    mode='start';
    ui.setLobbyState({desktopGuestState:'idle',joinPasswordRequired:false,room:null,sessionStatus:null,joinError:''});
    ui.screen('start');
  }

  function handleGuestJoin({name,appearance,password}){
    if(!session)return;
    session.join({name,appearance,password,primary});
  }

  function handleGuestRetry(){
    if(!session)return;
    session.retryConnect();
  }

  async function handleGuestFallbackSolo(){
    disposeActiveSession();
    guestMode=false;
    capabilities={mode:'web-only',hasDesktop:false};
    ui.setGuestMode(false);
    ui.setCapabilities(capabilities);
    if(!initRenderer())return;
    await rebuildMatch(district,undefined,{withBots:true});
    ui.toast(t('main.toastSoloFallback'),{tone:'s'});
  }

  function handleGuestLeave(){
    if(!session)return;
    ui.clearOnboarding();
    cancelEntry();
    if(document.pointerLockElement===surface)document.exitPointerLock();
    if(stream){stream.dispose();stream=null;}
    activeCache=undefined;
    lanFrame=lanSelf=predictor=lanShots=lanShotTimeline=null;
    mode='start';
    session.leave({reconnect:true});
    ui.screen('start');
  }

  function handleProfileUpdate({name,appearance}){
    if(!session)return;
    session.updateProfile({name,appearance});
  }

  function handleCancelReconnect(){
    if(!session)return;
    session.cancelReconnect();
    if(desktop&&lobbyMode==='lan'&&lanTab==='join'){
      handleDesktopGuestLeave();
    }else{
      mode='start';
      ui.screen('start');
    }
  }

  function handleLobbyLeave(){
    if(legacy){
      if(session?.room?.phase==='results'&&session.room.hostId===session.id&&session.requestLobby()){
        lanReturning=true;
        return;
      }
      if(session?.connected&&session.room?.phase==='playing')session.leave();
      returnToLan();
      return;
    }
    if(guestMode){
      handleGuestLeave();
      return;
    }
    if(desktop&&session&&!session.view?.host){
      handleDesktopGuestLeave();
      return;
    }
    if(session?.view?.host){
      handleLanReturnToLobby();
      return;
    }
    returnToMenu();
  }

  function localFallback(){
    if(!stream)return;
    inputsOff();
    session.disableVideo();
    stream.dispose();
    stream=null;
    ui.localRendering();
    bindMatch(null);
    activeCache=undefined;
    if(!initRenderer()){
      stopRoomMatch({showLoadingPanel:false});
      mode='error';
      return;
    }
    followRoom(session.room);
  }

  function showRoomEntry(){
    if(stream&&stream.video.readyState<2){
      ui.screen('loading',{title:t('loading.videoTitle'),sub:t('loading.videoSub')});
    }else{
      const source=stream?t('ready.sourceHostRender'):session?.localVideoFallback?t('ready.sourceLocalRender'):t('ready.sourceSynced');
      ui.screen('ready_gate',{source,message:t('ready.subSource',{source})});
    }
  }

  function followRoom(room){
    if(!room||room.phase!=='playing'||!room.players.some(p=>p.video&&p.connected&&p.ready))stopVideo();
    else guestCameras?.sync(room);

    // Mid-match friend drop-in toast.
    if(room?.players){
      const nextIds=new Set();
      for(const p of room.players){
        if(p.kind==='bot'||p.id===session?.id||p.connected===false)continue;
        nextIds.add(p.id);
        if(!knownFriendIds.has(p.id)&&(mode==='playing'||mode==='pause')){
          audio.ui('confirm');
          ui.toast(t('main.toastJoinedMatch',{name:displayActorName(p.name)}),{dot:dyeHex(p.appearance),tone:'s'});
        }
      }
      knownFriendIds=nextIds;
    }

    if(session){
      const isDesktopGuest=Boolean(desktop&&!session.view?.host&&lobbyMode==='lan'&&lanTab==='join');
      ui.setLobbyState({
        room,
        sessionStatus:{...session.status(),savedFriendProfile:session.savedFriendProfile},
        ...(isDesktopGuest&&room?{desktopGuestState:room.phase==='menu'?'waiting':'live'}:{}),
      });
    }

    if(!room){
      if(activeCache){
        activeCache=undefined;
        stopRoomMatch({showLoadingPanel:false});
        if(stream){stream.dispose();stream=null;}
        ui.screen('start');
      }
      return;
    }

    if(room.phase==='menu'){
      const wasActive=Boolean(activeCache)||mode!=='start';
      if(wasActive){
        activeCache=undefined;
        stopRoomMatch({showLoadingPanel:false});
        if(stream){stream.dispose();stream=null;}
        ui.clearOnboarding();
        ready=Boolean(match&&renderer);
        if(ready)document.documentElement.dataset.emberReady='1';
        ui.screen('start');
      }
      if(room.map&&room.map!==district){
        if(guestMode){
          district=room.map;
          ui.setDistrict(district);
        }else if(match&&renderer&&ready){
          switchDistrict(room.map,{withBots:false});
        }
      }else if(session?.view?.host&&match&&renderer&&(prewarmedDistrict!==district||(room.botCount??0)>lanActorsWarmedCount)){
        prewarmLanDistrict(district);
      }
      return;
    }

    const view=session.view;
    if(activeCache!==view?.cache){
      const cache=activeCache=view?.cache;
      if(parity&&cache&&room.matchId)parity.track(cache.snapshots);

      // Fast-path same-map reuse for Desktop Host (skips unmountMatch() and keeps pointer lock!).
      const fastReuse=Boolean(
        cache&&room.matchId&&
        match&&!stream&&renderer&&
        room.map===district&&
        prewarmedDistrict===room.map&&
        prewarmedLayout&&
        session.view?.host
      );
      if(fastReuse){
        const keepLock=pending==='lan-start';
        stopRoomMatch({keepLock,showLoadingPanel:!keepLock});
        if(bots){match.detachBots();bots=null;}
        roomActors??=createLanActors(scene);
        remote=roomActors;
        remote.attach(scene);
        cache.predictor=createLanPredictor(prewarmedLayout);
        predictor=cache.predictor;
        lanShots=createShots();
        lanShotTimeline=createLanShotTimeline(session.id,{own:confirmLanShot,hurt:showLanHurt});
        ready=true;
        document.documentElement.dataset.emberReady='1';
        const version=layoutVersion(map);
        if(version!==room.layoutVersion||!session.confirmLayout(version,primary)){
          clearLanStartTimer();
          if(document.pointerLockElement===surface)document.exitPointerLock();
          ui.screen('error',{message:t('main.mapVersionOrDisc')});
        }else if(session.latest){
          followRoom(session.room);
        }
        return;
      }

      stopRoomMatch({showLoadingPanel:Boolean(cache&&room.matchId)});
      // Lazily attach WebRTC video receiver for Browser Guest when video is enabled.
      if(cache&&room.matchId&&session.video&&!stream){
        attachStreamVideo(receiveView(session,localFallback,ui.styles));
        ui.setRoom(session);
      }
      sceneWork=sceneWork.then(async()=>{
        await unmountMatch();
        if(!cache||activeCache!==cache||!room.matchId||session?.room?.phase==='results'||session?.room?.phase==='menu')return;
        await rebuildMatch(room.map,cache,{withBots:false});
        if(activeCache!==cache||!session?.room||session.room.phase==='results'||session.room.phase==='menu'||mode==='error')return;
        const version=layoutVersion(map);
        if(version!==room.layoutVersion||!session.confirmLayout(version,primary)){
          ui.screen('error',{message:t('main.mapVersionOrDisc')});
        }else if(session.latest){
          followRoom(session.room);
        }
      }).catch(loadFailed);
      return;
    }

    if(room.phase==='results'){
      if(ready&&session.latest?.over){
        lanFrame=session.latest;
        applyLanState(lanFrame);
        finish();
      }
      return;
    }
    if(room.paused&&!session.view?.host){
      // Paused guest waiting view. Clear lanFrame so unpausing cleanly re-opens the Ready Gate.
      lanFrame=null;
      clearKillFinishers();
      if(mode!=='start'){audio.stopActions();mode='start';inputsOff();cancelEntry();if(document.pointerLockElement===surface)document.exitPointerLock();}
      ui.screen('start');
      return;
    }
    if(!ready||!session.latest||room.phase!=='playing')return;
    if(!lanFrame){
      lanFrame=session.latest;
      applyLanState(lanFrame);
      if(pending==='lan-start'){
        maybeCompleteFastLanStart();
      }else{
        showRoomEntry();
      }
    }
    if(mode==='pause'&&!ramp)ui.screen('pause');
  }

  function rankRows(){
    if(session)return lanPeers.map(({id,name,kills,deaths,kind,connected})=>({name,kills,deaths,connected,isPlayer:id===session.id,
      role:kind==='bot'?'BOT':id===session.room.hostId?'房主':'玩家'}));
    const {rows}=match;
    rows[0].kills=player.kills;rows[0].deaths=player.deaths;
    for(let i=0;i<bots.actors.length;i++){const a=bots.actors[i];rows[i+1].kills=a.kills;rows[i+1].deaths=a.deaths;}
    return rows;
  }
  function finish() {
    if(session?(mode==='results'||mode==='error'):mode!=='playing')return;
    ui.clearOnboarding();
    lanShotTimeline?.reset();
    clearKillFinishers();
    audio.stopActions();
    mode='results';inputsOff();cancelEntry();
    if(typeof endTouchSession==='function')endTouchSession();
    warmScene?.resume();
    if(typeof publishPerfPassport==='function')publishPerfPassport();
    ui.screen('results',{rows:rankRows(),kills:player.kills,deaths:player.deaths});
    if(document.pointerLockElement===surface)document.exitPointerLock();
  }
  function pause() {
    if(mode!=='playing')return;
    audio.stopActions();
    audio.ui('close');
    mode='pause';if(typeof endTouchSession==='function')endTouchSession();inputsOff();ui.screen('pause');
    if(session?.view?.canPause)session.pause();
    syncArmory();
    warmScene?.resume();
  }
  function openPack(){
    if(mode!=='playing'||!player.alive||lanSelf?.staged)return;
    audio.stopActions();
    audio.ui('select');
    packFromScope=scoped();mode='backpack';if(typeof endTouchSession==='function')endTouchSession();inputsOff();aim=aiming=sprint=false;syncHud();ui.backpack(true,primary);
    syncArmory();
    if(document.pointerLockElement)document.exitPointerLock();
  }
  function handlePrimaryChange(kind,{fromLobby=false}={}){
    const next=savePrimary(kind);
    // The pause modal is also outside the HUD, but it is still the current match.
    if(mode==='backpack'||mode==='pause'){
      if(!player?.alive){
        primary=next;
        if(session){
          lanWeapon=next;
          sendLanInput(false);
        }
      }else{
        equip(next,mode==='backpack'?packFromScope:undefined);
      }
      if(mode==='backpack')closePack();
    }else if(fromLobby){
      primary=lanWeapon=next;
      resetWeapon();
      if(session&&(session.room?.phase==='menu'||session.room?.phase==='lobby'))session.setPrimary(primary);
    }
  }
  function handleCloseBackpack({fromLobby=false}={}){
    if(fromLobby)return;
    closePack();
  }
  function closePack(){
    if(mode!=='backpack')return;
    ui.backpack(false,primary);mode='pause';ui.screen('pause');startInput('resume');
  }
  // Modern browsers report failure by both promise and event. Use the event
  // only on legacy void-returning implementations, so a rejected raw request
  // cannot cancel the ordinary lock that replaces it.
  let legacyLock=false;
  function requestGameLock(raw=true) {
    const failed=error=>{
      if(!pending)return;
      if(raw&&error?.name==='NotSupportedError'&&!document.hidden)requestGameLock(false);
      else lockFailed();
    };
    legacyLock=false;
    try{
      const result=raw?surface.requestPointerLock({unadjustedMovement:true}):surface.requestPointerLock();
      legacyLock=!result;
      result?.catch(failed);
    }catch(error){failed(error);}
  }
  function lockFailed() {
    if(!pending)return;
    if(typeof clearLanStartTimer==='function')clearLanStartTimer();
    cancelEntry();
    ui.screen(mode,{message:typeof t==='function'?t('main.lockFailed'):'无法锁定鼠标。请将此标签页切到前台，再点击进入；若仍失败，请用 Chrome 或 Edge。'});
  }
  startInput=(kind)=>{
    if(!ready||pending||mode==='playing'||(session&&session.room?.phase!=='playing'))return;
    if(session?.single){
      if(!lanSelf)return;
      if(lanProbe?.active){beginEntry(kind);return;}
    }
    if(typeof shouldUseTouchEntry==='function'&&shouldUseTouchEntry()){
      syncArmory();
      audio.unlock();
      if(typeof prepareTouchEntry==='function')prepareTouchEntry();
      beginEntry(kind);
      return;
    }
    if(!surface.requestPointerLock){
      ui.screen(mode,{message:typeof t==='function'?t('main.noPointerLock'):'此浏览器不支持鼠标锁定。请用电脑上的 Chrome 或 Edge 打开。'});return;
    }
    syncArmory();
    pending=kind;
    audio.unlock();
    requestGameLock();
  };
  function beginEntry(kind) {
    pending=kind;
    const menu=root.querySelector('.eq-menu');
    if(kind==='new'&&!session)resetRound();
    if(!lanSelf?.staged){
      poseCamera(0);
      if(session)syncHud(); // Publish the current frame's ammo before making the HUD visible.
      ui.screen('playing');
    }
    menu.inert=true;
    return new Promise(resolve=>{
      ramp={until:performance.now()+100,draws:0,menu,resolve};
      if(stepped)requestAnimationFrame(frame);
    });
  }
  function cancelEntry() {
    if(typeof clearLanStartTimer==='function')clearLanStartTimer();
    if(typeof endTouchSession==='function')endTouchSession();
    pending=null;
    if(!ramp)return;
    ramp.menu.inert=false;
    if(mode==='start'||mode==='pause'||mode==='results')ui.screen(mode);
    ramp.resolve(null);
    ramp=null;
  }
  function drawEntry(now) {
    then=lastDraw=now;
    const drawIdx=ramp.draws++;
    if(sun){
      const sTick=typeof shadowStride==='function'?shadowStride():(config.shadow>0&&config.tick>0?config.tick:0);
      if(sTick>0&&drawIdx%sTick===0)sun.shadow.needsUpdate=true;
    }
    if(measureFrames&&renderer)entryPrograms+=countPrograms(renderer.info.programs);
    render();
    if(measureFrames&&renderer)entryPrograms+=countPrograms(renderer.info.programs);
    if(now<ramp.until)return;
    const {menu,resolve}=ramp;
    const start=performance.now();
    ramp=null;
    menu.inert=false;
    enterPlay(pending);
    resolve(performance.now()-start);
  }
  function enterPlay(kind) {
    pending=null;
    if(session?.view?.host&&session.room?.paused)session.resume();
    if(lanSelf?.staged){
      mode='playing';
      sendLanInput(true);
      return;
    }
    inputsOff();
    mode='playing';
    showPlay(kind);
  }
  function showPlay(kind) {
    ui.screen(mode);
    if(session){
      camera.position.set(player.x,player.y+eyeHeight(player.crouch),player.z);
      camera.rotation.set(player.pitch,player.yaw,0);
      if(!player.alive)deathEyeY=camera.position.y;
    }
    if(kind==='new'){
      if(typeof resetMatchInnovations==='function')resetMatchInnovations();
      audio.startRound(district);
    }else if(reloadFor>0)audio.reload(LAN_WEAPONS[weapon].reload,LAN_WEAPONS[weapon].reload-reloadFor);
    syncHud();
    if(kind==='new'){
      audio.spawn();
      ui.notice(typeof t==='function'?t(session?'main.noticeLanFfa':'main.noticeSoloFfa'):(session?'联机死斗 · 击倒任意对手得分':'个人死斗 · 击倒任意对手得分'));
      if(!verifyMode&&!benchMode&&!lanProbeMode&&!parity)ui.startOnboarding();
    }
  }

  const lanProbe=lanProbeMode?(()=>{
    const frames=[];
    let active=false,turnRate=0,heldActions=[],scopeFires=0;
    function applyActions(actions){
      if(actions.includes('jump')&&!held('jump')&&player.alive)jumpTap=true;
      keys.clear();
      for(const action of actions){
        const binding=ui.settings.bindings[action];
        if(binding)keys.add(binding);
      }
      const fire=actions.includes('fire');
      if(fire&&!trigger)fireTap=true;
      if(!fire)emptyHeld=false;
      trigger=fire;
      const right=actions.includes('aim');
      if(right&&!aimMouse&&weapon==='sniper')aimTap=true;
      if(parity?.mark&&right&&!aimMouse&&weapon==='knife')heavyTap=true;
      aimMouse=right;
    }
    window.__emberLanProbe={
      ...(parity&&{
        knife:()=>equip('knife'),
        ready:()=>ready&&(!session||Boolean(lanSelf&&session.connected&&session.view.host&&session.room.phase==='playing')),
        async begin(){
          active=true;
          let entering;
          const blockingMs=startBenchMatch(audio,kind=>{entering=beginEntry(kind);});
          blockingMs.push(await entering);
          return {district,quality,gpu:gpuName(),viewport:[surface.width,surface.height],blockingMs};
        },
        look(yaw,pitch){
          const scale=.00176*ui.settings.sensitivity;
          mouseX=(player.yaw-yaw)/scale;
          mouseY=(player.pitch-pitch)/scale;
        },
      }),
      async enter(){
        if(!ready||!lanSelf||!session.connected||session.room.phase!=='playing')return null;
        await audio.unlock();
        active=true;turnRate=0;frames.length=0;heldActions=[];
        if(await beginEntry('new')===null)return null;
        return session.id;
      },
      hold(actions){
        heldActions=actions;
        applyActions(actions);
      },
      turn(radiansPerSecond){turnRate=radiansPerSecond;},
      sniper:()=>equip('sniper'),
      scope:()=>({weapon,equipFor,scoped:scoped(),ammo,cooldown:sniperCooldown,scopeFires,
        serverAim:lanSelf.aim,serverAmmo:lanSelf.ammo}),
      frames:()=>frames.slice(),
      loading:()=>({menuMs,loadMs}),
    };
    return {
      mark:parity?.mark,
      get active(){return active;},
      scopeFired(){scopeFires++;},
      resumeHold(){if(active)applyActions(heldActions);},
      look(rawDt,mouse){if(active&&turnRate)moveMouse(-turnRate*rawDt/mouse,0);},
      record(now,timing,renderStarted){
        if(!active)return;
        if(parity){
          parity.record({t:now,renderStarted,...timing,cam:camera.position.toArray(),yaw:camera.rotation.y,
            ...(parity.mark&&{weapon,ammo,reloadFor}),
            life:player.alive&&!lanSelf?.staged?player.deaths:null,position:[player.x,player.z],
            predictedStep:lanPoseStep,
            serverClock:lanFrame?.clock,remoteClock:lanView,remoteMode:lanSampleMode,
            fire:trigger,...lanFireFrame},(remote??bots).actors);
        }else frames.push({t:performance.timeOrigin+now,cam:camera.position.toArray(),
          predictedStep:lanPoseStep,remoteMode:lanSampleMode,
          serverClock:lanFrame?.clock,remoteClock:lanView,
          fire:trigger,...lanFireFrame,...timing,
          life:player.alive&&!lanSelf?.staged?lanSelf?.deaths:null,correction:lanCorrection.length(),
          remoteLife:Object.fromEntries((remote?.actors??[]).filter(a=>a.kind==='human').map(a=>[a.id,a.alive?a.deaths:null])),
          remote:Object.fromEntries((remote?.actors??[]).filter(a=>a.model.root.visible)
            .map(a=>[a.id,a.model.root.position.toArray()]))});
        lanFireFrame.predictedShots=lanFireFrame.modelFires=0;
        lanFireFrame.muzzles=[];
        lanFireFrame.rounds=[];
        if(frames.length>3000)frames.shift();
      },
    };
  })():null;

  document.addEventListener('pointerlockchange',async()=>{
    if(document.pointerLockElement!==surface){
      if(typeof isTouchSessionActive==='function'&&isTouchSessionActive())return;
      const wasFast=pending==='lan-start';
      cancelEntry();
      if(wasFast&&lanFrame)showRoomEntry();
      else if(!lanProbe?.active)pause();
    }else if(pending==='lan-start'){
      maybeCompleteFastLanStart();
    }else if(pending){
      await warmScene?.resume();
      if(pending&&mode!=='error'&&document.pointerLockElement===surface)beginEntry(pending);
    }else if(mode==='error'||session)document.exitPointerLock();
  });
  document.addEventListener('pointerlockerror',()=>{if(legacyLock)lockFailed();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&(mode==='playing'||ramp)){cancelEntry();pause();if(document.pointerLockElement)document.exitPointerLock();}
  });
  window.addEventListener('blur',inputsOff);
  surface.addEventListener('contextmenu',e=>e.preventDefault());
  surface.addEventListener('webglcontextlost',event=>{
    event.preventDefault();mode='error';inputsOff();cancelEntry();
    if(document.pointerLockElement===surface)document.exitPointerLock();
    ui.screen('error',{message:t('main.contextLost')});
  });

  const BASE_MOUSE_SCALE=.00176;
  function mouseScale() {
    return BASE_MOUSE_SCALE*ui.settings.sensitivity*(aim?(weapon==='sniper'?.30:.72):1);
  }
  function applyMouseLook(scale,rawDt) {
    const extraLook=typeof consumeExtraLook==='function'?consumeExtraLook(rawDt):null;
    const yawDelta=-mouseX*scale+(extraLook?extraLook.yawDelta:0), previousPitch=player.pitch;
    const pitchDelta=-mouseY*scale+(extraLook?extraLook.pitchDelta:0);
    player.yaw=(player.yaw+yawDelta)%TAU;
    player.pitch=clamp(previousPitch+pitchDelta,-maxAng,maxAng);
    if(extraLook&&(extraLook.yawDelta||extraLook.pitchDelta)&&typeof reportAuxLook==='function'){
      reportAuxLook(extraLook.yawDelta,mouseY?extraLook.pitchDelta:player.pitch-previousPitch);
    }
    // Aim takes the full input immediately. Only the foreground uses angular
    // velocity, expressed in the model's original 60 Hz, sensitivity-1 units.
    const reference=BASE_MOUSE_SCALE*60*rawDt;
    return {yawDelta,lookX:-yawDelta/reference,lookY:(previousPitch-player.pitch)/reference};
  }
  let lastVideoLook=-Infinity;
  function moveMouse(dx,dy) {
    mouseX+=dx;mouseY+=dy;
    if(!session?.video||!player.alive||lanSelf?.staged||(!dx&&!dy))return;
    const now=performance.now();
    if(now-lastVideoLook<8)return;
    lastVideoLook=now;
    const scale=mouseScale();
    const look=cameraLook(player.yaw-mouseX*scale,clamp(player.pitch-mouseY*scale,-maxAng,maxAng));
    session.signal(session.room.hostId,'look',look);
  }
  document.addEventListener('mousemove',event=>{
    if(mode!=='playing'||(!lanProbe?.active&&document.pointerLockElement!==surface))return;
    moveMouse(event.movementX,event.movementY);
  });
  document.addEventListener('mousedown',event=>{
    if(mode!=='playing'||(!lanProbe?.active&&document.pointerLockElement!==surface))return;
    if(event.button===0){trigger=true;fireTap=true;ui.completeOnboardingStep('combat');event.preventDefault();}
    if(event.button===2){
      event.preventDefault();
      ui.completeOnboardingStep('combat');
      if(!aimMouse&&player.alive){
        if(weapon==='sniper'&&(!session||lanWeapon===weapon))aimTap=true;
        else if(weapon==='knife'&&(!session||lanWeapon==='knife'))heavyTap=true;
      }
      aimMouse=true;
    }
  });
  document.addEventListener('mouseup',event=>{
    if(event.button===0){trigger=false;emptyHeld=false;}
    if(event.button===2)aimMouse=false;
  });
  function weaponSlot(kind){return kind==='rifle'||kind==='sniper'?'primary':kind;}
  function equip(next,wasScoped=scoped()) {
    const current=session?lanWeapon:weapon;
    if(!player?.alive||next===current)return;
    // Remember the slot, never a primary that the backpack has since replaced.
    if(weaponSlot(current)!==weaponSlot(next))previousSlot=weaponSlot(current);
    ui.completeOnboardingStep('swap');
    view()?.cancelInspect?.();
    confirmedUntil=0;
    aim=rezoom=aimTap=aimMouse=trigger=fireTap=heavyTap=emptyHeld=false;
    if(typeof touch!=='undefined')touch.onWeaponChanged(next);
    if(typeof resetInnovationsOnWeaponChange==='function')resetInnovationsOnWeaponChange();
    if(mode==='playing'&&typeof triggerHaptic==='function')triggerHaptic('swap');
    if(session){
      if(weaponSlot(next)==='primary')primary=next;
      lanWeapon=next;lanEquipFromScope=wasScoped;lanReload=false;
      if(mode!=='playing'||!(typeof inputCaptured==='function'?inputCaptured():(lanProbe?.active||document.pointerLockElement===surface)))sendLanInput(false);
      return;
    }
    Object.assign(stored[weapon],{ammo,reserve});
    ({ammo,reserve}=stored[next]);
    if(weaponSlot(next)==='primary')primary=next;
    equipment.select(next,wasScoped);
    weapon=next;equipFor=DRAW_TIME[next];reloadFor=shotCool=slashContact=burst=0;
    audio.stopReload();
    audio.equip(next);syncHud();
  }
  function swap(){equip(previousSlot==='primary'?primary:previousSlot);}
  surface.addEventListener('wheel',event=>{
    if(mode!=='playing'||(!lanProbe?.active&&document.pointerLockElement!==surface)||!event.deltaY)return;
    event.preventDefault();
    const now=performance.now();
    if(now-lastWheel>170){
      lastWheel=now;
      equip(cycleWeapon(session?lanWeapon:weapon,primary,event.deltaY));
    }
  },{passive:false});
  window.addEventListener('keydown',event=>{
    if(mode!=='playing')return;
    if(event.code==='Escape'){
      event.preventDefault();pause();
      if(document.pointerLockElement===surface)document.exitPointerLock();
      return;
    }
    const binding=ui.settings.bindings;
    if(!Object.values(binding).includes(event.code))return;
    event.preventDefault();keys.add(event.code);
    if(event.code===binding.forward||event.code===binding.back||event.code===binding.left||event.code===binding.right){
      ui.completeOnboardingStep('move');
    }
    if(event.repeat||!player.alive)return;
    if(event.code===binding.backpack)openPack();
    else if(event.code===binding.reload){if(session)lanReload=true;else beginReload();}
    else if(event.code===binding.jump)jumpTap=true;
    else if(event.code===binding.rifle)equip(primary);
    else if(event.code===binding.pistol)equip('pistol');
    else if(event.code===binding.knife)equip('knife');
    else if(event.code===binding.lastWeapon)swap();
    else if(event.code===binding.inspect&&!equipFor&&!reloadFor&&!sprint&&!aim&&
      (!session||lanWeapon===weapon)&&(stream||equipment.snapshot().phase==='ready')){
      const inspecting=stream?session.signal(session.room.hostId,'inspect'):view().inspect?.();
      if(inspecting){
        if(weapon==='knife')audio.inspectKnife();
        else audio.inspectGun(weapon);
      }
    }
  });
  window.addEventListener('keyup',event=>{keys.delete(event.code);});

  function celebrateKill(head,kind,victim) {
    killStreak++;
    audio.kill(killStreak,{weapon:kind,style:ui.styles[kind],head,quality:ui.killFxQuality()});
    ui.showKillBadge({head,weapon:kind,skin:ui.styles[kind],streak:killStreak,victim});
    if(typeof recordBarrelKill==='function')recordBarrelKill(head);
    if(typeof triggerHaptic==='function')triggerHaptic('kill');
  }
  function clearKillFinishers(){
    lanPendingFinishers.length=0;
    fx?.clearKillFinishers();
  }
  function playKillFinisher(options){
    if(fx&&camera)fx.spawnKillFinisher({...options,cameraPosition:camera.position});
  }
  function onKill({victim,killer,head,hitPoint}) {
    victim.deaths++;
    if(killer&&killer!==victim)killer.kills++;
    const own=killer===player;
    ui.killfeed({killer:killer?.name??localizedDistrict(district).name,victim:victim.name,head,weapon:own?lastHitWeapon:undefined,local:own||victim===player});
    if(victim===player){killStreak=0;ui.resetKillBadge?.();return;}
    const kind=own?lastHitWeapon:'rifle';
    if(own)celebrateKill(head,kind,victim.name);
    if(ui.killFxQuality()==='off')return;
    const owner=bots,life=victim.life;
    playKillFinisher({weapon:kind,style:own?ui.styles[kind]:'tactical',position:victim,hitPoint,head,
      streak:own?killStreak:1,onCorpseHide:()=>owner?.hideCorpse(victim,life)});
  }
  function enemyStep(actor,speed,contact) {
    if(mode!=='playing'||!player?.alive||lanSelf?.staged)return;
    const path=stepSpatial(player,actor,map);
    if(path && path.routes?.length!==0){
      audio.enemyStep(path.distance,path.pan,speed,{...path,id:actor.id,surface:stepSurface(map,actor),contact});
      if(typeof pushAcousticEvent==='function')pushAcousticEvent(actor.x,actor.z,'footstep',Boolean(path.occluded),path.distance);
    }
  }
  function localStep(actor,moved,dt,contact,origin=actor) {
    const step=advanceFootstep(stepDist,moved,dt,actor,true);
    stepDist=contact?0:step.travel;
    if(contact||step.speed){
      const pace=actor.crouch>=.5 ? .38 : actor.sprint ? 1.21 : actor.aim ? .59 : .89;
      audio.step(pace,stepSurface(map,origin),contact);
    }
  }
  function botShot({x,z,target,hit,head=false,damage,from,to,actor,wall}) {
    const path=shotSpatial(player,from,to,map,target===player);
    if(path.routes?.length!==0){
      audio.enemyShot(path.distance,path.pan,'rifle',{...path,id:actor.id});
      if(typeof pushAcousticEvent==='function')pushAcousticEvent(from?.x??x,from?.z??z,'gunshot',Boolean(path.occluded),path.distance);
    }
    if(wall)audio.impact(impactSpatial(player,to,map),'rifle');
    if(path.distance<61&&(path.distance<24||seq%3===0))fx.tracer(from,to,false);
    if(!hit||target!==player||!player.alive||player.invulnerable)return;
    player.hp=Math.max(0,player.hp-damage);
    audio.hurt(path.pan);
    if(typeof triggerHaptic==='function')triggerHaptic('hurt');
    if(player.hp===0){
      audio.death();
      deathEyeY=camera.position.y;
      player.alive=false;respawnFor=RESPAWN_SECONDS;reloadFor=slashContact=0;
      aim=rezoom=sprint=false;view()?.cancelInspect?.();audio.stopReload();inputsOff();
      if(typeof touch!=='undefined')touch.onDeath();
      if(typeof resetInnovationsOnDeath==='function')resetInnovationsOnDeath();
      onKill({victim:player,killer:actor,head:Boolean(head)});syncHud();
    }else{
      ui.hurt(Math.atan2(x-player.x,-(z-player.z))+player.yaw);
      aimWobble=clamp(aimWobble+.013,0,.034);
    }
  }
  function beginReload(){
    if(!player.alive||weapon==='knife'||equipFor>0||reloadFor>0||ammo===LAN_WEAPONS[weapon].capacity||reserve===0)return false;
    reloadFor=LAN_WEAPONS[weapon].reload;burst=0;audio.reload(reloadFor);
    if(typeof triggerHaptic==='function')triggerHaptic('reload');
    return true;
  }
  function currentCrosshair() {
    return crosshairMode(weapon,aim,scoped(),mode!=='playing'||!player.alive||sprint||held('scores'));
  }
  function confirmCrosshairHit(kind) {
    if(kind===weapon&&currentCrosshair()==='hip')confirmedUntil=elapsed+CROSSHAIR_HIT_SECONDS;
  }
  function syncCrosshair() {
    const display=currentCrosshair();
    if(display!=='hip')confirmedUntil=0;
    const onTarget=display==='hip'&&elapsed>=confirmedUntil&&!inspection&&hasVisibleEnemy(
      map,camera.position,crosshairRay.set(0,0,-1).applyQuaternion(camera.quaternion),traceAimTargets);
    ui.setCrosshair(display,crosshairTone(display,onTarget,elapsed,confirmedUntil),scoped()&&!held('scores'));
  }
  function syncHud() {
    if(!player||!match)return;
    displayedKills=player.kills;
    const rows=rankRows();
    if(mode==='playing'&&!lanSelf?.staged)audio.progress(district,duration,rows,weapon,aim,player.alive);
    ui.update({hp:player.hp,weapon,primary,scoped:scoped(),equipping:equipFor>0,ammo,reserve,kills:player.kills,deaths:player.deaths,time:duration,fps:stream?.fps??fps,reloading:reloadFor>0,
      dead:!player.alive,respawn:respawnFor,spread:4+(aim?1:Math.hypot(moveX,moveZ)*1.10)+burst*.36+(grounded?0:6),
      crouched:player.crouch>0,videoHeight:stream?.video.videoHeight,
      sniperCharge:clamp(1-sniperCooldown/SNIPER_CADENCE,0,1),sniperShots,rezoom,elapsed,
      rows,scores:held('scores'),player,enemies:stream?lanRenderedPeers.filter(p=>p.id!==session.id&&!p.staged&&p.connected!==false):remote?.actors??bots?.actors??[],map:match.radar});
    if(!stream?.video?.videoHeight){
      ui.setPerfTelemetry?.({
        fps:stream?.fps??fps,
        targetHz:telemetryTargetHz(),
        drsScale:currentDrsScale,
        quality,
        thermalStatus:currentThermalStatus,
      });
    }
    if(typeof syncTouchUi==='function')syncTouchUi();
    if(typeof syncInnovationsHud==='function')syncInnovationsHud();
  }
  function tickHud(dt){
    hudClock+=dt;
    const interval=scoped()&&sniperCooldown>0 ? .016 : .045;
    if(hudClock>=interval||displayedKills!==player.kills){hudClock=0;syncHud();}
  }
  function move(dt,yawDelta) {
    let ahead=+held('forward')-+held('back'), across=+held('right')-+held('left');
    const n=Math.hypot(ahead,across);if(n>1){ahead/=n;across/=n;}
    const wantCrouch=held('crouch'), low=wantCrouch||player.crouch>0;
    const wasSprinting=sprint;
    sprint=ahead>0&&held('sprint')&&!low&&!aim&&reloadFor===0&&!trigger&&!fireTap&&!(weapon==='knife'&&(aimMouse||heavyTap));
    const s=Math.sin(player.yaw), c=Math.cos(player.yaw);
    const speed=(low?(aim?1.76:2.32):sprint?7.05:aim?3.0:5.35)*(weapon==='knife'?1.12:1);
    const response=grounded?(wantCrouch?22:17):4.4;
    const slide=typeof stepTacticalSlide==='function'?stepTacticalSlide(dt,wantCrouch,wasSprinting):null;
    const effectiveCrouch=wantCrouch||Boolean(slide?.active);
    const preSpeed=slide&&slide.slideHopBoost>1?Math.hypot(moveX,moveZ):0;
    if(slide?.active){
      sprint=false;
      moveX=slide.dirX*slide.speed;
      moveZ=slide.dirZ*slide.speed;
    }else{
      // Only trim sprint momentum if normal acceleration would still step backwards
      // after a flick. Reduce sideways drift in proportion to the opposing speed.
      if(wasSprinting&&sprint&&grounded&&!jumpTap&&!across&&Math.abs(yawDelta)>Math.PI*dt){
        const back=moveX*s+moveZ*c;
        if(back>0&&damp(back,-speed,response,dt)>0){
          const side=(moveX*c-moveZ*s)*Math.max(0,1-back/speed);
          moveX=side*c;moveZ=-side*s;
        }
      }
      moveX=damp(moveX,(across*c-ahead*s)*speed,n?response:22,dt);
      moveZ=damp(moveZ,(-across*s-ahead*c)*speed,n?response:22,dt);
    }
    const jumped=jumpTap&&grounded;
    if(jumped){
      dy=JUMP_SPEED;grounded=false;
      if(slide&&slide.slideHopBoost>1){
        const hopSpeed=clamp(Math.max(preSpeed,5.35)*slide.slideHopBoost,5.35,8.4);
        const hDirX=slide.dirX||(-s), hDirZ=slide.dirZ||(-c);
        moveX=hDirX*hopSpeed;moveZ=hDirZ*hopSpeed;
      }
    }
    jumpTap=false;
    const oldX=player.x, oldY=player.y, oldZ=player.z;
    const motion={x:oldX,y:player.y,z:oldZ,vx:moveX,vy:dy,vz:moveZ,grounded,crouch:player.crouch,alive:player.alive,sprint,aim};
    const landing=stepPlayer(map,motion,dt,effectiveCrouch);
    player.x=motion.x;player.y=motion.y;player.z=motion.z;player.crouch=motion.crouch;
    moveX=motion.vx;dy=motion.vy;moveZ=motion.vz;grounded=motion.grounded;
    const distance=Math.hypot(player.x-oldX,player.z-oldZ);
    if(parity)lanPoseStep=distance*SUBSTEP/dt;
    localStep(motion,distance,dt,jumped?'jump':landing>2.4?'land':undefined,
      jumped?{x:oldX,y:oldY,z:oldZ}:motion);
  }
  function cameraLook(yaw=player.yaw,pitch=player.pitch) {
    return {yaw:yaw+xKick,
      pitch:clamp(pitch+yKick+Math.sin(elapsed*39)*aimWobble*(1-aiming*.4),-maxAng,maxAng)};
  }
  function poseCamera(dt,look) {
    const alive=player.alive;
    aiming=damp(aiming,aim&&alive?1:0,15,dt);
    if(aim&&alive)zoomWeapon=weapon;
    const fov=gameplayFov(zoomWeapon,aiming,camera.aspect);
    if(Math.abs(camera.fov-fov)>.025){camera.fov=fov;camera.updateProjectionMatrix();}
    if(alive){
      const {yaw,pitch}=look??cameraLook();
      const peekOffset=typeof readGyroPeekOffset==='function'?readGyroPeekOffset():0;
      const peekX=peekOffset?Math.cos(player.yaw)*peekOffset:0;
      const peekZ=peekOffset?-Math.sin(player.yaw)*peekOffset:0;
      camera.position.set(player.x+peekX,player.y+eyeHeight(player.crouch),player.z+peekZ);
      camera.rotation.set(pitch,yaw,0);
    }else{
      const t=clamp((RESPAWN_SECONDS-respawnFor)/DEATH_FALL_SECONDS,0,1);
      const drop=clamp(deathEyeY-player.y-.40,0,.90);
      camera.position.y=deathEyeY-drop*t*t*(3-2*t);
    }
    camera.updateMatrixWorld();
  }
  function decayRecoil(dt,firing) {
    xKick=damp(xKick,0,firing?6:24,dt);yKick=damp(yKick,0,firing?4.0:19,dt);
    aimWobble=damp(aimWobble,0,16,dt);
  }
  function kickCamera(precision,shotAim,count) {
    if(lanProbe?.mark)lanProbe.mark('kick');
    const {x,y}=shotRecoil(xKick,yKick,{precision,aim:shotAim,burst:count});
    xKick=x;yKick=y;
  }
  function fireModel(kind,distinct=false) {
    if(lanProbe?.mark)lanProbe.mark('show',{weapon:kind});
    const started=measureFrames?performance.now():0;
    if(mode==='playing'){
      audio.shot(kind,distinct);
      audio.casing(stepSurface(map,player),eyeHeight(player.crouch),kind==='sniper');
      if(typeof recordWeaponShot==='function')recordWeaponShot(kind);
      if(typeof triggerHaptic==='function'){
        if(kind==='sniper')triggerHaptic('sniper');
        else if(kind==='pistol')triggerHaptic('pistol');
        else triggerHaptic('fire');
      }
    }
    const audioDone=measureFrames?performance.now():0;
    if(lanProbe?.mark)lanProbe.mark('soundEnd');
    models?.[kind]?.fire();
    if(kind==='sniper'){sniperShots++;hudClock=.045;}
    if(measureFrames)shotTiming={audioMs:audioDone-started,modelActivationMs:performance.now()-audioDone};
    if(lanProbe?.active)lanFireFrame.modelFires++;
  }
  function localGunEffects(kind,wasScoped,distance) {
    if(!fx)return;
    const started=shotTiming?performance.now():0;
    if(distance>1.45){
      emitLocalTracer({weapon:kind,scoped:wasScoped,model:models[kind],camera,direction:dir,start,end:impactPoint,fx,style:ui.styles.sniper});
      if(lanProbe?.active){
        const pos=ejection.copy(start).project(camera);
        lanFireFrame.muzzles.push([(pos.x+1)*surface.clientWidth/2,(1-pos.y)*surface.clientHeight/2]);
      }
    }
    side.set(1,0,0).applyQuaternion(camera.quaternion);upper.set(0,1,0).applyQuaternion(camera.quaternion);
    ejection.copy(camera.position).addScaledVector(side,.325).addScaledVector(upper,-.23).addScaledVector(dir,.66);
    velocity.copy(side).multiplyScalar(2.4+Math.random()*.7).addScaledVector(upper,1.44).addScaledVector(dir,-.32);
    fx.casing(ejection,velocity,kind==='pistol'?.16:1);
    if(shotTiming)shotTiming.effectActivationMs=performance.now()-started;
  }
  function discharge(scope) {
    const precision=weapon==='sniper', wasScoped=scoped(),shotAim=aim;
    if(scope)aim=scope.aim;
    if(ammo<=0){
      if(precision||!emptyHeld){emptyHeld=true;audio.empty();}
      if(reserve&&reloadFor<=0)beginReload();return;
    }
    ammo--;burst=Math.min(burst+1,18);shield=0;player.invulnerable=false;
    lastHitWeapon=weapon;
    if(precision)sniperCooldown=SNIPER_CADENCE;
    fireModel(weapon);
    const bloom=shotBloom({precision,scoped:wasScoped,aim:shotAim,moving:Math.hypot(moveX,moveZ),burst,grounded});
    dir.set((Math.random()+Math.random()-1)*bloom,(Math.random()+Math.random()-1)*bloom,-1).normalize().applyQuaternion(camera.quaternion);
    const wall=map.impact(camera.position,dir,98);
    const hit=bots.trace(camera.position,dir,wall?.distance??98);
    if(lanProbe?.mark)lanProbe.mark('contact');
    if(hit){
      const damage=gunDamage(weapon,hit.head,hit.distance);
      impactPoint.copy(camera.position).addScaledVector(dir,hit.distance);
      if(bots.hurt(hit.actor,damage,player,hit.head,impactPoint)){
        confirmCrosshairHit(weapon);
        ui.impact(hit.head);audio.hit(hit.head);fx.impact(impactPoint,side.copy(dir).negate(),true);
        if(typeof triggerHaptic==='function'){if(hit.head)triggerHaptic('headshot');else triggerHaptic('hit');}
      }
    }else{
      impactPoint.copy(camera.position).addScaledVector(dir,wall?.distance??63);
      if(wall&&wall.normal.lengthSq()>.5){
        fx.impact(impactPoint,wall.normal,false);
        audio.impact(impactSpatial(player,impactPoint,map),weapon);
      }
    }
    localGunEffects(weapon,wasScoped,hit?.distance??wall?.distance??63);
    kickCamera(precision,aim,burst);
    if(frameOnFire){
      frameOnFire=false;
      inspection={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:camera.rotation.y,pitch:camera.rotation.x,
        fov:camera.fov,weapon:true,hold:true};
    }
  }
  function meleeContact() {
    if(lanProbe?.mark)lanProbe.mark('contact');
    let wall=false;
    for(const x of [0,-.18,.18,-.34,.34]){
      dir.set(x,-.12,-1).normalize().applyQuaternion(camera.quaternion);
      const limit=Math.min(KNIFE_REACH,map.raycast(camera.position,dir,KNIFE_REACH));
      const hit=bots.trace(camera.position,dir,limit);
      if(!hit){
        if(x===0&&limit<KNIFE_REACH){
          impactPoint.copy(camera.position).addScaledVector(dir,limit);
          wall=true;
        }
        continue;
      }
      lastHitWeapon='knife';
      impactPoint.copy(camera.position).addScaledVector(dir,hit.distance);
      if(bots.hurt(hit.actor,slashDamage,player,false,impactPoint)){
        fx.impact(impactPoint,side.copy(dir).negate(),true);ui.impact();audio.hit(false,'knife');
        if(typeof triggerHaptic==='function')triggerHaptic('hit');
      }
      return;
    }
    if(wall)audio.impact(impactSpatial(player,impactPoint,map),'knife');
  }
  function simulation(dt,rawDt) {
    if(typeof pumpTouchInputs==='function'&&!pumpTouchInputs())return;
    duration=Math.max(0,duration-Math.min(.25,rawDt));
    let lookX=0,lookY=0;
    if(player.alive){
      const lockedAtPress=aimTap&&scopeLocked(equipFor,reloadFor,sniperCooldown);
      equipFor=Math.max(0,equipFor-dt);
      const mouse=mouseScale();
      if(parity)lanProbe.look(rawDt,mouse);
      let yawDelta;
      ({yawDelta,lookX,lookY}=applyMouseLook(mouse,rawDt));
      shield=Math.max(0,shield-dt);player.invulnerable=shield>0;
      if(reloadFor>0){
        reloadFor-=dt;
        if(reloadFor<=0){const n=Math.min(LAN_WEAPONS[weapon].capacity-ammo,reserve);ammo+=n;reserve-=n;reloadFor=0;if(typeof triggerHaptic==='function')triggerHaptic('reloadDone');}
      }
      sniperCooldown=Math.max(0,sniperCooldown-dt);
      const scope=weapon==='sniper'?stepSniperScope({aim,rezoom},{aimTap,lockedAtPress,fireTap,ammo,reserve,
        equipFor,reloadFor,cooldown:sniperCooldown,autoRezoom:ui.settings.autoRezoom}):null;
      aim=scope?scope.aiming:rifleAim();
      move(Math.min(rawDt,.12),yawDelta);
      const pressed=fireTap||(weapon!=='pistol'&&trigger);
      const firing=!sprint&&(scope?scope.fire||scope.empty:pressed&&!reloadFor&&!equipFor);
      decayRecoil(dt,firing);
      if(!trigger&&(scope?sniperCooldown:shotCool)<=0&&!fireTap)burst=0;
      shotCool=shotCool>0?shotCool-dt:-1;
      poseCamera(dt);
      if(slashContact>0){
        slashContact=Math.max(0,slashContact-dt);
        if(!slashContact)meleeContact();
      }
      if(scope){
        rezoom=scope.rezoom;
        if(firing){discharge(scope);syncHud();}
      }else if(firing&&shotCool<=0){
        if(weapon==='knife'){
          slash(false);
        }else{
          discharge();
          shotCool=weapon==='pistol'?LAN_WEAPONS.pistol.cadence:rifleCooldown(shotCool,dt,trigger);
        }
      }else if(weapon==='knife'&&heavyTap&&!sprint&&!equipFor&&shotCool<=0){
        slash(true);
      }
    }else{
      aim=sprint=false;
      respawnFor=Math.max(0,respawnFor-dt);
      if(respawnFor===0){spawn(bots.findSpawn());if(parity)lanProbe.resumeHold();audio.spawn();ui.notice(typeof t==='function'?t('main.respawned'):'已重生');syncHud();}
      poseCamera(dt);
    }
    equipment.update(dt,{moving:clamp(Math.hypot(moveX,moveZ)/5.35,0,1),sprinting:sprint,grounded,aim,
      lookX,lookY,lookDt:rawDt,raise:player.alive?1:0,reload:reloadFor>0?1-reloadFor/LAN_WEAPONS[weapon].reload:0});
    mouseX=mouseY=0;fireTap=aimTap=heavyTap=false;
    if(!freezeBots)bots.update(dt,player);
    fx.update(dt,camera.position);
    tickHud(dt);
    if(duration<=0||player.kills>=WIN_SCORE||bots.actors.some(a=>a.kills>=WIN_SCORE))finish();
  }
  function animateSlash(wantsHeavy){
    const heavy=wantsHeavy&&typeof knifeVM?.heavySlash==='function';
    if(lanProbe?.mark)lanProbe.mark('show',{weapon:'knife',heavy});
    if(heavy)knifeVM.heavySlash();else knifeVM?.slash();
    if(mode==='playing'){
      audio.slash(heavy);
      if(typeof triggerHaptic==='function')triggerHaptic(heavy?'knife_heavy':'knife_light');
    }
    if(lanProbe?.mark)lanProbe.mark('soundEnd');
    return heavy;
  }
  function slash(wantsHeavy){
    const heavy=animateSlash(wantsHeavy);
    slashDamage=heavy?100:55;
    slashContact=heavy?(knifeModel.KNIFE_HEAVY_HIT_DELAY??.2304):(knifeModel.KNIFE_LIGHT_HIT_DELAY??.1218);
    shotCool=heavy?(knifeModel.KNIFE_HEAVY_CADENCE??.72):(knifeModel.KNIFE_LIGHT_CADENCE??.42);
    shield=0;player.invulnerable=false;
  }

  function lanControl(active,look) {
    const canAct=active&&player.alive;
    const control={active:canAct,handStyle:ui.styles.hand,forward:canAct&&held('forward'),back:canAct&&held('back'),left:canAct&&held('left'),right:canAct&&held('right'),
      jump:canAct&&jumpTap,crouch:canAct&&held('crouch'),sprint:canAct&&held('sprint'),fire:canAct&&(trigger||fireTap),
      heavy:canAct&&lanWeapon==='knife'&&heavyTap,
      aim:canAct&&lanWeapon!=='knife'&&(aimMouse||(typeof readTouchHold==='function'&&readTouchHold('aim'))),yaw:look.yaw,pitch:look.pitch,
      ...(lanWeapon==='sniper'?{aimTap:canAct&&aimTap,autoRezoom:ui.settings.autoRezoom}:{}),
      ...(lanWeapon==='sniper'||lanWeapon==='pistol'?{fireTap:canAct&&fireTap}:{}),
      reload:canAct&&lanReload,weapon:lanWeapon,view:lanView};
    if(canAct&&lanSelf?.arms&&lanWeapon==='rifle'&&!lanReload)Object.assign(control,predictor.pendingHeld());
    return control;
  }
  function sendLanInput(active,look=cameraLook()) {
    const control=lanControl(active,look);
    const sending=lanProbe?.mark?performance.now():0;
    const sent=session.sendInput({...control,weaponStyle:ui.styles[control.weapon]});
    if(sent){
      fireTap=aimTap=heavyTap=jumpTap=lanReload=false;
      if(lanSelf?.alive&&!lanSelf.staged&&lanSelf.ack!==undefined){
        // Count only a new collision-resolved input. Reconciliation replays and
        // camera smoothing must never invent a footfall on the client.
        const {x,y,z,vy,grounded:wasGrounded}=predictor.weaponState();
        const action=predictor.advance(control,sent,then*.001);
        const next=predictor.weaponState();
        if(active){
          const jump=wasGrounded&&!next.grounded&&next.vy>0;
          const land=!wasGrounded&&next.grounded&&vy< -2.4;
          localStep(next,Math.hypot(next.x-x,next.z-z),SUBSTEP,jump?'jump':land?'land':undefined,
            jump?{x,y,z}:next);
        }
        if(lanProbe?.mark)lanProbe.mark('send',{seq:sent,at:sending,...predictor.weaponState().loadout[control.weapon]});
        if(action?.empty)audio.empty();
        const fired=action?.fired;
        if(fired)lanPendingShots.push(fired);
        if(lanSelf.arms)syncLanWeapon(predictor.weaponState());
      }
    }
  }
  function syncLanWeapon(state) {
    const mag=state.loadout?.[state.weapon]??state;
    if(state.weapon!==weapon){
      confirmedUntil=0;
      equipment?.select(state.weapon,lanEquipFromScope||scoped());
      weapon=state.weapon;lanEquipFromScope=false;
      if(typeof touch!=='undefined')touch.onWeaponChanged(weapon);
      if(typeof resetInnovationsOnWeaponChange==='function')resetInnovationsOnWeaponChange();
      if(mode==='playing')audio.equip(weapon);
      hudClock=.045;
    }
    if(reloadFor>0&&!state.reloadFor){
      audio.stopReload();
      if(mode==='playing'&&mag.ammo>ammo&&typeof triggerHaptic==='function')triggerHaptic('reloadDone');
    }
    if(!reloadFor&&state.reloadFor>0&&mode==='playing'){
      audio.reload(LAN_WEAPONS[state.weapon].reload);
      if(typeof triggerHaptic==='function')triggerHaptic('reload');
    }
    if(ammo!==mag.ammo||reserve!==mag.reserve||Boolean(reloadFor)!==Boolean(state.reloadFor)||
      Boolean(equipFor)!==Boolean(state.equipFor))hudClock=.045;
    primary=state.primary??(weapon==='rifle'||weapon==='sniper'?weapon:primary);
    ammo=mag.ammo;reserve=mag.reserve;reloadFor=state.reloadFor;equipFor=state.equipFor;
    burst=state.burst??0;
    if(state.loadout)sniperCooldown=Math.max(0,state.loadout.sniper.cooldown);
    if(weapon==='sniper'){aim=state.aim;rezoom=state.rezoom;}
  }
  function applyLanState(state) {
    const self=state.players.find(p=>p.id===session.id);
    if(!self)return;
    const old=lanSelf;
    const activated=old?.staged&&!self.staged;
    lanSelf=self;lanPeers=state.players;duration=state.time;
    for(const p of lanPeers)lanNames.set(p.id,p.name);
    if(!old||activated||(self.alive&&(!old.alive||old.deaths!==self.deaths))){
      lanFootsteps.reset();
      const respawn=old&&!old.staged;
      if(respawn)lanShotTimeline.reset(state.tick-1);
      if(!self.staged&&self.ack!==undefined)predictor.reset(self);
      lanCorrection.set(0,0,0);lanStepTime=0;
      Object.assign(player,{x:self.x,y:self.y,z:self.z,crouch:self.crouch,yaw:self.yaw,pitch:self.pitch});
      previousSlot=self.weapon==='knife'?'primary':'knife';
      lanWeapon=weapon=self.weapon;aimTap=lanEquipFromScope=false;aiming=stepDist=sniperCooldown=0;
      xKick=yKick=aimWobble=0;
      killStreak=0;ui.resetKillBadge?.();
      if(typeof resetInnovationsOnDeath==='function')resetInnovationsOnDeath();
      equipment?.reset(weapon);
      if(respawn&&mode==='playing'){inputsOff();lanProbe?.resumeHold();audio.spawn();ui.notice(typeof t==='function'?t('main.respawned'):'已重生');}
    }else if(!self.staged&&self.ack!==undefined){
      const {dx,dy,dz,snap}=predictor.reconcile(self);
      if(snap||!self.alive)lanCorrection.set(0,0,0);
      else{lanCorrection.x-=dx;lanCorrection.y-=dy;lanCorrection.z-=dz;}
    }
    if(old?.alive&&!self.alive){
      if(mode==='playing')audio.death();
      deathEyeY=mode==='playing'?camera.position.y:self.y+eyeHeight(self.crouch);
      aim=aimTap=sprint=false;killStreak=0;ui.resetKillBadge?.();view()?.cancelInspect?.();
      if(typeof touch!=='undefined')touch.onDeath();
      if(typeof resetInnovationsOnDeath==='function')resetInnovationsOnDeath();
    }
    Object.assign(player,{id:self.id,name:self.name,hp:self.hp,alive:self.alive,kills:self.kills,deaths:self.deaths});
    if(old?.hp!==self.hp)hudClock=.045;
    lanShots.acknowledge(self.ack);
    syncLanWeapon(!self.staged&&self.arms?predictor.weaponState():self);
    respawnFor=!self.alive&&old?.alive===false?Math.min(respawnFor,self.respawnFor):self.respawnFor;
    if(activated&&mode==='playing'&&!state.over)showPlay('new');
  }
  function presentLanShot(attack) {
    if(lanProbe?.active){
      lanFireFrame.predictedShots++;
      lanFireFrame.rounds.push(['predicted',attack.seq,attack.shotIndex,attack.pressSeq,attack.pressShot]);
    }
    if(attack.weapon==='knife'){animateSlash(attack.heavy);return;}
    kickCamera(attack.weapon==='sniper',attack.weapon!=='sniper'&&attack.aim,attack.burst);
    fireModel(attack.weapon,true);
    if(stream)return;
    dir.copy(attack.direction);
    const wall=map.impact(camera.position,dir,98);
    const hit=traceLanHitboxes(lanRenderedPeers,session.id,camera.position,dir,wall?.distance??98);
    const distance=hit?.distance??wall?.distance??63;
    impactPoint.copy(camera.position).addScaledVector(dir,distance);
    localGunEffects(attack.weapon,attack.scoped,distance);
  }
  function presentLanFallback(e) {
    if(lanProbe?.active)lanFireFrame.rounds.push(['fallback',e.seq,e.shotIndex,e.pressSeq,e.pressShot]);
    if(e.weapon==='knife'){animateSlash(e.heavy);return;}
    const far=lanFrom.distanceToSquared(lanTo)>1.45**2;
    if(far)fx?.tracer(lanFrom,lanTo,true);
    if(e.weapon==='sniper'&&player.alive){
      if(far){
        dir.subVectors(lanTo,lanFrom).normalize();
        start.set(.095,-.075,0).applyQuaternion(camera.quaternion).add(camera.position).addScaledVector(dir,.55);
        fx?.spawnSniperTrail?.(start,lanTo,ui.styles.sniper);
      }
    }
    fireModel(e.weapon,true);
  }
  const worldPoint=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
  function lanEvents() {
    const name=id=>lanNames.get(id)??'玩家';
    let shot;
    for(const e of session.takeEvents()){
      if(e.type==='kill'){
        const own=e.killer===session.id;
        const kind=e.weapon==='pistol'||e.weapon==='knife'||e.weapon==='sniper'?e.weapon:e.weapon==null&&own?weapon:'rifle';
        ui.killfeed({killer:name(e.killer),victim:name(e.victim),head:e.head,weapon:kind,local:own||e.victim===session.id});
        if(e.victim===session.id){killStreak=0;ui.resetKillBadge?.();}
        if(own&&mode==='playing')celebrateKill(e.head,kind,name(e.victim));
        if(!stream&&fx&&Number.isFinite(e.tick)&&ui.killFxQuality()!=='off'){
          const hitPoint=shot?.tick===e.tick&&shot.shooter===e.killer&&shot.hit===e.victim&&worldPoint(shot.to)?shot.to:undefined;
          const style=own?ui.styles[kind]:STYLE_IDS.includes(e.style)?e.style:'tactical';
          lanPendingFinishers.push({event:e,weapon:kind,style,hitPoint,streak:own?killStreak:1});
        }
        continue;
      }
      if(e.type==='shot'){
        shot=e;
        guestCameras?.shot(e);
        lanShotTimeline.receive(e,lanSelf?.deaths);
      }
    }
  }
  function presentLanFinishers(tick,peers,state){
    // Keep the effect on the same sampled tick as the victim's fall. Don't replay
    // a backlog after rejoining or attach a stale event to a respawned actor.
    const staleBefore=state.tick-(state.tickRate??60)*.35;
    while(lanPendingFinishers.length&&lanPendingFinishers[0].event.tick<=tick){
      const {event:e,weapon,style,hitPoint,streak}=lanPendingFinishers.shift();
      if(e.tick<staleBefore)continue;
      const victim=peers.find(p=>p.id===e.victim);
      const deaths=e.victimDeaths??victim?.deaths;
      if(victim&&(victim.alive||victim.deaths!==deaths))continue;
      const position=worldPoint(e.pos)?e.pos:victim;
      if(!position)continue;
      const owner=remote;
      playKillFinisher({weapon,style,position,hitPoint,head:e.head,streak,
        onCorpseHide:victim&&owner?()=>owner.hideCorpse(e.victim,deaths):undefined});
    }
  }
  function confirmLanShot(e) {
    lanFrom.fromArray(e.from);lanTo.fromArray(e.to);
    if(lanProbe?.active)lanFireFrame.rounds.push(['confirmed',e.seq,e.shotIndex,e.pressSeq,e.pressShot]);
    lanShots.confirm(e);
  }
  function showLanHurt(e) {
    if(mode!=='playing')return;
    const [x,,z]=e.from;
    const angle=Math.atan2(x-player.x,-(z-player.z))+player.yaw;
    if(player.alive)ui.hurt(angle);
    audio.hurt(Math.sin(angle));
    triggerHaptic('hurt');
  }
  function presentRemoteShot(e) {
    if(lanProbe?.mark)lanProbe.mark('remote',{seq:e.seq,shotIndex:e.shotIndex,pressSeq:e.pressSeq,pressShot:e.pressShot});
    lanFrom.fromArray(e.from);lanTo.fromArray(e.to);
    if(e.weapon!=='knife'){
      const muzzle=remote?.muzzle(e.shooter,start)??lanFrom;
      if(muzzle.distanceToSquared(lanTo)>1.45**2)fx?.tracer(muzzle,lanTo,false);
    }
    if(mode==='playing'){
      const path=shotSpatial(player,lanFrom,lanTo,map,e.hit===session.id,e.weapon);
      if(e.weapon==='knife'){
        audio.remoteSlash(path.distance,path.pan);
        if(path.distance<14&&typeof pushAcousticEvent==='function')pushAcousticEvent(lanFrom.x,lanFrom.z,'footstep',Boolean(path.occluded),path.distance);
      }else if(path.routes?.length!==0){
        audio.enemyShot(path.distance,path.pan,e.weapon,{...path,id:e.shooter});
        if(typeof pushAcousticEvent==='function')pushAcousticEvent(lanFrom.x,lanFrom.z,'gunshot',Boolean(path.occluded),path.distance);
      }
      if(e.wall)audio.impact(impactSpatial(player,lanTo,map),e.weapon);
    }
    if(e.hit&&!e.protected)fx?.impact(lanTo,side.subVectors(lanFrom,lanTo).normalize(),true);
    else if(e.wall)fx?.impact(lanTo,side.fromArray(e.wall),false);
  }
  function lanSimulation(dt,rawDt) {
    const state=session.latest;
    if(state&&state.matchId===session.room.matchId&&lanFrame!==state){lanFrame=state;applyLanState(state);}
    const p=lanSelf;
    if(!p)return;
    if(!p.alive)respawnFor=Math.max(0,respawnFor-dt);
    const active=mode==='playing'&&(typeof inputCaptured==='function'?inputCaptured():(lanProbe?.active||document.pointerLockElement===surface));
    if(active&&typeof pumpTouchInputs==='function'&&!pumpTouchInputs())return;
    const canAct=active&&player.alive&&!state?.over;
    const {players:peers,clock,tick:renderTick,mode:sampleMode}=session.sampleRemote(performance.now());
    lanRenderedPeers=peers;lanSampleMode=sampleMode;lanPoseStep=0;lanView=Number.isFinite(clock)?clock:undefined;
    aim=canAct&&weapon===lanWeapon&&(weapon==='sniper'?aim:rifleAim());
    let look,lookX=0,lookY=0;
    if(canAct){
      const mouse=mouseScale();
      lanProbe?.look(rawDt,mouse);
      ({lookX,lookY}=applyMouseLook(mouse,rawDt));
      decayRecoil(dt,((weapon==='sniper'||weapon==='pistol')?fireTap:trigger||fireTap)&&!equipFor&&!reloadFor);
      look=cameraLook();
      lanStepTime=Math.min(lanStepTime+rawDt,6*SUBSTEP);
      while(true){
        if(session.view?.host&&!p.staged&&lanStepTime>SUBSTEP/2&&predictor.pendingIdle(lanControl(true,look))){
          lanStepTime=SUBSTEP/2;
          break;
        }
        if(!lanInputDue(lanStepTime,fireTap||aimTap||heavyTap||lanReload||weapon!==lanWeapon))break;
        lanStepTime-=SUBSTEP;
        look=cameraLook();
        sendLanInput(true,look);
      }
    }else lanStepTime=0;
    const predicted=!p.staged&&p.arms?predictor.weaponState():p;
    aim=canAct&&!p.staged&&weapon===lanWeapon&&(weapon==='sniper'?predicted.aim:rifleAim());
    sprint=canAct&&!p.staged&&predicted.sprint;
    if(p.staged||p.ack===undefined){
      const snap=!p.alive||!dt||Math.hypot(player.x-p.x,player.y-p.y,player.z-p.z)>2;
      if(canAct&&!p.staged&&!snap)localStep(p,Math.hypot(p.x-player.x,p.z-player.z),dt);
      moveX=damp(moveX,snap?0:(p.x-player.x)/dt,18,dt);moveZ=damp(moveZ,snap?0:(p.z-player.z)/dt,18,dt);
      player.x=p.x;player.y=p.y;player.z=p.z;player.crouch=p.crouch;grounded=p.grounded;
    }else{
      const pose=canAct&&session.view?.host
        ?predictor.sample(lanStepTime/SUBSTEP,lanControl(true,look))
        :predictor.sample(canAct?Math.max(0,lanStepTime)/SUBSTEP:1);
      lanCorrection.multiplyScalar(Math.exp(-rawDt/.08));
      player.x=pose.x+lanCorrection.x;player.y=pose.y+lanCorrection.y;player.z=pose.z+lanCorrection.z;player.crouch=pose.crouch;
      grounded=pose.grounded;moveX=pose.vx;moveZ=pose.vz;lanPoseStep=pose.step;
    }
    if(mode==='playing'&&!p.staged)poseCamera(dt,look);
    for(const attack of lanPendingShots)lanShots.predict(attack);
    lanPendingShots.length=0;
    if(canAct&&!p.staged&&p.arms&&lanWeapon==='rifle'&&!lanReload){
      const preview=trigger&&predictor.previewHeld(then*.001,look);
      if(preview)lanShots.predict(preview);
      if(predictor.pendingHeld()){
        ammo=predicted.loadout.rifle.ammo-1;
        hudClock=.045;
      }
    }
    lanEvents();
    const remoteShots=state?.over?[]:lanShotTimeline.takeThrough(renderTick,peers,session.view?.host);
    if(!state?.over){
      lanFootsteps.update(peers,session.id,dt);
      if(typeof trackLanEnemyReloads==='function')trackLanEnemyReloads(peers);
    }
    remote?.update(peers,session.id,dt,remoteShots);
    for(const shot of remoteShots)presentRemoteShot(shot);
    if(lanPendingFinishers.length&&state)presentLanFinishers(renderTick,peers,state);
    equipment?.update(dt,{moving:clamp(Math.hypot(moveX,moveZ)/5.35,0,1),sprinting:sprint,grounded,aim,
      lookX,lookY,lookDt:rawDt,raise:player.alive?1:0,reload:reloadFor>0?1-reloadFor/LAN_WEAPONS[weapon].reload:0});
    mouseX=mouseY=0;
    if(!p.staged)tickHud(dt);
    if(state?.over)finish();
    fx?.update(dt,camera.position);
    if(sun){
      const sTick=typeof shadowStride==='function'?shadowStride():(config.tick||0);
      if(sTick>0&&seq%sTick===0)sun.shadow.needsUpdate=true;
    }
  }

  function placed(p,isMenu=false) {
    if(!p||!camera)return;
    const drift=warmTime*.27;
    camera.position.set(p.x+(isMenu?Math.sin(drift)*.52:0),p.y+(isMenu?Math.sin(drift*.67)*.035:0),p.z);
    camera.rotation.set(p.pitch,p.yaw+(isMenu?Math.sin(drift*.81)*.026:0),0);
    const fov=p.fov??(isMenu?60:65);
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  }
  function stopVideo(){
    guestCameras?.dispose();
    guestCameras=null;
    videoUnavailable=false;
  }
  window.addEventListener('pagehide',()=>{stopVideo();clearKillFinishers();});
  function renderGuests(now) {
    if(session?.broadcast&&session.room?.phase==='playing'&&lanFrame&&!videoUnavailable&&
      session.room.players.some(p=>p.video&&p.connected&&p.ready)){
      try{
        guestCameras??=createGuestCameras(session,hasMeasuredRefresh?cachedRefreshMs:null);
        guestCameras.render(scene,remote.actors,session.latest??lanFrame,now);
      }catch(err){
        console.warn('无法生成朋友视角，已切换为本机渲染。',err.name);
        stopVideo();
        videoUnavailable=true;
        for(const p of session.room.players)if(p.video)session.signal(p.id,'stop');
      }
    }
  }
  function render() {
    if(stream||!renderer||!match)return;
    renderGuests(then);
    probe?.frame(bench.phase?{phase:bench.phase,shadow:sun.shadow.needsUpdate}:null);
    const tuning=autoTuning();
    if(tuning){autoTune.probe.frame({phase:'auto'});autoTune.probe.begin('frame');}
    renderer.info.autoReset=false;renderer.info.reset();
    renderer.autoClear=true;
    probe?.begin('reflection');
    match.streetMirror?.update(renderer,camera,currentShedHeavyPasses?null:config.reflection,elapsed,mirrorEnabled&&!currentShedHeavyPasses,renderReference);
    probe?.end();
    if(config.composite)match.highComposite.render(renderer,probe,fx.killFinisherGroup);
    else{probe?.begin('world');renderer.render(scene,camera);probe?.end();}
    if(((mode==='playing'||ramp)&&!lanSelf?.staged&&!inspection&&!scoped())||inspection?.weapon){
      probe?.begin('viewmodel');
      renderer.autoClear=false;renderer.clearDepth();renderer.render(view().scene,view().camera);
      probe?.end();
    }
    if(tuning){autoTune.probe.end();settleAutoQuality();}
    stats={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }
  const autoPending=()=>Boolean(!ramp&&autoTune&&!autoTune.pick&&!autoTune.cancelled&&mode==='start'&&quality==='high');
  const autoTuning=()=>autoPending()&&autoTune.refreshMs!=null;
  function settleAutoQuality(){
    autoTune.probe.poll();
    for(const sample of autoTune.probe.drain().samples)autoTune.samples.push(sample.ms);
    if(autoTune.samples.length<72)return;
    const steady=autoTune.samples.slice(24).sort((a,b)=>a-b);
    const highGpuMs=steady[steady.length>>1], refreshMs=autoTune.refreshMs;
    autoTune.pick=pickAutoQuality({highGpuMs,refreshMs});
    console.info(`[auto quality] high ${highGpuMs.toFixed(2)} ms/frame, display ${refreshMs?.toFixed(2)} ms → ${autoTune.pick}`);
    if(autoTune.pick!==quality)applyQuality(autoTune.pick);
    ui.setAutoQuality?.(autoTune.pick);
  }

  let then=performance.now();
  function tick(dt,rawDt) {
    if(!match)return;
    fx?.setKillFxQuality(ui.killFxQuality());
    const {shots}=match;
    seq++;elapsed+=dt;
    fpsCount++;fpsAccum+=rawDt;
    if(fpsAccum>=.64){fps=fpsCount/fpsAccum;fpsCount=fpsAccum=0;}
    if(session&&session.room?.phase==='playing'&&lanFrame){
      if(!session.single||!session.room.paused)lanSimulation(dt,rawDt);
      if(!stream&&(mode==='start'||mode==='results')){warmTime+=dt;placed(mode==='start'?shots?.vista:shots?.quay,true);}
    }else if(inspection){
      placed(inspection);if(inspection.weapon&&!inspection.hold)view().update(dt,{});
    }else if(mode==='playing'&&!session){
      simulation(dt,rawDt);
      const sTick=shadowStride();
      if(sun&&sTick>0&&seq%sTick===0)sun.shadow.needsUpdate=true;
    }else if((mode==='start'||mode==='results')&&!stream&&shots){
      warmTime+=dt;
      placed(mode==='start'?(district==='harbor'?{x:.1,z:21.14,y:2.18,yaw:-.157,pitch:.095}:shots.vista):shots.quay,true);
    }
    if(mode==='playing'){
      barrelHeat.step(dt,performance.now());
      syncCrosshair();
    }
    match.landscape?.update(elapsed);
  }

  const RAF_RING_SIZE=120;
  const rafRing=new Float64Array(RAF_RING_SIZE);
  let rafIndex=0, rafCount=0, lastRefreshEstimateAt=-Infinity;
  let lastRaf=0,lastDraw=-Infinity;
  function frame(now) {
    if(ramp){
      drawEntry(now);
      if(!stepped||ramp)requestAnimationFrame(frame);
      return;
    }
    if(stepped||(mode==='error'&&!session?.single))return;
    // Keep live 3D vista rendering during Solo & LAN Host Lobby (`menu`), and pause rendering only when truly unready!
    if(!ready||!match||(session?.single&&session.room?.phase==='playing'&&!lanFrame&&!match.shots)){
      requestAnimationFrame(frame);
      return;
    }
    if(lastRaf){
      rafRing[rafIndex]=now-lastRaf;
      rafIndex=(rafIndex+1)%RAF_RING_SIZE;
      if(rafCount<RAF_RING_SIZE)rafCount++;
    }
    lastRaf=now;
    const needsAutoRefresh=autoPending()&&autoTune.refreshMs==null&&rafCount>=30;
    if(rafCount>=10&&(needsAutoRefresh||!hasMeasuredRefresh||now-lastRefreshEstimateAt>=500)){
      const est=estimateRefreshMs(rafCount<RAF_RING_SIZE?rafRing.subarray(0,rafCount):rafRing);
      lastRefreshEstimateAt=now;
      if(est!=null){
        const prevMs=cachedRefreshMs;
        cachedRefreshMs=est;
        hasMeasuredRefresh=true;
        if(Math.abs(est-prevMs)>0.25)syncDisplayRefreshTarget();
      }
    }
    if(needsAutoRefresh)autoTune.refreshMs=hasMeasuredRefresh?cachedRefreshMs:1000/60;
    if(mode!=='playing'&&(gyro.isCalibrating?.()||ui.isSettingsOpen?.())){
      pullNativeGyroDeltas();
      if(typeof pushGyroVisualizerToUi==='function')pushGyroVisualizerToUi();
    }
    const calibrating=autoTuning();
    const frameSetting=ui.settings.frameRate;
    const targetFps=(frameSetting==='full'&&!thermalRecommendedMaxHz&&!(displayMaxHz>HRR_MAX_HZ+0.5))
      ?null
      :activeTargetFps;
    if(!calibrating&&!renderDue({mode,sinceLastMs:now-lastDraw,frameDivisor:frameSetting==='half'?2:1,
      refreshMs:cachedRefreshMs,targetFps})){
      if(guestCameras)renderGuests(now);
      requestAnimationFrame(frame);
      return;
    }
    lastDraw=now;
    const rawDt=Math.max(1e-4,(now-then)*.001);then=now;
    const betweenFrames=measureFrames&&renderer?entryPrograms+countPrograms(renderer.info.programs):0;
    entryPrograms=0;
    bench?.drive(now,rawDt);
    const started=measureFrames?performance.now():0;
    shotTiming=undefined;
    tick(Math.min(.052,rawDt),rawDt);
    const renderStarted=measureFrames?performance.now():0;
    render();
    if(mode==='playing'&&!verifyMode&&!stepped&&!benchMode&&!lanProbeMode&&!inspection&&!ramp&&!stream){
      const frameMs=rawDt*1000;
      const nextDrsScale=drs.sample(frameMs,now);
      if(Math.abs(nextDrsScale-currentDrsScale)>1e-6){
        applyRenderScale(nextDrsScale);
      }
      if(typeof recordPerfPassportFrame==='function'){
        recordPerfPassportFrame(frameMs);
      }
    }
    const timing=measureFrames&&renderer?{tickMs:renderStarted-started,renderMs:performance.now()-renderStarted,
      newPrograms:betweenFrames+countPrograms(renderer.info.programs),shotTiming}:undefined;
    lanProbe?.record(now,timing,renderStarted);
    if(calibrating)render();
    bench?.record(now,performance.now()-started,timing);
    requestAnimationFrame(frame);
  }

  // Bench phases: 'menu' idles on the start screen, 'warm' and 'play' run a scripted invulnerable
  // walk-turn-fire loop against the six seeded bots, 'pause' holds the pause screen.
  // 'turn' drives horizontal look with a sustained sprint, walk or stationary control.
  function gpuName(){
    if(!renderer)return 'none';
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  }
  const bench=benchMode?{
    phase:null,frames:[],phases:[],
    drive(now,rawDt){
      if(this.phase==='turn'&&mode==='playing'){
        this.turn=this.sequence(now);
        if(this.turn.forward&&this.motion!=='still'){
          keys.add(ui.settings.bindings.forward);
          if(this.motion==='sprint')keys.add(ui.settings.bindings.sprint);
        }
        moveMouse(-this.turn.delta/mouseScale(),0);
        shield=99;
        return;
      }
      if((this.phase!=='play'&&this.phase!=='warm')||mode!=='playing')return;
      keys.add(ui.settings.bindings.forward);
      mouseX+=900*rawDt;
      trigger=this.firing(now);
      shield=99;reserve=120;
      if(ammo===0&&!reloadFor)beginReload();
    },
    record(t,cpuMs,timing){
      if(this.phase)this.frames.push({phase:this.phase,t,gpuFrame:probe.frameId,cpuMs,calls:stats.calls,triangles:stats.triangles,...timing,
        ...(this.phase==='turn'&&{turn:this.turn,yaw:camera.rotation.y,x:camera.position.x,z:camera.position.z,
          vx:moveX,vz:moveZ,sprint,shadow:probe.frameTag.shadow,playing:mode==='playing'&&player.alive})});
      probe.poll();
    },
    async start(name,shotDelay=0,turnOptions){
      if(this.phases.length)this.phases.at(-1).end=performance.now();
      let blockingMs=[];
      if((name==='play'||name==='warm'||name==='turn')&&mode!=='playing'){
        if(name==='turn'){
          this.sequence=createBenchTurn(turnOptions.durationMs);
          this.motion=turnOptions.motion;
        }
        else this.firing=createBenchTrigger(shotDelay);
        this.phase=null;
        let entering;
        blockingMs=startBenchMatch(audio,kind=>{entering=beginEntry(kind);});
        const finishMs=await entering;
        if(finishMs===null)throw new Error('Match entry cancelled');
        blockingMs.push(finishMs);
      }else if(name==='pause')pause();
      else if(name==='menu')inputsOff();
      const now=performance.now();
      this.phase=name;then=now;
      this.phases.push({name,start:now,end:null,blockingMs});
    },
    collect(){
      if(this.phases.length)this.phases.at(-1).end=performance.now();
      this.phase=null;
      return {gpu:probe.drain(),frames:this.frames.splice(0),phases:this.phases.splice(0),
        gpuName:gpuName(),timerQuery:probe.supported,quality,loadMs,menuMs,viewport:[surface.width,surface.height]};
    },
  }:null;

  window.addEventListener('beforeunload',()=>{if(document.pointerLockElement)document.exitPointerLock();},{once:true});

  if(verifyMode){
    function placePlayer(x,z,yaw=0,pitch=0) {
      if(!playerFits(map,x,0,z))return false;
      Object.assign(player,{x,z,y:0,yaw,pitch,crouch:0});
      moveX=moveZ=dy=xKick=yKick=stepDist=0;grounded=true;return true;
    }
    window.__ember={
      layout:()=>({bounds:map.bounds,blocks:map.blocks,spawns:map.spawnPoints}),
      comfortViews:()=>({spawn:{...map.spawnPoints[0],y:eyeHeight(0)},lane:match.shots.lane,facade:match.shots.facade}),
      mirror:enabled=>{mirrorEnabled=Boolean(enabled);},
      // Review only: change the two inlay shaders, not scene lighting or time.
      artGlow:enabled=>{vm.artGlow(enabled);sniperVM.artGlow(enabled);models.pistol.artGlow?.(enabled);},
      artActors:()=>bots.actors.map(a=>({id:a.id,pose:a.model.artPose()})),
      artEquipment:()=>({...equipment.snapshot(),selected:weapon,inspection:Boolean(inspection),
        composited:(mode==='playing'&&!inspection&&!scoped())||Boolean(inspection?.weapon),pose:view().artPose()}),
      step:(count=1)=>{
        if(!stepped||!Number.isInteger(count)||count<0||count>1200)throw new Error('需要固定步进验收模式 (0–1200 tick)');
        for(let i=0;i<count;i++)tick(1/120,1/120);
        render();
      },
      snapshot:()=>!match?{mode,ready,district}:({mode,ready:ready&&!materialReady,scannedMaterials:map.materialPilot?.active??false,district,seq,cameraY:camera.position.y,cameraAngles:[camera.rotation.x,camera.rotation.y,camera.rotation.z],x:player.x,y:player.y,z:player.z,yaw:player.yaw,pitch:player.pitch,hp:player.hp,weapon,primary,scoped:scoped(),equipFor,ammo,reserve,reloadFor,respawnFor,
        crouched:player.crouch>0,grounded,sprinting:sprint,kills:player.kills,deaths:player.deaths,time:duration,fps,quality,fov:camera.fov,photo:inspection?.hold===true,viewport:[surface.width,surface.height],
        map:map.stat,stats,renderReference,spawnCount:map.spawnPoints.length,actors:bots.actors.map(({x,z,hp,alive,kills,deaths})=>({x,z,hp,alive,kills,deaths}))}),
      inspect:(name,weapon=false)=>{inspection=name?{...match.shots[name],weapon}:null;if(inspection&&weapon)view().update(.05,{raise:1});},
      lookAt:(cam,weapon=false)=>{inspection=cam?{x:cam.x,y:cam.y??1.52,z:cam.z,yaw:cam.yaw??0,pitch:cam.pitch??0,fov:cam.fov??65,weapon}:null;},
      // Fixed-step combat evidence uses the real solo loop, never startInput or DOM events.
      sidearmFrame:({style,frames,aimed=false,fire=false,reload=false,run=false})=>{
        if(!stepped||mode!=='start'||!Number.isInteger(frames)||frames<1||frames>240)throw new Error('需要固定步进展示模式');
        if(style){
          resetRound();freezeBots=true;
          const lane=match.shots.lane;
          placePlayer(lane.x,lane.z,lane.yaw,lane.pitch);
          models.pistol.setStyles({pistol:style,hand:style});
          equip('pistol');
        }
        aimMouse=aimed;fireTap=trigger=fire;
        if(reload&&!beginReload())throw new Error('换弹未开始');
        if(run){keys.add(ui.settings.bindings.forward);keys.add(ui.settings.bindings.sprint);}
        for(let i=0;i<frames;i++){
          elapsed+=1/120;simulation(1/120,1/120);
        }
        keys.clear();trigger=false;
        inspection={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:camera.rotation.y,
          pitch:camera.rotation.x,fov:camera.fov,weapon:true,hold:true};
        render();
        return {weapon,ammo,reserve,aim,sprint,reloadFor,phase:equipment.snapshot().phase,...view().artPose()};
      },
      demoSniperTrail:(style='luminous')=>{
        const fwd=new T.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
        const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion);
        const up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion);
        const from=camera.position.clone().addScaledVector(right,.14).addScaledVector(up,-.09).addScaledVector(fwd,.65);
        const hitWall=map.impact(camera.position,fwd,65);
        const to=camera.position.clone().addScaledVector(fwd,hitWall?hitWall.distance:45);
        fx.spawnSniperTrail?.(from,to,style);
      },
      demoKillBadge:(spec)=>ui.showKillBadge(spec),
      recordShot:()=>{
        const p=match.shots.lane;
        if(!placePlayer(p.x,p.z,p.yaw,p.pitch-.035))return false;
        inspection=null;frameOnFire=true;return true;
      },
      freeze:(value)=>{freezeBots=value;},
      place:placePlayer,
      target:(x,z,yaw,index=0,stride=0)=>{
        if(map.blocked(x,z,.32))return false;
        const a=bots.actors[index];Object.assign(a,{x,z,y:0,vx:0,vz:0,alive:true,hp:100,shield:0,shotIn:.52,think:0,deadFor:0,aim:1,yaw:yaw??Math.atan2(player.x-x,player.z-z)});
        a.model.root.visible=true;a.model.root.position.set(x,0,z);a.model.root.rotation.y=a.yaw;a.model.collapse(null,0);
        a.model.pose({stride,gait:stride?.8:0,aim:1,pitch:0,recoil:0,flashTime:0,idle:0});a.model.skull.getWorldPosition(a.skull);
        if(sun&&config.shadow>0)sun.shadow.needsUpdate=true;return true;
      },
      expire:(s=.1)=>{duration=s;},
      unlock:()=>document.exitPointerLock(),
      gpu:()=>gpuName(),
    };
  }
  if(bench)window.__emberBench={start:(...args)=>bench.start(...args),collect:()=>bench.collect(),quality:value=>changeQuality(value),
    ready:()=>ready&&!materialReady,get turnDone(){return bench.turn?.done;},get district(){return district;}};
  if(benchMode&&navigator.webdriver===true&&query.has('switchprobe')){
    window.__emberSwitch={memory:()=>({...renderer.info.memory})};
  }

  // Legacy 2-room session event wiring (Start-LAN.cmd / npm run lan / verify-lan-smooth).
  if(legacy){
    if(session.room.phase==='lobby'){returnToLan();return;}
    session.onRoomChange(room=>{
      if(room.phase==='results'&&session.latest?.over){
        const result=session.latest;
        if(lanFrame!==result){lanFrame=result;applyLanState(result);lanEvents();}
        finish();
      }
      if(room.phase==='lobby'){
        lanShotTimeline.reset();
        if(lanReturning||mode!=='results'){returnToLan();return;}
        ui.screen('results',{rows:rankRows(),kills:player.kills,deaths:player.deaths,message:typeof t==='function'?t('main.hostBackToLobby'):'房主已回到等待区。点击「返回联机房间」加入下一局。'});
      }
      if(room.phase==='playing'&&room.matchId!==bootRoom.matchId){
        lanShotTimeline.reset();
        returnToLan();
      }
    });
    function disconnected(){
      lanShotTimeline.reset();
      audio.stopActions();
      audio.ui('error');
      clearKillFinishers();
      mode='error';inputsOff();cancelEntry();
      if(document.pointerLockElement===surface)document.exitPointerLock();
      ui.screen('error',{message:typeof t==='function'?t('main.hostDisconnected'):'与房主的连接已断开。可返回联机房间重试。'});
    }
    session.onDisconnect(disconnected);
    if(session.connected===false){disconnected();return;}
    if(session.latest){lanFrame=session.latest;applyLanState(lanFrame);}
  }

  // Subscribe to Desktop LAN status changes synchronously at boot!
  if(desktop?.lan){
    desktop.lan.onChange(st=>{
      lanStatus=st;
      ui.setLobbyState({lanStatus});
    });
    refreshDesktopLanInfo();
  }

  let countPrograms;
  async function prepareMatch(initial=false,cache){
    const {shots,ao}=match;
    if(materialReady)await materialReady;
    if(cache&&cache!==activeCache)return;
    if(verifyMode&&query.has('art')){
      const {createArtProbe}=await import('./art-probe.js');
      window.__ember.art=createArtProbe({scene,camera,renderer,map,getView:()=>view(),getActors:()=>bots.actors,render});
    }
    placed(shots.vista,true);
    render();
    if(measureFrames)menuMs=performance.now()-loadingStarted;
    if(initial)audio.prepare();
    await ui.warmHud({player,enemies:remote?.actors??bots?.actors??[],map:match.radar});
    if(mode==='error')return;
    const peers=session?.single ? [...(session.room?.players??[]),
      ...Array.from({length:session.room?.botCount??0},(_,i)=>({kind:'bot',appearance:i%6}))] : session?.latest?.players;
    const remotePool=remote?.prime(peers??[],session?.id,scene);
    warmScene=createSceneWarmup(()=>mode,()=>config,async({worldDisplay,offscreen},allowed)=>{
      const normalMaterial=worldDisplay?null:ao.normalMaterial;
      if(remotePool&&!remotePool.parent)scene.add(remotePool);
      try{
        await precompileScene(renderer,scene,camera,{display:worldDisplay,offscreen,models:modelList,allowed});
        if(allowed())warmCombatRendering(renderer,scene,camera,[...fx.warmupMeshes,...((remote??bots)?.flashMeshes??[])],
          modelList,{display:true,hdr:offscreen,normalMaterial,world:true,worldDisplay});
        if(!session&&allowed())modelList=[];
      }catch(error){
        console.error(error);
        cancelEntry();mode='error';
        if(document.pointerLockElement===surface)document.exitPointerLock();
        ui.screen('error',{message:typeof t==='function'?t('main.warmFailed'):'画面预热失败，请刷新页面后重试。'});
      }finally{remotePool?.removeFromParent();}
    });
    await warmScene.request();
    if(cache&&cache!==activeCache)return;
    if(mode==='error')return;
    render();
    if(measureFrames)loadMs=performance.now()-loadingStarted;
    countPrograms=measureFrames?createProgramCounter(renderer.info.programs):null;
    ready=true;
    document.documentElement.dataset.emberReady='1';
    if(session?.single){then=performance.now();return;}
    if(session?.latest?.over){lanEvents();finish();}
    else ui.screen('start',session?{message:t('main.syncedInProgress')}:{});
    then=performance.now();
  }

  if(guestMode){
    audio.prepare();
    const guestSession=connectLanSession({
      ...(initialAndroidServerUrl?{serverUrl:initialAndroidServerUrl}:{}),
      owner:false,
      single:true,
      video:initialAndroidServerUrl?false:'auto',
      primary,
    });
    attachUnifiedSession(guestSession);
  }else if(session?.single){
    audio.prepare();
    await mountMatch({withBots:false});
    if(renderer)changeQuality(ui.settings.quality);
    else resize();
    await prepareMatch(true);
    attachUnifiedSession(session);
    prewarmLanDistrict(district);
  }else{
    await prepareMatch(true);
    if(initialDesktopGuestUrl&&desktop){
      lobbyMode='lan';
      lanTab='join';
      if(match){match.detachBots();bots=null;fx?.reset();}
      ui.setLobbyState({mode:'lan',lanTab:'join',dgInvite:initialDesktopGuestUrl});
    }
  }

  requestAnimationFrame(frame);
}

async function start() {
  if(query.has('layoutAudit')){
    return bootLayoutAudit({district:defaultDistrict});
  }
  const desktop=window.emberDesktop??null;
  if(parity){
    if(query.get('lan')==='1'){
      const session=await openDesktopRoomSession({owner:parity.owner,map:defaultDistrict,primary:loadPrimary()});
      return boot({district:session.room?.map??defaultDistrict,session,capabilities:{mode:'desktop',hasDesktop:true},hostParity:true});
    }
    return boot({capabilities:{mode:'web-only',hasDesktop:false}});
  }
  if(desktop){
    const serverParam=query.get('server');
    return boot({
      district:defaultDistrict,
      capabilities:{mode:'desktop',hasDesktop:true},
      initialDesktopGuestUrl:serverParam||null,
    });
  }
  const androidLan=androidServer(location);
  if(androidLan){
    return boot({
      district:defaultDistrict,
      guestMode:true,
      capabilities:{mode:'browser-guest',hasDesktop:false},
      initialAndroidServerUrl:androidLan.href,
    });
  }
  // Browser / non-desktop capability probe (skip for explicit local ?verify / ?bench runs or offline Android WebView).
  const isLocalGate=import.meta.env.DEV&&(query.has('verify')||query.has('bench'));
  const isOfflineAndroid=Boolean(window.emberAndroid?.isAndroid?.());
  const roomMode=(isLocalGate||isOfflineAndroid)?null:await probeBackendMode();
  if(roomMode==='desktop'){
    // Zero-WebGL Jackbox Browser Guest mode!
    return boot({
      district:defaultDistrict,
      guestMode:true,
      capabilities:{mode:'browser-guest',hasDesktop:false},
    });
  }
  if(roomMode==='legacy'){
    if(query.get('lan')==='1'){
      const {openLanLobby}=await import('./lan-client.js');
      const session=await openLanLobby(root,{district:defaultDistrict,primary:loadPrimary()});
      return boot({district:session.room?.map??defaultDistrict,session,capabilities:{mode:'legacy',hasDesktop:false}});
    }
    return boot({district:defaultDistrict,capabilities:{mode:'legacy',hasDesktop:false}});
  }
  // Pure web / Vite dev / static hosting: never crash into a dead WS!
  let bootNotice='';
  if(query.get('lan')==='1'){
    const url=new URL(location.href);
    url.searchParams.delete('lan');
    history.replaceState(history.state,'',url);
    bootNotice=t('main.bootNoLan');
  }
  return boot({district:defaultDistrict,capabilities:{mode:'web-only',hasDesktop:false},bootNotice});
}

start().catch(error=>{
  console.error(error);
  root.replaceChildren();
  const lan=query.get('lan')==='1';
  createUI(root,{district:bootDistrict,lan,onLobby:returnToLan}).screen('error',{message:t('main.mapInitBootError')});
});
