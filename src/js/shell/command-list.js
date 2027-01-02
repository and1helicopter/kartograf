/* ================= The list of commands ================= */
const FIX_TO_MAP = {fixLabel: 'Перейти на 2D-карту', fix: () => switchSpace('map')};
const FIX_TO_3D = {fixLabel: 'Перейти в 3D', fix: () => switchSpace('scene')};
const FIX_TO_WORLD = {fixLabel: 'Вернуться в мир', fix: () => openDoc(docs.world)};
const blockAwayFromHome = () =>
  isHome()
    ? null
    : {reason: 'Работает на 2D- и 3D-карте', fixLabel: 'Вернуться к карте', fix: returnToMap};
/** Commands on objects of the map need some that are selected. @returns {?Block} */
const blockWithoutObjects = () =>
  blockAwayFromHome() ||
  (selectedRefs().length ? null : {reason: 'Выделите объекты на карте или в «Структуре»'});
const PLURAL_TOOLS = ['veg', 'terrace', 'materials'];

function blockOfTool({id, name}) {
  const {worldOnly, tab: kind} = toolById(id);
  if (worldOnly && isRegion())
    return {reason: 'Регион выделяют на карте мира, а открыт другой регион', ...FIX_TO_WORLD};
  if (kind === 'sketch') {
    if (space === 'sketch') return null;
    const fix = () => runCommand('sketch');
    return {reason: `«${name}» — инструмент эскиза`, fixLabel: 'Открыть эскиз', fix};
  }
  const is3D = id === 'select' || isBrushOf3D(id) || isPlacerOf3D(id);
  if (space === 'map' || (is3D && ['scene', 'caves'].includes(space))) return null;
  const isPlural = PLURAL_TOOLS.includes(id);
  const reason = isPlural ? `${name} работают на 2D-карте` : `${name} работает на 2D-карте`;
  return {reason, ...FIX_TO_MAP};
}

/** Takes a tool. In the caves a brush or «Выбор» leads back to the 3D view. */
function armTool(id) {
  if (space === 'caves') switchSpace('scene');
  if (id === 'poi' && tool !== 'poi') setTab(poiKind);
  setTool(id);
}

/** @returns {Command} */
function toolCommand(id, group, extra = {}) {
  const t = toolById(id);
  const command = {
    id,
    group,
    name: toolLabel(t),
    fullName: t.name,
    get desc() {
      return t.desc; // names the key of the brush as it is set now
    },
    keys: t.key ? [t.key] : [],
    spaces: t.tab === 'sketch' ? ['sketch'] : ['map', 'scene', 'caves'],
    isTool: true,
    run: () => armTool(id),
    isOn: () => armedTool() === id,
  };
  Object.assign(command, extra);
  command.block = () => blockOfTool(command);
  return command;
}

const planned = (group, names) =>
  Object.entries(names).map(([id, name]) => ({id, group, name, isPlanned: true}));

/* ---------- the map: twelve groups ---------- */

addCommands([
  toolCommand('select', 'edit', {isLarge: true}),
  toolCommand('erase', 'edit'),
  {
    id: 'marquee',
    group: 'edit',
    name: 'Рамка',
    desc: 'Выделить объекты прямоугольником. Слева направо — только те, что целиком внутри, справа налево — все, которых он коснётся. Shift добавляет, Ctrl добавляет или убирает.',
    keys: ['Shift+V'],
    spaces: ['map', 'scene'],
    keepsPause: true,
    run: () => setFraming(!isRectOn()),
    isOn: () => isRectOn(),
    block: blockAwayFromHome,
  },
  {
    id: 'lasso',
    group: 'edit',
    name: 'Лассо',
    desc: 'Обвести объекты линией от руки. Берёт то, что целиком внутри; с «И задетые» — всё, чего линия коснулась. Shift добавляет, Ctrl добавляет или убирает.',
    words: 'обвести выделить произвольно',
    spaces: ['map', 'scene'],
    keepsPause: true,
    run: () => setFraming(!isLassoOn(), 'lasso'),
    isOn: () => isLassoOn(),
    block: blockAwayFromHome,
  },
  {
    id: 'locking',
    group: 'edit',
    name: 'Блокировка',
    fullName: 'Заблокировать выделенное',
    desc: 'Запретить или снова разрешить правку выделенных объектов или выбранных слоёв. Рельеф под ними менять можно.',
    keys: ['Shift+L'],
    keepsPause: true,
    run() {
      const {refs, layers} = lockableInWork();
      const isLocked = isWorkLocked();
      if (refs.length) setRefsFlag(refs, 'isLocked', !isLocked);
      else setLayersLocked(layers, 'edit', !isLocked);
    },
    isOn: isWorkLocked,
    block() {
      const {refs, layers} = lockableInWork();
      if (refs.length) return lockedByFolder(refs);
      return layers.length
        ? null
        : {reason: 'Выделите объект на карте или слой с объектами в «Структуре»'};
    },
  },
  {
    id: 'grouping',
    group: 'edit',
    name: 'В папку',
    fullName: 'Перенести в папку',
    desc: 'Положить выделенные объекты в папку «Структуры» или в новую. Папку можно скрыть, заблокировать или не выгружать целиком.',
    words: 'группировка группа сгруппировать',
    keepsPause: true,
    run: () => askFolderFor({refs: selectedRefs()}),
    block: () => blockWithoutObjects() || editBlock(),
  },
  {
    id: 'batch',
    group: 'edit',
    name: 'Общие свойства',
    fullName: 'Свойства нескольких объектов',
    desc: 'Тип, размеры, цвет, названия по шаблону, владелец и назначение у всех выделенных объектов одним шагом. Заблокированные пропускаются.',
    words: 'пакетная обработка групповая правка',
    keepsPause: true,
    run() {
      propsTab = 'selection';
      openProps();
      renderToolBody();
    },
    block: () =>
      blockWithoutObjects() ||
      (selectedRefs().length > 1 ? null : {reason: 'Выделите несколько объектов на карте'}),
  },
  {
    id: 'pickSets',
    group: 'edit',
    name: 'Сохранённые выделения',
    desc: 'Сохранить выделенные объекты под названием, выделить их снова, объединить, пересечь или вычесть два выделения.',
    words: 'наборы группы выборка объединение вычитание',
    keepsPause: true,
    run: openPickSets,
    isOn: () => arePickSetsShown(),
    block: blockAwayFromHome,
  },
  ...planned('edit', {
    macro: 'Запись действий',
  }),
  {
    id: 'versions',
    group: 'edit',
    name: 'История и версии',
    desc: 'Список шагов: вернуться к любому, продолжить другой веткой, исключить один шаг, сравнить и объединить ветки.',
    keepsPause: true,
    run: openHistory,
    isOn: () => isHistoryShown(),
  },

  {
    id: 'height',
    group: 'relief',
    name: 'Высота',
    icon: 'raise',
    desc: 'Меняет высоту земли: задать, поднять, опустить или выровнять, обычной кистью, вершиной или скалой.',
    words: 'рельеф гора холм равнина задать поднять опустить выровнять местность',
    isLarge: true,
    run: () => armTool(heightToolHere()),
    isOn: () => HEIGHT_TOOLS.includes(armedTool()),
    block: () => blockOfTool(toolById(heightToolHere())),
  },
  ...['terrain', 'flatten', 'peak', 'rock'].map((id) =>
    toolCommand(id, 'relief', {isInside: 'height'}),
  ),
  toolCommand('raise', 'relief', {
    name: 'Поднять',
    isInside: 'height',
    run: () => takeDirection(false),
    isOn: () => armedTool() === 'raise' && !brush.isLowering,
  }),
  {
    id: 'lower',
    group: 'relief',
    name: 'Опустить',
    icon: 'raise',
    desc: 'Опускает землю под кистью, пока держите кнопку.',
    words: 'понизить срезать яма',
    isInside: 'height',
    run: () => takeDirection(true),
    isOn: () => armedTool() === 'raise' && brush.isLowering,
    block: () => blockOfTool(toolById('raise')),
  },
  ...['smooth', 'ridge', 'terrace', 'erode', 'rough'].map((id) => toolCommand(id, 'relief')),
  toolCommand('cliff', 'relief', {words: 'обрыв уступ пологий склон откос'}),
  toolCommand('canyon', 'relief', {words: 'каньон ущелье речная долина'}),
  toolCommand('crest', 'relief', {words: 'гребень горы цепь точки профиль влияние операция'}),
  {
    id: 'terrainLayers',
    group: 'relief',
    name: 'Слои рельефа',
    words: 'высоты биомы маска непрозрачность основа',
    desc: 'Слои высот и биомов над основой: режим, непрозрачность, порядок и маски.',
    keepsPause: true,
    run: () => openStructure('terrainPane'),
    isOn: () => isStructureShown('terrainPane'),
  },
  {
    id: 'terrainOps',
    group: 'relief',
    name: 'Слой операций',
    words: 'модификатор сглаживание террасы эрозия неразрушающий набор операций',
    desc: 'Добавляет слой, который меняет рельеф под ним и ничего не стирает: сглаживание, террасы, эрозия.',
    run() {
      openStructure('terrainPane');
      addShownOpsLayer();
    },
  },
  {
    id: 'recalcOps',
    group: 'relief',
    name: 'Пересчитать операции',
    words: 'модификатор слои рельефа маска обновить устарело',
    desc: 'Считает заново устаревшие операции слоёв и маски, которые следят за картой.',
    run: askRecalc,
    block() {
      if (recalc.job) return {reason: 'Операции уже пересчитываются'};
      return needsRecalc() ? null : {reason: 'Все операции уже рассчитаны'};
    },
  },
  toolCommand('mask', 'relief', {words: 'слой рельефа область обвести залить'}),
  ...planned('relief', {
    stamp: 'Штамп',
    clone: 'Клон',
    profileTool: 'Профиль',
    reliefMaker: 'Генерация рельефа',
  }),

  toolCommand('river', 'water', {
    isLarge: true,
    words: 'река ручей канал русло исток устье приток',
  }),
  ...['lake', 'runoff', 'falls'].map((id) => toolCommand(id, 'water')),
  ...planned('water', {
    sea: 'Море',
    spring: 'Источник',
    swamp: 'Болото',
    shore: 'Берег',
    reservoir: 'Водохранилище',
  }),

  toolCommand('biome', 'nature', {isLarge: true}),
  ...['veg', 'materials'].map((id) => toolCommand(id, 'nature')),
  ...planned('nature', {
    stones: 'Камни',
    climate: 'Климат',
    wind: 'Ветер',
    snow: 'Снег и лёд',
    resources: 'Ресурсы',
  }),

  {
    id: 'caves',
    group: 'caves',
    isLarge: true,
    name: 'Пещеры и туннели',
    desc: 'Щелчок по рельефу ставит точку пещеры, следующие точки соединяются туннелем.',
    keys: ['5'],
    run: () => switchSpace('caves'),
    isOn: () => space === 'caves',
  },
  ...planned('caves', {
    volumeBrush: 'Объёмная кисть',
    groundWater: 'Подземные воды',
    caveRock: 'Порода',
    formations: 'Образования',
  }),

  toolCommand('poi', 'objects', {isLarge: true}),
  {
    id: 'placement',
    group: 'objects',
    name: 'Зоны расстановки',
    desc: 'Роща, россыпь камней или экземпляры серии внутри контура: состав, густота, правила и правка отдельных деревьев.',
    words: 'роща лес камни рассадка посадить поляна',
    run: () => openPlacement(),
  },
  {
    id: 'linked',
    group: 'objects',
    name: 'Связанные',
    fullName: 'Связанные экземпляры',
    desc: 'Показать все экземпляры серии выделенного объекта: список, переход, выделение всей серии.',
    words: 'серия экземпляры копии компонент',
    keepsPause: true,
    run: openLinked,
    block: blockOfLinked,
  },
  {
    id: 'library',
    group: 'objects',
    name: 'Библиотека ресурсов',
    desc: 'Объекты, стили, палитры, наборы кисти и высот, рощи и рецепты этого браузера. Взятое копируется в проект.',
    words: 'ресурсы компоненты избранное импорт экспорт метки папки',
    keepsPause: true,
    run: () => openLibrary('component'),
  },
  {
    id: 'cutaway',
    group: 'objects',
    name: 'Срез',
    fullName: 'Срез одного объекта другим',
    desc: 'Вычесть из объекта другой, оставить их общую часть или отрезать по плоскости. Вырез следует за обоими объектами, пока его не зафиксировать.',
    words: 'вырез вычитание пересечение булева отверстие проём',
    keepsPause: true,
    run: openCuts,
    block: blockOfCuts,
  },
  {
    id: 'overlaps',
    group: 'objects',
    name: 'Пересечения',
    fullName: 'Проверить пересечения объектов',
    desc: 'Список мест, где объекты мешают друг другу, дороге, воде или висят над землёй, с исправлениями.',
    words: 'коллизии столкновения зазор проверка',
    keepsPause: true,
    run: openOverlaps,
    isOn: () => isCheckShown() && checkView.type === ALL_TROUBLES,
    block: blockAwayFromHome,
  },

  toolCommand('town', 'towns', {isLarge: true}),
  toolCommand('plot', 'towns'),
  {
    id: 'proposals',
    group: 'towns',
    name: 'Предложения',
    desc: 'Места для построек, которые разметил генератор: добавьте нужные на карту.',
    run: openProposals,
    isOn: () => !$('propCard').hidden,
    block() {
      if (!proposals.length) return {reason: 'Предложений генератора на этой карте нет'};
      return space === 'map' ? null : {reason: 'Предложения видны на 2D-карте', ...FIX_TO_MAP};
    },
  },
  ...planned('towns', {
    district: 'Район',
  }),
  {
    id: 'quarter',
    group: 'towns',
    name: 'Квартал',
    desc: 'Обвести участок городского квартала инструментом «Участок». Застроит его «Поселение» щелчком внутри.',
    words: 'застройка участок',
    run: () => armPlot('district'),
    block: () => blockOfTool(toolById('plot')),
  },
  {
    id: 'streets',
    group: 'towns',
    name: 'Улицы',
    desc: 'Провести улицу инструментом «Дорога»: брусчатка, две полосы.',
    words: 'дорога мостовая',
    run: () => armRoad({...ROAD_PRESETS.street.values, roadWay: 'hand'}),
    block: () => blockOfTool(toolById('road')),
  },
  {
    id: 'squares',
    group: 'towns',
    name: 'Площади',
    desc: 'Обвести площадь или рынок инструментом «Участок».',
    words: 'рынок участок',
    run: () => armPlot('square'),
    block: () => blockOfTool(toolById('plot')),
  },
  {
    id: 'walls',
    group: 'towns',
    name: 'Укрепления',
    desc: 'Поставить секции стены вдоль выделенной линии или контура. Дальше это обычный массив объектов: шаг и вид меняются в «Свойствах».',
    words: 'стена крепость ограда массив',
    keepsPause: true,
    run: buildWallsAlong,
    block: blockOfWalls,
  },
  {
    id: 'greenery',
    group: 'towns',
    name: 'Озеленение',
    desc: 'Посадить рощу или сад: зона растительности с правилами расстановки.',
    words: 'сад парк роща деревья',
    run: () => openPlacement(),
  },

  toolCommand('road', 'roads', {isLarge: true}),
  ...planned('roads', {
    railway: 'Железная дорога',
    levelCrossing: 'Переезд',
  }),
  {
    id: 'route',
    group: 'roads',
    name: 'Маршрут',
    fullName: 'Дорога по рельефу',
    desc: 'Поставьте начало и конец: дорога сама найдёт путь с заданным уклоном и обойдёт воду.',
    words: 'уклон серпантин автоматически путь',
    run: () => armRoad({roadWay: 'route'}),
    isOn: () => armedTool() === 'road' && brush.roadWay === 'route',
    block: () => blockOfTool(toolById('road')),
  },
  ...[
    {
      ...{id: 'roadProfile', name: 'Профиль', key: 'roadProfileBox'},
      desc: 'Насыпь, выемка или выравнивание вдоль выделенной дороги: сначала показ, земля меняется по кнопке.',
      words: 'уклон насыпь выемка полотно',
    },
    {
      ...{id: 'bridge', name: 'Мост', key: 'roadCrossing'},
      desc: 'Сравнить мост, объезд и тоннель на трудном участке выделенной дороги и выбрать.',
      words: 'река ущелье переправа',
    },
    {
      ...{id: 'roadTunnel', name: 'Транспортный тоннель', key: 'roadCrossing'},
      desc: 'Провести выделенную дорогу сквозь гору. Маршрут тоннеля появится в пещерах.',
      words: 'тоннель гора туннель',
    },
    {
      ...{id: 'crossing', name: 'Перекрёсток', key: 'roadMeetings'},
      desc: 'Решить, как выделенная дорога пересекает другие: на одном уровне или мостом.',
      words: 'развязка эстакада пересечение дорог',
    },
  ].map(({key, ...command}) => ({
    ...command,
    group: 'roads',
    keepsPause: true,
    run: () => openRoadSection(key),
    block: blockOfRoad,
  })),

  toolCommand('region', 'areas', {isLarge: true}),
  toolCommand('zone', 'areas', {words: 'зона пояс климат'}),
  {
    id: 'places',
    group: 'areas',
    name: 'Мир и регионы',
    words: 'области дерево структура',
    desc: 'Дерево мира, регионов и областей: выбрать, перейти к месту, открыть карту региона.',
    run: () => openStructure('places'),
    isOn: () => isStructureShown('places'),
  },
  {
    id: 'hierarchy',
    group: 'areas',
    name: 'Иерархия',
    words: 'области регионы дерево таблица',
    desc: 'То же дерево областей в большом окне: виды, вложенность, размеры и точность карт.',
    keepsPause: true,
    run: openAreaManager,
    isOn: () => isManagerOpen(),
  },
  {
    id: 'areasPanel',
    group: 'areas',
    name: 'Области отдельной панелью',
    words: 'открепить дерево регионы',
    desc: 'Дерево областей рядом со слоями и объектами.',
    keepsPause: true,
    run: () => (isPanelShown('areas') ? closePanel('areas') : detachAreas()),
    isOn: () => isPanelShown('areas'),
  },
  {
    id: 'surroundings',
    group: 'areas',
    name: 'Окружение региона',
    words: 'мир вокруг граница',
    desc: 'Показать вокруг открытого региона карту мира, бледную и только для просмотра.',
    keepsPause: true,
    run: toggleSurroundings,
    isOn: () => isAroundInSight(),
    block: () => (isRegion() ? null : {reason: 'Окружение есть у региона, а открыт мир'}),
  },
  {
    id: 'placeBack',
    group: 'areas',
    name: 'Назад к прежней карте',
    words: 'регион мир вернуться',
    desc: 'Открыть карту, которая была открыта до этой, с её камерой, инструментом и выделением.',
    run: goBackToMap,
    block: () => (previousMap() ? null : {reason: 'Другую карту ещё не открывали'}),
  },
  {
    id: 'outlines',
    group: 'areas',
    name: 'Контуры',
    fullName: 'Операции над контурами',
    words: 'объединить вычесть пересечь разделить отверстие точки граница',
    desc: 'Объединить, вычесть, пересечь или разделить выбранные области, вырезать отверстие, править точки и границы.',
    run: () => openAreaSection('contours'),
    block: () =>
      isHome() && selectedRefs().some(({list}) => list === 'zones')
        ? null
        : {
            reason: 'Сначала выберите область на карте или в «Областях»',
            fixLabel: 'Открыть «Области»',
            fix: () => openStructure('places'),
          },
  },
]);

/* ---------- the map: showing, instruments, generation ---------- */

const viewMode = (id, mode, name, desc) => ({
  id,
  group: 'display',
  name,
  desc,
  run() {
    if (space !== 'map') switchSpace('map');
    setView(mode);
  },
  isOn: () => isHome() && isFlatShown() && mode2d === mode,
});

addCommands([
  {
    id: 'layers',
    group: 'display',
    isLarge: true,
    name: 'Слои',
    desc: 'Что показано на карте: объекты, реки, названия, горизонтали, сетка.',
    run: () => openStructure('mapOpts'),
    isOn: () => isStructureShown('mapOpts'),
  },
  {
    id: 'objectTree',
    group: 'display',
    name: 'Объекты',
    fullName: 'Список объектов',
    desc: 'Все объекты открытой карты по видам: найти, выделить, перейти, удалить.',
    keepsPause: true,
    run: () => openStructure('objects'),
    isOn: () => isStructureShown('objects'),
  },
  {
    id: 'isolate',
    group: 'display',
    name: 'Только это',
    fullName: 'Показать только этот слой',
    desc: 'Оставить в активном виде слои выделенного, а остальные скрыть на время. Ещё раз — вернуть всё как было.',
    keys: ['Shift+I'],
    spaces: ['map', 'scene'],
    keepsPause: true,
    run: isolateInWork,
    isOn: () => isHome() && isIsolated(layerView()),
    block: blockAwayFromHome,
  },
  {
    id: 'hideSelected',
    group: 'display',
    name: 'Скрыть',
    fullName: 'Скрыть выделенное',
    desc: 'Скрыть выделенные объекты в активном виде или снова показать. На карте и в игре они остаются.',
    keepsPause: true,
    run() {
      const refs = selectedRefs();
      setRecordsShown(refs, !areRefsShown(refs));
    },
    isOn: () => isHome() && selectedRefs().length > 0 && !areRefsShown(selectedRefs()),
    block: blockWithoutObjects,
  },
  {
    id: 'showAll',
    group: 'display',
    name: 'Показать всё',
    fullName: 'Показать всё скрытое',
    desc: 'Вернуть все скрытые слои, папки и объекты активного вида.',
    keys: ['Shift+H'],
    spaces: ['map', 'scene'],
    keepsPause: true,
    run: () => showAllLayers(layerView()),
    block: () =>
      blockAwayFromHome() ||
      (countHidden(layerView()) || isIsolated(layerView())
        ? null
        : {reason: 'В этом виде ничего не скрыто'}),
  },
  viewMode('viewMap', 'map', 'Обычный', 'Обычный вид: цвета местности с тенями рельефа.'),
  viewMode(
    'viewRelief',
    'relief',
    'Тени рельефа',
    'Только форма земли: тени и склоны без цвета биомов.',
  ),
  viewMode('viewHeight', 'height', 'Высоты', 'Окраска по высоте со шкалой.'),
  viewMode('viewBiome', 'biome', 'Биомы', 'Только природные зоны: где какой биом.'),
  {
    id: 'mapStyle',
    group: 'display',
    isLarge: true,
    name: 'Стиль мира',
    desc: 'Как выглядят 3D-мир и карта: природа, постройки, вода, свет. Карточку можно примерить до применения.',
    words: 'стиль карты реализм рисованный пиксель аниме low-poly сочетание закрепить',
    keepsPause: true,
    run: () => openAppearance('style'),
  },
  {
    id: 'appearance',
    group: 'display',
    isLarge: true,
    name: 'Оформление',
    desc: 'Цвета, линии, названия и знаки: всего мира, области, биома, маски или выделенных объектов.',
    words: 'свойства инспектор палитра цвет шрифт граница вода почва небо свет наследование',
    keepsPause: true,
    run: () => openAppearance('values'),
  },
  {
    id: 'lookRules',
    group: 'display',
    name: 'Правила оформления',
    desc: 'Свои цвета и линии для места, биома, типа объектов или по условию: высота, уклон, влажность.',
    words: 'локальные условия правило область биом',
    keepsPause: true,
    run: () => openAppearance('rules'),
  },
  {
    id: 'styleBrush',
    group: 'display',
    name: 'Кисть стиля',
    desc: 'Красит местность в 2D и 3D по маске, не меняя биомы и рельеф.',
    words: 'покрасить раскрасить цвет почвы маска',
    run() {
      openLookParts.add('brush');
      paintWithStyle();
      openAppearance('values');
    },
    block: () => editBlock(),
  },
  {
    id: 'gameView',
    group: 'display',
    name: 'Игровой вид',
    desc: 'Убрать из 3D названия, сетку и пометки редактора. Повторное нажатие вернёт их.',
    words: 'скрыть значки подписи чистый вид',
    keepsPause: true,
    run: toggleGameView,
    isOn: () => !!gameViewHid,
    block: () => (isSceneShown() ? null : {reason: 'Игровой вид есть у 3D', ...FIX_TO_3D}),
  },
  {
    id: 'reference',
    group: 'display',
    name: 'Подложка',
    desc: 'Картинка, из которой сделана карта, поверх рельефа.',
    run() {
      refOn = !refOn;
      needsDraw = true;
    },
    isOn: () => refOn && hasReference(),
    block() {
      if (!hasReference()) return {reason: 'Подложка есть у карт, созданных из картинки'};
      return isHome() && isFlatShown()
        ? null
        : {reason: 'Подложка видна на 2D-карте', ...FIX_TO_MAP};
    },
  },
  {
    id: 'look3d',
    group: 'display',
    name: 'Покраска 3D',
    desc: 'Природные текстуры или цвета обычной карты; подробный участок большой карты.',
    run() {
      openStructure('mapOpts');
      $('v3Look').focus();
    },
    block: () =>
      isHome() && isSceneShown() ? null : {reason: 'Покраска меняет 3D-вид', ...FIX_TO_3D},
  },
  {
    id: 'guides',
    group: 'display',
    name: 'Направляющие',
    words: 'построения линии показать скрыть',
    desc: 'Показать или скрыть построения. Чертить их — «Инструменты» → «Построения».',
    spaces: ['map', 'scene'],
    keepsPause: true,
    run: toggleGuides,
    isOn: () => isLayerShown('guidesOn', layerView()),
    block: blockAwayFromHome,
  },

  {
    id: 'walk',
    group: 'instruments',
    isLarge: true,
    name: 'Спуститься на карту',
    desc: 'Пройти по карте пешком или пролететь над ней, в настоящих метрах.',
    run: askForWalk,
    isOn: () => WALK.isAiming,
    block: () =>
      view === '3d' ? null : {reason: 'Спуститься на карту можно из 3D-вида', ...FIX_TO_3D},
  },
  {
    id: 'topView',
    group: 'instruments',
    name: 'Вид сверху',
    desc: 'Камера 3D смотрит прямо вниз.',
    keepsPause: true,
    run: () => resetOrbit(true),
    block: () =>
      view === '3d' ? blockOfWalk() : {reason: 'Вид сверху есть у 3D-вида', ...FIX_TO_3D},
  },
  {
    id: 'wholeMap',
    group: 'instruments',
    name: 'Вся карта',
    desc: 'Вернуть вид, в котором карта видна целиком.',
    keepsPause: true,
    run: showWholeMap,
    block: () => blockOfWalk(),
  },
  {
    id: 'gridFormat',
    group: 'instruments',
    name: 'Настройка сетки',
    words: 'панель шаг начало координат подписи',
    desc: 'Шаг, начало координат и подписи координатной сетки — на панели «Сетка и привязки».',
    run: () => openAids(),
  },
  {
    id: 'snapping',
    group: 'instruments',
    name: 'Привязки',
    words: 'привязка прилипание магнит сетка точки линии границы snap',
    desc: 'Новые точки встают точно на сетку, точки, линии и границы рядом с указателем. К чему привязывать — на панели «Сетка и привязки».',
    keys: ['Shift+S'],
    spaces: ['map', 'scene'],
    run: toggleSnapping,
    isOn: () => snapping.isOn,
    block: blockAwayFromHome,
  },
  {
    id: 'mapCheck',
    group: 'instruments',
    name: 'Проверка мира',
    desc: 'Всё, что может помешать в игре: пересечения, затопленные дома, граница территории. Список откроется рядом с 3D.',
    run: () => openWorldCheck(),
    isOn: () => isCheckShown() && checkView.type !== ALL_TROUBLES,
  },
  toolCommand('drafting', 'instruments', {
    words:
      'направляющие линия параллель перпендикуляр окружность дуга контур уровень плоскость чертить',
  }),
  ...planned('instruments', {measure: 'Измерения'}),

  {
    id: 'newWorld',
    group: 'generate',
    isLarge: true,
    name: 'Новая карта',
    desc: 'Создать мир: заготовка, эскиз, готовый пример или картинка.',
    run: () => openNewWorld(),
  },
  {
    id: 'backToSketch',
    group: 'generate',
    name: 'Вернуться к эскизу',
    desc: 'Открыть эскиз этой карты на шаге «Точки»: так его читает генератор.',
    run: openSketchPoints,
    block: () => (sketch ? null : {reason: 'У этой карты ещё нет эскиза'}),
  },
]);

/* ---------- sketch and diagram ---------- */

addCommands([
  toolCommand('sk_land', 'skLand', {isLarge: true}),
  toolCommand('sk_sea', 'skLand'),
  toolCommand('sk_rect', 'skLand', {words: 'фигура квадрат суша вода'}),
  toolCommand('sk_ellipse', 'skLand', {words: 'фигура круг овал остров озеро'}),
  toolCommand('sk_ridge', 'skForms', {isLarge: true}),
  toolCommand('sk_valley', 'skForms'),
  toolCommand('sk_gorge', 'skForms'),
  toolCommand('sk_river', 'skLines', {isLarge: true}),
  toolCommand('sk_road', 'skLines'),
  toolCommand('sk_curve', 'skLines', {words: 'плавная линия точки безье контур'}),
  toolCommand('sk_mark', 'skMarks', {isLarge: true}),
  toolCommand('sk_note', 'skMarks', {words: 'комментарий текст пометка'}),
  toolCommand('sk_select', 'skMarks', {words: 'выделить рамка узлы точки двигать разрезать'}),
  toolCommand('sk_erase', 'skMarks'),
  toolCommand('sk_rub', 'skMarks', {words: 'ластик частичный резинка'}),
  toolCommand('sk_smooth', 'skMarks', {words: 'плавно выровнять'}),
  toolCommand('sk_pick', 'skMarks', {words: 'образец взять настройки'}),
  toolCommand('hand', 'skMarks'),
  ...Object.entries(markTypes).map(([type, name], i) => ({
    id: `mark_${type}`,
    group: 'signs',
    isLarge: i === 0,
    name,
    desc: 'Выберите знак и щёлкните на карте. Готовые знаки можно перетаскивать.',
    spaces: ['atlas'],
    run: () => takeMark(type),
    isOn: () => space === 'atlas' && markType === type,
    block: () =>
      space === 'atlas'
        ? null
        : {
            reason: `Знак «${name}» ставят на схеме`,
            fixLabel: 'Открыть схему',
            fix: () => switchSpace('atlas'),
          },
  })),
  {
    id: 'paperLayers',
    group: 'paper',
    isLarge: true,
    name: 'Слои схемы',
    words: 'знаки подписи маршруты орнамент состав',
    desc: 'Что входит в схему: знаки по видам, подписи, маршруты, орнамент и названия с карты.',
    run: () => openStructure('mapOpts'),
    isOn: () => isStructureShown('mapOpts'),
  },
  {
    id: 'paperPng',
    group: 'paper',
    name: 'Скачать схему (PNG)',
    desc: 'Сохранить лист схемы картинкой.',
    run: () => openImageDialog('atlas'),
  },
]);

/* ---------- header and menus ---------- */

const settingsCommand = (id, section, name, desc) => ({
  id,
  name,
  desc,
  run: () => openSettings(section),
});

addCommands([
  {
    id: 'listsTogether', // the button beside the tabs is its place: it needs none in a strip
    icon: 'layers',
    name: 'Слои и объекты вместе',
    words: 'оба списка структура',
    desc: 'Оба списка панели «Структура» друг под другом.',
    keepsPause: true,
    run: toggleListsInSight,
    isOn: () => areListsInSight(),
  },
  {
    id: 'openFile',
    name: 'Открыть…',
    desc: 'Открыть проект Картографа (файл .kartograf.json или архив экспорта) или город из Magna Urbis.',
    run: () => openProjectFile(),
  },
  {
    id: 'save',
    name: 'Сохранить проект',
    desc: 'Записать проект туда же, куда он сохранён; в первый раз — выбрать место.',
    keys: ['Ctrl+S'],
    keepsPause: true,
    run: () => saveProject(),
  },
  {
    id: 'saveAs',
    name: 'Сохранить как…',
    desc: 'Сохранить проект в другое место и дальше работать с ним.',
    keys: ['Ctrl+Shift+S'],
    keepsPause: true,
    run: () => saveProject('as'),
  },
  {
    id: 'saveCopy',
    name: 'Сохранить копию…',
    desc: 'Записать копию отдельно; место проекта не изменится.',
    keepsPause: true,
    run: () => saveProject('copy'),
  },
  {
    id: 'startPage',
    name: 'Стартовая страница',
    desc: 'Последний проект, недавние, новый мир и открытие файла. Открытая карта остаётся как есть.',
    run: showStartPage,
  },
  {
    id: 'recent',
    name: 'Недавние…',
    desc: 'Проекты, которые вы недавно сохраняли или открывали.',
    run: () => openProjects('recent'),
  },
  {
    id: 'projectLibrary',
    name: 'Библиотека проектов…',
    desc: 'Проекты, сохранённые в этом браузере.',
    run: () => openProjects('library'),
  },
  {
    id: 'closeProject',
    name: 'Закрыть проект',
    desc: 'Закрыть карту и вернуться на стартовую страницу.',
    run: closeProject,
  },
  {
    id: 'snapshot',
    name: 'Создать снимок версии…',
    desc: 'Весь проект под своим именем: с ним можно сравнить карту, открыть его копией или вернуться к нему.',
    run: askVersion,
  },
  {
    id: 'keptMaps',
    name: 'Восстановление…',
    desc: 'Копии, которые Картограф делает сам: заменённые карты, копии по времени и после ошибок.',
    run: () => openProjects('recovery'),
  },
  {
    id: 'mapPicture',
    name: 'Сохранить изображение…',
    words: 'картинка изображение снимок скачать png',
    desc: 'Картинка PNG карты, её части, 3D-вида, плана поселения, эскиза или схемы.',
    run: () => openImageDialog(),
  },
  {id: 'export', name: 'Экспорт…', desc: 'Собрать архив для игрового движка.', run: openExport},
  {
    id: 'project',
    name: 'Параметры проекта…',
    desc: 'Название, размер, климат и сетка карты.',
    run: openProjectDialog,
  },
  {
    id: 'toWorld',
    name: 'Вернуться в мир',
    run: () => openDoc(docs.world),
    block: () => (isRegion() ? null : {reason: 'Мир уже открыт'}),
  },
  settingsCommand('setGeneral', 'setLook', 'Общие', 'Язык, светлый и тёмный вид, оформление.'),
  settingsCommand('setInterface', 'setFrame', 'Интерфейс', 'Плотность, значки, шрифты, раскладки.'),
  settingsCommand(
    'setControls',
    'setMouse',
    'Управление',
    'Мышь: чем двигать камеру, колёсико, кисть наоборот.',
  ),
  settingsCommand(
    'setWalking',
    'setWalk',
    'Настройки прогулки',
    'Скорость, высота глаз, препятствия, подъёмы и показатели прогулки.',
  ),
  settingsCommand('setShortcuts', 'setKeys', 'Сочетания клавиш', 'Назначить клавиши командам.'),
  settingsCommand(
    'set3d',
    'setGrid',
    '3D и сетка',
    'Вертикальный масштаб 3D и ссылка на настройку сетки.',
  ),
  settingsCommand(
    'setSaving',
    'setSaving',
    'Сохранение и история',
    'Что открывать при запуске, сколько шагов и копий хранить.',
  ),
  {
    id: 'arrange',
    name: 'Настроить расположение',
    desc: 'Перенести полосы инструментов к другому краю или в плавающее окно.',
    run: startArranging,
  },
  {
    id: 'toolGuide',
    name: 'По текущему инструменту',
    desc: 'Раздел гайда об инструменте в руке или об открытом режиме.',
    keys: ['F1'],
    keepsPause: true,
    run: () => openGuide(guideSection()),
  },
  {
    id: 'guideGroup',
    icon: 'guides',
    name: 'Новая группа построений',
    words: 'построения папка собрать объединить',
    desc: 'Собрать построения под одним именем, чтобы вместе скрывать и блокировать. Список — на панели «Сетка и привязки».',
    run() {
      openAids('guideGroupNew');
      askNewGuideGroup();
    },
    block: () => blockAwayFromHome() || editBlock(),
  },
  {id: 'guide', name: 'Гайд', keepsPause: true, run: () => openGuide()},
  {id: 'guideKeysPage', name: 'Горячие клавиши', keepsPause: true, run: () => openGuide('keys')},
  {
    id: 'search',
    name: 'Поиск',
    desc: 'Найти команду, настройку, объект или раздел гайда.',
    keys: ['Ctrl+K', '/'],
    keepsPause: true,
    run: openSearch,
  },
]);

const spaceCommand = (id, target, name, key, desc) => ({
  id,
  name,
  desc,
  keys: [key],
  run: () => switchSpace(target),
  isOn: () => space === target,
});

/** One view alone. In «Рядом» the other one closes and keeps its state. */
const aloneCommand = (id, target, name, key, desc) => ({
  ...spaceCommand(id, target, name, key, desc),
  run: () => showAlone(target),
  isOn: () => space === target && !isPair,
});

const PAIR_BLOCK = {reason: 'Нужны два вида сразу', fixLabel: 'Открыть рядом', fix: showPair};
const blockWithoutPair = () => (isPairShown() ? null : PAIR_BLOCK);

/** An arrangement of the two views; it opens the second one when it is needed. */
const paneCommand = (id, name, desc, run, isOn) => ({id, name, desc, keepsPause: true, run, isOn});

addCommands([
  aloneCommand('view2d', 'map', '2D-карта', '1', 'Карта сверху.'),
  aloneCommand('view3d', 'scene', '3D-карта', '2', 'Объёмная карта.'),
  {
    ...spaceCommand(
      'sketch',
      'sketch',
      'Эскиз',
      '3',
      'Рисунок открытой карты от руки: мира или региона. По нему считают предложения.',
    ),
    group: 'generate',
  },
  spaceCommand('atlas', 'atlas', 'Схема', '4', 'Лист со знаками и подписями поверх карты.'),
  {
    id: 'pairView',
    group: 'display',
    name: 'Рядом',
    desc: '2D- и 3D-карта сразу. У каждого вида своя камера, свой инструмент и своё выделение.',
    keys: ['6'],
    run: showPair,
    isOn: isPairShown,
  },
  paneCommand(
    'splitColumns',
    'Виды колонками',
    'Два вида слева и справа.',
    () => splitViews('columns'),
    () => hasColumns(),
  ),
  paneCommand(
    'splitRows',
    'Виды строками',
    'Два вида один под другим.',
    () => splitViews('rows'),
    () => shownArrangement() === 'rows',
  ),
  paneCommand(
    'floatView',
    'Плавающий вид',
    'Активный вид становится окном поверх другого.',
    () => floatView(isHome() ? space : homeSpace),
    () => shownArrangement() === 'float',
  ),
  paneCommand(
    'detachView',
    'Вид в отдельном окне',
    'Активный вид переходит в своё окно браузера: его можно перенести на другой монитор.',
    () => (awayView ? returnView() : detachView(isHome() ? space : homeSpace)),
    () => !!awayView,
  ),
  paneCommand('swapViews', 'Поменять виды местами', 'Первый вид становится вторым.', swapViews),
  {
    id: 'aloneView',
    name: 'Только активный вид',
    desc: 'Закрыть второй вид. Его инструмент и камера сохранятся.',
    keepsPause: true,
    run: () => showAlone(space),
    block: blockWithoutPair,
  },
  {
    id: 'otherView',
    name: 'Перейти в другой вид',
    desc: 'Сделать активным второй из двух открытых видов.',
    keepsPause: true,
    run() {
      activateView(otherView(space));
      focusMap();
    },
    block: blockWithoutPair,
  },
  {
    id: 'crossEdit',
    name: 'Сквозное редактирование',
    desc: 'Инструмент неактивного вида работает с первого нажатия. Без этого первое нажатие только переключает вид.',
    keepsPause: true,
    run: () => setPaneOptions({isCrossEdit: !paneOptions.isCrossEdit}),
    isOn: () => paneOptions.isCrossEdit,
  },
  {
    id: 'linkViews',
    name: 'Связать камеры',
    desc: 'Оба вида смотрят на одно место. Первым ведёт активный вид.',
    keepsPause: true,
    run: () => setLinked(!isLinked),
    isOn: () => isLinked,
    block: blockWithoutPair,
  },
  {
    id: 'lockView',
    name: 'Только просмотр',
    desc: 'Из активного вида карту нельзя изменить; камера и выделение работают.',
    keepsPause: true,
    run: () => setLocked(space, !lockedViews.has(space)),
    isOn: () => lockedViews.has(space),
    block: blockAwayFromHome,
  },
  {
    id: 'undo',
    name: 'Отменить',
    keys: ['Ctrl+Z'],
    keepsPause: true,
    run: undo,
    block: () => ($('undoBtn').disabled ? {reason: 'Отменять пока нечего'} : null),
  },
  {
    id: 'redo',
    name: 'Повторить',
    keys: ['Ctrl+Shift+Z', 'Ctrl+Y'],
    keepsPause: true,
    run: redo,
    block: () => ($('redoBtn').disabled ? {reason: 'Повторять пока нечего'} : null),
  },
  {
    id: 'mapGrid',
    name: 'Координатная сетка',
    desc: 'Показать или скрыть оси и линии координат.',
    keys: ['Shift+G'],
    spaces: ['map', 'scene', 'caves'],
    keepsPause: true,
    run: toggleMapGrid,
    isOn: () => isLayerShown('gridOn', layerView()),
  },
  ...[
    ['zoomIn', 'Приблизить', '+', () => zoomView(1.25)],
    ['zoomOut', 'Отдалить', '-', () => zoomView(0.8)],
    ['zoomFit', 'Вписать карту', '0', showWholeMap],
  ].map(([id, name, key, run]) => ({
    id,
    name,
    keys: [key],
    keepsPause: true,
    run,
    block: () => blockOfWalk(),
  })),
  ...[
    ['brushSmaller', 'Кисть меньше', '[', -4],
    ['brushBigger', 'Кисть больше', ']', 4],
  ].map(([id, name, key, step]) => ({
    id,
    name,
    keys: [key],
    spaces: ['map', 'scene'],
    keepsPause: true,
    run() {
      brush.size = clamp(brush.size + step, 2, 220);
      renderToolBody();
      needsDraw = true;
    },
  })),
]);

addCommands([
  {
    id: 'tasks',
    name: 'Задачи',
    desc: 'Долгие задачи: ход, остановка и что они занимают.',
    keepsPause: true,
    run: openTasks,
    block: () => (runningTasks.length ? null : {reason: 'Сейчас ничего не выполняется'}),
  },
]);

/* ---------- the project: what the next parts of saving bring ---------- */

const waiting = (id, name, plan) => ({id, name, plan, isPlanned: true});
addCommands([
  waiting(
    'packProject',
    'Упаковать проект…',
    'У проекта пока нет связанных файлов: файл проекта уже полный',
  ),
  waiting('importData', 'Импорт…', 'Отдельного импорта пока нет. «Открыть…» читает карты и архивы'),
]);
