// Long tasks: progress in the status bar, the list, what is locked meanwhile and cancelling. The task here belongs to
// the test: it only counts and holds the heights, it goes through the real list and the real locks.
// No files, no generation, no erosion: only what a person does with the interface.
const {startSession, settle, read, touchMap} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const open = async (options = {}) => {
    const page = await session.open({size: [1366, 768], acceptDownloads: false, ...options});
    page.setDefaultTimeout(8000);
    await ui.closeProps(page);
    return page;
  };
  /** Starts the counting task; it stands at 40 % until `letGo`. */
  const startFixture = (page, locks = 'heights', canStop = true) =>
    page.evaluate(
      ([locks, canStop]) => {
        const name = 'Проверочная задача';
        const task = window.__kartograf.startTask({name, locks, canStop});
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 160;
        const context = canvas.getContext('2d');
        context.fillStyle = '#7a9a6a';
        context.fillRect(20, 20, 120, 120);
        task.preview = canvas;
        let percent = 0;
        window.fixture = {isLetGo: false, isStopped: false};
        const timer = setInterval(() => {
          if (percent < 40 || window.fixture.isLetGo) percent += 5;
          task.show('Считаю', percent / 100);
          if (percent < 100 && !task.isStopped) return;
          window.fixture.isStopped = task.isStopped;
          clearInterval(timer);
          task.end();
        }, 40);
      },
      [locks, canStop],
    );
  const letGo = (page) => page.evaluate(() => (window.fixture.isLetGo = true));
  const at40 = (page) =>
    page.waitForFunction(() => /40%/.test(document.getElementById('tasksShare').textContent));
  const pressAt = async (page, x, y) => {
    await page.mouse.click(...(await read.screenOf(page, x, y)));
    await settle(page);
  };
  const strokeAt = async (page, x, y) => {
    await page.mouse.move(...(await read.screenOf(page, x, y)));
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.up();
    await settle(page);
  };
  const take = async (page, tool) => {
    await ui.pickTool(page, tool);
    await ui.closeProps(page);
    await settle(page);
  };
  const heightAt = (page, x, y) =>
    page.evaluate(([x, y]) => window.__kartograf.elevAt(x, y), [x, y]);
  /** The fixture ends like a real task: the ground of the map, 5 m higher, goes the way of its result. */
  const finishTask = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const task = app.startTask({name: 'Проверочная задача', locks: 'heights'});
      window.result = {isDone: false};
      app.finishTask(task, 5).then((isKept) => {
        window.result = {isDone: true, isKept};
        task.end();
      });
    });
  const isFinished = (page) => page.evaluate(() => window.result.isDone);
  const whenFinished = (page) => page.waitForFunction(() => window.result.isDone);
  const stepNames = (page) =>
    page.$$eval('#stepList li:not(.fork) .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
  const openHistory = async (page) => {
    await ui.runCommand(page, 'versions');
    await page.waitForSelector('#history', {state: 'visible'});
  };
  const objects = async (page) => (await page.evaluate(() => window.__kartograf.state())).pois;
  const blockText = async (page) =>
    (await page.isVisible('#blocked')) ? page.innerText('#blockedText') : '';

  await run({
    async progress() {
      const page = await open();
      check('no task, no button', !(await page.isVisible('#tasksBtn')), null);
      await startFixture(page);
      await at40(page);
      const name = await page.innerText('#tasksBtn');
      check('the status bar names it', /Проверочная задача\s*40%/.test(name), name);
      await page.click('#tasksBtn');
      const row = await page.innerText('#tasksList li');
      check(
        'the list tells the stage and the lock',
        /Считаю · 40%[^]*Высоты заняты/.test(row),
        row,
      );
      check('its picture is there', await page.isVisible('#tasksList canvas'), null);
      await shot(page, 'tasks-list');
      await page.keyboard.press('Escape');
      const focused = await page.evaluate(() => document.activeElement.id);
      check('Esc closes it and returns the focus', focused === 'tasksBtn', focused);
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      check('Enter opens it', await page.isVisible('#tasksPopover'), null);
      await letGo(page);
      await page.waitForSelector('#tasksBtn', {state: 'hidden'});
      check('the end closes the list', !(await page.isVisible('#tasksPopover')), null);
    },

    async locks() {
      const page = await open();
      await take(page, 'raise');
      await strokeAt(page, 230, 220);
      const steps = await read.undoN(page);
      await startFixture(page);
      await at40(page);
      const before = await heightAt(page, 260, 240);
      await strokeAt(page, 260, 240);
      check('a stroke changes nothing', (await heightAt(page, 260, 240)) === before, null);
      check('and says why', /Высоты заняты задачей/.test(await blockText(page)), null);
      await page.click('#blockedFix');
      check('the way out is the list', await page.isVisible('#tasksPopover'), null);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+z');
      await settle(page);
      check('undo of a stroke waits too', (await read.undoN(page)) === steps, null);
      check('with the reason', /Высоты заняты/.test(await blockText(page)), null);
      await page.click('#blockedClose');
      const count = await objects(page);
      await take(page, 'poi');
      await pressAt(page, 300, 300);
      check('an object can be placed', (await objects(page)) === count + 1, null);
      await page.keyboard.press('Control+z');
      await settle(page);
      check('and undone', (await objects(page)) === count, null);
      const [x0] = await read.screenOf(page, 256, 256);
      await page.keyboard.press('h');
      await page.mouse.move(600, 420);
      await page.mouse.wheel(0, -400);
      await settle(page);
      check('the camera moves', Math.abs((await read.screenOf(page, 256, 256))[0] - x0) > 1, null);
      await letGo(page);
      await page.waitForSelector('#tasksBtn', {state: 'hidden'});
      await page.keyboard.press('Control+z');
      await settle(page);
      check('afterwards undo works', (await read.undoN(page)) === steps - 1, null);
    },

    async cancel() {
      const page = await open();
      await take(page, 'raise');
      await strokeAt(page, 230, 220);
      const steps = await read.undoN(page);
      const height = await heightAt(page, 230, 220);
      await startFixture(page);
      await at40(page);
      await page.click('#tasksBtn');
      await page.click('#tasksList button');
      await page.waitForSelector('#tasksBtn', {state: 'hidden'});
      check('it was asked to stop', await page.evaluate(() => window.fixture.isStopped), null);
      check('no step appears', (await read.undoN(page)) === steps, null);
      check('the ground is as it was', (await heightAt(page, 230, 220)) === height, null);
      await strokeAt(page, 260, 240);
      check('drawing works at once', (await read.undoN(page)) === steps + 1, null);
    },

    async project() {
      const page = await open();
      await take(page, 'biome');
      await startFixture(page, 'project', false);
      await at40(page);
      const steps = await read.undoN(page);
      await strokeAt(page, 260, 240);
      check('nothing can be drawn', (await read.undoN(page)) === steps, null);
      check('and it says so', /можно только смотреть/.test(await blockText(page)), null);
      await page.click('#tasksBtn');
      const list = await page.innerText('#tasksList');
      check('the list says it cannot be stopped', /остановить нельзя/.test(list), list);
      check('and has no button', (await page.locator('#tasksList button').count()) === 0, null);
      await letGo(page);
      await page.waitForSelector('#tasksBtn', {state: 'hidden'});
      await page.click('#blockedClose').catch(() => {}); // the note may have gone by itself
      await strokeAt(page, 260, 240);
      check('afterwards it can', (await read.undoN(page)) === steps + 1, null);
    },

    /** The settings of the project and its style are locked with it: they keep their values and say why. */
    async settings() {
      const page = await open();
      const toastText = async () =>
        (await page.isVisible('#toast')) ? page.innerText('#toast') : '';
      const hideToast = () => page.evaluate(() => (document.getElementById('toast').hidden = true));
      await startFixture(page, 'project', false);
      await at40(page);
      const refused = async (name, value, change) => {
        await hideToast();
        const before = await value();
        await change();
        await settle(page);
        check(`${name}: the value stays`, (await value()) === before, [before, await value()]);
        check(`${name}: it says why`, /можно только смотреть/.test(await toastText()), null);
      };
      const typeInto = async (id, text) => {
        await page.click(`#${id}`);
        await page.keyboard.press('Control+a');
        await page.keyboard.type(text);
        await page.keyboard.press('Tab');
      };
      await refused(
        'the name in the header',
        () => page.inputValue('#mapName'),
        () => typeInto('mapName', 'Другое'),
      );
      await ui.openProject(page);
      for (const [id, text] of [
        ['docName', 'Другое'],
        ['worldKm', '77'],
        ['blendM', '333'],
        ['latN', '11'],
        ['latS', '-12'],
      ])
        await refused(
          id,
          () => page.inputValue(`#${id}`),
          () => typeInto(id, text),
        );
      await shot(page, 'tasks-settings');
      await page.click('#closeProject');
      await ui.openSettings(page, 'setStyle');
      const chosen = () => page.getAttribute('.stylecard[aria-pressed="true"]', 'data-id');
      await refused('a style', chosen, () =>
        page.locator('.stylecard[aria-pressed="false"]').first().click(),
      );
      await page.click('#stEdit');
      await refused(
        'the name of the style',
        () => page.inputValue('#stName'),
        () => typeInto('stName', 'Другой'),
      );
      const slider = page.locator('#stEditor details[open] input[type="range"]').first();
      await refused(
        'a value of the style',
        () => slider.inputValue(),
        () => slider.press('ArrowRight'),
      );
      await page.click('#setNav [data-section="setGrid"]');
      await refused(
        'the vertical scale',
        () => page.inputValue('#setVscale'),
        () => typeInto('setVscale', '3'),
      );
      await page.keyboard.press('Escape');
      await letGo(page);
      await page.waitForSelector('#tasksBtn', {state: 'hidden'});
      await typeInto('mapName', 'Другое');
      const name = await page.evaluate(() => window.__kartograf.world().name);
      check('afterwards the name can be changed', name === 'Другое', name);
    },

    /** The end of a task does not mix with what the person is doing at that moment. */
    async finish() {
      const page = await open();
      await openHistory(page);
      const at = [230, 220];
      const before = await heightAt(page, ...at);
      await take(page, 'biome');
      await page.mouse.move(...(await read.screenOf(page, ...at)));
      await page.mouse.down();
      await finishTask(page);
      await page.waitForTimeout(200);
      check('the result waits for the stroke', !(await isFinished(page)), null);
      await page.mouse.up();
      await whenFinished(page);
      await settle(page);
      const names = await stepNames(page);
      check('then it is a step of its own', names.length === 3, names);
      check('with its name', names[0] === 'Проверочная задача', names);
      check('the ground is higher', (await heightAt(page, ...at)) === before + 5, null);

      // the name of an object, held open while the next result comes
      await take(page, 'select');
      await page.mouse.click(...(await ui.placeOf(page, 'Вальден')));
      await settle(page);
      await ui.openPropsTab(page, 'selection');
      await page.click('#cardName');
      await page.keyboard.press('End');
      await page.keyboard.type('ск');
      await finishTask(page);
      await whenFinished(page);
      await page.keyboard.type('ий');
      await settle(page);
      check('three steps more', (await read.undoN(page)) === 5, await stepNames(page));
      const nameOf = () =>
        page.evaluate(
          () => window.__kartograf.world().pois.find(({name}) => /^Вальден/.test(name)).name,
        );
      check('the whole name', (await nameOf()) === 'Вальденский', await nameOf());
      await page.click('#undoBtn');
      const first = [await nameOf(), await heightAt(page, ...at)];
      check('undo takes the later letters', first.join() === `Вальденск,${before + 10}`, first);
      await page.click('#undoBtn');
      const second = [await nameOf(), await heightAt(page, ...at)];
      check('then the result alone', second.join() === `Вальденск,${before + 5}`, second);
      await page.click('#undoBtn');
      check('then the first letters', (await nameOf()) === 'Вальден', await nameOf());
    },

    /** The second finger takes back what the first one has begun and nothing else. */
    async touch() {
      const page = await open({hasTouch: true});
      const at = [230, 220];
      const before = await heightAt(page, ...at);
      await take(page, 'select');
      await touchMap(page, 'touchStart', [at]);
      await touchMap(page, 'touchMove', [[236, 224]]);
      await finishTask(page);
      await whenFinished(page);
      await touchMap(page, 'touchStart', [
        [236, 224],
        [290, 270],
      ]);
      await touchMap(page, 'touchMove', [
        [226, 214],
        [300, 280],
      ]);
      await touchMap(page, 'touchEnd', []);
      check('the step of the task stays', (await read.undoN(page)) === 1, await read.undoN(page));
      check('and its ground', (await heightAt(page, ...at)) === before + 5, null);

      const count = await objects(page);
      await take(page, 'poi');
      await touchMap(page, 'touchStart', [[300, 330]]);
      const placed = await objects(page);
      await touchMap(page, 'touchStart', [
        [300, 330],
        [330, 350],
      ]);
      await touchMap(page, 'touchEnd', []);
      check('one finger places an object', placed === count + 1, placed);
      check('the second takes it back', (await objects(page)) === count, null);
      check('and only it', (await read.undoN(page)) === 1, await read.undoN(page));
      check('the ground stays', (await heightAt(page, ...at)) === before + 5, null);
    },
  });
})();
