/* ================= Placed objects: how they stand on the ground ================= */
// The numbers come from the heights of the map. The 3D view puts an object on the ground that it draws, with the same
// distance to it, so the panel and the picture agree although one of the grounds is finer.

const CONTACT_SLACK = 0.1; // metres that nobody sees
/** @typedef {(x: number, y: number) => number} GroundAt height in metres at a place in cells */

/** Heights of the map between its cells; the water carries whatever stands on it. @type {GroundAt} */
function mapGroundAt(x, y) {
  const [cx, cy] = [x, y].map((at) => clamp(at, 0, N - 1.001));
  const [i, j] = [Math.floor(cx), Math.floor(cy)];
  const at = (di, dj) => elev[Math.min(N - 1, j + dj) * N + Math.min(N - 1, i + di)];
  const top = lerp(at(0, 0), at(1, 0), cx - i);
  const bottom = lerp(at(0, 1), at(1, 1), cx - i);
  return Math.max(lerp(top, bottom, cy - j), seaLevel());
}

/** The places where the ground under an object is looked at: corners, middles of the sides and the middle. */
function contactPlaces(record) {
  const outline = placedOutline(record);
  const step = Math.max(1, Math.floor(outline.length / 12));
  const places = [[record.x, record.y]];
  outline.forEach((place, k) => {
    if (k % step) return;
    const next = outline[(k + step) % outline.length];
    places.push(place, [(place[0] + next[0]) / 2, (place[1] + next[1]) / 2]);
  });
  return places;
}

/** How the ground falls away from the middle of an object. @returns {number[]} metres for each metre to the east and south */
function groundTiltUnder(record, groundAt = mapGroundAt) {
  const [x0, z0, x1, z1] = shapeOfPlaced(record).box;
  const reach = Math.max(0.5, (Math.max(x1 - x0, z1 - z0) * record.scale) / 2);
  const cells = reach / mppNow();
  const {x, y} = record;
  return [
    (groundAt(x + cells, y) - groundAt(x - cells, y)) / (2 * reach),
    (groundAt(x, y + cells) - groundAt(x, y - cells)) / (2 * reach),
  ];
}
/** The lean of an object: none unless it follows the slope. */
const leanOf = (record, groundAt) =>
  record.axis === 'normal' ? groundTiltUnder(record, groundAt) : [0, 0];

/** The height that carries an object: an upright one stands on the highest ground under it. */
function supportUnder(record, groundAt = mapGroundAt) {
  if (record.axis === 'normal') return groundAt(record.x, record.y);
  return Math.max(...contactPlaces(record).map(([x, y]) => groundAt(x, y)));
}
/** Metres between an object and what would carry it; below zero it is in the ground. */
const liftOfPlaced = (record) =>
  record.isOnSurface ? record.lift : record.base - supportUnder(record);
const baseOfPlaced = (record) =>
  record.isOnSurface ? supportUnder(record) + record.lift : record.base;

/**
 * @typedef {object} ObjectContact
 * @property {number} gap metres of air under it that no foundation closes, 0 when there is none
 * @property {number} sunk metres by which the ground rises above its base
 * @property {boolean} isStanding
 * @property {boolean} hasFoundation its foundation goes down to the ground
 * @property {{place: number[], away: number}[]} points `away`: metres above the ground there
 * @property {string} text
 */
/** @param {PlacedObject} record @param {GroundAt} [groundAt] @returns {ObjectContact} */
function contactOf(record, groundAt = mapGroundAt) {
  const base = record.isOnSurface ? supportUnder(record, groundAt) + record.lift : record.base;
  const [east, south] = leanOf(record, groundAt);
  const mpp = mppNow();
  const points = contactPlaces(record).map(([x, y]) => {
    const bottom = base + ((x - record.x) * east + (y - record.y) * south) * mpp;
    return {place: [x, y], away: bottom - groundAt(x, y)};
  });
  const aways = points.map(({away}) => away);
  const [nearest, farthest] = [Math.min(...aways), Math.max(...aways)];
  const {foundation, height} = shapeOfPlaced(record);
  // a leaning stone never lies close to uneven ground
  const slack = record.axis === 'normal' ? Math.max(CONTACT_SLACK, height * 0.08) : CONTACT_SLACK;
  const isTouching = nearest <= slack;
  const hasFoundation = isTouching && foundation > 0;
  const reach = hasFoundation ? foundation * record.scale : slack;
  const gap = isTouching ? (farthest > Math.max(reach, slack) ? farthest - reach : 0) : nearest;
  const sunk = nearest < -slack ? -nearest : 0;
  const parts = [
    gap > 0 && `Зазор ${metresText(gap)}`,
    sunk > 0 && `Заглублён на ${metresText(sunk)}`,
  ].filter(Boolean);
  return {
    ...{gap, sunk, isStanding: !parts.length, hasFoundation, points},
    text: parts.length ? parts.map(tr).join(' · ') : tr('Стоит на земле'),
  };
}
const metresText = (metres) => {
  const digits = Math.abs(metres) < 100 ? 1 : 0;
  return lang() === 'en'
    ? `${metres.toFixed(digits)} m`
    : `${metres.toFixed(digits).replace('.', ',')} м`;
};

/* ---------- changing the height ---------- */

const roundMetres = (metres) => +metres.toFixed(3);

/** «На землю»: once, whatever the object does later. */
function putOnGround(record) {
  if (record.isOnSurface) record.lift = 0;
  else record.base = roundMetres(supportUnder(record));
}
/** «По поверхности» on or off; the object stays where it is. */
function setOnSurface(record, isOnSurface) {
  if (record.isOnSurface === isOnSurface) return;
  if (isOnSurface) {
    record.lift = roundMetres(liftOfPlaced(record));
    delete record.base;
  } else record.base = roundMetres(baseOfPlaced(record));
  record.isOnSurface = isOnSurface;
  if (!isOnSurface) record.lift = 0;
}
/** @param {number} lift metres above what would carry it */
function setLift(record, lift) {
  if (record.isOnSurface) record.lift = roundMetres(lift);
  else record.base = roundMetres(supportUnder(record) + lift);
}
