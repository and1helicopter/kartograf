/* ================= «Структура», tab «Объекты»: the list of everything on the open map ================= */
// A map may have thousands of objects, so only the rows near the visible part stand in the page. The list takes the focus
// as a whole and names its current row for the screen reader.
const TREE_ROW_HEIGHT = 28; // the same as --tree-row in structure.css
const TREE_MARGIN_ROWS = 6; // kept above and below the visible part
const TREE_DELAY = 120; // ms after an edit

/** @type {TreeRow[]} see tree-rows.js */
let treeRows = [];
let treeCurrent = null; // key of the row that the keys work on
let treeAnchor = null; // record where a range begins
let treeShownMain = null; // the main object that the list was brought to
let treeHeight = 0; // of the visible part when the list was drawn last
/** @type {Map<object|string, HTMLElement>} the rows that stand in the page */
let treeElements = new Map();
let treeFollowTimer = 0;

/* ---------- the rows ---------- */

const refOfRow = ({list, record}) => ({list, record});
const isObjectRow = (row) => row?.type === 'object';
const isFolderRow = (row) => row?.type === 'folder';
const rowOfKey = (key) => treeRows.findIndex((row) => row.key === key);

function buildTreeRow() {
  const element = document.createElement('div');
  element.className = 'treerow';
  element.setAttribute('role', 'treeitem');
  const turn = document.createElement('span');
  turn.className = 'treeturn';
  turn.innerHTML = studioIcon('right');
  const icon = document.createElement('span');
  icon.className = 'treeicon';
  const name = document.createElement('span');
  name.className = 'treename';
  const type = document.createElement('small');
  type.className = 'treetype';
  const signs = document.createElement('span');
  signs.className = 'treesigns';
  const eye = iconButton('treeeye', 'eye', 'Скрыть');
  const star = iconButton('treestar', 'star', 'В избранное');
  const menu = iconButton('treemenu', 'dots', 'Действия с объектом');
  element.append(turn, icon, name, type, signs, eye, star, menu);
  return element;
}

const EXCLUDED_TEXT = 'Не выгружается в игру. Форма земли останется: высоты уже изменены';

/** Why an object is not seen in any of the open views. */
function hiddenSign({list, record}) {
  const viewIds = isPairShown() ? BOTH_VIEWS : [layerView()];
  const isByItself = viewIds.some((viewId) => layerSights[viewId].hiddenRecords.has(record));
  if (isByItself) return ['hiddeneye', 'Объект скрыт'];
  const folder = folderOfRecord(record);
  if (folder && !viewIds.some((viewId) => isFolderShown(folder, viewId)))
    return ['hiddeneye', 'Папка скрыта'];
  return isLayerSeen(layerOfRecord(list, record)) ? null : ['hiddeneye', 'Слой скрыт'];
}
const isLayerSeen = (id) =>
  (isPairShown() ? BOTH_VIEWS : [layerView()]).some((viewId) => isLayerShown(id, viewId));

/** @param {(flag: string) => ?string} reasonOf the text for a flag that holds here, or nothing */
const flagSigns = (reasonOf) =>
  [
    ['lock', 'isLocked'],
    ['select', 'isUnpickable'],
    ['noExport', 'isExcluded'],
    ['pin', 'isPinned'],
  ]
    .map(([icon, flag]) => [icon, reasonOf(flag)])
    .filter(([, text]) => text);

const OBJECT_FLAG_TEXTS = {
  isLocked: 'Объект заблокирован',
  isUnpickable: 'Нельзя выбрать на карте',
  isExcluded: EXCLUDED_TEXT,
};
/** Small signs after the name: what is hidden, locked, left out of the game or pinned, and why. */
function treeSigns({list, record}, isSeen, linkSigns = recordLinkSigns()) {
  const layer = layerOfRecord(list, record);
  const signs = flagSigns((flag) => {
    if (flag === 'isPinned') return record.isPinned ? 'Закреплён' : '';
    if (record[flag]) return OBJECT_FLAG_TEXTS[flag];
    if (hasArrangedFlag(record, flag)) return FOLDER_FLAG_TEXTS[flag];
    if (hasRuleFlag(record, flag)) return 'Так задано параметром области';
    if (flag === 'isLocked' && isLayerLocked(layer)) return 'Слой заблокирован';
    return flag === 'isUnpickable' && !isLayerPickable(layer) ? 'Выбор слоя запрещён' : '';
  });
  const hidden = isSeen(list, record) ? null : hiddenSign({list, record});
  return [...(hidden ? [hidden] : []), ...signs, ...linkSigns(record)];
}
const FOLDER_FLAG_TEXTS = {
  isLocked: 'Папка заблокирована',
  isUnpickable: 'Нельзя выбрать на карте: так задано папкой',
  isExcluded: EXCLUDED_TEXT,
};
function folderSigns(folder) {
  const signs = flagSigns((flag) => {
    if (flag === 'isPinned') return folder.isPinned ? 'Закреплена' : '';
    return hasFolderFlag(folder, flag) ? FOLDER_FLAG_TEXTS[flag] : '';
  });
  return isFolderShown(folder) ? signs : [['hiddeneye', 'Папка скрыта'], ...signs];
}

/** The icon of a row: of its kind, a folder, or a filter for a dynamic folder. */
function fillTreeIcon(element, {type, list, folder}) {
  const glyph = type === 'folder' ? (folder.filter ? 'filter' : 'folder') : list;
  if (element.dataset.shown === glyph) return;
  element.dataset.shown = glyph;
  element.innerHTML = type === 'folder' ? studioIcon(glyph) : ribbonIcon(OBJECT_KINDS[list].icon);
}

function fillTreeSigns(element, shown) {
  if (element.dataset.shown === String(shown)) return;
  element.dataset.shown = String(shown);
  element.innerHTML = shown.map(([glyph]) => studioIcon(glyph)).join('');
  element.title = shown.map(([, text]) => tr(text)).join(', ');
}

/**
 * @param {{selected: Set<object>, isSeen: (list: string, record: object) => boolean, linkSigns: Function}} state of the
 *   list as a whole
 */
function fillTreeRow(element, row, index, {selected, isSeen, linkSigns}) {
  const [isObject, isFolder] = [isObjectRow(row), isFolderRow(row)];
  const {list, record, folder} = row;
  element.id = `tree-${index}`;
  element.dataset.at = index;
  element.style.top = `${index * TREE_ROW_HEIGHT}px`;
  element.style.setProperty('--level', Math.min(row.level, MAX_TREE_LEVEL));
  element.classList.toggle('kind', !isObject);
  element.classList.toggle('folder', isFolder);
  element.classList.toggle('current', row.key === treeCurrent);
  setAttribute(element, 'aria-level', String(row.level));
  if (isObject) element.removeAttribute('aria-expanded');
  else setAttribute(element, 'aria-expanded', String(isKindOpen(row.key)));
  setAttribute(element, 'aria-selected', String(isObject && selected.has(record)));
  element.classList.toggle('main', isObject && mainRef()?.record === record);
  const [, icon, name, type, signs, eye, star] = element.children;
  fillTreeIcon(icon, row);
  // a typed name is shown as it is; the words of the page are translated
  if (row.isUserText) name.dataset.noi18n = '';
  else delete name.dataset.noi18n;
  setText(name, row.name);
  setAttribute(name, 'title', row.isUserText ? row.name : ''); // a long name is cut in the row
  const count = isObject ? 0 : row.refs.length;
  const amount = count === row.total ? String(row.total) : `${count} / ${row.total}`;
  const kind = isObject && NAMED_LISTS.includes(list) ? recordType(list, record) : '';
  setText(type, isObject ? kind : amount);
  setAttribute(type, 'title', kind);
  if (isObject) fillTreeSigns(signs, treeSigns(row, isSeen, linkSigns));
  else fillTreeSigns(signs, isFolder ? folderSigns(folder) : []);
  const hasActions = isObject || isFolder;
  setHidden(eye, !hasActions || !!folder?.filter);
  if (hasActions) setAttribute(eye, 'title', isRowShown(row) ? 'Скрыть' : 'Показать');
  setHidden(star, !hasActions);
  setAttribute(star, 'aria-pressed', String(!!(record || folder)?.isFavourite));
}
/** Whether the eye of a row would hide it. */
const isRowShown = ({list, record, folder}) =>
  folder ? isFolderShown(folder) : recordSight(layerView())(list, record);

/** Puts the rows near the visible part into the page and takes the others out. */
function drawTreeRows() {
  const list = $('treeList');
  const {scrollTop, clientHeight} = list;
  const first = Math.max(0, Math.floor(scrollTop / TREE_ROW_HEIGHT) - TREE_MARGIN_ROWS);
  const last = Math.ceil((scrollTop + clientHeight) / TREE_ROW_HEIGHT) + TREE_MARGIN_ROWS;
  const selected = new Set(selectedRefs().map(({record}) => record));
  const state = {selected, isSeen: sightInViews(), linkSigns: recordLinkSigns()};
  const near = new Map();
  treeRows.slice(first, last).forEach((row, k) => {
    // a row keeps its element, so that a double click meets the same one
    const element = treeElements.get(row.key) || buildTreeRow();
    fillTreeRow(element, row, first + k, state);
    near.set(row.key, element);
  });
  for (const [key, element] of treeElements) if (near.get(key) !== element) element.remove();
  // a screen reader goes through them in the order of the page
  const shown = [...near.values()];
  const standing = $('treeSpace').children;
  if (shown.some((element, k) => standing[k] !== element)) $('treeSpace').append(...shown);
  treeElements = near;
  const current = near.get(treeCurrent);
  if (current) setAttribute(list, 'aria-activedescendant', current.id);
  else list.removeAttribute('aria-activedescendant');
}

function scrollToTreeRow(index) {
  const list = $('treeList');
  const top = index * TREE_ROW_HEIGHT;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (top + TREE_ROW_HEIGHT > list.scrollTop + list.clientHeight)
    list.scrollTop = top + TREE_ROW_HEIGHT - list.clientHeight;
}

/** What was selected somewhere else is found in the list: its group opens and its row comes into view. */
function followMainInTree() {
  const main = mainRef();
  if (main?.record === treeShownMain) return;
  treeShownMain = main?.record || null;
  if (!main) return;
  treeCurrent = main.record;
  for (const key of keysAbove(main)) {
    if (isKindOpen(key)) continue;
    openKinds.add(key);
    openKinds.delete(`-${key}`);
  }
}

/** A list that is shown together with others loses height after it was drawn: the main row stays in sight if it was. */
function keepMainInSight() {
  const list = $('treeList');
  const before = treeHeight;
  treeHeight = list.clientHeight;
  const at = rowOfKey(treeShownMain);
  const top = at * TREE_ROW_HEIGHT;
  const wasInSight = top >= list.scrollTop && top + TREE_ROW_HEIGHT <= list.scrollTop + before;
  if (at >= 0 && treeHeight && wasInSight) scrollToTreeRow(at);
}

/** Brings the tab in line with the map, the filter and the selection. */
function renderTree() {
  // a pane that is still hidden or folded cannot be scrolled: what is selected waits until the list has a place
  if (!active || !isStructureShown('objects') || !$('objects').clientHeight) return;
  const before = treeShownMain;
  followMainInTree();
  const place = rowOfKey(treeCurrent);
  treeRows = collectTreeRows();
  // the row may have left the filter: the keys go on from where it stood
  if (rowOfKey(treeCurrent) < 0)
    treeCurrent = treeRows[clamp(place, 0, treeRows.length - 1)]?.key ?? null;
  $('treeSpace').style.height = `${treeRows.length * TREE_ROW_HEIGHT}px`;
  syncTreeNotes(); // before the scroll: they take a part of the height
  const isNewMain = treeShownMain && treeShownMain !== before;
  if (isNewMain && treeCurrent === treeShownMain) scrollToTreeRow(rowOfKey(treeCurrent));
  keepMainInSight();
  drawTreeRows();
}

function syncTreeNotes() {
  const isEmpty = !Object.values(objectLists()).some((records) => records.length);
  setHidden($('treeEmpty'), !isEmpty && treeRows.length > 0);
  setText(
    $('treeEmpty'),
    isEmpty
      ? 'На карте пока нет объектов. Поставьте объект, проведите дорогу или обведите область.'
      : 'По этому фильтру ничего не найдено.',
  );
  // hiding it would throw the focus out of the panel
  setHidden($('treeList'), !treeRows.length && document.activeElement !== $('treeList'));
  const refs = selectedRefs();
  const passes = objectTest();
  const outside = refs.filter(
    ({list, record}) => !passes(list, record, recordName(list, record)),
  ).length;
  setHidden($('treeOutside'), !outside);
  setText($('treeOutsideText'), `Ещё ${outside} выбрано вне фильтра`);
  setHidden($('treeCount'), refs.length < 2);
  setText($('treeCount'), `Выделено: ${refs.length}`);
  setAttribute($('treeFilterMenu'), 'aria-pressed', String(hasFilter()));
  for (const button of $('treeQuick').children)
    setAttribute(button, 'aria-pressed', String(button.dataset.quick === objectFilter.quick));
}

/** An edit may have changed what the panel lists; a stroke makes many of them. */
function followObjectsSoon() {
  if (treeFollowTimer) return;
  treeFollowTimer = setTimeout(() => {
    treeFollowTimer = 0;
    if (stroke) return;
    if (isStructureShown('objects')) renderTree();
    if (isStructureShown('mapOpts')) syncLayerList();
    followAreas();
  }, TREE_DELAY);
}

/* ---------- choosing ---------- */

/** Objects are looked at with «Выбор»; another tool is put away first. */
function chooseInTree(refs, main) {
  treeShownMain = main?.record || null; // the list is here already
  chooseObjects(refs, main);
}
function chooseObjects(refs, main) {
  if (!isHome()) returnToMap();
  if (armedTool() !== 'select') setTool('select');
  selectRefs(refs, main);
  revealRecords(refs);
}

/** A click takes one object, Ctrl adds or drops one, Shift takes all up to it. */
function pickTreeRow(index, {ctrlKey, metaKey, shiftKey}) {
  const row = treeRows[index];
  treeCurrent = row.key;
  if (!isObjectRow(row)) {
    drawTreeRows();
    return;
  }
  const ref = refOfRow(row);
  const from = rowOfKey(treeAnchor);
  if (shiftKey && from >= 0) {
    const range = treeRows.slice(Math.min(from, index), Math.max(from, index) + 1);
    chooseInTree(range.filter(isObjectRow).map(refOfRow), ref);
    return;
  }
  treeAnchor = row.record;
  if (!ctrlKey && !metaKey) chooseInTree([ref], ref);
  else {
    const others = selectedRefs().filter((one) => !isSameRef(one, ref));
    const isAdded = others.length === selectedRefs().length;
    chooseInTree(isAdded ? [ref, ...others] : others, isAdded ? ref : others[0]);
  }
}

let clickedRow = null; // where a click began: a double click means the same row, even if it has left the filter
// also when it began outside the list, for example on a menu that has closed over it
document.addEventListener(
  'click',
  ({detail}) => {
    if (detail < 2) clickedRow = null;
  },
  true,
);

function clickTree(e) {
  const element = e.target.closest('.treerow');
  if (!element || hasTreeDragged) return;
  const index = +element.dataset.at;
  const row = treeRows[index];
  if (e.detail < 2) clickedRow = row;
  else if (row.key !== clickedRow?.key) return;
  if (e.target.closest('.treestar')) starRow(row);
  else if (e.target.closest('.treeeye')) turnEyeOf(row);
  else if (e.target.closest('.treemenu')) {
    treeCurrent = row.key;
    toggleMenu(e.target.closest('.treemenu'), treeItems(row));
  } else if (!isObjectRow(row)) {
    treeCurrent = row.key;
    setKindOpen(row.key, !isKindOpen(row.key));
  } else pickTreeRow(index, e);
}
function starRow(row) {
  if (isFolderRow(row)) setFolderFlag(row.folder, 'isFavourite', !row.folder.isFavourite);
  else setRefsFlag([refOfRow(row)], 'isFavourite', !row.record.isFavourite);
}
function turnEyeOf(row) {
  if (isFolderRow(row)) setFolderShown(row.folder, !isRowShown(row));
  else setRecordsShown([refOfRow(row)], !isRowShown(row));
}

/** Opens the tab on an object. */
function showInTree(ref) {
  if (!isRefSelected(ref)) chooseInTree([ref], ref);
  const passes = objectTest();
  if (!passes(ref.list, ref.record, recordName(ref.list, ref.record))) clearObjectFilter();
  treeShownMain = null;
  openStructure('objects');
}
/** Brings a folder into view, for example one that has just been made. */
function showFolderInTree(folder) {
  if (!isStructureShown('objects')) return;
  if (treeGrouping !== 'folders') setTreeGrouping('folders');
  for (const {id} of foldersUpFrom(folder).slice(1)) openKinds.add(id);
  treeCurrent = folder.id;
  renderTree();
  const at = rowOfKey(folder.id);
  if (at >= 0) scrollToTreeRow(at);
  drawTreeRows();
}

/* ---------- the keyboard ---------- */

function moveInTree(index, e) {
  const row = treeRows[index];
  if (!row) return;
  if (e.shiftKey) pickTreeRow(index, e);
  treeCurrent = row.key;
  scrollToTreeRow(index);
  drawTreeRows();
}

/** The row that a row lies in. */
function outerRow(at) {
  let above = at - 1;
  while (above >= 0 && treeRows[above].level >= treeRows[at].level) above--;
  return above;
}
/** Left closes a group or goes up to the outer one, right opens it or goes into it. */
function turnInTree(at, isOpening, e) {
  const row = treeRows[at];
  if (!isObjectRow(row) && isKindOpen(row.key) !== isOpening) setKindOpen(row.key, isOpening);
  else if (!isOpening) moveInTree(outerRow(at), e);
  else if (treeRows[at + 1]?.level > row.level) moveInTree(at + 1, e);
}

/** Keys that do something with a row; the ones that only move go on while they are held. */
const SINGLE_KEYS = ['Enter', ' ', 'Delete', 'Backspace', 'F2'];
function pressTreeKey(e) {
  const at = rowOfKey(treeCurrent);
  const row = treeRows[at];
  if (e.target !== $('treeList')) return;
  if (e.repeat && SINGLE_KEYS.includes(e.key)) {
    // a held key is one wish: the row that it has worked on may have given its place to the next one, or to none
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  if (!row) return;
  const page = Math.max(1, Math.floor($('treeList').clientHeight / TREE_ROW_HEIGHT) - 1);
  const moves = {
    ArrowUp: Math.max(0, at - 1),
    ArrowDown: Math.min(treeRows.length - 1, at + 1),
    PageUp: Math.max(0, at - page),
    PageDown: Math.min(treeRows.length - 1, at + page),
    Home: 0,
    End: treeRows.length - 1,
  };
  if (e.key in moves) moveInTree(moves[e.key], e);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    turnInTree(at, e.key === 'ArrowRight', e);
  else if (e.key === ' ' && isObjectRow(row)) pickTreeRow(at, e);
  else if (e.key === 'Enter' || e.key === ' ') {
    if (isObjectRow(row)) goToRef(refOfRow(row));
    else setKindOpen(row.key, !isKindOpen(row.key));
  } else if (e.key === 'F2') renameRow(row);
  else if (e.key === 'Delete' && isFolderRow(row)) dissolveFolder(row.folder);
  else if (isMenuKey(e))
    openMenu($('treeList'), treeItems(row), {at: treeMenuPlace(at), label: 'Действия с объектом'});
  else return;
  e.preventDefault();
  e.stopPropagation();
}

function treeMenuPlace(index) {
  const {left, top} = $('treeSpace').getBoundingClientRect();
  return [left + 40, top + (index + 1) * TREE_ROW_HEIGHT];
}

/* ---------- the parts of the page ---------- */

$('treeList').addEventListener('scroll', drawTreeRows, {passive: true});
$('treeList').addEventListener('click', clickTree);
$('treeList').addEventListener('keydown', pressTreeKey);
$('treeList').addEventListener('dblclick', (e) => {
  if (e.target.closest('button') || hasTreeDragged) return;
  if (isObjectRow(clickedRow)) goToRef(refOfRow(clickedRow));
});
$('treeList').addEventListener('contextmenu', (e) => {
  const row = treeRows[+e.target.closest('.treerow')?.dataset.at];
  if (!row) return;
  e.preventDefault();
  treeCurrent = row.key;
  openMenu($('treeList'), treeItems(row), {
    at: [e.clientX, e.clientY],
    label: 'Действия с объектом',
  });
});
new ResizeObserver(() => {
  keepMainInSight();
  if (isStructureShown('objects')) drawTreeRows();
}).observe($('treeList'));
$('treeFilter').oninput = () => setObjectFilter({text: $('treeFilter').value});
$('treeGrouping').onclick = () => toggleMenu($('treeGrouping'), groupingItems());
$('treeNewFolder').onclick = () => askNewFolder();
$('treeFilterMenu').onclick = () => toggleMenu($('treeFilterMenu'), filterItems());
$('treeOutsideClear').onclick = clearObjectFilter;
for (const [id, name] of Object.entries(QUICK_FILTERS)) {
  const button = document.createElement('button');
  button.dataset.quick = id;
  button.textContent = name;
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => setObjectFilter({quick: objectFilter.quick === id ? '' : id});
  $('treeQuick').append(button);
}
