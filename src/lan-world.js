const horizontal = ['minX','maxX','minZ','maxZ'];
const box = [...horizontal,'bottom','top'];
const spawn = ['x','z','yaw'];

// Bump the revision if the layout schema or collision interpretation changes.
// Preserve placement order (raycast ties and spawn selection can depend on it).
// Quantization drops sub-microunit noise from engines' trig implementations;
// the collision methods still use the original unrounded coordinates.
export function layoutVersion({bounds,blocks,spawnPoints}) {
  const values = (item,keys) => keys.map(key => {
    const n = item[key];
    if(!Number.isFinite(n))throw new TypeError(`Non-finite LAN layout field: ${key}`);
    return Math.round(n*1e6);
  });
  const text = JSON.stringify([values(bounds,horizontal),blocks.map(b=>values(b,box)),spawnPoints.map(s=>values(s,spawn))]);
  let hash = 0xcbf29ce484222325n;
  for(let i=0;i<text.length;i++) hash=BigInt.asUintN(64,(hash^BigInt(text.charCodeAt(i)))*0x100000001b3n);
  return `eq-layout-v1-${hash.toString(16).padStart(16,'0')}`;
}
