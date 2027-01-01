/* ================= Layers left alone, uncovered for a while, and the notes about hidden ones ================= */

/* ---------- isolation: a temporary state of one view ---------- */

const isIsolated = (viewId) => layerSights[viewId].isolations.length > 0;

/** Leaves only some layers in a view. A second isolation lies inside the first one. */
function isolateLayers(ids, viewId) {
  const alone = new Set(ids.filter((id) => canShowLayer(id, viewId) && !layerById(id).isAid));
  if (!alone.size) return;
  const {isolations} = layerSights[viewId];
  const inner = isolations.at(-1);
  // the same layers once more: the eye that has left them alone also brings the others back
  if (inner?.size === alone.size && [...alone].every((id) => inner.has(id))) {
    endIsolation(viewId);
    return;
  }
  changeLayers(() => isolations.push(alone));
}

/** One level back: exactly what was shown before it, and what has been changed on purpose since. */
function endIsolation(viewId) {
  if (!isIsolated(viewId)) return;
  changeLayers(() => layerSights[viewId].isolations.pop());
}

/** What is hidden on purpose apart from the layers: objects each by itself, and folders. */
function hiddenApart(viewId) {
  const {hiddenRecords, hiddenFolders} = layerSights[viewId];
  const refs = Object.entries(objectLists()).flatMap(([list, records]) =>
    records.filter((record) => hiddenRecords.has(record)).map((record) => ({list, record})),
  );
  return {refs, folders: allFolders().filter(({id}) => hiddenFolders.has(id))};
}

/** The layers of the map that a view does not show now, those that have nothing to show left out. */
const hiddenLayers = (viewId) =>
  layersOf(viewId).filter(
    ({id, isOnFirst, isAid}) =>
      isOnFirst && !isAid && !isLayerShown(id, viewId) && !isLayerMissing(id),
  );

/** Everything that belongs to the map is shown again; what is only an aid stays as it is. */
function showAllLayers(viewId) {
  const ids = layersOf(viewId).filter(({isOnFirst, isAid}) => isOnFirst && !isAid);
  const {refs, folders} = hiddenApart(viewId);
  changeLayers(() => {
    for (const id of viewsMeant(viewId)) {
      chooseRecords(refs, id, true);
      chooseFolders(folders, id, true);
    }
    layerSights[viewId].isolations = [];
    for (const {id} of ids) {
      chooseLayer(id, viewId, true);
      if (isLayerLinked(id)) chooseLayer(id, otherView(viewId), true);
    }
  });
}

/* ---------- objects and folders hidden by themselves ---------- */

/** The view and, while the two are linked, the other one. */
const viewsMeant = (viewId) => (layerLink.isOn ? BOTH_VIEWS : [viewId]);

/** Hiding on purpose also ends what the selection has uncovered. */
function chooseRecords(refs, viewId, isShown) {
  const sight = layerSights[viewId];
  const meant = new Set(refs.map(({record}) => record));
  for (const record of meant) sight.hiddenRecords[isShown ? 'delete' : 'add'](record);
  if (!isShown) sight.reveals = sight.reveals.filter(({ref}) => !ref || !meant.has(ref.record));
}
function chooseFolders(folders, viewId, isShown) {
  const sight = layerSights[viewId];
  for (const folder of folders) {
    sight.hiddenFolders[isShown ? 'delete' : 'add'](folder.id);
    const inside = isShown ? [] : refsInFolder(folder).map(({record}) => record);
    if (inside.length)
      sight.reveals = sight.reveals.filter(({ref}) => !ref || !inside.includes(ref.record));
  }
}

/**
 * Shows or hides objects in a view. It is a way of looking: no step of undo and nothing to save in the map. An object
 * that is shown on purpose is seen whatever has hidden it: its folders are shown too, and its layer.
 * @param {Ref[]} refs @param {boolean} isShown @param {ViewId} [viewId]
 */
function setRecordsShown(refs, isShown, viewId = layerView()) {
  const folders = isShown ? hiddenFoldersOf(refs, viewId) : [];
  const layers = isShown ? [...new Set(refs.map(layerOfRef))] : [];
  changeLayers(() => {
    for (const id of viewsMeant(viewId)) {
      chooseRecords(refs, id, isShown);
      chooseFolders(folders, id, true);
      for (const layer of layers)
        if (canShowLayer(layer, id) && !isLayerChosen(layer, id)) chooseLayer(layer, id, true);
    }
  });
}
/** Whether a view shows at least one of them. */
function areRefsShown(refs, viewId = layerView()) {
  const isShown = recordSight(viewId);
  return refs.some(({list, record}) => isShown(list, record));
}
/** @param {Folder} folder */
function setFolderShown(folder, isShown, viewId = layerView()) {
  const outer = isShown ? foldersUpFrom(folder) : [folder];
  changeLayers(() => {
    for (const id of viewsMeant(viewId)) chooseFolders(outer, id, isShown);
  });
}
/** The hidden folders that some objects lie in. */
function hiddenFoldersOf(refs, viewId) {
  const {hiddenFolders} = layerSights[viewId];
  const all = refs.flatMap(({record}) => foldersUpFrom(folderOfRecord(record)));
  return [...new Set(all)].filter(({id}) => hiddenFolders.has(id));
}
const isFolderShown = (folder, viewId = layerView()) =>
  !foldersUpFrom(folder).some(({id}) => layerSights[viewId].hiddenFolders.has(id));

/** Another project has nothing to do with what was hidden in the last one; its layers go on as they are. */
function forgetHidden() {
  for (const viewId of BOTH_VIEWS)
    for (const kind of ['hiddenRecords', 'hiddenFolders', 'hiddenGuides', 'hiddenGuideGroups'])
      layerSights[viewId][kind] = new Set();
}

/** A record that takes the place of another one is hidden where that one was. */
function carryHidden(from, to) {
  for (const viewId of BOTH_VIEWS) {
    const {hiddenRecords} = layerSights[viewId];
    if (hiddenRecords.delete(from)) hiddenRecords.add(to);
  }
}

/* ---------- a tool shows the layer it works in ---------- */

/** What a tool of the 2D map draws, or needs to see. */
const TOOL_LAYERS = {
  river: ['waterOn'],
  lake: ['waterOn'],
  runoff: ['waterOn'],
  falls: ['waterOn'],
  cliff: ['cliffsOn'],
  canyon: ['canyonsOn'],
  veg: ['vegOn'],
  zone: ['zonesOn'],
  town: ['townsOn', 'showStruct'],
  plot: ['plotsOn'],
  road: ['roadsOn'],
  region: ['regionsOn'],
  drafting: ['guidesOn'],
};
/**
 * @typedef {{id: string, ref: ?Ref, tool: string, held: Ref[]}} Reveal a layer, or one object that is hidden by itself or
 *   with its folder (then `id` is empty), that is uncovered for a while: as long as the tool is
 *   in hand. «Выбор» is in hand most of the time, so there it lasts while one of `held` is selected; with nothing in
 *   `held` until something is selected or let go
 */

/** The tool and the selection of a view, whether it is the active one or not. */
function workOf(viewId) {
  if (space === viewId) return {tool, tab, refs: selectedRefs};
  const parked = isPairShown() ? parkedViews[viewId] : null;
  return {
    tool: parked?.tool || '',
    tab: parked?.tab || tab,
    refs: () => (parked ? refsOfView(parked) : []),
  };
}

/** The layers that a tool works in. */
function toolLayers({tool: id, tab: group}) {
  if (id === 'poi') {
    if (isModelPlaced()) return ['placedOn'];
    if (brush.poiT[group] === 'label') return ['namesOn'];
    return [group === 'nature' ? 'natureOn' : 'showStruct'];
  }
  return TOOL_LAYERS[id] || [];
}

/** @returns {Reveal[]} those that the work in hand still needs */
function liveReveals(viewId) {
  const {reveals} = layerSights[viewId];
  if (!reveals.length) return reveals; // most of the time: the selection is not asked for
  const work = workOf(viewId);
  const selected = new Set(work.refs().map(({record}) => record));
  return reveals.filter(({tool: id, held}) => {
    if (id !== work.tool) return false;
    if (id !== 'select') return true;
    return held.length ? held.some(({record}) => selected.has(record)) : !selected.size;
  });
}

/** Whether the work in hand shows a layer that is hidden otherwise. */
function isLayerRevealed(id, viewId) {
  const isOfTool = viewId === 'map' && isHome() && isShownByTool(id, workOf(viewId));
  return isOfTool || liveReveals(viewId).some((one) => one.id === id);
}

/** The objects among them; made for one pass over the lists. @returns {Set<object>} */
const revealedRecords = (viewId) =>
  new Set(liveReveals(viewId).flatMap(({ref}) => (ref ? [ref.record] : [])));

/**
 * Uncovers layers for what is being done now: until the tool is put away or something else is selected.
 * @param {string[]} ids
 * @param {ViewId} [viewId]
 * @param {Ref[]} [wanted] the objects it is done for; the selected ones among them keep their layer uncovered
 */
function revealLayers(ids, viewId = layerView(), wanted = []) {
  const {tool: inHand, refs} = workOf(viewId);
  const hidden = ids.filter((id) => canShowLayer(id, viewId) && !isLayerChosen(id, viewId));
  if (!hidden.length) return;
  const selected = inHand === 'select' ? refs() : [];
  const isSelected = new Set(selected.map(({record}) => record));
  const sight = layerSights[viewId];
  const holdersOf = (id) => {
    const earlier = sight.reveals.filter((one) => one.id === id).flatMap(({held}) => held);
    const own = [...wanted.filter((ref) => layerOfRef(ref) === id), ...earlier];
    const held = own.filter(({record}) => isSelected.has(record));
    return held.length ? held : selected;
  };
  changeLayers(() => {
    const fresh = hidden.map((id) => ({id, ref: null, tool: inHand, held: holdersOf(id)}));
    sight.reveals = [...sight.reveals.filter(({id}) => !hidden.includes(id)), ...fresh];
  });
}

/** The same for objects that are gone to, worked with or just put on the map. @param {Ref[]} refs */
function revealRecords(refs, viewId = layerView()) {
  revealLayers([...new Set(refs.map(layerOfRef))], viewId, refs);
  const isHidden = recordHiding(viewId);
  const uncovered = revealedRecords(viewId);
  const covered = refs.filter(({record}) => isHidden(record) && !uncovered.has(record));
  if (!covered.length) return;
  const {tool: inHand, refs: selectedNow} = workOf(viewId);
  const selected = inHand === 'select' ? selectedNow() : [];
  const isSelected = new Set(selected.map(({record}) => record));
  changeLayers(() =>
    layerSights[viewId].reveals.push(
      ...covered.map((ref) => {
        const held = isSelected.has(ref.record) ? [ref] : selected;
        return {id: '', ref, tool: inHand, held};
      }),
    ),
  );
}

function dropSpentReveals() {
  for (const viewId of BOTH_VIEWS) layerSights[viewId].reveals = liveReveals(viewId);
}

/** Letting everything go also ends what was uncovered while nothing was selected. */
function endLooseReveals() {
  const sight = layerSights[layerView()];
  sight.reveals = sight.reveals.filter(({tool: id, held}) => id !== 'select' || held.length);
}

/** The history has put other records in: what is held is held on. @param {(ref: Ref) => ?Ref} follow */
function followHeld(follow) {
  for (const viewId of BOTH_VIEWS) {
    const sight = layerSights[viewId];
    sight.reveals = sight.reveals.flatMap((one) => {
      const ref = one.ref && follow(one.ref);
      if (one.ref && !ref) return [];
      if (!one.held.length) return [{...one, ref}];
      const held = one.held.map(follow).filter(Boolean);
      return held.length ? [{...one, ref, held}] : [];
    });
  }
}
/**
 * The same for what is hidden. Records of other documents are left alone; an object without a successor is seen again.
 * @param {Record<string, object[]>} oldLists the lists from before @param {(ref: Ref) => ?Ref} follow
 */
function followHidden(oldLists, follow) {
  for (const viewId of BOTH_VIEWS) {
    const {hiddenRecords} = layerSights[viewId];
    if (!hiddenRecords.size) continue;
    const gone = Object.entries(oldLists).flatMap(([list, records]) =>
      records.filter((record) => hiddenRecords.has(record)).map((record) => ({list, record})),
    );
    const next = gone.map(follow).filter(Boolean);
    for (const {record} of gone) hiddenRecords.delete(record);
    for (const {record} of next) hiddenRecords.add(record);
  }
}

let lastReveals = '';
const revealsNow = () =>
  BOTH_VIEWS.map((viewId) => {
    const layers = layersOf(viewId).filter(({id}) => isLayerRevealed(id, viewId));
    return [...layers.map(({id}) => id), revealedRecords(viewId).size].join();
  }).join(';');

const noteReveals = () => (lastReveals = revealsNow());

/** Called whenever the tool, the selection or the view may be another one. */
function followReveals() {
  if (active) noteToolInHand();
  if (active && revealsNow() !== lastReveals) layersChanged();
  dropStaleChange();
  followMarks3D();
  followGuides3D();
}

/** @returns {string} why a hidden layer is seen; empty when it is not */
function revealReason(id, viewId) {
  if (isLayerChosen(id, viewId) || !isLayerRevealed(id, viewId)) return '';
  const {tool: inHand, refs} = workOf(viewId);
  if (inHand === 'select')
    return refs().length ? 'Показан, пока выделен объект' : 'Показан, пока не выбрано другое';
  return `Показан, пока в руках «${toolById(inHand)?.name || ''}»`;
}

/* ---------- the notes over the views ---------- */

const LAYER_NOTES = {map: $('mapNotes'), scene: $('sceneNotes')};

/** «Скрыто · 2» with its list, and «Вернуть» of an isolation, in each view for itself. */
function buildLayerNotes(viewId) {
  const hidden = document.createElement('button');
  hidden.className = 'floating stagenote linknote hiddennote';
  hidden.setAttribute('aria-haspopup', 'menu');
  hidden.setAttribute('aria-expanded', 'false');
  hidden.title = 'Что скрыто в этом виде';
  hidden.onclick = () => toggleMenu(hidden, hiddenItems(viewId));
  const alone = document.createElement('div');
  alone.className = 'floating stagenote alonenote';
  const text = document.createElement('span');
  const back = document.createElement('button');
  back.className = 'btn small';
  back.textContent = 'Вернуть';
  back.onclick = () => {
    endIsolation(viewId);
    if (back.offsetParent) back.focus();
  };
  alone.append(text, back);
  LAYER_NOTES[viewId].append(hidden, alone);
}
for (const viewId of BOTH_VIEWS) buildLayerNotes(viewId);

const MAX_HIDDEN_ROWS = 20; // of the objects in the menu

function hiddenItems(viewId) {
  const {refs, folders} = hiddenApart(viewId);
  const rest = refs.length - MAX_HIDDEN_ROWS;
  return [
    ...hiddenLayers(viewId).map((layer) => ({
      label: `Показать «${layerName(layer, viewId)}»`,
      run: () => setLayerShown(layer.id, viewId, true),
    })),
    ...folders.map((folder) => ({
      ...{label: 'Показать папку', subject: folder.name},
      run: () => setFolderShown(folder, true, viewId),
    })),
    ...refs.slice(0, MAX_HIDDEN_ROWS).map((ref) => ({
      ...{label: 'Показать', subject: recordName(ref.list, ref.record)},
      run: () => setRecordsShown([ref], true, viewId),
    })),
    ...(rest > 0 ? [`Ещё объектов: ${rest}`] : []),
    '',
    {
      label: 'Показать все',
      key: shownKey(COMMANDS.get('showAll')),
      run: () => showAllLayers(viewId),
    },
  ];
}
/** How many layers, folders and single objects a view leaves out. */
function countHidden(viewId) {
  const {refs, folders} = hiddenApart(viewId);
  return hiddenLayers(viewId).length + folders.length + refs.length;
}

function isolationText(viewId) {
  const {isolations} = layerSights[viewId];
  const names = [...isolations.at(-1)].map((id) => layerName(layerById(id), viewId));
  const what = names.length === 1 ? `Только слой «${names[0]}»` : `Только слои: ${names.length}`;
  return isolations.length > 1 ? `${what} · уровень ${isolations.length}` : what;
}

function syncLayerNotes() {
  for (const viewId of BOTH_VIEWS) {
    const [hidden, alone] = ['.hiddennote', '.alonenote'].map((name) =>
      LAYER_NOTES[viewId].querySelector(name),
    );
    const isOpen = isHome() && (viewId === 'map' ? isFlatShown() : isSceneShown());
    const count = isOpen && !(viewId === 'scene' && WALK.isOn) ? countHidden(viewId) : 0;
    setHidden(hidden, !count);
    setText(hidden, `Скрыто · ${count}`);
    setHidden(alone, !isOpen || !isIsolated(viewId));
    if (isIsolated(viewId)) setText(alone.firstElementChild, isolationText(viewId));
  }
}
