/* ================= Fields that several objects of a kind can be given at once ================= */
// Only what needs no change of the ground: a river or a cliff is pressed into the relief, so its sizes stay in its own tool.

/**
 * @typedef {object} BatchField
 * @property {string} key @property {string} name
 * @property {(record: object) => *} read undefined: the record has no such field
 * @property {(record: object, value: *) => void} write
 * @property {number} [least] @property {number} [most] of a number
 * @property {() => string[][]} [choices] of a list of values
 * @property {boolean} [isColour] @property {boolean} [isCheck]
 */

/** @returns {BatchField} a number kept in the record under its key */
const batchNumber = (key, name, least, most, {usual = 0, factor = 1, digits = 3} = {}) => ({
  ...{key, name, least, most},
  read: (record) => (record[key] ?? usual) * factor,
  write(record, value) {
    record[key] = +(value / factor).toFixed(digits);
  },
});
const writeOptional = (record, key, value) => {
  if (value) record[key] = value;
  else delete record[key];
};

/** @type {Record<string, BatchField[]>} */
const BATCH_FIELDS = {
  placed: [
    {
      ...{key: 'turn', name: 'Поворот, °', least: -3600, most: 3600},
      read: (record) => record.turn,
      write: (record, value) => (record.turn = roundTurn(value)),
    },
    batchNumber('scale', 'Масштаб', 0.01, 100, {usual: 1}),
    {
      ...{key: 'lift', name: 'Над опорой, м', least: -H_MAX, most: H_MAX},
      read: (record) => liftOfPlaced(record),
      write: (record, value) => setLift(record, value),
    },
    {
      ...{key: 'colour', name: 'Цвет', isColour: true},
      read: ({model, colour}) => (model ? colour || MODELS[model].colour : undefined),
      write: (record, value) => (record.colour = value),
    },
  ],
  roads: [
    batchNumber('width', 'Ширина, м', 1, 100),
    {
      ...{key: 'lanes', name: 'Полос', least: 1, most: 8},
      read: ({lanes}) => lanes || 1,
      write: (record, value) => (record.lanes = Math.round(value)),
    },
    batchNumber('shoulder', 'Обочина, м', 0, 20),
    {
      ...{key: 'surface', name: 'Покрытие'},
      choices: () => [
        ['', 'Не задано'],
        ...Object.entries(ROAD_SURFACES).map(([id, {name}]) => [id, name]),
      ],
      read: ({surface}) => surface || '',
      write: (record, value) => writeOptional(record, 'surface', value),
    },
    {
      ...{key: 'isMarked', name: 'Разметка между полосами', isCheck: true},
      read: ({isMarked}) => !!isMarked,
      write: (record, value) => writeOptional(record, 'isMarked', value),
    },
  ],
  vegZones: [
    batchNumber('perHa', 'Деревьев на га', 0, 1200),
    batchNumber('grass', 'Трава, %', 0, 100, {factor: 100}),
    batchNumber('bush', 'Кусты, %', 0, 100, {factor: 100}),
  ],
  zones: [batchTypes('Вид области', () => ZONE_TYPES)],
  plots: [batchTypes('Вид участка', () => PLOT_TYPES)],
};
function batchTypes(name, types) {
  return {
    ...{key: 'type', name},
    choices: () => types().map((type) => [type.id, type.name]),
    read: ({type}) => type,
    write: (record, value) => (record.type = value),
  };
}

/** The value that all of them share. @returns {{value: *, isMixed: boolean, refs: Ref[]}} refs: those that have the field */
function batchValue(refs, {read}) {
  const known = refs.filter(({record}) => read(record) !== undefined);
  const values = known.map(({record}) => read(record));
  const isMixed = values.some((value) => value !== values[0]);
  return {refs: known, isMixed, value: isMixed ? undefined : values[0]};
}

/**
 * One step for objects of any kinds, and everything that shows them follows, also when the change waits for an answer.
 * @param {Ref[]} refs @param {{label: string, value: string}} step value: what the change is, so that an answer is good only for it
 * @param {(ref: Ref) => void} change
 */
function changeBatch(refs, {label, value}, change) {
  const changed = changeRefs(refs, {
    ...{action: 'batch', label, value, done: 'Изменено'},
    apply(free) {
      free.forEach(change);
      showBatch3D(free);
    },
  });
  if (!changed.length) renderToolBody(); // the fields show what the objects still have
}
function showBatch3D(refs) {
  const lists = new Set(refs.map(({list}) => list));
  if (lists.has('placed') || lists.has('vegZones')) followPlaced3D();
  if (['roads', 'pois', 'towns'].some((list) => lists.has(list)) && isSceneShown() && T3)
    placePois3D();
}

/**
 * Writes what was typed: «5» gives all of them 5, «+5», «-5», «*2» and «/2» change what each of them has.
 * @param {Ref[]} refs @param {BatchField} field @param {string} text
 * @returns {boolean} false when the text is not a number
 */
function writeBatchNumber(refs, field, text) {
  if (readTypedSum(text, 1) === null) return false;
  const {key, least, most, name} = field;
  const next = new Map(
    refs
      .map(({record}) => [record, readTypedSum(text, field.read(record))])
      .filter(([, v]) => v !== null),
  );
  changeBatch(refs, {label: `Изменить: ${tr(name)}`, value: `${key}:${text}`}, ({record}) => {
    if (next.has(record)) field.write(record, clamp(next.get(record), least, most));
  });
  return true;
}

/* ---------- names ---------- */

/** «Дом ##» with the number 7 is «Дом 07»; a template without the sign gets the number at its end. */
function nameByTemplate(template, number) {
  const isMarked = template.includes('#');
  const text = (isMarked ? template : `${template} #`).replace(/#+/, (marks) =>
    String(number).padStart(marks.length, '0'),
  );
  return text.trim().slice(0, MAX_STRUCTURE_NAME);
}
const BATCH_ORDERS = {
  chosen: 'Как выделены',
  across: 'Слева направо',
  down: 'Сверху вниз',
};
/** @param {Ref[]} refs @param {string} order of BATCH_ORDERS @returns {Ref[]} */
function inBatchOrder(refs, order) {
  if (order === 'chosen') return refs;
  const axis = order === 'across' ? 0 : 1;
  const placeOf = new Map(
    refs.map((ref) => [ref, Math.min(...recordOutline(ref.list, ref.record).map((p) => p[axis]))]),
  );
  return [...refs].sort((a, b) => placeOf.get(a) - placeOf.get(b));
}

/* ---------- another type ---------- */

/** What a placed object has of its own and a new model would not keep. @returns {string[]} */
function lostWithModel(placed) {
  const count = (has) => placed.filter(({record}) => has(record)).length;
  return [
    ['Свой размер', count(({size}) => size)],
    ['Свой цвет', count(({colour}) => colour)],
    ['Своя сборка из частей', count(({parts}) => parts)],
    ['Связь с серией', count(({component}) => component)],
    ['Зафиксированные вырезы', count(({openings}) => openings?.length)],
  ]
    .filter(([, number]) => number)
    .map(([name, number]) => `${tr(name)}: ${number}`);
}
/** Asks about the fields that do not fit before they go. */
async function replaceModelsAsked(refs, choice) {
  const doc = active;
  const lost = lostWithModel(splitLocked(refs).free);
  if (lost.length) {
    const isAgreed = await askBox(
      'Заменить модель?',
      `${tr('У новой модели этого не будет')}. ${lost.join('. ')}.`,
      'Заменить',
      'Место, поворот, масштаб, название и срезы останутся.',
    );
    if (!isAgreed || active !== doc) {
      renderToolBody();
      return;
    }
  }
  replaceModels(refs, choice);
}
/** Sizes of a place that another type of it does not have. */
function lostWithPlaceType(refs, type) {
  const kept = POI_DEFAULTS[type] || {};
  const isLost = ({record}) =>
    Object.keys(POI_DEFAULTS[record.type] || {}).some((key) => key in record && !(key in kept));
  return refs.filter(isLost).length;
}
async function changePlaceTypes(refs, type) {
  const doc = active;
  const lost = lostWithPlaceType(splitLocked(refs).free, type);
  if (lost) {
    const isAgreed = await askBox(
      'Сменить тип?',
      `${tr('Размеры, которых нет у нового типа, пропадут')}: ${lost}.`,
      'Сменить',
    );
    if (!isAgreed || active !== doc) {
      renderToolBody();
      return;
    }
  }
  const kept = POI_DEFAULTS[type] || {};
  changeBatch(refs, {label: 'Сменить тип', value: `place:${type}`}, ({record}) => {
    for (const key of Object.keys(POI_DEFAULTS[record.type] || {}))
      if (!(key in kept)) delete record[key];
    record.type = type;
  });
}
