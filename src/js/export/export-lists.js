/* ================= Export: which objects and regions go into the files of the game ================= */
// «Не выгружать» of an object or of a folder around it leaves the record out of every list, mask and count at once, so the
// numbers in the masks go on meaning places in the lists of world.json. What is only hidden in the editor is exported.
// The heights stay as they are: the ground was shaped when the object was made. The project file in the archive is the
// editor's own and keeps everything.

/**
 * The lists of the open document without the excluded objects and with the corrections that are made only for the export.
 * Every exporter takes its records from here, so a correction reaches all files and never the map.
 * @returns {Record<string, object[]>}
 */
const exportedLists = () =>
  Object.fromEntries(
    Object.entries(objectLists()).map(([list, records]) => [
      list,
      withExportFixes(
        list,
        records.filter((record) => !hasRecordFlag(record, 'isExcluded')),
      ),
    ]),
  );
/** The lists of an open region with its rules for the edge; those of the world as they are. */
function packageLists() {
  const lists = exportedLists();
  return docs.regions.includes(active) ? listsAtBorder(lists, frameBorder(), exportDraft()) : lists;
}
const exportedRegions = () => docs.regions.filter(({isExcluded}) => !isExcluded);

/** @returns {{objects: number, regions: number}} what the open document leaves out */
function countExcluded() {
  const objects = Object.values(objectLists())
    .flat()
    .filter((record) => hasRecordFlag(record, 'isExcluded')).length;
  return {objects, regions: isRegion() ? 0 : docs.regions.length - exportedRegions().length};
}

/** Whether a list holds exactly the lakes of the open map: then its water is known already. */
const areAllLakes = (list) =>
  list.length === lakes.length && list.every((lake, k) => lake === lakes[k]);
/** @type {WeakMap<object[], ?Float32Array>} an exported list of lakes → its water */
const exportedWater = new WeakMap();
/**
 * Water of the exported lakes alone, made once for a list, so masks, waterfalls and models of one export agree.
 * @param {object[]} list the lakes of `exportedLists`
 * @returns {?Float32Array} null: no lakes
 */
function exportedLakeLevels(list) {
  if (areAllLakes(list)) return lakeLvl;
  if (!exportedWater.has(list)) exportedWater.set(list, list.length ? lakeLevels(list) : null);
  return exportedWater.get(list);
}

/** The number of the biome at a cell as the files give it: a lake that is left out is dry ground. @param {object[]} list */
function exportedBiomes(list) {
  if (areAllLakes(list)) return resolvedBiome;
  const levels = exportedLakeLevels(list);
  return (i) => (levels && levels[i] > elev[i] ? 0 : groundBiome(i));
}

/** The stretches of the roads that lie on the ground: nothing is painted below a bridge or over a tunnel. */
const groundRoads = (list) =>
  list.flatMap((road) => roadRuns(road).map((pts) => (pts === road.pts ? road : {...road, pts})));

/**
 * Groves as the game can have them: a clearing is a zone of its own right after its grove, without trees and bushes and
 * with the grass of the grove. A later zone covers an earlier one, in the mask as in the importer.
 * @param {object[]} groves
 */
const grovesWithClearings = (groves) =>
  groves.flatMap((zone) => {
    const plan = groveOf(zone);
    const rings = plan ? [...plan.edits.glades, ...(plan.rules.exclude || [])] : [];
    const glade = ({name: of}) => `${of || tr('Роща')} — ${tr('поляна')}`;
    return [
      zone,
      ...rings.map((pts) => ({
        ...{name: glade(zone), pts, perHa: 0, share: [0, 0, 0, 0], grass: zone.grass, bush: 0},
      })),
    ];
  });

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
