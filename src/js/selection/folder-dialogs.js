/* ================= Folders: names and places asked from the person ================= */

/** «Дворы / Северные»: a folder is told from others with the same name. */
const folderPath = (folder) =>
  foldersUpFrom(folder)
    .map(({name}) => name)
    .reverse()
    .join(' / ');

async function askNewFolder(parent = null) {
  if (!mayChangeFolders([parent])) return;
  const doc = active;
  const name = await askName({
    ...{title: 'Новая папка', value: freeFolderName(), goText: 'Создать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (!name || active !== doc) return;
  const outer = parent && livingFolder(parent); // an undo or a task may have taken it away meanwhile
  if (parent && !outer) return;
  const folder = createFolder(name, outer);
  if (folder) showFolderInTree(folder);
}
async function askFolderName(folder) {
  if (!mayChangeFolders([folder])) return;
  const doc = active;
  const name = await askName({
    ...{title: 'Название папки', value: folder.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name && active === doc) renameFolder(folder, name);
}

const NEW_FOLDER = 'new';

/** Offers the places for some objects or a folder. @returns {Folder[]} */
function fillFolderSelect({refs, folder}) {
  const places = allFolders().filter(
    (one) => !one.filter && !(folder && isFolderInside(one, folder)),
  );
  const option = (one) => {
    const item = new Option(folderPath(one), one.id);
    item.dataset.noi18n = '';
    return item;
  };
  $('folderSelect').replaceChildren(
    new Option('Без папки', ''),
    ...places.map(option),
    ...(folder ? [] : [new Option('Новая папка…', NEW_FOLDER)]),
  );
  const now = folder ? parentOfFolder(folder) : refs.length && folderOfRecord(refs[0].record);
  $('folderSelect').value = now?.id || (places.length || folder ? '' : NEW_FOLDER);
  $('folderName').value = freeFolderName();
  return places;
}

/** Shows what the chosen place means. @returns {string} the numbers for the game among it */
function showFolderPlace({refs, folder}, place) {
  const {free, locked} = splitLocked(presentRefs(refs));
  const numbers = gameText(folder ? gameAfterMove(folder, place) : gameAfterRefs(free, place));
  const counted =
    `Можно перенести: ${free.length}` + (locked.length ? `, заблокировано ${locked.length}` : '');
  setText($('folderCount'), [!folder && counted, numbers].filter(Boolean).join('. '));
  setHidden($('folderNameField'), $('folderSelect').value !== NEW_FOLDER);
  return numbers;
}

/** «В папку…» for objects, or for a folder. @param {{refs?: Ref[], folder?: ?Folder}} what */
async function askFolderFor({refs = [], folder = null}) {
  if (!mayEdit()) return;
  const doc = active;
  const select = $('folderSelect');
  const places = fillFolderSelect({refs, folder});
  const chosenPlace = (id) => places.find((one) => one.id === id) || null;
  let shown = '';
  select.onchange = () => (shown = showFolderPlace({refs, folder}, chosenPlace(select.value)));
  select.onchange();
  const answer = await askAbove('folderModal', {focus: select});
  if (answer === null || active !== doc) return;
  const {id, name} = answer;
  if (folder) moveFolder(folder, chosenPlace(id), shown);
  else if (id === NEW_FOLDER) moveRefs(refs, null, {newName: name || freeFolderName(), shown});
  else moveRefs(refs, chosenPlace(id), {shown});
}
$('folderForm').onsubmit = (e) => {
  e.preventDefault();
  const answer = {id: $('folderSelect').value, name: cleanFolderName($('folderName').value)};
  answerQuestion('folderModal', answer);
};
$('folderCancel').onclick = () => answerQuestion('folderModal', null);
