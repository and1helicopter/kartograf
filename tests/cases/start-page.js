// The start page, the lists of projects and closing, on simulated storage: what the page offers, what a choice opens,
// and that a link, a project of the library and a copy for recovery are three different things.
const {startSession} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {markOf, waitForMark, setFake, diskOf, rename, reload, saveBy, dialogText} = steps;
  /** The usual start: nothing is remembered, so the page opens by itself. */
  const open = (options = {}) =>
    steps.openOnFake(session, {...options, stored: {startup: 'start', ...options.stored}});
  const isStart = (page) => page.isVisible('#startPage');
  const nameOf = (page) => page.inputValue('#mapName');
  const FILE = 'долина.kartograf.json';
  const list = (page, id) =>
    page.locator(`#${id} .projrow b`).evaluateAll((names) => names.map((name) => name.textContent));
  const pane = async (page, name) => {
    if (await page.isVisible('#projectsModal'))
      await page.click(`#projectsNav [data-pane="${name}"]`);
    else
      await ui.runFromMenu(
        page,
        'file',
        {recent: 'recent', library: 'projectLibrary', recovery: 'keptMaps'}[name],
      );
    await page.waitForTimeout(150);
  };

  /** Journey 29: the page, a new world, the first save, Ctrl+S; after a reload the project goes on. */
  async function start() {
    const page = await open({stored: {startup: ''}});
    check('the start page is the usual beginning', await isStart(page));
    check(
      'an example is no project of yours',
      (await page.innerText('#startGoOn')).startsWith('Посмотреть пример'),
    );
    check('there is nothing recent', !(await page.isVisible('#startRecentPart')));
    await shot(page, 'start-first');
    await page.keyboard.press('Escape');
    check('Esc shows the map', !(await isStart(page)));
    await ui.runFromMenu(page, 'file', 'startPage');
    await page.click('#startNew');
    check('the new world opens over the page', await page.isVisible('#newModal'));
    await page.keyboard.press('Escape');
    check(
      'Esc comes back to the page',
      (await isStart(page)) && !(await page.isVisible('#newModal')),
    );
    await page.click('#startNew');
    await page.fill('#newName', 'Долина');
    await page.click('[data-tpl="plain"]');
    await page.click('#newCreate');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Долина');
    check(
      'creating leads to the map',
      !(await isStart(page)) && !(await page.isVisible('#newModal')),
    );
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('the second save asks nothing', (await diskOf(page)).pickerCalls === 1);

    await reload(page);
    check('the page comes back after a reload', await isStart(page));
    const goOn = await page.innerText('#startGoOn');
    check(
      'with the last project',
      goOn.startsWith('Продолжить') && goOn.includes('Долина 2'),
      goOn,
    );
    await shot(page, 'start-again');
    await page.click('#startGoOn');
    check('«Продолжить» opens it', !(await isStart(page)) && (await nameOf(page)) === 'Долина 2');
    check('it is still saved', (await markOf(page)).state === 'Сохранён', await markOf(page));
    await rename(page, 'Долина 3');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check(
      'and keeps its place',
      (await diskOf(page)).files[FILE] === 'Долина 3',
      await diskOf(page),
    );

    await ui.openSettings(page, 'setSaving');
    await page.selectOption('#startupChoice', 'last');
    await page.keyboard.press('Escape');
    await reload(page);
    check(
      '«Последний проект» skips the page',
      !(await isStart(page)) && (await nameOf(page)) === 'Долина 3',
    );
  }

  /** Journey 30: three lists; taking a link away deletes nothing; a broken link says why. */
  async function lists() {
    const page = await open();
    await page.keyboard.press('Escape');
    await rename(page, 'В файле');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await ui.runFromMenu(page, 'file', 'startPage');
    const goOn = await page.innerText('#startGoOn');
    check('a saved example is no example any more', goOn.startsWith('Продолжить'), goOn);
    await page.keyboard.press('Escape');
    await rename(page, 'В библиотеке');
    await saveBy(page, 'library', '', 'Control+Shift+S');
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Заменённая');
    await ui.openNewWorld(page);
    await page.fill('#newName', 'Новая');
    await page.click('#newCreate');
    await page.click('#askGo');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Новая');

    await pane(page, 'recent');
    const recent = await list(page, 'recentList');
    check('two links', recent.join() === 'В библиотеке,В файле', recent);
    await shot(page, 'start-recent');
    await pane(page, 'library');
    check('one entry of the library', (await list(page, 'libraryList')).join() === 'В библиотеке');
    await pane(page, 'recovery');
    const copies = await list(page, 'recoveryList');
    check('the replaced map is under recovery', copies.includes('Заменённая'), copies);

    await pane(page, 'recent');
    await page.click('#recentList .projrow:first-child >> text="Убрать"');
    await page.waitForTimeout(150);
    check('the link has gone', (await list(page, 'recentList')).join() === 'В файле');
    await pane(page, 'library');
    check('its project has not', (await list(page, 'libraryList')).join() === 'В библиотеке');

    await page.evaluate((name) => {
      const {files} = window.__fake;
      files.set('переехал.kartograf.json', files.get(name));
      files.delete(name);
    }, FILE);
    await pane(page, 'recent');
    await page.click('#recentList >> text="Открыть"');
    await page.waitForSelector('.projproblem');
    check('a broken link says why', /больше нет/.test(await page.innerText('.projproblem')));
    await shot(page, 'start-broken-link');
    await setFake(page, {next: 'переехал.kartograf.json'});
    await page.click('.projproblem button');
    await page.click('#askGo');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'В файле');
    check(
      'the file found by hand opens',
      (await markOf(page)).state === 'Сохранён',
      await markOf(page),
    );
    await pane(page, 'library');
    await page.click('#libraryList >> text="Открыть"');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'В библиотеке');
    check('an entry of the library opens', (await markOf(page)).state === 'Сохранён');
    await rename(page, 'В библиотеке 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    await pane(page, 'library');
    check('and is saved to itself', (await list(page, 'libraryList')).join() === 'В библиотеке 2');
    await page.click('#libraryList >> text="Удалить…"');
    check('deleting asks', /пропадёт из этого браузера/.test(await dialogText(page, 'askModal')));
    await page.click('#askCancel');
    check('«Отмена» deletes nothing', (await list(page, 'libraryList')).length === 1);
  }

  /** A broken link goes only when its own project has been found. */
  async function relinked() {
    const page = await open();
    await page.keyboard.press('Escape');
    await rename(page, 'Чужая');
    await ui.openNewWorld(page);
    await page.fill('#newName', 'Вторая');
    await page.click('[data-tpl="plain"]');
    await page.click('#newCreate');
    await page.click('#askGo');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Вторая');
    await saveBy(page, 'file', 'вторая.kartograf.json');
    await waitForMark(page, 'Сохранён');
    await ui.openNewWorld(page);
    await page.fill('#newName', 'Первая');
    await page.click('[data-tpl="plain"]');
    await page.click('#newCreate');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Первая');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await page.evaluate((name) => {
      const {files} = window.__fake;
      files.set('переехала.kartograf.json', files.get(name));
      files.delete(name);
    }, FILE);
    const find = async (next, name) => {
      await pane(page, 'recent');
      const row = page.locator('#recentList .projrow', {hasText: FILE});
      await row.locator('text="Открыть"').click();
      await page.waitForSelector('.projproblem button');
      await setFake(page, {next});
      await page.click('.projproblem button');
      await page.waitForFunction(
        (title) => document.getElementById('mapName').value === title,
        name,
      );
      await page.waitForTimeout(200);
      await pane(page, 'recent');
      return page.locator('#recentList .projrow small').allTextContents();
    };
    let links = await find('вторая.kartograf.json', 'Вторая');
    const isKept = links.length === 2 && links.some((text) => text.includes(FILE));
    check('another project leaves the link', isKept, links);
    links = await find('переехала.kartograf.json', 'Первая');
    const isMoved = links.length === 2 && links.some((text) => text.includes('переехала'));
    check('its own project moves it', isMoved && !links.some((text) => text.includes(FILE)), links);

    await setFake(page, {dbError: 'InvalidStateError'});
    await page.click('#recentList .projrow:first-child >> text="Убрать"');
    await page.waitForTimeout(200);
    const left = await list(page, 'recentList');
    check('a refused removal keeps the link', left.length === 2, left);
    check('and says why', /хранить данные/.test(await page.textContent('#toast')));
  }

  /** Closing asks once, writes nothing afterwards, and has nothing to go on with. */
  async function closing() {
    const page = await open();
    await page.keyboard.press('Escape');
    await rename(page, 'Долина');
    await ui.runFromMenu(page, 'file', 'closeProject');
    check('closing asks', await page.isVisible('#askModal'));
    await page.click('#askCancel');
    check(
      '«Отмена» keeps the project',
      !(await isStart(page)) && (await nameOf(page)) === 'Долина',
    );
    await ui.runFromMenu(page, 'file', 'closeProject');
    await setFake(page, {next: FILE});
    await page.click('#askSave');
    await page.click('#saveWays [data-way="file"]');
    await page.waitForSelector('#startPage:not([hidden])');
    check('there is nothing to go on with', !(await page.isVisible('#startGoOn')));
    check('the header claims nothing', (await markOf(page)).state === '', await markOf(page));
    await shot(page, 'start-closed');
    const stamp = () =>
      page.evaluate(
        () => window.__fake.databases.get('kartograf').get('maps').get('current-owner').stamp,
      );
    const before = await stamp();
    await page.keyboard.press('Escape');
    check('Esc does not open a closed project', await isStart(page));
    await page.keyboard.press('Control+S');
    await page.waitForTimeout(1500);
    check('nothing is written after closing', before === (await stamp()));
    check(
      'and nothing is saved',
      !(await page.isVisible('#saveModal')) && (await diskOf(page)).writes === 1,
    );
    await reload(page);
    check('a reload stays closed', (await isStart(page)) && !(await page.isVisible('#startGoOn')));
    await page.click('#startRecent .startcard');
    await page.waitForFunction(() => document.getElementById('startPage').hidden);
    check('a recent card opens it again', (await nameOf(page)) === 'Долина');
    check('as saved', (await markOf(page)).state === 'Сохранён', await markOf(page));
  }

  /** Without storage the page still leads to the map, and the lists say why they are empty. */
  async function noStorage() {
    const page = await open({fake: {isDbBlocked: true, hasPickers: false}});
    check('the page opens', await isStart(page));
    await page.click('#startLibrary');
    await page.waitForTimeout(200);
    check(
      'the library says why it is empty',
      /не даёт сайту хранить/.test(await page.innerText('#libraryList')),
    );
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await rename(page, 'Долина');
    await page.waitForTimeout(1500);
    check(
      'the missing copy is told',
      (await markOf(page)).copy === 'Копии для восстановления нет',
      await markOf(page),
    );
    await page.keyboard.press('Control+S');
    const library = await page.innerText('#saveWays [data-way="library"]');
    check('the library is refused with a reason', /хранилище выключено/.test(library), library);
    const download = page.locator('#saveWays [data-way="download"]');
    check('a download is left', (await download.getAttribute('aria-disabled')) === 'false');
  }

  await run({start, lists, relinked, closing, noStorage});
})();
