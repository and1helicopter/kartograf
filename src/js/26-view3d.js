/* ================= 3D view ================= */
let T3 = null; // {THREE, renderer, scene, camera, group, poiGroup, water, dir, info}
let need3D = false, built = null;
const v3 = {water: true, labels: true, look: 'natural', edit: false}; // edit: brush strokes on the 3D terrain
// vertical scale of the 3D view: a per-document setting (Settings → Вертикальный масштаб); 1.0 = true metres
const vExag = () => (active && active.vscale) || 1;
const orbit = {tx: 0, ty: 0, tz: 0, r: 1500, theta: 0.65, phi: 0.92, ptrs: new Map(), mode: null, pinch: 0};
const minOrbit = () => Math.min(10, 20 / meta.km);
const R_MAX = 6000;
async function enter3D(){
  $('view').hidden = true; $('view3d').hidden = false; $('rail').classList.toggle('off', !v3.edit);
  document.querySelector('.zoombox').hidden = true; $('hudZoom').hidden = true; $('hudHint').textContent = 'Перетаскивание — вращать, колёсико — масштаб';
  $('load3d').hidden = false; $('load3d').textContent = 'Строю 3D…';
  try { init3D(window.THREE); await new Promise(r => setTimeout(r, 30)); if (view !== '3d') return; build3D(); $('load3d').hidden = true; }
  catch (e) { $('load3d').textContent = 'Не удалось открыть 3D: ' + (e && e.message || e) + '. Проверьте поддержку WebGL.'; }
}
function exit3D(){
  $('view').hidden = false; $('view3d').hidden = true; $('load3d').hidden = true; $('rail').classList.remove('off');
  document.querySelector('.zoombox').hidden = false; $('hudZoom').hidden = false; $('hudHint').textContent = 'Колёсико — масштаб, пробел + мышь — сдвиг';
  needsDraw = true;
}
function init3D(THREE){
  if (T3) return;
  const canvas = $('view3d');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); const sky = new THREE.Color('#b9cfd9'); scene.background = sky; scene.fog = new THREE.Fog(sky, 2600, 7000);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.8, 20000);
  const hemi = new THREE.HemisphereLight(0xe8f1f6, 0x4a4036, 0.62); scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff3e0, 1.05); dir.position.set(-650, 900, -450); dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048); Object.assign(dir.shadow.camera, {left: -720, right: 720, top: 720, bottom: -720, near: 10, far: 4000}); dir.shadow.bias = -0.0004; dir.shadow.normalBias = 0.6;
  scene.add(dir); scene.add(dir.target);
  const group = new THREE.Group(); scene.add(group); const poiGroup = new THREE.Group(); scene.add(poiGroup); const structGroup = new THREE.Group(); scene.add(structGroup);
  T3 = {THREE, renderer, scene, camera, group, poiGroup, structGroup, dir, hemi, water: null};
  const resize = () => { const r = $('stage').getBoundingClientRect(); renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false); camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); camera.updateProjectionMatrix(); need3D = true; };
  new ResizeObserver(resize).observe($('stage')); resize();
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); orbit.ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (orbit.ptrs.size === 2) { const [a, b] = [...orbit.ptrs.values()]; orbit.mode = 'pinch'; orbit.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    else orbit.mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'rot';
    if (space!=='caves' && v3.edit && e.button === 0 && !e.shiftKey && !e.altKey && orbit.ptrs.size === 1) start3DStroke(e);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = orbit.ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (stroke && stroke.is3D) { paint3D(e); return; }
    if (orbit.mode === 'pinch' && orbit.ptrs.size === 2) {
      const [a, b] = [...orbit.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (orbit.pinch > 0) orbit.r = clamp((orbit.r * orbit.pinch) / d, minOrbit(), R_MAX);
      orbit.pinch = d;
    }
    else if (orbit.mode === 'rot') { orbit.theta -= dx * 0.006; orbit.phi = clamp(orbit.phi - dy * 0.006, 0.06, 1.5); }
    else if (orbit.mode === 'pan') {
      const k = orbit.r * 0.0016; const rx = Math.cos(orbit.theta), rz = -Math.sin(orbit.theta); const fx = -Math.sin(orbit.theta), fz = -Math.cos(orbit.theta);
      orbit.tx += -rx * dx * k + fx * dy * k; orbit.tz += -rz * dx * k + fz * dy * k;
      orbit.tx = clamp(orbit.tx, -700, 700); orbit.tz = clamp(orbit.tz, -700, 700);
    }
    applyOrbit();
  });
  const up = (e) => { if (stroke && stroke.is3D) end3DStroke(); orbit.ptrs.delete(e.pointerId); if (orbit.ptrs.size < 2 && orbit.mode === 'pinch') orbit.mode = 'rot'; if (!orbit.ptrs.size) canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      orbit.r = clamp(orbit.r * Math.exp(e.deltaY * 0.0012), minOrbit(), R_MAX);
      applyOrbit();
    },
    {passive: false},
  );
  const TIER_DIST = [0, Infinity, 420, 200];
  (function tick(){ if (view === '3d' && need3D && T3) { need3D = false;
      if (T3.poiGroup.visible) {
        const cp = T3.camera.position;
        for (const o of T3.poiGroup.children) {
          if (!o.isSprite || !o.userData.tier) continue;
          const v = orbit.r > 110 && cp.distanceTo(o.position) < TIER_DIST[o.userData.tier];
          o.visible = v;
          if (o.userData.pin) o.userData.pin.visible = v;
        }
      }
      T3.renderer.render(T3.scene, T3.camera); } requestAnimationFrame(tick); })();
}
// A world unit is one thousandth of the current map. Frame the shadow camera
// around the visible neighbourhood so individual roofs can cast a shadow.
function closeViewHeight(x, z) {
  const {hg, G, baseH, upm} = built;
  const px = (x / 1000 + 0.5) * N,
    py = (z / 1000 + 0.5) * N;
  const i = clamp(Math.floor(py), 0, N - 1) * N + clamp(Math.floor(px), 0, N - 1);
  const lake = lakeLvl && v3.water ? lakeLvl[i] : 0;
  return (
    (Math.max(v3.water ? 0 : -Infinity, lake || -Infinity, meshHeight(hg, G, px, py)) - baseH) *
    upm *
    vExag()
  );
}
function applyOrbit() {
  if (!T3) return;
  const {r, theta, phi, tx, tz} = orbit;
  const {camera, dir} = T3;
  const track = space === 'scene' && built && r < 110 ? smooth((110 - r) / 75) : 0;
  let ty = orbit.ty * vExag();
  if (track) ty = lerp(ty, closeViewHeight(tx, tz), track);
  camera.position.set(
    tx + r * Math.sin(phi) * Math.sin(theta),
    ty + r * Math.cos(phi),
    tz + r * Math.sin(phi) * Math.cos(theta),
  );
  if (track)
    camera.position.y = Math.max(
      camera.position.y,
      closeViewHeight(camera.position.x, camera.position.z) + r * 0.03,
    );
  camera.near = Math.min(0.8, r * 0.04);
  camera.updateProjectionMatrix();
  camera.lookAt(tx, ty, tz);
  const extent = Math.min(720, Math.max(r, 70 / meta.km));
  const scale = extent / 720;
  const aim = extent < 720;
  dir.target.position.set(aim ? tx : 0, aim ? ty : 0, aim ? tz : 0);
  if (v3.look === 'natural') dir.position.set(-760, 520, -540);
  else dir.position.set(-650, 900, -450);
  dir.position.multiplyScalar(scale).add(dir.target.position);
  Object.assign(dir.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 10 * scale,
    far: 4000 * scale,
  });
  dir.shadow.normalBias = 0.6 * scale;
  dir.shadow.camera.updateProjectionMatrix();
  need3D = true;
}
function resetOrbit(top) {
  if (!T3 || !built) return;
  const {minH, maxH, baseH, upm} = built;
  orbit.tx = orbit.tz = 0;
  orbit.ty = ((maxH + Math.max(minH, baseH)) / 2 - baseH) * upm * 0.5;
  orbit.r = (top ? 1400 : 1820) / Math.min(1, T3.camera.aspect || 1);
  orbit.theta = top ? 0 : 0.65;
  orbit.phi = top ? 0.06 : 0.92;
  applyOrbit();
}
// map texture: base colours in "map" mode plus plots, roads, rivers, cliffs
function makeTextureCanvas(size){
  const img = new ImageData(N, N);
  recolor(0, 0, N, N, img.data, 'map', false);
  const tmp = document.createElement('canvas'); tmp.width = N; tmp.height = N; tmp.getContext('2d').putImageData(img, 0, 0);
  const tc = document.createElement('canvas'); tc.width = size; tc.height = size; const tctx = tc.getContext('2d');
  tctx.imageSmoothingEnabled = true; tctx.imageSmoothingQuality = 'high'; tctx.drawImage(tmp, 0, 0, size, size);
  const savedCtx = ctx, savedCam = {...cam}; ctx = tctx; cam.zoom = size / N; cam.x = 0; cam.y = 0;
  try {
    const mpp = mppNow();
    if (showStruct) {
      for (const pl of plots) drawPlot(pl.pts, PLOT_TYPES.find(t => t.id === pl.type) || PLOT_TYPES[0], '', false);
      for (const t of towns) for (const st of t.streets) { townPath(ctx, st.pts, false); ctx.strokeStyle = 'rgba(235,222,195,.95)'; ctx.lineWidth = Math.max(0.6, st.width / mpp * cam.zoom); ctx.stroke(); }
      for (const rd of roads) drawLine(rd.pts, 'road', rd.width / mpp);
    }
    for (const cl of cliffs) drawCliff(cl.pts, cl.side, false);
  } finally { ctx = savedCtx; Object.assign(cam, savedCam); }
  return tc;
}
function heightGrid(G){
  const out = new Float32Array(G * G); const k = (N - 1) / (G - 1);
  for (let y = 0; y < G; y++) { const fy = y * k; const y0 = Math.floor(fy), y1 = Math.min(N - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < G; x++) { const fx = x * k; const x0 = Math.floor(fx), x1 = Math.min(N - 1, x0 + 1), wx = fx - x0;
      out[y * G + x] = (elev[y0 * N + x0] * (1 - wx) + elev[y0 * N + x1] * wx) * (1 - wy) + (elev[y1 * N + x0] * (1 - wx) + elev[y1 * N + x1] * wx) * wy; } }
  return out;
}
function disposeGroup(g){ while (g.children.length) { const o = g.children.pop(); o.traverse && o.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) { if (c.material.map) c.material.map.dispose(); if (c.material.alphaMap) c.material.alphaMap.dispose(); if (c.material.normalMap) c.material.normalMap.dispose(); c.material.dispose(); } }); } }
// "Natural" look: ground colours without baked shading (the lights do the shading), a per-pixel normal map from
// the full-resolution heights, and a tiling detail texture that keeps the ground from looking flat up close.
const NAT_RGB = [[0,0,0],[232,238,242],[146,148,118],[50,72,50],[58,82,50],[64,96,48],[172,156,94],[128,130,80],[198,182,140],[176,156,90],[42,86,46],[76,90,64],[126,132,96],[112,146,66]];
const FOREST = new Set([3, 4, 5, 10, 11]);
function makeNaturalCanvas(includeStructures = showStruct, paintChannels = false){
  const rockColor = hex(STYLE.palette.rock);
  const img = new ImageData(N, N), d = img.data, cs = mppNow(), gn = gradNoise(meta.seed * 31 + 5);
  const b1 = boxBlur(elev, N, Math.max(1, Math.round(5 / cs))), b2 = boxBlur(elev, N, Math.max(2, Math.round(45 / cs)));
  const fine = clamp(cs / 9, 0.02, 1), crown = 1 - smooth((cs - 6) / 10); // texture scales in pixels; crowns only on detailed maps
  bioSync(); let BL = null, by0 = -1;
  for (let y = 0; y < N; y++) {
    if (by0 < 0 || y >= by0 + 256) { by0 = y; BL = biomeBlendRect(0, y, N, Math.min(N, y + 256), blendNat); }
    const yu = (y > 0 ? y - 1 : 0) * N, yd = (y < N - 1 ? y + 1 : N - 1) * N, yr = y * N;
    for (let x = 0; x < N; x++) {
      const i = yr + x, h = elev[i]; let r, g, b;
      const gx = (elev[yr + (x < N - 1 ? x + 1 : x)] - elev[yr + (x > 0 ? x - 1 : x)]) / (2 * cs), gy = (elev[yd + x] - elev[yu + x]) / (2 * cs);
      const slope = Math.atan(Math.hypot(gx, gy)) * 57.2958;
      const v1 = gn.fbm(x * fine + 0.5, y * fine + 0.5, 3), v2 = gn.fbm(x * cs / 160 + 7.1, y * cs / 160 + 3.3, 3);
      if (h < 0) {
        const dep = -h, t1 = smooth(dep / 5), t2 = smooth((dep - 3) / 42);
        r = lerp(lerp(206, 64, t1), 18, t2); g = lerp(lerp(192, 160, t1), 58, t2); b = lerp(lerp(150, 160, t1), 94, t2);
        const m = 0.94 + 0.08 * v1; r *= m; g *= m; b *= m;
      } else {
        const bi = bioIdx[i], o4 = ((y - by0) * N + x) * 4; r = BL[o4]; g = BL[o4 + 1]; b = BL[o4 + 2]; const fr = BL[o4 + 3];
        if (r + g + b === 0) { const c = NAT_RGB[resolvedBiome(i)] || NAT_RGB[7]; r = c[0]; g = c[1]; b = c[2]; }
        // large patches drift a little warmer or greener
        r *= 1 + v2 * 0.10; g *= 1 + v2 * 0.05; b *= 1 - v2 * 0.04;
        const tex = lerp(0.86 + 0.24 * (v1 * 0.5 + 0.5), 0.62 + 0.55 * (v1 * 0.5 + 0.5) * crown + (1 - crown) * 0.28, fr);
        r *= tex; g *= tex; b *= tex;
        if (bi === 8 && h < 0.7) { r *= 0.84; g *= 0.84; b *= 0.82; } // wet sand at the waterline
        // bare soil and scree on steep ground, rock on the steepest, with strata following the contours
        const scree = smooth((slope - 25) / 12) * 0.5, rock = smooth((slope - 36) / 12);
        if (scree > 0) { r = lerp(r, 128, scree); g = lerp(g, 112, scree); b = lerp(b, 88, scree); }
        if (rock > 0) {
          const st = 0.78 + 0.34 * (gn.n2(h / 2.6, x * cs / 300) * 0.5 + 0.5);
          r = lerp(r, rockColor[0] * st, rock);
          g = lerp(g, rockColor[1] * st, rock);
          b = lerp(b, rockColor[2] * st, rock); }
        // gullies a bit darker and lusher, crests lighter: makes the erosion pattern read from afar
        const cav = clamp((b1[i] - h) / (cs * 1.2), -1, 1), ao = clamp((h - b2[i]) / 28, -1, 1);
        const k = (1 - 0.13 * Math.max(0, cav) + 0.07 * Math.max(0, -cav)) * (1 + 0.09 * ao);
        r *= k * (cav > 0 ? 0.96 : 1); g *= k; b *= k * (cav > 0 ? 0.94 : 1);
      }
      const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  const c = document.createElement('canvas'); c.width = N; c.height = N; const g2 = c.getContext('2d'); g2.putImageData(img, 0, 0);
  // painted features on top, in ground colours instead of map symbols
  const px = (w) => Math.max(1, w / cs); g2.lineCap = 'round'; g2.lineJoin = 'round';
  const path = (pts) => { g2.beginPath(); pts.forEach((p, k) => k ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1])); };
  for (const pl of includeStructures ? plots : []) {
    const fill =
      {
        field: 'rgba(196,174,92,.55)',
        village: 'rgba(158,138,108,.55)',
        square: 'rgba(170,150,120,.7)',
        fortress: 'rgba(150,146,138,.75)',
        quarry: 'rgba(160,156,150,.7)',
        district: 'rgba(158,138,118,.6)',
      }[pl.type] || 'rgba(160,146,120,.6)';
    path(pl.pts);
    g2.closePath();
    g2.fillStyle = fill;
    g2.fill();
    if (pl.type === 'field') {
      g2.save();
      g2.clip();
      g2.strokeStyle = 'rgba(120,110,60,.35)';
      g2.lineWidth = Math.max(0.6, 1.2 / cs);
      const [ax, ay] = pl.pts[0],
        [bx, by] = pl.pts[1];
      const L = Math.hypot(bx - ax, by - ay) || 1;
      const ux = (bx - ax) / L,
        uy = (by - ay) / L;
      for (let s = -80; s <= 80; s += Math.max(1.2, 3 / cs)) {
        g2.beginPath();
        g2.moveTo(ax - uy * s - ux * 200, ay + ux * s - uy * 200);
        g2.lineTo(ax - uy * s + ux * 200, ay + ux * s + uy * 200);
        g2.stroke();
      }
      g2.restore();
    }
  }
  for (const rd of includeStructures ? roads : []) {
    path(rd.pts);
    g2.strokeStyle = 'rgba(126,108,82,.75)';
    g2.lineWidth = px(rd.width + 2);
    g2.stroke();
    g2.strokeStyle = 'rgba(168,148,112,.95)';
    g2.lineWidth = px(rd.width);
    g2.stroke();
  }
  for (const t of includeStructures ? towns : [])
    for (const st of t.streets.filter((s) => s.width >= cs)) {
      path(st.pts);
      g2.strokeStyle = 'rgba(176,156,122,.95)';
      g2.lineWidth = px(st.width);
      g2.stroke();
    }
  for (const rv of paintChannels ? rivers : []) {
    if (rv.width < cs * 0.6) continue;
    path(rv.pts);
    g2.strokeStyle = 'rgba(72,84,70,.55)';
    g2.lineWidth = px(rv.width + 6);
    g2.stroke();
    g2.strokeStyle = 'rgba(44,96,110,.95)';
    g2.lineWidth = px(rv.width);
    g2.stroke();
  }
  return c;
}
function makeNormalCanvas(){
  const img = new ImageData(N, N), d = img.data, cs = mppNow();
  for (let y = 0; y < N; y++) { const yu = (y > 0 ? y - 1 : 0) * N, yd = (y < N - 1 ? y + 1 : N - 1) * N, yr = y * N;
    for (let x = 0; x < N; x++) { const i = yr + x;
      const nx = -(elev[yr + (x < N - 1 ? x + 1 : x)] - elev[yr + (x > 0 ? x - 1 : x)]) / (2 * cs), nz = -(elev[yd + x] - elev[yu + x]) / (2 * cs);
      const k = elev[i] < 0 ? 1 - smooth(-elev[i] / 25) : 1; // deep sea floor lit flat, so the water reads as water
      const l = Math.sqrt(nx * nx * k * k + 1 + nz * nz * k * k), o = i * 4; d[o] = (nx * k / l * 0.5 + 0.5) * 255; d[o + 1] = (1 / l * 0.5 + 0.5) * 255; d[o + 2] = (nz * k / l * 0.5 + 0.5) * 255; d[o + 3] = 255; } }
  const c = document.createElement('canvas'); c.width = N; c.height = N; c.getContext('2d').putImageData(img, 0, 0); return c;
}
let detailTex = null;
function getDetailTexture(THREE){
  if (detailTex) return detailTex;
  const S = 256, c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d'); const img = g.createImageData(S, S);
  const rnd = seeded(97); const grid = (p) => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return {p, a}; };
  const G = [grid(8), grid(16), grid(32), grid(64), grid(128)];
  const samp = ({p, a}, u, v) => { const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const x0 = xi % p, y0 = yi % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); return lerp(lerp(a[y0 * p + x0], a[y0 * p + x1], sx), lerp(a[y1 * p + x0], a[y1 * p + x1], sx), sy); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, o = (y * S + x) * 4;
    const a = samp(G[2], u, v) * 0.45 + samp(G[3], u, v) * 0.35 + samp(G[4], u, v) * 0.2, b = samp(G[0], u, v) * 0.55 + samp(G[1], u, v) * 0.45;
    img.data[o] = clamp((a - 0.5) * 2.1 + 0.5, 0, 1) * 255; img.data[o + 1] = clamp((b - 0.5) * 2.0 + 0.5, 0, 1) * 255; img.data[o + 2] = 128; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  detailTex = new THREE.CanvasTexture(c); detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping; detailTex.anisotropy = T3.renderer.capabilities.getMaxAnisotropy();
  return detailTex;
}
function applyLook3D(){
  const nat = v3.look === 'natural', THREE = T3.THREE, R = T3.renderer;
  R.toneMapping = nat ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; R.toneMappingExposure = nat ? 1.05 : 1;
  const sky = new THREE.Color('#18232e'); T3.scene.background = sky; T3.scene.fog = new THREE.Fog(sky, nat ? 1700 : 2600, nat ? 6200 : 7000);
  if (nat) { T3.dir.position.set(-760, 520, -540); T3.dir.intensity = 1.8; T3.dir.color.set(0xffefd8); T3.hemi.intensity = 0.75; T3.hemi.color.set(0xd6e6f2); T3.hemi.groundColor.set(0x5a4c3c); }
  else { T3.dir.position.set(-650, 900, -450); T3.dir.intensity = 1.05; T3.dir.color.set(0xfff3e0); T3.hemi.intensity = 0.62; T3.hemi.color.set(0xe8f1f6); T3.hemi.groundColor.set(0x4a4036); }
}
function build3D(keepView){
  if (!T3) return; const THREE = T3.THREE;
  disposeGroup(T3.group); disposeGroup(T3.poiGroup); T3.water = null;
  const G = Math.min(N, 1024); const hg = heightGrid(G);
  let minH = Infinity, maxH = -Infinity; for (const v of hg) { if (v < minH) minH = v; if (v > maxH) maxH = v; }
  const hasSea = minH < 0; const baseH = hasSea ? 0 : minH; const upm = 1000 / (meta.km * 1000);
  const pos = new Float32Array(G * G * 3), uv = new Float32Array(G * G * 2);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const i = y * G + x; pos[i*3] = (x / (G - 1) - 0.5) * 1000; pos[i*3+1] = (hg[i] - baseH) * upm; pos[i*3+2] = (y / (G - 1) - 0.5) * 1000;
    uv[i*2] = x / (G - 1); uv[i*2+1] = 1 - y / (G - 1);
  }
  const idx = new Uint32Array((G - 1) * (G - 1) * 6); let o = 0;
  for (let y = 0; y < G - 1; y++) for (let x = 0; x < G - 1; x++) { const a = y * G + x, b = a + 1, c = a + G, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
  applyLook3D(); const nat = v3.look === 'natural';
  const tex = new THREE.CanvasTexture(nat ? makeNaturalCanvas() : makeTextureCanvas(2048)); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = T3.renderer.capabilities.getMaxAnisotropy();
  const mo = {map: tex, roughness: 0.95, metalness: 0};
  if (nat) { const nm = new THREE.CanvasTexture(makeNormalCanvas()); nm.anisotropy = tex.anisotropy; mo.normalMap = nm; mo.normalMapType = THREE.ObjectSpaceNormalMap; }
  const tmat = new THREE.MeshStandardMaterial(mo);
  if (nat) addDetailLayer(tmat, THREE, hg, G);
  const terrain = new THREE.Mesh(geo, tmat); terrain.castShadow = true; terrain.receiveShadow = true;
  T3.terrain = terrain; T3.terrainGeo = geo; T3.group.add(terrain);
  // skirt: solid sides like a relief model
  const bottom = (minH - baseH) * upm - 12; const edge = [];
  for (let x = 0; x < G; x++) edge.push(x); for (let y = 1; y < G; y++) edge.push(y * G + G - 1);
  for (let x = G - 2; x >= 0; x--) edge.push((G - 1) * G + x); for (let y = G - 2; y >= 0; y--) edge.push(y * G);
  const sp = new Float32Array(edge.length * 6); edge.forEach((vi, k) => { sp[k*6] = pos[vi*3]; sp[k*6+1] = pos[vi*3+1]; sp[k*6+2] = pos[vi*3+2]; sp[k*6+3] = pos[vi*3]; sp[k*6+4] = bottom; sp[k*6+5] = pos[vi*3+2]; });
  const si = []; for (let k = 0; k < edge.length - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; si.push(a, b, c, c, b, d); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setIndex(si); sg.computeVertexNormals();
  const skirt = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({color: '#6a5646', roughness: 1, side: THREE.DoubleSide})); skirt.receiveShadow = true; T3.group.add(skirt);
  const baseGeo = new THREE.PlaneGeometry(1000, 1000); const basePlate = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({color: '#4e4035', roughness: 1})); basePlate.rotation.x = Math.PI / 2; basePlate.position.y = bottom; T3.group.add(basePlate);
  if (hasSea) {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), nat ? new THREE.MeshStandardMaterial({color: minH < -150 ? new THREE.Color('#123f5e').convertSRGBToLinear() : new THREE.Color('#1d6a80'), transparent: true, opacity: minH < -150 ? 0.9 : 0.42, roughness: minH < -150 ? 0.91 : 0.3, metalness: minH < -150 ? 0 : 0.1, depthWrite: false})
      : new THREE.MeshStandardMaterial({color: '#2b6c9b', transparent: true, opacity: 0.82, roughness: 0.18, metalness: 0.05}));
    water.rotation.x = -Math.PI / 2; water.position.y = (0 - baseH) * upm + 0.05; water.receiveShadow = true; water.visible = v3.water; T3.group.add(water); T3.water = water;
  }
  // lakes: each water surface lies flat at its level over the outline
  T3.lakeMeshes = [];
  for (const l of lakes) {
    const sh = new THREE.Shape(l.pts.map(p => new THREE.Vector2((p[0] / N - 0.5) * 1000, -((p[1] / N - 0.5) * 1000))));
    const lm = new THREE.Mesh(
      new THREE.ShapeGeometry(sh),
      new THREE.MeshStandardMaterial({
        color: lin(THREE, STYLE.palette.shallow).lerp(lin(THREE, STYLE.palette.deep), 0.43),
        transparent: true,
        opacity: STYLE.water.alpha,
        roughness: 0.12,
        metalness: 0.05,
        depthWrite: false,
      }),
    );
    lm.rotation.x = -Math.PI / 2;
    lm.position.y = (l.level - baseH + 0.05) * upm;
    lm.visible = v3.water;
    T3.group.add(lm);
    T3.lakeMeshes.push(lm);
  }
  addRiverMesh(THREE,hg,G,upm,baseH);
  built = {G, baseH, upm, minH, maxH,hg};
  T3.group.scale.y = vExag();
  placePois3D();drawCaves3D();
  $('v3Info').textContent = `${fmtLen(meta.km * 1000)} × ${fmtLen(meta.km * 1000)}, высоты ${Math.round(minH)}…${Math.round(maxH)} м, сетка ${G}×${G}.`;
  $('v3Water').disabled = !hasSea && !T3.lakeMeshes.length;
  if (keepView) applyOrbit();
  else if (space === 'scene' && focusScene) {
    const {x, y, span} = focusScene;
    focusScene = null;
    orbit.tx = (x / N - 0.5) * 1000;
    orbit.tz = (y / N - 0.5) * 1000;
    orbit.ty = (meshHeight(hg, G, x, y) - baseH) * upm;
    orbit.r = clamp((span * 1550) / N / Math.min(1, T3.camera.aspect), minOrbit(), R_MAX);
    orbit.theta = focusDirection ?? 0.42;
    orbit.phi = focusDirection == null ? 0.8 : 1.06;
    focusDirection = null;
    applyOrbit();
  } else resetOrbit(false);
}
const lin = (THREE, hx) => new THREE.Color(hx).convertSRGBToLinear();
// ---- world objects in 3D: rings and arches, floating islands, oases (true scale, standing on the terrain) ----
function ringMesh(THREE, p, upm){
  const d = (p.d || 900) * upm, R = d / 2, tube = Math.max(0.04, (p.t || 40) * upm / 2), A = clamp(p.arc || 360, 30, 360) * Math.PI / 180;
  const seg = Math.max(18, Math.round(120 * A / (Math.PI * 2)));
  const metal = new THREE.MeshStandardMaterial({color: lin(THREE, 0x6a6058), metalness: 0.5, roughness: 0.6, flatShading: true});
  const arc = new THREE.Group(); arc.rotation.z = Math.PI / 2 - A / 2; // keep the intact part centred on the top
  const body = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 6, seg, A), metal); body.castShadow = true; body.receiveShadow = true; arc.add(body);
  // ribs every few degrees give the segmented-truss look of the concept art
  const nr = Math.max(6, Math.round(seg / 4)), rib = new THREE.InstancedMesh(new THREE.BoxGeometry(tube * 2.7, tube * 0.45, tube * 2.7), metal, nr + 1); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let k = 0; k <= nr; k++) { const a = A * k / nr; e.set(0, 0, a); q.setFromEuler(e); m4.compose(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0), q, new THREE.Vector3(1, 1, 1)); rib.setMatrixAt(k, m4); }
  rib.castShadow = true; arc.add(rib);
  // a thin glowing vein along the inner face: the old technology is still alive
  arc.add(new THREE.Mesh(new THREE.TorusGeometry(R - tube * 0.9, tube * 0.2, 4, seg, A), new THREE.MeshStandardMaterial({color: lin(THREE, 0x08303a), emissive: lin(THREE, 0x40d4ff), emissiveIntensity: 2.2, toneMapped: false})));
  const g = new THREE.Group(); g.add(arc); g.rotation.order = 'YXZ';
  g.rotation.set((p.tilt || 0) * Math.PI / 180, Math.PI / 2 - (p.az || 0) * Math.PI / 180, 0);
  return {g, lowest: R * Math.cos(A / 2), height: R * (1 - Math.cos(A / 2)) + tube, sink: (p.bury || 0) / 100 * d};
}
function skyIsleMesh(THREE, p, upm, seed){
  const d = (p.d || 240) * upm, r = d / 2, rnd = seeded(seed), g = new THREE.Group();
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], tt = d * 0.06, depth = d * 0.9;
  const cone = new THREE.ConeGeometry(r, depth, 22, 7); const pos = cone.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), t = 0.5 - y / depth;
    const k = 1 + 0.16 * Math.sin(3 * a + ph[0]) + 0.1 * Math.sin(5 * a + ph[1] + t * 4) + 0.08 * Math.sin(9 * a + ph[2] - t * 7); pos.setXYZ(i, x * k, y + Math.sin(7 * a + t * 9) * depth * 0.025 * t, z * k); }
  cone.computeVertexNormals();
  const rock = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({color: lin(THREE, 0x8a6a52), roughness: 0.95, flatShading: true})); rock.rotation.x = Math.PI; rock.position.y = -tt - depth / 2; rock.castShadow = true; g.add(rock);
  const topMat = new THREE.MeshStandardMaterial({color: lin(THREE, p.top === 'forest' ? 0x4f7a34 : 0x7a8450), roughness: 1});
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 0.97, tt, 24), topMat); soil.position.y = -tt / 2; soil.castShadow = true; soil.receiveShadow = true; g.add(soil);
  const stone = new THREE.MeshStandardMaterial({color: lin(THREE, 0xcab79a), roughness: 0.9}), leaf = new THREE.MeshStandardMaterial({color: lin(THREE, 0x2f5a2a), roughness: 1, flatShading: true});
  const spot = (rad) => { const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * rad; return [Math.cos(a) * rr, Math.sin(a) * rr]; };
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  if (p.top === 'forest') for (let k = 0; k < 16; k++) { const [x, z] = spot(r * 0.82), h = d * (0.08 + rnd() * 0.07); add(new THREE.ConeGeometry(h * 0.32, h, 6), leaf, x, h / 2, z); }
  else if (p.top === 'castle') { add(new THREE.BoxGeometry(d * 0.2, d * 0.24, d * 0.2), stone, 0, d * 0.12, 0); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; add(new THREE.CylinderGeometry(d * 0.04, d * 0.045, d * 0.2, 8), stone, Math.cos(a) * r * 0.45, d * 0.1, Math.sin(a) * r * 0.45); } }
  else if (p.top === 'city') for (let k = 0; k < 18; k++) { const [x, z] = spot(r * 0.78), w = d * (0.05 + rnd() * 0.05), h = d * (0.04 + rnd() * 0.12); add(new THREE.BoxGeometry(w, h, w), stone, x, h / 2, z); }
  else for (let k = 0; k < 9; k++) { const [x, z] = spot(r * 0.7), h = d * (0.03 + rnd() * 0.1); add(new THREE.BoxGeometry(d * 0.03, h, d * 0.03), stone, x, h / 2, z); }
  // the energy core under the tip
  add(new THREE.OctahedronGeometry(d * 0.045), new THREE.MeshStandardMaterial({color: lin(THREE, 0x08303a), emissive: lin(THREE, 0x33ccff), emissiveIntensity: 1.6, toneMapped: false}), 0, -tt - depth - d * 0.06, 0);
  if (p.fall) {
    const c = document.createElement('canvas'); c.width = 8; c.height = 128; const x2 = c.getContext('2d'); const gr = x2.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(235,248,255,0.95)'); gr.addColorStop(0.55, 'rgba(210,235,250,0.55)'); gr.addColorStop(1, 'rgba(210,235,250,0)'); x2.fillStyle = gr; x2.fillRect(0, 0, 8, 128);
    const len = Math.max(d * 1.2, (p.alt || 300) * upm * 0.8), tex = new THREE.CanvasTexture(c);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.08, len), new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false}));
    fall.position.set(0, -len / 2 - tt * 0.5, r * 0.99); const pivot = new THREE.Group(); pivot.rotation.y = rnd() * Math.PI * 2; pivot.add(fall); g.add(pivot);
  }
  return {g, height: d * 0.25};
}
function oasisMesh(THREE, p, upm){
  const d = (p.d || 300) * upm, g = new THREE.Group();
  const pool = new THREE.Mesh(new THREE.CircleGeometry(d * 0.22, 28), new THREE.MeshStandardMaterial({color: lin(THREE, 0x1d7f9e), roughness: 0.15, metalness: 0.1})); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.4 * upm; g.add(pool);
  const ring = new THREE.Mesh(new THREE.RingGeometry(d * 0.22, d * 0.5, 28), new THREE.MeshStandardMaterial({color: lin(THREE, 0x4f7a34), roughness: 1, transparent: true, opacity: 0.85})); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3 * upm; g.add(ring);
  return {g, height: 25 * upm};
}
// town buildings and walls as one merged mesh each: prisms standing on the lowest ground under their footprint
function townMeshes(THREE, grid = built) {
  const {baseH, upm, hg, G, width = 1000, vertical = vExag()} = grid;
  const pos = [],
    col = [],
    cl = new THREE.Color();
  const X = (px) => (px / N - 0.5) * width,
    gy = (x, y) => (Math.max(meshHeight(hg, G, x, y), 0) - baseH) * upm * vertical;
  const prism = (pts, height, hex, floors = 0, roof = 'flat') => {
    if (pts.length < 3) return;
    let base = Infinity,
      area = 0;
    for (let k = 0; k < pts.length; k++) {
      base = Math.min(base, gy(pts[k][0], pts[k][1]));
      const a = pts[k],
        b = pts[(k + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const pitched = pts.length === 4 && ['gable', 'hip', 'thatch-round', 'dome'].includes(roof);
    const rise = pitched ? Math.min(3.4, height * 0.34) * upm : 0;
    const top = Math.max(...pts.map((p) => gy(...p))) + height * upm - rise,
      ccw = area > 0;
    cl.set(pitched ? STYLE.buildings.walls : hex).convertSRGBToLinear();
    const wr = cl.r * 0.87,
      wg = cl.g * 0.85,
      wb = cl.b * 0.82;
    base -= 0.4 * upm;
    const P = pts.map((p) => [X(p[0]), X(p[1])]);
    for (let k = 0; k < P.length; k++) {
      const a = P[k],
        b = P[(k + 1) % P.length];
      const [p0, p1] = ccw ? [b, a] : [a, b];
      pos.push(
        p0[0],
        base,
        p0[1],
        p1[0],
        base,
        p1[1],
        p1[0],
        top,
        p1[1],
        p0[0],
        base,
        p0[1],
        p1[0],
        top,
        p1[1],
        p0[0],
        top,
        p0[1],
      );
      for (let q = 0; q < 6; q++) col.push(wr, wg, wb);
      if (pitched && floors) facadePanels(a, b, top, floors, !k, upm, pos, col);
    }
    cl.set(hex).convertSRGBToLinear();
    if (pitched) {
      const [a, b, c, d] = P.map(([x, z]) => [x, top, z]);
      const ridge = (p, q) => [(p[0] + q[0]) / 2, top + rise, (p[2] + q[2]) / 2];
      const left = ridge(a, d),
        right = ridge(b, c),
        inset = roof === 'gable' ? 0 : roof === 'hip' ? 0.24 : 0.48;
      const e = left.map((v, k) => lerp(v, right[k], inset)),
        f = right.map((v, k) => lerp(v, left[k], inset));
      for (const face of [
        [a, e, f],
        [a, f, b],
        [b, f, c],
        [c, f, e],
        [c, e, d],
        [d, e, a],
      ]) {
        for (const p of ccw ? face : face.reverse()) {
          pos.push(...p);
          col.push(cl.r, cl.g, cl.b);
        }
      }
      return;
    }
    const tri = THREE.ShapeUtils.triangulateShape(
      P.map((p) => new THREE.Vector2(p[0], p[1])),
      [],
    );
    for (const t of tri)
      for (const q of ccw ? [t[0], t[2], t[1]] : t) {
        pos.push(P[q][0], top, P[q][1]);
        col.push(cl.r, cl.g, cl.b);
      }
  };
  const details = towns.reduce((n, t) => n + t.buildings.length, 0) <= 1800;
  for (const t of towns) {
    for (const b of t.buildings) prism(b.pts, b.h, roofColor(b), details ? b.storeys : 0, b.roof);
    drawBridgeDecks(t, X, gy, upm, pos, col);
    const mpp = mppNow();
    for (const st of t.streets)
      if (!st.bridge) {
        cl.set(STYLE.palette.road).convertSRGBToLinear().lerp(lin(THREE, '#eed4a9'), 0.55);
        for (let k = 1; k < st.pts.length; k++) {
          const a = st.pts[k - 1],
            b = st.pts[k],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            len = Math.hypot(dx, dy);
          if (!len) continue;
          const f = st.width / (2 * mpp * len);
          const corner = (p, side, extend) => {
            const x = p[0] + (extend * dx - side * dy) * f,
              y = p[1] + (extend * dy + side * dx) * f;
            return [X(x), gy(x, y) + 0.12 * upm, X(y)];
          };
          const p = corner(a, -1, -1),
            q = corner(a, 1, -1),
            r = corner(b, 1, 1),
            s = corner(b, -1, 1);
          for (const v of [p, q, r, p, r, s]) {
            pos.push(...v);
            col.push(cl.r, cl.g, cl.b);
          }
        }
      }
    for (const w of t.walls) {
      const half = (w.thick || 2.5) / mpp;
      const n2 = w.pts.length - (w.closed ? 0 : 1);
      for (let k = 0; k < n2; k++) {
        const a = w.pts[k],
          b = w.pts[(k + 1) % w.pts.length];
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          L = Math.hypot(dx, dy) || 1,
          ox = (-dy / L) * half,
          oy = (dx / L) * half;
        prism(
          [
            [a[0] + ox, a[1] + oy],
            [b[0] + ox, b[1] + oy],
            [b[0] - ox, b[1] - oy],
            [a[0] - ox, a[1] - oy],
          ],
          9,
          '#8a7a66',
        );
      }
      const tr = 4 / mpp;
      for (const tw of w.towers) {
        const r = tr * (tw[2] || 1),
          q = [];
        for (let j = 0; j < (w.square ? 4 : 8); j++) {
          const a = ((j + 0.5) / (w.square ? 4 : 8)) * Math.PI * 2;
          q.push([tw[0] + Math.cos(a) * r, tw[1] + Math.sin(a) * r]);
        }
        prism(q, 13, '#7d6d5a');
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function placePois3D(){
  if (!T3 || !built) return; const THREE = T3.THREE; disposeGroup(T3.poiGroup); disposeGroup(T3.structGroup); T3.poiGroup.visible = v3.labels;
  const {baseH, upm} = built;
  const tm = showStruct ? townMeshes(THREE) : null; if (tm) T3.structGroup.add(tm);
  for (const p of pois) {
    if (!showStruct && isStructPoi(p)) continue;
    const h = elev[clamp(Math.floor(p.y), 0, N - 1) * N + clamp(Math.floor(p.x), 0, N - 1)];
    const x = (p.x / N - 0.5) * 1000, z = (p.y / N - 0.5) * 1000, y = (Math.max(h, 0) - baseH) * upm * vExag();
    let labelY = y + 16, pinned = true;
    if (STRUCT.has(p.type)) { const o = ringMesh(THREE, p, upm); o.g.position.set(x, y - o.lowest - o.sink, z); T3.structGroup.add(o.g); labelY = y + o.height - o.sink + 6; pinned = false; }
    else if (p.type === 'skyisle') { const o = skyIsleMesh(THREE, p, upm, Math.round(p.x * 131 + p.y * 977) + 7); const yy = y + (p.alt || 300) * upm * vExag(); o.g.position.set(x, yy, z); T3.structGroup.add(o.g); labelY = yy + o.height + 4; pinned = false; }
    else if (p.type === 'oasis') { const o = oasisMesh(THREE, p, upm); o.g.position.set(x, y, z); T3.structGroup.add(o.g); }
    let pin = null; if (pinned) { pin = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 16, 6), new THREE.MeshBasicMaterial({color: '#24313a', toneMapped: false})); pin.position.set(x, y + 8, z); T3.poiGroup.add(pin); }
    const c = document.createElement('canvas'); const g = c.getContext('2d'); const fs = 44;
    g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`; const w = Math.ceil(g.measureText(p.name).width) + 36; c.width = w; c.height = fs + 26;
    g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillStyle = 'rgba(18,29,38,.84)';
    const rr = 14; g.beginPath(); g.moveTo(rr, 0); g.lineTo(w - rr, 0); g.quadraticCurveTo(w, 0, w, rr); g.lineTo(w, c.height - rr); g.quadraticCurveTo(w, c.height, w - rr, c.height); g.lineTo(rr, c.height); g.quadraticCurveTo(0, c.height, 0, c.height - rr); g.lineTo(0, rr); g.quadraticCurveTo(0, 0, rr, 0); g.fill();
    g.fillStyle = '#fff4db'; g.textBaseline = 'middle'; g.fillText(p.name, 18, c.height / 2 + 2);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    // labels keep the same size on screen at any distance
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, depthTest: true, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false})); const s = 0.023 / c.height;
    sprite.center.set(0.5, 0); sprite.scale.set(c.width * s, c.height * s, 1); sprite.position.set(x, labelY, z); sprite.renderOrder = 10; sprite.userData = {tier: POI_TIER[p.type] || 3, pin}; T3.poiGroup.add(sprite);
  }
  need3D = true;
}
// 3D editing: a brush stroke on the 3D terrain. The ray hits the terrain mesh, the 2D brush (dab) changes elev at that
// cell, and the vertices follow the heights during the stroke; the normals and the erosion touch-up come at the end.
function start3DStroke(e){
  if (!BRUSH_TOOLS.includes(tool)) { toast('Выберите кисть рельефа на панели слева'); return; }
  if (!T3 || !T3.terrain || !built) return;
  pushUndo(); stroke = {last: [0, 0], cur: [0, 0], sign: e.ctrlKey ? -1 : 1, bb: [Infinity, Infinity, -Infinity, -Infinity], is3D: true};
  orbit.mode = null; paint3D(e);
}
function paint3D(e){
  const r = T3.renderer.domElement.getBoundingClientRect(); const ndc = new T3.THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  const rc = new T3.THREE.Raycaster(); rc.setFromCamera(ndc, T3.camera); const hit = rc.intersectObject(T3.terrain, false)[0];
  if (!hit) return;
  const px = (hit.point.x / 1000 + 0.5) * N, py = (hit.point.z / 1000 + 0.5) * N;
  if (px < 0 || py < 0 || px >= N || py >= N) return;
  dab(px, py, stroke.sign); stroke.cur = [px, py];
  if (!paint3D.queued) { paint3D.queued = true; requestAnimationFrame(() => { paint3D.queued = false; refresh3DHeights(false); }); }
}
// moves the terrain vertices to the current heights; the normals are recomputed when the stroke ends
function refresh3DHeights(normals){
  if (!T3 || !T3.terrainGeo || !built) return;
  const {G, baseH, upm} = built, hg = heightGrid(G), pos = T3.terrainGeo.attributes.position.array;
  for (let i = 0; i < G * G; i++) pos[i * 3 + 1] = (hg[i] - baseH) * upm;
  T3.terrainGeo.attributes.position.needsUpdate = true;
  if (normals) T3.terrainGeo.computeVertexNormals();
  need3D = true;
}
function end3DStroke(){
  if (!stroke || !stroke.is3D) return;
  endPointer();
  build3D(true);
  need3D = true;
}
$('v3Edit').onchange = (e) => {
  v3.edit = e.target.checked; if(v3.edit&&!BRUSH_TOOLS.includes(tool))setTool('terrain');syncStudio();renderRail(); $('rail').classList.toggle('off', !v3.edit);
  $('v3Hint').textContent = v3.edit ? 'Левая кнопка — кисть рельефа; с Ctrl кисть работает наоборот — опускает вместо того, чтобы поднимать. Alt+мышь — вращать, правая или Shift — сдвигать, колёсико — приближать. Кисть выбирается на панели слева.' : 'Левая кнопка — вращать, правая или Shift — сдвигать, колёсико — приближать.';
};
$('v3Water').onchange = (e) => {
  v3.water = e.target.checked;
  if (T3 && T3.water) {
    T3.water.visible = v3.water;
    need3D = true;
  }
  if (T3) {
    (T3.lakeMeshes || []).forEach((m) => (m.visible = v3.water));
    need3D = true;
  }
};
$('v3Labels').onchange = (e) => { v3.labels = e.target.checked; if (T3) { T3.poiGroup.visible = v3.labels; need3D = true; } };
$('v3Look').onchange = (e) => { v3.look = e.target.value; if (T3) { $('load3d').hidden = false; $('load3d').textContent = 'Перекрашиваю…'; setTimeout(() => { build3D(true); $('load3d').hidden = true; }, 30); } };
$('v3Reset').onclick = () => resetOrbit(false); $('v3Top').onclick = () => resetOrbit(true);

