// «Связать с миром…»: how a region differs from its place in the world, what is chosen for each kind of data, and that
// looking, choosing and leaving change nothing. No link is ever confirmed here, so nothing is carried over.
const {startSession, settle} = require('../session');
const ui = require('../ui');
const {structureSteps, putObjects, square} = require('../structure-steps');
const {addFramedRegion, addEarlierLink, openLink} = require('../region-steps');
const {linkRows, chooseLink, rowOfMap, stateOfMaps} = require('../region-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {open, drag} = structureSteps(session);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isShown = (page) => page.isVisible('#linkModal');
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const reason = (page) => page.innerText('#linkReason');
  const focused = (page) =>
    page.evaluate(() => {
      const {name, value, id} = document.activeElement;
      return name ? `${name}=${value}` : id;
    });

  const AREA = {type: 'custom', name: '<b>Застава</b>', pts: square(300, 300, 40)};
  const SIGN = {type: 'ruins', name: 'Старая башня', x: 400, y: 120};
  const openWith = async (options) => {
    const page = await open();
    await putObjects(page, {pois: [{type: 'peak', name: 'Пик Общий', x: 220, y: 230}]});
    await addFramedRegion(page, options);
    return page;
  };

  const rowText = async (page, kind) =>
    (await linkRows(page)).find((row) => row.kind === kind)?.text || '';
  const warning = async (page) =>
    (await page.isVisible('#linkRemoval')) ? page.innerText('#linkRemoval') : '';

  const LOCALS = Array.from({length: 12}, (_, k) => ({
    ...{type: 'ruins', name: `Дозор ${k + 1}`, x: 60 + k * 30, y: 300},
  }));
  /** The world has one sign that the region lacks, and the region twelve of its own. Nobody knows of a deletion. */
  async function keepLocals() {
    const page = await openWith({pois: LOCALS});
    await putObjects(page, {pois: [{type: 'ruins', name: 'Новый знак', x: 300, y: 300}]});
    const before = await stateOfMaps(page);
    await openLink(page);
    check(
      'no effect is told before the choice',
      !/Останется только/.test(await rowText(page, 'pois')),
    );
    await chooseLink(page, 'pois', 'world');
    const fromWorld = await rowText(page, 'pois');
    check('from the world: one comes', /Добавится в регион: 1 — Новый знак/.test(fromWorld), fromWorld); // prettier-ignore
    check('from the world: twelve stay', /Останется только в регионе: 12 — Дозор 1/.test(fromWorld), fromWorld); // prettier-ignore
    check('nothing is deleted', !/удал/.test(fromWorld) && !(await warning(page)), fromWorld);
    await shot(page, 'link-first-world');
    await chooseLink(page, 'pois', 'region');
    const fromRegion = await rowText(page, 'pois');
    check('to the world: twelve come', /Добавится в мир: 12 — Дозор 1/.test(fromRegion), fromRegion); // prettier-ignore
    check('to the world: one stays', /Останется только в мире: 1 — Новый знак/.test(fromRegion), fromRegion); // prettier-ignore
    check('the first answer is gone', !/в регион/.test(fromRegion.split('Добавится')[1]), fromRegion); // prettier-ignore
    check('nothing is deleted there, too', !(await warning(page)));
    await chooseLink(page, 'pois', 'local');
    check('a local kind does nothing', !/Добавится|Останется только/.test(await rowText(page, 'pois'))); // prettier-ignore
    const words = await page.innerText('#linkMethod');
    check('the rule is told', /при первой связи не удаляется/.test(words), words);
    await press(page, 'Escape');
    check('both maps are as before', (await stateOfMaps(page)) === before);
  }

  /**
   * A steep slope of fixed heights that the region has as well. Wherever its cells lie in those of the world, the slope is
   * no difference, and one raised square is the only one.
   */
  async function sameSlope() {
    const regions = [
      {
        name: 'Сдвинутый',
        frame: {x: 200.5, y: 180.25, size: 120.5},
        side: 482,
        cells: [121, '14 280'],
      },
      {name: 'Грубый', frame: {x: 100, y: 100, size: 300}, side: 200, cells: [25, '22 500']},
      {name: 'Дробный', frame: {x: 100, y: 100, size: 128}, side: 160, cells: [100, '16 384']},
    ];
    for (const {name, cells, ...place} of regions) {
      for (const heights of [0, 40]) {
        const page = await open();
        await addFramedRegion(page, {name, ...place, heights, rise: 20});
        const before = await stateOfMaps(page);
        await openLink(page, name);
        const text = (await rowText(page, 'heights')).replace(/\s/g, ' ');
        const words = await page.innerText('#linkModal');
        if (!heights) {
          check(`${name}: an unchanged slope is no difference`, !text && /Без отличий[^]*Высоты/.test(words), text); // prettier-ignore
          check(`${name}: and the picture shows none`, /Отличий нет/.test(await page.innerText('#linkLegend'))); // prettier-ignore
        } else {
          check(`${name}: only the raised square`, text.includes(`Отличаются клетки: ${cells[0]} из ${cells[1]}`), text); // prettier-ignore
          check(`${name}: it is higher by what it was raised`, /разница высот: 40 м/.test(text) && !/ниже/.test(text), text); // prettier-ignore
          await chooseLink(page, 'heights', 'world');
          check(`${name}: the choice is open`, /копия проекта/.test(await reason(page)), await reason(page)); // prettier-ignore
          await chooseLink(page, 'heights', 'region');
          check(`${name}: the other way, too`, /копия проекта/.test(await reason(page)), await reason(page)); // prettier-ignore
          check(`${name}: the rule is told`, /склон отличием не считается/.test(words), words);
        }
        await shot(page, `link-slope-${place.side}-${heights}`);
        await press(page, 'Escape');
        check(`${name}, ${heights}: looking changes nothing`, (await stateOfMaps(page)) === before);
      }
    }
  }

  /** The marked part of the picture in cells of the world from the corner of the frame. @returns {?number[]} x0, y0, x1, y1 */
  const markedPart = (page, size) =>
    page.$eval(
      '#linkPicture',
      (canvas, cells) => {
        const {width, height} = canvas;
        const {data} = canvas.getContext('2d').getImageData(0, 0, width, height);
        const found = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = data.subarray(i, i + 3);
          if (Math.max(r, g, b) - Math.min(r, g, b) < 40) continue; // the plain ground is grey
          const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
          found[0] = Math.min(found[0], x);
          found[1] = Math.min(found[1], y);
          found[2] = Math.max(found[2], x + 1);
          found[3] = Math.max(found[3], y + 1);
        }
        return found.every(Number.isFinite) ? found.map((at) => (at * cells) / width) : null;
      },
      size,
    );
  /**
   * Two biomes. In the world a square of 10 by 10 cells has another one; the region has one biome everywhere. So whatever
   * place a cell of the region was taken from, only cells of that square can differ, and none beside it.
   */
  async function biomeOfSource() {
    for (const [name, frame, side] of [
      ['Мелкий', {x: 200, y: 200, size: 128}, 512],
      ['Грубый', {x: 100, y: 100, size: 300}, 200],
    ]) {
      const page = await open();
      await addFramedRegion(page, {name, frame, side, rise: 0, worldBiome: 8});
      const before = await stateOfMaps(page);
      await openLink(page, name);
      const text = (await rowText(page, 'biomes')).replace(/\s/g, ' ');
      const count = +/Отличаются клетки: (\d+) из/.exec(text)?.[1];
      const most = side < frame.size ? 25 : 100;
      check(`${name}: cells of the square differ`, count > 0 && count <= most, text);
      const marked = await markedPart(page, frame.size);
      const [x0, y0, x1, y1] = marked || [];
      check(`${name}: none beside it is marked`, x0 >= 60 && y0 >= 20 && x1 <= 70 && y1 <= 30, marked); // prettier-ignore
      for (const answer of ['world', 'region']) {
        await chooseLink(page, 'biomes', answer);
        check(`${name}: ${answer} can be chosen`, /копия проекта/.test(await reason(page)), await reason(page)); // prettier-ignore
      }
      const words = await page.innerText('#linkMethod');
      check(`${name}: what is not compared is told`, /не взято ничего, она не сравнивается/.test(words), words); // prettier-ignore
      await shot(page, `link-biome-${side}`);
      await press(page, 'Escape');
      check(`${name}: looking has changed nothing`, (await stateOfMaps(page)) === before);
    }
  }

  /** AC-26: three kinds differ, each is told with its numbers, and nobody is said to have changed anything. */
  async function preview() {
    const page = await openWith({heights: 40, zones: [AREA], pois: [SIGN]});
    await openLink(page);
    check('the dialog is open', await isShown(page));
    const rows = await linkRows(page);
    check('three kinds differ', same(rows.map(({kind}) => kind), ['heights', 'pois', 'zones']), rows); // prettier-ignore
    const textOf = (kind) => rows.find((row) => row.kind === kind)?.text || '';
    check(
      'heights: how many cells, which way and how much at most',
      /Отличаются клетки: 100 из 16\s384/.test(textOf('heights')) &&
        /В регионе выше: 100/.test(textOf('heights')) &&
        /Наибольшая разница высот: 40 м/.test(textOf('heights')),
      textOf('heights'),
    );
    check('the object by its name', /Только в регионе: 1 — Старая башня/.test(textOf('pois')), textOf('pois')); // prettier-ignore
    check('the area as plain text', textOf('zones').includes('<b>Застава</b>'), textOf('zones'));
    const words = await page.innerText('#linkModal .dialog');
    check('no common origin, in words', /Общей точки отсчёта нет/.test(words), words);
    check('the tolerance is named', /Разница высот до 0,5 м/.test(words), words);
    check('the size of a cell is named', /одна клетка — \d/.test(words), words);
    check('the kinds without differences can be linked, too', /Без отличий[^]*Биомы/.test(words), words); // prettier-ignore
    check('no side is called changed', !/измен/i.test(rows.map(({text}) => text).join()), rows);
    const colours = await page.$eval('#linkPicture', (canvas) => {
      const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const found = new Set();
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.subarray(i, i + 3);
        if (r > 150 && g < 130 && b < 100) found.add('higher');
        if (b > 180 && r < 100) found.add('lower');
      }
      return [...found];
    });
    check('the picture shows the higher ground', same(colours, ['higher']), colours);
    check(
      'nothing is chosen beforehand',
      rows.every(({chosen}) => !chosen),
      rows,
    );
    check('the button waits for the choices', /Осталось: 3/.test(await reason(page)), await reason(page)); // prettier-ignore
    check('and says so to everybody', (await page.getAttribute('#linkGo', 'aria-disabled')) === 'true'); // prettier-ignore
    await shot(page, 'link-preview');
    await page.click('#linkGo', {force: true});
    check('a press leads to the first open choice', (await focused(page)) === 'link-heights=local', await focused(page)); // prettier-ignore
    await chooseLink(page, 'heights', 'world');
    await press(page, 'Tab', 'ArrowRight');
    check('the keys choose, too', same((await linkRows(page)).map(({chosen}) => chosen), ['world', 'world', '']), await linkRows(page)); // prettier-ignore
    await chooseLink(page, 'zones', 'region');
    check('all is chosen', !/Осталось/.test(await reason(page)), await reason(page));
    await press(page, 'Escape');

    // the command is found by search and means the region in hand
    await press(page, 'Control+k');
    await page.keyboard.type('Связать с миром');
    await settle(page);
    await press(page, 'Enter');
    check('the search finds the command', await isShown(page));
    await press(page, 'Escape');
    await page.evaluate(() => window.__kartograf.setLang('en'));
    await openLink(page, 'Долина', 'Link to the world…');
    const english = await page.innerText('#linkModal .dialog');
    const left = english.replace(/Долина|Старая башня|Застава/g, '').match(/[А-Яа-яЁё]+/g) || [];
    const world = await page.evaluate(() => window.__kartograf.state().name);
    check(
      'the dialog in English',
      left.every((word) => world.includes(word)),
      left,
    );
    await shot(page, 'link-preview-en');
    await keepLocals();
    await sameSlope();
    await biomeOfSource();
  }

  /** AC-27: every way out leaves both maps, the steps, the marks and the copies as they were. */
  async function cancel() {
    const page = await openWith({heights: -30, zones: [AREA], pois: [SIGN], biome: 8});
    await ui.pickTool(page, 'poi');
    await drag(page, [220, 230], [240, 215]);
    await drag(page, [240, 215], [255, 200]);
    await page.keyboard.press('Control+z'); // there is a step to do again
    await ui.pickTool(page, 'select');
    await page.waitForFunction(() => window.__kartograf.saveInfo().state !== 'pending');
    await ui.openPlaces(page);
    await rowOfMap(page, 'Долина').locator('.treename').click();
    await settle(page);
    const before = await stateOfMaps(page);
    const choose = async () => {
      for (const {kind} of await linkRows(page)) {
        await chooseLink(page, kind, 'region');
        await chooseLink(page, kind, 'world');
      }
    };
    const ways = {
      'the button': () => page.click('#linkCancel'),
      'the key Escape': () => press(page, 'Escape'),
      'a press beside it': () => page.mouse.click(4, 400),
    };
    for (const [name, leave] of Object.entries(ways)) {
      await openLink(page);
      check(`${name}: looking changes nothing`, (await stateOfMaps(page)) === before);
      const rows = await linkRows(page);
      check(
        `${name}: the last choices are not kept`,
        rows.every(({chosen}) => !chosen),
        rows,
      );
      await choose();
      check(`${name}: choosing changes nothing`, (await stateOfMaps(page)) === before);
      await leave();
      check(`${name}: it has closed`, !(await isShown(page)));
      await page.waitForTimeout(1500); // the copy for recovery is written within that time after an edit
      check(`${name}: nothing has changed`, (await stateOfMaps(page)) === before);
      const at = await page.evaluate(() => document.activeElement.className);
      check(`${name}: the focus is back in the list`, /arealist/.test(at), at);
    }
    await press(page, 'Control+y');
    const redone = await page.evaluate(() => document.getElementById('redoBtn').disabled);
    check('the step can still be done again', redone);

    // the large window gives its place to the dialog; the open region has the same command
    await page.click('#placeList .areaexpand');
    const managed = page.locator('#areaManager .arearow', {hasText: 'Долина'});
    await managed.locator('.treename').click({button: 'right'});
    await ui.chooseItem(page, 'Связать с миром…');
    await settle(page);
    check('from the large window', (await isShown(page)) && !(await page.isVisible('#areaModal')));
    await press(page, 'Escape');
    await rowOfMap(page, 'Долина').locator('.areaopen').click();
    await settle(page);
    await openLink(page);
    const rows = await linkRows(page);
    check('the open region is compared in the same way', rows.length >= 4, rows);
    await press(page, 'Escape');
  }

  const WATCH = {type: 'ruins', name: 'Застава', x: 240, y: 240, uid: 'watch1'};
  const LIGHT = {type: 'ruins', name: 'Маяк', x: 300, y: 300, uid: 'light1'};
  /** What the link remembers of a place: `world` and `region` are the fields that were different then. */
  const entryOf = ({type, name, x, y, uid}, {world = {}, region = {}}) => {
    const side = (fields) => ({
      uid,
      was: Object.fromEntries(
        Object.entries({type, name, ...fields}).map(([key, value]) => [key, JSON.stringify(value)]),
      ),
    });
    return {
      list: 'pois',
      world: side({x, y, ...world}),
      region: side({x: (x - 200) * 4, y: (y - 200) * 4, ...region}),
    };
  };
  /** A region with a link: the world and the region have both been changed since then, in some places both of them. */
  async function openLinked({isLocked = false} = {}) {
    const page = await open();
    await putObjects(page, {pois: [WATCH, LIGHT]});
    await addFramedRegion(page, {});
    await addEarlierLink(page, {
      squares: [
        {at: [20, 20], world: 30},
        {at: [60, 20], region: -20},
        {at: [60, 70], world: 25, region: -15},
      ],
      objects: [entryOf(WATCH, {world: {x: 236}}), entryOf(LIGHT, {world: {x: 296}})],
      region: {watch1: {name: 'Пограничный пост', ...(isLocked && {isLocked: true})}},
    });
    return page;
  }
  const answer = async (page, name, value) => {
    await page.click(`#linkKinds input[name="${name}"][value="${value}"]`);
    await settle(page);
  };
  const isGoBlocked = async (page) =>
    (await page.getAttribute('#linkGo', 'aria-disabled')) === 'true';

  /** With a common past a deletion is known, so it can be carried over; the dialog says so before anything happens. */
  async function openRemovals() {
    const page = await open();
    const [GONE, LEFT] = [
      {type: 'ruins', name: 'Снятый пост', x: 250, y: 300, uid: 'gone1'},
      {type: 'ruins', name: 'Забытый пост', x: 270, y: 300, uid: 'left1'},
    ];
    const only = {type: 'ruins', name: 'Местный пост', x: 280, y: 320, uid: 'only1'};
    const dropped = {...only, name: 'Убранный пост', x: 290, uid: 'dropped1'};
    await putObjects(page, {pois: [LIGHT, GONE, LEFT, only, dropped]});
    await addFramedRegion(page, {});
    await addEarlierLink(page, {
      objects: [
        ...[LIGHT, GONE, LEFT].map((one) => entryOf(one, {})),
        // kept in the region when the maps were linked
        ...[only, dropped].map((one) => ({...entryOf(one, {}), world: null})),
      ],
    });
    await page.evaluate(() => {
      const app = window.__kartograf;
      const drop = (records, ids) => {
        for (const id of ids) records.splice(records.findIndex(({uid}) => uid === id), 1); // prettier-ignore
      };
      drop(app.world().pois, ['gone1', 'only1', 'dropped1']);
      drop(app.regions()[0].pois, ['left1', 'dropped1']);
    });
    return page;
  }
  async function removals() {
    const page = await openRemovals();
    const before = await stateOfMaps(page);
    await openLink(page, 'Долина', 'Связь с миром…');
    const row = await rowText(page, 'pois');
    check('each side tells what it has deleted', /Удалено: 1 — Снятый пост/.test(row) && /Удалено: 1 — Забытый пост/.test(row), row); // prettier-ignore
    check('a kept object is no change', !/Местный пост/.test(row), row);
    check('one that was only here may go without a question', !/Убранный|Одинаково/.test(row), row);
    check('no warning before a choice', !(await warning(page)));
    await answer(page, 'link-pois-world', 'carry');
    check('the row names what goes', /Будет удалено из региона: 1 — Снятый пост/.test(await rowText(page, 'pois')), await rowText(page, 'pois')); // prettier-ignore
    check('and so does the line beside the button', /удалит объекты\. Из региона: 1\./.test(await warning(page)), await warning(page)); // prettier-ignore
    await answer(page, 'link-pois-region', 'carry');
    check('the other direction', /Будет удалено из мира: 1 — Забытый пост/.test(await rowText(page, 'pois'))); // prettier-ignore
    check('both maps are counted', /Из мира: 1\. Из региона: 1\./.test(await warning(page)), await warning(page)); // prettier-ignore
    await page.setViewportSize({width: 960, height: 800});
    await shot(page, 'link-removal-960');
    await page.evaluate(() => window.__kartograf.setLang('en'));
    await settle(page);
    check('in English, too', /will delete objects\. From the world: 1\. From the region: 1\./.test(await warning(page)), await warning(page)); // prettier-ignore
    await shot(page, 'link-removal-960-en');
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    await settle(page);
    await answer(page, 'link-pois-world', 'apart');
    check('another answer takes its part back', /объекты\. Из мира: 1\./.test(await warning(page)), await warning(page)); // prettier-ignore
    await page.click('#linkKinds [name="linked-pois"]');
    check('a local kind deletes nothing', !(await warning(page)), await warning(page));
    await page.click('#linkKinds [name="linked-pois"]');
    check('linked again it warns again', /Из мира: 1\./.test(await warning(page)), await warning(page)); // prettier-ignore
    await press(page, 'Escape');
    await openLink(page, 'Долина', 'Связь с миром…');
    check('leaving forgets the choice', !(await warning(page)));
    await press(page, 'Escape');
    check('and both maps are as before', (await stateOfMaps(page)) === before);

    // the other map changes behind the window; the refused storage keeps both maps should the page miss it
    await openLink(page, 'Долина', 'Связь с миром…');
    await answer(page, 'link-pois-world', 'carry');
    await page.evaluate(() => {
      Object.defineProperty(window, 'indexedDB', {
        value: {open: () => { throw new Error('refused by the check'); }}, // prettier-ignore
      });
      window.__kartograf.world().pois.find(({uid}) => uid === 'light1').name = 'Старый маяк';
    });
    const changed = await stateOfMaps(page);
    check('the old answer still warns', !!(await warning(page)));
    await page.click('#linkGo');
    await settle(page);
    check('an old preview is refused', await page.isVisible('#linkStale'));
    check('and its warning is gone', !(await warning(page)), await warning(page));
    check('with nothing carried over', (await stateOfMaps(page)) === changed);
    await press(page, 'Escape');
  }

  /** Heights that the link knows nothing of are compared as at the first link; so is everything once the grid is another. */
  async function heightsWithoutPast() {
    const links = {
      'a kind linked later': {kinds: ['biomes', 'pois'], heights: null},
      'another grid': {grid: {x: 200, y: 200, cols: 64, rows: 64, step: 2}},
    };
    for (const [name, link] of Object.entries(links)) {
      const page = await open();
      await addFramedRegion(page, {heights: 40, side: 160, rise: 20});
      await addEarlierLink(page, {link});
      await openLink(page, 'Долина', 'Связь с миром…');
      const text = (await rowText(page, 'heights')).replace(/\s/g, ' ');
      check(`${name}: only the raised square`, /клетки: 100 из 16 384 В регионе выше: 100 Наибольшая/.test(text), text); // prettier-ignore
      check(`${name}: with the answers of a first link`, /Оставить местным/.test(text), text);
      const words = await page.innerText('#linkMethod');
      check(`${name}: the rule is told`, /склон отличием не считается/.test(words), words);
      await press(page, 'Escape');
    }
  }

  /** Places of a conflict: twelve have a row each, with more the smallest share the last one. */
  async function conflictPlaces() {
    for (const count of [12, 14]) {
      const page = await open();
      await addFramedRegion(page, {});
      const squares = Array.from({length: count}, (_, k) => ({
        ...{at: [4 + (k % 5) * 24, 4 + Math.floor(k / 5) * 24], world: 25, region: -15},
      }));
      await addEarlierLink(page, {squares: [...squares, {at: [4, 100], world: 20, region: 20}]});
      await openLink(page, 'Долина', 'Связь с миром…');
      const text = await rowText(page, 'heights');
      const rest = /Остальные места: 3, клеток: 300/.test(text);
      check(`${count} places: twelve rows`, /Конфликт 12 /.test(text) && !/Конфликт 13/.test(text), text); // prettier-ignore
      check(`${count} places: ${count > 12 ? 'three share the last row' : 'nothing is grouped'}`, count > 12 ? rest : !/Остальные/.test(text), text); // prettier-ignore
      check(`${count} places: what both have done alike`, /Одинаково изменено в обеих картах, клеток: 100/.test(text), text); // prettier-ignore
      await page.evaluate(() => document.querySelector('[data-conflict="heights-11"]').scrollIntoView()); // prettier-ignore
      await shot(page, `link-places-${count}`);
      await press(page, 'Escape');
      const signs = rowOfMap(page, 'Долина').locator('.treesigns');
      await page.waitForFunction(() => /конфликтов/.test(document.querySelector('#placeList')?.innerHTML)); // prettier-ignore
      const sign = await signs.getAttribute('title');
      check(`${count} places: the list counts them all`, sign.includes(`конфликтов: ${count}`), sign); // prettier-ignore
    }
  }

  /** AC-28: one-sided changes and conflicts are apart, a conflict has to be decided, and an old preview is refused. */
  async function conflict() {
    const page = await openLinked();
    await ui.openPlaces(page);
    const sign = rowOfMap(page, 'Долина').locator('.treesigns');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.treesigns')].some(({title}) => /конфликтов: 2/.test(title)),
    );
    check(
      'the list tells of the conflicts',
      /Связан с миром/.test(await sign.getAttribute('title')),
    );
    const before = await stateOfMaps(page);
    await openLink(page, 'Долина', 'Связь с миром…');
    const words = await page.innerText('#linkModal .dialog');
    check('the link is known', /Карты связаны. Показано, что изменилось/.test(words), words);
    const rows = await linkRows(page);
    check('two kinds have changes', same(rows.map(({kind}) => kind), ['heights', 'pois']), rows); // prettier-ignore
    const [heights, places] = rows.map(({text}) => text);
    check(
      'heights: each side and the conflict',
      /Конфликт 1 Изменено в обеих картах, клеток: 100/.test(heights) &&
        /Изменено в мире, клеток: 100/.test(heights) &&
        /Изменено в регионе, клеток: 100/.test(heights),
      heights,
    );
    check(
      'places: what each side has done',
      /Конфликт 2 Застава В мире: место или форма В регионе: название/.test(places) &&
        /Изменено: 1 — Маяк/.test(places),
      places,
    );
    check('nothing is carried over by itself', same(rows.map(({chosen}) => chosen), ['on,later,later', 'on,later'])); // prettier-ignore
    check('the conflicts wait', /конфликтами. Осталось: 2/.test(await reason(page)), await reason(page)); // prettier-ignore
    check('and block the button', await isGoBlocked(page));
    await shot(page, 'link-conflict');
    await page.click('#linkGo', {force: true});
    check('a press leads to the first conflict', /heights-0=world/.test(await focused(page)), await focused(page)); // prettier-ignore
    await press(page, 'ArrowRight');
    check('the keys decide it', /Осталось: 1/.test(await reason(page)), await reason(page));
    await answer(page, 'link-pois-0', 'apart');
    check('all conflicts are decided', !(await isGoBlocked(page)), await reason(page));
    check('the consequences are named', /копия проекта/.test(await reason(page)), await reason(page)); // prettier-ignore
    await page.click('#linkKinds [name="linked-heights"]');
    check('a kind can become local', /Станет местным/.test((await linkRows(page))[0].text));
    await page.click('#linkKinds [name="linked-heights"]');
    check('and come back with its answers', !(await isGoBlocked(page)), await reason(page));
    check('choosing changes nothing', (await stateOfMaps(page)) === before);

    // the other map changes behind the window; should the page miss it, the refused storage still keeps both maps
    await page.evaluate(() => {
      Object.defineProperty(window, 'indexedDB', {
        value: {open: () => { throw new Error('refused by the check'); }}, // prettier-ignore
      });
      window.__kartograf.world().pois.find(({uid}) => uid === 'light1').name = 'Старый маяк';
    });
    const changed = await stateOfMaps(page);
    await page.click('#linkGo');
    await settle(page);
    check('the old preview is refused', await page.isVisible('#linkStale'));
    check('the maps were compared again', /Старый маяк/.test((await linkRows(page))[1].text));
    check('the answers have to be given again', /Осталось: 2/.test(await reason(page)));
    check('nothing was carried over', (await stateOfMaps(page)) === changed);
    await shot(page, 'link-stale');
    await page.click('#linkBreak');
    check('breaking the link asks first', await page.isVisible('#askModal'));
    await page.click('#askCancel');
    check('and may be given up', (await isShown(page)) && (await stateOfMaps(page)) === changed);
    await press(page, 'Escape');

    const locked = await openLinked({isLocked: true});
    await openLink(locked, 'Долина', 'Связь с миром…');
    await answer(locked, 'link-heights-0', 'apart');
    await answer(locked, 'link-pois-0', 'region');
    check('sending a locked object is no change of it', !(await isGoBlocked(locked)));
    await answer(locked, 'link-pois-0', 'world');
    check('a lock stops the whole transfer', /заблокированные объекты: 1/.test(await reason(locked)), await reason(locked)); // prettier-ignore
    await answer(locked, 'link-pois-0', 'apart');
    // a job that has begun since then is asked about once more at the press
    await locked.evaluate(() => {
      window.fixture = window.__kartograf.startTask({name: 'Проба', locks: 'project'});
    });
    const held = await stateOfMaps(locked);
    await locked.click('#linkGo');
    await settle(locked);
    check('a running job stops it, too', /Идёт задача «Проба»/.test(await reason(locked)), await reason(locked)); // prettier-ignore
    check(
      'with nothing carried over',
      (await isShown(locked)) && (await stateOfMaps(locked)) === held,
    );
    await locked.evaluate(() => window.fixture.end());
    await press(locked, 'Escape');
    await removals();
    await conflictPlaces();
    await heightsWithoutPast();
  }

  await run({preview, cancel, conflict});
})();
