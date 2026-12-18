import assert from 'node:assert/strict';
import test from 'node:test';
import {actorContrast, checkCyberArt, streetscape} from './cyber-art.mjs';

function good() {
  return ['arcade','cyber'].flatMap(map=>[
    {map,view:'arrival',metrics:{glare:.01,edges:.03,glow:.06,shadow:.48,...(map==='arcade'
      ? {pink:.12,blue:.10,'arc-stack':.05,'power-bus':.004,'skyway':.03}
      : {amber:.13,teal:.18,magenta:.02,'turbine':.08,'turbine-rim':.008,'tide-platform':.02})}},
    ...['near','mid','far'].map(view=>({map,view,metrics:{area:.62,headArea:.09,bodyContrast:.66,headContrast:.72}})),
  ]);
}

test('only Arc Undercity and Tideworks, each landmark and every target must pass independently',()=>{
  const rows=good();
  assert.deepEqual(checkCyberArt(rows),[]);
  for(const invalid of [rows.slice(1),[...rows,rows[2]],[...rows,{map:'harbor',view:'arrival'}]])
    assert.ok(checkCyberArt(invalid).length);
  for(const [i,key,value] of [[0,'arc-stack',0],[0,'power-bus',0],[0,'glare',.3],[0,'blue',0],
    [2,'bodyContrast',.1],[4,'turbine',0],[4,'amber',0],[4,'shadow',0],[0,'glow',.8],[4,'edges',NaN],[5,'area',0],[7,'headContrast',.1]]) {
    const bad=good();
    bad[i].metrics[key]=value;
    assert.ok(checkCyberArt(bad).some(s=>s.includes(key)),key);
  }
});

test('visible silhouette alone cannot pass for a low-contrast target or a head lost in the background',()=>{
  const w=40, h=32, mask=new Uint8Array(w*h*4), rgba=mask.slice(), empty=mask.slice();
  for(let y=14;y<26;y++) for(let x=17;x<23;x++) {
    const i=(y*w+x)*4;
    mask.set([4,1,0,255],i);
    if(y>=18) rgba.fill(120,i,i+3);
  }
  const stats=actorContrast(rgba,empty,mask,260,w,h,3.6);
  assert.ok(stats.bodyContrast>.5);
  assert.equal(stats.headContrast,0);
  assert.equal(actorContrast(rgba,rgba,mask,260,w,h,3.6).bodyContrast,0);
  assert.equal(actorContrast(rgba,empty,mask,4,w,h,3.6).area,0);
});

test('decorative light overhead and glare at head level are measured separately',()=>{
  const pixels=new Uint8Array(100*100*4);
  for(let i=0;i<4000;i++) pixels.set([225,64,146,255],4*i);
  assert.ok(streetscape('arcade',pixels,100,100).pink>.8);
  assert.equal(streetscape('cyber',pixels,100,100).glare,0);
  pixels.fill(255,44*400,64*400);
  assert.equal(streetscape('cyber',pixels,100,100).glare,1);
});
