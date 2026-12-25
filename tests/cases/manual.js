// Manual finishing: with the flag on, a stroke sets heights as drawn (no recalculation, no erosion touch-up), so the
// release of the button changes nothing. With the flag off the touch-up changes cells of the stroke and no others.
// The rock and ridge brushes also change the relief.
const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], page_ = 'test.html';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, page_)).href); await page.waitForTimeout(1500);
  await page.evaluate(() => { document.getElementById('banner').hidden = true; });

  // the release of the button starts the erosion touch-up; this listener comes first and keeps the heights as drawn
  await page.evaluate(() => {
    window.addEventListener(
      'pointerup',
      () => (window.drawn = window.__kartograf.elevRef().slice()),
      true,
    );
  });

  // one stroke with the mouse at a fixed place; returns how many cells it drew and how many the release changed then
  const stroke = async (tool, manual) => {
    const [sx, sy] = await page.evaluate(
      ([id, isManual]) => {
        const hooks = window.__kartograf;
        hooks.world().manual = isManual;
        hooks.setTool(id);
        window.before = hooks.elevRef().slice();
        const centre = Math.round(hooks.N() * 0.55);
        return hooks.screenOf(centre, centre);
      },
      [tool, manual],
    );
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.move(sx + 12, sy + 4, {steps: 6});
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    return page.evaluate(() => {
      const {before, drawn} = window;
      const after = window.__kartograf.elevRef();
      const found = {drawn: 0, touchedUp: 0, touchedOutside: 0};
      for (let i = 0; i < after.length; i++) {
        const isDrawn = drawn[i] !== before[i];
        if (isDrawn) found.drawn++;
        if (after[i] === drawn[i]) continue;
        found.touchedUp++;
        if (!isDrawn) found.touchedOutside++;
      }
      window.__kartograf.undo();
      return found;
    });
  };

  const r = {};
  r.raiseAuto = await stroke('raise', false);
  r.raiseManual = await stroke('raise', true);
  r.rock = await stroke('rock', true);
  r.ridge = await stroke('ridge', true);

  const fails = [];
  for (const [name, {drawn}] of Object.entries(r))
    if (!drawn) fails.push(`${name}: the stroke changed nothing`);
  for (const name of ['raiseManual', 'rock', 'ridge'])
    if (r[name].touchedUp)
      fails.push(`${name}: the release changed ${r[name].touchedUp} cells in manual mode`);
  if (!r.raiseAuto.touchedUp) fails.push('raiseAuto: no erosion touch-up');
  if (r.raiseAuto.touchedOutside)
    fails.push(
      `raiseAuto: the touch-up changed ${r.raiseAuto.touchedOutside} cells outside the stroke`,
    );
  console.log(JSON.stringify({...r, errors: errors.concat(fails)}));
  await browser.close();
})();
