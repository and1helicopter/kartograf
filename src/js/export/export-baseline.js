/* ================= Export: the last package that is known to have arrived ================= */
// «Только изменения» needs to know what the person has already. Nobody tells the page whether a download has arrived, so
// only the answer «Файл на месте» writes a baseline. It describes a file on this computer and stays in this browser.

const BASELINES_KEY = 'kartograf.exportBaselines';
const MOST_BASELINES = 20;
const PACKAGE_FORMAT = 3; // grows when the same settings begin to give other files

/**
 * @typedef {object} ExportBaseline
 * @property {number} at when its download was asked for
 * @property {string} profile its name then
 * @property {object} settings of `packageSettings`
 * @property {ExportSetup} setup to repeat the export with
 * @property {Record<string, [number, number]>} files name → size and CRC
 */

const isFileStamp = (stamp) =>
  Array.isArray(stamp) && stamp.length === 2 && stamp.every(Number.isFinite);
const isBaseline = (raw) =>
  isPlainRecord(raw) &&
  Number.isFinite(raw.at) &&
  typeof raw.profile === 'string' &&
  isPlainRecord(raw.settings) &&
  isPlainRecord(raw.files) &&
  Object.values(raw.files).every(isFileStamp);

/** @returns {Record<string, ExportBaseline>} */
function readBaselinesOfExport() {
  try {
    const raw = JSON.parse(localStorage.getItem(BASELINES_KEY));
    if (!isPlainRecord(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, one]) => isBaseline(one)));
  } catch {
    return {}; // no storage or a damaged record: the next package is a full one
  }
}
/** @returns {boolean} whether the browser has kept them */
function writeBaselinesOfExport(all) {
  const newest = Object.entries(all).sort(([, a], [, b]) => b.at - a.at);
  try {
    const kept = Object.fromEntries(newest.slice(0, MOST_BASELINES));
    localStorage.setItem(BASELINES_KEY, JSON.stringify(kept));
    return true;
  } catch {
    return false; // storage is full or forbidden: the caller tells the person
  }
}
const baselineKey = (profileId = exportDraft().profileId) => `${docs.world.id}/${profileId}`;
/** @returns {?ExportBaseline} */
const baselineNow = () => readBaselinesOfExport()[baselineKey()] || null;
/** The newest package of this project that has arrived, whatever its profile was. @returns {?{key: string, baseline: ExportBaseline}} */
function lastBaseline() {
  const [last] = Object.entries(readBaselinesOfExport())
    .filter(([key]) => key.startsWith(`${docs.world.id}/`))
    .sort(([, a], [, b]) => b.at - a.at);
  return last ? {key: last[0], baseline: last[1]} : null;
}
function forgetBaseline(profileId) {
  const all = readBaselinesOfExport();
  delete all[baselineKey(profileId)];
  writeBaselinesOfExport(all);
}

/* ---------- whether a package of changes fits ---------- */

const SETTING_NAMES = {
  format: 'версия пакета',
  target: 'цель',
  territory: 'территория',
  packages: 'пакеты',
  composition: 'состав',
};
/** What has to be the same in two packages for one to be laid over the other. */
function packageSettings(opt) {
  const {kind, keys, ring} = exportDraft().territory;
  const {target, packages} = opt;
  const composition = withoutFields(opt, 'target', 'packages', 'territory', 'since');
  return {
    ...{format: PACKAGE_FORMAT, target, packages: packages || ''},
    territory: isRegion() ? [active.id] : [kind, keys, ring],
    composition: {...composition, detail: AMPSET.detail, erosion: AMPSET.erosion, language: lang()},
  };
}
/** @returns {string} why the next package is full although only changes are wanted; empty when it is not */
function fullPackageReason(opt, baseline = baselineNow()) {
  if (!baseline) return 'Первый пакет будет полным: подтверждённого пакета ещё нет';
  const now = packageSettings(opt);
  const changed = Object.keys(SETTING_NAMES).filter(
    (key) => JSON.stringify(now[key]) !== JSON.stringify(baseline.settings[key]),
  );
  if (!changed.length) return '';
  const names = changed.map((key) => tr(SETTING_NAMES[key])).join(', ');
  return `${tr('Пакет будет полным. С прошлого раза изменилось')}: ${names}`;
}

/* ---------- comparing files ---------- */

/** The moment of the export is in some files and is no change of the map. */
function withoutMoment({name, data}) {
  if (typeof data !== 'string') return data;
  if (/world\.json$/.test(name)) return data.replace(/"exported": "[^"]*"/, '');
  if (/README\.md$/.test(name)) return data.replace(/\d{4}-\d{2}-\d{2}/g, '');
  return /\.kartograf\.json$/.test(name) ? data.replace(/"savedAt":"[^"]*"/, '') : data;
}
/** @returns {ExportBaseline['files']} */
const stampsOfFiles = (files) =>
  Object.fromEntries(
    files.map((file) => {
      const data = withoutMoment(file);
      const bytes = typeof data === 'string' ? enc.encode(data) : data;
      return [file.name, [bytes.length, crc32(bytes)]];
    }),
  );
const isAlwaysPacked = (name) => /(^|\/)(README\.md|world\.json)$/.test(name);

/** @param {ExportBaseline} since @returns {object[]} the files that the person does not have yet */
function changedFiles(files, stamps, since, target) {
  const isNew = ({name}) =>
    isAlwaysPacked(name) || String(stamps[name]) !== String(since.files[name]);
  const gone = Object.keys(since.files).filter((name) => !stamps[name]);
  const about = {since: new Date(since.at).toISOString().slice(0, 10), gone, target};
  return files
    .filter(isNew)
    .map((file) =>
      file.name === 'README.md' ? {...file, data: changesText(about, lang()) + file.data} : file,
    );
}
