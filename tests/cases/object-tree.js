// «Структура», tab «Объекты»: the tree of everything on the open map, its filter, and a selection of several objects that
// keeps to its own objects through the history and other maps. A neighbour never takes the place of a lost object.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square, OBJECTS, TOWN} = require('../structure-steps');

const MANY = 3000;

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, openTree, treeRow, selectedRows, openKind} = steps;
  const {chooseForLayer, clickPlace, drag, lookAt} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const pick = (page, name, ...modifiers) =>
    treeRow(page, name).locator('.treename').click({modifiers});
  const facts = (page) => page.textContent('#cardFacts');
  const openWith = async (lists) => {
    const page = await open();
    await putObjects(page, lists);
    await openTree(page);
    return page;
  };

  /** The rows and the map show one selection. */
  async function tree() {
    const page = await openWith({...OBJECTS, pois: [...OBJECTS.pois, inZone()]});
    const kinds = await page.$$eval('#treeList .treerow.kind .treename', (rows) =>
      rows.map((one) => one.textContent),
    );
    const wanted =
      'Значки и места,Поселения,Реки,Озёра,Дороги,Участки,Области,Зоны растительности,Обрывы,Каньоны';
    check('the kinds stand in their order', kinds.join() === wanted, kinds);
    const steps = await read.undoN(page);

    await clickPlace(page, 204, 304);
    check('a click on the map opens the kind', same(await selectedRows(page), ['Область А']));
    check('and marks the row', await treeRow(page, 'Область А').isVisible());
    await clickPlace(page, 215, 315);
    check('the upper object comes first', same(await selectedRows(page), ['Башня Б']));
    await clickPlace(page, 215, 315);
    const second = await selectedRows(page);
    check('the next click goes deeper', same(second, ['Область А']), second);
    await clickPlace(page, 215, 315);
    check('and round again', same(await selectedRows(page), ['Башня Б']));
    await shot(page, 'tree');

    await openKind(page, 'Озёра');
    await pick(page, 'Озеро А');
    check('a row selects on the map', (await facts(page)).includes('Уровень воды'));
    const before = await read.camera(page);
    await treeRow(page, 'Озеро А').locator('.treename').dblclick();
    await settle(page);
    check('a double click goes there', !same(await read.camera(page), before));

    check('none of it is an edit', (await read.undoN(page)) === steps);

    await treeRow(page, 'Озеро А').hover();
    await treeRow(page, 'Озеро А').locator('.treestar').click();
    check('a favourite is kept in the project', (await read.undoN(page)) === steps + 1);
    await page.click('#treeQuick >> text="Избранные"');
    const names = await page.locator('#treeList .treerow:not(.kind) .treename').allTextContents();
    check('favourites are listed alone', same(names, ['Озеро А']), names);
  }
  function inZone() {
    return {type: 'ruins', name: 'Башня Б', x: 215, y: 315};
  }

  /** Three objects through the steps of the history, a region and a deletion. */
  async function selection() {
    const page = await openWith(OBJECTS);
    // a move is there to be undone
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [190, 210]);
    check('the object is moved', (await read.undoN(page)) === 1, await read.undoN(page));
    await openTree(page);
    await openKind(page, 'Значки и места');
    await openKind(page, 'Озёра');
    await pick(page, 'Руины А');
    await pick(page, 'Пик А', 'Control');
    await pick(page, 'Озеро А', 'Control');
    const chosen = ['Руины А', 'Пик А', 'Озеро А'];
    const isChosen = async (names = chosen) => same(await selectedRows(page), names);
    const main = () => page.textContent('#treeList .treerow.main .treename');
    check('three are selected', await isChosen(), await selectedRows(page));
    check('the last one is the main one', (await main()) === 'Озеро А', await main());
    await press(page, 'Control+z');
    check('undo keeps the three', await isChosen(), await selectedRows(page));
    check('and the main one', (await main()) === 'Озеро А', await main());
    await press(page, 'Control+y');
    check('so does redo', await isChosen(), await selectedRows(page));

    await page.evaluate(() => {
      const app = window.__kartograf;
      const world = {...app.world(), sketch: undefined, atlas: undefined};
      const rect = {x: 0, y: 0, size: world.N};
      app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
    });
    await press(page, 'Control+k');
    await page.keyboard.type('Проба');
    await press(page, 'Enter');
    const kind = await page.evaluate(() => window.__kartograf.state().kind);
    check('the region is open', kind === 'region', kind);
    check('nothing is selected in it', same(await selectedRows(page), []));
    await page.click('#backWorld');
    await settle(page);
    check('the world has its three again', await isChosen(), await selectedRows(page));
    check('with the same main one', (await main()) === 'Озеро А', await main());

    // one of them goes: the next object of the list must not come instead
    await treeRow(page, 'Руины А').click({button: 'right'});
    await page.keyboard.press('Escape');
    await pick(page, 'Руины А');
    await press(page, 'Delete');
    check('the object is gone', (await treeRow(page, 'Руины А').count()) === 0);
    check('nobody takes its place', same(await selectedRows(page), []), await selectedRows(page));
    await press(page, 'Control+z');
    check('undo brings it back', (await treeRow(page, 'Руины А').count()) === 1);
    const back = await selectedRows(page);
    check('and no neighbour is selected', !back.length || same(back, ['Руины А']), back);
  }

  /** One step may put other objects in the place of all: none of them is the selected one. */
  async function replaced() {
    const river = (y, width) => ({pts: [[150, y], [190, y]], width, kind: 'stream', runoff: true, falls: []}); // prettier-ignore
    const page = await openWith({...OBJECTS, rivers: [river(400, 4), river(410, 5)]});
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [190, 210], {isHeld: true});
    await page.evaluate(
      (network) => window.__kartograf.world().rivers.splice(-2, 2, ...network),
      [river(420, 6), river(430, 7)],
    );
    await page.mouse.up();
    check('it is all one step', (await read.undoN(page)) === 1);
    await openTree(page);
    await openKind(page, 'Реки');
    await ui.pickTool(page, 'select');
    await clickPlace(page, 170, 430);
    const chosen = await selectedRows(page);
    check('a river of the new network is selected', /^Река/.test(chosen.join()), chosen);
    await press(page, 'Control+z');
    const widths = await page.evaluate(() =>
      window.__kartograf
        .world()
        .rivers.slice(-2)
        .map(({width}) => width),
    );
    check('the old network is back', same(widths, [4, 5]), widths);
    const now = await selectedRows(page);
    check('no other river takes its place', !now.length, now);
  }

  /** A settlement from a file has no place of its own: another one in its place is known by the buildings. */
  async function replacedTown() {
    const page = await openWith({...OBJECTS, towns: [TOWN]});
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [190, 210], {isHeld: true});
    const other = {...TOWN, name: 'Город Б'};
    other.buildings = [{...TOWN.buildings[0], pts: square(300, 365, 20)}];
    await page.evaluate((town) => window.__kartograf.world().towns.splice(-1, 1, town), other);
    await page.mouse.up();
    await openTree(page);
    await ui.pickTool(page, 'select');
    await openKind(page, 'Поселения');
    await pick(page, 'Город Б');
    await settle(page);
    check('the new settlement is selected', same(await selectedRows(page), ['Город Б']));
    await press(page, 'Control+z');
    check('the old one is back', await treeRow(page, 'Город А').isVisible());
    const now = await selectedRows(page);
    check('and does not take over the selection', !now.length, now);
  }

  /** The filter belongs to the list: the selection and the map stay. */
  async function filter() {
    const page = await openWith({
      ...OBJECTS,
      pois: [...OBJECTS.pois, {type: 'ruins', name: '<b>x</b>', x: 230, y: 200}],
    });
    await openKind(page, 'Значки и места');
    check('a name is shown as text', await treeRow(page, '<b>x</b>').isVisible());
    check('and makes no element', (await page.locator('#treeList b').count()) === 0);
    const places = [
      [180, 200],
      [200, 240],
      [230, 200],
    ];
    const look = async () => {
      const pictures = [];
      for (const place of places) pictures.push(await lookAt(page, ...place, 20));
      return pictures;
    };
    const plain = await look();
    await pick(page, 'Руины А');
    await pick(page, 'Пик А', 'Control');
    await pick(page, '<b>x</b>', 'Control');
    const marked = await look();
    check(
      'all three are marked on the map',
      marked.every((picture, k) => picture !== plain[k]),
    );
    await page.fill('#treeFilter', 'пик');
    await settle(page);
    check('one is left in the list', same(await selectedRows(page), ['Пик А']));
    const note = await page.textContent('#treeOutsideText');
    check('two are counted outside', note === 'Ещё 2 выбрано вне фильтра', note);
    check('the map keeps its marks', same(await look(), marked));
    await shot(page, 'tree-filter');
    await page.click('#treeOutsideClear');
    await settle(page);
    check('all are back', (await selectedRows(page)).length === 3, await selectedRows(page));

    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Озёра');
    await settle(page);
    const kinds = await page.locator('#treeList .treerow.kind').count();
    check('a kind can be listed alone', kinds === 1, kinds);
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Только исключённые из игры');
    await settle(page);
    const none = await page.textContent('#treeEmpty');
    check('nothing is excluded yet, and it is told', /ничего не найдено/.test(none), none);
  }

  /** Locked objects stay out of a change of several, and it is told. */
  async function locked() {
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
      plots: [
        ...OBJECTS.plots,
        {type: 'field', name: 'Поле Б', pts: square(180, 360, 15), margin: 5, level: null},
      ],
    });
    await page.click('#layersTab');
    await chooseForLayer(page, 'plotsOn', 'Запретить правку');
    await openTree(page);
    for (const kind of ['Каньоны', 'Обрывы', 'Области', 'Участки', 'Озёра'])
      await openKind(page, kind);
    await pick(page, 'Озеро А');
    for (const name of ['Поле А', 'Поле Б', 'Область А', 'Область Б'])
      await pick(page, name, 'Control');
    const label = await page.textContent('#dropSelected');
    check('the button counts both', label === 'Удалить: 3, заблокировано 2', label);
    await shot(page, 'tree-locked');
    const steps = await read.undoN(page);
    await page.click('#dropSelected');
    await settle(page);
    const left = await selectedRows(page);
    check('the locked ones stay', same(left, ['Поле А', 'Поле Б']), left);
    check('the page says so', (await page.textContent('#blockedText')).includes('пропущено: 2'));
    check('it is one step', (await read.undoN(page)) === steps + 1);
    await press(page, 'Control+z');
    check('one undo returns the three', (await treeRow(page, 'Область Б').count()) === 1);
    check('and the lake', (await treeRow(page, 'Озеро А').count()) === 1);

    // every other way to a locked object
    const plots = () => page.evaluate(() => JSON.stringify(window.__kartograf.world().plots));
    const [before, at] = [await plots(), await read.undoN(page)];
    const isRefused = async (name) => {
      const told = await page.isVisible('#blocked');
      const kept = (await plots()) === before && (await read.undoN(page)) === at;
      check(name, told && kept, {told, kept});
      if (told) await page.click('#blockedClose');
    };
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
    await pick(page, 'Поле А');
    await press(page, 'Delete');
    await isRefused('the key is refused');
    await page.selectOption('#sharedType', {index: 2});
    await isRefused('a setting is refused');
    await page.fill('#cardName', 'Другое');
    await isRefused('the name is refused');
    check('and stands as before', (await page.inputValue('#cardName')) === 'Поле А');
    await page.mouse.click(...(await read.screenOf(page, 160, 370)), {button: 'right'});
    await ui.chooseItem(page, 'Удалить объект');
    await isRefused('the menu of the map is refused');
    await ui.pickTool(page, 'erase');
    await clickPlace(page, 160, 370);
    await isRefused('the eraser is refused');

    await clickPlace(page, 160, 370);
    await page.click('#blockedFix');
    await clickPlace(page, 160, 370);
    check('unlocked, it can be erased', (await plots()) !== before);
  }

  /** Thousands of objects: the page holds the rows in sight, the keys reach all of them. */
  async function long() {
    const page = await open();
    const lake = (k) => ({type: 'field', name: `Поле ${k + 1}`, margin: 0, level: null, k});
    const plots = Array.from({length: MANY}, (_, k) => {
      const {k: at, ...plot} = lake(k);
      return {...plot, pts: square(100 + (at % 60) * 5, 100 + Math.floor(at / 60) * 5, 3)};
    });
    await putObjects(page, {plots});
    await openTree(page);
    await openKind(page, 'Участки');
    const rows = () => page.locator('#treeList .treerow').count();
    check('few rows stand in the page', (await rows()) < 60, await rows());
    await page.focus('#treeList');
    const current = () => page.textContent('#treeList .treerow.current .treename');
    await press(page, 'Home', 'End');
    check('End goes to the last kind', (await current()) === 'Каньоны', await current());
    for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowUp');
    await settle(page);
    check('the arrows go through the end', (await current()) === `Поле ${MANY}`, await current());
    check('it is in sight', await treeRow(page, `Поле ${MANY}`).isVisible());
    await press(page, ' ');
    await press(page, 'Shift+ArrowUp', 'Shift+ArrowUp');
    const range = await selectedRows(page);
    check('Shift takes a range', range.length === 3, range);
    check('still few rows', (await rows()) < 60, await rows());
    await press(page, 'ArrowLeft');
    check('left goes to the kind', (await current()) === 'Участки', await current());
    await press(page, 'ArrowLeft');
    const isShut = await page.getAttribute('#treeList .treerow.current', 'aria-expanded');
    check('and closes it', isShut === 'false', isShut);
    await page.fill('#treeFilter', `Поле ${MANY}`);
    await settle(page);
    check('the filter finds one of them', await treeRow(page, `Поле ${MANY}`).isVisible());
  }

  /** A sign of a locked layer cannot be moved, renamed or given a neighbour. */
  async function lockedSigns() {
    const page = await openWith(OBJECTS);
    await page.click('#layersTab');
    await chooseForLayer(page, 'showStruct', 'Запретить правку');
    const signs = () => page.evaluate(() => JSON.stringify(window.__kartograf.world().pois));
    const before = await signs();
    const isRefused = async (name) => {
      const told = await page.isVisible('#blocked');
      check(name, told && (await signs()) === before, told);
      if (told) await page.click('#blockedClose');
    };
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [195, 215]);
    await isRefused('a drag is refused');
    await clickPlace(page, 300, 200);
    await isRefused('so is a new sign');
    check('no step is made', (await read.undoN(page)) === 0);
    await page.keyboard.press('h');
    await page.click('#objectsTab');
    await openKind(page, 'Значки и места');
    await drag(page, [180, 200], [195, 215]);
    check('«Выбор» moves the map only', (await signs()) === before);
  }

  /** A settlement and its sign share the name: one lock keeps both from a new one. */
  async function coupledNames() {
    const sign = {type: 'city', name: 'Город А', x: 210, y: 320};
    const town = {
      source: 'kartograf',
      name: 'Город А',
      options: {layout: 'organic', density: 60, angle: 0, walls: false, seed: 1, radius: 100},
      outline: square(200, 310, 20),
      x: 210,
      y: 320,
      buildings: [{pts: square(204, 314, 4), kind: 'house', storeys: 1, h: 5, roof: 'flat'}],
      streets: [],
      walls: [],
      population: 10,
    };
    const page = await openWith({pois: [sign], towns: [town]});
    const names = () =>
      page.evaluate(() => {
        const {pois, towns} = window.__kartograf.world();
        return [towns.at(-1).name, pois.at(-1).name];
      });
    await openKind(page, 'Поселения');
    await pick(page, 'Город А');
    check('the field has the name', (await page.inputValue('#cardName')) === 'Город А');
    for (const [layer, who] of [
      ['showStruct', 'the sign'],
      ['townsOn', 'the settlement'],
    ]) {
      await page.click('#layersTab');
      await chooseForLayer(page, layer, 'Запретить правку');
      await page.fill('#cardName', 'Другой');
      await settle(page);
      const now = await names();
      check(`${who} is locked: both keep the name`, same(now, ['Город А', 'Город А']), now);
      const text = (await page.isVisible('#blocked')) ? await page.textContent('#blockedText') : '';
      check(`${who} is locked: it is told`, text.includes('заблокирован'), text);
      check(`${who} is locked: no step`, (await read.undoN(page)) === 0);
      const shown = await page.inputValue('#cardName');
      check(`${who} is locked: the field stands`, shown === 'Город А', shown);
      if (layer === 'showStruct') await shot(page, 'name-locked');
      if (!same(now, ['Город А', 'Город А'])) await press(page, 'Control+z');
      if (await page.isVisible('#blocked')) await page.click('#blockedClose');
      await chooseForLayer(page, layer, 'Запретить правку');
    }
    await page.fill('#cardName', 'Другой');
    await settle(page);
    const renamed = await names();
    check('unlocked, both are renamed', same(renamed, ['Другой', 'Другой']), renamed);
    check('in one step', (await read.undoN(page)) === 1);
  }

  /** Tries every new way to change objects; each is refused with the reason. */
  async function checkRefusals(page, where, reason) {
    const objects = () =>
      page.evaluate(() => {
        const {zones, plots, lakes} = window.__kartograf.world();
        return JSON.stringify([zones, plots, lakes]);
      });
    const before = await objects();
    const ways = {
      'the key': () => press(page, 'Delete'),
      'the button': () => page.click('#dropSelected'),
      'a shared setting': () => page.selectOption('#sharedType', {index: 1}),
      'the menu of the row': async () => {
        await treeRow(page, 'Область А').click({button: 'right'});
        const item = page.locator('#menuPopover >> text="Удалить объект"');
        await item.click({force: true});
        await page.keyboard.press('Escape');
      },
    };
    for (const [name, act] of Object.entries(ways)) {
      await act();
      await settle(page);
      const isTold = await page.isVisible('#blocked');
      const text = isTold ? await page.textContent('#blockedText') : '';
      const isSame = (await objects()) === before;
      // an item of a menu tells its reason in the menu
      const isFine = isSame && (name.includes('menu') || reason.test(text));
      check(`${where}, ${name}: refused`, isFine, {isSame, text});
      if (isTold) await page.click('#blockedClose');
    }
    check(`${where}: no step`, (await read.undoN(page)) === 0);
  }

  /** While a task has the project, and in a view that is only looked at. */
  async function busy() {
    const page = await openWith(OBJECTS);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await page.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    await settle(page);
    await checkRefusals(page, 'a task', /до её конца карту можно только смотреть/);
    await page.click('#layersTab');
    await page.click('#zonesOn');
    check('layers can be hidden meanwhile', !(await page.isChecked('#zonesOn')));
    await page.click('#zonesOn');
    await page.evaluate(() => window.fixture.end());
    await page.click('#objectsTab');
    await pick(page, 'Область А'); // Esc has let it go
    const areas = () => page.evaluate(() => window.__kartograf.world().zones.length);
    const count = await areas();
    await press(page, 'Delete');
    const state = [count, await areas(), await selectedRows(page), await read.focus(page)];
    check('afterwards it works', state[1] === count - 1, state);
  }
  async function viewLock() {
    const page = await open();
    await putObjects(page, OBJECTS);
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    check('selecting works', same(await selectedRows(page), ['Область А']));
    await checkRefusals(page, 'a locked view', /просмотр/);
  }

  /** From the search to a deleted object without the mouse, in both languages. */
  async function keyboard() {
    const WORDS = {ru: ['Список объектов', 'Рамка'], en: ['List of objects', 'Frame']};
    for (const [lang, [list, frame]] of Object.entries(WORDS)) {
      const page = await open({lang});
      await putObjects(page, OBJECTS);
      const find = async (words) => {
        await press(page, 'Control+k');
        await page.keyboard.type(words);
        await press(page, 'Enter');
      };
      await find(list);
      check(`${lang}: the search opens the tree`, await page.isVisible('#treeList'));
      const isInPanel = () => page.evaluate(() => !!document.activeElement.closest('#structure'));
      for (let k = 0; k < 8 && !(await isInPanel()); k++) await page.keyboard.press('F6');
      check(`${lang}: F6 comes to the panel`, await isInPanel(), await read.focus(page));
      for (let k = 0; k < 16 && (await read.focus(page)) !== 'treeList'; k++)
        await page.keyboard.press('Tab');
      check(`${lang}: and Tab to the tree`, (await read.focus(page)) === 'treeList');
      await press(page, 'Home', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowRight');
      await press(page, ' ');
      const chosen = await selectedRows(page);
      check(`${lang}: Space selects`, same(chosen, ['Озеро А']), chosen);
      await press(page, 'Shift+F10');
      check(`${lang}: the menu opens by a key`, await page.isVisible('#menuPopover'));
      await press(page, 'Escape');
      check(`${lang}: and gives the focus back`, (await read.focus(page)) === 'treeList');
      await press(page, 'Delete');
      check(`${lang}: Delete`, (await treeRow(page, 'Озеро А').count()) === 0);
      check(`${lang}: it is one step`, (await read.undoN(page)) === 1);
      await find(frame);
      check(`${lang}: the search starts the frame`, await isFramed(page));
      await page.context().close();
    }
  }
  const isFramed = (page) =>
    page.$eval('[data-command="marquee"]', (one) => one.getAttribute('aria-pressed') === 'true');

  await run({
    tree,
    selection,
    filter,
    locked,
    long,
    busy,
    viewLock,
    keyboard,
    lockedSigns,
    coupledNames,
    replaced,
    replacedTown,
  });
})();
