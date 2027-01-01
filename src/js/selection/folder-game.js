/* ================= «Не выгружать» through a folder: what a change of folders does to the game ================= */
// The flag of a folder holds for everything inside, so it cannot pass over single objects. Turning it, moving a folder and
// taking a folder away are therefore done as a whole or not at all: when an object or a folder inside is locked against
// changes, the map stays as it is. The numbers are shown before the change, in the menu or the dialog that offers it, or
// else in a note that asks.

/**
 * @typedef {object} GameChange what another arrangement would do to the game
 * @property {Ref[]} refs objects that would leave the game or come back
 * @property {Ref[]} locked those of them that are locked against changes
 * @property {Folder[]} lockedFolders inner folders under a lock for whose contents the same would change
 * @property {boolean} isLeaving they leave the game; otherwise they come back
 */

/**
 * @param {Folder[]} folders the list as it would be
 * @param {Map<object, string>} [places] record → id of its new folder, '' for the top
 * @returns {GameChange}
 */
function gameChange(folders, places = new Map()) {
  const next = {folders};
  const isOut = ({isExcluded}) => isExcluded;
  const [before, after] = [active, next].map((doc) => branchesOf(isOut, doc));
  const isLeft = ({record}) =>
    !!record.isExcluded || after.has(places.has(record) ? places.get(record) : record.folder);
  const refs = Object.entries(objectLists())
    .flatMap(([list, records]) => records.map((record) => ({list, record})))
    .filter((ref) => hasArrangedFlag(ref.record, 'isExcluded') !== isLeft(ref));
  const turned = allFolders().filter(
    ({id}) => folderById(id, next) && before.has(id) !== after.has(id),
  );
  return {
    ...{refs, locked: splitLocked(refs).locked},
    lockedFolders: turned.filter((folder) => hasFolderFlag(folder, 'isLocked')),
    isLeaving: refs.length ? isLeft(refs[0]) : turned.some(({id}) => after.has(id)),
  };
}

/** The numbers before a change; empty when nothing changes for the game. @param {GameChange} change */
function gameText({refs, locked, lockedFolders, isLeaving}) {
  if (!refs.length && !lockedFolders.length) return '';
  const unseen = unseenRefs(refs).length;
  return [
    `${tr(isLeaving ? 'Не будет выгружаться объектов' : 'Вернётся в игру объектов')}: ${refs.length}`,
    locked.length && `Заблокировано объектов: ${locked.length}`,
    lockedFolders.length && `Заблокировано папок: ${lockedFolders.length}`,
    unseen && `Сейчас не видно: ${unseen}`,
  ]
    .filter(Boolean)
    .map(tr)
    .join('. ');
}
/** What is told after it. @param {GameChange} change */
const gameResult = ({refs, isLeaving}) =>
  refs.length ? `${tr(FLAG_WORDS.isExcluded[isLeaving ? 'on' : 'off'])}: ${refs.length}` : '';

/**
 * Asked before a step of undo is made, after the guards of the folder itself.
 * @param {GameChange} change
 * @param {{value: string, run: () => void, shown: string}} action what is done; `shown` are the numbers that the person
 *   has seen beside it
 * @returns {boolean} whether it may go on now
 */
function mayChangeGame(change, {value, run, shown}) {
  const numbers = gameText(change);
  if (!numbers) return true;
  const {refs, locked, lockedFolders} = change;
  if (locked.length || lockedFolders.length) {
    showBlock(null, {
      ...structureBlock(lockedAround(lockedFolders), locked),
      reason: `${numbers}. ${tr('Папка меняется только целиком, поэтому ничего не изменено')}`,
    });
    return false;
  }
  return mayChangeUnseen(refs, {
    ...{action: 'folder-game', value, label: 'Применить', run},
    ...{numbers, isAlwaysAsked: numbers !== shown},
  });
}

/* ---------- the lists as they would be ---------- */

/** The game after a flag of a folder. */
const gameAfterFlag = (folder, isOn) =>
  gameChange(changedFolders((one) => one.id === folder.id && writeFlag(one, 'isExcluded', isOn)));
/** The game after a folder has moved. @param {?Folder} parent null: the top */
const gameAfterMove = (folder, parent) =>
  gameChange(changedFolders((one) => one.id === folder.id && putFolderInto(one, parent)));
/** The game after objects have moved. @param {Ref[]} refs @param {?Folder} folder null: the top */
const gameAfterRefs = (refs, folder) =>
  gameChange(active.folders, new Map(refs.map(({record}) => [record, folder?.id || ''])));
/** The game without a folder whose contents lie one level up. */
function gameWithout(folder) {
  const above = parentOfFolder(folder);
  const inner = new Set(foldersIn(folder).map(({id}) => id));
  const folders = changedFolders((one) => inner.has(one.id) && putFolderInto(one, above));
  const own = refsInFolder(folder).filter(({record}) => folderOfRecord(record) === folder);
  return gameChange(
    folders.filter(({id}) => id !== folder.id),
    new Map(own.map(({record}) => [record, above?.id || ''])),
  );
}
