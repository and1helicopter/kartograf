/* ================= «Уровень моря» of the project: one number for the world and all its regions ================= */
// The heights, the records and the levels of the lakes stay as they are. What is measured from the sea follows it: the
// coast, the water, the climate by altitude and the heights «от моря». Like the width of the borders it makes no step of
// undo, so the dialog offers the level that was there before.

/** @type {{world: ?object, level: number}} the level before the last change */
let seaBefore = {world: null, level: 0};

/** @returns {?number} null for what is no level */
function readSeaLevel(raw) {
  return Number.isFinite(raw) ? clamp(raw, -H_MAX, H_MAX) : null;
}

function syncSeaUI() {
  $('seaLevel').value = seaLevel();
  const isOffered = seaBefore.world === docs.world && seaBefore.level !== seaLevel();
  setHidden($('seaBack'), !isOffered);
  setText($('seaBack'), `Вернуть ${seaBefore.level} м`);
}
/** @param {number} metres */
function setSeaLevel(metres) {
  const level = readSeaLevel(metres);
  if (level === null || level === seaLevel() || !mayEditProject(syncSeaUI)) {
    syncSeaUI();
    return;
  }
  const {world} = docs;
  seaBefore = {world, level: seaLevel()};
  if (level) world.seaLevel = level;
  else delete world.seaLevel;
  ctCache.clear();
  worldAround = {world: null, canvas: null};
  updHRange();
  markDirty(0, 0, N, N);
  syncSeaUI();
  renderToolBody();
  renderHeightCatalogue();
  if (isSceneShown()) build3D(true);
  scheduleSave();
  toast(`Уровень моря: ${level} м. Высоты и объекты не изменились`);
}
$('seaLevel').onchange = (e) => setSeaLevel(parseFloat(e.target.value));
$('seaBack').onclick = () => {
  setSeaLevel(seaBefore.level);
  $('seaLevel').focus();
};
