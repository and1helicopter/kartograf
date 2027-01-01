/* ================= Areas and regions: the tab, the panel and the large window that show one tree ================= */
// Every surface draws the same rows and passes what is done with them to the same functions. Only the place of the scroll
// and the focus belong to a surface.

/**
 * @typedef {object} AreaSurface
 * @property {string} id
 * @property {HTMLElement} host
 * @property {() => boolean} isShown
 * @property {HTMLInputElement} search
 * @property {HTMLSelectElement} hierarchy
 * @property {HTMLSelectElement} sort
 * @property {HTMLElement} list the tree: it takes the focus as a whole and names its current row
 * @property {HTMLElement} empty
 * @property {HTMLElement} gone the region deleted last
 * @property {Map<object|string, HTMLElement>} elements
 */

const isManagerOpen = () => !$('areaModal').hidden;

/** @type {AreaSurface[]} */
const areaSurfaces = [
  {id: 'tab', host: $('placeList'), isShown: () => isStructureShown('places')},
  {id: 'panel', host: $('areasPanelList'), isShown: () => isPanelShown('areas')},
  {id: 'manager', host: $('areaManager'), isShown: isManagerOpen},
].map(buildAreaSurface);
const areaSurfaceOf = (id) => areaSurfaces.find((surface) => surface.id === id);

/* ---------- building ---------- */

function makeElement(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function buildChoice(label, choices, field) {
  const box = makeElement('label', 'areachoice', label);
  const select = document.createElement('select');
  for (const [value, name] of Object.entries(choices)) select.add(new Option(name, value));
  select.onchange = () => setAreaTree({[field]: select.value});
  box.append(select);
  return {box, select};
}

/** The buttons that take the tree to another place, where there is one. */
function surfaceButtons(id) {
  const button = (name, icon, title, run) => {
    const element = iconButton(name, icon, title);
    element.tabIndex = 0;
    element.onclick = run;
    return element;
  };
  const expand = () => button('areaexpand', 'fit', 'Развернуть в большое окно', openAreaManager);
  return {
    tab: () => [button('areadetach', 'window', 'Открыть отдельной панелью', detachAreas), expand()],
    panel: () => [button('areareturn', 'panel', 'Вернуть во вкладку', returnAreas), expand()],
    manager: () => [],
  }[id]();
}

function buildAreaSurface({id, host, isShown}) {
  const search = document.createElement('input');
  Object.assign(search, {type: 'search', maxLength: 60, placeholder: 'Название или вид'});
  search.setAttribute('aria-label', 'Найти карту или область');
  search.oninput = () => setAreaTree({text: search.value});
  const head = makeElement('div', 'treehead');
  head.append(search, ...surfaceButtons(id));
  const hierarchy = buildChoice('Иерархия', MAP_HIERARCHIES, 'hierarchy');
  const more = iconButton('areahierarchymenu', 'dots', 'Действия с иерархией');
  more.tabIndex = 0;
  more.onclick = () => toggleMenu(more, hierarchyItems());
  const sort = buildChoice('Порядок', AREA_SORTS, 'sort');
  const choices = makeElement('div', 'areachoices');
  choices.append(hierarchy.box, more, sort.box);
  const hint = makeElement(
    'p',
    'hint areahint',
    'Вложенность найдена по расположению контуров. В проект она не записывается.',
  );
  const list = makeElement('div', 'treelist arealist');
  list.tabIndex = 0;
  list.setAttribute('role', 'tree');
  list.setAttribute('aria-label', 'Мир, регионы и области');
  list.setAttribute('aria-multiselectable', 'true');
  const empty = makeElement('p', 'hint', 'По этому запросу ничего не найдено.');
  const gone = makeElement('div', 'reg gone');
  gone.append(makeElement('span', 'hint'), makeElement('button', 'btn small', 'Вернуть'));
  gone.lastElementChild.dataset.back = '';
  gone.lastElementChild.onclick = () => {
    bringRegionBack();
    list.focus();
  };
  host.classList.add('areasurface');
  host.append(head, choices, hint);
  if (id === 'manager') host.append(areaColumns());
  host.append(list, empty, gone);
  const surface = {
    ...{id, host, isShown, search, list, empty, gone, hint},
    ...{hierarchy: hierarchy.select, sort: sort.select, elements: new Map()},
  };
  bindAreaList(surface);
  return surface;
}

function areaColumns() {
  const head = makeElement('div', 'areacolumns');
  head.setAttribute('aria-hidden', 'true'); // each row names its own values
  for (const [name, title] of [
    ['areaname', 'Название'],
    ['areakind', 'Вид'],
    ['areaholder', 'Лежит в'],
    ['areasize', 'Размер'],
    ['areacell', 'Клетка'],
    ['areaend', ''],
  ])
    head.append(makeElement('span', name, title));
  return head;
}

/** The choices of the hierarchy: one's own are made and renamed while the page is open. */
function fillHierarchyChoice(select) {
  const own = hierarchiesOf();
  const names = [...Object.entries(MAP_HIERARCHIES), ...own.map(({id, name}) => [id, name])];
  const key = JSON.stringify(names);
  if (!names.some(([id]) => id === areaTree.hierarchy)) areaTree.hierarchy = 'places'; // of another map
  if (select.dataset.choices !== key) {
    select.dataset.choices = key;
    const isOwn = new Set(active.hierarchies.map(({id}) => id));
    select.replaceChildren(...names.map(([id, name]) => areaOption(id, name, isOwn.has(id))));
  }
  select.value = areaTree.hierarchy;
}
/** @returns {MenuItem[]} */
function hierarchyItems() {
  const own = active.hierarchies.find(({id}) => id === areaTree.hierarchy);
  const blocked = own ? editBlock()?.reason : 'Встроенную иерархию нельзя изменить';
  return [
    {label: 'Новая иерархия…', blocked: editBlock()?.reason, run: askNewHierarchy},
    {label: 'Переименовать…', blocked, run: () => askHierarchyName(own)},
    {label: 'Удалить иерархию', blocked, run: () => dropHierarchy(own)},
  ];
}

/* ---------- a row ---------- */

function buildAreaRow() {
  const element = makeElement('div', 'treerow arearow');
  element.setAttribute('role', 'treeitem');
  const turn = makeElement('span', 'treeturn');
  turn.innerHTML = studioIcon('right');
  const open = makeElement('button', 'btn small areaopen', 'Открыть');
  open.tabIndex = -1;
  open.dataset.open = '';
  element.append(
    turn,
    ...['treeicon', 'treename', 'areabadge', 'areakind', 'areaholder', 'areasize'].map((name) =>
      makeElement('span', name),
    ),
    ...['areacell', 'treesigns'].map((name) => makeElement('span', name)),
    open,
    iconButton('treemenu', 'dots', 'Действия'),
  );
  return element;
}

const SQUARE_KM = 1e6; // m²
const fmtArea = (size) =>
  size >= SQUARE_KM / 100
    ? `${(size / SQUARE_KM).toFixed(size >= SQUARE_KM * 10 ? 0 : 2)} км²`
    : `${Math.round(size)} м²`;

/** The words of a row: what it is, where it lies and how large it is. */
function areaFacts({type, doc, record, holder}) {
  if (type === 'kind') return {kind: '', holder: '', size: '', cell: ''};
  if (type === 'area')
    return {
      kind: recordType('zones', record),
      holder: holder ? recordName('zones', holder, zonesOf(doc).indexOf(holder)) : docName(doc),
      size: fmtArea(areaSize(doc, record)),
      cell: '',
    };
  const side = doc.km * 1000;
  return {
    kind: type === 'world' ? 'Мир' : 'Регион',
    holder: type === 'world' ? '' : docName(docs.world),
    size: fmtLen(side),
    cell: fmtLen(docCell(doc)),
  };
}

/** How an area has come to its place in the tree, or what else it is linked to there. */
function areaBadge({type, doc, record, holder}) {
  if (type !== 'area') return '';
  if (areaTree.hierarchy === 'places') return holder ? 'по расположению' : '';
  const links = linkedAreas(record, areaTree.hierarchy, doc).length;
  return links ? `связей: ${links}` : '';
}

const AREA_ICONS = {world: 'places', region: 'region', kind: 'zone', area: 'zone'};
function areaSigns({type, doc, record}) {
  if (type === 'region')
    return [
      ...(doc.isExcluded ? [['noExport', 'Не выгружается в игру']] : []),
      ...regionLinkSigns(doc),
    ];
  if (type !== 'area' || doc !== active) return [];
  return treeSigns({list: 'zones', record}, sightInViews());
}

function fillAreaRow(element, row, index, {surface, selected}) {
  const {type, doc, key, level} = row;
  const isDoc = type === 'world' || type === 'region';
  element.id = `area-${surface.id}-${index}`;
  element.dataset.at = index;
  element.dataset.type = type;
  element.style.setProperty('--level', Math.min(level, MAX_TREE_LEVEL));
  element.classList.toggle('current', key === areaTree.current);
  element.classList.toggle('opendoc', isDoc && doc === active);
  element.classList.toggle('leaf', !row.hasInside);
  setAttribute(element, 'aria-level', String(level));
  setAttribute(element, 'aria-selected', String(selected.has(key)));
  if (row.hasInside) setAttribute(element, 'aria-expanded', String(row.isOpen));
  else element.removeAttribute('aria-expanded');
  const part = (name) => element.querySelector(`.${name}`);
  const icon = part('treeicon');
  if (icon.dataset.shown !== type) {
    icon.dataset.shown = type;
    icon.innerHTML = ribbonIcon(AREA_ICONS[type]);
  }
  const name = part('treename');
  if (row.isUserText) name.dataset.noi18n = '';
  else delete name.dataset.noi18n;
  setText(name, row.name);
  setAttribute(name, 'title', row.isUserText ? row.name : '');
  setText(part('areabadge'), isDoc ? (doc === active ? 'открыт' : '') : areaBadge(row));
  const facts = areaFacts(row);
  setText(part('areakind'), type === 'kind' ? String(row.children.length) : facts.kind);
  setText(part('areaholder'), facts.holder);
  part('areaholder').dataset.noi18n = '';
  setText(part('areasize'), facts.size);
  setText(part('areacell'), facts.cell);
  fillTreeSigns(part('treesigns'), areaSigns(row));
  setHidden(part('areaopen'), !isDoc || doc === active);
  setHidden(part('treemenu'), type === 'kind' && !row.hasInside);
}

/* ---------- all of them ---------- */

let isAreaScrollAsked = false;

/** Brings every surface that is open in line with the project, the state of the tree and the selection. */
function renderAreas() {
  if (!active || !docs.world) return;
  if (goneRegion && goneRegion.world !== docs.world) goneRegion = null;
  setHidden($('regHint'), isRegion() || docs.regions.length > 0);
  const shown = areaSurfaces.filter(({isShown}) => isShown());
  if (!shown.length) return;
  const isNewMain = followMainArea() || isAreaScrollAsked;
  isAreaScrollAsked = false;
  const rows = areaRows();
  if (!rows.some(({key}) => key === areaTree.current)) areaTree.current = rows[0]?.key ?? null;
  const selected = selectedAreaKeys();
  for (const surface of shown) {
    renderSurface(surface, rows, selected);
    if (isNewMain) scrollToAreaRow(surface);
  }
}
/** After something has been asked for in the tree from outside. */
function scrollAreasToCurrent() {
  isAreaScrollAsked = true;
  renderAreas();
}

function renderSurface(surface, rows, selected) {
  const {list, search, hierarchy, sort, empty, gone, hint, elements} = surface;
  if (search.value !== areaTree.text) search.value = areaTree.text;
  fillHierarchyChoice(hierarchy);
  sort.value = areaTree.sort;
  const isByPlace = areaTree.hierarchy === 'places';
  const isHinted = isByPlace ? rows.some(({holder}) => holder) : areaTree.hierarchy !== 'kinds';
  setHidden(hint, !isHinted);
  setText(
    hint,
    isByPlace
      ? 'Вложенность найдена по расположению контуров. В проект она не записывается.'
      : 'Родителя задают в меню строки или в «Свойствах». Области без родителя стоят наверху.',
  );
  const next = new Map();
  rows.forEach((row, k) => {
    // a row keeps its element, so that a double click meets the same one
    const element = elements.get(row.key) || buildAreaRow();
    fillAreaRow(element, row, k, {surface, selected});
    next.set(row.key, element);
  });
  for (const [key, element] of elements) if (!next.has(key)) element.remove();
  const wanted = [...next.values()];
  if (wanted.some((element, k) => list.children[k] !== element)) list.append(...wanted);
  surface.elements = next;
  const current = next.get(areaTree.current);
  if (current) setAttribute(list, 'aria-activedescendant', current.id);
  else list.removeAttribute('aria-activedescendant');
  setHidden(empty, rows.length > 0);
  // hiding it would throw the focus out of the panel
  setHidden(list, !rows.length && document.activeElement !== list);
  setHidden(gone, !goneRegion);
  if (goneRegion) setText(gone.firstElementChild, `Удалён: ${goneRegion.doc.name}`);
}

function scrollToAreaRow({list, elements}) {
  const row = elements.get(areaTree.current);
  if (!row) return;
  const {offsetTop: top, offsetHeight: height} = row;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (top + height > list.scrollTop + list.clientHeight)
    list.scrollTop = top + height - list.clientHeight;
}

/* ---------- the mouse ---------- */

let clickedArea = null; // where a click began: a double click means the same row
const areaRowAt = (target) => areaRows()[+target.closest('.arearow')?.dataset.at] || null;

function clickArea(e) {
  const row = areaRowAt(e.target);
  if (!row) return;
  if (e.detail < 2) clickedArea = row.key;
  else if (clickedArea !== row.key) return;
  if (e.target.closest('.treeturn') && row.hasInside) {
    areaTree.current = row.key;
    setBranchOpen(row, !row.isOpen);
  } else if (e.target.closest('.areaopen')) openAreaFrom(row);
  else if (e.target.closest('.treemenu')) {
    areaTree.current = row.key;
    toggleMenu(e.target.closest('.treemenu'), areaItems(row));
  } else if (row.type === 'kind') {
    areaTree.current = row.key;
    if (e.detail < 2) setBranchOpen(row, !row.isOpen);
  } else if (e.detail < 2) pickArea(row, e);
}
/** The large window covers the map, so it goes before anything happens there. */
function openAreaFrom(row) {
  if (isManagerOpen()) closeModals();
  openArea(row);
}
function goToAreaFrom(row) {
  if (row.type === 'kind') {
    setBranchOpen(row, !row.isOpen);
    return;
  }
  if (isManagerOpen()) closeModals();
  goToArea(row);
}

/* ---------- the keyboard ---------- */

function moveInAreas(rows, index, e, surface) {
  const row = rows[index];
  if (!row) return;
  if (e.shiftKey) pickArea(row, e);
  areaTree.current = row.key;
  renderAreas();
  scrollToAreaRow(surface);
}
function outerAreaRow(rows, at) {
  let above = at - 1;
  while (above >= 0 && rows[above].level >= rows[at].level) above--;
  return above;
}

function pressAreaKey(e, surface) {
  if (e.target !== surface.list) return;
  if (e.repeat && SINGLE_KEYS.includes(e.key)) {
    e.preventDefault(); // a held key is one wish
    e.stopPropagation();
    return;
  }
  const rows = areaRows();
  const at = rows.findIndex(({key}) => key === areaTree.current);
  const row = rows[at];
  if (!row) return;
  const page = Math.max(1, Math.floor(surface.list.clientHeight / TREE_ROW_HEIGHT) - 1);
  const moves = {
    ArrowUp: Math.max(0, at - 1),
    ArrowDown: Math.min(rows.length - 1, at + 1),
    PageUp: Math.max(0, at - page),
    PageDown: Math.min(rows.length - 1, at + page),
    Home: 0,
    End: rows.length - 1,
  };
  if (e.key in moves) moveInAreas(rows, moves[e.key], e, surface);
  else if (e.key === 'ArrowRight') {
    if (row.hasInside && !row.isOpen) setBranchOpen(row, true);
    else if (row.isOpen) moveInAreas(rows, at + 1, e, surface);
  } else if (e.key === 'ArrowLeft') {
    if (row.isOpen) setBranchOpen(row, false);
    else moveInAreas(rows, outerAreaRow(rows, at), e, surface);
  } else if (e.key === ' ') pickArea(row, e);
  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && row.type !== 'kind') openAreaFrom(row);
  else if (e.key === 'Enter') goToAreaFrom(row);
  else if (e.key === 'F2' && row.type === 'area' && row.doc === active) {
    if (isManagerOpen()) closeModals();
    renameRow({type: 'object', list: 'zones', record: row.record});
  } else if (isMenuKey(e)) openAreaMenu(surface, row, areaMenuPlace(surface));
  else return;
  e.preventDefault();
  e.stopPropagation();
}

const openAreaMenu = ({list}, row, at) => {
  const items = areaItems(row);
  if (items.length) openMenu(list, items, {at, label: 'Действия'});
};
function areaMenuPlace({elements}) {
  const {left, bottom} = elements.get(areaTree.current).getBoundingClientRect();
  return [left + 40, bottom];
}

function bindAreaList(surface) {
  const {list} = surface;
  list.addEventListener('click', clickArea);
  list.addEventListener('dblclick', (e) => {
    const row = areaRowAt(e.target);
    if (!row || row.key !== clickedArea || row.type === 'kind') return;
    if (!e.target.closest('button, .treeturn')) goToAreaFrom(row);
  });
  list.addEventListener('keydown', (e) => pressAreaKey(e, surface));
  list.addEventListener('contextmenu', (e) => {
    const row = areaRowAt(e.target);
    if (!row) return;
    e.preventDefault();
    areaTree.current = row.key;
    renderAreas();
    openAreaMenu(surface, row, [e.clientX, e.clientY]);
  });
}

/* ---------- from one surface to another ---------- */

/** The tree beside the tab «Области», so that the list of layers or objects can stand next to it. */
function detachAreas() {
  openPanel('areas');
  scrollAreasToCurrent();
  areaSurfaceOf('panel').list.focus({preventScroll: true});
}
function returnAreas() {
  frameLayout.panels.areas.isOpen = false;
  if (peekPanel === 'areas') peekPanel = '';
  openStructure('places');
  scrollAreasToCurrent();
  areaSurfaceOf('tab').list.focus({preventScroll: true});
}
function openAreaManager() {
  openModal('areaModal', areaSurfaceOf('manager').list);
  scrollAreasToCurrent();
  areaSurfaceOf('manager').list.focus({preventScroll: true});
}
