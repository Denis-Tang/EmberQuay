import {parseArgs} from 'node:util';
import {gateMaps} from './gate-maps.mjs';

export function gateArgs({options, legacyBoth, ...config} = {}) {
  const {values, positionals, tokens} = parseArgs({...config, tokens:true,
    options:{...options, map:{type:'string'}, maps:{type:'string'}}});
  const seen = new Set();
  for (const token of tokens) if (token.kind === 'option') {
    const name = token.name === 'map' ? 'maps' : token.name;
    if (seen.has(name)) throw Error('repeated argument: --'+name);
    seen.add(name);
  }
  const selected = legacyBoth && values.map === 'both' ? 'harbor,cyber' : values.maps ?? values.map;
  return {values, positionals, maps:gateMaps(selected)};
}

export function trials2k(maps) {
  const plan=[];
  for (let trial=1;trial<=3;trial++) for (const map of maps)
    for (const reference of trial%2 ? [true,false] : [false,true]) plan.push({map,trial,reference});
  return plan;
}

export const misses2k = frames => frames.filter(s=>!s.reference && (s.fps<120 || s.p95Ms>1000/120));

export const expectedSpeed=5.35, speedTolerance=.05;
export const percent=(a,b)=>100*Math.abs(a-b)/b;
export function speedPass(player,ai) {
  return percent(player.speed,expectedSpeed)<=100*speedTolerance && player.maxHeadingDeviationDeg<=2 &&
    ai.speedSegments.length>=3 && ai.speedSegments.every(s=>s.differencePercent<=100*speedTolerance) && !ai.collisions.length;
}

export const entered = p => Boolean(p && !p.staged && p.shield===0);

export function latencySummary(samples, thresholdMs) {
  const p95 = key => samples.map(sample=>sample[key]).sort((a,b)=>a-b)[Math.ceil(.95*samples.length)-1];
  const networkP95Ms=p95('networkMs'), visibleRadarP95Ms=p95('visibleRadarMs');
  return {count:samples.length, networkP95Ms, visibleRadarP95Ms, pass:samples.length>=30 && visibleRadarP95Ms<=thresholdMs};
}

export function crouchSummary(candidates, errors) {
  const recorded = candidates.filter(c=>c.status==='recorded');
  const status = errors.length || !recorded.length ? 'blocked' : recorded.length<candidates.length ? 'partial' : 'recorded';
  return {status, recorded:recorded.length, maxHorizontalError:recorded.length ? Math.max(...recorded.map(c=>c.horizontalError)) : null,
    poseReachedViewBlocked:candidates.filter(c=>c.status==='pose-reached-view-blocked').length,
    missingIds:candidates.filter(c=>c.status!=='recorded').map(c=>c.id)};
}
