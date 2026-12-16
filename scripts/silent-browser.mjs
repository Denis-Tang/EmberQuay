import { chromium } from 'playwright-core';

export async function launchSilent({ executablePath, args = [] }) {
  const browser = await chromium.launch({ executablePath, headless: true, args: [...args, '--enable-automation', '--mute-audio'] });
  try {
    // Check the running process, not just the options passed to Playwright.
    const session = await browser.newBrowserCDPSession();
    const result = await session.send('Browser.getBrowserCommandLine');
    await session.detach();
    if (!result.arguments.includes('--mute-audio')) throw new Error('Chromium not muted');
    console.log('Audio isolation PASS: Chromium --mute-audio');
    return browser;
  } catch (error) {
    await browser.close();
    throw error;
  }
}
