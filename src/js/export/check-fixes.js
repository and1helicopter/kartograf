/* ================= World check: corrections — in the export alone or in the project — and what they look like ================= */
// «Только в экспорте» is the usual choice: the draft keeps it and copies take it. A change of the map itself is always
// asked for by name, goes through the locks and makes one step of the history.

const FIX_PLACES = {export: 'Только в экспорте', project: 'В проекте'};

/** @typedef {{id: string, name: string, text: string}} FixWay */
const isMovedByFix = ({fix}) => fix?.kind === 'ground' || fix?.kind === 'move';
const isOfMap = ({sides, type}) =>
  sides.length > 0 && !['bridge', 'edge', 'complex'].includes(type);

/** @param {CheckIssue} issue @returns {FixWay[]} */
function exportWays(issue) {
  const {type, sides, size, decision, bridge, fix} = issue;
  const ways = [];
  if (size) ways.push({id: 'size', name: `Взять размер ${size}`, text: 'Его принимает выбранная цель'}); // prettier-ignore
  if (isMovedByFix(issue))
    ways.push({
      ...{id: 'mend', name: fix.kind === 'ground' ? 'Поставить на землю' : 'Отодвинуть'},
      text: 'Место в архиве показано на карте. В проекте объект останется где стоит',
    });
  if (decision && type !== 'complex') {
    const allowed = BOUNDARY_TYPES[boundaryTypeOf(sides[0].list)];
    const outcomes = bridge ? bridgeOutcomes(bridge) : {};
    for (const rule of allowed.rules)
      ways.push({id: rule, name: BOUNDARY_RULES[rule], text: outcomes[rule] || allowed.note || ''});
  }
  if (isOfMap(issue))
    ways.push({id: 'leave', name: 'Не выгружать', text: 'Записи не будет ни в одном файле архива'});
  return ways;
}
/** @returns {FixWay[]} */
function projectWays(issue) {
  if (!issue.fix || issue.isOnlyExport || issue.doc !== active) return [];
  const names = {ground: 'Поставить на землю', move: 'Отодвинуть', plant: 'Убрать растение'};
  return [{id: 'mend', name: names[issue.fix.kind], text: 'Один шаг истории, его можно отменить'}];
}
const waysOf = (issue, place) => (place === 'export' ? exportWays(issue) : projectWays(issue));
const hasAnyWay = (issue) => exportWays(issue).length > 0 || projectWays(issue).length > 0;

/** The record that a correction is about: of the two, the one that the fix moves. */
const recordOfFix = ({fix, sides}) =>
  isMovedByFix({fix}) ? {list: 'placed', record: fix.record} : sides[0];
/** @returns {?ExportFix} */
function exportFixOf(issue, wayId) {
  const {doc, fix, sides} = issue;
  const {list, record} = wayId === 'mend' ? recordOfFix(issue) : sides[0];
  const about = {doc: doc.id, list, key: exportKey(list, record), name: nameOfSide({list, record})};
  if (wayId === 'leave') return {...about, kind: 'leave'};
  return {...about, kind: fix.kind, ...(fix.shift && {shift: [...fix.shift]})};
}

/**
 * Corrects some issues in one way; those that cannot be corrected so are left.
 * @param {CheckIssue[]} issues @param {string} wayId @param {'export'|'project'} place
 */
function applyFixes(issues, wayId, place) {
  const able = issues.filter((issue) => waysOf(issue, place).some(({id}) => id === wayId));
  if (!able.length) return;
  if (place === 'project') {
    if (!mayEdit() || !fixTroubles(able)) return;
  } else if (wayId === 'size') {
    $('exRes').value = String(able[0].size);
    updateExportInfo();
  } else if (Object.hasOwn(BOUNDARY_RULES, wayId)) {
    const own = Object.fromEntries(able.map(({decision}) => [decision, wayId]));
    exportDraft().decisions = {...exportDraft().decisions, ...own};
  } else {
    const fixes = new Map(
      able.map((issue) => exportFixOf(issue, wayId)).map((fix) => [fix.key, fix]),
    );
    addExportFixes([...fixes.values()]); // an object is moved once; what is left shows in the next list
  }
  if (place === 'export') toast(`${tr('Исправлено только в экспорте')}: ${able.length}`);
  checkView.shown = '';
  checkView.chosen.clear();
  renderToolBody();
  runWorldCheck();
}

/* ---------- over the view ---------- */

const MOST_PREVIEWS = 200;
/** A line over the view; what is behind the camera leaves a gap. */
function brokenPath(points) {
  let isOn = false;
  return points
    .map((point) => {
      const step = point ? `${isOn ? 'L' : 'M'}${point[0].toFixed(1)} ${point[1].toFixed(1)}` : '';
      isOn = !!point;
      return step;
    })
    .join('');
}
const atGround = (project) => (place) =>
  project(place, space === 'scene' ? shownGroundAt(...place) : 0);
/** More points on a long edge, so that it lies on the ground. */
function edgeWithSteps(points) {
  const step = N / 60;
  return points.flatMap((point, k) => {
    const next = points[k + 1];
    if (!next) return [point];
    const count = Math.max(1, Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / step));
    return Array.from({length: count}, (_, n) =>
      [0, 1].map((axis) => lerp(point[axis], next[axis], n / count)),
    );
  });
}
const lineMark = (look, points, project) =>
  frameMark(look, brokenPath(edgeWithSteps(points).map(atGround(project))));

/** The edge of the exported ground. */
function territoryMarks(project) {
  const border = territoryBorder();
  if (!border) return [];
  return border.shapes.flatMap(({pts, holes = []}) =>
    [pts, ...holes].map((ring) => lineMark('territory', [...ring, ring[0]], project)),
  );
}
/** What of a line goes over the edge. */
function crossingMarks({bridge, sides}, project) {
  const border = territoryBorder();
  const [{list, record}] = sides;
  const pts = bridge ? bridge.span.pts : record.pts;
  if (!border || !['roads', 'rivers'].includes(list)) return [];
  return partsAtBorder(border, pts).map(({isIn, stations}) => {
    const part = stations.map((station) => placeAtStation(pts, station));
    return lineMark(isIn ? 'mended' : 'trouble', part, project);
  });
}
function sideMark({list, record, part}, project) {
  if (list === 'placed') return outlineMark(record, project, 'trouble');
  if (part !== undefined) {
    const {pts} = record.buildings[part];
    return lineMark('trouble', [...pts, pts[0]], project);
  }
  const [trace = []] = tracesOf(list, record);
  const isOpen = OPEN_LISTS.includes(list);
  return lineMark('trouble', isOpen || !trace.length ? trace : [...trace, trace[0]], project);
}
function fixMark({fix}, project) {
  if (fix?.kind === 'plant') {
    const at = atGround(project)([fix.plant.x, fix.plant.y]);
    return at ? frameMark('sunk', 'M-7 -7L7 7M7 -7L-7 7', at) : null;
  }
  return fix ? outlineMark(afterFix(fix), project, 'mended') : null;
}
/** The edge, the issue that is looked at, the corrections that are about to be made and the outlines of collisions. */
function checkMarks(project) {
  if (!isCheckShown()) return [];
  const marks = territoryMarks(project);
  if (checkView.hasColliders) {
    const isShown = recordSight(layerView());
    const shown = active.placed.filter((record) => isShown('placed', record));
    marks.push(
      ...shown.slice(0, MOST_COLLIDERS).map((record) => outlineMark(record, project, 'collider')),
    );
  }
  if (!checkResult || staleReason()) return marks; // its places may be wrong by now
  const shown = checkResult.issues.find(({id}) => id === checkView.shown);
  const previews = checkView.way === 'mend' ? chosenIssues().slice(0, MOST_PREVIEWS) : [];
  if (shown?.doc === active && shown.sides.length) {
    const crossing = ['bridge', 'edge'].includes(shown.type) ? crossingMarks(shown, project) : [];
    marks.push(
      ...(crossing.length ? crossing : shown.sides.map((side) => sideMark(side, project))),
    );
    previews.push(shown);
  }
  marks.push(...previews.map((issue) => fixMark(issue, project)).filter(Boolean));
  return marks;
}
