import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';
import { startLanServer } from '../server/index.mjs';
import { TICK_RATE } from '../server/lan-room.mjs';
import { createMatch } from '../server/match.mjs';
import { loadLanLayout } from '../src/lan-layout.js';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';

const { values } = parseArgs({ options:{ seconds:{ type:'string', default:'300' }, map:{ type:'string', default:'cyber' }, rooms:{ type:'string', default:'1' } } });
const seconds = Number(values.seconds);
const map = values.map;
const roomCount = Number(values.rooms);
if (!Number.isInteger(seconds) || seconds<1 || !['cyber','harbor'].includes(map) || ![1,2].includes(roomCount)) {
  throw Error('使用 --seconds <正整数> --map <cyber|harbor> --rooms <1|2>');
}
const events = monitorEventLoopDelay({ resolution:10 });
const costs = [];
const peers = [];
const lan = await startLanServer({ port:0, seconds:seconds+20, winScore:1000, makeMatch(world,options) {
  const match = createMatch(world,options);
  return { ...match, step(dt) {
    const start = performance.now();
    match.step(dt);
    costs.push(performance.now()-start);
  } };
} });

async function peer(index, roomId, selected) {
  const client = new WebSocket(lan.url.replace(/^http/,'ws')+'/ws',{origin:lan.url});
  const p = {client, id:null, room:null, state:null, roomId};
  peers.push(p);
  await new Promise((resolve,reject) => { client.once('open',resolve);client.once('error',reject); });
  client.on('message', bytes=>{
    const m = JSON.parse(bytes);
    if (m.type==='joined') p.id=m.id;
    if (m.type==='room') p.room=m;
    if (m.type==='state') p.state=m;
    if (m.type==='error') p.problem=m.message;
  });
  client.send(JSON.stringify({type:'join', protocol:LAN_INPUT_PROTOCOL, roomId, name:`Bench ${index+1}`, map:selected}));
  for(let i=0;i<200&&!p.id&&!p.problem;i++) await wait(20);
  assert.ok(p.id,p.problem??'join timed out');
  return p;
}

let inputs;
try {
  events.enable();
  await wait(seconds*1000);
  const idleEventLoopP95Ms = events.percentile(95)/1e6;
  events.disable();events.reset();
  const send = (p,msg) => p.client.send(JSON.stringify(msg));
  const maps = [map, map === 'cyber' ? 'harbor' : 'cyber'].slice(0, roomCount);
  const hosts = [];
  for (const [i, selected] of maps.entries()) {
    const roomId = String(i+1);
    const members = [];
    for (let seat=0;seat<4;seat++) members.push(await peer(seat, roomId, selected));
    const {layoutVersion} = await loadLanLayout(selected);
    for (const p of members) send(p,{type:'layout',map:selected,layoutVersion});
    const host = members[0];
    hosts.push(host);
    const allReady = () => host.room?.map===selected && host.room.players.length===4 && host.room.players.every(p=>p.ready);
    for(let j=0;j<200&&!allReady()&&!members.some(p=>p.problem);j++) await wait(20);
    assert.ok(allReady(),members.find(p=>p.problem)?.problem??'clients did not confirm the map');
  }
  for (const host of hosts) send(host,{type:'start'});
  for(let i=0;i<200&&!peers.every(p=>p.state);i++) await wait(20);
  const fullRound = p => p.state?.roomId===p.roomId && p.state.players.filter(a=>a.kind==='human').length===4 &&
    p.state.players.filter(a=>a.kind==='bot').length===6;
  assert.ok(peers.every(fullRound),'each arena must start with 4 humans and 6 bots');
  let seq = 0;
  const sampleStart = costs.length;
  const tickStart = hosts.map(host=>host.state.tick);
  const started = performance.now();
  events.enable();
  inputs = setInterval(()=>{
    seq++;
    for(const [i,p] of peers.entries())send(p,{type:'input',seq,active:true,weapon:'rifle',yaw:i*Math.PI/2+seq*.014,pitch:-.03,
      forward:seq%180<120,back:false,left:false,right:seq%180>=120,jump:seq%65===1,crouch:false,sprint:false,
      aim:seq%80<20,fire:seq%45<10,reload:seq%90===1});
  },50);
  await wait(seconds*1000);
  clearInterval(inputs);inputs=null;
  const elapsedMs = performance.now()-started;
  const samples = costs.slice(sampleStart).sort((a,b)=>a-b);
  const p95StepMs = samples[Math.ceil(.95*samples.length)-1];
  const ticks=hosts.map((host,i)=>host.state.tick-tickStart[i]);
  assert.ok(peers.every(p=>p.client.readyState===WebSocket.OPEN&&!p.problem), 'a load client disconnected or reported an error');
  assert.ok(seq>0&&ticks.every(n=>n>=elapsedMs*TICK_RATE/1000*5/6)&&peers.every(fullRound),
    `no sustained full-room progression: ${ticks} ticks / ${elapsedMs.toFixed(1)}ms, ${seq*peers.length} commands, P95 step ${p95StepMs?.toFixed(3)}ms`);
  assert.ok(p95StepMs<1000/(TICK_RATE*roomCount), `per-room step budget exceeded: ${p95StepMs}ms`);
  console.log(JSON.stringify({maps,seconds,rooms:roomCount,humans:peers.length,bots:6*roomCount,elapsedMs,commands:seq*peers.length,ticks,samples:samples.length,p95StepMs,
    idleEventLoopP95Ms,loadedEventLoopP95Ms:events.percentile(95)/1e6,node:process.version},null,2));
} finally {
  events.disable();clearInterval(inputs);
  for(const p of peers)p.client.terminate();
  await lan.close();
}
