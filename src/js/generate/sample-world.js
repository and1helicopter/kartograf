/* An editable island chain. All elevations, rivers and annotations are ordinary project data. */
function makeSample() {
  const W = newDoc('world');
  Object.assign(W, {name: tr('Архипелаг Астер'), N: 512, km: 92, latN: 55, latS: 40, seed: 7});
  active = null;
  mirror(W);
  const H = sampleHeights();
  const it = evolveRelief(H, N, mppNow(), {seed: 17, noCone: true, res: 512});
  let step = it.next();
  while (!step.done) step = it.next();
  elev = step.value;
  biome = new Uint8Array(N * N);
  const {rec, acc} = drainage(elev, N),
    seen = new Set();
  for (let i = 0; i < elev.length; i++) {
    if (acc[i] < 230 || elev[i] <= 0 || seen.has(i)) continue;
    const pts = [];
    for (let j = i; j >= 0; j = rec[j]) {
      pts.push([(j % N) + 0.5, Math.floor(j / N) + 0.5]);
      if (seen.has(j)) break;
      seen.add(j);
    }
    if (pts.length > 22) rivers.push({pts: chaikin(pts, 2), width: 50, runoff: true});
  }
  rivers.forEach((r) => (r.falls = findFalls(r)));
  sampleNames();
  for (const p of pois.filter((p) => p.type === 'city' || p.type === 'castle')) {
    const options = {
      ...townDefaults,
      seed: Math.floor(p.x * 131),
      radius: p.type === 'city' ? 305 : 145,
    };
    const t = planTown(townOutline(p.x, p.y, options), p.name, options);
    if (!t.error) towns.push(t);
  }
  saveActive();
  docs.world = W;
  docs.regions = [];
}

function sampleHeights() {
  const nz = makeNoise(83),
    H = new Float32Array(N * N);
  const islands = [
    [242, 242, 135, 153],
    [145, 195, 82, 62],
    [289, 143, 60, 86],
    [350, 313, 93, 55],
    [175, 351, 72, 50],
    [111, 393, 32, 37],
    [395, 194, 25, 33],
    [84, 275, 31, 32],
    [325, 419, 42, 30],
    [194, 83, 35, 28],
  ];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x + (nz.fbm(x / 94, y / 94, 7) - 0.5) * 86,
        v = y + (nz.fbm(x / 81 + 13, y / 81, 7) - 0.5) * 84;
      let d = -Infinity;
      for (const [cx, cy, w, h] of islands)
        d = Math.max(
          d,
          (1 - Math.sqrt(((u - cx) / w) ** 2 + ((v - cy) / h) ** 2)) * Math.min(w, h),
        );
      const coast = Math.min(
        d - 15 + 72 * (nz.fbm(x / 42, y / 42, 6) - 0.5) + 28 * (nz.fbm(x / 12, y / 12, 5) - 0.5),
        Math.min(x, y, N - 1 - x, N - 1 - y) * 2 - 58,
      );
      const ridge = (cx, cy, w, h, s) =>
        Math.exp(-(((u - cx) / w) ** 2 + ((v - cy - (u - cx) * s) / h) ** 2));
      const peaks =
        ridge(220, 214, 75, 37, 0.82) +
        ridge(285, 155, 46, 30, -1.5) +
        ridge(328, 318, 51, 24, 0.6) +
        ridge(166, 339, 42, 22, -0.38);
      H[y * N + x] =
        coast < 0
          ? Math.max(-3200, coast * 38)
          : Math.min(coast / 23, 1) *
            (55 +
              300 * nz.fbm(x / 70, y / 70, 5) +
              peaks * (1300 + 5500 * nz.fbm(x / 27, y / 27, 6)));
    }
  return H;
}

function sampleNames() {
  for (const [px, py, type, name] of [
    [138, 180, 'port', 'Вестхольм'],
    [285, 106, 'castle', 'Нордхейм'],
    [248, 282, 'city', 'Астера'],
    [370, 322, 'port', 'Миравель'],
    [143, 360, 'castle', 'Вальден'],
  ]) {
    let best = Infinity,
      index = -1;
    for (let y = py - 48; y <= py + 48; y++)
      for (let x = px - 48; x <= px + 48; x++) {
        const i = y * N + x,
          h = elev[i],
          cost = (x - px) ** 2 + (y - py) ** 2 + h * (type === 'port' ? 15 : 1);
        if (h > 0 && cost < best) {
          best = cost;
          index = i;
        }
      }
    if (index >= 0) pois.push({type, name, x: (index % N) + 0.5, y: Math.floor(index / N) + 0.5});
  }
  pois.push(
    {type: 'label', name: 'Северное море', x: 101, y: 97},
    {type: 'label', name: 'Южный пролив', x: 260, y: 441},
  );
}
