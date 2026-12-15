const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, deviceScaleFactor: +(process.env.DSF || 1)});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|net::|fonts/.test(m.text())) errors.push('console: ' + m.text()); });
  // the editor asks before a map with edits that are in no file is replaced
  const confirmReplace = async () => { if (await page.isVisible('#askModal')) await page.click('#askGo'); };
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  const K = (f, a) => page.evaluate(f, a); const st = () => K(() => window.__kartograf.state());
  const out = {};
  out.sample = await st();
  await page.screenshot({path: dir + '/tabs_sample.png'});
  await page.click('#tabStruct'); await page.waitForTimeout(300); out.sampleStruct = await st();
  await page.screenshot({path: dir + '/tabs_sample_struct.png'});
  out.railStruct = await K(() => [...document.querySelectorAll('#rail .tool')].map(b => b.id.slice(5)));
  await page.click('#tabNature'); out.railNature = await K(() => [...document.querySelectorAll('#rail .tool')].map(b => b.id.slice(5)));
  // shortcut of the other tab switches the tab
  await page.locator('#stage').click({position: {x: 5, y: 5}}).catch(() => {}); await page.keyboard.press('Escape'); await page.keyboard.press('p'); out.afterP = await st(); await page.keyboard.press('b'); out.afterB = await st();

  // Rings world: only nature on the map
  await page.click('#newBtn'); await page.click('[data-tpl="rings"]'); await page.click('#newCreate'); await confirmReplace();
  await page.waitForFunction(() => /Мир «Кольца» готов/.test(document.getElementById('toast').textContent), null, {timeout: 300000});
  out.rings = await st(); out.ringsPois = await K(() => window.__kartograf.world().pois.map(p => p.type));
  out.groups = await K(() => window.__kartograf.propGroups());
  await page.screenshot({path: dir + '/tabs_rings_nature.png'});
  await K(() => { document.getElementById('banner').hidden = true; }); await page.click('#tabStruct'); await page.waitForTimeout(300);
  await page.screenshot({path: dir + '/tabs_rings_struct.png'});
  await page.hover('#propList .prop:nth-child(1)'); await page.waitForTimeout(250); await page.locator('#stage').screenshot({path: dir + '/tabs_rings_hover.png'});
  // region from the world with proposals inside it
  await page.click('#tabCover'); await page.click('#tool-zone').catch(async () => { await K(() => window.__kartograf.setTool('zone')); }); await page.waitForTimeout(200);
  const zi = await K(() => window.__kartograf.world().zones.findIndex(z => /Лазурный залив/.test(z.name)));
  await page.click(`[data-zreg="${zi}"]`); await page.waitForTimeout(200); await page.selectOption('#regSize', '1024'); await page.click('#regCreate');
  await page.waitForFunction(() => /Регион создан/.test(document.getElementById('toast').textContent), null, {timeout: 300000});
  out.region = await st(); await K(() => { document.getElementById('banner').hidden = true; window.__kartograf.setTab('struct'); }); await page.waitForTimeout(300);
  await page.locator('#stage').screenshot({path: dir + '/tabs_region_struct.png'});
  await K(() => window.__kartograf.setTab('nature')); await page.click('#vRelief'); await page.waitForTimeout(500); await page.locator('#stage').screenshot({path: dir + '/tabs_region_relief.png'}); await page.click('#vMap');
  await page.click('#backWorld'); await page.waitForTimeout(300); await K(() => window.__kartograf.setTab('struct')); await page.waitForTimeout(200);
  // add one group, then everything, then undo
  const n0 = (await st()).pois;
  await page.click('#propList .prop:nth-child(1) [data-add]'); await page.waitForTimeout(200); out.afterRings = await st(); out.afterRingsDelta = out.afterRings.pois - n0;
  await page.click('#propAll'); await page.waitForTimeout(400); out.afterAll = await st();
  await page.screenshot({path: dir + '/tabs_rings_added.png'});
  await page.click('#tabNature'); await page.waitForTimeout(200); await page.locator('#stage').screenshot({path: dir + '/tabs_rings_dim.png'});
  await page.click('#showStruct'); await page.waitForTimeout(200); await page.locator('#stage').screenshot({path: dir + '/tabs_rings_hidden.png'}); out.hiddenState = await K(() => document.getElementById('showStruct').checked);
  await page.click('#showStruct');
  await page.locator('#stage').click({position: {x: 5, y: 5}}).catch(() => {}); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200); out.undo1 = await st();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200); out.undo2 = await st();
  await page.keyboard.press('Control+Shift+z'); await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(200); out.redo = await st();
  // project round trip keeps proposals
  out.round = await K(() => { const k = window.__kartograf; k.addProposals && 0; const j = JSON.stringify(k.serializeProject()); k.loadProject(JSON.parse(j)); return {w: k.state(), regionProps: k.regions().map(r => (r.proposals || []).length)}; });

  // Island: plots level the ground only when added
  await page.click('#newBtn'); await page.click('[data-tpl="island"]'); await page.click('#newCreate'); await confirmReplace();
  await page.waitForFunction(() => /Остров готов/.test(document.getElementById('toast').textContent), null, {timeout: 400000});
  out.island = await st(); out.islandGroups = await K(() => window.__kartograf.propGroups()); out.islandPois = await K(() => window.__kartograf.regions()[0].pois.map(p => p.type + ':' + p.name));
  const vil = await K(() => window.__kartograf.proposals().find(p => p.kind === 'plot' && p.item.type === 'village').item.pts);
  out.villageBefore = await K((pts) => window.__kartograf.heightStats(pts), vil);
  await K(() => { document.getElementById('banner').hidden = true; window.__kartograf.setTab('struct'); }); await page.waitForTimeout(300);
  await page.screenshot({path: dir + '/tabs_island_struct.png'});
  await K(() => window.__kartograf.addProposals('Гавань')); out.villageAfter = await K((pts) => window.__kartograf.heightStats(pts), vil);
  const road = await K(() => window.__kartograf.proposals().find(p => p.kind === 'road').item.pts);
  await K(() => window.__kartograf.addProposals()); out.islandAll = await st();
  await page.click('#vRelief'); await page.waitForTimeout(600); await page.locator('#stage').screenshot({path: dir + '/tabs_island_relief.png'}); await page.click('#vMap');
  await page.click('#v3d'); await page.waitForFunction(() => document.getElementById('load3d').hidden, null, {timeout: 300000});
  await K(() => { document.getElementById('panel3d').hidden = true; });
  const hv = await K(() => window.__kartograf.regions()[0].pois.findIndex(p => p.name === 'Гавань'));
  await K((k) => window.__kartograf.focusPoi(k, 260, 0.6, 1.0), hv); await page.waitForTimeout(2500); await page.locator('#stage').screenshot({path: dir + '/tabs_island_3d.png'});
  await K(() => window.__kartograf.setShowStruct(false)); await page.waitForFunction(() => document.getElementById('load3d').hidden, null, {timeout: 300000}); await page.waitForTimeout(2500); await page.locator('#stage').screenshot({path: dir + '/tabs_island_3d_hidden.png'});
  await K(() => window.__kartograf.setShowStruct(true));
  out.errors = errors; await browser.close(); console.log(JSON.stringify(out, null, 1));
})();
