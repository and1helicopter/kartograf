/* ================= Lists of projects: recent links, the library, copies for recovery ================= */
// Three lists that never mix: a link is not a project, and a copy is not a save. One window holds them side by side.
const PROJECT_PANES = {
  recent: {pane: 'recentPane', render: renderRecent},
  library: {pane: 'libraryPane', render: renderLibrary},
  recovery: {pane: 'recoveryPane', render: renderRecovery},
};
const newestFirst = (one, other) => other.at - one.at;

function showProjectPane(name) {
  for (const [id, {pane}] of Object.entries(PROJECT_PANES)) setHidden($(pane), id !== name);
  for (const button of $('projectsNav').children)
    button.setAttribute('aria-current', String(button.dataset.pane === name));
  $('projectsModal').querySelector('.dlgbody').scrollTop = 0;
  return PROJECT_PANES[name].render();
}

/** @param {'recent'|'library'|'recovery'} name */
async function openProjects(name) {
  openModal('projectsModal', $('projectsNav').querySelector(`[data-pane="${name}"]`));
  await showProjectPane(name);
}
for (const button of $('projectsNav').children)
  button.onclick = () => showProjectPane(button.dataset.pane);

/* ---------- a row ---------- */

function pictureElement(source) {
  const picture = document.createElement('span');
  picture.className = 'projpicture';
  if (typeof source !== 'string' || !source.startsWith('data:image/')) return picture;
  const image = document.createElement('img');
  image.alt = '';
  image.src = source;
  picture.append(image);
  return picture;
}

/**
 * @param {{name: string, note: string, picture: string, id: string}} about
 * @param {{label: string, run: () => void, isQuiet?: boolean}[]} actions
 */
function projectRow({name, note, picture, id}, actions) {
  const row = document.createElement('li');
  row.className = 'projrow';
  row.dataset.id = id;
  const title = document.createElement('b');
  title.dataset.noi18n = '';
  title.textContent = name;
  const about = document.createElement('small');
  about.dataset.noi18n = '';
  about.textContent = note;
  const text = document.createElement('span');
  text.className = 'projtext';
  text.append(title, about);
  row.append(pictureElement(picture), text, ...actions.map(rowButton));
  return row;
}
function rowButton({label, run, isQuiet}) {
  const button = document.createElement('button');
  button.className = isQuiet ? 'btn small quiet' : 'btn small';
  button.textContent = label;
  button.onclick = run;
  return button;
}

/** A list, or a line that says why there is none. */
function fillProjectList(list, rows, emptyText) {
  list.replaceChildren(...rows);
  if (rows.length) return;
  const line = document.createElement('li');
  line.className = 'hint';
  line.textContent = emptyText;
  list.append(line);
}

/** After a row has gone, the focus goes to the next one. */
function focusRowAt(list, index) {
  const rows = [...list.querySelectorAll('.projrow')];
  const row = rows[Math.min(index, rows.length - 1)];
  (row?.querySelector('button') || $('projectsNav').querySelector('[aria-current="true"]')).focus();
}
const rowIndex = (list, id) => [...list.children].findIndex((row) => row.dataset.id === id);

const NO_STORAGE = 'Браузер не даёт сайту хранить данные, поэтому списка нет';
const gridText = ({N: n, regions}) =>
  [n && `${n}²`, regions && `${tr('регионов')} ${regions}`].filter(Boolean).join(' · ');

/* ---------- recent ---------- */

const recentPlace = ({place: {kind, name, dir}}) =>
  [tr(PLACE_KINDS[kind]), dir?.name, kind === 'library' ? '' : name].filter(Boolean).join(' · ');

function recentRow(link) {
  const note = `${recentPlace(link)} · ${storedDate(link.at)}`;
  return projectRow({...link, note}, [
    {label: 'Открыть', run: () => openRecent(link)},
    {label: 'Убрать', isQuiet: true, run: () => dropRecent(link)},
  ]);
}

async function renderRecent() {
  let links = [];
  let isShut = false;
  try {
    links = (await listStored('recent')).sort(newestFirst);
  } catch {
    isShut = true; // the list says so
  }
  const empty =
    'Здесь появятся проекты, которые вы сохраните или откроете. Скачанные файлы сюда не попадают.';
  fillProjectList($('recentList'), links.map(recentRow), isShut ? NO_STORAGE : empty);
}

/** Says why an entry is still in its list. @returns {Promise<boolean>} */
async function isRemoved(name, id) {
  try {
    await removeStored(name, [id]);
    return true;
  } catch (error) {
    toast(FAILURE_TEXTS[causeOfFailure(error, true)]);
    return false;
  }
}

/** Removes the link only: the project stays where it is. */
async function dropRecent({id}) {
  const at = rowIndex($('recentList'), id);
  if (!(await isRemoved('recent', id))) return;
  await renderRecent();
  focusRowAt($('recentList'), at);
  syncStartRecent();
}

/** @returns {Promise<boolean>} whether the project was opened */
async function openRecent(link) {
  const {place} = link;
  try {
    if (place.kind === 'library') return await openFromLibrary(place.id);
    if (place.dir) await allowAccess(place.dir, 'read');
    const handle = place.dir ? await place.dir.getFileHandle(place.name) : place.handle;
    if (!handle) throw new DOMException('The link has no file', 'NotFoundError');
    await allowAccess(handle, 'read');
    return await readProjectFile(await handle.getFile(), {...place, handle});
  } catch (error) {
    showRecentProblem(link, causeOfFailure(error, place.kind === 'library'));
    return false;
  }
}

const OPEN_PROBLEMS = {
  ...FAILURE_TEXTS,
  refused: 'Браузер не дал прочитать этот файл.',
  space: 'Не удалось прочитать проект.',
  other: 'Не удалось прочитать проект.',
};
/** A link that does not open says why; the file may have been moved, so it can be found by hand. */
async function showRecentProblem(link, cause) {
  if (!$('recentList').offsetParent) await openProjects('recent');
  const row = $('recentList').querySelector(`[data-id="${link.id}"]`);
  if (!row) return;
  row.querySelector('.projproblem')?.remove();
  const problem = document.createElement('p');
  problem.className = 'projproblem';
  const text = document.createElement('span');
  text.setAttribute('role', 'status');
  text.textContent =
    link.place.kind === 'library' && cause === 'missing'
      ? 'Проекта больше нет в библиотеке.'
      : OPEN_PROBLEMS[cause];
  problem.append(text);
  if (link.place.kind !== 'library')
    problem.append(rowButton({label: 'Найти файл…', run: () => findRecentFile(link)}));
  row.append(problem);
  problem.querySelector('button')?.focus();
}
/** The link moves to the file that has been found; a file of another project gets a link of its own. */
const findRecentFile = (link) => openProjectFile(link);

/* ---------- library ---------- */

function libraryRow(entry) {
  const parts = [storedDate(entry.at), gridText(entry), formatMegabytes(entry.size || 0)];
  return projectRow({...entry, note: parts.filter(Boolean).join(' · ')}, [
    {label: 'Открыть', run: () => openLibraryEntry(entry)},
    {label: 'Удалить…', isQuiet: true, run: () => deleteLibraryEntry(entry)},
  ]);
}

async function renderLibrary() {
  let entries = [];
  let isShut = false;
  try {
    entries = (await listStored('library')).sort(newestFirst);
  } catch {
    isShut = true; // the list says so
  }
  const empty =
    'Библиотека пуста. Проект попадает сюда, если при сохранении выбрать «Библиотека этого браузера».';
  fillProjectList($('libraryList'), entries.map(libraryRow), isShut ? NO_STORAGE : empty);
  await syncStorageUsed($('libraryUsed'));
}

async function syncStorageUsed(line) {
  const used = await storageUsed();
  setHidden(line, !used);
  if (used)
    setText(
      line,
      `Картограф занимает в браузере ${formatMegabytes(used.usage)} из ${formatMegabytes(used.quota)}`,
    );
}

async function openLibraryEntry(entry) {
  try {
    await openFromLibrary(entry.id);
  } catch (error) {
    toast(OPEN_PROBLEMS[causeOfFailure(error, true)]);
    renderLibrary();
  }
}

async function deleteLibraryEntry({id, name}) {
  const text = `Проект «${name}» пропадёт из этого браузера. Файлы на диске останутся.`;
  if (!(await askBox('Удалить проект из библиотеки?', text, 'Удалить'))) return;
  const at = rowIndex($('libraryList'), id);
  if (!(await isRemoved('library', id))) return;
  await renderLibrary();
  focusRowAt($('libraryList'), at);
}
