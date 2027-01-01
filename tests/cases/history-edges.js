// The history where it could change more, less or something else than it says: another document under an open preview,
// the oldest step at the limit, records that an exclusion has brought back, strokes that overlap in part, branches that
// nobody has named, the selection of the view beside, a locked view.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {historySteps, PLACES} = require('../history-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run} = session;
  const steps = historySteps(session);
  const {same, openPanel, names, row, chooseFor, stepLine, branchLine, press} = steps;
  const {placeObject, poiCount, strokeAt, heightsAt, picture} = steps;
  const {A, B, C} = PLACES;
  const LEAST = 30; // steps that a map of 512 cells always keeps

  const poiNames = (page) =>
    page.evaluate(() => window.__kartograf.world().pois.map(({name}) => name));
  const cardText = (page) => page.innerText('#historyCardBody');
  const branchCount = (page) => page.locator('#branchList li').count();
  const setDepth = async (page, depth) => {
    await page.click('.historylimits summary');
    await page.fill('#historyDepth', String(depth));
    await page.press('#historyDepth', 'Tab');
  };
  /** Short strokes in the south, away from the places. */
  const manyStrokes = async (page, count) => {
    for (let k = 0; k < count; k++)
      await strokeAt(page, 170 + (k % 6) * 24, 320 + (Math.floor(k / 6) % 2) * 20, 40);
  };
  const isCardOpen = (page) => page.isVisible('#historyCard');
  /** The heights of a rectangle of cells, row by row. */
  const groundOf = (page, box) =>
    page.evaluate(([x0, y0, x1, y1]) => {
      const heights = [];
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) heights.push(window.__kartograf.elevAt(x, y));
      return heights;
    }, box);
  const whenBuilt = async (page) => {
    await page.waitForFunction(() => document.getElementById('load3d').hidden);
    await page.waitForTimeout(400);
  };

  await run({
    /** Every preview belongs to the document that it was opened for. */
    async documents() {
      const page = await openPanel();
      // a copy of the open map stands for a region: nothing is generated here
      await page.evaluate(() => {
        const app = window.__kartograf;
        const world = {...app.world(), sketch: undefined, atlas: undefined};
        const rect = {x: 0, y: 0, size: world.N};
        app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
      });
      const openRegion = async () => {
        await page.keyboard.press('Control+k');
        await page.keyboard.type('Проба');
        await page.keyboard.press('Enter');
        await settle(page);
      };
      await ui.pickTool(page, 'raise');
      const untouched = await heightsAt(page, [A, B]);
      await strokeAt(page, ...A);
      await page.keyboard.press('Control+z');
      await strokeAt(page, ...B);
      const drawn = await heightsAt(page, [A, B]);
      const cards = {
        exclusion: () => chooseFor(page, stepLine(page, 0), 'Исключить…'),
        merge: () => chooseFor(page, branchLine(page, 1), 'Объединить…'),
      };
      for (const [name, openCard] of Object.entries(cards)) {
        await openCard();
        check(`${name}: the card is open`, await isCardOpen(page), null);
        await openRegion();
        const kind = await page.evaluate(() => window.__kartograf.state().kind);
        check(`${name}: the region is open`, kind === 'region', kind);
        check(`${name}: the card is gone`, !(await isCardOpen(page)), null);
        const inRegion = [await read.undoN(page), await heightsAt(page, [A, B])];
        check(`${name}: the region is as it was`, same(inRegion, [0, untouched]), inRegion);
        await page.click('#backWorld');
        await settle(page);
        const inWorld = [await read.undoN(page), await heightsAt(page, [A, B])];
        check(`${name}: and so is the world`, same(inWorld, [1, drawn]), inWorld);
      }
      await chooseFor(page, branchLine(page, 1), 'Сравнить');
      check('the comparison is open', await page.isVisible('#compareWork'), null);
      await openRegion();
      check('another map ends it', !(await page.isVisible('#compareWork')), null);
    },

    /** The new step of an exclusion pushes the oldest one out, and that is the one that is being taken out. */
    async limit() {
      const page = await openPanel();
      await setDepth(page, LEAST);
      await ui.pickTool(page, 'raise');
      const [before] = await heightsAt(page, [A]);
      await strokeAt(page, ...A);
      const [hill] = await heightsAt(page, [A]);
      await manyStrokes(page, LEAST - 1);
      check('the history is full', (await read.undoN(page)) === LEAST, await read.undoN(page));
      const south = [170, 320];
      const kept = await heightsAt(page, [south]);
      await chooseFor(page, stepLine(page, LEAST - 1), 'Исключить…');
      check('nothing depends on the oldest', /не зависят/.test(await cardText(page)), null);
      await press(page, '#historyGo');
      check('its hill is gone', same(await heightsAt(page, [A]), [before]), null);
      check('the others stay', same(await heightsAt(page, [south]), kept), null);
      check('the depth stays', (await read.undoN(page)) === LEAST, await read.undoN(page));
      check('the step says it', (await names(page))[0].startsWith('Исключено:'), null);
      await page.keyboard.press('Control+z');
      await settle(page);
      check('Ctrl+Z brings it back', same(await heightsAt(page, [A]), [hill]), null);
    },

    /** An object that an exclusion has put back goes with the step that made it, and goes once. */
    async restored() {
      const page = await openPanel();
      const count = await poiCount(page);
      await placeObject(page, 180, 260);
      await page.keyboard.press('Delete');
      await settle(page);
      check('placed and deleted', (await poiCount(page)) === count, await names(page));
      await chooseFor(page, stepLine(page, 0), 'Исключить…');
      await press(page, '#historyGo');
      check('without the deletion it is back', (await poiCount(page)) === count + 1, null);
      await chooseFor(page, stepLine(page, 2), 'Исключить…');
      await press(page, '#historyGo');
      check('without the placing it is gone', (await poiCount(page)) === count, await names(page));
      await page.keyboard.press('Control+z');
      await settle(page);
      check('Ctrl+Z puts it back', (await poiCount(page)) === count + 1, null);
    },

    /** A chain: what an earlier exclusion has taken out does not come back when a later one touches it. */
    async chain() {
      const page = await openPanel();
      const count = await poiCount(page);
      const [flat] = await heightsAt(page, [A]);
      await placeObject(page, 230, 330);
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      await ui.pickTool(page, 'poi');
      await page.mouse.move(...(await read.screenOf(page, 230, 330)));
      await page.mouse.down();
      await page.mouse.move(...(await read.screenOf(page, ...A)), {steps: 5});
      await page.mouse.up();
      await settle(page);
      check('placed, raised, moved', (await read.undoN(page)) === 3, await names(page));
      await chooseFor(page, stepLine(page, 1), 'Исключить…');
      await page.locator('#historyCardBody input[type="checkbox"]').check();
      await press(page, '#historyGo');
      check('the hill is gone', same(await heightsAt(page, [A]), [flat]), null);
      check('the object is in its first place', (await poiCount(page)) === count + 1, null);
      await chooseFor(page, stepLine(page, 3), 'Исключить…');
      await session.shot(page, 'history-chain');
      await press(page, '#historyGo');
      check('without the placing it is gone', (await poiCount(page)) === count, null);
      check('and the hill does not return', same(await heightsAt(page, [A]), [flat]), null);
      check('as one step', (await read.undoN(page)) === 5, await names(page));
      check('all are marked', (await page.locator('#stepList .gone').count()) === 4, null);
    },

    /** Records come back into their own places of the list. */
    async order() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...C);
      await placeObject(page, C[0] - 6, C[1]);
      await placeObject(page, C[0] + 6, C[1]);
      await placeObject(page, 330, 200);
      const before = await poiNames(page);
      await chooseFor(page, stepLine(page, 3), 'Исключить…');
      const boxes = page.locator('#historyCardBody input[type="checkbox"]');
      check('two objects stand on it', (await boxes.count()) === 2, await boxes.count());
      for (const k of [0, 1]) await boxes.nth(k).check();
      await press(page, '#historyGo');
      const fewer = await poiNames(page);
      check('both go with the hill', fewer.length === before.length - 2, fewer);
      await chooseFor(page, stepLine(page, 0), 'Исключить…');
      await press(page, '#historyGo');
      check('and return in their order', same(await poiNames(page), before), {
        before,
        after: await poiNames(page),
      });
    },

    /** Two strokes over each other in part: the choice is about the common cells and nothing else. */
    async overlap() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      const BOX = [120, 140, 340, 300];
      const width = BOX[2] - BOX[0];
      const base = await groundOf(page, BOX);
      await strokeAt(page, ...A);
      const theirs = await groundOf(page, BOX);
      await page.keyboard.press('Control+z');
      const {size} = await read.brush(page);
      await strokeAt(page, A[0] + size / 2, A[1], 500);
      const ours = await groundOf(page, BOX);
      // there and back: the outline of the last stroke is no part of the map and goes with the first move
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+y');
      const seen = await picture(page);
      const isTheirs = (i) => theirs[i] !== base[i];
      const isOurs = (i) => ours[i] !== base[i];
      const isAsked = (i) => isTheirs(i) && isOurs(i) && ours[i] !== theirs[i];
      const cells = [...base.keys()];
      const asked = cells.filter(isAsked);
      const beside = (isOwn) => cells.filter((i) => isOwn(i) && !isAsked(i) && isAsked(i + 1));
      const left = cells.filter((i) => isTheirs(i) && !isOurs(i) && isAsked(i + 1)).length;
      const right = cells.filter((i) => isOurs(i) && !isTheirs(i) && isAsked(i - 1)).length;
      check(
        'the strokes share a part and touch it on both sides',
        asked.length > 0 && left > 0 && right > 0 && beside(isTheirs).length > 0,
        {asked: asked.length, left, right, size, width},
      );
      for (const [label, side] of [
        ['Из ветки', theirs],
        ['Как сейчас', ours],
      ]) {
        await chooseFor(page, branchLine(page, 1), 'Объединить…');
        const text = await cardText(page);
        check(`${label}: one question`, (await page.locator('.sidebox').count()) === 1, text);
        check(`${label}: it tells its size`, new RegExp(`точек: ${asked.length}\\b`).test(text), [
          text,
          asked.length,
        ]);
        await page.getByLabel(label, {exact: true}).check();
        await session.shot(page, `history-overlap-${side === ours ? 'ours' : 'theirs'}`);
        await press(page, '#historyCancel');
        check(`${label}: cancelled`, same(await groundOf(page, BOX), ours), null);
        await chooseFor(page, branchLine(page, 1), 'Объединить…');
        await page.getByLabel(label, {exact: true}).check();
        await press(page, '#historyGo');
        const merged = await groundOf(page, BOX);
        const expected = (i) => {
          if (isAsked(i)) return side[i];
          return isTheirs(i) ? theirs[i] : ours[i];
        };
        const wrong = cells.filter((i) => merged[i] !== expected(i));
        check(`${label}: only the overlap follows the choice`, !wrong.length, wrong.length);
        await page.keyboard.press('Control+z');
        await settle(page);
        check(`${label}: Ctrl+Z restores the ground`, same(await groundOf(page, BOX), ours), null);
        check(`${label}: and the picture`, (await picture(page)) === seen, null);
      }
    },

    /** A branch that nobody has named does not keep the history from its limit; there are twenty at most. */
    async automatic() {
      const page = await openPanel();
      await setDepth(page, LEAST);
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      await page.keyboard.press('Control+z');
      await strokeAt(page, ...B);
      await branchLine(page, 1).locator('.steprow').click();
      await settle(page);
      await manyStrokes(page, LEAST + 1);
      check('the depth is kept', (await read.undoN(page)) === LEAST, await read.undoN(page));
      check('«Основная» has gone', (await branchCount(page)) === 1, await branchCount(page));
      check('nothing to explain', !(await page.isVisible('#historyOver')), null);
      for (let k = 0; k < 22; k++) {
        await page.keyboard.press('Control+z');
        await strokeAt(page, 170 + (k % 6) * 24, 340, 40);
      }
      check('twenty at most', (await branchCount(page)) === 21, await branchCount(page));
    },

    /** A branch with a name stays whole; the panel says that the limit is passed and why. */
    async named() {
      const page = await openPanel();
      await setDepth(page, LEAST);
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      const [hill] = await heightsAt(page, [A]);
      await page.keyboard.press('Control+z');
      await strokeAt(page, ...B);
      await chooseFor(page, branchLine(page, 1), 'Переименовать');
      await page.keyboard.type('Холмы');
      await page.keyboard.press('Enter');
      await manyStrokes(page, LEAST + 2);
      check('the steps under it stay', (await read.undoN(page)) === LEAST + 3, null);
      const note = await page.innerText('#historyOver');
      check('the panel says why', /больше предела[^]*Холмы/.test(note), note);
      const isCut = await page.$eval('#historyOver .steplabel', (label) => {
        const box = label.closest('.panelbody').getBoundingClientRect();
        return label.getBoundingClientRect().right > box.right;
      });
      check('the note fits the panel', !isCut, null);
      await page.locator('#historyOver').scrollIntoViewIfNeeded();
      await session.shot(page, 'history-over');
      await branchLine(page, 1).locator('.steprow').click();
      await settle(page);
      check('the branch is whole', same(await heightsAt(page, [A]), [hill]), null);
      await branchLine(page, 0).locator('.steprow').click();
      await settle(page);
      await chooseFor(page, branchLine(page, 1), 'Удалить…');
      await page.click('#askGo');
      await manyStrokes(page, 1);
      check('without it the limit works', (await read.undoN(page)) === LEAST, null);
      check('and the note is gone', !(await page.isVisible('#historyOver')), null);
    },

    /** A jump puts another object into the place of the selected one: neither view takes it for the old one. */
    async selection() {
      const page = await openPanel();
      await placeObject(page, 200, 220);
      await page.keyboard.press('Delete');
      await settle(page);
      await placeObject(page, 250, 330);
      const count = await poiCount(page);
      await page.click('#vPair');
      await whenBuilt(page);
      const activeView = () => page.evaluate(() => window.__kartograf.pairState().space);
      /** The first press in the other view only makes it active. */
      const pressIn = async (selector) => {
        const box = await page.locator(selector).boundingBox();
        await page.mouse.click(box.x + 30, box.y + box.height - 60);
        await settle(page);
      };
      /** The name of the selected thing; with nothing selected «Свойства» do not even open. */
      const selectedName = async () => {
        if (!(await page.isVisible('#props'))) await page.click('#propsBtn');
        await settle(page);
        const name = (await page.isVisible('#cardName')) ? await page.inputValue('#cardName') : '';
        await ui.closeProps(page);
        return name;
      };
      const pressDelete = async () => {
        await page.locator('#view').focus();
        await page.keyboard.press('Delete');
        await settle(page);
      };
      if ((await activeView()) !== 'map') await pressIn('#view');
      await ui.pickTool(page, 'select');
      await page.mouse.click(...(await read.screenOf(page, 250, 330)));
      await settle(page);
      check('the second object is selected', (await selectedName()) !== '', null);
      await pressIn('#view3d');
      check('3D is active', (await activeView()) === 'scene', await activeView());
      await row(page, 2).click();
      await whenBuilt(page);
      check('the first object is back', (await poiCount(page)) === count, await names(page));
      await pressIn('#view');
      check('the map is active', (await activeView()) === 'map', await activeView());
      const name = await selectedName();
      check('it has nothing selected', name === '', name);
      await pressDelete();
      check('Delete deletes nothing', (await poiCount(page)) === count, null);
      await page.mouse.click(...(await read.screenOf(page, 200, 220)));
      await settle(page);
      check('the first object is selected', (await selectedName()) !== '', null);
      await row(page, 0).click();
      await settle(page);
      await pressDelete();
      check('the active view is as careful', (await poiCount(page)) === count, null);
      await page.mouse.click(...(await read.screenOf(page, 250, 330)));
      await pressDelete();
      check('a chosen object is deleted', (await poiCount(page)) === count - 1, null);
    },

    /** Merging changes the map, so a view for looking refuses it, before the card and under it. */
    async locked() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      await page.keyboard.press('Control+z');
      await strokeAt(page, ...B);
      const drawn = await heightsAt(page, [A, B]);
      await page.click('#vPair');
      await whenBuilt(page);
      await chooseFor(page, branchLine(page, 1), 'Объединить…');
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      await settle(page);
      await press(page, '#historyGo');
      const reason = await page.innerText('#blockedText');
      check('the button of the card says why not', /только для просмотра/.test(reason), reason);
      check('nothing is merged', same(await heightsAt(page, [A, B]), drawn), null);
      check('and no step', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.click('#historyCancel');
      await branchLine(page, 1).locator('.panebtn').click();
      const item = page.locator('#menuPopover button', {hasText: 'Объединить…'});
      const isBlocked = await item.getAttribute('aria-disabled');
      check('the menu refuses it too', isBlocked === 'true', isBlocked);
    },
  });
})();
