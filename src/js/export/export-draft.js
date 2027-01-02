/* ================= Export: the draft that waits while the dialog is closed ================= */
// What is being prepared for export belongs to the open project and lives in memory: a look at the map, at the style or at
// the check must not lose it. Only another project begins anew. Corrections «только в экспорте» are kept here as well and
// are applied to copies, see `exportedLists`.

/**
 * @typedef {{kind: 'world'|'areas'|'regions'|'outline', keys: string[], names: string[], ring: number[][]}} Territory
 *   `keys`: of areas or regions; `names` tell what was chosen after it is gone; `ring`: shares of the side of the world
 * @typedef {{kind: 'leave'|'ground'|'move', doc: string, list: string, key: string, name: string, shift?: number[]}} ExportFix
 * @typedef {object} ExportDraft
 * @property {Territory} territory
 * @property {'single'|'separate'} packages of a part of the world
 * @property {Record<string, BoundaryRule>} rules by the type of an object
 * @property {Record<string, BoundaryRule>} decisions of single objects, by key
 * @property {'full'|'changes'} mode
 * @property {string} profileId
 * @property {ExportFix[]} fixes
 */

const wholeWorld = () => ({kind: 'world', keys: [], names: [], ring: []});
/** @returns {ExportDraft} */
const freshDraft = () => ({
  ...{territory: wholeWorld(), packages: 'single', rules: {}, decisions: {}},
  ...{mode: 'full', profileId: '', fixes: []},
});

/** @type {WeakMap<object, ExportDraft>} */
const exportDrafts = new WeakMap();
function exportDraft() {
  if (!exportDrafts.has(docs.world)) exportDrafts.set(docs.world, freshDraft());
  return exportDrafts.get(docs.world);
}

/* ---------- names that outlive an edit ---------- */

/** What names a record in the draft: its id, or its content while nothing has given it one. */
function exportKey(list, record) {
  const own = record.id || record.uid;
  if (own) return `${list}~${own}`;
  const [place = [record.x, record.y]] = record.pts || record.course || record.outline || [];
  return `${list}~~${textHash(JSON.stringify([record.type, record.name, place]))}`;
}
/** The same name for a record that has no id yet: it gets one, and what the draft knows of it goes along. */
function lastingKey(list, record) {
  const before = exportKey(list, record);
  if (record.id || record.uid) return before;
  giveUid(record);
  const key = exportKey(list, record);
  const renamed = (known) => (known.startsWith(before) ? key + known.slice(before.length) : known);
  const draft = exportDraft();
  const decisions = Object.entries(draft.decisions).map(([known, rule]) => [renamed(known), rule]);
  draft.decisions = Object.fromEntries(decisions);
  draft.fixes = draft.fixes.map((fix) => ({...fix, key: renamed(fix.key)}));
  draft.territory = {...draft.territory, keys: draft.territory.keys.map(renamed)};
  return key;
}
/** @returns {?object} */
const recordByKey = (list, key) =>
  objectLists()[list]?.find((record) => exportKey(list, record) === key) || null;

/* ---------- corrections only in the export ---------- */

/** The records of a list as the export has them. */
function withExportFixes(list, records) {
  const fixes = exportDraft().fixes.filter((fix) => fix.doc === active.id && fix.list === list);
  if (!fixes.length) return records;
  return records.flatMap((record) => {
    const key = exportKey(list, record);
    const own = fixes.filter((fix) => fix.key === key);
    if (own.some(({kind}) => kind === 'leave')) return [];
    return [own.reduce((one, {kind, shift}) => afterFix({kind, record: one, shift}), record)];
  });
}
/** One correction of a kind for an object: two moves of it become one. @param {ExportFix[]} fixes */
function addExportFixes(fixes) {
  const draft = exportDraft();
  for (const fix of fixes) {
    const isSame = (one) => one.doc === fix.doc && one.key === fix.key && one.kind === fix.kind;
    const before = draft.fixes.find(isSame);
    const shift = before?.shift && fix.shift.map((v, axis) => v + before.shift[axis]);
    draft.fixes = [...draft.fixes.filter((one) => one !== before), {...fix, ...(shift && {shift})}];
  }
}
function dropExportFix(fix) {
  const draft = exportDraft();
  draft.fixes = draft.fixes.filter((one) => one !== fix);
}
