/* ================= Layers: what the open workspace shows, by the reason to look at it ================= */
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
  for (const row of $('mapOpts').querySelectorAll('[data-for]'))
    row.hidden = !row.dataset.for.split(' ').includes(space) || !!isMissing[row.id];
  $('layersToggle').hidden = space === 'caves';
  $('layersName').textContent = space === 'atlas' ? 'Вид схемы' : 'Слои';
  $('viewModes').hidden = space !== 'map';
  $('hiddenNote').hidden = showStruct || space !== 'map';
  const isOn = (id) => $(id).checked;
  const analysis = {map: ['ctOn', 'gridOn', 'flatOn', 'wetOn'], scene: ['v3Grid']}[space] || [];
  const count = analysis.filter(isOn).length;
  $('layersCount').hidden = !count;
  $('layersCount').textContent = count;
}
$('mapOpts').addEventListener('change', syncLayers);
bindPopover($('layersToggle'), $('mapOpts'), () => {
  if (!isStudio()) openInspector(false);
  return {};
});
bindPopover($('placesBtn'), $('places'));
$('gridSettings').onclick = () => {
  closePopover(true);
  openSettings('setGrid');
};
$('newRegionBtn').onclick = () => {
  closePopover();
  if (isRegion()) activate(docs.world);
  switchSpace('map');
  setTool('region');
};
$('propOpen').onclick = () => {
  setTab('struct');
  openInspector(true, {isFocused: true});
};
