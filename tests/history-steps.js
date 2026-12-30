// What the cases of the history share: the panel, its rows and strokes at chosen places of the map.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');

/** @param {object} session of the case, see startSession */
function historySteps(session) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const open = async (options = {}) => {
    const page = await session.open({size: [1366, 768], acceptDownloads: false, ...options});
    page.setDefaultTimeout(8000);
    return page;
  };
  /** «Свойства» would cover the map beside the panel, so they are closed. */
  const openPanel = async (options) => {
    const page = await open(options);
    await ui.closeProps(page);
    await ui.runCommand(page, 'versions');
    await page.waitForSelector('#history', {state: 'visible'});
    return page;
  };
  const labels = (page, list = '#stepList') =>
    page.$$eval(`${list} .steplabel`, (all) => all.map((one) => one.textContent.trim()));
  const names = (page) =>
    page.$$eval('#stepList li:not(.fork) .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
  /** The step rows from the top; the newest one is the first. */
  const row = (page, at) => page.locator('#stepList li:not(.fork) .steprow').nth(at);
  const chooseFor = async (page, line, label) => {
    await line.locator('.panebtn').click();
    await ui.chooseItem(page, label);
    await settle(page);
  };
  const stepLine = (page, at) => page.locator('#stepList li:not(.fork)').nth(at);
  const branchLine = (page, at) => page.locator('#branchList li').nth(at);
  const press = async (page, selector) => {
    await page.click(selector);
    await settle(page);
  };
  const placeObject = async (page, x, y) => {
    await ui.pickTool(page, 'poi');
    await page.mouse.click(...(await read.screenOf(page, x, y)));
    await settle(page);
  };
  const poiCount = (page) => page.evaluate(() => window.__kartograf.state().pois);
  /** A held press at a place of the map, in cells. */
  const strokeAt = async (page, x, y, hold = 250) => {
    await page.mouse.move(...(await read.screenOf(page, x, y)));
    await page.mouse.down();
    await page.waitForTimeout(hold);
    await page.mouse.up();
    await settle(page);
  };
  const heightsAt = async (page, places) => {
    const heights = [];
    for (const place of places) heights.push(await read.height(page, ...place));
    return heights;
  };
  const picture = async (page) => {
    await page.mouse.move(2, 400);
    await page.waitForTimeout(300);
    return page.evaluate(() => document.getElementById('view').toDataURL());
  };
  return {
    same,
    open,
    openPanel,
    labels,
    names,
    row,
    chooseFor,
    stepLine,
    branchLine,
    press,
    placeObject,
    poiCount,
    strokeAt,
    heightsAt,
    picture,
  };
}

/** Places apart from each other where nothing stands, in cells. */
const PLACES = {
  A: [200, 220],
  B: [260, 220],
  C: [230, 280],
};

module.exports = {historySteps, PLACES};
