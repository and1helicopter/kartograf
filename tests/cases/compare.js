// Ways of looking at the map that change nothing in it: the pictures of analysis with their keys, overlays and their
// combinations, and the comparison with an earlier map.
// The ground is the one of the example; nothing is painted, generated or exported. Storage is simulated.
const {startSession, settle} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, differenceOf, OBJECTS} = require('../structure-steps');
const {looksSteps, TILE, UNITS, KINDS} = require('../looks-steps');
const {compareChecks} = require('../compare-checks');
const {compareGroundChecks} = require('../compare-ground-checks');

const LAPTOP = {size: [1366, 768], deviceScaleFactor: 1};
const LOOK_OVERLAYS = ['slopeOn 20 %', 'warmOn 55 %']; // of the combination that the case keeps
/** Names of 40 and of 60 characters, the longest allowed, and one that cannot be broken. */
const LONG_NAMES = [
  'Склоны и тепло в горах у северного берег',
  'Склоны, тепло и влага в горах у северного берега и у Вестхол',
  'СклоныТеплоИВлагаВГорахУСеверногоБерегаИБлизВестхольмаУМорск',
];
const SEEN = 0.02; // the share of pixels that differ when another picture is shown

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {open, eye, isOn, chooseForLayer, aloneNote, lookAtScene} = structureSteps(session);
  const {openLooks, choose, chosen, keysOf, note, mapState, scene3d} = looksSteps();
  const {addOverlay, overlays, overlayRow, setOpacity, answerName, look, chooseForLook} =
    looksSteps();
  const {pressLookMenu} = looksSteps();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const picture = async (page, selector) =>
    (await page.locator(selector).screenshot()).toString('base64');

  const earlier = compareChecks(session);
  const {fineGround, besidePath} = compareGroundChecks(session);

  /* ---------- analysis: the pictures, their keys and reasons ---------- */

  async function keys(page) {
    for (const [id, unit] of Object.entries(UNITS)) {
      await choose(page, id);
      const [key] = await keysOf(page);
      check(`${id}: chosen`, same(await chosen(page), [id]), await chosen(page));
      check(`${id}: the key names the unit`, unit.test(key?.unit), key);
      check(`${id}: the key has classes`, key?.rows.length > 0, key?.rows);
      await shot(page, `analysis_${id}`);
    }
    for (const id of KINDS) {
      await choose(page, id);
      const [key] = await keysOf(page);
      check(`${id}: the key names the kinds`, key?.rows.length > 0, key);
      await shot(page, `analysis_${id}`);
    }
    const [technical] = await keysOf(page);
    check('the technical key tells the cell and the heights', technical.facts.length === 3);
  }

  async function reasons(page) {
    await choose(page, 'slope');
    for (const [id, reason] of [
      ['geology', /нет данных о породах/],
      ['underground', /нет пещер/],
    ]) {
      await choose(page, id);
      check(`${id}: says why`, reason.test(await note(page)), await note(page));
      check(`${id}: the picture stays`, same(await chosen(page), ['slope']));
      const choice = page.locator(`${TILE(id)} .lookchoice`);
      check(`${id}: looks unavailable`, (await choice.getAttribute('aria-disabled')) === 'true');
      check(`${id}: the hint has the reason`, reason.test(await choice.getAttribute('title')));
    }
    await page.click('#blockedClose');
  }

  async function caves(page) {
    await page.evaluate(() => {
      const points = [
        {x: 300, y: 300, depth: 40},
        {x: 420, y: 380, depth: 200},
        {x: 520, y: 360, depth: 500},
      ];
      window.__kartograf.world().caves.push({name: 'Ход', radius: 30, points});
    });
    await choose(page, 'slope');
    await choose(page, 'underground');
    const [key] = await keysOf(page);
    check('caves: shown when the map has them', same(await chosen(page), ['underground']));
    check('caves: the key is in metres', /метров/.test(key?.unit), key);
    await shot(page, 'analysis_underground');
  }

  async function pins(page) {
    await page.hover(TILE('warmth'));
    await page.click(`${TILE('warmth')} .lookpin`);
    const pin = page.locator('#toolList .pins [data-command="look:warmth"]');
    check('a tile pins its command', await pin.isVisible());
    const pressed = await page.getAttribute(`${TILE('warmth')} .lookpin`, 'aria-pressed');
    check('the tile shows the pin', pressed === 'true');
    await pin.click();
    await settle(page);
    check('the pin shows the picture', same(await chosen(page), ['warmth']));
    check('and is pressed', (await pin.getAttribute('aria-pressed')) === 'true');
    await ui.setMapMode(page, 'biome');
    check('the old command and the tile are one choice', same(await chosen(page), ['biome']));
    check('the biomes have a key', (await keysOf(page))[0]?.title === 'Биомы');
  }

  async function keyboard(page) {
    await page.focus(`${TILE('biome')} .lookchoice`);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await settle(page);
    check('the arrows go along the tiles', same(await chosen(page), ['slope']));
    await page.keyboard.press('Control+k');
    await page.fill('#searchInput', 'уклоны');
    await page.waitForTimeout(200);
    const found = await page.textContent('#searchList');
    check('the search finds an analysis', found.includes('Уклоны'), found.slice(0, 200));
    await page.keyboard.press('Escape');
  }

  /* ---------- overlays, combinations and what a tool shows ---------- */

  async function overlaysOnMap(page) {
    await choose(page, 'map');
    const plain = await picture(page, '#view');
    await addOverlay(page, 'Уклоны');
    await addOverlay(page, 'Температура воздуха');
    const two = ['warmOn 55 %', 'slopeOn 55 %'];
    check('a new overlay lies on top', same(await overlays(page), two), await overlays(page));
    const titles = (await keysOf(page)).map(({title}) => title);
    check('each has its key', same(titles, ['Температура воздуха', 'Уклоны']), titles);
    const first = await picture(page, '#view');
    check('they colour the map', (await differenceOf(page, [plain, first])) > SEEN);
    await overlayRow(page, 'warmOn').getByRole('button', {name: 'Ниже'}).click();
    await settle(page);
    check('the order changes', same(await overlays(page), ['slopeOn 55 %', 'warmOn 55 %']));
    const second = await picture(page, '#view');
    check('and is seen', second !== first);
    await setOpacity(page, 'slopeOn', 20);
    check('the opacity changes', (await overlays(page))[0] === 'slopeOn 20 %');
    check('and is seen too', (await picture(page, '#view')) !== second);
    await shot(page, 'overlays');
  }

  async function combinations(page) {
    await chooseForLayer(page, 'zonesOn', 'Приглушить на 2D-карте');
    await page.click('#lookSave');
    await answerName(page, '<b>Склоны</b>');
    const own = look(page, '<b>Склоны</b>');
    check('a name is shown as text', await own.isVisible());
    check('the new one is what is shown', (await own.getAttribute('aria-pressed')) === 'true');
    await overlayRow(page, 'slopeOn').getByRole('button', {name: 'Убрать'}).click();
    await chooseForLayer(page, 'zonesOn', 'Приглушить на 2D-карте');
    await choose(page, 'biome');
    check('another view of the map', (await own.getAttribute('aria-pressed')) === 'false');
    await chooseForLayer(page, 'roadsOn', 'Показать только этот слой');
    await own.click();
    await settle(page);
    check('recalled: overlays', same(await overlays(page), LOOK_OVERLAYS), await overlays(page));
    check('recalled: the picture', same(await chosen(page), ['map']), await chosen(page));
    const dimmed = await page.getAttribute('#mapOpts [data-layer="zonesOn"]', 'class');
    check('recalled: a pale layer', dimmed.includes('dimmed'), dimmed);
    check('recalled: also in an isolation', await isOn(page, 'zonesOn'));
    check('which stays until it is ended', !!(await aloneNote(page)));
    await page.click('#mapNotes .alonenote .btn');
    await settle(page);
    check('then the combination is complete', (await own.getAttribute('aria-pressed')) === 'true');
    await chooseForLook(page, 'Склоны', 'Переименовать');
    await answerName(page, 'Склоны и тепло');
    check('renamed', await look(page, 'Склоны и тепло').isVisible());
  }

  /** Every action of a combination with the mouse and from the keys, whatever its name is. */
  async function longNames(page) {
    for (const name of LONG_NAMES) {
      await page.click('#lookSave');
      await answerName(page, name);
      const title = `${name.length}${name.includes(' ') ? '' : ' in one word'}`;
      const shown = await look(page, name).getAttribute('title');
      check(`${title}: the whole name is kept and told`, shown === name, shown);
      const place = await pressLookMenu(page, name);
      const isReached = place.isIn && place.isOnTop && !place.isScrolled;
      check(`${title}: the menu is in the panel`, isReached, place);
      const isOpen = await page.isVisible('#menuPopover');
      check(`${title}: a press opens it`, isOpen);
      if (!isOpen) continue;
      await ui.chooseItem(page, 'Переименовать');
      const other = `Б${name.slice(1)}`;
      await answerName(page, other);
      check(`${title}: renamed`, await look(page, other).isVisible());
      await choose(page, 'slope');
      const isSame = () => look(page, other).getAttribute('aria-pressed');
      check(`${title}: another picture is another view`, (await isSame()) === 'false');
      await pressLookMenu(page, other);
      await ui.chooseItem(page, 'Заменить нынешним показом');
      await settle(page);
      check(`${title}: replaced`, (await isSame()) === 'true');
      await choose(page, 'map');
      await look(page, other).focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await settle(page);
      check(`${title}: the keys open it`, await page.isVisible('#menuPopover'));
      await page.keyboard.press('Escape');
      await pressLookMenu(page, other);
      await ui.chooseItem(page, 'Удалить');
      await page.click('#askGo');
      await settle(page);
      check(`${title}: deleted`, (await look(page, other).count()) === 0);
    }
  }

  async function toolLayers(page) {
    await eye(page, 'roadsOn').uncheck();
    await eye(page, 'waterOn').uncheck();
    await ui.pickTool(page, 'road');
    const roads = page.locator('#mapOpts [data-layer="roadsOn"] .layermark');
    check('a tool shows its layer', await roads.isVisible());
    check('the list follows the tool', (await page.inputValue('#revealTool')) === 'road');
    const full = await picture(page, '#view');
    await page.selectOption('#revealHidden', 'pale');
    await settle(page);
    check('pale is another picture', (await picture(page, '#view')) !== full);
    await page.selectOption('#revealHidden', 'edit');
    await settle(page);
    check('hidden until the first edit', !(await roads.isVisible()));
    await page.click('#revealAdd');
    await ui.chooseItem(page, 'Ровные места');
    await settle(page);
    const keys = (await keysOf(page)).map(({title}) => title);
    check('the tool brings an overlay', keys.includes('Ровные места'), keys);
    check('which is no choice of the person', !(await isOn(page, 'flatOn')));
    await shot(page, 'tool_layers');
    await ui.pickTool(page, 'select');
    await settle(page);
    const after = (await keysOf(page)).map(({title}) => title);
    check('and takes it away', !after.includes('Ровные места'), after);
    await ui.pickTool(page, 'river');
    const pale = page.locator('#revealHidden [value="pale"]');
    check('water cannot be pale', await pale.isDisabled());
    check('and it says why', await page.isVisible('#revealNote'));
    await page.selectOption('#revealTool', 'road');
    await page.click('#revealReset');
    await settle(page);
    check('back to usual', (await page.inputValue('#revealHidden')) === 'show');
    await ui.pickTool(page, 'select');
    await eye(page, 'roadsOn').check();
    await eye(page, 'waterOn').check();
  }

  async function overlaysInScene(page) {
    await page.click('#view3d', {position: {x: 120, y: 60}});
    await settle(page);
    check('3D has overlays of its own', (await overlays(page)).length === 0);
    await addOverlay(page, 'Уклоны');
    check('the natural look says that it has none', await page.isVisible('#overlayHidden'));
    await page.click('#overlayShow');
    await scene3d(page);
    check('coloured like the map it has', !(await page.isVisible('#overlayHidden')));
    const plain = await picture(page, '#view3d');
    await look(page, 'Склоны и тепло').click();
    await scene3d(page);
    check('a combination in 3D', same(await overlays(page), LOOK_OVERLAYS), await overlays(page));
    const share = await differenceOf(page, [plain, await picture(page, '#view3d')]);
    check('it is seen on the ground', share > SEEN, share);
    await shot(page, 'overlays_pair');
    await chooseForLayer(page, 'roadsOn', 'Скрыть в 3D');
    await page.click('#view', {position: {x: 300, y: 300}});
    await settle(page);
    check('the 2D map keeps its own', await isOn(page, 'roadsOn'));
    await page.click('#view3d', {position: {x: 120, y: 60}});
    await choose(page, 'natural');
    await scene3d(page);
  }

  async function fading(page) {
    const {x, y} = OBJECTS.pois[0];
    const solid = await lookAtScene(page, x, y);
    await chooseForLayer(page, 'namesOn', 'Приглушить в 3D');
    await page.waitForTimeout(400);
    const pale = await lookAtScene(page, x, y);
    check('pale names in 3D', pale !== solid);
    await chooseForLayer(page, 'namesOn', 'Видеть сквозь рельеф в 3D');
    await chooseForLayer(page, 'natureOn', 'Видеть сквозь рельеф в 3D');
    await page.waitForTimeout(400);
    await shot(page, 'see_through');
    await page.locator('#mapOpts [data-layer="plotsOn"] .layermenu').click();
    const item = page.locator('#menuPopover .menuitem', {hasText: 'Видеть сквозь рельеф'});
    const reason = await item.getAttribute('title');
    check('a painted layer says why not', /лежит на земле/.test(reason), reason);
    await page.keyboard.press('Escape');
  }

  async function bothViews(page) {
    await choose(page, 'slope');
    await page.click('#vPair');
    await scene3d(page);
    await page.click('#view3d', {position: {x: 120, y: 60}});
    await settle(page);
    check(
      'the panel speaks about the 3D view',
      (await page.textContent('#looksView')) === '3D-карта',
    );
    check('3D keeps its own picture', same(await chosen(page), ['natural']), await chosen(page));
    const natural = await picture(page, '#view3d');
    await choose(page, 'moisture');
    await scene3d(page);
    check('the picture is chosen in 3D', same(await chosen(page), ['moisture']));
    check('3D has its key', (await keysOf(page, 'scene'))[0]?.title === 'Влажность');
    check('the 2D map keeps its picture', (await keysOf(page))[0]?.title === 'Уклоны');
    const share = await differenceOf(page, [natural, await picture(page, '#view3d')]);
    check('the ground of 3D is another one', share > SEEN, share);
    await shot(page, 'analysis_pair');
    await choose(page, 'natural');
    await scene3d(page);
    check('3D comes back to the natural look', same(await chosen(page), ['natural']));
  }

  /** The steps of undo, and whether there is nothing to do again. */
  const steps = (page) =>
    page.evaluate(() => [window.__kartograf.undoN(), document.getElementById('redoBtn').disabled]);

  async function analysis() {
    const page = await open(LAPTOP);
    await putObjects(page, OBJECTS);
    await openLooks(page);
    check('the panel opens from «Отображение»', await page.isVisible('#looks'));
    check('the usual picture is chosen', same(await chosen(page), ['map']), await chosen(page));
    const before = await mapState(page);
    await keys(page);
    await reasons(page);
    await pins(page);
    await keyboard(page);
    check('looking is no edit', (await mapState(page)) === before, await mapState(page));
    await ui.openLayers(page);
    await overlaysOnMap(page);
    await combinations(page);
    await longNames(page);
    await toolLayers(page);
    check('none of it is an edit', same(await steps(page), [0, true]), await steps(page));
    await bothViews(page);
    await overlaysInScene(page);
    await fading(page);
    await page.click('#v2d');
    await caves(page); // last: a 3D view with tunnels takes long to build here
  }

  async function history() {
    await earlier.history();
    await fineGround();
    await besidePath();
  }

  await run({analysis, history});
})();
