/* ================= Changes of folders and flags: every one is a step of undo and asks the guards first ================= */
// Objects go through `changeRefs`. A folder is a record of the map as well: its lock, or the lock of a folder around it,
// keeps its name, its place and its contents. A lock itself can always be taken off.

/** What is told after a flag has been set or taken off. */
const FLAG_WORDS = {
  isLocked: {on: 'Заблокировано объектов', off: 'Разблокировано объектов'},
  isUnpickable: {on: 'Нельзя выбрать объектов', off: 'Можно выбрать объектов'},
  isExcluded: {on: 'Не выгружается объектов', off: 'Выгружается объектов'},
  isFavourite: {on: 'В избранном', off: 'Убрано из избранного'},
  isPinned: {on: 'Закреплено', off: 'Откреплено'},
};
/** They change neither the map nor the game. */
const MARK_FLAGS = ['isFavourite', 'isPinned'];
const isContentFlag = (flag) => flag === 'isExcluded';

/** @param {object} record a record or a folder; an absent flag is off */
function writeFlag(record, flag, isOn) {
  if (isOn) record[flag] = true;
  else delete record[flag];
}

/** A list with changed folders; the list and the folders in it are new ones. @param {(next: Folder) => void} change */
const changedFolders = (change) =>
  active.folders.map((folder) => {
    const next = {...folder};
    change(next);
    return next;
  });
const replaceFolders = (change) => (active.folders = changedFolders(change));
/** @param {Folder} folder a new one @param {?Folder} parent null: the top */
function putFolderInto(folder, parent) {
  if (parent) folder.parent = parent.id;
  else delete folder.parent;
}

/* ---------- objects ---------- */

/** @param {Ref[]} refs @param {string} flag @param {boolean} isOn @returns {Ref[]} the changed ones */
function setRefsFlag(refs, flag, isOn) {
  const isMark = MARK_FLAGS.includes(flag);
  return changeRefs(refs, {
    ...{action: 'flag', value: `${flag}:${isOn}`},
    label: `Изменить: ${isContentFlag(flag) ? splitLocked(refs).free.length : refs.length}`,
    done: FLAG_WORDS[flag][isOn ? 'on' : 'off'],
    isForLocked: !isContentFlag(flag),
    isHarmless: isMark,
    isTold: !isMark,
    apply(free) {
      for (const {record} of free) writeFlag(record, flag, isOn);
    },
  });
}

/**
 * Objects that have the word already are left out, so a change of nothing makes no step.
 * @param {'owner'|'purpose'} word
 */
function setRefsWord(refs, word, text) {
  const value = text.trim().slice(0, MAX_STRUCTURE_NAME);
  const others = refs.filter(({record}) => (record[word] || '') !== value);
  return changeRefs(others, {
    ...{action: word, value, done: 'Изменено'},
    label: `Изменить: ${splitLocked(others).free.length}`,
    apply(free) {
      for (const {record} of free) {
        if (value) record[word] = value;
        else delete record[word];
      }
    },
  });
}

/** Takes the locks off folders and objects in one step. @returns {boolean} false: refused */
function unlockStructure(folders, refs) {
  const present = presentRefs(refs);
  const ids = new Set(folders.map(({id}) => id));
  if (!mayEdit()) return false;
  if (!present.length && !allFolders().some(({id, isLocked}) => ids.has(id) && isLocked))
    return true;
  pushUndo();
  for (const {record} of present) delete record.isLocked;
  replaceFolders((folder) => ids.has(folder.id) && delete folder.isLocked);
  saveActive();
  objectsChanged();
  return true;
}

/* ---------- folders ---------- */

const lockedAround = (folders) => [
  ...new Set(
    folders
      .filter(Boolean)
      .flatMap((folder) => foldersUpFrom(folder))
      .filter(({isLocked}) => isLocked),
  ),
];

/** Asked before a folder changes, or takes something in. @param {?Folder[]} folders a null stands for the top */
function mayChangeFolders(folders) {
  if (!mayEdit()) return false;
  const locked = lockedAround(folders);
  if (!locked.length) return true;
  showBlock(null, {
    reason: lockReason({layers: [], folders: locked, refs: []}),
    fixLabel: 'Снять блокировку',
    fix: () => unlockStructure(locked, []),
  });
  return false;
}

/** One step for a change of the list of folders; the guards have been asked. */
function stepOfFolders(change) {
  pushUndo();
  change();
  saveActive();
  objectsChanged();
}

function freeFolderName(base = tr('Папка')) {
  const names = new Set(allFolders().map(({name}) => name));
  let number = 1;
  while (names.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}
const cleanFolderName = (name) => name.trim().slice(0, MAX_STRUCTURE_NAME);
/** @returns {boolean} whether one more folder may be made */
function hasRoomForFolder() {
  if (active.folders.length < MAX_FOLDERS) return true;
  toast(`Папок уже ${MAX_FOLDERS}, больше нельзя`);
  return false;
}

/** @param {{name: string, parent?: ?Folder, filter?: SavedFilter}} folder @returns {Folder} inside a step made already */
function putNewFolder({name, parent = null, filter = null}) {
  const folder = {
    ...{id: newStructureId(), name: cleanFolderName(name) || freeFolderName()},
    ...(parent && {parent: parent.id}),
    ...(filter && {filter}),
  };
  active.folders = [...active.folders, folder];
  return folder;
}

/** @returns {?Folder} */
function createFolder(name, parent = null) {
  if (!mayChangeFolders([parent]) || !hasRoomForFolder()) return null;
  let folder = null;
  stepOfFolders(() => (folder = putNewFolder({name, parent})));
  return folder;
}

function renameFolder(folder, name) {
  const next = cleanFolderName(name);
  const now = folderById(folder.id);
  if (!now || !next || next === now.name || !mayChangeFolders([now])) return;
  stepOfFolders(() => replaceFolders((one) => one.id === now.id && (one.name = next)));
}

/**
 * What a flag of a folder means for its contents is told with their number.
 * @param {string} [shown] the numbers that stood beside «Не выгружать»
 */
function setFolderFlag(folder, flag, isOn, shown = '') {
  const now = folderById(folder.id);
  if (!now || !(isContentFlag(flag) ? mayChangeFolders([now]) : mayEdit())) return;
  if (isContentFlag(flag)) {
    setFolderExcluded(now, isOn, shown);
    return;
  }
  stepOfFolders(() =>
    replaceFolders((one) => {
      if (one.id === now.id) writeFlag(one, flag, isOn);
    }),
  );
  if (MARK_FLAGS.includes(flag)) return;
  const inside = refsInFolder(folderById(now.id));
  const reached = inside.filter(({record}) => hasRecordFlag(record, flag) === isOn);
  toast(`${tr(FLAG_WORDS[flag][isOn ? 'on' : 'off'])}: ${reached.length}`);
}
function setFolderExcluded(folder, isOn, shown) {
  const change = gameAfterFlag(folder, isOn);
  const value = `flag:${folder.id}:${isOn}`;
  const run = () => setFolderFlag(folder, 'isExcluded', isOn);
  if (!mayChangeGame(change, {value, run, shown})) return;
  stepOfFolders(() =>
    replaceFolders((one) => one.id === folder.id && writeFlag(one, 'isExcluded', isOn)),
  );
  toast(`${tr(FLAG_WORDS.isExcluded[isOn ? 'on' : 'off'])}: ${change.refs.length}`);
}

/** The folder as it is now; an older menu, dialog or drag may name one that is gone. @returns {?Folder} */
function livingFolder(folder) {
  const now = folderById(folder.id);
  if (!now) toast('Папки уже нет, поэтому ничего не изменено');
  return now;
}

/**
 * Puts objects into a folder, or takes them out of all folders.
 * @param {Ref[]} refs @param {?Folder} folder null: the top
 * @param {{newName?: string, shown?: string}} [how] a folder made in the same step; the numbers that the person has seen
 * @returns {Ref[]} the moved ones
 */
function moveRefs(refs, folder, {newName = '', shown = ''} = {}) {
  if (folder?.filter || (folder && !livingFolder(folder))) return [];
  if (!mayChangeFolders([folder]) || (newName && !hasRoomForFolder())) return [];
  const id = folder?.id || '';
  const moving = newName ? refs : refs.filter(({record}) => (record.folder || '') !== id);
  if (!moving.length) return [];
  const {free: movable, locked} = splitLocked(presentRefs(moving));
  const change = gameAfterRefs(movable, folder);
  const forGame = gameText(change);
  const staying = locked.length ? tr(`Заблокировано и останется: ${locked.length}`) : '';
  return changeRefs(moving, {
    ...{action: 'folder', value: newName ? `new:${newName}` : id},
    label: `Перенести: ${movable.length}`,
    ...{done: 'Перенесено', effect: gameResult(change)},
    numbers: forGame && [forGame, staying].filter(Boolean).join('. '),
    isAlwaysAsked: !!forGame && forGame !== shown,
    isTold: true,
    apply(free) {
      const target = newName ? putNewFolder({name: newName, parent: folder}) : folder;
      for (const {record} of free) {
        if (target) record.folder = target.id;
        else delete record.folder;
      }
    },
  });
}

/**
 * @param {Folder} folder @param {?Folder} parent null: the top
 * @param {string} [shown] the numbers for the game that the person has seen
 */
function moveFolder(folder, parent, shown = '') {
  const now = livingFolder(folder);
  const into = parent && now ? livingFolder(parent) : null;
  if (!now || (parent && !into)) return;
  if (into?.filter || parentOfFolder(now) === into || now === into) return;
  if (into && isFolderInside(into, now)) {
    toast('Папку нельзя положить в неё саму');
    return;
  }
  if (!mayChangeFolders([now, into])) return;
  const change = gameAfterMove(now, into);
  const value = `move:${now.id}:${into?.id || ''}`;
  if (!mayChangeGame(change, {value, run: () => moveFolder(now, into), shown})) return;
  stepOfFolders(() => replaceFolders((one) => one.id === now.id && putFolderInto(one, into)));
  if (change.refs.length) toast(`Папка перенесена. ${gameResult(change)}`);
}

/* ---------- deleting a folder ---------- */

/**
 * Takes a folder away and leaves everything in it on the map, one level up. What is locked keeps the folder. When the
 * contents would come back into the game, it is done for all of them or not at all.
 * @param {string} [shown] the numbers for the game that the person has seen
 */
function dissolveFolder(folder, shown = '') {
  const now = folderById(folder.id);
  if (!now || !mayChangeFolders([now])) return;
  if (now.filter) {
    stepOfFolders(() => (active.folders = active.folders.filter(({id}) => id !== now.id)));
    return;
  }
  const change = gameWithout(now);
  const run = () => dissolveFolder(now);
  if (!mayChangeGame(change, {value: `dissolve:${now.id}`, run, shown})) return;
  const own = refsInFolder(now).filter(({record}) => folderOfRecord(record) === now);
  const {free, locked} = splitLocked(own);
  const inner = foldersIn(now);
  const lockedInner = inner.filter(({isLocked}) => isLocked);
  const isKept = locked.length + lockedInner.length > 0;
  if (isKept && !free.length && inner.length === lockedInner.length) {
    showBlock(null, structureBlock(lockedInner, locked));
    return;
  }
  const above = parentOfFolder(now);
  stepOfFolders(() => {
    for (const {record} of free) {
      if (above) record.folder = above.id;
      else delete record.folder;
    }
    const moved = new Set(inner.filter((one) => !one.isLocked).map(({id}) => id));
    replaceFolders((one) => moved.has(one.id) && putFolderInto(one, above));
    if (!isKept) active.folders = active.folders.filter(({id}) => id !== now.id);
  });
  if (!isKept) {
    const told = `Папка удалена. Объекты остались на карте: ${own.length}`;
    toast([told, gameResult(change)].filter(Boolean).join('. '));
  } else
    showBlock(null, {
      ...structureBlock(lockedInner, locked),
      reason: `Папка осталась: в ней есть заблокированное (${locked.length + lockedInner.length})`,
    });
}

/** The locks of some folders and objects, whichever they are: a layer as well. */
function structureBlock(folders, refs) {
  const causes = lockCauses(refs);
  const all = [...new Set([...folders, ...causes.folders])];
  return {
    reason: lockReason({...causes, folders: all}),
    fixLabel: 'Снять блокировку',
    fix() {
      if (unlockStructure(all, causes.refs) && causes.layers.length)
        setLayersLocked(causes.layers, 'edit', false);
    },
  };
}

/** What «Удалить с содержимым» would do now. */
function planOfRemoval(folder) {
  const {free, locked} = splitLocked(refsInFolder(folder));
  const kept = new Set(
    [
      ...locked.map(({record}) => folderOfRecord(record)),
      ...folderBranch(folder).filter(({isLocked}) => isLocked),
    ].flatMap((one) => foldersUpFrom(one)),
  );
  const isShown = recordSight(layerView());
  return {
    ...{free, locked},
    folders: folderBranch(folder).filter((one) => !kept.has(one)),
    unseen: free.filter(({list, record}) => !isShown(list, record)).length,
  };
}
const planText = ({free, locked, folders, unseen}) =>
  [
    `Будет удалено объектов: ${free.length}, папок: ${folders.length}`,
    locked.length && `Заблокировано и останется: ${locked.length}`,
    unseen && `Сейчас не видно: ${unseen}`,
  ]
    .filter(Boolean)
    .map(tr)
    .join('. ');

/** The destructive choice: it is always asked about, with the numbers. */
async function removeFolder(folder) {
  const start = folderById(folder.id);
  if (!start || start.filter || !mayChangeFolders([start])) return;
  const [doc, step, asked] = [active, newestStep(), planText(planOfRemoval(start))];
  const hint = 'Форма земли останется. Вернуть всё можно через «Отменить».';
  if (!(await askBox('Удалить папку с содержимым?', `${asked}.`, 'Удалить', hint))) return;
  // a task may have worked while the question was open
  const now = active === doc ? folderById(folder.id) : null;
  if (!now || step !== newestStep() || planText(planOfRemoval(now)) !== asked) {
    toast('Карта или выделение уже другие, поэтому ничего не изменено');
    return;
  }
  if (!mayChangeFolders([now])) return;
  const {free, locked, folders} = planOfRemoval(now);
  if (!free.length && !folders.length) {
    showBlock(
      null,
      structureBlock(
        folderBranch(now).filter(({isLocked}) => isLocked),
        locked,
      ),
    );
    return;
  }
  stepOfFolders(() => {
    dropRecords(free);
    dropPlacedLinks();
    active.folders = active.folders.filter(({id}) => !folders.some((one) => one.id === id));
  });
  if (isSceneShown() && T3) placePois3D();
  tellSkipped(`Удалено: ${free.length}`, locked);
}
