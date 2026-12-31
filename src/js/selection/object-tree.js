/* ================= «Структура», tab «Объекты»: everything on the open map, by kinds ================= */
// A map may have thousands of objects, so only the rows near the visible part stand in the page. The list takes the focus
// as a whole and names its current row for the screen reader.
const TREE_ROW_HEIGHT = 28; // the same as --tree-row in structure.css
const TREE_MARGIN_ROWS = 6; // kept above and below the visible part
const TREE_DELAY = 120; // ms after an edit

/** @typedef {{key: object|string, list: string, record?: object, name?: string, count?: number, total?: number}} TreeRow */
/** @type {TreeRow[]} a kind has no record */
let treeRows = [];
const openKinds = new Set();
let treeCurrent = null; // key of the row that the keys work on
let treeAnchor = null; // record where a range begins
let treeShownMain = null; // the main object that the list was brought to
/** @type {Map<object|string, HTMLElement>} the rows that stand in the page */
let treeElements = new Map();
let treeFollowTimer = 0;

/* ---------- the rows ---------- */

function collectTreeRows() {
  const passes = objectTest();
  const isSearching = hasFilter();
  const rows = [];
  for (const [list, records] of Object.entries(objectLists())) {
    const shown = [];
    records.forEach((record, index) => {
      const name = recordName(list, record, index);
      if (passes(list, record, name)) shown.push({key: record, list, record, name});
    });
    if (isSearching && !shown.length) continue;
    rows.push({key: list, list, count: shown.length, total: records.length});
    if (openKinds.has(list) || (isSearching && !openKinds.has(`-${list}`))) rows.push(...shown);
  }
  return rows;
}
const isKindOpen = (list) => openKinds.has(list) || (hasFilter() && !openKinds.has(`-${list}`));

/** During a search every kind is open until it is closed on purpose. */
function setKindOpen(list, isOpen) {
  openKinds[isOpen ? 'add' : 'delete'](list);
  openKinds[isOpen ? 'delete' : 'add'](`-${list}`);
  renderTree();
}

const refOfRow = ({list, record}) => ({list, record});
const isObjectRow = (row) => !!row?.record;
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
  const star = iconButton('treestar', 'star', 'В избранное');
  const menu = iconButton('treemenu', 'dots', 'Действия с объектом');
  element.append(turn, icon, name, type, signs, star, menu);
  return element;
}

/** Small signs after the name: the layer is hidden, the object is locked or pinned. */
function treeSigns({list, record}, isSeen) {
  const signs = [];
  if (!isSeen(list, record)) signs.push(['hiddeneye', 'Слой скрыт']);
  if (isRecordLocked(list, record)) signs.push(['lock', 'Слой заблокирован']);
  if (isMarked('pinned', record)) signs.push(['pin', 'Закреплён']);
  return signs;
}

/** @param {{selected: Set<object>, isSeen: (list: string, record: object) => boolean}} state of the list as a whole */
function fillTreeRow(element, row, index, {selected, isSeen}) {
  const isObject = isObjectRow(row);
  const {list, record} = row;
  element.id = `tree-${index}`;
  element.dataset.at = index;
  element.style.top = `${index * TREE_ROW_HEIGHT}px`;
  element.classList.toggle('kind', !isObject);
  element.classList.toggle('current', row.key === treeCurrent);
  setAttribute(element, 'aria-level', isObject ? '2' : '1');
  if (isObject) element.removeAttribute('aria-expanded');
  else setAttribute(element, 'aria-expanded', String(isKindOpen(list)));
  setAttribute(element, 'aria-selected', String(isObject && selected.has(record)));
  element.classList.toggle('main', isObject && mainRef()?.record === record);
  const [, icon, name, type, signs, star] = element.children;
  if (icon.dataset.shown !== list) {
    icon.dataset.shown = list;
    icon.innerHTML = ribbonIcon(OBJECT_KINDS[list].icon);
  }
  // a typed name is shown as it is; the words of the page are translated
  if (isObject) name.dataset.noi18n = '';
  else delete name.dataset.noi18n;
  setText(name, isObject ? row.name : OBJECT_KINDS[list].many);
  setAttribute(name, 'title', isObject ? row.name : ''); // a long name is cut in the row
  const amount = row.count === row.total ? String(row.total) : `${row.count} / ${row.total}`;
  const kind = isObject && NAMED_LISTS.includes(list) ? recordType(list, record) : '';
  setText(type, isObject ? kind : amount);
  setAttribute(type, 'title', kind);
  const shown = isObject ? treeSigns(row, isSeen) : [];
  if (signs.dataset.shown !== String(shown)) {
    signs.dataset.shown = String(shown);
    signs.innerHTML = shown.map(([glyph]) => studioIcon(glyph)).join('');
    signs.title = shown.map(([, text]) => tr(text)).join(', ');
  }
  setHidden(star, !isObject);
  setAttribute(star, 'aria-pressed', String(isObject && isMarked('favourite', record)));
}

/** Puts the rows near the visible part into the page and takes the others out. */
function drawTreeRows() {
  const list = $('treeList');
  const {scrollTop, clientHeight} = list;
  const first = Math.max(0, Math.floor(scrollTop / TREE_ROW_HEIGHT) - TREE_MARGIN_ROWS);
  const last = Math.ceil((scrollTop + clientHeight) / TREE_ROW_HEIGHT) + TREE_MARGIN_ROWS;
  const selected = new Set(selectedRefs().map(({record}) => record));
  const state = {selected, isSeen: sightInViews()};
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

/** What was selected somewhere else is found in the list: its kind opens and its row comes into view. */
function followMainInTree() {
  const main = mainRef();
  if (main?.record === treeShownMain) return;
  treeShownMain = main?.record || null;
  if (!main) return;
  treeCurrent = main.record;
  if (isKindOpen(main.list)) return;
  openKinds.add(main.list);
  openKinds.delete(`-${main.list}`);
}

/** Brings the tab in line with the map, the filter and the selection. */
function renderTree() {
  if (!active || !isStructureShown('objects')) return;
  const before = treeShownMain;
  followMainInTree();
  const place = rowOfKey(treeCurrent);
  treeRows = collectTreeRows();
  // the row may have left the filter: the keys go on from where it stood
  if (rowOfKey(treeCurrent) < 0)
    treeCurrent = treeRows[clamp(place, 0, treeRows.length - 1)]?.key ?? null;
  $('treeSpace').style.height = `${treeRows.length * TREE_ROW_HEIGHT}px`;
  const isNewMain = treeShownMain && treeShownMain !== before;
  if (isNewMain && treeCurrent === treeShownMain) scrollToTreeRow(rowOfKey(treeCurrent));
  drawTreeRows();
  syncTreeNotes();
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
  }, TREE_DELAY);
}

/* ---------- choosing ---------- */

/** Objects are looked at with «Выбор»; another tool is put away first. */
function chooseInTree(refs, main) {
  if (!isHome()) returnToMap();
  if (armedTool() !== 'select') setTool('select');
  treeShownMain = main?.record || null; // the list is here already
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

function clickTree(e) {
  const element = e.target.closest('.treerow');
  if (e.detail < 2) clickedRow = null;
  if (!element) return;
  const index = +element.dataset.at;
  const row = treeRows[index];
  if (e.detail < 2) clickedRow = row;
  else if (row.key !== clickedRow?.key) return;
  if (e.target.closest('.treestar'))
    markRefs('favourite', [refOfRow(row)], !isMarked('favourite', row.record));
  else if (e.target.closest('.treemenu')) {
    treeCurrent = row.key;
    toggleMenu(e.target.closest('.treemenu'), treeItems(row));
  } else if (!isObjectRow(row)) {
    treeCurrent = row.key;
    setKindOpen(row.list, !isKindOpen(row.list));
  } else pickTreeRow(index, e);
}

/* ---------- the menu of a row ---------- */

function kindItems({list}) {
  const refs = treeRows.filter((row) => isObjectRow(row) && row.list === list).map(refOfRow);
  const layers = [...new Set(refs.map(layerOfRef))];
  return [
    {
      label: isKindOpen(list) ? 'Свернуть' : 'Развернуть',
      run: () => setKindOpen(list, !isKindOpen(list)),
    },
    {
      label: 'Выделить все в списке',
      blocked: refs.length ? '' : 'Разверните вид: в списке нет его объектов',
      run: () => chooseInTree(refs, refs[0]),
    },
    {
      label: 'Показать только этот слой',
      blocked: layers.length ? '' : 'Разверните вид: в списке нет его объектов',
      run: () => isolateLayers(layers, layerView()),
    },
  ];
}

/** @returns {MenuItem[]} */
function treeItems(row) {
  if (!isObjectRow(row)) return kindItems(row);
  const ref = refOfRow(row);
  // an action on one of the selected objects is meant for all of them
  const refs = isRefSelected(ref) ? selectedRefs() : [ref];
  const markItem = (mark, label) => ({
    label,
    isChecked: isMarked(mark, row.record),
    isToggle: true,
    run: () => markRefs(mark, refs, !isMarked(mark, row.record)),
  });
  return [
    {label: 'Показать на карте', key: 'Enter', run: () => goToRef(ref)},
    {
      label: 'Свойства',
      run() {
        chooseInTree(refs, ref);
        openProps();
      },
    },
    ...layerActions(refs),
    '',
    markItem('favourite', 'В избранном'),
    markItem('pinned', 'Закрепить в быстром фильтре'),
    '',
    deleteItem(refs),
  ];
}

/** Opens the tab on an object. */
function showInTree(ref) {
  if (!isRefSelected(ref)) chooseInTree([ref], ref);
  const passes = objectTest();
  if (!passes(ref.list, ref.record, recordName(ref.list, ref.record))) clearObjectFilter();
  treeShownMain = null;
  openStructure('objects');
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

/** Left closes a kind or goes up to it, right opens it or goes into it. */
function turnInTree(at, isOpening, e) {
  const row = treeRows[at];
  if (isObjectRow(row)) {
    if (!isOpening) moveInTree(rowOfKey(row.list), e);
  } else if (isKindOpen(row.list) !== isOpening) setKindOpen(row.list, isOpening);
  else if (isOpening) moveInTree(at + 1, e);
}

function pressTreeKey(e) {
  const at = rowOfKey(treeCurrent);
  const row = treeRows[at];
  if (!row || e.target !== $('treeList')) return;
  if (e.repeat && ['Enter', ' '].includes(e.key)) {
    // a held key is one wish: the row that it has worked on may have given its place to the next one
    e.preventDefault();
    e.stopPropagation();
    return;
  }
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
    else setKindOpen(row.list, !isKindOpen(row.list));
  } else if (isMenuKey(e))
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
  if (isObjectRow(clickedRow) && !e.target.closest('button')) goToRef(refOfRow(clickedRow));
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
new ResizeObserver(() => isStructureShown('objects') && drawTreeRows()).observe($('treeList'));
$('treeFilter').oninput = () => setObjectFilter({text: $('treeFilter').value});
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
