/* ================= Drafts: started lines that wait while another tool is in hand ================= */
// One line for every line tool and document, in memory only. A line that waits keeps its own values and what the ground
// under it was like, so that a later edit shows where the line has to be looked at again.
const DRAFT_VALUES = {
  river: [
    'riverWay',
    'riverKind',
    'riverW',
    'riverAutoW',
    'riverMeander',
    'carve',
    'deltaArms',
    'deltaLen',
  ],
  road: ['roadW', 'roadBed', 'roadWay', 'roadGrade', 'roadSurface', 'roadLanes', 'roadMarked'],
  cliff: [
    ...[
      'slopeForm',
      'cliffH',
      'cliffSlope',
      'cliffReach',
      'cliffJag',
      'cliffSide',
      'cliffMode',
      'cliffLedges',
    ],
  ],
  canyon: [
    ...[
      'valleyForm',
      'canyonDepth',
      'canyonTop',
      'canyonFloor',
      'canyonSteps',
      'canyonJag',
      'canyonRiver',
    ],
  ],
  crest: ['crestKind', 'crestHeight', 'crestWidth', 'crestFalloff'],
  plot: ['plotType', 'flatten', 'plotMargin', 'plotWall'],
  zone: ['zoneType', 'zonePaint'],
  lake: ['lakeDepth', 'lakeBank', 'lakeFlood'],
  veg: ['vegPerHa', 'vegShare', 'vegGrass', 'vegBush'],
  drafting: ['guideType'],
};
const OUTLINE_TOOLS = ['plot', 'zone', 'lake', 'veg'];
const GROUND_CHANGE = 0.1; // m; less than this is not a change of the ground under a line

/** @type {WeakMap<object, Map<string, object>>} document → tool → its waiting line */
const draftsAside = new WeakMap();
function waitingDrafts(doc = active) {
  if (!draftsAside.has(doc)) draftsAside.set(doc, new Map());
  return draftsAside.get(doc);
}

const pickValues = (values, kind) =>
  structuredClone(Object.fromEntries(DRAFT_VALUES[kind].map((key) => [key, values[key]])));

/* ---------- putting aside and taking up ---------- */

/** Puts the line in hand aside. It is no edit: a locked view allows it, and no step appears. */
function setDraftAside() {
  if (!draft) return;
  keepDraft(draft, brush);
  draft = null;
  needsDraw = true;
  syncLineActions();
}

function keepDraft({kind, pts}, values) {
  if (!pts.length) return;
  waitingDrafts().set(kind, {
    kind,
    pts,
    values: pickValues(values, kind),
    ground: surveyLine(kind, pts),
  });
}

/** Before another document opens: the line of the 2D map waits in its own document, whichever view is active. */
function leaveDrafts() {
  setDraftAside();
  const parked = parkedViews.map;
  if (parked?.draft) keepDraft(parked.draft, parked.brush);
}

function continueDraft(kind) {
  if (space !== 'map') switchSpace('map');
  if (space !== 'map') return;
  setTool(kind);
  const waiting = waitingDrafts().get(kind);
  if (!waiting || tool !== kind) return;
  waitingDrafts().delete(kind);
  const {field} = LANDFORMS[kind] || {};
  if (field) chooseLandform(kind, waiting.values[field]); // the values of the other variant stay
  Object.assign(brush, waiting.values);
  draft = {kind, pts: waiting.pts};
  endPause();
  renderToolBody();
  needsDraw = true;
  syncLineActions();
  focusMap();
}

function dropWaitingDraft(kind) {
  waitingDrafts().delete(kind);
  needsDraw = true;
  syncLineActions();
}

/** The tool of the 2D map, whichever view is active. */
const flatTool = () => (space === 'map' ? tool : parkedViews.map?.tool);
/** The line that the tool in hand offers to go on with. */
const offeredDraft = () =>
  (isHome() && isFlatShown() && !flatDraft() && waitingDrafts().get(flatTool())) || null;

/** @returns {boolean} whether a press on the map must wait for the answer to the offer */
function isDraftOffered() {
  if (!offeredDraft()) return false;
  showBlock(null, {reason: 'Сначала решите, что делать с начатой линией'});
  return true;
}

/* ---------- what has changed under a waiting line ---------- */

function isUnderWater(x, y) {
  const i = clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1);
  return elev[i] < seaLevel() || !!(lakeLvl && lakeLvl[i] >= elev[i]);
}

/** The river or canyon that an end of the line joins, by its course: names and widths may change. */
function joinedCourse(kind, [x, y]) {
  const courses = {rivers: rivers.map(({pts}) => ({pts})), canyons: canyons.map(courseOf)};
  for (const list of {river: ['rivers'], canyon: ['canyons', 'rivers']}[kind] || []) {
    const near = snapLine(courses[list], x, y, snapTol());
    if (near) return {list, course: JSON.stringify(courses[list][near.k].pts)};
  }
  return null;
}
const courseOf = ({course}) => ({pts: course});

/** Guidelines are drawn over the map: nothing under them matters. */
const hasGround = (kind) => kind !== 'drafting';
/** The heights along every stretch of a line, its points under water, and what its ends join. */
function surveyLine(kind, pts) {
  if (!hasGround(kind)) return {heights: [], isWet: [], joins: []};
  const ends = OUTLINE_TOOLS.includes(kind) ? [...pts.slice(1), pts[0]] : pts.slice(1);
  const heights = ends.map(([toX, toY], k) => {
    const [x, y] = pts[k];
    const parts = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y)));
    return Array.from({length: parts + 1}, (_, part) => {
      const at = (from, to) => clamp(Math.floor(from + ((to - from) * part) / parts), 0, N - 1);
      return elev[at(y, toY) * N + at(x, toX)];
    });
  });
  return {
    heights,
    isWet: pts.map(([x, y]) => isUnderWater(x, y)),
    joins: [pts[0], pts.at(-1)].map((end) => joinedCourse(kind, end)).filter(Boolean),
  };
}

/**
 * Before the grid of the document changes: the lines keep their places in the world. Their values are in metres and stay.
 * What had changed under them is written down, because the finer ground has nothing to compare the old heights with.
 */
function scaleWaitingDrafts(doc, factor) {
  for (const waiting of waitingDrafts(doc).values()) {
    waiting.earlier = consequencesOf(waiting);
    const snapped = snappedIndexes(waiting.pts);
    const scaled = waiting.pts.map(([x, y]) => [x * factor, y * factor]);
    waiting.pts = markSnapped(scaled, snapped);
  }
}
/** After it: the lines are compared with the new ground from now on. */
function surveyWaitingDrafts() {
  for (const waiting of waitingDrafts().values()) {
    waiting.ground = surveyLine(waiting.kind, waiting.pts);
    waiting.news = null;
  }
  syncLineActions();
}

const allOnce = (one, other = []) => [...new Set([...one, ...other])];

/** @returns {{changed: number[], wet: number[], lost: string[]}} stretches, points and lists of lost joins */
function consequencesOf(waiting) {
  if (waiting.news?.edits === editsMade) return waiting.news;
  const {kind, pts, ground, earlier} = waiting;
  const now = surveyLine(kind, pts);
  const isMoved = (k) =>
    now.heights[k].some((height, i) => Math.abs(height - ground.heights[k][i]) > GROUND_CHANGE);
  const courses = {rivers: rivers.map(({pts: own}) => own), canyons: canyons.map((c) => c.course)};
  const isThere = ({list, course}) => courses[list].some((own) => JSON.stringify(own) === course);
  waiting.news = {
    edits: editsMade,
    changed: allOnce([...now.heights.keys()].filter(isMoved), earlier?.changed),
    wet: allOnce(
      [...pts.keys()].filter((k) => now.isWet[k] && !ground.isWet[k]),
      earlier?.wet,
    ),
    lost: allOnce(
      ground.joins.filter((join) => !isThere(join)).map(({list}) => list),
      earlier?.lost,
    ),
  };
  return waiting.news;
}

/** The consequences in words; empty when nothing has changed under the line. */
function consequencesText(waiting) {
  const {changed, wet, lost} = consequencesOf(waiting);
  const parts = [];
  if (changed.length)
    parts.push(`изменился уклон: отрезков ${changed.length} из ${waiting.ground.heights.length}`);
  if (wet.length) parts.push(`под водой точек: ${wet.length}`);
  if (lost.includes('rivers')) parts.push('река для слияния удалена');
  if (lost.includes('canyons')) parts.push('каньон для слияния удалён');
  return parts.map(tr).join(', ');
}

/* ---------- drawing ---------- */

/** The waiting lines are faint and keep their own values; the stretches to look at again stand out. */
function drawWaitingDrafts() {
  const offered = offeredDraft();
  for (const waiting of waitingDrafts().values()) {
    const {kind, pts, values} = waiting;
    const own = pickValues(brush, kind);
    Object.assign(brush, values);
    ctx.save();
    ctx.globalAlpha = waiting === offered ? 0.75 : 0.4;
    drawDraftLine(kind, pts);
    ctx.restore();
    Object.assign(brush, own);
    drawConsequences(waiting);
  }
}

function drawConsequences(waiting) {
  const {pts} = waiting;
  const {changed, wet} = consequencesOf(waiting);
  if (!changed.length && !wet.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (const [colour, width] of [
    ['rgba(20,20,20,.75)', 8],
    ['#ffb02e', 4],
  ]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const k of changed) {
      ctx.moveTo(...toScreen(...pts[k]));
      ctx.lineTo(...toScreen(...pts[(k + 1) % pts.length]));
    }
    ctx.stroke();
    for (const k of wet) {
      ctx.beginPath();
      ctx.arc(...toScreen(...pts[k]), 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- the offer on the map and the list in the status bar ---------- */

function syncWaitingDrafts() {
  if (!active) return;
  const offered = offeredDraft();
  setHidden($('draftOffer'), !offered || !!livingWaterPlan());
  if (offered) {
    setText(
      $('draftOfferName'),
      `${toolLabel(toolById(offered.kind))}: начато, точек ${offered.pts.length}`,
    );
    setText($('draftOfferNews'), consequencesText(offered));
    const isRoutable = offered.kind === 'river' && consequencesOf(offered).changed.length > 0;
    setHidden($('draftReroute'), !isRoutable);
  }
  const waiting = [...waitingDrafts().values()];
  setHidden($('draftsBtn'), !waiting.length || !isHome());
  const hasNews = waiting.some(consequencesText);
  $('draftsBtn').classList.toggle('news', hasNews);
  const names = waiting.map(({kind}) => tr(toolLabel(toolById(kind)))).join(', ');
  setText($('draftsBtn'), hasNews ? `Проверьте начатое: ${names}` : `Начато: ${names}`);
}

function draftListItems() {
  return [...waitingDrafts().values()].flatMap((waiting) => {
    const {kind, pts} = waiting;
    const news = consequencesText(waiting);
    const title = `${toolLabel(toolById(kind))}, точек: ${pts.length}`;
    return [
      news ? `${tr(title)}. ${news}` : title,
      {label: 'Продолжить', run: () => continueDraft(kind)},
      {label: 'Удалить', run: () => dropWaitingDraft(kind)},
    ];
  });
}

$('draftsBtn').onclick = () => toggleMenu($('draftsBtn'), draftListItems());
$('draftGoOn').onclick = () => continueDraft(flatTool());
$('draftAnew').onclick = () => {
  dropWaitingDraft(flatTool());
  if (activateView('map')) focusMap();
};
