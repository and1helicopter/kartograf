/* ================= Map styles ================= */
// A style is the look of the game the map is made for. It is plain data (a .json file anyone can edit or share):
// map — how the editor paints the map; palette — ground and water colours; ground — the kind of tiling ground
// textures made for the engine; trees, buildings, water, sky, post — what the engine importer builds and sets up.
// A custom style names a built-in one as its base and overrides what it wants; anything left out comes from the base.
const STYLE_BIOMES = ['glacier', 'tundra', 'taiga', 'mixed', 'broadleaf', 'steppe', 'medit', 'desert', 'savanna', 'jungle', 'swamp', 'alpine', 'meadow'];
const STYLE_GROUND = ['rock', 'sand', 'snow', 'seabed', 'riverbed', 'road', 'plot'];
/*I18N-SKIP-BEGIN*/const STYLE_PRESETS = {
  realism: {name: {ru: 'Реализм', en: 'Realism'}, blurb: {ru: 'Природные цвета, мягкий свет, подробные текстуры', en: 'Natural colours, soft light, detailed textures'},
    map: {light: 'smooth', steps: 3, facet: 6, posterize: 0, pixel: 1, dither: 0, ink: 0, inkColor: '#2a2430', sat: 1, contrast: 1, warmth: 0, grain: 0, strokes: 0, foam: 0, foamColor: '#f2fbff', water: 'gradient'},
    palette: {glacier: '#e8eef2', tundra: '#929476', taiga: '#324832', mixed: '#3a5232', broadleaf: '#406030', steppe: '#ac9c5e', medit: '#808250', desert: '#c6b68c', savanna: '#b09c5a', jungle: '#2a562e', swamp: '#4c5a40', alpine: '#7e8460', meadow: '#709242',
      rock: '#70685e', sand: '#d6ac74', snow: '#f3f2ef', seabed: '#b0a27c', riverbed: '#767064', road: '#968060', plot: '#a08e6e', shallow: '#68c0c0', deep: '#0d2852'},
    ground: {kind: 'natural', res: 512, tile: 1, bump: 1, filter: 'bilinear'},
    trees: {kind: 'natural', sat: 1, outline: 0}, buildings: {kind: 'natural', outline: 0, walls: '#d8cdb8', roofs: '#9a4a32'},
    water: {kind: 'realistic', alpha: 0.78, smooth: 0.94},
    sky: {zenith: '#4f86d0', horizon: '#c9deef', ground: '#6b6a5e', sun: '#fff2dc', sunIntensity: 1.25, sunElev: 48, sunAz: 140, ambient: 1, fogColor: '#c4d4e0', fog: 0.45, shadows: 1},
    post: {saturation: 0, contrast: 0, exposure: 0, bloom: 0.1, grain: 0, vignette: 0.12, pixelate: 1, tonemap: 'aces'}},
  painted: {name: {ru: 'Рисованный (hand-painted)', en: 'Hand-painted'}, blurb: {ru: 'Мягкие мазки, сочные цвета, как в рисованных MMO', en: 'Soft brush strokes, rich colours, like painted MMOs'},
    map: {light: 'smooth', steps: 3, facet: 6, posterize: 0, pixel: 1, dither: 0, ink: 0, inkColor: '#30283a', sat: 1.25, contrast: 1.04, warmth: 0.06, grain: 0, strokes: 0.8, foam: 0.6, foamColor: '#e9fbff', water: 'gradient'},
    palette: {glacier: '#eef4fa', tundra: '#a8b07a', taiga: '#3f7048', mixed: '#4f8a45', broadleaf: '#64a03e', steppe: '#d2bc6a', medit: '#a9a352', desert: '#e8c27e', savanna: '#d8b45a', jungle: '#2f8a48', swamp: '#5c7d55', alpine: '#8fae6f', meadow: '#86c24a',
      rock: '#9a8f86', sand: '#e8d39a', snow: '#ffffff', seabed: '#cdb885', riverbed: '#8f8a7c', road: '#b49468', plot: '#bfa27a', shallow: '#5fd3d0', deep: '#1c4f9a'},
    ground: {kind: 'painted', res: 512, tile: 1.6, bump: 0.35, filter: 'bilinear'},
    trees: {kind: 'painted', sat: 1.2, outline: 0}, buildings: {kind: 'painted', outline: 0, walls: '#ecdcc0', roofs: '#b8503a'},
    water: {kind: 'realistic', alpha: 0.82, smooth: 0.9},
    sky: {zenith: '#3f86e0', horizon: '#bfe4f6', ground: '#77806a', sun: '#fff0d0', sunIntensity: 1.35, sunElev: 52, sunAz: 135, ambient: 1.15, fogColor: '#bfdff0', fog: 0.5, shadows: 0.75},
    post: {saturation: 18, contrast: 6, exposure: 0.1, bloom: 0.3, grain: 0, vignette: 0.1, pixelate: 1, tonemap: 'neutral'}},
  lowpoly: {name: {ru: 'Low-poly / флэт', en: 'Low-poly / flat'}, blurb: {ru: 'Грани вместо мелочей, плоские заливки, чистые цвета', en: 'Facets instead of detail, flat fills, clean colours'},
    map: {light: 'facet', steps: 4, facet: 10, posterize: 14, pixel: 1, dither: 0, ink: 0, inkColor: '#2a3440', sat: 1.12, contrast: 1.05, warmth: 0.02, grain: 0, strokes: 0, foam: 1, foamColor: '#f4fdff', water: 'bands'},
    palette: {glacier: '#f2f6fa', tundra: '#b5bd92', taiga: '#4d7a5a', mixed: '#5f9a5a', broadleaf: '#77ad55', steppe: '#dcc983', medit: '#b7b36a', desert: '#f0cf8a', savanna: '#e2c070', jungle: '#3f9a5c', swamp: '#6a8a68', alpine: '#a2b98a', meadow: '#9ccc5e',
      rock: '#9b938c', sand: '#efdca8', snow: '#ffffff', seabed: '#d8c79a', riverbed: '#a39d90', road: '#c9a878', plot: '#d0b48a', shallow: '#7fd6d6', deep: '#2e6fb3'},
    ground: {kind: 'flat', res: 64, tile: 3, bump: 0, filter: 'bilinear'},
    trees: {kind: 'lowpoly', sat: 1.1, outline: 0}, buildings: {kind: 'flat', outline: 0, walls: '#f1e6d2', roofs: '#d0644a'},
    water: {kind: 'flat', alpha: 0.88, smooth: 0.6},
    sky: {zenith: '#7cb6ea', horizon: '#e6f2f8', ground: '#a0a890', sun: '#fff6e8', sunIntensity: 1.2, sunElev: 45, sunAz: 130, ambient: 1.25, fogColor: '#dceaf2', fog: 0.65, shadows: 0.6},
    post: {saturation: 8, contrast: 0, exposure: 0.1, bloom: 0.05, grain: 0, vignette: 0, pixelate: 1, tonemap: 'neutral'}},
  pixel: {name: {ru: 'Пиксель / ретро', en: 'Pixel / retro'}, blurb: {ru: 'Крупные пиксели, ограниченная палитра, ступенчатый свет', en: 'Chunky pixels, a limited palette, stepped light'},
    map: {light: 'cel', steps: 3, facet: 6, posterize: 0, pixel: 4, dither: 0.5, ink: 0, inkColor: '#1c1830', sat: 1.04, contrast: 1.06, warmth: 0.03, grain: 0, strokes: 0, foam: 1, foamColor: '#e6f6ff', water: 'bands'},
    palette: {glacier: '#eef4f8', tundra: '#a3ad7c', taiga: '#2f6b4a', mixed: '#3f8a46', broadleaf: '#5ca23c', steppe: '#d8bf60', medit: '#a8a448', desert: '#ecc070', savanna: '#dcae4c', jungle: '#2a8448', swamp: '#4e7656', alpine: '#8cad64', meadow: '#6cbf3f',
      rock: '#8c8494', sand: '#f0d890', snow: '#ffffff', seabed: '#d4bc84', riverbed: '#9a9488', road: '#c4985c', plot: '#cca870', shallow: '#4cc3d9', deep: '#1d3f8f'},
    ground: {kind: 'pixel', res: 32, tile: 2, bump: 0, filter: 'point'},
    trees: {kind: 'lowpoly', sat: 1.2, outline: 0}, buildings: {kind: 'flat', outline: 0, walls: '#e8d8b8', roofs: '#c04838'},
    water: {kind: 'flat', alpha: 0.9, smooth: 0.4},
    sky: {zenith: '#3c78d8', horizon: '#a8daf0', ground: '#6a7050', sun: '#fff8e0', sunIntensity: 1.3, sunElev: 55, sunAz: 135, ambient: 1.2, fogColor: '#b8e0f0', fog: 0.4, shadows: 0.8},
    post: {saturation: 12, contrast: 8, exposure: 0, bloom: 0, grain: 0, vignette: 0, pixelate: 4, tonemap: 'none'}},
  anime90: {name: {ru: 'Аниме 90-х (cel)', en: '90s anime (cel)'}, blurb: {ru: 'Целлулоидная заливка, тушь по контуру, рисованные фоны, тёплый пыльный свет', en: 'Cel shading, ink outlines, painted backdrops, warm dusty light'},
    map: {light: 'cel', steps: 2, facet: 6, posterize: 0, pixel: 1, dither: 0, ink: 1.5, inkColor: '#2b2233', sat: 1.08, contrast: 1.08, warmth: 0.1, grain: 0.25, strokes: 0.35, foam: 1.2, foamColor: '#f4fbff', water: 'bands'},
    palette: {glacier: '#eef1f4', tundra: '#b3ad8a', taiga: '#3e5e52', mixed: '#58805a', broadleaf: '#6f9550', steppe: '#d6b77a', medit: '#b9a464', desert: '#e3a96a', savanna: '#d9a95a', jungle: '#356f4f', swamp: '#5d6f5c', alpine: '#97a07c', meadow: '#8fb35a',
      rock: '#a08778', sand: '#ecc488', snow: '#fbfbf8', seabed: '#c9ad80', riverbed: '#8e8273', road: '#b08a62', plot: '#c49b70', shallow: '#4fd0c8', deep: '#1b3f7a'},
    ground: {kind: 'cel', res: 256, tile: 2, bump: 0, filter: 'bilinear'},
    trees: {kind: 'toon', sat: 1.05, outline: 1}, buildings: {kind: 'toon', outline: 1, walls: '#efe2c8', roofs: '#b4523c'},
    water: {kind: 'toon', alpha: 0.9, smooth: 0.8},
    sky: {zenith: '#2d6fd1', horizon: '#a8daf2', ground: '#8a7a60', sun: '#ffe2b0', sunIntensity: 1.4, sunElev: 38, sunAz: 120, ambient: 1.1, fogColor: '#e8d8c0', fog: 0.35, shadows: 1},
    post: {saturation: 10, contrast: 10, exposure: 0.05, bloom: 0.35, grain: 0.3, vignette: 0.2, pixelate: 1, tonemap: 'neutral'}},
};
/*I18N-SKIP-END*/
// vegetation of each built-in style: density, tree size, grass and bush multipliers (the game's own look)
const STYLE_VEG = {
  realism: {density_mul: 1, tree_scale: 1, grass_mul: 1, bush_mul: 1},
  painted: {density_mul: 1.1, tree_scale: 1.1, grass_mul: 1.2, bush_mul: 1.2},
  lowpoly: {density_mul: 0.9, tree_scale: 1, grass_mul: 0.7, bush_mul: 0.8},
  pixel: {density_mul: 0.8, tree_scale: 0.9, grass_mul: 0.5, bush_mul: 0.6},
  anime90: {density_mul: 0.9, tree_scale: 1.05, grass_mul: 1.3, bush_mul: 1.4},
};
for (const id of Object.keys(STYLE_PRESETS)) STYLE_PRESETS[id].vegetation = Object.assign({}, STYLE_VEG[id] || STYLE_VEG.realism);
// What the page adds for itself: shapes of the 3D view, names, signs, borders, the sheet and the legend. The files for an
// engine do not have it, see `engineStyleOf`.
const STYLE_SHEET = {
  borders: {width: 1, line: 'usual', fill: 1},
  // «auto» and an empty colour leave a name as its kind is written, see NAME_KINDS
  labels: {
    ...{font: 'auto', size: 1, colour: '', halo: '', haloWidth: 1, spacing: 0, caps: 'auto'},
    ...{shadow: 0, back: '', opacity: 1, turn: 0, wrap: 0, short: 'auto', rank: 'auto', zoomFrom: 0, zoomTo: 0},
  },
  signs: {size: 1, plate: 'none', plateColour: '#1b282c', ink: '#24313a'},
  sheet: {colour: ''},
  legend: {back: '#f6f0e2', text: '#2b2a26', corner: 'right-bottom'},
};
const STYLE_SHEET_OWN = {
  painted: {labels: {colour: '#fff8e6', halo: '#3a2a1c', haloWidth: 1.2}},
  lowpoly: {signs: {plate: 'square', plateColour: '#2e6fb3', ink: '#ffffff'}},
  pixel: {labels: {font: 'mono', halo: '#1c1830'}, signs: {plate: 'square', plateColour: '#1c1830', ink: '#ffffff'}},
  anime90: {labels: {colour: '#fffdf4', halo: '#2b2233', haloWidth: 1.4}, signs: {plate: 'round', plateColour: '#2b2233', ink: '#ffffff'}},
};
for (const [id, preset] of Object.entries(STYLE_PRESETS)) {
  preset.trees.shape = id === 'pixel' ? 'blocky' : 'auto';
  preset.buildings.skin = id === 'pixel' ? 'pixel' : 'auto';
  for (const [section, values] of Object.entries(STYLE_SHEET))
    preset[section] = {...values, ...STYLE_SHEET_OWN[id]?.[section]};
}
const STYLE_SECTIONS = ['map', 'palette', 'ground', 'trees', 'buildings', 'water', 'sky', 'post', 'vegetation', ...Object.keys(STYLE_SHEET)];
const STYLE_ORDER = ['realism', 'painted', 'lowpoly', 'pixel', 'anime90'];
// what the style editor shows: [section, path, kind, label, extra]
const STYLE_FIELDS = [
  ['Карта в редакторе', 'map.light', 'select', 'Свет', [['smooth', 'плавный'], ['cel', 'ступенчатый (cel)'], ['facet', 'грани (low-poly)']]],
  ['Карта в редакторе', 'map.steps', 'range', 'Ступени света', [2, 6, 1]],
  ['Карта в редакторе', 'map.facet', 'range', 'Размер граней, пикс', [3, 16, 1]],
  ['Карта в редакторе', 'map.posterize', 'range', 'Постеризация (уровней цвета, 0 — нет)', [0, 16, 1]],
  ['Карта в редакторе', 'map.pixel', 'range', 'Пиксель, точек карты', [1, 12, 1]],
  ['Карта в редакторе', 'map.dither', 'range', 'Дизеринг', [0, 1, 0.05]],
  ['Карта в редакторе', 'map.ink', 'range', 'Тушь по берегу, пикс', [0, 3, 0.5]],
  ['Карта в редакторе', 'map.inkColor', 'color', 'Цвет туши'],
  ['Карта в редакторе', 'map.foam', 'range', 'Пена у берега, пикс', [0, 3, 0.5]],
  ['Карта в редакторе', 'map.foamColor', 'color', 'Цвет пены'],
  ['Карта в редакторе', 'map.water', 'select', 'Вода', [['gradient', 'плавный переход глубин'], ['bands', 'полосы глубин']]],
  ['Карта в редакторе', 'map.strokes', 'range', 'Мазки кистью', [0, 1.5, 0.05]],
  ['Карта в редакторе', 'map.grain', 'range', 'Зерно плёнки', [0, 1, 0.05]],
  ['Карта в редакторе', 'map.sat', 'range', 'Насыщенность', [0.3, 1.8, 0.02]],
  ['Карта в редакторе', 'map.contrast', 'range', 'Контраст', [0.6, 1.6, 0.02]],
  ['Карта в редакторе', 'map.warmth', 'range', 'Теплота', [-0.3, 0.3, 0.01]],
  ...STYLE_BIOMES.map(b => ['Цвета земли', 'palette.' + b, 'color', 'biome:' + b]),
  ['Цвета земли', 'palette.rock', 'color', 'Скала'], ['Цвета земли', 'palette.sand', 'color', 'Песок, пляж'], ['Цвета земли', 'palette.snow', 'color', 'Снега'],
  ['Цвета земли', 'palette.seabed', 'color', 'Морское дно'], ['Цвета земли', 'palette.riverbed', 'color', 'Русло, галька'], ['Цвета земли', 'palette.road', 'color', 'Дорога'], ['Цвета земли', 'palette.plot', 'color', 'Площадка'],
  ['Вода', 'palette.shallow', 'color', 'Мелководье'], ['Вода', 'palette.deep', 'color', 'Глубина'],
  ['Вода', 'water.kind', 'select', 'Вода в движке', [['realistic', 'прозрачная, с бликами'], ['flat', 'плоская заливка'], ['toon', 'мультяшная, с кромкой']]],
  ['Вода', 'water.alpha', 'range', 'Непрозрачность', [0.3, 1, 0.01]], ['Вода', 'water.smooth', 'range', 'Гладкость', [0, 1, 0.01]],
  ['Текстуры земли', 'ground.kind', 'select', 'Вид', [['natural', 'природные'], ['painted', 'рисованные мазками'], ['flat', 'плоские заливки'], ['pixel', 'пиксельные'], ['cel', 'cel: заливка и штрихи']]],
  ['Текстуры земли', 'ground.res', 'select', 'Разрешение', [[16, '16'], [32, '32'], [64, '64'], [128, '128'], [256, '256'], [512, '512'], [1024, '1024']]],
  ['Текстуры земли', 'ground.tile', 'range', 'Масштаб плитки ×', [0.25, 6, 0.05]], ['Текстуры земли', 'ground.bump', 'range', 'Рельефность', [0, 2, 0.05]],
  ['Текстуры земли', 'ground.filter', 'select', 'Фильтрация', [['bilinear', 'сглаженная'], ['point', 'чёткие пиксели']]],
  ['Деревья и постройки', 'trees.kind', 'select', 'Деревья', [['natural', 'природные'], ['painted', 'рисованные, пышные'], ['lowpoly', 'low-poly'], ['toon', 'мультяшные (тун)']]],
  ['Деревья и постройки', 'trees.shape', 'select', 'Форма растений в 3D', [['auto', 'по виду деревьев'], ['natural', 'природная'], ['rounded', 'округлая'], ['faceted', 'гранёная'], ['blocky', 'из кубов']]],
  ['Деревья и постройки', 'buildings.skin', 'select', 'Отделка построек в 3D', [['auto', 'по виду построек'], ['natural', 'природная'], ['painted', 'рисованная'], ['flat', 'гладкая'], ['toon', 'мультяшная'], ['pixel', 'пиксельная']]],
  ['Деревья и постройки', 'trees.sat', 'range', 'Насыщенность листвы', [0.4, 1.8, 0.02]], ['Деревья и постройки', 'trees.outline', 'range', 'Обводка деревьев', [0, 2, 0.1]],
  ['Деревья и постройки', 'buildings.kind', 'select', 'Постройки', [['natural', 'природные материалы'], ['painted', 'рисованные'], ['flat', 'плоские цвета'], ['toon', 'мультяшные (тун)']]],
  ['Деревья и постройки', 'buildings.walls', 'color', 'Стены'], ['Деревья и постройки', 'buildings.roofs', 'color', 'Крыши'], ['Деревья и постройки', 'buildings.outline', 'range', 'Обводка построек', [0, 2, 0.1]],
  ['Растительность', 'vegetation.density_mul', 'range', 'Густота деревьев и кустов ×', [0, 3, 0.05]],
  ['Растительность', 'vegetation.tree_scale', 'range', 'Размер деревьев ×', [0.5, 2, 0.05]],
  ['Растительность', 'vegetation.grass_mul', 'range', 'Трава ×', [0, 3, 0.05]],
  ['Растительность', 'vegetation.bush_mul', 'range', 'Кусты ×', [0, 3, 0.05]],
  ['Небо и свет', 'sky.zenith', 'color', 'Небо в зените'], ['Небо и свет', 'sky.horizon', 'color', 'Небо у горизонта'], ['Небо и свет', 'sky.ground', 'color', 'Отсвет земли'],
  ['Небо и свет', 'sky.sun', 'color', 'Солнце'], ['Небо и свет', 'sky.sunIntensity', 'range', 'Яркость солнца', [0.2, 3, 0.05]],
  ['Небо и свет', 'sky.sunElev', 'range', 'Высота солнца, °', [5, 90, 1]], ['Небо и свет', 'sky.sunAz', 'range', 'Азимут солнца, °', [0, 359, 1]],
  ['Небо и свет', 'sky.ambient', 'range', 'Рассеянный свет', [0.2, 2, 0.05]], ['Небо и свет', 'sky.shadows', 'range', 'Сила теней', [0, 1, 0.05]],
  ['Небо и свет', 'sky.fogColor', 'color', 'Цвет дымки'], ['Небо и свет', 'sky.fog', 'range', 'Плотность дымки', [0, 1, 0.01]],
  ['Постобработка в движке', 'post.saturation', 'range', 'Насыщенность', [-100, 100, 1]], ['Постобработка в движке', 'post.contrast', 'range', 'Контраст', [-100, 100, 1]],
  ['Постобработка в движке', 'post.exposure', 'range', 'Экспозиция', [-2, 2, 0.05]], ['Постобработка в движке', 'post.bloom', 'range', 'Свечение (bloom)', [0, 2, 0.05]],
  ['Постобработка в движке', 'post.grain', 'range', 'Зерно плёнки', [0, 1, 0.05]], ['Постобработка в движке', 'post.vignette', 'range', 'Виньетка', [0, 1, 0.01]],
  ['Границы', 'borders.width', 'range', 'Толщина линий ×', [0.3, 4, 0.1]],
  ['Границы', 'borders.line', 'select', 'Линия', [['usual', 'как у вида области'], ['solid', 'сплошная'], ['dash', 'штрихи'], ['dot', 'точки']]],
  ['Границы', 'borders.fill', 'range', 'Заливка областей ×', [0, 2, 0.05]],
  ['Названия', 'labels.font', 'select', 'Шрифт', () => [['auto', 'по виду названия'], ...Object.entries(LABEL_FONTS).map(([id, {name}]) => [id, name])]],
  ['Названия', 'labels.size', 'range', 'Размер ×', [0.5, 3, 0.05]],
  ['Названия', 'labels.colour', 'colourOrNone', 'Цвет текста'], ['Названия', 'labels.halo', 'colourOrNone', 'Цвет обводки'],
  ['Названия', 'labels.haloWidth', 'range', 'Обводка ×', [0, 3, 0.1]],
  ['Названия', 'labels.spacing', 'range', 'Разрядка, доля буквы', [0, 0.6, 0.02]],
  ['Названия', 'labels.caps', 'select', 'Буквы', [['auto', 'по виду названия'], ['none', 'как написано'], ['upper', 'прописные']]],
  ['Названия', 'labels.shadow', 'range', 'Тень', [0, 2, 0.1]],
  ['Названия', 'labels.back', 'colourOrNone', 'Подложка'],
  ['Названия', 'labels.opacity', 'range', 'Непрозрачность', [0.1, 1, 0.05]],
  ['Названия', 'labels.turn', 'range', 'Поворот, °', [-180, 180, 1]],
  ['Названия', 'labels.wrap', 'range', 'Перенос: букв в строке, 0 — нет', [0, 40, 1]],
  ['Названия', 'labels.short', 'select', 'Сокращение', [['auto', 'когда не помещается'], ['always', 'всегда']]],
  ['Названия', 'labels.rank', 'select', 'Важность', [['auto', 'по типу объекта'], ['1', 'высокая'], ['2', 'средняя'], ['3', 'низкая']]],
  ['Названия', 'labels.zoomFrom', 'range', 'Виден с масштаба, %, 0 — по важности', [0, 3000, 10]],
  ['Названия', 'labels.zoomTo', 'range', 'Виден до масштаба, %, 0 — всегда', [0, 6000, 10]],
  ['Знаки', 'signs.size', 'range', 'Размер ×', [0.5, 3, 0.05]],
  ['Знаки', 'signs.plate', 'select', 'Подложка', [['round', 'круг'], ['square', 'квадрат'], ['shield', 'щит'], ['none', 'без подложки']]],
  ['Знаки', 'signs.plateColour', 'color', 'Цвет подложки'], ['Знаки', 'signs.ink', 'color', 'Цвет рисунка'],
  ['Фон листа', 'sheet.colour', 'colourOrNone', 'Цвет вокруг карты'],
  ['Легенда', 'legend.back', 'color', 'Фон'], ['Легенда', 'legend.text', 'color', 'Текст'],
  ['Легенда', 'legend.corner', 'select', 'Угол', [['left-top', 'слева сверху'], ['right-top', 'справа сверху'], ['left-bottom', 'слева внизу'], ['right-bottom', 'справа внизу']]],
  ['Постобработка в движке', 'post.pixelate', 'range', 'Пикселизация камеры', [1, 8, 1]],
  ['Постобработка в движке', 'post.tonemap', 'select', 'Тональная кривая', [['aces', 'ACES — киношная'], ['neutral', 'нейтральная'], ['none', 'нет']]],
];
const deepCopy = (o) => JSON.parse(JSON.stringify(o));
const getPath = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
function setPath(o, p, v){ const ks = p.split('.'); let a = o; for (let k = 0; k < ks.length - 1; k++) { if (a[ks[k]] == null || typeof a[ks[k]] !== 'object') a[ks[k]] = {}; a = a[ks[k]]; } a[ks[ks.length - 1]] = v; }
const styleName = (st) => !st ? '' : typeof st.name === 'string' ? st.name : (st.name && (st.name[lang()] || st.name.ru || st.name.en)) || st.id;
// a complete style: its base preset with its own values on top (unknown keys are kept, wrong types fall back)
const COLOURS_OR_NONE = new Set(STYLE_FIELDS.filter(([, , type]) => type === 'colourOrNone').map(([, path]) => path));
const colourOrNone = (value, usual) => (value === '' || /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : usual);
function styleResolve(st){
  st = st || {}; const baseId = STYLE_PRESETS[st.base] ? st.base : STYLE_PRESETS[st.id] ? st.id : 'realism';
  const out = deepCopy(STYLE_PRESETS[baseId]); out.id = st.id || baseId; out.base = baseId; out.format = 'kartograf-style/1';
  if (st.name) out.name = st.name; if (st.blurb) out.blurb = st.blurb;
  for (const sec of STYLE_SECTIONS) {
    const src = st[sec]; if (!src || typeof src !== 'object') continue;
    for (const k of Object.keys(src)) { const def = out[sec][k], v = src[k];
      if (def === undefined) out[sec][k] = v;
      else if (COLOURS_OR_NONE.has(`${sec}.${k}`)) out[sec][k] = colourOrNone(v, def);
      else if (typeof def === 'number') { const n = +v; if (Number.isFinite(n)) out[sec][k] = n; }
      else if (typeof def === 'string' && def[0] === '#') { if (/^#[0-9a-f]{6}$/i.test(v)) out[sec][k] = v.toLowerCase(); }
      else if (typeof v === typeof def) out[sec][k] = v; }
  }
  return out;
}
// only what differs from the base: what a custom style file carries
function styleDiff(st){
  const base = STYLE_PRESETS[st.base] || STYLE_PRESETS.realism, out = {format: 'kartograf-style/1', id: st.id, name: st.name, base: st.base};
  for (const sec of STYLE_SECTIONS) for (const k of Object.keys(st[sec] || {})) if (JSON.stringify(st[sec][k]) !== JSON.stringify(base[sec][k])) { out[sec] = out[sec] || {}; out[sec][k] = st[sec][k]; }
  return out;
}
let STYLE = styleResolve({id: 'realism'});
// the numbers the map painter needs, worked out once per style
const SFX = {on: false};
function styleFx(){
  const m = STYLE.map, p = STYLE.palette;
  const dif = styleDiff(STYLE);
  Object.assign(SFX, {on: STYLE.base !== 'realism' || !!(dif.map || dif.palette),
    light: m.light === 'cel' ? 1 : m.light === 'facet' ? 2 : 0, steps: clamp(m.steps | 0, 2, 8), facet: clamp(m.facet | 0, 2, 32), post: clamp(m.posterize | 0, 0, 32),
    pixel: clamp(m.pixel | 0, 1, 16), dither: clamp(+m.dither || 0, 0, 1), ink: clamp(+m.ink || 0, 0, 4), inkRGB: hex(m.inkColor), foam: clamp(+m.foam || 0, 0, 4), foamRGB: hex(m.foamColor),
    sat: +m.sat || 1, con: +m.contrast || 1, warm: +m.warmth || 0, grain: clamp(+m.grain || 0, 0, 1), strokes: clamp(+m.strokes || 0, 0, 2), bands: m.water === 'bands',
    shallow: hex(p.shallow), deep: hex(p.deep), gn: gradNoise(911)});
  SFX.pal = SFX.pixel > 1 ? sfxPalette() : null;
}
// natural colours of the biomes come from the style (map «Relief» view, 3D, terrain_color.png, engine layers)
function stylePalette(){
  if (typeof NAT_RGB === 'undefined') return;
  STYLE_BIOMES.forEach((b, k) => { NAT_RGB[k + 1] = hex(STYLE.palette[b]); });
}
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// one painted pixel through the style: grading, brush strokes, grain, posterization (with ordered dithering)
function sfxGrade(r, g, b, x, y, aspect){
  if (SFX.strokes > 0) { const ca = Math.cos(aspect), sa = Math.sin(aspect), u = x * ca + y * sa, w = -x * sa + y * ca, n = SFX.gn.n2(u * 0.09, w * 0.42) + 0.5 * SFX.gn.n2(u * 0.21 + 7.3, w * 0.9 + 1.1);
    const k = 1 + n * 0.11 * SFX.strokes; r *= k; g *= k * (1 + n * 0.02 * SFX.strokes); b *= k * (1 - n * 0.03 * SFX.strokes); }
  if (SFX.warm) { r *= 1 + SFX.warm * 0.35; b *= 1 - SFX.warm * 0.35; }
  if (SFX.sat !== 1) { const l = r * 0.299 + g * 0.587 + b * 0.114; r = l + (r - l) * SFX.sat; g = l + (g - l) * SFX.sat; b = l + (b - l) * SFX.sat; }
  if (SFX.con !== 1) { r = 128 + (r - 128) * SFX.con; g = 128 + (g - 128) * SFX.con; b = 128 + (b - 128) * SFX.con; }
  if (SFX.grain > 0) { let hsh = (x * 374761393 + y * 668265263) | 0; hsh = (hsh ^ (hsh >>> 13)) * 1274126177; const n = ((hsh ^ (hsh >>> 16)) & 255) / 255 - 0.5, k = 1 + n * 0.16 * SFX.grain; r *= k; g *= k; b *= k; }
  if (SFX.post > 1 && SFX.pixel <= 1) { const q = 255 / (SFX.post - 1), d = SFX.dither > 0 ? (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * SFX.dither : 0;
    r = Math.round(clamp(r, 0, 255) / q + d) * q; g = Math.round(clamp(g, 0, 255) / q + d) * q; b = Math.round(clamp(b, 0, 255) / q + d) * q; }
  return [r, g, b];
}
// stepped light for cel shading: hard terminators, the darkest step lifted so shadows keep their colour
// (the shade comes from a softened relief, so the shadows are a few big shapes, not speckles)
function sfxCel(s){ const k = SFX.steps, q = clamp(Math.floor(clamp(s, 0, 1.25) / 1.25 * k + 0.35) / (k - 1), 0, 1); return 0.7 + q * 0.4; }
// cel shadows are painted a cooler, slightly violet tone of the same colour, not just darker
const SFX_SHADOW = [0.9, 0.9, 1.12];
// the relief around a rect, softened: big simple light shapes for cel shading, smooth depth bands at sea
function sfxBlurField(x0, y0, x1, y1){
  const r = clamp(Math.round(N / 150), 2, 18), ex0 = Math.max(0, x0 - r - 2), ey0 = Math.max(0, y0 - r - 2), ex1 = Math.min(N, x1 + r + 2), ey1 = Math.min(N, y1 + r + 2), w = ex1 - ex0, hh = ey1 - ey0;
  const a = new Float32Array(w * hh); for (let y = ey0; y < ey1; y++) a.set(elev.subarray(y * N + ex0, y * N + ex1), (y - ey0) * w);
  const b = boxBlurWH(boxBlurWH(a, w, hh, r), w, hh, r);
  return (x, y) => b[(clamp(y, ey0, ey1 - 1) - ey0) * w + clamp(x, ex0, ex1 - 1) - ex0];
}
// low-poly: every triangle of the lattice takes the colour of its centre, the coast included
function sfxFacetFill(x0, y0, x1, y1, d){
  const c = SFX.facet;
  for (let cy = Math.floor(y0 / c) * c; cy < y1; cy += c) for (let cx = Math.floor(x0 / c) * c; cx < x1; cx += c) {
    const pA = (Math.min(N - 1, cy + Math.floor(c / 3)) * N + Math.min(N - 1, cx + Math.floor(c / 3))) * 4, pB = (Math.min(N - 1, cy + Math.floor(2 * c / 3)) * N + Math.min(N - 1, cx + Math.floor(2 * c / 3))) * 4;
    const A = [d[pA], d[pA + 1], d[pA + 2]], B = [d[pB], d[pB + 1], d[pB + 2]];
    for (let y = cy; y < Math.min(N, cy + c); y++) for (let x = cx; x < Math.min(N, cx + c); x++) { const o = (y * N + x) * 4, q = (x - cx) + (y - cy) < c ? A : B; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; }
  }
}
// the limited palette of the pixel style: the style's colours in four shades each
function sfxPalette(){
  const P = STYLE.palette, base = [...STYLE_BIOMES, ...STYLE_GROUND, 'shallow', 'deep'].map(k => hex(P[k])), out = [];
  for (const c of base) for (const k of [0.6, 0.8, 1, 1.16]) out.push([clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)]);
  out.push(hex(STYLE.map.inkColor), hex(STYLE.map.foamColor)); return out;
}
function sfxNearest(r, g, b){ let best = null, bd = Infinity; for (const c of SFX.pal) { const dr = r - c[0], dg = g - c[1], db = b - c[2], dd = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; if (dd < bd) { bd = dd; best = c; } } return best; }
// faceted (low-poly) slopes: the height on a coarse triangle lattice, one plane per triangle
function sfxFacet(x, y, cs){
  const c = SFX.facet, cx = Math.floor(x / c) * c, cy = Math.floor(y / c) * c, fx = x - cx, fy = y - cy;
  const H = (X, Y) => elev[clamp(Y, 0, N - 1) * N + clamp(X, 0, N - 1)];
  const h00 = H(cx, cy), h10 = H(cx + c, cy), h01 = H(cx, cy + c), h11 = H(cx + c, cy + c), d = c * cs;
  return fx + fy < c ? [(h10 - h00) / d, (h01 - h00) / d] : [(h11 - h01) / d, (h11 - h10) / d];
}
// water through the style: smooth or banded depths from the palette's shallow to deep
function sfxWater(h, cs){
  const dep = -h; let t = smooth(Math.log(1 + dep / 8) / Math.log(1 + 3000 / 8));
  if (SFX.bands) t = Math.min(1, Math.floor(t * 4 + 0.15) / 3.2);
  return [lerp(SFX.shallow[0], SFX.deep[0], t), lerp(SFX.shallow[1], SFX.deep[1], t), lerp(SFX.shallow[2], SFX.deep[2], t)];
}
// within reach of the shore? (for ink on land and foam on water)
function sfxShore(x, y, reach, wantWater){
  const R = Math.max(1, Math.round(reach)), sea = seaLevel(), at = (X, Y) => X >= 0 && Y >= 0 && X < N && Y < N && (elev[Y * N + X] < sea) === wantWater;
  for (let k = 1; k <= R; k++) if (at(x - k, y) || at(x + k, y) || at(x, y - k) || at(x, y + k)) return true;
  return R >= 2 && (at(x - 1, y - 1) || at(x + 1, y - 1) || at(x - 1, y + 1) || at(x + 1, y + 1));
}
// chunky pixels: every block of the base image takes the block's mean colour (and the palette steps)
function sfxPixelate(x0, y0, x1, y1, d){
  const p = SFX.pixel; if (p <= 1) return;
  for (let by = Math.floor(y0 / p) * p; by < y1; by += p) for (let bx = Math.floor(x0 / p) * p; bx < x1; bx += p) {
    let r = 0, g = 0, b = 0, n = 0; const ye = Math.min(N, by + p), xe = Math.min(N, bx + p);
    for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const o = (y * N + x) * 4; r += d[o]; g += d[o + 1]; b += d[o + 2]; n++; }
    r /= n; g /= n; b /= n;
    if (SFX.pal) { const dd = SFX.dither > 0 ? (BAYER4[((by / p) & 3) * 4 + ((bx / p) & 3)] / 16 - 0.47) * SFX.dither * 34 : 0, c = sfxNearest(r + dd, g + dd, b + dd); r = c[0]; g = c[1]; b = c[2]; }
    for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const o = (y * N + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; }
  }
}
// the style of the open project: kept in the world, shared by its regions
function currentStyleDoc(){ return docs.world && docs.world.style ? docs.world.style : null; }
const styleHooks = [];
function styleDocOf(st){ const d = styleDiff(st); return st.id === st.base && !STYLE_SECTIONS.some(k => d[k]) ? {id: st.id} : d; }
function applyStyle(st, opt = {}){
  endStyleTrial();
  const before = STYLE;
  STYLE = styleResolve(st); styleFx(); stylePalette();
  if (docs.world && !opt.noSave) { docs.world.style = styleDocOf(STYLE); scheduleSave(); }
  refreshFlatStyle();
  if (baseImg) markDirty(0, 0, N, N);
  needsDraw = true;
  restyleScene3D(before);
  appearanceChanged();
  for (const h of styleHooks) try { h(STYLE, before); } catch (e) { console.warn(e); }
}
