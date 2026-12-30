/* ================= The destination of a save: what lies there, and what the person has agreed to replace ================= */
// An answer is about the file as it was when the question was asked. Every question and every request for access takes
// time, so the destination is looked at again after each of them, and once more right before the write. The page cannot
// lock a file: a change between that last look and the write stays unseen.

/**
 * @typedef {object} Review one save and what has been agreed to so far. A retry begins with a new one
 * @property {SavePlace} target
 * @property {UnreadOriginal[]} unread
 * @property {boolean} isFirst whether the place is new for the project
 * @property {boolean} isCopy
 * @property {?string} accepted the stamp of what may be replaced; null: nothing may lie there. The window of the browser
 *   has asked about a file that was chosen in it, so its stamp comes with the place
 * @property {?string} warnedFor the stamp that the warning about an unread history was about
 * @property {boolean} hasAccess
 *
 * @typedef {object} Seen
 * @property {?object} handle
 * @property {?string} stamp null when nothing is there
 * @property {() => Promise<string>} [read]
 * @property {Error} [refusal] the page may not look yet
 * @property {?UnreadOriginal} [original] the protected project that lies there
 */

const UNREADABLE = 'unreadable'; // a stamp for a file that is there and cannot be read
const isKind = (error, name) => error?.name === name;

/** @returns {Review} */
const newReview = ({target, isFirst, isCopy}, unread) => ({
  ...{target, isFirst, isCopy, unread},
  ...{accepted: target.stamp ?? null, warnedFor: null, hasAccess: false},
});

async function allowAccess(handle, mode = 'readwrite') {
  if (!handle.queryPermission) return;
  if ((await handle.queryPermission({mode})) === 'granted') return;
  if ((await handle.requestPermission({mode})) !== 'granted')
    throw new DOMException('The permission was not granted', 'NotAllowedError');
}

const fileStamp = ({lastModified, size}) => `${lastModified}:${size}`;

/* ---------- looking, which changes nothing ---------- */

/** @returns {Promise<?object>} null when a new place has no such file */
async function handleAt({dir, name, handle}, isFirst) {
  if (!dir) return handle;
  try {
    return await dir.getFileHandle(name);
  } catch (error) {
    if (isFirst && isKind(error, 'NotFoundError')) return null;
    throw error;
  }
}

/** @param {Review} review @returns {Promise<Seen>} */
async function lookAt({target, isFirst}) {
  if (target.kind === 'library') {
    const entry = await readStored('library', target.id);
    if (!entry) throw new DOMException('The entry is gone', 'NotFoundError');
    return {handle: null, stamp: entry.stamp, read: () => readStored('data', target.id)};
  }
  let handle = null;
  try {
    handle = await handleAt(target, isFirst);
    if (!handle) return {handle, stamp: null};
    const file = await handle.getFile();
    return {handle, stamp: fileStamp(file), read: () => file.text()};
  } catch (error) {
    handle ||= target.handle || null;
    if (isKind(error, 'NotAllowedError')) return {handle, stamp: null, refusal: error};
    if (!isFirst) throw error;
    return {handle, stamp: UNREADABLE, read: () => Promise.reject(error)};
  }
}

/* ---------- agreeing ---------- */

const REPLACE_HINT = 'Прежнее содержимое файла вернуть будет нельзя.';
const askOverwrite = (title, text) => askBox(title, text, 'Заменить файл', REPLACE_HINT);

/** The usual question about contents that nobody has agreed to replace. */
function askReplace({isFirst, accepted}) {
  if (!isFirst)
    return askOverwrite(
      'Файл изменился вне Картографа',
      'После последнего чтения или записи этот проект изменили в другом месте. Чтобы оставить оба, нажмите «Отмена» и сохраните проект через «Сохранить как…».',
    );
  if (accepted === null)
    return askOverwrite('Заменить файл в папке?', 'В этой папке уже есть файл с таким именем.');
  return askOverwrite(
    'Файл изменился вне Картографа',
    'После последнего чтения в этот файл записали другое содержимое. Чтобы оставить его, нажмите «Отмена» и выберите другое имя или место.',
  );
}

/**
 * Asks the next question about what lies there.
 * @param {Review} review takes the answer
 * @param {Seen} seen
 * @returns {Promise<?('agreed'|'other'|'cancelled')>} null: nothing more to ask
 */
async function askAboutSeen(review, seen) {
  const {target, unread, isCopy, warnedFor} = review;
  const {stamp, original, refusal} = seen;
  const isThere = stamp !== null;
  const isNew = isThere && stamp !== review.accepted;
  const isWarned = warnedFor !== null;
  const mayBeUnread = isThere && (isWarned ? !isNew && warnedFor !== stamp : isNew);
  const risk = mayBeUnread ? await riskOfContents(seen.read, unread.length > 0) : '';
  const isKnown = !!original && !isWarned && (isThere || !!refusal);
  if (isKnown || risk) {
    const about = {target, isCopy, isSame: !!original, risk: risk || 'newer'};
    const answer = await askUnread(isKnown ? {...about, risk: 'newer'} : about);
    if (answer !== 'write') return answer || 'cancelled';
    review.warnedFor = refusal ? original.stamp : stamp;
    // a change of the original since it was read is one more thing to agree to
    review.accepted = isKnown ? original.stamp : stamp;
    return 'agreed';
  }
  if (!isNew) return null;
  if (!(await askReplace(review))) return 'cancelled';
  review.accepted = stamp;
  return 'agreed';
}

async function allowReview({target, isFirst}, {handle}) {
  if (target.dir) await allowAccess(target.dir);
  if (handle) await allowAccess(handle);
  else if (!target.dir && !isFirst && target.handle) await allowAccess(target.handle);
}

/**
 * Asks until the person has agreed to replace exactly what lies at the destination. Nothing is created or written.
 * @param {Review} review
 * @returns {Promise<'cancelled'|'other'|Seen>} «other»: the person wants another place
 */
async function agreeOn(review) {
  const {target, isFirst, unread} = review;
  // a download gets a new name from the browser, and a new entry of the library a new id
  if (target.kind === 'download' || (isFirst && target.kind === 'library'))
    return {handle: null, stamp: null};
  for (;;) {
    const seen = await lookAt(review);
    seen.original = await originalAt(unread, target, seen.handle);
    const answer = await askAboutSeen(review, seen);
    if (answer === 'agreed') continue;
    if (answer) return answer;
    if (review.hasAccess && seen.refusal) throw seen.refusal;
    if (review.hasAccess) return seen;
    await allowReview(review, seen);
    review.hasAccess = true;
  }
}
