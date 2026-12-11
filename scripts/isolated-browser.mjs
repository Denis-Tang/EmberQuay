// Import this instead of playwright-core in any test that drives the game UI.
if (process.env.EMBER_ISOLATED_BROWSER !== '1') {
  throw new Error('浏览器验收默认禁用：游戏会请求原生鼠标锁定。仅在与用户桌面隔离的 CI 或虚拟机中设置 EMBER_ISOLATED_BROWSER=1。');
}

export { chromium } from 'playwright-core';
