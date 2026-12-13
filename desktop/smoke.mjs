// Hidden self-test for the packaged app (or `electron . --smoke` in a checkout).
// Never shows or focuses a window, uses a throwaway profile, refuses pointer lock,
// and exits with 0 only if every check passed. Output: DIR/smoke.json + screenshots.
import { app, BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { APP_ORIGIN } from './paths.mjs';
import { DISTRICT_IDS, districtInfo } from '../src/districts.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(contents, expression, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await contents.executeJavaScript(expression).catch(() => null);
    if (value) return value;
    if (Date.now() > deadline) {
      const state = await contents.executeJavaScript(`new Promise(done => {
        const t = setTimeout(() => done({ raf: false }), 1500);
        requestAnimationFrame(() => { clearTimeout(t); done({ raf: true }); });
      }).then(r => ({ ...r, url: location.href, screen: document.querySelector('.eq-ui')?.dataset.screen ?? null,
        canvas: Boolean(document.querySelector('canvas')), hidden: document.hidden, visibility: document.visibilityState,
        scripts: [...document.scripts].map(s => s.src || 'inline'), html: document.documentElement.outerHTML.slice(0, 400) }))
        .then(async r => ({ ...r, fetched: await Promise.all(r.scripts.filter(s => s !== 'inline').map(src => fetch(src)
          .then(res => src + ' ' + res.status + ' ' + res.headers.get('content-type')).catch(e => src + ' ' + e.message))) }))`).catch(err => ({ error: err.message }));
      throw new Error(`timed out waiting for ${label}: ${JSON.stringify(state)}`);
    }
    await delay(250);
  }
}

/** Mean and spread of the captured pixels: a black or single-colour frame means nothing rendered. */
function imageStats(image) {
  const { width, height } = image.getSize();
  const bitmap = image.toBitmap();
  let sum = 0, sumSq = 0, n = 0;
  for (let i = 0; i < bitmap.length; i += 4 * 97) {
    const lum = (bitmap[i] + bitmap[i + 1] + bitmap[i + 2]) / 3;
    sum += lum; sumSq += lum * lum; n++;
  }
  const mean = sum / n;
  return { width, height, mean: Math.round(mean), spread: Math.round(Math.sqrt(sumSq / n - mean * mean)) };
}

function secondInstanceExitCode(userData) {
  // A second launch against the same profile must lose the lock and exit with code 3.
  const argv = [...(app.isPackaged ? [] : [app.getAppPath()]), '--smoke-second', '--smoke-user-data', userData];
  return new Promise(resolve => {
    const child = spawn(process.execPath, argv, { stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => { child.kill(); resolve('timeout'); }, 20_000);
    child.on('exit', code => { clearTimeout(timer); resolve(code); });
  });
}

// Observe server acknowledgements inside our own offscreen documents. Never capture join credentials.
async function roomPage(win, url) {
  const wc = win.webContents;
  wc.debugger.attach();
  await wc.debugger.sendCommand('Page.enable');
  await wc.debugger.sendCommand('Emulation.setAutomationOverride', { enabled: true });
  await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.trace = { boot: crypto.randomUUID(), loads: [], locks: 0, webgl: 0 };
    const senders = new Set();
    window.RTCPeerConnection = class extends RTCPeerConnection {
      addTransceiver(...args) {
        const tx=super.addTransceiver(...args);
        senders.add(tx.sender);
        return tx;
      }
    };
    trace.videoRates = async () => {
      const rates=[];
      for(const sender of senders){
        if(sender.track?.readyState!=='live')continue;
        const stats=await sender.getStats();
        for(const r of stats.values())if(r.type==='outbound-rtp')rates.push({
          codec:stats.get(r.codecId)?.mimeType,encoder:r.encoderImplementation,
          width:r.frameWidth, height:r.frameHeight, mbps:sender.getParameters().encodings[0].maxBitrate/1e6,
          input:stats.get(r.mediaSourceId)?.framesPerSecond,output:r.framesPerSecond,
          ms:Math.round(1000*r.totalEncodeTime/r.framesEncoded),limit:r.qualityLimitationReason,
        });
      }
      return rates;
    };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (/webgl/.test(type)) trace.webgl++;
      return getContext.call(this, type, ...args);
    };
    Element.prototype.requestPointerLock = () => { trace.locks++; throw Error('unexpected pointer lock'); };
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', event => {
          const m = JSON.parse(event.data);
          if (m.type === 'joined') trace.issued = Boolean(m.friendKey);
          if (m.type === 'video' && m.kind === 'look') trace.turnMatch = m.matchId;
          if (m.type === 'room') {
            trace.room = m;
            if (m.phase === 'loading') trace.loads.push(m.matchId);
          }
          if (m.type === 'state') {
            trace.tick = m.tick;
            trace.match = m.matchId;
            trace.guestActive = m.players.some(p => p.name === 'Guest' && !p.staged);
          }
        });
      }
    };
  ` });
  await win.loadURL(url);
  const run = expression => wc.executeJavaScript(expression, true);
  const wait = (expression, label) => waitFor(wc, expression, 45000, label);
  const click = id => run(`(() => {
    const b = [...document.querySelectorAll('[data-testid="${id}"]')].find(node => node.getClientRects().length);
    if (!b?.getClientRects().length || b.disabled || b.closest('[inert]')) throw Error('unavailable: ${id}');
    b.click();
  })()`);
  const playing = (map, count) => wait(`trace.room?.phase === 'playing' && trace.room.map === '${map}' &&
    trace.match === trace.room.matchId && trace.room.players.length === ${count} && trace.room.players.every(p => p.ready) &&
    document.documentElement.dataset.emberReady === '1' && document.querySelector('.eq-ui').dataset.district === '${map}' &&
    document.querySelector('[data-testid="start"]').getClientRects().length &&
    !document.querySelector('[data-testid="start"]').closest('[inert]') && trace.match`, map + ' playing');
  return { run, wait, click, playing, capture: () => wc.capturePage(), boot: await run('trace.boot') };
}

async function exerciseRoom(win, options, out, lan, report, check) {
  win.webContents.setFrameRate(60);
  const host = await roomPage(win, APP_ORIGIN + '/?map=cyber&lanprobe');
  await host.wait("document.documentElement.dataset.emberReady === '1'", 'desktop ready');
  await host.click('lan-entry');
  const owner = await host.wait("trace.room?.phase === 'menu' && trace.room.hostId", 'private host menu');
  check('desktop defaults to private', !lan.status().hosting && lan.activity().friends === 0);
  await host.click('lan-back');
  await host.wait("document.documentElement.dataset.emberReady === '1' && !document.querySelector('.eq-lan')", 'local menu');
  await host.run('trace.room = null');
  await host.click('lan-entry');
  const returned = await host.wait("trace.room?.phase === 'menu' && trace.room.hostId", 'existing host menu');
  check('solo menu round trip preserves owner and document', owner === returned && host.boot === await host.run('trace.boot'));
  await host.run("document.querySelector('[data-testid=room-password]').value = 'smoke-only'");
  await host.click('room-set-password');
  await host.wait("trace.room.passwordRequired", 'password enabled');
  check('host sets password', await host.run("!document.querySelector('[data-testid=room-password]').value"));
  await host.click('lan-map-harbor');
  await host.wait("trace.room.map === 'harbor'", 'host map selection');
  await host.click('lan-start');
  const first = await host.playing('harbor', 1);
  check('private loading before layout and play', await host.run('trace.loads.includes(trace.match)'));
  const escape = () => host.run("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Escape'}))");
  await host.run('window.__emberLanProbe.enter()');
  await host.wait("document.querySelector('.eq-ui').dataset.screen === 'playing'", 'host controls');
  await escape();
  await host.wait("trace.room.paused && document.querySelector('.eq-ui').dataset.screen === 'pause'", 'solo pause');
  const stopped = await host.run('trace.tick');
  await delay(500);
  check('solo Esc freezes simulation', stopped === await host.run('trace.tick') && lan.activity().friends === 0, { tick: stopped });
  await host.click('resume');
  await host.wait(`!trace.room.paused && trace.tick > ${stopped}`, 'simulation resumed');
  check('solo resume advances simulation', await host.run('trace.tick') > stopped);
  const { invite } = await host.run("emberDesktop.lan.host('127.0.0.1')");
  const guests = [];
  async function guestPage(partition) {
    // The first guest must be able to play even when WebGL is unavailable.
    // The other two guests exercise recovery to local 3D rendering.
    const guest = new BrowserWindow({...options,webPreferences:{...options.webPreferences,
      ...(partition ? {partition} : {webgl:false})}});
    if (partition) guest.webContents.session.setPermissionRequestHandler((_wc,_name,reply)=>reply(false));
    guest.webContents.on('paint',event=>event.texture?.release());
    guests.push(guest);
    guest.webContents.setFrameRate(60);
    guest.webContents.on('console-message', (_e, ...rest) => {
      const d = typeof rest[0] === 'object' ? rest[0] : { level: rest[0], message: rest[1] };
      if (d.level === 'error' || d.level === 3) report.pageErrors.push('[friend] ' + d.message);
    });
    await guest.loadURL('about:blank');
    if (guests.length===1) check('first guest has no WebGL 2', await guest.webContents.executeJavaScript(
      "!document.createElement('canvas').getContext('webgl2')"));
    const page = await roomPage(guest, invite + '&lanprobe');
    await page.wait("document.querySelector('.eq-lan')?.dataset.rooms === 'ready'", 'invitation');
    check('friend skips directory and has no IPC', await page.run(`!window.emberDesktop &&
      !document.querySelector('.eq-lan-rooms').getClientRects().length &&
      document.querySelector('#eq-lan-name').getClientRects().length > 0`));
    return page;
  }
  try {
    const friend = await guestPage();
    const password = "document.querySelector('[data-testid=lan-password]')";
    const appearance = "document.querySelector('[data-testid=lan-appearance]')";
    await friend.run(`document.querySelector('#eq-lan-name').value = 'Guest';
      ${appearance}.value = '3'; ${password}.value = 'wrong'`);
    await friend.click('lan-join');
    await friend.wait("document.querySelector('.eq-lan-error').innerText.includes('密码错误')", 'bad password rejected');
    check('wrong password cannot occupy a seat', !lan.activity().friends && await friend.run('!trace.room'));
    for (let i = 0; i < 2; i++) {
      await friend.run(`${password}.value = 'wrong'`);
      await friend.click('lan-join');
      await friend.wait("document.querySelector('.eq-lan-error').innerText.includes('密码错误')", 'repeated failure');
    }
    check('backoff shows remaining wait and blocks submit', await friend.run(
      "document.querySelector('.eq-lan-error').innerText.includes('1 秒') && document.querySelector('[data-testid=lan-join]').disabled"));
    await friend.wait("!document.querySelector('[data-testid=lan-join]').disabled", 'backoff expired');
    await friend.run(`${password}.value = 'smoke-only'`);
    await friend.click('lan-join');
    check('mid-match friend layout accepted', await friend.playing('harbor', 2) === first);
    check('first admission issues profile and applies appearance', await friend.run(
      "trace.issued && trace.room.players.some(p => p.name === 'Guest' && p.appearance === 3)"));
    await host.wait("trace.room.players.length === 2", 'friend online');
    const duplicate = await guestPage();
    check('second tab prefills saved friend profile', await duplicate.run(
      `document.querySelector('#eq-lan-name').value === 'Guest' && ${appearance}.value === '3' && !${password}.value`));
    await duplicate.run(`${password}.value = 'smoke-only'`);
    await duplicate.click('lan-join');
    await duplicate.wait("document.querySelector('.eq-lan-error').innerText.includes('已在线')", 'duplicate refused');
    check('duplicate tab preserves first seat', lan.activity().friends === 1 && await duplicate.run('!trace.room'));
    const streamEntry = `document.querySelector('video.game-canvas')?.readyState >= 2 &&
      document.querySelector('.eq-menu-message').innerText.includes('房主渲染') &&
      !document.querySelector('[data-testid=start]').closest('[inert]') &&
      document.querySelector('[data-testid=start]').getClientRects().length > 0`;
    await friend.wait(streamEntry,'visible video entry after first frame');
    await friend.run('window.__emberLanProbe.enter()');
    await host.wait('trace.guestActive', 'authoritative friend activation');
    const decoded = `document.querySelector('video.game-canvas')?.getVideoPlaybackQuality().totalVideoFrames`;
    await friend.wait(`(${decoded} > 12) || trace.webgl`, 'host video');
    const received = await friend.run(`({width:document.querySelector('video.game-canvas')?.videoWidth,
      frames:${decoded},webgl:trace.webgl})`);
    check('friend decodes live host video without WebGL', received.frames > 12 && received.width > 0 &&
      received.webgl === 0 && await friend.run('trace.boot') === friend.boot, received);
    await escape();
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'pause'", 'personal menu');
    const before = await host.run('trace.tick');
    await delay(500);
    const after = await host.run('trace.tick');
    check('multiplayer Esc keeps simulation running', after > before && await host.run('!trace.room.paused'), { before, after });
    await host.click('room-change');
    await host.click('lan-map-ridge');
    await delay(300);
    check('map change waits for confirmation', await host.run('trace.room.map === "harbor" && trace.room.phase === "playing"'));
    await host.click('room-confirm');
    const [next, followed] = await Promise.all([host.playing('ridge', 2), friend.playing('ridge', 2)]);
    check('both layouts accepted for new match', next !== first && next === followed);
    await friend.wait(`${decoded} > 6 && document.querySelector('video.game-canvas').readyState >= 2`, 'video after map change');
    for (const p of [host, friend]) {
      check('same document followed loading and playing', p.boot === await p.run('trace.boot') &&
        await p.run('trace.loads.includes(trace.match) && trace.locks === 0'));
    }
    await friend.run(`document.querySelector('#eq-lan-name').value = ''; ${appearance}.value = '1';
      document.querySelector('[data-eq-panel="start"] [data-eq-action="lobby"]').click()`);
    await friend.wait("document.querySelector('#eq-lan-name').getClientRects().length && !document.querySelector('[data-testid=lan-join]').disabled", 'join after leaving');
    await host.wait("trace.room.players.length === 1", 'friend seat released');
    check('explicit leave in place', !lan.activity().friends && friend.boot === await friend.run('trace.boot'));
    check('same page restores nickname and appearance but clears password', await friend.run(
      `document.querySelector('#eq-lan-name').value === 'Guest' && ${appearance}.value === '3' &&
        !${password}.value && ${password}.getClientRects().length > 0`));
    await friend.run(`${password}.value = 'smoke-only'`);
    await host.run('window.__emberLanProbe.enter()');
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'playing'", 'host controls on second map');
    await escape();
    await host.wait("trace.room.paused", 'pause before rejoin');
    await friend.click('lan-join');
    await friend.wait(`trace.room.paused && trace.room.players.length === 2 && trace.room.players.every(p => p.ready) &&
      document.querySelector('.eq-lan-status').innerText.includes('房主已暂停')`, 'paused friend waiting');
    await host.click('resume');
    await friend.wait("!trace.room.paused", 'rejoined friend unpaused');
    check('paused join resumes on same map', await friend.playing('ridge', 2) === next);
    check('rejoin uses existing profile', await friend.run("trace.issued === false && trace.room.players.some(p => p.name === 'Guest' && p.appearance === 3)"));
    await escape();
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'pause'", 'personal menu after rejoin');
    check('invite stays enabled across maps', await host.run(`document.querySelector('#eq-lan-invite').value === ${JSON.stringify(invite)}`));
    await host.click('room-change');
    check('host menu shows friend totals and kick', await host.run(`[...document.querySelectorAll('[data-testid=lan-player-list] li')].some(
      li => li.getClientRects().length && li.innerText.includes('Guest') && /1 局.*0 淘汰.*[0-9]+ 阵亡.*0 胜/.test(li.innerText) &&
        li.querySelector('button')?.innerText === '移出')`));
    await host.click('room-clear-password');
    await host.wait("trace.room.passwordRequired === false", 'password cleared');
    await host.run("document.querySelector('[data-testid=lan-player-list] li button').click()");
    await friend.wait("document.querySelector('.eq-lan').dataset.connection === 'closed'", 'individual kick');
    check('individual kick releases only the friend seat', !lan.activity().friends && await host.run('trace.room.players.length === 1'));
    await friend.click('lan-retry');
    await friend.wait("!document.querySelector('[data-testid=lan-join]').disabled", 'reconnect after kick');
    check('cleared password no longer requested', await friend.run(`${password}.hidden`));
    await friend.click('lan-join');
    check('kick retains profile and match', await friend.playing('ridge', 2) === next && await friend.run('trace.issued === false') &&
      await host.run("trace.room.players.some(p => p.name === 'Guest' && p.stats.games === 1)"));
    // Measure the host separately. These four offscreen pages share the same GPU.
    const hostFrameLimit=144;
    win.webContents.setFrameRate(hostFrameLimit);
    await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',
      {width:2560,height:1440,deviceScaleFactor:1,mobile:false});
    await host.run(`(()=>{
      const q=document.querySelector('#eq-quality');
      q.value='high';q.dispatchEvent(new Event('change'));
    })()`);
    const leaveGuest=async p=>{
      await p.run('document.querySelector(\'[data-eq-panel="start"] [data-eq-action="lobby"]\').click()');
      await p.wait('!!document.querySelector("#eq-lan-name")?.getClientRects().length', 'seat left');
    };
    const hostSample=()=>host.run(`(async()=>{
      const c=document.querySelector('canvas.game-canvas');
      const frames=__emberLanProbe.frames().filter(f=>f.t>performance.timeOrigin+performance.now()-3200);
      const gaps=frames.slice(1).map((f,i)=>f.t-frames[i].t).sort((a,b)=>a-b);
      const cpu=frames.map(f=>f.renderMs).sort((a,b)=>a-b);
      return {size:[c.width,c.height],fps:Math.round(1000*gaps.length/(frames.at(-1).t-frames[0].t)),
        p95:gaps[Math.floor(.95*gaps.length)],renderP95:cpu[Math.floor(.95*cpu.length)],video:await trace.videoRates()};
    })()`);
    await leaveGuest(friend);
    await host.wait('trace.room.players.length===1','measure private room');
    await host.click('lan-map-arcade');
    await host.click('room-confirm');
    await host.playing('arcade',1);
    await host.run('__emberLanProbe.enter()');
    const viewers = [];
    const video = "document.querySelector('video.game-canvas')";
    const samples = () => Promise.all(viewers.map(p=>p.run(`(()=>{
      const q=${video}.getVideoPlaybackQuality();
      return {at:performance.now(),frames:q.totalVideoFrames-q.droppedVideoFrames,total:q.totalVideoFrames,
        height:${video}.videoHeight, hud:document.querySelector('.eq-fps').textContent,
        webgl:trace.webgl,locks:trace.locks};
    })()`)));
    const rates=(start,end,key)=>end.map((s,i)=>Math.round((s[key]-start[i][key])*10000/(s.at-start[i].at))/10);
    // Only the last leg of latency. These two timestamps share the receiver's
    // clock, unlike the estimated capture time from a different machine.
    const playbackDelay=()=>friend.run(`new Promise(resolve=>{
      const v=${video}, delays=[];
      let id;
      function sample(_, {receiveTime,expectedDisplayTime}) {
        if(Number.isFinite(receiveTime))delays.push(expectedDisplayTime-receiveTime);
        id=v.requestVideoFrameCallback(sample);
      }
      __emberLanProbe.turn(.9);
      id=v.requestVideoFrameCallback(sample);
      setTimeout(()=>{
        __emberLanProbe.turn(0);
        v.cancelVideoFrameCallback(id);
        delays.sort((a,b)=>a-b);
        const ms=q=>Math.round(delays[Math.floor(delays.length*q)]);
        resolve({frames:delays.length,medianMs:ms(.5),p95Ms:ms(.95)});
      },4000);
    })`);
    for (const name of ['Guest','ArcTwo','ArcThree']) {
      const start=await samples();
      const playback=viewers.length===1 ? await playbackDelay() : await delay(4000);
      const end=await samples(), hostLoad=await hostSample();
      check('room render sample',hostLoad.fps>0,{guests:viewers.length,hostLoad,fps:rates(start,end,'frames'),total:rates(start,end,'total')});
      if (viewers.length===1) {
        const {height,hud}=end[0];
        check('owner receives live camera turns',await host.run('trace.turnMatch===trace.match'));
        check('guest receive-to-display median below two 60 Hz frames',
          playback.frames>=12 && playback.medianMs<2000/60,playback);
        check('first guest receives full HD and reports the decoded size', height>=1080 && hud.includes(height+'p'),
          {height,hud});
      }
      const peer = name==='Guest'?friend:await guestPage(name);
      await peer.run(`document.querySelector('#eq-lan-name').value = '${name}'`);
      await peer.click('lan-join');
      await peer.playing('arcade',viewers.length+2);
      await peer.wait(streamEntry,'visible video entry on the market');
      await peer.run('__emberLanProbe.enter()');
      await peer.wait(`${decoded} >= 12`,'camera live');
      viewers.push(peer);
    }
    for (const [i,p] of viewers.entries()) await p.run(`__emberLanProbe.turn(${(i-1)*.8});
      __emberLanProbe.hold(['forward','fire'])`);
    await Promise.all(viewers.map(p=>p.wait(`${video}?.videoHeight > 0 && ${decoded} >= 16`,'full room video')));
    const start = await samples();
    const firstTick = await host.run('trace.tick');
    const at = performance.now();
    await delay(7000);
    const end = await samples();
    for (const p of viewers) {
      await p.run('__emberLanProbe.hold([])');
      check('streaming guest controls continue through live actions', await p.run(`(()=>{
        const f=__emberLanProbe.frames();
        return f.some(row=>row.predictedShots>0) && f.at(-1).t>f[0].t+3500;
      })()`));
    }
    const tickRate = (await host.run('trace.tick')-firstTick)*1000/(performance.now()-at);
    const fps = rates(start,end,'frames'),hostLoad=await hostSample();
    const pixels = await Promise.all(viewers.map(p=>p.run(`(()=>{
      const c=document.createElement('canvas');
      c.width=32;c.height=18;
      const ctx=c.getContext('2d');
      ctx.drawImage(${video},0,0,32,18);
      return [...ctx.getImageData(0,0,32,18).data];
    })()`)));
    const differences = pixels.map((a,i)=>Math.round(a.reduce((sum,v,j)=>sum+Math.abs(v-pixels[(i+1)%3][j]),0)/a.length));
    check('three distinct live guest cameras, zero guest WebGL', lan.activity().friends===3 &&
      end.every(s=>!s.webgl&&!s.locks) && fps.every(f=>f>0) && differences.every(d=>d>2),
      {fps,heights:end.map(s=>s.height),total:rates(start,end,'total'),differences,tickRate,hostFrameLimit,hostLoad});
    writeFileSync(join(out,'guest-arcade.png'),(await friend.capture()).toPNG());
    const last = viewers[2];
    await last.run(`${video}.dispatchEvent(new Event('error'))`);
    await last.wait(`!${video} && trace.webgl && trace.match && document.documentElement.dataset.emberReady==='1'`,'local fallback');
    check('video failure resumes same match on fast local rendering', await last.run(`document.querySelector('#eq-quality').value==='fast' &&
      trace.boot===${JSON.stringify(last.boot)} && trace.match===${JSON.stringify(await host.run('trace.match'))} && trace.locks===0`) &&
      lan.activity().friends===3 && Boolean(await last.run('__emberLanProbe.enter()')));
    await host.wait('trace.room.players.filter(p=>p.video).length===2','one camera stopped');
    const manual=viewers[1];
    await manual.run(`const quality=document.querySelector('#eq-quality');
      quality.value='fast';quality.dispatchEvent(new Event('change'))`);
    await manual.wait(`!${video} && trace.webgl && document.documentElement.dataset.emberReady==='1'`,'manual local rendering');
    await host.wait('trace.room.players.filter(p=>p.video).length===1','manual camera stopped');
    const priorFrames = await friend.run(decoded);
    await friend.wait(`${decoded} >= ${priorFrames+12}`,'remaining camera keeps playing');
    check('manual local rendering keeps all seats and other streams', lan.activity().friends===3 &&
      await friend.run('!trace.webgl') && manual.boot===await manual.run('trace.boot'));
    for (const p of viewers.slice(1)) await leaveGuest(p);
    await host.wait('trace.room.players.length===2','two remaining seats');
    await win.webContents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
    win.webContents.setFrameRate(60);
    await escape();
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'pause'",'full-room menu');
    await host.click('room-allow');
    await host.wait("!document.querySelector('[data-testid=room-allow]').checked", 'invites off');
    const denied = await guestPage();
    check('closed room denies new guest', await denied.run("document.querySelector('[data-testid=lan-join]').disabled && !trace.room"));
    check('new friend receives closed from server', await denied.run(`new Promise(resolve => {
      const socket = new WebSocket('ws://' + location.host + '/ws');
      socket.onopen = () => socket.send(JSON.stringify({ type: 'join', name: 'Late', protocol: ${LAN_INPUT_PROTOCOL} }));
      socket.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === 'rooms') return;
        socket.close();
        resolve(m.type === 'error' && m.code === 'closed');
      };
    })`));
    const tick = await friend.run('trace.tick');
    await friend.wait(`trace.tick > ${tick}`, 'existing friend still connected');
    check('closing invites preserves friend', !lan.status().hosting && lan.activity().friends === 1);
    await host.click('room-disconnect');
    await friend.wait("document.querySelector('#eq-lan-name').getClientRects().length && document.querySelector('.eq-lan').dataset.connection === 'closed'", 'friend back to join');
    check('disconnect returns friend in place', lan.activity().friends === 0 && friend.boot === await friend.run('trace.boot'));
    for (const p of [host, friend, duplicate, denied]) check('room page never attempted lock', await p.run('trace.locks === 0'));
  } finally {
    for (const guest of guests) guest.destroy();
  }
  await host.click('room-allow');
  const dialogOpen = await waitFor(win.webContents, `document.querySelector('.eq-desktop-dialog')?.open ? document.querySelectorAll('.eq-desktop-nics label, .eq-desktop-nics p').length : 0`,
    10_000, 'LAN dialog').catch(() => 0);
  await delay(300);
  writeFileSync(join(out, 'lan-dialog.png'), (await win.webContents.capturePage()).toPNG());
  const dialogBox = await win.webContents.executeJavaScript(`(() => { const d = document.querySelector('.eq-desktop-dialog');
    const r = d.getBoundingClientRect(), cs = getComputedStyle(d), hit = document.elementFromPoint(r.x + r.width / 2, r.y + 40);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: cs.display,
      visibility: cs.visibility, opacity: cs.opacity, hitInside: Boolean(hit && d.contains(hit)), hit: hit && (hit.tagName + '.' + hit.className),
      modal: d.matches(':modal'), pointerEvents: cs.pointerEvents, position: cs.position, zIndex: cs.zIndex,
      parent: (() => { const p = getComputedStyle(d.parentElement); return { pe: p.pointerEvents, transform: p.transform, filter: p.filter, contain: p.contain, opacity: p.opacity, visibility: p.visibility }; })() }; })()`);
  check('desktop NIC dialog opens from the room', dialogOpen > 0 && dialogBox.hitInside && dialogBox.w > 200, { rows: dialogOpen, ...dialogBox });
}

export async function runSmoke({ args, log, lan, updater, windowOptions, pointerLockRequests, registerMain }) {
  const out = args.out ?? join(app.getPath('userData'), 'smoke');
  mkdirSync(out, { recursive: true });
  const report = { version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    packaged: app.isPackaged, userData: app.getPath('userData'), log: log.file, startedAt: new Date().toISOString(),
    checks: [], pageErrors: [] };
  const check = (name, ok, detail = {}) => {
    report.checks.push({ name, ok: Boolean(ok), ...detail });
    log.info(`[smoke] ${ok ? 'PASS' : 'FAIL'} ${name} ${JSON.stringify(detail)}`);
  };
  // Offscreen rendering: the page draws into memory and no on-screen window ever exists.
  // (A plain hidden window answered DOM queries correctly but captured stale frames.)
  const options = windowOptions({ width: 1280, height: 720, show: false, focusable: false, skipTaskbar: true });
  // Normal gameplay does not read back four entire windows on every paint.
  // Release the shared GPU surface immediately. Only capturePage takes a copy.
  options.webPreferences = { ...options.webPreferences, offscreen: {useSharedTexture:true} };
  const win = new BrowserWindow(options);
  win.webContents.on('paint',event=>event.texture?.release());
  registerMain(win);
  win.webContents.setFrameRate(30);
  win.webContents.on('console-message', (_e, ...rest) => {
    const detail = typeof rest[0] === 'object' ? rest[0] : { level: rest[0], message: rest[1] };
    if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(detail.message);
  });

  try {
    if (args.smokeUpdate) {
      // Update path: check the feed, wait for the download, then install silently without relaunching.
      await updater.check();
      const deadline = Date.now() + 180_000;
      // Stop waiting as soon as the feed answers: an error, or "already the latest version".
      while (!updater.ready() && Date.now() < deadline && !['error', 'current'].includes(updater.status().state)) await delay(500);
      const status = updater.status();
      check('update downloaded', updater.ready(), status);
      report.finishedAt = new Date().toISOString();
      writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2));
      if (!updater.ready()) return 1;
      updater.install({ relaunch: false });
      return 0;
    }

    // The packaged app includes src/ but not scripts/. Exercise each lazy scene
    // chunk from the web bundle, even if an earlier map failed to initialize.
    for (const map of DISTRICT_IDS) {
      const started = Date.now();
      const name = `${map} renders the menu scene`;
      try {
        await win.loadURL(`${APP_ORIGIN}/?map=${map}`);
        const ready = await waitFor(win.webContents, `document.documentElement.dataset.emberReady === '1' ||
          (document.querySelector('.eq-ui')?.dataset.screen === 'error' && 'error')`, 90_000, `${map} ready`);
        if (ready === 'error') throw new Error(`${map} scene initialization failed`);
      } catch (err) {
        check(name, false, { error: err.message, ms: Date.now() - started });
        continue;
      }
      await delay(1500);
      const image = await win.webContents.capturePage();
      writeFileSync(join(out, `menu-${map}.png`), image.toPNG());
      const stats = imageStats(image);
      const selected = await win.webContents.executeJavaScript(`document.querySelector('.eq-ui')?.dataset.district`);
      check(name, selected === map && stats.spread > 12 && stats.width > 0,
        { selected, ...stats, ms: Date.now() - started });
    }
    const gpu = await win.webContents.executeJavaScript(`(() => { const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); return gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null; })()`);
    report.gpu = gpu;
    check('hardware WebGL 2', gpu && !/SwiftShader|llvmpipe|Basic Render|WARP/i.test(gpu), { gpu });
    // 3D Armory popup: open via the real in-game anchor link (same path as exiting a match -> 3D showcase),
    // verify the child window opens, renders non-blank 3D pixels, reuses a single instance, and closes cleanly on "返回游戏".
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.eq-desktop-dialog')?.close?.();
      const link = document.querySelector('a[href*="armory.html"]');
      if (!link) throw new Error('armory link missing');
      link.click();
    })()`);
    let armoryWin = null;
    for (let i = 0; i < 40; i++) {
      armoryWin = BrowserWindow.getAllWindows().find(w => w !== win && !w.isDestroyed());
      if (armoryWin) break;
      await delay(150);
    }
    if (!armoryWin) {
      check('3D armory popup opens and renders', false, { reason: 'child window did not open' });
    } else {
      armoryWin.webContents.on('console-message', (_e, ...rest) => {
        const detail = typeof rest[0] === 'object' ? rest[0] : { level: rest[0], message: rest[1] };
        if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(`[armory] ${detail.message}`);
      });
      await waitFor(armoryWin.webContents, `document.documentElement.dataset.armoryReady === '1'`, 45_000, 'armory ready');
      await delay(800);
      const armoryImg = await armoryWin.webContents.capturePage();
      writeFileSync(join(out, 'armory.png'), armoryImg.toPNG());
      const armoryStats = imageStats(armoryImg);
      // Clicking the armory link a second time must reuse the single instance rather than spawning duplicates.
      await win.webContents.executeJavaScript(`document.querySelector('a[href*="armory.html"]')?.click()`);
      await delay(250);
      const winCountAfterSecondClick = BrowserWindow.getAllWindows().length;
      check('3D armory popup opens, renders, and stays single-instance',
        armoryStats.spread > 10 && armoryStats.width > 0 && winCountAfterSecondClick === 2,
        { ...armoryStats, windows: winCountAfterSecondClick });
      await armoryWin.webContents.executeJavaScript(`document.querySelector('.armory-back-link')?.click()`);
      let closedCleanly = false;
      for (let i = 0; i < 30; i++) {
        if (armoryWin.isDestroyed() || BrowserWindow.getAllWindows().length === 1) { closedCleanly = true; break; }
        await delay(100);
      }
      if (!armoryWin.isDestroyed()) armoryWin.destroy();
      check('3D armory back link closes popup cleanly', closedCleanly, { remainingWindows: BrowserWindow.getAllWindows().length });
    }

    // With a fixed --smoke-user-data profile, a run after an update reads the previous run's version:
    // that is the evidence that localStorage settings survive updates.
    const stored = await win.webContents.executeJavaScript(`(() => { const previous = localStorage.getItem('ember-quay.smoke-version');
      localStorage.setItem('ember-quay.smoke-version', ${JSON.stringify(app.getVersion())}); return { origin: location.origin, previous }; })()`);
    report.previousRunVersion = stored.previous;
    check('pages load from the stable app origin', stored.origin === APP_ORIGIN, stored);

    // Loopback is always "trustworthy", so also prove a private-IPv4 ws:// is not blocked as mixed
    // content. A blocked socket throws SecurityError synchronously; nothing listens at this address.
    const mixed = await win.webContents.executeJavaScript(`(() => { try { const s = new WebSocket('ws://10.255.255.1:9/ws'); s.close(); return 'allowed'; }
      catch (e) { return e.name; } })()`);
    check('private-network ws:// allowed from app://', mixed === 'allowed', { result: mixed });

    // One guest connection checks app:// transport and selection across all lobby buttons.
    const room = await lan.start('127.0.0.1', 0);
    const preferred = DISTRICT_IDS.at(-1);
    await win.loadURL(`${APP_ORIGIN}/?lan=1&map=${preferred}&server=${encodeURIComponent(room.url)}`);
    const lobby = await waitFor(win.webContents,
      `(() => { const p = document.querySelector('[data-testid="lan-rooms"]')?.closest('section');
        return p && p.dataset.connection === 'open' && p.dataset.rooms === 'ready' ? document.querySelector('[data-testid="lan-invite"]').value : null; })()`,
      30_000, 'LAN lobby connected').catch(err => { check('LAN lobby connects', false, { error: err.message }); return null; });
    if (lobby) {
      writeFileSync(join(out, 'lan-lobby.png'), (await win.webContents.capturePage()).toPNG());
      check('LAN lobby connects from app:// to the hosted room', lobby === `${room.url}/?lan=1`, { invite: lobby });
      const maps = await win.webContents.executeJavaScript(`[...document.querySelectorAll('.eq-lan-maps button')].map(b =>
        ({ id: b.dataset.testid, name: b.textContent.trim(), selected: b.getAttribute('aria-pressed') === 'true', disabled: b.disabled }))`);
      check('LAN lobby offers all maps and preserves the menu choice', maps.length === DISTRICT_IDS.length &&
        DISTRICT_IDS.every((id, i) => maps[i].id === `lan-map-${id}` && maps[i].name === districtInfo(id).name &&
          !maps[i].disabled && maps[i].selected === (id === preferred)), { maps });
    }
    const health = await fetch(`${room.url}/healthz`).then(r => r.json()).catch(err => ({ error: err.message }));
    check('hosted room answers /healthz', health?.ok === true, health);
    await lan.stop();
    await Promise.race([exerciseRoom(win, options, out, lan, report, check),
      delay(140_000).then(() => { throw Error('room smoke timed out'); })]);

    check('second launch defers to the running instance', (await secondInstanceExitCode(app.getPath('userData'))) === 3);
    check('no pointer-lock request', pointerLockRequests.count === 0, { requests: pointerLockRequests.count });
    check('no page errors', report.pageErrors.length === 0, { errors: report.pageErrors.slice(0, 5) });
  } catch (err) {
    check('smoke run completed', false, { error: err.message });
  } finally {
    for (const page of BrowserWindow.getAllWindows()) page.destroy();
  }
  report.finishedAt = new Date().toISOString();
  report.ok = report.checks.every(c => c.ok);
  writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2));
  return report.ok ? 0 : 1;
}
