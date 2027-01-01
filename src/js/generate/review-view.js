/* ================= Proposals on the 2D map: what would come, change, go or stay, and the ground as it would be ================= */
const REVIEW_COLOURS = {
  new: '#1f9d55',
  changed: '#e0a021',
  removed: '#d04a35',
  guarded: '#5b6b78',
};
const REVIEW_VIEWS = {objects: 'Только объекты', result: 'Как станет', difference: 'Отличия'};
const VIEW_SIDE = 512; // px of the picture of the ground
const MAX_GUARDED_MARKS = 400;
// eslint-disable-next-line prefer-const -- assigned in review-panel.js, which shares this scope
let reviewView = 'result';
// eslint-disable-next-line prefer-const -- assigned in review-panel.js, which shares this scope
let pointedItem = ''; // key of the item whose row the pointer rests on
let groundPicture = {key: '', canvas: null};

const isGenerationShown = () => isPanelShown('generation');
const isReviewDrawn = () =>
  (isGenerationShown() || isNodesShown()) && space === 'map' && !comparison;

/** Called while the map is drawn: nothing is compared here, the panel has done it. */
function drawReview() {
  if (!isReviewDrawn()) return;
  const {review} = genSession();
  if (!review) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  ctx.clip();
  drawReviewGround(review);
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const {list, record} of review.guarded.slice(0, MAX_GUARDED_MARKS))
    drawReviewShape(list, record, {colour: REVIEW_COLOURS.guarded, width: 1.6, dash: [2, 4]});
  for (const item of review.items) if (item.key !== pointedItem) drawReviewItem(item);
  const pointed = review.items.find(({key}) => key === pointedItem);
  if (pointed) drawReviewItem(pointed, true);
  ctx.restore();
}

function drawReviewItem(item, isPointed = false) {
  const {category, change, record, old, guard} = item;
  const {list} = genCategory(category);
  if (!list) return;
  const {state} = decisionOf(item);
  ctx.globalAlpha = state === 'no' ? 0.35 : 1;
  const colour = guard ? REVIEW_COLOURS.guarded : REVIEW_COLOURS[change];
  const width = (state === 'yes' ? 4 : 2.4) + (isPointed ? 2 : 0);
  if (old)
    drawReviewShape(list, old, {
      colour: record ? REVIEW_COLOURS.removed : colour,
      width: record ? 1.6 : width,
      dash: [6, 5],
    });
  if (record) drawReviewShape(list, record, {colour, width, dash: []});
  ctx.globalAlpha = 1;
}

function drawReviewShape(list, record, {colour, width, dash}) {
  const shape = shapeOfRecord(record);
  if (shape.length === 1) {
    const [x, y] = toScreen(...shape[0]);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
  } else traceOnScreen(shape, list === 'zones' || list === 'plots');
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255, 255, 255, .75)';
  ctx.lineWidth = width + 2.4;
  ctx.stroke();
  ctx.setLineDash(dash);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ---------- the ground ---------- */

function drawReviewGround({items, weights, forState}) {
  if (reviewView === 'objects') return;
  const parts = {relief: null, biomes: null};
  for (const item of items)
    if (item.change === 'ground' && decisionOf(item).state !== 'no')
      parts[item.category] = item.variant;
  if (!parts.relief && !parts.biomes) return;
  const ids = [parts.relief?.id, parts.biomes?.id].join();
  const key = [forState, ids, reviewView, usedVariants().map(({id}) => id)].join('|');
  if (groundPicture.key !== key) {
    const paint = reviewView === 'result' ? resultColour : differenceColour;
    groundPicture = {key, canvas: paintReviewGround(parts, weights, paint)};
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(groundPicture.canvas, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
}

/** @param {(place: object) => number[]} paint r, g, b and alpha of a place */
function paintReviewGround({relief, biomes}, weights, paint) {
  const side = Math.min(N, VIEW_SIDE);
  const k = N / side;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  const image = context.createImageData(side, side);
  const metres = mppNow() * k;
  const sea = seaLevel();
  const cellAt = (x, y) =>
    Math.min(N - 1, Math.floor((y + 0.5) * k)) * N + Math.min(N - 1, Math.floor((x + 0.5) * k));
  const heightAt = (x, y) => {
    const i = cellAt(x, y);
    if (!relief) return elev[i];
    const weight = weightAt(weights.relief, weights.side, x * k, y * k);
    return elev[i] + (relief.H[i] + relief.sea - elev[i]) * weight;
  };
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = cellAt(x, y);
      const height = heightAt(x, y);
      const isBiomeNew = biomes && weightAt(weights.biomes, weights.side, x * k, y * k) > 0.5;
      const slope = (height - heightAt(Math.max(0, x - 1), Math.max(0, y - 1))) / metres;
      const place = {
        ...{height, sea, was: elev[i], slope},
        ...{biome: isBiomeNew ? biomes.B[i] : biome[i], biomeWas: biome[i]},
      };
      image.data.set(paint(place), (y * side + x) * 4);
    }
  context.putImageData(image, 0, 0);
  return canvas;
}
function resultColour({height, sea, slope, biome: kind}) {
  const light = clamp(0.95 + slope * 1.4, 0.55, 1.25);
  if (height < sea) {
    const depth = clamp((sea - height) / 2000, 0, 1);
    return [110 - 60 * depth, 160 - 70 * depth, 190 - 50 * depth, 255];
  }
  const at = hypsoIndex(height - sea);
  const colour = kind ? BIOME_RGB[kind] : [HYPSO[at], HYPSO[at + 1], HYPSO[at + 2]];
  return [...colour.map((value) => value * light), 255];
}
const DIFFERENCE_FULL = 400; // metres of the full colour
function differenceColour({height, was, biome: kind, biomeWas}) {
  const change = height - was;
  if (Math.abs(change) < 1) return kind !== biomeWas ? [150, 90, 190, 110] : [0, 0, 0, 0];
  const strength = 60 + 150 * clamp(Math.abs(change) / DIFFERENCE_FULL, 0, 1);
  return change > 0 ? [205, 90, 40, strength] : [40, 110, 200, strength];
}

/** A small picture of a variant alone, for the list and beside the nodes. */
function paintVariantPicture(canvas, variant) {
  const {width} = canvas;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, width);
  const {H, B, n, sea} = variant;
  const ground = H && H.length === n * n ? H : null;
  const image = context.createImageData(width, width);
  const heightAt = (i) => (ground ? ground[i] + sea : elev[i]);
  if (!ground && n !== N) return;
  const cell = (v) => Math.min(n - 1, Math.floor(((v + 0.5) * n) / width));
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      const i = cell(y) * n + cell(x);
      const before = cell(Math.max(0, y - 1)) * n + cell(Math.max(0, x - 1));
      const slope = ((heightAt(i) - heightAt(before)) * width) / (variant.km * 1000);
      const place = {height: heightAt(i), sea, slope, biome: B ? B[i] : 0};
      image.data.set(resultColour(place), (y * width + x) * 4);
    }
  context.putImageData(image, 0, 0);
  context.strokeStyle = '#2f6f9f';
  context.lineWidth = 1;
  for (const {pts, kind} of variant.rivers) {
    if (kind === 'stream') continue;
    context.beginPath();
    pts.forEach(([x, y], k) => context[k ? 'lineTo' : 'moveTo']((x * width) / n, (y * width) / n));
    context.stroke();
  }
}

/** Shows a place of an item on the 2D map. */
function goToItem({record, old, category}) {
  if (!genCategory(category).list) return;
  if (space !== 'map') switchSpace('map');
  const shape = shapeOfRecord(record || old);
  frameFeature(shape.length > 1 ? shape : cornersAround(shape, N / 12), 0.6);
  needsDraw = true;
}
