/* ================= 3D surface: seams between chunks ================= */
// Neighbours of different density, or of different sources, do not agree on their common border. The
// lower one in rank takes the border of the higher one over and fades the difference out inwards.
// Chunks are worked off from the highest rank down, so that every border is final when it is copied.
const SEAM_FADE = 8; // quads

// coarser first, then the coarser source; the place only settles a draw
const chunkRank = (a, b) => b.step - a.step || a.source - b.source || a.y - b.y || a.x - b.x;

const chunksTouch = (a, b) =>
  a.x <= chunkRight(b) && b.x <= chunkRight(a) && a.y <= chunkBottom(b) && b.y <= chunkBottom(a);

/** Brings the borders of the shown chunks together until the time is up. Returns whether all are. */
function stitchChunks(until) {
  if (CHUNKS.stitched === CHUNKS.serial) return true;
  const nodes = [...CHUNKS.shown].sort(chunkRank);
  for (const [index, node] of nodes.entries()) {
    const higher = [];
    for (let i = 0; i < index; i++) if (chunksTouch(nodes[i], node)) higher.push(nodes[i]);
    const seam = higher.map((other) => other.serial).join();
    if (node.seam === seam) continue;
    node.seam = seam;
    stitchChunk(node, higher);
    if (performance.now() >= until) return false;
  }
  CHUNKS.stitched = CHUNKS.serial;
  return true;
}

// what has to be added to the border at vertex (i, j); undefined where nobody of higher rank is
function seamGap(node, higher, i, j) {
  const gx = node.x + i * node.step,
    gy = node.y + j * node.step;
  const master = higher.find(
    (c) => gx >= c.x && gy >= c.y && gx <= chunkRight(c) && gy <= chunkBottom(c),
  );
  if (!master) return undefined;
  return chunkHeight(master, gx, gy) - node.pure[(j + 1) * CHUNK_GRID + i + 1];
}

const seamFade = (distance) => Math.max(0, 1 - distance / SEAM_FADE);

// gaps along a side of 65 vertices; a side of its own only lets the corners fade out
function seamSide(gapAt) {
  const last = CHUNK_QUADS,
    gaps = Array.from({length: CHUNK_SIDE}, (_, k) => gapAt(k));
  const [first = 0, end = 0] = [gaps[0], gaps[last]];
  const isOwn = gaps.slice(1, last).every((gap) => gap === undefined);
  return Float32Array.from(gaps, (gap, k) => {
    if (k === 0) return first;
    if (k === last) return end;
    return isOwn ? first * seamFade(k) + end * seamFade(last - k) : (gap ?? 0);
  });
}

function stitchChunk(node, higher) {
  if (!higher.length && !node.pure) return;
  node.pure ||= node.grid;
  const last = CHUNK_QUADS,
    north = seamSide((k) => seamGap(node, higher, k, 0)),
    south = seamSide((k) => seamGap(node, higher, k, last)),
    west = seamSide((k) => seamGap(node, higher, 0, k)),
    east = seamSide((k) => seamGap(node, higher, last, k));
  const old = node.grid,
    grid = node.pure.slice();
  let change = 0;
  for (let j = 0; j <= last; j++) {
    const top = seamFade(j),
      bottom = seamFade(last - j);
    for (let i = 0; i <= last; i++) {
      const left = seamFade(i),
        right = seamFade(last - i);
      if (!top && !bottom && !left && !right) continue;
      // the corners are in both directions, so they are taken off once
      const gap =
        north[i] * top +
        south[i] * bottom +
        west[j] * left +
        east[j] * right -
        north[0] * top * left -
        north[last] * top * right -
        south[0] * bottom * left -
        south[last] * bottom * right;
      const at = (j + 1) * CHUNK_GRID + i + 1;
      grid[at] += gap;
      change = Math.max(change, Math.abs(grid[at] - old[at]));
    }
  }
  if (change < 1e-3) return;
  node.grid = grid;
  meshChunk(node);
  // a chunk that is still on its way to its shape goes on from there
  if (chunkClock.value >= node.blendEnd)
    blendChunk(node, (gx, gy) => chunkHeight({...node, grid: old}, gx, gy));
  noteShape(node);
}
