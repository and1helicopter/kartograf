/* ================= Copies for recovery: automatic, before an operation, emergency, of another tab ================= */
// They are separate from saving by hand and never touch its place. The copies of replaced maps stay in the old database
// (kept-maps.js), so that older builds still see them.

/** @typedef {'auto'|'before'|'emergency'|'tab'|'old'} CopyKind */
const LIMITED_COPIES = ['auto', 'before']; // the others were made because something went wrong: only a person removes them
const DAY_MS = 86400000;
const MINUTE_MS = 60000;

/**
 * Stores the open project as a copy.
 * @param {CopyKind} kind
 * @param {{id?: string, partialId?: string, reason?: string}} [options] `id`: the copy that this one replaces;
 *   `partialId`: the one that it replaces when it has to go without the named branches
 * @returns {Promise<{id: string, lack: CopyLack}>} only after the transaction is complete
 */
async function keepCopy(kind, {id = '', partialId = '', reason = ''} = {}) {
  const record = projectRecord();
  const about = {...aboutProject(), id: id || newStorageId(), kind, reason, at: Date.now()};
  const put = (form, lack) => {
    // an earlier copy with its branches is worth more than a newer one without them
    if (lack === 'branches') about.id = partialId || newStorageId();
    return putWithData('copies', {...about, size: recordSize(form), lack}, form);
  };
  const lack = await putRecord(record, put, {mayLackBranches: kind === 'emergency'});
  return {id: about.id, lack};
}

/** Bytes of the heights, the biomes and the history: the rest of a record is small beside them. */
const recordSize = ({world, regions, historyBytes = 0}) =>
  [world, ...regions].reduce(
    (sum, {elev: heights, biome: biomes, terrainTiles = new Map()}) =>
      sum + heights.byteLength + biomes.byteLength + terrainBytes({terrainTiles}),
    historyBytes,
  );

/**
 * What the limits take away: automatic copies only, and never the newest of them.
 * @param {{id: string, kind: CopyKind, at: number, size: number}[]} copies
 * @param {{copies: number, days: number, size: number}} limits `size` in MB
 * @returns {string[]} ids
 */
function copiesToDrop(copies, limits, now = Date.now()) {
  const own = copies.filter(({kind}) => LIMITED_COPIES.includes(kind));
  own.sort((one, other) => other.at - one.at);
  let bytes = 0;
  const isOver = ({at, size}, k) => {
    bytes += size || 0;
    const isOld = now - at > limits.days * DAY_MS;
    return k > 0 && (k >= limits.copies || isOld || bytes > limits.size * MEGABYTE);
  };
  return own.filter(isOver).map(({id}) => id);
}

/** @returns {Promise<number>} how many have gone */
async function pruneCopies() {
  const extra = copiesToDrop(await listStored('copies'), savingOptions);
  if (extra.length) await removeStored('copies', extra);
  return extra.length;
}

/* ---------- once in a while ---------- */

let copiedRevision = 0; // the revision that the last automatic copy holds
let copiedAt = Date.now();
let isCopyRefused = false; // told once, like a refused background copy

/** Called after a background copy is stored. Without a change since the last copy there is nothing to add. */
async function keepIntervalCopy() {
  const {interval} = savingOptions;
  const isDue = interval > 0 && Date.now() - copiedAt >= interval * MINUTE_MS;
  if (!isDue || copiedRevision === projectRevision) return;
  copiedAt = Date.now();
  copiedRevision = projectRevision;
  try {
    await keepCopy('auto');
    await pruneCopies();
    isCopyRefused = false;
  } catch {
    if (!isCopyRefused) toast('Автоматическую копию записать не удалось: браузер не дал места');
    isCopyRefused = true;
  }
}

/* ---------- before an operation that the history cannot take back ---------- */

/** @param {string} reason the name of the operation @returns {Promise<boolean>} whether to go on */
async function backupBefore(reason) {
  try {
    await keepCopy('before', {reason});
  } catch {
    return askBox(
      'Копию перед операцией сделать не удалось',
      'Браузер не дал её записать: нет места или хранение запрещено. Вернуть карту такой, как сейчас, будет нельзя.',
      'Продолжить без копии',
    );
  }
  try {
    await pruneCopies();
  } catch {
    // the copy itself is stored; the extra ones go next time
  }
  return true;
}
