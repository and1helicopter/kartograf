/* ================= Dialogs ================= */
const DIALOGS = ['projectModal', 'newModal', 'exportModal', 'regionModal', 'setModal', 'guideModal', 'projectsModal', 'areaModal', 'heightModal', 'linkModal', 'imageModal'];
const FOCUSABLE = 'button, input, select, textarea, summary, a[href], [tabindex="0"]';
let dialogOpener = null; // what had the focus before the dialog: it gets the focus back

/** Opens a dialog; the focus goes to `focus`, or else to the main button. */
function openModal(id, focus){
  const dialog = $(id);
  if (dialog.hidden) dialogOpener = focusedControl();
  dialog.hidden = false;
  if (topQuestion()) return; // it lies above and keeps the focus
  bringPageForward();
  (focus || dialog.querySelector('button.primary'))?.focus({preventScroll: true});
}
function focusedControl(){
  const at = document.activeElement;
  return at && at !== document.body && !at.closest('.modal:not(#startPage)') ? at : null;
}
function closeModals(){
  // the focus must not stay in a field of a closed dialog: shortcuts would go nowhere
  const isInside = document.activeElement?.closest('.modal');
  const wasOpen = DIALOGS.some(id => !$(id).hidden);
  if (isInside && wasOpen) document.activeElement.blur();
  DIALOGS.forEach(id => $(id).hidden = true);
  pendingRect = null;
  forgetLinkWork();
  answerAllQuestions();
  if (wasOpen) returnFocus(dialogOpener, {isFromDialog: true});
  if (wasOpen) dialogOpener = null;
}
/** Esc and a press beside the dialog: a question lies above another dialog and closes alone. */
function closeTopModal() {
  if (topQuestion()) answerQuestion(topQuestion().id, null);
  else if (isStartShown() && DIALOGS.every(id => $(id).hidden)) goOnFromStart();
  else closeModals();
}
// Tab goes round inside the open dialog; the question lies above the others
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const dialog = topDialog();
  if (!dialog) return;
  const stops = [...dialog.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.offsetParent && isTabStop(el));
  const at = stops.indexOf(document.activeElement), next = e.shiftKey ? at - 1 : at + 1;
  if (at >= 0 && next >= 0 && next < stops.length) return;
  e.preventDefault();
  stops.at(e.shiftKey ? -1 : 0)?.focus();
});
// of a group of radio buttons Tab stops only at the chosen one
function isTabStop(el) {
  if (el.type !== 'radio' || el.checked) return true;
  const group = [...document.getElementsByName(el.name)];
  if (group.some(({checked}) => checked)) return false;
  // nothing is chosen yet: the group is one stop all the same
  return group.includes(document.activeElement) ? el === document.activeElement : el === group[0];
}
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModals);
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'startPage') closeTopModal(); }));
