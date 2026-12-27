// The export dialog next to the 3D view: a notice when the archive will be smoother than what 3D
// shows, and the grid chosen there is the grid of 3D.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const ui = require('../ui');
const dir = process.argv[2];

const notice = (page) =>
  page.evaluate(() => {
    const element = document.querySelector('#exRelief');
    return element.hidden ? null : document.querySelector('#exReliefText').textContent;
  });

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, 'exportLattice,setLang');
    await openTerrain(page);
    await page.click('#exportBtn');
    assert.equal(await notice(page), null, 'the default of the world needs no notice');

    await page.uncheck('#exHi');
    report.plain = await notice(page);
    assert.match(report.plain, /3D показывает рельеф 8,2 м .*Этот экспорт — \d+ м на точку/);
    await page.click('#exReliefOn');
    assert.equal(await page.isChecked('#exHi'), true);
    assert.equal(await notice(page), null);

    report.targets = {};
    for (const target of ['godot', 'unreal', 'generic']) {
      await ui.chooseExportTarget(page, target);
      report.targets[target] = await notice(page);
      assert.match(report.targets[target] || '', /8,2 м .* \d+ м на точку/, target);
    }
    await ui.chooseExportTarget(page, 'unity');
    assert.equal(await notice(page), null);

    // 8×8 tiles instead of 11×11
    await page.click('#exHiBox summary');
    await page.selectOption('#exTiles', '8');
    const spacing = await page.evaluate(() => {
      const {exportLattice, meta} = window.probe(),
        {G, mOut} = exportLattice();
      return {G, mOut, km: meta.km};
    });
    assert.equal(spacing.G, 8 * 1024 + 1);
    await page.waitForFunction(() =>
      document.querySelector('#v3Info').textContent.includes('11 м'),
    );
    await page.evaluate(() => window.__kartograf.whenRefined());
    const shown = await page.evaluate(() => window.__kartograf.terrainInfo().spacing);
    assert.ok(Math.abs(shown - spacing.mOut) < 1e-6);

    const text = await page.evaluate(() => {
      document.querySelector('#exHi').click();
      window.probe().setLang('en');
      document.querySelector('#exRes').dispatchEvent(new Event('change'));
      return document.querySelector('#exReliefText').textContent;
    });
    report.english = text;
    assert.match(text, /^3D shows the terrain at \d+ m per point\. This export has/);
  },
  SOFTWARE_GL,
);
