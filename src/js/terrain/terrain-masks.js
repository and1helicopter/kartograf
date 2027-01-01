/* ================= Terrain masks: painted, filled and made by rules; one mask may limit several layers ================= */
// A mask is a number from 0 to 255 for every cell: nothing, or the full strength of the layer. Inverting, softening and
// joining change these numbers themselves, so an undo is all that is needed to take them back.

const masksMade = {version: 0}; // grows with every change: the picture over the map compares it
const MASK_JOINS = {
  join: {name: 'Сложить', mix: (a, b) => Math.max(a, b)},
  common: {name: 'Оставить общее', mix: (a, b) => Math.min(a, b)},
  cut: {name: 'Вычесть', mix: (a, b) => Math.min(a, 255 - b)},
};
/** `editVer` of the map that a mask was calculated from; not known for a mask out of a file. @type {Map<string, number>} */
const calculatedFrom = new Map();

/** The layers that a mask limits, themselves or one of their operations. */
const layersWithMask = ({id}) => active.terrainLayers.filter((layer) => usesMask(layer, id));
function isLivingMask(mask) {
  takeOpenEdits(); // an edit that is taken only now may replace the record
  return active.terrainMasks.includes(mask);
}
const chosenMask = () => terrainMaskById(active.terrainActive.mask);

/* ---------- a shared mask is changed only after a question ---------- */

const maskUseKey = (mask) => [mask.id, ...layersWithMask(mask).map(({id}) => id)].join();
let agreedMask = ''; // the mask and its layers that the person has agreed to change with the brush
const quotedNames = (layers) => layers.map(({name}) => `«${name}»`).join(', ');

/** For everything that may give a mask new tiles. */
function hasMaskRoom() {
  const block = terrainMemoryBlock();
  if (block) showBlock(null, block);
  return !block;
}

/** Names every layer that a change would reach. @returns {Promise<boolean>} */
async function mayChangeMask(mask) {
  if (!isLivingMask(mask) || !mayChangeTerrain()) return false;
  const layers = layersWithMask(mask);
  const locked = layers.find(({isLocked}) => isLocked);
  if (locked) {
    showBlock(null, lockedLayerBlock(locked));
    return false;
  }
  if (layers.length < 2) return true;
  const text = `Маску «${mask.name}» используют слои: ${quotedNames(layers)}. Изменятся все.`;
  const hint = 'Чтобы изменить один слой, сделайте ему отдельную копию маски в меню слоя.';
  const isAgreed = await askBox('Изменить общую маску?', text, 'Изменить все слои', hint);
  // a task, an undo or another map may have come while the question was open
  return !!isAgreed && isLivingMask(mask) && mayChangeTerrain();
}

/** Asked by the brush at a press: the question cannot be answered in the middle of a stroke, so the press only opens it. */
function mayPaintMask() {
  const mask = chosenMask();
  if (!mask) {
    showBlock(null, {
      reason: 'Сначала выберите маску или создайте новую',
      fixLabel: 'Открыть «Рельеф»',
      fix: () => openStructure('terrainPane'),
    });
    return false;
  }
  const isFree = layersWithMask(mask).length < 2 || agreedMask === maskUseKey(mask);
  const isOpen = layersWithMask(mask).every(({isLocked}) => !isLocked);
  if (isFree && isOpen) return hasMaskRoom() && mayChangeTerrain();
  agreeToPaint(mask);
  return false;
}
async function agreeToPaint(mask) {
  if (!(await mayChangeMask(mask))) return false;
  agreedMask = maskUseKey(mask);
  return true;
}
/** «Рисовать»: takes the brush into the hand. */
async function paintMask(mask) {
  setActiveTerrain('mask', mask.id);
  if (agreedMask !== maskUseKey(mask) && !(await agreeToPaint(mask))) return;
  if (space !== 'map') switchSpace('map');
  runCommand('mask');
}

/* ---------- the numbers of a whole mask ---------- */

const maskTileAt = (doc, mask, index) => doc.terrainTiles.get(terrainKey(mask.id, index));

/** @returns {Uint8Array} a value for every cell of the map */
function wholeMask(doc, mask) {
  const values = new Uint8Array(doc.N * doc.N).fill(mask.fill);
  for (const index of tilePlaces(doc, mask.id))
    swapTile(values, doc.N, tileCorner(index, doc.N), maskTileAt(doc, mask, index));
  return values;
}
/** Keeps only the tiles that differ from the value around them. */
function putWholeMask(doc, mask, values) {
  for (let index = 0; index < tilesPerSide(doc.N) ** 2; index++) {
    const corner = tileCorner(index, doc.N);
    const key = terrainKey(mask.id, index);
    if (isTileFilled(values, doc.N, corner, mask.fill)) doc.terrainTiles.delete(key);
    else doc.terrainTiles.set(key, copyTile(values, doc.N, corner));
  }
}
function isTileFilled(values, n, [x0, y0], fill) {
  for (let y = y0; y < Math.min(n, y0 + TILE_SIDE); y++)
    for (let x = x0; x < Math.min(n, x0 + TILE_SIDE); x++)
      if (values[y * n + x] !== fill) return false;
  return true;
}

/** What has to be put together again after a mask has changed. */
function scopeOfMask(mask) {
  masksMade.version++;
  followMaskLook(mask.id);
  if (isMaskInLook(mask.id) && isSceneShown() && T3 && built) build3D(true);
  const layers = layersWithMask(mask);
  return {
    kinds: TERRAIN_KINDS.filter((kind) => layers.some((layer) => layer.kind === kind)),
    places: [...new Set(layers.flatMap((layer) => layerPlaces(active, layer)))],
    staleFrom: staleFromMask(active, mask),
  };
}
/** Puts a changed record of a mask into its place. @param {(doc: object, next: TerrainMask) => void} work */
function changeMask(mask, changes, work, name = '') {
  const next = {...mask, ...changes};
  for (const key of MASK_MARKS) if (!next[key]) delete next[key];
  changeTerrain((doc) => {
    doc.terrainMasks = replaceIn(doc.terrainMasks, mask, next);
    work?.(doc, next);
    return work ? scopeOfMask(next) : {kinds: []};
  }, name);
  return next;
}
const MASK_MARKS = ['rules', 'isTouched', 'isAuto', 'isStale', 'print'];
/** What is changed by hand does not follow the map any more, or the next edit would throw the work away. */
const touched = (mask) =>
  mask.rules ? {isTouched: true, isAuto: false, isStale: false, print: ''} : {};

/* ---------- operations ---------- */

/** @returns {?TerrainMask} */
function addTerrainMask() {
  if (!mayChangeTerrain()) return null;
  if (active.terrainMasks.length >= MAX_TERRAIN_MASKS) {
    showBlock(null, {reason: `Масок не больше ${MAX_TERRAIN_MASKS}`});
    return null;
  }
  const name = freeTerrainName(tr('Маска'), active.terrainMasks);
  const mask = {id: newTerrainId(), name, fill: 0};
  changeTerrain((doc) => {
    doc.terrainMasks = [...doc.terrainMasks, mask];
    return {kinds: []};
  });
  setActiveTerrain('mask', mask.id);
  return mask;
}
function renameTerrainMask(mask, name) {
  if (isLivingMask(mask) && mayChangeTerrain()) changeMask(mask, {name});
}

/** A copy of a mask; with a layer it takes the place of the shared one there. */
function copyTerrainMask(mask, layer = null) {
  if (!isLivingMask(mask) || !mayChangeTerrain()) return;
  if (active.terrainMasks.length >= MAX_TERRAIN_MASKS) {
    showBlock(null, {reason: `Масок не больше ${MAX_TERRAIN_MASKS}`});
    return;
  }
  if (layer?.isLocked) {
    showBlock(null, lockedLayerBlock(layer));
    return;
  }
  const name = `${mask.name.slice(0, MAX_STRUCTURE_NAME - 8)} (${tr('копия')})`;
  const copy = {...mask, id: newTerrainId(), name, ...(mask.isAuto && {isStale: true})};
  changeTerrain((doc) => {
    doc.terrainMasks = [...doc.terrainMasks, copy];
    for (const index of tilePlaces(doc, mask.id))
      doc.terrainTiles.set(terrainKey(copy.id, index), maskTileAt(doc, mask, index));
    if (layer) doc.terrainLayers = replaceIn(doc.terrainLayers, layer, {...layer, mask: copy.id});
    return {kinds: []};
  });
  setActiveTerrain('mask', copy.id);
}

function withoutMask(layer, id) {
  if (!usesMask(layer, id)) return layer;
  const free = (record) => {
    const {mask, ...rest} = record;
    return mask === id ? rest : record;
  };
  return {...free(layer), ...(layer.mods && {mods: layer.mods.map(free)})};
}
async function deleteTerrainMask(mask) {
  if (!(await mayChangeMask(mask))) return;
  changeTerrain((doc) => {
    const scope = scopeOfMask(mask);
    dropTiles(doc, mask.id);
    doc.terrainMasks = doc.terrainMasks.filter((one) => one !== mask);
    doc.terrainLayers = doc.terrainLayers.map((layer) => withoutMask(layer, mask.id));
    return scope;
  });
  toast('Маска удалена: её слои действуют на всей карте. Вернуть — Ctrl+Z');
}

async function invertMask(mask) {
  if (!(await mayChangeMask(mask))) return;
  changeMask(
    mask,
    {fill: 255 - mask.fill, ...touched(mask)},
    (doc) => {
      for (const index of tilePlaces(doc, mask.id)) {
        const values = maskTileAt(doc, mask, index).map((value) => 255 - value);
        doc.terrainTiles.set(terrainKey(mask.id, index), values);
      }
    },
    'Маска обращена',
  );
}

/** Empties a mask, or opens the whole map to it. */
async function fillMask(mask, fill) {
  if (!(await mayChangeMask(mask))) return;
  const name = fill ? 'Маска на всю карту' : 'Маска очищена';
  const plain = {rules: null, isTouched: false, isAuto: false, isStale: false, print: ''};
  changeMask(mask, {fill, ...plain}, (doc) => dropTiles(doc, mask.id), name);
}

/** Makes the border of a mask gradual. @param {number} metres half of the width of the border */
async function softenMask(mask, metres) {
  if (!hasMaskRoom() || !(await mayChangeMask(mask))) return;
  const {N: n} = active;
  const radius = clamp(Math.round(metres / mppNow() / 2), 1, Math.floor(n / 8));
  changeMask(
    mask,
    touched(mask),
    (doc, next) => {
      let values = Float32Array.from(wholeMask(doc, mask));
      for (let pass = 0; pass < 2; pass++) values = boxBlurWH(values, n, n, radius);
      putWholeMask(
        doc,
        next,
        Uint8Array.from(values, (value) => clamp(Math.round(value), 0, 255)),
      );
    },
    'Край маски растушёван',
  );
}

/** @param {'join'|'common'|'cut'} how */
async function joinMasks(mask, otherId, how) {
  if (!hasMaskRoom() || !(await mayChangeMask(mask))) return;
  const other = terrainMaskById(otherId);
  if (!other) return;
  const {mix} = MASK_JOINS[how];
  changeMask(
    mask,
    touched(mask),
    (doc, next) => {
      const [own, others] = [wholeMask(doc, mask), wholeMask(doc, other)];
      for (let i = 0; i < own.length; i++) own[i] = mix(own[i], others[i]);
      putWholeMask(doc, next, own);
    },
    'Маски объединены',
  );
}

/* ---------- rules ---------- */

const keepsRange = (value, range) => !range || (value >= range[0] && value <= range[1]);
function maskSlopeAt(heights, x, y, metres) {
  const row = y * N;
  const [left, right] = [heights[row + Math.max(0, x - 1)], heights[row + Math.min(N - 1, x + 1)]];
  const [up, down] = [heights[Math.max(0, y - 1) * N + x], heights[Math.min(N - 1, y + 1) * N + x]];
  const rise = Math.hypot(right - left, down - up) / (2 * metres);
  return (Math.atan(rise) * 180) / Math.PI;
}
/** The cells of the open map that keep all rules. */
function maskByRules(rules) {
  const values = maskOfArea(rules);
  keepRuleRows(values, rules, elev, 0, N);
  return values;
}
/** Where a mask by rules begins: its area with a soft edge of one cell, or the whole map. */
function maskOfArea({area: uid}) {
  const area = uid && zones.find((zone) => zone.uid === uid);
  return area ? rasterMaskArea(area) : new Uint8Array(N * N).fill(255);
}
/** Empties the cells of some rows that break a rule. @param {Float32Array} heights of the whole map */
function keepRuleRows(values, {height, slope, biomes}, heights, from, to) {
  const metres = mppNow();
  for (let y = from; y < to; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (!values[i]) continue;
      const isIn =
        keepsRange(heights[i], height) &&
        (!slope || keepsRange(maskSlopeAt(heights, x, y, metres), slope)) &&
        (!biomes || biomes.includes(resolvedBiome(i)));
      if (!isIn) values[i] = 0;
    }
}
const rasterMaskArea = (area) =>
  rasterPaths(N, (context) => {
    context.fillStyle = '#fff';
    traceArea(context, area, 1);
    context.fill('evenodd');
  });

/** @returns {string} why a mask cannot be made by the rules; empty when it can */
function rulesBlock(rules) {
  if (!rules || !Object.keys(rules).length) return 'Задайте хотя бы одно условие';
  if (rules.area && !zones.some(({uid}) => uid === rules.area))
    return 'Область из правила удалена. Выберите другую';
  for (const key of ['height', 'slope'])
    if (rules[key] && !isRange(rules[key])) return 'Число «от» больше числа «до»';
  return '';
}
/** @returns {string} why a mask cannot follow the map; empty when it can */
function followBlock(mask) {
  if (!mask.rules) return 'Сначала рассчитайте маску по правилам';
  if (mask.isTouched) return 'Маска изменена вручную. Рассчитайте её заново, и она сможет следить';
  if (!mayRulesFollow(mask.rules))
    return 'Маска с условием по биомам не следит за картой: биомы сами зависят от высот';
  return '';
}
/** «Следить за картой»: the mask is made again after edits, or stays as it is. */
async function setMaskFollow(mask, isAuto) {
  const reason = isAuto ? followBlock(mask) : '';
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  if (!(await mayChangeMask(mask))) return;
  changeMask(mask, isAuto ? {isAuto, isStale: true} : {isAuto, isStale: false, print: ''});
  hideBlock();
}
/**
 * Calculates a mask from the map as it is now. A frozen one does not follow later edits; one that follows the map is made
 * by «Пересчёт операций» from the ground under its layers, or it would depend on itself.
 */
async function makeMaskByRules(mask, rules) {
  const reason = rulesBlock(rules);
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  if (!hasMaskRoom() || !(await mayChangeMask(mask))) return;
  if (mask.isAuto && mayRulesFollow(rules)) {
    changeMask(mask, {rules, isStale: true});
    return;
  }
  changeMask(
    mask,
    {rules, fill: 0, isTouched: false, isAuto: false, isStale: false, print: ''},
    (doc, next) => {
      putWholeMask(doc, next, maskByRules(rules));
    },
    'Маска по правилам',
  );
  if (mask.isAuto) toast('Маска с условием по биомам больше не следит за картой');
  calculatedFrom.set(mask.id, editVer);
  renderTerrainSoon();
}

/* ---------- the brush ---------- */

const maskBrush = {shape: 'brush', isErasing: false}; // shape: 'brush' or 'fill'
/** The value that the stroke leaves. */
const strokeMaskValue = (sign) => (maskBrush.isErasing === sign > 0 ? 0 : 255);

/** A tile that this stroke may write into: its own copy, the one of the step before stays. */
function strokeMaskTile(mask, index) {
  const key = terrainKey(mask.id, index);
  stroke.maskTiles ||= new Set();
  if (!stroke.maskTiles.has(key)) {
    stroke.maskTiles.add(key);
    const tile = active.terrainTiles.get(key);
    const own = tile ? tile.slice() : new Uint8Array(TILE_CELLS).fill(mask.fill);
    active.terrainTiles.set(key, own);
  }
  return active.terrainTiles.get(key);
}
/** Goes over the cells of a box tile by tile. @param {(x: number, y: number, value: number) => number} change */
function editMaskCells(mask, [x0, y0, x1, y1], change) {
  for (let ty = Math.floor(y0 / TILE_SIDE); ty <= Math.floor(y1 / TILE_SIDE); ty++)
    for (let tx = Math.floor(x0 / TILE_SIDE); tx <= Math.floor(x1 / TILE_SIDE); tx++) {
      const tile = strokeMaskTile(mask, ty * tilesPerSide(N) + tx);
      const [left, top] = [tx * TILE_SIDE, ty * TILE_SIDE];
      for (let y = Math.max(y0, top); y <= Math.min(y1, top + TILE_SIDE - 1); y++)
        for (let x = Math.max(x0, left); x <= Math.min(x1, left + TILE_SIDE - 1); x++) {
          const cell = (y - top) * TILE_SIDE + (x - left);
          tile[cell] = change(x, y, tile[cell]);
        }
    }
}
/** One dab of the mask brush, or one more point of the outline that will be filled. */
function maskDab(cx, cy, sign, share) {
  const mask = chosenMask();
  if (!mask) return;
  stroke.maskId = mask.id;
  stroke.maskValue = strokeMaskValue(sign);
  needsDraw = true;
  if (maskBrush.shape === 'fill') {
    stroke.outline ||= [];
    const last = stroke.outline.at(-1);
    if (!last || Math.hypot(cx - last[0], cy - last[1]) > 0.5) stroke.outline.push([cx, cy]);
    return;
  }
  const radius = brush.size / 2;
  const box = [cx - radius, cy - radius, cx + radius, cy + radius].map((at) => Math.floor(at));
  if (box[2] < 0 || box[3] < 0 || box[0] >= N || box[1] >= N) return;
  const inMap = box.map((at) => clamp(at, 0, N - 1));
  const {maskValue: wanted} = stroke;
  editMaskCells(mask, inMap, (x, y, value) => {
    const far = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / radius ** 2;
    if (far > 1 || value === wanted) return value;
    const move = (wanted - value) * clamp(brush.strength * share * (1 - far) * 1.6, 0, 1);
    return value + Math.sign(move) * Math.max(1, Math.round(Math.abs(move))); // or a weak brush would never arrive
  });
  growStrokeBox(...inMap);
  masksMade.version++;
  followMaskLook(mask.id, [inMap[0], inMap[1], inMap[2] + 1, inMap[3] + 1]);
}

/** Fills the outline of a stroke that went around a place. */
function fillMaskOutline(mask, outline, value) {
  const [xs, ys] = [0, 1].map((axis) => outline.map((point) => point[axis]));
  const edges = [arrayMin(xs), arrayMin(ys), arrayMax(xs), arrayMax(ys)];
  if (edges[2] < 0 || edges[3] < 0 || edges[0] >= N || edges[1] >= N) return;
  const box = edges.map((at) => clamp(Math.floor(at), 0, N - 1));
  const shape = rasterMaskArea({pts: outline});
  editMaskCells(mask, box, (x, y, old) => {
    const share = shape[y * N + x] / 255;
    return Math.round(old + (value - old) * share);
  });
}

/** After the button is released: the layers of the mask follow, and the whole stroke is one step. */
function endMaskStroke(done) {
  const mask = terrainMaskById(done.maskId);
  if (!mask || !isStillNewest(done.step)) return;
  if (done.outline?.length > 2) {
    stroke = done; // its tiles are still its own
    fillMaskOutline(mask, done.outline, done.maskValue);
    stroke = null;
  }
  if (!done.maskTiles) {
    cancelStep(); // nothing has been drawn: a step would be empty
    return;
  }
  const next = {...mask, ...touched(mask)};
  for (const key of MASK_MARKS) if (!next[key]) delete next[key];
  active.terrainMasks = replaceIn(active.terrainMasks, mask, next);
  const scope = scopeOfMask(next);
  if (scope.staleFrom) markStale(active, scope.staleFrom);
  terrainChanged(composeTerrain(active, scope));
  showLastEdit(done);
}

/* ---------- the picture over the map ---------- */

const MASK_PICTURE_SIDE = 1024;
const MASK_COLOUR = [214, 51, 132];
const MASK_ALPHA = 0.55;
const maskPicture = {key: '', canvas: null};
const maskView = {isShown: false}; // «Показать на карте»; with the brush in hand it is shown anyway

function makeMaskPicture(mask) {
  const scale = Math.max(1, Math.ceil(N / MASK_PICTURE_SIDE));
  const side = Math.ceil(N / scale);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const image = new ImageData(side, side);
  const tiles = new Map(
    tilePlaces(active, mask.id).map((at) => [at, maskTileAt(active, mask, at)]),
  );
  const perSide = tilesPerSide(N);
  for (let py = 0; py < side; py++)
    for (let px = 0; px < side; px++) {
      const [x, y] = [px * scale, py * scale];
      const tile = tiles.get(Math.floor(y / TILE_SIDE) * perSide + Math.floor(x / TILE_SIDE));
      const value = tile ? tile[(y % TILE_SIDE) * TILE_SIDE + (x % TILE_SIDE)] : mask.fill;
      if (!value) continue;
      const at = 4 * (py * side + px);
      image.data.set(MASK_COLOUR, at);
      image.data[at + 3] = Math.round(value * MASK_ALPHA);
    }
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}
/** Tells where the chosen mask lets its layers act. Nothing of it gets into pictures, files or the game. */
function drawMaskOverlay() {
  if (!active || (!maskView.isShown && armedTool() !== 'mask')) return;
  const mask = chosenMask();
  if (!mask) return;
  if (isMaskInLook(mask.id) && !maskView.isShown && !stroke?.outline) return; // the colours are the picture
  const key = [active.id, mask.id, mask.fill, masksMade.version, newestStep().id, N].join();
  if (maskPicture.key !== key) Object.assign(maskPicture, {key, canvas: makeMaskPicture(mask)});
  const [x, y] = toScreen(0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(maskPicture.canvas, x, y, N * cam.zoom, N * cam.zoom);
  if (stroke?.outline?.length > 1) {
    ctx.beginPath();
    for (const point of stroke.outline) ctx.lineTo(...toScreen(...point));
    ctx.closePath();
    ctx.fillStyle = `rgba(${MASK_COLOUR}, 0.25)`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }
  ctx.restore();
}
