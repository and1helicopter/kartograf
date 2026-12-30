/* ================= Pane layout: how the two views of «Рядом» stand, remembered in the browser ================= */
const PANES_KEY = 'kartograf.panes';
const PANE_SPLITS = ['columns', 'rows'];
const COLUMN_MIN = 360; // px, less room than two of these turns columns into rows
const FLOAT_MIN = {width: 240, height: 170};
const SHARE_LIMITS = [0.2, 0.8]; // of the first view

function readPaneOptions(raw) {
  const {split, share, isSwapped, floating, float, isCrossEdit, isOpen} = asObject(raw);
  const {x, y, width, height} = asObject(float);
  return {
    split: pickOne(split, PANE_SPLITS, 'columns'),
    share: Number.isFinite(share) ? clamp(share, ...SHARE_LIMITS) : 0.5,
    isSwapped: pickFlag(isSwapped, false),
    floating: pickOne(floating, ['', 'map', 'scene'], ''),
    // null: not moved by hand yet, the lower left corner
    float: {
      x: pickPlace(x, null),
      y: pickPlace(y, null),
      width: Math.max(FLOAT_MIN.width, pickPlace(width, 400)),
      height: Math.max(FLOAT_MIN.height, pickPlace(height, 280)),
    },
    isCrossEdit: pickFlag(isCrossEdit, false),
    isOpen: pickFlag(isOpen, false),
  };
}

function loadPaneOptions() {
  try {
    return readPaneOptions(JSON.parse(storedText(PANES_KEY)));
  } catch {
    return readPaneOptions(null); // broken text: the standard arrangement
  }
}
const paneOptions = loadPaneOptions();

function savePaneOptions() {
  try {
    localStorage.setItem(PANES_KEY, JSON.stringify(paneOptions));
  } catch {
    // storage is optional: the arrangement then lasts until the page closes
  }
}
