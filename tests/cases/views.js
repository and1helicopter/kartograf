// Five workspaces share a world. The 2D base returns after 3D and survives reloads.
const {chromium} = require('playwright');
const path = require('path');
const ui = require('../ui');
const {pathToFileURL} = require('url');

const MODE_BUTTONS = {map: 'vMap', relief: 'vRelief', height: 'vHeight', biome: 'vBiome'};
const MODE_LABELS = ['Обычный', 'Рельеф', 'Высоты', 'Биомы'];
const MODE_LABELS_EN = ['Normal', 'Relief', 'Heights', 'Biomes'];
const MODE_TITLES = [
  'Обычный вид: цвета местности с тенями рельефа',
  'Только форма земли: тени и склоны без цвета биомов',
  'Окраска по высоте со шкалой',
  'Только природные зоны: где какой биом',
];
const UI_THEMES = ['graphite', 'classic', 'parchment', 'fresh'];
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

  // viewState() plus the pressed state of every view button
  const readState = () =>
    page.evaluate((modeButtons) => {
      const isPressed = (id) => document.getElementById(id).getAttribute('aria-pressed') === 'true';
      const state = window.__kartograf.viewState();
      return {
        keys: Object.keys(state).sort().join(','),
        view: state.view,
        mode2d: state.mode2d,
        v2d: isPressed('v2d'),
        v3d: isPressed('v3d'),
        pressedModes: Object.values(modeButtons).filter(isPressed),
      };
    }, MODE_BUTTONS);

  const expectState = async (label, view, mode2d) => {
    const state = await readState();
    const is3d = view === '3d';
    const isOk =
      state.keys === 'mode2d,view' &&
      state.view === view &&
      state.mode2d === mode2d &&
      state.v2d === !is3d &&
      state.v3d === is3d &&
      state.pressedModes.join() === MODE_BUTTONS[mode2d];
    check(label, isOk, state);
    return state;
  };

  // every switcher button lies inside the group on the stage and inside the viewport, and its label is not cut
  const switcherProblems = () =>
    page.evaluate(() => {
      const panel = document.getElementById('viewModes').getBoundingClientRect();
      const problems = [];
      for (const button of document.querySelectorAll('#viewModes button')) {
        const box = button.getBoundingClientRect();
        const isInside =
          box.left >= panel.left - 0.5 &&
          box.right <= panel.right + 0.5 &&
          box.top >= panel.top - 0.5 &&
          box.bottom <= panel.bottom + 0.5 &&
          box.left >= 0 &&
          box.right <= window.innerWidth;
        if (!isInside || button.scrollWidth > button.clientWidth) problems.push(button.id);
      }
      return problems;
    });

  const checkTopBar = async () => {
    const topBar = await page.evaluate(() => {
      const group = document.querySelector('.strip .spaces[aria-label="Вид карты"]');
      const buttons = group ? [...group.querySelectorAll('button')] : [];
      const strip = document.querySelector('.strip');
      return {
        ids: buttons.map((b) => b.id),
        texts: buttons.map((b) => b.textContent.trim()),
        modesInStrip: ['vMap', 'vRelief', 'vHeight', 'vBiome'].filter((id) =>
          strip.querySelector('#' + id),
        ),
        title2d: document.getElementById('v2d').title,
      };
    });
    out.topBar = topBar;
    check(
      'AC-1 top bar buttons',
      topBar.ids.join() === 'v2d,v3d,vSketch,vAtlas,vCaves',
      topBar.ids,
    );
    check(
      'AC-1 top bar texts',
      topBar.texts.join() === '2D-карта,3D-карта,Эскиз,Схема,Пещеры',
      topBar.texts,
    );
    check('AC-1 no mode buttons in the top bar', topBar.modesInStrip.length === 0, topBar);
    check('AC-1 #v2d title', /Рельеф/.test(topBar.title2d) && /карте/.test(topBar.title2d), topBar);
  };

  const checkSwitcher = async () => {
    const switcher = await page.evaluate(() => {
      const group = document.getElementById('viewModes');
      const stage = document.getElementById('stage');
      const buttons = [...group.querySelectorAll('button')];
      return {
        isOnStage: stage.contains(group) && !group.closest('.popover'),
        role: group.getAttribute('role'),
        label: group.getAttribute('aria-label'),
        hasSeg: group.classList.contains('seg'),
        hasStyle: !!group.closest('[style]') || buttons.some((b) => b.hasAttribute('style')),
        ids: buttons.map((b) => b.id),
        texts: buttons.map((b) => b.textContent.trim()),
        titles: buttons.map((b) => b.title),
      };
    });
    out.switcher = switcher;
    const isGroupOk =
      switcher.isOnStage &&
      switcher.role === 'group' &&
      switcher.label === 'Режим карты' &&
      switcher.hasSeg &&
      !switcher.hasStyle;
    check('AC-2 switcher group', isGroupOk, switcher);
    check(
      'AC-2 switcher ids',
      switcher.ids.join() === Object.values(MODE_BUTTONS).join(),
      switcher,
    );
    check('AC-2 switcher texts', switcher.texts.join() === MODE_LABELS.join(), switcher.texts);
    check('AC-2 switcher titles', switcher.titles.join() === MODE_TITLES.join(), switcher.titles);
    check('AC-2 switcher visible', await page.isVisible('#viewModes'), null);
    check(
      'AC-7 viewState hook',
      await page.evaluate(() => typeof window.__kartograf.viewState === 'function'),
      null,
    );
  };

  const checkModeClicks = async () => {
    for (const mode of ['relief', 'height', 'biome', 'map']) {
      await page.click('#' + MODE_BUTTONS[mode]);
      await page.waitForTimeout(300);
      await expectState(`AC-4 click ${mode}`, mode, mode);
      const hasLegend = await page.isVisible('#hLegend');
      check(`AC-4 height legend after ${mode}`, hasLegend === (mode === 'height'), hasLegend);
    }
  };

  const check3dReturn = async () => {
    await page.click('#vHeight');
    await page.click('#v3d');
    await wait3d();
    out.in3d = await expectState('AC-5 in 3D', '3d', 'height');
    check('AC-5 switcher hidden in 3D', !(await page.isVisible('#viewModes')), null);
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
    await page.click('#vHeight');
    await ui.openLayers(page);
    await page.check('#ctOn');
    await ui.closeLayers(page);
    for (const theme of UI_THEMES) {
      for (const mode of UI_MODES) {
        await page.evaluate(([id, m]) => window.__kartograf.setUi(id, m), [theme, mode]);
        await page.waitForTimeout(200);
        await page.locator('.viewbar').screenshot({path: `${dir}/views_${theme}_${mode}.png`});
        const problems = await switcherProblems();
        check(`AC-3 switcher fits (${theme}, ${mode})`, problems.length === 0, problems);
      }
    }
    await page.evaluate(() => window.__kartograf.setUi('graphite', 'auto'));
    await page.setViewportSize({width: 820, height: 880});
    await page.waitForTimeout(400);
    await page.locator('.viewbar').screenshot({path: `${dir}/views_narrow.png`});
    check('AC-3 switcher fits (820 px)', (await switcherProblems()).length === 0, null);
    await page.setViewportSize({width: 1400, height: 880});
    await page.waitForTimeout(300);
    await page.locator('.strip').screenshot({path: `${dir}/views_strip.png`});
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
    const ruWords = ['2D-карта', '3D', 'Обычный', 'Рельеф', 'Высоты', 'Биомы', 'после 3D', 'эскиз'];
    check(
      'AC-11 guide views (ru)',
      ruWords.every((w) => viewsRu.includes(w)),
      viewsRu,
    );
    check('AC-11 guide top strip (ru)', screenRu.includes('Пещеры'), null);
  };

  const checkEnglish = async () => {
    await page.evaluate(() => window.__kartograf.setLang('en'));
    await page.waitForTimeout(400);
    const english = await page.evaluate(() => ({
      v2d: document.getElementById('v2d').textContent.trim(),
      v3d: document.getElementById('v3d').textContent.trim(),
      modes: [...document.querySelectorAll('#viewModes button')].map((b) => b.textContent.trim()),
      label: document.getElementById('viewModes').getAttribute('aria-label'),
      title2d: document.getElementById('v2d').title,
    }));
    out.english = english;
    check('AC-10 top bar (en)', english.v2d === '2D map' && english.v3d === '3D map', english);
    check('AC-10 switcher (en)', english.modes.join() === MODE_LABELS_EN.join(), english);
    check('AC-10 switcher label (en)', english.label === 'Map mode', english);
    check('AC-10 #v2d title (en)', /Normal/.test(english.title2d), english);
    await page.locator('.viewbar').screenshot({path: `${dir}/views_en.png`});
    const viewsEn = await readGuide('views', 'views_guide_en.png');
    const screenEn = await readGuide('screen');
    const enWords = ['Map', '3D', 'Normal', 'Relief', 'Heights', 'Biomes', 'after 3D', 'sketch'];
    check(
      'AC-11 guide views (en)',
      enWords.every((w) => viewsEn.includes(w)),
      viewsEn,
    );
    check('AC-11 guide top strip (en)', screenEn.includes('Caves'), null);
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    await page.waitForTimeout(300);
  };

  const storedMode = () => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);

  const checkStoredMode = async () => {
    await page.click('#vBiome');
    check('AC-15 stored mode', (await storedMode()) === 'biome', await storedMode());
    await reloadPage();
    await expectState('AC-15 after reload', 'biome', 'biome');
    await page.evaluate((key) => localStorage.setItem(key, 'bogus'), STORAGE_KEY);
    await reloadPage();
    await expectState('AC-15 bogus stored mode', 'map', 'map');
    await setView('map');
  };

  const checkSketch = async () => {
    await page.click('#vRelief');
    await page.click('#newBtn');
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
      sketch.v2dPressed === 'false' &&
      (await page.getAttribute('#vSketch', 'aria-pressed')) === 'true';
    check('AC-8 sketch state', isOk, sketch);
    check('AC-8 switcher hidden in sketch', !(await page.isVisible('#viewModes')), null);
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
  await checkTopBar();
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
