/* ================= Save marks: the state of the project in the header and the quieter line about the copy ================= */
// The mark beside the name tells about saving by hand. The second line tells about the copy for recovery that this
// browser keeps: when the last one that is known to be stored was made, and whether a newer one was refused.

/** @type {?{world: object, at: number, revision: number}} the newest copy for recovery that the browser has taken */
let knownCopy = null;

/** @param {number} at when the copy was made @param {number} revision of the project that it holds */
function noteCopy(world, at, revision) {
  knownCopy = {world, at, revision};
}
/** @returns {?{at: number, revision: number}} of the open project only */
const copyOfProject = () => (knownCopy?.world === docs.world ? knownCopy : null);

const COPY_NOT_SAVE = 'Это не сохранение проекта: сохранить его можно через Ctrl+S.';

/** The time alone for a copy of today. */
function copyTime(at) {
  const isToday = new Date(at).toDateString() === new Date().toDateString();
  return isToday ? historyTime(at) : storedDate(at);
}

/**
 * What is known about the copy for recovery.
 * @returns {?{full: string, short: string, note: string, isBad: boolean}} null when there is nothing to tell yet
 */
function copyMark() {
  if (isProjectClosed || !docs.world) return null;
  const copy = copyOfProject();
  const holdsAll = copy?.revision === projectRevision;
  if (saveState === 'failed' && !holdsAll) return refusedMark(copy);
  if (!copy) return null;
  const [time, date] = [copyTime(copy.at), storedDate(copy.at)];
  const state = holdsAll
    ? `Копия для восстановления от ${date} лежит в этом браузере.`
    : `Последняя копия для восстановления: ${date}. Новые правки войдут в следующую.`;
  return {
    full: `Есть копия для восстановления, ${time}`,
    short: `Есть копия, ${time}`,
    note: `${tr(state)} ${tr(COPY_NOT_SAVE)}`,
    isBad: false,
  };
}
function refusedMark(copy) {
  if (!copy)
    return {
      full: 'Копии для восстановления нет',
      short: 'Копии нет',
      note: tr(
        `Браузер не дал записать копию для восстановления: нет места или хранение запрещено. Сохраните проект (Ctrl+S).`,
      ),
      isBad: true,
    };
  const time = copyTime(copy.at);
  return {
    full: `Новой копии нет, прежняя: ${time}`,
    short: `Прежняя копия, ${time}`,
    note: tr(
      `Браузер не дал записать новую копию для восстановления: нет места или хранение запрещено. Последняя известная копия: ${storedDate(copy.at)}, более поздних правок в ней нет. Сохраните проект (Ctrl+S).`,
    ),
    isBad: true,
  };
}

/* ---------- the header ---------- */

const LEGIBLE_NAME = 90; // px: a longer name of a map may end in an ellipsis, a shorter one is shown whole
let fittedFor = '';

const isCut = (element) => element.scrollWidth > element.clientWidth;
const isHeadFull = () => isCut($('header')) || isCut(document.querySelector('.headplace'));

/**
 * The line about the copy gives way first: the full text, the short one with the same time, or none. The state of the
 * project always stays whole.
 * @param {?{full: string, short: string}} copy
 */
function fitCopyLine(copy) {
  const line = $('fileState');
  if (!copy) {
    setHidden(line, true);
    fittedFor = '';
    return;
  }
  const [full, short] = [tr(copy.full), tr(copy.short)];
  const {fontMenu} = frameLayout.options;
  const size = [window.innerWidth, fontMenu, isRegion()];
  const wanted = [full, short, $('saveState').textContent, meta.name, ...size].join('\n');
  if (wanted === fittedFor) return; // measuring makes the browser lay the page out
  fittedFor = wanted;
  setHidden(line, false);
  setText(line, full);
  if (!isHeadFull() && !isCut($('mapName'))) return;
  setText(line, short);
  if (!isHeadFull() && (!isCut($('mapName')) || $('mapName').clientWidth >= LEGIBLE_NAME)) return;
  setText(line, '');
  setHidden(line, !copy.isBad); // «!» stays in sight
}

function syncSaveMarks() {
  const mark = saveMark();
  const copy = copyMark();
  setHidden($('saveState'), !mark);
  setText($('saveState'), tr(MARK_TEXTS[mark] || ''));
  $('saveState').dataset.mark = mark;
  $('fileState').classList.toggle('bad', !!copy?.isBad);
  fitCopyLine(copy);
  $('fileState').title = copy?.note || '';
  const isLineShown = !$('fileState').hidden;
  const notes = [`${tr(MARK_NOTES[mark])}. ${placeText()}`, isLineShown ? '' : copy?.note];
  $('saveState').title = mark ? notes.filter(Boolean).join('\n') : '';
  if (!$('projectModal').hidden) syncProjectDialog();
}
i18nHooks.push(() => active && syncSaveMarks());
