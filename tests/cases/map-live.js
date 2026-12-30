// What two views, two windows and a walk make difficult: a stroke is seen in the other view before the button goes up,
// a key that is let go in another window is not held any more, and nothing is taken away without a question.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stateOf = (page) => page.evaluate(() => window.__kartograf.pairState());
  const walkOf = (page) =>
    page.evaluate(() => {
      const {isOn, x, y} = window.__kartograf.walk();
      return {isOn, x, y};
    });
  const open = async (options = {}) => {
    const page = await session.open({size: [1200, 700], acceptDownloads: false, ...options});
    page.setDefaultTimeout(8000);
    return page;
  };
  const whenBuilt = async (page) => {
    await page.waitForFunction(() => document.getElementById('load3d').hidden);
    await page.waitForTimeout(400);
  };
  const openPair = async (options) => {
    const page = await open(options);
    await page.click('#vPair');
    await whenBuilt(page);
    return page;
  };
  const middleOf = async (page, selector, x = 0.5, y = 0.55) => {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width * x, box.y + box.height * y];
  };
  const press = async (page, place, options) => {
    await page.mouse.click(...place, options);
    await settle(page);
  };
  const chooseCamera = async (page, id) => {
    await ui.runCommand(page, 'camera');
    await page.click(`#menuPopover [data-command="${id}"]`);
    await settle(page);
  };
  const detach = async (page, view) => {
    await page.click(`[data-pane-bar="${view}"] [data-pane-menu]`);
    const [other] = await Promise.all([
      page.context().waitForEvent('page'),
      ui.chooseItem(page, 'Открыть в отдельном окне'),
    ]);
    await other.waitForTimeout(500);
    return other;
  };
  const inScene = (page, x, y) =>
    page.evaluate((at) => window.__kartograf.project3D(...at), [x, y]);
  /** Mean colour of a small square of the page. */
  const colourAt = async (page, [x, y]) => {
    const clip = {x: Math.round(x) - 3, y: Math.round(y) - 3, width: 6, height: 6};
    const picture = (await page.screenshot({clip})).toString('base64');
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, picture);
  };
  const difference = (a, b) => Math.max(...a.map((value, k) => Math.abs(value - b[k])));
  const takeBiome = async (page, id) => {
    await ui.runCommand(page, 'biome');
    await ui.chooseTarget(page, 'data-bio', String(id));
    await ui.setSlider(page, 'bSize', 40);
    await ui.closeProps(page); // it covers the middle of the 3D view
    await settle(page);
  };
  const DESERT = 8;
  const SPOT = [256, 256];
  const PLAIN = [205, 375]; // green, and no label stands over it in 3D

  await run({
    /** A biome painted on the map is seen in 3D, and one painted in 3D on the map, while the button is down. */
    async biomeFromMap() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view', 0.5, 0.95));
      await takeBiome(page, DESERT);
      const steps = await read.undoN(page);
      const spot3D = await inScene(page, ...PLAIN);
      const pose = (await stateOf(page)).places.scene;
      const before = await colourAt(page, spot3D);
      const from = await read.screenOf(page, ...PLAIN);
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(from[0] + 6, from[1] + 4, {steps: 3});
      await page.waitForTimeout(900);
      const during = await colourAt(page, spot3D);
      await shot(page, 'map-live-biome-held');
      check('3D shows the biome before the release', difference(before, during) > 12, [
        before,
        during,
      ]);
      check('its camera stands', same((await stateOf(page)).places.scene, pose), null);
      await page.mouse.up();
      await page.waitForTimeout(2500);
      const after = await colourAt(page, spot3D);
      await shot(page, 'map-live-biome-released');
      check('the finished edit looks the same', difference(during, after) < 14, [during, after]);
      check('one step of undo', (await read.undoN(page)) === steps + 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(2500);
      const undone = await colourAt(page, spot3D);
      check('undo brings the colour back', difference(before, undone) < 4, [before, undone]);
    },

    async biomeFromScene() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view3d', 0.27, 0.9));
      await takeBiome(page, DESERT);
      const steps = await read.undoN(page);
      const flat = await read.screenOf(page, ...PLAIN);
      const spot3D = await inScene(page, ...PLAIN);
      const camera = await read.camera(page);
      const before = [await colourAt(page, flat), await colourAt(page, spot3D)];
      await page.mouse.move(...spot3D);
      await page.mouse.down();
      await page.mouse.move(spot3D[0] + 5, spot3D[1] + 3, {steps: 3});
      await page.waitForTimeout(900);
      const during = [await colourAt(page, flat), await colourAt(page, spot3D)];
      await shot(page, 'map-live-biome-held-scene');
      check('the map shows it before the release', difference(before[0], during[0]) > 12, [
        before[0],
        during[0],
      ]);
      check('and 3D itself too', difference(before[1], during[1]) > 12, [before[1], during[1]]);
      check('the camera of the map stands', same(await read.camera(page), camera), null);
      await page.mouse.up();
      await page.waitForTimeout(300);
      check('one step of undo', (await read.undoN(page)) === steps + 1, await read.undoN(page));
    },

    /** The heights of a stroke in 3D are drawn on the map before the release. */
    async heightFromScene() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view3d', 0.27, 0.9));
      await ui.runCommand(page, 'raise');
      await ui.closeProps(page);
      await settle(page);
      const flat = await page.locator('#view').boundingBox();
      const clip = {x: flat.x, y: flat.y, width: flat.width, height: flat.height};
      const spot3D = await inScene(page, ...SPOT);
      await page.mouse.move(...spot3D);
      await page.waitForTimeout(300);
      const still = await page.screenshot({clip});
      const height = await read.height(page, ...SPOT);
      await page.mouse.down();
      await page.waitForTimeout(700);
      const held = await page.screenshot({clip});
      const raised = await read.height(page, ...SPOT);
      await page.keyboard.down('Alt');
      await page.waitForTimeout(900);
      const lowered = await read.height(page, ...SPOT);
      await page.keyboard.up('Alt');
      await page.waitForTimeout(500);
      const again = await read.height(page, ...SPOT);
      await page.mouse.up();
      await settle(page);
      check('the ground rises', raised > height, [height, raised]);
      check('the map is drawn anew before the release', !still.equals(held), null);
      check('Alt turns the brush round in 3D', lowered < raised, [raised, lowered]);
      check('and back when it goes up', again > lowered, [lowered, again]);
      check('all in one step', (await read.undoN(page)) === 1, await read.undoN(page));
    },

    /** The keys of the saved views belong to the document: a view for looking keeps them, also from the settings. */
    async lockedKeys() {
      const page = await openPair();
      await chooseCamera(page, 'savedViews');
      await page.fill('#viewsName', 'Бухта');
      await page.keyboard.press('Enter');
      const row = '#setKeys [data-key^="savedView:"]';
      const river = '#setKeys [data-key="river"]';
      const keyOf = (selector) => page.textContent(`${selector} .keybutton`);
      const give = async (selector, combo) => {
        await page.click(`${selector} .keybutton`);
        await page.keyboard.press(combo);
        await page.waitForTimeout(150);
      };
      const noteOf = async () =>
        (await page.isVisible('#keyNote')) ? page.textContent('#keyNote') : '';
      const stored = () => page.evaluate(() => localStorage.getItem('kartograf.keys'));
      await ui.openSettings(page, 'setKeys');
      const usual = await keyOf(river);
      await give(row, 'Alt+Shift+Y');
      check('without the lock it gets a key', (await keyOf(row)) === 'Alt+Shift+Y', null);
      await give(river, 'Alt+Shift+Y');
      check('its key is asked for', await page.isVisible('#askModal'), null);
      await page.click('#askCancel');
      await settle(page);
      check('a refusal changes nothing', (await keyOf(row)) === 'Alt+Shift+Y', null);
      check('for neither', (await keyOf(river)) === usual, await keyOf(river));
      // a river with a key of its own, and a saved view that has the usual one: the reset would take it
      await give(river, 'Alt+Shift+U');
      await give(row, usual);
      check('the usual key of a river is free now', (await keyOf(row)) === usual, null);
      await page.keyboard.press('Escape');
      await page.click(`[data-pane-bar="${(await stateOf(page)).space}"] [data-pane-lock]`);
      await ui.openSettings(page, 'setKeys');
      const before = [await keyOf(row), await keyOf(river), await stored()];
      const isRefused = async (name) => {
        check(`${name}: says why`, /только для просмотра/.test(await noteOf()), await noteOf());
        const isSeen = await page.evaluate(() => {
          const {left, top, width, height} = document
            .getElementById('keyNote')
            .getBoundingClientRect();
          const seen = document.elementFromPoint(left + width / 2, top + height / 2);
          return seen?.id === 'keyNote';
        });
        check(`${name}: where it is seen`, isSeen, null);
        check(`${name}: no question`, !(await page.isVisible('#askModal')), null);
        const now = [await keyOf(row), await keyOf(river), await stored()];
        check(`${name}: nothing has changed`, same(now, before), [before, now]);
      };
      await page.click(`${row} .keybutton`);
      await isRefused('a new key');
      check('it does not even wait for one', !(await page.isVisible('.capturing')), null);
      await give(river, usual);
      await isRefused('taking its key');
      await shot(page, 'map-live-locked-keys');
      await page.click(`${river} [data-reset]`);
      await settle(page);
      await isRefused('a reset that takes its key');
      await page.click('#keysReset');
      await settle(page);
      check('the reset of all leaves the view its key', (await keyOf(row)) === usual, null);
      check('and gives the river its own', (await keyOf(river)) === usual, await keyOf(river));
      await page.keyboard.press('Escape');
      await page.click(`[data-pane-bar="${(await stateOf(page)).space}"] [data-pane-lock]`);
      await ui.openSettings(page, 'setKeys');
      await give(river, 'Alt+Shift+U');
      await page.click(`${river} [data-reset]`);
      await page.click('#askGo');
      await settle(page);
      check('without the lock the key goes over', (await keyOf(row)) === 'Назначить', null);
      check('to the river', (await keyOf(river)) === usual, await keyOf(river));
    },

    /** Ctrl turns a brush round and Alt takes a height, whatever the settings say: the camera asks for them first. */
    async mouseKeys() {
      const page = await open();
      await ui.openSettings(page, 'setMouse');
      const options = () => page.evaluate(() => localStorage.getItem('kartograf.mouse'));
      const wants = async (id, value, words, answer) => {
        const before = await options();
        await page.selectOption(id, value);
        await settle(page);
        const isAsked = await page.isVisible('#askModal');
        const text = isAsked ? await page.textContent('#askText') : '';
        check(`${id} ${value}: asks`, isAsked && words.every((word) => text.includes(word)), text);
        check(`${id} ${value}: nothing before the answer`, (await options()) === before, null);
        if (isAsked) await page.click(answer);
        await settle(page);
        if (answer === '#askCancel')
          check(`${id} ${value}: a refusal keeps all`, (await options()) === before, null);
      };
      await wants('#mouse-map-pan', 'left+ctrl', ['Кисть наоборот'], '#askCancel');
      await wants('#mouse-scene-orbit', 'left+ctrl', ['Кисть наоборот'], '#askCancel');
      await wants('#mouse-map-pan', 'left+alt', ['Кисть наоборот', 'Взять высоту'], '#askCancel');
      await page.selectOption('#mouse-reverse', 'ctrl');
      await settle(page);
      await wants('#mouse-map-pan', 'left+alt', ['Взять высоту'], '#askCancel');
      await page.selectOption('#mouse-scene-orbit', 'left+alt');
      await settle(page);
      check('in 3D Alt is free then', !(await page.isVisible('#askModal')), null);
      await page.selectOption('#mouse-sketch-pan', 'left+ctrl');
      await settle(page);
      check('the sketch has no brush', !(await page.isVisible('#askModal')), null);
      await wants('#mouse-map-pan', 'left+ctrl', ['Кисть наоборот'], '#askGo');
      await page.keyboard.press('Escape');
      await page.keyboard.press('r');
      const before = await read.camera(page);
      const [x, y] = await read.screenOf(page, ...SPOT);
      await page.keyboard.down('Control');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 40, y, {steps: 3});
      await page.mouse.up();
      await page.keyboard.up('Control');
      check('after a yes the camera has it', (await read.camera(page)).x !== before.x, null);
      check('and nothing is drawn', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    async mouseSchemes() {
      const page = await open();
      await ui.openSettings(page, 'setMouse');
      const reverse = () => page.inputValue('#mouse-reverse');
      const pan3D = () => page.inputValue('#mouse-scene-pan');
      await page.selectOption('#mouse-reverse', 'shift');
      await page.click('#askGo');
      await settle(page);
      check('Shift belongs to the brush', (await reverse()) === 'shift', await reverse());
      await page.click('#scheme-right');
      const text = await page.textContent('#askText');
      check('a scheme that takes it asks', /Shift/.test(text) && /3D-карта/.test(text), text);
      await page.click('#askCancel');
      await settle(page);
      check('a refusal keeps the scheme', await page.isChecked('#scheme-middle'), null);
      check('and the key', (await reverse()) === 'shift', await reverse());
      await page.click('#scheme-right');
      await page.click('#askGo');
      await settle(page);
      check('a yes changes the scheme', await page.isChecked('#scheme-right'), null);
      check('and the brush goes back to Alt', (await reverse()) === 'alt', await reverse());
      check('3D has its scheme', (await pan3D()) === 'right+shift', await pan3D());
      await page.click('#scheme-middle');
      await settle(page);
      check('no question without a conflict', !(await page.isVisible('#askModal')), null);
    },

    /** A walk in the other window: W is let go elsewhere, or the window closes with W down. */
    async heldKeys() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view3d', 0.27, 0.9));
      const other = await detach(page, 'scene');
      await other.bringToFront();
      await other.mouse.click(...(await middleOf(other, '#view3d')));
      await page.evaluate(() => {
        const {x, y} = window.__kartograf.world().pois[0];
        window.__kartograf.walk().start(x, y);
      });
      await other.waitForTimeout(700);
      const driftOf = async (target) => {
        await target.waitForTimeout(1500); // the walker slows down first, a frame may take most of a second
        const first = await walkOf(page);
        await target.waitForTimeout(500);
        const later = await walkOf(page);
        return Math.hypot(later.x - first.x, later.y - first.y);
      };
      const start = await walkOf(page);
      check('the walk is on', start.isOn, start);
      await other.keyboard.down('w');
      await other.waitForTimeout(500);
      const going = await walkOf(page);
      check('W walks in the other window', !same(start, going), [start, going]);
      // no emulation of the event where the browser moves the focus itself
      const isLeft = await other.evaluate(() => {
        window.leftReally = 0;
        window.addEventListener('blur', (e) => (window.leftReally += e.isTrusted ? 1 : 0));
        return document.hasFocus();
      });
      await page.bringToFront();
      await page.evaluate(() => window.focus());
      await page.waitForTimeout(200);
      const real = await other.evaluate(() => window.leftReally);
      if (!real) await other.evaluate(() => window.dispatchEvent(new Event('blur')));
      check('how the focus has left (1: by the browser)', true, {isLeft, real});
      const drift = await driftOf(page);
      check('W does not stay down', drift < 1e-3, drift);
      await other.keyboard.up('w');
      await other.bringToFront();
      await other.keyboard.down('w');
      await other.waitForTimeout(400);
      await other.close();
      await page.waitForTimeout(400);
      check('the view is back', (await stateOf(page)).awayView === '', null);
      const later = await driftOf(page);
      check('nor after the window has closed', later < 1e-3, later);
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    /** The other window: its size, a line that is not finished, and the reason of a refusal. */
    async window() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view', 0.5, 0.95));
      await ui.runCommand(page, 'river');
      const rivers = await page.evaluate(() => window.__kartograf.riversN());
      for (const place of [
        [230, 230],
        [262, 246],
      ])
        await press(page, await read.screenOf(page, ...place));
      const other = await detach(page, 'map');
      await other.setViewportSize({width: 640, height: 520});
      await other.waitForTimeout(300);
      const size = await other.evaluate(() => {
        const canvas = document.getElementById('view');
        const box = canvas.getBoundingClientRect();
        return [canvas.width, box.width * devicePixelRatio, box.right, innerWidth, box.height];
      });
      check('its picture follows the size', Math.abs(size[0] - size[1]) < 2, size);
      check('and fills the window', Math.abs(size[2] - size[3]) < 2 && size[4] > 400, size);
      check('the line is there', await other.isVisible('#lineActions'), null);
      await press(other, await read.screenOf(page, 294, 236));
      await other.close();
      await page.waitForTimeout(400);
      check('and comes back with the view', await page.isVisible('#lineActions'), null);
      check(
        'it is not finished',
        same(await page.evaluate(() => window.__kartograf.riversN()), rivers),
      );
      await page.keyboard.press('Enter');
      await settle(page);
      const points = await page.evaluate(() => window.__kartograf.world().rivers.at(-1).pts.length);
      check('Enter finishes it with its points', points >= 3, points);
      check('in one step', (await read.undoN(page)) === 1, await read.undoN(page));

      await page.keyboard.press('r');
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      const again = await detach(page, 'map');
      await again.mouse.click(...(await middleOf(again, '#view')));
      await again.waitForTimeout(150);
      await again.mouse.click(...(await middleOf(again, '#view')));
      await again.waitForTimeout(150);
      check('a refusal is told in that window', await again.isVisible('#blocked'), null);
      const text = (await again.isVisible('#blocked')) && (await again.textContent('#blockedText'));
      check('with its reason', /только для просмотра/.test(text || ''), text);
      check('and nothing is edited', (await read.undoN(page)) === 1, await read.undoN(page));
      await again.screenshot({path: `${process.argv[2]}/map-live-window-locked.png`});
      await again.click('#blockedFix');
      await again.mouse.click(...(await middleOf(again, '#view')));
      await again.waitForTimeout(200);
      check('its button opens the view', (await read.undoN(page)) === 2, await read.undoN(page));
      await again.click('[data-pane-bar="map"] [data-pane-menu]');
      check('the menu of the view opens there', await again.isVisible('#menuPopover'), null);
      await again.keyboard.press('Escape');
      check('and closes', !(await again.isVisible('#menuPopover')), null);
      await page.bringToFront();
      await page.click('[data-pane-bar="scene"] [data-pane-lock]');
      await press(page, await middleOf(page, '#view3d', 0.27));
      await page.keyboard.press('r');
      await press(page, await middleOf(page, '#view3d', 0.27));
      check('the main window tells its own', await page.isVisible('#blocked'), null);
      await again.close();
      await page.waitForTimeout(300);
      check('the notes are not lost', (await page.locator('#blocked, #toast').count()) === 2, null);
    },

    /** During a walk the camera from above cannot be moved: each command says so and offers the way out. */
    async walkCommands() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view', 0.5, 0.95));
      await ui.runCommand(page, 'river');
      const rivers = await page.evaluate(() => window.__kartograf.riversN());
      for (const place of [
        [230, 230],
        [262, 246],
      ])
        await press(page, await read.screenOf(page, ...place));
      await press(page, await middleOf(page, '#view3d', 0.27, 0.9));
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      await page.click('#draftDone');
      check(
        'a line that waits says why',
        /Линия ждёт/.test(await page.textContent('#blockedText')),
      );
      check(
        'and stays',
        (await page.evaluate(() => window.__kartograf.riversN())) === rivers,
        null,
      );
      check('the walk goes on', (await walkOf(page)).isOn, null);
      await page.keyboard.press('e');
      await settle(page);
      const start = await walkOf(page);
      for (const id of ['topView', 'wholeMap', 'northView', 'pinCentre', 'cameraBack']) {
        await ui.runCommand(page, 'camera');
        const item = page.locator(`#menuPopover [data-command="${id}"]`);
        const state = await item.getAttribute('aria-disabled');
        await item.click({force: true});
        await settle(page);
        check(`${id}: looks switched off`, state === 'true', state);
        check(`${id}: the walker stands`, same(await walkOf(page), start), await walkOf(page));
        if (await page.isVisible('#menuPopover')) await page.keyboard.press('Escape');
      }
      await page.keyboard.press('0');
      const why = await page.textContent('#blockedText');
      check('a key tells the reason', /прогулки/.test(why), why);
      await shot(page, 'map-live-walk-blocked');
      await page.click('#blockedFix');
      await settle(page);
      check('its button ends the walk', !(await walkOf(page)).isOn, null);
      const span = (await stateOf(page)).places.scene.span;
      check('and shows the whole map', span > 1, span);
      await page.click('#draftDrop');
      check('the line can be dropped', !(await page.isVisible('#lineActions')), null);
    },

    /** «2D» in the middle of a walk ends it and shows the map; the 3D camera comes back as it was. */
    async walkToMap() {
      const page = await open();
      await page.keyboard.press('2');
      await whenBuilt(page);
      const before = (await stateOf(page)).pose;
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      check('walking', (await walkOf(page)).isOn, null);
      await page.keyboard.press('e');
      await settle(page);
      await page.click('#v2d');
      await settle(page);
      check('the walk is over', !(await walkOf(page)).isOn, null);
      check('the map is open', (await stateOf(page)).space === 'map', null);
      await page.keyboard.press('r');
      await press(page, await read.screenOf(page, ...SPOT));
      check('and can be edited', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      await page.keyboard.press('2');
      await whenBuilt(page);
      const after = (await stateOf(page)).pose;
      const isSame = ['x', 'y', 'span', 'theta', 'phi'].every(
        (key) => Math.abs(before[key] - after[key]) < 1e-3,
      );
      check('3D stands where it stood', isSame, [before, after]);
    },

    /** Linked views: each stops at its own limit of the zoom, and the one that leads is not pulled back. */
    async linkLimits() {
      const page = await openPair();
      await page.click('#linkViews');
      const spanOf = async () => {
        const {map, scene} = (await stateOf(page)).places;
        return [map.span, scene.span];
      };
      const turn = async (selector, delta) => {
        await page.mouse.move(...(await middleOf(page, selector, 0.3)));
        for (let k = 0; k < 14; k++) await page.mouse.wheel(0, delta);
        await page.waitForTimeout(200);
        const first = await spanOf();
        await page.waitForTimeout(300);
        const later = await spanOf();
        check(`${selector} ${delta}: both stand still at the limit`, same(first, later), [
          first,
          later,
        ]);
        return later;
      };
      for (const selector of ['#view', '#view3d']) {
        const near = await turn(selector, -600);
        const far = await turn(selector, 600);
        check(`${selector}: there and back`, far[0] > near[0] && far[1] > near[1], [near, far]);
        check(
          `${selector}: finite`,
          [...near, ...far].every((v) => Number.isFinite(v) && v > 0),
        );
      }
      await page.mouse.move(...(await middleOf(page, '#view', 0.5)));
      await page.keyboard.press('0');
      await page.waitForTimeout(300);
      const [map, scene] = await spanOf();
      check('away from the limits they agree again', Math.abs(map / scene - 1) < 0.02, [
        map,
        scene,
      ]);
    },

    /** Without perspective the pointer reads the place that is drawn under it, in the middle and near the edges. */
    async projectionHits() {
      const page = await open();
      await page.keyboard.press('2');
      await whenBuilt(page);
      await chooseCamera(page, 'topView');
      await chooseCamera(page, 'parallelView');
      await page.waitForTimeout(400);
      const box = await page.locator('#view3d').boundingBox();
      const unit = await page.evaluate(() => window.__kartograf.state().km / 512);
      const misses = [];
      for (const place of [
        SPOT,
        [60, 60],
        [450, 60],
        [60, 450],
        [450, 450],
        [256, 40],
        [40, 256],
      ]) {
        const [left, top] = await inScene(page, ...place);
        const isInside =
          left > box.x && left < box.x + box.width && top > box.y && top < box.y + box.height;
        const isFree = await page.evaluate(
          (at) => document.elementFromPoint(...at)?.id === 'view3d',
          [left, top],
        );
        if (!isInside || !isFree) {
          misses.push({place, covered: true});
          continue;
        }
        await page.mouse.move(left, top);
        await settle(page);
        const [east, south] = (await page.textContent('#roXY'))
          .match(/[\d.,]+/g)
          .map((part) => parseFloat(part.replace(',', '.')));
        misses.push({place, km: Math.hypot(east - place[0] * unit, south - place[1] * unit)});
      }
      const read3D = misses.filter(({covered}) => !covered);
      check('five places at least are free', read3D.length >= 5, misses);
      // two pixels of the map: the status bar rounds, and the pointer stands on whole pixels
      check('all are read right', Math.max(...read3D.map(({km}) => km)) < 2.5 * unit, misses);
    },

    /** The page opens again with what was shown last, also when «Рядом» was left through the diagram. */
    async lastViews() {
      const page = await openPair();
      await ui.openSpace(page, 'atlas');
      await settle(page);
      await page.keyboard.press('1');
      await settle(page);
      if ((await stateOf(page)).space !== 'map') await page.click('#v2d');
      check('one view is shown', !(await stateOf(page)).isPair, await stateOf(page));
      await page.reload();
      await ui.whenReady(page);
      check('and one after a reload', !(await stateOf(page)).isPair, await stateOf(page));
    },

    /** A control of «Свойства» that a protected view refuses shows the value that holds, also under a real drag. */
    async lockedSlider() {
      const page = await openPair();
      await press(page, await middleOf(page, '#view', 0.5, 0.95));
      await page.click('[data-pane-bar="map"] [data-pane-lock]');
      await ui.runCommand(page, 'materials');
      const box = await page.locator('#materialTile').boundingBox();
      const value = await page.inputValue('#materialTile');
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * 0.4, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.9, y, {steps: 5});
      await page.mouse.up();
      await settle(page);
      check('it shows what holds', (await page.inputValue('#materialTile')) === value, [
        value,
        await page.inputValue('#materialTile'),
      ]);
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    /** The ledge of a slope is only there where a limited slope uses it. */
    async walkLimits() {
      const page = await open();
      await ui.openSettings(page, 'setWalk');
      const state = () =>
        page.evaluate(() => {
          const [slope, step] = ['walk-slope', 'walk-step'].map((id) =>
            document.getElementById(id),
          );
          const text = step.closest('label').querySelector('output').textContent;
          return {isSlopeOff: slope.disabled, isStepOff: step.disabled, step: step.value, text};
        });
      const expect = async (name, isOff, step, text) => {
        const now = await state();
        check(name, same(now, {isSlopeOff: isOff, isStepOff: isOff, step, text}), now);
      };
      const press = async (key, times) => {
        await page.focus('#walk-step');
        for (let k = 0; k < times; k++) await page.keyboard.press(key);
      };
      await expect('at any slope the step can be set', false, '0.5', '0,5 м');
      await press('ArrowRight', 3);
      await expect('the keys change it', false, '0.8', '0,8 м');
      await press('End', 1);
      await expect('the highest', false, '2', '2,0 м');
      await press('Home', 1);
      await expect('the lowest', false, '0.1', '0,1 м');
      await page.selectOption('#walk-passage', 'free');
      await expect('without walls neither holds', true, '0.1', '0,1 м');
      await shot(page, 'map-live-walk-limits');
      await page.selectOption('#walk-passage', 'solid');
      await expect('with walls the value is still there', false, '0.1', '0,1 м');
      await page.selectOption('#walk-passage', 'free');
      await page.click('#walkReset');
      await expect('reset', false, '0.5', '0,5 м');

      const english = await open({
        lang: 'en',
        stored: {walk: JSON.stringify({step: 0.4})},
      });
      await ui.openSettings(english, 'setWalk');
      const row = english.locator('label', {has: english.locator('#walk-step')});
      check('a kept value stays', (await english.inputValue('#walk-step')) === '0.4', null);
      check('the English name', (await row.innerText()).startsWith('Step height'), null);
      await english.selectOption('#walk-passage', 'free');
      check('off in free mode', await english.isDisabled('#walk-step'), null);
      await english.click('#walkReset');
      check('the English reset', (await english.inputValue('#walk-step')) === '0.5', null);
      check('and it can be set again', await english.isEnabled('#walk-step'), null);
    },
  });
})();
