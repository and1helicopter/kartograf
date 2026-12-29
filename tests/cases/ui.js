const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2];
  const browser = await chromium.launch(); const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, deviceScaleFactor: 2});
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  await page.evaluate(() => { const b = document.getElementById('banner'); if (b) b.hidden = true; });
  await ui.openLayers(page); await page.check('#ctOn'); await ui.setMapMode(page, 'height'); await page.waitForTimeout(700);
  await page.screenshot({path: dir + '/u_height.png'});
  await page.click('#exportBtn'); await page.check('#exHi'); await page.waitForTimeout(200);
  await page.locator('#exportModal .dialog').screenshot({path: dir + '/u_export.png'});
  await page.keyboard.press('Escape'); await ui.setMapMode(page, 'map'); await page.keyboard.press('k'); await page.waitForTimeout(200);
  await page.screenshot({path: dir + '/u_canyon_panel.png'});
  console.log(JSON.stringify({errors})); await browser.close();
})();
