/* ================= What each map remembers while another one is open: cameras, tools, selections, the way back ================= */
// In memory only and for each view apart. The presentation (2D, 3D, both), the locks of the views and the settings of the
// tools belong to the person and go along. Started lines wait in their own map already, see drafts.js.
const MAX_VISITED = 20;

/** @type {WeakMap<object, {views: Record<string, object>, cameras: Record<string, CameraPose>}>} by document */
const mapMemories = new WeakMap();
/** @type {object[]} the maps that were open before, the last one at the end */
let visitedMaps = [];
let isGoingBack = false;

/** Called while a map is still open, after its line in hand has been put aside. */
function rememberMap(doc) {
  const views = {};
  for (const id of BOTH_VIEWS) {
    const state = viewState(id);
    if (state) views[id] = {...state, draft: null, regionDrag: null};
  }
  mapMemories.set(doc, {views, cameras: takeCameras()});
}

/** The state of a view with what is still on the map; the settings of the tools stay as they are now. */
function rememberedView(state) {
  const isThere = ({list, record}) => objectLists()[list].includes(record);
  const {main, rest} = state.picks;
  const isWorldTool = TOOLS.find(({id}) => id === state.tool)?.worldOnly;
  return {
    ...state,
    brush: {...brush},
    tool: isWorldTool && isRegion() ? 'select' : state.tool,
    poi: pois.includes(state.poi) ? state.poi : null,
    town: towns.includes(state.town) ? state.town : null,
    subject: null,
    picks: main && isThere(main) ? {main, rest: rest.filter(isThere)} : {main: null, rest: []},
  };
}

/** Called when a map has taken the place of another one, with everything about it reset. */
function recallMap(doc) {
  const memory = mapMemories.get(doc);
  if (!memory || !isHome()) return;
  for (const [id, state] of Object.entries(memory.views)) {
    if (id === space) applyView(rememberedView(state));
    else parkedViews[id] = rememberedView(state);
  }
  noteRecentRef(mainRef());
}
/** The cameras go back when the panes and the ground of the 3D view are ready. */
function recallCameras(doc) {
  const memory = mapMemories.get(doc);
  if (memory) awaitedCameras = {doc, poses: {...memory.cameras}};
}

/* ---------- the way back ---------- */

function noteMapLeft(doc) {
  if (!isGoingBack) visitedMaps = [...visitedMaps, doc].slice(-MAX_VISITED);
}
/** @returns {?object} the map to go back to: one that has been deleted meanwhile is left out */
const previousMap = () => visitedMaps.filter((doc) => doc !== active && isDocOpen(doc)).at(-1);

function goBackToMap() {
  const doc = previousMap();
  if (!doc) return;
  isGoingBack = true;
  try {
    openDoc(doc);
  } finally {
    isGoingBack = false;
  }
  if (active === doc) visitedMaps = visitedMaps.slice(0, visitedMaps.lastIndexOf(doc));
}

/** A new, replaced or remade document: nothing of the old state fits it. */
function forgetMap(doc) {
  mapMemories.delete(doc);
  visitedMaps = [];
}
