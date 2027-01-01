// A generated town is a snapshot of a plot. Subsequent terrain edits are independent.
let editingTown = null;
let focusScene = null,
  focusDirection = null;
function inspectScene(pts, width = 0) {
  focusScene = townBounds(pts);
  if (pts.length === 2) {
    const vertical = Math.abs(surfaceHeight(pts[0]) - surfaceHeight(pts[1])) * vExag();
    // Fit the full drop, including a short ledge above and the splash pool below.
    focusScene.span = Math.max(
      focusScene.span * 1.3,
      Math.max(vertical * 1.47, width * 2.4) / mppNow(),
    );
  }
  focusDirection =
    pts.length === 2 ? Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) + 0.44 : null;
  const wasShown = isSceneShown() && isSceneReady();
  switchSpace('scene');
  if (space !== 'scene') focusScene = null;
  else if (wasShown) {
    leaveWalk();
    aimView3D(false); // the view is open already: only its camera goes there
  }
}
const townMarker = (p) => ['city', 'village', 'castle', 'port', 'outpost'].includes(p.type);
const maxMapZoom = () => Math.max(60, mppNow() * 3);
function frameFeature(pts, scale = 0.8) {
  const box = townBounds(pts),
    {width, height} = stageFree();
  cam.zoom = clamp(
    (Math.min(width, height) * scale) / Math.max(0.001, box.span),
    0.1,
    maxMapZoom(),
  );
  cam.x = width / 2 - box.x * cam.zoom;
  cam.y = height / 2 - box.y * cam.zoom;
  camMoved = true;
  updateZoomHud();
  needsDraw = true;
}
/** Opens a settlement in the panel. A click on the map leaves the camera alone; a choice from a list goes there. */
function selectTown(t, {isFramed = true} = {}) {
  editingTown = t;
  if (t) {
    selectedPoi = pois.findIndex((p) => townMarker(p) && pointInPoly(p.x, p.y, t.outline));
    if (isFramed) frameFeature(t.outline);
    revealLayers(['townsOn', 'showStruct']);
  }
  renderToolBody();
  needsDraw = true;
}

/** The planned settlement at a place of the map; a small one is caught by its centre. */
function townAt(x, y) {
  return towns.find(
    (t) =>
      t.outline && (pointInPoly(x, y, t.outline) || Math.hypot(t.x - x, t.y - y) * cam.zoom < 9),
  );
}

function townClick(x, y) {
  const p = pois[hitPoi(x, y)];
  const marker = p && townMarker(p) ? p : null;
  if (marker) {
    x = marker.x;
    y = marker.y;
  }
  const t = townAt(x, y);
  if (t) {
    selectTown(t, {isFramed: false});
    return;
  }
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  buildTown({x, y, marker, plot: plots[hitPlot(x, y)]});
}

function buildTown({x, y, plot, marker, previous, options: changes, variant = false}) {
  if (!previous && plot) {
    const match = towns.find(
      (t) => t.outline && JSON.stringify(t.outline) === JSON.stringify(plot.pts),
    );
    if (match) {
      selectTown(match);
      return;
    }
  }
  const options = {
    ...townDefaults,
    seed: meta.seed * 193 + towns.length * 6767,
    ...previous?.options,
    ...changes,
  };
  if (variant) options.seed += 7919;
  const outline = previous?.outline || plot?.pts || townOutline(x, y, options);
  const name =
    (!editingTown || previous ? $('townName')?.value.trim() : '') ||
    previous?.name ||
    marker?.name ||
    plot?.name ||
    tr(options.layout === 'village' ? 'Деревня' : 'Город') + ' ' + (towns.length + 1);
  const t = planTown(outline, name, options, previous ? {kept: keptParts(previous)} : {});
  if (t.error) {
    toast(t.error);
    return;
  }
  if (
    towns.some(
      (q) =>
        q !== previous && q.buildings.some((b) => b.pts.some((p) => pointInPoly(...p, outline))),
    )
  ) {
    toast('Здесь уже есть постройки. Выберите свободное место.');
    return;
  }
  if (previous && !towns.includes(previous)) return; // the settings are older than the last undo
  if (!(previous ? mayChangeRecord('towns', previous) : mayAddTo('towns'))) return;
  pushUndo();
  if (previous) {
    Object.assign(t, arrangementOf(previous));
    towns[towns.indexOf(previous)] = t;
    carryHidden(previous, t);
  } else towns.push(t);
  saveActive();
  scheduleSave();
  selectTown(t);
}

/** The tool «Поселение»: the list of plans and the settings of the next settlement. */
function townPanel(parts, binds, add, esc) {
  if (!towns.includes(editingTown)) editingTown = null;
  const t = editingTown;
  const plans = towns.filter((q) => q.outline);
  if (plans.length)
    parts.push(
      `<div class="field"><label for="townList">Поселения</label><select id="townList"><option value="-1">+ Создать</option>${plans.map((q, k) => `<option data-noi18n value="${k}" ${q === t ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select></div>`,
    );
  add(
    sliderRow('Радиус', 'townRadius', 60, 800, 10, townDefaults.radius, fmtLen, (v) => {
      townDefaults.radius = v;
      needsDraw = true;
    }),
  );
  if (t)
    parts.push('<p class="hint">План выбранного поселения меняется на вкладке «Выделение».</p>');
  else {
    parts.push(
      '<div class="field"><label for="townName">Название</label><input maxlength="60" id="townName" placeholder="Автоматически"></div>',
    );
    townStreetRows(townDefaults, parts, binds, add);
    parts.push(
      '<p class="hint">Для своей границы обведите площадку инструментом «Участок». Застройка учитывает уклон, дороги и воду.</p>',
    );
  }
  binds.push(() => {
    if (!$('townList')) return;
    $('townList').onchange = (e) => {
      const chosen = plans[+e.target.value] || null;
      if (!chosen) setTool('town'); // «Создать» needs the tool that builds
      selectTown(chosen);
    };
  });
}

/** Density, direction and walls of a plan: of the next settlement or of the selected one. */
function townStreetRows(options, parts, binds, add) {
  add(
    sliderRow(
      'Плотность',
      'townDensity',
      10,
      100,
      1,
      options.density,
      (v) => v + '%',
      (v) => (options.density = v),
    ),
  );
  add(
    sliderRow(
      'Поворот улиц',
      'townAngle',
      -90,
      90,
      1,
      options.angle,
      (v) => v + '°',
      (v) => (options.angle = v),
    ),
  );
  parts.push(
    `<label class="check"><input type="checkbox" id="townWalls" ${options.walls ? 'checked' : ''}> Стены и башни</label>`,
  );
  binds.push(() => {
    $('townWalls').onchange = (e) => {
      options.walls = e.target.checked;
    };
  });
}

/** Whether a settlement was planned here: one from a file is only buildings, streets and walls. */
const hasTownPlan = ({outline, options}) =>
  outline?.length > 2 &&
  options?.layout in TOWN_LAYOUTS &&
  [options.density, options.angle].every(Number.isFinite);

/** Settings of the selected settlement. */
function townSettings(t, parts, binds, add) {
  parts.push('<div id="townPartsBox"></div>');
  binds.push(() => $('townPartsBox').replaceWith(townPartsPanel(t)));
  if (hasTownPlan(t)) townPlanSettings(t, parts, binds, add);
  parts.push('<button class="btn danger" id="townDrop">Убрать застройку</button>');
  binds.push(() => {
    $('townDrop').onclick = () => deleteRefs([{list: 'towns', record: t}]);
  });
}

/** The plan of the selected settlement: it changes when «Применить» is pressed. */
function townPlanSettings(t, parts, binds, add) {
  const options = {...t.options};
  parts.push(
    `<div class="field"><label for="townLayout">Планировка</label><select id="townLayout">${Object.entries(
      TOWN_LAYOUTS,
    )
      .map(([id, name]) => `<option value="${id}">${name}</option>`)
      .join('')}</select></div>`,
  );
  townStreetRows(options, parts, binds, add);
  parts.push(
    `<div class="actiongrid">
        <button class="btn primary" id="townApply">Применить</button>
        <button class="btn" id="townVariant">Вариант</button>
      </div>`,
  );
  binds.push(() => {
    $('townLayout').value = options.layout;
    $('townLayout').onchange = (e) => {
      options.layout = e.target.value;
    };
    $('townApply').onclick = () => buildTown({previous: t, options});
    $('townVariant').onclick = () => buildTown({previous: t, options, variant: true});
  });
}

function drawTownDraft() {
  const [x, y] = hover;
  const plot = plots[hitPlot(x, y)];
  const p = pois[hitPoi(x, y)];
  const existing = towns.find((q) => q.outline && pointInPoly(x, y, q.outline));
  const pts =
    existing?.outline ||
    plot?.pts ||
    townOutline(p?.x ?? x, p?.y ?? y, {
      ...townDefaults,
      seed: meta.seed * 193 + towns.length * 6767,
    });
  ctx.save();
  townPath(ctx, pts, true);
  ctx.strokeStyle = dryGround(x, y) ? '#ffdb83' : '#ff786e';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

const isTownMarked = (t) =>
  ctx.canvas === cv && (tool === 'town' || tool === 'select') && editingTown === t;
const roofColor = (b) =>
  b.roof === 'gable' ? STYLE.buildings.roofs : ROOF_RGB[b.roof] || '#8f6f58';
function drawRoof(b) {
  const [a, c, d, e] = b.pts;
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  townPath(ctx, [a, c, mid(c, d), mid(a, e)], true);
  ctx.fillStyle = 'rgba(255,231,180,.33)';
  ctx.fill();
  townPath(ctx, b.pts, true);
}
function drawTownBase(t, mpp) {
  const box = townBounds(t.outline),
    [x, y] = toScreen(box.x, box.y),
    w = box.span * cam.zoom;
  if (
    x + w < 0 ||
    y + w < 0 ||
    x - w > (ctx.canvas.clientWidth || ctx.canvas.width) ||
    y - w > (ctx.canvas.clientHeight || ctx.canvas.height)
  )
    return false;
  if (w < 26) {
    if (!pois.some((p) => townMarker(p) && pointInPoly(p.x, p.y, t.outline)))
      drawPoi(
        {...t, type: t.options.layout === 'village' ? 'village' : 'city'},
        isTownMarked(t),
        isLayerShown('namesOn', 'map'),
      );
    return false;
  }
  townPath(ctx, t.outline, true);
  ctx.fillStyle = 'rgba(219,190,143,.32)';
  ctx.fill();
  if (isTownMarked(t)) {
    ctx.strokeStyle = '#f7c272';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (cam.zoom / mpp > 0.12) {
    ctx.save();
    ctx.translate(1.5, 2.5);
    ctx.fillStyle = 'rgba(34,20,12,.42)';
    for (const b of t.buildings) {
      townPath(ctx, b.pts, true);
      ctx.fill();
    }
    ctx.restore();
  }
  return true;
}
