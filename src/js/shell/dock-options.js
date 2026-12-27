/* ================= What the dock shows for each tool ================= */
// A tool declares its rows in renderToolBody (tools-ui.js); the ones named here go to the dock, all the others to the
// inspector, so a value never has two controls.
const DOCK_ROWS = {
  terrain: ['bSize', 'bStr'],
  raise: ['bSize', 'bStr'],
  smooth: ['bSize', 'bStr'],
  rough: ['bSize', 'bStr'],
  rock: ['bSize', 'bStr'],
  ridge: ['bSize', 'bStr'],
  flatten: ['bSize', 'bStr'],
  biome: ['bSize'],
  erode: ['bSize', 'bStr', 'eS'],
  terrace: ['bSize', 'bStr', 'tStep'],
  peak: ['pkH'],
  cliff: ['cH'],
  canyon: ['kD', 'kT'],
  river: ['rW', 'rMe'],
  road: ['dW'],
  lake: ['lkDepth'],
  town: ['townRadius'],
  veg: ['vgDen'],
  sk_ridge: ['skRW'],
  sk_valley: ['skVW'],
  sk_gorge: ['skGW'],
  sk_mark: ['skR'],
  sk_river: ['skRvW'],
};
// shorter than in the inspector: the dock names the tool already
const DOCK_LABELS = {pkH: 'Высота', vgDen: 'Деревьев на га'};
const isDockRow = (id) => !!DOCK_ROWS[tool]?.includes(id);

/** How a typed number becomes the value of a slider. A row without an entry shows its value as text only. */
const TYPED_ROWS = {
  bSize: (metres) => metres / mppNow(),
  ...Object.fromEntries(
    ['skRW', 'skVW', 'skGW', 'skR'].map((id) => [id, (metres) => metres / (N * mppNow())]),
  ),
  bStr: (percent) => percent / 100,
  ...Object.fromEntries(
    'eS tStep pkH cH kD kT rW dW lkDepth townRadius vgDen skRvW'
      .split(' ')
      .map((id) => [id, (value) => value]),
  ),
};

const DOCK_NOTES = {
  erase_nature: 'Щёлкните по реке, озеру, обрыву, зоне или природному месту — они исчезнут',
  erase_struct: 'Щёлкните по дороге, участку, зданию или объекту — они исчезнут',
  region: 'Протяните квадрат по карте мира — откроется его детальная карта',
  materials: 'Стиль и материалы земли — в настройках',
  runoff: 'Щёлкните по истоку реки',
  falls: 'Щёлкните по крутому спуску реки',
  sk_land: 'Обведите сушу одним движением',
  sk_sea: 'Обведите воду внутри суши',
  sk_road: 'Проведите дорогу между местами',
  sk_erase: 'Щёлкните по метке, линии или контуру',
  hand: 'Перетаскивайте лист',
};
const dockNote = () => DOCK_NOTES[tool === 'erase' ? `erase_${tab}` : tool] || '';

/** The main action of a tool that is not a stroke: it presses the button of the inspector. */
const DOCK_ACTIONS = {
  runoff: {label: 'Вся сеть рек', source: 'drainGenerate'},
  falls: {label: 'Найти водопады', source: 'findFalls'},
};

const dotOf = (colour) => `<i class="swatchdot" style="background:${colour}"></i>`;
const glyphOf = (type) =>
  type === 'text'
    ? '<i class="textglyph" aria-hidden="true">Аа</i>'
    : `<canvas width="18" height="18" data-glyph="${type}" aria-hidden="true"></canvas>`;

/** Draws the signs of objects into the canvases of a freshly written menu or button. */
function paintGlyphs(box) {
  for (const canvas of box.querySelectorAll('canvas[data-glyph]')) {
    const g = canvas.getContext('2d');
    poiGlyph(g, canvas.dataset.glyph, 9, 9, 5.5);
    g.lineWidth = 1.4;
    g.strokeStyle = g.fillStyle = cssVar('--ink');
    if (!NOFILL.has(canvas.dataset.glyph)) g.fill();
    g.stroke();
  }
}

const TOWN_LAYOUTS = {old: 'Старый город', grid: 'Регулярная', village: 'Деревня'};
const selectedMark = () => (skSel >= 0 ? sketch.marks[skSel] : null);

function chooseSketchMark(kind) {
  const mark = selectedMark();
  if (!mark) {
    skBrush.kind = kind;
    return;
  }
  skPush();
  mark.kind = kind;
  if (skIsArea(kind) && !mark.r) mark.r = +(skBrush.r * N).toFixed(1);
  skChanged();
}

function choosePeakPreset(key) {
  const preset = PEAK_PRESETS[key];
  brush.peakPreset = key;
  if (preset)
    Object.assign(brush, {
      peakForm: preset.form,
      peakH: preset.h,
      peakSteep: preset.steep,
      peakFaces: preset.faces,
      peakTwin: preset.twin,
      peakRough: preset.rough,
      peakWidth: 0,
    });
  peakHoverPlan = null;
}

/**
 * The target of a tool: what it paints, places or builds. `attribute` marks its buttons; an item has an id, a name,
 * a sign and a value.
 * @type {Record<string, {label: string, attribute: string, items: () => object[], current: () => any, choose: (id: any) => void}>}
 */
const DOCK_TARGETS = {
  terrain: {
    label: 'Тип местности',
    attribute: 'data-ter',
    items: () =>
      TERRAIN.map(({name, h}, id) => ({
        id,
        name,
        sign: dotOf(terrainSwatch(h)),
        value: `${h > 0 ? '+' : ''}${h} м`,
      })),
    current: () => brush.terrain,
    choose: (id) => (brush.terrain = +id),
  },
  biome: {
    label: 'Биом',
    attribute: 'data-bio',
    items: () =>
      BIOMES.map(({name, color, T, P}, id) => ({
        id,
        name,
        sign: dotOf(color),
        value: T === undefined ? '' : `${T}° · ${P} мм`,
      })),
    current: () => brush.biome,
    choose: (id) => (brush.biome = +id),
  },
  peak: {
    label: 'Образец вершины',
    attribute: 'data-peak',
    items: () => [
      ...Object.entries(PEAK_PRESETS).map(([id, {name, h}]) => ({id, name, value: `${h} м`})),
      {id: '', name: 'Своя', value: ''},
    ],
    current: () => brush.peakPreset || '',
    choose: choosePeakPreset,
  },
  poi: {
    label: 'Тип объекта',
    attribute: 'data-poi',
    items: () =>
      ['struct', 'nature'].flatMap((kind) =>
        POI_TYPES.filter((t) => NATURE_POI.has(t.id) === (kind === 'nature')).map((t) => ({
          id: t.id,
          name: t.name,
          sign: glyphOf(t.id),
          group: kind === 'nature' ? 'Природные места' : 'Постройки',
        })),
      ),
    current: () => curPoiType(),
    choose: (id) => {
      setTab(NATURE_POI.has(id) ? 'nature' : 'struct');
      brush.poiT[tab] = id;
    },
  },
  plot: {
    label: 'Тип участка',
    attribute: 'data-plot',
    items: () => PLOT_TYPES.map(({name, color}, id) => ({id, name, sign: dotOf(color)})),
    current: () => brush.plotType,
    choose: (id) => (brush.plotType = +id),
  },
  zone: {
    label: 'Тип зоны',
    attribute: 'data-zone',
    items: () =>
      ZONE_TYPES.map(({name, color, biome: own}, id) => ({
        id,
        name,
        sign: dotOf(color),
        value: own ? BIOMES[own].name : '',
      })),
    current: () => brush.zoneType,
    choose: (id) => (brush.zoneType = +id),
  },
  town: {
    label: 'Планировка',
    attribute: 'data-layout',
    items: () => Object.entries(TOWN_LAYOUTS).map(([id, name]) => ({id, name})),
    current: () => townDefaults.layout,
    choose: (id) => (townDefaults.layout = id),
  },
  sk_ridge: {
    label: 'Высота хребта',
    attribute: 'data-rh',
    items: () => SK_RIDGE.map(({id, name}) => ({id, name})),
    current: () => skBrush.ridgeH,
    choose: (id) => (skBrush.ridgeH = id),
  },
  sk_mark: {
    label: 'Метка',
    attribute: 'data-sk',
    items: () => [
      ...SK_AREA.map(({id, name, col}) => ({id, name, sign: dotOf(col), group: 'Области'})),
      ...SK_POINT.map(({id, name}) => ({id, name, sign: glyphOf(id), group: 'Места'})),
    ],
    current: () => selectedMark()?.kind || skBrush.kind,
    choose: chooseSketchMark,
  },
};
const dockTarget = () => (hasTools() && DOCK_TARGETS[tool]) || null;
