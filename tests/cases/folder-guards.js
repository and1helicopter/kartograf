// «Структура», tab «Объекты»: what a folder must not do. A held Delete takes one folder away and no more; «Не выгружать»
// through a folder never goes past a lock, and what nobody sees is asked about. Nothing is exported, only the flags are read.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square} = require('../structure-steps');

const HELD_REPEATS = 5;

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, openTree, treeRow, chooseForRow, openKind, hiddenNote} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const zone = (name, x, fields = {}) => ({
    ...{type: 'custom', name, pts: square(x, 120, 30)},
    ...fields,
  });
  const folder = (id, fields = {}) => ({id, name: `Папка ${id}`, ...fields});
  /** The map with these areas and folders, as if they had been there from the beginning. */
  const openWith = async ({zones, folders, lists = {}}, options) => {
    const page = await open(options);
    await page.evaluate((list) => (window.__kartograf.world().folders = list), folders);
    await putObjects(page, {...lists, zones});
    await openTree(page);
    return page;
  };
  const press = async (page, key) => {
    await page.keyboard.press(key);
    await settle(page);
  };
  /** A key that stays down: the first press and its repeats. */
  const hold = async (page, key) => {
    for (let k = 0; k <= HELD_REPEATS; k++) {
      await page.keyboard.down(key);
      await settle(page);
    }
    await page.keyboard.up(key);
    await settle(page);
  };
  /** Everything that the changes of folders write. */
  const arranged = (page) =>
    page.evaluate(() => {
      const {folders, zones} = window.__kartograf.world();
      return JSON.stringify({folders, zones});
    });
  const folderIds = (page) =>
    page.evaluate(() => window.__kartograf.world().folders.map(({id}) => id));
  const isExcluded = (page, id) =>
    page.evaluate(
      (wanted) => !!window.__kartograf.world().folders.find((one) => one.id === wanted).isExcluded,
      id,
    );
  const goTo = async (page, name) => {
    const row = treeRow(page, name);
    // a click opens or closes a folder: twice leaves it as it was
    for (let k = 0; k < 2; k++) await row.locator('.treename').click();
    await page.focus('#treeList');
    await settle(page);
  };
  const noteText = async (page) =>
    (await page.isVisible('#blocked')) ? page.innerText('#blockedText') : '';
  const closeNote = async (page) => {
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
  };
  const answerNote = async (page) => {
    await page.click('#blockedFix');
    await settle(page);
  };
  /** Does something that has to be refused: nothing changes, no step is made, the note has the numbers. */
  const isRefused = async (page, name, act, wanted) => {
    const [before, start] = [await arranged(page), await read.undoN(page)];
    await act();
    const told = await noteText(page);
    const isKept = (await arranged(page)) === before && (await read.undoN(page)) === start;
    check(name, isKept && wanted.every((part) => part.test(told)), {told, isKept});
  };
  const moveByMenu = async (page, name, path) => {
    await chooseForRow(page, name, 'В папку…');
    await page.selectOption('#folderSelect', {label: path});
    const counted = await page.innerText('#folderCount');
    await page.click('#folderModal .btn.primary');
    await settle(page);
    return counted;
  };
  const dragRow = async (page, name, onto) => {
    const place = async (row) => {
      const {x, y, width, height} = await treeRow(page, row).boundingBox();
      return [x + width / 3, y + height / 2];
    };
    await page.mouse.move(...(await place(name)));
    await page.mouse.down();
    await page.mouse.move(...(await place(onto)), {steps: 6});
    await page.mouse.up();
    await settle(page);
  };

  /** One press of Delete is one folder, however long the key is held; the next press is a wish of its own. */
  async function heldDelete() {
    for (const lang of ['ru', 'en']) {
      const page = await openWith(
        {
          zones: [zone('Область А', 160, {folder: 'c1'})],
          folders: [
            ...[folder('a'), folder('b'), folder('c')],
            ...[folder('c1', {parent: 'c'}), folder('c2', {parent: 'c'})],
            folder('d', {filter: {kinds: ['zones']}}),
            folder('e', {filter: {kinds: ['pois']}}),
          ],
        },
        {lang},
      );
      const holdOn = async (name, id) => {
        const [before, start] = [await folderIds(page), await read.undoN(page)];
        await goTo(page, name);
        await hold(page, 'Delete');
        const [after, now] = [await folderIds(page), await read.undoN(page)];
        const isOne = same(
          after,
          before.filter((one) => one !== id),
        );
        check(`${lang}: ${name} goes alone`, isOne, after);
        check(`${lang}: ${name} is one step`, now === start + 1, now - start);
      };
      await holdOn('Папка a', 'a');
      await holdOn('Папка c', 'c');
      await holdOn('Папка d', 'd');
      await press(page, 'Control+z');
      check(`${lang}: an undo returns it`, (await folderIds(page)).includes('d'));

      await goTo(page, 'Папка c1');
      const start = await read.undoN(page);
      for (let k = 0; k < 2; k++) await press(page, 'Delete');
      const left = await folderIds(page);
      check(`${lang}: two presses are two folders`, left.length === 3, left);
      check(`${lang}: and two steps`, (await read.undoN(page)) === start + 2);

      const current = () => page.getAttribute('#treeList', 'aria-activedescendant');
      // one press goes one row down, a held key more than that
      await press(page, 'Home');
      const first = await current();
      await press(page, 'ArrowDown');
      const next = await current();
      await press(page, 'Home');
      await hold(page, 'ArrowDown');
      const beyond = await current();
      const isFurther = new Set([first, next, beyond]).size === 3;
      check(`${lang}: a held arrow goes on`, isFurther, [first, next, beyond]);
      const steady = await arranged(page);
      await press(page, 'Home');
      await hold(page, 'F2');
      check(`${lang}: a held F2 asks once`, await page.isVisible('#nameModal'));
      await press(page, 'Escape');
      check(`${lang}: and changes nothing`, (await arranged(page)) === steady);
    }
  }

  /** What is locked inside keeps the whole folder in the game, or out of it; the way out is offered. */
  async function lockedInside() {
    const page = await openWith({
      zones: [
        zone('Область А', 160, {folder: 'a', isLocked: true}),
        zone('Область Б', 200, {folder: 'a'}),
        zone('Область В', 240, {folder: 'in', isUnpickable: true}),
        zone('Область Г', 280, {folder: 'out', isLocked: true}),
      ],
      folders: [
        folder('a'),
        folder('b'),
        folder('in', {parent: 'b', isLocked: true}),
        folder('out', {isExcluded: true}),
      ],
    });
    const turn = (name) => () => chooseForRow(page, name, 'Не выгружать в игру');
    await treeRow(page, 'Папка a').locator('.treename').click({button: 'right'});
    const offered = await page.innerText('#menuPopover');
    const isCounted = /выгружаться объектов: 2/.test(offered) && /объектов: 1/.test(offered);
    check('the menu has the numbers', isCounted, offered);
    await shot(page, 'guards-menu');
    await press(page, 'Escape');
    const object = [/выгружаться объектов: 2/, /Заблокировано объектов: 1/, /ничего не изменено/];
    await isRefused(page, 'a locked object keeps the folder', turn('Папка a'), object);
    await shot(page, 'guards-locked');
    const start = await read.undoN(page);
    await answerNote(page);
    check('the lock comes off in one step', (await read.undoN(page)) === start + 1);
    await turn('Папка a')();
    check('then it can be left out', await isExcluded(page, 'a'));
    const told = await page.textContent('#toast');
    check('the result is told', /Не выгружается объектов: 2/.test(told), told);
    check('in one step', (await read.undoN(page)) === start + 2);
    const own = await page.evaluate(() =>
      window.__kartograf.world().zones.some((one) => one.isExcluded),
    );
    check('the objects have no flag of their own', !own);
    await press(page, 'Control+z');
    check('one undo returns it', !(await isExcluded(page, 'a')));

    const inner = [/выгружаться объектов: 1/, /Заблокировано папок: 1/];
    await isRefused(page, 'a locked inner folder keeps it', turn('Папка b'), inner);
    await answerNote(page);
    await turn('Папка b')();
    check('a lock on selection alone does not', await isExcluded(page, 'b'));

    const back = [/Вернётся в игру объектов: 1/, /Заблокировано объектов: 1/];
    await isRefused(page, 'the way back is guarded too', turn('Папка out'), back);
    await closeNote(page);
    await isRefused(
      page,
      'and taking the folder away',
      () => chooseForRow(page, 'Папка out', 'Удалить папку, объекты оставить'),
      back,
    );
    await closeNote(page);
  }

  /** A locked layer holds for folders as well. */
  async function lockedLayer() {
    const page = await openWith({
      zones: [zone('Область А', 160, {folder: 'a'})],
      folders: [folder('a')],
    });
    await openKind(page, 'Папка a');
    await page.click('#layersTab');
    await steps.chooseForLayer(page, 'zonesOn', 'Запретить правку');
    await openTree(page);
    const turn = () => chooseForRow(page, 'Папка a', 'Не выгружать в игру');
    await isRefused(page, 'a locked layer keeps the folder', turn, [/объектов: 1.*объектов: 1/]);
    await answerNote(page);
    await turn();
    check('without the lock it works', await isExcluded(page, 'a'));
  }

  /** Hidden contents are uncovered and asked about; the answer is good for this very change only. */
  async function unseen() {
    const page = await openWith({
      zones: [zone('Область А', 160, {folder: 'a'}), zone('Область Б', 200, {folder: 'a'})],
      folders: [folder('a')],
    });
    await openKind(page, 'Папка a');
    const hide = async () => {
      await chooseForRow(page, 'Область А', 'Скрыть');
      check('one is hidden', (await hiddenNote(page)) !== '');
    };
    const turn = () => chooseForRow(page, 'Папка a', 'Не выгружать в игру');
    const asked = [/выгружаться объектов: 2/, /Сейчас не видно: 1/, /Ничего не изменено/];
    await hide();
    await isRefused(page, 'the first attempt asks', turn, asked);
    await shot(page, 'guards-unseen');
    const [before, start] = [await arranged(page), await read.undoN(page)];
    await closeNote(page);
    check('closing the note is a refusal', (await arranged(page)) === before);

    await press(page, 'Shift+H');
    await hide();
    await turn();
    await answerNote(page);
    check('the button confirms', await isExcluded(page, 'a'));
    check('in one step', (await read.undoN(page)) === start + 1);

    await press(page, 'Shift+H');
    await hide();
    const back = [/Вернётся в игру объектов: 2/, /Сейчас не видно: 1/];
    await isRefused(page, 'the way back asks too', turn, back);
    // one more object comes into the folder while the note is open
    await putObjects(page, {zones: [zone('Область В', 240, {folder: 'a'})]});
    await answerNote(page);
    const again = await noteText(page);
    check('other contents are asked about anew', /объектов: 3/.test(again), again);
    check('and nothing is changed yet', await isExcluded(page, 'a'));
    await answerNote(page);
    check('then it is done', !(await isExcluded(page, 'a')));
    check('in one step as well', (await read.undoN(page)) === start + 2);
  }

  /** Moving a folder under one that is left out, and out of it, by the menu and by hand. */
  async function moves() {
    const page = await openWith({
      zones: [
        zone('Область А', 160, {folder: 'free'}),
        zone('Область Б', 200, {folder: 'held', isLocked: true}),
        zone('Область В', 240),
      ],
      folders: [folder('free'), folder('held'), folder('out', {isExcluded: true})],
    });
    await openKind(page, 'Папка out');
    const held = [/выгружаться объектов: 1/, /Заблокировано объектов: 1/];
    let counted = '';
    const byMenu = async () => (counted = await moveByMenu(page, 'Папка held', 'Папка out'));
    await isRefused(page, 'the dialog cannot take a locked one there', byMenu, held);
    check(
      'it has shown the numbers',
      held.every((part) => part.test(counted)),
      counted,
    );
    await closeNote(page);
    const byHand = () => dragRow(page, 'Папка held', 'Папка out');
    await isRefused(page, 'neither can a drag', byHand, held);
    await closeNote(page);

    const start = await read.undoN(page);
    const parentOf = (id) =>
      page.evaluate(
        (wanted) => window.__kartograf.world().folders.find((one) => one.id === wanted).parent,
        id,
      );
    const drop = () => dragRow(page, 'Папка free', 'Папка out');
    await isRefused(page, 'a drag tells its numbers first', drop, [/выгружаться объектов: 1/]);
    await shot(page, 'guards-drag');
    await answerNote(page);
    check('then the folder moves', (await parentOf('free')) === 'out');
    check('in one step', (await read.undoN(page)) === start + 1);
    const told = await page.textContent('#toast');
    check('with the result', /Не выгружается объектов: 1/.test(told), told);
    const shown = await moveByMenu(page, 'Папка free', 'Без папки');
    check('the dialog tells about the way back', /Вернётся в игру объектов: 1/.test(shown), shown);
    check('and is the answer itself', (await parentOf('free')) === undefined);
    check('one step again', (await read.undoN(page)) === start + 2);
  }

  /** Taking away a folder that is left out returns its objects to the game: it is said before and after. */
  async function dissolving() {
    const page = await openWith({
      zones: [zone('Область А', 160, {folder: 'out'}), zone('Область Б', 200, {folder: 'in'})],
      folders: [
        folder('out', {isExcluded: true}),
        folder('in', {parent: 'out', isLocked: true}),
        folder('plain'),
      ],
    });
    await openKind(page, 'Папка out');
    await goTo(page, 'Папка out');
    const key = () => press(page, 'Delete');
    const held = [/Вернётся в игру объектов: 2/, /Заблокировано папок: 1/];
    await isRefused(page, 'a locked folder inside keeps it', key, held);
    await answerNote(page);
    await goTo(page, 'Папка out');
    await isRefused(page, 'the key tells the numbers first', key, [/Вернётся в игру объектов: 2/]);
    const start = await read.undoN(page);
    await key();
    const told = await page.textContent('#toast');
    check('the second press does it', !(await folderIds(page)).includes('out'));
    check('the return to the game is told', /Выгружается объектов: 2/.test(told), told);
    check('it is one step', (await read.undoN(page)) === start + 1);
    await press(page, 'Control+z');
    check('one undo returns the folder', await isExcluded(page, 'out'));
    await goTo(page, 'Папка plain');
    await key();
    check('an ordinary folder goes at once', !(await folderIds(page)).includes('plain'));
  }

  /** Objects one by one: the locked are passed over; a folder that is gone is no way to the top. */
  async function batches() {
    const page = await openWith({
      zones: [
        zone('Область А', 160, {folder: 'in', owner: 'Север'}),
        zone('Область Б', 200, {folder: 'in', isLocked: true}),
        zone('Область В', 240, {folder: 'in', owner: 'Юг'}),
      ],
      folders: [folder('in'), folder('out', {isExcluded: true}), folder('gone')],
    });
    await openKind(page, 'Папка in');
    const placeOf = () =>
      page.evaluate(() => window.__kartograf.world().zones.map((one) => one.folder));
    const choose = async (names) => {
      for (const [k, name] of names.entries())
        await treeRow(page, name)
          .locator('.treename')
          .click({modifiers: k ? ['Control'] : []});
    };
    await choose(['Область А', 'Область В']);
    const clear = page.locator('#clearOwner');
    check('different owners can be cleared', await clear.isVisible());
    await shot(page, 'guards-owners');
    await clear.click();
    await settle(page);
    const owners = await page.evaluate(() =>
      window.__kartograf.world().zones.filter((one) => one.owner),
    );
    check('all of them at once', owners.length === 0, owners);
    check('then the button goes', !(await clear.isVisible()));
    const cleared = await read.undoN(page);
    await choose(['Область В', 'Область А']);
    check('and does not come back for nothing', !(await clear.isVisible()));
    check('one step in all', (await read.undoN(page)) === cleared && cleared === 1, cleared);
    await press(page, 'Control+z');

    await choose(['Область А', 'Область Б', 'Область В']);
    const start = await read.undoN(page);
    const counted = await moveByMenu(page, 'Область А', 'Папка out');
    const isTold = /перенести: 2, заблокировано 1/.test(counted) && /объектов: 2/.test(counted);
    check('the dialog counts both', isTold, counted);
    check('the locked one stays', same(await placeOf(), ['out', 'in', 'out']), await placeOf());
    const told = await noteText(page);
    const isResult = /Перенесено: 2/.test(told) && /Не выгружается объектов: 2/.test(told);
    check('the result has all numbers', isResult && /пропущено: 1/.test(told), told);
    check('it is one step', (await read.undoN(page)) === start + 1);
    await press(page, 'Control+z');

    await treeRow(page, 'Область А').locator('.treename').click({button: 'right'});
    await ui.chooseItem(page, 'В папку…');
    await page.selectOption('#folderSelect', {label: 'Папка gone'});
    await page.evaluate(() => {
      const world = window.__kartograf.world();
      world.folders = world.folders.filter(({id}) => id !== 'gone');
    });
    const before = await arranged(page);
    await page.click('#folderModal .btn.primary');
    await settle(page);
    check('a folder that is gone takes nothing', (await arranged(page)) === before);
    const said = await page.textContent('#toast');
    check('and it is said', /Папки уже нет/.test(said), said);
  }

  /** A locked object that keeps its owner is no reason to clear once more. */
  async function lockedOwner() {
    const page = await openWith({
      zones: [
        zone('Область А', 160, {owner: 'Север'}),
        zone('Область Б', 200, {owner: 'Юг', isLocked: true}),
      ],
      folders: [],
    });
    await openKind(page, 'Области');
    for (const [name, modifiers] of [['Область А', []], ['Область Б', ['Control']]]) // prettier-ignore
      await treeRow(page, name).locator('.treename').click({modifiers});
    await page.click('#clearOwner');
    await settle(page);
    const owners = () =>
      page.evaluate(() => window.__kartograf.world().zones.map((one) => one.owner || ''));
    check('the locked one keeps its owner', same(await owners(), ['', 'Юг']), await owners());
    check('it is one step', (await read.undoN(page)) === 1);
    if (await page.isVisible('#clearOwner')) {
      await page.click('#clearOwner');
      await settle(page);
    }
    check('once more is no step', (await read.undoN(page)) === 1, await read.undoN(page));
    await shot(page, 'guards-locked-owner');
  }

  /** Several objects by hand: the locked ones are counted before the answer. */
  async function dragMany() {
    const page = await openWith({
      zones: [
        zone('Область А', 160),
        zone('Область Б', 200, {isLocked: true}),
        zone('Область В', 240),
      ],
      folders: [folder('out', {isExcluded: true})],
    });
    await openKind(page, 'Области');
    for (const [k, name] of ['Область А', 'Область Б', 'Область В'].entries())
      await treeRow(page, name)
        .locator('.treename')
        .click({modifiers: k ? ['Control'] : []});
    const told = [/объектов: 2/, /Заблокировано и останется: 1/];
    const drop = () => dragRow(page, 'Область А', 'Папка out');
    await isRefused(page, 'the skipped one is told before the move', drop, told);
    await shot(page, 'guards-drag-many');
    await answerNote(page);
    const places = await page.evaluate(() =>
      window.__kartograf.world().zones.map((one) => one.folder || ''),
    );
    check('two have moved', same(places, ['out', '', 'out']), places);
    check('in one step', (await read.undoN(page)) === 1);
  }

  /** The folder goes while a name for a new one inside it is asked: nothing appears at the top instead. */
  async function goneParent() {
    const page = await openWith({zones: [], folders: [folder('a'), folder('b')]});
    await chooseForRow(page, 'Папка a', 'Новая папка внутри…');
    await page.waitForSelector('#nameModal:not([hidden])');
    await page.evaluate(() => {
      const world = window.__kartograf.world();
      world.folders = world.folders.filter(({id}) => id !== 'a');
    });
    await press(page, 'Enter');
    check('no folder is made', same(await folderIds(page), ['b']), await folderIds(page));
    check('no step either', (await read.undoN(page)) === 0);
    const said = await page.textContent('#toast');
    check('and it is said', /Папки уже нет/.test(said), said);
  }

  /** The same words in English, without Russian among them. */
  async function english() {
    const page = await openWith(
      {
        zones: [
          zone('Zone A', 160, {folder: 'a', isLocked: true, owner: 'North'}),
          zone('Zone B', 200, {folder: 'a', owner: 'South'}),
        ],
        folders: [
          {id: 'a', name: 'Folder A'},
          {id: 'b', name: 'Folder B', isExcluded: true},
        ],
      },
      {lang: 'en'},
    );
    const isEnglish = (name, text) => check(name, !!text && !/[а-яё]/i.test(text), text);
    await treeRow(page, 'Folder A').locator('.treename').click({button: 'right'});
    isEnglish('the menu', await page.innerText('#menuPopover'));
    await shot(page, 'guards-menu-en');
    await ui.chooseItem(page, 'Leave out of the game');
    await settle(page);
    isEnglish('the refusal', await page.innerText('#blocked'));
    await shot(page, 'guards-locked-en');
    await answerNote(page);
    await openKind(page, 'Folder A');
    await chooseForRow(page, 'Folder A', 'To folder…');
    await page.selectOption('#folderSelect', {label: 'Folder B'});
    isEnglish('the dialog', await page.innerText('#folderModal'));
    await shot(page, 'guards-dialog-en');
    await page.click('#folderCancel');
    await dragRow(page, 'Folder A', 'Folder B');
    isEnglish('the question', await page.innerText('#blocked'));
    await answerNote(page);
    isEnglish('the result', await page.innerText('#toast'));
    await openKind(page, 'Folder B');
    await openKind(page, 'Folder A');
    await treeRow(page, 'Zone A').locator('.treename').click();
    await treeRow(page, 'Zone B')
      .locator('.treename')
      .click({modifiers: ['Control']});
    isEnglish('the button for the owners', await page.innerText('#clearOwner'));
  }

  /** A running task and a view that is only looked at come before all of this. */
  async function heldProject() {
    const page = await openWith({
      zones: [zone('Область А', 160, {folder: 'a'})],
      folders: [folder('a'), folder('out', {isExcluded: true})],
    });
    await openKind(page, 'Папка out');
    await page.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    await settle(page);
    const drag = () => dragRow(page, 'Папка a', 'Папка out');
    await isRefused(page, 'a task refuses a drag', drag, [/до её конца/]);
    await closeNote(page);
    await goTo(page, 'Папка out');
    await isRefused(page, 'and the key', () => press(page, 'Delete'), [/до её конца/]);
    await page.evaluate(() => window.fixture.end());
    await settle(page);
    await closeNote(page);
    await chooseForRow(page, 'Папка a', 'Не выгружать в игру');
    check('afterwards an ordinary change is made at once', await isExcluded(page, 'a'));
  }

  /** 3D pair: the map is only looked at. */
  async function viewLock() {
    const page = await openWith({
      zones: [zone('Область А', 160, {folder: 'a'})],
      folders: [folder('a'), folder('out', {isExcluded: true})],
    });
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await openTree(page);
    await treeRow(page, 'Папка a').locator('.treename').click({button: 'right'});
    const item = page.getByRole('menuitemcheckbox', {name: 'Не выгружать в игру'});
    check('the item is off', await item.isDisabled());
    await press(page, 'Escape');
    const drag = () => dragRow(page, 'Папка a', 'Папка out');
    await isRefused(page, 'a drag is refused by the view', drag, [/просмотр/]);
  }

  await run({
    ...{heldDelete, lockedInside, lockedLayer, unseen, moves, dissolving, batches},
    ...{english, heldProject, viewLock, lockedOwner, dragMany, goneParent},
  });
})();
