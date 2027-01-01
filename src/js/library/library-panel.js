/* ================= Panel «Библиотека ресурсов» ================= */
// One list for all types. Tools open it already filtered. A project that uses an item has a copy of its own, so nothing
// that happens here changes a map, except what a person applies to it.

const libraryView = {
  ...{text: '', type: '', filter: 'all', folder: '', tag: '', collection: ''},
  ...{isCompact: false, chosen: ''},
};
const LIBRARY_FILTERS = {
  all: 'Все',
  favourite: 'Избранные',
  recent: 'Недавние',
  own: 'Свои',
};
let isLibraryDue = false;

/** @param {string} [type] of LIBRARY_TYPES: the list shows only it */
function openLibrary(type = '') {
  if (type !== libraryView.type)
    Object.assign(libraryView, {type, folder: '', tag: '', collection: '', chosen: ''});
  openPanel('resources');
  if (!resources.isLoaded) loadResources();
  renderResources();
}
/** Draws the panel once for all the changes of a frame. */
function renderResources() {
  if (isLibraryDue) return;
  isLibraryDue = true;
  requestAnimationFrame(() => {
    isLibraryDue = false;
    if (!active || !isPanelShown('resources')) return;
    if (!resources.isLoaded) loadResources(); // the panel was open when the page closed
    fillLibrary();
  });
}
/** Something has been put into the library or taken out of it. */
function libraryChanged() {
  renderResources();
  renderAppearance();
}

/* ---------- what is shown ---------- */

function shownResources() {
  const {text, type, filter, folder, tag, collection} = libraryView;
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inCollection = new Set(resources.collections.find(({id}) => id === collection)?.keys);
  const list = allResources().filter((item) => {
    const mark = markOf(item.key);
    if (type && item.type !== type) return false;
    if (filter === 'favourite' && !mark.isFavourite) return false;
    if (filter === 'recent' && !mark.usedAt) return false;
    if (filter === 'own' && item.isBuiltIn) return false;
    if (folder && mark.folder !== folder) return false;
    if (tag && !mark.tags?.includes(tag)) return false;
    if (collection && !inCollection.has(item.key)) return false;
    const where = [item.name, tr(LIBRARY_TYPES[item.type].name), mark.folder, ...(mark.tags || [])];
    return words.every((word) => where.join(' ').toLowerCase().includes(word));
  });
  if (filter === 'recent') list.sort((a, b) => markOf(b.key).usedAt - markOf(a.key).usedAt);
  return list;
}
const knownMarks = (pick) =>
  [...new Set([...resources.marks.values()].flatMap(pick).filter(Boolean))].sort();

/* ---------- the panel ---------- */

function fillLibrary() {
  const parts = [
    partHint('Взятое из библиотеки копируется в проект. Удаление здесь карту не меняет.'),
  ];
  if (!resources.isLoaded) parts.push(partHint('Библиотека открывается…'));
  if (resources.error) parts.push(partHint(resources.error));
  if (libraryReport) parts.push(reportPart());
  parts.push(...libraryFilters());
  const list = buildPart('div', {
    className: `liblist${libraryView.isCompact ? ' compact' : ''}`,
    id: 'libraryList',
  });
  fillLibraryList(list);
  parts.push(
    list,
    libraryPart('put', 'Добавить из проекта', putPart),
    libraryPart('inProject', 'Взято в эту карту', projectPart),
    libraryPart('signs', 'Знаки на этой карте', signReferencePart),
    libraryPart('sets', 'Наборы ресурсов', collectionsPart),
  );
  refillBox($('resourcesBody'), parts);
}
const openLibraryParts = new Set(['put']);
function libraryPart(id, title, fill) {
  const isOpen = openLibraryParts.has(id);
  const summary = buildPart('summary', {textContent: title});
  const part = buildPart('details', {className: 'more genpart', open: isOpen}, summary);
  if (isOpen) part.append(buildPart('div', {className: 'stack'}, ...fill()));
  summary.onclick = (e) => {
    e.preventDefault();
    if (!openLibraryParts.delete(id)) openLibraryParts.add(id);
    renderResources();
  };
  return part;
}

function libraryFilters() {
  const change = (key) => (value) => {
    Object.assign(libraryView, {[key]: value, chosen: ''});
    renderResources();
  };
  const search = buildPart('input', {
    ...{type: 'search', placeholder: 'Найти ресурс', value: libraryView.text},
    aria: {label: 'Найти ресурс'},
  });
  // the field is not made anew while somebody types in it
  search.oninput = () => {
    libraryView.text = search.value;
    fillLibraryList($('libraryList'));
  };
  const types = [
    ['', 'Все типы'],
    ...Object.entries(LIBRARY_TYPES).map(([id, {many}]) => [id, many]),
  ];
  const seg = buildPart('div', {className: 'seg small looktabs', role: 'group'});
  seg.setAttribute('aria-label', 'Какие ресурсы');
  for (const [id, name] of Object.entries(LIBRARY_FILTERS)) {
    const button = buildPart('button', {
      textContent: name,
      aria: {pressed: id === libraryView.filter},
    });
    button.onclick = () => change('filter')(id);
    seg.append(button);
  }
  const more = [
    ['folder', 'Все папки', knownMarks(({folder}) => folder).map((name) => [name, name])],
    ['tag', 'Все метки', knownMarks(({tags}) => tags || []).map((name) => [name, name])],
    ['collection', 'Все наборы', resources.collections.map(({id, name}) => [id, name])],
  ]
    .filter(([, , options]) => options.length)
    .map(([key, all, options]) =>
      partSelect(all, libraryView[key], [['', tr(all)], ...options], change(key), {
        hasUserText: true,
      }),
    );
  return [
    search,
    partSelect('Тип ресурса', libraryView.type, types, change('type')),
    seg,
    ...(more.length ? [buildPart('div', {className: 'libselects'}, ...more)] : []),
    libraryActions(),
  ];
}
function libraryActions() {
  const file = buildPart('input', {type: 'file', accept: '.json,application/json'});
  file.hidden = true;
  file.onchange = () => importResources(file.files[0]);
  const {isCompact} = libraryView;
  return buildPart(
    'div',
    {className: 'props-actions'},
    partButton(isCompact ? 'Карточки' : 'Списком', () => {
      libraryView.isCompact = !isCompact;
      renderResources();
    }),
    partButton('Из файла…', () => file.click()),
    partButton('Показанное в файл', () =>
      exportResources(shownResources().filter(({isBuiltIn}) => !isBuiltIn)),
    ),
    file,
  );
}

const MAX_SHOWN_RESOURCES = 200;
function fillLibraryList(box) {
  const list = shownResources();
  box.replaceChildren(...list.slice(0, MAX_SHOWN_RESOURCES).flatMap(resourceCard));
  if (!list.length)
    box.append(partHint('Ничего не нашлось. Снимите отбор или добавьте ресурс из проекта.'));
  if (list.length > MAX_SHOWN_RESOURCES)
    box.append(partHint(`Показаны первые ${MAX_SHOWN_RESOURCES}. Уточните поиск.`));
}

/** @param {LibraryItem} item */
function resourceCard(item) {
  const {key, type, name, payload} = item;
  const {name: typeName, preview, facts, icon} = LIBRARY_TYPES[type];
  const isChosen = libraryView.chosen === key;
  const open = buildPart('button', {className: 'libname', aria: {expanded: isChosen}});
  if (preview && !libraryView.isCompact) {
    const canvas = buildPart('canvas', {width: 168, height: 84});
    preview(canvas, payload);
    open.append(canvas);
  } else {
    const sign = buildPart('span', {className: 'cmdicon'});
    sign.innerHTML = ribbonIcon(icon);
    open.append(sign);
  }
  open.append(namePart(name, 'b'), buildPart('small', {textContent: typeName}));
  if (!libraryView.isCompact) open.append(namePart(facts(payload).join(' · '), 'small'));
  open.onclick = () => {
    libraryView.chosen = isChosen ? '' : key;
    renderResources();
  };
  const {isFavourite} = markOf(key);
  const star = buildPart('button', {
    className: 'btn small icon libstar',
    textContent: isFavourite ? '★' : '☆',
    title: isFavourite ? 'Убрать из избранного' : 'В избранное',
    aria: {pressed: !!isFavourite},
  });
  star.onclick = () => putMark(key, {isFavourite: !isFavourite});
  const use = partButton('Использовать', () => useResource(item), {
    className: 'btn small primary',
  });
  const card = buildPart(
    'article',
    {className: `libcard${isChosen ? ' chosen' : ''}`, data: {type}},
    open,
    buildPart('div', {className: 'props-actions'}, use, star),
  );
  return isChosen ? [card, resourceDetails(item)] : [card];
}
function useResource(item) {
  LIBRARY_TYPES[item.type].use(item);
  noteResourceUse(item);
}

/* ---------- one item ---------- */

function resourceDetails(item) {
  const {key, name, isBuiltIn, type} = item;
  const {folder = '', tags = [], past = []} = markOf(key);
  const title = buildPart('input', {value: name, maxLength: 80, disabled: !!isBuiltIn});
  title.dataset.noi18n = '';
  title.onchange = () => {
    const text = title.value.trim();
    if (text) putResource({...item, name: text});
  };
  const folderInput = buildPart('input', {value: folder, maxLength: 60, placeholder: 'Без папки'});
  folderInput.onchange = () => putMark(key, {folder: folderInput.value.trim()});
  const tagInput = buildPart('input', {
    ...{value: tags.join(', '), maxLength: 300, placeholder: 'через запятую'},
  });
  tagInput.onchange = () => {
    const list = tagInput.value.split(',').map((tag) => tag.trim().slice(0, 40));
    putMark(key, {tags: [...new Set(list.filter(Boolean))].slice(0, 20)});
  };
  const actions = buildPart(
    'div',
    {className: 'props-actions'},
    partButton('Сделать копию', () => copyResource(item)),
    partButton('В файл', () => exportResources([item])),
  );
  const parts = [
    genField('Название', title, isBuiltIn ? 'Встроенный ресурс не меняется. Сделайте копию.' : ''),
    genField('Папка', folderInput),
    genField('Метки', tagInput),
    buildPart(
      'p',
      {className: 'hint'},
      namePart(LIBRARY_TYPES[type].facts(item.payload).join(' · ')),
    ),
    actions,
    collectionChecks(key),
  ];
  if (!isBuiltIn) {
    actions.append(
      partButton('Удалить…', () => askRemoveResource(item), {className: 'btn small danger'}),
    );
    parts.push(libraryPart('change', 'Изменить оригинал', () => changeOriginalPart(item)));
    if (past.length)
      parts.push(libraryPart('versions', 'Прежние версии', () => versionsPart(item, past)));
  }
  return buildPart('section', {className: 'stack libdetails', aria: {label: 'Ресурс'}}, ...parts);
}
async function copyResource(item) {
  const id = item.type === 'style' ? `custom-${Date.now().toString(36)}` : newStructureId();
  const name = `${item.name} — ${tr('копия')}`.slice(0, 80);
  const payload =
    item.type === 'style'
      ? styleDiff({...styleResolve(item.payload), id, name: {ru: name, en: name}})
      : structuredClone(item.payload);
  const copy = {...resourceOf(item.type, id, name), payload};
  if (!(await putResource(copy, {folder: markOf(item.key).folder}))) return;
  libraryView.chosen = copy.key;
  libraryView.filter = 'all';
  toast(`${tr('Копия в библиотеке')}: ${name}`);
}
async function askRemoveResource(item) {
  const text = `«${item.name}» исчезнет из библиотеки этого браузера вместе с прежними версиями. В проектах, где ресурс уже взят, он останется.`;
  if (await askBox('Удалить из библиотеки?', text, 'Удалить')) removeResource(item);
}
function versionsPart(item, past) {
  return [...past].reverse().map(({version, payload, at}) =>
    buildPart(
      'div',
      {className: 'looklistrow'},
      buildPart('span', {
        className: 'looklistname',
        textContent: `${tr('Версия')} ${version} · ${new Date(at).toLocaleDateString(lang())}`,
      }),
      partButton('Вернуть', async () => {
        const good = LIBRARY_TYPES[item.type].read(payload);
        if (!good) {
          toast('Эта версия повреждена');
          return;
        }
        if (await putResourceVersion(item, good)) toast(`${tr('Возвращена версия')} ${version}`);
      }),
    ),
  );
}

/* ---------- a change of the original ---------- */

/** What the change would be made from and who takes it. */
let originalDraft = {key: '', source: '', out: new Set()};
function changeOriginalPart(item) {
  if (originalDraft.key !== item.key) originalDraft = {key: item.key, source: '', out: new Set()};
  const {local, users} = LIBRARY_TYPES[item.type];
  const things = local().filter(({payload}) => !sameValue(payload, item.payload));
  const parts = [
    partHint(
      'Обычно меняют копию. Оригинал получит содержимое из открытого проекта, прежняя версия останется в списке версий. Другие проекты сохранят свою версию.',
    ),
  ];
  if (!things.length)
    return [
      ...parts,
      partHint('В проекте нет другого содержимого этого типа. Сначала создайте его.'),
    ];
  const source = things.find(({id}) => id === originalDraft.source);
  parts.push(
    genField(
      'Взять содержимое',
      partSelect(
        'Взять содержимое',
        source?.id || '',
        [['', tr('Выберите')], ...things.map(({id, name}) => [id, name || tr('Без названия')])],
        (id) => {
          originalDraft.source = id;
          renderResources();
        },
        {hasUserText: true},
      ),
    ),
  );
  const links = resourceLinks().filter(({lib}) => lib === item.key);
  const affected = users
    ? item.type === 'look'
      ? users(null, item)
      : links.flatMap((link) => users(link, item))
    : [];
  parts.push(
    buildPart('h3', {textContent: `Затронет на этой карте: ${affected.length}`}),
    ...affected.map((user) =>
      namedCheck(user.name, !originalDraft.out.has(user.id), (isIn) => {
        if (isIn) originalDraft.out.delete(user.id);
        else originalDraft.out.add(user.id);
      }),
    ),
  );
  const others = docsWithResource(item.key).filter((doc) => doc !== active);
  if (others.length)
    parts.push(
      buildPart(
        'p',
        {className: 'hint'},
        buildPart('span', {textContent: 'Сохранят свою версию карты:'}),
        ' ',
        namePart(others.map(mapNameOf).join(', ')),
      ),
    );
  parts.push(
    partButton('Изменить оригинал', () => changeOriginal(item, source, links, affected), {
      className: 'btn small primary',
      block: source ? '' : 'Выберите содержимое',
    }),
  );
  return parts;
}
const namedCheck = (name, isOn, change) => {
  const label = partCheck('', isOn, change);
  label.querySelector('span').replaceWith(namePart(name));
  return label;
};
const mapNameOf = (doc) => doc.name || tr(doc.kind === 'world' ? 'Мир' : 'Регион');
const docsWithResource = (key) =>
  projectDocs().filter(
    (doc) =>
      resourceLinks(doc).some(({lib}) => lib === key) ||
      lookRules(doc).some(({preset}) => preset?.id === key),
  );
async function changeOriginal(item, source, links, affected) {
  const doc = active;
  const chosen = affected.filter(({id}) => !originalDraft.out.has(id)).map(({id}) => id);
  if (!(await putResourceVersion(item, structuredClone(source.payload)))) return;
  originalDraft = {key: '', source: '', out: new Set()};
  if (active !== doc) return;
  const fresh = resourceByKey(item.key);
  for (const link of item.type === 'look' ? [null] : links) takeNewVersion(link, fresh, chosen);
  toast(`${tr('Оригинал изменён, версия')} ${versionOfResource(item.key)}`);
}
/** Brings a newer version into the open map. @param {?string[]} chosen ids of the users; null: all of them */
function takeNewVersion(link, item, chosen = null) {
  const {users} = LIBRARY_TYPES[item.type];
  const list = (users?.(link, item) || []).filter(({id}) => !chosen || chosen.includes(id));
  if (item.type === 'component') updateComponent(link, item, list);
  else for (const {apply} of list) apply();
}

/* ---------- putting in ---------- */

function putPart() {
  const types = Object.entries(LIBRARY_TYPES).filter(
    ([id]) => !libraryView.type || id === libraryView.type,
  );
  const rows = types.flatMap(([type, {local, name}]) =>
    local()
      .slice(0, 30)
      .map((thing) => {
        const isKept = allResources().some(
          (item) => item.type === type && sameValue(item.payload, thing.payload),
        );
        return buildPart(
          'div',
          {className: 'looklistrow'},
          buildPart(
            'span',
            {className: 'looklistname'},
            namePart(thing.name || tr('Без названия'), 'b'),
            buildPart('small', {textContent: name}),
          ),
          partButton(isKept ? 'Уже есть' : 'Добавить', () => putThing(type, thing), {
            block: isKept ? 'Такой же ресурс уже лежит в библиотеке' : '',
          }),
        );
      }),
  );
  return rows.length ? rows : [partHint('В открытой карте нет ничего этого типа.')];
}
/** @param {ProjectThing} thing */
async function putThing(type, {name, payload}) {
  const id = type === 'style' ? `custom-${Date.now().toString(36)}` : newStructureId();
  const good = LIBRARY_TYPES[type].read(payload);
  if (!good) {
    toast('Этот ресурс не удалось прочитать');
    return;
  }
  const title = (name || tr('Без названия')).slice(0, 80);
  const item = {...resourceOf(type, id, title), payload: structuredClone(good)};
  if (await putResource(item)) toast(`${tr('В библиотеке')}: ${title}`);
}

/* ---------- what the open map has taken ---------- */

function projectPart() {
  const rows = resourceLinks().map((link) => {
    const item = resourceByKey(link.lib);
    const isNewer = item && versionOfResource(item.key) > link.version;
    const state = !item
      ? 'В этой библиотеке его нет. Копия в проекте работает'
      : isNewer
        ? 'Есть новая версия'
        : 'Последняя версия';
    const [type] = link.id.split(':');
    const name = item?.name || localName(link.id) || link.id;
    const row = buildPart(
      'div',
      {className: 'looklistrow'},
      buildPart(
        'span',
        {className: 'looklistname'},
        namePart(name, 'b'),
        buildPart('small', {textContent: state}),
      ),
    );
    if (isNewer && LIBRARY_TYPES[type]?.users)
      row.append(
        partButton('Посмотреть', () => {
          Object.assign(libraryView, {type, chosen: item.key, text: '', filter: 'all'});
          renderResources();
        }),
        partButton('Обновить', () => takeNewVersion(link, item), {block: editBlock()?.reason}),
      );
    return row;
  });
  const lost = lostComponentIds().map(lostRow);
  if (!rows.length && !lost.length) return [partHint('Карта ещё ничего не брала из библиотеки.')];
  return [...lost, ...rows];
}
function localName(id) {
  const [type, localId] = id.split(':');
  return LIBRARY_TYPES[type]?.local().find((thing) => thing.id === localId)?.name;
}
/** Objects whose series is gone: they keep their places and data, and can get another one. */
function lostRow(id) {
  const count = instancesOf(id).length;
  const own = active.components.map((one) => [one.id, one.name]);
  const library = allResources()
    .filter(({type}) => type === 'component')
    .map((item) => [item.key, `${item.name} (${tr('библиотека')})`]);
  const select = partSelect(
    'Связать заново',
    '',
    [['', tr('Связать заново…')], ...own, ...library],
    (choice) => {
      const item = resourceByKey(choice);
      if (choice) relinkLost(id, item || {id: choice});
    },
    {hasUserText: true},
  );
  return buildPart(
    'div',
    {className: 'stack'},
    partHint(`Объектов без своей серии: ${count}. Они отмечены на карте и ничего не потеряли.`),
    select,
  );
}

/* ---------- collections ---------- */

function collectionChecks(key) {
  const checks = resources.collections.map(({id, name, keys}) =>
    namedCheck(name, keys.includes(key), (isIn) =>
      putCollections(
        resources.collections.map((one) =>
          one.id === id
            ? {...one, keys: isIn ? [...keys, key] : keys.filter((other) => other !== key)}
            : one,
        ),
      ),
    ),
  );
  return buildPart(
    'div',
    {className: 'stack'},
    ...(checks.length ? [partHint('В наборах'), ...checks] : []),
  );
}
function collectionsPart() {
  const input = buildPart('input', {maxLength: 60, placeholder: 'Название набора'});
  input.setAttribute('aria-label', 'Название набора');
  const add = partButton('Создать набор', () => {
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return;
    }
    const keys = libraryView.chosen ? [libraryView.chosen] : [];
    putCollections([...resources.collections, {id: newStructureId(), name, keys}]);
  });
  const rows = resources.collections.map(({id, name, keys}) =>
    buildPart(
      'div',
      {className: 'looklistrow'},
      buildPart(
        'span',
        {className: 'looklistname'},
        namePart(name, 'b'),
        buildPart('small', {textContent: `Ресурсов: ${keys.length}`}),
      ),
      partButton('Показать', () => {
        Object.assign(libraryView, {collection: id, type: '', filter: 'all', text: ''});
        renderResources();
      }),
      partButton('Убрать', () =>
        putCollections(resources.collections.filter((one) => one.id !== id)),
      ),
    ),
  );
  return [...rows, buildPart('div', {className: 'lookgradient'}, input, add)];
}
