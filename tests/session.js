// A browser for one case: pages with a chosen window, language and profile, named checks and the JSON report that
// tests/run.js reads.
'use strict';
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const ui = require('./ui');

/** Runs in the page before its scripts: remembered settings, or a browser that refuses to remember anything. */
function prepareStorage({stored, isBlocked}) {
  if (isBlocked) {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    });
    return;
  }
  if (sessionStorage.getItem('isPrepared')) return; // a reload keeps what the page has written
  sessionStorage.setItem('isPrepared', '1');
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
}

/** @param {string} dir the folder with test.html, where pictures go too */
async function startSession(dir) {
  const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  const errors = [];
  const report = {};

  /** A page with a new profile. `stored` goes to localStorage under `kartograf.` before the first start. */
  async function open({size = [1440, 900], lang = 'ru', stored = {}, isBlocked, ...context} = {}) {
    const profile = await browser.newContext({
      locale: 'ru-RU',
      viewport: {width: size[0], height: size[1]},
      acceptDownloads: true,
      ...context,
    });
    const values = Object.entries({lang, ...stored}).map(([key, v]) => [`kartograf.${key}`, v]);
    await profile.addInitScript(prepareStorage, {stored: Object.fromEntries(values), isBlocked});
    const page = await profile.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await ui.whenReady(page);
    return page;
  }

  function check(name, isOk, got = null) {
    report[name] = got;
    if (!isOk) errors.push(`${name}: ${JSON.stringify(got)}`);
  }

  /**
   * Runs the parts one after another, so that only one page works at a time, and prints the report.
   * PART=newWorld,settings in the environment runs only these parts when the case file is started by hand:
   * node tests/cases/dialogs.js tests/out. The report then begins with what was skipped. tests/run.js drops PART.
   */
  async function run(parts) {
    const names = Object.keys(parts);
    const chosen = process.env.PART ? process.env.PART.split(',') : names;
    const unknown = chosen.filter((name) => !names.includes(name));
    const skipped = names.filter((name) => !chosen.includes(name));
    if (unknown.length) errors.push(`no such part: ${unknown}`);
    for (const [name, part] of Object.entries(parts)) {
      if (skipped.includes(name)) continue;
      try {
        await part();
      } catch (e) {
        errors.push(`${name}: ${e.stack}`);
      }
      await Promise.all(browser.contexts().map((profile) => profile.close()));
    }
    await browser.close();
    const partial = skipped.length ? {'PARTIAL RUN, skipped': skipped} : {};
    console.log(JSON.stringify({...partial, ...report, errors}, null, 1));
  }

  const shot = (page, name) => page.screenshot({path: path.join(dir, `${name}.png`)});
  return {open, check, run, shot};
}

/** Two frames of the page: what was asked for is drawn. */
const settle = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Short reads of the page's state through its test hooks. */
const read = {
  tool: (page) => page.evaluate(() => window.__kartograf.tool()),
  brush: (page) => page.evaluate(() => ({...window.__kartograf.brush()})),
  undoN: (page) => page.evaluate(() => window.__kartograf.undoN()),
  camera: (page) => page.evaluate(() => window.__kartograf.camera()),
  height: (page, x, y) => page.evaluate((at) => window.__kartograf.elevAt(...at), [x, y]),
  screenOf: (page, x, y) => page.evaluate((at) => window.__kartograf.screenOf(...at), [x, y]),
  focus: (page) => page.evaluate(() => document.activeElement.id),
};

module.exports = {startSession, settle, read};
