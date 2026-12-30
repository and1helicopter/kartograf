// What the buttons of the mouse and a few keys do over the map: the camera, the menu, a brush turned round, one way to
// finish a line. The scheme of the mouse changes the hints with it. Also the navigation panel and the view that a walk
// comes back to. No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stateOf = (page) => page.evaluate(() => window.__kartograf.pairState());
  const walkOf = (page) =>
    page.evaluate(() => {
      const {isOn, isFlying, yaw} = window.__kartograf.walk();
      return {isOn, isFlying, yaw};
    });
  const orbitOf = (page) =>
    page.evaluate(() => {
      const {pose} = window.__kartograf.pairState();
      return Object.values(pose).map((value) =>
        Number.isFinite(value) ? +value.toFixed(4) : value,
      );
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
  const open3D = async (options) => {
    const page = await open(options);
    await page.keyboard.press('2');
    await whenBuilt(page);
    return page;
  };
  const drag = async (page, [x, y], button = 'left', by = [70, 30]) => {
    await page.mouse.move(x, y);
    await page.mouse.down({button});
    await page.mouse.move(x + by[0], y + by[1], {steps: 5});
    await page.mouse.up({button});
    await settle(page);
  };
  const isMenuOpen = (page) => page.isVisible('#menuPopover');
  const placeOnMap = (page, x, y) => read.screenOf(page, x, y);
  const riversOf = (page) => page.evaluate(() => window.__kartograf.riversN());
  const statusOf = (page) => page.textContent('#hudHint');
  const drawLine = async (page, points) => {
    for (const [x, y] of points) await page.mouse.click(...(await placeOnMap(page, x, y)));
    await settle(page);
  };
  const LINE = [
    [230, 230],
    [262, 246],
    [294, 236],
  ];
  const MIDDLE = [420, 420];
  const chooseCamera = async (page, id) => {
    await ui.runCommand(page, 'camera');
    await page.click(`#menuPopover [data-command="${id}"]`);
    await page.waitForTimeout(150);
  };

  await run({
    async buttons() {
      const page = await open();
      const before = await read.camera(page);
      await drag(page, MIDDLE, 'middle');
      const after = await read.camera(page);
      check('the middle button moves the map', Math.round(after.x - before.x) === 70, [
        before,
        after,
      ]);
      const [x, y] = [500, 380];
      const under = () =>
        page.evaluate(
          ([at, down]) => {
            const {x: left, y: top} = document.getElementById('view').getBoundingClientRect();
            const camera = window.__kartograf.camera();
            return [(at - left - camera.x) / camera.zoom, (down - top - camera.y) / camera.zoom];
          },
          [x, y],
        );
      const place = await under();
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -300);
      await settle(page);
      const {zoom} = await read.camera(page);
      const now = await under();
      const slip = Math.hypot(now[0] - place[0], now[1] - place[1]) * zoom;
      check('the wheel keeps the place under the pointer', slip < 0.5, slip);
      await page.keyboard.press('r');
      await drag(page, MIDDLE, 'right');
      check('a right drag draws nothing', (await read.undoN(page)) === 0, null);
      check('and opens no menu', !(await isMenuOpen(page)), null);

      await page.keyboard.press('2');
      await whenBuilt(page);
      const turned = await orbitOf(page);
      await drag(page, MIDDLE, 'middle');
      const later = await orbitOf(page);
      check('the middle button turns 3D', !same(turned.slice(-2), later.slice(-2)), later);
      await page.keyboard.down('Shift');
      await drag(page, MIDDLE, 'middle');
      await page.keyboard.up('Shift');
      const moved = await orbitOf(page);
      check('with Shift it moves the view', same(later.slice(-2), moved.slice(-2)), moved);
      check('and the place changes', !same(later, moved), null);
    },

    async menu() {
      const page = await open();
      await ui.runCommand(page, 'river');
      await drawLine(page, LINE);
      const rivers = await riversOf(page);
      await page.mouse.click(...(await placeOnMap(page, 280, 290)), {button: 'right'});
      check('a short right press opens the menu', await isMenuOpen(page), null);
      check('the line stays', await page.isVisible('#lineActions'), null);
      check('and is not finished', (await riversOf(page)) === rivers, null);
      await shot(page, 'map-controls-menu');
      await page.mouse.click(...(await placeOnMap(page, 200, 300)));
      await settle(page);
      const points = await page.isVisible('#menuPopover');
      check('a press on the map only closes it', !points, points);
      await page.keyboard.press('Shift+F10');
      check('the keyboard opens it too', await isMenuOpen(page), null);
      await ui.chooseItem(page, 'Завершить линию');
      await settle(page);
      check('its item finishes the line once', (await riversOf(page)) === rivers + 1, null);
      check('with one step', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('h');
      const place = await ui.placeOf(page, 'Вальден');
      await page.mouse.click(...place, {button: 'right'});
      await ui.chooseItem(page, 'Свойства');
      check('«Свойства» of the object', (await page.inputValue('#cardName')) === 'Вальден', null);
      await page.mouse.click(...place, {button: 'right'});
      await ui.chooseItem(page, 'Удалить объект');
      check('it is deleted in one step', (await read.undoN(page)) === 2, null);
      await page.keyboard.press('Control+z');
    },

    async finish() {
      const page = await open();
      await ui.runCommand(page, 'river');
      const rivers = await riversOf(page);
      await drawLine(page, LINE);
      await page.keyboard.press('Enter');
      check('Enter makes one river', (await riversOf(page)) === rivers + 1, null);
      await drawLine(page, [
        [200, 330],
        [230, 345],
      ]);
      await page.mouse.dblclick(...(await placeOnMap(page, 260, 335)));
      await settle(page);
      check('a double click makes one more', (await riversOf(page)) === rivers + 2, null);
      check('one step each', (await read.undoN(page)) === 2, await read.undoN(page));
      check('nothing is left', !(await page.isVisible('#lineActions')), null);
    },

    async alt() {
      const page = await open();
      await page.keyboard.press('r');
      const [x, y] = await placeOnMap(page, 256, 256);
      const height = () => read.height(page, 256, 256);
      const first = await height();
      await page.mouse.move(x, y);
      await page.keyboard.down('Alt');
      await page.mouse.down();
      await page.waitForTimeout(500);
      const lowered = await height();
      await page.keyboard.up('Alt');
      await page.waitForTimeout(700);
      const raised = await height();
      await page.mouse.up();
      check('Alt lowers', lowered < first, [first, lowered]);
      check('without Alt it raises again', raised > lowered, [lowered, raised]);
      check('all in one step', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      await page.keyboard.down('Alt');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.keyboard.up('Alt');
      const start = await height();
      await page.mouse.down();
      await page.waitForTimeout(300);
      // read before the release: the erosion after a stroke may lower the place again
      const later = await height();
      await page.mouse.up();
      check('leaving the window does not leave it reversed', later > start, [start, later]);
      await ui.runCommand(page, 'flatten');
      const steps = await read.undoN(page);
      await page.keyboard.down('Alt');
      await page.mouse.click(x, y);
      await page.keyboard.up('Alt');
      check('«Выровнять» takes the height with Alt', (await read.undoN(page)) === steps, null);
    },

    async schemes() {
      const page = await open();
      check('the hint names the middle button', /средняя/.test(await statusOf(page)), null);
      await ui.openSettings(page, 'setMouse');
      await page.click('#scheme-right');
      await shot(page, 'map-controls-settings');
      const pick = async (id, value) => {
        await page.selectOption(id, value);
        await settle(page);
      };
      await page.selectOption('#mouse-reverse', 'shift');
      const isAsked = await page.isVisible('#askModal');
      check('Shift on the left button is taken', isAsked, null);
      if (isAsked) await page.click('#askCancel');
      const kept = await page.inputValue('#mouse-reverse');
      check('a refusal keeps the key', kept === 'alt', kept);
      await pick('#mouse-reverse', 'ctrl');
      await page.keyboard.press('Escape');
      const hint = await statusOf(page);
      check('the hint names the right button', /правая/.test(hint), hint);
      const before = await read.camera(page);
      await drag(page, MIDDLE, 'right');
      check('and it moves the map', (await read.camera(page)).x !== before.x, null);
      check('a drag opens no menu', !(await isMenuOpen(page)), null);
      await page.keyboard.press('r');
      check('the brush names its key', /Ctrl/.test(await statusOf(page)), await statusOf(page));
      await page.reload();
      await ui.whenReady(page);
      check('kept over a reload', /правая/.test(await statusOf(page)), await statusOf(page));
      await ui.openSettings(page, 'setMouse');
      await page.click('#mouseReset');
      const reverse = await page.inputValue('#mouse-reverse');
      const isRight = await page.isChecked('#scheme-right');
      check('reset gives the scheme its own keys', reverse === 'alt' && isRight, reverse);
    },

    async hints() {
      const page = await open({lang: 'en'});
      const words = [];
      for (const key of ['h', 'r', 'v', 'p', 'o', 'e']) {
        await page.keyboard.press(key);
        words.push(await statusOf(page));
      }
      check('hints are in English', !/[а-яё]/i.test(words.join()), words);
      await ui.openSettings(page, 'setMouse');
      const text = await page.innerText('#setMouse');
      check('so is «Управление»', !/[а-яё]/i.test(text), text.match(/.*[а-яё].*/gi));
      await page.keyboard.press('Escape');
      await ui.runCommand(page, 'camera');
      const items = await page.innerText('#menuPopover');
      check('and the menu of the camera', !/[а-яё]/i.test(items), items.match(/.*[а-яё].*/gi));
    },

    async navigation() {
      const page = await open3D();
      await chooseCamera(page, 'navPanel');
      check('the panel is shown', await page.isVisible('#navPanel'), null);
      const press = async (id) => {
        await page.click(`#navPanel [data-nav="${id}"]`);
        await page.waitForTimeout(650);
      };
      const first = await orbitOf(page);
      await page.waitForTimeout(600);
      await press('northView');
      const north = await orbitOf(page);
      check('a view from the north', !same(first, north), [first, north]);
      await press('cameraBack');
      const back = await orbitOf(page);
      check('back to the view before', same(back, first), [first, back]);
      await press('cameraAhead');
      check('and ahead again', same(await orbitOf(page), north), null);
      await page.click('#navSign');
      await settle(page);
      const facing = (await stateOf(page)).pose.theta;
      check('the compass turns north up', facing === 0, facing);
      await chooseCamera(page, 'goToPlace');
      await page.fill('#navX', '20');
      await page.fill('#navY', '30');
      await page.keyboard.press('Enter');
      await settle(page);
      const {places} = await stateOf(page);
      const {km} = await page.evaluate(() => window.__kartograf.state());
      check('coordinates', Math.abs(places.scene.x * km - 20) < 0.1, places.scene);
      const box = await page.locator('#navOverview').boundingBox();
      await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
      await settle(page);
      const {x} = (await stateOf(page)).places.scene;
      check('the overview map', Math.abs(x - 0.7) < 0.03, x);
      await ui.runCommand(page, 'camera');
      await ui.chooseItem(page, 'Куб');
      await page.click('#navSign [data-view="topView"]');
      await settle(page);
      await shot(page, 'map-controls-navigation');
      await page.keyboard.press('6');
      await page.waitForTimeout(300);
      const parent = () =>
        page.evaluate(() => document.getElementById('navPanel').parentElement.id);
      check('it stands in the active view', (await parent()) === 'sceneBody', await parent());
      await page.mouse.click(120, 420);
      await settle(page);
      check('and follows the focus', (await parent()) === 'mapBody', await parent());
      await page.click('#navClose');
      check('hidden again', !(await page.isVisible('#navPanel')), null);
      check('nothing was edited', (await read.undoN(page)) === 0, null);
    },

    /** X and Y are one edit: a camera that moves or comes to rest meanwhile does not change what is typed. */
    async coordinates() {
      const page = await open3D();
      await chooseCamera(page, 'navPanel');
      const fields = async () => [await page.inputValue('#navX'), await page.inputValue('#navY')];
      const overview = async () => {
        const box = await page.locator('#navOverview').boundingBox();
        await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
      };
      const wheel = async () => {
        await page.mouse.move(620, 300);
        await page.mouse.wheel(0, -120);
      };
      const centre = async () => {
        const {km} = await page.evaluate(() => window.__kartograf.state());
        const {places} = await stateOf(page);
        const view = (await stateOf(page)).space;
        return [places[view].x * km, places[view].y * km].map((value) => +value.toFixed(2));
      };
      const trials = {
        'after the overview': {before: overview},
        'after a standard view': {
          before: () => page.click('#navPanel [data-nav="northView"]'),
          only: 'scene',
        },
        'with a wheel between': {between: wheel},
        'with a wheel at the end': {after: wheel},
      };
      for (const view of ['scene', 'map']) {
        if (view === 'map') await page.click('#v2d');
        await page.waitForTimeout(700);
        for (const [name, {before, between, after, only}] of Object.entries(trials)) {
          if (only && only !== view) continue;
          await before?.();
          await page.click('#navX');
          await page.keyboard.press('Control+a');
          await page.keyboard.type('20');
          await between?.();
          await page.keyboard.press('Tab');
          await page.keyboard.type('30', {delay: 60});
          await after?.();
          await page.waitForTimeout(800); // the camera has come to rest and its history has a new step
          const typed = await fields();
          check(`${view}, ${name}: the pair stays`, same(typed, ['20', '30']), typed);
          await page.keyboard.press('Enter');
          await page.waitForTimeout(150);
          const got = await centre();
          check(`${view}, ${name}: the view goes there`, same(got, [20, 30]), got);
        }
        await overview();
        await page.waitForTimeout(700);
        const {km} = await page.evaluate(() => window.__kartograf.state());
        const shown = await fields();
        const isNear = Math.abs(shown[0] - 0.7 * km) < 2 && Math.abs(shown[1] - 0.6 * km) < 2;
        check(`${view}: afterwards the fields follow the camera`, isNear, shown);
      }
    },

    /** Escape and the button give the text up; wrong text moves nothing; each view keeps its own pair. */
    async coordinatesPair() {
      const page = await open3D();
      await chooseCamera(page, 'navPanel');
      await page.keyboard.press('6');
      await page.waitForTimeout(700);
      const fields = async () => [await page.inputValue('#navX'), await page.inputValue('#navY')];
      const type = async (x, y) => {
        await page.fill('#navX', x);
        await page.fill('#navY', y);
      };
      const places = async () => (await stateOf(page)).places;
      const activate = async (id) => {
        const box = await page.locator(id === 'map' ? '#view' : '#view3d').boundingBox();
        await page.mouse.click(box.x + box.width - 40, box.y + 60);
        await page.waitForTimeout(200);
        check(`${id} is active`, (await stateOf(page)).space === id);
      };
      await activate('scene');
      const start = await places();
      const readout = await fields();
      await type('20', '30');
      await activate('map');
      check('the other view shows its own place', !(await fields()).includes('20'), await fields());
      await type('50', '');
      await activate('scene');
      check('the pair waits in its view', same(await fields(), ['20', '30']), await fields());
      check('and nothing has moved', same(await places(), start), [start, await places()]);
      await page.focus('#navY');
      await page.keyboard.press('Escape');
      check(
        'Escape brings the camera’s own place back',
        same(await fields(), readout),
        await fields(),
      );
      check('and leaves the view alone', same(await places(), start), null);
      await activate('map');
      check('half a pair is kept as it is', same(await fields(), ['50', '']), await fields());
      await page.focus('#navX');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      check(
        'half a pair is refused',
        same(await places(), start),
        await page.textContent('#toast'),
      );
      await page.fill('#navY', '4000');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      const reason = await page.textContent('#toast');
      check('so is a place outside', same(await places(), start) && /от 0 до/.test(reason), reason);
      check('with the text left to correct', same(await fields(), ['50', '4000']), await fields());
      await page.click('#navCancel');
      check('the button gives it up', !(await fields()).includes('4000'), await fields());
      check('and goes away', !(await page.isVisible('#navCancel')), null);
      await type('10', '12');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      const {km} = await page.evaluate(() => window.__kartograf.state());
      const {map, scene} = await places();
      check('a pair moves the active view', Math.abs(map.x * km - 10) < 0.01, map);
      check('and only it', same(scene, start.scene), [start.scene, scene]);
    },

    /** The open group of a narrow strip stands whole between the arrows, also after the page is redrawn. */
    async openGroup() {
      const page = await open({size: [960, 800]});
      await ui.runCommand(page, 'river'); // the group of the tool in hand gets a mark and takes more room
      const cutBy = () =>
        page.evaluate(() => {
          const room = document.getElementById('groupList').getBoundingClientRect();
          const open = document.querySelector('#groupList [aria-expanded="true"]');
          const box = open.getBoundingClientRect();
          return Math.max(room.left - box.left, box.right - room.right);
        });
      for (const group of ['instruments', 'edit', 'instruments']) {
        await ui.openGroup(page, group);
        await settle(page);
        check(`${group}: whole`, (await cutBy()) <= 0.5, await cutBy());
        await page.mouse.click(400, 500, {button: 'middle'});
        await settle(page);
        check(`${group}: and stays so`, (await cutBy()) <= 0.5, await cutBy());
      }
    },

    async walkReturn() {
      const page = await open3D();
      const start = async () => {
        await ui.runCommand(page, 'walk');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
        check('a walk has begun', (await walkOf(page)).isOn, null);
      };
      const before = await orbitOf(page);
      await start();
      await page.keyboard.down('w');
      await page.waitForTimeout(300);
      await page.keyboard.up('w');
      await page.keyboard.press('Escape');
      await settle(page);
      const after = await orbitOf(page);
      check('Esc gives the view before back', same(after, before), [before, after]);
      for (const [label, name] of [
        ['Сверху над этим местом', 'above'],
        ['Смотреть туда же', 'look'],
      ]) {
        await ui.runCommand(page, 'camera');
        await ui.chooseItem(page, label);
        await start();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        const pose = await orbitOf(page);
        check(`${name}: another view`, !(await walkOf(page)).isOn && !same(pose, before), pose);
        await shot(page, `map-controls-walk-${name}`);
      }
      await chooseCamera(page, 'walkMarks');
      await start();
      check('the numbers can be hidden', !(await page.isVisible('.walkdata')), null);
      await page.keyboard.press('Escape');
      check('nothing was edited', (await read.undoN(page)) === 0, null);
    },

    async walkPair() {
      const page = await open3D();
      await page.keyboard.press('6');
      await whenBuilt(page);
      const before = await stateOf(page);
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      check('walking', (await walkOf(page)).isOn, null);
      for (const key of ['w', 'a', 's', 'd', 'r']) await page.keyboard.press(key);
      const state = await stateOf(page);
      check('its keys take no tool', state.tools.active === 'select', state.tools);
      const box = await page.locator('#view').boundingBox();
      const camera = await read.camera(page);
      await drag(page, [box.x + 200, box.y + 200]);
      const moved = await read.camera(page);
      check('the map beside it can be moved', moved.x !== camera.x, [camera, moved]);
      check('and is not edited', (await read.undoN(page)) === 0, null);
      check('the walk goes on', (await walkOf(page)).isOn, null);
      await page.keyboard.press('Escape');
      await settle(page);
      const after = await stateOf(page);
      check('both views stay', after.isPair && same(after.pose, before.pose), [before, after]);
      check('the strips are back', await page.isVisible('#groupStrip'), null);
    },
  });
})();
