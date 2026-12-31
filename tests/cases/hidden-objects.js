// Objects of hidden layers: nothing changes them unseen. The eraser passes them by, a change of a selection first shows
// them and says how many there are, and going to an object shows its layer for as long as it is needed.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square, OBJECTS, TOWN} = require('../structure-steps');

const LAYER_OF = {
  pois: 'showStruct',
  lakes: 'waterOn',
  rivers: 'waterOn',
  roads: 'roadsOn',
  plots: 'plotsOn',
  zones: 'zonesOn',
  vegZones: 'vegOn',
  cliffs: 'cliffsOn',
  canyons: 'canyonsOn',
  towns: 'townsOn',
};
const RIVER = {pts: [[200, 340], [235, 340]], width: 20, kind: 'river', role: 'spring', falls: []}; // prettier-ignore

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, eye, openTree, treeRow, selectedRows, openKind, clickPlace, drag, hiddenNote} =
    steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const pick = (page, name, ...modifiers) =>
    treeRow(page, name).locator('.treename').click({modifiers});
  const objects = (page) =>
    page.evaluate((lists) => {
      const world = window.__kartograf.world();
      return JSON.stringify(lists.map((list) => world[list]));
    }, Object.keys(LAYER_OF));
  const amount = (page, list) =>
    page.evaluate((name) => window.__kartograf.world()[name].length, list);
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.textContent('#blockedText') : '';
  const closeNote = async (page) => {
    if (await page.isVisible('#blocked')) await page.click('#blockedClose');
  };

  const openWith = async (lists = OBJECTS, options) => {
    const page = await open(options);
    // the empty layers have rows too, so every eye can be reached
    await putObjects(page, {rivers: [RIVER], towns: [TOWN], ...lists});
    return page;
  };
  /** Closes the eyes of layers in the 2D map. */
  const hide = async (page, ...ids) => {
    await ui.openLayers(page);
    for (const id of ids) if (await page.isChecked(`#${id}`)) await eye(page, id).click();
    await settle(page);
  };
  const show = async (page, ...ids) => {
    await ui.openLayers(page);
    for (const id of ids) if (!(await page.isChecked(`#${id}`))) await eye(page, id).click();
    await settle(page);
  };

  /** «Удалить» takes what is seen: every kind of both groups, and what lies under a hidden object. */
  async function eraser() {
    const page = await openWith({
      ...OBJECTS,
      roads: [...OBJECTS.roads, {pts: [[150, 370], [170, 370]], width: 6}], // over the plot
      cliffs: [...OBJECTS.cliffs, {...OBJECTS.cliffs[0], pts: [[200, 315], [230, 315]]}], // over the area
    }); // prettier-ignore
    const places = {
      nature: {
        lakes: [160, 310],
        rivers: [218, 340],
        zones: [204, 304],
        vegZones: [260, 310],
        cliffs: [270, 340],
        canyons: [270, 370],
      },
      struct: {pois: [180, 200], roads: [180, 340], plots: [154, 364], towns: [210, 375]},
    };
    for (const [group, kinds] of Object.entries(places)) {
      const layers = Object.keys(kinds).map((list) => LAYER_OF[list]);
      await hide(page, ...layers);
      await ui.pickTool(page, 'erase');
      await ui.chooseTarget(page, 'data-erase', group);
      const before = await objects(page);
      for (const [list, place] of Object.entries(kinds)) {
        await clickPlace(page, ...place);
        const isKept = (await objects(page)) === before;
        check(`${list}: a hidden one stays`, isKept, await amount(page, list));
        if (!isKept) await press(page, 'Control+z');
      }
      check(`${group}: no step is made`, (await read.undoN(page)) === 0, await read.undoN(page));
      await show(page, ...layers);
      await ui.pickTool(page, 'erase');
      await ui.chooseTarget(page, 'data-erase', group);
      const [over, under, place] = {
        nature: ['cliffs', 'zones', [215, 315]],
        struct: ['roads', 'plots', [160, 370]],
      }[group];
      await hide(page, LAYER_OF[over]);
      const [upper, lower] = [await amount(page, over), await amount(page, under)];
      await clickPlace(page, ...place);
      const left = [await amount(page, over), await amount(page, under)];
      check(`${under} under hidden ${over} can be erased`, same(left, [upper, lower - 1]), left);
      check(`${group}: as one step`, (await read.undoN(page)) === 1);
      await press(page, 'Control+z');
      await show(page, LAYER_OF[over]);
      await clickPlace(page, ...place);
      const seen = [await amount(page, over), await amount(page, under)];
      check(`${over}: the upper one goes when it is seen`, same(seen, [upper - 1, lower]), seen);
      await press(page, 'Control+z');
    }
  }

  /** Selects a place, a lake and an area, and hides the layer of the area. */
  async function openMixed() {
    const page = await openWith();
    await openTree(page);
    for (const kind of ['Области', 'Озёра', 'Значки и места']) await openKind(page, kind);
    await pick(page, 'Руины А');
    await pick(page, 'Озеро А', 'Control');
    await pick(page, 'Область А', 'Control');
    await hide(page, 'zonesOn');
    await openTree(page);
    await closeNote(page);
    return page;
  }
  const CHOSEN = ['Руины А', 'Озеро А', 'Область А'];

  /** Every way to delete a selection with a hidden object in it. */
  async function remove() {
    const page = await openMixed();
    check('hiding keeps the selection', same(await selectedRows(page), CHOSEN));
    check('one layer is hidden', (await hiddenNote(page)) === 'Скрыто · 1');
    const before = await objects(page);
    const ways = {
      'the key': () => press(page, 'Delete'),
      'the button': () => page.click('#dropSelected'),
      'the menu of the row': async () => {
        await treeRow(page, 'Озеро А').click({button: 'right'});
        await ui.chooseItem(page, 'Удалить: 3');
      },
    };
    for (const [name, act] of Object.entries(ways)) {
      await act();
      await settle(page);
      const isKept = (await objects(page)) === before;
      check(`${name}: nothing is deleted at once`, isKept && (await read.undoN(page)) === 0);
      if (!isKept) {
        await press(page, 'Control+z');
        await openTree(page);
        continue;
      }
      const text = await note(page);
      check(`${name}: the note counts the hidden one`, /1 из 3.*Области/.test(text), text);
      check(`${name}: it is shown for a while`, !(await hiddenNote(page)));
      check(`${name}: its eye stays closed`, !(await page.isChecked('#zonesOn')));
      check(`${name}: the selection stays`, same(await selectedRows(page), CHOSEN));
      if (name === 'the key') await shot(page, 'hidden-asked');
      await closeNote(page);
      check(`${name}: closing the note cancels`, (await objects(page)) === before);
      // the eye is opened and closed on purpose: it is hidden again
      await show(page, 'zonesOn');
      await hide(page, 'zonesOn');
      await openTree(page);
    }
    check('hidden again', (await hiddenNote(page)) === 'Скрыто · 1', await hiddenNote(page));
    await press(page, 'Delete');
    const label = await page.textContent('#blockedFix');
    check('the note offers the action', label === 'Удалить: 3', label);
    await page.click('#blockedFix');
    await settle(page);
    check('then the three are gone', !(await treeRow(page, 'Область А').count()));
    check('as one step', (await read.undoN(page)) === 1, await read.undoN(page));
    await press(page, 'Control+z');
    check('one undo returns them', (await objects(page)) === before);

    // the same key once more is an action on what is seen now
    await pick(page, 'Руины А');
    await pick(page, 'Озеро А', 'Control');
    await hide(page, 'waterOn');
    await press(page, 'Delete');
    check('the first Delete only shows', (await objects(page)) === before);
    await press(page, 'Delete');
    check('the second one deletes', (await read.undoN(page)) === 1 && !(await note(page)));
  }

  /** Settings of a hidden object: the first attempt shows it and changes nothing. */
  async function edit() {
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
    });
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await pick(page, 'Область Б', 'Control');
    const before = await objects(page);
    const isAsked = async (name, part) => {
      const [isKept, text] = [(await objects(page)) === before, await note(page)];
      const isFine = isKept && (await read.undoN(page)) === 0;
      check(`${name}: nothing is changed at once`, isFine);
      check(`${name}: the note says it`, text.includes(part), text);
      check(`${name}: it is shown`, !(await hiddenNote(page)));
    };
    await hide(page, 'zonesOn');
    await page.selectOption('#sharedType', 'highlands');
    await settle(page);
    await isAsked('the shared kind', '2 из 2');
    const shown = await page.inputValue('#sharedType');
    check('the field shows what is there', shown === '', shown);
    await page.click('#blockedFix');
    await settle(page);
    const kinds = await page.evaluate(() => window.__kartograf.world().zones.map((z) => z.type));
    check('the button changes both', same(kinds, ['highlands', 'highlands']), kinds);
    check('as one step', (await read.undoN(page)) === 1);
    await press(page, 'Control+z');

    await openTree(page);
    await pick(page, 'Область А');
    await hide(page, 'zonesOn');
    await show(page, 'zonesOn');
    await hide(page, 'zonesOn');
    await page.click('#cardName');
    await isAsked('a click on the name', '1 из 1');
    await closeNote(page);
    await show(page, 'zonesOn');
    await hide(page, 'zonesOn');
    await page.fill('#cardName', 'Другая');
    await settle(page);
    await isAsked('a typed name', '1 из 1');
    const name = await page.inputValue('#cardName');
    check('the field keeps the name', name === 'Область А', name);
    await page.fill('#cardName', 'Другая');
    await settle(page);
    const names = await page.evaluate(() => window.__kartograf.world().zones.map((z) => z.name));
    check('the next attempt renames', names[0] === 'Другая', names);
    check('in one step', (await read.undoN(page)) === 1);
  }

  /** Each way to an object shows its layer until the selection is another one. */
  async function navigate() {
    const page = await openWith();
    await hide(page, 'zonesOn', 'waterOn');
    await openTree(page);
    for (const kind of ['Области', 'Озёра', 'Значки и места']) await openKind(page, kind);
    const two = 'Скрыто · 2';
    check('two are hidden', (await hiddenNote(page)) === two, await hiddenNote(page));
    await pick(page, 'Область А');
    await settle(page);
    check('choosing in the list shows it', (await hiddenNote(page)) === 'Скрыто · 1');
    await pick(page, 'Озеро А', 'Control');
    await settle(page);
    check('a second one is shown too', !(await hiddenNote(page)), await hiddenNote(page));
    await pick(page, 'Озеро А', 'Control');
    await settle(page);
    check('and goes with its object', (await hiddenNote(page)) === 'Скрыто · 1');
    await press(page, 'Escape');
    check('without a selection both are hidden', (await hiddenNote(page)) === two);

    const camera = await read.camera(page);
    await treeRow(page, 'Озеро А').locator('.treename').dblclick();
    await settle(page);
    check('a double click goes there', !same(await read.camera(page), camera));
    check('and shows it', (await hiddenNote(page)) === 'Скрыто · 1', await hiddenNote(page));
    await press(page, 'Escape');
    await page.focus('#treeList');
    await press(page, 'Enter');
    check('Enter shows it as well', (await hiddenNote(page)) === 'Скрыто · 1');
    await shot(page, 'hidden-visited');
    await page.focus('#treeList');
    await press(page, 'Escape');
    check('until Esc', (await hiddenNote(page)) === two, await hiddenNote(page));
    await treeRow(page, 'Область А').click({button: 'right'});
    await ui.chooseItem(page, 'Показать на карте');
    await settle(page);
    check('so does the menu', (await hiddenNote(page)) === 'Скрыто · 1');
    await clickPlace(page, 194, 315);
    check('until a click beside it', (await hiddenNote(page)) === two, await hiddenNote(page));
    await treeRow(page, 'Область А').click({button: 'right'});
    await ui.chooseItem(page, 'Свойства');
    await settle(page);
    check('and the settings', (await hiddenNote(page)) === 'Скрыто · 1');
    check('none of it opens an eye', !(await page.isChecked('#zonesOn')));
    check('none of it is an edit', (await read.undoN(page)) === 0);
  }

  /** The note is about one state of things: when that is over, the note is too. */
  async function stale() {
    const page = await openMixed();
    const before = await objects(page);
    const again = async () => {
      for (const kind of ['Области', 'Озёра', 'Значки и места']) await openKind(page, kind);
      await pick(page, 'Руины А');
      await pick(page, 'Озеро А', 'Control');
      await pick(page, 'Область А', 'Control');
      await show(page, 'zonesOn');
      await hide(page, 'zonesOn');
      await openTree(page);
    };
    const changes = {
      'another selection': () => pick(page, 'Пик А'),
      'another tool': () => ui.pickTool(page, 'road'),
      'a lock': async () => {
        await page.click('#layersTab');
        await steps.chooseForLayer(page, 'waterOn', 'Запретить правку');
      },
      'the layer hidden again': async () => {
        await show(page, 'zonesOn');
        await hide(page, 'zonesOn');
      },
      'another view': async () => {
        await page.click('#v3d');
        await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
      },
    };
    for (const [name, change] of Object.entries(changes)) {
      await press(page, 'Delete');
      const isOffered = await page.isVisible('#blockedFix');
      check(`${name}: the action is offered`, isOffered && (await objects(page)) === before);
      if (!isOffered) return;
      await change();
      await settle(page);
      check(`${name}: the offer is gone`, !(await page.isVisible('#blocked')), await note(page));
      check(`${name}: nothing is changed`, (await objects(page)) === before);
      if (name === 'another view') continue;
      if (name === 'a lock') await steps.chooseForLayer(page, 'waterOn', 'Запретить правку');
      await openTree(page);
      await again();
    }
    check('no step is made', (await read.undoN(page)) === 0);
  }

  /** What the filter of the list leaves out is still seen on the map: nothing is asked. */
  async function filtered() {
    const page = await openWith();
    await openTree(page);
    for (const kind of ['Области', 'Озёра']) await openKind(page, kind);
    await pick(page, 'Озеро А');
    await pick(page, 'Область А', 'Control');
    await page.fill('#treeFilter', 'озеро');
    await settle(page);
    check('one is outside the filter', await page.isVisible('#treeOutside'));
    await page.focus('#treeList');
    await press(page, 'Delete');
    check('both are deleted at once', (await read.undoN(page)) === 1, await note(page));
    check('without a question', !(await page.isVisible('#blockedFix')), await note(page));
  }

  /** What a layer is shown for lasts through an undo, and it always comes to an end. */
  async function lasting() {
    const page = await openWith();
    await ui.pickTool(page, 'poi');
    await drag(page, [180, 200], [190, 210]);
    check('there is a step to undo', (await read.undoN(page)) === 1);
    await press(page, 'Escape');
    await hide(page, 'showStruct');
    await press(page, 'Control+k');
    await page.keyboard.type('Руины А');
    await press(page, 'Enter');
    check('the search shows the object', !(await hiddenNote(page)), await hiddenNote(page));
    await press(page, 'Control+z');
    await openTree(page);
    check('undo keeps it selected', same(await selectedRows(page), ['Руины А']));
    check('and shown', !(await hiddenNote(page)), await hiddenNote(page));
    await press(page, 'Control+y');
    check('so does redo', !(await hiddenNote(page)), await hiddenNote(page));
    await press(page, 'Escape');
    check('Esc hides it again', (await hiddenNote(page)) === 'Скрыто · 1');

    // with nothing selected: the way to the content of a layer
    await ui.openLayers(page);
    const mark = steps.row(page, 'showStruct').locator('.layermark');
    await steps.chooseForLayer(page, 'showStruct', 'К содержимому слоя');
    check('the content of a layer is shown', !(await hiddenNote(page)), await hiddenNote(page));
    const title = (await mark.isVisible()) ? await mark.getAttribute('title') : '';
    check('the row says for how long', title === 'Показан, пока не выбрано другое', title);
    await clickPlace(page, 320, 200);
    check('a click ends it', (await hiddenNote(page)) === 'Скрыто · 1', await hiddenNote(page));
    await steps.chooseForLayer(page, 'showStruct', 'К содержимому слоя');
    await press(page, 'Escape');
    check('so does Esc', (await hiddenNote(page)) === 'Скрыто · 1', await hiddenNote(page));
  }

  /** In 3D: a layer that can be shown there, and one that this view never has. */
  async function scene() {
    const page = await openWith();
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await openTree(page);
    for (const kind of ['Области', 'Значки и места']) await openKind(page, kind);
    await pick(page, 'Руины А');
    await ui.openLayers(page);
    await eye(page, 'showStruct3D').click();
    await openTree(page);
    const before = await objects(page);
    await press(page, 'Delete');
    check('a hidden sign stays', (await objects(page)) === before);
    check('and is shown', !(await hiddenNote(page, 'scene')), await hiddenNote(page, 'scene'));
    await shot(page, 'hidden-scene');
    await press(page, 'Delete');
    check('then it is deleted', !(await treeRow(page, 'Руины А').count()));
    await press(page, 'Control+z');

    await pick(page, 'Область А');
    await press(page, 'Delete');
    const text = await note(page);
    check('an area is not drawn in 3D', (await objects(page)) === before, text);
    check('and the page says so', text.startsWith('В этом виде не показывается: 1 из 1'), text);
    await page.click('#blockedFix');
    await settle(page);
    check('the button deletes it', !(await treeRow(page, 'Область А').count()));
  }

  /** The note in English. */
  async function english() {
    const page = await openWith(OBJECTS, {lang: 'en'});
    await hide(page, 'zonesOn');
    await show(page, 'zonesOn');
    await clickPlace(page, 204, 304);
    await hide(page, 'zonesOn');
    await page.keyboard.press('Delete');
    await settle(page);
    const text = await note(page);
    check('no Russian is left', !!text && !/[а-яё]/i.test(text), text);
    await shot(page, 'hidden-asked-en');
  }

  await run({
    ...{eraser, remove, edit, navigate, stale, filtered, lasting, scene, english},
  });
})();
