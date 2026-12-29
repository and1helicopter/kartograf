// The strips and «Свойства»: every tool by its button and by its key, its controls, values that are dragged or typed,
// targets, finishing a line, commands that cannot run now, and the pause: looking around never edits the map.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

const BIOMES = 14; // as in src/js/core/data-tables.js, the automatic one included
// the tools of every group; each one is taken with its button and with its default key
const WORLD = {
  edit: {select: 'h', erase: 'e'},
  relief: {
    raise: 'r',
    terrain: 'b',
    flatten: 'f',
    smooth: 's',
    ridge: 'x',
    terrace: 't',
    erode: 'w',
    rough: 'u',
    peak: 'y',
    rock: 'j',
    cliff: 'c',
    canyon: 'k',
  },
  water: {river: 'v', lake: 'n', runoff: '', falls: ''},
  nature: {biome: 'g', veg: 'a', materials: ''},
  objects: {poi: 'o'},
  towns: {town: 'i', plot: 'p'},
  roads: {road: 'd'},
  areas: {region: 'm', zone: 'z'},
};
const SKETCH = {
  skLand: {sk_land: 'l', sk_sea: 'w'},
  skForms: {sk_ridge: 'g', sk_valley: 'v', sk_gorge: 'k'},
  skLines: {sk_river: 'r', sk_road: 'd'},
  skMarks: {sk_mark: 'm', sk_erase: 'e', hand: 'h'},
};
// what stands at the top of «Свойства» for a tool: sliders, then the other controls
const CONTROLS_OF = {
  terrain: ['bSize', 'bStr', 'toolChips'],
  raise: ['bSize', 'bStr'],
  smooth: ['bSize', 'bStr'],
  rough: ['bSize', 'bStr'],
  rock: ['bSize', 'bStr'],
  ridge: ['bSize', 'bStr'],
  flatten: ['bSize', 'bStr', 'fH', 'fPick'],
  biome: ['bSize', 'toolTarget'],
  erode: ['bSize', 'bStr', 'eS'],
  terrace: ['bSize', 'bStr', 'tStep'],
  peak: ['pkH', 'toolTarget'],
  cliff: ['cH', 'cL', 'cRt'],
  canyon: ['kD', 'kT'],
  river: ['rW', 'rMe'],
  road: ['dW'],
  lake: ['lkDepth'],
  plot: ['toolTarget'],
  zone: ['toolTarget'],
  poi: ['toolTarget'],
  town: ['townRadius', 'toolChips'],
  erase: ['toolChips'],
  veg: ['vgDen'],
};
const CONTROLS = '#toolParams :is(input[type=range],#fH,#fPick,#cL,#cRt,#toolChips,#toolTarget)';

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);
  const LAPTOP = {size: [1366, 768]};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /** Every tool stands in its group, is taken with its button and its key, and no key means two things. */
  async function everyTool() {
    const page = await open(LAPTOP);
    const commands = await ui.listCommands(page);
    const ids = commands.map(({id}) => id);
    check('no command twice', new Set(ids).size === ids.length);
    const KINDS = {
      map: ['map', 'scene', 'caves'],
      sketch: ['sketch'],
      atlas: ['atlas'],
    };
    const doubled = Object.values(KINDS).flatMap((spaces) => {
      const keys = commands
        .filter((command) => !command.spaces || command.spaces.some((at) => spaces.includes(at)))
        .flatMap((command) => command.keys || []);
      return keys.filter((key, i) => keys.indexOf(key) !== i);
    });
    check('no key twice', !doubled.length, doubled);

    const twice = () =>
      page.evaluate(() => {
        const names = [...document.querySelectorAll('#props label')]
          .filter((label) => label.checkVisibility() && !label.querySelector('[type=checkbox]'))
          .map((label) => label.textContent.trim());
        return names.filter((name, i) => names.indexOf(name) !== i);
      });
    const visit = async (tools, reset) => {
      for (const [group, list] of Object.entries(tools)) {
        const listed = await ui.listTools(page, group);
        check(`tools of ${group}`, same(listed.sort(), Object.keys(list).sort()), listed);
        for (const [id, key] of Object.entries(list)) {
          await ui.pickTool(page, id);
          check(`${id} by its button`, (await read.tool(page)) === id, await read.tool(page));
          if (CONTROLS_OF[id]) {
            const shown = await page
              .locator(CONTROLS)
              .evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.id));
            check(`${id}: controls`, same(shown.sort(), [...CONTROLS_OF[id]].sort()), shown);
          }
          const repeated = await twice();
          check(`${id}: nothing twice`, !repeated.length, repeated);
          if (!key) continue;
          await page.keyboard.press(reset);
          await page.keyboard.press(key);
          check(`${id} by its key`, (await read.tool(page)) === id, await read.tool(page));
          check(`${id}: its group is open`, (await ui.openGroupOf(page)) === group);
        }
      }
    };
    await visit(WORLD, 'h');
    await ui.openSpace(page, 'sketch');
    await visit(SKETCH, 'h');
    check('nothing is edited', (await read.undoN(page)) === 0);
  }

  /** A slider is one element while it is dragged; a typed value goes through the same limits. */
  async function values() {
    const page = await open();
    await page.keyboard.press('b');
    await page.evaluate(() => {
      window.changes = 0;
      const watch = new MutationObserver((list) => {
        window.changes += list.filter((m) => m.addedNodes.length + m.removedNodes.length).length;
      });
      watch.observe(document.getElementById('props'), {childList: true, subtree: true});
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
    const around = [];
    for (const x of [259, 260, 261])
      for (const y of [199, 200, 201]) around.push(Math.round(await read.height(page, x, y)));
    await page.mouse.click(...(await read.screenOf(page, 260.5, 200.5)));
    const taken = [+(await page.inputValue('#fH')), Math.round((await read.brush(page)).flatH)];
    const isNear = taken[0] >= Math.min(...around) - 1 && taken[0] <= Math.max(...around) + 1;
    check('height from the map', isNear && taken[0] === taken[1], [taken, around]);
    check('taking a height does not draw', (await read.undoN(page)) === 0);
  }

  /** A visited field changes nothing, although it shows a rounded value. */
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

  /** Targets: chips for a few of them, a menu for many. */
  async function targets() {
    const page = await open(LAPTOP);
    await page.keyboard.press('b');
    const chips = await page.locator('#toolChips .chip').count();
    check('a chip per type', chips === 10, chips);
    await ui.chooseTarget(page, 'data-ter', 7);
    check('chip chooses', (await read.brush(page)).terrain === 7);
    check('and is pressed', await page.isVisible('#toolChips [data-ter="7"][aria-pressed="true"]'));
    await page.keyboard.press('g');
    await page.click('#toolTarget');
    const biomes = await page.locator('#targetMenu [data-bio]').count();
    check('all biomes', biomes === BIOMES, biomes);
    await shot(page, 'ribbon_biomes');
    await page.click('#targetMenu [data-bio="3"]');
    check('menu chooses', (await read.brush(page)).biome === 3);
    check('menu closes', !(await page.isVisible('#targetMenu')));
  }

  /** «Завершить» and «Отменить линию» do what Enter and Esc do, with «Свойства» closed. */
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
      const page = await open(LAPTOP);
      const results = [];
      for (const [tool, points] of Object.entries(LINES)) {
        await ui.pickTool(page, tool);
        await ui.closeProps(page);
        for (const at of points) await page.mouse.click(...(await read.screenOf(page, ...at)));
        await settle(page);
        if (how === 'buttons') await page.click('#draftDone');
        else await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
        results.push(await state(page));
      }
      const before = await state(page);
      await ui.pickTool(page, 'river');
      for (const at of LINES.river) await page.mouse.click(...(await read.screenOf(page, ...at)));
      await settle(page);
      if (how === 'buttons') await page.click('#draftDrop');
      else await page.keyboard.press('Escape');
      await settle(page);
      check(`${how}: cancelled`, (await state(page)) === before);
      check(`${how}: buttons go`, !(await page.isVisible('#lineActions')));
      check(`${how}: tool stays`, (await read.tool(page)) === 'river');
      await page.context().close(); // one page at a time
      return results;
    };
    const byButtons = await draw('buttons');
    const byKeys = await draw('keys');
    for (const [k, tool] of Object.keys(LINES).entries())
      check(`${tool} by the button equals Enter`, byButtons[k] === byKeys[k], byButtons[k].length);
  }

  /** The number of edits and the sum of the heights: what must not change. */
  const ground = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const {atlas, caves} = app.world();
      let sum = 0;
      for (const height of app.elevRef()) sum += height;
      const {land = [], lines = [], marks = []} = app.sketch() || {};
      const drawn = [land, lines, marks, atlas.marks, caves].map((list) => list.length);
      return JSON.stringify([app.undoN(), sum, drawn]);
    });

  /** A group that is only looked at holds the tool, the sketch and the diagram; a started line stays. */
  async function pause() {
    const page = await open(LAPTOP);
    const at = await read.screenOf(page, 240, 250);
    await page.keyboard.press('v');
    for (const [x, y] of [
      [200, 200],
      [230, 250],
      [240, 300],
    ])
      await page.mouse.click(...(await read.screenOf(page, x, y)));
    const rivers = () => page.evaluate(() => window.__kartograf.riversN());
    const before = await rivers();
    await ui.openGroup(page, 'nature');
    await page.mouse.click(...at);
    await page.keyboard.press('Escape');
    check('Esc shows the group of the tool', (await ui.openGroupOf(page)) === 'water');
    check('the line is still there', await page.isVisible('#lineActions'));
    await page.keyboard.press('Enter');
    await page.waitForFunction((n) => window.__kartograf.riversN() === n, before + 1);
    const points = await page.evaluate(() => window.__kartograf.world().rivers.at(-1).pts.length);
    check('three points finished by Enter', points >= 3, points);
    await ui.openGroup(page, 'nature');
    await page.click('#groupList [data-group="nature"]');
    check('a second press resumes too', (await ui.openGroupOf(page)) === 'water');

    // four steps back, one for each press of Esc
    await page.mouse.click(...at);
    await ui.openGroup(page, 'nature');
    await page.keyboard.press('Control+k');
    const steps = [
      ['search closes', () => page.isHidden('#search')],
      ['the pause ends', () => page.isHidden('#statusTool.paused')],
      ['the line goes', () => page.isHidden('#lineActions')],
      ['«Выбор» is taken', async () => (await read.tool(page)) === 'select'],
    ];
    for (const [name, isDone] of steps) {
      check(`before: ${name}`, !(await isDone()));
      await page.keyboard.press('Escape');
      check(name, await isDone());
    }

    for (const [space, tool, group] of [
      ['sketch', 'sk_mark', 'skForms'],
      ['atlas', '', 'paper'],
    ]) {
      await ui.openSpace(page, space);
      if (tool) await ui.pickTool(page, tool);
      await ui.openGroup(page, group);
      const still = await ground(page);
      await page.mouse.click(...at);
      await settle(page);
      check(`${space}: no mark during the pause`, (await ground(page)) === still);
      await page.keyboard.press('Escape');
      await page.mouse.click(...at);
      await settle(page);
      check(`${space}: a mark after it`, (await ground(page)) !== still);
    }
  }

  /** Looking around neither arms a tool nor edits; the press that closes a menu does not draw. */
  async function safeLooks() {
    const page = await open(LAPTOP);
    const at = await read.screenOf(page, 250, 260);
    const before = await ground(page);
    for (const group of Object.keys(WORLD)) await ui.openGroup(page, group);
    for (const menu of ['file', 'projectMenu', 'settings', 'help']) {
      await page.click(`[data-menu="${menu}"]`);
      check(`menu ${menu}`, await page.isVisible('#menuPopover'));
      await page.mouse.click(...at);
      check(`a press closes ${menu}`, await page.isHidden('#menuPopover'));
    }
    for (const space of ['sketch', 'atlas', 'map']) await ui.openSpace(page, space);
    await page.mouse.click(...at);
    check('nothing armed', (await read.tool(page)) === 'select');
    check('nothing edited', (await ground(page)) === before);

    await page.keyboard.press('g');
    await page.click('#toolTarget');
    await page.mouse.click(...at);
    check('closing a menu with a brush does not draw', (await ground(page)) === before);
    await page.mouse.click(...at);
    await settle(page);
    check('the next press draws', (await read.undoN(page)) === 1);

    // the menus from the keyboard alone
    await page.focus('[data-menu="file"]');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    const label = await page.getAttribute('[data-menu="projectMenu"]', 'aria-expanded');
    check('the arrows go to the next menu', label === 'true', label);
    await page.keyboard.press('Escape');
    const focus = await page.evaluate(() => document.activeElement.dataset.menu);
    check('Esc gives the focus back', focus === 'projectMenu', focus);
    await page.focus('#groupList [data-group="relief"]');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    check('the arrows go along the groups', (await ui.openGroupOf(page)) === 'water');
  }

  /** Commands that cannot run now: the reason, the way out, and the setting that hides them. */
  async function unavailable() {
    const page = await open(LAPTOP);
    const reason = async (id) => {
      await ui.runCommand(page, id);
      return page.textContent('#blockedText');
    };
    const before = await ground(page);
    check('a planned command', (await reason('stamp')) === 'Ещё не сделано');
    check(
      'says it on its button',
      (await page.getAttribute('[data-command="stamp"]', 'title')).includes('Ещё не сделано'),
    );
    check('and changes nothing', (await ground(page)) === before);
    await page.click('#vPair', {force: true});
    check('two views side by side', /следующем этапе/.test(await page.textContent('#blockedText')));
    await page.evaluate(() =>
      window.__kartograf.createRegion({x: 100, y: 100, size: 60}, 'Регион', 256, 0),
    );
    check('a region in a region', /регион/.test(await reason('region')));
    check('a sketch in a region', /регион/.test(await reason('sketch')));
    await page.click('#blockedFix');
    check(
      'its button leads to the sketch',
      await page.evaluate(() => window.__kartograf.inSketch()),
    );
    await ui.openSpace(page, 'map');
    await ui.openSettings(page, 'setFrame');
    await page.uncheck('#opt-showsUnavailable');
    await page.keyboard.press('Escape');
    await ui.openGroup(page, 'relief');
    const left = await page.locator('#toolList [aria-disabled="true"]').count();
    check('hidden by the setting', left === 0, left);
  }

  /** The same in 3D: a brush sculpts, a tool of the flat map leads there, a pause holds the ground. */
  async function scene() {
    const page = await open(LAPTOP);
    await page.keyboard.press('2');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    const at = await page.evaluate(() => window.__kartograf.project3D(256, 280));
    const press = async () => {
      await page.mouse.move(...at);
      await page.mouse.down();
      await page.waitForTimeout(100);
      await page.mouse.up();
      await settle(page);
    };
    await ui.pickTool(page, 'raise');
    await ui.openGroup(page, 'water');
    await press();
    check('the pause holds the ground', (await read.undoN(page)) === 0);
    await page.keyboard.press('Escape');
    await press();
    check('a brush sculpts in one step', (await read.undoN(page)) === 1);
    await shot(page, 'ribbon_3d');
    await page.keyboard.press('h');
    await press();
    check('«Выбор» does not', (await read.undoN(page)) === 1);
    await ui.runCommand(page, 'river');
    const reason = await page.textContent('#blockedText');
    check('the river belongs to the flat map', /2D/.test(reason), reason);
    await page.click('#blockedFix');
    const {view} = await page.evaluate(() => window.__kartograf.viewState());
    check(
      'its button goes there with the river',
      view !== '3d' && (await read.tool(page)) === 'river',
    );

    await ui.openSpace(page, 'caves');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await ui.openGroup(page, 'relief');
    const caves = () => page.evaluate(() => window.__kartograf.world().caves.length);
    await press();
    check('no cave during the pause', (await caves()) === 0);
    await page.keyboard.press('Escape');
    await press();
    check('a cave after it', (await caves()) === 1);
  }

  /** A page that starts in English has written its hints in English; they follow the language too. */
  async function hintLanguage() {
    const page = await open({lang: 'en'});
    const hints = () =>
      page
        .locator('#groupList .group, #toolList .cmd')
        .evaluateAll((all) => all.flatMap((entry) => [entry.title, entry.textContent]));
    const isRussian = (hint) => /[а-яё]/i.test(hint);
    for (const group of ['relief', 'water', 'display', 'instruments', 'generate']) {
      await ui.openGroup(page, group);
      check(`${group} in English`, !(await hints()).some(isRussian), await hints());
    }
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    await settle(page);
    check('hints in Russian', (await hints()).every(isRussian), await hints());
  }

  await run({
    everyTool,
    values,
    roundedValues,
    targets,
    drafts,
    pause,
    safeLooks,
    unavailable,
    hintLanguage,
    scene,
  });
})();
