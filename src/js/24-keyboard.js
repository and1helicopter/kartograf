/* ================= Keyboard ================= */
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (e.key === 'F1') { e.preventDefault(); openGuide(); return; }
  if (!$('newModal').hidden || !$('exportModal').hidden || !$('regionModal').hidden || !$('setModal').hidden || !$('guideModal').hidden) { if (e.key === 'Escape') closeModals(); return; }
  if (view === '3d') return;
  if (inSketch()) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); skUndoStep(e.shiftKey ? 1 : -1); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); skUndoStep(1); return; }
    if (e.key === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
    if (e.key === 'Escape') { skStroke = null; skSel = -1; renderToolBody(); needsDraw = true; return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && skSel >= 0) { skPush(); sketch.marks.splice(skSel, 1); skSel = -1; skChanged(); renderToolBody(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const st = availTools().find(x => x.key.toLowerCase() === e.key.toLowerCase()); if (st) setTool(st.id); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (e.key === 'Enter') { finishDraft(); return; }
  if (e.key === 'Escape') { draft = null; regionDrag = null; needsDraw = true; return; }
  if (e.key === '[') { brush.size = clamp(brush.size - 4, 2, 220); renderToolBody(); needsDraw = true; return; }
  if (e.key === ']') { brush.size = clamp(brush.size + 4, 2, 220); renderToolBody(); needsDraw = true; return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && tool === 'poi' && selectedPoi >= 0) { pushUndo(); pois.splice(selectedPoi, 1); selectedPoi = -1; renderToolBody(); needsDraw = true; scheduleSave(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // tools of the other tab switch the tab too, so every shortcut keeps working
  const t = availTools().find(x => x.key.toLowerCase() === e.key.toLowerCase()) || TOOLS.find(x => x.tab !== 'sketch' && x.key.toLowerCase() === e.key.toLowerCase()); if (t) setTool(t.id);
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; cv.style.cursor = tool === 'hand' ? 'grab' : 'crosshair'; } });

