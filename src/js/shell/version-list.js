/* ================= Panel «История и версии», tab «Версии» ================= */
let shownVersion = ''; // the id of the version whose comparison is open

/** Asks for a name over whatever is open. @returns {Promise<?string>} null: cancelled */
async function askName({title, value, goText, maxLength}) {
  setText($('nameTitle'), title);
  setText($('nameGo'), goText);
  $('nameText').maxLength = maxLength;
  $('nameText').value = value;
  const answer = askAbove('nameModal', {focus: $('nameText')});
  $('nameText').select();
  return answer;
}
$('nameForm').onsubmit = (e) => {
  e.preventDefault();
  const name = $('nameText').value.trim();
  if (name) answerQuestion('nameModal', name);
  else $('nameText').focus();
};
$('nameCancel').onclick = () => answerQuestion('nameModal', null);

function freeVersionName() {
  const names = new Set(versionList().map(({name}) => name));
  let number = versionList().length + 1;
  while (names.has(`${tr('Версия')} ${number}`)) number++;
  return `${tr('Версия')} ${number}`;
}

/** @returns {string} why no version can be made now */
const versionBlock = () =>
  (stroke && 'Сначала закончите мазок') ||
  (isProjectClosed && 'Проект закрыт') ||
  projectBlock()?.reason ||
  '';

async function askVersion() {
  const blocked = versionBlock();
  if (blocked) {
    toast(blocked);
    return;
  }
  const name = await askName({
    title: 'Снимок версии',
    value: freeVersionName(),
    goText: 'Создать',
    maxLength: MAX_VERSION_NAME,
  });
  if (!name || versionBlock()) return;
  const version = await createVersion(name);
  renderVersions();
  if (version) toast(`Версия создана: ${name}`);
}
$('versionNew').onclick = askVersion;

/* ---------- the list ---------- */

function versionRow(version) {
  const {id, name, picture, isAuto, at} = version;
  const row = document.createElement('li');
  row.dataset.version = id;
  const open = document.createElement('button');
  open.className = 'steprow versionrow';
  open.setAttribute('aria-expanded', String(shownVersion === id));
  open.title = 'Показать отличия от открытой карты';
  const about = document.createElement('span');
  about.className = 'about';
  about.append(labelElement([{text: name, isUser: true}]));
  about.append(smallNote([storedDate(at), gridText(version)].join(' · '), true));
  if (isAuto) about.append(smallNote('сделана сама перед возвратом'));
  open.append(pictureElement(picture), about);
  open.onclick = () => toggleVersion(version);
  row.append(
    open,
    dotsButton('Действия с версией', () => versionItems(version)),
  );
  return row;
}

function renderVersions() {
  if (!$('versionList').offsetParent && historyPane !== 'historyVersions') return;
  const at = document.activeElement?.closest?.('#versionList li')?.dataset.version;
  const isMenu = document.activeElement?.matches?.('.panebtn');
  const details = $('versionList').querySelector('.copydetails');
  const list = [...versionList()].sort(newestFirst);
  if (list.length) $('versionList').replaceChildren(...list.map(versionRow));
  else fillProjectList($('versionList'), [], 'Версий пока нет');
  const row = versionRowOf(at);
  if (row) row.querySelector(isMenu ? '.panebtn' : 'button').focus({preventScroll: true});
  if (details) versionRowOf(shownVersion)?.append(details);
}
const versionRowOf = (id) => (id ? $('versionList').querySelector(`[data-version="${id}"]`) : null);

function versionItems(version) {
  const locked = historyBlock() || editBlock()?.reason || '';
  return [
    {
      label: 'Сравнить на карте',
      blocked: compareBlock(),
      run: () => openCompare({version}),
    },
    {label: 'Показать отличия списком', run: () => toggleVersion(version, true)},
    {label: 'Открыть копией', run: () => openVersion(version)},
    {label: 'Вернуться к версии…', blocked: locked, run: () => returnToVersion(version)},
    '',
    {label: 'Переименовать…', run: () => renameVersion(version)},
    {label: 'Удалить…', run: () => deleteVersion(version)},
  ];
}

/* ---------- actions ---------- */

/** @returns {Promise<?object>} the project of a version; says why there is none */
async function versionContents(version) {
  try {
    const data = await loadVersion(version);
    const project = data?.docs && versionProject(data);
    if (project) return project;
  } catch {
    // told below
  }
  toast('Версию не удалось прочитать. В списке она осталась');
  return null;
}

async function toggleVersion(version, isOpened = shownVersion !== version.id) {
  $('versionList').querySelector('.copydetails')?.remove();
  shownVersion = isOpened ? version.id : '';
  for (const row of $('versionList').children)
    row
      .querySelector('.versionrow')
      ?.setAttribute('aria-expanded', String(row.dataset.version === shownVersion));
  if (!shownVersion) return;
  const project = await versionContents(version);
  if (!project || shownVersion !== version.id) return;
  saveActive();
  const box = document.createElement('div');
  box.className = 'copydetails';
  const parts = projectDifferences(docs, project);
  box.append(cardTitle('В версии, если сравнить с открытой картой'), ...parts);
  const lost = lostLinksText(project.regions);
  if (lost) box.append(smallNote(lost));
  $('versionList').querySelector('.copydetails')?.remove();
  versionRowOf(version.id)?.append(box);
}

async function openVersion(version) {
  const project = await versionContents(version);
  if (project) await openApart(project);
}

/** The present state is kept twice: as a version of its own and as a copy for recovery. */
async function returnToVersion(version) {
  if (!mayChangeHistory() || !mayStartProjectTask()) return;
  const {world} = docs;
  const project = await versionContents(version);
  if (!project || !(await backupBefore('Возврат к версии'))) return;
  const kept = await createVersion(
    `${tr('До возврата')}: ${version.name}`.slice(0, MAX_VERSION_NAME),
    true,
  );
  // the map may have been changed or replaced while the browser was writing
  if (!kept || docs.world !== world || !mayChangeHistory() || !mayStartProjectTask()) return;
  const lost = lostLinksText(project.regions);
  returnProject(version.name, project);
  shownVersion = '';
  renderHistory();
  const done =
    'Карта вернулась к версии. Отмена вернёт землю и объекты, а прежние название, размеры и виды — в версии «До возврата»';
  toast(joinProblems(done, lost));
}

async function renameVersion(version) {
  if (!mayEditProject()) return;
  const name = await askName({
    title: 'Название версии',
    value: version.name,
    goText: 'Переименовать',
    maxLength: MAX_VERSION_NAME,
  });
  if (!name || name === version.name || !versionList().includes(version)) return;
  if (!mayEditProject()) return;
  version.name = name;
  scheduleSave(false);
  renderVersions();
}

async function deleteVersion(version) {
  if (!mayEditProject()) return;
  const text = `Версия «${version.name}» пропадёт из проекта. Открытая карта не изменится.`;
  if (!(await askBox('Удалить версию?', text, 'Удалить'))) return;
  const state = projectState();
  if (!state.versions.includes(version) || !mayEditProject()) return;
  state.versions = state.versions.filter((one) => one !== version);
  scheduleSave(false);
  renderVersions();
  ($('versionList').querySelector('button') || $('versionNew')).focus();
}
