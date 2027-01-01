// What a person marks objects with, one at a time, many or by folder: locks, no selection, «Не выгружать», favourites and
// pins; the visibility of single objects in each view and the sets of it. The export window is only read, never run.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {reload} = require('../saving-steps');
const {structureSteps, putObjects, square, OBJECTS} = require('../structure-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, openTree, treeRow, chooseForRow, selectedRows, openKind, hiddenNote} = steps;
  const {clickPlace, drag, lookAt} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const pick = (page, name, ...modifiers) =>
    treeRow(page, name).locator('.treename').click({modifiers});
  const FIELDS = {
    zones: ['А', 'Б', 'В'].map((letter, k) => ({
      ...{type: 'custom', name: `Область ${letter}`, pts: square(160 + k * 40, 120, 30)},
    })),
    plots: ['А', 'Б'].map((letter, k) => ({
      ...{type: 'field', name: `Поле ${letter}`, margin: 5, level: null},
      pts: square(160 + k * 40, 165, 25),
    })),
  };
  const openWith = async (lists, options) => {
    const page = await open(options);
    await putObjects(page, lists);
    await openTree(page);
    return page;
  };
  const world = (page) =>
    page.evaluate(() => {
      const {zones, plots} = window.__kartograf.world();
      return JSON.stringify({zones, plots});
    });
  const signsOf = (page, name) => treeRow(page, name).locator('.treesigns').getAttribute('title');
  const closeNote = async (page) => {
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
  };

  /** Journey 09: five objects are selected with a frame, two of them locked by themselves. */
  async function batch() {
    const page = await openWith(FIELDS);
    for (const kind of ['Области', 'Участки']) await openKind(page, kind);
    await pick(page, 'Область А');
    await pick(page, 'Поле А', 'Control');
    const start = await read.undoN(page);
    await page.click('#treeList');
    await pick(page, 'Область А');
    await pick(page, 'Поле А', 'Control');
    await press(page, 'Shift+L');
    check('Shift+L locks both in one step', (await read.undoN(page)) === start + 1);
    check('the rows show it', (await signsOf(page, 'Поле А')) === 'Объект заблокирован');
    await drag(page, [155, 115], [275, 195], {keys: ['Shift']});
    check(
      'the frame takes five',
      (await selectedRows(page)).length === 5,
      await selectedRows(page),
    );
    const label = await page.textContent('#dropSelected');
    check('the numbers stand before the action', label === 'Удалить: 3, заблокировано 2', label);
    await treeRow(page, 'Поле Б').locator('.treename').click({button: 'right'});
    const title = await page.textContent('#menuPopover h3');
    check('and over the menu', title === 'Выделено: 5, заблокировано 2', title);
    await shot(page, 'flags-batch');
    await press(page, 'Escape');
    await page.fill('#cardPurpose', 'Пашня');
    await page.press('#cardPurpose', 'Enter');
    await settle(page);
    const told = await page.textContent('#blockedText');
    check('a shared field skips them', /Изменено: 3, .*пропущено: 2/.test(told), told);
    await closeNote(page);
    const before = await world(page);
    const at = await read.undoN(page);
    await page.click('#dropSelected');
    await settle(page);
    const left = await selectedRows(page);
    check('the locked ones stay', same(left, ['Поле А', 'Область А']), left);
    check('it is one step', (await read.undoN(page)) === at + 1);
    await closeNote(page);
    await press(page, 'Control+z');
    check('one undo returns the three', (await world(page)) === before);
  }

  /** A locked object: no way to change it, and the way out is offered. */
  async function locked() {
    const page = await openWith({pois: OBJECTS.pois, plots: FIELDS.plots});
    for (const kind of ['Значки и места', 'Участки']) await openKind(page, kind);
    await chooseForRow(page, 'Руины А', 'Запретить правку');
    await chooseForRow(page, 'Поле А', 'Запретить правку');
    const state = () =>
      page.evaluate(() => {
        const {pois, plots} = window.__kartograf.world();
        return JSON.stringify({pois, plots});
      });
    const [before, at] = [await state(), await read.undoN(page)];
    const isRefused = async (name) => {
      const told = (await page.isVisible('#blocked')) && (await page.textContent('#blockedText'));
      const isKept = (await state()) === before && (await read.undoN(page)) === at;
      check(name, /Объект заблокирован/.test(told) && isKept, {told, isKept});
      await closeNote(page);
    };
    await pick(page, 'Руины А');
    await press(page, 'Delete');
    await isRefused('the key');
    await page.fill('#cardName', 'Другое');
    await isRefused('the name');
    await page.fill('#cardOwner', 'Кто-то');
    await page.press('#cardOwner', 'Enter');
    await isRefused('the owner');
    check('the field shows what is there', (await page.inputValue('#cardOwner')) === '');
    await page.mouse.click(...(await read.screenOf(page, 170, 175)), {button: 'right'});
    await ui.chooseItem(page, 'Удалить объект');
    await isRefused('the menu of the map');
    await ui.pickTool(page, 'erase');
    await page.click('#toolChips >> text="Структуры"').catch(() => null);
    await clickPlace(page, 170, 175);
    await isRefused('the eraser');
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [190, 210]);
    check('dragging does not move it', (await state()).includes('"x":180,"y":200'));
    await closeNote(page);
    await press(page, 'h');
    await openTree(page);
    await pick(page, 'Руины А');
    await press(page, 'Delete');
    await page.click('#blockedFix');
    await settle(page);
    check('the lock comes off', (await signsOf(page, 'Руины А')) === '');
    await press(page, 'Delete');
    check('then it can be deleted', (await treeRow(page, 'Руины А').count()) === 0);
  }

  /** Kept from selection on the map; the list still reaches it. */
  async function unpickable() {
    const page = await openWith(FIELDS);
    await openKind(page, 'Области');
    await clickPlace(page, 175, 135);
    check('a click takes it', same(await selectedRows(page), ['Область А']));
    await chooseForRow(page, 'Область А', 'Запретить выбор на карте');
    await press(page, 'Escape');
    await clickPlace(page, 175, 135);
    check('a click takes it no more', (await selectedRows(page)).length === 0);
    await drag(page, [155, 115], [275, 155], {keys: ['Shift']});
    check('the frame goes past it', same(await selectedRows(page), ['Область Б', 'Область В']));
    await pick(page, 'Область А');
    check('the list takes it', same(await selectedRows(page), ['Область А']));
    const facts = async () => /На картескрыт/.test(await page.textContent('#cardFacts'));
    await chooseForRow(page, 'Область А', 'Скрыть');
    check('hiding reaches the facts', await facts());
    await chooseForRow(page, 'Область А', 'Показать');
    check('and showing', !(await facts()));
    check('the facts say it', /Выбор на картезапрещён/.test(await page.textContent('#cardFacts')));
  }

  /** «Не выгружать»: told in the row, in «Свойства» and with numbers in the export window. */
  async function excluded() {
    const page = await openWith(FIELDS);
    for (const kind of ['Области', 'Участки']) await openKind(page, kind);
    await chooseForRow(page, 'Область А', 'Не выгружать в игру');
    const sign = await signsOf(page, 'Область А');
    check('the row tells about the ground', /Форма земли останется/.test(sign), sign);
    await pick(page, 'Область А');
    const facts = await page.textContent('#cardFacts');
    check('so do the facts', /не выгружается, форма земли останется/.test(facts), facts);
    check('it stays on the map', (await selectedRows(page)).length === 1);
    await chooseForRow(page, 'Поле А', 'В папку…');
    await page.selectOption('#folderSelect', 'new');
    await page.fill('#folderName', 'Склад');
    await page.click('#folderModal .btn.primary');
    await settle(page);
    await chooseForRow(page, 'Склад', 'Не выгружать в игру');
    await treeRow(page, 'Область Б').hover();
    await treeRow(page, 'Область Б').locator('.treeeye').click();
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Только исключённые из игры');
    await settle(page);
    const names = await page.locator('#treeList .treerow:not(.kind) .treename').allTextContents();
    check('the filter lists both', same(names.sort(), ['Область А', 'Поле А']), names);
    await shot(page, 'flags-excluded');
    await ui.runFromMenu(page, 'file', 'export');
    await page.waitForSelector('#exportModal:not([hidden])');
    const summary = await page.innerText('#exFacts');
    check('the window has the number', /объектов\s*2/i.test(summary), summary);
    check('hidden ones are not counted', !/3/.test(summary.split('объектов')[1] || ''));
    const text = await page.innerText('#exExcluded');
    check('and the ground is explained', /Форма земли под ними останется/.test(text), text);
    await shot(page, 'flags-export');
    await page.click('#exportModal [data-close]');
    await press(page, 'Control+z');
    await ui.runFromMenu(page, 'file', 'export');
    const less = await page.innerText('#exFacts');
    check('an undo of the folder leaves one', /объектов\s*1/i.test(less), less);
  }

  /** Hidden objects: each view for itself, the map keeps them; a set brings the state back. */
  async function sets() {
    const page = await openWith(FIELDS);
    await openKind(page, 'Области');
    await press(page, 'Escape');
    const plain = await lookAt(page, 175, 135);
    const start = await read.undoN(page);
    await treeRow(page, 'Область А').hover();
    await treeRow(page, 'Область А').locator('.treeeye').click();
    const hidden = await lookAt(page, 175, 135);
    check('the eye hides one object', hidden !== plain);
    check('it is no step', (await read.undoN(page)) === start);
    check('the note counts it', (await hiddenNote(page)) === 'Скрыто · 1');
    check('the row says so', (await signsOf(page, 'Область А')) === 'Объект скрыт');
    await page.click('#layersTab');
    await page.click('#sightSets');
    await ui.chooseItem(page, 'Сохранить показ как набор…');
    await page.fill('#nameText', 'Без области');
    await page.click('#nameGo');
    await settle(page);
    check('a set is one step', (await read.undoN(page)) === start + 1);
    const chooseSet = async (name) => {
      await page.click('#sightSets');
      await ui.chooseItem(page, name);
      await settle(page);
    };
    await chooseSet('Всё на карте');
    check('everything is shown again', (await lookAt(page, 175, 135)) === plain);
    await chooseSet('Только природа');
    check('a ready set hides layers', !(await page.isChecked('#plotsOn')));
    await chooseSet('Без области');
    check('the own set brings it all back', (await lookAt(page, 175, 135)) === hidden);
    check('with its layers', await page.isChecked('#plotsOn'));
    check('using sets is no edit', (await read.undoN(page)) === start + 1);
    await page.click('#sightSets');
    const chosen = await page.textContent('#menuPopover [aria-checked="true"]');
    check('the menu marks the set', chosen === 'Без области', chosen);
    await shot(page, 'flags-sets');
    await press(page, 'Escape');
    await press(page, 'Shift+H');
    check('Shift+H shows everything', (await hiddenNote(page)) === '');
    await chooseSet('Без области');
    await press(page, 'Control+z');
    await page.click('#sightSets');
    const own = await page.locator('#menuPopover >> text="Без области"').count();
    check('an undo takes the set away', own === 0, own);
    check('and leaves the looking alone', (await hiddenNote(page)) === 'Скрыто · 1');
  }

  /** Favourites and pins belong to the project, also of a folder; they come back after a restart. */
  async function marks() {
    const page = await openWith(FIELDS);
    for (const kind of ['Области', 'Участки']) await openKind(page, kind);
    await treeRow(page, 'Поле А').hover();
    await treeRow(page, 'Поле А').locator('.treestar').click();
    await settle(page);
    await chooseForRow(page, 'Область А', 'В папку…');
    await page.selectOption('#folderSelect', 'new');
    await page.fill('#folderName', 'Важное');
    await page.click('#folderModal .btn.primary');
    await settle(page);
    await chooseForRow(page, 'Важное', 'Закрепить в быстром фильтре');
    const listed = async (quick) => {
      await page.click(`#treeQuick [data-quick="${quick}"]`);
      await settle(page);
      const names = await page.locator('#treeList .treerow:not(.kind) .treename').allTextContents();
      await page.click(`#treeQuick [data-quick="${quick}"]`);
      return names;
    };
    check('a favourite', same(await listed('favourite'), ['Поле А']));
    check('a pinned folder with its object', same(await listed('pinned'), ['Область А']));
    await reload(page);
    await openTree(page);
    check('they are kept: a favourite', same(await listed('favourite'), ['Поле А']));
    check('they are kept: a folder', same(await listed('pinned'), ['Область А']));
  }

  /** The same in English, with words of the page only: a typed name stays as it is. */
  async function english() {
    const page = await openWith(FIELDS, {lang: 'en'});
    await openKind(page, 'Areas');
    await treeRow(page, 'Область А').locator('.treename').click({button: 'right'});
    const items = await page.innerText('#menuPopover');
    check('no Russian in the menu', !/[а-яё]/i.test(items), items);
    await ui.chooseItem(page, 'Leave out of the game');
    await settle(page);
    const sign = await signsOf(page, 'Область А');
    check('the sign is translated', /The shape of the ground stays/.test(sign), sign);
    await pick(page, 'Область А');
    const facts = await page.innerText('#cardFacts');
    const empty = () => page.getAttribute('#cardOwner', 'placeholder');
    check('and the empty fields', (await empty()) === 'Not set', await empty());
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    check('another language reaches them', (await empty()) === 'Не указано', await empty());
    await page.evaluate(() => window.__kartograf.setLang('en'));
    check('so are the facts', /left out/.test(facts) && !/[а-яё]/i.test(facts), facts);
    await page.click('#treeFilterMenu');
    const filter = await page.innerText('#menuPopover');
    check('and the filter', !/[а-яё]/i.test(filter), filter);
    await press(page, 'Escape');
    await page.click('#treeGrouping');
    const groupings = await page.innerText('#menuPopover');
    check('and the groupings', !/[а-яё]/i.test(groupings), groupings);
    await press(page, 'Escape');
    await page.click('#layersTab');
    await page.click('#sightSets');
    const sets = await page.innerText('#menuPopover');
    check('and the sets', !/[а-яё]/i.test(sets), sets);
  }

  /** 3D for itself: what is hidden there stands on the 2D map, and the other way round. */
  async function scene() {
    const page = await openWith({});
    await openKind(page, 'Значки и места');
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await openTree(page);
    await press(page, 'Escape');
    const plain = await steps.lookAtScene(page, 138, 180);
    await treeRow(page, 'Вестхольм').hover();
    await treeRow(page, 'Вестхольм').locator('.treeeye').click();
    await settle(page);
    const without = await steps.lookAtScene(page, 138, 180);
    check('the pin and the name go from the scene', without !== plain);
    check('the note of 3D counts it', (await hiddenNote(page, 'scene')) === 'Скрыто · 1');
    await shot(page, 'flags-scene');
    await page.click('#v2d');
    await settle(page);
    check('the 2D map still shows it', (await hiddenNote(page)) === '');
    check('and its row has no sign there', (await signsOf(page, 'Вестхольм')) === '');
  }

  /** A region that stays in the project and leaves the game; the export window tells the number. */
  async function region() {
    const page = await openWith({});
    await page.evaluate(() => {
      const app = window.__kartograf;
      const world = {...app.world(), sketch: undefined, atlas: undefined};
      const rect = {x: 0, y: 0, size: world.N};
      app.regions().push({...structuredClone(world), kind: 'region', name: '<b>Проба</b>', rect});
    });
    await ui.openPlaces(page);
    const row = page.locator('#placeList .arearow', {hasText: 'Проба'});
    check('the name is text', (await row.locator('.treename').innerText()) === '<b>Проба</b>');
    const turn = async () => {
      await row.locator('.treename').click({button: 'right'});
      await ui.chooseItem(page, 'Не выгружать в игру');
      await settle(page);
    };
    const sign = () => row.locator('.treesigns').innerHTML();
    const bare = await sign();
    await turn();
    check('the row has the sign', (await sign()) !== bare, await sign());
    const pane = await page.locator('#places').evaluate((e) => e.scrollWidth - e.clientWidth);
    check('the rows fit the panel', pane <= 0, pane);
    const mark = await page.innerText('#saveState');
    check('the project has changes', /Изменён/.test(mark), mark);
    await shot(page, 'flags-region');
    await ui.runFromMenu(page, 'file', 'export');
    await page.waitForSelector('#exportModal:not([hidden])');
    const told = await page.innerText('#exFacts');
    check('the export window tells it', /регион/i.test(told), told);
    await shot(page, 'flags-region-export');
    await page.click('#exportModal [data-close]');
    await turn();
    check('and back', (await sign()) === bare, await sign());
  }

  /** An area with a hole: the hole is not the area. */
  async function holes() {
    const field = {...FIELDS.zones[0], pts: square(160, 120, 60), holes: [square(175, 135, 30)]};
    const page = await openWith({zones: [field]});
    await openKind(page, 'Области');
    await clickPlace(page, 190, 150);
    check('a click in the hole misses it', same(await selectedRows(page), []));
    await clickPlace(page, 167, 150);
    check('a click beside it hits', same(await selectedRows(page), ['Область А']));
    await shot(page, 'flags-holes');
  }

  /** While a task holds the project nothing of the arrangement changes; hiding stays possible. */
  async function held() {
    const page = await openWith(FIELDS);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await page.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    await settle(page);
    const [before, start] = [await world(page), await read.undoN(page)];
    await treeRow(page, 'Область А').locator('.treename').click({button: 'right'});
    for (const item of ['Запретить правку', 'Не выгружать в игру', 'В избранном']) {
      const button = page.getByRole('menuitemcheckbox', {name: item});
      check(`${item}: the task refuses`, await button.isDisabled());
    }
    await shot(page, 'flags-held');
    await press(page, 'Escape');
    await page.focus('#treeList');
    await press(page, 'Shift+L');
    const text = await page.textContent('#blockedText');
    check('the key tells why', /до её конца/.test(text), text);
    await page.click('#treeNewFolder');
    check('no new folder', !(await page.isVisible('#nameModal')));
    check('nothing has changed', (await world(page)) === before);
    check('and no step is made', (await read.undoN(page)) === start);
    await chooseForRow(page, 'Область А', 'Скрыть');
    check('hiding is not an edit', (await hiddenNote(page)) === 'Скрыто · 1');
    await page.evaluate(() => window.fixture.end());
    await settle(page);
    await chooseForRow(page, 'Область А', 'Показать');
    await chooseForRow(page, 'Область А', 'Запретить правку');
    const after = [start, await read.undoN(page), await signsOf(page, 'Область А')];
    check('afterwards it works', after[1] === start + 1, after);
  }

  /** The window of 3D follows what is hidden there and leaves the map alone. */
  async function detached() {
    const page = await openWith({});
    await openKind(page, 'Значки и места');
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    await openTree(page);
    await page.click('[data-pane-bar="map"]');
    await chooseForRow(page, 'Вестхольм', 'Скрыть');
    const note = other.locator('#sceneNotes .hiddennote');
    const mapNote = await hiddenNote(page);
    const sceneNote = (await note.isVisible()) ? await note.innerText() : '';
    check('one view only hides it', !!mapNote !== !!sceneNote, {mapNote, sceneNote});
    await chooseForRow(page, 'Нордхейм', 'Запретить правку');
    check('a lock holds for both', /заблок/i.test(await signsOf(page, 'Нордхейм')));
    await shot(other, 'flags-window');
    await other.close();
    await page.waitForTimeout(400);
    check('the view comes home', await page.isVisible('#view3d'));
  }

  await run({
    ...{batch, locked, unpickable, excluded, sets, marks, english, scene},
    ...{region, holes, held, detached},
  });
})();
