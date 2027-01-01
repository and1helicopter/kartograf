// The dialogs: new world, export, settings, project, guide, and what all of them share – they stay inside the window,
// keep their actions in view, hold the focus and give it back.
const {startSession, settle} = require('../session');
const ui = require('../ui');

const LAPTOPS = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [960, 640],
];
const TEMPLATES = 9;

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);

  /** What is wrong with the open dialog: parts outside the window, actions out of view, page scroll. */
  const faults = (page) =>
    page.evaluate(() => {
      const dialog = document.querySelector('.modal:not([hidden]) .dialog');
      const box = dialog.getBoundingClientRect();
      const isInside = (r) =>
        r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      const list = [];
      if (!isInside(box)) list.push('the dialog leaves the window');
      const parts = dialog.querySelectorAll('h3, .dlghead button, .actions button');
      for (const part of parts) {
        if (!part.offsetParent) continue;
        const r = part.getBoundingClientRect();
        const isSeen = isInside(r) && r.bottom <= box.bottom && r.top >= box.top;
        const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!isSeen || !part.contains(top)) list.push(`not in view: ${part.textContent}`);
        if (part.scrollWidth > part.clientWidth + 1) list.push(`cut: ${part.textContent}`);
      }
      for (const body of dialog.querySelectorAll('.dlgbody')) {
        if (body.scrollWidth > body.clientWidth + 1) list.push('the content scrolls sideways');
      }
      return list;
    });

  const unfold = (page) =>
    page.evaluate(() =>
      document.querySelectorAll('.modal:not([hidden]) details').forEach((d) => (d.open = true)),
    );
  const closeDialog = async (page) => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal:not([hidden])'));
  };

  // every dialog by the way a person opens it, and the control that has the focus afterwards
  const DIALOGS = {
    file: ui.openNewWorld,
    exportBtn: (page) => page.click('#exportBtn'),
    settings: ui.openSettings,
    help: ui.openGuide,
    projectMenu: ui.openProject,
  };

  /** Tab goes round inside the dialog in both directions. */
  async function staysInside(page) {
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 45; i++) await page.keyboard.press(key);
      const isInside = await page.evaluate(
        () => !!document.activeElement.closest('.modal:not([hidden])'),
      );
      if (!isInside) return false;
    }
    return true;
  }

  /** AC-31 */
  async function shared() {
    const page = await open();
    for (const [button, openDialog] of Object.entries(DIALOGS)) {
      for (const [width, height] of [LAPTOPS[1], LAPTOPS[4]]) {
        await page.setViewportSize({width, height});
        await settle(page); // the panels take their places in the new window
        await openDialog(page);
        await unfold(page);
        await settle(page);
        const found = await faults(page);
        check(`${button} ${width}`, !found.length, found);
        await shot(page, `dialogs_${button}_${width}`);
        check(`${button} ${width} holds Tab`, await staysInside(page));
        await closeDialog(page);
        const focus = await page.evaluate(() => {
          const {id, dataset} = document.activeElement;
          return id || dataset.menu;
        });
        check(`${button} ${width} returns the focus`, focus === button, focus);
      }
    }
    await ui.openSettings(page);
    await page.mouse.click(5, 300);
    check('a press outside closes', !(await page.isVisible('#setModal')));
  }

  /** The question above another dialog, and the region dialog. */
  async function questions() {
    const page = await open({size: [960, 640]});
    await page.fill('#mapName', 'Проба');
    await ui.openNewWorld(page);
    await page.click('#newCreate');
    await page.waitForSelector('#askModal', {state: 'visible'});
    const question = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('#askModal button')];
      return boxes
        .filter((b) => b.offsetParent)
        .every((b) => b.getBoundingClientRect().bottom < 640);
    });
    check('the question is in view', question && (await staysInside(page)));
    await page.click('#askCancel');
    const focus = await page.evaluate(() => document.activeElement.id);
    check('the question returns the focus', focus === 'newCreate', focus);
    await closeDialog(page);

    await ui.pickTool(page, 'region');
    const [from, to] = await page.evaluate(() =>
      [
        [200, 200],
        [280, 280],
      ].map((at) => window.__kartograf.screenOf(...at)),
    );
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, {steps: 5});
    await page.mouse.up();
    await page.waitForSelector('#regionModal', {state: 'visible'});
    const found = await faults(page);
    check('region dialog', !found.length, found);
    await shot(page, 'dialogs_region');
    await closeDialog(page);
  }

  /** AC-27 */
  async function newWorld() {
    const page = await open();
    await ui.openGroup(page, 'generate');
    const ms = await page.evaluate(async () => {
      const start = performance.now();
      document.querySelector('[data-command="newWorld"]').click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return performance.now() - start;
    });
    check('new world opens quickly', ms < 300, Math.round(ms));
    const pictures = await page.evaluate(() =>
      [...document.querySelectorAll('#tplOpts img')].map((image) => ({
        source: image.src,
        isDrawn: image.complete && image.naturalWidth > 0,
      })),
    );
    const sources = new Set(pictures.map((p) => p.source));
    check(
      'nine different pictures',
      sources.size === TEMPLATES && pictures.every((p) => p.isDrawn),
      sources.size,
    );
    for (const [width, height] of LAPTOPS) {
      await page.setViewportSize({width, height});
      await settle(page);
      const found = await faults(page);
      check(`new world ${width}`, !found.length, found);
    }
    // the picture chosen by the user takes the place of the example
    await page.click('[data-tpl="image"]');
    const example = await page.getAttribute('#newPicture', 'src');
    const picture = await page.locator('#tplOpts').screenshot();
    await page.setInputFiles('#imgFile', {name: 'a.png', mimeType: 'image/png', buffer: picture});
    const own = await page.getAttribute('#newPicture', 'src');
    check('the chosen picture is shown', own.startsWith('blob:') && own !== example, own);
    // an edited map is kept when another one takes its place
    await closeDialog(page);
    await page.fill('#mapName', 'Прежняя');
    await ui.openNewWorld(page);
    await page.click('[data-tpl="archipelago"]');
    await page.fill('#newName', 'Острова');
    await page.click('#newCreate');
    await page.click('#askGo');
    await page.waitForFunction(() => window.__kartograf.state().name === 'Острова');
    await ui.runFromMenu(page, 'file', 'keptMaps');
    const kept = page.locator('#recoveryList .projrow', {hasText: 'Заменённая карта'});
    await kept.first().waitFor();
    check('earlier maps', (await kept.first().textContent()).includes('Прежняя'));
    await shot(page, 'dialogs_new_earlier');
  }

  const summary = (page) =>
    page.evaluate(() => ({
      text: document.querySelector('.exsummary').innerText,
      files: [...document.querySelectorAll('#exContents code')].map((c) => c.textContent),
    }));

  /** AC-28: the summary names what the archive holds. */
  async function exportSummary() {
    const page = await open({size: [1366, 768]});
    // the sea takes the land under a settlement
    const [townX, townY] = await page.evaluate(() => {
      const {elev, N, towns} = window.__kartograf.world();
      const {x, y} = towns.find((town) => town.name === 'Астера');
      for (let row = -6; row <= 6; row++) {
        const start = (Math.round(y) + row) * N + Math.round(x) - 6;
        elev.fill(-40, start, start + 13);
      }
      return [x, y];
    });
    await page.click('#exportBtn');
    await ui.chooseExportTarget(page, 'godot');
    await page.click('#exMore summary');
    const shown = await summary(page);
    check('summary of Godot', /1024 × 1024/.test(shown.text), shown);
    const [download] = await Promise.all([
      page.waitForEvent('download', {timeout: 60000}),
      page.click('#exGo'),
    ]);
    const names = require('node:fs').readFileSync(await download.path(), 'latin1');
    const missing = shown.files.filter((file) => !names.includes(file.replace('*', '')));
    check('the archive holds what the summary names', !missing.length, missing);
    check('no importer for Godot', !names.includes('.unitypackage'));
    await page.uncheck('#exGlb');
    const without = await summary(page);
    check('an option leaves the summary', !without.files.includes('terrain_preview.glb'));

    await shot(page, 'dialogs_export_warning');
    await page.click('#worldReview .linkbtn');
    check('the warning closes the dialog', !(await page.isVisible('#exportModal')));
    const [x, y] = await page.evaluate((at) => window.__kartograf.screenOf(...at), [townX, townY]);
    check('the warning leads to the place', x > 200 && x < 1166 && y > 60 && y < 700, [x, y]);
  }

  /**
   * AC-28, AC-34: the pixel size in the field and in the summary follows the high-resolution box at once. It is a
   * field's value, which the page's translator does not reach. A language change renews it, so it is read before.
   */
  async function exportUnits() {
    const page = await open({size: [1366, 768], lang: 'en'});
    const sizes = () =>
      page.evaluate(() => [
        document.querySelector('#exPx').value,
        document.querySelector('#exFacts').lastElementChild.textContent,
      ]);
    const checkSizes = async (name, expected) => {
      const shown = await sizes();
      check(
        name,
        shown.every((text) => text === expected),
        shown,
      );
    };
    await page.click('#exportBtn');
    await page.click('#exMore summary');
    // the sample: 92 km as 1025 points, or as tiles
    for (const [name, isHiRes, size] of [
      ['high resolution', true, '8.2'],
      ['switched off', false, '90'],
      ['switched back on', true, '8.2'],
    ]) {
      await page.setChecked('#exHi', isHiRes);
      await checkSizes(`pixel size, ${name}`, `${size} m`);
      await page.evaluate(() => window.__kartograf.setLang('ru'));
      await checkSizes(`pixel size in Russian, ${name}`, `${size} м`);
      await page.evaluate(() => window.__kartograf.setLang('en'));
    }
  }

  /** AC-29 */
  async function settings() {
    const page = await open({size: [1366, 768]});
    const scroll = () =>
      page.evaluate(() => {
        const body = document.querySelector('#setModal .dlgbody');
        return body.scrollHeight - body.clientHeight;
      });
    for (const section of ['setLook', 'setGrid']) {
      await ui.openSettings(page, section);
      check(`${section} needs no scroll`, (await scroll()) <= 0, await scroll());
    }
    await page.click('#setAids');
    check('the settings lead to the grid', await page.isVisible('#aids #gridLabels'));
    check('and close', !(await page.isVisible('#setModal')));
    await page.click('#aids [data-panel-close]');
    await ui.openLayers(page);
    await page.click('#gridSettings');
    check('layers lead to the grid', await page.isVisible('#aids #gridLabels'));
    await page.click('#gridLabels [value="km"]');
    await page.click('#aids [data-panel-close]');

    await ui.openProject(page);
    await page.fill('#docName', 'Новое имя');
    await page.fill('#worldKm', '50');
    await page.press('#worldKm', 'Tab');
    const {name, km} = await page.evaluate(() => window.__kartograf.state());
    check('the project dialog changes the map', name === 'Новое имя' && km === 50, {name, km});
    check('the save state is told', (await page.textContent('#docSaved')).includes('Изменён'));
    await page.click('#docSave');
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#saveWays [data-way="download"]'),
    ]);
    check('the project file', file.suggestedFilename().endsWith('.kartograf.json'));
  }

  /** AC-30, in one language */
  async function guide(lang, word, title) {
    const page = await open({lang});
    const sections = () => page.locator('#guideNav button').allTextContents();
    await ui.openGuide(page);
    const all = await sections();
    await page.fill('#guideFind', word);
    const found = await sections();
    const texts = [];
    for (let i = 0; i < found.length; i++) {
      await page.locator('#guideNav button').nth(i).click();
      texts.push(await page.textContent('#guideText'));
    }
    const isTrue = texts.length && texts.every((text) => text.toLowerCase().includes(word));
    check(`${lang} filter`, isTrue && found.length < all.length, found);
    await page.fill('#guideFind', '');
    check(`${lang} filter cleared`, (await sections()).length === all.length);
    await page.click('#guideKeys');
    check(`${lang} keys in one click`, await page.isVisible('#guideText table.keys'));
    await closeDialog(page);
    await ui.pickTool(page, 'canyon');
    await ui.openProps(page);
    await page.click('#toolHelp');
    const heading = await page.textContent('#guideText h4');
    check(`${lang} help of the tool`, heading === title, heading);
  }

  const parts = {
    shared,
    questions,
    newWorld,
    exportSummary,
    exportUnits,
    settings,
    guideRu: () => guide('ru', 'каньон', 'Обрывы и каньоны'),
    guideEn: () => guide('en', 'canyon', 'Cliffs and canyons'),
  };
  await run(parts);
})();
