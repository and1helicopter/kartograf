// «Свойства» of a selected object: its facts, its actions, its name, the ways to let it go, and the proposals of the
// generator.
const fs = require('node:fs');
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);

  const isShown = (page) => page.isVisible('#selectionPane');
  const select = async (page, name) => {
    await page.mouse.click(...(await ui.placeOf(page, name)));
    await page.waitForSelector('#selectionPane', {state: 'visible'});
  };
  const facts = (page) =>
    page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('#cardFacts div')].map((row) => [
          row.querySelector('dt').textContent,
          row.querySelector('dd').textContent,
        ]),
      ),
    );
  /** Puts an object of a type on the map and returns its place in cells. */
  const addObject = (page, object) =>
    page.evaluate((extra) => {
      window.__kartograf
        .world()
        .pois.push({type: 'ruins', name: 'Руины', x: 260, y: 300, ...extra});
    }, object);

  /** AC-20 for a settlement */
  async function settlement() {
    const page = await open({size: [1366, 768]});
    const camera = JSON.stringify(await read.camera(page));
    await select(page, 'Астера');
    check('camera stays', JSON.stringify(await read.camera(page)) === camera);
    const town = await page.evaluate(() => {
      const app = window.__kartograf;
      const {buildings, population, x, y} = app.world().towns.find((t) => t.name === 'Астера');
      return {buildings: buildings.length, population, height: Math.round(app.elevAt(x, y))};
    });
    const shown = await facts(page);
    const isTrue =
      shown['Зданий'] === String(town.buildings) &&
      shown['Жителей'] === `≈ ${town.population}` &&
      shown['Над морем'] === `${town.height} м`;
    check('facts of a settlement', isTrue, {shown, town});
    await shot(page, 'cards_town');

    await page.fill('#cardName', 'Новая Астера');
    await page.press('#cardName', 'Enter');
    const names = await page.evaluate(() => {
      const {towns, pois} = window.__kartograf.world();
      return [towns, pois].map((list) => list.some(({name}) => name === 'Новая Астера'));
    });
    check('renamed with its marker', names.every(Boolean), names);
    check('one step of undo', (await read.undoN(page)) === 1);
    await page.click('#undoBtn');
    check('name undone', (await page.inputValue('#cardName')) === 'Астера');

    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#townPng').then(() => page.click('#imageSave'))]);
    const png = fs.readFileSync(await file.path());
    check('plan', png.readUInt32BE(16) === 2048 && png.length > 70000, png.length);
    const {zoom} = await read.camera(page);
    await page.click('#townFocus');
    await settle(page);
    check('shown on the map', (await read.camera(page)).zoom > zoom * 5);
    check('and it stays selected', await isShown(page));
    await page.click('#townScene');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    const at = await page.evaluate(() => {
      const app = window.__kartograf;
      const {x, y} = app.world().towns.find((t) => t.name === 'Астера');
      const box = document.getElementById('view3d').getBoundingClientRect();
      const [px, py] = app.project3D(x, y);
      return [(px - box.left) / box.width, (py - box.top) / box.height];
    });
    check('centred in 3D', at[0] > 0.3 && at[0] < 0.7 && at[1] > 0.2 && at[1] < 0.8, at);
  }

  /** AC-20 for an object, and deleting it */
  async function object() {
    const page = await open({size: [1366, 768]});
    await addObject(page, {});
    await select(page, 'Руины');
    const wanted = await page.evaluate(() => Math.round(window.__kartograf.elevAt(260, 300)));
    const shown = await facts(page);
    const isTrue = shown['Над морем'] === `${wanted} м` && !!shown['Биом'];
    check('facts of an object', isTrue, shown);
    check('kind', (await page.textContent('#toolTitle')) === 'Руины');
    check('no plan to save', !(await page.isVisible('#townPng')));
    check('no plan of ruins', !(await page.isVisible('#townFromPoi')));
    await page.click('#poiDel');
    check('deleting lets it go', !(await isShown(page)));
    check('and leaves the tool', (await read.tool(page)) === 'select');
    await addObject(page, {type: 'city', name: 'Без плана', x: 270, y: 330});
    await select(page, 'Без плана');
    check('a city without a plan offers one', await page.isVisible('#townFromPoi'));
  }

  /** The ways to let a selected object go; closing the panel is not one of them. */
  async function letGo() {
    const page = await open({size: [1366, 768]});
    await addObject(page, {name: 'Руины', x: 200, y: 330});
    const isSelected = async () =>
      page.evaluate(() => document.getElementById('cardName').checkVisibility());
    await select(page, 'Руины');
    await ui.closeProps(page);
    await page.click('#propsBtn');
    check('the panel closes and shows it again', await isSelected());
    const ways = {
      Esc: () => page.keyboard.press('Escape'),
      ground: async () => page.mouse.click(...(await read.screenOf(page, 300, 60))),
      'a drawing tool': () => page.keyboard.press('b'),
    };
    for (const [name, leave] of Object.entries(ways)) {
      await page.keyboard.press('h');
      await select(page, 'Руины');
      await leave();
      const tool = await read.tool(page);
      const wanted = name === 'a drawing tool' ? 'terrain' : 'select';
      check(`let go by ${name}`, !(await isShown(page)) && tool === wanted, tool);
    }
    await page.keyboard.press('h');
    await select(page, 'Руины');
    await ui.openSpace(page, 'atlas');
    check('another workspace does not show it', !(await isShown(page)));
    await ui.openSpace(page, 'map');
    check('and the map gives it back', await isShown(page));
    check('nothing is edited', (await read.undoN(page)) === 0);
  }

  /** The places marked by the generator */
  async function proposals() {
    const page = await open({size: [1366, 768]});
    const count = () => page.evaluate(() => window.__kartograf.proposals().length);
    await ui.openNewWorld(page);
    await page.click('[data-tpl="rings"]');
    await page.click('#newCreate');
    await page.waitForFunction(
      () => /Мир «Кольца» готов/.test(document.getElementById('toast').textContent),
      null,
      {timeout: 300000},
    );
    const all = await count();
    const note = await page.textContent('#propNote');
    check('number of proposals', all > 0 && note.includes(String(all)), [all, note]);
    await page.click('#propOpen');
    check('their list opens', await page.isVisible('#propList .prop'));
    await shot(page, 'cards_proposals');
    await page.click('#propList .prop:nth-child(1) [data-add]');
    const less = await count();
    const rest = await page.textContent('#propNote');
    check('one group is added', less < all && rest.includes(String(less)), [less, rest]);
    await page.click('#propAll');
    check('all are added', (await count()) === 0 && !(await page.isVisible('#propNote')));
    await page.keyboard.press('Control+z');
    check('undone', (await count()) === less, await count());
    await page.click('#propDrop');
    if (await page.isVisible('#askModal')) await page.click('#askGo');
    check('refused', (await count()) === 0 && !(await page.isVisible('#propNote')));
  }

  await run({settlement, object, letGo, proposals});
})();
