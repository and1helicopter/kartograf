/* ================= Export target (dialog) ================= */
// The selector at the top of the export dialog. Choosing a target applies its preset once; what the user
// then changes by hand stays until the target is chosen again. The choice is kept in the world document.
const EXPORT_HIRES_OFF_HINT =
  'Тайлы высокого разрешения есть у Unity и универсального набора: для этого движка их нет.';
const exportTargetSelect = $('exTarget');
// the target whose preset the dialog controls show now
let exportTargetShown = EXPORT_TARGET_DEFAULT;

function fillExportTargetSelect() {
  for (const target of Object.values(EXPORT_TARGETS)) {
    const option = document.createElement('option');
    option.value = target.id;
    option.textContent = target.name;
    exportTargetSelect.append(option);
  }
}

function currentExportTarget() {
  return normalizeExportTarget(docs.world && docs.world.exportTarget);
}

function exportTargetPlace() {
  return {isRegion: isRegion(), gridN: N};
}

// what the chosen target allows: the importer row, the hi-res box and the hint under the selector
function syncExportTargetControls(id) {
  const preset = exportTargetPreset(id, exportTargetPlace());
  exportTargetSelect.value = preset.id;
  $('exTargetHint').textContent = EXPORT_TARGETS[preset.id].hint;
  $('exTargetNote').textContent = EXPORT_HIRES_OFF_HINT;
  $('exTargetNote').hidden = preset.hiRes !== 'disabled';
  $('exImporter').closest('.row').hidden = !preset.importer;
  $('exHi').disabled = preset.hiRes === 'disabled';
  if (preset.hiRes === 'disabled') $('exHi').checked = false;
  // the dialog sets the hi-res box on every opening; a target that offers it as an option keeps it off
  if (preset.hiRes === 'optional' && exHiUser === null) $('exHi').checked = false;
  hiResOptions();
  updateExportInfo();
}

// the preset of a target: resolution, tiles and importer go to what the target uses
function applyExportTargetPreset(id) {
  const preset = exportTargetPreset(id, exportTargetPlace());
  $('exRes').value = String(preset.resolution);
  $('exImporter').checked = preset.importer;
  if (preset.hiRes === 'auto') {
    const byDefault = !isRegion() && N >= 512;
    $('exHi').checked = exHiUser === null ? byDefault : exHiUser;
  } else {
    $('exHi').checked = false;
  }
  exportTargetShown = preset.id;
  syncExportTargetControls(preset.id);
}

/** Sets the export target of the open project, applies its preset to the dialog and schedules the save. */
function setExportTarget(id) {
  docs.world.exportTarget = normalizeExportTarget(id);
  applyExportTargetPreset(docs.world.exportTarget);
  scheduleSave();
}

exportTargetSelect.onchange = () => setExportTarget(exportTargetSelect.value);

// after the dialog set up its own controls: show the stored target, and apply its preset if the dialog
// still shows another one (a project with another target was opened since)
const openExportDialog = $('exportBtn').onclick;
$('exportBtn').onclick = () => {
  openExportDialog();
  reviewWorld();
  // the dialog opens on its primary button at the bottom: bring the target, its first question, into view
  exportTargetSelect.focus();
  const id = currentExportTarget();
  if (id === exportTargetShown) {
    if (isRegion())
      $('exRes').value = String(exportTargetPreset(id, exportTargetPlace()).resolution);
    syncExportTargetControls(id);
  } else {
    applyExportTargetPreset(id);
  }
};

fillExportTargetSelect();
