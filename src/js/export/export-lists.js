/* ================= Export: which objects and regions go into the files of the game ================= */
// «Не выгружать» of an object or of a folder around it leaves the record out of every list, mask and count at once, so the
// numbers in the masks go on meaning places in the lists of world.json. What is only hidden in the editor is exported.
// The heights stay as they are: the ground was shaped when the object was made. The project file in the archive is the
// editor's own and keeps everything.

/** @returns {Record<string, object[]>} the lists of the open document without the excluded objects */
const exportedLists = () =>
  Object.fromEntries(
    Object.entries(objectLists()).map(([list, records]) => [
      list,
      records.filter((record) => !hasRecordFlag(record, 'isExcluded')),
    ]),
  );
const exportedRegions = () => docs.regions.filter(({isExcluded}) => !isExcluded);

/** @returns {{objects: number, regions: number}} what the open document leaves out */
function countExcluded() {
  const objects = Object.values(objectLists())
    .flat()
    .filter((record) => hasRecordFlag(record, 'isExcluded')).length;
  return {objects, regions: isRegion() ? 0 : docs.regions.length - exportedRegions().length};
}

/** @type {WeakMap<object[], ?Float32Array>} an exported list of lakes → its water */
const exportedWater = new WeakMap();
/**
 * Water of the exported lakes alone, made once for a list, so masks, waterfalls and models of one export agree.
 * @param {object[]} list the lakes of `exportedLists`
 * @returns {?Float32Array} null: no lakes
 */
function exportedLakeLevels(list) {
  if (list.length === lakes.length) return lakeLvl;
  if (!exportedWater.has(list)) exportedWater.set(list, list.length ? lakeLevels(list) : null);
  return exportedWater.get(list);
}

/** The number of the biome at a cell as the files give it: a lake that is left out is dry ground. @param {object[]} list */
function exportedBiomes(list) {
  if (list.length === lakes.length) return resolvedBiome;
  const levels = exportedLakeLevels(list);
  return (i) => (levels && levels[i] > elev[i] ? 0 : groundBiome(i));
}

/** An outline with the holes in it as one path; it is filled by the even-odd rule. */
function traceArea(context, {pts, holes = []}, scale) {
  context.beginPath();
  for (const ring of [pts, ...holes]) {
    ring.forEach(([x, y], k) =>
      k ? context.lineTo(x * scale, y * scale) : context.moveTo(x * scale, y * scale),
    );
    context.closePath();
  }
}
