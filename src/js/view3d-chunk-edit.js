/* ================= 3D surface: edits of the map ================= */
function chunkMeets(node, {x0, y0, w, h}) {
  const scale = N / (SURF.G - 1);
  const size = node.step * (CHUNK_QUADS + 2) * scale,
    left = (node.x - node.step) * scale,
    top = (node.y - node.step) * scale;
  const right = left + size,
    bottom = top + size;
  return left <= x0 + w + 1 && right >= x0 - 1 && top <= y0 + h + 1 && bottom >= y0 - 1;
}

/** During a brush stroke the ground is the displayed height plus the change of the map so far. */
function strokeChunks([x0, y0, x1, y1]) {
  const inside = (v) => clamp(Math.round(v), 0, N - 1);
  const area = mapChange3D({x0: inside(x0), y0: inside(y0), x1: inside(x1), y1: inside(y1)});
  if (!area) return;
  forgetNormals3D(area);
  for (const node of CHUNKS.shown) {
    if (!chunkMeets(node, area)) continue;
    node.calm ||= node.grid;
    node.grid = node.calm.slice();
    if (!addEdit(node.grid, chunkGrid(node), area)) continue;
    reshapeChunk(node);
  }
}

function reshapeChunk(node) {
  measureChunk(node);
  meshChunk(node);
  noteShape(node);
}

/** After an edit all built chunks take the change over; tiles that are made again replace it later. */
function patchChunks(area) {
  if (area) forgetNormals3D(area);
  for (const node of CHUNKS.built) {
    const wasStroked = !!node.calm;
    if (wasStroked) {
      node.grid = node.calm;
      node.calm = null;
    }
    const isChanged = !!area && chunkMeets(node, area) && addEdit(node.grid, chunkGrid(node), area);
    if (isChanged && node.pure) addEdit(node.pure, chunkGrid(node), area);
    if (isChanged && node.source > 0) node.isPatched = true;
    if (isChanged || wasStroked) reshapeChunk(node);
  }
  CHUNKS.needsVisit = true;
}
