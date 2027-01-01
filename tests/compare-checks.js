// The panel «Сравнение»: an earlier step or a version beside the open map. Signs are moved and the heights that differ are
// numbers put into the open map: nothing is painted. Storage is simulated.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');
const {structureSteps, putObjects, OBJECTS} = require('./structure-steps');
const {looksSteps} = require('./looks-steps');
const {historySteps} = require('./history-steps');

const LAPTOP = {size: [1366, 768], deviceScaleFactor: 1};
const RING = {type: 'ring', name: 'Кольцо А', x: 230, y: 330};

function compareChecks(session) {
  const {check, shot} = session;
  const {open, drag, lookAt, openTree, openKind, treeRow} = structureSteps(session);
  const {note, mapState, scene3d, compared, compareBy, summary} = looksSteps();
  const {chooseFor, stepLine} = historySteps(session);

  /* ---------- history: an earlier step or a version beside the open map ---------- */

  const OLD_PLACE = [180, 200];
  const NEW_PLACE = [200, 185];
  const LAST_PLACE = [215, 170];

  /**
   * Two moves of a sign, the second one taken back, so there is a step to do again. The raised ground is a fixture put
   * into the open map: nothing is painted.
   */
  async function moveAndUndo(page) {
    await ui.pickTool(page, 'poi');
    await drag(page, OLD_PLACE, NEW_PLACE);
    await page.evaluate(() => {
      const {elev, N} = window.__kartograf.world();
      for (let y = 240; y < 260; y++) for (let x = 240; x < 270; x++) elev[y * N + x] += 40;
    });
    await drag(page, NEW_PLACE, LAST_PLACE);
    await page.keyboard.press('Control+z');
    await ui.pickTool(page, 'select');
  }

  async function ways(page) {
    await page.mouse.move(2, 500);
    check('a border between the two', (await compared(page)) === 'wipe true true true');
    await page.uncheck('#compareMarks');
    await page.focus('#pastWipe');
    await page.keyboard.press('Home');
    await settle(page);
    const now = await lookAt(page, ...NEW_PLACE);
    await page.keyboard.press('End');
    await settle(page);
    const before = await lookAt(page, ...NEW_PLACE);
    check('the whole earlier map', before !== now);
    await page.keyboard.press('Home');
    await settle(page);
    check('the whole present map', (await lookAt(page, ...NEW_PLACE)) === now);
    await page.dblclick('#pastWipe');
    await settle(page);
    const wipe = await page.locator('#pastWipe').boundingBox();
    await page.mouse.move(wipe.x + 12, wipe.y + 200);
    await page.mouse.down();
    await page.mouse.move(wipe.x + 130, wipe.y + 200, {steps: 4});
    await page.mouse.up();
    await settle(page);
    const moved = await page.locator('#pastWipe').boundingBox();
    check('the border is dragged', Math.abs(moved.x - wipe.x - 118) < 4, moved.x - wipe.x);
    await page.check('#compareMarks');
    await shot(page, 'compare_wipe');

    await compareBy(page, 'По нажатию');
    check('nothing is held yet', (await compared(page)) === 'hold false false false');
    const hold = await page.locator('#compareHold').boundingBox();
    await page.mouse.move(hold.x + 20, hold.y + 20);
    await page.mouse.down();
    await settle(page);
    check('held: the earlier map', (await compared(page)) === 'hold true true false');
    await shot(page, 'compare_hold');
    await page.mouse.up();
    await settle(page);
    check('let go: the present one', (await compared(page)) === 'hold false false false');
    await page.focus('#compareHold');
    await page.keyboard.down('Space');
    await settle(page);
    check('held with a key', (await compared(page)) === 'hold true true false');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await settle(page);
    check('another window lets it go', (await compared(page)) === 'hold false false false');
    await page.keyboard.up('Space');

    await compareBy(page, 'Две картины');
    check('two pictures', (await compared(page)) === 'pair true true false');
    const sizes = await page.evaluate(() =>
      ['pastView', 'view'].map((id) => document.getElementById(id).getBoundingClientRect().width),
    );
    check('of one size', Math.abs(sizes[0] - sizes[1]) < 2, sizes);
    const zoom = await page.textContent('#hudZoom');
    const left = await page.locator('#pastView').boundingBox();
    await page.mouse.move(left.x + 200, left.y + 200);
    await page.mouse.wheel(0, -240);
    await settle(page);
    check('the left one zooms both', (await page.textContent('#hudZoom')) !== zoom);
    await shot(page, 'compare_pair');
  }

  const isAt = (one, other) => one.every((value, k) => Math.abs(value - other[k]) < 1.5);
  /** To 3D alone and back, twice. */
  async function visitScene(page) {
    for (let k = 0; k < 2; k++) {
      await page.click('#v3d');
      await scene3d(page);
      await page.click('#v2d');
      await settle(page);
    }
  }
  /** Going to 3D and back moves the 2D map by nothing; what the person has moved stays moved. */
  async function pairPlaces(page) {
    const place = () => read.screenOf(page, 256, 256);
    await page.click('#compareEnd'); // the panel gives its room to the map too
    await settle(page);
    const before = await place();
    await ui.runCommand(page, 'compareMap');
    await compareBy(page, 'Шторка');
    const alone = await place();
    await compareBy(page, 'Две картины');
    const beside = await place();
    check('two pictures keep the middle in a half', !isAt(alone, beside), [alone, beside]);
    await visitScene(page);
    check('two ways to 3D and back move nothing', isAt(await place(), beside), await place());
    await compareBy(page, 'Шторка');
    check('nor does one picture after them', isAt(await place(), alone), await place());

    await compareBy(page, 'Две картины');
    await page.click('#compareEnd');
    await settle(page);
    check('the end puts the map where it was', isAt(await place(), before), [
      before,
      await place(),
    ]);

    await ui.runCommand(page, 'compareMap');
    await settle(page);
    const body = await page.locator('#pastView').boundingBox();
    await page.mouse.move(body.x + 200, body.y + 250);
    await page.mouse.down();
    await page.mouse.move(body.x + 240, body.y + 230, {steps: 3});
    await page.mouse.up();
    await page.mouse.wheel(0, -120);
    await settle(page);
    const moved = await place();
    check('the map is moved and zoomed', !isAt(moved, beside), moved);
    await visitScene(page);
    check('and stays so after 3D', isAt(await place(), moved), [moved, await place()]);
    await page.setViewportSize({width: 1566, height: 768});
    await settle(page);
    const wider = await place();
    check('a wider window gives each a half of it', isAt(wider, [moved[0] + 150, moved[1]]), wider);
    await page.setViewportSize({width: 1366, height: 768});
    await settle(page);
    check('and takes it back', isAt(await place(), moved), [moved, await place()]);
    await compareBy(page, 'Шторка');
    const quarter = beside[0] - alone[0];
    const ended = await place();
    check('what was moved stays moved', isAt(ended, [moved[0] - quarter, moved[1]]), ended);
  }

  /** The version has been made in the usual style: the same style is not told, another one is. */
  async function otherStyle(page) {
    const compareVersion = async () => {
      await chooseFor(page, page.locator('#versionList li').first(), 'Сравнить на карте');
      await page.waitForSelector('#compareWork', {state: 'visible'});
      return summary(page);
    };
    const same1 = await compareVersion();
    check('the same style is not told', !/Стиль карты тоже/.test(same1), same1);
    await page.click('#compareEnd');
    await ui.runCommand(page, 'mapStyle');
    await page.locator('#styleCards .stylecard[aria-pressed="false"]').first().click();
    await settle(page);
    await page.keyboard.press('Escape');
    await settle(page);
    const other = await compareVersion();
    check('another style of a version is told', /Стиль карты тоже/.test(other), other);
    await shot(page, 'compare_style');
    await page.click('#compareEnd');
    await settle(page);
  }

  /** Edits without a step of their own, and a line that waits. */
  async function steplessEdits(page) {
    const ended = async (title) => {
      await settle(page);
      check(`${title} ends the comparison`, !(await page.isVisible('#compareWork')));
      const told = (await page.locator('#compareEnded').count())
        ? await page.innerText('#compareEnded')
        : '';
      check(`${title}: the panel says why`, /Карта изменилась/.test(told), told);
    };
    const compareAgain = async () => {
      if (await page.isVisible('#compare')) await page.click('#compare [data-panel-close]');
      await ui.runCommand(page, 'compareMap');
      await settle(page);
      check('compared again', await page.isVisible('#compareWork'));
    };
    await compareAgain();
    const count = await read.undoN(page);
    await ui.openProject(page);
    await page.fill('#worldKm', '80');
    await page.press('#worldKm', 'Tab');
    await page.keyboard.press('Escape');
    check('the size makes no step', (await read.undoN(page)) === count);
    await ended('another size of the world');

    await ui.pickTool(page, 'plot');
    await ui.openPropsTab(page, 'tool');
    const name = page.locator('#toolBody [data-pname="0"]');
    await name.fill('Поле Б');
    await settle(page);
    await compareAgain();
    await ui.openPropsTab(page, 'tool');
    await name.fill('Поле В');
    await settle(page);
    const isRefused = (await name.inputValue()) === 'Поле Б';
    check('the 2D view refuses a name', isRefused, await name.inputValue());
    check('and the comparison goes on', await page.isVisible('#compareWork'));
    await ui.pickTool(page, 'select');

    // the 3D view may edit meanwhile
    await page.click('#vPair');
    await scene3d(page);
    await page.click('#view3d', {position: {x: 120, y: 60}});
    await openTree(page);
    await openKind(page, 'Значки и места');
    await treeRow(page, 'Кольцо А').locator('.treename').click();
    await ui.openPropsTab(page, 'selection');
    await ui.setSlider(page, 'pD', 1000);
    await settle(page);
    const turned = await read.undoN(page);
    await compareAgain();
    await ui.openPropsTab(page, 'selection');
    await ui.setSlider(page, 'pD', 1200);
    await settle(page);
    check('a size joins the open step', (await read.undoN(page)) === turned);
    await ended('a size that joins a step');
    await page.click('#v2d');
  }

  async function keptDraft(page) {
    await ui.pickTool(page, 'road');
    await page.mouse.click(...(await read.screenOf(page, 210, 300)));
    await page.mouse.click(...(await read.screenOf(page, 240, 310)));
    await settle(page);
    check('a line is in hand', await page.isVisible('#draftDone'));
    await ui.runCommand(page, 'compareMap');
    await settle(page);
    await page.keyboard.press('Escape');
    await settle(page);
    check('Esc ends the comparison first', !(await page.isVisible('#compare')));
    check('the line waits', await page.isVisible('#draftDone'));
    await page.keyboard.press('Escape');
    await settle(page);
    await ui.pickTool(page, 'select');
  }

  async function guards(page) {
    await compareBy(page, 'Шторка');
    await ui.pickTool(page, 'poi');
    const places = await page.evaluate(() => window.__kartograf.state().pois);
    await page.mouse.click(...(await read.screenOf(page, 300, 300)));
    await settle(page);
    check(
      'the map is only looked at',
      (await page.evaluate(() => window.__kartograf.state().pois)) === places,
    );
    check('and it says why', /Идёт сравнение/.test(await note(page)), await note(page));
    await page.keyboard.press('Escape');
    await settle(page);
    check('Esc ends it', !(await page.isVisible('#compare')) && (await compared(page))[0] === ' ');
    await ui.pickTool(page, 'select');
  }

  async function fromHistory(page) {
    await ui.runCommand(page, 'versions');
    await chooseFor(page, stepLine(page, 0), 'Сравнить с открытой картой');
    check('the step to do again can be looked at', await page.isVisible('#compareWork'));
    await page.click('#compareEnd');
    await settle(page);
  }

  async function withVersion(page) {
    await page.click('#versionsTab');
    await page.click('#versionNew');
    await page.fill('#nameText', '<i>Было</i>');
    await page.press('#nameText', 'Enter');
    await page.waitForSelector('#versionList [data-version]');
    await page.click('#stepsTab');
    await page.keyboard.press('Control+y');
    await settle(page);
    await page.click('#versionsTab');
    await chooseFor(page, page.locator('#versionList li').first(), 'Сравнить на карте');
    await page.waitForSelector('#compareWork', {state: 'visible'});
    const chosen = await page.$eval('#compareRef', (list) => list.selectedOptions[0].textContent);
    check('a version by its name', chosen.startsWith('<i>Было</i>'), chosen);
    check('it tells what has moved', /другие 1/.test(await summary(page)), await summary(page));
    await page.click('#undoBtn');
    await settle(page);
    check('going through the history ends it', !(await page.isVisible('#compareWork')));
    check('and the panel stays', await page.isVisible('#compare'));
  }

  /** A locked view, the 3D view in a window of its own, and another map. A copy of the open map stands for a region. */
  async function elsewhere(page) {
    await page.click('#vPair');
    await scene3d(page);
    if (await page.isVisible('#compare')) await page.click('#compare [data-panel-close]');
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    const before = await mapState(page);
    await ui.runCommand(page, 'compareMap');
    await settle(page);
    await compareBy(page, 'Шторка');
    check('a locked view can be compared', await page.isVisible('#pastWipe'));
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    check('with 3D in another window too', (await compared(page)) === 'wipe true true true');
    await shot(page, 'compare_detached');
    await other.close();
    await page.waitForTimeout(400);
    check('and after it has come home', await page.isVisible('#pastWipe'));
    check('none of it is an edit', (await mapState(page)) === before);
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await page.click('#v2d');

    await page.evaluate(() => {
      const app = window.__kartograf;
      const world = {...app.world(), sketch: undefined, atlas: undefined};
      const rect = {x: 0, y: 0, size: world.N};
      app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
    });
    check('still compared in 2D', await page.isVisible('#compareWork'));
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Проба');
    await page.keyboard.press('Enter');
    await settle(page);
    const kind = await page.evaluate(() => window.__kartograf.state().kind);
    check('another map is open', kind === 'region', kind);
    check('which ends the comparison', (await compared(page)) === ' false false false');
    check('and the panel waits for a choice', await page.isVisible('#compareIdle'));
    await page.selectOption('#compareRef', {index: 1});
    await page.waitForFunction(() =>
      /сравнить нечего/.test(document.getElementById('toast').textContent),
    );
    check('a version without this map is not compared', !(await page.isVisible('#compareWork')));
  }

  async function history() {
    const page = await open(LAPTOP);
    await putObjects(page, {...OBJECTS, pois: [...OBJECTS.pois, RING]});
    await ui.closeProps(page);
    await ui.runCommand(page, 'compareMap');
    check('nothing to compare yet', await page.isVisible('#compareNone'));
    await page.click('#compare [data-panel-close]');
    await moveAndUndo(page);
    const before = await mapState(page);
    await ui.runCommand(page, 'compareMap');
    await settle(page);
    check('the step before is chosen', await page.isVisible('#compareWork'));
    const text = await summary(page);
    check('the ground was lower', /ниже/.test(text) && /40 м/.test(text), text);
    check('the tolerance is told', /0,5 м/.test(text), text);
    check('one object is another one', /другие 1/.test(text), text);
    await ways(page);
    await pairPlaces(page);
    await guards(page);
    await fromHistory(page);
    check('map, step and redo are the same', (await mapState(page)) === before, [
      before,
      await mapState(page),
    ]);
    await withVersion(page);
    await otherStyle(page);
    await steplessEdits(page);
    await keptDraft(page);
    await elsewhere(page);
  }
  return {history};
}

module.exports = {compareChecks};
