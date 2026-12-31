// Inspect the same seamless tiles that styleFiles writes into the game package.
let materialLayer = 'meadow';
function materialPanel(parts, binds, add, esc) {
  const styles = STYLE_ORDER.map((id) => styleResolve({id})).concat(styleLib().map(styleResolve));
  if (!styles.some((s) => s.id === STYLE.id)) styles.push(STYLE);
  const layers = GROUND_LAYERS.map(([id, kind, tile]) => ({
    id,
    kind,
    tile,
    bi: BIOMES.findIndex((b) => b.id === id),
    name:
      BIOMES.find((b) => b.id === id)?.name ||
      {seabed: 'Морское дно', rock: 'Скала', riverbed: 'Русло', road: 'Дорога', plot: 'Участок'}[
        id
      ],
  }));
  const layer = layers.find((l) => l.id === materialLayer);
  parts.push(`<div class="style-grid">${styles.map((s, i) => `<button data-look="${i}" aria-pressed="${s.id === STYLE.id}"><canvas width="150" height="54"></canvas><span data-noi18n>${esc(styleName(s))}</span></button>`).join('')}</div>
  <div class="field"><label for="materialLayer">Материал</label>
  <select id="materialLayer">${layers.map((l) => `<option value="${l.id}">${l.name}</option>`).join('')}</select></div>
  <div class="material-pair"><div><canvas id="materialColor"></canvas>Цвет</div><div><canvas id="materialNormals"></canvas>Нормали</div></div>
  <div class="row"><label for="materialTint">Оттенок</label><input type="color" id="materialTint" value="${STYLE.palette[layer.id]}">
  ${layer.bi > 0 ? '<button class="btn small" id="paintMaterial">К кисти</button>' : ''}</div>`);
  add(
    sliderRow(
      'Масштаб плитки ×',
      'materialTile',
      0.25,
      6,
      0.05,
      STYLE.ground.tile,
      (v) => fmtLen(layer.tile * v),
      () => {},
    ),
  );
  if (['natural', 'painted'].includes(STYLE.ground.kind))
    add(
      sliderRow(
        'Рельефность',
        'materialBump',
        0,
        2,
        0.05,
        STYLE.ground.bump,
        (v) => v.toFixed(2),
        () => {},
      ),
    );
  parts.push(
    '<p class="hint">Масштаб и рельефность применяются ко всем текстурам земли при экспорте.</p><button class="btn" id="moreStyles">Настройки стиля</button>',
  );
  binds.push(() => {
    function update(change) {
      pushUndo({name: 'Стиль карты', hasStyle: true});
      if (typeof change === 'function') {
        ownStyle();
        change();
        applyStyle(STYLE);
      } else applyStyle(change);
      setView('relief');
      renderToolBody();
    }
    document.querySelectorAll('[data-look]').forEach((b, i) => {
      stylePreview(b.querySelector('canvas'), styles[i]);
      b.onclick = () => {
        if (styles[i].id !== STYLE.id) update(styles[i]);
        else setView('relief');
      };
    });
    $('moreStyles').onclick = () => openSettings('setStyle');
    $('materialLayer').value = layer.id;
    $('materialLayer').onchange = (e) => {
      materialLayer = e.target.value;
      renderToolBody();
    };
    if ($('paintMaterial'))
      $('paintMaterial').onclick = () => {
        brush.biome = layer.bi;
        setView('relief');
        setTool('biome');
      };
    $('materialTint').onchange = (e) => {
      const v = e.target.value;
      update(() => (STYLE.palette[layer.id] = v));
    };
    $('materialTile').onchange = (e) => update(() => (STYLE.ground.tile = +e.target.value));
    if ($('materialBump'))
      $('materialBump').onchange = (e) => update(() => (STYLE.ground.bump = +e.target.value));
    const demo = styleResolve(STYLE);
    demo.ground.res = Math.min(128, demo.ground.res);
    const {S, alb, nrm} = groundTexture(layer.id, layer.kind, demo.palette[layer.id], demo);
    for (const [id, data, channels] of [
      ['materialColor', alb, 4],
      ['materialNormals', nrm, 3],
    ]) {
      const canvas = $(id);
      canvas.width = canvas.height = S;
      const g = canvas.getContext('2d'),
        img = g.createImageData(S, S);
      for (let i = 0; i < S * S; i++) {
        for (let k = 0; k < 3; k++) img.data[i * 4 + k] = data[i * channels + k];
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }
  });
}

// Relative surface wetness, not an annual precipitation estimate. Accumulation
// uses the same catchments as rivers. A local bank influence adds hand-drawn water.
function wetnessMap(M, hm, riverMask, lakeMask) {
  const {bed, n} = runoffGrid(),
    {acc} = drainage(bed, n);
  const field = new Uint8Array(M * M),
    step = (meta.km * 1000) / (M - 1);
  for (let i = 0; i < field.length; i++)
    field[i] = hm[i] <= 0 || lakeMask?.[i] ? 255 : riverMask[i];
  const spread = boxBlurWH(field, M, M, clamp(Math.round(38 / step), 1, 60));
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const i = y * M + x;
      if (field[i] === 255) continue;
      const j = Math.floor((y * n) / M) * n + Math.floor((x * n) / M);
      const slope =
        Math.hypot(
          hm[x ? i - 1 : i] - hm[x < M - 1 ? i + 1 : i],
          hm[y ? i - M : i] - hm[y < M - 1 ? i + M : i],
        ) /
        (2 * step);
      const saturation = clamp(Math.log1p(acc[j]) / 7, 0, 1) / (1 + slope * 4);
      field[i] = Math.round(Math.max(field[i], Math.min(255, spread[i] * 1.6 + 180 * saturation)));
    }
  return field;
}
let wetPreview = null;
function drawWetness() {
  if (!isLayerShown('wetOn', 'map')) return;
  const key = [editVer, N, meta.km, rivers.length, lakes.length].join(':');
  if (wetPreview?.key !== key) {
    const m = Math.min(N, 1024),
      h = resampleHeights(m);
    const lm = lakes.length ? rasterLakes(m) : null;
    if (lm)
      for (let i = 0; i < lm.length; i++) if (lm[i] && h[i] >= lakes[lm[i] - 1].level) lm[i] = 0;
    const mask = wetnessMap(m, h, rasterLines(rivers, m), lm);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = m;
    const g = canvas.getContext('2d'),
      img = g.createImageData(m, m);
    for (let i = 0; i < mask.length; i++) {
      const v = mask[i] / 255;
      img.data[4 * i] = 245 - 220 * v;
      img.data[4 * i + 1] = 177 + 33 * v;
      img.data[4 * i + 2] = 58 + 190 * v;
      img.data[4 * i + 3] = h[i] > 0 ? 140 : 0;
    }
    g.putImageData(img, 0, 0);
    wetPreview = {canvas, key};
  }
  ctx.drawImage(wetPreview.canvas, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
}

// Detail tiles use the same generator and physical sizes as the engine pack.
// The large colour map already contains biome blends, light and surface tints.
// Store only relative albedo and normal XY in a 4x4 atlas, sampled up close.
let detailAtlas = null;
function materialAtlas(THREE) {
  const settings = {...STYLE.ground, res: clamp(STYLE.ground.res | 0, 8, 128)};
  const key = JSON.stringify([settings, STYLE.palette]);
  if (detailAtlas?.key === key) return detailAtlas;
  detailAtlas?.texture.dispose();
  const layers = ['seabed', ...STYLE_BIOMES, 'rock'].map((id) =>
    GROUND_LAYERS.find((l) => l[0] === id),
  );
  const side = settings.res,
    size = 4 * side;
  const data = new Uint8Array(size * size * 4);
  const scales = [];
  for (const [index, [id, kind, metres]] of layers.entries()) {
    const {alb, nrm} = groundTexture(id, kind, STYLE.palette[id], {ground: settings});
    scales.push(Math.round(metres * 10));
    let sum = 0;
    for (let k = 0; k < alb.length; k += 4) sum += alb[k] + alb[k + 1] + alb[k + 2];
    const mean = Math.max(1, sum / (side * side));
    const x0 = (index % 4) * side,
      y0 = Math.floor(index / 4) * side;
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const j = y * side + x,
          i = 4 * ((y0 + y) * size + x0 + x);
        const value = alb[4 * j] + alb[4 * j + 1] + alb[4 * j + 2];
        data[i] = clamp(Math.round((128 * value) / mean), 0, 255);
        data[i + 1] = nrm[j * 3];
        data[i + 2] = nrm[j * 3 + 1];
        data[i + 3] = 255;
      }
  }
  const texture = new THREE.DataTexture(data, size, size);
  if (settings.filter !== 'point') texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  detailAtlas = {texture, key, side, scales};
  return detailAtlas;
}

// Each grid sample stores one ID and its repeat size. Only the displayed rectangle
// needs storage, even when heights are read from the full document.
function detailIds3D(THREE, grid, scales) {
  const {cols, rows, x, y, G, hg} = grid;
  const data = new Uint8Array(4 * cols * rows);
  const step = (N - 1) / (G - 1);
  const metres = (meta.km * 1000) / (G - 1);
  for (let j = 0; j < rows; j++) {
    const row = y + j;
    for (let i = 0; i < cols; i++) {
      const col = x + i;
      const offset = 4 * (j * cols + i);
      const id = bioIdx[Math.round(row * step) * N + Math.round(col * step)];
      const k = row * G + col;
      const west = col > 0 ? 1 : 0,
        east = col < G - 1 ? 1 : 0;
      const north = row > 0 ? 1 : 0,
        south = row < G - 1 ? 1 : 0;
      const dx = (hg[k + east] - hg[k - west]) / (east + west);
      const dy = (hg[k + south * G] - hg[k - north * G]) / (south + north);
      const slope = (Math.atan(Math.hypot(dx, dy) / metres) * 180) / Math.PI;
      data[offset] = id;
      data[offset + 1] = scales[id];
      data[offset + 2] = id ? Math.round(255 * smooth((slope - 25) / 18)) : 0;
      data[offset + 3] = 255;
    }
  }
  const ids = new THREE.DataTexture(data, cols, rows);
  ids.needsUpdate = true;
  return ids;
}

/** @param {object} grid Global height field and displayed sample rectangle from terrainGrid3D. */
function addDetailLayer(mat, THREE, grid) {
  if (STYLE.ground.kind === 'flat') return;
  const {texture, side, scales} = materialAtlas(THREE);
  const ids = detailIds3D(THREE, grid, scales);
  const bounds = new THREE.Vector4(grid.x, grid.y, grid.cols, grid.rows);
  const intervals = grid.G - 1;
  mat.addEventListener('dispose', () => ids.dispose());
  const width = (meta.km * 1000) / Math.max(0.01, STYLE.ground.tile);
  const broad = STYLE.ground.kind === 'natural' ? 0.45 : 0;
  const dt = getDetailTexture(THREE);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = {value: dt};
    sh.uniforms.uStrength = {value: broad};
    sh.uniforms.uAtlas = {value: texture};
    sh.uniforms.uAtlasSide = {value: side};
    sh.uniforms.uGroundIDs = {value: ids};
    sh.uniforms.uGridRect = {value: bounds};
    sh.uniforms.uGridIntervals = {value: intervals};
    sh.uniforms.uMetres = {value: width};
    sh.uniforms.uRockSize = {value: scales[14] / 10};
    sh.fragmentShader =
      `
      uniform vec4 uGridRect;
      uniform float uGridIntervals;
      uniform sampler2D uDetail, uAtlas, uGroundIDs;
      uniform float uStrength, uAtlasSide, uMetres, uRockSize;
      vec3 groundSample(float id, vec2 coords, float footprint){
        vec2 cell = vec2(mod(id,4.0),floor(id/4.0));
        vec2 uv = (cell + (fract(coords)*(uAtlasSide-1.0)+0.5)/uAtlasSide)*0.25;
        vec3 detail = (texture2D(uAtlas,uv).rgb*255.0 - 128.0)/128.0;
        return detail*(1.0-smoothstep(0.03,0.23,footprint));
      }
      vec3 materialAt(vec2 point, vec2 metres, float footprint, vec3 cliff) {
        vec3 cover = texture2D(uGroundIDs,(point+0.5)/uGridRect.zw).rgb;
        float tile = max(0.1, floor(cover.g*255.0+0.5)*0.1);
        vec3 soil = groundSample(floor(cover.r*255.0+0.5),metres/tile,footprint/tile);
        return mix(soil,cliff,cover.b);
      }
    ` +
      sh.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
      vec2 mapPoint = vec2(vUv.x,1.0-vUv.y);
      vec2 metres = mapPoint*uMetres;
      float footprint = max(length(dFdx(metres)),length(dFdy(metres)));
      vec3 cliff = groundSample(14.0,metres/uRockSize,footprint/uRockSize);
      vec2 gridPoint = mapPoint*uGridIntervals-uGridRect.xy;
      vec2 origin = floor(gridPoint);
      vec2 weight = fract(gridPoint);
      vec3 north = mix(materialAt(origin,metres,footprint,cliff),
                       materialAt(origin+vec2(1.0,0.0),metres,footprint,cliff),weight.x);
      vec3 south = mix(materialAt(origin+vec2(0.0,1.0),metres,footprint,cliff),
                       materialAt(origin+vec2(1.0),metres,footprint,cliff),weight.x);
      vec3 fine = mix(north,south,weight.y);
      vec2 dUv = metres / 11.0;
      float patchLight = texture2D(uDetail,dUv).r*0.55 + texture2D(uDetail,dUv*0.21+0.37).g*0.45;
      diffuseColor.rgb *= max(0.15,1.0+1.55*fine.r+uStrength*(patchLight-0.5));
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      normal = normalize(normal + mat3(viewMatrix)*vec3(fine.g,0.0,fine.b)*0.64);
    `,
        );
  };
}
