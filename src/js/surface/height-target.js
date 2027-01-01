/* ================= Brushes of height: the target, what belongs to each tool, and where a stroke may not act ================= */

/** The sea level of the project in metres: one for the world and all its regions. */
const seaLevel = () => docs.world?.seaLevel || 0;

/* ---------- the target of «Задать» ---------- */

const heightItems = () => (docs.world?.heights || USUAL_HEIGHTS).items;
const heightById = (id) => heightItems().find((item) => item.id === id) || null;
/** @param {HeightItem} item @returns {number} metres of the map */
const heightMetres = ({kind, value}) =>
  clamp(kind === 'sea' ? seaLevel() + value : value, -H_MAX, H_MAX);
/** The catalogue entry in hand; null for a number that was typed. */
const chosenHeight = () => (brush.terrain ? heightById(brush.terrain) : null);
/** The one source of the metres that «Задать» leads the ground to. */
function targetHeight() {
  const item = chosenHeight();
  return item ? heightMetres(item) : brush.typedHeight;
}

/* ---------- one tool «Высота» of several ---------- */

const PLAIN_HEIGHT_TOOLS = ['terrain', 'raise', 'flatten'];
const HEIGHT_TOOLS = [...PLAIN_HEIGHT_TOOLS, 'peak', 'rock'];
/** These work downwards in «Опустить». */
const LOWERING_TOOLS = ['raise', 'rock'];
const isLoweringNow = () => brush.isLowering && LOWERING_TOOLS.includes(tool);
/** @param {boolean} isReverse the key for the other way round is held */
const strokeSign = (isReverse) => (isReverse === isLoweringNow() ? 1 : -1);

const START_PROFILE = {size: 40, strength: 0.5};
/** Size and strength belong to each brush: the ones of the tool in hand lie in `brush` itself. */
function followBrushProfile() {
  if (!BRUSH_TOOLS.includes(tool) || tool === brush.profileTool) return;
  const {size, strength, profileTool, profiles} = brush;
  brush.profiles = profileTool ? {...profiles, [profileTool]: {size, strength}} : profiles;
  // the first brush of all takes what `brush` holds, which may come from a stored session
  if (profileTool) Object.assign(brush, START_PROFILE, brush.profiles[tool]);
  brush.profileTool = tool;
}
function noteHeightTool() {
  followBrushProfile();
  if (HEIGHT_TOOLS.includes(tool)) brush.heightTool = tool;
  if (PLAIN_HEIGHT_TOOLS.includes(tool)) brush.heightMode = tool;
}

/* ---------- reading a brush of an earlier session ---------- */

/** Fields whose type alone does not say that they are good. @param {object} raw @returns {object} */
function readBrushExtras(raw) {
  const {terrain, profiles, profileTool, protect, heightTool, heightMode} = asObject(raw);
  const extras = {};
  if (Number.isInteger(terrain) && TERRAIN[terrain]) extras.terrain = TERRAIN[terrain].id; // until 0.0.0.13 a number
  const read = {};
  for (const id of BRUSH_TOOLS) {
    const {size, strength} = asObject(asObject(profiles)[id]);
    if (size > 0 && strength > 0)
      read[id] = {size: clamp(size, 2, 220), strength: clamp(strength, 0.05, 1)};
  }
  return {
    ...extras,
    ...readLandforms(raw),
    riverWay: Object.hasOwn(RIVER_WAYS, asObject(raw).riverWay) ? raw.riverWay : 'hand',
    crestKind: Object.hasOwn(CREST_KINDS, asObject(raw).crestKind) ? raw.crestKind : 'ridge',
    crestFalloff: Object.hasOwn(FALLOFFS, asObject(raw).crestFalloff) ? raw.crestFalloff : 'round',
    profiles: read,
    profileTool: BRUSH_TOOLS.includes(profileTool) ? profileTool : '',
    protect: Array.isArray(protect) ? protect.filter(isTerrainId) : [],
    heightTool: HEIGHT_TOOLS.includes(heightTool) ? heightTool : 'terrain',
    heightMode: PLAIN_HEIGHT_TOOLS.includes(heightMode) ? heightMode : 'terrain',
  };
}

/* ---------- where a stroke may act ---------- */

const protectingMasks = () => brush.protect.map(terrainMaskById).filter(Boolean);
const hasBrushLimits = () =>
  brush.limitsHeight || brush.limitsSlope || protectingMasks().length > 0;

/**
 * The limits of the brush over the ground as it is before the edit: a cell stays in or out for the whole stroke.
 * @param {Float32Array} ground heights that are not changed while the guard is in use
 * @returns {?((i: number, x: number, y: number) => number)} a share of the change, 0 for a cell that must not change;
 *   null without limits
 */
function makeBrushGuard(ground) {
  if (!hasBrushLimits()) return null;
  const {limitsHeight, heightFrom, heightTo, limitsSlope, slopeFrom, slopeTo} = brush;
  const masks = protectingMasks().map((mask) => wholeMask(active, mask));
  const [side, span] = [N, 2 * mppNow()];
  const [flattest, steepest] = [slopeFrom, slopeTo].map((angle) =>
    Math.tan((angle * Math.PI) / 180),
  );
  return (i, x, y) => {
    if (limitsHeight && (ground[i] < heightFrom || ground[i] > heightTo)) return 0;
    if (limitsSlope) {
      const east = ground[i + (x < side - 1 ? 1 : 0)] - ground[i - (x > 0 ? 1 : 0)];
      const south = ground[i + (y < side - 1 ? side : 0)] - ground[i - (y > 0 ? side : 0)];
      const slope = Math.hypot(east, south) / span;
      if (slope < flattest || slope > steepest) return 0;
    }
    let share = 1;
    for (const mask of masks) share = Math.min(share, 1 - mask[i] / 255);
    return share;
  };
}
/** The guard of the stroke in progress, made at its first dab. */
function strokeGuard() {
  if (!HEIGHT_TOOLS.includes(tool)) return null;
  if (!stroke) return makeBrushGuard(elev.slice());
  if (stroke.guard === undefined)
    stroke.guard = makeBrushGuard(stroke.step?.snapshot?.elev || elev.slice());
  return stroke.guard;
}

/** Takes back what an edit has done to the cells that the limits keep. @param {number[]} box both ends included */
function restoreGuarded([x0, y0, x1, y1], guard, before) {
  if (!guard) return;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * N + x;
      const share = guard(i, x, y);
      if (share >= 1) continue;
      elev[i] = share > 0 ? lerp(before.elev[i], elev[i], share) : before.elev[i];
      if (share <= 0) biome[i] = before.biome[i];
    }
}

/* ---------- the parts of one dab ---------- */

/** «Разброс» moves every dab aside by a part of the radius. */
function scatteredPlace(cx, cy) {
  if (!HEIGHT_TOOLS.includes(tool) || !(brush.scatter > 0)) return [cx, cy];
  const angle = Math.random() * 2 * Math.PI;
  const reach = Math.sqrt(Math.random()) * brush.scatter * brush.size;
  return [cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach];
}
/** «Выровнять»: with «По первому касанию» the press gives the level of the whole stroke. */
function flattenLevel(cx, cy) {
  if (!brush.isFirstTouch || !stroke) return brush.flatH;
  if (stroke.level === undefined) {
    const [x, y] = [cx, cy].map((at) => clamp(Math.floor(at), 0, N - 1));
    stroke.level = elev[y * N + x];
    brush.flatH = stroke.level;
    syncFlattenHeight();
  }
  return stroke.level;
}
