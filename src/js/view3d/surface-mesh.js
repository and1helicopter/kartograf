// Sample the same two triangles as the terrain mesh. Map pixels have their origin at
// the north-west edge. The first and last height samples lie on the mesh boundary.
function meshHeight(hg, G, x, y) {
  const u = clamp(x / N, 0, 1) * (G - 1),
    v = clamp(y / N, 0, 1) * (G - 1);
  const ix = Math.min(G - 2, Math.floor(u)),
    iy = Math.min(G - 2, Math.floor(v));
  const a = u - ix,
    b = v - iy,
    i = ix + iy * G;
  return a + b <= 1
    ? hg[i] * (1 - a - b) + hg[i + 1] * a + hg[i + G] * b
    : hg[i + G + 1] * (a + b - 1) + hg[i + 1] * (1 - b) + hg[i + G] * (1 - a);
}

/**
 * What water and buildings stand on: a square grid of heights.
 * `at` gives the height under map pixels, `line` the position of a point in metres (origin at the
 * map centre) among the grid lines: columns, rows and the diagonals of the cells.
 */
function gridGround(hg, G) {
  const grid = (G - 1) / (mppNow() * N);
  const at = (x, y) => meshHeight(hg, G, x, y);
  return {
    at,
    course: at, // decides where the river falls and how fast it flows
    part: 'all',
    G,
    grid,
    line: (axis, x, z) =>
      axis === 2 ? (x + z) * grid + G - 1 : (axis ? z : x) * grid + (G - 1) / 2,
  };
}

// World-space water ribbons. At a fall the outer sheet leaves the lip, then
// accelerates downwards until it reaches the toe. Pale strips mark aerated water.
// The ground's `part` is 'all', 'falls' or 'ribbon': a chunk of the 3D map carries the ribbon over
// it, cut at its border, and the falls are one mesh for all. The falls end at the water of `levels`, see `lakeLevels`.
function waterGeometry(THREE, ground, list = rivers, levels = lakeLvl) {
  const {at, course, part, grid} = ground,
    isRibbon = part === 'ribbon';
  const pos = [],
    colors = [],
    flow = [],
    mpp = mppNow();
  const water = lin(THREE, STYLE.palette.shallow).lerp(lin(THREE, STYLE.palette.deep), 0.52);
  const foam = lin(THREE, '#e4fcff');
  const waterDetail = rivers.reduce((n, r) => n + (r.falls?.length || 0), 0) < 48;
  function quad(a, b, c, d, color) {
    for (const p of a === d ? [a, b, c] : [a, b, c, a, c, d]) {
      pos.push(p[0], p[1], p[2]);
      flow.push(p[3], p[4]);
      const tint = p[5] === undefined ? color : water.clone().lerp(foam, p[5]);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Split a strip where it crosses a mesh edge. A single straight quad between
  // samples would disappear under a convex bank or the crest of a triangle.
  const maxDepth = isRibbon ? 60 : 18;
  function drape(poly, depth = 0) {
    for (let axis = 0; axis < 3 && depth < maxDepth; axis++) {
      const values = poly.map((p) => ground.line(axis, p[0], p[2])),
        least = Math.min(...values),
        most = Math.max(...values);
      if (isRibbon && axis < 2 && (most <= 0 || least >= CHUNK_QUADS)) return;
      let cut = Math.floor(least + 1e-7) + 1;
      if (most <= cut + 1e-7) continue;
      // halves first when a strip crosses many lines
      if (isRibbon && most - least > 8) cut = Math.round((least + most) / 2);
      const lo = [],
        hi = [];
      for (let i = 0; i < poly.length; i++) {
        const j = (i + 1) % poly.length,
          a = values[i] - cut,
          b = values[j] - cut;
        if (a <= 0) lo.push(poly[i]);
        if (a >= 0) hi.push(poly[i]);
        if (a * b < 0) {
          const cross = poly[i].map((v, k) => lerp(v, poly[j][k], a / (a - b)));
          lo.push(cross);
          hi.push(cross);
        }
      }
      drape(lo, depth + 1);
      drape(hi, depth + 1);
      return;
    }
    for (let j = 1; j + 1 < poly.length; j++) {
      const a = poly[0],
        b = poly[j],
        c = poly[j + 1];
      if (Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) < 1e-7) continue;
      for (const [x, , z, u, v] of [a, b, c]) {
        flow.push(u, v);
        pos.push(x, at(x / mpp + N / 2, z / mpp + N / 2) + 0.28, z);
        colors.push(water.r, water.g, water.b);
      }
    }
  }
  for (const r of list) {
    const falls = new Set(cascades(r, levels).map((f) => f.index)),
      pts = r.pts;
    let prev = null,
      distance = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy);
      if (!l) continue;
      if (
        (a[0] < 0 && b[0] < 0) ||
        (a[1] < 0 && b[1] < 0) ||
        (a[0] > N && b[0] > N) ||
        (a[1] > N && b[1] > N)
      ) {
        prev = null;
        continue;
      }
      const [w0, w1] = [widthAt(r, i), widthAt(r, i + 1)];
      const c0 = course(...a),
        c1 = course(...b);
      const fall = falls.has(i) && c0 > c1;
      const along = Math.hypot(l * mpp, c1 - c0) / Math.max(4, r.width * 2);
      if (
        part === (fall ? 'ribbon' : 'falls') ||
        ground.isOutside?.(a, b, Math.max(w0, w1) / mpp)
      ) {
        prev = null;
        distance += along;
        continue;
      }
      const h0 = fall ? at(...a) : c0,
        h1 = fall ? at(...b) : c1;
      const steps = isRibbon
        ? Math.ceil((l * ground.G) / N / 16)
        : Math.min(512, Math.max(fall ? 10 : 1, Math.ceil(((l * ground.G) / N) * 2)));
      for (let k = 0; k <= steps; k++) {
        const f = k / steps,
          x = a[0] + f * dx,
          y = a[1] + f * dy;
        if (x < 0 || x > N || y < 0 || y > N) {
          prev = null;
          continue;
        }
        const half = lerp(w0, w1, f) / 2;
        const [ox, oy] = [(-dy / l) * half, (dx / l) * half];
        const bed = isRibbon ? course(x, y) : at(x, y);
        const h = (fall ? Math.max(bed, lerp(h0, h1, f * f)) : bed) + 0.28;
        const edge = (sg) => [
          (x - N / 2) * mpp + sg * ox,
          isRibbon ? h : Math.max(h, at(x + (sg * ox) / mpp, y + (sg * oy) / mpp) + 0.2),
          (y - N / 2) * mpp + sg * oy,
          (sg + 1) * 0.5,
          distance + f * along,
        ];
        const next = [edge(-1), edge(1)];
        if (prev && h > 0) {
          if (fall && k) {
            // Vary the forward throw between adjacent strands. Shared vertices
            // keep the curtain watertight as it accelerates towards the pool.
            const cols = waterDetail ? 26 : 8;
            function vertex(pair, j, f) {
              const t = j / cols;
              const p = pair[0].map((q, k) => lerp(q, pair[1][k], t));
              const strand = texHash(j, i, 77);
              const shape = Math.sin(Math.PI * f);
              const offset = shape * Math.min(r.width * 0.085, (h0 - h1) * 0.036) * (strand - 0.2);
              p[0] += (offset * dx) / l;
              p[2] += (offset * dy) / l;
              p[4] += shape * 0.09 * strand;
              const rim = Math.abs(2 * t - 1);
              const spray = texHash(Math.round(f * steps), j, i) * 0.22;
              p[5] = clamp(
                smooth(f / 0.35) * (0.1 + 0.35 * strand + spray + rim ** 4 * 0.32) +
                  smooth((f - 0.67) / 0.33) * 0.5,
                0,
                1,
              );
              return p;
            }
            for (let j = 0; j < cols; j++) {
              quad(
                vertex(prev, j, (k - 1) / steps),
                vertex(next, j, f),
                vertex(next, j + 1, f),
                vertex(prev, j + 1, (k - 1) / steps),
                water,
              );
            }
          } else if (k) {
            if (isRibbon || Math.max(w0, w1) * grid <= 8)
              drape([prev[0], next[0], next[1], prev[1]]);
            else quad(prev[0], next[0], next[1], prev[1], water);
          } else {
            const center = [(x - N / 2) * mpp, h, (y - N / 2) * mpp, 0.5, distance];
            for (const side of [0, 1])
              if (
                Math.fround(prev[side][0]) !== Math.fround(next[side][0]) ||
                Math.fround(prev[side][2]) !== Math.fround(next[side][2])
              ) {
                if (isRibbon) drape([center, prev[side], next[side]]);
                else quad(center, prev[side], next[side], center, water);
              }
          }
        }
        prev = next;
      }
      distance += along;
      if (fall && prev) {
        const count = waterDetail ? 52 : 18;
        const rings = waterDetail ? 7 : 3;
        const size = Math.min(w1 * 0.9, l * mpp * 0.65);
        const center = [(b[0] - N / 2) * mpp, h1 + 0.5, (b[1] - N / 2) * mpp, 0.5, distance, 1];
        const pool = (k, t) => {
          if (!t) return center;
          k %= count;
          const a = (Math.PI * 2 * k) / count;
          const rad = t * size * (0.82 + 0.27 * texHash(i, k, 37));
          const upstream = Math.min(0, (Math.cos(a) * dx + Math.sin(a) * dy) / l);
          const u = (Math.cos(a) - (0.82 * upstream * dx) / l) * rad,
            v = (Math.sin(a) - (0.82 * upstream * dy) / l) * rad;
          const h = at(b[0] + u / mpp, b[1] + v / mpp);
          const wave = texHash(k, Math.round(t * rings), i);
          const rise = Math.min(1.3, size * 0.12) * (1 - t) * wave;
          return [
            center[0] + u,
            h + 0.4 + rise,
            center[2] + v,
            0.5 + u / (size * 2.2),
            distance + v / size,
            clamp(0.99 - t * 0.85 + (wave - 0.4) * 0.83, 0, 1),
          ];
        };
        for (let j = 0; j < count; j++)
          for (let k = 0; k < rings; k++) {
            const t = k / rings,
              t1 = (k + 1) / rings;
            quad(pool(j, t), pool(j, t1), pool(j + 1, t1), pool(j + 1, t), water);
          }
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(flow, 2));
  geo.computeVertexNormals();
  return geo;
}

// A repeating texture aligned to the local channel, independent of world axes.
function riverTexture(THREE) {
  const n = 128,
    data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / n,
        v = j / n,
        side = Math.abs(2 * u - 1);
      const warp = 0.035 * pNoise2(u, v, 6, 8, 51);
      const a = pNoise2(u + warp, v, 38, 8, 16),
        b = pNoise2(u + warp, v, 11, 5, 29);
      const edge = smooth((side - 0.64) / 0.35);
      const light =
        0.6 + 0.13 * a + 0.14 * b + edge * 0.15 + smooth((a + 0.3 * b - 0.98) / 0.21) * 0.25;
      const k = 4 * (j * n + i);
      data[k] = clamp(255 * light * (0.83 + 0.4 * edge), 0, 255);
      data[k + 1] = clamp(255 * light, 0, 255);
      data[k + 2] = clamp(255 * light * (1.08 - 0.15 * edge), 0, 255);
      data[k + 3] = 255;
    }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
const riverMaterial3D = (THREE) =>
  hasRichLook3D()
    ? waterMaterial3D(THREE, {isRiver: true, map: riverTexture(THREE)})
    : new THREE.MeshBasicMaterial({
        map: riverTexture(THREE),
        vertexColors: true,
        side: THREE.DoubleSide,
      });

/** Rivers over the raw mesh of an inspection window, or the falls and the material of the chunks. */
function addRivers3D(THREE) {
  const {hg, G, upm, baseH} = built;
  T3.falls = null;
  T3.riverMaterial = null;
  const shown = recordsLeftIn('rivers', 'scene');
  if (!shown.length) return;
  const material = riverMaterial3D(THREE);
  let mesh;
  if (CHUNKS.root) {
    T3.riverMaterial = material;
    // the ribbon follows its ground closely: far away it must not sink into it
    Object.assign(material, {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2});
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    T3.falls = {mesh, stamp: ''};
    T3.groundSerial = -1; // the next frame builds them
    for (const node of CHUNKS.built) meshChunkRivers(node);
  } else {
    const geometry = waterGeometry(THREE, gridGround(hg, G), shown);
    if (!geometry) return;
    mesh = new THREE.Mesh(geometry, material);
  }
  mesh.scale.setScalar(upm);
  mesh.position.y = -baseH * upm;
  mesh.visible = v3.water;
  T3.group.add(mesh);
  T3.lakeMeshes.push(mesh);
}

/** The ribbon of water over one chunk. */
function meshChunkRivers(node) {
  const {THREE, riverMaterial} = T3;
  for (const old of node.mesh.children.filter((child) => child.userData.isRiver)) {
    node.mesh.remove(old);
    old.geometry.dispose();
  }
  if (!riverMaterial) return;
  const ground = chunkGround(node),
    list = recordsLeftIn('rivers', 'scene').filter(
      (river) => !ground.isOutside(...riverBox(river), widestOf(river) / mppNow()),
    );
  const geometry = list.length ? waterGeometry(THREE, ground, list) : null;
  if (!geometry) return;
  const {upm, baseH} = built,
    mesh = new THREE.Mesh(geometry, riverMaterial);
  mesh.scale.setScalar(upm);
  mesh.position.set(-node.mesh.position.x, -baseH * upm, -node.mesh.position.z);
  mesh.userData.isRiver = true;
  mesh.visible = v3.water;
  node.mesh.add(mesh);
}

const riverBoxes = new WeakMap(); // points of a river → its two corners

function riverBox({pts}) {
  if (!riverBoxes.has(pts)) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    riverBoxes.set(pts, [
      [Math.min(...xs), Math.min(...ys)],
      [Math.max(...xs), Math.max(...ys)],
    ]);
  }
  return riverBoxes.get(pts);
}

// see gridGround
function chunkGround(node) {
  const last = SURF.G - 1,
    perMetre = last / (N * mppNow()),
    {x, y, step} = node;
  const left = (x / last) * N,
    top = (y / last) * N,
    right = left + (step * CHUNK_QUADS * N) / last,
    bottom = top + (step * CHUNK_QUADS * N) / last;
  const column = (px) => (px * perMetre + last / 2 - x) / step,
    row = (pz) => (pz * perMetre + last / 2 - y) / step;
  return {
    at: (px, py) => chunkHeight(node, (px / N) * last, (py / N) * last),
    course: (px, py) => meshHeight(built.hg, built.G, px, py),
    part: 'ribbon',
    G: last / step,
    grid: perMetre / step,
    line: (axis, px, pz) => (axis === 2 ? column(px) + row(pz) : axis ? row(pz) : column(px)),
    isOutside: (a, b, margin) =>
      Math.max(a[0], b[0]) < left - margin ||
      Math.min(a[0], b[0]) > right + margin ||
      Math.max(a[1], b[1]) < top - margin ||
      Math.min(a[1], b[1]) > bottom + margin,
  };
}

const fallsGround = () => ({
  at: surfaceAt,
  course: (px, py) => meshHeight(built.hg, built.G, px, py),
  part: 'falls',
  G: built.G,
  grid: 1, // falls are not draped
  line: () => 0,
});

// Append merged, unindexed geometry after cave nodes. Metres, Y up, origin at map centre.
function prepareSurfaceMeshes(parts, hg, G, {rivers, lakes, towns, roads, placed}) {
  const T = window.THREE;
  const objects = [];
  function collect(name, geo) {
    if (!geo) return;
    // The float32 conversion can collapse a tiny triangle at a clipped edge.
    // Drop those faces together with their attributes before computing the bounds.
    const normal = geo.attributes.normal.array;
    let length = 0;
    for (let i = 0; i < normal.length; i += 9) {
      if (!normal[i] && !normal[i + 1] && !normal[i + 2]) continue;
      if (length !== i)
        for (const attr of Object.values(geo.attributes)) {
          const size = attr.itemSize;
          attr.array.copyWithin((length / 3) * size, (i / 3) * size, (i / 3 + 3) * size);
        }
      length += 9;
    }
    if (!length) {
      geo.dispose();
      return;
    }
    if (length !== normal.length)
      for (const [id, attr] of Object.entries(geo.attributes)) {
        geo.setAttribute(
          id,
          new T.BufferAttribute(attr.array.slice(0, (length / 3) * attr.itemSize), attr.itemSize),
        );
      }
    geo.computeBoundingBox();
    const first = parts.length;
    for (const attr of ['position', 'normal', 'color'])
      parts.push(new Uint8Array(geo.attributes[attr].array.buffer));
    objects.push({name, first, box: geo.boundingBox});
    geo.dispose();
  }
  const ground = gridGround(hg, G);
  collect('rivers', waterGeometry(T, ground, rivers, exportedLakeLevels(lakes)));
  if (lakes.length) {
    const pos = [],
      colors = [],
      col = lin(T, STYLE.palette.shallow),
      m = mppNow();
    for (const lake of lakes) {
      const outline = lake.pts.map(([x, y]) => new T.Vector2((x - N / 2) * m, (y - N / 2) * m));
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, []))
        for (const i of [a, c, b]) {
          const p = outline[i];
          pos.push(p.x, lake.level, p.y);
          colors.push(col.r, col.g, col.b);
        }
    }
    if (pos.length) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      collect('lakes', geo);
    }
  }
  if (towns.length) {
    const town = townMeshes(T, {
      at: ground.at,
      baseH: 0,
      upm: 1,
      width: meta.km * 1000,
      vertical: 1,
      list: towns,
    });
    if (town) {
      collect('settlements', town.geometry);
      town.material.dispose();
    }
  }
  collect('placed', placedGeometry(placed, ground.at));
  collect('road_bridges', roadBridgeGeometry(roads, ground.at));
  return (doc, views) => {
    for (const {name, first, box} of objects) {
      const attrs = {};
      for (const [i, attr] of ['POSITION', 'NORMAL', 'COLOR_0'].entries()) {
        const k = first + i;
        const bufferView = doc.bufferViews.push({buffer: 0, ...views[k], target: 34962}) - 1;
        const acc = {bufferView, componentType: 5126, type: 'VEC3', count: parts[k].length / 12};
        if (!i) {
          acc.min = box.min.toArray();
          acc.max = box.max.toArray();
        }
        attrs[attr] = doc.accessors.push(acc) - 1;
      }
      const material =
        doc.materials.push({
          name,
          doubleSided: true,
          pbrMetallicRoughness: {
            metallicFactor: 0,
            roughnessFactor: name === 'rivers' ? 0.24 : 0.9,
          },
        }) - 1;
      const mesh = doc.meshes.push({name, primitives: [{attributes: attrs, material}]}) - 1;
      doc.scenes[0].nodes.push(doc.nodes.push({name, mesh}) - 1);
    }
  };
}

// A joint is shared by the two adjacent spans. Keep both the deck height and
// the angle of the cross section continuous where a road bends over the water.
function drawBridgeDecks(t, X, ground, upm, pos, col) {
  const spans = t.streets.filter((s) => s.bridge && s.pts.length === 2);
  if (!spans.length) return;
  const joint = new Map(),
    key = (p) => p.map((v) => v.toFixed(5)).join(',');
  const mpp = mppNow();
  for (const s of spans) {
    const [a, b] = s.pts,
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy);
    if (!len) continue;
    for (const p of s.pts) {
      const j = joint.get(key(p)) || {x: 0, y: 0, n: 0};
      const sign = dx * j.x + dy * j.y < 0 ? -1 : 1;
      j.x += (sign * dx) / len;
      j.y += (sign * dy) / len;
      j.n++;
      joint.set(key(p), j);
    }
  }
  function face(a, b, c, d, shade) {
    for (const p of [a, b, c, a, c, d]) {
      pos.push(...p);
      col.push(shade * 0.54, shade * 0.36, shade * 0.19);
    }
  }
  for (const s of spans) {
    const [a, b] = s.pts,
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy) * mpp;
    if (!len) continue;
    const rail = (p, sign) => {
      const j = joint.get(key(p));
      const dir = dx * j.x + dy * j.y < 0 ? -1 : 1;
      const scale = (dir * sign * s.width) / (2 * mpp * Math.hypot(j.x, j.y));
      return [p[0] - j.y * scale, p[1] + j.x * scale];
    };
    const left = [rail(a, 1), rail(b, 1)],
      right = [rail(a, -1), rail(b, -1)];
    const count = Math.max(4, Math.min(32, Math.ceil(len / 6)));
    const sample = (pair, t) => [lerp(pair[0][0], pair[1][0], t), lerp(pair[0][1], pair[1][1], t)];
    let prev = null;
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const rise = Math.min(
        1,
        joint.get(key(a)).n > 1 ? 1 : (t * len) / 11,
        joint.get(key(b)).n > 1 ? 1 : ((1 - t) * len) / 11,
      );
      const l = sample(left, t),
        r = sample(right, t);
      const y = Math.max(ground(...l), ground(...r)) + (0.16 + 2.05 * rise) * upm;
      const row = [];
      for (const p of [l, r]) {
        const x = X(p[0]),
          z = X(p[1]);
        row.push([x, y + upm * 0.86, z], [x, y, z], [x, y - upm * 0.72, z]);
      }
      if (prev) {
        face(prev[1], row[1], row[4], prev[4], 1);
        face(prev[0], prev[2], row[2], row[0], 0.6);
        face(prev[3], row[3], row[5], prev[5], 0.6);
        face(prev[2], prev[5], row[5], row[2], 0.46);
      }
      prev = row;
    }
  }
}

// Window and door panels are batched with the house. Bound the number of
// panels to keep large imports lightweight. Storeys are counted from the eaves.
function facadePanels(a, b, top, floors, entrance, upm, pos, col) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    length = Math.hypot(dx, dz);
  if (length < 3 * upm) return;
  const n = Math.min(3, Math.round(length / (4 * upm)));
  const offset = (0.07 * upm) / length;
  for (let h = 0; h < Math.min(floors, 4); h++)
    for (let i = 0; i < n; i++) {
      const door = entrance && h === floors - 1 && i === Math.floor(n / 2);
      const w = ((door ? 0.69 : 0.49) * upm) / length;
      const t = (i + 0.5) / n;
      const x = a[0] + t * dx + dz * offset,
        z = a[1] + t * dz - dx * offset;
      const y = top - (0.72 + h * 3.2) * upm;
      const base = y - (door ? 2.72 : 1.27) * upm;
      for (const [u, v] of [
        [-1, base],
        [1, base],
        [1, y],
        [-1, base],
        [1, y],
        [-1, y],
      ]) {
        pos.push(x + u * dx * w, v, z + u * dz * w);
        if (door) col.push(0.17, 0.09, 0.05);
        else col.push(0.043, 0.08, 0.1);
      }
    }
}
