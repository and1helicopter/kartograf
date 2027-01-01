// «Структура», tab «Объекты»: folders of mixed kinds inside one another, moving by menu, by hand and by keys, deleting a
// folder with and without its contents, dynamic folders and groupings. Every change is one step and an undo returns it.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, OBJECTS, TOWN} = require('../structure-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, openTree, treeRow, chooseForRow, selectedRows, openKind, hiddenNote} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const pick = (page, name, ...modifiers) =>
    treeRow(page, name).locator('.treename').click({modifiers});
  const openWith = async (lists, options) => {
    const page = await open(options);
    await putObjects(page, lists);
    await openTree(page);
    return page;
  };
  const answerName = async (page, name) => {
    await page.fill('#nameText', name);
    await page.click('#nameGo');
    await settle(page);
  };
  /** Where the named objects lie, and the folders, as the project has them. */
  const arrangement = (page) =>
    page.evaluate(() => {
      const world = window.__kartograf.world();
      const names = new Map(world.folders.map(({id, name}) => [id, name]));
      const members = ['pois', 'zones', 'lakes', 'towns', 'plots']
        .flatMap((list) => world[list])
        .filter(({folder}) => folder)
        .map(({name, folder}) => `${name} → ${names.get(folder)}`);
      const inner = world.folders.map(({name, parent}) =>
        parent ? `${names.get(parent)} / ${name}` : name,
      );
      return {members: members.sort(), folders: inner.sort()};
    });
  const levelOf = (page, name) => treeRow(page, name).getAttribute('aria-level');
  const isOpen = async (page, name) =>
    (await treeRow(page, name).getAttribute('aria-expanded')) === 'true';
  const openFolder = async (page, name) => {
    if (!(await isOpen(page, name))) await treeRow(page, name).locator('.treename').click();
    await settle(page);
  };
  /** «В папку…» of a row: into a folder with this path, or into a new one. */
  const moveByMenu = async (page, name, {path = '', newName = ''}) => {
    await chooseForRow(page, name, 'В папку…');
    if (newName) {
      await page.selectOption('#folderSelect', 'new');
      await page.fill('#folderName', newName);
    } else await page.selectOption('#folderSelect', {label: path});
    await page.click('#folderModal .btn.primary');
    await settle(page);
  };
  const dragRow = async (page, name, onto, {isCancelled = false} = {}) => {
    const middle = async (selector) => {
      const {x, y, width, height} = await selector.boundingBox();
      return [x + width / 3, y + height / 2];
    };
    await page.mouse.move(...(await middle(treeRow(page, name))));
    await page.mouse.down();
    await page.mouse.move(...(await middle(treeRow(page, onto))), {steps: 6});
    const isMarked = await treeRow(page, onto).evaluate((one) =>
      one.classList.contains('dropping'),
    );
    if (isCancelled) await page.keyboard.press('Escape');
    await page.mouse.up();
    await settle(page);
    return isMarked;
  };

  /** Journey 14: a folder in a folder, objects of several kinds, hidden, locked, deleted without its contents. */
  async function nested() {
    const page = await openWith({...OBJECTS, towns: [TOWN]});
    const start = await read.undoN(page);
    await page.click('#treeNewFolder');
    await answerName(page, 'Долина');
    check('a new folder stands in the list', await treeRow(page, 'Долина').isVisible());
    check('it is one step', (await read.undoN(page)) === start + 1);
    await chooseForRow(page, 'Долина', 'Новая папка внутри…');
    await answerName(page, 'Двор');
    check('a folder lies in a folder', (await levelOf(page, 'Двор')) === '2');

    for (const kind of ['Значки и места', 'Озёра', 'Области', 'Поселения'])
      await openKind(page, kind);
    await pick(page, 'Озеро А');
    await pick(page, 'Область А', 'Control');
    await pick(page, 'Руины А', 'Control');
    const before = await read.undoN(page);
    await moveByMenu(page, 'Озеро А', {path: 'Долина / Двор'});
    const moved = await arrangement(page);
    const wanted = ['Область А → Двор', 'Озеро А → Двор', 'Руины А → Двор'];
    check('three kinds are moved together', same(moved.members, wanted), moved);
    check('in one step', (await read.undoN(page)) === before + 1);
    const counted = await page.textContent('#treeCount');
    check('the selection stays', counted === 'Выделено: 3', counted);
    await press(page, 'Control+z');
    check('an undo returns them', (await arrangement(page)).members.length === 0);
    await press(page, 'Control+Shift+z');
    check('a redo moves them again', same((await arrangement(page)).members, wanted));

    await openFolder(page, 'Долина');
    await openFolder(page, 'Двор');
    check('an object stands one level deeper', (await levelOf(page, 'Озеро А')) === '3');
    await moveByMenu(page, 'Город А', {path: 'Долина'});
    await shot(page, 'folders-nested');

    // hidden: only on the screen
    const at = await read.undoN(page);
    const plain = await steps.lookAt(page, 215, 315, 16);
    await page.focus('#treeList');
    await press(page, 'Home');
    await treeRow(page, 'Долина').hover();
    await treeRow(page, 'Долина').locator('.treeeye').click();
    await press(page, 'Escape');
    check(
      'a hidden folder hides what is inside',
      (await steps.lookAt(page, 215, 315, 16)) !== plain,
    );
    check('it is no step', (await read.undoN(page)) === at);
    check(
      'the note counts the folder',
      (await hiddenNote(page)) === 'Скрыто · 1',
      await hiddenNote(page),
    );
    const signs = await treeRow(page, 'Озеро А').locator('.treesigns').getAttribute('title');
    check('its objects say why', signs === 'Папка скрыта', signs);
    await page.click('#mapNotes .hiddennote');
    await page.click('#menuPopover >> text="Показать папку"');
    await settle(page);
    check('the note shows it again', (await hiddenNote(page)) === '');

    // locked: through to the objects in the inner folder
    await chooseForRow(page, 'Долина', 'Запретить правку');
    const locked = await arrangement(page);
    await pick(page, 'Озеро А');
    const steady = await read.undoN(page);
    await press(page, 'Delete');
    const told = await page.textContent('#blockedText');
    check('a locked folder keeps its objects', /Папка заблокирована/.test(told), told);
    check('and no step is made', (await read.undoN(page)) === steady);
    check('nor is anything changed', same(await arrangement(page), locked));
    await shot(page, 'folders-locked');
    await page.click('#blockedFix');
    await settle(page);

    // deleted: the contents stay, one level up
    const count = await page.evaluate(() => window.__kartograf.state().lakes);
    await treeRow(page, 'Двор').locator('.treename').click();
    await press(page, 'Delete');
    const left = await arrangement(page);
    check('Delete takes the folder only', same(left.folders, ['Долина']), left);
    check(
      'what was in it lies one level up',
      left.members.every((one) => one.endsWith('→ Долина')),
    );
    check(
      'no object is gone',
      (await page.evaluate(() => window.__kartograf.state().lakes)) === count,
    );
    await press(page, 'Control+z');
    check(
      'an undo returns the folder and its contents',
      same((await arrangement(page)).members, locked.members),
    );
  }

  /** The destructive way: asked about with the numbers, the locked stays and is told. */
  async function removal() {
    const page = await openWith(OBJECTS);
    for (const kind of ['Значки и места', 'Озёра', 'Области']) await openKind(page, kind);
    await moveByMenu(page, 'Озеро А', {newName: 'Вещи'});
    await moveByMenu(page, 'Область А', {path: 'Вещи'});
    await moveByMenu(page, 'Руины А', {path: 'Вещи'});
    await openFolder(page, 'Вещи');
    await chooseForRow(page, 'Область А', 'Запретить правку');
    const start = await read.undoN(page);
    await chooseForRow(page, 'Вещи', 'Удалить с содержимым: 2, заблокировано 1');
    const asked = await page.innerText('#askModal');
    const isClear = /объектов: 2, папок: 0/.test(asked) && /останется: 1/.test(asked);
    check('the numbers are asked about', isClear, asked);
    check('the ground is told about', /Форма земли останется/.test(asked));
    await shot(page, 'folders-removal');
    await page.click('#askCancel');
    check('«Отмена» changes nothing', (await read.undoN(page)) === start);
    await chooseForRow(page, 'Вещи', 'Удалить с содержимым: 2, заблокировано 1');
    await page.click('#askGo');
    await settle(page);
    const after = await arrangement(page);
    check('the locked object keeps its folder', same(after.members, ['Область А → Вещи']), after);
    check(
      'the page says what was skipped',
      /пропущено: 1/.test(await page.textContent('#blockedText')),
    );
    check('it is one step', (await read.undoN(page)) === start + 1);
    await press(page, 'Control+z');
    check('one undo returns all', (await arrangement(page)).members.length === 3);
  }

  /** Dragging into a folder, out of it, and a change of mind; a folder never goes into itself. */
  async function dragging() {
    const page = await openWith(OBJECTS);
    for (const name of ['Один', 'Два']) {
      await page.click('#treeNewFolder');
      await answerName(page, name);
    }
    await openKind(page, 'Озёра');
    const start = await read.undoN(page);
    check('the folder below is marked', await dragRow(page, 'Озеро А', 'Один'));
    check('the object is in it', same((await arrangement(page)).members, ['Озеро А → Один']));
    check('it is one step', (await read.undoN(page)) === start + 1);
    check('the drag selects nothing', (await selectedRows(page)).length === 0);
    await dragRow(page, 'Два', 'Один');
    check(
      'a folder goes into a folder',
      same((await arrangement(page)).folders, ['Один', 'Один / Два']),
    );
    const steady = await read.undoN(page);
    await openFolder(page, 'Один');
    await dragRow(page, 'Один', 'Два');
    check('never into itself', (await read.undoN(page)) === steady, await arrangement(page));
    await dragRow(page, 'Озеро А', 'Два', {isCancelled: true});
    check('Escape puts it back', (await read.undoN(page)) === steady);
    await dragRow(page, 'Озеро А', 'Озёра').catch(() => null);
    const out = await arrangement(page);
    check('a drag onto a kind takes it out', same(out.members, []), out);
  }

  /** From the keyboard alone, and names that look like code. */
  async function keyboard() {
    for (const [lang, words] of Object.entries({
      ru: {label: 'В папку', title: 'В какую папку?'},
      en: {label: 'To folder', title: 'Which folder?'},
    })) {
      const page = await openWith(OBJECTS, {lang});
      await page.fill('#treeFilter', 'Озеро А');
      await settle(page);
      for (let k = 0; k < 12 && (await read.focus(page)) !== 'treeList'; k++)
        await page.keyboard.press('Tab');
      await press(page, 'Home', 'ArrowDown', ' ');
      check(`${lang}: Space selects`, same(await selectedRows(page), ['Озеро А']));
      await press(page, 'Control+k');
      await page.keyboard.type(words.label);
      await press(page, 'Enter');
      const title = await page.textContent('#folderTitle');
      check(`${lang}: the search opens the choice`, title === words.title, title);
      check(`${lang}: the focus is in it`, (await read.focus(page)) === 'folderSelect');
      await press(page, 'Tab', 'Control+a');
      await page.keyboard.type('<b>x</b>');
      await press(page, 'Enter');
      const made = await arrangement(page);
      check(`${lang}: Enter makes the folder`, same(made.members, ['Озеро А → <b>x</b>']), made);
      await page.fill('#treeFilter', '');
      await settle(page);
      check(`${lang}: the name is plain text`, await treeRow(page, '<b>x</b>').isVisible());
      check(`${lang}: and no element`, (await page.locator('#treeList b').count()) === 0);
      await treeRow(page, '<b>x</b>').locator('.treename').click();
      await page.focus('#treeList');
      await press(page, 'F2');
      await page.keyboard.type('Имя');
      await press(page, 'Enter');
      check(`${lang}: F2 renames it`, same((await arrangement(page)).folders, ['Имя']));
      await page.focus('#treeList');
      await press(page, 'Shift+F10');
      check(`${lang}: the keys open the menu`, await page.isVisible('#menuPopover'));
      await shot(page, `folders-menu-${lang}`);
      await press(page, 'Escape');
      await page.focus('#treeList');
      await press(page, 'Delete');
      const left = await arrangement(page);
      check(`${lang}: Delete leaves the object`, same(left, {members: [], folders: []}), left);
    }
  }

  /** A filter kept as a folder follows the map; the filter never touches the selection. */
  async function dynamic() {
    const page = await openWith(OBJECTS);
    for (const kind of ['Значки и места', 'Озёра', 'Области']) await openKind(page, kind);
    await pick(page, 'Озеро А');
    await pick(page, 'Область А', 'Control');
    await pick(page, 'Руины А', 'Control');
    const before = await selectedRows(page);
    await page.fill('#cardOwner', 'Север');
    await page.press('#cardOwner', 'Enter');
    await settle(page);
    check('the owner is written to all', /Изменено: 3/.test(await page.textContent('#toast')));
    await openTree(page);
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Север');
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Озёра');
    await settle(page);
    const outside = await page.textContent('#treeOutsideText');
    check('two filters work together', same(await selectedRows(page), ['Озеро А']));
    check('the rest of the selection is counted', outside === 'Ещё 2 выбрано вне фильтра', outside);
    const start = await read.undoN(page);
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Сохранить как динамическую папку…');
    await answerName(page, 'Озёра севера');
    check('it is one step', (await read.undoN(page)) === start + 1);
    await openFolder(page, 'Озёра севера');
    check(
      'all three are selected still',
      (await page.textContent('#treeCount')) === 'Выделено: 3',
      before,
    );
    const found = await page.locator('#treeList .treerow', {hasText: 'Озеро А'}).count();
    check('the lake stands in the folder and in its kind', found === 2, found);
    await shot(page, 'folders-dynamic');
    await page.click('#treeList >> text="Озёра севера"', {button: 'right'});
    await ui.chooseItem(page, 'Удалить динамическую папку');
    await settle(page);
    check('it goes without its objects', (await treeRow(page, 'Озеро А').count()) === 1);
  }

  /** The list can be put together by areas, types, owners and purpose. */
  async function groupings() {
    const page = await openWith({
      ...OBJECTS,
      pois: [
        {type: 'ruins', name: 'Руины А', x: 215, y: 315, owner: 'Север', purpose: 'Охрана'},
        {type: 'peak', name: 'Пик А', x: 200, y: 240},
      ],
    });
    const groups = () =>
      page.$$eval('#treeList .treerow.kind .treename', (rows) =>
        rows.map((one) => one.textContent),
      );
    const groupBy = async (label) => {
      await page.click('#treeGrouping');
      await ui.chooseItem(page, label);
      await settle(page);
      return groups();
    };
    const areas = await groupBy('По областям');
    check('an area and the rest', same(areas, ['Область А', 'Вне областей']), areas);
    await treeRow(page, 'Область А').locator('.treename').click();
    await settle(page);
    check('what stands inside is listed', await treeRow(page, 'Руины А').isVisible());
    const owners = await groupBy('По владельцам');
    check('by owners', same(owners, ['Север', 'Без владельца']), owners);
    const purposes = await groupBy('По назначению');
    check('by purpose', same(purposes, ['Охрана', 'Без назначения']), purposes);
    const types = await groupBy('По типам');
    check('by types', types.includes('Озёра') && types.length >= 9, types);
    await shot(page, 'folders-grouping');
    check('nothing of it is an edit', (await read.undoN(page)) === 0);
    await page.reload();
    await ui.whenReady(page);
    await openTree(page);
    await page.click('#treeGrouping');
    const chosen = await page.textContent('#menuPopover [aria-checked="true"]');
    check('the choice is remembered', chosen === 'По типам', chosen);
  }

  /** In a view that is only looked at nothing of the arrangement changes, but hiding works. */
  async function viewLock() {
    const page = await openWith(OBJECTS);
    await openKind(page, 'Озёра');
    await moveByMenu(page, 'Озеро А', {newName: 'Папка'});
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await openTree(page);
    const [before, start] = [await arrangement(page), await read.undoN(page)];
    await page.click('#treeNewFolder');
    check('no new folder', !(await page.isVisible('#nameModal')));
    check('the view says why', /просмотр/.test(await page.textContent('#blockedText')));
    await treeRow(page, 'Папка').locator('.treename').click();
    await page.focus('#treeList');
    await press(page, 'Delete');
    check('nothing is deleted', same(await arrangement(page), before));
    check('and no step is made', (await read.undoN(page)) === start);
    await treeRow(page, 'Папка').hover();
    await treeRow(page, 'Папка').locator('.treeeye').click();
    await settle(page);
    check(
      'hiding is not an edit',
      (await hiddenNote(page)) === 'Скрыто · 1',
      await hiddenNote(page),
    );
    check('the other view shows it', (await hiddenNote(page, 'scene')) === '');
    await shot(page, 'folders-pair');
  }

  await run({nested, removal, dragging, keyboard, dynamic, groupings, viewLock});
})();
