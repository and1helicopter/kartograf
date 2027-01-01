// What the checks of the link between a region and the world share. The regions are inert records: nothing is cut out of
// the world, and every number of theirs is written by the fixture itself.
'use strict';
const {settle} = require('./session');
const ui = require('./ui');

/** The frame of the region, in cells of the example world, and the grid of the region: 4 of its cells in one. */
const FRAME = {x: 200, y: 200, size: 128};
/** The ground of a frame: a slope of fixed heights, in metres. A region made from it has the same slope. */
const SLOPE = {west: 100, rise: 2};
const FRAME_MARGIN = 4; // cells of the world around a frame that belong to its slope and its biome

/**
 * Puts a region into the project that is the same as its frame, apart from what is asked for. The world gets a plain slope
 * and one biome there: then the heights of the region are known without any work on the ground.
 * @param {{name?: string, heights?: number, zones?: object[], pois?: object[], biome?: number, detailAmp?: number,
 *   frame?: {x: number, y: number, size: number}, side?: number, rise?: number,
 *   worldBiome?: number}} options
 *   `heights`: metres by which a square of 10 by 10 cells of the world is higher; `biome`: of another square;
 *   `worldBiome`: of that other square in the world; `frame`: another place, also between the cells of the world; `side`:
 *   cells of the region along a side; `rise`: metres by which each cell of the world is higher than the one to the west
 */
async function addFramedRegion(page, options = {}) {
  await page.evaluate(
    ([
      usual,
      slope,
      margin,
      {
        frame = usual,
        rise = slope.rise,
        side: n = 512,
        name = 'Долина',
        heights = 0,
        zones = [],
        pois = [],
        biome = 0,
        worldBiome = 0,
        detailAmp = 0,
      },
    ]) => {
      const app = window.__kartograf;
      const world = app.world();
      const cells = frame.size / n;
      const region = {...structuredClone({...world, sketch: undefined, atlas: undefined})};
      Object.assign(region, {kind: 'region', id: `region-${app.regions().length}`, name, N: n});
      Object.assign(region, {rect: {...frame}, km: (world.km * frame.size) / world.N, detailAmp});
      Object.assign(region, {elev: new Float32Array(n * n), biome: new Uint8Array(n * n)});
      const isInSquare = (x, y, [x0, y0]) => x >= x0 && x < x0 + 10 && y >= y0 && y < y0 + 10;
      const heightAt = (place) => slope.west + (place - frame.x) * rise;
      const [top, left] = [frame.y, frame.x].map((from) => Math.floor(from) - margin);
      for (let y = top; y < frame.y + frame.size + margin; y++)
        for (let x = left; x < frame.x + frame.size + margin; x++) {
          const isOwn = worldBiome && isInSquare(x - frame.x, y - frame.y, [60, 20]);
          world.biome[y * world.N + x] = isOwn ? worldBiome : 5;
          world.elev[y * world.N + x] = heightAt(x + 0.5);
        }
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const [wx, wy] = [x, y].map((value) => Math.floor((value + 0.5) * cells));
          const own = heightAt(frame.x + (x + 0.5) * cells);
          region.elev[y * n + x] = own + (isInSquare(wx, wy, [20, 20]) ? heights : 0);
          region.biome[y * n + x] = biome && isInSquare(wx, wy, [60, 20]) ? biome : 5;
        }
      // the objects that have a point in the frame, in the cells of the region
      const move = ([x, y, ...rest]) => [(x - frame.x) / cells, (y - frame.y) / cells, ...rest];
      const isInside = ([x, y]) =>
        x >= frame.x && y >= frame.y && x <= frame.x + frame.size && y <= frame.y + frame.size;
      const placed = (record) =>
        Object.fromEntries(
          Object.entries(record).map(([key, value]) => {
            if (['pts', 'course', 'outline', 'towers'].includes(key)) return [key, value.map(move)];
            if (['buildings', 'streets', 'walls'].includes(key)) return [key, value.map(placed)];
            if (key === 'x' || key === 'y') return [key, (value - frame[key]) / cells];
            return [key, value];
          }),
        );
      const pointsOf = ({x, y, pts, course, outline}) => pts || course || outline || [[x, y]];
      for (const list of [
        ...['rivers', 'roads', 'cliffs', 'canyons', 'plots', 'zones', 'lakes', 'vegZones'],
        ...['pois', 'towns'],
      ])
        region[list] = region[list].filter((one) => pointsOf(one).some(isInside)).map(placed);
      region.zones.push(...zones);
      region.pois.push(...pois);
      app.regions().push(region);
      window.dispatchEvent(new Event('resize'));
    },
    [FRAME, SLOPE, FRAME_MARGIN, options],
  );
  await settle(page);
}

/**
 * Gives the region a link that was made earlier. The maps stay as they are: what they were like then is written here, so
 * the page finds the changes that a case needs. Squares have 10 by 10 cells of the world.
 * @param {{name?: string, squares?: {at: number[], world?: number, region?: number}[], objects?: object[], region?: object,
 *   link?: object}} options
 *   `world`, `region`: metres by which that map has risen since then; `objects`: entries of the link; `region`: fields that
 *   records of the region have now, by their uid; `link`: parts of the link that are another way
 */
async function addEarlierLink(page, options) {
  const {name = 'Долина', squares = [], objects = [], region = {}, link = {}} = options;
  await page.evaluate(
    ([frame, mapName, risen, entries, fields, parts]) => {
      const app = window.__kartograf;
      const world = app.world();
      const region = app.regions().find((one) => one.name === mapName);
      const {x, y, size} = frame;
      const packed = (bytes) =>
        btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
      const heightsOf = (side) => {
        const halves = new Int16Array(size * size);
        for (let row = 0; row < size; row++)
          for (let col = 0; col < size; col++) {
            const now = world.elev[(y + row) * world.N + x + col];
            const isIn = ({at: [x0, y0]}) =>
              col >= x0 && col < x0 + 10 && row >= y0 && row < y0 + 10;
            const square = risen.find(isIn);
            halves[row * size + col] = Math.round((now - (square?.[side] || 0)) * 2);
          }
        return packed(new Uint8Array(halves.buffer));
      };
      const biomes = packed(new Uint8Array(size * size).fill(5));
      for (const record of region.pois) Object.assign(record, fields[record.uid]);
      region.link = {
        kinds: ['heights', 'biomes', 'pois'],
        grid: {x, y, cols: size, rows: size, step: 1},
        heights: {world: heightsOf('world'), region: heightsOf('region')},
        biomes: {world: biomes, region: biomes},
        objects: entries,
        ...parts,
      };
      window.dispatchEvent(new Event('resize'));
    },
    [FRAME, name, squares, objects, region, link],
  );
  await settle(page);
}

const rowOfMap = (page, name) =>
  page.locator('#placeList .arearow', {has: page.locator(`.treename >> text="${name}"`)});

/** Opens the dialog the way a person does: the menu of the region in «Структура → Области». */
async function openLink(page, name = 'Долина', label = 'Связать с миром…') {
  await ui.openPlaces(page);
  await rowOfMap(page, name).locator('.treename').click({button: 'right'});
  await ui.chooseItem(page, label);
  await settle(page);
}

/** The kinds that the dialog lists, with their words and the answer that is chosen. */
const linkRows = (page) =>
  page.$$eval('#linkKinds .linkkind', (rows) =>
    rows.map((row) => ({
      kind: row.dataset.kind,
      text: row.innerText.replace(/\s+/g, ' '),
      chosen: [...row.querySelectorAll(':checked')].map(({value}) => value).join(),
    })),
  );
const chooseLink = async (page, kind, answer) => {
  await page.click(`#linkKinds [data-kind="${kind}"] .choice input[value="${answer}"]`);
  await settle(page);
};

/**
 * Everything that looking and leaving must not touch: both maps to the last number, the steps with the one to do again,
 * the marks of saving, and what the simulated browser has stored.
 */
const stateOfMaps = (page) =>
  page.evaluate(async () => {
    const app = window.__kartograf;
    const digest = async (bytes) =>
      [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join('');
    const docs = [app.world(), ...app.regions()];
    const texts = docs.map((doc) => JSON.stringify({...doc, elev: 0, biome: 0, ref: 0}));
    const grounds = await Promise.all(
      docs.flatMap(({elev, biome}) => [digest(elev), digest(biome)]),
    );
    const marks = ['saveState', 'fileState'].map((id) => document.getElementById(id).textContent);
    const redo = document.getElementById('redoBtn');
    const stored = window.__fake.databases.get('kartograf-projects');
    const copies = [...(stored?.get('copies')?.keys() || [])];
    return JSON.stringify([
      ...[texts, grounds, app.undoN(), redo.disabled, redo.getAttribute('aria-disabled')],
      ...[app.saveInfo(), marks, copies, window.__fake.writes, app.state()],
    ]);
  });

module.exports = {
  FRAME,
  addFramedRegion,
  addEarlierLink,
  rowOfMap,
  openLink,
  linkRows,
  chooseLink,
  stateOfMaps,
};
