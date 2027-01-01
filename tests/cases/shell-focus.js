// Whose key it is: after a real click of the mouse the next key belongs to the map, a control that the keyboard has
// reached keeps its own, and so does the button of a menu worked by keyboard until the mouse is used again. Also where
// the focus goes after a dialog, the ends of a long strip at the first look, and a map that stands still while an edge
// shows its hidden parts, with the kept panels in reach.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const open = (options = {}) =>
    session.open({size: [1366, 768], acceptDownloads: false, ...options});

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const inRelief = (id) => `#toolList [data-command="${id}"]`;
  /** A press of the real mouse in the middle of a control: the page itself decides what gets the focus. */
  const press = async (page, selector, options) => {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    const box = await page.locator(selector).first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, options);
    await settle(page);
  };
  const focusOf = (page) =>
    page.evaluate(() => {
      const {id, dataset, tagName} = document.activeElement;
      return id || dataset.command || dataset.group || dataset.menu || tagName;
    });
  /** The button of the tab «Области» that opens a dialog from the panel «Структура». */
  const EXPAND = '#placeList .areaexpand';
  const hasFocus = (page, selector) =>
    page.evaluate((wanted) => document.activeElement.matches(wanted), selector);
  const mapAt = (page) => read.screenOf(page, 256, 256);
  const zoomOf = async (page) => (await read.camera(page)).zoom;
  /** A drag from where the pointer is, at (700, 450), with Space held already. */
  const dragHeld = async (page) => {
    await page.mouse.down();
    await page.mouse.move(740, 470, {steps: 4});
    await page.mouse.up();
    await page.keyboard.up('Space');
    await settle(page);
  };
  const dragWithSpace = async (page) => {
    await page.mouse.move(700, 450);
    await page.keyboard.down('Space');
    await dragHeld(page);
  };
  const dragAfterSpace = async (page) => {
    await page.keyboard.down('Space');
    await page.mouse.move(700, 450, {steps: 5});
    await dragHeld(page);
  };
  const DRAGS = {'the pointer moves first': dragWithSpace, 'Space is held first': dragAfterSpace};
  /** Space and a drag move the map by the same way and edit nothing. */
  const checkPan = async (page, name, drag = dragWithSpace) => {
    const [x, y] = await mapAt(page);
    const undo = await read.undoN(page);
    await drag(page);
    const [nowX, nowY] = await mapAt(page);
    const got = {moved: [nowX - x, nowY - y], edits: (await read.undoN(page)) - undo};
    const isMoved = Math.abs(got.moved[0] - 40) < 1 && Math.abs(got.moved[1] - 20) < 1;
    check(`${name}: Space moves the map`, isMoved && got.edits === 0, got);
  };
  const paint = async (page, times) => {
    for (let k = 0; k < times; k++) {
      await page.mouse.click(...(await read.screenOf(page, 260, 300)));
      await settle(page);
    }
  };

  /** The brush is in hand and a control was clicked: Space is the hand, not the control and not the brush. */
  async function space() {
    const page = await open();
    await press(page, '[data-group="relief"]');
    await press(page, inRelief('raise'));
    await checkPan(page, 'a tool');
    await press(page, inRelief('raise'));
    await press(page, inRelief('raise'));
    await checkPan(page, 'the same tool twice');
    await press(page, '#zIn');
    await checkPan(page, 'zoom');
    await press(page, '#zIn');
    await page.keyboard.press('Shift');
    await press(page, '#zIn');
    await checkPan(page, 'a click, a key, the same click');
    await page.keyboard.press('r');
    await page.focus('#zOut');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await press(page, '#zOut');
    await checkPan(page, 'a click on what the keyboard had reached');
    await ui.openProps(page);
    await press(page, '#bSize');
    await checkPan(page, 'a slider');
    await press(page, '#bNat');
    const isChecked = await page.isChecked('#bNat');
    await checkPan(page, 'a checkbox');
    check('the checkbox stays', (await page.isChecked('#bNat')) === isChecked);
    await press(page, '#toolHelp');
    await page.keyboard.press('Escape');
    await checkPan(page, 'help opened by a click');
    await press(page, '[data-menu="file"]');
    await page.keyboard.press('Escape');
    await checkPan(page, 'a menu opened by a click');
    check('no dialog opened', !(await page.locator('.modal:visible, .popover:visible').count()));
    // another window for a while: the browser gives the focus back by itself
    await press(page, '#zIn');
    await page.evaluate(() => {
      const at = document.activeElement;
      window.dispatchEvent(new FocusEvent('blur'));
      at.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
    });
    await checkPan(page, 'back from another window');
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Escape');
    await checkPan(page, 'the search from the map');
    check('the search stays closed', !(await page.isVisible('#search')));
  }

  const drawRiver = async (page) => {
    for (const at of [
      [200, 200],
      [230, 250],
      [240, 300],
    ])
      await page.mouse.click(...(await read.screenOf(page, ...at)));
    await settle(page);
  };
  const riversOf = (page) => page.evaluate(() => window.__kartograf.riversN());

  /** «Отменить» with the mouse, then Space: one step back, not two. */
  async function undo() {
    const page = await open();
    await page.keyboard.press('r');
    await paint(page, 3);
    const strokes = await read.undoN(page);
    await press(page, '#undoBtn');
    await page.keyboard.press('Space');
    await settle(page);
    check('Space alone does not undo again', (await read.undoN(page)) === strokes - 1);
    await checkPan(page, 'undo');
    await press(page, '#undoBtn');
    await press(page, '#undoBtn');
    const left = await read.undoN(page);
    check('all is undone', left === strokes - 3 && (await page.isDisabled('#undoBtn')), left);
    await checkPan(page, 'the last undo');
    await press(page, '#redoBtn');
    await page.keyboard.press('Space');
    check('nor does it repeat', (await read.undoN(page)) === left + 1);
  }

  /** A line in work: Enter finishes it once, whatever was clicked before. */
  async function enter() {
    const page = await open();
    const rivers = () => riversOf(page);
    const drawLine = () => drawRiver(page);
    await press(page, '[data-group="water"]');
    await press(page, inRelief('river'));
    for (const clicks of [1, 2]) {
      await drawLine();
      for (let k = 0; k < clicks; k++) await press(page, '#zIn');
      const [count, zoom] = [await rivers(), await zoomOf(page)];
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      const got = [(await rivers()) - count, (await zoomOf(page)) === zoom];
      check(`${clicks} click(s): the line is finished without a zoom`, same(got, [1, true]), got);
      await page.keyboard.press('Enter');
      await settle(page);
      const again = [(await rivers()) - count, (await zoomOf(page)) === zoom];
      check(`${clicks} click(s): only once`, same(again, [1, true]), again);
      await press(page, '#zFit');
    }
    // the same line does not take Enter from a menu
    await drawLine();
    const count = await rivers();
    await press(page, '[data-menu="help"]');
    await page.keyboard.press('Enter');
    await settle(page);
    check('Enter in a menu runs its item', await page.isVisible('#guideModal'));
    check(
      'and leaves the line',
      (await rivers()) === count && (await page.isVisible('#lineActions')),
    );
  }

  /** Tab after a click leaves only the map; for the keyboard it goes from control to control. */
  async function tab() {
    const page = await open();
    const isWhole = () => page.isVisible('#header');
    const steps = {
      'a group': ['[data-group="relief"]'],
      'a tool': [inRelief('raise')],
      'the same tool again': [inRelief('raise')],
      zoom: ['#zIn', '#zIn'],
      'a slider': ['#bSize'],
      'a menu closed by a click': ['[data-menu="file"]', '[data-menu="file"]'],
    };
    for (const [name, clicks] of Object.entries(steps)) {
      for (const selector of clicks) await press(page, selector);
      await page.keyboard.press('Tab');
      const isBare = !(await isWhole());
      check(`${name}: only the map`, isBare, await focusOf(page));
      if (name === 'a tool') await shot(page, 'shell_focus_tab_after_click');
      if (isBare) await page.keyboard.press('Tab');
      check(`${name}: the frame is back`, await isWhole());
    }
    await page.keyboard.press('Tab');
    check('once more from the map', !(await isWhole()));
    await page.keyboard.press('Tab');

    // the keyboard goes through the frame and presses what it has reached
    await page.keyboard.press('F6');
    const seen = [await focusOf(page)];
    for (let k = 0; k < 3; k++) {
      await page.keyboard.press('Tab');
      seen.push(await focusOf(page));
    }
    check('Tab goes on in the header', (await isWhole()) && new Set(seen).size === 4, seen);
    await press(page, '[data-group="relief"]');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    check('an arrow makes it the keyboard’s', (await ui.openGroupOf(page)) === 'water');
    await page.keyboard.press('Tab');
    check('and Tab moves on', await isWhole(), await focusOf(page));
    await press(page, '#bSize-v');
    await page.keyboard.press('Tab');
    const next = await focusOf(page);
    check('Tab leaves a clicked field', (await isWhole()) && next !== 'bSize-v', next);
    await page.focus('#zOut');
    await page.keyboard.press('Tab');
    const [at, zoom] = [await focusOf(page), await zoomOf(page)];
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    check('Enter and Space press it', at === 'zIn' && (await zoomOf(page)) > zoom * 1.2, at);
    await press(page, '#propsBtn');
    await press(page, '#propsBtn');
    await page.focus('#bNat');
    await page.keyboard.press('Shift');
    await page.focus('#bSize');
    await page.focus('#bNat');
    const isChecked = await page.isChecked('#bNat');
    await page.keyboard.press('Space');
    check('Space on a checkbox', (await page.isChecked('#bNat')) !== isChecked);
  }

  /** Menus that the mouse has opened run their item at the first Enter or Space. */
  async function menus() {
    for (const key of ['Enter', 'Space']) {
      const page = await open();
      await press(page, '#zIn');
      for (const [menu, result] of [
        ['help', '#guideModal'],
        ['settings', '#setModal'],
        ['projectMenu', '#projectModal'],
      ]) {
        await press(page, `[data-menu="${menu}"]`);
        await page.keyboard.press(key);
        await settle(page);
        check(`${key} in «${menu}»`, await page.isVisible(result));
        await page.keyboard.press('Escape');
      }
      await press(page, '#modesBtn');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press(key);
      check(`${key} after an arrow`, !(await page.isVisible('#menuPopover')));
      await page.context().close();
    }
  }

  /** A dialog opened from a panel that has hidden since: the panel comes out and the opener has the focus. */
  async function openers() {
    const WAYS = {
      'mouse, Esc': ['mouse', (page) => page.keyboard.press('Escape')],
      'mouse, a press beside': ['mouse', (page) => page.mouse.click(5, 300)],
      'keyboard, Esc': ['keyboard', (page) => page.keyboard.press('Escape')],
    };
    for (const [name, [how, close]] of Object.entries(WAYS))
      for (const opener of [EXPAND, '#toolHelp']) {
        const page = await open({size: [960, 640]});
        const panel = opener === '#toolHelp' ? 'props' : 'structure';
        await page.keyboard.press('r');
        await page.click('#props [data-panel-menu]');
        await ui.chooseItem(page, 'Справа');
        if (panel === 'structure') await ui.openPlaces(page);
        else await page.hover('[data-edge-tab="props"]');
        if (how === 'mouse') await press(page, opener);
        else {
          await page.keyboard.press('Shift');
          await page.focus(opener);
          await page.keyboard.press('Enter');
        }
        await page.mouse.move(480, 300, {steps: 3});
        await page.waitForSelector(`#${panel}`, {state: 'hidden'});
        await close(page);
        await page.waitForTimeout(500);
        const at = `${name}, ${opener}`;
        check(`${at}: has the focus`, await hasFocus(page, opener), await focusOf(page));
        check(`${at}: is in view`, await page.isVisible(opener));
        await page.keyboard.press('Tab');
        check(`${at}: Tab keeps the frame`, await page.isVisible('#header'), await focusOf(page));
        await page.mouse.click(480, 300);
        await page.waitForSelector(`#${panel}`, {state: 'hidden'});
        await page.context().close();
      }
  }

  /** English names are longer: a strip that they overflow shows its end buttons at once. */
  async function strips() {
    for (const [lang, width] of [
      ['en', 768],
      ['en', 683],
      ['ru', 683],
    ]) {
      const page = await open({size: [width, 640], lang});
      await ui.openSpace(page, 'sketch');
      await settle(page);
      const state = () =>
        page.evaluate(() => {
          const list = document.getElementById('groupList');
          const last = list.lastElementChild.getBoundingClientRect();
          const end = document.querySelector('#groupStrip .stripend[data-scroll="1"]');
          return {
            isLong: list.scrollWidth > list.clientWidth + 1,
            isCut: last.right > list.getBoundingClientRect().right + 1,
            hasEnd: end.checkVisibility(),
          };
        });
      const first = await state();
      check(`${lang} ${width}: an end where it is cut`, first.isLong === first.hasEnd, first);
      if (lang === 'en') await shot(page, `shell_focus_strip_${width}`);
      while (await page.isEnabled('#groupStrip .stripend[data-scroll="1"]')) {
        if (!(await page.isVisible('#groupStrip .stripend[data-scroll="1"]'))) break;
        await press(page, '#groupStrip .stripend[data-scroll="1"]');
      }
      const {isCut} = await state();
      check(`${lang} ${width}: the last group is reached`, !isCut, await state());
      await page.context().close();
    }
  }

  /** Where the parts of the frame stand now; a part that is not shown has no box. */
  const partsOf = (page) =>
    page.evaluate(() => {
      const ids = ['header', 'groupStrip', 'toolStrip', 'structure', 'props', 'statusBar'];
      const boxes = {};
      for (const id of ids) {
        const element = document.getElementById(id);
        if (!element.checkVisibility()) continue;
        const {left, top, right, bottom} = element.getBoundingClientRect();
        boxes[id] = [left, top, right, bottom].map(Math.round);
      }
      return boxes;
    });
  const overlapping = (boxes) => {
    const all = Object.entries(boxes);
    return all.flatMap(([name, [left, top, right, bottom]], i) =>
      all
        .slice(i + 1)
        .filter(
          ([, q]) => left < q[2] - 1 && q[0] < right - 1 && top < q[3] - 1 && q[1] < bottom - 1,
        )
        .map(([other]) => `${name} × ${other}`),
    );
  };

  /** Only the map, with kept parts: the pointer at an edge brings the others back, and the map stands still. */
  const kept = (isMoved) => async () => {
    const EDGE = {left: [1, 400], right: [1364, 400], top: [600, 1], bottom: [600, 766]};
    const ALL = ['header', 'groups', 'tools', 'panels', 'status'];
    const PART = {header: 'header', groups: 'groupStrip', tools: 'toolStrip', status: 'statusBar'};
    // [the edge, the kept parts, the parts at that edge]
    const scenes = Object.keys(EDGE).flatMap((edge) => {
      const here = {top: ['header'], bottom: ['status']}[edge] || ['panels'];
      const parts = [...here, 'groups', 'tools'];
      return [[], ALL, ...parts.map((part) => [part])].map((keeps) => [edge, keeps, parts]);
    });
    const page = await open();
    for (const [edge, keeps, parts] of scenes) {
      const isSide = edge === 'left' || edge === 'right';
      const layout = {
        strips: {groups: {place: edge}, tools: {place: edge}},
        panels: {
          structure: {isOpen: isSide, place: isSide ? edge : 'left'},
          props: {isOpen: false},
        },
        options: {bareKeeps: keeps},
      };
      await page.evaluate((value) => {
        localStorage['kartograf.layout'] = JSON.stringify({layout: value});
      }, layout);
      await page.reload();
      await page.waitForFunction(() => window.__kartograf?.state().N > 0);
      await page.waitForTimeout(250);
      if (isMoved) {
        await press(page, '#zIn');
        await page.mouse.move(650, 450);
        await page.mouse.down();
        await page.mouse.move(620, 470, {steps: 3});
        await page.mouse.up();
      }
      await page.mouse.move(650, 450);
      await page.focus('#view');
      await page.keyboard.press('Tab');
      await settle(page);
      await settle(page);
      const probe = async () => [await mapAt(page), await zoomOf(page)];
      const rest = await probe();
      await page.mouse.move(...EDGE[edge], {steps: 3});
      await settle(page);
      await settle(page);
      const boxes = await partsOf(page);
      const name = `${edge}, ${keeps.length === ALL.length ? 'all' : keeps.join() || 'nothing'} kept`;
      check(`${name}: the map stands still`, same(await probe(), rest), [rest, await probe()]);
      const missing = parts.map((part) => PART[part] || 'structure').filter((id) => !boxes[id]);
      check(`${name}: every part is there`, !missing.length, missing);
      check(`${name}: side by side`, !overlapping(boxes).length, [overlapping(boxes), boxes]);
      if (!isMoved && ['tools', 'panels'].includes(keeps.join()))
        await shot(page, `shell_focus_kept_${edge}_${keeps}`);
      await page.mouse.move(650, 450, {steps: 3});
      await settle(page);
      check(`${name}: and still after it`, same(await probe(), rest));
    }
  };

  const inMenu = (id) => `[data-menu="${id}"]`;
  const isMenuOpen = (page) => page.isVisible('#menuPopover');
  const pressKeys = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  /** The page with «Высота» in hand. */
  const openWithBrush = async (options) => {
    const page = await open(options);
    await press(page, '[data-group="relief"]');
    await press(page, inRelief('raise'));
    return page;
  };
  const workOf = async (page) => [await read.undoN(page), await read.tool(page)];

  /** A menu opened with either button of the mouse gives the focus back in the same way. */
  async function rightClick() {
    const page = await openWithBrush();
    const work = await workOf(page);
    const right = {button: 'right'};
    for (const [name, selector, options] of [
      ['right button', inRelief('smooth'), right],
      ['left button', inMenu('file')],
    ]) {
      await press(page, selector, options);
      check(`${name}: the menu is open`, await isMenuOpen(page));
      await pressKeys(page, 'Escape');
      const from = await focusOf(page);
      await pressKeys(page, 'Tab');
      const [isWhole, next] = [await page.isVisible('#header'), await focusOf(page)];
      check(`${name}: Tab moves on in the frame`, isWhole && next !== from, [from, next]);
      if (!isWhole) await pressKeys(page, 'Tab');
      await press(page, selector, options);
      await pressKeys(page, 'Escape');
      await checkPan(page, name);
    }
    check('nothing is edited', same(await workOf(page), work), await workOf(page));

    await press(page, '[data-group="water"]');
    await press(page, inRelief('river'));
    await drawRiver(page);
    const count = await riversOf(page);
    await press(page, inRelief('lake'), right);
    await pressKeys(page, 'Escape', 'Enter', 'Enter');
    await page.waitForTimeout(300);
    const added = (await riversOf(page)) - count;
    check('Enter finishes the line once', added === 1 && !(await isMenuOpen(page)), added);
  }

  /** A menu opened with the mouse and worked with the keyboard: its button answers to Enter and Space. */
  async function navigated() {
    for (const key of ['Enter', 'Space']) {
      const page = await openWithBrush();
      const work = await workOf(page);
      const checkButton = async (name, menu) => {
        const at = await focusOf(page);
        await pressKeys(page, key);
        const isOpen = await page.isVisible(`${inMenu(menu)}[aria-expanded="true"]`);
        check(`${key}, ${name}`, at === menu && isOpen, at);
        await pressKeys(page, 'Escape');
      };
      await press(page, inMenu('help'));
      await pressKeys(page, 'ArrowDown', 'Enter');
      check(`${key}: the guide is open`, await page.isVisible('#guideModal'));
      await pressKeys(page, 'Escape');
      await shot(page, `shell_focus_after_guide_${key}`);
      await checkButton('after a dialog', 'help');
      await checkButton('and once more', 'help');
      await press(page, inMenu('file'));
      await pressKeys(page, 'ArrowDown', 'Escape');
      await checkButton('after an arrow', 'file');
      await press(page, inMenu('projectMenu')); // the neighbour is one that the mouse has used
      await pressKeys(page, 'Escape');
      await press(page, inMenu('file'));
      await pressKeys(page, 'ArrowRight', 'Escape');
      await checkButton('after the neighbour menu', 'projectMenu');
      await press(page, inMenu('file'));
      await pressKeys(page, 'Tab', 'Escape');
      await checkButton('after Tab in the menu', 'file');
      check(`${key}: nothing is edited`, same(await workOf(page), work));
      await page.context().close();
    }
  }

  /** A busy page: the key comes before the end of the click has been noted. It is a key all the same. */
  async function busy() {
    const page = await openWithBrush();
    await page.evaluate(() => {
      const {setTimeout: later} = window;
      window.setTimeout = (run, ms, ...rest) => later(run, ms || 3000, ...rest);
    });
    await press(page, inMenu('help'));
    await pressKeys(page, 'ArrowDown', 'Escape', 'Enter');
    check('an arrow at once: Enter opens the menu', await isMenuOpen(page), await focusOf(page));
    await pressKeys(page, 'Escape');
    await press(page, inMenu('file'));
    await pressKeys(page, 'Escape', 'Tab');
    check('Esc at once: Tab moves on in the frame', await page.isVisible('#header'));
  }

  /** As soon as the mouse is used again, Space moves the map and does not press the button of that menu. */
  async function guard() {
    const page = await openWithBrush();
    const work = await workOf(page);
    const checkGuard = async (name, drag) => {
      await checkPan(page, name, drag);
      check(`${name}: no menu opens`, !(await isMenuOpen(page)));
    };
    const navigate = async () => {
      await press(page, inMenu('help'));
      await pressKeys(page, 'ArrowDown', 'Escape');
    };
    for (const [name, drag] of Object.entries(DRAGS)) {
      await navigate();
      await checkGuard(name, drag);
    }
    await navigate();
    await page.keyboard.down('Space');
    await page.mouse.move(700, 450, {steps: 5});
    await page.keyboard.up('Space');
    await settle(page);
    check('Space held on the way opens nothing', !(await isMenuOpen(page)));
    await page.keyboard.press('Space');
    check('nor does the next one', !(await isMenuOpen(page)));

    await press(page, inMenu('help'));
    await page.mouse.move(700, 450, {steps: 5});
    await pressKeys(page, 'ArrowDown', 'Escape');
    await checkGuard('the pointer rests on the map', async () => {
      await page.keyboard.down('Space');
      await dragHeld(page);
    });
    await press(page, inMenu('file'));
    await pressKeys(page, 'Escape');
    await checkGuard('no key has moved the focus');
    await press(page, inMenu('file'));
    await page.hover(inMenu('projectMenu'));
    await pressKeys(page, 'Escape');
    await checkGuard('the mouse has gone to the neighbour menu');
    check('nothing is edited', same(await workOf(page), work), await workOf(page));

    await press(page, inMenu('help'));
    await pressKeys(page, 'ArrowDown');
    await press(page, inMenu('help'));
    await pressKeys(page, 'Tab');
    check('closed with the mouse: Tab leaves only the map', !(await page.isVisible('#header')));
  }

  const isPinned = (page, id) => page.isVisible(`#toolList [data-pin][data-command="${id}"]`);

  /** Pinning builds the strip again: the new button of the tool answers to the same keys as the one before it. */
  async function pinned() {
    const page = await openWithBrush();
    const work = await workOf(page);
    const right = {button: 'right'};
    for (const [name, drag] of Object.entries(DRAGS))
      for (const willPin of [true, false]) {
        const at = `${willPin ? 'pinned' : 'unpinned'}, ${name}`;
        await press(page, inRelief('smooth'), right);
        await pressKeys(page, 'Enter');
        check(`${at}: done`, (await isPinned(page, 'smooth')) === willPin);
        check(`${at}: the new button has the focus`, (await focusOf(page)) === 'smooth');
        await checkPan(page, at, drag);
        check(`${at}: no edit, same tool`, same(await workOf(page), work), await workOf(page));
      }
    await press(page, inRelief('smooth'), right);
    await press(page, '#menuPopover .menuitem');
    await checkPan(page, 'pinned with the mouse');
    check('pinned with the mouse: same tool', same(await workOf(page), work));

    await press(page, '[data-group="water"]');
    await press(page, inRelief('river'));
    for (const name of ['pinned', 'unpinned']) {
      await drawRiver(page);
      const count = await riversOf(page);
      await press(page, inRelief('lake'), right);
      await pressKeys(page, 'Enter');
      const isInWork = (await riversOf(page)) === count && (await page.isVisible('#lineActions'));
      check(`${name}: the line is still in work`, isInWork);
      await pressKeys(page, 'Enter', 'Enter');
      await page.waitForTimeout(300);
      const got = [(await riversOf(page)) - count, await read.tool(page)];
      check(`${name}: Enter finishes the line once`, same(got, [1, 'river']), got);
    }
  }

  /** The keyboard alone, with the pointer at rest on the map: every button that it has reached keeps its keys. */
  async function resting() {
    const page = await open();
    await page.keyboard.press('r');
    await page.mouse.move(700, 450);
    const undo = await read.undoN(page);
    // a browser repeats the last move when the page changes under the pointer
    const rest = async () => {
      await page.mouse.move(700, 450);
      await page.waitForTimeout(300);
    };
    await pressKeys(page, 'F6', 'Tab');
    const menu = await focusOf(page);
    for (const key of ['Enter', 'Space']) {
      await pressKeys(page, key);
      check(`${key} opens the menu`, await isMenuOpen(page), menu);
      await pressKeys(page, 'ArrowDown', 'Escape');
      await rest();
    }
    await pressKeys(page, 'Enter');
    check('and once more', await isMenuOpen(page));
    await pressKeys(page, 'Escape', 'F6', 'F6');
    for (let k = 0; k < 12 && (await focusOf(page)) !== 'smooth'; k++) await pressKeys(page, 'Tab');
    for (const [key, willPin] of [
      ['Enter', true],
      ['Space', false],
    ]) {
      await page.keyboard.press('r');
      await pressKeys(page, 'Shift+F10', 'Enter');
      await rest();
      const got = [await focusOf(page), await isPinned(page, 'smooth'), await read.tool(page)];
      check(
        `${key}: Shift+F10 and Enter pin or unpin`,
        same(got, ['smooth', willPin, 'raise']),
        got,
      );
      await pressKeys(page, key);
      check(`${key} takes the tool`, (await read.tool(page)) === 'smooth', await read.tool(page));
    }
    check('nothing is edited', (await read.undoN(page)) === undo);
  }

  /** «Свойства» closed from its own menu: the button that opens it gets the focus, and the keys of the menu button. */
  async function closedPanel() {
    const page = await openWithBrush();
    await ui.openProps(page);
    const work = await workOf(page);
    const isShown = () => page.isVisible('#props');
    const closeByKeys = async () => {
      if (!(await isShown())) await press(page, '#propsBtn');
      await press(page, '#props [data-panel-menu]');
      await pressKeys(page, 'End', 'Enter');
      const got = [await isShown(), await focusOf(page)];
      check('closed, its button has the focus', same(got, [false, 'propsBtn']), got);
    };
    for (const [name, drag] of Object.entries(DRAGS)) {
      await closeByKeys();
      await checkPan(page, name, drag);
      check(`${name}: the panel stays closed`, !(await isShown()));
    }
    for (const key of ['Enter', 'Space']) {
      await closeByKeys();
      await pressKeys(page, key);
      check(`${key} opens the panel again`, await isShown());
    }
    await press(page, '#props [data-panel-menu]');
    await press(page, '#menuPopover .menuitem:last-child');
    await checkPan(page, 'closed with the mouse');
    check('nothing is edited', same(await workOf(page), work), await workOf(page));
  }

  /** A dialog that the mouse closes before its auto-hidden panel has hidden. */
  async function quickClose() {
    for (const ms of [0, 100, 200, 300, 500]) {
      const page = await open({size: [960, 640]});
      await ui.openPlaces(page);
      const closing = page.locator('#areaModal [data-close]').first();
      await press(page, EXPAND);
      const box = await closing.boundingBox();
      await page.waitForTimeout(ms);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
      const got = [await hasFocus(page, EXPAND), await page.isVisible(EXPAND)];
      check(`${ms} ms: the opener has the focus`, same(got, [true, true]), got);
      if (!ms) await shot(page, 'shell_focus_quick_close');
      await pressKeys(page, 'Tab');
      check(`${ms} ms: Tab keeps the frame`, await page.isVisible('#header'));
      await page.mouse.click(480, 300);
      await page.waitForTimeout(700);
      check(`${ms} ms: the panel hides`, !(await page.isVisible('#structure')));
      await page.context().close();
    }
    const page = await open({size: [960, 640]});
    await ui.openLayers(page);
    await press(page, '#structure [data-panel-menu]');
    await press(page, '#menuPopover >> text="Шире"');
    check('the panel is out after its menu', await page.isVisible('#structure'));
    await page.mouse.move(600, 300, {steps: 4});
    await page.waitForTimeout(700);
    check('and hides without the pointer', !(await page.isVisible('#structure')));
  }

  /** A page that starts with this layout. */
  const openLayout = (layout, options) =>
    open({...options, stored: {layout: JSON.stringify({layout})}});

  /** Only the map, and the opener of a dialog in a panel that is not shown there: the panel goes back. */
  async function putBack() {
    for (const ms of [800, 0]) {
      const page = await openLayout({
        panels: {structure: {isOpen: true, place: 'left', isAuto: true}, props: {isOpen: false}},
      });
      await page.keyboard.press('r');
      const work = await workOf(page);
      await page.mouse.move(600, 400);
      await page.focus('#view');
      await pressKeys(page, 'Tab');
      await page.mouse.move(2, 400, {steps: 3});
      await page.hover('[data-edge-tab="structure"]');
      await settle(page);
      await page.click('#areasTab');
      await press(page, EXPAND);
      await page.mouse.move(683, 384, {steps: 2});
      if (ms) await page.waitForTimeout(ms);
      await page.keyboard.press('Escape');
      check(`${ms} ms: the map has the focus`, (await focusOf(page)) === 'view');
      await page.keyboard.press('Tab');
      const now = await page.isVisible('#structure');
      await page.waitForTimeout(1000);
      const later = await page.isVisible('#structure');
      check(`${ms} ms: the panel is hidden`, !now && !later, [now, later]);
      if (ms) await shot(page, 'shell_focus_put_back');
      const isWhole = await page.isVisible('#header');
      check(`${ms} ms: the frame has its tab`, isWhole && (await page.isVisible('.edgetab')));
      check(`${ms} ms: nothing is edited`, same(await workOf(page), work));
      await page.context().close();
    }
  }

  /** What must not change while an edge is shown. */
  const probeMap = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const {x, y, width, height} = document.getElementById('stage').getBoundingClientRect();
      const panel = document.getElementById('structure').getBoundingClientRect();
      return {
        still: [x, y, width, height, ...app.screenOf(256, 256), app.camera().zoom],
        panelWidth: panel.width,
        panelTop: panel.top - y,
      };
    });
  /** Which of the parts something else lies over, at their first or last pixels. */
  const coveredParts = (page, selectors) =>
    page.evaluate((parts) => {
      const isOpenAt = (box, x, y) => box.contains(document.elementFromPoint(x, y));
      return parts.filter((selector) => {
        const box = document.querySelector(selector);
        const {left, right, top, bottom} = box.getBoundingClientRect();
        const x = (left + right) / 2;
        return !isOpenAt(box, x, top + 2) || !isOpenAt(box, x, bottom - 2);
      });
    }, selectors);

  const EDGE_TAB = '[data-edge-tab="structure"]';

  /** One edge with strips and kept panels; `isTab`: the window is narrow, so the panel is a tab at its edge. */
  async function checkKeptPanels({size, lang = 'ru', isRow = false, isTab = false}, edge, keeps) {
    const [width, height] = size;
    const layout = {
      strips: {groups: {place: edge}, tools: {place: edge}},
      panels: {
        structure: {isOpen: true, place: 'left'},
        props: {isOpen: isRow, place: isRow ? 'left' : 'float'},
      },
      sides: {left: {mode: isRow ? 'row' : 'stack'}},
      options: {bareKeeps: keeps},
    };
    const page = await openLayout(layout, {size, lang});
    const name = `${lang} ${width}${isRow ? ' in a row' : ''}, ${edge}, ${keeps} kept`;
    const picture = `${width}${isRow ? '_row' : ''}_${edge}_${keeps.length}`;
    const middle = [width * 0.7, height / 2];
    const edgeY = edge === 'top' ? 1 : height - 2;
    await page.mouse.move(...middle);
    await page.focus('#view');
    await pressKeys(page, 'Tab');
    const rest = await probeMap(page);
    await page.mouse.move(middle[0], edgeY, {steps: 3});
    await settle(page);
    await settle(page);
    const {still, panelWidth} = await probeMap(page);
    const isStill = same([still, panelWidth], [rest.still, rest.panelWidth]);
    check(`${name}: the map stands still`, isStill, [still, panelWidth]);
    const parts = isTab ? [EDGE_TAB] : ['#structure .panelhead', '#structureTabs', '#areasTab'];
    const covered = await coveredParts(page, parts);
    check(`${name}: nothing is covered`, !covered.length, covered);
    await shot(page, `shell_focus_kept_panels_${picture}`);
    if (isTab) {
      const box = await page.locator(EDGE_TAB).boundingBox();
      const x = box.x + box.width / 2;
      // along the strip first: on the map the pointer would let the edge go
      await page.mouse.move(x, edgeY, {steps: 4});
      await page.mouse.move(x, box.y + box.height / 2, {steps: 8});
      await page.waitForTimeout(300);
      check(`${name}: the tab brings the panel out`, await page.isVisible('#structure'));
      check(`${name}: over a still map`, same((await probeMap(page)).still, rest.still));
      await shot(page, `shell_focus_kept_peek_${picture}`);
    }
    const boxes = await partsOf(page);
    check(`${name}: side by side`, !overlapping(boxes).length, [overlapping(boxes), boxes]);
    await press(page, '#areasTab');
    const isChosen = (await page.getAttribute('#areasTab', 'aria-selected')) === 'true';
    check(`${name}: its tabs answer`, isChosen);
    await page.mouse.move(...middle, {steps: 3});
    await page.waitForTimeout(400);
    const last = await probeMap(page);
    check(`${name}: and still after it`, same(last.still, rest.still));
    if (!isTab) check(`${name}: the panel is back in its place`, same(last, rest), last);
    await page.context().close();
  }

  /** Only the map with kept panels: what comes out at the top or the bottom leaves them in view and in reach. */
  async function keptPanels() {
    const windows = [
      {size: [1366, 768]},
      {size: [1366, 768], isRow: true},
      {size: [960, 640], lang: 'en', isTab: true},
      {size: [683, 768], lang: 'en', isTab: true},
    ];
    for (const window of windows)
      for (const [edge, part] of [
        ['top', 'header'],
        ['bottom', 'status'],
      ])
        for (const keeps of [['panels'], ['panels', part]])
          await checkKeptPanels(window, edge, keeps);
  }

  await run({
    space,
    undo,
    enter,
    tab,
    menus,
    openers,
    strips,
    keptFitted: kept(false),
    keptMoved: kept(true),
    rightClick,
    navigated,
    busy,
    guard,
    pinned,
    resting,
    closedPanel,
    quickClose,
    putBack,
    keptPanels,
  });
})();
