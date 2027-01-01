// Layers: what each of the two views shows, the list with its eyes, isolation, what a tool uncovers, and the link of the
// views. Nothing here changes the map: no step of undo appears and the project does not become unsaved.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {structureSteps, differenceOf, putObjects, OBJECTS} = require('../structure-steps');
const {markOf, reload} = require('../saving-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, eye, row, isOn, chooseForLayer, showEmptyRows} = steps;
  const {hiddenNote, aloneNote, lookAt, lookAtScene} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const openPair = async (page) => {
    await page.click('#vPair');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await settle(page);
  };
  /** Hiding belongs to one view and is no edit. */
  async function views() {
    const page = await open();
    await openPair(page);
    await ui.openLayers(page);
    await page.waitForTimeout(400);
    const [mark, steps] = [await markOf(page), await read.undoN(page)];
    const place = await page.evaluate(() => {
      const {x, y} = window.__kartograf.world().pois.find(({name}) => name === 'Астера');
      return [x, y];
    });
    const shown = await lookAt(page, ...place);
    const inScene = await lookAtScene(page, ...place);
    const sceneChange = async () =>
      differenceOf(page, [inScene, await lookAtScene(page, ...place)]);
    check('both eyes are open', await isOn(page, 'showStruct'));
    await eye(page, 'showStruct').click();
    await settle(page);
    check('the mark leaves the 2D map', (await lookAt(page, ...place)) !== shown);
    const still = await sceneChange();
    check('and stays in 3D', still < 0.03, still);
    check(
      'only the 2D map says it',
      (await hiddenNote(page)) === 'Скрыто · 1' && !(await hiddenNote(page, 'scene')),
      [await hiddenNote(page), await hiddenNote(page, 'scene')],
    );
    await shot(page, 'layers-pair-2d-hidden');
    await eye(page, 'showStruct').click();
    await eye(page, 'showStruct3D').click();
    await settle(page);
    check('the 2D map is as before', (await lookAt(page, ...place)) === shown);
    const gone = await sceneChange();
    check('the marks leave 3D', gone > 0.08, gone);
    check('the note moves over', !(await hiddenNote(page)) && !!(await hiddenNote(page, 'scene')));
    check('no step of undo', (await read.undoN(page)) === steps, steps);
    check('the project is not changed', same(await markOf(page), mark), mark);
  }

  /** Layers without objects are out of the list until they matter; a choice of the person is kept. */
  async function emptyRows() {
    const page = await open();
    const [EMPTY, isShown] = [
      ['zonesOn', 'vegOn', 'plotsOn', 'cliffsOn', 'canyonsOn'],
      (id) => row(page, id).isVisible(),
    ];
    const shownOf = async (ids) => {
      const shown = [];
      for (const id of ids) if (await isShown(id)) shown.push(id);
      return shown;
    };
    await ui.openLayers(page);
    check('empty layers are out of the list', same(await shownOf(EMPTY), []), await shownOf(EMPTY));
    check('the others stand in it', (await isShown('showStruct')) && (await isShown('namesOn')));
    await shot(page, 'layers-first');

    await ui.pickTool(page, 'zone');
    await settle(page);
    check('a tool alone brings no row', !(await isShown('zonesOn')));
    await ui.pickTool(page, 'select');
    await showEmptyRows(page);
    check('the toggle brings them', same(await shownOf(EMPTY), EMPTY), await shownOf(EMPTY));
    await eye(page, 'zonesOn').click();
    await chooseForLayer(page, 'vegOn', 'Запретить правку');
    await chooseForLayer(page, 'plotsOn', 'Запретить выбор');
    await showEmptyRows(page, false);
    const kept = await shownOf(EMPTY);
    check('hidden and locked ones stay', same(kept, ['zonesOn', 'vegOn', 'plotsOn']), kept);
    await shot(page, 'layers-empty-kept');
    const about = await row(page, 'showStruct').locator('.layerpick').getAttribute('title');
    check('the lock of selection names the map', about.includes('на карте'), about);
    await ui.pickTool(page, 'zone');
    await settle(page);
    const isMarked = await row(page, 'zonesOn').locator('.layermark').isVisible();
    check('a row says that a tool shows it', isMarked);
    await ui.pickTool(page, 'select');
    await eye(page, 'zonesOn').click();
    await chooseForLayer(page, 'vegOn', 'Запретить правку');
    await chooseForLayer(page, 'plotsOn', 'Запретить выбор');
    await row(page, 'showStruct').locator('.layername').click();
    check('as at the beginning they go', same(await shownOf(EMPTY), []), await shownOf(EMPTY));

    await showEmptyRows(page);
    await chooseForLayer(page, 'cliffsOn', 'Показать только этот слой');
    await showEmptyRows(page, false);
    check('an isolated one stays', same(await shownOf(EMPTY), ['cliffsOn']), await shownOf(EMPTY));
    await page.click('#mapNotes .alonenote button');
    await settle(page);
    check('and goes with the isolation', same(await shownOf(EMPTY), []), await shownOf(EMPTY));

    // what the browser remembers
    const storedAs = async (value) => {
      const other = await open({stored: {layerList: JSON.stringify(value)}});
      await ui.openLayers(other);
      const isThere = await row(other, 'zonesOn').isVisible();
      await other.context().close();
      return isThere;
    };
    check('a chosen «show» is kept', await storedAs({hidesEmpty: false}));
    check('a chosen «hide» is kept', !(await storedAs({hidesEmpty: true})));
    check('anything else is no choice', !(await storedAs({hidesEmpty: 'no'})));
  }

  /** A saved view shows its own layers; the link of the two views says which ones differ now. */
  async function savedView() {
    const page = await open();
    await openPair(page);
    await page.locator('[data-pane-bar="map"] b').click();
    await ui.openLayers(page);
    await eye(page, 'waterOn').click();
    await ui.runCommand(page, 'camera');
    await page.click('#menuPopover [data-command="savedViews"]');
    await page.fill('#viewsName', 'Без воды');
    await page.press('#viewsName', 'Enter');
    await settle(page);
    await ui.openLayers(page);
    await eye(page, 'waterOn').click();
    await page.click('#layerLink');
    await settle(page);
    check(
      'the views are linked',
      (await page.getAttribute('#layerLink', 'aria-pressed')) === 'true',
    );
    const isApart = (id) => row(page, id).evaluate((one) => one.classList.contains('apart'));
    check('the water too', !(await isApart('waterOn')));
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Без воды');
    await page.keyboard.press('Enter');
    await settle(page);
    check('the view hides the water', !(await isOn(page, 'waterOn')));
    check('3D keeps it', await isOn(page, 'v3Water'));
    check('the row says that they differ', await isApart('waterOn'));
    check('the others stay linked', !(await isApart('showStruct')));
    const text = await page.textContent('#toast');
    check('the page tells it', text.includes('Реки и озёра'), text);
    await eye(page, 'showStruct').click();
    check('a linked eye works for both', !(await isOn(page, 'showStruct3D')));
  }

  /** Every way to work with the rows. */
  async function list() {
    const page = await open();
    await ui.openLayers(page);
    await showEmptyRows(page);
    const names = await page.locator('.layerrow:not([hidden]) .layername').allTextContents();
    const wanted =
      'Отдельные места,Природные места,Застройка,Дороги,Участки,Реки и озёра,Области,Зоны растительности,Обрывы,Каньоны,Рамки регионов,Знаки,Названия';
    const missing = wanted.split(',').filter((name) => !names.includes(name));
    check('every kind has a layer', !missing.length, missing);

    // the pointer goes down along three eyes
    const box = async (id) => {
      const {x, y, width, height} = await eye(page, id).boundingBox();
      return [x + width / 2, y + height / 2];
    };
    await page.mouse.move(...(await box('showStruct')));
    await page.mouse.down();
    await page.mouse.move(...(await box('natureOn')), {steps: 4});
    await page.mouse.move(...(await box('townsOn')), {steps: 4});
    await page.mouse.up();
    await settle(page);
    const swept = await Promise.all(
      ['showStruct', 'natureOn', 'townsOn', 'roadsOn'].map((id) => isOn(page, id)),
    );
    check('a sweep closes three eyes', same(swept, [false, false, false, true]), swept);
    await page.mouse.move(...(await box('townsOn')));
    await page.mouse.down();
    await page.mouse.move(...(await box('showStruct')), {steps: 6});
    await page.mouse.up();
    check('and opens them', (await isOn(page, 'showStruct')) && (await isOn(page, 'townsOn')));

    await chooseForLayer(page, 'waterOn', 'Скрыть');
    check('the menu hides', !(await isOn(page, 'waterOn')));
    await row(page, 'waterOn').locator('.layername').click();
    await page.keyboard.press(' ');
    check('Space shows', await isOn(page, 'waterOn'));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(' ');
    check('the arrow goes to the next row', !(await isOn(page, 'zonesOn')));
    await page.keyboard.press('Home');
    const first = await page.evaluate(() => document.activeElement.dataset.layer);
    check('Home goes to the first row', first === 'showStruct', first);

    await row(page, 'roadsOn').locator('.layername').click();
    await row(page, 'waterOn')
      .locator('.layername')
      .click({modifiers: ['Shift']});
    await row(page, 'plotsOn')
      .locator('.layername')
      .click({modifiers: ['Control']});
    const picked = await page.$$eval('.layerrow[aria-selected="true"]', (rows) =>
      rows.map((one) => one.dataset.layer),
    );
    check('Shift and Ctrl choose rows', same(picked, ['roadsOn', 'waterOn']), picked);
    await eye(page, 'roadsOn').click();
    check('an eye works for all of them', !(await isOn(page, 'waterOn')));
    await page.keyboard.press('Shift+H');
    await settle(page);
    check('Shift+H shows everything', (await isOn(page, 'waterOn')) && !(await hiddenNote(page)));

    const before = await read.camera(page);
    await row(page, 'townsOn').locator('.layericon').dblclick();
    await settle(page);
    const after = await read.camera(page);
    check('a double click goes to the content', after.zoom !== before.zoom, [before, after]);

    check('the numbers are shown', await row(page, 'roadsOn').locator('.layercount').isVisible());
    await page.click('#layerListMenu');
    await ui.chooseItem(page, 'Количество');
    check('a column goes', !(await row(page, 'roadsOn').locator('.layercount').isVisible()));
    await page.click('#layerListMenu');
    await ui.chooseItem(page, 'Замок выбора');
    check('another comes', await row(page, 'roadsOn').locator('.layerpick').isVisible());
    await page.click('#layerListMenu');
    await ui.chooseItem(page, 'Скрывать пустые слои');
    check('empty layers go', !(await row(page, 'roadsOn').isVisible()));
    await shot(page, 'layers-list');
  }

  /** Isolation inside isolation gives back exactly what was there. */
  async function isolate() {
    const page = await open();
    await ui.openLayers(page);
    await showEmptyRows(page);
    const ids = ['showStruct', 'natureOn', 'townsOn', 'waterOn', 'zonesOn', 'vegOn', 'namesOn'];
    const states = async () => {
      const shown = [];
      for (const id of ids) if (await isOn(page, id)) shown.push(id);
      return shown;
    };
    await eye(page, 'zonesOn').click();
    await eye(page, 'vegOn').click();
    const before = await states();
    await eye(page, 'waterOn').click({modifiers: ['Alt']});
    check('one layer is left', same(await states(), ['waterOn']), await states());
    await chooseForLayer(page, 'townsOn', 'Показать только этот слой');
    check('another one inside it', same(await states(), ['townsOn']), await states());
    const note = await aloneNote(page);
    check('the note says how deep it is', note.includes('Застройка') && /2$/.test(note), note);
    await shot(page, 'layers-isolated');
    await page.click('#mapNotes .alonenote button');
    check('one level back', same(await states(), ['waterOn']), await states());
    await page.click('#mapNotes .alonenote button');
    check('everything is back', same(await states(), before), await states());
    check('no note is left', !(await aloneNote(page)) && (await hiddenNote(page)) !== '');

    // what is changed on purpose meanwhile keeps its new value
    await eye(page, 'waterOn').click({modifiers: ['Alt']});
    await eye(page, 'zonesOn').click();
    await page.keyboard.press('Escape');
    await page.click('#mapNotes .alonenote button');
    check('a choice of the person stays', await isOn(page, 'zonesOn'));
    check('the hidden one stays hidden', !(await isOn(page, 'vegOn')));
  }

  /** A tool shows the layer it works in and hides it again. */
  async function reveal() {
    const page = await open();
    await putObjects(page, OBJECTS);
    await ui.openLayers(page);
    await eye(page, 'zonesOn').click();
    await eye(page, 'waterOn').click();
    check('two are hidden', (await hiddenNote(page)) === 'Скрыто · 2', await hiddenNote(page));
    const border = [215, 300];
    const hidden = await lookAt(page, ...border);
    const isMarked = (id) => row(page, id).locator('.layermark').isVisible();

    await ui.pickTool(page, 'zone');
    await settle(page);
    check('the row says why it is seen', await isMarked('zonesOn'));
    check('its eye stays closed', !(await isOn(page, 'zonesOn')));
    check('the layer is seen', (await lookAt(page, ...border)) !== hidden);
    check('one is still hidden', (await hiddenNote(page)) === 'Скрыто · 1', await hiddenNote(page));
    await shot(page, 'layers-revealed');
    await ui.pickTool(page, 'road');
    check('another tool puts it away', !(await isMarked('zonesOn')));
    await ui.pickTool(page, 'zone');
    await page.keyboard.press('Escape');
    check('Esc puts it away', (await read.tool(page)) === 'select' && !(await isMarked('zonesOn')));
    check('the map is as before', (await lookAt(page, ...border)) === hidden);

    await page.click('#mapNotes .hiddennote');
    await ui.chooseItem(page, 'Показать «Области»');
    check('the note gives one back', (await hiddenNote(page)) === 'Скрыто · 1');
    await page.click('#mapNotes .hiddennote');
    await ui.chooseItem(page, 'Показать все');
    check('and then all', !(await hiddenNote(page)) && (await isOn(page, 'waterOn')));
  }

  /** One choice for both views, asked about when they differ. */
  async function link() {
    const page = await open();
    await openPair(page);
    await ui.openLayers(page);
    await showEmptyRows(page);
    await eye(page, 'townsOn').click();
    await page.click('#layerLink');
    check('the page asks which view is right', await page.isVisible('#layerLinkModal'));
    await shot(page, 'layers-link');
    await page.keyboard.press('Escape');
    check('Esc links nothing', (await page.getAttribute('#layerLink', 'aria-pressed')) === 'false');
    await page.click('#layerLink');
    await page.click('#layerLinkMap');
    await settle(page);
    check('3D follows 2D', !(await isOn(page, 'townsOn3D')));
    await eye(page, 'showStruct3D').click();
    check('one eye works for both', !(await isOn(page, 'showStruct')));
    await chooseForLayer(page, 'showStruct', 'Не связывать с другим видом');
    await eye(page, 'showStruct').click();
    const [flat, scene] = [await isOn(page, 'showStruct'), await isOn(page, 'showStruct3D')];
    check('a layer can stay apart', flat && !scene, [flat, scene]);
    await shot(page, 'layers-linked');

    // each view has a tool of its own in hand, and the uncovered layer lasts as long as that tool
    const isMarked = () => row(page, 'zonesOn').locator('.layermark').isVisible();
    await eye(page, 'zonesOn').click();
    await ui.pickTool(page, 'zone');
    await settle(page);
    check('a tool uncovers its layer', await isMarked());
    await page.locator('[data-pane-bar="scene"] b').click();
    await settle(page);
    check('beside the 3D view the map keeps its tool', await isMarked());
    await page.click('#v3d');
    await page.click('#v2d');
    await ui.openLayers(page); // the map alone has panels of its own
    await settle(page);
    check('and after 3D alone', (await read.tool(page)) === 'zone' && (await isMarked()));
    await page.keyboard.press('h');
    await settle(page);
    check('without the tool it is hidden', !(await isMarked()) && !(await isOn(page, 'zonesOn')));
  }

  /** A view in its own window hides, isolates and gives back like at home. */
  async function detached() {
    const page = await open();
    await openPair(page);
    await ui.openLayers(page);
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    const note = other.locator('#sceneNotes .hiddennote');
    await eye(page, 'showStruct3D').click();
    await settle(page);
    check('the window says that a layer is hidden', await note.isVisible());
    check('and the map does not', !(await hiddenNote(page)));
    check('its layer stays on the map', await isOn(page, 'showStruct'));
    await eye(page, 'waterOn3D')
      .or(eye(page, 'v3Water'))
      .click({modifiers: ['Alt']});
    const alone = other.locator('#sceneNotes .alonenote');
    check('isolation is told there', await alone.isVisible());
    check('and works there only', await isOn(page, 'townsOn'));
    await shot(other, 'layers-window');
    await alone.locator('button').click();
    check('its button gives the layers back', await isOn(page, 'townsOn3D'));
    check('the hidden one stays hidden', !(await isOn(page, 'showStruct3D')));
    await note.click();
    await other.locator('#menuPopover >> text="Показать все"').click();
    check('its menu shows all', await isOn(page, 'showStruct3D'));
    check('no step of undo', (await read.undoN(page)) === 0);
    await other.close();
    await page.waitForTimeout(400);
    check('the view comes home as it was', await page.isVisible('#view3d'));
  }

  /** The columns go to other places and take other widths, with the mouse and with the keys; a browser keeps it. */
  async function columns() {
    const page = await open();
    await ui.openLayers(page);
    const heads = () =>
      page.$$eval('#layerColumns .columnhead:not([hidden])', (all) =>
        all
          .map((one) => ({id: one.dataset.column, box: one.getBoundingClientRect()}))
          .sort((a, b) => a.box.left - b.box.left)
          .map(({id, box}) => ({id, left: box.left, right: box.right, y: box.top + 12})),
      );
    const order = async () => (await heads()).map(({id}) => id);
    /** Where the parts of one row stand: they have to follow the heads. */
    const inRow = (id) =>
      row(page, 'showStruct').evaluate(
        (one, name) => one.querySelector(name).getBoundingClientRect().left,
        {count: '.layercount', eyes: '.eyecell', lock: '.layerlock'}[id],
      );
    check('three columns at first', same(await order(), ['count', 'eyes', 'lock']), await order());
    const drag = async ([x, y], to) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move((x + to) / 2, y, {steps: 3});
      await page.mouse.move(to, y, {steps: 3});
      await page.mouse.up();
      await settle(page);
    };
    const [count, , lock] = await heads();
    await drag([(count.left + count.right) / 2 + 3, count.y], lock.right + 6);
    check(
      'a dragged head goes to the end',
      same(await order(), ['eyes', 'lock', 'count']),
      await order(),
    );
    check('the rows follow', (await inRow('count')) > (await inRow('lock')));
    check('no menu opens', !(await page.isVisible('#menuPopover')));
    const wide = (await heads()).at(-1);
    await drag([wide.left - 1, wide.y], wide.left - 25);
    const wider = (await heads()).at(-1);
    const growth = wider.right - wider.left - (wide.right - wide.left);
    check('its edge makes it wider', Math.abs(growth - 24) < 3, growth);
    await page.focus('#layerColumns [data-column="eyes"]');
    for (const key of ['ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
    await settle(page);
    await ui.chooseItem(page, 'Левее');
    await settle(page);
    check('the menu moves it too', same(await order(), ['eyes', 'count', 'lock']), await order());
    const focus = await page.evaluate(() => document.activeElement.dataset.column);
    check('the focus stays on the column', focus === 'count', focus);
    await shot(page, 'layers-columns');
    await reload(page);
    await ui.openLayers(page);
    await settle(page);
    check(
      'a reload keeps the order',
      same(await order(), ['eyes', 'count', 'lock']),
      await order(),
    );
    await page.click('#layerListMenu');
    await ui.chooseItem(page, 'Вернуть обычные столбцы');
    await settle(page);
    check('and it can be put back', same(await order(), ['count', 'eyes', 'lock']), await order());
  }

  /** Both lists in one panel: what is selected in one of them is marked in the other. */
  async function together() {
    const page = await open();
    await putObjects(page, OBJECTS);
    await ui.openLayers(page);
    check('one list at first', !(await page.isVisible('#objects')));
    await page.click('#togetherBtn');
    await settle(page);
    check('both lists', (await page.isVisible('#mapOpts')) && (await page.isVisible('#objects')));
    const holding = () =>
      page.$$eval('#mapOpts .layerrow.holds', (rows) => rows.map((one) => one.dataset.layer));
    await steps.openKind(page, 'Области');
    await steps.treeRow(page, 'Область А').locator('.treename').click();
    await settle(page);
    check('the layer of the object is marked', same(await holding(), ['zonesOn']), await holding());
    await chooseForLayer(page, 'cliffsOn', 'Выделить объекты слоя: 1');
    check('a layer selects its objects', same(await holding(), ['cliffsOn']), await holding());
    check('the list of objects shows it', (await steps.selectedRows(page)).length === 1);
    await shot(page, 'layers-together');
    await page.click('#areasTab');
    await settle(page);
    check('«Области» stands alone', !(await page.isVisible('#mapOpts')) && !(await page.isVisible('#objects'))); // prettier-ignore
    await page.click('#objectsTab');
    await settle(page);
    check(
      'and both come back',
      (await page.isVisible('#mapOpts')) && (await page.isVisible('#objects')),
    );
    await page.click('#togetherBtn');
    await settle(page);
    check(
      'then one again',
      (await page.isVisible('#objects')) && !(await page.isVisible('#mapOpts')),
    );
    check('no step', (await read.undoN(page)) === 0);
  }

  await run({
    views,
    emptyRows,
    savedView,
    list,
    isolate,
    reveal,
    link,
    detached,
    columns,
    together,
  });
})();
