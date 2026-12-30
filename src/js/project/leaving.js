/* ================= Leaving a project: what has to be settled before another one may take its place ================= */
// Closing and replacing wait for writes and for answers. Until the switch itself the project is held: nothing in it can
// be edited, and the switch follows in the same turn as the release. An edit that gets in all the same is noticed, and
// the question is asked again.
const HOLD_NOTICE_MS = 500;
let isProjectHeld = false;

/** @returns {Promise<any>} what `work` gives; false when the project is held already */
async function whileHeld(work) {
  if (isProjectHeld) {
    toast(HOLD_REASON);
    return false;
  }
  isProjectHeld = true;
  taskLocksChanged();
  const notice = setTimeout(() => !topQuestion() && toast(HOLD_REASON), HOLD_NOTICE_MS);
  try {
    return await work();
  } finally {
    clearTimeout(notice);
    if ($('blockedText').textContent === tr(HOLD_REASON)) hideBlock(); // no longer true
    isProjectHeld = false;
    taskLocksChanged();
  }
}
const HOLD_REASON = 'Проект закрывается или заменяется: пока его можно только смотреть';

/** What a project was like: any edit, step or setting after this moment makes it another one. */
const projectMoment = () => ({world: docs.world, revision: projectRevision, steps: openSteps()});
function isStillAt({world, revision, steps}) {
  if (docs.world !== world || projectRevision !== revision) return false;
  return (
    projectDocs().length === steps.size &&
    projectDocs().every((doc) => steps.get(doc) === historyOf(doc).at)
  );
}

/** A save, a new version and a press that have begun end with the project they belong to. */
async function settleWork() {
  while (saveRun || versionRun || isGestureOpen()) {
    try {
      await (saveRun?.promise || versionRun || taskPause(50));
    } catch {
      // whoever has started it tells what went wrong; here only its end matters
    }
    await taskPause(); // the one that waits for the same promise clears its mark
  }
}

/**
 * Asked by every way to another project: new, open, recent, library, recovery. The caller switches at once.
 * @param {LeaveOptions} [options]
 * @returns {Promise<boolean>} whether the open project may go
 */
const replaceOk = (options = {}) => whileHeld(() => mayLeaveProject(options));

/**
 * @typedef {object} LeaveOptions
 * @property {string} [spared] key of a kept map that is about to be opened
 * @property {() => Promise<boolean>} [prepare] the last thing to do for the project that comes; false stops everything
 */
async function mayLeaveProject({spared, prepare}) {
  for (;;) {
    await settleWork();
    if (!(await mayLeaveTasks())) return false;
    const agreed = await agreeToLeave(spared);
    if (!agreed) return false;
    await stopAllTasks();
    if (prepare && !(await prepare())) return false;
    if (isStillAt(agreed) || !isWorkUnsaved()) return true;
  }
}

const REPLACE_NOTE =
  'Если не сохранять, прежняя карта останется в «Восстановлении»: там лежат пять последних заменённых.';
/**
 * Only a confirmed save lets the project go. After a download the person says whether the file has arrived.
 * @returns {Promise<?object>} the moment that the person has agreed to leave; null: stay
 */
async function agreeToLeave(spared) {
  while (isWorkUnsaved()) {
    const text = fileDirty
      ? 'В проекте есть правки, которых нет в сохранённой версии.'
      : 'Открыт другой шаг истории, в сохранённой версии его нет.';
    const answer = await askBox('Сохранить проект?', text, 'Не сохранять', REPLACE_NOTE, true);
    if (!answer) return null;
    if (answer !== 'save') {
      const moment = projectMoment(); // the copy is taken in the same turn
      return (await keepOutgoing(spared)) ? moment : null;
    }
    const result = await saveProject('', {isLeaving: true});
    if (result === 'requested') {
      if (!(await askArrived())) return null;
      confirmDownload();
    } else if (result !== 'saved') return null;
  }
  return projectMoment();
}
const KEEP_HINT = 'Надёжнее сначала нажать «Отмена» и сохранить проект в файл.';
const askArrived = () =>
  askBox(
    'Файл скачался?',
    'Браузер не сообщает, чем закончилось скачивание. Проверьте, что файл лежит в загрузках.',
    'Файл на месте',
    'Если файла нет, нажмите «Отмена»: проект останется открытым.',
  );

/** The browser may refuse to keep the outgoing map or a part of it: replacing it then would lose that. */
async function keepOutgoing(spared) {
  const result = await keepPrevious(spared);
  if (result === 'whole') return true;
  if (result === 'partial')
    return askBox(
      'Прошлая карта сохранена не целиком',
      'Для именованных веток или версий заменяемой карты в браузере не хватило места. Сама карта лежит в «Восстановлении».',
      'Всё равно заменить',
      KEEP_HINT,
    );
  return askBox(
    'Прошлую карту не удалось сохранить',
    'Браузер не дал сохранить заменяемую карту: нет места или хранение запрещено. Если заменить её сейчас, вернуть её будет нельзя.',
    'Всё равно заменить',
    KEEP_HINT,
  );
}

/* ---------- closing ---------- */

/** The copy for recovery has to hold the last state: an edit made while it was written asks for one more. */
async function mayCloseProject() {
  for (;;) {
    if (!(await mayLeaveProject({}))) return false;
    leaveWalk();
    const moment = projectMoment();
    await autosave();
    await currentWrite; // the ones that were asked for before end too: the closed project is known by the last stamp
    if (isStillAt(moment)) return true;
  }
}

async function closeProject() {
  if (!(await whileHeld(mayCloseProject))) return;
  closeModals();
  isProjectClosed = true;
  fileDirty = false;
  clearTimeout(saveTimer);
  saveTimer = 0;
  rememberClosed();
  syncSaveMarks();
  showStartPage();
}
