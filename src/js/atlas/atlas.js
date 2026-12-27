// Artwork uses a 1000 × 1000 page, independent of the heightmap resolution.
const papers = [
  {
    name: 'Пергамент',
    land: [231, 211, 166],
    sea: [148, 176, 174],
    ink: '#563f29',
    line: '#a04f36',
    font: 'Georgia',
  },
  {
    name: 'Атлас',
    land: [204, 215, 179],
    sea: [144, 194, 210],
    ink: '#273c36',
    line: '#b6422c',
    font: 'Georgia',
  },
  {
    name: 'Полночь',
    land: [59, 81, 88],
    sea: [19, 35, 48],
    ink: '#f6dfb1',
    line: '#efab5f',
    font: 'Segoe UI',
  },
];
const markTypes = {town: 'Город', peak: 'Гора', wood: 'Лес', text: 'Подпись', trail: 'Маршрут'};
const pageCoord = (v) => clamp(Number(v) || 0, 0, 1000);
const cleanName = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');
function normalizeArtwork(d) {
  const a = d.atlas;
  d.atlas = {
    ornament: a?.ornament !== false,
    labels: a?.labels !== false,
    style: Number.isInteger(a?.style) && papers[a.style] ? a.style : 0,
    marks: [],
  };
  if (Array.isArray(a?.marks))
    for (const m of a.marks) {
      if (!m || !Object.hasOwn(markTypes, m.type)) continue;
      const pts = Array.isArray(m.pts)
        ? m.pts.filter(Array.isArray).map((p) => [pageCoord(p[0]), pageCoord(p[1])])
        : [];
      if (m.type === 'trail' && !pts.length) continue;
      d.atlas.marks.push({
        type: m.type,
        x: pageCoord(m.x),
        y: pageCoord(m.y),
        text: cleanName(m.text),
        size: clamp(+m.size || 22, 8, 96),
        pts,
      });
    }
  d.caves = Array.isArray(d.caves)
    ? d.caves.flatMap((c) => {
        if (!Array.isArray(c?.points)) return [];
        const points = c.points.filter(Boolean).map((p) => ({
          x: pageCoord(p.x),
          y: pageCoord(p.y),
          depth: clamp(+p.depth || 0, 0, 9000),
        }));
        return points.length
          ? [{name: cleanName(c.name), radius: clamp(+c.radius || 10, 1, 2000), points}]
          : [];
      })
    : [];
}
let atlasStage = null,
  artLayer = null,
  paperCanvas = null,
  paperVersion = '',
  markIndex = -1,
  markType = 'town',
  drawingTrail = false;
function clearPaper() {
  paperVersion = '';
  paperCanvas = null;
}
function markShape(m, p, interactive) {
  const K = window.Konva;
  if (m.type === 'trail')
    return new K.Line({
      points: m.pts.flat(),
      stroke: p.line,
      strokeWidth: m.size / 6,
      dash: [9, 6],
      lineCap: 'round',
      hitStrokeWidth: 16,
    });
  const group = new K.Group({x: m.x, y: m.y, draggable: interactive});
  const symbols = {
    town: 'M-9 8V-5H-5V-1H-2V-8H2V-1H5V-5H9V8Z',
    peak: 'M-15 8L-4 -10L1 -2L6 -7L15 8Z',
    wood: 'M0 -13L-8 0H-5L-11 8H-1V12H1V8H11L5 0H8Z',
  };
  if (symbols[m.type])
    group.add(
      new K.Path({data: symbols[m.type], fill: p.ink, scaleX: m.size / 22, scaleY: m.size / 22}),
    );
  const t = new K.Text({
    text: m.text || (m.type === 'text' ? '…' : ''),
    fontSize: m.size,
    fontFamily: p.font,
    fill: p.ink,
    stroke: 'rgb(' + p.land + ')',
    strokeWidth: 2,
    fillAfterStrokeEnabled: true,
  });
  t.position({x: -t.width() / 2, y: m.type === 'text' ? -m.size / 2 : m.size * 0.64});
  group.add(t);
  return group;
}
let overlayCanvas = null;
function drawAtlasOverlay() {
  const a = active.atlas;
  if (!a.marks.length) return;
  if (!overlayCanvas) {
    const layer = makeArtwork(false);
    overlayCanvas = layer.toCanvas({x: 0, y: 0, width: 1000, height: 1000});
    layer.destroy();
  }
  ctx.drawImage(overlayCanvas, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
}
function makeArtwork(edit) {
  const K = window.Konva,
    layer = new K.Layer(),
    a = active.atlas;
  a.marks.forEach((m, i) => {
    const node = markShape(m, papers[a.style], edit);
    layer.add(node);
    if (!edit) return;
    node.on('click tap', () => {
      markIndex = i;
      markType = m.type;
      drawingTrail = false;
      renderAtlasPanel();
    });
    node.on('dragend', () => {
      pushUndo();
      m.x = pageCoord(node.x());
      m.y = pageCoord(node.y());
      markIndex = i;
      markType = m.type;
      drawingTrail = false;
      commitArt();
    });
    if (i !== markIndex) return;
    selectionHandles(layer, node, m);
  });
  return layer;
}
function commitArt() {
  scheduleSave();
  renderAtlasPanel();
  needsDraw = true;
}
function deselectMark() {
  markIndex = -1;
  drawingTrail = false;
}
function closeAtlas() {
  overlayCanvas = null;
  deselectMark();
  atlasStage?.destroy();
  atlasStage = null;
  artLayer = null;
  clearPaper();
}
function paintAtlas() {
  const r = cv.getBoundingClientRect();
  if (!atlasStage) {
    atlasStage = new window.Konva.Stage({
      container: 'atlasCanvas',
      width: r.width,
      height: r.height,
    });
    atlasNavigation();
    atlasStage.on('click tap', (e) => {
      if (e.target !== atlasStage || e.evt.button > 0 || spaceDown) return;
      const q = atlasStage.getPointerPosition(),
        [u, v] = toMap(q.x, q.y);
      if (u < 0 || v < 0 || u > N || v > N) return;
      const x = (u * 1000) / N,
        y = (v * 1000) / N,
        marks = active.atlas.marks;
      pushUndo();
      if (drawingTrail && marks[markIndex]?.type === 'trail') marks[markIndex].pts.push([x, y]);
      else {
        const text = markType === 'trail' ? '' : $('markName').value.trim();
        markIndex =
          marks.push({type: markType, x, y, text, size: +$('markSize').value, pts: [[x, y]]}) - 1;
        drawingTrail = markType === 'trail';
      }
      commitArt();
    });
  }
  if (atlasStage.width() !== r.width || atlasStage.height() !== r.height)
    atlasStage.size({width: r.width, height: r.height});
  const s = N * cam.zoom;
  ctx.drawImage(atlasPaper(), cam.x, cam.y, s, s);
  if (!artLayer) {
    artLayer = makeArtwork(true);
    atlasStage.add(artLayer);
  }
  artLayer.position({x: cam.x, y: cam.y});
  artLayer.scale({x: s / 1000, y: s / 1000});
  artLayer.batchDraw();
}
const MARK_ICONS = {
  town: 'M4 20V9l4-4 4 4v11m0-8h8v8H4m4-7v3m8-1v2',
  peak: 'M2 20 9 6l4 7 3-4 6 11z',
  wood: 'M12 3l5 7h-3l4 6H6l4-6H7zM12 16v5',
  text: 'M5 6V4h14v2M12 4v16m-3 0h6',
  trail: 'M5 20q8 0 7-8t7-8M4 20h2m12-16h2',
};
function symbolButton(type, name, mark) {
  const button = document.createElement('button');
  button.className = 'chip';
  button.dataset.mark = type;
  button.title = name;
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="${MARK_ICONS[type]}"/></svg><span class="n">${name}</span>`;
  button.setAttribute('aria-pressed', String(type === (mark?.type || markType)));
  button.onclick = () => {
    deselectMark();
    markType = type;
    renderAtlasPanel();
  };
  return button;
}
function showMarkSize() {
  const input = $('markSize');
  setText($('markSizeText'), input.value);
  input.style.setProperty(
    '--filled',
    `${((input.value - input.min) / (input.max - input.min)) * 100}%`,
  );
}
function renderAtlasPanel() {
  artLayer?.destroy();
  artLayer = null;
  needsDraw = true;
  const a = active.atlas,
    m = a.marks[markIndex];
  if (!m) deselectMark();
  for (const k of ['ornament', 'labels']) {
    $(k).checked = a[k];
    $(k).onchange = () => {
      pushUndo();
      a[k] = $(k).checked;
      commitArt();
    };
  }
  $('paper').replaceChildren(...papers.map((p, i) => new Option(p.name, i)));
  $('paper').value = String(a.style);
  $('paper').onchange = (e) => {
    pushUndo();
    a.style = +e.target.value;
    commitArt();
  };
  $('symbols').replaceChildren(
    ...Object.entries(markTypes).map(([type, name]) => symbolButton(type, name, m)),
  );
  $('markField').hidden = (m?.type || markType) === 'trail';
  if (document.activeElement !== $('markName')) $('markName').value = m?.text || '';
  $('markSize').value = m?.size || 22;
  showMarkSize();
  $('markName').oninput = null;
  $('markSize').oninput = showMarkSize;
  $('markHelp').textContent = drawingTrail
    ? 'Добавляйте точки щелчком. Перетащите узел для правки. Завершите клавишей Enter.'
    : 'Выберите знак и щёлкните на карте. Готовые знаки можно перетаскивать.';
  $('markActions').hidden = !m;
  if (m) bindMark(m, a);
  $('printAtlas').onclick = printAtlas;
}
function printAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 2000;
  const g = c.getContext('2d');
  g.drawImage(atlasPaper(), 0, 0, 2000, 2000);
  const l = makeArtwork(false);
  g.drawImage(l.toCanvas({x: 0, y: 0, width: 1000, height: 1000, pixelRatio: 2}), 0, 0);
  l.destroy();
  c.toBlob((b) => offerFile('atlas.png', b));
}

function selectionHandles(layer, node, m) {
  const K = window.Konva;
  if (m.type === 'trail') {
    m.pts.forEach(([x, y], k) => {
      const h = new K.Circle({
        x,
        y,
        radius: 7,
        fill: '#fff',
        stroke: '#aa6632',
        strokeWidth: 2,
        draggable: true,
      });
      h.on('dragend', () => {
        pushUndo();
        m.pts[k] = [pageCoord(h.x()), pageCoord(h.y())];
        commitArt();
      });
      layer.add(h);
    });
  } else {
    const box = node.getClientRect();
    layer.add(
      new K.Rect({
        x: box.x - 5,
        y: box.y - 5,
        width: box.width + 10,
        height: box.height + 10,
        stroke: '#d0802e',
        strokeWidth: 2,
        dash: [6, 4],
        listening: false,
      }),
    );
  }
}

function atlasNavigation() {
  let pan = null;
  atlasStage.on('pointerdown', (e) => {
    if (e.evt.button === 1 || spaceDown) {
      pan = {x: e.evt.clientX - cam.x, y: e.evt.clientY - cam.y};
      $('atlasCanvas').style.cursor = 'grabbing';
    }
  });
  atlasStage.on('pointermove', (e) => {
    const q = atlasStage.getPointerPosition();
    if (q) updateReadout(...toMap(q.x, q.y));
    if (!pan) return;
    cam.x = e.evt.clientX - pan.x;
    cam.y = e.evt.clientY - pan.y;
    camMoved = true;
    needsDraw = true;
  });
  atlasStage.on('pointerup pointercancel pointerleave', () => {
    pan = null;
    $('atlasCanvas').style.cursor = '';
  });
  atlasStage.on('wheel', (e) => {
    e.evt.preventDefault();
    const q = atlasStage.getPointerPosition();
    zoomAt(q.x, q.y, Math.exp(-e.evt.deltaY * 0.0015));
  });
}

function bindMark(m, a) {
  for (const [id, key] of [
    ['markName', 'text'],
    ['markSize', 'size'],
  ]) {
    let started = false;
    $(id).oninput = (e) => {
      if (!started) pushUndo();
      started = true;
      m[key] = key === 'text' ? e.target.value : +e.target.value;
      if (key === 'size') showMarkSize();
      artLayer?.destroy();
      artLayer = null;
      needsDraw = true;
      scheduleSave();
    };
    $(id).onchange = () => {
      started = false;
    };
  }
  $('finishMark').onclick = () => {
    deselectMark();
    renderAtlasPanel();
  };
  $('dropMark').onclick = () => {
    pushUndo();
    a.marks.splice(markIndex, 1);
    deselectMark();
    commitArt();
  };
}
