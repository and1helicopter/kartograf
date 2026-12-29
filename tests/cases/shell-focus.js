// Whose key it is: after a real click of the mouse the next key belongs to the map, a control that the keyboard has
// reached keeps its own. Also where the focus goes after a dialog, the ends of a long strip at the first look, and a
// map that stands still while an edge shows its hidden parts.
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
  const press = async (page, selector) => {
    const box = await page.locator(selector).first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
  };
  const focusOf = (page) =>
    page.evaluate(() => {
      const {id, dataset, tagName} = document.activeElement;
      return id || dataset.command || dataset.group || dataset.menu || tagName;
    });
  const mapAt = (page) => read.screenOf(page, 256, 256);
  const zoomOf = async (page) => (await read.camera(page)).zoom;
  const dragWithSpace = async (page) => {
    await page.mouse.move(700, 450);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(740, 470, {steps: 4});
    await page.mouse.up();
    await page.keyboard.up('Space');
    await settle(page);
  };
  /** Space and a drag move the map by the same way and edit nothing. */
  const checkPan = async (page, name) => {
    const [x, y] = await mapAt(page);
    const undo = await read.undoN(page);
    await dragWithSpace(page);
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

  /** «Отменить» with the mouse, then Space: one step back, not two. */
  async function undo() {
    const page = await open();
    await page.keyboard.press('r');
    await paint(page, 3);
    const {length: strokes} = Array(await read.undoN(page)).fill();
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
    const rivers = () => page.evaluate(() => window.__kartograf.riversN());
    const drawLine = async () => {
      for (const at of [
        [200, 200],
        [230, 250],
        [240, 300],
      ])
        await page.mouse.click(...(await read.screenOf(page, ...at)));
      await settle(page);
    };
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
      for (const opener of ['gridSettings', 'toolHelp']) {
        const page = await open({size: [960, 640]});
        const panel = opener === 'toolHelp' ? 'props' : 'structure';
        await page.keyboard.press('r');
        await page.click('#props [data-panel-menu]');
        await ui.chooseItem(page, 'Справа');
        if (panel === 'structure') await ui.openLayers(page);
        else await page.hover('[data-edge-tab="props"]');
        if (how === 'mouse') await press(page, `#${opener}`);
        else {
          await page.keyboard.press('Shift');
          await page.focus(`#${opener}`);
          await page.keyboard.press('Enter');
        }
        await page.mouse.move(480, 300, {steps: 3});
        await page.waitForSelector(`#${panel}`, {state: 'hidden'});
        await close(page);
        await page.waitForTimeout(500);
        const at = `${name}, ${opener}`;
        check(`${at}: has the focus`, (await focusOf(page)) === opener, await focusOf(page));
        check(`${at}: is in view`, await page.isVisible(`#${opener}`));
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
  });
})();
