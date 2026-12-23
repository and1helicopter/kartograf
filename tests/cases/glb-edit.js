// The map is edited while the tunnels are cut out of the GLB: the model begins anew with the new
// ground, and after several tries the export says in both languages why it stops.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];

// the next cuts are each followed by an edit
const EDIT_CUTS = `editDuringCuts: (edits) => {
  const real = cutGround,
    state = {starts: 0};
  cutGround = async (...given) => {
    state.starts++;
    const cut = await real(...given);
    if (state.starts <= edits) {
      elev[state.at] = state.height = 3000 + state.starts;
      markDirty(state.at % N, Math.floor(state.at / N), (state.at % N) + 1, Math.floor(state.at / N) + 1);
    }
    return cut;
  };
  return Object.assign(state, {end: () => { cutGround = real; }});
}`;
const NAMES = `${EDIT_CUTS},buildGLB,GLB_TRIES`;

const digTunnel = () => {
  window.openFlat({N: 256, km: 10, elev: new Float32Array(256 * 256).fill(200)});
  const points = [
    {x: 400, y: 500, depth: 0},
    {x: 500, y: 500, depth: 60},
    {x: 600, y: 500, depth: 0},
  ];
  window.probe().active.caves = [{name: 'Test', radius: 12, points}];
};

/** Builds a small GLB while the first `edits` cuts are each followed by an edit of the map. */
async function buildDuring(edits) {
  const {editDuringCuts, buildGLB, N} = window.probe(),
    state = editDuringCuts(edits);
  state.at = 60 * N + 60;
  try {
    const {bytes, maxY} = await buildGLB(N, 256);
    return {starts: state.starts, size: bytes.length, top: maxY, height: state.height};
  } catch (error) {
    return {starts: state.starts, error: error.message};
  } finally {
    state.end();
  }
}

/** What the export dialog says when the map does not come to rest. */
async function exportDuringEdits() {
  const {editDuringCuts, N} = window.probe(),
    text = document.querySelector('#exProgress'),
    pause = () => new Promise((resolve) => setTimeout(resolve, 100));
  window.__kartograf.setLang('en');
  document.querySelector('#exGlb').checked = true;
  const state = editDuringCuts(Infinity);
  state.at = 60 * N + 60;
  document.querySelector('#exGo').click();
  await pause();
  while (document.querySelector('#exGo').disabled) await pause();
  await pause();
  state.end();
  const shown = text.textContent;
  window.__kartograf.setLang('ru');
  return shown;
}

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, NAMES);
    await page.evaluate(digTunnel);
    const tries = await page.evaluate(() => window.probe().GLB_TRIES);
    report.quiet = await page.evaluate(buildDuring, 0);
    assert.equal(report.quiet.starts, 1, 'the model begins anew without an edit');
    report.once = await page.evaluate(buildDuring, 1);
    assert.equal(report.once.starts, 2, 'the model does not begin anew after an edit');
    assert.ok(report.once.top > report.quiet.top + 100, 'the model has the ground before the edit');
    report.always = await page.evaluate(buildDuring, 99);
    assert.equal(report.always.starts, tries);
    assert.match(report.always.error, /карта изменилась/);
    report.message = await page.evaluate(exportDuringEdits);
    assert.match(report.message, /^Export error: the map changed/);
    assert.ok(!/[а-яё]/i.test(report.message), 'Russian in the English message');
  },
  SOFTWARE_GL,
);
