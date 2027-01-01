/* ================= Appearance: the categories of a style ================= */
// One table for everything that reads a style by parts: pins, mixes, copies, saved combinations and the inspector. Every
// value of a style has exactly one owner here. A new module of appearance adds a row, not a branch.

/**
 * @typedef {object} StyleCategory
 * @property {string} id
 * @property {string} name
 * @property {string} icon a picture of ribbon-icons.js
 * @property {'world'|'local'} reach whether a rule of an area can change it
 * @property {string} why what the person reads when a category has no local scope
 * @property {string[]} paths values of the style
 */

const ONE_FOR_ALL = 'Это свойство всей сцены: у отдельного места своего нет';

/** @type {StyleCategory[]} */
const STYLE_CATEGORIES = [
  {
    id: 'general',
    name: 'Общий характер',
    icon: 'mapStyle',
    reach: 'world',
    paths: [
      ...['map.light', 'map.steps', 'map.facet', 'map.posterize', 'map.pixel', 'map.dither'],
      ...['map.sat', 'map.contrast', 'map.warmth', 'map.strokes', 'map.grain'],
    ],
  },
  {
    id: 'terrain',
    name: 'Рельеф',
    icon: 'relief',
    reach: 'world',
    why: 'Скалу и снег 3D рисует один материал на всю сцену. У места свой цвет почвы: часть «Почва»',
    paths: ['palette.rock', 'palette.snow'],
  },
  {
    id: 'soil',
    name: 'Почва',
    icon: 'materials',
    reach: 'local',
    paths: [
      ...STYLE_BIOMES.map((id) => `palette.${id}`),
      ...['palette.riverbed', 'palette.plot'],
      ...['ground.kind', 'ground.res', 'ground.tile', 'ground.bump', 'ground.filter'],
    ],
  },
  {
    id: 'water',
    name: 'Вода',
    icon: 'water',
    reach: 'world',
    paths: [
      ...['palette.shallow', 'palette.deep', 'map.water'],
      ...['water.kind', 'water.alpha', 'water.smooth'],
    ],
  },
  {
    id: 'shore',
    name: 'Берег',
    icon: 'shore',
    reach: 'world',
    paths: [
      ...['palette.sand', 'palette.seabed', 'map.foam', 'map.foamColor'],
      ...['map.ink', 'map.inkColor'],
    ],
  },
  {
    id: 'vegetation',
    name: 'Растения',
    icon: 'nature',
    reach: 'world',
    paths: [
      ...['trees.kind', 'trees.shape', 'trees.sat', 'trees.outline'],
      ...['vegetation.density_mul', 'vegetation.tree_scale'],
      ...['vegetation.grass_mul', 'vegetation.bush_mul'],
    ],
  },
  {
    id: 'objects',
    name: 'Объекты и застройка',
    icon: 'objects',
    reach: 'local',
    paths: [
      ...['buildings.kind', 'buildings.skin', 'buildings.walls', 'buildings.roofs'],
      'buildings.outline',
    ],
  },
  {
    id: 'roads',
    name: 'Дороги',
    icon: 'roads',
    reach: 'world',
    why: 'Цвет дорог общий. Вид одной дороги задаёт её тип в карточке дороги',
    paths: ['palette.road'],
  },
  {
    id: 'borders',
    name: 'Границы',
    icon: 'areas',
    reach: 'local',
    paths: ['borders.width', 'borders.line', 'borders.fill'],
  },
  {
    id: 'labels',
    name: 'Названия',
    icon: 'labels',
    reach: 'local',
    paths: [
      ...['labels.font', 'labels.size', 'labels.colour', 'labels.halo', 'labels.haloWidth'],
      ...['labels.spacing', 'labels.caps', 'labels.shadow', 'labels.back', 'labels.opacity'],
      ...['labels.turn', 'labels.wrap', 'labels.short', 'labels.rank'],
      ...['labels.zoomFrom', 'labels.zoomTo'],
    ],
  },
  {
    id: 'signs',
    name: 'Знаки',
    icon: 'poi',
    reach: 'local',
    paths: ['signs.size', 'signs.plate', 'signs.plateColour', 'signs.ink'],
  },
  {
    id: 'light',
    name: 'Свет',
    icon: 'light',
    reach: 'world',
    paths: [
      ...['sky.sun', 'sky.sunIntensity', 'sky.sunElev', 'sky.sunAz'],
      ...['sky.ambient', 'sky.ground', 'sky.shadows'],
    ],
  },
  {
    id: 'atmosphere',
    name: 'Небо и дымка',
    icon: 'climate',
    reach: 'world',
    paths: ['sky.zenith', 'sky.horizon', 'sky.fogColor', 'sky.fog'],
  },
  {id: 'base', name: 'Фон листа', icon: 'paper', reach: 'world', paths: ['sheet.colour']},
  {
    id: 'legend',
    name: 'Легенда',
    icon: 'legend',
    reach: 'world',
    paths: ['legend.back', 'legend.text', 'legend.corner'],
  },
  {
    id: 'effects',
    name: 'Эффекты',
    icon: 'effects',
    reach: 'world',
    paths: [
      ...['post.saturation', 'post.contrast', 'post.exposure', 'post.tonemap'],
      ...['post.bloom', 'post.grain', 'post.vignette', 'post.pixelate'],
    ],
  },
];

const styleCategory = (id) => STYLE_CATEGORIES.find((category) => category.id === id);
const categoryOfPath = (path) => STYLE_CATEGORIES.find(({paths}) => paths.includes(path));

/** Values that only the engine reads: the 3D view does not show them. */
const ENGINE_ONLY_PATHS = new Set([
  ...['vegetation.density_mul', 'vegetation.tree_scale', 'vegetation.bush_mul'],
  ...['ground.res', 'ground.filter'],
  ...['post.bloom', 'post.grain', 'post.vignette', 'post.pixelate'],
]);
/** Values that only the 2D map reads. */
const FLAT_ONLY_PATHS = new Set([
  ...styleCategory('general').paths,
  ...['map.water', 'map.ink', 'map.inkColor'],
  ...styleCategory('base').paths,
  ...styleCategory('borders').paths,
  ...['labels.zoomFrom', 'labels.zoomTo'],
]);

/** What the page adds to the format of a style for itself: the files for an engine do not have it. */
const EDITOR_SECTIONS = ['borders', 'labels', 'signs', 'sheet', 'legend'];

/** @returns {object} the style as `style.json` of a game archive has always had it */
function engineStyleOf(style) {
  const out = styleResolve(style);
  for (const section of EDITOR_SECTIONS) delete out[section];
  delete out.trees.shape;
  delete out.buildings.skin;
  return out;
}
