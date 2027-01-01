// What the cases of «Структура» and of the selection share: simple objects on the open map, the rows of the panel and
// pictures of the views. The objects are plain records without any work on the ground; storage is simulated.
'use strict';
const {settle, read} = require('./session');
const {openOnFake} = require('./saving-steps');
const ui = require('./ui');

/** One object of each kind on the open world, in cells; the numbers of the example world stay as they are. */
const OBJECTS = {
  pois: [
    {type: 'ruins', name: 'Руины А', x: 180, y: 200},
    {type: 'peak', name: 'Пик А', x: 200, y: 240},
  ],
  lakes: [{name: 'Озеро А', pts: square(150, 300, 20), level: 5, depth: 3}],
  roads: [{pts: [[150, 340], [190, 340]], width: 6}], // prettier-ignore
  plots: [{type: 'field', name: 'Поле А', pts: square(150, 360, 20), margin: 5, level: null}],
  zones: [{type: 'custom', name: 'Область А', pts: square(200, 300, 30)}],
  vegZones: [
    {
      name: 'Лес А',
      pts: square(250, 300, 20),
      perHa: 100,
      share: [1, 0, 0, 0],
      grass: 0.5,
      bush: 0.2,
    },
  ],
  cliffs: [{pts: [[250, 340], [290, 340]], height: 20, slope: 5, reach: 50, jag: 0, side: 1, mode: 'raise', ledges: 0}], // prettier-ignore
  canyons: [{course: [[250, 370], [290, 370]], floor: 10, top: 40, depth: 20}], // prettier-ignore
};
/** A settlement as a file brings it: buildings and no outline. */
const TOWN = {
  source: 'fixture',
  name: 'Город А',
  population: 10,
  buildings: [{pts: square(200, 365, 20), kind: 'house', storeys: 1, h: 5, roof: 'flat'}],
  streets: [],
  walls: [],
};
function square(x, y, side) {
  return [[x, y], [x + side, y], [x + side, y + side], [x, y + side]]; // prettier-ignore
}

/** Puts records into the lists of the open world; the page takes them over with the next drawing. */
async function putObjects(page, lists) {
  await page.evaluate((added) => {
    const world = window.__kartograf.world();
    for (const [name, records] of Object.entries(added)) world[name].push(...records);
    window.dispatchEvent(new Event('resize'));
  }, lists);
  await settle(page);
}

/**
 * Regions for the interface alone: copies of the open world with their own ids. Nothing is cut out or generated.
 * @param {{name: string, rect: {x: number, y: number, size: number}, km?: number, zones?: object[]}[]} regions
 */
async function addRegions(page, regions) {
  await page.evaluate((added) => {
    const app = window.__kartograf;
    const world = {...app.world(), sketch: undefined, atlas: undefined};
    const place = app.regions().length;
    added.forEach(({name, rect, km, zones = []}, k) =>
      app.regions().push({
        ...structuredClone(world),
        ...{kind: 'region', id: `region-${place + k}`, name, rect, zones},
        km: km || (world.km * rect.size) / world.N,
      }),
    );
    window.dispatchEvent(new Event('resize'));
  }, regions);
  await settle(page);
}

/** The share of the pixels that differ clearly between two pictures. @param {string[]} pictures base64 */
const differenceOf = (page, pictures) =>
  page.evaluate(async (texts) => {
    const [a, b] = await Promise.all(
      texts.map(async (text) => {
        const image = new Image();
        image.src = `data:image/png;base64,${text}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        Object.assign(canvas, {width: image.width, height: image.height});
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      }),
    );
    let changed = 0;
    for (let i = 0; i < a.length; i += 4)
      if (
        Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >
        60
      )
        changed++;
    return changed / (a.length / 4);
  }, pictures);

const DOUBLE_CLICK_PAUSE = 120; // of a quick hand; `dblclick` of Playwright leaves the page no time between the clicks
/** Two clicks of one double click at the middle of an element, which may move or go after the first one. */
async function doubleClick(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const {x, y, width, height} = await page.locator(selector).boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  for (const clickCount of [1, 2]) {
    await page.mouse.down({clickCount});
    await page.mouse.up({clickCount});
    await page.waitForTimeout(DOUBLE_CLICK_PAUSE);
    // a slow 3D view may still be busy with the first click: its timers have run when this answers
    await page.evaluate(() => new Promise((done) => setTimeout(done, 1)));
  }
  await settle(page);
}

/** @param {object} session of the case, see startSession */
function structureSteps(session) {
  const open = (options) => openOnFake(session, options);
  const eye = (page, id) => page.locator(`#${id}`);
  const row = (page, id) => page.locator(`#mapOpts [data-layer="${id}"]`);
  const isOn = (page, id) => page.isChecked(`#${id}`);
  /** Opens the menu of a layer and chooses an item. */
  const chooseForLayer = async (page, id, label) => {
    await row(page, id).locator('.layermenu').click();
    await ui.chooseItem(page, label);
    await settle(page);
  };
  /** Rows of layers without objects: they are left out of the list at the beginning. */
  const showEmptyRows = async (page, isWanted = true) => {
    await page.click('#layerListMenu');
    const item = page.locator('#menuPopover [role="menuitemcheckbox"]', {
      hasText: 'Скрывать пустые слои',
    });
    const isHiding = (await item.getAttribute('aria-checked')) === 'true';
    if (isHiding === isWanted) await item.click();
    else await page.keyboard.press('Escape');
    await settle(page);
  };
  /** The note «Скрыто · N» of a view; empty when nothing is hidden. */
  const hiddenNote = async (page, view = 'map') => {
    const note = page.locator(`#${view}Notes .hiddennote`);
    return (await note.isVisible()) ? note.textContent() : '';
  };
  const aloneNote = async (page, view = 'map') => {
    const note = page.locator(`#${view}Notes .alonenote`);
    return (await note.isVisible()) ? note.locator('span').textContent() : '';
  };
  /** The pixels of a square of the 2D map around a place in cells, as text. */
  const lookAt = async (page, x, y, reach = 12) => {
    const [sx, sy] = await read.screenOf(page, x, y);
    await page.mouse.move(2, 500);
    await settle(page);
    const picture = await page.screenshot({
      clip: {x: sx - reach, y: sy - reach, width: reach * 2, height: reach * 2},
    });
    return picture.toString('base64');
  };
  /** The same of the 3D view: the pin and the plate stand above the place. */
  const lookAtScene = async (page, x, y) => {
    const [sx, sy] = await page.evaluate((at) => window.__kartograf.project3D(...at), [x, y]);
    await page.mouse.move(2, 500);
    await page.waitForTimeout(400);
    const picture = await page.screenshot({clip: {x: sx - 30, y: sy - 50, width: 60, height: 55}});
    return picture.toString('base64');
  };

  /* ---------- the tab «Объекты» ---------- */

  const openTree = async (page) => {
    if (!(await page.isVisible('#structure')))
      await ui.runFromMenu(page, 'projectMenu', 'objectTree');
    await page.click('#objectsTab');
    await settle(page);
  };
  const treeRow = (page, name) =>
    page.locator('#treeList .treerow', {has: page.locator(`.treename >> text="${name}"`)});
  /** Names of the marked rows that stand in the page, from the top. */
  const selectedRows = (page) =>
    page.$$eval('#treeList .treerow[aria-selected="true"]', (rows) =>
      rows
        .sort((a, b) => a.dataset.at - b.dataset.at)
        .map((one) => one.querySelector('.treename').textContent),
    );
  /** Opens the menu of a row and chooses an item. */
  const chooseForRow = async (page, name, label) => {
    await treeRow(page, name).locator('.treename').click({button: 'right'});
    await ui.chooseItem(page, label);
    await settle(page);
  };
  const openKind = async (page, name) => {
    const kind = treeRow(page, name);
    if ((await kind.getAttribute('aria-expanded')) !== 'true') await kind.click();
    await settle(page);
  };
  const clickPlace = async (page, x, y, options) => {
    await page.mouse.move(...(await read.screenOf(page, x, y)));
    for (const key of options?.keys || []) await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.up();
    for (const key of options?.keys || []) await page.keyboard.up(key);
    await settle(page);
  };
  /** Drags with the left button between two places of the 2D map, in cells. */
  const drag = async (page, from, to, {keys = [], isHeld = false} = {}) => {
    const [start, end] = [await read.screenOf(page, ...from), await read.screenOf(page, ...to)];
    await page.mouse.move(...start);
    for (const key of keys) await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.move((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, {steps: 3});
    await page.mouse.move(...end, {steps: 3});
    await settle(page);
    if (isHeld) return;
    await page.mouse.up();
    for (const key of keys) await page.keyboard.up(key);
    await settle(page);
  };

  return {
    ...{
      open,
      eye,
      row,
      isOn,
      chooseForLayer,
      showEmptyRows,
      hiddenNote,
      aloneNote,
      lookAt,
      lookAtScene,
    },
    ...{openTree, treeRow, chooseForRow, selectedRows, openKind, clickPlace, drag},
  };
}

module.exports = {
  ...{structureSteps, doubleClick, differenceOf, putObjects, addRegions, square, OBJECTS, TOWN},
};
