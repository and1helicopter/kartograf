/* ================= Export: placed objects and road bridges for the Unity importer ================= */
// `engine/objects.glb` has a node of its own for every object and bridge, standing on the exported heights. It has nothing to
// do with terrain_preview.glb, which a person may leave out and whose ground is coarse.

const OBJECTS_FILE = 'objects.glb';
// the importer refuses a file with more (MaxCorners and MaxNodes of GlbFile); its limit of bytes is then kept as well
const MOST_OBJECT_CORNERS = 24e6;
const MOST_OBJECT_LEAVES = 20000 - 2; // two nodes hold the groups
const BRIDGE_SIDE_M = 0.4; // what a bridge has beside its road, see `addBridges`

/** @typedef {{name: string, translation: number[], data: Float32Array[], box: {min: number[], max: number[]}}} ObjectLeaf */

/** Marks the places whose heights the objects and bridges will ask for. @returns {KeptSamples} */
function samplesUnderObjects({placed, roads}, side) {
  const kept = new KeptSamples(side);
  const note = (x, y) => {
    kept.mark(x, y);
    return 0;
  };
  for (const record of placed) {
    for (const [x, y] of contactPlaces(record)) note(x, y);
    leanOf(record, note);
  }
  for (const {pts, clear} of roadBridges(roads)) {
    const line = withoutRepeats(pts.map((place) => place.map(fromMapPx)));
    if (line.length > 1) bridgeDeck(line, clear, (x, z) => note(toMapPx(x), toMapPx(z)));
  }
  return kept;
}

/** Whether a triangle is there at all: clipping leaves some without an area, and those have no normal. */
function isSoundTriangle({position, normal}, k) {
  let length = 0;
  for (let i = k; i < k + 9; i++) {
    if (!Number.isFinite(position[i]) || !Number.isFinite(normal[i])) return false;
    length += Math.abs(normal[i]);
  }
  return length > 0;
}

/**
 * A sketch as the data of a node. Its vertices count from `origin`, so that they keep their precision far from the middle.
 * @returns {?ObjectLeaf} null: nothing to see
 */
function leafOfSketch(name, sketch, origin) {
  const sound = [];
  for (let k = 0; k < sketch.position.length; k += 9) if (isSoundTriangle(sketch, k)) sound.push(k);
  if (!sound.length) return null;
  const data = ['position', 'normal', 'colour'].map((field) => {
    const values = new Float32Array(sound.length * 9);
    const from = field === 'position' ? origin : [0, 0, 0];
    sound.forEach((k, triangle) => {
      for (let i = 0; i < 9; i++) values[triangle * 9 + i] = sketch[field][k + i] - from[i % 3];
    });
    return values;
  });
  const box = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]};
  data[0].forEach((value, i) => {
    box.min[i % 3] = Math.min(box.min[i % 3], value);
    box.max[i % 3] = Math.max(box.max[i % 3], value);
  });
  return {name, translation: origin, data, box};
}

/** @param {PlacedObject[]} records @param {GlbGround} groundAt @returns {ObjectLeaf[]} */
function placedLeaves(records, groundAt) {
  const leaves = [];
  const at = overSea(groundAt);
  forEachPlacedInModel(records, (record) => {
    const {sketch, origin} = sketchOfPlaced(record, at);
    const leaf = leafOfSketch(record.name || tr(placedKind(record)), sketch, origin);
    if (leaf) leaves.push(leaf);
  });
  return leaves;
}
/** @param {RoadRecord[]} roads @param {GlbGround} groundAt @returns {ObjectLeaf[]} */
function bridgeLeaves(roads, groundAt) {
  const leaves = [];
  for (const bridge of roadBridges(roads)) {
    const sketch = sketchOfBridges([bridge], groundAt);
    if (!sketch.count) continue;
    const middle = bridge.pts[bridge.pts.length >> 1];
    const [x, z] = middle.map(fromMapPx);
    const origin = [x, overSea(groundAt)(...middle), z];
    const leaf = leafOfSketch(`road_bridge_${leaves.length + 1}`, sketch, origin);
    if (leaf) leaves.push(leaf);
  }
  return leaves;
}

/* ---------- the file ---------- */

/** @param {{name: string, leaves: ObjectLeaf[]}[]} groups @returns {{gltf: object, length: number}} the description and the bytes of its data */
function describeObjects(groups) {
  const all = groups.flatMap(({leaves}) => leaves);
  const lengthOfField = all.reduce((sum, {data}) => sum + data[0].byteLength, 0);
  const gltf = {
    ...{asset: {version: '2.0', generator: 'Kartograf'}, scene: 0, scenes: [{nodes: []}]},
    ...{nodes: [], meshes: [], accessors: []},
    materials: [
      {
        ...{name: 'objects', doubleSided: true},
        pbrMetallicRoughness: {metallicFactor: 0, roughnessFactor: 0.9},
      },
    ],
    // one view for all positions, then one for all normals and one for all colours
    bufferViews: [0, 1, 2].map((field) => ({
      ...{buffer: 0, byteOffset: field * lengthOfField, byteLength: lengthOfField},
      ...{byteStride: 12, target: 34962},
    })),
    buffers: [{byteLength: lengthOfField * 3}],
  };
  let offset = 0;
  const addLeaf = ({name, translation, data, box}) => {
    const [POSITION, NORMAL, COLOR_0] = data.map((values, field) => {
      const accessor = {
        ...{bufferView: field, byteOffset: offset, componentType: 5126, type: 'VEC3'},
        count: values.length / 3,
        ...(!field && box),
      };
      return gltf.accessors.push(accessor) - 1;
    });
    offset += data[0].byteLength;
    const primitive = {attributes: {POSITION, NORMAL, COLOR_0}, material: 0};
    const mesh = gltf.meshes.push({primitives: [primitive]}) - 1;
    return gltf.nodes.push({name, translation, mesh}) - 1;
  };
  for (const {name, leaves} of groups) {
    if (!leaves.length) continue;
    const children = leaves.map(addLeaf);
    gltf.scenes[0].nodes.push(gltf.nodes.push({name, children}) - 1);
  }
  return {gltf, length: lengthOfField * 3};
}

/** @param {{name: string, leaves: ObjectLeaf[]}[]} groups @returns {Uint8Array} */
function encodeObjectsGlb(groups) {
  const {gltf, length} = describeObjects(groups);
  const text = enc.encode(JSON.stringify(gltf));
  const textLength = (text.length + 3) & ~3;
  const bytes = new Uint8Array(28 + textLength + length);
  const view = new DataView(bytes.buffer);
  const header = [0x46546c67, 2, bytes.length, textLength, 0x4e4f534a]; // glTF, version, size, JSON
  header.forEach((value, k) => view.setUint32(k * 4, value, true));
  bytes.fill(0x20, 20, 20 + textLength);
  bytes.set(text, 20);
  view.setUint32(20 + textLength, length, true);
  view.setUint32(24 + textLength, 0x004e4942, true); // BIN
  let offset = 28 + textLength;
  for (const field of [0, 1, 2])
    for (const {data} of groups.flatMap(({leaves}) => leaves)) {
      const {buffer, byteOffset, byteLength} = data[field];
      bytes.set(new Uint8Array(buffer, byteOffset, byteLength), offset);
      offset += byteLength;
    }
  return bytes;
}

const cornersOfLeaves = (leaves) => leaves.reduce((sum, {data}) => sum + data[0].length / 3, 0);

/** Stones and series of groves as far as the file has room, those put by hand first. */
function filledLeaves(filled, groundAt, {corners, nodes}) {
  const leaves = [];
  let left = corners;
  const inOrder = [...filled].sort((a, b) => b.isByHand - a.isByHand);
  for (const record of inOrder) {
    if (left <= 0 || leaves.length >= nodes) break;
    const own = placedLeaves([record], groundAt);
    left -= cornersOfLeaves(own);
    if (left >= 0) leaves.push(...own);
  }
  return leaves;
}

/**
 * @param {Record<string, object[]>} lists of `packageLists`, and `filled` of `growPackedPlants`
 * @param {GlbGround} groundAt the exported ground
 * @returns {{bytes: ?Uint8Array, placed: number, bridges: number, filled: number, filledLost: number}} placed: with the
 *   filled ones; filledLost: those that the file had no room for; no bytes: there is nothing to build
 */
function objectsForUnity({placed, roads, filled}, groundAt) {
  const leaves = placedLeaves(placed, groundAt);
  const decks = bridgeLeaves(roads, groundAt);
  const room = {
    corners: MOST_OBJECT_CORNERS - cornersOfLeaves(leaves) - cornersOfLeaves(decks),
    nodes: MOST_OBJECT_LEAVES - leaves.length - decks.length,
  };
  if (room.corners < 0 || room.nodes < 0)
    throw new Error(
      'размещённые объекты не помещаются в objects.glb. Экспортируйте мир по частям.',
    );
  const inGroves = filledLeaves(filled, groundAt, room);
  const all = [...leaves, ...inGroves];
  const groups = [
    {name: 'placed', leaves: all},
    {name: 'road_bridges', leaves: decks},
  ];
  const bytes = all.length + decks.length ? encodeObjectsGlb(groups) : null;
  return {
    ...{bytes, placed: all.length, bridges: decks.length},
    ...{filled: inGroves.length, filledLost: filled.length - inGroves.length},
  };
}

/* ---------- world.json ---------- */

/** The strip of ground below a bridge, in cells. */
function bridgeOutline({pts, width}) {
  const half = (width / 2 + BRIDGE_SIDE_M) / mppNow();
  const line = pts.filter((p, k) => !k || p[0] !== pts[k - 1][0] || p[1] !== pts[k - 1][1]);
  if (line.length < 2) return [];
  const side = (sign) =>
    line.map(([x, y], k) => {
      const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const reach = (sign * half) / (Math.hypot(dx, dy) || 1);
      return [x - dy * reach, y + dx * reach];
    });
  return [...side(1), ...side(-1).reverse()];
}

/**
 * `objects` of world.json. It is there even when there is nothing, so that the importer takes no older file for the new one.
 * @param {(x: number, y: number) => object} toPoint a place in cells → a point of world.json
 */
function objectsBlock({placed, roads, filled}, {bytes, placed: count, bridges}, toPoint) {
  const outlines = [
    ...[...placed, ...filled].map(placedOutline),
    ...roadBridges(roads).map(bridgeOutline),
  ];
  return {
    version: 1,
    file: bytes ? OBJECTS_FILE : null,
    ...{placed: count, bridges},
    footprints: outlines
      .filter((outline) => outline.length > 2)
      .map((outline) => ({polygon: outline.map(([x, y]) => toPoint(x, y))})),
  };
}
