/* ================= Ground textures for the engine, made for the style ================= */
// Seamless tiles (albedo + normal) for every ground layer. Periodic noise keeps them tiling; the style decides the
// kind: natural detail, painted blotches and strokes, flat fills, pixel art with a few shades, or cel fills with marks.
const GROUND_LAYERS = [
  ['glacier', 'snow', 9], ['tundra', 'grass', 5], ['taiga', 'forest', 5], ['mixed', 'forest', 5], ['broadleaf', 'forest', 5], ['steppe', 'grass', 5], ['medit', 'grass', 5],
  ['desert', 'sand', 7], ['savanna', 'grass', 5], ['jungle', 'forest', 5], ['swamp', 'mud', 5], ['alpine', 'grass', 5], ['meadow', 'grass', 5],
  ['seabed', 'sand', 8], ['rock', 'rock', 12], ['riverbed', 'gravel', 2.5], ['road', 'dirt', 4], ['plot', 'dirt', 4],
];
const GROUND_SMOOTH = {snow: 0.28, grass: 0.05, forest: 0.05, sand: 0.04, rock: 0.12, gravel: 0.2, dirt: 0.06, mud: 0.3};
function texHash(x, y, s){ let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// value noise on a lattice that wraps every P cells: sampled over 0..1 it tiles
function pNoise(u, v, P, s){
  const x = u * P, y = v * P, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (a) => ((a % P) + P) % P, x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  const a = texHash(x0, y0, s), b = texHash(x1, y0, s), c = texHash(x0, y1, s), d = texHash(x1, y1, s);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
// the same with its own period along each axis (stretched noise for strokes); u, v may be any integer mix of the tile's axes
function pNoise2(u, v, Px, Py, s){
  const x = u * Px, y = v * Py, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % Px) + Px) % Px, x1 = ((xi + 1) % Px + Px) % Px, y0 = ((yi % Py) + Py) % Py, y1 = ((yi + 1) % Py + Py) % Py;
  const a = texHash(x0, y0, s), b = texHash(x1, y0, s), c = texHash(x0, y1, s), d = texHash(x1, y1, s);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
function pFbm(u, v, P, oct, s){ let t = 0, a = 1, n = 0; for (let o = 0; o < oct; o++) { t += pNoise(u, v, P << o, s + o * 101) * a; n += a; a *= 0.5; } return t / n; }
// distance to the nearest of a jittered, wrapping grid of points (pebbles, cells)
function pCells(u, v, P, s){ const x = u * P, y = v * P, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = xi + i, cy = yi + j, wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P;
    const px = cx + texHash(wx, wy, s), py = cy + texHash(wx, wy, s + 7), d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return [d1, d2]; }
function groundTexture(id, kind, hexCol, st){
  const S = clamp(+st.ground.res || 256, 8, 2048) | 0, gk = st.ground.kind, C = hex(hexCol), seed = id.length * 977 + id.charCodeAt(0) * 31;
  const alb = new Uint8Array(S * S * 4), H = new Float32Array(S * S), sm = Math.round((GROUND_SMOOTH[kind] || 0.05) * 255);
  const put = (i, r, g, b) => { alb[i * 4] = clamp(Math.round(r), 0, 255); alb[i * 4 + 1] = clamp(Math.round(g), 0, 255); alb[i * 4 + 2] = clamp(Math.round(b), 0, 255); alb[i * 4 + 3] = sm; };
  const cool = (k) => [C[0] * k * 0.94, C[1] * k * 0.98, C[2] * k * 1.08], warm = (k) => [C[0] * k * 1.06, C[1] * k * 1.02, C[2] * k * 0.92];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x; let k = 1, h = 0.5, rgb = null;
    if (gk === 'flat') { k = 0.98 + 0.04 * pNoise(u, v, 3, seed); h = 0.5; }
    else if (gk === 'pixel') {
      let t = pFbm(u, v, 4, 2, seed) * 0.7 + texHash(x, y, seed) * 0.3;
      if (kind === 'grass' || kind === 'forest') t += texHash(x, y >> 1, seed + 3) > 0.86 ? 0.25 : 0;
      if (kind === 'rock') t -= pCells(u, v, 5, seed)[1] - pCells(u, v, 5, seed)[0] < 0.08 ? 0.35 : 0;
      if (kind === 'sand') t += texHash(x, y, seed + 9) > 0.93 ? 0.3 : 0;
      const q = clamp(Math.floor((t + (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.25) * 4), 0, 3); k = [0.74, 0.88, 1, 1.12][q]; h = q / 3;
    }
    else if (gk === 'painted') {
      // soft blotches of three tones blended wide, with long diagonal strokes on top: paint, not camouflage
      const bl = pFbm(u, v, 2, 3, seed), sw = pNoise2(u + v, u - v, 28, 6, seed + 5) * 0.55 + pNoise2(u + v, u - v, 56, 12, seed + 11) * 0.45;
      const t = bl * 0.55 + sw * 0.45, a = smooth((t - 0.3) / 0.32), b = smooth((t - 0.56) / 0.3);
      const d = cool(0.82), m = C, l = warm(1.12); rgb = [lerp(lerp(d[0], m[0], a), l[0], b), lerp(lerp(d[1], m[1], a), l[1], b), lerp(lerp(d[2], m[2], a), l[2], b)];
      if (kind === 'rock') { const c = pCells(u, v, 4, seed), e = smooth((c[1] - c[0]) / 0.12); rgb = rgb.map(q => q * (0.8 + 0.25 * e)); }
      h = t;
    }
    else if (gk === 'cel') { k = 1; h = 0.5;
      if (kind === 'rock') { const c = pCells(u, v, 4, seed); k = texHash(Math.floor(c[0] * 4), Math.floor(u * 4 + v * 3), seed) > 0.5 ? 1.08 : 0.9; }
      if (kind === 'snow') k = 0.97 + 0.05 * (pNoise(u, v, 3, seed) > 0.6 ? 1 : 0);
      if (kind === 'mud') k = pNoise(u, v, 4, seed) > 0.58 ? 0.82 : 1;
    }
    else { // natural
      const n = pFbm(u, v, 4, 4, seed); h = n;
      if (kind === 'grass') k = 0.84 + 0.28 * n + (texHash(x, y, seed) - 0.5) * 0.12;
      else if (kind === 'forest') { const blot = pFbm(u, v, 6, 2, seed + 13); k = 0.76 + 0.3 * n - (blot > 0.6 ? 0.12 : 0) + (texHash(x, y, seed) - 0.5) * 0.1; }
      else if (kind === 'sand') { const rip = Math.sin((v + 0.04 * pNoise(u, v, 4, seed + 3)) * Math.PI * 2 * 9); k = 0.9 + 0.12 * n + 0.05 * rip; h = n * 0.6 + rip * 0.2 + 0.4; }
      else if (kind === 'rock') { const c = pCells(u, v, 5, seed), crack = smooth((c[1] - c[0]) / 0.1); k = 0.7 + 0.32 * n + 0.12 * crack; h = n * 0.5 + crack * 0.5; }
      else if (kind === 'gravel') { const c = pCells(u, v, 14, seed), peb = 1 - smooth(c[0] / 0.48); k = 0.72 + 0.4 * peb * (0.7 + 0.6 * texHash(Math.floor(u * 14), Math.floor(v * 14), seed)); h = peb; }
      else if (kind === 'snow') k = 0.95 + 0.06 * n;
      else if (kind === 'mud') { const wet = smooth((pFbm(u, v, 3, 3, seed + 5) - 0.55) / 0.1); k = 0.86 + 0.16 * n - 0.18 * wet; }
      else { const st2 = pCells(u, v, 18, seed)[0] < 0.12 ? 0.1 : 0; k = 0.84 + 0.24 * n + st2; h = n + st2 * 2; }
    }
    if (rgb) put(i, rgb[0], rgb[1], rgb[2]); else put(i, C[0] * k, C[1] * k, C[2] * k);
    H[i] = h;
  }
  // cel and painted marks: strokes, dots and cracks drawn with wrap-around so the tile stays seamless
  if (gk === 'cel' || gk === 'painted') {
    const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d'), id = new ImageData(new Uint8ClampedArray(alb.buffer.slice(0)), S, S); g.putImageData(id, 0, 0);
    const dark = `rgba(${C[0] * 0.62 | 0},${C[1] * 0.62 | 0},${C[2] * 0.7 | 0},${gk === 'cel' ? 0.9 : 0.45})`, light = `rgba(${Math.min(255, C[0] * 1.22) | 0},${Math.min(255, C[1] * 1.2) | 0},${Math.min(255, C[2] * 1.1) | 0},${gk === 'cel' ? 0.85 : 0.4})`;
    const n = kind === 'rock' ? 10 : kind === 'sand' ? 40 : kind === 'snow' ? 8 : kind === 'gravel' ? 60 : 46, lw = Math.max(1, S / 160);
    for (let q = 0; q < n; q++) {
      const x = texHash(q, 1, seed) * S, y = texHash(q, 2, seed) * S, s = S * (0.02 + 0.03 * texHash(q, 3, seed));
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = x + ox, Y = y + oy; if (X < -s * 3 || Y < -s * 3 || X > S + s * 3 || Y > S + s * 3) continue;
        g.lineCap = 'round'; g.lineWidth = lw;
        if (kind === 'grass' || kind === 'forest') { g.strokeStyle = q % 3 ? dark : light; g.beginPath(); g.moveTo(X - s * 0.5, Y); g.quadraticCurveTo(X - s * 0.2, Y - s * 0.9, X, Y - s * 1.2); g.moveTo(X + s * 0.1, Y); g.quadraticCurveTo(X + s * 0.3, Y - s * 0.8, X + s * 0.6, Y - s); g.stroke(); }
        else if (kind === 'sand' || kind === 'dirt') { g.fillStyle = q % 4 ? dark : light; g.beginPath(); g.arc(X, Y, lw * (0.8 + texHash(q, 4, seed)), 0, 7); g.fill(); if (q % 5 === 0 && kind === 'sand') { g.strokeStyle = dark; g.beginPath(); g.moveTo(X - s * 2, Y); g.bezierCurveTo(X - s, Y - s * 0.4, X + s, Y + s * 0.4, X + s * 2, Y); g.stroke(); } }
        else if (kind === 'rock') { g.strokeStyle = dark; g.lineWidth = lw * 1.2; g.beginPath(); g.moveTo(X, Y); let px = X, py = Y; for (let k = 0; k < 4; k++) { px += (texHash(q, 10 + k, seed) - 0.5) * s * 3; py += texHash(q, 20 + k, seed) * s * 2; g.lineTo(px, py); } g.stroke(); }
        else if (kind === 'gravel') { g.strokeStyle = dark; g.fillStyle = light; g.beginPath(); g.ellipse(X, Y, s * 0.6, s * 0.4, texHash(q, 5, seed) * 3, 0, 7); g.fill(); g.stroke(); }
        else if (kind === 'snow') { g.strokeStyle = `rgba(150,180,220,${gk === 'cel' ? 0.5 : 0.3})`; g.beginPath(); g.moveTo(X - s * 2, Y); g.quadraticCurveTo(X, Y - s, X + s * 2, Y); g.stroke(); }
        else if (kind === 'mud') { g.fillStyle = dark; g.beginPath(); g.ellipse(X, Y, s * 1.4, s * 0.6, 0, 0, 7); g.fill(); }
      }
    }
    alb.set(g.getImageData(0, 0, S, S).data); for (let i = 0; i < S * S; i++) alb[i * 4 + 3] = sm;
  }
  // normal map from the height field (wrapping), flat for flat, pixel and cel kinds
  const nrm = new Uint8Array(S * S * 3), bump = (gk === 'flat' || gk === 'pixel' || gk === 'cel') ? 0 : (+st.ground.bump || 0) * (gk === 'painted' ? 1.5 : 3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, l = H[y * S + (x + S - 1) % S], r = H[y * S + (x + 1) % S], u = H[((y + S - 1) % S) * S + x], d = H[((y + 1) % S) * S + x];
    let nx = (l - r) * bump, ny = (u - d) * bump, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    nrm[i * 3] = Math.round((nx * 0.5 + 0.5) * 255); nrm[i * 3 + 1] = Math.round((ny * 0.5 + 0.5) * 255); nrm[i * 3 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
  }
  return {S, alb, nrm};
}
// style.json for the engine plus a texture pair per ground layer
async function styleFiles(progress){
  const st = styleResolve(STYLE), files = [], layers = [];
  for (const [id, kind, tile] of GROUND_LAYERS) {
    progress(tr('Текстуры земли под стиль') + ': ' + id + '…'); await new Promise(r => setTimeout(r, 0));
    const t = groundTexture(id, kind, st.palette[id] || st.palette.rock, st);
    files.push({name: `engine/style/ground/${id}_albedo.png`, data: await encodePNG(t.S, t.S, 6, 8, t.alb)});
    files.push({name: `engine/style/ground/${id}_normal.png`, data: await encodePNG(t.S, t.S, 2, 8, t.nrm)});
    layers.push({id, kind, albedo: `style/ground/${id}_albedo.png`, normal: `style/ground/${id}_normal.png`, size_px: t.S, tile_m: +(tile * (+st.ground.tile || 1)).toFixed(2), smoothness: GROUND_SMOOTH[kind] || 0.05, filter: st.ground.filter});
  }
  const out = Object.assign({}, st, {format: 'kartograf-style/1', name: styleName(st), ground_layers: layers});
  files.push({name: 'engine/style/style.json', data: JSON.stringify(out, null, 2)});
  return {files, json: out};
}

function readme(m){
  const reg = m.region;
  return `# ${m.title} — экспорт из Картографа

${reg ? `Регион мира «${reg.parent}»: ${fmtLen(reg.size_m)} × ${fmtLen(reg.size_m)}, левый верхний угол в ${reg.origin_m[0]} м на восток и ${reg.origin_m[1]} м на юг от северо-западного угла мира.` : `Ширина мира: ${meta.km} км.`} Сетка рисования ${N}×${N}, экспорт ${m.date}.

## Что в архиве

${m.engine ? `- \`engine/\` — для Unity или Godot:${m.tiles ? `
  - \`heightmap_tiles/tile_X_Z.png\` — рельеф высокого разрешения: ${m.tiles.count}×${m.tiles.count} тайлов по ${m.tiles.resolution}×${m.tiles.resolution} точек (16-бит PNG), ${m.tiles.metres_per_pixel} м на точку, всего ${m.tiles.grid}×${m.tiles.grid}. X растёт на восток, Z = 0 — северный ряд. Соседние тайлы делят крайний ряд точек, как требует Unity. Высота: 0 = ${m.hmin} м, 65535 = ${m.hmax} м — одна шкала на все тайлы.` : ''}
  - \`heightmap_${m.res}.r16\` — 16-бит RAW, little-endian, ${m.res}×${m.res}. 0 = ${m.hmin} м, 65535 = ${m.hmax} м.${m.tiles ? ' Это уменьшенный обзор того же рельефа; маски ниже — в его разрешении.' : ''}
  - \`heightmap_${m.res}_16bit.png\` — та же карта высот в 16-битном PNG (Gaea, World Machine, Blender).
  - \`rock_mask.png\` — где склон круче ~35°: сюда ставить скальную текстуру и скальные модели.
  - \`terrain_color.png\` — природная покраска без теней (${N}×${N}): общий цвет земли издалека (colormap), поверх него тайлящиеся материалы вблизи.
  - \`plots_mask.png\` — участки: значение пикселя = номер типа участка (список в world.json).
  - \`biome_splat_0..${Math.ceil((BIOMES.length - 1) / 4) - 1}.png\` — веса биомов (RGBA = 4 биома на картинку).${zones.length ? `
  - \`zones_mask.png\` — зоны: значение пикселя = номер зоны в world.json → zones (0 — вне зон).` : ''}
  - \`rivers_mask.png\`, \`roads_mask.png\` — маски рек и дорог.
  - \`world.json\` — масштаб, высоты, биомы, обрывы, озёра, растительность, участки (с высотой площадки), реки, дороги и объекты в метрах; \`vertical_scale\` — масштаб по вертикали, с которым мир смотрелся в Картографе (1.0 — истинный; высоты в файлах всегда в метрах).${m.style ? `
  - \`style/\` — стиль «${m.style}»: \`style.json\` (цвета, свет, вода, небо, деревья, постройки, постобработка) и бесшовные текстуры земли под стиль (\`style/ground/<слой>_albedo.png\`, \`_normal.png\`).` : ''}
` : ''}${m.glb ? `- \`engine/terrain_preview.glb\` — 3D-модель рельефа 256×256 с природной покраской, в метрах (Y вверх, центр в середине карты, высоты от уровня моря). Перетащите в Blender, Godot или Unity для быстрого просмотра.
` : ''}${m.td ? `- \`terrain_diffusion/\` — климатические TIFF (${m.cells}×${m.cells} ячеек) для генерации реалистичного рельефа.
- \`run_terrain_diffusion.bat\` и \`tif_to_r16.py\` — запуск и конвертация результата.
` : ''}${m.mu ? `- \`magna_urbis/heightmap.png\` — рельеф для генератора городов Magna Urbis: ${m.mu.res}×${m.mu.res}, ${m.mu.lo}…${m.mu.hi} м, ширина ${m.mu.widthM} м (записаны внутри PNG). Загрузите его в мастерской V2 как источник рельефа, постройте город и экспортируйте JSON — «Открыть» в Картографе положит город на эту же карту.
` : ''}${m.regionDirs ? `- \`regions/\` — регионы мира, каждый в своей папке со своим README: ${m.regionDirs.map(d => '\`' + d + '\`').join(', ')}. ${regionsNote(m.target, 'ru')}
` : ''}${m.project ? `- \`${m.projectName}\` — файл проекта (мир и все регионы): «Открыть» в Картографе, чтобы продолжить. Можно открыть и сам архив — Картограф достанет проект из него.
` : ''}
${m.engine && m.target === 'unity' ? `## Unity

Проще всего — импортёр Картографа. ${m.importer ? 'Он лежит в этом архиве: \`Kartograf_Unity_Importer.unitypackage\`.' : 'Его сохраняет кнопка «Скачать импортёр Unity» в окне «Экспорт» Картографа.'} Один раз установите его: при открытом проекте Unity дважды щёлкните файл (или Assets → Import Package → Custom Package) и нажмите Import. Потом Tools → Картограф → Импорт террейна… → выбрать этот архив. Ассеты карты лягут в \`Assets/Kartograf/<имя карты>_${m.id}\`; повторный импорт той же карты обновит их. Он соберёт террейн (для больших карт — тайлами со стримингом), слои земли в стиле карты, воду, реки, деревья, города, небо и свет. Вручную:

1. Terrain → Terrain Settings → Heightmap Resolution = ${m.res}.
2. Import Raw: \`engine/heightmap_${m.res}.r16\`, Depth = Bit 16, Byte Order = Windows, Resolution = ${m.res}.
3. Terrain Size: X = Z = ${Math.round(m.sizeM)} м, Y = ${Math.round(m.hmax - m.hmin)} м. Позиция по Y = ${Math.round(m.hmin)} м, чтобы уровень моря был на 0.${reg ? `
4. Чтобы тайл встал на своё место в мире, поставьте Terrain в X = ${reg.origin_m[0]}, Z = −${reg.origin_m[1]} (ось Z Unity смотрит на север).` : ''}
- Если север и юг поменялись местами, включите Flip Vertically при импорте.
- Скалы: по линиям из \`world.json → cliffs\` расставьте модульные скальные модели; \`rock_mask.png\` — маска для скальной текстуры.
- Участки: \`world.json → plots\` содержит контур и высоту площадки (level_m) — по ним ставятся здания.
- Кольца, арки и парящие острова: \`world.json → pois\` с размерами в метрах — диаметр, толщина, направление, наклон, уцелевшая дуга, заглубление; у острова — высота над землёй, что наверху и есть ли водопад. По ним собираются модульные сегменты и скальные основания.

## Godot (Terrain3D)

Импортёр Terrain3D принимает R16: \`engine/heightmap_${m.res}.r16\`, размер ${m.res}, диапазон высот ${m.hmin}…${m.hmax} м. Размер пикселя ${m.mpp} м — задайте его как масштаб по горизонтали, если 1 вершина = 1 м.

` : ''}${m.targetGuide ? '\n' + m.targetGuide + '\n' : ''}${m.td ? `## Terrain Diffusion (нейросетевой рельеф)

Один раз:

\`\`\`
git clone https://github.com/xandergos/terrain-diffusion
cd terrain-diffusion
pip install -r requirements.txt
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121
\`\`\`

Затем из папки \`terrain-diffusion\` запустите \`run_terrain_diffusion.bat\` из этого архива или вручную:

\`\`\`
python -m terrain_diffusion xandergos/terrain-diffusion-${m.model}m tiff-export "<папка архива>/terrain_diffusion" td_output.tif --snr ${m.snr}
python "<папка архива>/tif_to_r16.py" td_output.tif heightmap_td.r16 --size 2049 --res ${m.model}
\`\`\`

Результат: примерно ${m.cells * 256}×${m.cells * 256} пикселей по ${m.model} м (≈ ${(m.cells * 256 * m.model / 1000).toFixed(0)} км).

\`--snr\` — насколько строго модель следует рисунку (рельеф, температура, сезонность температуры, осадки, сезонность осадков). Больше — строже: 0.2 — свободно, 3 — почти дословно.
` : ''}`;
}
function readmeEn(m){
  const reg = m.region;
  return `# ${m.title} — exported from Kartograf

${reg ? `A region of the world «${reg.parent}»: ${fmtLen(reg.size_m)} × ${fmtLen(reg.size_m)}, top-left corner ${reg.origin_m[0]} m east and ${reg.origin_m[1]} m south of the world's north-west corner.` : `World width: ${meta.km} km.`} Drawing grid ${N}×${N}, exported ${m.date}.

## What is in the archive

${m.engine ? `- \`engine/\` — for Unity or Godot:${m.tiles ? `
  - \`heightmap_tiles/tile_X_Z.png\` — high-resolution relief: ${m.tiles.count}×${m.tiles.count} tiles of ${m.tiles.resolution}×${m.tiles.resolution} points (16-bit PNG), ${m.tiles.metres_per_pixel} m per point, ${m.tiles.grid}×${m.tiles.grid} in all. X grows east, Z = 0 is the northern row. Neighbouring tiles share their edge row of points, as Unity requires. Height: 0 = ${m.hmin} m, 65535 = ${m.hmax} m — one scale for all tiles.` : ''}
  - \`heightmap_${m.res}.r16\` — 16-bit RAW, little-endian, ${m.res}×${m.res}. 0 = ${m.hmin} m, 65535 = ${m.hmax} m.${m.tiles ? ' This is a reduced overview of the same relief; the masks below are at its resolution.' : ''}
  - \`heightmap_${m.res}_16bit.png\` — the same heightmap as a 16-bit PNG (Gaea, World Machine, Blender).
  - \`rock_mask.png\` — where the slope is steeper than ~35°: the place for a rock texture and rock models.
  - \`terrain_color.png\` — natural colouring without shading (${N}×${N}): the overall ground colour from afar (colormap), with tiling materials on top up close.
  - \`plots_mask.png\` — plots: the pixel value is the plot type number (the list is in world.json).
  - \`biome_splat_0..${Math.ceil((BIOMES.length - 1) / 4) - 1}.png\` — biome weights (RGBA = 4 biomes per image).${zones.length ? `
  - \`zones_mask.png\` — zones: the pixel value is the zone number in world.json → zones (0 — outside zones).` : ''}
  - \`rivers_mask.png\`, \`roads_mask.png\` — river and road masks.
  - \`world.json\` — scale, heights, biomes, cliffs, lakes, vegetation, plots (with the pad height), rivers, roads and objects in metres; \`vertical_scale\` is the vertical scale the world was viewed with in Kartograf (1.0 = true scale; heights in the files are always in metres).${m.style ? `
  - \`style/\` — the «${m.style}» style: \`style.json\` (colours, light, water, sky, trees, buildings, post-processing) and seamless ground textures made for the style (\`style/ground/<layer>_albedo.png\`, \`_normal.png\`).` : ''}
` : ''}${m.glb ? `- \`engine/terrain_preview.glb\` — a 256×256 3D terrain model with natural colouring, in metres (Y up, centred on the map, heights from sea level). Drop it into Blender, Godot or Unity for a quick look.
` : ''}${m.td ? `- \`terrain_diffusion/\` — climate TIFFs (${m.cells}×${m.cells} cells) for generating realistic relief.
- \`run_terrain_diffusion.bat\` and \`tif_to_r16.py\` — launch and conversion of the result.
` : ''}${m.mu ? `- \`magna_urbis/heightmap.png\` — relief for the Magna Urbis city generator: ${m.mu.res}×${m.mu.res}, ${m.mu.lo}…${m.mu.hi} m, width ${m.mu.widthM} m (stored inside the PNG). Load it in the V2 workshop as the relief source, build a town and export JSON — «Open» in Kartograf puts the town onto this same map.
` : ''}${m.regionDirs ? `- \`regions/\` — the regions of the world, each in its own folder with its own README: ${m.regionDirs.map(d => '\`' + d + '\`').join(', ')}. ${regionsNote(m.target, 'en')}
` : ''}${m.project ? `- \`${m.projectName}\` — the project file (the world and all regions): «Open» it in Kartograf to carry on. The archive itself can be opened too — Kartograf takes the project out of it.
` : ''}
${m.engine && m.target === 'unity' ? `## Unity

The easiest way is the Kartograf importer. ${m.importer ? 'It is in this archive: \`Kartograf_Unity_Importer.unitypackage\`.' : 'The «Save the Unity importer» button in Kartograf\'s «Export» window saves it.'} Install it once: with the Unity project open, double-click the file (or Assets → Import Package → Custom Package) and press Import. Then Tools → Картограф → Импорт террейна… → pick this archive. The map's assets go to \`Assets/Kartograf/<map name>_${m.id}\`; importing the same map again updates them. It builds the terrain (tiled and streamed for large maps), ground layers in the map's style, water, rivers, trees, towns, sky and light. By hand:

1. Terrain → Terrain Settings → Heightmap Resolution = ${m.res}.
2. Import Raw: \`engine/heightmap_${m.res}.r16\`, Depth = Bit 16, Byte Order = Windows, Resolution = ${m.res}.
3. Terrain Size: X = Z = ${Math.round(m.sizeM)} m, Y = ${Math.round(m.hmax - m.hmin)} m. Y position = ${Math.round(m.hmin)} m, so that sea level is at 0.${reg ? `
4. To put the tile in its place in the world, set the Terrain at X = ${reg.origin_m[0]}, Z = −${reg.origin_m[1]} (Unity's Z axis points north).` : ''}
- If north and south are swapped, tick Flip Vertically on import.
- Cliffs: place modular rock models along the lines in \`world.json → cliffs\`; \`rock_mask.png\` is the mask for a rock texture.
- Plots: \`world.json → plots\` has the outline and the pad height (level_m) — buildings go there.
- Rings, arches and floating islands: \`world.json → pois\` with sizes in metres — diameter, thickness, direction, tilt, surviving arc, burial; for an island — the height above ground, what is on top and whether there is a waterfall. Modular segments and rock bases are assembled from them.

## Godot (Terrain3D)

The Terrain3D importer takes R16: \`engine/heightmap_${m.res}.r16\`, size ${m.res}, height range ${m.hmin}…${m.hmax} m. The pixel size is ${m.mpp} m — set it as the horizontal scale if 1 vertex = 1 m. The style's ground textures are in \`engine/style/ground/\`.

` : ''}${m.targetGuide ? '\n' + m.targetGuide + '\n' : ''}${m.td ? `## Terrain Diffusion (neural relief)

Once:

\`\`\`
git clone https://github.com/xandergos/terrain-diffusion
cd terrain-diffusion
pip install -r requirements.txt
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121
\`\`\`

Then, from the \`terrain-diffusion\` folder, run \`run_terrain_diffusion.bat\` from this archive, or by hand:

\`\`\`
python -m terrain_diffusion xandergos/terrain-diffusion-${m.model}m tiff-export "<archive folder>/terrain_diffusion" td_output.tif --snr ${m.snr}
python "<archive folder>/tif_to_r16.py" td_output.tif heightmap_td.r16 --size 2049 --res ${m.model}
\`\`\`

The result: about ${m.cells * 256}×${m.cells * 256} pixels at ${m.model} m (≈ ${(m.cells * 256 * m.model / 1000).toFixed(0)} km).

\`--snr\` — how strictly the model follows the drawing (relief, temperature, temperature seasonality, precipitation, precipitation seasonality). Higher is stricter: 0.2 — loose, 3 — almost literal.
` : ''}`;
}
const TIF_TO_R16 = `#!/usr/bin/env python3
"""Convert a Terrain Diffusion GeoTIFF into a 16-bit RAW heightmap for Unity / Godot Terrain3D.

Usage: python tif_to_r16.py td_output.tif heightmap_td.r16 --size 2049 --res 30
"""
import argparse
import json
import sys

import numpy as np

try:
    import rasterio
except ImportError:
    sys.exit("rasterio is required: pip install rasterio")


def resize_bilinear(a, size):
    h, w = a.shape
    ys = np.linspace(0, h - 1, size)
    xs = np.linspace(0, w - 1, size)
    y0 = np.floor(ys).astype(int)
    x0 = np.floor(xs).astype(int)
    y1 = np.minimum(y0 + 1, h - 1)
    x1 = np.minimum(x0 + 1, w - 1)
    wy = (ys - y0)[:, None]
    wx = (xs - x0)[None, :]
    top = a[y0][:, x0] * (1 - wx) + a[y0][:, x1] * wx
    bottom = a[y1][:, x0] * (1 - wx) + a[y1][:, x1] * wx
    return top * (1 - wy) + bottom * wy


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--size", type=int, default=2049, help="output size: 513/1025/2049 for Unity, 1024/2048 for Terrain3D")
    ap.add_argument("--res", type=float, default=30.0, help="metres per pixel of the source (30 or 90)")
    args = ap.parse_args()

    with rasterio.open(args.src) as ds:
        a = ds.read(1).astype(np.float32)
        nodata = ds.nodata
    if nodata is not None:
        a[a == nodata] = np.nan
    if np.isnan(a).any():
        a = np.where(np.isnan(a), np.nanmin(a), a)

    src_h, src_w = a.shape
    out = resize_bilinear(a, args.size) if (src_h, src_w) != (args.size, args.size) else a
    lo, hi = float(out.min()), float(out.max())
    span = max(hi - lo, 1e-6)
    q = np.clip(np.round((out - lo) / span * 65535.0), 0, 65535).astype("<u2")
    q.tofile(args.dst)

    meta = {
        "file": args.dst,
        "size": args.size,
        "min_height_m": round(lo, 2),
        "max_height_m": round(hi, 2),
        "height_range_m": round(hi - lo, 2),
        "world_width_m": round(src_w * args.res, 1),
        "metres_per_pixel": round(src_w * args.res / args.size, 3),
        "byte_order": "little-endian",
    }
    with open(args.dst.rsplit(".", 1)[0] + ".json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
`;
function runBat(model, snr){
  return ['@echo off', 'REM Run this from the folder where terrain-diffusion was cloned.', 'set PACK=%~dp0',
    `python -m terrain_diffusion xandergos/terrain-diffusion-${model}m tiff-export "%PACK%terrain_diffusion" "%PACK%td_output.tif" --snr ${snr}`,
    'if errorlevel 1 goto end', `python "%PACK%tif_to_r16.py" "%PACK%td_output.tif" "%PACK%heightmap_td.r16" --size 2049 --res ${model}`, ':end', 'pause', ''].join('\r\n');
}
// High-resolution heights: the amplified map streamed in rows, cut into Unity-style tiles that share their edge row,
// plus a ≤4097 overview (for the masks and quick previews) and a rock mask from the fine slopes.
async function buildHiRes(opt, progress, files){
  const S = meta.km * 1000, R = opt.tileRes, T = opt.tiles, G = T * (R - 1) + 1, mOut = S / (G - 1), m0 = mppNow();
  const q = Math.min(R - 1, T <= 8 ? 512 : 256), ML = T * q + 1;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < elev.length; i++) { const v = elev[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const pad = 0.75 * m0 * Math.max(0.2, AMPSET.detail) + 10; lo = Math.floor(lo - pad); hi = Math.ceil(hi + pad); const scale = 65535 / (hi - lo);
  const asm = new Uint16Array(G * R); let asmStart = 0;
  const ov = new Float32Array(ML * ML), ovX = new Int32Array(ML); for (let c = 0; c < ML; c++) ovX[c] = Math.round(c * (G - 1) / (ML - 1));
  let ovNext = 0; const ovY = (r) => Math.round(r * (G - 1) / (ML - 1));
  const rockAcc = new Float32Array(ML * ML), rockCnt = new Float32Array(ML * ML), cellOf = new Int32Array(G); for (let x = 0; x < G; x++) cellOf[x] = Math.round(x * (ML - 1) / (G - 1));
  const prev = new Float32Array(G); let havePrev = false, done = 0; const t0 = performance.now();
  progress(`Детализация и эрозия: ${G}×${G} точек…`);
  await ampStream({G, mOut, gOff: 0, cancelled: () => exportCancel,
    onRow: async (y, row) => {
      const o = (y - asmStart) * G; for (let x = 0; x < G; x++) { const v = Math.round((row[x] - lo) * scale); asm[o + x] = v < 0 ? 0 : v > 65535 ? 65535 : v; }
      while (ovNext < ML && ovY(ovNext) === y) { const b = ovNext * ML; for (let c = 0; c < ML; c++) ov[b + c] = row[ovX[c]]; ovNext++; }
      if (havePrev) { const rb = Math.round(y * (ML - 1) / (G - 1)) * ML;
        for (let x = 1; x < G - 1; x++) { const gx = (row[x + 1] - row[x - 1]) / (2 * mOut), gy = (row[x] - prev[x]) / mOut, t = Math.sqrt(gx * gx + gy * gy), k = rb + cellOf[x];
          rockCnt[k]++; if (t > 0.577 && row[x] > 0) rockAcc[k] += smooth((Math.atan(t) * 57.2958 - 30) / 15); } }
      prev.set(row); havePrev = true;
      if (y === asmStart + R - 1) {
        const tz = asmStart / (R - 1);
        for (let tx = 0; tx < T; tx++) { const tile = new Uint16Array(R * R); for (let j = 0; j < R; j++) tile.set(asm.subarray(j * G + tx * (R - 1), j * G + tx * (R - 1) + R), j * R);
          files.push({name: `engine/heightmap_tiles/tile_${tx}_${tz}.png`, data: await encodePNG(R, R, 0, 16, tile), store: true}); }
        asm.copyWithin(0, (R - 1) * G, R * G); asmStart += R - 1;
      }
    },
    onProgress: (k, K) => { done = k; const el = (performance.now() - t0) / 1000; progress(`Детализация и эрозия: ${Math.round(k / K * 100)}% · осталось ≈ ${fmtTime(el / k * (K - k))}`); }});
  const secs = (performance.now() - t0) / 1000, workers = AMP.ok === false ? 1 : AMP.workers.length || 1; if (secs > 2) AMP_RATE = clamp(G * G * 1.42 / secs / workers, 2e5, 2e7);
  const rock = new Uint8Array(ML * ML); for (let k = 0; k < rock.length; k++) rock[k] = rockCnt[k] ? Math.round(clamp(rockAcc[k] / rockCnt[k], 0, 1) * 255) : 0;
  return {M: ML, hm: ov, lo, hi, rock, info: {count: T, resolution: R, metres_per_pixel: +mOut.toFixed(4), grid: G, folder: 'heightmap_tiles', file_pattern: 'tile_{x}_{z}.png', x_axis: 'west → east', z_axis: 'z = 0 is the northern row', format: 'png16', shared_edges: true, detail: AMPSET.detail, erosion: AMPSET.erosion}};
}
async function exportFiles(opt, progress = () => {}){
  saveActive();
  const target = normalizeExportTarget(opt.target ?? docs.world.exportTarget);
  opt = exportOptionsForTarget(opt, target);
  const files = []; const reg = isRegion();
  const W = docs.world; const mppW = W.km * 1000 / W.N;
  const title = reg ? `${W.name} — ${meta.name}` : meta.name; const base = slug(reg ? `${W.name}_${meta.name}` : meta.name);
  const m = {title, id: active.id, date: new Date().toISOString().slice(0, 10), importer: !!(opt.importer && opt.engine), target, engine: opt.engine, td: opt.td && !reg, project: opt.project, sizeM: meta.km * 1000, regionDirs: opt.regionDirs || null};
  if (reg) m.region = {parent: W.name, origin_m: [+(active.rect.x * mppW).toFixed(1), +(active.rect.y * mppW).toFixed(1)], size_m: +(meta.km * 1000).toFixed(1)};
  if (opt.engine) {
    let M = opt.res, hm, lo = Infinity, hi = -Infinity, rockHi = null, tilesInfo = null;
    if (opt.hires) { const r = await buildHiRes(opt, progress, files); M = r.M; hm = r.hm; lo = r.lo; hi = r.hi; rockHi = r.rock; tilesInfo = r.info; }
    else { progress('Карта высот ' + M + '×' + M + '…'); hm = resampleHeights(M); for (const v of hm) { if (v < lo) lo = v; if (v > hi) hi = v; }
      lo = Math.floor(lo); hi = Math.ceil(hi); if (hi - lo < 1) hi = lo + 1; }
    const u16 = new Uint16Array(M * M); for (let i = 0; i < u16.length; i++) u16[i] = clamp(Math.round((hm[i] - lo) / (hi - lo) * 65535), 0, 65535);
    const r16 = new Uint8Array(M * M * 2); const rv = new DataView(r16.buffer); for (let i = 0; i < u16.length; i++) rv.setUint16(i * 2, u16[i], true);
    files.push({name: `engine/heightmap_${M}.r16`, data: r16});
    files.push({name: `engine/heightmap_${M}_16bit.png`, data: await encodePNG(M, M, 0, 16, u16)});
    progress('Маска скал…');
    const sizeM = meta.km * 1000; const mppO = sizeM / (M - 1); const rock = rockHi || new Uint8Array(M * M);
    if (!rockHi) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const gx = (hm[y * M + Math.min(M - 1, x + 1)] - hm[y * M + Math.max(0, x - 1)]) / (2 * mppO);
      const gy = (hm[Math.min(M - 1, y + 1) * M + x] - hm[Math.max(0, y - 1) * M + x]) / (2 * mppO);
      const deg = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI; rock[y * M + x] = Math.round(smooth((deg - 30) / 15) * 255) * (hm[y * M + x] > 0 ? 1 : 0);
    }
    files.push({name: 'engine/rock_mask.png', data: await encodePNG(M, M, 0, 8, rock)});
    progress('Природная покраска…');
    {
      const c = makeNaturalCanvas(true, true);
      files.push({
        name: 'engine/terrain_color.png',
        data: new Uint8Array(
          await (await new Promise((res) => c.toBlob(res, 'image/png'))).arrayBuffer(),
        ),
      });
    }
    progress('Маски биомов и участков…');
    const res = new Uint8Array(N * N); for (let i = 0; i < res.length; i++) res[i] = resolvedBiome(i);
    const idxRgb = new Uint8Array(N * N * 3); for (let i = 0; i < res.length; i++) { const c = res[i] ? BIOME_RGB[res[i]] : [58, 110, 165]; idxRgb[i*3] = c[0]; idxRgb[i*3+1] = c[1]; idxRgb[i*3+2] = c[2]; }
    files.push({name: 'engine/biome_index.png', data: await encodePNG(N, N, 0, 8, res)});
    files.push({name: 'engine/biome_preview.png', data: await encodePNG(N, N, 2, 8, idxRgb)});
    // soft splats: the same warped, blurred borders as on the map, so the engine blends ground layers instead of cutting them
    const nSplat = Math.ceil((BIOMES.length - 1) / 4); const splats = Array.from({length: nSplat}, () => new Uint8Array(M * M * 4)); const k = (N - 1) / (M - 1);
    bioSync();
    for (let sp = 0; sp < nSplat; sp++) {
      const one = (b) => [b === sp * 4 + 1 ? 255 : 0, b === sp * 4 + 2 ? 255 : 0, b === sp * 4 + 3 ? 255 : 0, b === sp * 4 + 4 ? 255 : 0];
      for (let by = 0; by < N; by += 256) {
        const be = Math.min(N, by + 257), BLs = biomeBlendRect(0, by, N, be, one), bw = N;
        for (let y = Math.ceil(by / k); y < M && y * k < by + 256; y++) { const fy = y * k, y0 = Math.floor(fy), y1 = Math.min(N - 1, y0 + 1), wy = fy - y0;
          for (let x = 0; x < M; x++) { const fx = x * k, x0 = Math.floor(fx), x1 = Math.min(N - 1, x0 + 1), wx = fx - x0, o = (y * M + x) * 4;
            const a = ((y0 - by) * bw + x0) * 4, b2 = ((y0 - by) * bw + x1) * 4, c2 = ((y1 - by) * bw + x0) * 4, d2 = ((y1 - by) * bw + x1) * 4;
            const wa = (1 - wx) * (1 - wy), wb = wx * (1 - wy), wc = (1 - wx) * wy, wd = wx * wy;
            for (let ch = 0; ch < 4; ch++) splats[sp][o + ch] = clamp(Math.round(BLs[a + ch] * wa + BLs[b2 + ch] * wb + BLs[c2 + ch] * wc + BLs[d2 + ch] * wd), 0, 255); } }
      }
    }
    for (let s = 0; s < nSplat; s++) files.push({name: `engine/biome_splat_${s}.png`, data: await encodePNG(M, M, 6, 8, splats[s])});
    if (zones.length) files.push({name: 'engine/zones_mask.png', data: await encodePNG(M, M, 0, 8, rasterZones(M))});
    let lakeIds=null;
    if (lakes.length) {
      // a lake covers only the part of its outline that lies below its level, so the mask keeps only those pixels
      const lm = rasterLakes(M), hm = resampleHeights(M);
      for (let i = 0; i < lm.length; i++) if (lm[i] && !(hm[i] < lakes[lm[i] - 1].level)) lm[i] = 0;
      lakeIds=lm;
      files.push({name: 'engine/lakes_mask.png', data: await encodePNG(M, M, 0, 8, lm)});
    }
    if (vegZones.length) files.push({name: 'engine/vegetation_mask.png', data: await encodePNG(M, M, 0, 8, rasterVeg(M))});
    files.push({name: 'engine/plots_mask.png', data: await encodePNG(M, M, 0, 8, rasterPlots(M))});
    progress('Реки и дороги…');
    const riverMask=rasterLines(rivers,M);
    files.push({name:'engine/rivers_mask.png',data:await encodePNG(M,M,0,8,riverMask)});
    files.push({name:'engine/wetness_mask.png',data:await encodePNG(M,M,0,8,wetnessMap(M,hm,riverMask,lakeIds))});
    files.push({name: 'engine/roads_mask.png', data: await encodePNG(M, M, 0, 8, rasterLines(roads.concat(...towns.map(t => t.streets)), M))});
    if (towns.length) files.push({name: 'engine/buildings_mask.png', data: await encodePNG(M, M, 0, 8, rasterPaths(M, (g, s) => { g.fillStyle = '#fff'; for (const t of towns) for (const b of t.buildings) { g.beginPath(); b.pts.forEach((p, k) => k ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.closePath(); g.fill(); } }))});
    const mpp = mppNow();
    const toW = (x, y) => ({x_m: +(x * mpp).toFixed(2), z_m: +(y * mpp).toFixed(2), u: +(x / N).toFixed(5), v: +(y / N).toFixed(5)});
    const hAt = (x, y) => +elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)].toFixed(2);
    const worldJson = {
      format: 'kartograf-world/2', export_target: target, id: active.id, vertical_scale: vExag(), name: title, exported: new Date().toISOString(),
      world: {width_m: sizeM, depth_m: sizeM, sea_level_m: 0, origin: 'top-left = north-west corner; +x east, +z south; u,v in 0..1'},
      region: m.region || null,
      heightmap: {file: `heightmap_${M}.r16`, png16: `heightmap_${M}_16bit.png`, resolution: M, byte_order: 'little-endian', min_height_m: lo, max_height_m: hi, height_range_m: hi - lo, metres_per_pixel: +mppO.toFixed(3), decode: 'height_m = min_height_m + value / 65535 * height_range_m',
        tiles: tilesInfo, overview: tilesInfo ? 'with tiles this map is a smaller overview of the same terrain; masks and splats share its resolution' : undefined},
      unity: {heightmap_resolution: tilesInfo ? tilesInfo.resolution : M, tiles_per_side: tilesInfo ? tilesInfo.count : 1, terrain_size: [sizeM, hi - lo, sizeM], terrain_position_y: lo},
      biomes: BIOMES.slice(1).map((b, j) => ({index: j + 1, id: b.id, name: tr(b.name), color: b.color, splat_file: `biome_splat_${j >> 2}.png`, splat_channel: 'RGBA'[j & 3], climate: {temp_c: b.T, temp_seasonality_c: b.Tstd, precip_mm: b.P, precip_cv_pct: b.Pcv}, vegetation: vegExport(b.id)})),
      biome_index: {file: 'biome_index.png', resolution: N, note: '0 = water, otherwise biome index'},
      masks: {wetness:'wetness_mask.png',buildings:towns.length?'buildings_mask.png':null, rock: 'rock_mask.png', plots: 'plots_mask.png', rivers: 'rivers_mask.png', roads: 'roads_mask.png', zones: zones.length ? 'zones_mask.png' : null, lakes: lakes.length ? 'lakes_mask.png' : null, vegetation: vegZones.length ? 'vegetation_mask.png' : null, resolution: M},
      plot_types: PLOT_TYPES.map((t, j) => ({value: j + 1, id: t.id, name: tr(t.name)})),
      cliffs: cliffs.map(c => ({height_m: c.height, face_width_m: c.slope, top_reach_m: c.reach, high_side: c.side === 1 ? 'left' : 'right', points: c.pts.map(p => ({...toW(p[0], p[1]), elevation_m: hAt(p[0], p[1])}))})),
      plots: plots.map(p => ({type: p.type, name: p.name, level_m: p.level, flattened: p.flatten, edge: p.wall ? 'wall' : 'slope', polygon: p.pts.map(q => toW(q[0], q[1]))})),
      towns: towns.map(t => ({name: t.name, culture: t.culture, population: t.population, source: t.source, layout:t.options?.layout, boundary:t.outline?.map(q=>toW(...q)),
        buildings: t.buildings.map(b => ({kind: b.kind, storeys: b.storeys, height_m: b.h, roof: b.roof, material: b.material, base_m: +Math.min(...b.pts.map(q => hAt(q[0], q[1]))).toFixed(2), polygon: b.pts.map(q => toW(q[0], q[1]))})),
        streets: t.streets.map(st => ({width_m: st.width, rank: st.rank, bridge:!!st.bridge, polyline: st.pts.map(q => toW(q[0], q[1]))})),
        walls: t.walls.map(w => ({closed: w.closed, thickness_m: w.thick, tower_shape: w.square ? 'square' : 'round', polyline: w.pts.map(q => toW(q[0], q[1])), towers: w.towers.map(q => ({...toW(q[0], q[1]), scale: q[2]}))}))})),
      veg_zones: vegZones.map((z, k) => ({index: k + 1, name: z.name, trees_per_ha: +z.perHa.toFixed(2), species: normSpecies(z.share), grass: +z.grass.toFixed(3), bush: +z.bush.toFixed(3), polygon: z.pts.map(q => toW(q[0], q[1]))})),
      lakes: lakes.map((l, k) => ({index: k + 1, name: l.name, level_m: +l.level.toFixed(2), depth_m: l.depth, polygon: l.pts.map(q => toW(q[0], q[1]))})),
      zones: zones.map((z, k) => { const t = ZONE_TYPES.find(q => q.id === z.type) || ZONE_TYPES[4]; return {index: k + 1, type: z.type, name: z.name, color: t.color, biome: t.biome ? BIOMES[t.biome].id : null, planned_region: !!z.outline, size_km: z.size_km || null, in_mask: !z.outline, polygon: z.pts.map(q => toW(q[0], q[1]))}; }),
      pois: pois.map(p => ({type: p.type, name: p.name, ...toW(p.x, p.y), elevation_m: hAt(p.x, p.y), ...poiParams(p), biome: BIOMES[resolvedBiome(clamp(Math.floor(p.y), 0, N - 1) * N + clamp(Math.floor(p.x), 0, N - 1))].id})),
      rivers: rivers.map(r => Object.assign({width_m: r.width, points: r.pts.map(p => ({...toW(...p),bed_m:hAt(...p)})),
        waterfalls:cascades(r).map(f=>({segment:f.index,drop_m:+f.drop.toFixed(2),top_m:+f.top.toFixed(2),bottom_m:+f.bottom.toFixed(2)}))}, r.kind ? {kind: r.kind, navigable: r.kind === 'navigable', fast: r.kind === 'mountain' || r.kind === 'stream'} : {}, r.km2 ? {basin_km2: r.km2, gradient: r.slope} : {}, r.name ? {name: r.name} : {})),
      roads: roads.map(r => ({width_m: r.width, points: r.pts.map(p => toW(p[0], p[1]))})),
    };
    { const sf = await styleFiles(progress); files.push(...sf.files); worldJson.style = {file: 'style/style.json', id: STYLE.id, base: STYLE.base, name: styleName(STYLE)}; m.style = styleName(STYLE); m.styleKind = sf.json.ground.kind; }
    // every style of the library goes into the archive too; the one in use is style/style.json, the rest are listed here
    const lib = styleLib().filter(s => s.id !== STYLE.id).map(s => styleResolve(s));
    worldJson.styles = [{id: STYLE.id, name: styleName(STYLE), file: 'style/style.json', active: true}].concat(lib.map(s => ({id: s.id, name: styleName(s), file: `style/library/${s.id}.json`, active: false})));
    for (const s of lib) files.push({name: `engine/style/library/${s.id}.json`, data: JSON.stringify(Object.assign({}, s, {name: styleName(s), ground_layers: []}), null, 2)});
    const targetCtx = {resolution: M, sizeM, lo, hi, heightmapFile: `heightmap_${M}.r16`};
    const targetBlock = targetWorldBlock(target, targetCtx);
    if (targetBlock) worldJson.targets = {[target]: targetBlock};
    if(active.caves.length) worldJson.caves=exportCaves();
    files.push({name: 'engine/world.json', data: JSON.stringify(worldJson, null, 2)});
    Object.assign(m, {res: M, hmin: lo, hmax: hi, mpp: mppO.toFixed(2), tiles: tilesInfo});
    m.targetGuide = targetGuide(target, targetCtx, lang());
  }
  if (opt.glb) {
    progress('3D-модель рельефа…');
    const g = await buildGLB(256, 1024); files.push({name: 'engine/terrain_preview.glb', data: g.bytes}); m.glb = true;
  }
  if (m.td) {
    progress('Климатические TIFF…');
    for (const l of buildTD(opt.cells)) files.push({name: `terrain_diffusion/${l.name}.tif`, data: encodeTIFF32(opt.cells, opt.cells, l.data)});
    files.push({name: 'run_terrain_diffusion.bat', data: runBat(opt.model, opt.snr)}); files.push({name: 'tif_to_r16.py', data: TIF_TO_R16});
    Object.assign(m, {cells: opt.cells, model: opt.model, snr: opt.snr});
  }
  if (opt.mu) { // Magna Urbis reads a square 16-bit grey PNG with its metre range and width in a tEXt chunk
    progress('Рельеф для Magna Urbis…'); const M2 = Math.min(1024, N), hm = resampleHeights(M2); let lo = Infinity, hi = -Infinity; for (const v of hm) { if (v < lo) lo = v; if (v > hi) hi = v; }
    lo = Math.floor(lo * 4) / 4; hi = Math.ceil(hi * 4) / 4; if (hi - lo < 1) hi = lo + 1; const u16 = new Uint16Array(M2 * M2); for (let i = 0; i < u16.length; i++) u16[i] = clamp(Math.round((hm[i] - lo) / (hi - lo) * 65535), 0, 65535);
    const widthM = Math.round(clamp(meta.km * 1000, 500, 100000)); m.mu = {res: M2, lo, hi, widthM};
    files.push({name: 'magna_urbis/heightmap.png', data: await encodePNG(M2, M2, 0, 16, u16, 'magna-urbis\0' + JSON.stringify({min: lo, max: hi, width: widthM, units: 'm', seaLevel: 0, source: 'kartograf'}))}); }
  if (m.importer) files.push({name: UNITY_PKG_NAME, data: unityPackage(), store: true});
  if (opt.project) { m.projectName = `${slug(W.name)}.kartograf.json`; files.push({name: m.projectName, data: JSON.stringify(serializeProject())}); }
  files.unshift({name: 'README.md', data: (lang() === 'en' ? readmeEn : readme)(m)});
  return {files, base, reg};
}
// The export archive of the open document. With opt.regions a world also carries every region, each in its own
// folder with its own README: the regions are opened one after another and the document that was open comes back.
async function buildExport(opt, progress = () => {}){
  const rs = opt.regions && !isRegion() ? docs.regions.slice() : [];
  const target = normalizeExportTarget(opt.target ?? docs.world.exportTarget);
  const dirs = rs.map((r, k) => `regions/${String(k + 1).padStart(2, '0')}_${slug(r.name)}`);
  const main = await exportFiles(Object.assign({}, opt, {regionDirs: dirs.length ? dirs : null}), progress), files = main.files;
  if (rs.length) {
    const back = active;
    try {
      for (let k = 0; k < rs.length; k++) {
        activate(rs[k]);
        const sub = await exportFiles(Object.assign({}, opt, {td: false, mu: false, project: false, importer: false, hires: false, regionDirs: null, res: exportTargetResolution(target, {isRegion: true, gridN: N}), target}), (t) => progress(`Регион ${k + 1} из ${rs.length}: ${t}`));
        for (const f of sub.files) files.push(Object.assign({}, f, {name: `${dirs[k]}/${f.name}`}));
      }
    } finally { activate(back); }
  }
  progress('Упаковка…');
  return {blob: await buildZip(files), names: files.map(f => f.name), filename: `${main.base}${main.reg ? '_region' : '_world'}.zip`};
}
// Flat map export shares the feature painters but omits editing handles and HUD.
function mapPicture(town = null) {
  const size = town ? 2048 : N,
    c = document.createElement('canvas');
  c.width = c.height = size;
  const savedCtx = ctx,
    savedCam = {...cam},
    mpp = mppNow();
  try {
    flushBase();
    ctx = c.getContext('2d');
    const box = town ? townBounds(town.outline) : {x: N / 2, y: N / 2, span: N};
    cam.zoom = (size / box.span) * (town ? 0.86 : 1);
    cam.x = size / 2 - box.x * cam.zoom;
    cam.y = size / 2 - box.y * cam.zoom;
    ctx.drawImage(base, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
    if (showStruct || town) {
      for (const rd of roads) drawLine(rd.pts, 'road', rd.width / mpp);
      if ($('townsOn').checked || town) drawTowns();
    }
    if ($('waterOn').checked || town) for (const r of rivers) drawRiverFeature(r, mpp);
    if ((showStruct && $('townsOn').checked) || town) drawBridges(mpp);
    if (!town) drawPoisLayer();
  } finally {
    ctx = savedCtx;
    Object.assign(cam, savedCam);
  }
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
// The project file out of an export archive: the entry whose name ends in .kartograf.json, stored or deflated.
async function projectFromZip(file){
  const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
  const bytes = async (a, n) => new Uint8Array(await file.slice(a, a + n).arrayBuffer());
  const tailAt = Math.max(0, file.size - 66000), tail = await bytes(tailAt, file.size - tailAt); let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Это не архив экспорта Картографа');
  const count = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdAt = u32(tail, e + 16);
  if (cdAt === 0xFFFFFFFF) throw new Error('Архив больше 4 ГБ: распакуйте его и откройте файл .kartograf.json');
  const cd = await bytes(cdAt, cdSize); let p = 0;
  for (let k = 0; k < count && p + 46 <= cd.length; k++) {
    const method = u16(cd, p + 10), csize = u32(cd, p + 20), nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32), at = u32(cd, p + 42);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!/\.kartograf\.json$/.test(name) || name.includes('/')) continue;
    const lh = await bytes(at, 30), dataAt = at + 30 + u16(lh, 26) + u16(lh, 28); let blob = file.slice(dataAt, dataAt + csize);
    if (method === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    else if (method !== 0) throw new Error('Не удалось распаковать файл проекта из архива');
    return JSON.parse(await blob.text());
  }
  throw new Error('В архиве нет файла проекта. При экспорте включите «Положить в архив файл проекта».');
}

/* ================= Detail amplifier =================
   One square tile of a finer grid: bicubic from the map, plus the relief that is smaller than a map pixel (fractal noise
   whose strength follows the local slope: ridged in mountains, gentle on plains, quiet at the coast and under plots),
   then rain and scree at the fine scale. Self-contained, so the same source runs in workers and, as a fallback, here.
   job: n (tile side), ox, oy (tile origin in fine-grid cells, may be fractional), mOut (m per fine cell), gOff (0.5 when
   fine cells are pixel centres, 0 when they are vertices), base (Float32Array bw×bh window of the map from cell bx0,by0),
   m0 (m per map pixel), protect (Uint8Array window or null), seed, detail (×), erosion (×). */
function ampTile(job){
  const {n, ox, oy, mOut, gOff, base, bx0, by0, bw, bh, m0, seed} = job;
  const P = job.protect || null, detK = job.detail == null ? 1 : job.detail, eroK = job.erosion == null ? 1 : job.erosion;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const mk = (s0) => { let s = (s0 >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  // gradient noise, as gradNoise() in the editor
  const rnd0 = mk(seed * 9301 + 49297), p = []; for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd0() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512); for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const GX = new Float32Array(16), GY = new Float32Array(16); for (let k = 0; k < 16; k++) { const a = (k + 0.37) / 16 * Math.PI * 2; GX[k] = Math.cos(a); GY[k] = Math.sin(a); }
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const h00 = perm[X + perm[Y]] & 15, h10 = perm[X + 1 + perm[Y]] & 15, h01 = perm[X + perm[Y + 1]] & 15, h11 = perm[X + 1 + perm[Y + 1]] & 15;
    const a = GX[h00] * xf + GY[h00] * yf, b = GX[h10] * (xf - 1) + GY[h10] * yf, c = GX[h01] * xf + GY[h01] * (yf - 1), d = GX[h11] * (xf - 1) + GY[h11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.4;
  };
  // slope of the map (tan) per window cell
  const B = base, S = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const gx = (B[y * bw + Math.min(bw - 1, x + 1)] - B[y * bw + Math.max(0, x - 1)]) / (2 * m0), gy = (B[Math.min(bh - 1, y + 1) * bw + x] - B[Math.max(0, y - 1) * bw + x]) / (2 * m0);
    S[y * bw + x] = Math.sqrt(gx * gx + gy * gy);
  }
  const cub = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const bil = (A, u, v) => { u = clamp(u, 0, bw - 1.0001); v = clamp(v, 0, bh - 1.0001); const xi = u | 0, yi = v | 0, fx = u - xi, fy = v - yi, i = yi * bw + xi;
    return (A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + bw] * (1 - fx) + A[i + bw + 1] * fx) * fy; };
  const lam0 = 3 * m0, oct = []; for (let l = lam0; l >= 2.4 * mOut && oct.length < 8; l /= 2) oct.push(l);
  const aExp = oct.map(l => Math.pow(l / lam0, 0.85));
  const H = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const Y = (oy + y + gOff) * mOut, v = Y / m0 - 0.5 - by0, yi = Math.floor(v), ty = v - yi;
    const r0 = clamp(yi - 1, 0, bh - 1) * bw, r1 = clamp(yi, 0, bh - 1) * bw, r2 = clamp(yi + 1, 0, bh - 1) * bw, r3 = clamp(yi + 2, 0, bh - 1) * bw;
    for (let x = 0; x < n; x++) {
      const X = (ox + x + gOff) * mOut, u = X / m0 - 0.5 - bx0, xi = Math.floor(u), tx = u - xi;
      const c0 = clamp(xi - 1, 0, bw - 1), c1 = clamp(xi, 0, bw - 1), c2 = clamp(xi + 1, 0, bw - 1), c3 = clamp(xi + 2, 0, bw - 1);
      let h = cub(cub(B[r0 + c0], B[r0 + c1], B[r0 + c2], B[r0 + c3], tx), cub(B[r1 + c0], B[r1 + c1], B[r1 + c2], B[r1 + c3], tx),
        cub(B[r2 + c0], B[r2 + c1], B[r2 + c2], B[r2 + c3], tx), cub(B[r3 + c0], B[r3 + c1], B[r3 + c2], B[r3 + c3], tx), ty);
      if (oct.length && detK > 0) {
        const s = bil(S, u, v), ridge = smooth((s - 0.18) / 0.35), a0 = (0.075 * Math.min(s, 1.6) + 0.004) * lam0;
        let d = 0;
        for (let k = 0; k < oct.length; k++) {
          const nv = n2(X / oct[k] + k * 17.13, Y / oct[k] - k * 9.71), r = 1 - Math.abs(nv);
          d += a0 * aExp[k] * ((1 - ridge) * nv + ridge * (r * r * 2 - 0.85));
        }
        let amp = detK * (P ? 1 - bil(P, u, v) / 255 : 1);
        if (h < 0) amp *= 0.35;
        amp *= clamp(Math.abs(h) / (a0 * 1.6 + 1), 0.15, 1); // coastlines stay where they were drawn
        h += d * amp;
      }
      H[y * n + x] = h;
    }
  }
  if (eroK > 0) {
    // rain at the fine scale: droplets in cell units, so the result does not depend on metres per cell
    const inv = 1 / mOut, rnd = mk((Math.floor(ox * 7.31) * 73856093) ^ (Math.floor(oy * 3.17) * 19349663) ^ (seed * 83492791)), life = 44;
    const capF = 4, minCap = 0.01, erodeS = 0.15 + 0.5 * 0.5, depS = 0.3, evap = 0.012, grav = 4, inertia = 0.05;
    const offs = [], wts = []; let sw = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const dd = Math.hypot(dx, dy); if (dd <= 2) { offs.push(dx, dy); wts.push(1 - dd / 2); sw += 1 - dd / 2; } }
    for (let k = 0; k < wts.length; k++) wts[k] /= sw;
    const count = Math.round(n * n * 0.32 * eroK);
    for (let dr = 0; dr < count; dr++) {
      let px = rnd() * (n - 2), py = rnd() * (n - 2), dirX = 0, dirY = 0, speed = 1, water = 1, sed = 0;
      for (let st = 0; st < life; st++) {
        const nx = px | 0, ny = py | 0, fx = px - nx, fy = py - ny, i = ny * n + nx;
        const hNW = H[i] * inv, hNE = H[i + 1] * inv, hSW = H[i + n] * inv, hSE = H[i + n + 1] * inv;
        if (hNW < 0 && hNE < 0 && hSW < 0 && hSE < 0) break;
        const gx = (hNE - hNW) * (1 - fy) + (hSE - hSW) * fy, gy = (hSW - hNW) * (1 - fx) + (hSE - hNE) * fx;
        const h0 = hNW * (1 - fx) * (1 - fy) + hNE * fx * (1 - fy) + hSW * (1 - fx) * fy + hSE * fx * fy;
        dirX = dirX * inertia - gx * (1 - inertia); dirY = dirY * inertia - gy * (1 - inertia);
        const len = Math.sqrt(dirX * dirX + dirY * dirY); if (len < 1e-9) break; dirX /= len; dirY /= len;
        px += dirX; py += dirY; if (px < 0 || py < 0 || px >= n - 1 || py >= n - 1) break;
        const mx = px | 0, my = py | 0, qx = px - mx, qy = py - my, j = my * n + mx;
        const h1 = (H[j] * (1 - qx) * (1 - qy) + H[j + 1] * qx * (1 - qy) + H[j + n] * (1 - qx) * qy + H[j + n + 1] * qx * qy) * inv, dh = h1 - h0;
        const cap = Math.max(-dh * speed * water * capF, minCap);
        if (sed > cap || dh > 0) {
          const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * depS; sed -= amt; const a = amt * mOut;
          H[i] += a * (1 - fx) * (1 - fy); H[i + 1] += a * fx * (1 - fy); H[i + n] += a * (1 - fx) * fy; H[i + n + 1] += a * fx * fy;
        } else {
          const amt = Math.min((cap - sed) * erodeS, -dh, Math.max(0, h0 - 0.3 * inv));
          for (let k = 0; k < wts.length; k++) { const xx = nx + offs[k * 2], yy = ny + offs[k * 2 + 1]; if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue; const wa = amt * wts[k]; H[yy * n + xx] -= wa * mOut; sed += wa; }
        }
        speed = Math.sqrt(Math.max(0, speed * speed - dh * grav)); water *= 1 - evap;
      }
    }
    // scree: slopes steeper than ~42° shed material
    const talus = 0.9 * mOut;
    for (let it = 0; it < 2; it++) for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
      const i = y * n + x;
      for (let q = 0; q < 2; q++) { const j = q ? i + n : i + 1, d = H[i] - H[j], ad = d < 0 ? -d : d; if (ad > talus) { const mv = (ad - talus) * 0.25; if (d > 0) { H[i] -= mv; H[j] += mv; } else { H[i] += mv; H[j] -= mv; } } }
    }
    const src = H.slice();
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x;
      const avg = (src[i - 1] + src[i + 1] + src[i - n] + src[i + n]) * 0.125 + (src[i - n - 1] + src[i - n + 1] + src[i + n - 1] + src[i + n + 1]) * 0.0625 + src[i] * 0.25;
      H[i] = src[i] + (avg - src[i]) * 0.3; }
  }
  return H;
}

/* Worker pool for ampTile. Falls back to the page's own thread when workers are not allowed here. */
const AMP = {workers: [], busy: [], queue: [], ok: null, url: null};
function ampInit(){
  if (AMP.ok !== null) return AMP.ok;
  try {
    const src = 'const ampTile = ' + ampTile.toString() + ';\nonmessage = (e) => { const H = ampTile(e.data); postMessage(H, [H.buffer]); };';
    AMP.url = URL.createObjectURL(new Blob([src], {type: 'text/javascript'}));
    const W = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 8);
    for (let k = 0; k < W; k++) { const w = new Worker(AMP.url); w.onmessage = (e) => ampDone(k, e.data); w.onerror = (e) => { e.preventDefault && e.preventDefault(); ampBroken(); }; AMP.workers.push(w); AMP.busy.push(null); }
    AMP.ok = true;
  } catch { AMP.ok = false; }
  return AMP.ok;
}
function ampBroken(){
  if (AMP.ok === false) return; AMP.ok = false;
  const pend = AMP.busy.filter(Boolean).concat(AMP.queue); AMP.queue = []; AMP.busy = AMP.busy.map(() => null);
  for (const w of AMP.workers) { try { w.terminate(); } catch {} } AMP.workers = [];
  for (const t of pend) setTimeout(() => { try { t.res(ampTile(t.job)); } catch (e) { t.rej(e); } }, 0);
}
function ampRun(job){
  if (!ampInit()) return new Promise((res, rej) => setTimeout(() => { try { res(ampTile(job)); } catch (e) { rej(e); } }, 0));
  return new Promise((res, rej) => { AMP.queue.push({job, res, rej}); ampPump(); });
}
function ampPump(){
  for (let k = 0; k < AMP.workers.length; k++) {
    if (AMP.busy[k] || !AMP.queue.length) continue;
    const t = AMP.queue.shift(); AMP.busy[k] = t;
    // the worker gets copies: the job stays whole here in case workers turn out to be blocked and it runs on this thread
    const msg = Object.assign({}, t.job, {base: t.job.base.slice(), protect: t.job.protect ? t.job.protect.slice() : null});
    AMP.workers[k].postMessage(msg, [msg.base.buffer].concat(msg.protect ? [msg.protect.buffer] : []));
  }
}
function ampDone(k, H){ const t = AMP.busy[k]; AMP.busy[k] = null; if (t) t.res(H); ampPump(); }
function ampCancel(filter){ AMP.queue = AMP.queue.filter(t => { if (filter(t.job)) { t.rej(new Error('cancelled')); return false; } return true; }); }

// a job over fine cells [ox, ox+n) × [oy, oy+n) of a grid with mOut metres per cell
const AMPSET = {detail: 1, erosion: 1};
function ampJob(ox, oy, n, mOut, gOff, protect, extra){
  const m0 = mppNow();
  const u0 = (ox + gOff) * mOut / m0 - 0.5, u1 = (ox + n + gOff) * mOut / m0 - 0.5, v0 = (oy + gOff) * mOut / m0 - 0.5, v1 = (oy + n + gOff) * mOut / m0 - 0.5;
  const bx0 = Math.floor(u0) - 2, by0 = Math.floor(v0) - 2, bw = Math.ceil(u1) - bx0 + 4, bh = Math.ceil(v1) - by0 + 4;
  const base = new Float32Array(bw * bh), pr = protect ? new Uint8Array(bw * bh) : null;
  for (let y = 0; y < bh; y++) { const sy = clamp(by0 + y, 0, N - 1); for (let x = 0; x < bw; x++) { const sx = clamp(bx0 + x, 0, N - 1); base[y * bw + x] = elev[sy * N + sx]; if (pr) pr[y * bw + x] = protect[sy * N + sx]; } }
  return Object.assign({n, ox, oy, mOut, gOff, base, bx0, by0, bw, bh, m0, protect: pr, seed: (meta.seed * 2654435761) >>> 0 || 1, detail: AMPSET.detail, erosion: AMPSET.erosion}, extra || {});
}
// cells the editor should not roughen: plots (levelled ground) and roads
function protectRaster(){
  const c = document.createElement('canvas'); c.width = N; c.height = N; const g = c.getContext('2d'); const mpp = mppNow();
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const pl of plots.concat(towns.filter((t) => t.outline).map((t) => ({pts: t.outline})))) {
    g.beginPath();
    pl.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  }
  // cliffs and canyons are protected too: export-time detail must not soften hand-made rock
  for (const cl of cliffs) { g.lineWidth = Math.max(2, (cl.reach || 40) / mpp); g.beginPath(); cl.pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
  for (const cn of canyons) { if (!cn.course) continue; g.lineWidth = Math.max(2, (cn.top || 200) / mpp); g.beginPath(); cn.course.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
  for (const rd of roads.concat(...towns.map(t => t.streets || []))) { g.lineWidth = Math.max(1, (rd.width + 6) / mpp); g.beginPath(); rd.pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
  const d = g.getImageData(0, 0, N, N).data, out = new Uint8Array(N * N); let any = false; for (let i = 0; i < N * N; i++) { out[i] = d[i * 4]; if (out[i]) any = true; }
  return any ? out : null;
}

/* Seamless amplification of the whole map onto a G×G grid. Square tiles (core P, margin m) are amplified in parallel and
   blended with partition-of-unity weights over 2m-wide overlaps, so neighbouring erosion meets without a seam.
   Rows leave top to bottom through onRow(y, row) — the row is a view that is reused, copy what you keep. */
async function ampStream({G, mOut, gOff, onRow, onProgress, cancelled}){
  const P = 448, m = 40, E = P + 2 * m, K = Math.ceil(G / P), protect = protectRaster();
  const F = new Float32Array(G * (P + 2 * m));
  const w1 = (u, c0, c1) => { let w = 1; if (c0 > 0) w = Math.min(w, clamp((u - (c0 - m) + 0.5) / (2 * m), 0, 1)); if (c1 < G) w = Math.min(w, clamp((c1 + m - u - 0.5) / (2 * m), 0, 1)); return w; };
  for (let k = 0; k < K; k++) {
    const fy0 = k * P - m, kc0 = k * P, kc1 = Math.min(G, kc0 + P), wy = new Float32Array(E);
    for (let yy = 0; yy < E; yy++) { const y = fy0 + yy; wy[yy] = y < 0 || y >= G ? 0 : w1(y, kc0, kc1); }
    const jobs = [];
    for (let j = 0; j < K; j++) {
      const ox = j * P - m, jc0 = j * P, jc1 = Math.min(G, jc0 + P);
      jobs.push(ampRun(ampJob(ox, fy0, E, mOut, gOff, protect)).then(H => {
        const wx = new Float32Array(E); for (let xx = 0; xx < E; xx++) { const x = ox + xx; wx[xx] = x < 0 || x >= G ? 0 : w1(x, jc0, jc1); }
        for (let yy = 0; yy < E; yy++) { const a = wy[yy]; if (a <= 0) continue; const row = yy * G, hr = yy * E;
          for (let xx = 0; xx < E; xx++) { const b = wx[xx]; if (b > 0) F[row + ox + xx] += a * b * H[hr + xx]; } }
      }));
    }
    await Promise.all(jobs);
    if (cancelled && cancelled()) throw new Error('cancelled');
    const last = k === K - 1 ? G : (k + 1) * P - m;
    for (let y = Math.max(0, fy0); y < last; y++) await onRow(y, F.subarray((y - fy0) * G, (y - fy0 + 1) * G));
    if (k < K - 1) { const keep = last - fy0; F.copyWithin(0, keep * G); F.fill(0, (P + 2 * m - keep) * G); }
    if (onProgress) onProgress(k + 1, K);
  }
}

/* ---------- detail preview: the visible window amplified to screen resolution, so erosion shows when zoomed in ---------- */
const DP = {img: null, rect: null, ver: -1, view: '', doc: null, timer: 0, gen: 0, busy: false, want: null};
let editVer = 0;
function dpWanted(){
  if (CT.detail === false || inSketch() || !['map', 'relief', 'height'].includes(view) || genBusy) return null;
  const dpr = window.devicePixelRatio || 1; if (cam.zoom * dpr < 2.2) return null;
  const r = cv.getBoundingClientRect(); const [mx0, my0] = toMap(0, 0), [mx1, my1] = toMap(r.width, r.height);
  const x0 = clamp(mx0, 0, N), y0 = clamp(my0, 0, N), x1 = clamp(mx1, 0, N), y1 = clamp(my1, 0, N); if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  let L = Math.max(x1 - x0, y1 - y0); const s = Math.min(32, cam.zoom * dpr, 1800 / L);
  if (s < 1.6) return null;
  return {x: x0, y: y0, L, s, n: Math.ceil(L * s)};
}
function dpSchedule(){ clearTimeout(DP.timer); DP.timer = setTimeout(dpCompute, 260); }
async function dpCompute(){
  const w = dpWanted(); if (!w) { DP.img = null; return; }
  if (DP.img && DP.ver === editVer && DP.view === view && DP.doc === active && DP.rect && Math.abs(DP.rect.x - w.x) < 0.5 && Math.abs(DP.rect.y - w.y) < 0.5 && Math.abs(DP.rect.s - w.s) < 0.01 && DP.rect.L >= w.L - 0.5) return;
  if (DP.busy) { DP.want = true; return; }
  DP.busy = true; const gen = ++DP.gen, ver = editVer, vw = view, doc = active, m0 = mppNow(), mOut = m0 / w.s;
  try {
    const H = await ampRun(ampJob(w.x * w.s, w.y * w.s, w.n, mOut, 0.5, null, {preview: true}));
    if (gen !== DP.gen || ver !== editVer || doc !== active || vw !== view) return;
    DP.img = shadeDetail(H, w.n, mOut, w, vw); DP.rect = w; DP.ver = ver; DP.view = vw; DP.doc = doc; needsDraw = true;
  } catch {} finally { DP.busy = false; if (DP.want) { DP.want = false; dpSchedule(); } }
}
// colour a fine tile the way the current view colours the map
function shadeDetail(H, n, cs, w, vmode){
  const showLakes = $('waterOn').checked && lakeLvl && vmode !== 'height';
  const img = new ImageData(n, n), d = img.data;
  const bx0 = Math.max(0, Math.floor(w.x) - 1), by0 = Math.max(0, Math.floor(w.y) - 1), bx1 = Math.min(N, Math.ceil(w.x + w.L) + 2), by1 = Math.min(N, Math.ceil(w.y + w.L) + 2), bw = bx1 - bx0, bh = by1 - by0;
  // biome colour between map pixels: bilinear over the land neighbours only
  const col = [0, 0, 0, 0], colAt = (u, v) => {
    u = clamp(u, 0, bw - 1); v = clamp(v, 0, bh - 1); const xi = Math.min(bw - 2, Math.floor(u)), yi = Math.min(bh - 2, Math.floor(v)), fx = clamp(u - xi, 0, 1), fy = clamp(v - yi, 0, 1);
    let ws = 0; col[0] = col[1] = col[2] = col[3] = 0;
    for (let q = 0; q < 4; q++) { const o = ((yi + (q >> 1)) * bw + xi + (q & 1)) * 4; if (BL[o] + BL[o + 1] + BL[o + 2] === 0) continue; const wq = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy) + 1e-6;
      col[0] += BL[o] * wq; col[1] += BL[o + 1] * wq; col[2] += BL[o + 2] * wq; col[3] += BL[o + 3] * wq; ws += wq; }
    if (ws > 0) { col[0] /= ws; col[1] /= ws; col[2] /= ws; col[3] /= ws; } return ws > 0; };
  bioSync(); const BL = vmode === 'height' ? null : biomeBlendRect(bx0, by0, bx1, by1, vmode === 'relief' ? blendNat : blendMap);
  const ex = cs > 20 ? 2.3 : cs > 4 ? 1.4 : 1.05, k3 = Math.max(2, Math.round(30 / cs)), lnDeep = Math.log(1 + 3000 / 30);
  for (let y = 0; y < n; y++) {
    const yu = Math.max(0, y - 1) * n, yd = Math.min(n - 1, y + 1) * n, yr = y * n, yu3 = Math.max(0, y - k3) * n, yd3 = Math.min(n - 1, y + k3) * n;
    const bv = w.y + (y + 0.5) / w.s - 0.5 - by0;
    for (let x = 0; x < n; x++) {
      const i = yr + x;
      let h=H[i];
      if (showLakes) {
        const x0=clamp(Math.floor(w.x+(x+0.5)/w.s),0,N-1), y0=clamp(Math.floor(w.y+(y+0.5)/w.s),0,N-1);
        const lv=lakeLvl[y0*N+x0];
        if(h<lv)h-=lv;
      }
      const gx = (H[yr + Math.min(n - 1, x + 1)] - H[yr + Math.max(0, x - 1)]) / (2 * cs), gy = (H[yd + x] - H[yu + x]) / (2 * cs);
      const nx = -gx * ex, ny = -gy * ex, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const key = Math.max(0, (-0.5 * nx - 0.5 * ny + 0.707) * inv) / 0.707, fill = Math.max(0, (0.45 * nx - 0.35 * ny + 0.82) * inv);
      const slope = Math.atan(Math.hypot(gx, gy)) * 57.2958;
      let r, g, b;
      if (vmode === 'height') {
        if (CT.hmode === 'grey') { const v = clamp((h + HR.deep) / (HR.top + HR.deep), 0, 1) * 235 + 10, mm = clamp(0.82 + 0.18 * key, 0.6, 1.1); r = g = b = v * mm; }
        else { const hq = CT.hmode === 'bands' ? (Math.floor(h / CT.step) + 0.5) * CT.step : h, o = hypsoAt(hq), mm = clamp(0.74 + 0.3 * key, 0.6, 1.14); r = HB[o] * mm; g = HB[o + 1] * mm; b = HB[o + 2] * mm; }
      } else if (h < 0) {
        if (vmode === 'relief') { const dep = -h, t1 = smooth(dep / (10 + cs * 0.12)), t2 = smooth(Math.log(1 + dep / 30) / lnDeep); r = lerp(lerp(104, 40, t1), 13, t2); g = lerp(lerp(192, 118, t1), 40, t2); b = lerp(lerp(192, 156, t1), 82, t2); const mm = 0.94 + 0.08 * key * (1 - t2); r *= mm; g *= mm; b *= mm; }
        else { const k = hypsoIndex(h), mm = 0.93 + 0.07 * key; r = HYPSO[k] * mm; g = HYPSO[k + 1] * mm; b = HYPSO[k + 2] * mm; }
      } else {
        let c0, c1, c2, pf;
        if (colAt(w.x + (x + 0.5) / w.s - 0.5 - bx0, bv)) { c0 = col[0]; c1 = col[1]; c2 = col[2]; pf = col[3]; } else { const c = vmode === 'relief' ? NAT_RGB[7] : BIOME_RGB[7]; c0 = c[0]; c1 = c[1]; c2 = c[2]; pf = 0; }
        if (vmode === 'map') {
          // the same look as the map view at normal zoom, just with the fine relief
          const shade = ((-0.5 * nx - 0.5 * ny + 0.7071) * inv) / 0.7071, mm = clamp(0.42 + 0.62 * shade, 0.32, 1.28), k = hypsoIndex(h), t = 0.28 + 0.27 * pf;
          r = lerp(HYPSO[k], c0, t); g = lerp(HYPSO[k + 1], c1, t); b = lerp(HYPSO[k + 2], c2, t);
          const rk = smooth((Math.hypot(gx, gy) - 0.55) / 0.5) * 0.85; if (rk > 0) { r = lerp(r, 128, rk); g = lerp(g, 120, rk); b = lerp(b, 112, rk); }
          r *= mm; g *= mm; b *= mm;
          const hl = H[yr + Math.max(0, x - 1)], hr2 = H[yr + Math.min(n - 1, x + 1)]; if (hl < 0 || hr2 < 0 || H[yu + x] < 0 || H[yd + x] < 0) { r *= 0.62; g *= 0.62; b *= 0.62; }
          const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; continue;
        }
        r = c0; g = c1; b = c2;
        const scree = smooth((slope - 25) / 12) * 0.45, rock = smooth((slope - 36) / 12);
        if (scree > 0) { r = lerp(r, 128, scree); g = lerp(g, 112, scree); b = lerp(b, 88, scree); }
        if (rock > 0) { r = lerp(r, 112, rock); g = lerp(g, 105, rock); b = lerp(b, 97, rock); }
        const nb = (H[yr + Math.max(0, x - k3)] + H[yr + Math.min(n - 1, x + k3)] + H[yu3 + x] + H[yd3 + x]) * 0.25, hollow = clamp((nb - h) / (cs * 1.5 + 4), -1, 1);
        const L = (0.2 + 0.74 * key + 0.1 * fill + 0.12 * inv) * (1 - 0.13 * Math.max(0, hollow) + 0.06 * Math.max(0, -hollow));
        r *= L * 1.06; g *= L * 1.04; b *= L * 1.02;
      }
      const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  const c = document.createElement('canvas'); c.width = n; c.height = n; c.getContext('2d').putImageData(img, 0, 0); return c;
}
function drawDetail(){
  const w = dpWanted();
  if (!w) return;
  if (DP.img && DP.ver === editVer && DP.view === view && DP.doc === active) {
    const q = DP.rect; ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(DP.img, cam.x + q.x * cam.zoom, cam.y + q.y * cam.zoom, q.n / q.s * cam.zoom, q.n / q.s * cam.zoom); ctx.restore();
  }
  const q = DP.rect;
  if (!DP.img || DP.ver !== editVer || DP.view !== view || DP.doc !== active || !q || Math.abs(q.x - w.x) > 0.5 || Math.abs(q.y - w.y) > 0.5 || Math.abs(q.s - w.s) > 0.01) dpSchedule();
}

/* ---------- grid upscale: the same amplifier, written back into the map at twice the resolution ---------- */
function scaleFeatures(d, f){
  const P = (pts) => pts && pts.forEach(p => { p[0] *= f; p[1] *= f; });
  for (const l of [d.rivers, d.roads, d.cliffs, d.plots, d.zones, d.lakes, d.vegZones]) (l || []).forEach(o => P(o.pts));
  (d.canyons || []).forEach(c => P(c.course));
  (d.pois || []).forEach(p => { p.x *= f; p.y *= f; });
  (d.towns || []).forEach((t) => {
    P(t.outline);
    (t.buildings || []).forEach((b) => P(b.pts));
    (t.streets || []).forEach((s) => P(s.pts));
    (t.walls || []).forEach((w) => {
      P(w.pts);
      (w.towers || []).forEach((q) => {
        q[0] *= f;
        q[1] *= f;
      });
    });
    if (t.x != null) {
      t.x *= f;
      t.y *= f;
    }
  });
  (d.proposals || []).forEach(pr => { const it = pr.item; if (!it) return; if (it.pts) P(it.pts); if (it.x != null) { it.x *= f; it.y *= f; } });
  if (d.sketch) { (d.sketch.land || []).forEach(l => P(l.pts)); (d.sketch.lines || []).forEach(l => P(l.pts)); (d.sketch.marks || []).forEach(m => { m.x *= f; m.y *= f; if (m.r) m.r *= f; }); }
  if (d.ref) { d.ref.x *= f; d.ref.y *= f; d.ref.w *= f; d.ref.h *= f; }
}
async function upscaleGrid(){
  if (isRegion() || N >= 4096 || genBusy) return;
  const G = N * 2, m0 = mppNow(), mOut = m0 / 2, out = new Float32Array(G * G); genBusy = true;
  const say = (t) => { const el = $('upProg'); if (el) el.textContent = t; };
  try {
    say('Детализация…');
    await ampStream({G, mOut, gOff: 0.5, onRow: (y, row) => { out.set(row, y * G); }, onProgress: (k, K) => { say(`Детализация: ${Math.round(k / K * 100)}%`); busyShow('Сетка ×2: добавляю детали', k / K, false); }});
    const b2 = new Uint8Array(G * G); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) b2[y * G + x] = biome[(y >> 1) * N + (x >> 1)];
    saveActive(); scaleFeatures(active, 2); for (const r of docs.regions) { r.rect.x *= 2; r.rect.y *= 2; r.rect.size *= 2; }
    active.N = G; active.elev = out; active.biome = b2; const d = active; active = null; activate(d);
    scheduleSave(); toast(`Сетка ${G} × ${G}: ${fmtLen(mppNow())} на пиксель`);
  } catch (e) { toast('Не удалось: ' + (e && e.message || e)); }
  finally { genBusy = false; busyHide(); say(''); needsDraw = true; }
}

