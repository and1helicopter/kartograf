/* ================= Roads on the 2D map and in 3D: surface, shoulders, markings, bridges, crossings ================= */
const MARKED_PX = 7; // from this width the lanes are seen
const ROAD_EDGE = 'rgba(46,34,22,.8)';

/** Whether a road says more about itself than its width. */
const hasRoadLook = ({surface, shoulder, isMarked, spans, joins}) =>
  !!(surface || shoulder || isMarked || spans || joins);

function strokeRoad(line, width, colour, cap = 'round') {
  tracePoints(line, false);
  ctx.lineCap = cap;
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  ctx.stroke();
}
/** Lines between the lanes, metres from the middle. */
const laneLines = ({lanes = 1, width}) =>
  Array.from({length: lanes - 1}, (_, k) => width * ((k + 1) / lanes - 0.5));
/** A line beside another one. @param {number[][]} line @param {number} aside in the units of the line */
function besideLine(line, aside) {
  if (!aside) return line;
  return line.map(([x, y], k) => {
    const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / length) * aside, y + ((b[0] - a[0]) / length) * aside];
  });
}

function drawRoad(road, mpp) {
  if (!hasRoadLook(road)) {
    drawLine(road.pts, 'road', road.width / mpp);
    return;
  }
  const scale = cam.zoom / mpp;
  const width = Math.max(1.6, road.width * scale);
  const {line} = ROAD_SURFACES[road.surface] || ROAD_SURFACES.earth;
  ctx.save();
  ctx.lineJoin = 'round';
  for (const run of roadRuns(road)) {
    strokeRoad(run, width + 2.5, 'rgba(255,248,230,.85)');
    if (road.shoulder * scale > 0.8)
      strokeRoad(run, width + road.shoulder * 2 * scale, 'rgba(150,126,92,.9)');
    strokeRoad(run, width, line);
    if (width >= MARKED_PX) drawMarkings(road, run, mpp, scale);
  }
  for (const at of road.joins || []) {
    const [x, y] = toScreen(...at);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, width * 0.75), 0, Math.PI * 2);
    ctx.fillStyle = line;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = ROAD_EDGE;
    ctx.stroke();
  }
  ctx.restore();
}
function drawMarkings(road, run, mpp, scale) {
  if (!road.isMarked) return;
  ctx.setLineDash([3 * scale, 4 * scale]);
  for (const aside of laneLines(road))
    strokeRoad(besideLine(run, aside / mpp), Math.max(0.8, 0.2 * scale), '#f4efe2', 'butt');
  ctx.setLineDash([]);
}
/** Bridges lie over the water and over other roads; tunnels are dashes under the ground. */
function drawRoadSpans(mpp) {
  const scale = cam.zoom / mpp;
  ctx.save();
  ctx.lineJoin = 'round';
  for (const road of shownRecords('roads', 'map'))
    for (const {kind, pts} of road.spans || []) {
      const width = Math.max(2, road.width * scale);
      if (kind === 'tunnel') {
        ctx.setLineDash([6, 5]);
        strokeRoad(pts, Math.max(1.5, width * 0.5), ROAD_EDGE, 'butt');
        ctx.setLineDash([]);
        continue;
      }
      strokeRoad(pts, width + 4, '#4b3a2d', 'butt');
      strokeRoad(pts, width, (ROAD_SURFACES[road.surface] || ROAD_SURFACES.cobbles).line, 'butt');
      if (width >= MARKED_PX) drawMarkings(road, pts, mpp, scale);
    }
  ctx.restore();
}

/* ---------- 3D ---------- */

/** The ribbons of a piece of road, from the lowest. */
function roadRibbons({look, width}) {
  const surface = ROAD_SURFACES[look.surface] || ROAD_SURFACES.earth;
  const main = {
    ...{width, lift: ROAD_LIFT_M + (look.surface ? 0.02 : 0)},
    ...{kind: SKIN[surface.skin], colour: linearRgb(surface.rgb)},
  };
  const ribbons = [main];
  if (look.shoulder)
    ribbons.unshift({
      ...{width: width + look.shoulder * 2, lift: ROAD_LIFT_M - 0.03},
      ...{kind: SKIN.earth, colour: linearRgb('#7d6b50')},
    });
  if (look.isMarked)
    for (const aside of laneLines({...look, width}))
      ribbons.push({
        ...{width: 0.34, lift: main.lift + 0.03, aside},
        ...{kind: SKIN.plain, colour: linearRgb('#e9e4d6')},
      });
  return ribbons;
}
/** Lays one piece. @param {{line: number[][], width: number, look: object, bridge: ?object}} piece in metres */
function addRoadPiece(sketch, piece, step) {
  if (piece.bridge) {
    addBridges(sketch, [{...piece.bridge, width: piece.width}]);
    return;
  }
  for (const {aside = 0, ...look} of roadRibbons(piece))
    addRibbon(sketch, besideLine(piece.line, aside), {...look, step});
}
/** The pieces of a road for `cutRoads3D`. @param {boolean} hasRibbon false: the ground is painted with the roads already */
function roadPieces(road, hasRibbon) {
  const {surface, shoulder, isMarked, lanes, width} = road;
  const look = {surface, shoulder, isMarked, lanes};
  const pieces = [];
  const inMetres = (pts) => pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]);
  for (const span of road.spans || [])
    if (span.kind === 'bridge')
      pieces.push({line: inMetres(span.pts), width, look, bridge: span, stamp: null, mesh: null});
  if (!hasRibbon) return pieces;
  for (const run of roadRuns(road)) {
    let line = [];
    let length = 0;
    const finish = () => {
      if (line.length > 1) pieces.push({line, width, look, stamp: null, mesh: null});
      line = line.slice(-1);
      length = 0;
    };
    for (const {at} of walkLine(inMetres(run), 24)) {
      if (line.length) length += Math.hypot(...minus2(at, line.at(-1)));
      line.push(at);
      if (length > ROAD_PIECE_M) finish();
    }
    finish();
  }
  return pieces;
}
