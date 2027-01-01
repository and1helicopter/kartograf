// The history of a document: steps, the way back and forward, continuations that are kept as branches, taking one step
// out, comparing and merging, the depth, and the panel «История и версии». The ground is judged by the heights under
// real strokes and by the picture of the map.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {historySteps, PLACES} = require('../history-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run} = session;
  const {
    same,
    open,
    openPanel,
    labels,
    names,
    row,
    chooseFor,
    stepLine,
    branchLine,
    press,
    placeObject,
    poiCount,
    strokeAt,
    heightsAt,
    picture,
  } = historySteps(session);
  const {A, B, C} = PLACES;

  await run({
    async steps() {
      const page = await open();
      await ui.pickTool(page, 'raise');
      const heights = [await heightsAt(page, [A, B, C])];
      const pictures = [await picture(page)];
      for (const place of [A, B, C]) {
        await strokeAt(page, ...place);
        heights.push(await heightsAt(page, [A, B, C]));
        pictures.push(await picture(page));
      }
      check(
        'three strokes are three steps',
        (await read.undoN(page)) === 3,
        await read.undoN(page),
      );
      check('each changed its place', new Set(heights.map(String)).size === 4, heights);
      await page.keyboard.press('Control+z');
      check('a key takes one back', same(await heightsAt(page, [A, B, C]), heights[2]), null);
      const twoStrokes = await picture(page);
      await page.click('#undoBtn');
      check('the button takes one back', same(await heightsAt(page, [A, B, C]), heights[1]), null);
      await page.keyboard.press('Control+z');
      check('all are taken back', same(await heightsAt(page, [A, B, C]), heights[0]), null);
      check('the first picture is back', (await picture(page)) === pictures[0], null);
      check('nothing more to undo', await page.isDisabled('#undoBtn'), null);
      await page.click('#redoBtn');
      await page.keyboard.press('Control+y');
      check('two steps forward', same(await heightsAt(page, [A, B, C]), heights[2]), null);
      await page.keyboard.press('Control+Shift+z');
      check('and the last one', same(await heightsAt(page, [A, B, C]), heights[3]), null);
      await page.keyboard.press('Control+z');
      check('the picture is the same each time', (await picture(page)) === twoStrokes, null);
      await page.keyboard.press('Control+y');
      check('nothing more to redo', await page.isDisabled('#redoBtn'), null);

      const before = await poiCount(page);
      await placeObject(page, 180, 260);
      check('an object is placed', (await poiCount(page)) === before + 1, null);
      await page.keyboard.press('Control+z');
      check('and taken back', (await poiCount(page)) === before, null);
      await page.keyboard.press('Control+y');
      check('and placed again', (await poiCount(page)) === before + 1, null);
    },

    async branches() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      const heights = [await heightsAt(page, [A, B, C])];
      for (const place of [A, B, C]) {
        await strokeAt(page, ...place);
        heights.push(await heightsAt(page, [A, B, C]));
      }
      check(
        'the list names the strokes',
        same(await names(page), ['Высота', 'Высота', 'Высота', 'Начало']),
        await names(page),
      );
      const camera = await read.camera(page);
      await row(page, 1).click();
      await settle(page);
      check(
        'a press goes to the second step',
        same(await heightsAt(page, [A, B, C]), heights[2]),
        null,
      );
      check(
        'the camera and the tool stay',
        same(await read.camera(page), camera) && (await read.tool(page)) === 'raise',
        null,
      );
      check(
        'the step is current',
        (await row(page, 1).getAttribute('aria-current')) === 'step',
        null,
      );
      await strokeAt(page, 200, 290);
      const other = await heightsAt(page, [A, B, C, [200, 290]]);
      await settle(page);
      check(
        'the old continuation is a branch',
        (await page.locator('#branchList li').count()) === 2,
        await labels(page, '#branchList'),
      );
      check(
        'and stands in the timeline',
        (await page.locator('#stepList .fork').count()) === 1,
        null,
      );
      await page.click('#stepList .fork button');
      await settle(page);
      check('it shows its own ground', same(await heightsAt(page, [A, B, C]), heights[3]), null);
      await branchLine(page, 0).locator('.steprow').click();
      await settle(page);
      check(
        'and the first one its own',
        same(await heightsAt(page, [A, B, C, [200, 290]]), other),
        null,
      );
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+y');
      check(
        'redo follows the open branch',
        same(await heightsAt(page, [A, B, C, [200, 290]]), other),
        null,
      );

      await chooseFor(page, branchLine(page, 1), 'Переименовать');
      await page.keyboard.type('Холмы');
      await page.keyboard.press('Enter');
      await settle(page);
      check(
        'a branch gets a name',
        (await labels(page, '#branchList')).includes('Холмы'),
        await labels(page, '#branchList'),
      );
      await chooseFor(page, branchLine(page, 1), 'Удалить…');
      await page.click('#askGo');
      await settle(page);
      check(
        'a branch is deleted after a question',
        (await page.locator('#branchList li').count()) === 1,
        null,
      );
      check('the map stays', same(await heightsAt(page, [A, B, C, [200, 290]]), other), null);
    },

    async exclude() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      const ground = await heightsAt(page, [A, C]);
      await strokeAt(page, ...A);
      await strokeAt(page, A[0] + 4, A[1]);
      await strokeAt(page, ...C);
      const drawn = await heightsAt(page, [A, C]);
      await chooseFor(page, stepLine(page, 2), 'Исключить…');
      check(
        'the later stroke on it is listed',
        (await page.locator('#historyCardBody .cardlist li').count()) === 1,
        null,
      );
      check(
        'nothing has changed yet',
        same(await heightsAt(page, [A, C]), drawn) && (await read.undoN(page)) === 3,
        null,
      );
      await session.shot(page, 'history-exclude');
      await press(page, '#historyCancel');
      check(
        '«Отмена» changes nothing',
        same(await heightsAt(page, [A, C]), drawn) && (await read.undoN(page)) === 3,
        null,
      );
      await chooseFor(page, stepLine(page, 2), 'Исключить…');
      await press(page, '#historyGo');
      check(
        'both strokes are gone, the third stays',
        same(await heightsAt(page, [A, C]), [ground[0], drawn[1]]),
        await heightsAt(page, [A, C]),
      );
      check('as one step', (await read.undoN(page)) === 4, await names(page));
      check('the list marks them', (await page.locator('#stepList .gone').count()) === 2, null);
      await page.keyboard.press('Control+z');
      await settle(page);
      check('Ctrl+Z takes it back', same(await heightsAt(page, [A, C]), drawn), null);
      check('and the marks', (await page.locator('#stepList .gone').count()) === 0, null);

      // an object that only stands on the ground of a stroke
      const count = await poiCount(page);
      await placeObject(page, ...C);
      const withObject = await names(page);
      check('an object is named', withObject[0].startsWith('Добавлено: объект'), withObject);
      await chooseFor(page, stepLine(page, 1), 'Исключить…');
      const box = page.locator('#historyCardBody input[type="checkbox"]');
      check(
        'it is offered and not chosen',
        (await box.count()) === 1 && !(await box.isChecked()),
        null,
      );
      await press(page, '#historyGo');
      check(
        'the hill is gone, the object stays',
        same(await heightsAt(page, [C]), [ground[1]]) && (await poiCount(page)) === count + 1,
        null,
      );
      await page.keyboard.press('Control+z');
      await settle(page);
      // the step taken back still stands above, as the way ahead
      await chooseFor(page, stepLine(page, 2), 'Исключить…');
      await box.check();
      await press(page, '#historyGo');
      check(
        'chosen, it goes too',
        same(await heightsAt(page, [C]), [ground[1]]) && (await poiCount(page)) === count,
        null,
      );
    },

    async merge() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      await strokeAt(page, ...B);
      const theirs = await heightsAt(page, [A, B, C]);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await strokeAt(page, A[0] + 3, A[1], 600);
      await strokeAt(page, ...C);
      const ours = await heightsAt(page, [A, B, C]);
      const steps = await read.undoN(page);
      await chooseFor(page, branchLine(page, 1), 'Сравнить');
      check(
        'the comparison tells about the ground',
        /Раньше было (выше|ниже)/.test(await page.textContent('#compareSummary')),
        null,
      );
      await session.shot(page, 'history-compare');
      await press(page, '#compareEnd');
      await chooseFor(page, branchLine(page, 1), 'Объединить…');
      check(
        'only the shared place asks',
        (await page.locator('.sidebox').count()) === 1,
        await page.locator('.sidebox').count(),
      );
      await page.click('#historyGo', {force: true});
      check(
        'without a choice nothing is merged',
        same(await heightsAt(page, [A, B, C]), ours) && (await page.isVisible('#blocked')),
        null,
      );
      await press(page, '#historyCancel');
      check(
        'cancelling changes nothing',
        same(await heightsAt(page, [A, B, C]), ours) && (await read.undoN(page)) === steps,
        null,
      );
      await chooseFor(page, branchLine(page, 1), 'Объединить…');
      await page.getByLabel('Из ветки').check();
      await session.shot(page, 'history-merge');
      await press(page, '#historyGo');
      const merged = await heightsAt(page, [A, B, C]);
      check(
        'the chosen and the separate changes are taken',
        same(merged, [theirs[0], theirs[1], ours[2]]),
        [merged, theirs, ours],
      );
      check('as one step', (await read.undoN(page)) === steps + 1, await names(page));
      await page.keyboard.press('Control+z');
      check('that Ctrl+Z takes back', same(await heightsAt(page, [A, B, C]), ours), null);
    },

    async depth() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      const before = await heightsAt(page, [A]);
      for (let k = 0; k < 12; k++)
        await strokeAt(page, 170 + (k % 6) * 24, 200 + Math.floor(k / 6) * 50, 70);
      check('twelve strokes are twelve steps', (await read.undoN(page)) === 12, null);
      for (let k = 0; k < 12; k++) await page.keyboard.press('Control+z');
      check(
        'all can be undone',
        (await read.undoN(page)) === 0 && same(await heightsAt(page, [A]), before),
        null,
      );
      for (let k = 0; k < 12; k++) await page.keyboard.press('Control+y');
      await page.click('.historylimits summary');
      await page.fill('#historyDepth', '5');
      await page.press('#historyDepth', 'Tab');
      check(
        'the limit does not go below the usual depth',
        (await page.inputValue('#historyDepth')) === '30',
        await page.inputValue('#historyDepth'),
      );
      for (let k = 0; k < 22; k++) await strokeAt(page, 170 + (k % 6) * 24, 230, 40);
      check('the oldest steps go first', (await read.undoN(page)) === 30, await read.undoN(page));
    },

    async panel() {
      const page = await open();
      await ui.pickTool(page, 'river');
      for (const at of [
        [230, 230],
        [262, 246],
      ])
        await page.mouse.click(...(await read.screenOf(page, ...at)));
      await ui.closeProps(page);
      const camera = await read.camera(page);
      await ui.runCommand(page, 'versions');
      await settle(page);
      check('the panel is open', await page.isVisible('#history'), null);
      check(
        'the focus is on the current step',
        await page.evaluate(() => document.activeElement.getAttribute('aria-current') === 'step'),
        null,
      );
      check('the tool stays', (await read.tool(page)) === 'river', await read.tool(page));
      check('the scale stays', (await read.camera(page)).zoom === camera.zoom, null);
      await page.keyboard.press('Shift+Tab');
      await page.focus('#stepsTab');
      await page.keyboard.press('ArrowRight');
      // versions exist since part 3.7: an empty list says so and has the way to make the first one
      const emptyList = await page.innerText('#historyVersions');
      check(
        '«Версии» say that they are empty',
        /Версий пока нет/.test(emptyList) && /Создать снимок/.test(emptyList),
        emptyList,
      );
      await page.keyboard.press('ArrowRight');
      check('«Сценарии» too', /генерации/.test(await page.innerText('#historyScenarios')), null);
      await page.keyboard.press('ArrowRight');
      await page.click('#history [data-panel-menu]');
      await ui.chooseItem(page, 'Плавающая');
      check(
        'it floats',
        await page.evaluate(() =>
          document.getElementById('history').classList.contains('floatingpanel'),
        ),
        null,
      );
      await page.reload();
      await ui.whenReady(page);
      check(
        'and is remembered',
        await page.evaluate(() =>
          document.getElementById('history').classList.contains('floatingpanel'),
        ),
        null,
      );
      await page.click('#history [data-panel-close]');
      check('and closes', !(await page.isVisible('#history')), null);

      // by the keyboard alone
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      await strokeAt(page, ...B);
      const last = await heightsAt(page, [A, B]);
      await ui.runCommand(page, 'versions');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await settle(page);
      check(
        'Enter goes to a step',
        (await read.undoN(page)) === 1 && !same(await heightsAt(page, [A, B]), last),
        null,
      );
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      check('the menu of a step opens', await page.isVisible('#menuPopover'), null);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      check('and leads to the preview', await page.isVisible('#historyCard'), null);
      await page.keyboard.press('Escape');
      check('Esc closes it', !(await page.isVisible('#historyCard')), null);
      check(
        'and gives the focus back to the list',
        await page.evaluate(() => !!document.activeElement.closest('#stepList')),
        await read.focus(page),
      );
    },

    async locked() {
      const page = await openPanel();
      await ui.pickTool(page, 'raise');
      await strokeAt(page, ...A);
      const drawn = await heightsAt(page, [A]);
      await page.click('#vPair');
      await page.waitForFunction(() => document.getElementById('load3d').hidden);
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      await settle(page);
      await page.locator('#stepList li .panebtn').first().click();
      const isBlocked = await page
        .locator('#menuPopover >> text="Исключить…"')
        .evaluate((item) => item.closest('button').getAttribute('aria-disabled'));
      check('excluding is refused in a locked view', isBlocked === 'true', isBlocked);
      await page.keyboard.press('Escape');
      await page.click('#undoBtn');
      check('undo in the header works', !same(await heightsAt(page, [A]), drawn), null);
      await row(page, 0).click();
      check('and so does going to a step', same(await heightsAt(page, [A]), drawn), null);
    },
  });
})();
