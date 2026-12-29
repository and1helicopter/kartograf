'use strict';
// An edit changes only its own area. Beside a finished mountain the case draws strokes in 2D and 3D, a cliff, a
// canyon, an eroded patch and peaks, and compares heights and biomes cell by cell with those before the edit.
const {chromium} = require('playwright');
const {SOFTWARE_GL, openPage, runCase} = require('../relief-page');
const ui = require('../ui');

const dir = process.argv[2];
const PAGE_NAMES = 'biome,orbit,erodeCore,setErodeCore:(f)=>{erodeCore=f}';

// The finished mountain stands at (200, 256) on a map of 512 x 512 cells, 40 km wide.
const HORN = {
  peakForm: 'horn',
  peakH: 4478,
  peakSteep: 52,
  peakFaces: 4,
  peakTwin: 0,
  peakRough: 0.6,
  peakWidth: 0,
  peakRot: 0,
  peakGlacier: true,
  peakSnow: 3300,
};
const TWIN = {
  ...HORN,
  peakForm: 'twin',
  peakH: 4710,
  peakSteep: 56,
  peakTwin: 900,
  peakRough: 0.7,
};
const PYRAMID = {...HORN, peakForm: 'pyramid', peakH: 4858, peakSteep: 42, peakFaces: 3};

const HIGH_MOUNTAINS = 8;
const LINE = {from: [290, 200], to: [290, 330]};
const STROKES = [
  {
    name: 'high mountains, held',
    tool: 'terrain',
    brush: {terrain: HIGH_MOUNTAINS, size: 60},
    from: [290, 256],
    holdMs: 2500,
    keepsHeight: 0.85,
    minTouched: 0.8,
  },
  {
    name: 'high mountains, line',
    tool: 'terrain',
    brush: {terrain: HIGH_MOUNTAINS, size: 60},
    ...LINE,
    keepsHeight: 0.7,
    minTouched: 0.8,
  },
  {
    name: 'raise, held',
    tool: 'raise',
    brush: {size: 60},
    from: [290, 256],
    holdMs: 2500,
    minTouched: 0.8,
  },
  {name: 'ridge', tool: 'ridge', brush: {size: 40}, from: [270, 200], to: [270, 330]},
  {
    name: 'flatten',
    tool: 'flatten',
    brush: {size: 40, flatH: 900, flatMode: 'both'},
    from: [262, 256],
    to: [290, 256],
  },
];

const LINE_TOOLS = [
  {
    kind: 'cliff',
    points: [
      [260, 180],
      [262, 330],
    ],
    brush: {cliffH: 400, cliffSlope: 200, cliffReach: 1500},
  },
  {
    kind: 'canyon',
    points: [
      [262, 180],
      [262, 330],
    ],
    brush: {canyonDepth: 300, canyonTop: 1200, canyonFloor: 150},
  },
];

/** Installs window.edits: the test map and the comparisons. Runs in the page. */
function installEdits() {
  const SIDE = 512;
  const hooks = window.__kartograf;
  const copy = () => ({elev: window.probe().elev.slice(), biome: window.probe().biome.slice()});
  let before = null; // the map before the edit
  let raw = null; // heights that the tool itself made, before the touch-up

  const newMap = (km) => {
    const elev = new Float32Array(SIDE * SIDE);
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++)
        elev[y * SIDE + x] =
          300 + 40 * Math.sin(x / 17) * Math.cos(y / 23) + 15 * Math.sin(x / 5 + y / 7);
    window.openFlat({N: SIDE, km, elev});
    Object.assign(hooks.brush(), {natural: true, strength: 1});
    Object.assign(hooks.ero(), {auto: true, autoStr: 0.5});
  };

  // the largest change in a cell that touches an unchanged one: a high value means a wall at the edge
  const edgeStep = (after) => {
    const changed = (i) => after[i] !== before.elev[i];
    let step = 0;
    for (let y = 1; y < SIDE - 1; y++)
      for (let x = 1; x < SIDE - 1; x++) {
        const i = y * SIDE + x;
        if (changed(i - 1) && changed(i + 1) && changed(i - SIDE) && changed(i + SIDE)) continue;
        step = Math.max(step, Math.abs(after[i] - before.elev[i]));
      }
    return Math.round(step);
  };

  /** @param {(i: number, x: number, y: number) => boolean} isInside the footprint of the edit */
  const outside = (isInside) => {
    const {elev, biome} = window.probe();
    const found = {cells: 0, largest: 0, biomes: 0};
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++) {
        const i = y * SIDE + x;
        if (isInside(i, x, y)) continue;
        if (elev[i] !== before.elev[i]) found.cells++;
        if (biome[i] !== before.biome[i]) found.biomes++;
        found.largest = Math.max(found.largest, Math.abs(elev[i] - before.elev[i]));
      }
    found.largest = Math.round(found.largest);
    return found;
  };

  // what the touch-up did to the cells that the tool had changed
  const touchUp = () => {
    const {elev} = window.probe();
    let cells = 0,
      touched = 0,
      rawTop = -Infinity,
      top = -Infinity;
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === before.elev[i]) continue;
      cells++;
      if (Math.abs(elev[i] - raw[i]) > 0.5) touched++;
      rawTop = Math.max(rawTop, raw[i]);
      top = Math.max(top, elev[i]);
    }
    return {
      cells,
      touched: share(touched, cells),
      rawTop: Math.round(rawTop),
      top: Math.round(top),
    };
  };

  const undoRestores = () => {
    hooks.undo();
    const {elev, biome} = window.probe();
    return (
      elev.every((h, i) => h === before.elev[i]) && biome.every((b, i) => b === before.biome[i])
    );
  };

  // the release of the button starts the touch-up; this listener comes first
  const keepRaw = () => (raw = window.probe().elev.slice());
  window.addEventListener('pointerup', keepRaw, true);

  const share = (count, total) => +(count / total).toFixed(3);

  // how much of a peak its rain reshaped: the same peak is placed once more with the rain switched off
  const rainOn = (after, place) => {
    const {erodeCore, setErodeCore} = window.probe();
    setErodeCore(() => null);
    place();
    const dry = window.probe().elev.slice();
    setErodeCore(erodeCore);
    hooks.undo();
    let raised = 0,
      rained = 0;
    for (let i = 0; i < dry.length; i++) {
      if (dry[i] === before.elev[i]) continue;
      raised++;
      if (Math.abs(after[i] - dry[i]) > 0.5) rained++;
    }
    return share(rained, raised);
  };

  const mapWithHorn = (horn) => {
    newMap(40);
    hooks.peakAt(200, 256, horn);
  };
  const remember = () => (before = copy());

  window.edits = {
    newMap,
    mapWithHorn,
    remember,

    changedByRelease: () =>
      window.probe().elev.reduce((sum, h, i) => sum + (h !== raw[i] ? 1 : 0), 0),

    strokeReport() {
      const {elev} = window.probe();
      return {
        outside: outside((i) => raw[i] !== before.elev[i]),
        edge: {raw: edgeStep(raw), after: edgeStep(elev)},
        ...touchUp(),
        undone: undoRestores(),
      };
    },

    line({kind, points, brush}) {
      remember();
      hooks.ero().auto = false;
      hooks.lineTool(kind, points, brush);
      keepRaw();
      hooks.undo();
      hooks.ero().auto = true;
      hooks.lineTool(kind, points, brush);
      return this.strokeReport();
    },

    /** `largest` is the largest change that the dabs made */
    erodeDabs({at: [cx, cy], size, count}) {
      remember();
      window.probe().pushUndo();
      Object.assign(hooks.brush(), {size});
      for (let k = 0; k < count; k++) hooks.dabAt(cx, cy, 'erode');
      const {elev} = window.probe();
      return {
        outside: outside((i, x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= size / 2),
        edge: edgeStep(elev),
        changed: elev.reduce((sum, h, i) => sum + (h !== before.elev[i] ? 1 : 0), 0),
        largest: Math.round(
          elev.reduce((most, h, i) => Math.max(most, Math.abs(h - before.elev[i])), 0),
        ),
        undone: undoRestores(),
      };
    },

    peak({at: [cx, cy], settings}) {
      remember();
      const {R} = hooks.peakAt(cx, cy, settings);
      const {biome} = window.probe();
      const elev = window.probe().elev.slice(); // undo below puts the old map back
      const radius = R / ((hooks.world().km * 1000) / SIDE);
      const found = {
        outside: outside((i, x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= radius),
        edge: edgeStep(elev),
        biomeOnly: 0, // cells with a new biome and the old height
        higher: 0, // cells of the old mountain as high as the new summit
        higherChanged: 0,
        iced: 0, // cells with a new biome: the peak paints only ice
      };
      for (let i = 0; i < elev.length; i++) {
        const isRaised = elev[i] !== before.elev[i];
        if (biome[i] !== before.biome[i]) {
          found.iced++;
          if (!isRaised) found.biomeOnly++;
        }
        if (before.elev[i] < settings.peakH) continue;
        found.higher++;
        if (isRaised) found.higherChanged++;
      }
      const undone = undoRestores();
      return {...found, undone, rained: rainOn(elev, () => hooks.peakAt(cx, cy, settings))};
    },

    singlePeak(settings) {
      newMap(80);
      return this.peak({at: [256, 256], settings});
    },
  };
}

/** The checks common to all edits, as messages. */
function commonFailures(name, {outside, undone}) {
  const failures = [];
  if (outside.cells)
    failures.push(`${name}: ${outside.cells} cells changed outside, up to ${outside.largest} m`);
  if (outside.biomes) failures.push(`${name}: ${outside.biomes} biomes changed outside`);
  if (!undone) failures.push(`${name}: undo does not restore the map`);
  return failures;
}

function strokeFailures({name, keepsHeight = 0, minTouched = 0}, result) {
  const {edge, touched, rawTop, top, cells} = result;
  const failures = commonFailures(name, result);
  if (!cells) failures.push(`${name}: the tool changed nothing`);
  if (edge.after > 1.5 * edge.raw + 15)
    failures.push(`${name}: a step of ${edge.after} m at the edge, ${edge.raw} m without erosion`);
  if (!touched || touched < minTouched)
    failures.push(`${name}: the touch-up reached only ${touched} of the cells`);
  if (top < keepsHeight * rawTop) failures.push(`${name}: the top fell from ${rawTop} to ${top} m`);
  return failures;
}

async function drag(page, {from, to, holdMs = 600}, toScreen) {
  await page.mouse.move(...(await toScreen(from)));
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  if (to) await page.mouse.move(...(await toScreen(to)), {steps: 20});
  await page.mouse.up();
}

const selectBrush = (page, {tool, brush}) =>
  page.evaluate(
    ([id, settings]) => {
      window.__kartograf.setTool(id);
      Object.assign(window.__kartograf.brush(), settings);
    },
    [tool, brush],
  );

async function checkStrokes(page, report, errors) {
  const toScreen = (point) => page.evaluate((at) => window.__kartograf.screenOf(...at), point);
  await page.evaluate((horn) => window.edits.mapWithHorn(horn), HORN);
  await page.waitForTimeout(500);
  for (const stroke of STROKES) {
    await selectBrush(page, stroke);
    await page.evaluate(() => void window.edits.remember());
    await drag(page, stroke, toScreen);
    const result = await page.evaluate(() => window.edits.strokeReport());
    report[stroke.name] = result;
    errors.push(...strokeFailures(stroke, result));
  }
  await checkUndoInStroke(page, {view: '2D', toScreen}, report, errors);
}

async function checkLinesAndErosion(page, report, errors) {
  await page.evaluate((horn) => window.edits.mapWithHorn(horn), HORN);
  for (const line of LINE_TOOLS) {
    const result = await page.evaluate((tool) => window.edits.line(tool), line);
    report[line.kind] = result;
    errors.push(...strokeFailures({name: line.kind}, result));
  }
  const dabs = {at: [262, 256], size: 40, count: 5};
  const eroded = await page.evaluate((options) => window.edits.erodeDabs(options), dabs);
  report.erosion = eroded;
  errors.push(...commonFailures('erosion', eroded));
  if (!eroded.changed) errors.push('erosion: the brush changed nothing');
  if (eroded.edge > 15) errors.push(`erosion: a step of ${eroded.edge} m at the edge`);

  // the smallest brushes, off the grid on a steep flank: most of their few cells must feel the rain
  for (const size of [2, 3, 4, 5]) {
    const name = `erosion, size ${size}`;
    const tiny = await page.evaluate((options) => window.edits.erodeDabs(options), {
      at: [220.3, 250.6],
      size,
      count: 20,
    });
    report[name] = tiny;
    errors.push(...commonFailures(name, tiny));
    const circle = Math.PI * (size / 2) ** 2;
    if (tiny.changed < circle / 2 || tiny.largest < 10)
      errors.push(`${name}: only ${tiny.changed} cells changed, up to ${tiny.largest} m`);
  }
}

async function checkPeaks(page, report, errors) {
  const peaks = [
    {name: 'twin peak beside the horn', at: [300, 256], settings: TWIN},
    {
      name: 'low peak over the horn',
      at: [225, 256],
      settings: {...HORN, peakH: 2500, peakWidth: 9, peakSnow: 1800},
      overlapsHigher: true,
    },
  ];
  for (const peak of peaks) {
    const result = await page.evaluate((options) => window.edits.peak(options), peak);
    report[peak.name] = result;
    errors.push(...commonFailures(peak.name, result));
    if (result.biomeOnly)
      errors.push(`${peak.name}: ${result.biomeOnly} biomes changed on old ground`);
    if (!result.iced) errors.push(`${peak.name}: no ice`);
    if (result.rained < 0.5)
      errors.push(`${peak.name}: the rain reached only ${result.rained} of the cells`);
    if (peak.overlapsHigher && !result.higher)
      errors.push(`${peak.name}: no higher ground under the peak, nothing is checked`);
    if (result.higherChanged)
      errors.push(`${peak.name}: ${result.higherChanged} cells of the higher mountain changed`);
  }
  for (const shape of [HORN, PYRAMID, TWIN])
    for (const peakRot of [0, 45]) {
      const name = `single ${shape.peakForm}, ${peakRot} degrees`;
      const result = await page.evaluate((settings) => window.edits.singlePeak(settings), {
        ...shape,
        peakRot,
      });
      report[name] = result;
      errors.push(...commonFailures(name, result));
      if (result.edge > 100) errors.push(`${name}: a step of ${result.edge} m at the edge`);
    }
}

/** Ctrl+Z while the button is held: the release must leave alone what is on the map, the earlier edit above all. */
async function checkUndoInStroke(page, {view, toScreen}, report, errors) {
  const stroke = {tool: 'raise', brush: {size: 40}, from: [240, 256]};
  for (const history of ['empty', 'one edit']) {
    const name = `undo in a stroke, ${view}, history: ${history}`;
    await page.evaluate(
      ([isEmpty, horn]) =>
        isEmpty ? window.edits.newMap(40) : void window.edits.mapWithHorn(horn),
      [history === 'empty', HORN],
    );
    await page.waitForFunction(() => document.querySelector('#load3d').hidden);
    // a newly opened map never starts armed: editing in 3D has to be switched on again
    if (view === '3D') await ui.setSculpting(page, true);
    await page.waitForTimeout(500);
    await selectBrush(page, stroke);
    const steps = await page.evaluate(() => window.__kartograf.undoN());
    const [x, y] = await toScreen(stroke.from);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.keyboard.press('Control+z');
    // drawing goes on after the undo
    await page.mouse.move(x + 6, y + 6, {steps: 4});
    await page.waitForTimeout(300);
    const drawn = await page.evaluate(() => window.__kartograf.undoN());
    await page.mouse.up();
    const result = await page.evaluate(() => ({
      changedByRelease: window.edits.changedByRelease(),
      pointersDown: window.probe().orbit.ptrs.size,
    }));
    report[name] = {steps, afterUndo: drawn, ...result};
    if (steps !== (history === 'empty' ? 0 : 1) || drawn !== steps)
      errors.push(`${name}: the history has ${steps} steps before the stroke, ${drawn} after undo`);
    if (result.changedByRelease)
      errors.push(`${name}: the release changed ${result.changedByRelease} cells`);
    if (result.pointersDown) errors.push(`${name}: 3D still holds a pointer after the release`);
  }
}

async function checkStroke3D(page, report, errors) {
  const stroke = {name: 'raise in 3D', tool: 'raise', brush: {size: 40}, from: [270, 256]};
  await page.evaluate((horn) => window.edits.mapWithHorn(horn), HORN);
  await page.click('#v3d');
  await page.waitForFunction(() => document.querySelector('#load3d').hidden);
  await page.evaluate(() => {
    window.__kartograf.orbit({tx: 30, tz: 0, r: 500, theta: 0, phi: 0.3});
    window.__kartograf.setTool('raise'); // a brush in hand sculpts
  });
  await page.waitForTimeout(500);
  await selectBrush(page, stroke);
  await page.evaluate(() => void window.edits.remember());
  // several dabs beside the horn: the pointer moves there and back
  const toScreen = (point) => page.evaluate((at) => window.__kartograf.project3D(...at), point);
  await drag(page, {from: stroke.from, to: [276, 262]}, toScreen);
  const result = await page.evaluate(() => window.edits.strokeReport());
  report[stroke.name] = result;
  errors.push(...strokeFailures(stroke, result));
  await checkUndoInStroke(page, {view: '3D', toScreen}, report, errors);
}

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, PAGE_NAMES);
    await page.evaluate(installEdits);
    await checkStrokes(page, report, errors);
    await checkLinesAndErosion(page, report, errors);
    await checkPeaks(page, report, errors);
    await checkStroke3D(page, report, errors);
  },
  SOFTWARE_GL,
);
