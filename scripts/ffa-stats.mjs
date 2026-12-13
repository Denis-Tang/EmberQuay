import assert from 'node:assert/strict';
import {random} from '../src/world-kit.js';
import {scenarios} from './ffa-rounds.mjs';

export const mean=values=>values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
export const measures=['tempo','dead3','quiet3','instant','returns','still10','move','spawnUse','seatRate','seatAim','seatRun'];

// Minimize total variation of (1-w)*area + w*flow versus observed dwell.
// Each nonconstant term is |flow-area| times the distance to one breakpoint.
export function fitWeight(regions,field='flow') {
  const points=[];
  let total=0;
  for (const region of regions) {
    const {area,dwell}=region;
    const diff=region[field]-area;
    if (!diff) continue;
    const weight=Math.abs(diff);
    points.push({at:(dwell-area)/diff,weight});
    total+=weight;
  }
  if (!points.length) return null;
  points.sort((a,b)=>a.at-b.at);
  let mass=0;
  for (const p of points) {
    mass+=p.weight;
    if (mass>=total/2) return Math.max(0,Math.min(1,p.at));
  }
}

export function holdOut(stats,regions,trainingIds) {
  for (const row of stats) {
    const same=regions.filter(c=>c.scenario===row.scenario);
    const train=same.filter(c=>c.id!==row.id && trainingIds.has(c.id));
    const test=same.filter(c=>c.id===row.id);
    for (const field of ['flow','arrival','short','long']) {
      const w=fitWeight(train,field);
      row[field+'Weight']=w;
      let error=0;
      for (const c of test) {
        const prediction=w===null?null:(1-w)*c.area+w*c[field];
        if (field==='arrival') c.predicted=prediction;
        if (w!==null) error+=Math.abs(prediction-c.dwell)/2;
      }
      row[field+'HeldTV']=w===null?null:error;
    }
  }
}

// Half-L1 on the union of cells. A sliver of walkable terrain may be
// visited even when no grid point lands in it.
export function validate(samples,regions) {
  return samples.map(({row,observed})=>{
    const grid=regions.filter(c=>c.id===row.id && c.scenario===row.scenario);
    const keys=new Set(grid.map(c=>[c.column,c.line].join()));
    const outside=[...observed].reduce((s,[k,p])=>s+(keys.has(k)?0:p),0);
    const score=field=>{
      if (!grid.length || grid.some(c=>c[field]===null)) return null;
      const diff=grid.reduce((s,c)=>s+Math.abs(c[field]-(observed.get([c.column,c.line].join())??0)),0);
      return (diff+outside)/2;
    };
    return {...row,areaTV:score('area'),predictedTV:score('predicted')};
  });
}

// Equal-weight games. Pair before resampling, never treat lives or frames
// from the same game as independent replicates.
export function contrast(before,after,metric) {
  const ref=new Map(before.map(r=>[r.seed,r[metric]]));
  assert.equal(ref.size,before.length);
  assert.equal(new Set(after.map(r=>r.seed)).size,after.length);
  assert.equal(after.length,before.length);
  const delta=[];
  for (const row of after) {
    assert.ok(ref.has(row.seed));
    if (Number.isFinite(row[metric]) && Number.isFinite(ref.get(row.seed)))
      delta.push(row[metric]-ref.get(row.seed));
  }
  const n=delta.length;
  if (n<2) return {n,delta:mean(delta),low:null,high:null};
  const rng=random(9107),boot=[];
  for (let j=0;j<5000;j++) {
    let total=0;
    for (let i=0;i<n;i++) total+=delta[Math.floor(rng()*n)];
    boot.push(total/n);
  }
  boot.sort((a,b)=>a-b);
  return {n,delta:mean(delta),low:boot[124],high:boot[4874]};
}

export function summarize(results) {
  const stats=[],differences=[],regions=[];
  function compare(a,b,from,to) {
    const before=a.rounds.filter(r=>r.scenario===from),after=b.rounds.filter(r=>r.scenario===to);
    for (const metric of measures) {
      const change=contrast(before,after,metric);
      if (change.n) differences.push({baseline:a.id,id:b.id,from,to,metric,...change});
    }
  }
  for (const r of results) {
    const {id,rounds,cells,regions:partition}=r;
    const base=results.find(p=>p.id===r.baseline);
    for (const {name} of scenarios) {
      const samples=rounds.filter(g=>g.scenario===name);
      const row={id,scenario:name,games:samples.length,windows:samples.reduce((s,g)=>s+g.windows,0)};
      for (const key of measures) row[key]=mean(samples.map(g=>g[key]).filter(Number.isFinite));
      const actual=new Map(cells.filter(c=>c.scenario===name).map(c=>[[c.column,c.line].join(),c.share]));
      const map=new Map(partition.map(c=>[c.key,c]));
      const keys=new Set([...map.keys(),...actual.keys()]);
      const n=partition.reduce((s,c)=>s+c.points,0);
      let areaError=0,flowError=0;
      for (const key of keys) {
        const c=map.get(key), [column,line]=key.split(',').map(Number);
        const dwell=actual.get(key)??0,area=(c?.points??0)/n,flow=c?.share??0;
        regions.push({id,scenario:name,column,line,area,flow,required:c?.required??null,
          arrival:c?.arrival??0,short:c?.short??0,long:c?.long??0,dwell});
        areaError+=Math.abs(area-dwell);
        flowError+=Math.abs(flow-dwell);
      }
      assert.ok(Math.abs([...actual.values()].reduce((a,b)=>a+b,0)-1)<1e-7);
      row.areaTV=areaError/2;
      row.flowTV=flowError/2;
      stats.push(row);
      if (base) compare(base,r,name,name);
    }
    for (const [from,to] of [['7R','7S'],['7R','7Run'],['7S','7Wide'],['7R','10R'],['10R','10M']])
      compare(r,r,from,to);
  }
  holdOut(stats,regions,new Set(results.filter(r=>!r.createMap).map(r=>r.id)));
  const validation=validate(results.flatMap(r=>r.validation),regions);
  for (const row of stats) {
    const check=validation.filter(c=>c.id===row.id && c.scenario===row.scenario);
    row.checkArea=mean(check.map(r=>r.areaTV).filter(Number.isFinite));
    row.checkPrediction=mean(check.map(r=>r.predictedTV).filter(Number.isFinite));
    row.checkWins=Number.isFinite(row.checkPrediction) ? check.filter(g=>g.predictedTV<g.areaTV).length : null;
  }
  return {stats,differences,regions,validation};
}
