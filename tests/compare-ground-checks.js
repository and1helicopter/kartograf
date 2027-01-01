// The comparison of two maps with the same ground: near by, where the open map alone has the fine relief of «Детально»,
// and in a region, where the path stands over the map. Only a sign is moved or put.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');
const {
  structureSteps,
  putObjects,
  addRegions,
  differenceOf,
  OBJECTS,
} = require('./structure-steps');
const {looksSteps} = require('./looks-steps');

const SAME = 0.03; // the share of pixels that may differ on the same ground
const SIGN_PLACES = [
  [180, 200],
  [200, 185],
  [215, 170],
];
const STRIP = 240; // px, the side of the land that is looked at

function compareGroundChecks(session) {
  const {check, shot} = session;
  const {open, drag, eye} = structureSteps(session);
  const {mapState, compareBy, summary, scene3d} = looksSteps();

  const takeStrip = async (page, clip) => (await page.screenshot({clip})).toString('base64');
  /** The strip once it has stopped changing: the fine relief comes in several pictures. */
  async function stillStrip(page, clip, isReady = () => true) {
    let last = await takeStrip(page, clip);
    for (let k = 0; k < 40; k++) {
      await page.waitForTimeout(700);
      const next = await takeStrip(page, clip);
      if (next === last && k > 3 && (await isReady(next))) break;
      last = next;
    }
    return last;
  }
  const atEdge = async (page, key) => {
    await page.focus('#pastWipe');
    await page.keyboard.press(key);
    await settle(page);
  };
  /** The same strip in the whole earlier and in the whole present map. */
  async function bothStrips(page, clip) {
    await atEdge(page, 'Home');
    const now = await stillStrip(page, clip);
    await atEdge(page, 'End');
    return [await stillStrip(page, clip), now];
  }
  const isToldCoarse = (page) =>
    page.evaluate(() => document.getElementById('compareCoarse')?.checkVisibility() === true);

  async function withMovedSign(deviceScaleFactor) {
    const page = await open({size: [1366, 768], deviceScaleFactor});
    await ui.closeStructure(page);
    await putObjects(page, OBJECTS);
    await ui.closeProps(page);
    await ui.pickTool(page, 'poi');
    await drag(page, SIGN_PLACES[0], SIGN_PLACES[1]);
    await drag(page, SIGN_PLACES[1], SIGN_PLACES[2]);
    await page.keyboard.press('Control+z');
    await ui.pickTool(page, 'select');
    await ui.closeProps(page);
    await settle(page);
    return page;
  }
  const showDetail = async (page, isShown) => {
    await ui.openLayers(page);
    await eye(page, 'dpOn').setChecked(isShown);
    await ui.closeStructure(page);
    await settle(page);
  };

  /** The same ground held and let go, and in two pictures. */
  async function otherWays(page, clip) {
    await compareBy(page, 'По нажатию');
    const free = await stillStrip(page, clip);
    await page.focus('#compareHold');
    await page.keyboard.down('Space');
    await settle(page);
    const held = await differenceOf(page, [free, await stillStrip(page, clip)]);
    await page.keyboard.up('Space');
    check('near: holding changes no ground', held < SAME, held);

    await compareBy(page, 'Две картины');
    const half = await page.locator('#pastView').boundingBox();
    const beside = {...clip, x: Math.round(half.x + half.width / 2 - 60)};
    const past = await stillStrip(page, beside);
    const shift = await page.evaluate(() => {
      const left = (id) => document.getElementById(id).getBoundingClientRect().left;
      return left('view') - left('pastView');
    });
    const now = await stillStrip(page, {...beside, x: beside.x + shift});
    const pair = await differenceOf(page, [past, now]);
    check('near: two pictures have one ground', pair < SAME, [pair, shift]);
    await shot(page, 'near_pair');
    await compareBy(page, 'Шторка');
  }

  /** Near by both maps are drawn alike, and the layer comes back as it was. */
  async function fineGround(deviceScaleFactor = 1) {
    const page = await withMovedSign(deviceScaleFactor);
    const before = await mapState(page);
    await ui.runCommand(page, 'compareMap');
    await page.uncheck('#compareMarks');
    check('near: the ground is the same', /Земля одинаковая/.test(await summary(page)));
    check('near: nothing is left out from afar', !(await isToldCoarse(page)));
    const body = await page.locator('#mapBody').boundingBox();
    const middle = body.x + body.width / 2;
    const clip = {
      x: Math.round(middle - 60),
      y: Math.round(body.y + 180),
      width: STRIP,
      height: STRIP,
    };
    await page.mouse.move(middle + 40, body.y + 300);
    for (let k = 0; k < 4; k++) {
      await page.mouse.wheel(0, -240);
      await settle(page);
    }
    await page.waitForTimeout(4000); // on a page that draws it, the fine relief would be there
    const share = await differenceOf(page, await bothStrips(page, clip));
    check('near: the same ground looks the same', share < SAME, share);
    check('near: the panel says what is left out', await isToldCoarse(page));
    await shot(page, 'near_wipe');

    await otherWays(page, clip);
    await ui.openLayers(page);
    check('near: the choice of the layer stays', await eye(page, 'dpOn').isChecked());
    await ui.closeStructure(page);
    await showDetail(page, false);
    check('near: a hidden layer is not left out', !(await isToldCoarse(page)));
    const hidden = await differenceOf(page, await bothStrips(page, clip));
    check('near: without the layer the same too', hidden < SAME, hidden);
    await showDetail(page, true);

    await movedSign(page);
    await detailAfter(page, clip);
    check('near: map, step and redo as before', (await mapState(page)) === before);
  }

  /** What really differs has to be seen as different. */
  async function movedSign(page) {
    await ui.runCommand(page, 'wholeMap');
    await settle(page);
    const [x, y] = await read.screenOf(page, ...SIGN_PLACES[1]);
    const clip = {x: Math.round(x - 14), y: Math.round(y - 14), width: 28, height: 28};
    const share = await differenceOf(page, await bothStrips(page, clip));
    check('a moved sign is another picture', share > 0.1, share);
  }

  /** After the comparison the fine relief is back, also after another view. */
  async function detailAfter(page, strip) {
    await page.click('#compareEnd');
    await settle(page);
    const body = await page.locator('#mapBody').boundingBox();
    await page.mouse.move(body.x + body.width / 2, body.y + 300);
    for (let k = 0; k < 4; k++) {
      await page.mouse.wheel(0, -240);
      await settle(page);
    }
    await page.mouse.move(2, 500);
    await showDetail(page, false);
    const coarse = await stillStrip(page, strip);
    await showDetail(page, true);
    const isFine = async (one) => (await differenceOf(page, [coarse, one])) > 0.2;
    // a coarser picture stands in for the fine one until that is finished
    const isFinished = async (one) =>
      (await page.evaluate(() => window.__kartograf.dp().cur && !window.__kartograf.dp().first)) &&
      isFine(one);
    const fine = await stillStrip(page, strip, isFinished);
    check('after: the fine relief is back', await isFine(fine));
    await shot(page, 'near_after');
    await ui.runCommand(page, 'compareMap');
    await page.click('#v3d');
    await scene3d(page);
    await page.click('#v2d');
    await settle(page);
    check('after 3D: still left out', await isToldCoarse(page));
    await page.click('#compareEnd');
    await settle(page);
    const again = await stillStrip(page, strip, isFinished);
    const share = await differenceOf(page, [fine, again]);
    await shot(page, 'near_again');
    check('after: and once more after another comparison', share < SAME, share);
  }

  /** The names of the two maps and what stands at the top of the map: none lies on another one. */
  const overlaps = (page) =>
    page.evaluate(() => {
      const body = document.getElementById('mapBody').getBoundingClientRect();
      const seen = (one) => one.checkVisibility();
      const notes = [...document.querySelectorAll('#mapNotes > *')].filter(seen);
      const tags = ['pastTag', 'nowTag'].map((id) => document.getElementById(id));
      const isOver = (a, b) =>
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const faults = [];
      for (const tag of tags) {
        const box = tag.getBoundingClientRect();
        if (!seen(tag)) faults.push(`${tag.id} is hidden`);
        if (box.left < body.left || box.right > body.right) faults.push(`${tag.id} is cut`);
        for (const note of notes)
          if (isOver(box, note.getBoundingClientRect()))
            faults.push(`${tag.id} under ${note.className}`);
      }
      if (!notes.length) faults.push('there is no path');
      const around = document.querySelector('.crumbaround').getBoundingClientRect();
      const [x, y] = [(around.left + around.right) / 2, (around.top + around.bottom) / 2];
      if (!document.elementFromPoint(x, y)?.closest('.crumbaround'))
        faults.push('no press on the path');
      return faults;
    });

  async function besidePath() {
    const page = await open({size: [1366, 768], deviceScaleFactor: 1});
    await putObjects(page, OBJECTS);
    await addRegions(page, [{name: 'Долина', rect: {x: 200, y: 200, size: 100}}]);
    await ui.openPlaces(page);
    await settle(page);
    const row = page.locator('#placeList .arearow', {hasText: 'Долина'});
    await row.locator('.areaopen').click();
    await page.waitForTimeout(1500);
    await ui.closeStructure(page);
    await ui.pickTool(page, 'poi');
    await page.mouse.click(600, 400);
    await settle(page);
    await ui.pickTool(page, 'select');
    await ui.closeProps(page);
    await ui.runCommand(page, 'compareMap');
    await settle(page);
    for (const width of [1366, 960]) {
      await page.setViewportSize({width, height: width > 1000 ? 768 : 800});
      await page.waitForTimeout(300);
      // in a narrow window the panel is put away: the command takes it out again
      if (!(await page.isVisible('#compareWays'))) await ui.runCommand(page, 'compareMap');
      await settle(page);
      for (const way of ['Шторка', 'Две картины']) {
        await compareBy(page, way);
        await page.waitForTimeout(300);
        const faults = await overlaps(page);
        check(`in a region, ${width}, ${way}: the names can be read`, !faults.length, faults);
        await shot(page, `region_${width}_${way === 'Шторка' ? 'wipe' : 'pair'}`);
      }
    }
  }
  return {fineGround, besidePath};
}

module.exports = {compareGroundChecks};
