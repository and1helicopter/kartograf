/* ================= Storing a record of the browser: what gives way when there is no room ================= */
// Ordinary steps of the history give way first. Named branches never go silently: a copy without them says so, and the
// background copy keeps its last good state instead.

/** @typedef {''|'steps'|'branches'} CopyLack what a stored record lacks: ordinary steps, or all of its history */

const isNoSpace = (error) => causeOfFailure(error, true) === 'space';

/** One more attempt after the automatic copies that are beyond their limits anyway have gone. */
async function withRoom(put) {
  try {
    return await put();
  } catch (error) {
    if (!isNoSpace(error) || !(await makeRoom())) throw error;
    return put();
  }
}
/** @returns {Promise<boolean>} whether anything has gone; what the limits keep stays whatever happens */
async function makeRoom() {
  try {
    return (await pruneCopies()) > 0;
  } catch {
    return false; // the first failure is the one to tell
  }
}

/**
 * @param {object} record see `projectRecord`
 * @param {(form: object, lack: CopyLack) => Promise<any>} put stores one form of the record in one transaction
 * @param {{mayLackBranches?: boolean}} [options]
 * @returns {Promise<CopyLack>} rejects when nothing has been stored
 */
async function putRecord(record, put, {mayLackBranches = false} = {}) {
  try {
    await withRoom(() => put(record, ''));
    return '';
  } catch (error) {
    if (!record.history || !isNoSpace(error)) throw error;
  }
  const least = leastHistory(record.history);
  try {
    await put({...record, ...least}, 'steps');
    return 'steps';
  } catch (error) {
    if (!least.history || !mayLackBranches || !isNoSpace(error)) throw error;
  }
  await put({...record, history: null, historyBytes: 0}, 'branches');
  return 'branches';
}
