// «Восстановление» on simulated storage: copies beside the last save, what differs, a copy as a project of its own with
// its camera, tool and started line, records of the build before this one, and what a restart brings back.
const {startSession, settle, read} = require('../session');
const steps = require('../saving-steps');
const ui = require('../ui');

/** Runs in the page: the databases as 0.0.0.10 leaves them, with a map that is open and one that was replaced. */
function seedOldRecords(databases) {
  const size = 64;
  const map = (name, rise) => ({
    ...{kind: 'world', id: `old-${rise}`, name, vscale: 1, manual: false, exportTarget: 'unity'},
    ...{style: null, N: size, km: 10, latN: 50, latS: 40, seed: 7, blend: 0, rect: null},
    detailAmp: 0,
    elev: new Float32Array(size * size).fill(rise),
    biome: new Uint8Array(size * size).fill(3),
    ...{rivers: [], roads: [], pois: [], cliffs: [], canyons: [], plots: [], zones: [], lakes: []},
    ...{vegZones: [], vegBiome: {}, towns: [], proposals: [], sketch: null, ref: null},
    savedViews: [],
  });
  const record = (name, rise) => ({
    ...{v: 2, at: 1000, dirty: true, world: map(name, rise), regions: [], active: -1},
  });
  const maps = new Map([
    ['current', record('Старая открытая', 100)],
    ['kept:5', record('Старая заменённая', 300)],
    ['kept-index', [{key: 'kept:5', name: 'Старая заменённая', at: 5, N: size, regions: 0}]],
  ]);
  databases.set('kartograf', new Map([['maps', maps]]));
}

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {waitForMark, setFake, rename, stroke, reload, saveBy} = steps;
  const FILE = 'долина.kartograf.json';
  const LINE = [
    [230, 200],
    [250, 240],
    [262, 290],
  ];
  const nameOf = (page) => page.inputValue('#mapName');
  const zoomOf = (page) => page.evaluate(() => window.__kartograf.zoom());
  const counts = (page) => page.evaluate(() => window.__kartograf.state());
  const pressAt = async (page, points) => {
    for (const at of points) await page.mouse.click(...(await read.screenOf(page, ...at)));
    await settle(page);
  };
  const openRecovery = async (page) => {
    await ui.runFromMenu(page, 'file', 'keptMaps');
    await page.waitForTimeout(250); // the list of the last visit is replaced when the databases have answered
  };
  /** The row of a copy, found by the words in its line. */
  const rowOf = (page, text) => page.locator('#recoveryList .projrow', {hasText: text}).first();
  const detailsOf = async (page, row) => {
    // the list remembers whose details were open
    const button = row.locator('text="Подробнее"');
    if ((await button.getAttribute('aria-expanded')) === 'false') await button.click();
    const details = row.locator('.copydetails');
    await details.locator('text="Удалить…"').waitFor();
    return details.innerText();
  };

  /** A saved project, a stroke and a started road after it, and an emergency copy of that state. */
  async function withEmergencyCopy() {
    const page = await steps.openOnFake(session);
    await rename(page, 'Долина');
    await saveBy(page, 'file', FILE);
    await waitForMark(page, 'Сохранён');
    await stroke(page, 300, 300);
    await ui.pickTool(page, 'road');
    await ui.setSlider(page, 'dW', 24);
    await ui.closeProps(page);
    await pressAt(page, LINE);
    await setFake(page, {writeError: 'QuotaExceededError'});
    await page.keyboard.press('Control+S');
    await page.waitForSelector('#failModal:not([hidden])');
    await page.click('#failGoOn');
    await setFake(page, {writeError: ''});
    await settle(page);
    return page;
  }

  await run({
    /** Journeys 12 and 32: the last save, and what the copy has besides it. */
    async compare() {
      const page = await withEmergencyCopy();
      await openRecovery(page);
      const saved = await page.innerText('#recoverySaved');
      check(
        'the last save is told above',
        saved.includes('«Долина»') && saved.includes(FILE),
        saved,
      );
      const row = rowOf(page, 'Аварийная копия');
      const line = await row.locator('.projtext small').innerText();
      check('a row has its time and size', /\d\d:\d\d/.test(line) && /МБ/.test(line), line);
      check('and a picture', (await row.locator('img').count()) === 1);
      const text = await detailsOf(page, row);
      check('it is compared with the save', text.includes('с последним сохранением'), text);
      check('the changed ground has a share', /отличается на .*%/.test(text), text);
      check('the started road is told', /Дорог.*: начато, точек 3/.test(text), text);
      await shot(page, 'recovery-compare');

      await row.locator('text="Удалить…"').click();
      await page.click('#askGo');
      await page.waitForTimeout(200);
      check('a copy is deleted after a question', (await row.count()) === 0, null);
    },

    /** Journey 32: the copy opens with its camera, tool, values and line; its source stays. */
    async openCopy() {
      const page = await withEmergencyCopy();
      const zoom = await zoomOf(page);
      const stored = () =>
        page.evaluate(() => {
          const {copies, data} = Object.fromEntries(
            window.__fake.databases.get('kartograf-projects'),
          );
          const [{id}] = [...copies.values()];
          const {world} = data.get(id);
          return `${world.name} ${world.elev.length} ${world.elev.reduce((sum, one) => sum + one, 0)}`;
        });
      const before = await stored();
      const {roads} = await counts(page);
      // another state of the page: the line is dropped, another tool and another place
      await page.keyboard.press('Escape');
      await ui.pickTool(page, 'select');
      await page.keyboard.press('+');
      await openRecovery(page);
      const row = rowOf(page, 'Аварийная копия');
      await row.locator('text="Открыть копией"').click();
      await page.waitForSelector('#askModal:not([hidden])');
      check('the outgoing project is asked about', await page.isVisible('#askSave'));
      await page.click('#askGo');
      await page.waitForFunction(() => /копия/.test(document.getElementById('mapName').value));
      await settle(page);
      check('the name says that it is a copy', (await nameOf(page)) === 'Долина (копия)');
      check('it has no place', (await steps.markOf(page)).state === 'Изменён');
      check('the tool is back', (await page.evaluate(() => window.__kartograf.tool())) === 'road');
      const width = await page.evaluate(() => window.__kartograf.brush().roadW);
      check('with its value', width === 24, width);
      const now = await zoomOf(page);
      check('and the camera', Math.abs(now / zoom - 1) < 0.01, [zoom, now]);
      await shot(page, 'recovery-opened');
      await pressAt(page, [[270, 330]]);
      await page.keyboard.press('Enter');
      await settle(page);
      check('the line goes on', (await counts(page)).roads === roads + 1, await counts(page));
      check('the source is as it was', (await stored()) === before, before);
      await page.keyboard.press('Control+S');
      await page.waitForSelector('#saveWays [data-way]'); // the project is prepared first
      check('the next save asks for a place', await page.isVisible('#saveModal'));
      const files = (await steps.diskOf(page)).files;
      check('the earlier file is untouched', files[FILE] === 'Долина', files);
      await page.keyboard.press('Escape');
      await openRecovery(page);
      check('the copy is still in the list', (await rowOf(page, 'Аварийная копия').count()) === 1);
      check('and the replaced map too', (await rowOf(page, 'Заменённая карта').count()) === 1);
    },

    /** Records of 0.0.0.10: the open map and a replaced one. */
    async oldRecords() {
      const page = await steps.openOnFake(session, {fake: {seed: seedOldRecords}});
      check('the open map of the old build is here', (await nameOf(page)) === 'Старая открытая');
      const versions = await page.evaluate(() => window.__fake.versions);
      check('the old database keeps its version', versions.kartograf === 1, versions);
      await openRecovery(page);
      const row = rowOf(page, 'Старая заменённая');
      check('the replaced one is in the list', (await row.count()) === 1);
      await row.locator('text="Подробнее"').click();
      await row.locator('text="Открыть вместо текущего"').click();
      await page.click('#askGo');
      await page.waitForFunction(
        () => document.getElementById('mapName').value === 'Старая заменённая',
      );
      const height = await page.evaluate(() => window.__kartograf.heightAt(10, 10));
      check('it opens with its own ground', height === 300, height);
      await openRecovery(page);
      check('and stays in the list', (await rowOf(page, 'Старая заменённая').count()) === 1);
    },

    /** A restart brings the tool, its values, the camera and the started line back; each can be turned off. */
    async restart() {
      const page = await steps.openOnFake(session);
      await rename(page, 'Долина');
      await ui.pickTool(page, 'road');
      await ui.closeProps(page);
      await page.keyboard.press('+');
      await pressAt(page, LINE);
      const zoom = await zoomOf(page);
      await page.waitForTimeout(2200);
      await reload(page);
      const state = () => page.evaluate(() => window.__kartograf.tool());
      check('the tool is back', (await state()) === 'road', await state());
      const now = await zoomOf(page);
      check('the camera too', Math.abs(now / zoom - 1) < 0.01, [zoom, now]);
      const {roads} = await counts(page);
      await page.keyboard.press('Enter');
      await settle(page);
      check('the line was in hand', (await counts(page)).roads === roads + 1);

      await ui.openSettings(page, 'setSaving');
      await page.uncheck('[data-part="session-tools"]');
      await shot(page, 'recovery-settings');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(2200);
      await reload(page);
      check('without tools «Выбор» is in hand', (await state()) === 'select', await state());
    },

    /** A refusal of the browser leaves the copy in its list and says why; both databases. */
    async deleting() {
      const page = await withEmergencyCopy();
      await page.keyboard.press('Escape');
      await ui.openNewWorld(page);
      await page.fill('#newName', 'Другая');
      await page.click('#newCreate');
      await page.click('#askGo');
      await page.waitForFunction(() => document.getElementById('mapName').value === 'Другая');
      await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
      await openRecovery(page);
      const toast = () => page.textContent('#toast');
      for (const kind of ['Заменённая карта', 'Аварийная копия']) {
        const row = rowOf(page, kind);
        const remove = async (dbError) => {
          await setFake(page, {dbError});
          await row.locator('text="Удалить…"').click();
          await page.click('#askGo');
          await page.waitForTimeout(300);
        };
        await detailsOf(page, row);
        await remove('InvalidStateError');
        check(
          `${kind}: the reason is told`,
          /осталась в списке/.test(await toast()),
          await toast(),
        );
        check(`${kind}: it is still there`, (await row.count()) === 1);
        await page.keyboard.press('Escape');
        await openRecovery(page);
        check(`${kind}: and in the database`, (await row.count()) === 1);
        await detailsOf(page, row);
        await remove('');
        check(`${kind}: the next try works`, (await row.count()) === 0);
      }
    },

    /** Two saves of one map have the same id inside: a copy of the first never writes over the second. */
    async siblings() {
      const page = await withEmergencyCopy(); // made while the place was FILE
      const OTHER = 'вторая.kartograf.json';
      await page.keyboard.press('Escape');
      await rename(page, 'Вторая');
      await saveBy(page, 'file', OTHER, 'Control+Shift+S');
      await waitForMark(page, 'Сохранён');
      const openInstead = async () => {
        await openRecovery(page);
        const row = rowOf(page, 'Аварийная копия');
        const text = await detailsOf(page, row);
        await row.locator('text="Открыть вместо текущего"').click();
        const question = page.locator('#askModal:not([hidden]), #projectsModal[hidden]');
        await question.first().waitFor({state: 'attached'});
        if (await page.isVisible('#askModal')) await page.click('#askGo');
        await page.waitForSelector('#projectsModal', {state: 'hidden'});
        await settle(page);
        return text;
      };
      const text = await openInstead();
      check('it is compared with the save of its own place', /Земля отличается/.test(text), text);
      check('the copy is open', (await nameOf(page)) === 'Долина', await nameOf(page));
      check('the place is told', /спросит, куда/.test(await page.textContent('#toast')));
      await page.keyboard.press('Control+S');
      await page.waitForTimeout(400);
      check('the next save asks for a place', await page.isVisible('#saveModal'));
      let {files} = await steps.diskOf(page);
      check('the second file is untouched', files[OTHER] === 'Вторая', files);
      await page.keyboard.press('Escape');

      // a copy made at the present place goes back there
      await saveBy(page, 'file', 'третья.kartograf.json');
      await waitForMark(page, 'Сохранён');
      await openRecovery(page);
      await detailsOf(page, rowOf(page, 'Аварийная копия'));
      await rowOf(page, 'Аварийная копия').locator('text="Удалить…"').click();
      await page.click('#askGo');
      await page.waitForTimeout(200);
      await page.keyboard.press('Escape');
      await rename(page, 'Третья');
      await setFake(page, {writeError: 'QuotaExceededError'});
      await page.keyboard.press('Control+S');
      await page.click('#failGoOn');
      await setFake(page, {writeError: ''});
      await openInstead();
      await page.keyboard.press('Control+S');
      await waitForMark(page, 'Сохранён');
      ({files} = await steps.diskOf(page));
      const isBack = files['третья.kartograf.json'] === 'Третья';
      check('a copy of this place saves there without a question', isBack, files);
    },

    /** A file of the first format is kept as it was before anything is converted. */
    async oldFormat() {
      const page = await steps.openOnFake(session);
      await page.evaluate(() => {
        const size = 64;
        const text = (array) => btoa(String.fromCharCode(...new Uint8Array(array.buffer)));
        const project = {
          ...{format: 'kartograf/1', name: 'Первый формат', size, worldKm: 10, latN: 50, latS: 40},
          ...{seed: 7, rivers: [], roads: [], pois: []},
          elevation_m_int16_b64: text(new Int16Array(size * size).fill(120)),
          biome_u8_b64: text(new Uint8Array(size * size).fill(3)),
        };
        window.__fake.files.set('старый.json', {text: JSON.stringify(project), at: 5});
      });
      const openOld = async () => {
        await setFake(page, {next: 'старый.json'});
        await ui.runFromMenu(page, 'file', 'openFile');
      };
      const before = await nameOf(page);
      await setFake(page, {dbError: 'QuotaExceededError'});
      await openOld();
      await page.waitForSelector('#askModal:not([hidden])');
      const question = await page.innerText('#askModal');
      check('a refused copy is asked about', /старого проекта сделать не/.test(question), question);
      await page.click('#askCancel');
      await settle(page);
      check('«Отмена» opens nothing', (await nameOf(page)) === before, await nameOf(page));
      await setFake(page, {dbError: ''});
      await openOld();
      await page.waitForFunction(
        () => document.getElementById('mapName').value === 'Первый формат',
      );
      const stored = await page.evaluate(() => {
        const {copies, data} = Object.fromEntries(
          window.__fake.databases.get('kartograf-projects'),
        );
        const about = [...copies.values()].find(({kind}) => kind === 'old');
        const {v, elev: heights, world} = data.get(about.id);
        return {v, height: heights[0], fields: Object.keys(world)};
      });
      const isOriginal =
        stored.v === 1 && stored.height === 120 && !stored.fields.includes('atlas');
      check('the copy holds the values of the file', isOriginal, stored);
      await openRecovery(page);
      const row = rowOf(page, 'Старый проект до преобразования');
      await row.locator('text="Открыть копией"').click();
      if (await page.isVisible('#askModal')) await page.click('#askGo');
      await page.waitForFunction(() => /копия/.test(document.getElementById('mapName').value));
      const height = await page.evaluate(() => window.__kartograf.heightAt(10, 10));
      check('and opens', height === 120, height);
    },
  });
})();
