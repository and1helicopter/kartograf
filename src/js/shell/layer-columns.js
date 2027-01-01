/* ================= «Структура», tab «Слои»: the order and the width of the columns ================= */
// The look of the list belongs to the browser and not to a project, see `layerListLook`. The rows keep the order of the
// page for the screen reader; only what is drawn changes, through the variables that the styles read.
const COLUMN_WIDTH = {min: 20, max: 72, step: 6}; // px
/** @type {Record<string, {name: string, width: number}>} in the first order of the list */
const LIST_COLUMNS = {
  count: {name: 'Количество', width: 26},
  eyes: {name: 'Показ', width: 24},
  pick: {name: 'Замок выбора', width: 22},
  lock: {name: 'Замок правки', width: 22},
};
const COLUMN_IDS = Object.keys(LIST_COLUMNS);
const columnWidth = (id) => layerListLook.widths[id] ?? LIST_COLUMNS[id].width;
const clampColumn = (width) => Math.round(clamp(width, COLUMN_WIDTH.min, COLUMN_WIDTH.max));

/** @returns {string[]} every column once: an unknown or missing one does not break a stored order */
function readColumnOrder(raw) {
  const known = pickList(raw, (id) => COLUMN_IDS.includes(id));
  return [...known, ...COLUMN_IDS.filter((id) => !known.includes(id))];
}
const readColumnWidths = (raw) =>
  Object.fromEntries(
    COLUMN_IDS.filter((id) => Number.isFinite(asObject(raw)[id])).map((id) => [
      id,
      clampColumn(raw[id]),
    ]),
  );

const isColumnShown = (id) => id === 'eyes' || layerListLook.columns.includes(id);
const shownColumns = () => layerListLook.order.filter(isColumnShown);

/** Puts a column before another one, or at the end. */
function moveColumn(id, before) {
  const order = layerListLook.order.filter((one) => one !== id);
  order.splice(before ? order.indexOf(before) : order.length, 0, id);
  setLayerListLook({order});
}
/** @param {-1|1} step over the columns that are shown */
function stepColumn(id, step) {
  const shown = shownColumns();
  const at = shown.indexOf(id);
  if (step < 0) moveColumn(id, shown[at - 1]);
  else moveColumn(id, shown[at + 2]);
}
const setColumnWidth = (id, width) =>
  setLayerListLook({widths: {...layerListLook.widths, [id]: clampColumn(width)}});

/** @returns {MenuItem} */
const resetColumnsItem = () => ({
  label: 'Вернуть обычные столбцы',
  run: () => setLayerListLook({columns: ['count', 'lock'], order: [...COLUMN_IDS], widths: {}}),
});

function columnItems(id) {
  const shown = shownColumns();
  const at = shown.indexOf(id);
  const width = columnWidth(id);
  const item = (label, blocked, run) => ({label, blocked, run: () => keepColumnFocus(id, run)});
  return [
    LIST_COLUMNS[id].name,
    item('Левее', at ? '' : 'Левее только название', () => stepColumn(id, -1)),
    item('Правее', at < shown.length - 1 ? '' : 'Это последний столбец', () => stepColumn(id, 1)),
    item('Шире', width < COLUMN_WIDTH.max ? '' : 'Шире нельзя', () =>
      setColumnWidth(id, width + COLUMN_WIDTH.step),
    ),
    item('Уже', width > COLUMN_WIDTH.min ? '' : 'Уже нельзя', () =>
      setColumnWidth(id, width - COLUMN_WIDTH.step),
    ),
    '',
    {
      label: 'Скрыть столбец',
      blocked: id === 'eyes' ? 'Без показа список слоёв не нужен' : '',
      run() {
        setLayerListLook({columns: layerListLook.columns.filter((one) => one !== id)});
        columnHead('eyes').focus();
      },
    },
    resetColumnsItem(),
  ];
}
function keepColumnFocus(id, work) {
  work();
  columnHead(id).focus();
}

/* ---------- the heads of the columns ---------- */

const columnHead = (id) => $('layerColumns').querySelector(`[data-column="${id}"]`);

function buildColumnHead(id) {
  const head = document.createElement('button');
  head.className = 'columnhead';
  head.dataset.column = id;
  head.title = `${tr(LIST_COLUMNS[id].name)}. ${tr('Щелчок — меню столбца, перетаскивание — порядок')}`;
  head.dataset.noi18n = '';
  head.setAttribute('aria-haspopup', 'menu');
  head.setAttribute('aria-expanded', 'false');
  if (id === 'eyes')
    for (const [viewId, name] of [
      ['map', '2D'],
      ['scene', '3D'],
    ]) {
      const label = document.createElement('span');
      label.className = 'eyehead';
      label.dataset.view = viewId;
      label.textContent = name;
      head.append(label);
    }
  else if (id === 'count') head.textContent = '№';
  else head.innerHTML = studioIcon({pick: 'cursor', lock: 'lock'}[id]);
  const edge = document.createElement('span');
  edge.className = 'columnedge';
  head.append(edge);
  head.onclick = () => {
    if (!hasColumnMoved) toggleMenu(head, columnItems(id));
  };
  head.onkeydown = pressColumnKey;
  head.onpointerdown = (e) => pressColumn(e, id);
  return head;
}
function syncColumnTitles() {
  for (const id of COLUMN_IDS) {
    const name = `${tr(LIST_COLUMNS[id].name)}. ${tr('Щелчок — меню столбца, перетаскивание — порядок')}`;
    setAttribute(columnHead(id), 'title', name);
    setAttribute(columnHead(id), 'aria-label', name);
  }
}

/** One head takes the Tab key, the arrows go between them. */
function pressColumnKey(e) {
  const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
  if (!step) return;
  const shown = shownColumns();
  const next = shown[shown.indexOf(e.currentTarget.dataset.column) + step];
  e.preventDefault();
  e.stopPropagation();
  if (next) columnHead(next).focus();
}

let hasColumnMoved = false; // for the click that ends a drag: it opens no menu
/** The left edge changes the width, the rest of a head carries the column. */
function pressColumn(e, id) {
  hasColumnMoved = false;
  if (e.button) return;
  const isEdge = !!e.target.closest('.columnedge');
  const width = columnWidth(id);
  const views = $('layerColumns').querySelectorAll('.eyehead:not([hidden])').length;
  const parts = id === 'eyes' ? Math.max(1, views) : 1;
  trackDrag(
    e,
    ({x, dx}) => {
      hasColumnMoved = true;
      if (isEdge) showColumnWidth(id, clampColumn(width - dx / parts));
      else markColumnPlace(id, x);
    },
    (at) => {
      markColumnPlace('');
      if (at && isEdge) setColumnWidth(id, width - at.dx / parts);
      else if (at) dropColumn(id, at.x);
      else syncColumns();
      setTimeout(() => (hasColumnMoved = false));
    },
  );
}
/** The column that a dragged one would stand before; undefined at the end. */
const columnAfter = (id, x) =>
  shownColumns().find((one) => {
    const {left, right} = columnHead(one).getBoundingClientRect();
    return one !== id && x < (left + right) / 2;
  });
function markColumnPlace(id, x) {
  const target = id && columnAfter(id, x);
  for (const head of $('layerColumns').querySelectorAll('.columnhead')) {
    head.classList.toggle('moving', head.dataset.column === id);
    head.classList.toggle('before', head.dataset.column === target);
  }
}
function dropColumn(id, x) {
  moveColumn(id, columnAfter(id, x));
}

const showColumnWidth = (id, width) => $('mapOpts').style.setProperty(`--wide-${id}`, `${width}px`);

function syncColumns() {
  layerListLook.order.forEach((id, k) => {
    $('mapOpts').style.setProperty(`--at-${id}`, k + 1);
    showColumnWidth(id, columnWidth(id));
    setHidden(columnHead(id), !isColumnShown(id));
  });
  const [first] = shownColumns();
  for (const id of COLUMN_IDS) columnHead(id).tabIndex = id === first ? 0 : -1;
  syncColumnTitles();
}
$('layerColumns').append(...COLUMN_IDS.map(buildColumnHead));

/* ---------- layers and objects at once ---------- */

/** «Слои и объекты вместе»: both lists in one panel, the layers above. */
function toggleTogether() {
  const isTogether = !areListsTogether();
  if (isTogether && isAlonePane(structurePane)) structurePane = 'mapOpts';
  setLayerListLook({isTogether});
  syncPanels();
}
$('togetherBtn').onclick = toggleTogether;

/** For the search: opens the panel with both lists, or parts them when they are in sight already. */
function toggleListsInSight() {
  const isInSight = areListsInSight();
  if (isInSight || !areListsTogether()) toggleTogether();
  if (!isInSight) openStructure(structurePane);
}
const areListsInSight = () => isPanelInSight('structure') && areListsTogether();

let layerShownFor = null; // the main object whose layer the list was brought to
let layerScroll = {list: null, top: 0}; // the scroll at that moment
let isLayerInSight = false; // where the person or the list has left that layer: a list that shrinks keeps it in sight

const mainLayerRow = () => {
  const main = mainRef();
  const id = main && layerOfRef(main);
  // a layer that the open view does not have keeps a hidden row: it stands nowhere
  return id ? $('mapOpts').querySelector(`.layerrow[data-layer="${id}"]:not([hidden])`) : null;
};
/** Beside the objects the list has a scroll of its own, alone it moves with the whole panel. */
const layerScroller = () => (areListsTogether() ? $('mapOpts') : $('mapOpts').parentElement);
/** How far the row lies outside the visible part of the list, in px: above it less than 0, below it more. */
function layerRowOutside(row) {
  const list = layerScroller();
  const top = list.getBoundingClientRect().top + list.clientTop;
  const own = row.getBoundingClientRect();
  const below = own.bottom - (top + list.clientHeight);
  return {list, distance: own.top < top ? own.top - top : Math.max(0, below)};
}
function noteLayerSight() {
  if (!$('mapOpts').clientHeight) return; // hidden or folded: it is as it was when the list comes back
  const list = layerScroller();
  layerScroll = {list, top: list.scrollTop};
  const row = mainLayerRow();
  isLayerInSight = !!row && Math.abs(layerRowOutside(row).distance) < 1;
}
/** The person has scrolled and the event is still on its way. A list at its end may have been moved by its content. */
function isLayerScrollNew() {
  const list = layerScroller();
  const isAtEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
  return list === layerScroll.list && list.scrollTop !== layerScroll.top && !isAtEnd;
}
/** Brings the layer of the main object back when the list has moved it out, but not when the person has. */
function keepLayerInSight() {
  if (!$('mapOpts').clientHeight) {
    layerScroll.list = null; // a panel that is moved out of sight loses its scroll: that is not the person's doing
    return;
  }
  if (isLayerScrollNew()) {
    noteLayerSight();
    return;
  }
  const row = isLayerInSight && mainLayerRow();
  if (row) {
    const {list, distance} = layerRowOutside(row);
    if (distance) list.scrollTop += distance;
  }
  noteLayerSight();
}

/** The rows of the layers that hold what is selected are marked, so both lists point at the same things. */
function markPickedLayers() {
  const holding = new Set(selectedRefs().map(layerOfRef));
  for (const row of $('mapOpts').querySelectorAll('.layerrow'))
    row.classList.toggle('holds', holding.has(row.dataset.layer));
  const main = mainRef()?.record || null;
  if (main !== layerShownFor && $('mapOpts').clientHeight) {
    layerShownFor = main;
    isLayerInSight = true;
    layerScroll.list = null; // a new object comes into sight wherever the list has been left
  }
  keepLayerInSight();
}
for (const box of [$('mapOpts'), $('mapOpts').parentElement]) {
  box.addEventListener('scroll', noteLayerSight, {passive: true});
  new ResizeObserver(keepLayerInSight).observe(box);
}
/** @param {string[]} ids @returns {MenuItem} */
function selectLayerItem(ids) {
  const refs = ids.flatMap(recordsOfLayer);
  return {
    label: `Выделить объекты слоя: ${refs.length}`,
    blocked: refs.length ? '' : 'В этом слое пока нет объектов',
    run: () => chooseObjects(refs, refs[0]),
  };
}
