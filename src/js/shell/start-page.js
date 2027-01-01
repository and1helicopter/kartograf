/* ================= Start page: what to open; closing a project leads here ================= */
// The page lies over the editor, which has already loaded the last map: nothing is replaced and nothing is written until
// a choice is made.
const STARTUP_KEY = 'kartograf.startup';
const CLOSED_KEY = 'kartograf.closed'; // the stamp of the background copy of a project that was closed
const STARTUP_CHOICES = {start: 'Стартовая страница', last: 'Последний проект'};
const MAX_START_RECENT = 6;
let isLastStored = false; // whether the open map has come from the background copy and not from the example

function readStartup() {
  try {
    return localStorage.getItem(STARTUP_KEY) === 'last' ? 'last' : 'start';
  } catch {
    return 'start'; // storage is optional: the usual page
  }
}
function setStartup(value) {
  try {
    localStorage.setItem(STARTUP_KEY, value);
  } catch {
    toast('Браузер не даёт запомнить настройку');
  }
}

const CLOSED_REASON = 'Проект закрыт. Откройте другой или создайте новый';
const isStartShown = () => !$('startPage').hidden;

function showStartPage() {
  $('startPage').hidden = false;
  const {world} = docs;
  // an example that somebody has edited or saved is a project of their own
  const isOwn = isLastStored || fileDirty || projectState().savedAt > 0;
  setHidden($('startGoOn'), isProjectClosed);
  setText($('startGoOnTitle'), isOwn ? 'Продолжить' : 'Посмотреть пример');
  setText($('startGoOnName'), world.name);
  $('startGoOnPicture').replaceChildren(pictureElement(docPicture(world)));
  (isProjectClosed ? $('startNew') : $('startGoOn')).focus({preventScroll: true});
  syncStartRecent();
}
function hideStartPage() {
  if (!isStartShown()) return;
  $('startPage').hidden = true;
  mapSurface()?.focus({preventScroll: true});
}

/** Esc and «Продолжить»: the map that is open already. After closing there is nothing to go on with. */
function goOnFromStart() {
  if (isProjectClosed) toast(CLOSED_REASON);
  else hideStartPage();
}

async function syncStartRecent() {
  let links = [];
  try {
    links = (await listStored('recent')).sort(newestFirst).slice(0, MAX_START_RECENT);
  } catch {
    // without storage there is no list; the page works all the same
  }
  setHidden($('startRecentPart'), !links.length);
  $('startRecent').replaceChildren(
    ...links.map((link) => {
      const card = document.createElement('button');
      card.className = 'startcard';
      const name = document.createElement('b');
      name.dataset.noi18n = '';
      name.textContent = link.name;
      const note = smallNote(`${recentPlace(link)} · ${storedDate(link.at)}`, true);
      card.append(pictureElement(link.picture), name, note);
      card.onclick = () => openRecent(link);
      return card;
    }),
  );
}

$('startGoOn').onclick = goOnFromStart;
$('startNew').onclick = () => openNewWorld();
$('startOpen').onclick = () => openProjectFile();
$('startRecentAll').onclick = () => openProjects('recent');
$('startLibrary').onclick = () => openProjects('library');
$('startRecovery').onclick = () => openProjects('recovery');

/* ---------- closing ---------- */

/** Another project is open: called when a document opens without one before it. */
function projectOpened() {
  isProjectClosed = false;
  isLastStored = true;
  forgetHidden();
  hideStartPage();
}

/** A job that makes a new world shows its progress over the map; a stopped one leaves a closed project closed. */
function syncStartPage() {
  if (projectTask()) $('startPage').hidden = true;
  else if (isProjectClosed && !isStartShown()) showStartPage();
}

function rememberClosed() {
  try {
    localStorage.setItem(CLOSED_KEY, ownStamp);
  } catch {
    // storage is optional: the next start then offers to go on with the closed project
  }
}
function wasClosed() {
  try {
    return !!ownStamp && localStorage.getItem(CLOSED_KEY) === ownStamp;
  } catch {
    return false;
  }
}

/** After the first map is loaded. @param {boolean} hasLast whether it is the project that was open last */
function beginWithStart(hasLast) {
  isLastStored = hasLast;
  isProjectClosed = hasLast && wasClosed();
  if (isProjectClosed) fileDirty = false;
  if (isProjectClosed || readStartup() === 'start') showStartPage();
  syncSaveMarks();
}
