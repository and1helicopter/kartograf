/* ================= Export: what the project remembers — strictness, ignored issues, profiles ================= */
// All of it is the optional field `exportCheck` of the world. Like the target of the export it is no step of the history:
// undo must not bring an ignored warning back. A profile names no style: the game always gets the current one.

const STRICTNESS = {
  free: {name: 'Свободная', hint: 'Ошибки и предупреждения в списке, советы скрыты.'},
  usual: {name: 'Обычная', hint: 'В списке всё: ошибки, предупреждения и советы.'},
  strict: {
    name: 'Строгая',
    hint: 'Как обычная, но перед сборкой один раз покажет предупреждения, которые вы не просмотрели.',
  },
};
const MOST_IGNORED = 5000;
const MOST_PROFILES = 50;
const MOST_TERRITORY_KEYS = 500;
const MAX_KEY_LENGTH = 300;
const EXPORT_MODES = {full: 'Полный пакет', changes: 'Только изменения'};

// fields of the dialog by the name that they have in a profile
const COMPOSITION_BOXES = {
  ...{engine: 'exEngine', importer: 'exImporter', hires: 'exHi', glb: 'exGlb', td: 'exTD'},
  ...{mu: 'exMU', project: 'exProject', regions: 'exRegions'},
};
const COMPOSITION_CHOICES = {res: 'exRes', tileRes: 'exTile', tiles: 'exTiles', model: 'exModel'};
const COMPOSITION_NUMBERS = {
  cells: {id: 'exCells', least: 2, most: 512},
  detail: {id: 'exDet', least: 0, most: 2},
  erosion: {id: 'exEro', least: 0, most: 2},
};

/**
 * @typedef {object} ExportSetup
 * @property {string} target
 * @property {Record<string, boolean|number|string>} composition @property {Territory} territory
 * @property {'single'|'separate'} packages @property {Record<string, BoundaryRule>} rules @property {'full'|'changes'} mode
 * @typedef {ExportSetup & {id: string, name: string}} ExportProfile
 */

/* ---------- reading ---------- */

const isStoredText = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_KEY_LENGTH;
const isSharePoint = (point) =>
  Array.isArray(point) && point.length === 2 && point.every((v) => isNumberIn(v, 0, 1));

/** @returns {?Territory} */
function readTerritory(raw) {
  if (!isPlainRecord(raw) || !Object.hasOwn(TERRITORY_KINDS, raw.kind)) return null;
  const {kind, keys = [], names = [], ring = []} = raw;
  const isGood =
    [keys, names].every(
      (list) => Array.isArray(list) && list.every((one) => typeof one === 'string'),
    ) &&
    keys.length === names.length &&
    keys.length <= MOST_TERRITORY_KEYS &&
    keys.every(isStoredText) &&
    Array.isArray(ring) &&
    ring.every(isSharePoint);
  return isGood ? {kind, keys: [...keys], names: [...names], ring: structuredClone(ring)} : null;
}
function readComposition(raw) {
  const good = {};
  for (const key of Object.keys(COMPOSITION_BOXES))
    if (typeof raw[key] === 'boolean') good[key] = raw[key];
  for (const key of Object.keys(COMPOSITION_CHOICES))
    if (Number.isInteger(raw[key]) && raw[key] > 0) good[key] = raw[key];
  for (const [key, {least, most}] of Object.entries(COMPOSITION_NUMBERS))
    if (isNumberIn(raw[key], least, most)) good[key] = raw[key];
  if (typeof raw.snr === 'string' && parseSnr(raw.snr)) good.snr = raw.snr;
  return good;
}
const readBoundaryRules = (raw) =>
  Object.fromEntries(Object.entries(raw).filter(([type, rule]) => isBoundaryRule(type, rule)));

/** @returns {?ExportSetup} */
function readExportSetup(raw) {
  if (!isPlainRecord(raw)) return null;
  const territory = readTerritory(raw.territory);
  const isGood =
    territory &&
    isPlainRecord(raw.composition) &&
    isPlainRecord(raw.rules) &&
    Object.hasOwn(EXPORT_TARGETS, raw.target) &&
    ['single', 'separate'].includes(raw.packages) &&
    Object.hasOwn(EXPORT_MODES, raw.mode);
  if (!isGood) return null;
  return {
    ...{target: raw.target, packages: raw.packages, mode: raw.mode},
    ...{territory, composition: readComposition(raw.composition)},
    rules: readBoundaryRules(raw.rules),
  };
}
/** @returns {?ExportProfile} */
function readExportProfile(raw) {
  const setup = readExportSetup(raw);
  const isNamed = setup && isStructureId(raw.id) && isStoredText(raw.name);
  return isNamed ? {id: raw.id, name: raw.name, ...setup} : null;
}

/** The field of a stored world. A damaged part is dropped and told about, the rest stays. */
function readExportCheck(raw, doc) {
  if (!isPlainRecord(raw)) return null;
  const given = {
    strictness: raw.strictness ?? 'usual',
    ignored: Array.isArray(raw.ignored ?? []) ? raw.ignored || [] : null,
    profiles: Array.isArray(raw.profiles ?? []) ? raw.profiles || [] : null,
  };
  const ignored = (given.ignored || []).filter(isStoredText).slice(0, MOST_IGNORED);
  const profiles = (given.profiles || [])
    .map(readExportProfile)
    .filter((profile, k, all) => profile && all.findIndex((one) => one?.id === profile.id) === k)
    .slice(0, MOST_PROFILES);
  const isKnown = Object.hasOwn(STRICTNESS, given.strictness);
  const isWhole =
    isKnown &&
    ignored.length === given.ignored?.length &&
    profiles.length === given.profiles?.length;
  if (!isWhole) noteDamaged(doc, 'проверка и профили экспорта');
  return {
    ...(isKnown && given.strictness !== 'usual' && {strictness: given.strictness}),
    ...(ignored.length && {ignored}),
    ...(profiles.length && {profiles}),
  };
}

/* ---------- the open project ---------- */

const exportSettings = () => docs.world.exportCheck || {};
const strictnessNow = () => exportSettings().strictness || 'usual';
const exportProfiles = () => exportSettings().profiles || [];

/** @param {{strictness?: string, ignored?: string[], profiles?: ExportProfile[]}} changes @returns {boolean} */
function changeExportSettings(changes) {
  if (!mayEditProject()) return false;
  const wasFresh = !staleReason();
  docs.world.exportCheck = {...exportSettings(), ...changes};
  scheduleSave(false);
  if (wasFresh) keepCheckFresh(); // this changes nothing that has been checked
  return true;
}

/* ---------- the fields of the dialog ---------- */

/** @returns {ExportSetup['composition']} what stands in the dialog, whatever its target can use */
function compositionNow() {
  const entries = [
    ...Object.entries(COMPOSITION_BOXES).map(([key, id]) => [key, $(id).checked]),
    ...Object.entries(COMPOSITION_CHOICES).map(([key, id]) => [key, +$(id).value]),
    ...Object.entries(COMPOSITION_NUMBERS).map(([key, {id}]) => [key, +$(id).value]),
    ['snr', $('exSnr').value],
  ];
  return Object.fromEntries(entries);
}
/** Puts stored values into the dialog. What a list does not offer for this map stays as it is. */
function putComposition(composition) {
  for (const [key, id] of Object.entries(COMPOSITION_BOXES))
    if (key in composition) $(id).checked = composition[key];
  if ('hires' in composition) exHiUser = composition.hires;
  for (const key of ['res', 'tileRes', 'model']) {
    const select = $(COMPOSITION_CHOICES[key]);
    const isOffered = [...select.options].some(({value}) => +value === composition[key]);
    if (isOffered) select.value = String(composition[key]);
  }
  hiResOptions(); // the numbers of tiles depend on the size of one
  const isTileCount = [...$('exTiles').options].some(({value}) => +value === composition.tiles);
  if (isTileCount) $('exTiles').value = String(composition.tiles);
  if ('cells' in composition) $('exCells').value = composition.cells;
  for (const key of ['detail', 'erosion']) {
    const {id} = COMPOSITION_NUMBERS[key];
    if (!(key in composition) || composition[key] === +$(id).value) continue;
    $(id).value = composition[key];
    $(id).dispatchEvent(new Event('input'));
  }
  if (composition.snr)
    composition.snr.split(',').forEach((value, k) => {
      $(`exSnr${k}`).value = value;
      $(`exSnr${k}`).dispatchEvent(new Event('input'));
    });
}

/** The options that the export would run with now: what the target, the ground or another field rules out is off. */
function exportOptionsNow() {
  const state = territoryState();
  const kinds = packagesNow(state);
  const isWhole = state.kind === 'world' || state.kind === 'open';
  const values = withoutFields(compositionNow(), 'detail', 'erosion');
  const {engine} = values;
  const opt = {
    ...values,
    td: values.td && state.kind === 'world',
    cells: clamp(values.cells || 2, 2, 512),
    snr: parseSnr(values.snr),
    hires: engine && kinds.includes('tiles'),
    regions: engine && state.kind === 'world' && kinds.includes('separate'),
    importer: engine && values.importer,
    ...(!isWhole && {territory: state, packages: kinds[0]}),
  };
  return exportOptionsForTarget(opt, exportTargetShown);
}
