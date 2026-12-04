const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], styles = (process.argv[4] || 'anime90').split(','), outDir = process.argv[5] || dir;
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500);
  const K = (f, a) => page.evaluate(f, a); const o = {};
  for (const st of styles) {
    await K((s) => window.__kartograf.setStyle(s), st);
    const t0 = Date.now();
    const res = await K(async () => { const k = window.__kartograf; const r = await k.buildExport({engine: true, glb: false, td: false, project: true, mu: false, res: 1025, hires: false});
      return {names: r.names, size: r.blob.size, fn: r.filename, b64: await new Promise(rs => { const fr = new FileReader(); fr.onload = () => rs(fr.result.split(',')[1]); fr.readAsDataURL(r.blob); })}; });
    fs.writeFileSync(`${outDir}/test_${st}_world.zip`, Buffer.from(res.b64, 'base64'));
    o[st] = {ms: Date.now() - t0, size: res.size, n: res.names.length, style: res.names.filter(n => n.includes('style')).length};
  }
  o.errors = errors; console.log(JSON.stringify(o)); await browser.close();
})();
