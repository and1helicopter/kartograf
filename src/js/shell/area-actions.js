/* ================= Areas and regions: choosing, going to a place, opening its map ================= */
// A click only chooses. Going to a place moves the camera of the open map. Another map opens only when that is asked for.

/** The list of objects has not seen this choice: it opens the group and comes to the row, now or when it is shown. */
function chooseInAreas(refs, main) {
  treeShownMain = null;
  chooseObjects(refs, main);
}

/** @param {AreaRow} row @param {{ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean}} [keys] */
function pickArea(row, {ctrlKey, metaKey, shiftKey} = {}) {
  areaTree.current = row.key;
  if (row.type === 'kind') {
    renderAreas();
    return;
  }
  if (row.type !== 'area' || row.doc !== active) {
    pointAtPlace(row.doc, row.record);
    return;
  }
  pointedPlace = null;
  const ref = {list: 'zones', record: row.record};
  areaShownMain = row.record; // the tree is here already
  const rows = areaRows().filter(({type, doc}) => type === 'area' && doc === active);
  const [from, to] = [areaAnchor, row.record].map((one) => rows.findIndex(({key}) => key === one));
  if (shiftKey && from >= 0) {
    const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
    chooseInAreas(
      range.map(({record}) => ({list: 'zones', record})),
      ref,
    );
    return;
  }
  areaAnchor = row.record;
  if (!ctrlKey && !metaKey) {
    chooseInAreas([ref], ref);
    return;
  }
  const others = selectedRefs().filter((one) => !isSameRef(one, ref));
  const isAdded = others.length === selectedRefs().length;
  chooseInAreas(isAdded ? [ref, ...others] : others, isAdded ? ref : others[0]);
}

/** Points at a map, or at an area of a map that is not open. The tool in hand and its line stay. */
function pointAtPlace(doc, record = null) {
  if (isHome() && armedTool() === 'select' && selectedRefs().length) clearSelection();
  pointedPlace = {doc, record, under: mainRef()?.record || null};
  areaTree.current = record || doc;
  areaChoiceChanged();
}
function areaChoiceChanged() {
  needsDraw = true;
  renderAreas();
  syncCrumbs();
}

const frameCorners = ({x, y, size}) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size]]; // prettier-ignore

/** Brings a row of the tree into the active view. The map stays the same: another one is only offered. */
function goToArea({type, doc, record}) {
  if (doc === active && record) goToRef({list: 'zones', record});
  else if (doc === active) {
    if (!isHome()) returnToMap();
    showWholeMap();
  } else if (type === 'region' && !isRegion()) {
    goToPlaces(frameCorners(doc.rect));
    revealLayers(['regionsOn'], 'map');
  } else
    showBlock(null, {
      reason: 'Это место на другой карте. Чтобы попасть туда, её нужно открыть',
      fixLabel: 'Открыть карту',
      fix: () => openArea({doc, record}),
    });
}

/** Opens the map of a row, and goes to the area on it. */
function openArea({doc, record}) {
  openPlace(doc);
  if (doc !== active || !record) return;
  const ref = {list: 'zones', record};
  chooseInAreas([ref], ref);
  if (space !== 'scene') {
    awaitedCameras = null; // the place was asked for, and not what was looked at here before
    goToRef(ref);
    return;
  }
  // the ground of the 3D view is not built yet: the camera waits for it
  const [x, y] = [0, 1].map((axis) => {
    const values = cornersAround(record.pts).map((corner) => corner[axis]);
    return [arrayMin(values), arrayMax(values)];
  });
  const middle = [x, y].map(([from, to]) => clamp((from + to) / 2, 0, N - 1));
  const altitude = elev[Math.floor(middle[1]) * N + Math.floor(middle[0])];
  const {theta, phi} = orbit;
  const place = {x: middle[0] / N, y: middle[1] / N, span: (x[1] - x[0]) / N};
  awaitedCameras = {doc, poses: {scene: {view: 'scene', ...place, altitude, theta, phi}}};
}

function openPlace(place) {
  closePopover();
  if (place !== active) openDoc(place);
}

/** Opens «Области» on a map or on an area; a separate panel that is open already is used instead of the tab. */
function showInAreas(doc, record = null) {
  if (isSearched()) setAreaTree({text: ''});
  uncoverArea(doc, record);
  if (record && doc === active) {
    const ref = {list: 'zones', record};
    if (!isRefSelected(ref)) chooseInAreas([ref], ref);
  } else pointAtPlace(doc, record);
  areaTree.current = record || doc;
  if (isPanelShown('areas')) openPanel('areas');
  else openStructure('places');
  renderAreas();
  scrollAreasToCurrent();
}

/* ---------- regions ---------- */

let goneRegion = null; // the region deleted last: «Вернуть» brings it back until the project is replaced

/** «Не выгружать»: the region stays in the project and leaves the archive for the game. */
function toggleRegionExport(region) {
  if (!mayEditProject()) return;
  region.isExcluded = !region.isExcluded;
  renderAreas();
  scheduleSave();
}

async function deleteRegion(region) {
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  const {world, regions} = docs;
  const mayGoOn = await backupBefore('Удаление региона');
  const k = regions.indexOf(region);
  // the project or the open region may have changed while the copy was being written
  if (!mayGoOn || docs.world !== world || k < 0 || region === active || isProjectBusy()) return;
  goneRegion = {doc: region, k, world};
  stopTasksOf(region);
  regions.splice(k, 1);
  areaChoiceChanged();
  scheduleSave();
}

function bringRegionBack() {
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  const {doc, k} = goneRegion;
  const {regions} = docs;
  goneRegion = null;
  regions.splice(Math.min(k, regions.length), 0, doc);
  areaChoiceChanged();
  scheduleSave();
}

/* ---------- the menu of a row ---------- */

const isOpenBlock = (doc) => (doc === active ? 'Эта карта уже открыта' : '');

function worldItems(row) {
  return [
    {label: 'Открыть', blocked: isOpenBlock(row.doc), key: 'Ctrl+Enter', run: () => openArea(row)},
    {label: 'Показать целиком', key: 'Enter', run: () => goToArea(row)},
    '',
    {...commandItem('sketch'), run: () => openSketchOf(row.doc)},
    ...(row.doc === active ? [commandItem('project')] : []),
  ];
}

function regionItems(row) {
  const {doc: region} = row;
  const isHere = region === active;
  return [
    {label: 'Открыть', blocked: isOpenBlock(region), key: 'Ctrl+Enter', run: () => openArea(row)},
    {
      label: isHere ? 'Показать целиком' : 'Показать на карте мира',
      key: 'Enter',
      run: () => goToArea(row),
    },
    '',
    {
      ...commandItem('linkRegion'),
      ...(region.link && {label: 'Связь с миром…'}),
      blocked: regionLinkBlock(region)?.reason,
      run: () => openRegionLink(region),
    },
    {
      label: 'Не выгружать в игру',
      isToggle: true,
      isChecked: !!region.isExcluded,
      note: 'Регион останется в проекте. Карта мира и её рельеф не изменятся',
      staysInManager: true,
      run: () => toggleRegionExport(region),
    },
    {
      ...commandItem('sketch'),
      label: 'Эскиз региона',
      run: () => openSketchOf(region),
    },
    '',
    {
      label: 'Удалить регион',
      blocked: isHere ? 'Открытый регион удалить нельзя: сначала вернитесь в мир' : '',
      run: () => deleteRegion(region),
    },
  ];
}

/** Ways into the sections of «Свойства», and the quick change of the parent in the hierarchy that is shown. */
function areaLinkItems(refs, ref) {
  const go = (section) => () => {
    chooseInAreas(refs, ref);
    openAreaSection(section);
  };
  const areas = refs.filter(({list}) => list === 'zones').map(({record}) => record);
  const {hierarchy} = areaTree;
  const isOwnOrder = isHierarchyId(hierarchy);
  const others = areas.filter((record) => record !== ref.record);
  const hasParent = areas.some((record) => parentOfArea(record, hierarchy));
  const needOrder = 'Сначала выберите иерархию над списком';
  return [
    {label: 'Родитель и связи…', run: go('hierarchy')},
    ...(others.length
      ? [
          {
            label: 'Вложить выбранные в эту область',
            blocked: isOwnOrder ? editBlock()?.reason : needOrder,
            run: () => setAreaParent(others, hierarchy, ref.record),
          },
        ]
      : []),
    ...(isOwnOrder && hasParent
      ? [{label: 'Убрать родителя', run: () => setAreaParent(areas, hierarchy, null)}]
      : []),
    {label: 'Параметры…', run: go('rules')},
    {label: 'Контур и граница…', run: go('contours')},
  ];
}

function areaRecordItems(row) {
  const {doc, record} = row;
  if (doc !== active)
    return [{label: 'Открыть карту и показать', key: 'Ctrl+Enter', run: () => openArea(row)}];
  const ref = {list: 'zones', record};
  const refs = isRefSelected(ref) ? selectedRefs() : [ref];
  return [
    ...(refs.length > 1 ? [selectionCountText(refs)] : []),
    {label: 'Показать на карте', key: 'Enter', run: () => goToRef(ref)},
    {
      label: 'Свойства',
      run() {
        chooseInAreas(refs, ref);
        openProps();
      },
    },
    {label: 'Показать в списке объектов', run: () => showInTree(ref)},
    '',
    ...areaLinkItems(refs, ref),
    '',
    ...objectActions(refs),
    '',
    deleteItem(refs),
  ];
}

/** @param {AreaRow} row @returns {MenuItem[]} */
function areaItems(row) {
  const branch = {
    label: row.isOpen ? 'Свернуть' : 'Развернуть',
    staysInManager: true,
    run: () => setBranchOpen(row, !row.isOpen),
  };
  const items = {
    world: worldItems,
    region: regionItems,
    area: areaRecordItems,
    kind: () => [],
  }[row.type](row);
  const all = row.hasInside ? [branch, items.length ? '' : null, ...items] : items;
  return all
    .filter((item) => item !== null)
    .map((item) => {
      if (typeof item === 'string' || item.staysInManager || !isManagerOpen()) return item;
      // what follows happens on the map, so the window that covers it goes first
      const run = () => {
        closeModals();
        item.run();
      };
      return {...item, run};
    });
}
