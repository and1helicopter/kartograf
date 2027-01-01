/* ================= «Свойства» of the tool «Высота»: modes, shapes, the six cards and the limits of the brush ================= */

const HEIGHT_MODE_NAMES = {
  terrain: 'Задать',
  raise: 'Поднять',
  lower: 'Опустить',
  flatten: 'Выровнять',
};
const HEIGHT_SHAPES = {plain: 'Обычная', peak: 'Вершина', rock: 'Скала'};

/** @returns {string} a key of HEIGHT_MODE_NAMES; empty for a summit, which has no mode */
function heightModeNow() {
  if (LOWERING_TOOLS.includes(tool)) return brush.isLowering ? 'lower' : 'raise';
  return tool === 'peak' ? '' : tool;
}
/** «Поднять» and «Опустить» are one brush that works up or down. */
function takeDirection(isLowering) {
  brush.isLowering = isLowering;
  armTool('raise');
}
function chooseHeightMode(mode) {
  const isDirection = mode === 'raise' || mode === 'lower';
  if (!isDirection || tool !== 'rock') {
    runCommand(mode);
    return;
  }
  brush.isLowering = mode === 'lower';
  renderToolBody();
  syncRibbon();
}
function chooseHeightShape(shape) {
  if (shape !== 'plain') runCommand(shape);
  else if (!PLAIN_HEIGHT_TOOLS.includes(tool)) armTool(brush.heightMode);
}
/** The tool that the command «Высота» takes: the last one, or its plain shape where the last one does not work. */
const heightToolHere = () =>
  space === 'scene' && !isBrushOf3D(brush.heightTool) ? brush.heightMode : brush.heightTool;

/* ---------- modes, shapes and cards above the sliders ---------- */

function segButtons(box, names, choose) {
  box.replaceChildren(
    ...Object.entries(names).map(([id, name]) => {
      const button = makeElement('button', '', name);
      button.type = 'button';
      button.dataset.choice = id;
      button.onclick = () => choose(id);
      return button;
    }),
  );
}
function markSeg(box, chosen) {
  for (const button of box.children)
    button.setAttribute('aria-pressed', String(button.dataset.choice === chosen));
}
segButtons($('heightModes'), HEIGHT_MODE_NAMES, chooseHeightMode);
segButtons($('heightShapes'), HEIGHT_SHAPES, chooseHeightShape);

function heightCard(item) {
  const card = makeElement('button', 'heightcard');
  card.type = 'button';
  card.dataset.height = item.id;
  card.innerHTML = heightPicture(heightMetres(item));
  card.append(
    putHeightName(makeElement('b'), item),
    makeElement('small', '', heightValueText(item)),
  );
  return card;
}
function syncHeightCards() {
  const box = $('heightCards');
  const items = pinnedHeights();
  const key = JSON.stringify([items, seaLevel(), lang()]);
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    box.replaceChildren(
      ...items.map((item) => {
        const card = heightCard(item);
        card.onclick = () => chooseHeight(item.id);
        return card;
      }),
    );
  }
  for (const card of box.children)
    card.setAttribute('aria-pressed', String(card.dataset.height === brush.terrain));
}
function chooseHeight(id) {
  brush.terrain = id;
  renderToolBody();
  needsDraw = true;
}
/** Called with every change of the tool: the buttons stay the same elements. */
function syncHeightTool() {
  const isHeight = HEIGHT_TOOLS.includes(armedTool());
  setHidden($('heightTool'), !isHeight);
  if (!isHeight) return;
  markSeg($('heightModes'), heightModeNow());
  markSeg($('heightShapes'), PLAIN_HEIGHT_TOOLS.includes(tool) ? 'plain' : tool);
  const isSetting = tool === 'terrain';
  setHidden($('heightTarget'), !isSetting);
  if (!isSetting) return;
  syncHeightCards();
  if (document.activeElement !== $('heightMetres')) $('heightMetres').value = targetHeight();
  const item = chosenHeight();
  setText($('heightTargetNote'), item?.kind === 'sea' ? heightValueText(item) : '');
}
$('heightMetres').onchange = () => {
  const typed = parseFloat($('heightMetres').value);
  // the number of the chosen height itself is not another one
  if (Number.isFinite(typed) && typed !== targetHeight())
    Object.assign(brush, {terrain: '', typedHeight: clamp(typed, -H_MAX, H_MAX)});
  $('heightMetres').value = targetHeight();
  renderToolBody();
  needsDraw = true;
};
$('heightMetres').onkeydown = (e) => {
  if (e.key === 'Escape') $('heightMetres').value = targetHeight();
  if (e.key === 'Escape' || e.key === 'Enter') $('heightMetres').blur();
};
$('heightCatalogue').onclick = openHeightCatalogue;
$('firstTouch').onchange = (e) => {
  brush.isFirstTouch = e.target.checked;
  needsDraw = true;
};

/* ---------- where the brush acts ---------- */

/** @param {{id: string, name: string, flag: string, from: string, to: string, least: number, most: number}} limit */
function limitRow({id, name, flag, from, to, least, most}) {
  const row = makeElement('div', 'brushlimit');
  const check = makeElement('label', 'check');
  const box = document.createElement('input');
  Object.assign(box, {type: 'checkbox', id, checked: brush[flag]});
  check.append(box, ` ${name}`);
  const fields = [from, to].map((key) => {
    const input = document.createElement('input');
    Object.assign(input, {type: 'number', id: `limit-${key}`, min: least, max: most});
    Object.assign(input, {step: 'any', value: brush[key], disabled: !brush[flag]});
    input.setAttribute('aria-label', `${tr(name)}: ${tr(key === from ? 'от' : 'до')}`);
    input.onchange = () => {
      const typed = parseFloat(input.value);
      if (Number.isFinite(typed)) brush[key] = clamp(typed, least, most);
      if (brush[from] > brush[to]) brush[key === from ? to : from] = brush[key];
      fields[0].value = brush[from];
      fields[1].value = brush[to];
    };
    return input;
  });
  box.onchange = () => {
    brush[flag] = box.checked;
    for (const field of fields) field.disabled = !box.checked;
    syncLimitState();
  };
  row.append(check, ...fields);
  return row;
}
const BRUSH_LIMITS = [
  {
    ...{id: 'limitHeight', name: 'Высота, м', flag: 'limitsHeight'},
    ...{from: 'heightFrom', to: 'heightTo', least: -H_MAX, most: H_MAX},
  },
  {
    ...{id: 'limitSlope', name: 'Уклон, °', flag: 'limitsSlope'},
    ...{from: 'slopeFrom', to: 'slopeTo', least: 0, most: 90},
  },
];
const limitState = () =>
  [
    brush.limitsHeight && 'высота',
    brush.limitsSlope && 'уклон',
    protectingMasks().length > 0 && 'маски',
  ]
    .filter(Boolean)
    .map(tr)
    .join(', ') || tr('везде');
function syncLimitState() {
  const state = document.querySelector('[data-more="brushlimits"] .st');
  if (state) setText(state, limitState());
}

function protectionList() {
  const masks = active.terrainMasks;
  if (!masks.length)
    return [
      makeElement('b', '', 'Защита'),
      hintLine('Маски рисуют в «Структуре», на вкладке «Рельеф». Они берегут землю от кисти.'),
      cardButton('protectOpen', 'Открыть «Рельеф»', () => openStructure('terrainPane')),
    ];
  const box = makeElement('div', 'brushprotect');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Маски защиты');
  for (const {id, name} of masks) {
    const row = makeElement('label', 'check');
    const input = document.createElement('input');
    Object.assign(input, {type: 'checkbox', checked: brush.protect.includes(id)});
    input.onchange = () => {
      const others = brush.protect.filter((one) => one !== id);
      brush.protect = input.checked ? [...others, id] : others;
      syncLimitState();
    };
    const text = makeElement('span', '', name);
    text.dataset.noi18n = '';
    row.append(input, text);
    box.append(row);
  }
  return [
    makeElement('b', '', 'Защита'),
    hintLine(
      'Там, где отмеченная маска закрашена, кисть землю не меняет. Слои это не затрагивает.',
    ),
    box,
  ];
}
function fillBrushLimits(box) {
  box.replaceChildren(
    hintLine('Кисть меняет только землю, которая до мазка была в этих пределах.'),
    ...BRUSH_LIMITS.map(limitRow),
    ...protectionList(),
  );
}

/**
 * The settings of «Высота» that stand below the main ones.
 * @param {{parts: string[], binds: (() => void)[], add: (row: object) => void, fold: Function, unfold: () => void}} body
 *   of `renderToolBody`
 */
function addHeightSettings({parts, binds, add, fold, unfold}) {
  fold('brushlimits', 'Где действует кисть', limitState());
  parts.push('<div class="stack" id="brushLimits"></div>');
  if (tool !== 'peak')
    add(
      sliderRow(
        'Разброс',
        'bSc',
        0,
        1,
        0.05,
        brush.scatter,
        (v) => (v ? `${Math.round(v * 100)}%` : 'нет'),
        (v) => {
          brush.scatter = v;
        },
      ),
    );
  unfold();
  binds.push(() => fillBrushLimits($('brushLimits')));
  if (tool === 'peak') return; // it has its own list of samples
  fold('brushsets', 'Наборы кисти');
  parts.push('<div class="stack" id="brushSets"></div>');
  unfold();
  binds.push(() => fillBrushSets($('brushSets')));
}
i18nHooks.push(() => syncToolPanel());
