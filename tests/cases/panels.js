// The editor's panels: all relief tools in their group, the actions and the settings of a settlement in «Свойства»,
// the layer groups with the note on hidden markers, and names that fit at small window sizes in both languages.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const ui = require('../ui');

const SIZES = [
  [1366, 768],
  [960, 800],
];
const COMMON = ['terrain', 'raise', 'smooth', 'flatten', 'peak', 'ridge'];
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
  /** A closed panel gives its room to the map a frame later: until then a place on the screen is the old one. */
  const whenMapIsStill = (page) =>
    page.evaluate(async () => {
      const look = () => {
        const {left, top, width, height} = document.getElementById('view').getBoundingClientRect();
        const {x, y, zoom} = window.__kartograf.camera();
        return [left, top, width, height, x, y, zoom].join();
      };
      const started = performance.now();
      let [last, frames] = [look(), 0];
      while (frames < 5) {
        await new Promise(requestAnimationFrame);
        const now = look();
        frames = now === last ? frames + 1 : 0;
        last = now;
        if (performance.now() - started > 5000) throw new Error(`the map keeps moving: ${now}`);
      }
    });
  const clickAstera = async (page) => {
    await whenMapIsStill(page);
    await page.mouse.click(...(await ui.placeOf(page, 'Астера')));
    await ui.openPropsTab(page, 'selection'); // a panel closed by hand stays closed
    await page.waitForSelector('#selectionPane', {state: 'visible'});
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
  const ACTIONS = ['townFocus', 'townScene', 'townPng'];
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
        await ui.openGroup(page, 'relief');
        const cut = await cutNames(page, '#groupList .n, #toolList .n');
        check(`namesFit ${at}`, !cut.length, cut);

        await clickAstera(page);
        check(`selectTool ${at}`, (await toolOf(page)) === 'select', await toolOf(page));
        const inCard = await covered(page, ACTIONS);
        check(`cardActions ${at}`, !inCard.length, inCard);
        // the panel scrolls: its actions come into view and are open to a click
        const behind = [];
        for (const id of ACTIONS) {
          await page.locator('#' + id).scrollIntoViewIfNeeded();
          behind.push(...(await covered(page, [id])));
        }
        check(`actionsReachable ${at}`, !behind.length, behind);
        // and so are those of the settings, which scroll into view
        for (const id of ['townApply', 'townVariant', 'townDrop']) {
          await page.locator('#' + id).scrollIntoViewIfNeeded();
          check(`${id} ${at}`, !(await covered(page, [id])).length, id);
        }
        const wide = await cutNames(page, '#props button, #props dt');
        check(`labelsFit ${at}`, !wide.length, wide);
        await page.screenshot({path: path.join(dir, `panels_town_${lang}_${width}.png`)});
        await page.context().close();
      }

    const page = await open(1366, 768, 'ru');
    const tool = () => toolOf(page);
    const relief = await ui.listTools(page, 'relief');
    check(
      'allReliefTools',
      relief.sort().join() === [...COMMON, ...Object.keys(RARE)].sort().join(),
      relief,
    );
    for (const [id, key] of Object.entries(RARE)) {
      await page.keyboard.press(key);
      // the armed tool is pressed in its group
      const shown = await page.locator('#toolList [aria-pressed="true"]').getAttribute('data-tool');
      check(`key ${id}`, (await tool()) === id && shown === id, shown);
    }
    for (const id of relief) {
      await ui.pickTool(page, id);
      check(`click ${id}`, (await tool()) === id, await tool());
    }
    await page.keyboard.press('Escape');

    // the settlement: its three views, and removing it is one undo step
    await clickAstera(page);
    const labels = await page.locator('#cardActions button').allTextContents();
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
    await page.click('#townDrop');
    check('dropped', (await count()) === before - 1, null);
    await page.click('#undoBtn');
    check('dropUndone', (await count()) === before, null);
    await ui.closeProps(page);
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
      groups.join() === 'Что видно,Высоты и размеры,Где строить и сажать,3D-вид',
      groups,
    );
    const hiddenNote = '#mapNotes .hiddennote';
    check('noNote', !(await page.isVisible(hiddenNote)), null);
    await ui.openLayers(page);
    await page.uncheck('#showStruct');
    await page.screenshot({path: path.join(dir, 'panels_hidden.png')});
    check('noteWhenOpen', await page.isVisible(hiddenNote), null);
    await page.waitForFunction(() => window.__kartograf.saveInfo().state !== 'pending');
    await page.reload(); // with the layers open
    await ui.whenReady(page);
    check('layersStay', await page.isVisible('#mapOpts'), null);
    await ui.closeStructure(page);
    check('noteWhenClosed', await page.isVisible(hiddenNote), null);
    await page.screenshot({path: path.join(dir, 'panels_hidden_closed.png')});
    await page.click(hiddenNote);
    await ui.chooseItem(page, 'Показать все');
    check('noteGone', !(await page.isVisible(hiddenNote)), null);
    await ui.openLayers(page);
    check('markersBack', await page.isChecked('#showStruct'), null);
    await ui.closeStructure(page);
    await clickAstera(page);
    await page.context().close();
  } catch (e) {
    errors.push(e.stack);
  } finally {
    await browser.close();
    console.log(JSON.stringify({...out, errors}, null, 1));
  }
})();
