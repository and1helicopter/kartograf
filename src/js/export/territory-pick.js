/* ================= «Выделить на карте»: the ground for the export is chosen on the 2D map ================= */
// The dialog is closed meanwhile and comes back as it was left. Nothing of the project is changed: the outline belongs to
// the draft of the export.
const MIN_OUTLINE = 3;

/** @type {?{kind: 'areas'|'regions'|'outline', doc: object, entry: CheckEntry, keys: string[], names: string[], ring: number[][]}} */
let territoryPick = null;

/** The choice ends with its map: another document has other places. */
function isPickingTerritory() {
  if (territoryPick && territoryPick.doc !== active) territoryPick = null;
  return !!territoryPick && isHome();
}
function startTerritoryPick() {
  const {kind, keys, names, ring} = exportDraft().territory;
  const entry = takeCheckEntry('export');
  closeModals();
  territoryPick = {
    ...{kind, entry, doc: active, keys: [...keys], names: [...names]},
    ring: ring.map(([u, v]) => [u * N, v * N]),
  };
  if (space !== 'map') switchSpace('map');
  propsTab = 'tool';
  openProps();
  territoryPickChanged();
}
function territoryPickChanged() {
  renderToolBody();
  followObjectFrame();
  needsDraw = true;
}
/** @param {boolean} isTaken whether the choice goes into the draft */
function endTerritoryPick(isTaken) {
  const {entry, kind, keys, names, ring} = territoryPick;
  if (isTaken) {
    const shares = ring.map(([x, y]) => [clamp(x / N, 0, 1), clamp(y / N, 0, 1)]);
    exportDraft().territory = {kind, keys, names, ring: kind === 'outline' ? shares : []};
  }
  territoryPick = null;
  goBackTo(entry);
}

/* ---------- areas and regions by their place ---------- */

const isInRect = ([x, y], {x: left, y: top, size}) =>
  x >= left && y >= top && x < left + size && y < top + size;
/** What of a kind lies at a place: the smallest one, as with a click on the map. @returns {?{key: string, name: string}} */
function territoryAt(kind, place) {
  if (kind === 'regions') {
    const here = docs.regions.filter(({rect}) => isInRect(place, rect));
    const [region] = here.sort((a, b) => a.rect.size - b.rect.size);
    return region ? {key: region.id, name: region.name} : null;
  }
  const sizeOf = ({pts}) => Math.abs(turnOfRing(pts));
  const here = zones.filter((zone) => isInArea(...place, zone));
  const [zone] = here.sort((a, b) => sizeOf(a) - sizeOf(b));
  return zone ? {key: keyOfZone(zone), name: zone.name || tr('Область')} : null;
}
/** An area needs an id: its content may be edited while the draft waits. */
function keyOfZone(zone) {
  const isNamed = !!(zone.id || zone.uid);
  const key = lastingKey('zones', zone);
  if (!isNamed) scheduleSave(false); // a profile names the area by it after the next start as well
  return key;
}
/** Takes one into a choice or out of it. @param {{keys: string[], names: string[]}} choice */
function toggleTerritoryKey({keys, names}, {key, name}) {
  const at = keys.indexOf(key);
  if (at < 0) return {keys: [...keys, key], names: [...names, name]};
  return {keys: keys.toSpliced(at, 1), names: names.toSpliced(at, 1)};
}

/* ---------- the pointer, the keys and the marks ---------- */

/** @param {number[]} place @returns {boolean} whether the press belongs to the choice */
function pressTerritory(place) {
  if (!isPickingTerritory() || space !== 'map') return false;
  if (!isWithinMap(...place)) return true;
  if (territoryPick.kind === 'outline') territoryPick.ring.push(place.map(roundPlace));
  else {
    const found = territoryAt(territoryPick.kind, place);
    if (found) Object.assign(territoryPick, toggleTerritoryKey(territoryPick, found));
  }
  territoryPickChanged();
  return true;
}
function pressTerritoryKey(key) {
  if (!isPickingTerritory()) return false;
  if (key === 'Escape') endTerritoryPick(false);
  else if (key === 'Delete') dropLastPoint();
  else if (territoryPickBlock()) showBlock(null, {reason: territoryPickBlock()});
  else endTerritoryPick(true);
  return true;
}
function dropLastPoint() {
  territoryPick.ring.pop();
  territoryPickChanged();
}
function territoryPickBlock() {
  const {kind, keys, ring} = territoryPick;
  if (kind !== 'outline') return keys.length ? '' : 'Ничего не выбрано';
  if (ring.length < MIN_OUTLINE) return `Нужно точек: ${MIN_OUTLINE}`;
  return shapeBlock({pts: ring, holes: []});
}
/** Rings of what is chosen, in cells of the world. */
function ringsOfTerritory({kind, keys, ring}) {
  if (kind === 'outline') return ring.length ? [ring] : [];
  if (kind === 'regions')
    return docs.regions.filter(({id}) => keys.includes(id)).map(({rect}) => ringOfRect(rect));
  return zones.filter((zone) => keys.includes(exportKey('zones', zone))).map(({pts}) => pts);
}
const ringOfRect = ({x, y, size}) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];
function territoryPickMarks(project) {
  if (!isPickingTerritory()) return [];
  const put = atGround(project);
  const isOutline = territoryPick.kind === 'outline';
  return ringsOfTerritory(territoryPick).flatMap((ring) => {
    const points = ring.map(put);
    const outline = frameMark('territory', pathOf(points, ring.length >= MIN_OUTLINE));
    const grips = isOutline ? points.filter(Boolean) : [];
    return [outline, ...grips.map((at) => frameMark('grip', 'M-4 -4H4V4H-4Z', at))];
  });
}

/* ---------- the card ---------- */

const PICK_HINTS = {
  areas: 'Щёлкните по области, чтобы взять её или убрать.',
  regions: 'Щёлкните по рамке региона, чтобы взять его или убрать.',
  outline: 'Ставьте точки по краю участка. Enter — готово, Delete — убрать последнюю точку.',
};
function renderTerritoryPick() {
  const card = $('territoryCard');
  card.hidden = !isPickingTerritory();
  if (card.hidden) return;
  const {kind, names, ring} = territoryPick;
  const isOutline = kind === 'outline';
  const chosen = makeElement('p', 'hint');
  if (isOutline) chosen.textContent = `Точек: ${ring.length}`;
  else chosen.append(`${tr('Выбрано')}: `, userText('span', '', names.join(', ') || '—'));
  const dropBlock = ring.length ? '' : 'Точек ещё нет';
  putKeepingFocus(
    card,
    [
      makeElement('h2', '', 'Территория экспорта'),
      hintLine(PICK_HINTS[kind]),
      chosen,
      buttonRow(
        cardButton('pickDone', 'Готово', () => endTerritoryPick(true), {
          blocked: territoryPickBlock(),
        }),
        isOutline && cardButton('pickBack', 'Убрать точку', dropLastPoint, {blocked: dropBlock}),
        cardButton('pickCancel', 'Отмена', () => endTerritoryPick(false)),
      ),
    ].filter(Boolean),
  );
}
