/* ================= «Свойства» of a settlement: its parts, and shared tools for quarters, walls and greenery ================= */
const PART_ROOFS = {
  gable: 'Двускатная',
  hip: 'Вальмовая',
  'thatch-round': 'Соломенная',
  dome: 'Купол',
  flat: 'Плоская',
};
function buildingRows(part) {
  const put = (change) => changeTownPart((one) => ({...one, ...change}));
  return [
    gridOf([
      sumRow('partStoreys', 'Этажей', part.storeys || 1, (value) => {
        const storeys = clamp(Math.round(value), 1, 12);
        put({storeys, h: storeys * 3.2 + 2});
      }),
      sumRow('partTurn', 'Повернуть на, °', 0, (turn) => shiftTownPart({turn})),
      sumRow('partSize', 'Размер, %', 100, (size) =>
        shiftTownPart({scale: clamp(size / 100, 0.2, 5)}),
      ),
    ]),
    choiceRow('partRoof', 'Крыша', Object.entries(PART_ROOFS), part.roof, (roof) => put({roof})),
  ];
}
const streetRows = (part) => [
  sumRow('partWidth', 'Ширина, м', part.width, (width) =>
    changeTownPart((one) => ({...one, width: clamp(width, 1, 40)})),
  ),
];
const wallRows = (part) => [
  sumRow('partThick', 'Толщина, м', part.thick || 2.5, (thick) =>
    changeTownPart((one) => ({...one, thick: clamp(thick, 0.5, 20)})),
  ),
];
const PART_ROWS = {buildings: buildingRows, streets: streetRows, walls: wallRows};

/** What is chosen inside, with its numbers. */
function chosenPartRows() {
  const part = partOfTown(townWork);
  if (!part)
    return [
      hintLine(
        'Щёлкните здание, улицу или стену. Тяните, чтобы двигать; круглая ручка поворачивает.',
      ),
    ];
  const {kind, index} = townWork.part;
  const step = (axis) => (metres) =>
    shiftTownPart({shift: axis ? [0, metres / mppNow()] : [metres / mppNow(), 0]});
  return [
    makeElement('b', 'panelLabel', `${tr(PART_KINDS[kind])} ${index + 1}`),
    ...PART_ROWS[kind](part),
    gridOf([
      sumRow('partEast', 'Сдвинуть на восток, м', 0, step(0)),
      sumRow('partSouth', 'Сдвинуть на юг, м', 0, step(1)),
    ]),
    checkRow('partKept', 'Сохранять при новом плане', !!part.isKept, (isKept) =>
      setPartKept(isKept),
    ),
    buttonRow(cardButton('partDrop', 'Удалить эту часть', () => putTownPart(townWork, null))),
  ];
}
function setPartKept(isKept) {
  const {town, part} = townWork;
  if (!mayEdit() || !mayChangeRecord('towns', town)) return;
  pushUndo();
  town[part.kind] = town[part.kind].map((one, k) => {
    if (k !== part.index) return one;
    const {isKept: _, ...rest} = one;
    return isKept ? {...rest, isKept} : rest;
  });
  townPartsChanged();
}

/** The section of the card of a settlement. @returns {HTMLElement} */
function townPartsPanel(town) {
  const box = makeElement('div', 'objectpanel');
  const kept = keptCount(town);
  const isInside = townInWork() === town;
  const {isOutlining = false, ring = []} = isInside ? townWork : {};
  const buttons = [
    cardButton(
      'townParts',
      isInside ? 'Закончить правку частей' : 'Править части',
      () => (isInside ? leaveTown() : enterTown(town)),
      {isOn: isInside, title: 'Выбирать и менять здания, улицы и стены по одному'},
    ),
  ];
  if (isInside) {
    buttons.push(cardButton('townAddPart', 'Ещё здание', addBuilding));
    if (hasTownPlan(town))
      buttons.push(
        cardButton(
          'townRebuild',
          'Перестроить часть',
          () => {
            Object.assign(townWork, {isOutlining: !isOutlining, ring: [], part: null});
            renderToolBody();
            followObjectFrame();
          },
          {isOn: isOutlining},
        ),
      );
  }
  box.append(buttonRow(...buttons));
  if (kept)
    box.append(hintLine(`Сохранятся при «Применить» и «Вариант»: ${kept}. Новый план обойдёт их.`));
  if (isOutlining)
    box.append(
      hintLine(
        'Обведите место щелчками и закончите двойным щелчком или Enter: внутри план станет другим, остальное не изменится.',
      ),
      buttonRow(
        cardButton('townRingDone', 'Перестроить внутри', finishTownRing, {
          blocked: ring.length > 2 || space === 'map' ? '' : 'Поставьте хотя бы три точки',
        }),
      ),
    );
  else if (isInside) box.append(...chosenPartRows());
  return box;
}

/* ---------- commands of the group «Поселения» ---------- */

/** «Квартал» and «Площади»: the plot tool with its kind. */
function armPlot(type) {
  brush.plotType = PLOT_TYPES.findIndex(({id}) => id === type);
  armTool('plot');
  renderToolBody();
}
/** «Укрепления»: wall sections along a line that is selected, or along the nearest one. */
function buildWallsAlong() {
  const line = lineForWalls();
  if (!line) return;
  if (!mayEdit() || !mayAddTo('placed')) return;
  const [width] = MODELS.wall.size;
  const pts = line.isClosed ? [...line.pts, line.pts[0]] : line.pts;
  const sample = {
    ...{name: 'sample', model: 'wall', size: [...MODELS.wall.size], turn: 0, scale: 1},
    ...{axis: 'upright', isOnSurface: true, lift: 0},
  };
  const array = {
    id: newStructureId(),
    name: freeStructureWord(
      tr('Укрепления'),
      active.arrays.map(({name}) => name),
    ),
    ...{kind: 'path', count: 5, rows: 1, step: width * 0.98, rowStep: width, radius: width},
    ...{turn: 0, facing: 'along', spread: 0, turnSpread: 0, sizeSpread: 0, seed: 1, sample},
    ...{x: pts[0][0], y: pts[0][1], ring: pts.map(([x, y]) => [x, y])},
  };
  if (active.arrays.length >= MAX_ARRAYS || !hasRoomForArray(array)) return;
  pushUndo();
  active.arrays.push(array);
  rebuildArray(array);
  moreOpen.objectArray = true;
  const [first] = membersOf(array.id);
  if (space === 'map') setTool('select');
  putSelection(placedRefs(first ? [first] : []));
  placedChanged();
  toast(`${tr('Секций стены')}: ${membersOf(array.id).length}`);
}
/** @returns {?{pts: number[][], isClosed: boolean}} */
function lineForWalls() {
  const refs = selectedRefs();
  if (refs.length !== 1) return null;
  const [{list, record}] = refs;
  const isClosed = ['plots', 'zones', 'vegZones', 'towns'].includes(list);
  if (!isClosed && !['roads', 'rivers', 'cliffs'].includes(list)) return null;
  return {pts: recordOutline(list, record), isClosed};
}
function blockOfWalls() {
  return (
    blockAwayFromHome() ||
    (lineForWalls()
      ? null
      : {reason: 'Выделите линию или контур: дорогу, участок, область или поселение'})
  );
}
