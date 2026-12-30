/* ================= The original of a project whose history a newer Kartograf has written ================= */
// Such a project opens without its history, and a save over the original would lose that history for good. So the
// original is remembered with the project, and only an explicit answer lets a save replace it.
// The window «Сохранить» of the browser empties the file that is chosen in it before the page can ask anything. So while
// there is such an original, a file is chosen by its folder and its name: neither changes anything on the disk.

/**
 * @typedef {object} UnreadOriginal
 * @property {?SavePlace} place null when the page has no access to it: then its contents tell it
 * @property {string} key of its place; it stays known when the place itself cannot be stored
 * @property {string} name
 * @property {string} stamp what the original was like when it was read
 */

const isNewerHistory = (history) => history?.v > SAVED_HISTORY;
const hasUnread = () => projectState().unread.length > 0;

/** @param {{place: ?SavePlace, name: string, stamp: string}} original */
function protectOriginal({place, name, stamp}) {
  projectState().unread = [{place, key: place?.key || '', name, stamp}];
}
/** For a record of the browser. A copy holds no handles, like the copy itself has no place. */
const packUnread = (isWithHandle) =>
  projectState().unread.map((original) => {
    const {place} = original;
    return place?.handle && !isWithHandle ? {...original, place: null} : original;
  });
/** @param {any} raw a list, or the single original of an earlier record */
const readUnread = (raw) =>
  [raw || []]
    .flat()
    .filter((one) => typeof one?.name === 'string' && typeof one.stamp === 'string')
    .map(({place, key, name, stamp}) => {
      return {place: place || null, key: key || place?.key || '', name, stamp};
    });

/** Both lists without repetitions. Of two entries about one place the first stays. */
function joinUnread(first, second) {
  const isSame = (one, other) =>
    one.key && other.key
      ? one.key === other.key
      : one.name === other.name && one.stamp === other.stamp;
  return [...first, ...second.filter((other) => !first.some((one) => isSame(one, other)))];
}

/* ---------- is it an original ---------- */

/**
 * @param {UnreadOriginal[]} unread
 * @param {SavePlace} target
 * @param {?object} handle of the file that is there
 * @returns {Promise<?UnreadOriginal>} the original that lies there, as far as the page can tell without its contents
 */
async function originalAt(unread, target, handle) {
  for (const original of unread) {
    const {place, key} = original;
    if (target.key && target.key === key) return original;
    if (handle && place?.handle && (await handle.isSameEntry?.(place.handle))) return original;
  }
  return null;
}

/**
 * A file that is not known to be an original may still be one: the page may have no handle of it, and one file may have
 * two names.
 * @param {() => Promise<string>} read
 * @param {boolean} isUnsure whether contents that cannot be read may belong to an original
 * @returns {Promise<''|'newer'|'unknown'>}
 */
async function riskOfContents(read, isUnsure) {
  try {
    const text = await read();
    if (!text) return '';
    const {history} = JSON.parse(text);
    return isNewerHistory(history) ? 'newer' : '';
  } catch {
    return isUnsure ? 'unknown' : '';
  }
}

/* ---------- names that stay clear of the original ---------- */

/** The name that a save offers: never the one of an original, which may lie in the same folder. */
function offeredFileName() {
  const usual = projectFileName();
  const taken = projectState().unread.map(({name}) => name.toLowerCase());
  let name = usual;
  for (let i = 2; taken.includes(name.toLowerCase()); i++)
    name = usual.replace('.kartograf.json', `-${i}.kartograf.json`);
  return name;
}
function typedFileName(text) {
  const name = text.replace(/[\\/:*?"<>|]/g, '_');
  return /\.json$/i.test(name) ? name : `${name}.kartograf.json`;
}

/* ---------- the question ---------- */

const UNREAD_TEXTS = {
  newer:
    'Историю в нём записала более новая версия Картографа, и здесь она не прочитана. Если перезаписать проект, его прежние шаги, ветки и версии пропадут, вернуть их будет нельзя.',
  unknown:
    'Этот файл не удалось прочитать. Возможно, это исходный проект с историей из более новой версии Картографа. Если перезаписать его, вернуть прежнее содержимое будет нельзя.',
};

/**
 * @param {{target: SavePlace, isSame: boolean, risk: 'newer'|'unknown', isCopy: boolean}} about `isSame`: the original
 *   itself, and not a file that may be it
 * @returns {Promise<?('write'|'other')>} null: cancelled
 */
function askUnread({target, isSame, risk, isCopy}) {
  setText($('unreadTitle'), isSame ? 'Перезаписать исходный проект?' : 'Перезаписать файл?');
  setText($('unreadPlace'), [tr(PLACE_KINDS[target.kind]), target.name].join(' · '));
  setText($('unreadText'), UNREAD_TEXTS[risk]);
  setText($('unreadOther'), isCopy ? 'Сохранить копию…' : 'Сохранить как…');
  return askAbove('unreadModal', {focus: $('unreadOther')});
}
for (const [id, answer] of [
  ['unreadCancel', null],
  ['unreadGo', 'write'],
  ['unreadOther', 'other'],
])
  $(id).onclick = () => answerQuestion('unreadModal', answer);
