/* ================= Export: placed objects and road bridges of the GLB ================= */
// The 3D view draws these things on the ground that it shows; the model stands on its own coarser grid, so they are built
// anew with the heights of that grid. The 3D view need not have been opened.

/** @typedef {(x: number, y: number) => number} GlbGround height of the model at a place in cells */

/** What a sketch holds as a geometry in metres from the middle of the map. */
function geometryOfSketch(sketch) {
  if (!sketch.count) return null;
  const {BufferGeometry, Float32BufferAttribute} = window.THREE;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(sketch.position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(sketch.normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(sketch.colour, 3));
  return geometry;
}
const overSea = (groundAt) => (x, y) => Math.max(groundAt(x, y), seaLevel());

/**
 * One object with its cuts, lean and foundation, in metres from the middle of the map.
 * @param {PlacedObject} record @param {GlbGround} groundAt
 * @returns {{sketch: BuildSketch, origin: number[]}} `origin`: the middle of the object at the height of its base
 */
function sketchOfPlaced(record, groundAt) {
  const base = supportUnder(record, groundAt) + liftOfPlaced(record);
  const grounds = contactPlaces(record).map(([x, y]) => groundAt(x, y));
  const deepest = base - shapeOfPlaced(record).foundation * record.scale - 0.5;
  const standing = {
    ...{base, scale: record.scale, details: false},
    floor: contactOf(record).hasFoundation ? Math.max(Math.min(...grounds) - 0.5, deepest) : base,
  };
  // a leaning object turns round its own middle, so it is put together apart from the others
  const sketch = new BuildSketch([0, 0]);
  const place = metresOfObject(record);
  for (const body of solidStateOf(record, 'map').bodies)
    addBody(sketch, bodyInPlace(body, record, place), standing);
  const tilt = leanOf(record, groundAt);
  const [east, south] = [record.x, record.y].map(fromMapPx);
  if (tilt.some(Boolean)) leanSketch(sketch, tilt, [east, base, south]);
  return {sketch, origin: [east, base, south]};
}

/**
 * Makes objects one after another, each in its own style, without the 3D view.
 * @param {PlacedObject[]} records of the export lists: copies, when something is corrected
 * @param {(record: PlacedObject) => void} work
 */
function forEachPlacedInModel(records, work) {
  withModelLook(() =>
    withStandIns(records, () => {
      for (const record of records) withStyle(styleFor('placed', record), () => work(record));
    }),
  );
}

/** All objects as one geometry. @param {PlacedObject[]} records @param {GlbGround} groundAt */
function placedGeometry(records, groundAt) {
  const all = new BuildSketch([0, 0]);
  forEachPlacedInModel(records, (record) => {
    const {sketch} = sketchOfPlaced(record, overSea(groundAt));
    for (const field of ['position', 'normal', 'colour'])
      for (const value of sketch[field]) all[field].push(value);
  });
  return geometryOfSketch(all);
}

const roadBridges = (roads) =>
  roads.flatMap(({spans = [], width}) =>
    spans.filter(({kind}) => kind === 'bridge').map((span) => ({...span, width})),
  );
/** @param {object[]} bridges of `roadBridges` @param {GlbGround} groundAt @returns {BuildSketch} */
function sketchOfBridges(bridges, groundAt) {
  const sketch = new BuildSketch([0, 0]);
  const at = overSea(groundAt);
  withModelLook(() => addBridges(sketch, bridges, (x, z) => at(toMapPx(x), toMapPx(z))));
  return sketch;
}
/** All bridges as one geometry. @param {RoadRecord[]} roads @param {GlbGround} groundAt */
const roadBridgeGeometry = (roads, groundAt) =>
  geometryOfSketch(sketchOfBridges(roadBridges(roads), groundAt));

/** What the model carries besides the ground, water and settlements. @returns {string[]} keys of `GLB_PART_TEXTS` */
const glbPartNames = ({placed, roads}) =>
  [
    placed.length && 'placed',
    roadBridges(roads).length && 'road_bridges',
    active.caves.length && 'passages',
  ].filter(Boolean);
