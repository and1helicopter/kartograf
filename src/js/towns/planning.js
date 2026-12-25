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
  switchSpace('scene');
  if (space !== 'scene') focusScene = null;
}
const townMarker = (p) => ['city', 'village', 'castle', 'port', 'outpost'].includes(p.type);
const maxMapZoom = () => Math.max(60, mppNow() * 3);
function frameFeature(pts, scale = 0.8) {
  const box = townBounds(pts),
    r = cv.getBoundingClientRect();
  const w = Math.max(
    r.width * 0.7,
    r.width - ($('mapOpts').classList.contains('collapsed') ? 0 : 208),
  );
  cam.zoom = clamp((Math.min(w, r.height) * scale) / Math.max(0.001, box.span), 0.1, maxMapZoom());
  cam.x = w / 2 - box.x * cam.zoom;
  cam.y = r.height / 2 - box.y * cam.zoom;
  camMoved = true;
  updateZoomHud();
  needsDraw = true;
}
/** Opens a settlement in the panel. A click on the map leaves the camera alone; a choice from a list goes there. */
function selectTown(t, {isFramed = true} = {}) {
  editingTown = t;
  if (t) {
    if (!showStruct) $('showStruct').click();
    $('townsOn').checked = true;
    selectedPoi = pois.findIndex((p) => townMarker(p) && pointInPoly(p.x, p.y, t.outline));
    if (isFramed) frameFeature(t.outline);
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
  const t = planTown(outline, name, options);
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
  pushUndo();
  if (previous) towns[towns.indexOf(previous)] = t;
  else towns.push(t);
  saveActive();
  scheduleSave();
  selectTown(t);
}

/** The actions of a settlement stay at the bottom of the panel while its fields scroll. */
function showTownActions(t) {
  const box = $('panelActions');
  box.innerHTML = `<b data-noi18n></b>
    <div class="actiongrid">
      <button class="btn small" id="townFocus">Показать на карте</button>
      <button class="btn small" id="townScene">Показать в 3D</button>
      <button class="btn small span-all" id="townPng">Сохранить план (PNG)</button>
      <button class="btn primary" id="townApply">Применить</button>
      <button class="btn" id="townVariant">Вариант</button>
    </div>`;
  box.querySelector('b').textContent = t.name;
  box.hidden = false;
}

function townPanel(parts, binds, add, esc) {
  if (!towns.includes(editingTown)) editingTown = null;
  const t = editingTown,
    o = t ? {...t.options} : townDefaults;
  const plans = towns.filter((q) => q.outline);
  if (plans.length)
    parts.push(
      `<div class="field"><label for="townList">Поселения</label><select id="townList"><option value="-1">+ Создать</option>${plans.map((q, k) => `<option data-noi18n value="${k}" ${q === t ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select></div>`,
    );
  if (t)
    parts.push(
      `<div class="plan-stats"><span>Зданий <b>${t.buildings.length}</b></span><span>Жителей ≈ <b>${t.population}</b></span></div>`,
    );
  parts.push(`<div class="field"><label for="townName">Название</label><input maxlength="60" id="townName" value="${esc(t?.name || '')}" placeholder="Автоматически"></div>
    <div class="field"><label for="townLayout">Планировка</label><select id="townLayout"><option value="old">Старый город</option><option value="grid">Регулярная</option><option value="village">Деревня</option></select></div>`);
  if (!t)
    add(
      sliderRow(
        'Радиус',
        'townRadius',
        60,
        800,
        10,
        o.radius,
        (v) => fmtLen(v),
        (v) => {
          o.radius = v;
          needsDraw = true;
        },
      ),
    );
  add(
    sliderRow(
      'Плотность',
      'townDensity',
      10,
      100,
      1,
      o.density,
      (v) => v + '%',
      (v) => (o.density = v),
    ),
  );
  add(
    sliderRow(
      'Поворот улиц',
      'townAngle',
      -90,
      90,
      1,
      o.angle,
      (v) => v + '°',
      (v) => (o.angle = v),
    ),
  );
  parts.push(
    `<label class="check"><input type="checkbox" id="townWalls" ${o.walls ? 'checked' : ''}> Стены и башни</label>`,
  );
  if (t)
    parts.push(
      '<hr class="sep"><button class="btn danger" id="townDrop">Убрать застройку</button>',
    );
  else
    parts.push(
      '<p class="hint">Для своей границы обведите площадку инструментом «Участок». Застройка учитывает уклон, дороги и воду.</p>',
    );
  binds.push(() => {
    if ($('townList'))
      $('townList').onchange = (e) => {
        const chosen = plans[+e.target.value] || null;
        if (!chosen) setTool('town'); // «Создать» needs the tool that builds
        selectTown(chosen);
      };
    $('townLayout').value = o.layout;
    $('townLayout').onchange = (e) => {
      o.layout = e.target.value;
    };
    $('townWalls').onchange = (e) => {
      o.walls = e.target.checked;
    };
    if (!t) return;
    showTownActions(t);
    $('townFocus').onclick = () => frameFeature(t.outline);
    $('townPng').onclick = async () => offerFile(slug(t.name) + '.png', await mapPicture(t));
    $('townScene').onclick = () => inspectScene(t.outline);
    $('townApply').onclick = () => buildTown({previous: t, options: o});
    $('townVariant').onclick = () => buildTown({previous: t, options: o, variant: true});
    $('townDrop').onclick = () => {
      pushUndo();
      towns.splice(towns.indexOf(t), 1);
      saveActive();
      scheduleSave();
      selectTown(null);
    };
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
        $('namesOn').checked,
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
