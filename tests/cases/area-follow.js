// What follows a choice in the tree of areas, and the border of an open region: the list of objects comes to the chosen
// row, the list of layers to its layer; a double click on the pale world outside finishes no line; the same tree works
// with the 3D view in a window of its own. Regions are copies made for the interface: nothing is cut out or generated.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, addRegions, square, OBJECTS} = require('../structure-steps');

const LISTS = {tab: '#placeList', panel: '#areasPanelList', manager: '#areaManager'};
const LAPTOP = {size: [1366, 768], deviceScaleFactor: 1};
const LAPTOP_125 = {size: [1366, 768], deviceScaleFactor: 1.25};
const COUNT = 40; // areas: many more than the list of objects can show at once
const LATE = `Удел ${COUNT}`; // the last row of its group
const LATE_PLACE = [395, 275]; // inside it
const REGION = {name: 'Долина', rect: {x: 200, y: 200, size: 100}};

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, openTree, openKind, treeRow, selectedRows, clickPlace} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const areaRow = (page, name, place = 'tab') =>
    page.locator(`${LISTS[place]} .arearow`, {has: page.locator(`.treename >> text="${name}"`)});
  const pickArea = async (page, name, place) => {
    await areaRow(page, name, place).locator('.treename').click();
    await settle(page);
  };
  const state = (page) => page.evaluate(() => window.__kartograf.state());
  const built = (page) => page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
  const openRegion = async (page) => {
    await areaRow(page, REGION.name).locator('.areaopen').click();
    await settle(page);
  };
  const openAreas = async ({zones = [], regions = [REGION], pois = [], ...options} = {}) => {
    const page = await open(options);
    await putObjects(page, {zones, pois});
    if (regions.length) await addRegions(page, regions);
    await ui.openPlaces(page);
    await settle(page);
    return page;
  };

  /* ---------- the border of a region ---------- */

  const roads = (page) =>
    page.evaluate(() => window.__kartograf.regions()[0].roads.slice(window.roadsBefore || 0));
  /** A region is a copy of the world with its roads: only the new ones are looked at. */
  const countRoads = (page) =>
    page.evaluate(() => (window.roadsBefore = window.__kartograf.regions()[0].roads.length));
  /** Two presses of a quick hand at one place of the 2D map, in cells. */
  const doubleClick = async (page, x, y) => {
    await page.mouse.dblclick(...(await read.screenOf(page, x, y)), {delay: 30});
    await settle(page);
  };
  /** The line in hand as it is drawn: the pixels round its points. */
  const lookOfLine = async (page) => {
    const [[left, top], [right, bottom]] = [
      await read.screenOf(page, 140, 180),
      await read.screenOf(page, 320, 320),
    ];
    await page.mouse.move(2, 500);
    await settle(page);
    const clip = {x: left, y: top, width: right - left, height: bottom - top};
    return (await page.screenshot({clip})).toString('base64');
  };
  const LINE = [
    [170, 210],
    [290, 290],
  ];
  const OUTSIDE = [-40, 250];
  /** Dragged points and typed ones are the same numbers up to a pixel. */
  const isLine = (road, points) =>
    !!road &&
    road.pts.length === points.length &&
    road.pts.every(([x, y], k) => Math.hypot(x - points[k][0], y - points[k][1]) < 2);

  const openRegionWithLine = async () => {
    const page = await openAreas();
    await openRegion(page);
    await page.click('.crumbaround');
    await ui.closeStructure(page);
    await settle(page);
    await countRoads(page);
    await ui.runCommand(page, 'road');
    for (const place of LINE) await clickPlace(page, ...place);
    return page;
  };

  /** A double click on the world round the region is refused as a whole; every deliberate end of a line works. */
  async function border() {
    const page = await openRegionWithLine();
    const before = {roads: await roads(page), undo: await read.undoN(page)};
    const look = await lookOfLine(page);
    check('no road yet', !before.roads.length && before.undo === 0, before);
    await doubleClick(page, ...OUTSIDE);
    const told = (await page.isVisible('#blocked')) ? await page.innerText('#blockedText') : '';
    check('outside: the reason is told', /За границей региона/.test(told), told);
    check('outside: the roads stay', same(await roads(page), before.roads), await roads(page));
    check('outside: no step', (await read.undoN(page)) === before.undo, await read.undoN(page));
    check('outside: the line is in hand', await page.isVisible('#lineActions'));
    await shot(page, 'follow-border');
    if (told) await page.click('#blockedClose');
    check('outside: with the same points', (await lookOfLine(page)) === look);

    await doubleClick(page, 200, 300);
    const made = await roads(page);
    check('inside: one road', made.length === 1, made);
    check('inside: of its three points', isLine(made[0], [...LINE, [200, 300]]), made[0]?.pts);
    check('inside: one step', (await read.undoN(page)) === 1, await read.undoN(page));
    check('inside: nothing in hand', !(await page.isVisible('#lineActions')));

    // the pointer may stand outside when a line is ended on purpose
    const ways = {
      Enter: () => press(page, 'Enter'),
      'the button': () => page.click('#draftDone'),
      async 'the menu'() {
        const place = await read.screenOf(page, 230, 230);
        await page.mouse.click(...place, {button: 'right'});
        await ui.chooseItem(page, 'Завершить линию');
      },
    };
    let count = 1;
    for (const [name, finish] of Object.entries(ways)) {
      for (const place of LINE) await clickPlace(page, ...place);
      await page.mouse.move(...(await read.screenOf(page, ...OUTSIDE)));
      await finish();
      await settle(page);
      count++;
      const now = await roads(page);
      const isDone = now.length === count && isLine(now.at(-1), LINE);
      check(`${name}: finishes with the same two points`, isDone, now.at(-1)?.pts);
      check(`${name}: one step`, (await read.undoN(page)) === count, await read.undoN(page));
    }
    await page.context().close();
    await borderPixels();
  }

  /** Two quick presses at two places of the page: the browser joins them into a double click. */
  const pressPair = async (page, first, second, between = async () => {}) => {
    for (const [k, place] of [first, second].entries()) {
      await page.mouse.move(...place);
      await page.mouse.down({clickCount: k + 1});
      if (!k) await between();
      await page.mouse.up({clickCount: k + 1});
    }
    await settle(page);
  };

  /** Pairs of presses on the border of the open region, on whole device pixels, with a road in hand. */
  const borderTrials = async (page) => {
    const ratio = LAPTOP_125.deviceScaleFactor;
    const size = await page.evaluate(() => window.__kartograf.N());
    /** The device pixel `away` pixels past the last one inside: 1 is the first outside, 0 and less are inside. */
    const pixelAt = async (edge, away) => {
      const isRight = edge === 'right';
      const place = await read.screenOf(page, ...(isRight ? [size, 250] : [250, size]));
      const snapped = place.map((v) => Math.round(v * ratio) / ratio);
      const axis = isRight ? 0 : 1;
      snapped[axis] = (Math.floor(place[axis] * ratio + 1e-6) + away) / ratio;
      return snapped;
    };
    /** Makes the pair with a line of two points in hand, then ends the line with Enter: what did the pair do? */
    const tryPair = async (first, second, between) => {
      for (const place of LINE) await clickPlace(page, ...place);
      const count = (await roads(page)).length;
      const undo = await read.undoN(page);
      await pressPair(page, first, second, between);
      const isInHand = await page.isVisible('#lineActions');
      const made = (await roads(page)).length - count;
      const steps = (await read.undoN(page)) - undo;
      if (await page.isVisible('#blocked')) await page.click('#blockedClose');
      if (isInHand) await press(page, 'Enter');
      const {pts} = (await roads(page)).at(-1);
      const isWithin = pts.every((point) => point.every((v) => v >= 0 && v < size));
      return {made, steps, isInHand, isWithin, points: pts.length};
    };
    return {pixelAt, tryPair};
  };

  /**
   * The border at 125 %, where `dblclick` has a rounded place and a press has the exact one: the first device pixels
   * outside refuse the pair at any camera, and one press outside never counts for the end of a line.
   */
  async function borderPixels() {
    const page = await openAreas(LAPTOP_125);
    await openRegion(page);
    await page.click('.crumbaround');
    await ui.closeStructure(page);
    await ui.runCommand(page, 'road');
    await countRoads(page);
    // the map goes up: the note about the refusal would stand over its lower border
    await page.mouse.move(700, 500);
    await page.mouse.down({button: 'middle'});
    await page.mouse.move(700, 370, {steps: 4});
    await page.mouse.up({button: 'middle'});
    await settle(page);

    const {pixelAt, tryPair} = await borderTrials(page);
    const kept = (points) => ({made: 0, steps: 0, isInHand: true, isWithin: true, points});
    const expect = (name, got, wanted) => check(name, same(got, wanted), got);

    for (const edge of ['right', 'bottom']) {
      const [outside, inside] = [await pixelAt(edge, 4), await pixelAt(edge, -4)];
      const next = await pixelAt(edge, -5);
      expect(
        `${edge}: outside and inside, one more point`,
        await tryPair(outside, inside),
        kept(3),
      );
      expect(
        `${edge}: inside and outside, one more point`,
        await tryPair(inside, outside),
        kept(3),
      );
      const done = {made: 1, steps: 1, isInHand: false, isWithin: true, points: 3};
      expect(`${edge}: the next pair inside ends the line`, await tryPair(inside, next), done);
      const cancel = () =>
        page.$eval('#view', (view) =>
          view.dispatchEvent(new PointerEvent('pointercancel', {pointerId: 1})),
        );
      const cancelled = await tryPair(inside, next, cancel);
      check(`${edge}: a press taken away ends nothing`, cancelled.isInHand, cancelled);
    }
    for (let camera = 0; camera < 4; camera++) {
      for (const edge of ['right', 'bottom'])
        for (const away of [1, 2]) {
          const place = await pixelAt(edge, away);
          const name = `camera ${camera}, ${edge}, pixel ${away} outside: nothing`;
          expect(name, await tryPair(place, place), kept(2));
        }
      await page.mouse.move(...(await read.screenOf(page, 250, 250)));
      await page.mouse.wheel(0, camera % 2 ? 13 : -17);
      await settle(page);
    }
  }

  /** A line drawn with the button held: what lies outside the border is left out, and it goes on inside. */
  async function dragOut() {
    const page = await openAreas();
    await openRegion(page);
    await page.click('.crumbaround');
    await ui.closeStructure(page);
    await settle(page);
    await countRoads(page);
    await ui.runCommand(page, 'road');
    const at = (x, y) => read.screenOf(page, x, y);
    await page.mouse.move(...(await at(60, 200)));
    await page.mouse.down();
    await page.mouse.move(...(await at(-40, 230)), {steps: 12});
    await page.mouse.move(...(await at(60, 300)), {steps: 12});
    await page.mouse.up();
    await settle(page);
    check('nothing is made by the drag', (await read.undoN(page)) === 0);
    await press(page, 'Enter');
    const [road] = await roads(page);
    const inside = road?.pts.filter(([x]) => x >= 0) || [];
    check('no point outside', !!road && inside.length === road.pts.length, road?.pts);
    const isBothWays = inside.some(([, y]) => y < 225) && inside.some(([, y]) => y > 270);
    check('points before and after', isBothWays, road?.pts);
    check('one step', (await read.undoN(page)) === 1);

    // a drag that starts outside is refused whole and leaves nothing for the next gesture
    await page.mouse.move(...(await at(-40, 230)));
    await page.mouse.down();
    await page.mouse.move(...(await at(60, 300)), {steps: 12});
    await page.mouse.up();
    await settle(page);
    check('from outside: no line in hand', !(await page.isVisible('#lineActions')));
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
    for (const place of LINE) await clickPlace(page, ...place);
    await doubleClick(page, 200, 300);
    const next = (await roads(page)).at(-1);
    check(
      'the next double click ends its own line',
      isLine(next, [...LINE, [200, 300]]),
      next?.pts,
    );
    check('two steps', (await read.undoN(page)) === 2);
  }

  /* ---------- the list of objects follows ---------- */

  const manyAreas = () =>
    Array.from({length: COUNT}, (_, k) => ({
      ...{type: 'custom', name: `Удел ${k + 1}`},
      pts: square(100 + (k % 8) * 40, 100 + Math.floor(k / 8) * 40, 30),
    }));
  /** Where the chosen row stands: it has to lie in the visible part of the list. */
  const placeInList = (page, name) =>
    page.evaluate((wanted) => {
      const list = document.getElementById('treeList');
      const row = [...list.querySelectorAll('.treerow')].find(
        (one) => one.querySelector('.treename').textContent === wanted,
      );
      if (!row || !list.checkVisibility()) return {isThere: !!row, isInside: false};
      const [box, own] = [list.getBoundingClientRect(), row.getBoundingClientRect()];
      const isInside = own.top >= box.top - 1 && own.bottom <= box.bottom + 1 && box.height > 28;
      const isSelected = row.getAttribute('aria-selected') === 'true';
      const at = {list: [box.top, box.bottom], row: [own.top, own.bottom]};
      return {isThere: true, isInside, isSelected, isMain: row.classList.contains('main'), at};
    }, name);
  const checkFollowed = async (page, where, name = LATE) => {
    const place = await placeInList(page, name);
    check(`${where}: the row is in sight`, place.isInside, place);
    check(`${where}: and is the selected one`, !!(place.isSelected && place.isMain), place);
    const rows = await selectedRows(page);
    check(`${where}: alone`, same(rows, [name]), rows);
    check(`${where}: on the card too`, (await page.inputValue('#cardName')) === name);
  };
  const isKindOpen = async (page) =>
    (await treeRow(page, 'Области').getAttribute('aria-expanded')) === 'true';
  const scrollOf = (page) => page.$eval('#treeList', (list) => list.scrollTop);
  const redraw = async (page) => {
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(200);
  };

  /** The tab «Области» first, the tab «Объекты» afterwards. */
  async function fromTab() {
    const page = await openAreas({...LAPTOP, zones: manyAreas(), regions: []});
    await openTree(page);
    check('the group is closed at first', !(await isKindOpen(page)));
    await page.click('#areasTab');
    await pickArea(page, LATE);
    await page.click('#objectsTab');
    await settle(page);
    await checkFollowed(page, 'the tab');
    await shot(page, 'follow-tab');
    await page.$eval('#treeList', (list) => (list.scrollTop = 0));
    await settle(page);
    check('the group is open', await isKindOpen(page));
    check('no step', (await read.undoN(page)) === 0);
  }

  /** How a panel stands: folded it is its title and nothing else. */
  const lookOfPanel = (page, id = 'structure') =>
    page.evaluate((one) => {
      const panel = document.getElementById(one);
      const heights = ['.panelbody', '#mapOpts', '#treeList', '#placeList']
        .map((part) => panel.querySelector(part))
        .map((part) => part?.getBoundingClientRect().height || 0);
      const status = document.getElementById('statusBar').getBoundingClientRect();
      const top = document.elementFromPoint(status.left + 40, status.top + status.height / 2);
      const isStatusFree = !!top?.closest('#statusBar');
      return {height: panel.offsetHeight, heights, isStatusFree};
    }, id);
  const fold = async (page, id = 'structure') => {
    await page.click(`#${id} [data-panel-fold]`);
    await settle(page);
    await page.waitForTimeout(150);
  };
  /** Folds a panel and opens it again: its content gives up the whole place and comes back as it was. */
  const checkFold = async (page, where, id) => {
    const before = await lookOfPanel(page, id);
    const scroll = await scrollOf(page);
    await fold(page, id);
    const folded = await lookOfPanel(page, id);
    const isFolded = folded.height < 60 && folded.heights.every((height) => height === 0);
    check(`${where}: folds to its title`, isFolded, {before, folded});
    check(`${where}: the status bar is free`, folded.isStatusFree);
    const isOnButton = await page.evaluate(() =>
      document.activeElement.matches('[data-panel-fold]'),
    );
    check(`${where}: the focus stays on the button`, isOnButton, await read.focus(page));
    await fold(page, id);
    const after = await lookOfPanel(page, id);
    check(`${where}: opens as it was`, same(after, before), {before, after});
    check(`${where}: with the same scroll`, (await scrollOf(page)) === scroll);
  };

  /** The separate panel and the large window beside the open list; the person's own scroll, filter and focus stay. */
  async function fromPanel() {
    const page = await openAreas({...LAPTOP, zones: manyAreas(), regions: []});
    await page.click('#placeList .areadetach');
    await openTree(page);
    check('the group is closed at first', !(await isKindOpen(page)));
    await pickArea(page, LATE, 'panel');
    await checkFollowed(page, 'the panel');
    const isInPanel = () => page.evaluate(() => !!document.activeElement.closest('#areas'));
    check('the focus stays in the panel', await isInPanel(), await read.focus(page));
    await shot(page, 'follow-panel');

    await page.$eval('#treeList', (list) => (list.scrollTop = 0));
    await redraw(page);
    check('a scroll of the person stays', (await scrollOf(page)) === 0, await scrollOf(page));
    await pickArea(page, 'Удел 30', 'panel');
    await checkFollowed(page, 'the next one', 'Удел 30');
    await treeRow(page, 'Области')
      .scrollIntoViewIfNeeded()
      .catch(() => {});
    await page.$eval('#treeList', (list) => (list.scrollTop = 0));
    await settle(page);
    await treeRow(page, 'Области').click();
    await redraw(page);
    check('a group that the person closes stays closed', !(await isKindOpen(page)));

    await page.fill('#treeFilter', 'Удел 1');
    await pickArea(page, 'Удел 20', 'panel');
    check('the filter stays', (await page.inputValue('#treeFilter')) === 'Удел 1');
    const outside = await page.textContent('#treeOutsideText');
    check('and tells what it hides', /1 выбрано вне фильтра/.test(outside), outside);
    await page.fill('#treeFilter', '');

    await page.click('#areasPanelList .areaexpand');
    await settle(page);
    await pickArea(page, LATE, 'manager');
    await press(page, 'Escape');
    await checkFollowed(page, 'the large window');

    await checkFold(page, 'the panel of areas', 'areas');
    await fold(page);
    await shot(page, 'follow-folded');
    check('the lists are folded', (await lookOfPanel(page)).height < 60, await lookOfPanel(page));
    await pickArea(page, 'Удел 12', 'panel');
    check('folded: the focus stays in the panel', await isInPanel(), await read.focus(page));
    await fold(page);
    await checkFollowed(page, 'chosen while folded', 'Удел 12');
    check('no step', (await read.undoN(page)) === 0);
  }

  const pickLate = async (page, from) => {
    await page.click('#areasTab');
    await pickArea(page, LATE);
    await page.click(`#${from}`);
  };
  /** The marked layer against the visible box of its list, in real pixels. */
  const markedLayer = (page) =>
    page.evaluate(() => {
      const list = document.getElementById('mapOpts').getBoundingClientRect();
      const row = document.querySelector('#mapOpts .layerrow.holds');
      const own = row?.getBoundingClientRect();
      const isInside = !!row && own.top >= list.top - 1 && own.bottom <= list.bottom + 1;
      return {id: row?.dataset.layer, isInside};
    });
  const AREAS_LAYER = {id: 'zonesOn', isInside: true};

  /** «Слои и объекты вместе» is pressed with an area selected already: from «Слои» and from «Области». */
  async function together() {
    for (const [name, options] of [
      ['1366', LAPTOP],
      ['1366 at 1.25', LAPTOP_125],
    ])
      for (const from of ['layersTab', 'areasTab', 'map']) {
        const page = await openAreas({...options, zones: manyAreas(), regions: []});
        // a selection on the map meets only the opening of the lists, one in the tree the whole way
        await page.click(from === 'areasTab' ? '#areasTab' : '#layersTab');
        if (from === 'map') await clickPlace(page, ...LATE_PLACE);
        else await pickLate(page, from);
        await page.click('#togetherBtn');
        await settle(page);
        await page.waitForTimeout(150);
        await checkFollowed(page, `${name}, ${from}`);
        const isShown = await page.isVisible('#mapOpts');
        check(`${name}, ${from}: with the layers above`, isShown);
        const layer = await markedLayer(page);
        check(`${name}, ${from}: and the marked one in sight`, same(layer, AREAS_LAYER), layer);
        await shot(page, `follow-together-${name.replaceAll(' ', '_')}-${from}`);
        await page.setViewportSize({width: 1366, height: 640});
        await page.waitForTimeout(200);
        await checkFollowed(page, `${name}, ${from}, a lower window`);
        const lower = await markedLayer(page);
        check(`${name}, ${from}, a lower window: the layer`, same(lower, AREAS_LAYER), lower);
        await page.context().close();
      }
  }

  /** The button tells what is seen: on «Области» neither list is there, and a press brings both. */
  async function button() {
    const page = await openAreas({...LAPTOP, zones: manyAreas(), regions: []});
    const isPressed = async () =>
      (await page.getAttribute('#togetherBtn', 'aria-pressed')) === 'true';
    const shown = async () => [
      await page.isVisible('#mapOpts'),
      await page.isVisible('#objects'),
      await page.isVisible('#places'),
    ];
    await page.click('#layersTab');
    await page.click('#togetherBtn');
    check(
      'pressed with both lists',
      (await isPressed()) && same(await shown(), [true, true, false]),
    );
    await page.click('#areasTab');
    check('not pressed on «Области»', !(await isPressed()), await shown());
    await page.click('#togetherBtn');
    const now = await shown();
    check('a press brings both', (await isPressed()) && same(now, [true, true, false]), now);
    await page.click('#togetherBtn');
    check('the next one parts them', !(await isPressed()) && (await shown())[2] === false);

    for (const tab of ['layersTab', 'objectsTab', 'areasTab']) {
      await page.click(`#${tab}`);
      await settle(page);
      await checkFold(page, tab);
    }
    await page.click('#togetherBtn');
    await settle(page);
    await checkFold(page, 'both lists');
    await page.click('#structure [data-panel-menu]');
    await ui.chooseItem(page, 'Плавающая');
    await settle(page);
    await checkFold(page, 'floating');
    await page.context().close();
    await pathBesideList();
  }

  const checkPathFree = async (page, where) => {
    for (const button of ['[data-crumb="world"]', '.crumbback', '.crumbaround']) {
      const isFree = await page.locator(button).evaluate((one) => {
        const {left, top, width, height} = one.getBoundingClientRect();
        const ends = [left + 2, left + width - 2];
        return ends.every((x) => one.contains(document.elementFromPoint(x, top + height / 2)));
      });
      check(`${where}: nothing covers ${button}`, isFree);
    }
  };
  /** A narrow window: the lists come over the map for a while, and the path of the open region steps beside them. */
  async function pathBesideList() {
    const page = await openAreas({size: [960, 800], deviceScaleFactor: 1});
    await openRegion(page);
    const spot = await read.screenOf(page, 100, 100);
    check('960: the lists are open', await page.isVisible('#structure'));
    await checkPathFree(page, '960');
    await shot(page, 'follow-path-960');
    const left = () => page.$eval('.crumbs', (path) => path.getBoundingClientRect().left);
    const beside = await left();
    await page.click('#view', {position: {x: 500, y: 600}});
    await page.waitForSelector('#structure', {state: 'hidden'});
    const now = await read.screenOf(page, 100, 100);
    check('960: the map has not moved', same(now, spot), [spot, now]);
    check('960: the path goes back to its place', (await left()) < beside, [beside, await left()]);
  }

  /** The marked layer comes into the short list of layers; the person's own scroll stays. */
  async function layerInView() {
    const page = await openAreas({
      ...{...LAPTOP, regions: []},
      zones: manyAreas(),
      pois: [{type: 'ruins', name: 'Руины А', x: 60, y: 60}],
    });
    await page.click('#layersTab');
    await steps.showEmptyRows(page);
    await page.click('#togetherBtn');
    await settle(page);
    await openKind(page, 'Области');
    const layer = () => markedLayer(page);
    const scroll = (top) => page.$eval('#mapOpts', (list, to) => (list.scrollTop = to), top);
    await scroll(0);
    await page.fill('#treeFilter', 'Удел 7');
    await treeRow(page, 'Удел 7').locator('.treename').click();
    await settle(page);
    check('the layer of areas is in sight', same(await layer(), {id: 'zonesOn', isInside: true}), await layer()); // prettier-ignore
    await shot(page, 'follow-layer');
    await scroll(0);
    await redraw(page);
    check('a scroll of the person stays', (await page.$eval('#mapOpts', (one) => one.scrollTop)) === 0); // prettier-ignore
    await scroll(9999);
    await page.fill('#treeFilter', '');
    await clickPlace(page, 60, 60);
    check('and that of the sign', same(await layer(), {id: 'showStruct', isInside: true}), await layer()); // prettier-ignore

    // the list gets shorter: a layer in sight stays in sight, one the person has scrolled away does not come back
    for (const height of [640, 700, 620]) {
      await page.setViewportSize({width: 1366, height});
      await page.waitForTimeout(200);
      const now = await layer();
      check(`height ${height}: the layer stays in sight`, now.isInside, now);
    }
    await page.setViewportSize({width: 1366, height: 768});
    await clickPlace(page, ...LATE_PLACE);
    check('the layer of an area again', same(await layer(), AREAS_LAYER), await layer());
    await page.locator('#mapOpts').hover();
    await page.mouse.wheel(0, -5000);
    await page.waitForTimeout(200);
    const isAway = !(await layer()).isInside;
    for (const height of [640, 768]) {
      await page.setViewportSize({width: 1366, height});
      await page.waitForTimeout(200);
      const top = await page.$eval('#mapOpts', (one) => one.scrollTop);
      check(`height ${height}: the wheel of the person stays`, isAway && top === 0, {isAway, top});
    }

    // alone the list is long: the button makes it short, and the layer has to stay
    await page.click('#togetherBtn');
    await page.click('#layersTab');
    await clickPlace(page, 60, 60);
    await clickPlace(page, ...LATE_PLACE);
    await page.click('#togetherBtn');
    await settle(page);
    await page.waitForTimeout(150);
    check('the button keeps the layer in sight', same(await layer(), AREAS_LAYER), await layer());
    await page.context().close();
    await layerThroughMoves();
    await layerThroughRows();
  }

  const layerScrollOf = (page) => page.$eval('#mapOpts', (list) => list.scrollTop);
  /** Both lists with an area chosen on the map; the layer of areas stands low among the empty ones. */
  const openLongLists = async (lists = {}) => {
    const page = await openAreas({...LAPTOP, zones: manyAreas(), regions: []});
    await putObjects(page, lists);
    await page.click('#layersTab');
    await steps.showEmptyRows(page);
    await page.click('#togetherBtn');
    await clickPlace(page, ...LATE_PLACE);
    await page.waitForTimeout(150);
    return page;
  };
  /** The wheel of the person takes the marked layer out of sight: up to the top or down to the end. */
  const wheelAway = async (page, step) => {
    await page.locator('#mapOpts').hover();
    await page.mouse.wheel(0, step);
    await page.waitForTimeout(200);
    return !(await markedLayer(page)).isInside;
  };

  /** The panel goes from the side to the stage and back: both lists keep their scroll. */
  async function layerThroughMoves() {
    const page = await openLongLists();
    const move = async (label) => {
      await page.click('#structure [data-panel-menu]');
      await ui.chooseItem(page, label);
      await settle(page);
      await page.waitForTimeout(150);
    };
    check('moving: the list is scrolled at first', (await layerScrollOf(page)) > 0);
    for (const label of ['Плавающая', 'Слева']) {
      await move(label);
      const layer = await markedLayer(page);
      check(`${label}: the layer stays in sight`, same(layer, AREAS_LAYER), layer);
      await checkFollowed(page, label);
    }
    check('moving: scrolled away by the person', await wheelAway(page, 5000));
    for (const label of ['Плавающая', 'Слева']) {
      await move(label);
      const [layer, top] = [await markedLayer(page), await layerScrollOf(page)];
      check(`${label}: the scroll of the person stays`, !layer.isInside && top > 0, {layer, top});
    }
    check('moving: no step', (await read.undoN(page)) === 0);
    await page.context().close();
  }

  /**
   * Empty layers come and go above the marked one, without any change of the size of the list. The button of their menu is
   * the head of the list, so the list always stands at its top then.
   */
  async function layerThroughRows() {
    let page = await openLongLists();
    const treeTop = await scrollOf(page);
    for (const isShown of [false, true, false, true]) {
      await steps.showEmptyRows(page, isShown);
      const layer = await markedLayer(page);
      const name = `empty layers ${isShown ? 'shown' : 'hidden'}`;
      check(`${name}: the marked one stays in sight`, same(layer, AREAS_LAYER), layer);
      check(`${name}: the objects do not move`, (await scrollOf(page)) === treeTop);
      const isOnMenu = await page.evaluate(() => document.activeElement.id === 'layerListMenu');
      check(`${name}: the focus is back on the menu`, isOnMenu, await read.focus(page));
    }
    await page.context().close();
    // with many kinds in a low window the list is longer than its place even without the empty layers
    page = await openLongLists(OBJECTS);
    await page.setViewportSize({width: 1366, height: 640});
    await page.waitForTimeout(200);
    check('rows: scrolled away by the person', await wheelAway(page, -5000));
    for (const isShown of [false, true]) {
      await steps.showEmptyRows(page, isShown);
      await page.waitForTimeout(200);
      const [layer, top] = [await markedLayer(page), await layerScrollOf(page)];
      const name = `empty layers ${isShown ? 'shown' : 'hidden'}`;
      check(`${name}: the wheel of the person stays`, !layer.isInside && top === 0, {layer, top});
    }
    await page.context().close();
  }

  /* ---------- 3D and the search ---------- */

  /** «Окружение» pressed in 3D goes to the 2D map and shows it there, whether it was on before or not. */
  async function fromScene() {
    const page = await openAreas();
    await openRegion(page);
    const isOn = async () => (await page.getAttribute('.crumbaround', 'aria-pressed')) === 'true';
    for (const name of ['off before', 'on before']) {
      await page.click('#v3d');
      await built(page);
      await settle(page);
      check(`${name}: 3D has no surroundings`, !(await isOn()));
      await page.click('.crumbaround');
      await settle(page);
      const {space, isPair} = await page.evaluate(() => window.__kartograf.pairState());
      check(`${name}: the 2D map comes`, space === 'map' && !isPair, space);
      check(`${name}: with the surroundings`, await isOn());
      if (name === 'on before') await shot(page, 'follow-from-scene');
    }
    await page.click('.crumbaround');
    check('on the 2D map it goes off', !(await isOn()));
    await page.context().close();
    await pathInPair();
  }

  /** Two views in a narrow window: less than 200 px of the map are free beside the lists, and the path fits there. */
  async function pathInPair() {
    const page = await openAreas({size: [960, 800], deviceScaleFactor: 1});
    await openRegion(page);
    await page.click('#vPair');
    await built(page);
    await page.mouse.click(420, 700);
    await page.waitForSelector('#structure', {state: 'hidden'});
    const spot = await read.screenOf(page, 100, 100);
    const spot3D = await spotIn3D(page);
    await page.hover('[data-edge-tab="structure"]');
    await page.hover('#structure .panelhead');
    await settle(page);
    await checkPathFree(page, 'pair');
    await shot(page, 'follow-path-pair');
    check('pair: the map has not moved', same(await read.screenOf(page, 100, 100), spot), spot);
    check('pair: the 3D view has not moved', isNear(await spotIn3D(page), spot3D), spot3D);
    await page.click('[data-crumb="world"]');
    check('pair: the path leads to the world', (await state(page)).kind === 'world');
  }

  /** The commands of this part by their English words, with Enter. */
  async function words() {
    const page = await openAreas({lang: 'en'});
    const find = async (text, wanted) => {
      await press(page, 'Control+k');
      await page.keyboard.type(text);
      await settle(page);
      const found = await page.innerText('#searchList');
      check(`«${text}» finds «${wanted}»`, found.includes(wanted), found.slice(0, 200));
      if (text === 'lasso') await shot(page, 'follow-search');
      await press(page, 'Enter');
    };
    await find('lasso', 'Lasso');
    const isLasso = await page.getAttribute('#lassoToggle', 'aria-pressed');
    check('the lasso is on', isLasso === 'true', isLasso);
    await find('own panel', 'Areas in their own panel');
    check('the panel is open', await page.isVisible('#areas'));
    await find('hierarchy', 'Hierarchy');
    check('the large window is open', await page.isVisible('#areaModal'));
    await press(page, 'Escape');
    await openRegion(page);
    await find('surroundings', 'Region surroundings');
    check('the surroundings are on', (await page.getAttribute('.crumbaround', 'aria-pressed')) === 'true'); // prettier-ignore
    await find('previous map', 'Back to the previous map');
    check('the world is open again', (await state(page)).kind === 'world');
    check('no step', (await read.undoN(page)) === 0);

    await ui.closeStructure(page);
    await findLists(page, 'together', 'Layers and objects together');
    await page.context().close();
    const russian = await openAreas();
    await ui.closeStructure(russian);
    await findLists(russian, 'слои и объекты вместе', 'Слои и объекты вместе');
    await russian.context().close();
    await listsOutOfSight('ru', 'слои и объекты вместе', 'Слои и объекты вместе');
    await listsOutOfSight('en', 'together', 'Layers and objects together');
  }

  /** The option of both lists is on, and the panel stands behind another tab or slides out although it is folded. */
  async function listsOutOfSight(lang, text, wanted) {
    const labels = {ru: ['Слева', 'Вкладками'], en: ['Left', 'As tabs']}[lang];
    const page = await openAreas({...LAPTOP, lang});
    await page.click('#placeList .areadetach');
    for (const label of labels) {
      await page.click('#areas [data-panel-menu]');
      await ui.chooseItem(page, label);
      await settle(page);
    }
    await page.click('[data-side-tab="structure"]');
    await page.click('#togetherBtn');
    await page.click('[data-side-tab="areas"]');
    await settle(page);
    check(`${lang}: the lists are behind the areas`, !(await page.isVisible('#structure')));
    await findLists(page, text, wanted);
    await page.context().close();

    const sliding = await openAreas({...LAPTOP, lang});
    const height = () => sliding.$eval('#structure', (panel) => panel.offsetHeight);
    await sliding.click('#togetherBtn');
    await fold(sliding);
    await sliding.setViewportSize({width: 960, height: 800});
    await sliding.hover('[data-edge-tab="structure"]');
    await sliding.hover('#structure .panelhead');
    await settle(sliding);
    const {enter, look} = listsCommand(sliding, text, wanted);
    const both = [true, true, 'true'];
    check(`${lang}: the sliding panel shows both lists`, same(await look(), both), await look());
    await enter();
    const parted = await look();
    const isParted = parted[0] !== parted[1] && parted[2] === 'false';
    check(`${lang}: the first press parts them`, isParted, parted);
    await enter();
    check(`${lang}: the second brings them back`, same(await look(), both), await look());
    await sliding.click('#togetherBtn');
    check(`${lang}: the button parts them too`, (await look())[2] === 'false', await look());
    await sliding.setViewportSize({width: 1366, height: 768});
    await sliding.waitForTimeout(200);
    check(`${lang}: at the side the panel is still folded`, (await height()) < 60, await height());
    await sliding.context().close();
  }

  /** The command of both lists by its words in the search, and what the panel shows. */
  const listsCommand = (page, text, wanted) => ({
    async enter() {
      await press(page, 'Control+k');
      await page.keyboard.type(text);
      await settle(page);
      const found = await page.innerText('#searchList');
      check(`«${text}» finds «${wanted}»`, found.includes(wanted), found.slice(0, 200));
      await shot(page, `follow-search-${text === 'together' ? 'en' : 'ru'}`);
      await press(page, 'Enter');
    },
    look: async () => [
      await page.isVisible('#mapOpts'),
      await page.isVisible('#treeList'),
      await page.getAttribute('#togetherBtn', 'aria-pressed'),
    ],
  });
  /** From a panel that is not seen the command brings both lists; pressed again it parts them, as the button does. */
  async function findLists(page, text, wanted) {
    const {enter, look} = listsCommand(page, text, wanted);
    await enter();
    check(
      `«${text}»: both lists are there`,
      same(await look(), [true, true, 'true']),
      await look(),
    );
    await enter();
    const parted = await look();
    const isParted = parted[0] !== parted[1] && parted[2] === 'false';
    check(`«${text}»: once more parts them`, isParted, parted);
  }

  /** The 3D view in a window of its own; `page` keeps the 2D map and the panels. */
  const openWindow = async () => {
    const page = await openAreas({
      pois: [
        {type: 'ruins', name: 'Руины А', x: 250, y: 250},
        {type: 'peak', name: 'Пик А', x: 250, y: 250},
      ],
    });
    await page.click('#vPair');
    await built(page);
    await ui.openPlaces(page);
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(600);
    return {page, other};
  };
  const spotIn3D = (page) =>
    page.evaluate(() => window.__kartograf.project3D(250, 250).slice(0, 2));
  const isNear = (a, b) => a.every((value, k) => Math.abs(value - b[k]) < 3);

  /** A region from the tree and back: the window shows both, and the camera of the world waits. */
  async function windowRegion() {
    const {page, other} = await openWindow();
    const pane = await other.locator('#sceneBody').boundingBox();
    await other.mouse.move(pane.x + pane.width / 2, pane.y + pane.height / 2);
    await other.mouse.wheel(0, -400);
    await other.waitForTimeout(500);
    const seen = await spotIn3D(page);
    const picture = async () => (await other.locator('#view3d').screenshot()).toString('base64');
    const world = await picture();
    await openRegion(page);
    await page.waitForTimeout(1200);
    check('the region is open', (await state(page)).name === REGION.name);
    check('the window is still there', await other.isVisible('#view3d'));
    check('and shows another ground', (await picture()) !== world);
    const path = await page.locator('.crumb:not([hidden])').allTextContents();
    check('the path stands on the 2D map', path.includes(REGION.name), path);
    check('and not in the window', (await other.locator('.crumbs').count()) === 0);
    await shot(other, 'follow-window-region');
    await page.click('.crumbback');
    await page.waitForTimeout(1500);
    check('back in the world', (await state(page)).kind === 'world');
    const now = await spotIn3D(page);
    check('with the 3D camera', isNear(seen, now), [seen, now]);
    check('no step', (await read.undoN(page)) === 0);
  }

  /** Alt and the wheel in the window: the selection goes round, the camera stays, also in a view that is locked. */
  async function windowWheel() {
    const {page, other} = await openWindow();
    const name = async () =>
      (await page.isVisible('#cardName')) ? page.inputValue('#cardName') : '';
    const tag = other.locator('.candidatetag');
    const turn = async (where) => {
      const start = await spotIn3D(page);
      await other.mouse.move(...start);
      await other.keyboard.down('Alt');
      const seen = [];
      for (let k = 0; k < 2; k++) {
        await other.mouse.wheel(0, 100);
        await other.waitForTimeout(250);
        seen.push(await name());
      }
      check(`${where}: both signs in turn`, same([...seen].sort(), ['Пик А', 'Руины А']), seen);
      check(`${where}: the count stands in the window`, await tag.isVisible());
      await other.keyboard.up('Alt');
      const now = await spotIn3D(page);
      check(`${where}: the camera stays`, isNear(start, now), [start, now]);
    };
    await other.mouse.click(60, 60); // the sky: the view in the window becomes the active one
    await settle(page);
    await turn('free');
    await shot(other, 'follow-window-wheel');
    await other.mouse.move(60, 60);
    await other.mouse.down();
    check('a press takes the count away', (await tag.count()) === 0);
    await other.mouse.up();
    await other.click('[data-pane-bar="scene"] [data-pane-lock]');
    await settle(page);
    const {locked} = await page.evaluate(() => window.__kartograf.pairState());
    check('the view is locked', same(locked, ['scene']), locked);
    await turn('locked');
    check('no step', (await read.undoN(page)) === 0);
  }

  await run({
    ...{border, dragOut, fromTab, fromPanel, together, button, layerInView},
    ...{fromScene, words, windowRegion, windowWheel},
  });
})();
