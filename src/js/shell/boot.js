/* ================= Boot ================= */
async function boot() {
  const wasPair = paneOptions.isOpen; // the first page always begins with one view
  loadUi();
  {
    let l = null;
    try {
      l = localStorage.getItem(LANG_KEY);
    } catch {}
    if (!l)
      l = (navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language || 'ru']
      ).some((x) => /^ru\b/i.test(x))
        ? 'ru'
        : 'en';
    setLang(l);
  }
  styleFx();
  const rec = await loadAutosave();
  let isHistoryDamaged = false;
  if (rec) {
    docs.world = rec.world;
    docs.regions = rec.regions;
    active = null;
    activate(rec.active >= 0 && rec.regions[rec.active] ? rec.regions[rec.active] : rec.world);
    const problem = installHistory(rec);
    if (problem) toast(problem);
    isHistoryDamaged = !!problem;
    fileDirty = rec.dirty;
    projectState().place = rec.place;
    projectState().unread = rec.unread || [];
    if (rec.dirty) projectState().savedAt = rec.savedAt;
    else noteAsWritten(rec.savedAt);
    recoveryAt = rec.at;
    noteCopy(docs.world, rec.at, projectRevision);
    setSaveState('saved');
  } else {
    makeSample();
    active = null;
    activate(docs.world);
    fileDirty = false; // the untouched example is replaced without asking
  }
  beginWithStart(!!rec);
  // the record with the part that could not be read goes to «Восстановление» before anything replaces it
  if (isHistoryDamaged) ownStamp = UNREAD;
  if (rec?.session) projectState().sessionId = rec.session.id;
  tidyVersions();
  syncMapOpts();
  applyLayout();
  if (rec?.session?.view) putSessionBack(rec.session);
  else {
    if (wasPair && isHome()) showPair();
    putSessionBack(rec?.session);
  }
  requestAnimationFrame(() => {
    resizeCanvas();
    if (!camMoved) fit();
  });
  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(() =>
      requestAnimationFrame(() => {
        if (!camMoved) {
          resizeCanvas();
          fit();
        }
      }),
    );
  window.addEventListener('resize', () => {
    needsDraw = true;
  });
  watchStage();
  loop();
}
window.__kartograf = {
  setStyle: (st) => applyStyle(typeof st === 'string' ? {id: st} : st),
  style: () => STYLE,
  setLang: (l) => setLang(l),
  styleFiles: () => styleFiles(() => {}).then((r) => r.files.map((f) => [f.name, f.data.length])),
  openGuide: (s) => openGuide(s),
  openSettings: (section) => openSettings(section),
  buildExport,
  serializeProject,
  loadProject,
  createRegion,
  activate,
  erodeAll,
  setTool,
  build3D: () => build3D(),
  world: () => docs.world,
  regions: () => docs.regions,
  state: () => ({
    N,
    kind: active && active.kind,
    name: meta.name,
    km: meta.km,
    pois: pois.length,
    rivers: rivers.length,
    roads: roads.length,
    cliffs: cliffs.length,
    plots: plots.length,
    zones: zones.length,
    towns: towns.length,
    buildings: towns.reduce((a, t) => a + t.buildings.length, 0),
    proposals: proposals.length,
    tab,
  }),
  addPoi: (type, x, y, params) => {
    pois.push(
      Object.assign(
        {type, name: (POI_TYPES.find((t) => t.id === type) || {}).name || type, x, y},
        POI_DEFAULTS[type] || {},
        params || {},
      ),
    );
    saveActive();
    needsDraw = true;
    return pois.length - 1;
  },
  addVeg: (pts, o) => {
    pushUndo();
    vegZones.push(
      Object.assign(
        {name: 'Растительность', pts, perHa: 120, share: [0.5, 0.5, 0, 0], grass: 0.6, bush: 0.2},
        o || {},
      ),
    );
    saveActive();
  },
  vegOf: (id) => vegOfBiome(id),
  vegExport: (id) => vegExport(id),
  rasterVegMask: (M) => rasterVeg(M),
  setVegBiome: (id, o) => {
    vegBiome[id] = Object.assign({}, vegBiome[id] || {}, o);
    saveActive();
  },
  addLake: (pts, opts) => {
    pushUndo();
    const {lake: l, M} = makeLake(pts, Object.assign({name: 'Озеро'}, opts || {}));
    markDirty(M.x0, M.y0, M.x1 + 1, M.y1 + 1);
    saveActive();
    return l.level;
  },
  lakeCover: (k) => lakeCover(lakes[k]),
  lakeList: () => lakes.map((l) => ({name: l.name, level: l.level, depth: l.depth})),
  project3D: (x, y) => {
    const h = surfaceAt(x, y);
    const v = new T3.THREE.Vector3(
      (x / N - 0.5) * 1000,
      (h - built.baseH) * built.upm * T3.group.scale.y,
      (y / N - 0.5) * 1000,
    );
    v.project(T3.camera);
    const r = T3.renderer.domElement.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
  addZone: (type, pts, paint) => {
    const t = ZONE_TYPES.find((z) => z.id === type) || ZONE_TYPES[0];
    const z = {type: t.id, name: t.name, pts};
    if (paint) paintZoneBiome(z);
    zones.push(z);
    saveActive();
    needsDraw = true;
  },
  selectPoi: (k) => {
    const p = pois[k];
    if (p) setTab(isStructPoi(p) ? 'struct' : 'nature');
    selectedPoi = k;
    setTool('poi');
    renderToolBody();
  },
  proposals: () => proposals,
  prof: () => {
    const t = [];
    let t0 = performance.now();
    bioUpdate(0, 0, N, N);
    t.push(['bio', performance.now() - t0]);
    t0 = performance.now();
    for (let y = 0; y < N; y += 256) biomeBlendRect(0, y, N, Math.min(N, y + 256), blendMap);
    t.push(['blend', performance.now() - t0]);
    t0 = performance.now();
    recolor(0, 0, N, N, new Uint8ClampedArray(N * N * 4), 'height');
    t.push(['recolorHeight', performance.now() - t0]);
    t0 = performance.now();
    recolor(0, 0, N, N, new Uint8ClampedArray(N * N * 4), 'map');
    t.push(['recolorMap', performance.now() - t0]);
    return t;
  },
  amp: () => ({ok: ampInit(), workers: AMP.workers.length, rate: AMP_RATE}),
  dp: () => ({
    img: !!DP.img,
    cur: !!DP.img && DP.ver === editVer,
    view: DP.view,
    rect: DP.rect,
    first: !!DP.first && dpIsCurrent(DP.first),
  }),
  terrainInfo: () => terrainInfo(),
  surfaceAt: (x, y) => surfaceAt(x, y),
  whenRefined: () => whenRefined(),
  plants: () => plantsInfo(),
  frameStats: () => frameStats(),
  relief: {
    info: () => ampFieldInfo(),
    lattice: () => exportLattice(),
    prepare: (mOut) => ampFieldPrepare(mOut, {priority: 1}).then(() => ampFieldInfo()),
    heights: (vertices) => ampLatticeHeights(vertices),
    window: (w) => dpHeights(w).then((heights) => Array.from(heights)),
    // the page without workers, as in a sandboxed frame
    blockWorkers: () => {
      ampInit();
      ampBroken();
    },
  },
  upscale: () => upscaleGrid(),
  // the end of a task of a test: the ground of the open map, higher by some metres, goes the way of a real result
  finishTask: (task, rise) =>
    commitHeights(
      task,
      elev.map((height) => height + rise),
    ),
  elevAt: (x, y) => elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)],
  brush: () => brush,
  ero: () => ero,
  riversN: () => rivers.length,
  undo: () => undo(),
  N: () => N,
  screenOf: (x, y) => {
    const r = cv.getBoundingClientRect();
    const [sx, sy] = toScreen(x, y);
    return [r.left + sx, r.top + sy];
  },
  sketch: () => sketch,
  setSketch: (o) => {
    Object.assign(sketch, o);
    skChanged();
    renderToolBody();
  },
  skStage: (s) => setSkStage(s),
  newSketch: (size, km, seed, name) => newSketchWorld(size, km, seed, name),
  inSketch: () => inSketch(),
  heightStats: (pts) => {
    let a = Infinity,
      b = Infinity,
      c = -Infinity,
      d = -Infinity;
    for (const p of pts) {
      a = Math.min(a, p[0]);
      b = Math.min(b, p[1]);
      c = Math.max(c, p[0]);
      d = Math.max(d, p[1]);
    }
    let s1 = 0,
      s2 = 0,
      n = 0;
    for (let y = Math.max(0, Math.floor(b)); y <= Math.min(N - 1, Math.ceil(d)); y++)
      for (let x = Math.max(0, Math.floor(a)); x <= Math.min(N - 1, Math.ceil(c)); x++)
        if (pointInPoly(x + 0.5, y + 0.5, pts)) {
          const v = elev[y * N + x];
          s1 += v;
          s2 += v * v;
          n++;
        }
    const m = s1 / n;
    return {n, mean: +m.toFixed(2), sd: +Math.sqrt(Math.max(0, s2 / n - m * m)).toFixed(3)};
  },
  setTab,
  addProposals: (g) => addProposals(g ? (pr) => propGroup(pr) === g : () => true),
  propGroups: () => [...propGroups()].map(([g, l]) => [g, l.length]),
  setShowStruct: (v) => {
    $('showStruct').checked = v;
    $('showStruct').onchange({target: $('showStruct')});
  },
  focusPoi: (k, r, theta, phi) => {
    const p = pois[k];
    if (!p || !built) return;
    const h = surfaceAt(p.x, p.y);
    const {baseH, upm} = built;
    let y = (Math.max(h, 0) - baseH) * upm;
    if (p.type === 'skyisle') y += (p.alt || 300) * upm;
    else if (STRUCT.has(p.type)) y += ((p.d || 900) * upm * 0.35) / vExag();
    Object.assign(orbit, {
      tx: (p.x / N - 0.5) * 1000,
      tz: (p.y / N - 0.5) * 1000,
      ty: y,
      r,
      theta,
      phi,
    });
    applyOrbit();
  },
  dabAt: (x, y, t) => {
    const prev = tool;
    tool = t;
    dab(x, y, 1);
    tool = prev;
  },
  peakAt: (x, y, o) => {
    Object.assign(brush, o || {});
    return placePeak(x, y);
  },
  elevRef: () => elev,
  evo: (Ht, n, mpp, opt) => {
    const it = evolveRelief(Ht, n, mpp, opt);
    let r;
    while (!(r = it.next()).done);
    return r.value;
  },
  addCliff: (pts, opts) => {
    const cl = Object.assign(
      {
        pts,
        height: brush.cliffH,
        slope: brush.cliffSlope,
        reach: brush.cliffReach,
        jag: brush.cliffJag,
        side: brush.cliffSide,
      },
      opts || {},
    );
    applyCliff(cl);
    cliffs.push(cl);
    saveActive();
  },
  addPlot: (pts, opts) => {
    const pl = Object.assign(
      {type: 'district', name: 'Квартал', pts, flatten: true, margin: 12, wall: false, level: null},
      opts || {},
    );
    applyPlot(pl);
    plots.push(pl);
    saveActive();
    return pl.level;
  },
  heightAt: (x, y) => elev[Math.floor(y) * N + Math.floor(x)],
  runIslandDemo,
  runRingsWorld,
  refToggle: () => {
    refOn = !refOn;
    syncRefBtn();
    needsDraw = true;
  },
  setView: (v) => setView(v),
  orbit: (o) => {
    Object.assign(orbit, o);
    applyOrbit();
  },
  look: (l) => {
    v3.look = l;
    build3D();
  },
  viewState: () => ({view, mode2d}),
  pairState: () => ({
    isPair,
    space,
    arrangement: shownArrangement(),
    awayView,
    isLinked,
    locked: [...lockedViews],
    tools: {active: armedTool(), map: parkedViews.map?.tool, scene: parkedViews.scene?.tool},
    pose: isCameraReady(cameraView()) && cameraPose(cameraView()),
    places: {
      map: isCameraReady('map') && cameraPlace('map'),
      scene: isCameraReady('scene') && cameraPlace('scene'),
    },
  }),
  walk: () => walkInfo(),
  grid: () => mapGridInfo(),
  envelope: () => {
    const n = N,
      S = meta.km * 1000,
      w = 512,
      R = sketchRaster(sketch, N, w, sketch.opt.seed, S),
      foot = sketch.opt.foot ?? 0.55;
    const hs = clamp(Math.pow(S / 100000, 0.6), 0.16, 1) * (sketch.opt.hMul || 1),
      fs = clamp(Math.pow(S / 100000, 0.8), 0.1, 1);
    const it = worldFromClasses(R.cls, w, w, {
      n,
      S,
      seed: sketch.opt.seed,
      margin: 0,
      hScale: hs,
      fScale: fs,
      mtnBlur: 5 + Math.round(4 * foot),
      footAmp: 0.6 + 0.9 * foot,
      crest: 1,
      noErosion: true,
      fields: {
        hills: boxMeanWH(R.hills, w, w, 2),
        mtnAmp: boxMeanWH(R.amp, w, w, 4),
        swamp: boxMeanWH(R.swamp, w, w, 1),
        meadow: boxMeanWH(R.meadow, w, w, 1),
        foot: boxMeanWH(R.foot, w, w, 2),
        plat: boxMeanWH(R.plat, w, w, 2),
      },
    });
    let r;
    while (!(r = it.next()).done);
    const W = r.value;
    const b64 = (a) => {
      const u = new Uint8Array(a.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 32768)
        s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      return btoa(s);
    };
    return {
      n,
      S,
      H: b64(W.H),
      plat: b64(W.P.plat),
      mtn: b64(W.P.mtn),
      lines: sketch.lines.map((l) => ({kind: l.kind, w: l.w, pts: l.pts, river: l.river})),
    };
  },
  mapElev: (f) => {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        elev[i] = f(x, y, elev[i]);
      }
    markDirty(0, 0, N, N);
    saveActive();
  },
  lineTool: (kind, pts, over) => {
    Object.assign(brush, over || {});
    tool = kind;
    draft = {kind, pts: pts.map((p) => p.slice())};
    finishDraft();
    saveActive();
  },
  riverList: () =>
    rivers.map((r) => ({
      kind: r.kind || '',
      w: r.width,
      km2: r.km2 || 0,
      name: r.name || '',
      n: r.pts.length,
      a: r.pts[0],
      b: r.pts[r.pts.length - 1],
    })),
  zoom: () => cam.zoom,
  camera: () => ({...cam}),
  undoN: undoDepth,
  startTask, // the tests run a task of their own through the real list and locks
  setUi: (id, mode) => applyUi(id, mode),
  ui: () => ({theme: uiTheme, mode: uiMode}),
  commands: () =>
    [...COMMANDS.values()].map(({id, group, name, keys, spaces, isTool, isPlanned}) => {
      const kind = groupById(group)?.kind;
      return {id, group, kind, name, keys, spaces, isTool: !!isTool, isPlanned: !!isPlanned};
    }),
  layout: () => structuredClone({current: frameLayout, named: namedLayouts}),
  mapCol: () => MAPCOL.sel,
  exportTargets: () => Object.keys(EXPORT_TARGETS),
  exportTargetFns: {
    normalizeExportTarget,
    exportTargetResolution,
    exportTargetPreset,
    targetWorldBlock,
    targetGuide,
  },
  exportTarget: () => currentExportTarget(),
  setExportTarget,
  parseProject,
  saveInfo: () => ({state: saveState, dirty: fileDirty, mark: saveMark()}),
  keptList,
  mapPicture,
  hl: () => hlObj,
  tool: () => tool,
  canyonCourses: () => canyons.map((c) => c.course),
  mapImage: () => {
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const img = new ImageData(N, N);
    recolor(0, 0, N, N, img.data, 'map');
    c.getContext('2d').putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  },
};
boot();
