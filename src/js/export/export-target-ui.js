/* ================= Export target (dialog) ================= */
// The cards at the top of the export dialog. Choosing a target applies its preset once; what the user
// then changes by hand stays until the target is chosen again. The choice is kept in the world document.
const EXPORT_HIRES_OFF_HINT =
  'Тайлы высокого разрешения есть у Unity и универсального набора: для этого движка их нет.';
// the target whose preset the dialog controls show now
let exportTargetShown = EXPORT_TARGET_DEFAULT;

function fillExportTargets() {
  for (const target of Object.values(EXPORT_TARGETS)) {
    const card = document.createElement('label');
    card.className = 'opt target';
    card.innerHTML = '<input type="radio" name="exTarget"><b></b><span></span>';
    const radio = card.querySelector('input');
    radio.value = target.id;
    // a click on the chosen card applies its preset again; the arrow keys click too
    radio.onclick = () => setExportTarget(target.id);
    card.querySelector('b').textContent = target.name;
    card.querySelector('span').textContent = target.hint;
    $('exTargets').append(card);
  }
}
const exportTargetRadio = (id) => $('exTargets').querySelector(`[value="${id}"]`);

function currentExportTarget() {
  return normalizeExportTarget(docs.world && docs.world.exportTarget);
}

function exportTargetPlace() {
  return {isRegion: isRegion(), gridN: N};
}

// what the chosen target allows: the importer row, the hi-res box and the note
function syncExportTargetControls(id) {
  const preset = exportTargetPreset(id, exportTargetPlace());
  exportTargetRadio(preset.id).checked = true;
  $('exTargetNote').textContent = EXPORT_HIRES_OFF_HINT;
  $('exTargetNote').hidden = preset.hiRes !== 'disabled';
  $('exImporter').closest('.row').hidden = !preset.importer;
  $('exHi').disabled = preset.hiRes === 'disabled';
  if (preset.hiRes === 'disabled') $('exHi').checked = false;
  // the dialog sets the hi-res box on every opening; a target that offers it as an option keeps it off
  if (preset.hiRes === 'optional' && exHiUser === null) $('exHi').checked = false;
  hiResOptions();
  updateExportInfo();
  syncExportSummary();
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
  if (!mayEditProject(() => syncExportTargetControls(currentExportTarget()))) return;
  docs.world.exportTarget = normalizeExportTarget(id);
  applyExportTargetPreset(docs.world.exportTarget);
  scheduleSave();
}

// after the dialog set up its own controls: show the stored target, and apply its preset if the dialog
// still shows another one (a project with another target was opened since)
function openExport() {
  fillExportDialog();
  reviewWorld();
  const id = currentExportTarget();
  if (id === exportTargetShown) {
    if (isRegion())
      $('exRes').value = String(exportTargetPreset(id, exportTargetPlace()).resolution);
    syncExportTargetControls(id);
  } else {
    applyExportTargetPreset(id);
  }
  // the first question of the dialog is the target
  exportTargetRadio(id).focus();
}

fillExportTargets();
