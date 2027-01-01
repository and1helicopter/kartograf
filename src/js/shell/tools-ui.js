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
// desc: one line on what the tool does — the tooltip in the strip and the first line of the settings
const TOOLS = [
  {id:'terrain', name:'Задать высоту', short:'Задать', key:'B', group:'shape', tab:'nature', desc:'Кисть плавно приводит землю к выбранной высоте: к морю, равнине, холмам или горам.'},
  {id:'raise', name:'Поднять', key:'R', group:'shape', tab:'nature', get desc() { return `Поднимает рельеф под кистью, пока держите кнопку. С ${reverseName()} — опускает.`; }},
  {id:'peak', name:'Вершина', key:'Y', group:'shape', tab:'nature', desc:'Ставит щелчком отдельную гору заданной высоты и формы.'},
  {id:'ridge', name:'Хребет', key:'X', group:'shape', tab:'nature', get desc() { return `Кисть поднимает цепь гребней и отрогов, как у горного хребта. С ${reverseName()} — опускает.`; }},
  {id:'rock', name:'Скала', key:'J', group:'shape', tab:'nature', get desc() { return `Кисть поднимает скалы: острые выступы вместо гладкого холма. С ${reverseName()} — срезает.`; }},
  {id:'flatten', name:'Выровнять до высоты', short:'Выровнять', key:'F', group:'shape', tab:'nature', desc:'Приводит рельеф к заданной высоте: плато, полка на склоне, площадка под город.'},
  {id:'smooth', name:'Сгладить', key:'S', group:'finish', tab:'nature', desc:'Сглаживает резкие перепады и швы между мазками.'},
  {id:'mask', name:'Маска', key:'', group:'finish', tab:'nature', get desc() { return `Рисует маску слоя рельефа: где слой действует, а где нет. С ${reverseName()} — наоборот. Высоты сама не меняет.`; }},
  {id:'rough', name:'Неровность', key:'U', group:'finish', tab:'nature', desc:'Добавляет мелкие неровности, чтобы рельеф не выглядел пластиковым.'},
  {id:'erode', name:'Эрозия', key:'W', group:'finish', tab:'nature', desc:'Дождь размывает склоны: овраги, русла, осыпи. Кистью — на месте, кнопкой — по всей карте.'},
  {id:'terrace', name:'Террасы', key:'T', group:'finish', tab:'nature', desc:'Превращает склон в уступы: скальные ступени, полки на горе, поля-террасы.'},
  {id:'cliff', name:'Склон', key:'C', group:'edge', tab:'nature', desc:'Рисуете линию — вдоль неё встаёт обрыв или пологий склон заданной высоты.'},
  {id:'canyon', name:'Долина', key:'K', group:'edge', tab:'nature', desc:'Рисуете линию — вдоль неё прорезается каньон или речная долина.'},
  {id:'crest', name:'Хребет или долина линией', short:'Линия хребта', key:'', group:'edge', tab:'nature', desc:'Рисуете линию с точками — вдоль неё поднимается хребет или прорезается долина. Точки, высоту и ширину можно менять и потом.'},
  {id:'runoff', name:'Сток', key:'Q', group:'water', tab:'nature', desc:'Укажите исток на карте для одной реки или рассчитайте всю сеть по водосборам.'},
  {id:'falls', name:'Водопад', key:'L', group:'water', tab:'nature', desc:'Щелчок на крутом спуске реки добавляет или убирает водопад.'},
  {id:'river', name:'Водоток', key:'V', group:'water', tab:'nature', desc:'Ручей, река или канал: от руки, от истока по рельефу или через точки к устью.'},
  {id:'lake', name:'Озеро', key:'N', group:'water', tab:'nature', desc:'Обводите участок — он становится озером на высоте своей самой низкой точки, с пологими берегами.'},
  {id:'materials', name:'Материалы', key:'', group:'cover', tab:'nature', desc:'Выберите стиль мира. Образцы показывают цвет и рельеф текстур для движка.'},
  {id:'biome', name:'Биом', key:'G', group:'cover', tab:'nature', desc:'Красит природную зону: лес, степь, пустыню. От неё зависят цвет карты и растительность.'},
  {id:'veg', name:'Растительность', key:'A', group:'cover', tab:'nature', desc:'Задаёт, сколько растёт деревьев, травы и кустов: в обведённой зоне или по всему биому.'},
  {id:'zone', name:'Область', key:'Z', group:'cover', tab:'nature', desc:'Обводите область с названием: климатический пояс или граница игрового района. Рельеф не меняется.'},
  {id:'town', name:'Поселение', key:'I', group:'build', tab:'struct', desc:'Щёлкните по суше, участку или значку города. Выберите готовое поселение, чтобы изменить его план.'},
  {id:'plot', name:'Участок', key:'P', group:'build', tab:'struct', desc:'Обводите площадку под постройки: квартал, поле, порт. Может выровнять землю под собой.'},
  {id:'road', name:'Дорога', key:'D', group:'build', tab:'struct', desc:'Рисуете дорогу; полотно может врезаться в склон.'},
  {id:'poi', name:'Объект', key:'O', group:'place', desc:'Ставит на карту отдельное место. Щелчок ставит, щелчок по готовому выбирает, перетаскивание двигает.'},
  {id:'erase', name:'Удалить', key:'E', group:'place', desc:'Щелчок по линии, области или объекту удаляет его.'},
  {id:'sk_land', name:'Суша', key:'L', group:'sk1', tab:'sketch', desc:'Обводите сушу: материк и острова.'},
  {id:'sk_sea', name:'Вода', key:'W', group:'sk1', tab:'sketch', desc:'Обводка вырезает воду из суши: заливы, проливы, внутренние моря.'},
  {id:'sk_ridge', name:'Хребет', key:'G', group:'sk2', tab:'sketch', desc:'Проводите линию гор.'},
  {id:'sk_valley', name:'Долина', key:'V', group:'sk2', tab:'sketch', desc:'Проводите широкую долину между горами.'},
  {id:'sk_gorge', name:'Ущелье, каньон', key:'K', group:'sk2', tab:'sketch', desc:'Проводите узкое ущелье или каньон.'},
  {id:'sk_mark', name:'Метка', key:'M', group:'sk2', tab:'sketch', desc:'Отмечаете области (лес, пустыня, болото) и места (город, замок), по желанию с подписью.'},
  {id:'sk_river', name:'Река', key:'R', group:'sk3', tab:'sketch', desc:'Проводите реку от гор к морю.'},
  {id:'sk_road', name:'Дорога', key:'D', group:'sk3', tab:'sketch', desc:'Проводите дорогу между местами.'},
  {id:'sk_erase', name:'Ластик', key:'E', group:'sk4', tab:'sketch', desc:'Щелчок стирает метку, линию или контур суши под курсором.'},
  {id:'sk_select', name:'Выбор в эскизе', short:'Выбор', key:'S', group:'sk4', tab:'sketch', desc:'Щелчок или рамка выбирает элементы эскиза: их можно двигать, править по точкам, разрезать и удалять.'},
  {id:'sk_curve', name:'Кривая по точкам', short:'Кривая', key:'C', group:'sk3', tab:'sketch', desc:'Щелчки ставят точки плавной линии или контура. Enter или двойной щелчок завершает.'},
  {id:'sk_rect', name:'Прямоугольник', key:'Q', group:'sk1', tab:'sketch', desc:'Протяните прямоугольник суши или воды.'},
  {id:'sk_ellipse', name:'Эллипс', key:'O', group:'sk1', tab:'sketch', desc:'Протяните эллипс суши или воды.'},
  {id:'sk_note', name:'Заметка', key:'T', group:'sk2', tab:'sketch', desc:'Щелчок ставит заметку для себя. Генератор её не читает.'},
  {id:'sk_rub', name:'Стереть часть', key:'X', group:'sk4', tab:'sketch', desc:'Проведите по линиям: сотрётся только то, чего коснулся ластик.'},
  {id:'sk_smooth', name:'Сгладить линию', key:'F', group:'sk4', tab:'sketch', desc:'Проведите по линии или берегу: изломы под кистью сгладятся.'},
  {id:'sk_pick', name:'Пипетка', key:'I', group:'sk4', tab:'sketch', desc:'Щелчок по элементу берёт его вид и размеры для следующих.'},
  {id:'region', name:'Регион', key:'M', group:'nav', worldOnly:true, desc:'Выделяете квадрат на карте мира — открывается его отдельная детальная карта.'},
  {id:'drafting', name:'Построения', key:'', group:'nav', desc:'Чертите точки, линии, окружности и контуры, к которым удобно привязывать. Они видны только в редакторе и в игру не попадают.'},
  {id:'select', name:'Выбор', key:'H', group:'nav', desc:'Щелчок выбирает поселение или объект и показывает его в «Свойствах», перетаскивание двигает карту. Рельеф не меняется.'},
  {id:'hand', name:'Сдвиг карты', key:'H', group:'nav', tab:'sketch', get desc() {
    const name = mouseName('sketch', 'pan');
    return name ? `Перетаскивает карту. В любом инструменте то же: пробел с мышью или ${name}.` : 'Перетаскивает карту. В любом инструменте то же делает пробел с мышью.';
  }},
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
const BRUSH_TOOLS = ['terrain','raise','flatten','smooth','rough','erode','terrace','biome','rock','ridge','mask'];
/** The brushes that work on the 3D ground too: a mask is seen only on the 2D map. */
const isBrushOf3D = (id) => BRUSH_TOOLS.includes(id) && id !== 'mask';
ICONS.mask = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 4h18v16H3z"/><path d="M12 4v16"/><path d="M12 7a5 5 0 010 10z" fill="currentColor"/><path d="M12 7a5 5 0 000 10"/></svg>';
const AUTO_ERO_TOOLS = ['terrain','raise','flatten','terrace','cliff','canyon','rock','ridge'];
ICONS.flatten = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 19c2-1 3-4 5-6h10c2 2 3 5 5 6"/><path d="M7 13h10" stroke-width="2.4"/><path d="M12 3v6M9.5 6.5L12 9l2.5-2.5"/></svg>';
ICONS.canyon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 6h6l1 4h1l1 5h2l1-5h1l1-4h6"/><path d="M11 15c0 2 1 3 1 5" stroke-width="1.4"/><path d="M2 20h20"/></svg>';
ICONS.erode = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3c3 4 5 6.5 5 9a5 5 0 01-10 0c0-2.5 2-5 5-9z"/><path d="M3 20c3-2 5 1 9-1s6 1 9-1"/></svg>';
ICONS.crest = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 17l5-7 4 4 4-8 7 11"/><circle cx="7" cy="10" r="1.8"/><circle cx="15" cy="6" r="1.8"/><path d="M2 21h20"/></svg>';
const LINE_TOOLS = ['river','road','cliff','canyon','crest','plot','zone','lake','veg','drafting'];
ICONS.select = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M5 3l14 8-6 2-3 6z"/></svg>';
ICONS.veg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l4 6h-2.5l3 4h-3l3 4H7.5l3-4h-3l3-4H8z"/><path d="M12 17v4"/></svg>';
ICONS.lake = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 13c2.5-3 4.5 1 7-1.2s4.5 2 9-1.2"/><path d="M4 17.5c2.5-2.6 4.5.8 7-1s4.5 1.6 9-1"/><path d="M5 8.5c1-3.5 5-5 9-3.5 3 1.2 4 3.5 3 6" stroke-dasharray="2 2"/></svg>';
ICONS.rock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 19l5-8 2 2 4-7 3 5 4 8z"/></svg>';
ICONS.ridge = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 18l4-6 3 2 4-7 4 5 3-3 4 9"/></svg>';
ICONS.zone = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6.5l6-3 6 3 6-3v14l-6 3-6-3-6 3z" stroke-dasharray="3 2.2"/><path d="M9 3.5v14M15 6.5v14"/></svg>';
// two tabs: «Природа» (relief, water, biomes, zones, natural places) and «Структуры» (plots, roads, settlements, megastructures)
let tab = 'nature';
const lastTool = {sketch: 'sk_land'};
let previousTool = ''; // the last one in hand that was not «Выбор»: the menu of the map gives it back
const inTab = (t, tb) => tb === 'sketch' ? t.tab === 'sketch' : !t.tab || t.tab === tb;
function availTools(){ return TOOLS.filter(t => !(t.worldOnly && isRegion()) && inTab(t, tab)); }
const tabPoiTypes = () => POI_TYPES.filter(t => tab === 'nature' ? NATURE_POI.has(t.id) : !NATURE_POI.has(t.id));
const poiInTab = (p) => tab === 'nature' ? !isStructPoi(p) : isStructPoi(p);
function setTab(tb){
  if (tb === tab) return;
  setDraftAside();
  tab = tb;
  if (selectedPoi >= 0 && pois[selectedPoi] && !poiInTab(pois[selectedPoi])) selectedPoi = -1;
  if (!availTools().some((t) => t.id === tool)) tool = 'select';
  syncRibbon(); renderToolBody(); renderProps(); needsDraw = true;
  cv.style.cursor = toolCursor();
}
function setTool(id){
  const t = TOOLS.find(q => q.id === id); if (!t || (t.worldOnly && isRegion())) return;
  if (space === 'scene') {
    // a brush sculpts, «Выбор» gives the left button back to the camera; nothing else works on the 3D ground
    if (!isBrushOf3D(id) && !isPlacerOf3D(id) && id !== 'select') return;
  }
  if (inSketch() ? !inTab(t, 'sketch') : t.tab === 'sketch') return;
  if (id !== tool) setDraftAside();
  const last = armedTool();
  if (last !== id && last !== 'select') previousTool = last;
  // the card belongs to what was selected; a drawing tool starts without it
  const isDrawingTool = id !== tool && id !== 'select' && !inSketch();
  if (id !== tool) areProposalsOpen = false;
  if (!inTab(t, tab)) { tool = id; setTab(t.tab); }
  tool = id;
  noteHeightTool();
  if (space === 'scene') v3.edit = id !== 'select';
  propsTab = 'tool';
  endPause();
  if (t.tab === 'sketch') lastTool.sketch = id;
  if (isDrawingTool) clearSelection();
  if (id !== 'select') isFraming = false;
  syncRibbon(); renderToolBody();
  cv.style.cursor = toolCursor();
  needsDraw = true;
}
// what the less obvious sliders do — shown when the pointer rests on the row
const SLIDER_TIPS = {bSize: 'Диаметр кисти. Клавиши [ и ] меняют его с клавиатуры', bStr: 'Насколько сильно кисть меняет рельеф за один проход', fHard: 'Насколько резко площадка обрывается по краю кисти',
  eS: 'Сколько дождя прольётся: больше капель — сильнее размыв', eD: 'Насколько глубоко капли врезаются в склон', eFl: 'Насколько глубоко реки врезаются в горы',
  tStep: 'Высота одного уступа', tRis: 'Крутизна стенки между ступенями', cLd: 'Сколько твёрдых пластов выступает из стены', cS: 'Ширина стены обрыва по горизонтали: 1–5 м — скала, 20 м и больше — крутой откос',
  cR: 'Как далеко от кромки тянется изменённая площадка', cJ: 'Насколько изрезана кромка: бухты, мысы, короткие боковые каньоны', kJ: 'Насколько изрезана кромка: бухты, мысы, короткие боковые каньоны',
  kF: 'Ширина ровной части на дне каньона', kS: 'Сколько скальных ступеней на стенах: 0 — отвесная стена над осыпью', pM: 'Ширина плавного перехода от площадки к окружающему рельефу',
  lkDepth: 'Глубина озера вдали от берега', lkBank: 'Насколько круто земля поднимается от воды: меньше — шире и положе берег', rDa: 'На сколько устьев разделится река у моря или озера', rDl: 'Насколько далеко дельта выдвинется в воду', aES: 'Насколько сильно дождь меняет только что нарисованное'};
function sliderRow(label, id, min, max, step, value, fmt, on){
  return {id, label, min, max, step, value, fmt, on, tip: SLIDER_TIPS[id],
    html:`<div class="row"${SLIDER_TIPS[id] ? ` title="${SLIDER_TIPS[id]}"` : ''}><label for="${id}">${label}</label><input type="range" style="--filled:${(value - min) / (max - min) * 100}%" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output id="${id}-o">${fmt(value)}</output></div>`,
    bind(){ const el = $(id), o = $(id + '-o'); el.oninput = () => { const v = +el.value; o.textContent = fmt(v); on(v); }; }};
}
function renderToolBody(){
  $('hudManual').hidden = !isManual() || inSketch();
  if (tab === 'sketch' && sketch) { renderSketchBody(); syncInspector(); return; }
  followBrushProfile();
  const t = TOOLS.find(x => x.id === tool);
  const body = $('toolBody'); const parts = [], binds = [], mainRows = []; const add = (r) => { if (isMainRow(r.id)) { mainRows.push(r); return; } parts.push(r.html); binds.push(r.bind); };
  const mpp = mppNow(); const sizeFmt = (v) => fmtLen(v * mpp);
  // settings that are rarely touched sit in a folded block; it remembers whether it was open
  const fold = (key, title, st) => parts.push(`<details class="more" data-more="${key}" ${moreOpen[key] ? 'open' : ''}><summary>${title}${st ? ` <span class="st">${st}</span>` : ''}</summary><div class="morebody">`), unfold = () => parts.push('</div></details>');
  if (t.desc) parts.push(`<p class="what">${t.desc}</p>`);
  // what is already drawn with this tool: resting the pointer on a row marks the object on the map, ✕ removes it
  // (the relief it changed stays; Ctrl+Z brings it back)
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const objList = (kind, arr, label) => { if (!arr.length) return;
    parts.push('<div class="zlist olist">' + arr.map((o, k) => `<div class="row" data-hl="${kind}:${k}"><span class="oname">${label(o, k)}</span><button class="btn small" data-odel="${kind}:${k}" aria-label="Удалить" title="Удалить">✕</button></div>`).join('') + '</div>');
    binds.push(() => body.querySelectorAll(`[data-odel^="${kind}:"]`).forEach(el => el.onclick = () => deleteRefs([{list: `${kind}s`, record: arr[+el.dataset.odel.split(':')[1]]}]))); };
  if (BRUSH_TOOLS.includes(tool)) {
    add(sliderRow('Размер', 'bSize', 2, 220, 1, brush.size, sizeFmt, v => { brush.size = v; needsDraw = true; syncTerrainScale(); }));
    if (tool !== 'biome') add(sliderRow('Сила', 'bStr', 0.05, 1, 0.05, brush.strength, v => Math.round(v * 100) + '%', v => brush.strength = v));
  }
  if (brushTargetText(tool)) {
    parts.push('<p class="hint brushtarget" id="brushTarget"></p>');
    binds.push(() => showBrushTarget($('brushTarget')));
  }
  if (tool === 'mask') {
    parts.push('<div class="terrainsettings" id="maskTool"></div>');
    binds.push(() => fillMaskTool($('maskTool')));
  }
  if (tool === 'terrain') {
    // the scale: how wide a mountain of this height has to be to stand, against the brush and the map pixel
    parts.push('<p class="hint scale" id="terScale" hidden></p>');
    binds.push(syncTerrainScale);
  }
  if (tool === 'raise' || tool === 'terrain') { parts.push(`<label class="check"><input type="checkbox" id="bNat" ${brush.natural !== false ? 'checked' : ''}> Естественная форма: отроги, седловины, долины</label>`); binds.push(() => $('bNat').onchange = (e) => brush.natural = e.target.checked); }
  if (tool === 'raise') parts.push(`<p class="hint">Зажмите кнопку на месте — гора растёт, пока держите; ведите — получится хребет. С ${reverseName()} кисть опускает. В центре кисти примерно ${Math.max(1, Math.round(brush.strength * 70 * clamp(mpp / 78, 0.03, 4)))} м за мазок. С «Естественной формой» гора растёт неровно, а когда отпускаете кнопку, реки прорезают на ней долины и отроги (нужна «Авто-эрозия» в блоке «После мазка»). Точную высоту удобнее ставить «Выровнять до высоты» (F).</p>`);
  if (tool === 'flatten') {
    parts.push(`<div class="seg" role="group" aria-label="Что делать с рельефом"><button data-fm="both" aria-pressed="${brush.flatMode === 'both'}">Поднять и срезать</button><button data-fm="up" aria-pressed="${brush.flatMode === 'up'}">Только поднять</button><button data-fm="down" aria-pressed="${brush.flatMode === 'down'}">Только срезать</button></div>`);
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Край', 'fHard', 0, 0.95, 0.05, brush.flatHard, v => v < 0.3 ? 'мягкий' : v < 0.7 ? 'средний' : 'резкий', v => brush.flatHard = v));
    unfold();
    parts.push('<p class="hint">Кисть приводит рельеф к заданной высоте: плато, полка на склоне, ровная долина, площадка под город. Оранжевый пунктир на карте — где эта высота проходит сейчас, то есть край будущего плато. Alt+щелчок — взять высоту точки.</p>');
    binds.push(() => {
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
    binds.push(() => { $('eFluv').onclick = carveValleys; });
    parts.push('<p class="hint">Капли дождя стекают по склонам, прорезают овраги и русла, а внизу откладывают осадок. Кистью — на выбранном месте, кнопкой — по всей карте. «Прорезать речные долины» работает крупнее: реки всей карты врезаются в горы сетью долин, между ними встают отроги, у выхода на равнину — ущелья.</p>');
    binds.push(() => { $('eT').onchange = (e) => ero.talus = e.target.checked; $('eAll').onclick = () => erodeAll(); });
  }
  if (tool === 'terrace') {
    add(sliderRow('Ступень', 'tStep', 1, 500, 1, brush.terraceStep, v => v + ' м', v => { brush.terraceStep = v; brush.tsUser = true; needsDraw = true; }));
    add(sliderRow('Уступ', 'tRis', 0.06, 0.7, 0.02, brush.terraceRiser, v => v < 0.2 ? 'отвесный' : v < 0.4 ? 'крутой' : 'пологий', v => brush.terraceRiser = v));
    parts.push(`<p class="hint">Превращает склон в уступы: скальные ступени, полки на горе, поля-террасы. Кромки уступов встают на высоты, кратные ступени (${brush.terraceStep}, ${brush.terraceStep * 2}, ${brush.terraceStep * 3} м…), — оранжевые линии на карте показывают, где они пройдут.${mpp > 15 ? ` Пиксель здесь ${fmtLen(mpp)}: мелкие ступени лучше делать на сетке крупнее или в регионе.` : ''}</p>`);
  }
  if (tool === 'peak') {
    const form = brush.peakForm, own = () => { brush.peakPreset = ''; peakHoverPlan = null; needsDraw = true; syncToolPanel(); };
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
    parts.push(landformButtons(tool));
    binds.push(() => bindLandforms(body, 'cliff'));
    parts.push(`<div class="seg" role="group" aria-label="Как сделать перепад"><button data-cm="raise" aria-pressed="${brush.cliffMode === 'raise'}">Поднять верх</button><button data-cm="lower" aria-pressed="${brush.cliffMode === 'lower'}">Опустить низ</button></div>`);
    binds.push(() => body.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { brush.cliffMode = b.dataset.cm; renderToolBody(); }));
    add(sliderRow('Перепад', 'cH', ...formRange(tool, 'cH'), brush.cliffH, v => v + ' м', v => brush.cliffH = v));
    fold(tool, 'Тонкая настройка');
    if (!isSoftForm(tool)) add(sliderRow('Полки', 'cLd', 0, 5, 1, brush.cliffLedges, v => v ? v + '' : 'нет', v => brush.cliffLedges = v));
    add(sliderRow('Ширина склона', 'cS', ...formRange(tool, 'cS'), brush.cliffSlope, v => v + ' м', v => brush.cliffSlope = v));
    add(sliderRow('Верх', 'cR', ...formRange(tool, 'cR'), brush.cliffReach, v => fmtLen(v), v => brush.cliffReach = v));
    add(sliderRow('Неровность', 'cJ', 0, 1, 0.05, brush.cliffJag, v => Math.round(v * 100) + '%', v => brush.cliffJag = v));
    unfold();
    if (isSoftForm(tool)) parts.push('<p class="hint">Рисуйте верхний край склона щелчками или ведя мышью; двойной щелчок или Enter — построить. Штрихи на линии смотрят вниз. «Ширина склона» — от верха до подножия: чем она больше, тем положе.</p>');
    else parts.push(`<p class="hint">Рисуйте кромку обрыва щелчками или ведя мышью; двойной щелчок или Enter — построить. Штрихи на линии смотрят вниз, в сторону низа. «Поднять верх» поднимает площадку над обрывом, «Опустить низ» проваливает землю под ним — например, сброс к морю. Обрыв строится как настоящий уступ (Бук-Клиффс в Юте, края лавовых плато в Грузии): сверху отвесный бронирующий слой, ниже склон и осыпь у подножия; кромка идёт бухтами и мысами, а в стену врезаются короткие каньоны с цирками — их тем больше, чем выше «Неровность». «Склон» — ширина стены: 1–5 м — скала, 20+ м — крутой откос; «Полки» — сколько твёрдых пластов, они идут ровно по высоте. «Верх» — как далеко тянется изменённая площадка. Пиксель здесь ${fmtLen(mpp)}${mpp > 20 ? ' — стена будет шириной в пиксель; для скал крупным планом поднимите сетку или откройте регион' : ''}.</p>`);
    objList('cliff', cliffs, (cl, k) => `${landformName('cliff', cl.form)} ${k + 1} · ${fmtLen(cl.height)}`);
  }
  if (tool === 'canyon') {
    parts.push(landformButtons(tool));
    binds.push(() => bindLandforms(body, 'canyon'));
    add(sliderRow('Глубина', 'kD', ...formRange(tool, 'kD'), brush.canyonDepth, v => v + ' м', v => { brush.canyonDepth = v; brush.cnUser = true; needsDraw = true; }));
    add(sliderRow('Ширина', 'kT', ...formRange(tool, 'kT'), brush.canyonTop, v => fmtLen(v), v => { brush.canyonTop = v; brush.cnUser = true; if (brush.canyonFloor > v * 0.8) { brush.canyonFloor = Math.round(v * 0.8); const f = $('kF'); if (f) { f.value = brush.canyonFloor; $('kF-o').textContent = fmtLen(brush.canyonFloor); } } needsDraw = true; }));
    parts.push(`<label class="check"><input type="checkbox" id="kR" ${brush.canyonRiver ? 'checked' : ''}> Пустить реку по дну</label>`);
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Дно', 'kF', ...formRange(tool, 'kF'), brush.canyonFloor, v => fmtLen(v), v => { brush.canyonFloor = Math.min(v, Math.round(brush.canyonTop * 0.8)); needsDraw = true; }));
    if (!isSoftForm(tool)) add(sliderRow('Уступы', 'kS', 0, 6, 1, brush.canyonSteps, v => v ? v + '' : 'нет', v => brush.canyonSteps = v));
    add(sliderRow('Неровность', 'kJ', 0, 1, 0.05, brush.canyonJag, v => Math.round(v * 100) + '%', v => brush.canyonJag = v));
    unfold();
    if (isSoftForm(tool)) parts.push('<p class="hint">Ставьте точки или ведите мышью. Склоны долины плавно поднимаются от плоского дна к краям, без уступов и боковых ущелий. Дно только понижается по ходу долины, поэтому вода из неё вытекает. Конец у существующей долины, каньона или реки сойдёт к их дну.</p>');
    else parts.push(`<p class="hint">Ставьте точки или ведите мышью — линия сама сгладится в плавные повороты. Начните или закончите у существующего каньона или реки (появится кружок) — получится развилка: боковой каньон, дно которого сойдёт ровно к дну главного, без ступени и ямы. Двойной щелчок или Enter — прорезать. Дно только понижается по ходу каньона, поэтому вода из него вытекает, а через хребет он прорежет проход. Каньон петляет, как река, которая его прорезала, в него впадают боковые каньоны с цирками в верховьях (больше при «Неровности»). Стены — слои породы: «Уступы» 0 — отвесная кромка над осыпным склоном, как у каньонов на лавовых плато Грузии (Дашбаши, Кура у Вардзии); 2 и больше — чередование скал и полок с широкой террасой посередине, как в Каньонлендс (Юта). Полки идут ровно по высоте. «Ширина» — по верху, «Дно» — ровная часть внизу.${brush.canyonTop / mpp < 5 ? ` Сейчас ширина меньше 5 пикселей (пиксель ${fmtLen(mpp)}) — каньон выйдет канавой: сделайте его шире или поднимите сетку.` : ''}</p>`);
    objList('canyon', canyons, (cn, k) => `${landformName('canyon', cn.form)} ${k + 1} · глубина ${fmtLen(cn.depth)}`);
    binds.push(() => $('kR').onchange = (e) => brush.canyonRiver = e.target.checked);
  }
  if (tool === 'crest') {
    crestRows(add);
    parts.push('<div id="crestPanel"></div>');
    binds.push(() => $('crestPanel').replaceWith(crestPanel()));
  }
  if (HEIGHT_TOOLS.includes(tool)) addHeightSettings({parts, binds, add, fold, unfold});
  if (AUTO_ERO_TOOLS.includes(tool)) {
    // what happens to the relief when the button is released: one block shared by every relief tool
    const man = isManual();
    if (tool === 'terrain' && ero.auto && !man)
      parts.push('<p class="hint note">После мазка дождь и осыпи дорабатывают склон, поэтому высота точки может отличаться от выбранной.</p>');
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
    parts.push('<p class="hint">Биом задаёт климат для генерации рельефа и растительность. «Авто» стирает нарисованный биом.</p><div id="biomePanel"></div>');
    binds.push(() => $('biomePanel').replaceWith(biomePanel()));
  }
  if(tool==='materials') materialPanel(parts,binds);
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
    parts.push(`<label class="check"><input type="checkbox" id="pFlat" ${brush.flatten ? 'checked' : ''}> Выровнять рельеф под участком</label>`);
    parts.push(`<label class="check"><input type="checkbox" id="pWall" ${brush.plotWall ? 'checked' : ''}> Резкий край (подпорная стена)</label>`);
    add(sliderRow('Откос', 'pM', 1, 300, 1, brush.plotMargin, v => v + ' м', v => brush.plotMargin = v));
    parts.push('<p class="hint">Обведите участок щелчками; двойной щелчок, Enter или щелчок по первой точке замыкает контур. Площадка встаёт на среднюю высоту участка, вокруг — плавный откос.</p>');
    if (plots.length) parts.push('<div class="zlist olist">' + plots.map((pl, k) => { const pt = PLOT_TYPES.find(q => q.id === pl.type) || PLOT_TYPES[0]; return `<div class="row" data-hl="plot:${k}"><i class="dot" style="background:${pt.color}"></i><input data-pname="${k}" value="${esc(pl.name || '')}" maxlength="40" aria-label="Название участка" class="w-grow"><button class="btn small" data-pdel="${k}" aria-label="Удалить участок" title="Удалить">✕</button></div>`; }).join('') + '</div>');
    binds.push(() => {
      body.querySelectorAll('[data-pname]').forEach(el => el.oninput = () => { plots[+el.dataset.pname].name = el.value; needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-pdel]').forEach(el => el.onclick = () => deleteRefs([{list: 'plots', record: plots[+el.dataset.pdel]}]));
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
    parts.push('<div id="vegPanel"></div>');
    binds.push(() => $('vegPanel').replaceWith(vegetationSection()));
    binds.push(() => {
      body.querySelectorAll('[data-vzname]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzname].name = el.value; scheduleSave(); });
      body.querySelectorAll('[data-vzh]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzh].perHa = +el.value || 0; scheduleSave(); });
      body.querySelectorAll('[data-vzg]').forEach(el => el.oninput = () => { vegZones[+el.dataset.vzg].grass = clamp((+el.value || 0) / 100, 0, 1); scheduleSave(); });
      body.querySelectorAll('[data-vzdel]').forEach(el => el.onclick = () => deleteRefs([{list: 'vegZones', record: vegZones[+el.dataset.vzdel]}]));
    });
  }
  if (tool === 'lake') {
    lakeWayRows(parts, binds, body);
    add(sliderRow('Глубина', 'lkDepth', 1, 300, 1, brush.lakeDepth, v => v + ' м', v => { brush.lakeDepth = v; brush.ldUser = true; }));
    if(!hydro.basin){
    fold(tool, 'Тонкая настройка');
    add(sliderRow('Крутизна берегов', 'lkBank', 10, 60, 1, brush.lakeBank, v => v + '°', v => brush.lakeBank = v));
    unfold();
    parts.push('<p class="hint">Обведите участок щелчками; двойной щелчок или Enter замыкает контур. Весь участок становится озером на высоте своей самой низкой точки: земля внутри уходит под воду, а вокруг срезается пологими берегами, без отвесных стен. Чем выше была земля на участке, тем шире получится срез. При «Только вода» вода встаёт выше самой низкой точки на «Глубину» и заливает только то, что ниже; холмы остаются сушей. Уровень готового озера меняется в списке ниже. Удаление убирает воду, рельеф вернёт Ctrl+Z. В экспорте — lakes_mask.png и список в world.json → lakes.</p>');
    }
    if (lakes.length) parts.push('<div class="zlist">' + lakes.map((l, k) => `<div class="row" data-hl="lake:${k}"><i class="dot" style="background:${LAKE_TYPE.color}"></i><input data-lname="${k}" value="${l.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название озера" class="w-grow"><input type="number" step="1" value="${+l.level.toFixed(1)}" data-llevel="${k}" title="Уровень воды, м" aria-label="Уровень воды, м" class="w-num"><button class="btn small" data-ldel="${k}">Удалить</button></div>`).join('') + '</div>');
    binds.push(() => {
      body.querySelectorAll('[data-lname]').forEach(el => el.oninput = () => { lakes[+el.dataset.lname].name = el.value; needsDraw = true; scheduleSave(); });
      // the level of a finished lake: the water follows at once; one undo step per edited field
      body.querySelectorAll('[data-llevel]').forEach(el => { let step = null;
        el.oninput = () => { const v = parseFloat(el.value), l = lakes[+el.dataset.llevel]; if (!isFinite(v) || !l) return; step = keepStep(step); l.level = clamp(v, -H_MAX, H_MAX); rebuildLakes(); lakeDirty(l); scheduleSave(); };
        el.onchange = () => { if (isSceneShown()) build3D(true); }; });
      body.querySelectorAll('[data-ldel]').forEach(el => el.onclick = () => deleteRefs([{list: 'lakes', record: lakes[+el.dataset.ldel]}]));
    });
  }
  if (tool === 'zone') {
    parts.push('<div id="zoneSources"></div>');
    binds.push(() => $('zoneSources').replaceWith(similarSettings()));
    parts.push(`<label class="check"><input type="checkbox" id="zPaint" ${brush.zonePaint ? 'checked' : ''}> Покрасить биом области внутри контура</label>`);
    parts.push('<p class="hint">Обведите область щелчками, как участок; двойной щелчок или Enter замыкает контур. Области — климатические пояса и границы регионов: на карте пунктир с названием, в экспорте маска zones_mask.png и контуры в world.json.</p>');
    if (zones.length) parts.push('<div class="zlist">' + zones.map((z, k) => { const t = ZONE_TYPES.find(q => q.id === z.type) || ZONE_TYPES[4]; return `<div class="row" data-hl="zone:${k}"><i class="dot" style="background:${ruleValue(z, 'colour')}"></i><input data-zname="${k}" value="${z.name.replace(/"/g, '&quot;')}" maxlength="40" aria-label="Название области" class="w-grow">${z.outline && !isRegion() ? `<button class="btn small" data-zreg="${k}" title="Открыть этот квадрат как детальный регион">Регион</button>` : ''}<button class="btn small" data-zdel="${k}" aria-label="Удалить область">✕</button></div>`; }).join('') + '</div>');
    binds.push(() => {
      $('zPaint').onchange = (e) => brush.zonePaint = e.target.checked;
      body.querySelectorAll('[data-zname]').forEach(el => el.oninput = () => { zones[+el.dataset.zname].name = el.value; needsDraw = true; scheduleSave(); });
      body.querySelectorAll('[data-zdel]').forEach(el => el.onclick = () => deleteRefs([{list: 'zones', record: zones[+el.dataset.zdel]}]));
      body.querySelectorAll('[data-zreg]').forEach(el => el.onclick = () => { const z = zones[+el.dataset.zreg]; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of z.pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
        const rect = squareRect([a, b], [c, d]); openRegionDialog(rect); $('regName').value = z.name.replace(/^Регион · /, ''); if (z.size_km >= 6) $('regSize').value = '2048'; updateRegPx(); });
    });
  }
  if(tool==='runoff'||tool==='falls') waterPanel(parts,binds,add);
  if (tool === 'river') {
    riverWayRows(parts, binds, body);
    add(sliderRow('Ширина', 'rW', 2, 400, 1, brush.riverW, v => v + ' м', v => brush.riverW = v));
    add(sliderRow('Извилистость', 'rMe', 0, 1, 0.05, brush.riverMeander, v => v < 0.05 ? 'как нарисовано' : v < 0.5 ? 'плавные изгибы' : 'меандры', v => brush.riverMeander = v));
    parts.push(`<label class="check"><input type="checkbox" id="rCarve" ${brush.carve ? 'checked' : ''}> Врезать русло в рельеф</label>`);
    fold(tool, 'Тонкая настройка');
    parts.push(`<label class="check"><input type="checkbox" id="rAuto" ${brush.riverAutoW ? 'checked' : ''}> Приток и рукав — по ширине главной реки</label>`);
    parts.push(`<div class="field"><label for="rKind">Тип</label><select id="rKind">${[['auto', 'Авто: по ширине и уклону'], ['stream', 'Ручей'], ['mountain', 'Горная, бурная'], ['river', 'Спокойная'], ['navigable', 'Судоходная']].map(([v, t]) => `<option value="${v}" ${brush.riverKind === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`);
    add(sliderRow('Дельта', 'rDa', 0, 8, 1, brush.deltaArms, v => v ? v + ' ' + plural(v, 'устье', 'устья', 'устьев') : 'нет', v => brush.deltaArms = v));
    add(sliderRow('Веер дельты', 'rDl', 0, 40000, 100, brush.deltaLen, v => v ? fmtLen(v) : 'авто', v => brush.deltaLen = v));
    parts.push(`<div class="row wrap"><button class="btn small" id="rDelta" ${rivers.length ? '' : 'disabled'}>Дельта у последней реки</button></div>`);
    unfold();
    parts.push('<p class="hint">Ставьте точки щелчками или ведите мышью — линия сама сглаживается в плавные повороты. Начните или закончите у существующей реки (появится кружок) — получится развилка: приток, если новая река течёт в неё, или рукав, если вытекает; направление определяется по высоте, рисовать можно с любого конца. Так строится целая сеть: главная река, притоки, притоки притоков. «Дельта» — у устья в море или озере река намоет веер низкой земли и ветвится на протоки, которые снова делятся, до заданного числа устьев; «Веер» — насколько дельта выдвинется в воду. Дельту можно добавить и к уже нарисованной реке кнопкой «Дельта у последней реки». Двойной щелчок или Enter — закончить, Esc — отменить, Ctrl+Z — убрать последнюю реку.</p>');
    riverList(parts, binds, esc);
    binds.push(() => { $('rCarve').onchange = (e) => brush.carve = e.target.checked; $('rAuto').onchange = (e) => brush.riverAutoW = e.target.checked; $('rKind').onchange = (e) => brush.riverKind = e.target.value;
      $('rDelta').onclick = () => { const rv = lastRiver && rivers.includes(lastRiver) ? lastRiver : rivers[rivers.length - 1]; if (!rv || !mayChangeHeights() || !mayChangeRecord('rivers', rv)) return; pushUndo(); if (!makeDelta(rv, Math.max(2, brush.deltaArms || 4), brush.deltaLen, false)) cancelStep(); else { scheduleSave(); renderToolBody(); } }; });
  }
  if (tool === 'road') {
    roadWayRows(parts, binds, body, add);
    add(sliderRow('Ширина', 'dW', 2, 60, 1, brush.roadW, v => v + ' м', v => brush.roadW = v));
    parts.push(`<label class="check"><input type="checkbox" id="dBed" ${brush.roadBed ? 'checked' : ''}> Врезать полотно в склон</label>`);
    parts.push(`<p class="hint">Полотно выравнивается вдоль дороги (выемки и насыпи)${mpp > 12 ? ' — на этом масштабе незаметно, работает в регионе' : ''}.</p>`);
    objList('road', roads, (rd, k) => `Дорога ${k + 1} · ${fmtLen(rd.width)}`);
    binds.push(() => $('dBed').onchange = (e) => brush.roadBed = e.target.checked);
  }
  if (tool === 'poi') {
    parts.push('<div id="placePanel"></div>');
    binds.push(() => $('placePanel').replaceWith(placingPanel()));
    if (!isModelPlaced()) parts.push(`<p class="hint">Щелчок по карте ставит объект. Щелчок по объекту выбирает его, перетаскивание двигает.${tab === 'nature' ? ' Здесь природные места: пещеры, оазисы, вершины. Города, кольца и руины — в группе «Объекты».' : proposals.some(q => q.kind === 'poi') && showProps ? ' Щелчок по пунктирному предложению ставит именно его.' : ''}</p>`);
  }
  if (tool === 'erase') parts.push(`<p class="hint">${tab === 'nature' ? 'Щелчок по реке, обрыву, области или природному объекту удаляет его.' : 'Щелчок по дороге, участку, объекту или зданию импортированного города удаляет его (город — целиком).'} Рельеф, который они изменили, остаётся — для этого есть Ctrl+Z.</p>`);
  if (tool === 'region') parts.push('<p class="hint">Протяните квадрат по карте мира — откроется детальная карта этого участка. Щелчок по готовому региону открывает его. Хорошие размеры: 1–4 км для города с окрестностями, 5–10 км для долины.</p>');
  const nNat = pois.filter(p => !isStructPoi(p)).length;
  parts.push(tab === 'nature' ? `<p class="hint mono">Рек ${rivers.length} · обрывов ${cliffs.length} · областей ${zones.length} · природных мест ${nNat}</p>`
    : `<p class="hint mono">Объектов ${pois.length - nNat} · дорог ${roads.length} · участков ${plots.length}${towns.length ? ` · городов ${towns.length}` : ''}</p>`);
  body.innerHTML = parts.join(''); binds.forEach(f => f()); tidyToolBody(body); fillToolRows(mainRows); syncInspector();
}
/** How wide a mountain of the chosen height has to be to stand, against the brush and the pixel of the map. */
function syncTerrainScale() {
  const note = $('terScale');
  if (!note) return;
  const h = Math.round(targetHeight());
  const mpp = mppNow(),
    foot = (2 * h) / 0.42,
    width = brush.size * mpp;
  note.hidden = h < 1300;
  if (note.hidden) return;
  note.classList.toggle('warn', width * 2.2 < foot);
  const text = `Масштаб: гора ${h} м стоит на подножии шириной ≈ ${fmtLen(foot)} (склоны около 23°), а кисть сейчас ${fmtLen(width)}. Массив под горой насыплется сам, когда отпустите кнопку. Пиксель карты — ${fmtLen(mpp)}. Отдельную острую вершину точной высоты удобнее ставить инструментом «Вершина» (Y).`;
  // the node stays while the slider is dragged: only its text changes
  if (note.firstChild) note.firstChild.data = text;
  else note.textContent = text;
}
/** What follows the tool besides its own settings: its title and the selected object. */
function syncInspector() {
  syncToolPanel();
  syncSelection();
  syncPanels();
  followReveals();
  if (lookScope.kind === 'selection' || armedTool() === 'mask') renderAppearance();
}
// Folded blocks remember whether they were open; a long explanation folds to three lines with «Подробнее».
const moreOpen = {}, hintOpen = {};
let hlObj = null; // 'kind:index' of the object marked on the map while the pointer rests on its row in a list
function tidyToolBody(body){
  body.querySelectorAll('details[data-more]').forEach(d => d.addEventListener('toggle', () => { moreOpen[d.dataset.more] = d.open; }));
  body.querySelectorAll('[data-hl]').forEach(r => { r.onmouseenter = () => { hlObj = r.dataset.hl; needsDraw = true; }; r.onmouseleave = () => { if (hlObj === r.dataset.hl) { hlObj = null; needsDraw = true; } }; });
  body.querySelectorAll('p.hint:not(.mono):not(.scale)').forEach((p, k) => {
    if (p.textContent.length < 190) return;
    const key = body.id + ':' + tool + ':' + k, b = document.createElement('button'); b.className = 'linkbtn'; b.type = 'button';
    const set = () => { const open = !!hintOpen[key]; p.classList.toggle('clamp', !open); b.textContent = open ? 'Свернуть' : 'Подробнее'; };
    b.onclick = () => { hintOpen[key] = !hintOpen[key]; set(); }; set(); p.after(b);
  });
}

// Names and densities in the lists are typed into the newest step of undo; a step begins only where none is open
const STEPLESS_FIELDS = ['pname', 'lname', 'zname', 'vzname', 'vzh', 'vzg']
  .map((name) => `[data-${name}]`)
  .join();
$('toolBody').addEventListener(
  'input',
  (e) => {
    if (e.target.matches(STEPLESS_FIELDS)) ensureOpenStep();
  },
  true,
);
