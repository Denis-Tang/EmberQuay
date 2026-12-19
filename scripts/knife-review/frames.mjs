// Export deterministic 60 fps frames from the existing verify:visual page.
// Drawing the WebGL buffer and the stage backdrop together avoids recording
// desktop pixels or dropping frames when the GPU runs slower than real time.
import { mkdir, writeFile } from 'node:fs/promises';

export async function captureFrames(page, out) {
  const dir = out + '/frames';
  await mkdir(dir);
  await page.addStyleTag({ content: '#stage{width:1280px;height:800px}' });
  await page.waitForFunction(() => document.querySelector('canvas').width === 1280);
  await page.evaluate(async () => {
    const canvas = document.querySelector('canvas');
    const layer = () => Object.assign(document.createElement('canvas'), { width: 1280, height: 800 });
    const backdrop = layer(), color = backdrop.getContext('2d');
    const url = getComputedStyle(document.body).getPropertyValue('--harbor');
    color.fillStyle = '#687580';
    color.fillRect(0, 0, 1280, 800);
    if (url) {
      const image = new Image();
      image.src = url.trim().slice(4, -1).replace(/["']/g, '');
      await image.decode();
      color.filter = 'blur(2.4px) saturate(.78)';
      color.drawImage(image, -8, -5, 1296, 810);
    }
    const result = layer(), ctx = result.getContext('2d', { alpha: false });
    window.captureFrame = (clip, frame, step) => {
      if (clip === 'inspect' && frame === 288) window.review.inspect();
      window.review.seek(clip, frame);
      ctx.drawImage(backdrop, 0, 0);
      ctx.drawImage(canvas, 0, 0);
      ctx.font = '500 21px "Noto Sans CJK SC", sans-serif';
      const name = document.getElementById('clipName').textContent + (step === 1 ? '   /   0.5×' : '');
      ctx.fillStyle = '#101317df';
      ctx.beginPath();
      ctx.roundRect(32, 32, ctx.measureText(name).width + 64, 52, 11);
      ctx.fill();
      ctx.fillStyle = '#ff9356';
      ctx.beginPath();
      ctx.arc(55, 58, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(name, 72, 65);
      ctx.beginPath();
      ctx.arc(640, 400, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101317ad';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      return result.toDataURL('image/jpeg', .965).split(',')[1];
    };
  });
  let count = 0;
  for (const [clip, duration, step] of [
    ['draw', 84, 2], ['idle', 96, 2], ['slash', 138, 2], ['heavy', 120, 2], ['inspect', 360, 2],
    ['chain', 384, 1], ['heavy', 108, 1],
  ]) {
    if (clip === 'chain') await page.evaluate(() => {
      document.getElementById('hand').value = 'tactical';
      document.getElementById('knife').value = 'shadow';
      document.getElementById('hand').dispatchEvent(new Event('change'));
    });
    for (let frame = 0; frame < duration; frame += step) {
      const data = await page.evaluate(args => window.captureFrame(...args), [clip, frame, step]);
      await writeFile(dir + '/' + String(count++).padStart(4, '0') + '.jpg', Buffer.from(data, 'base64'));
    }
    console.log(`Captured ${clip}, ${count} frames so far`);
  }
  return { count, fps: 60, width: 1280, height: 800 };
}
