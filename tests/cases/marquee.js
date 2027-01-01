// «Рамка»: a rectangle that takes what is inside it, or everything that it touches when it is drawn to the left. The drag
// of «Выбор» goes on moving the camera in every mouse scheme.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square} = require('../structure-steps');

// open sea in the upper left corner of the example world: nothing else is there
const AREAS = {
  zones: [
    {type: 'custom', name: 'Область А', pts: square(40, 40, 20)},
    {type: 'custom', name: 'Область Б', pts: square(80, 40, 20)},
    {type: 'custom', name: 'Область В', pts: square(140, 40, 20)},
  ],
};
const [LEFT, RIGHT] = [
  [30, 30],
  [90, 70],
];

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {open, openTree, openKind, selectedRows, drag, clickPlace, chooseForLayer} =
    structureSteps(session);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const openAreas = async () => {
    const page = await open();
    await putObjects(page, AREAS);
    await openTree(page);
    await openKind(page, 'Области');
    return page;
  };
  const isFrameOn = (page) =>
    page.getAttribute('#frameToggle', 'aria-pressed').then((v) => v === 'true');

  /** One rectangle, two directions, and the keys that add and drop. */
  async function directions() {
    const page = await openAreas();
    const steps = await read.undoN(page);
    const takes = () => page.getAttribute('.marquee', 'data-takes');
    await page.keyboard.press('Shift+V');
    check('the key puts the frame on', await isFrameOn(page));
    await drag(page, LEFT, RIGHT, {isHeld: true});
    check('to the right it takes what is inside', (await takes()) === 'inside', await takes());
    await shot(page, 'marquee-inside');
    await page.mouse.up();
    await settle(page);
    check('one is inside', same(await selectedRows(page), ['Область А']));
    await drag(page, RIGHT, LEFT, {isHeld: true});
    check('to the left it takes what it touches', (await takes()) === 'touching', await takes());
    await shot(page, 'marquee-touching');
    await page.mouse.up();
    await settle(page);
    const touched = await selectedRows(page);
    check('two are touched', same(touched, ['Область А', 'Область Б']), touched);

    await drag(page, [130, 30], [170, 70], {keys: ['Shift']});
    check('Shift adds', (await selectedRows(page)).length === 3, await selectedRows(page));
    await drag(page, LEFT, [70, 70], {keys: ['Control']});
    const left = await selectedRows(page);
    check('Ctrl drops', same(left, ['Область Б', 'Область В']), left);
    await drag(page, LEFT, [70, 70], {isHeld: true});
    await page.keyboard.press('Escape');
    check('Esc takes the frame away', (await page.locator('.marquee').count()) === 0);
    await page.mouse.up();
    await settle(page);
    check(
      'and keeps the selection',
      same(await selectedRows(page), left),
      await selectedRows(page),
    );
    check('«Рамка» is still on', await isFrameOn(page));
    check('nothing is edited', (await read.undoN(page)) === steps);
    await clickPlace(page, 50, 50);
    check('a click still selects', same(await selectedRows(page), ['Область А']));
    await clickPlace(page, 90, 50, {keys: ['Control']});
    check('Ctrl and a click add', (await selectedRows(page)).length === 2);

    // a locked choice and a hidden layer are out of reach
    await page.click('#layersTab');
    await chooseForLayer(page, 'zonesOn', 'Запретить выбор');
    await page.click('#objectsTab');
    await drag(page, LEFT, RIGHT);
    check(
      'nothing is taken from a layer that cannot be chosen',
      !(await selectedRows(page)).length,
    );
  }

  /** The camera keeps its drag. */
  async function schemes() {
    const page = await openAreas();
    for (const scheme of ['middle', 'right']) {
      await ui.openSettings(page, 'setMouse');
      await page.click(`#scheme-${scheme}`);
      await page.keyboard.press('Escape');
      const before = await read.camera(page);
      await drag(page, [60, 100], [90, 120]);
      const after = await read.camera(page);
      check(`${scheme}: «Выбор» moves the map`, !same(after, before), [before, after]);
      check(`${scheme}: and selects nothing`, !(await selectedRows(page)).length);
      await ui.runCommand(page, 'marquee');
      await drag(page, LEFT, RIGHT);
      check(`${scheme}: «Рамка» leaves it alone`, same(await read.camera(page), after));
      check(`${scheme}: and selects`, same(await selectedRows(page), ['Область А']));
      await ui.runCommand(page, 'marquee');
      await clickPlace(page, 60, 100);
      await drag(page, LEFT, RIGHT, {keys: ['Shift']});
      check(
        `${scheme}: Shift draws a frame at once`,
        same(await selectedRows(page), ['Область А']),
      );
      await clickPlace(page, 60, 100);
    }
  }

  /** The same frame in the 3D view, where Shift with the left button belongs to the camera. */
  async function scene() {
    const page = await open();
    await putObjects(page, {
      pois: [
        {type: 'ruins', name: 'Руины А', x: 180, y: 200},
        {type: 'ruins', name: 'Руины Б', x: 210, y: 200},
      ],
    });
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await openTree(page);
    await openKind(page, 'Значки и места');
    const spot = (x, y) =>
      page.evaluate((at) => window.__kartograf.project3D(...at).slice(0, 2), [x, y]);
    const pull = async (from, to, key) => {
      await page.mouse.move(...from);
      if (key) await page.keyboard.down(key);
      await page.mouse.down();
      await page.mouse.move(...to, {steps: 4});
      await page.mouse.up();
      if (key) await page.keyboard.up(key);
      await page.waitForTimeout(500);
    };
    const start = await spot(180, 200);
    const other = await spot(210, 200);
    const corners = [
      [Math.min(start[0], other[0]) - 12, Math.min(start[1], other[1]) - 12],
      [Math.max(start[0], other[0]) + 12, Math.max(start[1], other[1]) + 12],
    ];
    const isStill = async () => {
      const [x, y] = await spot(180, 200);
      return Math.hypot(x - start[0], y - start[1]) < 1;
    };
    await ui.runCommand(page, 'marquee');
    await pull(...corners);
    const taken = await selectedRows(page);
    check(
      'both are in the frame',
      ['Руины А', 'Руины Б'].every((n) => taken.includes(n)),
      taken,
    );
    check('the camera stands still', await isStill());
    await shot(page, 'marquee-scene');
    await pull(corners[0], [corners[0][0] + 60, corners[0][1] + 30], 'Shift');
    check('Shift with the left button moves the camera', !(await isStill()));
    check('and keeps the selection', same(await selectedRows(page), taken));
    const moved = await spot(180, 200);
    await ui.runCommand(page, 'marquee');
    await pull([500, 500], [560, 500]);
    const now = await spot(180, 200);
    check('without «Рамка» a drag turns the camera', Math.hypot(now[0] - moved[0]) > 1, now);
  }

  /** Holds a frame, gives it up with Esc and goes on moving before the button is let go. */
  async function giveUp(page, [from, over, beyond], cancel) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...over, {steps: 4});
    const isDrawn = (await page.locator('.marquee').count()) === 1;
    await cancel();
    await page.mouse.move(...beyond, {steps: 4});
    const isGone = (await page.locator('.marquee').count()) === 0;
    await cancel(); // once more while the button is still down
    await page.mouse.move(...over, {steps: 2});
    await page.mouse.up();
    await page.waitForTimeout(100);
    return {isDrawn, isGone};
  }

  /** Esc gives up the whole press: no frame, no new selection and no camera, whatever the hand does before it lets go. */
  async function cancel() {
    const page = await openAreas();
    const screen = async (...places) => {
      const points = [];
      for (const place of places) points.push(await read.screenOf(page, ...place));
      return points;
    };
    const escape = () => page.keyboard.press('Escape');
    await clickPlace(page, 150, 50);
    const chosen = await selectedRows(page);
    check('one is selected before', same(chosen, ['Область В']), chosen);
    const camera = await read.camera(page);
    const path = await screen(LEFT, RIGHT, [95, 80]);
    const ways = {
      'Рамка': {
        before: () => ui.runCommand(page, 'marquee'),
        after: () => ui.runCommand(page, 'marquee'),
      },
      'Shift': {
        before: () => page.keyboard.down('Shift'),
        after: () => page.keyboard.up('Shift'),
      },
    };
    for (const [name, {before, after}] of Object.entries(ways)) {
      await before();
      const {isDrawn, isGone} = await giveUp(page, path, escape);
      check(`${name}: the frame is drawn and given up`, isDrawn && isGone, {isDrawn, isGone});
      const now = await selectedRows(page);
      check(`${name}: the selection stays after a move`, same(now, chosen), now);
      check(`${name}: so does the camera`, same(await read.camera(page), camera));
      await after();
      if (same(now, chosen)) continue;
      await clickPlace(page, 150, 50);
    }
    await ui.runCommand(page, 'marquee');
    await drag(page, LEFT, RIGHT);
    check('the next frame selects', same(await selectedRows(page), ['Область А']));
    await ui.runCommand(page, 'marquee');
    await drag(page, [60, 100], [90, 120]);
    check('and the next drag moves the map', !same(await read.camera(page), camera));
    await page.keyboard.press('Escape');
    await settle(page);
    check('without a press Esc lets the selection go', !(await selectedRows(page)).length);
  }

  /** Two signs in the 3D view, one of them selected, with «Рамка» on. */
  async function openSigns(isPair) {
    const page = await open();
    await putObjects(page, {
      pois: [
        {type: 'ruins', name: 'Руины А', x: 180, y: 200},
        {type: 'ruins', name: 'Руины Б', x: 210, y: 200},
      ],
    });
    await page.click(isPair ? '#vPair' : '#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    if (isPair) await page.locator('[data-pane-bar="scene"] b').click();
    await openTree(page);
    await openKind(page, 'Значки и места');
    await page.locator('#treeList .treename >> text="Руины А"').click();
    await settle(page);
    return page;
  }
  const spotIn3D = (page) =>
    page.evaluate(() => window.__kartograf.project3D(180, 200).slice(0, 2).map(Math.round));

  /** The same in 3D: `view` is the page with the pane, `page` the one with the application. */
  async function checkCancel3D(page, view, where) {
    // the key works in both windows, and pressing it leaves the focus where the frame is drawn
    const toggleFrame = async () => {
      await view.locator('#view3d').focus();
      await view.keyboard.press('Shift+V');
      await settle(page);
    };
    await toggleFrame();
    const chosen = await selectedRows(page);
    check(`${where}: one is selected before`, same(chosen, ['Руины А']), chosen);
    const start = await spotIn3D(page);
    const pane = await view.locator('#sceneBody').boundingBox();
    const at = (x, y) => [pane.x + pane.width * x, pane.y + pane.height * y];
    const path = [at(0.2, 0.3), at(0.7, 0.75), at(0.75, 0.6)];
    const {isDrawn, isGone} = await giveUp(view, path, () => view.keyboard.press('Escape'));
    check(`${where}: the frame is drawn and given up`, isDrawn && isGone, {isDrawn, isGone});
    const now = await selectedRows(page);
    check(`${where}: the selection stays after a move`, same(now, chosen), now);
    const spot = await spotIn3D(page);
    check(`${where}: so does the camera`, same(spot, start), [start, spot]);
    await shot(view, `marquee-cancel-${where}`);
    await view.mouse.move(...at(0.02, 0.98));
    await view.mouse.down();
    await view.mouse.move(...at(0.98, 0.1), {steps: 4});
    await view.mouse.up();
    await page.waitForTimeout(300);
    const both = await selectedRows(page);
    const names = ['Руины А', 'Руины Б'];
    check(
      `${where}: the next frame selects`,
      names.every((name) => both.includes(name)),
      both,
    );
    await toggleFrame();
    await view.mouse.move(...at(0.4, 0.5));
    await view.mouse.down();
    await view.mouse.move(...at(0.6, 0.5), {steps: 4});
    await view.mouse.up();
    await page.waitForTimeout(300);
    check(`${where}: and a drag turns the camera`, !same(await spotIn3D(page), start));
  }
  async function cancelScene() {
    const page = await openSigns(false);
    await checkCancel3D(page, page, 'scene');
  }
  async function cancelWindow() {
    const page = await openSigns(true);
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(600);
    await other.mouse.click(60, 60); // the sky: the view in the window becomes the active one
    await settle(page);
    await page.locator('#treeList .treename >> text="Руины А"').click();
    await settle(page);
    await checkCancel3D(page, other, 'window');
  }

  /** Moves with the button held along places of the 2D map, in cells. */
  async function draw(page, places, {isHeld = false, key} = {}) {
    const points = [];
    for (const place of places) points.push(await read.screenOf(page, ...place));
    await page.mouse.move(...points[0]);
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(...point, {steps: 6});
    if (key) await page.keyboard.down(key);
    if (!isHeld) await page.mouse.up();
    if (key) await page.keyboard.up(key);
    await settle(page);
  }

  /** «Лассо»: a line drawn by hand goes round one area and leaves out the one in its bend. */
  async function lasso() {
    const page = await openAreas();
    const steps = await read.undoN(page);
    const camera = await read.camera(page);
    // round А and В, under Б
    const bend = [[30, 30], [70, 30], [70, 75], [130, 75], [130, 30], [170, 30], [170, 90], [30, 90]]; // prettier-ignore
    await ui.runCommand(page, 'lasso');
    const isOn = () => page.getAttribute('#lassoToggle', 'aria-pressed');
    check('«Лассо» is on', (await isOn()) === 'true' && !(await isFrameOn(page)));
    await draw(page, bend, {isHeld: true});
    check('the line is seen', (await page.locator('.lasso').count()) === 1);
    await shot(page, 'marquee-lasso');
    await page.mouse.up();
    await settle(page);
    const taken = await selectedRows(page);
    check('the bend stays out', same(taken, ['Область А', 'Область В']), taken);
    const small = [[75, 35], [90, 35], [90, 65], [75, 65]]; // prettier-ignore
    await draw(page, small);
    check('a part is not enough', !(await selectedRows(page)).length);
    await page.check('#lassoTouch');
    await draw(page, small);
    check('«И задетые» takes it', same(await selectedRows(page), ['Область Б']));
    await draw(page, [[35, 35], [50, 35], [50, 50], [35, 50]], {key: 'Shift'}); // prettier-ignore
    check('Shift at the end adds', (await selectedRows(page)).length === 2);
    const chosen = await selectedRows(page);
    await draw(page, bend, {isHeld: true});
    await page.keyboard.press('Escape');
    await page.mouse.move(400, 400, {steps: 3});
    check('Esc gives the line up', (await page.locator('.lasso').count()) === 0);
    await page.mouse.up();
    await settle(page);
    check('and keeps the selection', same(await selectedRows(page), chosen));
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    check('the camera has not moved', same(await read.camera(page), camera));
    await ui.runCommand(page, 'marquee');
    check('«Рамка» takes its place', (await isOn()) === 'false' && (await isFrameOn(page)));
    check('no step', (await read.undoN(page)) === steps);
  }

  /** Three areas over each other: the list at the place and the wheel with Alt. */
  async function candidates() {
    const page = await open();
    await putObjects(page, {
      zones: [
        {type: 'custom', name: 'Большая', pts: square(40, 40, 60)},
        {type: 'custom', name: 'Средняя', pts: square(50, 50, 40)},
        {type: 'custom', name: 'Малая', pts: square(60, 60, 20)},
      ],
    });
    await openTree(page);
    await openKind(page, 'Области');
    const at = await read.screenOf(page, 70, 70);
    await page.mouse.click(...at, {button: 'right'});
    await ui.chooseItem(page, 'Что здесь: 3…');
    const items = () => page.locator('#menuPopover [role="menuitemradio"]').allTextContents();
    check('three names', (await items()).length === 3, await items());
    const drawn = () => page.getAttribute('.candidatemark path', 'd');
    const first = await drawn();
    await page.keyboard.press('ArrowDown');
    await settle(page);
    check('the outline follows the item', !!first && first !== (await drawn()), first);
    check('nothing is selected yet', !(await selectedRows(page)).length);
    await shot(page, 'marquee-candidates');
    await page.keyboard.press('Enter');
    await settle(page);
    check(
      'the item selects',
      same(await selectedRows(page), ['Средняя']),
      await selectedRows(page),
    );
    check('the outline is gone', (await page.locator('.candidatemark').count()) === 0);

    const camera = await read.camera(page);
    await page.mouse.move(...at);
    await page.keyboard.down('Alt');
    const seen = [];
    for (let k = 0; k < 3; k++) {
      await page.mouse.wheel(0, 100);
      await settle(page);
      seen.push((await selectedRows(page))[0]);
    }
    check('the wheel goes round', same(seen, ['Большая', 'Малая', 'Средняя']), seen);
    const tag = await page.textContent('.candidatetag');
    check('the count stands near', tag.includes('2 из 3') && tag.includes('Средняя'), tag);
    await shot(page, 'marquee-wheel');
    await page.mouse.wheel(0, -100);
    await settle(page);
    check('and back', same(await selectedRows(page), ['Малая']));
    for (let k = 0; k < 3; k++) await page.mouse.wheel(0, 10);
    await settle(page);
    check('small turns wait', same(await selectedRows(page), ['Малая']));
    check('the map is not zoomed', same(await read.camera(page), camera));
    await page.mouse.move(...(await read.screenOf(page, 120, 70)));
    await page.mouse.wheel(0, 100);
    await settle(page);
    check('over an empty place it zooms', !same(await read.camera(page), camera));
    await page.keyboard.up('Alt');
    check('no step', (await read.undoN(page)) === 0);
  }

  /** Signs all over the mountains: some are behind them. The options take those too, or only the near ones. */
  async function reach() {
    const page = await open();
    const pois = [];
    for (let y = 100; y < 400; y += 30)
      for (let x = 150; x < 400; x += 30)
        pois.push({type: 'ruins', name: `Руины ${pois.length}`, x, y});
    await putObjects(page, {pois});
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await openTree(page);
    await openKind(page, 'Значки и места');
    // the wheel cannot tilt the camera: a drag of «Выбор» does
    const pane = await page.locator('#sceneBody').boundingBox();
    const at = (x, y) => [pane.x + pane.width * x, pane.y + pane.height * y];
    await page.mouse.move(...at(0.4, 0.8));
    await page.mouse.down();
    await page.mouse.move(...at(0.4, 0.45), {steps: 5});
    await page.mouse.up();
    await page.waitForTimeout(500);
    const count = async () =>
      Number((await page.textContent('#treeCount')).match(/\d+(?!.*\d)/)?.[0] || 0);
    const frame = async () => {
      await page.mouse.move(...at(0.01, 0.99));
      await page.mouse.down();
      await page.mouse.move(...at(0.99, 0.02), {steps: 4});
      await page.mouse.up();
      await page.waitForTimeout(300);
      return count();
    };
    check('nothing is let through at first', !(await page.isChecked('#reachThrough')));
    await ui.runCommand(page, 'marquee');
    const seen = await frame();
    await shot(page, 'marquee-reach-seen');
    await page.check('#reachThrough');
    const all = await frame();
    check('«Сквозь рельеф» takes more', all > seen && seen > 0, {seen, all});
    await shot(page, 'marquee-reach-through');
    const note = await page.textContent('#reachNote');
    check('the distance of the view is told', /\d/.test(note), note);
    const middle = parseFloat(note.match(/[\d.,]+/)[0].replace(',', '.')) * 1000;
    await page.fill('#reachTo', String(Math.round(middle)));
    await page.press('#reachTo', 'Enter');
    const near = await frame();
    check('a limit leaves the far ones out', near > 0 && near < all, {near, all});
    await page.fill('#reachFrom', String(Math.round(middle * 2)));
    await page.press('#reachFrom', 'Enter');
    check('a wrong pair is told', (await page.textContent('#reachNote')).includes('меньше'));
    await shot(page, 'marquee-reach-limits');
  }

  await run({
    directions,
    schemes,
    scene,
    cancel,
    cancelScene,
    cancelWindow,
    lasso,
    candidates,
    reach,
  });
})();
