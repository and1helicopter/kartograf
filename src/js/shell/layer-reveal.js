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

/** The layers of the map that a view does not show now, those that have nothing to show left out. */
const hiddenLayers = (viewId) =>
  layersOf(viewId).filter(
    ({id, isOnFirst, isAid}) =>
      isOnFirst && !isAid && !isLayerShown(id, viewId) && !isLayerMissing(id),
  );

/** Everything that belongs to the map is shown again; what is only an aid stays as it is. */
function showAllLayers(viewId) {
  const ids = layersOf(viewId).filter(({isOnFirst, isAid}) => isOnFirst && !isAid);
  changeLayers(() => {
    layerSights[viewId].isolations = [];
    for (const {id} of ids) {
      chooseLayer(id, viewId, true);
      if (isLayerLinked(id)) chooseLayer(id, otherView(viewId), true);
    }
  });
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
};
/**
 * @typedef {{id: string, tool: string, held: Ref[]}} Reveal a layer that is uncovered for a while: as long as the tool is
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

function toolLayers({tool: id, tab: group}) {
  if (id === 'poi') {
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
  const isOfTool = viewId === 'map' && isHome() && toolLayers(workOf(viewId)).includes(id);
  return isOfTool || liveReveals(viewId).some((one) => one.id === id);
}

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
    const fresh = hidden.map((id) => ({id, tool: inHand, held: holdersOf(id)}));
    sight.reveals = [...sight.reveals.filter(({id}) => !hidden.includes(id)), ...fresh];
  });
}

/** The same for objects that are gone to, worked with or just put on the map. @param {Ref[]} refs */
const revealRecords = (refs, viewId = layerView()) =>
  revealLayers([...new Set(refs.map(layerOfRef))], viewId, refs);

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
      if (!one.held.length) return [one];
      const held = one.held.map(follow).filter(Boolean);
      return held.length ? [{...one, held}] : [];
    });
  }
}

let lastReveals = '';
const revealsNow = () =>
  BOTH_VIEWS.map((viewId) =>
    layersOf(viewId)
      .filter(({id}) => isLayerRevealed(id, viewId))
      .map(({id}) => id)
      .join(),
  ).join(';');

const noteReveals = () => (lastReveals = revealsNow());

/** Called whenever the tool, the selection or the view may be another one. */
function followReveals() {
  if (active && revealsNow() !== lastReveals) layersChanged();
  dropStaleChange();
  followMarks3D();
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
  hidden.title = 'Скрытые слои этого вида';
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

function hiddenItems(viewId) {
  const hidden = hiddenLayers(viewId);
  return [
    ...hidden.map((layer) => ({
      label: `Показать «${layerName(layer, viewId)}»`,
      run: () => setLayerShown(layer.id, viewId, true),
    })),
    '',
    {
      label: 'Показать все',
      key: shownKey(COMMANDS.get('showAll')),
      run: () => showAllLayers(viewId),
    },
  ];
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
    const count = isOpen && !(viewId === 'scene' && WALK.isOn) ? hiddenLayers(viewId).length : 0;
    setHidden(hidden, !count);
    setText(hidden, `Скрыто · ${count}`);
    setHidden(alone, !isOpen || !isIsolated(viewId));
    if (isIsolated(viewId)) setText(alone.firstElementChild, isolationText(viewId));
  }
}
