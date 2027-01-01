/* ================= Comparing the open map with an earlier one: what is compared, and the picture over the 2D map ================= */
// The earlier map is drawn by the same code on a canvas of its own, over the 2D map and with the same camera. The open
// map stays what it is: nothing is travelled to, and its view is only for looking meanwhile.
const COMPARE_WAYS = {hold: 'По нажатию', wipe: 'Шторка', pair: 'Две картины'};
const WIPE_STEP = 0.02;
const NOTES_GAP = 8; // px between the notes over the map and the names of the two maps

/**
 * @typedef {{step?: Step, version?: object}} MapRef what the open map is compared with
 * @typedef {object} Comparison
 * @property {MapRef} ref
 * @property {object} doc the open document
 * @property {object} full the earlier document
 * @property {object} past what `withPastMap` needs; its `doc` leaves out what is hidden now
 * @property {HTMLCanvasElement} ground @property {string} groundKey what its colours were made with
 * @property {MapDifference} difference
 */
/** @type {?Comparison} */
let comparison = null;
let compareRequest = 0; // the newest question: an older one that answers late is dropped
let waitingRequest = 0; // the one that is still being read; 0: none
let comparisonNews = ''; // why the last one has ended, for the panel; a toast is gone soon
/** How it is shown, for as long as the page is open. */
const compareLook = {way: 'wipe', share: 0.5, hasMarks: true, isHeld: false};
const pastView = $('pastView');

/** @returns {string} why nothing can be compared now; empty when it can */
const compareBlock = () =>
  historyBlock() || (isHome() ? '' : 'Работает на 2D-карте') || projectBlock()?.reason || '';

/** @returns {Promise<?object>} the earlier document; says why there is none */
async function pastDocOf({step, version}) {
  const history = historyOf();
  if (step)
    return step === history.root || allSteps(history).has(step) ? docAtStep(active, step) : null;
  const project = await versionContents(version);
  if (!project) return null;
  const doc = sameDocOf([project.world, ...project.regions], active);
  if (!doc) {
    toast('В этой версии нет открытой карты с такой же сеткой: сравнить нечего');
    return null;
  }
  return {...doc, hasOtherStyle: isOtherStyle(project.world.style)}; // the world has the style of its regions too
}

/** @param {MapRef} ref */
async function compareWith(ref) {
  const reason = compareBlock();
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  const request = ++compareRequest;
  waitingRequest = request;
  comparisonNews = '';
  saveActive();
  const [doc, at] = [active, newestStep()];
  const full = await pastDocOf(ref);
  if (waitingRequest === request) waitingRequest = 0;
  // the map may have been changed, left or closed while a version was being read
  const isLate = request !== compareRequest || active !== doc || newestStep() !== at;
  if (isLate || !full || compareBlock()) {
    syncCompare();
    return;
  }
  const difference = differenceFrom(doc, full);
  const past = {
    doc: full,
    moisture: full.seed === doc.seed ? null : moistureOf(full),
    lakeLevels: null,
    biomes: null,
    contours: new Map(),
    analyses: new Map(),
  };
  comparison = {ref, doc, full, past, difference, ground: null, groundKey: ''};
  compareLook.isHeld = false;
  syncCompare();
}

/** @param {string} [news] why, when it was not the person who ended it */
function endComparison(news = '') {
  compareRequest++;
  if (!news) comparisonNews = '';
  if (!comparison && !waitingRequest) return;
  comparison = null;
  waitingRequest = 0;
  compareLook.isHeld = false;
  comparisonNews = news;
  if (news) toast(news);
  syncCompare();
}

/**
 * The open map has been edited, or has gone through its history. Not every edit makes a step: the size of the world has
 * none, and typing joins the step that is open. So each one ends the comparison, also one that is still being read.
 */
const noteComparedEdit = () => endComparison('Карта изменилась, сравнение закончено');

/** While the earlier map lies over the 2D map, a press there could change what is not seen. @returns {?Block} */
const comparingBlock = (viewId) =>
  comparison && viewId === 'map'
    ? {
        reason: 'Идёт сравнение: 2D-карта только для просмотра',
        fixLabel: 'Закончить сравнение',
        fix: closeCompare,
      }
    : null;

/* ---------- the earlier map as a picture ---------- */

/** Objects that are hidden by themselves now stay hidden in the earlier map: by their id, or when they are the same. */
function withoutHiddenRecords(full) {
  const {hiddenRecords} = layerSights.map;
  if (!hiddenRecords.size) return full;
  const lists = Object.entries(objectLists()).map(([list, records]) => {
    const hidden = records.filter((record) => hiddenRecords.has(record));
    const uids = new Set(hidden.map(({uid}) => uid).filter(Boolean));
    const texts = new Set(hidden.map((record) => JSON.stringify(record)));
    const isSeen = (record) => !uids.has(record.uid) && !texts.has(JSON.stringify(record));
    return [list, hidden.length ? full[list].filter(isSeen) : full[list]];
  });
  return {...full, ...Object.fromEntries(lists)};
}

const pastGroundKey = () =>
  JSON.stringify([
    ...[mode2d, editVer, CT.hmode, CT.step, HR.top, seaLevel(), isLayerShown('waterOn', 'map')],
    shownOverlays('map').map(({id}) => [id, overlayOpacity(id, 'map')]),
    [...Object.values(objectLists())].flat().filter((one) => layerSights.map.hiddenRecords.has(one))
      .length,
  ]);

/** The colours of the ground, its analysis and the overlays; made again when the 2D map is coloured in another way. */
function paintPastGround() {
  const {past, full} = comparison;
  past.doc = withoutHiddenRecords(full);
  past.lakeLevels = past.doc.lakes?.length ? lakeLevels(past.doc.lakes) : null;
  past.biomes = null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const context = canvas.getContext('2d');
  const image = new ImageData(N, N);
  withPastMap(past, context, () => {
    recolor(0, 0, N, N, image.data, mode2d);
    const hasStyle = SFX.on && ['map', 'relief'].includes(mode2d);
    if (hasStyle && SFX.light === 2 && SFX.facet > 1) sfxFacetFill(0, 0, N, N, image.data);
    if (hasStyle && SFX.pixel > 1) sfxPixelate(0, 0, N, N, image.data);
    context.putImageData(image, 0, 0);
    putBaseAnalysis(context, mode2d, {x: 0, y: 0, size: N});
    putOverlays(context, 'map', {x: 0, y: 0, size: N});
    past.biomes = bioIdx;
  });
  comparison.ground = canvas;
}

/** The same layers as the 2D map has, in the same order; without a selection, a tool and a line in hand. */
function paintPastFeatures(size) {
  const side = N * cam.zoom;
  drawContours(size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, side, side);
  ctx.clip();
  drawFeatureLayers(mppNow(), 1);
  ctx.restore();
  const isInSight = recordSight('map');
  for (const place of pois) {
    if (!isInSight('pois', place)) continue;
    ctx.save();
    ctx.globalAlpha = layerAlpha(layerOfRecord('pois', place));
    drawPoiFootprint(place, false);
    ctx.restore();
  }
  drawPoisLayer();
  if (!isRegion()) drawLayer('regionsOn', drawRegions);
  if (mode2d !== 'underground' && active.caves?.length) drawLayer('pathsOn', drawCavePlan);
  drawMapGrid(size);
  drawGuides();
}

const isPastSeen = () =>
  !!comparison && isHome() && isFlatShown() && (compareLook.way !== 'hold' || compareLook.isHeld);

/** Whether the map would have its fine relief now, were it not compared. */
const isDetailLeftOut = () => !!comparison && isFlatShown() && !!dpWindow();

/** What follows the zoom and the notes over the map: the word about «Детально», and the names of the two below the notes. */
function syncOverMap() {
  setHidden($('compareCoarse'), !isDetailLeftOut());
  const {offsetHeight: height} = LAYER_NOTES.map;
  const room = height ? `${height + NOTES_GAP}px` : '0px';
  const {style} = $('mapBody');
  if (style.getPropertyValue('--notes-room') !== room) style.setProperty('--notes-room', room);
}

/** Called at the end of every drawing of the 2D map: both pictures have one camera. */
function drawPastMap(size) {
  if (!comparison) return;
  syncOverMap();
  if (compareLook.hasMarks) drawDifferences(ctx, comparison.difference);
  if (!isPastSeen()) return;
  const key = pastGroundKey();
  if (comparison.groundKey !== key) {
    comparison.groundKey = key;
    paintPastGround();
  }
  if (pastView.width !== cv.width) pastView.width = cv.width;
  if (pastView.height !== cv.height) pastView.height = cv.height;
  const context = pastView.getContext('2d');
  const ratio = flatRatio();
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  context.imageSmoothingEnabled = cam.zoom < 3 && !(SFX.on && SFX.pixel > 1);
  const {ground, past, difference} = comparison;
  context.drawImage(ground, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  withPastMap(past, context, () => paintPastFeatures(size));
  if (compareLook.hasMarks) drawDifferences(context, difference);
}

/** The cells that differ and the objects that are other ones, in both pictures. */
function drawDifferences(context, {canvas, ops}) {
  const side = N * cam.zoom;
  context.save();
  context.imageSmoothingEnabled = false;
  context.drawImage(canvas, cam.x, cam.y, side, side);
  for (const op of ops)
    for (const text of [op.from, op.to]) {
      const points = text ? recordPoints(op, text, N) : [];
      if (points.length) traceMark(context, points); // one that has moved has two places
    }
  context.restore();
}

/* ---------- how it stands over the map ---------- */

const isPairCompared = () => !!comparison && compareLook.way === 'pair';
let isPairShifted = false; // whether the camera stands for a half of the pane
/**
 * Beside each other the two pictures share the room: what was in the middle stays there. The camera keeps this place
 * while 3D alone hides the map, so that coming back moves nothing. `flatSize` is the pane that the camera stands for.
 */
function followPair() {
  if (isPairShifted === isPairCompared()) return;
  isPairShifted = !isPairShifted;
  const quarter = (flatSize?.width ?? $('mapBody').clientWidth) / 4;
  cam.x += isPairShifted ? -quarter : quarter;
  needsDraw = true;
}

function syncCompareStage() {
  const body = $('mapBody');
  const way = comparison && isHome() && isFlatShown() ? compareLook.way : '';
  const was = body.dataset.compare || '';
  if (was !== way) {
    if (way) body.dataset.compare = way;
    else delete body.dataset.compare;
  }
  followPair();
  body.style.setProperty('--wipe', `${compareLook.share * 100}%`);
  setHidden(pastView, !isPastSeen());
  setHidden($('pastWipe'), way !== 'wipe');
  setHidden($('pastTag'), !isPastSeen());
  setHidden($('nowTag'), !way || (way === 'hold' && compareLook.isHeld));
  setAttribute($('pastWipe'), 'aria-valuenow', String(Math.round(compareLook.share * 100)));
  needsDraw = true;
}

function setWipe(share) {
  compareLook.share = clamp(share, 0, 1);
  syncCompareStage();
}
/** Shows the earlier map for as long as it is held. */
function holdPast(isHeld) {
  if (compareLook.isHeld === isHeld) return;
  compareLook.isHeld = isHeld && !!comparison;
  $('compareHold').classList.toggle('held', compareLook.isHeld);
  syncCompareStage();
}

let wipePointer = 0; // the pointer that drags the divider
const stopWipe = () => (wipePointer = 0);
$('pastWipe').onpointerdown = (e) => {
  if (e.button) return;
  e.preventDefault();
  wipePointer = e.pointerId;
  e.currentTarget.setPointerCapture(e.pointerId);
  e.currentTarget.focus({preventScroll: true});
};
$('pastWipe').onpointermove = (e) => {
  if (e.pointerId !== wipePointer) return;
  const {left, width} = $('mapBody').getBoundingClientRect();
  setWipe((e.clientX - left) / width);
};
$('pastWipe').onpointerup = stopWipe;
$('pastWipe').onpointercancel = stopWipe;
$('pastWipe').onlostpointercapture = stopWipe;
$('pastWipe').ondblclick = () => setWipe(0.5);
$('pastWipe').onkeydown = (e) => {
  const step = {ArrowLeft: -WIPE_STEP, ArrowRight: WIPE_STEP, Home: -1, End: 1}[e.key];
  if (!step) return;
  e.preventDefault();
  e.stopPropagation();
  setWipe(compareLook.share + step * (e.shiftKey ? 5 : 1));
};

/** The picture on the left moves and zooms both, like the map itself. */
pastView.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const {left, top} = pastView.getBoundingClientRect();
    zoomAt(e.clientX - left, e.clientY - top, Math.exp(wheelZoom(e, WHEEL_2D)));
  },
  {passive: false},
);
pastView.onpointerdown = (e) => {
  e.preventDefault();
  pastView.setPointerCapture(e.pointerId);
};
pastView.onpointermove = (e) => {
  if (!pastView.hasPointerCapture(e.pointerId)) return;
  cam.x += e.movementX;
  cam.y += e.movementY;
  camMoved = true;
  needsDraw = true;
};
