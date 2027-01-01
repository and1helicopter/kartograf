/* ================= Tools of the sketch: curves and shapes, selecting and editing, notes, rubbing, smoothing ================= */
// Every gesture is one step of the undo of the sketch: `skPush` comes before its first change. Points are in cells.

const SKETCH_CURVES = [
  {id: 'land', name: 'Суша'},
  {id: 'sea', name: 'Вода'},
  {id: 'ridge', name: 'Хребет'},
  {id: 'valley', name: 'Долина'},
  {id: 'gorge', name: 'Ущелье'},
  {id: 'river', name: 'Река'},
  {id: 'road', name: 'Дорога'},
];
const isLandKind = (kind) => kind === 'land' || kind === 'sea';
Object.assign(skBrush, {curve: 'river', shape: 'land', rub: 0.02});
const MAX_SKETCH_NODES = 60;
const NODE_REACH = 9; // px
const ELLIPSE_NODES = 16;
const GESTURE_TOOLS = ['sk_select', 'sk_rect', 'sk_ellipse', 'sk_rub', 'sk_smooth'];

/** What a tool needs of the element it makes. */
const LINE_KIND_TOOLS = {
  sk_ridge: 'ridge',
  sk_river: 'river',
  sk_road: 'road',
  sk_valley: 'valley',
  sk_gorge: 'gorge',
};

/* ---------- making elements ---------- */

/** A pen that is pressed harder draws a wider line; a mouse always gives 1. */
function pressureFactor(pressures = []) {
  if (!pressures.length) return 1;
  const mean = pressures.reduce((sum, one) => sum + one, 0) / pressures.length;
  return clamp(mean * 2, 0.3, 1.8);
}

/** A new line with the settings of the brush. */
function sketchLineOf(kind, pts, factor = 1) {
  const line = {kind, pts: pts.map(r1), label: skBrush.label.trim()};
  const inCells = (share) => +(share * N * factor).toFixed(1);
  if (kind === 'ridge') Object.assign(line, {h: skBrush.ridgeH, w: inCells(skBrush.ridgeW)});
  if (kind === 'valley' || kind === 'gorge')
    Object.assign(line, {
      w: inCells(kind === 'valley' ? skBrush.valleyW : skBrush.gorgeW),
      river: skBrush.lineRiver,
    });
  if (kind === 'river')
    line.w = Math.max(1, Math.round((skBrush.riverW || skDefaultRiverW()) * factor));
  return line;
}

/** Puts an element into the sketch as one step. */
function addSketchElement(list, element) {
  skPush();
  sketch[list] ||= [];
  sketch[list].push({id: newStructureId(), ...element});
  skBrush.label = '';
  skChanged();
  renderToolBody();
  return sketch[list].at(-1);
}

/** The line through the nodes: smooth, or with the corners as they are. */
function pathOfNodes(nodes, {isClosed = false, isSharp = false} = {}) {
  if (isSharp || nodes.length < 3) return nodes.map(r1);
  const at = (k) =>
    isClosed ? nodes[(k + nodes.length) % nodes.length] : nodes[clamp(k, 0, nodes.length - 1)];
  const path = [];
  const parts = 8;
  for (let k = 0; k < nodes.length - (isClosed ? 0 : 1); k++) {
    const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    for (let part = 0; part < parts; part++) {
      const t = part / parts;
      path.push(
        [0, 1].map((axis) => {
          const [p0, p1, p2, p3] = [a[axis], b[axis], c[axis], d[axis]];
          const slope = p2 - p0;
          const bend = 2 * p0 - 5 * p1 + 4 * p2 - p3;
          const turn = 3 * (p1 - p2) + p3 - p0;
          return clamp(p1 + 0.5 * t * (slope + t * (bend + t * turn)), 0, N);
        }),
      );
    }
  }
  if (!isClosed) path.push(nodes.at(-1));
  return path.map(r1);
}

/** The nodes a line is edited by; a line drawn by hand gets them at its first edit. */
function nodesOf({list, element}) {
  if (element.nodes) return element.nodes;
  const keys = keyIndexesUpTo(element.pts, Math.max(0.5, N / 400), MAX_SKETCH_NODES);
  const nodes = keys.map((k) => element.pts[k]);
  const isClosed = list === 'land';
  const [first, last] = [nodes[0], nodes.at(-1)];
  if (isClosed && nodes.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1)
    nodes.pop();
  return nodes.map((point) => [...point]);
}
function setNodes({list, element}, nodes) {
  element.nodes = nodes.map(r1);
  element.pts = pathOfNodes(nodes, {isClosed: list === 'land', isSharp: element.isSharp});
}

/* ---------- a curve by points ---------- */

function finishSketchCurve() {
  if (!skCurve) return false;
  const {kind, pts} = skCurve;
  const isClosed = isLandKind(kind);
  if (pts.length < (isClosed ? 3 : 2)) {
    toast(isClosed ? 'Контуру нужно хотя бы три точки' : 'Линии нужно хотя бы две точки');
    return true;
  }
  if (!mayChangeSketch([layerOfSketchTool('sk_curve')])) return true;
  const nodes = pts.map(r1);
  const path = pathOfNodes(nodes, {isClosed});
  skCurve = null;
  if (isClosed) addSketchElement('land', {pts: path, nodes, cut: kind === 'sea'});
  else addSketchElement('lines', {...sketchLineOf(kind, path), nodes});
  return true;
}
function addCurvePoint(point) {
  skCurve ||= {kind: skBrush.curve, pts: []};
  skCurve.pts.push(point);
  needsDraw = true;
  renderToolBody();
}

/* ---------- picking ---------- */

const isSketchPicked = (element) => skPicks.some((pick) => pick.element === element);
/** A single mark also has the card of marks in «Свойства». */
function pickSketch(refs) {
  skPicks = refs;
  const [only] = refs;
  skSel = refs.length === 1 && only.list === 'marks' ? sketch.marks.indexOf(only.element) : -1;
  renderToolBody();
  needsDraw = true;
}

/** @returns {?{list: string, element: object}} what lies under the pointer */
function sketchRefAt(x, y) {
  const reach = 9 / cam.zoom;
  const note = (sketch.notes || []).findLast(
    (one) => isSketchShown('notes', one) && Math.hypot(one.x - x, one.y - y) <= reach * 1.6,
  );
  if (note) return {list: 'notes', element: note};
  const hit = skHit(x, y);
  const list = {mark: 'marks', line: 'lines', land: 'land'}[hit?.type];
  return list ? {list, element: sketch[list][hit.k]} : null;
}
const pointsOfElement = ({pts, x, y}) => pts || [[x, y]];

function sketchRefsIn([ax, ay], [bx, by]) {
  const [x0, x1, y0, y1] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
  return sketchRefs().filter(
    ({list, element}) =>
      isSketchShown(list, element) &&
      pointsOfElement(element).every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1),
  );
}

/** The element whose nodes are shown: one alone, and with a line. */
const nodedRef = () => (skPicks.length === 1 && skPicks[0].element.pts ? skPicks[0] : null);
let pickedNode = -1;

function nodeAt(x, y) {
  const ref = nodedRef();
  if (!ref) return -1;
  return nodesOf(ref).findIndex(([nx, ny]) => Math.hypot(nx - x, ny - y) * cam.zoom <= NODE_REACH);
}

/* ---------- the gesture ---------- */

/** What the sketch does on a press with one of the tools of this file. @returns {boolean} whether it is one of them */
function pressSketchTool(e, x, y) {
  const at = [clamp(x, 0, N), clamp(y, 0, N)];
  const isInside = x >= 0 && y >= 0 && x <= N && y <= N;
  if (tool === 'sk_pick') {
    takeSketchSample(x, y);
    return true;
  }
  if (tool === 'sk_curve') {
    if (isInside && mayChangeSketch([layerOfSketchTool(tool)])) addCurvePoint(at);
    return true;
  }
  if (tool === 'sk_note') {
    if (isInside) pressNote(x, y);
    return true;
  }
  if (!GESTURE_TOOLS.includes(tool)) return false;
  if (tool === 'sk_select') pressSelection(e, [x, y]);
  else if (isInside) {
    const layer = layerOfSketchTool(tool);
    if (!layer || mayChangeSketch([layer]))
      skDrag = {mode: tool, from: at, to: at, trail: [at], isPushed: false};
  }
  needsDraw = true;
  return true;
}

function pressNote(x, y) {
  const under = sketchRefAt(x, y);
  if (under?.list === 'notes') {
    setTool('sk_select');
    pickSketch([under]);
    return;
  }
  if (!mayChangeSketch(['notes'])) return;
  const note = addSketchElement('notes', {x: +x.toFixed(1), y: +y.toFixed(1), text: tr('Заметка')});
  setTool('sk_select');
  pickSketch([{list: 'notes', element: note}]);
  $('skNoteText')?.focus({preventScroll: true});
  $('skNoteText')?.select();
}

function pressSelection(e, at) {
  const node = nodeAt(...at);
  if (node >= 0) {
    pickedNode = node;
    skDrag = {mode: 'node', from: at, isPushed: false};
    renderToolBody();
    return;
  }
  pickedNode = -1;
  const ref = sketchRefAt(...at);
  if (!ref) {
    skDrag = {mode: 'frame', from: at, to: at, isAdding: e.shiftKey};
    if (!e.shiftKey) pickSketch([]);
    return;
  }
  const isPicked = isSketchPicked(ref.element);
  if (e.shiftKey)
    pickSketch(
      isPicked ? skPicks.filter(({element}) => element !== ref.element) : [...skPicks, ref],
    );
  else if (!isPicked) pickSketch([ref]);
  skDrag = {mode: 'shift', from: at, last: at, isPushed: false};
}

/** The step of undo is made by the first real change, and only when nothing is locked. */
function beginSketchChange(refs) {
  if (skDrag.isPushed) return true;
  if (!mayChangeElements(refs)) {
    skDrag = null;
    return false;
  }
  skPush();
  skDrag.isPushed = true;
  return true;
}

function shiftElement(element, dx, dy) {
  const shift = ([x, y]) => r1([clamp(x + dx, 0, N), clamp(y + dy, 0, N)]);
  if (element.pts) element.pts = element.pts.map(shift);
  if (element.nodes) element.nodes = element.nodes.map(shift);
  if (!element.pts) [element.x, element.y] = shift([element.x, element.y]);
}

/** @returns {boolean} whether the move belongs to a gesture of this file */
function dragSketchTool(x, y) {
  if (!skDrag.from) return false;
  const {mode} = skDrag;
  const at = [clamp(x, 0, N), clamp(y, 0, N)];
  const isStill = Math.hypot(x - skDrag.from[0], y - skDrag.from[1]) * cam.zoom < 3;
  if (mode === 'frame') skDrag.to = [x, y];
  else if (mode === 'sk_rect' || mode === 'sk_ellipse') skDrag.to = at;
  else if (mode === 'shift') {
    if (isStill && !skDrag.isPushed) return true;
    if (!beginSketchChange(skPicks)) return true;
    const [dx, dy] = [x - skDrag.last[0], y - skDrag.last[1]];
    for (const {element} of skPicks) shiftElement(element, dx, dy);
    skDrag.last = [x, y];
    skChanged(true);
  } else if (mode === 'node') {
    if (isStill && !skDrag.isPushed) return true;
    const ref = nodedRef();
    if (!ref || !beginSketchChange([ref])) return true;
    const nodes = nodesOf(ref);
    nodes[pickedNode] = at;
    setNodes(ref, nodes);
    skChanged(true);
  } else if (mode === 'sk_rub') skDrag.trail.push(at);
  else if (mode === 'sk_smooth') smoothSketchAt(at);
  else return false;
  needsDraw = true;
  return true;
}

function endSketchGesture() {
  const {mode, from, to, trail, isPushed, isAdding} = skDrag;
  skDrag = null;
  needsDraw = true;
  if (mode === 'frame') {
    const found = sketchRefsIn(from, to);
    const more = found.filter(({element}) => !isSketchPicked(element));
    pickSketch(isAdding ? [...skPicks, ...more] : found);
  } else if (mode === 'sk_rect' || mode === 'sk_ellipse') addShape(mode, from, to);
  else if (mode === 'sk_rub') rubSketch(trail);
  else if (isPushed) {
    skChanged();
    renderToolBody();
  }
}

function addShape(mode, [ax, ay], [bx, by]) {
  if (Math.min(Math.abs(bx - ax), Math.abs(by - ay)) * cam.zoom < 4) return;
  const isSharp = mode === 'sk_rect';
  const corners = [
    [ax, ay],
    [bx, ay],
    [bx, by],
    [ax, by],
  ];
  const turn = (k) => (k / ELLIPSE_NODES) * Math.PI * 2;
  const round = Array.from({length: ELLIPSE_NODES}, (_, k) => [
    (ax + bx) / 2 + (Math.cos(turn(k)) * (bx - ax)) / 2,
    (ay + by) / 2 + (Math.sin(turn(k)) * (by - ay)) / 2,
  ]);
  const nodes = (isSharp ? corners : round).map(r1);
  const pts = pathOfNodes(nodes, {isClosed: true, isSharp});
  addSketchElement('land', {
    ...{pts, nodes, cut: skBrush.shape === 'sea'},
    ...(isSharp && {isSharp}),
  });
}

/* ---------- rubbing and smoothing ---------- */

const rubRadius = () => Math.max(skBrush.rub * N, 4 / cam.zoom);

/** Points close enough together that a rub cannot slip between them. */
function denseLine(pts, step) {
  const dense = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const [[ax, ay], [bx, by]] = [pts[k], pts[k + 1]];
    const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let part = 0; part < parts; part++)
      dense.push([ax + ((bx - ax) * part) / parts, ay + ((by - ay) * part) / parts]);
  }
  dense.push(pts.at(-1));
  return dense;
}

/** What is left of a line after the rubber: pieces in their order. */
function rubbedPieces(pts, trail, radius) {
  const dense = denseLine(pts, radius / 2);
  const isGone = ([x, y]) =>
    trail.length > 1
      ? distToPolyline(x, y, trail) <= radius
      : Math.hypot(x - trail[0][0], y - trail[0][1]) <= radius;
  const pieces = [[]];
  let isAny = false;
  for (const point of dense) {
    if (!isGone(point)) pieces.at(-1).push(point);
    else {
      isAny = true;
      if (pieces.at(-1).length) pieces.push([]);
    }
  }
  if (!isAny) return null;
  return pieces.filter((piece) => piece.length > 1).map((piece) => thinPts(piece, 0.3).map(r1));
}

function rubSketch(trail) {
  const radius = rubRadius();
  const changes = new Map();
  for (const line of sketch.lines) {
    if (!isSketchShown('lines', line)) continue;
    const pieces = rubbedPieces(line.pts, trail, radius);
    if (pieces) changes.set(line, pieces);
  }
  if (!changes.size) return;
  const refs = [...changes.keys()].map((element) => ({list: 'lines', element}));
  if (!mayChangeElements(refs)) return;
  skPush();
  sketch.lines = sketch.lines.flatMap((line) =>
    changes.has(line) ? linePieces(line, changes.get(line)) : [line],
  );
  pickSketch([]);
  skChanged();
}
/** The first piece goes on being the element: it keeps its id, its name and its links. */
function linePieces(line, pieces) {
  const rest = withoutFields(line, 'nodes');
  return pieces.map((pts, k) =>
    k ? {...rest, id: newStructureId(), label: '', links: undefined, pts} : {...rest, pts},
  );
}

function smoothSketchAt([x, y]) {
  const radius = rubRadius() * 1.5;
  const isNear = ([px, py]) => Math.hypot(px - x, py - y) <= radius;
  const refs = sketchRefs().filter(
    ({list, element}) => element.pts && isSketchShown(list, element) && element.pts.some(isNear),
  );
  if (!refs.length || !beginSketchChange(refs)) return;
  for (const {list, element} of refs) {
    const {pts} = element;
    const isClosed = list === 'land';
    delete element.nodes;
    delete element.isSharp;
    element.pts = pts.map((point, k) => {
      const isEnd = !isClosed && (k === 0 || k === pts.length - 1);
      if (isEnd || !isNear(point)) return point;
      const [before, after] = [pts.at(k - 1), pts[(k + 1) % pts.length]];
      return [0, 1].map(
        (axis) => +(point[axis] * 0.5 + (before[axis] + after[axis]) * 0.25).toFixed(2),
      );
    });
  }
  skChanged(true);
}

/* ---------- the eyedropper ---------- */

/** Takes the kind and the sizes of an element into the brush and the tool that draws the same. */
function takeSketchSample(x, y) {
  const ref = sketchRefAt(x, y);
  if (!ref || ref.list === 'notes') {
    toast('Щёлкните по линии, метке или контуру, с которых взять настройки');
    return;
  }
  const {list, element} = ref;
  const {kind, w} = element;
  if (list === 'land') setTool(element.cut ? 'sk_sea' : 'sk_land');
  else if (list === 'marks') {
    skBrush.kind = kind;
    if (element.r) skBrush.r = element.r / N;
    setTool('sk_mark');
  } else {
    if (kind === 'ridge') Object.assign(skBrush, {ridgeH: element.h, ridgeW: w / N});
    if (kind === 'valley') skBrush.valleyW = w / N;
    if (kind === 'gorge') skBrush.gorgeW = w / N;
    if (kind === 'river') skBrush.riverW = w || 0;
    if (kind === 'valley' || kind === 'gorge') skBrush.lineRiver = element.river !== false;
    setTool(Object.keys(LINE_KIND_TOOLS).find((id) => LINE_KIND_TOOLS[id] === kind));
  }
  toast('Настройки взяты: рисуйте такой же элемент');
}

/* ---------- actions on what is selected ---------- */

function deleteSketchPicks() {
  const ref = nodedRef();
  if (ref && pickedNode >= 0) {
    deleteNode(ref);
    return;
  }
  if (!skPicks.length || !mayChangeElements(skPicks)) return;
  skPush();
  const gone = new Set(skPicks.map(({element}) => element));
  for (const list of SKETCH_LISTS)
    if (sketch[list]) sketch[list] = sketch[list].filter((element) => !gone.has(element));
  pickSketch([]);
  skChanged();
}

function deleteNode(ref) {
  const nodes = nodesOf(ref);
  if (nodes.length <= (ref.list === 'land' ? 3 : 2)) {
    toast('Меньше точек линии не оставить. Чтобы удалить её всю, снимите выбор с точки');
    return;
  }
  if (!mayChangeElements([ref])) return;
  skPush();
  setNodes(ref, nodes.toSpliced(pickedNode, 1));
  pickedNode = -1;
  skChanged();
  renderToolBody();
}

/** A double click on the line puts a node there. */
function addNodeAt(x, y) {
  const ref = nodedRef();
  if (!ref) return false;
  const nodes = nodesOf(ref);
  const ring = ref.list === 'land' ? [...nodes, nodes[0]] : nodes;
  const gaps = ring.slice(1).map((next, k) => distToPolyline(x, y, [ring[k], next]));
  const nearest = gaps.indexOf(Math.min(...gaps));
  if (gaps[nearest] * cam.zoom > NODE_REACH * 2.5 || !mayChangeElements([ref])) return false;
  skPush();
  setNodes(ref, nodes.toSpliced(nearest + 1, 0, [x, y]));
  pickedNode = nearest + 1;
  skChanged();
  renderToolBody();
  return true;
}

/** @returns {string} why the line cannot be cut at the selected node; empty when it can */
function splitBlock() {
  const ref = nodedRef();
  if (!ref) return 'Выберите одну линию';
  if (ref.list === 'land') return 'Контур суши замкнут: его не разрезают';
  const isInner = pickedNode > 0 && pickedNode < nodesOf(ref).length - 1;
  return isInner ? '' : 'Выберите точку внутри линии';
}
function splitSketchLine() {
  const ref = nodedRef();
  if (splitBlock() || !mayChangeElements([ref])) return;
  const nodes = nodesOf(ref);
  skPush();
  const rest = withoutFields(ref.element, 'links', 'worldShape', 'isLinkOff');
  const other = {...structuredClone(rest), id: newStructureId(), label: ''};
  setNodes(ref, nodes.slice(0, pickedNode + 1));
  setNodes({list: 'lines', element: other}, nodes.slice(pickedNode));
  sketch.lines.splice(sketch.lines.indexOf(ref.element) + 1, 0, other);
  pickedNode = -1;
  skChanged();
  renderToolBody();
}

/** Esc: the curve goes first, then the node, then the selection. */
function releaseSketch() {
  skStroke = null;
  skDrag = null;
  if (skCurve) skCurve = null;
  else if (pickedNode >= 0) pickedNode = -1;
  else {
    skSel = -1;
    skPicks = [];
    worldLinkPreview = null;
  }
  renderToolBody();
}

/** Ends a curve, or puts a node on the line under the pointer. @returns {boolean} */
function doubleClickSketch(e) {
  if (tool === 'sk_curve' && skCurve) {
    const [before, last] = skCurve.pts.slice(-2);
    // the second press of the double click has put a point next to the first one
    if (last && Math.hypot(last[0] - before[0], last[1] - before[1]) * cam.zoom < 8)
      skCurve.pts.pop();
    return finishSketchCurve();
  }
  if (tool !== 'sk_select') return false;
  const {left, top} = cv.getBoundingClientRect();
  return addNodeAt(...toMap(e.clientX - left, e.clientY - top));
}

const SKETCH_TOOL_NOTES = {
  sk_select:
    'Перетаскивание двигает выбранное. У одной линии видны точки: тяните их, чтобы изменить форму.',
  sk_curve:
    'Ставьте точки щелчками: линия пройдёт через них плавно. Начатая линия подождёт, если уйти на карту.',
  sk_rect:
    'Протяните от угла до угла. Потом прямоугольник можно править по точкам инструментом «Выбор».',
  sk_ellipse: 'Протяните от края до края. Эллипс станет сушей или вырежет воду.',
  sk_note: 'Заметки видны только на эскизе. Генератор их не читает, в игру они не попадают.',
  sk_rub:
    'Стирает часть хребта, реки, дороги, долины или ущелья. Линия распадётся на куски. Сушу убирайте инструментом «Вода».',
  sk_smooth: 'Сглаживает изломы линий и берегов. Концы линий остаются на месте.',
  sk_pick:
    'Вид, ширина и высота образца станут настройками инструмента, который рисует такой же элемент.',
};
