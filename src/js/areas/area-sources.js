/* ================= Areas: one made of similar cells, and copies on another map ================= */
const SIMILAR_BY = {biome: 'Биом', height: 'Высота', both: 'Биом и высота'};
/** Settings of the tool «Область» for this session. */
const similar = {isOn: false, by: 'biome', tolerance: 50};
const MAX_BORDER_CELLS = 300000;
const MAX_SIMILAR_POINTS = 2500;
const LEAST_HOLE_CELLS = 16; // a smaller gap is filled
const LEAST_SIMILAR_CELLS = 9;
const OUTLINE_TOLERANCES = [0.75, 1.5, 3, 6]; // cells: the first one that gives few enough points and no crossing

/* ---------- the cells ---------- */

/** All cells joined to one of them that are like it. @returns {{inside: Uint8Array, count: number}} */
function similarCells(start) {
  const inside = new Uint8Array(N * N);
  const byBiome = similar.by !== 'height';
  const byHeight = similar.by !== 'biome';
  const wanted = byBiome ? resolvedBiome(start) : 0;
  const height = elev[start];
  const {tolerance} = similar;
  const sea = seaLevel();
  const waiting = [start];
  inside[start] = 1;
  let count = 0;
  while (waiting.length) {
    const cell = waiting.pop();
    count++;
    const x = cell % N;
    for (let side = 0; side < 4; side++) {
      if ((side === 0 && x === 0) || (side === 1 && x === N - 1)) continue;
      const next = side === 0 ? cell - 1 : side === 1 ? cell + 1 : side === 2 ? cell - N : cell + N;
      if (next < 0 || next >= inside.length || inside[next]) continue;
      if (byHeight && Math.abs(elev[next] - height) > tolerance) continue;
      if (byBiome && (resolvedBiome(next) !== wanted || elev[next] < sea !== height < sea))
        continue;
      inside[next] = 1;
      waiting.push(next);
    }
  }
  return {inside, count};
}

/** The sides of the cells that bound them, the cells to the left. @returns {?number[][][]} null: too many */
function cellBorder(inside) {
  const border = [];
  const isIn = (x, y) => x >= 0 && y >= 0 && x < N && y < N && inside[y * N + x] === 1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!inside[y * N + x]) continue;
      if (!isIn(x, y - 1)) border.push([[x, y], [x + 1, y]]); // prettier-ignore
      if (!isIn(x + 1, y)) border.push([[x + 1, y], [x + 1, y + 1]]); // prettier-ignore
      if (!isIn(x, y + 1)) border.push([[x + 1, y + 1], [x, y + 1]]); // prettier-ignore
      if (!isIn(x - 1, y)) border.push([[x, y + 1], [x, y]]); // prettier-ignore
      if (border.length > MAX_BORDER_CELLS) return null;
    }
  return border;
}

/** Fewer points of an open line, none farther from it than the tolerance. */
function thinLine(points, tolerance) {
  const kept = new Uint8Array(points.length);
  kept[0] = kept[points.length - 1] = 1;
  const waiting = [[0, points.length - 1]];
  while (waiting.length) {
    const [from, to] = waiting.pop();
    let far = -1;
    let most = tolerance;
    for (let k = from + 1; k < to; k++) {
      const away = distToSeg(...points[k], ...points[from], ...points[to]);
      if (away > most) [far, most] = [k, away];
    }
    if (far < 0) continue;
    kept[far] = 1;
    waiting.push([from, far], [far, to]);
  }
  return points.filter((_, k) => kept[k]);
}
function thinRing(ring, tolerance) {
  // from the point farthest from the first one, so that neither half is a dot
  const [x, y] = ring[0];
  let far = 0;
  ring.forEach((point, k) => {
    const isFarther =
      Math.hypot(point[0] - x, point[1] - y) > Math.hypot(ring[far][0] - x, ring[far][1] - y);
    if (isFarther) far = k;
  });
  const halves = [ring.slice(0, far + 1), [...ring.slice(far), ring[0]]];
  return halves.flatMap((half) => thinLine(half, tolerance).slice(0, -1));
}

/** @returns {?ContourShape} null when no simple outline goes round the cells */
function shapeOfCells(inside) {
  const border = cellBorder(inside);
  const rings = border && walkRings(border);
  if (!rings) return null;
  const outline = rings.reduce((best, ring) => (turnOfRing(ring) > turnOfRing(best) ? ring : best));
  const holes = rings.filter((ring) => turnOfRing(ring) < -LEAST_HOLE_CELLS);
  for (const tolerance of OUTLINE_TOLERANCES) {
    const [pts, ...thin] = [outline, ...holes].map((ring) => thinRing(ring, tolerance));
    const good = thin.filter((ring) => ring.length >= 3);
    const shape = {pts, ...(good.length && {holes: good})};
    const points = pts.length + good.reduce((sum, ring) => sum + ring.length, 0);
    if (points <= MAX_SIMILAR_POINTS && !shapeBlock(shape)) return shape;
  }
  return null;
}

/** A click of «Область» in the mode «По похожим клеткам»: shows the area that it would make. */
function pickSimilar(mx, my) {
  if (!isWithinMap(mx, my) || !mayAddTo('zones')) return;
  const start = Math.min(N - 1, Math.floor(my)) * N + Math.min(N - 1, Math.floor(mx));
  const {inside, count} = similarCells(start);
  if (count < LEAST_SIMILAR_CELLS) {
    showBlock(null, {
      reason: 'Здесь слишком мало похожих клеток. Увеличьте допуск или щёлкните в другом месте',
    });
    return;
  }
  const shape = shapeOfCells(inside);
  if (!shape) {
    showBlock(null, {
      reason: 'Граница похожих клеток слишком изрезана. Измените допуск и щёлкните снова',
    });
    return;
  }
  const type = ZONE_TYPES[brush.zoneType];
  showContourPlan({
    ...{op: 'similar', doc: active, parts: [shape], target: null, gone: []},
    pattern: {type: type.id, name: freeAreaNameOf(type)},
    ...{sources: [], print: contourPrint([])},
    text: `${tr('Похожих клеток')}: ${count}. ${tr('Площадь')}: ${sizeText([shape])}`,
  });
}
function freeAreaNameOf({name}) {
  const own = tr(name);
  return zones.some((zone) => zone.name === own) ? freeAreaName(own) : own;
}

/** The settings in the card of the tool. */
function similarSettings() {
  const box = makeElement('div', 'areasection');
  box.append(
    checkRow('zoneSimilar', 'По похожим клеткам: щёлкните место на карте', similar.isOn, (isOn) => {
      similar.isOn = isOn;
      if (isOn && draft) setDraftAside();
      dropContourPlan();
      renderToolBody();
    }),
  );
  if (!similar.isOn) return box;
  box.append(
    choiceRow('similarBy', 'Чем похожи', Object.entries(SIMILAR_BY), similar.by, (by) => {
      similar.by = by;
      cancelContourPlan();
    }),
  );
  if (similar.by !== 'biome')
    box.append(
      numberRow('similarTolerance', 'Допуск по высоте, м', similar.tolerance, (value) => {
        similar.tolerance = clamp(Math.round(value), 1, H_MAX);
        cancelContourPlan();
      }),
    );
  if (livingPlan()) box.append(planBox());
  return box;
}

/* ---------- copies on another map ---------- */

/** Maps that an area of the open one can be copied to. */
const otherMaps = () => [docs.world, ...docs.regions].filter((doc) => doc !== active);

/** Places of the open map in the cells of another one; both go through the cells of the world. */
function moveToMap(doc) {
  const [out, into] = [active, doc].map((one) => (one === docs.world ? null : frameMoves(one)));
  return (place) => {
    const inWorld = out ? out.toWorld(place) : place;
    return into ? into.toRegion(inWorld) : inWorld;
  };
}

/** What of an area lies on the other map. @returns {ContourShape[]} */
function partsOnMap(record, doc, move) {
  const shape = {pts: record.pts.map(move), holes: record.holes?.map((ring) => ring.map(move))};
  const isWhole = shape.pts.every(([x, y]) => x >= 0 && y >= 0 && x <= doc.N && y <= doc.N);
  const good = shape.holes ? shape : {pts: shape.pts};
  if (isWhole) return [good];
  const frame = {pts: [[0, 0], [doc.N, 0], [doc.N, doc.N], [0, doc.N]]}; // prettier-ignore
  return combineShapes([good, frame], ALL) || [];
}

/** @param {object[]} records of the open map @param {object} doc another map of the project */
function copyAreasTo(records, doc) {
  if (!mayEdit() || !docs.regions.concat(docs.world).includes(doc)) return;
  const move = moveToMap(doc);
  const copies = records.flatMap((record) =>
    partsOnMap(record, doc, move).map((part) => ({record, part})),
  );
  if (!copies.length) {
    showBlock(null, {
      reason: `Эти области лежат вне карты «${docName(doc)}», поэтому копировать нечего`,
    });
    return;
  }
  const made = copyRecords(copies);
  const lost = new Set(records).size - new Set(copies.map(({record}) => record)).size;
  saveActive();
  startStep(doc, {name: 'Копия областей'});
  doc.zones = [...(doc.zones || []), ...made];
  doc.hierarchies = withNeededHierarchies(made, doc);
  scheduleSave();
  renderAreas();
  const told = [
    `${tr('Скопировано областей')}: ${made.length}`,
    lost && `${tr('Вне той карты осталось')}: ${lost}`,
  ];
  showBlock(null, {
    reason: told.filter(Boolean).join('. '),
    fixLabel: 'Открыть карту',
    fix: () => openArea({doc, record: made[0]}),
  });
}
/** Parents among the copied ones are kept; everything else that names an area stays with the original. */
function copyRecords(copies) {
  const uids = new Map(
    copies.filter(({record}) => record.uid).map(({record}) => [record.uid, newStructureId()]),
  );
  const named = new Set(); // of an area in several parts only the first one is the parent
  return copies.map(({record, part}) => {
    const copy = structuredClone(record);
    for (const field of [...AREA_MAP_FIELDS, 'uid', 'folder', 'holes']) delete copy[field];
    Object.assign(copy, part);
    if (record.uid && !named.has(record)) copy.uid = uids.get(record.uid);
    named.add(record);
    for (const {id} of hierarchiesOf()) {
      const parent = uids.get(record.parents?.[id]);
      if (parent) writeAreaEntry(copy, 'parents', id, parent);
    }
    return copy;
  });
}
/** A hierarchy of one's own comes along when a copied parent is in it. */
function withNeededHierarchies(made, doc) {
  const own = doc.hierarchies || [];
  const isNeeded = ({id}) =>
    !own.some((one) => one.id === id) && made.some(({parents}) => parents?.[id]);
  return [...own, ...active.hierarchies.filter(isNeeded)].slice(0, MAX_HIERARCHIES);
}
