/* ================= Tunnels in the GLB ================= */
// The same bores as in the 3D view, built against the ground of the GLB, whose triangles are really
// cut: its texture is far too coarse to draw an opening.
const BORE_CUT = 1 / 6; // longest side of a triangle at the edge of an opening, of the radius

/** The bores of all routes for the ground that the GLB shows. */
function bakeBores(hg, G) {
  const scale = N / (meta.km * 1000),
    ground = (x, z) => meshHeight(hg, G, x * scale + N / 2, z * scale + N / 2);
  return active.caves.map((c) => {
    const bore = boreOf(boreRoute(c, 0, ground)),
      shape = boreMesh(bore, ground);
    return {name: c.name, isChamber: bore.isChamber, shape, pieces: openPieces(bore, shape)};
  });
}

const PIECE_RINGS = 8;
const CUT_SLICE_MS = 40; // of cutting between two pauses

/** The parts of a bore that may meet the ground, cut into short ones, each with a ball around it. */
function openPieces({rings}, {openings}) {
  const pieces = [];
  for (const [first, last] of openings)
    for (let k = first; k < last; k += PIECE_RINGS) {
      // one ring more than its own at each end: the corner between two pieces belongs to both
      const part = rings.slice(Math.max(first, k - 1), Math.min(last, k + PIECE_RINGS + 1) + 1),
        centre = [0, 1, 2].map(
          (axis) => part.reduce((sum, {at}) => sum + at[axis], 0) / part.length,
        );
      const radius = Math.max(...part.map(({own}) => own));
      const reach = part.reduce(
        (most, {at}) => Math.max(most, Math.hypot(...minus3(at, centre))),
        0,
      );
      pieces.push({rings: part, radius, centre, reach: reach + 1.5 * radius});
    }
  return pieces;
}

/** Distance of a point to the middle line of a piece. Called for millions of points. */
function pieceDistance({rings}, [x, y, z]) {
  let least = Infinity;
  for (let k = 1; k < rings.length; k++) {
    const a = rings[k - 1].at,
      b = rings[k].at,
      wx = b[0] - a[0],
      wy = b[1] - a[1],
      wz = b[2] - a[2],
      px = x - a[0],
      py = y - a[1],
      pz = z - a[2];
    const along = (px * wx + py * wy + pz * wz) / (wx * wx + wy * wy + wz * wz || 1),
      t = along < 0 ? 0 : along > 1 ? 1 : along,
      dx = px - wx * t,
      dy = py - wy * t,
      dz = pz - wz * t;
    const square = dx * dx + dy * dy + dz * dz;
    if (square < least) least = square;
  }
  return Math.sqrt(least);
}

/**
 * Finds the pieces near a triangle of the uncut ground by a map of cells.
 * @returns {function(number, number): object[]|undefined} for a corner of a triangle, x and z
 */
function piecesByCell(pieces, triangleSize) {
  const cell = Math.max(triangleSize, ...pieces.map(({radius}) => 4 * radius)),
    cells = new Map(),
    at = (v) => Math.floor(v / cell);
  for (const piece of pieces) {
    const [x, , z] = piece.centre,
      reach = piece.reach + triangleSize;
    for (let j = at(z - reach); j <= at(z + reach); j++)
      for (let i = at(x - reach); i <= at(x + reach); i++) {
        const key = `${i},${j}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(piece);
      }
  }
  // most triangles are far from any bore: a look into a small table is enough for them
  const places = [...cells.keys()].map((key) => key.split(',').map(Number)),
    [west, east] = [0, 1].map((k) => Math[k ? 'max' : 'min'](...places.map(([i]) => i))),
    [north, south] = [0, 1].map((k) => Math[k ? 'max' : 'min'](...places.map(([, j]) => j))),
    wide = east - west + 1,
    table = Array.from({length: wide * (south - north + 1)}, () => undefined);
  for (const [key, near] of cells) {
    const [i, j] = key.split(',').map(Number);
    table[(j - north) * wide + i - west] = near;
  }
  return (x, z) => {
    const i = at(x),
      j = at(z);
    if (i < west || i > east || j < north || j > south) return undefined;
    return table[(j - north) * wide + i - west];
  };
}

/**
 * Leaves out the ground inside the bores. Triangles at the edge of an opening are divided first; the
 * new vertices lie on the old faces, so the shape of the ground stays.
 * Pauses now and then, so that the page stays alive.
 * @param {{pos: Float32Array, nor: Float32Array, uv: Float32Array, idx: Uint32Array}} mesh
 */
async function cutGround(mesh, bores) {
  const pieces = bores.flatMap((bore) => bore.pieces);
  if (!pieces.length) return mesh;
  const pos = [],
    nor = [],
    uv = [],
    kept = new Uint32Array(mesh.idx.length), // the triangles that stay whole
    idx = [], // those of divided ones
    middles = new Map(),
    first = mesh.pos.length / 3;
  const read = (own, added, i, size) =>
    i < first
      ? own.subarray(i * size, i * size + size)
      : added.slice((i - first) * size, (i - first) * size + size);
  const at = (i) => read(mesh.pos, pos, i, 3);
  const middle = (a, b) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!middles.has(key)) {
      middles.set(key, first + pos.length / 3);
      for (const [own, added, size] of [
        [mesh.pos, pos, 3],
        [mesh.nor, nor, 3],
        [mesh.uv, uv, 2],
      ]) {
        const p = read(own, added, a, size),
          q = read(own, added, b, size),
          half = Array.from(p, (v, k) => (v + q[k]) / 2);
        added.push(...(own === mesh.nor ? unit3(half) : half));
      }
    }
    return middles.get(key);
  };
  const measure = (a, b, c) => {
    const corners = [at(a), at(b), at(c)],
      centre = [0, 1, 2].map((k) => (corners[0][k] + corners[1][k] + corners[2][k]) / 3);
    return {
      centre,
      size: Math.max(...corners.map((v) => Math.hypot(...minus3(v, centre)))),
    };
  };
  const divide = (a, b, c, around) => {
    const {centre, size} = measure(a, b, c),
      near = around.filter(
        (piece) => Math.hypot(...minus3(centre, piece.centre)) <= piece.reach + size,
      ),
      fate = groundFate(near, centre, size);
    if (fate === 'keep') idx.push(a, b, c);
    if (fate !== 'divide') return;
    const ab = middle(a, b),
      bc = middle(b, c),
      ca = middle(c, a);
    divide(a, ab, ca, near);
    divide(ab, b, bc, near);
    divide(ca, bc, c, near);
    divide(ab, bc, ca, near);
  };
  const piecesAt = piecesByCell(pieces, widestTriangle(mesh));
  let count = 0;
  let until = performance.now() + CUT_SLICE_MS;
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const a = mesh.idx[i],
      b = mesh.idx[i + 1],
      c = mesh.idx[i + 2],
      around = piecesAt(mesh.pos[a * 3], mesh.pos[a * 3 + 2]);
    if (around) divide(a, b, c, around);
    else {
      kept[count++] = a;
      kept[count++] = b;
      kept[count++] = c;
    }
    if (i % 192 || performance.now() < until) continue;
    await new Promise((resolve) => setTimeout(resolve, 0));
    until = performance.now() + CUT_SLICE_MS;
  }
  const join = (own, added) => {
    const all = new own.constructor(own.length + added.length);
    all.set(own);
    all.set(added, own.length);
    return all;
  };
  return {
    pos: join(mesh.pos, pos),
    nor: join(mesh.nor, nor),
    uv: join(mesh.uv, uv),
    idx: join(kept.subarray(0, count), idx),
  };
}

/** The longest side of all triangles seen from above, metres. */
function widestTriangle({pos, idx}) {
  let most = 0;
  for (let i = 0; i < idx.length; i++) {
    const from = idx[i] * 3,
      to = idx[i % 3 === 2 ? i - 2 : i + 1] * 3,
      dx = pos[from] - pos[to],
      dz = pos[from + 2] - pos[to + 2],
      square = dx * dx + dz * dz;
    if (square > most) most = square;
  }
  return Math.sqrt(most);
}

/** Whether a triangle of the ground stays, goes or has to be divided, from its centre and size. */
function groundFate(pieces, centre, size) {
  let fate = 'keep';
  for (const piece of pieces) {
    if (pieceDistance(piece, centre) > 1.3 * piece.radius + size) continue;
    if (size > piece.radius * 0.7) return 'divide';
    const place = boreAt(piece, ...centre);
    if (!place) continue;
    // far enough from the wall the whole triangle is on one side of it
    const isClear = Math.abs(place.edge - 1) * piece.radius * 0.35 > size;
    if (!isClear && size > piece.radius * BORE_CUT * 0.58) return 'divide';
    if (place.edge < 1) fate = 'drop';
  }
  return fate;
}

/** The part of a tube below the ground, without the vertices nobody needs. */
function boreParts({position, ...shape}) {
  const used = new Map(),
    points = [];
  const index = Uint32Array.from(boreInside({...shape}), (i) => {
    if (!used.has(i)) {
      used.set(i, points.length / 3);
      points.push(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
    }
    return used.get(i);
  });
  const geometry = new window.THREE.BufferGeometry();
  geometry.setAttribute('position', new window.THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(new window.THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

/** One mesh and one node per route, in metres. Returns what adds them to the document. */
function prepareCaveMeshes(parts, bores) {
  const made = bores.map(({name, isChamber, shape}) => {
    const geometry = boreParts(shape),
      first = parts.length,
      {position, normal} = geometry.attributes;
    for (const {array} of [position, normal, geometry.index])
      parts.push(new Uint8Array(array.buffer));
    geometry.dispose();
    return {name, isChamber, first, origin: shape.origin, box: geometry.boundingBox};
  });
  return (doc, views) => {
    if (!made.length) return;
    const material = undergroundMaterial(doc);
    const accessor = (k, type, extra) => {
      const isIndex = type === 'SCALAR';
      const bufferView =
        doc.bufferViews.push({buffer: 0, ...views[k], target: isIndex ? 34963 : 34962}) - 1;
      return (
        doc.accessors.push({
          bufferView,
          componentType: isIndex ? 5125 : 5126,
          type,
          count: parts[k].length / (isIndex ? 4 : 12),
          ...extra,
        }) - 1
      );
    };
    for (const {name, isChamber, first, origin, box} of made) {
      const POSITION = accessor(first, 'VEC3', {min: box.min.toArray(), max: box.max.toArray()}),
        NORMAL = accessor(first + 1, 'VEC3'),
        indices = accessor(first + 2, 'SCALAR');
      const mesh =
        doc.meshes.push({
          name: isChamber ? 'chamber' : 'passage',
          primitives: [{attributes: {POSITION, NORMAL}, indices, material}],
        }) - 1;
      doc.scenes[0].nodes.push(doc.nodes.push({name, mesh, translation: origin}) - 1);
    }
  };
}

function undergroundMaterial(doc) {
  const {r, g, b} = lin(window.THREE, STYLE.palette.rock);
  return (
    doc.materials.push({
      name: 'underground',
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, 1],
        metallicFactor: 0,
        roughnessFactor: 0.95,
      },
    }) - 1
  );
}
