/* ================= Sample world ================= */
function makeSample(){
  const W = newDoc('world'); Object.assign(W, {name: 'Пример: остров', N: 512, km: 40, latN: 55, latS: 40, seed: 7}); active = null; mirror(W);
  generate('continent', 7); buildFields();
  const paint = (cx, cy, r, b) => { for (let y = Math.max(0, cy - r); y < Math.min(N, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(N, cx + r); x++) { const d = Math.hypot(x - cx, y - cy) + (detail[y * N + x] - 0.5) * 40; if (d < r && elev[y * N + x] > 0) biome[y * N + x] = b; } };
  paint(330, 330, 70, 8); paint(220, 150, 60, 3);
  const land = (px, py) => { for (let rr = 0; rr < 120; rr += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(px + Math.cos(a) * rr), y = Math.round(py + Math.sin(a) * rr); if (x >= 0 && y >= 0 && x < N && y < N && elev[y * N + x] > 30 && elev[y * N + x] < 900) return [x, y]; } return null; };
  for (const [x, y, type, name] of [[256, 270, 'city', 'Самтави'], [180, 300, 'village', 'Ахали'], [300, 200, 'castle', 'Цихе'], [340, 330, 'ruins', 'Старый город'], [220, 160, 'temple', 'Джвари']]) { const p = land(x, y); if (p) proposals.push({kind: 'poi', item: {type, name, x: p[0] + 0.5, y: p[1] + 0.5}}); }
  let best = -1, bi = 0; for (let y = 200; y < 312; y++) for (let x = 200; x < 312; x++) { const i = y * N + x; if (elev[i] > best) { best = elev[i]; bi = i; } }
  let x = bi % N, y = (bi / N) | 0; const pts = [[x + 0.5, y + 0.5]];
  for (let step = 0; step < 400 && elev[y * N + x] > -5; step++) {
    let nx = x, ny = y, lo = Infinity;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const v = elev[yy * N + xx] + Math.hypot(dx, dy) * 2 - (dx * 1.5 + dy * 2.5); if (v < lo) { lo = v; nx = xx; ny = yy; } }
    if (nx === x && ny === y) break; x = nx; y = ny; if (step % 3 === 0) pts.push([x + 0.5, y + 0.5]);
  }
  pts.push([x + 0.5, y + 0.5]); if (pts.length > 3) { const rv = {pts, width: 60}; rivers.push(rv); carveRiver(rv); }
  saveActive(); docs.world = W; docs.regions = [];
}

