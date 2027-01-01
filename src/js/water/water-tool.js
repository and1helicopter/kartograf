/* ================= «Водоток» and «Озеро»: ways of making them, and the presets ================= */

const RIVER_WAYS = {hand: 'От руки', spring: 'От истока', mouth: 'Через точки к устью'};
const RIVER_WAY_HINTS = {
  hand: '',
  spring: 'Щёлкните по истоку на суше: вода сама найдёт путь вниз по рельефу.',
  mouth:
    'Поставьте точки от истока до устья и закончите двойным щелчком или Enter. Между ними вода пойдёт по низинам.',
};
const RIVER_PRESETS = {
  stream: {
    name: 'Ручей',
    values: {riverW: 6, riverKind: 'stream', riverMeander: 0.3, carve: true},
  },
  river: {name: 'Река', values: {riverW: 60, riverKind: 'auto', riverMeander: 0.6, carve: true}},
  canal: {
    name: 'Канал',
    values: {riverW: 30, riverKind: 'navigable', riverMeander: 0, carve: true},
  },
};
const presetInHand = () =>
  Object.keys(RIVER_PRESETS).find((id) =>
    Object.entries(RIVER_PRESETS[id].values).every(([key, value]) => brush[key] === value),
  );

/** One row of buttons of which one is on. @param {Record<string, string>} names */
function choiceButtons(label, attribute, names, chosen) {
  const buttons = Object.entries(names).map(
    ([id, name]) =>
      `<button type="button" data-${attribute}="${id}" aria-pressed="${id === chosen}">${name}</button>`,
  );
  return `<div class="seg" role="group" aria-label="${label}">${buttons.join('')}</div>`;
}
function bindChoice(body, attribute, choose) {
  for (const button of body.querySelectorAll(`[data-${attribute}]`))
    button.onclick = () => {
      choose(button.getAttribute(`data-${attribute}`));
      needsDraw = true;
      renderToolBody();
    };
}

function riverWayRows(parts, binds, body) {
  const names = Object.fromEntries(Object.entries(RIVER_PRESETS).map(([id, {name}]) => [id, name]));
  parts.push(
    choiceButtons('Как вести водоток', 'riverway', RIVER_WAYS, brush.riverWay),
    choiceButtons('Образец водотока', 'riverset', names, presetInHand()),
  );
  const hint = RIVER_WAY_HINTS[brush.riverWay];
  if (hint) parts.push(`<p class="hint">${hint}</p>`);
  binds.push(() => {
    bindChoice(body, 'riverway', (way) => {
      if (way === 'spring') setDraftAside(); // a press would no longer add a point to it
      brush.riverWay = way;
    });
    bindChoice(body, 'riverset', (id) => Object.assign(brush, RIVER_PRESETS[id].values));
  });
}

const LAKE_WAYS = {basin: 'Заполнить впадину', bed: 'Вырыть по контуру', flood: 'Только вода'};
const LAKE_WAY_HINTS = {
  basin:
    'Щёлкните внутри замкнутой низины. Уровень воды ограничен высотой перелива и заданной глубиной. Рельеф сохранится.',
  bed: 'Обведите участок: земля внутри уйдёт под воду, а берега станут пологими.',
  flood: 'Обведите участок: вода зальёт его низкие места, рельеф не изменится.',
};
const lakeWay = () => (hydro.basin ? 'basin' : brush.lakeFlood ? 'flood' : 'bed');
function lakeWayRows(parts, binds, body) {
  parts.push(
    choiceButtons('Как сделать озеро', 'lakeway', LAKE_WAYS, lakeWay()),
    `<p class="hint">${LAKE_WAY_HINTS[lakeWay()]}</p>`,
  );
  binds.push(() =>
    bindChoice(body, 'lakeway', (way) => {
      if (way === 'basin') draft = null;
      hydro.basin = way === 'basin';
      if (way !== 'basin') brush.lakeFlood = way === 'flood';
    }),
  );
}

/* ---------- the selected lake ---------- */

/** The outline of a lake as points; the last stretch closes it. @returns {PointLine} */
function lakePointLine(lake) {
  return {
    ...{key: lake, isClosed: true, locked: [], fields: []},
    points: lake.pts.map(([x, y]) => ({x, y})),
    mayChange: () => mayChangeRecord('lakes', lake),
    put(points) {
      changeLake(lake, {pts: placesOf(points)});
    },
  };
}
/** A lake filled by the relief has hundreds of points: too many to take one of them. */
const isEditableOutline = ({pts}) => pts.length <= MAX_RIVER_POINTS;
function outlineSection(lake) {
  if (isEditableOutline(lake)) return linePointSection(lakePointLine(lake));
  const simplify = () => {
    if (!mayChangeRecord('lakes', lake)) return;
    const keys = keyIndexesUpTo(lake.pts, 1, MAX_RIVER_POINTS);
    changeLake(lake, {pts: keys.map((k) => [...lake.pts[k]])});
  };
  return [
    hintLine(
      'В контуре слишком много точек, чтобы двигать их по одной. Упрощённый контур может немного отойти от берега.',
    ),
    buttonRow(cardButton('lakeSimplify', 'Упростить контур', simplify)),
  ];
}
/** The ground stays: the water covers what lies below its level inside the outline. */
function changeLake(lake, changes) {
  pushUndo();
  lakeDirty(lake);
  Object.assign(lake, changes);
  rebuildLakes();
  lakeDirty(lake);
  commitWater();
  if (isSceneShown()) build3D(true);
}
/** @param {Ref[]} refs @returns {HTMLElement[]} */
function lakeSections(refs) {
  if (refs.length !== 1 || refs[0].list !== 'lakes') return [];
  const {record: lake} = refs[0];
  const level = numberRow('lakeLevel', 'Уровень воды, м', +lake.level.toFixed(1), (metres) => {
    if (mayChangeRecord('lakes', lake)) changeLake(lake, {level: clamp(metres, -H_MAX, H_MAX)});
    renderToolBody();
  });
  return [
    level,
    hintLine('Контур и уровень меняют только воду. Рельеф остаётся как есть.'),
    ...(space === 'map' ? outlineSection(lake) : []),
  ];
}
