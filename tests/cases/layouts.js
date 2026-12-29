// The frame at every size: how much of the window it takes, controls that are always in reach, the panels and where
// they stand, the options of the interface, broken storage, the map when its place changes, overlaps and cut labels.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

const SIZES = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [960, 800],
  [683, 768],
];
const CHROME = {'1920x1080': 170, '1366x768': 170, '960x800': 180}; // px the header, strips and status bar may take
const HISTORY = ['undoBtn', 'redoBtn'];
const ZOOM = ['zOut', 'hudZoom', 'zIn', 'zFit'];
const ALWAYS = ['saveBtn', ...HISTORY, ...ZOOM, 'searchBtn', 'v2d', 'v3d', 'modesBtn', 'exportBtn'];
// The parts that run one by one; each gets the checks of this case and names the ones it takes.
const PARTS = {
  screen: ({panels, options, storage, geometry}) => ({
    panels,
    options,
    storage,
    'geometry 1': geometry(1),
    'geometry 1.25': geometry(1.25),
  }),
  start: ({start}) => Object.fromEntries(SIZES.map((size) => [`start ${size}`, start(size)])),
  fits1920: ({fits}) => ({fits1920: fits(SIZES[0])}),
  fits1440: ({fits}) => ({fits1440: fits(SIZES[1])}),
  fits1366: ({fits}) => ({fits1366: fits(SIZES[2])}),
  fits960: ({fits}) => ({fits960: fits(SIZES[3])}),
  fits683: ({fits}) => ({fits683: fits(SIZES[4])}),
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
  /** Whether the whole map stands inside the stage. */
  const isFitted = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const [[left, top], [right, bottom]] = [app.screenOf(0, 0), app.screenOf(app.N(), app.N())];
      const stage = document.getElementById('stage').getBoundingClientRect();
      return (
        left >= stage.left && right <= stage.right && top >= stage.top && bottom <= stage.bottom
      );
    });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const layoutOf = (page) => page.evaluate(() => window.__kartograf.layout().current);
  const boxOf = (page, selector) => page.locator(selector).boundingBox();

  /** Room for the map and what is in reach in the standard layout. */
  const start = (size) => async () => {
    const at = size.join('x');
    const page = await open({size});
    const {chrome, rows, isQuiet} = await page.evaluate(() => {
      const heightOf = (id) => document.getElementById(id).offsetHeight;
      const parts = ['header', 'groupStrip', 'toolStrip', 'statusBar'].map(heightOf);
      const buttons = [...document.querySelectorAll('#header button')].filter((b) =>
        b.checkVisibility(),
      );
      const middles = buttons.map((b) => {
        const {top, bottom} = b.getBoundingClientRect();
        return Math.round((top + bottom) / 40);
      });
      return {
        chrome: parts.reduce((sum, height) => sum + height, 0),
        rows: new Set(middles).size,
        isQuiet: ['props', 'structure'].every(
          (id) => !document.getElementById(id).checkVisibility(),
        ),
      };
    });
    if (CHROME[at]) check(`the frame is low ${at}`, chrome <= CHROME[at], chrome);
    check(`header in one row ${at}`, rows === 1, rows);
    check(`only the map ${at}`, isQuiet && (await read.tool(page)) === 'select');
    check(`the map is fitted ${at}`, await isFitted(page));
    for (const space of ['map', 'sketch', 'atlas']) {
      await ui.openSpace(page, space);
      await settle(page);
      const hidden = await covered(page, ALWAYS);
      check(`in reach ${at} ${space}`, !hidden.length, hidden);
    }
    await ui.openSpace(page, 'map');
    for (const mode of ['relief', 'height', 'biome', 'map']) {
      await ui.setMapMode(page, mode);
      const now = await page.evaluate(() => window.__kartograf.viewState().mode2d);
      check(`${mode} ${at}`, now === mode, now);
    }
    await page.context().close();
  };

  /** «Свойства»: moved, folded, closed, docked, hidden at the edge; always in reach. */
  async function panels() {
    const page = await open({size: [1366, 768]});
    const place = () =>
      page.evaluate(() => {
        const {width, height} = document.getElementById('stage').getBoundingClientRect();
        return JSON.stringify([width, height, window.__kartograf.camera()]);
      });
    const before = await place();
    check('nothing to show at first', !(await page.isVisible('#props')));
    await page.keyboard.press('b');
    check('a tool brings its settings', await page.isVisible('#props'));
    check('a floating panel leaves the map alone', (await place()) === before);
    check('title', (await page.textContent('#toolTitle')) === 'Рельеф · Местность');
    await page.keyboard.press('v');
    check('it follows the tool', (await page.textContent('#toolTitle')) === 'Вода · Река');

    const head = await boxOf(page, '#props .panelhead');
    const dragTo = async (x, y) => {
      const {left, top} = await page
        .locator('#toolTitle')
        .evaluate((title) => title.getBoundingClientRect());
      await page.mouse.move(left + 5, top + 5);
      await page.mouse.down();
      await page.mouse.move(x, y, {steps: 6});
      await page.mouse.up();
    };
    await dragTo(500, 300);
    const moved = await boxOf(page, '#props');
    check('dragged by its title', moved.x < head.x - 300 && moved.y > head.y + 100, moved);
    await page.click('#props [data-panel-fold]');
    const folded = await boxOf(page, '#props');
    check('folded to its title', folded.height < 60, folded);
    await page.click('#props [data-panel-fold]');
    await page.click('#props [data-panel-close]');
    check('closed', !(await page.isVisible('#props')));
    await page.click('#propsBtn');
    const again = await boxOf(page, '#props');
    check('opened again in its place', again.x === moved.x && again.y === moved.y, again);

    await dragTo(1362, 400);
    check('docked by dragging', (await layoutOf(page)).panels.props.place === 'right');
    const stage = await boxOf(page, '#stage');
    const docked = await boxOf(page, '#props');
    check('beside the map', Math.abs(stage.x + stage.width - docked.x) <= 1, [stage, docked]);
    await page.focus('#props .splitter');
    await page.keyboard.press('ArrowLeft');
    check('wider from the keyboard', (await boxOf(page, '#props')).width === docked.width + 20);

    await page.click('#props [data-panel-menu]');
    await ui.chooseItem(page, 'Скрывать автоматически');
    await page.mouse.move(400, 400);
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForSelector('#props', {state: 'hidden'});
    await page.hover('[data-edge-tab="props"]');
    check('the tab brings it out', await page.isVisible('#props'));
    await page.mouse.move(400, 400);
    await page.waitForSelector('#props', {state: 'hidden'});
    await page.focus('#zOut');
    for (let k = 0; k < 2; k++) await page.keyboard.press('Shift+F6');
    check('and so does the keyboard', await page.isVisible('#props'), await read.focus(page));

    await page.click('#props [data-panel-menu]');
    await ui.chooseItem(page, 'Плавающая');
    await page.setViewportSize({width: 960, height: 600});
    await settle(page);
    const narrow = await boxOf(page, '#props');
    check('in reach in a small window', narrow.x >= 0 && narrow.x + narrow.width <= 960, narrow);
    await page.setViewportSize({width: 1366, height: 768});

    await page.keyboard.press('Escape');
    await ui.openLayers(page);
    check('layers', await page.isVisible('#waterOn'));
    await page.click('#areasTab');
    check('areas', (await page.isVisible('#placeList')) && !(await page.isVisible('#waterOn')));
    await ui.closeStructure(page);
    check('closed', !(await page.isVisible('#structure')));
  }

  /** Every option of the section «Интерфейс» acts at once and stays after a reload. */
  async function options() {
    const page = await open({size: [1366, 768]});
    const look = () =>
      page.evaluate(() => {
        const sizeOf = (selector, name) => getComputedStyle(document.querySelector(selector))[name];
        return {
          density: document.getElementById('header').offsetHeight,
          icons: document.querySelector('[data-group="relief"] svg').outerHTML,
          groupIcon: sizeOf('[data-group="relief"] svg', 'width'),
          toolIcon: sizeOf('[data-command="erase"] svg', 'width'),
          fontMenu: sizeOf('[data-menu="file"]', 'fontSize'),
          fontTool: sizeOf('[data-command="erase"]', 'fontSize'),
          fontPanel: sizeOf('#toolTitle', 'fontSize'),
          fontProps: sizeOf('#propsEmpty', 'fontSize'),
          hasLabels: document.querySelector('[data-command="erase"] .n').checkVisibility(),
          showsUnavailable: !!document.querySelector('[data-command="grouping"]'),
        };
      });
    const plain = await look();
    await ui.openSettings(page, 'setFrame');
    for (const [name, value] of Object.entries({
      density: 'normal',
      icons: 'line',
      groupIcon: '24',
      toolIcon: '24',
      fontMenu: '16',
      fontTool: '16',
      fontPanel: '16',
      fontProps: '16',
    })) {
      await page.selectOption(`#opt-${name}`, value);
      const now = await look();
      check(`${name} acts at once`, now[name] !== plain[name], [plain[name], now[name]]);
    }
    await page.keyboard.press('Escape');
    for (const id of ['terrain', 'river', 'peak']) {
      await ui.pickTool(page, id);
      const problems = await overlaps(page);
      check(`the largest sizes: ${id}`, !problems.length, problems);
    }
    await shot(page, 'layouts_largest');
    await ui.openSettings(page, 'setFrame');
    for (const name of ['hasLabels', 'showsUnavailable']) await page.uncheck(`#opt-${name}`);
    await page.keyboard.press('Escape');
    await ui.openGroup(page, 'edit');
    const changed = await look();
    check('icons without names', !changed.hasLabels && !changed.showsUnavailable);
    await page.reload();
    await ui.whenReady(page);
    check('all of it is remembered', same(await look(), changed));
    await ui.openSettings(page, 'setFrame');
    await page.click('#layoutReset');
    await page.keyboard.press('Escape');
    const kept = await look();
    check('the standard layout leaves the look', same(kept, changed), kept);
    await ui.openSettings(page, 'setFrame');
    for (const name of ['hasLabels', 'showsUnavailable']) await page.check(`#opt-${name}`);
    await page.keyboard.press('Escape');

    // a hidden group does not take the tool away, and the search still finds its commands
    await page.keyboard.press('r');
    await ui.openSettings(page, 'setFrame');
    await page.uncheck('#show-relief');
    await page.keyboard.press('Escape');
    check('the tool stays in hand', (await read.tool(page)) === 'raise');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('сгладить');
    await page.keyboard.press('Enter');
    check('found though its group is hidden', (await read.tool(page)) === 'smooth');
  }

  /** Storage with nonsense, an old «Studio», and a browser that refuses to remember. */
  async function storage() {
    const plain = await open({size: [1366, 768]});
    const standard = JSON.stringify(await layoutOf(plain));
    await plain.context().close();
    const broken = {
      'no JSON': '{"layout":',
      'wrong types': JSON.stringify({layout: {strips: 5, panels: {props: {width: 'x', place: 7}}}}),
      'unknown names': JSON.stringify({layout: {pins: ['nothing'], hiddenGroups: [null, 'x']}}),
    };
    for (const [name, layout] of Object.entries(broken)) {
      const page = await open({size: [1366, 768], stored: {layout, keys: '[[['}});
      check(`${name}: the standard layout`, JSON.stringify(await layoutOf(page)) === standard);
      await page.context().close();
    }
    const old = await open({size: [1366, 768], stored: {studio: '1'}});
    check('old «Studio» docks', (await layoutOf(old)).panels.props.place === 'right');
    await old.context().close();
    const closed = await open({size: [1366, 768], isBlocked: true});
    await closed.keyboard.press('b');
    await closed.click('#props [data-panel-menu]');
    await ui.chooseItem(closed, 'Справа');
    check('works without storage', (await layoutOf(closed)).panels.props.place === 'right');
  }

  /** The canvas and the camera when the stage changes its size. */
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
    /** Docks «Структура» at the left, or takes it away: the stage changes its width. */
    const toggleSide = async () => {
      if (await page.isVisible('#structure')) await ui.closeStructure(page);
      else await ui.openLayers(page);
      await settle(page);
      await settle(page);
    };
    const strikes = async () => {
      await page.keyboard.press('r');
      const before = await read.height(page, 260, 300);
      await page.mouse.click(...(await read.screenOf(page, 260, 300)));
      return (await read.height(page, 260, 300)) > before;
    };
    for (const name of ['the whole width', 'less width']) {
      const {isFull, isSharp} = await canvas();
      check(`canvas follows the stage in ${name} ${at}`, isFull && isSharp);
      check(`fitted in ${name} ${at}`, await isFitted(page));
      check(`a stroke lands in ${name} ${at}`, await strikes());
      await toggleSide();
    }
    for (const space of ['sketch', 'atlas']) {
      await ui.openSpace(page, space);
      await toggleSide();
      const {isFull, isSharp} = await canvas();
      check(`${space} follows the stage ${at}`, isFull && isSharp);
      await toggleSide();
    }
    await ui.openSpace(page, 'map');
    await page.keyboard.press('h');
    await page.click('#zIn');
    await page.click('#zIn');
    await page.mouse.move(800, 400);
    await page.mouse.down();
    await page.mouse.move(700, 460, {steps: 4});
    await page.mouse.up();
    const before = await centre();
    await toggleSide();
    const after = await centre();
    const shift = Math.hypot(after.x - before.x, after.y - before.y) * after.zoom;
    check(`a moved map keeps its centre ${at}`, shift <= 1 && after.zoom === before.zoom, shift);
    await page.keyboard.press('0');
    check(`0 fits the map ${at}`, await isFitted(page));
  };

  /** What sticks out of the window, lies over something else or has a cut label. */
  const overlaps = (page) =>
    page.evaluate(() => {
      const found = [];
      const {scrollWidth, scrollHeight} = document.documentElement;
      if (scrollWidth > innerWidth || scrollHeight > innerHeight) found.push('the page scrolls');
      const apart = '#header, #groupStrip, #toolStrip, #stage, #sideLeft, #sideRight, #statusBar';
      const boxes = [...document.querySelectorAll(apart)]
        .filter((element) => element.checkVisibility())
        .map((element) => [element.id, element.getBoundingClientRect()]);
      for (const [i, [name, p]] of boxes.entries()) {
        if (p.left < 0 || p.right > innerWidth + 0.5 || p.bottom > innerHeight + 0.5)
          found.push(`${name} is out`);
        for (const [other, q] of boxes.slice(i + 1)) {
          const isApart =
            p.left >= q.right - 1 ||
            p.right <= q.left + 1 ||
            p.top >= q.bottom - 1 ||
            p.bottom <= q.top + 1;
          if (!isApart) found.push(`${name} × ${other}`);
        }
      }
      // neighbours in a row must not lie over each other
      for (const row of document.querySelectorAll(
        '#header, .menus, .headgroup, #groupList, .cmds',
      )) {
        const items = [...row.children]
          .filter((item) => item.checkVisibility())
          .map((item) => [item.textContent.trim(), item.getBoundingClientRect()]);
        for (const [i, [name, p]] of items.entries())
          for (const [other, q] of items.slice(i + 1))
            if (
              p.left < q.right - 1 &&
              q.left < p.right - 1 &&
              p.top < q.bottom - 1 &&
              q.top < p.bottom - 1
            )
              found.push(`${name} over ${other}`);
      }
      const names = '.app :is(button, h2, h3, label, output, dt, dd), .app .n, .app small, .app b';
      for (const element of document.querySelectorAll(names)) {
        if (!element.checkVisibility() || element.closest('.reg, #cardFacts dd')) continue;
        if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth)
          found.push(`cut: ${element.id || element.textContent.trim().slice(0, 40)}`);
      }
      const panel = document.getElementById('props');
      if (panel.checkVisibility() && panel.getBoundingClientRect().bottom > innerHeight)
        found.push('«Свойства» are out');
      return found;
    });

  /** The states of the page at one size, in both languages, in the standard layout and with docked panels. */
  const fits = (size) => async () => {
    const at = size.join('x');
    const visit = async (lang, isDocked) => {
      const where = `${at} ${lang} ${isDocked ? 'docked' : 'map'}`;
      const page = await open({size, lang, stored: isDocked ? {studio: '1'} : {}});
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
      await page.keyboard.press('h');
      await page.click('#zFit');
      await page.mouse.click(...(await ui.placeOf(page, 'Астера')));
      await inspect('selection');
      await ui.openLayers(page);
      await inspect('layers');
      await ui.setMapMode(page, 'height');
      await inspect('height view');
      await ui.openSpace(page, 'atlas');
      await inspect('atlas');
      await ui.openSpace(page, 'sketch');
      await inspect('sketch');
      await page.context().close();
    };
    for (const lang of ['ru', 'en'])
      for (const isDocked of [false, true]) await visit(lang, isDocked);
  };

  const all = {panels, options, storage, geometry, start, fits};
  const chosen = PARTS[process.argv[3]] ? [process.argv[3]] : Object.keys(PARTS);
  await run(Object.assign({}, ...chosen.map((name) => PARTS[name](all))));
})();
