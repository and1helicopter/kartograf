/* ================= What the tool does and what it has just done ================= */
// After a brush stroke a short note beside undo and redo names the edit and takes it back; there is one note at a time,
// and it stays clear of the stroke.
const NOTE_MS = 7000;
let noteTimer = 0,
  noteEntry = null; // the undo entry of the stroke the note is about

function hideStrokeNote() {
  clearTimeout(noteTimer);
  noteEntry = null;
  $('strokeNote').hidden = true;
}

/** The part of the screen a stroke covered, brush radius included; null in 3D, where there is no flat place. */
function strokeRect({bb, is3D}) {
  if (is3D) return null;
  const stage = $('stage').getBoundingClientRect();
  const [left, top] = toScreen(bb[0], bb[1]);
  const [right, bottom] = toScreen(bb[2] + 1, bb[3] + 1);
  return {
    left: stage.left + left,
    top: stage.top + top,
    right: stage.left + right,
    bottom: stage.top + bottom,
  };
}

/** @param {object} done the finished stroke: its undo entry, changed box and whether it was drawn in 3D */
function showStrokeNote(done) {
  const note = $('strokeNote');
  $('strokeText').textContent = `Правка: ${TOOLS.find((t) => t.id === tool).name}`;
  noteEntry = done.undoEntry;
  note.hidden = false;
  note.classList.remove('low');
  const place = note.getBoundingClientRect();
  const isCovered = [
    strokeRect(done),
    $('banner').hidden ? null : $('banner').getBoundingClientRect(),
  ]
    .filter(Boolean)
    .some(
      (r) =>
        r.left < place.right &&
        r.right > place.left &&
        r.top < place.bottom &&
        r.bottom > place.top,
    );
  note.classList.toggle('low', isCovered);
  clearTimeout(noteTimer);
  noteTimer = setTimeout(hideStrokeNote, NOTE_MS);
}

$('strokeUndo').onclick = () => {
  const isLastEdit = noteEntry && undoStack.at(-1) === noteEntry;
  hideStrokeNote();
  if (isLastEdit) undo();
};
