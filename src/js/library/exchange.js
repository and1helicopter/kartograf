/* ================= Library of resources: files for another browser or another person ================= */
// `kartograf-library/1` is JSON. A file is checked entry by entry: what is good is added, what is not is counted and named.
// Names out of a file reach the page only as text.

const LIBRARY_FORMAT = 'kartograf-library/1';
const MAX_LIBRARY_FILE = 20e6;
const MAX_LIBRARY_ENTRIES = 1000;

/** @param {LibraryItem[]} items */
async function exportResources(items) {
  if (!items.length) {
    toast('Нечего сохранять: список пуст');
    return;
  }
  const entries = items.map(({key, type, id, name, payload}) => {
    const {folder, tags} = markOf(key);
    return {
      ...{type, id, name, version: versionOfResource(key), payload},
      ...(folder && {folder}),
      ...(tags?.length && {tags}),
    };
  });
  const text = JSON.stringify({format: LIBRARY_FORMAT, items: entries});
  if (text.length > MAX_LIBRARY_FILE) {
    toast('Получился слишком большой файл. Отберите меньше ресурсов');
    return;
  }
  const name = items.length === 1 ? items[0].name : 'kartograf';
  await offerFile(`${slug(name)}.library.json`, text);
}

/** @returns {{good: {item: LibraryItem, mark: LibraryMark}[], skipped: string[]}} throws for a file of another kind */
function readLibraryFile(text) {
  const raw = JSON.parse(text);
  if (raw?.format !== LIBRARY_FORMAT || !Array.isArray(raw.items))
    throw new Error(tr('это не файл библиотеки Картографа'));
  const good = [];
  const skipped = [];
  for (const entry of raw.items.slice(0, MAX_LIBRARY_ENTRIES)) {
    const name = cutText(entry?.name, 80) || tr('Без названия');
    const type = LIBRARY_TYPES[entry?.type] && entry.type;
    const isSmall = JSON.stringify(entry?.payload ?? '').length <= MAX_RESOURCE_BYTES;
    const payload = type && isSmall ? LIBRARY_TYPES[type].read(entry.payload) : null;
    if (!payload) {
      const why = !type ? 'неизвестный тип' : isSmall ? 'повреждён' : 'слишком велик';
      skipped.push(`${name} — ${tr(why)}`);
      continue;
    }
    const id = typeof entry.id === 'string' ? entry.id.slice(0, 60) : newStructureId();
    const {folder, tags, version} = readMark(entry);
    good.push({item: {...resourceOf(type, id, name), payload}, mark: {folder, tags, version}});
  }
  const over = raw.items.length - MAX_LIBRARY_ENTRIES;
  if (over > 0) skipped.push(`${tr('Сверх предела')}: ${over}`);
  return {good, skipped};
}

async function importResources(file) {
  if (!file) return;
  try {
    if (file.size > MAX_LIBRARY_FILE) throw new Error(tr('файл слишком большой'));
    const {good, skipped} = readLibraryFile(await file.text());
    let added = 0;
    let known = 0;
    for (const {item, mark} of good) {
      const same = resourceByKey(item.key);
      if (same && sameValue(same.payload, item.payload)) {
        known++;
        continue;
      }
      // another thing under the same id: both stay
      const own = same ? {...item, ...resourceOf(item.type, newStructureId(), item.name)} : item;
      if (await putResource(own, mark)) added++;
      else skipped.push(`${item.name} — ${tr('не сохранён')}`);
    }
    libraryReport = {added, known, skipped};
  } catch (error) {
    libraryReport = {added: 0, known: 0, skipped: [], error: error.message};
  }
  renderResources();
}
/** @type {?{added: number, known: number, skipped: string[], error?: string}} what the last file has given */
let libraryReport = null;
function reportPart() {
  const {added, known, skipped, error} = libraryReport;
  const lines = error
    ? [partHint(`${tr('Файл не прочитан')}: ${error}`)]
    : [
        partHint(
          `${tr('Добавлено')}: ${added}. ${tr('Уже были')}: ${known}. ${tr('Пропущено')}: ${skipped.length}`,
        ),
      ];
  if (skipped.length)
    lines.push(
      buildPart(
        'ul',
        {className: 'libskipped'},
        ...skipped.slice(0, 50).map((text) => namePart(text, 'li')),
      ),
    );
  const close = partButton('Понятно', () => {
    libraryReport = null;
    renderResources();
  });
  return buildPart('div', {className: 'stack libreport', role: 'status'}, ...lines, close);
}
