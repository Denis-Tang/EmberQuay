// Lab screenshots use DOM controls inside the isolated page, never OS input.
export async function captureMaterialLab(page, {url, map, prefix = map, packed, out, shots}) {
  const response = await page.goto(`${url}/map-art.html?map=${encodeURIComponent(map)}&quality=high`, {waitUntil:'domcontentloaded'});
  if (!response?.ok()) throw Error(`${map}: material lab page failed to load (${response?.status()})`);
  await page.waitForSelector('#hud:not([hidden])', {timeout:45000});
  const error = page.locator('#material-error');
  if (packed && await error.isVisible()) throw Error(`${map}: ${await error.textContent()}`);
  const stops = page.locator('#stops button');
  const count = await stops.count();
  if (!count) throw Error(`${map}: no preview viewpoints`);
  const materialStops = packed && await page.locator('#material-stops button').count();
  for (let i = 0; i < count; i++) {
    const {name, material} = await stops.nth(i).evaluate(button => {
      button.click();
      return {name:button.textContent, material:button.parentElement.id === 'material-stops'};
    });
    const variants = !packed ? ['original'] : (material || !materialStops) ? ['split','original','realistic'] : ['split'];
    for (const [exposure, variant] of variants.entries()) {
      await page.locator(`[data-material-mode="${variant}"]`).evaluate(async button => {
        button.click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (button.getAttribute('aria-pressed') !== 'true') throw Error(`Material mode did not activate: ${button.dataset.materialMode}`);
      });
      // Keep the original unsuffixed split (or original for a map without scans).
      const file = `${prefix}-${i+1}${exposure ? '-'+variant : ''}.png`;
      await page.screenshot({path:`${out}/${file}`, timeout:180000});
      shots.push({map, name, variant, file});
      console.log(file, name, variant);
    }
  }
}
