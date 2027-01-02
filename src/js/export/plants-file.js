/* ================= Export: the plants of groves for the Unity importer ================= */
// The generator of the editor grows them once more, from the heights of the 2D map and the records that are exported. It
// does so on the map where the person sees them: its cells count from the middle of that map, so a part of the world is
// grown in the world and moved into its square afterwards.

const PLANTS_FILE = 'plants.bin';
const PLANT_RECORD_BYTES = 16;
const PLANTS_HEAD_BYTES = 16;
const SIZE_STEPS = 3000; // steps in one unit of size; the largest size is 20
const BY_HAND = 1; // flag
const GROW_SLICE_MS = 40; // of work before the page may answer
const NOTHING_GROWS = {perHa: 0, bush: 0, share: [0, 0, 0, 0]};

/**
 * @typedef {{u: number, v: number, turn: number, size: number, kind: number, rank: number, tint: number, isByHand: boolean}} PackedPlant
 *   u, v: shares of the side of the package; turn in radians; rank and tint 0..1
 * @typedef {{source: object, zone: object, isWhole: boolean}} GrovePiece a zone of the map and what the package has of it
 * @typedef {object} GrownGroves
 * @property {({isExact: boolean, count: number}|null)[]} zones in the order of the zones of the package; null: an ordinary zone
 * @property {PackedPlant[]} plants
 * @property {object[]} filled stones and series among the plants, as placed objects with u and v
 * @property {{exact: number, density: number, byHand: number, removed: number}} facts removed: by hand, in groves by density
 */

/** The zones of the open map before the rules for the edge, each with what the rules leave of it. @returns {GrovePiece[]} */
const grovePieces = (zones, border) =>
  zones.flatMap((source) => {
    const left = border ? recordAtBorder('vegZones', source, border, exportDraft()) : [source];
    return left.map((zone) => ({source, zone, isWhole: zone === source}));
  });

/** Stops the work when the person has asked for it or the map is not the same any more. */
function makeGrowthGuard() {
  const [map, version] = [active, editVer];
  let until = performance.now() + GROW_SLICE_MS;
  return async () => {
    if (performance.now() < until) return;
    await taskPause();
    if (exportCancel) throw new Error('Экспорт остановлен');
    if (map !== active || version !== editVer)
      throw new Error('карта изменилась, пока расставлялись растения. Повторите экспорт.');
    until = performance.now() + GROW_SLICE_MS;
  };
}

/** The squares of the generator that an outline touches. @returns {[number, number][]} */
function plotsUnder({pts}) {
  const {x0, y0, x1, y1} = townBounds(pts);
  const plotOf = (px) => Math.floor(fromMapPx(clamp(px, 0, N)) / PLOT_M);
  const reach = (PLOT_M * Math.SQRT1_2) / mppNow();
  const found = [];
  for (let j = plotOf(y0); j <= plotOf(y1); j++)
    for (let i = plotOf(x0); i <= plotOf(x1); i++) {
      const [x, y] = [i, j].map((number) => toMapPx((number + 0.5) * PLOT_M));
      if (pointInPoly(x, y, pts) || distToPolyEdge(x, y, pts) <= reach) found.push([i, j]);
    }
  return found;
}

/** What the generator has to know for one plot: nothing but the wanted groves grows. @returns {PlantWorld} */
function worldOfPlot([i, j], {bounded, wanted, obstacles, lakeLevels}) {
  const [left, top, right, bottom] = [i, j, i + 1, j + 1].map((n) => toMapPx(n * PLOT_M));
  const near = bounded
    .filter(({box}) => box.x1 >= left && box.x0 <= right && box.y1 >= top && box.y0 <= bottom)
    .map(({zone}) => zone);
  return {
    vegetationAt: (x, z) => {
      const [px, py] = [toMapPx(x), toMapPx(z)];
      const zone = near.findLast(({pts}) => pointInPoly(px, py, pts));
      return zone && wanted.has(zone) ? vegetationOfZone(zone) : NOTHING_GROWS;
    },
    obstaclesIn: (key) => obstacles.plots.get(key) || [],
    boresNear: () => [], // the 2D map knows no tunnel mouths, and the 3D view may never have been open
    zones: [], // plants put by hand are written apart, for all groves
    lakeLevels,
  };
}

/** Grows the chosen groves. @param {(plant: number[], zone: object) => void} note hears about every plant, in metres from the middle */
async function growGroves({wanted, lists, lakeLevels, pause, show}, note) {
  const obstacles = {plots: new Map()};
  gatherObstacles(lists, obstacles);
  const bounded = lists.vegZones.map((zone) => ({zone, box: townBounds(zone.pts)}));
  const around = {bounded, wanted, obstacles, lakeLevels};
  const visited = new Map();
  for (const zone of wanted)
    for (const plot of plotsUnder(zone)) visited.set(plotKey(...plot), plot);
  let done = 0;
  for (const plot of visited.values()) {
    const [i, j] = plot;
    const task = {i, j, most: 1, heightAt: mapGroundAt, world: worldOfPlot(plot, around)};
    for (const _ of growPlot({...task, note: (plant, {zone}) => note(plant, zone)}, []))
      await pause();
    if (++done % 50 === 0) show(done / visited.size);
  }
}

/** Finds the part of the package where something of a grove stands. */
class GrovePlaces {
  /** @param {GrovePiece[]} pieces @param {?ExportBorder} border @param {{x: number, y: number, size: number}} frame of the package, in cells */
  constructor(pieces, border, frame) {
    Object.assign(this, {pieces, border, frame});
    this.bounded = pieces.map((piece) => ({piece, box: townBounds(piece.zone.pts)}));
  }
  /** @returns {?{u: number, v: number}} null: beyond the package */
  inFrame([x, y]) {
    const [u, v] = [(x - this.frame.x) / this.frame.size, (y - this.frame.y) / this.frame.size];
    return u >= 0 && v >= 0 && u <= 1 && v <= 1 ? {u, v} : null;
  }
  /** The piece that lies on top at a place, if it is one of this zone. */
  onTop(source, [x, y]) {
    const top = this.bounded.findLast(
      ({piece, box}) =>
        x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && isInArea(x, y, piece.zone),
    );
    return top?.piece.source === source ? top.piece : null;
  }
  /** What is put by hand may stand outside the outline; then only the edge of the exported ground matters. */
  ofHand(source, [x, y]) {
    const own = this.pieces.filter((piece) => piece.source === source);
    const under = own.find(({zone}) => isInArea(x, y, zone));
    if (under || !own.length) return under || null;
    return own[0].isWhole || !this.border || isInBorder(this.border, x, y) ? own[0] : null;
  }
}

/** Stones and series of a zone that the package has. */
function filledInPackage(zone, places, lakeLevels) {
  return filledRecords(zone, lakeLevels).flatMap((record) => {
    const at = [record.x, record.y];
    const isByHand = !!record.spot.added;
    const isKept = isByHand
      ? places.ofHand(zone, at)
      : places.pieces.some((piece) => piece.source === zone && isInArea(...at, piece.zone));
    const place = isKept && places.inFrame(at);
    return place ? [{...record, ...place, isByHand}] : [];
  });
}
function handPlantsInPackage(zone, places) {
  return handPlants(zone).flatMap(({x, y, turn, size, kind}) => {
    const piece = places.ofHand(zone, [x, y]);
    const place = piece && places.inFrame([x, y]);
    const plant = {turn: (turn * Math.PI) / 180, size, kind, rank: 0, tint: 0.5, isByHand: true};
    return place ? [{piece, plant: {...place, ...plant}}] : [];
  });
}

/**
 * All groves with rules or edits of the open map, as a package needs them.
 * @param {{border?: ?ExportBorder, frame?: {x: number, y: number, size: number}, progress: (text: string) => void}} options
 *   border: the edge of the exported ground, when its rules apply; frame: the square of the package, in cells
 * @returns {Promise<GrownGroves>}
 */
async function growPackedPlants({border = null, frame = {x: 0, y: 0, size: N}, progress}) {
  const lists = exportedLists();
  const lakeLevels = exportedLakeLevels(lists.lakes);
  const places = new GrovePlaces(grovePieces(lists.vegZones, border), border, frame);
  const {own, exact, mostGrown} = grovePlan(places.pieces.map(({zone}) => zone), mppNow()); // prettier-ignore
  const sources = new Set(places.pieces.map(({source}) => source));
  const filled = [...sources].flatMap((zone) => filledInPackage(zone, places, lakeLevels));
  const byHand = [...sources].flatMap((zone) => handPlantsInPackage(zone, places));
  if (byHand.length > MOST_PLANT_RECORDS)
    throw new Error('посаженных вручную растений больше 500 000. Экспортируйте мир по частям.');

  const grown = new Map([...exact].map((zone) => [zone, []]));
  const wanted = new Set(
    places.pieces.filter(({zone}) => exact.has(zone)).map(({source}) => source),
  );
  const text = tr('Растения рощ');
  progress(`${text}…`);
  const show = (share) => progress(`${text}: ${Math.round(share * 100)}%`);
  const note = ([x, , z, turn, size, kind, rank, tint], source) => {
    const at = [toMapPx(x), toMapPx(z)];
    const place = places.inFrame(at);
    const into = place && grown.get(places.onTop(source, at)?.zone);
    into?.push({...place, turn, size, kind, rank, tint, isByHand: false});
  };
  await growGroves({wanted, lists, lakeLevels, pause: makeGrowthGuard(), show}, note);

  // the estimate is a mean: should a grove have grown over the limit after all, it goes by density, whole
  let left = mostGrown;
  for (const zone of own.filter((one) => exact.has(one))) {
    if (grown.get(zone).length > left) grown.delete(zone);
    else left -= grown.get(zone).length;
  }
  return packedGroves(places.pieces, {own, grown, byHand, filled});
}
/** @returns {GrownGroves} */
function packedGroves(pieces, {own, grown, byHand, filled}) {
  const groves = new Set(own);
  const plants = byHand.map(({plant}) => plant);
  const zones = pieces.map(({zone}) => {
    if (!groves.has(zone)) return null;
    const ofZone = grown.get(zone) || [];
    for (const plant of ofZone) plants.push(plant);
    const put = byHand.filter(({piece}) => piece.zone === zone).length;
    return {isExact: grown.has(zone), count: ofZone.length + put};
  });
  const byDensity = own.filter((zone) => !grown.has(zone));
  const facts = {
    ...{exact: grown.size, density: byDensity.length, byHand: byHand.length},
    removed: byDensity.reduce((sum, zone) => sum + groveOf(zone).edits.removed.length, 0),
  };
  return {zones, plants, filled, facts};
}

/* ---------- the files ---------- */

/** @param {PackedPlant[]} plants @param {number} sideM of the package, metres @returns {?Uint8Array} null: there are none */
function encodePlants(plants, sideM) {
  if (!plants.length) return null;
  const bytes = new Uint8Array(PLANTS_HEAD_BYTES + plants.length * PLANT_RECORD_BYTES);
  const view = new DataView(bytes.buffer);
  bytes.set(enc.encode('KPLT'));
  view.setUint32(4, 1, true); // version
  view.setUint32(8, plants.length, true);
  const toByte = (share) => clamp(Math.round(share * 255), 0, 255);
  plants.forEach(({u, v, turn, size, kind, rank, tint, isByHand}, k) => {
    const at = PLANTS_HEAD_BYTES + k * PLANT_RECORD_BYTES;
    view.setFloat32(at, u * sideM, true);
    view.setFloat32(at + 4, v * sideM, true);
    view.setUint16(at + 8, Math.round((turn / (2 * Math.PI)) * 65536) & 0xffff, true);
    view.setUint16(at + 10, clamp(Math.round(size * SIZE_STEPS), 1, 65535), true);
    view.setUint8(at + 12, kind);
    view.setUint8(at + 13, isByHand ? BY_HAND : 0);
    view.setUint8(at + 14, toByte(rank));
    view.setUint8(at + 15, toByte(tint));
  });
  return bytes;
}

/**
 * `plants` of world.json. It is there even when there are no groves, so that the importer knows the new kind of archive.
 * @param {GrownGroves} grown @param {?Uint8Array} bytes of the file
 * @param {object[]} groves zones of the package @param {object[]} written `veg_zones`: the same records and their clearings
 */
function plantsBlock({zones, plants}, bytes, groves, written) {
  return {
    version: 1,
    file: bytes ? PLANTS_FILE : null,
    crc32: bytes ? crc32(bytes) : 0,
    count: plants.length,
    zones: groves.flatMap((grove, k) => {
      const state = zones[grove.pieceNumber ?? k];
      if (!state) return [];
      const index = written.indexOf(grove) + 1;
      return [{index, state: state.isExact ? 'exact' : 'density', count: state.count}];
    }),
  };
}
