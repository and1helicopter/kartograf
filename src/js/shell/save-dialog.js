/* ================= Dialogs of saving: where to, and what to do after a failure ================= */
const MAX_FILE_NAME = 120;
const SAVE_WAY_KEY = 'kartograf.saveWay';
const SAVE_TITLES = {'': 'Сохранить проект', as: 'Сохранить как', copy: 'Сохранить копию'};
const SAVE_NOTES = {
  '': 'Место запомнится: следующий Ctrl+S запишет туда же без вопросов.',
  as: 'Проект переедет на новое место. Прежний файл останется как есть.',
  copy: 'Копия ляжет отдельно. Место, название и метка проекта не изменятся.',
};
const SAVE_WAYS = [
  {
    id: 'file',
    name: 'Файл на диске',
    note: 'Вы выбираете имя и папку. Картограф увидит, что запись закончена.',
  },
  {id: 'folder', name: 'Папка', note: 'Файл с названием карты в выбранной папке.'},
  {
    id: 'library',
    name: 'Библиотека этого браузера',
    note: 'Проект останется в этом браузере. Если очистить данные сайта, он пропадёт.',
  },
  {
    id: 'download',
    name: 'Скачать файл',
    note: 'Файл уйдёт в загрузки. Чем закончилось скачивание, браузер не сообщает.',
  },
];
const NO_PICKER = 'Этот браузер не даёт страницам писать в файлы и папки: это умеют Chrome и Edge';
const FOLDER_FIRST =
  'Сначала папка, потом имя файла. Окно «Сохранить» могло бы очистить исходный проект с непрочитанной историей.';
const NO_FOLDER =
  'Окно «Сохранить» могло бы очистить исходный проект с непрочитанной историей, а выбирать папки этот браузер не даёт. Выберите библиотеку или скачивание.';
let isStorageShut = false; // the database has refused; read when the dialog opens

/** @returns {string} why a way cannot be used here; empty when it can */
function wayBlock(id) {
  if (id === 'file' && hasUnread() && hasPicker('file'))
    return hasPicker('folder') ? '' : NO_FOLDER;
  if (id === 'file' || id === 'folder') return hasPicker(id) ? '' : NO_PICKER;
  return id === 'library' && isStorageShut ? FAILURE_TEXTS.storage : '';
}

function lastSaveWay() {
  try {
    return localStorage.getItem(SAVE_WAY_KEY);
  } catch {
    return null; // storage is optional: the first way that works gets the focus
  }
}
function rememberSaveWay(id) {
  try {
    localStorage.setItem(SAVE_WAY_KEY, id);
  } catch {
    // storage is optional: the next dialog begins with the usual way
  }
}

/**
 * Asks where to write. The browser opens its own window only straight from a press, so the place is picked here.
 * @param {''|'as'|'copy'} way
 * @param {{notes: string[]}} prepared what the person has to know about the contents
 * @returns {Promise<?SavePlace>}
 */
async function askSavePlace(way, {notes}) {
  isStorageShut = !(await canUseProjectsDb());
  setText($('saveTitle'), SAVE_TITLES[way]);
  setText($('saveNote'), SAVE_NOTES[way]);
  $('saveContents').replaceChildren(...notes.map(cardText));
  setText($('saveProblem'), '');
  const answer = askAbove('saveModal');
  renderSaveWays();
  return answer;
}

async function canUseProjectsDb() {
  try {
    (await openProjectsDb()).close();
    return true;
  } catch {
    return false; // the way is then shown with the reason
  }
}

function renderSaveWays() {
  const last = lastSaveWay();
  const rows = SAVE_WAYS.map(({id, name, note}) => {
    const blocked = wayBlock(id);
    const row = document.createElement('button');
    row.className = 'opt saveway';
    row.dataset.way = id;
    row.setAttribute('aria-disabled', String(!!blocked));
    const title = document.createElement('b');
    title.textContent = name;
    const about = document.createElement('span');
    const isFolderFirst = id === 'file' && hasUnread();
    about.textContent = blocked || (isFolderFirst ? FOLDER_FIRST : note);
    row.append(title, about);
    row.onclick = () => (blocked ? setText($('saveProblem'), blocked) : chooseSaveWay(id));
    return row;
  });
  $('saveWays').replaceChildren(...rows);
  const usable = rows.filter((row) => row.getAttribute('aria-disabled') === 'false');
  (usable.find((row) => row.dataset.way === last) || usable[0])?.focus();
}

async function chooseSaveWay(id) {
  const name = offeredFileName();
  let place = {kind: id, name};
  if (id === 'library') place.name = docs.world.name;
  if (id === 'file' || id === 'folder') {
    const isNamed = id === 'file' && hasUnread();
    const isFile = id === 'file' && !isNamed;
    const options = isFile ? {suggestedName: name, types: PROJECT_TYPES} : {mode: 'readwrite'};
    try {
      const {handle, isRefused} = await pickFromDisk(isFile ? 'file' : 'folder', options);
      if (isRefused) {
        setText(
          $('saveProblem'),
          'Браузер не разрешил этой странице выбирать файлы. Выберите другой способ.',
        );
        renderSaveWays();
      }
      if (!handle) return; // the person has closed the window of the browser: the dialog stays
      place = isFile ? {...place, name: handle.name, handle} : {kind: 'folder', name, dir: handle};
      if (isFile) place.stamp = await stampOf(handle);
      if (isNamed) {
        const typed = await askFileName(name);
        if (!typed) return;
        place.name = typedFileName(typed);
      }
    } catch (error) {
      setText($('saveProblem'), FAILURE_TEXTS[causeOfFailure(error)]);
      return;
    }
  }
  rememberSaveWay(id);
  answerQuestion('saveModal', place);
}
const askFileName = (value) =>
  askName({title: 'Имя файла в папке', value, goText: 'Сохранить', maxLength: MAX_FILE_NAME});
$('saveCancel').onclick = () => answerQuestion('saveModal', null);

/* ---------- after a failure ---------- */

function emergencyText(copy) {
  const earlier = copyOfProject();
  if (!copy && earlier)
    return `Аварийную копию тоже сохранить не удалось. Последняя известная копия для восстановления: ${storedDate(earlier.at)}, более поздних правок в ней нет. Скачайте файл и не закрывайте страницу.`;
  if (!copy)
    return 'Аварийную копию тоже сохранить не удалось: правки есть только в открытой карте. Скачайте файл и не закрывайте страницу.';
  const time = historyTime(copy.at);
  return copy.lack === 'branches'
    ? `В аварийную копию, ${time}, вошла только карта: на историю и ветки браузеру не хватило места. Скачайте файл и не закрывайте страницу.`
    : `Аварийная копия сохранена в этом браузере, ${time}. Она лежит в «Восстановлении».`;
}

/**
 * @param {{cause: string, place: SavePlace, detail: string, copy: ?{at: number, lack: CopyLack}}} failure
 * @returns {Promise<?('retry'|'other'|'download')>} null: go on working without saving
 */
function askAfterFailure({cause, place, detail, copy}, isCopy) {
  setText($('failTitle'), isCopy ? 'Копию не удалось сохранить' : 'Не удалось сохранить проект');
  setText($('failPlace'), [tr(PLACE_KINDS[place.kind]), place.name].join(' · '));
  setText($('failCause'), FAILURE_TEXTS[cause]);
  setText($('failDetail'), cause === 'other' ? detail : '');
  setHidden($('failDetail'), cause !== 'other' || !detail);
  setText($('failCopy'), emergencyText(copy));
  const isWhole = !!copy && copy.lack !== 'branches';
  $('failCopy').classList.toggle('warn', !isWhole);
  return askAbove('failModal', {focus: isWhole ? $('failRetry') : $('failDownload')});
}
for (const [id, answer] of [
  ['failRetry', 'retry'],
  ['failOther', 'other'],
  ['failDownload', 'download'],
  ['failGoOn', null],
])
  $(id).onclick = () => answerQuestion('failModal', answer);
