// Groups of guides: two different ones under a name, hidden and locked together, taken apart with their own flags kept;
// the focus after a deletion, a double click in the list, the search in English, a task, a locked view, its own window.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');
const {structureSteps, doubleClick} = require('./structure-steps');
const {NEAR} = require('./snapping-steps');

const GUIDES = [
  {id: 'axis', type: 'line', name: 'Ось', pts: [[200, 100], [300, 150]]},
  {id: 'ring', type: 'circle', name: 'Кольцо', pts: [[330, 250], [360, 250]]},
  {id: 'spot', type: 'point', name: 'Веха', pts: [[230, 300]]},
]; // prettier-ignore
const NAME = '<b>Квартал</b>';
const ON_AXIS = [250, 125];

function guideGroupChecks(session, steps) {
  const {check, shot} = session;
  const {open} = structureSteps(session);
  const {roads, undoN, press, marker, pointNear, clickNear, clickAt, snapOnlyTo, guides, rowOf} =
    steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const groupsOf = (page) => page.evaluate(() => window.__kartograf.world().guideGroups);
  const groupRow = (page) => page.locator('#guideList .guidegroup');
  const focusIn = (page) =>
    page.evaluate(() => {
      const row = document.activeElement.closest('.guiderow');
      const kind = document.activeElement.classList[1] || document.activeElement.id;
      return [row?.querySelector('.guidename span').textContent || '', kind];
    });
  const note = async (page) => {
    const isTold = await page.isVisible('#blocked');
    const text = isTold ? await page.textContent('#blockedText') : '';
    if (isTold) await page.click('#blockedClose');
    return text;
  };
  const giveName = async (page, name) => {
    await page.waitForSelector('#nameText', {state: 'visible'});
    await page.fill('#nameText', name);
    await page.press('#nameText', 'Enter');
    await settle(page);
  };
  const chooseForGroup = async (page, label) => {
    await groupRow(page).locator('.guidemenu').click();
    await ui.chooseItem(page, label);
    await settle(page);
  };
  const withGuides = async (options = {}) => {
    const page = await open({size: [1366, 768], deviceScaleFactor: 1, ...options});
    await page.evaluate((list) => {
      const world = window.__kartograf.world();
      for (const name of ['pois', 'rivers']) world[name].length = 0; // nothing else to be level with
      world.guides = list;
      window.dispatchEvent(new Event('resize'));
    }, GUIDES);
    await ui.closeStructure(page);
    await ui.runCommand(page, 'gridFormat');
    await page.check('#snapOn'); // the panel reads the records that were put in
    return page;
  };

  /* ---------- making and filling ---------- */

  async function making(page) {
    await rowOf(page, 'Ось').locator('.guidelock').click();
    await rowOf(page, 'Веха').locator('.guideeye').click();
    await rowOf(page, 'Ось').locator('.guidelock').click();
    const edits = await undoN(page);
    await page.click('#guideGroupNew');
    await giveName(page, NAME);
    check('group: it is a step', (await undoN(page)) === edits + 1);
    check('group: its name is a text', (await groupRow(page).textContent()).includes(NAME));
    check('group: the focus goes to it', same(await focusIn(page), [NAME, 'guidemenu']));
    await page.keyboard.press('Enter');
    await ui.chooseItem(page, 'Добавить или убрать построения…');
    for (const k of [0, 1]) {
      await page.locator('#menuPopover .menuitem').nth(k).click();
      await settle(page);
    }
    check('group: the menu stays for the next one', await page.isVisible('#menuPopover'));
    const checked = await page.$$eval('#menuPopover .menuitem', (all) =>
      all.map((one) => one.getAttribute('aria-checked')),
    );
    check('group: it shows the members', same(checked, ['true', 'true', 'false']), checked);
    await page.keyboard.press('Escape');
    const members = (await guides(page)).map(({group}) => !!group);
    check('group: two different guides are in it', same(members, [true, true, false]), members);
    await shot(page, 'group_list');
  }

  /** The card is the editor of the membership; the last guide goes in and out again. */
  async function card(page) {
    await rowOf(page, 'Веха').locator('.guidename').click();
    const [{id}] = await groupsOf(page);
    await page.focus('#guideGroup');
    await page.selectOption('#guideGroup', id);
    await settle(page);
    check('group: the card puts a guide in', (await guides(page))[2].group === id);
    check('group: and keeps the focus', (await read.focus(page)) === 'guideGroup');
    await page.selectOption('#guideGroup', '');
    await settle(page);
    check('group: and takes it out', !(await guides(page))[2].group);
    await page.selectOption('#guideGroup', id);
    await settle(page);
    const edits = await undoN(page);
    await page.selectOption('#guideGroup', '#new');
    await page.waitForSelector('#nameText', {state: 'visible'});
    await page.keyboard.press('Escape');
    await settle(page);
    const isKept = (await page.inputValue('#guideGroup')) === id && (await undoN(page)) === edits;
    check('group: a cancelled new one changes nothing', isKept);
    check('group: the focus is back', (await read.focus(page)) === 'guideGroup');
    await chooseForGroup(page, 'Переименовать группу…');
    await giveName(page, 'Площадь');
    check('group: it is renamed', (await groupsOf(page))[0].name === 'Площадь');
    await shot(page, 'group_card');
  }

  /* ---------- hiding and locking ---------- */

  async function hiding(page) {
    await page.check('#snapOn');
    await snapOnlyTo(page, 'guides');
    await ui.runCommand(page, 'road');
    await pointNear(page, ON_AXIS, [0, NEAR]);
    check('group: a member attracts', (await marker(page))?.name === 'Ось', await marker(page));
    const edits = await undoN(page);
    await groupRow(page).locator('.guideeye').click();
    await pointNear(page, ON_AXIS, [0, NEAR]);
    check('group: a hidden group does not', (await marker(page)) === null, await marker(page));
    check('group: hiding is no step', (await undoN(page)) === edits);
    const isGiven = await rowOf(page, 'Ось').locator('.guideeye').isDisabled();
    check('group: the eye of a member waits for it', isGiven);
    await shot(page, 'group_hidden');
    await groupRow(page).locator('.guideeye').click();
    const eyes = await page.$$eval('#guideList .guideeye', (all) =>
      all.map((one) => one.getAttribute('aria-pressed')),
    );
    check(
      'group: shown, each has its own eye',
      same(eyes, ['true', 'true', 'true', 'false']),
      eyes,
    );
    await clickNear(page, ON_AXIS, [0, NEAR]);
    await clickAt(page, [400, 300]);
    await press(page, 'Enter');
    check('group: a second tool works with it', (await roads(page)).at(-1).pts.length === 2);
  }

  async function locking(page) {
    await groupRow(page).locator('.guidelock').click();
    const before = JSON.stringify(await guides(page));
    await rowOf(page, 'Ось').locator('.guidename').click();
    const unchanged = async (way, reason = /Группа построений заблокирована/) => {
      const text = await note(page);
      const isSame = JSON.stringify(await guides(page)) === before;
      check(`locked group, ${way}: refused`, isSame && reason.test(text), [isSame, text]);
    };
    await page.click('#guideDrop');
    await unchanged('the card');
    await page.fill('#cardName', 'Иначе');
    await unchanged('the name');
    check('locked group: the membership is closed', await page.isDisabled('#guideGroup'));
    await page.mouse.move(...(await read.screenOf(page, 256, 450)));
    await press(page, 'Delete');
    await unchanged('the key');
    await page.mouse.click(...(await read.screenOf(page, ...ON_AXIS)), {button: 'right'});
    const item = page.locator('#menuPopover .menuitem', {hasText: 'Удалить построение'});
    const isOff = (await item.getAttribute('aria-disabled')) === 'true';
    check('locked group: the menu of the map refuses', isOff);
    await page.keyboard.press('Escape');
    await groupRow(page).locator('.guidemenu').click();
    const blocked = await page.$$eval('#menuPopover .menuitem', (all) =>
      all.map((one) => one.getAttribute('aria-disabled')),
    );
    check('locked group: its own menu refuses', same(blocked, ['true', 'true', 'true']), blocked);
    await page.keyboard.press('Escape');
    await groupRow(page).locator('.guidelock').click();
  }

  async function dissolving(page) {
    await rowOf(page, 'Кольцо').locator('.guidelock').click();
    await chooseForGroup(page, 'Распустить группу');
    const list = await guides(page);
    const isFree = list.every(({group}) => !group) && !(await groupsOf(page)).length;
    check('group: dissolved, all guides stay', isFree && list.length === 3, list);
    check('group: with their own locks', same(list.map(({isLocked}) => !!isLocked), [false, true, false])); // prettier-ignore
    check('group: the focus goes on', (await focusIn(page))[0] === 'Ось', await focusIn(page));
    await page.mouse.move(...(await read.screenOf(page, 256, 450)));
    await press(page, 'Control+z');
    const members = (await guides(page)).filter(({group}) => group).length;
    check('group: one undo brings it back', members === 3 && (await groupsOf(page)).length === 1);
    await press(page, 'Control+y');
    check('group: and redo takes it apart', !(await groupsOf(page)).length);
  }

  /* ---------- the list: focus, double click, the keyboard ---------- */

  async function list(page) {
    await rowOf(page, 'Кольцо').locator('.guidelock').click();
    await ui.runCommand(page, 'guides');
    await doubleClick(page, '#guideList .guiderow:first-child .guidename');
    const at = await read.screenOf(page, ...ON_AXIS);
    const pane = await page.locator('#mapBody').boundingBox();
    const isInside = Math.abs(at[0] - pane.x - pane.width / 2) < pane.width / 4;
    check('list: a double click goes there', isInside, at);
    await page.mouse.click(...at, {button: 'right'});
    const isShown = await page.isVisible('#menuPopover >> text="Скрыть построение"');
    await page.keyboard.press('Escape');
    check('list: and uncovers the hidden layer', isShown);
    check('list: and selects it', (await page.inputValue('#cardName')) === 'Ось');
    await page.focus('#guideDrop');
    await page.keyboard.press('Enter');
    await settle(page);
    const next = await focusIn(page);
    check('list: after a deletion the next row has the focus', next[0] === 'Кольцо', next);
    for (let k = 0; k < 2; k++) {
      await page.keyboard.press('Enter');
      await settle(page);
      await page.focus('#guideDrop');
      await page.keyboard.press('Enter');
      await settle(page);
    }
    check('list: after the last one the button', (await read.focus(page)) === 'guideDraw');
    for (let k = 0; k < 3; k++) {
      await page.mouse.move(...(await read.screenOf(page, 256, 450)));
      await page.evaluate(() => document.activeElement.blur());
      await press(page, 'Control+z');
    }
    check('list: three undos bring them back', (await guides(page)).length === 3);
  }

  /** From the search to a locked group without the mouse. */
  async function english() {
    const page = await withGuides({lang: 'en'});
    const find = async (text) => {
      await page.evaluate(() => document.activeElement.blur()); // a field keeps its keys
      await page.keyboard.press('Control+k');
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
      await settle(page);
      return read.focus(page);
    };
    const found = {
      'snapping to alignment': 'snap-align',
      'snapping to the grid': 'snap-grid',
      'snapping to guides': 'snap-guides',
      'grid type': 'gridKind',
      'list of guides': 'guideDraw',
    };
    for (const [text, field] of Object.entries(found)) {
      const focus = await find(text);
      check(`search: ${text}`, focus === field, focus);
    }
    await find('new guide group');
    await page.waitForSelector('#nameText', {state: 'visible'});
    await page.keyboard.type('Yard');
    await page.keyboard.press('Enter');
    await settle(page);
    check('keys: the group is made', same(await focusIn(page), ['Yard', 'guidemenu']));
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');
    await settle(page);
    check('keys: and locked', (await groupsOf(page))[0].isLocked === true);
    check('keys: the focus stays', same(await focusIn(page), ['Yard', 'guidelock']));
    await page.keyboard.press('Space');
    await page.keyboard.press('F6');
    check(
      'keys: F6 leaves the panel',
      (await focusIn(page))[1] !== 'guidelock',
      await focusIn(page),
    );
    const words = await page.textContent('#snapTargets');
    check('English: the main lines are named', words.includes('main lines'), words);
    await page.evaluate(() => document.querySelector('#aids .panelbody').scrollTo(0, 1e5));
    await shot(page, 'group_en');
  }

  /* ---------- a task, a locked view, a window of its own ---------- */

  async function guarded() {
    const page = await withGuides();
    await page.click('#guideGroupNew');
    await giveName(page, 'Двор');
    const edits = await undoN(page);
    const tries = async (where) => {
      await groupRow(page).locator('.guidelock').click();
      await settle(page);
      const isTold = !!(await note(page));
      await rowOf(page, 'Ось').locator('.guidelock').click();
      await settle(page);
      const isSame = (await undoN(page)) === edits && !(await groupsOf(page))[0].isLocked;
      check(`${where}: nothing is changed, and it is said`, isTold && isSame, [isTold, isSame]);
      await note(page);
      await groupRow(page).locator('.guideeye').click();
      const isHidden = await groupRow(page).evaluate((row) => row.classList.contains('unseen'));
      check(`${where}: looking is free`, isHidden);
      await groupRow(page).locator('.guideeye').click();
    };
    await page.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    await settle(page);
    await tries('a task');
    await page.evaluate(() => window.fixture.end());
    await settle(page);
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await tries('a locked view');
    await page.click('[data-pane-bar="map"] [data-pane-lock]');
    await ownSights(page);
    await detached(page);
  }

  /** What is hidden in one view stays in the other one. */
  async function ownSights(page) {
    /** The first press in the other view only makes it active. */
    const activate = async (body) => {
      const box = await page.locator(`#${body}`).boundingBox();
      await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.75);
      await settle(page);
    };
    await groupRow(page).locator('.guideeye').click();
    await activate('sceneBody');
    const isShown = async () => groupRow(page).evaluate((row) => !row.classList.contains('unseen'));
    const bars = await page.$$eval('[data-pane-bar]', (all) => all.map((bar) => bar.textContent));
    check('views: 3D shows what 2D hides', await isShown(), bars);
    await activate('mapBody');
    check('views: 2D has its own', !(await isShown()));
    await groupRow(page).locator('.guideeye').click();
  }

  async function detached(page) {
    await page.check('#snapOn');
    await snapOnlyTo(page, 'align');
    await page.click('[data-pane-bar="map"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    await other.mouse.click(60, 60);
    await settle(page);
    await ui.runCommand(page, 'road');
    const [x, y] = await page.evaluate(() => window.__kartograf.screenOf(230, 300));
    await other.mouse.move(x + 60, y + 40);
    await other.mouse.move(x + 60, y + 4);
    await other.waitForTimeout(250);
    const mark = await other.evaluate(() => {
      const own = document.querySelector('#mapBody .snapmark');
      const line = own?.querySelector('.alignlines i')?.getBoundingClientRect();
      return own && {name: own.querySelector('span').textContent, width: line?.width};
    });
    const isWhole = mark?.name === 'Веха' && Math.abs(mark.width - 60) < 4;
    check('a window of its own shows the alignment', isWhole, mark);
    await shot(other, 'align_window');
  }

  return {
    async all() {
      const page = await withGuides();
      await making(page);
      await card(page);
      await hiding(page);
      await locking(page);
      await dissolving(page);
      await list(page);
      await english();
      await guarded();
    },
  };
}

module.exports = {guideGroupChecks};
