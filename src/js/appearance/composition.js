/* ================= Appearance: how the style of the world is put together ================= */
// `docs.world.style` is always the finished style of the 3D view and of the game. How it was made stands beside it, in the
// optional field `appearance` of a document:
//   source — the style that was chosen; pins — categories that a change of style leaves alone;
//   flat — categories of the 2D map that have been unlinked from 3D, with their values;
//   rules — see rules.js; naming, signs, signRules — see labels/; resources — see library/adapters.js.
// A value differs from its source either because its category is pinned or because a person has set it.

/** @typedef {{source?: object, pins?: string[], flat?: Record<string, Record<string, any>>}} WorldLook */

const MAX_STYLE_BYTES = 60000;

/** @returns {object} never null; the same object as in the document when there is one */
const appearanceOf = (doc = active) => doc?.appearance || {};
const worldLook = () => appearanceOf(docs.world);

/** The fields of an appearance are replaced, never changed in place: steps of the history compare them. */
function setAppearance(changes, doc = active) {
  const next = {...doc.appearance, ...changes};
  for (const [key, value] of Object.entries(next)) {
    const isEmpty =
      value === undefined ||
      value === null ||
      (Array.isArray(value) && !value.length) ||
      (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length);
    if (isEmpty) delete next[key];
  }
  doc.appearance = next;
}

/* ---------- pure composition ---------- */

function copyPaths(from, to, paths) {
  for (const path of paths) {
    const value = getPath(from, path);
    if (value !== undefined) setPath(to, path, value);
  }
  return to;
}
const sameValue = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const isSameIn = (one, other, category) =>
  category.paths.every((path) => sameValue(getPath(one, path), getPath(other, path)));

/**
 * A style with some categories of another one. Nothing outside the result is changed.
 * @param {object} source the chosen style
 * @param {object} now the style that the pinned categories come from
 * @param {string[]} pins
 */
function composeStyle(source, now, pins) {
  const chosen = styleResolve(source);
  const kept = STYLE_CATEGORIES.filter(({id}) => pins.includes(id)).filter(
    (category) => !isSameIn(chosen, now, category),
  );
  for (const {paths} of kept) copyPaths(now, chosen, paths);
  return kept.length ? asOwnStyle(chosen) : chosen;
}

/** A built-in style that has been changed is no longer that style: it gets an id and a name of its own. */
function asOwnStyle(style) {
  if (!STYLE_PRESETS[style.id]) return style;
  const {name} = STYLE_PRESETS[style.id];
  const own = {...style, base: style.id, id: `custom-${Date.now().toString(36)}`};
  own.name = {ru: `${name.ru} (свой)`, en: `${name.en} (custom)`};
  delete own.blurb;
  return own;
}

/* ---------- where a value comes from ---------- */

const sourceStyle = () => styleResolve(worldLook().source || committedStyle());
const isPinned = (categoryId) => !!worldLook().pins?.includes(categoryId);

/** @returns {{kind: 'pin'|'own'|'style', text: string}} why the world has this value of the style */
function originOfValue(path) {
  const source = sourceStyle();
  const isOwn = !sameValue(getPath(STYLE, path), getPath(source, path));
  const category = categoryOfPath(path);
  if (isOwn && isPinned(category.id)) return {kind: 'pin', text: 'Закреплено'};
  if (isOwn) return {kind: 'own', text: 'Своё значение'};
  return {kind: 'style', text: styleName(source), isUser: true};
}

/* ---------- the 2D map ---------- */

// The painters of the flat map read the same globals as 3D. While some categories are unlinked, or a style is being tried
// on in 3D, those globals are swapped for the time of a flat picture.
let FLAT_STYLE = STYLE;
let flatFx = null;

const isFlatLinked = (categoryId) => !worldLook().flat?.[categoryId];

function refreshFlatStyle() {
  const own = worldLook().flat;
  const style = committedStyle();
  FLAT_STYLE = style;
  flatFx = null;
  if (!own) return;
  FLAT_STYLE = deepCopy(style);
  for (const values of Object.values(own))
    for (const [path, value] of Object.entries(values)) setPath(FLAT_STYLE, path, value);
  FLAT_STYLE = styleResolve(FLAT_STYLE);
}

/** Paints something of the 2D map, in its own style. The work has to be done when it returns. */
function withFlatStyle(work) {
  if (FLAT_STYLE === STYLE) return work();
  const scene = STYLE;
  const sceneFx = {...SFX};
  STYLE = FLAT_STYLE;
  try {
    if (flatFx) Object.assign(SFX, flatFx);
    else {
      styleFx();
      flatFx = {...SFX};
    }
    stylePalette();
    return work();
  } finally {
    STYLE = scene;
    Object.assign(SFX, sceneFx);
    stylePalette();
  }
}

/* ---------- trying a style on ---------- */

/** @type {?{was: object}} the style of the project while another one is only looked at */
let styleTrial = null;
/** The style that is saved and exported, whatever is being tried on. */
const committedStyle = () => styleTrial?.was || STYLE;

function showStyle(style) {
  const before = STYLE;
  STYLE = style;
  styleFx();
  stylePalette();
  restyleScene3D(before);
  need3D = true;
}
/** Shows a style in 3D. The project, its history and the 2D map do not hear of it. */
function tryStyle(style) {
  if (isProjectBusy()) return; // a task may be writing the style down
  styleTrial ||= {was: STYLE};
  showStyle(styleResolve(style));
}
function endStyleTrial() {
  if (!styleTrial) return;
  const {was} = styleTrial;
  styleTrial = null;
  if (STYLE !== was) showStyle(was);
}

/* ---------- changing the style of the world ---------- */

/** @returns {?Block} why the style of the world cannot be changed now */
function worldStyleBlock() {
  if (isRegion())
    return {
      reason: 'Стиль мира общий для всех карт проекта. Его меняют на карте мира',
      fixLabel: 'Открыть мир',
      fix: () => openDoc(docs.world),
    };
  return editBlock();
}
function mayChangeStyle() {
  const block = worldStyleBlock();
  if (block) showBlock(null, block);
  return !block;
}

/**
 * The only way to a new style of the world: one step of the history.
 * @param {object} style @param {{name?: string, look?: WorldLook}} [options] `look`: changes of how it is put together
 * @returns {boolean}
 */
function commitStyle(style, {name = 'Стиль мира', look = {}} = {}) {
  if (!mayChangeStyle()) return false;
  const next = styleResolve(style);
  if (JSON.stringify(styleDocOf(next)).length > MAX_STYLE_BYTES) return false;
  endStyleTrial();
  pushUndo({name, hasStyle: true});
  setAppearance(look, docs.world);
  applyStyle(next);
  appearanceChanged();
  return true;
}

/** Takes another style; the pinned categories stay as they are. */
function chooseStyle(source) {
  const {pins = []} = worldLook();
  const style = composeStyle(source, committedStyle(), pins);
  if (commitStyle(style, {look: {source: styleDocOf(styleResolve(source))}}))
    toast(`${tr('Стиль мира')}: ${styleName(STYLE)}`);
}

/** @param {Record<string, any>} values by path */
function setStyleValues(values) {
  const style = asOwnStyle(deepCopy(committedStyle()));
  for (const [path, value] of Object.entries(values)) setPath(style, path, value);
  const source = worldLook().source || styleDocOf(committedStyle());
  return commitStyle(style, {name: 'Свойство стиля', look: {source}});
}
/** Shows values before they are taken: for a slider that is being dragged. */
function tryStyleValues(values) {
  if (worldStyleBlock() || !isSceneShown()) return;
  const style = deepCopy(committedStyle());
  for (const [path, value] of Object.entries(values)) setPath(style, path, value);
  tryStyle(style);
}
function inheritStyleValues(paths) {
  const source = sourceStyle();
  const values = Object.fromEntries(paths.map((path) => [path, getPath(source, path)]));
  return setStyleValues(values);
}

function pinCategory(categoryId, isOn) {
  const {pins = [], source = styleDocOf(committedStyle())} = worldLook();
  const next = isOn ? [...new Set([...pins, categoryId])] : pins.filter((id) => id !== categoryId);
  const style = deepCopy(committedStyle());
  // without its pin a category belongs to the active style again
  if (!isOn) copyPaths(sourceStyle(), style, styleCategory(categoryId).paths);
  const name = isOn ? 'Закрепить часть стиля' : 'Открепить часть стиля';
  commitStyle(style, {name, look: {pins: next, source}});
}

/** Unlinks a category of the 2D map from 3D, or links it again. */
function setFlatLinked(categoryId, isLinked) {
  const flat = {...worldLook().flat};
  if (isLinked) delete flat[categoryId];
  else
    flat[categoryId] = Object.fromEntries(
      styleCategory(categoryId).paths.map((path) => [path, getPath(committedStyle(), path)]),
    );
  commitFlat(flat, isLinked ? 'Связать 2D со стилем 3D' : 'Отвязать 2D от стиля 3D');
}
function setFlatValue(path, value) {
  const {id} = categoryOfPath(path);
  const {flat = {}} = worldLook();
  commitFlat({...flat, [id]: {...flat[id], [path]: value}}, 'Свойство стиля 2D-карты');
}
function commitFlat(flat, name) {
  if (!mayChangeStyle()) return;
  pushUndo({name});
  setAppearance({flat}, docs.world);
  refreshFlatStyle();
  markDirty(0, 0, N, N);
  appearanceChanged();
  scheduleSave();
}

/* ---------- reading ---------- */

const isStyleId = (id) => !!styleCategory(id);
/** @returns {?object} a style of a file with only the values that the format knows; null when it is none */
function readStyleDoc(raw) {
  if (!isPlainRecord(raw) || JSON.stringify(raw).length > MAX_STYLE_BYTES) return null;
  if (!STYLE_PRESETS[raw.base] && !STYLE_PRESETS[raw.id]) return null;
  return styleDocOf(styleResolve(raw));
}
/** @returns {?WorldLook} */
function readWorldLook({source, pins, flat}) {
  const look = {};
  if (source !== undefined) {
    look.source = readStyleDoc(source);
    if (!look.source) return null;
  }
  if (pins !== undefined) {
    if (!Array.isArray(pins)) return null;
    look.pins = [...new Set(pins.filter(isStyleId))];
  }
  if (flat !== undefined) {
    if (!isPlainRecord(flat)) return null;
    const probe = styleResolve({id: 'realism'});
    look.flat = {};
    for (const [id, values] of Object.entries(flat)) {
      if (!isStyleId(id) || !isPlainRecord(values)) continue;
      const known = Object.entries(values).filter(
        ([path, value]) =>
          styleCategory(id).paths.includes(path) && typeof value === typeof getPath(probe, path),
      );
      look.flat[id] = Object.fromEntries(known);
    }
  }
  return look;
}

const MAX_LOOK_BYTES = 4e6;
/** The lists of an appearance and what reads one entry of each. */
const LOOK_LISTS = {
  rules: readLookRule,
  resources: readResourceLink,
  signs: readSign,
  signRules: readSignRule,
};
/** @returns {?object} the field `appearance` of a file with every part checked; null when it is none */
function readAppearance(raw) {
  if (!isPlainRecord(raw) || JSON.stringify(raw).length > MAX_LOOK_BYTES) return null;
  const look = readWorldLook(raw);
  if (!look) return null;
  const naming = readNamingRules(raw.naming);
  if (naming) look.naming = naming;
  for (const [field, read] of Object.entries(LOOK_LISTS)) {
    if (raw[field] === undefined) continue;
    if (!Array.isArray(raw[field])) return null;
    const byId = new Map(
      raw[field]
        .map(read)
        .filter(Boolean)
        .map((one) => [one.id, one]),
    );
    if (byId.size) look[field] = [...byId.values()];
  }
  return look;
}
