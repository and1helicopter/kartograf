// Leaving a project while the browser is slow, on simulated storage: until the switch nothing can be edited, an edit
// that gets in all the same is asked about again, and whatever ends the wait gives the editor back.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {setFake, rename, stroke, saveBy, waitForMark, dialogText} = steps;
  const FILE = 'долина.kartograf.json';
  const nameOf = (page) => page.inputValue('#mapName');
  const isStart = (page) => page.isVisible('#startPage');
  const onFake = (page, work) => page.evaluate((name) => window.__fake[name](), work);
  /** The copy for recovery of the last edit is written, so that the next write is the one of the closing. */
  const whenQuiet = async (page) => {
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
    await page.waitForTimeout(150);
  };
  const openEdited = async () => {
    const page = await steps.openOnFake(session);
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await whenQuiet(page);
    return page;
  };
  const askToOpen = async (page) => {
    await setFake(page, {next: FILE});
    await ui.runFromMenu(page, 'file', 'openFile');
    await page.waitForSelector('#askModal:not([hidden])');
  };
  /** Tries the two kinds of edits: a field and a stroke. */
  const tryEdits = async (page) => {
    const before = await read.undoN(page);
    await rename(page, 'Поздняя правка');
    await stroke(page, 220, 330);
    return {name: await nameOf(page), steps: (await read.undoN(page)) - before};
  };
  const isUnchanged = ({name, steps: made}) => name === 'Долина' && made === 0;
  /** A job that ends during the wait: its ground is an edit that no lock can hold back. */
  const endTask = (page, name) =>
    page.evaluate((title) => {
      const app = window.__kartograf;
      const task = app.startTask({name: title, locks: 'heights'});
      return app.finishTask(task, 5).then(() => task.end());
    }, name);
  const copyNames = async (page) => {
    if (!(await page.isVisible('#projectsModal'))) await ui.runFromMenu(page, 'file', 'keptMaps');
    await page.waitForTimeout(250);
    return page.locator('#recoveryList .projrow b').allTextContents();
  };

  /** Closing without a save: the outgoing map is being kept. */
  async function closing() {
    const page = await openEdited();
    await onFake(page, 'holdDb');
    await ui.runFromMenu(page, 'file', 'closeProject');
    await page.click('#askGo');
    await page.waitForTimeout(700);
    check('the wait is told', /закрывается/.test(await page.textContent('#toast')));
    const edits = await tryEdits(page);
    await shot(page, 'leaving-held');
    check('nothing can be edited meanwhile', isUnchanged(edits), edits);
    await ui.runFromMenu(page, 'file', 'closeProject');
    check('a second closing asks nothing', !(await page.isVisible('#askModal')));
    await onFake(page, 'releaseDb');
    await page.waitForSelector('#startPage:not([hidden])');
    await page.click('#startNew');
    await page.fill('#newName', 'Другая');
    await page.click('[data-tpl="plain"]');
    await page.click('#newCreate');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Другая');
    const undone = await read.undoN(page);
    await stroke(page, 300, 300);
    check('the next project can be edited', (await read.undoN(page)) === undone + 1);
    const names = await copyNames(page);
    check('the closed one is under recovery', names.includes('Долина'), names);
  }

  /** The same with an edit that gets in, at both places where a closing waits. */
  async function lateEdit() {
    const page = await openEdited();
    await onFake(page, 'holdDb');
    await ui.runFromMenu(page, 'file', 'closeProject');
    await page.click('#askGo');
    await page.waitForTimeout(150);
    await endTask(page, 'Эрозия');
    const [height, made] = [await read.height(page, 300, 300), await read.undoN(page)];
    await onFake(page, 'releaseDb');
    await page.waitForSelector('#askModal:not([hidden])');
    check('a newer edit is asked about', /есть правки/.test(await dialogText(page, 'askModal')));
    check('the project is still open', !(await isStart(page)));
    await page.click('#askCancel');
    await settle(page);
    const now = [await read.height(page, 300, 300), await read.undoN(page)];
    check('and holds the edit', now[0] === height && now[1] === made, [height, made, now]);
    const edits = await tryEdits(page);
    check(
      '«Отмена» gives the editor back',
      edits.name === 'Поздняя правка' && edits.steps === 1,
      edits,
    );
  }

  /** «Открыть…» goes the same way; a refusal of the browser asks, and staying gives everything back. */
  async function opening() {
    const page = await openEdited();
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await stroke(page, 260, 300);
    await whenQuiet(page);
    await onFake(page, 'holdDb');
    await askToOpen(page);
    await page.click('#askGo');
    await page.waitForTimeout(150);
    const edits = await tryEdits(page);
    check('nothing can be edited meanwhile', isUnchanged(edits), edits);
    await setFake(page, {dbError: 'QuotaExceededError'});
    await onFake(page, 'releaseDb');
    await page.waitForFunction(() =>
      /не удалось сохранить/.test(document.getElementById('askTitle').textContent),
    );
    await page.click('#askCancel');
    await setFake(page, {dbError: ''});
    await settle(page);
    const after = await tryEdits(page);
    check(
      'staying gives the editor back',
      after.name === 'Поздняя правка' && after.steps === 1,
      after,
    );
    await whenQuiet(page);
    const made = await read.undoN(page);
    await onFake(page, 'holdDb');
    await askToOpen(page);
    await page.click('#askGo');
    await page.waitForTimeout(150);
    await onFake(page, 'releaseDb');
    await page.waitForFunction(() => document.getElementById('mapName').value === 'Долина');
    check('then the file opens', (await read.undoN(page)) < made);
    const names = await copyNames(page);
    check('and the edited map is kept', names.includes('Поздняя правка'), names);
  }

  /** A save that is still being written when another project is asked for. */
  async function pendingSave() {
    const page = await openEdited();
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await stroke(page, 260, 300);
    await onFake(page, 'hold');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохраняю…');
    await ui.runFromMenu(page, 'file', 'closeProject');
    await page.waitForTimeout(150);
    const edits = await tryEdits(page);
    check('the project is held while it is saved', isUnchanged(edits), edits);
    check('and is not closed yet', !(await isStart(page)));
    await onFake(page, 'release');
    await page.waitForSelector('#startPage:not([hidden])');
    check('it closes when the file is written', !(await page.isVisible('#askModal')));
  }

  /** A view in its own window belongs to the same project: closed or being closed, it edits nothing. */
  async function detached() {
    const page = await openEdited();
    await page.click('#vPair');
    await page.waitForFunction(() => document.getElementById('load3d').hidden);
    await page.click('[data-pane-bar="map"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    const press = async () => {
      const {x, y, width, height} = await other.locator('#view').boundingBox();
      for (let k = 0; k < 2; k++) {
        await other.mouse.click(x + width / 2, y + height / 2);
        await other.waitForTimeout(200);
      }
      return read.undoN(page);
    };
    await other.keyboard.press('r');
    const before = await press();
    check('a stroke works there', before > 1, before);
    await whenQuiet(page);
    await onFake(page, 'holdDb');
    await ui.runFromMenu(page, 'file', 'closeProject');
    await page.click('#askGo');
    await page.waitForTimeout(150);
    const held = await press();
    check('while the project is being closed it does not', held === before, [before, held]);
    check('the window says why', await other.isVisible('#blocked'));
    await onFake(page, 'releaseDb');
    await page.waitForSelector('#startPage:not([hidden])');
    const closed = await press();
    check('nor after that', closed === before, [before, closed]);
    const text = await other.textContent('#blockedText');
    check('with its own reason', /Проект закрыт/.test(text), text);
  }

  await run({closing, lateEdit, opening, pendingSave, detached});
})();
