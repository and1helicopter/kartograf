/* ================= Frames of the regions on the map of the world: where a more detailed map exists ================= */
const FRAME_REACH_PX = 6; // a click this near to the border means the frame
const FRAME_LABEL = {size: 12, height: 18, detail: 11, least: 130}; // px; below `least` a frame has only its name
const FRAME_FONT = (weight, size) =>
  `${weight} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;

/** @type {WeakMap<object, number>} region → width of its name on the screen, as it was drawn last */
const frameLabels = new WeakMap();

function drawRegions() {
  const pointed = placeInHand()?.doc;
  ctx.save();
  for (const region of docs.regions) drawRegionFrame(region, region === pointed);
  ctx.restore();
}

function drawRegionFrame(region, isPointed) {
  const {x, y, size} = region.rect;
  const [left, top] = toScreen(x, y);
  const side = size * cam.zoom;
  ctx.fillStyle = isPointed ? 'rgba(224,164,71,.24)' : 'rgba(224,164,71,.10)';
  ctx.fillRect(left, top, side, side);
  ctx.strokeStyle = isPointed ? 'rgba(20,20,20,.85)' : 'rgba(0,0,0,.45)';
  ctx.lineWidth = isPointed ? 6 : 3;
  ctx.strokeRect(left, top, side, side);
  ctx.strokeStyle = MAPCOL.sel;
  ctx.lineWidth = isPointed ? 3 : 1.6;
  if (!isPointed) ctx.setLineDash([6, 4]);
  ctx.strokeRect(left, top, side, side);
  ctx.setLineDash([]);
  ctx.textBaseline = 'top';
  drawFrameText(region.name, left + 4, top + 4, FRAME_FONT(700, FRAME_LABEL.size));
  frameLabels.set(region, ctx.measureText(region.name).width + 8);
  if (side < FRAME_LABEL.least) return;
  const detail = `${tr('Подробная карта')} · ${tr(`${fmtLen(docCell(region))} на клетку`)}`;
  const font = FRAME_FONT(600, FRAME_LABEL.detail);
  drawFrameText(detail, left + 4, top + 4 + FRAME_LABEL.height, font);
}
function drawFrameText(text, x, y, font) {
  ctx.font = font;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,.6)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#fff3dc';
  ctx.fillText(text, x, y);
}

const areFramesShown = () => space === 'map' && !isRegion() && isLayerShown('regionsOn', 'map');

/** The region whose border or name lies at a place of the 2D map, the upper one first. @returns {?object} */
function regionFrameAt(mx, my) {
  if (!areFramesShown()) return null;
  const reach = FRAME_REACH_PX / cam.zoom;
  const isOnFrame = (region) => {
    const {x, y, size} = region.rect;
    const [right, down] = [mx - x, my - y];
    if (Math.min(right, down, size - right, size - down) < -reach) return false;
    const isNearBorder = Math.min(right, down, size - right, size - down) <= reach;
    const isOnName =
      down * cam.zoom <= FRAME_LABEL.height + 4 &&
      right * cam.zoom <= (frameLabels.get(region) || 0);
    return isNearBorder || isOnName;
  };
  return docs.regions.filter(isOnFrame).at(-1) || null;
}
/** Every region that covers a place of the open world. */
const regionsOver = ([mx, my]) =>
  areFramesShown()
    ? docs.regions
        .filter(({rect: {x, y, size}}) => mx >= x && my >= y && mx <= x + size && my <= y + size)
        .reverse()
    : [];

/** For the menu of the map: the detailed maps that cover the place. @returns {(MenuItem|string)[]} */
function regionFrameItems(place) {
  if (!place) return [];
  const items = regionsOver(place).flatMap((region) => [
    {label: 'Открыть регион', subject: region.name, run: () => openPlace(region)},
    {
      label: 'Показать регион в «Структуре»',
      run: () => showInAreas(region),
    },
  ]);
  return items.length ? [...items, ''] : [];
}
