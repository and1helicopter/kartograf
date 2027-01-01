// «Структура», tab «Области»: one tree of the world, its regions and areas in the tab, a panel and a large window; what a
// click does and what opens a map; the way up and back with the camera, the tool and the selection of each map; the world
// round a region. Regions are copies made for the interface: nothing is cut out or generated.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, addRegions} = require('../structure-steps');
const {square, differenceOf} = require('../structure-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, clickPlace} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const LISTS = {tab: '#placeList', panel: '#areasPanelList', manager: '#areaManager'};
  const row = (page, name, place = 'tab') =>
    page.locator(`${LISTS[place]} .arearow`, {has: page.locator(`.treename >> text="${name}"`)});
  const rowsOf = (page, place = 'tab') =>
    page.$$eval(`${LISTS[place]} .arearow`, (rows) =>
      rows.map((one) => ({
        name: one.querySelector('.treename').textContent,
        level: +one.getAttribute('aria-level'),
        isOpen: one.getAttribute('aria-expanded'),
        isSelected: one.getAttribute('aria-selected') === 'true',
        badge: one.querySelector('.areabadge').textContent,
        isCurrent: one.classList.contains('current'),
      })),
    );
  const names = async (page, place) => (await rowsOf(page, place)).map(({name}) => name);
  const selected = async (page, place) =>
    (await rowsOf(page, place)).filter(({isSelected}) => isSelected).map(({name}) => name);
  const pick = async (page, name, place) => {
    await row(page, name, place).locator('.treename').click();
    await settle(page);
  };
  const menuOf = async (page, name, label, place) => {
    await row(page, name, place).locator('.treename').click({button: 'right'});
    await ui.chooseItem(page, label);
    await settle(page);
  };
  const state = (page) => page.evaluate(() => window.__kartograf.state());
  const crumbs = async (page) => {
    if (!(await page.isVisible('.crumbs'))) return [];
    return page.$$eval('.crumb:not([hidden])', (all) => all.map((one) => one.textContent));
  };
  const closeStructure = async (page) => {
    await ui.closeStructure(page);
    await settle(page); // the map is fitted into its new pane
  };
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.innerText('#blockedText') : '';
  const camera = async (page) => [
    ...(await read.screenOf(page, 0, 0)),
    ...(await read.screenOf(page, 100, 100)),
  ];
  const isNear = (a, b) => a.every((value, k) => Math.abs(value - b[k]) < 1.5);
  /** Everything a click must not touch: the lists of the world and of the regions, the steps, the open map. */
  const dataOf = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const lists = ({name, zones, pois, roads, rect, isExcluded}) =>
        JSON.stringify({name, zones, pois, roads, rect, isExcluded});
      return [lists(app.world()), ...app.regions().map(lists)];
    });

  const zone = (name, x, y, side, more) => ({
    ...{type: 'custom', name, pts: square(x, y, side), ...more},
  });
  const ZONES = [
    zone('Королевство', 150, 100, 200, {type: 'temperate'}),
    zone('Графство', 170, 120, 90),
    zone('Удел', 180, 130, 30, {type: 'desert'}),
    zone('Соседи', 400, 100, 60),
  ];
  const REGIONS = [
    {name: 'Долина', rect: {x: 200, y: 200, size: 100}, zones: [zone('Луг', 40, 40, 200)]},
    {name: '<b>Берег</b>', rect: {x: 330, y: 330, size: 80}},
  ];
  const openAreas = async ({zones = ZONES, regions = REGIONS, ...options} = {}) => {
    const page = await open(options);
    if (zones.length) await putObjects(page, {zones});
    if (regions.length) await addRegions(page, regions);
    await ui.openPlaces(page);
    await settle(page);
    return page;
  };

  /** Journey 21: the tab, the panel and the large window are one tree. */
  async function tabs() {
    const page = await openAreas();
    const world = (await state(page)).name;
    const before = await dataOf(page);
    const tabRows = await rowsOf(page);
    check('the world stands first', tabRows[0].name === world && tabRows[0].level === 1, tabRows);
    check(
      'regions, then areas by their place',
      same(
        tabRows.slice(1).map(({name, level}) => [name, level]),
        [['Долина', 2], ['<b>Берег</b>', 2], ['Королевство', 2], ['Графство', 3], ['Удел', 4], ['Соседи', 2]], // prettier-ignore
      ),
      tabRows,
    );
    check(
      'what is only found by its place says so',
      same(
        tabRows.filter(({badge}) => badge === 'по расположению').map(({name}) => name),
        ['Графство', 'Удел'],
      ),
      tabRows,
    );
    await page.click('#placeList .areadetach');
    await settle(page);
    check('the panel is open', await page.isVisible('#areas'));
    const focus = () =>
      page.evaluate(() => document.activeElement.closest('.areasurface')?.id || '');
    check('and has the focus', (await focus()) === 'areasPanelList', await focus());
    check('with the same rows', same(await names(page, 'panel'), await names(page)));
    await row(page, 'Графство', 'panel').locator('.treeturn').click();
    await pick(page, 'Соседи', 'panel');
    check(
      'a closed branch and a choice are the same in both',
      same(await rowsOf(page, 'panel'), await rowsOf(page)) &&
        !(await names(page)).includes('Удел') &&
        same(await selected(page), ['Соседи']),
      await rowsOf(page),
    );
    await shot(page, 'areas-panel');
    await page.click('#areasPanelList .areaexpand');
    await settle(page);
    check('the large window is open', await page.isVisible('#areaModal'));
    check('and it has the same rows', same(await names(page, 'manager'), await names(page)));
    await page.selectOption('#areaManager .areachoice:nth-child(2) select', 'name');
    await page.fill('#areaManager input[type=search]', 'граф');
    await settle(page);
    const found = await names(page, 'manager');
    check(
      'a search keeps what holds the found one',
      same(found, [world, 'Королевство', 'Графство']),
      found,
    );
    await shot(page, 'areas-manager');
    await press(page, 'Escape');
    check('Esc closes only the window', !(await page.isVisible('#areaModal')));
    check(
      'the search and the order are the same in all of them',
      same(await names(page), found) &&
        same(await names(page, 'panel'), found) &&
        (await page.inputValue('#areasPanelList .areachoice:nth-child(2) select')) === 'name',
    );
    await page.fill('#areasPanelList input[type=search]', '');
    await page.selectOption('#placeList .areachoice:nth-child(1) select', 'kinds');
    await settle(page);
    const kinds = await names(page, 'panel');
    check('another hierarchy reaches the panel', kinds.includes('Умеренный пояс'), kinds);
    await page.selectOption('#placeList .areachoice:nth-child(1) select', 'places');
    await page.click('#areas [data-panel-close]');
    await settle(page);
    check('the tab works without the panel', (await names(page)).includes('Королевство'));
    check(
      'the choice is still there',
      same(await selected(page), ['Соседи']),
      await selected(page),
    );
    check('nothing of the maps has changed', same(await dataOf(page), before));
    check('and there is no step', (await read.undoN(page)) === 0);
  }

  /** Journey 08: into a region and back; the camera, the tool, the selection and the line of the world wait for it. */
  async function navigate() {
    const page = await openAreas();
    const before = await dataOf(page);
    const world = (await state(page)).name;
    await pick(page, 'Соседи');
    await page.mouse.move(...(await read.screenOf(page, 250, 250)));
    await page.mouse.wheel(0, -400);
    await settle(page);
    await ui.runCommand(page, 'road');
    await clickPlace(page, 230, 230);
    await clickPlace(page, 250, 240);
    const seen = await camera(page);
    const drawn = await dataOf(page);
    await pick(page, 'Долина');
    check('one click opens nothing', (await state(page)).kind === 'world');
    check('moves nothing', isNear(seen, await camera(page)), [seen, await camera(page)]);
    check('and leaves the line', await page.isVisible('#lineActions'));
    check('the row is chosen', same(await selected(page), ['Долина']), await selected(page));
    check('the bar names it', same(await crumbs(page), [world, 'Долина']), await crumbs(page));
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    check('«Открыть» does', (await state(page)).name === 'Долина', await state(page));
    const facts = await page.innerText('.crumbfacts');
    check('the bar tells the size and the cell', /18 км · 35 м на клетку/.test(facts), facts);
    check('without the line of the world', !(await page.isVisible('#lineActions')));
    check('Луг is in the tree', (await names(page)).includes('Луг'), await names(page));
    await ui.runCommand(page, 'select');
    await pick(page, 'Луг');
    check('three steps in the bar', same(await crumbs(page), [world, 'Долина', 'Луг']));
    await shot(page, 'areas-region');
    await page.mouse.move(...(await read.screenOf(page, 200, 200)));
    await page.mouse.wheel(0, -600);
    await settle(page);
    const inRegion = await camera(page);
    await page.click('[data-crumb="region"]');
    await settle(page);
    check('up to the region', same(await crumbs(page), [world, 'Долина']), await crumbs(page));
    check('shows all of it', !isNear(inRegion, await camera(page)));
    await page.click('[data-crumb="world"]');
    await settle(page);
    check('up to the world', (await state(page)).kind === 'world');
    check('with its camera', isNear(seen, await camera(page)), [seen, await camera(page)]);
    check('its line is offered', await page.isVisible('#draftGoOn'));
    check('its tool is in hand', /Дорога/.test(await page.innerText('#statusTool')));
    await shot(page, 'areas-back');
    await page.click('.crumbback');
    await settle(page);
    check('«Назад» goes to the region', (await state(page)).name === 'Долина');
    await press(page, 'Control+k');
    await page.keyboard.type('Назад к прежней карте');
    await shot(page, 'areas-search');
    await press(page, 'Enter');
    check('the command goes back again', (await state(page)).kind === 'world');
    check('no map has changed', same(await dataOf(page), drawn) && same(drawn, before));
    check('no step', (await read.undoN(page)) === 0);
  }

  /** Every map gives back what was selected in it, and the sketch of the world stays a way through. */
  async function memory() {
    const page = await openAreas();
    await pick(page, 'Графство');
    await row(page, 'Соседи')
      .locator('.treename')
      .click({modifiers: ['Control']});
    await settle(page);
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    check(
      'nothing is selected in the region',
      same(await selected(page), []),
      await selected(page),
    );
    await pick(page, 'Луг');
    await page.click('#backWorld');
    await settle(page);
    check(
      'two areas are selected in the world again',
      same((await selected(page)).sort(), ['Графство', 'Соседи']),
      await selected(page),
    );
    const before = await dataOf(page);
    await ui.openSpace(page, 'sketch');
    await settle(page);
    await ui.openSpace(page, 'map');
    await settle(page);
    check('the sketch has changed nothing', same(await dataOf(page), before));
    check('no step', (await read.undoN(page)) === 0);
    await page.click('.crumbback');
    await settle(page);
    check('the area of the region is selected again', same(await selected(page), ['Луг']));
    await page.click('#modesBtn');
    const sketch = page.locator('#menuPopover [data-command="sketch"]');
    check('no sketch in a region', (await sketch.getAttribute('aria-disabled')) === 'true');
    const reason = await sketch.getAttribute('title');
    check('with the reason', /Эскиз рисуют для всего мира/.test(reason), reason);
    await press(page, 'Escape');
  }

  /** A press on the pale world outside the open region is refused with the reason, whatever is in hand. */
  async function checkOutside(page, tools) {
    for (const tool of tools) {
      await ui.runCommand(page, tool);
      if (await page.isVisible('#blocked')) await page.click('#blockedClose');
      await clickPlace(page, -25, 200);
      check(
        `${tool}: a press outside is refused`,
        /За границей региона/.test(await note(page)),
        await note(page),
      );
    }
  }
  /** The world round an open region: pale, with a border, and not to be edited from there. */
  async function around() {
    const page = await openAreas();
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    const button = page.locator('.crumbaround');
    check('off at first', (await button.getAttribute('aria-pressed')) === 'false');
    const closed = (await page.screenshot()).toString('base64');
    await button.click();
    await settle(page);
    check('on', (await button.getAttribute('aria-pressed')) === 'true');
    const opened = (await page.screenshot()).toString('base64');
    const change = await differenceOf(page, [closed, opened]);
    check('the world is seen', change > 0.05, change);
    await shot(page, 'areas-around');
    const before = await dataOf(page);
    await checkOutside(page, ['poi', 'road', 'erase']);
    check('nothing has been edited', same(await dataOf(page), before));
    check('no step', (await read.undoN(page)) === 0, await read.undoN(page));
    check('nor a line', !(await page.isVisible('#lineActions')));
    await ui.runCommand(page, 'select');
    await clickPlace(page, -25, 200);
    check('nothing outside is selected', same(await selected(page), []), await selected(page));
    await page.click('.crumbaround');
    await settle(page);
    check('off again', (await button.getAttribute('aria-pressed')) === 'false');
    await page.click('#backWorld');
    await settle(page);
    check('the world has no such button', !(await button.isVisible()));
  }

  /** The same with the brushes: a part of its own, because a mistake here would work on the ground. */
  async function aroundGround() {
    const page = await openAreas();
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    await page.click('.crumbaround');
    const before = await dataOf(page);
    await checkOutside(page, ['raise', 'biome']);
    check('the ground: nothing has been edited', same(await dataOf(page), before));
    check('the ground: no step', (await read.undoN(page)) === 0, await read.undoN(page));
  }

  /** From the map into the tree, and what the world tells about its regions. */
  async function context() {
    const page = await openAreas();
    await closeStructure(page);
    const menuAt = async (x, y, label) => {
      const place = await read.screenOf(page, x, y);
      await page.mouse.click(...place, {button: 'right'});
      await ui.chooseItem(page, label);
      await settle(page);
    };
    await menuAt(430, 130, 'Показать в «Структуре»');
    check('an area opens the tab', await page.isVisible('#placeList'));
    check('on its row', same(await selected(page), ['Соседи']), await selected(page));
    await closeStructure(page);
    await clickPlace(page, 330, 396);
    check('a click on the frame opens nothing', (await state(page)).kind === 'world');
    check('and offers «Открыть»', await page.isVisible('.crumbopen'), await crumbs(page));
    await shot(page, 'areas-frame');
    await menuAt(370, 370, 'Показать регион в «Структуре»');
    check(
      'the region is chosen',
      same(await selected(page), ['<b>Берег</b>']),
      await selected(page),
    );
    await page.click('.crumbopen');
    await settle(page);
    check('the region is open', (await state(page)).name === '<b>Берег</b>');
    check('the name is text in the bar', (await crumbs(page)).includes('<b>Берег</b>'));
  }

  /** The rows with the keyboard alone, and what a region can do. */
  async function keyboard() {
    const page = await openAreas();
    const world = (await state(page)).name;
    await page.focus('#placeList .arealist');
    const current = async () => (await rowsOf(page)).find(({isCurrent}) => isCurrent)?.name;
    await press(page, 'Home');
    check('Home', (await current()) === world, await current());
    await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown');
    check('three down', (await current()) === 'Королевство', await current());
    check('arrows choose nothing', same(await selected(page), []));
    await press(page, 'ArrowLeft');
    check('left closes', !(await names(page)).includes('Графство'));
    await press(page, 'ArrowRight', 'ArrowRight');
    check('right opens and goes in', (await current()) === 'Графство', await current());
    await press(page, ' ');
    check('Space chooses', same(await selected(page), ['Графство']), await selected(page));
    const seen = await camera(page);
    await press(page, 'Enter');
    check('Enter goes there', !isNear(seen, await camera(page)));
    await press(page, 'Home', 'ArrowDown', 'Enter');
    check('to the frame of a region too, on the same map', (await state(page)).kind === 'world');
    await press(page, 'Shift+F10');
    check('the menu of the row', await page.isVisible('#menuPopover'));
    await ui.chooseItem(page, 'Не выгружать в игру');
    await settle(page);
    check('the row says it', await row(page, 'Долина').locator('.treesigns svg').isVisible());
    const inList = () =>
      page.evaluate(() => document.activeElement.matches('#placeList .arealist'));
    check('the focus is in the tree again', await inList());
    await press(page, 'Control+Enter');
    check('Ctrl+Enter opens', (await state(page)).name === 'Долина');
    check('and the focus stays', await inList());
    await press(page, 'Home', 'Control+Enter');
    check('and the world the same way', (await state(page)).kind === 'world');
    await menuOf(page, 'Долина', 'Удалить регион');
    check('a deleted region leaves the tree', !(await names(page)).includes('Долина'));
    await page.click('#placeList [data-back]');
    await settle(page);
    check('and comes back to its place', (await names(page))[1] === 'Долина', await names(page));
    check('a name is text', (await names(page)).includes('<b>Берег</b>'));
  }

  /** Holes and hollows count, crossing and equal outlines hold nothing. */
  async function nesting() {
    const hollow = [[150, 100], [300, 100], [300, 250], [250, 250], [250, 150], [200, 150], [200, 250], [150, 250]]; // prettier-ignore
    const page = await openAreas({
      regions: [],
      zones: [
        {type: 'custom', name: 'Подкова', pts: hollow},
        zone('Между', 215, 180, 20),
        zone('В дуге', 160, 200, 20),
        zone('Через край', 190, 200, 20),
        zone('Кольцо', 350, 100, 100, {holes: [square(370, 120, 60)]}),
        zone('В дыре', 385, 135, 20),
        zone('На кольце', 352, 105, 12),
        zone('Равная А', 350, 300, 50),
        zone('Равная Б', 350, 300, 50),
        zone('У края', 350, 300, 20),
      ],
    });
    const levels = Object.fromEntries((await rowsOf(page)).map(({name, level}) => [name, level]));
    check('outside a hollow', levels['Между'] === 2, levels);
    check('inside the arm', levels['В дуге'] === 3, levels);
    check('across the edge', levels['Через край'] === 2, levels);
    check('in a hole', levels['В дыре'] === 2, levels);
    check('on the ring', levels['На кольце'] === 3, levels);
    check('equal ones side by side', levels['Равная А'] === 2 && levels['Равная Б'] === 2, levels);
    check('along the edge is inside', levels['У края'] === 3, levels);
    await shot(page, 'areas-nesting');
  }

  /** Opening, docking and closing the panel: the keys go on in the tree, and a layout without the panel is read. */
  async function places() {
    const layout = JSON.stringify({layout: {panels: {structure: {isOpen: true, width: 320}}}});
    const page = await openAreas({stored: {layout}});
    const width = (await page.locator('#structure').boundingBox()).width;
    check('the old layout is used', Math.abs(width - 320) < 2, width);
    check('without the panel of areas', !(await page.isVisible('#areas')));
    const focus = () =>
      page.evaluate(() => document.activeElement.closest('.areasurface')?.id || '');
    await page.focus('#placeList .areadetach');
    await press(page, 'Enter');
    check('the panel takes the keys', (await focus()) === 'areasPanelList', await focus());
    await press(page, 'Home', 'ArrowDown', ' ');
    check('which choose in it', same(await selected(page, 'panel'), ['Долина']));
    await page.focus('#areas [data-panel-menu]');
    await press(page, 'Enter');
    await ui.chooseItem(page, 'Справа');
    await settle(page);
    const box = await page.locator('#areas').boundingBox();
    check('docked at the right', box.x + box.width > 1360, box);
    const button = () => page.evaluate(() => document.activeElement.closest('#areas')?.id || '');
    check('the focus stays in the panel', (await button()) === 'areas', await button());
    check('and so does the choice', same(await selected(page, 'panel'), ['Долина']));
    await shot(page, 'areas-docked');
    await page.focus('#areas [data-panel-close]');
    await press(page, 'Enter');
    check('closed', !(await page.isVisible('#areas')));
    check('the tree of the tab has the keys', (await focus()) === 'placeList', await focus());
    await page.focus('#placeList .areaexpand');
    await press(page, 'Enter');
    check('the window has them', (await focus()) === 'areaManager', await focus());
    await press(page, 'Escape');
    const back = await page.evaluate(() => document.activeElement.closest('#places')?.id || '');
    check('closed, they are in the tab again', back === 'places', back);
  }

  /** A running task and a view that is only looked at: maps can be looked at, not changed or left. */
  async function guarded() {
    const page = await openAreas();
    const before = await dataOf(page);
    await page.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    await settle(page);
    await pick(page, 'Соседи');
    check('a row is still chosen', same(await selected(page), ['Соседи']), await selected(page));
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    check('no map is opened', (await state(page)).kind === 'world');
    check('and it is said', /до её конца/.test(await note(page)), await note(page));
    await shot(page, 'areas-task');
    await page.evaluate(() => window.fixture.end());
    await settle(page);
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
    await row(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    check('afterwards it opens', (await state(page)).name === 'Долина');
    check('nothing has changed', same(await dataOf(page), before));
  }

  /** Both views: each has its own tool and camera in each map, and the lock of a view goes along. */
  async function views() {
    const page = await openAreas();
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await ui.openPlaces(page);
    await ui.runCommand(page, 'road');
    await page.locator('[data-pane-bar="scene"] b').click();
    await settle(page);
    const pane = await page.locator('#sceneBody').boundingBox();
    await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height / 2);
    await page.mouse.wheel(0, -500);
    await page.waitForTimeout(500);
    const spot = () => page.evaluate(() => window.__kartograf.project3D(250, 250).slice(0, 2));
    const seen = await spot();
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await row(page, 'Долина').locator('.areaopen').click();
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await settle(page);
    check('the region is in both views', (await state(page)).name === 'Долина');
    const isLocked = () => page.getAttribute('[data-pane-bar="map"] [data-pane-lock]', 'aria-pressed'); // prettier-ignore
    check('the view is still locked', (await isLocked()) === 'true', await isLocked());
    await shot(page, 'areas-pair');
    await page.click('.crumbback');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.waitForTimeout(800);
    const now = await spot();
    check('back in the world', (await state(page)).kind === 'world');
    check('with the 3D camera', isNear(seen.map((v) => v / 3), now.map((v) => v / 3)), [seen, now]); // prettier-ignore
    await page.locator('[data-pane-bar="map"] b').click();
    await settle(page);
    check('and the tool of the 2D view', /Дорога/.test(await page.innerText('#statusTool')));
    check('no step', (await read.undoN(page)) === 0);
  }

  await run({
    ...{tabs, navigate, memory, around, aroundGround, context, keyboard, nesting},
    ...{places, guarded, views},
  });
})();
