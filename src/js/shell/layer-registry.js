/* ================= Layers: what they are, and which of them each view shows ================= */
// Everything that can be hidden asks `isLayerShown(id, view)`; nothing else decides about it. The answer has one order:
// the person's own choice, then an isolation, then what the work in hand needs to see. Only the first of them is ever
// written into `own`, so the other two leave no trace. None of it is an edit of the map.

/**
 * @typedef {'map'|'scene'} ViewId
 * @typedef {object} Layer
 * @property {string} id the id of the switch it had from the beginning: saved views refer to it
 * @property {string} name
 * @property {string} icon in RIBBON_ICONS
 * @property {'content'|'sizes'|'check'} group of the list
 * @property {ViewId[]} views that can show it
 * @property {boolean} isOnFirst whether a new layer list starts with it
 * @property {boolean} isSystem it belongs to the editor and not to the person
 * @property {boolean} [isAid] a way of looking and not a part of the map: isolation leaves it alone and nobody misses it
 * @property {string} [sceneSwitch] the id it has in the 3D view when that differs
 * @property {string} [sceneName]
 * @property {string[]} [lists] of the document that it shows
 * @property {boolean} [canDim] the 2D map can draw it pale
 * @property {string} [note] what is worth knowing about it
 */

const BOTH_VIEWS = ['map', 'scene'];
/** @type {Layer[]} in the order of the list */
const LAYERS = [
  {
    id: 'showStruct',
    name: 'Значки объектов',
    icon: 'poi',
    views: BOTH_VIEWS,
    lists: ['pois'],
    canDim: true,
    note: 'Города, замки, порты и другие постройки',
  },
  {
    id: 'natureOn',
    name: 'Природные места',
    icon: 'mark_peak',
    views: BOTH_VIEWS,
    lists: ['pois'],
    canDim: true,
    note: 'Вершины, оазисы, пещеры и другие места природы',
  },
  {
    id: 'townsOn',
    name: 'Застройка',
    icon: 'town',
    views: BOTH_VIEWS,
    lists: ['towns'],
    canDim: true,
    note: 'Дома, улицы, стены и мосты поселений',
  },
  {
    id: 'roadsOn',
    name: 'Дороги',
    icon: 'road',
    views: BOTH_VIEWS,
    lists: ['roads'],
    canDim: true,
  },
  {
    id: 'plotsOn',
    name: 'Участки',
    icon: 'plot',
    views: BOTH_VIEWS,
    lists: ['plots'],
    canDim: true,
  },
  {
    id: 'waterOn',
    name: 'Реки и озёра',
    icon: 'river',
    views: BOTH_VIEWS,
    lists: ['rivers', 'lakes'],
    sceneSwitch: 'v3Water',
    sceneName: 'Море, реки и озёра',
  },
  {
    id: 'zonesOn',
    name: 'Области',
    icon: 'zone',
    views: ['map'],
    lists: ['zones'],
    canDim: true,
  },
  {
    id: 'vegOn',
    name: 'Зоны растительности',
    icon: 'veg',
    views: ['map'],
    lists: ['vegZones'],
    canDim: true,
    note: 'Контуры зон. Деревья и трава в 3D от этого слоя не зависят',
  },
  {
    id: 'cliffsOn',
    name: 'Обрывы',
    icon: 'cliff',
    views: BOTH_VIEWS,
    lists: ['cliffs'],
    canDim: true,
    note: 'Линии обрывов. Форма рельефа не меняется',
  },
  {
    id: 'canyonsOn',
    name: 'Каньоны',
    icon: 'canyon',
    views: ['map'],
    lists: ['canyons'],
    canDim: true,
    note: 'Осевые линии. Видны, когда в руках «Каньон» или «Удалить» либо каньон выделен',
  },
  {id: 'regionsOn', name: 'Рамки регионов', icon: 'region', views: ['map'], canDim: true},
  {id: 'pathsOn', name: 'Пещеры и туннели', icon: 'caves', views: ['map'], canDim: true},
  {
    id: 'xray',
    name: 'Туннели сквозь рельеф',
    icon: 'cutaway',
    views: ['scene'],
    isAid: true,
  },
  {
    id: 'namesOn',
    name: 'Названия',
    icon: 'mark_text',
    views: BOTH_VIEWS,
    lists: ['pois'],
    sceneSwitch: 'v3Labels',
    sceneName: 'Подписи объектов',
  },
  {
    id: 'dpOn',
    name: 'Детально',
    icon: 'mapCheck',
    views: ['map'],
    isAid: true,
    note: 'При сильном приближении показывать рельеф в высоком разрешении: мелкие формы и эрозию, как в экспорте тайлами',
  },
  {
    id: 'skOverlay',
    name: 'Эскиз поверх карты',
    icon: 'sketch',
    views: ['map'],
    isOnFirst: false,
  },
  {
    id: 'overlayOn',
    name: 'Схема поверх карты',
    icon: 'signs',
    views: ['map'],
    isOnFirst: false,
  },
  {
    id: 'ctOn',
    name: 'Горизонтали',
    icon: 'viewHeight',
    group: 'sizes',
    views: ['map'],
    isOnFirst: false,
    note: 'Линии равных высот',
  },
  {
    id: 'gridOn',
    name: 'Координатная сетка',
    icon: 'gridFormat',
    group: 'sizes',
    views: BOTH_VIEWS,
    sceneSwitch: 'v3Grid',
    isOnFirst: false,
    note: 'Оси и линии координат (Shift+G). Формат — в настройках',
  },
  {
    id: 'flatOn',
    name: 'Ровные места',
    icon: 'plot',
    group: 'check',
    views: ['map'],
    isOnFirst: false,
    note: 'Где можно ставить сёла, поля и города: зелёным — уклон до 6°, жёлтым — 6–12° (строить на террасах)',
  },
  {
    id: 'wetOn',
    name: 'Влажность почвы',
    icon: 'groundWater',
    group: 'check',
    views: ['map'],
    isOnFirst: false,
    note: 'Золотистый — сухо, бирюзовый — влажно',
  },
].map((layer) => ({group: 'content', isOnFirst: true, isSystem: true, ...layer}));

const LAYER_BY_ID = new Map(LAYERS.map((layer) => [layer.id, layer]));
const layerById = (id) => LAYER_BY_ID.get(id);
const layersOf = (viewId) => LAYERS.filter(({views}) => views.includes(viewId));
const canShowLayer = (id, viewId) => !!layerById(id)?.views.includes(viewId);
/** The id of the switch of a layer in one of the views. */
const layerSwitchId = ({id, views, sceneSwitch}, viewId) =>
  viewId === 'scene' && views.length > 1 ? sceneSwitch || `${id}3D` : id;
const layerName = ({name, sceneName}, viewId) => (viewId === 'scene' && sceneName) || name;
/** The view whose layers a workspace uses: the caves are looked at in the 3D view, everything else in the 2D map. */
const layerView = (id = space) => (id === 'scene' || id === 'caves' ? 'scene' : 'map');

/** The layer that shows an object of a list. */
function layerOfRecord(list, record) {
  if (list !== 'pois') return LAYERS.find(({lists}) => lists?.includes(list))?.id || '';
  if (record.type === 'label') return 'namesOn';
  return isStructPoi(record) ? 'showStruct' : 'natureOn';
}

/* ---------- the state ---------- */

/**
 * @typedef {object} LayerSight what one view shows. It is kept under the id of the view and not under the active one, so
 *   it needs no parking and a change of the focus cannot mix the two
 * @property {Object<string, boolean>} own what the person has chosen
 * @property {Set<string>[]} isolations the sets of layers left alone, the inner one last
 * @property {Reveal[]} reveals what a piece of work has uncovered for itself; see layer-reveal.js
 * @property {Set<string>} dimmed
 */

/** Settings of the browser from before the layer list: they go on, and `keepBrowserLayers` writes them. */
const browserLayers = () => ({
  map: {ctOn: !!CT.on, dpOn: CT.detail !== false, flatOn: !!CT.flat, gridOn: mapGrid.on},
  scene: {gridOn: mapGrid.onScene},
});

/** @returns {LayerSight} */
function newLayerSight(viewId) {
  const first = Object.fromEntries(layersOf(viewId).map(({id, isOnFirst}) => [id, isOnFirst]));
  return {
    own: {...first, ...browserLayers()[viewId]},
    isolations: [],
    reveals: [],
    dimmed: new Set(),
  };
}
const layerSights = {map: newLayerSight('map'), scene: newLayerSight('scene')};
/** «Связать показ 2D и 3D»; `apart`: the layers that stay on their own. */
const layerLink = {isOn: false, apart: new Set()};
const isLayerLinked = (id) =>
  layerLink.isOn && layerById(id).views.length > 1 && !layerLink.apart.has(id);

let hasFixedLayers = false;
/** Runs a synchronous job as if every layer were as at the beginning: a picture for a file is not the screen. */
function withFixedLayers(work) {
  hasFixedLayers = true;
  try {
    return work();
  } finally {
    hasFixedLayers = false;
  }
}

/** What the person has chosen, isolation included: the state of the eye in the list. */
function isLayerChosen(id, viewId) {
  const {own, isolations} = layerSights[viewId];
  const alone = layerById(id).isAid ? null : isolations.at(-1);
  return alone ? alone.has(id) : own[id];
}

/**
 * The one question about visibility.
 * @param {string} id
 * @param {ViewId} viewId
 */
function isLayerShown(id, viewId) {
  if (!canShowLayer(id, viewId)) return false;
  if (hasFixedLayers) return layerById(id).isOnFirst;
  return isLayerChosen(id, viewId) || isLayerRevealed(id, viewId);
}

/**
 * Whether objects are on the picture of a view, as far as their layers go. Made for one pass over them: each layer is
 * asked once.
 * @param {ViewId} viewId
 * @returns {(list: string, record: object) => boolean}
 */
function recordSight(viewId) {
  const known = {};
  return (list, record) => {
    const id = layerOfRecord(list, record);
    return (known[id] ??= isLayerShown(id, viewId));
  };
}

/** How strongly the 2D map draws a layer. */
const DIM_ALPHA = 0.35;
const layerAlpha = (id) => (!hasFixedLayers && layerSights.map.dimmed.has(id) ? DIM_ALPHA : 1);

/* ---------- changing it ---------- */

/** Every change of the state goes through here: the views, the list and the notes follow. */
function changeLayers(change) {
  change();
  layersChanged();
}

/** An own choice, made on purpose: it also holds in an isolation and after it, and a selection does not undo it. */
function chooseLayer(id, viewId, isShown) {
  const sight = layerSights[viewId];
  const {own, isolations} = sight;
  if (!isShown)
    sight.reveals = sight.reveals.filter((one) => one.id !== id || one.tool !== 'select');
  own[id] = isShown;
  for (const alone of isolations) alone[isShown ? 'add' : 'delete'](id);
}

/**
 * Shows or hides layers in a view, and in the other one as far as they are linked.
 * @param {string|string[]} ids
 * @param {ViewId} viewId
 * @param {boolean} isShown
 */
function setLayerShown(ids, viewId, isShown) {
  changeLayers(() => {
    for (const id of [ids].flat()) {
      if (canShowLayer(id, viewId)) chooseLayer(id, viewId, isShown);
      if (isLayerLinked(id)) chooseLayer(id, otherView(viewId), isShown);
    }
  });
}

/** The settings that belong to the browser and not to a project. */
function keepBrowserLayers() {
  const {map, scene} = layerSights;
  const grid = {on: map.own.gridOn, onScene: scene.own.gridOn};
  if (grid.on !== mapGrid.on || grid.onScene !== mapGrid.onScene) setMapGrid(grid);
  const lines = {on: map.own.ctOn, detail: map.own.dpOn, flat: map.own.flatOn};
  if (Object.keys(lines).every((key) => CT[key] === lines[key])) return;
  Object.assign(CT, lines);
  saveCT();
}

/* ---------- what follows a change ---------- */

const shownLayers = (viewId) =>
  new Set(
    layersOf(viewId)
      .map(({id}) => id)
      .filter((id) => isLayerShown(id, viewId)),
  );
/** What the pictures show now, to find the difference. */
const drawnLayers = {map: null, scene: null};

/** Brings the pictures in line with the state; does nothing when they are. */
function layersChanged() {
  if (!active) return; // the page is still starting
  dropSpentReveals();
  noteReveals();
  dropStaleChange();
  keepBrowserLayers();
  for (const viewId of BOTH_VIEWS) {
    const shown = shownLayers(viewId);
    const before = drawnLayers[viewId] || shown;
    drawnLayers[viewId] = shown;
    const changed = layersOf(viewId)
      .map(({id}) => id)
      .filter((id) => shown.has(id) !== before.has(id));
    if (!changed.length) continue;
    if (viewId === 'map') redrawMapLayers(changed);
    else redrawSceneLayers(changed);
  }
  needsDraw = true;
  followMarks3D();
  syncLayers();
  sessionLayersChanged();
}

function redrawMapLayers(changed) {
  if (changed.includes('waterOn')) repaintLakes();
  if (changed.includes('dpOn') || changed.includes('waterOn')) dropDetailPicture();
  if (changed.includes('gridOn')) refreshReadout();
  if (changed.includes('ctOn') || changed.includes('flatOn')) syncMapOpts();
}

/** These are painted into the picture on the ground, so it has to be made again. */
const GROUND_PAINTED = ['townsOn', 'roadsOn', 'plotsOn', 'cliffsOn'];
const STANDING_LAYERS = ['showStruct', 'natureOn', 'namesOn'];

function redrawSceneLayers(changed) {
  const has = (ids) => changed.some((id) => ids.includes(id));
  if (has(['gridOn'])) {
    refreshGrid3D();
    refreshReadout();
  }
  if (!T3) return;
  if (has(['waterOn'])) showWater3D();
  if (has(['xray'])) drawCaves3D();
  if (!isSceneShown()) return;
  if (has(GROUND_PAINTED)) build3D(true);
  else if (has(STANDING_LAYERS)) placePois3D();
}
