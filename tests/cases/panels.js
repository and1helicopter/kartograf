// The editor's panels: all relief tools in the launcher, the actions of a settlement in its card and in the settings,
// the layer groups with the note on hidden markers, and names that fit at small window sizes in both languages.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const ui = require('../ui');

const SIZES = [
  [1366, 768],
  [1024, 640],
];
const FIRST = ['terrain', 'raise', 'smooth', 'flatten', 'peak', 'ridge'];
const RARE = {rock: 'j', rough: 'u', erode: 'w', terrace: 't', cliff: 'c', canyon: 'k'};

(async () => {
  const dir = process.argv[2];
  const errors = [];
  const out = {};
  const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  const check = (name, isOk, got) => {
    out[name] = got;
    if (!isOk) errors.push(`${name}: ${JSON.stringify(got)}`);
  };
  const open = async (width, height, lang) => {
    const context = await browser.newContext({locale: 'ru-RU', viewport: {width, height}});
    await context.addInitScript((l) => localStorage.setItem('kartograf.lang', l), lang);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await ui.whenReady(page);
    return page;
  };
  const clickAstera = async (page) => {
    await page.mouse.click(...(await ui.placeOf(page, 'Астера')));
    await page.waitForSelector('#objectCard', {state: 'visible'});
  };
  const toolOf = (page) => page.evaluate(() => window.__kartograf.tool());
  const cutNames = (page, selector) =>
    page.evaluate(
      (names) =>
        [...document.querySelectorAll(names)]
          .filter((n) => n.checkVisibility() && n.scrollWidth > n.clientWidth + 1)
          .map((n) => n.textContent),
      selector,
    );
  const ACTIONS = ['cardEdit', 'townFocus', 'townScene', 'townPng'];
  /** Which of the buttons are not open to a click right now. */
  const covered = (page, ids) =>
    page.evaluate(
      (buttons) =>
        buttons.filter((id) => {
          const button = document.getElementById(id);
          const r = button.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !button.contains(top);
        }),
      ids,
    );

  try {
    for (const lang of ['ru', 'en'])
      for (const [width, height] of SIZES) {
        const page = await open(width, height, lang);
        const at = `${lang} ${width}`;
        await ui.openLauncher(page);
        const cut = await cutNames(page, '#launcher .n, #launcher h3');
        check(`namesFit ${at}`, !cut.length, cut);
        await ui.closeLauncher(page);

        await clickAstera(page);
        check(`selectTool ${at}`, (await toolOf(page)) === 'select', await toolOf(page));
        const inCard = await covered(page, ACTIONS);
        check(`cardActions ${at}`, !inCard.length, inCard);
        await page.click('#cardEdit');
        // with the settings open and at every scroll position the actions of the card stay open to a click
        const behind = [];
        for (let k = 0; k <= 6; k++) {
          await page.evaluate((step) => {
            const panel = document.getElementById('inspector');
            panel.scrollTop = ((panel.scrollHeight - panel.clientHeight) * step) / 6;
          }, k);
          behind.push(...(await covered(page, ACTIONS)).map((id) => `${id} at ${k}`));
        }
        check(`actionsReachable ${at}`, !behind.length, behind);
        // and so are those of the settings, which scroll into view
        for (const id of ['townApply', 'townVariant', 'townDrop']) {
          await page.locator('#' + id).scrollIntoViewIfNeeded();
          check(`${id} ${at}`, !(await covered(page, [id])).length, id);
        }
        const wide = await cutNames(
          page,
          '#objectCard .btn, #inspector .btn, #dock .n, #layersToggle',
        );
        check(`labelsFit ${at}`, !wide.length, wide);
        await page.screenshot({path: path.join(dir, `panels_town_${lang}_${width}.png`)});
        await page.context().close();
      }

    const page = await open(1366, 768, 'ru');
    const tool = () => toolOf(page);
    const relief = await ui.listTools(page, 'relief');
    check('allReliefTools', relief.join() === [...FIRST, ...Object.keys(RARE)].join(), relief);
    for (const [id, key] of Object.entries(RARE)) {
      await page.keyboard.press(key);
      // the armed tool stands in the dock under its name
      const shown = await page
        .locator('#quickTools [aria-pressed="true"]')
        .getAttribute('data-tool');
      check(`key ${id}`, (await tool()) === id && shown === id, shown);
    }
    for (const id of relief) {
      await ui.pickTool(page, id);
      check(`click ${id}`, (await tool()) === id, await tool());
    }
    await page.keyboard.press('Escape');

    // the settlement: its three views, and removing it is one undo step
    await clickAstera(page);
    const labels = await page.locator('#objectCard .cardactions button').allTextContents();
    check(
      'actionLabels',
      ['Показать на карте', 'Показать в 3D', 'Сохранить план (PNG)'].every((t) =>
        labels.some((label) => label.trim() === t),
      ),
      labels,
    );
    const count = () => page.evaluate(() => window.__kartograf.state().towns);
    const zoom = await page.evaluate(() => window.__kartograf.zoom());
    const before = await count();
    await page.click('#cardEdit');
    await page.click('#townDrop');
    check('dropped', (await count()) === before - 1, null);
    await page.click('#undoBtn');
    check('dropUndone', (await count()) === before, null);
    await ui.closeInspector(page);
    await clickAstera(page);
    await page.click('#townFocus');
    check('zoomFromCard', (await page.evaluate(() => window.__kartograf.zoom())) > zoom * 5, null);
    await page.click('#townScene');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    const [cx, cy] = await page.evaluate(() => {
      const t = window.__kartograf.world().towns.find((q) => q.name === 'Астера');
      const r = document.getElementById('view3d').getBoundingClientRect();
      const [x, y] = window.__kartograf.project3D(t.x, t.y);
      return [(x - r.left) / r.width, (y - r.top) / r.height];
    });
    check('townIn3D', cx > 0.3 && cx < 0.7 && cy > 0.2 && cy < 0.8, [cx, cy]);
    await page.screenshot({path: path.join(dir, 'panels_town3d.png')});
    await page.click('#v2d');

    // layers: groups by purpose, closed at every start, the note on hidden markers
    const groups = await page.locator('.layergroup h3').allTextContents();
    check(
      'layerGroups',
      groups.join() === 'Что видно,Высоты и размеры,Где строить и сажать',
      groups,
    );
    check('noNote', !(await page.isVisible('#hiddenNote')), null);
    await ui.openLayers(page);
    await page.uncheck('#showStruct');
    await page.screenshot({path: path.join(dir, 'panels_hidden.png')});
    check('noteWhenOpen', await page.isVisible('#hiddenNote'), null);
    await page.waitForFunction(() => window.__kartograf.saveInfo().state !== 'pending');
    await page.reload(); // with the layers open
    await ui.whenReady(page);
    check('closedAfterReload', !(await page.isVisible('#mapOpts')), null);
    check('noteWhenClosed', await page.isVisible('#hiddenNote'), null);
    await page.screenshot({path: path.join(dir, 'panels_hidden_closed.png')});
    await page.click('#hiddenNote');
    check('noteGone', !(await page.isVisible('#hiddenNote')), null);
    await ui.openLayers(page);
    check('markersBack', await page.isChecked('#showStruct'), null);
    await ui.closeLayers(page);
    await clickAstera(page);
    await page.context().close();

    // a phone: nothing sticks out, the map stays usable
    const phone = await open(390, 844, 'ru');
    check(
      'phone',
      await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      null,
    );
    await phone.keyboard.press('b');
    const bar = await phone.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const [history, name] = [box('#historyBar'), box('#quickTools [aria-pressed="true"]')];
      const dock = box('#dock');
      return {history: history.right, name: name.right, width: name.width, dock: dock.right};
    });
    const isInside = bar.history <= 390 && bar.dock <= 390 && bar.name <= bar.dock;
    check('phoneBar', isInside && bar.width > 40, bar);
    await phone.screenshot({path: path.join(dir, 'panels_phone.png')});
  } catch (e) {
    errors.push(e.stack);
  } finally {
    await browser.close();
    console.log(JSON.stringify({...out, errors}, null, 1));
  }
})();
