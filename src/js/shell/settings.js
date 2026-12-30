/* ================= Settings: language and map style ================= */
const STYLE_LIB_KEY = 'kartograf.styles', LANG_KEY = 'kartograf.lang';
function styleLib(){ try { const a = JSON.parse(localStorage.getItem(STYLE_LIB_KEY) || '[]'); return Array.isArray(a) ? a.filter(s => s && s.id) : []; } catch { return []; } }
function styleLibSave(list){ try { localStorage.setItem(STYLE_LIB_KEY, JSON.stringify(list)); } catch {} }
function styleLibPut(st){ const d = styleDiff(st), list = styleLib().filter(s => s.id !== d.id); list.push(d); styleLibSave(list); }
// a small painted scene of the style: sky, a hill with its light, trees of its kind, water with its depths
function stylePreview(cv, st){
  const W = cv.width, H = cv.height, px = Math.max(1, st.map.pixel | 0), w = Math.ceil(W / px), h = Math.ceil(H / px);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const sk = g.createLinearGradient(0, 0, 0, h * 0.62); sk.addColorStop(0, st.sky.zenith); sk.addColorStop(1, st.sky.horizon); g.fillStyle = sk; g.fillRect(0, 0, w, h);
  const P = st.palette, cel = st.map.light !== 'smooth', facet = st.map.light === 'facet';
  const hill = (x0, x1, top, base, col, rock) => {
    const n = facet ? 5 : 26, pts = []; for (let k = 0; k <= n; k++) { const t = k / n, y = base - (base - top) * Math.pow(Math.sin(Math.PI * t), facet ? 1 : 1.6) * (1 - 0.12 * Math.sin(t * 17)); pts.push([x0 + (x1 - x0) * t, y]); }
    const peak = pts.reduce((a, b) => b[1] < a[1] ? b : a);
    g.beginPath(); g.moveTo(x0, base); pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(x1, base); g.closePath();
    if (cel) { g.fillStyle = col; g.fill(); g.save(); g.clip(); g.fillStyle = 'rgba(30,20,50,.28)'; g.beginPath(); g.moveTo(peak[0], peak[1]); pts.filter(p => p[0] >= peak[0]).forEach(p => g.lineTo(p[0], p[1])); g.lineTo(x1, base); g.lineTo(peak[0] + (facet ? 0 : 2), base); g.closePath(); g.fill(); g.restore(); }
    else { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, col); gr.addColorStop(0.45, col); gr.addColorStop(1, 'rgba(20,20,40,.55)'); g.fillStyle = col; g.fill(); g.fillStyle = gr; g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1; }
    if (rock) { g.fillStyle = P.snow; g.beginPath(); g.moveTo(peak[0] - (x1 - x0) * 0.09, peak[1] + (base - top) * 0.22); g.lineTo(peak[0], peak[1]); g.lineTo(peak[0] + (x1 - x0) * 0.09, peak[1] + (base - top) * 0.22); g.closePath(); g.fill(); }
    if (st.map.ink > 0) { g.strokeStyle = st.map.inkColor; g.lineWidth = Math.max(0.6, st.map.ink * 0.5 / px); g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
  };
  hill(w * 0.38, w * 1.05, h * 0.12, h * 0.68, P.rock, true);
  hill(-w * 0.05, w * 0.62, h * 0.3, h * 0.7, P.alpine, false);
  g.fillStyle = P.meadow; g.fillRect(0, h * 0.62, w, h * 0.1);
  const tree = (x, y, s) => { const tk = st.trees.kind;
    g.fillStyle = P.taiga; if (tk === 'painted' || tk === 'toon') { g.beginPath(); g.arc(x, y - s * 0.9, s * 0.6, 0, 7); g.fill(); if (tk === 'toon') { g.strokeStyle = st.map.inkColor; g.lineWidth = Math.max(0.6, 0.8 / px); g.stroke(); } }
    else { g.beginPath(); g.moveTo(x, y - s * 1.8); g.lineTo(x + s * 0.55, y); g.lineTo(x - s * 0.55, y); g.closePath(); g.fill(); if (tk === 'lowpoly') { g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.moveTo(x, y - s * 1.8); g.lineTo(x + s * 0.55, y); g.lineTo(x, y); g.closePath(); g.fill(); } } };
  for (let k = 0; k < 7; k++) tree(w * (0.08 + k * 0.075), h * 0.7, h * (0.09 + (k % 3) * 0.015));
  const wg = g.createLinearGradient(0, h * 0.72, 0, h); const bands = st.map.water === 'bands';
  if (bands) { g.fillStyle = P.shallow; g.fillRect(0, h * 0.72, w, h * 0.1); g.fillStyle = P.deep; g.fillRect(0, h * 0.82, w, h * 0.18); g.globalAlpha = 0.5; g.fillStyle = P.shallow; g.fillRect(0, h * 0.82, w, h * 0.06); g.globalAlpha = 1; }
  else { wg.addColorStop(0, P.shallow); wg.addColorStop(1, P.deep); g.fillStyle = wg; g.fillRect(0, h * 0.72, w, h * 0.28); }
  if (st.map.foam > 0) { g.fillStyle = st.map.foamColor; g.fillRect(0, h * 0.72, w, Math.max(1, h * 0.025)); }
  const out = cv.getContext('2d'); out.imageSmoothingEnabled = px === 1; out.clearRect(0, 0, W, H); out.drawImage(c, 0, 0, w * px, h * px);
  if (st.map.grain > 0) { const id = out.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 40 * st.map.grain; d[i] += n; d[i + 1] += n; d[i + 2] += n; } out.putImageData(id, 0, 0); }
}
function styleCards(){
  const box = $('styleCards'); box.innerHTML = '';
  const lib = styleLib(), cur = STYLE.id, items = STYLE_ORDER.map(id => styleResolve({id})).concat(lib.map(s => styleResolve(s)));
  if (!items.some(s => s.id === cur)) items.push(STYLE);
  for (const st of items) {
    const b = document.createElement('button'); b.className = 'opt stylecard'; b.setAttribute('aria-pressed', String(st.id === cur)); b.dataset.id = st.id;
    const cv = document.createElement('canvas'); cv.width = 168; cv.height = 72; stylePreview(cv, st);
    const nm = document.createElement('b'); nm.textContent = styleName(st); nm.setAttribute('data-noi18n', '');
    const bl = document.createElement('span'); bl.setAttribute('data-noi18n', ''); bl.textContent = st.blurb ? (st.blurb[lang()] || st.blurb.ru || '') : (lang() === 'en' ? 'Custom style based on ' : 'Свой стиль на основе: ') + styleName(STYLE_PRESETS[st.base]);
    b.append(cv, nm, bl);
    b.onclick = () => { if (!mayEditProject()) return; applyStyle(STYLE_PRESETS[st.id] ? {id: st.id} : st, {custom: !STYLE_PRESETS[st.id]}); styleCards(); if (!$('stEditor').hidden) styleEditor(); toast(tr('Стиль карты') + ': ' + styleName(STYLE)); };
    box.appendChild(b);
  }
  $('stDel').hidden = !lib.some(s => s.id === cur);
}
// the editor is built from STYLE_FIELDS; editing a built-in style makes an own copy of it first
let stEditTimer = 0;
function styleEditor(){
  const box = $('stEditor'); box.innerHTML = '';
  const nameRow = document.createElement('div'); nameRow.className = 'field';
  nameRow.innerHTML = '<label for="stName">Название стиля</label><input id="stName" maxlength="60" data-noi18n>';
  box.appendChild(nameRow); $('stName').value = styleName(STYLE);
  $('stName').oninput = () => { if (!mayEditProject(() => { $('stName').value = styleName(STYLE); })) return; ownStyle(); STYLE.name = {ru: $('stName').value, en: $('stName').value}; styleLibPut(STYLE); if (docs.world) docs.world.style = styleDiff(STYLE); clearTimeout(stEditTimer); stEditTimer = setTimeout(styleCards, 400); };
  let sec = null, body = null;
  for (const [s, path, kind, label, ex] of STYLE_FIELDS) {
    if (s !== sec) { sec = s; const d = document.createElement('details'); d.className = 'stsec'; if (s === 'Карта в редакторе') d.open = true; const sm = document.createElement('summary'); sm.textContent = s; d.appendChild(sm); body = document.createElement('div'); body.className = 'stgrid'; d.appendChild(body); box.appendChild(d); }
    const row = document.createElement('div'); row.className = 'row strow'; const id = 'st_' + path.replace('.', '_');
    const lb = document.createElement('label'); lb.htmlFor = id; lb.textContent = label.startsWith('biome:') ? BIOMES.find(q => q.id === label.slice(6)).name : label; row.appendChild(lb);
    const v = getPath(STYLE, path); let inp;
    if (kind === 'color') { inp = document.createElement('input'); inp.type = 'color'; inp.value = v; }
    else if (kind === 'range') { inp = document.createElement('input'); inp.type = 'range'; [inp.min, inp.max, inp.step] = ex; inp.value = v; }
    else { inp = document.createElement('select'); for (const [val, t] of ex) { const o = document.createElement('option'); o.value = val; o.textContent = t; inp.appendChild(o); } inp.value = String(v); }
    inp.id = id; row.appendChild(inp);
    if (kind === 'range') { const o = document.createElement('output'); o.textContent = (+v).toFixed(ex[2] < 1 ? 2 : 0); row.appendChild(o); inp.oninput = () => { o.textContent = (+inp.value).toFixed(ex[2] < 1 ? 2 : 0); }; }
    const showValue = () => {
      inp.value = String(getPath(STYLE, path));
      inp.oninput?.();
    };
    inp.addEventListener(kind === 'range' ? 'change' : 'input', () => {
      if (!mayEditProject(showValue)) return;
      ownStyle(); let val = inp.value; if (kind === 'range' || (kind === 'select' && typeof getPath(STYLE_PRESETS.realism, path) === 'number')) val = +val;
      setPath(STYLE, path, val); applyStyle(STYLE, {custom: true}); styleLibPut(STYLE);
      clearTimeout(stEditTimer); stEditTimer = setTimeout(styleCards, 250);
    });
    body.appendChild(row);
  }
  const reset = document.createElement('button'); reset.className = 'btn small'; reset.textContent = 'Сбросить к основе';
  reset.onclick = () => { if (!mayEditProject()) return; const keep = {id: STYLE.id, name: STYLE.name, base: STYLE.base}; applyStyle(STYLE_PRESETS[keep.id] ? {id: keep.id} : keep, {custom: !STYLE_PRESETS[keep.id]}); if (!STYLE_PRESETS[keep.id]) styleLibPut(STYLE); styleEditor(); styleCards(); };
  box.appendChild(reset);
}
// a built-in style turns into the user's own copy the moment it is edited
function ownStyle(){
  if (!STYLE_PRESETS[STYLE.id]) return;
  const base = STYLE.id, nm = STYLE_PRESETS[base].name; STYLE.id = 'custom-' + Date.now().toString(36); STYLE.base = base;
  STYLE.name = {ru: nm.ru + ' (свой)', en: nm.en + ' (custom)'}; delete STYLE.blurb; if ($('stName')) $('stName').value = styleName(STYLE);
}
/* ---------- the look of the interface: a theme (colours, fonts, corners) and the light or dark mode ----------
   A theme is a set of token values under [data-ui="…"] in styles.css; choosing one only sets that attribute. */
const UI_THEMES = [
  {id: 'teal', name: 'Картограф', note: 'Тёмно-бирюзовая шапка, светлые панели'},
  {id: 'graphite', name: 'Графит', note: 'Матовый графит, янтарный акцент, чёткие углы'},
  {id: 'classic', name: 'Топограф', note: 'Бирюза на холодной бумаге'},
  {id: 'parchment', name: 'Пергамент', note: 'Тёплая бумага, сепия, заголовки с засечками'},
  {id: 'fresh', name: 'Свежий', note: 'Белые панели, зелёный акцент, мягкие формы'},
];
const UI_KEY = 'kartograf.ui', MODE_KEY = 'kartograf.mode', UI_DEFAULT = 'teal';
let uiTheme = UI_DEFAULT, uiMode = 'auto';
function applyUi(id, mode){
  uiTheme = UI_THEMES.some(t => t.id === id) ? id : UI_DEFAULT; if (mode) uiMode = ['light', 'dark'].includes(mode) ? mode : 'auto';
  const root = document.documentElement; root.dataset.ui = uiTheme;
  // «как в системе» leaves the attribute to the page that hosts Kartograf; an explicit choice sets it
  if (uiMode === 'auto') { if (root.dataset.kMode) { delete root.dataset.theme; delete root.dataset.kMode; } } else { root.dataset.theme = uiMode; root.dataset.kMode = '1'; }
  refreshMapCol();
}
// the system switching between light and dark changes the tokens too
if (window.matchMedia) { const mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => refreshMapCol()); }
function loadUi(){ let id = null, mode = null; try { id = localStorage.getItem(UI_KEY); mode = localStorage.getItem(MODE_KEY); } catch {}
  // somebody who chose an older theme and never a mode has always seen it dark
  applyUi(id || UI_DEFAULT, mode || (id && id !== UI_DEFAULT ? 'dark' : 'light'));
}
function uiCards(){
  const box = $('uiCards'); box.innerHTML = '';
  for (const t of UI_THEMES) {
    const b = document.createElement('button'); b.className = 'uicard'; b.type = 'button'; b.dataset.ui = t.id; b.setAttribute('aria-pressed', String(t.id === uiTheme));
    b.innerHTML = `<div class="demo"><b>Аа Бб 12</b><i></i><u></u></div><strong>${t.name}</strong><span>${t.note}</span>`;
    b.onclick = () => { applyUi(t.id); try { localStorage.setItem(UI_KEY, uiTheme); } catch {} uiCards(); };
    box.appendChild(b);
  }
  $('setMode').value = uiMode;
}
$('setMode').onchange = () => { applyUi(uiTheme, $('setMode').value); try { localStorage.setItem(MODE_KEY, uiMode); } catch {} };
const SETTINGS_SECTIONS = ['setLook', 'setFrame', 'setMouse', 'setWalk', 'setKeys', 'setStyle', 'setGrid', 'setSaving'];
function showSettingsSection(section){
  SETTINGS_SECTIONS.forEach(id => $(id).hidden = id !== section);
  for (const button of $('setNav').children) button.setAttribute('aria-current', String(button.dataset.section === section));
  $('setModal').querySelector('.dlgbody').scrollTop = 0;
}
for (const button of $('setNav').children) button.onclick = () => showSettingsSection(button.dataset.section);
/** Opens the settings at a section, one of `SETTINGS_SECTIONS`. */
function openSettings(section = 'setLook'){
  uiCards();
  syncMapGrid();
  renderInterfaceSettings();
  renderMouseSettings();
  renderWalkSettings();
  renderKeySettings();
  renderSavingSettings();
  $('setLang').value = lang();
  $('setVscale').value = (active && active.vscale) || 1;
  styleCards();
  $('stEditor').hidden = true;
  $('stEdit').textContent = 'Настроить стиль';
  openModal('setModal', $('setNav').querySelector(`[data-section="${section}"]`));
  showSettingsSection(section);
}
// the filled part of a slider is drawn from its value
document.addEventListener('input', ({target}) => { if (target.type === 'range') target.style.setProperty('--filled', `${(target.value - target.min) / (target.max - target.min) * 100}%`); });
$('setLang').onchange = () => { setLang($('setLang').value); try { localStorage.setItem(LANG_KEY, lang()); } catch {} };
$('setVscale').onchange = (e) => { if (!active || !mayEditProject(() => { e.target.value = active.vscale || 1; })) return; const before = vExag(); active.vscale = clamp(+e.target.value || 1, 0.1, 10); stretchWalk(vExag() / before); e.target.value = active.vscale; if (T3) { T3.group.scale.y = vExag(); drawCaves3D(); placePois3D(); applyOrbit(); } needsDraw = true; scheduleSave(); };
$('stEdit').onclick = () => { const ed = $('stEditor'); ed.hidden = !ed.hidden; $('stEdit').textContent = ed.hidden ? 'Настроить стиль' : 'Скрыть параметры'; if (!ed.hidden) styleEditor(); };
$('stSave').onclick = () => { const full = styleResolve(STYLE); full.format = 'kartograf-style/1'; offerFile(slug(styleName(STYLE)) + '.style.json', JSON.stringify(full, null, 2)); };
$('stLoad').onclick = () => $('stFile').click();
$('stFile').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const o = JSON.parse(await f.text()); if (!o || typeof o !== 'object' || (!o.base && !o.map && !o.palette && !STYLE_PRESETS[o.id])) throw new Error(tr('Это не файл стиля Картографа'));
    if (!mayEditProject()) return; // asked only now: a task may have begun while the file was read
    if (!o.id || STYLE_PRESETS[o.id]) { o.base = o.base || o.id || 'realism'; o.id = 'custom-' + Date.now().toString(36); }
    if (!o.name) o.name = {ru: f.name.replace(/\.(style\.)?json$/i, ''), en: f.name.replace(/\.(style\.)?json$/i, '')};
    const st = styleResolve(o); styleLibPut(st); applyStyle(st, {custom: true}); styleCards(); toast(tr('Стиль загружен') + ': ' + styleName(st));
  } catch (err) { toast(tr('Не удалось загрузить стиль') + ': ' + (err.message || err)); }
};
$('stDel').onclick = () => { if (!mayEditProject()) return; const id = STYLE.id; styleLibSave(styleLib().filter(s => s.id !== id)); applyStyle({id: STYLE.base || 'realism'}); styleCards(); if (!$('stEditor').hidden) styleEditor(); };
styleHooks.push(() => { needsDraw = true; if (isSceneShown() && typeof build3D === 'function' && T3) build3D(true); });

