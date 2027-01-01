/* ================= Looks: what each view is coloured with, and the keys of the colours ================= */
// The 2D map keeps its choice in `mode2d`, the 3D view in `v3`. Both are ways of looking: no step of undo.

/**
 * @typedef {object} Picture one of the representations of the map
 * @property {string} id a way of the 2D map, NATURAL_PICTURE, or that of GEOLOGY
 * @property {string} name
 * @property {string} command its command, which can be pinned
 * @property {ViewId[]} views
 */
const LOOK_COMMAND = 'look:'; // the ids of the commands of the analyses
/** @type {Picture[]} in the order of the panel */
const PICTURES = [
  {id: 'map', name: 'Обычный', command: 'viewMap', views: BOTH_VIEWS},
  {id: NATURAL_PICTURE, name: 'Природный', command: `${LOOK_COMMAND}natural`, views: ['scene']},
  {id: 'relief', name: 'Рельеф', command: 'viewRelief', views: BOTH_VIEWS},
  {id: 'height', name: 'Высоты', command: 'viewHeight', views: BOTH_VIEWS},
  {id: 'biome', name: 'Биомы', command: 'viewBiome', views: BOTH_VIEWS},
  ...[...ANALYSES, GEOLOGY].map(({id, name}) => ({
    ...{id, name, command: LOOK_COMMAND + id, views: BOTH_VIEWS},
  })),
];
const pictureById = (id) => PICTURES.find((picture) => picture.id === id);

/** What a view is coloured with now. @param {ViewId} [viewId] */
const pictureOf = (viewId = layerView()) => (viewId === 'scene' ? scenePicture() : mode2d);

/** Colours the active view, and only that one. */
function choosePicture(id, viewId = layerView()) {
  if (viewId === 'scene') setScenePicture(id);
  else if (id !== NATURAL_PICTURE) setView(id);
}

/** @returns {?Block} why a picture cannot be shown now */
function pictureBlock(id) {
  if (id === GEOLOGY.id) return {reason: GEOLOGY.reason};
  const reason = analysisById(id)?.block?.();
  return reason ? {reason} : null;
}

addCommands([
  {
    id: 'analysis',
    group: 'display',
    name: 'Анализ',
    fullName: 'Анализ и наложения',
    words: 'картина окраска уклоны влажность температура гидрология строительство геология легенда',
    desc: 'Выбрать, чем раскрашен активный вид: биомы, уклоны, климат, вода, материалы и другое.',
    keepsPause: true,
    run: () => (isPanelShown('looks') ? closePanel('looks') : openPanel('looks')),
    isOn: () => isPanelShown('looks'),
    block: blockAwayFromHome,
  },
  {
    id: `${LOOK_COMMAND}natural`,
    name: 'Природный вид 3D',
    icon: 'nature',
    desc: 'Раскрасить 3D-вид как настоящую местность, со светом и тенями.',
    words: 'покраска анализ',
    keepsPause: true,
    run() {
      if (space !== 'scene') switchSpace('scene');
      if (space === 'scene') setScenePicture(NATURAL_PICTURE);
    },
    isOn: () => isHome() && isSceneShown() && v3.look === 'natural',
  },
  ...[...ANALYSES, GEOLOGY].map(({id, name, icon, desc, words = ''}) => ({
    ...{id: LOOK_COMMAND + id, name, icon, desc, words},
    keepsPause: true,
    run: () => choosePicture(id),
    isOn: () => isHome() && pictureOf() === id,
    block: () => blockAwayFromHome() || pictureBlock(id),
  })),
]);

/* ---------- the keys over the views ---------- */

/** @typedef {{title: string, unit?: string, rows?: AnalysisClass[], note?: string,
 *   facts?: {label: string, value: string}[]}} LookKey */

/** @returns {LookKey} the classes that the map has, each with its colour */
function analysisKeyOf(id, title) {
  const {unit, note, classes, classify} = analysisById(id);
  const {seen, facts} = classify ? analysisPicture(id) : {seen: null, facts: []};
  const rows = classes().filter((_, k) => !seen || seen.has(k));
  return {title, unit, note, rows, facts};
}

function biomeKey() {
  if (!bioIdx || bioIdx.length !== N * N) bioUpdate(0, 0, N, N);
  const seen = new Set();
  for (let i = 0; i < bioIdx.length; i += 3) seen.add(bioIdx[i]); // a third of the cells tells enough
  const rows = BIOMES.flatMap(({name, color}, k) => (k && seen.has(k) ? [{name, color}] : []));
  return {title: 'Биомы', rows, note: 'Бледнее — биом по климату, ярче — задан кистью'};
}

/** The scale of heights in 3D; the 2D map has its own one with a choice of colours. */
function heightKey() {
  const swatch = (height) => {
    const o = hypsoAt(height);
    return `rgb(${HB[o]} ${HB[o + 1]} ${HB[o + 2]})`;
  };
  const heights = [HR.top, HR.top * 0.5, HR.top * 0.15, 1, -HR.deep * 0.3, -HR.deep];
  const rows = heights.map((height) => ({name: signedMetres(height), color: swatch(height)}));
  return {title: 'Высоты', unit: 'метры над морем', rows};
}

/** @returns {LookKey[]} */
function lookKeysOf(viewId) {
  const id = pictureOf(viewId);
  const keys = [];
  if (isAnalysis(id)) keys.push(analysisKeyOf(id, analysisById(id).name));
  if (id === 'biome') keys.push(biomeKey());
  if (id === 'height' && viewId === 'scene') keys.push(heightKey());
  return [
    ...keys,
    ...shownOverlays(viewId)
      .filter(({analysis}) => analysis !== id)
      .map(({name, analysis}) => analysisKeyOf(analysis, name))
      .reverse(), // the upper overlay first
  ];
}

/** @type {Map<string, boolean>} by title: whether the person has opened or folded a key, for the session */
const keyFolds = new Map();
const WIDE_VIEW = 900; // px: in a smaller one only the upper key is open at first

/** @param {LookKey} key @param {number} k its place, the upper one first @param {boolean} isWide */
function lookKeyBox({title, unit = '', rows = [], note = '', facts = []}, k, isWide) {
  const box = document.createElement('details');
  box.className = 'lookkey';
  box.open = keyFolds.get(title) ?? (k === 0 || (isWide && k === 1));
  const name = document.createElement('summary');
  name.onclick = () => keyFolds.set(title, !box.open);
  name.append(title);
  box.append(name);
  const addLine = (className, ...parts) => {
    const line = document.createElement('p');
    line.className = className;
    for (const text of parts)
      line.append(Object.assign(document.createElement('span'), {textContent: text}));
    box.append(line);
  };
  if (unit) addLine('keyunit', unit);
  const list = document.createElement('ul');
  for (const {name: text, color} of rows) {
    const row = document.createElement('li');
    const swatch = document.createElement('i');
    swatch.style.background = color;
    const label = document.createElement('span');
    label.textContent = text;
    row.append(swatch, label);
    list.append(row);
  }
  box.append(list);
  for (const {label, value} of facts) addLine('keyfact', label, value);
  if (note) addLine('keynote', note);
  return box;
}

const KEY_BOXES = {map: $('mapKeys'), scene: $('sceneKeys')};
function syncLookKeys() {
  if (!active) return;
  for (const viewId of BOTH_VIEWS) {
    const isOpen = isHome() && (viewId === 'map' ? isFlatShown() : isSceneShown() && !WALK.isOn);
    const keys = isOpen ? lookKeysOf(viewId) : [];
    const box = KEY_BOXES[viewId];
    const shown = JSON.stringify(keys);
    setHidden(box, !keys.length);
    if (box.dataset.shown === shown) continue;
    box.dataset.shown = shown;
    const isWide = box.parentElement.clientWidth > WIDE_VIEW;
    box.replaceChildren(...keys.map((key, k) => lookKeyBox(key, k, isWide)));
  }
}

/** Everything that shows the choice follows it. */
function syncLooks() {
  syncLookKeys();
  syncLookSelect();
  syncLooksPanel();
}
