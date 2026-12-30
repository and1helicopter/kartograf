// Dialogs that ask one above another, on simulated storage: a save asked for or failing while a name is being typed.
// Every question is answered once, the text below stays, and the page is free when the last one has closed.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {diskOf, rename, saveBy, waitForMark} = steps;
  const FILE = 'долина.kartograf.json';
  const NAME = 'Перед рекой';
  const focusIn = (page, id) =>
    page.evaluate((name) => document.getElementById(name).contains(document.activeElement), id);
  /** Which dialog a press in the middle of the page reaches. */
  const topOf = (page) =>
    page.evaluate(
      () => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('.modal')?.id || '',
    );
  const versions = (page) =>
    page.$$eval('#versionList .versionrow .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
  const openName = async (page) => {
    if (!(await page.isVisible('#versionNew'))) {
      await ui.closeProps(page);
      await ui.runCommand(page, 'versions');
      await page.click('#versionsTab');
    }
    await page.click('#versionNew');
    await page.fill('#nameText', NAME);
  };
  const isNameKept = async (page) =>
    (await page.isVisible('#nameModal')) && (await page.inputValue('#nameText')) === NAME;
  /** The page is not locked: no dialog is left, and a key takes a tool. */
  const checkFree = async (page) => {
    await settle(page);
    const left = await page.locator('.modal:not([hidden])').count();
    check('no dialog is left', left === 0, left);
    await page.locator('#view').focus();
    await page.keyboard.press('r');
    check('and the keys work', (await read.tool(page)) === 'raise', await read.tool(page));
  };

  /** Ctrl+Shift+S over the name dialog, left with Esc. */
  async function saveAs() {
    const page = await steps.openOnFake(session);
    await openName(page);
    await page.keyboard.press('Control+Shift+S');
    await page.waitForSelector('#saveModal:not([hidden])');
    await page.waitForSelector('#saveWays [data-way]');
    check('the question about the place lies above', (await topOf(page)) === 'saveModal');
    for (let k = 0; k < 8; k++) await page.keyboard.press('Tab');
    check('Tab stays in it', await focusIn(page, 'saveModal'));
    await page.keyboard.press('F1');
    check('the guide does not open below', !(await page.isVisible('#guideModal')));
    await shot(page, 'questions-save');
    await page.keyboard.press('Escape');
    check('Esc closes the upper one only', !(await page.isVisible('#saveModal')));
    check('the typed name is there', await isNameKept(page));
    check('with the focus', (await read.focus(page)) === 'nameText', await read.focus(page));
    await page.keyboard.press('Enter');
    await page.waitForSelector('#versionList .versionrow');
    check('Enter makes the version once', (await versions(page)).join() === NAME);
    await checkFree(page);
  }

  /** Ctrl+S of a project without a place, answered; then the name is cancelled. */
  async function firstSave() {
    const page = await steps.openOnFake(session);
    await openName(page);
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    check('the file is written', (await diskOf(page)).writes === 1);
    check('the typed name is there', await isNameKept(page));
    await page.click('#nameCancel');
    check('«Отмена» makes no version', (await versions(page)).length === 0);
    await checkFree(page);
  }

  /** A slow save fails under a name and under a question; every button answers its own dialog. */
  async function slowFailure() {
    const page = await steps.openOnFake(session);
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    const failSlowly = async (openDialog) => {
      await rename(page, `Долина ${Math.random()}`);
      await page.evaluate(() => window.__fake.hold());
      await page.keyboard.press('Control+S');
      await waitForMark(page, 'Сохраняю…');
      await openDialog();
      await page.evaluate((name) => {
        window.__file = window.__fake.files.get(name);
        window.__fake.files.delete(name);
        window.__fake.release();
      }, FILE);
      await page.waitForSelector('#failModal:not([hidden])');
    };
    const mend = () => page.evaluate((name) => window.__fake.files.set(name, window.__file), FILE);

    await failSlowly(() => openName(page));
    check('the failure lies above the name', (await topOf(page)) === 'failModal');
    check('and has the focus', await focusIn(page, 'failModal'));
    await shot(page, 'questions-failure');
    await page.click('#failGoOn');
    check('the typed name is there', await isNameKept(page));
    check('with the focus', (await read.focus(page)) === 'nameText', await read.focus(page));
    await page.keyboard.press('Enter');
    await page.waitForSelector('#versionList .versionrow');
    check('Enter makes the version once', (await versions(page)).join() === NAME);

    await mend();
    await failSlowly(async () => {
      await page.click('#versionList .panebtn');
      await ui.chooseItem(page, 'Удалить…');
    });
    check('the failure lies above the question', (await topOf(page)) === 'failModal');
    await mend();
    // the file has the stamp it had, so the second try writes; the question below still waits
    await page.click('#failRetry');
    await waitForMark(page, 'Сохранён');
    check('the question is still open', await page.isVisible('#askModal'));
    check('nothing has answered it', (await versions(page)).length === 1);
    await page.click('#askGo');
    await settle(page);
    check('its own button does', (await versions(page)).length === 0);
    await checkFree(page);
  }

  await run({saveAs, firstSave, slowFailure});
})();
