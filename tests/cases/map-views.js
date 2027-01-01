// The 2D map and the 3D view beside each other: one world in both, each with its own tool, selection, unfinished line
// and camera. The first press in the other view only makes it active; a protected view changes nothing. The views stand
// in columns, in rows, floating or in a window of their own, and every presentation remembers its layout.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stateOf = (page) => page.evaluate(() => window.__kartograf.pairState());
  const whenBuilt = async (page) => {
    await page.waitForFunction(() => document.getElementById('load3d').hidden);
    await page.waitForTimeout(400);
  };
  const open = async (options = {}) => {
    const page = await session.open({size: [1200, 700], acceptDownloads: false, ...options});
    page.setDefaultTimeout(8000);
    return page;
  };
  const openPair = async (options) => {
    const page = await open(options);
    await page.click('#vPair');
    await whenBuilt(page);
    return page;
  };
  const boxOf = (page, selector) => page.locator(selector).boundingBox();
  /** A place inside a view, in shares of its size; the floating «Свойства» cover the right half of the 3D view. */
  const at = async (page, selector, x = selector === '#view3d' ? 0.27 : 0.5, y = 0.55) => {
    const box = await boxOf(page, selector);
    return [box.x + box.width * x, box.y + box.height * y];
  };
  const pressAt = async (page, selector, x, y, options) => {
    await page.mouse.click(...(await at(page, selector, x, y)), options);
    await settle(page);
  };
  const choose = async (page, view, label) => {
    await page.click(`[data-pane-bar="${view}"] [data-pane-menu]`);
    await ui.chooseItem(page, label);
    await page.waitForTimeout(250);
  };
  /** A held press with a drag. */
  const dragIn = async (page, selector, {hold = 120, button = 'left', from = []} = {}) => {
    const [x, y] = await at(page, selector, ...from);
    await page.mouse.move(x, y);
    await page.mouse.down({button});
    await page.waitForTimeout(hold);
    await page.mouse.move(x + 25, y + 12, {steps: 4});
    await page.mouse.up({button});
    await settle(page);
  };
  const heightAt = (page, x = 256, y = 256) => read.height(page, x, y);
  const drawLine = async (page, points) => {
    for (const [x, y] of points) await page.mouse.click(...(await read.screenOf(page, x, y)));
    await settle(page);
  };
  const riversOf = (page) => page.evaluate(() => window.__kartograf.riversN());
  const LINE = [
    [230, 230],
    [262, 246],
    [294, 236],
  ];

  await run({
    async split() {
      const page = await openPair();
      let state = await stateOf(page);
      check('«Рядом» opens both views', state.isPair && state.arrangement === 'columns', state);
      const share = async () => +(await page.getAttribute('#paneDivider', 'aria-valuenow'));
      const [x, y] = await at(page, '#paneDivider');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 110, y, {steps: 4});
      await page.mouse.up();
      check('the divider is dragged', (await share()) > 55, await share());
      const edges = await page.evaluate(() =>
        ['view', 'view3d'].map((id) => {
          const canvas = document.getElementById(id);
          const box = canvas.getBoundingClientRect();
          return [canvas.width / canvas.height, box.width / box.height];
        }),
      );
      check(
        'both pictures keep their proportions',
        edges.every(([picture, box]) => Math.abs(picture - box) < 0.02),
        edges,
      );
      await page.focus('#paneDivider');
      const before = await share();
      await page.keyboard.press('ArrowLeft');
      check('an arrow moves the divider', (await share()) < before, [before, await share()]);
      await page.locator('#paneDivider').dblclick();
      check('a double click makes the views equal', (await share()) === 50, await share());
      await choose(page, 'map', 'Разделить на строки');
      await page.reload();
      await ui.whenReady(page);
      await whenBuilt(page);
      state = await stateOf(page);
      check('rows come back after a reload', state.arrangement === 'rows', state.arrangement);
      await page.keyboard.press('1');
      state = await stateOf(page);
      check('«2D» shows one view', !state.isPair && state.space === 'map', state);
      await page.keyboard.press('6');
      check('key 6 opens both again', (await stateOf(page)).isPair, null);
    },

    async states() {
      const page = await openPair();
      await page.keyboard.press('r');
      await page.keyboard.press(']');
      const own = (await read.brush(page)).size;
      await page.mouse.click(...(await at(page, '#view3d')));
      await settle(page);
      let state = await stateOf(page);
      check('3D begins with «Выбор»', state.tools.active === 'select', state.tools);
      await page.keyboard.press('s');
      for (let k = 0; k < 3; k++) await page.keyboard.press(']');
      const other = (await read.brush(page)).size;
      check('each view has its own brush', other === own + 12, [own, other]);
      await page.keyboard.press('1');
      state = await stateOf(page);
      check('2D keeps its tool alone', state.tools.active === 'raise', state.tools);
      check('and its size', (await read.brush(page)).size === own, own);
      await page.keyboard.press('2');
      await whenBuilt(page);
      check('3D keeps its tool alone', (await stateOf(page)).tools.active === 'smooth', null);
      await page.keyboard.press('6');
      await settle(page);
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));

      // one world: a stroke of the 2D map is seen by both
      await pressAt(page, '#view', 0.5, 0.5);
      const before = await heightAt(page);
      const [x, y] = await read.screenOf(page, 256, 256);
      await page.mouse.move(x, y);
      const picture = () => page.locator('#view3d').screenshot();
      const still = await picture();
      await page.mouse.down();
      await page.waitForTimeout(900);
      const during = await picture();
      // read before the release: the erosion after a stroke may lower the place again
      const raised = await heightAt(page);
      await page.mouse.up();
      check('the ground of the map rises', raised > before, [before, raised]);
      check('3D changes before the button is up', !still.equals(during), null);
      check('one step of undo', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      check('undo brings the ground back', (await heightAt(page)) === before, null);
    },

    async drafts() {
      const page = await openPair();
      await ui.runCommand(page, 'river');
      await drawLine(page, LINE);
      const rivers = await riversOf(page);
      await pressAt(page, '#view3d');
      await ui.runCommand(page, 'raise');
      await pressAt(page, '#view3d', 0.3, 0.6);
      const steps = await read.undoN(page);
      check('sculpting beside a line is one step', steps === 1, steps);
      await page.keyboard.press('Control+z');
      await choose(page, 'map', 'Сделать плавающим');
      await page.keyboard.press('2');
      await ui.openSpace(page, 'atlas');
      await page.click('#modesBtn');
      await ui.chooseItem(page, 'Карта');
      await page.keyboard.press('1');
      await settle(page);
      check('the line was never finished', (await riversOf(page)) === rivers, null);
      check('it is still being drawn', await page.isVisible('#lineActions'), null);
      await page.keyboard.press('Enter');
      await settle(page);
      check('Enter finishes it once', (await riversOf(page)) === rivers + 1, null);
      check('with one step', (await read.undoN(page)) === 1, await read.undoN(page));
      const points = await page.evaluate(() => window.__kartograf.world().rivers.at(-1).pts.length);
      check('it has its three points', points >= 3, points);
    },

    async focus() {
      const page = await openPair();
      await page.keyboard.press('r');
      await pressAt(page, '#view3d');
      const before = await heightAt(page);
      await dragIn(page, '#view', {hold: 500});
      let state = await stateOf(page);
      check('a held press only makes the map active', state.space === 'map', state.space);
      check('and draws nothing', (await heightAt(page)) === before, null);
      check('and is no edit', (await read.undoN(page)) === 0, await read.undoN(page));
      await dragIn(page, '#view');
      check('the next press draws', (await read.undoN(page)) === 1, await read.undoN(page));

      const cameras = async () => (await stateOf(page)).places;
      const first = await cameras();
      await page.mouse.move(...(await at(page, '#view3d')));
      await page.mouse.wheel(0, -200);
      await dragIn(page, '#view3d', {button: 'middle'});
      const second = await cameras();
      state = await stateOf(page);
      check('the camera of the other view obeys at once', second.scene.span < first.scene.span, [
        first.scene,
        second.scene,
      ]);
      check('the active view stays', state.space === 'map', state.space);
      check('and its camera too', same(first.map, second.map), null);

      await page.click('#crossEdit');
      await pressAt(page, '#view3d');
      await page.keyboard.press('r');
      await dragIn(page, '#view', {from: [0.45, 0.45]});
      check('across the views the first press draws', (await read.undoN(page)) === 2, null);
    },

    async lock() {
      const page = await openPair();
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      const refused = async (name, act) => {
        await act();
        await settle(page);
        const text = (await page.isVisible('#blocked')) && (await page.textContent('#blockedText'));
        check(`${name}: refused with a reason`, /просмотр/.test(text || ''), text);
        check(`${name}: no edit`, (await read.undoN(page)) === 0, await read.undoN(page));
        if (text) await page.click('#blockedClose');
      };
      await page.keyboard.press('r');
      await refused('a stroke', () => dragIn(page, '#view'));
      await page.keyboard.press('h');
      const place = await ui.placeOf(page, 'Вальден'); // an object without a settlement
      await page.mouse.click(...place);
      await settle(page);
      check('selecting works', await page.isVisible('#cardName'), null);
      await refused('Delete', () => page.keyboard.press('Delete'));
      await refused('a name', async () => {
        await page.focus('#cardName');
        await page.keyboard.type('Я');
        await page.keyboard.press('Escape');
      });
      await ui.runCommand(page, 'materials');
      await refused('a style', () =>
        page.click('#toolBody [data-look][aria-pressed="false"] >> nth=0'),
      );
      const tile = await page.inputValue('#materialTile');
      await refused('a material', async () => {
        await page.focus('#materialTile');
        await page.keyboard.press('ArrowRight');
      });
      check('its slider stays', (await page.inputValue('#materialTile')) === tile, tile);
      await page.keyboard.press('h');
      await page.mouse.click(...place, {button: 'right'});
      const items = await page.locator('#menuPopover [aria-disabled="true"]').allTextContents();
      check('the menu does not delete', items.length > 0, items);
      await page.keyboard.press('Escape');
      const before = (await stateOf(page)).places.map;
      await page.mouse.move(...(await at(page, '#view')));
      await page.mouse.wheel(0, -200);
      await settle(page);
      check('the camera works', (await stateOf(page)).places.map.span < before.span, null);
      await pressAt(page, '#view3d');
      await page.keyboard.press('r');
      await dragIn(page, '#view3d');
      check('the other view edits', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      await page.keyboard.press('1');
      check('a view alone shows its mark', await page.isVisible('[data-view-lock="map"]'), null);
      await page.click('[data-view-lock="map"]');
      check('and is opened by it', same((await stateOf(page)).locked, []), null);
    },

    async floating() {
      const page = await openPair();
      for (const [view, other] of [
        ['scene', 'map'],
        ['map', 'scene'],
      ]) {
        await choose(page, view, 'Сделать плавающим');
        const pane = `[data-view="${view}"].panefloat`;
        const from = await boxOf(page, pane);
        await page.mouse.move(from.x + 70, from.y + 12);
        await page.mouse.down();
        await page.mouse.move(from.x + 190, from.y - 60, {steps: 5});
        await page.mouse.up();
        const moved = await boxOf(page, pane);
        check(`${view}: moved by its bar`, moved.x - from.x > 80, [from, moved]);
        await page.mouse.move(moved.x + moved.width - 6, moved.y + moved.height - 6);
        await page.mouse.down();
        await page.mouse.move(moved.x + moved.width + 60, moved.y + moved.height + 30, {steps: 5});
        await page.mouse.up();
        const wider = await boxOf(page, pane);
        check(`${view}: resized by its corner`, wider.width - moved.width > 40, [moved, wider]);
        const ratio = await page.evaluate(
          (id) => {
            const {width, clientWidth} = document.getElementById(id);
            return width / clientWidth;
          },
          view === 'map' ? 'view' : 'view3d',
        );
        check(`${view}: sharp`, ratio >= 0.7, ratio);
        await shot(page, `map-views-float-${other}`);
      }
      await page.setViewportSize({width: 683, height: 600});
      await page.waitForTimeout(300);
      const pane = await boxOf(page, '.panefloat');
      check('it stays in a narrow window', pane.x >= 0 && pane.x + pane.width <= 684, pane);
      await choose(page, 'map', 'Разделить на колонки');
      check('a narrow window shows rows', (await stateOf(page)).arrangement === 'rows', null);
      await page.setViewportSize({width: 1200, height: 700});
      await page.waitForTimeout(300);
      check('a wide one the columns', (await stateOf(page)).arrangement === 'columns', null);
    },

    async detached() {
      const page = await openPair();
      const openWindow = (view) =>
        Promise.all([
          page.context().waitForEvent('page'),
          choose(page, view, 'Открыть в отдельном окне'),
        ]).then(([other]) => other);
      for (const [view, selector, back] of [
        ['map', '#view', 'button'],
        ['scene', '#view3d', 'window'],
      ]) {
        const other = await openWindow(view);
        await other.waitForTimeout(400);
        check(`${view}: stands in its window`, await other.isVisible(selector), null);
        check(`${view}: and not here`, (await page.locator(selector).count()) === 0, null);
        if ((await stateOf(page)).space === view) {
          await page.mouse.click(400, 400); // the view that has stayed
          await settle(page);
        }
        const steps = await read.undoN(page);
        const [x, y] = await at(other, selector);
        await other.mouse.click(x, y);
        check(
          `${view}: the first click only takes the focus`,
          (await stateOf(page)).space === view,
        );
        await other.keyboard.press('r');
        check(`${view}: keys reach the page`, (await stateOf(page)).tools.active === 'raise', null);
        await other.mouse.click(x, y);
        await other.waitForTimeout(200);
        const after = await read.undoN(page);
        check(`${view}: the second click edits`, after === steps + 1, [steps, after]);
        await other.screenshot({path: `${process.argv[2]}/map-views-window-${view}.png`});
        if (back === 'button') await page.click('#paneBack');
        else await other.close();
        await page.waitForTimeout(400);
        const state = await stateOf(page);
        check(`${view}: comes back by its ${back}`, state.awayView === '', state.awayView);
        check(`${view}: with its tool`, state.tools.active === 'raise', state.tools);
        check(`${view}: shown here again`, await page.isVisible(selector), null);
      }
      await page.evaluate(() => (window.open = () => null));
      await choose(page, 'scene', 'Открыть в отдельном окне');
      check('without a window it floats', (await stateOf(page)).arrangement === 'float', null);
      check('and says so', /плавающим/.test(await page.textContent('#toast')), null);
      await page.evaluate(() => {
        window.open = () => {
          throw new Error('refused');
        };
      });
      await choose(page, 'map', 'Открыть в отдельном окне');
      check('nor with an error', (await stateOf(page)).arrangement === 'float', null);
    },

    async layouts() {
      const page = await openPair({size: [1366, 768]});
      await page.keyboard.press('r');
      await ui.openProps(page);
      await page.click('#props [data-panel-menu]');
      await ui.chooseItem(page, 'Между видами');
      await page.waitForTimeout(250);
      const parent = () => page.evaluate(() => document.getElementById('props').parentElement.id);
      check('«Свойства» stand between the views', (await parent()) === 'sideBetween', null);
      await shot(page, 'map-views-between');
      await choose(page, 'map', 'Разделить на строки');
      check('in rows they go right', (await parent()) === 'sideRight', await parent());
      await choose(page, 'map', 'Разделить на колонки');
      check('and come back', (await parent()) === 'sideBetween', await parent());
      await page.keyboard.press('1');
      await page.click('#props [data-panel-menu]');
      await ui.chooseItem(page, 'Слева');
      await page.keyboard.press('6');
      await whenBuilt(page);
      check('each presentation has its layout', (await parent()) === 'sideBetween', null);
      await page.reload();
      await ui.whenReady(page);
      await page.keyboard.press('1');
      const layout = await page.evaluate(() => window.__kartograf.layout().current.panels.props);
      check('kept over a reload', layout.place === 'left', layout);
    },

    async linked() {
      const page = await openPair();
      await page.click('#linkViews');
      await page.waitForTimeout(200);
      const agree = async (name) => {
        const {map, scene} = (await stateOf(page)).places;
        const away = Math.hypot(map.x - scene.x, map.y - scene.y);
        check(`${name}: one place`, away < 0.002, [map, scene]);
        check(`${name}: one span`, Math.abs(map.span / scene.span - 1) < 0.02, [map, scene]);
      };
      await agree('at once');
      for (const selector of ['#view', '#view3d']) {
        for (let k = 0; k < 5; k++) {
          await page.mouse.move(...(await at(page, selector, 0.4 + k * 0.03, 0.5)));
          await page.mouse.wheel(0, -90);
          await dragIn(page, selector, {hold: 0, button: 'middle'});
        }
        await page.waitForTimeout(100);
        await agree(selector);
      }
      const last = (await stateOf(page)).places;
      await page.click('#linkViews');
      await page.mouse.move(...(await at(page, '#view')));
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
      const free = (await stateOf(page)).places;
      check('unlinked views are independent', same(free.scene, last.scene), null);
    },

    async spaces() {
      const page = await openPair();
      await page.keyboard.press('r');
      const before = await stateOf(page);
      for (const space of ['caves', 'sketch', 'atlas']) {
        await ui.openSpace(page, space);
        await page.waitForTimeout(300);
        check(`${space} opens`, (await stateOf(page)).space === space, null);
        await page.click('#modesBtn');
        await ui.chooseItem(page, 'Карта');
        if (space === 'caves') await page.keyboard.press('6');
        await page.waitForTimeout(300);
        const after = await stateOf(page);
        check(`${space}: both views come back`, after.isPair, after);
        check(`${space}: with the tool`, after.tools.active === before.tools.active, after.tools);
        check(`${space}: with the cameras`, same(after.places.map, before.places.map), [
          before.places,
          after.places,
        ]);
      }
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },
    /** Moving about in the sketch or the diagram is not a move of the map: a fitted and a moved map both come back. */
    async spacesZoom() {
      const page = await openPair();
      const drag = async (selector) => {
        const [x, y] = await at(page, selector);
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, -360);
        await page.mouse.down({button: 'middle'});
        await page.mouse.move(x + 90, y - 40, {steps: 4});
        await page.mouse.up({button: 'middle'});
        await page.waitForTimeout(250);
      };
      const isNear = (a, b) => ['x', 'y', 'span'].every((key) => Math.abs(a[key] - b[key]) < 1e-3);
      const roundTrip = async (name) => {
        const before = (await stateOf(page)).places;
        for (const space of ['sketch', 'atlas']) {
          const surface = space === 'atlas' ? '#atlasCanvas' : '#view';
          await ui.openSpace(page, space);
          await page.waitForTimeout(400);
          const from = await read.camera(page);
          await drag(surface);
          const moved = await read.camera(page);
          check(`${name}, ${space}: its own picture moves`, !same(from, moved), [from, moved]);
          await page.click('#modesBtn');
          await ui.chooseItem(page, 'Карта');
          await page.waitForTimeout(700);
          const {places, isPair} = await stateOf(page);
          check(`${name}, ${space}: the same presentation`, isPair === !!before.scene, isPair);
          for (const id of ['map', 'scene'].filter((view) => before[view]))
            check(`${name}, ${space}: the ${id} is where it was`, isNear(before[id], places[id]), [
              before[id],
              places[id],
            ]);
        }
      };
      await roundTrip('fitted');
      await page.setViewportSize({width: 1100, height: 640});
      await page.waitForTimeout(300);
      const {span} = (await stateOf(page)).places.map;
      check(
        'a map that nobody moved is still fitted into a new pane',
        Math.abs(span - 1.02) < 0.01,
        span,
      );
      await drag('#view');
      await roundTrip('moved');
      await page.click('#linkViews');
      await page.waitForTimeout(300);
      await roundTrip('linked');
      await page.click('#linkViews');
      await page.click('#v2d');
      await page.waitForTimeout(300);
      await roundTrip('2D alone');
    },
    /** At every size the bars of the views are free, the pictures sharp, and a press hits what is under it. */
    async sizes() {
      for (const [width, height, deviceScaleFactor, wanted] of [
        [1920, 1080, 1, 'columns'],
        [1366, 768, 1.25, 'columns'],
        [960, 800, 1, 'columns'],
        [683, 768, 1, 'rows'],
      ]) {
        const page = await openPair({size: [width, height], deviceScaleFactor});
        const {shown, covered, blurred} = await page.evaluate(() => {
          const boxes = ['#paneMap', '#paneScene'].map((id) =>
            document.querySelector(id).getBoundingClientRect(),
          );
          const controls = [...document.querySelectorAll('.panebar button, .panebar b')];
          return {
            shown: Math.abs(boxes[0].top - boxes[1].top) < 2 ? 'columns' : 'rows',
            covered: controls
              .filter((part) => part.checkVisibility())
              .filter((part) => {
                const {left, top, width: w, height: h} = part.getBoundingClientRect();
                return !part.contains(document.elementFromPoint(left + w / 2, top + h / 2));
              })
              .map((part) => part.title || part.textContent),
            blurred: ['view', 'view3d'].filter((id) => {
              const canvas = document.getElementById(id);
              const wantedWidth = canvas.getBoundingClientRect().width * devicePixelRatio;
              return Math.abs(canvas.width - wantedWidth) > 2;
            }),
          };
        });
        check(`${width}: ${wanted}`, shown === wanted, shown);
        check(`${width}: nothing covers the bars`, !covered.length, covered);
        check(`${width}: sharp pictures`, !blurred.length, blurred);
        await pressAt(page, '#view');
        await page.keyboard.press('r');
        const spot = await read.screenOf(page, 256, 256);
        const before = await heightAt(page);
        await page.mouse.click(...spot);
        await settle(page);
        check(`${width}: a press hits its place`, (await heightAt(page)) !== before, spot);
        if (width === 683) {
          await page.setViewportSize({width: 1366, height: 768});
          await settle(page);
          const {arrangement} = await stateOf(page);
          check('columns come back with the room', arrangement === 'columns', arrangement);
        }
        await page.context().close();
      }
    },

    /** Each view keeps its selection; an object deleted from the other view leaves nothing selected. */
    async selection() {
      const page = await openPair();
      const nameOf = async () =>
        (await page.isVisible('#cardName')) ? page.inputValue('#cardName') : '';
      const inScene = async (name) => {
        const place = await page.evaluate((wanted) => {
          const {x, y} = window.__kartograf.world().pois.find((poi) => poi.name === wanted);
          return window.__kartograf.project3D(x, y);
        }, name);
        await page.mouse.click(...place);
        await settle(page);
      };
      await page.mouse.click(...(await ui.placeOf(page, 'Вальден')));
      await settle(page);
      check('selected on the map', (await nameOf()) === 'Вальден', await nameOf());
      await pressAt(page, '#view3d');
      check('3D has nothing selected', (await nameOf()) === '', await nameOf());
      await inScene('Нордхейм');
      check('selected in 3D', (await nameOf()) === 'Нордхейм', await nameOf());
      await page.keyboard.press('1');
      check('the map has its own', (await nameOf()) === 'Вальден', await nameOf());
      await page.keyboard.press('2');
      await whenBuilt(page);
      check('and so has 3D', (await nameOf()) === 'Нордхейм', await nameOf());
      await page.keyboard.press('6');
      await whenBuilt(page);
      await inScene('Вальден');
      await page.keyboard.press('Delete');
      await settle(page);
      check('deleted from 3D', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('1');
      check('nothing slides into its place', (await nameOf()) === '', await nameOf());
    },

    /** A region opens in both views and leaves the line and the selection of the world behind. */
    async regions() {
      const page = await openPair();
      // a copy of the open map stands for a region: nothing is generated here
      await page.evaluate(() => {
        const app = window.__kartograf;
        const world = {...app.world(), sketch: undefined, atlas: undefined};
        const rect = {x: 0, y: 0, size: world.N};
        app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
      });
      const kindOf = () => page.evaluate(() => window.__kartograf.state().kind);
      await ui.runCommand(page, 'river');
      await drawLine(page, LINE);
      await page.keyboard.press('Control+k');
      await page.keyboard.type('Проба');
      await page.keyboard.press('Enter');
      await whenBuilt(page);
      check('the region is open', (await kindOf()) === 'region', await kindOf());
      check('both views show it', (await stateOf(page)).isPair, null);
      check('without the line of the world', !(await page.isVisible('#lineActions')), null);
      await page.mouse.click(...(await ui.placeOf(page, 'Вальден')));
      await page.click('#backWorld');
      await whenBuilt(page);
      check('back in the world', (await kindOf()) === 'world', await kindOf());
      check('nothing of the region is selected', !(await page.isVisible('#cardName')), null);
      check('the line waits with its map', await page.isVisible('#draftGoOn'), null);
      const places = await page.evaluate(() => {
        const {x, y} = window.__kartograf.world().pois[0];
        return [window.__kartograf.screenOf(x, y), window.__kartograf.project3D(x, y)];
      });
      check('both views answer for it', places.flat().every(Number.isFinite), places);
    },

    /** After any control the next key and the next press in either view edit nothing by themselves. */
    async firstPress() {
      const page = await openPair();
      await page.keyboard.press('r');
      const drag = async (selector, dx) => {
        const box = await page.locator(selector).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, {steps: 4});
        await page.mouse.up();
      };
      const ways = {
        'a menu': async () => {
          await page.click('[data-menu="file"]');
          await page.keyboard.press('Escape');
        },
        'a command': () => page.click('#toolList [data-command="raise"]'),
        'a slider': () => page.click('#bSize'),
        'a panel': () => drag('#toolTitle', -30),
        'the divider': () => drag('#paneDivider', 20),
        'a dialog': async () => {
          await page.keyboard.press('F1');
          await page.keyboard.press('Escape');
        },
        'the menu of a view': async () => {
          await page.click('[data-pane-bar="map"] [data-pane-menu]');
          await page.keyboard.press('Escape');
        },
        'another window': () =>
          page.evaluate(() => {
            window.dispatchEvent(new Event('blur'));
            window.dispatchEvent(new Event('focus'));
          }),
      };
      for (const [name, act] of Object.entries(ways)) {
        await act();
        for (const key of ['Space', 'Enter', 'Delete']) await page.keyboard.press(key);
        await page.keyboard.press('Escape'); // what Enter may have opened
        await settle(page);
        const byKeys = await read.undoN(page);
        check(`${name}: keys edit nothing`, byKeys === 0, byKeys);
        if ((await stateOf(page)).tools.active !== 'raise') await page.keyboard.press('r');
        await page.mouse.click(...(await at(page, '#view3d')));
        await settle(page);
        const {space} = await stateOf(page);
        const byPress = await read.undoN(page);
        check(`${name}: a press beside only moves the focus`, space === 'scene' && !byPress, [
          space,
          byPress,
        ]);
        await page.mouse.click(...(await at(page, '#view')));
        await settle(page);
        check(`${name}: and back`, (await read.undoN(page)) === 0, await read.undoN(page));
      }
    },
  });
})();
