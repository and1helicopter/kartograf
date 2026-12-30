/* ================= Layers and generator proposals: what the open view shows ================= */
let areProposalsOpen = false; // asked for while «Выбор» is in hand; the tools of structures show them anyway

/** Rows of other workspaces, and of things the map does not have, are out of the way. */
function syncLayers() {
  if (!active) return; // the page is still starting
  const hasSketch = !!(sketch?.land.length || sketch?.lines.length || sketch?.marks.length);
  const isMissing = {
    skOverlayRow: !hasSketch,
    overlayRow: !active.atlas?.marks.length,
    pathsRow: !active.caves?.length,
    xrayRow: !active.caves?.length,
    ctRow: !$('ctOn').checked,
  };
  // beside each other both views have their layers here
  const shown = isPairShown() ? ['map', 'scene'] : [space];
  for (const row of $('mapOpts').querySelectorAll('[data-for]')) {
    const isForShown = row.dataset.for.split(' ').some((id) => shown.includes(id));
    row.hidden = !isForShown || !!isMissing[row.id];
  }
  $('hiddenNote').hidden = showStruct || !isHome() || !isFlatShown();
}
$('mapOpts').addEventListener('change', syncLayers);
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
