/* ================= «Инструменты → Камера»: the commands of the camera and their menu ================= */
const HOME_SPACES = ['map', 'scene'];

/** Only the 3D camera turns and tilts. */
function blockOfScene(reason) {
  if (space === 'scene') return null;
  return {reason, ...FIX_TO_3D};
}
/** The walker is the camera of the 3D view: the camera from above comes back when the walk ends. */
function blockOfWalk() {
  if (!WALK.isOn || cameraView() !== 'scene') return null;
  return {
    reason: 'Во время прогулки 3D-вид показывает то, что видит идущий',
    fixLabel: 'Закончить прогулку',
    fix: leaveWalk,
  };
}
const blockOutsideMap = () =>
  isHome()
    ? null
    : {reason: 'Работает на 2D- и 3D-карте', fixLabel: 'Вернуться к карте', fix: returnToMap};

const turnedView = (id, name, desc, theta, phi) => ({
  id,
  name,
  desc,
  spaces: HOME_SPACES,
  keepsPause: true,
  run: () => lookFrom(theta, phi),
  block: () =>
    blockOfScene('На 2D-карте север всегда вверху, повернуть можно 3D-вид') || blockOfWalk(),
});
const SIDE_TILT = 1.3; // of a view from the side: the ground is still seen from a little above

/** Goes into the air over the place that the view looks at, or changes between walking and flying. */
function startFlight() {
  if (WALK.isOn) {
    switchFlight();
    return;
  }
  if (!isSceneReady()) return;
  const {x, y} = cameraPlace('scene');
  startWalk(clamp(x * N, 0, N - 1e-6), clamp(y * N, 0, N - 1e-6));
  if (WALK.isOn && !WALK.isFlying) {
    switchFlight();
    WALK.y += FLIGHT_START_M;
    applyOrbit();
  }
  lockPointer();
}
const FLIGHT_START_M = 60;

addCommands([
  {
    id: 'camera',
    group: 'instruments',
    name: 'Камера',
    desc: 'Готовые ракурсы, центр вращения, история, прогулка, компас и панель навигации.',
    keepsPause: true,
    run: openCameraMenu,
    block: blockOutsideMap,
  },
  turnedView('northView', 'С севера', 'Камера 3D смотрит с севера на юг.', Math.PI, SIDE_TILT),
  turnedView('southView', 'С юга', 'Камера 3D смотрит с юга на север.', 0, SIDE_TILT),
  turnedView(
    'eastView',
    'С востока',
    'Камера 3D смотрит с востока на запад.',
    Math.PI / 2,
    SIDE_TILT,
  ),
  turnedView(
    'westView',
    'С запада',
    'Камера 3D смотрит с запада на восток.',
    -Math.PI / 2,
    SIDE_TILT,
  ),
  {
    ...turnedView(
      'isoView',
      'Изометрия',
      'Ортогональный вид с юго-востока: все три оси сокращены одинаково.',
    ),
    run() {
      setProjection('parallel');
      lookFrom(Math.PI / 4, Math.acos(1 / Math.sqrt(3)));
    },
  },
  {
    id: 'parallelView',
    name: 'Ортогональная проекция',
    desc: 'Показать 3D без перспективы: одинаковые расстояния выглядят одинаково. Место и охват не меняются.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => setProjection(isParallelChosen() ? 'perspective' : 'parallel'),
    isOn: isParallelChosen,
    block: () =>
      blockOfScene('Проекцию меняет 3D-вид') ||
      (WALK.isOn ? {reason: 'Во время прогулки вид всегда в перспективе'} : null),
  },
  {
    id: 'northUp',
    name: 'Север вверх',
    desc: 'Повернуть 3D-вид так, чтобы север был впереди. Наклон не меняется.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => lookFrom(0, orbit.phi),
    block: () => blockOfScene('На 2D-карте север уже вверху') || blockOfWalk(),
  },
  {
    id: 'pinCentre',
    name: 'Закрепить центр вращения',
    desc: 'Вращать 3D-вид вокруг выбранного места. Без этого центр сам встаёт на землю посреди вида.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: togglePin,
    isOn: () => !!orbitPin,
    block: () => blockOfScene('Центр вращения есть у 3D-вида') || blockOfWalk(),
  },
  {
    id: 'cameraBack',
    name: 'Предыдущий вид',
    desc: 'Вернуть камеру туда, где она стояла до этого.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => stepCamera(-1),
    block: () =>
      blockOutsideMap() ||
      blockOfWalk() ||
      (canStepCamera(-1) ? null : {reason: 'Раньше этого вида ничего не было'}),
  },
  {
    id: 'cameraAhead',
    name: 'Следующий вид',
    desc: 'Снова показать вид, с которого вернулись.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => stepCamera(1),
    block: () =>
      blockOutsideMap() ||
      blockOfWalk() ||
      (canStepCamera(1) ? null : {reason: 'Это последний вид'}),
  },
  {
    id: 'goToPlace',
    name: 'Перейти к координатам',
    desc: 'Вписать место в километрах от северо-западного угла карты.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run() {
      setCameraOptions({isPanelShown: true});
      $('navX').select();
    },
    block: () => blockOutsideMap() || blockOfWalk(),
  },
  {
    id: 'navPanel',
    name: 'Панель навигации',
    desc: 'Компас, обзорная карта, готовые ракурсы и координаты в активном виде.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => setCameraOptions({isPanelShown: !cameraOptions.isPanelShown}),
    isOn: () => cameraOptions.isPanelShown,
    block: blockOfWalk,
  },
  {
    id: 'flight',
    name: 'Полёт',
    desc: 'Взлететь над местом, на которое смотрит 3D-вид.',
    spaces: HOME_SPACES,
    run: startFlight,
    isOn: () => WALK.isOn && WALK.isFlying,
    block: () => blockOfScene('Полёт начинается из 3D-вида'),
  },
  {
    id: 'walkMarks',
    name: 'Показатели прогулки',
    desc: 'Скорость, высота, место и подсказки поверх вида во время прогулки.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: toggleWalkMarks,
    isOn: () => cameraOptions.areWalkMarksShown,
  },
]);

/* ---------- the menu ---------- */

const toggleItem = (id) => ({
  ...commandItem(id),
  isChecked: isCommandOn(COMMANDS.get(id)),
  isToggle: true,
});

const choiceItems = (option, choices) =>
  Object.entries(choices).map(([value, label]) => ({
    label,
    isChecked: cameraOptions[option] === value,
    run: () => setCameraOptions({[option]: value}),
  }));

function cameraItems() {
  return [
    'Ракурс',
    ...['wholeMap', 'topView', 'isoView', 'northView', 'eastView', 'southView', 'westView'].map(
      commandItem,
    ),
    toggleItem('parallelView'),
    'Место',
    ...['cameraBack', 'cameraAhead', 'goToPlace'].map(commandItem),
    toggleItem('pinCentre'),
    toggleItem('linkViews'),
    'Прогулка',
    ...['walk', 'flight', 'walkEdit'].map(commandItem),
    toggleItem('walkMarks'),
    commandItem('setWalking'),
    'После прогулки',
    ...choiceItems('walkReturn', WALK_RETURNS),
    'Навигация',
    toggleItem('navPanel'),
    toggleItem('savedViews'),
    commandItem('travel'),
    ...choiceItems('sign', DIRECTION_SIGNS),
  ];
}

/** The menu opens at the button that was pressed, or over the map when a key or the search has run the command. */
function openCameraMenu() {
  const button = $('toolList').querySelector('[data-command="camera"]');
  const options = {label: 'Камера', isWide: true};
  if (button?.offsetParent) {
    openMenu(button, cameraItems(), options);
    return;
  }
  const {left, top} = mapSurface().getBoundingClientRect();
  openMenu(mapSurface(), cameraItems(), {...options, at: [left + 24, top + 24]});
}
