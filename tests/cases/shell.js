// The frame of the page, one part per journey of the approved plan: looking through the groups with a tool in hand,
// arranging the strips, search and keys, pins, two panels on one side, leaving only the map, and narrow windows.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const {open, check, run, shot} = await startSession(process.argv[2]);
  const LAPTOP = {size: [1366, 768]};

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const layoutOf = (page) => page.evaluate(() => window.__kartograf.layout().current);
  const heightsOf = (page) =>
    page.evaluate(() => {
      let sum = 0;
      window.__kartograf.elevRef().forEach((height, i) => (sum += height * ((i % 97) + 1)));
      return sum;
    });
  const boxOf = (page, selector) => page.locator(selector).boundingBox();
  const drag = async (page, from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, {steps: 4});
    await page.mouse.move(...to, {steps: 4});
    await page.mouse.up();
  };
  const reload = async (page) => {
    await page.reload();
    await ui.whenReady(page);
  };
  const isPressed = (page, selector) => page.getAttribute(selector, 'aria-pressed');

  /** Journey 01: a group is looked through with a brush in hand, and the map is safe. */
  async function groups() {
    const page = await open(LAPTOP);
    await ui.runCommand(page, 'raise');
    await ui.setSlider(page, 'bSize', 40);
    await ui.typeValue(page, 'bStr', '35');
    await ui.openGroup(page, 'water');
    const water = (await ui.listCommands(page)).filter(({group}) => group === 'water');
    const shown = await page
      .locator('#toolList .cmd')
      .evaluateAll((all) => all.filter((b) => b.checkVisibility()).map((b) => b.dataset.command));
    check('every command of the group', same([...shown].sort(), water.map((c) => c.id).sort()));
    check('the group arms nothing', (await read.tool(page)) === 'raise');
    check('the status bar tells of the pause', await page.isVisible('#statusTool.paused'));

    const at = await read.screenOf(page, 250, 260);
    const [heights, camera] = [await heightsOf(page), JSON.stringify(await read.camera(page))];
    await page.mouse.click(...at);
    await settle(page);
    check('a click edits nothing', (await read.undoN(page)) === 0);
    check('a click keeps the camera', JSON.stringify(await read.camera(page)) === camera);
    await drag(page, at, [at[0] - 80, at[1] - 40]);
    check('a drag edits nothing', (await read.undoN(page)) === 0);
    check('the heights are the same', (await heightsOf(page)) === heights);
    check('a drag moves the camera', JSON.stringify(await read.camera(page)) !== camera);
    const {zoom} = await read.camera(page);
    await page.mouse.wheel(0, -240);
    await settle(page);
    check('the wheel zooms', (await read.camera(page)).zoom > zoom);

    await page.keyboard.press('Escape');
    const {size, strength} = await read.brush(page);
    check('Esc opens the group of the tool', (await ui.openGroupOf(page)) === 'relief');
    check('the same tool goes on', (await read.tool(page)) === 'raise');
    check('with the same size and strength', size === 40 && strength === 0.35, [size, strength]);
    await page.mouse.click(...(await read.screenOf(page, 250, 260)));
    await settle(page);
    check('the next stroke is one step of undo', (await read.undoN(page)) === 1);
    await shot(page, 'shell_groups');
  }

  /** Journey 02: the strips move to other edges with the mouse and with the keyboard. */
  async function arranging() {
    const page = await open(LAPTOP);
    const placeOf = (id) => page.getAttribute(id, 'data-place');
    const start = await layoutOf(page);
    check('no handles at first', !(await page.isVisible('.striphandle')));
    await ui.runFromMenu(page, 'settings', 'arrange');
    check('handles', (await page.locator('.striphandle:visible').count()) === 2);
    const grip = async (strip) => {
      const {x, y, width, height} = await boxOf(page, `#${strip} .striphandle`);
      return [x + width / 2, y + height / 2];
    };
    await drag(page, await grip('toolStrip'), [8, 400]);
    await drag(page, await grip('groupStrip'), [600, 735]);
    const places = [await placeOf('#toolStrip'), await placeOf('#groupStrip')];
    check('dragged', same(places, ['left', 'bottom']), places);
    const tools = await boxOf(page, '#toolStrip');
    const list = await boxOf(page, '#groupStrip');
    check('the left strip is vertical', tools.height > tools.width * 3, tools);
    check('the bottom strip is horizontal', list.width > list.height * 3, list);
    const stage = await boxOf(page, '#stage');
    const isFilled =
      Math.abs(stage.x - tools.width) < 2 && stage.width + tools.width > 1364 && stage.y < 40;
    check('the map fills the rest', isFilled, stage);
    await page.mouse.click(700, 400);
    check('the map is not edited meanwhile', (await read.undoN(page)) === 0);
    await shot(page, 'shell_arranging');
    await page.click('#arrangeDone');
    check('no handles after', !(await page.isVisible('.striphandle')));
    const {strips} = await layoutOf(page);
    await reload(page);
    check('the layout survives a reload', same((await layoutOf(page)).strips, strips));
    const after = [await placeOf('#toolStrip'), await placeOf('#groupStrip')];
    check('and the strips stand there', same(after, places), after);

    await ui.runFromMenu(page, 'settings', 'arrange');
    for (const [strip, place] of [
      ['toolStrip', 'Справа'],
      ['groupStrip', 'Плавающая'],
    ]) {
      await page.focus(`#${strip} .striphandle`);
      await page.keyboard.press('Enter');
      for (let k = 0; k < 6; k++) {
        const item = await page.evaluate(() => document.activeElement.textContent);
        if (item === place) break;
        await page.keyboard.press('ArrowDown');
        if (k === 4) await page.keyboard.press('Home');
      }
      await page.keyboard.press('Enter');
    }
    const byKeys = [await placeOf('#toolStrip'), await placeOf('#groupStrip')];
    check('moved from the keyboard', same(byKeys, ['right', 'float']), byKeys);
    await page.click('#arrangeReset');
    check('standard layout', same(await layoutOf(page), start), await layoutOf(page));
    await page.keyboard.press('Escape');
    check('Esc ends the mode', !(await page.isVisible('#arrangeBar')));

    // a layout with a name brings back strips, groups and pins
    await ui.openSettings(page, 'setFrame');
    await page.fill('#layoutName', 'Рельефная');
    await page.click('#layoutSave');
    await page.uncheck('#show-water');
    await page.keyboard.press('Escape');
    check('a hidden group is gone', !(await page.isVisible('[data-group="water"]')));
    await ui.openSettings(page, 'setFrame');
    await page.click('[data-use]');
    await page.keyboard.press('Escape');
    check('the named layout is back', await page.isVisible('[data-group="water"]'));
    await reload(page);
    await ui.openSettings(page, 'setFrame');
    const name = await page.inputValue('.layoutrow input');
    check('its name is remembered', name === 'Рельефная', name);
    await page.click('[data-drop]');
    check('and it can be deleted', !(await page.locator('.layoutrow').count()));
  }

  /** Journey 13: search, own keys, help on the tool in hand. */
  async function searching() {
    const page = await open(LAPTOP);
    const find = async (text) => {
      await page.keyboard.press('Control+k');
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
      await settle(page);
    };
    await find('сгладить');
    check('a command is found and run', (await read.tool(page)) === 'smooth');
    check('its group opens', (await ui.openGroupOf(page)) === 'relief');
    for (const [text, id] of [
      ['размер', 'bSize'],
      ['радиус', 'townRadius'],
    ]) {
      await find(text);
      const focused = await read.focus(page);
      const isField = await page.evaluate(() => !!document.activeElement.closest('#props input'));
      check(`«${text}» leads to its field`, isField, [focused, id]);
      await page.evaluate(() => document.activeElement.blur());
    }
    await find('Астера');
    check('an object is selected', (await page.inputValue('#cardName')) === 'Астера');
    check('and shown', await page.isVisible('#selectionPane'));

    const startKey = async () => {
      await ui.openSettings(page, 'setKeys');
      await page.click('[data-key="smooth"] .keybutton');
      await page.keyboard.press('r');
      await page.waitForSelector('#askModal', {state: 'visible'});
      return page.textContent('#askText');
    };
    const keyOf = (id) => page.textContent(`[data-key="${id}"] .keybutton`);
    const text = await startKey();
    check('the conflict names the other command', text.includes('Высота'), text);
    await page.click('#askCancel');
    const kept = [await keyOf('smooth'), await keyOf('raise')];
    check('Cancel changes nothing', same(kept, ['S', 'R']), kept);
    await page.click('[data-key="smooth"] .keybutton');
    await page.keyboard.press('r');
    await page.click('#askGo');
    await page.waitForSelector('#askModal', {state: 'hidden'});
    const given = [await keyOf('smooth'), await keyOf('raise')];
    check('the key goes over', given[0] === 'R' && given[1] !== 'R', given);
    await page.keyboard.press('Escape');
    await reload(page);
    await ui.openGroup(page, 'relief');
    const hint = await page.getAttribute('[data-command="smooth"]', 'title');
    check('the tooltip shows it after a reload', /\(R\)$/.test(hint), hint);
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', {key: 'к', code: 'KeyR', bubbles: true, cancelable: true}),
      ),
    );
    check('it works on a Russian layout', (await read.tool(page)) === 'smooth');
    await ui.openSettings(page, 'setKeys');
    await page.click('#keysReset');
    check('reset', (await keyOf('raise')) === 'R');
    await page.keyboard.press('Escape');

    await page.keyboard.press('r');
    await page.keyboard.press('F1');
    const title = await page.textContent('#guideText h4');
    check('help on the tool in hand', title === 'Рельеф: кисти', title);
  }

  /** Journey 16: a pinned command is the same command. */
  async function pins() {
    const page = await open(LAPTOP);
    await ui.runCommand(page, 'raise');
    await ui.setSlider(page, 'bSize', 33);
    await ui.openGroup(page, 'edit');
    await page.click('[data-command="select"]', {button: 'right'});
    await page.click('#menuPopover .menuitem');
    await ui.openGroup(page, 'water');
    const pin = '.pins [data-command="select"]';
    check('the pin is in every group', await page.isVisible(pin));
    await page.click(pin);
    check('it arms the tool', (await read.tool(page)) === 'select');
    check('and keeps the group', (await ui.openGroupOf(page)) === 'water');
    check('it is pressed', (await isPressed(page, pin)) === 'true');
    await page.keyboard.press('r');
    check('another tool releases it', (await isPressed(page, pin)) === 'false');
    await page.keyboard.press('h');
    const home = '.cmds:not(.pins) [data-command="select"]';
    check('the key opens the home group', (await ui.openGroupOf(page)) === 'edit');
    const states = [await isPressed(page, pin), await isPressed(page, home)];
    check('one state for both', same(states, ['true', 'true']), states);
    check('the brush is unchanged', (await read.brush(page)).size === 33);
    await reload(page);
    check('the pin is remembered', await page.isVisible(pin));
    await shot(page, 'shell_pins');
    await page.focus(pin);
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('Enter');
    check('unpinned from the keyboard', !(await page.locator(pin).count()));
  }

  /** Journey 24: two panels on one side: beside, below and as tabs. */
  async function sharedSide() {
    const page = await open(LAPTOP);
    const choose = async (label) => {
      await page.click('#props [data-panel-menu]');
      await ui.chooseItem(page, label);
    };
    await ui.openLayers(page);
    await ui.runCommand(page, 'raise');
    await choose('Слева');
    await choose('Рядом друг с другом');
    const pair = async () => [await boxOf(page, '#structure'), await boxOf(page, '#props')];
    let [first, second] = await pair();
    check('beside', first.y === second.y && second.x >= first.x + first.width - 1, [first, second]);
    await choose('Шире');
    const wide = (await boxOf(page, '#props')).width;
    await shot(page, 'shell_beside');
    await reload(page);
    await ui.runCommand(page, 'raise');
    [first, second] = await pair();
    const isKept = first.y === second.y && second.width === wide;
    check('place and width survive a reload', isKept, [first, second, wide]);

    const once = await page.evaluate(() =>
      ['bSize', 'bStr', 'cardName'].map((id) => document.querySelectorAll(`#${id}`).length),
    );
    check('one editor for a value', same(once, [1, 1, 1]), once);
    await choose('Одна под другой');
    [first, second] = await pair();
    check('below', first.x === second.x && second.y >= first.y + first.height - 1, [first, second]);
    await choose('Вкладками');
    check('as a tab: the other is behind', !(await page.isVisible('#structure')));
    await page.click('[data-side-tab="structure"]');
    const isSwapped = (await page.isVisible('#structure')) && !(await page.isVisible('#props'));
    check('the tab brings it forward', isSwapped);
  }

  /** Journey 35: Tab leaves only the map, an edge brings its part back, F6 goes round. */
  async function onlyMap() {
    const page = await open(LAPTOP);
    const PARTS = ['#header', '#groupStrip', '#toolStrip', '#props', '#statusBar'];
    const seen = async () => {
      const list = [];
      for (const part of PARTS) if (await page.isVisible(part)) list.push(part);
      return list;
    };
    await page.keyboard.press('r');
    await ui.openProps(page);
    await page.click('#props [data-panel-menu]');
    await ui.chooseItem(page, 'Справа');
    await page.keyboard.press('h');
    await page.mouse.click(300, 700);
    await page.keyboard.press('r');
    const all = await seen();
    check('everything at first', all.length === PARTS.length, all);
    await page.keyboard.press('Tab');
    check('Tab leaves only the map', !(await seen()).length, await seen());
    const stage = await boxOf(page, '#stage');
    check('it takes the whole window', stage.width === 1366 && stage.height === 768, stage);
    await page.mouse.move(600, 2);
    const top = await seen();
    check('the top edge brings its part', top.includes('#header') && !top.includes('#props'), top);
    await page.mouse.move(600, 400);
    check('and it goes again', !(await seen()).length);
    await page.mouse.move(1364, 400);
    const right = await seen();
    check('the right edge too', same(right, ['#props']), right);
    await page.mouse.move(600, 400);
    await page.keyboard.press('Tab');
    check('Tab brings all back', same(await seen(), all));

    await ui.openSettings(page, 'setFrame');
    await page.check('#bare-status');
    await page.keyboard.press('Escape');
    await page.mouse.move(600, 400);
    await page.focus('#view');
    await page.keyboard.press('Tab');
    check('an exception stays', same(await seen(), ['#statusBar']), await seen());
    await page.keyboard.press('Tab');

    // where Tab belongs to the page, it moves the focus
    await ui.openProject(page);
    const before = await read.focus(page);
    await page.keyboard.press('Tab');
    const inDialog = await page.evaluate(
      () => !!document.activeElement.closest('#projectModal .dialog'),
    );
    check('Tab in a dialog', inDialog && (await read.focus(page)) !== before);
    await page.keyboard.press('Escape');
    await page.focus('#bSize-v');
    await page.keyboard.press('Tab');
    check('Tab in a field', (await seen()).length === PARTS.length);
    check('goes to the next control', (await read.focus(page)) !== 'bSize-v');

    const regions = [];
    await page.focus('#view');
    for (let k = 0; k < 6; k++) {
      await page.keyboard.press('F6');
      regions.push(
        await page.evaluate(
          () =>
            document.activeElement.closest('header, .strip, .panel, .status, #view')?.id ||
            document.activeElement.tagName,
        ),
      );
    }
    const round = ['header', 'groupStrip', 'toolStrip', 'props', 'statusBar', 'view'];
    check('F6 goes round the regions', same(regions, round), regions);
  }

  /** Journey 36: a window half as wide keeps every command in reach and forgets nothing. */
  async function narrow() {
    const page = await open(LAPTOP);
    await ui.runCommand(page, 'terrain');
    await page.click('#props [data-panel-menu]');
    await ui.chooseItem(page, 'Справа');
    await ui.setSlider(page, 'bSize', 44);
    const picture = () =>
      page.evaluate(() => {
        const app = window.__kartograf;
        const shown = (selector) => document.querySelector(selector).checkVisibility();
        return {
          layout: app.layout().current,
          tool: app.tool(),
          size: app.brush().size,
          hasPanel: shown('#props'),
          hasLabels: shown('[data-command="smooth"] .n'),
          hasMenus: shown('#menuBar'),
        };
      });
    const faults = () =>
      page.evaluate(() => {
        const list = [];
        const {scrollWidth, scrollHeight} = document.documentElement;
        if (scrollWidth > innerWidth || scrollHeight > innerHeight) list.push('the page scrolls');
        if (document.getElementById('header').offsetHeight > 48) list.push('a tall header');
        for (const element of document.querySelectorAll('button, input, select, label, .n')) {
          if (!element.checkVisibility() || !element.textContent.trim()) continue;
          const size = parseFloat(getComputedStyle(element).fontSize);
          if (size < 12) list.push(`${size} px: ${element.textContent.trim()}`);
        }
        return list;
      });
    /** Whether every command of the group can be pressed after scrolling to it. */
    const unreachable = async () => {
      const missing = [];
      for (const id of await page
        .locator('#toolList .cmd')
        .evaluateAll((all) => all.map((button) => button.dataset.command))) {
        const button = page.locator(`#toolList [data-command="${id}"]`);
        await button.scrollIntoViewIfNeeded();
        const isTop = await button.evaluate((element) => {
          const {left, top, width, height} = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
        });
        if (!isTop) missing.push(id);
      }
      return missing;
    };
    for (const [wide, half, height] of [
      [1366, 683, 768],
      [1920, 960, 1080],
    ]) {
      await page.setViewportSize({width: wide, height});
      await settle(page);
      const before = await picture();
      check(`${wide}: the panel is docked`, before.hasPanel && before.hasLabels, before);
      await page.setViewportSize({width: half, height});
      await settle(page);
      check(`${half}: nothing sticks out`, !(await faults()).length, await faults());
      check(`${half}: every command in reach`, !(await unreachable()).length);
      check(`${half}: the panel is a tab`, !(await page.isVisible('#props')));
      await page.hover('[data-edge-tab="props"]');
      check(`${half}: the tab brings it out`, await page.isVisible('#props'));
      await shot(page, `shell_${half}`);
      await page.mouse.move(100, 400);
      await page.waitForSelector('#props', {state: 'hidden'});
      await page.setViewportSize({width: wide, height});
      await settle(page);
      check(`${wide}: everything is back`, same(await picture(), before), await picture());
    }
  }

  await run({groups, arranging, searching, pins, sharedSide, onlyMap, narrow});
})();
