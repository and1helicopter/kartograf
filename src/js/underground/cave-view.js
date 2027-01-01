/* ================= Tunnels in the 3D view ================= */
// The ground is not drawn inside a bore and the tube is not drawn above the ground. Both follow the
// shape of the bore and overlap a little, so an opening appears wherever the two meet.
const BORE_LIP = 0.05; // how far the tube stands out of the ground, of the radius
const CURTAIN_REACH = 150; // metres below the ground that the curtains of chunks get to
const BORE_ROWS = 2048; // of the texture with all bores, more go into further columns
const BORE_PAUSE_MS = 500; // between two shapes of a tube while the ground gets finer
const BORES = {
  solids: new Map(), // key of a route → {bore, shape, mesh, stamp, made, xray}, see digBore
  material: null, // of the solid tubes
  isCut: false, // whether the materials of ground and water know about bores, see needBores
  shadow: null, // of the ground for the shadow pass, see boreShadow3D
};

const boreUniforms = {
  uBores: {value: null}, // openings and the pieces of path around them, see fillBoreTexture
  uBoreCount: {value: 0},
  uBoreFrame: {value: null}, // metres per unit, height of zero
};
/** The light somebody carries through a tunnel: position in metres and strength, 0 without one. */
const boreLamp = {value: null};

const BORE_GLSL = `
uniform sampler2D uBores;
uniform int uBoreCount;
centroid varying vec3 vBorePoint; // an edge-on triangle must not be asked beside itself
float boreFloor; // 1 over the floor of the nearest bore
float boreCorner; // 1 where the floor meets a wall
float boreEdge; // distance from the centre of the nearest bore, 1 at its wall
float boreRelief(vec3 p, float radius) {
  vec3 q = p * 4.0 / radius;
  float wide = sin(q.x * 0.9 + 1.7 * sin(q.y * 0.7 + q.z * 0.4)) * sin(q.z * 0.8 + q.y + 0.6),
    mid = sin(q.x * 2.3 + q.y * 1.1 + 1.3 * sin(q.z * 1.9)) * sin(q.z * 2.6 - q.y * 2.1 + 1.1),
    small = sin(q.x * 5.1 - q.z * 3.7 + sin(q.y * 4.3)) * sin(q.y * 5.7 + q.z * 4.9 + q.x * 1.3);
  return 0.085 + 0.045 * wide + 0.027 * mid + 0.013 * small;
}
float boreWall(float up, float r, float ground, float round_) {
  if (up >= 0.0) return r;
  float wall = r / sqrt(max(1.0 - up * up, 0.61)), base = ground / max(-up, 0.001), fill = 0.16 * r;
  float part = clamp(0.5 + 0.5 * (base - wall) / fill, 0.0, 1.0);
  return mix(mix(base, wall, part) - fill * part * (1.0 - part), r, round_);
}
// The rows go on in the next four columns, see fillBoreTexture
vec4 boreTexel(int column, int i) {
  return texelFetch(uBores, ivec2(column + 4 * (i / ${BORE_ROWS}), i % ${BORE_ROWS}), 0);
}
// Parts of a bore far below the ground matter only to the curtains between the chunks.
float nearestBore(vec3 p, bool isCurtain) {
  float best = 9.0;
  boreFloor = boreCorner = 0.0;
  for (int i = 0; i < uBoreCount; i++) {
    vec4 ball = boreTexel(0, i);
    vec3 away = p - ball.xyz;
    if (dot(away, away) > ball.w * ball.w) continue;
    vec4 rows = boreTexel(1, i);
    if (rows.z > 0.5 && !isCurtain) continue;
    ivec2 span = ivec2(rows.xy);
    vec4 a = boreTexel(2, span.x), form = boreTexel(3, span.x);
    bool isPast = false; // beyond the end of the span before
    for (int j = span.x + 1; j < span.y; j++) {
      vec4 b = boreTexel(2, j), next = boreTexel(3, j);
      vec3 way = b.xyz - a.xyz, from = p - a.xyz;
      // a point belongs to the span beside it, or to the corner between two
      float along = dot(from, way) / dot(way, way), t = max(along, 0.0), r = mix(a.w, b.w, t);
      bool isBeside = along <= 1.0 && (along >= 0.0 || isPast);
      isPast = along > 1.0;
      vec3 offset = from - way * t;
      float distance_ = max(length(offset), 0.0001);
      if (isBeside && distance_ < 2.2 * r) {
        vec3 dir = normalize(way), above = vec3(0.0, 1.0, 0.0) - dir * dir.y;
        float up = dot(offset, above) / (distance_ * max(length(above), 0.02)),
          ground = mix(form.x, next.x, t), round_ = mix(form.y, next.y, t);
        float wall = boreWall(up, r, ground, round_),
          flat_ = (1.0 - round_) * smoothstep(0.0, 1.0, (-up * wall / ground - 0.72) / 0.25);
        float edge = distance_ / (wall - boreRelief(p, r) * r * (1.0 - 0.93 * flat_));
        if (edge < best) {
          best = edge;
          float aside = smoothstep(0.5, 0.7, distance_ * sqrt(max(0.0, 1.0 - up * up)) / r);
          boreFloor = flat_ * (1.0 - aside);
          boreCorner = smoothstep(0.0, 0.3, flat_) * aside;
        }
      }
      a = b; form = next;
    }
  }
  return best;
}
`;

/**
 * The shaders take half as long again to compile when they look for bores, so a map without routes
 * goes without. The first route makes all materials of the ground and the water new.
 */
function needBores() {
  if (BORES.isCut || !active.caves.length || !T3.renderer.capabilities.isWebGL2) return;
  BORES.isCut = true;
  boreUniforms.uBoreFrame.value ||= new T3.THREE.Vector2();
  if (!boreUniforms.uBores.value) fillBoreTexture();
  T3.terrainMaterial.needsUpdate = true;
  for (const mesh of [T3.water, ...(T3.lakeMeshes || []), ...GRID3D.waters])
    if (mesh?.material.isShaderMaterial) {
      keepBoresDry(mesh.material);
      mesh.material.needsUpdate = true;
    }
  for (const {mesh} of CHUNKS.built) mesh.customDepthMaterial = boreShadow3D(T3.THREE);
}

const boreVariant = () => (BORES.isCut ? '-bores' : '');

/** Leaves the inside of all bores out of a shader of the ground, whose skirts begin at a vertex. */
function cutBores(shader, curtainFrom = 1e9) {
  if (!BORES.isCut) {
    shader.fragmentShader = 'const float boreEdge = 9.0;\n' + shader.fragmentShader;
    return;
  }
  Object.assign(shader.uniforms, boreUniforms);
  shader.vertexShader =
    'uniform vec2 uBoreFrame;\ncentroid varying vec3 vBorePoint;\nvarying float vCurtain;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       vBorePoint = vec3(modelMatrix * vec4(transformed, 1.0)) * uBoreFrame.x;
       vBorePoint.y = transformed.y * uBoreFrame.x + uBoreFrame.y;
       vCurtain = step(${curtainFrom}.0, float(gl_VertexID));`,
    );
  // the curtains below the edges of a chunk must not come through the wall of a tube
  shader.fragmentShader =
    `${BORE_GLSL}varying float vCurtain;\n` +
    shader.fragmentShader.replace(
      'void main() {',
      `void main() {
       boreEdge = nearestBore(vBorePoint, vCurtain > 0.0);
       // the faces of the tube cut its corners short: there the ground reaches further in
       float groundEnd = mix(0.97, 1.004, smoothstep(0.7, 1.0, boreFloor)) - 0.09 * boreCorner;
       if (boreEdge < (vCurtain > 0.0 ? 1.03 : groundEnd)) discard;`,
    );
}

/** The ground as the sun sees it: without this the curtains between chunks would shade the tubes. */
function boreShadow3D(THREE) {
  if (!BORES.isCut || !hasNaturalGround3D()) return undefined;
  if (!BORES.shadow) {
    BORES.shadow = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking});
    BORES.shadow.onBeforeCompile = (shader) => cutBores(shader, CHUNK_CURTAIN);
  }
  return BORES.shadow;
}

/** Keeps the surface of the sea and of lakes, drawn with this material, out of the bores. */
function keepBoresDry(material) {
  if (!BORES.isCut) return;
  Object.assign(material.uniforms, boreUniforms);
  material.vertexShader = material.vertexShader
    .replace(
      'void main() {',
      'uniform float uStretch;\nuniform vec2 uBoreFrame;\ncentroid varying vec3 vBorePoint;\nvoid main() {',
    )
    .replace(
      '#include <clipping_planes_vertex>',
      `#include <clipping_planes_vertex>
       vec4 level = modelMatrix * vec4(position, 1.0);
       vBorePoint = vec3(level.x, modelMatrix[3].y / uStretch, level.z) * uBoreFrame.x;
       vBorePoint.y += uBoreFrame.y;`,
    );
  material.fragmentShader = material.fragmentShader.replace(
    'void main() {',
    `${BORE_GLSL}\nvoid main() {\nif (nearestBore(vBorePoint, false) < 0.97) discard;`,
  );
}

/** Metres from the centre of the map, as everywhere in the shaders of the ground. */
const boreGround = (x, z) => {
  const scale = N / (meta.km * 1000);
  return surfaceAt(x * scale + N / 2, z * scale + N / 2);
};

/** @param {number} [least] a thinner route is made this wide, to be seen from afar */
function boreRoute(c, least = 0, ground = boreGround) {
  const points = c.points.map((p) => {
    const x = (p.x - 500) * meta.km,
      z = (p.y - 500) * meta.km;
    // a mouth stands on the ground as it is there; stations inside the rock keep their exported height
    return [
      x,
      p.depth === 0 ? ground(x, z) : caveHeight(p),
      z,
      Math.max(least, p.radius || c.radius),
    ];
  });
  return {
    points,
    mouths: [c.points[0].depth === 0, c.points.at(-1).depth === 0],
    ground,
  };
}

/** Numbers that change with the ground over a bore. */
function boreStamp({rings}) {
  const step = Math.max(1, Math.floor(rings.length / 120));
  let stamp = 0;
  for (let k = 0; k < rings.length; k += step) {
    const {at, side, r} = rings[k];
    for (const w of [-0.9, 0, 0.9]) {
      const height = boreGround(at[0] + side[0] * w * r, at[2] + side[2] * w * r);
      stamp = (stamp * 31 + Math.round(height * 50)) % 1e12;
    }
  }
  return stamp;
}

const boreKey = (c) => JSON.stringify([c.points, c.radius, seaLevel()]);

/** Brings the solid tubes in line with the routes. */
function digBores(group) {
  const {THREE} = T3,
    old = BORES.solids,
    fresh = new Map();
  boreUniforms.uBoreFrame.value ||= new THREE.Vector2();
  boreUniforms.uBoreFrame.value.set(meta.km, built.baseH);
  needBores();
  BORES.material ||= hasNaturalGround3D() ? tunnelMaterial3D(THREE) : simpleTunnel3D(THREE);
  let hasChanged = false;
  for (const c of active.caves) {
    const key = boreKey(c);
    if (fresh.has(key)) continue;
    let solid = old.get(key);
    if (!solid) {
      solid = digBore({route: c});
      hasChanged = true;
    }
    old.delete(key);
    fresh.set(key, solid);
    group.add(solid.mesh);
  }
  for (const solid of old.values()) dropSolid(solid);
  BORES.solids = fresh;
  if (hasChanged || old.size) fillBoreTexture();
}

/** Makes the tube of a route for the ground as it is shown now. */
function digBore(solid) {
  if (solid.mesh) dropTube(solid);
  const bore = boreOf(boreRoute(solid.route)),
    shape = boreMesh(bore, boreGround);
  return Object.assign(solid, {
    bore,
    shape,
    mesh: tunnelMesh3D(T3.THREE, shape),
    stamp: boreStamp(bore),
    made: performance.now(),
  });
}

function dropTube({mesh}) {
  mesh.parent?.remove(mesh);
  mesh.geometry.dispose();
}

function dropSolid(solid) {
  dropTube(solid);
  solid.xray?.geometry.dispose();
  solid.xray = null;
}

/** Fits the tubes to a ground that has changed, one at a time. Returns whether all of them fit. */
function settleBores3D() {
  let isStanding = true;
  for (const solid of BORES.solids.values()) {
    if (solid.stamp === boreStamp(solid.bore)) continue;
    isStanding = false;
    if (performance.now() < solid.made + BORE_PAUSE_MS) continue;
    const {parent} = solid.mesh;
    digBore(solid);
    parent?.add(solid.mesh);
    fillBoreTexture();
    solid.isXrayOld = true; // its turn comes when the ground is at rest
    need3D = true;
    return false;
  }
  if (!isStanding) return false;
  const late = [...BORES.solids.values()].filter((solid) => solid.isXrayOld);
  if (!late.length) return true;
  for (const solid of late) {
    solid.xray?.geometry.dispose();
    solid.xray = null;
    solid.isXrayOld = false;
  }
  drawCaves3D();
  return !isLayerShown('xray', 'scene') && space !== 'caves';
}

/** Forgets the tubes and their material: the look or the document changes. */
function closeBores3D() {
  for (const solid of BORES.solids.values()) dropSolid(solid);
  BORES.solids = new Map();
  BORES.material?.dispose();
  BORES.material = null;
  BORES.shadow?.dispose();
  boreUniforms.uBoreCount.value = 0;
}

// Row i: columns 0 and 1 hold the i-th opening (a ball around it, the rows of its path), columns 2
// and 3 the i-th point of the paths (centre and radius; floor and roundness).
function fillBoreTexture() {
  const {THREE} = T3,
    openings = [],
    points = [];
  for (const {bore, shape} of BORES.solids.values())
    for (const [first, last, isDeep] of [
      ...shape.openings,
      ...seaCrossings(bore),
      ...deepStretches(bore),
    ]) {
      const picked = bore.rings.slice(first, last + 1).filter((_, k, all) => {
        return k % 2 === 0 || k === all.length - 1;
      });
      if (picked.length < 2) continue;
      const centre = [0, 1, 2].map(
        (axis) => picked.reduce((sum, {at}) => sum + at[axis], 0) / picked.length,
      );
      const reach = Math.max(...picked.map(({at}) => Math.hypot(...minus3(at, centre))));
      openings.push([
        ...centre,
        reach + 2 * bore.radius,
        points.length,
        points.length + picked.length,
        +!!isDeep,
        0,
      ]);
      points.push(...picked.map(({at, r, floor, round}) => [...at, r, floor, round]));
    }
  // a texture has at most 8192 or 16384 rows, which a dozen long routes may exceed
  const count = Math.max(1, openings.length, points.length),
    rows = Math.min(count, BORE_ROWS),
    across = Math.ceil(count / BORE_ROWS),
    data = new Float32Array(rows * across * 16),
    placeOf = (i) => ((i % BORE_ROWS) * across + Math.floor(i / BORE_ROWS)) * 16;
  openings.forEach((row, i) => data.set(row, placeOf(i)));
  points.forEach((row, i) => data.set(row, placeOf(i) + 8));
  boreUniforms.uBores.value?.dispose();
  const texture = new THREE.DataTexture(data, 4 * across, rows, THREE.RGBAFormat, THREE.FloatType);
  texture.internalFormat = 'RGBA32F';
  texture.needsUpdate = true;
  boreUniforms.uBores.value = texture;
  boreUniforms.uBoreCount.value = openings.length;
}

/** The rest of a bore as far as curtains of the ground may reach it, in short pieces. */
function deepStretches({rings, radius}) {
  const PIECE = 16,
    pieces = [];
  for (let k = 0; k < rings.length - 1; k += PIECE) {
    const last = Math.min(rings.length - 1, k + PIECE),
      isNear = [k, last].some(
        (i) => boreGround(rings[i].at[0], rings[i].at[2]) - rings[i].at[1] < CURTAIN_REACH + radius,
      );
    if (isNear) pieces.push([Math.max(0, k - 1), last, true]);
  }
  return pieces;
}

/** Where a bore passes the level of the sea, whose surface must not lie across it. */
function seaCrossings({rings}) {
  const runs = [];
  const sea = seaLevel();
  rings.forEach(({at, r}, k) => {
    if (Math.abs(at[1] - sea) > r * 1.3) return;
    if (runs.length && runs.at(-1)[1] === k - 1) runs.at(-1)[1] = k;
    else runs.push([k, k]);
  });
  return runs.map(([a, b]) => [Math.max(0, a - 1), Math.min(rings.length - 1, b + 1)]);
}

/** Triangles of a tube that lie below the ground, up to a small lip. */
function boreInside({index, above, radius}) {
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.subarray(i, i + 3);
    if (above[a] + above[b] + above[c] < 3 * BORE_LIP * radius) kept.push(a, b, c);
  }
  return kept;
}

function tunnelMesh3D(THREE, shape) {
  const {position, index, above, light, origin, radius} = shape,
    {upm, baseH} = built,
    geometry = new THREE.BufferGeometry();
  const isRich = !!BORES.material.userData.isRich;
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(
      position.map((v) => v * upm),
      3,
    ),
  );
  geometry.setIndex(isRich ? new THREE.BufferAttribute(index, 1) : boreInside(shape));
  geometry.computeVertexNormals();
  if (isRich) {
    const above3 = new Float32Array(above.length * 2);
    above.forEach((height, i) => {
      above3[i * 2] = height / radius;
      above3[i * 2 + 1] = radius;
    });
    geometry.setAttribute('above', new THREE.BufferAttribute(above3, 2));
    geometry.setAttribute('light', new THREE.BufferAttribute(light, 4));
  } else {
    const colour = new Float32Array(above.length * 3);
    for (let i = 0; i < above.length; i++)
      colour.fill(0.12 + 0.88 * light[i * 4 + 3], i * 3, i * 3 + 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  }
  const mesh = new THREE.Mesh(geometry, BORES.material);
  mesh.position.set(origin[0] * upm, (origin[1] - baseH) * upm, origin[2] * upm);
  mesh.receiveShadow = isRich;
  mesh.userData.isTunnel = true;
  return mesh;
}

const simpleTunnel3D = (THREE) =>
  new THREE.MeshStandardMaterial({
    color: lin(THREE, STYLE.palette.rock).multiplyScalar(0.8),
    vertexColors: true,
    roughness: 1,
    side: THREE.DoubleSide,
  });
