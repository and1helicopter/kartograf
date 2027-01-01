/* ================= Names on the map: what is written and how each name looks ================= */
// A name is a field of its record, never a separate text, so it cannot go stale. Everything that only concerns the writing
// stands beside it in the optional field `naming` of the record; how the names of the project are placed stands in
// `appearance.naming` of the world. Lengths are metres: a record keeps its look on a map with other cells.

/**
 * @typedef {object} Naming
 * @property {string} [short] what is written where the whole name does not fit
 * @property {Record<string, string>} [by] the name in other languages, by the code of the language
 * @property {{when: string, text: string}[]} [past] forms of other times
 * @property {number[]} [pin] metres from the place of the object to the middle of the text
 * @property {string} [side] of NAME_SIDES
 * @property {number} [bend] -1…1: how much the line is curved
 * @property {{value: string, uid?: string}} [note] a callout: what it shows, and of which object
 */

const NAME_SIDES = {
  right: 'Справа',
  left: 'Слева',
  top: 'Сверху',
  bottom: 'Снизу',
  centre: 'По центру',
};
const NAME_MODES = {auto: 'Автоматически', mixed: 'Смешанно', manual: 'Вручную'};
const NAME_STEPS = {
  hide: 'Скрыть менее важное',
  shrink: 'Уменьшить до предела',
  leader: 'Отодвинуть с выноской',
};
/** Names that are written only when the project asks for them. */
const AUTO_NAMES = {
  biomes: 'Биомы на 2D-карте',
  biomes3D: 'Биомы в 3D',
  areas3D: 'Области и зоны растительности в 3D',
};
const DENSE_SIGNS = {
  all: 'Показывать все',
  hide: 'Скрывать менее важные',
  group: 'Собирать в группы с числом',
};
const USUAL_NAMING = {
  ...{mode: 'mixed', gap: 0, least: 0.7, sides: ['right', 'left']},
  order: ['hide', 'shrink', 'leader'],
  ...{dense: 'all', language: '', exportLanguage: '', auto: []},
};
const MAX_NAME_TEXT = 200;
const MAX_NAME_FORMS = 24;

/** How the project writes its names. */
const namingRules = () => ({...USUAL_NAMING, ...worldLook().naming});
/** @returns {boolean} */
function setNamingRules(changes) {
  if (!mayChangeStyle()) return false;
  pushUndo({name: 'Правила названий и знаков'});
  setAppearance({naming: {...worldLook().naming, ...changes}}, docs.world);
  namesChanged();
  scheduleSave();
  return true;
}
/** The names and the signs of every view are drawn anew. */
function namesChanged() {
  appearanceChanged();
  if (isSceneShown() && T3 && built) placePois3D();
}

/* ---------- the text ---------- */

/** A name in the language that the map is shown in; the main name stands in for a missing form. */
function nameInLanguage({name = '', naming}, language = namingRules().language) {
  if (!language || !naming) return name;
  if (language.startsWith('past:'))
    return naming.past?.find(({when}) => when === language.slice(5))?.text || name;
  return naming.by?.[language] || name;
}
/** Every language and every time that the names of the project have. @returns {[string, string][]} */
function nameLanguages() {
  const codes = new Set();
  const times = new Set();
  for (const doc of projectDocs())
    for (const list of NAMED_LISTS)
      for (const {naming} of doc[list] || []) {
        for (const code of Object.keys(naming?.by || {})) codes.add(code);
        for (const {when} of naming?.past || []) times.add(when);
      }
  return [
    ...[...codes].sort().map((code) => [code, languageName(code)]),
    ...[...times].sort().map((when) => [`past:${when}`, when]),
  ];
}
function languageName(code) {
  try {
    return new Intl.DisplayNames([lang()], {type: 'language'}).of(code) || code;
  } catch {
    return code; // a code of an invented language
  }
}

/** What a callout can tell. Without an object it speaks of its own place. */
const NOTE_VALUES = {
  text: 'Свой текст',
  name: 'Название объекта',
  type: 'Вид',
  height: 'Высота над морем',
  size: 'Размер',
  feature: 'Главное свойство',
  biome: 'Биом',
};
const noteTarget = ({naming}) => {
  const uid = naming?.note?.uid;
  return uid ? activeRefs().find(({record}) => record.uid === uid) || null : null;
};
/** @returns {Ref[]} */
const activeRefs = () =>
  OBJECT_LISTS.flatMap((list) => objectLists()[list].map((record) => ({list, record})));

/** @returns {string} what a callout says now; empty when its object is gone */
function noteText(label) {
  const {value, uid} = label.naming.note;
  const ref = uid ? noteTarget(label) : {list: 'pois', record: label};
  if (!ref) return '';
  const {list, record} = ref;
  const [x, y] = placeOfRecord(list, record).map((v) => clamp(Math.floor(v), 0, N - 1));
  const cell = y * N + x;
  if (value === 'name') return nameInLanguage(record);
  if (value === 'type') return tr(recordType(list, record));
  if (value === 'height') return `${Math.round(elev[cell] - seaLevel())} ${tr('м')}`;
  if (value === 'biome') return tr(BIOMES[resolvedBiome(cell)]?.name || '');
  return noteFact(ref, value === 'size' ? 0 : 1);
}
function noteFact({list, record}, at) {
  if (list === 'pois') return record.d ? fmtLen(record.d) : '';
  if (list === 'towns') return `${tr('Домов')}: ${record.buildings.length}`;
  const fact = itemFacts({list, record})[at];
  return fact ? tr(String(fact[1])) : '';
}

/** What stands on the map for a record. */
function writtenName(list, record) {
  if (list === 'biomes') return biomeName(record);
  const note = record.naming?.note;
  if (!note || note.value === 'text') return nameInLanguage(record);
  const value = noteText(record);
  return [nameInLanguage(record), value].filter(Boolean).join(': ');
}

/* ---------- the look ---------- */

const NARROW_FACE = '"Barlow Condensed", "Arial Narrow", sans-serif';
/**
 * How names of each kind are written while neither the style nor a rule says otherwise. `spacing`, `halo` and `shadow`
 * are in pixels.
 */
const NAME_KINDS = {
  place: {
    font: (size) => `bold ${size}px Georgia, serif`,
    ...{size: 15, colour: '#fff4d7', halo: 'rgba(21,33,34,.75)', haloWidth: 3, shadow: 3},
  },
  text: {
    font: (size) => `italic 400 ${size}px Georgia, "Times New Roman", serif`,
    ...{size: 16, colour: 'rgba(215,241,244,.82)', haloWidth: 3, shadow: 3, spacing: 3},
  },
  area: {
    font: (size) => `700 ${size}px ${NARROW_FACE}`,
    ...{size: 14, halo: 'rgba(255,255,255,.85)', haloWidth: 3.5, spacing: 2.5, isUpper: true},
  },
  water: {
    font: (size) => `italic 600 ${size}px Georgia, "Times New Roman", serif`,
    ...{size: 13, colour: '#1d4f78', halo: 'rgba(235,246,250,.8)', haloWidth: 3, spacing: 1},
  },
  biome: {
    font: (size) => `italic 500 ${size}px Georgia, "Times New Roman", serif`,
    ...{size: 13, colour: '#33402f', halo: 'rgba(255,255,255,.62)', haloWidth: 3, spacing: 3},
  },
  plot: {
    font: (size) => `600 ${size}px ${NARROW_FACE}`,
    ...{size: 12, colour: '#1b282c', halo: 'rgba(255,255,255,.88)', haloWidth: 3},
  },
  object: {
    font: (size) => `600 ${size}px ${NARROW_FACE}`,
    ...{size: 11, colour: '#2b2018', halo: 'rgba(255,255,255,.85)', haloWidth: 3},
  },
  scene: {
    font: (size) => `600 ${size}px ${NARROW_FACE}`,
    ...{size: 44, colour: '#fff4db', haloWidth: 6, shadow: 0, back: 'rgba(18,29,38,.84)'},
  },
};

/**
 * @typedef {object} NameLook ready to draw, in pixels
 * @property {string} font @property {number} size @property {string} colour @property {string} halo empty for none
 * @property {number} haloWidth @property {number} shadow @property {string} back empty for none @property {number} alpha
 * @property {number} spacing @property {boolean} isUpper @property {number} turn degrees @property {number} bend
 * @property {number} wrap letters in a line, 0 for one line @property {number} rank 0 when the kind decides
 * @property {number[]} zoom from and to in per cent, 0 for no limit
 */
/** @param {Ref} ref @param {string} kind of NAME_KINDS @param {object} [own] changes of the kind @returns {NameLook} */
function nameLook(ref, kind, own = {}) {
  const base = {colour: '#1b282c', halo: '', shadow: 0, spacing: 0, ...NAME_KINDS[kind], ...own};
  const of = (key) => lookValue(ref, `labels.${key}`);
  const size = Math.max(5, base.size * of('size'));
  const caps = of('caps');
  return {
    font: LABEL_FONTS[of('font')] ? labelFont(of('font'), size) : base.font(size),
    size,
    colour: of('colour') || base.colour,
    halo: of('halo') || base.halo,
    haloWidth: base.haloWidth * of('haloWidth') * of('size'),
    shadow: base.shadow + 6 * of('shadow'),
    back: of('back') || base.back || '',
    alpha: of('opacity'),
    spacing: base.spacing + of('spacing') * size,
    isUpper: caps === 'upper' || (caps === 'auto' && !!base.isUpper),
    turn: of('turn'),
    bend: ref.record.naming?.bend || 0,
    wrap: of('wrap'),
    rank: Number(of('rank')) || 0,
    zoom: [of('zoomFrom'), of('zoomTo')],
    isShort: of('short') === 'always',
  };
}

/** Breaks a name into lines of about so many letters; a word is never cut. */
function linesOfName(text, {wrap, isUpper}) {
  const whole = isUpper ? text.toUpperCase() : text;
  if (!wrap || whole.length <= wrap) return whole.split('\n');
  const lines = [''];
  for (const word of whole.split(/\s+/)) {
    const line = lines.at(-1);
    if (line && line.length + word.length + 1 > wrap) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  return lines;
}

/* ---------- changing ---------- */

/** One step with other values of `naming`; `undefined` takes a value out. */
function setNaming(refs, changes, label = 'Название на карте') {
  return changeRefs(refs, {
    ...{action: 'naming', label, done: 'Изменено', isHarmless: true},
    apply(free) {
      for (const {record} of free) {
        record.naming = withoutUnset({...record.naming, ...changes});
        if (!Object.keys(record.naming).length) delete record.naming;
      }
      namesChanged();
    },
  });
}

/* ---------- reading ---------- */

const isAmong = (table, value) => typeof value === 'string' && Object.hasOwn(table, value);
/** @returns {?Naming} */
function readNaming(raw) {
  if (!isPlainRecord(raw)) return null;
  const naming = {};
  const short = cutText(raw.short, MAX_NAME_TEXT);
  if (short) naming.short = short;
  const by = Object.entries(isPlainRecord(raw.by) ? raw.by : {})
    .filter(([code, text]) => /^[\w-]{2,20}$/.test(code) && code !== '__proto__' && text)
    .slice(0, MAX_NAME_FORMS)
    .map(([code, text]) => [code, cutText(text, MAX_NAME_TEXT)]);
  if (by.length) naming.by = Object.fromEntries(by);
  const past = (Array.isArray(raw.past) ? raw.past : [])
    .filter((form) => cutText(form?.when, 40) && cutText(form?.text, MAX_NAME_TEXT))
    .slice(0, MAX_NAME_FORMS)
    .map(({when, text}) => ({when: cutText(when, 40), text: cutText(text, MAX_NAME_TEXT)}));
  if (past.length) naming.past = past;
  if (Array.isArray(raw.pin) && raw.pin.length === 2 && raw.pin.every(Number.isFinite))
    naming.pin = [...raw.pin];
  if (isAmong(NAME_SIDES, raw.side)) naming.side = raw.side;
  if (Number.isFinite(raw.bend) && raw.bend) naming.bend = clamp(raw.bend, -1, 1);
  if (isPlainRecord(raw.note) && isAmong(NOTE_VALUES, raw.note.value)) {
    naming.note = {value: raw.note.value};
    if (isStructureId(raw.note.uid)) naming.note.uid = raw.note.uid;
  }
  return Object.keys(naming).length ? naming : null;
}
/** The rules of the project. */
function readNamingRules(raw) {
  if (!isPlainRecord(raw)) return undefined;
  const rules = {};
  if (isAmong(NAME_MODES, raw.mode)) rules.mode = raw.mode;
  if (isAmong(DENSE_SIGNS, raw.dense)) rules.dense = raw.dense;
  if (Number.isFinite(raw.gap)) rules.gap = clamp(raw.gap, 0, 40);
  if (Number.isFinite(raw.least)) rules.least = clamp(raw.least, 0.3, 1);
  const known = (table, list) =>
    Array.isArray(list) ? [...new Set(list)].filter((id) => isAmong(table, id)) : [];
  const sides = known(NAME_SIDES, raw.sides);
  if (sides.length) rules.sides = sides;
  const order = known(NAME_STEPS, raw.order);
  if (order.length === Object.keys(NAME_STEPS).length) rules.order = order;
  const auto = known(AUTO_NAMES, raw.auto);
  if (auto.length) rules.auto = auto;
  for (const key of ['language', 'exportLanguage'])
    if (typeof raw[key] === 'string') rules[key] = raw[key].slice(0, 60);
  return rules;
}
