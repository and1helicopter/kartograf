/* ================= Colours of the 3D ground while a brush is held ================= */
// The finished edit makes the colours of the whole map again. During the stroke only the pixels that it has touched are
// painted, by the same code, and copied into the textures that the ground already has.
const COLOUR_REST = 2; // pause after a repaint, in times of what it took: a wide brush must not hold the page up
const COLOUR_REST_MAX = 400; // ms

const commonDivisor = (a, b) => (b ? commonDivisor(b, a % b) : a);

/** Side of the squares that hold whole large pixels and whole facets of the style at once. */
function styleBlock() {
  if (!SFX.on) return 1;
  const pixel = Math.max(1, SFX.pixel);
  const facet = SFX.light === 2 ? Math.max(1, SFX.facet) : 1;
  return (pixel * facet) / commonDivisor(pixel, facet);
}

/** Widens a patch to whole blocks of the style. @returns {MapPatch} */
function alignPatch({x0, y0, x1, y1}) {
  const block = styleBlock();
  return {
    x0: Math.floor(x0 / block) * block,
    y0: Math.floor(y0 / block) * block,
    x1: Math.min(N, Math.ceil(x1 / block) * block),
    y1: Math.min(N, Math.ceil(y1 / block) * block),
  };
}

/** A box of a stroke, its last pixels included, with a border of a width. @returns {MapPatch} */
const patchAround = ([x0, y0, x1, y1], border) => ({
  x0: clamp(Math.floor(x0) - border, 0, N),
  y0: clamp(Math.floor(y0) - border, 0, N),
  x1: clamp(Math.ceil(x1) + 1 + border, 0, N),
  y1: clamp(Math.ceil(y1) + 1 + border, 0, N),
});

/** Copies a picture into a part of a texture that is on the graphics card already. */
function uploadPart3D(texture, part, x, y) {
  T3.renderer.copyTextureToTexture(new T3.THREE.Vector2(x, y), part, texture);
}

/** @param {MapPatch} patch @param {HTMLCanvasElement} picture of it */
function putGroundColours(patch, picture) {
  const {map} = T3.terrainMaterial;
  const canvas = map.image;
  const context = canvas.getContext('2d');
  if (canvas.width === N && canvas.height === N) {
    context.drawImage(picture, patch.x0, patch.y0);
    // rows of the texture are counted from the south
    uploadPart3D(map, new T3.THREE.CanvasTexture(picture), patch.x0, N - patch.y1);
    return;
  }
  // a weak graphics card has a cropped or a smaller picture, see terrainTexture3D
  const {x, y, cols, rows} = built.window ? built : {x: 0, y: 0, cols: N, rows: N};
  context.save();
  context.scale(canvas.width / cols, canvas.height / rows);
  context.drawImage(picture, patch.x0 - x, patch.y0 - y);
  context.restore();
  map.needsUpdate = true;
}

/** Snow, forest, desert and wet ground, which the natural material tells by the mask. */
function putGroundMask(fresh) {
  const texture = T3.terrainMaterial.userData.groundMask;
  if (!texture) return;
  const {data, width: side} = texture.image;
  const texel = (v) => clamp(Math.floor((v * side) / N), 0, side);
  const {x0, y0, x1, y1} = patchAround(fresh, 0);
  const patch = {x0: texel(x0), y0: texel(y0), x1: texel(x1 - 1) + 1, y1: texel(y1 - 1) + 1};
  stroke.maskSources ||= maskSources(side);
  paintGroundMask(data, side, patch, stroke.maskSources);
  const width = patch.x1 - patch.x0;
  const height = patch.y1 - patch.y0;
  const part = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((patch.y0 + row) * side + patch.x0) * 4;
    part.set(data.subarray(from, from + width * 4), row * width * 4);
  }
  const {THREE} = T3;
  const picture = new THREE.DataTexture(part, width, height, THREE.RGBAFormat);
  uploadPart3D(texture, picture, patch.x0, patch.y0);
}

/** @param {MapPatch} patch @returns {HTMLCanvasElement} the ground in the look that is shown */
function strokePicture(patch) {
  if (v3.look !== 'natural') {
    stroke.pixels ||= new ImageData(N, N);
    return texturePatch(patch, stroke.pixels);
  }
  const isCoverOnly = hasNaturalGround3D();
  if (!isCoverOnly) stroke.blurs ||= groundBlurs();
  const options = {structures: shownStructures3D(), paintChannels: false, isCoverOnly};
  return naturalPatch(patch, {...options, blurs: stroke.blurs});
}

/**
 * Called once a frame. A stroke of the 2D map shows all its colours in 3D at once; one made in 3D changes them there
 * only when it paints a biome, its heights are seen without them.
 */
function recolourStroke3D() {
  if (!stroke?.fresh || !T3?.terrainMaterial?.map || built?.doc !== active) return;
  if (stroke.is3D && stroke.tool !== 'biome') return;
  const start = performance.now();
  if (start < stroke.recolourAt) return;
  const {fresh} = stroke;
  stroke.fresh = null;
  const changed = patchAround(fresh, 1);
  if (changed.x1 <= changed.x0 || changed.y1 <= changed.y0) return; // beside the map
  bioUpdate(changed.x0, changed.y0, changed.x1, changed.y1);
  const patch = alignPatch(patchAround(fresh, blendReach() + 1));
  putGroundColours(patch, strokePicture(patch));
  putGroundMask(fresh);
  need3D = true;
  const end = performance.now();
  stroke.recolourAt = end + Math.min(COLOUR_REST_MAX, (end - start) * COLOUR_REST);
}
