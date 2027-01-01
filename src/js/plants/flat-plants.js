/* ================= Single plants on the 2D map ================= */
// The same generator as in 3D fills the plots that the map shows at a close zoom, from the heights of the map.

const FLAT_PLANTS_PX = 1.1; // pixels in a metre from which single plants are drawn
const MOST_FLAT_PLOTS = 60;
const MOST_PLOTS_KEPT = 200;
const PLOTS_A_FRAME = 2;
const flatPlots = {stamp: '', plots: new Map()};
const PLANT_COLOURS = ['#2f6b3c', '#4d8a3a', '#7d9a3c', '#8a9148', '#6f8f4a'];

/**
 * @typedef {object} GroveMember one plant or stone as the map shows it
 * @property {number} x @property {number} y in cells
 * @property {number} turn degrees @property {number} size @property {number|'fill'} kind
 * @property {number} reach of its crown, metres
 * @property {?object} zone
 * @property {string} [key] of the generator
 * @property {GrovePlant} [added]
 */

/** @returns {GroveMember[]} */
function makeFlatPlot(i, j) {
  const members = [];
  const note = ([x, , z, turn, size, kind], {zone = null, added, ...spot}) => {
    const species = Math.floor(kind / PLANT_VARIANTS);
    const [crown] = PLANT_KINDS[species]?.crown || [1];
    members.push({
      ...{x: toMapPx(x), y: toMapPx(z), turn: (turn * 180) / Math.PI, size, kind, zone, added},
      ...{reach: crown * size, key: added ? undefined : plantKey(spot)},
    });
  };
  for (const _ of growPlot({i, j, most: 1, heightAt: mapGroundAt, note}, []));
  return members;
}
/** The plots under a part of the map; null when they are too many. @returns {?GroveMember[]} */
function flatPlants([x0, y0, x1, y1], most = PLOTS_A_FRAME) {
  const stamp = JSON.stringify([vegZones, vegBiome, editVer, builtStamp(), meta.km, N, active.id]);
  if (flatPlots.stamp !== stamp) {
    flatPlots.stamp = stamp;
    flatPlots.plots.clear();
    vegCache.clear();
    gatherObstacles();
  }
  const plot = (px) => Math.floor(fromMapPx(clamp(px, 0, N)) / PLOT_M);
  const [i0, j0, i1, j1] = [x0, y0, x1, y1].map(plot);
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > MOST_FLAT_PLOTS) return null;
  const found = [];
  let made = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = plotKey(i, j);
      if (!flatPlots.plots.has(key)) {
        if (made++ >= most) {
          needsDraw = true; // the rest comes in the next frames
          continue;
        }
        if (flatPlots.plots.size >= MOST_PLOTS_KEPT) flatPlots.plots.clear();
        flatPlots.plots.set(key, makeFlatPlot(i, j));
      }
      found.push(...flatPlots.plots.get(key));
    }
  return found;
}
/** What keeps plants away, as a text that changes with it. */
const builtStamp = () =>
  [
    roads.length,
    rivers.length,
    plots.length,
    towns.map(({buildings, streets}) => buildings.length + streets.length).join('.'),
    active.placed.map(({x, y, turn, scale}) => `${x},${y},${turn},${scale}`).join(';'),
  ].join('|');

/** @returns {number[]} the part of the map that the pane shows, in cells */
function shownMapBox() {
  const {clientWidth, clientHeight} = cv;
  return [...toMap(0, 0), ...toMap(clientWidth, clientHeight)].map((v) => clamp(v, 0, N));
}
const arePlantsDrawn = () => cam.zoom / mppNow() >= FLAT_PLANTS_PX;

function drawFlatPlants(mpp) {
  const perMetre = cam.zoom / mpp;
  for (const record of allFilled('map')) {
    const [x, y] = toScreen(record.x, record.y);
    if (x < -50 || y < -50 || x > cv.clientWidth + 50 || y > cv.clientHeight + 50) continue;
    if (shapeOfPlaced(record).box[2] * record.scale * perMetre * 2 < LEAST_PLACED_PX)
      drawPlacedDot(record);
    else drawPlacedPlan(record);
  }
  if (!vegZones.length || !arePlantsDrawn()) return;
  const box = shownMapBox();
  const isShown = recordSight('map');
  for (const {x, y, reach, kind, zone} of flatPlants(box) || []) {
    if (!zone || !isShown('vegZones', zone)) continue;
    if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
    const [sx, sy] = toScreen(x, y);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.4, reach * perMetre), 0, Math.PI * 2);
    ctx.fillStyle = PLANT_COLOURS[Math.floor(kind / PLANT_VARIANTS)];
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,20,.45)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

/** Every plant and stone of a zone near a place, the nearest first. @returns {GroveMember[]} */
function membersNear(zone, [x, y], metres) {
  const cells = metres / mppNow();
  const plants = flatPlants([x - cells, y - cells, x + cells, y + cells], 9) || [];
  const filled = filledRecords(zone).map(({x: atX, y: atY, turn, scale, spot, ...record}) => ({
    ...{x: atX, y: atY, turn, size: scale, kind: 'fill', zone, added: spot.added},
    ...{key: spot.added ? undefined : plantKey(spot), reach: reachOfFill(record, scale)},
  }));
  const away = (one) => Math.hypot(one.x - x, one.y - y) * mppNow();
  return [...plants.filter((one) => one.zone === zone), ...filled]
    .filter((one) => away(one) <= Math.max(one.reach, metres))
    .sort((a, b) => away(a) - away(b));
}
const reachOfFill = (record, scale) => {
  const [x0, z0, x1, z1] = shapeOfPlaced(record).box;
  return (Math.max(x1 - x0, z1 - z0) / 2) * scale;
};
