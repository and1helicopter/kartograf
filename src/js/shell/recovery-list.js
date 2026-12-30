/* ================= «Восстановление»: copies beside the last save by hand, what differs, opening a copy ================= */
const COPY_KINDS = {
  auto: 'Автоматическая копия',
  before: 'Копия перед операцией',
  emergency: 'Аварийная копия',
  tab: 'Из другой вкладки',
  old: 'Старый проект до преобразования',
  replaced: 'Заменённая карта',
};
let shownCopy = ''; // the id of the copy whose details are open

const COPY_LACKS = {steps: 'не вся история шагов', branches: 'только карта, без истории и веток'};

/** @typedef {{id: string, kind: string, name: string, at: number, isKept: boolean, lack: CopyLack}} CopyEntry */

/** Both databases; a refusal of one does not hide the copies of the other. */
async function listCopies() {
  const kept = (await keptList()).map((entry) => ({
    ...entry,
    id: entry.key,
    kind: 'replaced',
    isKept: true,
  }));
  let copies = [];
  let isShut = false;
  try {
    copies = await listStored('copies');
  } catch {
    isShut = true; // the list says so when it has nothing else to show
  }
  return {entries: [...copies, ...kept].sort(newestFirst), isShut};
}

const readCopy = ({id, isKept}) => (isKept ? idbGet(id) : readStored('data', id));

/* ---------- the list ---------- */

const quoted = (name) => `«${name}»`;
function savedLine() {
  if (isProjectClosed) return tr('Проект закрыт');
  const {savedAt} = projectState();
  const name = quoted(docs.world.name);
  return savedAt
    ? `${tr('Последнее сохранение проекта')} ${name}: ${placeText()}`
    : `${tr('Проект')} ${name} ${tr('ещё не сохраняли')}`;
}

function copyRow(entry) {
  const {id, kind, reason, at, size, lack} = entry;
  const kindText = [tr(COPY_KINDS[kind] || COPY_KINDS.auto), reason && tr(reason)];
  const parts = [kindText.filter(Boolean).join(': '), storedDate(at), gridText(entry)];
  parts.push(size ? formatMegabytes(size) : '', COPY_LACKS[lack] ? tr(COPY_LACKS[lack]) : '');
  const row = projectRow({...entry, note: parts.filter(Boolean).join(' · ')}, [
    {label: 'Открыть копией', run: () => openCopy(entry, true)},
    {label: 'Подробнее', isQuiet: true, run: () => toggleCopy(entry)},
  ]);
  row.querySelectorAll('button')[1].setAttribute('aria-expanded', String(shownCopy === id));
  return row;
}

async function renderRecovery() {
  setText($('recoverySaved'), savedLine());
  const note = copyMark()?.note || ''; // the copy that is no entry of the list
  setText($('recoveryCopy'), note);
  setHidden($('recoveryCopy'), !note);
  const {entries, isShut} = await listCopies();
  const rows = entries.map(copyRow);
  fillProjectList($('recoveryList'), rows, isShut ? NO_STORAGE : 'Других копий пока нет');
  const open = entries.find(({id}) => id === shownCopy);
  if (open) await showCopyDetails(open);
}

const copyRowOf = (id) =>
  [...$('recoveryList').children].find((row) => row.dataset.id === id) || null;

async function toggleCopy(entry) {
  const was = shownCopy;
  copyRowOf(was)?.querySelector('.copydetails')?.remove();
  copyRowOf(was)?.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
  shownCopy = was === entry.id ? '' : entry.id;
  if (!shownCopy) return;
  copyRowOf(entry.id)?.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'true');
  await showCopyDetails(entry);
}

/* ---------- what differs ---------- */

/**
 * The last save by hand at the place that the copy was made at, when it can be read without a question. The id of the
 * document is not enough: a project saved under another name has the same one.
 * @param {object} copy the project of the copy
 * @returns {Promise<?{project: object, title: string}>}
 */
async function lastSaveOf({world, placeKey}) {
  const isOpen = docs.world.id === world.id;
  try {
    const place = placeKey && (await placeOfKey(placeKey));
    let text = '';
    if (place?.kind === 'library') text = await readStored('data', place.id);
    else if (place?.handle && (await isReadable(place.handle)))
      text = await (await place.handle.getFile()).text();
    const project = text ? parseProject(JSON.parse(text)) : null;
    if (project?.world.id === world.id) return {project, title: SAVE_TITLE}; // or another project lies there by now
  } catch {
    // a save that cannot be read now is no reason to show nothing: the open map is compared instead
  }
  if (!isOpen || isProjectClosed) return null;
  saveActive();
  return {project: docs, title: 'В копии, если сравнить с открытой картой'};
}
async function placeOfKey(key) {
  const {place} = projectState();
  if (place?.key === key) return place;
  return (await listStored('recent')).find((link) => link.place.key === key)?.place;
}
const SAVE_TITLE = 'В копии, если сравнить с последним сохранением';
const isReadable = async (handle) =>
  !handle.queryPermission || (await handle.queryPermission({mode: 'read'})) === 'granted';

/** The share of the ground that differs, 0..1. Heights are compared in the half metres of a file. */
function changedShare(one, other) {
  let count = 0;
  for (let i = 0; i < one.elev.length; i++)
    if (
      one.biome[i] !== other.biome[i] ||
      Math.round(one.elev[i] * 2) !== Math.round(other.elev[i] * 2)
    )
      count++;
  return count / one.elev.length;
}
function shareText(share) {
  if (!share) return 'Земля одинаковая.';
  const percent = share >= 0.001 ? localNumber(Math.round(share * 1000) / 10) : tr('меньше 0,1');
  return `Земля отличается на ${percent} % карты.`;
}

/** Stored atlases of older builds lack fields that an open document has. */
const evenTexts = (doc) => fieldTexts(doc === active ? doc : {...doc, atlas: evenAtlas(doc)});
function evenAtlas({atlas, kind, N: n}) {
  const holder = {atlas: structuredClone(atlas), kind, N: n};
  normalizeArtwork(holder);
  return holder.atlas;
}

/** The differences of one document. @returns {Node[]} */
function docDifferences(before, copy) {
  if (before.N !== copy.N)
    return [cardText(`Сетка другая: ${copy.N}² вместо ${before.N}², землю не сравнить.`)];
  const ops = opsBetween(evenTexts(before), evenTexts(copy));
  const parts = [cardText(shareText(changedShare(before, copy)))];
  parts.push(ops.length ? cardList(kindRows(ops)) : cardText('Объекты одинаковые.'));
  return parts;
}

function projectDifferences(before, copy) {
  const all = ({world, regions}) => [world, ...regions];
  const parts = [];
  for (const doc of all(copy)) {
    const same = doc.kind === 'world' ? before.world : all(before).find(({id}) => id === doc.id);
    if (copy.regions.length) parts.push(labelElement([{text: doc.name, isUser: true}]));
    if (same) parts.push(...docDifferences(same, doc));
    else parts.push(cardText('Этого региона там нет.'));
  }
  const gone = before.regions.filter(({id}) => !copy.regions.some((one) => one.id === id));
  if (gone.length)
    parts.push(
      labelElement([
        {text: 'Нет регионов:'},
        {text: gone.map(({name}) => quoted(name)).join(', '), isUser: true},
      ]),
    );
  return parts;
}

/** Lines that were being drawn and jobs that were running when the copy was made. @returns {Node[]} */
function unfinishedParts({session, world, regions}) {
  const drafts = (session?.drafts || []).map(({kind, pts, doc: id}) => {
    const doc = [world, ...regions].find((one) => one.id === id);
    const pieces = [{text: `${toolLabel(toolById(kind))}: начато, точек ${pts.length}`}];
    if (doc && regions.length) pieces.push({text: quoted(doc.name), isUser: true});
    return labelElement(pieces);
  });
  const tasks = (session?.tasks || []).map((name) =>
    labelElement([{text: name}, {text: '— задача не закончена, начните её заново'}]),
  );
  const rows = [...drafts, ...tasks];
  return rows.length ? [cardTitle('Не закончено'), cardList(rows)] : [];
}

async function showCopyDetails(entry) {
  const box = document.createElement('div');
  box.className = 'copydetails';
  box.append(cardText('Сравниваю…'));
  const row = copyRowOf(entry.id);
  row?.querySelector('.copydetails')?.remove();
  row?.append(box);
  const parts = await copyDetails(entry);
  if (shownCopy === entry.id) box.replaceChildren(...parts, copyActions(entry));
}

/** @returns {Promise<Node[]>} */
async function copyDetails(entry) {
  try {
    const copy = projectOfRecord(await readCopy(entry));
    if (!copy) return [cardText('Копия повреждена, открыть её нельзя.')];
    const saved = await lastSaveOf(copy);
    const parts = saved
      ? [cardTitle(saved.title), ...projectDifferences(saved.project, copy)]
      : [cardText('Последнее сохранение этого проекта недоступно, сравнить не с чем.')];
    return [...parts, ...unfinishedParts(copy)];
  } catch (error) {
    return [cardText(OPEN_PROBLEMS[causeOfFailure(error, true)])];
  }
}

function copyActions(entry) {
  const row = document.createElement('div');
  row.className = 'row';
  row.append(
    rowButton({label: 'Открыть вместо текущего', run: () => openCopy(entry, false)}),
    rowButton({label: 'Удалить…', isQuiet: true, run: () => deleteCopy(entry)}),
  );
  return row;
}

/* ---------- opening and deleting ---------- */

/**
 * Opens a copy; the copy itself stays in the list.
 * @param {CopyEntry} entry
 * @param {boolean} isApart as a project of its own, without a place. Otherwise the copy takes the place of the open
 *   project when it is the same project and was made at that very place, and the next save goes there
 */
async function openCopy(entry, isApart) {
  let project = null;
  try {
    project = projectOfRecord(await readCopy(entry));
  } catch {
    // told below, like a copy that is damaged
  }
  if (!project) {
    toast('Копию не удалось прочитать. Она осталась в списке');
    return;
  }
  if (isApart) {
    await openApart(project, entry.isKept ? entry.id : '');
    return;
  }
  if (!(await replaceOk({spared: entry.isKept ? entry.id : ''}))) return;
  const {place, savedAt} = projectState();
  // another project may lie at the place of the copy by now: the place and its stamp belong to that one
  const isOwnWorld = docs.world.id === project.world.id;
  const isOwnPlace = !isProjectClosed && !!place?.key && place.key === project.placeKey;
  const isSame = isOwnWorld && isOwnPlace;
  closeModals();
  const problem = showProjectOf(project);
  if (isSame) Object.assign(projectState(), {place, savedAt});
  $('banner').hidden = true;
  scheduleSave();
  let text = 'Проект открыт из копии';
  if (isOwnPlace && !isOwnWorld) text = TAKEN_TEXT;
  else if (isOwnWorld && place && !isSame) text = SIBLING_TEXT;
  toast(problem && text === TAKEN_TEXT ? `${tr(problem)}. ${tr(text)}` : problem || text);
}
const SIBLING_TEXT =
  'Проект открыт из копии. Она сделана не для нынешнего места проекта, поэтому Ctrl+S спросит, куда сохранить';

const TAKEN_TEXT =
  'Проект открыт из копии. На его прежнем месте теперь другой проект, поэтому Ctrl+S спросит, куда сохранить';

/** Opens a stored project under a name of its own and without a place: its source and the last save stay as they are. */
async function openApart(project, spared = '') {
  if (!(await replaceOk({spared}))) return;
  project.world.name = `${project.world.name} ${tr('(копия)')}`;
  closeModals();
  const problem = showProjectOf(project);
  $('banner').hidden = true;
  scheduleSave();
  toast(problem || 'Открыта копия. Прежнее сохранение не изменилось');
}

/** Opens what a record holds, together with its views, tools and started lines. @returns {string} what went wrong */
function showProjectOf(project) {
  const {regions, active: open, session} = project;
  // the originals of both stay protected: the next save may lead to either of them. What lies at the place of the open
  // project is known from it, whatever was there when the copy was made
  const {place, unread: opened} = projectState();
  const older = (project.unread || []).filter(({key}) => !key || key !== place?.key);
  const unread = joinUnread(opened, older);
  const problem = openProject(project);
  projectState().unread = unread;
  if (regions[open]) activate(regions[open]);
  putSessionBack(session);
  return problem;
}

async function deleteCopy(entry) {
  const text = `Копия «${entry.name}» пропадёт из этого браузера. Проекты и сохранённые файлы останутся.`;
  if (!(await askBox('Удалить копию?', text, 'Удалить'))) return;
  const at = rowIndex($('recoveryList'), entry.id);
  try {
    if (entry.isKept) await dropKept(entry.id);
    else await removeStored('copies', [entry.id]);
  } catch (error) {
    toast(`Копия осталась в списке. ${tr(FAILURE_TEXTS[causeOfFailure(error, true)])}`);
    return;
  }
  shownCopy = '';
  await renderRecovery();
  focusRowAt($('recoveryList'), at);
}
