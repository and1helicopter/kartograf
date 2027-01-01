/* ================= Guidelines: drawing them with «Построения», selecting, hiding, locking, deleting ================= */
let pickedGuide = ''; // id; the selection of objects puts an end to it
const guideTypeInHand = () =>
  Object.hasOwn(GUIDE_TYPES, brush.guideType) ? brush.guideType : 'line';

/** The selected guideline, while no object is selected. @returns {?Guideline} */
const guideInHand = () =>
  (pickedGuide && armedTool() === 'select' && !mainRef() && guideById(pickedGuide)) || null;

/* ---------- drawing ---------- */

const isContourDrawn = (kind) => kind === 'drafting' && guideTypeInHand() === 'contour';
/** Whether the next press has to take a line that is there. */
const isBaseWanted = () =>
  tool === 'drafting' && !draft && !!GUIDE_TYPES[guideTypeInHand()].needsBase;

/** The line under the pointer that a parallel can take its direction from. @returns {?(SnapSpot & {along: number[][]})} */
function baseLineAt(place) {
  const reach = snapping.radius / cam.zoom;
  let best = null;
  const offer = (path, isClosed, spot) => {
    const near = path && nearestStretch(path, isClosed, place, best ? best.away : reach);
    if (!near) return;
    const [x, y] = near.place;
    best = {...spot, x, y, along: near.along, away: near.away};
  };
  for (const list of [...LINE_LISTS, ...BORDER_LISTS])
    for (const record of shownRecords(list, 'map'))
      for (const ring of [record.pts, ...(record.holes || [])])
        offer(ring, isClosedList(list), {
          ...{target: LINE_LISTS.includes(list) ? 'lines' : 'borders', list, record},
        });
  for (const guide of shownGuides('map'))
    offer(guidePath(guide), false, {target: 'guides', name: guide.name});
  offer(squareRing({x: 0, y: 0, size: N}), true, {target: 'borders', name: tr('край карты')});
  return best;
}

/** A press with «Построения»: one more point, and the whole guideline when it was the last one. */
function pressGuide(place, spot) {
  if (!isWithinMap(...place)) return;
  const {presses} = GUIDE_TYPES[guideTypeInHand()];
  if (isBaseWanted()) {
    const base = baseLineAt(place);
    if (base) draft = {kind: 'drafting', pts: base.along.map((end) => [...end])};
    else toast('Щёлкните по линии или границе, к которой строить');
    needsDraw = true;
    return;
  }
  draft ||= {kind: 'drafting', pts: []};
  const point = newLinePoint(place, spot);
  const isOnFirst = draft.pts.length >= MIN_CONTOUR_POINTS && !areApart(point, draft.pts[0]);
  if (!presses && (closesDraft(place) || isOnFirst)) {
    finishDraft();
    return;
  }
  const last = draft.pts.at(-1);
  if (last && !areApart(point, last) && !isBaseTaken()) return; // a double click puts one point
  draft.pts.push(point);
  if (presses && draft.pts.length >= presses) finishDraft();
  needsDraw = true;
}
/** The draft has the two points of the base and waits for the place. */
const isBaseTaken = () => !!GUIDE_TYPES[guideTypeInHand()].needsBase && draft.pts.length === 2;

/** Puts the finished guideline on the map; an unfinished one stays in hand. */
function finishGuide() {
  const type = guideTypeInHand();
  const shape = guideShape(type, draft.pts);
  if (!shape) {
    toast(GUIDE_TYPES[type].hint);
    // three points that give nothing cannot be continued
    if (GUIDE_TYPES[type].presses && draft.pts.length >= GUIDE_TYPES[type].presses) draft.pts.pop();
    return;
  }
  if (active.guides.length >= MAX_GUIDES) {
    toast(`Построений уже ${MAX_GUIDES}, больше нельзя`);
    return;
  }
  draft = null;
  const count = active.guides.filter((guide) => guide.type === type).length + 1;
  const guide = {id: newStructureId(), name: `${tr(GUIDE_TYPES[type].name)} ${count}`, ...shape};
  if (type === 'level') guide.h = heightAtPlace(shape.pts[0]);
  changeGuides((guides) => [...guides, guide]);
}
const heightAtPlace = ([x, y]) =>
  Math.round(elev[cellAt({x: Math.min(x, N - 1), y: Math.min(y, N - 1)})]);

/** Another kind in the middle of a drawing: a contour waits, a point or two are not worth it. */
function chooseGuideType(type) {
  if (type === guideTypeInHand()) return;
  if (draft && isContourDrawn(draft.kind)) setDraftAside();
  draft = null;
  brush.guideType = type;
  syncLineActions();
  syncStatus(); // it tells what the next press does
}

/* ---------- changes ---------- */

/** One step for a change of the guidelines and their groups. @param {() => void} work */
function stepOfGuides(work) {
  pushUndo();
  work();
  guidesChanged();
  scheduleSave();
}
/** @param {(guides: Guideline[]) => Guideline[]} change */
const changeGuides = (change) => stepOfGuides(() => (active.guides = change(active.guides)));
/** Everything that shows the guidelines follows. */
function guidesChanged() {
  needsDraw = true;
  renderToolBody();
  syncLayers();
  followGuides3D();
}

/** @returns {?Block} why a guideline cannot be changed: its group comes first, or its own lock could not be taken off */
function guideBlock(guide) {
  const group = groupOfGuide(guide);
  if (group?.isLocked) return guideGroupBlock(group);
  if (!guide.isLocked) return null;
  return {
    reason: 'Построение заблокировано',
    fixLabel: 'Снять блокировку',
    fix: () => lockGuide(guide.id, false),
  };
}
function mayChangeGuide(guide) {
  if (!mayEdit()) return false;
  const block = guideBlock(guide);
  if (block) showBlock(null, block);
  return !block;
}
/** @param {string} id @param {object} fields written into a guideline that is free */
function changeGuide(id, fields) {
  const guide = guideById(id);
  if (!guide || !mayChangeGuide(guide)) return false;
  changeGuides((guides) => guides.map((one) => (one.id === id ? {...one, ...fields} : one)));
  return true;
}
function lockGuide(id, isLocked) {
  const guide = guideById(id);
  if (!guide || !mayEdit()) return;
  const group = groupOfGuide(guide);
  if (group?.isLocked) {
    showBlock(null, guideGroupBlock(group));
    return;
  }
  hideBlock();
  changeGuides((guides) =>
    guides.map((one) => (one.id === id ? withField(one, 'isLocked', isLocked) : one)),
  );
}
function deleteGuide(id) {
  const guide = guideById(id);
  if (!guide || !mayChangeGuide(guide)) return;
  if (pickedGuide === id) pickedGuide = '';
  changeGuides((guides) => guides.filter((one) => one.id !== id));
}

/* ---------- looking: no step of undo ---------- */

/** Selects a guideline like an object: with «Выбор», and nothing else stays selected. */
function pickGuide(id) {
  if (isProjectBusy() || !guideById(id)) return;
  if (armedTool() !== 'select') setTool('select');
  clearSelection();
  pickedGuide = id;
  propsTab = 'selection';
  guidesChanged();
}

/** Hidden by itself, whatever its group does. */
const isGuideHidden = (id, viewId = layerView()) => layerSights[viewId].hiddenGuides.has(id);
function showGuide(id, isShown) {
  for (const viewId of viewsMeant(layerView()))
    layerSights[viewId].hiddenGuides[isShown ? 'delete' : 'add'](id);
  sessionLayersChanged();
  guidesChanged();
}

/** Goes to a guideline: an endless one is shown where it was drawn. */
function goToGuide(id) {
  const guide = guideById(id);
  const group = groupOfGuide(guide);
  goToPlaces(guide.pts);
  revealLayers(['guidesOn']);
  if (group && isGuideGroupHidden(group.id)) showGuideGroup(group.id, true);
  if (isGuideHidden(id)) showGuide(id, true);
}

function toggleGuides() {
  setLayerShown('guidesOn', layerView(), !isLayerShown('guidesOn', layerView()));
}

/** For the menu of the map. @returns {(MenuItem|string)[]} */
function guideItems(place) {
  const guide = place && guideAt(place);
  if (!guide) return [];
  const {id, name, isLocked} = guide;
  const group = groupOfGuide(guide);
  const blocked = editBlock()?.reason || (group && guideGroupBlock(group)?.reason);
  return [
    {label: 'Выбрать построение', subject: name, run: () => pickGuide(id)},
    {label: 'Скрыть построение', run: () => showGuide(id, false)},
    group && {
      ...{label: 'Скрыть группу', subject: group.name},
      run: () => showGuideGroup(group.id, false),
    },
    {
      label: isLocked ? 'Разрешить правку построения' : 'Запретить правку построения',
      ...{blocked, run: () => lockGuide(id, !isLocked)},
    },
    {label: 'Удалить построение', blocked, run: () => deleteGuide(id)},
    '',
  ].filter((item) => item !== null);
}
