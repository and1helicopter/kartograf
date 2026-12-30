/* ================= Dialogs ================= */
const DIALOGS = ['projectModal', 'newModal', 'exportModal', 'regionModal', 'setModal', 'guideModal'];
const FOCUSABLE = 'button, input, select, textarea, summary, a[href], [tabindex="0"]';
let dialogOpener = null; // what had the focus before the dialog: it gets the focus back

/** Opens a dialog; the focus goes to `focus`, or else to the main button. */
function openModal(id, focus){
  const dialog = $(id);
  if (dialog.hidden) dialogOpener = focusedControl();
  dialog.hidden = false;
  bringPageForward();
  (focus || dialog.querySelector('button.primary'))?.focus({preventScroll: true});
}
function focusedControl(){
  const at = document.activeElement;
  return at && at !== document.body && !at.closest('.modal') ? at : null;
}
function closeModals(){
  // the focus must not stay in a field of a closed dialog: shortcuts would go nowhere
  const isInside = document.activeElement?.closest('.modal');
  if (isInside) document.activeElement.blur();
  const wasOpen = DIALOGS.some(id => !$(id).hidden);
  DIALOGS.forEach(id => $(id).hidden = true);
  pendingRect = null;
  if (askRes) askDone(false);
  if (wasOpen) returnFocus(dialogOpener, {isFromDialog: true});
  if (wasOpen) dialogOpener = null;
}
/** Esc and a press beside the dialog: a question lies above another dialog and closes alone. */
function closeTopModal() {
  if (askRes) askDone(false);
  else closeModals();
}
// Tab goes round inside the open dialog; the question lies above the others
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const dialog = [...document.querySelectorAll('.modal:not([hidden])')].at(-1);
  if (!dialog) return;
  const stops = [...dialog.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.offsetParent && isTabStop(el));
  const at = stops.indexOf(document.activeElement), next = e.shiftKey ? at - 1 : at + 1;
  if (at >= 0 && next >= 0 && next < stops.length) return;
  e.preventDefault();
  stops.at(e.shiftKey ? -1 : 0)?.focus();
});
// of a group of radio buttons Tab stops only at the chosen one
const isTabStop = (el) => el.type !== 'radio' || el.checked;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModals);
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => { if (e.target === m) closeTopModal(); }));
// Before the open project is replaced (new map, example, opened file): asks when it has edits that are in no
// project file, and keeps a copy that «Вернуть прошлую карту» brings back. Resolves true when it is fine to go on.
let askRes = null;
let askOpener = null;
function askDone(v){
  const r = askRes; askRes = null; $('askModal').hidden = true;
  returnFocus(askOpener, {isFromDialog: true});
  askOpener = null; if (r) r(v);
}
// one box for every question: a title, a text, an optional note, the name of the confirming button
function askBox(title, text, okLabel, hint, withSave){
  $('askTitle').textContent = title; $('askText').textContent = text; $('askHint').textContent = hint || ''; $('askHint').hidden = !hint; $('askGo').textContent = okLabel; $('askSave').hidden = !withSave;
  bringPageForward();
  return new Promise(res => { askRes = res; askOpener = document.activeElement; $('askModal').hidden = false; $('askCancel').focus(); });
}
async function replaceOk(){
  if (!fileDirty) return true;
  if (!(await askBox('Заменить текущую карту?', 'В текущей карте есть правки, которых нет в файле проекта. Она будет заменена вместе со всеми регионами.', 'Заменить', 'Заменённая карта останется в этом браузере: «Новая карта» → «Прошлые карты».', true))) return false;
  if (await keepPrevious()) return true;
  // the browser refused to keep the outgoing map: replacing it now would lose it
  return askBox('Прошлую карту не удалось сохранить', 'Браузер не дал сохранить заменяемую карту: нет места или хранение запрещено. Если заменить её сейчас, вернуть её будет нельзя.', 'Всё равно заменить', 'Надёжнее сначала нажать «Отмена» и сохранить проект в файл.');
}
$('askCancel').onclick = () => askDone(false);
$('askGo').onclick = () => askDone(true);
$('askSave').onclick = async () => { if (await saveProject()) askDone(true); };

