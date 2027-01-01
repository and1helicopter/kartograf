/* ================= Placed objects on the 2D map ================= */
const LEAST_PLACED_PX = 5; // a smaller object is a dot
const PLACED_NAME_PX = 26; // from this size the name is written

/** The bodies of an object as they are after its cuts. @param {'map'|'scene'} [where] @returns {ObjectBody[]} */
const bodiesOfPlaced = (record, where) => solidStateOf(record, where).bodies;
/** What these bodies depend on. */
const solidKeyOf = (record, where) => solidStateOf(record, where).key;

/** Whether a place in cells lies on an object, with a few pixels around a small one. */
function isPlacedAt(record, at) {
  const outline = placedOutline(record);
  if (pointInPoly(at[0], at[1], outline)) return true;
  const reach = LINE_REACH_PX / cam.zoom;
  if (Math.hypot(at[0] - record.x, at[1] - record.y) <= reach) return true;
  return false;
}

function tracePlacedRing(ring, toCells) {
  ring.forEach((point, k) => {
    const [x, y] = toScreen(...toCells(point));
    if (k) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
}
const colourOfBody = ({colour, model, look}) =>
  colour || (look === 'stone' && model === 'house' ? STONES[1] : MODELS[model].colour);

/** The plan of an object: its bodies from the lowest to the highest, the ridge of a roof as a line. */
function drawPlacedPlan(record) {
  const toCells = cellsOfObject(record);
  ctx.lineJoin = 'round';
  const bodies = bodiesOfPlaced(record).filter(({isSmall}) => !isSmall);
  for (const body of [...bodies].sort((a, b) => a.high - b.high)) {
    ctx.beginPath();
    tracePlacedRing(body.ring, toCells);
    for (const hole of body.holes || []) tracePlacedRing(hole, toCells);
    ctx.fillStyle = colourOfBody(body);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(38,26,18,.85)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    if (!body.roof) continue;
    const [a, b, c, d] = body.roof.ring;
    const middle = (p, q) => toScreen(...toCells([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]));
    ctx.beginPath();
    ctx.moveTo(...middle(a, d));
    ctx.lineTo(...middle(b, c));
    ctx.stroke();
  }
}
function drawPlacedDot(record) {
  const [x, y] = toScreen(record.x, record.y);
  ctx.beginPath();
  ctx.rect(x - 2.5, y - 2.5, 5, 5);
  ctx.fillStyle = colourOfBody(shapeOfPlaced(record).bodies[0] || {model: 'house'});
  ctx.fill();
  ctx.strokeStyle = 'rgba(38,26,18,.9)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** @param {number} mpp metres in a cell */
function drawPlaced(mpp) {
  const {clientWidth, clientHeight} = cv;
  const perMetre = cam.zoom / mpp;
  for (const record of shownRecords('placed', 'map')) {
    const tone = placedTone(record);
    if (tone === 'gone') continue;
    const [west, north, east, south] = shapeOfPlaced(record).box;
    const size = Math.max(east - west, south - north) * record.scale * perMetre;
    const [x, y] = toScreen(record.x, record.y);
    const reach = size + 20;
    if (x < -reach || y < -reach || x > clientWidth + reach || y > clientHeight + reach) continue;
    const {globalAlpha} = ctx;
    if (tone === 'pale') ctx.globalAlpha = globalAlpha * 0.25;
    if (size < LEAST_PLACED_PX) drawPlacedDot(record);
    else drawPlacedPlan(record);
    if (tone === 'kin') drawKinOutline(record, size);
    ctx.globalAlpha = globalAlpha;
    if (size >= PLACED_NAME_PX && isLayerShown('namesOn', 'map'))
      drawPlacedName(record, x, y, size);
  }
}
/** An object of the series in question; one with own values has a second line. */
function drawKinOutline(record, size) {
  const toCells = cellsOfObject(record);
  ctx.beginPath();
  if (size < 12) {
    const [x, y] = toScreen(record.x, record.y);
    ctx.arc(x, y, 7, 0, Math.PI * 2);
  } else tracePlacedRing(shapeOfPlaced(record).outline, toCells);
  ctx.strokeStyle = '#7b3fb0';
  ctx.lineWidth = record.overrides ? 6 : 3;
  ctx.stroke();
  if (!record.overrides) return;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();
}
function drawPlacedName({name}, x, y, size) {
  ctx.font = '600 11px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#2b2018';
  ctx.strokeText(name, x, y + size / 2 + 13);
  ctx.fillText(name, x, y + size / 2 + 13);
  ctx.textAlign = 'start';
}
