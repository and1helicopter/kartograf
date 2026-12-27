// Steps many cases share: how the interface is worked, in one place, so that a change of the interface changes one
// file. They press the same controls a person does. What a step leads to is checked by the case.
'use strict';

/** Waits until the page can be worked with; the first fit is repeated when the fonts are ready. */
async function whenReady(page) {
  await page.waitForSelector('#launchBtn', {state: 'attached', timeout: 60000});
  await page.waitForTimeout(900);
}

const isShown = (page, selector) => page.isVisible(selector);

async function openLauncher(page) {
  if (!(await isShown(page, '#launcher'))) await page.click('#launchBtn');
  await page.waitForSelector('#launcher', {state: 'visible'});
}

const closeLauncher = (page) => page.keyboard.press('Escape');

/** Ids of the tools the launcher offers, of one group or of all. The launcher is closed again. */
async function listTools(page, group = '') {
  await openLauncher(page);
  if (group && !(await page.locator(`#launcherTools [data-group="${group}"]`).count())) {
    throw new Error(`the launcher has no group "${group}"`);
  }
  const ids = await page
    .locator(`#launcherTools ${group && `[data-group="${group}"]`} .tool`)
    .evaluateAll((buttons) => buttons.map((button) => button.dataset.tool));
  await closeLauncher(page);
  return ids;
}

/** Takes a tool from the launcher, or from the palette of Studio, which replaces it; `group` tells the two «Удалить» and the two «Объект» apart. */
async function pickTool(page, id, group = '') {
  const isPalette = await isShown(page, '#palette');
  if (!isPalette) await openLauncher(page);
  const list = isPalette ? '#paletteTools' : '#launcherTools';
  const scope = group && `[data-group="${group}"] `;
  await page.locator(`${list} ${scope}[data-tool="${id}"]`).first().click();
}

async function openInspector(page) {
  if (!(await isShown(page, '#inspector'))) await page.click('#dockSettings');
  await page.waitForSelector('#inspector', {state: 'visible'});
}

async function closeInspector(page) {
  if (await isShown(page, '#inspectorClose')) await page.click('#inspectorClose');
}

async function openLayers(page) {
  if (!(await isShown(page, '#mapOpts'))) await page.click('#layersToggle');
  await page.waitForSelector('#mapOpts', {state: 'visible'});
}

async function closeLayers(page) {
  if (await isShown(page, '#mapOpts')) await page.click('#layersToggle');
}

/** Chooses a target of the armed tool: a chip where they stand in the dock, else an item of its menu. */
async function chooseTarget(page, attribute, value) {
  const chip = page.locator(`#dockChips [${attribute}="${value}"]`);
  if (await chip.isVisible()) {
    await chip.click();
    return;
  }
  await page.click('#dockTarget');
  await page.click(`#dockMenu [${attribute}="${value}"]`);
}

/** Types a value into a field of the dock and applies it with Enter. */
async function typeValue(page, id, text) {
  await page.fill(`#${id}-v`, text);
  await page.press(`#${id}-v`, 'Enter');
}

/** Puts a slider exactly at a value, as its own unit has it. */
const setSlider = (page, id, value) =>
  page.locator(`#${id}`).evaluate((slider, to) => {
    slider.value = to;
    slider.dispatchEvent(new Event('input', {bubbles: true}));
  }, value);

/** Opens the settings at a section: `setLook`, `setStyle`, `setGrid`. */
async function openSettings(page, section) {
  if (!(await isShown(page, '#setModal'))) await page.click('#setBtn');
  const tab = page.locator(`#setNav [data-section="${section}"]`);
  if (section && (await tab.count())) await tab.click();
}

/** Chooses a program in the export dialog; a second click on the same card applies its preset again. */
const chooseExportTarget = (page, id) => page.click(`#exTargets [value="${id}"]`);

/** Opens the list of the world and its regions beside the name of the map. */
async function openPlaces(page) {
  if (!(await isShown(page, '#places'))) await page.click('#placesBtn');
  await page.waitForSelector('#places', {state: 'visible'});
}

/** Where a named object of the open map stands on the page. */
const placeOf = (page, name) =>
  page.evaluate((wanted) => {
    const app = window.__kartograf;
    const {x, y} = app.world().pois.find((object) => object.name === wanted);
    return app.screenOf(x, y);
  }, name);

/** Turns sculpting in 3D on or off: «Лепка» or «Осмотр». */
const setSculpting = (page, isOn) => page.click(isOn ? '#v3Edit' : '#v3View');

module.exports = {
  setSculpting,
  whenReady,
  openLauncher,
  closeLauncher,
  listTools,
  pickTool,
  openInspector,
  closeInspector,
  openLayers,
  closeLayers,
  chooseTarget,
  typeValue,
  setSlider,
  openSettings,
  chooseExportTarget,
  openPlaces,
  placeOf,
};
