// «Свойства» of areas: parents in hierarchies, operations over outlines with a preview, points and borders, and parameters
// that come from a parent. The areas are plain records; the ground is never changed.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square} = require('../structure-steps');

const AREAS = [
  {type: 'custom', name: 'Пояс', pts: square(180, 180, 80)},
  {type: 'custom', name: 'Долина', pts: square(200, 200, 30)},
  {type: 'custom', name: 'Остров', pts: square(250, 190, 40)},
];

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const row = (page, name) =>
    page.locator('#placeList .arearow', {has: page.locator(`.treename >> text="${name}"`)});
  const pick = async (page, name, options) => {
    await row(page, name).locator('.treename').click(options);
    await settle(page);
    await ui.openProps(page); // there is nothing in it before something is selected
    await settle(page);
  };
  /** The areas of the open world by name. */
  const areas = (page) =>
    page.evaluate(() =>
      Object.fromEntries(window.__kartograf.world().zones.map((zone) => [zone.name, zone])),
    );
  const ground = (page) =>
    page.evaluate(() =>
      window.__kartograf.world().elev.reduce((sum, h) => (sum * 31 + h) % 1e9, 7),
    );
  const choose = async (page, id, label) => {
    await page.selectOption(`#${id}`, {label});
    await settle(page);
  };
  const press = async (page, id) => {
    await page.click(`#${id}`);
    await settle(page);
  };
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.innerText('#blockedText') : '';
  const undo = async (page) => {
    await page.click('#undoBtn');
    await settle(page);
  };
  const openAreas = async (lists = {}) => {
    const page = await steps.open();
    await putObjects(page, {zones: AREAS, ...lists});
    await ui.openPlaces(page);
    await settle(page);
    return page;
  };
  const openSection = async (page, key) => {
    const section = page.locator(`[data-section="${key}"]`);
    if ((await section.getAttribute('open')) === null) await section.locator('summary').click();
    await settle(page);
  };
  const sourceOf = (page, key) => page.innerText(`[data-rule="${key}"] .arearulesource`);

  async function hierarchy() {
    const page = await openAreas();
    const before = await ground(page);
    await pick(page, 'Долина');
    await choose(page, 'parent-geo', 'Пояс');
    await page.selectOption('#placeList .areachoice select >> nth=0', 'geo');
    await settle(page);
    const level = await row(page, 'Долина').getAttribute('aria-level');
    const top = await row(page, 'Пояс').getAttribute('aria-level');
    check('the tree shows the parent', +level === +top + 1, {level, top});
    await pick(page, 'Пояс');
    await choose(page, 'parent-geo', 'Долина');
    check('a circle is refused with the reason', /круг/.test(await note(page)), await note(page));
    check('and nothing is written', (await page.inputValue('#parent-geo')) === '');
    await choose(page, 'childChoice', 'Сдвинуть и растянуть вместе с ним');
    await press(page, 'editPoints');
    const steps0 = await read.undoN(page);
    await page.fill('#areaScale', '50');
    await page.press('#areaScale', 'Enter');
    await settle(page);
    const now = await areas(page);
    const size = ({pts}) => pts[1][0] - pts[0][0];
    check('the child is scaled with the parent', size(now['Пояс']) === 40 && size(now['Долина']) === 15, now); // prettier-ignore
    check('one step', (await read.undoN(page)) === steps0 + 1);
    check('the ground stays', (await ground(page)) === before);
    await shot(page, 'hierarchy');
    await undo(page);
    check('undo brings both back', size((await areas(page))['Долина']) === 30);
  }

  async function contours() {
    const page = await openAreas();
    await pick(page, 'Остров');
    await pick(page, 'Пояс', {modifiers: ['Control']});
    await press(page, 'contour-union');
    check(
      'a preview with the sizes',
      /Площадь: было/.test(await page.innerText('#contourPlanText')),
    );
    check('nothing is changed yet', Object.keys(await areas(page)).length === 3);
    await shot(page, 'preview');
    await press(page, 'contourApply');
    const joined = await areas(page);
    check('two areas are one', Object.keys(joined).length === 2 && joined['Пояс'].pts.length === 8, joined); // prettier-ignore
    check('in one step', (await read.undoN(page)) === 1);
    await undo(page);
    check('undo brings them back', Object.keys(await areas(page)).length === 3);
    await pick(page, 'Долина');
    await pick(page, 'Пояс', {modifiers: ['Control']});
    await press(page, 'contour-hole');
    await press(page, 'contourApply');
    check('a hole', (await areas(page))['Пояс'].holes?.length === 1);
    await pick(page, 'Остров');
    await press(page, 'editPoints');
    await steps.drag(page, [290, 230], [300, 245]);
    const moved = (await areas(page))['Остров'].pts[2];
    check(
      'a point is dragged',
      Math.abs(moved[0] - 300) < 1 && Math.abs(moved[1] - 245) < 1,
      moved,
    );
    await steps.drag(page, moved, [270, 150]);
    check('a crossing is taken back', /пересекает/.test(await note(page)), await note(page));
    await page.click('#borderLocked');
    await settle(page);
    await steps.drag(page, moved, [310, 250]);
    check('a locked border is kept', /Граница заблокирована/.test(await note(page)), await note(page)); // prettier-ignore
    await shot(page, 'points');
  }

  async function inherit() {
    const road = {pts: [[205, 210], [225, 215]], width: 6}; // prettier-ignore
    const page = await openAreas({roads: [road]});
    await pick(page, 'Долина');
    await choose(page, 'parent-politics', 'Пояс');
    await pick(page, 'Пояс');
    await openSection(page, 'rules');
    await choose(page, 'rule-outline', 'Толстый');
    check('an own value', /Своё значение/.test(await sourceOf(page, 'outline')));
    await pick(page, 'Долина');
    const given = await sourceOf(page, 'outline');
    check('the source of an inherited one', /Унаследовано от «Пояс» \(Политическая\)/.test(given), given); // prettier-ignore
    check('and its value', (await page.inputValue('#rule-outline')) === 'bold');
    await choose(page, 'rule-outline', 'Сплошной');
    check('an own one replaces it', /Своё, заменяет «Пояс»/.test(await sourceOf(page, 'outline')));
    await press(page, 'inherit-outline');
    check('inherited again', (await page.inputValue('#rule-outline')) === 'bold');
    await page.click('#kind-roads');
    await settle(page);
    check('a conflict is listed', (await page.locator('.areaconflicts button').count()) === 1);
    await shot(page, 'rules');
    await pick(page, 'Пояс');
    await choose(page, 'rule-lock', 'Запрещена');
    await pick(page, 'Долина');
    await press(page, 'dropSelected');
    check('an inherited lock holds', /параметром области «Пояс»/.test(await note(page)), await note(page)); // prettier-ignore
    check('nothing is deleted', Object.keys(await areas(page)).length === 3);
    await openSection(page, 'heights');
    await openSection(page, 'numbers');
    check('numbers', /Периметр/.test(await page.innerText('.areanumbers')));
  }

  await run({hierarchy, contours, inherit});
})();
