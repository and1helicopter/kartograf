// The destination of a save on simulated storage. A recovery copy takes the place of the open project only when it is
// the same project, and an answer about a file is good only for the contents that it was asked about. The simulated disk
// writes down whatever touches it, so the order «answer, then the write» is checked and not only the result.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const files = require('../disk-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {markOf, waitForMark, setFake, rename, stroke, saveBy, reload} = steps;
  const {disk, touches, forgetTouches, touchesOf, chooseFile, saveTo, writeOutside} = files;
  const FILE = 'карта.kartograf.json';
  const OTHER = 'другой.kartograf.json';
  const BETA = {name: 'Бета', world: 'beta-1'};

  const isAt = async (page, name, wanted) => String((await disk(page))[name]) === wanted;
  const opened = (page) =>
    page.$$eval('.modal:not([hidden])', (all) => all.map(({id}) => id).join());
  const whenOpen = (page, id) => page.waitForSelector(`#${id}:not([hidden])`);
  async function checkUntouched(page, when, name, wanted) {
    const found = await touchesOf(page, name);
    check(`${when}: nothing has touched it`, !found.length, await touches(page));
    check(`${when}: it is whole`, await isAt(page, name, wanted), await disk(page));
  }
  async function leaveAll(page) {
    while (await opened(page)) await page.keyboard.press('Escape');
    await settle(page);
  }

  /** «Альфа» in FILE, with an edit that no file has. */
  async function openAlpha(options) {
    const page = await steps.openOnFake(session, options);
    await rename(page, 'Альфа');
    await stroke(page, 300, 300);
    await saveBy(page, 'file', FILE);
    await page.waitForFunction(() => window.__fake.writes === 1);
    await setFake(page, {emptiesPicked: true});
    return page;
  }
  /** «Подробнее» on a copy of the list. @returns {Promise<string>} what it says about the last save */
  async function showCopy(page, name) {
    await ui.runFromMenu(page, 'file', 'keptMaps');
    const row = page.locator('#recoveryList .projrow', {hasText: name}).first();
    await row.locator('text=/^(Подробнее|Show more)$/').click();
    await row
      .locator('text=/^(Открыть вместо текущего|Open instead of the current one)$/')
      .waitFor();
    return row.innerText();
  }
  async function openCopy(page, name, how = 'Открыть вместо текущего') {
    await showCopy(page, name);
    const row = page.locator('#recoveryList .projrow', {hasText: name}).first();
    await row.locator(`text="${how}"`).click();
    await page.waitForFunction(
      () =>
        document.getElementById('projectsModal').hidden ||
        !document.getElementById('askModal').hidden,
    );
    if (await page.isVisible('#askModal')) await page.click('#askGo');
    await page.waitForFunction(() => document.getElementById('projectsModal').hidden);
    await settle(page);
    await forgetTouches(page);
  }
  /**
   * Another program puts «Бета» into the file of «Альфа». It is opened there, and then the copy of «Альфа» instead.
   * @param {{alpha?: number, beta?: number}} versions of the histories; 99 cannot be read here
   */
  async function swapWorlds({alpha = 0, beta = 99}, options) {
    const page = await openAlpha(options);
    if (alpha) {
      await writeOutside(page, FILE, {v: alpha});
      await files.openFile(page, FILE);
    }
    await stroke(page, 260, 300);
    await writeOutside(page, FILE, {...BETA, ...(beta && {v: beta})});
    await files.openFile(page, FILE);
    await openCopy(page, 'Альфа');
    check('the copy is open', (await page.inputValue('#mapName')) === 'Альфа');
    return page;
  }

  /* ---------- a copy of another project ---------- */

  /** The place is asked for, and «Бета» is replaced after its own warning only. */
  async function checkPlaceless(page, beta) {
    const askPlace = async (key = 'Control+S') => {
      await page.keyboard.press(key);
      await whenOpen(page, 'saveModal');
      await page.waitForSelector('#saveWays [data-way]');
    };
    check('it is changed', (await markOf(page)).state === 'Изменён', await markOf(page));
    await askPlace();
    await checkUntouched(page, 'Ctrl+S', FILE, beta);
    await setFake(page, {next: 'AbortError'});
    await page.click('#saveWays [data-way="file"]');
    await page.keyboard.press('Escape');
    await settle(page);
    check('still changed', (await markOf(page)).state === 'Изменён', await markOf(page));

    await saveTo(page, FILE);
    await whenOpen(page, 'unreadModal');
    check('the safe answer has the focus', (await read.focus(page)) === 'unreadOther');
    await checkUntouched(page, 'chosen again', FILE, beta);
    await page.keyboard.press('Enter');
    await whenOpen(page, 'saveModal');
    await page.waitForSelector('#saveWays [data-way]');
    await chooseFile(page, OTHER);
    await waitForMark(page, 'Сохранён');
    await checkUntouched(page, 'saved elsewhere', FILE, beta);
    await rename(page, 'Альфа 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('Ctrl+S goes there', (await disk(page))[OTHER][1] === 'Альфа 2', await disk(page));

    await ui.runFromMenu(page, 'file', 'saveCopy');
    await page.waitForSelector('#saveWays [data-way]');
    await chooseFile(page, FILE);
    await whenOpen(page, 'unreadModal');
    await page.click('#unreadCancel');
    await settle(page);
    await checkUntouched(page, 'a copy over it', FILE, beta);
  }

  async function otherWorld() {
    const page = await swapWorlds({});
    const text = await page.textContent('#toast');
    check('the page tells about the place', /теперь другой проект.*спросит/.test(text), text);
    await shot(page, 'taken-place');
    await checkPlaceless(page, '99,Бета');

    // a failure keeps the protection, and only an answer replaces the file
    await rename(page, 'Альфа 3');
    await saveTo(page, FILE);
    await whenOpen(page, 'unreadModal');
    await setFake(page, {writeError: 'QuotaExceededError'});
    await page.click('#unreadGo');
    await whenOpen(page, 'failModal');
    check('a failed write leaves it', await isAt(page, FILE, '99,Бета'), await disk(page));
    await setFake(page, {writeError: ''});
    await page.click('#failRetry');
    await whenOpen(page, 'unreadModal');
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    check('an answer replaces it', (await disk(page))[FILE][1] === 'Альфа 3', await disk(page));
  }
  async function otherWorldNewer() {
    await checkPlaceless(await swapWorlds({alpha: 99}), '99,Бета');
  }
  async function otherWorldRestarted() {
    const page = await swapWorlds({});
    await reload(page);
    await checkPlaceless(page, '99,Бета');
  }

  /** The other project can be read: the place is not taken either, and the comparison is not made with it. */
  async function otherWorldReadable() {
    const page = await openAlpha();
    await stroke(page, 260, 300);
    await writeOutside(page, FILE, BETA);
    await files.openFile(page, FILE);
    const text = await showCopy(page, 'Альфа');
    check('«Бета» is not its last save', /недоступно, сравнить не с чем/.test(text), text);
    await page.click('#recoveryList [aria-expanded="true"]');
    await page.keyboard.press('Escape');
    await openCopy(page, 'Альфа');
    const beta = String((await disk(page))[FILE]);
    await page.keyboard.press('Control+S');
    await whenOpen(page, 'saveModal');
    await checkUntouched(page, 'Ctrl+S', FILE, beta);
    await leaveAll(page);
    await reload(page);
    await page.keyboard.press('Control+S');
    await whenOpen(page, 'saveModal');
    await checkUntouched(page, 'after a restart', FILE, beta);
  }

  /** «Открыть копией» has no place, and the original that was open stays protected. */
  async function apart() {
    const page = await openAlpha();
    await stroke(page, 260, 300);
    await writeOutside(page, FILE, {...BETA, v: 99});
    await files.openFile(page, FILE);
    await openCopy(page, 'Альфа', 'Открыть копией');
    check('it has a name of its own', (await page.inputValue('#mapName')) === 'Альфа (копия)');
    await saveTo(page, FILE);
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'chosen again', FILE, '99,Бета');
  }

  /** The same project takes its place back: Ctrl+S writes there without a question. */
  async function sameWorld() {
    const page = await openAlpha();
    await stroke(page, 260, 300);
    await files.openFile(page, FILE);
    await openCopy(page, 'Альфа');
    check('it is changed', (await markOf(page)).state === 'Изменён', await markOf(page));
    await rename(page, 'Альфа 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('it is written there', (await disk(page))[FILE][1] === 'Альфа 2', await disk(page));
    check('without a question', !(await opened(page)), await opened(page));
  }

  /** The original has become readable since the copy was made: there is nothing to warn about any more. */
  async function sameWorldReadable() {
    const page = await openAlpha();
    await writeOutside(page, FILE, {v: 99});
    await files.openFile(page, FILE);
    await stroke(page, 260, 300);
    await writeOutside(page, FILE, {v: 1});
    await files.openFile(page, FILE);
    await openCopy(page, 'Альфа');
    await rename(page, 'Альфа 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('it is written there', (await disk(page))[FILE][1] === 'Альфа 2', await disk(page));
  }

  /** Two originals: replacing one on purpose does not open the way to the other. */
  async function twoOriginals() {
    const page = await openAlpha();
    await writeOutside(page, OTHER, {...BETA, from: FILE, v: 99});
    await writeOutside(page, FILE, {v: 99});
    await files.openFile(page, FILE);
    await stroke(page, 260, 300);
    await files.openFile(page, OTHER);
    await openCopy(page, 'Альфа');
    await saveTo(page, OTHER);
    await whenOpen(page, 'unreadModal');
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    check('the first is replaced', (await disk(page))[OTHER][1] === 'Альфа', await disk(page));
    await reload(page);
    await saveTo(page, FILE);
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'the second', FILE, '99,Альфа');
  }

  /* ---------- a file that changes while a question is open ---------- */

  /** A protected «Альфа» is open, and a readable «Гамма» lies beside it. */
  async function openBesideGamma(isProtected = true) {
    const page = await openAlpha();
    await writeOutside(page, OTHER, {from: FILE, name: 'Гамма', world: 'gamma-1'});
    if (isProtected) {
      await writeOutside(page, FILE, {v: 99});
      await files.openFile(page, FILE);
    }
    await rename(page, 'Альфа 2');
    await forgetTouches(page);
    return page;
  }
  const saveToFolder = async (page) => {
    await saveTo(page, OTHER);
    await whenOpen(page, 'askModal');
  };

  async function changedToNewer() {
    const page = await openBesideGamma();
    await saveToFolder(page);
    await writeOutside(page, OTHER, {name: 'Гамма новая', v: 99});
    await page.click('#askGo');
    await whenOpen(page, 'unreadModal');
    check('the safe answer has the focus', (await read.focus(page)) === 'unreadOther');
    await checkUntouched(page, 'changed', OTHER, '99,Гамма новая');
    await shot(page, 'changed-to-newer');
    // a change during the second question makes that answer old too
    await writeOutside(page, OTHER, {name: 'Гамма ещё новее'});
    await page.click('#unreadGo');
    await whenOpen(page, 'askModal');
    await page.click('#askGo');
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'changed twice', OTHER, '99,Гамма ещё новее');
    await page.keyboard.press('Enter');
    await whenOpen(page, 'saveModal');
    await leaveAll(page);
    await checkUntouched(page, 'left', OTHER, '99,Гамма ещё новее');
    await checkUntouched(page, 'the own original', FILE, '99,Альфа');
    check('still changed', (await markOf(page)).state === 'Изменён', await markOf(page));

    await saveTo(page, OTHER);
    await whenOpen(page, 'unreadModal');
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    const writes = (await touches(page)).join();
    check('one answer, one write', writes === `open ${OTHER},write ${OTHER}`, writes);
  }

  async function changedReadable() {
    const page = await openBesideGamma();
    await saveToFolder(page);
    for (const name of ['Гамма 2', 'Гамма 3']) {
      await writeOutside(page, OTHER, {name});
      await page.click('#askGo');
      await page.waitForFunction(() =>
        /изменился вне/.test(document.getElementById('askTitle').textContent),
      );
      await whenOpen(page, 'askModal'); // the title is still that of the question before
      const found = await touchesOf(page, OTHER);
      check(`${name}: asked again`, !found.length && (await opened(page)) === 'askModal', found);
    }
    await shot(page, 'changed-readable');
    await page.keyboard.press('Escape');
    await settle(page);
    check('a cancel leaves it', (await disk(page))[OTHER][1] === 'Гамма 3', await disk(page));

    // a refused permission after the answer, and a change before the retry
    await saveToFolder(page);
    await page.evaluate((name) => {
      window.__fake.files.get(name).permission = 'prompt';
      window.__fake.answer = 'denied';
    }, OTHER);
    await page.click('#askGo');
    await whenOpen(page, 'failModal');
    check('refused: it is whole', !(await touchesOf(page, OTHER)).length, await touches(page));
    await writeOutside(page, OTHER, {name: 'Гамма 4', v: 99});
    await setFake(page, {answer: 'granted'});
    await page.click('#failRetry');
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'a retry asks about what is there now', OTHER, '99,Гамма 4');
  }

  /** Asking for access takes time as well: a file that comes or changes meanwhile is asked about. */
  async function changedAtAccess() {
    const page = await openBesideGamma();
    await page.evaluate(
      ([from, late]) => {
        const {files: all} = window.__fake;
        all.set('карты', {text: '', at: 1, permission: 'prompt'});
        Object.defineProperty(window.__fake, 'answer', {
          configurable: true,
          get() {
            all.set(late, {...all.get(from), permission: 'granted'});
            return 'granted';
          },
        });
      },
      [OTHER, 'новый.kartograf.json'],
    );
    await saveTo(page, 'новый.kartograf.json');
    await whenOpen(page, 'askModal');
    const found = await touches(page);
    check('a file that has come meanwhile is asked about', !found.length, found);
  }

  /** The project can be read, and so could the file when it was asked about. */
  async function changedForReadable() {
    const page = await openBesideGamma(false);
    await rename(page, 'другой');
    await forgetTouches(page);
    await saveBy(page, 'folder', 'карты', 'Control+Shift+S');
    await whenOpen(page, 'askModal');
    await writeOutside(page, OTHER, {v: 99});
    await page.click('#askGo');
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'a newer history', OTHER, '99,Гамма');
    await leaveAll(page);

    // the own file: an answer about one change says nothing about the next one
    await writeOutside(page, FILE, {name: 'Извне 1'});
    await page.keyboard.press('Control+S');
    await whenOpen(page, 'askModal');
    await writeOutside(page, FILE, {name: 'Извне 2'});
    await page.click('#askGo');
    await page.waitForTimeout(300);
    check('the next change is asked about', (await opened(page)) === 'askModal');
    check('and is whole', (await disk(page))[FILE][1] === 'Извне 2', await disk(page));
    await page.click('#askGo');
    await waitForMark(page, 'Сохранён');
    check('an answer replaces it', (await disk(page))[FILE][1] === 'другой', await disk(page));
  }

  /** A file from the window of the browser: the choice there says nothing about what comes before a retry. */
  async function changedBeforeRetry() {
    const page = await openBesideGamma(false);
    await setFake(page, {writeError: 'QuotaExceededError'});
    await saveBy(page, 'file', OTHER, 'Control+Shift+S');
    await whenOpen(page, 'failModal');
    await writeOutside(page, OTHER, {from: FILE, name: 'Извне', v: 99});
    await setFake(page, {writeError: ''});
    await forgetTouches(page);
    await page.click('#failRetry');
    await whenOpen(page, 'unreadModal');
    await checkUntouched(page, 'a retry', OTHER, '99,Извне');
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    check('an answer replaces it', (await disk(page))[OTHER][1] === 'Альфа 2', await disk(page));
  }

  /** An entry of the library that another tab changes twice. */
  async function changedEntry() {
    const page = await steps.openOnFake(session);
    await rename(page, 'Дельта');
    await saveBy(page, 'library');
    await waitForMark(page, 'Сохранён');
    const change = (stamp) =>
      page.evaluate((value) => {
        const library = window.__fake.databases.get('kartograf-projects').get('library');
        for (const entry of library.values()) entry.stamp = value;
      }, stamp);
    const stampNow = () =>
      page.evaluate(() => {
        const library = window.__fake.databases.get('kartograf-projects').get('library');
        return [...library.values()][0].stamp;
      });
    await rename(page, 'Дельта 2');
    await change('one');
    await page.keyboard.press('Control+S');
    await whenOpen(page, 'askModal');
    await change('two');
    await page.click('#askGo');
    await page.waitForTimeout(300);
    check('asked again', (await opened(page)) === 'askModal' && (await stampNow()) === 'two');
    await page.click('#askGo');
    await waitForMark(page, 'Сохранён');
    check('then it is replaced', (await stampNow()) !== 'two');
  }

  /* ---------- what the page knows about its own writes ---------- */

  /** A copy over the own file is no change made elsewhere, and saves nothing of the project itself. */
  async function ownCopy() {
    const page = await openAlpha();
    await writeOutside(page, FILE, {v: 99});
    await files.openFile(page, FILE);
    await rename(page, 'Альфа 2');
    await ui.runFromMenu(page, 'file', 'saveCopy');
    await page.waitForSelector('#saveWays [data-way]');
    await chooseFile(page, FILE);
    await whenOpen(page, 'unreadModal');
    await page.click('#unreadGo');
    await page.waitForFunction(() => window.__fake.writes === 2);
    await settle(page);
    check(
      'the project stays changed',
      (await markOf(page)).state === 'Изменён',
      await markOf(page),
    );
    await rename(page, 'Альфа 3');
    await reload(page);
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('the next save asks nothing', !(await opened(page)), await opened(page));
    check('and goes there', (await disk(page))[FILE][1] === 'Альфа 3', await disk(page));

    await ui.runFromMenu(page, 'file', 'saveCopy');
    await page.waitForSelector('#saveWays [data-way]');
    await leaveAll(page);
    await writeOutside(page, FILE, {name: 'Извне'});
    await rename(page, 'Альфа 4');
    await page.keyboard.press('Control+S');
    await whenOpen(page, 'askModal');
    check('a change made elsewhere is asked about', (await disk(page))[FILE][1] === 'Извне');
  }

  /** Walking back and forth during a write is no edit; an edit is one. */
  async function walkedDuringWrite() {
    const page = await openAlpha();
    const hold = async () => {
      await page.evaluate(() => window.__fake.hold());
      await page.keyboard.press('Control+S');
      await waitForMark(page, 'Сохраняю…');
    };
    const release = async () => {
      await page.evaluate(() => window.__fake.release());
      await page.waitForFunction(
        () => document.getElementById('saveState').textContent !== 'Сохраняю…',
      );
    };
    await stroke(page, 260, 300);
    await hold();
    await page.keyboard.press('Control+Z');
    await release();
    check('another step is open', (await markOf(page)).state === 'Открыт другой шаг');
    await page.keyboard.press('Control+Shift+Z');
    await settle(page);
    check('the saved one again', (await markOf(page)).state === 'Сохранён', await markOf(page));

    await rename(page, 'Альфа 2');
    await hold();
    await page.keyboard.press('Control+Z');
    await stroke(page, 340, 300);
    await release();
    check('an edit is not saved', (await markOf(page)).state === 'Изменён', await markOf(page));
    await page.keyboard.press('Control+Z');
    await settle(page);
    check('nor when it is taken back', (await markOf(page)).state === 'Изменён');
  }

  await run({
    ...{otherWorld, otherWorldNewer, otherWorldRestarted, otherWorldReadable},
    ...{apart, sameWorld, sameWorldReadable, twoOriginals},
    ...{
      changedToNewer,
      changedReadable,
      changedAtAccess,
      changedForReadable,
      changedBeforeRetry,
      changedEntry,
    },
    ...{ownCopy, walkedDuringWrite},
  });
})();
