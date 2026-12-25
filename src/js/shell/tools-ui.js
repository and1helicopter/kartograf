/* ================= Tools UI ================= */
const ICONS = {
  peak:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 20l6-8 2 2 3-10 3 7 2-1 4 10z"/><path d="M13 4l-1.5 6 2.5 2" stroke-width="1.3"/></svg>',
  terrain:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19l6-9 4 5 3-4 7 8z"/><circle cx="17" cy="6" r="2"/></svg>',
  raise:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 19c3-1 4-9 9-9s6 8 9 9"/><path d="M12 3v6M9 6l3-3 3 3"/></svg>',
  smooth:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 15c3-4 5 2 9-2s6 2 9-1"/><path d="M3 19h18"/></svg>',
  rough:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 16l2-3 2 2 2-5 2 4 2-3 2 3 2-4 2 3 2-2"/><path d="M3 20h18"/></svg>',
  terrace:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 20h4v-4h4v-4h4V8h4V4"/><path d="M3 20h18"/></svg>',
  materials:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 7 12 2 22 7 12 12zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>',
  biome:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/></svg>',
  cliff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9c4-2 8 1 12-1s5-1 6-1"/><path d="M5 9v4M8 9v4M11 9v4M14 8v4M17 8v4"/><path d="M3 19h18"/></svg>',
  town:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 20V9l5-4 5 4v11H3m10 0h8V5h-2v2h-4V5h-2v4M7 20v-6h2v6m7-8h2m-2 4h2"/></svg>',
  plot:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7l7-3 9 4-2 11-12 1z" stroke-dasharray="3 2"/><path d="M9 14h6M12 11v6"/></svg>',
  runoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 3v4l8 7v7m0-7 7-7V3m-7 10V3m7 4h4M4 7H1"/></svg>',
  falls:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4h9q7 0 7 7v5M2 8h6q6 0 6 5v4M2 12h5q3 0 3 5m-6 3q2-3 5 0 2-3 5 0 2-3 6 0"/></svg>',
  river:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3c4 3-2 6 2 9s-2 6 2 9"/><path d="M12 3c4 3-2 6 2 9s-2 6 2 9"/></svg>',
  road:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 3L4 21M16 3l4 18"/><path d="M12 4v3M12 10v3M12 16v3"/></svg>',
  poi:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>',
  erase:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 16l9-9 6 6-6 6H8z"/><path d="M14 19h6"/></svg>',
  region:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="11" height="11" stroke-dasharray="3 2"/><circle cx="16" cy="16" r="4"/><path d="M19 19l3 3"/></svg>',
  hand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 12V5a1.5 1.5 0 013 0v6M11 11V4a1.5 1.5 0 013 0v7M14 11V6a1.5 1.5 0 013 0v8c0 4-3 7-6 7s-5-2-7-5l-1-2a1.5 1.5 0 012.5-1.5L8 14"/></svg>',
};
// rail groups in rail order; the label heads the group
const TOOL_GROUPS = {shape: 'Форма', finish: 'Отделка', edge: 'Обрывы и каньоны', water: 'Вода', cover: 'Биомы и зоны', build: 'Постройки', place: 'Объекты', sk1: 'Берег', sk2: 'Горы и метки', sk3: 'Реки и дороги', sk4: 'Правка', nav: 'Карта'};
// desc: one line on what the tool does — the tooltip in the rail and the first line of the tool panel
const TOOLS = [
  {id:'terrain', name:'Местность', key:'B', group:'shape', tab:'nature', desc:'Красит тип местности: кисть плавно приводит высоту к морю, равнине, холмам или горам.'},
  {id:'raise', name:'Поднять / опустить', key:'R', group:'shape', tab:'nature', desc:'Поднимает рельеф под кистью, пока держите кнопку. С Alt или правой кнопкой — опускает.'},
  {id:'peak', name:'Вершина', key:'Y', group:'shape', tab:'nature', desc:'Ставит щелчком отдельную гору заданной высоты и формы.'},
  {id:'ridge', name:'Хребет', key:'X', group:'shape', tab:'nature', desc:'Кисть поднимает цепь гребней и отрогов, как у горного хребта. С Alt — опускает.'},
  {id:'rock', name:'Скала', key:'J', group:'shape', tab:'nature', desc:'Кисть поднимает скалы: острые выступы вместо гладкого холма. С Alt — срезает.'},
  {id:'flatten', name:'Выровнять до высоты', short:'Выровнять', key:'F', group:'shape', tab:'nature', desc:'Приводит рельеф к заданной высоте: плато, полка на склоне, площадка под город.'},
  {id:'smooth', name:'Сгладить', key:'S', group:'finish', tab:'nature', desc:'Сглаживает резкие перепады и швы между мазками.'},
  {id:'rough', name:'Неровность', key:'U', group:'finish', tab:'nature', desc:'Добавляет мелкие неровности, чтобы рельеф не выглядел пластиковым.'},
  {id:'erode', name:'Эрозия', key:'W', group:'finish', tab:'nature', desc:'Дождь размывает склоны: овраги, русла, осыпи. Кистью — на месте, кнопкой — по всей карте.'},
  {id:'terrace', name:'Террасы', key:'T', group:'finish', tab:'nature', desc:'Превращает склон в уступы: скальные ступени, полки на горе, поля-террасы.'},
  {id:'cliff', name:'Обрыв', key:'C', group:'edge', tab:'nature', desc:'Рисуете линию — вдоль неё встаёт обрыв заданной высоты.'},
  {id:'canyon', name:'Каньон', key:'K', group:'edge', tab:'nature', desc:'Рисуете линию — вдоль неё прорезается каньон со стенами и дном.'},
  {id:'runoff', name:'Сток', key:'Q', group:'water', tab:'nature', desc:'Укажите исток на карте для одной реки или рассчитайте всю сеть по водосборам.'},
  {id:'falls', name:'Водопад', key:'L', group:'water', tab:'nature', desc:'Щелчок на крутом спуске реки добавляет или убирает водопад.'},
  {id:'river', name:'Река', key:'V', group:'water', tab:'nature', desc:'Рисуете русло; река врезается в рельеф. К ней можно добавить притоки и дельту.'},
  {id:'lake', name:'Озеро', key:'N', group:'water', tab:'nature', desc:'Обводите участок — он становится озером на высоте своей самой низкой точки, с пологими берегами.'},
  {id:'materials', name:'Материалы', key:'', group:'cover', tab:'nature', desc:'Выберите стиль мира. Образцы показывают цвет и рельеф текстур для движка.'},
  {id:'biome', name:'Биом', key:'G', group:'cover', tab:'nature', desc:'Красит природную зону: лес, степь, пустыню. От неё зависят цвет карты и растительность.'},
  {id:'veg', name:'Растительность', key:'A', group:'cover', tab:'nature', desc:'Задаёт, сколько растёт деревьев, травы и кустов: в обведённой зоне или по всему биому.'},
  {id:'zone', name:'Зона', key:'Z', group:'cover', tab:'nature', desc:'Обводите область с названием: климатический пояс или граница игрового района. Рельеф не меняется.'},
  {id:'town', name:'Поселение', key:'I', group:'build', tab:'struct', desc:'Щёлкните по суше, участку или значку города. Выберите готовое поселение, чтобы изменить его план.'},
  {id:'plot', name:'Участок', key:'P', group:'build', tab:'struct', desc:'Обводите площадку под постройки: квартал, поле, порт. Может выровнять землю под собой.'},
  {id:'road', name:'Дорога', key:'D', group:'build', tab:'struct', desc:'Рисуете дорогу; полотно может врезаться в склон.'},
  {id:'poi', name:'Объект', key:'O', group:'place', desc:'Ставит на карту отдельное место. Щелчок ставит, щелчок по готовому выбирает, перетаскивание двигает.'},
  {id:'erase', name:'Удалить', key:'E', group:'place', desc:'Щелчок по линии, зоне или объекту удаляет его.'},
  {id:'sk_land', name:'Суша', key:'L', group:'sk1', tab:'sketch', desc:'Обводите сушу: материк и острова.'},
  {id:'sk_sea', name:'Вода', key:'W', group:'sk1', tab:'sketch', desc:'Обводка вырезает воду из суши: заливы, проливы, внутренние моря.'},
  {id:'sk_ridge', name:'Хребет', key:'G', group:'sk2', tab:'sketch', desc:'Проводите линию гор.'},
  {id:'sk_valley', name:'Долина', key:'V', group:'sk2', tab:'sketch', desc:'Проводите широкую долину между горами.'},
  {id:'sk_gorge', name:'Ущелье, каньон', key:'K', group:'sk2', tab:'sketch', desc:'Проводите узкое ущелье или каньон.'},
  {id:'sk_mark', name:'Метка', key:'M', group:'sk2', tab:'sketch', desc:'Отмечаете области (лес, пустыня, болото) и места (город, замок), по желанию с подписью.'},
  {id:'sk_river', name:'Река', key:'R', group:'sk3', tab:'sketch', desc:'Проводите реку от гор к морю.'},
  {id:'sk_road', name:'Дорога', key:'D', group:'sk3', tab:'sketch', desc:'Проводите дорогу между местами.'},
  {id:'sk_erase', name:'Ластик', key:'E', group:'sk4', tab:'sketch', desc:'Щелчок стирает метку, линию или контур суши под курсором.'},
  {id:'region', name:'Регион', key:'M', group:'nav', worldOnly:true, desc:'Выделяете квадрат на карте мира — открывается его отдельная детальная карта.'},
  {id:'hand', name:'Сдвиг карты', key:'H', group:'nav', desc:'Перетаскивает карту. В любом инструменте то же делают пробел с мышью или средняя кнопка.'},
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
const BRUSH_TOOLS = ['terrain','raise','flatten','smooth','rough','erode','terrace','biome','rock','ridge'];
const AUTO_ERO_TOOLS = ['terrain','raise','flatten','terrace','cliff','canyon','rock','ridge'];
ICONS.flatten = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19c2-1 3-4 5-6h10c2 2 3 5 5 6"/><path d="M7 13h10" stroke-width="2.4"/><path d="M12 3v6M9.5 6.5L12 9l2.5-2.5"/></svg>';
ICONS.canyon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 6h6l1 4h1l1 5h2l1-5h1l1-4h6"/><path d="M11 15c0 2 1 3 1 5" stroke-width="1.4"/><path d="M2 20h20"/></svg>';
ICONS.erode = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3c3 4 5 6.5 5 9a5 5 0 01-10 0c0-2.5 2-5 5-9z"/><path d="M3 20c3-2 5 1 9-1s6 1 9-1"/></svg>';
const LINE_TOOLS = ['river','road','cliff','canyon','plot','zone','lake','veg'];
ICONS.veg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l4 6h-2.5l3 4h-3l3 4H7.5l3-4h-3l3-4H8z"/><path d="M12 17v4"/></svg>';
ICONS.lake = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 13c2.5-3 4.5 1 7-1.2s4.5 2 9-1.2"/><path d="M4 17.5c2.5-2.6 4.5.8 7-1s4.5 1.6 9-1"/><path d="M5 8.5c1-3.5 5-5 9-3.5 3 1.2 4 3.5 3 6" stroke-dasharray="2 2"/></svg>';
ICONS.rock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 19l5-8 2 2 4-7 3 5 4 8z"/></svg>';
ICONS.ridge = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 18l4-6 3 2 4-7 4 5 3-3 4 9"/></svg>';
ICONS.zone = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6.5l6-3 6 3 6-3v14l-6 3-6-3-6 3z" stroke-dasharray="3 2.2"/><path d="M9 3.5v14M15 6.5v14"/></svg>';
// two tabs: «Природа» (relief, water, biomes, zones, natural places) and «Структуры» (plots, roads, settlements, megastructures)
let tab = 'nature';
const lastTool = {nature: 'terrain', struct: 'poi', sketch: 'sk_land'};
const inTab = (t, tb) => tb === 'sketch' ? (t.tab === 'sketch' || t.id === 'hand') : (t.tab !== 'sketch' && (!t.tab || t.tab === tb));
function availTools(){ return TOOLS.filter(t => !(t.worldOnly && isRegion()) && inTab(t, tab)); }
const tabPoiTypes = () => POI_TYPES.filter(t => tab === 'nature' ? NATURE_POI.has(t.id) : !NATURE_POI.has(t.id));
const poiInTab = (p) => tab === 'nature' ? !isStructPoi(p) : isStructPoi(p);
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
  if (space==='scene'&&v3.edit&&!BRUSH_TOOLS.includes(id))return;
  if (inSketch() ? !inTab(t, 'sketch') : t.tab === 'sketch') return;
  if (!inTab(t, tab)) { tool = id; setTab(t.tab, true); }
  tool = id; if (t.tab) lastTool[t.tab] = id; else if (id === 'poi') lastTool[tab] = id;
  renderRail(); renderToolBody();
  cv.style.cursor = id === 'hand' ? 'grab' : (id === 'poi' || id === 'erase') ? 'pointer' : 'crosshair'; needsDraw = true;
}
// what the less obvious sliders do — shown when the pointer rests on the row
const SLIDER_TIPS = {bSize: 'Диаметр кисти. Клавиши [ и ] меняют его с клавиатуры', bStr: 'Насколько сильно кисть меняет рельеф за один проход', fHard: 'Насколько резко площадка обрывается по краю кисти',
  eS: 'Сколько дождя прольётся: больше капель — сильнее размыв', eD: 'Насколько глубоко капли врезаются в склон', eFl: 'Насколько глубоко реки врезаются в горы',
  tStep: 'Высота одного уступа', tRis: 'Крутизна стенки между ступенями', cLd: 'Сколько твёрдых пластов выступает из стены', cS: 'Ширина стены обрыва по горизонтали: 1–5 м — скала, 20 м и больше — крутой откос',
  cR: 'Как далеко от кромки тянется изменённая площадка', cJ: 'Насколько изрезана кромка: бухты, мысы, короткие боковые каньоны', kJ: 'Насколько изрезана кромка: бухты, мысы, короткие боковые каньоны',
  kF: 'Ширина ровной части на дне каньона', kS: 'Сколько скальных ступеней на стенах: 0 — отвесная стена над осыпью', pM: 'Ширина плавного перехода от площадки к окружающему рельефу',
  lkDepth: 'Глубина озера вдали от берега', lkBank: 'Насколько круто земля поднимается от воды: меньше — шире и положе берег', rDa: 'На сколько устьев разделится река у моря или озера', rDl: 'Насколько далеко дельта выдвинется в воду', aES: 'Насколько сильно дождь меняет только что нарисованное'};
function sliderRow(label, id, min, max, step, value, fmt, on){
  return {html:`<div class="row"${SLIDER_TIPS[id] ? ` title="${SLIDER_TIPS[id]}"` : ''}><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output id="${id}-o">${fmt(value)}</output></div>`,
    bind(){ const el = $(id), o = $(id + '-o'); el.oninput = () => { const v = +el.value; o.textContent = fmt(v); on(v); }; }};
}
function renderToolBody(){
  $('hudManual').hidden = !isManual() || inSketch();
  if (tab === 'sketch' && sketch) { renderSketchBody(); return; }
  const t = TOOLS.find(x => x.id === tool); $('toolTitle').textContent = t.name;
  const body = $('toolBody'); const parts = [], binds = []; const add = (r) => { parts.push(r.html); binds.push(r.bind); };
  const mpp = mppNow(); const sizeFmt = (v) => fmtLen(v * mpp);
  // settings that are rarely touched sit in a folded block; it remembers whether it was open
  const fold = (key, title, st) => parts.push(`<details class="more" data-more="${key}" ${moreOpen[key] ? 'open' : ''}><summary>${title}${st ? ` <span class="st">${st}</span>` : ''}</summary><div class="morebody">`), unfold = () => parts.push('</div></details>');
  if (t.desc) parts.push(`<p class="what">${t.desc}</p>`);
  // what is already drawn with this tool: resting the pointer on a row marks the object on the map, ✕ removes it
  // (the relief it changed stays; Ctrl+Z brings it back)
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const objList = (kind, arr, label) => { if (!arr.length) return;
    parts.push('<div class="zlist olist">' + arr.map((o, k) => `<div class="row" data-hl="${kind}:${k}"><span class="oname">${label(o, k)}</span><button class="btn small" data-odel="${kind}:${k}" aria-label="Удалить" title="Удалить">✕</button></div>`).join('') + '</div>');
    binds.push(() => body.querySelectorAll(`[data-odel^="${kind}:"]`).forEach(el => el.onclick = () => { pushUndo(); arr.splice(+el.dataset.odel.split(':')[1], 1); hlObj = null; renderToolBody(); needsDraw = true; scheduleSave(); })); };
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
  if (tool === 'raise') parts.push(`<p class="hint">Зажмите кнопку на месте — гора растёт, пока держите; ведите — получится хребет. Правая кнопка (или Alt) опускает. В центре кисти примерно ${Math.max(1, Math.round(brush.strength * 70 * clamp(mpp / 78, 0.03, 4)))} м за мазок. С «Естественной формой» гора растёт неровно, а когда отпускаете кнопку, реки прорезают на ней долины и отроги (нужна «Авто-эрозия» в блоке «После мазка»). Точную высоту удобнее ставить «Выровнять до высоты» (F).</p>`);
  if (tool === 'flatten') {
    parts.push(`<div class="row"><label for="fH">Высота</label><input id="fH" type="number" step="1" value="${Math.round(brush.flatH)}" class="w-num-lg"><span>м</span><button class="btn small" id="fPick" aria-pressed="${pickArmed}" title="Щёлкните по карте, чтобы взять высоту точки">Взять с карты</button></div>`);
    parts.push(`<div class="seg" role="group" aria-label="Что делать с рельефом"><button data-fm="both" aria-pressed="${brush.flatMode === 'both'}">Поднять и срезать</button><button data-fm="up" aria-pressed="${brush.flatMode === 'up'}">Только поднять</button><button data-fm="down" aria-pressed="${brush.flatMode === 'down'}">Только срезать</button></div>`);
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Край', 'fHard', 0, 0.95, 0.05, brush.flatHard, v => v < 0.3 ? 'мягкий' : v < 0.7 ? 'средний' : 'резкий', v => brush.flatHard = v));
    unfold();
    parts.push('<p class="hint">Кисть приводит рельеф к заданной высоте: плато, полка на склоне, ровная долина, площадка под город. Оранжевый пунктир на карте — где эта высота проходит сейчас, то есть край будущего плато. Alt+щелчок — взять высоту точки.</p>');
    binds.push(() => {
      $('fH').oninput = (e) => { const v = parseFloat(e.target.value); if (isFinite(v)) { brush.flatH = clamp(v, -9000, 9000); needsDraw = true; } };
      $('fPick').onclick = () => { pickArmed = !pickArmed; $('fPick').setAttribute('aria-pressed', String(pickArmed)); if (pickArmed) toast('Щёлкните по карте — возьму высоту этой точки'); };
      body.querySelectorAll('[data-fm]').forEach(b => b.onclick = () => { brush.flatMode = b.dataset.fm; renderToolBody(); });
    });
  }
  if (tool === 'erode') {
    add(sliderRow('Капли', 'eS', 0.2, 3, 0.1, ero.strength, v => '×' + v.toFixed(1), v => ero.strength = v));
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Размыв', 'eD', 0, 1, 0.05, ero.depth, v => Math.round(v * 100) + '%', v => ero.depth = v));
    parts.push(`<label class="check"><input type="checkbox" id="eT" ${ero.talus ? 'checked' : ''}> Осыпи на крутых склонах</label>`);
    unfold();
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
    add(sliderRow('Высота вершины', 'pkH', 500, H_MAX, 10, brush.peakH, v => v + ' м', v => { brush.peakH = v; own(); }));
    fold(tool, 'Тонкая настройка');
    add(sliderRow(form === 'volcano' ? 'Крутизна у вершины' : 'Крутизна граней', 'pkS', 15, 70, 1, brush.peakSteep, v => v + '°', v => { brush.peakSteep = v; own(); }));
    add(sliderRow('Ширина подножия', 'pkW', 0, 40, 0.5, brush.peakWidth, v => v ? v + ' км' : 'авто', v => { brush.peakWidth = v; own(); }));
    if (form !== 'volcano') add(sliderRow('Граней', 'pkF', 3, 6, 1, brush.peakFaces, v => v + '', v => { brush.peakFaces = v; own(); }));
    if (form === 'twin' || form === 'volcano') add(sliderRow(form === 'twin' ? 'Между вершинами' : 'Две вершины на расстоянии', 'pkT', form === 'twin' ? 200 : 0, 4000, 50, brush.peakTwin, v => v ? fmtLen(v) : 'одна', v => { brush.peakTwin = v; own(); }));
    add(sliderRow('Поворот', 'pkR', 0, 359, 1, brush.peakRot, v => v + '°', v => { brush.peakRot = v; own(); }));
    add(sliderRow('Скалы, кулуары', 'pkRo', 0, 1, 0.05, brush.peakRough, v => Math.round(v * 100) + '%', v => { brush.peakRough = v; own(); }));
    parts.push(`<label class="check"><input type="checkbox" id="pkG" ${brush.peakGlacier ? 'checked' : ''}> Снега и ледники</label>`);
    binds.push(() => { $('pkG').onchange = () => { brush.peakGlacier = $('pkG').checked; }; });
    add(sliderRow('Граница снегов', 'pkSn', 1000, 6000, 50, brush.peakSnow, v => v + ' м', v => brush.peakSnow = v));
    unfold();
    parts.push(`<p class="hint">Щелчок по карте ставит вершину. Она вырастает из рельефа вокруг: основание — высота земли там, где будет подножие (пунктирный круг). «Рог» — как Маттерхорн: крутые грани, вырезанные ледниками, острые рёбра и кулуары, у подножия — кары. «Пирамида» — как Тетнульди: ровные грани. «Двуглавая» — как Ушба: две вершины с седловиной. «Вулкан» — как Эльбрус или Казбек: широкий вогнутый конус с промоинами и кратером, можно сделать две вершины. Выше границы снегов пологие места покрываются ледниками, крутые грани остаются скальными. Пиксель здесь ${fmtLen(mpp)}${mpp > 120 ? ' — острые пики лучше ставить в регионе или после «Сетки ×2»' : ''}.</p>`);
  }
  if (tool === 'cliff') {
    parts.push(`<div class="seg" role="group" aria-label="Как сделать перепад"><button data-cm="raise" aria-pressed="${brush.cliffMode === 'raise'}">Поднять верх</button><button data-cm="lower" aria-pressed="${brush.cliffMode === 'lower'}">Опустить низ</button></div>`);
    binds.push(() => body.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { brush.cliffMode = b.dataset.cm; renderToolBody(); }));
    add(sliderRow('Перепад', 'cH', 2, 1000, 1, brush.cliffH, v => v + ' м', v => brush.cliffH = v));
    parts.push(`<div class="seg" role="group" aria-label="Где верх обрыва"><button id="cL" aria-pressed="${brush.cliffSide === 1}">Верх слева</button><button id="cRt" aria-pressed="${brush.cliffSide === -1}">Верх справа</button></div>`);
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Полки', 'cLd', 0, 5, 1, brush.cliffLedges, v => v ? v + '' : 'нет', v => brush.cliffLedges = v));
    add(sliderRow('Склон', 'cS', 0.5, 60, 0.5, brush.cliffSlope, v => v + ' м', v => brush.cliffSlope = v));
    add(sliderRow('Верх', 'cR', 5, 3000, 5, brush.cliffReach, v => fmtLen(v), v => brush.cliffReach = v));
    add(sliderRow('Неровность', 'cJ', 0, 1, 0.05, brush.cliffJag, v => Math.round(v * 100) + '%', v => brush.cliffJag = v));
    unfold();
    parts.push(`<p class="hint">Рисуйте кромку обрыва щелчками или ведя мышью; двойной щелчок или Enter — построить. Штрихи на линии смотрят вниз, в сторону низа. «Поднять верх» поднимает площадку над обрывом, «Опустить низ» проваливает землю под ним — например, сброс к морю. Обрыв строится как настоящий уступ (Бук-Клиффс в Юте, края лавовых плато в Грузии): сверху отвесный бронирующий слой, ниже склон и осыпь у подножия; кромка идёт бухтами и мысами, а в стену врезаются короткие каньоны с цирками — их тем больше, чем выше «Неровность». «Склон» — ширина стены: 1–5 м — скала, 20+ м — крутой откос; «Полки» — сколько твёрдых пластов, они идут ровно по высоте. «Верх» — как далеко тянется изменённая площадка. Пиксель здесь ${fmtLen(mpp)}${mpp > 20 ? ' — стена будет шириной в пиксель; для скал крупным планом поднимите сетку или откройте регион' : ''}.</p>`);
    objList('cliff', cliffs, (cl, k) => `Обрыв ${k + 1} · ${fmtLen(cl.height)}`);
    binds.push(() => { $('cL').onclick = () => { brush.cliffSide = 1; renderToolBody(); needsDraw = true; }; $('cRt').onclick = () => { brush.cliffSide = -1; renderToolBody(); needsDraw = true; }; });
  }
  if (tool === 'canyon') {
    add(sliderRow('Глубина', 'kD', 5, 2000, 5, brush.canyonDepth, v => v + ' м', v => { brush.canyonDepth = v; brush.cnUser = true; needsDraw = true; }));
    add(sliderRow('Ширина', 'kT', 10, 8000, 10, brush.canyonTop, v => fmtLen(v), v => { brush.canyonTop = v; brush.cnUser = true; if (brush.canyonFloor > v * 0.8) { brush.canyonFloor = Math.round(v * 0.8); const f = $('kF'); if (f) { f.value = brush.canyonFloor; $('kF-o').textContent = fmtLen(brush.canyonFloor); } } needsDraw = true; }));
    parts.push(`<label class="check"><input type="checkbox" id="kR" ${brush.canyonRiver ? 'checked' : ''}> Пустить реку по дну</label>`);
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Дно', 'kF', 2, 6000, 2, brush.canyonFloor, v => fmtLen(v), v => { brush.canyonFloor = Math.min(v, Math.round(brush.canyonTop * 0.8)); needsDraw = true; }));
    add(sliderRow('Уступы', 'kS', 0, 6, 1, brush.canyonSteps, v => v ? v + '' : 'нет', v => brush.canyonSteps = v));
    add(sliderRow('Неровность', 'kJ', 0, 1, 0.05, brush.canyonJag, v => Math.round(v * 100) + '%', v => brush.canyonJag = v));
    unfold();
    parts.push(`<p class="hint">Ставьте точки или ведите мышью — линия сама сгладится в плавные повороты. Начните или закончите у существующего каньона или реки (появится кружок) — получится развилка: боковой каньон, дно которого сойдёт ровно к дну главного, без ступени и ямы. Двойной щелчок или Enter — прорезать. Дно только понижается по ходу каньона, поэтому вода из него вытекает, а через хребет он прорежет проход. Каньон петляет, как река, которая его прорезала, в него впадают боковые каньоны с цирками в верховьях (больше при «Неровности»). Стены — слои породы: «Уступы» 0 — отвесная кромка над осыпным склоном, как у каньонов на лавовых плато Грузии (Дашбаши, Кура у Вардзии); 2 и больше — чередование скал и полок с широкой террасой посередине, как в Каньонлендс (Юта). Полки идут ровно по высоте. «Ширина» — по верху, «Дно» — ровная часть внизу.${brush.canyonTop / mpp < 5 ? ` Сейчас ширина меньше 5 пикселей (пиксель ${fmtLen(mpp)}) — каньон выйдет канавой: сделайте его шире или поднимите сетку.` : ''}</p>`);
    objList('canyon', canyons, (cn, k) => `Каньон ${k + 1} · глубина ${fmtLen(cn.depth)}`);
    binds.push(() => $('kR').onchange = (e) => brush.canyonRiver = e.target.checked);
  }
  if (AUTO_ERO_TOOLS.includes(tool)) {
    // what happens to the relief when the button is released: one block shared by every relief tool
    const man = isManual();
    fold('after', 'После мазка', man ? 'ручной режим' : ero.auto ? 'авто-эрозия' : 'ничего');
    parts.push(`<label class="check"><input type="checkbox" id="aE" ${ero.auto ? 'checked' : ''} ${man ? 'disabled' : ''}> Авто-эрозия: дождь проходит по правке</label>`);
    add(sliderRow('Сила авто-эрозии', 'aES', 0.1, 1.5, 0.05, ero.autoStr, v => Math.round(v * 100) + '%', v => ero.autoStr = v));
    parts.push(`<label class="check"><input type="checkbox" id="manU" ${man ? 'checked' : ''}> Ручной режим: рельеф остаётся как нарисован</label>`);
    parts.push('<p class="hint">Авто-эрозия: когда отпускаете кнопку, по изменённому месту проходит дождь — промоины на склонах, осыпи у подножий, швы между мазками сглаживаются. Отменяется вместе с правкой (Ctrl+Z). Ручной режим отключает и её, и «Естественную форму»: высоты остаются ровно такими, как нарисованы. Он запоминается для этой карты.</p>');
    unfold();
    binds.push(() => $('aE').onchange = (e) => { ero.auto = e.target.checked; renderToolBody(); });
    binds.push(() => $('manU').onchange = (e) => { if (active) active.manual = e.target.checked; scheduleSave(); renderToolBody(); });
  }
  if (tool === 'biome') {
    parts.push('<div class="swatches" role="group" aria-label="Биом">' + BIOMES.map((b, k) =>
      `<button class="sw" data-bio="${k}" aria-pressed="${k === brush.biome}"><i style="background:${b.color}"></i><span>${b.name}</span>${b.T !== undefined ? `<small>${b.T}° · ${b.P} мм</small>` : ''}</button>`).join('') + '</div>');
    add(sliderRow('Переход', 'bBl', 0, 3000, 10, meta.blend, v => v ? fmtLen(v) : 'авто', v => setBlend(v)));
    parts.push(`<p class="hint">Биом задаёт климат для генерации рельефа и маску растительности. «Авто» стирает нарисованный биом. «Переход» — ширина полосы, где один биом перетекает в другой (на карте и в масках для движка); «авто» — около ${fmtLen(clamp(350 / mpp, 2.5, 40) * mpp)}. Резкая граница — меньше пикселя (${fmtLen(mpp)}).</p>`);
    binds.push(() => body.querySelectorAll('[data-bio]').forEach(b => b.onclick = () => { brush.biome = +b.dataset.bio; renderToolBody(); }));
  }
  if(tool==='materials') materialPanel(parts,binds,add,esc);
  if (tool === 'town') townPanel(parts,binds,add,esc);
  if (tool === 'plot') {
    if(plots.length) {
      parts.push('<button class="btn" id="townFromPlot">Застроить последний участок</button>');
      binds.push(
        () =>
          ($('townFromPlot').onclick = () => {
            setTool('town');
            buildTown({plot: plots.at(-1)});
          }),
      );
    }
    parts.push('<div class="swatches" role="group" aria-label="Тип участка">' + PLOT_TYPES.map((p, k) =>
      `<button class="sw" data-plot="${k}" aria-pressed="${k === brush.plotType}"><i style="background:${p.color}"></i><span>${p.name}</span></button>`).join('') + '</div>');
    parts.push(`<label class="check"><input type="checkbox" id="pFlat" ${brush.flatten ? 'checked' : ''}> Выровнять рельеф под участком</label>`);
    parts.push(`<label class="check"><input type="checkbox" id="pWall" ${brush.plotWall ? 'checked' : ''}> Резкий край (подпорная стена)</label>`);
    add(sliderRow('Откос', 'pM', 1, 300, 1, brush.plotMargin, v => v + ' м', v => brush.plotMargin = v));
    parts.push('<p class="hint">Обведите участок щелчками; двойной щелчок, Enter или щелчок по первой точке замыкает контур. Площадка встаёт на среднюю высоту участка, вокруг — плавный откос.</p>');
    if (plots.length) parts.push('<div class="zlist olist">' + plots.map((pl, k) => { const pt = PLOT_TYPES.find(q => q.id === pl.type) || PLOT_TYPES[0]; return `<div class="row" data-hl="plot:${k}"><i class="dot" style="background:${pt.color}"></i><input data-pname="${k}" value="${esc(pl.name || '')}" maxlength="40" aria-label="Название участка" class="w-grow"><button class="btn small" data-pdel="${k}" aria-label="Удалить участок" title="Удалить">✕</button></div>`; }).join('') + '</div>');
    binds.push(() => {
      body.querySelectorAll('[data-pname]').forEach(el => el.oninput = () => { plots[+el.dataset.pname].name = el.value; needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-pdel]').forEach(el => el.onclick = () => { pushUndo(); plots.splice(+el.dataset.pdel, 1); hlObj = null; renderToolBody(); needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-plot]').forEach(b => b.onclick = () => { brush.plotType = +b.dataset.plot; renderToolBody(); });
      $('pFlat').onchange = (e) => brush.flatten = e.target.checked; $('pWall').onchange = (e) => brush.plotWall = e.target.checked;
    });
  }
  if (tool === 'veg') {
    add(sliderRow('Деревьев на гектар (новая зона)', 'vgDen', 0, 400, 5, brush.vegPerHa, v => v + '', v => brush.vegPerHa = v));
    add(sliderRow('Трава (новая зона)', 'vgGr', 0, 1, 0.05, brush.vegGrass, v => Math.round(v * 100) + '%', v => brush.vegGrass = v));
    add(sliderRow('Кусты (новая зона)', 'vgBu', 0, 1, 0.05, brush.vegBush, v => Math.round(v * 100) + '%', v => brush.vegBush = v));
    fold('vegmix', 'Породы деревьев в новой зоне');
    ['Хвойные', 'Лиственные', 'Пальмы', 'Акации'].forEach((nm, k) => add(sliderRow(nm, 'vgS' + k, 0, 1, 0.05, brush.vegShare[k], v => Math.round(v * 100) + '%', v => brush.vegShare[k] = v)));
    unfold();
    parts.push('<p class="hint">Обведите зону щелчками; двойной щелчок или Enter замыкает контур. Внутри зоны деревья и кусты берутся из её значений, а не из биома. В экспорте — vegetation_mask.png и veg_zones в world.json.</p>');
    if (vegZones.length) parts.push('<div class="zlist">' + vegZones.map((z, k) => `<div class="row" data-hl="veg:${k}"><i class="dot" style="background:${VEG_TYPE.color}"></i><input data-vzname="${k}" value="${z.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название зоны растительности" class="w-grow"><input type="number" min="0" max="500" step="5" value="${Math.round(z.perHa)}" data-vzh="${k}" title="Деревьев на гектар" class="w-num-sm"><input type="number" min="0" max="100" step="5" value="${Math.round(z.grass * 100)}" data-vzg="${k}" title="Трава, %" class="w-num-sm"><button class="btn small" data-vzdel="${k}" aria-label="Удалить зону растительности" title="Удалить">✕</button></div>`).join('') + '</div>');
    fold('vegbio', 'Настроить по биомам');
    parts.push('<p class="hint">Биом даёт растительность по умолчанию: деревьев на гектар, смесь пород, размер, трава и кусты. Числа в списке ниже меняют её по всему биому.</p>');
    parts.push('<div class="vegbiomes"><div class="row vbhead"><span class="w-grow">Биом</span><span class="w-num">дер. на га</span><span class="w-num">трава, %</span></div>' + BIOMES.slice(1).map(b => { const v = vegOfBiome(b.id); return `<div class="row"><span class="w-grow">${b.name}</span><input type="number" min="0" max="500" step="1" value="${Math.round(v.perHa)}" data-vbh="${b.id}" title="Деревьев на гектар" class="w-num"><input type="number" min="0" max="100" step="5" value="${Math.round(v.grass * 100)}" data-vbg="${b.id}" title="Трава, %" class="w-num"></div>`; }).join('') + '</div>');
    unfold();
    binds.push(() => {
      body.querySelectorAll('[data-vbh]').forEach(el => el.oninput = () => { const id = el.dataset.vbh; vegBiome[id] = Object.assign({}, vegBiome[id] || {}, {perHa: +el.value || 0}); scheduleSave(); });
      body.querySelectorAll('[data-vbg]').forEach(el => el.oninput = () => { const id = el.dataset.vbg; vegBiome[id] = Object.assign({}, vegBiome[id] || {}, {grass: clamp((+el.value || 0) / 100, 0, 1)}); scheduleSave(); });
      body.querySelectorAll('[data-vzname]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzname].name = el.value; scheduleSave(); });
      body.querySelectorAll('[data-vzh]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzh].perHa = +el.value || 0; scheduleSave(); });
      body.querySelectorAll('[data-vzg]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzg].grass = clamp((+el.value || 0) / 100, 0, 1); scheduleSave(); });
      body.querySelectorAll('[data-vzdel]').forEach(el => el.onclick = () => { pushUndo(); vegZones.splice(+el.dataset.vzdel, 1); renderToolBody(); needsDraw = true; scheduleSave(); });
    });
  }
  if (tool === 'lake') {
    parts.push('<label class="check"><input type="checkbox" id="fillBasin"> Заполнить впадину щелчком</label>');
    binds.push(
      () =>
        ($('fillBasin').onchange = (e) => {
          if (draft) draft = null;
          hydro.basin = e.target.checked;
          needsDraw = true;
          renderToolBody();
        }),
    );
    if(hydro.basin){
      parts.push('<p class="hint">Щёлкните внутри замкнутой низины. Уровень воды ограничен высотой перелива и заданной глубиной. Рельеф сохранится.</p>');
      binds.push(()=>$('fillBasin').checked=true);
    }
    add(sliderRow('Глубина', 'lkDepth', 1, 300, 1, brush.lakeDepth, v => v + ' м', v => { brush.lakeDepth = v; brush.ldUser = true; }));
    if(!hydro.basin){
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Крутизна берегов', 'lkBank', 10, 60, 1, brush.lakeBank, v => v + '°', v => brush.lakeBank = v));
    parts.push(`<label class="check"><input type="checkbox" id="lkFlood" ${brush.lakeFlood ? 'checked' : ''}> Не менять рельеф: залить только низину</label>`);
    unfold();
    parts.push('<p class="hint">Обведите участок щелчками; двойной щелчок или Enter замыкает контур. Весь участок становится озером на высоте своей самой низкой точки: земля внутри уходит под воду, а вокруг срезается пологими берегами, без отвесных стен. Чем выше была земля на участке, тем шире получится срез. С галочкой «Не менять рельеф» вода встаёт выше самой низкой точки на «Глубину» и заливает только то, что ниже; холмы остаются сушей. Уровень готового озера меняется в списке ниже. Удаление убирает воду, рельеф вернёт Ctrl+Z. В экспорте — lakes_mask.png и список в world.json → lakes.</p>');
    }
    if (lakes.length) parts.push('<div class="zlist">' + lakes.map((l, k) => `<div class="row" data-hl="lake:${k}"><i class="dot" style="background:${LAKE_TYPE.color}"></i><input data-lname="${k}" value="${l.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название озера" class="w-grow"><input type="number" step="1" value="${+l.level.toFixed(1)}" data-llevel="${k}" title="Уровень воды, м" aria-label="Уровень воды, м" class="w-num"><button class="btn small" data-ldel="${k}">Удалить</button></div>`).join('') + '</div>');
    binds.push(() => {
      if ($('lkFlood'))
        $('lkFlood').onchange = (e) => {
          brush.lakeFlood = e.target.checked;
        };
      body.querySelectorAll('[data-lname]').forEach(el => el.oninput = () => { lakes[+el.dataset.lname].name = el.value; needsDraw = true; scheduleSave(); });
      // the level of a finished lake: the water follows at once; one undo step per edited field
      body.querySelectorAll('[data-llevel]').forEach(el => { let armed = true;
        el.oninput = () => { const v = parseFloat(el.value), l = lakes[+el.dataset.llevel]; if (!isFinite(v) || !l) return; if (armed) { pushUndo(); armed = false; } l.level = clamp(v, -H_MAX, H_MAX); rebuildLakes(); lakeDirty(l); scheduleSave(); };
        el.onchange = () => { if (view === '3d') build3D(true); }; });
      body.querySelectorAll('[data-ldel]').forEach(el => el.onclick = () => { pushUndo(); const l = lakes.splice(+el.dataset.ldel, 1)[0]; rebuildLakes(); lakeDirty(l); renderToolBody(); scheduleSave(); });
    });
  }
  if (tool === 'zone') {
    parts.push('<div class="swatches" role="group" aria-label="Тип зоны">' + ZONE_TYPES.map((z, k) =>
      `<button class="sw" data-zone="${k}" aria-pressed="${k === brush.zoneType}"><i style="background:${z.color}"></i><span>${z.name}</span>${z.biome ? `<small>${BIOMES[z.biome].name}</small>` : ''}</button>`).join('') + '</div>');
    parts.push(`<label class="check"><input type="checkbox" id="zPaint" ${brush.zonePaint ? 'checked' : ''}> Покрасить биом зоны внутри контура</label>`);
    parts.push('<p class="hint">Обведите зону щелчками, как участок; двойной щелчок или Enter замыкает контур. Зоны — климатические пояса и границы регионов: на карте пунктир с названием, в экспорте маска zones_mask.png и контуры в world.json.</p>');
    if (zones.length) parts.push('<div class="zlist">' + zones.map((z, k) => { const t = ZONE_TYPES.find(q => q.id === z.type) || ZONE_TYPES[4]; return `<div class="row" data-hl="zone:${k}"><i class="dot" style="background:${t.color}"></i><input data-zname="${k}" value="${z.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название зоны" class="w-grow">${z.outline && !isRegion() ? `<button class="btn small" data-zreg="${k}" title="Открыть этот квадрат как детальный регион">Регион</button>` : ''}<button class="btn small" data-zdel="${k}" aria-label="Удалить зону">✕</button></div>`; }).join('') + '</div>');
    binds.push(() => {
      body.querySelectorAll('[data-zone]').forEach(b => b.onclick = () => { brush.zoneType = +b.dataset.zone; renderToolBody(); });
      $('zPaint').onchange = (e) => brush.zonePaint = e.target.checked;
      body.querySelectorAll('[data-zname]').forEach(el => el.oninput = () => { zones[+el.dataset.zname].name = el.value; needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-zdel]').forEach(el => el.onclick = () => { pushUndo(); zones.splice(+el.dataset.zdel, 1); renderToolBody(); needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-zreg]').forEach(el => el.onclick = () => { const z = zones[+el.dataset.zreg]; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of z.pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
        const rect = squareRect([a, b], [c, d]); openRegionDialog(rect); $('regName').value = z.name.replace(/^Регион · /, ''); if (z.size_km >= 6) $('regSize').value = '2048'; updateRegPx(); });
    });
  }
  if(tool==='runoff'||tool==='falls') waterPanel(parts,binds,add);
  if (tool === 'river') {
    add(sliderRow('Ширина', 'rW', 2, 400, 1, brush.riverW, v => v + ' м', v => brush.riverW = v));
    add(sliderRow('Извилистость', 'rMe', 0, 1, 0.05, brush.riverMeander, v => v < 0.05 ? 'как нарисовано' : v < 0.5 ? 'плавные изгибы' : 'меандры', v => brush.riverMeander = v));
    parts.push(`<label class="check"><input type="checkbox" id="rCarve" ${brush.carve ? 'checked' : ''}> Врезать русло в рельеф</label>`);
    fold(tool, 'Тонкая настройка');
    parts.push(`<label class="check"><input type="checkbox" id="rAuto" ${brush.riverAutoW ? 'checked' : ''}> Приток и рукав — по ширине главной реки</label>`);
    parts.push(`<div class="field"><label for="rKind">Тип</label><select id="rKind">${[['auto', 'Авто: по ширине и уклону'], ['stream', 'Ручей'], ['mountain', 'Горная, бурная'], ['river', 'Спокойная'], ['navigable', 'Судоходная']].map(([v, t]) => `<option value="${v}" ${(brush.riverKind || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`);
    add(sliderRow('Дельта', 'rDa', 0, 8, 1, brush.deltaArms, v => v ? v + ' ' + plural(v, 'устье', 'устья', 'устьев') : 'нет', v => brush.deltaArms = v));
    add(sliderRow('Веер дельты', 'rDl', 0, 40000, 100, brush.deltaLen, v => v ? fmtLen(v) : 'авто', v => brush.deltaLen = v));
    parts.push(`<div class="row wrap"><button class="btn small" id="rDelta" ${rivers.length ? '' : 'disabled'}>Дельта у последней реки</button></div>`);
    unfold();
    parts.push('<p class="hint">Ставьте точки щелчками или ведите мышью — линия сама сглаживается в плавные повороты. Начните или закончите у существующей реки (появится кружок) — получится развилка: приток, если новая река течёт в неё, или рукав, если вытекает; направление определяется по высоте, рисовать можно с любого конца. Так строится целая сеть: главная река, притоки, притоки притоков. «Дельта» — у устья в море или озере река намоет веер низкой земли и ветвится на протоки, которые снова делятся, до заданного числа устьев; «Веер» — насколько дельта выдвинется в воду. Дельту можно добавить и к уже нарисованной реке кнопкой «Дельта у последней реки». Двойной щелчок или Enter — закончить, Esc — отменить, Ctrl+Z — убрать последнюю реку.</p>');
    riverList(parts, binds, esc);
    binds.push(() => { $('rCarve').onchange = (e) => brush.carve = e.target.checked; $('rAuto').onchange = (e) => brush.riverAutoW = e.target.checked; $('rKind').onchange = (e) => brush.riverKind = e.target.value;
      $('rDelta').onclick = () => { const rv = lastRiver && rivers.includes(lastRiver) ? lastRiver : rivers[rivers.length - 1]; if (!rv) return; pushUndo(); if (!makeDelta(rv, Math.max(2, brush.deltaArms || 4), brush.deltaLen, false)) undo(); else { scheduleSave(); renderToolBody(); } }; });
  }
  if (tool === 'road') {
    add(sliderRow('Ширина', 'dW', 2, 60, 1, brush.roadW, v => v + ' м', v => brush.roadW = v));
    parts.push(`<label class="check"><input type="checkbox" id="dBed" ${brush.roadBed ? 'checked' : ''}> Врезать полотно в склон</label>`);
    parts.push(`<p class="hint">Щелчки по точкам или ведение мышью. Двойной щелчок или Enter — закончить. Полотно выравнивается вдоль дороги (выемки и насыпи)${mpp > 12 ? ' — на этом масштабе незаметно, работает в регионе' : ''}.</p>`);
    objList('road', roads, (rd, k) => `Дорога ${k + 1} · ${fmtLen(rd.width)}`);
    binds.push(() => $('dBed').onchange = (e) => brush.roadBed = e.target.checked);
  }
  if (tool === 'poi') {
    const cur = curPoiType();
    parts.push('<div class="swatches two" role="group" aria-label="Тип объекта">' + tabPoiTypes().map((p) =>
      `<button class="sw" data-poi="${p.id}" aria-pressed="${p.id === cur}"><canvas width="18" height="18" data-glyph="${p.id}" aria-hidden="true"></canvas><span>${p.name}</span></button>`).join('') + '</div>');
    if (selectedPoi >= 0 && pois[selectedPoi]) {
      const p = pois[selectedPoi];
      parts.push(`<div class="field"><label for="poiName">Название</label><input id="poiName" value="${p.name.replace(/"/g, '&quot;')}" maxlength="60"></div>
        <div class="field"><label for="poiType">Тип</label><select id="poiType">${tabPoiTypes().map(t => `<option value="${t.id}" ${t.id === p.type ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>
`);
      if (townMarker(p)) {
        parts.push('<button class="btn" id="townFromPoi">План поселения</button>');
        binds.push(
          () =>
            ($('townFromPoi').onclick = () => {
              setTool('town');
              townClick(p.x, p.y);
            }),
        );
      }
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
  const nNat = pois.filter(p => !isStructPoi(p)).length;
  parts.push(tab === 'nature' ? `<p class="hint mono">Рек ${rivers.length} · обрывов ${cliffs.length} · зон ${zones.length} · природных мест ${nNat}</p>`
    : `<p class="hint mono">Объектов ${pois.length - nNat} · дорог ${roads.length} · участков ${plots.length}${towns.length ? ` · городов ${towns.length}` : ''}</p>`);
  body.innerHTML = parts.join(''); binds.forEach(f => f()); tidyToolBody(body);
}
// Folded blocks remember whether they were open; a long explanation folds to three lines with «Подробнее».
const moreOpen = {}, hintOpen = {};
let hlObj = null; // 'kind:index' of the object marked on the map while the pointer rests on its row in a list
function tidyToolBody(body){
  body.querySelectorAll('details[data-more]').forEach(d => d.addEventListener('toggle', () => { moreOpen[d.dataset.more] = d.open; }));
  body.querySelectorAll('[data-hl]').forEach(r => { r.onmouseenter = () => { hlObj = r.dataset.hl; needsDraw = true; }; r.onmouseleave = () => { if (hlObj === r.dataset.hl) { hlObj = null; needsDraw = true; } }; });
  body.querySelectorAll('p.hint:not(.mono):not(.scale)').forEach((p, k) => {
    if (p.textContent.length < 190) return;
    const key = tool + ':' + k, b = document.createElement('button'); b.className = 'linkbtn'; b.type = 'button';
    const set = () => { const open = !!hintOpen[key]; p.classList.toggle('clamp', !open); b.textContent = open ? 'Свернуть' : 'Подробнее'; };
    b.onclick = () => { hintOpen[key] = !hintOpen[key]; set(); }; set(); p.after(b);
  });
}

