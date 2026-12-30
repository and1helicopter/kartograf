// The camera as a tool of its own: the two projections of 3D, saved views, a travel between them, the settings of a walk
// and editing in the middle of a walk. No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stateOf = (page) => page.evaluate(() => window.__kartograf.pairState());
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
  /** A command of the menu «Камера». */
  const chooseCamera = async (page, id) => {
    await ui.runCommand(page, 'camera');
    await page.click(`#menuPopover [data-command="${id}"]`);
    await settle(page);
  };
  /** Kilometres between places of the map (pixels) and what the status bar reads over them. */
  const readBack = async (page, places) => {
    const misses = [];
    const unit = await page.evaluate(() => window.__kartograf.state().km / 512);
    for (const [x, y] of places) {
      const [left, top] = await page.evaluate((at) => window.__kartograf.project3D(...at), [x, y]);
      await page.mouse.move(left, top);
      await settle(page);
      const text = await page.textContent('#roXY');
      const [east, south] = text
        .match(/[\d.,]+/g)
        .map((part) => parseFloat(part.replace(',', '.')));
      misses.push(Math.hypot(east - x * unit, south - y * unit));
    }
    return misses;
  };

  await run({
    async projection() {
      const page = await open3D();
      const wide = (await stateOf(page)).pose;
      await chooseCamera(page, 'parallelView');
      await settle(page);
      const flat = (await stateOf(page)).pose;
      check('the other projection', flat.projection === 'parallel', flat);
      check(
        'the same place, span and direction',
        ['x', 'y', 'span', 'altitude', 'theta', 'phi'].every((key) => wide[key] === flat[key]),
        [wide, flat],
      );
      const picked = await readBack(page, [
        [256, 256],
        [180, 300],
        [330, 210],
      ]);
      check('the pointer reads the ground', Math.max(...picked) < 1.5, picked);
      await page.keyboard.press('Shift+g');
      await page.waitForTimeout(400);
      await shot(page, 'map-camera-parallel');
      const height = () => read.height(page, 256, 256);
      const before = await height();
      await ui.runCommand(page, 'raise');
      const at = await page.evaluate(() => window.__kartograf.project3D(256, 256));
      await page.mouse.move(...at);
      await page.mouse.down();
      await page.waitForTimeout(400);
      const raised = await height();
      await page.mouse.up();
      check('a brush works where it points', raised > before, [before, raised]);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('h');
      await chooseCamera(page, 'isoView');
      await settle(page);
      const iso = (await stateOf(page)).pose;
      check('isometry', Math.abs(iso.phi - 0.9553) < 0.001 && iso.projection === 'parallel', iso);
      await shot(page, 'map-camera-iso');
      await chooseCamera(page, 'topView');
      await settle(page);
      await shot(page, 'map-camera-plan');
      await chooseCamera(page, 'parallelView');
      await settle(page);
      check('and back', (await stateOf(page)).pose.projection === 'perspective', null);
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    async savedViews() {
      const page = await open3D();
      const names = () => page.locator('#viewsList .viewname').allTextContents();
      const save = async (name) => {
        await page.fill('#viewsName', name);
        await page.keyboard.press('Enter');
        await settle(page);
      };
      const menuOf = async (at, label) => {
        await page.click(`#viewsList li:nth-child(${at}) [aria-haspopup="menu"]`);
        await ui.chooseItem(page, label);
      };
      const giveKey = async (at, combo) => {
        await page.click(`#viewsList li:nth-child(${at}) .viewkey`);
        await page.keyboard.press(combo);
        await page.waitForTimeout(100);
      };
      const poseOf = async () => (await stateOf(page)).pose;
      await chooseCamera(page, 'savedViews');
      await save('Общий вид');
      const first = await poseOf();
      await chooseCamera(page, 'northView');
      await chooseCamera(page, 'parallelView');
      const markup = '<img src=x onerror=alert(1)>';
      await page.keyboard.press('Shift+g');
      await save(markup);
      const second = await poseOf();
      check('two names, the second as plain text', same(await names(), ['Общий вид', markup]), [
        await names(),
      ]);
      check(
        'no picture came out of it',
        (await page.locator('#viewsList img').count()) === 0,
        null,
      );
      await shot(page, 'map-camera-saved');
      await page.click('#viewsList li:nth-child(1) .viewname');
      await settle(page);
      check('the list brings the first back', same(await poseOf(), first), [first, await poseOf()]);
      check('and its layers', !(await page.isChecked('#v3Grid')), null);
      await giveKey(2, 'r');
      const isAsked = await page.isVisible('#askModal');
      check('a taken key is asked for', isAsked, await page.textContent('#askText'));
      await page.click('#askCancel');
      check(
        'a refusal gives nothing',
        (await page.textContent('li:nth-child(2) .viewkey')) === '+',
      );
      await giveKey(2, 'r');
      await page.click('#askGo');
      await settle(page);
      check('a yes does', (await page.textContent('li:nth-child(2) .viewkey')) === 'R', null);
      await page.click('#viewsClose');
      await page.keyboard.press('r');
      await settle(page);
      check('the key shows the second', same(await poseOf(), second), [second, await poseOf()]);
      check('and its layers', await page.isChecked('#v3Grid'), null);
      check('no brush was taken', (await stateOf(page)).tools.active === 'select', null);
      await page.keyboard.press('1');
      await settle(page);
      await page.keyboard.press('r');
      await whenBuilt(page);
      check('also from 2D', same(await poseOf(), second), await poseOf());
      await chooseCamera(page, 'savedViews');
      await menuOf(1, 'Переименовать');
      await page.keyboard.type('Остров');
      await page.keyboard.press('Enter');
      await menuOf(1, 'Обновить по текущему виду');
      await chooseCamera(page, 'topView');
      await page.click('#viewsList li:nth-child(1) .viewname');
      await settle(page);
      check(
        'renamed and updated',
        same(await poseOf(), second) && (await names())[0] === 'Остров',
        [await names(), await poseOf()],
      );
      await page.keyboard.press('6');
      await whenBuilt(page);
      await page.click('[data-pane-bar="scene"] [data-pane-lock]');
      await save('Чужой');
      check('a view for looking keeps the list', (await names()).length === 2, await names());
      await page.click('#viewsList li:nth-child(2) .viewname');
      check('but shows a saved view', !(await page.isVisible('#askModal')), null);
      await page.click('[data-pane-bar="scene"] [data-pane-lock]');
      await menuOf(2, 'Убрать клавишу');
      check('the key is free', (await page.textContent('li:nth-child(2) .viewkey')) === '+', null);
      await menuOf(1, 'Удалить');
      await page.click('#askGo');
      await settle(page);
      check('deleted', same(await names(), [markup]), await names());
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    async travel() {
      const page = await open3D();
      const save = async (name) => {
        await page.fill('#viewsName', name);
        await page.keyboard.press('Enter');
        await settle(page);
      };
      const note = () => page.textContent('#travelNote');
      const poseOf = async () => (await stateOf(page)).pose;
      const isMoving = async () => {
        const first = await poseOf();
        await page.waitForTimeout(350);
        return !same(first, await poseOf());
      };
      const play = () => page.click('#travelPlay');
      await chooseCamera(page, 'savedViews');
      await save('Один');
      await page.click('#travelPlay', {force: true}); // it looks switched off, but tells why
      check('one view is not enough, and why', /хотя бы два/.test(await note()), await note());
      await chooseCamera(page, 'northView');
      await save('Два');
      await chooseCamera(page, 'eastView');
      await page.mouse.move(700, 400);
      await page.mouse.wheel(0, -600);
      await save('Три');
      const last = await poseOf();
      await page.fill('#travelSeconds', '3');
      await play();
      check('the camera goes', await isMoving(), await note());
      check('it tells where', /Вид 2 из 3/.test(await note()), await note());
      await shot(page, 'map-camera-travel');
      await play();
      check('a pause holds it', !(await isMoving()), await note());
      await play();
      check('and goes on', await isMoving(), await note());
      await ui.runCommand(page, 'raise');
      await page.mouse.move(700, 400);
      await page.mouse.down();
      await page.waitForTimeout(250);
      await page.mouse.up();
      check('a press only stops the camera', /Пауза/.test(await note()), await note());
      check('and edits nothing', (await read.undoN(page)) === 0, await read.undoN(page));
      await page.keyboard.press('h');
      await play();
      await page.mouse.move(700, 400);
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(150);
      check('so does the wheel', /Пауза/.test(await note()), await note());
      await page.fill('#travelSeconds', '1');
      await play();
      await page.waitForFunction(() =>
        /закончен/.test(document.getElementById('travelNote').textContent),
      );
      const end = await poseOf();
      const isThere = ['x', 'y', 'span', 'phi'].every(
        (key) => Math.abs(end[key] - last[key]) < 1e-3,
      );
      check('it ends at the last view', isThere, [last, end]);
      await play();
      await page.keyboard.press('Escape');
      check('Esc stops it', /остановлен/.test(await note()), await note());
      await play();
      await page.keyboard.press('1');
      await settle(page);
      check('closing the view stops it', /остановлен/.test(await note()), await note());
      const camera = await read.camera(page);
      await page.mouse.move(700, 400);
      await page.mouse.down();
      await page.mouse.move(760, 420, {steps: 4});
      await page.mouse.up();
      check('the map is free', (await read.camera(page)).x !== camera.x, null);
      await play();
      check('2D travels as well', await isMoving(), await note());
      check('nothing was edited', (await read.undoN(page)) === 0, await read.undoN(page));
    },

    async walkSettings() {
      const page = await open3D();
      page.setDefaultTimeout(20000); // without a graphics card a frame of a flight takes most of a second
      const walk = () =>
        page.evaluate(() => {
          const {isOn, isFlying, speed, eye} = window.__kartograf.walk();
          return {isOn, isFlying, speed, eye};
        });
      const before = (await stateOf(page)).pose;
      const numbers = {eye: '3', walkSpeed: '9', flySpeed: '300', slope: '40', step: '0.8'};
      await ui.openSettings(page, 'setWalk');
      for (const [name, value] of Object.entries(numbers)) await page.fill(`#walk-${name}`, value);
      await page.selectOption('#walk-passage', 'free');
      await page.uncheck('#walk-mark-cross');
      const texts = await page.locator('#setWalk output').allTextContents();
      check(
        'every slider tells its value',
        same(texts, ['3,0 м', '9 м/с', '300 м/с', 'до 40°', '0,8 м']),
        texts,
      );
      await shot(page, 'map-camera-walk-settings');
      await page.keyboard.press('Escape');
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      const onFoot = await walk();
      check('the walker has them', onFoot.eye === 3 && onFoot.speed === 9, onFoot);
      check('one mark is hidden', !(await page.isVisible('#walkCross')), null);
      check('the others stay', await page.isVisible('#walkHeight'), null);
      await shot(page, 'map-camera-walk-marks');
      await page.keyboard.press('f');
      const inAir = await walk();
      check('F takes off with the speed of flight', inAir.isFlying && inAir.speed === 300, inAir);
      await page.keyboard.press('h');
      const shown = await page
        .locator('.walkaim:visible, .walkkeys:visible, .walkdata:visible')
        .count();
      check('H hides everything', shown === 0, shown);
      await shot(page, 'map-camera-walk-bare');
      await page.keyboard.press('h');
      await page.keyboard.press('p');
      check('P opens the settings', await page.isVisible('#setWalk'), null);
      await page.click('#walkReset');
      const values = await page
        .locator('#setWalk input[type=range]')
        .evaluateAll((all) => all.map((one) => one.value));
      check('reset', same(values, ['1.7', '5', '120', '90', '0.5']), values);
      check('the walk goes on', (await walk()).isOn, null);
      await page.keyboard.press('Escape');
      const again = await walk();
      check('with the usual speed', again.isOn && again.speed === 120, again);
      await page.keyboard.press('Escape');
      await settle(page);
      const after = (await stateOf(page)).pose;
      check('Esc gives the view before back', same(after, before), [before, after]);
      check('nothing was edited', (await read.undoN(page)) === 0, null);
    },

    async walkEditing() {
      const page = await open3D();
      const walk = () =>
        page.evaluate(() => {
          const {isOn, x, y, yaw, pitch, altitude} = window.__kartograf.walk();
          return {isOn, x, y, yaw, pitch, altitude};
        });
      const isRibbon = () => page.isVisible('#toolStrip');
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(700);
      await page.keyboard.press('r');
      check('a walk takes no tool', !(await isRibbon()), await stateOf(page));
      await page.keyboard.press('e');
      await settle(page);
      const start = await walk();
      check('E brings the ribbon', await isRibbon(), null);
      check('the walk is still on', (await walk()).isOn, null);
      await ui.runCommand(page, 'raise');
      const box = await page.locator('#view3d').boundingBox();
      const at = [box.x + box.width * 0.4, box.y + box.height * 0.8];
      await page.mouse.move(...at);
      await page.mouse.down();
      await page.waitForTimeout(400);
      await page.mouse.up();
      await settle(page);
      check('a stroke is one step', (await read.undoN(page)) === 1, await read.undoN(page));
      check('the camera stands', same(await walk(), start), [start, await walk()]);
      await shot(page, 'map-camera-walk-editing');
      await page.keyboard.press('Control+z');
      check('undo', (await read.undoN(page)) === 0, null);
      await page.keyboard.press('Escape');
      check('Esc puts the brush down first', await isRibbon(), await stateOf(page));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      check('then goes on walking', !(await isRibbon()) && (await walk()).isOn, null);
      const back = await walk();
      check('without a jump', Math.hypot(back.x - start.x, back.y - start.y) < 1e-6, [start, back]);
      check('looking the same way', back.yaw === start.yaw && back.pitch === start.pitch, back);
      await page.keyboard.down('w');
      await page.waitForTimeout(300);
      await page.keyboard.up('w');
      check('the keys walk again', !same(await walk(), back), await walk());
      await page.keyboard.press('Escape');
      check('Esc leaves the walk', !(await walk()).isOn, null);
    },

    async walkEditingPair() {
      const page = await open3D();
      await page.keyboard.press('6');
      await whenBuilt(page);
      await ui.runCommand(page, 'river');
      const isWalking = () => page.evaluate(() => window.__kartograf.walk().isOn);
      const rivers = () => page.evaluate(() => window.__kartograf.riversN());
      const before = await rivers();
      const press = async (place) => {
        await page.mouse.click(...place);
        await settle(page);
      };
      const flat = await page.locator('#view').boundingBox();
      await press([flat.x + 200, flat.y + 200]);
      await page.keyboard.press('v');
      await press([flat.x + 200, flat.y + 200]);
      await press([flat.x + 260, flat.y + 230]);
      const scene = await page.locator('#view3d').boundingBox();
      const ground = [scene.x + scene.width * 0.2, scene.y + scene.height * 0.8];
      await press(ground);
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      await press([flat.x + 300, flat.y + 300]);
      check(
        'on foot the map beside it is only moved',
        (await stateOf(page)).space === 'scene',
        null,
      );
      await page.keyboard.press('e');
      await settle(page);
      await press([flat.x + 300, flat.y + 300]);
      const state = await stateOf(page);
      check('while editing it takes the focus', state.space === 'map', state);
      check('with its line', await page.isVisible('#lineActions'), state.tools);
      await page.click('#crossEdit');
      await page.click('[data-pane-bar="scene"] [data-pane-lock]');
      await press(ground);
      await ui.runCommand(page, 'raise');
      await press(ground);
      check('a protected view is not edited', (await read.undoN(page)) === 0, null);
      check('and says so', await page.isVisible('#blocked'), null);
      await page.click('[data-pane-bar="scene"] [data-pane-lock]');
      await press(ground);
      await settle(page);
      check('without the lock it is', (await read.undoN(page)) === 1, await read.undoN(page));
      await page.keyboard.press('Control+z');
      await shot(page, 'map-camera-walk-editing-pair');
      await page.click('#walkEditDone');
      await page.waitForTimeout(300);
      check('the button goes on walking', await isWalking(), null);
      check('no line was finished', (await rivers()) === before, await rivers());
      await page.keyboard.press('Escape');
      check('Esc leaves the walk', !(await isWalking()), null);
      check('both views stay', (await stateOf(page)).isPair, null);
    },

    async projectionPair() {
      const page = await open3D();
      await chooseCamera(page, 'parallelView');
      await page.keyboard.press('6');
      await whenBuilt(page);
      await page.click('#linkViews');
      const box = await page.locator('#view').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -500);
      await page.waitForTimeout(300);
      const {places} = await stateOf(page);
      check(
        'linked cameras agree',
        ['x', 'y', 'span'].every((key) => Math.abs(places.map[key] - places.scene[key]) < 0.02),
        places,
      );
      await page.keyboard.press('Shift+g');
      await page.waitForTimeout(500);
      await shot(page, 'map-camera-parallel-pair');
      const before = (await stateOf(page)).places.scene.span;
      await page.setViewportSize({width: 1000, height: 640});
      await page.waitForTimeout(300);
      const after = (await stateOf(page)).places;
      check('a new size keeps the view', Math.abs(after.scene.span - after.map.span) < 0.05, [
        before,
        after,
      ]);
      await page.click('#linkViews');
      await page.mouse.click(box.x + box.width + 120, box.y + 300);
      await settle(page);
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      await shot(page, 'map-camera-walk-from-parallel');
      await page.keyboard.press('Escape');
      await settle(page);
      const {pose} = await stateOf(page);
      check('a walk gives the projection back', pose.projection === 'parallel', pose);
    },

    /** 3D without perspective in a second browser window: it turns there, and the main window keeps the lens. */
    async projectionWindow() {
      const page = await open3D();
      await chooseCamera(page, 'parallelView');
      await page.keyboard.press('6');
      await whenBuilt(page);
      await page.click('#paneScene [data-pane-menu]');
      const [other] = await Promise.all([
        page.context().waitForEvent('page'),
        ui.chooseItem(page, 'Открыть в отдельном окне'),
      ]);
      await other.waitForTimeout(500);
      const before = (await stateOf(page)).pose;
      check('the lens goes with the view', before.projection === 'parallel', before);
      const box = await other.locator('#view3d').boundingBox();
      await other.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await other.mouse.down({button: 'middle'});
      await other.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, {steps: 5});
      await other.mouse.up({button: 'middle'});
      await other.mouse.wheel(0, -400);
      await other.waitForTimeout(500);
      const after = (await stateOf(page)).pose;
      check('it turns there', after.theta !== before.theta, [before, after]);
      check('and comes nearer', after.span < before.span, [before.span, after.span]);
      check('still without perspective', after.projection === 'parallel', after);
      await other.screenshot({path: `${process.argv[2]}/map-camera-parallel-window.png`});
      await other.close();
      await page.waitForTimeout(400);
      const back = (await stateOf(page)).pose;
      check('the same view at home', same(back, after), [after, back]);
    },

    /** Everything the camera adds to the interface, in English. */
    async english() {
      const page = await open3D({lang: 'en'});
      const russian = (text) => text.match(/.*[а-яё].*/gi);
      const inEnglish = async (name, selector) => {
        const words = await page.locator(selector).evaluate((box) => {
          const parts = [box, ...box.querySelectorAll('*')];
          const titles = parts.flatMap((part) =>
            ['title', 'aria-label', 'placeholder'].map((key) => part.getAttribute(key) || ''),
          );
          return [box.innerText, ...titles].join('\n');
        });
        check(`${name}: English`, words.trim() && !russian(words), russian(words));
      };
      await ui.runCommand(page, 'camera');
      await inEnglish('the menu', '#menuPopover');
      await page.keyboard.press('Escape');
      await chooseCamera(page, 'savedViews');
      await inEnglish('no views yet', '#viewsPanel');
      for (const name of ['Harbour', '']) {
        await page.fill('#viewsName', name);
        await page.click('#viewsAdd button');
        await settle(page);
      }
      await inEnglish('the message', '#toast');
      await page.click('#viewsList li button:last-child');
      await inEnglish('the menu of a view', '#menuPopover');
      await page.keyboard.press('Escape');
      await page.click('#travelPlay');
      await page.waitForTimeout(200);
      await page.click('#travelPlay');
      await inEnglish('a paused flight', '#viewsPanel');
      await shot(page, 'map-camera-english');
      await page.click('#travelStop');
      await ui.openSettings(page, 'setWalk');
      await inEnglish('the settings of a walk', '#setWalk');
      await page.keyboard.press('Escape');
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      await inEnglish('the walk', '#walkHud');
      await page.keyboard.press('e');
      await settle(page);
      await inEnglish('editing on the spot', '#walkEditBar');
      await page.keyboard.press('F1');
      await inEnglish('the guide', '#guideText');
    },
  });
})();
