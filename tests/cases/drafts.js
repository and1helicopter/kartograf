// Lines that wait: another tool puts a started line aside instead of finishing it, the tool offers it again, and an edit
// of the ground under it shows what to look at.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const open = async (options = {}) => {
    const page = await session.open({size: [1366, 768], acceptDownloads: false, ...options});
    page.setDefaultTimeout(8000);
    await ui.closeProps(page);
    return page;
  };
  const pressAt = async (page, points) => {
    for (const at of points) await page.mouse.click(...(await read.screenOf(page, ...at)));
    await settle(page);
  };
  const strokeAt = async (page, x, y, hold = 400) => {
    await page.mouse.move(...(await read.screenOf(page, x, y)));
    await page.mouse.down();
    await page.waitForTimeout(hold);
    await page.mouse.up();
    await settle(page);
  };
  /** Takes a tool and closes its settings, which may lie over the map. */
  const take = async (page, tool) => {
    await ui.pickTool(page, tool);
    await ui.closeProps(page);
    await settle(page);
  };
  const counts = (page) => page.evaluate(() => window.__kartograf.state());
  const offer = (page) => page.isVisible('#draftOffer');
  const LINE = [
    [230, 200],
    [250, 240],
    [262, 290],
  ];

  await run({
    async switch() {
      const page = await open();
      const {rivers} = await counts(page);
      await take(page, 'river');
      await pressAt(page, LINE);
      await take(page, 'raise');
      check('another tool finishes nothing', (await counts(page)).rivers === rivers, null);
      check('the status bar names the line', /Река/.test(await page.innerText('#draftsBtn')), null);
      const box = [(LINE[0][0] + LINE[1][0]) / 2, (LINE[0][1] + LINE[1][1]) / 2];
      await strokeAt(page, ...box);
      check('one step so far', (await read.undoN(page)) === 1, await read.undoN(page));
      await take(page, 'river');
      check('the tool offers the line', await offer(page), null);
      const news = await page.innerText('#draftOfferNews');
      check('and tells what has changed', /изменился уклон: отрезков [12] из 2/.test(news), news);
      await shot(page, 'drafts-offer');
      await page.click('#draftGoOn');
      await pressAt(page, [[270, 330]]);
      await page.keyboard.press('Enter');
      await settle(page);
      check('it becomes one river', (await counts(page)).rivers === rivers + 1, null);
      check('with one step more', (await read.undoN(page)) === 2, await read.undoN(page));
      const course = await page.evaluate(() => window.__kartograf.riverList().at(-1));
      const ends = [course.a, course.b].map(([, y]) => y).sort((a, b) => a - b);
      check(
        'from the first point to the last',
        Math.abs(ends[0] - 200) < 14 && Math.abs(ends[1] - 330) < 14,
        course,
      );
      check('nothing waits', !(await page.isVisible('#draftsBtn')), null);
    },

    async tools() {
      const page = await open();
      const before = await counts(page);
      const TOOLS = ['river', 'road', 'cliff', 'canyon', 'plot', 'zone', 'lake', 'veg'];
      for (const [k, tool] of TOOLS.entries()) {
        await take(page, tool);
        const x = 190 + (k % 4) * 34;
        const y = 210 + Math.floor(k / 4) * 50;
        await pressAt(page, [
          [x, y],
          [x + 20, y + 5],
          [x + 12, y + 26],
        ]);
      }
      await take(page, 'select');
      const after = await counts(page);
      check(
        'none is finished',
        JSON.stringify({...after, tab: ''}) === JSON.stringify({...before, tab: ''}),
        after,
      );
      check('no step', (await read.undoN(page)) === 0, null);
      await page.click('#draftsBtn');
      const goOn = page.locator('#menuPopover button', {hasText: 'Продолжить'});
      check('all eight are listed', (await goOn.count()) === 8, await goOn.count());
      await shot(page, 'drafts-list');
      await page.keyboard.press('Escape');
      // values: the river keeps its width, the road drawn after it does not change it
      await take(page, 'river');
      const width = (await read.brush(page)).riverW;
      await page.click('#draftGoOn');
      check('the values come back', (await read.brush(page)).riverW === width, null);
      await page.keyboard.press('2');
      await page.waitForFunction(() => document.getElementById('load3d').hidden);
      await page.keyboard.press('1');
      await settle(page);
      check('a visit to 3D leaves the line in hand', await page.isVisible('#lineActions'), null);
      await page.keyboard.press('h');
      await page.click('#draftsBtn');
      check('and the others waiting', (await goOn.count()) === 8, await goOn.count());
      await page.locator('#menuPopover button', {hasText: 'Удалить'}).first().click();
      await page.click('#draftsBtn');
      check('one is deleted from the list', (await goOn.count()) === 7, await goOn.count());
    },

    /** The values of every line are its own: changed for something else, they come back with it. */
    async values() {
      const page = await open();
      const FIELDS = {
        river: ['rW', 'riverW'],
        road: ['dW', 'roadW'],
        cliff: ['cH', 'cliffH'],
        canyon: ['kD', 'canyonDepth'],
        plot: ['pM', 'plotMargin'],
        lake: ['lkDepth', 'lakeDepth'],
        veg: ['vgDen', 'vegPerHa'],
        zone: ['zPaint', 'zonePaint'],
      };
      /** Changes the value by the keyboard, as a person does. */
      const change = async (id, times) => {
        await ui.openPropsTab(page, 'tool');
        const field = page.locator(`#${id}`);
        const isBox = (await field.getAttribute('type')) === 'checkbox';
        for (let k = 0; k < times; k++) await field.press(isBox ? 'Space' : 'ArrowRight');
        await ui.closeProps(page);
      };
      const valueOf = async (key) => (await read.brush(page))[key];
      const own = {};
      for (const [k, [tool, [id, key]]] of Object.entries(FIELDS).entries()) {
        await take(page, tool);
        await change(id, 3);
        own[tool] = await valueOf(key);
        const x = 190 + (k % 4) * 34;
        const y = 210 + Math.floor(k / 4) * 50;
        await pressAt(page, [
          [x, y],
          [x + 20, y + 5],
          [x + 12, y + 26],
        ]);
      }
      for (const [tool, [id, key]] of Object.entries(FIELDS)) {
        await take(page, tool); // the line in hand goes aside; for the last tool this keeps it in hand
        if (!(await offer(page))) {
          await take(page, 'select');
          await take(page, tool);
        }
        await change(id, 1);
        const other = await valueOf(key);
        check(`${tool}: the value is another one now`, other !== own[tool], [own[tool], other]);
        await page.click('#draftGoOn');
        await settle(page);
        check(`${tool}: its own comes back`, (await valueOf(key)) === own[tool], [
          own[tool],
          await valueOf(key),
        ]);
      }
    },

    async offer() {
      const page = await open();
      const {rivers} = await counts(page);
      await take(page, 'river');
      await pressAt(page, LINE);
      await take(page, 'raise');
      await take(page, 'river');
      await pressAt(page, [[300, 300]]);
      check('a press adds no point and says why', await page.isVisible('#blocked'), null);
      check('the offer stays', /точек 3/.test(await page.innerText('#draftOfferName')), null);
      await page.keyboard.press('Enter');
      await settle(page);
      check('Enter finishes nothing', (await counts(page)).rivers === rivers, null);
      await page.click('#draftAnew');
      check('the old line is gone', !(await offer(page)), null);
      await pressAt(page, [
        [300, 260],
        [310, 290],
      ]);
      check('a new one begins', await page.isVisible('#lineActions'), null);
      await page.keyboard.press('Escape');
      check('Esc drops the line in hand', !(await page.isVisible('#lineActions')), null);
      check('and does not put it aside', !(await page.isVisible('#draftsBtn')), null);
    },

    async consequences() {
      const page = await open();
      await take(page, 'river');
      await pressAt(page, LINE);
      await take(page, 'raise');
      const hasNews = () =>
        page.evaluate(() => document.getElementById('draftsBtn').classList.contains('news'));
      check('nothing to tell at first', !(await hasNews()), null);
      await strokeAt(page, 340, 220);
      check('an edit elsewhere tells nothing', !(await hasNews()), null);
      await strokeAt(page, ...LINE[1]);
      check('an edit under the line does', await hasNews(), null);
      await page.keyboard.press('Control+z');
      await settle(page);
      check('undo clears it', !(await hasNews()), await page.innerText('#draftsBtn'));
    },
  });
})();
