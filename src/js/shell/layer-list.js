/* ================= «Структура», tab «Слои»: a row for each layer, with an eye for each open view ================= */
// The eye is the old switch of the layer and keeps its id. A row is worked with the mouse and, as a whole, with the keys:
// everything that a gesture does stands in its menu too.
const LAYER_COLUMNS = {
  count: 'Количество',
  lock: 'Замок правки',
  pick: 'Замок выбора',
};
const LAYER_LIST_KEY = 'kartograf.layerList';
/** How the person likes the list: a setting of the browser, not of a project. */
const layerListLook = {
  columns: ['count', 'lock'],
  hidesEmpty: true,
  isTogether: false, // with the list of objects below
  order: ['count', 'eyes', 'pick', 'lock'],
  widths: {}, // px of the columns that have been changed
};
let pickedLayers = new Set(); // rows that the next command works on
let layerAnchor = ''; // where a range of rows begins
let layerSweep = null; // {viewId, isShown, start, isMoved} while the pointer goes along the eyes

function readLayerListLook() {
  try {
    const saved = asObject(JSON.parse(localStorage.getItem(LAYER_LIST_KEY) || 'null'));
    if (Array.isArray(saved.columns))
      layerListLook.columns = Object.keys(LAYER_COLUMNS).filter((id) => saved.columns.includes(id));
    layerListLook.hidesEmpty = pickFlag(saved.hidesEmpty, true);
    layerListLook.isTogether = pickFlag(saved.isTogether, false);
    layerListLook.order = readColumnOrder(saved.order);
    layerListLook.widths = readColumnWidths(saved.widths);
  } catch {
    // blocked storage or a broken record: the list looks as at the beginning
  }
}

function setLayerListLook(change) {
  Object.assign(layerListLook, change);
  try {
    localStorage.setItem(LAYER_LIST_KEY, JSON.stringify(layerListLook));
  } catch {
    // blocked storage: the choice lasts until the page is closed
  }
  syncLayers();
}

/* ---------- what is in a layer ---------- */

/** @returns {{list: string, record: object}[]} */
const recordsOfLayer = (id) =>
  (layerById(id).lists || []).flatMap((list) =>
    active[list]
      .filter((record) => layerOfRecord(list, record) === id)
      .map((record) => ({list, record})),
  );

/** @returns {?number} null for a layer that is not made of objects */
function layerCount(id) {
  if (id === 'regionsOn') return isRegion() ? null : docs.regions.length;
  if (id === 'pathsOn' || id === 'xray') return active.caves?.length || 0;
  if (id === 'namesOn') return null; // the names of all the others and the marks that are only a name
  if (!layerById(id).lists) return null;
  saveActive();
  return recordsOfLayer(id).length;
}

/** Shows everything that a layer has in the active view. */
function goToLayer(id) {
  const points = recordsOfLayer(id).flatMap(({list, record}) => recordOutline(list, record));
  if (id === 'regionsOn')
    for (const {rect} of docs.regions)
      points.push([rect.x, rect.y], [rect.x + rect.size, rect.y + rect.size]);
  if (id === 'pathsOn' || id === 'xray')
    for (const {points: stations} of active.caves)
      points.push(...stations.map(({x, y}) => [(x * N) / 1000, (y * N) / 1000]));
  if (!points.length) {
    toast('В этом слое пока нет объектов');
    return;
  }
  goToPlaces(points);
  revealLayers([id]);
}

/* ---------- the rows ---------- */

/** A button with a line icon and a name for the screen reader; the row has the keys, so Tab passes it by. */
function iconButton(className, icon, title) {
  const button = document.createElement('button');
  button.className = `plain ${className}`;
  button.tabIndex = -1;
  button.title = title;
  button.setAttribute('aria-label', title);
  if (icon) button.innerHTML = studioIcon(icon);
  return button;
}

function layerEye(layer, viewId) {
  const cell = document.createElement('span');
  cell.className = 'layercell eyecell';
  cell.dataset.view = viewId;
  cell.setAttribute('role', 'gridcell');
  if (!layer.views.includes(viewId)) return cell;
  const eye = document.createElement('input');
  eye.type = 'checkbox';
  eye.className = 'eye';
  eye.id = layerSwitchId(layer, viewId);
  eye.tabIndex = -1;
  eye.dataset.view = viewId;
  const place = viewId === 'map' ? 'на 2D-карте' : 'на 3D-карте';
  eye.setAttribute('aria-label', `${layerName(layer, viewId)} ${place}`);
  cell.append(eye);
  return cell;
}

function layerRow(layer) {
  const row = document.createElement('div');
  row.className = 'layerrow';
  row.dataset.layer = layer.id;
  row.tabIndex = -1;
  row.setAttribute('role', 'row');
  const icon = iconButton('layericon', '', 'Двойной щелчок — к содержимому слоя');
  icon.innerHTML = ribbonIcon(layer.icon);
  const name = document.createElement('span');
  name.className = 'layername';
  name.setAttribute('role', 'rowheader');
  if (layer.note) row.title = layer.note;
  const mark = document.createElement('span');
  mark.className = 'layermark';
  mark.innerHTML = studioIcon('clock');
  const count = document.createElement('span');
  count.className = 'layercount';
  count.dataset.noi18n = '';
  row.append(icon, name, mark, count);
  row.append(...BOTH_VIEWS.map((viewId) => layerEye(layer, viewId)));
  row.append(
    iconButton('layerpick', 'cursor', ''),
    iconButton('layerlock', 'lock', ''),
    iconButton('layermenu', 'dots', 'Действия со слоем'),
  );
  return row;
}

/** The rows stand in the groups of the page; what belongs to one of them follows it. */
function buildLayerRows() {
  for (const layer of LAYERS)
    document.querySelector(`[data-layer-group="${layer.group}"]`).append(layerRow(layer));
  layerRowOf('ctOn').after($('ctRow'));
}
const layerRowOf = (id) => $('mapOpts').querySelector(`[data-layer="${id}"]`);
const layerRows = () => [...$('mapOpts').querySelectorAll('.layerrow:not([hidden])')];
const rowLayer = (target) => target.closest('.layerrow')?.dataset.layer || '';

/* ---------- its state on the screen ---------- */

function syncLockButton(button, id, kind) {
  const isLocked = kind === 'edit' ? isLayerLocked(id) : !isLayerPickable(id);
  const [allow, forbid] =
    kind === 'edit'
      ? ['Разрешить правку', 'Запретить правку']
      : ['Разрешить выбор на карте', 'Запретить выбор на карте. В списке объектов он остаётся'];
  const title = isLocked ? allow : forbid;
  const column = kind === 'edit' ? 'lock' : 'pick';
  setHidden(button, !(layerListLook.columns.includes(column) || isLocked));
  button.disabled = !canLockLayer(id);
  setAttribute(button, 'aria-pressed', String(isLocked));
  if (button.dataset.title === title) return;
  button.dataset.title = title;
  button.title = title;
  button.setAttribute('aria-label', title);
}

/** Whether something about a layer has to stay within reach although it has no objects. */
function isLayerNotable(id) {
  const {views, isOnFirst} = layerById(id);
  if (isLayerLocked(id) || !isLayerPickable(id) || layerLink.apart.has(id)) return true;
  return views.some((viewId) => {
    const {own, isolations, dimmed} = layerSights[viewId];
    const isAlone = isolations.some((alone) => alone.has(id));
    return own[id] !== isOnFirst || isAlone || dimmed.has(id) || !!revealReason(id, viewId);
  });
}

/** @param {ViewId[]} shownViews */
function syncLayerRow(row, shownViews) {
  const id = row.dataset.layer;
  const layer = layerById(id);
  const count = layerCount(id);
  // a row that the person is working in does not go from under the pointer or the focus
  const isInUse = isLayerNotable(id) || row.contains(document.activeElement);
  const isEmpty = count === 0 && layerListLook.hidesEmpty && !isInUse;
  const isHere = shownViews.some((viewId) => layer.views.includes(viewId));
  setHidden(row, !isHere || isLayerMissing(id) || isEmpty);
  if (row.hidden) return;
  const [mainView] = shownViews.filter((viewId) => layer.views.includes(viewId));
  setText(
    row.querySelector('.layername'),
    layerName(layer, shownViews.length > 1 ? 'map' : mainView),
  );
  setText(row.querySelector('.layercount'), count === null ? '' : String(count));
  setHidden(row.querySelector('.layercount'), !layerListLook.columns.includes('count'));
  const reasons = shownViews.map((viewId) => canShowLayer(id, viewId) && revealReason(id, viewId));
  const reason = reasons.find(Boolean) || '';
  const mark = row.querySelector('.layermark');
  setHidden(mark, !reason);
  if (reason && mark.dataset.title !== reason) {
    mark.dataset.title = reason;
    mark.title = reason;
  }
  row.classList.toggle('dimmed', isLayerDimmed(id, mainView));
  row.classList.toggle('apart', layerLink.isOn && layer.views.length > 1 && !isLayerLinked(id));
  setAttribute(row, 'aria-selected', String(pickedLayers.has(id)));
  for (const cell of row.querySelectorAll('.eyecell')) {
    const {view: viewId} = cell.dataset;
    setHidden(cell, !shownViews.includes(viewId));
    const eye = cell.firstElementChild;
    if (!eye) continue;
    eye.checked = isLayerChosen(id, viewId);
    eye.classList.toggle('revealed', !!revealReason(id, viewId));
  }
  syncLockButton(row.querySelector('.layerlock'), id, 'edit');
  syncLockButton(row.querySelector('.layerpick'), id, 'pick');
}

function syncLayerList() {
  const shownViews = isPairShown() ? BOTH_VIEWS : isHome() ? [space] : [];
  for (const row of $('mapOpts').querySelectorAll('.layerrow')) syncLayerRow(row, shownViews);
  setHidden($('layerHead'), !shownViews.length);
  setHidden($('layerColumns'), !shownViews.length);
  for (const name of $('layerColumns').querySelectorAll('[data-view]'))
    setHidden(name, !shownViews.includes(name.dataset.view));
  syncColumns();
  setAttribute($('layerLink'), 'aria-pressed', String(layerLink.isOn));
  keepLayerInSight(); // rows that come and go move the others
  // one row takes the Tab key: the last one that had the focus, or the first
  const rows = layerRows();
  if (rows.some((row) => row.tabIndex === 0)) return;
  if (rows[0]) rows[0].tabIndex = 0;
}

let isLayerTabShown = false;
/** Objects may have come and gone while the list was out of sight: it is brought up to date when it comes back. */
function followLayerTab() {
  const isShown = isStructureShown('mapOpts');
  if (isShown && !isLayerTabShown) syncLayerList();
  isLayerTabShown = isShown;
  if (isShown) markPickedLayers();
}

/* ---------- which rows are meant ---------- */

/** A click takes one row, Ctrl adds or drops one, Shift takes all up to it. */
function pickLayerRow(id, {ctrlKey, metaKey, shiftKey}) {
  const ids = layerRows().map((row) => row.dataset.layer);
  if (shiftKey && ids.includes(layerAnchor)) {
    const [from, to] = [ids.indexOf(layerAnchor), ids.indexOf(id)].sort((a, b) => a - b);
    pickedLayers = new Set(ids.slice(from, to + 1));
  } else {
    if (ctrlKey || metaKey) pickedLayers.has(id) ? pickedLayers.delete(id) : pickedLayers.add(id);
    else pickedLayers = new Set([id]);
    layerAnchor = id;
  }
  syncLayers();
}
/** A command on one of the picked rows is meant for all of them. */
const layersMeant = (id) => (pickedLayers.has(id) ? [...pickedLayers] : [id]);

function focusLayerRow(row) {
  if (!row) return;
  for (const other of $('mapOpts').querySelectorAll('.layerrow')) other.tabIndex = -1;
  row.tabIndex = 0;
  row.focus();
}

/* ---------- the mouse ---------- */

/** The eyes that a press goes over all take what the first one gets. */
function startSweep(e) {
  const eye = e.target.closest?.('.eye');
  layerSweep = null;
  if (!eye || e.button || e.altKey || e.pointerType === 'touch') return;
  layerSweep = {viewId: eye.dataset.view, isShown: !eye.checked, start: eye, isMoved: false};
}

function sweepOver(e) {
  if (!layerSweep || !(e.buttons & 1)) return;
  const eye = e.target.closest?.('.eye');
  const {viewId, isShown, start, isMoved} = layerSweep;
  if (!eye || eye.dataset.view !== viewId || (eye === start && !isMoved)) return;
  const ids = [eye, ...(isMoved ? [] : [start])].map(rowLayer);
  layerSweep.isMoved = true;
  setLayerShown(ids, viewId, isShown);
}
window.addEventListener('pointerup', () => setTimeout(() => (layerSweep = null)), true);

function clickLayerEye(e, eye, id) {
  const viewId = eye.dataset.view;
  if (layerSweep?.isMoved) {
    e.preventDefault(); // the sweep has come back to where it began
    return;
  }
  if (e.altKey) {
    e.preventDefault();
    isolateLayers(layersMeant(id), viewId);
    setTimeout(syncLayers); // the browser puts the tick back only after the event
    return;
  }
  setLayerShown(layersMeant(id), viewId, eye.checked);
}

function clickLayerRow(e) {
  const id = rowLayer(e.target);
  if (!id) return;
  const eye = e.target.closest('.eye');
  if (eye) {
    clickLayerEye(e, eye, id);
    return;
  }
  const button = e.target.closest('button');
  if (button?.matches('.layerlock')) setLayersLocked(layersMeant(id), 'edit', !isLayerLocked(id));
  else if (button?.matches('.layerpick'))
    setLayersLocked(layersMeant(id), 'pick', isLayerPickable(id));
  else if (button?.matches('.layermenu')) toggleMenu(button, layerItems(id));
  else {
    pickLayerRow(id, e);
    focusLayerRow(layerRowOf(id));
  }
}

/* ---------- the keyboard ---------- */

/** Another row for an arrow, Home and End; undefined for any other key. */
function rowForKey(rows, row, key) {
  const at = rows.indexOf(row);
  return {
    ArrowUp: rows[Math.max(0, at - 1)],
    ArrowDown: rows[Math.min(rows.length - 1, at + 1)],
    Home: rows[0],
    End: rows.at(-1),
  }[key];
}
const isMenuKey = (e) => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);

function pressLayerKey(e) {
  const row = e.target.closest('.layerrow');
  if (!row || e.target !== row) return;
  const id = row.dataset.layer;
  const next = rowForKey(layerRows(), row, e.key);
  if (next) {
    if (e.shiftKey) {
      layerAnchor ||= id;
      pickLayerRow(next.dataset.layer, e);
    }
    focusLayerRow(next);
  } else if (e.key === ' ') {
    if (e.ctrlKey) pickLayerRow(id, e);
    else toggleLayerWithKey(id, e.altKey);
  } else if (e.key === 'Enter') goToLayer(id);
  else if (isMenuKey(e)) openMenu(row.querySelector('.layermenu'), layerItems(id));
  else return;
  e.preventDefault();
  e.stopPropagation();
}

/** Space is the eye of the active view, or of the only view that has the layer. */
function toggleLayerWithKey(id, isAlone) {
  const viewId = layerViewFor(id);
  if (isAlone) isolateLayers(layersMeant(id), viewId);
  else setLayerShown(layersMeant(id), viewId, !isLayerChosen(id, viewId));
}
const layerViewFor = (id) => (canShowLayer(id, layerView()) ? layerView() : layerById(id).views[0]);

/* ---------- the parts of the page ---------- */

readLayerListLook();
buildLayerRows();
for (const [type, act] of [
  ['pointerdown', startSweep],
  ['pointerover', sweepOver],
  ['click', clickLayerRow],
  ['keydown', pressLayerKey],
])
  $('mapOpts').addEventListener(type, act);
$('mapOpts').addEventListener('dblclick', (e) => {
  if (e.target.closest('.layericon')) goToLayer(rowLayer(e.target));
});
$('mapOpts').addEventListener('contextmenu', (e) => {
  const id = rowLayer(e.target);
  if (!id) return;
  e.preventDefault();
  openMenu(layerRowOf(id).querySelector('.layermenu'), layerItems(id), {
    at: [e.clientX, e.clientY],
  });
});
$('layerListMenu').onclick = () => toggleMenu($('layerListMenu'), layerListItems());
