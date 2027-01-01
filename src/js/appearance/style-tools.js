/* ================= Appearance: tools of the inspector — colours, copies of values and the style brush ================= */
// None of them changes the map by itself: a colour goes into the value that is chosen in the inspector, copied values go
// into its scope, and the brush paints an ordinary mask that a rule uses.

const COLOURS_KEY = 'kartograf.colours';
const MAX_RECENT_COLOURS = 16;
const MAX_PALETTE = 24;
const isColour = (text) => typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text);

/* ---------- colours that were used lately ---------- */

function recentColours() {
  try {
    const list = JSON.parse(storedText(COLOURS_KEY));
    return Array.isArray(list) ? list.filter(isColour).slice(0, MAX_RECENT_COLOURS) : [];
  } catch {
    return []; // the browser keeps nothing, or something else is there
  }
}
function noteColour(colour) {
  if (!isColour(colour)) return;
  const list = [colour, ...recentColours().filter((one) => one !== colour)];
  try {
    localStorage.setItem(COLOURS_KEY, JSON.stringify(list.slice(0, MAX_RECENT_COLOURS)));
  } catch {
    // without storage the list of colours is only shorter
  }
}

/* ---------- palettes ---------- */

const hexOf = (rgb) =>
  `#${rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
/** Colours from one to another, evenly. */
const gradientOf = (from, to, count) =>
  Array.from({length: count}, (_, k) =>
    hexOf(hex(from).map((v, c) => lerp(v, hex(to)[c], count > 1 ? k / (count - 1) : 0))),
  );

/** The palette on show. @type {{name: string, colours: string[]}} */
let lookPalette = {name: '', colours: []};
const gradientEnds = {from: '#2d5a3a', to: '#d9c27a', count: 6};

const MAX_PALETTE_FILE = 20e6;
const PALETTE_SAMPLE = 96;
/** The main colours of a picture. The file stays on the computer and nothing of it gets into the project. */
async function paletteFromImage(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > MAX_PALETTE_FILE) {
    toast('Палитру можно взять из PNG, JPEG или WebP до 20 МБ');
    return;
  }
  try {
    const picture = await createImageBitmap(file);
    const k = PALETTE_SAMPLE / Math.max(picture.width, picture.height);
    const canvas = buildPart('canvas', {
      width: Math.max(1, Math.round(picture.width * k)),
      height: Math.max(1, Math.round(picture.height * k)),
    });
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
    lookPalette = {name: file.name.replace(/\.\w+$/, ''), colours: mainColours(data, 8)};
  } catch {
    toast('Браузер не открыл эту картинку');
  }
  renderAppearance();
}
/** k-means over the pixels, from evenly lit ones. @param {Uint8ClampedArray} data RGBA */
function mainColours(data, count) {
  const pixels = [];
  for (let o = 0; o < data.length; o += 4)
    if (data[o + 3] > 127) pixels.push([data[o], data[o + 1], data[o + 2]]);
  if (!pixels.length) return [];
  const light = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;
  pixels.sort((one, other) => light(one) - light(other));
  let centres = Array.from(
    {length: count},
    (_, k) => pixels[Math.floor(((k + 0.5) / count) * pixels.length)],
  );
  for (let pass = 0; pass < 8; pass++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const pixel of pixels) {
      let best = 0,
        least = Infinity;
      centres.forEach((centre, k) => {
        const away = centre.reduce((sum, v, c) => sum + (v - pixel[c]) ** 2, 0);
        if (away < least) [best, least] = [k, away];
      });
      pixel.forEach((v, c) => (sums[best][c] += v));
      sums[best][3]++;
    }
    centres = centres.map((centre, k) =>
      sums[k][3] ? centre.map((_, c) => sums[k][c] / sums[k][3]) : centre,
    );
  }
  return [...new Set(centres.map(hexOf))];
}

/** Colours as buttons; a press puts one into the chosen value. */
function swatchRow(colours, label) {
  const row = buildPart('div', {className: 'lookswatches', role: 'group', aria: {label}});
  for (const colour of colours.slice(0, MAX_PALETTE)) {
    const button = buildPart('button', {className: 'swatch', title: colour, aria: {label: colour}});
    button.style.setProperty('--swatch', colour);
    button.onclick = () => putColour(colour);
    row.append(button);
  }
  return row;
}
/** The colour property that a colour goes to. */
const colourTarget = {path: ''};
const chosenColourField = () =>
  fieldsOnShow().find(({path, type}) => path === colourTarget.path && type.startsWith('color')) ||
  fieldsOnShow().find(({type}) => type.startsWith('color'));
function putColour(colour) {
  const field = chosenColourField();
  if (!field) {
    toast('В этой части оформления нет цветов. Выберите другую');
    return;
  }
  noteColour(colour);
  setLookValue(field.path, colour);
}

async function pickScreenColour() {
  try {
    const {sRGBHex} = await new EyeDropper().open();
    putColour(sRGBHex.toLowerCase());
  } catch {
    // Escape: nothing has been chosen
  }
}
const eyeDropperBlock = () =>
  'EyeDropper' in window ? '' : 'Пипетка есть в Chrome и Edge. В этом браузере впишите цвет в поле';

function palettePart() {
  const field = chosenColourField();
  const target = buildPart(
    'p',
    {className: 'hint'},
    buildPart('span', {textContent: 'Цвет попадёт в свойство:'}),
    ' ',
    buildPart('b', {textContent: field ? lookFieldName(field) : '—'}),
  );
  const recent = recentColours();
  const file = buildPart('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp'});
  file.hidden = true;
  file.onchange = () => paletteFromImage(file.files[0]);
  return [
    target,
    partButton('Взять цвет с экрана', pickScreenColour, {block: eyeDropperBlock()}),
    ...(recent.length ? [partHint('Недавние'), swatchRow(recent, 'Недавние цвета')] : []),
    partHint('Цвета стиля'),
    swatchRow([...new Set(Object.values(STYLE.palette))], 'Цвета стиля'),
    ...(lookPalette.colours.length
      ? [
          namePart(lookPalette.name || tr('Палитра'), 'p'),
          swatchRow(lookPalette.colours, 'Палитра'),
        ]
      : []),
    gradientRow(),
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Палитра из картинки…', () => file.click()),
      file,
      ...paletteKeepers(),
    ),
  ];
}
function gradientRow() {
  const end = (key, label) => {
    const input = buildPart('input', {type: 'color', value: gradientEnds[key], aria: {label}});
    input.onchange = () => (gradientEnds[key] = input.value);
    return input;
  };
  const make = partButton('Переход', () => {
    lookPalette = {
      name: '',
      colours: gradientOf(gradientEnds.from, gradientEnds.to, gradientEnds.count),
    };
    renderAppearance();
  });
  return buildPart(
    'div',
    {className: 'lookgradient'},
    end('from', 'Первый цвет перехода'),
    end('to', 'Последний цвет перехода'),
    make,
  );
}

/* ---------- copying values ---------- */

/** @type {?Record<string, any>} copied values by path */
let lookClip = null;
const copiedCategories = new Set();

function copyLookPart() {
  const categories = STYLE_CATEGORIES.filter(({id}) =>
    fieldsOfScope().some(({category}) => category === id),
  );
  const checks = categories.map(({id, name}) =>
    partCheck(name, copiedCategories.has(id) || lookCategory === id, (isOn) => {
      if (isOn) copiedCategories.add(id);
      else copiedCategories.delete(id);
    }),
  );
  const copy = () => {
    const chosen = new Set([...copiedCategories, lookCategory]);
    const fields = fieldsOfScope().filter(({category}) => chosen.has(category));
    lookClip = Object.fromEntries(
      fields.map(({path}) => [path, shownLookValue(path)]).filter(([, value]) => value !== null),
    );
    toast(`${tr('Скопировано свойств')}: ${Object.keys(lookClip).length}`);
    renderAppearance();
  };
  return [
    buildPart('div', {className: 'lookchecks'}, ...checks),
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Скопировать свойства', copy),
      partButton('Вставить свойства', pasteLook, {
        block: lookClip ? lookScopeBlock() : 'Сначала скопируйте свойства',
      }),
    ),
  ];
}
function pasteLook() {
  const allowed = new Set(fieldsOfScope().map(({path}) => path));
  const values = Object.entries(lookClip).filter(([path]) => allowed.has(path));
  if (!values.length) {
    toast('У этого места нет таких свойств');
    return;
  }
  setLookValues(Object.fromEntries(values));
}

/* ---------- the style brush ---------- */

/** «Кисть стиля»: a mask with a rule on it, and the brush in the hand. */
function paintWithStyle() {
  if (!mayEdit()) return;
  const isOnMask = lookScope.kind === 'mask' && terrainMaskById(lookScope.id);
  const mask = isOnMask || addTerrainMask();
  if (!mask) return;
  lookScope = {kind: 'mask', id: mask.id};
  if (!ruleOfScope(lookScope)) {
    const tint = recentColours()[0] || GROUND_RULE_FIELDS[0].at(-1);
    addLookRule(lookScope, {'ground.tint': tint});
  }
  lookCategory = 'soil';
  maskBrush.shape = 'brush';
  paintMask(terrainMaskById(mask.id));
  renderAppearance();
}
function brushPart() {
  const isPainting = armedTool() === 'mask';
  const sizes = [
    ['Размер, точек карты', 'size', {min: 2, max: 300, step: 1}],
    ['Сила', 'strength', {min: 0.05, max: 1, step: 0.05}],
  ].map(([name, key, range]) => {
    const slider = partSlider({...range, value: brush[key]});
    slider.oninput = () => {
      brush[key] = +slider.value;
      needsDraw = true;
    };
    slider.onchange = () => renderToolBody();
    return genField(name, slider);
  });
  return [
    partHint('Кисть красит местность по маске правила. С Shift она стирает.'),
    partButton(isPainting ? 'Кисть в руке' : 'Взять кисть стиля', paintWithStyle, {
      className: `btn small${isPainting ? '' : ' primary'}`,
      block: editBlock()?.reason,
    }),
    ...sizes,
  ];
}
