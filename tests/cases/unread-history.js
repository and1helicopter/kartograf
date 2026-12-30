// A project whose history a newer Kartograf has written, on simulated storage: nothing replaces the original without an
// explicit answer, whichever way the save is asked for, and the usual saves go on after a deliberate one. The simulated
// disk writes down whatever touches it, so a file that was emptied and put back counts as touched.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const {disk, touches, touchesOf, chooseFile, saveTo} = require('../disk-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {markOf, waitForMark, setFake, rename, stroke, saveBy, dialogText, reload} = steps;
  const FILE = 'долина.kartograf.json';
  const OTHER = 'другой.kartograf.json';
  const isAsked = (page) => page.isVisible('#unreadModal');
  const whenAsked = (page) => page.waitForSelector('#unreadModal:not([hidden])');
  const press = async (page, key = 'Control+S') => {
    await page.keyboard.press(key);
    await whenAsked(page);
  };
  const isWhole = async (page) => String((await disk(page))[FILE]) === '99,Долина';
  const checkWhole = async (page, when) =>
    check(`${when}: the original is whole`, await isWhole(page), await disk(page));

  const checkUntouched = async (page, when) => {
    const found = await touchesOf(page, FILE);
    check(`${when}: nothing has touched the original`, !found.length, await touches(page));
    await checkWhole(page, when);
  };
  /** Saves a project, gives its file a history of version 99 and opens it. */
  async function openNewer(options) {
    const page = await steps.openOnFake(session, options);
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await saveBy(page, 'file', FILE);
    await page.waitForFunction(() => window.__fake.writes === 1);
    await page.evaluate((name) => {
      const file = window.__fake.files.get(name);
      const project = JSON.parse(file.text);
      project.history.v = 99;
      Object.assign(file, {text: JSON.stringify(project), at: ++window.__fake.clock});
      window.__fake.emptiesPicked = true;
    }, FILE);
    await setFake(page, {next: FILE});
    await ui.runFromMenu(page, 'file', 'openFile');
    await page.waitForFunction(() =>
      /другая версия|another version/i.test(document.getElementById('toast').textContent),
    );
    await settle(page);
    await page.evaluate(() => (window.__fake.log.length = 0));
    return page;
  }

  /** Every way to save asks first; Enter means another place; leaving changes nothing. */
  async function asking() {
    const page = await openNewer();
    check('opening tells about the history', await page.isVisible('#toast'));
    const undoable = await read.undoN(page);
    await stroke(page, 260, 300);
    check('the project can be edited', (await read.undoN(page)) === undoable + 1);
    const ways = {
      key: () => page.keyboard.press('Control+S'),
      header: () => page.click('#saveBtn'),
      menu: () => ui.runFromMenu(page, 'file', 'save'),
    };
    for (const [name, ask] of Object.entries(ways)) {
      await ask();
      await whenAsked(page);
      check(`${name}: «Сохранить как…» has the focus`, (await read.focus(page)) === 'unreadOther');
      await checkWhole(page, name);
      if (name === 'key') await shot(page, 'unread-question');
      if (name === 'menu') await page.click('#unreadCancel');
      else await page.keyboard.press('Escape');
      await settle(page);
      check(`${name}: nothing is left open`, !(await page.isVisible('.modal:not([hidden])')));
      check(`${name}: still changed`, (await markOf(page)).state === 'Изменён', await markOf(page));
    }
    const text = await dialogText(page, 'unreadModal');
    check('and the question is gone', text === '', text);

    await press(page);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#saveModal:not([hidden])');
    check('Enter asks for a place', !(await isAsked(page)));
    check('to save as', (await page.textContent('#saveTitle')) === 'Сохранить как');
    await shot(page, 'unread-places');
    await setFake(page, {next: 'AbortError'});
    await page.click('#saveWays [data-way="file"]');
    check('a closed window of the browser is no error', await page.isVisible('#saveModal'));
    await setFake(page, {next: 'карты'});
    await page.click('#saveWays [data-way="file"]');
    await page.waitForSelector('#nameModal:not([hidden])');
    const offered = await page.inputValue('#nameText');
    check('the offered name is another one', offered === 'долина-2.kartograf.json', offered);
    check('the name has the focus', (await read.focus(page)) === 'nameText');
    await shot(page, 'unread-name');
    await page.keyboard.press('Escape');
    check('leaving the name leads back', await page.isVisible('#saveModal'));
    await page.keyboard.press('Escape');
    await settle(page);
    await checkUntouched(page, 'left at the place');
    await press(page);
    check('and it is asked again', await isAsked(page));
  }

  /** «Сохранить как…» elsewhere: the project moves, and its saves there are the usual ones. */
  async function elsewhere() {
    const page = await openNewer();
    await stroke(page, 260, 300);
    await press(page);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#saveWays [data-way]');
    await chooseFile(page, OTHER);
    await waitForMark(page, 'Сохранён');
    await checkUntouched(page, 'saved elsewhere');
    await rename(page, 'Долина 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    const files = await disk(page);
    check('the next save goes there', files[OTHER][1] === 'Долина 2', files);
    check('without a question', !(await isAsked(page)));

    // the original is protected from there as well, by the same way
    await saveTo(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'chosen again');
    await page.keyboard.press('Escape');
    await settle(page);
    await checkUntouched(page, 'and left');
    await rename(page, 'Долина 3');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('the project stays at the new place', (await disk(page))[OTHER][1] === 'Долина 3');

    // «Папка» names the file by itself, and never as the original
    await rename(page, 'Долина');
    await saveBy(page, 'folder', 'карты', 'Control+Shift+S');
    await waitForMark(page, 'Сохранён');
    await checkUntouched(page, 'saved into its folder');
    const own = (await disk(page))['долина-2.kartograf.json'];
    check('the file there is a new one', own?.[1] === 'Долина', await disk(page));
    await saveTo(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'chosen once more');
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    check(
      'one answer is enough',
      String((await disk(page))[FILE]) === '1,Долина',
      await disk(page),
    );
  }

  /** «Перезаписать»: only a confirmed write ends the protection. */
  async function overwriting() {
    const page = await openNewer();
    await rename(page, 'Долина 2');
    await setFake(page, {writeError: 'QuotaExceededError'});
    await press(page);
    await page.click('#unreadGo');
    await page.waitForSelector('#failModal:not([hidden])');
    await checkWhole(page, 'a failed write');
    const opened = (await touches(page)).join();
    check('only the answer has opened it', opened === `open ${FILE}`, opened);
    await page.click('#failRetry');
    await whenAsked(page);
    check('a new attempt asks too', (await read.focus(page)) === 'unreadOther');
    await page.click('#unreadCancel');
    await settle(page);
    await setFake(page, {writeError: ''});

    await press(page);
    await page.click('#unreadOther');
    await page.waitForSelector('#saveWays [data-way]');
    await page.evaluate(() => (window.__fake.log.length = 0));
    await chooseFile(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'the same file chosen');
    await page.click('#unreadOther');
    await page.waitForSelector('#saveModal:not([hidden])');
    check('one dialog at a time', !(await isAsked(page)));
    await page.click('#saveWays [data-way="download"]');
    await waitForMark(page, 'Скачивание запущено');
    await checkUntouched(page, 'an unconfirmed download');
    const {downloads} = await steps.diskOf(page);
    check('it has another name', downloads.join() === 'долина_2.kartograf.json', downloads);

    await saveTo(page, FILE);
    await whenAsked(page);
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    let files = await disk(page);
    check('then it is replaced', String(files[FILE]) === '0,Долина 2', files);
    check('without one more question', !(await page.isVisible('.modal:not([hidden])')));
    await rename(page, 'Долина 3');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    files = await disk(page);
    check('and the usual saves go on', String(files[FILE]) === '0,Долина 3', files);
    check('without a question', !(await isAsked(page)));
  }

  /** A file changed by another program is asked about after the answer, as always. */
  async function changed() {
    const page = await openNewer();
    await rename(page, 'Долина 2');
    await page.evaluate((name) => (window.__fake.files.get(name).at = ++window.__fake.clock), FILE);
    await press(page);
    await page.click('#unreadGo');
    await page.waitForSelector('#askModal:not([hidden])');
    const text = await dialogText(page, 'askModal');
    check('the change is told', /изменился вне/.test(text), text);
    await page.click('#askCancel');
    await settle(page);
    await checkWhole(page, 'refused');
    await press(page);
    check('and the history is asked about again', await isAsked(page));
  }

  /** «Сохранить копию…» changes nothing in the project, and asks about the original just the same. */
  async function copy() {
    const page = await openNewer();
    await rename(page, 'Долина 2');
    const saveCopy = async (name) => {
      await ui.runFromMenu(page, 'file', 'saveCopy');
      await page.waitForSelector('#saveWays [data-way]');
      await chooseFile(page, name);
      await settle(page);
    };
    await saveCopy(OTHER);
    let files = await disk(page);
    check('a copy goes elsewhere', files[OTHER][1] === 'Долина 2', files);
    check('the project stays changed', (await markOf(page)).state === 'Изменён');
    await checkUntouched(page, 'copied');
    await press(page);
    check('and its own save asks', await isAsked(page));
    await page.keyboard.press('Escape');
    await saveCopy(FILE);
    await whenAsked(page);
    await checkUntouched(page, 'a copy over it');
    check('another place for a copy', /копию/.test(await page.textContent('#unreadOther')));
    await page.click('#unreadOther');
    check('is asked as a copy', (await page.textContent('#saveTitle')) === 'Сохранить копию');
    await page.keyboard.press('Escape');
    await saveCopy(FILE);
    await page.click('#unreadGo');
    await page.waitForTimeout(300);
    files = await disk(page);
    check('a deliberate copy replaces it', String(files[FILE]) === '0,Долина 2', files);
    check('and changes no mark', (await markOf(page)).state === 'Изменён', await markOf(page));
  }

  /** The page started again remembers the original; the English question fits a small window. */
  async function restarted() {
    const page = await openNewer({lang: 'en', size: [960, 800]});
    await rename(page, 'Valley');
    await reload(page);
    await press(page);
    const text = await dialogText(page, 'unreadModal');
    check('the question is in English', !/[а-яё]/i.test(text.replace(FILE, '')), text);
    await checkWhole(page, 'after a new start');
    const cut = await page.$eval(
      '#unreadModal .dialog',
      (box) => box.scrollWidth - box.clientWidth,
    );
    check('it fits', cut <= 0, cut);
    await shot(page, 'unread-question-en');
    await setFake(page, {emptiesPicked: true});
    await page.keyboard.press('Enter');
    await page.waitForSelector('#saveWays [data-way]');
    await shot(page, 'unread-places-en');
    await chooseFile(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'chosen after a new start');
    await page.click('#unreadGo');
    await waitForMark(page, 'Saved');
    check('it is replaced', String((await disk(page))[FILE]) === '0,Valley', await disk(page));
  }

  /** The usual input of a file gives no handle: the file is known by what is in it. */
  async function plainInput() {
    const page = await openNewer();
    const openPlain = async () => {
      await page.evaluate((name) => {
        const {text, at} = window.__fake.files.get(name);
        const files = new DataTransfer();
        files.items.add(new File([text], name, {type: 'application/json', lastModified: at}));
        const input = document.getElementById('openFile');
        input.files = files.files;
        document.getElementById('toast').textContent = '';
        input.dispatchEvent(new Event('change'));
      }, FILE);
      await page.waitForFunction(() =>
        /другая версия/.test(document.getElementById('toast').textContent),
      );
      await settle(page);
    };
    await openPlain();
    await page.keyboard.press('Control+S');
    await page.waitForSelector('#saveWays [data-way]');
    check('it has no place', !(await isAsked(page)));
    await chooseFile(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'found by its contents');
    check(
      'as a file that may be it',
      (await page.textContent('#unreadTitle')) === 'Перезаписать файл?',
    );
    await page.keyboard.press('Escape');
    await settle(page);

    // changed by another program meanwhile: what counts is what the file holds now
    await page.evaluate((name) => {
      const file = window.__fake.files.get(name);
      Object.assign(file, {text: `${file.text} `, at: ++window.__fake.clock});
    }, FILE);
    await saveTo(page, FILE);
    await whenAsked(page);
    await checkUntouched(page, 'changed since then');
    await page.keyboard.press('Escape');

    await page.evaluate((name) => (window.__fake.files.get(name).isShut = true), FILE);
    await saveTo(page, FILE);
    await whenAsked(page);
    const text = await dialogText(page, 'unreadModal');
    check('a file that cannot be read is asked about', /не удалось прочитать/.test(text), text);
    check('the safe answer has the focus', (await read.focus(page)) === 'unreadOther');
    await shot(page, 'unread-unknown');
    await checkUntouched(page, 'unreadable');
    await page.keyboard.press('Escape');
    await settle(page);
    await page.evaluate((name) => (window.__fake.files.get(name).isShut = false), FILE);

    await saveTo(page, FILE);
    await whenAsked(page);
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    check(
      'an answer replaces it',
      String((await disk(page))[FILE]) === '0,Долина',
      await disk(page),
    );
    await rename(page, 'Долина 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('and the next save asks nothing', !(await isAsked(page)));
  }

  /** The same name in another folder is another file; one file under two names is still the original. */
  async function names() {
    const page = await openNewer();
    await setFake(page, {folders: ['другая']});
    await saveTo(page, FILE, 'другая');
    await waitForMark(page, 'Сохранён');
    const log = (await touches(page)).filter((entry) => !entry.includes('другая/'));
    check('only the other folder is touched', log.length === 0, log);
    await checkWhole(page, 'the same name elsewhere');

    await setFake(page, {isCaseBlind: true});
    await saveTo(page, 'ДОЛИНА.kartograf.json');
    await whenAsked(page);
    await checkUntouched(page, 'another case of the name');
    await page.keyboard.press('Escape');
    await settle(page);
    await saveTo(page, 'новая: карта');
    await waitForMark(page, 'Сохранён');
    const files = Object.keys(await disk(page));
    check('a typed name becomes a file name', files.includes('новая_ карта.kartograf.json'), files);
    await checkWhole(page, 'after a new name');

    // a readable file is replaced after the usual question
    await setFake(page, {folders: []});
    await saveTo(page, 'новая_ карта');
    await page.waitForSelector('#askModal:not([hidden])');
    check('a readable file gets the usual question', !(await isAsked(page)));
    await page.click('#askCancel');
  }

  /** Without a way to choose folders «Файл на диске» says why it is shut, and the safe places are left. */
  async function noFolders() {
    const page = await openNewer();
    await page.evaluate(() => (window.showDirectoryPicker = undefined));
    await press(page);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#saveWays [data-way]');
    const waysOf = () =>
      page.$$eval('#saveWays [aria-disabled="false"]', (all) =>
        all.map(({dataset}) => dataset.way),
      );
    check('two places are left', (await waysOf()).join() === 'library,download', await waysOf());
    await setFake(page, {next: FILE});
    await page.focus('#saveWays [data-way="file"]');
    await page.keyboard.press('Enter');
    await settle(page);
    const why = await page.textContent('#saveProblem');
    check('the reason is told', /очистить исходный проект/.test(why), why);
    await checkUntouched(page, 'a shut way');
    await page.click('#saveWays [data-way="library"]');
    await waitForMark(page, 'Сохранён');
    await checkUntouched(page, 'saved in the library');
  }

  /** A readable project keeps the window «Сохранить» of the browser and asks nothing. */
  async function readable() {
    const page = await steps.openOnFake(session);
    await setFake(page, {emptiesPicked: true});
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');
    await saveBy(page, 'file', FILE, 'Control+Shift+S');
    await waitForMark(page, 'Сохранён');
    const pickers = (await touches(page)).filter((entry) => entry.startsWith('picker '));
    check('both saves have used it', pickers.length === 2, await touches(page));
    check('without a question', !(await isAsked(page)));
    await rename(page, 'Долина 3');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('and Ctrl+S goes there', (await disk(page))[FILE][1] === 'Долина 3', await disk(page));
  }

  /** The same with an entry of the library. A project of today asks nothing. */
  async function library() {
    const page = await steps.openOnFake(session);
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await saveBy(page, 'library');
    await waitForMark(page, 'Сохранён');
    await rename(page, 'Долина 2');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    check('a usual project is saved at once', !(await isAsked(page)));
    const version = (wanted) =>
      page.evaluate((v) => {
        const data = [...window.__fake.databases.values()]
          .find((one) => one.has('data'))
          .get('data');
        const [key, text] = [...data].find(([, value]) => typeof value === 'string');
        const project = JSON.parse(text);
        if (v) data.set(key, JSON.stringify({...project, history: {v}}));
        return project.history?.v || 0;
      }, wanted);
    await version(99);
    await ui.runFromMenu(page, 'file', 'keptMaps');
    await page.click('#projectsNav [data-pane="library"]');
    await page.click('#libraryList >> text="Открыть"');
    await page.waitForFunction(() => document.getElementById('projectsModal').hidden);
    await settle(page);
    await press(page);
    check('an unread one is asked about', (await version()) === 99, await version());
    await page.keyboard.press('Escape');
    await press(page);
    await page.click('#unreadGo');
    await waitForMark(page, 'Сохранён');
    await page.waitForTimeout(200);
    check('and replaced on purpose only', (await version()) === 0, await version());
  }

  await run({
    ...{asking, elsewhere, overwriting, changed, copy, restarted},
    ...{plainInput, names, noFolders, readable, library},
  });
})();
