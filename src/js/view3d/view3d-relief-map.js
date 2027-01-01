/* ================= 3D light: normals and shade of the whole map ================= */
// Far chunks are too coarse to be lit by their own vertices. The ground is lit by a texture with the
// normals of the finest whole-map level instead, filled tile by tile as the level comes in. A small
// second texture tells which tiles are there; the others take the normals of the mesh.
const RELIEF_SHADE_SIDE = 2048;
const RELIEF_FIRST_SIDE = 512; // of the shade made at once for the first picture
const RELIEF_MIPS_MS = 250; // the smaller sizes of the texture are not made more often
const RELIEF_SLICE_MS = 5;
const RELIEF_BUSY_MS = 9; // work on the chunks after which a frame has no time for normals

const RELIEF = {
  surface: null, // SURF that the textures were made for
  normals: null,
  ready: null, // one texel a tile, 255 when its normals are there in all sizes of the texture
  shade: null,
  tiles: [], // {i, j, shown: key of what the texture holds, isStale, edges: see tileEdge}
  side: 0,
  mipsAt: 0,
  hasNewTiles: false,
  mendedFor: -1, // FIELD.changes that the edges of all tiles were compared for
  changed: null, // {left, top, right, bottom} in texels: edited, and not made again yet
  shadeKey: '',
  isShading: false,
  waited: 0, // frames in a row that had no time for normals
};

const reliefUniforms = {
  uNormals: {value: null},
  uReady: {value: null},
  uReadyTiles: {value: 1},
  uShade: {value: null},
  uChanged: {value: null},
};

function reliefTexture(THREE, data, side, format) {
  const texture = new THREE.DataTexture(data, side, side, format);
  if (format === THREE.RGFormat) texture.internalFormat = 'RG8'; // three.js does not know it
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, T3.renderer.capabilities.getMaxAnisotropy());
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

function openReliefMap3D(THREE) {
  closeReliefMap3D();
  reliefUniforms.uChanged.value ||= new THREE.Vector4();
  markChanged3D(null);
  if (!hasRichLook3D()) return;
  const side = SURF.levels ? SURF.layers[SURF.levels].G : N,
    count = Math.ceil(side / AMP_CORE);
  const normals = reliefTexture(THREE, null, side, THREE.RGFormat);
  normals.generateMipmaps = false; // made by hand, see makeReliefMips
  const ready = new THREE.DataTexture(new Uint8Array(count * count * 4), count, count);
  Object.assign(RELIEF, {
    surface: SURF,
    normals,
    ready,
    side,
    tiles: Array.from({length: count * count}, (_, k) => ({
      i: k % count,
      j: Math.floor(k / count),
      shown: '',
      isStale: false,
      edges: ['', '', '', ''],
    })),
    shadeKey: '',
    hasNewTiles: false,
    mendedFor: -1,
  });
  T3.renderer.initTexture(normals);
  levelNormals();
  makeReliefMips();
  const first = shadeSource(RELIEF_FIRST_SIDE);
  RELIEF.shade = reliefTexture(THREE, shadeRelief(first), first.side, THREE.RGBAFormat);
  reliefUniforms.uNormals.value = normals;
  reliefUniforms.uReady.value = ready;
  reliefUniforms.uReadyTiles.value = side / AMP_CORE;
  reliefUniforms.uShade.value = RELIEF.shade;
}

function closeReliefMap3D() {
  for (const texture of [RELIEF.normals, RELIEF.ready, RELIEF.shade]) texture?.dispose();
  Object.assign(RELIEF, {surface: null, normals: null, ready: null, shade: null, tiles: []});
  // a frame drawn before the next opening would put them on the graphics card again
  for (const name of ['uNormals', 'uReady', 'uShade']) reliefUniforms[name].value = null;
}

/** Fills the new texture with level ground: zeros would blend into the first tiles as steep rock. */
function levelNormals() {
  const {renderer} = T3,
    gl = renderer.getContext(),
    {__webglTexture: texture} = renderer.properties.get(RELIEF.normals),
    frame = gl.createFramebuffer();
  renderer.setRenderTarget(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.disable(gl.SCISSOR_TEST);
  gl.colorMask(true, true, true, true);
  gl.clearBufferfv(gl.COLOR, 0, [128 / 255, 128 / 255, 0, 1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(frame);
  renderer.state.reset();
}

/** The heights to shade: the finest whole grid that is ready and not wider than the limit. */
function shadeSource(limit) {
  let data = elev,
    side = N;
  if (REFINE.hasWhole && surfaceAlive())
    for (let k = 1; k <= Math.min(2, SURF.levels); k++)
      if (SURF.layers[k].G <= limit) ({data, G: side} = SURF.layers[k]);
  const stride = Math.max(1, Math.ceil(side / limit)),
    size = Math.floor(side / stride),
    heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) heights[y * size + x] = data[y * stride * side + x * stride];
  const [x, y, z] = sunOf();
  // the sun belongs to the stretched picture
  return {
    heights,
    side: size,
    cell: (meta.km * 1000) / size,
    sun: [x, y / vExag(), z],
    sea: seaLevel(),
  };
}

async function refreshShade() {
  const key = [REFINE.hasWhole, REFINE.wholeVersion, vExag(), ...sunOf()].join();
  if (RELIEF.isShading || RELIEF.shadeKey === key || !REFINE.hasWhole || SURF.edits.length > 6)
    return;
  const {surface} = RELIEF;
  RELIEF.shadeKey = key;
  RELIEF.isShading = true;
  const grid = shadeSource(RELIEF_SHADE_SIDE);
  let {side} = grid,
    texels = await shadeReliefAside(grid);
  RELIEF.isShading = false;
  if (!texels && RELIEF.surface === surface) {
    // no workers here: a coarse shade, but of the ground as it is now
    const small = shadeSource(RELIEF_FIRST_SIDE);
    ({side} = small);
    texels = shadeRelief(small);
  }
  if (!texels || RELIEF.surface !== surface) return;
  const old = RELIEF.shade,
    shade = reliefTexture(T3.THREE, texels, side, T3.THREE.RGBAFormat);
  // the page does not need its copy once it is on the graphics card
  shade.onUpdate = () => (shade.image = {data: null, width: side, height: side});
  RELIEF.shade = shade;
  reliefUniforms.uShade.value = shade;
  old.dispose();
  need3D = true;
}

/** What the texture should hold for a tile: a key and the grid to take it from. */
function tileSource(tile) {
  if (!SURF.levels) return {key: `map${FIELD.version}`, data: elev, side: N};
  const layer = SURF.layers[SURF.levels],
    {parts} = ampTileEntry(layer, tile.j * layer.count + tile.i);
  const isReady = tile.isStale ? parts.every(isPartCurrent) : parts.every((p) => p.hash !== null);
  if (isReady)
    return {key: parts.map(({hash}) => hash).join(), data: layer.data, side: layer.G, isBest: true};
  if (tile.shown || tile.isStale || !REFINE.hasWhole || SURF.levels < 3) return null;
  const {data, G} = SURF.layers[2];
  return {key: 'coarse', data, side: G};
}

// neighbours of a tile and the parts of both that meet: north, west, east, south
const TILE_SIDES = [
  {di: 0, dj: -1, own: [0, 1, 2], theirs: [6, 7, 8]},
  {di: -1, dj: 0, own: [0, 3, 6], theirs: [2, 5, 8]},
  {di: 1, dj: 0, own: [2, 5, 8], theirs: [0, 3, 6]},
  {di: 0, dj: 1, own: [6, 7, 8], theirs: [0, 1, 2]},
];

/**
 * The normals at the edge of a tile depend on the tile beyond it, which may come later or change.
 * @returns {string} key of the heights on both sides, '' while the neighbour has none
 */
function tileEdge(tile, {di, dj, own, theirs}) {
  const layer = SURF.layers[SURF.levels],
    i = tile.i + di,
    j = tile.j + dj;
  if (i < 0 || j < 0 || i >= layer.count || j >= layer.count) return '';
  const beyond = ampTileEntry(layer, j * layer.count + i).parts;
  if (theirs.some((k) => beyond[k].hash === null)) return '';
  const {parts} = ampTileEntry(layer, tile.j * layer.count + tile.i);
  return [...own.map((k) => parts[k].hash), ...theirs.map((k) => beyond[k].hash)].join();
}

function tileRect({i, j}) {
  const x0 = i * AMP_CORE,
    y0 = j * AMP_CORE;
  return {
    x0,
    y0,
    w: Math.min(AMP_CORE, RELIEF.side - x0),
    h: Math.min(AMP_CORE, RELIEF.side - y0),
  };
}

/** The texels that may be read for a tile: one beyond each edge whose neighbour has heights. */
function readableFor({x0, y0, w, h}, edges) {
  const [north, west, east, south] = edges.map((key) => (key ? 1 : 0));
  return {left: x0 - west, top: y0 - north, right: x0 + w - 1 + east, bottom: y0 + h - 1 + south};
}

/** Makes the edges of a finished tile again whose neighbours have come or changed since. */
function mendEdges(tile, source) {
  const rect = tileRect(tile),
    {x0, y0, w, h} = rect,
    fresh = TILE_SIDES.map((side) => tileEdge(tile, side)),
    range = readableFor(rect, fresh);
  TILE_SIDES.forEach(({di, dj}, k) => {
    if (fresh[k] === tile.edges[k]) return;
    const strip = {
      x0: di > 0 ? x0 + w - 1 : x0,
      y0: dj > 0 ? y0 + h - 1 : y0,
      w: di ? 1 : w,
      h: dj ? 1 : h,
    };
    uploadNormals(strip, reliefNormals(strip, source, range));
  });
  tile.edges = fresh;
}

/**
 * Normals of a rectangle of the texture, taken from a grid that may be coarser.
 * @param {{left: number, top: number, right: number, bottom: number}} [range] the texels of a grid
 *   of the same size that hold heights
 */
function reliefNormals({x0, y0, w, h}, {data, side}, range) {
  const out = new Uint8Array(w * h * 2),
    scale = side / RELIEF.side,
    run = (2 * meta.km * 1000) / side;
  const read = (x, y) => {
    const cx = clamp(x, 0, side - 1),
      cy = clamp(y, 0, side - 1),
      ix = Math.min(side - 2, Math.floor(cx)),
      iy = Math.min(side - 2, Math.floor(cy)),
      at = iy * side + ix,
      u = cx - ix,
      v = cy - iy;
    const north = data[at] + (data[at + 1] - data[at]) * u,
      south = data[at + side] + (data[at + side + 1] - data[at + side]) * u;
    return north + (south - north) * v;
  };
  const isSame = scale === 1,
    {left, top, right, bottom} = range || {left: 0, top: 0, right: side - 1, bottom: side - 1};
  for (let j = 0; j < h; j++) {
    const y = isSame ? y0 + j : (y0 + j + 0.5) * scale - 0.5,
      row = (y0 + j) * side,
      up = y0 + j > top ? 1 : 0,
      down = y0 + j < bottom ? 1 : 0;
    for (let i = 0; i < w; i++) {
      let gx, gz;
      if (isSame) {
        const x = x0 + i,
          at = row + x,
          west = x > left ? 1 : 0,
          east = x < right ? 1 : 0;
        // at a border the step to one side stands for both
        gx = ((data[at - west] - data[at + east]) * 2) / (run * (west + east));
        gz = ((data[at - up * side] - data[at + down * side]) * 2) / (run * (up + down));
      } else {
        const x = (x0 + i + 0.5) * scale - 0.5;
        gx = (read(x - 1, y) - read(x + 1, y)) / run;
        gz = (read(x, y - 1) - read(x, y + 1)) / run;
      }
      const size = 127 / Math.sqrt(gx * gx + 1 + gz * gz);
      out[(j * w + i) * 2] = 128.5 + gx * size; // never zero
      out[(j * w + i) * 2 + 1] = 128.5 + gz * size;
    }
  }
  return out;
}

function uploadNormals({x0, y0, w, h}, data) {
  const {THREE, renderer} = T3,
    part = new THREE.DataTexture(data, w, h, THREE.RGFormat);
  renderer.copyTextureToTexture(new THREE.Vector2(x0, y0), part, RELIEF.normals);
  RELIEF.hasNewTiles = true;
  need3D = true;
}

function makeReliefMips() {
  const {renderer} = T3,
    gl = renderer.getContext(),
    {__webglTexture: texture} = renderer.properties.get(RELIEF.normals);
  renderer.state.bindTexture(gl.TEXTURE_2D, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  renderer.state.unbindTexture();
  RELIEF.mipsAt = performance.now();
  RELIEF.hasNewTiles = false;
  // only now a new tile may be shown: from afar the smaller sizes are read
  const {ready, tiles} = RELIEF;
  tiles.forEach(({shown}, k) => {
    if (shown) ready.image.data[k * 4] = 255;
  });
  ready.needsUpdate = true;
  need3D = true;
}

/** One step per frame, after `spentMs` of other work in it: brings some tiles up to date. */
function stepReliefMap3D(spentMs) {
  if (!RELIEF.surface || RELIEF.surface !== SURF || stroke) return;
  // a busy frame leaves it to the next one, a very busy one (a new tunnel or town) to the third
  const patience = spentMs > 2 * RELIEF_BUSY_MS ? 3 : spentMs > RELIEF_BUSY_MS ? 1 : 0;
  RELIEF.waited = RELIEF.waited < patience ? RELIEF.waited + 1 : 0;
  if (RELIEF.waited) return;
  refreshShade();
  const until = performance.now() + RELIEF_SLICE_MS;
  const {changes} = FIELD,
    hasNewEdges = RELIEF.mendedFor !== changes;
  let isDone = true;
  for (const tile of RELIEF.tiles) {
    const source = tileSource(tile);
    if (!source) continue;
    if (source.key === tile.shown) {
      if (source.isBest && hasNewEdges) mendEdges(tile, source);
      continue;
    }
    if (performance.now() > until) {
      isDone = false;
      break;
    }
    const rect = tileRect(tile);
    if (source.isBest) tile.edges = TILE_SIDES.map((side) => tileEdge(tile, side));
    const range = source.isBest && readableFor(rect, tile.edges);
    uploadNormals(rect, reliefNormals(rect, source, range));
    tile.shown = source.key;
    tile.isStale = false;
  }
  if (isDone) RELIEF.mendedFor = changes;
  const {changed} = RELIEF;
  if (changed && !RELIEF.tiles.some((tile) => tile.isStale && isTileIn(tile, changed)))
    markChanged3D(null);
  if (RELIEF.hasNewTiles && (isDone || performance.now() > RELIEF.mipsAt + RELIEF_MIPS_MS))
    if (performance.now() > RELIEF.mipsAt + RELIEF_MIPS_MS / 3) makeReliefMips();
}

const isTileIn = ({i, j}, {left, top, right, bottom}) =>
  i * AMP_CORE < right &&
  (i + 1) * AMP_CORE > left &&
  j * AMP_CORE < bottom &&
  (j + 1) * AMP_CORE > top;

/**
 * Names the part of the map that is lit by its mesh. Its old normals stay in the texture: a hole there
 * would spoil the smaller sizes of the texture far around.
 */
function markChanged3D(changed) {
  RELIEF.changed = changed;
  const {side} = RELIEF;
  if (changed)
    reliefUniforms.uChanged.value.set(
      ...[changed.left, changed.top, changed.right, changed.bottom].map((v) => v / side),
    );
  else reliefUniforms.uChanged.value.set(9, 9, 8, 8);
  need3D = true;
}

/** An edit: until the finest level has caught up, the changed ground is lit by its mesh. */
function forgetNormals3D({x0, y0, w, h}) {
  if (!RELIEF.surface) return;
  const {side} = RELIEF,
    scale = side / N,
    edge = 2;
  const left = clamp(Math.floor((x0 - edge) * scale), 0, side - 1),
    top = clamp(Math.floor((y0 - edge) * scale), 0, side - 1),
    right = clamp(Math.ceil((x0 + w + edge) * scale), left + 1, side),
    bottom = clamp(Math.ceil((y0 + h + edge) * scale), top + 1, side);
  const {changed} = RELIEF;
  markChanged3D({
    left: Math.min(left, changed?.left ?? side),
    top: Math.min(top, changed?.top ?? side),
    right: Math.max(right, changed?.right ?? 0),
    bottom: Math.max(bottom, changed?.bottom ?? 0),
  });
  for (const tile of RELIEF.tiles)
    if (isTileIn(tile, {left, top, right, bottom})) Object.assign(tile, {shown: '', isStale: true});
}
