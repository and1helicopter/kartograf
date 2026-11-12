/* ================= Tools UI ================= */
const ICONS = {
  peak:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 20l6-8 2 2 3-10 3 7 2-1 4 10z"/><path d="M13 4l-1.5 6 2.5 2" stroke-width="1.3"/></svg>',
  terrain:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19l6-9 4 5 3-4 7 8z"/><circle cx="17" cy="6" r="2"/></svg>',
  raise:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 19c3-1 4-9 9-9s6 8 9 9"/><path d="M12 3v6M9 6l3-3 3 3"/></svg>',
  smooth:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 15c3-4 5 2 9-2s6 2 9-1"/><path d="M3 19h18"/></svg>',
  rough:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 16l2-3 2 2 2-5 2 4 2-3 2 3 2-4 2 3 2-2"/><path d="M3 20h18"/></svg>',
  terrace:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 20h4v-4h4v-4h4V8h4V4"/><path d="M3 20h18"/></svg>',
  biome:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/></svg>',
  cliff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9c4-2 8 1 12-1s5-1 6-1"/><path d="M5 9v4M8 9v4M11 9v4M14 8v4M17 8v4"/><path d="M3 19h18"/></svg>',
  plot:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7l7-3 9 4-2 11-12 1z" stroke-dasharray="3 2"/><path d="M9 14h6M12 11v6"/></svg>',
  river:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3c4 3-2 6 2 9s-2 6 2 9"/><path d="M12 3c4 3-2 6 2 9s-2 6 2 9"/></svg>',
  road:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 3L4 21M16 3l4 18"/><path d="M12 4v3M12 10v3M12 16v3"/></svg>',
  poi:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>',
  erase:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 16l9-9 6 6-6 6H8z"/><path d="M14 19h6"/></svg>',
  region:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="11" height="11" stroke-dasharray="3 2"/><circle cx="16" cy="16" r="4"/><path d="M19 19l3 3"/></svg>',
  hand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 12V5a1.5 1.5 0 013 0v6M11 11V4a1.5 1.5 0 013 0v7M14 11V6a1.5 1.5 0 013 0v8c0 4-3 7-6 7s-5-2-7-5l-1-2a1.5 1.5 0 012.5-1.5L8 14"/></svg>',
};
const TOOLS = [
  {id:'terrain', name:'Рельеф', key:'B', group:1, tab:'nature'}, {id:'raise', name:'Поднять / опустить', key:'R', group:1, tab:'nature'},
  {id:'peak', name:'Вершина', key:'Y', group:1, tab:'nature'},
  {id:'flatten', name:'Выровнять до высоты', key:'F', group:1, tab:'nature'},
  {id:'smooth', name:'Сгладить', key:'S', group:1, tab:'nature'}, {id:'rough', name:'Неровность', key:'U', group:1, tab:'nature'}, {id:'erode', name:'Эрозия', key:'W', group:1, tab:'nature'},
  {id:'terrace', name:'Террасы', key:'T', group:1, tab:'nature'}, {id:'cliff', name:'Обрыв', key:'C', group:1, tab:'nature'}, {id:'canyon', name:'Каньон', key:'K', group:1, tab:'nature'},
  {id:'biome', name:'Биом', key:'G', group:2, tab:'nature'},
  {id:'river', name:'Река', key:'V', group:3, tab:'nature'}, {id:'zone', name:'Зона', key:'Z', group:3, tab:'nature'},
  {id:'plot', name:'Участок', key:'P', group:3, tab:'struct'}, {id:'road', name:'Дорога', key:'D', group:3, tab:'struct'},
  {id:'poi', name:'Объект', key:'O', group:3}, {id:'erase', name:'Удалить', key:'E', group:3},
  {id:'region', name:'Регион', key:'M', group:4, worldOnly:true}, {id:'hand', name:'Сдвиг карты', key:'H', group:4},
  {id:'sk_land', name:'Суша', key:'L', group:1, tab:'sketch'}, {id:'sk_sea', name:'Вода', key:'W', group:1, tab:'sketch'},
  {id:'sk_ridge', name:'Хребет', key:'G', group:2, tab:'sketch'}, {id:'sk_valley', name:'Долина', key:'V', group:2, tab:'sketch'}, {id:'sk_gorge', name:'Ущелье, каньон', key:'K', group:2, tab:'sketch'}, {id:'sk_mark', name:'Метка', key:'M', group:2, tab:'sketch'},
  {id:'sk_river', name:'Река', key:'R', group:3, tab:'sketch'}, {id:'sk_road', name:'Дорога', key:'D', group:3, tab:'sketch'}, {id:'sk_erase', name:'Ластик', key:'E', group:4, tab:'sketch'},
];
Object.assign(ICONS, {
  sk_land: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 15c-1-3 1-7 5-8 3-.7 4 1 6 .3s5 .7 5 4-2 6-6 6.5-8-.3-10-2.8z"/><path d="M8 12c2-1 3 1 5 0" stroke-dasharray="2 2"/></svg>',
  sk_sea: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>',
  sk_ridge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19l5-9 3 4 4-8 4 6 4 7z"/><path d="M12 6l1 4"/></svg>',
  sk_mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21s-6-5.5-6-10a6 6 0 0112 0c0 4.5-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
  sk_river: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M7 3c5 3-3 6 2 9s-2 6 3 9"/><path d="M15 3c3 2 0 5 2 7" stroke-width="1.3"/></svg>',
  sk_road: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 21l3-18M16 21l-3-18"/><path d="M12 7v2M12 12v2M12 17v2"/></svg>',
  sk_valley: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 6c4 0 5 11 10 11s6-11 10-11"/><path d="M7 15c3 1.5 7 1.5 10 0" stroke-dasharray="2 2"/></svg>',
  sk_gorge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 5l7 1.5L11 20h2l1-13.5L21 5"/><path d="M6.5 9.5l3 .4M17.5 9.5l-3 .4M7.5 14h2.6M16.5 14h-2.6" stroke-width="1.3"/></svg>',
  sk_erase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 4l5 5-10 10H6l-3-3z"/><path d="M10 21h11M9 8l7 7"/></svg>',
});
const BRUSH_TOOLS = ['terrain','raise','flatten','smooth','rough','erode','terrace','biome'];
const AUTO_ERO_TOOLS = ['terrain','raise','flatten','terrace','cliff','canyon'];
ICONS.flatten = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19c2-1 3-4 5-6h10c2 2 3 5 5 6"/><path d="M7 13h10" stroke-width="2.4"/><path d="M12 3v6M9.5 6.5L12 9l2.5-2.5"/></svg>';
ICONS.canyon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 6h6l1 4h1l1 5h2l1-5h1l1-4h6"/><path d="M11 15c0 2 1 3 1 5" stroke-width="1.4"/><path d="M2 20h20"/></svg>';
ICONS.erode = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3c3 4 5 6.5 5 9a5 5 0 01-10 0c0-2.5 2-5 5-9z"/><path d="M3 20c3-2 5 1 9-1s6 1 9-1"/></svg>';
const LINE_TOOLS = ['river','road','cliff','canyon','plot','zone'];
ICONS.zone = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6.5l6-3 6 3 6-3v14l-6 3-6-3-6 3z" stroke-dasharray="3 2.2"/><path d="M9 3.5v14M15 6.5v14"/></svg>';
// two tabs: «Природа» (relief, water, biomes, zones, natural places) and «Структуры» (plots, roads, settlements, megastructures)
let tab = 'nature';
const lastTool = {nature: 'terrain', struct: 'poi', sketch: 'sk_land'};
const inTab = (t, tb) => tb === 'sketch' ? (t.tab === 'sketch' || t.id === 'hand') : (t.tab !== 'sketch' && (!t.tab || t.tab === tb));
function availTools(){ return TOOLS.filter(t => !(t.worldOnly && isRegion()) && inTab(t, tab)); }
const tabPoiTypes = () => POI_TYPES.filter(t => tab === 'nature' ? NATURE_POI.has(t.id) : !NATURE_POI.has(t.id));
const poiInTab = (p) => tab === 'nature' ? !isStructPoi(p) : isStructPoi(p);
function renderRail(){
  const rail = $('rail'); rail.innerHTML = ''; let g = null;
  rail.setAttribute('aria-label', tab === 'nature' ? 'Инструменты: природа' : 'Инструменты: структуры');
  for (const t of availTools()) {
    if (g !== null && t.group !== g) rail.appendChild(document.createElement('hr')); g = t.group;
    const b = document.createElement('button'); b.className = 'tool'; b.id = 'tool-' + t.id; b.title = `${t.name} (${t.key})`; b.setAttribute('aria-label', t.name);
    b.setAttribute('aria-pressed', String(tool === t.id)); b.innerHTML = ICONS[t.id] + `<span class="k">${t.key}</span>`; b.onclick = () => setTool(t.id);
    rail.appendChild(b);
  }
}
function setTab(tb, keepTool){
  if (tb === tab) return;
  if (draft) finishDraft();
  tab = tb; $('tabNature').setAttribute('aria-selected', String(tb === 'nature')); $('tabStruct').setAttribute('aria-selected', String(tb === 'struct'));
  if (selectedPoi >= 0 && pois[selectedPoi] && !poiInTab(pois[selectedPoi])) selectedPoi = -1;
  if (!keepTool && !availTools().some(t => t.id === tool)) tool = lastTool[tb];
  if (!availTools().some(t => t.id === tool)) tool = availTools()[0].id;
  renderRail(); renderToolBody(); renderProps(); needsDraw = true;
  cv.style.cursor = tool === 'hand' ? 'grab' : (tool === 'poi' || tool === 'erase') ? 'pointer' : 'crosshair';
}
function setTool(id){
  if (draft && id !== tool) finishDraft();
  const t = TOOLS.find(q => q.id === id); if (!t || (t.worldOnly && isRegion())) return;
  if (inSketch() ? !inTab(t, 'sketch') : t.tab === 'sketch') return;
  if (!inTab(t, tab)) { tool = id; setTab(t.tab, true); }
  tool = id; if (t.tab) lastTool[t.tab] = id; else if (id === 'poi') lastTool[tab] = id;
  renderRail(); renderToolBody();
  cv.style.cursor = id === 'hand' ? 'grab' : (id === 'poi' || id === 'erase') ? 'pointer' : 'crosshair'; needsDraw = true;
}
function sliderRow(label, id, min, max, step, value, fmt, on){
  return {html:`<div class="row"><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output id="${id}-o">${fmt(value)}</output></div>`,
    bind(){ const el = $(id), o = $(id + '-o'); el.oninput = () => { const v = +el.value; o.textContent = fmt(v); on(v); }; }};
}
function renderToolBody(){
  if (tab === 'sketch' && sketch) { renderSketchBody(); return; }
  const t = TOOLS.find(x => x.id === tool); $('toolTitle').textContent = t.name;
  const body = $('toolBody'); const parts = [], binds = []; const add = (r) => { parts.push(r.html); binds.push(r.bind); };
  const mpp = mppNow(); const sizeFmt = (v) => fmtLen(v * mpp);
  if (BRUSH_TOOLS.includes(tool)) {
    add(sliderRow('Размер', 'bSize', 2, 220, 1, brush.size, sizeFmt, v => { brush.size = v; needsDraw = true; if (tool === 'terrain' && $('terScale')) { clearTimeout(renderToolBody.t); renderToolBody.t = setTimeout(renderToolBody, 250); } }));
    if (tool !== 'biome') add(sliderRow('Сила', 'bStr', 0.05, 1, 0.05, brush.strength, v => Math.round(v * 100) + '%', v => brush.strength = v));
  }
  if (tool === 'terrain') {
    parts.push('<div class="swatches" role="group" aria-label="Тип местности">' + TERRAIN.map((tr, k) =>
      `<button class="sw" data-ter="${k}" aria-pressed="${k === brush.terrain}"><i style="background:${terrainSwatch(tr.h)}"></i><span>${tr.name}</span><small>${tr.h > 0 ? '+' : ''}${tr.h} м</small></button>`).join('') + '</div>');
    parts.push('<p class="hint">Кисть плавно приводит высоту к выбранному типу. Начните с суши и моря, потом добавьте горы.</p>');
    // the scale: how wide a mountain of this height has to be to stand, against the brush and the map pixel
    const th = TERRAIN[brush.terrain].h;
    if (th >= 1300) { const need = 2 * th / 0.42, br = brush.size * mpp;
      parts.push(`<p class="hint scale${br * 2.2 < need ? ' warn' : ''}" id="terScale">Масштаб: гора ${th} м стоит на подножии шириной ≈ ${fmtLen(need)} (склоны около 23°), а кисть сейчас ${fmtLen(br)}. Массив под горой насыплется сам, когда отпустите кнопку. Пиксель карты — ${fmtLen(mpp)}. Отдельную острую вершину точной высоты удобнее ставить инструментом «Вершина» (Y).</p>`); }
    binds.push(() => body.querySelectorAll('[data-ter]').forEach(b => b.onclick = () => { brush.terrain = +b.dataset.ter; renderToolBody(); }));
  }
  if (tool === 'raise' || tool === 'terrain') { parts.push(`<label class="check"><input type="checkbox" id="bNat" ${brush.natural !== false ? 'checked' : ''}> Естественная форма: отроги, седловины, долины</label>`); binds.push(() => $('bNat').onchange = (e) => brush.natural = e.target.checked); }
  if (tool === 'raise') parts.push(`<p class="hint">Зажмите кнопку на месте — гора растёт, пока держите; ведите — получится хребет. Правая кнопка (или Alt) опускает. В центре кисти примерно ${Math.max(1, Math.round(brush.strength * 70 * clamp(mpp / 78, 0.03, 4)))} м за мазок. С «Естественной формой» гора растёт неровно, а когда отпускаете кнопку, реки прорезают на ней долины и отроги (нужна «Доводка эрозией»). Точную высоту удобнее ставить «Выровнять до высоты» (F).</p>`);
  if (tool === 'flatten') {
    parts.push(`<div class="row"><label for="fH">Высота</label><input id="fH" type="number" step="1" value="${Math.round(brush.flatH)}" style="width:96px;border:1px solid var(--line);border-radius:6px;padding:4px 6px;background:var(--bg);color:var(--ink)"><span>м</span><button class="btn small" id="fPick" aria-pressed="${pickArmed}" title="Щёлкните по карте, чтобы взять высоту точки">Взять с карты</button></div>`);
    add(sliderRow('Край', 'fHard', 0, 0.95, 0.05, brush.flatHard, v => v < 0.3 ? 'мягкий' : v < 0.7 ? 'средний' : 'резкий', v => brush.flatHard = v));
    parts.push(`<div class="seg" role="group" aria-label="Что делать с рельефом"><button data-fm="both" aria-pressed="${brush.flatMode === 'both'}">Поднять и срезать</button><button data-fm="up" aria-pressed="${brush.flatMode === 'up'}">Только поднять</button><button data-fm="down" aria-pressed="${brush.flatMode === 'down'}">Только срезать</button></div>`);
    parts.push('<p class="hint">Кисть приводит рельеф к заданной высоте: плато, полка на склоне, ровная долина, площадка под город. Оранжевый пунктир на карте — где эта высота проходит сейчас, то есть край будущего плато. Alt+щелчок — взять высоту точки.</p>');
    binds.push(() => {
      $('fH').oninput = (e) => { const v = parseFloat(e.target.value); if (isFinite(v)) { brush.flatH = clamp(v, -9000, 9000); needsDraw = true; } };
      $('fPick').onclick = () => { pickArmed = !pickArmed; $('fPick').setAttribute('aria-pressed', String(pickArmed)); if (pickArmed) toast('Щёлкните по карте — возьму высоту этой точки'); };
      body.querySelectorAll('[data-fm]').forEach(b => b.onclick = () => { brush.flatMode = b.dataset.fm; renderToolBody(); });
    });
  }
  if (tool === 'smooth') parts.push('<p class="hint">Сглаживает резкие перепады и швы между мазками.</p>');
  if (tool === 'rough') parts.push('<p class="hint">Добавляет мелкие неровности, чтобы рельеф не выглядел пластиковым.</p>');
  if (tool === 'erode') {
    add(sliderRow('Капли', 'eS', 0.2, 3, 0.1, ero.strength, v => '×' + v.toFixed(1), v => ero.strength = v));
    add(sliderRow('Размыв', 'eD', 0, 1, 0.05, ero.depth, v => Math.round(v * 100) + '%', v => ero.depth = v));
    parts.push(`<label class="check"><input type="checkbox" id="eT" ${ero.talus ? 'checked' : ''}> Осыпи на крутых склонах</label>`);
    parts.push('<button class="btn primary" id="eAll">Размыть всю карту</button><p class="hint mono" id="eroProg" aria-live="polite"></p>');
    add(sliderRow('Долины рек', 'eFl', 0.1, 1, 0.05, ero.fluvial ?? 0.6, v => v < 0.4 ? 'мягкие' : v < 0.75 ? 'глубокие' : 'ущелья', v => ero.fluvial = v));
    parts.push('<button class="btn" id="eFluv">Прорезать речные долины</button>');
    binds.push(() => { $('eFluv').onclick = () => { if (eroding) return; pushUndo(); $('eFluv').disabled = true; $('eroProg').textContent = 'Реки режут долины…';
      setTimeout(() => { try { fluvialCarve(elev, N, mppNow(), ero.fluvial ?? 0.6); markDirty(0, 0, N, N); scheduleSave(); $('eroProg').textContent = 'Готово. Отменить — Ctrl+Z.'; } finally { const b = $('eFluv'); if (b) b.disabled = false; } }, 30); }; });
    parts.push('<p class="hint">Капли дождя стекают по склонам, прорезают овраги и русла, а внизу откладывают осадок. Кистью — на выбранном месте, кнопкой — по всей карте. «Прорезать речные долины» работает крупнее: реки всей карты врезаются в горы сетью долин, между ними встают отроги, у выхода на равнину — ущелья.</p>');
    binds.push(() => { $('eT').onchange = (e) => ero.talus = e.target.checked; $('eAll').onclick = async () => { $('eAll').disabled = true; await erodeAll(); $('eAll').disabled = false; }; });
  }
  if (tool === 'terrace') {
    add(sliderRow('Ступень', 'tStep', 1, 500, 1, brush.terraceStep, v => v + ' м', v => { brush.terraceStep = v; brush.tsUser = true; needsDraw = true; }));
    add(sliderRow('Уступ', 'tRis', 0.06, 0.7, 0.02, brush.terraceRiser, v => v < 0.2 ? 'отвесный' : v < 0.4 ? 'крутой' : 'пологий', v => brush.terraceRiser = v));
    parts.push(`<p class="hint">Превращает склон в уступы: скальные ступени, полки на горе, поля-террасы. Кромки уступов встают на высоты, кратные ступени (${brush.terraceStep}, ${brush.terraceStep * 2}, ${brush.terraceStep * 3} м…), — оранжевые линии на карте показывают, где они пройдут.${mpp > 15 ? ` Пиксель здесь ${fmtLen(mpp)}: мелкие ступени лучше делать на сетке крупнее или в регионе.` : ''}</p>`);
  }
  if (tool === 'peak') {
    const form = brush.peakForm, own = () => { brush.peakPreset = ''; const s = $('pkPre'); if (s) s.value = ''; peakHoverPlan = null; needsDraw = true; };
    parts.push('<div class="field"><label for="pkPre">Образец</label><select id="pkPre">' + Object.entries(PEAK_PRESETS).map(([k, p]) => `<option value="${k}" ${brush.peakPreset === k ? 'selected' : ''}>${p.name} — ${p.h} м</option>`).join('') + `<option value="" ${!brush.peakPreset ? 'selected' : ''}>Своя</option></select></div>`);
    binds.push(() => { $('pkPre').onchange = () => { const k = $('pkPre').value, p = PEAK_PRESETS[k]; brush.peakPreset = k; if (p) Object.assign(brush, {peakForm: p.form, peakH: p.h, peakSteep: p.steep, peakFaces: p.faces, peakTwin: p.twin, peakRough: p.rough, peakWidth: 0}); peakHoverPlan = null; renderToolBody(); needsDraw = true; }; });
    parts.push('<div class="seg seg2" role="group" aria-label="Форма вершины">' + PEAK_FORMS.map(([id, n]) => `<button data-pf="${id}" aria-pressed="${form === id}">${n}</button>`).join('') + '</div>');
    binds.push(() => body.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => { brush.peakForm = b.dataset.pf; if (brush.peakForm === 'twin' && !brush.peakTwin) brush.peakTwin = 900; own(); renderToolBody(); }));
    add(sliderRow('Высота вершины', 'pkH', 500, 8800, 10, brush.peakH, v => v + ' м', v => { brush.peakH = v; own(); }));
    add(sliderRow(form === 'volcano' ? 'Крутизна у вершины' : 'Крутизна граней', 'pkS', 15, 70, 1, brush.peakSteep, v => v + '°', v => { brush.peakSteep = v; own(); }));
    add(sliderRow('Ширина подножия', 'pkW', 0, 40, 0.5, brush.peakWidth, v => v ? v + ' км' : 'авто', v => { brush.peakWidth = v; own(); }));
    if (form !== 'volcano') add(sliderRow('Граней', 'pkF', 3, 6, 1, brush.peakFaces, v => v + '', v => { brush.peakFaces = v; own(); }));
    if (form === 'twin' || form === 'volcano') add(sliderRow(form === 'twin' ? 'Между вершинами' : 'Две вершины на расстоянии', 'pkT', form === 'twin' ? 200 : 0, 4000, 50, brush.peakTwin, v => v ? fmtLen(v) : 'одна', v => { brush.peakTwin = v; own(); }));
    add(sliderRow('Поворот', 'pkR', 0, 359, 1, brush.peakRot, v => v + '°', v => { brush.peakRot = v; own(); }));
    add(sliderRow('Скалы, кулуары', 'pkRo', 0, 1, 0.05, brush.peakRough, v => Math.round(v * 100) + '%', v => { brush.peakRough = v; own(); }));
    parts.push(`<label class="check"><input type="checkbox" id="pkG" ${brush.peakGlacier ? 'checked' : ''}> Снега и ледники</label>`);
    binds.push(() => { $('pkG').onchange = () => { brush.peakGlacier = $('pkG').checked; }; });
    add(sliderRow('Граница снегов', 'pkSn', 1000, 6000, 50, brush.peakSnow, v => v + ' м', v => brush.peakSnow = v));
    parts.push(`<p class="hint">Щелчок по карте ставит вершину. Она вырастает из рельефа вокруг: основание — высота земли там, где будет подножие (пунктирный круг). «Рог» — как Маттерхорн: крутые грани, вырезанные ледниками, острые рёбра и кулуары, у подножия — кары. «Пирамида» — как Тетнульди: ровные грани. «Двуглавая» — как Ушба: две вершины с седловиной. «Вулкан» — как Эльбрус или Казбек: широкий вогнутый конус с промоинами и кратером, можно сделать две вершины. Выше границы снегов пологие места покрываются ледниками, крутые грани остаются скальными. Пиксель здесь ${fmtLen(mpp)}${mpp > 120 ? ' — острые пики лучше ставить в регионе или после «Сетки ×2»' : ''}.</p>`);
  }
  if (tool === 'cliff') {
    parts.push(`<div class="seg" role="group" aria-label="Как сделать перепад"><button data-cm="raise" aria-pressed="${brush.cliffMode === 'raise'}">Поднять верх</button><button data-cm="lower" aria-pressed="${brush.cliffMode === 'lower'}">Опустить низ</button></div>`);
    binds.push(() => body.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { brush.cliffMode = b.dataset.cm; renderToolBody(); }));
    add(sliderRow('Перепад', 'cH', 2, 1000, 1, brush.cliffH, v => v + ' м', v => brush.cliffH = v));
    add(sliderRow('Полки', 'cLd', 0, 5, 1, brush.cliffLedges, v => v ? v + '' : 'нет', v => brush.cliffLedges = v));
    add(sliderRow('Склон', 'cS', 0.5, 60, 0.5, brush.cliffSlope, v => v + ' м', v => brush.cliffSlope = v));
    add(sliderRow('Верх', 'cR', 5, 3000, 5, brush.cliffReach, v => fmtLen(v), v => brush.cliffReach = v));
    add(sliderRow('Неровность', 'cJ', 0, 1, 0.05, brush.cliffJag, v => Math.round(v * 100) + '%', v => brush.cliffJag = v));
    parts.push(`<div class="seg" role="group" aria-label="Где верх обрыва"><button id="cL" aria-pressed="${brush.cliffSide === 1}">Верх слева</button><button id="cRt" aria-pressed="${brush.cliffSide === -1}">Верх справа</button></div>`);
    parts.push(`<p class="hint">Рисуйте кромку обрыва щелчками или ведя мышью; двойной щелчок или Enter — построить. Штрихи на линии смотрят вниз, в сторону низа. «Поднять верх» поднимает площадку над обрывом, «Опустить низ» проваливает землю под ним — например, сброс к морю. Обрыв строится как настоящий уступ (Бук-Клиффс в Юте, края лавовых плато в Грузии): сверху отвесный бронирующий слой, ниже склон и осыпь у подножия; кромка идёт бухтами и мысами, а в стену врезаются короткие каньоны с цирками — их тем больше, чем выше «Неровность». «Склон» — ширина стены: 1–5 м — скала, 20+ м — крутой откос; «Полки» — сколько твёрдых пластов, они идут ровно по высоте. «Верх» — как далеко тянется изменённая площадка. Пиксель здесь ${fmtLen(mpp)}${mpp > 20 ? ' — стена будет шириной в пиксель; для скал крупным планом поднимите сетку или откройте регион' : ''}.</p>`);
    binds.push(() => { $('cL').onclick = () => { brush.cliffSide = 1; renderToolBody(); needsDraw = true; }; $('cRt').onclick = () => { brush.cliffSide = -1; renderToolBody(); needsDraw = true; }; });
  }
  if (tool === 'canyon') {
    add(sliderRow('Глубина', 'kD', 5, 2000, 5, brush.canyonDepth, v => v + ' м', v => { brush.canyonDepth = v; brush.cnUser = true; needsDraw = true; }));
    add(sliderRow('Ширина', 'kT', 10, 8000, 10, brush.canyonTop, v => fmtLen(v), v => { brush.canyonTop = v; brush.cnUser = true; if (brush.canyonFloor > v * 0.8) { brush.canyonFloor = Math.round(v * 0.8); const f = $('kF'); if (f) { f.value = brush.canyonFloor; $('kF-o').textContent = fmtLen(brush.canyonFloor); } } needsDraw = true; }));
    add(sliderRow('Дно', 'kF', 2, 6000, 2, brush.canyonFloor, v => fmtLen(v), v => { brush.canyonFloor = Math.min(v, Math.round(brush.canyonTop * 0.8)); needsDraw = true; }));
    add(sliderRow('Уступы', 'kS', 0, 6, 1, brush.canyonSteps, v => v ? v + '' : 'нет', v => brush.canyonSteps = v));
    add(sliderRow('Неровность', 'kJ', 0, 1, 0.05, brush.canyonJag, v => Math.round(v * 100) + '%', v => brush.canyonJag = v));
    parts.push(`<label class="check"><input type="checkbox" id="kR" ${brush.canyonRiver ? 'checked' : ''}> Пустить реку по дну</label>`);
    parts.push(`<p class="hint">Ставьте точки или ведите мышью — линия сама сгладится в плавные повороты. Начните или закончите у существующего каньона или реки (появится кружок) — получится развилка: боковой каньон, дно которого сойдёт ровно к дну главного, без ступени и ямы. Двойной щелчок или Enter — прорезать. Дно только понижается по ходу каньона, поэтому вода из него вытекает, а через хребет он прорежет проход. Каньон петляет, как река, которая его прорезала, в него впадают боковые каньоны с цирками в верховьях (больше при «Неровности»). Стены — слои породы: «Уступы» 0 — отвесная кромка над осыпным склоном, как у каньонов на лавовых плато Грузии (Дашбаши, Кура у Вардзии); 2 и больше — чередование скал и полок с широкой террасой посередине, как в Каньонлендс (Юта). Полки идут ровно по высоте. «Ширина» — по верху, «Дно» — ровная часть внизу.${brush.canyonTop / mpp < 5 ? ` Сейчас ширина меньше 5 пикселей (пиксель ${fmtLen(mpp)}) — каньон выйдет канавой: сделайте его шире или поднимите сетку.` : ''}</p>`);
    binds.push(() => $('kR').onchange = (e) => brush.canyonRiver = e.target.checked);
  }
  if (AUTO_ERO_TOOLS.includes(tool)) {
    parts.push(`<label class="check"><input type="checkbox" id="aE" ${ero.auto ? 'checked' : ''}> Доводка эрозией после правки</label>`);
    add(sliderRow('Доводка', 'aES', 0.1, 1.5, 0.05, ero.autoStr, v => Math.round(v * 100) + '%', v => ero.autoStr = v));
    parts.push('<p class="hint">Когда отпускаете кнопку, по изменённому месту проходит дождь: промоины на склонах, осыпи у подножий, швы между мазками сглаживаются. Отменяется вместе с правкой (Ctrl+Z).</p>');
    binds.push(() => $('aE').onchange = (e) => { ero.auto = e.target.checked; });
  }
  if (tool === 'biome') {
    parts.push('<div class="swatches" role="group" aria-label="Биом">' + BIOMES.map((b, k) =>
      `<button class="sw" data-bio="${k}" aria-pressed="${k === brush.biome}"><i style="background:${b.color}"></i><span>${b.name}</span>${b.T !== undefined ? `<small>${b.T}° · ${b.P} мм</small>` : ''}</button>`).join('') + '</div>');
    add(sliderRow('Переход', 'bBl', 0, 3000, 10, meta.blend, v => v ? fmtLen(v) : 'авто', v => setBlend(v)));
    parts.push(`<p class="hint">Биом задаёт климат для генерации рельефа и маску растительности. «Авто» стирает нарисованный биом. «Переход» — ширина полосы, где один биом перетекает в другой (на карте и в масках для движка); «авто» — около ${fmtLen(clamp(350 / mpp, 2.5, 40) * mpp)}. Резкая граница — меньше пикселя (${fmtLen(mpp)}).</p>`);
    binds.push(() => body.querySelectorAll('[data-bio]').forEach(b => b.onclick = () => { brush.biome = +b.dataset.bio; renderToolBody(); }));
  }
  if (tool === 'plot') {
    parts.push('<div class="swatches" role="group" aria-label="Тип участка">' + PLOT_TYPES.map((p, k) =>
      `<button class="sw" data-plot="${k}" aria-pressed="${k === brush.plotType}"><i style="background:${p.color}"></i><span>${p.name}</span></button>`).join('') + '</div>');
    parts.push(`<label class="check"><input type="checkbox" id="pFlat" ${brush.flatten ? 'checked' : ''}> Выровнять рельеф под участком</label>`);
    parts.push(`<label class="check"><input type="checkbox" id="pWall" ${brush.plotWall ? 'checked' : ''}> Резкий край (подпорная стена)</label>`);
    add(sliderRow('Откос', 'pM', 1, 300, 1, brush.plotMargin, v => v + ' м', v => brush.plotMargin = v));
    parts.push('<p class="hint">Обведите участок щелчками; двойной щелчок, Enter или щелчок по первой точке замыкает контур. Площадка встаёт на среднюю высоту участка, вокруг — плавный откос.</p>');
    binds.push(() => {
      body.querySelectorAll('[data-plot]').forEach(b => b.onclick = () => { brush.plotType = +b.dataset.plot; renderToolBody(); });
      $('pFlat').onchange = (e) => brush.flatten = e.target.checked; $('pWall').onchange = (e) => brush.plotWall = e.target.checked;
    });
  }
  if (tool === 'zone') {
    parts.push('<div class="swatches" role="group" aria-label="Тип зоны">' + ZONE_TYPES.map((z, k) =>
      `<button class="sw" data-zone="${k}" aria-pressed="${k === brush.zoneType}"><i style="background:${z.color}"></i><span>${z.name}</span>${z.biome ? `<small>${BIOMES[z.biome].name}</small>` : ''}</button>`).join('') + '</div>');
    parts.push(`<label class="check"><input type="checkbox" id="zPaint" ${brush.zonePaint ? 'checked' : ''}> Покрасить биом зоны внутри контура</label>`);
    parts.push('<p class="hint">Обведите зону щелчками, как участок; двойной щелчок или Enter замыкает контур. Зоны — климатические пояса и границы регионов: на карте пунктир с названием, в экспорте маска zones_mask.png и контуры в world.json.</p>');
    if (zones.length) parts.push('<div class="zlist">' + zones.map((z, k) => { const t = ZONE_TYPES.find(q => q.id === z.type) || ZONE_TYPES[4]; return `<div class="row"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${t.color};flex:none"></i><input data-zname="${k}" value="${z.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название зоны" style="flex:1;min-width:0">${z.outline && !isRegion() ? `<button class="btn small" data-zreg="${k}" title="Открыть этот квадрат как детальный регион">Регион</button>` : ''}<button class="btn small" data-zdel="${k}" aria-label="Удалить зону">✕</button></div>`; }).join('') + '</div>');
    binds.push(() => {
      body.querySelectorAll('[data-zone]').forEach(b => b.onclick = () => { brush.zoneType = +b.dataset.zone; renderToolBody(); });
      $('zPaint').onchange = (e) => brush.zonePaint = e.target.checked;
      body.querySelectorAll('[data-zname]').forEach(el => el.oninput = () => { zones[+el.dataset.zname].name = el.value; needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-zdel]').forEach(el => el.onclick = () => { pushUndo(); zones.splice(+el.dataset.zdel, 1); renderToolBody(); needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-zreg]').forEach(el => el.onclick = () => { const z = zones[+el.dataset.zreg]; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of z.pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
        const rect = squareRect([a, b], [c, d]); openRegionDialog(rect); $('regName').value = z.name.replace(/^Регион · /, ''); if (z.size_km >= 6) $('regSize').value = '2048'; updateRegPx(); });
    });
  }
  if (tool === 'river') {
    add(sliderRow('Ширина', 'rW', 2, 400, 1, brush.riverW, v => v + ' м', v => brush.riverW = v));
    parts.push(`<label class="check"><input type="checkbox" id="rAuto" ${brush.riverAutoW ? 'checked' : ''}> Приток и рукав — по ширине главной реки</label>`);
    parts.push(`<div class="field"><label for="rKind">Тип</label><select id="rKind">${[['auto', 'Авто: по ширине и уклону'], ['stream', 'Ручей'], ['mountain', 'Горная, бурная'], ['river', 'Спокойная'], ['navigable', 'Судоходная']].map(([v, t]) => `<option value="${v}" ${(brush.riverKind || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`);
    add(sliderRow('Извилистость', 'rMe', 0, 1, 0.05, brush.riverMeander, v => v < 0.05 ? 'как нарисовано' : v < 0.5 ? 'плавные изгибы' : 'меандры', v => brush.riverMeander = v));
    add(sliderRow('Дельта', 'rDa', 0, 8, 1, brush.deltaArms, v => v ? v + ' ' + plural(v, 'устье', 'устья', 'устьев') : 'нет', v => brush.deltaArms = v));
    add(sliderRow('Веер дельты', 'rDl', 0, 40000, 100, brush.deltaLen, v => v ? fmtLen(v) : 'авто', v => brush.deltaLen = v));
    parts.push(`<label class="check"><input type="checkbox" id="rCarve" ${brush.carve ? 'checked' : ''}> Врезать русло в рельеф</label>`);
    parts.push(`<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" id="rDelta" ${rivers.length ? '' : 'disabled'}>Дельта у последней реки</button></div>`);
    parts.push('<p class="hint">Ставьте точки щелчками или ведите мышью — линия сама сглаживается в плавные повороты. Начните или закончите у существующей реки (появится кружок) — получится развилка: приток, если новая река течёт в неё, или рукав, если вытекает; направление определяется по высоте, рисовать можно с любого конца. Так строится целая сеть: главная река, притоки, притоки притоков. «Дельта» — у устья в море или озере река намоет веер низкой земли и ветвится на протоки, которые снова делятся, до заданного числа устьев; «Веер» — насколько дельта выдвинется в воду. Дельту можно добавить и к уже нарисованной реке кнопкой «Дельта у последней реки». Двойной щелчок или Enter — закончить, Esc — отменить, Ctrl+Z — убрать последнюю реку.</p>');
    binds.push(() => { $('rCarve').onchange = (e) => brush.carve = e.target.checked; $('rAuto').onchange = (e) => brush.riverAutoW = e.target.checked; $('rKind').onchange = (e) => brush.riverKind = e.target.value;
      $('rDelta').onclick = () => { const rv = lastRiver && rivers.includes(lastRiver) ? lastRiver : rivers[rivers.length - 1]; if (!rv) return; pushUndo(); if (!makeDelta(rv, Math.max(2, brush.deltaArms || 4), brush.deltaLen, false)) undo(); else { scheduleSave(); renderToolBody(); } }; });
  }
  if (tool === 'road') {
    add(sliderRow('Ширина', 'dW', 2, 60, 1, brush.roadW, v => v + ' м', v => brush.roadW = v));
    parts.push(`<label class="check"><input type="checkbox" id="dBed" ${brush.roadBed ? 'checked' : ''}> Врезать полотно в склон</label>`);
    parts.push(`<p class="hint">Щелчки по точкам или ведение мышью. Двойной щелчок или Enter — закончить. Полотно выравнивается вдоль дороги (выемки и насыпи)${mpp > 12 ? ' — на этом масштабе незаметно, работает в регионе' : ''}.</p>`);
    binds.push(() => $('dBed').onchange = (e) => brush.roadBed = e.target.checked);
  }
  if (tool === 'poi') {
    const cur = curPoiType();
    parts.push('<div class="swatches" role="group" aria-label="Тип объекта" style="grid-template-columns:1fr 1fr">' + tabPoiTypes().map((p) =>
      `<button class="sw" data-poi="${p.id}" aria-pressed="${p.id === cur}"><canvas width="18" height="18" data-glyph="${p.id}" aria-hidden="true"></canvas><span>${p.name}</span></button>`).join('') + '</div>');
    if (selectedPoi >= 0 && pois[selectedPoi]) {
      const p = pois[selectedPoi];
      parts.push(`<div class="field"><label for="poiName">Название</label><input id="poiName" value="${p.name.replace(/"/g, '&quot;')}" maxlength="60"></div>
        <div class="field"><label for="poiType">Тип</label><select id="poiType">${tabPoiTypes().map(t => `<option value="${t.id}" ${t.id === p.type ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>
`);
      const pd = POI_DEFAULTS[p.type]; let armed = true;
      const changed = () => { if (armed) { pushUndo(); armed = false; } needsDraw = true; scheduleSave(); if (view === '3d' && T3) placePois3D(); };
      const deg = (v) => v + '°';
      if (pd) {
        if ('d' in pd) add(sliderRow(p.type === 'skyisle' ? 'Диаметр' : STRUCT.has(p.type) ? 'Диаметр' : 'Размер', 'pD', 20, 3000, 10, p.d ?? pd.d, v => fmtLen(v), v => { p.d = v; changed(); }));
        if ('t' in pd) add(sliderRow('Толщина', 'pT', 4, 200, 1, p.t ?? pd.t, v => v + ' м', v => { p.t = v; changed(); }));
        if ('az' in pd) add(sliderRow('Направление', 'pAz', 0, 179, 1, p.az ?? pd.az, deg, v => { p.az = v; changed(); }));
        if ('tilt' in pd) add(sliderRow('Наклон', 'pTi', -40, 40, 1, p.tilt ?? pd.tilt, deg, v => { p.tilt = v; changed(); }));
        if ('arc' in pd) add(sliderRow('Целая дуга', 'pAr', 30, 360, 5, p.arc ?? pd.arc, deg, v => { p.arc = v; changed(); }));
        if ('bury' in pd) add(sliderRow('В земле', 'pBu', 0, 45, 1, p.bury ?? pd.bury, v => v + '%', v => { p.bury = v; changed(); }));
        if ('alt' in pd) add(sliderRow('Над землёй', 'pAl', 20, 2000, 10, p.alt ?? pd.alt, v => fmtLen(v), v => { p.alt = v; changed(); }));
        if ('top' in pd) parts.push(`<div class="field"><label for="pTop">Наверху</label><select id="pTop">${ISLE_TOPS.map(t => `<option value="${t.id}" ${t.id === (p.top || pd.top) ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>`);
        if ('fall' in pd) parts.push(`<label class="check"><input type="checkbox" id="pFall" ${(p.fall ?? pd.fall) ? 'checked' : ''}> Водопад с края</label>`);
        binds.push(() => { if ($('pTop')) $('pTop').onchange = (e) => { p.top = e.target.value; changed(); }; if ($('pFall')) $('pFall').onchange = (e) => { p.fall = e.target.checked; changed(); }; });
        parts.push(`<p class="hint">${STRUCT.has(p.type) ? 'Направление — куда смотрит плоскость кольца (0° — с севера на юг). «Целая дуга» — сколько от кольца уцелело, «В земле» — насколько оно ушло в грунт. В 3D кольцо видно сразу.' : p.type === 'skyisle' ? 'Остров рисуется на карте тенью нужного размера, в 3D — висит на заданной высоте над рельефом.' : 'Размер — площадь, которую займёт объект: в движке под неё отводится место.'}</p>`);
      }
      parts.push(`<button class="btn danger" id="poiDel">Удалить объект</button>`);
      binds.push(() => {
        $('poiName').oninput = (e) => { p.name = e.target.value; needsDraw = true; scheduleSave(); };
        $('poiType').onchange = (e) => { pushUndo(); p.type = e.target.value; for (const [k, v] of Object.entries(POI_DEFAULTS[p.type] || {})) if (p[k] === undefined) p[k] = v; renderToolBody(); needsDraw = true; scheduleSave(); };
        $('poiDel').onclick = () => { pushUndo(); pois.splice(selectedPoi, 1); selectedPoi = -1; renderToolBody(); needsDraw = true; scheduleSave(); };
      });
    } else parts.push(`<p class="hint">Щелчок по карте ставит объект. Щелчок по объекту выбирает его, перетаскивание двигает.${tab === 'nature' ? ' Здесь природные места: пещеры, оазисы, вершины. Города, кольца и руины — во вкладке «Структуры».' : proposals.some(q => q.kind === 'poi') && showProps ? ' Щелчок по пунктирному предложению ставит именно его.' : ''}</p>`);
    binds.push(() => {
      body.querySelectorAll('[data-poi]').forEach(b => b.onclick = () => { brush.poiT[tab] = b.dataset.poi; renderToolBody(); });
      body.querySelectorAll('canvas[data-glyph]').forEach(c => { const g = c.getContext('2d'); poiGlyph(g, c.dataset.glyph, 9, 9, 5.5); g.lineWidth = 1.4; g.strokeStyle = cssVar('--ink'); g.fillStyle = cssVar('--ink'); if (!NOFILL.has(c.dataset.glyph)) g.fill(); g.stroke(); });
    });
  }
  if (tool === 'erase') parts.push(`<p class="hint">${tab === 'nature' ? 'Щелчок по реке, обрыву, зоне или природному объекту удаляет его.' : 'Щелчок по дороге, участку, объекту или зданию импортированного города удаляет его (город — целиком).'} Рельеф, который они изменили, остаётся — для этого есть Ctrl+Z.</p>`);
  if (tool === 'region') parts.push('<p class="hint">Протяните квадрат по карте мира — откроется детальная карта этого участка. Щелчок по готовому региону открывает его. Хорошие размеры: 1–4 км для города с окрестностями, 5–10 км для долины.</p>');
  if (tool === 'hand') parts.push('<p class="hint">Перетаскивайте карту. В любом инструменте сдвиг работает с зажатым пробелом или средней кнопкой.</p>');
  const nNat = pois.filter(p => !isStructPoi(p)).length;
  parts.push(tab === 'nature' ? `<p class="hint mono">Рек ${rivers.length} · обрывов ${cliffs.length} · зон ${zones.length} · природных мест ${nNat}</p>`
    : `<p class="hint mono">Объектов ${pois.length - nNat} · дорог ${roads.length} · участков ${plots.length}${towns.length ? ` · городов ${towns.length}` : ''}</p>`);
  body.innerHTML = parts.join(''); binds.forEach(f => f());
}

