/* ================= «Свойства» of a road: look, points, profile, crossings ================= */
/** @type {{stretch: string}} what is being looked at */
const roadWork = {stretch: '0'};

const changeRoad = (road, label, change) => {
  const changed = changeRefs([{list: 'roads', record: road}], {
    ...{action: 'change', label, done: 'Изменено'},
    apply: ([{record}]) => change(record),
  });
  if (changed.length && isSceneShown() && T3) placePois3D();
};

function roadLookRows(road) {
  const surfaces = Object.entries(ROAD_SURFACES).map(([id, {name}]) => [id, name]);
  const set = (field, label) => (value) =>
    changeRoad(road, label, (one) => {
      if (value) one[field] = value;
      else delete one[field];
    });
  const travel = new Set(road.travel || []);
  return [
    choiceRow(
      ...['roadSurface', 'Покрытие', [['', 'Не задано'], ...surfaces], road.surface || ''],
      set('surface', 'Изменить покрытие'),
    ),
    gridOf([
      sumRow('roadWidth', 'Ширина, м', road.width, (width) =>
        changeRoad(road, 'Изменить ширину', (one) => (one.width = clamp(width, 1, 100))),
      ),
      sumRow('roadLanes', 'Полос', road.lanes || 1, (lanes) =>
        set('lanes', 'Изменить полосы')(clamp(Math.round(lanes), 1, 8)),
      ),
      sumRow('roadShoulder', 'Обочина, м', road.shoulder || 0, (shoulder) =>
        set('shoulder', 'Изменить обочину')(clamp(shoulder, 0, 20)),
      ),
    ]),
    checkRow('roadMarked', 'Разметка между полосами', !!road.isMarked, (isOn) =>
      set('isMarked', 'Изменить разметку')(isOn),
    ),
    makeElement('b', 'panelLabel', 'Кто по ней движется'),
    ...Object.entries(ROAD_TRAVEL).map(([id, name]) =>
      checkRow(`roadTravel-${id}`, name, travel.has(id), (isOn) => {
        const next = Object.keys(ROAD_TRAVEL).filter((one) =>
          one === id ? isOn : travel.has(one),
        );
        set('travel', 'Изменить назначение')(next.length ? next : null);
      }),
    ),
  ];
}

function roadProfileRows(road) {
  const profile = profileOf(road);
  const put = (change) =>
    changeRoad(road, 'Изменить профиль', (one) => (one.profile = {...profile, ...change}));
  const rows = [
    choiceRow('roadProfile', 'Профиль', Object.entries(ROAD_PROFILES), profile.kind, (kind) =>
      put({kind}),
    ),
    gridOf([
      sumRow('roadGrade', 'Уклон не больше, %', profile.grade, (grade) =>
        put({grade: clamp(grade, 0.5, 100)}),
      ),
      ...(['fill', 'cut'].includes(profile.kind)
        ? [
            sumRow(
              'roadRise',
              profile.kind === 'fill' ? 'Поднять на, м' : 'Опустить на, м',
              profile.rise,
              (rise) => put({rise: clamp(rise, 0, MAX_ROAD_RISE)}),
            ),
          ]
        : []),
    ]),
    hintLine('Свои значения для части дороги задаются у её точек, на 2D-карте.'),
  ];
  const plan = planRoadBed(road);
  rows.push(profilePicture(plan));
  rows.push(
    makeElement(
      'p',
      'hint mono',
      `${fmtLen(plan.length)} · ${tr('уклон до')} ${plan.grade.toFixed(1)} %` +
        (profile.kind === 'ground'
          ? ''
          : ` · ${tr('срезать')} ${volumeText(plan.cut)} · ${tr('насыпать')} ${volumeText(plan.fill)}`),
    ),
  );
  if (profile.kind === 'ground') return rows;
  if (plan.isOverGrade)
    rows.push(
      hintLine(
        'Где-то уклон больше заданного: там земля сама круче, а насыпь упёрлась бы в концы.',
      ),
    );
  showObjectPreview({key: 'road', record: road, marks: (project) => bedMarks(road, project)});
  rows.push(
    hintLine(
      'Земля изменится только по кнопке. Если потом сдвинуть дорогу, старая насыпь или выемка останется на месте.',
    ),
    buttonRow(
      cardButton('roadBedApply', 'Изменить землю', () => applyRoadBed(road), {
        blocked: bedBlock(road),
      }),
    ),
  );
  return rows;
}

const CROSSING_NAMES = {bridge: 'Мост', detour: 'Объезд', tunnel: 'Тоннель'};
const CROSSING_VERBS = {
  bridge: 'Построить мост',
  detour: 'Проложить объезд',
  tunnel: 'Сделать тоннель',
};
const HARD_NAMES = {water: 'Вода', steep: 'Крутой склон', points: 'Между точками'};
function crossingRow(road, stretch, one) {
  const {kind, length, grade, moved, block} = one;
  const row = makeElement('div', 'objectrow');
  row.append(
    makeElement('b', '', CROSSING_NAMES[kind]),
    cardButton(`cross-${kind}`, CROSSING_VERBS[kind], () => buildCrossing(road, stretch, one), {
      blocked: block,
    }),
    makeElement(
      'small',
      '',
      block ||
        `${fmtLen(length)} · ${tr('уклон до')} ${grade.toFixed(1)} % · ${tr('земли')} ${volumeText(moved)}`,
    ),
  );
  return row;
}
function roadSpanRows(road) {
  const numbers = {bridge: 0, tunnel: 0};
  const rows = [];
  for (const span of road.spans || []) {
    const {kind, pts} = span;
    numbers[kind]++;
    const row = makeElement('div', 'objectrow');
    row.append(
      makeElement('b', '', `${tr(CROSSING_NAMES[kind])} ${numbers[kind]}`),
      cardButton(`span-${kind}-${numbers[kind]}`, 'Убрать', () => dropSpan(road, span)),
      makeElement('small', '', fmtLen(metresOfLine(pts))),
    );
    rows.push(row);
  }
  return rows;
}
function roadCrossingRows(road) {
  const hard = [...hardStretches(road), ...pointStretches(road)];
  const rows = roadSpanRows(road);
  if (!hard.length)
    return [
      ...rows,
      hintLine('Воды и крутых мест на дороге нет. Чтобы выбрать часть самому, сделайте точки.'),
    ];
  const k = clamp(+roadWork.stretch || 0, 0, hard.length - 1);
  const stretch = hard[k];
  const choices = hard.map(({from, to, kind}, n) => [
    String(n),
    `${tr(HARD_NAMES[kind])}: ${fmtLen(from)} – ${fmtLen(to)}`,
  ]);
  const ways = crossingWays(road, stretch);
  showObjectPreview({
    ...{key: 'crossing', record: road},
    marks: (project) =>
      ways
        .filter(({block}) => !block)
        .map(({kind, way}) => {
          const points = way.map((place) => project(place, shownGroundAt(...place)));
          return frameMark(kind === 'detour' ? 'way' : 'pad', pathOf(points, false));
        }),
  });
  return [
    ...rows,
    choiceRow('roadStretch', 'Участок', choices, String(k), (next) => {
      roadWork.stretch = next;
      renderToolBody();
    }),
    hintLine('Прямая на карте — мост или тоннель, пунктир — объезд посуху.'),
    ...ways.map((one) => crossingRow(road, stretch, one)),
  ];
}
function roadMeetingRows(road) {
  const meetings = roadMeetings(road);
  if (!meetings.length) return [hintLine('Эта дорога не пересекает другие.')];
  const names = {
    '': 'Не решено',
    level: 'Перекрёсток',
    over: 'Эта дорога выше',
    under: 'Эта дорога ниже',
  };
  return meetings.slice(0, 30).map((meeting, k) => {
    const {s, kind, other} = meeting;
    const row = makeElement('div', 'objectrow');
    row.append(
      userText('b', '', `${fmtLen(s)}: ${recordName('roads', other)}`),
      makeElement('small', '', names[kind]),
      buttonRow(
        cardButton(`meetLevel${k}`, 'Перекрёсток', () => setMeeting(road, meeting, false), {
          isOn: kind === 'level',
        }),
        cardButton(`meetOver${k}`, 'На разных уровнях', () => setMeeting(road, meeting, true), {
          isOn: kind === 'over',
          blocked: kind === 'under' ? 'Мост уже есть у другой дороги' : '',
        }),
      ),
    );
    return row;
  });
}

/** Another way between the same ends over the relief. */
function rerouteRoad(road) {
  if (!mayChangeRecord('roads', road)) return;
  const {grade} = profileOf(road);
  const points = road.ctrl ? ctrlCells(road) : [];
  const held = road.locked || [];
  const places = held.length ? placesOf(points) : [road.pts[0], road.pts.at(-1)];
  const from = places.slice(1).map((_, k) => (held.includes(k) ? k : -1));
  const lines = from.map((old, k) =>
    old >= 0 ? null : roadOverRelief(places[k], places[k + 1], {grade}),
  );
  if (!from.includes(-1)) {
    showBlock(null, {reason: 'Все отрезки закреплены: менять нечего'});
    return;
  }
  pushUndo();
  if (held.length)
    takeShape(
      road,
      reshapeRiver(road, points, from, (k) => lines[k]),
    );
  else {
    road.pts = lines[0] || places;
    withPoints(road, 1);
  }
  delete road.isStraight;
  dropLostSpans(road);
  roadsChanged();
  tellRoad(road);
}

/** @param {Ref[]} refs @returns {HTMLElement[]} */
function roadSections(refs) {
  if (refs.length !== 1 || refs[0].list !== 'roads') return [];
  const [{record: road}] = refs;
  objectPreview = null;
  const reroute = cardButton('roadReroute', 'Провести по рельефу', () => rerouteRoad(road), {
    title: 'Найти путь между концами с уклоном не больше заданного в профиле',
  });
  const points = road.ctrl
    ? [
        hintLine(
          space === 'map'
            ? 'Тяните точки по карте. Закреплённый отрезок не сдвинется, даже если меняются соседние.'
            : 'Точки дороги правятся на 2D-карте.',
        ),
        ...(space === 'map' ? linePointSection(roadPointLine(road)) : []),
        buttonRow(reroute),
      ]
    : [
        hintLine(
          'Это готовая линия. Точки нужны, чтобы двигать её и задавать свои значения по частям.',
        ),
        buttonRow(
          cardButton('roadPoints', 'Сделать точки', () => makeRoadPoints(road)),
          reroute,
        ),
      ];
  return [
    ...points,
    objectSection('roadLook', 'Покрытие и полосы', () => roadLookRows(road)),
    objectSection('roadProfileBox', 'Профиль', () => roadProfileRows(road)),
    objectSection('roadCrossing', 'Мост, объезд или тоннель', () => roadCrossingRows(road)),
    objectSection('roadMeetings', 'Пересечения с дорогами', () => roadMeetingRows(road)),
  ];
}

/* ---------- commands ---------- */

const roadInHand = () => {
  const refs = selectedRefs();
  return refs.length === 1 && refs[0].list === 'roads' ? refs[0].record : null;
};
function blockOfRoad() {
  return blockAwayFromHome() || (roadInHand() ? null : {reason: 'Выделите одну дорогу на карте'});
}
/** Opens one section of the card of the selected road. */
function openRoadSection(key) {
  for (const other of ['roadProfileBox', 'roadCrossing']) moreOpen[other] = other === key;
  moreOpen[key] = true;
  propsTab = 'selection';
  openProps();
  renderToolBody();
  document.querySelector(`[data-more="${key}"]`)?.scrollIntoView({block: 'nearest'});
}
/** The road tool with a preset and a way of leading the line. */
function armRoad(values) {
  armTool('road');
  Object.assign(brush, values);
  renderToolBody();
}
