// Snapping of new points, and the one editor of the grid: the step acts while the grid is hidden, every target works alone
// and names itself, a held key lets one point go free. Roads over cells of 80 m change no ground; nothing is generated.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, addRegions, OBJECTS} = require('../structure-steps');
const {snappingSteps, HOLD, NEAR, ALONE} = require('../snapping-steps');
const {alignmentChecks} = require('../alignment-checks');
const {guideGroupChecks} = require('../guide-group-checks');

const LAPTOP = {size: [1366, 768], deviceScaleFactor: 1};
const MIDDLE = [256, 256];
const ROAD = {pts: [[310, 430], [370, 430]], width: 6}; // prettier-ignore

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {open, eye} = structureSteps(session);
  const steps = snappingSteps(session);
  const {roads, state, undoN, press, zoomTo, marker, setStep, stepsShown, offGrid} = steps;
  const {placeOfMetres, pointNear, pressHere, clickNear, clickAt, snapOnlyTo} = steps;
  const {guides, takeKind, rowOf} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const alignment = alignmentChecks(session, steps);
  const groups = guideGroupChecks(session, steps);

  /* ---------- the grid: one editor, a hidden grid, the step in the middle of a line ---------- */

  async function editor(page) {
    await ui.runCommand(page, 'gridFormat');
    check('the command opens the panel', await page.isVisible('#aids'));
    check('and goes to the step', (await read.focus(page)) === 'gridStep');
    await setStep(page, 'gridStep', 100);
    check('the strip shows the step', same(await stepsShown(page), ['100', '100']));
    await setStep(page, 'stripStep', 250);
    check('the panel shows the step of the strip', same(await stepsShown(page), ['250', '250']));
    await setStep(page, 'stripStep', '');
    check('an empty field means auto in both', same(await stepsShown(page), ['', '']));
    await setStep(page, 'gridStep', 100);
    await page.keyboard.press('Shift+S'); // in a field the keys are the text's
    check('a field keeps its keys', !(await page.isChecked('#snapOn')));
    await ui.openLayers(page);
    check('the grid is hidden', !(await eye(page, 'gridOn').isChecked()));
  }

  async function grid() {
    const page = await open(LAPTOP);
    await editor(page);
    const before = await roads(page);
    const edits = await undoN(page);
    await ui.runCommand(page, 'road');
    await page.mouse.move(...(await read.screenOf(page, ...MIDDLE)));
    await press(page, 'Shift+S');
    check('the key turns snapping on', await page.isChecked('#snapOn'));
    check('snapping alone is no edit', (await undoN(page)) === edits);
    check('and moves no line', same(await roads(page), before));
    await zoomTo(page, MIDDLE, 20);

    const nodes = [];
    for (const metres of [[-400, -300], [0, 100], [300, -200]]) // prettier-ignore
      nodes.push(await placeOfMetres(page, metres));
    await pointNear(page, nodes[0]);
    const mark = await marker(page);
    check('the marker names the grid', mark?.target === 'grid' && mark.kind === 'Узел сетки', mark);
    await clickNear(page, nodes[0]);
    await clickNear(page, nodes[1], [-NEAR, NEAR]);
    await shot(page, 'snapping_grid');
    await clickNear(page, nodes[2], [NEAR, -NEAR]);
    await press(page, 'Enter');
    const line = (await roads(page)).at(-1);
    check('a road has the three points', line.pts.length === 3, line.pts);
    const off = [];
    for (const point of line.pts) off.push(await offGrid(page, point, 100));
    check('they lie on the steps of 100 m', Math.max(...off) < 0.05, off);
    check('the grid is still hidden', !(await eye(page, 'gridOn').isChecked()));
    await otherStep(page);
    await links(page);
    await labelsOfKinds(page);
  }

  /** The labels of a grid whose lines lean: they count to the east and to the side where y grows. */
  async function labelsOfKinds(page) {
    await page.fill('#snapRadius', '12');
    await page.press('#snapRadius', 'Enter');
    await page.evaluate(() => document.activeElement.blur());
    await ui.runCommand(page, 'wholeMap');
    await ui.runCommand(page, 'gridFormat');
    await setStep(page, 'gridStep', 5000);
    await page.evaluate(() => document.activeElement.blur());
    await press(page, 'Shift+G');
    check('the grid is shown', (await page.evaluate(() => window.__kartograf.grid())).on);
    for (const kind of ['hex', 'iso', 'custom'])
      for (const origin of ['centre', 'corner']) {
        await page.selectOption('#gridKind', kind);
        await page.selectOption('#gridOrigin', origin);
        await settle(page);
        const {written} = await page.evaluate(() => window.__kartograf.grid());
        const middle = written.find(({axis}) => axis === 'origin');
        const [column, row] = middle ? [middle.x, middle.y] : await originOnScreen(page, origin);
        const wrong = written.filter(({axis, value, x, y}) => {
          if (axis === 'origin') return false;
          const way = axis === 'x' ? x - column : (y - row) * (origin === 'centre' ? -1 : 1);
          return Math.sign(way) !== Math.sign(value);
        });
        const count = written.length;
        check(`${kind}, ${origin}: the labels follow the axes`, count > 2 && !wrong.length, {
          ...{count, wrong: wrong.slice(0, 4)},
        });
        await shot(page, `labels_${kind}_${origin}`);
      }
  }
  /** Where the origin of the labels is: they stand beside their crossing. */
  async function originOnScreen(page, origin) {
    const place = origin === 'centre' ? MIDDLE : [0, 0];
    const box = await page.locator('#view').boundingBox();
    const [x, y] = await read.screenOf(page, ...place);
    return [x - box.x + 5, y - box.y + 10];
  }

  async function otherStep(page) {
    await clickNear(page, await placeOfMetres(page, [-300, -300]));
    await ui.openGroup(page, 'instruments');
    check('a strip only looked at pauses the tool', await page.isVisible('#statusTool.paused'));
    await setStep(page, 'stripStep', 500);
    check('a new step gives the tool back', !(await page.isVisible('#statusTool.paused')));
    await clickNear(page, await placeOfMetres(page, [500, 0]));
    await setStep(page, 'gridStep', 200);
    await clickNear(page, await placeOfMetres(page, [200, 400]));
    await page.keyboard.press('Enter');
    await settle(page);
    const [first, second, third] = (await roads(page)).at(-1).pts;
    const off = [
      await offGrid(page, first, 100),
      await offGrid(page, second, 500),
      await offGrid(page, third, 200),
    ];
    check('each point has the step of its time', Math.max(...off) < 0.05, off);
    check('the first one has stayed', (await offGrid(page, first, 500)) > 50, first);
    const count = (await roads(page)).length;
    await press(page, 'Control+z');
    check('one undo takes the road back', (await roads(page)).length === count - 1);
  }

  /** The other ways to the same fields. */
  async function links(page) {
    await page.click('#aids [data-panel-close]');
    await ui.openSettings(page, 'setGrid');
    check('the settings have no second step', !(await page.isVisible('#setModal #gridStep')));
    await page.click('#setAids');
    check('they lead to the panel', await page.isVisible('#aids #gridStep'));
    check('and close', !(await page.isVisible('#setModal')));
    await page.click('#aids [data-panel-close]');
    await page.click('#gridSettings');
    check('the layers lead there too', (await read.focus(page)) === 'gridStep');
    await page.click('#aids [data-panel-close]');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('радиус привязки');
    await page.keyboard.press('Enter');
    check('the search finds a field', (await read.focus(page)) === 'snapRadius');
    await page.fill('#snapRadius', '900');
    await page.press('#snapRadius', 'Enter');
    check('a radius has its limits', (await page.inputValue('#snapRadius')) === '40');
  }

  /* ---------- the targets ---------- */

  async function targets() {
    const page = await open(LAPTOP);
    const {pois, zones} = OBJECTS;
    await putObjects(page, {roads: [ROAD], pois, zones});
    await ui.runCommand(page, 'gridFormat');
    await setStep(page, 'gridStep', 5000);
    await page.check('#snapOn');
    await ui.runCommand(page, 'road');
    const before = await roads(page);
    const node = await placeOfMetres(page, [-5000, 5000]);
    const wanted = {
      grid: {near: node, kind: 'Узел сетки', name: ''},
      points: {near: [180, 200], kind: 'Точка', name: 'Руины А'},
      lines: {near: [340, 430], kind: 'Линия', name: `Дорога ${before.length}`},
      borders: {near: [230, 315], kind: 'Граница', name: 'Область А'},
    };
    for (const [target, {near, kind, name}] of Object.entries(wanted)) {
      await snapOnlyTo(page, target);
      await pointNear(page, near);
      const mark = await marker(page);
      check(`${target}: the marker names it`, same(mark, {target, kind, name}), mark);
      await shot(page, `snapping_${target}`);
      for (const other of ALONE.filter((id) => id !== target)) {
        await pointNear(page, wanted[other].near);
        const alien = await marker(page);
        check(`${target}: ${other} does nothing`, !alien || alien.target === target, alien);
      }
    }
    check('no line has moved', same(await roads(page), before));
    await freePoint(page, node);
    await insideFrame(page);
  }

  /** The held key frees the point under the pointer and nothing else. */
  async function freePoint(page, node) {
    await snapOnlyTo(page, 'grid');
    await clickNear(page, node);
    await pointNear(page, [240, 240], [0, 0]);
    const other = await placeOfMetres(page, [0, 0]);
    await page.keyboard.down(HOLD);
    await pointNear(page, other);
    check('the key hides the marker', (await marker(page)) === null);
    await pressHere(page);
    await page.keyboard.up(HOLD);
    await pointNear(page, await placeOfMetres(page, [5000, 5000]));
    check('the marker is back after it', (await marker(page))?.target === 'grid');
    await pressHere(page);
    await press(page, 'Enter');
    const {pts} = (await roads(page)).at(-1);
    const off = [];
    for (const point of pts) off.push(await offGrid(page, point, 5000));
    check('only the middle point is free', off[0] < 0.05 && off[1] > 50 && off[2] < 0.05, off);
  }

  /** Objects that are put down snap as well; a click on one that is there only selects it. */
  async function insideFrame(page) {
    await ui.runCommand(page, 'poi');
    await snapOnlyTo(page, 'grid');
    const place = await placeOfMetres(page, [10000, -10000]);
    await clickNear(page, place);
    const pois = (await state(page)).pois;
    const added = await page.evaluate(() => window.__kartograf.world().pois.at(-1));
    check('a sign stands on the grid', (await offGrid(page, [added.x, added.y], 5000)) < 0.05);
    await pointNear(page, place, [3, 3]);
    const overSign = await marker(page);
    check('over a sign nothing is offered', overSign === null, [overSign, added]);
    await pressHere(page);
    const after = await page.evaluate(() => window.__kartograf.world().pois.at(-1));
    check('a click on it moves nothing', same(after, added), [pois, after]);
    await addRegions(page, [{name: '<b>Край</b>', rect: {x: 300, y: 200, size: 60}}]);
    await ui.runCommand(page, 'road');
    await snapOnlyTo(page, 'borders');
    await pointNear(page, [330, 200], [0, 9]);
    const mark = await marker(page);
    check(
      'a frame of a region is a border, its name is a text',
      mark?.name === '<b>Край</b>',
      mark,
    );
    await pressHere(page);
    const count = (await roads(page)).length;
    await press(page, 'Escape', 'Enter');
    check('a line that is given up leaves nothing', (await roads(page)).length === count);
  }

  /* ---------- the 3D view, a locked view, a window of its own ---------- */

  const markIn = (page, body) =>
    page.evaluate((id) => {
      const mark = document.querySelector(`#${id} .snapmark`);
      const box = mark?.getBoundingClientRect();
      return box ? {target: mark.dataset.target, at: [box.left, box.top]} : null;
    }, body);

  /** The start of a stroke over the 3D ground: only the marker is looked at, nothing is painted. */
  async function views() {
    const page = await open(LAPTOP);
    await ui.runCommand(page, 'gridFormat');
    await setStep(page, 'gridStep', 20000);
    await page.check('#snapOn');
    await page.click('#aids [data-panel-close]');
    await ui.closeProps(page);
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.mouse.click(1000, 500);
    await settle(page);
    const spot = await page.evaluate(() => window.__kartograf.project3D(256, 256).slice(0, 2));
    const over = async () => {
      await page.mouse.move(spot[0] + 30, spot[1] + 30);
      await page.mouse.move(spot[0] + 5, spot[1] + 5);
      await page.waitForTimeout(300);
      return markIn(page, 'sceneBody');
    };
    check('3D: «Выбор» offers nothing', (await over()) === null);
    await page.keyboard.press('r');
    const mark = await over();
    const away = mark && Math.hypot(mark.at[0] - spot[0], mark.at[1] - spot[1]);
    check('3D: a brush starts at the node', mark?.target === 'grid' && away < 2, [mark, spot]);
    await shot(page, 'snapping_scene');
    await page.keyboard.down(HOLD);
    await page.waitForTimeout(100);
    check('3D: the held key frees it', (await markIn(page, 'sceneBody')) === null);
    await page.keyboard.up(HOLD);
    check('3D: no step', (await undoN(page)) === 0);
    await lockedAndAway(page);
  }

  async function lockedAndAway(page) {
    await page.click('[data-pane-bar="map"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    const placeOf = () => page.evaluate(() => window.__kartograf.screenOf(256, 256));
    const over = async () => {
      const [x, y] = await placeOf();
      await other.mouse.move(x + 40, y + 40);
      await other.mouse.move(x + 6, y + 6);
      await other.waitForTimeout(200);
      return markIn(other, 'mapBody');
    };
    await other.mouse.click(60, 60);
    await settle(page);
    await ui.runCommand(page, 'road');
    check('a window of its own has the marker', (await over())?.target === 'grid');
    await other.keyboard.down(HOLD);
    await other.waitForTimeout(150);
    check('the key works there', (await markIn(other, 'mapBody')) === null);
    await other.keyboard.up(HOLD);
    await shot(other, 'snapping_window');
    await other.keyboard.press('Escape');
    await other.click('[data-pane-bar="map"] [data-pane-lock]');
    check('a locked view offers nothing', (await over()) === null);
    check('no edit', (await undoN(page)) === 0);
  }

  /* ---------- guidelines: drawing each kind, their list and card, the kinds of the grid, the 3D view ---------- */

  const TURN = Math.PI * 2;
  const near = (a, b, least = 0.01) => Math.abs(a - b) <= least;
  const DRAWN = [
    {type: 'point', at: [[120, 380]]},
    {type: 'line', at: [[200, 100], [300, 150]]},
    {type: 'circle', at: [[380, 380], [430, 380]]},
    {type: 'arc', at: [[100, 200], [130, 170], [160, 200]]},
    {type: 'contour', at: [[300, 200], [360, 200], [360, 260]], ending: 'Enter'},
    {type: 'level', at: [[260, 300]]},
  ]; // prettier-ignore

  async function drawGuides(page) {
    for (const {type, at, ending} of DRAWN) {
      await takeKind(page, type);
      for (const place of at) await clickAt(page, place);
      if (ending) await press(page, ending);
      const list = await guides(page);
      check(`${type}: is drawn`, list.at(-1)?.type === type, list);
    }
    const [, line] = await guides(page);
    for (const type of ['parallel', 'perpendicular']) {
      await takeKind(page, type);
      await pointNear(page, [250, 125], [0, 3]);
      const mark = await marker(page);
      check(`${type}: its base is named`, mark?.name === line.name, mark);
      await pressHere(page);
      await clickAt(page, [250, 300]);
      const {pts} = (await guides(page)).at(-1);
      const [from, to] = [line.pts, pts].map(([a, b]) => Math.atan2(b[1] - a[1], b[0] - a[0]));
      const turn = Math.abs(Math.sin(from - to));
      check(`${type}: has its direction`, near(turn, type === 'parallel' ? 0 : 1, 0.001), turn);
    }
    const count = DRAWN.length + 2;
    check('each one is a step', (await undoN(page)) === count, await undoN(page));
    check('the list has all', (await page.locator('#guideList .guiderow').count()) === count);
  }

  /** New points take the lines, the crossings and the circle itself. */
  async function snapToGuides(page) {
    await page.evaluate(() => (document.querySelector('#aids .panelbody').scrollTop = 0));
    await snapOnlyTo(page, 'guides');
    await ui.runCommand(page, 'road');
    const list = await guides(page);
    const circle = list.find(({type}) => type === 'circle');
    const radius = Math.hypot(...circle.pts[0].map((v, k) => v - circle.pts[1][k]));
    await clickNear(
      page,
      [380 + radius * Math.cos(TURN / 8), 380 + radius * Math.sin(TURN / 8)],
      [4, 4],
    );
    await pointNear(page, [250, 125], [0, NEAR]);
    const mark = await marker(page);
    const line = list.find(({type}) => type === 'line');
    check(
      'the marker names the guideline',
      same(mark, {target: 'guides', kind: 'Построение', name: line.name}),
      mark,
    );
    await shot(page, 'guides_snap');
    await pressHere(page);
    await clickNear(page, [120, 380], [-NEAR, 5]);
    await press(page, 'Enter');
    const {pts} = (await roads(page)).at(-1);
    check(
      'a point lies on the circle',
      near(Math.hypot(pts[0][0] - 380, pts[0][1] - 380), radius),
      pts,
    );
    const [[ax, ay], [bx, by]] = line.pts;
    const off =
      ((bx - ax) * (pts[1][1] - ay) - (by - ay) * (pts[1][0] - ax)) / Math.hypot(bx - ax, by - ay);
    check('another one on the line', near(off, 0), off);
    check('the last one in the point', near(pts[2][0], 120) && near(pts[2][1], 380), pts);
  }

  async function editGuides(page) {
    await ui.runCommand(page, 'select');
    await clickAt(page, [210, 105]);
    check('a click selects the line', (await page.inputValue('#cardName')) === 'Линия 1');
    await page.fill('#cardName', '<b>Ось</b>');
    await page.press('#cardName', 'Enter');
    check('a name is a text', (await rowOf(page, '<b>Ось</b>').count()) === 1);
    await shot(page, 'guides_card');
    await page.click('#guideLock');
    const count = (await guides(page)).length;
    await page.mouse.move(...(await read.screenOf(page, 256, 450)));
    await press(page, 'Delete');
    check('a locked one stays', (await guides(page)).length === count);
    check('and says why', await page.isVisible('#blocked'));
    await page.click('#blocked .btn');
    check('its button takes the lock off', !(await guides(page)).some(({isLocked}) => isLocked));
    const edits = await undoN(page);
    await page.click('#guideHide');
    check('hiding is no edit', (await undoN(page)) === edits);
    await ui.runCommand(page, 'road');
    await pointNear(page, [250, 125], [0, NEAR]);
    const mark = await marker(page);
    check('a hidden one holds nothing', mark === null, mark);
    await rowOf(page, '<b>Ось</b>').locator('.guideeye').click();
    await ui.runCommand(page, 'guides');
    await ui.runCommand(page, 'road');
    await pointNear(page, [210, 105], [0, NEAR]);
    const hidden = await marker(page);
    check('the tool works while all are hidden', hidden?.name === '<b>Ось</b>', hidden);
    await ui.runCommand(page, 'guides');
    await rowOf(page, '<b>Ось</b>').locator('.guidename').click();
    check('the list selects', (await page.inputValue('#cardName')) === '<b>Ось</b>');
    await page.click('#guideDrop');
    check('it is deleted', (await guides(page)).length === count - 1);
    await page.mouse.move(...(await read.screenOf(page, 256, 450)));
    await press(page, 'Control+z');
    check('and undo brings it back', (await guides(page)).length === count);
  }

  /** A crossing of each kind of the grid, in metres from the origin for a step of 2000 m. */
  const CROSSINGS = {
    hex: [0, 2000 / Math.sqrt(3)],
    iso: [2000 * Math.cos(TURN / 12), 1000],
    polar: [4000 * Math.cos(TURN / 12), 4000 * Math.sin(TURN / 12)],
    custom: [2000 * Math.cos(TURN / 18), -2000 * Math.sin(TURN / 18)],
  };
  async function gridKinds(page) {
    await ui.runCommand(page, 'gridFormat');
    await snapOnlyTo(page, 'grid');
    await setStep(page, 'gridStep', 2000);
    for (const [kind, metres] of Object.entries(CROSSINGS)) {
      await page.selectOption('#gridKind', kind);
      if (kind === 'custom') {
        await setStep(page, 'gridTurn', 20);
        await setStep(page, 'gridBetween', 70);
      }
      await page.evaluate(() => document.activeElement.blur());
      await press(page, 'Shift+G');
      await shot(page, `grid_${kind}`);
      await press(page, 'Shift+G');
      await takeKind(page, 'point');
      const place = await placeOfMetres(page, metres);
      await clickNear(page, place, [2, -2]);
      const [at] = (await guides(page)).at(-1).pts;
      check(`${kind}: a point takes the crossing`, near(at[0], place[0]) && near(at[1], place[1]), [
        at,
        place,
      ]);
    }
    await page.selectOption('#gridKind', 'square');
    check('fields of a kind go with it', !(await page.isVisible('#gridTurn')));
  }

  /** The lines lie on the ground: the picture there is another one while they are hidden. */
  async function guidesInScene(page) {
    await page.click('#aids [data-panel-close]');
    await ui.closeProps(page);
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 30000});
    await page.waitForTimeout(2500);
    const places = [[220, 110], [330, 200], [380, 430]]; // prettier-ignore
    const spots = [];
    for (const place of places)
      spots.push(await page.evaluate((at) => window.__kartograf.project3D(...at), place));
    const look = async () => {
      const pictures = [];
      for (const [x, y] of spots) {
        const clip = {x: x - 4, y: y - 4, width: 8, height: 8};
        pictures.push((await page.screenshot({clip})).toString('base64'));
      }
      return pictures;
    };
    await page.mouse.move(700, 40);
    await shot(page, 'guides_scene');
    const shown = await look();
    await ui.runCommand(page, 'guides');
    await page.waitForTimeout(400);
    const hidden = await look();
    check(
      '3D: the lines lie on the ground',
      shown.every((one, k) => one !== hidden[k]),
      spots,
    );
    await shot(page, 'guides_scene_hidden');
    await ui.runCommand(page, 'guides');
  }

  async function guidelines() {
    const page = await open(LAPTOP);
    await ui.runCommand(page, 'gridFormat');
    await page.click('#guideDraw');
    check('the panel leads to the tool', (await read.tool(page)) === 'drafting');
    await drawGuides(page);
    await shot(page, 'guides_drawn');
    await page.check('#snapOn');
    await snapToGuides(page);
    await editGuides(page);
    await gridKinds(page);
    await guidesInScene(page);
    await groups.all();
  }

  await run({
    guides: guidelines,
    grid,
    async targets() {
      await targets();
      await alignment.firstSettings();
      await alignment.all();
      await views();
    },
  });
})();
