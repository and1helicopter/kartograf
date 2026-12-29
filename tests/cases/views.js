// Five workspaces share a world. The 2D base returns after 3D and survives reloads.
const {chromium} = require('playwright');
const path = require('path');
const ui = require('../ui');
const {pathToFileURL} = require('url');

const MODE_COMMANDS = {
  map: 'viewMap',
  relief: 'viewRelief',
  height: 'viewHeight',
  biome: 'viewBiome',
};
const MODE_LABELS = ['Обычный', 'Тени рельефа', 'Высоты', 'Биомы'];
const MODE_LABELS_EN = ['Normal', 'Relief shading', 'Heights', 'Biomes'];
const UI_THEMES = ['teal', 'graphite', 'classic', 'parchment', 'fresh'];
const UI_MODES = ['light', 'dark'];
const STORAGE_KEY = 'kartograf.mode2d';
const LOAD_3D_TIMEOUT = 300000;

(async () => {
  const dir = process.argv[2];
  const threeLocal = process.argv[3];
  const pageUrl = pathToFileURL(path.join(dir, 'test.html')).href;
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', (r) =>
    r.fulfill({path: threeLocal, contentType: 'application/javascript'}),
  );
  const errors = [];
  const out = {};
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const check = (name, isOk, detail) => {
    if (!isOk) errors.push(`${name}: ${JSON.stringify(detail)}`);
  };

  const hideBanner = () =>
    page.evaluate(() => {
      document.getElementById('banner').hidden = true;
    });
  const openPage = async () => {
    await page.goto(pageUrl);
    await page.waitForTimeout(1200);
    await hideBanner();
  };
  const reloadPage = async () => {
    await page.reload();
    await page.waitForTimeout(1200);
    await hideBanner();
  };
  const wait3d = () =>
    page.waitForFunction(() => document.getElementById('load3d').hidden, null, {
      timeout: LOAD_3D_TIMEOUT,
    });

  // viewState() plus the pressed state of the view buttons, and of the ways of the map while their group is open
  const readState = () =>
    page.evaluate((modeCommands) => {
      const isPressed = (button) => button.getAttribute('aria-pressed') === 'true';
      const state = window.__kartograf.viewState();
      const modes = [...document.querySelectorAll('#toolList [data-command^="view"]')].filter(
        (button) => Object.values(modeCommands).includes(button.dataset.command),
      );
      return {
        keys: Object.keys(state).sort().join(','),
        view: state.view,
        mode2d: state.mode2d,
        v2d: isPressed(document.getElementById('v2d')),
        v3d: isPressed(document.getElementById('v3d')),
        hasModes: modes.length > 0,
        pressedModes: modes.filter(isPressed).map((button) => button.dataset.command),
      };
    }, MODE_COMMANDS);

  const expectState = async (label, view, mode2d) => {
    const state = await readState();
    const is3d = view === '3d';
    const isOk =
      state.keys === 'mode2d,view' &&
      state.view === view &&
      state.mode2d === mode2d &&
      state.v2d === !is3d &&
      state.v3d === is3d &&
      (is3d || !state.hasModes || state.pressedModes.join() === MODE_COMMANDS[mode2d]);
    check(label, isOk, state);
    return state;
  };

  // the four ways of the map stand in the strip of «Вид», inside the window
  const readSwitcher = async () => {
    await ui.openGroup(page, 'display');
    return page.evaluate((ids) => {
      const buttons = ids.map((id) => document.querySelector(`#toolList [data-command="${id}"]`));
      return {
        texts: buttons.map((button) => button.textContent.trim()),
        isShown: buttons.every((button) => {
          const {left, right} = button.getBoundingClientRect();
          return button.checkVisibility() && left >= 0 && right <= innerWidth;
        }),
      };
    }, Object.values(MODE_COMMANDS));
  };

  const checkSwitcher = async () => {
    const switcher = await readSwitcher();
    out.switcher = switcher;
    check('the ways of the map', switcher.texts.join() === MODE_LABELS.join(), switcher.texts);
    check('the ways are in the strip', switcher.isShown, switcher);
    await page.click('#modesBtn');
    const modes = await page
      .locator('#menuPopover [data-command]')
      .evaluateAll((items) => items.map((item) => item.dataset.command));
    check(
      'the list of modes',
      ['view2d', 'sketch', 'atlas'].every((id) => modes.includes(id)),
      modes,
    );
    await page.keyboard.press('Escape');
  };

  const checkModeClicks = async () => {
    for (const mode of ['relief', 'height', 'biome', 'map']) {
      await ui.setMapMode(page, mode);
      await page.waitForTimeout(300);
      await expectState(`AC-4 click ${mode}`, mode, mode);
      const hasLegend = await page.isVisible('#hLegend');
      check(`AC-4 height legend after ${mode}`, hasLegend === (mode === 'height'), hasLegend);
    }
  };

  const check3dReturn = async () => {
    await ui.setMapMode(page, 'height');
    await page.click('#v3d');
    await wait3d();
    out.in3d = await expectState('AC-5 in 3D', '3d', 'height');
    await page.click('#v2d');
    await page.waitForTimeout(300);
    await expectState('AC-5 back to 2D', 'height', 'height');
    check('AC-5 height legend after 3D', await page.isVisible('#hLegend'), null);
    await page.click('#v2d');
    await page.waitForTimeout(200);
    await expectState('AC-5 second #v2d click', 'height', 'height');
  };

  const setView = (v) => page.evaluate((value) => window.__kartograf.setView(value), v);

  const checkSetViewHook = async () => {
    await setView('relief');
    await expectState('AC-6 setView relief', 'relief', 'relief');
    await setView('3d');
    await wait3d();
    await expectState('AC-6 setView 3d', '3d', 'relief');
    await setView('biome');
    await expectState('AC-6 setView biome', 'biome', 'biome');
    await setView('map');
    await expectState('AC-6 setView map', 'map', 'map');
    const errorsBefore = errors.length;
    try {
      await setView('bogus');
    } catch (e) {
      errors.push('AC-6 setView bogus threw: ' + e.message);
    }
    await page.waitForTimeout(200);
    check('AC-6 setView bogus: no page error', errors.length === errorsBefore, null);
    await expectState('AC-6 setView bogus', 'map', 'map');
  };

  const takeThemeShots = async () => {
    await ui.setMapMode(page, 'height');
    await ui.openLayers(page);
    await page.check('#ctOn');
    await ui.closeStructure(page);
    for (const theme of UI_THEMES) {
      for (const mode of UI_MODES) {
        await page.evaluate(([id, m]) => window.__kartograf.setUi(id, m), [theme, mode]);
        await page.waitForTimeout(200);
        await page.locator('#toolStrip').screenshot({path: `${dir}/views_${theme}_${mode}.png`});
        check(`the ways fit (${theme}, ${mode})`, (await readSwitcher()).isShown);
      }
    }
    await page.evaluate(() => window.__kartograf.setUi('teal', 'auto'));
  };

  const readGuide = async (section, shot) => {
    await page.evaluate((s) => window.__kartograf.openGuide(s), section);
    await page.waitForTimeout(300);
    if (shot) await page.locator('#guideModal .dialog').screenshot({path: `${dir}/${shot}`});
    const text = await page.textContent('#guideText');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    return text;
  };

  const checkGuide = async () => {
    const viewsRu = await readGuide('views', 'views_guide_ru.png');
    const screenRu = await readGuide('screen');
    const ruWords = [
      '2D-карту',
      '3D',
      'Обычный',
      'Тени рельефа',
      'Высоты',
      'Биомы',
      'после 3D',
      'эскиз',
    ];
    check(
      'AC-11 guide views (ru)',
      ruWords.every((w) => viewsRu.includes(w)),
      viewsRu,
    );
    check('AC-11 guide modes (ru)', screenRu.includes('Пещеры'), null);
  };

  const checkEnglish = async () => {
    await page.evaluate(() => window.__kartograf.setLang('en'));
    await page.waitForTimeout(400);
    const english = await page.evaluate(() => ({
      v2d: document.getElementById('v2d').textContent.trim(),
      v3d: document.getElementById('v3d').textContent.trim(),
    }));
    out.english = english;
    check('AC-10 header (en)', english.v2d === '2D' && english.v3d === '3D', english);
    const {texts} = await readSwitcher();
    check('AC-10 the ways (en)', texts.join() === MODE_LABELS_EN.join(), texts);
    const viewsEn = await readGuide('views', 'views_guide_en.png');
    const screenEn = await readGuide('screen');
    const enWords = [
      'Map',
      '3D',
      'Normal',
      'Relief shading',
      'Heights',
      'Biomes',
      'after 3D',
      'sketch',
    ];
    check(
      'AC-11 guide views (en)',
      enWords.every((w) => viewsEn.includes(w)),
      viewsEn,
    );
    check('AC-11 guide modes (en)', screenEn.includes('Caves'), null);
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    await page.waitForTimeout(300);
  };

  const storedMode = () => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);

  const checkStoredMode = async () => {
    await ui.setMapMode(page, 'biome');
    check('AC-15 stored mode', (await storedMode()) === 'biome', await storedMode());
    await reloadPage();
    await expectState('AC-15 after reload', 'biome', 'biome');
    await page.evaluate((key) => localStorage.setItem(key, 'bogus'), STORAGE_KEY);
    await reloadPage();
    await expectState('AC-15 bogus stored mode', 'map', 'map');
    await setView('map');
  };

  const checkSketch = async () => {
    await ui.setMapMode(page, 'relief');
    await ui.openNewWorld(page);
    await page.click('[data-tpl="sketch"]');
    await page.click('#newMore > summary');
    await page.selectOption('#newSize', '1024');
    await page.fill('#newKm', '60');
    await page.click('#newCreate');
    if (await page.isVisible('#askModal')) await page.click('#askGo');
    await page.waitForTimeout(400);
    await hideBanner();
    const sketch = await page.evaluate(() => ({
      inSketch: window.__kartograf.inSketch(),
      view: window.__kartograf.viewState().view,
      v3dDisabled: document.getElementById('v3d').disabled,
      v2dDisabled: document.getElementById('v2d').disabled,
      v2dPressed: document.getElementById('v2d').getAttribute('aria-pressed'),
    }));
    out.sketch = sketch;
    const isOk =
      sketch.inSketch &&
      sketch.view === 'map' &&
      !sketch.v3dDisabled &&
      !sketch.v2dDisabled &&
      sketch.v2dPressed === 'false';
    check('AC-8 sketch state', isOk, sketch);
    check(
      'FR-16 sketch keeps the stored mode',
      (await storedMode()) === 'relief',
      await storedMode(),
    );
    await setView('height');
    await page.waitForTimeout(200);
    const toast = await page.textContent('#toast');
    check('AC-8 setView height refused', (await readState()).view === 'map', null);
    check(
      'AC-8 toast',
      (await page.isVisible('#toast')) && /Сначала постройте модель/.test(toast),
      toast,
    );
  };

  await openPage();
  await expectState('AC-5 fresh load', 'map', 'map');
  await checkSwitcher();
  await checkModeClicks();
  await check3dReturn();
  await checkSetViewHook();
  await takeThemeShots();
  await checkGuide();
  await checkEnglish();
  await checkStoredMode();
  await checkSketch();

  out.errors = errors;
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
