// The card of a selected object: its facts, its actions, its name, the side it takes, the ways to close it, and the
// proposals of the generator.
const fs = require('node:fs');
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);

  const isShown = (page) => page.isVisible('#objectCard');
  const select = async (page, name) => {
    await page.mouse.click(...(await ui.placeOf(page, name)));
    await page.waitForSelector('#objectCard', {state: 'visible'});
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
      shown['Планировка'] === 'Старый город' &&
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

    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#townPng')]);
    const png = fs.readFileSync(await file.path());
    check('plan', png.readUInt32BE(16) === 2048 && png.length > 70000, png.length);
    const {zoom} = await read.camera(page);
    await page.click('#townFocus');
    await settle(page);
    check('shown on the map', (await read.camera(page)).zoom > zoom * 5);
    check('and the card stays', await isShown(page));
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
    check('kind', (await page.textContent('#cardKind')) === 'Руины');
    check('no plan to save', !(await page.isVisible('#townPng')));
    check('no plan of ruins', !(await page.isVisible('#townFromPoi')));
    await page.click('#cardEdit');
    await page.click('#poiDel');
    check('deleting closes the card', !(await isShown(page)));
    check('and leaves the tool', (await read.tool(page)) === 'select');
    await addObject(page, {type: 'city', name: 'Без плана', x: 270, y: 330});
    await ui.closeInspector(page);
    await select(page, 'Без плана');
    check('a city without a plan offers one', await page.isVisible('#townFromPoi'));
  }

  /** AC-21 */
  async function side() {
    const page = await open({size: [1024, 640]});
    await addObject(page, {name: 'У края', x: 20, y: 160});
    // the map is moved left, so that a card on the left would lie over the object
    await page.mouse.move(700, 480);
    await page.mouse.down();
    await page.mouse.move(500, 480, {steps: 4});
    await page.mouse.up();
    await select(page, 'У края');
    const {isClear, isRight} = await page.evaluate(() => {
      const app = window.__kartograf;
      const {x, y} = app.world().pois.find((p) => p.name === 'У края');
      const [left, top] = app.screenOf(x, y);
      const card = document.getElementById('objectCard').getBoundingClientRect();
      const isApart =
        card.left > left + 60 || card.right < left - 12 || card.top > top + 12 || card.bottom < top;
      return {isClear: isApart, isRight: card.left > innerWidth / 2};
    });
    check('object and label stay in view', isClear);
    check('the card moves to the right', isRight);
    await shot(page, 'cards_edge');

    const ways = {
      button: () => page.click('#cardClose'),
      Esc: () => page.keyboard.press('Escape'),
      ground: async () => page.mouse.click(...(await read.screenOf(page, 300, 60))),
      'a drawing tool': () => page.keyboard.press('b'),
      workspace: async () => {
        await page.click('#vAtlas');
        await page.click('#v2d');
      },
    };
    for (const [name, close] of Object.entries(ways)) {
      await page.keyboard.press('Escape');
      await page.keyboard.press('h');
      await select(page, 'У края');
      await close();
      const tool = await read.tool(page);
      const wanted = name === 'a drawing tool' ? 'terrain' : 'select';
      check(`closed by ${name}`, !(await isShown(page)) && tool === wanted, tool);
    }
    check('nothing is edited', (await read.undoN(page)) === 0);
    await page.keyboard.press('v');
    await page.keyboard.press('h');
    await select(page, 'У края');
    await page.click('#cardClose');
    await page.click('#quickTools [data-tool="river"]');
    check('the tool before is one click away', (await read.tool(page)) === 'river');
  }

  /** AC-22 */
  async function proposals() {
    const page = await open({size: [1366, 768]});
    const count = () => page.evaluate(() => window.__kartograf.proposals().length);
    await page.click('#newBtn');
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
    await ui.openInspector(page);
    await page.click('#propDrop');
    if (await page.isVisible('#askModal')) await page.click('#askGo');
    check('refused', (await count()) === 0 && !(await page.isVisible('#propNote')));
  }

  await run({settlement, object, side, proposals});
})();
