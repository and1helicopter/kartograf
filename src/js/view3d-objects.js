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
  disposeGroup(T3.poiGroup);
  disposeGroup(T3.structGroup);
  T3.poiGroup.visible = v3.labels;
  const {baseH, upm} = built;
  const tm = showStruct ? townMeshes(THREE) : null;
  if (tm) T3.structGroup.add(tm);
  for (const p of pois) {
    if (!showStruct && isStructPoi(p)) continue;
    const h = meshHeight(built.hg, built.G, p.x, p.y);
    const x = (p.x / N - 0.5) * 1000,
      z = (p.y / N - 0.5) * 1000,
      y = (Math.max(h, 0) - baseH) * upm * vExag();
    let labelY = y + 16,
      pinned = true;
    if (STRUCT.has(p.type)) {
      const o = ringMesh(THREE, p, upm);
      o.g.position.set(x, y - o.lowest - o.sink, z);
      T3.structGroup.add(o.g);
      labelY = y + o.height - o.sink + 6;
      pinned = false;
    } else if (p.type === 'skyisle') {
      const o = skyIsleMesh(THREE, p, upm, Math.round(p.x * 131 + p.y * 977) + 7);
      const yy = y + (p.alt || 300) * upm * vExag();
      o.g.position.set(x, yy, z);
      T3.structGroup.add(o.g);
      labelY = yy + o.height + 4;
      pinned = false;
    } else if (p.type === 'oasis') {
      const o = oasisMesh(THREE, p, upm);
      o.g.position.set(x, y, z);
      T3.structGroup.add(o.g);
    }
    if (built.window && (x < built.left || x > built.right || z < built.north || z > built.south))
      continue;
    addPoiLabel3D(p, {x, y, z, labelY, pinned});
  }
  clipOverlay3D(T3.structGroup);
  clipOverlay3D(T3.poiGroup);
  need3D = true;
}
function addPoiLabel3D(p, {x, y, z, labelY, pinned}) {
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
  c.height = fs + 26;
  g.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.fillStyle = 'rgba(18,29,38,.84)';
  const rr = 14;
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
  // labels keep the same size on screen at any distance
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
  const s = 0.023 / c.height;
  sprite.center.set(0.5, 0);
  sprite.scale.set(c.width * s, c.height * s, 1);
  sprite.position.set(x, labelY, z);
  sprite.renderOrder = 10;
  sprite.userData = {tier: POI_TIER[p.type] || 3, pin};
  T3.poiGroup.add(sprite);
}
