/* ================= Structures and labels ================= */
const lin = (THREE, hx) => new THREE.Color(hx).convertSRGBToLinear();
// ---- world objects in 3D: rings and arches, floating islands, oases (true scale, standing on the terrain) ----
function ringMesh(THREE, p, upm) {
  const d = (p.d || 900) * upm,
    R = d / 2,
    tube = Math.max(0.04, ((p.t || 40) * upm) / 2),
    A = (clamp(p.arc || 360, 30, 360) * Math.PI) / 180;
  const seg = Math.max(18, Math.round((120 * A) / (Math.PI * 2)));
  const metal = new THREE.MeshStandardMaterial({
    color: lin(THREE, 0x6a6058),
    metalness: 0.5,
    roughness: 0.6,
    flatShading: true,
  });
  const arc = new THREE.Group();
  arc.rotation.z = Math.PI / 2 - A / 2; // keep the intact part centred on the top
  const body = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 6, seg, A), metal);
  body.castShadow = true;
  body.receiveShadow = true;
  arc.add(body);
  // ribs every few degrees give the segmented-truss look of the concept art
  const nr = Math.max(6, Math.round(seg / 4)),
    rib = new THREE.InstancedMesh(
      new THREE.BoxGeometry(tube * 2.7, tube * 0.45, tube * 2.7),
      metal,
      nr + 1,
    );
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  for (let k = 0; k <= nr; k++) {
    const a = (A * k) / nr;
    e.set(0, 0, a);
    q.setFromEuler(e);
    m4.compose(
      new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    rib.setMatrixAt(k, m4);
  }
  rib.castShadow = true;
  arc.add(rib);
  // a thin glowing vein along the inner face: the old technology is still alive
  arc.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(R - tube * 0.9, tube * 0.2, 4, seg, A),
      new THREE.MeshStandardMaterial({
        color: lin(THREE, 0x08303a),
        emissive: lin(THREE, 0x40d4ff),
        emissiveIntensity: 2.2,
        toneMapped: false,
      }),
    ),
  );
  const g = new THREE.Group();
  g.add(arc);
  g.rotation.order = 'YXZ';
  g.rotation.set(((p.tilt || 0) * Math.PI) / 180, Math.PI / 2 - ((p.az || 0) * Math.PI) / 180, 0);
  return {
    g,
    lowest: R * Math.cos(A / 2),
    height: R * (1 - Math.cos(A / 2)) + tube,
    sink: ((p.bury || 0) / 100) * d,
  };
}
function skyIsleMesh(THREE, p, upm, seed) {
  const d = (p.d || 240) * upm,
    r = d / 2,
    rnd = seeded(seed),
    g = new THREE.Group();
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3],
    tt = d * 0.06,
    depth = d * 0.9;
  const cone = new THREE.ConeGeometry(r, depth, 22, 7);
  const pos = cone.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i),
      a = Math.atan2(z, x),
      t = 0.5 - y / depth;
    const k =
      1 +
      0.16 * Math.sin(3 * a + ph[0]) +
      0.1 * Math.sin(5 * a + ph[1] + t * 4) +
      0.08 * Math.sin(9 * a + ph[2] - t * 7);
    pos.setXYZ(i, x * k, y + Math.sin(7 * a + t * 9) * depth * 0.025 * t, z * k);
  }
  cone.computeVertexNormals();
  const rock = new THREE.Mesh(
    cone,
    new THREE.MeshStandardMaterial({
      color: lin(THREE, 0x8a6a52),
      roughness: 0.95,
      flatShading: true,
    }),
  );
  rock.rotation.x = Math.PI;
  rock.position.y = -tt - depth / 2;
  rock.castShadow = true;
  g.add(rock);
  const topMat = new THREE.MeshStandardMaterial({
    color: lin(THREE, p.top === 'forest' ? 0x4f7a34 : 0x7a8450),
    roughness: 1,
  });
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 0.97, tt, 24), topMat);
  soil.position.y = -tt / 2;
  soil.castShadow = true;
  soil.receiveShadow = true;
  g.add(soil);
  const stone = new THREE.MeshStandardMaterial({color: lin(THREE, 0xcab79a), roughness: 0.9}),
    leaf = new THREE.MeshStandardMaterial({
      color: lin(THREE, 0x2f5a2a),
      roughness: 1,
      flatShading: true,
    });
  const spot = (rad) => {
    const a = rnd() * Math.PI * 2,
      rr = Math.sqrt(rnd()) * rad;
    return [Math.cos(a) * rr, Math.sin(a) * rr];
  };
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (p.top === 'forest')
    for (let k = 0; k < 16; k++) {
      const [x, z] = spot(r * 0.82),
        h = d * (0.08 + rnd() * 0.07);
      add(new THREE.ConeGeometry(h * 0.32, h, 6), leaf, x, h / 2, z);
    }
  else if (p.top === 'castle') {
    add(new THREE.BoxGeometry(d * 0.2, d * 0.24, d * 0.2), stone, 0, d * 0.12, 0);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + 0.6;
      add(
        new THREE.CylinderGeometry(d * 0.04, d * 0.045, d * 0.2, 8),
        stone,
        Math.cos(a) * r * 0.45,
        d * 0.1,
        Math.sin(a) * r * 0.45,
      );
    }
  } else if (p.top === 'city')
    for (let k = 0; k < 18; k++) {
      const [x, z] = spot(r * 0.78),
        w = d * (0.05 + rnd() * 0.05),
        h = d * (0.04 + rnd() * 0.12);
      add(new THREE.BoxGeometry(w, h, w), stone, x, h / 2, z);
    }
  else
    for (let k = 0; k < 9; k++) {
      const [x, z] = spot(r * 0.7),
        h = d * (0.03 + rnd() * 0.1);
      add(new THREE.BoxGeometry(d * 0.03, h, d * 0.03), stone, x, h / 2, z);
    }
  // the energy core under the tip
  add(
    new THREE.OctahedronGeometry(d * 0.045),
    new THREE.MeshStandardMaterial({
      color: lin(THREE, 0x08303a),
      emissive: lin(THREE, 0x33ccff),
      emissiveIntensity: 1.6,
      toneMapped: false,
    }),
    0,
    -tt - depth - d * 0.06,
    0,
  );
  if (p.fall) {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 128;
    const x2 = c.getContext('2d');
    const gr = x2.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(235,248,255,0.95)');
    gr.addColorStop(0.55, 'rgba(210,235,250,0.55)');
    gr.addColorStop(1, 'rgba(210,235,250,0)');
    x2.fillStyle = gr;
    x2.fillRect(0, 0, 8, 128);
    const len = Math.max(d * 1.2, (p.alt || 300) * upm * 0.8),
      tex = new THREE.CanvasTexture(c);
    const fall = new THREE.Mesh(
      new THREE.PlaneGeometry(d * 0.08, len),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    fall.position.set(0, -len / 2 - tt * 0.5, r * 0.99);
    const pivot = new THREE.Group();
    pivot.rotation.y = rnd() * Math.PI * 2;
    pivot.add(fall);
    g.add(pivot);
  }
  return {g, height: d * 0.25};
}
function oasisMesh(THREE, p, upm) {
  const d = (p.d || 300) * upm,
    g = new THREE.Group();
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(d * 0.22, 28),
    new THREE.MeshStandardMaterial({color: lin(THREE, 0x1d7f9e), roughness: 0.15, metalness: 0.1}),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.4 * upm;
  g.add(pool);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(d * 0.22, d * 0.5, 28),
    new THREE.MeshStandardMaterial({
      color: lin(THREE, 0x4f7a34),
      roughness: 1,
      transparent: true,
      opacity: 0.85,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.3 * upm;
  g.add(ring);
  return {g, height: 25 * upm};
}
function placePois3D() {
  if (!T3 || !built) return;
  const THREE = T3.THREE;
  plantsChanged3D();
  T3.plainGrounds = (T3.plainGrounds || 0) + 1;
  disposeGroup(T3.poiGroup);
  disposeGroup(T3.structGroup);
  T3.poiGroup.visible = v3.labels;
  const {upm} = built;
  T3.anchors = [];
  cutRoads3D();
  cutTowns3D();
  // chunks bring the blocks one after the other; without them nothing else would
  settleTowns3D(CHUNKS.root ? TOWN_SLICE_MS : Infinity);
  const isShown = recordSight('scene');
  for (const p of pois) {
    if (!isShown('pois', p)) continue;
    const x = (p.x / N - 0.5) * 1000,
      z = (p.y / N - 0.5) * 1000,
      y = anchorHeight(p);
    const anchor = {p, y, objects: []};
    T3.anchors.push(anchor);
    let labelY = y + 16,
      pinned = true;
    if (STRUCT.has(p.type)) {
      const o = ringMesh(THREE, p, upm);
      o.g.position.set(x, y - o.lowest - o.sink, z);
      T3.structGroup.add(o.g);
      anchor.objects.push(o.g);
      labelY = y + o.height - o.sink + 6;
      pinned = false;
    } else if (p.type === 'skyisle') {
      const o = skyIsleMesh(THREE, p, upm, Math.round(p.x * 131 + p.y * 977) + 7);
      const yy = y + (p.alt || 300) * upm * vExag();
      o.g.position.set(x, yy, z);
      T3.structGroup.add(o.g);
      anchor.objects.push(o.g);
      labelY = yy + o.height + 4;
      pinned = false;
    } else if (p.type === 'oasis') {
      const o = oasisMesh(THREE, p, upm);
      o.g.position.set(x, y, z);
      T3.structGroup.add(o.g);
      anchor.objects.push(o.g);
    }
    if (built.window && (x < built.left || x > built.right || z < built.north || z > built.south))
      continue;
    anchor.objects.push(...addPoiLabel3D(anchor, {x, z, labelY, pinned}));
  }
  syncPlaced3D();
  settlePlaced3D();
  fadeObjects3D();
  clipOverlay3D(T3.structGroup);
  clipOverlay3D(T3.poiGroup);
  hazeObjects3D(T3.structGroup);
  followMarks3D();
  need3D = true;
}
const anchorHeight = (p) =>
  (Math.max(surfaceAt(p.x, p.y), seaLevel()) - built.baseH) * built.upm * vExag();

// Which shapes of the ground lie under a box of map pixels: changes when one of them does.
function groundStamp(x0, y0, x1, y1) {
  if (!CHUNKS.root) return 'raw';
  const scale = (SURF.G - 1) / N,
    serials = [];
  for (const chunk of CHUNKS.shown) {
    if (chunk.x > x1 * scale || chunkRight(chunk) < x0 * scale) continue;
    if (chunk.y > y1 * scale || chunkBottom(chunk) < y0 * scale) continue;
    serials.push(chunk.serial);
  }
  return serials.join();
}

const DETAILED_HOUSES = 1800; // more of them stay without windows and doors
const TOWN_SLICE_MS = 5; // of building per frame

/** What all buildings and roads depend on besides the ground and themselves. */
const builtKey = () =>
  [
    hasRichLook3D(),
    // colours are part of the mesh, and a style that is being edited keeps its name
    JSON.stringify([STYLE.id === 'natural', STYLE.palette.road, STYLE.buildings]),
    meta.km,
    N,
    built.upm,
    !!built.window,
    CHUNKS.root ? '' : T3.plainGrounds, // the plain ground does not tell when it changes
    groundTiles?.wave.uuid, // other ones after a reset of the graphics card
  ].join();

/** The stretch and the base of heights: with them everything built has to move. */
const standStamp = () => ` ${vExag()} ${built.baseH}`;

/** Cuts the towns into blocks. Those of unchanged towns stay as they are. */
function cutTowns3D() {
  const common = builtKey(),
    kept = new Map((T3.towns || []).map((item) => [item.key, []]));
  for (const item of T3.towns || []) kept.get(item.key).push(item);
  T3.towns = [];
  for (const town of shownRecords('towns', 'scene')) {
    const {x, y, buildings, streets, walls} = town,
      key = common + JSON.stringify([x, y, buildings, streets, walls]),
      blocks = kept.get(key) || townBlocks(town).map((block) => ({...block, key, mesh: null}));
    kept.delete(key);
    T3.towns.push(...blocks);
  }
  for (const blocks of kept.values()) for (const block of blocks) dropBlock(block);
}

function dropBlock(block) {
  if (!block.mesh) return;
  T3.townGroup.remove(block.mesh);
  block.mesh.geometry.dispose();
  block.mesh = null;
}

/**
 * Sets blocks of towns on the ground that has changed under them, the nearest first.
 * @returns {boolean} whether all of them stand on it
 */
function settleTowns3D(slice) {
  const until = performance.now() + slice,
    hasDetails = towns.reduce((sum, town) => sum + town.buildings.length, 0) <= DETAILED_HOUSES,
    stand = standStamp();
  const {x, z} = T3.camera.position,
    [px, py] = [x, z].map((v) => (v / 1000 + 0.5) * N),
    // the block that the camera is in comes before all others: somebody may stand on its bridge
    away = ({box: [x0, y0, x1, y1]}) =>
      Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1));
  const moved = T3.towns.filter((block) => {
    block.wants = groundStamp(...block.box) + stand;
    return block.wants !== block.stamp;
  });
  moved.sort((a, b) => away(a) - away(b));
  for (const block of moved) {
    const mesh = blockMesh3D(block, hasDetails);
    dropBlock(block); // not before the new one is there
    Object.assign(block, {mesh, stamp: block.wants});
    if (mesh) {
      T3.townGroup.add(mesh);
      clipOverlay3D(mesh);
      hazeObjects3D(mesh);
    }
    need3D = true;
    if (performance.now() > until) return block === moved.at(-1);
  }
  return true;
}

/** Puts everything that stands on the ground on its new shape. Returns whether all of it does. */
function settleObjects3D() {
  if (isXrayStale()) drawCaves3D();
  settleRoad3D();
  if (T3.groundSerial === CHUNKS.serial) return settlePlaced3D();
  syncPlaced3D();
  if (!settlePlaced3D()) return false;
  if (!settleTowns3D(TOWN_SLICE_MS) || !settleBores3D()) return false; // one tunnel per frame
  for (const anchor of T3.anchors) {
    const y = anchorHeight(anchor.p);
    if (y === anchor.y) continue;
    for (const object of anchor.objects) object.position.y += y - anchor.y;
    anchor.y = y;
  }
  settleFalls3D();
  settleGridLabels3D();
  T3.groundSerial = CHUNKS.serial;
  updateScale3D();
  need3D = true;
  return true;
}

function settleFalls3D() {
  if (!T3.falls) return;
  const falling = recordsLeftIn('rivers', 'scene').filter((river) => river.falls?.length),
    stamp = falling.map((river) => groundStamp(...riverBox(river).flat())).join(';');
  if (T3.falls.stamp === stamp) return;
  T3.falls.stamp = stamp;
  T3.falls.mesh.geometry.dispose();
  T3.falls.mesh.geometry =
    waterGeometry(T3.THREE, fallsGround(), falling) || new T3.THREE.BufferGeometry();
}

/** @returns {THREE.Object3D[]} what was added */
function addPoiLabel3D(anchor, {x, z, labelY, pinned}) {
  const {p, y} = anchor;
  const {THREE} = T3;
  let pin = null;
  if (pinned) {
    pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 16, 6),
      new THREE.MeshBasicMaterial({color: '#24313a', toneMapped: false}),
    );
    pin.position.set(x, y + 8, z);
    T3.poiGroup.add(pin);
  }
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const fs = 44;
  g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const w = Math.ceil(g.measureText(p.name).width) + 36;
  c.width = w;
  c.height = fs + 16;
  g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.fillStyle = 'rgba(18,29,38,.84)';
  const rr = 12;
  g.beginPath();
  g.moveTo(rr, 0);
  g.lineTo(w - rr, 0);
  g.quadraticCurveTo(w, 0, w, rr);
  g.lineTo(w, c.height - rr);
  g.quadraticCurveTo(w, c.height, w - rr, c.height);
  g.lineTo(rr, c.height);
  g.quadraticCurveTo(0, c.height, 0, c.height - rr);
  g.lineTo(0, rr);
  g.quadraticCurveTo(0, 0, rr, 0);
  g.fill();
  g.fillStyle = '#fff4db';
  g.textBaseline = 'middle';
  g.fillText(p.name, 18, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  // labels keep the same size on screen at any distance: layoutPlaceNames3D() sets it
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      depthTest: true,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
      sizeAttenuation: false,
    }),
  );
  sprite.center.set(0.5, 0);
  sprite.position.set(x, labelY, z);
  sprite.renderOrder = 10;
  const tier = POI_TIER[p.type] || 3;
  // among equals the name of a sea or a region gives way to a settlement
  const rank = p.type === 'label' ? tier + 0.5 : tier;
  sprite.userData = {tier, rank, pin, aspect: c.width / c.height, anchor, rise: labelY - y};
  T3.poiGroup.add(sprite);
  return pin ? [pin, sprite] : [sprite];
}
