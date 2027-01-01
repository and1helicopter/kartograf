/* ================= Analysis: pictures of the map that show one property of the ground ================= */
// Each picture is made of data that the project already has, on a grid of at most ANALYSIS_SIDE cells, and is put over
// a grey relief. The same picture serves the 2D map, the ground of the 3D view and the overlays. Nothing here is saved.
const ANALYSIS_SIDE = 1024;
const ANALYSIS_PAUSE = 250; // ms after an edit before a picture is made again
const NO_CLASS = 255; // water, or a place that the picture says nothing about
const BARE_ROCK_SLOPE = 35; // degrees: the export puts rock on the ground that is steeper

/**
 * @typedef {{name: string, color: string}} AnalysisClass
 * @typedef {object} Analysis
 * @property {string} id also the way of the 2D map that shows it, see MODES_2D
 * @property {string} name
 * @property {string} icon in RIBBON_ICONS
 * @property {string} desc what it shows
 * @property {string} [words] for the search
 * @property {string} unit what the classes are measured in; empty for kinds
 * @property {string} note what has no colour, or how the value is known
 * @property {() => AnalysisClass[]} classes
 * @property {(side: number) => ((i: number, k: number) => number)} [classify] the class of a cell of the map `i`, which
 *   is the sample `k` of a grid of `side`; without it the picture is made of lines
 * @property {() => string} [key] what it depends on besides the ground and the climate
 * @property {() => {label: string, value: string}[]} [facts] lines under the key
 * @property {() => string} [block] why it cannot be shown now
 */

/** @param {[number, string, string][]} steps the upper border, the name and the colour of each class */
function stepsOf(steps) {
  const borders = steps.map(([border]) => border);
  return {
    classes: () => steps.map(([, name, color]) => ({name, color})),
    classOf(value) {
      const k = borders.findIndex((border) => value < border);
      return k < 0 ? borders.length - 1 : k;
    },
  };
}

const SLOPE_STEPS = stepsOf([
  [3, 'до 3°', '#f3ead2'],
  [6, '3–6°', '#ecd59c'],
  [12, '6–12°', '#e2b064'],
  [20, '12–20°', '#cf7f3c'],
  [35, '20–35°', '#a34a26'],
  [Infinity, 'круче 35°', '#5c1f1a'],
]);
const RAIN_STEPS = stepsOf([
  [250, 'до 250', '#f1e3b6'],
  [500, '250–500', '#d3dca0'],
  [1000, '500–1000', '#94c79a'],
  [1500, '1000–1500', '#4fa6a8'],
  [2200, '1500–2200', '#2b75a3'],
  [Infinity, 'больше 2200', '#1f4480'],
]);
const WARMTH_STEPS = stepsOf([
  [-10, 'ниже −10', '#31569c'],
  [0, '−10…0', '#82aede'],
  [8, '0…8', '#d6e6ee'],
  [16, '8…16', '#f5e3ad'],
  [24, '16…24', '#eea657'],
  [Infinity, 'выше 24', '#bf452d'],
]);
const WETNESS_STEPS = stepsOf([
  [0.05, 'сухо', '#efbd5a'],
  [0.12, 'свежо', '#d8d79a'],
  [0.3, 'влажно', '#7cc7bd'],
  [Infinity, 'сыро', '#1f86ad'],
]);
const BUILDING_STEPS = stepsOf([
  [6, 'до 6°: ставить можно', '#2fbf4a'],
  [12, '6–12°: нужны террасы', '#e8c22a'],
  [Infinity, 'круче 12°: неудобно', '#b8a9a0'],
]);
const DEPTH_STEPS = stepsOf([
  [60, 'до 60', '#ffd98c'],
  [150, '60–150', '#f2a04d'],
  [400, '150–400', '#c4543a'],
  [Infinity, 'глубже 400', '#6c2450'],
]);

const groundMaterialClasses = () => [
  ...BIOMES.slice(1).map(({id, name}) => ({name, color: STYLE.palette[id]})),
  {name: 'Скала', color: STYLE.palette.rock},
];
const signedMetres = (height) => String(Math.round(height)).replace('-', '−');

/** @type {Analysis[]} */
const ANALYSES = [
  {
    id: 'slope',
    name: 'Уклоны',
    icon: 'lookSlope',
    desc: 'Насколько крута земля, в градусах.',
    words: 'крутизна склон наклон',
    unit: 'градусы',
    note: 'Без цвета — вода',
    classes: SLOPE_STEPS.classes,
    classify: (side) => {
      const slopeAt = slopeSampler(side);
      return (i) => SLOPE_STEPS.classOf(slopeAt(i));
    },
  },
  {
    id: 'moisture',
    name: 'Влажность',
    icon: 'climate',
    desc: 'Сколько осадков даёт климат карты или биом, выбранный кистью.',
    words: 'осадки дождь климат',
    unit: 'мм осадков в год',
    note: 'Оценка по климату и биому. Без цвета — вода',
    classes: RAIN_STEPS.classes,
    classify: () => (i) => RAIN_STEPS.classOf(climateAt(i)[2]),
  },
  {
    id: 'warmth',
    name: 'Температура',
    icon: 'lookWarmth',
    desc: 'Средняя температура года по широте, высоте и биому.',
    words: 'тепло холод климат градусы',
    unit: 'средняя за год, °C',
    note: 'Оценка по климату и биому. Без цвета — вода',
    classes: WARMTH_STEPS.classes,
    classify: () => (i) => WARMTH_STEPS.classOf(climateAt(i)[0]),
  },
  {
    id: 'hydrology',
    name: 'Гидрология',
    icon: 'groundWater',
    desc: 'Куда стекает вода и где почва сырая: стоки, склоны, берега рек и озёр.',
    words: 'сток вода сырость почва река',
    unit: 'относительная влажность почвы',
    note: 'Считается по стоку и берегам, без единиц измерения. Без цвета — вода',
    classes: WETNESS_STEPS.classes,
    classify: (side) => {
      const wetness = soilWetness(side);
      return (i, k) => WETNESS_STEPS.classOf(wetness[k] / 255);
    },
    key: () => `${rivers.length}:${lakes.length}`,
  },
  {
    id: 'building',
    name: 'Строительство',
    icon: 'plot',
    desc: 'Где уклон позволяет ставить дома, поля и города.',
    words: 'ровные места застройка уклон площадка',
    unit: 'уклон',
    note: 'Учтён только уклон. Без цвета — вода',
    classes: BUILDING_STEPS.classes,
    classify: (side) => {
      const slopeAt = slopeSampler(side);
      return (i) => BUILDING_STEPS.classOf(slopeAt(i));
    },
  },
  {
    id: 'underground',
    name: 'Подземный мир',
    icon: 'caves',
    desc: 'Пещеры и туннели: чем темнее, тем глубже под землёй.',
    words: 'пещеры туннели глубина',
    unit: 'метров под землёй',
    note: '',
    classes: DEPTH_STEPS.classes,
    block: () => (active.caves?.length ? '' : 'На этой карте нет пещер и туннелей'),
  },
  {
    id: 'ground',
    name: 'Материалы',
    icon: 'materials',
    desc: 'Чем покрыта земля: материал каждого биома и скала на крутых склонах.',
    words: 'почва текстура скала биом покрытие',
    unit: '',
    note: 'Круче 35° — скала. Цвета взяты из стиля карты. Без цвета — вода',
    classes: groundMaterialClasses,
    classify: (side) => {
      const slopeAt = slopeSampler(side);
      return (i) => (slopeAt(i) > BARE_ROCK_SLOPE ? BIOMES.length : groundBiome(i)) - 1;
    },
    key: () => Object.values(STYLE.palette).join(),
  },
  {
    id: 'technical',
    name: 'Технический',
    icon: 'gridFormat',
    desc: 'Сетка карты: размер клетки, границы высот, где биом задан вручную.',
    words: 'клетка точность разрешение сетка данные',
    unit: '',
    note: 'При сильном приближении видны границы клеток',
    classes: () => [
      {name: 'биом по климату', color: '#b9c3c9'},
      {name: 'биом задан вручную', color: '#8f7fd0'},
    ],
    classify: () => (i) => (biome[i] ? 1 : 0),
    facts: technicalFacts,
  },
];
/** Asked for in the approved list, but the project has nothing that it could be made of. */
const GEOLOGY = {
  id: 'geology',
  name: 'Геология',
  icon: 'rock',
  desc: 'Породы и пласты под землёй.',
  reason: 'В проекте нет данных о породах и пластах, поэтому показывать нечего',
};
const ANALYSIS_BY_ID = new Map(ANALYSES.map((analysis) => [analysis.id, analysis]));
const analysisById = (id) => ANALYSIS_BY_ID.get(id);
const isAnalysis = (id) => ANALYSIS_BY_ID.has(id);

/** @returns {(i: number) => number} the slope at a cell in degrees, measured across one sample of the picture */
function slopeSampler(side) {
  const step = Math.max(1, Math.round(N / side));
  const metres = mppNow();
  return (i) => {
    const x = i % N;
    const row = i - x;
    const y = row / N;
    const [west, east] = [Math.max(0, x - step), Math.min(N - 1, x + step)];
    const [north, south] = [Math.max(0, y - step), Math.min(N - 1, y + step)];
    const across = (elev[row + east] - elev[row + west]) / ((east - west) * metres);
    const along = (elev[south * N + x] - elev[north * N + x]) / ((south - north) * metres);
    return (Math.atan(Math.hypot(across, along)) * 180) / Math.PI;
  };
}

function technicalFacts() {
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < elev.length; i++) {
    if (elev[i] < low) low = elev[i];
    if (elev[i] > high) high = elev[i];
  }
  return [
    {label: 'Клетка', value: fmtLen(mppNow())},
    {label: 'Клеток', value: `${N} × ${N}`},
    {label: 'Высоты, м', value: `${signedMetres(low)}…${signedMetres(high)}`},
  ];
}

/* ---------- making a picture ---------- */

/**
 * @typedef {{canvas: HTMLCanvasElement, key: string, doc: object, size: number, seen: Set<number>,
 *   facts: {label: string, value: string}[]}} AnalysisPicture
 *   `seen`: the numbers of the classes that the map has
 */
/** @type {Map<string, AnalysisPicture>} */
const madeAnalyses = {pictures: new Map()}; // other ones while an earlier map is drawn
const staleAnalyses = new Set(); // shown as they were until the pause after the last edit is over
let analysisTimer = 0;
let analysesMade = 0; // pictures made of these compare it

const analysisKey = ({key}) =>
  [editVer, N, meta.km, meta.latN, meta.latS, key ? key() : ''].join(':');

/** @returns {Uint8Array} the class of each sample */
function analysisClasses({classify}, side) {
  const classOf = classify(side);
  const classes = new Uint8Array(side * side);
  const step = N / side;
  for (let y = 0; y < side; y++) {
    const row = Math.floor((y + 0.5) * step) * N;
    for (let x = 0; x < side; x++) {
      const i = row + Math.floor((x + 0.5) * step);
      const k = y * side + x;
      const isWater = elev[i] < seaLevel() || (lakeLvl && lakeLvl[i] > elev[i]);
      classes[k] = isWater ? NO_CLASS : classOf(i, k);
    }
  }
  return classes;
}

/** @param {Analysis} analysis @returns {{canvas: HTMLCanvasElement, seen: Set<number>}} */
function paintClasses(analysis, side) {
  const classes = analysisClasses(analysis, side);
  const colours = analysis.classes().map(({color}) => hex(color));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const image = new ImageData(side, side);
  const seen = new Set();
  for (let k = 0; k < classes.length; k++) {
    if (classes[k] === NO_CLASS) continue;
    seen.add(classes[k]);
    const [r, g, b] = colours[classes[k]];
    image.data[4 * k] = r;
    image.data[4 * k + 1] = g;
    image.data[4 * k + 2] = b;
    image.data[4 * k + 3] = 255;
  }
  canvas.getContext('2d').putImageData(image, 0, 0);
  return {canvas, seen};
}

function makeAnalysis(analysis) {
  const painted = paintClasses(analysis, Math.min(N, ANALYSIS_SIDE));
  const facts = analysis.facts?.() || [];
  const picture = {...painted, facts, key: analysisKey(analysis), doc: active, size: N};
  madeAnalyses.pictures.set(analysis.id, picture);
  staleAnalyses.delete(analysis.id);
  analysesMade++;
  return picture;
}

/** The picture of the open map. After an edit the earlier one stays for a moment: a brush must not wait for it. */
function analysisPicture(id) {
  const analysis = analysisById(id);
  const kept = madeAnalyses.pictures.get(id);
  if (kept?.key === analysisKey(analysis) && kept.doc === active) return kept;
  if (!kept || kept.doc !== active || kept.size !== N) return makeAnalysis(analysis);
  staleAnalyses.add(id);
  analysisTimer ||= setTimeout(renewAnalyses, ANALYSIS_PAUSE);
  return kept;
}

function renewAnalyses() {
  analysisTimer = 0;
  if (stroke) {
    analysisTimer = setTimeout(renewAnalyses, ANALYSIS_PAUSE);
    return;
  }
  const ids = [...staleAnalyses];
  staleAnalyses.clear();
  for (const id of ids) makeAnalysis(analysisById(id));
  needsDraw = true;
  syncLookKeys();
  if (ids.some(isPaintedOnGround)) repaintGround3D();
}

/** Rivers and lakes have changed without a change of the ground. */
function dropWetness() {
  madeAnalyses.pictures.delete('hydrology');
}

/* ---------- putting it on a canvas ---------- */

/**
 * @param {CanvasRenderingContext2D} context
 * @param {string} id
 * @param {{x: number, y: number, size: number}} place of the whole map on the canvas
 */
function putAnalysis(context, id, {x, y, size}) {
  if (!analysisById(id).classify) {
    putCaveDepths(context, {x, y, size});
    return;
  }
  const {canvas} = analysisPicture(id);
  context.imageSmoothingEnabled = size < canvas.width * 2;
  context.drawImage(canvas, x, y, size, size);
  if (id === 'technical') putCells(context, {x, y, size});
}

const LEAST_CELL = 7; // px: smaller cells would be one grey field
function putCells(context, {x, y, size}) {
  const cell = size / N;
  if (cell < LEAST_CELL) return;
  const {width, height} = context.canvas;
  const edge = (from, k) => from + k * cell;
  const [firstX, lastX] = [Math.max(0, Math.floor(-x / cell)), Math.min(N, (width - x) / cell)];
  const [firstY, lastY] = [Math.max(0, Math.floor(-y / cell)), Math.min(N, (height - y) / cell)];
  context.beginPath();
  for (let k = firstX; k <= lastX; k++) {
    context.moveTo(edge(x, k), Math.max(0, y));
    context.lineTo(edge(x, k), Math.min(height, y + size));
  }
  for (let k = firstY; k <= lastY; k++) {
    context.moveTo(Math.max(0, x), edge(y, k));
    context.lineTo(Math.min(width, x + size), edge(y, k));
  }
  context.strokeStyle = 'rgba(30,40,60,.35)';
  context.lineWidth = 1;
  context.stroke();
}

/** Passages coloured by their depth, at least wide enough to be seen. */
function putCaveDepths(context, {x, y, size}) {
  const colours = DEPTH_STEPS.classes().map(({color}) => color);
  const colourOf = (depth) => colours[DEPTH_STEPS.classOf(depth)];
  const place = (point) => [x + (point.x / 1000) * size, y + (point.y / 1000) * size];
  const pixel = size / (meta.km * 1000);
  context.save();
  context.setLineDash([]);
  context.lineCap = 'round';
  for (const {points, radius} of active.caves || []) {
    const stationWidth = (k) => Math.max(5, (points[k].radius || radius) * 2 * pixel);
    for (const [extra, isEdge] of [
      [3, true],
      [0, false],
    ])
      points.forEach((point, k) => {
        const depth = k ? (point.depth + points[k - 1].depth) / 2 : point.depth;
        context.beginPath();
        context.moveTo(...place(points[Math.max(0, k - 1)]));
        context.lineTo(...place(point));
        context.lineWidth = Math.max(stationWidth(k), stationWidth(Math.max(0, k - 1))) + extra;
        context.strokeStyle = isEdge ? '#2b1a17' : colourOf(depth);
        context.stroke();
      });
  }
  context.restore();
}

/** A grey relief on which the colours of an analysis keep their meaning. Same arguments as `recolor`. */
function recolorPlain(x0, y0, x1, y1, d, lakesNow) {
  const metres = mppNow();
  const steepness = metres > 20 ? 2.6 : metres > 4 ? 1.6 : 1.1;
  for (let y = y0; y < y1; y++) {
    const [north, south] = [Math.max(0, y - 1) * N, Math.min(N - 1, y + 1) * N];
    for (let x = x0; x < x1; x++) {
      const i = y * N + x;
      const east = elev[y * N + Math.min(N - 1, x + 1)];
      const west = elev[y * N + Math.max(0, x - 1)];
      const gx = ((west - east) / (2 * metres)) * steepness;
      const gy = ((elev[north + x] - elev[south + x]) / (2 * metres)) * steepness;
      const light = (-0.5 * gx - 0.5 * gy + 0.7071) / Math.sqrt(gx * gx + gy * gy + 1) / 0.7071;
      const shade = clamp(0.5 + 0.5 * light, 0.45, 1.08);
      const isWater = elev[i] < seaLevel() || (lakesNow && lakesNow[i] > elev[i]);
      const o = i * 4;
      d[o] = isWater ? 158 : 236 * shade;
      d[o + 1] = isWater ? 178 : 236 * shade;
      d[o + 2] = isWater ? 194 : 234 * shade;
      d[o + 3] = 255;
    }
  }
}

/** The colours of the analysis over the grey relief, as the 2D map and the overview show it. */
function putBaseAnalysis(context, id, place) {
  if (!isAnalysis(id) || inSketch()) return;
  context.save();
  context.globalCompositeOperation = analysisById(id).classify ? 'multiply' : 'source-over';
  putAnalysis(context, id, place);
  context.restore();
}
