// Saving by hand on simulated storage: where the first save asks to write, what counts as saved, what a failure offers,
// what stands between an unsaved project and another one. No file, download or database of the browser is touched.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {markOf, waitForMark, setFake, diskOf, rename, saveBy, dialogText} = steps;
  const open = (options) => steps.openOnFake(session, options);
  const pressSave = async (page, key = 'Control+S') => {
    await page.keyboard.press(key);
    await settle(page);
  };
  const FILE = 'долина.kartograf.json';

  /** The first save asks for a place; «Сохранён» comes only when the stream has closed. */
  async function first() {
    const page = await open();
    check('an untouched example has no mark', (await markOf(page)).state === '');
    await rename(page, 'Долина');
    check('an edit is told', (await markOf(page)).state === 'Изменён');
    await pressSave(page);
    const ways = await page
      .locator('#saveWays [data-way]')
      .evaluateAll((rows) =>
        rows.map((row) => [row.dataset.way, row.getAttribute('aria-disabled')]),
      );
    check(
      'four ways are offered',
      ways.length === 4 && ways.every(([, off]) => off === 'false'),
      ways,
    );
    check(
      'the first way has the focus',
      (await page.evaluate(() => document.activeElement.dataset.way)) === 'file',
    );
    await shot(page, 'saving-first');
    await page.keyboard.press('Escape');
    check('Esc closes the question', !(await page.isVisible('#saveModal')));
    check('and nothing is written', (await diskOf(page)).pickerCalls === 0);

    await page.evaluate(() => window.__fake.hold());
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохраняю…');
    check('nothing is confirmed while the stream is open', (await diskOf(page)).writes === 0);
    await page.evaluate(() => window.__fake.release());
    await waitForMark(page, 'Сохранён');
    const disk = await diskOf(page);
    check('the file holds the project', disk.writes === 1 && disk.files[FILE] === 'Долина', disk);
    await page.click('#saveState');
    check('the place is told', (await page.innerText('#menuPopover')).includes(FILE));
    await page.keyboard.press('Escape');
    check(
      'the copy for recovery is a line of its own',
      /Есть копия/.test((await markOf(page)).copy),
    );
  }

  /** The next saves go to the same place; an edit during a write stays unsaved. */
  async function again() {
    const page = await open();
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');
    await pressSave(page);
    await waitForMark(page, 'Сохранён');
    let disk = await diskOf(page);
    check(
      'no dialog and no picker',
      disk.pickerCalls === 1 && !(await page.isVisible('#saveModal')),
      disk,
    );
    check('the same file', disk.writes === 2 && disk.files[FILE] === 'Долина 2', disk);

    await rename(page, 'Долина 3');
    await page.evaluate(() => window.__fake.hold());
    await pressSave(page);
    await waitForMark(page, 'Сохраняю…');
    await rename(page, 'Долина 4');
    await page.evaluate(() => window.__fake.release());
    await waitForMark(page, 'Изменён');
    disk = await diskOf(page);
    check('the file has the earlier revision', disk.files[FILE] === 'Долина 3', disk);

    await page.evaluate(() => window.__fake.hold());
    await pressSave(page);
    await rename(page, 'Долина 5');
    await pressSave(page); // asked during the write: one more write follows
    await page.evaluate(() => window.__fake.release());
    await waitForMark(page, 'Сохранён');
    disk = await diskOf(page);
    check('a request during a write is answered', disk.files[FILE] === 'Долина 5', disk);

    await page.evaluate((name) => (window.__fake.files.get(name).permission = 'prompt'), FILE);
    await rename(page, 'Долина 6');
    await pressSave(page);
    await waitForMark(page, 'Сохранён');
    check('a permission is asked for once more', (await diskOf(page)).files[FILE] === 'Долина 6');
  }

  /** A state of the history is a place to stand on: walking there is no edit, but it is not what the file holds. */
  async function walking() {
    const page = await open();
    await steps.stroke(page, 256, 256);
    await steps.stroke(page, 300, 256);
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await ui.runCommand(page, 'versions');
    await page.click('#stepList li:last-child .steprow');
    await settle(page);
    check(
      'another step is not an edit',
      (await markOf(page)).state === 'Открыт другой шаг',
      await markOf(page),
    );
    await ui.openNewWorld(page);
    await page.click('#newCreate');
    check('but it is asked about', /другой шаг/.test(await dialogText(page, 'askModal')));
    await page.click('#askCancel');
    await page.keyboard.press('Escape');
    await page.click('#stepList li:first-child .steprow');
    await settle(page);
    check(
      'back at the saved step all is saved',
      (await markOf(page)).state === 'Сохранён',
      await markOf(page),
    );
  }

  /** A download is a request; the person confirms it. */
  async function download() {
    const page = await open({fake: {hasPickers: false}});
    await rename(page, 'Долина');
    await pressSave(page);
    const file = page.locator('#saveWays [data-way="file"]');
    check('files are refused with a reason', /Chrome и Edge/.test(await file.innerText()));
    await page.click('#saveWays [data-way="download"]');
    await waitForMark(page, 'Скачивание запущено');
    check('one request', (await diskOf(page)).downloads.length === 1, await diskOf(page));
    await ui.openNewWorld(page);
    await page.click('#newCreate');
    check('it does not free the project', await page.isVisible('#askModal'));
    await page.click('#askCancel');
    await page.keyboard.press('Escape');
    await rename(page, 'Долина 2');
    check('an edit after it is not in the file', (await markOf(page)).state === 'Изменён');
    await pressSave(page);
    await waitForMark(page, 'Скачивание запущено');
    await page.click('#saveState');
    await shot(page, 'saving-download');
    await ui.chooseItem(page, 'Файл на месте');
    await waitForMark(page, 'Сохранён');
    check('the way is remembered', (await diskOf(page)).downloads.length === 2, await diskOf(page));
  }

  /** Every cause has its words, the emergency copy tells how it went, and all four ways out work. */
  async function failures() {
    const page = await open();
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');

    await page.evaluate((name) => (window.__fake.files.get(name).permission = 'prompt'), FILE);
    await setFake(page, {answer: 'denied'});
    await pressSave(page);
    await page.waitForSelector('#failModal:not([hidden])');
    let text = await dialogText(page, 'failModal');
    check('a refused permission is named', /Нет разрешения/.test(text), text);
    check('the copy is told', /Аварийная копия сохранена/.test(text), text);
    await shot(page, 'saving-failure');
    await page.click('#failGoOn');
    check(
      'the mark stays',
      (await markOf(page)).state === 'Не удалось сохранить',
      await markOf(page),
    );

    await setFake(page, {
      answer: 'granted',
      writeError: 'QuotaExceededError',
      dbError: 'QuotaExceededError',
    });
    await pressSave(page);
    await page.waitForSelector('#failModal:not([hidden])');
    text = await dialogText(page, 'failModal');
    check('no space is named', /Не хватает места/.test(text), text);
    check('and the failed copy too', /тоже сохранить не удалось/.test(text), text);
    const focus = await read.focus(page);
    check('the download is at hand then', focus === 'failDownload', focus);
    check('the earlier file is whole', (await diskOf(page)).files[FILE] === 'Долина');
    await page.click('#failDownload');
    await settle(page);
    check('the download is asked for', (await diskOf(page)).downloads.length === 1);
    check(
      'and confirms nothing',
      (await markOf(page)).state === 'Не удалось сохранить',
      await markOf(page),
    );

    await setFake(page, {writeError: '', dbError: ''});
    await page.evaluate((name) => window.__fake.files.delete(name), FILE);
    await pressSave(page);
    await page.waitForSelector('#failModal:not([hidden])');
    check(
      'a missing file is named',
      /больше нет на прежнем месте/.test(await dialogText(page, 'failModal')),
    );
    await page.click('#failOther');
    await setFake(page, {next: 'другой.kartograf.json'});
    await page.click('#saveWays [data-way="file"]');
    await waitForMark(page, 'Сохранён');
    check(
      'another place takes it',
      (await diskOf(page)).files['другой.kartograf.json'] === 'Долина 2',
    );

    await rename(page, 'Долина 3');
    await setFake(page, {writeError: 'NoModificationAllowedError'});
    await pressSave(page);
    await page.waitForSelector('#failModal:not([hidden])');
    await setFake(page, {writeError: ''});
    await page.click('#failRetry');
    await waitForMark(page, 'Сохранён');
    check('a second try works', (await diskOf(page)).files['другой.kartograf.json'] === 'Долина 3');
  }

  /** «Сохранить как…» moves the place, a copy does not; a changed file is asked about. */
  async function copy() {
    const page = await open();
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');

    await ui.runFromMenu(page, 'file', 'saveCopy');
    await setFake(page, {next: 'копия.kartograf.json'});
    await page.click('#saveWays [data-way="file"]');
    await page.waitForFunction(() => window.__fake.writes === 2);
    await settle(page);
    check('a copy leaves the mark', (await markOf(page)).state === 'Изменён', await markOf(page));

    await setFake(page, {next: 'AbortError'});
    await page.focus('#mapName');
    await page.keyboard.press('Control+Shift+S');
    await page.click('#saveWays [data-way="file"]');
    await settle(page);
    check('a cancelled window says nothing', (await page.textContent('#saveProblem')) === '');
    check('and the question stays', await page.isVisible('#saveModal'));
    await setFake(page, {next: 'SecurityError'});
    await page.click('#saveWays [data-way="folder"]');
    await settle(page);
    check(
      'a refused way is closed for the session',
      /Chrome и Edge/.test(await page.innerText('#saveWays [data-way="folder"]')),
    );
    await setFake(page, {next: 'новое.kartograf.json'});
    await page.click('#saveWays [data-way="file"]');
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 3');
    await pressSave(page);
    await waitForMark(page, 'Сохранён');
    let disk = await diskOf(page);
    check(
      '«Сохранить как» moves the place',
      disk.files['новое.kartograf.json'] === 'Долина 3',
      disk,
    );
    check('the earlier file stays', disk.files[FILE] === 'Долина', disk);

    await page.evaluate(() => {
      const file = window.__fake.files.get('новое.kartograf.json');
      Object.assign(file, {text: '{"world":{"name":"чужое"}}', at: 9999});
    });
    await rename(page, 'Долина 4');
    await pressSave(page);
    check(
      'a file changed outside is asked about',
      /изменился вне/.test(await dialogText(page, 'askModal')),
    );
    await page.click('#askCancel');
    await settle(page);
    disk = await diskOf(page);
    check('cancelling writes nothing', disk.files['новое.kartograf.json'] === 'чужое', disk);
    check('and the project stays unsaved', (await markOf(page)).state === 'Изменён');

    await saveBy(page, 'library', '', 'Control+Shift+S');
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 5');
    await pressSave(page);
    await waitForMark(page, 'Сохранён');
    const entries = await page.evaluate(() =>
      [...window.__fake.databases.get('kartograf-projects').get('library').values()].map(
        (entry) => entry.name,
      ),
    );
    check(
      'the library keeps one entry',
      entries.length === 1 && entries[0] === 'Долина 5',
      entries,
    );
  }

  /** Another tab writes the entry of the library, once before the question and once while it is open. */
  async function conflict() {
    const page = await open();
    await rename(page, 'Долина');
    await saveBy(page, 'library');
    await waitForMark(page, 'Сохранён');
    const writeOutside = (name) =>
      page.evaluate((title) => {
        const library = window.__fake.databases.get('kartograf-projects').get('library');
        const [[id, entry]] = [...library];
        library.set(id, {...entry, name: title, stamp: title});
      }, name);
    const stored = () =>
      page.evaluate(() => {
        const library = window.__fake.databases.get('kartograf-projects').get('library');
        return [...library.values()].map((entry) => entry.name).join();
      });
    await writeOutside('Чужая 1');
    await rename(page, 'Долина 2');
    await pressSave(page);
    await page.waitForSelector('#askModal:not([hidden])');
    await writeOutside('Чужая 2');
    await page.click('#askGo');
    await page.waitForTimeout(300);
    check('a change during the question asks again', await page.isVisible('#askModal'));
    check('and is not written over', (await stored()) === 'Чужая 2', await stored());
    await page.click('#askCancel');
    await settle(page);
    check('cancelling leaves it', (await stored()) === 'Чужая 2', await stored());
    await pressSave(page);
    await page.click('#askGo');
    await waitForMark(page, 'Сохранён');
    check('a confirmed one is written', (await stored()) === 'Долина 2', await stored());
  }

  /** Another project: one question; «Отмена» and a failed save keep everything. */
  async function replace() {
    const page = await open();
    await rename(page, 'Долина');
    const tryNew = async () => {
      if (!(await page.isVisible('#newModal'))) await ui.openNewWorld(page);
      await page.fill('#newName', 'Другая');
      await page.click('#newCreate');
      await settle(page);
    };
    const name = () => page.inputValue('#mapName');
    await tryNew();
    await shot(page, 'saving-replace');
    await page.click('#askCancel');
    check(
      'cancelling keeps the project',
      (await name()) === 'Долина' && (await page.isVisible('#newModal')),
    );
    await tryNew();
    await page.click('#askSave');
    await page.click('#saveCancel');
    await settle(page);
    check('a cancelled save keeps it', (await name()) === 'Долина');
    await tryNew();
    await setFake(page, {writeError: 'QuotaExceededError', next: FILE});
    await page.click('#askSave');
    await page.click('#saveWays [data-way="file"]');
    await page.click('#failGoOn');
    await settle(page);
    check('a failed save keeps it', (await name()) === 'Долина');
    await setFake(page, {writeError: ''});
    await tryNew();
    await page.click('#askSave');
    await page.click('#saveWays [data-way="file"]');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Другая');
    const disk = await diskOf(page);
    check('a saved project may go', disk.files[FILE] === 'Долина', disk);
    check('the new one has no place', (await markOf(page)).state === 'Изменён', await markOf(page));
    await pressSave(page);
    check('and asks for its own', await page.isVisible('#saveModal'));
    await page.click('#saveCancel');
    await tryNew();
    await page.click('#askGo');
    await page.waitForFunction(() => document.getElementById('newModal').hidden);
    const kept = await page.evaluate(() => window.__kartograf.keptList());
    check('an unsaved one is kept', kept.length === 1 && kept[0].name === 'Другая', kept);
  }

  await run({first, again, walking, download, failures, copy, conflict, replace});
})();
