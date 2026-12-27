// The map-first screen and Studio: how much of the window the map gets, controls that are always in reach, the
// settings over the map, what is remembered, the map when its place changes, and overlaps at every size and language.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

const SIZES = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [1024, 640],
];
// The least free share of the window in per cent, and 88 % of the side of the fitted map before the redesign
const ROOM = {
  '1440x900': {free: 76, side: 665},
  '1366x768': {free: 72, side: 556},
  '1024x640': {free: 62, side: 421},
};
const HISTORY = ['undoBtn', 'redoBtn'];
const ZOOM = ['zOut', 'hudZoom', 'zIn', 'zFit'];
const VIEWS = {vRelief: 'relief', vHeight: 'height', vBiome: 'biome', vMap: 'map'};
const ALWAYS = {
  v2d: [...HISTORY, ...ZOOM, ...Object.keys(VIEWS), 'layersToggle', 'selectBtn', 'launchBtn'],
  vSketch: [...HISTORY, ...ZOOM, 'skNext', 'launchBtn'],
  vAtlas: [...HISTORY, ...ZOOM, 'layersToggle', 'printAtlas'],
};
// The parts that run one by one; each gets the checks of this case and names the ones it takes.
const PARTS = {
  screen: ({inspector, studio, phone, geometry}) => ({
    inspector,
    studio,
    phone,
    'geometry 1': geometry(1),
    'geometry 2': geometry(2),
  }),
  start: ({start}) => Object.fromEntries(SIZES.map((size) => [`start ${size}`, start(size)])),
  fits1920: ({fits}) => ({fits1920: fits(SIZES[0])}),
  fits1440: ({fits}) => ({fits1440: fits(SIZES[1])}),
  fits1366: ({fits}) => ({fits1366: fits(SIZES[2])}),
  fits1280: ({fits}) => ({fits1280: fits(SIZES[3])}),
  fits1024: ({fits}) => ({fits1024: fits(SIZES[4])}),
};

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);

  /** Ids of the controls that a press at their centre would not reach. */
  const covered = (page, ids) =>
    page.evaluate(
      (all) =>
        all.filter((id) => {
          const element = document.getElementById(id);
          const r = element.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          // the browser looks through a disabled button at what holds it
          return !element.contains(top) && !(element.disabled && top?.contains(element));
        }),
      ids,
    );
  /** The fitted map in the window, and whether it is clear of the dock. */
  const mapBox = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const [[left, top], [right, bottom]] = [app.screenOf(0, 0), app.screenOf(app.N(), app.N())];
      const stage = document.getElementById('stage').getBoundingClientRect();
      const dock = document.getElementById('dock').getBoundingClientRect();
      const isInside = left >= stage.left && right <= stage.right && top >= stage.top;
      return {side: right - left, isClear: isInside && bottom <= dock.top};
    });

  /** AC-4, AC-5, AC-6, AC-9 */
  const start = (size) => async () => {
    const at = size.join('x');
    const page = await open({size});
    const {free, stage, tall} = await page.evaluate(() => {
      let hits = 0,
        all = 0;
      for (let y = 2; y < innerHeight; y += 4)
        for (let x = 2; x < innerWidth; x += 4) {
          all++;
          if (document.elementFromPoint(x, y)?.id === 'view') hits++;
        }
      const box = document.getElementById('stage').getBoundingClientRect();
      const parts = [...document.querySelectorAll('.floating, .popover, #inspector, #palette')];
      return {
        free: (100 * hits) / all,
        stage: (100 * box.width * box.height) / innerWidth / innerHeight,
        tall: parts.filter((e) => e.getBoundingClientRect().height > innerHeight * 0.6).length,
      };
    });
    const {side, isClear} = await mapBox(page);
    const room = ROOM[at];
    check(`map clear of the dock ${at}`, isClear, side);
    if (room) check(`room ${at}`, free >= room.free && side >= room.side, {free, side});
    if (at === '1366x768') check('stage', stage >= 85, stage);
    if (at === '1440x900') check('no tall side panel', tall === 0, tall);
    const isQuiet = await page.evaluate(() =>
      ['inspector', 'launcher', 'objectCard', 'mapOpts', 'places', 'palette'].every(
        (id) => !document.getElementById(id).checkVisibility(),
      ),
    );
    check(`only the map ${at}`, isQuiet && (await read.tool(page)) === 'select');
    const header = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.strip button')]
        .filter((b) => b.checkVisibility())
        .map((b) => b.getBoundingClientRect());
      const rows = new Set(buttons.map((r) => Math.round((r.top + r.bottom) / 2 / 20)));
      const hits = buttons.filter((a, i) =>
        buttons.some((b, k) => k > i && a.left < b.right - 0.5 && b.left < a.right - 0.5),
      );
      return {rows: rows.size, hits: hits.length};
    });
    check(`header in one row ${at}`, header.rows === 1 && !header.hits, header);
    for (const [space, ids] of Object.entries(ALWAYS)) {
      await page.click('#' + space);
      await settle(page);
      const hidden = await covered(page, ids);
      check(`in reach ${at} ${space}`, !hidden.length, hidden);
    }
    await page.click('#v2d');
    for (const [id, mode] of Object.entries(VIEWS)) {
      await page.click('#' + id);
      const now = await page.evaluate(() => window.__kartograf.viewState().mode2d);
      check(`${id} ${at}`, now === mode, now);
    }
    await page.context().close();
  };

  /** AC-17 */
  async function inspector() {
    const page = await open({size: [1366, 768]});
    const place = () =>
      page.evaluate(() => {
        const {width, height} = document.getElementById('stage').getBoundingClientRect();
        return JSON.stringify([width, height, window.__kartograf.camera()]);
      });
    const before = await place();
    await page.keyboard.press('b');
    await page.click('#dockSettings');
    check('the map stays when the settings open', (await place()) === before);
    check('no tools in the settings', (await page.locator('#inspector .tool').count()) === 0);
    check('title', (await page.textContent('#toolTitle')) === 'Местность');
    await page.keyboard.press('v');
    check('it follows the tool', (await page.textContent('#toolTitle')) === 'Река');
    await page.click('#layersToggle');
    const only = async () => [await page.isVisible('#inspector'), await page.isVisible('#mapOpts')];
    check('layers close the settings', (await only()).join() === 'false,true', await only());
    await page.click('#dockSettings');
    check('and the reverse', (await only()).join() === 'true,false', await only());
    await page.keyboard.press('Escape');
    check('Esc inside closes', !(await page.isVisible('#inspector')));
    const focus = await read.focus(page);
    check('the focus is back', focus === 'dockSettings', focus);
    await page.click('#dockSettings');
    await page.click('#inspectorClose');
    check('closed by its button', !(await page.isVisible('#inspector')));
    check('and the map never moved', (await place()) === before);
  }

  const sides = async (page) =>
    [await page.isVisible('#palette'), await page.isVisible('#inspector')].join();

  /** AC-18 */
  async function studio() {
    const page = await open({size: [1440, 900]});
    const navigation = () =>
      page.evaluate(() => {
        const {background, border, padding, overflow} = getComputedStyle(
          document.querySelector('nav.spaces'),
        );
        return JSON.stringify({background, border, padding, overflow});
      });
    const plain = await navigation();
    await ui.openLauncher(page);
    await page.click('#launcherPin');
    check('Studio keeps the look of the header', (await navigation()) === plain, plain);
    check('pinned from the launcher', (await sides(page)) === 'true,true', await sides(page));
    await page.reload();
    await ui.whenReady(page);
    check('remembered', (await sides(page)) === 'true,true');
    for (const [width, wanted] of [
      [1200, 'true,true'],
      [1024, 'false,true'],
      [700, 'false,false'],
      [1440, 'true,true'],
    ]) {
      await page.setViewportSize({width, height: 900});
      await settle(page);
      check(`sides at ${width}`, (await sides(page)) === wanted, await sides(page));
    }
    await page.click('#studioPin');
    check('unpinned', (await sides(page)) === 'false,false', await sides(page));
    await page.reload();
    await ui.whenReady(page);
    check('unpinned is remembered', (await sides(page)) === 'false,false');

    await page.context().close();
    const closed = await open({size: [1440, 900], isBlocked: true});
    await ui.openInspector(closed);
    await closed.click('#studioPin');
    check('works without storage', (await sides(closed)) === 'true,true', await sides(closed));
  }

  /** AC-19 */
  const geometry = (deviceScaleFactor) => async () => {
    const page = await open({size: [1440, 900], deviceScaleFactor});
    const at = `at ${deviceScaleFactor}x`;
    const canvas = () =>
      page.evaluate(() => {
        const [view, stage] = ['view', 'stage'].map((id) => document.getElementById(id));
        const [a, b] = [view, stage].map((element) => element.getBoundingClientRect());
        const isFull = Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
        const isSharp =
          view.width === Math.round(a.width * devicePixelRatio) &&
          view.height === Math.round(a.height * devicePixelRatio);
        return {isFull, isSharp};
      });
    /** The point of the map in the centre of the stage. */
    const centre = () =>
      page.evaluate(() => {
        const {x, y, zoom} = window.__kartograf.camera();
        const {width, height} = document.getElementById('stage').getBoundingClientRect();
        return {x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom, zoom};
      });
    const pin = async () => {
      if (!(await page.isVisible('#studioPin'))) await page.click('#dockSettings');
      await page.click('#studioPin');
      await settle(page);
      await settle(page);
    };
    const strikes = async () => {
      await page.keyboard.press('r');
      const before = await read.height(page, 260, 300);
      await page.mouse.click(...(await read.screenOf(page, 260, 300)));
      return (await read.height(page, 260, 300)) > before;
    };
    for (const name of ['the map', 'Studio']) {
      const {isFull, isSharp} = await canvas();
      check(`canvas follows the stage in ${name} ${at}`, isFull && isSharp);
      const {isClear} = await mapBox(page);
      check(`fitted in ${name} ${at}`, isClear);
      check(`a stroke lands in ${name} ${at}`, await strikes());
      await pin();
    }
    for (const id of ['vSketch', 'vAtlas']) {
      await page.click('#' + id);
      await pin();
      const {isFull, isSharp} = await canvas();
      check(`${id} follows the stage ${at}`, isFull && isSharp);
      await pin();
    }
    await page.click('#v2d');
    await page.keyboard.press('h');
    await page.click('#zIn');
    await page.click('#zIn');
    await page.mouse.move(800, 400);
    await page.mouse.down();
    await page.mouse.move(700, 460, {steps: 4});
    await page.mouse.up();
    const before = await centre();
    await pin();
    const after = await centre();
    const shift = Math.hypot(after.x - before.x, after.y - before.y) * after.zoom;
    check(`a moved map keeps its centre ${at}`, shift <= 1 && after.zoom === before.zoom, shift);
    await page.keyboard.press('0');
    check(`0 fits above the dock ${at}`, (await mapBox(page)).isClear);
  };

  /** What lies over something else, sticks out of the window or has a cut label. */
  const overlaps = (page) =>
    page.evaluate(() => {
      const found = [];
      if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls');
      const apart =
        '#dock, #historyBar, #viewModes, #layersToggle, #mapOpts, .zoombox, .north, #objectCard, #inspector, #palette, #hLegend';
      const boxes = [...document.querySelectorAll(apart)]
        .filter((element) => element.checkVisibility())
        .map((element) => [element, element.getBoundingClientRect()]);
      for (const [i, [a, p]] of boxes.entries()) {
        if (p.left < 0 || p.right > innerWidth + 0.5 || p.bottom > innerHeight)
          found.push(`${a.id} is out`);
        for (const [b, q] of boxes.slice(i + 1)) {
          // the open list of layers may lie over the zoom buttons of a low window
          if (a.id === 'mapOpts' || b.id === 'mapOpts') {
            if (![a, b].some((e) => ['dock', 'viewModes', 'objectCard'].includes(e.id))) continue;
          }
          const isApart =
            p.left >= q.right || p.right <= q.left || p.top >= q.bottom || p.bottom <= q.top;
          if (!isApart) found.push(`${a.id || a.className} × ${b.id || b.className}`);
        }
      }
      const names = '.app :is(button, h2, h3, label, output, dt, dd), .app .n, .app small, .app b';
      for (const element of document.querySelectorAll(names)) {
        if (!element.checkVisibility() || element.closest('.reg, #cardFacts dd')) continue;
        if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth)
          found.push(`cut: ${element.id || element.textContent.trim().slice(0, 40)}`);
      }
      const dock = document.getElementById('dock');
      if (dock.scrollWidth > dock.clientWidth + 1) found.push('the dock is too narrow');
      return found;
    });

  /** AC-33 at one size, in both languages, with and without Studio. */
  const fits = (size) => async () => {
    const at = size.join('x');
    const visit = async (lang, isPinned) => {
      const where = `${at} ${lang} ${isPinned ? 'Studio' : 'map'}`;
      const page = await open({size, lang, stored: {studio: isPinned ? '1' : '0'}});
      const inspect = async (state) => {
        await settle(page);
        const problems = await overlaps(page);
        check(`${where}: ${state}`, !problems.length, problems);
      };
      await inspect('start');
      const tools = 'terrain flatten biome erode peak cliff river town veg runoff falls'.split(' ');
      for (const id of tools) {
        await ui.pickTool(page, id);
        await inspect(id);
      }
      await ui.pickTool(page, 'terrain');
      await shot(page, `layouts_${where.replaceAll(' ', '_')}`);
      await page.keyboard.press('Escape');
      await page.click('#zFit');
      await page.mouse.click(...(await ui.placeOf(page, 'Астера')));
      await inspect('card');
      await ui.openLayers(page);
      await inspect('layers');
      await ui.closeLayers(page);
      await page.click('#vHeight');
      await inspect('height view');
      await page.click('#vAtlas');
      await inspect('atlas');
      await page.click('#vSketch');
      await inspect('sketch');
      await page.context().close();
    };
    for (const lang of ['ru', 'en'])
      for (const isPinned of [false, true]) await visit(lang, isPinned);
  };

  /** AC-33 on a phone, by touch. */
  async function phone() {
    const page = await open({size: [390, 844], hasTouch: true});
    const undone = () => read.undoN(page);
    const isWhole = async (name) => {
      const problems = await page.evaluate(() => {
        const parts = [...document.querySelectorAll('#dock, #launcher, #objectCard, #inspector')];
        const isOut = ({left, right, top, bottom}) =>
          left < 0 || right > innerWidth || top < 0 || bottom > innerHeight;
        const out = parts.filter((e) => e.checkVisibility() && isOut(e.getBoundingClientRect()));
        if (document.documentElement.scrollWidth > innerWidth) out.push({id: 'page'});
        return out.map((e) => e.id);
      });
      check(`phone ${name}`, !problems.length, problems);
    };
    await isWhole('start');
    await page.tap('#launchBtn');
    await isWhole('launcher');
    await page.tap('#launcherTools [data-tool="terrain"]');
    await isWhole('terrain');
    await page.tap('#dockTarget');
    await page.tap('#dockMenu [data-ter="7"]');
    await page.touchscreen.tap(...(await read.screenOf(page, 260, 300)));
    check('phone brush', (await undone()) === 1 && (await read.brush(page)).terrain === 7);
    await ui.pickTool(page, 'river');
    for (const at of [
      [200, 200],
      [240, 260],
    ])
      await page.touchscreen.tap(...(await read.screenOf(page, ...at)));
    const rivers = await page.evaluate(() => window.__kartograf.riversN());
    await page.tap('#draftDone');
    check('phone river', (await page.evaluate(() => window.__kartograf.riversN())) === rivers + 1);
    await page.tap('#selectBtn');
    await page.touchscreen.tap(...(await ui.placeOf(page, 'Астера')));
    check('phone card', await page.isVisible('#objectCard'));
    await isWhole('card');
    await shot(page, 'layouts_phone');
    await page.tap('#cardEdit');
    await isWhole('settings');
    check('no Studio on a phone', !(await page.isVisible('#studioPin')));
    await page.tap('#inspectorClose');
    await page.tap('#cardClose');
    check('phone map again', !(await page.isVisible('#objectCard')));
  }

  const all = {inspector, studio, phone, geometry, start, fits};
  const chosen = PARTS[process.argv[3]] ? [process.argv[3]] : Object.keys(PARTS);
  await run(Object.assign({}, ...chosen.map((name) => PARTS[name](all))));
})();
