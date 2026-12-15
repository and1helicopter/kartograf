/* ================= Dialogs ================= */
function openModal(id){ $(id).hidden = false; const f = $(id).querySelector('button.primary'); if (f) f.focus(); }
function closeModals(){
  // the focus must not stay in a field of a closed dialog: shortcuts would go nowhere
  const f = document.activeElement; if (f && f.closest && f.closest('.modal')) f.blur();
  ['projectModal','newModal','exportModal','regionModal','setModal','guideModal'].forEach(id => $(id).hidden = true); pendingRect = null; if (askRes) askDone(false);
}
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModals);
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => { if (e.target === m) closeModals(); }));
// Before the open project is replaced (new map, example, opened file): asks when it has edits that are in no
// project file, and keeps a copy that «Вернуть прошлую карту» brings back. Resolves true when it is fine to go on.
let askRes = null;
function askDone(v){ $('askModal').hidden = true; const r = askRes; askRes = null; if (r) r(v); }
// one box for every question: a title, a text, an optional note, the name of the confirming button
function askBox(title, text, okLabel, hint, withSave){
  $('askTitle').textContent = title; $('askText').textContent = text; $('askHint').textContent = hint || ''; $('askHint').hidden = !hint; $('askGo').textContent = okLabel; $('askSave').hidden = !withSave;
  return new Promise(res => { askRes = res; $('askModal').hidden = false; $('askCancel').focus(); });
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

