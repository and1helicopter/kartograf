/* ================= Data tables ================= */
// highest and lowest terrain height the editor allows, metres (9 km peaks, 9 km deep trenches)
const H_MAX = 9000;
// vegetation by biome: trees per hectare where the biome covers the ground, the species share (conifer, broadleaf, palm, acacia),
// the tree scale range, grass and bush cover (0–1). These are the defaults: a vegetation zone or a per-biome override replaces them.
const VEG_DEFAULTS = {
  glacier: {perHa: 0, share: [0, 0, 0, 0], sMin: 1, sMax: 1, grass: 0, bush: 0},
  tundra: {perHa: 1, share: [1, 0, 0, 0], sMin: 0.35, sMax: 0.55, grass: 0.4, bush: 0.2},
  taiga: {perHa: 320, share: [1, 0, 0, 0], sMin: 0.75, sMax: 1.25, grass: 0.12, bush: 0.1},
  mixed: {perHa: 260, share: [0.5, 0.5, 0, 0], sMin: 0.75, sMax: 1.2, grass: 0.25, bush: 0.1},
  broadleaf: {perHa: 220, share: [0, 1, 0, 0], sMin: 0.8, sMax: 1.3, grass: 0.3, bush: 0.15},
  steppe: {perHa: 1.5, share: [0, 0.6, 0, 0.4], sMin: 0.5, sMax: 0.8, grass: 0.8, bush: 0.3},
  medit: {perHa: 35, share: [0.15, 0.85, 0, 0], sMin: 0.5, sMax: 0.85, grass: 0.55, bush: 0.4},
  desert: {perHa: 0, share: [0, 0, 0, 0], sMin: 1, sMax: 1, grass: 0, bush: 0},
  savanna: {perHa: 6, share: [0, 0, 0.1, 0.9], sMin: 0.8, sMax: 1.2, grass: 0.6, bush: 0.2},
  jungle: {perHa: 380, share: [0, 0.55, 0.45, 0], sMin: 0.9, sMax: 1.5, grass: 0.2, bush: 0.2},
  swamp: {perHa: 60, share: [0.2, 0.8, 0, 0], sMin: 0.55, sMax: 0.9, grass: 0.6, bush: 0.3},
  alpine: {perHa: 12, share: [1, 0, 0, 0], sMin: 0.45, sMax: 0.8, grass: 0.7, bush: 0.3},
  meadow: {perHa: 4, share: [0.2, 0.8, 0, 0], sMin: 0.7, sMax: 1.1, grass: 1, bush: 0.2},
};
const TERRAIN = [
  {id:'deep', name:'Глубокое море', h:-3200}, {id:'sea', name:'Море', h:-600}, {id:'shelf', name:'Мелководье', h:-40},
  {id:'low', name:'Низина', h:40}, {id:'plain', name:'Равнина', h:220}, {id:'hills', name:'Холмы', h:650},
  {id:'plateau', name:'Плато', h:1300}, {id:'mount', name:'Горы', h:2600}, {id:'peak', name:'Высокие горы', h:4300},
  {id:'summit', name:'Высочайшие вершины', h:5600},
];
const BIOMES = [
  {id:'auto',     name:'Авто (по климату)',     color:'#98a29f'},
  {id:'glacier',  name:'Ледник',                color:'#e8eef3', T:-12, Tstd:10,  P:350,  Pcv:30},
  {id:'tundra',   name:'Тундра',                color:'#a6b29a', T:-6,  Tstd:14,  P:300,  Pcv:40},
  {id:'taiga',    name:'Тайга',                 color:'#44664c', T:1,   Tstd:14,  P:550,  Pcv:30},
  {id:'mixed',    name:'Смешанный лес',         color:'#5b8950', T:7,   Tstd:9,   P:750,  Pcv:22},
  {id:'broadleaf',name:'Широколиственный лес',  color:'#78a14a', T:11,  Tstd:8,   P:900,  Pcv:20},
  {id:'steppe',   name:'Степь',                 color:'#c3bd72', T:10,  Tstd:11,  P:380,  Pcv:45},
  {id:'medit',    name:'Средиземноморье',       color:'#a7a25b', T:16,  Tstd:6,   P:550,  Pcv:70},
  {id:'desert',   name:'Пустыня',               color:'#e2ae6c', T:24,  Tstd:8,   P:90,   Pcv:95},
  {id:'savanna',  name:'Саванна',               color:'#cfae58', T:25,  Tstd:3,   P:800,  Pcv:80},
  {id:'jungle',   name:'Тропический лес',       color:'#2c7843', T:26,  Tstd:1.2, P:2600, Pcv:30},
  {id:'swamp',    name:'Болото',                color:'#5a715d', T:12,  Tstd:8,   P:1200, Pcv:20},
  {id:'alpine',   name:'Альпийские луга',       color:'#92a083', T:2,   Tstd:8,   P:900,  Pcv:25},
  {id:'meadow',   name:'Луга',                  color:'#9cc35a', T:11,  Tstd:9,   P:750,  Pcv:22},
];
const POI_TYPES = [
  {id:'city', name:'Город'}, {id:'village', name:'Деревня'}, {id:'castle', name:'Замок'}, {id:'temple', name:'Храм'},
  {id:'ruins', name:'Руины'}, {id:'cave', name:'Пещера'}, {id:'port', name:'Порт'}, {id:'tower', name:'Башня'},
  {id:'camp', name:'Лагерь'},
  {id:'ring', name:'Кольцо'}, {id:'arch', name:'Арка'}, {id:'skyisle', name:'Парящий остров'}, {id:'oasis', name:'Оазис'},
  {id:'techruin', name:'Техно-руины'}, {id:'rockcity', name:'Скальный город'}, {id:'outpost', name:'Аванпост'},
  {id:'special', name:'Особое место'},
  {id:'peak', name:'Вершина'}, {id:'landmark', name:'Природный ориентир'}, {id:'label', name:'Подпись на карте'},
];
// Natural places live in the «Природа» tab; everything people built (or the ancients did) is a structure.
const NATURE_POI = new Set(['cave', 'oasis', 'peak', 'landmark', 'label']);
const isStructPoi = (p) => !NATURE_POI.has(p.type);
// groups the generators' proposals fall into, in this order
const PROP_CATS = [
  {name: 'Кольца и арки', types: ['ring', 'arch']}, {name: 'Парящие острова', types: ['skyisle']},
  {name: 'Города и поселения', types: ['city', 'village', 'port', 'castle', 'rockcity', 'outpost', 'camp']},
  {name: 'Храмы, руины, башни', types: ['temple', 'ruins', 'techruin', 'tower', 'special']},
];
function propGroup(pr){ if (pr.g) return pr.g; if (pr.kind === 'road') return 'Дороги'; if (pr.kind === 'plot') return 'Участки'; const c = PROP_CATS.find(q => q.types.includes(pr.item.type)); return c ? c.name : 'Другое'; }
// splits a generator's output: natural things stay on the map, structures become proposals
function splitStructures(o, roadBed){
  const props = [];
  for (const c of PROP_CATS) for (const p of o.pois) if (c.types.includes(p.type)) props.push({kind: 'poi', item: p});
  for (const p of o.pois) if (isStructPoi(p) && !PROP_CATS.some(c => c.types.includes(p.type))) props.push({kind: 'poi', item: p});
  for (const r of o.roads || []) props.push(Object.assign({kind: 'road', item: r}, roadBed ? {bed: true} : {}));
  for (const p of o.plots || []) props.push({kind: 'plot', item: p});
  return {pois: o.pois.filter(p => !isStructPoi(p)), roads: [], plots: [], proposals: props};
}
// Size and shape of the larger objects, in metres and degrees. Exported to world.json for the engine.
const POI_DEFAULTS = {
  ring: {d: 900, t: 45, az: 30, tilt: 8, arc: 300, bury: 15},
  arch: {d: 260, t: 24, az: 0, tilt: 0, arc: 180, bury: 0},
  skyisle: {d: 240, alt: 320, top: 'forest', fall: true},
  oasis: {d: 300}, techruin: {d: 90}, rockcity: {d: 450}, outpost: {d: 60},
};
const STRUCT = new Set(['ring', 'arch']), NOFILL = new Set(['port', 'camp', 'ring', 'arch', 'label']);
const ISLE_TOPS = [{id: 'forest', name: 'Лес'}, {id: 'ruins', name: 'Руины'}, {id: 'castle', name: 'Замок'}, {id: 'city', name: 'Город'}];
const ZONE_TYPES = [
  {id:'desert',    name:'Пустыня',         color:'#F08C3F', biome: 8},
  {id:'valleys',   name:'Долины и море',   color:'#1F7A56', biome: 5},
  {id:'temperate', name:'Умеренный пояс',  color:'#63822B', biome: 7},
  {id:'highlands', name:'Высокогорье',     color:'#30587C', biome: 12},
  {id:'custom',    name:'Своя область',       color:'#6B528A', biome: 0},
];
const PLOT_TYPES = [
  {id:'district', name:'Городской квартал', color:'#b5523b'},
  {id:'fortress', name:'Крепость',          color:'#7a4a8c'},
  {id:'village',  name:'Деревня',           color:'#c98a2b'},
  {id:'square',   name:'Площадь, рынок',    color:'#d49a5b'},
  {id:'field',    name:'Поле',              color:'#a5b345'},
  {id:'camp',     name:'Лагерь',            color:'#6b8f71'},
  {id:'quarry',   name:'Карьер',            color:'#8a8a8a'},
  {id:'special',  name:'Особое',            color:'#2f7f86'},
];
const TD_CELL_KM = {30: 7.68, 90: 23.04};

