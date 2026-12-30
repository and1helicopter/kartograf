/* ================= Regions ================= */
// eslint-disable-next-line prefer-const -- assigned in pointer.js, which shares this scope
let regionDrag = null,
  pendingRect = null;
function squareRect(a, b) {
  let size = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  size = clamp(size, 2, N);
  let x = b[0] < a[0] ? a[0] - size : a[0],
    y = b[1] < a[1] ? a[1] - size : a[1];
  x = clamp(x, 0, N - size);
  y = clamp(y, 0, N - size);
  return {x: +x.toFixed(2), y: +y.toFixed(2), size: +size.toFixed(2)};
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
      createRegion(rect, name, size, amp);
      if (doErode) {
        await erodeAll();
        undoStack.length = 0;
        updUndo();
      }
      toast('Регион создан');
    } finally {
      $('regCreate').disabled = false;
    }
  }, 40);
};
function createRegion(rect, name, size, detailAmp) {
  // world is active here
  saveActive();
  const W = docs.world;
  const mppW = (W.km * 1000) / W.N;
  const resW = new Uint8Array(W.N * W.N);
  for (let i = 0; i < resW.length; i++) resW[i] = resolvedBiome(i);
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
  const jA = mppW > 20 ? 1.6 : 0.5,
    jS = mppW * 1.2; // biome edge jitter: amplitude in world pixels, feature size in metres
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const wx = rect.x + ((x + 0.5) / size) * rect.size - 0.5,
        wy = rect.y + ((y + 0.5) / size) * rect.size - 0.5;
      let h = sampleCubic(W.elev, W.N, wx, wy);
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
      e[y * size + x] = clamp(h, -H_MAX, H_MAX);
      // biome edges: the world's pixel grid is jittered with noise so boundaries come out ragged, not stepped
      const jx = (nz.fbm(mx0 / jS + 21, my0 / jS + 4, 3) - 0.5) * 2 * jA,
        jy = (nz.fbm(mx0 / jS + 9, my0 / jS + 27, 3) - 0.5) * 2 * jA;
      const bi =
        resW[clamp(Math.round(wy + jy), 0, W.N - 1) * W.N + clamp(Math.round(wx + jx), 0, W.N - 1)];
      b[y * size + x] = e[y * size + x] >= 0 ? bi : 0;
    }
  R.elev = e;
  R.biome = b;
  const tr = (p) => [
    +(((p[0] - rect.x) / rect.size) * size).toFixed(2),
    +(((p[1] - rect.y) / rect.size) * size).toFixed(2),
  ];
  const inR = (p) =>
    p[0] >= rect.x && p[1] >= rect.y && p[0] <= rect.x + rect.size && p[1] <= rect.y + rect.size;
  R.towns = (W.towns || [])
    .filter((t) => t.buildings.some((b) => b.pts.some(inR)))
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
    .map((l) => Object.assign({}, l, {pts: l.pts.map(tr)}));
  R.roads = W.roads
    .filter((l) => l.pts.some(inR))
    .map((l) => ({width: l.width, pts: l.pts.map(tr)}));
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
    .map((z) => ({...z, pts: z.pts.map(tr)}));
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
    .map((z) => ({...z, pts: z.pts.map(tr)}));
  R.vegBiome = {...(W.vegBiome || {})};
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
  if (draft) draft = null;
  const from = active;
  saveActive();
  mirror(d);
  if (from !== d) ampFieldReset(); // its tiles belong to the document being left
  // the world carries the project's style; a world without one takes the style in use
  if (d.kind === 'world') {
    if (d.style) {
      if (JSON.stringify(styleResolve(d.style)) !== JSON.stringify(STYLE))
        applyStyle(d.style, {noSave: true});
    } else d.style = styleDocOf(STYLE);
  }
  buildFields();
  resetBase();
  // the history of the document being left is put aside, and the one of the document being opened comes back.
  // A caller that clears `active` first (a new or changed document) gets an empty history.
  if (from !== d) {
    if (from) undoKeep.set(from, {u: undoStack.slice(), r: redoStack.slice()});
    const kept = undoKeep.get(d);
    undoKeep.delete(d);
    undoStack.length = 0;
    redoStack.length = 0;
    if (kept) {
      undoStack.push(...kept.u);
      redoStack.push(...kept.r);
    }
  }
  resetStudio();
  updUndo();
  selectedPoi = -1;
  // a brush chosen by hand goes along between the world and its regions, but never into another map
  const isWorldTool = TOOLS.find((t) => t.id === tool).worldOnly;
  if (!from || (isWorldTool && isRegion())) resetTool();
  skCache.land = null;
  skCache.coast = null;
  skCache.plan = null;
  skSel = -1;
  skStroke = null;
  skDrag = null;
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
    if (!brush.cnUser) {
      brush.canyonTop = Math.round(clamp(m * 10, 60, 6000) / 10) * 10;
      brush.canyonFloor = Math.round(brush.canyonTop * 0.15);
      brush.canyonDepth = Math.round(clamp(m * 2, 30, 800) / 5) * 5;
    }
  }
  syncDocUI();
  syncRibbon();
  renderToolBody();
  renderProps();
  fit();
  updateReadout(-1, -1); // the place under the pointer belonged to the other map
  syncMapOpts();
  if (isSceneShown()) build3D();
}
