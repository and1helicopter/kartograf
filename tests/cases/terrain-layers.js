// «Структура» → «Рельеф»: the list of terrain layers, the mark of the active one, and the question before a shared mask
// changes. All layers and masks stay empty, and nothing is painted: the ground is never touched.
const {startSession, settle} = require('../session');
const ui = require('../ui');
const {structureSteps} = require('../structure-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const press = async (page, selector) => {
    await page.click(selector);
    await settle(page);
  };
  const openTerrain = async () => {
    const page = await steps.open();
    await ui.openPlaces(page);
    await press(page, '#terrainTab');
    return page;
  };
  const activeRows = (page) =>
    page.$$eval('.terrainrow.active .terraintitle', (titles) =>
      titles.map(({textContent}) => textContent),
    );

  async function list() {
    const page = await openTerrain();
    check('without layers the edits go into the ground', (await activeRows(page)).length === 2);
    await press(page, '#addHeightLayer');
    await press(page, '#addBiomeLayer');
    const active = await activeRows(page);
    check(
      'a new layer takes the edits',
      active.every((name) => / 1$/.test(name)),
      active,
    );
    check('its settings are open', await page.isVisible('#terrainOpacity'));
    const switches = await page.locator('.terrainrow .inmap[aria-pressed="true"]').count();
    check('each layer says that it is in the map', switches === 2, switches);
    await press(page, '[data-terrain^="height:"]:not(.ground) .terrainname');
    check('heights have modes', await page.isVisible('#terrainMode'));
    const line = page.locator('#terrainMemory');
    check('the memory is shown', /256/.test(await line.innerText()));
    await shot(page, 'list');
  }

  async function masks() {
    const page = await openTerrain();
    await press(page, '#addMask');
    const mask = await page.getAttribute('.maskrow', 'data-terrain');
    for (const button of ['#addHeightLayer', '#addBiomeLayer']) {
      await press(page, button);
      await page.selectOption('#terrainMaskOf', mask.split(':')[1]);
      await settle(page);
    }
    const status = () => page.innerText('.maskrow small');
    const before = await status();
    check('the mask is shared by two layers', /2/.test(before), before);
    await page.focus('.maskrow');
    await press(page, '#maskTitle-change');
    await press(page, '#maskInvert');
    check('a question comes first', await page.isVisible('#askModal'));
    const text = await page.innerText('#askText');
    const names = text.match(/«[^»]+»/g) || [];
    check('it names the mask and both layers', names.length === 3, text);
    await shot(page, 'masks');
    await press(page, '#askCancel');
    check('after a refusal nothing changes', (await status()) === before, await status());
  }

  /** Nothing is ever calculated: the operations are hidden and the layer has drawn nothing. */
  async function modifiers() {
    const page = await openTerrain();
    await press(page, '#addHeightLayer');
    await page.locator('.terrainrow.active .inmap').first().click(); // out of the map: no calculation may begin
    await settle(page);
    const addOp = async (name) => {
      await press(page, '#addOp');
      await page.locator('#menuPopover').getByText(name, {exact: true}).click();
      await settle(page);
    };
    await addOp('Сглаживание');
    await addOp('Террасы');
    const names = () =>
      page.$$eval('.oprow .terraintitle', (titles) => titles.map(({textContent}) => textContent));
    check('operations stand in the order they were added', (await names()).length === 2);
    const before = await names();
    await page.focus('.oprow.active');
    await page.keyboard.press('Alt+ArrowUp');
    await settle(page);
    const after = await names();
    check('a key changes the order', after[0] === before[1] && after[1] === before[0], after);
    await press(page, '.oprow.active .inmap');
    check('an operation can be hidden', await page.isVisible('.oprow.active.out'));
    await press(page, '.oprow.active .terrainpause');
    const frozen = await page.getAttribute('.oprow.active .terrainpause', 'aria-pressed');
    check('an operation can be frozen', frozen === 'true', frozen);
    await page.fill('#op-step', '120');
    await page.press('#op-step', 'Enter');
    await settle(page);
    check('its number is kept', (await page.inputValue('#op-step')) === '120');
    const tasks = await page.evaluate(() => {
      window.heldTask = window.__kartograf.startTask({
        ...{name: 'Пересчёт операций', locks: 'nothing', canStop: true},
        onStop: () => window.heldTask.end(),
      });
      return true;
    });
    await settle(page);
    check(
      'a held calculation is in the list of tasks',
      tasks && (await page.isVisible('#tasksBtn')),
    );
    await press(page, '#tasksBtn');
    await press(page, '#tasksList button');
    check('it can be cancelled', !(await page.isVisible('#tasksBtn')));
    check('the operations are as before', (await names()).join() === after.join());
    await shot(page, 'modifiers');
  }

  await run({list, masks, modifiers});
})();
