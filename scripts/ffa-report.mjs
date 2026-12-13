import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {summarize,mean} from './ffa-stats.mjs';
import {cellSize,walk,peak,motion} from './ffa-space.mjs';

const fmt=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
const pct=(a,b)=>b ? fmt(100*a/b)+'%' : '—';
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const row=(values,tag='td')=>'<tr>'+values.map(x=>'<'+tag+'>'+escape(x)+'</'+tag+'>').join('')+'</tr>';
const table=(headers,body)=>'<div class="scroll"><table><thead>'+row(headers,'th')+'</thead><tbody>'+body.map(r=>row(r)).join('')+'</tbody></table></div>';

function plot(world,cells,key,title,color) {
  const {minX,minZ,maxX,maxZ}=world.bounds;
  const rect=(x,z,w,d,style)=>'<rect x="'+x+'" y="'+z+'" width="'+w+'" height="'+d+'" '+style+'/>';
  const max=Math.max(...cells.map(c=>c[key]??0));
  const tiles=cells.map(c=>{
    const value=c[key]??0;
    const x=c.column*cellSize,z=c.line*cellSize;
    return '<g><title>起点 ('+x+', '+z+') · '+escape(title)+' '+fmt(value*(key==='required'?1:100))+'%</title>'+
      rect(x,z,cellSize,cellSize,'fill="'+color+'" opacity="'+fmt(max?value/max:0,3)+'" stroke="#fff" stroke-width=".09"')+'</g>';
  });
  const walls=world.blocks.filter(b=>b.bottom<1.76).map(b=>rect(b.minX,b.minZ,b.maxX-b.minX,b.maxZ-b.minZ,
    'fill="#243738" fill-opacity=".13" stroke="#243738" stroke-opacity=".6" stroke-width=".1" pointer-events="none"'));
  return '<figure><figcaption>'+title+' · 峰值 '+fmt(max*(key==='required'?1:100))+'%</figcaption>'+
    '<svg role="img" aria-label="'+title+'" viewBox="'+[minX,minZ,maxX-minX,maxZ-minZ].join(' ')+'">'+
    tiles.join('')+walls.join('')+'</svg></figure>';
}

const style=`
body{font:15px/1.7 "Segoe UI","Microsoft YaHei",sans-serif;margin:0 auto;padding:32px 4%;max-width:1152px;color:#1b3338;background:#faf9f5}
h1{font-size:clamp(25px,4vw,40px);margin:8px 0}h2{font-size:24px;margin:0}h3{font-size:17px}
header,section{padding:22px 0;border-bottom:1px solid #ccd8d6}p{max-width:960px}
nav{display:flex;gap:1.5em;flex-wrap:wrap}a{color:#006c62;text-underline-offset:4px}
small,figcaption{color:#4a6669;font-size:14px}.scroll{overflow:auto}table{border-collapse:collapse;min-width:100%;white-space:nowrap}
th,td{text-align:right;padding:7px 12px;font-variant-numeric:tabular-nums;border-bottom:1px solid #dce4e1}
td:first-child,th:first-child{text-align:left}th{background:#e5eee9}tbody tr:hover{background:#fff0d7}
aside{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:22px;margin:16px 0}figure{margin:0}svg{width:100%;background:#f0f1ed}
@media print{section{break-before:page}nav{display:none}body{font-size:10px;padding:0}aside{grid-template-columns:repeat(3,1fr)}td,th{padding:4px}.scroll{overflow:visible}}
`;

function page(results,stats,differences,regions,links) {
  const names=new Map(results.map(r=>[r.id,r.name]));
  const body=[];
  const rounds=stats.reduce((s,r)=>s+r.games,0),checks=results.reduce((s,r)=>s+r.validation.length,0);
  body.push('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>余烬港 · 个人竞技地图模型</title><style>'+style+'</style><body>');
  body.push('<header id="top"><small>EMBER QUAY　/　个人竞技　·　'+results.length+' 个布局　·　'+rounds+' 局对照　·　'+checks+' 局独立复核</small><h1>地图结构怎样影响对局节奏</h1>');
  body.push('<nav>'+results.map(r=>'<a href="#'+escape(r.id)+'">'+escape(r.name)+'</a>').join('')+'</nav></header>');
  body.push('<p>以 7R 为常用参照。脚本占用一个玩家席位，另有 6 个联机 AI。下表按局等权，节奏为全场每分钟淘汰数。重生只统计有完整三秒观察期的样本。</p>');
  body.push(table(['布局','节奏','三秒内再阵亡 %','三秒无接触 %','跨区折返 %','地面等效秒','可达高台片区','视觉额外遮挡 %'],results.map(r=>{
    const s=stats.find(a=>a.id===r.id && a.scenario==='7R'),v=r.vision[0];
    return [r.name,fmt(s.tempo),fmt(s.dead3),fmt(s.quiet3),fmt(s.returns),fmt(mean(r.routes.map(q=>q.meanWalk))),r.space.reached,fmt(v.visualOnly*100/v.open)];
  })));
  body.push('<p>高台片区按真实跳跃、落地、刹停和返程测试。地面等效秒按八邻域最短路径与 '+walk+' 单位/秒的平地步行速度换算。平地跳跃采样峰值为 '+fmt(peak,3)+'。额外遮挡仅指碰撞畅通但有不透明网格穿越站姿视线。</p>');
  body.push('<h3>角色、移动和视场</h3><p>从静止保持对应姿态直行，记录前半秒位移与两秒时的稳态速度。投影倍率比较相同画布、相同深度的画面高度。圆框直径按画面短边计。</p>');
  body.push(table(['状态','身高','眼高','稳态速度','前半秒位移','垂直视场','投影倍率','圆框直径'],motion.map(m=>
    [m.state,fmt(m.height),fmt(m.eye,3),fmt(m.speed),fmt(m.firstHalf,3),m.fov+'°',fmt(m.ratio,3)+'×',m.circle===null?'—':pct(m.circle,1)])));
  body.push('<h3>怎样读对局分组</h3><p>3AI、6AI 为原生 AI。7R 和 7S 各含一个脚本席位，分别采用游戏的步枪和狙击配置。10R 为四个步枪脚本，10M 各半。7Run 只允许巡游时疾跑。7Wide 把 7S 的脚本感知放宽为普通视场并取消圆框裁剪。脚本行为不代表真人，模拟没有网络延迟。</p>');
  body.push('<p>跨区折返统计连续三个稳定区域呈 A → B → A 的比例。三秒无接触指持续存活且眼高线段始终被实体隔开。静止窗指同一条生命中连续十秒总路程不足一单位且未开火。无完整窗口的局在对应比例中留空，仍计入节奏。</p>');
  body.push('<p>区域使用基于存活时长，路过和停留均有贡献。TV 是空间分布的总变差距离，越小表示越接近模拟停留分布。实际联机 AI 的巡游目标依赖出生点，拟合结果只适用于本次行为模型。</p>');
  body.push('<h3>留一张地图检验 · 7R</h3><p>用其他已选正式地图估计权重 w，按 (1−w) × 面积占比 + w × 出生点可达性预测每格停留比例。可达性按步行时间指数衰减，时间尺度为一秒。灰盒不参与拟合。缺少训练地图时显示空值。</p>');
  body.push(table(['布局','权重 w','面积 TV','介数 TV','面积与介数 TV','面积与可达性 TV'],stats.filter(r=>r.scenario==='7R').map(r=>
    [names.get(r.id),fmt(r.arrivalWeight,3),fmt(r.areaTV,3),fmt(r.flowTV,3),fmt(r.flowHeldTV,3),fmt(r.arrivalHeldTV,3)])));
  body.push('<h3>新随机种子复核</h3><p>保持拟合权重不变。在每组 12 局新轨迹上逐局计算误差，再取平均。上表比较多局汇总的空间分布，误差量级会不同。</p>');
  body.push(table(['布局','组别','逐局面积 TV','逐局预测 TV','优于面积的局数'],stats.filter(r=>r.checkArea!==null).map(r=>
    [names.get(r.id),r.scenario,fmt(r.checkArea,3),fmt(r.checkPrediction,3),r.checkWins===null?'—':r.checkWins+' / 12'])));
  body.push('<p>每个配对差取后者减前者，方括号为按同种子整局配对重采样 5,000 次的 95% 百分位区间。节奏以次/分计，比例差用百分点。区间只描述模拟随机性。</p>');
  for (const r of results) {
    const id=r.id, s=r.space, group=stats.filter(g=>g.id===id);
    body.push('<section id="'+escape(id)+'"><small>'+escape(s.version)+'　·　<a href="#top">目录</a></small><h2>'+escape(r.name)+'</h2>');
    body.push('<p>地面采样间距 '+s.gridStep+'，可站立点 '+s.ground+' 个，估算面积 '+fmt(s.area,1)+' 平方单位，出生点 '+s.spawns+' 个。实测能站稳的高台片区 '+s.reached+' 个，其中多次转换才到达 '+s.multi+' 个，已证实可返回 '+s.returnable+' 个。</p>');
    const tile=regions.filter(a=>a.id===id && a.scenario==='7R');
    body.push('<aside>'+plot(r.world,tile,'flow','介数占比','#006c77')+plot(r.world,tile,'required','最短路必须经过','#ad5b24')+
      (tile[0].predicted===null?'':plot(r.world,tile,'predicted','7R 预测占比','#534d98'))+plot(r.world,tile,'dwell','7R 存活时长占比','#534d98')+'</aside>');
    body.push('<small>每格 '+cellSize+' × '+cellSize+'，深色为高值，各图按自身峰值着色。灰色为碰撞体投影。介数平分等长路径，必须经过比例排除格内端点。悬停可查格子左上角的 X、Z 坐标与数值。</small>');
    body.push('<h3>替代路线需要多绕多久</h3><p>按每次抽样移除介数总和最高的一格。只计格外起终点。变长指仍可通行，超时比例另计入断开。起点为被移除格子的左上角，偏移 0 与上图对齐。窄缝可能落在网格之间，重要改动应固定起终点并缩小采样间距复核。</p>'+
      table(['种子','偏移','起点 X, Z','点对数','断开 %','变长 %','多于 0.5 秒 %','多于 1 秒 %','多于 2 秒 %'],r.routes.map(q=>
        [q.seed,q.offset,q.minX+', '+q.minZ,q.pairs,fmt(q.lost),fmt(q.longer),fmt(q.over05),fmt(q.over1),fmt(q.over2)])));
    body.push('<h3>视觉与碰撞</h3>'+table(['姿态','碰撞畅通','额外遮挡','比例','最常见材质','该材质次数','碰撞阻挡但网格无阻挡'],r.vision.map(v=>
      [v.crouch?'蹲姿':'站姿',v.open,v.visualOnly,pct(v.visualOnly,v.open),v.material||'—',v.count,v.solidOnly+' / '+v.closed])));
    body.push('<p>另取连续位置每姿态一万对，复核额外遮挡。仅在几何查询中排除上表首位材质，保留所有碰撞。'+r.vision.map(v=>
      (v.crouch?'蹲姿':'站姿')+'在 '+v.checkOpen+' 条畅通视线中，额外遮挡由 '+v.checkVisual+' 条变为 '+v.without+' 条。').join('')+'</p>');
    body.push('<h3>对局与区域使用</h3>'+table(['组别','局数','重生样本','节奏','再阵亡 %','无接触 %','折返 %','静止窗 %','出生均匀度 %','面积 TV','介数 TV'],group.map(g=>
      [g.scenario,g.games,g.windows,fmt(g.tempo),fmt(g.dead3),fmt(g.quiet3),fmt(g.returns),fmt(g.still10),fmt(g.spawnUse),fmt(g.areaTV,3),fmt(g.flowTV,3)])));
    const diff=differences.filter(d=>d.id===id);
    body.push('<h3>配对差与不确定性</h3>'+table(['比较顺序','节奏差','再阵亡差','无接触差'],diff.filter(d=>d.metric==='tempo').map(d=>{
      const label=d.baseline===id?d.from+' → '+d.to:names.get(d.baseline)+' → 本版 '+d.to;
      const interval=key=>{
        const v=diff.find(t=>t.baseline===d.baseline && t.from===d.from && t.to===d.to && t.metric===key);
        return v ? fmt(v.delta)+' ['+fmt(v.low)+', '+fmt(v.high)+']' : '—';
      };
      return [label,interval('tempo'),interval('dead3'),interval('quiet3')];
    })));
    body.push('</section>');
  }
  return body.join('\n')+'<h3>原始数据与计算结果</h3><nav>'+links+'</nav></body></html>';
}

export function writeReport(out,results) {
  const {stats,differences,regions,validation}=summarize(results);
  const tables={motion,space:results.map(r=>r.space),routes:results.flatMap(r=>r.routes),vision:results.flatMap(r=>r.vision),
    rounds:results.flatMap(r=>r.rounds),stats,differences,regions,validation};
  const encode=v=>v==null?'':typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v;
  const links=Object.entries(tables).map(([name,rows])=>{
    const header=Object.keys(rows[0]);
    const csv=[header.join(','),...rows.map(r=>header.map(k=>encode(r[k])).join(','))].join('\n');
    writeFileSync(join(out,name+'.csv'),csv+'\n');
    return '<a href="'+name+'.csv">'+name+'.csv</a>';
  });
  writeFileSync(join(out,'index.html'),page(results,stats,differences,regions,links.join(' ')));
  console.log('Report',join(out,'index.html'));
}
