/* ================= Context menu of the map: a short press of the right button, the Menu key, Shift+F10 ================= */
let menuPress = null; // {x, y}: where the right button went down

/** The right button went down on a surface: whether it is a menu is known when it goes up. */
function startMenuPress(e) {
  menuPress =
    e.button === 2 && e.pointerType !== 'touch'
      ? {x: e.clientX, y: e.clientY, isMoved: false}
      : null;
}

function followMenuPress(e) {
  if (menuPress && Math.hypot(e.clientX - menuPress.x, e.clientY - menuPress.y) > CLICK_SLOP)
    menuPress.isMoved = true;
}

/** @returns {boolean} whether the press was short: then the menu opens */
function endMenuPress(e) {
  const press = menuPress;
  menuPress = null;
  return !!press && e.button === 2 && !press.isMoved;
}

/* ---------- what stands in it ---------- */

/** «Удалить: 3 (заблокировано 2)»: the numbers stand before the action. */
function deleteItem(refs) {
  const one = refs[0].list === 'towns' ? 'Удалить поселение' : 'Удалить объект';
  return {
    label: refs.length > 1 ? deleteLabel(refs) : one,
    key: 'Delete',
    blocked: editBlock()?.reason,
    run: () => deleteRefs(refs),
  };
}

/** What can be done with the layers of some objects. */
function layerActions(refs) {
  const layers = [...new Set(refs.map(layerOfRef))];
  const areLocked = layers.every(isLayerLocked);
  return [
    {label: 'Показать только этот слой', run: () => isolateLayers(layers, layerView())},
    {
      label: areLocked ? 'Разрешить правку слоя' : 'Запретить правку слоя',
      run: () => setLayersLocked(layers, 'edit', !areLocked),
    },
  ];
}

/** @param {number[]} at a point of the window */
function subjectItems(at) {
  const found = refsUnder(at);
  const [ref] = found;
  if (!ref) return [];
  // a click on one of the selected objects is meant for all of them
  const refs = isRefSelected(ref) ? selectedRefs() : [ref];
  return [
    ...candidatesItem(found, at),
    refs.length > 1 ? selectionCountText(refs) : null,
    {
      label: 'Свойства',
      run() {
        selectRefs(refs, ref);
        revealRecords(refs);
        openProps();
      },
    },
    {
      label: 'Показать в «Структуре»',
      run: () => (ref.list === 'zones' ? showInAreas(active, ref.record) : showInTree(ref)),
    },
    '',
    ...objectActions(refs),
    '',
    ...layerActions(refs),
    '',
    deleteItem(refs),
    '',
  ].filter((item) => item !== null);
}

function draftItems() {
  const offered = offeredDraft();
  if (offered && space === 'map')
    return [
      {label: 'Продолжить линию', run: () => continueDraft(offered.kind)},
      {label: 'Удалить и начать заново', run: () => dropWaitingDraft(offered.kind)},
      '',
    ];
  if (!draft) return [];
  const line = {blocked: editBlock()?.reason, run: finishDraft};
  return [
    {label: 'Завершить линию', key: 'Enter', ...line},
    {label: 'Отменить линию', run: () => $('draftDrop').click()},
    '',
  ];
}

function viewItems(place) {
  const tools = ['select', previousTool].filter((id) => id && id !== armedTool());
  const items = [...tools.map(commandItem), commandItem('marquee'), commandItem('lasso'), ''];
  const isOnFoot = space === 'scene' && WALK.isOn;
  if (place && !isOnFoot)
    items.push({label: 'Сделать центром вида', run: () => centreView(...place)});
  if (space === 'scene' && place && !isOnFoot)
    items.push({label: 'Спуститься сюда', run: () => startWalk(...place)});
  items.push(commandItem('wholeMap'));
  return items.filter((item) => item !== null);
}

function caveItems() {
  const items = [];
  if (caveDrawing) items.push({label: 'Завершить туннель', key: 'Enter', run: escapeSpace});
  if ($('dropCave')) items.push({label: 'Удалить пещеру', run: () => $('dropCave').click()});
  return [
    ...items,
    items.length ? '' : null,
    commandItem('wholeMap'),
    commandItem('view3d'),
  ].filter((item) => item !== null);
}

function sketchItems() {
  const items = [];
  if (skPicks.length) items.push({label: 'Удалить выбранное', run: deleteSelected}, '');
  else if (sketch?.marks[skSel]) items.push({label: 'Удалить метку', run: deleteSelected}, '');
  const tools = ['hand', 'sk_erase'].filter((id) => id !== tool).map(commandItem);
  return [...items, ...tools, '', commandItem('zoomFit')];
}

function atlasItems() {
  const items = [];
  if (isTrailDrawn()) items.push({label: 'Завершить маршрут', key: 'Enter', run: escapeSpace});
  if (active.atlas.marks[markIndex]) items.push({label: 'Удалить знак', run: dropMark});
  return [...items, items.length ? '' : null, commandItem('zoomFit')].filter(
    (item) => item !== null,
  );
}

/**
 * Opens the menu of the active view. It draws, finishes and drops nothing by itself.
 * @param {?number[]} place of the map under the pointer, in its pixels
 * @param {number[]} at a point of the window
 */
function openMapMenu(place, at) {
  const items = {caves: caveItems, sketch: sketchItems, atlas: atlasItems}[space]?.() || [
    ...draftItems(),
    ...subjectItems(at),
    ...guideItems(place),
    ...regionFrameItems(place),
    ...viewItems(place),
  ];
  openMenu(mapSurface(), items, {at, label: 'Меню карты'});
}

/** The menu of the view under the pointer; a view that was not active gets the focus with it. */
function openMenuAt(id, e) {
  if (WALK.isAiming || (WALK.isOn && !isWalkEditing())) return;
  if (isPairShown() && !activateView(id)) return;
  openMapMenu(placeAt(e.clientX, e.clientY), [e.clientX, e.clientY]);
}

/** @returns {?number[]} pixels of the map under a point of the window, in the active view */
function placeAt(x, y) {
  if (space === 'scene') return terrainHit3D(x, y);
  if (space === 'caves') return null;
  const box = cv.getBoundingClientRect();
  const place = toMap(x - box.left, y - box.top);
  return place.every((value) => value >= 0 && value < N) ? place : null;
}

/** With the keyboard the menu belongs to the place under the pointer, or to the middle of the view. */
function openMenuFromKey(e) {
  if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
  if (isDialogOpen() || isArranging || WALK.isAiming || (WALK.isOn && !isWalkEditing())) return;
  if (e.target !== document.body && !e.target.matches?.(MAP_SURFACES) && !isClicked(e.target))
    return;
  if (e.target.closest?.('[data-command]')) return; // a command has a menu of its own
  e.preventDefault();
  const box = mapSurface().getBoundingClientRect();
  const isOver =
    pointerAt &&
    box.width > 0 &&
    mapSurface().ownerDocument === document && // the pointer is followed in this window only
    pointerAt.x > box.left &&
    pointerAt.x < box.right &&
    pointerAt.y > box.top &&
    pointerAt.y < box.bottom;
  const at = isOver
    ? [pointerAt.x, pointerAt.y]
    : [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  openMapMenu(placeAt(...at), at);
}
window.addEventListener('keydown', openMenuFromKey);
