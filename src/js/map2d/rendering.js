/* ================= Rendering ================= */
const cv = $('view'); let ctx = cv.getContext('2d');
const base = document.createElement('canvas'); const bctx = base.getContext('2d');
let baseImg = null;
const cam = {zoom:1, x:0, y:0};
let dirty = null, needsDraw = true, hover = null;

function resetBase(){ base.width = N; base.height = N; baseImg = bctx.createImageData(N, N); if (ctCache) ctCache.clear(); markDirty(0, 0, N, N); }
function markDirty(x0, y0, x1, y1){
  x0 = clamp(Math.floor(x0) - 1, 0, N); y0 = clamp(Math.floor(y0) - 1, 0, N);
  x1 = clamp(Math.ceil(x1) + 1, 0, N); y1 = clamp(Math.ceil(y1) + 1, 0, N);
  if (isGenerating) return; // a run works on its own ground: nothing on the screen has changed
  ctInvalidate(x0, y0, x1, y1); editVer++;
  repaintBase(x0, y0, x1, y1);
  noteEdit();
}
/** The colours of a part of the map are made again at the next drawing; the map itself has not changed. */
function repaintBase(x0, y0, x1, y1) {
  dirty = dirty
    ? [
        Math.min(dirty[0], x0),
        Math.min(dirty[1], y0),
        Math.max(dirty[2], x1),
        Math.max(dirty[3], y1),
      ]
    : [x0, y0, x1, y1];
  needsDraw = true;
}
/** The lakes are part of the picture of the ground. */
function repaintLakes() {
  lakesPainted++;
  if (lakes.length) repaintBase(0, 0, N, N);
}
let lakesPainted = 0; // pictures made of this one compare it
/** @type {{of: ?Float32Array, list: object[], levels: ?Float32Array}} the water of the lakes that the 2D map shows */
let shownLakes = {of: null, list: [], levels: null};
/** Water level per pixel as `lakeLvl`, without the lakes that are hidden by themselves; null when there is none. */
function shownLakeLevels() {
  if (!lakeLvl || !isLayerShown('waterOn', 'map')) return null;
  const list = recordsLeftIn('lakes', 'map');
  if (list === lakes) return lakeLvl;
  const isSame =
    shownLakes.of === lakeLvl &&
    shownLakes.list.length === list.length &&
    shownLakes.list.every((lake, k) => lake === list[k]);
  if (!isSame) shownLakes = {of: lakeLvl, list, levels: lakeLevels(list)};
  return shownLakes.levels;
}
function recolor(x0, y0, x1, y1, d = baseImg.data, vmode = view, lakesNow = shownLakeLevels()){
  if (y1 - y0 > 256) {
    for (let by = y0; by < y1; by += 256)
      recolor(x0, by, x1, Math.min(y1, by + 256), d, vmode, lakesNow);
    return;
  }
  if (vmode === '3d') vmode = 'map';
  if (vmode === 'relief') return recolorRelief(x0, y0, x1, y1, d, lakesNow);
  if (isAnalysis(vmode)) return recolorPlain(x0, y0, x1, y1, d, lakesNow);
  const BL = vmode === 'height' ? null : biomeBlendRect(x0, y0, x1, y1, blendMap), bw = x1 - x0;
  const cs = meta.km * 1000 / N, S = SFX.on && vmode === 'map', BF = S && (SFX.light === 1 || SFX.bands) ? sfxBlurField(x0, y0, x1, y1) : null;
  // exaggerate shading on coarse maps, keep it honest on detailed ones
  const ex = cs > 20 ? 2.6 : cs > 4 ? 1.6 : 1.1, sea = seaLevel();
  for (let y = y0; y < y1; y++) {
    const yu = (y > 0 ? y - 1 : 0) * N, yd = (y < N - 1 ? y + 1 : N - 1) * N, yr = y * N;
    for (let x = x0; x < x1; x++) {
      const i = yr + x; let h = elev[i], level = sea;
      // a lake pixel below its water level is water: its depth is measured from the surface (not for the height view)
      if (lakesNow && vmode !== 'height') {
        const lv = lakesNow[i];
        if (lv === lv && h < lv) level = lv;
      }
      h -= level;
      const hl = elev[yr + (x > 0 ? x - 1 : 0)], hr = elev[yr + (x < N - 1 ? x + 1 : N - 1)];
      const hu = elev[yu + x], hd = elev[yd + x];
      let gx = (hr - hl) / (2 * cs), gy = (hd - hu) / (2 * cs);
      if (S && SFX.light === 2) { const f = sfxFacet(x, y, cs); gx = f[0]; gy = f[1]; }
      else if (S && SFX.light === 1) { gx = (BF(x + 1, y) - BF(x - 1, y)) / (2 * cs); gy = (BF(x, y + 1) - BF(x, y - 1)) / (2 * cs); }
      const nx = -gx * ex, ny = -gy * ex;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const shade = ((-0.5 * nx - 0.5 * ny + 0.7071) * inv) / 0.7071;
      const steep = Math.sqrt(gx * gx + gy * gy); // tan(slope)
      let r, g, b;
      if (vmode === 'height') {
        if (CT.hmode === 'grey') { const v = clamp((h + HR.deep) / (HR.top + HR.deep), 0, 1) * 235 + 10; const m = clamp(0.82 + 0.18 * shade, 0.6, 1.1); r = g = b = v * m; if (h < 0) { r *= 0.86; g *= 0.92; } }
        else { const hq = CT.hmode === 'bands' ? (Math.floor(h / CT.step) + 0.5) * CT.step : h; const o = hypsoAt(hq), m = clamp(0.78 + 0.26 * shade, 0.6, 1.14); r = HB[o] * m; g = HB[o + 1] * m; b = HB[o + 2] * m; }
      } else if (h < 0) {
        const k = hypsoIndex(h); const m = 0.93 + 0.07 * shade;
        if (vmode === 'biome') { r = 79 * m; g = 134 * m; b = 184 * m; } else if (S) { const w = sfxWater(BF ? Math.min(-0.5, BF(x, y) - sea) : h, cs); r = w[0] * m; g = w[1] * m; b = w[2] * m;
          if (SFX.foam > 0 && sfxShore(x, y, SFX.foam, false)) { r = lerp(r, SFX.foamRGB[0], 0.85); g = lerp(g, SFX.foamRGB[1], 0.85); b = lerp(b, SFX.foamRGB[2], 0.85); } }
        else { r = HYPSO[k] * m; g = HYPSO[k+1] * m; b = HYPSO[k+2] * m; }
      } else {
        const o4 = ((y - y0) * bw + x - x0) * 4; let bc0 = BL[o4], bc1 = BL[o4 + 1], bc2 = BL[o4 + 2], pf = BL[o4 + 3];
        if (bc0 + bc1 + bc2 === 0) {
          const c = BIOME_RGB[groundBiome(i)];
          bc0 = c[0];
          bc1 = c[1];
          bc2 = c[2];
          pf = biome[i] ? 1 : 0;
        }
        const m = S && SFX.light === 1 ? sfxCel(shade) : clamp(0.42 + 0.62 * shade, 0.32, 1.28);
        if (vmode === 'biome') { const w = 0.35 * (1 - pf); r = lerp(bc0, 255, w); g = lerp(bc1, 255, w); b = lerp(bc2, 255, w); }
        else { const k = hypsoIndex(h); const t = 0.12 + 0.58 * pf; r = lerp(HYPSO[k], bc0, t); g = lerp(HYPSO[k+1], bc1, t); b = lerp(HYPSO[k+2], bc2, t); }
        // bare rock on steep slopes (> ~35°)
        const rock = smooth((steep - 0.55) / 0.5) * (1-smooth((h-1500)/900)) * (vmode === 'biome' ? 0.5 : 0.85);
        if (rock > 0) { r = lerp(r, 128, rock); g = lerp(g, 120, rock); b = lerp(b, 112, rock); }
        r *= m; g *= m; b *= m; if (S && SFX.light === 1 && m < 0.8) { r *= SFX_SHADOW[0]; g *= SFX_SHADOW[1]; b *= SFX_SHADOW[2]; }
        if (S && SFX.ink > 0) { if (sfxShore(x, y, SFX.ink, true)) { r = SFX.inkRGB[0]; g = SFX.inkRGB[1]; b = SFX.inkRGB[2]; } }
        else if (vmode === 'map' && (hl < sea || hr < sea || hu < sea || hd < sea)) { r = 238; g = 222; b = 171; }
      }
      if(!S&&vmode==='map'){
        const grain=((Math.imul(i^(i>>>7),1597334677)>>>24)/255-.5)*(h<0?5:19);
        const haze=h>0?Math.max(0,.7-shade)*14:0;
        r+=grain;g+=grain+haze;b+=grain+1.7*haze;
      }
      if (S) { const q = sfxGrade(r, g, b, x, y, Math.atan2(gy, gx) + 1.5708); r = q[0]; g = q[1]; b = q[2]; }
      const o = i * 4; d[o] = r; d[o+1] = g; d[o+2] = b; d[o+3] = 255;
    }
  }
}
// "Relief" style: natural ground colours under a soft key light from the north-west, a cool fill and sky light,
// hollows a little darker and crests lighter, and a depth gradient at sea from turquoise shallows to navy deeps.
function recolorRelief(x0, y0, x1, y1, d, lakesNow){
  const BL = biomeBlendRect(x0, y0, x1, y1, blendNat), bw = x1 - x0;
  const cs = meta.km * 1000 / N, ex = cs > 20 ? 2.3 : cs > 4 ? 1.4 : 1.05, k3 = cs > 20 ? 2 : 3, lnDeep = Math.log(1 + 3000 / 30), sea = seaLevel(), S = SFX.on, BF = S && (SFX.light === 1 || SFX.bands) ? sfxBlurField(x0, y0, x1, y1) : null;
  for (let y = y0; y < y1; y++) {
    const yu = (y > 0 ? y - 1 : 0) * N, yd = (y < N - 1 ? y + 1 : N - 1) * N, yr = y * N, yu3 = Math.max(0, y - k3) * N, yd3 = Math.min(N - 1, y + k3) * N;
    for (let x = x0; x < x1; x++) {
      const i = yr + x; let h = elev[i], level = sea;
      if (lakesNow) {
        const lv = lakesNow[i];
        if (lv === lv && h < lv) level = lv;
      }
      h -= level;
      let gx = (elev[yr + (x < N - 1 ? x + 1 : x)] - elev[yr + (x > 0 ? x - 1 : x)]) / (2 * cs), gy = (elev[yd + x] - elev[yu + x]) / (2 * cs);
      if (S && SFX.light === 2) { const f = sfxFacet(x, y, cs); gx = f[0]; gy = f[1]; }
      else if (S && SFX.light === 1) { gx = (BF(x + 1, y) - BF(x - 1, y)) / (2 * cs); gy = (BF(x, y + 1) - BF(x, y - 1)) / (2 * cs); }
      const nx = -gx * ex, ny = -gy * ex, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const key = Math.max(0, (-0.5 * nx - 0.5 * ny + 0.707) * inv) / 0.707, fill = Math.max(0, (0.45 * nx - 0.35 * ny + 0.82) * inv);
      let r, g, b;
      if (S && h < 0) {
        const w = sfxWater(BF ? Math.min(-0.5, BF(x, y) - sea) : h, cs), m = 0.96 + 0.05 * Math.min(1, key); r = w[0] * m; g = w[1] * m; b = w[2] * m;
        if (SFX.foam > 0 && sfxShore(x, y, SFX.foam, false)) { r = lerp(r, SFX.foamRGB[0], 0.85); g = lerp(g, SFX.foamRGB[1], 0.85); b = lerp(b, SFX.foamRGB[2], 0.85); }
      } else if (h < 0) {
        const dep = -h, t1 = smooth(dep / (10 + cs * 0.12)), t2 = smooth(Math.log(1 + dep / 30) / lnDeep);
        r = lerp(lerp(104, 40, t1), 13, t2); g = lerp(lerp(192, 118, t1), 40, t2); b = lerp(lerp(192, 156, t1), 82, t2);
        const m = 0.94 + 0.08 * key * (1 - t2); r *= m; g *= m; b *= m;
      } else {
        const bi = bioIdx[i], o4 = ((y - y0) * bw + x - x0) * 4; r = BL[o4]; g = BL[o4 + 1]; b = BL[o4 + 2];
        if (r + g + b === 0) {
          const c = NAT_RGB[groundBiome(i)] || NAT_RGB[7];
          r = c[0];
          g = c[1];
          b = c[2];
        }
        const slope = Math.atan(Math.hypot(gx, gy)) * 57.2958;
        const scree = smooth((slope - 25) / 12) * 0.45, rock = smooth((slope - 36) / 12);
        if (scree > 0) { r = lerp(r, 128, scree); g = lerp(g, 112, scree); b = lerp(b, 88, scree); }
        if (rock > 0) { r = lerp(r, 112, rock); g = lerp(g, 105, rock); b = lerp(b, 97, rock); }
        const nb = (elev[yr + Math.max(0, x - k3)] + elev[yr + Math.min(N - 1, x + k3)] + elev[yu3 + x] + elev[yd3 + x]) * 0.25;
        const hollow = clamp((nb - level - h) / (cs * 1.5 + 4), -1, 1);
        const L = S && SFX.light === 1 ? sfxCel(key) * (0.97 + 0.05 * fill) : (0.2 + 0.74 * key + 0.1 * fill + 0.12 * inv) * (1 - 0.13 * Math.max(0, hollow) + 0.06 * Math.max(0, -hollow));
        r *= L * 1.06; g *= L * 1.04; b *= L * 1.02; if (S && SFX.light === 1 && L < 0.8) { r *= SFX_SHADOW[0]; g *= SFX_SHADOW[1]; b *= SFX_SHADOW[2]; }
        if (bi === 8 && h < 1) { r *= 0.9; g *= 0.9; b *= 0.88; }
        if (S && SFX.ink > 0 && sfxShore(x, y, SFX.ink, true)) { r = SFX.inkRGB[0]; g = SFX.inkRGB[1]; b = SFX.inkRGB[2]; }
      }
      if (S) { const q = sfxGrade(r, g, b, x, y, Math.atan2(gy, gx) + 1.5708); r = q[0]; g = q[1]; b = q[2]; }
      const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
  }
}
function flushBase(){
  if (!dirty) return; let [x0, y0, x1, y1] = dirty; dirty = null; if (x1 <= x0 || y1 <= y0) return;
  bioUpdate(x0, y0, x1, y1);
  // a changed biome tints its neighbourhood through the soft border, so the repaint reaches a little further
  const rc = view === 'height' ? 0 : blendReach(); x0 = Math.max(0, x0 - rc); y0 = Math.max(0, y0 - rc); x1 = Math.min(N, x1 + rc); y1 = Math.min(N, y1 + rc);
  const sv = SFX.on && (view === 'map' || view === 'relief' || view === '3d'), px = sv && SFX.pixel > 1 ? SFX.pixel : 1, fc = sv && SFX.light === 2 ? SFX.facet : 1;
  for (const q of [px, fc]) if (q > 1) { x0 = Math.floor(x0 / q) * q; y0 = Math.floor(y0 / q) * q; x1 = Math.min(N, Math.ceil(x1 / q) * q); y1 = Math.min(N, Math.ceil(y1 / q) * q); }
  recolor(x0, y0, x1, y1); if (fc > 1) sfxFacetFill(x0, y0, x1, y1, baseImg.data); if (px > 1) sfxPixelate(x0, y0, x1, y1, baseImg.data);
  bctx.putImageData(baseImg, 0, 0, x0, y0, x1 - x0, y1 - y0);
}
function bioSync(){ if (dirty) bioUpdate(dirty[0], dirty[1], dirty[2], dirty[3]); else if (!bioIdx || bioIdx.length !== N * N) bioUpdate(0, 0, N, N); }
/** The pixel ratio of the window the 2D map stands in: it may be a second one, on another screen. */
const flatRatio = () => cv.ownerDocument.defaultView?.devicePixelRatio || 1;
function resizeCanvas(){
  const r = cv.getBoundingClientRect();
  const dpr = flatRatio();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width === w && cv.height === h) return;
  cv.width = w;
  cv.height = h;
}
const FIT_SHARE = 0.98; // of the free part of the stage: a narrow rim shows where the map ends
function fit() {
  const {width, height} = stageFree();
  const share = isAroundShown() ? AROUND_FIT : FIT_SHARE;
  const zoom = (Math.min(width, height) / N) * share;
  cam.zoom = zoom > 0 ? zoom : 1;
  cam.x = (width - N * cam.zoom) / 2;
  cam.y = (height - N * cam.zoom) / 2;
  camMoved = false; // the next change of the layout fits the map again
  needsDraw = true;
  updateZoomHud();
}
function toMap(sx, sy){ return [(sx - cam.x) / cam.zoom, (sy - cam.y) / cam.zoom]; }
function toScreen(mx, my){ return [mx * cam.zoom + cam.x, my * cam.zoom + cam.y]; }
function updateZoomHud(){ $('hudZoom').textContent = Math.round(cam.zoom * 100) + '%'; }
const mppNow = () => meta.km * 1000 / N;

function draw(){
  followObjectFrame();
  const at = snappedHover();
  syncLineActions();
  flushBase();
  const dpr = flatRatio();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = cv.getBoundingClientRect(); ctx.clearRect(0, 0, r.width, r.height);
  if (inSketch()) { drawSketch(); return; }
  if(space==="atlas"){paintAtlas();return}
  if (isRegion()) drawLayer('aroundOn', drawSurroundings);
  ctx.imageSmoothingEnabled = cam.zoom < 3 && !(SFX.on && SFX.pixel > 1); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  putBaseAnalysis(ctx, mode2d, {x: cam.x, y: cam.y, size: N * cam.zoom});
  if (refOn && active && active.ref && active.ref.src) {
    if (refImgSrc !== active.ref.src) { refImgSrc = active.ref.src; refImg = new Image(); refImg.onload = () => { needsDraw = true; }; refImg.src = refImgSrc; }
    if (refImg && refImg.complete && refImg.naturalWidth) { const rf = active.ref; ctx.save(); ctx.globalAlpha = 0.55; ctx.imageSmoothingEnabled = true; ctx.drawImage(refImg, cam.x + rf.x * cam.zoom, cam.y + rf.y * cam.zoom, rf.w * cam.zoom, rf.h * cam.zoom); ctx.restore(); }
  }
  drawDetail();
  drawOverlays();
  ctx.strokeStyle = 'rgba(236,248,255,.15)'; ctx.lineWidth = 1; ctx.strokeRect(cam.x - 0.5, cam.y - 0.5, N * cam.zoom + 1, N * cam.zoom + 1);
  drawContours(r);
  const mpp = mppNow();
  // features cut out of the world (zones, rivers) may run past a region's edge: keep them inside the map
  ctx.save(); ctx.beginPath(); ctx.rect(cam.x, cam.y, N * cam.zoom, N * cam.zoom); ctx.clip();
  // structures are dimmed while the «Природа» tab is open
  const dim = tab === 'nature' && tool !== 'select' ? 0.55 : 1;
  drawFeatureLayers(mpp, dim);
  ctx.restore();
  drawCanyonLines();
  if (hlObj) { // the object whose row the pointer rests on, in any of the lists
    const [kind, k] = hlObj.split(':'), o = ({river: rivers, road: roads, cliff: cliffs, canyon: canyons, plot: plots, zone: zones, lake: lakes, veg: vegZones}[kind] || [])[+k], pts = o && (o.course || o.pts);
    if (pts && pts.length > 1) { const closed = kind === 'plot' || kind === 'zone' || kind === 'lake' || kind === 'veg';
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach((q, j) => { const [sx, sy] = toScreen(q[0], q[1]); j ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); if (closed) ctx.closePath();
      ctx.strokeStyle = 'rgba(20,20,20,.75)'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.5; ctx.stroke(); ctx.restore(); }
  }
  drawSelectedRefs();
  drawContourWork();
  drawLinePoints();
  drawWaterPlan();
  drawBiomeMarks();
  drawWaitingDrafts();
  if (draft) drawDraftLine(draft.kind, draft.pts.concat(at ? [[at[0], at[1]]] : []));
  else if ((tool === 'river' || tool === 'canyon') && at) drawJoins(tool, [at]);
  if (tab === 'struct' && showProps && proposals.length) drawProposals();
  const isInSight = recordSight('map');
  pois.forEach((p, i) => {
    const layer = layerOfRecord('pois', p);
    if (!isInSight('pois', p)) return;
    ctx.save();
    ctx.globalAlpha = (isStructPoi(p) ? dim : 1) * layerAlpha(layer);
    drawPoiFootprint(p, i === selectedPoi);
    ctx.restore();
  });
  if (tool === 'town' && at) drawTownDraft();
  drawPoisLayer();
  if (!isRegion()) drawLayer('regionsOn', drawRegions);
  else drawLayer('aroundOn', drawRegionBorder);
  drawHistoryMarks();
  if (regionDrag) {
    const q = squareRect(regionDrag.a, regionDrag.b, SNAPPED_DIGITS); const [sx, sy] = toScreen(q.x, q.y);
    ctx.save(); ctx.fillStyle = 'rgba(224,164,71,.18)'; ctx.fillRect(sx, sy, q.size * cam.zoom, q.size * cam.zoom);
    ctx.strokeStyle = MAPCOL.sel; ctx.lineWidth = 2; ctx.strokeRect(sx, sy, q.size * cam.zoom, q.size * cam.zoom);
    ctx.font = '600 12px "JetBrains Mono", monospace'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
    const lbl = fmtLen(q.size * mpp); ctx.strokeText(lbl, sx + 6, sy + 16); ctx.fillText(lbl, sx + 6, sy + 16); ctx.restore();
  }
  if (sketch) drawLayer('skOverlay', () => drawSketch(true));
  drawWorldComparison();
  drawReview();
  // the picture of the underground draws them itself, by their depth
  if (mode2d !== 'underground') drawLayer('pathsOn', drawCavePlan);
  drawLayer('overlayOn', drawAtlasOverlay);
  drawMapGrid(r);
  drawGuides();
  if (at && tool === 'peak') {
    const P = peakHover(), [sx, sy] = toScreen(at[0], at[1]), rad = P.R / P.mpp * cam.zoom;
    ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(sx, sy - 9); ctx.lineTo(sx + 7, sy + 5); ctx.lineTo(sx - 7, sy + 5); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill(); ctx.strokeStyle = '#1b282c'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
  }
  if (at && BRUSH_TOOLS.includes(tool)) {
    const [sx, sy] = toScreen(at[0], at[1]); const rad = brush.size / 2 * cam.zoom;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
  }
  drawMaskOverlay();
  drawCursorHud();
  drawBrushTarget();
  drawPastMap(r);
  drawScaleBar(r);
}
/** Draws one layer of the 2D map if it is shown, as pale as the person wants it. */
function drawLayer(id, paint, alpha = 1) {
  if (!isLayerShown(id, 'map')) return;
  ctx.save();
  ctx.globalAlpha = alpha * layerAlpha(id);
  paint();
  ctx.restore();
}
function drawFeatureLayers(mpp, dim) {
  const typeOf = (types, id, other) => types.find((type) => type.id === id) || other;
  drawLayer('zonesOn', () => {
    for (const zone of shownRecords('zones', 'map'))
      drawZone(zone, zoneLook(zone), ruleValue(zone, 'name') ? zone.name : '', false);
  });
  drawLayer('rangesOn', drawAreaRanges);
  const hasNames = isLayerShown('namesOn', 'map');
  drawLayer('waterOn', () => {
    for (const {pts, name} of shownRecords('lakes', 'map')) drawZone({pts}, LAKE_TYPE, hasNames ? name : '', false);
  });
  drawLayer('vegOn', () => {
    for (const {pts, name} of shownRecords('vegZones', 'map')) drawZone({pts}, VEG_TYPE, name, false);
    drawFlatPlants(mpp);
  });
  const drawPlots = () => {
    for (const {pts, type, name} of shownRecords('plots', 'map'))
      drawPlot(pts, typeOf(PLOT_TYPES, type, PLOT_TYPES[0]), name, false);
  };
  drawLayer('plotsOn', drawPlots, dim);
  drawLayer('townsOn', drawTowns, dim);
  const drawRoads = () => {
    for (const road of shownRecords('roads', 'map')) drawRoad(road, mpp);
  };
  drawLayer('roadsOn', drawRoads, dim);
  drawLayer('placedOn', () => drawPlaced(mpp), dim);
  drawLayer('waterOn', () => {
    for (const river of shownRecords('rivers', 'map')) drawRiverFeature(river, mpp);
  });
  drawLayer('townsOn', () => drawBridges(mpp));
  drawLayer('roadsOn', () => drawRoadSpans(mpp));
  drawLayer('cliffsOn', () => {
    for (const {pts, side} of shownRecords('cliffs', 'map')) drawCliff(pts, side, false);
  });
}
/** The course of a canyon is only of use to who works on it: the canyon itself is in the ground. */
function drawCanyonLines() {
  if (tool !== 'canyon' && !(tool === 'erase' && tab === 'nature')) return;
  drawLayer('canyonsOn', () => {
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(150,78,28,.75)';
    ctx.lineWidth = 1.5;
    for (const {course} of shownRecords('canyons', 'map')) {
      ctx.beginPath();
      course.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(x, y)));
      ctx.stroke();
    }
  });
}
/** A line or an outline that is not finished, with the values of the brush. */
function drawDraftLine(kind, pts) {
  if (kind === 'drafting') {
    drawGuideDraft(pts);
    return;
  }
  const mpp = mppNow();
  if (kind === 'zone') drawZone({pts}, ZONE_TYPES[brush.zoneType], '', true);
  if (kind === 'lake') drawZone({pts}, LAKE_TYPE, '', true);
  if (kind === 'veg') drawZone({pts}, VEG_TYPE, '', true);
  else if (kind === 'crest') drawCrestDraft(pts);
  else if (kind === 'plot') drawPlot(pts, PLOT_TYPES[brush.plotType], '', true);
  else if (kind === 'cliff') {
    drawCliff(smoothPath(pts), brush.cliffSide, false);
    drawVertices(pts);
  } else if (kind === 'canyon') {
    drawCanyonDraft(smoothPath(pts));
    drawVertices(pts);
    drawJoins('canyon', pts);
  } else if (kind === 'river') {
    drawLine(smoothPath(pts), 'river', brush.riverW / mpp, false, 'river');
    drawVertices(pts);
    drawJoins('river', pts);
  } else if (kind === 'road' && brush.roadWay === 'curve') {
    drawLine(smoothPath(pts), kind, brush.roadW / mpp, false);
    drawVertices(pts);
  } else drawLine(pts, kind, brush.roadW / mpp, true);
}
function drawScaleBar(r){
  const mpp = mppNow(); const meters = 110 / cam.zoom * mpp;
  const pow = Math.pow(10, Math.floor(Math.log10(meters)));
  const nice = [1, 2, 5, 10].map(k => k * pow).reduce((a, b) => Math.abs(b - meters) < Math.abs(a - meters) ? b : a);
  const px = nice / mpp * cam.zoom; const x = (r.width - px)/2, y = r.height - 30;
  if(r.width<580)return; ctx.save();ctx.shadowBlur=3;ctx.shadowColor='#081722';
  ctx.fillStyle = '#fff4da'; ctx.fillRect(x, y, px, 2); ctx.fillRect(x, y - 4, 1.5, 7); ctx.fillRect(x + px - 1.5, y - 4, 1.5, 7);
  ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace'; ctx.textAlign = 'center';
  ctx.fillText(nice >= 1000 ? (nice / 1000) + ' км' : nice + ' м', x + px / 2, y - 5); ctx.restore();
}
/* ================= Contour lines (горизонтали) =================
   Marching squares over 64-cell chunks, cached as Path2D in map coordinates. Zoomed out, a chunk samples every 2^L-th
   cell (box-averaged), so the cost per screen stays flat. Edits drop the chunks they touch (markDirty → ctInvalidate). */
const CT = {on: false, step: 50, labels: true, hmode: 'bands', detail: true, flat: false};
try { const s = JSON.parse(localStorage.getItem('kartograf.contours') || 'null'); if (s && typeof s === 'object') Object.assign(CT, s); } catch {}
function saveCT(){ try { localStorage.setItem('kartograf.contours', JSON.stringify(CT)); } catch {} }
var CT_CH = 64, ctCache = new Map();
function ctInvalidate(x0, y0, x1, y1){ if (!ctCache || !ctCache.size) return; for (const [k, v] of ctCache) if (v.x0 <= x1 && v.x1 >= x0 && v.y0 <= y1 && v.y1 >= y0) ctCache.delete(k); }
function ctChunk(L, cx, cy, step, single){
  const key = L + ':' + cx + ':' + cy + ':' + (single !== undefined ? 'T' + single : step);
  const hit = ctCache.get(key); if (hit) return hit;
  const s = 1 << L, gx0 = cx * CT_CH * s, gy0 = cy * CT_CH * s, m = CT_CH + 1, H = new Float32Array(m * m);
  const hs = s >> 1, st = s >= 8 ? 2 : 1;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const x = Math.min(N - 1, gx0 + i * s), y = Math.min(N - 1, gy0 + j * s);
    if (s === 1) { H[j * m + i] = elev[y * N + x]; continue; }
    let acc = 0, cnt = 0;
    for (let yy = Math.max(0, y - hs); yy <= Math.min(N - 1, y + hs); yy += st) for (let xx = Math.max(0, x - hs); xx <= Math.min(N - 1, x + hs); xx += st) { acc += elev[yy * N + xx]; cnt++; }
    H[j * m + i] = acc / cnt;
  }
  const P = {minor: new Path2D(), major: new Path2D(), sea: new Path2D(), coast: new Path2D(), one: new Path2D()};
  // the coast has a line of its own where the sea level is between the heights of two lines
  const sea = seaLevel(), isSeaBetween = single === undefined && sea % step !== 0;
  let nMinor = 0, nMajor = 0, nCells = 0; const lab = new Map(), ccx = gx0 + CT_CH * s / 2, ccy = gy0 + CT_CH * s / 2;
  for (let j = 0; j < CT_CH; j++) {
    if (gy0 + j * s >= N - 1) break;
    for (let i = 0; i < CT_CH; i++) {
      if (gx0 + i * s >= N - 1) break;
      const a = H[j * m + i], b = H[j * m + i + 1], c = H[(j + 1) * m + i + 1], d = H[(j + 1) * m + i]; nCells++;
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d); let k0, k1;
      if (single !== undefined) { if (!(single > lo && single <= hi)) continue; k0 = k1 = 0; }
      else { k0 = Math.floor(lo / step) + 1; k1 = Math.floor(hi / step); if (k1 * step >= hi) k1--; if (isSeaBetween && sea > lo && sea < hi) k1++; if (k0 > k1) continue; }
      const X = gx0 + i * s + 0.5, Y = gy0 + j * s + 0.5;
      for (let k = k0; k <= k1; k++) {
        const v = single !== undefined ? single : isSeaBetween && k === k1 && sea > lo && sea < hi ? sea : k * step;
        const idx = (a > v ? 8 : 0) | (b > v ? 4 : 0) | (c > v ? 2 : 0) | (d > v ? 1 : 0); if (idx === 0 || idx === 15) continue;
        const T = () => [X + s * (v - a) / (b - a), Y], R = () => [X + s, Y + s * (v - b) / (c - b)], B = () => [X + s * (v - d) / (c - d), Y + s], Lf = () => [X, Y + s * (v - a) / (d - a)];
        // under water only every fifth line (depth soundings), without labels — the sea floor is not what is being edited
        if (single === undefined && v < sea && k % 5 !== 0) continue;
        const path = single !== undefined ? P.one : v === sea ? P.coast : v < sea ? P.sea : (k % 5 === 0 ? P.major : P.minor);
        const seg = (p, q) => {
          path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]);
          if (path === P.minor) nMinor++; else if (path === P.major) nMajor++;
          if (single === undefined && k % 5 === 0 && v > sea) { const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, dd = (mx - ccx) ** 2 + (my - ccy) ** 2, cur = lab.get(v);
            if (!cur || dd < cur.d) lab.set(v, {d: dd, x: mx, y: my, a: Math.atan2(q[1] - p[1], q[0] - p[0]), v}); }
        };
        const ctr = (a + b + c + d) / 4 > v;
        switch (idx) {
          case 1: case 14: seg(Lf(), B()); break;
          case 2: case 13: seg(B(), R()); break;
          case 3: case 12: seg(Lf(), R()); break;
          case 4: case 11: seg(T(), R()); break;
          case 6: case 9: seg(T(), B()); break;
          case 7: case 8: seg(T(), Lf()); break;
          case 5: if (ctr) { seg(T(), Lf()); seg(B(), R()); } else { seg(T(), R()); seg(Lf(), B()); } break;
          case 10: if (ctr) { seg(T(), R()); seg(Lf(), B()); } else { seg(T(), Lf()); seg(B(), R()); } break;
        }
      }
    }
  }
  // where nearly every cell carries a thin line the map turns grey: keep only the bold ones there
  const out = {x0: gx0, y0: gy0, x1: gx0 + CT_CH * s, y1: gy0 + CT_CH * s, ...P, dense: nMinor > nCells * 0.45, denseMajor: nMajor > nCells * 0.45, labels: [...lab.values()]};
  if (ctCache.size > 4000) ctCache.clear();
  ctCache.set(key, out); return out;
}
// what contour overlay the current tool wants: the terrace tool shows its own steps, «Выровнять» its target level
function ctWanted(){
  if (view === '3d' || inSketch()) return null;
  if (tool === 'terrace') return {step: brush.terraceStep, color: '#d9822b', tool: true};
  const base = isLayerShown('ctOn', 'map') ? {step: CT.step, labels: CT.labels} : null;
  if (tool === 'flatten' && (!brush.isFirstTouch || stroke)) return Object.assign(base || {step: 0}, {single: brush.flatH});
  return base;
}
function drawContours(r){
  const want = ctWanted(); if (!want) return;
  let L = 0; while ((1 << L) * cam.zoom < 1.25 && L < 7) L++;
  const s = 1 << L, span = CT_CH * s, nc = Math.ceil(N / span);
  const [mx0, my0] = toMap(0, 0), [mx1, my1] = toMap(r.width, r.height);
  const cx0 = Math.max(0, Math.floor(mx0 / span)), cy0 = Math.max(0, Math.floor(my0 / span));
  const cx1 = Math.min(nc - 1, Math.floor(mx1 / span)), cy1 = Math.min(nc - 1, Math.floor(my1 / span));
  const chunks = []; let built = 0, missing = false;
  const step = want.step > 0 ? want.step : 0;
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const key = L + ':' + cx + ':' + cy + ':' + step;
    if (step) { if (!ctCache.has(key) && built > 70) { missing = true; continue; } if (!ctCache.has(key)) built++; chunks.push(ctChunk(L, cx, cy, step)); }
  }
  const z = cam.zoom, hv = view === 'height';
  ctx.save(); ctx.beginPath(); ctx.rect(cam.x, cam.y, N * z, N * z); ctx.clip();
  ctx.translate(cam.x, cam.y); ctx.scale(z, z); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (step) {
    const col = want.color || (hv ? 'rgba(40,30,20,' : 'rgba(74,48,22,');
    const solid = !!want.color;
    for (const c of chunks) { if (c.dense) continue; ctx.strokeStyle = solid ? want.color : col + '.42)'; ctx.globalAlpha = solid ? 0.8 : 1; ctx.lineWidth = (solid ? 1.2 : 0.8) / z; ctx.stroke(c.minor); }
    for (const c of chunks) { if (c.denseMajor) continue; ctx.strokeStyle = solid ? want.color : col + '.7)'; ctx.globalAlpha = 1; ctx.lineWidth = (solid ? 1.6 : 1.35) / z; ctx.stroke(c.major); }
    ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(25,70,120,.3)'; ctx.lineWidth = 0.8 / z; if (!want.tool) for (const c of chunks) ctx.stroke(c.sea);
    ctx.strokeStyle = 'rgba(15,35,60,.75)'; ctx.lineWidth = 1.3 / z; for (const c of chunks) ctx.stroke(c.coast);
  }
  if (want.single !== undefined) {
    const one = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) one.push(ctChunk(L, cx, cy, 0, want.single));
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 4 / z; for (const c of one) ctx.stroke(c.one);
    ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]); for (const c of one) ctx.stroke(c.one); ctx.setLineDash([]);
  }
  ctx.restore();
  if (step && want.labels && !want.tool) {
    ctx.save(); ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const placed = [];
    for (const c of chunks) for (const lb of c.labels) {
      const [sx, sy] = toScreen(lb.x, lb.y); if (sx < 20 || sy < 20 || sx > r.width - 20 || sy > r.height - 20) continue;
      if (placed.some(p => Math.abs(p[0] - sx) < 90 && Math.abs(p[1] - sy) < 40)) continue; placed.push([sx, sy]);
      let a = lb.a; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a); const t = Math.round(lb.v) + '';
      ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(255,252,244,.92)'; ctx.strokeText(t, 0, 0); ctx.fillStyle = lb.v < seaLevel() ? '#1d4f80' : '#5a3a18'; ctx.fillText(t, 0, 0); ctx.restore();
    }
    ctx.restore();
  }
  if (missing) needsDraw = true;
}
// height under the cursor next to the brush, so the numbers are where the eyes are
const RELIEF_TOOLS = ['terrain', 'raise', 'peak', 'smooth', 'rough', 'erode', 'terrace', 'flatten', 'cliff', 'canyon'];
function drawCursorHud(){
  if (!hover || !RELIEF_TOOLS.includes(tool)) return;
  const x = Math.floor(hover[0]), y = Math.floor(hover[1]); if (x < 0 || y < 0 || x >= N || y >= N) return;
  const mpp = mppNow(), i = y * N + x, h = elev[i];
  const hl = elev[y * N + Math.max(0, x - 1)], hr = elev[y * N + Math.min(N - 1, x + 1)], hu = elev[Math.max(0, y - 1) * N + x], hd = elev[Math.min(N - 1, y + 1) * N + x];
  const sl = Math.atan(Math.hypot((hr - hl) / (2 * mpp), (hd - hu) / (2 * mpp))) * 57.2958;
  let t = `${Math.round(h)} м · ${Math.round(sl)}°`;
  if (tool === 'flatten' && (!brush.isFirstTouch || stroke)) t += `  →  ${Math.round(brush.flatH)} м`;
  if (tool === 'terrain') t += `  →  ${Math.round(targetHeight())} м`;
  if (tool === 'terrace') t += `  · ступень ${brush.terraceStep} м`;
  if (tool === 'peak') { const P = peakHover(); t += `  →  ${brush.peakH} м, основание ≈ ${Math.round(P.base)} м, подножие ${fmtLen(P.R * 2)}`; }
  if (tool === 'terrain' || tool === 'raise') t += `  · кисть ${fmtLen(brush.size * mppNow())}`;
  const [sx, sy] = toScreen(hover[0], hover[1]); const off = (BRUSH_TOOLS.includes(tool) ? brush.size / 2 * cam.zoom : 0) + 12;
  ctx.save(); ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace'; const w = ctx.measureText(t).width + 12;
  const bx = sx + off * 0.72, by = sy + off * 0.72;
  ctx.fillStyle = 'rgba(20,28,32,.82)'; ctx.beginPath(); ctx.roundRect(bx, by, w, 20, 5); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(t, bx + 6, by + 10.5); ctx.restore();
}

// river styles: brooks thin and light, mountain rivers a little bolder, calm rivers as before, navigable ones dark and wide
const RIVER_STYLE = {stream: {min: 0.8, halo: 0, col: '#5aa7e3'}, mountain: {min: 1.15, halo: 1, col: '#4a9be0'}, river: {min: 1.6, halo: 2, col: '#3d8fd1'}, navigable: {min: 2.3, halo: 2.5, col: '#2c79bf'}};
/** @param {?number[]} [widths] of every point in cells of the map, for a watercourse that is not even */
function drawLine(pts, kind, widthPx, isDraft, rkind, widths = null){
  if (pts.length < 1) return;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
  pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  const rs = kind === 'river' ? RIVER_STYLE[rkind] || RIVER_STYLE.river : null;
  const w = Math.max(rs ? rs.min : 1.4, widthPx * cam.zoom);
  const places = widths && pts.map((p) => toScreen(p[0], p[1]));
  /** @param {(width: number) => number} sizeOf the width of this pass for a width of the water */
  const paint = (sizeOf) => {
    if (!widths) {
      ctx.lineWidth = sizeOf(w);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = ctx.strokeStyle;
    traceRibbon(ctx, places, widths.map((width) => sizeOf(Math.max(rs.min, width * cam.zoom))));
    ctx.fill();
  };
  if (rs) {
    if (rkind === 'stream' && cam.zoom < 0.6) ctx.globalAlpha = 0.7;
    if (rs.halo) {
      ctx.strokeStyle = 'rgba(16,40,70,.35)';
      paint((size) => size + rs.halo);
    }
    if (w > 4) {
      ctx.strokeStyle = 'rgba(89,120,85,.48)';
      paint((size) => size + Math.min(size * 0.35, 16));
      ctx.strokeStyle = STYLE.palette.shallow;
      paint((size) => size);
      ctx.strokeStyle = STYLE.palette.deep;
      ctx.globalAlpha *= 0.53;
      paint((size) => size * 0.78);
      if (w > 10) drawRipples(pts, w);
    } else {
      ctx.strokeStyle = SFX.on ? STYLE.palette.shallow : rs.col;
      paint((size) => size);
    }
  } else {
    ctx.strokeStyle = 'rgba(255,248,230,.85)';
    ctx.lineWidth = w + 2.5;
    ctx.stroke();
    ctx.strokeStyle = '#6e4a2a';
    ctx.lineWidth = w;
    ctx.setLineDash([Math.max(4, w * 2.5), Math.max(3, w * 1.5)]);
    ctx.stroke();
  }
  if (isDraft) drawVertices(pts);
  ctx.restore();
}
// rings where a drafted river or canyon will join an existing one, with what it becomes
function drawJoins(kind, pts){
  const ends = [pts[0], pts[pts.length - 1]]; if (pts.length < 2) ends.pop();
  ctx.save(); ctx.font = '600 12px "Barlow", system-ui, sans-serif';
  ends.forEach((e, k) => { const j = e && joinAt(kind, e[0], e[1]); if (!j) return; const [sx, sy] = toScreen(j.x, j.y);
    ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#1f6fb5'; ctx.stroke();
    const other = pts.length >= 2 ? pts[k ? 0 : pts.length - 1] : null, hj = elev[clamp(Math.floor(j.y), 0, N - 1) * N + clamp(Math.floor(j.x), 0, N - 1)];
    const ho = other ? elev[clamp(Math.floor(other[1]), 0, N - 1) * N + clamp(Math.floor(other[0]), 0, N - 1)] : hj + 1;
    const t = !other ? 'развилка' : ho >= hj ? (kind === 'river' ? 'приток' : 'боковой каньон') : (kind === 'river' ? 'рукав' : 'ответвление');
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(t, sx + 10, sy - 8); ctx.fillStyle = '#fff'; ctx.fillText(t, sx + 10, sy - 8); });
  ctx.restore();
}
function drawCanyonDraft(pts){
  if (pts.length < 1) return; const mpp = mppNow();
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
  pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  ctx.strokeStyle = 'rgba(150,78,28,.3)'; ctx.lineWidth = Math.max(6, brush.canyonTop / mpp * cam.zoom); ctx.stroke();
  ctx.strokeStyle = 'rgba(32,86,150,.6)'; ctx.lineWidth = Math.max(2, brush.canyonFloor / mpp * cam.zoom); ctx.stroke();
  if (pts.length >= 2) { // which way the floor runs down
    const [ax, ay] = toScreen(...pts[pts.length - 2]), [bx, by] = toScreen(...pts[pts.length - 1]); const a = Math.atan2(by - ay, bx - ax);
    ctx.fillStyle = '#20568f'; ctx.beginPath(); ctx.moveTo(bx + Math.cos(a) * 10, by + Math.sin(a) * 10); ctx.lineTo(bx + Math.cos(a + 2.5) * 9, by + Math.sin(a + 2.5) * 9); ctx.lineTo(bx + Math.cos(a - 2.5) * 9, by + Math.sin(a - 2.5) * 9); ctx.fill();
  }
  drawVertices(pts);
  const [lx, ly] = toScreen(...pts[pts.length - 1]); const t = `−${brush.canyonDepth} м · ${fmtLen(brush.canyonTop)}`;
  ctx.font = '600 11.5px "JetBrains Mono", monospace'; const w = ctx.measureText(t).width + 10;
  ctx.fillStyle = 'rgba(20,28,32,.82)'; ctx.beginPath(); ctx.roundRect(lx + 12, ly - 26, w, 19, 5); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(t, lx + 17, ly - 16);
  ctx.restore();
}
function drawVertices(pts){ ctx.setLineDash([]); for (const p of pts) { const [sx, sy] = toScreen(p[0], p[1]); ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); } }
// cartographic cliff symbol: crest line with ticks pointing downhill
function drawCliff(pts, side, isDraft){
  if (pts.length < 2) { if (isDraft) drawVertices(pts); return; }
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const sp = pts.map(p => toScreen(p[0], p[1]));
  ctx.beginPath(); sp.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 4.5; ctx.stroke();
  ctx.strokeStyle = '#3a2b22'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); let carry = 0; const step = 7;
  for (let k = 0; k < sp.length - 1; k++) {
    const [ax, ay] = sp[k], [bx, by] = sp[k + 1]; const dx = bx - ax, dy = by - ay; const len = Math.hypot(dx, dy); if (len < 0.01) continue;
    const lx = side * (-dy / len), ly = side * (dx / len); // low-side normal
    let t = carry; while (t < len) { const px = ax + dx * t / len, py = ay + dy * t / len; ctx.moveTo(px, py); ctx.lineTo(px + lx * 6, py + ly * 6); t += step; }
    carry = t - len;
  }
  ctx.strokeStyle = '#3a2b22'; ctx.lineWidth = 1.3; ctx.stroke();
  if (isDraft) drawVertices(pts);
  ctx.restore();
}
function drawPlot(pts, type, name, isDraft){
  if (pts.length < 2) { if (isDraft) drawVertices(pts); return; }
  ctx.save(); ctx.beginPath();
  pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  ctx.closePath();
  const c = hex(type.color); ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.28)`; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = type.color; ctx.lineWidth = 1.6; ctx.setLineDash([6, 3]); ctx.stroke(); ctx.setLineDash([]);
  if (name && cam.zoom * N > 260) {
    let cx = 0, cy = 0, x0 = Infinity, x1 = -Infinity; for (const p of pts) { cx += p[0]; cy += p[1]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } cx /= pts.length; cy /= pts.length;
    const [sx, sy] = toScreen(cx, cy);
    ctx.font = '600 12px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // label only plots that are wide enough on screen to hold it
    if ((x1 - x0) * cam.zoom > ctx.measureText(name).width + 10) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.88)'; ctx.strokeText(name, sx, sy); ctx.fillStyle = '#1b282c'; ctx.fillText(name, sx, sy); }
  }
  if (isDraft) drawVertices(pts);
  ctx.restore();
}
// zone (climate belt, region border): dashed outline in the zone colour, a faint wash, the name in spaced capitals
function drawZone({pts, outline, holes = []}, type, name, isDraft){
  if (pts.length < 2) { if (isDraft) drawVertices(pts); return; }
  ctx.save(); ctx.beginPath();
  pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  ctx.closePath(); const c = hex(type.color);
  for (const ring of holes) {
    ring.forEach((point, k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(...point)));
    ctx.closePath();
  }
  if (outline) { // a planned region: dashed frame, its name in the corner
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = type.color; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    if (name && cam.zoom * N > 260) { let x0 = Infinity, y0 = Infinity; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); } const [sx, sy] = toScreen(x0, y0);
      ctx.font = '600 12px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.88)'; ctx.strokeText(name, sx, sy - 3); ctx.fillStyle = type.color; ctx.fillText(name, sx, sy - 3); }
    ctx.restore(); return;
  }
  if(type!==LAKE_TYPE||isDraft||tool==='lake'||view==='height'){
  ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.09)`; ctx.fill('evenodd');
  const {outlineLook = 'dash'} = type; // chosen for an area; everything else is dashed
  if (outlineLook !== 'none') {
    const width = outlineLook === 'bold' ? 4.5 : 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = width + 2;
    ctx.stroke();
    ctx.strokeStyle = type.color;
    ctx.lineWidth = width;
    if (outlineLook === 'dash') ctx.setLineDash([9, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  }
  if (name) {
    let cx = 0, cy = 0, x0 = Infinity, x1 = -Infinity; for (const p of pts) { cx += p[0]; cy += p[1]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } cx /= pts.length; cy /= pts.length;
    const [sx, sy] = toScreen(cx, cy); const label = name.toUpperCase();
    ctx.font = '700 14px "Barlow Condensed", "Arial Narrow", sans-serif'; try { ctx.letterSpacing = '2.5px'; } catch {}
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ((x1 - x0) * cam.zoom > ctx.measureText(label).width + 16) { ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.strokeText(label, sx, sy); ctx.fillStyle = type.color; ctx.fillText(label, sx, sy); }
    try { ctx.letterSpacing = '0px'; } catch {}
  }
  if (isDraft) drawVertices(pts);
  ctx.restore();
}
// larger objects are drawn to scale under their symbol: a ring as its footprint on the ground, an island as its shadow
function drawPoiFootprint(p, sel){
  const mpp = mppNow(), dpx = (p.d || 0) / mpp * cam.zoom; if (dpx < 4) return;
  const [sx, sy] = toScreen(p.x, p.y); ctx.save();
  if (STRUCT.has(p.type)) {
    const az = (p.az || 0) * Math.PI / 180, A = (p.arc || 360) * Math.PI / 180;
    const half = dpx / 2 * (A >= Math.PI ? 1 : Math.sin(A / 2)), w = Math.max(2, (p.t || 30) / mpp * cam.zoom);
    const dx = Math.sin(az) * half, dy = -Math.cos(az) * half;
    ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(sx - dx, sy - dy); ctx.lineTo(sx + dx, sy + dy);
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = w + 3; ctx.stroke(); ctx.strokeStyle = sel ? MAPCOL.sel : '#5a4636'; ctx.lineWidth = w; ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(sx, sy, dpx / 2, 0, Math.PI * 2);
    if (p.type === 'skyisle') { ctx.fillStyle = 'rgba(134,191,226,.22)'; ctx.fill(); ctx.strokeStyle = sel ? MAPCOL.sel : '#2f6f9e'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(); }
    else if (p.type === 'oasis') { ctx.fillStyle = 'rgba(70,140,80,.30)'; ctx.fill(); ctx.beginPath(); ctx.arc(sx, sy, dpx * 0.22, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,138,179,.75)'; ctx.fill(); }
    else { ctx.strokeStyle = sel ? MAPCOL.sel : 'rgba(36,49,58,.45)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.stroke(); }
  }
  ctx.restore();
}
function poiGlyph(c, type, x, y, s){
  c.beginPath();
  switch (type) {
    case 'ring': c.arc(x, y, s * 1.05, 0, Math.PI * 2); c.moveTo(x + s * 0.5, y); c.arc(x, y, s * 0.5, 0, Math.PI * 2); break;
    case 'arch': c.moveTo(x - s, y + s); c.lineTo(x - s, y); c.arc(x, y, s, Math.PI, 0); c.lineTo(x + s, y + s); c.moveTo(x - s * 0.45, y + s); c.lineTo(x - s * 0.45, y); c.arc(x, y, s * 0.45, Math.PI, 0); c.lineTo(x + s * 0.45, y + s); break;
    case 'skyisle': c.moveTo(x - s * 1.1, y - s * 0.55); c.lineTo(x + s * 1.1, y - s * 0.55); c.lineTo(x + s * 0.3, y + s * 0.3); c.lineTo(x, y + s * 1.15); c.lineTo(x - s * 0.35, y + s * 0.35); c.closePath(); break;
    case 'oasis': c.moveTo(x, y - s * 1.1); c.bezierCurveTo(x + s * 1.1, y + s * 0.1, x + s * 0.6, y + s, x, y + s); c.bezierCurveTo(x - s * 0.6, y + s, x - s * 1.1, y + s * 0.1, x, y - s * 1.1); break;
    case 'techruin': c.moveTo(x, y - s * 1.15); c.lineTo(x + s, y); c.lineTo(x, y + s * 1.15); c.lineTo(x - s, y); c.closePath(); break;
    case 'rockcity': c.moveTo(x - s * 1.1, y + s); c.lineTo(x - s * 0.7, y - s * 0.9); c.lineTo(x + s * 0.7, y - s * 0.9); c.lineTo(x + s * 1.1, y + s); c.closePath(); break;
    case 'outpost': c.moveTo(x - s * 0.6, y + s * 1.1); c.lineTo(x - s * 0.6, y - s * 1.1); c.lineTo(x + s, y - s * 0.6); c.lineTo(x - s * 0.6, y - s * 0.1); c.closePath(); break;
    case 'city': c.rect(x - s, y - s, s * 2, s * 2); break;
    case 'village': c.arc(x, y, s * 0.8, 0, Math.PI * 2); break;
    case 'castle': c.moveTo(x - s, y + s); c.lineTo(x - s, y - s); c.lineTo(x - s * 0.5, y - s); c.lineTo(x - s * 0.5, y - s * 0.5); c.lineTo(x + s * 0.5, y - s * 0.5); c.lineTo(x + s * 0.5, y - s); c.lineTo(x + s, y - s); c.lineTo(x + s, y + s); c.closePath(); break;
    case 'temple': c.moveTo(x, y - s * 1.2); c.lineTo(x + s, y + s); c.lineTo(x - s, y + s); c.closePath(); break;
    case 'ruins': c.moveTo(x - s, y + s); c.lineTo(x - s, y - s * 0.3); c.lineTo(x - s * 0.2, y - s); c.lineTo(x + s * 0.3, y - s * 0.2); c.lineTo(x + s, y - s * 0.6); c.lineTo(x + s, y + s); c.closePath(); break;
    case 'cave': c.arc(x, y + s * 0.6, s, Math.PI, 0); c.closePath(); break;
    case 'port': c.arc(x, y - s * 0.4, s * 0.45, 0, Math.PI * 2); c.moveTo(x, y); c.lineTo(x, y + s); c.moveTo(x - s, y + s * 0.2); c.quadraticCurveTo(x, y + s * 1.6, x + s, y + s * 0.2); break;
    case 'tower': c.rect(x - s * 0.45, y - s * 1.2, s * 0.9, s * 2.2); break;
    case 'camp': c.moveTo(x - s, y + s); c.lineTo(x, y - s); c.lineTo(x + s, y + s); c.moveTo(x, y + s); c.lineTo(x, y + s * 0.2); break;
    case 'label': c.moveTo(x - s, y + s * 0.6); c.lineTo(x + s, y + s * 0.6); c.moveTo(x - s * 0.6, y - s * 0.6); c.lineTo(x + s * 0.6, y - s * 0.6); break;
    case 'peak': c.moveTo(x - s * 1.15, y + s * 0.85); c.lineTo(x - s * 0.2, y - s * 1.05); c.lineTo(x + s * 0.3, y - s * 0.15); c.lineTo(x + s * 0.62, y - s * 0.5); c.lineTo(x + s * 1.15, y + s * 0.85); c.closePath(); break;
    case 'landmark': c.moveTo(x - s * 0.7, y + s); c.lineTo(x - s * 0.45, y - s * 0.55); c.quadraticCurveTo(x - s * 0.1, y - s * 1.3, x + s * 0.45, y - s * 0.75); c.lineTo(x + s * 0.75, y + s); c.closePath(); c.moveTo(x - s * 1.2, y + s); c.lineTo(x + s * 1.2, y + s); break;
    default: for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5; const rr = k % 2 ? s * 0.45 : s * 1.15; const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; k ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath();
  }
}
// label priority: big places first, small ones appear as you zoom in; labels never overlap
const POI_TIER = {city: 1, port: 1, rockcity: 1, ring: 1, castle: 1, village: 2, oasis: 2, temple: 2, arch: 2, skyisle: 2, techruin: 2, tower: 2, ruins: 3, outpost: 3, camp: 3, cave: 3, special: 3, peak: 2, landmark: 3, label: 1};
const TIER_ZOOM = [0, 260, 1100, 1900];
function poiFont(){return cam.zoom*N<500?'bold 11px Georgia,serif':'bold 15px Georgia,serif'}
function drawPoisLayer(){
  const areNamesShown = isLayerShown('namesOn', 'map');
  // a settlement that is big enough on the screen needs no sign of itself
  const isInPlan = (p) =>
    townMarker(p) &&
    shownRecords('towns', 'map').some(
      ({outline}) =>
        outline && townBounds(outline).span * cam.zoom > 80 && pointInPoly(p.x, p.y, outline),
    );
  const isInSight = recordSight('map');
  const shown = (p) =>
    isInSight('pois', p) && !(tool !== 'poi' && isInPlan(p));
  const order = pois.map((p, i) => i).filter(i => shown(pois[i])).sort((a, b) => (a === selectedPoi ? -1 : b === selectedPoi ? 1 : (POI_TIER[pois[a].type] || 3) - (POI_TIER[pois[b].type] || 3)));
  const boxes = []; ctx.save(); ctx.font = poiFont();
  const label = new Set();
  for (const i of order) { const p = pois[i]; if (!p.name) continue; const tier = POI_TIER[p.type] || 3; if (i !== selectedPoi && cam.zoom * N <= TIER_ZOOM[tier]) continue;
    const [sx, sy] = toScreen(p.x, p.y); const w = ctx.measureText(p.name).width, b = [sx - 8, sy - 9, sx + 11 + w, sy + 9];
    if (i !== selectedPoi && boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; boxes.push(b); label.add(i); }
  ctx.restore();
  pois.forEach((p, i) => { if (!shown(p)) return; ctx.save(); ctx.globalAlpha = layerAlpha(layerOfRecord('pois', p)); drawPoi(p, i === selectedPoi, areNamesShown && label.has(i)); ctx.restore(); });
}
function drawPoi(p, sel, showLabel = true){
  const [sx, sy] = toScreen(p.x, p.y); const s = 6;
  if (p.type === 'label' && !sel && cam.zoom*N<460)return;
  if (p.type === 'label') { // a name written on the map: seas, bays, regions
    ctx.save(); ctx.letterSpacing='3px';ctx.font = `italic 400 ${clamp(12 + cam.zoom * 3, 13, 22)}px Georgia, "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowBlur=3;ctx.shadowColor='#182639';ctx.fillStyle = sel ? MAPCOL.sel : 'rgba(215,241,244,.82)'; ctx.fillText(p.name, sx, sy); ctx.restore(); return; }
  ctx.save(); poiGlyph(ctx, p.type, sx, sy, s);
  ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
  if (!NOFILL.has(p.type)) { ctx.fillStyle = sel ? MAPCOL.sel : '#24313a'; ctx.fill(); }
  ctx.lineWidth = 1.5; ctx.strokeStyle = sel ? MAPCOL.sel : '#24313a'; ctx.stroke();
  if (p.name && showLabel && cam.zoom * N > 260) {
    ctx.font = poiFont(); const flip=sx+ctx.measureText(p.name).width+15>cv.clientWidth;const labelX=sx+(flip?-1:1)*(s+5);ctx.textAlign = flip?'right':'left'; ctx.textBaseline = 'middle';
    ctx.shadowBlur=3;ctx.shadowColor='#17252a';ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(21,33,34,.75)'; ctx.strokeText(p.name, labelX, sy); ctx.fillStyle = '#fff4d7'; ctx.fillText(p.name, labelX, sy);
  }
  ctx.restore();
}
// Generated and imported towns: streets, buildings by roof type, walls with towers
const ROOF_RGB = {flat: '#b8875c', terraced: '#b8875c', none: '#a98a6a', dome: '#d9d2c3', gable: '#9b4a34', hip: '#9b4a34', 'tiled-hip': '#9b4a34', pyramidal: '#8e5038', pagoda: '#6b3b2e', 'thatch-round': '#a8915d', conical: '#8a6a4a', barrel: '#a05a3c'};
function townPath(c, pts, close){ c.beginPath(); pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); if (close) c.closePath(); }
function drawBridges(mpp) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const t of shownRecords('towns', 'map'))
    for (const st of t.streets)
      if (st.bridge && (st.width * cam.zoom) / mpp > 0.75) {
        townPath(ctx, st.pts, false);
        ctx.lineWidth = (st.width * cam.zoom) / mpp + 3;
        ctx.strokeStyle = '#554234';
        ctx.stroke();
        ctx.lineWidth -= 3;
        ctx.strokeStyle = '#f0d9aa';
        ctx.stroke();
      }
  ctx.restore();
}
function drawTowns() {
  if (!towns.length) return;
  const mpp = mppNow();
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const t of shownRecords('towns', 'map')) {
    if (t.outline && !drawTownBase(t, mpp)) continue;
    for (const st of t.streets) {
      townPath(ctx, st.pts, false);
      ctx.strokeStyle = 'rgba(235,222,195,.95)';
      ctx.lineWidth = Math.max(0.6, (st.width / mpp) * cam.zoom);
      ctx.stroke();
    }
    const small = cam.zoom / mpp < 0.12; // far away: buildings as a single tone
    for (const b of t.buildings) {
      townPath(ctx, b.pts, true);
      ctx.fillStyle = roofColor(b);
      ctx.fill();
      if (!small && b.pts.length === 4) drawRoof(b);
      if (!small) {
        ctx.strokeStyle = 'rgba(40,28,20,.55)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    }
    for (const w of t.walls) {
      townPath(ctx, w.pts, w.closed);
      ctx.strokeStyle = '#4a3b30';
      ctx.lineWidth = Math.max(1.2, ((w.thick * 2) / mpp) * cam.zoom);
      ctx.stroke();
      const r = Math.max(1.6, (4 / mpp) * cam.zoom);
      ctx.fillStyle = '#4a3b30';
      for (const tw of w.towers) {
        const [sx, sy] = toScreen(tw[0], tw[1]);
        const rr = r * (tw[2] || 1);
        if (w.square) ctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
        else {
          ctx.beginPath();
          ctx.arc(sx, sy, rr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();
}
