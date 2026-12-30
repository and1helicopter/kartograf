// Steps for the files of the simulated disk (fake-storage.js): what lies there, what has touched it, choosing a file by
// its folder and name, and another program that changes a file.
'use strict';
const {settle} = require('./session');
const {setFake} = require('./saving-steps');
const ui = require('./ui');

/** The files: the version of the history (0: none) and the name of the map; null for an empty file. */
const disk = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...window.__fake.files].map(([name, {text}]) => {
        const project = text && JSON.parse(text);
        return [name, project ? [project.history?.v || 0, project.world.name] : null];
      }),
    ),
  );
/** What has touched the disk, as «act path». */
const touches = (page) => page.evaluate(() => window.__fake.log.map((entry) => entry.join(' ')));
const forgetTouches = (page) => page.evaluate(() => (window.__fake.log.length = 0));

/** Whether a file was touched. A window that may empty a file counts whatever is chosen in it. */
async function touchesOf(page, name) {
  const pathOf = (entry) => entry.slice(entry.indexOf(' ') + 1).toLowerCase();
  const isTouch = (entry) => entry.startsWith('picker ') || pathOf(entry) === name.toLowerCase();
  return (await touches(page)).filter(isTouch);
}

/** «Файл на диске» in the open dialog: the folder, then the name. */
async function chooseFile(page, name, folder = 'карты') {
  await setFake(page, {next: {file: name, folder}});
  await page.click('#saveWays [data-way="file"]');
  await settle(page);
  if (!(await page.isVisible('#nameModal'))) return;
  await page.fill('#nameText', name);
  await page.keyboard.press('Enter');
}
async function saveTo(page, name, folder) {
  await page.keyboard.press('Control+Shift+S');
  await page.waitForSelector('#saveModal:not([hidden])');
  await page.waitForSelector('#saveWays [data-way]');
  await chooseFile(page, name, folder);
}

/**
 * Another program writes a file: the project of `from`, changed.
 * @param {{name?: string, world?: string, v?: number}} change `world` is another id of the world, `v` the version of
 *   its history
 */
const writeOutside = (page, file, {from = file, ...change}) =>
  page.evaluate(
    ([target, source, {name, world, v}]) => {
      const {files} = window.__fake;
      const project = JSON.parse(files.get(source).text);
      if (name) project.world.name = name;
      if (world) {
        const {docs} = project.history || {};
        if (docs) docs[world] = docs[project.world.id];
        if (docs) delete docs[project.world.id];
        project.world.id = world;
      }
      if (v) project.history.v = v;
      const file = {permission: 'granted', ...files.get(target)};
      files.set(target, {...file, text: JSON.stringify(project), at: ++window.__fake.clock});
    },
    [file, from, change],
  );

/** «Открыть…» with a file of the disk; unsaved work goes to «Восстановление». */
async function openFile(page, name) {
  await setFake(page, {next: name});
  await page.evaluate(() => (document.getElementById('toast').textContent = ''));
  await ui.runFromMenu(page, 'file', 'openFile');
  const isAsked = () => !document.getElementById('askModal').hidden;
  const isOver = () => !!document.getElementById('toast').textContent;
  await page.waitForFunction(`(${isAsked})() || (${isOver})()`);
  if (await page.isVisible('#askModal')) await page.click('#askGo');
  await page.waitForFunction(isOver);
  await settle(page);
}

module.exports = {
  ...{disk, touches, forgetTouches, touchesOf, chooseFile, saveTo, writeOutside, openFile},
};
