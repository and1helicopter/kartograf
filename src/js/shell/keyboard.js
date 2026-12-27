/* ================= Keyboard ================= */
// The letter of the pressed key. A Latin layout gives it as typed; on any other layout (Russian, Greek…) the
// physical key is taken instead, so the shortcuts work without switching the layout.
function keyLetter(e){ const k = e.key || ''; if (/^[a-z]$/i.test(k)) return k.toLowerCase(); const m = /^Key([A-Z])$/.exec(e.code || ''); return m ? m[1].toLowerCase() : k.toLowerCase(); }
function keyBracket(e){ if (e.key === '[' || e.key === ']') return e.key; if (/^[a-z]$/i.test(e.key || '')) return ''; return e.code === 'BracketLeft' ? '[' : e.code === 'BracketRight' ? ']' : ''; }
window.addEventListener('keydown', (e) => {
  const key = keyLetter(e), cmd = e.ctrlKey || e.metaKey;
  if (cmd && !e.altKey && !e.shiftKey && key === 's') { e.preventDefault(); if (!e.repeat) saveProject(); return; }
  // Esc closes a dialog even when the focus sits in one of its fields
  if (e.key === 'Escape' && document.querySelector('.modal:not([hidden])')) { closeModals(); return; }
  const tag = (e.target.tagName || '').toLowerCase();
  // typing into a field is left alone; a slider or a checkbox that merely holds the focus keeps only its own keys
  // (arrows, Space), so a shortcut pressed right after moving a slider still works
  const control = tag === 'input' && ['checkbox', 'radio', 'range'].includes(e.target.type);
  if (tag === 'select' || tag === 'textarea' || (tag === 'input' && !control)) return;
  if (control && (e.key === ' ' || /^(Arrow|Home|End|Page)/.test(e.key))) return;
  if (e.key === 'F1') { e.preventDefault(); openGuide(); return; }
  if (document.querySelector('.modal:not([hidden])')) { if (e.key === 'Escape') closeModals(); return; }
  if(e.key==='Enter'&&e.target.tagName==='BUTTON'&&!draft&&space!=='caves'&&space!=='atlas')return;
  if(!cmd&&!e.altKey&&!e.shiftKey&&/^[1-5]$/.test(key)){switchSpace(Object.keys(spaces)[+key-1]);return;}
  if (mapGridKey(e)) return;
  // the key right of the full stop, whatever the layout types with it
  if (!cmd && !e.altKey && !e.shiftKey && (e.code === 'Slash' || e.key === '/') && hasTools()) {
    e.preventDefault();
    openToolList();
    return;
  }
  if(layerKey(e,key,cmd))return;
  if (view === '3d' && !v3.edit && !cmd) return; // in 3D editing the tool keys work, the map keys wait
  if (!cmd && !e.altKey && view !== '3d') {
    const zk = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' ? 1.25 : e.key === '-' || e.code === 'NumpadSubtract' ? 0.8 : 0;
    if (zk) { centerZoom(zk); return; }
    if (e.key === '0' || e.code === 'Numpad0') { fit(); return; }
  }
  if (inSketch()) {
    if (cmd && key === 'z') { e.preventDefault(); skUndoStep(e.shiftKey ? 1 : -1); return; }
    if (cmd && key === 'y') { e.preventDefault(); skUndoStep(1); return; }
    if (e.key === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
    if (e.key === 'Escape') { skStroke = null; skSel = -1; renderToolBody(); needsDraw = true; return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && skSel >= 0) { skPush(); sketch.marks.splice(skSel, 1); skSel = -1; skChanged(); renderToolBody(); return; }
    if (cmd || e.altKey) return;
    const st = availTools().find(x => x.key.toLowerCase() === key); if (st) takeToolByKey(st.id); return;
  }
  if (cmd && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (cmd && key === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (e.key === 'Enter') { finishDraft(); return; }
  if (e.key === 'Escape') {
    const isDrawing = draft || regionDrag;
    draft = null;
    regionDrag = null;
    needsDraw = true;
    if (isDrawing || stroke) return;
    if (pickArmed) {
      pickArmed = false;
      renderToolBody();
      return;
    }
    if (tool === 'select') clearSelection();
    else setTool('select');
    return;
  }
  const br = cmd || e.altKey ? '' : keyBracket(e);
  if (br === '[') { brush.size = clamp(brush.size - 4, 2, 220); renderToolBody(); needsDraw = true; return; }
  if (br === ']') { brush.size = clamp(brush.size + 4, 2, 220); renderToolBody(); needsDraw = true; return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && (tool === 'poi' || tool === 'select' && !selectedTown()) && selectedPoi >= 0) { pushUndo(); pois.splice(selectedPoi, 1); selectedPoi = -1; renderToolBody(); needsDraw = true; scheduleSave(); return; }
  if (cmd || e.altKey) return;
  // tools of the other tab switch the tab too, so every shortcut keeps working
  const t = availTools().find(x => x.key.toLowerCase() === key) || TOOLS.find(x => x.tab !== 'sketch' && x.key.toLowerCase() === key); if (t) takeToolByKey(t.id);
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; cv.style.cursor = toolCursor(hover); } });

