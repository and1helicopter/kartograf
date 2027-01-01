/* ================= Sketch and world: which record an element stands for, and both lines side by side ================= */
// The line of the author and the line of the world are two things. Editing the world never writes into the sketch: what
// the world looks like now is read from its records through `links`. The links are no steps of the undo of the sketch.

/**
 * @typedef {{list: string, element: object}} SketchRef
 * @typedef {object} LinkPreview the element as it would become
 * @property {object} doc
 * @property {SketchRef} ref
 * @property {object} changes fields of the element
 */
let isComparingWorld = false;
/** @type {?LinkPreview} */
let worldLinkPreview = null;
const AUTHOR_COLOUR = '#7b3fc4';
const WORLD_COLOUR = '#e0701c';
const LOST_COLOUR = '#d04a35';

/** The list of the map in which an element has its records; empty when it has none. */
function linkListOf({list, element}) {
  if (list === 'marks') return skIsArea(element.kind) ? 'zones' : 'pois';
  if (list !== 'lines') return '';
  return {ridge: 'zones', road: 'roads'}[element.kind] || 'rivers';
}
const linkableRefs = () =>
  sketchRefs().filter((ref) => linkListOf(ref) && isSketchKindKnown(ref.list, ref.element));

function recordsOfElement(ref) {
  const ids = new Set(ref.element.links || []);
  if (!ids.size) return [];
  return objectLists()[linkListOf(ref)].filter(({uid}) => ids.has(uid));
}
/** @returns {'none'|'lost'|'part'|'whole'} */
function linkState(ref) {
  const count = ref.element.links?.length || 0;
  if (!count) return 'none';
  const found = recordsOfElement(ref).length;
  if (!found) return 'lost';
  return found < count ? 'part' : 'whole';
}

const shapeOfRecord = ({pts, x, y}) => (pts || [[x, y]]).map((point) => point.slice(0, 2));
/** How the world looks beside an element: now, or as it was when following was turned off. */
function worldShapesOf(ref) {
  if (ref.element.isLinkOff) return ref.element.worldShape || [];
  return recordsOfElement(ref).map(shapeOfRecord);
}

/* ---------- changing the links ---------- */

function linksChanged() {
  scheduleSave(false);
  renderToolBody();
  syncWorldLegend();
  needsDraw = true;
}

/** «Обновлять вид мира» off keeps the line as it is now. */
function setLinkFollowing(ref, isFollowing) {
  const {element} = ref;
  if (isFollowing) {
    delete element.isLinkOff;
    delete element.worldShape;
  } else {
    element.worldShape = worldShapesOf(ref).map((shape) => shape.map(r1));
    element.isLinkOff = true;
  }
  linksChanged();
}

/** Links an element with one record by hand, or takes the link away. The record gets its id in a step of the map. */
function linkElement({element}, record) {
  delete element.isLinkOff;
  delete element.worldShape;
  if (!record) delete element.links;
  else {
    if (!record.uid) {
      pushUndo({name: 'Связь с эскизом'});
      giveUid(record);
    }
    element.id ||= newStructureId();
    element.links = [record.uid];
  }
  linksChanged();
}

/* ---------- from the world into the sketch ---------- */

const longestOf = (shapes) => shapes.reduce((a, b) => (polyLength(b) > polyLength(a) ? b : a));

/** @returns {string} why the element cannot take the shape of the world; empty when it can */
function takeWorldBlock(ref) {
  if (!worldShapesOf(ref).length) return 'Элемент не связан с объектом карты';
  if (ref.element.kind === 'ridge')
    return 'Хребет в эскизе — линия, а на карте ему отвечает контур области';
  return '';
}
function previewWorldShape(ref) {
  const shapes = worldShapesOf(ref);
  const {list, element} = ref;
  let changes;
  if (list === 'lines') changes = {pts: thinPts(longestOf(shapes), N / 500).map(r1)};
  else if (!skIsArea(element.kind)) {
    const [x, y] = r1(shapes[0][0]);
    changes = {x, y};
  } else {
    const [shape] = shapes;
    const middle = [0, 1].map(
      (axis) => shape.reduce((sum, point) => sum + point[axis], 0) / shape.length,
    );
    const [x, y] = r1(middle);
    const reach = shape.map(([px, py]) => Math.hypot(px - x, py - y));
    changes = {x, y, r: +(reach.reduce((a, b) => a + b, 0) / reach.length).toFixed(1)};
  }
  worldLinkPreview = {doc: active, ref, changes};
  renderToolBody();
  needsDraw = true;
}
/** One step of the undo of the sketch. */
function acceptWorldShape() {
  const {ref, changes} = worldLinkPreview;
  const isThere = sketch[ref.list]?.includes(ref.element);
  worldLinkPreview = null;
  if (isThere && mayChangeElements([ref])) {
    skPush();
    delete ref.element.nodes;
    Object.assign(ref.element, changes);
  }
  skChanged();
  renderToolBody();
}
function dropWorldShape() {
  worldLinkPreview = null;
  renderToolBody();
  needsDraw = true;
}

/* ---------- from the sketch onto the map: only as a proposal ---------- */

/** @returns {string} why no proposal can be made of an element */
function proposeBlock(ref) {
  const {element} = ref;
  if (element.kind === 'ridge')
    return 'Из линии хребта контур области не получить: пересчитайте рельеф в «Генерации»';
  return linkState(ref) === 'lost'
    ? 'Связанного объекта на карте уже нет: сначала уберите связь'
    : '';
}

const CIRCLE_POINTS = 24;
function circleAround({x, y, r}) {
  return Array.from({length: CIRCLE_POINTS}, (_, k) => {
    const turn = (k / CIRCLE_POINTS) * Math.PI * 2;
    return [x + Math.cos(turn) * r, y + Math.sin(turn) * r].map((v) => +clamp(v, 0, N).toFixed(2));
  });
}
/** What an element would be on the map. @returns {object} a record of the list of `linkListOf` */
function recordOfElement({list, element}) {
  const name = element.label || '';
  if (list === 'lines') {
    const pts = element.pts.map((point) => [...point]);
    if (element.kind === 'road') return {pts, width: 6, ...(name && {name})};
    const isRiver = element.kind === 'river';
    const width = (isRiver && element.w) || skDefaultRiverW();
    return {pts, width, kind: drawnRiverKind(pts, width), ...(name && {name})};
  }
  if (skIsArea(element.kind))
    return {
      type: ZONE_OF_AREA[element.kind] || 'custom',
      name: name || tr(skKind(element.kind).name),
      pts: circleAround(element),
    };
  const type = element.kind === 'text' ? 'label' : element.kind;
  return {
    type,
    name: name || tr(skKind(element.kind).name),
    ...{x: element.x, y: element.y},
    ...(POI_DEFAULTS[element.kind] || {}),
  };
}

/* ---------- drawing both ---------- */

const COAST_SIDE = 256; // cells of the grid that the coast of the world is read from
let coastOfWorld = {key: '', lines: []};
function worldCoast() {
  const key = `${active.id}:${N}:${editVer}:${seaLevel()}`;
  if (coastOfWorld.key === key) return coastOfWorld.lines;
  const side = Math.min(N, COAST_SIDE);
  const step = N / side;
  const framed = side + 2;
  const heights = new Float32Array(framed * framed).fill(-1);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = Math.floor((y + 0.5) * step) * N + Math.floor((x + 0.5) * step);
      heights[(y + 1) * framed + x + 1] = elev[i] - seaLevel();
    }
  const lines = contourLines(heights, framed, 0, () => true)
    .filter((line) => line.length > 3)
    .map((line) => line.map(([x, y]) => [(x - 0.5) * step, (y - 0.5) * step]));
  coastOfWorld = {key, lines};
  return lines;
}

function strokeShape(shape, colour, {isClosed = false, dash = []} = {}) {
  if (shape.length === 1) {
    ctx.beginPath();
    ctx.arc(...toScreen(...shape[0]), 9, 0, Math.PI * 2);
  } else traceOnScreen(shape, isClosed);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255, 255, 255, .7)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash(dash);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.4;
  ctx.stroke();
}

/** The line of the author is dashed, the one of the world is whole; on the map and in the sketch. */
function drawWorldComparison() {
  if (worldLinkPreview?.doc === active && inSketch()) {
    const {pts, x, y} = worldLinkPreview.changes;
    strokeShape(pts || [[x, y]], MAPCOL.sel, {dash: [3, 4]});
  }
  if (!isComparingWorld || !sketch) return;
  ctx.save();
  for (const coast of worldCoast()) strokeShape(coast, WORLD_COLOUR);
  for (const {list, element} of sketchRefs()) {
    if (list === 'notes' || !isSketchShown(list, element)) continue;
    const ref = {list, element};
    const isClosed = list === 'land';
    const shape = list === 'marks' && element.r ? circleAround(element) : shapeOfRecord(element);
    const isArea = isClosed || (list === 'marks' && !!element.r);
    const colour = linkState(ref) === 'lost' ? LOST_COLOUR : AUTHOR_COLOUR;
    strokeShape(shape, colour, {isClosed: isArea, dash: [7, 5]});
    for (const world of worldShapesOf(ref))
      strokeShape(world, WORLD_COLOUR, {isClosed: linkListOf(ref) === 'zones'});
  }
  ctx.restore();
}

function setComparingWorld(isOn) {
  isComparingWorld = isOn;
  syncWorldLegend();
  syncRibbon();
  renderToolBody();
  needsDraw = true;
}
/** The legend stands over the map as long as both lines are drawn. */
function syncWorldLegend() {
  const isShown = isComparingWorld && !!sketch && ['map', 'sketch'].includes(space);
  setHidden($('worldLegend'), !isShown);
  if (!isShown) return;
  const states = linkableRefs().map(linkState);
  const unlinked = states.filter((state) => state === 'none').length;
  const lost = states.filter((state) => state === 'lost').length;
  setText($('worldLegendNone'), `Без связи с картой: ${unlinked}`);
  setHidden($('worldLegendLost'), !lost);
  setText($('worldLegendLostText'), `Связь потеряна: ${lost}`);
}

addCommands([
  {
    id: 'compareSketch',
    group: 'generate',
    name: 'Сравнить с миром',
    fullName: 'Сравнить эскиз с миром',
    words: 'линия автора мир отличия эскиз связь',
    desc: 'Показать линии эскиза и нынешние линии карты вместе. Ничего не меняет.',
    keepsPause: true,
    run() {
      if (!['map', 'sketch'].includes(space)) switchSpace('map');
      setComparingWorld(!isComparingWorld);
    },
    isOn: () => isComparingWorld,
    block: () =>
      isSketchEmpty(sketch)
        ? {
            reason: 'Сравнивать не с чем: эскиз этой карты пуст',
            fixLabel: 'Открыть эскиз',
            fix: () => switchSpace('sketch'),
          }
        : null,
  },
]);
