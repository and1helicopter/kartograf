/* ================= World check: running it, whether it is still true, and the way back ================= */

/** @type {{issues: CheckIssue[], isWhole: boolean, stamp: object}|null} the last check, for 2D, 3D and the dialog */
let checkResult = null;
/** @type {?Task} */
let checkTask = null;
/** @type {Set<string>} issues that have been in the open list: «Строгая» asks about the others */
const reviewedIssues = new Set();

/* ---------- is it still true ---------- */

const STALE_REASONS = {
  world: 'открыт другой проект',
  doc: 'открыта другая карта',
  target: 'выбрана другая цель',
  territory: 'выбрана другая территория',
  packages: 'другие пакеты',
  composition: 'другой состав архива',
  rules: 'другие правила для границы',
  fixes: 'другие исправления для экспорта',
  style: 'другой стиль 3D',
  heights: 'изменился рельеф',
  edits: 'изменились объекты или настройки карты',
};
function checkStamp() {
  const {territory, rules, decisions, fixes} = exportDraft();
  return {
    ...{world: docs.world.id, doc: active.id, target: exportTargetShown},
    ...{territory: JSON.stringify(territory), packages: packagesNow().join()},
    composition: JSON.stringify(compositionNow()),
    rules: JSON.stringify([rules, decisions]),
    fixes: JSON.stringify(fixes),
    style: textHash(JSON.stringify(STYLE)),
    ...{heights: editVer, edits: editRevision},
  };
}
/** @returns {string} empty while the result tells of the map as it is; without a result there is nothing to be stale */
function staleReason() {
  if (!checkResult) return '';
  const now = checkStamp();
  const key = Object.keys(STALE_REASONS).find((one) => now[one] !== checkResult.stamp[one]);
  return key ? STALE_REASONS[key] : '';
}
/** What has just been written is no change of what was checked. */
function keepCheckFresh() {
  if (checkResult) checkResult.stamp = checkStamp();
}
const isCheckFresh = () => !!checkResult?.isWhole && !staleReason();

/* ---------- running ---------- */

/**
 * Checks what the dialog would export now. It works beside the map and gives up when the map changes meanwhile.
 * @returns {Promise<boolean>} whether the result is whole and true
 */
async function runWorldCheck() {
  readyExportFields();
  checkTask?.stop();
  const task = startTask({name: 'Проверка мира', locks: 'nothing', canStop: true});
  checkTask = task;
  syncCheckViews();
  try {
    await taskPause(); // the list shows that it is being made anew
    if (task.isStopped) return false;
    const stamp = checkStamp();
    const isSame = () => editRevision === stamp.edits && active.id === stamp.doc;
    const goesOn = async () => {
      await taskPause();
      return !task.isStopped && isSame();
    };
    const scope = checkScope();
    const {issues, isWhole} = await collectIssues(scope, goesOn);
    if (checkTask !== task) return false; // a newer check has taken its place
    checkResult = {issues, isWhole, stamp};
    return isWhole;
  } catch (error) {
    toast(`Проверка не удалась: ${error?.message || error}`);
    return false;
  } finally {
    task.end();
    if (checkTask === task) checkTask = null;
    syncCheckViews();
  }
}
/** The list and the summary in the dialog show one result. */
function syncCheckViews() {
  if (!active) return;
  renderCheck();
  syncCheckSummary();
  followObjectFrame();
}

/* ---------- ignored ---------- */

const ignoredIssues = () => new Set(exportSettings().ignored || []);
const canIgnore = ({severity}) => severity !== CRITICAL;
/** @param {CheckIssue[]} issues @param {boolean} isIgnored */
function setIgnored(issues, isIgnored) {
  const wanted = issues.filter(canIgnore);
  if (!wanted.length || !mayEditProject()) return;
  const known = ignoredIssues();
  for (const issue of wanted) {
    // an id of a record outlives its edits, its content does not
    if (isIgnored && issue.doc === active)
      for (const {list, record} of issue.sides) lastingKey(list, record);
    const before = issue.id;
    const id = before.includes('#') ? before : idOfIssue(issue);
    for (const one of [before, id]) known.delete(one);
    issue.id = id;
    if (isIgnored) known.add(id);
  }
  changeExportSettings({ignored: [...known].slice(-MOST_IGNORED)});
  syncCheckViews();
}

/** What the strictness of the project lets into the list. */
const isListedIssue = ({severity}) => severity > ADVICE || strictnessNow() !== 'free';
/** @returns {CheckIssue[]} errors and warnings that nobody has looked at or ignored */
function unreviewedIssues() {
  const ignored = ignoredIssues();
  return (checkResult?.issues || []).filter(
    ({id, severity}) => severity > ADVICE && !ignored.has(id) && !reviewedIssues.has(id),
  );
}

/* ---------- the way back ---------- */

/**
 * @typedef {{from: 'view'|'export', world: object, doc: object, space: string, isPair: boolean, poses: object, refs: Ref[], main: ?Ref,
 *   propsTab: string, isPropsOpen: boolean, scroll: number}} CheckEntry
 */
/** Where the person was. @returns {CheckEntry} */
function takeCheckEntry(from) {
  const poses = {};
  for (const id of BOTH_VIEWS) if (isCameraReady(id)) poses[id] = cameraPose(id);
  return {
    ...{
      from,
      world: docs.world,
      doc: active,
      space,
      isPair,
      poses,
      refs: selectedRefs(),
      main: mainRef(),
      propsTab,
    },
    isPropsOpen: frameLayout.panels.props.isOpen,
    scroll: $('exportModal').querySelector('.dlgbody').scrollTop,
  };
}
/** @param {CheckEntry} entry */
function goBackTo(entry) {
  if (entry.world !== docs.world) {
    renderToolBody(); // that project is closed: there is nowhere to go back to
    return;
  }
  if (entry.doc !== active && isDocOpen(entry.doc)) openDoc(entry.doc);
  if (entry.doc === active) {
    openViews(entry.space, entry.isPair);
    const isThere = ({list, record}) => objectLists()[list].includes(record);
    const refs = entry.refs.filter(isThere);
    putSelection(refs, refs.find((ref) => isSameRef(ref, entry.main)) || refs[0] || null);
    propsTab = entry.propsTab;
    // a pane that is still being built takes its camera when it is ready
    awaitedCameras = {doc: active, poses: {...entry.poses}};
    for (const [id, pose] of Object.entries(entry.poses)) if (isCameraReady(id)) showPose(pose);
  }
  if (!entry.isPropsOpen) closePanel('props');
  renderToolBody();
  followObjectFrame();
  needsDraw = true;
  if (entry.from !== 'export') return;
  showExportDialog(); // as it was left: nothing is filled in anew
  $('exportModal').querySelector('.dlgbody').scrollTop = entry.scroll;
}
