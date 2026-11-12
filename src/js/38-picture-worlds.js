/* ================= Worlds from a picture: «Кольца» and any colour map ================= */
async function imagePixels(src, maxW){
  const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  const k = Math.min(1, maxW / img.naturalWidth), w = Math.max(16, Math.round(img.naturalWidth * k)), h = Math.max(16, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  return {data: g.getImageData(0, 0, w, h).data, w, h, canvas: c};
}
async function runGen(it, label){
  const t = $('toast'); let r, last = 0;
  while (!(r = it.next()).done) { if (performance.now() - last > 90) { clearTimeout(toastTimer); t.hidden = false; t.textContent = `${label}: ${r.value}…`; await new Promise(res => setTimeout(res, 0)); last = performance.now(); } }
  return r.value;
}
async function runRingsWorld(){
  if (eroding || genBusy) return; genBusy = true; eroding = true;
  try {
    toast('Мир «Кольца»: читаю карту…'); await new Promise(res => setTimeout(res, 30));
    const px = await imagePixels(KOLTSA_MAP, 400);
    const o = await runGen(ringsWorldGen(px.data, px.w, px.h), 'Мир «Кольца»');
    const sp = splitStructures(o, false);
    const W = newDoc('world');
    Object.assign(W, {name: 'Кольца', N: o.n, km: o.S / 1000, latN: 34, latS: 22, seed: 1912, elev: o.H, biome: o.biome, rivers: o.rivers, roads: [], pois: sp.pois, cliffs: o.cliffs, plots: [], zones: o.zones, proposals: sp.proposals,
      ref: {src: KOLTSA_MAP, ...o.ref}});
    docs.world = W; docs.regions = []; active = null;
  } finally { genBusy = false; eroding = false; }
  activate(docs.world); refOn = false; syncRefBtn(); scheduleSave(); toast('Мир «Кольца» готов');
  showBanner('Мир «Кольца»: 100 × 100 км по карте с доски. На карте только природа: пустыня со столовыми горами и оазисами на западе, хребет со снегами на севере, лазурный залив в центре, долины и умеренный пояс на востоке и юге. Кольца, парящие острова, города, храмы и караванные пути ждут во вкладке «Структуры». Пунктирные квадраты — шесть игровых регионов из ТЗ (инструмент «Зона», кнопка «Регион»). Кнопка ◩ справа внизу кладёт исходную карту поверх.');
}
async function runColorImage(file, size, km, seed, name){
  if (eroding || genBusy) return; genBusy = true; eroding = true; let ok = false;
  const url = URL.createObjectURL(file);
  try {
    toast('Читаю картинку…'); await new Promise(res => setTimeout(res, 30));
    const px = await imagePixels(url, 480);
    // keep a light copy as the overlay
    const refC = document.createElement('canvas'); const rk = Math.min(1, 1024 / px.w); refC.width = Math.round(px.w * rk); refC.height = Math.round(px.h * rk); refC.getContext('2d').drawImage(px.canvas, 0, 0, refC.width, refC.height);
    let refSrc = refC.toDataURL('image/webp', 0.85); if (!refSrc.startsWith('data:image/webp')) refSrc = refC.toDataURL('image/jpeg', 0.85);
    const o = await runGen(colorMapGen(px.data, px.w, px.h, {n: size, S: km * 1000, seed}), 'Карта из картинки');
    const W = newDoc('world'); Object.assign(W, {name, N: size, km, latN: 40, latS: 25, seed, elev: o.H, biome: o.biome, rivers: o.rivers, zones: o.zones, ref: {src: refSrc, ...o.ref}});
    docs.world = W; docs.regions = []; active = null; ok = true;
  } catch (e) { toast('Не удалось прочитать картинку'); }
  finally { URL.revokeObjectURL(url); genBusy = false; eroding = false; }
  if (!ok) return;
  activate(docs.world); refOn = false; syncRefBtn(); $('banner').hidden = true; scheduleSave(); toast('Карта создана из картинки');
}
// overlay of the source picture over the map
let refOn = false, refImg = null, refImgSrc = '';
function syncRefBtn(){ const has = !!(active && active.ref && active.ref.src); $('zRef').hidden = !has; $('zRef').setAttribute('aria-pressed', String(has && refOn)); }

