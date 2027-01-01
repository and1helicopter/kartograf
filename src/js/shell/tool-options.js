/* ================= The main settings of each tool ================= */
// A tool declares its rows in renderToolBody (tools-ui.js); the ones named here stand first in «Свойства» and take a
// typed value, all the others follow below.
const MAIN_ROWS = {
  terrain: ['bSize', 'bStr'],
  raise: ['bSize', 'bStr'],
  smooth: ['bSize', 'bStr'],
  rough: ['bSize', 'bStr'],
  rock: ['bSize', 'bStr'],
  ridge: ['bSize', 'bStr'],
  mask: ['bSize', 'bStr'],
  flatten: ['bSize', 'bStr'],
  biome: ['bSize'],
  erode: ['bSize', 'bStr', 'eS'],
  terrace: ['bSize', 'bStr', 'tStep'],
  peak: ['pkH'],
  cliff: ['cH'],
  canyon: ['kD', 'kT'],
  crest: ['crH', 'crW'],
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
  sk_rub: ['skRub'],
  sk_smooth: ['skRub'],
};
// shorter than in the declaration: the panel names the tool already
const ROW_LABELS = {pkH: 'Высота', vgDen: 'Деревьев на га'};
const isMainRow = (id) => !!MAIN_ROWS[tool]?.includes(id);

/** How a typed number becomes the value of a slider. A row without an entry shows its value as text only. */
const TYPED_ROWS = {
  bSize: (metres) => metres / mppNow(),
  ...Object.fromEntries(
    ['skRW', 'skVW', 'skGW', 'skR', 'skRub'].map((id) => [id, (metres) => metres / (N * mppNow())]),
  ),
  bStr: (percent) => percent / 100,
  ...Object.fromEntries(
    'eS tStep pkH cH kD kT crH crW rW dW lkDepth townRadius vgDen skRvW'
      .split(' ')
      .map((id) => [id, (value) => value]),
  ),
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

let poiKind = 'struct'; // whether «Объект» places buildings or natural places: the last choice stays
const TOWN_LAYOUTS = {
  old: 'Старый город',
  grid: 'Регулярная',
  radial: 'Радиальная',
  linear: 'Вдоль улицы',
  village: 'Деревня',
};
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
const TOOL_TARGETS = {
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
      isModelPlaced()
        ? modelItems()
        : ['struct', 'nature'].flatMap((kind) =>
            POI_TYPES.filter((t) => NATURE_POI.has(t.id) === (kind === 'nature')).map((t) => ({
              id: t.id,
              name: t.name,
              sign: glyphOf(t.id),
              group: kind === 'nature' ? 'Природные места' : 'Постройки',
            })),
          ),
    current: () => (isModelPlaced() ? brush.placeModel : curPoiType()),
    choose: (id) => {
      if (isModelPlaced()) {
        choosePlacedModel(id);
        return;
      }
      poiKind = NATURE_POI.has(id) ? 'nature' : 'struct';
      setTab(poiKind);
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
    label: 'Вид области',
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
  drafting: {
    label: 'Что чертить',
    attribute: 'data-guide',
    items: () => Object.entries(GUIDE_TYPES).map(([id, {name}]) => ({id, name})),
    current: () => guideTypeInHand(),
    choose: chooseGuideType,
  },
  erase: {
    label: 'Что удалять',
    attribute: 'data-erase',
    items: () => [
      {id: 'nature', name: 'Природа', value: 'реки, озёра, обрывы, области'},
      {id: 'struct', name: 'Постройки', value: 'дороги, участки, здания'},
    ],
    current: () => tab,
    choose: (id) => setTab(id),
  },
  sk_ridge: {
    label: 'Высота хребта',
    attribute: 'data-rh',
    items: () => SK_RIDGE.map(({id, name}) => ({id, name})),
    current: () => skBrush.ridgeH,
    choose: (id) => (skBrush.ridgeH = id),
  },
  sk_curve: {
    label: 'Что рисовать',
    attribute: 'data-curve',
    items: () => SKETCH_CURVES,
    current: () => skBrush.curve,
    choose(id) {
      skBrush.curve = id;
      if (skCurve) skCurve.kind = id; // the points that are there already become a line of the new kind
      needsDraw = true;
    },
  },
  ...Object.fromEntries(
    ['sk_rect', 'sk_ellipse'].map((id) => [
      id,
      {
        label: 'Что рисовать',
        attribute: 'data-shape',
        items: () => SKETCH_CURVES.filter(({id: kind}) => isLandKind(kind)),
        current: () => skBrush.shape,
        choose: (kind) => (skBrush.shape = kind),
      },
    ]),
  ),
  sk_mark: {
    label: 'Метка',
    attribute: 'data-sk',
    items: () => [
      ...SK_AREA.map(({id, name, col}) => ({id, name, sign: dotOf(col), group: 'Области'})),
      ...SK_POINT.map(({id, name}) => ({id, name, sign: glyphOf(id), group: 'Места'})),
    ],
    current: () => skBrush.kind,
    choose: (id) => (skBrush.kind = id),
  },
};
const toolTarget = () => TOOL_TARGETS[armedTool()] || null;
