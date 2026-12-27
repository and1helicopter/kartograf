const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], tag = process.argv[4] || 'st';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500); await page.click('#layersToggle');
  const K = (f, a) => page.evaluate(f, a); const out = {};
  await K(() => { document.getElementById('banner').hidden = true; });
  const zoomTo = async (u, v, wheel) => { await page.click('#zFit'); const n = await K(() => window.__kartograf.N()); const [sx, sy] = await K(([x, y]) => window.__kartograf.screenOf(x, y), [u * n, v * n]);
    for (let q = 0; q < wheel; q++) { await page.mouse.move(sx, sy); await page.mouse.wheel(0, -240); await page.waitForTimeout(40); } await page.mouse.move(5, 5); };
  for (const id of ['realism', 'painted', 'lowpoly', 'pixel', 'anime90']) {
    const t0 = Date.now(); await K((i) => window.__kartograf.setStyle(i), id);
    for (const v of ['#vMap', '#vRelief']) { await page.click(v); await zoomTo(0.52, 0.5, 2); await page.waitForTimeout(700); await page.locator('#stage').screenshot({path: `${dir}/${tag}_${id}_${v.slice(2).toLowerCase()}.png`}); }
    out[id] = Date.now() - t0;
  }
  await K(() => window.__kartograf.setStyle('anime90'));
  await ui.openSettings(page, 'setStyle'); await page.waitForTimeout(400); await page.locator('#setModal .dialog').screenshot({path: `${dir}/${tag}_settings_ru.png`});
  await page.click('#stEdit'); await page.waitForTimeout(300); await page.locator('#setModal .dialog').screenshot({path: `${dir}/${tag}_editor_ru.png`});
  await ui.openSettings(page, 'setLook'); await page.selectOption('#setLang', 'en'); await page.waitForTimeout(500); await page.locator('#setModal .dialog').screenshot({path: `${dir}/${tag}_editor_en.png`});
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click('#vMap'); await page.waitForTimeout(500); await page.screenshot({path: `${dir}/${tag}_app_en.png`});
  // every tool panel in English: collect what is still in Cyrillic
  const left = new Set();
  const scan = () => K(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest('[data-noi18n],script,style') || n.parentElement.closest('[hidden]')) continue; if (/[А-Яа-яЁё]/.test(n.data)) out.push(n.data.trim().slice(0, 140)); }
    document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(el => { for (const a of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(a); if (v && /[А-Яа-яЁё]/.test(v) && !el.closest('[data-noi18n]')) out.push('@' + a + ': ' + v.slice(0, 140)); } }); return out; });
  await ui.openInspector(page);
  await page.evaluate(() => document.querySelectorAll('#inspector details').forEach((d) => { d.open = true; }));
  const tools = await ui.listTools(page);
  for (const t of tools) { await ui.openLauncher(page); for (const s of await scan()) left.add(s); await ui.pickTool(page, t); await page.waitForTimeout(120); for (const s of await scan()) left.add(s); }
  await ui.closeInspector(page); await ui.openLayers(page); for (const s of await scan()) left.add(s); await ui.closeLayers(page);
  for (const m of ['#newBtn', '#exportBtn']) { await page.click(m); await page.waitForTimeout(300); for (const s of await scan()) left.add(s); await page.locator('.modal:not([hidden]) .dialog').screenshot({path: `${dir}/${tag}_${m.slice(1)}_en.png`}); await page.keyboard.press('Escape'); }
  await K(() => window.__kartograf.openGuide('water')); await page.waitForTimeout(300); await page.locator('#guideModal .dialog').screenshot({path: `${dir}/${tag}_guide_en.png`});
  await page.keyboard.press('Escape');
  await page.selectOption('#setLang', 'ru').catch(() => {});
  await K(() => window.__kartograf.setLang('ru')); await K(() => window.__kartograf.openGuide('styles')); await page.waitForTimeout(300); await page.locator('#guideModal .dialog').screenshot({path: `${dir}/${tag}_guide_ru.png`});
  await page.keyboard.press('Escape');
  out.leftCyrillic = [...left]; out.back = await K(() => document.getElementById('exportBtn').textContent);
  out.styleFiles = await K(() => window.__kartograf.styleFiles());
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await browser.close();
})();
