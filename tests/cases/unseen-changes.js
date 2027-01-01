// What is asked before objects that are not seen are changed: the list and the 3D picture agree with the note, a held key
// and a double click are one wish, and an answer is good for its own question only.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const shared = require('../structure-steps');

const {structureSteps, doubleClick, differenceOf, putObjects, square, OBJECTS, TOWN} = shared;
const ALL_KINDS = Object.keys(OBJECTS).concat('towns');
const CAVE = {type: 'cave', name: 'Пещера А', x: 230, y: 230};
const NOTE_MS = 7000; // a note stays for so long

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, eye, openTree, treeRow, selectedRows, openKind, clickPlace, hiddenNote} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const nameOf = (page, name) => treeRow(page, name).locator('.treename');
  const pick = async (page, name, ...modifiers) => {
    await nameOf(page, name).click({modifiers});
    await settle(page);
  };
  const objects = (page) =>
    page.evaluate((lists) => {
      const world = window.__kartograf.world();
      return JSON.stringify(lists.map((list) => world[list]));
    }, ALL_KINDS);
  const namesIn = (page, list) =>
    page.evaluate((name) => window.__kartograf.world()[name].map((one) => one.name), list);
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.textContent('#blockedText') : '';
  /** Whether the row says that the layer of its object is hidden. */
  const isCrossed = async (page, name) =>
    (await treeRow(page, name).locator('.treesigns').getAttribute('title')).includes('Слой скрыт');
  /** The rows of objects that stand in the page, from the top. */
  const listed = (page) =>
    page.$$eval('#treeList .treerow:not(.kind)', (rows) =>
      rows
        .sort((a, b) => a.dataset.at - b.dataset.at)
        .map((one) => one.querySelector('.treename').textContent),
    );

  const openWith = async (lists = OBJECTS, options) => {
    const page = await open(options);
    await putObjects(page, {towns: [TOWN], ...lists});
    return page;
  };
  const setEye = async (page, isOpen, ...ids) => {
    await ui.openLayers(page);
    for (const id of ids)
      if ((await page.isChecked(`#${id}`)) !== isOpen) await eye(page, id).click();
    await settle(page);
  };
  /** Closes the eye of a layer, also when the layer is shown for a while. */
  const hide = async (page, id) => {
    await setEye(page, true, id);
    await setEye(page, false, id);
    await openTree(page);
  };
  const openScene = async (page) => {
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await settle(page);
  };
  /** Holds a key down: the browser repeats it, and nothing is released yet. */
  const hold = async (page, key) => {
    for (let k = 0; k < 4; k++) await page.keyboard.down(key);
    await settle(page);
  };
  const release = async (page, key) => {
    await page.keyboard.up(key);
    await settle(page);
  };

  /* ---------- the list follows what is shown ---------- */

  async function rows() {
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
    });
    await openTree(page);
    await openKind(page, 'Области');
    await hide(page, 'zonesOn');
    check('a hidden object has the crossed eye', await isCrossed(page, 'Область А'));
    await pick(page, 'Область А');
    check('a click takes it off', !(await isCrossed(page, 'Область А')));
    check('and off its neighbours', !(await isCrossed(page, 'Область Б')));
    check('the list has the focus', (await read.focus(page)) === 'treeList');
    await press(page, 'Escape');
    check('Esc puts it back', await isCrossed(page, 'Область А'));
    await page.focus('#treeList');
    await press(page, 'Enter');
    check('Enter takes it off', !(await isCrossed(page, 'Область А')));
    check('and keeps the focus', (await read.focus(page)) === 'treeList');
    await press(page, 'Escape');
    await nameOf(page, 'Область А').dblclick();
    await settle(page);
    check('so does a double click', !(await isCrossed(page, 'Область А')));
    await hide(page, 'zonesOn');
    check('hidden once more', await isCrossed(page, 'Область А'));
    await press(page, 'Delete');
    check('the first Delete takes it off too', !(await isCrossed(page, 'Область А')));
    check('and asks', await page.isVisible('#blockedFix'));
    await shot(page, 'rows-asked');
    await press(page, 'Escape');
    check('after Esc it is back', await isCrossed(page, 'Область А'));
    await page.click('#mapNotes .hiddennote');
    await ui.chooseItem(page, 'Показать все');
    await settle(page);
    check('«Показать все» takes it off', !(await isCrossed(page, 'Область А')));
    check('nothing is changed', (await read.undoN(page)) === 0);
  }

  /** «Только скрытые» and «Только видимые» follow at once, and the rest of the list stays where it is. */
  async function filters() {
    const many = Array.from({length: 40}, (_, k) => ({...OBJECTS.pois[0], name: `Место ${k + 1}`}));
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
      pois: [...OBJECTS.pois, ...many],
    });
    const choose = async (label) => {
      await page.click('#treeFilterMenu');
      await ui.chooseItem(page, label);
      await settle(page);
    };
    await openTree(page);
    await setEye(page, false, 'zonesOn');
    await openTree(page);
    await choose('Только скрытые');
    const hidden = ['Область А', 'Область Б'];
    check('only hidden ones are listed', same(await listed(page), hidden), await listed(page));
    const amount = () => treeRow(page, 'Области').locator('.treetype').textContent();
    check('the kind counts them', (await amount()) === '2', await amount());
    const camera = await read.camera(page);
    await nameOf(page, 'Область А').dblclick();
    await settle(page);
    check('what is shown for a while leaves them', !(await listed(page)).length);
    check('the double click goes there', !same(await read.camera(page), camera));
    const outside = await page.textContent('#treeOutsideText');
    check('it is counted outside', outside === 'Ещё 1 выбрано вне фильтра', outside);
    check('the list keeps the focus', (await read.focus(page)) === 'treeList');
    await press(page, 'Escape');
    check('at the end they are back', same(await listed(page), hidden), await listed(page));

    await choose('Только видимые');
    await openKind(page, 'Значки и места');
    const scroll = () => page.$eval('#treeList', (list) => list.scrollTop);
    await page.$eval('#treeList', (list) => (list.scrollTop = 420));
    await settle(page);
    const seen = await scroll();
    await clickPlace(page, 200, 240); // the peak
    check('the list can be scrolled', seen > 0, seen);
    await page.$eval('#treeList', (list) => (list.scrollTop = 420));
    await page.click('#mapNotes .hiddennote');
    await ui.chooseItem(page, 'Показать все');
    await settle(page);
    check('showing a layer keeps it there', (await scroll()) === seen, [seen, await scroll()]);
    await choose('Сбросить фильтр');
    check('nothing is changed', (await read.undoN(page)) === 0);
  }

  /* ---------- one press is one decision ---------- */

  const BUTTONS = {
    '#poiDel': {kind: 'Значки и места', names: ['Руины А'], layer: 'showStruct'},
    '#dropSelected': {
      kind: 'Значки и места',
      names: ['Руины А', 'Пик А'],
      layer: 'showStruct',
    },
    '#townDrop': {kind: 'Поселения', names: ['Город А'], layer: 'townsOn'},
  };

  async function held() {
    const page = await openWith();
    await openTree(page);
    const before = await objects(page);
    const isKept = async () => (await objects(page)) === before && (await read.undoN(page)) === 0;
    const putBack = async () => {
      while (await read.undoN(page)) await press(page, 'Control+z');
      await openTree(page);
    };
    for (const [button, {kind, names, layer}] of Object.entries(BUTTONS)) {
      const start = async () => {
        await openKind(page, kind);
        await pick(page, names[0]);
        for (const name of names.slice(1)) await pick(page, name, 'Control');
        await hide(page, layer);
      };
      await start();
      await page.focus(button);
      await hold(page, 'Enter');
      check(`${button}: a held Enter only asks`, (await isKept()) && !!(await note(page)));
      await release(page, 'Enter');
      check(`${button}: its release does nothing`, await isKept());
      await putBack();
      await start();
      await page.focus(button);
      await press(page, 'Enter');
      check(`${button}: one Enter asks`, await isKept());
      await page.focus(button);
      await press(page, 'Enter');
      check(`${button}: the next one deletes`, (await read.undoN(page)) === 1);
      await putBack();
      await start();
      await page.dblclick(button);
      await settle(page);
      check(`${button}: a double click only asks`, (await isKept()) && !!(await note(page)));
      await page.waitForTimeout(700);
      if (await page.isVisible(button)) await page.click(button);
      await settle(page);
      check(`${button}: a later click deletes`, (await read.undoN(page)) === 1);
      await putBack();
    }
    for (const key of ['Delete', 'Backspace']) {
      await openKind(page, 'Значки и места');
      await pick(page, 'Руины А');
      await hide(page, 'showStruct');
      await hold(page, key);
      check(`a held ${key} only asks`, (await isKept()) && !!(await note(page)));
      await release(page, key);
      await press(page, key);
      check(`${key} once more deletes`, (await read.undoN(page)) === 1);
      await putBack();
    }
  }

  /* ---------- the 3D picture ---------- */

  /** Whether the ring of a selected object is drawn over a place: its middle has the second accent of the look. */
  async function lookForMark(page, view, [x, y]) {
    await page.waitForTimeout(400);
    const at = await page.evaluate((place) => window.__kartograf.project3D(...place), [x, y]);
    const pane = await view.locator('#view3d').boundingBox();
    const isInside =
      !!at &&
      at[0] > pane.x &&
      at[0] < pane.x + pane.width &&
      at[1] > pane.y &&
      at[1] < pane.y + pane.height;
    if (!isInside) return {isInside, isDrawn: false};
    const clip = {x: Math.round(at[0]) - 1, y: Math.round(at[1]) - 1, width: 3, height: 3};
    const picture = (await view.screenshot({clip})).toString('base64');
    const distance = await page.evaluate(async (text) => {
      const image = new Image();
      image.src = `data:image/png;base64,${text}`;
      await image.decode();
      const probe = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
      probe.drawImage(image, 0, 0);
      const shown = probe.getImageData(1, 1, 1, 1).data;
      const swatch = document.body.appendChild(document.createElement('i'));
      swatch.style.color = 'var(--sel)';
      const wanted = getComputedStyle(swatch).color.match(/\d+/g).map(Number);
      swatch.remove();
      return Math.max(...[0, 1, 2].map((k) => Math.abs(shown[k] - wanted[k])));
    }, picture);
    return {isInside, isDrawn: distance < 24, distance};
  }
  /** The ground gets finer for some time after the camera has moved, and the mark goes with it. */
  async function isMarked(page, view, place, tries = 8) {
    const found = await lookForMark(page, view, place);
    return found.isDrawn || tries < 2 ? found : isMarked(page, view, place, tries - 1);
  }
  const isBare = async (page, place) => !(await isMarked(page, page, place, 2)).isDrawn;
  const wheel = async (page, turns) => {
    const {x, y, width, height} = await page.locator('#view3d').boundingBox();
    await page.mouse.move(x + width * 0.4, y + height * 0.5);
    for (let k = 0; k < Math.abs(turns); k++) await page.mouse.wheel(0, Math.sign(turns) * 240);
    await page.waitForTimeout(300);
  };

  /** A small place, a cave and a settlement stay marked while they are selected, near and far. */
  const PLACES = {
    ruin: {name: 'Руины А', kind: 'Значки и места', at: [180, 200], layer: 'showStruct3D'},
    cave: {name: 'Пещера А', kind: 'Значки и места', at: [230, 230], layer: 'natureOn3D'},
    town: {name: 'Город А', kind: 'Поселения', at: [210, 375], layer: 'townsOn3D'},
  };
  async function markOf(id) {
    const {name, kind, at, layer} = PLACES[id];
    const page = await openWith({...OBJECTS, pois: [...OBJECTS.pois, CAVE]});
    await openScene(page);
    await openTree(page);
    await openKind(page, kind);
    const isDrawn = async (when) => {
      const mark = await isMarked(page, page, at);
      check(`${id}: marked ${when}`, mark.isDrawn, mark);
    };
    const showInScene = page.locator('#selectionPane button:visible', {hasText: 'Показать в 3D'});
    check(`${id}: no mark before`, await isBare(page, at));
    await pick(page, name);
    await isDrawn('from the first camera');
    for (const other of Object.values(PLACES))
      if (other.at !== at) check(`${id}: ${other.name} has none`, await isBare(page, other.at));
    await wheel(page, 6);
    await isDrawn('from far away');
    await showInScene.click();
    await isDrawn('close by');
    await shot(page, `mark-near-${id}`);
    await wheel(page, 5);
    await isDrawn('in between');
    await shot(page, `mark-middle-${id}`);
    await showInScene.click();
    await setEye(page, false, layer);
    check(`${id}: a hidden layer has no mark`, await isBare(page, at));
    const before = await objects(page);
    await press(page, 'Delete');
    const text = await note(page);
    check(
      `${id}: the note names the layer`,
      /^Было скрыто: 1 из 1.*Слой временно/.test(text),
      text,
    );
    check(`${id}: and does not send it away`, !!text && !text.includes('Вне кадра'), text);
    await isDrawn('with the note');
    await shot(page, `mark-asked-${id}`);
    check(`${id}: nothing is changed`, (await objects(page)) === before);
    check(`${id}: the eye stays closed`, !(await page.isChecked(`#${layer}`)));
    await press(page, 'Escape');
    check(`${id}: without the selection no mark`, await isBare(page, at));
    check(`${id}: and the layer is hidden`, (await hiddenNote(page, 'scene')) === 'Скрыто · 1');
    check(`${id}: no step is made`, (await read.undoN(page)) === 0);
  }
  const ruin = () => markOf('ruin');
  const cave = () => markOf('cave');
  const town = () => markOf('town');

  /** From the first camera, as in the picture of the review; and an object that the camera does not look at. */
  async function frame() {
    const page = await openWith();
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Значки и места');
    await pick(page, 'Руины А');
    await setEye(page, false, 'showStruct3D');
    await openTree(page);
    await press(page, 'Delete');
    const mark = await isMarked(page, page, [180, 200]);
    check('the first Delete shows the ruin itself', mark.isDrawn, mark);
    await shot(page, 'mark-first-camera');
    const text = await note(page);
    check('the note does not claim more', !text.includes('Теперь показано'), text);
    await press(page, 'Escape');
    await pick(page, 'Пик А');
    await page.locator('#selectionPane button:visible', {hasText: 'Показать в 3D'}).click();
    await page.waitForTimeout(500);
    await openKind(page, 'Значки и места');
    await pick(page, 'Южный пролив');
    await setEye(page, false, 'v3Labels');
    await press(page, 'Delete');
    const away = await note(page);
    check('what the camera does not see is told', away.includes('Вне кадра: 1'), away);
    check('no step is made', (await read.undoN(page)) === 0);
  }

  /* ---------- an answer is for its own question ---------- */

  const FOREVER_HIDDEN = {'Область А': 'zones', 'Лес А': 'vegZones', 'Каньон 1': 'canyons'};

  /** Kinds that 3D never shows: only the answer protects them. */
  async function answers() {
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
    });
    await openScene(page);
    await openTree(page);
    for (const kind of ['Области', 'Зоны растительности', 'Каньоны']) await openKind(page, kind);
    const before = await objects(page);
    const isKept = async () => (await objects(page)) === before && (await read.undoN(page)) === 0;
    for (const [name, list] of Object.entries(FOREVER_HIDDEN)) {
      await pick(page, name);
      await press(page, 'Delete');
      const text = await note(page);
      check(`${name}: 3D says that it does not show it`, text.startsWith('В этом виде не'), text);
      await page.click('#blockedClose');
      await press(page, 'Delete');
      const isAsked = (await isKept()) && (await page.isVisible('#blockedFix'));
      check(`${name}: after ✕ it asks again`, isAsked);
      if (!isAsked) return;
      await press(page, 'Delete');
      const left = await namesIn(page, list);
      check(
        `${name}: twice in a row deletes`,
        !left.includes(name) && (await read.undoN(page)) === 1,
      );
      await press(page, 'Control+z');
      check(`${name}: one undo returns it`, (await objects(page)) === before);
      await pick(page, 'Область Б');
    }
    await pick(page, 'Область А');
    await press(page, 'Delete');
    await page.waitForTimeout(NOTE_MS + 400);
    check('the note leaves by itself', !(await note(page)));
    await press(page, 'Delete');
    check('then Delete asks again', (await isKept()) && !!(await note(page)));
    await press(page, 'Escape');
    await pick(page, 'Область А');
    await press(page, 'Delete');
    await page.click('#toolList [data-command="macro"]', {force: true});
    await settle(page);
    check('another message takes its place', !/не показывается/.test(await note(page)));
    await press(page, 'Delete');
    check('and Delete asks again', (await isKept()) && /не показывается/.test(await note(page)));
    await pick(page, 'Область Б', 'Control');
    await press(page, 'Delete');
    const both = await note(page);
    check('other targets are another question', (await isKept()) && both.includes('2 из 2'), both);
    await page.click('#blockedFix');
    await settle(page);
    check('its button deletes both', (await namesIn(page, 'zones')).length === 0);
    check('as one step', (await read.undoN(page)) === 1);
  }

  /** The name of an object that 3D never shows. */
  async function typing() {
    const page = await openWith();
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    const before = await objects(page);
    await page.click('#cardName');
    check('a click on the name asks', (await note(page)).includes('Повторите действие'));
    await press(page, 'Delete');
    const isAsked = (await objects(page)) === before && (await page.isVisible('#blockedFix'));
    check('that is no answer about Delete', isAsked, await note(page));
    if (!isAsked) return;
    await page.click('#blockedClose');

    await page.dblclick('#cardName');
    await settle(page);
    check('a double click only asks', !!(await note(page)));
    await page.waitForTimeout(700);
    await page.click('#cardName');
    await settle(page);
    check('the next click goes in', (await read.focus(page)) === 'cardName' && !(await note(page)));
    await page.keyboard.press('End');
    await page.keyboard.type(' новая');
    await page.waitForTimeout(NOTE_MS + 400);
    await page.keyboard.type(' и ещё');
    await settle(page);
    const names = await namesIn(page, 'zones');
    check('typing goes on without questions', same(names, ['Область А новая и ещё']), names);
    check('as one step', (await read.undoN(page)) === 1, await read.undoN(page));
    await page.focus('#treeList');
    await press(page, 'Delete');
    check('a new name is no answer about Delete', (await namesIn(page, 'zones')).length === 1);
    check('it asks', await page.isVisible('#blockedFix'));
    await press(page, 'Delete');
    check('and then deletes', (await namesIn(page, 'zones')).length === 0);
    await press(page, 'Control+z', 'Control+z');
    check('two undos return all', (await objects(page)) === before);
    // the keyboard way in: the first letter asks, the second one writes
    await pick(page, 'Область А');
    await page.focus('#cardName');
    await page.keyboard.press('End');
    await hold(page, 'x');
    check('a held letter only asks', same(await namesIn(page, 'zones'), ['Область А']));
    await release(page, 'x');
    await page.keyboard.type('yz');
    await settle(page);
    const typed = await namesIn(page, 'zones');
    check('the next letters are written', same(typed, ['Область Аyz']), typed);
  }

  /** A held letter stays one wish when Shift is let go before it, and Shift does not hold up the next letter. */
  async function shifted() {
    const page = await openWith();
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await page.focus('#cardName');
    await page.keyboard.down('Shift');
    await hold(page, 'KeyX');
    check('a held capital letter asks', !!(await note(page)));
    await page.keyboard.up('Shift');
    await hold(page, 'KeyX');
    const kept = await namesIn(page, 'zones');
    check('its repeats without Shift write nothing', same(kept, ['Область А']), kept);
    await release(page, 'KeyX');
    await press(page, 'KeyY');
    const [typed] = await namesIn(page, 'zones');
    check('the next letter is written', typed.replace('y', '') === 'Область А', typed);
    check('once', typed.includes('y'), typed);
  }

  /* ---------- the same press on the note and in the list ---------- */

  /** The button of a note deletes, and the note about the locked rest comes into its place with «Снять блокировку». */
  async function noteButton() {
    const page = await openWith();
    await openTree(page);
    for (const kind of ['Области', 'Дороги', 'Значки и места']) await openKind(page, kind);
    await ui.openLayers(page);
    await steps.chooseForLayer(page, 'roadsOn', 'Запретить правку');
    const before = await objects(page);
    const isLocked = async () => {
      await ui.openLayers(page);
      await steps.row(page, 'roadsOn').locator('.layermenu').click();
      const item = page.locator('#menuPopover [role="menuitemcheckbox"]', {
        hasText: 'Запретить правку',
      });
      const isChecked = (await item.getAttribute('aria-checked')) === 'true';
      await page.keyboard.press('Escape');
      return isChecked;
    };
    const ask = async () => {
      await openTree(page);
      await pick(page, 'Руины А');
      await pick(page, 'Область А', 'Control');
      await pick(page, 'Дорога 1', 'Control');
      await setEye(page, false, 'showStruct');
      await openTree(page);
      await page.focus('#treeList');
      await press(page, 'Delete');
      check(
        'the note offers to delete',
        (await page.textContent('#blockedFix')).includes('Удалить'),
      );
    };
    await ask();
    await doubleClick(page, '#blockedFix');
    check('a double click deletes', (await read.undoN(page)) === 1);
    const text = await note(page);
    check('and tells about the locked one', text.includes('заблокировано и пропущено: 1'), text);
    await shot(page, 'note-locked');
    check('without unlocking it', await isLocked());
    await press(page, 'Control+z');
    check('undo returns them', (await objects(page)) === before);

    await setEye(page, true, 'showStruct');
    await ask();
    await page.focus('#blockedFix');
    await hold(page, 'Enter');
    check('a held Enter deletes', (await read.undoN(page)) === 1);
    check('and does not unlock either', (await note(page)).includes('заблокировано и пропущено'));
    await release(page, 'Enter');
    await page.focus('#blockedFix');
    await press(page, 'Enter');
    check('a new Enter does', !(await isLocked()));
  }

  /** A double click that began outside the list does not go to the row that was clicked before. */
  async function outsideClick() {
    const page = await openWith();
    await openTree(page);
    await openKind(page, 'Значки и места');
    await pick(page, 'Руины А');
    await page.waitForTimeout(600);
    const middleOf = async (locator) => {
      const {x, y, width, height} = await locator.boundingBox();
      return [x + width / 2, y + height / 2];
    };
    const clickAs = async (count, place) => {
      await page.mouse.move(...place);
      await page.mouse.down({clickCount: count});
      await page.mouse.up({clickCount: count});
    };
    const camera = await read.camera(page);
    await clickAs(1, await middleOf(page.locator('#structure h2')));
    await clickAs(2, await middleOf(nameOf(page, 'Пик А')));
    await settle(page);
    check('the camera stays', same(await read.camera(page), camera));
    const rows = await selectedRows(page);
    check('so does the selection', same(rows, ['Руины А']), rows);
    await page.waitForTimeout(600);
    await nameOf(page, 'Пик А').dblclick();
    await settle(page);
    check('a whole double click goes there', !same(await read.camera(page), camera));
  }

  /** «Только скрытые» with one object: the list becomes empty under the pointer and under the keys. */
  async function lastRow() {
    const page = await openWith();
    await openTree(page);
    await setEye(page, false, 'zonesOn');
    await openTree(page);
    await page.click('#treeFilterMenu');
    await ui.chooseItem(page, 'Только скрытые');
    await settle(page);
    check('one is listed', same(await listed(page), ['Область А']), await listed(page));
    const camera = await read.camera(page);
    await nameOf(page, 'Область А').dblclick();
    await settle(page);
    check('it has left the list', !(await listed(page)).length);
    check('the double click goes to it', !same(await read.camera(page), camera));
    check('the list keeps the focus', (await read.focus(page)) === 'treeList');
    const there = await read.camera(page);
    await press(page, 'ArrowDown', 'ArrowUp', 'End', 'Home', 'ArrowRight');
    check('arrows do not move the map', same(await read.camera(page), there));
    check('nor leave the list', (await read.focus(page)) === 'treeList');
    await press(page, 'Escape');
    check('Esc brings it back', same(await listed(page), ['Область А']), await listed(page));
  }

  /** Esc with an open question ends it: the same action once more is nothing or a new question. */
  async function escaped() {
    const page = await openWith();
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await hide(page, 'zonesOn');
    const before = await objects(page);
    const isKept = async () => (await objects(page)) === before && (await read.undoN(page)) === 0;
    await press(page, 'Delete');
    check('the first Delete asks', !!(await note(page)));
    await press(page, 'Escape');
    check('Esc takes the note', !(await note(page)));
    await press(page, 'Delete');
    check('the same Delete changes nothing', await isKept(), await selectedRows(page));
    await pick(page, 'Область А');
    await hide(page, 'zonesOn');
    await press(page, 'Delete');
    check('selected again it asks anew', (await isKept()) && !!(await note(page)));
  }

  /** The ring after the look has changed. */
  async function looks() {
    const page = await openWith();
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Значки и места');
    await pick(page, 'Руины А');
    await page.locator('#selectionPane button:visible', {hasText: 'Показать в 3D'}).click();
    for (const theme of ['dark', 'light']) {
      await ui.openSettings(page);
      await page.selectOption('#setMode', theme);
      await page.keyboard.press('Escape');
      await settle(page);
      const mark = await isMarked(page, page, [180, 200]);
      check(`marked in the ${theme} look`, mark.isDrawn, mark);
      await shot(page, `mark-${theme}`);
    }
    check('nothing is changed', (await read.undoN(page)) === 0);
  }

  /** One kind for several: the answer is about the kind that was chosen. */
  async function kinds() {
    const page = await openWith({
      ...OBJECTS,
      zones: [...OBJECTS.zones, {type: 'desert', name: 'Область Б', pts: square(240, 250, 20)}],
    });
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Области');
    await pick(page, 'Область А');
    await pick(page, 'Область Б', 'Control');
    const types = () => page.evaluate(() => window.__kartograf.world().zones.map(({type}) => type));
    const choose = async (type) => {
      await page.selectOption('#sharedType', type);
      await settle(page);
    };
    const old = ['custom', 'desert'];
    await choose('highlands');
    check('the first choice asks', same(await types(), old) && !!(await note(page)));
    await choose('desert');
    check('another kind is another question', same(await types(), old), await types());
    await press(page, 'Delete');
    check('and Delete is a third one', (await types()).length === 2 && !!(await note(page)));
    await choose('highlands');
    check('which does not answer the first', same(await types(), old), await types());
    await choose('highlands');
    check('the same twice changes both', same(await types(), ['highlands', 'highlands']));
    check('in one step', (await read.undoN(page)) === 1);
    await press(page, 'Control+z');
    check('undo returns the kinds', same(await types(), old), await types());
  }

  /** Hidden, never shown, seen and locked objects in one selection. */
  async function mixed() {
    const page = await openWith({...OBJECTS, pois: [...OBJECTS.pois, CAVE]});
    await openScene(page);
    await openTree(page);
    for (const kind of ['Области', 'Дороги', 'Значки и места']) await openKind(page, kind);
    await pick(page, 'Руины А');
    await pick(page, 'Пещера А', 'Control');
    await pick(page, 'Область А', 'Control');
    await pick(page, 'Дорога 1', 'Control');
    await ui.openLayers(page);
    await steps.chooseForLayer(page, 'roadsOn', 'Запретить правку');
    await setEye(page, false, 'showStruct3D');
    await openTree(page);
    const before = await objects(page);
    await press(page, 'Delete');
    const text = await note(page);
    check('the first Delete changes nothing', (await objects(page)) === before);
    check('one was hidden', text.includes('Было скрыто: 1 из 3, «Значки объектов»'), text);
    check('one is never shown', text.includes('не показывается: 1 из 3, «Области»'), text);
    const label = await page.textContent('#blockedFix');
    check('the button counts the locked one', label === 'Удалить: 3, заблокировано 1', label);
    await shot(page, 'mixed-asked');
    await page.click('#blockedFix');
    await settle(page);
    const now = JSON.parse(await objects(page));
    const was = JSON.parse(before);
    const gone = ALL_KINDS.map((list, k) => [list, was[k].length - now[k].length]);
    const lost = gone.filter(([, count]) => count);
    check('three are gone', same(lost, [['pois', 2], ['zones', 1]]), lost); // prettier-ignore
    check('the locked one stays', same(await selectedRows(page), ['Дорога 1']));
    check('in one step', (await read.undoN(page)) === 1);
    await press(page, 'Control+z');
    check('one undo returns them', (await objects(page)) === before);
  }

  /** A note belongs to the active view; beside each other and with the 3D view in its own window. */
  async function apart() {
    const page = await openWith();
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await openTree(page);
    for (const kind of ['Области', 'Значки и места']) await openKind(page, kind);
    const flat = async () => clickPlace(page, 320, 200);
    const sky = async (view) => {
      const {x, y} = await view.locator('#view3d').boundingBox();
      await view.mouse.click(x + 40, y + 50);
      await settle(page);
    };
    const before = await objects(page);
    await sky(page);
    await pick(page, 'Область А');
    await press(page, 'Delete');
    check('3D asks', (await note(page)).startsWith('В этом виде не показывается'));
    await flat();
    check('the map drops the question', !(await note(page)), await note(page));
    await sky(page);
    await press(page, 'Delete');
    check('back in 3D it asks anew', (await objects(page)) === before);

    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(600);
    await sky(other);
    await pick(page, 'Руины А');
    const mark = await isMarked(page, other, [180, 200]);
    check('the window marks the object', mark.isDrawn, mark);
    await shot(other, 'mark-window');
    await pick(page, 'Область А');
    await other.locator('#view3d').focus();
    await other.keyboard.down('Delete');
    await other.keyboard.down('Delete');
    await other.keyboard.up('Delete');
    await settle(page);
    check('a held Delete in the window only asks', (await objects(page)) === before);
    check('with the note in that window', await other.isVisible('#blocked'));
    check('and not in the main one', !(await page.isVisible('#blocked')));
  }

  /** Waits until the camera of 3D has come to where it was sent. */
  const cameraRests = async (page) => {
    const pose = () => page.evaluate(() => JSON.stringify(window.__kartograf.pairState().pose));
    for (let last = '', now = await pose(); now !== last; now = await pose()) {
      last = now;
      await page.waitForTimeout(500);
    }
  };
  /** Standing with «Правка на месте»: a place that no near slope covers has its ring. */
  async function onFoot() {
    // signs all round the walker, so some of each distance are in front whichever way it looks
    const DISTANCES = {'Ближние': 0.4, 'Средние': 4, 'Дальние': 40};
    const pois = Object.entries(DISTANCES).flatMap(([name, distance]) =>
      Array.from({length: 12}, (_, k) => ({
        type: 'ruins',
        name: `${name} ${k + 1}`,
        x: 180 + distance * Math.cos((k * Math.PI) / 6),
        y: 200 + distance * Math.sin((k * Math.PI) / 6),
      })),
    );
    const page = await openWith({...OBJECTS, pois: [...OBJECTS.pois, ...pois]});
    await openScene(page);
    await openTree(page);
    await openKind(page, 'Значки и места');
    await pick(page, 'Руины А');
    await page.locator('#selectionPane button:visible', {hasText: 'Показать в 3D'}).click();
    await cameraRests(page); // the walk begins where the camera looks
    await ui.runCommand(page, 'walk');
    await press(page, 'Enter');
    await page.waitForTimeout(700);
    await press(page, 'e');
    // the part of the view between the panels; the names of the sea stand on its surface, so no hook tells the place
    const clip = {x: 300, y: 200, width: 740, height: 540};
    const look = async () => {
      await page.waitForTimeout(600);
      return (await page.screenshot({clip})).toString('base64');
    };
    const [first, second] = [await look(), await look()];
    const still = await differenceOf(page, [first, second]);
    await pick(page, 'Северное море');
    const changed = await differenceOf(page, [second, await look()]);
    await shot(page, 'mark-on-foot');
    check('the picture stands while nothing is done', still < 0.0002, still);
    check('a selected place gets a ring', changed > 0.0005 && changed < 0.005, changed);
    for (const name of Object.keys(DISTANCES)) {
      await page.fill('#treeFilter', name);
      await settle(page);
      await pick(page, `${name} 1`);
      await pick(page, `${name} 12`, 'Shift');
      const share = await differenceOf(page, [second, await look()]);
      await shot(page, `mark-on-foot-${Object.keys(DISTANCES).indexOf(name)}`);
      check(`${name}: some are ringed`, share > 0.0002, share);
    }
    check('nothing is changed', (await read.undoN(page)) === 0);
  }

  await run({
    ...{rows, filters, held, ruin, cave, town, frame, answers, typing, kinds, mixed, apart},
    ...{shifted, noteButton, outsideClick, lastRow, escaped, looks, onFoot},
  });
})();
