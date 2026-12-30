const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, acceptDownloads: true});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500);
  await page.click('#saveBtn');
  const [dl] = await Promise.all([page.waitForEvent('download', {timeout: 15000}), page.click('#saveWays [data-way="download"]')]);
  const p = await dl.path(); const size = require('fs').statSync(p).size;
  console.log(JSON.stringify({name: dl.suggestedFilename(), size, toast: await page.evaluate(() => document.getElementById('toast').textContent), errors}));
  await browser.close();
})();
