// Render public/icon.svg into build/icon.png (512 px) and build/icon.ico (16–256 px, PNG-compressed
// entries) for the Windows executable, installer and shortcuts. Uses headless Chromium; no window.
// Run after changing the SVG and commit both files: packaging then needs no icon conversion step.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const svg = await readFile('public/icon.svg', 'utf8');

async function render(page, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

/** ICO container whose entries are PNG images (supported since Windows Vista). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, at); header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8); header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(i => i.png)]);
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await mkdir('build', { recursive: true });
  await writeFile('build/icon.png', await render(page, 512));
  const images = [];
  for (const size of ICO_SIZES) images.push({ size, png: await render(page, size) });
  await writeFile('build/icon.ico', ico(images));
  console.log(`build/icon.png, build/icon.ico (${ICO_SIZES.join(', ')} px)`);
} finally { await browser.close(); }
