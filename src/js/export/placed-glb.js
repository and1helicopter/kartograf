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

/** @param {BuildSketch} sketch @param {PlacedObject} record @param {GlbGround} groundAt */
function addPlacedToModel(sketch, record, groundAt) {
  const base = supportUnder(record, groundAt) + liftOfPlaced(record);
  const grounds = contactPlaces(record).map(([x, y]) => groundAt(x, y));
  const deepest = base - shapeOfPlaced(record).foundation * record.scale - 0.5;
  const standing = {
    ...{base, scale: record.scale, details: false},
    floor: contactOf(record).hasFoundation ? Math.max(Math.min(...grounds) - 0.5, deepest) : base,
  };
  // a leaning object turns round its own middle, so it is put together apart from the others
  const own = new BuildSketch([0, 0]);
  const place = metresOfObject(record);
  for (const body of solidStateOf(record, 'map').bodies)
    addBody(own, bodyInPlace(body, record, place), standing);
  const tilt = leanOf(record, groundAt);
  const [east, south] = [record.x, record.y].map(fromMapPx);
  if (tilt.some(Boolean)) leanSketch(own, tilt, [east, base, south]);
  for (const field of ['position', 'normal', 'colour'])
    for (const value of own[field]) sketch[field].push(value);
}

/** @param {PlacedObject[]} records of the export lists: copies, when something is corrected @param {GlbGround} groundAt */
function placedGeometry(records, groundAt) {
  const sketch = new BuildSketch([0, 0]);
  const addOne = (record) => addPlacedToModel(sketch, record, overSea(groundAt));
  withModelLook(() =>
    withStandIns(records, () => {
      for (const record of records) withStyle(styleFor('placed', record), () => addOne(record));
    }),
  );
  return geometryOfSketch(sketch);
}

const roadBridges = (roads) =>
  roads.flatMap(({spans = [], width}) =>
    spans.filter(({kind}) => kind === 'bridge').map((span) => ({...span, width})),
  );
/** @param {RoadRecord[]} roads @param {GlbGround} groundAt */
function roadBridgeGeometry(roads, groundAt) {
  const sketch = new BuildSketch([0, 0]);
  const at = overSea(groundAt);
  withModelLook(() => addBridges(sketch, roadBridges(roads), (x, z) => at(toMapPx(x), toMapPx(z))));
  return geometryOfSketch(sketch);
}

/** What the model carries besides the ground, water and settlements. @returns {string[]} keys of `GLB_PART_TEXTS` */
const glbPartNames = ({placed, roads}) =>
  [
    placed.length && 'placed',
    roadBridges(roads).length && 'road_bridges',
    active.caves.length && 'passages',
  ].filter(Boolean);
