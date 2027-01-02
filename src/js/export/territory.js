/* ================= Export: which ground goes into the package ================= */
// The world, some of its areas or regions, or an outline drawn for the export. The grid of heights is a square, so a part
// of the world travels as the smallest square around it. That square is an ordinary region document made for the time of
// the export: it is in no list of the project, so nothing can save it.

const TERRITORY_KINDS = {
  world: 'Весь мир',
  areas: 'Области',
  regions: 'Регионы',
  outline: 'Свой контур',
};

/**
 * @typedef {object} TerritoryState
 * @property {'open'|'world'|'areas'|'regions'|'outline'} kind `open`: the region that is open, the only choice there
 * @property {{name: string, pts: number[][], holes?: number[][][]}[]} shapes in cells of the world
 * @property {object[]} regions
 * @property {string[]} lost names of what was chosen and is gone
 * @property {string} block why it cannot be exported
 */
/** @returns {TerritoryState} */
function territoryState({kind, keys, names, ring} = exportDraft().territory) {
  const state = {kind, shapes: [], regions: [], lost: [], block: ''};
  if (isRegion()) return {...state, kind: 'open'};
  const find = {
    areas: (key) => recordByKey('zones', key),
    regions: (key) => docs.regions.find(({id}) => id === key),
  }[kind];
  if (find) {
    const found = keys.map(find);
    state.lost = names.filter((_, k) => !found[k]);
    const present = found.filter(Boolean);
    if (kind === 'regions') state.regions = present;
    else state.shapes = present.map(({name, pts, holes}) => ({name, pts, holes: holes || []}));
  }
  if (kind === 'outline')
    state.shapes = [{name: tr('Участок'), pts: ring.map(([u, v]) => [u * N, v * N]), holes: []}];
  return {...state, block: territoryBlock(state)};
}
function territoryBlock({kind, shapes, regions}) {
  if (kind === 'areas' && !shapes.length) return 'Не выбрано ни одной области';
  if (kind === 'regions' && !regions.length) return 'Не выбрано ни одного региона';
  if (kind === 'outline' && shapes[0].pts.length < 3) return 'Контур не нарисован';
  for (const shape of shapes) {
    const block = shapeBlock(shape);
    if (block) return block;
    const {x0, y0, x1, y1} = townBounds(shape.pts);
    if (x1 <= 0 || y1 <= 0 || x0 >= N || y0 >= N) return 'Территория лежит за краем карты';
  }
  return '';
}
const isPartOfWorld = ({kind}) => kind === 'areas' || kind === 'outline';

/** The edge of the chosen ground on the open map; null when the map itself is exported. @returns {?ExportBorder} */
function territoryBorder(state = territoryState()) {
  if (isRegion()) return frameBorder();
  return isPartOfWorld(state) && !state.block ? makeBorder(state.shapes) : null;
}

/** The smallest square around some shapes that the map can hold. */
function squareAround(shapes) {
  const {x0, y0, x1, y1} = townBounds(shapes.flatMap(({pts}) => pts));
  const [left, top] = [Math.max(0, x0), Math.max(0, y0)];
  const side = clamp(Math.max(Math.min(N, x1) - left, Math.min(N, y1) - top), 2, N);
  const middle = (low, high) => clamp((low + high) / 2 - side / 2, 0, N - side);
  return {x: middle(left, Math.min(N, x1)), y: middle(top, Math.min(N, y1)), size: side};
}

/** The grid of a square: fine enough for the heightmap that is made of it. */
const gridForHeightmap = (resolution) =>
  [512, 1024, 2048].find((size) => size + 1 >= resolution) || 2048;

/** Live cuts whose cutter stays outside are fixed in the copy: the opening must not close in the game. */
function withOwnOpenings(record, kept) {
  const isHere = ({cutter}) => kept.some(({id}) => id === cutter);
  const lonely = (record.cuts || []).filter((cut) => cut.isEnabled && !isHere(cut));
  const openings = lonely.flatMap((cut) => {
    const cutter = placedById(cut.cutter);
    if (!cutter || pairBlock(record, cutter)) return [];
    const kind = cut.kind || 'minus';
    return volumesOfCutter(record, cutter, kind, 'map').map(({ring, low, high}) => ({
      ...{ring, low, high, kind, group: cut.id},
    }));
  });
  return openings.length
    ? {...record, openings: [...(record.openings || []), ...openings]}
    : record;
}

/**
 * Routes of caves on the chosen ground, in the page units of the square. Beyond the square there is no ground to measure
 * their depth from, so a route is taken apart at its stations there.
 */
function cavesInSquare({x, y, size}, border) {
  const inCells = (v) => (v * N) / 1000;
  const inSquare = (v, from) => ((inCells(v) - from) / size) * 1000;
  const isOnGround = (point) => isInBorder(border, inCells(point.x), inCells(point.y));
  return active.caves
    .filter(({points}) => points.some(isOnGround))
    .flatMap((cave) => {
      const runs = [[]];
      for (const point of cave.points) {
        const [atX, atY] = [inSquare(point.x, x), inSquare(point.y, y)];
        const isInside = Math.min(atX, atY) >= 0 && Math.max(atX, atY) <= 1000;
        if (isInside) runs.at(-1).push({...point, x: atX, y: atY});
        else runs.push([]);
      }
      const least = Math.min(2, cave.points.length); // a lone point would become a chamber
      return runs.filter((run) => run.length >= least).map((points) => ({...cave, points}));
    });
}

/**
 * The document of a part of the world. The world has to be the open map.
 * @param {{name: string, pts: number[][]}[]} shapes @param {string} name @param {number} resolution of its heightmap
 */
function cutTerritory(shapes, name, resolution) {
  const border = makeBorder(shapes);
  const lists = listsAtBorder(exportedLists(), border, exportDraft());
  lists.placed = lists.placed.map((record) => withOwnOpenings(record, lists.placed));
  // their plants have grown in the world already, in this order
  lists.vegZones = lists.vegZones.map((zone, pieceNumber) => ({...zone, pieceNumber}));
  const rect = squareAround(shapes);
  const doc = cutRegion(rect, {name, size: gridForHeightmap(resolution), detailAmp: 0, lists});
  doc.caves = cavesInSquare(rect, border);
  // rules of the look name areas by their id, which a new region does not keep
  doc.zones.forEach((zone, k) => lists.zones[k].uid && (zone.uid = lists.zones[k].uid));
  copyLocalLook(docs.world, doc);
  // the same ground gets the same id, so a repeated import finds its own folder
  doc.id = textHash(JSON.stringify([docs.world.id, name, shapes.map(({pts}) => pts)])).slice(0, 8);
  return doc;
}

/* ---------- what the archive is made of ---------- */

const PACKAGE_KINDS = {
  single: 'Одна карта',
  separate: 'Отдельные пакеты',
  tiles: 'Части для подгрузки',
};
/** Why a kind of packages cannot be had now; empty when it can. */
function packageBlock(kind, state = territoryState(), target = exportTargetShown) {
  const count = isPartOfWorld(state) ? state.shapes.length : state.regions.length;
  const isWhole = state.kind === 'world' || state.kind === 'open';
  if (kind === 'single')
    return state.kind === 'regions' && count > 1
      ? 'У каждого региона своя сетка высот: несколько регионов идут отдельными пакетами'
      : '';
  if (!$('exEngine').checked) return 'Нужны файлы для движка: отметьте карту высот и маски';
  if (kind === 'separate') {
    if (state.kind === 'open') return 'Открытый регион — это уже один пакет';
    if (state.kind === 'world') return exportedRegions().length ? '' : 'В мире нет регионов';
    return count > 1 ? '' : 'Выбрано одно место: делить нечего';
  }
  if (EXPORT_TARGETS[target].hiRes === 'disabled') return EXPORT_HIRES_OFF_HINT;
  return isWhole ? '' : 'На тайлы делится только карта целиком. Для части мира откройте регион';
}
/** What the archive is made of now. @returns {('single'|'separate'|'tiles')[]} two of them: tiles of the world and its regions */
function packagesNow(state = territoryState()) {
  const isWhole = state.kind === 'world' || state.kind === 'open';
  if (!isWhole) {
    const wanted = exportDraft().packages;
    return [packageBlock(wanted, state) ? (wanted === 'single' ? 'separate' : 'single') : wanted];
  }
  const kinds = [
    $('exHi').checked && !packageBlock('tiles', state) && 'tiles',
    $('exRegions').checked && !packageBlock('separate', state) && 'separate',
  ].filter(Boolean);
  return kinds.length ? kinds : ['single'];
}

/** @typedef {{dir: string, name: string, doc?: object, shapes?: object[], make?: () => object}} PackagePart */
/**
 * The packages of an archive of parts of the world.
 * @param {TerritoryState} state @param {{isSeparate: boolean, resolution: number}} options
 * @returns {PackagePart[]} `make` cuts `shapes` out and has to be called with the world open
 */
function territoryParts({shapes, regions}, {isSeparate, resolution}) {
  const folder = (name, k) =>
    isSeparate ? `regions/${String(k + 1).padStart(2, '0')}_${slug(name)}` : '';
  if (regions.length)
    return regions.map((doc, k) => ({dir: folder(doc.name, k), name: doc.name, doc}));
  const nameOf = (shape, k) => shape.name || `${tr('Область')} ${k + 1}`;
  if (isSeparate)
    return shapes.map((shape, k) => {
      const name = nameOf(shape, k);
      const make = () => cutTerritory([shape], name, resolution);
      return {dir: folder(name, k), name, shapes: [shape], make};
    });
  const names = shapes.map(nameOf);
  const name = names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(', ');
  return [{dir: '', name, shapes, make: () => cutTerritory(shapes, name, resolution)}];
}
