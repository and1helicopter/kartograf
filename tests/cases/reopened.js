// The history that a project carries: saved steps, named branches and versions after the page starts again and after a
// file is opened, on simulated storage; and what can be done with a version.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const {historySteps, PLACES} = require('../history-steps');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {waitForMark, setFake, rename, reload, saveBy} = steps;
  const {same, labels, names, row, chooseFor, strokeAt, heightsAt, branchLine} =
    historySteps(session);
  const {A, B, C} = PLACES;
  const FILE = 'долина.kartograf.json';
  const versions = (page) => labels(page, '#versionList');

  const openPanel = async (page) => {
    await ui.closeProps(page);
    if (!(await page.isVisible('#history'))) await ui.runCommand(page, 'versions');
    await page.click('#stepsTab');
    await settle(page);
  };
  const snapshot = async (page, name) => {
    await page.click('#versionsTab');
    await page.click('#versionNew');
    await page.fill('#nameText', name);
    await page.keyboard.press('Enter');
    await page.waitForSelector(`#versionList >> text="${name}"`);
  };
  const setSteps = async (page, count) => {
    await ui.openSettings(page, 'setSaving');
    await page.fill('#saving-steps', String(count));
    await page.locator('#saving-steps').blur();
    await page.keyboard.press('Escape');
  };
  /** Twelve short strokes, a named branch from the eleventh and a version. */
  async function withHistory() {
    const page = await steps.openOnFake(session);
    await rename(page, 'Долина');
    await openPanel(page);
    await ui.pickTool(page, 'raise');
    await ui.closeProps(page);
    for (let k = 0; k < 12; k++) await strokeAt(page, 180 + k * 12, 230, 60);
    await page.keyboard.press('Control+z');
    await strokeAt(page, ...C, 60);
    await chooseFor(page, branchLine(page, 1), 'Переименовать');
    await page.fill('#branchList input', 'Вариант');
    await page.keyboard.press('Enter');
    await settle(page);
    await snapshot(page, 'До города');
    await page.click('#stepsTab');
    return page;
  }
  /** The state of the panel that has to come back. */
  const stateOf = async (page) => {
    await page.click('#stepsTab');
    const list = await names(page);
    const branches = await page.$$eval('#branchList .branchrow > .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
    await page.click('#versionsTab');
    const kept = await versions(page);
    await page.click('#stepsTab');
    return {steps: list.length - 1, branches, versions: kept};
  };

  await run({
    /** Journey 19: a restart, then the same project from its file. */
    async steps() {
      const page = await withHistory();
      const places = [A, B, C, [312, 230]];
      const now = await heightsAt(page, places);
      await page.keyboard.press('Control+z');
      const earlier = await heightsAt(page, places);
      await page.keyboard.press('Control+y');
      await saveBy(page, 'file', FILE);
      await waitForMark(page, 'Сохранён');

      await reload(page);
      await openPanel(page);
      let state = await stateOf(page);
      check('ten steps are back', state.steps === 10, state);
      check('the named branch too', state.branches.includes('Вариант'), state);
      check('and the version', state.versions.includes('До города'), state);
      check('it is still saved', (await steps.markOf(page)).state === 'Сохранён');
      check('the map is the same', same(await heightsAt(page, places), now));
      await page.keyboard.press('Control+z');
      check('a step goes back', same(await heightsAt(page, places), earlier));
      await page.keyboard.press('Control+y');
      check('and ahead', same(await heightsAt(page, places), now));
      const branch = page.locator('#branchList li', {hasText: 'Вариант'});
      await branch.locator('.steprow').click();
      await settle(page);
      check('the branch opens', !same(await heightsAt(page, places), now));
      await shot(page, 'reopened-steps');

      await ui.runFromMenu(page, 'file', 'closeProject');
      if (await page.isVisible('#askModal')) await page.click('#askGo');
      await page.waitForSelector('#startPage:not([hidden])');
      await setFake(page, {next: FILE});
      await page.click('#startOpen');
      await page.waitForSelector('#startPage', {state: 'hidden'});
      await openPanel(page);
      state = await stateOf(page);
      const isWhole = state.steps === 10 && state.branches.includes('Вариант');
      check('the file has the steps and the branch', isWhole, state);
      check('and the version', state.versions.includes('До города'), state);
      const half = (heights) => heights.map((height) => Math.round(height * 2) / 2);
      check(
        'the ground of the file is the saved one',
        same(await heightsAt(page, places), half(now)),
      );
      await page.keyboard.press('Control+z');
      check('a step of the file goes back', same(await heightsAt(page, places), half(earlier)));
    },

    /** Three steps, then none; the version stays. */
    async off() {
      const page = await withHistory();
      await page.locator('#branchList li', {hasText: 'Вариант'}).locator('.panebtn').click();
      await ui.chooseItem(page, 'Удалить…');
      await page.click('#askGo');
      await setSteps(page, 3);
      await rename(page, 'Долина 2');
      await reload(page);
      await openPanel(page);
      let state = await stateOf(page);
      check('three steps after three', state.steps === 3, state);
      check('the version is there', state.versions.includes('До города'), state);
      await setSteps(page, 0);
      await rename(page, 'Долина 3');
      await reload(page);
      await openPanel(page);
      state = await stateOf(page);
      check('none when it is off', state.steps === 0, state);
      check('the version stays', state.versions.includes('До города'), state);
    },

    /** The browser has room for less: ordinary steps give way, a named branch never without a word. */
    async noRoom() {
      const page = await withHistory();
      const toast = () => page.textContent('#toast');
      const allowSteps = (count) =>
        page.evaluate((most) => {
          window.__fake.refuses = ({history}) =>
            Object.values(history?.docs || {}).some((doc) => doc.steps.length > most);
        }, count);
      const storedState = () =>
        page.evaluate(() => {
          const {world, history} = window.__fake.databases
            .get('kartograf')
            .get('maps')
            .get('current');
          const [doc] = Object.values(history?.docs || {});
          return {name: world.name, branches: doc?.branches.length || 0};
        });
      await allowSteps(4);
      await rename(page, 'Долина 2');
      await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
      check('the missing steps are told', /не вся история/.test(await toast()), await toast());
      const short = await storedState();
      check('the branch is stored', short.name === 'Долина 2' && short.branches === 2, short);

      await allowSteps(0);
      await rename(page, 'Долина 3');
      await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'failed');
      const {copy} = await steps.markOf(page);
      check('without room for the branch the copy is refused', /нет/.test(copy), copy);
      check('and the last good one stays', same(await storedState(), short), await storedState());

      await ui.runFromMenu(page, 'file', 'closeProject');
      await page.click('#askGo');
      await page.waitForFunction(() =>
        /не целиком/.test(document.getElementById('askTitle').textContent),
      );
      await shot(page, 'reopened-no-room');
      await page.click('#askCancel');
      await settle(page);
      check('leaving is asked about once more', !(await page.isVisible('#startPage')));
      await allowSteps(1000);
      await rename(page, 'Долина 4');
      await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
      await reload(page);
      await openPanel(page);
      const state = await stateOf(page);
      const isWhole = state.steps === 10 && state.branches.includes('Вариант');
      check('with room again everything is stored', isWhole, state);
    },

    /** A version whose map cannot be read is left out of the file only after a question. */
    async leftOut() {
      const page = await steps.openOnFake(session);
      await rename(page, 'Долина');
      await openPanel(page);
      await snapshot(page, 'Потерянная');
      await page.evaluate(() => {
        const {versions: stored, data} = Object.fromEntries(
          window.__fake.databases.get('kartograf-projects'),
        );
        for (const id of stored.keys()) data.delete(id);
      });
      await page.keyboard.press('Control+s');
      await page.waitForSelector('#askModal:not([hidden])');
      const question = await page.innerText('#askModal');
      check('the question names what is left out', question.includes('«Потерянная»'), question);
      await page.click('#askCancel');
      check('cancelling writes nothing', (await steps.diskOf(page)).pickerCalls === 0);
      await setFake(page, {next: FILE});
      await page.keyboard.press('Control+s');
      await page.click('#askGo');
      await page.waitForSelector('#saveModal:not([hidden])');
      const contents = await page.innerText('#saveContents');
      check('the save dialog says it too', contents.includes('«Потерянная»'), contents);
      await shot(page, 'reopened-left-out');
      await page.click('#saveWays [data-way="file"]');
      await page.waitForFunction(() => window.__fake.writes === 1);
      await settle(page);
      const {state} = await steps.markOf(page);
      check('the project is not called saved', state === 'Изменён', state);
      check('the version is still in the list', (await versions(page)).includes('Потерянная'));
    },

    /** A history that cannot be read is left out with a message, and the map opens. */
    async damaged() {
      const page = await steps.openOnFake(session);
      await rename(page, 'Долина');
      await openPanel(page);
      await ui.pickTool(page, 'raise');
      await ui.closeProps(page);
      await strokeAt(page, ...A);
      await saveBy(page, 'file', FILE);
      await waitForMark(page, 'Сохранён');
      const ground = await heightsAt(page, [A]);
      const openWith = async (spoil) => {
        await page.evaluate(
          ([name, work]) => {
            const file = window.__fake.files.get(name);
            window.__good ||= file.text;
            const project = JSON.parse(window.__good);
            new Function('history', work)(project.history);
            file.text = JSON.stringify(project);
            document.getElementById('toast').textContent = '';
          },
          [FILE, spoil],
        );
        await setFake(page, {next: FILE});
        await ui.runFromMenu(page, 'file', 'openFile');
        await page.waitForFunction(() => /цела/.test(document.getElementById('toast').textContent));
        await settle(page);
        const [height] = await heightsAt(page, [A]);
        return Math.abs(height - ground[0]) <= 0.25 && (await read.undoN(page)) === 0;
      };
      const SPOILS = {
        'another version': 'history.v = 9',
        'another grid': 'for (const one of Object.values(history.docs)) one.size = 256',
        'a broken order':
          'for (const one of Object.values(history.docs)) one.steps[0].parent = 777',
        'a broken tile':
          'for (const one of Object.values(history.docs)) one.steps[0].tiles[0][1] = "AAAA"',
      };
      for (const [what, spoil] of Object.entries(SPOILS))
        check(`${what}: the map opens without steps`, await openWith(spoil));
    },

    /** «Только просмотр» refuses the return to a version. */
    async locked() {
      const page = await steps.openOnFake(session);
      await openPanel(page);
      await snapshot(page, 'Первая');
      await page.click('#vPair');
      await page.waitForFunction(() => document.getElementById('load3d').hidden);
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      await settle(page);
      await page.locator('#versionList .panebtn').click();
      const item = page.locator('#menuPopover button', {hasText: 'Вернуться к версии…'});
      const isBlocked = await item.getAttribute('aria-disabled');
      check('the return is refused in a locked view', isBlocked === 'true', isBlocked);
      check('with a reason', /просмотр/.test((await item.getAttribute('title')) || ''));
    },

    /** A version is compared, opened as a copy and returned to; the present state is kept. */
    async versions() {
      const page = await steps.openOnFake(session);
      await rename(page, 'Долина');
      await openPanel(page);
      await snapshot(page, 'Чистая');
      const before = await heightsAt(page, [A]);
      await ui.pickTool(page, 'raise');
      await ui.closeProps(page);
      await strokeAt(page, ...A);
      const after = await heightsAt(page, [A]);
      await page.click('#versionList .versionrow');
      const details = page.locator('#versionList .copydetails');
      await details.waitFor();
      check('the comparison tells the ground', /отличается на/.test(await details.innerText()));
      await shot(page, 'reopened-versions');

      const line = page.locator('#versionList li[data-version]').first();
      await chooseFor(page, line, 'Вернуться к версии…');
      await page.waitForFunction(
        () => document.querySelectorAll('#versionList li[data-version]').length === 2,
      );
      await settle(page);
      const back = await heightsAt(page, [A]);
      check('the ground is of the version', Math.abs(back[0] - before[0]) <= 0.25, [before, back]);
      check(
        'the state before is a version',
        (await versions(page)).some((name) => /До возврата/.test(name)),
      );
      check('it is one step', (await read.undoN(page)) === 2, await read.undoN(page));
      await page.keyboard.press('Control+z');
      check('that an undo takes back', same(await heightsAt(page, [A]), after));
      await page.click('#stepsTab');
      check('the step names the version', (await row(page, 0).innerText()).includes('Чистая'));

      await page.click('#versionsTab');
      const own = page.locator('#versionList li[data-version]', {hasText: 'Чистая'}).last();
      await chooseFor(page, own, 'Открыть копией');
      await page.click('#askGo');
      await page.waitForFunction(() => /копия/.test(document.getElementById('mapName').value));
      check('and asks for a place', (await steps.markOf(page)).state === 'Изменён');
    },
  });
})();
