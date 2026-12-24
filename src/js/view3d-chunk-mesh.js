/* ================= 3D surface: chunk geometry ================= */
// A chunk is 64×64 quads with a skirt around it, which hides the cracks to neighbours of another
// density. Heights are kept with one sample more on every side, for the normals.
const CHUNK_QUADS = 64;
const CHUNK_SIDE = CHUNK_QUADS + 1;
const CHUNK_GRID = CHUNK_QUADS + 3;
const CHUNK_CURTAIN = CHUNK_SIDE * CHUNK_SIDE; // first vertex of the skirt
const CHUNK_VERTICES = CHUNK_CURTAIN + 4 * CHUNK_SIDE;
const CHUNK_TRIANGLES = 2 * CHUNK_QUADS * CHUNK_QUADS + 8 * CHUNK_QUADS;
const CHUNK_BLEND = 0.4; // seconds that a new shape takes to replace the old one

const chunkClock = {value: 0}; // seconds, the uniform of all chunk materials
let chunkIndexCache = null;

// vertex numbers along the four sides, each with the outside of the chunk on its right
function chunkSides() {
  const last = CHUNK_QUADS,
    line = (at) => Array.from({length: CHUNK_SIDE}, (_, i) => at(i));
  return [
    line((i) => last - i),
    line((i) => i * CHUNK_SIDE),
    line((i) => last * CHUNK_SIDE + i),
    line((i) => (last - i) * CHUNK_SIDE + last),
  ];
}

function chunkIndex() {
  if (chunkIndexCache) return chunkIndexCache;
  const index = new Uint16Array(CHUNK_TRIANGLES * 3);
  let k = 0;
  const quad = (a, b, c, d) => {
    index.set([a, b, c, c, b, d], k);
    k += 6;
  };
  for (let y = 0; y < CHUNK_QUADS; y++)
    for (let x = 0; x < CHUNK_QUADS; x++) {
      const i = y * CHUNK_SIDE + x;
      quad(i, i + CHUNK_SIDE, i + 1, i + CHUNK_SIDE + 1);
    }
  const sides = chunkSides();
  for (const [s, side] of sides.entries()) {
    const skirt = CHUNK_SIDE * CHUNK_SIDE + s * CHUNK_SIDE;
    for (let i = 0; i < CHUNK_QUADS; i++) quad(side[i], skirt + i, side[i + 1], skirt + i + 1);
  }
  chunkIndexCache = {index, sides};
  return chunkIndexCache;
}

/** Position and normals of a chunk from its heights. */
function chunkArrays(node) {
  const {upm, baseH} = built,
    unit = 1000 / (SURF.G - 1),
    grid = node.grid,
    position = new Float32Array(CHUNK_VERTICES * 3),
    normal = new Int16Array(CHUNK_VERTICES * 4);
  const last = SURF.G - 1,
    spacing = SURF.mOut,
    isFine = node.source > SURF.levels && chunkSpacing(node) < 0.8 * sourceSpacing(SURF.levels);
  for (let j = 0; j < CHUNK_SIDE; j++) {
    // a chunk on the border may reach beyond the map: there it is folded onto the edge
    const z = (Math.min(node.y + j * node.step, last) - node.y) * unit,
      // the row before the first and after the last one of the map repeats it
      rows = node.y + j * node.step <= 0 || node.y + j * node.step >= last ? 1 : 2;
    for (let i = 0; i < CHUNK_SIDE; i++) {
      const at = (j + 1) * CHUNK_GRID + i + 1,
        k = j * CHUNK_SIDE + i,
        columns = node.x + i * node.step <= 0 || node.x + i * node.step >= last ? 1 : 2;
      position[k * 3] = (Math.min(node.x + i * node.step, last) - node.x) * unit;
      position[k * 3 + 1] = (grid[at] - baseH) * upm;
      position[k * 3 + 2] = z;
      const nx = (grid[at - 1] - grid[at + 1]) / (columns * node.step * spacing),
        nz = (grid[at - CHUNK_GRID] - grid[at + CHUNK_GRID]) / (rows * node.step * spacing);
      const scale = 32767 / Math.sqrt(nx * nx + 1 + nz * nz);
      normal[k * 4] = nx * scale;
      normal[k * 4 + 1] = scale;
      normal[k * 4 + 2] = nz * scale;
      normal[k * 4 + 3] = isFine ? 32767 : 0;
    }
  }
  return {position, normal};
}

/** Which sides of a chunk lie on the edge of the map, in the order of chunkSides(). */
function mapRims(node) {
  return [
    node.y <= 0,
    node.x <= 0,
    chunkBottom(node) >= SURF.G - 1,
    chunkRight(node) >= SURF.G - 1,
  ];
}

// The skirt repeats the rim, lowered. It has to reach below any neighbour, also while that one
// still blends from its old shape.
function hangSkirt(node, {position, normal}) {
  const {sides} = chunkIndex(),
    drop = (node.bend * 3 + node.step * SURF.mOut * 0.5) * built.upm;
  let k = CHUNK_SIDE * CHUNK_SIDE;
  const isRim = mapRims(node);
  for (const [s, side] of sides.entries())
    for (const i of side) {
      position[k * 3] = position[i * 3];
      // no skirt at the edge of the map, where the wall of the block is
      position[k * 3 + 1] = position[i * 3 + 1] - (isRim[s] ? 0 : drop);
      position[k * 3 + 2] = position[i * 3 + 2];
      normal.copyWithin(k * 4, i * 4, i * 4 + 4);
      k++;
    }
}

function chunkGeometry() {
  const {THREE} = T3,
    geometry = new THREE.BufferGeometry();
  CHUNKS.index ||= new THREE.BufferAttribute(chunkIndex().index, 1);
  geometry.setIndex(CHUNKS.index);
  geometry.setAttribute(
    'morph',
    new THREE.BufferAttribute(new Float32Array(CHUNK_VERTICES * 2), 2),
  );
  return geometry;
}

// New shapes go into new buffers. Writing over one that the graphics card still draws from makes it
// wait, up to half a second at a time.
function renewChunkGeometry(mesh) {
  const old = mesh.geometry;
  mesh.geometry = chunkGeometry();
  mesh.geometry.attributes.morph.array.set(old.attributes.morph.array);
  old.setIndex(null); // shared by all chunks
  old.dispose();
}

/** Puts the heights of a chunk into its mesh, which is made when it is not there yet. */
function meshChunk(node) {
  const {THREE} = T3;
  if (!node.mesh) {
    node.mesh = new THREE.Mesh(chunkGeometry(), T3.terrainMaterial);
    node.mesh.castShadow = true;
    node.mesh.customDepthMaterial = boreShadow3D(THREE);
    node.mesh.receiveShadow = v3.look === 'natural';
    node.mesh.position.copy(chunkOrigin(node));
    node.mesh.visible = false;
    CHUNKS.group.add(node.mesh);
  } else renewChunkGeometry(node.mesh);
  const {geometry} = node.mesh,
    arrays = chunkArrays(node);
  hangSkirt(node, arrays);
  // a mesh has its own arrays only until they are on the graphics card
  const upload = (name, array, size, normalized) => {
    const created = new THREE.BufferAttribute(array, size, normalized);
    created.onUpload(function () {
      this.array = null;
    });
    geometry.setAttribute(name, created);
  };
  upload('position', arrays.position, 3, false);
  upload('normal', arrays.normal, 4, true);
  // the same buffer under a second name: its fourth number says that the mesh is finer than the
  // normals of the whole map
  geometry.setAttribute('fine', geometry.attributes.normal);
  const {lo, hi} = node,
    unit = 1000 / (SURF.G - 1),
    size = new THREE.Vector3(node.step, 0, node.step).multiplyScalar(CHUNK_QUADS * unit);
  const {upm, baseH} = built;
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(size.x / 2, ((lo + hi) / 2 - baseH) * upm, size.z / 2),
    Math.hypot(size.x, size.z, (hi - lo + node.bend * 6) * upm) / 2,
  );
  for (const wall of node.mesh.children.filter((child) => child.userData.isWall)) {
    node.mesh.remove(wall);
    wall.geometry.dispose();
  }
  addChunkWalls(node, arrays.position);
  meshChunkRivers(node);
}

const chunkOrigin = ({x, y}) => {
  const last = SURF.G - 1;
  return new T3.THREE.Vector3((x / last - 0.5) * 1000, 0, (y / last - 0.5) * 1000);
};

// the sides of the map block, down to its bottom plate
function addChunkWalls(node, position) {
  const {THREE} = T3,
    isRim = mapRims(node),
    rims = chunkIndex().sides.filter((_, s) => isRim[s]);
  for (const rim of rims) {
    const sides = new Float32Array(rim.length * 6),
      index = [];
    rim.forEach((i, k) => {
      const [x, y, z] = position.subarray(i * 3, i * 3 + 3);
      sides.set([x, y, z, x, CHUNKS.bottom, z], k * 6);
      const a = k * 2;
      if (k) index.push(a - 2, a - 1, a, a, a - 1, a + 1);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(sides, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const wall = new THREE.Mesh(geometry, CHUNKS.wallMaterial);
    wall.receiveShadow = true;
    wall.userData.isWall = true;
    node.mesh.add(wall);
  }
}

/**
 * Lets a chunk start from the shape that was on the screen before it.
 * @param {(gx: number, gy: number) => number} before old height at a point of the lattice
 */
function blendChunk(node, before) {
  // a new buffer, for the reason given at renewChunkGeometry()
  const {array: morph} = node.mesh.geometry.attributes.morph,
    {upm} = built;
  for (let j = 0; j < CHUNK_SIDE; j++)
    for (let i = 0; i < CHUNK_SIDE; i++) {
      const k = j * CHUNK_SIDE + i,
        height = node.grid[(j + 1) * CHUNK_GRID + i + 1];
      morph[k * 2] = (before(node.x + i * node.step, node.y + j * node.step) - height) * upm;
      morph[k * 2 + 1] = chunkClock.value;
    }
  let k = CHUNK_SIDE * CHUNK_SIDE;
  for (const side of chunkIndex().sides)
    for (const i of side) morph.copyWithin(2 * k++, 2 * i, 2 * i + 2);
  node.mesh.geometry.setAttribute('morph', new T3.THREE.BufferAttribute(morph, 2));
  CHUNKS.blendEnd = node.blendEnd = chunkClock.value + CHUNK_BLEND;
}

/** Height of a chunk at a point of the lattice inside it: the triangle of its mesh. */
function chunkHeight({x, y, step, grid}, gx, gy) {
  const u = clamp((gx - x) / step, 0, CHUNK_QUADS),
    v = clamp((gy - y) / step, 0, CHUNK_QUADS);
  const ix = Math.min(CHUNK_QUADS - 1, Math.floor(u)),
    iy = Math.min(CHUNK_QUADS - 1, Math.floor(v));
  const a = u - ix,
    b = v - iy,
    i = (iy + 1) * CHUNK_GRID + ix + 1;
  return a + b <= 1
    ? grid[i] * (1 - a - b) + grid[i + 1] * a + grid[i + CHUNK_GRID] * b
    : grid[i + CHUNK_GRID + 1] * (a + b - 1) +
        grid[i + 1] * (1 - b) +
        grid[i + CHUNK_GRID] * (1 - a);
}

function dropChunkMesh(node) {
  if (!node.mesh) return;
  for (const mesh of [node.mesh, ...node.mesh.children]) {
    // the index is shared by all chunks and must survive
    if (mesh === node.mesh) mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
  }
  node.mesh.parent?.remove(node.mesh);
  node.mesh = null;
}

/** Chunks sit in the world by their matrix, have no uv of their own and blend from their old shape. */
function bindChunkMaterial(material) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uChunkClock = chunkClock;
    shader.vertexShader =
      'uniform float uChunkClock;\nattribute vec2 morph;\n' +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `vec2 chunkPoint = modelMatrix[3].xz + position.xz;
           vUv = vec2(chunkPoint.x, -chunkPoint.y) * 0.001 + 0.5;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float chunkAge = (uChunkClock - morph.y) / ${CHUNK_BLEND.toFixed(1)};
           transformed.y += morph.x * (1.0 - smoothstep(0.0, 1.0, chunkAge));`,
        );
    paintGrid3D(shader, CHUNK_CURTAIN);
    cutBores(shader, CHUNK_CURTAIN);
  };
  material.customProgramCacheKey = () => previous.toString() + '-chunk' + boreVariant();
}

function showChunkRivers(isVisible) {
  for (const {mesh} of CHUNKS.built)
    for (const child of mesh.children) if (child.userData.isRiver) child.visible = isVisible;
}
