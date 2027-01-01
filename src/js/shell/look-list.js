/* ================= «Анализ и наложения»: named combinations of a picture, overlays and layers ================= */
// To take a combination is a way of looking, and only the active view takes it. To keep one changes the project as a saved
// view does: it is written with the document and has no step of undo.

const isPictureKept = (id) => id !== GEOLOGY.id && !!pictureById(id);
const mapLooks = () => active?.mapLooks || [];
const mapLookById = (id) => mapLooks().find((look) => look.id === id);

/** What the person has chosen for a view; an isolation and what a tool shows are only for a while and stay out. */
function takeMapLook(viewId) {
  const {own, dimmed, seenThrough} = layerSights[viewId];
  const isIn = ({id}) => own[id];
  return {
    picture: pictureOf(viewId),
    overlays: overlaysOf(viewId)
      .filter(isIn)
      .map(({id}) => ({id, opacity: overlayOpacity(id, viewId)})),
    layers: Object.fromEntries(
      layersOf(viewId)
        .filter(({id}) => !isOverlay(id))
        .map(({id}) => [id, own[id]]),
    ),
    dimmed: [...dimmed],
    seenThrough: [...seenThrough],
  };
}

/** Whether a view shows what a combination says about it. */
function isLookShown(look, viewId) {
  const now = takeMapLook(viewId);
  const alike = (some, others) =>
    some.length === others.length && some.every((one) => others.includes(one));
  return (
    !isIsolated(viewId) &&
    now.picture === pictureFor(look, viewId) &&
    JSON.stringify(now.overlays) === JSON.stringify(look.overlays) &&
    Object.entries(now.layers).every(([id, isOn]) => (look.layers[id] ?? isOn) === isOn) &&
    alike(
      now.dimmed,
      look.dimmed.filter((id) => !dimBlock(id, viewId)),
    ) &&
    (viewId === 'map' || alike(now.seenThrough, look.seenThrough))
  );
}

/** A picture that the view or the map does not have gives way to the usual one. */
function pictureFor({picture}, viewId) {
  const hasIt = pictureById(picture).views.includes(viewId) && !pictureBlock(picture);
  return hasIt ? picture : 'map';
}

/** Puts a combination into the active view; the other one stays as it is. */
function recallMapLook(id) {
  const look = mapLookById(id);
  if (!look || !isHome()) return;
  const viewId = layerView();
  const sight = layerSights[viewId];
  const overlays = Object.fromEntries(look.overlays.map((one) => [one.id, one.opacity]));
  const chosen = Object.fromEntries(OVERLAY_IDS.map((one) => [one, one in overlays]));
  changeOneView(viewId, {...look.layers, ...chosen}, () => {
    sight.dimmed = new Set(look.dimmed.filter((one) => !dimBlock(one, viewId)));
    if (viewId === 'scene') sight.seenThrough = new Set(look.seenThrough);
    Object.assign(sight.overlayOpacity, overlays);
    sight.overlayOrder = Object.keys(overlays); // the others follow them
  });
  const picture = pictureFor(look, viewId);
  choosePicture(picture, viewId);
  overlaysChanged(viewId);
  if (viewId === 'scene') refadeObjects3D();
  if (picture !== look.picture) toast('Картины этого сочетания здесь нет: показана обычная');
}

/* ---------- keeping them ---------- */

function mapLooksChanged() {
  scheduleSave(false);
  syncLookList();
}

async function saveMapLook() {
  if (!mayChangeViews()) return;
  if (mapLooks().length >= MAX_MAP_LOOKS) {
    toast(`Сочетаний уже ${MAX_MAP_LOOKS}, больше нельзя`);
    return;
  }
  const doc = active;
  const viewId = layerView();
  const name = await askName({
    ...{title: 'Сочетание картины и слоёв', goText: 'Сохранить', maxLength: MAX_STRUCTURE_NAME},
    value: `${tr('Сочетание')} ${mapLooks().length + 1}`,
  });
  if (!name || active !== doc || layerView() !== viewId || !mayChangeViews()) return;
  active.mapLooks = [...mapLooks(), {...takeMapLook(viewId), id: newStructureId(), name}];
  mapLooksChanged();
  toast(
    isIsolated(viewId)
      ? 'Сочетание сохранено. Временный показ одного слоя в него не вошёл'
      : 'Сочетание сохранено',
  );
}
/** @param {Partial<MapLook>} change */
function changeMapLook(id, change) {
  if (!mapLookById(id) || !mayChangeViews()) return;
  active.mapLooks = mapLooks().map((look) => (look.id === id ? {...look, ...change} : look));
  mapLooksChanged();
}
async function renameMapLook(id) {
  const look = mapLookById(id);
  if (!look || !mayChangeViews()) return;
  const doc = active;
  const name = await askName({
    ...{title: 'Название сочетания', value: look.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name && active === doc) changeMapLook(id, {name});
}
async function deleteMapLook(id) {
  if (!mapLookById(id) || !mayChangeViews()) return;
  const doc = active;
  const isSure = await askBox(
    'Удалить сочетание?',
    'Карта и нынешний показ не изменятся. Отменить удаление нельзя.',
    'Удалить',
  );
  if (!isSure || active !== doc || !mayChangeViews()) return;
  doc.mapLooks = doc.mapLooks.filter((look) => look.id !== id);
  mapLooksChanged();
}

/* ---------- the list ---------- */

/** @returns {MenuItem[]} */
const mapLookItems = (id) => [
  {
    label: 'Заменить нынешним показом',
    run() {
      changeMapLook(id, takeMapLook(layerView()));
      toast('Сочетание обновлено');
    },
  },
  {label: 'Переименовать', run: () => renameMapLook(id)},
  '',
  {label: 'Удалить', run: () => deleteMapLook(id)},
];

function mapLookRow({id, name}) {
  const row = document.createElement('li');
  row.dataset.look = id;
  const show = document.createElement('button');
  show.className = 'lookname';
  show.dataset.noi18n = '';
  show.textContent = name;
  show.title = name;
  show.onclick = () => {
    recallMapLook(id);
    $('lookRows').querySelector(`[data-look="${id}"] .lookname`)?.focus();
  };
  const menu = iconButton('panebtn', 'dots', 'Действия с сочетанием');
  menu.tabIndex = 0;
  menu.setAttribute('aria-haspopup', 'menu');
  menu.onclick = () => toggleMenu(menu, mapLookItems(id));
  row.append(show, menu);
  return row;
}

function syncLookList() {
  const list = $('lookRows');
  const key = JSON.stringify(mapLooks().map(({id, name}) => [id, name]));
  if (list.dataset.shown !== key) {
    list.dataset.shown = key;
    list.replaceChildren(...mapLooks().map(mapLookRow));
  }
  mapLooks().forEach((look, k) => {
    const isShown = isLookShown(look, layerView());
    setAttribute(list.children[k].firstElementChild, 'aria-pressed', String(isShown));
  });
  setHidden(list, !mapLooks().length);
}
$('lookSave').onclick = saveMapLook;
