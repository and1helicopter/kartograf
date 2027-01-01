// Steps shared by the cases of snapping, alignment and guides: the pointer beside a place, the marker, the targets.
'use strict';
const {settle, read} = require('./session');
const ui = require('./ui');

const HOLD = 'Backquote';
const NEAR = 7; // px from a target: inside the usual radius of 12 px
const ALONE = ['grid', 'points', 'lines', 'borders'];

function snappingSteps() {
  const roads = (page) => page.evaluate(() => window.__kartograf.world().roads);
  const state = (page) => page.evaluate(() => window.__kartograf.state());
  const undoN = (page) => page.evaluate(() => window.__kartograf.undoN());
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  /** Zooms in on a place with the wheel, until a cell is so many pixels wide. */
  const zoomTo = async (page, [x, y], pixels) => {
    for (let k = 0; k < 40 && (await read.camera(page)).zoom < pixels; k++) {
      await page.mouse.move(...(await read.screenOf(page, x, y)));
      await page.mouse.wheel(0, -240);
      await settle(page);
    }
  };
  /** The marker over the 2D map: the target and the name; null while there is none. */
  const marker = async (page) => {
    await settle(page);
    return page.evaluate(() => {
      const mark = document.querySelector('#mapBody .snapmark');
      if (!mark) return null;
      const [kind, name] = mark.querySelectorAll('b, span');
      return {target: mark.dataset.target, kind: kind.textContent, name: name.textContent};
    });
  };
  const setStep = async (page, field, value) => {
    await page.fill(`#${field}`, String(value));
    await page.press(`#${field}`, 'Enter');
    await settle(page);
  };
  const stepsShown = (page) =>
    page.evaluate(() =>
      ['gridStep', 'stripStep'].map((id) => document.getElementById(id)?.value ?? null),
    );
  /** Metres of a place from the middle of the map, where the grid begins. */
  const metresOf = async (page, [x, y]) => {
    const {km, N} = await page.evaluate(() => window.__kartograf.world());
    return [x, y].map((v) => (v * km * 1000) / N - km * 500);
  };
  /** How far a point is from the nearest crossing of a step, in metres. */
  const offGrid = async (page, point, step) => {
    const metres = await metresOf(page, point);
    return Math.max(...metres.map((v) => Math.abs(v - Math.round(v / step) * step)));
  };
  const placeOfMetres = async (page, metres) => {
    const {km, N} = await page.evaluate(() => window.__kartograf.world());
    return metres.map((v) => ((v + km * 500) * N) / (km * 1000));
  };
  /** Moves the pointer beside a place, a few pixels away. */
  const pointNear = async (page, place, [dx, dy] = [NEAR, NEAR]) => {
    const [x, y] = await read.screenOf(page, ...place);
    await page.mouse.move(x + dx, y + dy);
    await settle(page);
  };
  const pressHere = async (page) => {
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
  };
  const clickNear = async (page, place, away) => {
    await pointNear(page, place, away);
    await pressHere(page);
  };
  /** Leaves one target. */
  const snapOnlyTo = async (page, target) => {
    for (const id of [...ALONE, 'guides', 'align'])
      if (await page.locator(`#snap-${id}`).count())
        await page.setChecked(`#snap-${id}`, id === target);
    await settle(page);
  };

  /* ---------- guidelines ---------- */

  const guides = (page) => page.evaluate(() => window.__kartograf.world().guides);
  /** Takes «Построения» with one of its kinds. */
  const takeKind = async (page, type) => {
    if ((await read.tool(page)) !== 'drafting') await ui.runCommand(page, 'drafting');
    await page.click(`#toolChips [data-guide="${type}"]`);
    await settle(page);
  };
  const clickAt = (page, place) => clickNear(page, place, [0, 0]);

  const rowOf = (page, name) =>
    page.locator('#guideList .guiderow', {has: page.locator(`.guidename span >> text="${name}"`)});

  return {
    ...{
      roads,
      state,
      undoN,
      press,
      zoomTo,
      marker,
      setStep,
      stepsShown,
      metresOf,
      offGrid,
      placeOfMetres,
      pointNear,
      pressHere,
      clickNear,
      clickAt,
      snapOnlyTo,
      guides,
      takeKind,
      rowOf,
    },
  };
}

module.exports = {snappingSteps, HOLD, NEAR, ALONE};
