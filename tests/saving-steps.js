// Steps that the cases of saving, the start page and recovery share. Storage is simulated: see fake-storage.js.
'use strict';
const {settle, read} = require('./session');
const {fakeStorage} = require('./fake-storage');
const ui = require('./ui');

/** Opens a page on simulated storage; `fake` goes to `fakeStorage`. */
async function openOnFake(session, {fake, ...options} = {}) {
  const page = await session.open({
    size: [1366, 768],
    acceptDownloads: false,
    prepare: fakeStorage(fake),
    ...options,
  });
  page.setDefaultTimeout(8000);
  await settle(page);
  return page;
}

/** What the header says: the state of the project, and the line about the copy for recovery. */
const markOf = (page) =>
  page.evaluate(() => {
    const textOf = (id) => {
      const mark = document.getElementById(id);
      return mark.hidden ? '' : mark.textContent;
    };
    return {state: textOf('saveState'), copy: textOf('fileState')};
  });
const waitForMark = (page, text) =>
  page.waitForFunction((wanted) => {
    const mark = document.getElementById('saveState');
    return !mark.hidden && mark.textContent === wanted;
  }, text);

/** Changes the simulated world: `next`, `answer`, `writeError`, `dbError`. */
const setFake = (page, changes) =>
  page.evaluate((values) => Object.assign(window.__fake, values), changes);
/** What the simulated disk has got. */
const diskOf = (page) =>
  page.evaluate(() => {
    const {files, writes, downloads, pickerCalls} = window.__fake;
    const names = [...files].map(([name, {text}]) => [
      name,
      text ? JSON.parse(text).world.name : '',
    ]);
    return {files: Object.fromEntries(names), writes, downloads, pickerCalls};
  });

/** An edit without a step: a new name. It is typed into the field of the header. */
async function rename(page, name) {
  await page.fill('#mapName', name);
  await page.locator('#mapName').blur();
  await settle(page);
}
async function stroke(page, x, y) {
  await ui.pickTool(page, 'raise');
  await ui.closeProps(page);
  await page.mouse.move(...(await read.screenOf(page, x, y)));
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await settle(page);
}

/** Starts the page again with the same simulated storage, after the copy for recovery has been written. */
async function reload(page) {
  await page.waitForFunction(() => window.__kartograf.saveInfo().state !== 'pending');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__fake.keep());
  await page.reload();
  await ui.whenReady(page);
  await settle(page);
}

/** Saves through the dialog. @param {string} way `file`, `folder`, `library` or `download` */
async function saveBy(page, way, next = '', key = 'Control+S') {
  if (next) await setFake(page, {next});
  await page.keyboard.press(key);
  await page.click(`#saveWays [data-way="${way}"]`);
  await settle(page);
}
/** The text of an open dialog, or an empty one. */
const dialogText = async (page, id) =>
  (await page.isVisible(`#${id}`)) ? page.innerText(`#${id} .dialog`) : '';

module.exports = {
  openOnFake,
  markOf,
  waitForMark,
  setFake,
  diskOf,
  rename,
  stroke,
  reload,
  saveBy,
  dialogText,
};
