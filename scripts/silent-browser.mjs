import { chromium } from 'playwright-core';

const FORBIDDEN_ARG = /^--(?:mute-audio=|headless=false$|no-headless$)/i;

// Installed on every context/page created from launchSilent() before any page script runs.
// Callers may still assign Element.prototype.requestPointerLock for script-specific counters;
// the setter keeps the host-side counter active so no caller can silently disable lock blocking.
export function pointerLockInitScript() {
  if (window.__emberSilentLockInstalled) return;
  window.__emberSilentLockInstalled = true;
  window.__pointerLockAttempts = 0;
  let handler = function () {
    window.__pointerLockAttempts += 1;
    return Promise.reject(new Error('pointer lock forbidden in silent host browser'));
  };
  const wrapped = function (...args) {
    window.__emberSilentPointerLock?.();
    return handler.apply(this, args);
  };
  Object.defineProperty(Element.prototype, 'requestPointerLock', {
    configurable: true,
    get: () => wrapped,
    set(fn) {
      if (typeof fn === 'function') handler = fn;
    },
  });
}

// Opt-in page simulation of the lock for checks that must pass through the real entry path.
// The browser's own requestPointerLock stays unreachable: nothing here can capture the mouse.
export function virtualPointerLockInitScript() {
  if (window.__emberSilentLockInstalled) return;
  window.__emberSilentLockInstalled = true;
  let locked = null;
  const change = next => {
    locked = next;
    setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  Document.prototype.exitPointerLock = () => { if (locked) change(null); };
  Object.defineProperty(Element.prototype, 'requestPointerLock', {
    configurable: false,
    writable: false,
    value: function () {
      if (locked !== this) change(this);
      return Promise.resolve();
    },
  });
}

export async function installSilentContextGuards(context, onPointerLockAttempt, { virtualPointerLock = false } = {}) {
  if (virtualPointerLock) {
    await context.addInitScript(virtualPointerLockInitScript);
    return context;
  }
  if (typeof context.exposeFunction === 'function') {
    await context.exposeFunction('__emberSilentPointerLock', onPointerLockAttempt);
  }
  await context.addInitScript(pointerLockInitScript);
  return context;
}

export function buildSilentLaunchArgs(args = []) {
  if (!Array.isArray(args)) throw new Error('Silent host browser args must be an array');
  for (const arg of args) {
    if (typeof arg !== 'string' || FORBIDDEN_ARG.test(arg)) {
      throw new Error(`Disallowed Chromium argument in silent host browser: ${String(arg)}`);
    }
  }
  const finalArgs = [...args];
  for (const required of ['--enable-automation', '--mute-audio']) {
    if (!finalArgs.includes(required)) finalArgs.push(required);
  }
  return finalArgs;
}

export async function launchSilent(
  options = {},
  { launch = opts => chromium.launch(opts), log = console.log } = {},
) {
  const { executablePath, args = [], headless, ignoreDefaultArgs, virtualPointerLock = false } = options ?? {};
  if (headless === false) throw new Error('Silent host browser forbids headless: false');
  if (ignoreDefaultArgs !== undefined) throw new Error('Silent host browser forbids ignoreDefaultArgs');
  const finalArgs = buildSilentLaunchArgs(args);
  const browser = await launch({ executablePath, headless: true, args: finalArgs });
  try {
    // Check the running process, not just the options passed to Playwright.
    const session = await browser.newBrowserCDPSession();
    const result = await session.send('Browser.getBrowserCommandLine');
    await session.detach();
    if (!Array.isArray(result?.arguments) || !result.arguments.includes('--mute-audio')) {
      throw new Error('Chromium not muted');
    }
    log('Audio isolation PASS: Chromium --mute-audio');
  } catch (error) {
    await browser.close();
    throw error;
  }

  let lockAttempts = 0;
  const onPointerLockAttempt = () => { lockAttempts += 1; };

  return new Proxy(browser, {
    get(target, prop) {
      if (prop === 'pointerLockAttempts') return lockAttempts;
      if (prop === 'newContext') {
        return async (...ctxArgs) => {
          const context = await target.newContext(...ctxArgs);
          await installSilentContextGuards(context, onPointerLockAttempt, { virtualPointerLock });
          return context;
        };
      }
      if (prop === 'newPage') {
        return async (...pageArgs) => {
          const page = await target.newPage(...pageArgs);
          const ctx = typeof page.context === 'function' ? page.context() : page;
          await installSilentContextGuards(ctx, onPointerLockAttempt, { virtualPointerLock });
          if (typeof page.evaluate === 'function') await page.evaluate(virtualPointerLock ? virtualPointerLockInitScript : pointerLockInitScript);
          return page;
        };
      }
      if (prop === 'close') {
        return async (...closeArgs) => {
          await target.close(...closeArgs);
          if (lockAttempts > 0) {
            throw new Error(`Silent host browser detected ${lockAttempts} pointer lock attempt(s)`);
          }
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
