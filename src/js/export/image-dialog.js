/* ================= «Сохранить изображение»: one dialog for the pictures of every view ================= */
// Its settings are its own: neither the export into a game nor the layers of the screen change with them.

const IMAGE_KEY = 'kartograf.image';
/**
 * @typedef {object} ImageSource
 * @property {string} name @property {string} part of the name of the file
 * @property {() => string} block why there is nothing to take; empty when there is
 * @property {() => number[]} size usual width and height
 * @property {Record<string, string>} lacks the options that it does not have, with the reason
 * @property {(draft: object) => HTMLCanvasElement|Promise<?Blob>} paint
 */
const ONE_SHEET = 'Лист всегда сохраняется целиком';
const SHEET_INK = 'Лист имеет свой состав: он меняется в самом разделе';
/** @type {Record<string, ImageSource>} */
const IMAGE_SOURCES = {
  map: {
    ...{name: 'Вся карта', part: () => mode2d, block: () => ''},
    size: () => [N, N],
    lacks: {},
    paint: (draft) => paintFlatPicture(flatPictureOf(draft)),
  },
  view: {
    ...{name: 'Видимая часть 2D', part: () => 'view'},
    block: () => (isFlatShown() && isHome() ? '' : 'Откройте 2D-карту'),
    size: () => [cv.width, cv.height],
    lacks: {area: 'Берётся то, что видно на экране'},
    paint: (draft) => paintFlatPicture(flatPictureOf(draft)),
  },
  scene: {
    ...{name: '3D-вид', part: () => '3d', block: sceneImageBlock},
    size: () => (T3 ? [T3.renderer.domElement.width, T3.renderer.domElement.height] : [1280, 720]),
    lacks: {
      area: 'Берётся то, что видит камера',
      layers: 'Слои берутся с экрана: переключите их в 3D',
      signs: 'В 3D знак и название стоят на одной табличке',
      legend: 'Легенда есть у картинок 2D-карты',
      scale: 'В перспективе у картинки нет одного масштаба',
      ink: 'Таблички растут вместе с картинкой',
      colour: 'Фон 3D — небо или прозрачность',
    },
    paint: paintSceneDraft,
  },
  town: {
    ...{name: 'План поселения', part: () => 'plan'},
    block: () => (townsWithPlan().length ? '' : 'На карте нет поселений с планом'),
    size: () => [TOWN_PICTURE_SIDE, TOWN_PICTURE_SIDE],
    isSquare: true,
    lacks: {
      area: 'План показывает одно поселение целиком',
      layers: 'План всегда имеет один состав',
      names: 'На плане нет названий',
      signs: 'На плане нет знаков',
      legend: 'На плане нет знаков, объяснять нечего',
      ink: 'План растёт целиком',
    },
    paint({town, width, grid, scale, back}) {
      const place = townsWithPlan()[town] || townsWithPlan()[0];
      return paintTownPicture(place, {side: width, grid, scale, back});
    },
  },
  sketch: {
    ...{name: 'Эскиз', part: () => 'sketch', block: () => (sketch ? '' : 'У карты нет эскиза')},
    size: () => [SKETCH_PICTURE_SIDE, SKETCH_PICTURE_SIDE],
    isSquare: true,
    lacks: sheetLacks(),
    paint: ({width}) => sketchPicture(width),
  },
  atlas: {
    ...{
      name: 'Схема',
      part: () => 'atlas',
      block: () => (active?.atlas ? '' : 'У карты нет схемы'),
    },
    size: () => [ATLAS_PICTURE_SIDE, ATLAS_PICTURE_SIDE],
    isSquare: true,
    lacks: sheetLacks(),
    paint: ({width}) => atlasPicture(width),
  },
};
function sheetLacks() {
  const lacks = Object.fromEntries(
    ['layers', 'names', 'signs', 'grid', 'legend', 'scale', 'ink'].map((key) => [key, SHEET_INK]),
  );
  return {...lacks, area: ONE_SHEET, back: 'У листа своя бумага'};
}
const townsWithPlan = () => towns.filter(hasTownPlan);

/* ---------- settings ---------- */

const IMAGE_ELEMENTS = {
  names: 'Названия',
  signs: 'Знаки',
  grid: 'Сетка',
  legend: 'Легенда',
  scale: 'Масштаб',
};
const IMAGE_LAYERS = {
  usual: 'Обычный набор',
  screen: 'Как на экране',
  own: 'Выбрать',
};
/** What a source starts with: the picture that it has always given. */
function usualImage(source) {
  const [width, height] = IMAGE_SOURCES[source].size();
  const isView = source === 'view';
  const isShownNow = (id) => isLayerShown(id, source === 'scene' ? 'scene' : 'map');
  const isScreen = isView || source === 'scene';
  return {
    ...{source, width, height, isLinked: true, area: 'whole', isCut: false, town: 0},
    rect: [0, 0, meta.km, meta.km], // kilometres
    layers: isView ? 'screen' : 'usual',
    ids: layersOf('map')
      .filter(({isOnFirst}) => isOnFirst)
      .map(({id}) => id),
    ink: isView ? Math.max(1, Math.min(4, flatRatio())) : 1,
    back: isView ? STYLE.sheet.colour || '' : '',
    names: isScreen ? isShownNow('namesOn') : source === 'map',
    signs: isScreen ? isShownNow('signsOn') : source === 'map',
    grid: isScreen && isShownNow('gridOn'),
    ...{legend: false, scale: false},
  };
}
const KEPT_IMAGE_TESTS = {
  layers: (value) => isAmong(IMAGE_LAYERS, value),
  ids: (value) => Array.isArray(value) && value.every((id) => layerById(id)?.views.includes('map')),
  ink: (value) => value >= 1 && value <= 4,
  back: (value) => value === '' || isColour(value),
  isLinked: (value) => typeof value === 'boolean',
  ...Object.fromEntries(
    Object.keys(IMAGE_ELEMENTS).map((key) => [key, (value) => typeof value === 'boolean']),
  ),
};
/** @returns {Record<string, object>} by source; only what is valid */
function keptImageSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(IMAGE_KEY));
    return Object.fromEntries(
      Object.entries(isPlainRecord(raw) ? raw : {})
        .filter(([source, values]) => isAmong(IMAGE_SOURCES, source) && isPlainRecord(values))
        .map(([source, values]) => [
          source,
          Object.fromEntries(
            Object.entries(KEPT_IMAGE_TESTS)
              .filter(([key, isGood]) => key in values && isGood(values[key]))
              .map(([key]) => [key, values[key]]),
          ),
        ]),
    );
  } catch {
    return {}; // storage is optional, and a broken text means the usual settings
  }
}
function keepImageSettings({source, ...draft}) {
  const usual = usualImage(source);
  // only what differs: the rest goes on following the map and the screen
  const own = Object.fromEntries(
    Object.keys(KEPT_IMAGE_TESTS)
      .filter((key) => !sameValue(draft[key], usual[key]))
      .map((key) => [key, draft[key]]),
  );
  try {
    localStorage.setItem(IMAGE_KEY, JSON.stringify({...keptImageSettings(), [source]: own}));
  } catch {
    // storage is optional: the next time the dialog starts with the usual settings
  }
}

/* ---------- what is in the picture ---------- */

/** @returns {?number[]} west, north, east, south in cells; null when the choice means nothing */
function boxOfImage({source, area, rect}) {
  if (source === 'view') {
    const {width, height} = cv.getBoundingClientRect();
    return [...toMap(0, 0), ...toMap(width, height)];
  }
  if (area === 'rect') {
    const k = N / meta.km;
    const [x, y, width, height] = rect;
    const box = [x, y, x + width, y + height].map((v) => v * k);
    return width > 0 && height > 0 && box[0] < N && box[1] < N && box[2] > 0 && box[3] > 0
      ? box
      : null;
  }
  if (area === 'selection') {
    const points = selectedRefs().flatMap(({list, record}) => recordOutline(list, record));
    return points.length ? paddedBox(points) : null;
  }
  if (area.startsWith('zone:')) {
    const zone = zones.find(({uid}) => uid === area.slice(5));
    return zone ? paddedBox(zone.pts, 0.03) : null;
  }
  if (area.startsWith('region:')) {
    const region = docs.regions.find(({id}) => id === area.slice(7));
    if (!region) return null;
    const {x, y, size} = region.rect;
    return [x, y, x + size, y + size];
  }
  return [0, 0, N, N];
}
function paddedBox(points, share = 0.08) {
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const [x0, y0, x1, y1] = [arrayMin(xs), arrayMin(ys), arrayMax(xs), arrayMax(ys)];
  const pad = Math.max((x1 - x0) * share, (y1 - y0) * share, N / 100);
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}
/** @returns {FlatPicture} */
function flatPictureOf(draft) {
  const {area, isCut, layers, ids} = draft;
  const seen = layersOf('map').filter(({id}) => isLayerShown(id, 'map'));
  return {
    ...draft,
    box: boxOfImage(draft),
    layers: layers === 'usual' ? layers : new Set(layers === 'own' ? ids : seen.map(({id}) => id)),
    cut: isCut && area.startsWith('zone:') ? zones.find(({uid}) => uid === area.slice(5)) : null,
  };
}
function paintSceneDraft({width, height, isClear, names, grid}) {
  const {domElement} = T3.renderer;
  const isSame = width === domElement.width && height === domElement.height;
  if (isSame && !isClear && names && grid === isLayerShown('gridOn', 'scene')) return sceneImage();
  return paintScenePicture({width, height, isClear, names, grid});
}

/** @returns {string} why the picture cannot be made; empty when it can */
function imageTrouble(draft) {
  const {source, width, height} = draft;
  const block = IMAGE_SOURCES[source].block();
  if (block) return block;
  if (!(width >= 16 && height >= 16)) return 'Ширина и высота — от 16 точек';
  const isScene = source === 'scene';
  const side = isScene ? sceneSideLimit() : MAX_IMAGE_SIDE;
  if (Math.max(width, height) > side)
    return `Сторона не больше ${side} точек: больше не даст браузер`;
  const pixels = isScene ? MAX_SCENE_PIXELS : MAX_IMAGE_PIXELS;
  if (width * height > pixels)
    return `Слишком большая картинка: не больше ${(pixels / 1e6).toFixed(0)} млн точек`;
  if (source === 'scene' && WALK.isOn && !sameValue([width, height], IMAGE_SOURCES.scene.size()))
    return 'Во время прогулки сохраняется только размер окна';
  if ((source === 'map' || source === 'view') && !boxOfImage(draft))
    return draft.area === 'selection'
      ? 'Ничего не выделено'
      : 'Выбранная часть пуста или вне карты';
  return '';
}

/* ---------- the dialog ---------- */

let imageDraft = null;

const imageSourceNow = () =>
  ({scene: 'scene', caves: 'scene', sketch: 'sketch', atlas: 'atlas'})[space] || 'map';

/** @param {string} [source] of IMAGE_SOURCES @param {object} [changes] */
function openImageDialog(source = imageSourceNow(), changes = {}) {
  chooseImageSource(source, changes);
  openModal('imageModal', $('imageSave'));
}
function chooseImageSource(source, changes = {}) {
  imageDraft = {...usualImage(source), ...keptImageSettings()[source], ...changes};
  fillImageDialog();
}
function changeImage(changes) {
  Object.assign(imageDraft, changes);
  if (['area', 'rect'].some((key) => key in changes)) fitImageHeight();
  fillImageDialog();
}
/** With linked sides the height follows the proportions of what is taken. */
function fitImageHeight() {
  const {source, width, isLinked} = imageDraft;
  if (!isLinked) return;
  imageDraft.height = Math.max(16, Math.round(width / imageProportion(source)));
}
function imageProportion(source) {
  const box = source === 'map' && boxOfImage(imageDraft);
  if (box) return (box[2] - box[0]) / (box[3] - box[1]);
  const [width, height] = IMAGE_SOURCES[source].size();
  return width / height;
}

function fillImageDialog() {
  const {source} = imageDraft;
  const {lacks} = IMAGE_SOURCES[source];
  const sources = Object.entries(IMAGE_SOURCES).map(([id, {name, block}]) => [id, name, block()]);
  const parts = [
    genField(
      'Что сохранить',
      partSelect('Что сохранить', source, sources, (id) => chooseImageSource(id)),
    ),
    ...(source === 'town' ? [imageTownField()] : []),
    ...imageAreaFields(lacks),
    imageSizeField(),
    imageLayersField(lacks),
    imageElementsField(lacks),
    imageInkField(lacks),
    imageBackField(lacks),
  ];
  putKeepingFocus($('imageBody'), parts);
  syncImageTrouble();
}
function syncImageTrouble() {
  const trouble = imageTrouble(imageDraft);
  const {width, height} = imageDraft;
  setText($('imageNote'), trouble || `PNG, ${width} × ${height}`);
  $('imageNote').classList.toggle('warn', !!trouble);
  $('imageSave').disabled = !!trouble;
}
/** A control that the source does not have stays in its place and says why. */
function imageLack(part, reason) {
  if (!reason) return part;
  for (const input of part.matches('input, select, button')
    ? [part]
    : part.querySelectorAll('input, select, button'))
    input.disabled = true;
  part.title = tr(reason);
  part.append(buildPart('small', {className: 'imagelack', textContent: reason}));
  return part;
}
function imageTownField() {
  const choices = townsWithPlan().map(({name}, k) => [String(k), name || tr('Без названия')]);
  const select = partSelect(
    'Поселение',
    String(imageDraft.town),
    choices,
    (k) => changeImage({town: +k}),
    {
      hasUserText: true,
    },
  );
  return genField('Поселение', select);
}
function imageAreaFields(lacks) {
  const {area, rect, isCut, source} = imageDraft;
  const choices = [
    ['whole', tr('Целиком')],
    ['selection', tr('Вокруг выделенного')],
    ['rect', tr('Прямоугольник')],
    ...zones.map((zone, k) => [
      `zone:${giveUid(zone)}`,
      `${tr('Область')}: ${recordName('zones', zone, k)}`,
    ]),
    ...(isRegion()
      ? []
      : docs.regions.map(({id, name}) => [`region:${id}`, `${tr('Регион')}: ${name}`])),
  ];
  const select = partSelect('Какая часть', area, choices, (next) => changeImage({area: next}), {
    hasUserText: true,
  });
  const fields = [imageLack(genField('Какая часть', select), lacks.area)];
  if (source !== 'map') return fields;
  if (area.startsWith('zone:'))
    fields.push(
      partCheck('Обрезать по границе области', isCut, (isOn) => changeImage({isCut: isOn})),
    );
  if (area === 'rect') {
    const inputs = [
      'От западного края, км',
      'От северного края, км',
      'Ширина, км',
      'Высота, км',
    ].map((title, k) => {
      const input = buildPart('input', {type: 'number', step: 'any', value: +rect[k].toFixed(3)});
      input.id = `imageRect${k}`;
      input.onchange = () =>
        changeImage({rect: rect.map((value, j) => (j === k ? Number(input.value) || 0 : value))});
      return genField(title, input);
    });
    fields.push(
      buildPart('div', {className: 'grid2'}, ...inputs),
      partButton('Взять видимую часть', () => {
        const {width, height} = cv.getBoundingClientRect();
        const [x0, y0] = toMap(0, 0).map((v) => Math.max(0, v));
        const [x1, y1] = toMap(width, height).map((v) => Math.min(N, v));
        const k = meta.km / N;
        changeImage({rect: [x0, y0, x1 - x0, y1 - y0].map((v) => v * k)});
      }),
    );
  }
  return fields;
}
function imageSizeField() {
  const {width, height, isLinked, source} = imageDraft;
  const {isSquare} = IMAGE_SOURCES[source];
  const side = (key, title, value) => {
    const input = buildPart('input', {
      type: 'number',
      min: 16,
      max: MAX_IMAGE_SIDE,
      step: 1,
      value,
    });
    input.id = `image-${key}`;
    input.onchange = () => {
      const typed = Math.round(Number(input.value)) || 0;
      const share = imageProportion(source);
      const other = key === 'width' ? typed / share : typed * share;
      const linked = isSquare || isLinked;
      const next = {[key]: typed};
      if (linked) next[key === 'width' ? 'height' : 'width'] = Math.round(isSquare ? typed : other);
      changeImage(next);
    };
    return genField(title, input);
  };
  const link = partCheck('Сохранять пропорции', isSquare || isLinked, (isOn) => {
    imageDraft.isLinked = isOn;
    fitImageHeight();
    fillImageDialog();
  });
  return buildPart(
    'div',
    {className: 'stack'},
    buildPart(
      'div',
      {className: 'grid2'},
      side('width', 'Ширина, точек', width),
      side('height', 'Высота, точек', height),
    ),
    isSquare ? imageLack(link, 'Эта картинка всегда квадратная') : link,
  );
}
function imageLayersField(lacks) {
  const {layers, ids} = imageDraft;
  const select = partSelect('Слои', layers, Object.entries(IMAGE_LAYERS), (next) =>
    changeImage({layers: next}),
  );
  const field = genField('Слои', select);
  if (!lacks.layers && layers === 'own') {
    const isElement = (id) => ['namesOn', 'signsOn', 'gridOn'].includes(id);
    const checks = layersOf('map')
      .filter(({id, isAid}) => !isAid && !isElement(id) && id !== 'skOverlay' && id !== 'aroundOn')
      .map(({id, name}) =>
        partCheck(name, ids.includes(id), (isOn) =>
          changeImage({ids: isOn ? [...ids, id] : ids.filter((one) => one !== id)}),
        ),
      );
    field.append(buildPart('div', {className: 'lookchecks'}, ...checks));
  }
  return imageLack(field, lacks.layers);
}
function imageElementsField(lacks) {
  const checks = Object.entries(IMAGE_ELEMENTS).map(([key, name]) =>
    imageLack(
      partCheck(
        key === 'names' && imageDraft.source === 'scene' ? 'Названия и знаки' : name,
        !lacks[key] && imageDraft[key],
        (isOn) => changeImage({[key]: isOn}),
      ),
      lacks[key],
    ),
  );
  return buildPart(
    'div',
    {className: 'field'},
    buildPart('span', {textContent: 'Что нарисовать'}),
    buildPart('div', {className: 'stack'}, ...checks),
  );
}
function imageInkField(lacks) {
  const sizes = [...new Set([1, 1.5, 2, 3, 4, imageDraft.ink])].sort((a, b) => a - b);
  const select = partSelect(
    'Размер надписей и линий',
    String(imageDraft.ink),
    sizes.map((size) => [String(size), `× ${size}`]),
    (size) => changeImage({ink: Number(size)}),
  );
  return imageLack(genField('Размер надписей и линий', select), lacks.ink);
}
function imageBackField(lacks) {
  const {source, back, isClear} = imageDraft;
  if (source === 'scene')
    return partCheck('Прозрачный фон вместо неба', !!isClear, (isOn) =>
      changeImage({isClear: isOn}),
    );
  const colour = buildPart('input', {
    type: 'color',
    value: back || '#ffffff',
    aria: {label: 'Цвет фона'},
  });
  colour.onchange = () => changeImage({back: colour.value});
  const clear = partCheck('Прозрачный фон', !back, (isOn) =>
    changeImage({back: isOn ? '' : colour.value}),
  );
  return imageLack(
    buildPart('div', {className: 'imageback'}, clear, ...(back ? [colour] : [])),
    lacks.back,
  );
}

/** Draws the picture and gives it to the person. */
async function saveImage() {
  const draft = {...imageDraft};
  if (imageTrouble(draft)) {
    syncImageTrouble();
    return;
  }
  const {name, part, paint} = IMAGE_SOURCES[draft.source];
  $('imageSave').disabled = true;
  setText($('imageNote'), 'Рисую…');
  await new Promise((done) => setTimeout(done)); // the note gets on the screen before the work
  try {
    const made = await paint(draft);
    const picture = made instanceof HTMLCanvasElement ? await pngOf(made) : made;
    if (!picture) throw new Error(tr('браузер не дал столько памяти'));
    keepImageSettings(draft);
    const town = draft.source === 'town' && townsWithPlan()[draft.town];
    const file = town ? slug(town.name) : `${slug(meta.name)}_${part()}`;
    if (await offerFile(`${file}.png`, picture)) closeModals();
  } catch (error) {
    toast(`${tr('Картинка не сохранена')} (${tr(name)}): ${error?.message || error}`);
  } finally {
    syncImageTrouble();
  }
}
$('imageSave').onclick = saveImage;
