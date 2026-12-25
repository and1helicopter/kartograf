/* ================= GLB export (terrain mesh + texture) ================= */
const GLB_TRIES = 3;

/** @param {number} [tries] how often to begin anew when the map changes in the meantime */
async function buildGLB(G, texSize, tries = GLB_TRIES) {
  const map = active,
    version = editVer;
  const hg = heightGrid(G);
  const W = meta.km * 1000;
  const step = W / (G - 1);
  const nv = G * G;
  const pos = new Float32Array(nv * 3),
    nor = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2);
  let minY = Infinity,
    maxY = -Infinity;
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      const i = y * G + x;
      const h = hg[i];
      pos[i * 3] = x * step - W / 2;
      pos[i * 3 + 1] = h;
      pos[i * 3 + 2] = y * step - W / 2;
      uv[i * 2] = x / (G - 1);
      uv[i * 2 + 1] = y / (G - 1);
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      const hl = hg[y * G + Math.max(0, x - 1)],
        hr = hg[y * G + Math.min(G - 1, x + 1)],
        hu = hg[Math.max(0, y - 1) * G + x],
        hd = hg[Math.min(G - 1, y + 1) * G + x];
      const nx = -(hr - hl) / (2 * step),
        nz = -(hd - hu) / (2 * step);
      const l = Math.hypot(nx, 1, nz);
      nor[i * 3] = nx / l;
      nor[i * 3 + 1] = 1 / l;
      nor[i * 3 + 2] = nz / l;
    }
  const idx = new Uint32Array((G - 1) * (G - 1) * 6);
  let o = 0;
  for (let y = 0; y < G - 1; y++)
    for (let x = 0; x < G - 1; x++) {
      const a = y * G + x,
        b = a + 1,
        c = a + G,
        d = c + 1;
      idx[o++] = a;
      idx[o++] = c;
      idx[o++] = b;
      idx[o++] = b;
      idx[o++] = c;
      idx[o++] = d;
    }
  const texCanvas = document.createElement('canvas');
  texCanvas.width = texCanvas.height = texSize;
  {
    const g = texCanvas.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(makeNaturalCanvas(true), 0, 0, texSize, texSize);
  }
  const png = new Uint8Array(
    await (await new Promise((res) => texCanvas.toBlob(res, 'image/png'))).arrayBuffer(),
  );
  const bores = bakeBores(hg, G),
    ground = await cutGround({pos, nor, uv, idx}, bores),
    vertices = ground.pos.length / 3;
  // cutting takes seconds: what is added below must belong to the same ground
  if (map !== active || version !== editVer) {
    if (map !== active || tries < 2)
      throw new Error('карта изменилась, пока собиралась 3D-модель. Повторите экспорт.');
    return buildGLB(G, texSize, tries - 1);
  }
  const parts = [ground.pos, ground.nor, ground.uv, ground.idx].map(
    (a) => new Uint8Array(a.buffer),
  );
  parts.push(png);
  const addCaves = prepareCaveMeshes(parts, bores);
  const addSurfaces = prepareSurfaceMeshes(parts, hg, G);
  const views = [];
  let off = 0;
  const pad4 = (n) => (n + 3) & ~3;
  for (const p of parts) {
    views.push({byteOffset: off, byteLength: p.length});
    off = pad4(off + p.length);
  }
  const bin = new Uint8Array(off);
  parts.forEach((p, k) => bin.set(p, views[k].byteOffset));
  const gltf = {
    asset: {version: '2.0', generator: 'Kartograf'},
    scene: 0,
    scenes: [{nodes: [0]}],
    nodes: [{mesh: 0, name: (meta.name || 'terrain').slice(0, 60)}],
    meshes: [
      {
        name: 'terrain',
        primitives: [
          {attributes: {POSITION: 0, NORMAL: 1, TEXCOORD_0: 2}, indices: 3, material: 0},
        ],
      },
    ],
    materials: [
      {
        name: 'map',
        pbrMetallicRoughness: {baseColorTexture: {index: 0}, metallicFactor: 0, roughnessFactor: 1},
      },
    ],
    textures: [{sampler: 0, source: 0}],
    samplers: [{magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071}],
    images: [{bufferView: 4, mimeType: 'image/png'}],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertices,
        type: 'VEC3',
        min: [-W / 2, minY, -W / 2],
        max: [W / 2, maxY, W / 2],
      },
      {bufferView: 1, componentType: 5126, count: vertices, type: 'VEC3'},
      {bufferView: 2, componentType: 5126, count: vertices, type: 'VEC2'},
      {bufferView: 3, componentType: 5125, count: ground.idx.length, type: 'SCALAR'},
    ],
    bufferViews: [
      {buffer: 0, ...views[0], target: 34962},
      {buffer: 0, ...views[1], target: 34962},
      {buffer: 0, ...views[2], target: 34962},
      {buffer: 0, ...views[3], target: 34963},
      {buffer: 0, ...views[4]},
    ],
    buffers: [{byteLength: bin.length}],
  };
  addCaves(gltf, views);
  addSurfaces(gltf, views);
  let json = enc.encode(JSON.stringify(gltf));
  const jpad = pad4(json.length);
  if (jpad !== json.length) {
    const j = new Uint8Array(jpad).fill(0x20);
    j.set(json);
    json = j;
  }
  const total = 12 + 8 + json.length + 8 + bin.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, json.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  const bo = 20 + json.length;
  dv.setUint32(bo, bin.length, true);
  dv.setUint32(bo + 4, 0x004e4942, true);
  out.set(bin, bo + 8);
  return {bytes: out, minY, maxY};
}
$('undoBtn').onclick = undo;
$('redoBtn').onclick = redo;
$('zIn').onclick = () => centerZoom(1.25);
$('zOut').onclick = () => centerZoom(0.8);
$('zFit').onclick = fit;
$('zRef').onclick = () => {
  refOn = !refOn;
  syncRefBtn();
  needsDraw = true;
};
function showBanner(text) {
  $('bannerText').textContent = text;
  $('banner').hidden = false;
}
$('bannerClose').onclick = () => {
  $('banner').hidden = true;
  try {
    localStorage.setItem('kartograf-banner', '1');
  } catch {}
};
