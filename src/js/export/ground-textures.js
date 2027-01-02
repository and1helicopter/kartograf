/* ================= Ground textures for the engine, made for the style ================= */
// Seamless tiles (albedo + normal) for every ground layer. Periodic noise keeps them tiling; the style decides the
// kind: natural detail, painted blotches and strokes, flat fills, pixel art with a few shades, or cel fills with marks.
const GROUND_LAYERS = [
  ['glacier', 'snow', 9],
  ['tundra', 'grass', 5],
  ['taiga', 'forest', 5],
  ['mixed', 'forest', 5],
  ['broadleaf', 'forest', 5],
  ['steppe', 'grass', 5],
  ['medit', 'grass', 5],
  ['desert', 'sand', 7],
  ['savanna', 'grass', 5],
  ['jungle', 'forest', 5],
  ['swamp', 'mud', 5],
  ['alpine', 'grass', 5],
  ['meadow', 'grass', 5],
  ['seabed', 'sand', 8],
  ['rock', 'rock', 12],
  ['riverbed', 'gravel', 2.5],
  ['road', 'dirt', 4],
  ['plot', 'dirt', 4],
];
const GROUND_SMOOTH = {
  snow: 0.28,
  grass: 0.05,
  forest: 0.05,
  sand: 0.04,
  rock: 0.12,
  gravel: 0.2,
  dirt: 0.06,
  mud: 0.3,
};
function texHash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// value noise on a lattice that wraps every P cells: sampled over 0..1 it tiles
function pNoise(u, v, P, s) {
  const x = u * P,
    y = v * P,
    xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const w = (a) => ((a % P) + P) % P,
    x0 = w(xi),
    x1 = w(xi + 1),
    y0 = w(yi),
    y1 = w(yi + 1);
  const a = texHash(x0, y0, s),
    b = texHash(x1, y0, s),
    c = texHash(x0, y1, s),
    d = texHash(x1, y1, s);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
// the same with its own period along each axis (stretched noise for strokes); u, v may be any integer mix of the tile's axes
function pNoise2(u, v, Px, Py, s) {
  const x = u * Px,
    y = v * Py,
    xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % Px) + Px) % Px,
    x1 = (((xi + 1) % Px) + Px) % Px,
    y0 = ((yi % Py) + Py) % Py,
    y1 = (((yi + 1) % Py) + Py) % Py;
  const a = texHash(x0, y0, s),
    b = texHash(x1, y0, s),
    c = texHash(x0, y1, s),
    d = texHash(x1, y1, s);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
function pFbm(u, v, P, oct, s) {
  let t = 0,
    a = 1,
    n = 0;
  for (let o = 0; o < oct; o++) {
    t += pNoise(u, v, P << o, s + o * 101) * a;
    n += a;
    a *= 0.5;
  }
  return t / n;
}
// distance to the nearest of a jittered, wrapping grid of points (pebbles, cells)
function pCells(u, v, P, s) {
  const x = u * P,
    y = v * P,
    xi = Math.floor(x),
    yi = Math.floor(y);
  let d1 = 9,
    d2 = 9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i,
        cy = yi + j,
        wx = ((cx % P) + P) % P,
        wy = ((cy % P) + P) % P;
      const px = cx + texHash(wx, wy, s),
        py = cy + texHash(wx, wy, s + 7),
        d = Math.hypot(px - x, py - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  return [d1, d2];
}
function groundTexture(id, kind, hexCol, st) {
  const S = clamp(+st.ground.res || 256, 8, 2048) | 0,
    gk = st.ground.kind,
    C = hex(hexCol),
    seed = id.length * 977 + id.charCodeAt(0) * 31;
  const alb = new Uint8Array(S * S * 4),
    H = new Float32Array(S * S),
    sm = Math.round((GROUND_SMOOTH[kind] || 0.05) * 255);
  const put = (i, r, g, b) => {
    alb[i * 4] = clamp(Math.round(r), 0, 255);
    alb[i * 4 + 1] = clamp(Math.round(g), 0, 255);
    alb[i * 4 + 2] = clamp(Math.round(b), 0, 255);
    alb[i * 4 + 3] = sm;
  };
  const cool = (k) => [C[0] * k * 0.94, C[1] * k * 0.98, C[2] * k * 1.08],
    warm = (k) => [C[0] * k * 1.06, C[1] * k * 1.02, C[2] * k * 0.92];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S,
        i = y * S + x;
      let k = 1,
        h = 0.5,
        rgb = null;
      if (gk === 'flat') {
        k = 0.98 + 0.04 * pNoise(u, v, 3, seed);
        h = 0.5;
      } else if (gk === 'pixel') {
        let t = pFbm(u, v, 4, 2, seed) * 0.7 + texHash(x, y, seed) * 0.3;
        if (kind === 'grass' || kind === 'forest')
          t += texHash(x, y >> 1, seed + 3) > 0.86 ? 0.25 : 0;
        if (kind === 'rock')
          t -= pCells(u, v, 5, seed)[1] - pCells(u, v, 5, seed)[0] < 0.08 ? 0.35 : 0;
        if (kind === 'sand') t += texHash(x, y, seed + 9) > 0.93 ? 0.3 : 0;
        const q = clamp(
          Math.floor((t + (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.25) * 4),
          0,
          3,
        );
        k = [0.74, 0.88, 1, 1.12][q];
        h = q / 3;
      } else if (gk === 'painted') {
        // soft blotches of three tones blended wide, with long diagonal strokes on top: paint, not camouflage
        const bl = pFbm(u, v, 2, 3, seed),
          sw =
            pNoise2(u + v, u - v, 28, 6, seed + 5) * 0.55 +
            pNoise2(u + v, u - v, 56, 12, seed + 11) * 0.45;
        const t = bl * 0.55 + sw * 0.45,
          a = smooth((t - 0.3) / 0.32),
          b = smooth((t - 0.56) / 0.3);
        const d = cool(0.82),
          m = C,
          l = warm(1.12);
        rgb = [
          lerp(lerp(d[0], m[0], a), l[0], b),
          lerp(lerp(d[1], m[1], a), l[1], b),
          lerp(lerp(d[2], m[2], a), l[2], b),
        ];
        if (kind === 'rock') {
          const c = pCells(u, v, 4, seed),
            e = smooth((c[1] - c[0]) / 0.12);
          rgb = rgb.map((q) => q * (0.8 + 0.25 * e));
        }
        h = t;
      } else if (gk === 'cel') {
        k = 1;
        h = 0.5;
        if (kind === 'rock') {
          const c = pCells(u, v, 4, seed);
          k = texHash(Math.floor(c[0] * 4), Math.floor(u * 4 + v * 3), seed) > 0.5 ? 1.08 : 0.9;
        }
        if (kind === 'snow') k = 0.97 + 0.05 * (pNoise(u, v, 3, seed) > 0.6 ? 1 : 0);
        if (kind === 'mud') k = pNoise(u, v, 4, seed) > 0.58 ? 0.82 : 1;
      } else {
        // natural
        const n = pFbm(u, v, 4, 4, seed);
        h = n;
        if (kind === 'grass') k = 0.84 + 0.28 * n + (texHash(x, y, seed) - 0.5) * 0.12;
        else if (kind === 'forest') {
          const blot = pFbm(u, v, 6, 2, seed + 13);
          k = 0.76 + 0.3 * n - (blot > 0.6 ? 0.12 : 0) + (texHash(x, y, seed) - 0.5) * 0.1;
        } else if (kind === 'sand') {
          const rip = Math.sin((v + 0.04 * pNoise(u, v, 4, seed + 3)) * Math.PI * 2 * 9);
          k = 0.9 + 0.12 * n + 0.05 * rip;
          h = n * 0.6 + rip * 0.2 + 0.4;
        } else if (kind === 'rock') {
          const c = pCells(u, v, 5, seed),
            crack = smooth((c[1] - c[0]) / 0.1);
          k = 0.7 + 0.32 * n + 0.12 * crack;
          h = n * 0.5 + crack * 0.5;
        } else if (kind === 'gravel') {
          const c = pCells(u, v, 14, seed),
            peb = 1 - smooth(c[0] / 0.48);
          k =
            0.72 + 0.4 * peb * (0.7 + 0.6 * texHash(Math.floor(u * 14), Math.floor(v * 14), seed));
          h = peb;
        } else if (kind === 'snow') k = 0.95 + 0.06 * n;
        else if (kind === 'mud') {
          const wet = smooth((pFbm(u, v, 3, 3, seed + 5) - 0.55) / 0.1);
          k = 0.86 + 0.16 * n - 0.18 * wet;
        } else {
          const st2 = pCells(u, v, 18, seed)[0] < 0.12 ? 0.1 : 0;
          k = 0.84 + 0.24 * n + st2;
          h = n + st2 * 2;
        }
      }
      if (rgb) put(i, rgb[0], rgb[1], rgb[2]);
      else put(i, C[0] * k, C[1] * k, C[2] * k);
      H[i] = h;
    }
  // cel and painted marks: strokes, dots and cracks drawn with wrap-around so the tile stays seamless
  if (gk === 'cel' || gk === 'painted') {
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d'),
      id = new ImageData(new Uint8ClampedArray(alb.buffer.slice(0)), S, S);
    g.putImageData(id, 0, 0);
    const dark = `rgba(${(C[0] * 0.62) | 0},${(C[1] * 0.62) | 0},${(C[2] * 0.7) | 0},${gk === 'cel' ? 0.9 : 0.45})`,
      light = `rgba(${Math.min(255, C[0] * 1.22) | 0},${Math.min(255, C[1] * 1.2) | 0},${Math.min(255, C[2] * 1.1) | 0},${gk === 'cel' ? 0.85 : 0.4})`;
    const n =
        kind === 'rock'
          ? 10
          : kind === 'sand'
            ? 40
            : kind === 'snow'
              ? 8
              : kind === 'gravel'
                ? 60
                : 46,
      lw = Math.max(1, S / 160);
    for (let q = 0; q < n; q++) {
      const x = texHash(q, 1, seed) * S,
        y = texHash(q, 2, seed) * S,
        s = S * (0.02 + 0.03 * texHash(q, 3, seed));
      for (const ox of [-S, 0, S])
        for (const oy of [-S, 0, S]) {
          const X = x + ox,
            Y = y + oy;
          if (X < -s * 3 || Y < -s * 3 || X > S + s * 3 || Y > S + s * 3) continue;
          g.lineCap = 'round';
          g.lineWidth = lw;
          if (kind === 'grass' || kind === 'forest') {
            g.strokeStyle = q % 3 ? dark : light;
            g.beginPath();
            g.moveTo(X - s * 0.5, Y);
            g.quadraticCurveTo(X - s * 0.2, Y - s * 0.9, X, Y - s * 1.2);
            g.moveTo(X + s * 0.1, Y);
            g.quadraticCurveTo(X + s * 0.3, Y - s * 0.8, X + s * 0.6, Y - s);
            g.stroke();
          } else if (kind === 'sand' || kind === 'dirt') {
            g.fillStyle = q % 4 ? dark : light;
            g.beginPath();
            g.arc(X, Y, lw * (0.8 + texHash(q, 4, seed)), 0, 7);
            g.fill();
            if (q % 5 === 0 && kind === 'sand') {
              g.strokeStyle = dark;
              g.beginPath();
              g.moveTo(X - s * 2, Y);
              g.bezierCurveTo(X - s, Y - s * 0.4, X + s, Y + s * 0.4, X + s * 2, Y);
              g.stroke();
            }
          } else if (kind === 'rock') {
            g.strokeStyle = dark;
            g.lineWidth = lw * 1.2;
            g.beginPath();
            g.moveTo(X, Y);
            let px = X,
              py = Y;
            for (let k = 0; k < 4; k++) {
              px += (texHash(q, 10 + k, seed) - 0.5) * s * 3;
              py += texHash(q, 20 + k, seed) * s * 2;
              g.lineTo(px, py);
            }
            g.stroke();
          } else if (kind === 'gravel') {
            g.strokeStyle = dark;
            g.fillStyle = light;
            g.beginPath();
            g.ellipse(X, Y, s * 0.6, s * 0.4, texHash(q, 5, seed) * 3, 0, 7);
            g.fill();
            g.stroke();
          } else if (kind === 'snow') {
            g.strokeStyle = `rgba(150,180,220,${gk === 'cel' ? 0.5 : 0.3})`;
            g.beginPath();
            g.moveTo(X - s * 2, Y);
            g.quadraticCurveTo(X, Y - s, X + s * 2, Y);
            g.stroke();
          } else if (kind === 'mud') {
            g.fillStyle = dark;
            g.beginPath();
            g.ellipse(X, Y, s * 1.4, s * 0.6, 0, 0, 7);
            g.fill();
          }
        }
    }
    alb.set(g.getImageData(0, 0, S, S).data);
    for (let i = 0; i < S * S; i++) alb[i * 4 + 3] = sm;
  }
  // normal map from the height field (wrapping), flat for flat, pixel and cel kinds
  const nrm = new Uint8Array(S * S * 3),
    bump =
      gk === 'flat' || gk === 'pixel' || gk === 'cel'
        ? 0
        : (+st.ground.bump || 0) * (gk === 'painted' ? 1.5 : 3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x,
        l = H[y * S + ((x + S - 1) % S)],
        r = H[y * S + ((x + 1) % S)],
        u = H[((y + S - 1) % S) * S + x],
        d = H[((y + 1) % S) * S + x];
      let nx = (l - r) * bump,
        ny = (u - d) * bump,
        nz = 1;
      const L = Math.hypot(nx, ny, nz);
      nx /= L;
      ny /= L;
      nz /= L;
      nrm[i * 3] = Math.round((nx * 0.5 + 0.5) * 255);
      nrm[i * 3 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nrm[i * 3 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  return {S, alb, nrm};
}
// style.json for the engine plus a texture pair per ground layer
async function styleFiles(progress) {
  const st = engineStyleOf(STYLE),
    files = [],
    layers = [];
  for (const [id, kind, tile] of GROUND_LAYERS) {
    progress(tr('Текстуры земли под стиль') + ': ' + id + '…');
    await new Promise((r) => setTimeout(r, 0));
    const t = groundTexture(id, kind, st.palette[id] || st.palette.rock, st);
    files.push({
      name: `engine/style/ground/${id}_albedo.png`,
      data: await encodePNG(t.S, t.S, 6, 8, t.alb),
    });
    files.push({
      name: `engine/style/ground/${id}_normal.png`,
      data: await encodePNG(t.S, t.S, 2, 8, t.nrm),
    });
    layers.push({
      id,
      kind,
      albedo: `style/ground/${id}_albedo.png`,
      normal: `style/ground/${id}_normal.png`,
      size_px: t.S,
      tile_m: +(tile * (+st.ground.tile || 1)).toFixed(2),
      smoothness: GROUND_SMOOTH[kind] || 0.05,
      filter: st.ground.filter,
    });
  }
  const out = Object.assign({}, st, {
    format: 'kartograf-style/1',
    name: styleName(st),
    ground_layers: layers,
  });
  files.push({name: 'engine/style/style.json', data: JSON.stringify(out, null, 2)});
  return {files, json: out};
}

function readme(m) {
  const reg = m.region;
  return `# ${m.title} — экспорт из Картографа

${reg ? `Регион мира «${reg.parent}»: ${fmtLen(reg.size_m)} × ${fmtLen(reg.size_m)}, левый верхний угол в ${reg.origin_m[0]} м на восток и ${reg.origin_m[1]} м на юг от северо-западного угла мира.` : `Ширина мира: ${meta.km} км.`} Сетка рисования ${N}×${N}, экспорт ${m.date}.${m.isCutOut ? cutOutText('ru') : ''}

## Что в архиве

${
  m.engine
    ? `- \`engine/\` — для Unity или Godot:${
        m.tiles
          ? `
  - \`heightmap_tiles/tile_X_Z.png\` — рельеф высокого разрешения: ${m.tiles.count}×${m.tiles.count} тайлов по ${m.tiles.resolution}×${m.tiles.resolution} точек (16-бит PNG), ${m.tiles.metres_per_pixel} м на точку, всего ${m.tiles.grid}×${m.tiles.grid}. X растёт на восток, Z = 0 — северный ряд. Соседние тайлы делят крайний ряд точек, как требует Unity. Высота: 0 = ${m.hmin} м, 65535 = ${m.hmax} м — одна шкала на все тайлы.`
          : ''
      }
  - \`heightmap_${m.res}.r16\` — 16-бит RAW, little-endian, ${m.res}×${m.res}. 0 = ${m.hmin} м, 65535 = ${m.hmax} м.${m.tiles ? ' Это уменьшенный обзор того же рельефа; маски ниже — в его разрешении.' : ''}
  - \`heightmap_${m.res}_16bit.png\` — та же карта высот в 16-битном PNG (Gaea, World Machine, Blender).
  - \`rock_mask.png\` — где склон круче ~35°: сюда ставить скальную текстуру и скальные модели.
  - \`terrain_color.png\` — природная покраска без теней (${N}×${N}): общий цвет земли издалека (colormap), поверх него тайлящиеся материалы вблизи.
  - \`plots_mask.png\` — участки: значение пикселя = номер типа участка (список в world.json).
  - \`biome_splat_0..${Math.ceil((BIOMES.length - 1) / 4) - 1}.png\` — веса биомов (RGBA = 4 биома на картинку).${
    m.hasZones
      ? `
  - \`zones_mask.png\` — зоны: значение пикселя = номер зоны в world.json → zones (0 — вне зон). Вырезы зоны — в \`holes\`, в маске там 0.`
      : ''
  }${m.clearings ? clearingsText('ru') : ''}
  - \`rivers_mask.png\`, \`roads_mask.png\` — маски рек и дорог. Под мостами дорог и над их тоннелями в маске пусто; линия дороги в \`world.json\` цельная${m.objectsFile ? ', а её части на земле — в `ground_runs`' : ''}.${objectsFileText(m.objectsFile, 'ru')}${unityDetailsText(m.plants, 'ru')}
  - \`world.json\` — масштаб, высоты, биомы, обрывы, озёра, растительность, участки (с высотой площадки), реки, дороги и объекты в метрах; \`vertical_scale\` — масштаб по вертикали, с которым мир смотрелся в Картографе (1.0 — истинный; высоты в файлах всегда в метрах).${
    m.style
      ? `
  - \`style/\` — стиль «${m.style}»: \`style.json\` (цвета, свет, вода, небо, деревья, постройки, постобработка) и бесшовные текстуры земли под стиль (\`style/ground/<слой>_albedo.png\`, \`_normal.png\`).`
      : ''
  }
`
    : ''
}${
    m.glb
      ? `- \`engine/terrain_preview.glb\` — 3D-модель рельефа 256×256 с природной покраской, в метрах (Y вверх, центр в середине карты, высоты как в редакторе: уровень моря на ${m.sea} м). Перетащите в Blender, Godot или Unity для быстрого просмотра.${glbPartsText(m.glbParts, !!m.objectsFile?.bytes, 'ru')}
`
      : ''
  }${
    m.td
      ? `- \`terrain_diffusion/\` — климатические TIFF (${m.cells}×${m.cells} ячеек) для генерации реалистичного рельефа.
- \`run_terrain_diffusion.bat\` и \`tif_to_r16.py\` — запуск и конвертация результата.
`
      : ''
  }${
    m.mu
      ? `- \`magna_urbis/heightmap.png\` — рельеф для генератора городов Magna Urbis: ${m.mu.res}×${m.mu.res}, ${m.mu.lo}…${m.mu.hi} м, ширина ${m.mu.widthM} м (записаны внутри PNG). Загрузите его в мастерской V2 как источник рельефа, постройте город и экспортируйте JSON — «Открыть» в Картографе положит город на эту же карту.
`
      : ''
  }${
    m.regionDirs
      ? `- \`regions/\` — регионы мира, каждый в своей папке со своим README: ${m.regionDirs.map((d) => '`' + d + '`').join(', ')}. ${regionsNote(m.target, 'ru')}
`
      : ''
  }${
    m.project
      ? `- \`${m.projectName}\` — файл проекта (мир и все регионы): «Открыть» в Картографе, чтобы продолжить. Можно открыть и сам архив — Картограф достанет проект из него.
`
      : ''
  }${
    m.engine && (m.excluded.objects || m.excluded.regions)
      ? `- Не выгружено по отметке «Не выгружать»: объектов — ${m.excluded.objects}, регионов — ${m.excluded.regions}. Их нет ни в списках, ни в масках; форма земли под ними осталась.
`
      : ''
  }
${
  m.engine && m.target === 'unity'
    ? `## Unity

Проще всего — импортёр Картографа. ${m.importer ? 'Он лежит в этом архиве: `Kartograf_Unity_Importer.unitypackage`.' : 'Его сохраняет кнопка «Скачать импортёр Unity» в окне «Экспорт» Картографа.'} Один раз установите его: при открытом проекте Unity дважды щёлкните файл (или Assets → Import Package → Custom Package) и нажмите Import. Потом Tools → Картограф → Импорт террейна… → выбрать этот архив. Ассеты карты лягут в \`Assets/Kartograf/<имя карты>_${m.id}\`; повторный импорт той же карты обновит их. Он соберёт террейн (для больших карт — тайлами со стримингом), слои земли в стиле карты, воду, реки, дороги с покрытием, деревья, города, размещённые объекты, мосты дорог, небо и свет. Вручную:

1. Terrain → Terrain Settings → Heightmap Resolution = ${m.res}.
2. Import Raw: \`engine/heightmap_${m.res}.r16\`, Depth = Bit 16, Byte Order = Windows, Resolution = ${m.res}.
3. Terrain Size: X = Z = ${Math.round(m.sizeM)} м, Y = ${Math.round(m.hmax - m.hmin)} м. Позиция по Y = ${Math.round(m.hmin)} м, чтобы уровень моря был на ${m.sea} м.${
        reg
          ? `
4. Чтобы тайл встал на своё место в мире, поставьте Terrain в X = ${reg.origin_m[0]}, Z = −${reg.origin_m[1]} (ось Z Unity смотрит на север).`
          : ''
      }
- Если север и юг поменялись местами, включите Flip Vertically при импорте.
- Скалы: по линиям из \`world.json → cliffs\` расставьте модульные скальные модели; \`rock_mask.png\` — маска для скальной текстуры.
- Участки: \`world.json → plots\` содержит контур и высоту площадки (level_m) — по ним ставятся здания.
- Кольца, арки и парящие острова: \`world.json → pois\` с размерами в метрах — диаметр, толщина, направление, наклон, уцелевшая дуга, заглубление; у острова — высота над землёй, что наверху и есть ли водопад. По ним собираются модульные сегменты и скальные основания.

## Godot (Terrain3D)

Импортёр Terrain3D принимает R16: \`engine/heightmap_${m.res}.r16\`, размер ${m.res}, диапазон высот ${m.hmin}…${m.hmax} м. Размер пикселя ${m.mpp} м — задайте его как масштаб по горизонтали, если 1 вершина = 1 м.

`
    : ''
}${m.targetGuide ? '\n' + m.targetGuide + '\n' : ''}${
    m.td
      ? `## Terrain Diffusion (нейросетевой рельеф)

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

Результат: примерно ${m.cells * 256}×${m.cells * 256} пикселей по ${m.model} м (≈ ${((m.cells * 256 * m.model) / 1000).toFixed(0)} км).

\`--snr\` — насколько строго модель следует рисунку (рельеф, температура, сезонность температуры, осадки, сезонность осадков). Больше — строже: 0.2 — свободно, 3 — почти дословно.
`
      : ''
  }`;
}
function readmeEn(m) {
  const reg = m.region;
  return `# ${m.title} — exported from Kartograf

${reg ? `A region of the world «${reg.parent}»: ${fmtLen(reg.size_m)} × ${fmtLen(reg.size_m)}, top-left corner ${reg.origin_m[0]} m east and ${reg.origin_m[1]} m south of the world's north-west corner.` : `World width: ${meta.km} km.`} Drawing grid ${N}×${N}, exported ${m.date}.${m.isCutOut ? cutOutText('en') : ''}

## What is in the archive

${
  m.engine
    ? `- \`engine/\` — for Unity or Godot:${
        m.tiles
          ? `
  - \`heightmap_tiles/tile_X_Z.png\` — high-resolution relief: ${m.tiles.count}×${m.tiles.count} tiles of ${m.tiles.resolution}×${m.tiles.resolution} points (16-bit PNG), ${m.tiles.metres_per_pixel} m per point, ${m.tiles.grid}×${m.tiles.grid} in all. X grows east, Z = 0 is the northern row. Neighbouring tiles share their edge row of points, as Unity requires. Height: 0 = ${m.hmin} m, 65535 = ${m.hmax} m — one scale for all tiles.`
          : ''
      }
  - \`heightmap_${m.res}.r16\` — 16-bit RAW, little-endian, ${m.res}×${m.res}. 0 = ${m.hmin} m, 65535 = ${m.hmax} m.${m.tiles ? ' This is a reduced overview of the same relief; the masks below are at its resolution.' : ''}
  - \`heightmap_${m.res}_16bit.png\` — the same heightmap as a 16-bit PNG (Gaea, World Machine, Blender).
  - \`rock_mask.png\` — where the slope is steeper than ~35°: the place for a rock texture and rock models.
  - \`terrain_color.png\` — natural colouring without shading (${N}×${N}): the overall ground colour from afar (colormap), with tiling materials on top up close.
  - \`plots_mask.png\` — plots: the pixel value is the plot type number (the list is in world.json).
  - \`biome_splat_0..${Math.ceil((BIOMES.length - 1) / 4) - 1}.png\` — biome weights (RGBA = 4 biomes per image).${
    m.hasZones
      ? `
  - \`zones_mask.png\` — zones: the pixel value is the zone number in world.json → zones (0 — outside zones). The holes of a zone are in \`holes\`; the mask has 0 there.`
      : ''
  }${m.clearings ? clearingsText('en') : ''}
  - \`rivers_mask.png\`, \`roads_mask.png\` — river and road masks. The mask is empty under the bridges of roads and over their tunnels; the line of a road in \`world.json\` is whole${m.objectsFile ? ', and its parts on the ground are in `ground_runs`' : ''}.${objectsFileText(m.objectsFile, 'en')}${unityDetailsText(m.plants, 'en')}
  - \`world.json\` — scale, heights, biomes, cliffs, lakes, vegetation, plots (with the pad height), rivers, roads and objects in metres; \`vertical_scale\` is the vertical scale the world was viewed with in Kartograf (1.0 = true scale; heights in the files are always in metres).${
    m.style
      ? `
  - \`style/\` — the «${m.style}» style: \`style.json\` (colours, light, water, sky, trees, buildings, post-processing) and seamless ground textures made for the style (\`style/ground/<layer>_albedo.png\`, \`_normal.png\`).`
      : ''
  }
`
    : ''
}${
    m.glb
      ? `- \`engine/terrain_preview.glb\` — a 256×256 3D terrain model with natural colouring, in metres (Y up, centred on the map, heights as in the editor: sea level is at ${m.sea} m). Drop it into Blender, Godot or Unity for a quick look.${glbPartsText(m.glbParts, !!m.objectsFile?.bytes, 'en')}
`
      : ''
  }${
    m.td
      ? `- \`terrain_diffusion/\` — climate TIFFs (${m.cells}×${m.cells} cells) for generating realistic relief.
- \`run_terrain_diffusion.bat\` and \`tif_to_r16.py\` — launch and conversion of the result.
`
      : ''
  }${
    m.mu
      ? `- \`magna_urbis/heightmap.png\` — relief for the Magna Urbis city generator: ${m.mu.res}×${m.mu.res}, ${m.mu.lo}…${m.mu.hi} m, width ${m.mu.widthM} m (stored inside the PNG). Load it in the V2 workshop as the relief source, build a town and export JSON — «Open» in Kartograf puts the town onto this same map.
`
      : ''
  }${
    m.regionDirs
      ? `- \`regions/\` — the regions of the world, each in its own folder with its own README: ${m.regionDirs.map((d) => '`' + d + '`').join(', ')}. ${regionsNote(m.target, 'en')}
`
      : ''
  }${
    m.project
      ? `- \`${m.projectName}\` — the project file (the world and all regions): «Open» it in Kartograf to carry on. The archive itself can be opened too — Kartograf takes the project out of it.
`
      : ''
  }${
    m.engine && (m.excluded.objects || m.excluded.regions)
      ? `- Left out by «Leave out of the game»: objects — ${m.excluded.objects}, regions — ${m.excluded.regions}. They are in no list and no mask; the shape of the ground below them stays.
`
      : ''
  }
${
  m.engine && m.target === 'unity'
    ? `## Unity

The easiest way is the Kartograf importer. ${m.importer ? 'It is in this archive: `Kartograf_Unity_Importer.unitypackage`.' : "The «Save the Unity importer» button in Kartograf's «Export» window saves it."} Install it once: with the Unity project open, double-click the file (or Assets → Import Package → Custom Package) and press Import. Then Tools → Картограф → Импорт террейна… → pick this archive. The map's assets go to \`Assets/Kartograf/<map name>_${m.id}\`; importing the same map again updates them. It builds the terrain (tiled and streamed for large maps), ground layers in the map's style, water, rivers, roads with their surfaces, trees, towns, placed objects, road bridges, sky and light. By hand:

1. Terrain → Terrain Settings → Heightmap Resolution = ${m.res}.
2. Import Raw: \`engine/heightmap_${m.res}.r16\`, Depth = Bit 16, Byte Order = Windows, Resolution = ${m.res}.
3. Terrain Size: X = Z = ${Math.round(m.sizeM)} m, Y = ${Math.round(m.hmax - m.hmin)} m. Y position = ${Math.round(m.hmin)} m, so that sea level is at ${m.sea} m.${
        reg
          ? `
4. To put the tile in its place in the world, set the Terrain at X = ${reg.origin_m[0]}, Z = −${reg.origin_m[1]} (Unity's Z axis points north).`
          : ''
      }
- If north and south are swapped, tick Flip Vertically on import.
- Cliffs: place modular rock models along the lines in \`world.json → cliffs\`; \`rock_mask.png\` is the mask for a rock texture.
- Plots: \`world.json → plots\` has the outline and the pad height (level_m) — buildings go there.
- Rings, arches and floating islands: \`world.json → pois\` with sizes in metres — diameter, thickness, direction, tilt, surviving arc, burial; for an island — the height above ground, what is on top and whether there is a waterfall. Modular segments and rock bases are assembled from them.

## Godot (Terrain3D)

The Terrain3D importer takes R16: \`engine/heightmap_${m.res}.r16\`, size ${m.res}, height range ${m.hmin}…${m.hmax} m. The pixel size is ${m.mpp} m — set it as the horizontal scale if 1 vertex = 1 m. The style's ground textures are in \`engine/style/ground/\`.

`
    : ''
}${m.targetGuide ? '\n' + m.targetGuide + '\n' : ''}${
    m.td
      ? `## Terrain Diffusion (neural relief)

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

The result: about ${m.cells * 256}×${m.cells * 256} pixels at ${m.model} m (≈ ${((m.cells * 256 * m.model) / 1000).toFixed(0)} km).

\`--snr\` — how strictly the model follows the drawing (relief, temperature, temperature seasonality, precipitation, precipitation seasonality). Higher is stricter: 0.2 — loose, 3 — almost literal.
`
      : ''
  }`;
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
function runBat(model, snr) {
  return [
    '@echo off',
    'REM Run this from the folder where terrain-diffusion was cloned.',
    'set PACK=%~dp0',
    `python -m terrain_diffusion xandergos/terrain-diffusion-${model}m tiff-export "%PACK%terrain_diffusion" "%PACK%td_output.tif" --snr ${snr}`,
    'if errorlevel 1 goto end',
    `python "%PACK%tif_to_r16.py" "%PACK%td_output.tif" "%PACK%heightmap_td.r16" --size 2049 --res ${model}`,
    ':end',
    'pause',
    '',
  ].join('\r\n');
}
// High-resolution heights: the amplified map streamed in rows, cut into Unity-style tiles that
// share their edge row, plus a ≤4097 overview (for the masks and quick previews) and a rock mask
// from the fine slopes.
/** @param {KeptSamples} [kept] takes the fine heights that are needed after the stream */
async function buildHiRes(opt, progress, files, kept = null) {
  const S = meta.km * 1000,
    R = opt.tileRes,
    T = opt.tiles,
    G = T * (R - 1) + 1,
    mOut = S / (G - 1);
  const q = Math.min(R - 1, T <= 8 ? 512 : 256),
    ML = T * q + 1;
  const t0 = performance.now(),
    tileCount = Math.ceil(G / AMP_CORE) ** 2,
    levelTiles = ampLevelTiles(mOut),
    all = levelTiles + tileCount;
  // the levels under the export grid come first, then its own tiles: one progress for both
  const report = (k) => {
    const el = (performance.now() - t0) / 1000;
    progress(
      `Детализация и эрозия: ${Math.round((k / all) * 100)}% · осталось ≈ ${fmtTime((el / k) * (all - k))}`,
    );
  };
  progress(`Детализация и эрозия: ${G}×${G} точек…`);
  let ready = 0;
  const relief = await ampFieldPrepare(mOut, {
    onTile: () => report(++ready),
    cancelled: () => exportCancel,
  });
  let {lo, hi} = ampReliefRange(relief);
  lo = Math.floor(lo);
  hi = Math.ceil(hi);
  const scale = 65535 / (hi - lo);
  const asm = new Uint16Array(G * R);
  let asmStart = 0;
  const ov = new Float32Array(ML * ML),
    ovX = new Int32Array(ML);
  for (let c = 0; c < ML; c++) ovX[c] = Math.round((c * (G - 1)) / (ML - 1));
  let ovNext = 0;
  const ovY = (r) => Math.round((r * (G - 1)) / (ML - 1));
  const rockAcc = new Float32Array(ML * ML),
    rockCnt = new Float32Array(ML * ML),
    cellOf = new Int32Array(G);
  for (let x = 0; x < G; x++) cellOf[x] = Math.round((x * (ML - 1)) / (G - 1));
  const sea = seaLevel();
  const prev = new Float32Array(G);
  let havePrev = false;
  await ampStream({G, mOut, gOff: 0}, relief, {
    cancelled: () => exportCancel,
    onRow: async (y, row) => {
      const o = (y - asmStart) * G;
      for (let x = 0; x < G; x++) {
        const v = Math.round((row[x] - lo) * scale);
        asm[o + x] = v < 0 ? 0 : v > 65535 ? 65535 : v;
      }
      kept?.takeRow(y, asm.subarray(o, o + G));
      while (ovNext < ML && ovY(ovNext) === y) {
        const b = ovNext * ML;
        for (let c = 0; c < ML; c++) ov[b + c] = row[ovX[c]];
        ovNext++;
      }
      if (havePrev) {
        const rb = Math.round((y * (ML - 1)) / (G - 1)) * ML;
        for (let x = 1; x < G - 1; x++) {
          const gx = (row[x + 1] - row[x - 1]) / (2 * mOut),
            gy = (row[x] - prev[x]) / mOut,
            t = Math.sqrt(gx * gx + gy * gy),
            k = rb + cellOf[x];
          rockCnt[k]++;
          if (t > 0.577 && row[x] > sea) rockAcc[k] += smooth((Math.atan(t) * 57.2958 - 30) / 15);
        }
      }
      prev.set(row);
      havePrev = true;
      if (y === asmStart + R - 1) {
        const tz = asmStart / (R - 1);
        for (let tx = 0; tx < T; tx++) {
          const tile = new Uint16Array(R * R);
          for (let j = 0; j < R; j++)
            tile.set(asm.subarray(j * G + tx * (R - 1), j * G + tx * (R - 1) + R), j * R);
          files.push({
            name: `engine/heightmap_tiles/tile_${tx}_${tz}.png`,
            data: await encodePNG(R, R, 0, 16, tile),
            store: true,
          });
        }
        asm.copyWithin(0, (R - 1) * G, R * G);
        asmStart += R - 1;
      }
    },
    onProgress: (k, K) => report(levelTiles + (k / K) * tileCount),
  });
  const secs = (performance.now() - t0) / 1000,
    workers = AMP.ok === false ? 1 : AMP.workers.length || 1;
  if (secs > 2) AMP_RATE = clamp(((G * G + ampLevelCells(mOut)) * 1.42) / secs / workers, 2e5, 2e7);
  const rock = new Uint8Array(ML * ML);
  for (let k = 0; k < rock.length; k++)
    rock[k] = rockCnt[k] ? Math.round(clamp(rockAcc[k] / rockCnt[k], 0, 1) * 255) : 0;
  return {
    M: ML,
    hm: ov,
    lo,
    hi,
    rock,
    info: {
      count: T,
      resolution: R,
      metres_per_pixel: +mOut.toFixed(4),
      grid: G,
      folder: 'heightmap_tiles',
      file_pattern: 'tile_{x}_{z}.png',
      x_axis: 'west → east',
      z_axis: 'z = 0 is the northern row',
      format: 'png16',
      shared_edges: true,
      detail: AMPSET.detail,
      erosion: AMPSET.erosion,
    },
  };
}
async function exportFiles(opt, progress = () => {}) {
  saveActive();
  const target = normalizeExportTarget(opt.target ?? docs.world.exportTarget);
  opt = exportOptionsForTarget(opt, target);
  const files = [];
  const lists = packageLists();
  const {pois, towns, rivers, lakes, roads, plots, zones, cliffs} = lists;
  const vegZones = grovesWithClearings(lists.vegZones);
  const isForUnity = isInObjectsFile({engine: opt.engine, target});
  const paintedRoads = groundRoads(roads);
  const biomeAt = exportedBiomes(lakes);
  const lakeWater = exportedLakeLevels(lakes);
  const reg = isRegion();
  const W = docs.world;
  const mppW = (W.km * 1000) / W.N;
  const title = reg ? `${W.name} — ${meta.name}` : meta.name;
  const base = slug(reg ? `${W.name}_${meta.name}` : meta.name);
  const m = {
    title,
    id: active.id,
    sea: seaLevel(),
    date: new Date().toISOString().slice(0, 10),
    importer: !!(opt.importer && opt.engine),
    target,
    engine: opt.engine,
    td: opt.td && !reg,
    project: opt.project,
    sizeM: meta.km * 1000,
    regionDirs: opt.regionDirs || null,
    hasZones: zones.length > 0,
    excluded: countExcluded(),
    glbParts: glbPartNames(lists),
    clearings: vegZones.length - lists.vegZones.length,
    isCutOut: reg && !docs.regions.includes(active),
  };
  if (reg)
    m.region = {
      parent: W.name,
      origin_m: [+(active.rect.x * mppW).toFixed(1), +(active.rect.y * mppW).toFixed(1)],
      size_m: +(meta.km * 1000).toFixed(1),
    };
  if (opt.engine) {
    let M = opt.res,
      hm,
      lo = Infinity,
      hi = -Infinity,
      rockHi = null,
      tilesInfo = null;
    let grown = null;
    let standing = null; // the lists with the stones of groves, for objects.glb alone
    if (isForUnity) {
      const border = docs.regions.includes(active) ? frameBorder() : null;
      grown = opt.grown || (await growPackedPlants({border, progress}));
      const filled = grown.filled.map((record) => ({...record, x: record.u * N, y: record.v * N}));
      standing = {placed: lists.placed, roads, filled};
    }
    const kept =
      isForUnity && opt.hires
        ? samplesUnderObjects(
            {placed: [...lists.placed, ...standing.filled], roads},
            opt.tiles * (opt.tileRes - 1) + 1,
          )
        : null;
    if (opt.hires) {
      const r = await buildHiRes(opt, progress, files, kept);
      M = r.M;
      hm = r.hm;
      lo = r.lo;
      hi = r.hi;
      rockHi = r.rock;
      tilesInfo = r.info;
    } else {
      progress('Карта высот ' + M + '×' + M + '…');
      hm = resampleHeights(M);
      for (const v of hm) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      lo = Math.floor(lo);
      hi = Math.ceil(hi);
      if (hi - lo < 1) hi = lo + 1;
    }
    const u16 = new Uint16Array(M * M);
    for (let i = 0; i < u16.length; i++)
      u16[i] = clamp(Math.round(((hm[i] - lo) / (hi - lo)) * 65535), 0, 65535);
    const r16 = new Uint8Array(M * M * 2);
    const rv = new DataView(r16.buffer);
    for (let i = 0; i < u16.length; i++) rv.setUint16(i * 2, u16[i], true);
    files.push({name: `engine/heightmap_${M}.r16`, data: r16});
    files.push({name: `engine/heightmap_${M}_16bit.png`, data: await encodePNG(M, M, 0, 16, u16)});
    let objectsFile = null;
    if (isForUnity) {
      progress('Объекты и мосты дорог…');
      const groundAt = exportedGroundAt({samples: u16, side: M, low: lo, high: hi, kept});
      objectsFile = objectsForUnity(standing, groundAt);
      if (objectsFile.bytes) files.push({name: `engine/${OBJECTS_FILE}`, data: objectsFile.bytes});
      m.objectsFile = objectsFile;
      const plantBytes = encodePlants(grown.plants, meta.km * 1000);
      if (plantBytes) files.push({name: `engine/${PLANTS_FILE}`, data: plantBytes});
      grown.block = plantsBlock(grown, plantBytes, lists.vegZones, vegZones);
      m.plants = {...grown.facts, count: grown.plants.length};
    }
    progress('Маска скал…');
    const sizeM = meta.km * 1000;
    const mppO = sizeM / (M - 1);
    const rock = rockHi || new Uint8Array(M * M);
    if (!rockHi)
      for (let y = 0; y < M; y++)
        for (let x = 0; x < M; x++) {
          const gx =
            (hm[y * M + Math.min(M - 1, x + 1)] - hm[y * M + Math.max(0, x - 1)]) / (2 * mppO);
          const gy =
            (hm[Math.min(M - 1, y + 1) * M + x] - hm[Math.max(0, y - 1) * M + x]) / (2 * mppO);
          const deg = (Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI;
          rock[y * M + x] =
            Math.round(smooth((deg - 30) / 15) * 255) * (hm[y * M + x] > seaLevel() ? 1 : 0);
        }
    files.push({name: 'engine/rock_mask.png', data: await encodePNG(M, M, 0, 8, rock)});
    progress('Природная покраска…');
    {
      const c = makeNaturalCanvas({plots, roads: paintedRoads, towns}, rivers);
      files.push({
        name: 'engine/terrain_color.png',
        data: new Uint8Array(
          await (await new Promise((res) => c.toBlob(res, 'image/png'))).arrayBuffer(),
        ),
      });
    }
    progress('Маски биомов и участков…');
    const res = new Uint8Array(N * N);
    for (let i = 0; i < res.length; i++) res[i] = biomeAt(i);
    const idxRgb = new Uint8Array(N * N * 3);
    for (let i = 0; i < res.length; i++) {
      const c = res[i] ? BIOME_RGB[res[i]] : [58, 110, 165];
      idxRgb[i * 3] = c[0];
      idxRgb[i * 3 + 1] = c[1];
      idxRgb[i * 3 + 2] = c[2];
    }
    files.push({name: 'engine/biome_index.png', data: await encodePNG(N, N, 0, 8, res)});
    files.push({name: 'engine/biome_preview.png', data: await encodePNG(N, N, 2, 8, idxRgb)});
    // soft splats: the same warped, blurred borders as on the map, so the engine blends ground layers instead of cutting them
    const nSplat = Math.ceil((BIOMES.length - 1) / 4);
    const splats = Array.from({length: nSplat}, () => new Uint8Array(M * M * 4));
    const k = (N - 1) / (M - 1);
    bioSync();
    for (let sp = 0; sp < nSplat; sp++) {
      const one = (b) => [
        b === sp * 4 + 1 ? 255 : 0,
        b === sp * 4 + 2 ? 255 : 0,
        b === sp * 4 + 3 ? 255 : 0,
        b === sp * 4 + 4 ? 255 : 0,
      ];
      for (let by = 0; by < N; by += 256) {
        const be = Math.min(N, by + 257),
          BLs = biomeBlendRect(0, by, N, be, one),
          bw = N;
        for (let y = Math.ceil(by / k); y < M && y * k < by + 256; y++) {
          const fy = y * k,
            y0 = Math.floor(fy),
            y1 = Math.min(N - 1, y0 + 1),
            wy = fy - y0;
          for (let x = 0; x < M; x++) {
            const fx = x * k,
              x0 = Math.floor(fx),
              x1 = Math.min(N - 1, x0 + 1),
              wx = fx - x0,
              o = (y * M + x) * 4;
            const a = ((y0 - by) * bw + x0) * 4,
              b2 = ((y0 - by) * bw + x1) * 4,
              c2 = ((y1 - by) * bw + x0) * 4,
              d2 = ((y1 - by) * bw + x1) * 4;
            const wa = (1 - wx) * (1 - wy),
              wb = wx * (1 - wy),
              wc = (1 - wx) * wy,
              wd = wx * wy;
            for (let ch = 0; ch < 4; ch++)
              splats[sp][o + ch] = clamp(
                Math.round(
                  BLs[a + ch] * wa + BLs[b2 + ch] * wb + BLs[c2 + ch] * wc + BLs[d2 + ch] * wd,
                ),
                0,
                255,
              );
          }
        }
      }
    }
    for (let s = 0; s < nSplat; s++)
      files.push({
        name: `engine/biome_splat_${s}.png`,
        data: await encodePNG(M, M, 6, 8, splats[s]),
      });
    if (zones.length)
      files.push({
        name: 'engine/zones_mask.png',
        data: await encodePNG(M, M, 0, 8, rasterAreas(zones, M)),
      });
    let lakeIds = null;
    if (lakes.length) {
      // a lake covers only the part of its outline that lies below its level, so the mask keeps only those pixels
      const lm = rasterAreas(lakes, M),
        hm = resampleHeights(M);
      for (let i = 0; i < lm.length; i++) if (lm[i] && !(hm[i] < lakes[lm[i] - 1].level)) lm[i] = 0;
      lakeIds = lm;
      files.push({name: 'engine/lakes_mask.png', data: await encodePNG(M, M, 0, 8, lm)});
    }
    if (vegZones.length)
      files.push({
        name: 'engine/vegetation_mask.png',
        data: await encodePNG(M, M, 0, 8, rasterAreas(vegZones, M)),
      });
    files.push({
      name: 'engine/plots_mask.png',
      data: await encodePNG(M, M, 0, 8, rasterPlots(plots, M)),
    });
    progress('Реки и дороги…');
    const riverMask = rasterLines(rivers, M);
    files.push({name: 'engine/rivers_mask.png', data: await encodePNG(M, M, 0, 8, riverMask)});
    files.push({
      name: 'engine/wetness_mask.png',
      data: await encodePNG(M, M, 0, 8, wetnessMap(M, hm, riverMask, lakeIds)),
    });
    files.push({
      name: 'engine/roads_mask.png',
      data: await encodePNG(
        M,
        M,
        0,
        8,
        rasterLines(paintedRoads.concat(...towns.map((t) => t.streets)), M),
      ),
    });
    if (towns.length)
      files.push({
        name: 'engine/buildings_mask.png',
        data: await encodePNG(
          M,
          M,
          0,
          8,
          rasterPaths(M, (g, s) => {
            g.fillStyle = '#fff';
            for (const t of towns)
              for (const b of t.buildings) {
                g.beginPath();
                b.pts.forEach((p, k) =>
                  k ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s),
                );
                g.closePath();
                g.fill();
              }
          }),
        ),
      });
    const mpp = mppNow();
    const toW = (x, y) => ({
      x_m: +(x * mpp).toFixed(2),
      z_m: +(y * mpp).toFixed(2),
      u: +(x / N).toFixed(5),
      v: +(y / N).toFixed(5),
    });
    const hAt = (x, y) =>
      +elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)].toFixed(2);
    const worldJson = {
      format: 'kartograf-world/2',
      export_target: target,
      id: active.id,
      vertical_scale: vExag(),
      name: title,
      exported: new Date().toISOString(),
      world: {
        width_m: sizeM,
        depth_m: sizeM,
        sea_level_m: seaLevel(),
        origin: 'top-left = north-west corner; +x east, +z south; u,v in 0..1',
      },
      region: m.region || null,
      heightmap: {
        file: `heightmap_${M}.r16`,
        png16: `heightmap_${M}_16bit.png`,
        resolution: M,
        byte_order: 'little-endian',
        min_height_m: lo,
        max_height_m: hi,
        height_range_m: hi - lo,
        metres_per_pixel: +mppO.toFixed(3),
        decode: 'height_m = min_height_m + value / 65535 * height_range_m',
        tiles: tilesInfo,
        overview: tilesInfo
          ? 'with tiles this map is a smaller overview of the same terrain; masks and splats share its resolution'
          : undefined,
      },
      unity: {
        heightmap_resolution: tilesInfo ? tilesInfo.resolution : M,
        tiles_per_side: tilesInfo ? tilesInfo.count : 1,
        terrain_size: [sizeM, hi - lo, sizeM],
        terrain_position_y: lo,
      },
      biomes: BIOMES.slice(1).map((b, j) => ({
        index: j + 1,
        id: b.id,
        name: tr(b.name),
        color: b.color,
        splat_file: `biome_splat_${j >> 2}.png`,
        splat_channel: 'RGBA'[j & 3],
        climate: {temp_c: b.T, temp_seasonality_c: b.Tstd, precip_mm: b.P, precip_cv_pct: b.Pcv},
        vegetation: vegExport(b.id),
      })),
      biome_index: {
        file: 'biome_index.png',
        resolution: N,
        note: '0 = water, otherwise biome index',
      },
      masks: {
        wetness: 'wetness_mask.png',
        buildings: towns.length ? 'buildings_mask.png' : null,
        rock: 'rock_mask.png',
        plots: 'plots_mask.png',
        rivers: 'rivers_mask.png',
        roads: 'roads_mask.png',
        zones: zones.length ? 'zones_mask.png' : null,
        lakes: lakes.length ? 'lakes_mask.png' : null,
        vegetation: vegZones.length ? 'vegetation_mask.png' : null,
        resolution: M,
      },
      plot_types: PLOT_TYPES.map((t, j) => ({value: j + 1, id: t.id, name: tr(t.name)})),
      cliffs: cliffs.map((c) => ({
        height_m: c.height,
        face_width_m: c.slope,
        top_reach_m: c.reach,
        high_side: c.side === 1 ? 'left' : 'right',
        points: c.pts.map((p) => ({...toW(p[0], p[1]), elevation_m: hAt(p[0], p[1])})),
      })),
      plots: plots.map((p) => ({
        type: p.type,
        name: p.name,
        level_m: p.level,
        flattened: p.flatten,
        edge: p.wall ? 'wall' : 'slope',
        polygon: p.pts.map((q) => toW(q[0], q[1])),
      })),
      towns: towns.map((t) => ({
        name: t.name,
        culture: t.culture,
        population: t.population,
        source: t.source,
        layout: t.options?.layout,
        boundary: t.outline?.map((q) => toW(...q)),
        buildings: t.buildings.map((b) => ({
          kind: b.kind,
          storeys: b.storeys,
          height_m: b.h,
          roof: b.roof,
          material: b.material,
          base_m: +Math.min(...b.pts.map((q) => hAt(q[0], q[1]))).toFixed(2),
          polygon: b.pts.map((q) => toW(q[0], q[1])),
        })),
        streets: t.streets.map((st) => ({
          width_m: st.width,
          rank: st.rank,
          bridge: !!st.bridge,
          polyline: st.pts.map((q) => toW(q[0], q[1])),
        })),
        walls: t.walls.map((w) => ({
          closed: w.closed,
          thickness_m: w.thick,
          tower_shape: w.square ? 'square' : 'round',
          polyline: w.pts.map((q) => toW(q[0], q[1])),
          towers: w.towers.map((q) => ({...toW(q[0], q[1]), scale: q[2]})),
        })),
      })),
      veg_zones: vegZones.map((z, k) => ({
        index: k + 1,
        name: z.name,
        trees_per_ha: +z.perHa.toFixed(2),
        species: normSpecies(z.share),
        ...((z.sMin || z.sMax) && {tree_scale: [z.sMin ?? 0.75, z.sMax ?? 1.15]}),
        grass: +z.grass.toFixed(3),
        bush: +z.bush.toFixed(3),
        polygon: z.pts.map((q) => toW(q[0], q[1])),
        ...(isForUnity &&
          z.holes?.length && {
            holes: z.holes.map((ring) => ({polygon: ring.map((q) => toW(...q))})),
          }),
      })),
      lakes: lakes.map((l, k) => ({
        index: k + 1,
        name: l.name,
        level_m: +l.level.toFixed(2),
        depth_m: l.depth,
        polygon: l.pts.map((q) => toW(q[0], q[1])),
      })),
      zones: zones.map((z, k) => {
        const t = ZONE_TYPES.find((q) => q.id === z.type) || ZONE_TYPES[4];
        return {
          index: k + 1,
          type: z.type,
          name: z.name,
          color: ruleValue(z, 'colour'),
          biome: t.biome ? BIOMES[t.biome].id : null,
          planned_region: !!z.outline,
          size_km: z.size_km || null,
          in_mask: !z.outline,
          polygon: z.pts.map((q) => toW(q[0], q[1])),
          holes: z.holes?.map((ring) => ({polygon: ring.map((q) => toW(q[0], q[1]))})),
        };
      }),
      pois: pois.map((p) => ({
        type: p.type,
        name: p.name,
        ...toW(p.x, p.y),
        elevation_m: hAt(p.x, p.y),
        ...poiParams(p),
        biome:
          BIOMES[biomeAt(clamp(Math.floor(p.y), 0, N - 1) * N + clamp(Math.floor(p.x), 0, N - 1))]
            .id,
      })),
      rivers: rivers.map((r) =>
        Object.assign(
          {
            width_m: r.width,
            points: r.pts.map((p, k) => ({
              ...{...toW(...p), bed_m: hAt(...p)},
              ...(widthsOf(r) && {width_m: widthAt(r, k)}),
            })),
            waterfalls: cascades(r, lakeWater).map((f) => ({
              segment: f.index,
              drop_m: +f.drop.toFixed(2),
              top_m: +f.top.toFixed(2),
              bottom_m: +f.bottom.toFixed(2),
            })),
          },
          r.kind
            ? {
                kind: r.kind,
                navigable: r.kind === 'navigable',
                fast: r.kind === 'mountain' || r.kind === 'stream',
              }
            : {},
          r.km2 ? {basin_km2: r.km2, gradient: r.slope} : {},
          r.name ? {name: r.name} : {},
        ),
      ),
      roads: roads.map((r) => ({
        width_m: r.width,
        points: r.pts.map((p) => toW(p[0], p[1])),
        ...(isForUnity &&
          r.spans?.length && {
            has_spans: true,
            ground_runs: roadRuns(r).map((run) => ({points: run.map((p) => toW(...p))})),
          }),
        ...(isForUnity && roadDetails(r, toW)),
      })),
      ...(isForUnity && {
        objects: objectsBlock(standing, objectsFile, toW),
        road_details: {version: ROAD_DETAILS_VERSION},
        plants: grown.block,
      }),
    };
    {
      const sf = await styleFiles(progress);
      files.push(...sf.files);
      worldJson.style = {
        file: 'style/style.json',
        id: STYLE.id,
        base: STYLE.base,
        name: styleName(STYLE),
      };
      m.style = styleName(STYLE);
      m.styleKind = sf.json.ground.kind;
    }
    // every style of the library goes into the archive too; the one in use is style/style.json, the rest are listed here
    const library = styleLib().filter((s) => s.id !== STYLE.id);
    const lib = library.map(engineStyleOf);
    // the shape is told here and not in style.json, which all targets share
    const shapeFor = (style) => isForUnity && {tree_shape: treeShapeOf(style)};
    worldJson.styles = [
      {
        ...{id: STYLE.id, name: styleName(STYLE), file: 'style/style.json', active: true},
        ...shapeFor(STYLE),
      },
      ...lib.map((s, k) => ({
        id: s.id,
        name: styleName(s),
        file: `style/library/${s.id}.json`,
        active: false,
        ...shapeFor(styleResolve(library[k])),
      })),
    ];
    for (const s of lib)
      files.push({
        name: `engine/style/library/${s.id}.json`,
        data: JSON.stringify(
          Object.assign({}, s, {name: styleName(s), ground_layers: []}),
          null,
          2,
        ),
      });
    const targetCtx = {resolution: M, sizeM, lo, hi, heightmapFile: `heightmap_${M}.r16`};
    const targetBlock = targetWorldBlock(target, targetCtx);
    if (targetBlock) worldJson.targets = {[target]: targetBlock};
    if (active.caves.length) worldJson.caves = exportCaves();
    files.push({name: 'engine/world.json', data: JSON.stringify(worldJson, null, 2)});
    Object.assign(m, {res: M, hmin: lo, hmax: hi, mpp: mppO.toFixed(2), tiles: tilesInfo});
    m.targetGuide = targetGuide(target, targetCtx, lang());
  }
  if (opt.glb) {
    progress('3D-модель рельефа…');
    const g = await buildGLB(256, 1024, lists);
    files.push({name: 'engine/terrain_preview.glb', data: g.bytes});
    m.glb = true;
  }
  if (m.td) {
    progress('Климатические TIFF…');
    for (const l of buildTD(opt.cells))
      files.push({
        name: `terrain_diffusion/${l.name}.tif`,
        data: encodeTIFF32(opt.cells, opt.cells, l.data),
      });
    files.push({name: 'run_terrain_diffusion.bat', data: runBat(opt.model, opt.snr)});
    files.push({name: 'tif_to_r16.py', data: TIF_TO_R16});
    Object.assign(m, {cells: opt.cells, model: opt.model, snr: opt.snr});
  }
  if (opt.mu) {
    // Magna Urbis reads a square 16-bit grey PNG with its metre range and width in a tEXt chunk
    progress('Рельеф для Magna Urbis…');
    const M2 = Math.min(1024, N),
      hm = resampleHeights(M2);
    let lo = Infinity,
      hi = -Infinity;
    for (const v of hm) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    lo = Math.floor(lo * 4) / 4;
    hi = Math.ceil(hi * 4) / 4;
    if (hi - lo < 1) hi = lo + 1;
    const u16 = new Uint16Array(M2 * M2);
    for (let i = 0; i < u16.length; i++)
      u16[i] = clamp(Math.round(((hm[i] - lo) / (hi - lo)) * 65535), 0, 65535);
    const widthM = Math.round(clamp(meta.km * 1000, 500, 100000));
    m.mu = {res: M2, lo, hi, widthM};
    files.push({
      name: 'magna_urbis/heightmap.png',
      data: await encodePNG(
        M2,
        M2,
        0,
        16,
        u16,
        'magna-urbis\0' +
          JSON.stringify({
            min: lo,
            max: hi,
            width: widthM,
            units: 'm',
            seaLevel: seaLevel(),
            source: 'kartograf',
          }),
      ),
    });
  }
  if (m.importer) files.push({name: UNITY_PKG_NAME, data: unityPackage(), store: true});
  if (opt.project) {
    m.projectName = `${slug(W.name)}.kartograf.json`;
    files.push({name: m.projectName, data: JSON.stringify(serializeProject())});
  }
  files.unshift({name: 'README.md', data: (lang() === 'en' ? readmeEn : readme)(m)});
  return {files, base, reg};
}
// The project file out of an export archive: the entry whose name ends in .kartograf.json, stored or deflated.
async function projectFromZip(file) {
  const u16 = (b, o) => b[o] | (b[o + 1] << 8),
    u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const bytes = async (a, n) => new Uint8Array(await file.slice(a, a + n).arrayBuffer());
  const tailAt = Math.max(0, file.size - 66000),
    tail = await bytes(tailAt, file.size - tailAt);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (u32(tail, i) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) throw new Error('Это не архив экспорта Картографа');
  const count = u16(tail, e + 10),
    cdSize = u32(tail, e + 12),
    cdAt = u32(tail, e + 16);
  if (cdAt === 0xffffffff)
    throw new Error('Архив больше 4 ГБ: распакуйте его и откройте файл .kartograf.json');
  const cd = await bytes(cdAt, cdSize);
  let p = 0;
  for (let k = 0; k < count && p + 46 <= cd.length; k++) {
    const method = u16(cd, p + 10),
      csize = u32(cd, p + 20),
      nl = u16(cd, p + 28),
      xl = u16(cd, p + 30),
      cl = u16(cd, p + 32),
      at = u32(cd, p + 42);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!/\.kartograf\.json$/.test(name) || name.includes('/')) continue;
    const lh = await bytes(at, 30),
      dataAt = at + 30 + u16(lh, 26) + u16(lh, 28);
    let blob = file.slice(dataAt, dataAt + csize);
    if (method === 8)
      blob = await new Response(
        blob.stream().pipeThrough(new DecompressionStream('deflate-raw')),
      ).blob();
    else if (method !== 0) throw new Error('Не удалось распаковать файл проекта из архива');
    return JSON.parse(await blob.text());
  }
  throw new Error(
    'В архиве нет файла проекта. При экспорте включите «Положить в архив файл проекта».',
  );
}

/* ---------- detail preview: the visible window amplified to screen resolution, so erosion shows when zoomed in ---------- */
const DP = {
  img: null, // the finished picture
  rect: null, // its window, see dpWanted
  first: null, // coarser picture of the wanted window, shown until the finished one is there: {img, rect}
  target: null, // window that is being computed: {rect, ver, view, doc}
  ver: -1,
  view: '',
  doc: null,
  timer: 0,
  gen: 0,
};
// priorities of the tiles of the preview: after those of an export, the first picture before the
// finished one
const DP_FIRST = 2;
const DP_FINISHED = 3;
const SHADE_SLICE = 25; // ms of colouring before the page may answer input
// eslint-disable-next-line prefer-const -- assigned in rendering.js, which shares this scope
let editVer = 0;
/** The window of the 2D map that the layer «Детально» would fill now; null when it has nothing to add. */
function dpWindow() {
  if (
    !isLayerShown('dpOn', 'map') ||
    inSketch() ||
    !['map', 'relief', 'height'].includes(view) ||
    isProjectBusy()
  )
    return null;
  const dpr = flatRatio();
  if (cam.zoom * dpr < 2.2) return null;
  const r = cv.getBoundingClientRect();
  const [mx0, my0] = toMap(0, 0),
    [mx1, my1] = toMap(r.width, r.height);
  const x0 = clamp(mx0, 0, N),
    y0 = clamp(my0, 0, N),
    x1 = clamp(mx1, 0, N),
    y1 = clamp(my1, 0, N);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const L = Math.max(x1 - x0, y1 - y0);
  const s = Math.min(32, cam.zoom * dpr, 1800 / L);
  if (s < 1.6) return null;
  return {x: x0, y: y0, L, s, n: Math.ceil(L * s)};
}
/**
 * The fine relief is made from the open map alone. An earlier map has none, so while two are compared neither shows it:
 * what differs then differs in the maps.
 */
const dpWanted = () => (comparison ? null : dpWindow());
function dpSchedule() {
  clearTimeout(DP.timer);
  DP.timer = setTimeout(dpCompute, 260);
}
/** Fine heights of a square window: map pixel x, y at its corner, s fine cells per map pixel, n cells a side. */
async function dpHeights({x, y, s, n}, cancelled) {
  const grid = {G: n, mOut: mppNow() / s, gOff: 0.5, x0: x * s, y0: y * s},
    heights = new Float32Array(n * n);
  // everything that the tiles of ampStream read, also far past the window: a drop there shifts the
  // random numbers of the whole tile, so the picture would depend on what else is ready
  const reach = {
    ox: grid.x0 - AMP_MARGIN,
    oy: grid.y0 - AMP_MARGIN,
    n: Math.ceil(n / AMP_CORE) * AMP_CORE + 2 * AMP_MARGIN,
    mOut: grid.mOut,
    gOff: grid.gOff,
  };
  const relief = await ampFieldPrepare(grid.mOut, {
    tile: reach,
    priority: DP_FINISHED,
    cancelled,
  });
  await ampStream(grid, relief, {
    priority: DP_FINISHED,
    cancelled,
    onRow: (row, values) => heights.set(values, row * n),
  });
  return heights;
}
/** Calls onPicture(heights, window) for every level below the window as soon as its part of the level is there. */
async function dpCoarse(w, onPicture, cancelled) {
  ampFieldSync();
  const m = mppNow();
  for (let k = 1; k <= ampLevelCount(m / w.s); k++) {
    // two points per cell of the level are enough for a smooth picture
    const s = Math.min(w.s, 2 ** (k + 1)),
      n = Math.ceil(w.L * s);
    const tile = {ox: w.x * s, oy: w.y * s, n, mOut: m / s, gOff: 0.5},
      level = ampFieldLevel(k);
    await ampFieldArea(level, ampWindowRect(tile, level.mOut), {
      priority: DP_FIRST,
      cancelled,
    });
    await onPicture(ampSmoothBase(ampJob(tile, ampLayerSource(level), FIELD.guides)), {...w, s, n});
  }
}
const dpSameWindow = (a, b) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.s - b.s) < 0.01 &&
  a.L >= b.L - 0.5;
const dpIsCurrent = ({ver, view: shown, doc}) =>
  ver === editVer && shown === view && doc === active;
// gives up the running preview; its waiting tiles leave the queue
function dpStop() {
  DP.gen++;
  DP.target = null;
  ampCancel((job) => job.priority >= DP_FIRST);
}
/** The layers have changed: the fine picture is made again. */
function dropDetailPicture() {
  dpStop();
  DP.img = null;
  DP.first = null;
}
async function dpCompute() {
  const w = dpWanted();
  if (!w) {
    dropDetailPicture();
    return;
  }
  if (DP.img && dpIsCurrent(DP) && dpSameWindow(DP.rect, w)) return;
  if (DP.target && dpIsCurrent(DP.target) && dpSameWindow(DP.target.rect, w)) return;
  dpStop();
  const gen = DP.gen,
    target = {rect: w, ver: editVer, view, doc: active},
    cell = mppNow() / w.s;
  DP.target = target;
  const isWanted = () => gen === DP.gen && dpIsCurrent(target);
  // those who waited for the dropped tiles have to hear of it before the same tiles are asked for again
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (!isWanted()) return;
  let isFinished = false;
  const showFirst = async (heights, rect) => {
    if (isFinished || !isWanted()) return;
    const img = await shadeDetail(heights, rect.n, mppNow() / rect.s, rect, target.view, {
      look: cell,
      isWanted: () => !isFinished && isWanted(),
    });
    if (!img) return;
    DP.first = {...target, img, rect};
    needsDraw = true;
  };
  try {
    const finished = dpHeights(w, () => !isWanted());
    dpCoarse(w, showFirst, () => !isWanted()).catch((e) => {
      if (e.message !== 'cancelled') console.error(e);
    });
    const heights = await finished;
    if (!isWanted()) return;
    isFinished = true;
    const img = await shadeDetail(heights, w.n, cell, w, target.view, {isWanted});
    if (!img) return;
    Object.assign(DP, {...target, img, first: null});
    needsDraw = true;
  } catch (e) {
    if (e.message !== 'cancelled') console.error(e);
  } finally {
    if (gen === DP.gen) DP.target = null;
  }
}
// Colours a fine tile the way the current view colours the map. `look` is the cell (m) whose
// contrast is wanted: a coarse picture gets that of the fine one that will replace it. The page
// answers in between; null when no longer wanted.
async function shadeDetail(H, n, cs, w, vmode, {look = cs, isWanted}) {
  const lakesNow = vmode === 'height' ? null : shownLakeLevels();
  const img = new ImageData(n, n),
    d = img.data;
  const bx0 = Math.max(0, Math.floor(w.x) - 1),
    by0 = Math.max(0, Math.floor(w.y) - 1),
    bx1 = Math.min(N, Math.ceil(w.x + w.L) + 2),
    by1 = Math.min(N, Math.ceil(w.y + w.L) + 2),
    bw = bx1 - bx0,
    bh = by1 - by0;
  // biome colour between map pixels: bilinear over the land neighbours only
  const col = [0, 0, 0, 0],
    colAt = (u, v) => {
      u = clamp(u, 0, bw - 1);
      v = clamp(v, 0, bh - 1);
      const xi = Math.min(bw - 2, Math.floor(u)),
        yi = Math.min(bh - 2, Math.floor(v)),
        fx = clamp(u - xi, 0, 1),
        fy = clamp(v - yi, 0, 1);
      let ws = 0;
      col[0] = col[1] = col[2] = col[3] = 0;
      for (let q = 0; q < 4; q++) {
        const o = ((yi + (q >> 1)) * bw + xi + (q & 1)) * 4;
        if (BL[o] + BL[o + 1] + BL[o + 2] === 0) continue;
        const wq = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy) + 1e-6;
        col[0] += BL[o] * wq;
        col[1] += BL[o + 1] * wq;
        col[2] += BL[o + 2] * wq;
        col[3] += BL[o + 3] * wq;
        ws += wq;
      }
      if (ws > 0) {
        col[0] /= ws;
        col[1] /= ws;
        col[2] /= ws;
        col[3] /= ws;
      }
      return ws > 0;
    };
  bioSync();
  const BL =
    vmode === 'height'
      ? null
      : biomeBlendRect(bx0, by0, bx1, by1, vmode === 'relief' ? blendNat : blendMap);
  if (vmode === 'relief') tintGround(BL, [bx0, by0, bx1, by1]);
  else if (vmode === 'map') tintGround(BL, [bx0, by0, bx1, by1], {isOverHeights: true});
  const ex = look > 20 ? 2.3 : look > 4 ? 1.4 : 1.05,
    k3 = Math.max(2, Math.round(30 / cs)),
    lnDeep = Math.log(1 + 3000 / 30),
    sea = seaLevel();
  let sliceEnd = performance.now() + SHADE_SLICE;
  for (let y = 0; y < n; y++) {
    if (performance.now() > sliceEnd) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isWanted()) return null;
      sliceEnd = performance.now() + SHADE_SLICE;
    }
    const yu = Math.max(0, y - 1) * n,
      yd = Math.min(n - 1, y + 1) * n,
      yr = y * n,
      yu3 = Math.max(0, y - k3) * n,
      yd3 = Math.min(n - 1, y + k3) * n;
    const bv = w.y + (y + 0.5) / w.s - 0.5 - by0;
    for (let x = 0; x < n; x++) {
      const i = yr + x;
      let h = H[i],
        level = sea;
      if (lakesNow) {
        const x0 = clamp(Math.floor(w.x + (x + 0.5) / w.s), 0, N - 1),
          y0 = clamp(Math.floor(w.y + (y + 0.5) / w.s), 0, N - 1);
        const lv = lakesNow[y0 * N + x0];
        if (h < lv) level = lv;
      }
      h -= level;
      const gx = (H[yr + Math.min(n - 1, x + 1)] - H[yr + Math.max(0, x - 1)]) / (2 * cs),
        gy = (H[yd + x] - H[yu + x]) / (2 * cs);
      const nx = -gx * ex,
        ny = -gy * ex,
        inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const key = Math.max(0, (-0.5 * nx - 0.5 * ny + 0.707) * inv) / 0.707,
        fill = Math.max(0, (0.45 * nx - 0.35 * ny + 0.82) * inv);
      const slope = Math.atan(Math.hypot(gx, gy)) * 57.2958;
      let r, g, b;
      if (vmode === 'height') {
        if (CT.hmode === 'grey') {
          const v = clamp((h + HR.deep) / (HR.top + HR.deep), 0, 1) * 235 + 10,
            mm = clamp(0.82 + 0.18 * key, 0.6, 1.1);
          r = g = b = v * mm;
        } else {
          const hq = CT.hmode === 'bands' ? (Math.floor(h / CT.step) + 0.5) * CT.step : h,
            o = hypsoAt(hq),
            mm = clamp(0.74 + 0.3 * key, 0.6, 1.14);
          r = HB[o] * mm;
          g = HB[o + 1] * mm;
          b = HB[o + 2] * mm;
        }
      } else if (h < 0) {
        if (vmode === 'relief') {
          const dep = -h,
            t1 = smooth(dep / (10 + cs * 0.12)),
            t2 = smooth(Math.log(1 + dep / 30) / lnDeep);
          r = lerp(lerp(104, 40, t1), 13, t2);
          g = lerp(lerp(192, 118, t1), 40, t2);
          b = lerp(lerp(192, 156, t1), 82, t2);
          const mm = 0.94 + 0.08 * key * (1 - t2);
          r *= mm;
          g *= mm;
          b *= mm;
        } else {
          const k = hypsoIndex(h),
            mm = 0.93 + 0.07 * key;
          r = HYPSO[k] * mm;
          g = HYPSO[k + 1] * mm;
          b = HYPSO[k + 2] * mm;
        }
      } else {
        let c0, c1, c2, pf;
        if (colAt(w.x + (x + 0.5) / w.s - 0.5 - bx0, bv)) {
          c0 = col[0];
          c1 = col[1];
          c2 = col[2];
          pf = col[3];
        } else {
          const c = vmode === 'relief' ? NAT_RGB[7] : BIOME_RGB[7];
          c0 = c[0];
          c1 = c[1];
          c2 = c[2];
          pf = 0;
        }
        if (vmode === 'map') {
          // the same look as the map view at normal zoom, just with the fine relief
          const shade = ((-0.5 * nx - 0.5 * ny + 0.7071) * inv) / 0.7071,
            mm = clamp(0.42 + 0.62 * shade, 0.32, 1.28),
            k = hypsoIndex(h),
            t = 0.28 + 0.27 * pf;
          r = lerp(HYPSO[k], c0, t);
          g = lerp(HYPSO[k + 1], c1, t);
          b = lerp(HYPSO[k + 2], c2, t);
          const rk = smooth((Math.hypot(gx, gy) - 0.55) / 0.5) * 0.85;
          if (rk > 0) {
            r = lerp(r, 128, rk);
            g = lerp(g, 120, rk);
            b = lerp(b, 112, rk);
          }
          r *= mm;
          g *= mm;
          b *= mm;
          const hl = H[yr + Math.max(0, x - 1)],
            hr2 = H[yr + Math.min(n - 1, x + 1)];
          if (hl < sea || hr2 < sea || H[yu + x] < sea || H[yd + x] < sea) {
            r *= 0.62;
            g *= 0.62;
            b *= 0.62;
          }
          const o = i * 4;
          d[o] = r;
          d[o + 1] = g;
          d[o + 2] = b;
          d[o + 3] = 255;
          continue;
        }
        r = c0;
        g = c1;
        b = c2;
        const scree = smooth((slope - 25) / 12) * 0.45,
          rock = smooth((slope - 36) / 12);
        if (scree > 0) {
          r = lerp(r, 128, scree);
          g = lerp(g, 112, scree);
          b = lerp(b, 88, scree);
        }
        if (rock > 0) {
          r = lerp(r, 112, rock);
          g = lerp(g, 105, rock);
          b = lerp(b, 97, rock);
        }
        const nb =
            (H[yr + Math.max(0, x - k3)] +
              H[yr + Math.min(n - 1, x + k3)] +
              H[yu3 + x] +
              H[yd3 + x]) *
            0.25,
          hollow = clamp((nb - level - h) / (cs * 1.5 + 4), -1, 1);
        const L =
          (0.2 + 0.74 * key + 0.1 * fill + 0.12 * inv) *
          (1 - 0.13 * Math.max(0, hollow) + 0.06 * Math.max(0, -hollow));
        r *= L * 1.06;
        g *= L * 1.04;
        b *= L * 1.02;
      }
      const o = i * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}
function drawPicture(img, {x, y, s, n}) {
  const side = (n / s) * cam.zoom;
  ctx.drawImage(img, cam.x + x * cam.zoom, cam.y + y * cam.zoom, side, side);
}
function drawDetail() {
  const w = dpWanted();
  if (!w) {
    if (DP.target) dpStop();
    return;
  }
  const {first} = DP,
    hasFirst = first && dpIsCurrent(first),
    hasFinished = DP.img && dpIsCurrent(DP);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (hasFirst) drawPicture(first.img, first.rect);
  // after a move the last finished picture stays on top where it is still the sharper one
  if (hasFinished && (!hasFirst || DP.rect.s >= first.rect.s)) drawPicture(DP.img, DP.rect);
  ctx.restore();
  if (!hasFinished || !dpSameWindow(DP.rect, w)) dpSchedule();
}

/* ---------- grid upscale: the same amplifier, written back into the map at twice the resolution ---------- */
function scaleFeatures(d, f) {
  d.guides = scaledGuides(d.guides, f);
  const P = (pts) =>
    pts &&
    pts.forEach((p) => {
      p[0] *= f;
      p[1] *= f;
    });
  for (const l of [d.rivers, d.roads, d.cliffs, d.plots, d.zones, d.lakes, d.vegZones])
    (l || []).forEach((o) => {
      P(o.pts);
      (o.holes || []).forEach(P);
      P(o.seams); // linked stretches of areas
    });
  (d.canyons || []).forEach((c) => P(c.course));
  (d.pois || []).forEach((p) => {
    p.x *= f;
    p.y *= f;
  });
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
  (d.proposals || []).forEach((pr) => {
    const it = pr.item;
    if (!it) return;
    if (it.pts) P(it.pts);
    if (it.x != null) {
      it.x *= f;
      it.y *= f;
    }
  });
  if (d.sketch) {
    scaleSketch(d.sketch, f);
    forgetSketchSession(d); // its steps are in cells of the old grid
  }
  if (d.ref) {
    d.ref.x *= f;
    d.ref.y *= f;
    d.ref.w *= f;
    d.ref.h *= f;
  }
}
async function upscaleGrid() {
  if (isRegion() || N >= 4096 || !mayStartProjectTask()) return;
  const doc = active;
  if (!(await mayDropTerrainLayers()) || active !== doc || !mayStartProjectTask()) return;
  const G = N * 2,
    m0 = mppNow(),
    mOut = m0 / 2,
    out = new Float32Array(G * G);
  const task = startTask({name: 'Сетка ×2', locks: 'project'});
  const say = (t) => {
    const el = $('upProg');
    if (el) el.textContent = t;
  };
  try {
    say('Детализация…');
    const relief = await ampFieldPrepare(mOut);
    await ampStream({G, mOut, gOff: 0.5}, relief, {
      onRow: (y, row) => {
        out.set(row, y * G);
      },
      onProgress: (k, K) => {
        say(`Детализация: ${Math.round((k / K) * 100)}%`);
        task.show('Добавляю детали', k / K);
      },
    });
    const b2 = new Uint8Array(G * G);
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) b2[y * G + x] = biome[(y >> 1) * N + (x >> 1)];
    saveActive();
    leaveDrafts(); // the line in hand waits too: another grid takes every tool out of the hand
    scaleWaitingDrafts(active, 2);
    scaleFeatures(active, 2);
    for (const r of docs.regions) {
      r.rect.x *= 2;
      r.rect.y *= 2;
      r.rect.size *= 2;
    }
    active.N = G;
    active.elev = out;
    active.biome = b2;
    Object.assign(active, bareTerrain());
    const d = active;
    active = null;
    activate(d);
    surveyWaitingDrafts();
    scheduleSave();
    toast(`Сетка ${G} × ${G}: ${fmtLen(mppNow())} на пиксель`);
  } catch (e) {
    toast('Не удалось: ' + ((e && e.message) || e));
  } finally {
    task.end();
    say('');
    needsDraw = true;
  }
}
