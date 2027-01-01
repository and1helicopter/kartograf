/* ================= Names and signs of the 2D map and of its pictures ================= */
// Signs are drawn first, then all names together: only then can they be kept apart whatever kind of object they belong to.

/** The last layout of the open map, for the panel and for the handles of a name. */
let flatNames = {placed: [], left: 0, crossed: 0};

const mapWidthPx = () => ctx.canvas.clientWidth || ctx.canvas.width / pictureScale;
const mapHeightPx = () => ctx.canvas.clientHeight || ctx.canvas.height / pictureScale;
const isNearMap = ([x, y], reach = 200) =>
  x > -reach && y > -reach && x < mapWidthPx() + reach && y < mapHeightPx() + reach;

/** Names of the less important places come with the scale. @param {NameLook} look */
function isInNameScale({zoom: [from, to], rank}, tier) {
  const percent = cam.zoom * 100;
  if (to && percent > to) return false;
  return from ? percent >= from : cam.zoom * N > TIER_ZOOM[Math.round(clamp(rank || tier, 1, 3))];
}

/* ---------- signs ---------- */

/** Objects with a sign on the 2D map now. @returns {{ref: Ref, at: number[], sign: string, look: SignLook, rank: number}[]} */
function flatSigns() {
  const isInSight = recordSight('map');
  const marked = new Set(selectedRefs().map(({record}) => record));
  const signs = [];
  const add = (list, record) => {
    const {id, from} = signOfRecord(list, record, 'map');
    const sign = id || (from === 'type' ? signOfSmallTown(list, record) : '');
    if (!sign) return;
    const at = toScreen(...placeOfRecord(list, record));
    if (!isNearMap(at)) return;
    const ref = {list, record};
    const isMarked = marked.has(record) || record === pois[selectedPoi];
    signs.push({ref, at, sign, look: signLook(ref), rank: rankOfName(list, record), isMarked});
  };
  for (const record of pois)
    if (isInSight('pois', record) && !isSignInPlan(record)) add('pois', record);
  for (const list of NAMED_LISTS)
    if (list !== 'pois') for (const record of shownRecords(list, 'map')) add(list, record);
  return signs;
}
const isTownUnmarked = ({outline}) =>
  !pois.some((p) => townMarker(p) && pointInPoly(p.x, p.y, outline));
const isSmallTown = (town) =>
  !!town.outline && townBounds(town.outline).span * cam.zoom < TOWN_SIGN_PX && isTownUnmarked(town);
/** A settlement without a marker of its own becomes one while it is small. */
const signOfSmallTown = (list, record) =>
  list === 'towns' && isSmallTown(record)
    ? `${PLACE_SIGN}${record.options.layout === 'village' ? 'village' : 'city'}`
    : '';
/** A settlement that is big enough on the screen needs no sign of itself. */
const isSignInPlan = (place) =>
  tool !== 'poi' &&
  townMarker(place) &&
  shownRecords('towns', 'map').some(
    ({outline}) =>
      outline && townBounds(outline).span * cam.zoom > 80 && pointInPoly(place.x, place.y, outline),
  );

const DENSE_PX = 24;
/**
 * What becomes of signs that stand too near to each other. The records stay as they are.
 * @returns {{signs: object[], groups: {at: number[], count: number}[]}}
 */
function thinSigns(signs, dense) {
  if (dense === 'all') return {signs, groups: []};
  const kept = [];
  for (const sign of [...signs].sort((a, b) => b.isMarked - a.isMarked || a.rank - b.rank)) {
    const host =
      !sign.isMarked &&
      kept.find(({at}) => Math.hypot(at[0] - sign.at[0], at[1] - sign.at[1]) < DENSE_PX);
    if (host) host.others.push(sign);
    else kept.push({...sign, others: []});
  }
  if (dense === 'hide') return {signs: kept, groups: []};
  const isGroup = ({others, isMarked}) => others.length > 0 && !isMarked;
  return {
    signs: kept.filter((sign) => !isGroup(sign)),
    groups: kept.filter(isGroup).map(({at, others}) => ({at, count: others.length + 1})),
  };
}
function drawSignGroup({at: [x, y], count}) {
  const {plateColour, ink, plate} = signLook(null);
  const isPlain = !PLATE_SHAPES[plate];
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.fillStyle = isPlain ? '#fffaf0' : plateColour;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = `700 13px ${NARROW_FACE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(count), x, y + 1);
}

/* ---------- names ---------- */

const NAME_RANKS = {
  towns: 1,
  zones: 1.3,
  lakes: 2,
  vegZones: 2.5,
  rivers: 2.5,
  plots: 3,
  placed: 3,
  biomes: 3.5,
};
const rankOfName = (list, record) =>
  list === 'pois' ? (record.type === 'label' ? 1.5 : POI_TIER[record.type] || 3) : NAME_RANKS[list];

/** @returns {{kind: string, own?: object}} how names of these objects are written, see NAME_KINDS */
function nameKindOf(list, record) {
  if (list === 'zones') return {kind: 'area', own: {colour: zoneLook(record).color}};
  if (list === 'vegZones') return {kind: 'area', own: {colour: VEG_TYPE.color}};
  if (list === 'lakes' || list === 'rivers') return {kind: 'water'};
  if (list === 'biomes') return {kind: 'biome'};
  if (list === 'plots') return {kind: 'plot'};
  if (list === 'placed') return {kind: 'object'};
  if (record.type === 'label') return {kind: 'text', own: {size: clamp(12 + cam.zoom * 3, 13, 22)}};
  return {kind: 'place', own: {size: cam.zoom * N < 500 ? 11 : 15}};
}

/**
 * @param {string} list @param {object} record
 * @param {{isMarked: boolean, sign?: object, width?: number, line?: number[][], aside?: number}} place `width` px that the
 *   name has to fit into, `line` in px to write along
 * @returns {?NameItem}
 */
function flatNameItem(list, record, {isMarked, sign, width = Infinity, line, aside = 0}) {
  const text = writtenName(list, record);
  if (!text) return null;
  const ref = {list, record};
  const {kind, own} = nameKindOf(list, record);
  const look = nameLook(ref, kind, own);
  const {naming = {}} = record;
  if (!isMarked && kind === 'place' && !isInNameScale(look, rankOfName(list, record))) return null;
  if (
    !isMarked &&
    (look.zoom[0] > cam.zoom * 100 || (look.zoom[1] && look.zoom[1] < cam.zoom * 100))
  )
    return null;
  let lines = linesOfName(look.isShort && naming.short ? naming.short : text, look);
  const room = width - (kind === 'area' ? 16 : 10);
  if (!look.isShort && naming.short && sizeOfName(ctx, lines, look).width > room)
    lines = linesOfName(naming.short, look);
  if (!naming.pin && sizeOfName(ctx, lines, look).width > room) return null;
  const anchor = toScreen(...placeOfRecord(list, record));
  const item = {
    ...{ref, look, lines, anchor, isMarked, isPinned: !!naming.pin || !!naming.side},
    rank: look.rank || rankOfName(list, record),
  };
  const reach = sign ? signReach(sign.sign, sign.look) : 0;
  if (line && !naming.pin && !naming.side)
    item.spots = (scale) => spotsAlong(item, line, aside, scale);
  else {
    item.spots = (scale) => spotsAround(item, {scale, reach, naming, isCentred: kind !== 'place'});
    if (!naming.pin) item.leads = (scale) => leadsAround(item, scale);
  }
  return item;
}
const sideShifts = (width, height, reach) => ({
  right: [reach + 5 + width / 2, 0],
  left: [-reach - 5 - width / 2, 0],
  top: [0, -reach - 3 - height / 2],
  bottom: [0, reach + 3 + height / 2],
  centre: [0, 0],
});
function spotsAround({lines, look, anchor: [x, y]}, {scale, reach, naming, isCentred}) {
  const size = sizeOfName(ctx, lines, look, scale);
  const spot = ([dx, dy]) => {
    const at = [x + dx, y + dy];
    return {at, box: boxOfName(size, at, look.turn)};
  };
  if (naming.pin) return [spot(naming.pin.map((metres) => (metres / mppNow()) * cam.zoom))];
  const shifts = sideShifts(size.width, size.height, reach);
  if (naming.side) return [spot(shifts[naming.side])];
  if (isCentred) return [spot(reach ? shifts.bottom : shifts.centre)];
  const {sides} = namingRules();
  const spots = sides.map((side) => spot(shifts[side]));
  // a name that would be cut off by the edge of the picture goes to the other side first
  const isCut = ({box}) => box[0] < 0 || box[2] > mapWidthPx();
  return [...spots.filter((one) => !isCut(one)), ...spots.filter(isCut)];
}
const LEAD_TURNS = [-0.25, 0.25, 0.75, -0.75, -0.5, 0.5].map((half) => half * Math.PI);
function leadsAround({lines, look, anchor: [x, y]}, scale) {
  const size = sizeOfName(ctx, lines, look, scale);
  return [34, 58].flatMap((away) =>
    LEAD_TURNS.map((angle) => {
      const side = Math.cos(angle) > 0.1 ? 1 : Math.cos(angle) < -0.1 ? -1 : 0;
      const at = [x + Math.cos(angle) * away + (side * size.width) / 2, y + Math.sin(angle) * away];
      return {at, box: boxOfName(size, at, look.turn)};
    }),
  );
}
function spotsAlong({lines, look}, line, aside, scale) {
  const text = lines.join(' ');
  const {width, height} = sizeOfName(ctx, [text], {...look, bend: 0}, scale);
  return stretchesFor(line, width, aside + height * 0.6).map(({points}) => {
    const middle = points(width / 2);
    const ends = [points(0), points(width)];
    const [xs, ys] = ['x', 'y'].map((axis) => [middle, ...ends].map((point) => point[axis]));
    const half = height / 2;
    return {
      ...{at: [middle.x, middle.y], points},
      box: [
        Math.min(...xs) - half,
        Math.min(...ys) - half,
        Math.max(...xs) + half,
        Math.max(...ys) + half,
      ],
    };
  });
}
function writeAlong({points, scale, item: {lines, look}}, colour) {
  ctx.save();
  ctx.globalAlpha *= look.alpha;
  startName(ctx, look, scale);
  let passed = 0;
  const letters = [...lines.join(' ')].map((text) => {
    const width = ctx.measureText(text).width;
    const place = points(passed + width / 2);
    passed += width;
    return {text, ...place};
  });
  writeLetters(ctx, letters, look, {scale, colour});
  ctx.restore();
}

/** Every name that may be written now. @returns {NameItem[]} */
function flatNameItems(signs, hidden) {
  const isInSight = recordSight('map');
  const marked = new Set(selectedRefs().map(({record}) => record));
  const signOf = new Map(signs.map((sign) => [sign.ref.record, sign]));
  const items = [];
  const add = (list, record, more) => {
    const isMarked = marked.has(record) || (list === 'pois' && record === pois[selectedPoi]);
    if (hidden.has(record) && !isMarked) return;
    const sign = signOf.get(record);
    const item = flatNameItem(list, record, {isMarked, sign, ...more});
    if (!item || !isNearMap(item.anchor, 400)) return;
    const layer = layerOfRecord(list, record) || 'namesOn'; // a biome has no layer of its own
    item.alpha = layerAlpha('namesOn') * (layer === 'namesOn' ? 1 : layerAlpha(layer));
    items.push(item);
  };
  for (const record of pois) {
    if (!isInSight('pois', record) || isSignInPlan(record)) continue;
    const isSmallText = record.type === 'label' && cam.zoom * N < 460 && !marked.has(record);
    if (isSmallText && !lookValue({list: 'pois', record}, 'labels.zoomFrom')) continue;
    add('pois', record);
  }
  for (const list of ['zones', 'lakes', 'vegZones', 'plots'])
    if (list !== 'plots' || cam.zoom * N > 260)
      for (const record of shownRecords(list, 'map')) {
        if (!record.name || (list === 'zones' && !ruleValue(record, 'name'))) continue;
        const xs = record.pts.map(([x]) => x);
        add(list, record, {width: (arrayMax(xs) - arrayMin(xs)) * cam.zoom});
      }
  const labels = new Set(pois.filter(({type}) => type === 'label').map(({name}) => name));
  for (const river of shownRecords('rivers', 'map')) {
    if (!river.name || labels.has(river.name)) continue; // a text beside it says the same already
    const line = river.pts.map(([x, y]) => toScreen(x, y));
    add('rivers', river, {line, aside: ((river.width / mppNow()) * cam.zoom) / 2});
  }
  for (const town of shownRecords('towns', 'map')) if (isSmallTown(town)) add('towns', town);
  for (const record of shownRecords('placed', 'map')) {
    if (!record.name || placedTone(record) === 'gone') continue;
    const [west, north, east, south] = shapeOfPlaced(record).box;
    const size = Math.max(east - west, south - north) * record.scale * (cam.zoom / mppNow());
    if (size >= PLACED_NAME_PX) add('placed', record);
  }
  if (namingRules().auto.includes('biomes') && isLayerShown('namesOn', 'map'))
    for (const stretch of biomesToName()) add('biomes', stretch, {width: stretch.width * cam.zoom});
  return items;
}

/** Draws the signs and the names of the open map over everything that they belong to. */
function drawPoisLayer() {
  const signs = flatSigns();
  const {signs: kept, groups} = thinSigns(signs, namingRules().dense);
  const hidden = new Set(signs.map(({ref}) => ref.record));
  for (const {ref} of kept) hidden.delete(ref.record);
  if (isLayerShown('signsOn', 'map')) {
    for (const {ref, at, sign, look, isMarked} of kept) {
      ctx.save();
      ctx.globalAlpha = layerAlpha('signsOn') * layerAlpha(layerOfRecord(ref.list, ref.record));
      paintSign(ctx, sign, at, look, {isMarked});
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = layerAlpha('signsOn');
    groups.forEach(drawSignGroup);
    ctx.restore();
  }
  drawFlatNames(kept, hidden);
}
function drawFlatNames(signs, hidden) {
  const isOnScreen = ctx.canvas === cv;
  if (!isLayerShown('namesOn', 'map')) {
    if (isOnScreen) keepFlatNames({placed: [], left: 0, crossed: 0});
    return;
  }
  const {placed, left} = layoutNames(flatNameItems(signs, hidden), namingRules());
  ctx.save();
  ctx.setLineDash([]);
  for (const name of [...placed].reverse()) {
    const {item, at, scale, isLed, points} = name;
    const colour = item.isMarked ? MAPCOL.sel : '';
    ctx.globalAlpha = item.alpha;
    const {naming} = item.ref.record;
    if (isLed || naming?.note?.uid || (naming?.pin && !isInsideBox(item.anchor, name.box)))
      drawLeader(item, name);
    if (points) writeAlong(name, colour);
    else writeName(ctx, item.lines, item.look, {at, scale, colour});
  }
  ctx.globalAlpha = 1;
  if (isOnScreen) {
    const crossed = placed.filter(({isCrossed}) => isCrossed).length;
    keepFlatNames({placed, left: left.length, crossed});
    if (areNameMarksShown()) drawNameConflicts(placed);
  }
  ctx.restore();
}
function keepFlatNames(names) {
  flatNames = names;
  followNameCounts();
  followNameFrame();
}
const isInsideBox = ([x, y], box) => x > box[0] && x < box[2] && y > box[1] && y < box[3];
function drawLeader({anchor, look, ref}, {box}) {
  const target = ref.record.naming?.note && noteTarget(ref.record);
  const from = target ? toScreen(...placeOfRecord(target.list, target.record)) : anchor;
  const to = [clamp(from[0], box[0], box[2]), clamp(from[1], box[1], box[3])];
  for (const [width, colour] of [
    [3, look.halo || 'rgba(255,255,255,.6)'],
    [1.2, look.colour],
  ]) {
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
}
/** Names that cover each other are framed while the rules of names are open. */
function drawNameConflicts(placed) {
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#c8322b';
  for (const {box, isCrossed} of placed)
    if (isCrossed) ctx.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
  ctx.setLineDash([]);
}
