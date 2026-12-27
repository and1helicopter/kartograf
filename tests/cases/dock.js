// The dock and the launcher: every tool in every workspace, the quick tools, main controls that are dragged or typed,
// targets, finishing a line, and that looking around neither arms a tool nor edits the map.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

const BIOMES = 14; // as in src/js/core/data-tables.js, the automatic one included
const RELIEF =
  'terrain,raise,smooth,flatten,peak,ridge,rock,rough,erode,terrace,cliff,canyon'.split(',');
const WORLD = {
  relief: RELIEF,
  water: ['river', 'lake', 'runoff', 'falls', 'erase'],
  cover: ['biome', 'materials', 'veg', 'zone', 'poi', 'erase'],
  struct: ['poi', 'town', 'road', 'plot', 'erase'],
  regions: ['region', 'select'],
};
const SKETCH = {
  skLand: ['sk_land', 'sk_sea'],
  skForms: ['sk_ridge', 'sk_valley', 'sk_gorge'],
  skLines: ['sk_river', 'sk_road'],
  skMarks: ['sk_mark', 'sk_erase', 'hand'],
};
// what the dock holds for a tool: sliders, then the other controls
const DOCK = {
  select: [],
  terrain: ['bSize', 'bStr', 'dockChips', 'dockTarget'],
  raise: ['bSize', 'bStr'],
  smooth: ['bSize', 'bStr'],
  rough: ['bSize', 'bStr'],
  rock: ['bSize', 'bStr'],
  ridge: ['bSize', 'bStr'],
  flatten: ['bSize', 'bStr', 'fH', 'fPick'],
  biome: ['bSize', 'dockTarget'],
  erode: ['bSize', 'bStr', 'eS'],
  terrace: ['bSize', 'bStr', 'tStep'],
  peak: ['pkH', 'dockTarget'],
  cliff: ['cH', 'cL', 'cRt'],
  canyon: ['kD', 'kT'],
  river: ['rW', 'rMe'],
  road: ['dW'],
  lake: ['lkDepth'],
  plot: ['dockTarget'],
  zone: ['dockTarget'],
  town: ['townRadius', 'dockTarget'],
  veg: ['vgDen'],
  runoff: ['dockNote', 'dockAction'],
  falls: ['dockNote', 'dockAction'],
  materials: ['dockNote'],
  region: ['dockNote'],
};
const CONTROLS =
  '#dockParams :is(input[type=range],#fH,#fPick,#cL,#cRt,#dockChips,#dockTarget,#dockNote,#dockAction)';

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);

  const groupsOf = async (page) => {
    await ui.openLauncher(page);
    const groups = await page
      .locator('#launcherTools [data-group]')
      .evaluateAll((sections) =>
        Object.fromEntries(
          sections.map((section) => [
            section.dataset.group,
            [...section.querySelectorAll('.tool')].map((b) => b.dataset.tool),
          ]),
        ),
      );
    await ui.closeLauncher(page);
    return groups;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const quick = (page) =>
    page.locator('#quickTools .quick').evaluateAll((all) => all.map((b) => b.dataset.tool));
  const pressCode = (page, key, code) =>
    page.evaluate(
      ([k, c]) =>
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', {key: k, code: c, bubbles: true, cancelable: true}),
        ),
      [key, code],
    );

  /** AC-10: ways to open the launcher, its contents and its keys. */
  async function launcher() {
    const page = await open({size: [1366, 768]});
    const isOpen = () => page.isVisible('#launcher');
    await page.click('#launchBtn');
    check('launcher by click', await isOpen());
    const fits = await page.evaluate(() => {
      const {scrollHeight, clientHeight} = document.getElementById('launcher');
      return scrollHeight <= clientHeight + 1;
    });
    check('launcher needs no scrolling', fits);
    await shot(page, 'dock_launcher');
    await page.keyboard.press('Escape');
    check('Esc closes and returns the focus', !(await isOpen()), await read.focus(page));
    check('focus on the button', (await read.focus(page)) === 'launchBtn');
    check('Esc keeps the tool', (await read.tool(page)) === 'select');
    await page.keyboard.press('/');
    check('launcher by /', await isOpen());
    await page.keyboard.press('/');
    if (await isOpen()) await page.keyboard.press('Escape');
    await pressCode(page, '.', 'Slash');
    check('launcher by the same key in Russian', await isOpen());
    await page.keyboard.press('Home');
    check('Home', (await page.evaluate(() => document.activeElement.dataset.tool)) === 'terrain');
    await page.keyboard.press('End');
    const last = await page.evaluate(() => document.activeElement.dataset.tool);
    check('End', last === 'select' || last === undefined, last);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    const next = await page.evaluate(() => document.activeElement.dataset.tool);
    await page.keyboard.press('Enter');
    check('chosen by Enter', (await read.tool(page)) === next && !(await isOpen()), next);
    await page.hover('#launchBtn');
    await ui.openLauncher(page);
    await page.hover('#launcherTools [data-tool="erode"]');
    const about = await page.textContent('.launcherfoot p');
    check('description on hover', /Дождь размывает/.test(about), about);
    await ui.closeLauncher(page);

    check('world tools', same(await groupsOf(page), WORLD), await groupsOf(page));
    await page.evaluate(() =>
      window.__kartograf.createRegion({x: 100, y: 100, size: 60}, 'Регион', 256, 0),
    );
    const region = {...WORLD, regions: ['select']};
    check('region tools', same(await groupsOf(page), region), await groupsOf(page));
    await page.click('#backWorld');
    await page.click('#vSketch');
    check('sketch tools', same(await groupsOf(page), SKETCH), await groupsOf(page));
  }

  /** AC-10, FR-24: sculpting offers the brushes and nothing else. */
  async function sculpting() {
    const page = await open({size: [1366, 768]});
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await ui.setSculpting(page, true);
    const brushes = Object.values(await groupsOf(page)).flat();
    const wanted = RELIEF.filter((id) => !['peak', 'cliff', 'canyon'].includes(id));
    check('sculpting tools', same(brushes.sort(), [...wanted, 'biome'].sort()), brushes);
    await ui.setSculpting(page, false);
    check('leaving drops the brush', (await read.tool(page)) === 'select');
  }

  /** AC-11 */
  async function quickTools() {
    const page = await open();
    check('first four', same(await quick(page), ['terrain', 'raise', 'river', 'poi']));
    await ui.pickTool(page, 'erode');
    const five = await quick(page);
    const kept = ['terrain', 'raise', 'river', 'poi'].filter((id, k) => five[k] === id);
    check('one is replaced, three stay', kept.length === 3 && five.includes('erode'), five);
    for (const id of kept) await page.click(`#quickTools [data-tool="${id}"]`);
    await ui.pickTool(page, 'smooth');
    const six = await quick(page);
    check('the oldest goes', !six.includes('erode') && six.includes('smooth'), six);
    await ui.pickTool(page, 'rock');
    const seven = await quick(page);
    check('then the next oldest', !seven.includes(kept[0]) && seven.includes('rock'), seven);
    const named = await page.locator('#quickTools [aria-pressed="true"] .n').textContent();
    check('the armed tool has its name', named === 'Скала', named);
    const titles = await page
      .locator('#dock button:visible')
      .evaluateAll((all) => all.filter((b) => !b.title && !b.innerText.trim()).length);
    check('signs without a name have a title', titles === 0, titles);
  }

  /** AC-12: the right controls, a constant height, no value twice. */
  async function everyTool() {
    const page = await open();
    const heights = new Set();
    const twice = () =>
      page.evaluate(() => {
        const seen = {};
        for (const label of document.querySelectorAll('#dock label, #inspector label')) {
          if (!label.checkVisibility() || label.querySelector('[type=checkbox]')) continue;
          const name = label.textContent.trim();
          seen[name] = (seen[name] || 0) + 1;
        }
        return Object.keys(seen).filter((name) => seen[name] > 1);
      });
    await ui.openInspector(page);
    for (const isPinned of [false, true]) {
      if (isPinned) await page.click('#studioPin');
      for (const [id, wanted] of Object.entries(DOCK)) {
        if (isPinned) await page.locator(`#paletteTools [data-tool="${id}"]`).first().click();
        else await ui.pickTool(page, id);
        await page.waitForTimeout(30);
        const shown = await page
          .locator(CONTROLS)
          .evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.id));
        const where = isPinned ? 'Studio' : 'dock';
        check(`${where} ${id}`, same([...shown].sort(), [...wanted].sort()), shown);
        const repeated = await twice();
        check(`${where} ${id}: nothing twice`, !repeated.length, repeated);
        heights.add(await page.evaluate(() => document.getElementById('dock').offsetHeight));
      }
    }
    check('constant height', heights.size === 1, [...heights]);
  }

  /** AC-13 and the slider part of AC-37. */
  async function values() {
    const page = await open();
    await page.keyboard.press('b');
    await ui.openInspector(page);
    await page.evaluate(() => {
      window.changes = 0;
      const watch = new MutationObserver((list) => {
        window.changes += list.filter((m) => m.addedNodes.length + m.removedNodes.length).length;
      });
      for (const id of ['inspector', 'launcher'])
        watch.observe(document.getElementById(id), {childList: true, subtree: true});
      window.slider = document.getElementById('bSize');
    });
    const box = await page.locator('#bSize').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 20, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 60, y, {steps: 12});
    const top = (await read.brush(page)).size;
    await page.mouse.move(box.x - 60, y, {steps: 12});
    const low = (await read.brush(page)).size;
    await page.mouse.up();
    check('one drag reaches both ends', top === 220 && low === 2, [top, low]);
    const after = await page.evaluate(() => ({
      isSame: window.slider === document.getElementById('bSize') && window.slider.isConnected,
      changes: window.changes,
    }));
    check('nothing is replaced while dragging', after.isSame && after.changes === 0, after);

    const field = () => page.inputValue('#bSize-v');
    await ui.typeValue(page, 'bSize', '12 км');
    const typed = (await read.brush(page)).size;
    check('km are applied', Math.abs(typed * 0.1797 - 12) < 0.2, [typed, await field()]);
    await page.keyboard.press(']');
    check(']', (await read.brush(page)).size > typed && /км/.test(await field()), await field());
    await page.keyboard.press('[');
    await ui.typeValue(page, 'bStr', '250');
    check('250 is limited', (await read.brush(page)).strength === 1);
    check('limited value is shown', (await page.inputValue('#bStr-v')) === '100%');
    await ui.typeValue(page, 'bStr', '');
    check('an empty value is ignored', (await read.brush(page)).strength === 1);
    check('and the old one is back', (await page.inputValue('#bStr-v')) === '100%');
    await page.fill('#bStr-v', '30');
    await page.press('#bStr-v', 'Escape');
    check('Esc restores', (await read.brush(page)).strength === 1);
    check('Esc keeps the tool', (await read.tool(page)) === 'terrain');

    await page.keyboard.press('f');
    await page.click('#fPick');
    const at = await read.screenOf(page, 260, 200);
    await page.mouse.click(...at);
    const wanted = Math.round(await read.height(page, 260, 200));
    const taken = [+(await page.inputValue('#fH')), (await read.brush(page)).flatH];
    check('height from the map', Math.abs(taken[0] - wanted) <= 60 && taken[0] === taken[1], taken);
    check('taking a height does not draw', (await read.undoN(page)) === 0);
  }

  /** AC-14 */
  async function targets() {
    const page = await open();
    await page.keyboard.press('b');
    const chips = page.locator('#dockChips .chip');
    const names = await chips.evaluateAll((all) => all.map((c) => [c.title, c.ariaLabel]));
    check('a chip per type', names.length === 10 && names.every(([t, l]) => t && l === t), names);
    await page.click('#dockChips [data-ter="7"]');
    check('chip chooses', (await read.brush(page)).terrain === 7);
    const shown = await page.innerText('#dockTarget');
    check('its name is written out', /Горы\s+\+2600 м/.test(shown), shown);
    await page.keyboard.press('g');
    await page.click('#dockTarget');
    const biomes = await page.locator('#dockMenu [data-bio]').count();
    check('all biomes', biomes === BIOMES, biomes);
    await shot(page, 'dock_biomes');
    await page.context().close();

    const small = await open({size: [1024, 640]});
    await small.keyboard.press('b');
    check('no chips at 1024', !(await small.isVisible('#dockChips')));
    await ui.chooseTarget(small, 'data-ter', 7);
    check('menu chooses', (await read.brush(small)).terrain === 7);
    check('menu closes', !(await small.isVisible('#dockMenu')));
  }

  /** AC-15: the buttons of the dock do what Enter and Esc do. */
  async function drafts() {
    const LINES = {
      river: [
        [200, 200],
        [230, 250],
        [240, 300],
      ],
      plot: [
        [200, 280],
        [230, 280],
        [230, 310],
        [200, 310],
      ],
      lake: [
        [280, 300],
        [310, 300],
        [310, 330],
        [280, 330],
      ],
    };
    const state = (page) =>
      page.evaluate(() => {
        const app = window.__kartograf;
        const {rivers, plots, lakes} = app.world();
        const strip = (list) => list.map(({id, ...rest}) => rest);
        let sum = 0;
        for (const v of app.elevRef()) sum += v;
        return JSON.stringify([strip(rivers), strip(plots), strip(lakes), sum, app.undoN()]);
      });
    const draw = async (how) => {
      const page = await open({size: [1366, 768]});
      const results = [];
      for (const [tool, points] of Object.entries(LINES)) {
        await ui.pickTool(page, tool);
        for (const at of points) await page.mouse.click(...(await read.screenOf(page, ...at)));
        await settle(page);
        if (how === 'dock') await page.click('#draftDone');
        else await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
        results.push(await state(page));
      }
      const before = await state(page);
      await ui.pickTool(page, 'river');
      for (const at of LINES.river) await page.mouse.click(...(await read.screenOf(page, ...at)));
      await settle(page);
      if (how === 'dock') await page.click('#draftDrop');
      else await page.keyboard.press('Escape');
      await settle(page);
      check(`${how}: cancelled`, (await state(page)) === before);
      check(`${how}: buttons go`, !(await page.isVisible('#dockDraft')));
      check(`${how}: tool stays`, (await read.tool(page)) === 'river');
      await page.context().close(); // one page at a time
      return results;
    };
    const byDock = await draw('dock');
    const byKeys = await draw('keys');
    for (const [k, tool] of Object.keys(LINES).entries())
      check(`${tool} by the dock equals Enter`, byDock[k] === byKeys[k], byDock[k].length);
  }

  /** AC-16: opening things changes nothing, the press that closes them neither. */
  async function safeLooks() {
    const page = await open();
    const at = await read.screenOf(page, 250, 260);
    const before = await read.height(page, 250, 260);
    const isUntouched = async () =>
      (await read.undoN(page)) === 0 && (await read.height(page, 250, 260)) === before;
    for (const [name, show] of Object.entries({
      launcher: () => ui.openLauncher(page),
      layers: () => ui.openLayers(page),
      places: () => ui.openPlaces(page),
    })) {
      await show();
      await page.mouse.click(...at);
      const isShut = !(await page.isVisible('.popover:not([hidden])'));
      check(`press closes ${name}`, isShut && (await isUntouched()));
      check(`and selects nothing after ${name}`, !(await page.isVisible('#objectCard')));
    }
    for (const id of ['vSketch', 'vAtlas', 'v2d']) await page.click('#' + id);
    check('workspaces arm nothing', (await read.tool(page)) === 'select');
    await page.mouse.click(...at);
    check('a click on land', await isUntouched());

    await page.keyboard.press('g');
    await page.click('#dockTarget');
    await page.mouse.click(...at);
    check('closing a menu with a brush does not draw', await isUntouched());
    await page.mouse.click(...at);
    await settle(page);
    check('the next press draws', (await read.undoN(page)) === 1);
  }

  /** FR-9, FR-16, FR-34: the keyboard works after a press on the map has closed a popover. */
  async function keysAfterPress() {
    const page = await open({size: [1366, 768]});
    const isOpen = () => page.isVisible('#launcher');
    const [x, y] = await read.screenOf(page, 40, 40);
    await ui.openLauncher(page);
    await page.mouse.click(x, y);
    check('a press on the map closes the launcher', !(await isOpen()));
    await page.keyboard.press('/');
    check('/ opens it again', await isOpen());
    // a press that becomes a drag ends without a click
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 20, {steps: 3});
    await page.mouse.up();
    check('a drag closes it too', !(await isOpen()));
    await page.focus('#layersToggle');
    await page.keyboard.press('Enter');
    check('Enter presses a button after that', await page.isVisible('#mapOpts'));
    await page.keyboard.press('Escape');

    await page.keyboard.press('/');
    await page.keyboard.press('b');
    const isArmed = (await read.tool(page)) === 'terrain';
    check('a tool key arms and closes the launcher', isArmed && !(await isOpen()));
    await page.click('#dockSettings');
    await page.click('#studioPin');
    await page.keyboard.press('/');
    const focused = await page.evaluate(() => {
      const {activeElement} = document;
      return activeElement.closest('#paletteTools') && activeElement.dataset.tool;
    });
    check('in Studio / leads to the palette', focused === 'terrain' && !(await isOpen()), focused);
  }

  /** FR-35: a page that starts in English has written its hints in English; they follow the language too. */
  async function hintLanguage() {
    const page = await open({lang: 'en'});
    const hints = () =>
      page
        .locator('#launcherTools .tool, #quickTools .quick')
        .evaluateAll((all) => all.map((entry) => entry.title));
    const isRussian = (hint) => /[а-яё]/i.test(hint);
    check('hints in English', !(await hints()).some(isRussian), await hints());
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    check('hints in Russian', (await hints()).every(isRussian), await hints());
  }

  /** AC-13: a visited field changes nothing, although it shows a rounded value. */
  async function roundedValues() {
    const page = await open();
    await page.keyboard.press('b');
    await ui.setSlider(page, 'bSize', 60);
    const size = async () => (await read.brush(page)).size;
    const shown = await page.inputValue('#bSize-v');
    for (const key of ['Escape', 'Tab', 'Enter']) {
      await page.focus('#bSize-v');
      await page.keyboard.press(key);
      check(`${key} keeps the size`, (await size()) === 60, await size());
    }
    await page.fill('#bSize-v', '20');
    await page.press('#bSize-v', 'Escape');
    const back = [await size(), await page.inputValue('#bSize-v')];
    check('Esc drops what was typed', same(back, [60, shown]), back);
    await page.keyboard.press('k');
    await ui.setSlider(page, 'kT', 1010);
    await page.evaluate(() => (window.__kartograf.brush().cnUser = false));
    await page.focus('#kT-v');
    await page.keyboard.press('Tab');
    const {cnUser} = await read.brush(page);
    const width = await page.inputValue('#kT');
    check('a visit is not a choice of a width', !cnUser && width === '1010', [cnUser, width]);
  }

  /** AC-3: 28 px of every slider in the dock belong to the pointer. */
  async function sliderArea() {
    const page = await open({size: [1366, 768]});
    const small = () =>
      page.locator('#dock input[type=range]').evaluateAll((all) =>
        all
          .filter((slider) => slider.checkVisibility())
          .map((slider) => {
            const {left, top, width, height} = slider.getBoundingClientRect();
            const isReached = [1, height / 2, height - 1].every(
              (dy) => document.elementFromPoint(left + width / 2, top + dy) === slider,
            );
            return {id: slider.id, height, isReached};
          })
          .filter(({height, isReached}) => height < 28 || !isReached),
      );
    for (const id of ['terrain', 'erode', 'canyon', 'town']) {
      await ui.pickTool(page, id);
      const found = await small();
      check(`sliders of ${id}`, !found.length, found);
    }
    await page.click('#vAtlas');
    const found = await small();
    check('slider of the atlas', (await page.isVisible('#markSize')) && !found.length, found);
  }

  /** FR-9: a key stands only at the entry it arms, in both kinds of tools. */
  async function shownKeys() {
    const page = await open({size: [1366, 768]});
    const start = async (tab) => {
      await page.keyboard.press('h');
      await page.evaluate((wanted) => window.__kartograf.setTab(wanted), tab);
    };
    const armed = () =>
      page.evaluate(() => [window.__kartograf.tool(), window.__kartograf.state().tab]);
    for (const tab of ['nature', 'struct']) {
      await start(tab);
      await ui.openLauncher(page);
      const entries = await page.locator('#launcherTools .tool').evaluateAll((all) =>
        all.map((entry) => ({
          id: entry.dataset.tool,
          tab: entry.dataset.tab,
          name: entry.querySelector('.n').textContent,
          key:
            entry.querySelector('kbd')?.checkVisibility() && entry.querySelector('kbd').textContent,
          title: entry.title,
        })),
      );
      await ui.closeLauncher(page);
      if (tab === 'nature') await shot(page, 'dock_keys');
      for (const {id, name, key, title, ...entry} of entries) {
        const isNamed = / \([A-Z]\)$/.test(title);
        check(`${tab}: title of ${name}`, isNamed === !!key, title);
        if (!key) continue;
        await start(tab);
        await page.keyboard.press(key.toLowerCase());
        const [tool, now] = await armed();
        const isShared = ['poi', 'erase'].includes(id);
        check(`${tab}: ${key} arms ${name}`, tool === id && (!isShared || now === entry.tab), now);
      }
      const keys = entries.filter(({id, key}) => key && ['poi', 'erase'].includes(id));
      check(`${tab}: keys of shared tools`, keys.length > 0 && keys.every((e) => e.tab === tab));

      await page.keyboard.press('o'); // back among the quick tools
      await start(tab);
      const quickPoi = page.locator('#quickTools [data-tool="poi"]');
      const hasKey = /\(O\)$/.test(await quickPoi.getAttribute('title'));
      check(`${tab}: O on the quick button`, hasKey === (tab === 'struct'));
      await page.keyboard.press('o');
      const name = await quickPoi.innerText();
      const wanted = tab === 'nature' ? 'Природное место' : 'Объект';
      check(`${tab}: name of the armed object`, name.trim() === wanted, name);
    }
    await ui.pickTool(page, 'erase', 'cover');
    await ui.openLauncher(page);
    const current = await page
      .locator('#launcherTools [aria-pressed="true"]')
      .evaluateAll((all) => all.map((entry) => entry.closest('section').dataset.group));
    check('one entry is current', same(current, ['cover']), current);
  }

  await run({
    launcher,
    sculpting,
    quickTools,
    everyTool,
    values,
    roundedValues,
    sliderArea,
    shownKeys,
    hintLanguage,
    keysAfterPress,
    targets,
    drafts,
    safeLooks,
  });
})();
