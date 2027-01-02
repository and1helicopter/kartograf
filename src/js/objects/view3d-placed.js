/* ================= Placed objects in the 3D view: meshes on the displayed ground, foundations and contact shadows ================= */
// Each object is one mesh in the skin of the towns. It is made anew when the object, the look or the ground under it has
// changed, for a few milliseconds of a frame; until then the old mesh goes along with the object.

const PLACED_SLICE_MS = 6;
const SHADOW_SOFT_M = 1.3; // width of the soft rim of a contact shadow
const SHADOW_LIFT_M = 0.06;

/** @returns {{group: object, items: Map<PlacedObject, object>}} it belongs to one 3D view */
function placedScene() {
  if (!T3.placed) {
    const group = new T3.THREE.Group();
    T3.scene.add(group);
    T3.placed = {group, items: new Map()};
  }
  return T3.placed;
}

/* ---------- one object ---------- */

/** From metres of an object to metres from the middle of the map. */
function metresOfObject(record) {
  const toCells = cellsOfObject(record);
  return (point) => toCells(point).map(fromMapPx);
}
/** An upright body in the place of an object, with its outside on the right. */
function bodyInPlace(body, record, place) {
  const put = (ring) => ring.map(place);
  const {roof} = body;
  const roofRing = roof && put(roof.ring);
  return {
    ...body,
    ring: outwards(put(body.ring)),
    holes: (body.holes || []).map((ring) => outwards(put(ring))),
    roof: roof && {
      ...roof,
      rise: roof.rise * record.scale,
      // the first side stays the one along the ridge
      ring: record.isMirrored ? [1, 0, 3, 2].map((k) => roofRing[k]) : roofRing,
    },
  };
}

/** A flat face with holes, seen from above or from below. */
function addLid(sketch, {ring, holes}, height, look, isDown = false) {
  const {THREE} = window; // the GLB is built without the 3D view
  const flat = (points) => points.map(([x, z]) => new THREE.Vector2(x, z));
  const points = [...ring, ...holes.flat()];
  for (const face of THREE.ShapeUtils.triangulateShape(flat(ring), holes.map(flat))) {
    const [a, b, c] = face.map((k) => points[k]);
    const isUp = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    const corners = isUp === isDown ? [a, c, b] : [a, b, c];
    sketch.triangle(corners.map(([x, z]) => [x, height, z]), corners, look); // prettier-ignore
  }
}

/** A stone: the ring grows narrower to the top. */
function addRock(sketch, {ring}, low, high, look) {
  const middle = [0, 1].map((axis) => ring.reduce((sum, p) => sum + p[axis], 0) / ring.length);
  const levels = [
    [low, 1.04],
    [lerp(low, high, 0.4), 1],
    [lerp(low, high, 0.78), 0.74],
    [high, 0.36],
  ].map(([height, share], level) =>
    ring.map((point, k) => {
      const own = share * (1 + 0.07 * Math.sin(k * 2.3 + level * 1.9));
      const [x, z] = point.map((v, axis) => lerp(middle[axis], v, own));
      return [x, height + (level === 3 ? 0.1 * (high - low) * Math.sin(k * 1.7) : 0), z];
    }),
  );
  const at = (corners) => corners.map(([x, y, z]) => [x + z, y]);
  for (let level = 1; level < levels.length; level++)
    levels[level].forEach((d, k) => {
      const next = (k + 1) % ring.length;
      const corners = [levels[level - 1][k], levels[level - 1][next], levels[level][next], d];
      sketch.quad(corners, at(corners), look);
    });
  const peak = [middle[0], high + 0.06 * (high - low), middle[1]];
  levels[3].forEach((a, k) => {
    const corners = [a, levels[3][(k + 1) % ring.length], peak];
    sketch.triangle(corners, at(corners), look);
  });
}

const BODY_LOOKS = {
  stone: () => ({
    colour: builtRgb(STONES[0], STYLE.buildings.walls, 'palette.rock'),
    kind: SKIN.masonry,
  }),
  plaster: () => ({colour: builtRgb(PLASTERS[0], STYLE.buildings.walls), kind: SKIN.plaster}),
  wood: () => ({colour: builtRgb('#8a6a48', STYLE.buildings.walls), kind: SKIN.boards}),
};
function lookOfBody({look, colour}) {
  const own = BODY_LOOKS[look]();
  return colour ? {...own, colour: linearRgb(colour)} : own;
}

/**
 * @param {BuildSketch} sketch @param {ObjectBody} body in its place
 * @param {{base: number, scale: number, floor: number, details: boolean}} standing `floor`: how deep a foundation goes
 */
function addBody(sketch, body, {base, scale, floor, details}) {
  const {ring, holes, isFoundation, isRock, roof, storeys} = body;
  const look = lookOfBody(body);
  const high = base + body.high * scale;
  const low = isFoundation ? Math.min(floor, base + body.low * scale) : base + body.low * scale;
  const first = sketch.count;
  if (isRock) addRock(sketch, body, low, high, look);
  else {
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bays = storeys && details ? Math.min(8, Math.floor(length / 2.7)) : 0;
      sketch.wall(a, b, low, high, {...look, bay: bays ? length / bays : 0});
      if (bays && !k && !body.isPiece) addDoor(sketch, a, b, low, false);
    });
    for (const hole of holes)
      hole.forEach((a, k) => sketch.wall(hole[(k + 1) % hole.length], a, low, high, look));
    if (roof)
      addPitchedRoof(sketch, roof.ring, {
        ...{eaves: high, rise: roof.rise, wall: look, dice: 0.5, details},
        building: {roof: roof.kind, kind: 'house'},
      });
    else addLid(sketch, body, high, look);
    if (!isFoundation && body.low > 0) addLid(sketch, body, low, look, true);
  }
  sketch.solids.push({first, last: sketch.count, ring, eaves: high});
}

/** Leans everything added so far with the slope under the object. @param {number[]} tilt metres for each metre */
function leanSketch(sketch, [east, south], [x, y, z]) {
  const {Vector3, Quaternion} = window.THREE;
  const turn = new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0),
    new Vector3(-east, 1, -south).normalize(),
  );
  const v = new Vector3();
  for (const [list, from] of [
    [sketch.position, [x, y, z]],
    [sketch.normal, [0, 0, 0]],
  ])
    for (let k = 0; k < list.length; k += 3) {
      v.set(list[k] - from[0], list[k + 1] - from[1], list[k + 2] - from[2]).applyQuaternion(turn);
      [list[k], list[k + 1], list[k + 2]] = [v.x + from[0], v.y + from[1], v.z + from[2]];
    }
}

/** The mesh of an object where it stands now, with its shadow. */
function placedMesh3D(record, hasDetails) {
  const middle = [record.x, record.y].map(fromMapPx);
  const sketch = new BuildSketch(middle);
  const base = shownBaseOf(record);
  const contact = contactOf(record);
  const grounds = contactPlaces(record).map(([x, y]) => shownGroundAt(x, y));
  const standing = {
    ...{base, scale: record.scale, details: hasDetails},
    floor: contact.hasFoundation
      ? Math.max(
          Math.min(...grounds) - 0.5,
          base - shapeOfPlaced(record).foundation * record.scale * vExag() - 0.5,
        )
      : base,
  };
  const toMetres = metresOfObject(record);
  const place = (point) => toMetres(point).map((v, axis) => v - middle[axis]);
  for (const body of bodiesOfPlaced(record, 'scene'))
    addBody(sketch, bodyInPlace(body, record, place), standing);
  const tilt = leanOf(record, shownGroundAt);
  if (tilt.some(Boolean)) leanSketch(sketch, tilt, [0, base, 0]);
  const pieces = sketch.solids.splice(0);
  for (const {first, last, ring, eaves} of pieces) {
    const outline = ring.map((point) => point.map((v, axis) => v + middle[axis]));
    const {length} = sketch.solids;
    sketch.note(first, {outline, eaves});
    sketch.solids[length].last = last;
    limitSolid(sketch, sketch.solids[length]);
  }
  const mesh = sketch.mesh();
  if (!mesh) return null;
  mesh.userData.record = record;
  const shadow = contactShadow3D(record, base);
  if (shadow) mesh.add(shadow);
  return mesh;
}
/** `note` measures everything up to the end: here the bodies are noted after all of them are there. */
function limitSolid(sketch, solid) {
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = solid.first * 3; k < solid.last * 3; k++) {
    const axis = k % 3;
    const v = sketch.position[k] + [sketch.origin[0], 0, sketch.origin[1]][axis];
    bounds[axis] = Math.min(bounds[axis], v);
    bounds[axis + 3] = Math.max(bounds[axis + 3], v);
  }
  solid.bounds = bounds;
}

/* ---------- the contact shadow ---------- */

function shadowMaterial3D() {
  const {THREE} = T3;
  T3.placedShadow ||= new THREE.MeshBasicMaterial({
    ...{vertexColors: true, transparent: true, depthWrite: false, toneMapped: false},
    ...{polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2},
  });
  return T3.placedShadow;
}
/** A dark patch on the ground, paler when the object hangs over it. It is a child of the mesh, so it counts from there. */
function contactShadow3D(record, base) {
  const {THREE} = T3;
  const {upm} = built;
  const outline = placedOutline(record);
  const mpp = mppNow();
  const ground = shownGroundAt(record.x, record.y);
  const strength = 0.5 * clamp(1 - Math.max(0, base - ground - 1) / 12, 0.15, 1);
  const at = ([x, y]) => {
    const [east, south] = [x - record.x, y - record.y].map((v) => v * mpp * upm);
    return [east, (shownGroundAt(x, y) + SHADOW_LIFT_M) * upm, south];
  };
  const ringAt = (share, more) =>
    outline.map(([x, y]) => {
      const [dx, dy] = [x - record.x, y - record.y];
      const away = Math.hypot(dx, dy) || 1;
      const reach = share + more / mpp / away;
      return [record.x + dx * reach, record.y + dy * reach];
    });
  const rings = [
    {ring: ringAt(0.02, 0), alpha: strength},
    {ring: ringAt(0.55, 0), alpha: strength},
    {ring: ringAt(1, 0), alpha: strength},
    {ring: ringAt(1, SHADOW_SOFT_M), alpha: 0},
  ];
  const position = [];
  const colour = [];
  for (let level = 1; level < rings.length; level++)
    outline.forEach((_, k) => {
      const next = (k + 1) % outline.length;
      const [inner, outer] = [rings[level - 1], rings[level]];
      const quad = [
        [inner, k],
        [outer, k],
        [outer, next],
        [inner, next],
      ];
      for (const n of [0, 1, 2, 0, 2, 3]) {
        const [{ring, alpha}, index] = quad[n];
        position.push(...at(ring[index]));
        colour.push(0.02, 0.02, 0.03, alpha);
      }
    });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  const shadow = new THREE.Mesh(geometry, shadowMaterial3D());
  shadow.material.side = THREE.DoubleSide;
  shadow.renderOrder = 1;
  return shadow;
}

/* ---------- all of them ---------- */

function dropPlacedMesh(item) {
  if (!item.mesh) return;
  T3.placed.group.remove(item.mesh);
  item.mesh.traverse(({geometry}) => geometry?.dispose());
  item.mesh = null;
}
/** What the look of an object depends on besides the ground. */
const placedKey = (record, common) =>
  common +
  solidKeyOf(record, 'scene') +
  [record.scale, record.isMirrored, record.axis].join() +
  JSON.stringify(localLook('placed', record).values);
const placedStamp = (record) => {
  const places = placedOutline(record);
  const [xs, ys] = [0, 1].map((axis) => places.map((place) => place[axis]));
  const edge = 2 / mppNow() + 1;
  const box = [Math.min(...xs) - edge, Math.min(...ys) - edge, Math.max(...xs) + edge, Math.max(...ys) + edge]; // prettier-ignore
  const {x, y, turn, lift, base, isOnSurface} = record;
  return [x, y, turn, lift, base, isOnSurface].join() + groundStamp(...box) + standStamp();
};

/** What an object is known by; those of a grove by their cell. */
const itemId = ({id, zone, spot, x, y}) =>
  id || `${vegZones.indexOf(zone)} ${spot.added ? `${x},${y}` : plantKey(spot)}`;

/** Brings the meshes up to the records that are shown; those that are still to be made wait for their turn. */
function syncPlaced3D() {
  const {items} = placedScene();
  const shown = new Set([...shownRecords('placed', 'scene'), ...allFilled('scene')]);
  const common = builtKey();
  // an undo and a change of a grove put equal records in: their meshes stay
  const heirs = new Map(
    [...shown].filter((one) => !items.has(one)).map((one) => [itemId(one), one]),
  );
  for (const [record, item] of [...items])
    if (!shown.has(record)) {
      const heir = heirs.get(item.id);
      items.delete(record);
      heirs.delete(item.id);
      if (heir) items.set(heir, item);
      else dropPlacedMesh(item);
    }
  for (const record of shown) {
    if (!items.has(record)) items.set(record, {id: itemId(record), mesh: null, key: '', stamp: ''});
    const item = items.get(record);
    item.wantsKey = placedKey(record, common);
    item.wantsStamp = placedStamp(record);
    if (item.mesh) {
      item.mesh.userData.record = record;
      const at = [record.x, record.y].map((v) => fromMapPx(v) * built.upm);
      const [x, z] = [item.mesh.position.x, item.mesh.position.z];
      if (Math.abs(x - at[0]) + Math.abs(z - at[1]) > 1e-9) item.mesh.position.set(at[0], 0, at[1]);
    }
  }
  tonePlaced3D();
}
/** @returns {boolean} whether all of them stand on the present ground */
function settlePlaced3D(slice = PLACED_SLICE_MS) {
  if (!T3?.placed || !built) return true;
  const until = performance.now() + slice;
  const {items, group} = T3.placed;
  const hasDetails = items.size <= DETAILED_HOUSES;
  for (const [record, item] of items) {
    if (item.wantsKey === item.key && item.wantsStamp === item.stamp) continue;
    if (performance.now() > until) return false;
    const mesh = withStyle(styleFor('placed', record), () => placedMesh3D(record, hasDetails));
    dropPlacedMesh(item);
    Object.assign(item, {mesh, key: item.wantsKey, stamp: item.wantsStamp});
    if (!mesh) continue;
    group.add(mesh);
    tonePlacedMesh(mesh, record);
    clipOverlay3D(mesh);
    hazeObjects3D(mesh);
    need3D = true;
  }
  return true;
}
let isPlacedQueued = false;
/** Called after every change of placed objects and in every step of a drag. */
function followPlaced3D() {
  if (isPlacedQueued || !T3 || !built || !isSceneShown()) return;
  isPlacedQueued = true;
  requestAnimationFrame(() => {
    isPlacedQueued = false;
    if (!T3 || !built || !isSceneShown()) return;
    syncPlaced3D();
    need3D = true;
    if (!settlePlaced3D()) followPlaced3D();
  });
}
/** Other looks than the usual one: of a series in question and of what is pale beside it. */
function toneMaterial3D(tone) {
  const {THREE} = T3;
  T3.placedTones ||= {
    kin: new THREE.MeshLambertMaterial({vertexColors: true, emissive: '#5a2a86'}),
    pale: new THREE.MeshLambertMaterial({
      ...{vertexColors: true, transparent: true, opacity: 0.25, depthWrite: false},
    }),
  };
  return T3.placedTones[tone];
}
function tonePlacedMesh(mesh, record) {
  const isPale = layerSights.scene.dimmed.has(PLACED_LAYER);
  const tone = placedTone(record) || (isPale ? 'pale' : '');
  mesh.visible = tone !== 'gone';
  mesh.material = tone && tone !== 'gone' ? toneMaterial3D(tone) : sharedSkin3D(T3.THREE);
  for (const shadow of mesh.children) shadow.visible = tone !== 'pale';
  clipOverlay3D(mesh);
}
function tonePlaced3D() {
  for (const [record, {mesh}] of T3.placed.items) if (mesh) tonePlacedMesh(mesh, record);
}

/* ---------- the pointer ---------- */

/** The line of sight through a point of the window, in metres as the solids have it. */
function sightRay3D([clientX, clientY]) {
  const {left, top, width, height} = T3.renderer.domElement.getBoundingClientRect();
  const {origin, direction} = rayThrough3D({
    x: (2 * (clientX - left)) / width - 1,
    y: 1 - (2 * (clientY - top)) / height,
  }).ray;
  return {
    origin: origin.toArray().map((v) => v / built.upm),
    way: direction.toArray(),
  };
}
/** The nearest placed object on the line of sight that no hill covers. @returns {?PlacedObject} */
function placedUnder3D(at) {
  if (!isGroundReady3D() || !T3.placed?.items.size) return null;
  const ray = sightRay3D(at);
  const ground = terrainHit3D(...at);
  const land = ground
    ? worldPoint3D(...ground)
        .divideScalar(built.upm)
        .distanceTo(new T3.THREE.Vector3(...ray.origin))
    : Infinity;
  let found = null;
  let nearest = sceneReach.isThrough ? Infinity : land + 0.05;
  for (const [record, {mesh}] of T3.placed.items) {
    const {solids, bounds} = mesh?.userData || {};
    if (!solids || record.zone || rayToBox(ray, bounds) >= nearest) continue;
    for (const solid of solids) {
      if (rayToBox(ray, solid.bounds) >= nearest) continue;
      const away = rayToTriangles(ray, solid);
      if (away < nearest) [found, nearest] = [record, away];
    }
  }
  return found && isInReach([found.x, found.y]) ? found : null;
}
