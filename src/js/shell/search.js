/* ================= Search: commands, settings, parameters of tools, objects, the guide ================= */
const MAX_FOUND = 40;

/** Parameters of tools: the tool, the field, its name and other words people look for. */
const PARAMETERS = [
  ['raise', 'bSize', 'Размер кисти', 'радиус диаметр ширина'],
  ['raise', 'bStr', 'Сила кисти', 'мощность нажим'],
  ['terrain', 'heightMetres', 'Высота в метрах', 'задать высоту'],
  ['terrain', 'heightCatalogue', 'Каталог высот', 'избранное наборы море берег'],
  ['terrain', 'bSc', 'Разброс кисти', 'случайно'],
  ['terrain', 'limitHeight', 'Предел по высоте', 'кисть граница'],
  ['terrain', 'limitSlope', 'Предел по уклону', 'кисть склон'],
  ['terrain', 'bNat', 'Естественная форма', 'отроги долины'],
  ['flatten', 'fH', 'Высота площадки', 'уровень плато'],
  ['flatten', 'fHard', 'Край площадки', 'резкость жёсткость'],
  ['erode', 'eS', 'Капли', 'дождь сила эрозии'],
  ['erode', 'eD', 'Размыв', 'глубина эрозии'],
  ['terrace', 'tStep', 'Ступень', 'высота террасы'],
  ['terrace', 'tRis', 'Уступ', 'крутизна террасы'],
  ['peak', 'pkH', 'Высота вершины', 'гора'],
  ['peak', 'pkS', 'Крутизна граней', 'гора склон'],
  ['peak', 'pkW', 'Ширина подножия', 'гора размер'],
  ['peak', 'pkSn', 'Граница снегов', 'ледник'],
  ['cliff', 'cH', 'Перепад обрыва или склона', 'высота'],
  ['cliff', 'cS', 'Ширина склона', 'крутизна обрыв'],
  ['cliff', 'cJ', 'Неровность обрыва', 'кромка'],
  ['crest', 'crH', 'Высота хребта по линии', 'глубина долина'],
  ['crest', 'crW', 'Ширина влияния линии', 'хребет долина'],
  ['canyon', 'kD', 'Глубина каньона или долины', ''],
  ['canyon', 'kT', 'Ширина каньона', 'размер'],
  ['canyon', 'kF', 'Дно каньона', 'ширина'],
  ['terrain', 'aE', 'Авто-эрозия', 'после мазка дождь'],
  ['terrain', 'manU', 'Ручной режим', 'без эрозии'],
  ['biome', 'biomeWidthEdit', 'Переход биомов', 'граница размытие'],
  ['veg', 'vgDen', 'Деревьев на га', 'плотность лес растения'],
  ['veg', 'vgGr', 'Трава', 'растения'],
  ['veg', 'vgBu', 'Кусты', 'растения'],
  ['lake', 'lkDepth', 'Глубина озера', ''],
  ['lake', 'lkBank', 'Крутизна берегов озера', 'берег'],
  ['river', 'rW', 'Ширина реки', 'размер'],
  ['river', 'rMe', 'Извилистость реки', 'меандры изгибы'],
  ['river', 'rDa', 'Дельта реки', 'устье рукава'],
  ['road', 'dW', 'Ширина дороги', 'размер'],
  ['plot', 'pM', 'Откос участка', 'выравнивание'],
  ['town', 'townRadius', 'Радиус поселения', 'размер города'],
  ['town', 'townDensity', 'Плотность застройки', 'город дома'],
  ['town', 'townAngle', 'Поворот улиц', 'город направление'],
  ['town', 'townWalls', 'Стены и башни', 'город укрепления'],
];

/** Settings that are not commands of their own: the section, the field and the name. */
const SETTINGS_FOUND = [
  ['setLook', 'setLang', 'Язык интерфейса', 'английский русский language'],
  ['setLook', 'setMode', 'Светлое или тёмное', 'тема ночной режим'],
  ['setLook', 'uiCards', 'Оформление интерфейса', 'тема цвета'],
  ['setFrame', 'opt-density', 'Плотность интерфейса', 'компактный'],
  ['setFrame', 'opt-icons', 'Набор значков', 'иконки цветные контурные'],
  ['setFrame', 'opt-toolIcon', 'Размер значков', 'иконки'],
  ['setFrame', 'opt-fontTool', 'Размер шрифта', 'текст буквы'],
  ['setFrame', 'opt-showsUnavailable', 'Показывать недоступные команды', 'скрыть'],
  ['setFrame', 'layoutName', 'Именованные раскладки', 'расположение панелей'],
  ['setWalk', 'walk-passage', 'Стены и постройки', 'прогулка препятствия свободно столкновения'],
  ['setWalk', 'walk-eye', 'Высота глаз', 'прогулка рост'],
  ['setWalk', 'walk-walkSpeed', 'Скорость шага', 'прогулка бег'],
  ['setWalk', 'walk-flySpeed', 'Скорость полёта', 'прогулка'],
  ['setWalk', 'walk-slope', 'Предел подъёма', 'прогулка склон уклон'],
  ['setWalk', 'walk-step', 'Высота ступени', 'прогулка порог стена мост уступ'],
  ['setWalk', 'walk-marks', 'Показатели прогулки', 'прицел подсказки спрятать'],
  ['setMouse', 'scheme-middle', 'Схема мыши', 'камера кнопка средняя правая'],
  ['setMouse', 'mouse-reverse', 'Кисть наоборот', 'опустить клавиша Alt Ctrl'],
  ['setMouse', 'mouse-step', 'Шаг колёсика', 'масштаб мышь'],
  ['setMouse', 'mouse-flip', 'Направление колёсика', 'масштаб мышь перевернуть'],
  ['setGrid', 'setVscale', 'Масштаб по вертикали', 'высота 3D'],
  ['setSaving', 'startupChoice', 'При запуске', 'стартовая страница последний проект'],
];

/** Fields of the panel «Сетка и привязки». */
const AIDS_FOUND = [
  ['gridKind', 'Вид сетки', 'шестиугольная гексы изометрическая полярная угол'],
  ['gridStep', 'Шаг координатной сетки', 'размер'],
  ['gridOrigin', 'Начало координат', 'сетка'],
  ['gridShow', 'Оси и линии сетки', 'рисовать координаты'],
  ['snapRadius', 'Радиус привязки', 'магнит расстояние пиксели'],
  ['snap-grid', 'Привязка к сетке', 'магнит главные линии пересечения шаг'],
  ['snap-align', 'Привязка к выравниванию', 'магнит вертикаль горизонталь вровень оси'],
  ['guideDraw', 'Список построений', 'направляющие линии группы панель'],
  ['snap-guides', 'Привязка к построениям', 'магнит направляющие'],
  ['snap-points', 'Привязка к точкам', 'магнит углы вершины'],
  ['snap-lines', 'Привязка к линиям', 'магнит река дорога'],
  ['snap-borders', 'Привязка к границам', 'магнит область участок край'],
];

/**
 * @typedef {object} Found
 * @property {string} name
 * @property {string} kind what it is: a command, a parameter…
 * @property {string} [words] other words that lead to it
 * @property {string} [key]
 * @property {string} [icon]
 * @property {?string} [blocked]
 * @property {boolean} [isUserText]
 * @property {() => void} run
 */

/* ---------- what can be found ---------- */

function foundCommands() {
  return [...COMMANDS.values()]
    .filter(({id}) => id !== 'search')
    .map((command) => ({
      name: (command.fullName || command.name).replace('…', ''),
      kind: command.isUserText ? 'Сохранённый вид' : groupById(command.group)?.name || 'Команда',
      words: `${command.name} ${command.desc || ''} ${command.words || ''}`,
      isUserText: command.isUserText,
      key: shownKey(command),
      icon: command.icon || command.id,
      blocked: blockOf(command)?.reason,
      run: () => runCommand(command.id),
    }));
}

/** Goes to a field of the page and leaves the focus there, opening the folded block it is in. */
function focusField(id) {
  const field = $(id);
  if (!field) return;
  for (let box = field.closest('details'); box; box = box.parentElement.closest('details'))
    box.open = true;
  const target = field.matches('input, select, button') ? field : field.querySelector('button');
  target.focus();
  target.scrollIntoView({block: 'nearest'});
}

/** Takes the tool of a parameter, unless a tool in hand has the same field, and goes to it. */
function openParameter(toolId, field) {
  const isBrushField = field === 'bSize' || field === 'bStr';
  const isInHand = isBrushField && !!MAIN_ROWS[armedTool()]?.includes(field);
  if (!isInHand) {
    const isBlocked = !!blockOf(COMMANDS.get(toolId));
    runCommand(toolId); // a command that cannot run says why
    if (isBlocked) return;
  }
  // the plan of a selected settlement has the same fields on the tab «Выделение»
  propsTab = $('selectionPane').contains($(field)) ? 'selection' : 'tool';
  openProps();
  focusField(field);
}

const foundParameters = () =>
  PARAMETERS.map(([toolId, field, name, words]) => ({
    name,
    kind: `Параметр: ${COMMANDS.get(toolId).name}`,
    words,
    icon: toolId,
    run: () => openParameter(toolId, field),
  }));

const foundSettings = () =>
  SETTINGS_FOUND.map(([section, field, name, words]) => ({
    name,
    kind: 'Настройка',
    words,
    icon: 'settings',
    run() {
      openSettings(section);
      focusField(field);
    },
  }));

const foundAids = () =>
  AIDS_FOUND.map(([field, name, words]) => ({
    name,
    kind: 'Сетка и привязки',
    words,
    icon: 'gridFormat',
    run: () => openAids(field),
  }));

const foundGuide = () =>
  (GUIDE[lang()] || GUIDE.ru).map(([id, title]) => ({
    name: title,
    kind: 'Гайд',
    icon: 'guide',
    isUserText: true, // the guide has its own texts in both languages
    run: () => openGuide(id),
  }));

/** Selects a thing of the map and brings it into the active view. @param {Ref} ref */
function showOnMap(ref) {
  if (!isHome()) returnToMap();
  runCommand('select');
  const {list, record} = ref;
  const town = list === 'pois' && townMarker(record) ? townAt(record.x, record.y) : null;
  selectRefs([town ? {list: 'towns', record: town} : ref]);
  revealRecords(selectedRefs());
  openProps();
  if (space === 'scene') inspectScene(selectionOutline());
  else frameFeature(selectionOutline());
}

const FOUND_LISTS = {
  pois: 'Объект',
  towns: 'Поселение',
  rivers: 'Река',
  lakes: 'Озеро',
  plots: 'Участок',
  zones: 'Область',
  vegZones: 'Растительность',
  placed: 'Размещённый объект',
};
function foundOnMap() {
  const isMarked = ({name}) => pois.some((object) => townMarker(object) && object.name === name);
  const lists = objectLists();
  const named = Object.entries(FOUND_LISTS).flatMap(([list, kind]) =>
    lists[list]
      .filter((record) => list !== 'towns' || !isMarked(record))
      .map((record) => ({name: record.name, kind, run: () => showOnMap({list, record})})),
  );
  const regions = docs.regions.map((region) => ({
    name: region.name,
    kind: 'Регион',
    run: () => openDoc(region),
  }));
  return [...named, ...regions]
    .filter(({name}) => name)
    .map((item) => ({...item, icon: 'poi', isUserText: true}));
}

/* ---------- matching ---------- */

// «ё» is as good as «е»
/*I18N-SKIP-BEGIN*/
const plain = (text) => text.toLowerCase().replaceAll('ё', 'е');
/*I18N-SKIP-END*/

/** How well an item answers: the start of its name first, then a word of the name, then its other words. */
function rankFound({name, words = '', isUserText}, asked) {
  const shown = plain(isUserText ? name : `${tr(name)} ${name}`);
  const others = plain(`${words} ${tr(words)}`);
  if (!asked.every((word) => shown.includes(word) || others.includes(word))) return -1;
  if (shown.startsWith(asked[0])) return 0;
  if (asked.every((word) => shown.includes(word))) return 1;
  return 2;
}

/** @returns {Found[]} */
function searchEverything(text) {
  const asked = plain(text).split(/\s+/).filter(Boolean);
  if (!asked.length) return foundCommands().filter(({blocked}) => !blocked);
  const all = [
    ...foundParameters(),
    ...foundCommands(),
    ...foundOnMap(),
    ...foundSettings(),
    ...foundAids(),
    ...foundGuide(),
  ];
  return all
    .map((item) => ({item, rank: rankFound(item, asked)}))
    .filter(({rank}) => rank >= 0)
    .sort((a, b) => a.rank - b.rank || !!a.item.blocked - !!b.item.blocked)
    .map(({item}) => item);
}

/* ---------- the list ---------- */

let foundItems = [];
let chosenFound = 0;

function foundRow(item, k) {
  const row = document.createElement('div');
  row.className = 'founditem';
  row.id = `found-${k}`;
  row.setAttribute('role', 'option');
  row.setAttribute('aria-disabled', String(!!item.blocked));
  row.innerHTML = `<span class="cmdicon">${ribbonIcon(item.icon)}</span><span class="foundname"></span><small></small>${item.key ? '<kbd data-noi18n></kbd>' : ''}`;
  const name = row.querySelector('.foundname');
  name.textContent = item.name;
  if (item.isUserText) name.dataset.noi18n = '';
  row.querySelector('small').textContent = item.blocked || item.kind;
  if (item.key) row.querySelector('kbd').textContent = item.key;
  row.onpointerdown = (e) => e.preventDefault(); // the field keeps the focus
  row.onclick = () => runFound(k);
  return row;
}

function markFound(k) {
  chosenFound = foundItems.length ? (k + foundItems.length) % foundItems.length : 0;
  [...$('searchList').children].forEach((row, i) =>
    row.setAttribute('aria-selected', String(i === chosenFound)),
  );
  const row = $('searchList').children[chosenFound];
  row?.scrollIntoView({block: 'nearest'});
  $('searchInput').setAttribute('aria-activedescendant', row?.id || '');
}

function fillFound() {
  foundItems = searchEverything($('searchInput').value).slice(0, MAX_FOUND);
  $('searchList').replaceChildren(...foundItems.map(foundRow));
  $('searchEmpty').hidden = foundItems.length > 0;
  markFound(0);
}

function runFound(k) {
  const item = foundItems[k];
  if (!item) return;
  closePopover();
  item.run();
}

function openSearch() {
  $('searchInput').value = '';
  fillFound();
  const button = $('searchBtn');
  showPopover($('search'), button, {
    focus: $('searchInput'),
    at: button.offsetParent ? null : [window.innerWidth / 2 - 240, 60],
  });
}
$('searchInput').oninput = fillFound;
$('searchInput').onkeydown = (e) => {
  const step = {ArrowDown: 1, ArrowUp: -1}[e.key];
  if (step) markFound(chosenFound + step);
  else if (e.key === 'Enter') runFound(chosenFound);
  else return;
  e.preventDefault();
  e.stopPropagation();
};
