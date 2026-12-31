/* ================= Layers and generator proposals: what the open view shows ================= */
let areProposalsOpen = false; // asked for while «Выбор» is in hand; the tools of structures show them anyway

/** Things the open map does not have at all: their layers would stay empty whatever is done. */
function isLayerMissing(id) {
  const hasSketch = !!(sketch?.land.length || sketch?.lines.length || sketch?.marks.length);
  const isMissing = {
    skOverlay: !hasSketch,
    overlayOn: !active.atlas?.marks.length,
    pathsOn: !active.caves?.length,
    xray: !active.caves?.length,
    regionsOn: isRegion(),
  };
  return !!isMissing[id];
}

/** Brings the list, the parts of other workspaces and the notes over the views in line with the state. */
function syncLayers() {
  if (!active) return; // the page is still starting
  // beside each other both views have their layers here
  const shown = isPairShown() ? BOTH_VIEWS : [space];
  for (const row of $('mapOpts').querySelectorAll('[data-for]'))
    setHidden(row, !row.dataset.for.split(' ').some((id) => shown.includes(id)));
  syncLayerList();
  setHidden($('ctRow'), !shown.includes('map') || !isLayerShown('ctOn', 'map'));
  setHidden($('flatLeg'), !shown.includes('map') || !isLayerShown('flatOn', 'map'));
  syncLayerNotes();
  renderTree(); // its rows, its filter and its numbers say what is shown
}
$('gridSettings').onclick = () => openSettings('setGrid');
$('newRegionBtn').onclick = () => {
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  if (isRegion()) activate(docs.world);
  switchSpace('map');
  runCommand('region');
};

/** Shows the places the generator has marked for buildings, in «Свойства». */
function openProposals() {
  setTab('struct');
  areProposalsOpen = true;
  propsTab = 'tool';
  renderProps();
  openProps();
}
$('propOpen').onclick = () => runCommand('proposals');
