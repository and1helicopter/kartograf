// What belongs to what in the history: a selected mark of the diagram after the list has changed under it, an object
// that a merge has brought back after its deletion, an equal object that somebody has placed anew, and a touch that is
// taken back when the history is full.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read, touchMap} = require('../session');
const ui = require('../ui');
const {historySteps} = require('../history-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {same, openPanel, names, row, chooseFor, stepLine, branchLine, press, ...steps} =
    historySteps(session);
  const {placeObject, strokeAt, heightsAt, picture} = steps;

  /* ---------- marks of the diagram ---------- */

  const MARKS = {
    Север: [230, 190],
    Центр: [250, 260],
    Юг: [270, 330],
  };
  const markTexts = (page) =>
    page.evaluate(() => window.__kartograf.world().atlas.marks.map(({text}) => text));
  /** Opens the diagram and places the marks, one step each. */
  const openMarks = async () => {
    const page = await openPanel();
    await ui.openSpace(page, 'atlas');
    await page.waitForSelector('#atlasCanvas canvas', {state: 'attached'});
    for (const [text, place] of Object.entries(MARKS)) {
      await ui.runCommand(page, 'mark_peak');
      await ui.openPropsTab(page, 'tool');
      await page.fill('#markName', text);
      await ui.closeProps(page);
      await settle(page);
      await page.mouse.click(...(await read.screenOf(page, ...place)));
      await settle(page);
    }
    return page;
  };
  const pressMark = async (page, text) => {
    await page.mouse.click(...(await read.screenOf(page, ...MARKS[text])));
    await settle(page);
  };
  /** The text of the selected mark; with nothing selected its field is not there. */
  const selectedMark = async (page) => {
    if (!(await page.isVisible('#props'))) await page.click('#propsBtn');
    await settle(page);
    if (await page.isVisible('#selectionTab')) await page.click('#selectionTab');
    return (await page.isVisible('#cardName')) ? page.inputValue('#cardName') : '';
  };
  /** The visible edit: whatever is selected gets another text. */
  const renameMark = async (page, text) => {
    if (await page.isVisible('#cardName')) await page.fill('#cardName', text);
    await ui.closeProps(page);
    await settle(page);
  };

  /* ---------- objects ---------- */

  const objects = (page) =>
    page.evaluate(() => JSON.stringify(window.__kartograf.world().pois.map((object) => object)));
  const named = async (page, start) =>
    JSON.parse(await objects(page))
      .map(({name}) => name)
      .filter((name) => name.startsWith(start));
  const selectObject = async (page, name) => {
    await ui.pickTool(page, 'select');
    await page.mouse.click(...(await ui.placeOf(page, name)));
    await settle(page);
  };
  const rename = async (page, from, to) => {
    await selectObject(page, from);
    await ui.openPropsTab(page, 'selection');
    await page.fill('#cardName', to);
    await ui.closeProps(page);
    await settle(page);
  };
  const remove = async (page, name) => {
    await selectObject(page, name);
    await ui.closeProps(page);
    await page.locator('#view').focus();
    await page.keyboard.press('Delete');
    await settle(page);
  };
  /** Merges the other branch and takes its side in the only question. */
  const mergeTheirs = async (page) => {
    await chooseFor(page, branchLine(page, 1), 'Объединить…');
    const questions = await page.locator('.sidebox').count();
    if (questions) await page.getByLabel('Из ветки', {exact: true}).check();
    await press(page, '#historyGo');
    return questions;
  };
  const clearSelection = async (page) => {
    await ui.pickTool(page, 'select');
    await page.locator('#view').focus();
    await page.keyboard.press('Escape');
    await settle(page);
  };
  const linkedNames = (page) =>
    page.$$eval('#historyCardBody .cardlist .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
  /**
   * Looks at the preview of an exclusion, cancels it, then does it and takes it back.
   * @param {{step: RegExp, linked: RegExp[], after: string[]}} expected `step` is the label of the newest such step,
   *   `after` are the names that begin with `start`
   */
  const checkExclusion = async (page, title, start, {step, linked, after}) => {
    await clearSelection(page); // an undo does not select again, and the outline is a part of the picture
    const before = [await objects(page), await picture(page)];
    const line = (await names(page)).findIndex((label) => step.test(label));
    await chooseFor(page, stepLine(page, line), 'Исключить…');
    const listed = await linkedNames(page);
    const isRight = listed.length === linked.length && linked.every((re, k) => re.test(listed[k]));
    check(`${title}: the preview names what goes too`, isRight, [listed, await names(page)]);
    await shot(page, `origins-${title.replaceAll(' ', '-')}`);
    await press(page, '#historyCancel');
    check(`${title}: cancelled`, (await objects(page)) === before[0], null);
    await chooseFor(page, stepLine(page, line), 'Исключить…');
    await press(page, '#historyGo');
    const left = await named(page, start);
    check(`${title}: the objects that are left`, same(left, after), left);
    await page.click('#undoBtn');
    await settle(page);
    const isBack = (await objects(page)) === before[0];
    check(`${title}: undo restores the objects`, isBack, await named(page, start));
    const isDrawn = (await picture(page)) === before[1];
    check(`${title}: undo restores the picture`, isDrawn, null);
  };

  /* ---------- fingers ---------- */

  const LEAST = 30; // steps that a map of 512 cells always keeps
  const FINGER = [230, 220];
  /** One finger begins a stroke, the second one takes it back. */
  const touchAndCancel = async (page) => {
    const [ground] = await heightsAt(page, [FINGER]);
    await touchMap(page, 'touchStart', [FINGER]);
    const [drawn] = await heightsAt(page, [FINGER]);
    await touchMap(page, 'touchStart', [FINGER, [290, 270]]);
    await touchMap(page, 'touchEnd', []);
    const [after] = await heightsAt(page, [FINGER]);
    check('one finger draws and the second takes it back', drawn !== ground && after === ground, [
      ground,
      drawn,
      after,
    ]);
  };
  const stepIds = (page) =>
    page.$$eval('#stepList li, #branchList li', (all) =>
      all.map(({dataset}) => dataset.step || dataset.branch || ''),
    );

  /** An older browser, only imitated: this one is asked to forget the methods that came after ES2022. */
  const OLDER_BROWSER = {
    prepare: () => {
      for (const name of ['toReversed', 'toSorted', 'toSpliced', 'with'])
        delete Array.prototype[name];
    },
  };
  const checkBrowser = async (page, {prepare}) => {
    const hasMethod = await page.evaluate(() => 'toReversed' in Array.prototype);
    check('the browser is the one that is meant', hasMethod === !prepare, hasMethod);
  };
  /** Twenty branches are kept; a stroke that is taken back leaves all of them. */
  const cancelAtBranchLimit = async (browser = {}) => {
    const page = await openPanel({hasTouch: true, ...browser});
    await checkBrowser(page, browser);
    await ui.pickTool(page, 'raise');
    await strokeAt(page, 170, 340, 40);
    for (let k = 1; k <= 20; k++) {
      await page.keyboard.press('Control+z');
      await strokeAt(page, 170 + (k % 6) * 24, 340, 40);
    }
    await page.keyboard.press('Control+z');
    await settle(page);
    const before = await stepIds(page);
    const count = await page.locator('#branchList li').count();
    check('the list is full', count === 21, count);
    await touchAndCancel(page);
    check('every branch is still there', same(await stepIds(page), before), {
      before,
      after: await stepIds(page),
    });
    await page.keyboard.press('Control+y');
    await settle(page);
    check('and so is the way ahead', (await read.undoN(page)) === 1, await read.undoN(page));
    await strokeAt(page, 260, 250, 40);
    check('the next stroke works', (await read.undoN(page)) === 2, await read.undoN(page));
  };
  /** The same at the limit of steps: the oldest one can still be undone. */
  const cancelAtStepLimit = async (browser = {}) => {
    const page = await openPanel({hasTouch: true, ...browser});
    await checkBrowser(page, browser);
    await page.click('.historylimits summary');
    await page.fill('#historyDepth', String(LEAST));
    await page.press('#historyDepth', 'Tab');
    await ui.pickTool(page, 'raise');
    const first = [170, 320];
    const [untouched] = await heightsAt(page, [first]);
    for (let k = 0; k < LEAST; k++) await strokeAt(page, 170 + (k % 6) * 24, k < 6 ? 320 : 350, 40);
    check('the history is full', (await read.undoN(page)) === LEAST, await read.undoN(page));
    await touchAndCancel(page);
    check('no step is lost', (await read.undoN(page)) === LEAST, await read.undoN(page));
    await row(page, LEAST).click();
    await settle(page);
    check('the beginning is the same', same(await heightsAt(page, [first]), [untouched]), null);
    await strokeAt(page, 260, 250, 40);
    check('the next stroke works', (await read.undoN(page)) === 1, await read.undoN(page));
  };

  await run({
    /** The exclusion of an earlier mark moves the others up: the selected one stays selected. */
    async markExcluded() {
      const page = await openMarks();
      check('three marks', same(await markTexts(page), Object.keys(MARKS)), await names(page));
      await pressMark(page, 'Центр');
      check('one is selected', (await selectedMark(page)) === 'Центр', null);
      await ui.closeProps(page);
      await chooseFor(page, stepLine(page, 2), 'Исключить…');
      await press(page, '#historyGo');
      check('the first is gone', same(await markTexts(page), ['Центр', 'Юг']), null);
      const name = await selectedMark(page);
      check('the same one is selected', name === 'Центр', name);
      await renameMark(page, 'Озеро');
      const texts = await markTexts(page);
      check('an edit reaches it and not its neighbour', same(texts, ['Озеро', 'Юг']), texts);
      await shot(page, 'origins-marks');
    },

    /** The selected mark itself goes: its place in the list belongs to another one then. */
    async markGone() {
      const page = await openMarks();
      await pressMark(page, 'Центр');
      await chooseFor(page, stepLine(page, 1), 'Исключить…');
      await press(page, '#historyGo');
      check('it is gone', same(await markTexts(page), ['Север', 'Юг']), await markTexts(page));
      const name = await selectedMark(page);
      check('nothing is selected', name === '', name);
      await ui.closeProps(page);
      await page.locator('#view').focus();
      await page.keyboard.press('Delete');
      await settle(page);
      check('Delete deletes nothing', same(await markTexts(page), ['Север', 'Юг']), null);
    },

    /** The same after a merge that takes a deletion of an earlier mark. */
    async markMerged() {
      const page = await openMarks();
      await pressMark(page, 'Север');
      await page.locator('#view').focus();
      await page.keyboard.press('Delete');
      await settle(page);
      check('deleted in the branch', same(await markTexts(page), ['Центр', 'Юг']), null);
      await page.click('#undoBtn');
      await settle(page);
      await pressMark(page, 'Юг');
      await selectedMark(page);
      await renameMark(page, 'Мыс');
      await pressMark(page, 'Центр');
      check('one is selected', (await selectedMark(page)) === 'Центр', null);
      await ui.closeProps(page);
      check('no question', (await mergeTheirs(page)) === 0, await names(page));
      check('merged', same(await markTexts(page), ['Центр', 'Мыс']), await markTexts(page));
      const name = await selectedMark(page);
      check('the same one is selected', name === 'Центр', name);
      await renameMark(page, 'Озеро');
      const texts = await markTexts(page);
      check('an edit reaches it and not its neighbour', same(texts, ['Озеро', 'Мыс']), texts);
    },

    /** A merge takes the selected mark away: the next one stands in its place and is not selected. */
    async markMergedAway() {
      const page = await openMarks();
      await pressMark(page, 'Центр');
      await page.locator('#view').focus();
      await page.keyboard.press('Delete');
      await settle(page);
      await page.click('#undoBtn');
      await settle(page);
      await pressMark(page, 'Юг');
      await selectedMark(page);
      await renameMark(page, 'Мыс');
      await pressMark(page, 'Центр');
      check('one is selected', (await selectedMark(page)) === 'Центр', null);
      await ui.closeProps(page);
      check('no question', (await mergeTheirs(page)) === 0, await names(page));
      check('it is gone', same(await markTexts(page), ['Север', 'Мыс']), await markTexts(page));
      const name = await selectedMark(page);
      check('nothing is selected', name === '', name);
      await ui.closeProps(page);
      await page.locator('#view').focus();
      await page.keyboard.press('Delete');
      await settle(page);
      check('Delete deletes nothing', same(await markTexts(page), ['Север', 'Мыс']), null);
    },

    /** Renamed in the branch, deleted here, brought back by a merge: the deletion cannot go without the merge. */
    async mergedBack() {
      const page = await openPanel();
      await rename(page, 'Вальден', 'Вальден Новый');
      await page.click('#undoBtn');
      await remove(page, 'Вальден');
      check('deleted', same(await named(page, 'Вальден'), []), await names(page));
      check('one question', (await mergeTheirs(page)) === 1, await names(page));
      check('brought back', same(await named(page, 'Вальден'), ['Вальден Новый']), null);
      await checkExclusion(page, 'the deletion', 'Вальден', {
        step: /^Удалено:/,
        linked: [/^Объединено:/],
        after: ['Вальден'],
      });
    },

    /** Changed and then deleted here: both steps carry the merge with them. */
    async editedBack() {
      const page = await openPanel();
      await rename(page, 'Вальден', 'Вальден Новый');
      await page.click('#undoBtn');
      await rename(page, 'Вальден', 'Вальден Старый');
      await remove(page, 'Вальден Старый');
      check('one question', (await mergeTheirs(page)) === 1, await names(page));
      check('brought back', same(await named(page, 'Вальден'), ['Вальден Новый']), null);
      await checkExclusion(page, 'the later deletion', 'Вальден', {
        step: /^Удалено:/,
        linked: [/^Объединено:/],
        after: ['Вальден Старый'],
      });
      await checkExclusion(page, 'the change before it', 'Вальден', {
        step: /^Изменено:/,
        linked: [/^Удалено:/, /^Объединено:/],
        after: ['Вальден'],
      });
    },

    /** An equal object placed anew at the same spot is another one: a merge neither takes it over nor needs it. */
    async identical() {
      const page = await openPanel();
      const at = [200, 330];
      await placeObject(page, ...at);
      const [name] = (await named(page, 'Город')).slice(-1);
      await rename(page, name, 'Причал');
      await page.click('#undoBtn');
      await settle(page);
      const placed = JSON.parse(await objects(page)).at(-1);
      await remove(page, name);
      await placeObject(page, ...at);
      const again = JSON.parse(await objects(page)).at(-1);
      check('the new object equals the old one', same(again, placed), [placed, again]);
      check('the deletion is still a question', (await mergeTheirs(page)) === 1, null);
      const both = [await named(page, name), await named(page, 'Причал')];
      check('the new one stays beside the old one', same(both, [[name], ['Причал']]), both);
      await checkExclusion(page, 'placing the new one', 'Причал', {
        step: /^Добавлено:/,
        linked: [],
        after: ['Причал'],
      });
      await checkExclusion(page, 'deleting the old one', name, {
        step: /^Удалено:/,
        linked: [/^Объединено:/],
        after: [name, name],
      });
    },

    fullBranches: () => cancelAtBranchLimit(),
    fullSteps: () => cancelAtStepLimit(),
    olderBranches: () => cancelAtBranchLimit(OLDER_BROWSER),
    olderSteps: () => cancelAtStepLimit(OLDER_BROWSER),

    /** The same browser far from any limit: the map is drawn again at once, and the next stroke works. */
    async olderBrowser() {
      const page = await openPanel({hasTouch: true, ...OLDER_BROWSER});
      await checkBrowser(page, OLDER_BROWSER);
      await ui.pickTool(page, 'raise');
      await strokeAt(page, 170, 340);
      await page.click('#undoBtn'); // the outline of the last stroke goes away
      await page.click('#redoBtn');
      await settle(page);
      const before = [await picture(page), await stepIds(page)];
      await touchAndCancel(page);
      check('the map is drawn as before', (await picture(page)) === before[0], null);
      check('the history is as before', same(await stepIds(page), before[1]), null);
      await shot(page, 'origins-older-browser');
      await strokeAt(page, 260, 250);
      check('the next stroke works', (await read.undoN(page)) === 2, await read.undoN(page));
      await page.click('#undoBtn');
      check('and its undo', (await read.undoN(page)) === 1, await read.undoN(page));
    },
  });
})();
