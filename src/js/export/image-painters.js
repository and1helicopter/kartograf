/* ================= Pictures for a file: the painters behind «Сохранить изображение» ================= */
// Each painter draws into a canvas of its own and puts everything that it borrows back in `finally`. Nothing here reads or
// writes the settings of the export into a game.

const MAX_IMAGE_SIDE = 8192; // px
const MAX_IMAGE_PIXELS = 33.6e6;
const MAX_SCENE_SIDE = 4096;
const MAX_SCENE_PIXELS = 16.8e6;
const TOWN_PICTURE_SIDE = 2048;
const TOWN_PICTURE_SHARE = 0.86; // of the picture that the settlement takes
/** How many pixels of the picture one px of a name or a sign takes. */
let pictureScale = 1;

/** @param {HTMLCanvasElement} canvas @returns {Promise<?Blob>} */
const pngOf = (canvas) => new Promise((done) => canvas.toBlob(done, 'image/png'));
const pictureCanvas = (width, height) => buildPart('canvas', {width, height});

/**
 * @typedef {object} FlatPicture
 * @property {number} width @property {number} height
 * @property {number[]} box west, north, east and south of what has to be seen, in cells
 * @property {'usual'|Set<string>} layers the set that pictures have always had, or ids of layers
 * @property {boolean} names @property {boolean} signs @property {boolean} grid @property {boolean} legend
 * @property {boolean} scale
 * @property {number} ink how large names, signs and lines are
 * @property {string} back a colour, empty for transparency
 * @property {?object} cut an area: what lies outside of it is left out
 */

/** @param {FlatPicture} picture @returns {HTMLCanvasElement} */
function paintFlatPicture(picture) {
  const {width, height, box, ink, layers} = picture;
  const ids = new Set(
    layers === 'usual'
      ? layersOf('map')
          .filter(({isOnFirst}) => isOnFirst)
          .map(({id}) => id)
      : layers,
  );
  for (const [id, isOn] of [
    ['namesOn', picture.names],
    ['signsOn', picture.signs],
    ['gridOn', picture.grid],
  ])
    if (isOn) ids.add(id);
    else ids.delete(id);
  const canvas = pictureCanvas(width, height);
  const held = {ctx, cam: {...cam}, scale: pictureScale, selected: selectedRefs()};
  const levels = shownLakeLevels();
  let hasOtherLakes = false;
  try {
    return withFixedLayers(
      () => {
        // the lakes lie in the picture of the ground, which the screen shares
        hasOtherLakes = shownLakeLevels() !== levels;
        if (hasOtherLakes) repaintLakes();
        return withFlatStyle(() => {
          putSelection([]); // its marks belong to the screen
          flushBase();
          ctx = canvas.getContext('2d');
          ctx.scale(ink, ink);
          pictureScale = ink;
          const [wide, tall] = [width / ink, height / ink];
          cam.zoom = Math.min(wide / (box[2] - box[0]), tall / (box[3] - box[1]));
          cam.x = (wide - (box[0] + box[2]) * cam.zoom) / 2;
          cam.y = (tall - (box[1] + box[3]) * cam.zoom) / 2;
          paintPictureSheet(picture, {wide, tall, ids});
          return canvas;
        });
      },
      {ids, isAsSeen: layers !== 'usual'},
    );
  } finally {
    ctx = held.ctx;
    Object.assign(cam, held.cam);
    pictureScale = held.scale;
    putSelection(held.selected);
    if (hasOtherLakes) repaintLakes();
    needsDraw = true;
  }
}
function paintPictureSheet({layers, back, cut, legend, scale, box}, {wide, tall, ids}) {
  if (back) {
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, wide, tall);
  }
  ctx.save();
  if (cut) {
    tracePictureArea(cut);
    ctx.clip('evenodd');
  }
  if (layers === 'usual') paintPictureMap(false);
  else paintPictureLayers({width: wide, height: tall});
  ctx.restore();
  const entries = legend ? legendEntries(box, ids) : [];
  const corner = STYLE.legend.corner;
  if (entries.length) drawPictureLegend(entries, {wide, tall, corner});
  if (scale) drawPictureScale({wide, tall, isRight: corner === 'left-bottom'});
}
function tracePictureArea({pts, holes = []}) {
  ctx.beginPath();
  for (const ring of [pts, ...holes]) {
    ring.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(x, y)));
    ctx.closePath();
  }
}
/** What a picture of the map has always had. @param {boolean} isPlan a settlement fills it: no signs */
function paintPictureMap(isPlan) {
  const mpp = mppNow();
  ctx.drawImage(base, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  for (const {pts, width} of roads) drawLine(pts, 'road', width / mpp);
  drawTowns();
  for (const river of rivers) drawRiverFeature(river, mpp);
  drawBridges(mpp);
  if (!isPlan) drawPoisLayer();
  drawMapGrid({width: mapWidthPx(), height: mapHeightPx()});
}
/** The chosen layers in the order of the screen, without anything that belongs to work in hand. */
function paintPictureLayers(size) {
  const side = N * cam.zoom;
  ctx.imageSmoothingEnabled = cam.zoom < 3 && !(SFX.on && SFX.pixel > 1);
  ctx.drawImage(base, cam.x, cam.y, side, side);
  putOverlays(ctx, 'map', {x: cam.x, y: cam.y, size: side});
  drawContours(size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, side, side);
  ctx.clip();
  drawFeatureLayers(mppNow(), 1);
  ctx.restore();
  const isInSight = recordSight('map');
  for (const place of pois) if (isInSight('pois', place)) drawPoiFootprint(place, false);
  drawPoisLayer();
  if (!isRegion()) drawLayer('regionsOn', drawRegions);
  if (mode2d !== 'underground' && active.caves?.length) drawLayer('pathsOn', drawCavePlan);
  drawLayer('overlayOn', drawAtlasOverlay);
  drawMapGrid(size);
}

/* ---------- a settlement ---------- */

/** The square of the map that the plan of a settlement shows, in cells. */
function townPictureBox({outline}) {
  const {x, y, span} = townBounds(outline);
  const half = span / TOWN_PICTURE_SHARE / 2;
  return [x - half, y - half, x + half, y + half];
}
/**
 * The map or the plan of a settlement as it has always been saved.
 * @param {?object} town @returns {Promise<Blob>}
 */
function mapPicture(town = null) {
  const side = town ? TOWN_PICTURE_SIDE : N;
  return pngOf(town ? paintTownPicture(town, {side}) : paintFlatPicture(usualFlatPicture(side)));
}
const usualFlatPicture = (side) => ({
  ...{width: side, height: side, box: [0, 0, N, N], layers: 'usual', ink: 1, back: '', cut: null},
  ...{names: true, signs: true, grid: false, legend: false, scale: false},
});
function paintTownPicture(town, {side, grid = false, scale = false, back = ''}) {
  const canvas = pictureCanvas(side, side);
  const held = {ctx, cam: {...cam}, scale: pictureScale, selected: selectedRefs()};
  const ids = new Set(
    layersOf('map')
      .filter(({isOnFirst}) => isOnFirst)
      .map(({id}) => id),
  );
  if (grid) ids.add('gridOn');
  const levels = shownLakeLevels();
  let hasOtherLakes = false;
  try {
    withFixedLayers(
      () => {
        hasOtherLakes = shownLakeLevels() !== levels;
        if (hasOtherLakes) repaintLakes();
        withFlatStyle(() => {
          putSelection([]);
          flushBase();
          ctx = canvas.getContext('2d');
          pictureScale = side / TOWN_PICTURE_SIDE;
          ctx.scale(pictureScale, pictureScale);
          const {x, y, span} = townBounds(town.outline);
          cam.zoom = (TOWN_PICTURE_SIDE / span) * TOWN_PICTURE_SHARE;
          cam.x = TOWN_PICTURE_SIDE / 2 - x * cam.zoom;
          cam.y = TOWN_PICTURE_SIDE / 2 - y * cam.zoom;
          if (back) {
            ctx.fillStyle = back;
            ctx.fillRect(0, 0, TOWN_PICTURE_SIDE, TOWN_PICTURE_SIDE);
          }
          paintPictureMap(true);
          if (scale) drawPictureScale({wide: TOWN_PICTURE_SIDE, tall: TOWN_PICTURE_SIDE});
        });
      },
      {ids, isAsSeen: false},
    );
    return canvas;
  } finally {
    ctx = held.ctx;
    Object.assign(cam, held.cam);
    pictureScale = held.scale;
    putSelection(held.selected);
    if (hasOtherLakes) repaintLakes();
    needsDraw = true;
  }
}

/* ---------- legend and scale ---------- */

const MAX_LEGEND_ROWS = 16;
/** Signs and areas that the picture shows. @returns {{text: string, sign?: string, colour?: string}[]} */
function legendEntries([x0, y0, x1, y1], ids) {
  const isIn = ([x, y]) => x >= x0 && y >= y0 && x <= x1 && y <= y1;
  const rows = new Map();
  if (ids.has('signsOn'))
    for (const {ref, sign} of flatSigns()) {
      if (!isIn(placeOfRecord(ref.list, ref.record))) continue;
      const text = tr(recordType(ref.list, ref.record));
      rows.set(`${sign} ${text}`, {text, sign});
    }
  if (ids.has('zonesOn') && !rows.has('zones'))
    for (const zone of shownRecords('zones', 'map')) {
      if (!zone.pts.some(isIn)) continue;
      const {color} = zoneLook(zone);
      const text = tr(recordType('zones', zone));
      rows.set(`zone ${color} ${text}`, {text, colour: color});
    }
  return [...rows.values()].slice(0, MAX_LEGEND_ROWS);
}
function drawPictureLegend(entries, {wide, tall, corner}) {
  const {back, text: ink} = STYLE.legend;
  const title = meta.name || tr('Легенда');
  const step = 20;
  ctx.save();
  ctx.setLineDash([]);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = labelFont('usual', 13);
  const texts = Math.max(...entries.map(({text}) => ctx.measureText(text).width)) + 34;
  ctx.font = labelFont('usual', 15);
  const width = Math.max(texts, ctx.measureText(title).width) + 24;
  const height = entries.length * step + 42;
  const [side, edge] = corner.split('-');
  const x = side === 'left' ? 14 : wide - width - 14;
  const y = edge === 'top' ? 14 : tall - height - 14;
  ctx.fillStyle = back;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fillText(title, x + 12, y + 18);
  ctx.font = labelFont('usual', 13);
  entries.forEach(({text, sign, colour}, k) => {
    const at = y + 42 + k * step;
    if (sign) paintSign(ctx, sign, [x + 21, at], {...signLook(null), size: 1});
    else {
      ctx.fillStyle = colour;
      ctx.fillRect(x + 13, at - 6, 16, 12);
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = labelFont('usual', 13);
    ctx.fillStyle = ink;
    ctx.fillText(text, x + 38, at + 1);
  });
  ctx.restore();
}
function drawPictureScale({wide, tall, isRight = false}) {
  const metres = (Math.min(160, wide / 3) / cam.zoom) * mppNow();
  const power = 10 ** Math.floor(Math.log10(metres));
  const nice = [5, 2, 1].map((k) => k * power).find((length) => length <= metres);
  const length = (nice / mppNow()) * cam.zoom;
  const {back, text: ink} = STYLE.legend;
  const x = isRight ? wide - length - 30 : 14;
  const y = tall - 46;
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = back;
  ctx.beginPath();
  ctx.roundRect(x, y, length + 16, 32, 4);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillRect(x + 8, y + 22, length, 2);
  for (const end of [x + 8, x + 7 + length]) ctx.fillRect(end, y + 18, 1.5, 6);
  ctx.font = labelFont('usual', 12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fmtLen(nice), x + 8 + length / 2, y + 11);
  ctx.restore();
}

/* ---------- 3D ---------- */

/** @returns {string} why no picture of 3D can be taken now */
const sceneImageBlock = () =>
  !T3 || !built || !isSceneShown()
    ? 'Откройте 3D: картинка берётся из него'
    : $('load3d').hidden
      ? ''
      : '3D-вид ещё строится';
const sceneSideLimit = () =>
  Math.min(MAX_SCENE_SIDE, T3?.renderer.capabilities.maxTextureSize || MAX_SCENE_SIDE);

/**
 * The open 3D view at another size, or without the sky. The canvas of the page has no transparency, so the picture is
 * drawn into a target of its own.
 * @param {{width: number, height: number, isClear: boolean, names: boolean, grid: boolean}} picture
 */
function paintScenePicture({width, height, isClear, names, grid}) {
  const {THREE, renderer, scene, camera, poiGroup, sky} = T3;
  const Target = renderer.capabilities.isWebGL2
    ? THREE.WebGLMultisampleRenderTarget
    : THREE.WebGLRenderTarget;
  const target = new Target(width, height, {encoding: THREE.sRGBEncoding});
  const axes = GRID3D.group;
  const held = {
    ...{aspect: camera.aspect, background: scene.background, target: renderer.getRenderTarget()},
    ...{alpha: renderer.getClearAlpha(), poi: poiGroup.visible, sky: sky?.visible},
    axes: axes?.visible,
  };
  try {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!WALK.isOn) applyOrbit(); // the parallel lens takes its sides from the proportions
    layoutLabels3D();
    if (!names) poiGroup.visible = false;
    if (!grid && axes) axes.visible = false;
    if (isClear) {
      scene.background = null;
      if (sky) sky.visible = false;
      renderer.setClearAlpha(0);
    }
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    return canvasOfPixels(pixels, width, height);
  } finally {
    renderer.setRenderTarget(held.target);
    renderer.setClearAlpha(held.alpha);
    scene.background = held.background;
    if (sky) sky.visible = held.sky;
    poiGroup.visible = held.poi;
    if (axes) axes.visible = held.axes;
    camera.aspect = held.aspect;
    camera.updateProjectionMatrix();
    if (!WALK.isOn) applyOrbit();
    target.dispose();
    need3D = true;
  }
}
/** Rows come from below, and colours are already multiplied by their opacity. */
function canvasOfPixels(pixels, width, height) {
  const canvas = pictureCanvas(width, height);
  const image = new ImageData(width, height);
  const row = width * 4;
  for (let y = 0; y < height; y++)
    image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  const {data} = image;
  for (let o = 0; o < data.length; o += 4) {
    const alpha = data[o + 3];
    if (!alpha || alpha === 255) continue;
    for (let c = 0; c < 3; c++) data[o + c] = Math.min(255, (data[o + c] * 255) / alpha);
  }
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}
