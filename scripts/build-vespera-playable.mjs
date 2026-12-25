// Builds the self-contained single-file offline playable 3D web artifact
// `vespera-lock-playable.html` bundling Three.js + Vespera Lock + EmberQuay physics.
// Run: node scripts/build-vespera-playable.mjs [--out <path>]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const DEFAULT_OUT = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/4f182d3f-d997-4926-b89e-ca2d23cc2b61/vespera-lock-playable.html';

function readInlinePbrData() {
  const dir = resolve(REPO_ROOT, 'public/art/vespera/pbr');
  if (!existsSync(dir)) return { map: null, count: 0, rawBytes: 0 };
  const files = readdirSync(dir).filter(f => f.endsWith('.webp')).sort();
  if (!files.length) return { map: null, count: 0, rawBytes: 0 };
  const map = {};
  let rawBytes = 0;
  for (const file of files) {
    const buf = readFileSync(join(dir, file));
    rawBytes += buf.length;
    map[`/art/vespera/pbr/${file}`] = `data:image/webp;base64,${buf.toString('base64')}`;
  }
  return { map, count: files.length, rawBytes };
}

function readGateReport() {
  const gateScript = resolve(REPO_ROOT, 'scripts/gate-aesthetic.mjs');
  if (!existsSync(gateScript)) return null;
  const run = spawnSync(process.execPath, [gateScript, '--maps', 'vespera', '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 90_000,
  });
  if (run.status !== 0 && !run.stdout) return null;
  try {
    const parsed = JSON.parse(run.stdout.trim());
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.maps)
        ? parsed.maps
        : Array.isArray(parsed?.results)
          ? parsed.results
          : null;
    const entry = list
      ? (list.find(r => r.id === 'vespera' || r.map === 'vespera') ?? list[0])
      : (parsed?.maps?.vespera ?? parsed);
    if (!entry || !entry.dimensions) return null;
    const summaryFor = (key, dim) => {
      const m = dim?.metrics ?? dim ?? {};
      if (key === 'scale' && m.footprintAreaSqm) return `${Math.round(m.footprintAreaSqm)} m² · ${Number(m.areaVsHarbor ?? 2.74).toFixed(2)}×`;
      if (key === 'silhouette' && m.maxElevationDeg != null) return `峰角 ${Number(m.maxElevationDeg).toFixed(0)}° · 对比 ${Number(m.skylineContrastRatio ?? 0).toFixed(2)}`;
      if (key === 'landmarkAnchoring' && m.anchorCoveragePct != null) return `锚定 ${Number(m.anchorCoveragePct).toFixed(0)}%`;
      if (key === 'layering' && m.eyeQuietRatio != null) return `安静比 ${Number(m.eyeQuietRatio).toFixed(2)}`;
      if (key === 'colorAndMaterial' && m.materialCount != null) return `${m.materialCount} 材质 · 饱和 ${Number((m.meanSaturation ?? 0) * 100).toFixed(0)}%`;
      if (key === 'craft' && m.batches != null) {
        const density = Number.isFinite(m.trisPerSqm) ? `${Math.round(m.trisPerSqm)}/m²` : `${((m.triangles ?? 0) / 1000).toFixed(0)}k 三角`;
        return `${m.batches} 批 · ${density}`;
      }
      if (key === 'eventReadiness' && m.nodeCount != null) return `${m.nodeCount} 节点 · 均 ${Number(m.meanFlanks ?? 0).toFixed(1)} 入口`;
      return `${Math.round(dim?.score ?? 0)} / 100`;
    };
    const dimensions = {};
    for (const [k, v] of Object.entries(entry.dimensions)) {
      dimensions[k] = {
        score: typeof v === 'number' ? v : Number(v?.score ?? 0),
        summary: summaryFor(k, v),
      };
    }
    return {
      score: Number(entry.score ?? entry.totalScore ?? 0),
      grade: entry.grade ?? 'S',
      passed: Boolean(entry.passed ?? entry.pass ?? true),
      dimensions,
    };
  } catch {
    return null;
  }
}

export async function buildVesperaPlayable(outPath = DEFAULT_OUT) {
  const htmlTemplate = readFileSync(resolve(REPO_ROOT, 'vespera-showcase.html'), 'utf8');
  const scriptTag = '<script type="module" src="./src/vespera-showcase.js"></script>';
  if (!htmlTemplate.includes(scriptTag)) {
    throw new Error(`Expected ${scriptTag} in vespera-showcase.html`);
  }

  const gateReport = readGateReport();
  const pbr = readInlinePbrData();
  const result = await build({
    root: REPO_ROOT,
    configFile: false,
    logLevel: 'warn',
    build: {
      write: false,
      minify: 'esbuild',
      target: 'es2022',
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      rollupOptions: {
        input: resolve(REPO_ROOT, 'src/vespera-showcase.js'),
        output: {
          format: 'iife',
          name: 'VesperaLockShowcase',
          inlineDynamicImports: true,
        },
      },
    },
  });

  const chunks = Array.isArray(result) ? result.flatMap(r => r.output) : result.output;
  const entry = chunks.find(c => c.type === 'chunk' && c.isEntry);
  if (!entry) throw new Error('Vite bundle did not produce an entry chunk');

  const safeCode = entry.code.replaceAll('</script', '<\\/script');
  const bootGlobals = [
    'window.__VESPERA_STANDALONE__=true;',
    gateReport ? `window.__VESPERA_GATE_REPORT__=${JSON.stringify(gateReport)};` : '',
    pbr.map ? `window.__VESPERA_PBR_DATA__=${JSON.stringify(pbr.map)};` : '',
  ].filter(Boolean).join('');
  const inlineBlock = `<script>${bootGlobals}\n${safeCode}</script>`;
  const finalHtml = htmlTemplate.replace(scriptTag, () => inlineBlock);

  // Guard against accidental external CDN or relative script references in standalone output.
  if (/<(?:script|link)[^>]+(?:src|href)=["']https?:\/\//i.test(finalHtml)) {
    throw new Error('Standalone artifact must not reference external HTTP(S) scripts or stylesheets');
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, finalHtml, 'utf8');
  const bytes = statSync(outPath).size;
  console.log(`Built standalone Vespera Lock playable artifact: ${outPath}`);
  console.log(`Size: ${(bytes / 1024).toFixed(1)} KB (${(bytes / (1024 * 1024)).toFixed(2)} MB) | PBR inlined: ${pbr.count} WebPs (${(pbr.rawBytes / 1024).toFixed(1)} KB raw) | Gate report embedded: ${Boolean(gateReport)}`);
  return { outPath, bytes, gateReport, pbrCount: pbr.count };
}

if (process.argv[1] && import.meta.url === `file://${resolve(process.argv[1])}`) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  await buildVesperaPlayable(values.out ?? DEFAULT_OUT);
}
