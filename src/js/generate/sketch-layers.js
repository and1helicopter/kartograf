/* ================= Categories of the sketch: what is seen, what is locked, and how closely the generator follows ================= */
// A hidden category is not drawn, not picked and not read by the generator. A locked one is drawn and read and cannot be
// changed. Both are fields of the sketch and no steps of its undo.

const SKETCH_LAYERS = [
  {id: 'land', name: 'Суша и вода'},
  {id: 'forms', name: 'Рельеф'},
  {id: 'lines', name: 'Реки и дороги'},
  {id: 'areas', name: 'Области'},
  {id: 'places', name: 'Места'},
  {id: 'notes', name: 'Заметки'},
];
const SKETCH_FORM_KINDS = ['ridge', 'valley', 'gorge'];

const sketchRefs = (sk = sketch) =>
  SKETCH_LISTS.flatMap((list) => (sk?.[list] || []).map((element) => ({list, element})));

/** @returns {string} id of SKETCH_LAYERS */
function sketchLayerOf(list, {kind}) {
  if (list === 'land' || list === 'notes') return list;
  if (list === 'marks') return skIsArea(kind) ? 'areas' : 'places';
  return SKETCH_FORM_KINDS.includes(kind) ? 'forms' : 'lines';
}
/** An element of a newer editor: it stays in the file as it is. */
const isSketchKindKnown = (list, {kind}) =>
  (list !== 'lines' || SKETCH_LINE_KINDS.includes(kind)) &&
  (list !== 'marks' || skIsArea(kind) || SK_POINT.some(({id}) => id === kind));

const sketchLayerState = (id, sk = sketch) => sk?.layers?.[id] || {};
const isSketchShown = (list, element, sk = sketch) =>
  isSketchKindKnown(list, element) && !sketchLayerState(sketchLayerOf(list, element), sk).isHidden;

/** @returns {?object} only the flags that are on; null when there are none */
function readSketchLayers(raw) {
  const layers = {};
  for (const {id} of SKETCH_LAYERS) {
    const {isHidden, isLocked} = raw?.[id] || {};
    if (isHidden === true || isLocked === true)
      layers[id] = {...(isHidden === true && {isHidden}), ...(isLocked === true && {isLocked})};
  }
  return Object.keys(layers).length ? layers : null;
}

function setSketchLayer(id, flag, isOn) {
  const layers = {...sketch.layers, [id]: {...sketchLayerState(id), [flag]: isOn}};
  const kept = readSketchLayers(layers);
  if (kept) sketch.layers = kept;
  else delete sketch.layers;
  skPicks = skPicks.filter(({list, element}) => isSketchShown(list, element));
  hideBlock();
  skChanged();
  renderToolBody();
}

/** @returns {?Block} why elements of a category cannot be changed */
function sketchLayerBlock(id) {
  const {name} = SKETCH_LAYERS.find((layer) => layer.id === id);
  const {isLocked, isHidden} = sketchLayerState(id);
  if (isLocked)
    return {
      reason: `Категория эскиза «${name}» закрыта от правок`,
      fixLabel: 'Открыть',
      fix: () => setSketchLayer(id, 'isLocked', false),
    };
  if (isHidden)
    return {
      reason: `Категория эскиза «${name}» скрыта: правка была бы не видна`,
      fixLabel: 'Показать',
      fix: () => setSketchLayer(id, 'isHidden', false),
    };
  return null;
}
/** Asked before a step of undo is made. @param {string[]} ids */
function mayChangeSketch(ids) {
  const block = ids.map(sketchLayerBlock).find(Boolean);
  if (block) showBlock(null, block);
  return !block;
}
const mayChangeElements = (refs) =>
  mayChangeSketch([...new Set(refs.map(({list, element}) => sketchLayerOf(list, element)))]);

/** The category that a tool draws into; null for tools that only act on what is there. */
function layerOfSketchTool(id) {
  if (['sk_land', 'sk_sea', 'sk_rect', 'sk_ellipse'].includes(id)) return 'land';
  if (id === 'sk_curve')
    return sketchLayerOf(isLandKind(skBrush.curve) ? 'land' : 'lines', {kind: skBrush.curve});
  if (['sk_ridge', 'sk_valley', 'sk_gorge'].includes(id)) return 'forms';
  if (['sk_river', 'sk_road'].includes(id)) return 'lines';
  if (id === 'sk_mark') return skIsArea(skBrush.kind) ? 'areas' : 'places';
  return id === 'sk_note' ? 'notes' : null;
}

/* ---------- «Следовать эскизу» ---------- */

const DEGREE_NAMES = {exact: 'Точно', approx: 'Примерно', ignore: 'Не учитывать'};
const ROAD_DEGREE = 'Дорога и так ложится ровно по линии';
const SHAPED_DEGREE =
  'Форму достраивает генератор: линия задаёт только место. Точного повторения он не умеет';
/** Why the generator cannot use a degree. */
const MISSING_DEGREES = {
  land: {exact: 'Берег генератор делает изрезанным. Для ровного уменьшите «Изрезанность берега»'},
  forms: {exact: SHAPED_DEGREE},
  areas: {exact: SHAPED_DEGREE},
  road: {approx: ROAD_DEGREE},
  text: {approx: 'Подпись и так стоит там, где вы её поставили'},
  notes: {exact: 'Заметки генератор не читает', approx: 'Заметки генератор не читает'},
};
const degreeKey = (list, element) =>
  element.kind === 'road' || element.kind === 'text' ? element.kind : sketchLayerOf(list, element);

/** @returns {string} empty when the degree works */
const degreeBlock = (list, element, degree) =>
  MISSING_DEGREES[degreeKey(list, element)]?.[degree] || '';
function usualDegree(list, element) {
  if (list === 'notes') return 'ignore';
  return degreeBlock(list, element, 'approx') ? 'exact' : 'approx';
}
function degreeOf(list, element) {
  const {follow} = element;
  return follow && !degreeBlock(list, element, follow) ? follow : usualDegree(list, element);
}
function setDegree(refs, degree) {
  const free = refs.filter(({list, element}) => !degreeBlock(list, element, degree));
  if (!free.length || !mayChangeElements(free)) return;
  skPush();
  for (const {list, element} of free) {
    if (degree === usualDegree(list, element)) delete element.follow;
    else element.follow = degree;
  }
  skChanged();
  renderToolBody();
}

/** The sketch as the generator reads it: without notes, hidden categories and ignored elements. @returns {object} a clone */
function sketchForGenerator(sk = sketch) {
  const clone = structuredClone(withoutFields(sk, 'underlay'));
  for (const list of SKETCH_LISTS)
    clone[list] = (clone[list] || []).filter(
      (element) => isSketchShown(list, element, sk) && degreeOf(list, element) !== 'ignore',
    );
  clone.notes = [];
  for (const list of ['lines', 'marks'])
    for (const element of clone[list]) element.follow = degreeOf(list, element);
  return clone;
}

/** Everything that stands in cells follows a new grid. */
function scaleSketch(sk, factor) {
  const scale = (pts) => pts?.map(([x, y]) => [x * factor, y * factor]);
  for (const {element} of sketchRefs(sk)) {
    for (const field of ['pts', 'nodes'])
      if (element[field]) element[field] = scale(element[field]);
    if (element.worldShape) element.worldShape = element.worldShape.map(scale);
    for (const field of ['x', 'y', 'r']) if (element[field]) element[field] *= factor;
    // the width of a river is in metres, that of a ridge, a valley and a gorge in cells
    if (SKETCH_FORM_KINDS.includes(element.kind) && element.w) element.w *= factor;
  }
  const {underlay} = sk;
  if (underlay) for (const field of ['x', 'y', 'w', 'h']) underlay[field] *= factor;
}
