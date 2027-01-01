/* ================= «Хребет и долина линией»: a terrain operation along a line with control points ================= */
// The line lies in a layer of operations. Its points are parts of the side of the map, so a finer grid keeps them in
// place. Nothing in the ground is changed until «Применить навсегда».

const CREST_KINDS = {
  ridge: {op: 'ridgeLine', name: 'Хребет', heightName: 'Высота, м'},
  valley: {op: 'valleyLine', name: 'Долина', heightName: 'Глубина, м'},
};
/** @type {{op: string, layer: string}} the operation whose points are in work, and the layer that takes the next line */
const crestWork = {op: '', layer: ''};
const crestKindOf = (op) => Object.values(CREST_KINDS).find((kind) => kind.op === op);

/* ---------- a new line ---------- */

/** @param {string} kind of CREST_KINDS @param {string} [layerId] an open layer of operations */
function startCrest(kind, layerId = '') {
  brush.crestKind = kind;
  Object.assign(crestWork, {op: '', layer: layerId});
  runCommand('crest');
}
/** A layer of operations acts everywhere, a drawn one only where it has something: so the line needs the first. */
function layerForCrest() {
  const isGood = (layer) =>
    isOpsLayer(layer) && !layer.isLocked && opsOf(layer).length < MAX_LAYER_OPS;
  const wanted = terrainLayerById(crestWork.layer);
  return isGood(wanted) ? wanted : active.terrainLayers.filter(isGood).at(-1) || null;
}
function finishCrest() {
  const pts = cleanPts(draft.pts);
  if (pts.length < 2 || !mayChangeTerrain()) return; // the line stays in hand
  const ctrl = keyIndexesUpTo(pts, 1.5, MAX_LINE_POINTS).map((k) => pts[k]);
  const {op} = CREST_KINDS[brush.crestKind];
  const {crestHeight: h, crestWidth: w, crestFalloff: falloff} = brush;
  const settings = {
    ...{op, strength: 1, params: {...usualParams(op), falloff}},
    line: ctrl.map(([x, y]) => ({u: x / N, v: y / N, h, w})),
  };
  const layer = layerForCrest();
  const id = layer
    ? addLayerOps(layer.id, [settings])
    : opsOf(terrainLayerById(addOpsLayer([settings])) || {})[0]?.id;
  if (!id) return;
  draft = null;
  Object.assign(crestWork, {op: id, layer: layerOfOp(id).id});
  Object.assign(lineWork, {key: id, chosen: -1});
  renderTerrainSoon();
  renderToolBody();
  syncLineActions();
  needsDraw = true;
}

/* ---------- its points ---------- */

/** @returns {?PointLine} */
function crestPointLine() {
  const op = opById(crestWork.op);
  if (!op?.line) return null;
  return {
    key: op.id,
    points: op.line.map(({u, v, h, w}) => ({x: u * N, y: v * N, h, w})),
    locked: [],
    mayChange: () => !!layerForOps(layerOfOp(op.id)?.id),
    put: (points) =>
      changeLayerOp(op.id, {line: points.map(({x, y, h, w}) => ({u: x / N, v: y / N, h, w}))}),
    fields: [
      {key: 'h', name: crestKindOf(op.op).heightName, least: 0, most: H_MAX},
      {key: 'w', name: 'Ширина влияния, м', least: 1, most: MAX_LINE_REACH},
    ],
  };
}
function editCrest(id) {
  if (!opById(id)?.line) return;
  Object.assign(crestWork, {op: id, layer: layerOfOp(id).id});
  runCommand('crest');
  const {line} = opById(id);
  frameFeature(
    line.map(({u, v}) => [u * N, v * N]),
    0.6,
  );
}

/* ---------- «Свойства» ---------- */

function crestRows(add) {
  const {heightName} = CREST_KINDS[brush.crestKind];
  const slider = (name, id, range, key, text) =>
    add(sliderRow(name, id, ...range, brush[key], text, (v) => (brush[key] = v)));
  slider(heightName.replace(', м', ''), 'crH', [5, 4000, 5], 'crestHeight', (v) => `${v} м`);
  slider('Ширина влияния', 'crW', [20, 30000, 20], 'crestWidth', fmtLen);
}
function crestPanel() {
  const kinds = Object.entries(CREST_KINDS).map(([kind, {name}]) => [kind, name]);
  const box = makeElement('div', 'stack');
  box.append(
    choiceRow('crestKind', 'Что поднять или прорезать', kinds, brush.crestKind, (kind) => {
      brush.crestKind = kind;
      renderToolBody();
    }),
    choiceRow(
      'crestFalloff',
      'Спад к краю',
      Object.entries(FALLOFFS),
      brush.crestFalloff,
      (way) => {
        brush.crestFalloff = way;
      },
    ),
    hintLine(
      'Проведите линию щелчками или с зажатой кнопкой; двойной щелчок или Enter — закончить. Она станет операцией в слое операций: высоты под ней не стираются.',
    ),
  );
  const line = crestPointLine();
  if (line) box.append(...linePointSection(line), crestButtons());
  const others = crestList();
  if (others.length)
    box.append(makeElement('b', 'panelLabel', 'Линии этой карты'), buttonRow(...others));
  return box;
}
function crestButtons() {
  const {op} = crestWork;
  return buttonRow(
    cardButton('crestOps', 'Настройки операции', () => {
      chosenOp = op;
      openStructure('terrainPane');
      chooseTerrainRow('height', layerOfOp(op).id);
    }),
    cardButton('crestApply', 'Применить навсегда', () => applyLayerOp(op), {
      blocked: applyOpBlock(op),
    }),
    cardButton('crestDrop', 'Удалить линию', () => {
      deleteLayerOp(op);
      renderToolBody();
    }),
  );
}
function crestList() {
  const ops = active.terrainLayers.flatMap(opsOf).filter(({line}) => line);
  return ops.map(({id, op}, k) =>
    cardButton(`crest-${k}`, `${crestKindOf(op).name} ${k + 1}`, () => editCrest(id), {
      isOn: id === crestWork.op,
    }),
  );
}

/** The line that is being drawn and the land that it will change. */
function drawCrestDraft(pts) {
  const path = smoothPath(pts);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  tracePoints(path, false);
  ctx.strokeStyle = brush.crestKind === 'ridge' ? 'rgba(150,78,28,.25)' : 'rgba(40,90,140,.25)';
  ctx.lineWidth = Math.max(4, (brush.crestWidth / mppNow()) * 2 * cam.zoom);
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = brush.crestKind === 'ridge' ? '#7a3f16' : '#20577f';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  drawVertices(pts);
}
