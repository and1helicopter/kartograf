// A depressed flooded cell drains into the lake, never through it. Work on a
// bounded grid: the priority flood holds several arrays per cell.
function runoffGrid() {
  const n = Math.min(N, 1024);
  const factor = N / n;
  const bed =
    factor === 1
      ? elev.slice()
      : Number.isInteger(factor)
        ? downsampleBox(elev, N, factor)
        : resampleHeights(n);
  if (lakeLvl)
    for (let i = 0; i < elev.length; i++)
      if (lakeLvl[i] > elev[i])
        bed[Math.floor(Math.floor(i / N) / factor) * n + Math.floor((i % N) / factor)] = -0.01;
  return {bed, n, factor};
}
const hydro = {density: 45, drop: 12, incise: false, basin: false};

// Follow the connected area below the spill level. Walk the outside edge clockwise,
// keeping water on the right at corner contacts. High islands stay dry via lakeLvl.
function fillBasin(x, y) {
  if (!dryGround(x, y)) {
    toast('Выберите низину на суше.');
    return;
  }
  const {bed, n, factor} = runoffGrid();
  const start = Math.floor(y / factor) * n + Math.floor(x / factor);
  const spill = drainage(bed, n, true)[start];
  if (spill <= bed[start] || bed[start] <= 0) {
    toast('Здесь вода стекает дальше. Укажите дно замкнутой впадины.');
    return;
  }
  function flood(seed, level) {
    const inside = new Uint8Array(n * n),
      queue = [seed];
    inside[seed] = 1;
    let low = seed,
      first = seed;
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k];
      if (bed[i] < bed[low]) low = i;
      if (i < first) first = i;
      for (const j of [i - 1, i + 1, i - n, i + n]) {
        if (!inside[j] && bed[j] < level) {
          if (j < n || j >= n * (n - 1) || j % n === 0 || j % n === n - 1 || bed[j] <= 0)
            return null;
          inside[j] = 1;
          queue.push(j);
        }
      }
    }
    return {inside, first, low, count: queue.length};
  }
  const basin = flood(start, spill);
  if (!basin) {
    toast('У впадины есть выход к воде или к границе карты.');
    return;
  }
  const floor = bed[basin.low],
    level = Math.min(spill, floor + brush.lakeDepth);
  const {inside, first, count} = level === spill ? basin : flood(basin.low, level);
  let u = first % n,
    v = Math.floor(first / n),
    dir = 0;
  const pts = [[u * factor, v * factor]];
  for (let k = 0; k < 4 * count; k++) {
    u += [1, 0, -1, 0][dir];
    v += [0, 1, 0, -1][dir];
    if (v * n + u === first) break;
    const i = v * n + u,
      right = [i, i - 1, i - n - 1, i - n];
    const next = [(dir + 1) % 4, dir, (dir + 3) % 4].find(
      (d) => inside[right[d]] && !inside[right[(d + 3) % 4]],
    );
    if (next === undefined) return;
    if (next !== dir) pts.push([u * factor, v * factor]);
    dir = next;
  }
  if (pts.length < 3) return;
  const lake = {pts, level, depth: level - floor, name: tr('Озеро') + ' ' + (lakes.length + 1)};
  if (!mayAddTo('lakes')) return;
  pushUndo();
  lakes.push(lake);
  rebuildLakes();
  lakeDirty(lake);
  commitWater();
  toast(`Озеро на высоте ${Math.round(level)} м`);
}
function generateDrainage() {
  if (hydro.incise && !mayChangeHeights()) return;
  const {bed, n, factor} = runoffGrid();
  const network = riverNetwork(bed, n, mppNow() * factor, {
    seed: meta.seed,
    dens: hydro.density / 100,
  }).filter((r) => r.pts.length >= 2);
  if (!network.length) {
    toast('Недостаточно стока. Увеличьте густоту сети.');
    return;
  }
  if (!mayAddTo('rivers')) return;
  const keep = rivers.filter((r) => !r.runoff || isRecordLocked('rivers', r));
  const locked = keep.filter((r) => r.runoff).map((record) => ({list: 'rivers', record}));
  pushUndo();
  for (const r of network) {
    r.pts = r.pts.map(([x, y]) => [x * factor, y * factor]);
    r.runoff = true;
    if (hydro.incise) carveRiver(r);
    r.falls = findFalls(r);
  }
  rivers = keep.concat(network);
  commitWater();
  if (locked.length) tellSkipped(`Рассчитано рек: ${network.length}`, locked);
}

function traceSpring(x, y) {
  if (!dryGround(x, y)) {
    toast('Выберите исток на суше.');
    return;
  }
  const {bed, n, factor} = runoffGrid(),
    {rec} = drainage(bed, n);
  const path = [];
  for (let i = Math.floor(y / factor) * n + Math.floor(x / factor); i >= 0; i = rec[i]) {
    const px = ((i % n) + 0.5) * factor,
      py = (Math.floor(i / n) + 0.5) * factor;
    const join = snapLine(rivers, px, py, 0.8 * factor);
    if (join) {
      path.push([join.x, join.y]);
      break;
    }
    path.push([px, py]);
    if (bed[i] < 0) break;
  }
  if (path.length < 3) {
    toast('Исток слишком близко к воде или границе карты.');
    return;
  }
  const pts = thinPts(chaikin(path, 2), factor * 0.8);
  const r = {pts, width: brush.riverW, kind: drawnRiverKind(pts, brush.riverW), role: 'spring'};
  if (hydro.incise && !mayChangeHeights()) return;
  if (!mayAddTo('rivers')) return;
  pushUndo();
  if (hydro.incise) carveRiver(r);
  r.falls = findFalls(r);
  rivers.push(r);
  lastRiver = r;
  commitWater();
}

/** What has just been changed in the water is seen even when the layer is hidden. */
const revealWater = () => revealLayers(['waterOn'], 'map');
function commitWater() {
  revealWater();
  wetPreview = null;
  saveActive();
  scheduleSave();
  needsDraw = true;
  renderToolBody();
}

/** @param {?Float32Array} [levels] water of the lakes that count, see `lakeLevels`; null: there are none */
function surfaceHeight([x, y], levels = lakeLvl) {
  const i = clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1);
  return levels && levels[i] > elev[i]
    ? levels[i]
    : Math.max(0, sampleCubic(elev, N, x - 0.5, y - 0.5));
}

// The stored segment index survives grid upscaling. Recheck drops after sculpting.
function cascade(r, index, levels = lakeLvl) {
  const a = r.pts[index],
    b = r.pts[index + 1];
  if (!a || !b || !dryGround(...a, levels)) return null;
  if (b[0] < 0 || b[1] < 0 || b[0] >= N || b[1] >= N) return null;
  const length = Math.hypot(a[0] - b[0], a[1] - b[1]) * mppNow();
  const top = surfaceHeight(a, levels),
    bottom = surfaceHeight(b, levels),
    drop = top - bottom;
  if (length < 0.1 || drop < 2 || drop / length < 0.35) return null;
  return {index, a, b, top, bottom, drop, length};
}
function findFalls(r) {
  const candidates = [];
  for (let i = 0; i < r.pts.length - 1; i++) {
    const f = cascade(r, i);
    if (f && f.drop >= hydro.drop && f.drop >= f.length * 0.55) candidates.push(f);
  }
  const picks = [];
  for (const f of candidates.sort((a, b) => b.drop - a.drop)) {
    if (picks.every((q) => Math.abs(q.index - f.index) > 4)) picks.push(f);
    if (picks.length === 4) break;
  }
  return picks.map((f) => f.index);
}
/** The waterfalls of a river. @param {?Float32Array} [levels] as for `surfaceHeight` */
function cascades(r, levels = lakeLvl) {
  return (r.falls || []).map((i) => cascade(r, i, levels)).filter(Boolean);
}
function toggleFall(x, y) {
  const hit = snapLine(rivers, x, y, 14 / cam.zoom);
  if (!hit) {
    toast('Щёлкните по руслу реки.');
    return;
  }
  const r = rivers[hit.k],
    f = cascade(r, hit.seg);
  if (!f) {
    toast('На этом отрезке нужен перепад от 2 м и уклон от 35%.');
    return;
  }
  if (!mayChangeRecord('rivers', r)) return;
  pushUndo();
  r.falls = r.falls || [];
  if (r.falls.includes(hit.seg)) r.falls = r.falls.filter((i) => i !== hit.seg);
  else r.falls.push(hit.seg);
  commitWater();
}

// A reach can be selected from its list or a waterfall. Width changes the
// visible channel and its exported mask, leaving the terrain underneath intact.
function widthField(r) {
  return `<input type="number" class="w-num-sm" min="1" max="2000" step="0.1" value="${+r.width.toFixed(1)}" title="Ширина русла, м" aria-label="Ширина русла, м">`;
}
function bindWidth(input, r) {
  input.onchange = () => {
    if (!input.value || !input.validity.valid || +input.value === r.width) {
      input.value = +r.width.toFixed(1);
      return;
    }
    if (!mayChangeRecord('rivers', r)) {
      input.value = +r.width.toFixed(1);
      return;
    }
    pushUndo();
    r.width = +input.value;
    if (r.runoff || r.role === 'spring') r.kind = drawnRiverKind(r.pts, r.width);
    commitWater();
  };
}
function riverList(parts, binds, esc) {
  if (!rivers.length) return;
  parts.push(
    `<b class="panelLabel">Ширина русла, м</b><div class="zlist olist">${rivers
      .map(
        (r, i) => `<div class="row" data-hl="river:${i}">
  <button class="btn small oname" data-focus-river="${i}" title="Показать на карте">${r.name ? esc(r.name) : tr('Река ' + (i + 1))} · ${tr(RIVER_KINDS[r.kind] || 'река')}</button>
  ${widthField(r)}<button class="btn small" aria-label="Удалить" data-odel="river:${i}">✕</button></div>`,
      )
      .join('')}</div>`,
  );
  binds.push(() => {
    document.querySelectorAll('[data-focus-river]').forEach((button, i) => {
      const r = rivers[i];
      const row = button.parentElement;
      button.onclick = () => {
        revealWater();
        frameFeature(r.pts, 0.7);
      };
      bindWidth(row.querySelector('input'), r);
      row.querySelector('[data-odel]').onclick = () => deleteRefs([{list: 'rivers', record: r}]);
    });
  });
}

function waterPanel(parts, binds, add) {
  if (tool === 'runoff') {
    add(
      sliderRow(
        'Ширина от истока',
        'springWidth',
        2,
        200,
        1,
        brush.riverW,
        fmtLen,
        (v) => (brush.riverW = v),
      ),
    );
    parts.push(`<label class="check"><input type="checkbox" id="incise" ${hydro.incise ? 'checked' : ''}> Врезать русла в рельеф</label>
    <hr class="sep"><b class="panelLabel">Речная сеть</b>`);
    add(
      sliderRow(
        'Густота',
        'drainDensity',
        0,
        100,
        1,
        hydro.density,
        (v) => v + '%',
        (v) => (hydro.density = v),
      ),
    );
    parts.push(
      '<button class="btn primary" id="drainGenerate">Рассчитать по рельефу</button><p class="hint">Заменяет только автоматическую сеть. Ручные реки и заданные истоки сохраняются. Старые углубления останутся в рельефе.</p>',
    );
    binds.push(() => {
      $('incise').onchange = (e) => (hydro.incise = e.target.checked);
      $('drainGenerate').onclick = generateDrainage;
    });
  } else {
    add(
      sliderRow(
        'Минимальный перепад',
        'fallDrop',
        2,
        200,
        1,
        hydro.drop,
        fmtLen,
        (v) => (hydro.drop = v),
      ),
    );
    const list = rivers
      .flatMap((r) => cascades(r).map((f) => ({...f, r})))
      .sort((a, b) => b.drop - a.drop);
    parts.push(`<button class="btn primary" id="findFalls">Пересчитать водопады</button>
      <p class="hint">Поиск заменит выбор на всех реках. Уклон от 55%, до четырёх водопадов на русло.</p>
      <b class="panelLabel">Водопады · ${list.length}</b>
      ${list.length ? '<span class="hint">Ширина русла, м</span>' : ''}
      <div class="zlist olist">${list.map((f, k) => `<div class="row"><button class="btn small" data-fall="${k}">${k + 1} · ↓ ${fmtLen(f.drop)}</button>${widthField(f.r)}<button class="btn small" data-3d-fall="${k}">3D</button><button class="btn small" aria-label="Удалить" data-del-fall="${k}">✕</button></div>`).join('')}</div>`);
    binds.push(() => {
      $('findFalls').onclick = () => {
        const {free, locked} = splitLocked(rivers.map((record) => ({list: 'rivers', record})));
        if (!free.length) {
          if (locked.length) showBlock(null, refsBlock(locked));
          return;
        }
        pushUndo();
        for (const {record} of free) record.falls = findFalls(record);
        commitWater();
        if (locked.length) tellSkipped(`Изменено: ${free.length}`, locked);
      };
      list.forEach(({a, b, r, index}, k) => {
        const button = document.querySelector('[data-fall="' + k + '"]');
        bindWidth(button.parentElement.querySelector('input'), r);
        button.onclick = () => {
          revealWater();
          frameFeature([a, b], 0.32);
        };
        document.querySelector('[data-3d-fall="' + k + '"]').onclick = () =>
          inspectScene([a, b], r.width);
        document.querySelector('[data-del-fall="' + k + '"]').onclick = () => {
          if (!mayChangeRecord('rivers', r)) return;
          pushUndo();
          r.falls = r.falls.filter((i) => i !== index);
          commitWater();
        };
      });
    });
  }
}
function drawRipples(pts, w) {
  ctx.save();
  ctx.lineWidth = clamp(w * 0.023, 0.6, 1.8);
  ctx.strokeStyle = 'rgba(218,252,250,.53)';
  ctx.beginPath();
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = toScreen(...pts[i - 1]),
      [u, v] = toScreen(...pts[i]);
    if (
      Math.min(x, u) > cv.clientWidth + w ||
      Math.max(x, u) < -w ||
      Math.min(y, v) > cv.clientHeight + w ||
      Math.max(y, v) < -w
    )
      continue;
    const dx = u - x,
      dy = v - y,
      l = Math.hypot(dx, dy);
    if (l < 1) continue;
    const count = Math.min(80, Math.ceil((l / w) * 4));
    for (let k = 0; k < count; k++) {
      const s = texHash(i, k, 1),
        offset = ((texHash(i, k, 4) - 0.5) * w * 0.8) / l,
        r = Math.min(0.18, (w / l) * (0.07 + texHash(i, k, 2) * 0.3));
      const px = x + dx * s - dy * offset,
        py = y + dy * s + dx * offset;
      ctx.moveTo(px, py);
      ctx.lineTo(px + dx * r, py + dy * r);
    }
  }
  ctx.stroke();
  ctx.restore();
}
function drawRiverFeature(r, mpp) {
  drawLine(r.pts, 'river', r.width / mpp, false, r.kind);
  for (const f of cascades(r)) {
    const [x, y] = toScreen(...f.a),
      [u, v] = toScreen(...f.b);
    if (tool !== 'falls' && Math.hypot(x - u, y - v) < 7) continue;
    ctx.save();
    ctx.translate((x + u) / 2, (y + v) / 2);
    ctx.rotate(Math.atan2(v - y, u - x));
    const half = Math.max(5, ((r.width * cam.zoom) / mpp) * 0.52);
    ctx.beginPath();
    for (const i of [-3, 1]) {
      ctx.moveTo(i, -half);
      ctx.lineTo(i + 3, 0);
      ctx.lineTo(i, half);
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#18546e';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ecffff';
    ctx.stroke();
    ctx.restore();
  }
}
