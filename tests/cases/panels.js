// The editor's panels: six relief tools and «Ещё», the actions of a settlement that never scroll away, the layer
// groups with the note on hidden markers, and names that fit at small window sizes in both languages.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

const SIZES = [
  [1366, 768],
  [1024, 640],
];
const FIRST = ['terrain', 'raise', 'smooth', 'flatten', 'peak', 'ridge'];
const RARE = {rock: 'j', rough: 'u', erode: 'w', terrace: 't', cliff: 'c', canyon: 'k'};
const TABS = ['tabNature', 'tabWater', 'tabCover', 'tabStruct', 'tabRegions'];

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
    await page.waitForSelector('#tool-terrain', {state: 'attached'}); // a phone hides the panel
    await page.waitForTimeout(900); // the first fit is repeated when the fonts are ready
    return page;
  };
  const rail = (page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('#rail .tool[id^="tool-"]')].map((b) => b.id.slice(5)),
    );
  const clickAstera = async (page) => {
    const at = await page.evaluate(() => {
      const k = window.__kartograf;
      const p = k.world().pois.find((q) => q.name === 'Астера');
      return k.screenOf(p.x, p.y);
    });
    await page.mouse.click(...at);
    await page.waitForSelector('#townApply');
  };

  try {
    for (const lang of ['ru', 'en'])
      for (const [width, height] of SIZES) {
        const page = await open(width, height, lang);
        const at = `${lang} ${width}`;
        const cut = [];
        await page.click('#moreTools');
        for (const id of TABS) {
          await page.click('#' + id);
          cut.push(
            ...(await page.evaluate(() =>
              [...document.querySelectorAll('#rail .n')]
                .filter((n) => n.scrollWidth > n.clientWidth)
                .map((n) => n.textContent),
            )),
          );
        }
        check(`namesFit ${at}`, !cut.length, cut);
        await page.click('#tabNature');
        await page.click('#moreTools');

        await clickAstera(page);
        const tabs = await page.evaluate(() =>
          [...document.querySelectorAll('#tabsRow [aria-pressed="true"]')].map((b) => b.id),
        );
        check(`townTab ${at}`, tabs.join() === 'tabStruct', tabs);
        // the actions are in view and open to a click at every scroll position
        const places = await page.evaluate(() => {
          const panel = document.querySelector('.inspector');
          const found = [];
          const last = panel.scrollHeight - panel.clientHeight;
          for (let k = 0; k <= 6; k++) {
            panel.scrollTop = (last * k) / 6;
            for (const id of ['townApply', 'townFocus', 'townScene', 'townPng']) {
              const button = document.getElementById(id);
              const r = button.getBoundingClientRect();
              const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              if (top !== button) found.push(`${id} at ${k}`);
            }
          }
          // scrolled to the end, the pinned block covers no field
          const drop = document.getElementById('townDrop').getBoundingClientRect();
          const pinned = document.getElementById('panelActions').getBoundingClientRect();
          return {found, isClear: drop.bottom <= pinned.top, isLong: last > 0};
        });
        check(`actionsPinned ${at}`, !places.found.length && places.isClear, places);
        const wide = await page.evaluate(() =>
          [...document.querySelectorAll('#panelActions button, #toolBadge, #layersToggle')]
            .filter((b) => b.scrollWidth > b.clientWidth + 1)
            .map((b) => b.textContent),
        );
        check(`labelsFit ${at}`, !wide.length, wide);
        await page.screenshot({path: path.join(dir, `panels_town_${lang}_${width}.png`)});
        await page.context().close();
      }

    const page = await open(1366, 768, 'ru');
    const tool = () => page.evaluate(() => window.__kartograf.tool());
    check('sixTools', (await rail(page)).join() === FIRST.join(), await rail(page));
    // a shortcut works while the rare tools are folded, and the chosen one is in view
    for (const [id, key] of Object.entries(RARE)) {
      await page.keyboard.press(key);
      const shown = await rail(page);
      check(`folded ${id}`, (await tool()) === id && shown.join() === [...FIRST, id].join(), shown);
    }
    await page.keyboard.press('Escape');
    await page.focus('#moreTools');
    await page.keyboard.press('Enter');
    check(
      'moreKeepsFocus',
      await page.evaluate(() => document.activeElement.id === 'moreTools'),
      0,
    );
    for (const id of [...FIRST, ...Object.keys(RARE)]) {
      await page.click('#tool-' + id);
      check(`click ${id}`, (await tool()) === id, await tool());
    }
    await page.reload();
    await page.waitForSelector('#tool-canyon');
    check('unfoldedAfterReload', (await rail(page)).length === 12, await rail(page));
    await page.click('#moreTools');

    // the settlement: its three views, and removing it is one undo step
    await clickAstera(page);
    const labels = await page.locator('#panelActions button').allTextContents();
    check(
      'actionLabels',
      ['Показать на карте', 'Показать в 3D', 'Сохранить план (PNG)'].every((t) =>
        labels.includes(t),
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

    // layers: groups, the note on hidden markers, the remembered state
    const groups = await page.locator('.layergroup h3').allTextContents();
    check('layerGroups', groups.join() === 'Вид,Содержимое,Анализ', groups);
    check('noNote', !(await page.isVisible('#hiddenNote')), null);
    await page.uncheck('#showStruct');
    await page.screenshot({path: path.join(dir, 'panels_hidden.png')});
    await page.click('#layersToggle');
    await page.waitForFunction(() => window.__kartograf.saveInfo().state !== 'pending');
    await page.reload();
    await page.waitForSelector('#tool-terrain');
    const isFolded = () =>
      page.evaluate(() => document.getElementById('mapOpts').classList.contains('collapsed'));
    check('foldedAfterReload', await isFolded(), null);
    check('noteWhenFolded', await page.isVisible('#hiddenNote'), null);
    await page.screenshot({path: path.join(dir, 'panels_hidden_folded.png')});
    await page.click('#layersToggle');
    check('noteWhenOpen', await page.isVisible('#hiddenNote'), null);
    await page.reload();
    await page.waitForSelector('#tool-terrain');
    check('openAfterReload', !(await isFolded()), null);
    await page.check('#showStruct');
    check('noteGone', !(await page.isVisible('#hiddenNote')), null);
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
      const r = document.querySelector('.actionsMap').getBoundingClientRect();
      const badge = document.getElementById('toolBadge').getBoundingClientRect();
      return {right: r.right, badge: badge.right, width: badge.width, screen: innerWidth};
    });
    check('phoneBar', bar.right <= bar.screen && bar.badge <= bar.right && bar.width > 40, bar);
    await phone.screenshot({path: path.join(dir, 'panels_phone.png')});
  } catch (e) {
    errors.push(e.stack);
  } finally {
    await browser.close();
    console.log(JSON.stringify({...out, errors}, null, 1));
  }
})();
