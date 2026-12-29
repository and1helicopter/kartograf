// What the frame must not lose or do by itself: a panel in the middle of a drag, keys that belong to a control, the
// tool of another map, keys of other commands, auto-hidden panels after Tab, and the person's own options.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const open = (options = {}) =>
    session.open({size: [1366, 768], acceptDownloads: false, ...options});

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const layoutOf = (page) => page.evaluate(() => window.__kartograf.layout().current);
  const boxOf = (page, selector) => page.locator(selector).boundingBox();
  const find = async (page, text) => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await settle(page);
  };
  const choosePlace = async (page, panel, label) => {
    await page.click(`#${panel} [data-panel-menu]`);
    await ui.chooseItem(page, label);
  };
  /** Counts how often the page writes to localStorage. */
  const countWrites = (page) =>
    page.evaluate(() => {
      const {setItem} = Storage.prototype;
      window.writes = 0;
      Storage.prototype.setItem = function count(...given) {
        window.writes++;
        return setItem.apply(this, given);
      };
    });

  /** A docked panel leaves its side in the middle of the drag and follows the pointer to the release. */
  async function undock() {
    const page = await open();
    await page.keyboard.press('r');
    await ui.openLayers(page);
    for (const [panel, label] of [
      ['props', 'Справа'],
      ['structure', 'Слева'],
    ]) {
      await choosePlace(page, panel, label);
      const from = await boxOf(page, `#${panel} .panelhead h2`);
      await page.mouse.move(from.x + 5, from.y + 5);
      await page.mouse.down();
      await page.mouse.move(700, 300, {steps: 5});
      const midway = await boxOf(page, `#${panel}`);
      const isFloating = (await layoutOf(page)).panels[panel].place === 'float';
      check(
        `${panel}: floats during the drag`,
        isFloating && Math.abs(midway.y - 300) < 40,
        midway,
      );
      await page.mouse.move(520, 420, {steps: 5});
      await page.mouse.up();
      const dropped = await boxOf(page, `#${panel}`);
      const isMoved = Math.abs(dropped.x - midway.x + 180) < 2 && dropped.y > midway.y + 100;
      check(`${panel}: follows to the release`, isMoved, [midway, dropped]);
      await page.mouse.move(900, 200, {steps: 3});
      check(`${panel}: is let go`, same(await boxOf(page, `#${panel}`), dropped));
      await ui.whenReady(page);
      const saved = await page.evaluate(() => JSON.parse(localStorage['kartograf.layout']).layout);
      check(`${panel}: its place is saved`, saved.panels[panel].place === 'float', saved.panels);
      await page.click(`#${panel} [data-panel-close]`);
      if (panel === 'props') await page.keyboard.press('r');
    }
    check('the map is not edited', (await read.undoN(page)) === 0);

    // an edge is dragged through many widths, and one of them is saved
    await ui.openProps(page);
    await choosePlace(page, 'props', 'Справа');
    const {width} = await boxOf(page, '#props');
    const edge = await boxOf(page, '#props .splitter');
    await countWrites(page);
    await page.mouse.move(edge.x + edge.width / 2, 400);
    await page.mouse.down();
    await page.mouse.move(edge.x - 60, 400, {steps: 12});
    check('the width follows', (await boxOf(page, '#props')).width > width + 40);
    check('nothing is saved meanwhile', (await page.evaluate(() => window.writes)) === 0);
    await page.mouse.up();
    check('saved once at the end', (await page.evaluate(() => window.writes)) === 1);
  }

  /** Enter and Space work on the control that the keyboard has reached, not on the map. */
  async function ownKeys() {
    const page = await open();
    await page.keyboard.press('r');
    const block = page.locator('#toolBody details:visible').first();
    const isOpen = () => block.evaluate((details) => details.open);
    const atFirst = await isOpen();
    await page.focus('#bSize');
    for (let k = 0; k < 12; k++) {
      if (await page.evaluate(() => document.activeElement.tagName === 'SUMMARY')) break;
      await page.keyboard.press('Tab');
    }
    for (const key of ['Enter', 'Space']) {
      const before = await isOpen();
      await page.keyboard.press(key);
      check(`${key} on the title of a folded block`, (await isOpen()) !== before);
    }
    check('it is as it was', (await isOpen()) === atFirst);

    // the note about a command that cannot run stands outside the strips
    await ui.openSpace(page, 'atlas');
    await find(page, 'сгладить');
    await page.focus('#blockedFix');
    await page.keyboard.press('Space');
    await settle(page);
    const {mode2d, space} = await page.evaluate(() => window.__kartograf.viewState());
    const tool = await read.tool(page);
    check('Space presses the button of a note', tool === 'smooth', [mode2d, space, tool]);
  }

  /** A region that is opened while a tool of another view was on hold can be edited at once. */
  async function pausedMaps() {
    for (const space of ['sketch', 'atlas']) {
      const page = await open();
      // a copy of the open map stands for a region: nothing is generated here
      await page.evaluate(() => {
        const app = window.__kartograf;
        const world = {...app.world(), sketch: undefined, atlas: undefined};
        const rect = {x: 0, y: 0, size: world.N};
        app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
      });
      await page.keyboard.press('r');
      await ui.openSpace(page, space);
      const other = await page
        .locator('#groupList .group[aria-expanded="false"]')
        .first()
        .getAttribute('data-group');
      await ui.openGroup(page, other);
      check(`${space}: on hold`, await page.isVisible('#statusTool.paused'));
      await find(page, 'Проба');
      const {kind} = await page.evaluate(() => window.__kartograf.state());
      check(`${space}: the region is open`, kind === 'region', kind);
      check(`${space}: nothing is on hold`, !(await page.locator('#statusTool.paused').count()));
      if ((await read.tool(page)) !== 'raise') await page.keyboard.press('r');
      const before = await read.height(page, 260, 300);
      await page.mouse.click(...(await read.screenOf(page, 260, 300)));
      check(`${space}: the brush works`, (await read.height(page, 260, 300)) > before);
      await page.context().close();
    }
  }

  /** Every command that would lose a key is named; nothing changes without a yes. */
  async function conflicts() {
    const page = await open();
    const all = await ui.listCommands(page);
    const losers = all.filter(({keys}) => keys?.includes('R'));
    const taker = all.find(({id}) => id === 'search');
    check('the key is used in several views', losers.length > 1 && !taker.spaces, losers);
    const keyOf = (id) => page.textContent(`[data-key="${id}"] .keybutton`);
    const keysNow = () => Promise.all([...losers, taker].map(({id}) => keyOf(id)));
    const isAsked = () => page.isVisible('#askModal');
    const press = async (id, key) => {
      await page.click(`[data-key="${id}"] .keybutton`);
      await page.keyboard.press(key);
      await page.waitForSelector('#askModal', {state: 'visible'});
      return page.textContent('#askText');
    };
    await ui.openSettings(page, 'setKeys');
    const start = await keysNow();
    const text = await press('search', 'r');
    const isNamed = losers.every(({name}) => text.includes(`R — «${name}»`));
    check('the question names every one', isNamed && text.includes(taker.name), text);
    await shot(page, 'shell_state_conflicts');
    await page.click('#askCancel');
    check('Cancel changes nothing', same(await keysNow(), start), await keysNow());
    await press('search', 'r');
    await page.keyboard.press('Escape');
    check(
      'Esc closes the question alone',
      !(await isAsked()) && (await page.isVisible('#setModal')),
    );
    check('and changes nothing', same(await keysNow(), start));
    await press('search', 'r');
    await page.click('#askGo');
    await page.waitForSelector('#askModal', {state: 'hidden'});
    const given = await keysNow();
    const isGiven = given.at(-1).startsWith('R') && given.slice(0, -1).every((k) => k !== 'R');
    check('a yes moves the key from all', isGiven, given);

    // the default key of one command is taken now: its reset asks the same question
    const [{id}] = losers;
    const reset = `[data-key="${id}"] [data-reset]`;
    await page.click(reset);
    const back = await page.textContent('#askText');
    check('a reset asks too', back.includes(`R — «${taker.name}»`), back);
    await page.click('#askCancel');
    check('Cancel keeps the keys', same(await keysNow(), given), await keysNow());
    await page.click(reset);
    await page.mouse.click(5, 5);
    check('so does a press beside it', !(await isAsked()) && same(await keysNow(), given));
    await page.click(reset);
    await page.click('#askGo');
    await page.waitForSelector('#askModal', {state: 'hidden'});
    const [own, taken] = [await keyOf(id), await keyOf('search')];
    check('a yes brings the key back', own === start[0] && !taken.includes('R'), [own, taken]);
    await page.click('[data-key="search"] [data-reset]');
    check('a reset without conflicts does not ask', !(await isAsked()));
    await page.keyboard.press('Escape');
    check('Esc then closes the settings', !(await page.isVisible('#setModal')));

    // «/» on a German keyboard is Shift+7
    await page.evaluate(() => {
      const press = {key: '/', code: 'Digit7', shiftKey: true, bubbles: true, cancelable: true};
      document.body.dispatchEvent(new KeyboardEvent('keydown', press));
    });
    check('«/» on a digit opens the search', await page.isVisible('#search'));
  }

  /** After Tab an edge brings back the tab of an auto-hidden panel, and the tab its panel. */
  async function bareEdges() {
    const page = await open();
    await page.keyboard.press('r');
    await ui.openLayers(page);
    await choosePlace(page, 'props', 'Справа');
    for (const panel of ['props', 'structure']) {
      await choosePlace(page, panel, 'Скрывать автоматически');
      await page.mouse.move(700, 400);
      await page.waitForSelector(`#${panel}`, {state: 'hidden'});
    }
    await page.evaluate(() => document.activeElement.blur());
    const visit = async (at, panel, x) => {
      const tabs = panel === 'props' ? '#tabsRight' : '#tabsLeft';
      await page.keyboard.press('Tab');
      check(`${at}: only the map`, !(await page.isVisible(tabs)));
      await page.mouse.move(x, 400);
      check(`${at}: the edge shows the tab`, await page.isVisible(tabs));
      await page.hover(`[data-edge-tab="${panel}"]`);
      check(`${at}: the tab shows the panel`, await page.isVisible(`#${panel}`));
      const [box, tab] = [await boxOf(page, `#${panel}`), await boxOf(page, tabs)];
      const isBeside = box && (box.x >= tab.x + tab.width - 1 || box.x + box.width <= tab.x + 1);
      check(`${at}: beside the tab`, isBeside, [box, tab]);
      await page.mouse.move(box.x + box.width / 2, box.y + 60, {steps: 4});
      await page.waitForTimeout(400);
      check(`${at}: it stays under the pointer`, await page.isVisible(`#${panel}`));
      if (panel === 'props') await shot(page, `shell_state_bare_${at.replace(' ', '_')}`);
      await page.mouse.move(at.startsWith('960') ? 480 : 683, 400, {steps: 4});
      await page.waitForSelector(`#${panel}`, {state: 'hidden'});
      check(`${at}: and goes away`, !(await page.isVisible(tabs)));
      await page.keyboard.press('Tab');
    };
    await visit('1366 right', 'props', 1364);
    await visit('1366 left', 'structure', 1);
    for (const panel of ['props', 'structure']) {
      await page.hover(`[data-edge-tab="${panel}"]`);
      await choosePlace(page, panel, 'Скрывать автоматически');
    }
    await page.setViewportSize({width: 960, height: 800});
    await page.mouse.move(480, 400);
    await page.waitForSelector('#structure', {state: 'hidden'});
    await page.evaluate(() => document.activeElement.blur());
    await visit('960 right', 'props', 958);

    // a strip, a tab and a docked panel at one edge stand one after another
    await page.setViewportSize({width: 1366, height: 768});
    await ui.runFromMenu(page, 'settings', 'arrange');
    await page.click('#toolStrip .striphandle');
    await ui.chooseItem(page, 'Слева');
    await page.click('#arrangeDone');
    await page.keyboard.press('Tab');
    await page.mouse.move(1, 400);
    const strip = await boxOf(page, '#toolStrip');
    const side = await boxOf(page, '#structure');
    check('a strip does not cover a panel', side.x >= strip.x + strip.width - 1, [strip, side]);
  }

  /** The standard and the named layouts move things; the look, the Tab choices and the keys stay. */
  async function preferences() {
    const older = {
      strips: {tools: {place: 'left'}},
      hiddenGroups: ['water'],
      options: {density: 'compact', fontTool: 12, hasLabels: true, bareKeeps: ['header']},
    };
    const layout = JSON.stringify({layout: {}, named: [{name: 'Старая', layout: older}]});
    const page = await open({stored: {layout, keys: JSON.stringify({smooth: ['Y']})}});
    await ui.openSettings(page, 'setFrame');
    for (const [name, value] of Object.entries({density: 'normal', icons: 'line', fontTool: '16'}))
      await page.selectOption(`#opt-${name}`, value);
    for (const name of ['hasLabels', 'showsUnavailable']) await page.uncheck(`#opt-${name}`);
    await page.check('#bare-status');
    const {options} = await layoutOf(page);
    const isKept = async () => {
      const keys = await page.evaluate(() => localStorage['kartograf.keys']);
      const shown = await page.inputValue('#opt-fontTool');
      const height = (await boxOf(page, '#header')).height;
      const isSame = same((await layoutOf(page)).options, options) && shown === '16';
      return isSame && height > 40 && keys === '{"smooth":["Y"]}';
    };
    check('the options are set', await isKept(), options);
    const stripsOf = async () => {
      const {strips, hiddenGroups, pins} = await layoutOf(page);
      return [strips.tools.place, hiddenGroups, pins];
    };
    await page.click('[data-use]');
    check('an older layout is read', same(await stripsOf(), ['left', ['water'], []]));
    check('and leaves the options', await isKept(), await layoutOf(page));
    await page.fill('#layoutName', 'Новая');
    await page.click('#layoutSave');
    await page.click('#layoutReset');
    check('standard places', same(await stripsOf(), ['top', [], []]), await stripsOf());
    check('the options stay', await isKept(), await layoutOf(page));
    await page.selectOption('#opt-fontTool', '14');
    await page.locator('[data-use]').last().click();
    check('a new one is back', same(await stripsOf(), ['left', ['water'], []]), await stripsOf());
    const now = (await layoutOf(page)).options.fontTool;
    check('a later choice stays too', now === 14, now);
    await page.selectOption('#opt-fontTool', '16');
    await page.click('#setArrange');
    await page.click('#arrangeReset');
    await page.click('#arrangeDone');
    await page.keyboard.press('Tab');
    const kept = [await page.isVisible('#statusBar'), await page.isVisible('#header')];
    check('Tab leaves what was chosen', same(kept, [true, false]), kept);
    await page.reload();
    await ui.whenReady(page);
    await ui.openSettings(page, 'setFrame');
    check('the same after a reload', await isKept(), await layoutOf(page));
  }

  /** The menu of a strip handle, by mouse and by keyboard. */
  async function handles() {
    const page = await open();
    const placeOf = (strip) => page.getAttribute(strip, 'data-place');
    await ui.runFromMenu(page, 'settings', 'arrange');
    for (const [strip, place, label] of [
      ['#toolStrip', 'right', 'Справа'],
      ['#groupStrip', 'float', 'Плавающая'],
      ['#groupStrip', 'left', 'Слева'],
      ['#toolStrip', 'bottom', 'Снизу'],
    ]) {
      const handle = `${strip} .striphandle`;
      await page.click(handle);
      check(`${strip} ${place}: a click opens the menu`, await page.isVisible('#menuPopover'));
      const picked = await page.textContent('#menuPopover [aria-checked="true"]');
      check(`${strip} ${place}: one place is marked`, !!picked, picked);
      await ui.chooseItem(page, label);
      check(`${strip} ${place}: moved`, (await placeOf(strip)) === place, await placeOf(strip));
    }
    for (const key of ['Enter', 'Space']) {
      await page.focus('#toolStrip .striphandle');
      await page.keyboard.press(key);
      check(`${key} opens the menu`, await page.isVisible('#menuPopover'));
      await page.keyboard.press('Escape');
      const isBack = await page.evaluate(() => document.activeElement.matches('.striphandle'));
      check(`${key}: Esc gives the focus back`, isBack && (await page.isVisible('#arrangeBar')));
    }
    // a drag is not a click, and the keyboard works right after it
    const grip = await boxOf(page, '#toolStrip .striphandle');
    await page.mouse.move(grip.x + 5, grip.y + 5);
    await page.mouse.down();
    await page.mouse.move(700, 90, {steps: 6});
    await page.mouse.up();
    check('dragged to the top', (await placeOf('#toolStrip')) === 'top');
    check('without a menu', !(await page.isVisible('#menuPopover')));
    await page.focus('#toolStrip .striphandle');
    await page.keyboard.press('Enter');
    check('Enter after a drag', await page.isVisible('#menuPopover'));
  }

  /** Pins of commands that cannot run, and the fields of a settlement that the search leads to. */
  async function smaller() {
    const pinned = (showsUnavailable) =>
      JSON.stringify({layout: {pins: ['undo', 'raise'], options: {showsUnavailable}}});
    const page = await open({stored: {layout: pinned(false)}});
    const pins = () =>
      page.locator('.pins .cmd').evaluateAll((all) => all.map((b) => b.dataset.command));
    check('an unavailable pin is hidden', same(await pins(), ['raise']), await pins());
    await page.keyboard.press('r');
    await page.mouse.click(...(await read.screenOf(page, 260, 300)));
    await settle(page);
    check('it comes when it can run', same(await pins(), ['undo', 'raise']), await pins());

    await find(page, 'Астера');
    await ui.runCommand(page, 'town');
    const fieldAt = () =>
      page.evaluate(() => {
        const {activeElement} = document;
        const pane = activeElement.closest('#selectionPane, #toolPane')?.id;
        return [pane, activeElement.id.replace('-v', '')];
      });
    await page.mouse.click(...(await ui.placeOf(page, 'Астера')));
    const hasPlan = await page.locator('#selectionPane #townDensity').count();
    await find(page, 'плотность застройки');
    const chosen = await fieldAt();
    const pane = hasPlan ? 'selectionPane' : 'toolPane';
    check('the density of a selected settlement', same(chosen, [pane, 'townDensity']), chosen);
    check('it has a plan', !!hasPlan);
    await page.keyboard.press('Escape');
    await ui.runCommand(page, 'select');
    await page.keyboard.press('Escape');
    await find(page, 'плотность застройки');
    const next = await fieldAt();
    check('and of the next one', same(next, ['toolPane', 'townDensity']), next);
  }

  await run({undock, ownKeys, pausedMaps, conflicts, bareEdges, preferences, handles, smaller});
})();
