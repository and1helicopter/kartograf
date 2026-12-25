/* ================= Example: the world of «Кольца» (from the concept board's map) ================= */
const RINGS_NAMES = {desert: ['Сахир', 'Мирдан', 'Хадра', 'Зерхан', 'Тамир', 'Карим', 'Сафар', 'Аль-Нур', 'Басир', 'Ракка'],
  green: ['Мирель', 'Аквилия', 'Санта-Рива', 'Олива', 'Терранова', 'Кьяра', 'Белла-Вита', 'Ровен', 'Кастелло', 'Вилла-Роса', 'Лючия', 'Порто-Мар'],
  mtn: ['Снежный приют', 'Орлиное гнездо', 'Ледяной перевал', 'Высокий скит']};
function* ringsWorldGen(rgba, w, h){
  const SEED = 1912, n = 1024, S = 100000, southFrom = 0.6;
  const {cls: raw, white} = classifyMap(rgba, w, h);
  const {cls, icons} = cleanMapClasses(raw, white, w, h);
  yield 'Карта прочитана';
  const W = yield* worldFromClasses(cls, w, h, {n, S, seed: SEED, margin: 14});
  const {H, mpp, P, rnd} = W;
  N = n; elev = H; meta.km = S / 1000; meta.seed = SEED;
  const out = {rivers: [], roads: [], pois: [], cliffs: [], plots: [], zones: []};
  const toWorld = (cu, cv) => [W.ox + cu * w * W.k, W.oy + cv * h * W.k];
  const idx = (x, y) => clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1);

  yield 'Реки';
  out.rivers = drainageRivers(H, n, mpp, {});
  const F2 = 2, m = n / F2; let coarse;

  yield 'Биомы и зоны';
  const B = biomesFromClasses(W, southFrom);
  greenRiverBanks(B, n, out.rivers); // rivers turn the desert green along their banks
  out.zones = zonesFromClasses(cls, w, h, W, southFrom);

  yield 'Города, кольца, острова';
  const sl = (i) => { const x = i % n, y = (i / n) | 0; if (x < 1 || y < 1 || x > n - 2 || y > n - 2) return 1; return Math.hypot(H[i + 1] - H[i - 1], H[i + n] - H[i - n]) / (2 * mpp); };
  const isDesert = (i) => B[i] === 8 || B[i] === 9, isGreen = (i) => [4, 5, 7, 13].includes(B[i]);
  const site = (cu, cv, cond, R = 70) => { const [x0, y0] = toWorld(cu, cv); for (let r = 0; r <= R; r++) { const steps = Math.max(8, Math.round(r * 6)); for (let q = 0; q < steps; q++) { const a = q / steps * Math.PI * 2, x = Math.round(x0 + Math.cos(a) * r), y = Math.round(y0 + Math.sin(a) * r); if (x < 3 || y < 3 || x > n - 4 || y > n - 4) continue; const i = y * n + x; if (cond(i, x, y)) return [x + 0.5, y + 0.5]; } } return null; };
  const towns = [];
  const poi = (type, name, p, extra) => { if (!p) return null; const o = Object.assign({type, name, x: +p[0].toFixed(2), y: +p[1].toFixed(2)}, POI_DEFAULTS[type] || {}, extra || {}); out.pois.push(o); if (['city', 'village', 'port', 'rockcity', 'oasis'].includes(type)) towns.push(o); return o; };
  const coastal = (i, px) => W.dS[i] < px && H[i] > 2;
  const capital = poi('city', 'Лазурия', site(0.53, 0.56, (i) => isGreen(i) && coastal(i, 10) && H[i] < 250 && sl(i) < 0.12));
  const kassar = poi('rockcity', 'Кассар', site(0.33, 0.33, (i) => P.mtn[i] > 0.15 && P.mtn[i] < 0.6 && H[i] > 300 && H[i] < 2000), {d: 1400});
  const sahir = poi('port', 'Сахир', site(0.07, 0.40, (i) => isDesert(i) && coastal(i, 6) && H[i] < 200));
  const mirdan = poi('city', 'Мирдан', site(0.26, 0.48, (i) => isDesert(i) && W.dS[i] > 15 && H[i] < 900 && sl(i) < 0.1));
  const bellara = poi('city', 'Беллара', site(0.68, 0.40, (i) => isGreen(i) && H[i] < 900 && sl(i) < 0.12));
  const tirena = poi('port', 'Тирена', site(0.90, 0.47, (i) => isGreen(i) && coastal(i, 6) && H[i] < 200));
  const estra = poi('city', 'Эстра', site(0.62, 0.64, (i) => isGreen(i) && coastal(i, 8) && H[i] < 250));
  const valdor = poi('city', 'Вальдор', site(0.86, 0.80, (i) => isGreen(i) && H[i] < 900 && sl(i) < 0.12));
  const monte = poi('city', 'Монтеверде', site(0.33, 0.76, (i) => isGreen(i) && H[i] < 900 && sl(i) < 0.12));
  const falls = poi('village', 'Водопадная', site(0.65, 0.32, (i) => isGreen(i) && H[i] > 300 && H[i] < 1500 && P.mtn[i] > 0.1));
  poi('temple', 'Храм Песков', site(0.40, 0.51, (i) => isDesert(i) && P.red[i] > 0.05 && H[i] > 200));
  poi('temple', 'Горный храм', site(0.47, 0.22, (i) => H[i] > 1500 && H[i] < 2600 && sl(i) < 0.35));
  poi('temple', 'Храм в долине', site(0.76, 0.33, (i) => isGreen(i) && H[i] > 200));
  poi('techruin', 'Сердце массива', site(0.43, 0.46, (i) => P.red[i] > 0.25), {d: 300});
  poi('techruin', 'Ледяная машина', site(0.57, 0.17, (i) => H[i] > 2000), {d: 200});
  poi('ruins', 'Заросший порт', site(0.72, 0.28, (i) => isGreen(i)));
  poi('ruins', 'Стены предтеч', site(0.30, 0.85, (i) => isGreen(i)));
  poi('ruins', 'Циклопическая стена', site(0.15, 0.30, (i) => isDesert(i)));
  // symbols painted on the board: the two big ones are rings, the rest become oases, villages and camps
  const iconsW = icons.map(c => ({x: W.ox + c.x * W.k, y: W.oy + c.y * W.k, n: c.n})).filter(c => H[idx(c.x, c.y)] > 2).sort((a, b) => b.n - a.n);
  const ringP = [poi('ring', 'Великое кольцо', site(0.165, 0.356, (i) => H[i] > 20, 12), {d: 2600, t: 120, az: 114, tilt: 9, arc: 300, bury: 14}),
    poi('ring', 'Зелёное кольцо', site(0.744, 0.552, (i) => H[i] > 20, 12), {d: 1800, t: 90, az: 150, tilt: -12, arc: 250, bury: 22})].filter(Boolean);
  const rest = iconsW.filter(c => !ringP.some(r => Math.hypot(r.x - c.x, r.y - c.y) < 20));
  let dn = 0, gn = 0, mn = 0;
  for (const c of rest) {
    if (towns.some(t => Math.hypot(t.x - c.x, t.y - c.y) < 30)) continue;
    const i = idx(c.x, c.y);
    if (isDesert(i)) poi('oasis', `Оазис ${RINGS_NAMES.desert[2 + (dn++ % 8)]}`, [c.x, c.y], {d: 1500});
    else if (isGreen(i)) poi('village', RINGS_NAMES.green[gn++ % RINGS_NAMES.green.length], [c.x, c.y]);
    else if (H[i] > 1200) poi('camp', RINGS_NAMES.mtn[mn++ % RINGS_NAMES.mtn.length], [c.x, c.y]);
  }
  // the chain of fallen rings runs from the Great Ring towards the red massif
  if (ringP[0]) { const [ex, ey] = toWorld(0.43, 0.46); const specs = [[0.32, {d: 1200, t: 70, arc: 160, bury: 25, az: 120, tilt: 20}, 'ring', 'Обломок кольца'], [0.55, {d: 700, t: 50, az: 105}, 'arch', 'Врата предтеч'], [0.8, {d: 1600, t: 90, arc: 210, bury: 30, az: 125, tilt: -14}, 'ring', 'Расколотое кольцо']];
    for (const [t, prm, type, name] of specs) { const x = lerp(ringP[0].x, ex, t), y = lerp(ringP[0].y, ey, t); poi(type, name, site((x - W.ox) / (w * W.k), (y - W.oy) / (h * W.k), (i) => H[i] > 2, 20), prm); } }
  poi('ring', 'Утонувшее кольцо', site(0.53, 0.75, (i) => H[i] < -5, 40), {d: 2200, t: 110, az: 70, tilt: 6, arc: 280, bury: 38});
  // floating islands: an archipelago above the southern slopes of the ridge, a few over the valleys, the gulf and the desert
  const arch0 = site(0.62, 0.27, (i) => H[i] > 500 && H[i] < 1500 && P.mtn[i] > 0.2, 40) || toWorld(0.62, 0.27);
  const tops = ['castle', 'forest', 'ruins', 'forest', 'city'];
  for (let q = 0; q < 5; q++) { const a = q / 5 * Math.PI * 2 + 0.4, r = 4 + q * 2.5; poi('skyisle', ['Небесная цитадель', 'Висячие сады', 'Осколок', 'Зелёный утёс', 'Верхний город'][q], [arch0[0] + Math.cos(a) * r, arch0[1] + Math.sin(a) * r], {d: [700, 420, 260, 380, 560][q], alt: [2300, 1900, 1600, 2000, 2600][q], top: tops[q], fall: q !== 2}); }
  poi('skyisle', 'Остров водопадов', site(0.67, 0.35, (i) => isGreen(i), 30), {d: 480, alt: 650, top: 'forest', fall: true});
  poi('skyisle', 'Страж залива', site(0.55, 0.67, (i) => H[i] < 0, 30), {d: 600, alt: 700, top: 'castle', fall: true});
  poi('skyisle', 'Пустой остров', site(0.36, 0.42, (i) => isDesert(i), 30), {d: 340, alt: 500, top: 'ruins', fall: false});

  yield 'Караванные пути';
  coarse = downsampleBox(H, n, F2);
  const wet = new Float32Array(m * m);
  for (const rv of out.rivers) for (const [x, y] of rv.pts) { const xi = (x / F2) | 0, yi = (y / F2) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) wet[clamp(yi + dy, 0, m - 1) * m + clamp(xi + dx, 0, m - 1)] = 3; }
  const c5 = (p) => [clamp((p.x / F2) | 0, 1, m - 2), clamp((p.y / F2) | 0, 1, m - 2)];
  const oases = out.pois.filter(p => p.type === 'oasis').sort((a, b) => a.x - b.x);
  const caravan = [sahir, ...oases.filter(o => o.x < (mirdan ? mirdan.x : 0) + 40), mirdan, kassar].filter(Boolean);
  const routes = [];
  for (let q = 0; q < caravan.length - 1; q++) routes.push([caravan[q], caravan[q + 1], 6, true]);
  if (mirdan && capital) routes.push([mirdan, capital, 6, true]);
  if (monte && mirdan) routes.push([monte, mirdan, 6, true]);
  for (const [a, b] of [[capital, bellara], [bellara, falls], [bellara, tirena], [capital, estra], [estra, valdor], [valdor, tirena]]) if (a && b) routes.push([a, b, 8, false]);
  const caravanLines = [];
  for (const [a, b, wd, isCaravan] of routes) { const pth = roadPath(coarse, m, mpp * F2, c5(a), c5(b), wet); if (!pth) continue;
    const pts = thinPts(chaikin(pth.map(([x, y]) => [x * F2, y * F2]), 2), 4); out.roads.push({pts, width: wd}); if (isCaravan) caravanLines.push(pts); }
  // outposts every ~30 km along the caravan trails
  let oc = 0;
  for (const pts of caravanLines) { let acc2 = 0;
    for (let q = 1; q < pts.length; q++) { acc2 += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]) * mpp;
      if (acc2 > 30000) { acc2 = 0; const [x, y] = pts[q]; if (!out.pois.some(p => Math.hypot(p.x - x, p.y - y) < 120) && isDesert(idx(x, y))) poi('outpost', `Аванпост ${RINGS_NAMES.desert[(5 + oc++) % 10]}`, [x, y]); } } }

  // the six playable regions of the brief, as outlines to open with the Region tool
  const sq = (p, km) => { if (!p) return null; const r = km * 1000 / mpp / 2; return [[p.x - r, p.y - r], [p.x + r, p.y - r], [p.x + r, p.y + r], [p.x - r, p.y + r]].map(q => [+q[0].toFixed(2), +q[1].toFixed(2)]); };
  const archP = {x: arch0[0], y: arch0[1]};
  for (const [name, p, km] of [['Стартовый каньон', ringP[0], 4], ['Город в скале', kassar, 4], ['Долина водопадов', falls, 6], ['Лазурный залив', capital, 8], ['Виноградные холмы', valdor, 6], ['Небесный архипелаг', archP, 4]]) {
    const pts = sq(p, km); if (pts) out.zones.push({type: 'custom', name: `Регион · ${name}`, pts, outline: true, size_km: km}); }
  return {H, n, S, biome: B, icons: iconsW.length, ref: {x: W.ox, y: W.oy, w: w * W.k, h: h * W.k}, ...out};
}

// The map from the «Кольца» concept board (394×254), used as the top view for the example world
const KOLTSA_MAP = /*@inline:assets/koltsa-map.webp*/'';

