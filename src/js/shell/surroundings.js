/* ================= «Окружение»: the world round an open region, to look at and not to edit ================= */
// The picture of the world is taken when it is left. A project that opens with a region has none yet: then the heights of
// the world give a plain one. It is a layer of the 2D map, so the list, the views and «Показать все» treat it as such.
const AROUND_PICTURE = 1024; // pixels of a side
const AROUND_FIT = 0.7; // of the pane that an untouched region takes while its surroundings are shown

/** @type {{world: ?object, canvas: ?HTMLCanvasElement}} */
let worldAround = {world: null, canvas: null};

const isAroundShown = () => isRegion() && isLayerShown('aroundOn', 'map');

/** Takes the picture of the open world with it still on the screen. */
function keepWorldPicture() {
  if (active.kind !== 'world') return;
  flushAsMap();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(N, AROUND_PICTURE);
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(base, 0, 0, canvas.width, canvas.height);
  worldAround = {world: active, canvas};
}

/** The colours of the heights, without the biomes and the shade. */
function plainWorldPicture({N: count, elev: heights}) {
  const side = Math.min(count, AROUND_PICTURE);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const pen = canvas.getContext('2d');
  const picture = pen.createImageData(side, side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const at = Math.floor((y * count) / side) * count + Math.floor((x * count) / side);
      const colour = hypsoAt(heights[at] - seaLevel());
      const place = (y * side + x) * 4;
      for (let k = 0; k < 3; k++) picture.data[place + k] = HB[colour + k];
      picture.data[place + 3] = 255;
    }
  pen.putImageData(picture, 0, 0);
  return canvas;
}

function worldPicture() {
  const {world} = docs;
  if (worldAround.world !== world) worldAround = {world, canvas: plainWorldPicture(world)};
  return worldAround.canvas;
}

/** Below the region: the world in its true place and size, pale. */
function drawSurroundings() {
  const {x, y, size} = active.rect;
  const scale = (N / size) * cam.zoom; // screen pixels for a cell of the world
  const side = docs.world.N * scale;
  const [left, top] = [cam.x - x * scale, cam.y - y * scale];
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(worldPicture(), left, top, side, side);
  ctx.fillStyle = 'rgba(28,34,36,.52)';
  ctx.fillRect(left, top, side, side);
  ctx.restore();
}
/** Above the region: its border has to be told from any line of the map. */
function drawRegionBorder() {
  const side = N * cam.zoom;
  ctx.save();
  ctx.strokeStyle = 'rgba(20,20,20,.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(cam.x - 1.5, cam.y - 1.5, side + 3, side + 3);
  ctx.strokeStyle = MAPCOL.sel;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(cam.x - 1.5, cam.y - 1.5, side + 3, side + 3);
  ctx.restore();
}

/** Whether they are on the screen now: 3D alone has none, whatever the layer of the 2D map says. */
const isAroundInSight = () => isFlatShown() && isAroundShown();

function toggleSurroundings() {
  const isWanted = !isFlatShown() || !isLayerChosen('aroundOn', 'map');
  if (!isFlatShown()) switchSpace('map');
  setLayerShown('aroundOn', 'map', isWanted);
  if (!camMoved) fit(); // an untouched region filled the pane: there was no room for the world
}

/** Whether a place of the 2D map is the shown world and not the open region. */
const isInSurroundings = (mx, my) => isAroundShown() && (mx < 0 || my < 0 || mx >= N || my >= N);

/** Asked before a press works with a tool. @returns {boolean} whether the press has been refused */
function refuseSurroundings(mx, my) {
  if (!isInSurroundings(mx, my)) return false;
  showBlock(null, {
    reason: 'За границей региона — карта мира. Здесь её можно только смотреть',
    fixLabel: 'Открыть мир',
    fix: () => openPlace(docs.world),
  });
  return true;
}
