/* ================= «Структура», tab «Объекты»: menus of a row, renaming and dragging ================= */

/* ---------- objects: the same actions stand in the menu of the map ---------- */

/** A flag of objects as a menu item. What a folder or a layer sets is changed there. @returns {MenuItem} */
function flagItem(refs, flag, label) {
  const isOn = refs.every(({record}) => record[flag]);
  const isInherited = !isOn && refs.every(({record}) => hasArrangedFlag(record, flag));
  return {
    ...{label, isToggle: true, isChecked: isOn || isInherited},
    blocked: isInherited ? 'Так задано папкой, в которой лежит объект' : editBlock()?.reason,
    run: () => setRefsFlag(refs, flag, !isOn),
  };
}

/** @param {Ref[]} refs @returns {MenuItem[]} what is done to objects themselves */
function objectActions(refs) {
  const areShown = areRefsShown(refs);
  return [
    {
      label: areShown ? 'Скрыть' : 'Показать',
      run: () => setRecordsShown(refs, !areShown),
    },
    flagItem(refs, 'isLocked', 'Запретить правку'),
    flagItem(refs, 'isUnpickable', 'Запретить выбор на карте'),
    flagItem(refs, 'isExcluded', 'Не выгружать в игру'),
    {label: 'В папку…', blocked: editBlock()?.reason, run: () => askFolderFor({refs})},
  ];
}

/* ---------- groups and folders ---------- */

function openItem({key}) {
  const isOpen = isKindOpen(key);
  return {label: isOpen ? 'Свернуть' : 'Развернуть', run: () => setKindOpen(key, !isOpen)};
}
/** @returns {MenuItem} */
const selectAllItem = ({refs}) => ({
  label: `Выделить всё в списке: ${refs.length}`,
  blocked: refs.length ? '' : 'Здесь нет объектов',
  run: () => chooseInTree(refs, refs[0]),
});

function groupRowItems(row) {
  const layers = [...new Set(row.refs.map(layerOfRef))];
  return [
    openItem(row),
    selectAllItem(row),
    {
      label: 'Показать только этот слой',
      blocked: layers.length ? '' : 'Здесь нет объектов',
      run: () => isolateLayers(layers, layerView()),
    },
  ];
}

/** @returns {MenuItem} */
function folderFlagItem(folder, flag, label) {
  const isOn = !!folder[flag];
  const isInherited = !isOn && !MARK_FLAGS.includes(flag) && hasFolderFlag(folder, flag);
  return {
    ...{label, isToggle: true, isChecked: isOn || isInherited},
    blocked: isInherited ? 'Так задано внешней папкой' : editBlock()?.reason,
    run: () => setFolderFlag(folder, flag, !isOn),
  };
}
/** The numbers stand beside the item, so its choice is the answer to them. @returns {MenuItem} */
function folderGameItem(folder) {
  const item = folderFlagItem(folder, 'isExcluded', 'Не выгружать в игру');
  const isOn = !!folder.isExcluded;
  const note = item.blocked ? '' : gameText(gameAfterFlag(folder, !isOn));
  return {...item, note, run: () => setFolderFlag(folder, 'isExcluded', !isOn, note)};
}

/** The items that every folder has. */
function folderNameItems(row, guard) {
  return {
    rename: {label: 'Переименовать…', key: 'F2', blocked: guard, run: () => renameRow(row)},
    marks: [
      folderFlagItem(row.folder, 'isFavourite', 'В избранном'),
      folderFlagItem(row.folder, 'isPinned', 'Закрепить в быстром фильтре'),
    ],
  };
}
function dynamicFolderItems(row) {
  const {folder} = row;
  const guard = editBlock()?.reason;
  const {rename, marks} = folderNameItems(row, guard);
  return [
    openItem(row),
    selectAllItem(row),
    {label: 'Открыть фильтр в списке', run: () => openSavedFilter(folder)},
    '',
    rename,
    ...marks,
    '',
    {
      label: 'Удалить динамическую папку',
      ...{key: 'Delete', blocked: guard},
      run: () => dissolveFolder(folder),
    },
  ];
}
function folderRowItems(row) {
  const {folder} = row;
  if (folder.filter) return dynamicFolderItems(row);
  const guard = editBlock()?.reason;
  const {rename, marks} = folderNameItems(row, guard);
  const isShown = isFolderShown(folder);
  const returning = guard ? '' : gameText(gameWithout(folder));
  const {free, locked} = splitLocked(refsInFolder(folder));
  const numbers = locked.length
    ? `${free.length}, заблокировано ${locked.length}`
    : String(free.length);
  return [
    openItem(row),
    selectAllItem(row),
    {label: isShown ? 'Скрыть' : 'Показать', run: () => setFolderShown(folder, !isShown)},
    folderFlagItem(folder, 'isLocked', 'Запретить правку'),
    folderFlagItem(folder, 'isUnpickable', 'Запретить выбор на карте'),
    folderGameItem(folder),
    '',
    {label: 'Новая папка внутри…', blocked: guard, run: () => askNewFolder(folder)},
    rename,
    {label: 'В папку…', blocked: guard, run: () => askFolderFor({folder})},
    ...marks,
    '',
    {
      label: 'Удалить папку, объекты оставить',
      ...{key: 'Delete', blocked: guard, note: returning},
      run: () => dissolveFolder(folder, returning),
    },
    {
      label: `Удалить с содержимым: ${numbers}`,
      blocked: guard,
      run: () => removeFolder(folder),
    },
  ];
}

/** @returns {MenuItem[]} */
function treeItems(row) {
  if (isFolderRow(row)) return folderRowItems(row);
  if (!isObjectRow(row)) return groupRowItems(row);
  const ref = refOfRow(row);
  // an action on one of the selected objects is meant for all of them
  const refs = isRefSelected(ref) ? selectedRefs() : [ref];
  return [
    ...(refs.length > 1 ? [selectionCountText(refs)] : []),
    {label: 'Показать на карте', key: 'Enter', run: () => goToRef(ref)},
    {
      label: 'Свойства',
      run() {
        chooseInTree(refs, ref);
        openProps();
      },
    },
    '',
    ...objectActions(refs),
    '',
    ...layerActions(refs),
    '',
    flagItem(refs, 'isFavourite', 'В избранном'),
    flagItem(refs, 'isPinned', 'Закрепить в быстром фильтре'),
    '',
    deleteItem(refs),
  ];
}

/** The numbers stand before any action: how many objects it is for, and how many of them are locked. */
function selectionCountText(refs) {
  const {locked} = splitLocked(refs);
  return `Выделено: ${refs.length}` + (locked.length ? `, заблокировано ${locked.length}` : '');
}

const groupingItems = () =>
  Object.entries(TREE_GROUPINGS).map(([id, label]) => ({
    ...{label, isChecked: treeGrouping === id},
    run: () => setTreeGrouping(id),
  }));

/** F2: a folder is named in a dialog, an object in «Свойства», where its name has a field already. */
function renameRow(row) {
  if (isFolderRow(row)) {
    askFolderName(row.folder);
    return;
  }
  if (!isObjectRow(row) || !NAMED_LISTS.includes(row.list)) return;
  chooseInTree([refOfRow(row)], refOfRow(row));
  openProps();
  $('cardName').focus();
  $('cardName').select();
}

/* ---------- dragging into a folder ---------- */

const TREE_EDGE = 24; // px from the border of the list where a drag scrolls it
/** For the click that ends a drag: it chooses nothing. */
let hasTreeDragged = false;
/** @type {?{refs: Ref[], folder: ?Folder, target: ?{folder: ?Folder}}} */
let treeDrag = null;

/** What a press on a row would carry. */
function draggedBy(row) {
  if (isFolderRow(row)) return {refs: [], folder: row.folder, target: null};
  const ref = refOfRow(row);
  return {refs: isRefSelected(ref) ? selectedRefs() : [ref], folder: null, target: null};
}

/** The folder under a point of the window; a place without one means the top. @returns {?{folder: ?Folder}} */
function dropPlace({x, y}) {
  const box = $('treeList').getBoundingClientRect();
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
  const row =
    treeRows[Math.floor((y - $('treeSpace').getBoundingClientRect().top) / TREE_ROW_HEIGHT)];
  const folder = isObjectRow(row) ? folderOfRecord(row.record) : row?.folder || null;
  return folder?.filter ? null : {folder};
}
function canDrop({folder: dragged}, target) {
  if (!target) return false;
  return !dragged || !target.folder || !isFolderInside(target.folder, dragged);
}

function moveTreeDrag(drag, at) {
  if (treeDrag !== drag) return;
  const list = $('treeList');
  const box = list.getBoundingClientRect();
  if (at.y < box.top + TREE_EDGE) list.scrollTop -= TREE_ROW_HEIGHT / 2;
  else if (at.y > box.bottom - TREE_EDGE) list.scrollTop += TREE_ROW_HEIGHT / 2;
  const place = dropPlace(at);
  drag.target = canDrop(drag, place) ? place : null;
  markDropPlace(drag.target);
}
function markDropPlace(target) {
  const list = $('treeList');
  list.classList.toggle('dragging', !!treeDrag);
  list.classList.toggle('dropping', !!target && !target.folder);
  for (const [key, element] of treeElements)
    element.classList.toggle('dropping', !!target?.folder && key === target.folder.id);
}

function endTreeDrag(drag, isDropped) {
  window.removeEventListener('keydown', cancelTreeDrag, true);
  if (treeDrag !== drag) return;
  treeDrag = null;
  markDropPlace(null);
  setTimeout(() => (hasTreeDragged = false));
  if (!isDropped || !drag.target) return;
  const {refs, folder, target} = drag;
  if (folder) moveFolder(folder, target.folder);
  else moveRefs(refs, target.folder);
}
/** Escape puts everything back: nothing has been moved yet. */
function cancelTreeDrag(e) {
  if (e.key !== 'Escape' || !hasTreeDragged) return;
  e.preventDefault();
  e.stopPropagation();
  endTreeDrag(treeDrag, false);
  hasTreeDragged = true; // until the button is released
}

$('treeList').addEventListener('pointerdown', (e) => {
  hasTreeDragged = false;
  const row = treeRows[+e.target.closest('.treerow')?.dataset.at];
  const isCarried = isObjectRow(row) || isFolderRow(row);
  // a finger scrolls the list
  if (e.button || e.pointerType === 'touch' || !isCarried || e.target.closest('button')) return;
  if (treeGrouping !== 'folders') return;
  const drag = draggedBy(row);
  treeDrag = drag;
  window.addEventListener('keydown', cancelTreeDrag, true);
  trackDrag(
    e,
    (at) => {
      if (treeDrag === drag) hasTreeDragged = true;
      moveTreeDrag(drag, at);
    },
    (last) => {
      endTreeDrag(drag, !!last);
      setTimeout(() => (hasTreeDragged = false));
    },
  );
});
