// Steps many cases share: how the interface is worked, in one place, so that a change of the interface changes one
// file. They press the same controls a person does. What a step leads to is checked by the case.
'use strict';

/** Waits until the page can be worked with; the first fit is repeated when the fonts are ready. */
async function whenReady(page) {
  await page.waitForSelector('#groupList .group', {state: 'attached', timeout: 60000});
  await page.waitForTimeout(900);
}

const isShown = (page, selector) => page.isVisible(selector);

/* ---------- groups, commands and menus ---------- */

/** Every command of the page: {id, group, kind, name, keys, spaces, isTool, isPlanned}. */
const listCommands = (page) => page.evaluate(() => window.__kartograf.commands());

async function commandById(page, id) {
  const command = (await listCommands(page)).find((item) => item.id === id);
  if (!command) throw new Error(`no command "${id}"`);
  return command;
}

const openGroupOf = (page) => page.getAttribute('#groupList [aria-expanded="true"]', 'data-group');

/** Shows the tools of a group. This pauses the tool in hand, as it does for a person. */
async function openGroup(page, group) {
  if ((await openGroupOf(page)) !== group) await page.click(`#groupList [data-group="${group}"]`);
}

/** Presses a command in its strip. One that cannot run now takes the press too: it tells why. */
async function runCommand(page, id) {
  const {group} = await commandById(page, id);
  await openGroup(page, group);
  await page.click(`#toolList .cmds:not(.pins) [data-command="${id}"]`, {force: true});
}

/** Chooses a command in a menu of the header: `file`, `projectMenu`, `settings` or `help`. */
async function runFromMenu(page, menu, id) {
  const isWide = await isShown(page, '#menuBar');
  await page.click(isWide ? `[data-menu="${menu}"]` : '#menuAll');
  await page.click(`#menuPopover [data-command="${id}"]`);
}

/** Chooses an item of the open menu by its whole label. */
const chooseItem = (page, label) => page.click(`#menuPopover >> text="${label}"`);

/** Ids of the tools that can be taken now, of one group or of all of them. */
async function listTools(page, group = '') {
  const before = await openGroupOf(page);
  const groups = group
    ? [group]
    : await page
        .locator('#groupList .group')
        .evaluateAll((buttons) => buttons.map((button) => button.dataset.group));
  const ids = [];
  for (const name of groups) {
    await openGroup(page, name);
    const shown = await page
      .locator('#toolList .cmds:not(.pins) [data-tool][aria-disabled="false"]')
      .evaluateAll((buttons) => buttons.map((button) => button.dataset.tool));
    ids.push(...shown);
  }
  await openGroup(page, before);
  if (await isShown(page, '#statusTool.paused')) await page.keyboard.press('Escape');
  return ids;
}

const pickTool = runCommand;

/** Shows the map in one of its ways: `map`, `relief`, `height` or `biome`. */
const setMapMode = (page, mode) => runCommand(page, `view${mode[0].toUpperCase()}${mode.slice(1)}`);

/** Goes to the 2D map, the 3D view, the sketch, the diagram or the caves. */
async function openSpace(page, space) {
  if (space === 'map') await page.click('#v2d');
  else if (space === 'scene') await page.click('#v3d');
  else if (space === 'caves') await runCommand(page, 'caves');
  else {
    await page.click('#modesBtn');
    await page.click(`#menuPopover [data-command="${space}"]`);
  }
}

/* ---------- panels ---------- */

async function openProps(page) {
  if (!(await isShown(page, '#props'))) await page.click('#propsBtn');
  await page.waitForSelector('#props', {state: 'visible'});
}

async function closeProps(page) {
  if (await isShown(page, '#props')) await page.click('#props [data-panel-close]');
}

/** Brings one tab of «Свойства» forward: `tool` or `selection`. */
async function openPropsTab(page, tab) {
  await openProps(page);
  if (await isShown(page, `#${tab}Tab`)) await page.click(`#${tab}Tab`);
}

async function openLayers(page) {
  if (!(await isShown(page, '#structure'))) await runFromMenu(page, 'projectMenu', 'layers');
  await page.click('#layersTab');
}

/** Opens the list of the world and its regions. */
async function openPlaces(page) {
  if (!(await isShown(page, '#structure'))) await runFromMenu(page, 'projectMenu', 'places');
  await page.click('#areasTab');
}

async function closeStructure(page) {
  if (await isShown(page, '#structure')) await page.click('#structure [data-panel-close]');
}

/* ---------- values ---------- */

/** Chooses a target of the armed tool: a chip where they stand side by side, else an item of its menu. */
async function chooseTarget(page, attribute, value) {
  const chip = page.locator(`#toolChips [${attribute}="${value}"]`);
  if (await chip.isVisible()) {
    await chip.click();
    return;
  }
  await page.click('#toolTarget');
  await page.click(`#targetMenu [${attribute}="${value}"]`);
}

/** Types a value into a field of «Свойства» and applies it with Enter. */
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

/* ---------- dialogs ---------- */

const SETTINGS = {
  setLook: 'setGeneral',
  setFrame: 'setInterface',
  setKeys: 'setShortcuts',
  setStyle: 'mapStyle',
  setGrid: 'set3d',
  setSaving: 'setSaving',
  setMouse: 'setControls',
  setWalk: 'setWalking',
};

/** Opens the settings at a section, a key of SETTINGS. */
async function openSettings(page, section = 'setLook') {
  if (await isShown(page, '#setModal')) await page.click(`#setNav [data-section="${section}"]`);
  else await runFromMenu(page, 'settings', SETTINGS[section]);
}

const openNewWorld = (page) => runFromMenu(page, 'file', 'newWorld');
const openProject = (page) => runFromMenu(page, 'projectMenu', 'project');
const openGuide = (page) => runFromMenu(page, 'help', 'guide');

/** Chooses a program in the export dialog; a second click on the same card applies its preset again. */
const chooseExportTarget = (page, id) => page.click(`#exTargets [value="${id}"]`);

/* ---------- the map ---------- */

/** Where a named object of the open map stands on the page. */
const placeOf = (page, name) =>
  page.evaluate((wanted) => {
    const app = window.__kartograf;
    const {x, y} = app.world().pois.find((object) => object.name === wanted);
    return app.screenOf(x, y);
  }, name);

/** Turns sculpting in 3D on or off: a brush sculpts, «Выбор» gives the button back to the camera. */
const setSculpting = (page, isOn) => runCommand(page, isOn ? 'raise' : 'select');

/** Counts a variant from the open sketch, accepts everything and applies it. @returns {Promise<string>} the last message */
const buildFromSketch = (page) =>
  page.evaluate(async () => {
    const kartograf = window.__kartograf;
    kartograf.skStage('model');
    await kartograf.generation.count();
    for (const category of ['relief', 'biomes', 'rivers', 'places', 'roads', 'zones'])
      kartograf.generation.allow(category, true);
    kartograf.generation.decideAll('yes');
    kartograf.generation.apply();
    return document.getElementById('toast').textContent;
  });

module.exports = {
  whenReady,
  listCommands,
  openGroupOf,
  openGroup,
  runCommand,
  runFromMenu,
  chooseItem,
  listTools,
  pickTool,
  setMapMode,
  openSpace,
  openProps,
  closeProps,
  openPropsTab,
  openLayers,
  openPlaces,
  closeStructure,
  chooseTarget,
  typeValue,
  setSlider,
  openSettings,
  openNewWorld,
  openProject,
  openGuide,
  chooseExportTarget,
  placeOf,
  setSculpting,
  buildFromSketch,
};
