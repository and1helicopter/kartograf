/* ================= Example: detailed island (driver) ================= */
// World 512 px over 4 km plus one 2048 px region covering it: 1.95 m per pixel, ready for a game terrain.
async function makeIslandDemo(say){
  const SEED = 2611; const it = islandGen(SEED); let r, last = 0;
  while (!(r = it.next()).done) { if (performance.now() - last > 90) { say(r.value); await new Promise(res => setTimeout(res, 0)); last = performance.now(); if (busyStop) throw GEN_STOP; } }
  const o = r.value, n = o.n, F = n / 512, km = o.S / 1000;
  const sc = (p) => [+(p[0] / F).toFixed(2), +(p[1] / F).toFixed(2)];
  const R = newDoc('region');
  Object.assign(R, {name: 'Остров, 2 м', N: n, km, latN: 43.05, latS: 43.01, seed: SEED, rect: {x: 0, y: 0, size: 512}, detailAmp: 0,
    elev: o.H, biome: o.biome, rivers: o.rivers, roads: [], pois: o.pois, cliffs: o.cliffs, plots: [], proposals: o.proposals});
  const wb = new Uint8Array(512 * 512); for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) wb[y * 512 + x] = o.biome[(y * F + (F >> 1)) * n + x * F + (F >> 1)];
  const W = newDoc('world');
  Object.assign(W, {name: 'Остров Ветров', N: 512, km, latN: 43.05, latS: 43.01, seed: SEED, elev: downsampleBox(o.H, n, F), biome: wb,
    rivers: o.rivers.map(l => ({width: l.width, pts: l.pts.map(sc)})), roads: [],
    pois: o.pois.map(p => ({...p, x: +(p.x / F).toFixed(2), y: +(p.y / F).toFixed(2)})),
    cliffs: o.cliffs.map(c => ({...c, pts: c.pts.map(sc)})), plots: [],
    proposals: o.proposals.map(pr => ({...pr, item: pr.kind === 'poi' ? {...pr.item, x: +(pr.item.x / F).toFixed(2), y: +(pr.item.y / F).toFixed(2)} : {...pr.item, pts: pr.item.pts.map(sc)}}))});
  docs.world = W; docs.regions = [R]; active = null;
}
async function runIslandDemo(){
  if (eroding || genBusy) return; genBusy = true; eroding = true; let ok = false;
  const say = (m) => busyShow('Остров: ' + m + '…', null, true);
  try {
    say('начинаю'); await new Promise(res => setTimeout(res, 30));
    await makeIslandDemo(say); ok = true;
  } catch (e) { if (e !== GEN_STOP) throw e; }
  finally { genBusy = false; eroding = false; busyHide(); }
  if (!ok) { toast('Остановлено. Карта осталась как была.'); return; }
  activate(docs.regions[0]); scheduleSave(); toast('Остров готов');
  showBanner('Остров Ветров: 4 × 4 км, сетка 2048 (≈2 м на пиксель). Рельеф размыт эрозией в три прохода, по северному берегу и мысу обрывы, реки проложены по рельефу. Постройки на карту не поставлены: гавань с причалом, крепость, маяк, руины, поля и дороги ждут во вкладке «Структуры» — добавьте то, что нужно. Откройте «3D», чтобы рассмотреть вблизи.');
}

