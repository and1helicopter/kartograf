// The save marks of the header on simulated storage: every state is whole at every width, beside a short name and all
// the commands; the line about the copy for recovery tells the time of the last known copy and never promises more.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

/** What does not fit in the header: runs in the page. */
function headerFaults() {
  const header = document.getElementById('header');
  const faults = [];
  const isOver = (box, name) => {
    const over = box.scrollWidth - box.clientWidth;
    if (over > 0) faults.push(`${name}: ${over} px too wide`);
  };
  for (let box = document.querySelector('.savestates'); box; box = box.parentElement)
    isOver(box, box.id || box.className || box.tagName);
  isOver(document.getElementById('mapName'), 'mapName');
  for (const mark of header.querySelectorAll('.savestate')) {
    if (!mark.checkVisibility()) continue;
    const text = document.createRange();
    text.selectNodeContents(mark);
    const {right} = text.getBoundingClientRect();
    for (let box = mark; box !== header.parentElement; box = box.parentElement) {
      const over = right - box.getBoundingClientRect().right;
      if (over > 0.5) faults.push(`${mark.id} leaves ${box.id || box.className}: ${over}`);
    }
  }
  const shown = [...header.querySelectorAll('button, input, .savestate, .brand')]
    .filter((item) => item.checkVisibility() && item.getBoundingClientRect().width)
    .map((item) => ({item, box: item.getBoundingClientRect()}))
    .sort((a, b) => a.box.left - b.box.left);
  shown.forEach(({item, box}, k) => {
    if (box.left < 0 || box.right > window.innerWidth) faults.push(`${item.id} is outside`);
    const next = shown[k + 1];
    if (next && next.box.left < box.right - 0.5) faults.push(`${item.id} covers ${next.item.id}`);
  });
  return faults;
}

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {markOf, waitForMark, setFake, rename, stroke, saveBy, dialogText} = steps;
  const open = (options) => steps.openOnFake(session, options);
  const FILE = 'долина.kartograf.json';
  const TIME = /\d\d:\d\d/;
  // the usual windows, and both sides of the widths where the header becomes shorter
  const WIDTHS = [
    [960, 800],
    [1049, 800],
    [1050, 800],
    [1274, 800],
    [1275, 800],
    [1366, 768],
    [1920, 1080],
  ];
  const onFake = (page, work) => page.evaluate((name) => window.__fake[name](), work);
  const copyLine = (page) =>
    page.evaluate(() => {
      const line = document.getElementById('fileState');
      return {text: line.hidden ? '' : line.textContent, tip: line.title};
    });
  const waitForCopy = (page, state) =>
    page.waitForFunction((wanted) => window.__kartograf.saveInfo().state === wanted, state);

  /** Goes through all the states of a save; `look` sees each of them. */
  async function eachState(page, look) {
    const state = async (name) => {
      await settle(page);
      const mark = await page.getAttribute('#saveState', 'data-mark');
      check(`${name} is reached`, mark === name, mark);
      await look(name);
    };
    await rename(page, 'Долина');
    await state('changed');
    await stroke(page, 300, 300);
    await saveBy(page, 'file', FILE);
    await page.waitForFunction(() => window.__fake.writes === 1);
    await waitForCopy(page, 'saved');
    await state('saved');
    await page.click('#undoBtn');
    await waitForCopy(page, 'saved');
    if ((await page.getAttribute('#saveState', 'data-mark')) === 'away') await state('away');
    await rename(page, 'Долина 2');
    await rename(page, 'Долина');
    await onFake(page, 'hold');
    await page.keyboard.press('Control+S');
    await page.waitForTimeout(300);
    await state('saving');
    await onFake(page, 'release');
    await page.waitForFunction(() => window.__fake.writes === 2);
    await setFake(page, {writeError: 'QuotaExceededError'});
    await rename(page, 'Долина 2');
    await rename(page, 'Долина');
    await page.keyboard.press('Control+S');
    await page.click('#failGoOn');
    await waitForCopy(page, 'saved');
    await state('failed');
    await setFake(page, {writeError: '', dbError: 'QuotaExceededError'});
    await saveBy(page, 'download', '', 'Control+Shift+S');
    await page.waitForTimeout(300);
    await state('requested');
    // both are refused: the longest pair of texts
    await setFake(page, {writeError: 'QuotaExceededError'});
    await rename(page, 'Долина 2');
    await rename(page, 'Долина');
    await waitForCopy(page, 'failed');
    await saveBy(page, 'file', 'b.json', 'Control+Shift+S');
    await page.click('#failGoOn');
    await state('failed');
  }

  /** A copy of the open map stands for a region: nothing is generated here. */
  async function openRegion(page) {
    await page.evaluate(() => {
      const app = window.__kartograf;
      const world = {...app.world(), sketch: undefined, atlas: undefined};
      const rect = {x: 0, y: 0, size: world.N};
      app.regions().push({...structuredClone(world), kind: 'region', name: 'Проба', rect});
    });
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Проба');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#backWorld', {state: 'visible'});
    await settle(page);
  }

  /** @param {{lang: string, ratio?: number, isRegion?: boolean, font?: string}} options `font` of the menu, px */
  async function header({lang, ratio = 1, isRegion = false, font = ''}) {
    const page = await open({lang, deviceScaleFactor: ratio});
    if (font) {
      await ui.openSettings(page, 'setFrame');
      await page.selectOption('#opt-fontMenu', font);
      await page.keyboard.press('Escape');
    }
    if (isRegion) await openRegion(page);
    const home = page.viewportSize();
    let index = 0;
    await eachState(page, async (state) => {
      index++;
      for (const [width, height] of WIDTHS)
        for (const theme of ['light', 'dark']) {
          await page.setViewportSize({width, height});
          await page.evaluate((look) => (document.documentElement.dataset.theme = look), theme);
          await settle(page);
          const name = `${isRegion ? 'region-' : ''}${font && `font${font}-`}${lang}-${width}-${ratio}-${theme}-${index}-${state}`;
          const faults = await page.evaluate(headerFaults);
          check(name, !faults.length, faults.length ? faults : await markOf(page));
          if (process.env.HEAD_SHOTS)
            await page.screenshot({
              path: `${process.argv[2]}/${name}.png`,
              clip: {x: 0, y: 0, width, height: 40},
            });
        }
      await page.setViewportSize(home);
      await settle(page);
    });
  }

  /** A copy that was made is not lost with a refusal of the next one, and does not hold the edits made since. */
  async function copies() {
    const page = await open({size: [1920, 1080]});
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await waitForCopy(page, 'saved');
    let line = await copyLine(page);
    check('a copy tells its time', /^Есть копия.*\d\d:\d\d$/.test(line.text), line);
    check('and so does its tooltip', TIME.test(line.tip), line);
    await page.setViewportSize({width: 1366, height: 768});
    await settle(page);
    line = await copyLine(page);
    check('a narrower window keeps the time', TIME.test(line.text), line);
    await page.setViewportSize({width: 1920, height: 1080});

    await setFake(page, {dbError: 'QuotaExceededError', writeError: 'QuotaExceededError'});
    await stroke(page, 260, 300);
    await waitForCopy(page, 'failed');
    line = await copyLine(page);
    check('a refusal keeps the earlier copy', /прежняя: \d\d:\d\d$/.test(line.text), line);
    check('and says what it lacks', /более поздних правок в ней нет/.test(line.tip), line);
    await shot(page, 'save-marks-refused');
    await saveBy(page, 'file', FILE);
    await page.waitForSelector('#failModal:not([hidden])');
    const text = await dialogText(page, 'failModal');
    check('the dialog names the same copy', /Последняя известная копия/.test(text), text);
    check('and does not deny it', !/только в открытой карте/.test(text), text);
    await shot(page, 'save-marks-both');
    await page.click('#failGoOn');
    await ui.runFromMenu(page, 'file', 'keptMaps');
    await page.waitForTimeout(250);
    const told = await page.innerText('#recoveryCopy');
    check('and so does «Восстановление»', told === line.tip, told);
    await shot(page, 'save-marks-recovery');
    await page.keyboard.press('Escape');

    await setFake(page, {dbError: ''});
    await rename(page, 'Долина 2');
    await waitForCopy(page, 'saved');
    line = await copyLine(page);
    check('the next copy ends the warning', /^Есть копия/.test(line.text), line);
  }

  /** A refused background copy and an emergency one of the same edits that the browser has taken. */
  async function emergency() {
    const page = await open({size: [1920, 1080]});
    await rename(page, 'Долина');
    await setFake(page, {dbError: 'QuotaExceededError', writeError: 'QuotaExceededError'});
    await stroke(page, 300, 300);
    await waitForCopy(page, 'failed');
    await setFake(page, {dbError: ''});
    await saveBy(page, 'file', FILE);
    await page.waitForSelector('#failModal:not([hidden])');
    const text = await dialogText(page, 'failModal');
    check('the emergency copy is told', /Аварийная копия сохранена/.test(text), text);
    await page.click('#failGoOn');
    await settle(page);
    const line = await copyLine(page);
    check('and the header agrees', /^Есть копия/.test(line.text), line);
  }

  /** «Отменить» and «Повторить» are a walk, as in the timeline; an edit that is no step stays unsaved. */
  async function walking() {
    const page = await open();
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await page.click('#undoBtn');
    await settle(page);
    let mark = await markOf(page);
    check('undo is another step', mark.state === 'Открыт другой шаг', mark);
    await page.click('#redoBtn');
    await settle(page);
    mark = await markOf(page);
    check('redo is the saved state again', mark.state === 'Сохранён', mark);
    await rename(page, 'Долина 2');
    await page.click('#undoBtn');
    await settle(page);
    await page.click('#redoBtn');
    await settle(page);
    mark = await markOf(page);
    check('a new name stays unsaved', mark.state === 'Изменён', mark);
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    await stroke(page, 260, 300);
    await page.click('#undoBtn');
    await settle(page);
    mark = await markOf(page);
    check('so does an edit taken back', mark.state === 'Изменён', mark);

    // «Сохранить» during a write: the step that is open by then is written too
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохранён');
    await page.click('#redoBtn');
    await waitForMark(page, 'Открыт другой шаг');
    const {writes} = await steps.diskOf(page);
    await onFake(page, 'hold');
    await page.keyboard.press('Control+S');
    await waitForMark(page, 'Сохраняю…');
    await page.click('#undoBtn');
    await page.keyboard.press('Control+S');
    await onFake(page, 'release');
    await waitForMark(page, 'Сохранён');
    check('and is saved', (await steps.diskOf(page)).writes === writes + 2);
  }

  /** While a project is held, every attempt to edit is answered in one place. */
  async function reason() {
    const page = await open();
    await rename(page, 'Долина');
    await stroke(page, 300, 300);
    await waitForCopy(page, 'saved');
    await page.waitForTimeout(200);
    const told = () =>
      page.evaluate(() =>
        ['toast', 'blockedText']
          .map((id) => document.getElementById(id))
          .filter((note) => note.checkVisibility() && /закрывается/.test(note.textContent))
          .map(({id}) => id),
      );
    await onFake(page, 'holdDb');
    await ui.runFromMenu(page, 'file', 'closeProject');
    await page.click('#askGo');
    await page.waitForTimeout(700);
    check('the wait is told once', (await told()).length === 1, await told());
    await page.mouse.click(...(await read.screenOf(page, 220, 330)));
    await settle(page);
    check('a press is answered once', (await told()).join() === 'blockedText', await told());
    await page.fill('#mapName', 'Другое');
    await settle(page);
    check('and so is a name', (await told()).join() === 'toast', await told());
    await onFake(page, 'releaseDb');
    await page.waitForSelector('#startPage:not([hidden])');
    check('nothing is told after that', !(await page.isVisible('#blocked')));
  }

  await run({
    ru: () => header({lang: 'ru'}),
    en: () => header({lang: 'en'}),
    ruDense: () => header({lang: 'ru', ratio: 1.25}),
    enDense: () => header({lang: 'en', ratio: 1.25}),
    ruRegion: () => header({lang: 'ru', isRegion: true}),
    enRegion: () => header({lang: 'en', isRegion: true}),
    ruLarge: () => header({lang: 'ru', font: '16'}),
    enLarge: () => header({lang: 'en', font: '16'}),
    copies,
    emergency,
    walking,
    reason,
  });
})();
