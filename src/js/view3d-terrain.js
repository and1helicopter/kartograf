/* ================= 3D terrain sampling and geometry ================= */
const MAX_GRID_3D = 1024;

// The full elevation array stays authoritative even when the overview misses a peak.
function terrainGrid3D(selection) {
  const G = selection ? N : Math.min(N, MAX_GRID_3D);
  const hg = G === N ? elev : heightGrid(G);
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < elev.length; i++) {
    minH = Math.min(minH, elev[i]);
    maxH = Math.max(maxH, elev[i]);
  }
  const {x, y, cols, rows} = selection || {x: 0, y: 0, cols: G, rows: G};
  const step = 1000 / (G - 1);
  const left = x * step - 500;
  const north = y * step - 500;
  const right = (x + cols - 1) * step - 500;
  const south = (y + rows - 1) * step - 500;
  return {
    G,
    hg,
    minH,
    maxH,
    baseH: Math.max(0, minH),
    upm: 1 / meta.km,
    window: selection,
    x,
    y,
    cols,
    rows,
    left,
    north,
    right,
    south,
    step,
  };
}

function terrainIndices3D(cols, rows) {
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let k = 0;
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const i = y * cols + x;
      indices[k++] = i;
      indices[k++] = i + cols;
      indices[k++] = i + 1;
      indices[k++] = i + 1;
      indices[k++] = i + cols;
      indices[k++] = i + cols + 1;
    }
  }
  return indices;
}

// Take derivatives on the underlying grid, including neighbours outside a cut.
function terrainGeometry3D(THREE) {
  const {G, hg, x, y, cols, rows, baseH, upm, step} = built;
  const position = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const normal = new Float32Array(cols * rows * 3);
  const spacing = step / upm;
  let low = Infinity;
  let high = -Infinity;
  for (let j = 0; j < rows; j++) {
    const row = y + j;
    for (let i = 0; i < cols; i++) {
      const col = x + i;
      const source = row * G + col;
      const index = j * cols + i;
      const height = hg[source];
      low = Math.min(low, height);
      high = Math.max(high, height);
      position[index * 3] = col * step - 500;
      position[index * 3 + 1] = (height - baseH) * upm;
      position[index * 3 + 2] = row * step - 500;
      uv[index * 2] = col / (G - 1);
      uv[index * 2 + 1] = 1 - row / (G - 1);
      const west = col > 0 ? 1 : 0,
        east = col < G - 1 ? 1 : 0;
      const north = row > 0 ? 1 : 0,
        south = row < G - 1 ? 1 : 0;
      const nx = (hg[source - west] - hg[source + east]) / ((west + east) * spacing);
      const nz = (hg[source - north * G] - hg[source + south * G]) / ((north + south) * spacing);
      const inverse = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      normal[index * 3] = nx * inverse;
      normal[index * 3 + 1] = inverse;
      normal[index * 3 + 2] = nz * inverse;
    }
  }
  built.low = low;
  built.high = high;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(terrainIndices3D(cols, rows), 1));
  return geometry;
}

function refresh3DHeights() {
  if (!T3?.terrainGeo || !built || !stroke?.is3D) return;
  const {G, x, y, cols, rows, baseH, upm} = built;
  if (G !== N) built.hg = heightGrid(G);
  const position = T3.terrainGeo.attributes.position;
  for (let j = 0; j < rows; j++) {
    const offset = (y + j) * G + x;
    for (let i = 0; i < cols; i++)
      position.setY(j * cols + i, (built.hg[offset + i] - baseH) * upm);
  }
  position.needsUpdate = true;
  T3.terrainGeo.boundingSphere = null;
  need3D = true;
}

function addTerrainBase3D(THREE) {
  const {cols, rows, low, baseH, upm, left, right, north, south} = built;
  const bottom = (low - baseH) * upm - 12;
  const edge = [];
  for (let x = 0; x < cols; x++) edge.push(x);
  for (let y = 1; y < rows; y++) edge.push(y * cols + cols - 1);
  for (let x = cols - 2; x >= 0; x--) edge.push((rows - 1) * cols + x);
  for (let y = rows - 2; y >= 0; y--) edge.push(y * cols);
  const position = T3.terrainGeo.attributes.position;
  const sides = new Float32Array(edge.length * 6);
  const indices = [];
  for (let k = 0; k < edge.length; k++) {
    const i = edge[k],
      x = position.getX(i),
      z = position.getZ(i);
    sides.set([x, position.getY(i), z, x, bottom, z], k * 6);
    const a = k * 2;
    if (k < edge.length - 1) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(sides, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const skirt = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({color: '#6a5646', roughness: 1, side: THREE.DoubleSide}),
  );
  skirt.receiveShadow = true;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(right - left, south - north),
    new THREE.MeshStandardMaterial({color: '#4e4035', roughness: 1}),
  );
  plate.rotation.x = Math.PI / 2;
  plate.position.set((left + right) / 2, bottom, (north + south) / 2);
  T3.group.add(skirt, plate);
}

// Clip only overlays. Clipping the already bounded skirt cuts holes at grazing angles.
function clipTerrain3D(THREE) {
  const {left, right, north, south, window: selection} = built;
  T3.renderer.localClippingEnabled = !!selection;
  built.overlayPlanes = selection
    ? [
        new THREE.Plane(new THREE.Vector3(1, 0, 0), -left),
        new THREE.Plane(new THREE.Vector3(-1, 0, 0), right),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -north),
        new THREE.Plane(new THREE.Vector3(0, 0, -1), south),
      ]
    : [];
}

/** @param {THREE.Object3D} root A newly built layer in document coordinates. */
function clipOverlay3D(root) {
  if (!built.window) return;
  root.traverse((object) => {
    if (!object.material) return;
    object.material.clippingPlanes = built.overlayPlanes;
    object.material.clipShadows = true;
  });
}
