import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Called only by verify:visual, with its headless, no-input, pointer-lock-blocked page.
export async function captureKnifeReview({ context, page, errors }, url, opt, report) {
  const shot = async (file, locator = page) => {
    await locator.screenshot({ path: opt.out + '/' + file, animations: 'disabled' });
    report.shots.push(file);
  };
  try {
    if (opt.stage) {
      await page.goto(url + '/?map=harbor&verify&stepped', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: 90000 });
      await page.addStyleTag({ content: '#app > :not(canvas){visibility:hidden!important}' });
      for (const view of ['lane', 'facade']) {
        await page.evaluate(name => {
          window.__ember.freeze(true);
          window.__ember.inspect(name, false);
          window.__ember.step(3);
        }, view);
        await shot(view + '.jpg', page.locator('canvas.game-canvas'));
      }
    } else {
      const target = url + '/knife-review.html';
      const body = await readFile(opt.knife);
      const requests = [];
      await page.route('**/*', route => {
        if (route.request().url() === target) return route.fulfill({ contentType: 'text/html', body });
        requests.push(route.request().url());
        return route.abort();
      });
      // Serve the exact release bytes, refusing even same-origin dependencies.
      await page.goto(target);
      if (errors.length) throw Error(errors.join(' | '));
      await page.waitForFunction(() => !!window.review, undefined, { timeout: 15000 });
      if (opt.frames) {
        const { captureFrames } = await import('./frames.mjs');
        report.metrics.frames = await captureFrames(page, opt.out);
      } else {
        await verifyControls(page, shot, report);
      }
      assert.deepEqual(requests, []);
      report.metrics.externalRequests = requests.length;
    }
    report.metrics.pointerLockAttempts = await page.evaluate(() => window.__pointerLockAttempts);
    assert.equal(report.metrics.pointerLockAttempts, 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function verifyControls(page, shot, report) {
  const stage = page.locator('#stage');
  const seek = (name, at) => page.evaluate(([clip, frame]) => window.review.seek(clip, frame), [name, at]);
  await shot('review.png');
  for (const [clip, frames] of Object.entries({
    idle: [0], inspect: [20, 32, 49, 63, 70, 82, 110, 134, 156, 220],
    slash: [4, 7, 11, 15, 20, 27, 34, 58, 66, 71, 76, 83],
    heavy: [7, 11, 16, 20, 24, 28, 32, 39, 46, 55, 60, 68],
    draw: [18, 30], chain: [252, 259, 264, 273],
  })) {
    for (const frame of frames) {
      await seek(clip, frame);
      await shot(clip + '-' + frame + '.png', stage);
    }
  }

  // Exercise the review controls entirely through deterministic DOM calls.
  const controls = await page.evaluate(() => {
    const el = id => document.getElementById(id);
    const time = el('time');
    window.review.seek('inspect', 146);
    el('back').click();
    const previous = Number(time.value);
    el('next').click();
    const next = Number(time.value);
    window.review.inspect();
    window.review.seek('inspect', 212);
    const releaseEnd = Number(time.max);
    el('repeat').click();
    const repeat = el('repeat').getAttribute('aria-pressed');
    el('repeat').click();
    time.value = '168';
    time.dispatchEvent(new Event('input'));
    return { previous, next, releaseEnd, repeat, seek: Number(time.value) };
  });
  assert.deepEqual(controls, { previous: 145, next: 146, releaseEnd: 266, repeat: 'true', seek: 168 });
  report.metrics.controls = controls;
  const interrupts = [];
  for (const [clip, at, end] of [['slash', 63, 138], ['heavy', 220, 120]]) {
    const check = await page.evaluate(([clip, at]) => {
      const canvas = document.querySelector('canvas');
      const time = document.getElementById('time');
      window.review.seek('inspect', at, true);
      const before = canvas.toDataURL();
      document.querySelector('[data-clip="' + clip + '"]').click();
      const retained = before === canvas.toDataURL();
      const start = Number(time.value);
      window.review.seek(clip, at + 6);
      const transition = canvas.toDataURL();
      window.review.seek(clip, 0);
      window.review.seek(clip, at + 6);
      return {
        start, end: Number(time.max), retained,
        advanced: transition !== before, replayed: transition === canvas.toDataURL(),
      };
    }, [clip, at]);
    assert.deepEqual(check, { start: at, end: at + end, retained: true, advanced: true, replayed: true });
    interrupts.push({ clip, ...check });
    await shot('interrupt-' + clip + '.png', stage);
  }
  report.metrics.interrupts = interrupts;
  await page.evaluate(() => window.review.seek('inspect', 220, true));
  await page.evaluate(() => document.querySelector('[data-view="orbit"]').click());
  await shot('orbit.png', stage);
  await page.evaluate(() => document.querySelector('[data-view="fps"]').click());
  for (const style of ['tactical', 'luminous', 'shadow']) {
    await page.evaluate(style => {
      for (const id of ['hand', 'knife']) document.getElementById(id).value = style;
      document.getElementById('hand').dispatchEvent(new Event('change'));
    }, style);
    await shot(style + '.png', stage);
  }
  await page.evaluate(() => {
    window.review.seek('idle', 0);
    document.querySelector('[data-clip="heavy"]').click();
    document.getElementById('speed').value = '.5';
  });
  await page.waitForFunction(() => document.getElementById('time').value === '120', undefined, { timeout: 60000 });
  assert.equal(await page.locator('#run use').getAttribute('href'), '#play');
  await page.setViewportSize({ width: 390, height: 844 });
  await seek('inspect', 220);
  await shot('mobile.png');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 320, height: 680 });
  await seek('heavy', 16);
  await shot('mobile-heavy.png');
  assert.ok(await page.evaluate(() => {
    const controls = document.querySelector('.bar');
    return controls.scrollWidth <= controls.clientWidth && document.documentElement.scrollWidth <= innerWidth;
  }), 'All playback controls should fit a narrow phone');
  await page.setViewportSize({ width: 390, height: 844 });
  if (await page.locator('video').count()) await verifyMovie(page, shot, report);
}

async function verifyMovie(page, shot, report) {
  const toggle = () => page.evaluate(() => document.getElementById('switch').click());
  const video = page.locator('video');
  await toggle();
  await video.evaluate(el => {
    el.pause();
    el.preload = 'auto';
    el.load();
  });
  await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
  const dimensions = await video.evaluate(el => [el.videoWidth, el.videoHeight, el.duration]);
  assert.deepEqual(dimensions.slice(0, 2), [1280, 800]);
  assert.ok(dimensions[2] > 10);
  await video.evaluate(el => { el.currentTime = 2.78; });
  await page.waitForFunction(() => {
    const movie = document.querySelector('video');
    return movie.readyState >= 2 && !movie.seeking;
  });
  await shot('movie.png');
  await toggle();
  assert.ok(await video.evaluate(el => el.paused));
  assert.ok(await page.locator('#stage').isVisible());
  assert.equal(await page.evaluate(() => window.__pointerLockAttempts), 0);

  // Confirm the same bytes still have a usable review path without WebGL.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args);
    };
  });
  await page.reload();
  assert.ok(await video.isVisible());
  assert.ok(await page.locator('#error').isVisible());
  assert.ok(await page.locator('#interactive').isHidden());
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const posterSize = await video.evaluate(async el => {
    if (!el.poster) return null;
    const image = new Image();
    image.src = el.poster;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  if (posterSize) assert.deepEqual(posterSize, dimensions.slice(0, 2));
  await shot('fallback.png');
  report.metrics.movie = { dimensions, posterSize, fallback: true };
}
