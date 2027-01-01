// What the checks of the panel «Анализ и наложения» share: its tiles, the keys over the views, the state of undo.
'use strict';
const {settle} = require('./session');
const ui = require('./ui');

const TILE = (id) => `#lookTiles [data-picture="${id}"]`;
/** The unit or the kind that the key of each analysis has to name. */
const UNITS = {
  slope: /градус/,
  moisture: /мм/,
  warmth: /°C/,
  hydrology: /влажность почвы/,
  building: /уклон/,
};
const KINDS = ['ground', 'technical'];

function looksSteps() {
  const openLooks = async (page) => {
    if (!(await page.isVisible('#looks'))) await ui.runCommand(page, 'analysis');
    await settle(page);
  };
  const choose = async (page, id) => {
    // one that cannot be shown takes the press too: it tells why
    await page.click(`${TILE(id)} .lookchoice`, {force: true});
    await settle(page);
  };
  const chosen = (page) =>
    page.$$eval('#lookTiles .lookchoice[aria-checked="true"]', (choices) =>
      choices.map((choice) => choice.parentElement.dataset.picture),
    );
  /** The keys that stand over a view, the upper one first. */
  const keysOf = (page, view = 'map') =>
    page.$$eval(`#${view}Keys:not([hidden]) .lookkey`, (boxes) =>
      boxes.map((box) => ({
        title: box.querySelector('summary').textContent,
        unit: box.querySelector('.keyunit')?.textContent || '',
        rows: [...box.querySelectorAll('li')].map((row) => row.textContent),
        facts: [...box.querySelectorAll('.keyfact')].map((line) => line.textContent),
      })),
    );
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.textContent('#blockedText') : '';
  /** What must not change while somebody only looks. */
  const mapState = (page) =>
    page.evaluate(() => {
      const app = window.__kartograf;
      const redo = document.getElementById('redoBtn').getAttribute('aria-disabled');
      return JSON.stringify([app.undoN(), redo, app.state(), app.saveInfo().dirty]);
    });
  const scene3d = async (page) => {
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await page.waitForTimeout(500);
  };
  const addOverlay = async (page, name) => {
    await page.click('#overlayAdd');
    await ui.chooseItem(page, name);
    await settle(page);
  };
  /** The overlays in the panel, the upper one first. */
  const overlays = (page) =>
    page.$$eval('#overlayRows:not([hidden]) li', (rows) =>
      rows.map((row) => [row.dataset.overlay, row.querySelector('output').textContent].join(' ')),
    );
  const overlayRow = (page, id) => page.locator(`#overlayRows [data-overlay="${id}"]`);
  const setOpacity = async (page, id, percent) => {
    await overlayRow(page, id).locator('input').fill(String(percent));
    await settle(page);
  };
  /** Writes a name into the question that is open and answers it. */
  const answerName = async (page, name) => {
    await page.fill('#nameText', name);
    await page.press('#nameText', 'Enter');
    await settle(page);
  };
  const look = (page, name) => page.locator('#lookRows .lookname', {hasText: name});
  const chooseForLook = async (page, name, label) => {
    await page.locator('#lookRows li', {hasText: name}).locator('.panebtn').click();
    await ui.chooseItem(page, label);
    await settle(page);
  };
  /**
   * Presses the «…» of a combination with the mouse, where a person sees it: without the scrolling that a locator does.
   * @returns {Promise<{isIn: boolean, isOnTop: boolean, isScrolled: boolean}>} where the button was
   */
  const pressLookMenu = async (page, name) => {
    const button = page.locator('#lookRows li', {hasText: name}).locator('.panebtn');
    await button.evaluate((one) => {
      const body = one.closest('.panelbody');
      const middle = body.getBoundingClientRect().top + body.clientHeight / 2;
      body.scrollTop += one.getBoundingClientRect().top - middle;
    });
    await settle(page);
    const place = await button.evaluate((one) => {
      const body = one.closest('.panelbody');
      const {left, right, top, bottom} = one.getBoundingClientRect();
      const edge = body.getBoundingClientRect();
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      const isIn = left >= edge.left && right <= edge.left + body.clientWidth;
      const isOnTop = one.contains(document.elementFromPoint(x, y));
      return {x, y, isIn, isOnTop, isScrolled: body.scrollLeft > 0};
    });
    await page.mouse.click(place.x, place.y);
    await settle(page);
    return {isIn: place.isIn, isOnTop: place.isOnTop, isScrolled: place.isScrolled};
  };

  /* ---------- the panel «Сравнение» ---------- */

  /** What stands over the 2D map: the way, the earlier picture with its tag, the divider. */
  const compared = (page) =>
    page.evaluate(() => {
      const isSeen = (id) => !document.getElementById(id).hidden;
      const way = document.getElementById('mapBody').dataset.compare || '';
      return [way, isSeen('pastView'), isSeen('pastTag'), isSeen('pastWipe')].join(' ');
    });
  const compareBy = async (page, name) => {
    await page.click(`#compareWays button:text-is("${name}")`);
    await settle(page);
  };
  const summary = (page) => page.innerText('#compareSummary');
  return {
    ...{compared, compareBy, summary},
    ...{
      addOverlay,
      overlays,
      overlayRow,
      setOpacity,
      answerName,
      look,
      chooseForLook,
      pressLookMenu,
    },
    ...{openLooks, choose, chosen, keysOf, note, mapState, scene3d},
  };
}

module.exports = {looksSteps, TILE, UNITS, KINDS};
