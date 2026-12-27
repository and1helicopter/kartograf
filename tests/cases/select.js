// The first click is safe: every map opens with «Выбор», brushes are armed only by hand, a stroke is named and taken
// back in one step, and the footer never shows the height of ground that is gone.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const ui = require('../ui');
const fs = require('node:fs');

// Astera on the example map in a 1366×768 window, and the height of the ground there
const ASTERA = [676, 402];
const ASTERA_HEIGHT = 578;

(async () => {
  const dir = process.argv[2];
  const errors = [];
  const out = {};
  const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  const context = await browser.newContext({
    locale: 'ru-RU',
    viewport: {width: 1366, height: 768},
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const downloads = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  const check = (name, isOk, got) => {
    out[name] = got;
    if (!isOk) errors.push(`${name}: ${JSON.stringify(got)}`);
  };
  const state = () =>
    page.evaluate(() => {
      const k = window.__kartograf;
      const text = (id) => {
        const el = document.getElementById(id);
        return el.checkVisibility() ? el.textContent.trim() : null;
      };
      // FNV over the bits of the heights: any changed cell shows
      let hash = 2166136261;
      for (const v of new Uint32Array(k.elevRef().slice().buffer))
        hash = Math.imul(hash ^ v, 16777619);
      return {
        tool: k.tool(),
        hash,
        undo: k.undoN(),
        camera: JSON.stringify(k.camera()),
        isUndoOff: document.getElementById('undoBtn').disabled,
        height: document.getElementById('roH').textContent,
        name: text('objectCard') && document.getElementById('cardName').value,
        armed:
          text('quickTools') &&
          document.querySelector('#quickTools [aria-pressed="true"] .n')?.textContent,
        target: text('dockTarget'),
        note: text('strokeText'),
        mark: text('saveState'),
      };
    });
  const frames = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  const load = async () => {
    await ui.whenReady(page);
  };
  const shot = (name) => page.screenshot({path: path.join(dir, `select_${name}.png`)});
  /** A click on land leaves the ground alone, whatever way the map was opened. */
  const checkSafe = async (name) => {
    const before = await state();
    await page.mouse.click(...ASTERA);
    await frames();
    const after = await state();
    check(
      name,
      after.tool === 'select' &&
        after.hash === before.hash &&
        after.undo === before.undo &&
        after.camera === before.camera,
      {before, after},
    );
    return after;
  };

  try {
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await load();
    await page.mouse.move(...ASTERA);
    await frames();
    const fresh = await state();
    check(
      'fresh',
      fresh.tool === 'select' && fresh.height === `${ASTERA_HEIGHT} м` && fresh.isUndoOff,
      fresh,
    );
    const picked = await checkSafe('clickOnTown');
    check('townShown', picked.name === 'Астера' && picked.isUndoOff, picked.name);
    await shot('town');

    // a slip of the hand is still a click; a real drag moves the map and selects nothing
    await page.mouse.move(700, 620);
    await page.mouse.down();
    await page.mouse.move(640, 600, {steps: 4});
    await page.mouse.up();
    const dragged = await state();
    check(
      'dragPans',
      dragged.camera !== picked.camera && dragged.hash === fresh.hash && dragged.name === 'Астера',
      dragged,
    );
    await page.click('#zFit');
    await page.mouse.click(430, 300);
    check('clearedByEmptyClick', (await state()).name === null, null);

    // Delete removes the selected object, in one undo step
    const label = await page.evaluate(() => {
      const k = window.__kartograf;
      const index = k.world().pois.findIndex((p) => p.type === 'label' || p.type === 'peak');
      return index >= 0 && k.screenOf(k.world().pois[index].x, k.world().pois[index].y);
    });
    check('hasObject', !!label, label);
    const objects = () => page.evaluate(() => window.__kartograf.state().pois);
    const count = await objects();
    await page.mouse.click(...label);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Delete');
    check('deleteSelected', (await objects()) === count - 1, [count, await objects()]);
    await page.keyboard.press('Control+z');
    check('deleteUndone', (await objects()) === count && (await state()).undo === 0, null);

    // looking through the tools, the menus, the settings and the layers arms nothing
    const looks = {
      launcher: [() => ui.openLauncher(page), () => ui.closeLauncher(page)],
      layers: [() => ui.openLayers(page), () => ui.closeLayers(page)],
      places: [() => ui.openPlaces(page), () => page.keyboard.press('Escape')],
      inspector: [() => ui.openInspector(page), () => ui.closeInspector(page)],
    };
    for (const [name, [open, close]] of Object.entries(looks)) {
      await open();
      check(`look ${name}`, (await state()).tool === 'select', (await state()).tool);
      await close();
      const now = await state();
      check(`closed ${name}`, now.tool === 'select' && !now.armed && now.undo === 0, now);
    }

    // a brush stays armed for repeated strokes, one undo step each
    await ui.pickTool(page, 'terrain');
    const armed = await state();
    check('armedName', armed.armed === 'Местность', armed.armed);
    check('targetName', /^Равнина\s*\+220 м$/.test(armed.target), armed.target);
    const heights = [];
    for (let k = 1; k <= 3; k++) {
      await page.mouse.click(...ASTERA);
      await frames();
      const now = await state();
      heights.push(now.height);
      const shown = await page.evaluate(([x, y]) => {
        const k = window.__kartograf;
        const [left, top] = k.screenOf(0, 0);
        return k.elevAt((x - left) / k.zoom(), (y - top) / k.zoom());
      }, ASTERA);
      check(
        `stroke ${k}`,
        now.undo === k && now.tool === 'terrain' && now.height === `${shown.toFixed(0)} м`,
        [now.undo, now.height, shown],
      );
    }
    check('strokesEdit', new Set([fresh.height, ...heights]).size > 1, heights);
    await ui.openInspector(page);
    check('hintOnTouchUp', await page.isVisible('#toolBody .note'), null);
    await ui.closeInspector(page);
    check('oneNote', (await page.locator('.strokenote:visible').count()) === 1, null);
    check('noteText', (await state()).note === 'Правка: Местность', (await state()).note);
    await shot('stroke');
    await page.click('#strokeUndo');
    check('undoFromNote', (await state()).undo === 2 && (await state()).note === null, null);
    await page.mouse.move(...ASTERA);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await frames();
    const undone = await state();
    check(
      'undoneExactly',
      undone.hash === fresh.hash && undone.undo === 0 && undone.height === `${ASTERA_HEIGHT} м`,
      undone,
    );

    // the note does not lie on the stroke
    await page.mouse.move(420, 175);
    await page.mouse.down();
    await page.mouse.up();
    const isClear = await page.evaluate(() => {
      const r = document.getElementById('strokeNote').getBoundingClientRect();
      return !(r.left < 445 && r.right > 395 && r.top < 200 && r.bottom > 150);
    });
    check('noteClearOfStroke', isClear, null);
    await page.keyboard.press('Control+z');
    check('noteGoneWithUndo', (await state()).note === null, null);

    // the brush alone goes down to its target; the touch-up is what lifts the cell
    await page.evaluate(() => (window.__kartograf.ero().auto = false));
    await page.mouse.click(...ASTERA);
    await frames();
    const exact = parseFloat((await state()).height);
    check('brushMeetsLabel', exact < ASTERA_HEIGHT && exact >= 220, exact);
    await page.keyboard.press('Control+z');

    // Esc: from a brush to «Выбор»; from a draft only the draft goes
    await page.keyboard.press('Escape');
    check('escDisarms', (await state()).tool === 'select', null);
    await page.keyboard.press('v');
    await page.mouse.click(700, 420);
    await page.mouse.click(760, 430);
    await page.keyboard.press('Escape');
    check('escDraft', (await state()).tool === 'river', (await state()).tool);
    await page.keyboard.press('Enter');
    check('draftGone', (await state()).undo === 0, null);
    await page.keyboard.press('Escape');
    check('escAgain', (await state()).tool === 'select', null);

    // the focus stays on a tool chosen from the keyboard
    await page.focus('#quickTools [data-tool="river"]');
    await page.keyboard.press('Enter');
    const focused = await page.evaluate(() => document.activeElement.dataset.tool);
    check('focusKept', focused === 'river' && (await state()).tool === 'river', focused);
    await ui.pickTool(page, 'smooth');

    // the browser copy is no file; Ctrl+S gives one that opens again
    await page.mouse.click(...ASTERA);
    const edited = await state();
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
    check(
      'browserCopy',
      (await state()).mark === 'Сохранено в браузере' && !downloads.length,
      downloads,
    );
    await page.evaluate(() => document.activeElement.blur());
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.keyboard.press('Control+s'),
    ]);
    const saved = fs.readFileSync(await file.path());
    check('fileName', /\.kartograf\.json$/.test(file.suggestedFilename()), downloads);

    // reopening: the brush of the last session is not armed
    await page.reload();
    await load();
    check('restoredMap', (await state()).hash === edited.hash, null);
    await checkSafe('afterReload');
    await page.keyboard.press('b');
    await page.setInputFiles('#openFile', {
      name: 'again.kartograf.json',
      mimeType: 'application/json',
      buffer: saved,
    });
    await page.waitForFunction(() => window.__kartograf.tool() === 'select');
    await checkSafe('afterOpen');
    await page.keyboard.press('b');
    await page.click('#newBtn');
    await page.click('[data-tpl="plain"]');
    await page.click('#newCreate');
    await page.waitForTimeout(700);
    if (await page.isVisible('#askModal')) await page.click('#askGo');
    await page.waitForFunction(() => window.__kartograf.tool() === 'select');
    await checkSafe('afterNew');

    // the tool that marks a region does not stay in it; a brush goes along, and an export gives it back
    await page.keyboard.press('m');
    await page.evaluate(() =>
      window.__kartograf.createRegion({x: 100, y: 100, size: 60}, 'Регион', 256, 0),
    );
    check('regionOpened', (await state()).tool === 'select', (await state()).tool);
    await page.keyboard.press('r');
    await page.click('#backWorld');
    check('brushToWorld', (await state()).tool === 'raise', (await state()).tool);
    await page.evaluate(async () => {
      const k = window.__kartograf;
      await k.buildExport({engine: false, mu: true, res: 513, regions: true});
    });
    check('brushAfterExport', (await state()).tool === 'raise', (await state()).tool);
    await page.keyboard.press('Escape');

    // sculpting in 3D arms a brush by itself; back on the map it is gone, a brush chosen by hand is not
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await ui.setSculpting(page, true);
    check('brushIn3D', (await state()).tool === 'terrain', null);
    await page.click('#v2d');
    check('brushOf3DDropped', (await state()).tool === 'select', (await state()).tool);
    await page.keyboard.press('r');
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await page.click('#v2d');
    check('ownBrushKept', (await state()).tool === 'raise', (await state()).tool);

    // the same in 3D: the footer follows an undo under a pointer that rests
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await page.evaluate(() => window.__kartograf.whenRefined());
    const height3D = () =>
      page.evaluate(() => parseFloat(document.getElementById('roH').textContent));
    await page.mouse.move(672, 426);
    // a frame of 3D may take seconds without a graphics card: the footer is read after it
    for (let frame = 0; frame < 2; frame++) {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    }
    await page.waitForFunction(() => /\d/.test(document.getElementById('roH').textContent));
    const flat = await height3D();
    await page.mouse.down();
    await page.waitForTimeout(100);
    // it ends on the pixel where it began: the next one may be metres lower
    for (let k = 0; k < 13; k++) await page.mouse.move(672 + (k % 2), 426);
    await page.mouse.up();
    const isRead = (from, isBack) =>
      page.waitForFunction(
        ([h, back]) => {
          const now = parseFloat(document.getElementById('roH').textContent);
          return back ? Math.abs(now - h) <= 1 : now > h + 3;
        },
        [from, isBack],
        {timeout: 20000},
      );
    await isRead(flat, false);
    await page.keyboard.press('Control+z');
    await isRead(flat, true);
    check('readout3D', true, [flat, await height3D()]);

    // a new sketch starts with drawing, a reopened one with «Рука»
    await page.click('#v2d');
    await page.evaluate(() => window.__kartograf.newSketch(256, 40, 1, 'Эскиз'));
    check('newSketch', (await state()).tool === 'sk_land', (await state()).tool);
    await page.mouse.move(700, 350);
    await page.mouse.down();
    for (const [x, y] of [
      [800, 340],
      [850, 440],
      [700, 350],
    ])
      await page.mouse.move(x, y, {steps: 6});
    await page.mouse.up();
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'pending');
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
    await page.reload();
    await page.waitForSelector('#skSteps:not([hidden])');
    check('reopenedSketch', (await state()).tool === 'hand', (await state()).tool);
  } catch (e) {
    errors.push(e.stack);
  } finally {
    await browser.close();
    console.log(JSON.stringify({...out, errors}, null, 1));
  }
})();
