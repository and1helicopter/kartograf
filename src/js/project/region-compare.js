/* ================= Region and its frame in the world: what is different, without changing either ================= */
// A region that nobody has linked says nothing of what it was made from. So a difference has no author here: it is only
// told that the two maps are not the same, and by how much.

const LINK_GROUND = ['heights', 'biomes'];
const LINK_KINDS = [...LINK_GROUND, ...ARRANGED_LISTS];
/** Cells of the world: when a region is made, its borders of biomes are shaken by up to that much. */
const BIOME_SLACK = 2;
const CELL_DIFFERS = 1;

/**
 * @typedef {object} KindComparison
 * @property {string} kind one of LINK_KINDS
 * @property {number} count cells of the grid or objects that differ
 * @property {number} total of both maps together
 * @property {Uint8Array} [cells] of the ground: CELL_DIFFERS where the two are not the same
 * @property {Uint8Array} [places] of the biomes: the same for each world cell of the grid, see `sourceField`
 * @property {number} [higher] cells where the region is higher @property {number} [lower]
 * @property {number} [most] the greatest difference of heights, also one within the tolerance, metres
 * @property {ObjectPair[]} [pairs] of a kind of objects
 *
 * @typedef {object} RegionComparison
 * @property {object} region @property {object} world
 * @property {RegionGrid} grid
 * @property {number} tolerance metres
 * @property {{world: GridGround, region: GridGround}} ground what each map has in a cell: a link remembers this
 * @property {SamePlaces} samePlaces what is different where the region has its cells: compared while there is no past
 * @property {KindComparison[]} kinds in the order of LINK_KINDS
 * @property {string[]} texts of the objects of the two maps, see `recordTexts`
 * @property {object} moment see `projectMoment`
 */

/** @returns {string} why a region cannot be compared with the world; empty when it can */
function regionCompareBlock(region) {
  if (regionGrid(docs.world, region)) return '';
  return 'У региона нет места в мире или оно меньше одной клетки мира: сравнить нечего';
}

/** Small relief that was added when the region was made is no difference; files keep heights in half metres. */
const regionTolerance = ({detailAmp}) => HEIGHT_TOLERANCE + Math.max(0, +detailAmp || 0);

/* ---------- the ground ---------- */

function compareHeights({rises}, tolerance) {
  const cells = new Uint8Array(rises.length);
  const result = {kind: 'heights', count: 0, total: cells.length, cells, higher: 0, lower: 0};
  let most = 0;
  for (let cell = 0; cell < cells.length; cell++) {
    const rise = rises[cell];
    most = Math.max(most, Math.abs(rise));
    if (Math.abs(rise) <= tolerance) continue;
    cells[cell] = CELL_DIFFERS;
    result.count++;
    result[rise > 0 ? 'higher' : 'lower']++;
  }
  return {...result, most};
}

/** Whether a biome is found close to a cell. */
function hasBiomeNear(biomes, {cols, rows}, cell, wanted) {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  for (let y = Math.max(0, row - BIOME_SLACK); y <= Math.min(rows - 1, row + BIOME_SLACK); y++)
    for (let x = Math.max(0, col - BIOME_SLACK); x <= Math.min(cols - 1, col + BIOME_SLACK); x++)
      if (biomes[y * cols + x] === wanted) return true;
  return false;
}

/**
 * A cell of the grid differs when any of its world cells does: the transfer changes those and no others.
 * @returns {KindComparison}
 */
function compareBiomes({samePlaces, ground, grid, world}) {
  const {world: ours, region: theirs} = samePlaces.biomes;
  const field = sourceField(grid, world);
  const [worldMost, regionMost] = [ours, theirs].map((one) => prevailingInGrid(one, grid, field));
  // the region may have taken nothing from the cells of a biome that is there all the same
  const inWorld = [worldMost, ground.world.biomes];
  const places = new Uint8Array(field.length);
  const cells = new Uint8Array(grid.cols * grid.rows);
  for (let place = 0; place < places.length; place++) {
    if (ours[place] === theirs[place]) continue;
    const cell = field.cellOf(place);
    const isShaken =
      inWorld.some((biomes) => hasBiomeNear(biomes, grid, cell, theirs[place])) &&
      hasBiomeNear(regionMost, grid, cell, ours[place]);
    if (isShaken) continue;
    places[place] = cells[cell] = CELL_DIFFERS;
  }
  const count = cells.reduce((sum, one) => sum + one, 0);
  return {kind: 'biomes', count, total: cells.length, cells, places};
}

/* ---------- the objects ---------- */

/** @returns {ObjectPair[]} every object of the region and every one that the world has in the frame */
function allPairs({world, region}) {
  const {toWorld} = frameMoves(region);
  return ARRANGED_LISTS.flatMap((list) => {
    const theirs = region[list].map((record) => ({record, moved: movedRecord(record, toWorld)}));
    const isHere = (record) => isInRegionFrame(list, record, region.rect);
    const pairs = pairObjects(list, world[list], theirs, isHere);
    const paired = new Set(pairs.map((pair) => pair.world));
    const lonely = world[list].filter((record) => !paired.has(record) && isHere(record));
    return [...pairs, ...lonely.map((record) => ({list, world: record, region: null, fields: []}))];
  });
}
const isPairDifferent = ({world, region, fields}) => !world || !region || fields.length > 0;

/** @returns {KindComparison[]} one for each kind of objects */
function compareObjects(maps) {
  const byKind = new Map(ARRANGED_LISTS.map((kind) => [kind, []]));
  for (const pair of allPairs(maps)) {
    const kind = pair.world
      ? kindOfRecord(pair.list, pair.world, maps.world)
      : kindOfRecord(pair.list, pair.region, maps.region);
    byKind.get(kind).push(pair);
  }
  return [...byKind].map(([kind, pairs]) => {
    return {kind, pairs, total: pairs.length, count: pairs.filter(isPairDifferent).length};
  });
}

/* ---------- all of it ---------- */

/**
 * Only reads.
 * @returns {?{region: object, world: object, grid: RegionGrid, ground: {world: GridGround, region: GridGround}}} null
 *   when there is nothing to compare, see `regionCompareBlock`
 */
function surveyRegion(region) {
  saveActive(); // the lists of the open map may be newer than those of its document
  const {world} = docs;
  const grid = regionGrid(world, region);
  if (!grid) return null;
  const ground = {
    world: groundOnGrid(world, grid, region.rect),
    region: groundOnGrid(region, grid, region.rect),
  };
  return {region, world, grid, ground};
}

/** All objects and the place of a map: an edit that leaves no step is noticed by it. */
const recordTexts = (doc) =>
  JSON.stringify([doc.N, doc.km, doc.rect, ...ARRANGED_LISTS.map((list) => doc[list])]);

/** Only reads. @returns {?RegionComparison} null as in `surveyRegion` */
function compareRegion(region) {
  const survey = surveyRegion(region);
  if (!survey) return null;
  const tolerance = regionTolerance(region);
  const samePlaces = groundAtSamePlaces(survey);
  const kinds = [
    compareHeights(samePlaces, tolerance),
    compareBiomes({...survey, samePlaces}),
    ...compareObjects(survey),
  ];
  const texts = [survey.world, region].map(recordTexts);
  return {...survey, samePlaces, tolerance, kinds, texts, moment: projectMoment()};
}

/* ---------- the picture ---------- */

const DIFFERENCE_SIDE = 640; // px: cells are drawn larger until the picture is about that wide
const OBJECT_MARK = 5; // px
/** A kind without a common past inside a linked region: hatched, so that nobody takes it for the change of one side. */
const LOCAL_COLOURS = {higher: '#e6c619', lower: '#0f9aa3', biomes: '#3d9e46', objects: '#ffffff'};
const HATCH = {period: 12, width: 6, tint: 0.3}; // px of the picture, and the share of the colour between the lines

/** The ground of the region in grey, lit from the north-west, so that a place can be recognised. */
function shadeOf(heights, {cols}, cell, reach) {
  const before = heights[cell % cols && cell >= cols ? cell - cols - 1 : cell];
  const light = clamp((heights[cell] - before) / reach, -1, 1);
  const isSea = heights[cell] < seaLevel();
  const base = isSea ? 120 : 175;
  return [base + light * 45, base + light * 45, base + light * 45 + (isSea ? 35 : 0)];
}

/**
 * @typedef {object} DifferenceMarks what the picture of a region shows over the grey ground
 * @property {(cell: number) => ?string} colourOf a key of DIFFERENCE_COLOURS, or nothing
 * @property {{list: string, world: ?object, region: ?object, isLocal?: boolean}[]} objects
 * @property {{text: string, cell: number}[]} [labels]
 * @property {((cell: number) => ?string)[]} [hatches] keys of LOCAL_COLOURS, drawn over the colours; each leans its own way
 */

/** @returns {DifferenceMarks} where the two maps are not the same, without saying who has changed them */
function marksOfDifferences({samePlaces, kinds}) {
  const [heights, biomes, ...objects] = kinds;
  return {
    colourOf(cell) {
      if (heights.cells[cell]) return samePlaces.rises[cell] > 0 ? 'higher' : 'lower';
      return biomes.cells[cell] ? 'biomes' : null;
    },
    objects: objects.flatMap(({pairs}) => pairs.filter(isPairDifferent)),
  };
}

/** Hatches the cells that `keyOf` names. Two hatches lean against each other, so both are seen where they meet. */
function hatchCells(context, cols, scale, keyOf, lean) {
  const {width, height} = context.canvas;
  const image = context.getImageData(0, 0, width, height);
  const {data} = image;
  const colours = Object.fromEntries(
    Object.entries(LOCAL_COLOURS).map(([key, colour]) => [key, hex(colour)]),
  );
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const key = keyOf(Math.floor(y / scale) * cols + Math.floor(x / scale));
      if (!key) continue;
      const isLine = (x + lean * y + height * HATCH.period) % HATCH.period < HATCH.width;
      const share = isLine ? 1 : HATCH.tint;
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] += (colours[key][k] - data[i + k]) * share;
    }
  context.putImageData(image, 0, 0);
}

/** Draws the region with its marks. @param {HTMLCanvasElement} canvas @param {DifferenceMarks} marks */
function drawRegionDifference(canvas, {grid, ground, region}, marks) {
  const {colourOf, objects, labels = [], hatches = []} = marks;
  const {cols, rows, step} = grid;
  const small = document.createElement('canvas');
  Object.assign(small, {width: cols, height: rows});
  const image = new ImageData(cols, rows);
  const colours = Object.fromEntries(
    Object.entries(DIFFERENCE_COLOURS).map(([kind, colour]) => [kind, hex(colour)]),
  );
  const own = ground.region.heights;
  const reach = Math.max(1, (arrayMax(own) - arrayMin(own)) / 12);
  for (let cell = 0; cell < cols * rows; cell++) {
    let rgb = shadeOf(own, grid, cell, reach);
    const mark = colourOf(cell);
    if (mark) rgb = rgb.map((value, k) => value * 0.3 + colours[mark][k] * 0.7);
    image.data.set([...rgb, 255], cell * 4);
  }
  small.getContext('2d').putImageData(image, 0, 0);
  const scale = Math.max(1, Math.floor(DIFFERENCE_SIDE / Math.max(cols, rows)));
  Object.assign(canvas, {width: cols * scale, height: rows * scale});
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, canvas.width, canvas.height);
  hatches.forEach((keyOf, k) => hatchCells(context, cols, scale, keyOf, k % 2 ? -1 : 1));
  const {toWorld} = frameMoves(region);
  const toPicture = ([x, y]) => [((x - grid.x) / step) * scale, ((y - grid.y) / step) * scale];
  for (const {list, world: ours, region: theirs, isLocal} of objects) {
    const colour = isLocal ? LOCAL_COLOURS.objects : MAPCOL.sel;
    if (ours) markObject(context, list, pointsOfObject(list, ours).map(toPicture), colour);
    if (theirs)
      markObject(context, list, pointsOfObject(list, theirs).map(toWorld).map(toPicture), colour);
  }
  for (const {text, cell} of labels)
    labelSpot(context, text, [cell % cols, Math.floor(cell / cols)].map((at) => (at + 0.5) * scale)); // prettier-ignore
}

const SPOT_LABEL = {radius: 15, margin: 17, font: '700 18px system-ui, sans-serif'}; // px of the picture
/** The number of a conflict, as the list has it. It stays inside the picture. */
function labelSpot(context, text, [x, y]) {
  const {radius, margin, font} = SPOT_LABEL;
  const {width, height} = context.canvas;
  const at = [clamp(x, margin, width - margin), clamp(y, margin, height - margin)];
  context.beginPath();
  context.arc(...at, radius, 0, Math.PI * 2);
  context.fillStyle = '#fff';
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = DIFFERENCE_COLOURS.higher;
  context.stroke();
  Object.assign(context, {fillStyle: '#1b2124', font, textAlign: 'center', textBaseline: 'middle'});
  context.fillText(text, at[0], at[1] + 1);
}

function markObject(context, list, points, own) {
  if (!points.length) return;
  context.beginPath();
  if (points.length === 1) context.arc(...points[0], OBJECT_MARK, 0, Math.PI * 2);
  else points.forEach(([x, y], k) => context[k ? 'lineTo' : 'moveTo'](x, y));
  if (isClosedList(list)) context.closePath();
  for (const [colour, width] of [
    ['#111', 5],
    [own, 2.5],
  ]) {
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.stroke();
  }
}
