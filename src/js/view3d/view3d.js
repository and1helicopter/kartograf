/* ================= 3D view ================= */
let T3 = null; // {THREE, renderer, scene, camera, group, poiGroup, water, dir, info}
let need3D = false,
  built = null;
const v3 = {water: true, labels: true, look: 'natural', edit: false}; // edit: brush strokes on the 3D terrain
// vertical scale of the 3D view: a per-document setting (Settings → Вертикальный масштаб); 1.0 = true metres
const vExag = () => (active && active.vscale) || 1;
const orbit = {
  tx: 0,
  ty: 0,
  tz: 0,
  r: 1500,
  theta: 0.65,
  phi: 0.92,
  ptrs: new Map(),
  mode: null,
  pinch: 0,
};
const orbitTarget3D = {x: 0, y: 0, z: 0}; // world point the camera looks at
const minOrbit = () => Math.min(10, 20 / meta.km, built?.window ? built.step : Infinity);
const R_MAX = 6000;
const FIRST_PICTURE_MS = 500; // for the chunks of the first picture; the rest follows frame by frame
function enter3D() {
  $('view').hidden = true;
  $('view3d').hidden = false;
  $('rail').classList.toggle('off', !v3.edit);
  document.querySelector('.zoombox').hidden = true;
  $('hudZoom').hidden = true;
  $('hudHint').textContent = 'Перетаскивание — вращать, колёсико — масштаб';
  try {
    init3D(window.THREE);
    scheduleView3D();
  } catch (e) {
    showError3D(e);
  }
}
function exit3D() {
  leaveWalk();
  restingHover3D = null;
  clearHover3D();
  clearTimeout(pending3D);
  closeChunks3D();
  closeReliefMap3D();
  closeBores3D();
  closePlants3D();
  $('scale3d').hidden = true;
  $('view').hidden = false;
  $('view3d').hidden = true;
  $('load3d').hidden = true;
  $('rail').classList.remove('off');
  document.querySelector('.zoombox').hidden = false;
  $('hudZoom').hidden = false;
  $('hudHint').textContent = 'Колёсико — масштаб, пробел + мышь — сдвиг';
  needsDraw = true;
}
function init3D(THREE) {
  if (T3) return;
  const canvas = $('view3d');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  startBudget3D(renderer);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const sky = new THREE.Color('#b9cfd9');
  scene.background = sky;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.8, 20000);
  const hemi = new THREE.HemisphereLight(0xe8f1f6, 0x4a4036, 0.62);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff3e0, 1.05);
  dir.position.set(-650, 900, -450);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  Object.assign(dir.shadow.camera, {
    left: -720,
    right: 720,
    top: 720,
    bottom: -720,
    near: 10,
    far: 4000,
  });
  dir.shadow.bias = -0.0004;
  dir.shadow.normalBias = 0.6;
  scene.add(dir);
  scene.add(dir.target);
  const group = new THREE.Group();
  scene.add(group);
  const poiGroup = new THREE.Group();
  scene.add(poiGroup);
  const structGroup = new THREE.Group();
  const townGroup = new THREE.Group();
  scene.add(structGroup, townGroup);
  T3 = {
    THREE,
    renderer,
    scene,
    camera,
    group,
    poiGroup,
    structGroup,
    townGroup,
    dir,
    hemi,
    water: null,
  };
  const resize = () => {
    const r = $('stage').getBoundingClientRect();
    renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height);
    camera.updateProjectionMatrix();
    CHUNKS.needsVisit = true;
    need3D = true;
    refreshGrid3D(); // its steps and labels are measured in pixels
  };
  new ResizeObserver(resize).observe($('stage'));
  resize();
  bindView3D(canvas);
  watchContext3D(canvas);
  renderView3D();
}

// The graphics card may drop everything it holds. What was drawn on it has to be drawn again.
function watchContext3D(canvas) {
  canvas.addEventListener('webglcontextlost', () => {
    if (view !== '3d') return;
    $('load3d').hidden = false;
    $('load3d').textContent = 'Видеокарта перезапускается…';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    groundTiles = groundPrograms = plantModels = null;
    if (T3.sky) T3.scene.remove(T3.sky);
    T3.sky = null;
    closeChunks3D();
    closeReliefMap3D();
    closeBores3D();
    closePlants3D();
    boreUniforms.uBores.value = null;
    if (view === '3d') scheduleView3D({keepView: true});
  });
}

function renderView3D() {
  const TIER_DIST = [0, Infinity, 420, 200];
  (function tick() {
    if (view === '3d' && T3) {
      const started = performance.now();
      stepSurface3D();
      stepReliefMap3D(performance.now() - started);
      stepWalk3D(started);
      stepPlants3D(started);
      if (hasMovingWater3D()) need3D = true;
    }
    if (view === '3d' && T3) refreshHover3D();
    if (view === '3d' && need3D && T3) {
      need3D = false;
      measureFrame3D(performance.now());
      if (T3.poiGroup.visible) {
        const cp = T3.camera.position;
        for (const o of T3.poiGroup.children) {
          if (!o.isSprite || !o.userData.tier) continue;
          const v =
            !WALK.isOn && orbit.r > 110 && cp.distanceTo(o.position) < TIER_DIST[o.userData.tier];
          o.visible = v;
          if (o.userData.pin) o.userData.pin.visible = v;
        }
      }
      if (WALK.isOn) renderWalk3D();
      else T3.renderer.render(T3.scene, T3.camera);
    } else restFrame3D();
    requestAnimationFrame(tick);
  })();
}
// A world unit is one thousandth of the current map. Frame the shadow camera
// around the visible neighbourhood so individual roofs can cast a shadow.
function closeViewHeight(x, z) {
  const {baseH, upm} = built;
  const px = (x / 1000 + 0.5) * N,
    py = (z / 1000 + 0.5) * N;
  const i = clamp(Math.floor(py), 0, N - 1) * N + clamp(Math.floor(px), 0, N - 1);
  const lake = lakeLvl && v3.water ? lakeLvl[i] : 0;
  return (
    (Math.max(
      v3.water ? 0 : -Infinity,
      Number.isFinite(lake) && v3.water ? lake : -Infinity,
      surfaceAt(px, py),
    ) -
      baseH) *
    upm *
    vExag()
  );
}
function orbitNear3D() {
  const limit = orbit.r * 0.04;
  if (!built || limit <= 0.8) return Math.min(0.8, limit);
  const {camera, THREE} = T3;
  const {left, right, north, south, baseH, upm} = built;
  const maxH = CHUNKS.root ? built.maxH + AMP_RISE * mppNow() : built.maxH;
  // The orbit looks down. Project the nearest upper corner of the terrain bounds
  // onto the view axis so even a grazing view keeps the foreground in frame.
  const {x, y, z} = camera.getWorldDirection(new THREE.Vector3());
  const top = (Math.max(0, maxH) - baseH) * upm * vExag();
  const clearance =
    ((x < 0 ? right : left) - camera.position.x) * x +
    (top - camera.position.y) * y +
    ((z < 0 ? south : north) - camera.position.z) * z;
  // A distant near plane preserves depth precision between the sea and low coastal land.
  return Math.min(limit, Math.max(0.8, clearance * 0.5));
}

/** Aims the sun at a place: the shadow map covers `extent` around it. */
function aimSun3D({x, y, z}, extent) {
  const {dir} = T3,
    scale = extent / 720;
  dir.target.position.set(x, y, z);
  if (v3.look === 'natural') dir.position.set(...SUN_3D);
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
  dir.shadow.bias = WALK.isOn ? -0.00008 : -0.0004; // feet must touch their shadow
  dir.shadow.normalBias = 0.6 * scale;
  dir.shadow.camera.updateProjectionMatrix();
}

/** The picture is to follow a camera that has moved. */
function cameraMoved3D() {
  CHUNKS.needsVisit = true;
  CHUNKS.relief = 6;
  CHUNKS.hasMoved = true;
  need3D = true;
}

function applyOrbit() {
  if (!T3) return;
  if (WALK.isOn) {
    lookFromWalk3D();
    return;
  }
  const {r, theta, phi, tx, tz} = orbit;
  const {camera} = T3;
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
  camera.lookAt(tx, ty, tz);
  Object.assign(orbitTarget3D, {x: tx, y: ty, z: tz});
  camera.near = orbitNear3D();
  camera.updateProjectionMatrix();
  lookFromHere3D();
  // far shadows of the relief come from its shade map, see view3d-light.js
  const widest = hasNaturalGround3D() ? 40 : 720;
  const extent = Math.min(widest, Math.max(r, 70 / meta.km));
  aimSun3D(extent < 720 ? {x: tx, y: ty, z: tz} : {x: 0, y: 0, z: 0}, extent);
  cameraMoved3D();
  updateScale3D();
}
function resetOrbit(top) {
  if (!T3 || !built) return;
  endWalk();
  const {low, high, baseH, upm, left, right, north, south} = built;
  orbit.tx = (left + right) / 2;
  orbit.tz = (north + south) / 2;
  const centreHeight = built.window ? (high + low) / 2 : (high + Math.max(low, baseH)) / 2;
  orbit.ty =
    ((built.window && v3.water ? Math.max(0, centreHeight) : centreHeight) - baseH) *
    upm *
    (built.window ? 1 : 0.5);
  const span = Math.max(right - left, south - north);
  const relief = (high - low) * upm * vExag();
  const distance = Math.max((top ? 1.4 : 1.82) * span, built.window ? relief * 1.6 : 0);
  orbit.r = clamp(distance / Math.min(1, T3.camera.aspect || 1), minOrbit(), R_MAX);
  orbit.theta = top ? 0 : 0.65;
  orbit.phi = top ? 0.06 : 0.92;
  applyOrbit();
}
function heightGrid(G) {
  return resampleHeights(G);
}
function disposeMaterial3D(material) {
  for (const texture of [material.map, material.alphaMap, material.normalMap]) texture?.dispose();
  material.dispose();
}
function disposeGroup(g) {
  while (g.children.length) {
    const o = g.children.pop();
    o.traverse &&
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) disposeMaterial3D(c.material);
      });
  }
}
function applyLook3D() {
  const nat = v3.look === 'natural',
    THREE = T3.THREE,
    R = T3.renderer;
  R.toneMapping = nat ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  R.toneMappingExposure = nat ? 1.05 : 1;
  const sky = new THREE.Color('#18232e');
  T3.scene.background = sky;
  AIR.uMetres.value = meta.km;
  if (hasRichLook3D()) addSky3D(THREE);
  if (T3.sky) T3.sky.visible = hasRichLook3D();
  if (nat) {
    T3.dir.position.set(...SUN_3D);
    T3.dir.intensity = 3.1;
    T3.dir.color.set(0xffe6c4);
    T3.hemi.intensity = 1.35;
    T3.hemi.color.set(0xbccfe6);
    T3.hemi.groundColor.set(0x6a5a48);
  } else {
    T3.dir.position.set(-650, 900, -450);
    T3.dir.intensity = 1.05;
    T3.dir.color.set(0xfff3e0);
    T3.hemi.intensity = 0.62;
    T3.hemi.color.set(0xe8f1f6);
    T3.hemi.groundColor.set(0x4a4036);
  }
}
/** Frees something after the next picture: a program must not lose its last user before the new one. */
function disposeSoon3D(dispose) {
  requestAnimationFrame(() => requestAnimationFrame(dispose));
}

/** Sea, lakes and rivers after an edit of the map. */
function replaceWater3D(THREE) {
  const old = new THREE.Group();
  for (const mesh of [T3.water, T3.ocean, ...T3.lakeMeshes]) if (mesh) old.add(mesh);
  T3.water = T3.ocean = null;
  disposeSoon3D(() => disposeGroup(old));
  addWater3D(THREE);
}
function addWater3D(THREE) {
  if (hasRichLook3D()) addNaturalWater3D(THREE);
  else addFlatWater3D(THREE);
  addWaterGrid3D(THREE); // the rivers that follow cover the grid
  addRivers3D(THREE);
  for (const mesh of T3.lakeMeshes) clipOverlay3D(mesh);
}
function addFlatWater3D(THREE) {
  const {minH, low, baseH, upm, left, right, north, south} = built;
  if ((built.window ? low : minH) < 0) {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(right - left, south - north),
      new THREE.MeshBasicMaterial({
        color: lin(THREE, STYLE.palette.deep).lerp(lin(THREE, STYLE.palette.shallow), 0.24),
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set((left + right) / 2, 0, (north + south) / 2);
    water.visible = v3.water;
    T3.group.add(water);
    T3.water = water;
  }
  // lakes: each water surface lies flat at its level over the outline
  T3.lakeMeshes = [];
  for (const l of lakes) {
    if (built.window && l.level < low) continue;
    const sh = new THREE.Shape(
      l.pts.map((p) => new THREE.Vector2((p[0] / N - 0.5) * 1000, -((p[1] / N - 0.5) * 1000))),
    );
    const lm = new THREE.Mesh(
      new THREE.ShapeGeometry(sh),
      new THREE.MeshStandardMaterial({
        color: lin(THREE, STYLE.palette.shallow).lerp(lin(THREE, STYLE.palette.deep), 0.43),
        transparent: true,
        opacity: STYLE.water.alpha,
        roughness: 0.8,
        metalness: 0,
        depthWrite: false,
      }),
    );
    lm.rotation.x = -Math.PI / 2;
    lm.position.y = (l.level - baseH) * upm;
    lm.visible = v3.water;
    T3.group.add(lm);
    T3.lakeMeshes.push(lm);
  }
}
/** @param {{x:number,y:number,cols:number,rows:number}|null} selection Rectangle of native samples. */
function build3D(
  keepView = false,
  selection = keepView ? built?.window : null,
  changeArea = false,
) {
  if (!T3) return;
  if (!keepView || selection || built?.doc !== active) endWalk();
  clearHover3D();
  if (keepView && !selection && refreshChunks3D()) return;
  const {THREE} = T3;
  closeChunks3D();
  closeBores3D();
  const textures = changeArea ? takeTerrainTextures3D() : null;
  disposeGroup(T3.group);
  disposeGroup(T3.poiGroup);
  if (T3.terrainMaterial) disposeMaterial3D(T3.terrainMaterial);
  T3.water = T3.ocean = null;
  if (space !== 'scene' || N <= MAX_GRID_3D || (keepView && built?.doc !== active))
    selection = null;
  built = terrainGrid3D(selection);
  built.doc = active;
  clipTerrain3D(THREE);
  applyLook3D();
  if (built.window) addRawTerrain3D(THREE, textures);
  else addChunkTerrain3D(THREE, textures);
  addWater3D(THREE);
  T3.group.scale.y = vExag();
  if (CHUNKS.root) {
    aimView3D(keepView);
    fillChunks(FIRST_PICTURE_MS);
  }
  placePois3D();
  drawCaves3D();
  syncWindow3D();
  $('v3Water').disabled = !T3.water && !T3.lakeMeshes.length;
  if (built.window) aimView3D(keepView);
  else applyOrbit();
}

/** Keeps the camera or puts it where the view was asked for. */
function aimView3D(keepView) {
  const {baseH, upm} = built;
  if (keepView) applyOrbit();
  else if (space === 'scene' && focusScene) {
    const {x, y, span} = focusScene;
    focusScene = null;
    orbit.tx = (x / N - 0.5) * 1000;
    orbit.tz = (y / N - 0.5) * 1000;
    orbit.ty = (surfaceAt(x, y) - baseH) * upm;
    orbit.r = clamp((span * 1550) / N / Math.min(1, T3.camera.aspect), minOrbit(), R_MAX);
    orbit.theta = focusDirection ?? 0.42;
    orbit.phi = focusDirection == null ? 0.8 : 1.06;
    focusDirection = null;
    applyOrbit();
  } else resetOrbit(false);
}
// Sculpting needs a brush, so 3D arms one by itself. That brush must not stay armed on the map, where nobody chose it.
let isBrushFrom3D = false;
function armBrush3D() {
  if (BRUSH_TOOLS.includes(tool)) return;
  setTool('terrain');
  isBrushFrom3D = true;
}
function dropBrush3D() {
  if (isBrushFrom3D && !inSketch()) setTool('select');
  isBrushFrom3D = false;
}
function setEdit3D(isOn) {
  v3.edit = isOn;
  $('v3Edit').checked = isOn;
  if (isOn) armBrush3D();
  else dropBrush3D();
  syncStudio();
  renderRail();
  $('rail').classList.toggle('off', !v3.edit);
  $('v3Hint').textContent = v3.edit
    ? 'Левая кнопка — кисть рельефа; с Ctrl кисть работает наоборот — опускает вместо того, чтобы поднимать. Alt+мышь — вращать, правая или Shift — сдвигать, колёсико — приближать. Кисть выбирается на панели слева.'
    : 'Левая кнопка — вращать, правая или Shift — сдвигать, колёсико — приближать.';
}
$('v3Edit').onchange = (e) => setEdit3D(e.target.checked);
$('v3Water').onchange = (e) => {
  v3.water = e.target.checked;
  if (T3 && T3.water) {
    T3.water.visible = v3.water;
    need3D = true;
  }
  if (T3) {
    groundSwitches.uHasWater.value = +v3.water;
    if (T3.ocean) T3.ocean.visible = v3.water;
    (T3.lakeMeshes || []).forEach((m) => (m.visible = v3.water));
    showChunkRivers(v3.water);
    applyOrbit();
  }
};
$('v3Labels').onchange = (e) => {
  v3.labels = e.target.checked;
  if (T3) {
    T3.poiGroup.visible = v3.labels && !WALK.isOn;
    need3D = true;
  }
};

$('v3Reset').onclick = () => resetOrbit(false);
$('v3Top').onclick = () => resetOrbit(true);
