// «Выравнивание»: a dashed line to a place that the new point stands over or beside; points close together that have
// snapped stay apart. Roads lie on cells of 80 or 156 m and change no ground.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');
const {structureSteps, putObjects, addRegions} = require('./structure-steps');
const {HOLD} = require('./snapping-steps');

const SIGN = {type: 'ruins', name: '<b>Столб</b>', x: 300, y: 180};
const OTHER_SIGN = {type: 'ruins', name: 'Второй', x: 360, y: 220};
const ALONE_AT = [120, 420]; // level with none of the signs
const APART = 60; // px along the line: further than the radius
const BESIDE = 5; // px off the line

function alignmentChecks(session, steps) {
  const {check, shot} = session;
  const {open} = structureSteps(session);
  const {roads, undoN, press, marker, pointNear, pressHere, clickAt, clickNear, snapOnlyTo} = steps;
  const {setStep, guides, zoomTo} = steps;
  const near = (a, b) => Math.abs(a - b) < 0.0001;

  /** The dashed lines of the marker: the axis and the length in pixels. */
  const lines = (page) =>
    page.$$eval('#mapBody .snapmark .alignlines i', (all) =>
      all.map((one) => {
        const {width, height} = one.getBoundingClientRect();
        return [one.dataset.axis, Math.round(Math.max(width, height))];
      }),
    );
  const signs = (page) => page.evaluate(() => window.__kartograf.world().pois.slice(-2));

  async function openSigns(stored) {
    const page = await open({size: [1366, 768], deviceScaleFactor: 1, stored});
    await page.evaluate(() => {
      const world = window.__kartograf.world();
      for (const list of [
        'pois',
        'rivers',
        'roads',
        'zones',
        'plots',
        'vegZones',
        'lakes',
        'cliffs',
      ])
        world[list].length = 0; // nothing else to be level with
    });
    await putObjects(page, {pois: [SIGN, OTHER_SIGN]});
    await ui.runCommand(page, 'gridFormat');
    return page;
  }
  async function withSigns() {
    const page = await openSigns();
    await page.check('#snapOn');
    await snapOnlyTo(page, 'align');
    return page;
  }

  /** The settings that a browser has kept, the alignment among them or not, and what a new person gets. */
  async function keptSettings(isOn, align) {
    const title = `kept, ${isOn ? 'on' : 'off'}, ${align === undefined ? 'no alignment' : align}`;
    const targets = {grid: false, guides: false, points: true, lines: false, borders: false};
    if (align !== undefined) targets.align = align;
    const snapping = JSON.stringify({isOn, radius: 20, targets});
    const page = await openSigns({snapping});
    check(`${title}: the main switch`, (await page.isChecked('#snapOn')) === isOn);
    check(`${title}: the alignment`, (await page.isChecked('#snap-align')) === (align === true));
    const isSame = (await page.isChecked('#snap-points')) && !(await page.isChecked('#snap-grid'));
    check(`${title}: the other targets stay`, isSame);
    check(`${title}: the radius stays`, (await page.inputValue('#snapRadius')) === '20');
    await page.check('#snapOn');
    await respond(page, title, align === true);
    await page.context().close();
  }
  /** Whether the alignment answers beside a sign, and that a choice made by hand holds. */
  async function respond(page, title, isExpected) {
    const isAligned = async () => {
      await page.mouse.move(2, 500);
      await pointNear(page, [SIGN.x, SIGN.y], [BESIDE, APART]);
      return (await marker(page))?.target === 'align';
    };
    await ui.runCommand(page, 'road');
    check(`${title}: the map answers so`, (await isAligned()) === isExpected, await marker(page));
    await page.setChecked('#snap-align', !isExpected);
    check(`${title}: changed by hand`, (await isAligned()) !== isExpected, await marker(page));
    await page.check('#snap-lines');
    await page.uncheck('#snapOn');
    check(`${title}: nothing while snapping is off`, !(await isAligned()));
    await page.check('#snapOn');
    const isKept = (await page.isChecked('#snap-align')) !== isExpected;
    check(`${title}: the choice holds`, isKept && (await isAligned()) !== isExpected);
    const kept = await page.evaluate(() => localStorage.getItem('kartograf.snapping'));
    check(`${title}: and is kept`, JSON.parse(kept).targets.align === !isExpected, kept);
  }
  async function firstSettings() {
    for (const isOn of [true, false])
      for (const align of [undefined, true, false]) await keptSettings(isOn, align);
    const page = await openSigns();
    check('new: snapping is off', !(await page.isChecked('#snapOn')));
    check('new: the alignment is on', await page.isChecked('#snap-align'));
    await page.check('#snapOn');
    await page.uncheck('#snap-grid'); // its crossings are nearer
    check('new: another choice leaves it on', await page.isChecked('#snap-align'));
    await respond(page, 'new', true);
  }

  /** A sign on the map and the points of the road in hand, upright, level and both. */
  async function placing(page) {
    await ui.runCommand(page, 'road');
    const before = await undoN(page);
    await pointNear(page, [SIGN.x, SIGN.y], [BESIDE, APART]);
    const mark = await marker(page);
    const isNamed = mark?.target === 'align' && mark.kind === 'По вертикали';
    check('align: an upright line and its name', isNamed && mark.name === SIGN.name, mark);
    const [line] = await lines(page);
    check('align: it reaches the sign', line?.[0] === 'x' && Math.abs(line[1] - APART) < 4, line);
    await shot(page, 'align_sign');
    await pressHere(page);
    await pointNear(page, [SIGN.x, SIGN.y], [APART * 2, APART - BESIDE]);
    const own = await marker(page);
    const isOwn = own?.kind === 'По горизонтали' && own.name === 'точка 1';
    check('align: the point before is a place too', isOwn, own);
    await shot(page, 'align_own');
    await pressHere(page);
    await bothAxes(page);
    check('align: looking is no step', (await undoN(page)) === before);
    await press(page, 'Enter');
    const left = await marker(page);
    check('align: a finished line is no line in hand', !left?.name.includes('точка'), left);
    const {pts} = (await roads(page)).at(-1);
    check('align: the first point stands under the sign', near(pts[0][0], SIGN.x), pts);
    check('align: the second one beside the first', near(pts[1][1], pts[0][1]), pts);
    check('align: no guideline appears', !(await guides(page)).length);
    check('align: one step for the road', (await undoN(page)) === before + 1);
    await press(page, 'Control+z');
  }
  async function bothAxes(page) {
    await pointNear(page, [OTHER_SIGN.x, SIGN.y], [4, -4]);
    const both = await marker(page);
    const names = [SIGN.name, OTHER_SIGN.name].every((name) => both?.name.includes(name));
    check('align: two signs give both axes', both?.kind === 'По обеим осям' && names, both);
    check('align: with two lines', (await lines(page)).length === 2, await lines(page));
    await shot(page, 'align_both');
    await pressHere(page);
  }

  /** What takes the lines away: the key, the switch, Esc, another tool, another window in front. */
  async function leaving(page) {
    await ui.runCommand(page, 'road');
    const over = () => pointNear(page, [SIGN.x, SIGN.y], [BESIDE, APART]);
    await over();
    await page.keyboard.down(HOLD);
    check('align: the held key frees the point', (await marker(page)) === null);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await over();
    check('align: a lost window gives it back', (await marker(page))?.target === 'align');
    await page.keyboard.up(HOLD);
    await page.uncheck('#snap-align');
    await over();
    check('align: it can be switched off', (await marker(page)) === null);
    await page.check('#snap-align');
    await clickAt(page, ALONE_AT);
    await pointNear(page, ALONE_AT, [APART, BESIDE]);
    check('align: a line in hand', (await marker(page))?.name === 'точка 1', await marker(page));
    await press(page, 'Escape');
    await pointNear(page, ALONE_AT, [APART, BESIDE]);
    check('align: Esc takes it away', (await marker(page))?.name !== 'точка 1', await marker(page));
    await over();
    await ui.runCommand(page, 'select');
    check('align: «Выбор» has none', (await marker(page)) === null, await read.tool(page));
  }

  /** A sign that is moved stands level with another one, and not with itself. */
  async function moving(page) {
    await ui.runCommand(page, 'poi');
    const before = await undoN(page);
    const [x, y] = await read.screenOf(page, OTHER_SIGN.x, OTHER_SIGN.y);
    const [toX, toY] = await read.screenOf(page, OTHER_SIGN.x + 20, SIGN.y);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y - 20, {steps: 3});
    await page.mouse.move(toX, toY + BESIDE, {steps: 3});
    const mark = await marker(page);
    const isLevel = mark?.kind === 'По горизонтали' && mark.name === SIGN.name;
    check('align: a moved sign is level with another', isLevel, mark);
    await shot(page, 'align_moved');
    await page.mouse.up();
    await settle(page);
    const moved = (await signs(page))[1];
    check('align: it is put down there', near(moved.y, SIGN.y), moved);
    check('align: in one step', (await undoN(page)) === before + 1);
    await pointNear(page, [moved.x, moved.y], [2, 2]);
    check('align: nothing is left over it', (await marker(page)) === null, await marker(page));
    await press(page, 'Control+z');
    check('align: one undo takes it back', (await signs(page))[1].y === OTHER_SIGN.y);
  }

  /** A road on a region of 80 km: 50 and 100 m are less than a cell. */
  async function closePoints(page) {
    await addRegions(page, [{name: 'Грубая', rect: {x: 100, y: 100, size: 200}, km: 80}]);
    await ui.runCommand(page, 'road');
    await clickAt(page, ALONE_AT);
    await pointNear(page, ALONE_AT, [APART, BESIDE]);
    check('align: a line in hand once more', (await marker(page))?.name === 'точка 1');
    await page.evaluate(() => window.__kartograf.activate(window.__kartograf.regions()[0]));
    await settle(page);
    const inOther = await marker(page);
    check('align: another map begins without it', !inOther?.name.includes('точка'), inOther);
    const inRegion = () => page.evaluate(() => window.__kartograf.regions()[0].roads);
    await snapOnlyTo(page, 'grid');
    await setStep(page, 'gridStep', 100);
    await ui.runCommand(page, 'road');
    const size = await page.evaluate(() => window.__kartograf.N());
    const placeOf = (metres) => metres.map((v) => ((v + 40000) * size) / 80000);
    await zoomTo(page, placeOf([0, 0]), 24);
    const before = (await inRegion()).length;
    for (const east of [0, 100, 200]) await clickNear(page, placeOf([east, 0]), [3, 3]);
    await ui.runCommand(page, 'river');
    check('close points: the road waits', await page.isVisible('#draftsBtn'));
    await ui.runCommand(page, 'wholeMap');
    await ui.runCommand(page, 'road');
    await page.click('#draftGoOn');
    await press(page, 'Enter');
    const all = await inRegion();
    const pts = all.length > before ? all.at(-1).pts : [];
    const isExact = pts.every(([x], k) => Math.abs(x - placeOf([100 * k, 0])[0]) < 0.0002);
    check('close points: all three stay, each at its step', pts.length === 3 && isExact, pts);
  }

  return {
    firstSettings,
    async all() {
      const page = await withSigns();
      await placing(page);
      await leaving(page);
      await moving(page);
      await closePoints(page);
    },
  };
}

module.exports = {alignmentChecks};
