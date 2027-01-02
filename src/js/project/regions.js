/* ================= Regions ================= */
// eslint-disable-next-line prefer-const -- assigned in pointer.js, which shares this scope
let regionDrag = null,
  pendingRect = null;
/** @param {number} [digits] of a cell that the numbers keep: more of them when a corner has snapped */
function squareRect(a, b, digits = 2) {
  let size = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  size = clamp(size, 2, N);
  let x = b[0] < a[0] ? a[0] - size : a[0],
    y = b[1] < a[1] ? a[1] - size : a[1];
  x = clamp(x, 0, N - size);
  y = clamp(y, 0, N - size);
  const [left, top, side] = [x, y, size].map((v) => +v.toFixed(digits));
  return {x: left, y: top, size: side};
}
function cubic(p0, p1, p2, p3, t) {
  return (
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
  );
}
function sampleCubic(arr, n, fx, fy) {
  const xi = Math.floor(fx),
    yi = Math.floor(fy);
  const tx = fx - xi,
    ty = fy - yi;
  const rows = [];
  for (let m = -1; m <= 2; m++) {
    const yy = clamp(yi + m, 0, n - 1) * n;
    rows.push(
      cubic(
        arr[yy + clamp(xi - 1, 0, n - 1)],
        arr[yy + clamp(xi, 0, n - 1)],
        arr[yy + clamp(xi + 1, 0, n - 1)],
        arr[yy + clamp(xi + 2, 0, n - 1)],
        tx,
      ),
    );
  }
  return cubic(rows[0], rows[1], rows[2], rows[3], ty);
}
function openRegionDialog(rect) {
  pendingRect = rect;
  const mppW = mppNow();
  $('regName').value = tr(`Регион ${docs.regions.length + 1}`);
  $('regInfo').textContent =
    `Участок ${fmtLen(rect.size * mppW)} × ${fmtLen(rect.size * mppW)}, левый верхний угол в ${fmtLen(rect.x * mppW)} от западного и ${fmtLen(rect.y * mppW)} от северного края мира.`;
  updateRegPx();
  openModal('regionModal');
}
function updateRegPx() {
  if (!pendingRect) return;
  const m = (pendingRect.size * mppNow()) / +$('regSize').value;
  $('regPx').value = m >= 1 ? m.toFixed(2) + ' м' : (m * 100).toFixed(0) + ' см';
}
$('regSize').onchange = updateRegPx;
$('regCreate').onclick = () => {
  if (!pendingRect) return;
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  const rect = pendingRect;
  const name = $('regName').value || `Регион ${docs.regions.length + 1}`;
  const size = +$('regSize').value;
  const amp = clamp(+$('regDetail').value || 0, 0, 200);
  const doErode = $('regErode').checked;
  closeModals();
  $('regCreate').disabled = true;
  toast(size > 1024 ? 'Создаю регион 2048×2048 — это займёт несколько секунд…' : 'Создаю регион…');
  setTimeout(async () => {
    try {
      if (!mayEditProject()) return; // a task may have begun since the press
      createRegion(rect, name, size, amp);
      if (doErode) {
        await erodeAll(false);
      }
      toast('Регион создан');
    } finally {
      $('regCreate').disabled = false;
    }
  }, 40);
};
/**
 * Which cell of the world gives its biome to a cell of a region. The grid of the world is shaken with noise, so borders
 * come out ragged and not stepped. The comparison with the world asks the same function.
 * @returns {(x: number, y: number) => number} the index of the cell
 */
function biomeSourceOf(region, {N: worldSize, km}) {
  const metres = (km * 1000) / worldSize;
  const ownMetres = (region.km * 1000) / region.N;
  const noise = makeNoise(region.seed);
  const reach = metres > 20 ? 1.6 : 0.5; // cells of the world
  const spot = metres * 1.2; // metres
  const [xOf, yOf] = ['x', 'y'].map((axis) => regionMiddles(region, axis));
  const inWorld = (at) => clamp(Math.round(at), 0, worldSize - 1);
  return (x, y) => {
    const [u, v] = [(x * ownMetres) / spot, (y * ownMetres) / spot];
    const shiftX = (noise.fbm(u + 21, v + 4, 3) - 0.5) * 2 * reach;
    const shiftY = (noise.fbm(u + 9, v + 27, 3) - 0.5) * 2 * reach;
    return inWorld(yOf(y) - 0.5 + shiftY) * worldSize + inWorld(xOf(x) - 0.5 + shiftX);
  };
}

/**
 * A document cut out of the world, which has to be the open map. It is in no list of the project and is not drawn or
 * saved: that is up to the caller.
 * @param {{x: number, y: number, size: number}} rect cells of the world
 * @param {{name: string, size: number, detailAmp: number, lists?: Record<string, object[]>}} options `lists`: the records
 *   that come along, all of them; without it those of the world that the frame touches
 */
function cutRegion(rect, {name, size, detailAmp, lists = null}) {
  saveActive();
  const W = lists ? {...docs.world, ...lists} : docs.world;
  const mppW = (W.km * 1000) / W.N;
  const resW = new Uint8Array(W.N * W.N);
  const worldBiome = lists ? exportedBiomes(lists.lakes) : resolvedBiome;
  for (let i = 0; i < resW.length; i++) resW[i] = worldBiome(i);
  const R = newDoc('region');
  R.name = name;
  R.N = size;
  R.rect = rect;
  R.km = (rect.size * mppW) / 1000;
  R.detailAmp = detailAmp;
  R.latN = W.latN + ((W.latS - W.latN) * rect.y) / W.N;
  R.latS = W.latN + ((W.latS - W.latN) * (rect.y + rect.size)) / W.N;
  R.seed =
    ((W.seed * 31 + docs.regions.length * 977 + Math.round(rect.x * 13 + rect.y * 7)) % 999983) + 1;
  const e = new Float32Array(size * size),
    b = new Uint8Array(size * size);
  const nz = makeNoise(R.seed);
  const mppR = (R.km * 1000) / size;
  const [xOf, yOf] = ['x', 'y'].map((axis) => regionMiddles(R, axis));
  const biomeSource = biomeSourceOf(R, W);
  const sea = seaLevel();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const wx = xOf(x) - 0.5,
        wy = yOf(y) - 0.5;
      let h = sampleCubic(W.elev, W.N, wx, wy) - sea;
      const at = y * size + x;
      if (!detailAmp) {
        e[at] = clamp(h + sea, -H_MAX, H_MAX);
        b[at] = e[at] >= sea ? resW[biomeSource(x, y)] : 0;
        continue;
      }
      // domain-warped detail: sharper ridges on high ground, gentle undulation on lowlands
      const mx0 = x * mppR,
        my0 = y * mppR;
      const wxp = (nz.fbm(mx0 / 700 + 3, my0 / 700 + 7, 2) - 0.5) * 360,
        wyp = (nz.fbm(mx0 / 700 + 11, my0 / 700 + 5, 2) - 0.5) * 360;
      const mx = mx0 + wxp,
        my = my0 + wyp;
      const n1 = nz.fbm(mx / 230, my / 230, 5) - 0.5;
      const ridge = 1 - Math.abs(nz.fbm(mx / 420 + 17, my / 420 + 9, 4) * 2 - 1);
      const amp = detailAmp * (h > 0 ? 0.35 + clamp(h / 1200, 0, 1.6) : 0.25);
      h += n1 * 2 * amp + (h > 200 ? Math.pow(ridge, 3) * amp * 1.6 * clamp(h / 900, 0, 1) : 0);
      e[y * size + x] = clamp(h + sea, -H_MAX, H_MAX);
      b[y * size + x] = e[y * size + x] >= sea ? resW[biomeSource(x, y)] : 0;
    }
  R.elev = e;
  R.biome = b;
  const tr = (p) => [
    +(((p[0] - rect.x) / rect.size) * size).toFixed(2),
    +(((p[1] - rect.y) / rect.size) * size).toFixed(2),
  ];
  const inR = (p) =>
    !!lists ||
    (p[0] >= rect.x && p[1] >= rect.y && p[0] <= rect.x + rect.size && p[1] <= rect.y + rect.size);
  R.towns = (W.towns || [])
    .filter((t) => !!lists || t.buildings.some((b) => b.pts.some(inR)))
    .map((t) => ({
      ...t,
      ...(t.outline
        ? {outline: t.outline.map(tr), x: tr([t.x, t.y])[0], y: tr([t.x, t.y])[1]}
        : {}),
      buildings: t.buildings.map((b) => ({...b, pts: b.pts.map(tr)})),
      streets: t.streets.map((s) => ({...s, pts: s.pts.map(tr)})),
      walls: t.walls.map((w) => ({
        ...w,
        pts: w.pts.map(tr),
        towers: w.towers.map((q) => [...tr(q), q[2]]),
      })),
    }));
  R.pois = W.pois
    .filter((p) => inR([p.x, p.y]))
    .map((p) => {
      const q = tr([p.x, p.y]);
      return {...p, x: q[0], y: q[1]};
    });
  R.rivers = W.rivers
    .filter((l) => l.pts.some(inR))
    .map((l) => {
      const moved = l.ctrl?.map(({u, v, ...own}) => {
        const [x, y] = tr([u * W.N, v * W.N]);
        return {...own, u: x / size, v: y / size};
      });
      return {...l, pts: l.pts.map(tr), ...(moved && {ctrl: moved})};
    });
  R.roads = W.roads.filter((l) => l.pts.some(inR)).map((l) => roadInCells(l, tr, W.N, size));
  // their shape is already in the heights; the objects come along so they can be listed, deleted and exported
  R.cliffs = (W.cliffs || [])
    .filter((c) => c.pts.some(inR))
    .map((c) => ({...c, pts: c.pts.map(tr)}));
  R.canyons = (W.canyons || [])
    .filter((c) => c.course.some(inR))
    .map((c) => ({...c, course: c.course.map(tr)}));
  R.plots = (W.plots || [])
    .filter((pl) => pl.pts.some(inR))
    .map((pl) => ({...pl, pts: pl.pts.map(tr)}));
  R.proposals = (W.proposals || [])
    .filter((pr) => itemPts(pr).some(inR))
    .map((pr) => ({
      ...pr,
      item:
        pr.kind === 'poi'
          ? {...pr.item, ...(([x, y]) => ({x, y}))(tr([pr.item.x, pr.item.y]))}
          : {...pr.item, pts: pr.item.pts.map(tr)},
    }));
  R.zones = (W.zones || [])
    .filter((z) => {
      let a = Infinity,
        b = Infinity,
        c = -Infinity,
        d = -Infinity;
      for (const p of z.pts) {
        a = Math.min(a, p[0]);
        b = Math.min(b, p[1]);
        c = Math.max(c, p[0]);
        d = Math.max(d, p[1]);
      }
      return c >= rect.x && d >= rect.y && a <= rect.x + rect.size && b <= rect.y + rect.size;
    })
    .map((z) => ({
      ...z,
      pts: z.pts.map(tr),
      ...(z.holes && {holes: z.holes.map((ring) => ring.map(tr))}),
    }));
  R.lakes = (W.lakes || [])
    .filter((l) => {
      let a = Infinity,
        b = Infinity,
        c = -Infinity,
        d = -Infinity;
      for (const p of l.pts) {
        a = Math.min(a, p[0]);
        b = Math.min(b, p[1]);
        c = Math.max(c, p[0]);
        d = Math.max(d, p[1]);
      }
      return c >= rect.x && d >= rect.y && a <= rect.x + rect.size && b <= rect.y + rect.size;
    })
    .map((l) => ({...l, pts: l.pts.map(tr)}));
  R.vegZones = (W.vegZones || [])
    .filter((z) => {
      let a = Infinity,
        b = Infinity,
        c = -Infinity,
        d = -Infinity;
      for (const p of z.pts) {
        a = Math.min(a, p[0]);
        b = Math.min(b, p[1]);
        c = Math.max(c, p[0]);
        d = Math.max(d, p[1]);
      }
      return c >= rect.x && d >= rect.y && a <= rect.x + rect.size && b <= rect.y + rect.size;
    })
    .map((z) => movedGrove({...z, pts: z.pts.map(tr)}, tr));
  R.vegBiome = {...(W.vegBiome || {})};
  R.biomeEdges = (W.biomeEdges || []).map((edge) => ({...edge}));
  R.placed = (W.placed || [])
    .filter((one) => inR([one.x, one.y]))
    .map((one) => {
      const [x, y] = tr([one.x, one.y]);
      return {...structuredClone(one), x, y};
    });
  R.grovePresets = structuredClone(W.grovePresets || []);
  copyPlacedLinks(W, R);
  copyArrangement(W, R);
  copyLocalLook(W, R);
  return R;
}

function createRegion(rect, name, size, detailAmp) {
  // world is active here
  const R = cutRegion(rect, {name, size, detailAmp});
  docs.regions.push(R);
  activate(R);
  for (const rv of rivers) carveRiver(rv);
  saveActive();
  showBanner(
    `Регион «${name}»: ${fmtLen(meta.km * 1000)} в поперечнике, ${mppNow().toFixed(2)} м на пиксель. Здесь удобно рисовать обрывы (C), террасы (T) и участки под города (P). Вернуться к карте мира — кнопка «← Мир».`,
  );
  scheduleSave();
}
function activate(d) {
  const from = active;
  if (from !== d) dropPickedStyle(); // a style is tried on for the map that is seen
  if (from && from !== d) {
    leaveDrafts();
    rememberMap(from);
    noteMapLeft(from);
    keepWorldPicture();
  }
  if (from !== d) leaveHistory();
  draft = null;
  holdSketchSession();
  saveActive();
  mirror(d);
  takeSketchSession(d, !from);
  if (from !== d) ampFieldReset(); // its tiles belong to the document being left
  // the world carries the project's style; a world without one takes the style in use
  if (d.kind === 'world') {
    if (d.style) {
      if (JSON.stringify(styleResolve(d.style)) !== JSON.stringify(STYLE))
        applyStyle(d.style, {noSave: true});
    } else d.style = styleDocOf(STYLE);
  }
  refreshFlatStyle();
  renderAppearance();
  buildFields();
  resetBase();
  // every document keeps its own history; a caller that clears `active` first (a new or changed document) gets an
  // empty one
  if (!from) {
    forgetHistory(d);
    forgetMap(d);
    forgetAreaTree();
    projectOpened();
  }
  resetStudio();
  updUndo();
  putSelection([]);
  noteDrawnRecords();
  // a brush chosen by hand goes along between the world and its regions, but never into another map
  const isWorldTool = TOOLS.find((t) => t.id === tool).worldOnly;
  if (!from || (isWorldTool && isRegion())) resetTool();
  skCache.land = null;
  skCache.coast = null;
  skCache.plan = null;
  syncSketchUI();
  if (mode2d === 'height') {
    updHRange();
    markDirty(0, 0, N, N);
  }
  {
    const m = mppNow(),
      nice = (v) =>
        [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].reduce((a, b) =>
          Math.abs(b - v) < Math.abs(a - v) ? b : a,
        );
    if (!brush.tsUser) brush.terraceStep = nice(clamp(m * 0.5, 2, 200));
    if (!brush.ldUser) brush.lakeDepth = Math.round(clamp(m * 0.25, 6, 60)); // a coarse world map needs a deeper lake to show at all
    if (!brush.cnUser && !isSoftForm('canyon')) {
      brush.canyonTop = Math.round(clamp(m * 10, 60, 6000) / 10) * 10;
      brush.canyonFloor = Math.round(brush.canyonTop * 0.15);
      brush.canyonDepth = Math.round(clamp(m * 2, 30, 800) / 5) * 5;
    }
  }
  if (from && from !== d) recallMap(d);
  syncDocUI();
  syncRibbon();
  renderToolBody();
  renderProps();
  fit();
  if (from && from !== d) recallCameras(d);
  updateReadout(-1, -1); // the place under the pointer belonged to the other map
  syncMapOpts();
  if (isSceneShown()) build3D();
}
