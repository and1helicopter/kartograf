/* ================= Export: which groves go plant by plant ================= */
// A grove with rules or edits goes to Unity with every plant of it in `plants.bin`. That costs time here and memory there, so
// there is a limit, and it is checked from areas and densities before anything grows. Both the window and the export ask here.

const MOST_GROWN_PLANTS = 300000; // of the generator in one package
const MOST_PLANT_RECORDS = 500000; // in the file; the importer refuses a longer one (MaxCount of KPlantsFile)
const MOST_GROWN_PLOTS = 20000; // squares of PLOT_M to go through, a few milliseconds each
const MOST_TREES_PER_HA = 1600; // what four candidates in a cell of the generator can give
const MOST_SHRUBS_PER_HA = 1e4 / SHRUB_CELL_M ** 2;
const CLUMP_SURPLUS = 0.35; // tight groups give more plants than the density says

/** Plants of a grove that a person has put by hand. @returns {GrovePlant[]} */
const handPlants = (zone) => (groveOf(zone)?.edits.added || []).filter(({kind}) => kind !== 'fill');

/** @param {number} mpp metres in a cell @returns {{plants: number, plots: number}} what the generator has to do, rather too much */
function growthCost(zone, mpp) {
  const {rules} = groveOf(zone);
  const metres = zone.pts.map((place) => place.map((v) => v * mpp));
  const area = Math.abs(signedArea(metres)) / 2;
  const around = metres.reduce((sum, p, k) => {
    const next = metres[(k + 1) % metres.length];
    return sum + Math.hypot(next[0] - p[0], next[1] - p[1]);
  }, 0);
  const perHa =
    Math.min(zone.perHa, MOST_TREES_PER_HA) +
    Math.min((zone.bush || 0) * SHRUBS_PER_HA, MOST_SHRUBS_PER_HA);
  return {
    plants: (area / 1e4) * perHa * (1 + CLUMP_SURPLUS * (rules.clump || 0)),
    plots: area / PLOT_M ** 2 + (2 * around) / PLOT_M + 1,
  };
}

/**
 * Groves with edits come first, then those with rules alone, the small ones before the large ones. A grove goes whole or not.
 * @param {object[]} groves vegetation zones as the package has them @param {number} mpp metres in a cell of their map
 * @returns {{own: object[], exact: Set<object>, mostGrown: number}} own: all groves with rules or edits, in that order
 */
function grovePlan(groves, mpp) {
  const wanted = groves
    .filter((zone) => groveOf(zone))
    .map((zone) => ({zone, isEdited: groveEditCount(zone) > 0, ...growthCost(zone, mpp)}))
    .sort((a, b) => b.isEdited - a.isEdited || a.plants - b.plants);
  const byHand = wanted.reduce((sum, {zone}) => sum + handPlants(zone).length, 0);
  const mostGrown = Math.max(0, Math.min(MOST_GROWN_PLANTS, MOST_PLANT_RECORDS - byHand));
  const exact = new Set();
  let [plantsLeft, plotsLeft] = [mostGrown, MOST_GROWN_PLOTS];
  for (const {zone, plants, plots: toVisit} of wanted) {
    if (plants > plantsLeft || toVisit > plotsLeft) continue;
    exact.add(zone);
    plantsLeft -= plants;
    plotsLeft -= toVisit;
  }
  return {own: wanted.map(({zone}) => zone), exact, mostGrown};
}
/** Groves of a list that keep their density alone. @param {{N: number, km: number}} doc their map */
function densityGroves(groves, doc) {
  const mpp = doc === active ? mppNow() : (doc.km * 1000) / doc.N;
  const {own, exact} = grovePlan(groves, mpp);
  return own.filter((zone) => !exact.has(zone));
}
