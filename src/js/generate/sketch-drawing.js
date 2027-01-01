/* ================= What the tools of the sketch draw over the sheet: notes, nodes, frames and unfinished lines ================= */

function traceOnScreen(pts, isClosed = false) {
  ctx.beginPath();
  pts.forEach((point, k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(...point)));
  if (isClosed) ctx.closePath();
}

function drawNotes() {
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const note of sketch.notes || []) {
    if (!isSketchShown('notes', note)) continue;
    const [x, y] = toScreen(note.x, note.y);
    const lines = (note.text || '…').split('\n').slice(0, 6);
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 16;
    const height = lines.length * 17 + 8;
    ctx.fillStyle = 'rgba(255, 240, 170, .95)';
    ctx.strokeStyle = isSketchPicked(note) ? MAPCOL.sel : 'rgba(120, 96, 30, .7)';
    ctx.lineWidth = isSketchPicked(note) ? 2.5 : 1;
    ctx.beginPath();
    ctx.rect(x + 6, y - height / 2, width, height);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3c3114';
    lines.forEach((line, k) => ctx.fillText(line, x + 14, y - height / 2 + 13 + k * 17));
  }
}

function drawSketchPicks() {
  ctx.strokeStyle = MAPCOL.sel;
  ctx.lineWidth = 2.5;
  for (const {list, element} of skPicks) {
    if (element.pts) {
      traceOnScreen(element.pts, list === 'land');
      ctx.stroke();
    } else if (list === 'marks') {
      ctx.beginPath();
      ctx.arc(
        ...toScreen(element.x, element.y),
        Math.max(12, element.r * cam.zoom),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  }
  const ref = tool === 'sk_select' && nodedRef();
  if (ref) drawNodes(nodesOf(ref), pickedNode);
}
function drawNodes(nodes, picked = -1) {
  ctx.lineWidth = 1.6;
  nodes.forEach((node, k) => {
    ctx.beginPath();
    ctx.arc(...toScreen(...node), k === picked ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = k === picked ? MAPCOL.sel : '#fff';
    ctx.fill();
    ctx.strokeStyle = '#2b2620';
    ctx.stroke();
  });
}

function drawSketchCurve() {
  if (!skCurve) return;
  const at = tool === 'sk_curve' && hover ? [hover[0], hover[1]] : null;
  const nodes = at ? [...skCurve.pts, at] : skCurve.pts;
  const isClosed = isLandKind(skCurve.kind);
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = SK_INK;
  ctx.lineWidth = 2;
  traceOnScreen(pathOfNodes(nodes, {isClosed: isClosed && nodes.length > 2}), isClosed);
  ctx.stroke();
  ctx.setLineDash([]);
  drawNodes(skCurve.pts);
}

function drawSketchGesture() {
  if (!skDrag?.from) return;
  const {mode, from, to, trail} = skDrag;
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = MAPCOL.sel;
  ctx.lineWidth = 1.6;
  if (['frame', 'sk_rect', 'sk_ellipse'].includes(mode)) {
    const [[ax, ay], [bx, by]] = [toScreen(...from), toScreen(...to)];
    ctx.beginPath();
    if (mode === 'sk_ellipse')
      ctx.ellipse(
        ...[(ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2],
        ...[0, 0, Math.PI * 2],
      );
    else ctx.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (mode === 'sk_rub') {
    traceOnScreen(trail);
    ctx.strokeStyle = 'rgba(208, 74, 53, .35)';
    ctx.lineWidth = rubRadius() * 2 * cam.zoom;
    ctx.stroke();
  }
}

/** The size of the rubber and of the smoothing brush under the pointer. */
function drawRubber() {
  if (!['sk_rub', 'sk_smooth'].includes(tool) || !hover) return;
  const radius = rubRadius() * (tool === 'sk_smooth' ? 1.5 : 1);
  ctx.beginPath();
  ctx.arc(...toScreen(hover[0], hover[1]), radius * cam.zoom, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(43, 38, 32, .8)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

/** Called at the end of `drawSketch`. @param {boolean} isOverlay the sketch lies over the map and is only looked at */
function drawSketchWork(isOverlay) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  drawNotes();
  if (!isOverlay) {
    drawContourOffer();
    drawSketchPicks();
    drawSketchCurve();
    drawSketchGesture();
    drawRubber();
    drawWorldComparison();
  }
  ctx.restore();
}
